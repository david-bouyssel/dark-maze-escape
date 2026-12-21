// Difficulty levels: monster settings and FPS fog range of each level (pure, no DOM).
//
// "Normal" is exactly the default game: its monster values equal MONSTER and its fog range
// equals FOG_DISTANCE (src/render/raycaster.js). The seed, the maze and the exit never
// depend on the difficulty. Invariant of every level: walk 2.5 < chaseSpeed < run 4.5.
// Hunt shot delay (fireCooldown, s): 0 < easy < normal < nightmare <= 2. Escape ignores it.

/** Identifiants des niveaux de difficulté. */
export const DIFFICULTY = Object.freeze({ EASY: 'easy', NORMAL: 'normal', NIGHTMARE: 'nightmare' });

/** Niveau par défaut (chargement de la page, valeur inconnue). */
export const DEFAULT_DIFFICULTY = DIFFICULTY.NORMAL;

/** Ordre d'affichage du <select>. */
export const DIFFICULTY_IDS = Object.freeze([DIFFICULTY.EASY, DIFFICULTY.NORMAL, DIFFICULTY.NIGHTMARE]);

/**
 * @param {object} monster  réglages de marche (surcharge de MONSTER)
 * @param {number} fogDistance
 * @param {number} fireCooldown  s entre deux tirs (Chasse)
 * @param {{ hearingDistance: number, loseTime: number, calmDuration: number }} running
 *        réglages ajoutés quand le joueur court
 */
function level(monster, fogDistance, running, fireCooldown) {
  return Object.freeze({
    monster: Object.freeze(monster),
    monsterRunning: Object.freeze({ ...monster, ...running }),
    fogDistance,
    fireCooldown,
  });
}

/**
 * id -> { monster, monsterRunning: Partial<MONSTER> gelés, fogDistance: number, fireCooldown: number } gelé (gel
 * profond). monsterRunning = monster + hearingDistance, loseTime et calmDuration, utilisé
 * quand le joueur court (hearingDistance 0 en facile : la course n'attire pas le monstre).
 * loseTime et calmDuration ne figurent que dans monsterRunning (0 = marche, pas de perte).
 * Unités de MONSTER : tuiles et secondes ; fogDistance en tuiles.
 */
export const DIFFICULTY_SETTINGS = Object.freeze({
  [DIFFICULTY.EASY]: level(
    { chaseSpeed: 2.9, chaseDistance: 6, graceDuration: 5, sightDistance: 8 },
    8,
    { hearingDistance: 0, loseTime: 1.5, calmDuration: 6 },
    0.3,
  ),
  [DIFFICULTY.NORMAL]: level(
    { chaseSpeed: 3.4, chaseDistance: 8, graceDuration: 3, sightDistance: 12 },
    6,
    { hearingDistance: 18, loseTime: 2.5, calmDuration: 4 },
    0.7,
  ),
  [DIFFICULTY.NIGHTMARE]: level(
    { chaseSpeed: 4.1, chaseDistance: 12, graceDuration: 1.5, sightDistance: 16 },
    4.5,
    { hearingDistance: 24, loseTime: 3.5, calmDuration: 3 },
    1.3,
  ),
});

/**
 * true si value est une chaîne et une clé propre de DIFFICULTY_SETTINGS. Ne lève jamais.
 * @param {unknown} value
 * @returns {boolean}
 */
export function isDifficulty(value) {
  return typeof value === 'string' && Object.hasOwn(DIFFICULTY_SETTINGS, value);
}

/**
 * Réglages gelés du niveau (référence de DIFFICULTY_SETTINGS[id]).
 * @param {string} id valeur de DIFFICULTY
 * @returns {{ monster: object, monsterRunning: object, fogDistance: number, fireCooldown: number }}
 * @throws {TypeError} id non chaîne
 * @throws {RangeError} id inconnu
 */
export function difficultySettings(id) {
  if (typeof id !== 'string') {
    throw new TypeError('id must be a string');
  }
  if (!isDifficulty(id)) {
    throw new RangeError('unknown difficulty id');
  }
  return DIFFICULTY_SETTINGS[id];
}
