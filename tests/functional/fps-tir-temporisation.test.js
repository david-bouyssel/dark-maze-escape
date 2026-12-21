// Tests fonctionnels de la barre #fire-cooldown (T6, docs/design/tir-temporisation.md §4 et §6),
// sous un DOM factice : visible après un tir en FPS Chasse, masquée une fois le délai écoulé,
// en Fuite, en vue de dessus, sur l'écran de fin et en replay ; figée en pause ; un appui
// pendant le délai est ignoré (jamais mis en file) ; rafale à la cadence de la difficulté
// (0,3 / 0,7 / 1,3 s) ; aucune écriture HTML.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';

const ELEMENT_IDS = [ 'victory-hint',
  'maze-form', 'maze-width', 'maze-height', 'maze-seed', 'maze-difficulty', 'new-maze-button', 'maze-info',
  'maze-error', 'maze-canvas', 'fps-enter-button', 'fps-exit-button', 'sound-toggle-button', 'toggle-run-button',
  'fps-goal', 'end-screen', 'end-title', 'end-message', 'end-stat-time', 'end-stat-explored', 'end-stat-distance',
  'replay-button', 'end-new-maze-button', 'touch-pad-move', 'touch-pad-actions',
  'pause-screen', 'pause-message', 'resume-button', 'round-status', 'sound-captions',
  'share-panel', 'share-link', 'share-copy-button', 'share-status',
  'title-screen', 'title-canvas', 'title-new-game-button', 'game-screen', 'scores-screen', 'rules-screen', 'rules-title', 'rules-back-button', 'title-rules-button', 'end-score', 'end-score-total', 'end-score-size', 'end-score-difficulty', 'end-score-time', 'end-score-rank', 'end-top', 'end-top-title', 'end-top-body', 'title-scores-button', 'scores-back-button', 'scores-body-nightmare', 'scores-body-normal', 'scores-body-easy',
  'setup-back-button',
  'end-replay-button', 'replay-controls', 'replay-play-button', 'replay-speed-button', 'replay-restart-button', 'replay-close-button', 'replay-time', 'replay-progress', 'replay-title',
  'version-screen', 'version-escape-button', 'version-shooter-button', 'title-version-button', 'title-tagline',
  'game-subtitle', 'field-monsters', 'maze-monsters', 'touch-fire-button',
  'kill-counter', 'fire-cooldown', 'end-stat-kills', 'replay-legend', 'rules-shooter', 'rules-escape',
];
const HIDDEN_AT_LOAD = new Set([ 'victory-hint', 'sound-captions', 'end-replay-button', 'replay-controls',
  'fps-exit-button', 'sound-toggle-button', 'fps-goal', 'end-screen',
  'touch-pad-move', 'touch-pad-actions', 'pause-screen',
  'field-monsters', 'touch-fire-button', 'kill-counter', 'fire-cooldown', 'end-stat-kills',
  'rules-shooter',
]);
const htmlWrites = [];

function fakeContext() {
  const gradient = { addColorStop() {} };
  return new Proxy({}, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') return () => gradient;
      if (prop === 'createImageData') return (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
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
    dispatch(type, event) { for (const fn of [...(listeners.get(type) ?? [])]) fn(event); },
  };
}
function makeClassList() {
  const set = new Set();
  return { add: (c) => set.add(c), remove: (c) => set.delete(c), has: (c) => set.has(c) };
}
function makeElement(id) {
  const attrs = new Map();
  const element = {
    ...makeHost(), id, hidden: HIDDEN_AT_LOAD.has(id), textContent: '', value: '', style: {},
    replaceChildren(...nodes) { this.children = nodes; },
    width: 300, height: 150, clientWidth: 0, clientHeight: 0,
    parentElement: { clientWidth: 640, clientHeight: 480 },
    classList: makeClassList(),
    setAttribute(n, v) { attrs.set(n, String(v)); },
    getAttribute(n) { return attrs.has(n) ? attrs.get(n) : null; },
    focus() { fakeDocument.activeElement = element; }, blur() {},
    getContext() { return fakeContext(); },
    insertAdjacentHTML() { htmlWrites.push(`${id}.insertAdjacentHTML`); },
  };
  for (const prop of ['innerHTML', 'outerHTML']) {
    Object.defineProperty(element, prop, { get() { return ''; }, set() { htmlWrites.push(`${id}.${prop}`); } });
  }
  return element;
}

class FakeElement {}
const elements = new Map(ELEMENT_IDS.map((id) => [id, makeElement(id)]));
const canvas = elements.get('maze-canvas');
const fakeWindow = makeHost();
const fakeDocument = {
  ...makeHost(),
  title: '', hidden: false, activeElement: null, pointerLockElement: null,
  getElementById: (id) => elements.get(id) ?? null,
  createElement: (tag) => (tag === 'canvas' ? makeElement('offscreen') : { tagName: tag, textContent: '', className: '' }),
  querySelectorAll: () => [],
  body: { classList: makeClassList() },
};
Object.defineProperty(fakeDocument, 'cookie', { get() { return ''; }, set() {} });

function installLockApi() {
  canvas.requestPointerLock = () => {
    fakeDocument.pointerLockElement = canvas;
    fakeDocument.dispatch('pointerlockchange', {});
  };
  fakeDocument.exitPointerLock = () => {
    fakeDocument.pointerLockElement = null;
    fakeDocument.dispatch('pointerlockchange', {});
  };
}

const frames = new Map();
let nextFrameId = 1;
const saved = {};
const GLOBALS = ['window', 'document', 'requestAnimationFrame', 'cancelAnimationFrame', 'Element',
  'fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'localStorage', 'sessionStorage', 'indexedDB'];

function key(type, code, extra = {}) {
  const event = {
    code, key: code, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, repeat: false,
    ...extra, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; },
  };
  fakeWindow.dispatch(type, event);
  return event;
}
const fireDown = () => key('keydown', 'ControlLeft', { ctrlKey: true });
const fireUp = () => key('keyup', 'ControlLeft');
const isAnnounceFrame = (cb) => String(cb).includes('roundStatus');
const loopFrameCount = () => [...frames.values()].filter((cb) => !isAnnounceFrame(cb)).length;
let clock = 1000;
/** Une image de la boucle de jeu, `dt` secondes après la précédente. */
function step(dt) {
  clock += dt * 1000;
  const entries = [...frames];
  const found = entries.find(([, fn]) => !isAnnounceFrame(fn)) ?? entries[0];
  assert.ok(found, 'une image est en attente');
  frames.delete(found[0]);
  found[1](clock);
}

const bar = () => elements.get('fire-cooldown');
const endScreen = () => elements.get('end-screen');
const pauseScreen = () => elements.get('pause-screen');
/** Barre « juste pleine » : un tir vient d'avoir lieu dans l'image (fraction 1). */
const justFired = () => !bar().hidden && bar().style.transform === 'scaleX(1)';
const DT = 1 / 16; // exact en binaire : cadences sans bruit d'arrondi

function chooseVersion(button) {
  elements.get('title-version-button').dispatch('click', {});
  elements.get(button).dispatch('click', {});
}
function startFps(difficulty) {
  elements.get('maze-difficulty').value = difficulty;
  elements.get('maze-monsters').value = '3';
  elements.get('maze-monsters').dispatch('change', {});
  elements.get('fps-enter-button').dispatch('click', {});
  assert.equal(elements.get('maze-error').textContent, '');
  assert.equal(loopFrameCount(), 1, 'boucle FPS lancée');
  step(0); // première image : dt = 0
}
function leaveFps() {
  key('keydown', 'Escape');
  key('keyup', 'Escape');
}
/** Maintient le tir `count` images de DT ; renvoie les indices d'image où un tir part. */
function burst(count) {
  const shots = [];
  fireDown();
  for (let i = 0; i < count; i++) {
    step(DT);
    if (justFired()) shots.push(i);
    if (!endScreen().hidden) break;
  }
  fireUp();
  return shots;
}

describe('barre #fire-cooldown (DOM factice)', () => {
  before(async () => {
    for (const n of GLOBALS) saved[n] = Object.getOwnPropertyDescriptor(globalThis, n);
    globalThis.window = fakeWindow;
    globalThis.document = fakeDocument;
    globalThis.Element = FakeElement;
    globalThis.requestAnimationFrame = (cb) => { const id = nextFrameId++; frames.set(id, cb); return id; };
    globalThis.cancelAnimationFrame = (id) => { frames.delete(id); };
    for (const n of ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource']) {
      Object.defineProperty(globalThis, n, { configurable: true, writable: true, value() { throw new Error('réseau interdit'); } });
    }
    for (const n of ['localStorage', 'sessionStorage', 'indexedDB']) {
      Object.defineProperty(globalThis, n, { configurable: true, get() { throw new Error('stockage interdit'); } });
    }
    installLockApi();
    elements.get('maze-width').value = '8';
    elements.get('maze-height').value = '8';
    await import('../../src/main.js');
  });

  after(() => {
    for (const n of GLOBALS) {
      if (saved[n]) Object.defineProperty(globalThis, n, saved[n]); else delete globalThis[n];
    }
  });

  test('au chargement : barre masquée', () => {
    assert.equal(bar().hidden, true);
  });

  describe('Chasse', () => {
    before(() => { chooseVersion('version-shooter-button'); });

    test('vue de dessus : barre masquée', () => {
      assert.equal(bar().hidden, true);
    });

    test('Cauchemar : masquée avant le tir, visible et pleine juste après, se vide, masquée une fois écoulée', () => {
      startFps('nightmare');
      assert.equal(bar().hidden, true, 'avant le tir');
      fireDown();
      step(DT);
      fireUp();
      assert.equal(bar().hidden, false, 'après le tir');
      assert.equal(bar().style.transform, 'scaleX(1)');
      let previous = 1;
      for (let i = 0; i < 10; i++) {
        step(DT);
        const f = Number(/^scaleX\((.+)\)$/.exec(bar().style.transform)?.[1]);
        assert.ok(f > 0 && f < previous, `la barre se vide (${f} < ${previous})`);
        previous = f;
      }
      // 10 images après le tir = 0,625 s sur 1,3 s : un peu plus de la moitié restante.
      assert.ok(Math.abs(previous - (1 - 10 * DT / 1.3)) < 1e-9, `fraction ${previous}`);
      for (let i = 0; i < 11; i++) step(DT);
      assert.equal(bar().hidden, true, 'écoulé (1,3125 s)');
    });

    test('appui pendant le délai : ignoré, jamais mis en file d\'attente', () => {
      fireDown();
      step(DT);
      fireUp();
      assert.equal(justFired(), true);
      fireDown(); // appui bref entre deux images, pendant le délai
      fireUp();
      for (let i = 0; i < 25; i++) {
        step(DT);
        if (i > 0) assert.equal(justFired(), false, `aucun tir à l'image ${i}`);
      }
      assert.equal(bar().hidden, true, 'rien n\'a été tiré après la fin du délai');
    });

    for (const [difficulty, frames, expected] of [
      ['easy', 40, [0, 5, 10, 15, 20, 25, 30, 35]], // 0,3 s -> 5 images (0,3125 s)
      ['normal', 40, [0, 12, 24, 36]], // 0,7 s -> 12 images (0,75 s)
      ['nightmare', 45, [0, 21, 42]], // 1,3 s -> 21 images (1,3125 s)
    ]) {
      test(`rafale (tir maintenu) en ${difficulty} : cadence du plan`, () => {
        leaveFps();
        startFps(difficulty);
        assert.deepEqual(burst(frames), expected);
      });
    }

    test('pause : barre toujours visible, valeur figée ; reprise sans perte de délai', () => {
      leaveFps();
      startFps('nightmare');
      fireDown();
      step(DT);
      fireUp();
      for (let i = 0; i < 4; i++) step(DT);
      const before = bar().style.transform;
      assert.equal(bar().hidden, false);
      key('keydown', 'KeyP');
      key('keyup', 'KeyP');
      assert.equal(pauseScreen().hidden, false, 'pause');
      assert.equal(loopFrameCount(), 0, 'boucle arrêtée');
      assert.equal(bar().hidden, false, 'barre visible sous la pause');
      assert.equal(bar().style.transform, before, 'valeur figée');
      key('keydown', 'KeyP');
      key('keyup', 'KeyP');
      assert.equal(pauseScreen().hidden, true);
      step(5); // premier dt après reprise : 0, quelle que soit la durée de la pause
      assert.equal(bar().hidden, false);
      assert.equal(bar().style.transform, before, 'la pause ne vide pas la barre');
    });

    test('vue de dessus (sortie du FPS) : barre masquée même mi-délai', () => {
      assert.equal(bar().hidden, false);
      leaveFps();
      assert.equal(bar().hidden, true);
    });

    test('écran de fin puis replay : barre masquée', () => {
      startFps('nightmare');
      fireDown();
      step(DT); // un tir : la barre est visible puis la défaite survient
      fireUp();
      let guard = 0;
      while (endScreen().hidden && loopFrameCount() > 0 && guard++ < 20000) step(0.05);
      assert.equal(endScreen().hidden, false, 'défaite atteinte');
      assert.equal(bar().hidden, true, 'écran de fin');
      const replayButton = elements.get('end-replay-button');
      assert.equal(replayButton.hidden, false, 'replay proposé');
      replayButton.dispatch('click', {});
      assert.equal(elements.get('replay-controls').hidden, false, 'replay ouvert');
      assert.equal(bar().hidden, true, 'replay');
    });
  });

  describe('Fuite', () => {
    test('tir sans effet : barre jamais visible', () => {
      elements.get('replay-close-button').dispatch('click', {});
      leaveFps();
      elements.get('setup-back-button').dispatch('click', {});
      chooseVersion('version-escape-button');
      assert.equal(elements.get('field-monsters').hidden, true, 'Fuite');
      startFps('easy');
      fireDown();
      for (let i = 0; i < 10; i++) {
        step(DT);
        assert.equal(bar().hidden, true, `image ${i}`);
      }
      fireUp();
    });
  });

  test('aucune écriture HTML', () => {
    assert.deepEqual(htmlWrites, []);
  });
});
