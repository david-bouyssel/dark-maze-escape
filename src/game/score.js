// Score d'une victoire, top 5 par niveau, format texte v2 du tableau et décompte animé.
// Format v2 : même structure que v1, mais scores calculés avec la rapidité « course parfaite ».
// Un texte v1 est refusé (tableau vide) : ses scores ne sont pas comparables.
// Pur, sans DOM ni stockage : la lecture/écriture du cookie est dans src/storage/score-store.js.

import { DIFFICULTY, DIFFICULTY_IDS, isDifficulty } from './difficulty.js';
import { MOVEMENT } from './movement.js';
import { MAZE_LIMITS } from '../maze/maze.js';

/** Réglages du score. */
export const SCORE = Object.freeze({
  pointsPerCell: 10,
  difficultyFactor: Object.freeze({ easy: 1, normal: 1.5, nightmare: 2.5 }),
  minTimeFactor: 0.2,
  maxScore: 999999,
  tableSize: 5,
  countUpDuration: 1.2, // s
});

/** Longueur maximale du texte sérialisé accepté à la lecture. */
const MAX_TEXT_LENGTH = 400;

/** Lettre de chaque niveau dans le format v2, dans l'ordre fixe e, n, x. */
const LEVEL_KEYS = Object.freeze([
  Object.freeze({ id: DIFFICULTY.EASY, key: 'e' }),
  Object.freeze({ id: DIFFICULTY.NORMAL, key: 'n' }),
  Object.freeze({ id: DIFFICULTY.NIGHTMARE, key: 'x' }),
]);

const ENTRY_PATTERN = '[1-9]\\d{0,5}_[1-9]\\d?_[1-9]\\d?';
const LIST_PATTERN = `(${ENTRY_PATTERN}(?:\\.${ENTRY_PATTERN}){0,4})?`;
const TABLE_REGEX = new RegExp(`^v2~e:${LIST_PATTERN}~n:${LIST_PATTERN}~x:${LIST_PATTERN}$`);
const PATH_REGEX = /^\/[A-Za-z0-9._~/-]*$/;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function isMazeSize(value) {
  return Number.isInteger(value) && value >= MAZE_LIMITS.minSize && value <= MAZE_LIMITS.maxSize;
}

function checkSize(name, value) {
  if (typeof value !== 'number') {
    throw new TypeError(`${name} must be a number`);
  }
  if (!isMazeSize(value)) {
    throw new RangeError(`${name} must be an integer in MAZE_LIMITS`);
  }
}

function checkDifficulty(difficulty) {
  if (typeof difficulty !== 'string') {
    throw new TypeError('difficulty must be a string');
  }
  if (!isDifficulty(difficulty)) {
    throw new RangeError('unknown difficulty');
  }
}

/**
 * Score d'une victoire. Rapidité : racine de (temps de référence / temps mis), où la référence
 * est le plus court chemin jusqu'à la sortie parcouru en courant ; chaque seconde compte.
 * @param {{ width: number, height: number, difficulty: string, elapsed: number, exitDistance: number }} input
 *   exitDistance : distance de la sortie en tuiles (currentExit.distance),
 *   elapsed : durée de la manche en secondes (round.stats.elapsed)
 * @returns {{ base: number, difficultyFactor: number, timeFactor: number, total: number }} gelé
 * @throws {TypeError} input non objet, valeur du mauvais type
 * @throws {RangeError} taille hors MAZE_LIMITS, difficulté inconnue, nombre non fini ou négatif
 */
export function computeScore(input) {
  if (input === null || typeof input !== 'object') {
    throw new TypeError('input must be an object');
  }
  const { width, height, difficulty, elapsed, exitDistance } = input;
  checkSize('width', width);
  checkSize('height', height);
  checkDifficulty(difficulty);
  if (typeof elapsed !== 'number' || typeof exitDistance !== 'number') {
    throw new TypeError('elapsed and exitDistance must be numbers');
  }
  if (!Number.isFinite(elapsed) || !Number.isFinite(exitDistance) || exitDistance < 0) {
    throw new RangeError('elapsed must be finite, exitDistance finite and >= 0');
  }
  const base = width * height * SCORE.pointsPerCell;
  const difficultyFactor = SCORE.difficultyFactor[difficulty];
  let timeFactor = 1;
  if (elapsed > 0) {
    const par = exitDistance / (MOVEMENT.walkSpeed * MOVEMENT.runFactor);
    timeFactor = Math.round(clamp(Math.sqrt(par / elapsed), SCORE.minTimeFactor, 1) * 100) / 100;
  }
  const total = clamp(Math.round(base * difficultyFactor * timeFactor), 1, SCORE.maxScore);
  return Object.freeze({ base, difficultyFactor, timeFactor, total });
}

/**
 * true si entry est une entrée valide { score, width, height }. Ne lève jamais.
 * @param {unknown} entry
 * @returns {boolean}
 */
function isScoreEntry(entry) {
  return (
    entry !== null &&
    typeof entry === 'object' &&
    Number.isInteger(entry.score) &&
    entry.score >= 1 &&
    entry.score <= SCORE.maxScore &&
    isMazeSize(entry.width) &&
    isMazeSize(entry.height)
  );
}

function freezeEntry(entry) {
  return Object.freeze({ score: entry.score, width: entry.width, height: entry.height });
}

function freezeTable(lists) {
  const table = {};
  for (const id of DIFFICULTY_IDS) {
    table[id] = Object.freeze(lists[id]);
  }
  return Object.freeze(table);
}

function isSortedDescending(list) {
  for (let i = 1; i < list.length; i += 1) {
    if (list[i].score > list[i - 1].score) {
      return false;
    }
  }
  return true;
}

/**
 * true si table est un ScoreTable valide (3 niveaux, ≤ 5 entrées valides triées). Ne lève jamais.
 * @param {unknown} table
 * @returns {boolean}
 */
function isScoreTable(table) {
  if (table === null || typeof table !== 'object') {
    return false;
  }
  for (const id of DIFFICULTY_IDS) {
    if (!Object.hasOwn(table, id)) {
      return false;
    }
    const list = table[id];
    if (!Array.isArray(list) || list.length > SCORE.tableSize) {
      return false;
    }
    if (!list.every(isScoreEntry) || !isSortedDescending(list)) {
      return false;
    }
  }
  return true;
}

/**
 * Tableau des scores vide. ScoreEntry gelé : { score: int 1..maxScore, width: int, height: int }.
 * @returns {{ easy: object[], normal: object[], nightmare: object[] }} gelé (gel profond)
 */
export function emptyScoreTable() {
  return freezeTable({ easy: [], normal: [], nightmare: [] });
}

/**
 * Insère une entrée dans le top 5 du niveau et garde les 5 meilleurs. Égalité : l'ancien
 * reste devant. Le tableau d'origine n'est pas modifié.
 * @param {object} table ScoreTable
 * @param {string} difficulty valeur de DIFFICULTY
 * @param {{ score: number, width: number, height: number }} entry
 * @returns {{ table: object, rank: number|null }} gelé ; rank 1..5, null si hors top 5
 * @throws {TypeError} table invalide, entry non objet, difficulty non chaîne
 * @throws {RangeError} difficulté inconnue, entrée hors bornes
 */
export function insertScore(table, difficulty, entry) {
  if (!isScoreTable(table)) {
    throw new TypeError('table must be a valid score table');
  }
  checkDifficulty(difficulty);
  if (entry === null || typeof entry !== 'object') {
    throw new TypeError('entry must be an object');
  }
  if (!isScoreEntry(entry)) {
    throw new RangeError('entry must have an integer score in 1..maxScore and a valid size');
  }
  const list = table[difficulty].map(freezeEntry);
  let index = list.length;
  while (index > 0 && list[index - 1].score < entry.score) {
    index -= 1;
  }
  list.splice(index, 0, freezeEntry(entry));
  const lists = {};
  for (const id of DIFFICULTY_IDS) {
    lists[id] = id === difficulty ? list.slice(0, SCORE.tableSize) : table[id].map(freezeEntry);
  }
  const rank = index < SCORE.tableSize ? index + 1 : null;
  return Object.freeze({ table: freezeTable(lists), rank });
}

/**
 * Texte v2 du tableau : `v2~e:<entrées>~n:<entrées>~x:<entrées>`, entrée `<score>_<w>_<h>`,
 * entrées séparées par `.`.
 * @param {object} table ScoreTable
 * @returns {string}
 * @throws {TypeError} table invalide
 */
export function serializeScoreTable(table) {
  if (!isScoreTable(table)) {
    throw new TypeError('table must be a valid score table');
  }
  const parts = LEVEL_KEYS.map(({ id, key }) => {
    const entries = table[id].map((e) => `${e.score}_${e.width}_${e.height}`);
    return `${key}:${entries.join('.')}`;
  });
  return `v2~${parts.join('~')}`;
}

function parseList(text) {
  if (text === undefined || text === '') {
    return [];
  }
  return text.split('.').map((item) => {
    const [score, width, height] = item.split('_').map(Number);
    return { score, width, height };
  });
}

/**
 * Analyse stricte (tout ou rien) d'un texte v2. Ne lève jamais.
 * @param {unknown} text
 * @returns {object|null} ScoreTable gelé, ou null si le texte est invalide
 */
export function parseScoreTable(text) {
  if (typeof text !== 'string' || text.length > MAX_TEXT_LENGTH) {
    return null;
  }
  const match = TABLE_REGEX.exec(text);
  if (match === null) {
    return null;
  }
  const lists = {};
  for (let i = 0; i < LEVEL_KEYS.length; i += 1) {
    const list = parseList(match[i + 1]);
    if (list.length > SCORE.tableSize || !list.every(isScoreEntry) || !isSortedDescending(list)) {
      return null;
    }
    lists[LEVEL_KEYS[i].id] = list.map(freezeEntry);
  }
  return freezeTable(lists);
}

/**
 * Répertoire de la page, pour l'attribut Path du cookie (`/dark-maze-escape/index.html` ->
 * `/dark-maze-escape/`, `/` -> `/`). Caractère hors `[A-Za-z0-9._~/-]`, chemin non chaîne
 * ou sans `/` initial -> `/`. Ne lève jamais.
 * @param {unknown} pathname
 * @returns {string}
 */
export function cookiePath(pathname) {
  if (typeof pathname !== 'string' || !pathname.startsWith('/')) {
    return '/';
  }
  const directory = pathname.slice(0, pathname.lastIndexOf('/') + 1);
  return PATH_REGEX.test(directory) ? directory : '/';
}

/**
 * Valeur affichée du décompte au temps t (ease-out cubique, entier, monotone) : 0 à t <= 0,
 * exactement total à t >= duration.
 * @param {number} total entier >= 0
 * @param {number} t s écoulées depuis le début du décompte
 * @param {number} [duration] s (SCORE.countUpDuration par défaut)
 * @returns {number}
 * @throws {TypeError} total non entier ou négatif
 */
export function scoreCountUp(total, t, duration = SCORE.countUpDuration) {
  if (!Number.isInteger(total) || total < 0) {
    throw new TypeError('total must be a non-negative integer');
  }
  if (!(t > 0)) {
    return 0;
  }
  if (!(duration > 0) || t >= duration) {
    return total;
  }
  const u = 1 - t / duration;
  return Math.min(total, Math.floor(total * (1 - u * u * u)));
}
