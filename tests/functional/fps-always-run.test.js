// Mode « toujours courir » (T2, plan docs/design/always-run.md) sur le câblage réel de
// src/main.js, avec un DOM factice (aucune dépendance) : bouton caché hors FPS et visible en
// FPS, clic et touche R qui basculent libellé et aria-pressed, R sans répétition, R en pause
// et sur l'écran de fin, état conservé entre vues et après « Rejouer », et joueur plus
// rapide en mode toujours courir (distance sur 1 s ~ x1,8).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fr } from '../../src/i18n/fr.js';
import { computeIntent } from '../../src/game/input.js';
import { stepPlayer } from '../../src/game/movement.js';

const translate = (k) => fr[k];

const ELEMENT_IDS = [ 'victory-hint',
  'maze-form', 'maze-width', 'maze-height', 'maze-seed', 'maze-difficulty', 'new-maze-button', 'maze-info',
  'maze-error', 'maze-canvas', 'fps-enter-button', 'fps-exit-button', 'sound-toggle-button', 'always-run-button', 'fps-help',
  'fps-goal', 'end-screen', 'end-title', 'end-message', 'end-stat-time', 'end-stat-explored', 'end-stat-distance', 'replay-button', 'end-new-maze-button',
  'touch-pad-move', 'touch-pad-actions', 'fps-help-touch',
  'pause-screen', 'pause-message', 'resume-button', 'round-status', 'sound-captions',
  'share-panel', 'share-link', 'share-copy-button', 'share-status',
  'title-screen', 'title-canvas', 'title-new-game-button', 'game-screen', 'scores-screen', 'rules-screen', 'rules-title', 'rules-back-button', 'title-rules-button', 'end-score', 'end-score-total', 'end-score-size', 'end-score-difficulty', 'end-score-time', 'end-score-rank', 'title-scores-button', 'scores-back-button', 'scores-body-nightmare', 'scores-body-normal', 'scores-body-easy', 
  'setup-back-button',
  'end-replay-button', 'replay-controls', 'replay-play-button', 'replay-speed-button', 'replay-restart-button', 'replay-close-button', 'replay-time', 'replay-progress',
];
const HIDDEN_AT_LOAD = new Set([ 'victory-hint', 'sound-captions', 'end-replay-button', 'replay-controls',
  'fps-exit-button', 'sound-toggle-button', 'always-run-button', 'fps-help', 'fps-goal', 'end-screen',
  'touch-pad-move', 'touch-pad-actions', 'fps-help-touch', 'pause-screen',
]);
const htmlWrites = [];

function fake2d() {
  const gradient = { addColorStop() {} };
  return new Proxy({}, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') return () => gradient;
      return () => {};
    },
    set(target, prop, value) { target[prop] = value; return true; },
  });
}
function makeHost() {
  const listeners = new Map();
  return {
    listeners,
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = listeners.get(type) ?? [];
      const i = list.indexOf(fn);
      if (i >= 0) list.splice(i, 1);
    },
    dispatch(type, ev) { for (const fn of [...(listeners.get(type) ?? [])]) fn(ev); },
  };
}
function makeClassList() {
  const set = new Set();
  return { add: (c) => set.add(c), remove: (c) => set.delete(c), has: (c) => set.has(c) };
}

const fakeDocument = {
  ...makeHost(), title: '', hidden: false, activeElement: null,
  querySelectorAll: () => [],
  body: { classList: makeClassList() },
};
class FakeElement {}

function makeElement(id) {
  const attrs = new Map();
  const el = {
    ...makeHost(), id, hidden: HIDDEN_AT_LOAD.has(id), replaceChildren(...nodes) { this.children = nodes; }, value: '', style: {},
    width: 300, height: 150, clientWidth: 0, clientHeight: 0,
    parentElement: { clientWidth: 320, clientHeight: 240 },
    classList: makeClassList(),
    textContent: '',
    setAttribute(n, v) { attrs.set(n, String(v)); },
    getAttribute(n) { return attrs.has(n) ? attrs.get(n) : null; },
    focus() { fakeDocument.activeElement = el; }, blur() {},
    getContext() { return fake2d(); },
    insertAdjacentHTML() { htmlWrites.push(`${id}.insertAdjacentHTML`); },
  };
  // Rendu initial de index.html : libellés et aria-pressed des boutons de son et de course.
  if (id === 'sound-toggle-button') {
    el.textContent = translate('sound.mute');
    el.setAttribute('aria-pressed', 'false');
  }
  if (id === 'always-run-button') {
    el.textContent = translate('run.alwaysOff');
    el.setAttribute('aria-pressed', 'false');
  }
  for (const prop of ['innerHTML', 'outerHTML']) {
    Object.defineProperty(el, prop, { get() { return ''; }, set() { htmlWrites.push(`${id}.${prop}`); } });
  }
  return el;
}
const elements = new Map(ELEMENT_IDS.map((id) => [id, makeElement(id)]));
elements.get('maze-difficulty').value = 'normal';
fakeDocument.getElementById = (id) => elements.get(id) ?? null;
fakeDocument.createElement = (tag) => ({ tagName: tag, textContent: '', className: '' });
const el = (id) => elements.get(id);
const runButton = () => el('always-run-button');
const runLabel = () => runButton().textContent;
const runPressed = () => runButton().getAttribute('aria-pressed');
const alwaysOn = () => runLabel() === translate('run.alwaysOn');
const paused = () => el('pause-screen').hidden === false;
const endShown = () => el('end-screen').hidden === false;

const fakeWindow = makeHost();
const contexts = [];
function fakeParam() {
  return new Proxy({}, { get: () => () => {}, set: () => true });
}
class FakeAudioContext {
  constructor() {
    const ctx = {
      currentTime: 0, destination: {},
      resume() { return Promise.resolve(); },
      suspend() { return Promise.resolve(); },
      createOscillator() {
        return {
          type: null, frequency: fakeParam(), onended: null,
          connect() {}, disconnect() {}, start() {}, stop() {},
        };
      },
      createGain() { return { gain: fakeParam(), connect() {}, disconnect() {} }; },
      createBiquadFilter() {
        return { type: null, Q: fakeParam(), frequency: fakeParam(), connect() {}, disconnect() {} };
      },
    };
    contexts.push(ctx);
    return ctx;
  }
}
fakeWindow.AudioContext = FakeAudioContext;
fakeWindow.webkitAudioContext = FakeAudioContext;

const frames = new Map();
let nextFrame = 1;
let clock = 0;
function runFrames(n, stepMs = 50) {
  for (let i = 0; i < n && frames.size > 0; i++) {
    const [[id, cb]] = frames;
    frames.delete(id);
    clock += stepMs;
    if (contexts[0]) contexts[0].currentTime = clock / 1000;
    cb(clock);
  }
}
function key(type, code, extra = {}) {
  const ev = {
    code, key: typeof code === 'string' ? code : '', ctrlKey: false, metaKey: false,
    altKey: false, shiftKey: false, repeat: false, ...extra,
    defaultPrevented: false, preventDefault() { this.defaultPrevented = true; },
  };
  fakeWindow.dispatch(type, ev);
  return ev;
}

const GLOBALS = ['window', 'document', 'requestAnimationFrame', 'cancelAnimationFrame', 'Element',
  'fetch', 'XMLHttpRequest', 'WebSocket', 'localStorage', 'sessionStorage', 'indexedDB'];
const saved = {};

describe('toujours courir (T2) : câblage de main.js (DOM factice)', () => {
  before(async () => {
    for (const n of GLOBALS) saved[n] = Object.getOwnPropertyDescriptor(globalThis, n);
    globalThis.window = fakeWindow;
    globalThis.document = fakeDocument;
    globalThis.Element = FakeElement;
    globalThis.requestAnimationFrame = (cb) => { const id = nextFrame++; frames.set(id, cb); return id; };
    globalThis.cancelAnimationFrame = (id) => { frames.delete(id); };
    for (const n of ['fetch', 'XMLHttpRequest', 'WebSocket']) {
      Object.defineProperty(globalThis, n, {
        configurable: true, writable: true,
        value() { throw new Error('réseau interdit'); },
      });
    }
    for (const n of ['localStorage', 'sessionStorage', 'indexedDB']) {
      Object.defineProperty(globalThis, n, {
        configurable: true,
        get() { throw new Error('stockage interdit'); },
      });
    }
    await import('../../src/main.js');
    // Labyrinthe 8 x 8 à graine fixe : manche déterministe.
    el('maze-width').value = '8';
    el('maze-height').value = '8';
    el('maze-seed').value = '7';
    el('maze-form').dispatch('submit', { preventDefault() {} });
    assert.equal(el('maze-error').textContent, '');
  });
  after(() => {
    for (const n of GLOBALS) {
      if (saved[n]) Object.defineProperty(globalThis, n, saved[n]); else delete globalThis[n];
    }
  });

  test('vue de dessus : bouton caché, R sans effet et non bloquée, libellé initial', () => {
    assert.equal(runButton().hidden, true);
    assert.equal(key('keydown', 'KeyR').defaultPrevented, false, 'R non bloquée hors FPS');
    assert.equal(runLabel(), translate('run.alwaysOff'));
    assert.equal(runPressed(), 'false');
  });

  test('FPS : bouton visible ; clic bascule libellé et aria-pressed, second clic rétablit', () => {
    el('fps-enter-button').dispatch('click', {});
    assert.equal(runButton().hidden, false, 'bouton visible en FPS');
    runButton().dispatch('click', {});
    assert.equal(runLabel(), translate('run.alwaysOn'));
    assert.equal(runPressed(), 'true');
    runButton().dispatch('click', {});
    assert.equal(runLabel(), translate('run.alwaysOff'));
    assert.equal(runPressed(), 'false');
  });

  test('touche R bascule ; auto-répétition et Ctrl+R sans effet (Ctrl+R reste au navigateur)', () => {
    const ev = key('keydown', 'KeyR');
    assert.equal(ev.defaultPrevented, true);
    assert.equal(alwaysOn(), true);
    assert.equal(runPressed(), 'true');
    key('keyup', 'KeyR');
    assert.equal(key('keydown', 'KeyR', { repeat: true }).defaultPrevented, true);
    assert.equal(alwaysOn(), true, 'répétition ignorée');
    assert.equal(key('keydown', 'KeyR', { ctrlKey: true }).defaultPrevented, false);
    assert.equal(alwaysOn(), true, 'Ctrl+R ignorée');
    key('keyup', 'KeyR');
    key('keydown', 'KeyR');
    assert.equal(alwaysOn(), false, 'R rétablit');
    assert.equal(runPressed(), 'false');
    key('keyup', 'KeyR');
  });

  test('pause : R bascule le mode sans reprendre la manche, puis P reprend', () => {
    key('keydown', 'KeyP');
    assert.equal(paused(), true);
    assert.equal(key('keydown', 'KeyR').defaultPrevented, true);
    assert.equal(alwaysOn(), true, 'R en pause bascule');
    assert.equal(paused(), true, 'R ne reprend pas la manche');
    key('keyup', 'KeyR');
    key('keydown', 'KeyP');
    assert.equal(paused(), false);
    key('keyup', 'KeyP');
  });

  test('état conservé entre vues : Échap puis réentrée gardent libellé et aria-pressed', () => {
    assert.equal(alwaysOn(), true);
    key('keydown', 'Escape');
    assert.equal(runButton().hidden, true, 'bouton caché hors FPS');
    key('keyup', 'Escape');
    el('fps-enter-button').dispatch('click', {});
    assert.equal(runButton().hidden, false);
    assert.equal(runLabel(), translate('run.alwaysOn'));
    assert.equal(runPressed(), 'true');
    runButton().dispatch('click', {});
    assert.equal(alwaysOn(), false);
  });

  test('fin de manche : R reste active sur l\'écran de fin ; « Rejouer » conserve l\'état', () => {
    runButton().dispatch('click', {});
    assert.equal(alwaysOn(), true);
    // Le monstre immobile rattrape le joueur : défaite (budget borné, déterministe).
    runFrames(40000);
    assert.equal(endShown(), true, 'écran de fin atteint');
    assert.equal(key('keydown', 'KeyR').defaultPrevented, true, 'R active sur l\'écran de fin');
    assert.equal(alwaysOn(), false);
    key('keyup', 'KeyR');
    runButton().dispatch('click', {});
    assert.equal(alwaysOn(), true);
    el('replay-button').dispatch('click', {});
    assert.equal(endShown(), false, 'nouvelle manche');
    assert.equal(alwaysOn(), true, 'l\'état survit à « Rejouer »');
    assert.equal(runPressed(), 'true');
  });

  test('aucune écriture HTML dynamique', () => {
    assert.deepEqual(htmlWrites, [], 'aucune écriture HTML dynamique');
  });
});

describe('toujours courir (T2) : vitesse effective', () => {
  // Grille ouverte 40 x 40 (tuiles 0 = sol), joueur au centre, marche avant 1 s.
  const grid = Object.freeze({ width: 40, height: 40, tiles: new Uint8Array(40 * 40) });
  function distanceOneSecond(actions, options) {
    let player = { x: 20.5, y: 20.5, angle: 0 };
    const x0 = player.x;
    const y0 = player.y;
    const intent = computeIntent(actions, options);
    for (let i = 0; i < 20; i++) {
      player = stepPlayer(player, intent, 0.05, grid);
    }
    return Math.hypot(player.x - x0, player.y - y0);
  }

  test('toujours courir sans Maj : distance sur 1 s ~ x1,8 celle de la marche', () => {
    const walk = distanceOneSecond(['forward']);
    const runAlways = distanceOneSecond(['forward'], { alwaysRun: true });
    assert.ok(walk > 0, 'marche effective');
    assert.ok(Math.abs(runAlways / walk - 1.8) < 0.01, `ratio ${runAlways / walk}`);
  });

  test('toujours courir avec Maj : marche (distance égale à la marche simple)', () => {
    const walk = distanceOneSecond(['forward']);
    const shiftWalk = distanceOneSecond(['forward', 'run'], { alwaysRun: true });
    assert.ok(Math.abs(shiftWalk - walk) < 1e-9, `${shiftWalk} vs ${walk}`);
  });
});
