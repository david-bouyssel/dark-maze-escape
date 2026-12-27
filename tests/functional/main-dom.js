// DOM factice partagé des tests fonctionnels de src/main.js : construit d'après src/index.html
// (identifiants et attribut hidden réels), avec un faux cookie et des images pilotées.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DEFAULT_DIFFICULTY } from '../../src/game/difficulty.js';

const html = readFileSync(fileURLToPath(new URL('../../src/index.html', import.meta.url)), 'utf8');
const TAGS = [...html.matchAll(/<[^>]*\sid="([^"]+)"[^>]*>/g)]
  .map((m) => ({ id: m[1], hidden: /\shidden[\s>]/.test(m[0]) }));
const HIDDEN_AT_LOAD = new Set(TAGS.filter((tag) => tag.hidden).map((tag) => tag.id));

/** Durée d'une image simulée (ms). */
export const FRAME_MS = 16;

const GLOBALS = ['window', 'document', 'requestAnimationFrame', 'cancelAnimationFrame', 'Element',
  'location', 'navigator', 'crypto'];
const saved = {};
let instance = 0;

function fake2d(calls) {
  const gradient = { addColorStop() {} };
  return new Proxy({}, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') return () => gradient;
      if (prop === 'getImageData' || prop === 'createImageData') {
        return (...a) => ({ width: a[2] ?? a[0], height: a[3] ?? a[1], data: new Uint8ClampedArray(4) });
      }
      if (prop === 'lineTo' && calls) return (...a) => { calls.lines = (calls.lines ?? 0) + 1; calls.lastLine = a; };
      if (prop === 'fillRect' && calls) return (...a) => { calls.push({ args: a, fillStyle: String(target.fillStyle).toLowerCase() }); };
      return () => {};
    },
    set(target, prop, value) { target[prop] = value; return true; },
  });
}

function makeHost() {
  const listeners = new Map();
  return {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = listeners.get(type) ?? [];
      const i = list.indexOf(fn);
      if (i >= 0) list.splice(i, 1);
    },
    dispatch(type, ev = {}) { for (const fn of [...(listeners.get(type) ?? [])]) fn(ev); },
  };
}

function makeClassList() {
  const set = new Set();
  return {
    add: (c) => set.add(c), remove: (c) => set.delete(c), has: (c) => set.has(c),
    contains: (c) => set.has(c), toggle: (c, on) => (on ?? !set.has(c) ? set.add(c) : set.delete(c)),
  };
}

/** Instance neuve de main.js avec la requête donnée et un faux cookie `jar`. */
export async function loadMain(search = '', jar = { value: '', writes: [] }, { without = [] } = {}) {
  const doc = {
    ...makeHost(), title: '', hidden: false, activeElement: null, pointerLockElement: null,
    querySelectorAll: () => [], body: { classList: makeClassList() },
    documentElement: { lang: 'fr' },
    exitPointerLock() { doc.pointerLockElement = null; doc.dispatch('pointerlockchange', {}); },
    get cookie() { return jar.value; },
    set cookie(v) { jar.writes.push(v); },
  };
  function makeNode(id = '', tag = '') {
    const attrs = new Map();
    const node = {
      ...makeHost(), id, tagName: tag, hidden: HIDDEN_AT_LOAD.has(id), value: '', textContent: '',
      className: '', style: {}, dataset: {}, children: [],
      replaceChildren(...nodes) { this.children = nodes; },
      append(...nodes) { this.children.push(...nodes); },
      appendChild(n) { this.children.push(n); return n; },
      width: 300, height: 150, clientWidth: 640, clientHeight: 360,
      parentElement: { clientWidth: 640, clientHeight: 360 },
      classList: makeClassList(),
      setAttribute(n, v) { attrs.set(n, String(v)); },
      getAttribute(n) { return attrs.has(n) ? attrs.get(n) : null; },
      removeAttribute(n) { attrs.delete(n); },
      focus() { doc.activeElement = node; }, blur() {}, select() {},
      requestPointerLock() { doc.pointerLockElement = node; doc.dispatch('pointerlockchange', {}); },
      fills: [],
      getContext() { return fake2d(this.fills); },
    };
    return node;
  }
  const elements = new Map(TAGS.filter(({ id }) => !without.includes(id)).map(({ id }) => [id, makeNode(id)]));
  elements.get('maze-difficulty').value = DEFAULT_DIFFICULTY;
  if (elements.has('maze-monsters')) elements.get('maze-monsters').value = '1';
  doc.getElementById = (id) => elements.get(id) ?? null;
  doc.createElement = (tag) => makeNode('', tag);
  doc.createElementNS = (ns, tag) => makeNode('', tag);
  const win = makeHost();
  win.isSecureContext = false;
  let nextFrame = 1;
  let now = 0;
  const frames = new Map();
  globalThis.window = win;
  globalThis.document = doc;
  globalThis.Element = class FakeElement {};
  globalThis.requestAnimationFrame = (cb) => { const id = nextFrame++; frames.set(id, cb); return id; };
  globalThis.cancelAnimationFrame = (id) => { frames.delete(id); };
  Object.defineProperty(globalThis, 'location', {
    configurable: true, writable: true,
    value: { href: `https://example.test/dark-maze-escape/${search}`, search, hash: '', protocol: 'https:',
      origin: 'https://example.test', pathname: '/dark-maze-escape/' },
  });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, get: () => ({ userAgent: 'test' }) });
  Object.defineProperty(globalThis, 'crypto', {
    configurable: true, writable: true,
    value: { getRandomValues(buffer) { buffer.fill(4242); return buffer; } },
  });
  await import(`../../src/main.js?main-dom=${++instance}`);

  const el = (id) => elements.get(id);
  /** Événement clavier ; rend l'événement (defaultPrevented). */
  const key = (code, type = 'keydown', extra = {}) => {
    const ev = {
      code, key: code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, ...extra,
      defaultPrevented: false, preventDefault() { this.defaultPrevented = true; },
    };
    win.dispatch(type, ev);
    return ev;
  };
  const runFrame = (ms) => {
    now += ms;
    const pending = [...frames.values()];
    frames.clear();
    for (const cb of pending) cb(now);
  };
  const step = () => runFrame(FRAME_MS);
  return {
    el, doc, win, key, step, jar,
    /** Une seule image, `ms` après la précédente (page gelée, machine lente). */
    stall: (ms) => runFrame(ms),
    click: (id) => el(id).dispatch('click', {}),
    visible: () => ['version-screen', 'title-screen', 'game-screen', 'scores-screen', 'rules-screen']
      .filter((id) => !el(id).hidden).map((id) => id.replace('-screen', '')),
    inFps: () => el('maze-form').hidden && !el('fps-exit-button').hidden,
    captions: () => (el('sound-captions').children ?? []).map((c) => c.textContent).join('|'),
  };
}

export const freshJar = () => ({ value: '', writes: [] });

/** Mémorise les globales du processus (à appeler dans before). */
export function saveGlobals() {
  for (const n of GLOBALS) saved[n] = Object.getOwnPropertyDescriptor(globalThis, n);
}

/** Restaure les globales mémorisées par saveGlobals (à appeler dans after). */
export function restoreGlobals() {
  for (const n of GLOBALS) {
    if (saved[n]) Object.defineProperty(globalThis, n, saved[n]); else delete globalThis[n];
  }
}
