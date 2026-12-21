// Plan docs/design/version-tir.md §4 et §6.17 : vrai src/main.js sous un DOM factice construit
// d'après src/index.html (identifiants et attribut hidden réels), avec un faux cookie.
// Écran de version au chargement, Fuite / Chasse, « Changer de version », champ Monstres,
// liens partagés, Espace, clic gauche verrouillé, HUD, victoire en Chasse sans score.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { generateMaze } from '../../src/maze/maze.js';
import { toTileGrid } from '../../src/maze/grid.js';
import { findExit } from '../../src/game/exit.js';
import { shortestPath } from '../../src/game/pathfinding.js';
import { computeIntent, actionForCode } from '../../src/game/input.js';
import { DEFAULT_DIFFICULTY } from '../../src/game/difficulty.js';
import { createShooterRound, stepShooterRound } from '../../src/game/shooter-round.js';
import { fr } from '../../src/i18n/fr.js';
import { t } from '../../src/i18n/i18n.js';
import { PALETTE } from '../../src/render/palette.js';

const FRAME_MS = 16;
const SIZE = 3;

/** Première graine 3 x 3 où un parcours piloté (sans tir) gagne la Chasse à 1 monstre. */
function findWinningRun() {
  for (let seed = 1; seed < 200; seed += 1) {
    const grid = toTileGrid(generateMaze({ width: SIZE, height: SIZE, seed }));
    const exit = findExit(grid);
    let round = createShooterRound({ grid, seed, exit, difficulty: DEFAULT_DIFFICULTY, monsterCount: 1 });
    const path = shortestPath(grid, 1, 1, exit.tx, exit.ty);
    let waypoint = 1;
    const frames = [];
    let dt = 0;
    while (frames.length < 2000 && round.state.status === 'playing') {
      const { player } = round;
      let tx = path[waypoint].tx + 0.5;
      let ty = path[waypoint].ty + 0.5;
      if (Math.hypot(tx - player.x, ty - player.y) < 0.2 && waypoint < path.length - 1) {
        waypoint += 1;
        tx = path[waypoint].tx + 0.5;
        ty = path[waypoint].ty + 0.5;
      }
      const delta = Math.atan2(ty - player.y, tx - player.x) - player.angle;
      const error = Math.atan2(Math.sin(delta), Math.cos(delta));
      const keys = [];
      if (error > 0.05) keys.push('ArrowRight');
      if (error < -0.05) keys.push('ArrowLeft');
      if (Math.abs(error) < 0.3) keys.push('ArrowUp', 'ShiftLeft');
      frames.push(keys);
      round = stepShooterRound(round, computeIntent(keys.map(actionForCode), { alwaysRun: false }), dt, 0, false).round;
      dt = FRAME_MS / 1000;
    }
    if (round.state.status === 'won') return { seed, frames };
  }
  throw new Error('no winning seed');
}
const RUN = findWinningRun();

const html = readFileSync(fileURLToPath(new URL('../../src/index.html', import.meta.url)), 'utf8');
const TAGS = [...html.matchAll(/<[^>]*\sid="([^"]+)"[^>]*>/g)]
  .map((m) => ({ id: m[1], hidden: /\shidden[\s>]/.test(m[0]) }));
const HIDDEN_AT_LOAD = new Set(TAGS.filter((tag) => tag.hidden).map((tag) => tag.id));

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
async function loadMain(search = '', jar = { value: '', writes: [] }, { without = [] } = {}) {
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
  await import(`../../src/main.js?version-shooter=${++instance}`);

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
  const step = () => {
    now += FRAME_MS;
    const pending = [...frames.values()];
    frames.clear();
    for (const cb of pending) cb(now);
  };
  return {
    el, doc, win, key, step, jar,
    click: (id) => el(id).dispatch('click', {}),
    visible: () => ['version-screen', 'title-screen', 'game-screen', 'scores-screen', 'rules-screen']
      .filter((id) => !el(id).hidden).map((id) => id.replace('-screen', '')),
    inFps: () => el('maze-form').hidden && !el('fps-exit-button').hidden,
    captions: () => (el('sound-captions').children ?? []).map((c) => c.textContent).join('|'),
  };
}

const freshJar = () => ({ value: '', writes: [] });

describe('version Chasse : main.js sous DOM factice (plan version-tir §4)', () => {
  before(() => { for (const n of GLOBALS) saved[n] = Object.getOwnPropertyDescriptor(globalThis, n); });
  after(() => {
    for (const n of GLOBALS) {
      if (saved[n]) Object.defineProperty(globalThis, n, saved[n]); else delete globalThis[n];
    }
  });

  test('chargement sans lien : écran de version seul, focus sur « Fuite », pied de page visible', async () => {
    const app = await loadMain('');
    assert.deepEqual(app.visible(), ['version']);
    assert.equal(app.doc.activeElement?.id, 'version-escape-button');
    assert.equal(app.el('app-footer-text').hidden, false);
    assert.equal(app.inFps(), false);
  });

  test('« Fuite » -> titre avec scores, tagline de la Fuite, bouton « Changer de version »', async () => {
    const app = await loadMain('');
    app.click('version-escape-button');
    assert.deepEqual(app.visible(), ['title']);
    assert.equal(app.el('title-scores-button').hidden, false);
    assert.equal(app.el('title-version-button').hidden, false);
    assert.equal(app.el('title-tagline').textContent, fr['title.tagline']);
  });

  test('« Chasse » -> titre sans scores, tagline de la Chasse', async () => {
    const app = await loadMain('');
    app.click('version-shooter-button');
    assert.deepEqual(app.visible(), ['title']);
    assert.equal(app.el('title-scores-button').hidden, true);
    assert.equal(app.el('title-tagline').textContent, fr['title.taglineShooter']);
    assert.equal(app.el('title-version-button').hidden, false);
  });

  test('« Changer de version » : retour à l’écran de version, puis l’autre version', async () => {
    const app = await loadMain('');
    app.click('version-shooter-button');
    app.click('title-version-button');
    assert.deepEqual(app.visible(), ['version']);
    app.click('version-escape-button');
    assert.deepEqual(app.visible(), ['title']);
    assert.equal(app.el('title-scores-button').hidden, false, 'retour à la Fuite : scores');
    assert.equal(app.el('title-tagline').textContent, fr['title.tagline']);
  });

  test('changer de version garde le labyrinthe courant (même graine)', async () => {
    const app = await loadMain('');
    app.click('version-escape-button');
    const seed = app.el('maze-seed').value;
    const info = app.el('maze-info').textContent;
    app.click('title-version-button');
    app.click('version-shooter-button');
    app.click('title-new-game-button');
    assert.equal(app.el('maze-seed').value, seed);
    assert.equal(app.el('maze-info').textContent, info);
  });

  test('champ Monstres visible seulement en Chasse ; sous-titre de la Chasse', async () => {
    const app = await loadMain('');
    app.click('version-escape-button');
    app.click('title-new-game-button');
    assert.deepEqual(app.visible(), ['game']);
    assert.equal(app.el('field-monsters').hidden, true);
    app.click('setup-back-button');
    app.click('title-version-button');
    app.click('version-shooter-button');
    app.click('title-new-game-button');
    assert.equal(app.el('field-monsters').hidden, false);
    assert.equal(app.el('game-subtitle').textContent, fr['app.subtitleShooter']);
    app.click('setup-back-button');
    assert.deepEqual(app.visible(), ['title']);
    assert.equal(app.el('title-scores-button').hidden, true, 'retour au titre de la Chasse');
  });

  test('règles en Chasse : section Chasse visible, section Score masquée ; en Fuite l’inverse', async () => {
    const app = await loadMain('');
    app.click('version-shooter-button');
    app.click('title-rules-button');
    assert.equal(app.el('rules-shooter').hidden, false);
    assert.equal(app.el('rules-escape').hidden, true);
    app.click('rules-back-button');
    app.click('title-version-button');
    app.click('version-escape-button');
    app.click('title-rules-button');
    assert.equal(app.el('rules-shooter').hidden, true);
    assert.equal(app.el('rules-escape').hidden, false);
  });

  test('lien ?seed=42&w=8&h=8&v=shooter&m=3 -> SETUP Chasse, 3 sélectionné, lien de partage Chasse', async () => {
    const app = await loadMain('?seed=42&w=8&h=8&v=shooter&m=3');
    assert.deepEqual(app.visible(), ['game']);
    assert.equal(app.el('maze-error').textContent, '');
    assert.equal(app.el('field-monsters').hidden, false);
    assert.equal(app.el('maze-monsters').value, '3');
    assert.equal(app.el('maze-seed').value, '42');
    const link = app.el('share-link').value || app.el('share-link').textContent;
    assert.match(link, /[?&]v=shooter&m=3(?:&|$)/);
    app.click('setup-back-button');
    assert.equal(app.el('title-scores-button').hidden, true, 'titre de la Chasse');
  });

  test('lien Fuite actuel -> SETUP Fuite, champ Monstres absent, lien sans v ni m', async () => {
    const app = await loadMain('?seed=42&w=8&h=8');
    assert.deepEqual(app.visible(), ['game']);
    assert.equal(app.el('field-monsters').hidden, true);
    const link = app.el('share-link').value || app.el('share-link').textContent;
    assert.doesNotMatch(link, /[?&](v|m)=/);
  });

  test('lien invalide (v inconnu ou m sans Chasse) -> SETUP Fuite et message', async () => {
    for (const search of ['?seed=42&w=8&h=8&v=boss', '?seed=42&w=8&h=8&m=3']) {
      const app = await loadMain(search);
      assert.deepEqual(app.visible(), ['game'], search);
      assert.equal(app.el('maze-error').textContent, fr['errors.sharedLink'], search);
      assert.equal(app.el('field-monsters').hidden, true, search);
    }
  });

  test('changement du nombre de monstres en vue de dessus : lien de partage réécrit', async () => {
    const app = await loadMain('?seed=42&w=8&h=8&v=shooter&m=3');
    app.el('maze-monsters').value = '5';
    app.el('maze-monsters').dispatch('change', {});
    app.el('maze-monsters').dispatch('input', {});
    const link = app.el('share-link').value || app.el('share-link').textContent;
    assert.match(link, /[?&]m=5(?:&|$)/);
  });

  test('nombre de monstres hors liste blanche (valeur forgée) -> 1', async () => {
    const app = await loadMain('?seed=42&w=8&h=8&v=shooter&m=3');
    app.el('maze-monsters').value = '99';
    app.el('maze-monsters').dispatch('change', {});
    const link = app.el('share-link').value || app.el('share-link').textContent;
    assert.match(link, /[?&]m=1(?:&|$)/);
  });

  test('Fuite en FPS : Ctrl sans preventDefault, Espace neutralisée, on reste en FPS, pas de compteur', async () => {
    const app = await loadMain('?seed=42&w=8&h=8');
    app.click('fps-enter-button');
    assert.ok(app.inFps());
    assert.equal(app.key('ControlLeft').defaultPrevented, false);
    assert.equal(app.key('ControlLeft', 'keyup').defaultPrevented, false);
    assert.equal(app.key('Space').defaultPrevented, true);
    assert.equal(app.key('Space', 'keyup').defaultPrevented, true);
    app.step();
    assert.ok(app.inFps());
    assert.equal(app.el('kill-counter').hidden, true);
    assert.equal(app.el('touch-fire-button').hidden, true);
    assert.doesNotMatch(app.captions(), /\[tir\]/);
  });

  test('Chasse en FPS : Ctrl avec preventDefault (keydown), tir sous-titré, compteur à 0', async () => {
    const app = await loadMain('?seed=42&w=8&h=8&v=shooter&m=3');
    app.click('fps-enter-button');
    assert.ok(app.inFps());
    assert.equal(app.el('kill-counter').hidden, false);
    assert.equal(app.el('kill-counter').textContent, t('shooter.kills', { count: 0 }));
    assert.equal(app.el('touch-fire-button').hidden, false);
    assert.equal(app.el('fps-goal').textContent, fr['fps.goalShooter']);
    app.step();
    assert.equal(app.key('ControlLeft').defaultPrevented, true);
    app.step();
    assert.equal(app.key('ControlLeft', 'keyup').defaultPrevented, false);
    assert.ok(app.inFps(), 'Ctrl ne quitte pas la FPS');
    assert.match(app.captions(), /\[tir\]/);
  });

  test('Chasse : clic gauche souris capturée -> tir ; le clic qui capture ne tire pas', async () => {
    const app = await loadMain('?seed=42&w=8&h=8&v=shooter&m=1');
    app.click('fps-enter-button');
    app.step();
    const canvas = app.el('maze-canvas');
    canvas.dispatch('click', { pointerType: 'mouse', button: 0 });
    assert.equal(app.doc.pointerLockElement, canvas, 'souris capturée');
    app.step();
    assert.doesNotMatch(app.captions(), /\[tir\]/, 'le clic de capture ne tire pas');
    app.doc.dispatch('mousedown', { button: 0, preventDefault() {} });
    app.step();
    app.doc.dispatch('mouseup', { button: 0, preventDefault() {} });
    assert.match(app.captions(), /\[tir\]/);
  });

  test('Chasse : clic droit souris capturée -> aucun tir', async () => {
    const app = await loadMain('?seed=42&w=8&h=8&v=shooter&m=1');
    app.click('fps-enter-button');
    app.step();
    app.el('maze-canvas').dispatch('click', { pointerType: 'mouse', button: 0 });
    app.doc.dispatch('mousedown', { button: 2, preventDefault() {} });
    app.step();
    assert.doesNotMatch(app.captions(), /\[tir\]/);
  });

  test(`victoire en Chasse (graine ${RUN.seed}) : cookie non écrit, #end-score masqué, #end-stat-kills visible`, async () => {
    const jar = freshJar();
    const app = await loadMain(`?seed=${RUN.seed}&w=${SIZE}&h=${SIZE}&v=shooter&m=1`, jar);
    app.click('fps-enter-button');
    let held = [];
    for (const keys of RUN.frames) {
      for (const code of held) if (!keys.includes(code)) app.key(code, 'keyup');
      for (const code of keys) if (!held.includes(code)) app.key(code);
      held = keys;
      app.step();
    }
    for (const code of held) app.key(code, 'keyup');
    app.key('ArrowUp');
    app.key('ArrowUp', 'keyup');
    for (let i = 0; i < 400 && app.el('end-screen').hidden; i++) app.step();
    assert.equal(app.el('end-screen').hidden, false, 'écran de fin');
    assert.equal(app.el('end-title').textContent, fr['end.wonTitle']);
    assert.equal(app.el('end-score').hidden, true);
    assert.equal(app.el('end-top').hidden, true);
    assert.equal(app.el('end-stat-kills').hidden, false);
    assert.equal(app.el('end-stat-kills').textContent, t('end.statKills', { value: 0 }));
    assert.deepEqual(jar.writes, [], 'aucun cookie écrit en Chasse');
    assert.equal(app.el('kill-counter').hidden, false, 'compteur visible sur l’écran de fin');
  });

  // Plan docs/design/dessins-ecrans-titre.md (T5) §6 cas 12-16.
  const painted = (node, key) => node.fills.some((c) => c.fillStyle === PALETTE[key].toLowerCase());

  test('T5-12. chargement : #version-canvas dessiné, avec exitCore et shotCore', async () => {
    const app = await loadMain('');
    const fills = app.el('version-canvas').fills;
    assert.ok(fills.length > 0, 'aucun fillRect');
    assert.ok(painted(app.el('version-canvas'), 'exitCore'));
    assert.ok(painted(app.el('version-canvas'), 'shotCore'));
  });

  test('T5-13. « Chasse » : #title-canvas avec shotCore et aria-label de la Chasse', async () => {
    const app = await loadMain('');
    app.click('version-shooter-button');
    assert.ok(painted(app.el('title-canvas'), 'shotCore'));
    assert.equal(app.el('title-canvas').getAttribute('aria-label'), t('title.artLabelShooter'));
  });

  test('T5-14. retour puis « Fuite » : plus de shotCore sur le titre, aria-label de la Fuite', async () => {
    const app = await loadMain('');
    app.click('version-shooter-button');
    app.click('title-version-button');
    app.el('title-canvas').fills.length = 0;
    app.click('version-escape-button');
    assert.ok(app.el('title-canvas').fills.length > 0, 'titre redessiné');
    assert.equal(painted(app.el('title-canvas'), 'shotCore'), false);
    assert.equal(app.el('title-canvas').getAttribute('aria-label'), t('title.artLabel'));
  });

  test('T5-15. resize : redessine #version-canvas (VERSION) et la scène shooter (TITLE Chasse)', async () => {
    const app = await loadMain('');
    app.el('version-canvas').fills.length = 0;
    app.win.dispatch('resize', {});
    app.step();
    assert.ok(app.el('version-canvas').fills.length > 0, 'version non redessiné');
    app.click('version-shooter-button');
    app.el('title-canvas').fills.length = 0;
    app.win.dispatch('resize', {});
    app.step();
    assert.ok(app.el('title-canvas').fills.length > 0, 'titre non redessiné');
    assert.ok(painted(app.el('title-canvas'), 'shotCore'));
  });

  test('T5-16. #version-canvas absent (null) : chargement et navigation sans exception', async () => {
    const app = await loadMain('', freshJar(), { without: ['version-canvas'] });
    assert.deepEqual(app.visible(), ['version']);
    app.click('version-shooter-button');
    app.click('title-version-button');
    app.win.dispatch('resize', {});
    app.step();
    app.click('version-escape-button');
    assert.deepEqual(app.visible(), ['title']);
  });
});
