// Écran de choix : le plan du labyrinthe reste masqué jusqu'à la fin d'une manche
// (vrai src/main.js sous DOM factice).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateMaze } from '../../src/maze/maze.js';
import { wallSegments } from '../../src/render/maze-geometry.js';
import { loadMain, restoreGlobals, saveGlobals } from './main-dom.js';

const SEARCH = '?seed=5&w=3&h=3';
const ALL_WALLS = wallSegments(generateMaze({ width: 3, height: 3, seed: 5 })).length;
const OUTLINE = 12;
/** Pointe d'orientation du joueur : 2 lineTo. */
const PLAYER_LINES = 2;

/** Traits de la dernière vue de dessus, redessinée par un redimensionnement. */
function topViewLines(app) {
  const { fills } = app.el('maze-canvas');
  fills.lines = 0;
  app.win.dispatch('resize', {});
  app.step();
  return fills.lines;
}

function playUntilLost(app) {
  for (let i = 0; i < 6000 && app.el('end-screen').hidden; i += 1) app.step();
  assert.equal(app.el('end-screen').hidden, false, 'défaite attendue');
}

describe('plan masqué sur l’écran de choix', () => {
  before(saveGlobals);
  after(restoreGlobals);

  test('avant la partie : contour et joueur seulement, aide visible', async () => {
    const app = await loadMain(SEARCH);
    assert.equal(topViewLines(app), OUTLINE + PLAYER_LINES);
    assert.equal(app.el('hidden-map-hint').hidden, false);
  });

  test('manche quittée puis reprise : seules les zones explorées, jamais tout le plan', async () => {
    const app = await loadMain('?seed=42&w=16&h=16');
    const total = wallSegments(generateMaze({ width: 16, height: 16, seed: 42 })).length;
    app.click('fps-enter-button');
    assert.equal(app.el('hidden-map-hint').hidden, true, 'aide masquée en FPS');
    app.step();
    app.step();
    app.click('fps-exit-button');
    const lines = topViewLines(app) - PLAYER_LINES;
    assert.ok(lines > 64, 'zones explorées en plus du contour');
    assert.ok(lines < total / 2, `${lines} murs sur ${total}`);
    assert.equal(app.el('hidden-map-hint').hidden, false);
  });

  test('manche terminée : plan entier avec la sortie ; nouvelle génération : masqué à nouveau', async () => {
    const app = await loadMain(SEARCH);
    app.click('fps-enter-button');
    playUntilLost(app);
    app.click('fps-exit-button');
    assert.equal(topViewLines(app), ALL_WALLS);
    assert.equal(app.el('hidden-map-hint').hidden, true);
    app.el('maze-form').dispatch('submit', { preventDefault() {} });
    assert.equal(topViewLines(app), OUTLINE + PLAYER_LINES);
    assert.equal(app.el('hidden-map-hint').hidden, false);
  });
});
