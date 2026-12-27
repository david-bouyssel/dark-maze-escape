// Sécurité de la victoire (plan docs/design/victoire-musique-animation.md §4.2) : entrées qui
// sautent l'animation, boucle arrêtée, un seul AudioContext, aucune fuite de nœuds, ni réseau
// ni stockage. Faux DOM autonome et permissif, main.js réel.
import '../french-navigator.js';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generateMaze } from '../../src/maze/maze.js';
import { toTileGrid } from '../../src/maze/grid.js';
import { findExit } from '../../src/game/exit.js';
import { shortestPath } from '../../src/game/pathfinding.js';
import { createRound, stepRound } from '../../src/game/round.js';
import { computeIntent, actionForCode } from '../../src/game/input.js';
import { DEFAULT_DIFFICULTY } from '../../src/game/difficulty.js';
import { VICTORY_SYNTH } from '../../src/audio/victory-music.js';
import { VICTORY_ANIMATION } from '../../src/render/victory-animation.js';
import { PALETTE } from '../../src/render/palette.js';
import { fr } from '../../src/i18n/fr.js';

const FRAME_MS = 16;
const SIZE = 3;

/** Première graine dont un parcours piloté gagne la manche (déterministe). */
function findWinningRun() {
  for (let seed = 1; seed < 200; seed += 1) {
    const grid = toTileGrid(generateMaze({ width: SIZE, height: SIZE, seed }));
    const exit = findExit(grid);
    let round = createRound({ grid, seed, exit, difficulty: DEFAULT_DIFFICULTY });
    const path = shortestPath(grid, 1, 1, exit.tx, exit.ty);
    let waypoint = 1;
    const frames = [];
    let dt = 0; // first frame of a game loop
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

// --- Faux navigateur --------------------------------------------------------

/** Journal des appels du contexte 2D pendant la dernière image (vidé à chaque step()). */
const ops = [];
const context2d = new Proxy({}, {
  get(target, key) {
    if (key in target) return target[key];
    if (key === 'createImageData' || key === 'getImageData') {
      return (a, b, w = a, h = b) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
    }
    if (String(key).startsWith('create')) {
      return () => {
        ops.push(String(key));
        return { addColorStop(offset, color) { ops.push(`stop:${color}`); } };
      };
    }
    return () => { ops.push(String(key)); return { width: 0 }; };
  },
});

function emitter() {
  const listeners = {};
  return {
    addEventListener(type, fn) { (listeners[type] ??= []).push(fn); },
    emit(type, event = {}) {
      const full = { preventDefault() { this.prevented = true; }, ...event };
      for (const fn of listeners[type] ?? []) fn(full);
      return full;
    },
  };
}

class FakeElement {
  constructor() {
    Object.assign(this, emitter(), {
      hidden: false, value: '', textContent: '', className: '', focusCount: 0,
      width: 300, height: 200, clientWidth: 300, clientHeight: 200, style: {}, dataset: {},
      children: [], classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    });
  }

  getContext() { return context2d; }
  getBoundingClientRect() { return { width: 300, height: 200 }; }
  setAttribute() {}
  focus() { this.focusCount += 1; }
  blur() {}
  select() {}
  replaceChildren(...nodes) { this.children = nodes; }
  append(...nodes) { this.children.push(...nodes); }
  closest() { return this; }
  setPointerCapture() {}
  requestPointerLock() { this.lockRequests = (this.lockRequests ?? 0) + 1; }
}

const audio = { contexts: 0, oscillators: [], nodes: [] };

function fakeNode() {
  const param = { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} };
  const node = {
    frequency: param, gain: param, Q: param, pan: param, onended: null, disconnected: false,
    connect() {}, disconnect() { this.disconnected = true; }, start() {}, stop() {},
  };
  audio.nodes.push(node);
  return node;
}

class FakeAudioContext {
  constructor() {
    audio.contexts += 1;
    this.currentTime = 0;
    this.destination = {};
  }

  createOscillator() {
    const osc = fakeNode();
    audio.oscillators.push(osc);
    return osc;
  }

  createGain() { return fakeNode(); }
  createBiquadFilter() { return fakeNode(); }
  createStereoPanner() { return fakeNode(); }
  resume() { return Promise.resolve(); }
  suspend() { return Promise.resolve(); }
}

const elements = new Map();
const el = (id) => {
  if (!elements.has(id)) elements.set(id, new FakeElement());
  return elements.get(id);
};
const frames = new Map();
let nextFrame = 1;
let now = 0;

const doc = {
  ...emitter(),
  hidden: false,
  title: '',
  body: new FakeElement(),
  getElementById: el,
  querySelectorAll: () => [],
  createElement: () => new FakeElement(),
};
const win = { ...emitter(), AudioContext: FakeAudioContext, devicePixelRatio: 1 };

Object.assign(globalThis, {
  document: doc,
  window: win,
  Element: FakeElement,
  location: { search: `?seed=${RUN.seed}&w=${SIZE}&h=${SIZE}`, href: 'http://127.0.0.1/' },
  requestAnimationFrame: (cb) => { frames.set(nextFrame, cb); return nextFrame++; },
  cancelAnimationFrame: (id) => { frames.delete(id); },
});

await import('../../src/main.js');

function step() {
  ops.length = 0;
  now += FRAME_MS;
  const pending = [...frames.values()];
  frames.clear();
  for (const cb of pending) cb(now);
}

const key = (code, extra) => win.emit('keydown', { code, repeat: false, ...extra });
const endVisible = () => !el('end-screen').hidden;

/** Entre en FPS (ou rejoue) et pilote jusqu'à la sortie (dernière image : la victoire). */
function driveToExit() {
  if (endVisible()) el('replay-button').emit('click');
  else el('fps-enter-button').emit('click');
  let held = [];
  for (const keys of RUN.frames) {
    for (const code of held) if (!keys.includes(code)) win.emit('keyup', { code });
    for (const code of keys) if (!held.includes(code)) key(code);
    held = keys;
    step();
  }
  for (const code of held) win.emit('keyup', { code });
}

/** Entre en FPS (ou rejoue) et pilote jusqu'à la sortie : l'animation commence. */
function win_() {
  driveToExit();
  assert.equal(el('victory-hint').hidden, false, 'animation en cours');
  assert.equal(endVisible(), false);
}

/** Images couvrant le décompte du score (T6, SCORE.countUpDuration) lancé à l'écran de fin. */
const SCORE_STEPS = Math.ceil((1.2 * 1000) / FRAME_MS) + 5;

function assertSkipped() {
  assert.equal(endVisible(), true);
  assert.equal(el('victory-hint').hidden, true);
  assert.equal(el('pause-screen').hidden, true);
  for (let i = 0; i < SCORE_STEPS; i += 1) step();
  assert.equal(frames.size, 0, 'aucune boucle active');
}

describe('saut de l\'animation de victoire', () => {
  test('touches non liées, raccourcis navigateur et auto-répétition : ignorés', () => {
    win_();
    for (const event of [
      key('Enter'), key('Tab'), key('Space'), key('__proto__'), key('constructor'),
      key('KeyP', { ctrlKey: true }), key('ArrowUp', { metaKey: true }), key('KeyP', { altKey: true }),
    ]) {
      assert.notEqual(event.prevented, true);
    }
    assert.equal(key('ArrowUp', { repeat: true }).prevented, true);
    assert.equal(endVisible(), false);
  });

  test('Échap : écran de fin une seule fois, on reste en FPS', () => {
    const before = el('replay-button').focusCount;
    assert.equal(key('Escape').prevented, true);
    assertSkipped();
    assert.equal(el('fps-exit-button').hidden, false);
    win.emit('blur');
    el('maze-canvas').emit('click');
    assert.equal(el('replay-button').focusCount, before + 1);
  });

  test('clic : saut sans prise du pointeur', () => {
    win_();
    el('maze-canvas').emit('click', { pointerType: 'mouse' });
    assertSkipped();
    assert.equal(el('maze-canvas').lockRequests ?? 0, 0);
  });

  test('bouton tactile : saut', () => {
    win_();
    const button = new FakeElement();
    button.dataset.action = 'forward';
    el('touch-pad-move').emit('pointerdown', { target: button, pointerId: 1 });
    assertSkipped();
  });

  test('blur et page cachée : saut sans pause', () => {
    win_();
    win.emit('blur');
    assertSkipped();
    win_();
    doc.hidden = true;
    doc.emit('visibilitychange');
    assertSkipped();
    doc.hidden = false;
    doc.emit('visibilitychange');
  });

  test('sortie FPS pendant l\'animation : boucle arrêtée, pas d\'écran de fin', () => {
    win_();
    el('fps-exit-button').emit('click');
    step();
    assert.equal(frames.size, 0);
    assert.equal(endVisible(), false);
    assert.equal(el('victory-hint').hidden, true);
  });
});

describe('audio et surface', () => {
  test('plusieurs victoires : un seul AudioContext, tous les nœuds déconnectés', () => {
    const before = audio.oscillators.length;
    win_();
    assert.ok(audio.oscillators.length - before >= VICTORY_SYNTH.notes.length);
    key('ArrowUp');
    assert.equal(audio.contexts, 1);
    for (const osc of audio.oscillators) osc.onended?.();
    assert.equal(audio.nodes.filter((n) => !n.disconnected).length, 0);
  });

  test('nouveaux modules : ni réseau, ni stockage, ni log, ni contexte audio propre', () => {
    for (const file of [
      'audio/victory-music.js', 'render/victory-animation.js', 'render/victory-renderer.js',
    ]) {
      const source = readFileSync(new URL(`../../src/${file}`, import.meta.url), 'utf8');
      assert.doesNotMatch(
        source,
        /fetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|https?:|localStorage|sessionStorage|indexedDB|document\.cookie|console\.|AudioContext\s*\(|innerHTML|\beval\s*\(/,
        file,
      );
    }
  });
});

// --- Déroulé fonctionnel (plan §4.1, §4.2 et §6, tests fonctionnels) ------------------------

/** Couleur du halo doré telle que l'écrit le renderer (préfixe rgba sans alpha). */
const GLOW_RGB = (() => {
  const n = Number.parseInt(PALETTE.victoryGlow.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255},`;
})();
const isGlowStop = (op) => op.startsWith('stop:') && op.slice(5).replace(/\s+/g, ' ').startsWith(GLOW_RGB);
const captionText = () => el('sound-captions').children.map((c) => c.textContent).join(' ');
const ANIMATION_STEPS = Math.ceil((VICTORY_ANIMATION.duration * 1000) / FRAME_MS);

describe('déroulé de la victoire', () => {
  test('écran de fin masqué pendant l\'animation, affiché après 2,4 s, on reste en FPS', () => {
    win_();
    assert.match(captionText(), /fanfare de victoire/, 'légende captions.victory');
    assert.equal(captionText().includes(fr['captions.victory']), true);
    let shownAt = -1;
    for (let i = 1; i <= ANIMATION_STEPS + 10; i += 1) {
      step();
      if (endVisible()) { shownAt = i; break; }
      assert.equal(el('victory-hint').hidden, false, `indice masqué à l'image ${i}`);
    }
    assert.ok(shownAt >= ANIMATION_STEPS - 3, `écran de fin trop tôt (image ${shownAt})`);
    assert.ok(shownAt > 0, 'écran de fin jamais affiché');
    assert.equal(el('end-title').textContent, fr['end.wonTitle']);
    assert.equal(el('victory-hint').hidden, true);
    assert.equal(el('fps-exit-button').hidden, false, 'toujours en FPS');
    for (let i = 0; i < SCORE_STEPS; i += 1) step();
    assert.equal(frames.size, 0, 'aucune boucle active après l\'animation et le décompte');
  });

  test('pendant l\'animation, le halo doré est dessiné par-dessus la vue FPS', () => {
    win_();
    for (let i = 0; i < 50; i += 1) step(); // ~0,8 s
    assert.equal(endVisible(), false);
    const lastGlow = ops.findLastIndex(isGlowStop);
    assert.ok(lastGlow >= 0, 'aucun halo doré');
    assert.ok(ops.includes('createLinearGradient'), 'vue FPS non dessinée sous le halo');
    assert.ok(ops.lastIndexOf('createLinearGradient') < lastGlow, 'vue FPS dessinée après le halo');
    key('ArrowUp');
    assertSkipped();
  });

  test('ArrowUp à 0,3 s : écran de fin immédiat, on reste en FPS', () => {
    win_();
    for (let i = 0; i < 18; i += 1) step();
    assert.equal(endVisible(), false);
    assert.equal(key('ArrowUp').prevented, true);
    assertSkipped();
    assert.equal(el('fps-exit-button').hidden, false);
    assert.equal(el('end-title').textContent, fr['end.wonTitle']);
  });

  test('« Rejouer » après une victoire : animation arrêtée, une seule boucle (la partie)', () => {
    win_();
    key('ArrowUp');
    assert.equal(endVisible(), true);
    el('replay-button').emit('click');
    assert.equal(endVisible(), false);
    assert.equal(el('victory-hint').hidden, true);
    for (let i = 0; i < 5; i += 1) {
      step();
      assert.equal(frames.size, 1, 'une seule boucle d\'animation active');
    }
    assert.equal(endVisible(), false, 'nouvelle manche en cours');
    assert.equal(el('victory-hint').hidden, true);
  });

  test('« Rejouer » pendant que la fanfare joue : aucune légende de victoire résiduelle', () => {
    win_();
    key('ArrowUp');
    el('replay-button').emit('click');
    step();
    assert.doesNotMatch(captionText(), /fanfare de victoire/);
  });
});

describe('prefers-reduced-motion', () => {
  test('écran de fin sans attendre ; image dorée non écrasée par le render() de la boucle de jeu', () => {
    const queries = [];
    win.matchMedia = (query) => { queries.push(query); return { matches: true }; };
    try {
      driveToExit();
      // Écran de fin dans la même image que la victoire.
      assert.equal(endVisible(), true);
      assert.equal(el('victory-hint').hidden, true);
      assert.ok(queries.includes('(prefers-reduced-motion: reduce)'));
      // Non-régression : la dernière chose dessinée dans l'image de la victoire est le halo
      // doré ; render() de gameLoop (après update()) ne redessine pas la vue FPS par-dessus.
      const lastGlow = ops.findLastIndex(isGlowStop);
      assert.ok(lastGlow >= 0, 'aucune image dorée');
      assert.ok(ops.includes('createLinearGradient'), 'vue FPS non dessinée sous l\'image dorée');
      assert.ok(ops.lastIndexOf('createLinearGradient') < lastGlow, 'image dorée écrasée par la vue FPS');
      for (let i = 0; i < 3; i += 1) step();
      assert.equal(frames.size, 0, 'aucune boucle active');
      assert.equal(ops.length, 0, 'rien n\'est redessiné après l\'image dorée');
    } finally {
      delete win.matchMedia;
    }
  });

  test('matchMedia qui lève ou matches faux : animation normale', () => {
    for (const impl of [() => { throw new Error('x'); }, () => ({ matches: false })]) {
      win.matchMedia = impl;
      try {
        win_();
        assert.equal(endVisible(), false);
        key('ArrowUp');
        assertSkipped();
      } finally {
        delete win.matchMedia;
      }
    }
  });
});

describe('défaite : inchangée', () => {
  test('écran de fin immédiat, aucune animation, sluuurp (voix filtrées)', () => {
    let filters = 0;
    const original = FakeAudioContext.prototype.createBiquadFilter;
    FakeAudioContext.prototype.createBiquadFilter = function createBiquadFilter() {
      filters += 1;
      return original.call(this);
    };
    try {
      if (endVisible()) el('replay-button').emit('click');
      else el('fps-enter-button').emit('click');
      let steps = 0;
      while (!endVisible() && steps < 6000) {
        step();
        steps += 1;
        assert.equal(el('victory-hint').hidden, true, 'animation en défaite');
      }
      assert.equal(endVisible(), true, 'joueur immobile jamais rattrapé');
      assert.equal(el('end-title').textContent, fr['end.lostTitle']);
      assert.ok(filters >= 1, 'sluuurp non joué');
      assert.doesNotMatch(captionText(), /fanfare de victoire/);
      for (let i = 0; i < 3; i += 1) step();
      assert.equal(frames.size, 0, 'aucune boucle active');
    } finally {
      FakeAudioContext.prototype.createBiquadFilter = original;
    }
  });
});
