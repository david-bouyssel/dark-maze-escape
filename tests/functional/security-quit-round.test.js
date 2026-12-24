// Sécurité de l'abandon d'une manche (docs/design/plan-avant-partie.md) sur le vrai src/main.js
// sous DOM factice : aucun score gagné en quittant, événements forgés sans double boucle ni plan
// affiché pendant une manche, liens hostiles sur l'écran de choix.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateMaze } from '../../src/maze/maze.js';
import { toTileGrid } from '../../src/maze/grid.js';
import { wallSegments } from '../../src/render/maze-geometry.js';
import { drawMaze } from '../../src/render/canvas-renderer.js';
import { PALETTE } from '../../src/render/palette.js';
import { findExit } from '../../src/game/exit.js';
import { shortestPath } from '../../src/game/pathfinding.js';
import { createRound, stepRound } from '../../src/game/round.js';
import { computeIntent, actionForCode } from '../../src/game/input.js';
import { DIFFICULTY } from '../../src/game/difficulty.js';
import { parseScoreBook } from '../../src/game/score.js';
import { fr } from '../../src/i18n/fr.js';
import { FRAME_MS, freshJar, loadMain, restoreGlobals, saveGlobals } from './main-dom.js';

const BIG = '?seed=42&w=16&h=16';
const BIG_WALLS = wallSegments(generateMaze({ width: 16, height: 16, seed: 42 })).length;
const VARIANTS = [['Fuite', BIG], ['Chasse', `${BIG}&v=shooter&m=3`]];

/** Première graine 3 × 3 gagnée par un parcours piloté : touches tenues à chaque image. */
function findWinningRun(difficulty) {
  for (let seed = 1; seed < 200; seed += 1) {
    const grid = toTileGrid(generateMaze({ width: 3, height: 3, seed }));
    const exit = findExit(grid);
    const path = shortestPath(grid, 1, 1, exit.tx, exit.ty);
    let round = createRound({ grid, seed, exit, difficulty });
    let waypoint = 1;
    let dt = 0;
    const frames = [];
    while (frames.length < 2000 && round.state.status === 'playing') {
      const { player } = round;
      const at = (i) => [path[i].tx + 0.5 - player.x, path[i].ty + 0.5 - player.y];
      if (Math.hypot(...at(waypoint)) < 0.2 && waypoint < path.length - 1) waypoint += 1;
      const [dx, dy] = at(waypoint);
      const delta = Math.atan2(dy, dx) - player.angle;
      const error = Math.atan2(Math.sin(delta), Math.cos(delta));
      const keys = [];
      if (error > 0.05) keys.push('ArrowRight');
      if (error < -0.05) keys.push('ArrowLeft');
      if (Math.abs(error) < 0.3) keys.push('ArrowUp', 'ShiftLeft');
      frames.push(keys);
      round = stepRound(round, computeIntent(keys.map(actionForCode), { alwaysRun: false }), dt, 0).round;
      dt = FRAME_MS / 1000;
    }
    if (round.state.status === 'won') return { search: `?seed=${seed}&w=3&h=3&d=${difficulty}`, frames };
  }
  throw new Error('no winning seed');
}
const RUN = findWinningRun(DIFFICULTY.EASY);

/** Rejoue RUN sur la manche qui vient de commencer ; atImage : actions forgées avant une image. */
function playWinningRun(app, atImage = {}) {
  let held = [];
  RUN.frames.forEach((keys, i) => {
    atImage[i]?.();
    for (const code of held) if (atImage[i] || !keys.includes(code)) app.key(code, 'keyup');
    for (const code of keys) app.key(code, 'keydown', { shiftKey: keys.includes('ShiftLeft') });
    held = keys;
    app.step();
  });
}

/** Classement de la Fuite écrit en dernier ; celui de la Chasse doit rester vide. */
function savedTable(jar) {
  const value = jar.writes.at(-1).split(';')[0];
  const book = parseScoreBook(value.slice(value.indexOf('=') + 1));
  assert.notEqual(book, null, 'texte écrit relisible sans décodage');
  assert.deepEqual(Object.values(book.shooter).flat(), [], 'victoire en Fuite rangée en Chasse');
  return book.escape;
}

/** Images demandées par pas d'horloge : 1 par boucle active. */
function loopsPerStep(app) {
  app.step();
  const original = globalThis.requestAnimationFrame;
  let count = 0;
  globalThis.requestAnimationFrame = (cb) => { count += 1; return original(cb); };
  app.step();
  globalThis.requestAnimationFrame = original;
  return count;
}

/** Traits et rectangles dessinés sur le canvas pendant act(). */
function drawnBy(app, act) {
  const { fills } = app.el('maze-canvas');
  fills.length = 0;
  fills.lines = 0;
  act();
  return { lines: fills.lines, rects: fills.length };
}

/** Couleurs de remplissage choisies sur le canvas pendant act(). */
function fillStylesDuring(canvas, act) {
  const styles = [];
  const { getContext } = canvas;
  canvas.getContext = function getRecordingContext(...args) {
    return new Proxy(getContext.apply(this, args), {
      set(target, prop, value) {
        if (prop === 'fillStyle') styles.push(value);
        target[prop] = value;
        return true;
      },
    });
  };
  act();
  canvas.getContext = getContext;
  return styles;
}

function resize(app) {
  app.win.dispatch('resize', {});
  app.step();
}

const quitOpen = (app) => !app.el('quit-screen').hidden;

describe('sécurité : abandon d’une manche', () => {
  before(saveGlobals);
  after(restoreGlobals);

  test('quitter n’écrit aucun cookie ; quitter puis gagner donne le score d’une manche directe', async () => {
    const direct = await loadMain(RUN.search, freshJar());
    direct.click('fps-enter-button');
    playWinningRun(direct);
    assert.equal(direct.jar.writes.length, 1, 'victoire de référence');

    const app = await loadMain(RUN.search, freshJar());
    for (let i = 0; i < 3; i += 1) {
      app.click('fps-enter-button');
      for (let n = 0; n < 40; n += 1) app.step();
      app.click('fps-exit-button');
      app.click('quit-confirm-button');
      assert.equal(app.inFps(), false);
      assert.equal(app.el('end-screen').hidden, true);
    }
    assert.deepEqual(app.jar.writes, []);
    app.click('fps-enter-button');
    playWinningRun(app);
    assert.equal(app.jar.writes.length, 1);
    assert.deepEqual(savedTable(app.jar), savedTable(direct.jar));
  });

  test('niveau forgé pendant la manche et la popin : score rangé au niveau joué, une seule fois', async () => {
    const app = await loadMain(RUN.search, freshJar());
    const difficulty = app.el('maze-difficulty');
    const link = app.el('share-link').value;
    app.click('fps-enter-button');
    difficulty.value = DIFFICULTY.NIGHTMARE;
    difficulty.dispatch('change', {});
    app.key('Escape');
    assert.ok(quitOpen(app));
    difficulty.dispatch('change', {});
    assert.equal(app.el('share-panel').hidden, true);
    assert.equal(app.el('share-link').value, link);
    app.click('quit-cancel-button');
    playWinningRun(app);
    assert.equal(app.jar.writes.length, 1, 'victoire enregistrée');
    const table = savedTable(app.jar);
    assert.equal(table[DIFFICULTY.EASY].length, 1);
    assert.equal(table[DIFFICULTY.NIGHTMARE].length, 0);
    // Quitter pendant l'animation de victoire : direct, sans second enregistrement.
    app.click('fps-exit-button');
    app.click('quit-confirm-button');
    for (let n = 0; n < 400; n += 1) app.step();
    assert.equal(app.inFps(), false);
    assert.equal(app.el('end-screen').hidden, true);
    assert.equal(app.jar.writes.length, 1);
  });

  for (const [name, search] of VARIANTS) {
    test(`${name} : clics forgés sur la popin fermée sans effet`, async () => {
      const app = await loadMain(search);
      const forge = () => { app.click('quit-confirm-button'); app.click('quit-cancel-button'); };
      forge();
      assert.deepEqual(app.visible(), ['game']);
      assert.equal(app.inFps(), false);
      assert.equal(loopsPerStep(app), 0, 'aucune boucle sur l’écran de choix');
      app.click('fps-enter-button');
      forge();
      assert.equal(app.inFps(), true);
      assert.equal(loopsPerStep(app), 1);
      app.key('KeyP');
      forge();
      assert.equal(app.el('pause-screen').hidden, false, 'aucune reprise forgée');
      assert.equal(loopsPerStep(app), 0);
    });

    test(`${name} : ouvertures, annulations et clics répétés : une seule boucle`, async () => {
      const app = await loadMain(search);
      app.click('fps-enter-button');
      for (let i = 0; i < 25; i += 1) {
        app.click('fps-exit-button');
        app.click('fps-exit-button');
        assert.ok(quitOpen(app));
        assert.equal(loopsPerStep(app), 0, 'manche figée');
        app.click('quit-cancel-button');
        app.click('quit-cancel-button');
        app.click('fps-enter-button');
        assert.equal(quitOpen(app), false);
        assert.equal(loopsPerStep(app), 1);
      }
      app.click('fps-exit-button');
      app.click('quit-confirm-button');
      app.click('quit-confirm-button');
      app.click('quit-cancel-button');
      assert.equal(app.inFps(), false);
      assert.equal(app.el('game-screen').inert, false);
      assert.equal(loopsPerStep(app), 0);
    });

    test(`${name} : popin ouverte, événements forgés : manche figée, jamais le plan`, async () => {
      const app = await loadMain(search);
      const plan = drawnBy(app, () => resize(app));
      assert.ok(plan.lines >= BIG_WALLS, 'témoin : plan entier sur l’écran de choix');
      app.click('fps-enter-button');
      // Avant la première image : le canvas porte encore le plan, l'ouverture le recouvre.
      const opening = drawnBy(app, () => app.key('Escape'));
      assert.ok(quitOpen(app));
      assert.ok(opening.rects > 0, 'image FPS dessinée à l’ouverture');
      assert.ok(opening.lines < BIG_WALLS / 2);
      const forged = drawnBy(app, () => {
        for (const code of ['KeyP', 'KeyX', 'Tab', 'ArrowUp', 'ControlLeft', 'Space', 'KeyZ']) {
          app.key(code);
          app.key(code, 'keydown', { repeat: true });
          app.key(code, 'keyup');
        }
        for (const id of ['resume-button', 'fps-enter-button', 'fps-exit-button', 'end-replay-button',
          'replay-close-button', 'replay-play-button', 'replay-restart-button', 'setup-back-button',
          'version-escape-button', 'version-shooter-button', 'maze-canvas']) app.click(id);
        app.el('maze-monsters').dispatch('change', {});
        app.win.dispatch('blur', {});
        for (const hidden of [true, false]) {
          app.doc.hidden = hidden;
          app.doc.dispatch('visibilitychange', {});
        }
        app.doc.dispatch('pointerlockchange', {});
        resize(app);
      });
      assert.ok(forged.lines < BIG_WALLS / 2, `${forged.lines} traits`);
      assert.ok(quitOpen(app));
      assert.equal(app.inFps(), true);
      assert.equal(app.el('pause-screen').hidden, true);
      assert.equal(app.doc.pointerLockElement, null);
      assert.equal(loopsPerStep(app), 0);
      app.click('quit-cancel-button');
      assert.equal(loopsPerStep(app), 1);
    });

    test(`${name} : « Rejouer » et « Nouveau labyrinthe » forgés sous la popin : une boucle au plus, ni plan ni score`, async () => {
      const app = await loadMain(search, freshJar());
      app.click('fps-enter-button');
      app.click('fps-exit-button');
      const drawn = drawnBy(app, () => {
        app.click('replay-button');
        app.click('replay-button');
        app.click('end-new-maze-button');
      });
      assert.ok(drawn.lines < BIG_WALLS / 2);
      app.click('quit-cancel-button');
      assert.equal(loopsPerStep(app), 1);
      app.click('fps-exit-button');
      app.click('quit-confirm-button');
      assert.equal(app.inFps(), false);
      assert.equal(loopsPerStep(app), 0);
      assert.deepEqual(app.jar.writes, []);
    });
  }

  test('liens hostiles : écran de choix, message fixe, sortie jamais marquée, popin fermée', async () => {
    for (const search of [
      '?seed=%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E&w=16&h=16', '?seed=1&w=99999&h=99999',
      '?seed=-1&w=3&h=3', '?seed=1&seed=2&w=3&h=3', '?seed=1&w=3&h=3&d=__proto__',
      '?seed=1&w=3&h=3&v=shooter&m=1e9', '?seed=1&w=3&h=3&v=constructor',
    ]) {
      const app = await loadMain(search);
      assert.deepEqual(app.visible(), ['game'], search);
      assert.equal(app.el('maze-error').textContent, fr['errors.sharedLink'], search);
      assert.equal(app.inFps(), false, search);
      assert.equal(quitOpen(app), false, search);
      const canvas = app.el('maze-canvas');
      const marked = fillStylesDuring(canvas, () => {
        drawMaze(canvas, generateMaze({ width: 3, height: 3, seed: 1 }), { exit: { cellX: 0, cellY: 0 } });
      });
      assert.ok(marked.includes(PALETTE.topExit), 'témoin : marqueur détectable');
      const colors = fillStylesDuring(canvas, () => resize(app));
      assert.ok(colors.includes(PALETTE.floor), search);
      assert.equal(colors.includes(PALETTE.topExit), false, search);
      app.click('fps-enter-button');
      app.click('fps-exit-button');
      app.click('quit-confirm-button');
      assert.equal(app.inFps(), false, search);
    }
  });
});
