// Explosion sprite (version Chasse): 4 procedural RGBA frames (fireball, bigger fireball,
// dark ring with sparks, fading embers). Pure, no DOM. The only randomness is a fixed-seed
// generator for the spark pattern, so the frames are identical on every run. Does not import
// game/ nor palette: the colours below mirror explosionCore, explosionMid and explosionEdge
// of palette.js (same convention as monster-sprite.js).
import { createRng } from '../maze/random.js';

/** Nombre d'images de l'explosion. */
export const EXPLOSION_FRAME_COUNT = 4;
/** Côté par défaut d'une image, en texels. */
export const EXPLOSION_SPRITE_SIZE = 48;
/** Taille monde de l'explosion, en tuiles. */
export const EXPLOSION_WORLD_SIZE = 0.9;
/** Hauteur du bas du sprite au-dessus du sol, en tuiles. */
export const EXPLOSION_ELEVATION = 0.05;
/** Kinds des images, clés de spriteImages. */
export const EXPLOSION_FRAME_KINDS = Object.freeze(
  Array.from({ length: EXPLOSION_FRAME_COUNT }, (_, index) => `explosion-${index}`),
);

/** Bornes de taille d'une image, en texels. */
const MIN_SIZE = 16;
const MAX_SIZE = 256;

const CORE = [255, 240, 160];
const MID = [255, 138, 30];
const EDGE = [138, 16, 16];

/** Graine fixe du motif d'éclats. */
const SPARK_SEED = 0x5EED5;
const SPARK_COUNT = 14;
const TWO_PI = Math.PI * 2;

/** Éclats : angle, distance relative (0..1) et rayon relatif, tirés une fois pour toutes. */
const SPARKS = (() => {
  const rng = createRng(SPARK_SEED);
  return Object.freeze(Array.from({ length: SPARK_COUNT }, () => Object.freeze({
    angle: rng() * TWO_PI,
    distance: 0.55 + rng() * 0.35,
    radius: 0.05 + rng() * 0.05,
  })));
})();

/**
 * Description de chaque image : rayon de la boule de feu, anneau (rayons intérieur et
 * extérieur, 0 si absent), échelle de distance des éclats (0 si absents), opacité globale
 * et rayon du noyau toujours opaque.
 */
const FRAMES = Object.freeze([
  Object.freeze({ fireball: 0.45, ringIn: 0, ringOut: 0, sparks: 0, alpha: 1, ember: 0.1 }),
  Object.freeze({ fireball: 0.75, ringIn: 0, ringOut: 0, sparks: 0.6, alpha: 1, ember: 0.1 }),
  Object.freeze({ fireball: 0.3, ringIn: 0.55, ringOut: 0.85, sparks: 1, alpha: 1, ember: 0.1 }),
  Object.freeze({ fireball: 0, ringIn: 0.7, ringOut: 0.9, sparks: 1.05, alpha: 0.55, ember: 0.1 }),
]);

/**
 * @typedef {Object} SpriteData
 * @property {number} width
 * @property {number} height
 * @property {Uint8ClampedArray} data  RGBA
 */

/**
 * Les 4 images de l'explosion, de l'amorce à l'extinction. Image 0 : boule orange-jaune ;
 * image 1 : boule plus grande, bord rouge sombre, premiers éclats ; image 2 : boule
 * réduite, anneau rouge sombre et éclats ; image 3 : anneau et éclats pâlis. Un noyau
 * rouge sombre opaque reste au centre de chaque image ; coins transparents.
 * @param {number} [size=EXPLOSION_SPRITE_SIZE] entier dans [16, 256]
 * @returns {ReadonlyArray<SpriteData>} tableau gelé de 4 objets gelés { width, height, data }
 * @throws {RangeError} size hors [16, 256] ou non entier
 */
export function generateExplosionFrames(size = EXPLOSION_SPRITE_SIZE) {
  if (!Number.isInteger(size) || size < MIN_SIZE || size > MAX_SIZE) {
    throw new RangeError(`size must be an integer between ${MIN_SIZE} and ${MAX_SIZE}`);
  }
  return Object.freeze(FRAMES.map((frame) => renderFrame(frame, size)));
}

function renderFrame(frame, size) {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = ((x + 0.5) / size) * 2 - 1;
      const v = ((y + 0.5) / size) * 2 - 1;
      const radius = Math.hypot(u, v);
      const pixel = pixelAt(frame, u, v, radius);
      if (pixel === null) {
        continue;
      }
      const offset = (y * size + x) * 4;
      data[offset] = pixel.color[0];
      data[offset + 1] = pixel.color[1];
      data[offset + 2] = pixel.color[2];
      data[offset + 3] = pixel.alpha;
    }
  }
  return Object.freeze({ width: size, height: size, data });
}

/** Couleur et alpha d'un texel, ou null s'il est transparent. */
function pixelAt(frame, u, v, radius) {
  if (radius <= frame.ember) {
    return { color: EDGE, alpha: 255 };
  }
  if (radius <= frame.fireball) {
    // Yellow core -> orange -> dark red rim, by relative radius inside the ball.
    const t = radius / frame.fireball;
    const color = t < 0.5 ? lerp(CORE, MID, t / 0.5) : lerp(MID, EDGE, (t - 0.5) / 0.5);
    return { color, alpha: Math.round(255 * frame.alpha) };
  }
  if (frame.ringOut > 0 && radius >= frame.ringIn && radius <= frame.ringOut) {
    const t = (radius - frame.ringIn) / (frame.ringOut - frame.ringIn);
    // Brightest in the middle of the ring, fading at both edges.
    const strength = 1 - Math.abs(t * 2 - 1);
    const color = lerp(EDGE, MID, strength * 0.6);
    return { color, alpha: Math.round(255 * frame.alpha * (0.35 + 0.65 * strength)) };
  }
  if (frame.sparks > 0 && isSpark(u, v, frame.sparks)) {
    return { color: MID, alpha: Math.round(255 * frame.alpha) };
  }
  return null;
}

function isSpark(u, v, scale) {
  for (const spark of SPARKS) {
    const distance = Math.min(0.95, spark.distance * scale);
    const du = u - Math.cos(spark.angle) * distance;
    const dv = v - Math.sin(spark.angle) * distance;
    if (du * du + dv * dv <= spark.radius * spark.radius) {
      return true;
    }
  }
  return false;
}

function lerp(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/**
 * Forme de sprite à passer à drawFpsView : { x, y, kind, worldSize, elevation, emissive }
 * gelé. L'image dépend de l'âge : k = min(3, floor(age / duration * 4)).
 * @param {{ x: number, y: number, age: number }} explosion
 * @param {number} duration  durée d'animation, en s, finie et > 0
 * @returns {{ x: number, y: number, kind: string, worldSize: number, elevation: number,
 *             emissive: true }}
 * @throws {TypeError} explosion mal formée (x, y ou age non finis)
 * @throws {RangeError} age < 0 ; duration non finie ou <= 0
 */
export function explosionFrameSprite(explosion, duration) {
  if (explosion === null || typeof explosion !== 'object') {
    throw new TypeError('explosion must be an object');
  }
  if (!Number.isFinite(explosion.x) || !Number.isFinite(explosion.y)
    || !Number.isFinite(explosion.age)) {
    throw new TypeError('explosion must have finite x, y and age');
  }
  if (typeof duration !== 'number' || !Number.isFinite(duration) || !(duration > 0)) {
    throw new RangeError('duration must be a finite number > 0');
  }
  if (explosion.age < 0) {
    throw new RangeError('explosion.age must be >= 0');
  }
  const index = Math.min(
    EXPLOSION_FRAME_COUNT - 1,
    Math.floor((explosion.age / duration) * EXPLOSION_FRAME_COUNT),
  );
  return Object.freeze({
    x: explosion.x,
    y: explosion.y,
    kind: EXPLOSION_FRAME_KINDS[index],
    worldSize: EXPLOSION_WORLD_SIZE,
    elevation: EXPLOSION_ELEVATION,
    emissive: true,
  });
}
