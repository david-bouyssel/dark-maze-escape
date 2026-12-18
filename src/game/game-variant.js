// Game variant (Escape / Hunt) and monster count of the Hunt. Pure, imports nothing.
//
// The ids 'escape' and 'shooter' are part of the shared link contract (?v=): renaming them
// breaks links already shared.

/** Versions du jeu : Fuite (actuelle) et Chasse (tir). */
export const GAME_VARIANT = Object.freeze({ ESCAPE: 'escape', SHOOTER: 'shooter' });

/** Identifiants des versions, dans l'ordre d'affichage. */
export const GAME_VARIANT_IDS = Object.freeze([GAME_VARIANT.ESCAPE, GAME_VARIANT.SHOOTER]);

/** Nombre de monstres de la Chasse : bornes et valeur par défaut. */
export const MONSTER_COUNT = Object.freeze({ min: 1, max: 5, default: 1 });

/**
 * true si value est un identifiant de version (liste blanche ; noms de prototype refusés).
 * Ne lève jamais.
 * @param {unknown} value
 * @returns {boolean}
 */
export function isGameVariant(value) {
  return typeof value === 'string' && GAME_VARIANT_IDS.includes(value);
}

/**
 * true si value est un entier (type number) de MONSTER_COUNT.min à MONSTER_COUNT.max.
 * Ne lève jamais.
 * @param {unknown} value
 * @returns {boolean}
 */
export function isMonsterCount(value) {
  return typeof value === 'number' && Number.isInteger(value)
    && value >= MONSTER_COUNT.min && value <= MONSTER_COUNT.max;
}
