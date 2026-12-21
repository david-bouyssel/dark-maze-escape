// T7 tactile allégé (plan docs/design/tactile-allege.md §6 cas 9, 10, 11) ; harnais repris de fps-always-run sur le câblage réel de
// src/main.js, avec un DOM factice (aucune dépendance) : le mode suit Verr Maj (clavier et
// souris), le bouton tactile le bascule (ignoré en pause et en fin de manche), R est sans
// effet, et joueur plus rapide en mode toujours courir (distance sur 1 s ~ x1,8).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { computeIntent } from '../../src/game/input.js';
import { stepPlayer } from '../../src/game/movement.js';

const ELEMENT_IDS = [ 'victory-hint',
  'maze-form', 'maze-width', 'maze-height', 'maze-seed', 'maze-difficulty', 'new-maze-button', 'maze-info',
  'maze-error', 'maze-canvas', 'fps-enter-button', 'fps-exit-button', 'sound-toggle-button', 'toggle-run-button',
  'fps-goal', 'end-screen', 'end-title', 'end-message', 'end-stat-time', 'end-stat-explored', 'end-stat-distance', 'replay-button', 'end-new-maze-button',
  'touch-pad-move', 'touch-pad-actions', 'toggle-strafe-button', 'touch-turn-left', 'touch-turn-right',
  'pause-screen', 'pause-message', 'resume-button', 'round-status', 'sound-captions',
  'share-panel', 'share-link', 'share-copy-button', 'share-status',
  'title-screen', 'title-canvas', 'title-new-game-button', 'game-screen', 'scores-screen', 'rules-screen', 'rules-title', 'rules-back-button', 'title-rules-button', 'end-score', 'end-score-total', 'end-score-size', 'end-score-difficulty', 'end-score-time', 'end-score-rank', 'end-top', 'end-top-title', 'end-top-body', 'title-scores-button', 'scores-back-button', 'scores-body-nightmare', 'scores-body-normal', 'scores-body-easy',
  'setup-back-button',
  'end-replay-button', 'replay-controls', 'replay-play-button', 'replay-speed-button', 'replay-restart-button', 'replay-close-button', 'replay-time', 'replay-progress',
];
const HIDDEN_AT_LOAD = new Set([ 'victory-hint', 'sound-captions', 'end-replay-button', 'replay-controls',
  'fps-exit-button', 'sound-toggle-button', 'fps-goal', 'end-screen',
  'touch-pad-move', 'touch-pad-actions', 'pause-screen',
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
  // Rendu initial de index.html : aria-pressed du bouton tactile de course.
  if (id === 'toggle-run-button' || id === 'toggle-strafe-button') el.setAttribute('aria-pressed', 'false');
  if (id === 'touch-turn-left') { el.setAttribute('data-i18n', 'touch.turnLeft'); el.setAttribute('data-i18n-aria-label', 'touch.turnLeftLabel'); }
  if (id === 'touch-turn-right') { el.setAttribute('data-i18n', 'touch.turnRight'); el.setAttribute('data-i18n-aria-label', 'touch.turnRightLabel'); }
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
const strafePressed = () => el('toggle-strafe-button').getAttribute('aria-pressed');
const turnLeft = () => el('touch-turn-left');
const turnRight = () => el('touch-turn-right');
/** Appui tactile sur un bouton d'action ; renvoie bouton, événement et capture. */
function tap(action, pad = 'touch-pad-actions') {
  const button = new FakeElement();
  button.dataset = { action };
  button.classList = makeClassList();
  button.captured = false;
  button.setPointerCapture = () => { button.captured = true; };
  button.closest = () => button;
  const ev = { target: button, pointerId: 1, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
  el(pad).dispatch('pointerdown', ev);
  return { button, ev };
}
const tapStrafe = () => tap('toggleStrafe');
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

describe('T7 tactile allégé : câblage de main.js (DOM factice)', () => {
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

  test('vue de dessus : tap « Pas de côté » ignoré', () => {
    const { ev } = tapStrafe();
    assert.equal(ev.defaultPrevented, false);
    assert.equal(strafePressed(), 'false');
  });

  test('FPS : tap bascule aria-pressed, sans capture ni is-pressed ; ↺ ↻ -> ◀ ▶ puis retour', () => {
    el('fps-enter-button').dispatch('click', {});
    assert.equal(turnLeft().getAttribute('data-i18n'), 'touch.turnLeft');
    const { button } = tapStrafe();
    assert.equal(strafePressed(), 'true');
    assert.equal(button.classList.has('is-pressed'), false);
    assert.equal(turnLeft().getAttribute('data-i18n'), 'touch.strafeLeft');
    assert.equal(turnLeft().getAttribute('data-i18n-aria-label'), 'touch.strafeLeftLabel');
    assert.equal(turnRight().getAttribute('data-i18n'), 'touch.strafeRight');
    assert.equal(turnRight().getAttribute('data-i18n-aria-label'), 'touch.strafeRightLabel');
    assert.equal(turnLeft().textContent, '◀');
    assert.equal(turnRight().textContent, '▶');
    assert.ok(el('touch-pad-move').classList.has('is-strafe'));
    tapStrafe();
    assert.equal(strafePressed(), 'false');
    assert.equal(turnLeft().getAttribute('data-i18n'), 'touch.turnLeft');
    assert.equal(turnLeft().getAttribute('data-i18n-aria-label'), 'touch.turnLeftLabel');
    assert.equal(turnLeft().textContent, '↺');
    assert.equal(turnRight().textContent, '↻');
    assert.equal(el('touch-pad-move').classList.has('is-strafe'), false);
  });

  test('clavier jamais converti : flèche gauche ne bascule rien ; bascule tactile sans effet sur les touches', () => {
    tapStrafe();
    assert.equal(strafePressed(), 'true');
    for (const code of ['ArrowLeft', 'ArrowRight']) {
      key('keydown', code);
      key('keyup', code);
    }
    assert.equal(strafePressed(), 'true');
    tapStrafe();
  });

  test('data-action forgés run / strafeLeft / strafeRight ignorés', () => {
    for (const action of ['run', 'strafeLeft', 'strafeRight']) {
      const { button, ev } = tap(action);
      assert.equal(ev.defaultPrevented, false, action);
      assert.equal(button.captured, false, action);
      assert.equal(button.classList.has('is-pressed'), false, action);
    }
    assert.equal(strafePressed(), 'false');
  });

  test('pause : tap ignoré', () => {
    key('keydown', 'KeyP');
    assert.equal(paused(), true);
    tapStrafe();
    assert.equal(strafePressed(), 'false');
    key('keydown', 'KeyP');
    assert.equal(paused(), false);
  });

  test('bascule conservée en pause ; remise à faux à la réentrée en FPS', () => {
    tapStrafe();
    key('keydown', 'KeyP');
    assert.equal(strafePressed(), 'true', 'conservée en pause');
    key('keydown', 'KeyP');
    key('keydown', 'Escape');
    el('fps-enter-button').dispatch('click', {});
    assert.equal(strafePressed(), 'false');
    assert.equal(turnLeft().getAttribute('data-i18n'), 'touch.turnLeft');
    assert.equal(el('touch-pad-move').classList.has('is-strafe'), false);
  });

  test('fin de manche : tap ignoré ; « Rejouer » conserve la bascule', () => {
    tapStrafe();
    assert.equal(strafePressed(), 'true');
    runFrames(40000);
    assert.equal(endShown(), true, 'écran de fin atteint');
    tapStrafe();
    assert.equal(strafePressed(), 'true', 'tap ignoré en fin de manche');
    el('replay-button').dispatch('click', {});
    assert.equal(endShown(), false, 'nouvelle manche');
    assert.equal(strafePressed(), 'true', 'conservée après Rejouer');
    assert.equal(turnLeft().getAttribute('data-i18n'), 'touch.strafeLeft');
  });

  test('aucune écriture HTML dynamique', () => {
    assert.deepEqual(htmlWrites, []);
  });
});

test('index.html : bascule toggleStrafe présente, plus de run / strafeLeft / strafeRight, ids de rotation', async () => {
  const { readFileSync } = await import('node:fs');
  const html = readFileSync(new URL('../../src/index.html', import.meta.url), 'utf8');
  const actions = [...html.matchAll(/data-action="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(actions.includes('toggleStrafe'));
  for (const gone of ['run', 'strafeLeft', 'strafeRight']) assert.ok(!actions.includes(gone), gone);
  for (const id of ['toggle-strafe-button', 'touch-turn-left', 'touch-turn-right']) {
    assert.ok(html.includes(`id="${id}"`), id);
  }
});
