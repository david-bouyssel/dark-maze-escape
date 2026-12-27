// Replay de la partie gagnée (plan docs/design/replay-victoire.md §4 et §6, fonctionnels) :
// 1. simulation stepRound jusqu'à la victoire + enregistrement, comme update() de main.js ;
// 2. main.js réel sous faux DOM permissif : bouton « Revoir la partie » après victoire
//    ou défaite (plan docs/design/replay-defaite.md), entrée / sortie du replay, Échap,
//    contrôles, « Rejouer » efface le replay.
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
  REPLAY,
  createReplayRecording,
  recordReplaySample,
  finishReplay,
  replaySampleAt,
} from '../../src/game/replay.js';
import { fr } from '../../src/i18n/fr.js';

const FRAME_MS = 16;
const SIZE = 3;

/** Première graine dont un parcours piloté gagne la manche ; enregistre comme main.js. */
function findWinningRun() {
  for (let seed = 1; seed < 200; seed += 1) {
    const grid = toTileGrid(generateMaze({ width: SIZE, height: SIZE, seed }));
    const exit = findExit(grid);
    let round = createRound({ grid, seed, exit, difficulty: DEFAULT_DIFFICULTY });
    const recording = createReplayRecording();
    recordReplaySample(recording, round.stats.elapsed, round.player, round.monster, { force: true });
    const timeline = [{ t: 0, player: round.player, monster: round.monster }];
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
      const before = recording.count;
      recordReplaySample(recording, round.stats.elapsed, round.player, round.monster);
      if (recording.count > before) {
        timeline.push({ t: round.stats.elapsed, player: round.player, monster: round.monster });
      }
      dt = FRAME_MS / 1000;
    }
    if (round.state.status === 'won') {
      recordReplaySample(recording, round.stats.elapsed, round.player, round.monster, { force: true });
      timeline.push({ t: round.stats.elapsed, player: round.player, monster: round.monster });
      return { seed, frames, exit, round, replay: finishReplay(recording), timeline };
    }
  }
  throw new Error('no winning seed');
}

const RUN = findWinningRun();
const near = (a, b, eps = 1e-4, msg) => assert.ok(Math.abs(a - b) <= eps, msg ?? `${a} != ${b}`);

describe('enregistrement d\'une manche gagnée (simulation stepRound)', () => {
  test('premier échantillon au départ, dernier dans la tuile de sortie', () => {
    const { replay, exit, round } = RUN;
    assert.ok(replay.count >= 2);
    const first = replaySampleAt(replay, 0);
    near(first.player.x, 1.5);
    near(first.player.y, 1.5);
    const last = replaySampleAt(replay, replay.duration);
    assert.equal(Math.floor(last.player.x), exit.tx);
    assert.equal(Math.floor(last.player.y), exit.ty);
    near(last.player.x, round.player.x);
    near(replay.duration, round.stats.elapsed, 1e-9);
  });

  test('positions du monstre et du joueur égales à la simulation aux mêmes instants', () => {
    const { replay, timeline } = RUN;
    assert.equal(timeline.length, replay.count);
    for (let i = 0; i < timeline.length; i += 1) {
      const s = replay.samples.subarray(i * REPLAY.stride, (i + 1) * REPLAY.stride);
      const { player, monster } = timeline[i];
      near(s[0], player.x); near(s[1], player.y);
      near(s[3], monster.x); near(s[4], monster.y);
    }
    // Lecture interpolée aux instants d'échantillonnage réguliers.
    for (let i = 1; i < timeline.length - 1; i += 1) {
      const at = replaySampleAt(replay, i * replay.interval);
      near(at.monster.x, timeline[i].monster.x, 1e-3);
      near(at.monster.y, timeline[i].monster.y, 1e-3);
    }
  });
});

/** Première graine dont un joueur immobile se fait attraper ; enregistre comme endRound(). */
function findLosingRun() {
  for (let seed = 1; seed < 200; seed += 1) {
    const grid = toTileGrid(generateMaze({ width: SIZE, height: SIZE, seed }));
    const exit = findExit(grid);
    let round = createRound({ grid, seed, exit, difficulty: DEFAULT_DIFFICULTY });
    const recording = createReplayRecording();
    recordReplaySample(recording, round.stats.elapsed, round.player, round.monster, { force: true });
    let dt = 0;
    for (let i = 0; i < 40000 && round.state.status === 'playing'; i += 1) {
      round = stepRound(round, computeIntent([], { alwaysRun: false }), dt, 0).round;
      recordReplaySample(recording, round.stats.elapsed, round.player, round.monster);
      dt = FRAME_MS / 1000;
    }
    if (round.state.status === 'lost') {
      recordReplaySample(recording, round.stats.elapsed, round.player, round.monster, { force: true });
      return { seed, round, replay: finishReplay(recording) };
    }
  }
  throw new Error('no losing seed');
}

const LOSING = findLosingRun();

describe('enregistrement d\'une manche perdue (simulation stepRound, joueur immobile)', () => {
  test('dernier échantillon : joueur et monstre au contact (<= 0,6 tuile), durée = manche', () => {
    const { replay, round } = LOSING;
    assert.equal(round.state.status, 'lost');
    assert.ok(replay.count >= 2);
    const last = replaySampleAt(replay, replay.duration);
    const gap = Math.hypot(last.player.x - last.monster.x, last.player.y - last.monster.y);
    assert.ok(gap <= 0.6, `écart joueur-monstre ${gap} tuile(s)`);
    near(replay.duration, round.stats.elapsed, 1e-9);
  });
});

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
const progress = () => Number(el('replay-progress').value) / Number(el('replay-progress').max ?? 1);
const TIME_RE = /^(\d+):(\d\d) \/ (\d+):(\d\d)$/;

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

describe('main.js : accès au replay', () => {
  test('textes du plan (fr.js)', () => {
    assert.equal(fr['end.replayGame'], 'Voir le film de la partie');
    assert.equal(fr['replay.close'], 'Quitter le replay');
    assert.equal(fr['replay.speed'], 'Vitesse ×{value}');
    assert.equal(fr['replay.time'], '{current} / {total}');
    assert.equal(fr['replay.titleLost'], 'Replay de ta défaite');
    assert.equal(fr['replay.title'], 'Replay de ta victoire');
  });

  test('après une victoire : « Revoir la partie » visible ; contrôles masqués', () => {
    winRound();
    assert.equal(el('end-replay-button').hidden, false);
    assert.equal(inReplay(), false);
  });

  test('entrée : lecture automatique ×1, libellé du canvas, temps et progression avancent', () => {
    openReplay();
    assert.equal(el('replay-play-button').attributes['aria-pressed'], 'true');
    assert.equal(el('replay-speed-button').textContent, 'Vitesse ×1');
    assert.equal(el('maze-canvas').attributes['aria-label'], fr['replay.canvasLabel']);
    assert.equal(el('fps-exit-button').hidden, true, 'bouton de sortie FPS masqué');
    assert.ok(frames.size > 0, 'boucle de lecture active');
    for (let i = 0; i < 30; i += 1) step();
    const m = TIME_RE.exec(el('replay-time').textContent);
    assert.ok(m, `format du temps : « ${el('replay-time').textContent} »`);
    assert.ok(progress() > 0, 'progression > 0');
  });

  test('vitesse : ×1 -> ×2 -> ×4 -> ×1', () => {
    const seen = [];
    for (let i = 0; i < 3; i += 1) {
      el('replay-speed-button').emit('click');
      seen.push(el('replay-speed-button').textContent);
    }
    assert.deepEqual(seen, ['Vitesse ×2', 'Vitesse ×4', 'Vitesse ×1']);
  });

  test('pause / lecture : aria-pressed et progression figée en pause', () => {
    el('replay-play-button').emit('click');
    assert.equal(el('replay-play-button').attributes['aria-pressed'], 'false');
    for (let i = 0; i < 3; i += 1) step();
    const frozen = el('replay-progress').value;
    for (let i = 0; i < 10; i += 1) step();
    assert.equal(el('replay-progress').value, frozen, 'pas d\'avance en pause');
    el('replay-play-button').emit('click');
    assert.equal(el('replay-play-button').attributes['aria-pressed'], 'true');
  });

  test('fin de lecture : temps « t / t », boucle arrêtée ; Recommencer repart de 0', () => {
    for (let i = 0; i < 5000 && frames.size > 0; i += 1) step();
    assert.equal(frames.size, 0, 'boucle arrêtée à la fin');
    const m = TIME_RE.exec(el('replay-time').textContent);
    assert.ok(m);
    assert.equal(`${m[1]}:${m[2]}`, `${m[3]}:${m[4]}`);
    near(progress(), 1, 1e-6);
    el('replay-restart-button').emit('click');
    step();
    assert.ok(progress() < 0.5, 'repart du début');
  });

  test('Échap : retour à l\'écran de fin, focus sur « Revoir la partie », boucle arrêtée', () => {
    const focus = el('end-replay-button').focusCount;
    assert.equal(key('Escape').prevented, true);
    assert.equal(inReplay(), false);
    assert.equal(endVisible(), true);
    assert.equal(el('end-replay-button').hidden, false);
    assert.equal(el('end-replay-button').focusCount, focus + 1);
    assert.equal(el('maze-canvas').attributes['aria-label'], fr['canvas.labelFps']);
    for (let i = 0; i < 3; i += 1) step();
    assert.equal(frames.size, 0);
  });

  test('« Retour au bilan » : même retour ; le replay reste disponible', () => {
    openReplay();
    for (let i = 0; i < 5; i += 1) step();
    el('replay-close-button').emit('click');
    assert.equal(inReplay(), false);
    assert.equal(endVisible(), true);
    for (let i = 0; i < 3; i += 1) step();
    assert.equal(frames.size, 0);
    openReplay();
    assert.equal(el('replay-speed-button').textContent, 'Vitesse ×1', 'nouvelle lecture à ×1');
    el('replay-close-button').emit('click');
  });

  test('blur pendant le replay : lecture en pause, sans écran de pause', () => {
    openReplay();
    step();
    win.emit('blur');
    assert.equal(el('replay-play-button').attributes['aria-pressed'], 'false');
    assert.equal(inReplay(), true);
    assert.equal(el('pause-screen').hidden, true);
    el('replay-close-button').emit('click');
    assert.equal(endVisible(), true);
  });

  test('bouton du haut : « Retour au plan » en fin de manche, « Quitter la partie » en jeu', () => {
    const exit = el('fps-exit-button');
    assert.equal(exit.textContent, fr['fps.exitOver']);
    assert.equal(exit.attributes['data-icon'], 'map');
    el('replay-button').emit('click');
    assert.equal(exit.textContent, fr['fps.exit']);
    assert.equal(exit.attributes['data-icon'], 'door');
    winRound();
    assert.equal(exit.textContent, fr['fps.exitOver']);
    openReplay();
    el('replay-close-button').emit('click');
  });

  test('« Rejouer » efface le replay : pendant la nouvelle manche, « Revoir la partie » sans effet', () => {
    el('replay-button').emit('click');
    assert.equal(endVisible(), false);
    el('end-replay-button').emit('click');
    assert.equal(inReplay(), false, 'pas de replay pendant la manche');
  });

  test('défaite : « Revoir la partie » visible, titre « Attrapé ! », score masqué', () => {
    // Immobile au départ : le monstre finit par attraper le joueur.
    for (let i = 0; i < 40000 && !endVisible(); i += 1) step();
    assert.equal(endVisible(), true, 'défaite atteinte');
    assert.equal(el('end-title').textContent, fr['end.lostTitle']);
    assert.equal(el('end-replay-button').hidden, false, 'replay visible après une défaite');
    assert.equal(el('end-score').hidden, true, 'pas de bloc de score après une défaite');
  });

  test('entrée défaite : titre « Replay de ta défaite », lecture ×1', () => {
    openReplay();
    assert.equal(el('replay-title').textContent, fr['replay.titleLost']);
    assert.equal(el('replay-play-button').attributes['aria-pressed'], 'true');
    assert.equal(el('replay-speed-button').textContent, 'Vitesse ×1');
  });

  test('fin de lecture défaite : temps « t / t », boucle arrêtée, progression complète', () => {
    for (let i = 0; i < 5000 && frames.size > 0; i += 1) step();
    assert.equal(frames.size, 0, 'boucle arrêtée à la fin');
    const m = TIME_RE.exec(el('replay-time').textContent);
    assert.ok(m, `format du temps : « ${el('replay-time').textContent} »`);
    assert.equal(`${m[1]}:${m[2]}`, `${m[3]}:${m[4]}`);
    near(progress(), 1, 1e-6);
  });

  test('Échap défaite : « Attrapé ! », score masqué, focus sur « Revoir la partie »', () => {
    openReplay();
    const focus = el('end-replay-button').focusCount;
    assert.equal(key('Escape').prevented, true);
    assert.equal(inReplay(), false);
    assert.equal(endVisible(), true);
    assert.equal(el('end-title').textContent, fr['end.lostTitle']);
    assert.equal(el('end-score').hidden, true, 'pas de score après une défaite');
    assert.equal(el('end-replay-button').focusCount, focus + 1);
    for (let i = 0; i < 3; i += 1) step();
    assert.equal(frames.size, 0);
  });

  test('« Retour au bilan » défaite : « Attrapé ! », score masqué, replay toujours disponible', () => {
    openReplay();
    for (let i = 0; i < 5; i += 1) step();
    el('replay-close-button').emit('click');
    assert.equal(inReplay(), false);
    assert.equal(endVisible(), true);
    assert.equal(el('end-title').textContent, fr['end.lostTitle']);
    assert.equal(el('end-score').hidden, true, 'pas de score après une défaite');
    assert.equal(el('end-replay-button').hidden, false);
    for (let i = 0; i < 3; i += 1) step();
    assert.equal(frames.size, 0);
  });

  test('victoire après la défaite : bouton présent, titre « Replay de ta victoire »', () => {
    winRound();
    assert.equal(el('end-replay-button').hidden, false);
    openReplay();
    assert.equal(el('replay-title').textContent, fr['replay.title']);
    el('replay-close-button').emit('click');
    assert.equal(endVisible(), true);
  });
});
