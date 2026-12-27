// Score d'une victoire (Fuite et Chasse), top 5 par version et par niveau, format texte v3 des
// classements et décompte animé.
// Format v3 : les classements de la Fuite (même contenu que v2) et ceux de la Chasse. Un texte v2
// est lu : ses scores de Fuite restent comparables, la Chasse est vide.
// Un texte v1 est refusé (classements vides) : ses scores ne sont pas comparables.
// Pur, sans DOM ni stockage : la lecture/écriture du cookie est dans src/storage/score-store.js.

import { DIFFICULTY, DIFFICULTY_IDS, difficultySettings, isDifficulty } from './difficulty.js';
import { GAME_VARIANT, GAME_VARIANT_IDS, isMonsterCount } from './game-variant.js';
import { MOVEMENT } from './movement.js';
import { MAZE_LIMITS } from '../maze/maze.js';

/** Réglages du score. */
export const SCORE = Object.freeze({
  pointsPerCell: 10,
  difficultyFactor: Object.freeze({ easy: 1, normal: 1.5, nightmare: 2.5 }),
  monsterStep: 0.25, // Chasse : facteur ajouté par monstre au-delà du premier
  minTimeFactor: 0.2,
  maxScore: 999999,
  tableSize: 5,
  countUpDuration: 1.2, // s
});

/** Longueur maximale du texte sérialisé accepté à la lecture. */
const MAX_TEXT_LENGTH = 512;

/**
 * Sections du format v3, dans l'ordre fixe : e, n, x (Fuite), puis E, N, X (Chasse). Le format v2
 * ne contient que les trois premières.
 */
const SECTIONS = Object.freeze([
  Object.freeze({ variant: GAME_VARIANT.ESCAPE, id: DIFFICULTY.EASY, key: 'e' }),
  Object.freeze({ variant: GAME_VARIANT.ESCAPE, id: DIFFICULTY.NORMAL, key: 'n' }),
  Object.freeze({ variant: GAME_VARIANT.ESCAPE, id: DIFFICULTY.NIGHTMARE, key: 'x' }),
  Object.freeze({ variant: GAME_VARIANT.SHOOTER, id: DIFFICULTY.EASY, key: 'E' }),
  Object.freeze({ variant: GAME_VARIANT.SHOOTER, id: DIFFICULTY.NORMAL, key: 'N' }),
  Object.freeze({ variant: GAME_VARIANT.SHOOTER, id: DIFFICULTY.NIGHTMARE, key: 'X' }),
]);

const ENTRY_PATTERN = '[1-9]\\d{0,5}_[1-9]\\d?_[1-9]\\d?';
const SHOOTER_ENTRY_PATTERN = `${ENTRY_PATTERN}_[1-9]`;

/** Motif des sections d'une version : `<clé>:<0 à 5 entrées>`, une capture par section. */
function sectionsPattern(variant, entryPattern) {
  return SECTIONS.filter((section) => section.variant === variant)
    .map(({ key }) => `${key}:(${entryPattern}(?:\\.${entryPattern}){0,4})?`)
    .join('~');
}

const ESCAPE_SECTIONS = sectionsPattern(GAME_VARIANT.ESCAPE, ENTRY_PATTERN);
const SHOOTER_SECTIONS = sectionsPattern(GAME_VARIANT.SHOOTER, SHOOTER_ENTRY_PATTERN);
const V3_REGEX = new RegExp(`^v3~${ESCAPE_SECTIONS}~${SHOOTER_SECTIONS}$`);
const V2_REGEX = new RegExp(`^v2~${ESCAPE_SECTIONS}$`);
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

/** Vérifie les valeurs communes aux deux formules. Mêmes erreurs que computeScore. */
function checkScoreInput(input) {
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
}

/** Durée (s) du plus court chemin jusqu'à la sortie, parcouru en courant. */
function runTime(exitDistance) {
  return exitDistance / (MOVEMENT.walkSpeed * MOVEMENT.runFactor);
}

/** Rapidité : racine de (référence / temps), bornée et arrondie au centième ; 1 si elapsed <= 0. */
function timeFactorFor(par, elapsed) {
  if (elapsed <= 0) {
    return 1;
  }
  return Math.round(clamp(Math.sqrt(par / elapsed), SCORE.minTimeFactor, 1) * 100) / 100;
}

function clampTotal(value) {
  return clamp(Math.round(value), 1, SCORE.maxScore);
}

/**
 * Score d'une victoire en Fuite. Rapidité : racine de (temps de référence / temps mis), où la référence
 * est le plus court chemin jusqu'à la sortie parcouru en courant ; chaque seconde compte.
 * @param {{ width: number, height: number, difficulty: string, elapsed: number, exitDistance: number }} input
 *   exitDistance : distance de la sortie en tuiles (currentExit.distance),
 *   elapsed : durée de la manche en secondes (round.stats.elapsed)
 * @returns {{ base: number, difficultyFactor: number, timeFactor: number, total: number }} gelé
 * @throws {TypeError} input non objet, valeur du mauvais type
 * @throws {RangeError} taille hors MAZE_LIMITS, difficulté inconnue, nombre non fini ou négatif
 */
export function computeScore(input) {
  checkScoreInput(input);
  const { width, height, difficulty, elapsed, exitDistance } = input;
  const base = width * height * SCORE.pointsPerCell;
  const difficultyFactor = SCORE.difficultyFactor[difficulty];
  const timeFactor = timeFactorFor(runTime(exitDistance), elapsed);
  const total = clampTotal(base * difficultyFactor * timeFactor);
  return Object.freeze({ base, difficultyFactor, timeFactor, total });
}

/**
 * Score d'une victoire en Chasse : formule de la Fuite, plus un facteur selon le nombre de
 * monstres choisi. La référence ajoute les N - 1 délais de tir imposés pour détruire N monstres.
 * Les monstres tués au-delà de N et les tirs manqués ne comptent pas.
 * @param {{ width: number, height: number, difficulty: string, elapsed: number,
 *   exitDistance: number, monsterCount: number }} input
 *   monsterCount : nombre de monstres à détruire pour ouvrir la sortie (round.killsRequired)
 * @returns {{ base: number, difficultyFactor: number, monsterFactor: number, timeFactor: number,
 *   total: number }} gelé
 * @throws {TypeError} comme computeScore, ou monsterCount non numérique
 * @throws {RangeError} comme computeScore, ou monsterCount hors MONSTER_COUNT
 */
export function computeShooterScore(input) {
  checkScoreInput(input);
  const { width, height, difficulty, elapsed, exitDistance, monsterCount } = input;
  if (typeof monsterCount !== 'number') {
    throw new TypeError('monsterCount must be a number');
  }
  if (!isMonsterCount(monsterCount)) {
    throw new RangeError('monsterCount must be an integer in MONSTER_COUNT');
  }
  const base = width * height * SCORE.pointsPerCell;
  const difficultyFactor = SCORE.difficultyFactor[difficulty];
  const monsterFactor = 1 + SCORE.monsterStep * (monsterCount - 1);
  const par = runTime(exitDistance) + (monsterCount - 1) * difficultySettings(difficulty).fireCooldown;
  const timeFactor = timeFactorFor(par, elapsed);
  const total = clampTotal(base * difficultyFactor * monsterFactor * timeFactor);
  return Object.freeze({ base, difficultyFactor, monsterFactor, timeFactor, total });
}

/**
 * true si entry est une entrée valide de la version : { score, width, height }, plus monsters en
 * Chasse. Ne lève jamais.
 * @param {unknown} entry
 * @param {string} variant valeur de GAME_VARIANT
 * @returns {boolean}
 */
function isScoreEntry(entry, variant) {
  return (
    entry !== null &&
    typeof entry === 'object' &&
    Number.isInteger(entry.score) &&
    entry.score >= 1 &&
    entry.score <= SCORE.maxScore &&
    isMazeSize(entry.width) &&
    isMazeSize(entry.height) &&
    (variant !== GAME_VARIANT.SHOOTER || isMonsterCount(entry.monsters))
  );
}

function freezeEntry({ score, width, height, monsters }, variant) {
  return Object.freeze(
    variant === GAME_VARIANT.SHOOTER ? { score, width, height, monsters } : { score, width, height },
  );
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

/** true si list est un classement valide de la version (≤ 5 entrées valides triées). */
function isScoreList(list, variant) {
  return (
    Array.isArray(list) &&
    list.length <= SCORE.tableSize &&
    list.every((entry) => isScoreEntry(entry, variant)) &&
    isSortedDescending(list)
  );
}

/**
 * true si table est un ScoreTable valide de la version (3 niveaux, classements valides).
 * @param {unknown} table
 * @param {string} variant valeur de GAME_VARIANT
 * @returns {boolean}
 */
function isScoreTable(table, variant) {
  if (table === null || typeof table !== 'object') {
    return false;
  }
  for (const id of DIFFICULTY_IDS) {
    if (!Object.hasOwn(table, id) || !isScoreList(table[id], variant)) {
      return false;
    }
  }
  return true;
}

/** true si book est un ScoreBook valide (un ScoreTable valide par version). */
function isScoreBook(book) {
  return (
    book !== null &&
    typeof book === 'object' &&
    GAME_VARIANT_IDS.every((variant) => Object.hasOwn(book, variant) && isScoreTable(book[variant], variant))
  );
}

/**
 * Tableau des scores vide. ScoreEntry gelé : { score: int 1..maxScore, width: int, height: int },
 * plus monsters (int, MONSTER_COUNT) en Chasse.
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
 * @param {{ score: number, width: number, height: number, monsters?: number }} entry
 *   monsters : obligatoire et gardé en Chasse, ignoré en Fuite
 * @param {string} [variant] valeur de GAME_VARIANT (Fuite par défaut)
 * @returns {{ table: object, rank: number|null }} gelé ; rank 1..5, null si hors top 5
 * @throws {TypeError} table invalide, entry non objet, difficulty non chaîne
 * @throws {RangeError} version ou difficulté inconnue, entrée hors bornes
 */
export function insertScore(table, difficulty, entry, variant = GAME_VARIANT.ESCAPE) {
  if (!GAME_VARIANT_IDS.includes(variant)) {
    throw new RangeError('unknown variant');
  }
  if (!isScoreTable(table, variant)) {
    throw new TypeError('table must be a valid score table');
  }
  checkDifficulty(difficulty);
  if (entry === null || typeof entry !== 'object') {
    throw new TypeError('entry must be an object');
  }
  if (!isScoreEntry(entry, variant)) {
    throw new RangeError('entry must have an integer score in 1..maxScore, a valid size and monster count');
  }
  const freeze = (item) => freezeEntry(item, variant);
  const list = table[difficulty].map(freeze);
  let index = list.length;
  while (index > 0 && list[index - 1].score < entry.score) {
    index -= 1;
  }
  list.splice(index, 0, freeze(entry));
  const lists = {};
  for (const id of DIFFICULTY_IDS) {
    lists[id] = id === difficulty ? list.slice(0, SCORE.tableSize) : table[id].map(freeze);
  }
  const rank = index < SCORE.tableSize ? index + 1 : null;
  return Object.freeze({ table: freezeTable(lists), rank });
}

/**
 * Classements vides des deux versions.
 * @returns {{ escape: object, shooter: object }} ScoreBook gelé (gel profond)
 */
export function emptyScoreBook() {
  return Object.freeze({
    [GAME_VARIANT.ESCAPE]: emptyScoreTable(),
    [GAME_VARIANT.SHOOTER]: emptyScoreTable(),
  });
}

/** Clé d'égalité d'une entrée : même score, même taille, même nombre de monstres. */
function entryKey({ score, width, height, monsters }) {
  return `${score}_${width}_${height}_${monsters}`;
}

/**
 * Fusion de deux classements d'un même niveau. Une entrée présente dans les deux ne compte qu'une
 * fois ; deux entrées égales d'un même classement (vrais ex aequo) restent deux.
 */
function mergeLists(first, second, variant) {
  const known = first.map(entryKey);
  const added = second.filter((entry) => {
    const index = known.indexOf(entryKey(entry));
    if (index === -1) {
      return true;
    }
    known.splice(index, 1);
    return false;
  });
  return [...first, ...added]
    .sort((a, b) => b.score - a.score)
    .slice(0, SCORE.tableSize)
    .map((entry) => freezeEntry(entry, variant));
}

/**
 * Fusionne deux ScoreBook (cookie et mémoire, quand un autre onglet a écrit entre-temps) : les 5
 * meilleurs de chaque niveau et de chaque version. Égalité : les entrées de `first` devant.
 * Les classements d'origine ne sont pas modifiés.
 * @param {object} first ScoreBook
 * @param {object} second ScoreBook
 * @returns {{ escape: object, shooter: object }} ScoreBook gelé (gel profond)
 * @throws {TypeError} first ou second invalide
 */
export function mergeScoreBooks(first, second) {
  if (!isScoreBook(first) || !isScoreBook(second)) {
    throw new TypeError('both books must be valid score books');
  }
  const book = {};
  for (const variant of GAME_VARIANT_IDS) {
    const lists = {};
    for (const id of DIFFICULTY_IDS) {
      lists[id] = mergeLists(first[variant][id], second[variant][id], variant);
    }
    book[variant] = freezeTable(lists);
  }
  return Object.freeze(book);
}

/**
 * Texte v3 des classements : `v3~e:<F>~n:<F>~x:<F>~E:<C>~N:<C>~X:<C>`. Entrée Fuite
 * `<score>_<w>_<h>`, entrée Chasse `<score>_<w>_<h>_<monstres>`, séparées par `.`.
 * @param {object} book ScoreBook
 * @returns {string}
 * @throws {TypeError} book invalide
 */
export function serializeScoreBook(book) {
  if (!isScoreBook(book)) {
    throw new TypeError('book must be a valid score book');
  }
  const parts = SECTIONS.map(({ variant, id, key }) => {
    const entries = book[variant][id].map(({ score, width, height, monsters }) => {
      const text = `${score}_${width}_${height}`;
      return variant === GAME_VARIANT.SHOOTER ? `${text}_${monsters}` : text;
    });
    return `${key}:${entries.join('.')}`;
  });
  return `v3~${parts.join('~')}`;
}

function parseList(text) {
  if (text === undefined || text === '') {
    return [];
  }
  return text.split('.').map((item) => {
    const [score, width, height, monsters] = item.split('_').map(Number);
    return { score, width, height, monsters };
  });
}

/**
 * Analyse stricte (tout ou rien) d'un texte v3, ou v2 (Fuite conservée, Chasse vide).
 * Ne lève jamais.
 * @param {unknown} text
 * @returns {object|null} ScoreBook gelé, ou null si le texte est invalide
 */
export function parseScoreBook(text) {
  if (typeof text !== 'string' || text.length > MAX_TEXT_LENGTH) {
    return null;
  }
  const match = V3_REGEX.exec(text) ?? V2_REGEX.exec(text);
  if (match === null) {
    return null;
  }
  const lists = { [GAME_VARIANT.ESCAPE]: {}, [GAME_VARIANT.SHOOTER]: {} };
  for (let i = 0; i < SECTIONS.length; i += 1) {
    const { variant, id } = SECTIONS[i];
    // v2: no capture for the Hunt sections, hence empty lists.
    const list = parseList(match[i + 1]);
    if (!isScoreList(list, variant)) {
      return null;
    }
    lists[variant][id] = list.map((entry) => freezeEntry(entry, variant));
  }
  return Object.freeze({
    [GAME_VARIANT.ESCAPE]: freezeTable(lists[GAME_VARIANT.ESCAPE]),
    [GAME_VARIANT.SHOOTER]: freezeTable(lists[GAME_VARIANT.SHOOTER]),
  });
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
