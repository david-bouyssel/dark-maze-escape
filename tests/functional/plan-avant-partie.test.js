// Plan docs/design/plan-avant-partie.md (T2), §2, §3 et §6 : écran de choix avec le labyrinthe
// toujours entier, sans sortie ni joueur ; plan jamais dessiné pendant une manche ; quitter
// oublie la manche (vrai src/main.js sous DOM factice).
import { test, describe, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { generateMaze } from '../../src/maze/maze.js';
import { wallSegments } from '../../src/render/maze-geometry.js';
import { drawMaze } from '../../src/render/canvas-renderer.js';
import { PALETTE } from '../../src/render/palette.js';
import { setLocale, t } from '../../src/i18n/i18n.js';
import { freshJar, loadMain, restoreGlobals, saveGlobals } from './main-dom.js';

const BIG = '?seed=42&w=16&h=16';
/** Joueur immobile : défaite. */
const LOSING = '?seed=5&w=3&h=3';
const VARIANTS = [['Fuite', ''], ['Chasse', '&v=shooter&m=3']];
const wallCount = (maze) => wallSegments(maze).length;
const BIG_WALLS = wallCount(generateMaze({ width: 16, height: 16, seed: 42 }));

/** Appels et affectations faits sur le contexte 2D du canvas de jeu pendant act(). */
function recordCanvas(app, act) {
  const canvas = app.el('maze-canvas');
  const { getContext } = canvas;
  const ops = [];
  canvas.getContext = function getRecordingContext(...params) {
    const inner = getContext.apply(this, params);
    return new Proxy({}, {
      get(target, prop) {
        const value = inner[prop];
        if (typeof value !== 'function') return value;
        return (...args) => { ops.push({ name: String(prop), args }); return value(...args); };
      },
      set(target, prop, value) {
        ops.push({ name: `set:${String(prop)}`, args: [value] });
        inner[prop] = value;
        return true;
      },
    });
  };
  try {
    act();
  } finally {
    canvas.getContext = getContext;
  }
  return ops;
}
const count = (ops, name) => ops.filter((op) => op.name === name).length;
const usesColor = (ops, color) => ops.some((op) => op.name === 'set:fillStyle' && op.args[0] === color);

function resize(app) {
  app.win.dispatch('resize', {});
  app.step();
}

/** Labyrinthe décrit par les champs de l'écran de choix. */
const shownMaze = (app) => generateMaze({
  width: Number(app.el('maze-width').value),
  height: Number(app.el('maze-height').value),
  seed: Number(app.el('maze-seed').value),
});

/** Vérifie que act() dessine le labyrinthe courant entier et rien d'autre. */
function assertWholePlan(app, act, label) {
  const ops = recordCanvas(app, act);
  const maze = shownMaze(app);
  assert.equal(count(ops, 'lineTo'), wallCount(maze), `${label} : tous les murs, aucune pointe de joueur`);
  assert.equal(count(ops, 'arc'), 0, `${label} : aucun disque de joueur ou de monstre`);
  assert.equal(usesColor(ops, PALETTE.topExit), false, `${label} : aucune sortie`);
  const expected = recordCanvas(app, () => drawMaze(app.el('maze-canvas'), maze));
  assert.deepEqual(ops, expected, `${label} : labyrinthe nu`);
}

const STATS = ['end-stat-time', 'end-stat-explored', 'end-stat-distance'];

/** Joueur immobile jusqu'à la défaite : nombre d'images et bilan affiché. */
function playUntilLost(app) {
  let frames = 0;
  while (frames < 20000 && app.el('end-screen').hidden) { app.step(); frames += 1; }
  assert.equal(app.el('end-screen').hidden, false, 'défaite attendue');
  return { frames, stats: STATS.map((id) => app.el(id).textContent) };
}

/** Manche entamée en marchant et en tournant (exploration, distance et chrono non nuls). */
function walkABit(app) {
  app.step();
  for (const code of ['ArrowRight', 'ArrowUp', 'ArrowLeft', 'ArrowUp']) {
    app.key(code);
    for (let i = 0; i < 12; i += 1) app.step();
    app.key(code, 'keyup');
  }
  assert.equal(app.el('end-screen').hidden, true, 'manche encore en cours');
}

function quit(app) {
  app.click('fps-exit-button');
  app.click('quit-confirm-button');
  assert.equal(app.inFps(), false, 'retour à l’écran de choix');
}

describe('plan entier avant la partie', () => {
  before(saveGlobals);
  after(restoreGlobals);
  afterEach(() => setLocale('fr'));

  test('témoins : sortie et joueur détectés s’ils étaient dessinés', async () => {
    const app = await loadMain(LOSING);
    const ops = recordCanvas(app, () => drawMaze(app.el('maze-canvas'), shownMaze(app), {
      exit: { cellX: 0, cellY: 0 }, replay: { player: { x: 0.5, y: 0.5, angle: 0 } },
    }));
    assert.ok(usesColor(ops, PALETTE.topExit));
    assert.equal(count(ops, 'arc'), 1);
    assert.ok(count(ops, 'lineTo') > wallCount(shownMaze(app)));
  });

  for (const [name, suffix] of VARIANTS) {
    test(`${name} : chargement par lien, « Générer », abandon confirmé : tous les murs, ni sortie ni joueur`, async () => {
      const app = await loadMain(BIG + suffix);
      assert.equal(app.el('maze-seed').value, '42');
      assertWholePlan(app, () => resize(app), 'chargement');

      const submit = () => app.el('maze-form').dispatch('submit', { preventDefault() {} });
      assertWholePlan(app, submit, 'Générer');
      assert.notEqual(app.el('maze-seed').value, '42', 'autre labyrinthe');
      assertWholePlan(app, () => resize(app), 'après Générer');

      app.click('fps-enter-button');
      walkABit(app);
      app.click('fps-exit-button');
      assertWholePlan(app, () => app.click('quit-confirm-button'), 'abandon');
      assertWholePlan(app, () => resize(app), 'après abandon');
    });
  }

  test('après une défaite : retour direct, plan entier sans la sortie', async () => {
    const app = await loadMain(LOSING);
    app.click('fps-enter-button');
    playUntilLost(app);
    assertWholePlan(app, () => app.click('fps-exit-button'), 'retour après défaite');
    assert.equal(app.el('quit-screen').hidden, true, 'aucune popin');
    assert.equal(app.inFps(), false);
    assertWholePlan(app, () => resize(app), 'après défaite');
  });

  for (const [name, suffix] of VARIANTS) {
    test(`${name} : FPS, pause et popin : redimensionnement et langue ne dessinent jamais le plan`, async () => {
      const app = await loadMain(BIG + suffix);
      const flag = (code) => app.el('lang-flags').children
        .find((button) => button.getAttribute('data-lang') === code).dispatch('click', {});
      const assertNoPlan = (label) => {
        const resized = recordCanvas(app, () => resize(app));
        assert.ok(resized.length > 0, `${label} : image FPS redessinée`);
        for (const [what, ops] of [
          ['redimensionnement', resized],
          ['langue', recordCanvas(app, () => { flag('en'); flag('fr'); })],
        ]) {
          assert.ok(count(ops, 'lineTo') < BIG_WALLS / 2, `${label}, ${what} : plan dessiné`);
          assert.equal(usesColor(ops, PALETTE.topExit), false, `${label}, ${what} : sortie dessinée`);
        }
      };
      assert.equal(count(recordCanvas(app, () => resize(app)), 'lineTo'), BIG_WALLS, 'témoin : plan détectable');
      app.click('fps-enter-button');
      app.step();
      assertNoPlan('FPS');
      app.key('Tab');
      assertNoPlan('carte plein écran');
      app.key('Tab');
      app.key('KeyP');
      assert.equal(app.el('pause-screen').hidden, false);
      assertNoPlan('pause');
      app.key('Escape');
      assert.equal(app.el('quit-screen').hidden, false);
      assertNoPlan('popin en pause');
      app.click('quit-cancel-button');
      app.key('KeyP');
      app.key('Escape');
      assertNoPlan('popin en jeu');
    });
  }

  test('popin ouverte avant la première image : la vue FPS recouvre le plan', async () => {
    const app = await loadMain(BIG);
    app.click('fps-enter-button');
    const ops = recordCanvas(app, () => app.click('fps-exit-button'));
    assert.ok(ops.length > 0, 'image dessinée à l’ouverture');
    assert.ok(count(ops, 'lineTo') < BIG_WALLS / 2);
  });
});

describe('abandon confirmé : la manche est oubliée', () => {
  before(saveGlobals);
  after(restoreGlobals);

  test('ni écran de fin, ni cookie, ni replay ; « Jouer » : chrono, exploration et distance à zéro', async () => {
    const fresh = await loadMain(LOSING, freshJar());
    fresh.click('fps-enter-button');
    const reference = playUntilLost(fresh);

    const app = await loadMain(LOSING, freshJar());
    app.click('fps-enter-button');
    walkABit(app);
    quit(app);
    assert.equal(app.el('end-screen').hidden, true);
    assert.deepEqual(app.jar.writes, []);
    app.click('end-replay-button');
    assert.equal(app.el('replay-controls').hidden, true, 'replay oublié');
    assert.equal(app.inFps(), false);

    app.click('fps-enter-button');
    assert.deepEqual(playUntilLost(app), reference, 'manche identique à une première manche');
    // Manche finie : replay disponible, puis oublié en quittant.
    app.click('end-replay-button');
    assert.equal(app.el('replay-controls').hidden, false);
    app.key('Escape');
    app.click('fps-exit-button');
    app.click('end-replay-button');
    assert.equal(app.el('replay-controls').hidden, true);
    assert.deepEqual(app.jar.writes, []);
  });

  test('abandon en pause : la manche suivante n’est pas en pause', async () => {
    const app = await loadMain(LOSING);
    app.click('fps-enter-button');
    app.step();
    app.key('KeyP');
    quit(app);
    assert.equal(app.el('pause-screen').hidden, true);
    app.click('fps-enter-button');
    assert.equal(app.el('pause-screen').hidden, true);
    playUntilLost(app);
  });

  test('retour au titre et changement de version : manche neuve à chaque « Jouer »', async () => {
    const references = {};
    for (const [name, search] of [['escape', LOSING], ['shooter', `${LOSING}&v=shooter&m=1`]]) {
      const fresh = await loadMain(search);
      fresh.click('fps-enter-button');
      references[name] = playUntilLost(fresh);
    }
    const app = await loadMain(LOSING);
    app.click('fps-enter-button');
    walkABit(app);
    quit(app);
    app.click('setup-back-button');
    app.click('title-new-game-button');
    app.click('fps-enter-button');
    walkABit(app);
    quit(app);
    for (const version of ['shooter', 'escape']) {
      app.click('setup-back-button');
      app.click('title-version-button');
      app.click(`version-${version}-button`);
      app.click('title-new-game-button');
      assertWholePlan(app, () => resize(app), version);
      app.click('fps-enter-button');
      assert.deepEqual(playUntilLost(app), references[version], version);
      app.click('fps-exit-button');
      app.click('fps-enter-button');
      walkABit(app);
      quit(app);
    }
  });

  test('Chasse : compteur de monstres tués remis à zéro après un abandon', async () => {
    const zero = t('shooter.kills', { count: 0, required: 5 });
    let app;
    let killed = false;
    // Tir continu en tournant : première graine où un monstre est touché.
    for (let seed = 1; seed <= 20 && !killed; seed += 1) {
      app = await loadMain(`?seed=${seed}&w=3&h=3&v=shooter&m=5&d=easy`);
      app.click('fps-enter-button');
      assert.equal(app.el('kill-counter').textContent, zero);
      app.key('ControlLeft');
      app.key('ArrowRight', 'keydown', { ctrlKey: true });
      for (let i = 0; i < 1500 && !killed && app.el('end-screen').hidden; i += 1) {
        app.step();
        killed = app.el('kill-counter').textContent !== zero && app.el('end-screen').hidden;
      }
    }
    assert.ok(killed, 'aucun monstre touché');
    quit(app);
    app.click('fps-enter-button');
    assert.equal(app.el('kill-counter').textContent, zero);
    app.step();
    assert.equal(app.el('kill-counter').textContent, zero);
  });
});
