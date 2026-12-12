// Animation de victoire : particules déterministes et état d'une image à l'instant t.
// Calcul pur en coordonnées normalisées [0, 1] : aucun DOM, aucun canvas.
import { createRng } from '../maze/random.js';

export const VICTORY_ANIMATION = Object.freeze({
  duration: 2.4, // s
  particleCount: 70,
  seed: 0x5EC0DE, // particules identiques à chaque victoire
});

/** s : montée du halo (ease-out). */
const GLOW_DURATION = 1.6;
/** Voile blanc : un seul pic, doux (risque photosensible). Temps en secondes. */
const FLASH_START = 0.5;
const FLASH_PEAK_TIME = 0.9;
const FLASH_END = 1.4;
const FLASH_PEAK = 0.35;
/** s : apparition progressive des particules. */
const FADE_IN = 0.3;

/**
 * Particules tirées par createRng(seed).
 * x0 : abscisse [0, 1) ; speed : montée en hauteurs de vue par seconde ; size : px CSS ;
 * phase [0, 1) : hauteur de départ, oscillation et opacité.
 * @param {number} [count=VICTORY_ANIMATION.particleCount]  entier >= 0
 * @param {number} [seed=VICTORY_ANIMATION.seed]
 * @returns {ReadonlyArray<{ x0: number, speed: number, size: number, phase: number }>}  gelé
 * @throws {TypeError|RangeError} count ou seed invalide
 */
export function createVictoryParticles(
  count = VICTORY_ANIMATION.particleCount,
  seed = VICTORY_ANIMATION.seed,
) {
  if (typeof count !== 'number') {
    throw new TypeError('count must be a number');
  }
  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError('count must be an integer >= 0');
  }
  const rng = createRng(seed);
  return Object.freeze(Array.from({ length: count }, () => Object.freeze({
    x0: rng(),
    speed: 0.15 + rng() * 0.3,
    size: 2 + rng() * 3,
    phase: rng(),
  })));
}

/** Pic unique de FLASH_PEAK à FLASH_PEAK_TIME, nul hors de ]FLASH_START, FLASH_END[. */
function flashAt(t) {
  if (t <= FLASH_START || t >= FLASH_END) return 0;
  const u = t < FLASH_PEAK_TIME
    ? (t - FLASH_START) / (FLASH_PEAK_TIME - FLASH_START)
    : (FLASH_END - t) / (FLASH_END - FLASH_PEAK_TIME);
  return FLASH_PEAK * u;
}

function particleAt({ x0, speed, size, phase }, t) {
  const x = Math.min(1, Math.max(0, x0 + 0.02 * Math.sin(2 * Math.PI * (phase + t * 0.8))));
  const y = 0.7 + phase * 0.5 - speed * t;
  const visible = y >= 0 && y <= 1;
  const alpha = visible ? Math.min(1, t / FADE_IN) * (0.6 + 0.4 * x0) : 0;
  return Object.freeze({ x, y, size, alpha });
}

/**
 * État d'une image, coordonnées normalisées [0, 1] (le renderer multiplie par la taille).
 * reducedMotion : glow = 1, flash = 0, aucune particule, done = true.
 * @param {ReadonlyArray<{ x0: number, speed: number, size: number, phase: number }>} particles
 * @param {number} t  s depuis la victoire, borné à [0, duration]
 * @param {{ reducedMotion?: boolean }} [options]
 * @returns {{ glow: number, flash: number,
 *             particles: ReadonlyArray<{ x: number, y: number, size: number, alpha: number }>,
 *             done: boolean }}  gelé
 * @throws {TypeError} particles non tableau, t non nombre ou NaN
 */
export function victoryFrame(particles, t, options) {
  if (!Array.isArray(particles)) {
    throw new TypeError('particles must be an array');
  }
  if (typeof t !== 'number' || Number.isNaN(t)) {
    throw new TypeError('t must be a number');
  }
  if (options?.reducedMotion === true) {
    return Object.freeze({ glow: 1, flash: 0, particles: Object.freeze([]), done: true });
  }
  const time = Math.min(VICTORY_ANIMATION.duration, Math.max(0, t));
  const remaining = 1 - Math.min(1, time / GLOW_DURATION);
  return Object.freeze({
    glow: 1 - remaining * remaining,
    flash: flashAt(time),
    particles: Object.freeze(particles.map((particle) => particleAt(particle, time))),
    done: t >= VICTORY_ANIMATION.duration,
  });
}
