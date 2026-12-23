// Plan docs/design/version-tir.md §3.2, §3.4, §3.5 et §6.4 : manche Chasse pure
// (src/game/shooter-round.js). Tests rédigés d'après le plan.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generateMaze } from '../../src/maze/maze.js';
import { toTileGrid, isWallTile } from '../../src/maze/grid.js';
import { createRng, randomInt, MAX_SEED } from '../../src/maze/random.js';
import { findExit } from '../../src/game/exit.js';
import { createRound } from '../../src/game/round.js';
import { createMonster, createMonsterAt, MONSTER } from '../../src/game/monster.js';
import { tileDistances } from '../../src/game/pathfinding.js';
import { GAME_STATUS, isGameOver } from '../../src/game/game-state.js';
import { difficultySettings, DIFFICULTY_IDS } from '../../src/game/difficulty.js';
import { dangerLevel } from '../../src/game/danger.js';
import { SHOT } from '../../src/game/projectile.js';
import {
  SHOOTER,
  SHOOTER_EVENT,
  RESPAWN_SEED_SALT,
  createShooterRound,
  stepShooterRound,
  isExitLocked,
  isShooterRoundOver,
  shooterRoundDanger,
  liveMonsters,
  monsterSeedFor,
  fireCooldownFraction,
} from '../../src/game/shooter-round.js';
import { gridFromRows } from './fps-test-grids.js';

const STILL = Object.freeze({ move: 0, strafe: 0, turn: 0, run: false });
const EPS = 1e-9;

/**
 * Couloir (1..23, 1), sortie au bout : le joueur part en (1.5, 1.5) face à l'est. Les
 * monstres naissent à 11 tuiles ou plus (portée d'une boule : 30 tuiles).
 */
const CORRIDOR = gridFromRows(['#'.repeat(25), `#${'.'.repeat(23)}#`, '#'.repeat(25)]);
const CORRIDOR_EXIT = Object.freeze({ tx: 23, ty: 1 });

function realSetup(width, height, seed) {
  const grid = toTileGrid(generateMaze({ width, height, seed }));
  return { grid, exit: findExit(grid), seed };
}

function corridorRound(monsterCount = 1, seed = 7, difficulty = 'normal') {
  return createShooterRound({ grid: CORRIDOR, seed, exit: CORRIDOR_EXIT, difficulty, monsterCount });
}

/** Remplace des champs d'une manche (manche forgée pour un scénario), gelée. */
function forge(round, fields) {
  return Object.freeze({ ...round, ...fields });
}

function slotsOf(...monsters) {
  return Object.freeze(monsters.map((monster) => Object.freeze({ monster, respawnRemaining: 0 })));
}

/** Enchaîne n images ; rend la dernière manche et tous les événements. */
function run(round, n, dt, { fire = false, intent = STILL } = {}) {
  let r = round;
  const events = [];
  const frames = [];
  for (let i = 0; i < n; i++) {
    const step = stepShooterRound(r, intent, dt, 0, typeof fire === 'function' ? fire(i) : fire);
    events.push(...step.events);
    frames.push(step);
    r = step.round;
  }
  return { round: r, events, frames };
}

const ofType = (events, type) => events.filter((e) => e.type === type);

// ---------------------------------------------------------------------------

describe('constantes', () => {
  test('SHOOTER, SHOOTER_EVENT, RESPAWN_SEED_SALT : valeurs du plan, gelées', () => {
    assert.deepEqual({ ...SHOOTER }, {
      respawnDelay: 2, respawnGrace: 1, respawnMinFraction: 0.5, explosionDuration: 0.6,
    });
    assert.deepEqual({ ...SHOOTER_EVENT }, { SHOT: 'shot', EXPLOSION: 'explosion', RESPAWN: 'respawn', UNLOCK: 'unlock' });
    assert.equal(RESPAWN_SEED_SALT, 0xC2B2AE35);
    assert.ok(Object.isFrozen(SHOOTER));
    assert.ok(Object.isFrozen(SHOOTER_EVENT));
  });
});

describe('monsterSeedFor', () => {
  test('index 0 -> seed ; sinon (seed ^ imul(index, 0x9E3779B9)) >>> 0', () => {
    for (const seed of [0, 1, 42, 123456789, MAX_SEED]) {
      assert.equal(monsterSeedFor(seed, 0), seed);
      for (let i = 1; i < 5; i++) {
        const expected = (seed ^ Math.imul(i, 0x9E3779B9)) >>> 0;
        assert.equal(monsterSeedFor(seed, i), expected, `${seed}, ${i}`);
        assert.ok(expected >= 0 && expected <= MAX_SEED);
      }
    }
  });

  test('graines distinctes pour les 5 emplacements', () => {
    const seeds = new Set([0, 1, 2, 3, 4].map((i) => monsterSeedFor(42, i)));
    assert.equal(seeds.size, 5);
  });
});

describe('createShooterRound', () => {
  for (const [w, h, seed] of [[8, 8, 42], [10, 8, 7], [16, 16, 123], [32, 32, 9]]) {
    test(`${w} x ${h}, graine ${seed} : monstre 0 identique à celui de la Fuite`, () => {
      const { grid, exit } = realSetup(w, h, seed);
      for (const difficulty of DIFFICULTY_IDS) {
        const escape = createRound({ grid, seed, exit, difficulty });
        for (let n = 1; n <= 5; n++) {
          const r = createShooterRound({ grid, seed, exit, difficulty, monsterCount: n });
          assert.deepEqual(r.slots[0].monster, escape.monster, `${difficulty}, ${n} monstres`);
          assert.deepEqual(r.player, escape.player);
        }
      }
    });
  }

  test('N monstres, monstre i = createMonster(monsterSeedFor(seed, i), { exit, avoid })', () => {
    const { grid, exit, seed } = realSetup(16, 16, 2024);
    const settings = difficultySettings('nightmare');
    const r = createShooterRound({ grid, seed, exit, difficulty: 'nightmare', monsterCount: 5 });
    assert.equal(r.slots.length, 5);
    const avoid = [];
    for (let i = 0; i < 5; i++) {
      const expected = createMonster(grid, monsterSeedFor(seed, i), { exit, avoid: [...avoid] }, settings.monster);
      assert.deepEqual(r.slots[i].monster, expected, `emplacement ${i}`);
      assert.equal(r.slots[i].respawnRemaining, 0);
      avoid.push({ tx: expected.tx, ty: expected.ty });
    }
  });

  test('tuiles distinctes, ni départ ni sortie', () => {
    for (const seed of [1, 2, 3, 42, 777]) {
      const { grid, exit } = realSetup(12, 12, seed);
      const r = createShooterRound({ grid, seed, exit, difficulty: 'normal', monsterCount: 5 });
      const tiles = r.slots.map((s) => `${s.monster.tx},${s.monster.ty}`);
      assert.equal(new Set(tiles).size, 5, `graine ${seed} : ${tiles}`);
      for (const s of r.slots) {
        assert.ok(!(s.monster.tx === 1 && s.monster.ty === 1));
        assert.ok(!(s.monster.tx === exit.tx && s.monster.ty === exit.ty));
      }
    }
  });

  test('état initial : variante, compteurs à zéro, aucune boule ni explosion, PLAYING', () => {
    const r = corridorRound(3);
    assert.equal(r.variant, 'shooter');
    assert.equal(r.kills, 0);
    assert.equal(r.fireCooldown, 0);
    assert.equal(r.time, 0);
    assert.equal(r.projectiles.length, 0);
    assert.equal(r.explosions.length, 0);
    assert.equal(r.state.status, GAME_STATUS.PLAYING);
    assert.equal(r.respawnRngState, (7 ^ RESPAWN_SEED_SALT) >>> 0);
    assert.equal(r.grid, CORRIDOR);
    assert.equal(r.exit, CORRIDOR_EXIT);
  });

  test('déterminisme : même entrée -> même manche', () => {
    const { grid, exit, seed } = realSetup(20, 20, 31);
    const a = createShooterRound({ grid, seed, exit, difficulty: 'easy', monsterCount: 4 });
    const b = createShooterRound({ grid, seed, exit, difficulty: 'easy', monsterCount: 4 });
    assert.deepEqual(a, b);
  });

  test('gel : manche, emplacements, listes', () => {
    const r = corridorRound(2);
    for (const o of [r, r.slots, r.slots[0], r.slots[1], r.projectiles, r.explosions, r.player, r.state]) {
      assert.ok(Object.isFrozen(o));
    }
  });

  test('monsterCount invalide -> RangeError', () => {
    for (const monsterCount of [0, 6, 2.5, '3', NaN, -1, undefined, null, Infinity]) {
      assert.throws(() => createShooterRound({
        grid: CORRIDOR, seed: 7, exit: CORRIDOR_EXIT, difficulty: 'normal', monsterCount,
      }), RangeError, String(monsterCount));
    }
  });

  test('erreurs propagées : difficulté inconnue', () => {
    assert.throws(() => createShooterRound({
      grid: CORRIDOR, seed: 1, exit: CORRIDOR_EXIT, difficulty: 'hard', monsterCount: 1,
    }));
  });
});

// ---------------------------------------------------------------------------

describe('stepShooterRound : tir', () => {
  const DT = 1 / 16; // exact en binaire : 8 images = 0,5 s

  test('fire = true : SHOT à la première image, position du joueur, une boule, cooldown', () => {
    const r0 = corridorRound();
    const step = stepShooterRound(r0, STILL, DT, 0, true);
    const shots = ofType(step.events, SHOOTER_EVENT.SHOT);
    assert.equal(shots.length, 1);
    assert.equal(shots[0].x, step.round.player.x);
    assert.equal(shots[0].y, step.round.player.y);
    assert.equal(step.round.projectiles.length, 1);
    assert.equal(step.round.fireCooldown, step.round.settings.fireCooldown);
    assert.equal(step.round.fireCooldown, 0.7);
    assert.ok(Object.isFrozen(step.events));
    assert.ok(Object.isFrozen(shots[0]));
  });

  test('cadence (normal, 0,7 s arrondi à l’image) : tirs aux images 0, 12 et 24', () => {
    const { frames } = run(corridorRound(), 26, DT, { fire: true });
    const shotFrames = frames.map((f, i) => (ofType(f.events, 'shot').length > 0 ? i : -1)).filter((i) => i >= 0);
    assert.deepEqual(shotFrames, [0, 12, 24]);
  });

  test('après un tir, fireCooldown = réglage de chaque difficulté', () => {
    for (const id of DIFFICULTY_IDS) {
      const step = stepShooterRound(corridorRound(1, 7, id), STILL, DT, 0, true);
      assert.equal(step.round.fireCooldown, difficultySettings(id).fireCooldown, id);
    }
  });

  test('facile tire plus souvent que cauchemar sur 3 s', () => {
    const count = (id) => run(corridorRound(1, 7, id), 48, DT, { fire: true }).frames
      .filter((f) => ofType(f.events, 'shot').length > 0).length;
    assert.ok(count('easy') > count('nightmare'));
  });

  test('fire = false : aucun tir', () => {
    const { round, events } = run(corridorRound(), 40, DT, { fire: false });
    assert.equal(ofType(events, 'shot').length, 0);
    assert.equal(round.projectiles.length, 0);
  });

  test('tir après relâchement : le cooldown continue de décroître sans tir', () => {
    const fire = (i) => i === 0 || i === 4 || i === 12;
    const { frames } = run(corridorRound(), 16, DT, { fire });
    const shotFrames = frames.map((f, i) => (ofType(f.events, 'shot').length > 0 ? i : -1)).filter((i) => i >= 0);
    assert.deepEqual(shotFrames, [0, 12], 'image 4 refusée (cooldown), image 12 acceptée');
  });

  test('maxProjectiles : pas de 9e boule, pas de SHOT', () => {
    const r0 = corridorRound();
    const balls = Object.freeze(Array.from({ length: SHOT.maxProjectiles },
      (_, i) => Object.freeze({ x: 3 + i, y: 1.5, dx: 1, dy: 0, age: 0 })));
    const r = forge(r0, { projectiles: balls });
    const step = stepShooterRound(r, STILL, 0.001, 0, true);
    assert.equal(ofType(step.events, 'shot').length, 0);
    assert.ok(step.round.projectiles.length <= SHOT.maxProjectiles);
    assert.equal(step.round.fireCooldown, 0);
  });

  test('les boules avancent à chaque image', () => {
    const a = stepShooterRound(corridorRound(), STILL, DT, 0, true).round;
    const b = stepShooterRound(a, STILL, DT, 0, false).round;
    assert.ok(b.projectiles[0].x > a.projectiles[0].x);
  });
});

describe('stepShooterRound : touche, explosion, réapparition', () => {
  const DT = 0.05;

  /** Tir à t = 0 dans le couloir, jusqu'à la première touche. */
  function shootUntilHit(round) {
    let r = round;
    for (let i = 0; i < 200; i++) {
      const step = stepShooterRound(r, STILL, DT, 0, i === 0);
      const hit = ofType(step.events, SHOOTER_EVENT.EXPLOSION);
      if (hit.length > 0) return { before: r, step, explosion: hit[0], frame: i };
      r = step.round;
    }
    throw new Error('aucune touche');
  }

  test('touche : emplacement vide, kills + 1, EXPLOSION à la position du monstre', () => {
    const r0 = corridorRound(1);
    const { before, step, explosion } = shootUntilHit(r0);
    const victim = before.slots[0].monster;
    assert.equal(step.round.slots[0].monster, null);
    assert.equal(step.round.slots[0].respawnRemaining, SHOOTER.respawnDelay);
    assert.equal(step.round.kills, 1);
    assert.ok(Math.abs(explosion.x - victim.x) < 0.5);
    assert.ok(Math.abs(explosion.y - victim.y) < 0.5);
    assert.equal(typeof explosion.pathDistance, 'number');
    assert.equal(step.round.projectiles.length, 0, 'boule consommée');
    assert.equal(step.round.explosions.length, 1);
    assert.equal(step.round.explosions[0].x, explosion.x);
    assert.equal(step.round.explosions[0].y, explosion.y);
    assert.ok(step.round.explosions[0].age <= DT + EPS);
    assert.equal(liveMonsters(step.round).length, 0);
  });

  test('monstre à bout portant (sur le joueur, derrière) : détruit dès le tir', () => {
    const r0 = corridorRound(1);
    const { x, y } = r0.player;
    for (const [dx, dy] of [[0, 0], [0.3, 0], [-0.15, 0.1]]) {
      const monster = {
        ...r0.slots[0].monster, tx: 1, ty: 1, x: x + dx, y: y + dy, graceRemaining: 5,
      };
      const r = forge(r0, { slots: slotsOf(monster) });
      const step = stepShooterRound(r, STILL, DT, 0, true);
      assert.equal(ofType(step.events, SHOOTER_EVENT.EXPLOSION).length, 1, `${dx},${dy}`);
      assert.equal(step.round.kills, 1);
      assert.equal(step.round.projectiles.length, 0);
    }
  });

  test('monstre en traque devant le joueur : détruit avant le contact, à chaque difficulté', () => {
    for (const id of DIFFICULTY_IDS) {
      for (const dt of [1 / 60, 0.05, 0.1]) {
        for (const tx of [2, 3, 4, 6]) {
          const r0 = corridorRound(1, 7, id);
          const monster = {
            ...r0.slots[0].monster, tx, ty: 1, x: tx + 0.5, y: 1.5, graceRemaining: 0,
          };
          let round = forge(r0, { slots: slotsOf(monster) });
          let exploded = false;
          for (let i = 0; i < 60 && !exploded && !isGameOver(round.state); i++) {
            const step = stepShooterRound(round, STILL, dt, 0, i === 0);
            exploded = ofType(step.events, SHOOTER_EVENT.EXPLOSION).length > 0;
            round = step.round;
          }
          assert.ok(exploded, `${id} dt=${dt} tx=${tx}`);
        }
      }
    }
  });

  test('EXPLOSION.pathDistance = celle du monstre détruit', () => {
    const { explosion } = shootUntilHit(corridorRound(1));
    // Joueur immobile en (1, 1) : la distance de chemin du monstre (pendant sa grâce) est
    // celle de sa tuile de départ.
    const r0 = corridorRound(1);
    assert.equal(explosion.pathDistance, r0.slots[0].monster.pathDistance);
  });

  test('explosion retirée après 0,6 s', () => {
    let r = shootUntilHit(corridorRound(1)).step.round;
    let t = 0;
    while (r.explosions.length > 0 && t < 2) {
      r = stepShooterRound(r, STILL, DT, 0, false).round;
      t += DT;
    }
    assert.ok(t >= SHOOTER.explosionDuration - DT - EPS && t <= SHOOTER.explosionDuration + EPS, `t = ${t}`);
  });

  test('réapparition : pas avant 2 s, une seule fois, RESPAWN, loin du joueur, grâce 1 s', () => {
    const { step } = shootUntilHit(corridorRound(1));
    let r = step.round;
    let t = 0;
    const respawns = [];
    let respawnRound = null;
    for (let i = 0; i < 100; i++) {
      const s = stepShooterRound(r, STILL, DT, 0, false);
      t += DT;
      const ev = ofType(s.events, SHOOTER_EVENT.RESPAWN);
      if (ev.length > 0) {
        respawns.push({ t, ev: ev[0] });
        respawnRound ??= s.round;
      }
      if (respawnRound === null) assert.equal(s.round.slots[0].monster, null, `t = ${t}`);
      r = s.round;
    }
    assert.equal(respawns.length, 1);
    assert.ok(respawns[0].t >= SHOOTER.respawnDelay - EPS, `trop tôt : ${respawns[0].t}`);
    assert.ok(respawns[0].t <= SHOOTER.respawnDelay + DT + EPS, `trop tard : ${respawns[0].t}`);
    const m = respawnRound.slots[0].monster;
    assert.ok(m !== null);
    assert.equal(respawnRound.slots[0].respawnRemaining, 0);
    assert.equal(m.graceRemaining, SHOOTER.respawnGrace);
    assert.equal(m.x, m.tx + 0.5);
    assert.equal(m.y, m.ty + 0.5);
    assert.equal(respawns[0].ev.x, m.x);
    assert.equal(respawns[0].ev.y, m.y);
    assert.equal(isWallTile(CORRIDOR, m.tx, m.ty), false);
    assert.ok(!(m.tx === CORRIDOR_EXIT.tx && m.ty === CORRIDOR_EXIT.ty), 'sur la sortie');
    // Joueur en (1, 1) : dMax = 22 (tuile 23), seuil ceil(0,5 * 22) = 11.
    const d = tileDistances(CORRIDOR, 1, 1)[m.ty * CORRIDOR.width + m.tx];
    assert.ok(d >= 11, `trop près : ${d}`);
    assert.equal(m.tx % 2, 1);
    assert.equal(m.pathDistance, d);
    assert.equal(respawns[0].ev.pathDistance, d);
    assert.equal(respawnRound.kills, 1, 'la réapparition ne touche pas au compteur');
  });

  test('réapparition hors de la tuile d’un autre monstre vivant', () => {
    // 3 monstres : on tue le plus proche, les deux autres restent vivants.
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      let r = shootUntilHit(corridorRound(3, seed)).step.round;
      for (let i = 0; i < 60 && liveMonsters(r).length < 3; i++) {
        r = stepShooterRound(r, STILL, DT, 0, false).round;
      }
      const live = liveMonsters(r);
      assert.equal(live.length, 3, `graine ${seed}`);
      const tiles = live.map(({ monster }) => `${Math.floor(monster.x)},${Math.floor(monster.y)}`);
      assert.equal(new Set(tiles).size, 3, `graine ${seed} : ${tiles}`);
    }
  });

  test('tirage de la réapparition conforme au contrat (index, rngState, respawnRngState)', () => {
    const { step } = shootUntilHit(corridorRound(1, 99));
    let r = step.round;
    const before = r.respawnRngState;
    let respawned = null;
    for (let i = 0; i < 100 && respawned === null; i++) {
      const s = stepShooterRound(r, STILL, DT, 0, false);
      if (ofType(s.events, 'respawn').length > 0) respawned = s.round;
      r = s.round;
    }
    // Candidats : tuiles impaires 13..21 (d = tx - 1 >= 11, sortie 23 exclue), aucun autre monstre.
    const candidates = [];
    for (let tx = 13; tx <= 21; tx += 2) candidates.push(tx);
    const rng = createRng(before);
    const index = randomInt(rng, candidates.length);
    const rngState = randomInt(rng, MAX_SEED + 1);
    const next = randomInt(rng, MAX_SEED + 1);
    const m = respawned.slots[0].monster;
    assert.equal(m.tx, candidates[index]);
    assert.equal(m.ty, 1);
    assert.equal(m.rngState, rngState);
    assert.equal(respawned.respawnRngState, next);
  });

  test('déterminisme : même suite de gestes -> mêmes réapparitions', () => {
    const play = () => {
      let r = corridorRound(3, 12345, 'nightmare');
      const tiles = [];
      for (let i = 0; i < 400; i++) {
        const s = stepShooterRound(r, STILL, DT, 0, i % 3 === 0);
        for (const e of ofType(s.events, 'respawn')) tiles.push(`${e.x},${e.y}`);
        r = s.round;
        if (isShooterRoundOver(r)) break;
      }
      return { r, tiles };
    };
    const a = play();
    const b = play();
    assert.ok(a.tiles.length > 0, 'aucune réapparition');
    assert.deepEqual(a.tiles, b.tiles);
    assert.deepEqual(a.r, b.r);
  });
});

describe('porte de sortie verrouillée', () => {
  const DT = 0.05;

  /** Joueur posé dans la tuile de sortie du couloir, monstres loin et immobiles. */
  function atExit(monsterCount, fields = {}) {
    const far = Array.from({ length: monsterCount }, (_, i) => (
      createMonsterAt(CORRIDOR, 1 + 2 * i, 1, i + 1, { graceDuration: 60 })));
    return forge(corridorRound(monsterCount), {
      player: Object.freeze({ x: 23.5, y: 1.5, angle: Math.PI }),
      slots: slotsOf(...far),
      ...fields,
    });
  }

  test('quota = nombre de monstres ; verrouillée au départ', () => {
    for (let count = 1; count <= 5; count += 1) {
      const round = corridorRound(count);
      assert.equal(round.killsRequired, count);
      assert.equal(isExitLocked(round), true);
      assert.equal(isExitLocked(forge(round, { kills: count - 1 })), true);
      assert.equal(isExitLocked(forge(round, { kills: count })), false);
      assert.equal(isExitLocked(forge(round, { kills: count + 3 })), false, 'reste ouverte');
    }
  });

  test('dans la sortie sans le quota : la partie continue ; quota atteint : victoire', () => {
    const locked = stepShooterRound(atExit(2, { kills: 1 }), STILL, 0.016, 0, false);
    assert.equal(locked.round.state.status, GAME_STATUS.PLAYING);
    assert.equal(locked.ended, false);
    assert.equal(locked.monsterStepped, true);
    const open = stepShooterRound(atExit(2, { kills: 2 }), STILL, 0.016, 0, false);
    assert.equal(open.round.state.status, GAME_STATUS.WON);
    assert.equal(open.ended, true);
  });

  test('ouverture depuis la tuile de sortie : UNLOCK une seule fois, victoire à l’image suivante', () => {
    let round = atExit(1);
    let unlocks = 0;
    let step = null;
    for (let i = 0; i < 400 && unlocks === 0; i += 1) {
      step = stepShooterRound(round, STILL, DT, 0, i === 0);
      unlocks += ofType(step.events, SHOOTER_EVENT.UNLOCK).length;
      round = step.round;
    }
    assert.equal(unlocks, 1);
    assert.equal(round.kills, 1);
    assert.equal(round.state.status, GAME_STATUS.PLAYING);
    assert.equal(stepShooterRound(round, STILL, DT, 0, false).round.state.status, GAME_STATUS.WON);
  });

  test('tué au-delà du quota : aucun nouvel UNLOCK', () => {
    // Joueur hors de la sortie, porte déjà ouverte : la boule tue sans rouvrir.
    let round = forge(corridorRound(1), { kills: 1 });
    let unlocks = 0;
    for (let i = 0; i < 200 && round.kills === 1; i += 1) {
      const step = stepShooterRound(round, STILL, DT, 0, i === 0);
      unlocks += ofType(step.events, SHOOTER_EVENT.UNLOCK).length;
      round = step.round;
    }
    assert.equal(round.kills, 2);
    assert.equal(unlocks, 0);
  });

  test('manche sans quota valide -> TypeError', () => {
    for (const killsRequired of [undefined, null, 0, -1, 1.5, '1', NaN]) {
      assert.throws(() => isExitLocked(forge(corridorRound(1), { killsRequired })), TypeError, String(killsRequired));
    }
    assert.throws(() => isExitLocked(null), TypeError);
  });
});

describe('stepShooterRound : ordre de l’image', () => {
  test('victoire prioritaire (porte ouverte) : sortie au contact d’un monstre -> WON, aucun tir', () => {
    const grid = gridFromRows(['#######', '#.....#', '#######']);
    const exit = Object.freeze({ tx: 5, ty: 1 });
    const r0 = createShooterRound({ grid, seed: 1, exit, difficulty: 'normal', monsterCount: 1 });
    const monster = createMonsterAt(grid, 5, 1, 1, { graceDuration: 0 });
    const r = forge(r0, {
      player: Object.freeze({ x: 4.95, y: 1.5, angle: 0 }),
      slots: slotsOf(monster),
      kills: 1,
    });
    const step = stepShooterRound(r, { move: 1, strafe: 0, turn: 0, run: false }, 0.05, 0, true);
    assert.equal(step.round.state.status, GAME_STATUS.WON);
    assert.equal(step.ended, true);
    assert.equal(ofType(step.events, 'shot').length, 0);
    assert.equal(step.round.kills, 1);
  });

  test('touche avant contact : monstre au contact détruit dans l’image -> pas de défaite', () => {
    const r0 = corridorRound(1);
    const monster = createMonsterAt(CORRIDOR, 2, 1, 1, { graceDuration: 5, pathDistance: 1 });
    const contact = forge(r0, {
      player: Object.freeze({ x: 2.0, y: 1.5, angle: 0 }),
      slots: slotsOf(monster),
    });
    const control = stepShooterRound(contact, STILL, 0.016, 0, false);
    assert.equal(control.round.state.status, GAME_STATUS.LOST, 'sans tir : défaite');
    const step = stepShooterRound(contact, STILL, 0.016, 0, true);
    assert.equal(step.round.state.status, GAME_STATUS.PLAYING);
    assert.equal(step.round.kills, 1);
    assert.equal(step.round.slots[0].monster, null);
    assert.deepEqual(step.events.map((e) => e.type).filter((t) => t !== 'turn' && t !== 'hunt' && t !== 'spot'),
      ['shot', 'explosion', 'unlock']);
  });

  test('défaite par n’importe quel monstre vivant (emplacement 2 sur 3)', () => {
    const r0 = corridorRound(3);
    const far1 = createMonsterAt(CORRIDOR, 17, 1, 1, { graceDuration: 5 });
    const far2 = createMonsterAt(CORRIDOR, 19, 1, 2, { graceDuration: 5 });
    const near = createMonsterAt(CORRIDOR, 1, 1, 3, { graceDuration: 5 });
    const r = forge(r0, { slots: slotsOf(far1, far2, near) });
    const step = stepShooterRound(r, STILL, 0.016, 0, false);
    assert.equal(step.round.state.status, GAME_STATUS.LOST);
    assert.equal(step.ended, true);
  });

  test('emplacement vide (en attente de réapparition) : ne cause pas de défaite', () => {
    const r0 = corridorRound(2);
    const far = createMonsterAt(CORRIDOR, 17, 1, 1, { graceDuration: 5 });
    const slots = Object.freeze([
      Object.freeze({ monster: far, respawnRemaining: 0 }),
      Object.freeze({ monster: null, respawnRemaining: 1.5 }),
    ]);
    const step = stepShooterRound(forge(r0, { slots }), STILL, 0.016, 0, false);
    assert.equal(step.round.state.status, GAME_STATUS.PLAYING);
    assert.ok(Math.abs(step.round.slots[1].respawnRemaining - (1.5 - 0.016)) < 1e-9);
  });

  test('événements des monstres concaténés dans l’ordre des emplacements, avec x et y', () => {
    const { grid, exit, seed } = realSetup(8, 8, 42);
    let r = createShooterRound({ grid, seed, exit, difficulty: 'nightmare', monsterCount: 3 });
    let saw = 0;
    for (let i = 0; i < 600 && !isShooterRoundOver(r); i++) {
      const s = stepShooterRound(r, STILL, 0.05, 0, false);
      for (const e of s.events) {
        if (['turn', 'hunt', 'spot'].includes(e.type)) {
          assert.equal(typeof e.x, 'number');
          assert.equal(typeof e.y, 'number');
          saw += 1;
        }
      }
      r = s.round;
    }
    assert.ok(saw > 0, 'aucun événement de monstre');
  });

  test('monsterStepped, running, ended (une seule fois), time', () => {
    const r0 = corridorRound(1);
    const s = stepShooterRound(r0, { move: 1, strafe: 0, turn: 0, run: true }, 0.05, 0, false);
    assert.equal(s.monsterStepped, true);
    assert.equal(s.running, true);
    assert.equal(s.ended, false);
    assert.ok(Math.abs(s.round.time - 0.05) < EPS);
    const still = stepShooterRound(r0, { move: 0, strafe: 0, turn: 0, run: true }, 0.05, 0, false);
    assert.equal(still.running, false, 'courir sur place ne compte pas');
  });

  test('manche finie -> même référence, events vide, ended faux', () => {
    const r0 = corridorRound(1);
    const near = createMonsterAt(CORRIDOR, 1, 1, 3, { graceDuration: 5 });
    const lost = stepShooterRound(forge(r0, { slots: slotsOf(near) }), STILL, 0.016, 0, false).round;
    assert.equal(isShooterRoundOver(lost), true);
    const again = stepShooterRound(lost, STILL, 0.016, 0, true);
    assert.equal(again.round, lost);
    assert.equal(again.events.length, 0);
    assert.equal(again.ended, false);
    assert.equal(again.monsterStepped, false);
  });

  test('rotation souris appliquée avant le pas', () => {
    const r0 = corridorRound(1);
    const s = stepShooterRound(r0, STILL, 0.016, Math.PI / 2, false);
    assert.ok(Math.abs(s.round.player.angle - (r0.player.angle + Math.PI / 2)) < 1e-9);
  });

  test('manche non modifiée, résultat gelé', () => {
    const r0 = corridorRound(2);
    const copy = JSON.stringify(r0);
    const s = stepShooterRound(r0, STILL, 0.05, 0, true);
    assert.equal(JSON.stringify(r0), copy);
    assert.ok(Object.isFrozen(s));
    assert.ok(Object.isFrozen(s.round));
    assert.ok(Object.isFrozen(s.round.slots));
    assert.ok(Object.isFrozen(s.round.projectiles));
  });

  test('manche mal formée -> TypeError', () => {
    const escape = createRound({ grid: CORRIDOR, seed: 1, exit: CORRIDOR_EXIT, difficulty: 'normal' });
    for (const bad of [null, undefined, {}, escape, forge(corridorRound(), { slots: [] })]) {
      assert.throws(() => stepShooterRound(bad, STILL, 0.05), TypeError);
      assert.throws(() => isShooterRoundOver(bad), TypeError);
      assert.throws(() => shooterRoundDanger(bad), TypeError);
      assert.throws(() => liveMonsters(bad), TypeError);
    }
  });
});

describe('shooterRoundDanger, liveMonsters, isShooterRoundOver', () => {
  test('début de manche (tous en grâce) : 0', () => {
    assert.equal(shooterRoundDanger(corridorRound(3)), 0);
  });

  test('maximum sur les monstres vivants hors grâce', () => {
    const r0 = corridorRound(3);
    const a = createMonsterAt(CORRIDOR, 21, 1, 1, { graceDuration: 0, pathDistance: 20 });
    const b = createMonsterAt(CORRIDOR, 5, 1, 2, { graceDuration: 0, pathDistance: 4 });
    const c = createMonsterAt(CORRIDOR, 3, 1, 3, { graceDuration: 2, pathDistance: 2 });
    const r = forge(r0, { slots: slotsOf(a, b, c) });
    const expected = Math.max(dangerLevel(20), dangerLevel(4));
    assert.ok(expected > 0);
    assert.equal(shooterRoundDanger(r), expected);
    assert.ok(shooterRoundDanger(r) < dangerLevel(2) || dangerLevel(2) === expected, 'grâce ignorée');
  });

  test('aucun monstre vivant : 0 ; manche finie : 0', () => {
    const r0 = corridorRound(1);
    const empty = forge(r0, { slots: Object.freeze([Object.freeze({ monster: null, respawnRemaining: 1 })]) });
    assert.equal(shooterRoundDanger(empty), 0);
    const near = createMonsterAt(CORRIDOR, 1, 1, 3, { graceDuration: 0, pathDistance: 0 });
    const lost = stepShooterRound(forge(r0, { slots: slotsOf(near) }), STILL, 0.016).round;
    assert.equal(lost.state.status, GAME_STATUS.LOST);
    assert.equal(shooterRoundDanger(lost), 0);
  });

  test('liveMonsters : [{ slot, monster }] gelé, emplacements vides omis', () => {
    const r0 = corridorRound(3);
    const slots = Object.freeze([
      Object.freeze({ monster: r0.slots[0].monster, respawnRemaining: 0 }),
      Object.freeze({ monster: null, respawnRemaining: 1 }),
      Object.freeze({ monster: r0.slots[2].monster, respawnRemaining: 0 }),
    ]);
    const live = liveMonsters(forge(r0, { slots }));
    assert.ok(Object.isFrozen(live));
    assert.deepEqual(live.map((e) => e.slot), [0, 2]);
    assert.equal(live[0].monster, r0.slots[0].monster);
    assert.equal(live[1].monster, r0.slots[2].monster);
    for (const e of live) assert.ok(Object.isFrozen(e));
    assert.equal(liveMonsters(r0).length, 3);
  });

  test('isShooterRoundOver : faux en cours, vrai après victoire ou défaite', () => {
    assert.equal(isShooterRoundOver(corridorRound()), false);
  });
});

// ---------------------------------------------------------------------------

test('pureté et imports : liste du plan, ni DOM ni horloge ni hasard', () => {
  const code = readFileSync(new URL('../../src/game/shooter-round.js', import.meta.url), 'utf8');
  const imports = [...code.matchAll(/^\s*import\b[^;]*?from\s+'([^']+)'/gm)].map((m) => m[1]);
  const allowed = ['./player.js', './movement.js', './mouse-look.js', './monster.js', './projectile.js',
    './pathfinding.js', './game-state.js', './round-stats.js', './difficulty.js', './danger.js',
    './game-variant.js', '../maze/random.js'];
  assert.ok(imports.length > 0);
  for (const path of imports) assert.ok(allowed.includes(path), path);
  assert.ok(!imports.includes('./round.js'), 'la Chasse a sa propre manche');
  const bare = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(bare, /\b(document|window|navigator|location|requestAnimationFrame|performance)\b/);
  assert.doesNotMatch(bare, /Math\.random|\bDate\b|\bconsole\./);
});

test('la Fuite ne passe jamais par shooter-round.js (round.js ne l’importe pas)', () => {
  const code = readFileSync(new URL('../../src/game/round.js', import.meta.url), 'utf8');
  assert.doesNotMatch(code, /shooter-round|projectile/);
  assert.equal(MONSTER.graceDuration, 3, 'grâce de la Fuite inchangée');
});

describe('fireCooldownFraction', () => {
  const DT = 1 / 16;

  test('0 sur une manche neuve, 1 après un tir, ~0,5 à mi-délai, 0 une fois écoulé', () => {
    const r0 = corridorRound();
    assert.equal(fireCooldownFraction(r0), 0);
    const shot = stepShooterRound(r0, STILL, DT, 0, true).round;
    assert.equal(fireCooldownFraction(shot), 1);
    const half = forge(shot, { fireCooldown: shot.settings.fireCooldown / 2 });
    assert.ok(Math.abs(fireCooldownFraction(half) - 0.5) < 1e-9);
    assert.equal(fireCooldownFraction(forge(shot, { fireCooldown: 0 })), 0);
  });

  test('0 sur une manche finie, borné à [0, 1]', () => {
    const r0 = corridorRound();
    const over = forge(r0, { fireCooldown: 0.5, state: Object.freeze({ status: GAME_STATUS.LOST }) });
    assert.equal(fireCooldownFraction(over), 0);
    assert.equal(fireCooldownFraction(forge(r0, { fireCooldown: 99 })), 1);
  });

  test('TypeError : manche mal formée ou settings.fireCooldown absent, nul ou NaN', () => {
    const r0 = corridorRound();
    assert.throws(() => fireCooldownFraction(null), TypeError);
    for (const bad of [undefined, 0, NaN]) {
      const settings = Object.freeze({ ...r0.settings, fireCooldown: bad });
      assert.throws(() => fireCooldownFraction(forge(r0, { settings })), TypeError);
    }
  });

  test('maxProjectiles toujours respecté', () => {
    const r0 = corridorRound();
    const balls = Object.freeze(Array.from({ length: SHOT.maxProjectiles },
      (_, i) => Object.freeze({ x: 3 + i, y: 1.5, dx: 1, dy: 0, age: 0 })));
    const step = stepShooterRound(forge(r0, { projectiles: balls }), STILL, 0.001, 0, true);
    assert.ok(step.round.projectiles.length <= SHOT.maxProjectiles);
  });
});
