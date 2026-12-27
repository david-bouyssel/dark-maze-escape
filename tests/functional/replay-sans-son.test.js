// Replay sans bouton « Couper le son » (plan docs/design/replay-sans-son.md, T3) :
// main.js réel sous faux DOM permissif. Le bouton son est masqué pendant le replay et
// revient au retour à l'écran de fin (bouton ou Échap) ; son état et son libellé sont
// conservés ; la touche X reste inerte en replay.
import '../french-navigator.js';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { generateMaze } from '../../src/maze/maze.js';
import { toTileGrid } from '../../src/maze/grid.js';
import { findExit } from '../../src/game/exit.js';
import { shortestPath } from '../../src/game/pathfinding.js';
import { createRound, stepRound } from '../../src/game/round.js';
import { computeIntent, actionForCode } from '../../src/game/input.js';
import { DEFAULT_DIFFICULTY } from '../../src/game/difficulty.js';
import {
  createReplayRecording,
  recordReplaySample,
  finishReplay,
} from '../../src/game/replay.js';
import { fr } from '../../src/i18n/fr.js';

const FRAME_MS = 16;
const SIZE = 3;

/** Première graine gagnée par un parcours piloté (même méthode que replay-victoire.test.js). */
function findWinningRun() {
  for (let seed = 1; seed < 200; seed += 1) {
    const grid = toTileGrid(generateMaze({ width: SIZE, height: SIZE, seed }));
    const exit = findExit(grid);
    let round = createRound({ grid, seed, exit, difficulty: DEFAULT_DIFFICULTY });
    const recording = createReplayRecording();
    recordReplaySample(recording, round.stats.elapsed, round.player, round.monster, { force: true });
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
      recordReplaySample(recording, round.stats.elapsed, round.player, round.monster);
      dt = FRAME_MS / 1000;
    }
    if (round.state.status === 'won') return { seed, frames };
  }
  throw new Error('no winning seed');
}

const RUN = findWinningRun();

// --- Faux navigateur (permissif) ------------------------------------------------------

const context2d = new Proxy({}, {
  get(target, key) {
    if (key in target) return target[key];
    if (key === 'createImageData' || key === 'getImageData') {
      return (a, b, w = a, h = b) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
    }
    if (String(key).startsWith('create')) return () => ({ addColorStop() {} });
    return () => ({ width: 0 });
  },
});

function emitter() {
  const listeners = {};
  return {
    addEventListener(type, fn) { (listeners[type] ??= []).push(fn); },
    removeEventListener() {},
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
      hidden: false, value: '', textContent: '', className: '', focusCount: 0, attributes: {},
      width: 300, height: 200, clientWidth: 300, clientHeight: 200, style: {}, dataset: {},
      children: [], classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    });
  }

  getContext() { return context2d; }
  getBoundingClientRect() { return { width: 300, height: 200 }; }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) { return this.attributes[name] ?? null; }
  removeAttribute(name) { delete this.attributes[name]; }
  focus() { this.focusCount += 1; }
  blur() {}
  select() {}
  replaceChildren(...nodes) { this.children = nodes; }
  append(...nodes) { this.children.push(...nodes); }
  closest() { return this; }
  setPointerCapture() {}
  requestPointerLock() {}
}

function fakeNode() {
  const param = { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} };
  return {
    frequency: param, gain: param, Q: param, pan: param, onended: null,
    connect() {}, disconnect() {}, start() {}, stop() {},
  };
}

class FakeAudioContext {
  constructor() { this.currentTime = 0; this.destination = {}; }
  createOscillator() { return fakeNode(); }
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

// Éléments masqués au chargement (attribut hidden de index.html).
for (const id of ['end-replay-button', 'replay-controls', 'end-screen', 'pause-screen', 'victory-hint']) el(id).hidden = true;

await import('../../src/main.js');

function step() {
  now += FRAME_MS;
  const pending = [...frames.values()];
  frames.clear();
  for (const cb of pending) cb(now);
}

const key = (code, extra) => win.emit('keydown', { code, repeat: false, ...extra });
const endVisible = () => !el('end-screen').hidden;
const inReplay = () => !el('replay-controls').hidden;
const soundHidden = () => el('sound-toggle-button').hidden;
const soundLabel = () => el('sound-toggle-button').textContent;
const soundPressed = () => el('sound-toggle-button').attributes['aria-pressed'];
const MUTE_LABEL = fr['sound.mute'];
const UNMUTE_LABEL = fr['sound.unmute'];

/** Entre en FPS (ou rejoue), pilote jusqu'à la sortie, saute l'animation : écran de fin. */
function winRound() {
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
  if (!endVisible()) key('Escape'); // saute l'animation de victoire
  assert.equal(endVisible(), true, 'écran de fin après la victoire');
}

function openReplay() {
  el('end-replay-button').emit('click');
  assert.equal(inReplay(), true, '#replay-controls affiché');
  assert.equal(endVisible(), false, '#end-screen masqué');
}

describe('replay sans bouton « Couper le son »', () => {
  test('libellés du son présents dans fr.js', () => {
    assert.ok(MUTE_LABEL.startsWith('Couper le son'));
    assert.ok(UNMUTE_LABEL.startsWith('Rétablir le son'));
  });

  test('écran de fin après victoire : bouton son visible', () => {
    winRound();
    assert.equal(soundHidden(), false, 'bouton son visible sur l\'écran de fin');
  });

  test('« Revoir la partie » : bouton son masqué pendant le replay', () => {
    openReplay();
    assert.equal(soundHidden(), true, 'bouton son masqué en replay');
  });

  test('retour par « Quitter le replay » : bouton son visible', () => {
    el('replay-close-button').emit('click');
    assert.equal(endVisible(), true);
    assert.equal(soundHidden(), false, 'bouton son revenu');
    assert.equal(soundLabel(), MUTE_LABEL);
    assert.notEqual(soundPressed(), 'true', 'son non coupé');
  });

  test('retour par Échap : bouton son visible', () => {
    openReplay();
    assert.equal(soundHidden(), true);
    assert.equal(key('Escape').prevented, true);
    assert.equal(endVisible(), true);
    assert.equal(soundHidden(), false, 'bouton son revenu après Échap');
  });

  test('touche X en replay : libellé, aria-pressed et état du son inchangés', () => {
    openReplay();
    const before = { label: soundLabel(), pressed: soundPressed() };
    key('KeyX');
    assert.equal(soundLabel(), before.label, 'libellé inchangé');
    assert.equal(soundPressed(), before.pressed, 'aria-pressed inchangé');
    assert.equal(soundHidden(), true, 'bouton toujours masqué');
    key('Escape');
    assert.equal(endVisible(), true);
  });

  test('son coupé avant le replay : toujours coupé au retour, libellé « Rétablir le son »', () => {
    el('sound-toggle-button').emit('click');
    assert.equal(soundPressed(), 'true');
    assert.equal(soundLabel(), UNMUTE_LABEL);
    openReplay();
    assert.equal(soundHidden(), true);
    el('replay-close-button').emit('click');
    assert.equal(endVisible(), true);
    assert.equal(soundHidden(), false, 'bouton revenu');
    assert.equal(soundPressed(), 'true', 'toujours coupé');
    assert.equal(soundLabel(), UNMUTE_LABEL, 'libellé « Rétablir le son »');
  });

  test('après un aller-retour, X fonctionne de nouveau sur l\'écran de fin', () => {
    assert.equal(soundPressed(), 'true');
    key('KeyX');
    assert.equal(soundPressed(), 'false', 'X rétablit le son');
    assert.equal(soundLabel(), MUTE_LABEL);
    key('KeyX');
    assert.equal(soundPressed(), 'true', 'X coupe de nouveau');
  });

  test('« Rejouer » : visibilité du bouton son inchangée (visible en jeu)', () => {
    el('replay-button').emit('click');
    assert.equal(endVisible(), false);
    assert.equal(soundHidden(), false, 'bouton son visible en manche');
  });

  test('défaite : bouton son visible sur l\'écran de fin, masqué en replay', () => {
    for (let i = 0; i < 40000 && !endVisible(); i += 1) step();
    assert.equal(endVisible(), true, 'défaite atteinte');
    assert.equal(soundHidden(), false, 'bouton son visible après défaite');
    openReplay();
    assert.equal(soundHidden(), true, 'bouton son masqué en replay de défaite');
    el('replay-close-button').emit('click');
    assert.equal(soundHidden(), false, 'bouton son revenu après défaite');
  });
});
