// Flux bout en bout côté Node, sans DOM (plan docs/design/version-tir.md §3.4, §3.5 et §6.16) :
// generateMaze -> toTileGrid -> findExit -> createShooterRound, puis une image de update()
// de main.js en Chasse par stepShooterRound (tir, explosion, réapparition, victoire, défaite).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { generateMaze } from '../../src/maze/maze.js';
import { toTileGrid } from '../../src/maze/grid.js';
import { findExit } from '../../src/game/exit.js';
import { shortestPath, tileDistances, hasLineOfSight } from '../../src/game/pathfinding.js';
import { GAME_STATUS } from '../../src/game/game-state.js';
import {
  SHOOTER, SHOOTER_EVENT, createShooterRound, stepShooterRound, isExitLocked, isShooterRoundOver,
  liveMonsters,
} from '../../src/game/shooter-round.js';
import { createRound } from '../../src/game/round.js';
import { gridFromRows } from '../unit/fps-test-grids.js';

const STILL = Object.freeze({ move: 0, strafe: 0, turn: 0, run: false });
const DT = 1 / 60;

function setup(width, height, seed) {
  const grid = toTileGrid(generateMaze({ width, height, seed }));
  return { grid, exit: findExit(grid), seed };
}

const angleTo = (player, x, y) => {
  const target = Math.atan2(y - player.y, x - player.x);
  return Math.atan2(Math.sin(target - player.angle), Math.cos(target - player.angle));
};

/**
 * Pilote qui suit path en courant et vise le prochain point (rotation par `turn`). Un
 * monstre vivant visible à moins de `guard` tuiles : le joueur s'arrête et le vise. Arrivé à
 * la sortie encore verrouillée, il se retourne vers le couloir et y attend les monstres.
 */
function pathPilot(path, guard = 0) {
  let waypoint = 1;
  return (round) => {
    const { player } = round;
    const threat = guard > 0 && liveMonsters(round).map(({ monster }) => monster)
      .filter((m) => Math.hypot(m.x - player.x, m.y - player.y) < guard
        && hasLineOfSight(round.grid, player.x, player.y, m.x, m.y))
      .sort((a, b) => Math.hypot(a.x - player.x, a.y - player.y) - Math.hypot(b.x - player.x, b.y - player.y))[0];
    if (threat) return { intent: STILL, turn: angleTo(player, threat.x, threat.y) };
    if (waypoint >= path.length) return { intent: STILL, turn: 0 };
    let tx = path[waypoint].tx + 0.5;
    let ty = path[waypoint].ty + 0.5;
    if (Math.hypot(tx - player.x, ty - player.y) < 0.15 && waypoint < path.length - 1) {
      waypoint += 1;
      tx = path[waypoint].tx + 0.5;
      ty = path[waypoint].ty + 0.5;
    }
    if (waypoint === path.length - 1 && isExitLocked(round) && Math.hypot(tx - player.x, ty - player.y) < 0.15) {
      const back = path[waypoint - 1];
      return { intent: STILL, turn: angleTo(player, back.tx + 0.5, back.ty + 0.5) };
    }
    return { intent: { move: 1, strafe: 0, turn: 0, run: true }, turn: angleTo(player, tx, ty) };
  };
}

/** Joue jusqu'à la fin (ou maxSeconds) ; fire(round) décide du tir à chaque image. */
function play(round, { pilot, fire = () => false, maxSeconds = 300 }) {
  let r = round;
  const events = [];
  let endedCount = 0;
  for (let i = 0; i < maxSeconds / DT && !isShooterRoundOver(r); i++) {
    const { intent, turn } = pilot ? pilot(r) : { intent: STILL, turn: 0 };
    const step = stepShooterRound(r, intent, DT, turn, fire(r));
    for (const e of step.events) events.push({ t: step.round.time, ...e });
    if (step.ended) endedCount += 1;
    r = step.round;
  }
  return { round: r, events, endedCount };
}

describe('Chasse : tir dans un couloir', () => {
  // Couloir (1..23, 1) ; sortie au bout, monstre en grâce loin devant le joueur.
  const grid = gridFromRows(['#'.repeat(25), `#${'.'.repeat(23)}#`, '#'.repeat(25)]);
  const exit = Object.freeze({ tx: 23, ty: 1 });

  test('le joueur tire face au monstre -> explosion, 1 tué, puis réapparition loin', () => {
    const r0 = createShooterRound({ grid, seed: 5, exit, difficulty: 'normal', monsterCount: 1 });
    const victim = r0.slots[0].monster;
    let r = r0;
    const events = [];
    let firstShot = true;
    for (let i = 0; i < 5 / DT; i++) {
      const step = stepShooterRound(r, STILL, DT, 0, firstShot);
      firstShot = false;
      for (const e of step.events) events.push({ t: step.round.time, ...e });
      r = step.round;
    }
    const shots = events.filter((e) => e.type === SHOOTER_EVENT.SHOT);
    const explosions = events.filter((e) => e.type === SHOOTER_EVENT.EXPLOSION);
    const respawns = events.filter((e) => e.type === SHOOTER_EVENT.RESPAWN);
    assert.equal(shots.length, 1);
    assert.equal(explosions.length, 1);
    assert.ok(Math.abs(explosions[0].x - victim.x) < 0.5);
    assert.equal(r.kills, 1);
    assert.equal(respawns.length, 1);
    const delay = respawns[0].t - explosions[0].t;
    assert.ok(delay >= SHOOTER.respawnDelay - 1e-6 && delay <= SHOOTER.respawnDelay + DT + 1e-6, `délai ${delay}`);
    const d = tileDistances(grid, 1, 1)[Math.floor(respawns[0].y) * grid.width + Math.floor(respawns[0].x)];
    assert.ok(d >= Math.ceil(SHOOTER.respawnMinFraction * 22), `réapparition trop près : ${d}`);
    assert.equal(r.state.status, GAME_STATUS.PLAYING);
    assert.equal(liveMonsters(r).length, 1);
  });
});

describe('Chasse : 3 monstres sur un vrai labyrinthe', () => {
  // Graines où le pilote simple (course + tir, arrêt face à un monstre proche) gagne : la
  // manche est jouable jusqu'à la sortie, pas forcément gagnée par n'importe quel pilote.
  const CASES = [[8, 8, 42], [10, 10, 1], [12, 8, 1], [16, 16, 3]];
  let totalKills = 0;

  for (const [w, h, seed] of CASES) {
    test(`${w} x ${h}, graine ${seed} : en courant et en tirant, la sortie est atteinte (WON)`, () => {
      const { grid, exit } = setup(w, h, seed);
      const round = createShooterRound({ grid, seed, exit, difficulty: 'normal', monsterCount: 3 });
      const path = shortestPath(grid, 1, 1, exit.tx, exit.ty);
      const { round: end, endedCount, events } = play(round, { pilot: pathPilot(path, 4), fire: () => true });
      assert.equal(end.state.status, GAME_STATUS.WON);
      assert.equal(end.kills, events.filter((e) => e.type === 'explosion').length);
      assert.ok(end.kills >= 3, 'sortie ouverte seulement après 3 monstres détruits');
      assert.equal(events.filter((e) => e.type === SHOOTER_EVENT.UNLOCK).length, 1, 'une seule ouverture');
      assert.equal(endedCount, 1, 'ended une seule fois');
    });
  }

  test('joueur immobile sans tir -> LOST', () => {
    for (const [w, h, seed] of [[4, 4, 1], [6, 6, 42], [8, 8, 9]]) {
      const { grid, exit } = setup(w, h, seed);
      const round = createShooterRound({ grid, seed, exit, difficulty: 'normal', monsterCount: 3 });
      const { round: end, events } = play(round, { maxSeconds: 900 });
      assert.equal(end.state.status, GAME_STATUS.LOST, `${w} x ${h}, graine ${seed}`);
      assert.equal(end.kills, 0);
      assert.equal(events.filter((e) => e.type === 'shot').length, 0);
      assert.ok(end.time > 3, 'pas de capture pendant la grâce');
    }
  });

  test('immobile en tirant devant soi : des monstres explosent, compteur cohérent', () => {
    const { grid, exit } = setup(6, 6, 42);
    const round = createShooterRound({ grid, seed: 42, exit, difficulty: 'easy', monsterCount: 3 });
    const { round: end, events } = play(round, { fire: () => true, maxSeconds: 120 });
    const explosions = events.filter((e) => e.type === 'explosion').length;
    assert.equal(end.kills, explosions);
    const respawns = events.filter((e) => e.type === 'respawn').length;
    assert.ok(respawns <= explosions);
    assert.ok(respawns >= explosions - 3, 'une réapparition par mort (sauf fin de manche)');
  });

  test('« Rejouer » : même graine, mêmes gestes -> même déroulé', () => {
    const { grid, exit } = setup(10, 10, 7);
    const path = shortestPath(grid, 1, 1, exit.tx, exit.ty);
    const once = () => {
      const round = createShooterRound({ grid, seed: 7, exit, difficulty: 'nightmare', monsterCount: 5 });
      let n = 0;
      return play(round, { pilot: pathPilot(path), fire: () => (n++ % 7) < 3, maxSeconds: 120 });
    };
    const a = once();
    const b = once();
    assert.deepEqual(a.events, b.events);
    assert.deepEqual(a.round, b.round);
  });

  test('monstre 0 de la Chasse = monstre de la Fuite (lien partagé, même graine)', () => {
    for (const [w, h, seed] of CASES) {
      const { grid, exit } = setup(w, h, seed);
      const escape = createRound({ grid, seed, exit, difficulty: 'normal' });
      const shooter = createShooterRound({ grid, seed, exit, difficulty: 'normal', monsterCount: 3 });
      assert.deepEqual(shooter.slots[0].monster, escape.monster);
    }
  });
});
