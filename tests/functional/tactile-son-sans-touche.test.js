// T1 (plan docs/design/tactile-son-sans-touche.md) : libellé du bouton son sans « (touche X) »
// en mode tactile, sur le câblage réel de src/main.js avec un DOM factice. Couvre chargement,
// clic, touche X, changement de langue (applyTranslations relit data-i18n), changement de la
// requête média, matchMedia qui lève ou absent.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fr } from '../../src/i18n/fr.js';
import { en } from '../../src/i18n/en.js';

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
// Rendu initial de index.html : bouton son avec sa clé data-i18n et son libellé.
const soundButton = elements.get('sound-toggle-button');
soundButton.setAttribute('data-i18n', 'sound.mute');
soundButton.textContent = fr['sound.mute'];
soundButton.setAttribute('aria-pressed', 'false');
// Boutons-drapeaux créés par main.js dans #lang-flags.
const flagNodes = () => elements.get('lang-flags').children ?? [];

fakeDocument.getElementById = (id) => elements.get(id) ?? null;
fakeDocument.createElement = (tag) => { const n = makeNode(''); n.tagName = tag; return n; };
fakeDocument.createElementNS = (ns, tag) => { const n = makeNode(''); n.tagName = tag; return n; };
// applyTranslations (src/i18n/i18n.js) parcourt [data-i18n] : seuls les éléments de la table
// portent cet attribut ici.
fakeDocument.querySelectorAll = (selector) => {
  if (selector !== '[data-i18n]') return [];
  return [...elements.values()].filter((e) => e.getAttribute('data-i18n') !== null);
};

const el = (id) => elements.get(id);
const label = () => soundButton.textContent;
const pressed = () => soundButton.getAttribute('aria-pressed');
const key = () => soundButton.getAttribute('data-i18n');

// Requête média : seule TOUCH_QUERY est pilotée, les autres sont faux.
const touchQuery = {
  matches: true,
  changeListeners: [],
  addEventListener(type, fn) { if (type === 'change') this.changeListeners.push(fn); },
  fire() { for (const fn of this.changeListeners) fn({ matches: this.matches }); },
};
const mediaQueries = [];
const matchMediaImpl = (query) => {
  mediaQueries.push(query);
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
function key_(type, code) {
  const ev = {
    code, key: code, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, repeat: false,
    defaultPrevented: false, preventDefault() { this.defaultPrevented = true; },
  };
  fakeWindow.dispatch(type, ev);
  return ev;
}

const GLOBALS = ['window', 'document', 'navigator', 'requestAnimationFrame', 'cancelAnimationFrame', 'Element',
  'fetch', 'XMLHttpRequest', 'WebSocket', 'localStorage', 'sessionStorage', 'indexedDB'];
const saved = {};
const forbidden = [];

describe('mode tactile : libellé du son sans « touche X » (T1, câblage de main.js)', () => {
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
    // Une manche en FPS pour que les touches et le bouton soient actifs.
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

  test('chargement en tactile : libellé sans mention, requête identique à styles.css', () => {
    assert.ok(css.includes(`@media ${TOUCH_QUERY}`), 'même requête que la mise en page tactile');
    assert.ok(mediaQueries.includes(TOUCH_QUERY), 'requête interrogée au chargement');
    assert.equal(label(), fr['sound.muteTouch']);
    assert.equal(label(), 'Couper le son');
    assert.equal(key(), 'sound.muteTouch', 'clé posée avec data-i18n');
    assert.equal(pressed(), 'false');
  });

  test('tactile : clic bascule sans mention, aria-pressed suit, second clic rétablit', () => {
    soundButton.dispatch('click', {});
    assert.equal(label(), fr['sound.unmuteTouch']);
    assert.equal(label(), 'Rétablir le son');
    assert.equal(key(), 'sound.unmuteTouch');
    assert.equal(pressed(), 'true');
    soundButton.dispatch('click', {});
    assert.equal(label(), fr['sound.muteTouch']);
    assert.equal(pressed(), 'false');
  });

  test('tactile : la touche X bascule toujours le son', () => {
    assert.equal(key_('keydown', 'KeyX').defaultPrevented, true);
    key_('keyup', 'KeyX');
    assert.equal(label(), fr['sound.unmuteTouch']);
    assert.equal(pressed(), 'true');
    key_('keydown', 'KeyX');
    key_('keyup', 'KeyX');
    assert.equal(label(), fr['sound.muteTouch']);
  });

  test('tactile puis changement de langue : reste sans mention, état coupé conservé', () => {
    soundButton.dispatch('click', {});
    assert.equal(pressed(), 'true');
    flagNodes().find((b) => b.getAttribute('data-lang') === 'en').dispatch('click', {});
    assert.equal(label(), en['sound.unmuteTouch']);
    assert.equal(label(), 'Unmute sound');
    assert.ok(!label().includes('('), 'pas de parenthèse après changement de langue');
    assert.equal(key(), 'sound.unmuteTouch');
    assert.equal(pressed(), 'true', 'état coupé conservé');
  });

  test('changement de la requête média : bascule dans les deux sens', () => {
    assert.ok(touchQuery.changeListeners.length > 0, 'écoute change enregistrée');
    touchQuery.matches = false;
    touchQuery.fire();
    assert.equal(label(), en['sound.unmute'], 'bureau : mention de la touche X');
    assert.equal(label(), 'Unmute sound (X key)');
    assert.equal(key(), 'sound.unmute');
    touchQuery.matches = true;
    touchQuery.fire();
    assert.equal(label(), en['sound.unmuteTouch'], 'retour tactile : sans mention');
    assert.equal(pressed(), 'true', 'aria-pressed inchangé par le changement de requête');
  });

  test('matchMedia qui lève : libellé avec « touche X », sans erreur', () => {
    fakeWindow.matchMedia = () => { throw new Error('matchMedia en erreur'); };
    touchQuery.fire();
    assert.equal(label(), en['sound.unmute']);
    fakeWindow.matchMedia = matchMediaImpl;
  });

  test('matchMedia absent : libellé avec « touche X »', () => {
    delete fakeWindow.matchMedia;
    touchQuery.fire();
    assert.equal(label(), en['sound.unmute']);
    fakeWindow.matchMedia = matchMediaImpl;
    touchQuery.matches = true;
    touchQuery.fire();
    assert.equal(label(), en['sound.unmuteTouch']);
  });

  test('aucun stockage, aucun réseau appelé pendant le scénario', () => {
    assert.deepEqual(forbidden, []);
  });
});
