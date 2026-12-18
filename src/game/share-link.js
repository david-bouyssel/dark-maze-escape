// Shareable game link: strict parsing of ?seed=&w=&h=&d=&v=&m= and link building (pure,
// no DOM).
//
// The caller (main.js) passes location.search and location.href: this module never reads
// window, document or the address bar. Validation rules are the form's rules (MAZE_LIMITS,
// MAX_SEED), and the form uses parseNonNegativeInteger too, so both never diverge.
// Variants (v) and monster count bounds (m) arrive as options, like difficulties: this
// module does not import game-variant.js. Escape (or no variant) writes neither v nor m, so
// Escape links are unchanged.

import { MAZE_LIMITS } from '../maze/maze.js';
import { MAX_SEED } from '../maze/random.js';

/** Noms des paramètres de requête. */
export const SHARE_PARAM = Object.freeze({
  seed: 'seed',
  width: 'w',
  height: 'h',
  difficulty: 'd',
  variant: 'v',
  monsters: 'm',
});

/** Identifiant de la version Chasse dans les liens (seule version qui porte m). */
const SHOOTER_VARIANT = 'shooter';

/** Garde-fous de longueur. */
export const SHARE_LIMITS = Object.freeze({ maxSearchLength: 512, maxIntegerLength: 10 });

export const SHARE_STATUS = Object.freeze({ ABSENT: 'absent', VALID: 'valid', INVALID: 'invalid' });

/** Bornes de m par défaut à la construction (égales à MONSTER_COUNT de game-variant.js). */
const DEFAULT_MONSTER_BOUNDS = Object.freeze({ min: 1, max: 5 });

const INTEGER_PATTERN = /^\d+$/;
const KNOWN_PARAMS = Object.freeze(Object.values(SHARE_PARAM));

/**
 * Entier décimal >= 0, après trim. Mêmes règles que le formulaire.
 * @param {string} raw
 * @returns {number | null} null si non conforme (vide, signe, point, exposant,
 *   hexadécimal, plus de maxIntegerLength chiffres, non sûr)
 * @throws {TypeError} si raw n'est pas une chaîne
 */
export function parseNonNegativeInteger(raw) {
  if (typeof raw !== 'string') {
    throw new TypeError('raw must be a string');
  }
  const text = raw.trim();
  if (text.length > SHARE_LIMITS.maxIntegerLength || !INTEGER_PATTERN.test(text)) {
    return null;
  }
  const value = Number(text);
  return Number.isSafeInteger(value) ? value : null;
}

function isValidSize(value) {
  return value !== null && value >= MAZE_LIMITS.minSize && value <= MAZE_LIMITS.maxSize;
}

function isValidSeed(value) {
  return Number.isSafeInteger(value) && value >= 0 && value <= MAX_SEED;
}

function invalid(reason) {
  return Object.freeze({ status: SHARE_STATUS.INVALID, reason });
}

/** Taille facultative : absente -> null ; présente (même vide) -> entier borné ou undefined. */
function readSize(params, name) {
  if (!params.has(name)) {
    return null;
  }
  const value = parseNonNegativeInteger(params.get(name));
  return isValidSize(value) ? value : undefined;
}

/**
 * Bornes du nombre de monstres (option monsterCount) : { min, max } entiers, min <= max.
 * @param {unknown} value
 * @returns {{ min: number, max: number } | null} null si absent
 * @throws {TypeError} mal formé
 */
function readCountBounds(value) {
  if (value === undefined) return null;
  if (value === null || typeof value !== 'object'
    || !Number.isInteger(value.min) || !Number.isInteger(value.max)
    || value.min < 0 || value.min > value.max) {
    throw new TypeError('monsterCount must be { min, max } integers with 0 <= min <= max');
  }
  return { min: value.min, max: value.max };
}

/**
 * Règles de v et m :
 * - v absent ou vide : variant = null (Fuite) ; v hors de variants : invalid('variant') ;
 * - m présent (même vide) avec une version autre que 'shooter' : invalid('monsters') ;
 * - m avec v=shooter : entier décimal dans les bornes monsterCount, sinon
 *   invalid('monsters') ; m absent : monsterCount = null.
 * Ordre des raisons : malformed, size, seed, difficulty, variant, monsters.
 * @param {string} search  location.search ('' ou '?…'; le '?' initial est facultatif)
 * @param {{ difficulties?: readonly string[], variants?: readonly string[],
 *           monsterCount?: { min: number, max: number } }} [options]
 *   monsterCount : bornes de m (défaut { min: 1, max: 5 }, MONSTER_COUNT de game-variant.js)
 * @returns {Readonly<
 *   | { status: 'absent' }
 *   | { status: 'valid', width: number | null, height: number | null,
 *       seed: number | null, difficulty: string | null, variant: string | null,
 *       monsterCount: number | null }
 *   | { status: 'invalid',
 *       reason: 'malformed' | 'size' | 'seed' | 'difficulty' | 'variant' | 'monsters' }>}
 * @throws {TypeError} si search n'est pas une chaîne, difficulties ou variants pas un
 *   tableau de chaînes, monsterCount mal formé
 */
export function parseShareParams(search, options = {}) {
  if (typeof search !== 'string') {
    throw new TypeError('search must be a string');
  }
  if (options === null || typeof options !== 'object') {
    throw new TypeError('options must be an object');
  }
  const difficulties = options.difficulties === undefined ? [] : options.difficulties;
  if (!Array.isArray(difficulties) || !difficulties.every((id) => typeof id === 'string')) {
    throw new TypeError('difficulties must be an array of strings');
  }
  const variants = options.variants === undefined ? [] : options.variants;
  if (!Array.isArray(variants) || !variants.every((id) => typeof id === 'string')) {
    throw new TypeError('variants must be an array of strings');
  }
  const countBounds = readCountBounds(options.monsterCount) ?? DEFAULT_MONSTER_BOUNDS;

  if (search.length > SHARE_LIMITS.maxSearchLength) {
    return invalid('malformed');
  }
  const params = new URLSearchParams(search);
  if (!KNOWN_PARAMS.some((name) => params.has(name))) {
    return Object.freeze({ status: SHARE_STATUS.ABSENT });
  }
  if (KNOWN_PARAMS.some((name) => params.getAll(name).length > 1)) {
    return invalid('malformed');
  }

  const width = readSize(params, SHARE_PARAM.width);
  const height = readSize(params, SHARE_PARAM.height);
  if (width === undefined || height === undefined) {
    return invalid('size');
  }

  let seed = null;
  const rawSeed = params.get(SHARE_PARAM.seed);
  if (rawSeed !== null && rawSeed.trim() !== '') {
    seed = parseNonNegativeInteger(rawSeed);
    if (seed === null || seed > MAX_SEED) {
      return invalid('seed');
    }
  }

  let difficulty = null;
  const rawDifficulty = params.get(SHARE_PARAM.difficulty);
  if (rawDifficulty !== null && rawDifficulty !== '') {
    if (!difficulties.includes(rawDifficulty)) {
      return invalid('difficulty');
    }
    difficulty = rawDifficulty;
  }

  let variant = null;
  const rawVariant = params.get(SHARE_PARAM.variant);
  if (rawVariant !== null && rawVariant !== '') {
    if (!variants.includes(rawVariant)) {
      return invalid('variant');
    }
    variant = rawVariant;
  }

  let monsterCount = null;
  if (params.has(SHARE_PARAM.monsters)) {
    if (variant !== SHOOTER_VARIANT) {
      return invalid('monsters');
    }
    const value = parseNonNegativeInteger(params.get(SHARE_PARAM.monsters));
    if (value === null || value < countBounds.min || value > countBounds.max) {
      return invalid('monsters');
    }
    monsterCount = value;
  }

  return Object.freeze({
    status: SHARE_STATUS.VALID, width, height, seed, difficulty, variant, monsterCount,
  });
}

/**
 * Fuite (variant null, absent ou autre que 'shooter') : ni v ni m, lien identique à
 * l'actuel. Chasse : v=shooter&m=<n>, m toujours présent.
 * @param {string} baseHref  URL absolue de la page (location.href)
 * @param {{ width: number, height: number, seed: number, difficulty?: string | null,
 *           variant?: string | null, monsterCount?: number | null,
 *           monsterBounds?: { min: number, max: number } }} config
 *   monsterBounds : bornes de m en Chasse (défaut { min: 1, max: 5 }, MONSTER_COUNT)
 * @returns {string} URL absolue : origine et chemin de baseHref, requête remplacée,
 *   fragment supprimé
 * @throws {TypeError} baseHref non chaîne ou non analysable, champ manquant ou mal typé
 *   (monsterCount non numérique en Chasse)
 * @throws {RangeError} taille hors MAZE_LIMITS, graine hors 0..MAX_SEED, m hors bornes en
 *   Chasse
 */
export function buildShareUrl(baseHref, config) {
  if (typeof baseHref !== 'string') {
    throw new TypeError('baseHref must be a string');
  }
  if (config === null || typeof config !== 'object') {
    throw new TypeError('config must be an object');
  }
  const { width, height, seed, difficulty = null } = config;
  for (const value of [width, height, seed]) {
    if (!Number.isInteger(value)) {
      throw new TypeError('width, height and seed must be integers');
    }
  }
  if (difficulty !== null && typeof difficulty !== 'string') {
    throw new TypeError('difficulty must be a string or null');
  }
  const { variant = null, monsterCount = null } = config;
  if (variant !== null && typeof variant !== 'string') {
    throw new TypeError('variant must be a string or null');
  }
  const shooter = variant === SHOOTER_VARIANT;
  const bounds = readCountBounds(config.monsterBounds) ?? DEFAULT_MONSTER_BOUNDS;
  if (shooter && typeof monsterCount !== 'number') {
    throw new TypeError('monsterCount must be a number for the shooter variant');
  }
  if (shooter && (!Number.isInteger(monsterCount)
    || monsterCount < bounds.min || monsterCount > bounds.max)) {
    throw new RangeError('monsterCount out of range');
  }
  if (!isValidSize(width) || !isValidSize(height)) {
    throw new RangeError('size out of MAZE_LIMITS');
  }
  if (!isValidSeed(seed)) {
    throw new RangeError('seed out of range');
  }

  let url;
  try {
    url = new URL(baseHref);
  } catch {
    throw new TypeError('baseHref must be an absolute URL');
  }
  url.search = '';
  url.hash = '';
  url.searchParams.set(SHARE_PARAM.seed, String(seed));
  url.searchParams.set(SHARE_PARAM.width, String(width));
  url.searchParams.set(SHARE_PARAM.height, String(height));
  if (typeof difficulty === 'string' && difficulty !== '') {
    url.searchParams.set(SHARE_PARAM.difficulty, difficulty);
  }
  if (shooter) {
    url.searchParams.set(SHARE_PARAM.variant, SHOOTER_VARIANT);
    url.searchParams.set(SHARE_PARAM.monsters, String(monsterCount));
  }
  return url.href;
}
