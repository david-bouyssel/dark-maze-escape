// T2 (plan docs/design/tactile-pause-sans-touche.md) : message de l'écran de pause sans « touche P »
// en mode tactile, sur le câblage réel de src/main.js avec un DOM factice. Couvre pause manuelle
// (bouton tactile et touche P), pause automatique (blur, page cachée), changement de langue en
// pause, changement de la requête média en pause, ordinateur inchangé, et les 9 langues.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fr } from '../../src/i18n/fr.js';
import { en } from '../../src/i18n/en.js';
import { es } from '../../src/i18n/es.js';
import { it } from '../../src/i18n/it.js';
import { de } from '../../src/i18n/de.js';
import { pt } from '../../src/i18n/pt.js';
import { zh } from '../../src/i18n/zh.js';
import { ja } from '../../src/i18n/ja.js';
import { ko } from '../../src/i18n/ko.js';

const TOUCH_QUERY = '(pointer: coarse), (max-width: 600px)';
const css = readFileSync(new URL('../../src/styles.css', import.meta.url), 'utf8');

const ELEMENT_IDS = [ 'lang-flags', 'victory-hint',
  'maze-form', 'maze-width', 'maze-height', 'maze-seed', 'maze-difficulty', 'new-maze-button', 'maze-info',
  'maze-error', 'maze-canvas', 'fps-enter-button', 'fps-exit-button', 'sound-toggle-button', 'always-run-button',
  'fps-goal', 'end-screen', 'end-title', 'end-message', 'end-stat-time', 'end-stat-explored', 'end-stat-distance', 'replay-button', 'end-new-maze-button',
  'touch-pad-move', 'touch-pad-actions',
  'pause-screen', 'pause-message', 'resume-button', 'round-status', 'sound-captions',
  'share-panel', 'share-link', 'share-copy-button', 'share-status',
  'title-screen', 'title-canvas', 'title-new-game-button', 'game-screen', 'scores-screen', 'rules-screen', 'rules-title', 'rules-back-button', 'title-rules-button', 'end-score', 'end-score-total', 'end-score-size', 'end-score-difficulty', 'end-score-time', 'end-score-rank', 'end-top', 'end-top-title', 'end-top-body', 'title-scores-button', 'scores-back-button', 'scores-body-nightmare', 'scores-body-normal', 'scores-body-easy',
  'setup-back-button',
  'end-replay-button', 'replay-controls', 'replay-play-button', 'replay-speed-button', 'replay-restart-button', 'replay-close-button', 'replay-time', 'replay-progress',
];
const HIDDEN_AT_LOAD = new Set([ 'victory-hint', 'sound-captions', 'end-replay-button', 'replay-controls',
  'fps-exit-button', 'sound-toggle-button', 'always-run-button', 'fps-goal', 'end-screen',
  'touch-pad-move', 'touch-pad-actions', 'pause-screen',
]);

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
  body: { classList: makeClassList() },
  exitPointerLock() {},
};
class FakeElement {}

function makeNode(id) {
  const attrs = new Map();
  const node = {
    ...makeHost(), id, hidden: HIDDEN_AT_LOAD.has(id), value: '', style: {},
    width: 300, height: 150, clientWidth: 0, clientHeight: 0,
    parentElement: { clientWidth: 320, clientHeight: 240 },
    classList: makeClassList(),
    textContent: '',
    replaceChildren(...nodes) { this.children = nodes; },
    appendChild(child) { (this.children ??= []).push(child); return child; },
    setAttribute(n, v) { attrs.set(n, String(v)); },
    getAttribute(n) { return attrs.has(n) ? attrs.get(n) : null; },
    focus() { fakeDocument.activeElement = node; }, blur() {},
    getContext() { return fake2d(); },
    insertAdjacentHTML() {},
  };
  for (const prop of ['innerHTML', 'outerHTML']) {
    Object.defineProperty(node, prop, { get() { return ''; }, set() {} });
  }
  return node;
}
const elements = new Map(ELEMENT_IDS.map((id) => [id, makeNode(id)]));
elements.get('maze-difficulty').value = 'normal';
const soundButton = elements.get('sound-toggle-button');
soundButton.setAttribute('data-i18n', 'sound.mute');
soundButton.textContent = fr['sound.mute'];
soundButton.setAttribute('aria-pressed', 'false');
const flagNodes = () => elements.get('lang-flags').children ?? [];

fakeDocument.getElementById = (id) => elements.get(id) ?? null;
fakeDocument.createElement = (tag) => { const n = makeNode(''); n.tagName = tag; return n; };
fakeDocument.createElementNS = (ns, tag) => { const n = makeNode(''); n.tagName = tag; return n; };
fakeDocument.querySelectorAll = (selector) => {
  if (selector !== '[data-i18n]') return [];
  return [...elements.values()].filter((e) => e.getAttribute('data-i18n') !== null);
};

const el = (id) => elements.get(id);
const pauseScreen = () => el('pause-screen');
const pauseText = () => el('pause-message').textContent;

// Bouton tactile « Pause » : cible réelle reconnue par closest('[data-action]') de main.js.
const pauseTouchButton = { dataset: { action: 'pause' }, setPointerCapture() {} };
const pauseTouchTarget = Object.assign(Object.create(FakeElement.prototype), {
  closest: () => pauseTouchButton,
});
const tapPauseTouch = () => el('touch-pad-actions').dispatch('pointerdown', {
  pointerId: 1, pointerType: 'touch', target: pauseTouchTarget, preventDefault() {},
});

// Requête média : seule TOUCH_QUERY est pilotée, les autres sont faux.
const touchQuery = {
  matches: true,
  changeListeners: [],
  addEventListener(type, fn) { if (type === 'change') this.changeListeners.push(fn); },
  fire() { for (const fn of this.changeListeners) fn({ matches: this.matches }); },
};
const matchMediaImpl = (query) => {
  if (query === TOUCH_QUERY) return touchQuery;
  return { matches: false, addEventListener() {} };
};

const fakeWindow = makeHost();
fakeWindow.matchMedia = matchMediaImpl;
fakeWindow.AudioContext = class {
  constructor() {
    const param = () => new Proxy({}, { get: () => () => {}, set: () => true });
    return {
      currentTime: 0, destination: {}, resume() { return Promise.resolve(); }, suspend() { return Promise.resolve(); },
      createOscillator() { return { type: null, frequency: param(), onended: null, connect() {}, disconnect() {}, start() {}, stop() {} }; },
      createGain() { return { gain: param(), connect() {}, disconnect() {} }; },
      createBiquadFilter() { return { type: null, Q: param(), frequency: param(), connect() {}, disconnect() {} }; },
    };
  }
};
fakeWindow.webkitAudioContext = fakeWindow.AudioContext;

const frames = new Map();
let nextFrame = 1;
function keyEvent(type, code) {
  const ev = {
    code, key: code, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, repeat: false,
    defaultPrevented: false, preventDefault() { this.defaultPrevented = true; },
  };
  fakeWindow.dispatch(type, ev);
  return ev;
}
const pressP = () => { keyEvent('keydown', 'KeyP'); keyEvent('keyup', 'KeyP'); };

const GLOBALS = ['window', 'document', 'navigator', 'requestAnimationFrame', 'cancelAnimationFrame', 'Element',
  'fetch', 'XMLHttpRequest', 'WebSocket', 'localStorage', 'sessionStorage', 'indexedDB'];
const saved = {};
const forbidden = [];

// Lettre P isolée : entourée de non-lettres (ni « Premi », ni « Prima », ni mot).
const ISOLATED_P = /(?<![\p{L}\p{N}])P(?![\p{L}\p{N}])/u;

describe('mode tactile : message de pause sans « touche P » (T2, câblage de main.js)', () => {
  before(async () => {
    for (const n of GLOBALS) saved[n] = Object.getOwnPropertyDescriptor(globalThis, n);
    globalThis.window = fakeWindow;
    globalThis.document = fakeDocument;
    globalThis.Element = FakeElement;
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { languages: ['fr-FR'] } });
    globalThis.requestAnimationFrame = (cb) => { const id = nextFrame++; frames.set(id, cb); return id; };
    globalThis.cancelAnimationFrame = (id) => { frames.delete(id); };
    for (const n of ['fetch', 'XMLHttpRequest', 'WebSocket']) {
      Object.defineProperty(globalThis, n, {
        configurable: true, writable: true,
        value() { forbidden.push(n); throw new Error('réseau interdit'); },
      });
    }
    await import('../../src/main.js');
    el('maze-width').value = '8';
    el('maze-height').value = '8';
    el('maze-seed').value = '7';
    el('maze-form').dispatch('submit', { preventDefault() {} });
    assert.equal(el('maze-error').textContent, '');
    el('fps-enter-button').dispatch('click', {});
  });

  after(() => {
    for (const n of GLOBALS) {
      if (saved[n]) Object.defineProperty(globalThis, n, saved[n]); else delete globalThis[n];
    }
  });

  test('tactile, pause manuelle par le bouton tactile : message sans « P », reprise par le même bouton', () => {
    assert.equal(touchQuery.matches, true);
    tapPauseTouch();
    assert.equal(pauseScreen().hidden, false, 'écran de pause affiché');
    assert.equal(pauseText(), fr['pause.messageTouch']);
    assert.equal(pauseText(), 'Appuie sur « Reprendre » pour continuer.');
    assert.equal(ISOLATED_P.test(pauseText()), false, 'pas de « P » isolé');
    assert.ok(!pauseText().includes('P ou'), 'pas de mention de la touche P');
    tapPauseTouch();
    assert.equal(pauseScreen().hidden, true, 'second appui reprend');
  });

  test('tactile, pause manuelle par la touche P (même message tactile)', () => {
    pressP();
    assert.equal(pauseScreen().hidden, false);
    assert.equal(pauseText(), fr['pause.messageTouch']);
    el('resume-button').dispatch('click', {});
    assert.equal(pauseScreen().hidden, true);
  });

  test('tactile, perte de focus : message automatique sans « P »', () => {
    fakeWindow.dispatch('blur', {});
    assert.equal(pauseScreen().hidden, false);
    assert.equal(pauseText(), fr['pause.messageAutoTouch']);
    assert.equal(pauseText(), 'La partie s’est mise en pause quand la fenêtre a perdu le focus. Appuie sur « Reprendre » pour continuer.');
    assert.equal(ISOLATED_P.test(pauseText()), false);
    el('resume-button').dispatch('click', {});
    assert.equal(pauseScreen().hidden, true);
  });

  test('tactile, page cachée : message automatique sans « P »', () => {
    fakeDocument.hidden = true;
    fakeDocument.dispatch('visibilitychange', {});
    fakeDocument.hidden = false;
    assert.equal(pauseScreen().hidden, false);
    assert.equal(pauseText(), fr['pause.messageAutoTouch']);
    assert.equal(ISOLATED_P.test(pauseText()), false);
    el('resume-button').dispatch('click', {});
    assert.equal(pauseScreen().hidden, true);
  });

  test('tactile, changement de langue en pause : message tactile dans la nouvelle langue', () => {
    tapPauseTouch();
    assert.equal(pauseText(), fr['pause.messageTouch']);
    flagNodes().find((b) => b.getAttribute('data-lang') === 'en').dispatch('click', {});
    assert.equal(pauseText(), en['pause.messageTouch']);
    assert.equal(pauseText(), 'Press “Resume” to continue.');
    assert.equal(ISOLATED_P.test(pauseText()), false);
    flagNodes().find((b) => b.getAttribute('data-lang') === 'fr').dispatch('click', {});
    assert.equal(pauseText(), fr['pause.messageTouch']);
    tapPauseTouch();
    assert.equal(pauseScreen().hidden, true);
  });

  test('changement de la requête média en pause : bascule dans les deux sens', () => {
    tapPauseTouch();
    assert.equal(pauseText(), fr['pause.messageTouch']);
    touchQuery.matches = false;
    touchQuery.fire();
    assert.equal(pauseText(), fr['pause.message'], 'ordinateur : message avec la touche P');
    assert.equal(pauseText(), 'Appuie sur P ou sur « Reprendre » pour continuer.');
    touchQuery.matches = true;
    touchQuery.fire();
    assert.equal(pauseText(), fr['pause.messageTouch'], 'retour tactile : sans P');
    tapPauseTouch();
    assert.equal(pauseScreen().hidden, true);
  });

  test('ordinateur : messages actuels inchangés, manuel et automatique', () => {
    touchQuery.matches = false;
    pressP();
    assert.equal(pauseScreen().hidden, false);
    assert.equal(pauseText(), fr['pause.message']);
    assert.ok(ISOLATED_P.test(pauseText()), 'la touche P reste citée sur ordinateur');
    el('resume-button').dispatch('click', {});
    fakeWindow.dispatch('blur', {});
    assert.equal(pauseText(), fr['pause.messageAuto']);
    el('resume-button').dispatch('click', {});
    assert.equal(pauseScreen().hidden, true);
  });

  test('aucun stockage, aucun réseau appelé pendant le scénario', () => {
    assert.deepEqual(forbidden, []);
    assert.ok(css.includes(`@media ${TOUCH_QUERY}`), 'même requête que la mise en page tactile');
  });
});

describe('9 langues : messages tactiles sans « P » isolé', () => {
  const locales = { fr, en, es, it, de, pt, zh, ja, ko };
  for (const [code, dict] of Object.entries(locales)) {
    test(`${code} : clés présentes, nom du bouton repris, sans « P » isolé`, () => {
      for (const key of ['pause.messageTouch', 'pause.messageAutoTouch']) {
        assert.equal(typeof dict[key], 'string', `${key} présent`);
        assert.ok(dict[key].length > 0, `${key} non vide`);
        assert.ok(dict[key].includes(dict['pause.resume']), `${key} cite « ${dict['pause.resume']} »`);
        assert.equal(ISOLATED_P.test(dict[key]), false, `${key} sans « P » isolé`);
      }
    });
  }
});
