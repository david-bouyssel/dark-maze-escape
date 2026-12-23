// Option `explored` de drawMaze : vue de dessus limitée aux zones explorées.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { generateMaze } from '../../src/maze/maze.js';
import { toTileGrid } from '../../src/maze/grid.js';
import { findExit } from '../../src/game/exit.js';
import { createExploredMask } from '../../src/render/automap.js';
import { wallSegments } from '../../src/render/maze-geometry.js';
import { drawMaze } from '../../src/render/canvas-renderer.js';
import { PALETTE } from '../../src/render/palette.js';

const maze = generateMaze({ width: 6, height: 4, seed: 5 });
const grid = toTileGrid(maze);
const exit = findExit(grid);
const OUTLINE = 2 * (6 + 4);

/** Dessine et rend { walls, exitDrawn, calls }. */
function draw(options) {
  const calls = [];
  const state = {};
  const ctx = new Proxy(state, {
    get: (target, key) => (key in target ? target[key]
      : (...args) => { calls.push({ name: String(key), args, fill: key === 'fill' ? target.fillStyle : null }); }),
    set: (target, key, value) => { target[key] = value; return true; },
  });
  const canvas = {
    width: 0, height: 0, style: {}, parentElement: { clientWidth: 400, clientHeight: 300 },
    getContext: () => ctx,
  };
  drawMaze(canvas, maze, options);
  return {
    calls,
    walls: calls.filter((c) => c.name === 'lineTo').length,
    exitDrawn: calls.some((c) => c.name === 'fill' && c.fill === PALETTE.topExit),
  };
}

describe('drawMaze : option explored', () => {
  test('masque vide : contour seul, aucune sortie', () => {
    const { walls, exitDrawn } = draw({ exit, explored: createExploredMask(grid) });
    assert.equal(walls, OUTLINE);
    assert.equal(exitDrawn, false);
  });

  test('masque plein : mêmes murs et même sortie que sans l’option', () => {
    const full = draw({ exit, explored: createExploredMask(grid).fill(1) });
    const plain = draw({ exit });
    assert.equal(plain.walls, wallSegments(maze).length);
    assert.deepEqual(full.calls, plain.calls);
    assert.equal(full.exitDrawn, true);
  });

  test('une tuile de mur intérieure marquée ajoute exactement ce mur', () => {
    const inner = wallSegments(maze).find((s) => s.x1 === s.x2 && s.x1 > 0 && s.x1 < maze.width);
    const explored = createExploredMask(grid);
    explored[(inner.y1 + inner.y2) * grid.width + inner.x1 + inner.x2] = 1;
    assert.equal(draw({ exit, explored }).walls, OUTLINE + 1);
  });

  test('sortie dessinée seulement si sa tuile est marquée', () => {
    const explored = createExploredMask(grid);
    explored[exit.ty * grid.width + exit.tx] = 1;
    assert.equal(draw({ exit, explored }).exitDrawn, true);
  });

  test('masque de mauvaise taille : rien n’est révélé', () => {
    const { walls, exitDrawn } = draw({ exit, explored: new Uint8Array(0) });
    assert.equal(walls, OUTLINE);
    assert.equal(exitDrawn, false);
  });
});
