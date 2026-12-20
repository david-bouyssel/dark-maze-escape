// Tests de sécurité du câblage de la version Chasse dans src/main.js (version-tir,
// testeur-securite), sous un DOM factice : Espace n'est bloquée qu'en FPS Chasse, partie en
// cours, sans Ctrl/Meta/Alt ; keyup Espace bloqué seulement en partie (exception documentée) ;
// mousedown/mouseup sur document jamais bloqués et robustes aux événements forgés ; bouton
// tactile « fire » pris seulement en Chasse ; fin de partie : seule la répétition d'Espace
// est bloquée ; aucun cookie écrit (score de la Chasse non stocké), aucun réseau, stockage
// navigateur ni écriture HTML.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';

const ELEMENT_IDS = [ 'victory-hint',
  'maze-form', 'maze-width', 'maze-height', 'maze-seed', 'maze-difficulty', 'new-maze-button', 'maze-info',
  'maze-error', 'maze-canvas', 'fps-enter-button', 'fps-exit-button', 'sound-toggle-button', 'toggle-run-button', 'fps-help',
  'fps-goal', 'end-screen', 'end-title', 'end-message', 'end-stat-time', 'end-stat-explored', 'end-stat-distance',
  'replay-button', 'end-new-maze-button', 'touch-pad-move', 'touch-pad-actions', 'fps-help-touch',
  'pause-screen', 'pause-message', 'resume-button', 'round-status', 'sound-captions',
  'share-panel', 'share-link', 'share-copy-button', 'share-status',
  'title-screen', 'title-canvas', 'title-new-game-button', 'game-screen', 'scores-screen', 'rules-screen', 'rules-title', 'rules-back-button', 'title-rules-button', 'end-score', 'end-score-total', 'end-score-size', 'end-score-difficulty', 'end-score-time', 'end-score-rank', 'end-top', 'end-top-title', 'end-top-body', 'title-scores-button', 'scores-back-button', 'scores-body-nightmare', 'scores-body-normal', 'scores-body-easy',
  'setup-back-button',
  'end-replay-button', 'replay-controls', 'replay-play-button', 'replay-speed-button', 'replay-restart-button', 'replay-close-button', 'replay-time', 'replay-progress',
  // version-tir
  'version-screen', 'version-escape-button', 'version-shooter-button', 'title-version-button', 'title-tagline',
  'game-subtitle', 'field-monsters', 'maze-monsters', 'fps-help-fire', 'fps-help-touch-fire', 'touch-fire-button',
  'kill-counter', 'end-stat-kills', 'replay-legend', 'rules-shooter', 'rules-score',
];
const HIDDEN_AT_LOAD = new Set([ 'victory-hint', 'sound-captions', 'end-replay-button', 'replay-controls',
  'fps-exit-button', 'sound-toggle-button', 'fps-help', 'fps-goal', 'end-screen',
  'touch-pad-move', 'touch-pad-actions', 'fps-help-touch', 'pause-screen',
  'field-monsters', 'fps-help-fire', 'fps-help-touch-fire', 'touch-fire-button', 'kill-counter', 'end-stat-kills',
  'rules-shooter',
]);
const htmlWrites = [];
const forbiddenCalls = [];
const cookieWrites = [];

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
function makeTouchButton(action) {
  const b = new FakeElement();
  b.dataset = { action };
  b.classList = makeClassList();
  b.captureCalls = 0;
  b.setPointerCapture = () => { b.captureCalls++; };
  b.closest = (sel) => (sel === '[data-action]' ? b : null);
  return b;
}
function pointerEvent(target, pointerId) {
  return { target, pointerId, prevented: 0, preventDefault() { this.prevented++; } };
}

const elements = new Map(ELEMENT_IDS.map((id) => [id, makeElement(id)]));
elements.get('maze-difficulty').value = 'nightmare';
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
Object.defineProperty(fakeDocument, 'cookie', {
  get() { return ''; },
  set(value) { cookieWrites.push(String(value)); },
});

const lock = { requests: 0 };
function installLockApi() {
  canvas.requestPointerLock = () => {
    lock.requests++;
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
/** Événement souris dont preventDefault fait échouer le test (jamais attendu). */
function mouseButton(type, fields) {
  const event = { ...fields, preventDefault() { assert.fail(`${type} : preventDefault inattendu`); } };
  fakeDocument.dispatch(type, event);
}
function isAnnounceFrame(cb) { return String(cb).includes('roundStatus'); }
function loopFrameCount() { return [...frames.values()].filter((cb) => !isAnnounceFrame(cb)).length; }
function runFrame(t) {
  const entries = [...frames];
  const found = entries.find(([, fn]) => !isAnnounceFrame(fn)) ?? entries[0];
  if (found === undefined) return false;
  frames.delete(found[0]);
  found[1](t);
  return true;
}
const enterButton = () => elements.get('fps-enter-button');
const pad = () => elements.get('touch-pad-actions');
const endScreen = () => elements.get('end-screen');
const pauseScreen = () => elements.get('pause-screen');
const MODIFIERS = [{ ctrlKey: true }, { metaKey: true }, { altKey: true }];
const HOSTILE_MOUSE = [{}, { button: undefined }, { button: '0' }, { button: 2 }, { button: 1 }, { button: NaN },
  { button: { valueOf: () => 0 } }, { button: -1 }, { button: 0, pointerType: 'touch' }];

describe('sécurité du câblage de la Chasse dans main.js (DOM factice)', () => {
  before(async () => {
    for (const n of GLOBALS) saved[n] = Object.getOwnPropertyDescriptor(globalThis, n);
    globalThis.window = fakeWindow;
    globalThis.document = fakeDocument;
    globalThis.Element = FakeElement;
    globalThis.requestAnimationFrame = (cb) => { const id = nextFrameId++; frames.set(id, cb); return id; };
    globalThis.cancelAnimationFrame = (id) => { frames.delete(id); };
    for (const n of ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource']) {
      Object.defineProperty(globalThis, n, {
        configurable: true, writable: true,
        value() { forbiddenCalls.push(n); throw new Error('réseau interdit'); },
      });
    }
    for (const n of ['localStorage', 'sessionStorage', 'indexedDB']) {
      Object.defineProperty(globalThis, n, {
        configurable: true,
        get() { forbiddenCalls.push(n); throw new Error('stockage interdit'); },
      });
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

  test('écouteurs globaux : aucun ajout sur window ; sur document, seuls mousedown/mouseup s\'ajoutent', () => {
    assert.deepEqual([...fakeWindow.listeners.keys()].sort(), ['blur', 'keydown', 'keyup', 'pointerdown', 'resize']);
    assert.deepEqual([...fakeDocument.listeners.keys()].sort(),
      ['mousedown', 'mousemove', 'mouseup', 'pointerlockchange', 'pointerlockerror', 'visibilitychange']);
  });

  test('écran de version : la Chasse se choisit par son bouton ; clics répétés sans effet de bord', () => {
    assert.equal(elements.get('version-screen').hidden, false);
    elements.get('version-shooter-button').dispatch('click', {});
    assert.equal(elements.get('version-screen').hidden, true);
    // Hors écran de version, les boutons de version n'ont plus d'effet.
    elements.get('version-escape-button').dispatch('click', {});
    assert.equal(elements.get('field-monsters').hidden, false, 'toujours en Chasse');
    elements.get('maze-monsters').value = '5';
    elements.get('maze-monsters').dispatch('change', {});
  });

  test('Chasse, vue de dessus : Ctrl, Espace, mousedown/mouseup jamais bloqués, sans exception', () => {
    assert.equal(key('keydown', 'Space').defaultPrevented, false);
    assert.equal(key('keyup', 'Space').defaultPrevented, false);
    assert.equal(key('keydown', 'ControlLeft').defaultPrevented, false);
    assert.equal(key('keyup', 'ControlLeft').defaultPrevented, false);
    for (const fields of HOSTILE_MOUSE) {
      assert.doesNotThrow(() => mouseButton('mousedown', fields));
      assert.doesNotThrow(() => mouseButton('mouseup', fields));
    }
    assert.equal(loopFrameCount(), 0, 'aucune boucle hors FPS');
  });

  describe('en FPS Chasse, partie en cours', () => {
    before(() => {
      enterButton().dispatch('click', {});
      assert.equal(elements.get('maze-error').textContent, '', 'manche Chasse créée');
      assert.equal(loopFrameCount(), 1);
    });

    test('Ctrl : preventDefault sur keydown (tir), Meta ignorée ; Espace neutralisée', () => {
      assert.equal(key('keydown', 'ControlLeft', { ctrlKey: true }).defaultPrevented, true);
      key('keyup', 'ControlLeft');
      assert.equal(key('keydown', 'ControlLeft', { metaKey: true }).defaultPrevented, false);
      assert.equal(key('keydown', 'Space').defaultPrevented, true);
      key('keyup', 'Space');
    });

    test('keyup : seuls Espace et Alt sont bloqués (exceptions documentées), aucune autre touche', () => {
      assert.equal(key('keyup', 'Space').defaultPrevented, true);
      for (const code of ['ArrowUp', 'ControlLeft', 'Enter', 'Tab', 'Escape', 'F5', 'KeyM', '__proto__', undefined, 42]) {
        assert.equal(key('keyup', code).defaultPrevented, false, String(code));
      }
    });

    test('mousedown/mouseup forgés (sans verrou puis avec) : jamais de preventDefault ni d\'exception', () => {
      for (const fields of HOSTILE_MOUSE) {
        assert.doesNotThrow(() => mouseButton('mousedown', fields));
        assert.doesNotThrow(() => mouseButton('mouseup', fields));
      }
      canvas.dispatch('click', { pointerType: 'mouse', button: 0 });
      assert.equal(fakeDocument.pointerLockElement, canvas, 'souris capturée');
      for (const fields of [{ button: 0 }, ...HOSTILE_MOUSE]) {
        assert.doesNotThrow(() => mouseButton('mousedown', fields));
      }
      for (let i = 0; i < 30; i++) {
        assert.doesNotThrow(() => runFrame(1000 + i * 16));
        assert.equal(loopFrameCount(), 1, 'une seule image en attente');
      }
      mouseButton('mouseup', { button: 0 });
    });

    test('bouton tactile « fire » : pris en Chasse ; data-action forgé toujours ignoré', () => {
      const b = makeTouchButton('fire');
      const ev = pointerEvent(b, 11);
      pad().dispatch('pointerdown', ev);
      assert.equal(ev.prevented, 1);
      assert.equal(b.captureCalls, 1);
      assert.doesNotThrow(() => runFrame(2000));
      pad().dispatch('pointerup', pointerEvent(b, 11));
      assert.equal(b.classList.has('is-pressed'), false);
      for (const action of ['FIRE', 'fire ', 'shoot', '__proto__', '<img onerror=x>']) {
        const forged = makeTouchButton(action);
        const e = pointerEvent(forged, 12);
        pad().dispatch('pointerdown', e);
        assert.equal(e.prevented, 0, action);
        assert.equal(forged.captureCalls, 0, action);
      }
    });

    test('rafale de tirs (Ctrl tenu, horodatages hostiles) : aucune exception, une seule image', () => {
      key('keydown', 'ControlLeft', { ctrlKey: true });
      for (let i = 0; i < 20; i++) key('keydown', 'ControlLeft', { ctrlKey: true, repeat: true });
      for (const t of [2100, NaN, -1e9, 1e12, Infinity, undefined, 2200, 2300]) {
        assert.doesNotThrow(() => runFrame(t), String(t));
        assert.equal(loopFrameCount() <= 1, true);
        if (!endScreen().hidden) break;
      }
      key('keyup', 'ControlLeft');
    });

    test('pause (P) : Espace et son relâchement gardent leur comportement par défaut', () => {
      if (!endScreen().hidden) return; // manche déjà finie : couvert plus bas
      key('keydown', 'KeyP');
      key('keyup', 'KeyP');
      assert.equal(pauseScreen().hidden, false);
      assert.equal(fakeDocument.pointerLockElement, null, 'verrou libéré en pause');
      assert.equal(key('keydown', 'Space').defaultPrevented, false);
      assert.equal(key('keyup', 'Space').defaultPrevented, false);
      for (const fields of HOSTILE_MOUSE) assert.doesNotThrow(() => mouseButton('mousedown', fields));
      key('keydown', 'KeyP');
      key('keyup', 'KeyP');
      assert.equal(pauseScreen().hidden, true);
    });

    test('fin de partie (défaite) : seule la répétition d\'Espace est bloquée, aucun cookie écrit', () => {
      let t = 5000;
      for (let i = 0; i < 20000 && endScreen().hidden; i++) {
        if (loopFrameCount() === 0) break;
        runFrame(t);
        t += 50;
      }
      assert.equal(endScreen().hidden, false, 'défaite atteinte');
      assert.equal(key('keydown', 'Space', { repeat: true }).defaultPrevented, true, 'répétition bloquée');
      assert.equal(key('keydown', 'Space').defaultPrevented, false, 'nouvel appui : bouton focalisé natif');
      assert.equal(key('keyup', 'Space').defaultPrevented, false, 'keyup natif en fin de partie');
      for (const fields of HOSTILE_MOUSE) assert.doesNotThrow(() => mouseButton('mousedown', fields));
      assert.equal(elements.get('end-score').hidden !== false, true, 'aucun score affiché en Chasse');
      assert.deepEqual(cookieWrites, [], 'Chasse : aucun cookie écrit');
    });

    test('Échap : sortie de FPS, plus aucun blocage d\'Espace', () => {
      key('keydown', 'Escape');
      key('keyup', 'Escape');
      assert.equal(elements.get('maze-form').hidden, false);
      assert.equal(key('keydown', 'Space').defaultPrevented, false);
      assert.equal(key('keyup', 'Space').defaultPrevented, false);
    });
  });

  test('aucune écriture HTML, aucun appel réseau ni stockage, aucun cookie écrit', () => {
    assert.deepEqual(htmlWrites, []);
    assert.deepEqual(forbiddenCalls, []);
    assert.deepEqual(cookieWrites, []);
  });
});
