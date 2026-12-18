// Shot sprite (version Chasse): procedural RGBA glowing ball (pure, no DOM, no randomness).
// Does not import game/ nor palette: the colours below mirror shotCore and shotGlow of
// palette.js (same convention as monster-sprite.js).

/** Kind du sprite, clé de spriteImages. */
export const SHOT_SPRITE_KIND = 'shot';
/** Côté par défaut de l'image, en texels. */
export const SHOT_SPRITE_SIZE = 32;

/** Bornes de taille d'une image, en texels. */
const MIN_SIZE = 8;
const MAX_SIZE = 256;

const CORE = [232, 246, 255];
const GLOW = [46, 200, 255];
/** Rayon normalisé du cœur plein (blanc bleuté) ; au-delà, halo cyan qui s'éteint. */
const CORE_RADIUS = 0.3;
/** Rayon normalisé où l'alpha du halo atteint 0 (< 1 : coins et bords transparents). */
const GLOW_RADIUS = 0.95;

/**
 * @typedef {Object} SpriteData
 * @property {number} width
 * @property {number} height
 * @property {Uint8ClampedArray} data  RGBA
 */

/**
 * Image RGBA déterministe de la boule : cœur blanc bleuté opaque au centre, halo cyan dont
 * l'alpha décroît jusqu'à 0 au rayon 0.95. Coins transparents.
 * @param {number} [size=SHOT_SPRITE_SIZE] entier dans [8, 256]
 * @returns {SpriteData} objet gelé { width, height, data }
 * @throws {RangeError} size hors [8, 256] ou non entier
 */
export function generateShotSprite(size = SHOT_SPRITE_SIZE) {
  if (!Number.isInteger(size) || size < MIN_SIZE || size > MAX_SIZE) {
    throw new RangeError(`size must be an integer between ${MIN_SIZE} and ${MAX_SIZE}`);
  }
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = ((x + 0.5) / size) * 2 - 1;
      const v = ((y + 0.5) / size) * 2 - 1;
      const radius = Math.hypot(u, v);
      if (radius >= GLOW_RADIUS) {
        continue;
      }
      const offset = (y * size + x) * 4;
      if (radius <= CORE_RADIUS) {
        writePixel(data, offset, CORE, 255);
        continue;
      }
      const t = (radius - CORE_RADIUS) / (GLOW_RADIUS - CORE_RADIUS);
      const fade = (1 - t) * (1 - t);
      // Colour slides from the core tint to the glow tint while the alpha fades.
      const color = [
        CORE[0] + (GLOW[0] - CORE[0]) * t,
        CORE[1] + (GLOW[1] - CORE[1]) * t,
        CORE[2] + (GLOW[2] - CORE[2]) * t,
      ];
      writePixel(data, offset, color, Math.round(255 * fade));
    }
  }
  return Object.freeze({ width: size, height: size, data });
}

function writePixel(data, offset, [r, g, b], alpha) {
  data[offset] = r;
  data[offset + 1] = g;
  data[offset + 2] = b;
  data[offset + 3] = alpha;
}
