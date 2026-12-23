// Manche de la Chasse : joueur, N monstres, boules, explosions, réapparitions, compteur.
// Logique pure : aucun DOM, aucune horloge, aucun audio, aucun hasard hors graine.
// La Fuite ne passe jamais par ce module (src/game/round.js reste sa manche).
//
// Ordre d'une image (contrat, plan docs/design/version-tir.md §3.4) :
// 1. Manche finie : même référence, events vide.
// 2. time += dt, applyMouseTurn, stepPlayer, running, advanceStats, puis checkVictory si la
//    porte est ouverte (isExitLocked faux au début de l'image). Victoire : on s'arrête là (la
//    sortie passe avant tout). Porte verrouillée : le joueur peut se tenir dans la tuile de
//    sortie sans gagner ; il gagne à l'image qui suit l'ouverture.
// 3. fireCooldown = max(0, fireCooldown - dt). Si fire === true, fireCooldown === 0 et moins
//    de SHOT.maxProjectiles boules : une boule est créée, fireCooldown = settings.fireCooldown,
//    événement SHOT { x, y } (position du joueur).
// 4. Chaque monstre vivant fait stepMonster (monsterRunning si le joueur court) ; ses
//    événements sont concaténés dans l'ordre des emplacements.
// 5. stepProjectiles contre les monstres vivants (position de fin d'étape 4). Chaque touche
//    vide l'emplacement (respawnRemaining = respawnDelay), kills += 1, ajoute une explosion
//    { x, y, age: 0 } et émet EXPLOSION { x, y, pathDistance } (celle du monstre détruit).
//    Quand kills atteint killsRequired, UNLOCK est émis (une seule fois par manche).
// 6. Les explosions antérieures vieillissent de dt ; retirées à explosionDuration.
// 7. Réapparitions : chaque emplacement vide avec respawnRemaining > 0 (hors emplacements
//    vidés à l'étape 5 de cette image) décroît de dt ; à 0, le monstre réapparaît et
//    RESPAWN { x, y, pathDistance } est émis.
// 8. Défaite si un monstre vivant attrape le joueur : la touche passe avant le contact.
//
// Contrat de graine de la Chasse : monsterSeedFor, l'ordre des tuiles avoid (monstres
// 0..i-1), RESPAWN_SEED_SALT, l'ordre des tirages de réapparition (index, rngState,
// respawnRngState) et l'ordre des emplacements. Le monstre 0 est celui de la Fuite.
//
// Coût : une réapparition = un BFS (tileDistances depuis le joueur), au plus une par mort.

import { createPlayer } from './player.js';
import { stepPlayer } from './movement.js';
import { applyMouseTurn } from './mouse-look.js';
import { createMonster, createMonsterAt, isCatching, stepMonster } from './monster.js';
import {
  createProjectile, pointBlankHit, SHOT, stepProjectiles,
} from './projectile.js';
import { tileAt, tileDistances, UNREACHABLE } from './pathfinding.js';
import {
  checkVictory,
  createGameState,
  declareDefeat,
  isGameOver,
} from './game-state.js';
import { advanceStats, createRoundStats } from './round-stats.js';
import { difficultySettings } from './difficulty.js';
import { dangerLevel } from './danger.js';
import { GAME_VARIANT, isMonsterCount } from './game-variant.js';
import { createRng, MAX_SEED, randomInt } from '../maze/random.js';

/** Réglages de la manche Chasse. Unités : secondes, fraction de distance. */
export const SHOOTER = Object.freeze({
  respawnDelay: 2, // s between the explosion and the respawn
  respawnGrace: 1, // s of stillness of the respawned monster
  respawnMinFraction: 0.5, // tile at >= ceil(0.5 * max distance) from the player
  explosionDuration: 0.6, // s of animation
});

/** Événements propres à la Chasse (en plus de ceux du monstre). */
export const SHOOTER_EVENT = Object.freeze({
  SHOT: 'shot',
  EXPLOSION: 'explosion',
  RESPAWN: 'respawn',
  UNLOCK: 'unlock',
});

/** Graine des réapparitions : (seed ^ RESPAWN_SEED_SALT) >>> 0. Contrat de graine. */
export const RESPAWN_SEED_SALT = 0xC2B2AE35;

const NO_EVENTS = Object.freeze([]);
const EMPTY_LIST = NO_EVENTS;

/**
 * @typedef {Object} ShooterSlot  objet gelé
 * @property {object|null} monster  MonsterState gelé, ou null (détruit)
 * @property {number} respawnRemaining  s avant la réapparition (0 si vivant)
 */

/**
 * @typedef {Object} ShooterRound  objet gelé
 * @property {'shooter'} variant
 * @property {object} grid      TileGrid (référence)
 * @property {object} exit      Exit gelé (référence)
 * @property {object} settings  réglages de difficulté gelés
 * @property {object} player    Player gelé
 * @property {object} state     GameState gelé
 * @property {number} time      s de jeu, >= 0
 * @property {object} stats     RoundStats gelé
 * @property {ReadonlyArray<ShooterSlot>} slots  N emplacements gelés
 * @property {ReadonlyArray<object>} projectiles  boules gelées
 * @property {ReadonlyArray<{ x: number, y: number, age: number }>} explosions  gelées
 * @property {number} kills  monstres détruits
 * @property {number} killsRequired  monstres à détruire pour ouvrir la sortie, >= 1
 * @property {number} fireCooldown  s avant le prochain tir possible, >= 0
 * @property {number} respawnRngState  uint32, état du tirage des réapparitions
 */

/**
 * Graine du monstre d'indice index : seed pour 0, sinon (seed ^ imul(index, 0x9E3779B9)) >>> 0.
 * @param {number} seed  entier dans [0, MAX_SEED]
 * @param {number} index  entier >= 0
 * @returns {number} uint32
 * @throws {TypeError} seed ou index non numérique
 * @throws {RangeError} seed hors bornes, index non entier ou négatif
 */
export function monsterSeedFor(seed, index) {
  if (typeof seed !== 'number' || typeof index !== 'number') {
    throw new TypeError('seed and index must be numbers');
  }
  if (!Number.isInteger(seed) || seed < 0 || seed > MAX_SEED) {
    throw new RangeError(`seed must be an integer between 0 and ${MAX_SEED}`);
  }
  if (!Number.isInteger(index) || index < 0) {
    throw new RangeError('index must be an integer >= 0');
  }
  if (index === 0) return seed;
  return (seed ^ Math.imul(index, 0x9E3779B9)) >>> 0;
}

/**
 * @param {unknown} round
 * @throws {TypeError} manche Chasse mal formée
 */
function assertShooterRound(round) {
  if (
    round === null
    || typeof round !== 'object'
    || round.variant !== GAME_VARIANT.SHOOTER
    || round.state === null
    || typeof round.state !== 'object'
    || round.player === null
    || typeof round.player !== 'object'
    || round.settings === null
    || typeof round.settings !== 'object'
    || typeof round.settings.fireCooldown !== 'number'
    || !Number.isFinite(round.settings.fireCooldown)
    || round.settings.fireCooldown <= 0
    || typeof round.time !== 'number'
    || !Number.isFinite(round.time)
    || !Array.isArray(round.slots)
    || round.slots.length < 1
    || !round.slots.every((slot) => slot !== null && typeof slot === 'object'
      && (slot.monster === null || typeof slot.monster === 'object')
      && typeof slot.respawnRemaining === 'number' && Number.isFinite(slot.respawnRemaining))
    || !Array.isArray(round.projectiles)
    || !Array.isArray(round.explosions)
    || !Number.isInteger(round.kills)
    || round.kills < 0
    || !Number.isInteger(round.killsRequired)
    || round.killsRequired < 1
    || typeof round.fireCooldown !== 'number'
    || !Number.isFinite(round.fireCooldown)
    || !Number.isInteger(round.respawnRngState)
    || round.respawnRngState < 0
    || round.respawnRngState > MAX_SEED
  ) {
    throw new TypeError('round must be a shooter round');
  }
}

/**
 * Manche Chasse neuve : joueur au départ, N monstres déterministes par graine (le monstre 0
 * est celui de la Fuite), aucune boule, compteur à zéro. La sortie est verrouillée jusqu'à ce
 * que monsterCount monstres soient détruits (un monstre réapparu compte à nouveau).
 * @param {{ grid: object, seed: number, exit: object, difficulty: string,
 *           monsterCount: number }} options
 * @returns {Readonly<ShooterRound>}
 * @throws {RangeError} monsterCount invalide (isMonsterCount)
 * @throws {TypeError|RangeError|Error} comme difficultySettings / createPlayer / createMonster
 */
export function createShooterRound({ grid, seed, exit, difficulty, monsterCount } = {}) {
  if (!isMonsterCount(monsterCount)) {
    throw new RangeError('monsterCount must be an integer between 1 and 5');
  }
  const settings = difficultySettings(difficulty);
  const player = createPlayer(grid);
  const slots = [];
  const avoid = [];
  for (let index = 0; index < monsterCount; index += 1) {
    const placement = index === 0 ? { exit } : { exit, avoid: avoid.slice() };
    const monster = createMonster(grid, monsterSeedFor(seed, index), placement, settings.monster);
    avoid.push({ tx: monster.tx, ty: monster.ty });
    slots.push(Object.freeze({ monster, respawnRemaining: 0 }));
  }
  return Object.freeze({
    variant: GAME_VARIANT.SHOOTER,
    grid,
    exit,
    settings,
    player,
    state: createGameState(),
    time: 0,
    stats: createRoundStats(),
    slots: Object.freeze(slots),
    projectiles: EMPTY_LIST,
    explosions: EMPTY_LIST,
    kills: 0,
    killsRequired: monsterCount,
    fireCooldown: 0,
    respawnRngState: (seed ^ RESPAWN_SEED_SALT) >>> 0,
  });
}

/**
 * Une image de jeu (ordre de l'en-tête du module).
 * @param {ShooterRound} round
 * @param {object} intent intention de déplacement (validée par stepPlayer)
 * @param {number} dt secondes
 * @param {number} [turn=0] rotation à la souris (rad), appliquée avant le déplacement
 * @param {boolean} [fire=false] tir demandé pendant cette image
 * @returns {{ round: Readonly<ShooterRound>, events: readonly object[],
 *             monsterStepped: boolean, ended: boolean, running: boolean }}
 *   events : SHOT, événements des monstres (TURN, HUNT, SPOT), EXPLOSION, UNLOCK, RESPAWN, dans
 *   l'ordre des étapes ; monsterStepped : étape 4 exécutée ; ended : true seulement au pas
 *   où le statut devient final ; running : comme stepRound
 * @throws {TypeError} manche mal formée (et erreurs des fonctions composées)
 */
export function stepShooterRound(round, intent, dt, turn = 0, fire = false) {
  assertShooterRound(round);
  if (isGameOver(round.state)) {
    return Object.freeze({
      round, events: NO_EVENTS, monsterStepped: false, ended: false, running: false,
    });
  }
  // 2. Player, stats, victory.
  const time = round.time + dt;
  const turned = applyMouseTurn(round.player, turn);
  const player = stepPlayer(turned, intent, dt, round.grid);
  const running = intent.run === true && (player.x !== turned.x || player.y !== turned.y);
  const stats = advanceStats(round.stats, dt, turned, player);
  let state = isExitLocked(round) ? round.state : checkVictory(round.state, player, round.exit);
  if (isGameOver(state)) {
    const won = Object.freeze({ ...round, player, state, time, stats });
    return Object.freeze({
      round: won, events: NO_EVENTS, monsterStepped: false, ended: true, running,
    });
  }

  const elapsed = typeof dt === 'number' && dt > 0 ? dt : 0;
  const events = [];

  // 3. Shot.
  let fireCooldown = Math.max(0, round.fireCooldown - elapsed);
  let projectiles = round.projectiles;
  let fired = false;
  if (fire === true && fireCooldown === 0 && projectiles.length < SHOT.maxProjectiles) {
    fired = true;
    fireCooldown = round.settings.fireCooldown;
    events.push(Object.freeze({ type: SHOOTER_EVENT.SHOT, x: player.x, y: player.y }));
  }

  // 4. Monsters.
  const options = running ? round.settings.monsterRunning : round.settings.monster;
  const slots = round.slots.map((slot) => {
    if (slot.monster === null) return { ...slot };
    const step = stepMonster(slot.monster, player, dt, round.grid, options);
    events.push(...step.events);
    return { monster: step.monster, respawnRemaining: slot.respawnRemaining };
  });

  // 5. Balls against live monsters.
  const targets = [];
  slots.forEach((slot, index) => {
    if (slot.monster !== null) {
      targets.push({ slot: index, x: slot.monster.x, y: slot.monster.y });
    }
  });
  // A monster at point-blank range is hit by the shot itself; otherwise the ball flies.
  const pointBlank = fired ? pointBlankHit(player, targets) : null;
  if (fired && pointBlank === null) {
    projectiles = Object.freeze([...projectiles, createProjectile(player)]);
  }
  const shots = stepProjectiles(projectiles, dt, round.grid, targets);
  projectiles = shots.projectiles;
  const hitsNow = [...shots.hits];
  if (pointBlank !== null && !hitsNow.some((hit) => hit.slot === pointBlank.slot)) {
    hitsNow.push(pointBlank);
  }
  let kills = round.kills;
  const emptied = new Set();
  const newExplosions = [];
  for (const hit of hitsNow) {
    const destroyed = slots[hit.slot].monster;
    slots[hit.slot] = { monster: null, respawnRemaining: SHOOTER.respawnDelay };
    emptied.add(hit.slot);
    kills += 1;
    newExplosions.push(Object.freeze({ x: hit.x, y: hit.y, age: 0 }));
    events.push(Object.freeze({
      type: SHOOTER_EVENT.EXPLOSION,
      x: hit.x,
      y: hit.y,
      pathDistance: destroyed.pathDistance,
    }));
  }
  if (isExitLocked(round) && kills >= round.killsRequired) {
    events.push(Object.freeze({ type: SHOOTER_EVENT.UNLOCK }));
  }

  // 6. Explosions age.
  const explosions = [];
  for (const explosion of round.explosions) {
    const age = explosion.age + elapsed;
    if (age < SHOOTER.explosionDuration) {
      explosions.push(Object.freeze({ x: explosion.x, y: explosion.y, age }));
    }
  }
  explosions.push(...newExplosions);

  // 7. Respawns.
  let respawnRngState = round.respawnRngState;
  slots.forEach((slot, index) => {
    if (slot.monster !== null || emptied.has(index) || slot.respawnRemaining <= 0) return;
    const remaining = slot.respawnRemaining - elapsed;
    if (remaining > 0) {
      slots[index] = { monster: null, respawnRemaining: remaining };
      return;
    }
    const spawn = respawnTile(round, player, slots, respawnRngState);
    if (spawn === null) {
      slots[index] = { monster: null, respawnRemaining: 0 };
      return;
    }
    respawnRngState = spawn.respawnRngState;
    const monster = createMonsterAt(round.grid, spawn.tx, spawn.ty, spawn.rngState, {
      ...round.settings.monster,
      graceDuration: SHOOTER.respawnGrace,
      pathDistance: spawn.distance,
    });
    slots[index] = { monster, respawnRemaining: 0 };
    events.push(Object.freeze({
      type: SHOOTER_EVENT.RESPAWN,
      x: monster.x,
      y: monster.y,
      pathDistance: monster.pathDistance,
    }));
  });

  // 8. Defeat by any live monster (hits already removed).
  if (slots.some((slot) => slot.monster !== null && isCatching(slot.monster, player))) {
    state = declareDefeat(state);
  }

  const next = Object.freeze({
    ...round,
    player,
    state,
    time,
    stats,
    slots: Object.freeze(slots.map((slot) => Object.freeze(slot))),
    projectiles,
    explosions: explosions.length === 0 ? EMPTY_LIST : Object.freeze(explosions),
    kills,
    fireCooldown,
    respawnRngState,
  });
  return Object.freeze({
    round: next,
    events: events.length === 0 ? NO_EVENTS : Object.freeze(events),
    monsterStepped: true,
    ended: isGameOver(state),
    running,
  });
}

/**
 * Tuile de réapparition (plan §3.5) : un BFS depuis la tuile du joueur, puis tirages.
 * @param {ShooterRound} round
 * @param {{ x: number, y: number }} player
 * @param {ReadonlyArray<{ monster: object|null }>} slots  état de travail (monstres vivants)
 * @param {number} rngState  respawnRngState courant
 * @returns {{ tx: number, ty: number, distance: number, rngState: number,
 *             respawnRngState: number } | null}  null si aucune tuile possible
 */
function respawnTile(round, player, slots, rngState) {
  const { grid, exit } = round;
  const { width, height } = grid;
  const { tx: ptx, ty: pty } = tileAt(player.x, player.y);
  const dist = tileDistances(grid, ptx, pty);
  const playerIndex = pty * width + ptx;
  const exitIndex = exit ? exit.ty * width + exit.tx : -1;
  const occupied = new Set();
  for (const slot of slots) {
    if (slot.monster !== null) {
      const { tx, ty } = tileAt(slot.monster.x, slot.monster.y);
      occupied.add(ty * width + tx);
    }
  }

  let maxDist = 0;
  for (let ty = 1; ty < height; ty += 2) {
    for (let tx = 1; tx < width; tx += 2) {
      const d = dist[ty * width + tx];
      if (d > maxDist) maxDist = d;
    }
  }
  const threshold = Math.ceil(SHOOTER.respawnMinFraction * maxDist);

  let candidates = [];
  const fallback = [];
  for (let ty = 1; ty < height; ty += 2) {
    for (let tx = 1; tx < width; tx += 2) {
      const index = ty * width + tx;
      const d = dist[index];
      if (d === UNREACHABLE || index === playerIndex) continue;
      fallback.push(index);
      if (index === exitIndex || occupied.has(index)) continue;
      if (d >= threshold) candidates.push(index);
    }
  }
  if (candidates.length === 0) candidates = fallback;
  if (candidates.length === 0) return null;

  const r = createRng(rngState);
  const chosen = candidates[randomInt(r, candidates.length)];
  const monsterRng = randomInt(r, MAX_SEED + 1);
  const nextRng = randomInt(r, MAX_SEED + 1);
  const tx = chosen % width;
  return {
    tx,
    ty: (chosen - tx) / width,
    distance: dist[chosen],
    rngState: monsterRng,
    respawnRngState: nextRng,
  };
}

/**
 * Porte de sortie verrouillée : pas encore assez de monstres détruits. Une fois ouverte, elle
 * le reste (kills ne diminue jamais).
 * @param {ShooterRound} round
 * @returns {boolean}
 * @throws {TypeError} manche mal formée
 */
export function isExitLocked(round) {
  assertShooterRound(round);
  return round.kills < round.killsRequired;
}

/**
 * Part restante du délai de tir, pour la barre : 0 si la manche est finie, sinon
 * clamp(round.fireCooldown / round.settings.fireCooldown, 0, 1).
 * @param {ShooterRound} round
 * @returns {number} 0..1 (1 juste après un tir, 0 = tir possible)
 * @throws {TypeError} manche mal formée
 */
export function fireCooldownFraction(round) {
  assertShooterRound(round);
  if (isGameOver(round.state)) return 0;
  return Math.min(1, Math.max(0, round.fireCooldown / round.settings.fireCooldown));
}

/**
 * @param {ShooterRound} round
 * @returns {boolean} statut final (won ou lost)
 * @throws {TypeError} manche mal formée
 */
export function isShooterRoundOver(round) {
  assertShooterRound(round);
  return isGameOver(round.state);
}

/**
 * Niveau de danger : 0 en fin de manche ; sinon le maximum de dangerLevel(pathDistance) sur
 * les monstres vivants hors grâce (0 s'il n'y en a aucun).
 * @param {ShooterRound} round
 * @returns {number} 0..1
 * @throws {TypeError} manche mal formée
 */
export function shooterRoundDanger(round) {
  assertShooterRound(round);
  if (isGameOver(round.state)) return 0;
  let level = 0;
  for (const slot of round.slots) {
    if (slot.monster === null || slot.monster.graceRemaining > 0) continue;
    level = Math.max(level, dangerLevel(slot.monster.pathDistance));
  }
  return level;
}

/**
 * Monstres vivants, dans l'ordre des emplacements (rendu, son, replay).
 * @param {ShooterRound} round
 * @returns {ReadonlyArray<{ slot: number, monster: object }>} gelé (entrées gelées)
 * @throws {TypeError} manche mal formée
 */
export function liveMonsters(round) {
  assertShooterRound(round);
  const live = [];
  round.slots.forEach((slot, index) => {
    if (slot.monster !== null) live.push(Object.freeze({ slot: index, monster: slot.monster }));
  });
  return Object.freeze(live);
}
