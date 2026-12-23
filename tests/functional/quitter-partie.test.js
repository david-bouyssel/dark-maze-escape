// Plan docs/design/plan-avant-partie.md (T2), §4 et §6 : popin « Quitter la partie ? » (ouverture,
// annulation, confirmation, clavier, souris capturée, perte de focus, tactile, langue).
// Vrai src/main.js sous DOM factice.
import { test, describe, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generateMaze } from '../../src/maze/maze.js';
import { toTileGrid } from '../../src/maze/grid.js';
import { findExit } from '../../src/game/exit.js';
import { shortestPath } from '../../src/game/pathfinding.js';
import { createRound, stepRound } from '../../src/game/round.js';
import { computeIntent, actionForCode } from '../../src/game/input.js';
import { DEFAULT_DIFFICULTY } from '../../src/game/difficulty.js';
import { fr } from '../../src/i18n/fr.js';
import { en } from '../../src/i18n/en.js';
import { setLocale } from '../../src/i18n/i18n.js';
import { FRAME_MS, loadMain, restoreGlobals, saveGlobals } from './main-dom.js';

const html = readFileSync(new URL('../../src/index.html', import.meta.url), 'utf8');
const BIG = '?seed=42&w=16&h=16';
const HUNT = `${BIG}&v=shooter&m=3`;
/** Joueur immobile : défaite. */
const LOSING = '?seed=5&w=3&h=3';
const CANCEL = 'quit-cancel-button';
const CONFIRM = 'quit-confirm-button';
const EXIT = 'fps-exit-button';
const QUIT_IDS = ['quit-screen', 'quit-title', 'quit-message', CANCEL, CONFIRM];
const STATS = ['end-stat-time', 'end-stat-explored', 'end-stat-distance'];

/** Première graine 3 × 3 gagnée par un parcours piloté : touches tenues à chaque image. */
function findWinningRun() {
  for (let seed = 1; seed < 200; seed += 1) {
    const grid = toTileGrid(generateMaze({ width: 3, height: 3, seed }));
    const exit = findExit(grid);
    const path = shortestPath(grid, 1, 1, exit.tx, exit.ty);
    let round = createRound({ grid, seed, exit, difficulty: DEFAULT_DIFFICULTY });
    let waypoint = 1;
    let dt = 0;
    const frames = [];
    while (frames.length < 2000 && round.state.status === 'playing') {
      const { player } = round;
      const offset = (i) => [path[i].tx + 0.5 - player.x, path[i].ty + 0.5 - player.y];
      if (Math.hypot(...offset(waypoint)) < 0.2 && waypoint < path.length - 1) waypoint += 1;
      const [dx, dy] = offset(waypoint);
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
    if (round.state.status === 'won') return { search: `?seed=${seed}&w=3&h=3`, frames };
  }
  throw new Error('no winning seed');
}
const RUN = findWinningRun();

/** Joue RUN jusqu'à l'animation de victoire. */
async function winRound() {
  const app = await loadMain(RUN.search);
  app.click('fps-enter-button');
  let held = [];
  for (const keys of RUN.frames) {
    for (const code of held) if (!keys.includes(code)) app.key(code, 'keyup');
    for (const code of keys) app.key(code, 'keydown', { shiftKey: keys.includes('ShiftLeft') });
    held = keys;
    app.step();
  }
  for (const code of held) app.key(code, 'keyup');
  assert.equal(app.el('victory-hint').hidden, false, 'animation de victoire en cours');
  return app;
}

/** Faux contexte audio de la fenêtre, à installer avant « Jouer » ; compte suspend et resume. */
function fakeAudio(app) {
  const calls = { suspend: 0, resume: 0 };
  const param = () => new Proxy({}, { get: () => () => {}, set: () => true });
  const node = () => ({
    frequency: param(), gain: param(), Q: param(), connect() {}, disconnect() {}, start() {}, stop() {},
  });
  app.win.AudioContext = class {
    constructor() {
      this.currentTime = 0;
      this.destination = {};
    }
    resume() { calls.resume += 1; return Promise.resolve(); }
    suspend() { calls.suspend += 1; return Promise.resolve(); }
    createOscillator() { return node(); }
    createGain() { return node(); }
    createBiquadFilter() { return node(); }
  };
  return calls;
}

/** Entre en FPS et joue quelques images. */
async function startRound(search = BIG) {
  const app = await loadMain(search);
  const audio = fakeAudio(app);
  app.click('fps-enter-button');
  for (let i = 0; i < 5; i += 1) app.step();
  assert.ok(app.inFps());
  return { app, audio };
}

const isOpen = (app) => app.el('quit-screen').hidden === false;
const isPaused = (app) => app.el('pause-screen').hidden === false;
const focused = (app) => app.doc.activeElement?.id ?? null;

/** Images demandées par pas d'horloge : 1 par boucle active. */
function activeLoops(app) {
  app.step();
  const original = globalThis.requestAnimationFrame;
  let count = 0;
  globalThis.requestAnimationFrame = (cb) => { count += 1; return original(cb); };
  app.step();
  globalThis.requestAnimationFrame = original;
  return count;
}

/** Joueur immobile jusqu'à la défaite : nombre d'images et bilan affiché. */
function playUntilLost(app) {
  let frames = 0;
  while (frames < 20000 && app.el('end-screen').hidden) { app.step(); frames += 1; }
  assert.equal(app.el('end-screen').hidden, false, 'défaite attendue');
  return { frames, stats: STATS.map((id) => app.el(id).textContent) };
}

/** Manche perdante : quelques pas, `interlude`, puis immobile jusqu'à la défaite. */
async function lostRoundWith(interlude = () => {}) {
  const { app } = await startRound(LOSING);
  app.key('ArrowRight');
  for (let i = 0; i < 20; i += 1) app.step();
  app.key('ArrowRight', 'keyup');
  app.key('ArrowUp');
  for (let i = 0; i < 20; i += 1) app.step();
  interlude(app);
  app.key('ArrowUp', 'keyup');
  return playUntilLost(app);
}

/**
 * Appui sur Entrée comme dans un navigateur : le bouton qui a le focus est cliqué si l'événement
 * n'est pas empêché (à chaque répétition aussi).
 */
function pressEnter(app, { repeat = false, code = 'Enter' } = {}) {
  const event = app.key(code, 'keydown', { repeat });
  if (!event.defaultPrevented) app.doc.activeElement?.dispatch('click', {});
  return event;
}

function touchButton(action) {
  const button = Object.assign(new globalThis.Element(), {
    dataset: { action }, setPointerCapture() {}, pressed: false,
  });
  button.closest = () => button;
  button.classList = {
    add: () => { button.pressed = true; }, remove: () => { button.pressed = false; },
  };
  return button;
}

describe('popin « Quitter la partie ? » : ouverture, annulation, confirmation', () => {
  before(saveGlobals);
  after(restoreGlobals);

  for (const [name, search] of [['Fuite', BIG], ['Chasse', HUNT]]) {
    for (const [way, open] of [
      ['bouton', (app) => app.click(EXIT)],
      ['Échap', (app) => assert.equal(app.key('Escape').defaultPrevented, true)],
      ['Échap en pause', (app) => { app.key('KeyP'); assert.ok(isPaused(app)); app.key('Escape'); }],
    ]) {
      test(`${name}, ${way} : boucle arrêtée, son suspendu, focus sur « Continuer la partie », jeu inerte`, async () => {
        const { app, audio } = await startRound(search);
        assert.equal(isOpen(app), false);
        assert.equal(activeLoops(app), 1);
        const before = audio.suspend;
        open(app);
        assert.ok(isOpen(app));
        assert.ok(app.inFps(), 'la manche n’est pas quittée');
        assert.equal(activeLoops(app), 0);
        assert.ok(audio.suspend > before, 'son suspendu');
        assert.equal(focused(app), CANCEL);
        assert.equal(app.el('game-screen').inert, true);
        assert.equal(isPaused(app), way === 'Échap en pause', 'état de pause inchangé');
      });
    }
  }

  for (const [way, cancel] of [
    ['bouton', (app) => app.click(CANCEL)],
    ['Échap', (app) => assert.equal(app.key('Escape').defaultPrevented, true)],
  ]) {
    test(`annuler (${way}) en cours de manche : une seule boucle, son rétabli, focus sur la sortie`, async () => {
      const { app, audio } = await startRound();
      app.click(EXIT);
      const resumed = audio.resume;
      cancel(app);
      assert.equal(isOpen(app), false);
      assert.ok(app.inFps());
      assert.equal(app.el('game-screen').inert, false);
      assert.equal(focused(app), EXIT);
      assert.ok(audio.resume > resumed, 'son rétabli');
      assert.equal(isPaused(app), false);
      assert.equal(activeLoops(app), 1);
    });

    test(`annuler (${way}) après une longue attente : joueur, monstre et chrono inchangés`, async () => {
      const reference = await lostRoundWith((app) => app.key('ArrowUp', 'keyup'));
      const interrupted = await lostRoundWith((app) => {
        app.key('ArrowUp', 'keyup');
        app.key('Escape');
        for (let i = 0; i < 2000; i += 1) app.step(); // 32 s
        assert.ok(isOpen(app));
        cancel(app);
      });
      assert.deepEqual(interrupted.stats, reference.stats);
      // La première image de la reprise a une durée nulle.
      assert.equal(interrupted.frames, reference.frames + 1);
    });

    test(`annuler (${way}) en pause : toujours en pause, même message, rien ne repart`, async () => {
      for (const pause of [(app) => app.key('KeyP'), (app) => app.win.dispatch('blur', {})]) {
        const { app, audio } = await startRound();
        pause(app);
        const message = app.el('pause-message').textContent;
        assert.notEqual(message, '');
        app.el('resume-button').focus();
        app.key('Escape');
        const resumed = audio.resume;
        cancel(app);
        assert.equal(isOpen(app), false);
        assert.ok(isPaused(app));
        assert.equal(app.el('pause-message').textContent, message);
        assert.equal(focused(app), 'resume-button');
        assert.equal(app.el('game-screen').inert, false);
        assert.equal(audio.resume, resumed, 'son toujours coupé');
        assert.equal(activeLoops(app), 0);
        app.key('KeyP');
        assert.equal(isPaused(app), false);
        assert.equal(activeLoops(app), 1);
      }
    });
  }

  test('annuler en pause : focus rendu au bouton de sortie s’il l’avait à l’ouverture', async () => {
    const { app } = await startRound();
    app.key('KeyP');
    app.el(EXIT).focus();
    app.click(EXIT);
    app.click(CANCEL);
    assert.equal(focused(app), EXIT);
    assert.ok(isPaused(app));
  });

  test('carte plein écran conservée après annulation', async () => {
    const { app } = await startRound();
    app.key('Tab');
    assert.equal(app.el('maze-canvas').getAttribute('aria-label'), fr['canvas.labelFpsMap']);
    app.key('Escape');
    app.key('Escape');
    assert.equal(app.el('maze-canvas').getAttribute('aria-label'), fr['canvas.labelFpsMap']);
  });

  for (const pausedFirst of [false, true]) {
    test(`confirmer ${pausedFirst ? 'en pause' : 'en cours de manche'} : écran de choix, focus sur « Jouer », aucune boucle`, async () => {
      const { app } = await startRound();
      if (pausedFirst) app.key('KeyP');
      app.key('Escape');
      app.click(CONFIRM);
      assert.equal(isOpen(app), false);
      assert.equal(app.inFps(), false);
      assert.deepEqual(app.visible(), ['game']);
      assert.equal(app.el('maze-form').hidden, false);
      assert.equal(focused(app), 'fps-enter-button');
      assert.equal(app.el('game-screen').inert, false);
      assert.equal(isPaused(app), false);
      assert.equal(app.el('end-screen').hidden, true);
      assert.equal(activeLoops(app), 0);
    });
  }

  test('écran de fin : bouton et Échap sans popin ; replay : Échap revient au bilan', async () => {
    for (const leave of [(app) => app.click(EXIT), (app) => app.key('Escape')]) {
      const { app } = await startRound(LOSING);
      playUntilLost(app);
      app.click('end-replay-button');
      assert.equal(app.el('replay-controls').hidden, false);
      app.key('Escape');
      assert.equal(app.el('replay-controls').hidden, true);
      assert.equal(app.el('end-screen').hidden, false, 'retour au bilan');
      assert.equal(isOpen(app), false);
      leave(app);
      assert.equal(isOpen(app), false);
      assert.equal(app.inFps(), false);
      assert.equal(activeLoops(app), 0);
    }
  });

  test('animation de victoire : bouton sans popin ; Échap la saute seulement', async () => {
    const direct = await winRound();
    direct.click(EXIT);
    assert.equal(isOpen(direct), false);
    assert.equal(direct.inFps(), false);
    assert.equal(activeLoops(direct), 0);

    const skipped = await winRound();
    skipped.key('Escape');
    assert.equal(isOpen(skipped), false);
    assert.ok(skipped.inFps());
    assert.equal(skipped.el('end-screen').hidden, false);
  });
});

describe('popin « Quitter la partie ? » : clavier', () => {
  before(saveGlobals);
  after(restoreGlobals);

  test('Tab et Maj+Tab alternent entre les deux boutons ; focus perdu : « Continuer la partie »', async () => {
    const { app } = await startRound();
    app.key('Escape');
    for (const shiftKey of [false, true]) {
      for (const expected of [CONFIRM, CANCEL]) {
        assert.equal(app.key('Tab', 'keydown', { shiftKey }).defaultPrevented, true);
        assert.equal(focused(app), expected, `Maj : ${shiftKey}`);
      }
    }
    app.key('Tab');
    app.doc.activeElement = app.doc.body;
    app.key('Tab');
    assert.equal(focused(app), CANCEL);
    assert.ok(isOpen(app));
  });

  test('Échap maintenu : ni clignotement, ni sortie de l’écran de fin', async () => {
    const { app } = await startRound();
    const hold = () => {
      for (let i = 0; i < 5; i += 1) {
        assert.equal(app.key('Escape', 'keydown', { repeat: true }).defaultPrevented, true);
      }
    };
    hold();
    assert.equal(isOpen(app), false, 'une répétition n’ouvre pas');
    app.key('Escape');
    hold();
    assert.ok(isOpen(app), 'une répétition n’annule pas');
    app.key('Escape');
    hold();
    assert.equal(isOpen(app), false, 'une répétition ne rouvre pas');
    app.key('KeyP');
    hold();
    assert.equal(isOpen(app), false, 'ni en pause');
    assert.ok(isPaused(app));

    const { app: lost } = await startRound(LOSING);
    playUntilLost(lost);
    assert.equal(lost.key('Escape', 'keydown', { repeat: true }).defaultPrevented, true);
    assert.ok(lost.inFps());
    assert.equal(lost.el('end-screen').hidden, false);
  });

  test('Entrée et Espace : natives sur un appui neuf, répétitions empêchées', async () => {
    const { app } = await startRound();
    app.key('Escape');
    for (const code of ['Enter', 'NumpadEnter', 'Space']) {
      assert.equal(app.key(code, 'keydown', { repeat: true }).defaultPrevented, true, code);
      assert.equal(app.key(code).defaultPrevented, false, code);
      assert.equal(app.key(code, 'keyup').defaultPrevented, false, code);
      assert.ok(isOpen(app), code);
    }
  });

  for (const code of ['Enter', 'NumpadEnter']) {
    test(`${code} maintenue : après confirmation aucune partie lancée ; après annulation aucune réouverture`, async () => {
      const { app } = await startRound();
      app.key('Escape');
      pressEnter(app, { code });
      assert.equal(isOpen(app), false, 'annulée');
      for (let i = 0; i < 5; i += 1) pressEnter(app, { code, repeat: true });
      assert.equal(isOpen(app), false, 'pas rouverte');
      assert.ok(app.inFps());

      app.key('Escape');
      app.key('Tab');
      pressEnter(app, { code });
      assert.equal(app.inFps(), false, 'quittée');
      assert.equal(focused(app), 'fps-enter-button');
      for (let i = 0; i < 5; i += 1) {
        assert.equal(pressEnter(app, { code, repeat: true }).defaultPrevented, true);
      }
      assert.equal(app.inFps(), false, 'aucune partie lancée');
      pressEnter(app, { code });
      assert.ok(app.inFps(), 'un nouvel appui lance la partie');
    });
  }

  test('P, X, carte, flèches et Ctrl : sans effet, rien ne reste enfoncé après annulation', async () => {
    const { app } = await startRound(HUNT);
    const sound = app.el('sound-toggle-button').textContent;
    const label = app.el('maze-canvas').getAttribute('aria-label');
    app.key('Escape');
    for (const code of ['KeyP', 'KeyX', 'ArrowUp', 'ArrowRight', 'ShiftLeft', 'ControlLeft']) app.key(code);
    app.key('Tab');
    assert.ok(isOpen(app));
    assert.equal(isPaused(app), false);
    app.key('Escape');
    for (let i = 0; i < 30; i += 1) app.step();
    assert.equal(isPaused(app), false);
    assert.equal(app.el('sound-toggle-button').textContent, sound);
    assert.equal(app.el('maze-canvas').getAttribute('aria-label'), label);
    assert.doesNotMatch(app.captions(), /\[tir\]/);
    app.key('ControlLeft');
    app.step();
    assert.match(app.captions(), /\[tir\]/, 'témoin : tir détectable');
  });

  test('flèche tenue à l’ouverture ou enfoncée popin ouverte : le joueur ne bouge pas à la reprise', async () => {
    const released = await lostRoundWith((app) => app.key('ArrowUp', 'keyup'));
    const moving = await lostRoundWith((app) => { for (let i = 0; i < 10; i += 1) app.step(); });
    assert.notDeepEqual(moving.stats, released.stats, 'témoin : dix images de marche se voient au bilan');
    const held = await lostRoundWith((app) => {
      app.key('Escape');
      app.key('ArrowUp', 'keydown', { repeat: true });
      app.key('ArrowDown');
      app.key('Escape');
      for (let i = 0; i < 11; i += 1) app.step();
    });
    assert.deepEqual(held.stats, released.stats);
  });

  test('Alt + ← → empêché ; autres raccourcis du navigateur natifs, sans effet sur la popin', async () => {
    const { app } = await startRound();
    app.key('Escape');
    for (const code of ['ArrowLeft', 'ArrowRight']) {
      assert.equal(app.key(code, 'keydown', { altKey: true }).defaultPrevented, true, code);
    }
    for (const [code, extra] of [
      ['KeyR', { ctrlKey: true }], ['KeyL', { metaKey: true }], ['Tab', { ctrlKey: true }],
      ['KeyP', { ctrlKey: true }], ['KeyD', { altKey: true }],
    ]) {
      assert.equal(app.key(code, 'keydown', extra).defaultPrevented, false, code);
    }
    assert.ok(isOpen(app));
    assert.equal(focused(app), CANCEL);
  });

  test('Verr Maj suivi popin ouverte', async () => {
    const { app } = await startRound();
    const pressed = () => app.el('toggle-run-button').getAttribute('aria-pressed');
    const caps = (on) => app.key('CapsLock', 'keydown', {
      getModifierState: (name) => name === 'CapsLock' && on,
    });
    app.key('Escape');
    caps(true);
    assert.equal(pressed(), 'true');
    caps(false);
    assert.equal(pressed(), 'false');
    assert.ok(isOpen(app));
  });
});

describe('popin « Quitter la partie ? » : souris, focus, tactile', () => {
  before(saveGlobals);
  after(restoreGlobals);

  /** Manche en cours, souris capturée ; compte les demandes de verrou. */
  async function startLocked(search = BIG) {
    const { app } = await startRound(search);
    const canvas = app.el('maze-canvas');
    const { requestPointerLock } = canvas;
    const locks = { requested: 0 };
    canvas.requestPointerLock = () => { locks.requested += 1; return requestPointerLock.call(canvas); };
    const capture = () => canvas.dispatch('click', { pointerType: 'mouse', button: 0 });
    capture();
    assert.equal(app.doc.pointerLockElement, canvas, 'souris capturée');
    return { app, canvas, locks, capture };
  }

  test('souris capturée, ouverture par le bouton (Entrée) : verrou libéré sans pause, jamais repris seul', async () => {
    const { app, canvas, locks, capture } = await startLocked();
    app.el(EXIT).focus();
    pressEnter(app);
    assert.ok(isOpen(app));
    assert.equal(app.doc.pointerLockElement, null);
    assert.equal(isPaused(app), false, 'libérer le verrou ne met pas en pause');
    capture();
    assert.equal(app.doc.pointerLockElement, null, 'clic dans la vue ignoré popin ouverte');
    app.click(CANCEL);
    app.step();
    assert.equal(isPaused(app), false);
    assert.equal(locks.requested, 1, 'jamais repris seul');
    capture();
    assert.equal(app.doc.pointerLockElement, canvas, 'un clic dans la vue le reprend');
  });

  test('souris capturée : premier Échap -> pause, second -> popin par-dessus la pause', async () => {
    const { app } = await startLocked();
    app.key('Escape');
    assert.equal(app.doc.pointerLockElement, null);
    assert.ok(isPaused(app));
    assert.equal(isOpen(app), false);
    app.key('Escape');
    assert.ok(isOpen(app));
    assert.ok(isPaused(app));
  });

  test('Chasse : bouton de la souris tenu à l’ouverture ou enfoncé popin ouverte : aucun tir à la reprise', async () => {
    const { app } = await startLocked(HUNT);
    app.doc.dispatch('mousedown', { button: 0, preventDefault() {} });
    app.click(EXIT);
    app.doc.dispatch('mousedown', { button: 0, preventDefault() {} });
    app.click(CANCEL);
    for (let i = 0; i < 30; i += 1) app.step();
    assert.doesNotMatch(app.captions(), /\[tir\]/);
  });

  for (const pausedFirst of [false, true]) {
    test(`fenêtre sans focus, page cachée puis visible (${pausedFirst ? 'en pause' : 'en cours'}) : popin ouverte, muette`, async () => {
      const { app, audio } = await startRound();
      if (pausedFirst) app.key('KeyP');
      const message = app.el('pause-message').textContent;
      app.key('Escape');
      const resumed = audio.resume;
      app.win.dispatch('blur', {});
      for (const hidden of [true, false]) {
        app.doc.hidden = hidden;
        app.doc.dispatch('visibilitychange', {});
        assert.ok(isOpen(app));
        assert.equal(isPaused(app), pausedFirst, 'état de pause inchangé');
      }
      assert.equal(app.el('pause-message').textContent, message);
      assert.equal(audio.resume, resumed, 'son non repris');
      assert.equal(activeLoops(app), 0);
      app.click(CANCEL);
      assert.equal(isPaused(app), pausedFirst);
      assert.equal(activeLoops(app), pausedFirst ? 0 : 1);
    });
  }

  test('tactile : bouton tenu à l’ouverture relâché, joueur immobile à la reprise', async () => {
    const still = await lostRoundWith((app) => app.key('ArrowUp', 'keyup'));
    const forward = touchButton('forward');
    const down = (app) => {
      const button = Object.assign(touchButton('forward'), { classList: forward.classList });
      app.el('touch-pad-move').dispatch('pointerdown', { target: button, pointerId: 7, preventDefault() {} });
      assert.ok(forward.pressed, 'bouton enfoncé');
    };
    const walking = await lostRoundWith((app) => {
      app.key('ArrowUp', 'keyup');
      down(app);
      for (let i = 0; i < 10; i += 1) app.step();
      app.win.dispatch('blur', {});
      app.key('KeyP');
    });
    assert.notDeepEqual(walking.stats, still.stats, 'témoin : le bouton fait marcher');
    const interrupted = await lostRoundWith((app) => {
      app.key('ArrowUp', 'keyup');
      app.doc.querySelectorAll = (selector) => (
        selector === '.touch-button.is-pressed' && forward.pressed ? [forward] : []);
      down(app);
      app.click(EXIT);
      assert.equal(forward.pressed, false, 'apparence relâchée');
      app.click(CANCEL);
    });
    assert.deepEqual(interrupted.stats, still.stats);
  });

  test('tactile : pavés ignorés popin ouverte ; clic sur le voile sans effet', async () => {
    const { app } = await startRound(HUNT);
    const label = app.el('maze-canvas').getAttribute('aria-label');
    const press = (pad, action) => {
      const button = touchButton(action);
      app.el(pad).dispatch('pointerdown', { target: button, pointerId: 3, preventDefault() {} });
      return button.pressed;
    };
    app.click(EXIT);
    assert.equal(press('touch-pad-move', 'forward'), false);
    for (const action of ['fire', 'pause', 'toggleMap', 'toggleRun', 'toggleStrafe']) press('touch-pad-actions', action);
    const veil = app.el('quit-screen');
    veil.dispatch('click', { target: veil });
    assert.ok(isOpen(app), 'reprise toujours explicite');
    assert.equal(activeLoops(app), 0);
    app.click(CANCEL);
    app.step();
    assert.equal(isPaused(app), false);
    assert.equal(app.el('maze-canvas').getAttribute('aria-label'), label);
    assert.doesNotMatch(app.captions(), /\[tir\]/);
    assert.notEqual(app.el('toggle-run-button').getAttribute('aria-pressed'), 'true');
    assert.notEqual(app.el('toggle-strafe-button').getAttribute('aria-pressed'), 'true');
    assert.equal(press('touch-pad-move', 'forward'), true, 'témoin : pavé actif après annulation');
  });
});

describe('popin « Quitter la partie ? » : page', () => {
  before(saveGlobals);
  after(restoreGlobals);
  afterEach(() => setLocale('fr'));

  const tagOf = (id) => html.match(new RegExp(`<[^>]*\\sid="${id}"[^>]*>`))?.[0] ?? '';

  test('index.html : boîte alertdialog modale et reliée, hors de #game-screen, juste avant le pied de page', () => {
    assert.match(tagOf('quit-screen'), /\shidden[\s>]/);
    const start = html.indexOf('id="quit-screen"');
    const footer = html.indexOf('<footer');
    const block = html.slice(start, footer);
    const dialog = block.match(/<div class="quit-dialog"[^>]*>/)?.[0] ?? '';
    for (const attribute of [/role="alertdialog"/, /aria-modal="true"/, /aria-labelledby="quit-title"/,
      /aria-describedby="quit-message"/]) assert.match(dialog, attribute);
    for (const id of QUIT_IDS) assert.equal(html.split(`id="${id}"`).length, 2, `${id} unique`);
    for (const id of QUIT_IDS.slice(1)) assert.ok(block.includes(`id="${id}"`), id);
    assert.ok(block.indexOf(CANCEL) < block.indexOf(CONFIRM), '« Continuer la partie » en premier');
    assert.match(tagOf(CANCEL), /button-primary/);
    assert.match(tagOf(CONFIRM), /button-secondary/);
    // #game-screen (inerte popin ouverte) est refermé avant la popin.
    const opening = html.indexOf('id="game-screen"');
    assert.ok(opening >= 0 && opening < start);
    const between = html.slice(opening, start);
    assert.equal(between.split('</section>').length - between.split('<section').length, 1);
  });

  test('textes : data-i18n des quatre éléments, aucun texte en dur, repris au changement de langue', async () => {
    const keys = {
      'quit-title': 'quit.title', 'quit-message': 'quit.message', [CANCEL]: 'quit.cancel', [CONFIRM]: 'quit.confirm',
    };
    const { app } = await startRound();
    for (const [id, key] of Object.entries(keys)) {
      assert.match(tagOf(id), new RegExp(`data-i18n="${key.replace('.', '\\.')}"`));
      assert.match(html, new RegExp(`id="${id}"[^>]*></`), `${id} : vide dans la page`);
      app.el(id).setAttribute('data-i18n', key);
    }
    app.doc.querySelectorAll = (selector) => (
      selector === '[data-i18n]' ? Object.keys(keys).map((id) => app.el(id)) : []);
    app.key('Escape');
    for (const [code, locale] of [['en', en], ['fr', fr]]) {
      app.el('lang-flags').children.find((b) => b.getAttribute('data-lang') === code).dispatch('click', {});
      for (const [id, key] of Object.entries(keys)) assert.equal(app.el(id).textContent, locale[key]);
      assert.ok(isOpen(app));
      assert.equal(activeLoops(app), 0);
    }
  });

  test('popin absente de la page : sortie directe, manche oubliée', async () => {
    const fresh = await loadMain(LOSING);
    fresh.click('fps-enter-button');
    const reference = playUntilLost(fresh);
    for (const leave of [(app) => app.click(EXIT), (app) => app.key('Escape')]) {
      const app = await loadMain(LOSING, undefined, { without: QUIT_IDS });
      app.click('fps-enter-button');
      for (let i = 0; i < 40; i += 1) app.step();
      leave(app);
      assert.equal(app.inFps(), false);
      assert.equal(focused(app), 'fps-enter-button');
      assert.equal(activeLoops(app), 0);
      app.click('fps-enter-button');
      assert.deepEqual(playUntilLost(app), reference, 'manche neuve');
    }
  });
});
