// Hunt balls: creation in front of the player and straight-line motion with walls and hits.
// Pure, no DOM; imports only ../maze/grid.js.
//
// A ball moves by substeps of at most SHOT.maxSubstep tiles, so it never crosses a one-tile
// wall even with the largest dt. In each substep, the first live monster (slot order) whose
// distance to the substep segment is <= hitRadius is hit, then the wall is checked.

import { isWallTile } from '../maze/grid.js';

/** Réglages des boules. Unités : tuiles et secondes. */
export const SHOT = Object.freeze({
  speed: 10, // tiles / s (run 4.5)
  spawnOffset: 0.25, // tiles in front of the player
  hitRadius: 0.45, // ball-monster distance that triggers the explosion
  maxLifetime: 3, // s, safety net (range 30 tiles)
  maxSubstep: 0.2, // tiles per substep (no wall crossing)
  maxProjectiles: 8, // beyond, the shot is refused
  worldSize: 0.22, // sprite size
});

/** Borne du pas de temps, égale à MOVEMENT.maxDt (movement.js n'est pas importé ici). */
const MAX_DT = 0.1;

const EMPTY = Object.freeze([]);

/**
 * @typedef {{ x: number, y: number, dx: number, dy: number, age: number }} Projectile
 *  objet gelé ; (dx, dy) vecteur unitaire de direction ; age en secondes
 */

/**
 * Boule neuve partant de player + (cos, sin)(angle) * spawnOffset.
 * @param {{ x: number, y: number, angle: number }} player
 * @returns {Projectile}
 * @throws {TypeError} player mal formé (x, y ou angle non fini)
 */
export function createProjectile(player) {
  if (player === null || typeof player !== 'object'
    || !isFiniteNumber(player.x) || !isFiniteNumber(player.y) || !isFiniteNumber(player.angle)) {
    throw new TypeError('player must have finite x, y and angle');
  }
  const dx = Math.cos(player.angle);
  const dy = Math.sin(player.angle);
  return Object.freeze({
    x: player.x + dx * SHOT.spawnOffset,
    y: player.y + dy * SHOT.spawnOffset,
    dx,
    dy,
    age: 0,
  });
}

/**
 * Touches à bout portant : un monstre dont la distance au segment joueur -> point d'apparition
 * de la boule est <= hitRadius est touché au tir, car la boule, née devant le joueur, ne
 * balaierait jamais cette zone. Le premier monstre (ordre des emplacements) est touché.
 * @param {{ x: number, y: number, angle: number }} player
 * @param {ReadonlyArray<{ slot: number, x: number, y: number }>} targets  monstres vivants
 * @returns {{ slot: number, x: number, y: number } | null}
 */
export function pointBlankHit(player, targets) {
  const ball = createProjectile(player);
  validateTargets(targets);
  const target = targets.find((candidate) => segmentDistance(
    candidate.x, candidate.y, player.x, player.y, ball.x, ball.y,
  ) <= SHOT.hitRadius);
  return target === undefined ? null : Object.freeze({ slot: target.slot, x: target.x, y: target.y });
}

/**
 * Avance chaque boule par sous-pas de maxSubstep au plus. Une boule s'arrête :
 * - si elle est déjà dans une tuile mur (née dans un mur) ou dès qu'un sous-pas la met dans
 *   une tuile mur (isWallTile(floor(x), floor(y))) : entrée dans walls ;
 * - au premier monstre (ordre des emplacements) dont la distance au segment du sous-pas est
 *   <= hitRadius : entrée dans hits (position du monstre) ;
 * - à age >= maxLifetime (sans entrée).
 * Un monstre est touché au plus une fois par pas. dt borné à [0, MOVEMENT.maxDt] (négatif,
 * NaN ou non numérique -> 0) ; dt nul -> projectiles inchangés, aucune touche.
 * @param {ReadonlyArray<Projectile>} projectiles  liste gelée
 * @param {number} dt  secondes
 * @param {{ width: number, height: number, tiles: Uint8Array }} grid
 * @param {ReadonlyArray<{ slot: number, x: number, y: number }>} targets  monstres vivants
 * @returns {{ projectiles: ReadonlyArray<Projectile>,
 *             hits: ReadonlyArray<{ slot: number, x: number, y: number }>,
 *             walls: ReadonlyArray<{ x: number, y: number }> }}  gelé (profond)
 * @throws {TypeError} projectiles, grid ou targets mal formé
 */
export function stepProjectiles(projectiles, dt, grid, targets) {
  validateProjectiles(projectiles);
  validateGrid(grid);
  validateTargets(targets);
  const step = typeof dt === 'number' && dt > 0 ? Math.min(dt, MAX_DT) : 0;
  if (step === 0) {
    return Object.freeze({ projectiles, hits: EMPTY, walls: EMPTY });
  }

  const kept = [];
  const hits = [];
  const walls = [];
  const hitSlots = new Set();
  const distance = SHOT.speed * step;
  const substeps = Math.max(1, Math.ceil(distance / SHOT.maxSubstep));
  const length = distance / substeps;

  for (const ball of projectiles) {
    if (isWallTile(grid, Math.floor(ball.x), Math.floor(ball.y))) {
      walls.push(Object.freeze({ x: ball.x, y: ball.y }));
      continue;
    }
    let { x, y } = ball;
    let stopped = false;
    for (let i = 0; i < substeps && !stopped; i += 1) {
      const nx = x + ball.dx * length;
      const ny = y + ball.dy * length;
      const target = targets.find((candidate) => !hitSlots.has(candidate.slot)
        && segmentDistance(candidate.x, candidate.y, x, y, nx, ny) <= SHOT.hitRadius);
      if (target !== undefined) {
        hitSlots.add(target.slot);
        hits.push(Object.freeze({ slot: target.slot, x: target.x, y: target.y }));
        stopped = true;
      } else if (isWallTile(grid, Math.floor(nx), Math.floor(ny))) {
        walls.push(Object.freeze({ x: nx, y: ny }));
        stopped = true;
      }
      x = nx;
      y = ny;
    }
    if (stopped) continue;
    const age = ball.age + step;
    if (age >= SHOT.maxLifetime) continue;
    kept.push(Object.freeze({ x, y, dx: ball.dx, dy: ball.dy, age }));
  }

  return Object.freeze({
    projectiles: Object.freeze(kept),
    hits: hits.length === 0 ? EMPTY : Object.freeze(hits),
    walls: walls.length === 0 ? EMPTY : Object.freeze(walls),
  });
}

/**
 * Distance du point (px, py) au segment [(ax, ay), (bx, by)].
 * @returns {number}
 */
function segmentDistance(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const lengthSq = vx * vx + vy * vy;
  let t = lengthSq > 0 ? ((px - ax) * vx + (py - ay) * vy) / lengthSq : 0;
  t = Math.min(1, Math.max(0, t));
  return Math.hypot(px - (ax + vx * t), py - (ay + vy * t));
}

function validateProjectiles(projectiles) {
  if (!Array.isArray(projectiles) || !projectiles.every((ball) => ball !== null
    && typeof ball === 'object'
    && isFiniteNumber(ball.x) && isFiniteNumber(ball.y)
    && isFiniteNumber(ball.dx) && isFiniteNumber(ball.dy)
    && isFiniteNumber(ball.age) && ball.age >= 0)) {
    throw new TypeError('projectiles must be an array of projectiles');
  }
}

function validateTargets(targets) {
  if (!Array.isArray(targets) || !targets.every((target) => target !== null
    && typeof target === 'object' && Number.isInteger(target.slot)
    && isFiniteNumber(target.x) && isFiniteNumber(target.y))) {
    throw new TypeError('targets must be an array of { slot, x, y }');
  }
}

function validateGrid(grid) {
  if (grid === null || typeof grid !== 'object'
    || !Number.isInteger(grid.width) || !Number.isInteger(grid.height)
    || grid.width < 1 || grid.height < 1
    || grid.tiles === null || typeof grid.tiles !== 'object'
    || grid.tiles.length !== grid.width * grid.height) {
    throw new TypeError('grid must be a tile grid');
  }
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}
