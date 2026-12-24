// Parcours gagnant de la Chasse, partagé par les tests fonctionnels de src/main.js.
import { generateMaze } from '../../src/maze/maze.js';
import { toTileGrid } from '../../src/maze/grid.js';
import { findExit } from '../../src/game/exit.js';
import { shortestPath } from '../../src/game/pathfinding.js';
import { computeIntent, actionForCode } from '../../src/game/input.js';
import { DEFAULT_DIFFICULTY } from '../../src/game/difficulty.js';
import { createShooterRound, isExitLocked, stepShooterRound } from '../../src/game/shooter-round.js';
import { FRAME_MS } from './main-dom.js';

/**
 * Première graine où un parcours piloté gagne la Chasse : tir en continu sur place, face au
 * couloir de départ, jusqu'à l'ouverture de la sortie, puis course. Déterministe.
 */
export function findShooterRun({ size = 3, monsterCount = 1 } = {}) {
  for (let seed = 1; seed < 400; seed += 1) {
    const grid = toTileGrid(generateMaze({ width: size, height: size, seed }));
    const exit = findExit(grid);
    let round = createShooterRound({ grid, seed, exit, difficulty: DEFAULT_DIFFICULTY, monsterCount });
    const path = shortestPath(grid, 1, 1, exit.tx, exit.ty);
    let waypoint = 1;
    const frames = [];
    let dt = 0;
    let openedAt = -1;
    while (frames.length < 4000 && round.state.status === 'playing') {
      const { player } = round;
      let tx = path[waypoint].tx + 0.5;
      let ty = path[waypoint].ty + 0.5;
      if (Math.hypot(tx - player.x, ty - player.y) < 0.2 && waypoint < path.length - 1) {
        waypoint += 1;
        tx = path[waypoint].tx + 0.5;
        ty = path[waypoint].ty + 0.5;
      }
      const delta = Math.atan2(ty - player.y, tx - player.x) - player.angle;
      const error = Math.atan2(Math.sin(delta), Math.cos(delta));
      const keys = [];
      if (error > 0.05) keys.push('ArrowRight');
      if (error < -0.05) keys.push('ArrowLeft');
      const locked = isExitLocked(round);
      if (locked) keys.push('ControlLeft');
      else if (openedAt < 0) openedAt = frames.length;
      if (!locked && Math.abs(error) < 0.3) keys.push('ArrowUp', 'ShiftLeft');
      frames.push(keys);
      round = stepShooterRound(
        round, computeIntent(keys.map(actionForCode), { alwaysRun: false }), dt, 0, locked,
      ).round;
      dt = FRAME_MS / 1000;
    }
    if (round.state.status === 'won') {
      return {
        seed, size, monsterCount, frames, openedAt, kills: round.kills,
        elapsed: round.stats.elapsed, exitDistance: exit.distance,
      };
    }
  }
  throw new Error('no winning seed');
}

/** Rejoue `run` dans main.js puis saute l'animation de victoire ; `atImage(index)` avant chaque image. */
export function playShooterRun(app, run, atImage = () => {}) {
  let held = [];
  for (const [index, keys] of run.frames.entries()) {
    atImage(index);
    for (const code of held) if (!keys.includes(code)) app.key(code, 'keyup');
    for (const code of keys) if (!held.includes(code)) app.key(code);
    held = keys;
    app.step();
  }
  for (const code of held) app.key(code, 'keyup');
  app.key('ArrowUp');
  app.key('ArrowUp', 'keyup');
  for (let i = 0; i < 400 && app.el('end-screen').hidden; i += 1) app.step();
}
