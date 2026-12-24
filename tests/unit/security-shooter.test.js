// Tests de sécurité de la version Chasse (version-tir, testeur-securite) : modules purs
// (game-variant.js, projectile.js, shooter-round.js, shooter-sounds.js, sprites du tir et de
// l'explosion) sans DOM, réseau, stockage ni log ; entrées hostiles rejetées ; ressources
// bornées sous une rafale de tirs ; nouveaux sons du lecteur monster-audio.js robustes face
// à un contexte audio hostile (gains plafonnés, rafales limitées, aucune voix orpheline).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  GAME_VARIANT, GAME_VARIANT_IDS, MONSTER_COUNT, isGameVariant, isMonsterCount,
} from '../../src/game/game-variant.js';
import { SHOT } from '../../src/game/projectile.js';
import { createShooterRound, stepShooterRound } from '../../src/game/shooter-round.js';
import {
  EXPLOSION_SOUND, RESPAWN_SOUND, SHOT_SOUND,
  explosionGain, explosionSchedule, respawnSchedule, selectExplosionGain, selectLoudestEvent,
  selectRespawnGain, selectShotGain, shotSchedule,
} from '../../src/audio/shooter-sounds.js';
import { MONSTER_AUDIO_STATE, createMonsterAudio } from '../../src/audio/monster-audio.js';
import { generateMaze } from '../../src/maze/maze.js';
import { toTileGrid } from '../../src/maze/grid.js';
import { findExit } from '../../src/game/exit.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.resolve(here, '../../src');
const protoSnapshot = () => Object.getOwnPropertyNames(Object.prototype).sort().join(',');
const HOSTILE = [undefined, null, NaN, Infinity, -Infinity, -1, 0, 1.5, 6, 1e308, '1', '3', 'shooter ',
  'SHOOTER', '__proto__', 'constructor', 'toString', {}, [], [3], true, 3n, Symbol('x'),
  { valueOf: () => 3 }, new Number(3), new String('shooter'), () => 'shooter'];

function stripComments(code) {
  return code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\\])\/\/.*$/gm, '$1');
}

describe('sécurité statique : nouveaux modules de la Chasse', () => {
  const PURE = ['game/game-variant.js', 'game/projectile.js', 'game/shooter-round.js',
    'audio/shooter-sounds.js', 'render/shot-sprite.js', 'render/explosion-sprite.js'];
  const FORBIDDEN = [
    ['DOM', /\b(document|window|navigator|location|history)\b/],
    ['réseau', /\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts)\b|\bimport\s*\(/],
    ['stockage', /\b(localStorage|sessionStorage|indexedDB|caches|cookie)\b/],
    ['log', /\bconsole\s*\./],
    ['exécution dynamique', /\beval\s*\(|\bnew\s+Function\b|\bFunction\s*\(|innerHTML|outerHTML|insertAdjacentHTML/],
    ['Web Audio', /\b(AudioContext|webkitAudioContext|createOscillator|createBuffer|decodeAudioData)\b/],
    ['hasard non graine', /\bMath\.random\b|\bDate\.now\b|\bperformance\.now\b/],
  ];
  for (const rel of PURE) {
    test(`${rel} : pur (ni DOM, réseau, stockage, log, eval, Web Audio, hasard)`, () => {
      const code = stripComments(readFileSync(path.join(srcDir, rel), 'utf8'));
      const hits = FORBIDDEN.filter(([, pattern]) => pattern.test(code)).map(([label]) => label);
      assert.deepEqual(hits, [], `${rel} : ${hits.join(', ')}`);
    });
  }

  test('main.js : un seul appel à recordScore, gardé par la victoire ; monstres pris dans la manche', () => {
    const code = stripComments(readFileSync(path.join(srcDir, 'main.js'), 'utf8'));
    const calls = code.match(/(?<!function\s)recordScore\(\)/g) ?? [];
    assert.equal(calls.length, 1, 'un seul site d\'appel de recordScore()');
    assert.match(code, /lastScore\s*=\s*won\s*\?\s*recordScore\(\)\s*:\s*null/,
      'recordScore() doit rester gardé par won');
    const start = code.indexOf('function recordScore');
    const body = code.slice(start, code.indexOf('\nfunction ', start + 1));
    assert.match(body, /shooter\s*=\s*isShooterRound\(round\)/, 'version prise dans la manche');
    assert.match(body, /shooter\s*\?\s*round\.killsRequired\s*:\s*null/, 'monstres pris dans la manche');
    assert.doesNotMatch(body, /Input\b|\.value\b|currentVariant|isShooterVariant|getElementById/,
      'valeur du formulaire ou de l\'interface dans le score');
    assert.equal((code.match(/scoreStore\.save\(/g) ?? []).length, 1, 'une seule écriture des scores');
    assert.equal((body.match(/scoreStore\.save\(/g) ?? []).length, 1, 'écriture hors de recordScore()');
  });

  test('main.js : écouteurs de tir sur document limités à mousedown/mouseup, sans capture ni passive forcés', () => {
    const code = stripComments(readFileSync(path.join(srcDir, 'main.js'), 'utf8'));
    const docListeners = [...code.matchAll(/document\.addEventListener\(\s*'([a-z]+)'/g)].map((m) => m[1]).sort();
    assert.deepEqual(docListeners,
      ['mousedown', 'mousemove', 'mouseup', 'pointerlockchange', 'pointerlockerror', 'visibilitychange']);
    for (const type of ['wheel', 'contextmenu', 'auxclick', 'dblclick', 'beforeunload', 'message', 'storage']) {
      assert.ok(!new RegExp(`(document|window)\\.addEventListener\\(\\s*'${type}'`).test(code), type);
    }
  });
});

describe('game-variant.js : liste blanche stricte', () => {
  test('constantes gelées, identifiants du contrat de lien inchangés', () => {
    assert.ok(Object.isFrozen(GAME_VARIANT));
    assert.ok(Object.isFrozen(GAME_VARIANT_IDS));
    assert.ok(Object.isFrozen(MONSTER_COUNT));
    assert.deepEqual([...GAME_VARIANT_IDS], ['escape', 'shooter']);
    assert.deepEqual({ ...MONSTER_COUNT }, { min: 1, max: 5, default: 1 });
  });

  test('isGameVariant / isMonsterCount : valeurs hostiles -> false, jamais d\'exception', () => {
    const before = protoSnapshot();
    for (const value of HOSTILE) {
      assert.equal(isGameVariant(value), false, String(typeof value));
      let ok;
      assert.doesNotThrow(() => { ok = isMonsterCount(value); });
      if (value !== 1.5 && value !== 6 && value !== 0 && value !== -1) {
        assert.equal(ok, false, `isMonsterCount(${typeof value})`);
      }
    }
    for (const value of [0, -1, 1.5, 6, 5.0000001]) assert.equal(isMonsterCount(value), false, String(value));
    for (let n = 1; n <= 5; n++) assert.equal(isMonsterCount(n), true);
    assert.equal(isGameVariant('escape'), true);
    assert.equal(isGameVariant('shooter'), true);
    assert.equal(protoSnapshot(), before);
  });
});

describe('shooter-round.js : entrées hostiles et ressources bornées', () => {
  const maze = generateMaze({ width: 8, height: 8, seed: 7 });
  const grid = toTileGrid(maze);
  const exit = findExit(grid);
  const base = { grid, seed: 7, exit, difficulty: 'normal' };
  const idle = { forward: 0, strafe: 0, turn: 0, run: false };

  test('monsterCount hostile : RangeError (jamais de coercition ni de manche géante)', () => {
    for (const monsterCount of [0, 6, -1, 2.5, NaN, Infinity, 1e9, '3', null, undefined, {}, [3],
      { valueOf: () => 3 }, new Number(3), 3n]) {
      assert.throws(() => createShooterRound({ ...base, monsterCount }), RangeError, String(monsterCount));
    }
    assert.throws(() => createShooterRound({ ...base, monsterCount: 2, difficulty: '__proto__' }));
  });

  test('rafale de tirs (fire à chaque image) : boules et explosions bornées, manche gelée', () => {
    let round = createShooterRound({ ...base, monsterCount: 5 });
    let maxProjectiles = 0;
    let maxExplosions = 0;
    let shots = 0;
    for (let i = 0; i < 6000 && round.state.status === 'playing'; i++) {
      const step = stepShooterRound(round, idle, 1 / 60, 0.05, true);
      round = step.round;
      shots += step.events.filter((e) => e.type === 'shot').length;
      maxProjectiles = Math.max(maxProjectiles, round.projectiles.length);
      maxExplosions = Math.max(maxExplosions, round.explosions.length);
      assert.ok(Object.isFrozen(round) && Object.isFrozen(round.projectiles));
      assert.ok(Number.isFinite(round.player.x) && Number.isFinite(round.player.y));
    }
    assert.ok(shots > 0, 'le tir reste fonctionnel');
    assert.ok(maxProjectiles <= SHOT.maxProjectiles, `boules : ${maxProjectiles}`);
    assert.ok(maxExplosions <= 5, `explosions simultanées : ${maxExplosions}`);
  });

  test('cadence : au plus un tir par settings.fireCooldown, même avec un dt minuscule en rafale', () => {
    let round = createShooterRound({ ...base, monsterCount: 1 });
    let shots = 0;
    for (let i = 0; i < 1000; i++) {
      const step = stepShooterRound(round, idle, 0.001, 0, true);
      round = step.round;
      shots += step.events.filter((e) => e.type === 'shot').length;
      if (round.state.status !== 'playing') break;
    }
    assert.ok(shots <= Math.floor(1 / round.settings.fireCooldown) + 1, `tirs en 1 s : ${shots}`);
  });

  test('fire non booléen (truthy forgé) : aucun tir', () => {
    for (const fire of [1, 'true', {}, [], 'fire', new Boolean(true), () => true]) {
      const round = createShooterRound({ ...base, monsterCount: 1 });
      const step = stepShooterRound(round, idle, 1 / 60, 0, fire);
      assert.equal(step.round.projectiles.length, 0, String(fire));
      assert.equal(step.events.some((e) => e.type === 'shot'), false);
    }
  });

  test('manche forgée (objet quelconque, prototype) : TypeError', () => {
    for (const forged of [null, {}, { variant: 'shooter' }, JSON.parse('{"__proto__":{"variant":"shooter"}}'), 'shooter']) {
      assert.throws(() => stepShooterRound(forged, idle, 0.016, 0, true), TypeError);
    }
    assert.equal(({}).variant, undefined);
  });
});

describe('shooter-sounds.js : gains bornés, entrées hostiles', () => {
  test('constantes gelées', () => {
    for (const c of [SHOT_SOUND, EXPLOSION_SOUND, RESPAWN_SOUND, SHOT_SOUND.components,
      EXPLOSION_SOUND.voices, EXPLOSION_SOUND.filter]) {
      assert.ok(Object.isFrozen(c));
    }
  });

  test('explosionGain : borné dans [minGain, maxGain], NaN / non nombre / négatif rejetés', () => {
    for (const d of [0, 1, 2, 36, 1e6, 1e308, Infinity]) {
      const g = explosionGain(d);
      assert.ok(g >= EXPLOSION_SOUND.minGain && g <= EXPLOSION_SOUND.maxGain, `${d} -> ${g}`);
    }
    for (const d of [NaN, '3', null, undefined, {}, 3n]) assert.throws(() => explosionGain(d), TypeError, String(d));
    for (const d of [-1, -Infinity]) assert.throws(() => explosionGain(d), RangeError);
  });

  test('select* : listes non tableau ou éléments non objet rejetés ; types forgés ignorés', () => {
    const before = protoSnapshot();
    for (const select of [selectShotGain, selectRespawnGain, selectExplosionGain]) {
      for (const bad of [null, undefined, 'shot', {}, { length: 1, 0: { type: 'shot' } }]) {
        assert.throws(() => select(bad), TypeError);
      }
      for (const bad of [[null], ['shot'], [1]]) assert.throws(() => select(bad), TypeError);
      const forged = [{ type: 'SHOT' }, { type: 'shot ' }, { type: ['shot'] }, { type: { toString: () => 'shot' } },
        JSON.parse('{"__proto__":{"type":"shot"}}'), Object.create({ type: 'explosion', pathDistance: 0 })];
      assert.ok(select(forged) === 0 || select === selectExplosionGain, select.name);
    }
    assert.equal(protoSnapshot(), before);
    assert.throws(() => selectLoudestEvent([], 'x'), TypeError);
    assert.throws(() => selectLoudestEvent('x', selectShotGain), TypeError);
  });

  test('liste énorme : gains bornés, traitement rapide', () => {
    const events = [];
    for (let i = 0; i < 50_000; i++) {
      events.push({ type: 'explosion', pathDistance: i % 40 }, { type: 'shot' }, { type: 'respawn' });
    }
    const start = performance.now();
    assert.equal(selectShotGain(events), SHOT_SOUND.gain);
    assert.equal(selectRespawnGain(events), RESPAWN_SOUND.gain);
    assert.ok(selectExplosionGain(events) <= EXPLOSION_SOUND.maxGain);
    assert.notEqual(selectLoudestEvent(events, selectExplosionGain), null);
    assert.ok(performance.now() - start < 2000);
  });

  test('partitions : temps ou gain hostiles rejetés ; sorties gelées et finies', () => {
    for (const [schedule, gain] of [[shotSchedule, 0.3], [explosionSchedule, 0.5], [respawnSchedule, 0.3]]) {
      for (const t of [NaN, Infinity, '1', null]) assert.throws(() => schedule(t, gain), TypeError, `${schedule.name} t=${t}`);
      assert.throws(() => schedule(-1, gain), RangeError);
      for (const g of [NaN, Infinity, '0.5']) assert.throws(() => schedule(0, g), TypeError, `${schedule.name} g=${g}`);
      for (const g of [-0.1, 1.5]) assert.throws(() => schedule(0, g), RangeError, `${schedule.name} g=${g}`);
      const voices = schedule(10, gain);
      assert.ok(Object.isFrozen(voices) && voices.length > 0);
      assert.ok(voices.length <= 4, `${schedule.name} : ${voices.length} voix`);
      const walk = (value, where) => {
        if (typeof value === 'number') assert.ok(Number.isFinite(value), `${schedule.name} ${where}`);
        else if (value !== null && typeof value === 'object') {
          assert.ok(Object.isFrozen(value), `${schedule.name} ${where} gelé`);
          for (const [k, v] of Object.entries(value)) walk(v, `${where}.${k}`);
        }
      };
      walk(voices, 'voices');
    }
  });
});

// --- Lecteur audio : nouveaux sons face à un contexte hostile ------------------------

function fakeParam(log, name) {
  return new Proxy({}, { get: (_, method) => (...args) => { log.push([name, String(method), ...args]); } });
}

function fakeAudioContext({ faults = {} } = {}) {
  const log = [];
  const oscillators = [];
  const panners = [];
  const ctx = {
    log, oscillators, panners, currentTime: 0, destination: {},
    resume: () => Promise.resolve(),
    suspend: () => Promise.resolve(),
    createOscillator() {
      if (faults.createOscillator === 'throw') throw new Error('osc');
      if (faults.createOscillatorAfter !== undefined && oscillators.length >= faults.createOscillatorAfter) {
        throw new Error('osc quota');
      }
      const osc = {
        started: 0, stopped: 0, disconnected: 0, onended: null, type: null,
        frequency: fakeParam(log, 'osc.frequency'), detune: fakeParam(log, 'osc.detune'),
        connect() { if (faults.connect === 'throw') throw new Error('connect'); },
        disconnect() { osc.disconnected++; },
        start() { osc.started++; },
        stop() { osc.stopped++; if (faults.stop === 'throw') throw new Error('stop'); },
      };
      oscillators.push(osc);
      return osc;
    },
    createGain() {
      if (faults.createGain === 'throw') throw new Error('gain');
      return { gain: fakeParam(log, 'env.gain'), connect() {}, disconnect() {} };
    },
    createBiquadFilter() {
      return {
        Q: fakeParam(log, 'filter.Q'), frequency: fakeParam(log, 'filter.frequency'),
        connect() {}, disconnect() {},
      };
    },
    createStereoPanner() {
      const panner = { pan: fakeParam(log, 'pan'), connect() {}, disconnect() {} };
      panners.push(panner);
      return panner;
    },
  };
  return ctx;
}

function gainPeaks(log) {
  return log.filter((e) => e[0] === 'env.gain' && e[1] === 'linearRampToValueAtTime').map((e) => e[2]);
}

describe('monster-audio.js : tir, explosion et réapparition face à un contexte hostile', () => {
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  before(() => process.on('unhandledRejection', onUnhandled));
  after(() => process.off('unhandledRejection', onUnhandled));

  const play = {
    shot: (p) => p.playShot(),
    explosion: (p, g = 0.5, pan) => p.playExplosion(g, pan),
    respawn: (p, g = 0.3, pan) => p.playRespawn(g, pan),
  };

  test('rien avant resume(), muets en UNAVAILABLE, aucune création de contexte', () => {
    let calls = 0;
    const player = createMonsterAudio({ createContext: () => { calls++; return fakeAudioContext(); } });
    for (const fn of Object.values(play)) assert.equal(fn(player), false);
    assert.equal(calls, 0, 'aucun contexte créé hors geste');
    const dead = createMonsterAudio({ createContext: () => { throw new Error('pas de Web Audio'); } });
    dead.resume();
    assert.equal(dead.state, MONSTER_AUDIO_STATE.UNAVAILABLE);
    for (const fn of Object.values(play)) assert.equal(fn(dead), false);
  });

  test('gains hostiles ignorés, gain > 1 plafonné, panoramique hostile ramené dans [-1, 1]', () => {
    for (const name of ['explosion', 'respawn']) {
      const ctx = fakeAudioContext();
      const player = createMonsterAudio({ createContext: () => ctx });
      player.resume();
      for (const g of [NaN, Infinity, -Infinity, -1, 0, '0.5', null, {}, 5n]) {
        assert.equal(play[name](player, g), false, `${name} gain ${String(g)}`);
      }
      assert.equal(ctx.oscillators.length, 0, `${name} : aucune voix pour un gain hostile`);
      ctx.currentTime = 10;
      assert.equal(play[name](player, 1e308, NaN), true);
      ctx.currentTime = 20;
      assert.equal(play[name](player, 0.5, 1e9), true);
      ctx.currentTime = 30;
      assert.equal(play[name](player, 0.5, '1'), true);
      for (const p of gainPeaks(ctx.log)) assert.ok(p >= 0 && p <= 1, `${name} crête ${p}`);
      const pans = ctx.log.filter((e) => e[0] === 'pan').map((e) => e[2]);
      for (const p of pans) assert.ok(Number.isFinite(p) && p >= -1 && p <= 1, `${name} pan ${p}`);
      for (const e of ctx.log) {
        for (const v of e.slice(2)) if (typeof v === 'number') assert.ok(Number.isFinite(v), `${name} ${e[0]} ${v}`);
      }
    }
    const ctx = fakeAudioContext();
    const player = createMonsterAudio({ createContext: () => ctx });
    player.resume();
    assert.equal(player.playShot(), true);
    for (const p of gainPeaks(ctx.log)) assert.ok(p >= 0 && p <= 1, `tir crête ${p}`);
  });

  test('rafales limitées par minInterval (10 s à 1 kHz)', () => {
    const cases = [['shot', SHOT_SOUND.minInterval], ['explosion', EXPLOSION_SOUND.minInterval],
      ['respawn', RESPAWN_SOUND.minInterval]];
    for (const [name, interval] of cases) {
      const ctx = fakeAudioContext();
      const player = createMonsterAudio({ createContext: () => ctx });
      player.resume();
      let played = 0;
      for (let i = 0; i < 10_000; i++) {
        ctx.currentTime = i * 0.001;
        if (play[name](player)) played++;
      }
      assert.ok(played <= Math.floor(10 / interval) + 1, `${name} : ${played}`);
      assert.ok(played >= 5, `${name} reste fonctionnel`);
      assert.ok(ctx.oscillators.length <= played * 4, `${name} : ${ctx.oscillators.length} voix`);
    }
  });

  test('currentTime hostile ou nœuds qui lèvent : aucune exception, aucune voix démarrée laissée active', async () => {
    for (const t of [NaN, Infinity, -5, undefined, '3']) {
      for (const fn of Object.values(play)) {
        const ctx = fakeAudioContext();
        ctx.currentTime = t;
        const player = createMonsterAudio({ createContext: () => ctx });
        player.resume();
        let r;
        assert.doesNotThrow(() => { r = fn(player); });
        assert.equal(typeof r, 'boolean');
        assert.equal(ctx.oscillators.filter((o) => o.started && !o.stopped).length, 0);
      }
    }
    for (const faults of [{ createOscillator: 'throw' }, { createGain: 'throw' }, { connect: 'throw' },
      { stop: 'throw' }, { createOscillatorAfter: 1 }]) {
      for (const [name, fn] of Object.entries(play)) {
        const ctx = fakeAudioContext({ faults });
        const player = createMonsterAudio({ createContext: () => ctx });
        player.resume();
        let r;
        assert.doesNotThrow(() => { r = fn(player); }, `${name} ${JSON.stringify(faults)}`);
        assert.equal(r, false, `${name} ${JSON.stringify(faults)}`);
        for (const osc of ctx.oscillators) {
          if (osc.started) assert.ok(osc.stopped > 0, `${name} voix active ${JSON.stringify(faults)}`);
        }
        assert.doesNotThrow(() => player.suspend());
        assert.equal(fn(player), false, `${name} : muet une fois suspendu`);
      }
    }
    await new Promise((r) => setTimeout(r, 10));
    assert.deepEqual(unhandled, []);
  });

  test('sluuurp : coupe les sons de la Chasse (plus aucun tir ni explosion en FINALE)', () => {
    const ctx = fakeAudioContext();
    const player = createMonsterAudio({ createContext: () => ctx });
    player.resume();
    assert.equal(player.playShot(), true);
    ctx.currentTime = 5;
    player.playSlurp();
    ctx.currentTime = 10;
    for (const fn of Object.values(play)) assert.equal(fn(player), false);
  });
});
