// Tests de l'option replay de drawMaze en version Chasse (docs/design/version-tir.md §4.2) :
// liste `monsters` et `explosions`, et dessin sans option (docs/design/plan-avant-partie.md).
// Faux contexte 2D enregistreur.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { generateMaze } from '../../src/maze/maze.js';
import { drawMaze } from '../../src/render/canvas-renderer.js';
import { wallSegments } from '../../src/render/maze-geometry.js';
import { PALETTE } from '../../src/render/palette.js';

function recordingCanvas() {
  const calls = [];
  const ctx = new Proxy({}, {
    get(target, key) {
      if (key in target) return target[key];
      return (...args) => { calls.push({ name: String(key), args, style: { ...target } }); };
    },
    set(target, key, value) {
      target[key] = value;
      calls.push({ name: `set:${String(key)}`, args: [value] });
      return true;
    },
  });
  const canvas = {
    width: 0, height: 0, style: {}, clientWidth: 400, clientHeight: 300,
    parentElement: { clientWidth: 400, clientHeight: 300 },
    getContext: () => ctx,
  };
  return { calls, canvas };
}

const maze = generateMaze({ width: 6, height: 4, seed: 5 });
const palette = {
  replayPlayer: '#aaaaaa', replayMonster: '#ff0000', replayTrail: '#00ff00', replayExplosion: '#ff9a2e',
};
const base = { player: { x: 0.5, y: 0.5, angle: 0 } };
const strip = (calls) => calls.map((c) => `${c.name}:${JSON.stringify(c.args)}`);

/** Appels ajoutés par le replay par rapport au dessin sans replay. */
function replayCalls(replay) {
  const plain = recordingCanvas();
  drawMaze(plain.canvas, maze, { palette });
  const { calls, canvas } = recordingCanvas();
  drawMaze(canvas, maze, { palette, replay });
  assert.deepEqual(strip(calls).slice(0, plain.calls.length), strip(plain.calls));
  return calls.slice(plain.calls.length);
}

const arcsWithFill = (calls, color) => calls.filter((c, i) => c.name === 'arc'
  && calls.slice(i).find((n) => n.name === 'fill')?.style.fillStyle === color);

describe('drawMaze sans option', () => {
  const draw = (options) => {
    const { calls, canvas } = recordingCanvas();
    drawMaze(canvas, maze, options);
    return calls;
  };
  const colors = (calls) => calls.filter((c) => c.name === 'set:fillStyle').map((c) => c.args[0]);

  test('tous les murs, une seule fois chacun, ni sortie ni marqueur', () => {
    const calls = draw();
    const count = (name) => calls.filter((c) => c.name === name).length;
    assert.equal(count('lineTo'), wallSegments(maze).length);
    assert.equal(count('arc'), 0, 'aucun disque de joueur ou de monstre');
    assert.equal(colors(calls).includes(PALETTE.topExit), false);
    assert.ok(colors(draw({ exit: { cellX: 2, cellY: 1 } })).includes(PALETTE.topExit), 'témoin : sortie détectable');
  });

  test('ancienne option `explored` : sans effet, le labyrinthe reste entier', () => {
    assert.deepEqual(strip(draw({ explored: new Uint8Array(0) })), strip(draw()));
  });
});

describe('drawMaze : replay.monsters', () => {
  test('un arc rouge par monstre présent, les null sont ignorés', () => {
    const extra = replayCalls({
      ...base, monsters: [{ x: 2.5, y: 1.5 }, null, { x: 4.5, y: 3.5 }],
    });
    assert.equal(arcsWithFill(extra, palette.replayMonster).length, 2);
    assert.equal(extra.filter((c) => c.name === 'arc').length, 3, 'joueur + 2 monstres');
  });

  test('monsters prioritaire sur monster ; monster seul fonctionne comme avant', () => {
    const only = replayCalls({ ...base, monster: { x: 3.5, y: 2.5 } });
    assert.equal(arcsWithFill(only, palette.replayMonster).length, 1);
    const both = replayCalls({ ...base, monster: { x: 3.5, y: 2.5 }, monsters: [] });
    assert.equal(arcsWithFill(both, palette.replayMonster).length, 0);
  });

  test('coordonnées non finies : ignorées sans exception', () => {
    assert.doesNotThrow(() => replayCalls({ ...base, monsters: [{ x: NaN, y: 1 }, undefined, 5] }));
    const extra = replayCalls({ ...base, monsters: [{ x: NaN, y: 1 }] });
    assert.equal(arcsWithFill(extra, palette.replayMonster).length, 0);
  });
});

describe('drawMaze : replay.explosions', () => {
  test('un arc orange par explosion, rayon croissant et alpha décroissant avec l\'âge', () => {
    const radius = [];
    const alpha = [];
    for (const age of [0, 0.3, 0.6]) {
      const extra = replayCalls({ ...base, explosions: [{ x: 2.5, y: 1.5, age }] });
      const arcs = arcsWithFill(extra, palette.replayExplosion);
      assert.equal(arcs.length, 1, `age ${age}`);
      radius.push(arcs[0].args[2]);
      alpha.push(extra.filter((c) => c.name === 'set:globalAlpha').map((c) => c.args[0]).find((a) => a < 1 || a === 1));
    }
    assert.ok(radius[0] < radius[1] && radius[1] < radius[2], `rayons ${radius}`);
    assert.ok(alpha[0] > alpha[1] && alpha[1] > alpha[2] - 1e-12, `alphas ${alpha}`);
  });

  test('explosions mal formées : ignorées sans exception', () => {
    const extra = replayCalls({
      ...base, explosions: [null, { x: NaN, y: 0, age: 0 }, { x: 1, y: 1 }, 'x'],
    });
    assert.equal(arcsWithFill(extra, palette.replayExplosion).length, 0);
  });

  test('sans monsters ni explosions : appels identiques à la Fuite (un seul arc : le joueur)', () => {
    const extra = replayCalls({ ...base, monster: { x: 1, y: 1 } });
    assert.equal(extra.filter((c) => c.name === 'arc').length, 2);
    const none = replayCalls(base);
    assert.equal(none.filter((c) => c.name === 'arc').length, 1);
  });
});
