// Plan docs/design/score-top5.md (T6), §4 et §6.4 : vrai src/main.js sous un DOM factice
// construit d'après src/index.html, avec un faux cookie. Victoire -> score décompté et cookie
// écrit ; rechargement -> écran des meilleurs scores ; cookie corrompu ; défaite sans écriture.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { generateMaze } from '../../src/maze/maze.js';
import { toTileGrid } from '../../src/maze/grid.js';
import { findExit } from '../../src/game/exit.js';
import { shortestPath } from '../../src/game/pathfinding.js';
import { createRound, stepRound } from '../../src/game/round.js';
import { computeIntent, actionForCode } from '../../src/game/input.js';
import { DEFAULT_DIFFICULTY } from '../../src/game/difficulty.js';
import { parseScoreBook, SCORE } from '../../src/game/score.js';
import { fr } from '../../src/i18n/fr.js';
import { ja } from '../../src/i18n/ja.js';
import { setLocale } from '../../src/i18n/i18n.js';

/** Classement de la Fuite d'un texte de cookie, null si le texte est refusé. */
const escapeTable = (text) => parseScoreBook(text)?.escape ?? null;

const FRAME_MS = 16;
const SIZE = 3;
const COOKIE_NAME = 'labyrinthe_sombre_scores';
const SCORE_STEPS = Math.ceil((SCORE.countUpDuration * 1000) / FRAME_MS) + 5;

/** Première graine dont un parcours piloté gagne la manche (déterministe). */
function findWinningRun() {
  for (let seed = 1; seed < 200; seed += 1) {
    const grid = toTileGrid(generateMaze({ width: SIZE, height: SIZE, seed }));
    const exit = findExit(grid);
    let round = createRound({ grid, seed, exit, difficulty: DEFAULT_DIFFICULTY });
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
      round = stepRound(round, computeIntent(keys.map(actionForCode), { alwaysRun: false }), dt, 0).round;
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

function fake2d() {
  const gradient = { addColorStop() {} };
  return new Proxy({}, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') return () => gradient;
      if (prop === 'getImageData' || prop === 'createImageData') {
        return (...a) => ({ width: a[2] ?? a[0], height: a[3] ?? a[1], data: new Uint8ClampedArray(4) });
      }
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

let htmlWrites = 0;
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
    focus() {}, blur() {}, select() {}, requestPointerLock() {},
    getContext() { return fake2d(); },
  };
  Object.defineProperty(node, 'innerHTML', { set() { htmlWrites += 1; }, get() { return ''; } });
  return node;
}

/**
 * Instance neuve de main.js. `jar` : { value } partagé entre instances (cookie « du navigateur ») ;
 * chaque écriture est journalisée dans `jar.writes`.
 */
async function loadMain(jar) {
  const elements = new Map(TAGS.map(({ id }) => [id, makeNode(id)]));
  elements.get('maze-difficulty').value = DEFAULT_DIFFICULTY;
  const doc = {
    ...makeHost(), title: '', hidden: false, activeElement: null, pointerLockElement: null,
    querySelectorAll: () => [], body: { classList: makeClassList() }, exitPointerLock() {},
    getElementById: (id) => elements.get(id) ?? null,
    createElement: (tag) => makeNode('', tag),
    createElementNS: (ns, tag) => makeNode('', tag),
    get cookie() { return jar.value; },
    set cookie(v) {
      jar.writes.push(v);
      const pair = v.split(';')[0];
      const name = pair.slice(0, pair.indexOf('='));
      jar.value = [...jar.value.split('; ').filter((p) => p !== '' && !p.startsWith(`${name}=`)), pair].join('; ');
    },
  };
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
  const search = `?seed=${RUN.seed}&w=${SIZE}&h=${SIZE}`;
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
  await import(`../../src/main.js?score-top5=${++instance}`);

  const el = (id) => elements.get(id);
  const key = (code, type = 'keydown') => win.dispatch(type, { code, key: code, repeat: false, preventDefault() {} });
  const step = () => {
    now += FRAME_MS;
    const pending = [...frames.values()];
    frames.clear();
    for (const cb of pending) cb(now);
  };
  return {
    el, frames, key, step,
    endVisible: () => !el('end-screen').hidden,
    /** Gagne la manche puis saute l'animation de victoire (écran de fin affiché). */
    winRound() {
      el('fps-enter-button').dispatch('click');
      let held = [];
      for (const keys of RUN.frames) {
        for (const code of held) if (!keys.includes(code)) key(code, 'keyup');
        for (const code of keys) if (!held.includes(code)) key(code);
        held = keys;
        step();
      }
      for (const code of held) key(code, 'keyup');
      key('ArrowUp');
      key('ArrowUp', 'keyup');
    },
    /** Lignes d'un tableau des scores : textes des cellules. */
    rows: (difficulty) => el(`scores-body-${difficulty}`).children.map((r) => r.children.map((c) => c.textContent)),
  };
}

const digits = (text) => Number(String(text).replace(/\D/g, ''));
const freshJar = (value = '') => ({ value, writes: [] });

describe('score et top 5 (T6) : main.js sous DOM factice avec cookie', () => {
  before(() => { for (const n of GLOBALS) saved[n] = Object.getOwnPropertyDescriptor(globalThis, n); });
  after(() => {
    for (const n of GLOBALS) {
      if (saved[n]) Object.defineProperty(globalThis, n, saved[n]); else delete globalThis[n];
    }
  });

  const jar = freshJar();

  test('victoire : cookie écrit au bon format (Path, SameSite, Secure, sans Domain)', async () => {
    const app = await loadMain(jar);
    assert.equal(jar.writes.length, 0, 'aucune écriture au chargement');
    app.winRound();
    assert.equal(app.endVisible(), true, 'écran de fin');
    assert.equal(app.el('end-title').textContent, fr['end.wonTitle']);
    assert.equal(jar.writes.length, 1, 'une seule écriture à la victoire');
    const [write] = jar.writes;
    const m = /^labyrinthe_sombre_scores=([^;]+); Path=\/dark-maze-escape\/; Max-Age=31536000; SameSite=Strict; Secure$/.exec(write);
    assert.ok(m, write);
    const table = escapeTable(m[1]);
    assert.ok(table, 'valeur v3 valide');
    assert.equal(table[DEFAULT_DIFFICULTY].length, 1);
    assert.deepEqual([table[DEFAULT_DIFFICULTY][0].width, table[DEFAULT_DIFFICULTY][0].height], [SIZE, SIZE]);
    assert.equal(table.easy.length + table.nightmare.length, 0);
    assert.match(m[1], /^v3~e:~n:\d+_3_3~x:~E:~N:~X:$/, 'format v3, Chasse vide');
    assert.equal(app.el('end-score-monsters').hidden, true, 'pas de ligne « Monstres » en Fuite');
    assert.equal(app.el('end-top-monsters').hidden, true, 'pas de colonne « Monstres » en Fuite');
    assert.equal(app.el('end-top-body').children[0].children.length, 3);
  });

  test('écran de fin : décompte de 0 au total, détail et rang 1, boucle arrêtée', async () => {
    const own = freshJar();
    const app = await loadMain(own);
    app.winRound();
    const final = escapeTable(own.value.split('=')[1])[DEFAULT_DIFFICULTY][0].score;
    assert.equal(app.el('end-score').hidden, false, '#end-score visible');
    const values = [digits(app.el('end-score-total').textContent)];
    for (let i = 0; i < SCORE_STEPS; i += 1) {
      app.step();
      values.push(digits(app.el('end-score-total').textContent));
    }
    assert.ok(values[0] < final, `décompte déjà au total (${values[0]})`);
    for (let i = 1; i < values.length; i += 1) assert.ok(values[i] >= values[i - 1], 'décompte monotone');
    assert.equal(values.at(-1), final, 'total final');
    assert.match(app.el('end-score-total').textContent, /^Score : /);
    assert.match(app.el('end-score-size').textContent, new RegExp(`${SIZE} × ${SIZE}`));
    assert.match(app.el('end-score-difficulty').textContent, new RegExp(fr[`difficulty.${DEFAULT_DIFFICULTY}`]));
    assert.match(app.el('end-score-time').textContent, /^Rapidité : × /);
    assert.equal(app.el('end-score-rank').hidden, false);
    assert.equal(app.el('end-score-rank').textContent,
      fr['end.scoreRankFirst'].replace('{difficulty}', fr[`difficulty.${DEFAULT_DIFFICULTY}`]));
    assert.equal(app.frames.size, 0, 'aucune boucle active après le décompte');
    assert.equal(htmlWrites, 0, 'aucune écriture innerHTML');
  });

  test('écran de fin ouvert : passer en japonais retraduit bilan, score et top 5', async () => {
    try {
      const app = await loadMain(freshJar());
      app.winRound();
      for (let i = 0; i < SCORE_STEPS; i += 1) app.step();
      const total = digits(app.el('end-score-total').textContent);
      app.el('lang-flags').children.find((b) => b.getAttribute('data-lang') === 'ja').dispatch('click');
      const difficulty = ja[`difficulty.${DEFAULT_DIFFICULTY}`];
      const startsWith = (id, key) => assert.ok(
        app.el(id).textContent.startsWith(ja[key].split('{')[0]), `${id}: ${app.el(id).textContent}`,
      );
      assert.equal(app.el('end-title').textContent, ja['end.wonTitle']);
      assert.equal(app.el('end-message').textContent, ja['end.wonMessage']);
      startsWith('end-stat-time', 'end.statTime');
      startsWith('end-stat-explored', 'end.statExplored');
      startsWith('end-stat-distance', 'end.statDistance');
      startsWith('end-score-total', 'end.score');
      assert.equal(digits(app.el('end-score-total').textContent), total);
      assert.ok(app.el('end-score-difficulty').textContent.includes(difficulty));
      startsWith('end-score-time', 'end.scoreDetailTime');
      assert.equal(app.el('end-score-rank').textContent, ja['end.scoreRankFirst'].replace('{difficulty}', difficulty));
      assert.equal(app.el('end-top-title').textContent, ja['end.topTitle'].replace('{difficulty}', difficulty));
    } finally {
      setLocale('fr');
    }
  });

  test('rechargement : scores relus et affichés (ordre des niveaux, taille en face du score)', async () => {
    const app = await loadMain(jar);
    app.el('setup-back-button').dispatch('click'); // lien partagé : arrivée sur le choix du labyrinthe
    app.el('title-scores-button').dispatch('click');
    assert.equal(app.el('scores-screen').hidden, false);
    assert.equal(app.el('title-screen').hidden, true);
    const rows = app.rows(DEFAULT_DIFFICULTY);
    assert.equal(rows.length, 1);
    const stored = escapeTable(jar.value.split('=')[1])[DEFAULT_DIFFICULTY][0];
    assert.equal(rows[0][0], '1');
    assert.equal(digits(rows[0][1]), stored.score);
    assert.equal(rows[0][2], `${SIZE} × ${SIZE}`);
    for (const d of ['easy', 'nightmare'].filter((x) => x !== DEFAULT_DIFFICULTY)) {
      assert.deepEqual(app.rows(d), [[fr['scores.empty']]]);
    }
    // Ordre des tableaux dans la page : Cauchemar, Normal, Facile.
    const order = ['nightmare', 'normal', 'easy'].map((d) => html.indexOf(`scores-body-${d}`));
    assert.deepEqual([...order].sort((a, b) => a - b), order);
    assert.equal(jar.writes.length, 1, 'aucune écriture en dehors d\'une victoire');
    // Retour : Échap puis bouton.
    app.key('Escape');
    assert.equal(app.el('scores-screen').hidden, true);
    assert.equal(app.el('title-screen').hidden, false);
    app.el('title-scores-button').dispatch('click');
    app.el('scores-back-button').dispatch('click');
    assert.equal(app.el('title-screen').hidden, false);
  });

  test('deuxième victoire : top 5 trié, deux lignes au même niveau', async () => {
    const app = await loadMain(jar);
    app.winRound();
    const table = escapeTable(jar.value.split('=')[1]);
    assert.equal(table[DEFAULT_DIFFICULTY].length, 2);
    assert.ok(table[DEFAULT_DIFFICULTY][0].score >= table[DEFAULT_DIFFICULTY][1].score);
  });

  test('victoire en Fuite : scores de Chasse du cookie v3 conservés à l’identique', async () => {
    const hunt = '~E:7_4_4_2~N:3053_16_16_3.1920_16_16_1~X:';
    const own = freshJar(`${COOKIE_NAME}=v3~e:~n:999999_64_64~x:${hunt}`);
    const app = await loadMain(own);
    app.winRound();
    assert.equal(own.writes.length, 1);
    const text = own.value.split('=')[1];
    assert.ok(text.endsWith(hunt), text);
    assert.equal(escapeTable(text)[DEFAULT_DIFFICULTY].length, 2);
  });

  test('cookie corrompu : « Aucun score » partout, sans erreur ; remplacé à la victoire', async () => {
    const bad = freshJar(`other=1; ${COOKIE_NAME}=v2~e:0_8_8~n:<script>~x:`);
    const app = await loadMain(bad);
    app.el('setup-back-button').dispatch('click');
    app.el('title-scores-button').dispatch('click');
    for (const d of ['easy', 'normal', 'nightmare']) assert.deepEqual(app.rows(d), [[fr['scores.empty']]]);
    app.el('scores-back-button').dispatch('click');
    app.el('title-new-game-button').dispatch('click');
    app.winRound();
    assert.equal(bad.writes.length, 1);
    assert.ok(escapeTable(/labyrinthe_sombre_scores=([^;]+)/.exec(bad.value)[1]));
  });

  test('défaite : aucune écriture, #end-score masqué', async () => {
    const quiet = freshJar();
    const app = await loadMain(quiet);
    app.el('fps-enter-button').dispatch('click');
    let steps = 0;
    while (!app.endVisible() && steps < 6000) { app.step(); steps += 1; }
    assert.equal(app.endVisible(), true, 'joueur immobile jamais rattrapé');
    assert.equal(app.el('end-title').textContent, fr['end.lostTitle']);
    assert.equal(app.el('end-score').hidden, true);
    assert.equal(quiet.writes.length, 0);
  });
});

// Plan docs/design/scores-overlay-victoire.md : top 5 sur l'écran de victoire (#end-top).
describe('overlay de victoire : meilleurs scores (plan scores-overlay-victoire)', () => {
  const GLOBALS_TOP = ['window', 'document', 'requestAnimationFrame', 'cancelAnimationFrame', 'Element',
    'location', 'navigator', 'crypto'];
  const savedTop = {};
  const DIFF_NAME = fr[`difficulty.${DEFAULT_DIFFICULTY}`];
  let S = 0;
  let d = 1;

  /** Cookie v2 (repris en Fuite) avec les scores du niveau jouable (ordre décroissant) et, en option, du niveau facile. */
  const jarWith = (normal, easy = []) => freshJar(
    `${COOKIE_NAME}=v2~e:${easy.map((s) => `${s}_${SIZE}_${SIZE}`).join('.')}` +
    `~n:${normal.map((s) => `${s}_${SIZE}_${SIZE}`).join('.')}~x:`,
  );
  const storedNormal = (jar) => escapeTable(/labyrinthe_sombre_scores=([^;]+)/.exec(jar.value)[1])[DEFAULT_DIFFICULTY];

  /** Lignes du tableau de victoire : rang, score, taille, surlignage, texte(s) sr-only. */
  const endRows = (app) => app.el('end-top-body').children.map((row) => ({
    rank: row.children[0].textContent,
    score: digits(row.children[1].textContent),
    size: row.children[2].textContent,
    current: row.classList.contains('is-current'),
    srOnly: row.children[0].children.filter((n) => n && n.className === 'sr-only').map((n) => n.textContent),
  }));
  const currentIndexes = (rows) => rows.flatMap((r, i) => (r.current ? [i] : []));

  before(async () => {
    for (const n of GLOBALS_TOP) savedTop[n] = Object.getOwnPropertyDescriptor(globalThis, n);
    const probe = freshJar();
    const app = await loadMain(probe);
    app.winRound();
    S = storedNormal(probe)[0].score;
    d = Math.max(1, Math.floor(S / 10));
  });
  after(() => {
    for (const n of GLOBALS_TOP) {
      if (savedTop[n]) Object.defineProperty(globalThis, n, savedTop[n]); else delete globalThis[n];
    }
  });

  test('stockage vide : une ligne en is-current, score final affiché sans décompte, titre au niveau joué', async () => {
    const jar = freshJar();
    const app = await loadMain(jar);
    app.winRound();
    const rows = endRows(app);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].current, true);
    assert.equal(rows[0].rank, '1');
    assert.equal(rows[0].score, storedNormal(jar)[0].score, 'score final dès l’ouverture');
    assert.deepEqual(rows[0].srOnly, [fr['end.topCurrent']]);
    assert.equal(app.el('end-top').hidden, false);
    assert.equal(app.el('end-top-title').textContent, fr['end.topTitle'].replace('{difficulty}', DIFF_NAME));
  });

  test('classée au milieu (3e) : ordre correct, seule la ligne rank - 1 surlignée', async () => {
    const app = await loadMain(jarWith([S + 2 * d, S + d, S - d, S - 2 * d]));
    app.winRound();
    const rows = endRows(app);
    assert.deepEqual(rows.map((r) => r.score), [S + 2 * d, S + d, S, S - d, S - 2 * d]);
    assert.deepEqual(currentIndexes(rows), [2]);
    assert.equal(rows[2].rank, '3');
    assert.deepEqual(rows[2].srOnly, [fr['end.topCurrent']]);
  });

  test('premier rang : seule la ligne 1 surlignée', async () => {
    const app = await loadMain(jarWith([S - d]));
    app.winRound();
    const rows = endRows(app);
    assert.deepEqual(rows.map((r) => r.score), [S, S - d]);
    assert.deepEqual(currentIndexes(rows), [0]);
  });

  test('cinquième rang : seule la ligne 5 surlignée, 5 lignes', async () => {
    const app = await loadMain(jarWith([S + 4, S + 3, S + 2, S + 1]));
    app.winRound();
    const rows = endRows(app);
    assert.equal(rows.length, 5);
    assert.deepEqual(rows.map((r) => r.score), [S + 4, S + 3, S + 2, S + 1, S]);
    assert.deepEqual(currentIndexes(rows), [4]);
    assert.equal(rows[4].rank, '5');
  });

  test('égalité avec un ancien score : l’ancien n’est pas surligné, le nouveau (après lui) l’est', async () => {
    const app = await loadMain(jarWith([S]));
    app.winRound();
    const rows = endRows(app);
    assert.deepEqual(rows.map((r) => r.score), [S, S]);
    assert.deepEqual(currentIndexes(rows), [1]);
    assert.equal(rows[0].current, false);
  });

  test('hors top 5 (égalité avec le 5e) : 5 lignes, aucune surlignée, aucun texte sr-only', async () => {
    const app = await loadMain(jarWith([S + 5, S + 4, S + 3, S + 2, S]));
    app.winRound();
    const rows = endRows(app);
    assert.equal(rows.length, 5);
    assert.deepEqual(currentIndexes(rows), []);
    assert.ok(rows.every((r) => r.srOnly.length === 0));
  });

  test('titre et lignes limités au niveau joué', async () => {
    const app = await loadMain(jarWith([S - d], [S + 1000, S + 999]));
    app.winRound();
    const rows = endRows(app);
    assert.deepEqual(rows.map((r) => r.score), [S, S - d]);
    assert.equal(app.el('end-top-title').textContent, fr['end.topTitle'].replace('{difficulty}', DIFF_NAME));
  });

  test('défaite : #end-top masqué', async () => {
    const quiet = freshJar();
    const app = await loadMain(quiet);
    app.el('fps-enter-button').dispatch('click');
    let steps = 0;
    while (!app.endVisible() && steps < 6000) { app.step(); steps += 1; }
    assert.equal(app.endVisible(), true, 'joueur immobile jamais rattrapé');
    assert.equal(app.el('end-top').hidden, true);
  });

  test('défaite après une victoire (Rejouer puis rattrapé) : #end-top masqué', async () => {
    const app = await loadMain(freshJar());
    app.winRound();
    assert.equal(app.el('end-top').hidden, false);
    app.el('replay-button').dispatch('click');
    let steps = 0;
    while (!app.endVisible() && steps < 6000) { app.step(); steps += 1; }
    assert.equal(app.endVisible(), true, 'joueur immobile jamais rattrapé');
    assert.equal(app.el('end-top').hidden, true);
  });

  test('retour du replay : même tableau, même surlignage, une seule écriture du cookie', async () => {
    const jar = freshJar();
    const app = await loadMain(jar);
    app.winRound();
    const before1 = endRows(app);
    const writes = jar.writes.length;
    app.el('end-replay-button').dispatch('click');
    app.el('replay-close-button').dispatch('click');
    assert.equal(app.el('end-top').hidden, false);
    assert.deepEqual(endRows(app), before1);
    assert.equal(jar.writes.length, writes, 'aucune écriture au retour du replay');
    assert.equal(storedNormal(jar).length, 1);
  });

  test('focus sur « Rejouer » à l’ouverture ; Rejouer puis nouvelle victoire : pas de lignes dupliquées', async () => {
    const jar = freshJar();
    const app = await loadMain(jar);
    let focus = 0;
    app.el('replay-button').focus = () => { focus += 1; };
    app.winRound();
    assert.equal(focus, 1, 'focus sur Rejouer une fois');
    app.el('replay-button').dispatch('click');
    app.winRound();
    const rows = endRows(app);
    assert.equal(rows.length, 2, 'deux victoires, deux lignes, pas de doublon');
    assert.deepEqual(currentIndexes(rows), [1]);
    assert.equal(storedNormal(jar).length, 2);
  });

  test('structure : #end-top après .end-buttons, aucun élément focalisable dans le tableau', () => {
    const start = html.indexOf('<table id="end-top"');
    const end = html.indexOf('</table>', start);
    assert.ok(start > 0 && end > start, 'table #end-top présente');
    assert.ok(html.indexOf('class="buttons end-buttons"') < start, 'après les boutons');
    assert.ok(html.indexOf('id="end-top-title"') > start && html.indexOf('id="end-top-body"') > start);
    const table = html.slice(start, end);
    assert.doesNotMatch(table, /<(button|a|input|select|textarea)\b|tabindex/);
    assert.match(table, /class="score-table end-top"/);
    assert.match(table, /<caption id="end-top-title"/);
  });

  test('styles : variable --color-highlight et règles .end-top / .is-current présentes', () => {
    const css = readFileSync(fileURLToPath(new URL('../../src/styles.css', import.meta.url)), 'utf8');
    assert.match(css, /--color-highlight:\s*#ffd84a/);
    assert.match(css, /\.end-top\b/);
    assert.match(css, /\.is-current\b/);
  });
});
