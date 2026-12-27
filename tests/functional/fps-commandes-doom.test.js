// Plan docs/design/commandes-doom.md §6, cas fonctionnels 4, 5, 6, 8, 9 : vrai src/main.js
// sous un DOM factice construit d'après src/index.html. Alt est un modificateur vivant
// (← tenue puis Alt = pas de côté), Alt ou Ctrl perdu se corrige sur l'événement suivant,
// blur vide tout. Mouvement/rotation observés par l'empreinte des appels de dessin d'une
// image (mêmes horodatages, même état : seule la pose du joueur diffère) ; le tir par la
// légende « [tir] » (durée 1,5 s).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const html = readFileSync(fileURLToPath(new URL('../../src/index.html', import.meta.url)), 'utf8');
const TAGS = [...html.matchAll(/<[^>]*\sid="([^"]+)"[^>]*>/g)]
  .map((m) => ({ id: m[1], hidden: /\shidden[\s>]/.test(m[0]) }));
const HIDDEN_AT_LOAD = new Set(TAGS.filter((tag) => tag.hidden).map((tag) => tag.id));

const GLOBALS = ['window', 'document', 'requestAnimationFrame', 'cancelAnimationFrame', 'Element',
  'location', 'navigator', 'crypto'];
const saved = {};
let instance = 0;
let drawLog = [];
const norm = (v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : typeof v === 'string' ? v : typeof v);

function loggingContext() {
  const gradient = { addColorStop() {} };
  return new Proxy({}, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') return () => gradient;
      if (prop === 'getImageData' || prop === 'createImageData') {
        return (...a) => ({ width: a[2] ?? a[0], height: a[3] ?? a[1], data: new Uint8ClampedArray(4) });
      }
      return (...args) => { drawLog.push(`${String(prop)}(${args.map(norm).join(',')})`); };
    },
    set(target, prop, value) { drawLog.push(`${String(prop)}=${norm(value)}`); target[prop] = value; return true; },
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

const FRAME_MS = 50;

/** Instance neuve de main.js, graine fixe, horloge propre. */
async function loadMain(search) {
  const doc = {
    ...makeHost(), title: '', hidden: false, activeElement: null, pointerLockElement: null,
    querySelectorAll: () => [], body: { classList: makeClassList() },
    documentElement: { lang: 'fr' },
    exitPointerLock() { doc.pointerLockElement = null; doc.dispatch('pointerlockchange', {}); },
    cookie: '',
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
      getContext() { return loggingContext(); },
    };
    return node;
  }
  const elements = new Map(TAGS.map(({ id }) => [id, makeNode(id)]));
  elements.get('maze-difficulty').value = 'normal';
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
  await import(`../../src/main.js?fps-commandes-doom=${++instance}`);

  const el = (id) => elements.get(id);
  const key = (code, type = 'keydown', extra = {}) => {
    const ev = {
      code, key: code, repeat: false, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, ...extra,
      defaultPrevented: false, preventDefault() { this.defaultPrevented = true; },
    };
    win.dispatch(type, ev);
    return ev;
  };
  const step = () => {
    now += FRAME_MS;
    const pending = [...frames.values()];
    frames.clear();
    for (const cb of pending) cb(now);
  };
  const app = {
    el, doc, win, key, step,
    click: (id) => el(id).dispatch('click', {}),
    inFps: () => el('maze-form').hidden && !el('fps-exit-button').hidden,
    captions: () => (el('sound-captions').children ?? []).map((c) => c.textContent).join('|'),
    /** Une image ; rend l'empreinte de ses appels de dessin. */
    frame() { drawLog = []; step(); return drawLog.join('|'); },
    down: (code, extra) => key(code, 'keydown', extra),
    up: (code, extra) => key(code, 'keyup', extra),
  };
  return app;
}

/** Fuite, partie lancée, première image (dt 0) jouée. */
async function startEscape() {
  const app = await loadMain('?seed=42&w=8&h=8');
  app.click('fps-enter-button');
  assert.ok(app.inFps());
  app.step();
  return app;
}

async function startShooter() {
  const app = await loadMain('?seed=42&w=8&h=8&v=shooter&m=1');
  app.click('fps-enter-button');
  assert.ok(app.inFps());
  app.step();
  return app;
}

const ALT = { altKey: true };

/** Référence : Alt puis ← tenus pendant une image (pas de côté). */
async function strafeReference() {
  const app = await startEscape();
  app.down('AltLeft', ALT);
  app.down('ArrowLeft', ALT);
  return app.frame();
}

/** Référence : ← seule tenue pendant une image (rotation). */
async function turnReference() {
  const app = await startEscape();
  app.down('ArrowLeft');
  return app.frame();
}

async function idleReference() {
  const app = await startEscape();
  return app.frame();
}

describe('commandes Doom : main.js sous DOM factice (plan commandes-doom §6)', () => {
  before(() => { for (const n of GLOBALS) saved[n] = Object.getOwnPropertyDescriptor(globalThis, n); });
  after(() => {
    for (const n of GLOBALS) {
      if (saved[n]) Object.defineProperty(globalThis, n, saved[n]); else delete globalThis[n];
    }
  });

  test('références : pas de côté, rotation et immobile donnent trois images différentes', async () => {
    const [strafe, turn, idle] = [await strafeReference(), await turnReference(), await idleReference()];
    assert.notEqual(strafe, turn);
    assert.notEqual(strafe, idle);
    assert.notEqual(turn, idle);
  });

  test('cas 4 : anciennes lettres et Espace ne bougent ni ne tournent', async () => {
    const idle = await idleReference();
    const app = await startEscape();
    for (const code of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyZ', 'Space']) app.down(code);
    assert.equal(app.frame(), idle);
  });

  test('cas 5 : ← tenue puis Alt pressé = pas de côté (ordre sans effet)', async () => {
    const strafe = await strafeReference();
    const app = await startEscape();
    app.down('ArrowLeft');
    app.down('AltLeft', ALT);
    assert.equal(app.frame(), strafe);
  });

  test('cas 5 : ← tenue pendant des images, puis Alt : la rotation cesse, le pas de côté commence', async () => {
    const app = await startEscape();
    app.down('ArrowLeft');
    const turning = app.frame();
    app.down('AltLeft', ALT);
    const strafing = app.frame();
    assert.notEqual(strafing, turning);
    // Même état, mais sans Alt jamais pressé : la rotation continue donnerait une autre image.
    const control = await startEscape();
    control.down('ArrowLeft');
    control.frame();
    assert.notEqual(control.frame(), strafing, 'sans Alt, ← continue de tourner');
  });

  test('cas 5 : Alt relâché, ← toujours tenue = rotation de nouveau', async () => {
    const app = await startEscape();
    app.down('AltLeft', ALT);
    app.down('ArrowLeft', ALT);
    app.frame();
    app.up('AltLeft', { altKey: false });
    const afterRelease = app.frame();
    // Référence : mêmes événements, mais ← relâchée puis ré-enfoncée seule (rotation franche).
    const ref = await startEscape();
    ref.down('AltLeft', ALT);
    ref.down('ArrowLeft', ALT);
    ref.frame();
    ref.up('AltLeft', { altKey: false });
    ref.up('ArrowLeft');
    ref.down('ArrowLeft');
    assert.equal(ref.frame(), afterRelease);
    // Et Alt maintenu une image de plus donnerait autre chose.
    const held = await startEscape();
    held.down('AltLeft', ALT);
    held.down('ArrowLeft', ALT);
    held.frame();
    assert.notEqual(held.frame(), afterRelease);
  });

  test('cas 9 : Alt perdu (keyup avalé), keydown ← avec altKey:false = rotation', async () => {
    const turn = await turnReference();
    const app = await startEscape();
    app.down('AltLeft', ALT);
    app.down('ArrowLeft', { altKey: false });
    assert.equal(app.frame(), turn);
  });

  test('cas 9 : Alt perdu, keyup d\'une flèche avec altKey:false retire le pas de côté', async () => {
    const turn = await turnReference();
    const app = await startEscape();
    app.down('AltLeft', ALT);
    app.down('ArrowLeft', ALT);
    app.up('ArrowUp', { altKey: false });
    assert.equal(app.frame(), turn);
  });

  test('cas 9 : blur vide Alt et ← ; au retour (P) rien n\'est collé', async () => {
    const run = async (withKeys) => {
      const app = await startEscape();
      if (withKeys) {
        app.down('AltLeft', ALT);
        app.down('ArrowLeft', ALT);
        app.down('ArrowUp', ALT);
      }
      app.win.dispatch('blur', {});
      assert.equal(app.el('pause-screen').hidden, false, 'blur : pause');
      app.down('KeyP');
      app.up('KeyP');
      assert.equal(app.el('pause-screen').hidden, true, 'P reprend');
      return app.frame();
    };
    assert.equal(await run(true), await run(false));
  });

  test('cas 9 : Chasse, Ctrl tenu tire en continu ; ctrlKey:false arrête le tir', async () => {
    const hold = await startShooter();
    hold.down('ControlLeft', { ctrlKey: true });
    hold.step();
    assert.match(hold.captions(), /\[tir\]/, 'Ctrl tire');
    for (let i = 0; i < 60; i++) hold.step();
    assert.match(hold.captions(), /\[tir\]/, 'témoin : Ctrl tenu, tir encore actif après 3 s');

    const lost = await startShooter();
    lost.down('ControlLeft', { ctrlKey: true });
    lost.step();
    assert.match(lost.captions(), /\[tir\]/);
    lost.down('ArrowUp', { ctrlKey: false }); // Ctrl relâché hors fenêtre : le keyup n'est jamais venu
    lost.up('ArrowUp');
    for (let i = 0; i < 60; i++) lost.step();
    assert.doesNotMatch(lost.captions(), /\[tir\]/, 'plus de tir, la légende a expiré');
  });

  test('Chasse, F tenue : tir continu, même en tournant (événements sans Ctrl), arrêt au relâchement', async () => {
    const app = await startShooter();
    assert.equal(app.down('KeyF').defaultPrevented, true);
    app.step();
    assert.match(app.captions(), /\[tir\]/, 'F tire');
    app.down('ArrowLeft');
    app.up('ArrowLeft');
    for (let i = 0; i < 60; i++) app.step();
    assert.match(app.captions(), /\[tir\]/, 'F tenue, tir encore actif après 3 s');
    app.up('KeyF');
    for (let i = 0; i < 60; i++) app.step();
    assert.doesNotMatch(app.captions(), /\[tir\]/, 'F relâchée : plus de tir');
  });

  test('Chasse, F et Ctrl tenues ensemble : relâcher l\'une garde le tir de l\'autre', async () => {
    const app = await startShooter();
    app.down('KeyF');
    app.down('ControlLeft', { ctrlKey: true });
    app.up('ControlLeft', { ctrlKey: false });
    for (let i = 0; i < 60; i++) app.step();
    assert.match(app.captions(), /\[tir\]/, 'Ctrl relâchée, F tire encore');
  });

  test('Chasse, Alt + F et AltGr + F tirent (pas de côté) ; Ctrl + F et Cmd + F restent au navigateur', async () => {
    for (const [extra, fires] of [
      [{ altKey: true }, true], [{ altKey: true, ctrlKey: true }, true],
      [{ ctrlKey: true }, false], [{ metaKey: true }, false],
    ]) {
      const app = await startShooter();
      assert.equal(app.down('KeyF', extra).defaultPrevented, fires, JSON.stringify(extra));
      app.step();
      assert.equal(/\[tir\]/.test(app.captions()), fires, JSON.stringify(extra));
    }
  });

  test('Chasse, appui bref sur F entre deux images : une boule part', async () => {
    const app = await startShooter();
    app.down('KeyF');
    app.up('KeyF');
    app.step();
    assert.match(app.captions(), /\[tir\]/);
  });

  test('Fuite : F non liée, comportement natif et aucun effet', async () => {
    const idle = await idleReference();
    const app = await startEscape();
    assert.equal(app.down('KeyF').defaultPrevented, false);
    assert.equal(app.frame(), idle);
  });

  test('cas 9 : Chasse, blur coupe le tir tenu', async () => {
    const app = await startShooter();
    app.down('ControlLeft', { ctrlKey: true });
    app.down('KeyF', { altKey: true });
    app.up('AltLeft');
    app.step();
    assert.match(app.captions(), /\[tir\]/);
    app.win.dispatch('blur', {});
    app.down('KeyP');
    app.up('KeyP');
    for (let i = 0; i < 60; i++) app.step();
    assert.doesNotMatch(app.captions(), /\[tir\]/);
  });

  test('cas 8 : Chasse, Ctrl + ↑ + ← : avance, tourne et tire ; Ctrl + Maj court', async () => {
    const ctrl = { ctrlKey: true };
    const combo = await startShooter();
    combo.down('ControlLeft', ctrl);
    combo.down('ArrowUp', ctrl);
    combo.down('ArrowLeft', ctrl);
    const moved = combo.frame();
    assert.match(combo.captions(), /\[tir\]/);
    const noFire = await startShooter();
    noFire.down('ArrowUp');
    noFire.down('ArrowLeft');
    const moveOnly = noFire.frame();
    assert.equal(moved, moveOnly, 'tirer ne change pas la pose du joueur');
    const idle = await startShooter();
    assert.notEqual(moved, idle.frame(), 'le joueur a bougé');

    const run = await startShooter();
    run.down('ControlLeft', ctrl);
    run.down('ArrowUp', ctrl);
    run.down('ShiftLeft', { ctrlKey: true, shiftKey: true });
    const running = run.frame();
    const walk = await startShooter();
    walk.down('ControlLeft', ctrl);
    walk.down('ArrowUp', ctrl);
    assert.notEqual(running, walk.frame(), 'Ctrl + Maj : course, plus loin que la marche');
  });

  test('cas 8 : Fuite, Ctrl sans effet (ni tir, ni mouvement)', async () => {
    const idle = await idleReference();
    const app = await startEscape();
    const event = app.down('ControlLeft', { ctrlKey: true });
    assert.equal(event.defaultPrevented, false);
    assert.equal(app.frame(), idle);
    assert.doesNotMatch(app.captions(), /\[tir\]/);
  });

  test('cas 6 : Alt + ←/→ empêché en partie et en pause, natif hors vue FPS', async () => {
    const app = await loadMain('?seed=42&w=8&h=8');
    for (const code of ['ArrowLeft', 'ArrowRight']) {
      assert.equal(app.down(code, ALT).defaultPrevented, false, `hors FPS ${code}`);
      app.up(code);
    }
    app.click('fps-enter-button');
    app.step();
    for (const code of ['ArrowLeft', 'ArrowRight']) {
      assert.equal(app.down(code, ALT).defaultPrevented, true, `partie ${code}`);
      app.up(code, ALT);
    }
    app.down('KeyP');
    app.up('KeyP');
    assert.equal(app.el('pause-screen').hidden, false);
    for (const code of ['ArrowLeft', 'ArrowRight']) {
      assert.equal(app.down(code, ALT).defaultPrevented, true, `pause ${code}`);
      app.up(code, ALT);
    }
  });

  test('cas 6 : Alt + ←/→ empêché aussi sur l\'écran de fin (défaite immobile)', async () => {
    const app = await startEscape();
    for (let i = 0; i < 4000 && app.el('end-screen').hidden; i++) app.step();
    assert.equal(app.el('end-screen').hidden, false, 'défaite atteinte à l\'arrêt');
    for (const code of ['ArrowLeft', 'ArrowRight']) {
      assert.equal(app.down(code, ALT).defaultPrevented, true, code);
    }
  });

  test('cas 7 : relâchement d\'Alt pendant la partie empêché', async () => {
    const app = await startEscape();
    app.down('AltLeft', ALT);
    assert.equal(app.up('AltLeft').defaultPrevented, true);
    assert.equal(app.up('AltRight').defaultPrevented, true);
  });
});
