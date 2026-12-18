// Tests unitaires du lecteur de bongs (plan docs/design/dark-son-bong.md §3.2 et §6) :
// faux contexte audio injecté, cycle de vie, création paresseuse, délai entre deux
// bongs, suspension, nettoyage des voix. Aucun accès à une vraie API Web Audio.
// Extension « cris du monstre » (plan docs/design/monster-cries.md §3.3 et §6) : playCry,
// playSlurp, état FINALE, filtres (createBiquadFilter), pannes.
import { test, describe } from 'node:test';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { BONG, bongSchedule } from '../../src/audio/bong.js';
import { MONSTER_AUDIO_STATE, createMonsterAudio } from '../../src/audio/monster-audio.js';
import {
  CRY, crySchedule, slurpSchedule, ALERT, alertSchedule,
} from '../../src/audio/monster-cries.js';
import { victorySchedule } from '../../src/audio/victory-music.js';
import {
  RESPAWN_SOUND, SHOT_SOUND, explosionSchedule, respawnSchedule, shotSchedule,
} from '../../src/audio/shooter-sounds.js';

const EPS = 1e-9;

function fakeParam() {
  return { calls: [], setValueAtTime(v, t) { this.calls.push(['set', v, t]); },
    linearRampToValueAtTime(v, t) { this.calls.push(['linear', v, t]); },
    exponentialRampToValueAtTime(v, t) { this.calls.push(['exp', v, t]); } };
}

/** Faux AudioContext : enregistre tous les appels ; currentTime réglable. */
function fakeContext({ resumeImpl, suspendImpl, failOscillatorAt, failFilterAt } = {}) {
  const ctx = {
    currentTime: 0,
    state: 'running',
    destination: { name: 'destination' },
    oscillators: [],
    gains: [],
    filters: [],
    resumeCalls: 0,
    suspendCalls: 0,
    createOscillator() {
      if (failOscillatorAt !== undefined && ctx.oscillators.length === failOscillatorAt) {
        throw new Error('createOscillator failure');
      }
      const osc = {
        type: 'sine',
        frequency: fakeParam(),
        connections: [],
        startCalls: [],
        stopCalls: [],
        disconnected: 0,
        onended: null,
        connect(node) { this.connections.push(node); },
        disconnect() { this.disconnected += 1; },
        start(t) { this.startCalls.push(t); },
        stop(t) { this.stopCalls.push(t); },
      };
      ctx.oscillators.push(osc);
      return osc;
    },
    createGain() {
      const env = {
        gain: fakeParam(),
        connections: [],
        disconnected: 0,
        connect(node) { this.connections.push(node); },
        disconnect() { this.disconnected += 1; },
      };
      ctx.gains.push(env);
      return env;
    },
    createBiquadFilter() {
      if (failFilterAt !== undefined && ctx.filters.length === failFilterAt) {
        throw new Error('createBiquadFilter failure');
      }
      const filter = {
        type: 'lowpass',
        frequency: fakeParam(),
        Q: fakeParam(),
        connections: [],
        disconnected: 0,
        connect(node) { this.connections.push(node); },
        disconnect() { this.disconnected += 1; },
      };
      ctx.filters.push(filter);
      return filter;
    },
    resume() {
      ctx.resumeCalls += 1;
      return resumeImpl ? resumeImpl() : Promise.resolve();
    },
    suspend() {
      ctx.suspendCalls += 1;
      return suspendImpl ? suspendImpl() : Promise.resolve();
    },
  };
  return ctx;
}

function setup(contextOptions) {
  const ctx = fakeContext(contextOptions);
  let factoryCalls = 0;
  const player = createMonsterAudio({
    createContext: () => {
      factoryCalls += 1;
      return ctx;
    },
  });
  return { ctx, player, factoryCalls: () => factoryCalls };
}

/** Collecte les rejets non gérés pendant un tour de boucle (setImmediate). */
async function unhandledRejectionsDuring(fn) {
  const seen = [];
  const listener = (reason) => seen.push(reason);
  process.on('unhandledRejection', listener);
  try {
    fn();
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));
  } finally {
    process.off('unhandledRejection', listener);
  }
  return seen;
}

describe('construction', () => {
  test('MONSTER_AUDIO_STATE : valeurs et gel', () => {
    assert.deepEqual({ ...MONSTER_AUDIO_STATE }, {
      IDLE: 'idle', RUNNING: 'running', SUSPENDED: 'suspended', UNAVAILABLE: 'unavailable',
      FINALE: 'finale',
    });
    assert.ok(Object.isFrozen(MONSTER_AUDIO_STATE));
  });

  test('sans fabrique ou fabrique non fonction -> TypeError', () => {
    assert.throws(() => createMonsterAudio({}), TypeError);
    assert.throws(() => createMonsterAudio({ createContext: 'ctx' }), TypeError);
    assert.throws(() => createMonsterAudio({ createContext: {} }), TypeError);
  });

  test('options invalides -> RangeError', () => {
    const createContext = () => null;
    assert.throws(() => createMonsterAudio({ createContext, options: { minInterval: -1 } }), RangeError);
    assert.throws(() => createMonsterAudio({ createContext, options: { maxGain: 2 } }), RangeError);
  });

  test('objet gelé, état IDLE, state en lecture seule', () => {
    const { player } = setup();
    assert.ok(Object.isFrozen(player));
    assert.equal(player.state, MONSTER_AUDIO_STATE.IDLE);
    try { player.state = 'running'; } catch { /* mode strict : TypeError acceptée */ }
    assert.equal(player.state, MONSTER_AUDIO_STATE.IDLE);
  });
});

describe('création paresseuse du contexte', () => {
  test('aucun appel à la construction, ni par suspend() ou play() avant resume()', () => {
    const { player, factoryCalls } = setup();
    assert.equal(factoryCalls(), 0);
    player.suspend();
    assert.equal(player.play(0.5), false);
    assert.equal(factoryCalls(), 0);
    assert.equal(player.state, MONSTER_AUDIO_STATE.IDLE);
  });

  test('resume() crée le contexte une seule fois', () => {
    const { ctx, player, factoryCalls } = setup();
    player.resume();
    assert.equal(player.state, MONSTER_AUDIO_STATE.RUNNING);
    player.suspend();
    player.resume();
    player.resume();
    assert.equal(factoryCalls(), 1);
    assert.ok(ctx.resumeCalls >= 1);
  });
});

describe('contexte indisponible', () => {
  for (const [label, factory] of [
    ['fabrique qui lève', () => { throw new Error('no audio'); }],
    ['fabrique qui renvoie null', () => null],
    ['fabrique qui renvoie undefined', () => undefined],
  ]) {
    test(`${label} -> UNAVAILABLE, play false, fabrique non rappelée`, () => {
      let calls = 0;
      const player = createMonsterAudio({ createContext: () => { calls += 1; return factory(); } });
      assert.doesNotThrow(() => player.resume());
      assert.equal(player.state, MONSTER_AUDIO_STATE.UNAVAILABLE);
      assert.equal(player.play(0.5), false);
      assert.doesNotThrow(() => player.resume());
      assert.doesNotThrow(() => player.suspend());
      assert.equal(calls, 1);
      assert.equal(player.state, MONSTER_AUDIO_STATE.UNAVAILABLE);
    });
  }
});

describe('promesses rejetées et méthodes absentes', () => {
  test('ctx.resume rejeté : aucun rejet non géré', async () => {
    const { player } = setup({ resumeImpl: () => Promise.reject(new Error('autoplay')) });
    const seen = await unhandledRejectionsDuring(() => player.resume());
    assert.deepEqual(seen, []);
    assert.equal(player.state, MONSTER_AUDIO_STATE.RUNNING);
  });

  test('ctx.suspend rejeté : aucun rejet non géré', async () => {
    const { player } = setup({ suspendImpl: () => Promise.reject(new Error('suspend')) });
    player.resume();
    const seen = await unhandledRejectionsDuring(() => player.suspend());
    assert.deepEqual(seen, []);
    assert.equal(player.state, MONSTER_AUDIO_STATE.SUSPENDED);
  });

  test('ctx.resume absent ou qui lève : pas d\'exception', () => {
    const ctx = fakeContext();
    delete ctx.resume;
    const player = createMonsterAudio({ createContext: () => ctx });
    assert.doesNotThrow(() => player.resume());
    assert.equal(player.state, MONSTER_AUDIO_STATE.RUNNING);
    assert.equal(player.play(0.5), true);

    const throwing = fakeContext({ resumeImpl: () => { throw new Error('boom'); } });
    const player2 = createMonsterAudio({ createContext: () => throwing });
    assert.doesNotThrow(() => player2.resume());
    assert.equal(player2.state, MONSTER_AUDIO_STATE.RUNNING);
  });
});

describe('play', () => {
  test('en RUNNING : true, 4 oscillateurs et 4 gains, osc -> env -> destination', () => {
    const { ctx, player } = setup();
    player.resume();
    assert.equal(player.play(0.5), true);
    assert.equal(ctx.oscillators.length, 4);
    assert.equal(ctx.gains.length, 4);
    ctx.oscillators.forEach((osc, i) => {
      assert.deepEqual(osc.connections, [ctx.gains[i]]);
      assert.deepEqual(ctx.gains[i].connections, [ctx.destination]);
    });
  });

  test('paramètres conformes à bongSchedule(currentTime, gain)', () => {
    const { ctx, player } = setup();
    player.resume();
    ctx.currentTime = 5;
    assert.equal(player.play(0.5), true);
    const voices = bongSchedule(5, 0.5);
    voices.forEach((v, i) => {
      const osc = ctx.oscillators[i];
      const env = ctx.gains[i];
      assert.equal(osc.type, v.wave);
      assert.deepEqual(osc.frequency.calls, [
        ['set', v.startFrequency, v.start],
        ['exp', v.frequency, v.pitchEnd],
      ]);
      assert.deepEqual(env.gain.calls, [
        ['set', 0, v.start],
        ['linear', v.peak, v.attackEnd],
        ['exp', v.floorGain, v.decayEnd],
      ]);
      assert.deepEqual(osc.startCalls, [v.start]);
      assert.deepEqual(osc.stopCalls, [v.stop]);
    });
  });

  test('gain > 1 borné à 1', () => {
    const { ctx, player } = setup();
    player.resume();
    assert.equal(player.play(5), true);
    const voices = bongSchedule(0, 1);
    voices.forEach((v, i) => {
      const linear = ctx.gains[i].gain.calls.find((c) => c[0] === 'linear');
      assert.ok(Math.abs(linear[1] - v.peak) < EPS, `voix ${i}`);
    });
  });

  test('gain <= 0, NaN, Infinity ou non numérique -> false, rien programmé', () => {
    const { ctx, player } = setup();
    player.resume();
    for (const g of [0, -0.5, NaN, Infinity, -Infinity, '0.5', undefined]) {
      assert.equal(player.play(g), false, String(g));
    }
    assert.equal(ctx.oscillators.length, 0);
  });

  test('délai minInterval : +0.5 s -> false, +0.9 s -> true', () => {
    const { ctx, player } = setup();
    player.resume();
    ctx.currentTime = 2;
    assert.equal(player.play(0.5), true);
    ctx.currentTime = 2.5;
    assert.equal(player.play(0.5), false);
    assert.equal(ctx.oscillators.length, 4);
    ctx.currentTime = 2 + BONG.minInterval;
    assert.equal(player.play(0.5), true);
    assert.equal(ctx.oscillators.length, 8);
  });

  test('minInterval surchargé par options', () => {
    const ctx = fakeContext();
    const player = createMonsterAudio({ createContext: () => ctx, options: { minInterval: 2 } });
    player.resume();
    assert.equal(player.play(0.5), true);
    ctx.currentTime = 1;
    assert.equal(player.play(0.5), false);
    ctx.currentTime = 2;
    assert.equal(player.play(0.5), true);
  });
});

describe('suspend', () => {
  test('état SUSPENDED, voix en cours arrêtées, play suivant false', () => {
    const { ctx, player } = setup();
    player.resume();
    player.play(0.5);
    player.suspend();
    assert.equal(player.state, MONSTER_AUDIO_STATE.SUSPENDED);
    assert.ok(ctx.suspendCalls >= 1);
    for (const osc of ctx.oscillators) {
      assert.equal(osc.stopCalls.length, 2, 'stop() immédiat attendu en plus du stop programmé');
    }
    ctx.currentTime = 10;
    assert.equal(player.play(0.5), false);
    assert.equal(ctx.oscillators.length, 4);
  });

  test('resume après suspend : play de nouveau possible', () => {
    const { ctx, player } = setup();
    player.resume();
    player.suspend();
    player.resume();
    assert.equal(player.state, MONSTER_AUDIO_STATE.RUNNING);
    assert.equal(player.play(0.5), true);
  });

  test('stop() qui lève pendant suspend : pas d\'exception', () => {
    const { ctx, player } = setup();
    player.resume();
    player.play(0.5);
    for (const osc of ctx.oscillators) {
      osc.stop = () => { throw new Error('InvalidStateError'); };
    }
    assert.doesNotThrow(() => player.suspend());
    assert.equal(player.state, MONSTER_AUDIO_STATE.SUSPENDED);
  });
});

describe('fin de voix (onended)', () => {
  test('déconnexion des nœuds, voix plus arrêtée par un suspend ultérieur', () => {
    const { ctx, player } = setup();
    player.resume();
    player.play(0.5);
    for (const osc of ctx.oscillators) {
      assert.equal(typeof osc.onended, 'function');
      osc.onended();
    }
    ctx.oscillators.forEach((osc, i) => {
      assert.ok(osc.disconnected >= 1, `osc ${i} non déconnecté`);
      assert.ok(ctx.gains[i].disconnected >= 1, `env ${i} non déconnecté`);
    });
    player.suspend();
    for (const osc of ctx.oscillators) {
      assert.equal(osc.stopCalls.length, 1, 'voix terminée arrêtée à nouveau');
    }
  });
});

describe('exception pendant la programmation', () => {
  test('createOscillator qui lève : play false, voix déjà créées arrêtées', () => {
    const { ctx, player } = setup({ failOscillatorAt: 2 });
    player.resume();
    let result;
    assert.doesNotThrow(() => { result = player.play(0.5); });
    assert.equal(result, false);
    assert.equal(ctx.oscillators.length, 2);
    for (const osc of ctx.oscillators) {
      // un stop() programmé (osc.stop(stop)) + l'arrêt immédiat après l'exception
      assert.ok(osc.stopCalls.length >= 2, 'voix déjà créée non arrêtée');
    }
  });
});

// ---------------------------------------------------------------------------
// Cris du monstre (plan docs/design/monster-cries.md §3.3 et §6)

const RAMP = { set: 'set', linear: 'linear', exponential: 'exp' };

/** Appels attendus sur un AudioParam pour une liste de points d'automation. */
function expectedCalls(points) {
  return points.map((p) => [RAMP[p.ramp], p.value, p.time]);
}

/** Nœud de gain (enveloppe) d'un oscillateur, à travers son filtre éventuel. */
function envOf(ctx, osc) {
  const first = osc.connections[0];
  return ctx.filters.includes(first) ? first.connections[0] : first;
}

/** Vérifie qu'un groupe d'oscillateurs suit exactement la partition donnée. */
function assertMatchesSchedule(ctx, oscillators, voices) {
  assert.equal(oscillators.length, voices.length);
  voices.forEach((v, i) => {
    const osc = oscillators[i];
    assert.equal(osc.type, v.wave, `voix ${i} : forme d'onde`);
    assert.deepEqual(osc.frequency.calls, expectedCalls(v.frequency), `voix ${i} : hauteur`);
    const env = envOf(ctx, osc);
    assert.ok(ctx.gains.includes(env), `voix ${i} : enveloppe absente`);
    assert.deepEqual(env.gain.calls, expectedCalls(v.gain), `voix ${i} : enveloppe`);
    assert.deepEqual(env.connections, [ctx.destination], `voix ${i} : env -> destination`);
    assert.equal(osc.startCalls[0], v.start);
    assert.equal(osc.stopCalls[0], v.stop);
    if (v.filter) {
      const filter = osc.connections[0];
      assert.ok(ctx.filters.includes(filter), `voix ${i} : filtre attendu`);
      assert.equal(filter.type, v.filter.type);
      assert.deepEqual(filter.Q.calls, [['set', v.filter.q, v.start]]);
      assert.deepEqual(filter.frequency.calls, expectedCalls(v.filter.frequency));
      assert.deepEqual(filter.connections, [env]);
    } else {
      assert.deepEqual(osc.connections, [env], `voix ${i} : osc -> env sans filtre`);
    }
  });
}

/** Lecteur dans l'état FINALE (sluuurp programmé), avec les oscillateurs du sluuurp. */
function inFinale(contextOptions) {
  const { ctx, player } = setup(contextOptions);
  player.resume();
  ctx.currentTime = 4;
  assert.equal(player.playSlurp(), true);
  const slurpOscs = ctx.oscillators.slice();
  return { ctx, player, slurpOscs };
}

describe('playCry', () => {
  test('en RUNNING : true, 3 oscillateurs, paramètres conformes à crySchedule', () => {
    const { ctx, player } = setup();
    player.resume();
    ctx.currentTime = 7;
    assert.equal(player.playCry(0.4), true);
    assert.equal(ctx.oscillators.length, 3);
    assert.equal(ctx.filters.length, 0, 'le cri n\'a pas de filtre');
    assertMatchesSchedule(ctx, ctx.oscillators, crySchedule(7, 0.4));
  });

  test('gain > 1 borné à 1', () => {
    const { ctx, player } = setup();
    player.resume();
    assert.equal(player.playCry(3), true);
    assertMatchesSchedule(ctx, ctx.oscillators, crySchedule(0, 1));
  });

  test('gain <= 0, NaN, Infinity ou non numérique -> false, rien programmé', () => {
    const { ctx, player } = setup();
    player.resume();
    for (const g of [0, -1, NaN, Infinity, -Infinity, '0.5', undefined, null]) {
      assert.equal(player.playCry(g), false, String(g));
    }
    assert.equal(ctx.oscillators.length, 0);
  });

  test('délai CRY.minInterval : +3 s -> false, +6 s -> true', () => {
    const { ctx, player } = setup();
    player.resume();
    ctx.currentTime = 1;
    assert.equal(player.playCry(0.5), true);
    ctx.currentTime = 4;
    assert.equal(player.playCry(0.5), false);
    assert.equal(ctx.oscillators.length, 3);
    ctx.currentTime = 1 + CRY.minInterval;
    assert.equal(player.playCry(0.5), true);
    assert.equal(ctx.oscillators.length, 6);
  });

  test('un cri n\'empêche pas un bong immédiat, et inversement', () => {
    const a = setup();
    a.player.resume();
    assert.equal(a.player.playCry(0.5), true);
    assert.equal(a.player.play(0.5), true);
    assert.equal(a.ctx.oscillators.length, 3 + 4);

    const b = setup();
    b.player.resume();
    assert.equal(b.player.play(0.5), true);
    assert.equal(b.player.playCry(0.5), true);
    assert.equal(b.ctx.oscillators.length, 4 + 3);
  });

  test('IDLE, SUSPENDED, UNAVAILABLE -> false', () => {
    const idle = setup();
    assert.equal(idle.player.playCry(0.5), false);
    assert.equal(idle.factoryCalls(), 0);

    const suspended = setup();
    suspended.player.resume();
    suspended.player.suspend();
    assert.equal(suspended.player.playCry(0.5), false);
    assert.equal(suspended.ctx.oscillators.length, 0);

    const unavailable = createMonsterAudio({ createContext: () => null });
    unavailable.resume();
    assert.equal(unavailable.state, MONSTER_AUDIO_STATE.UNAVAILABLE);
    assert.equal(unavailable.playCry(0.5), false);
  });

  test('suspend() arrête les voix du cri', () => {
    const { ctx, player } = setup();
    player.resume();
    player.playCry(0.5);
    player.suspend();
    for (const osc of ctx.oscillators) assert.equal(osc.stopCalls.length, 2);
  });
});

describe('playSlurp', () => {
  test('arrête les voix en cours (bong + cri), programme 3 voix dont 2 filtrées', () => {
    const { ctx, player } = setup();
    player.resume();
    assert.equal(player.play(0.5), true);
    assert.equal(player.playCry(0.5), true);
    const before = ctx.oscillators.slice();
    ctx.currentTime = 2.5;
    assert.equal(player.playSlurp(), true);
    for (const osc of before) {
      assert.equal(osc.stopCalls.length, 2, 'voix antérieure non arrêtée');
    }
    const slurpOscs = ctx.oscillators.slice(before.length);
    assert.equal(slurpOscs.length, 3);
    assert.equal(ctx.filters.length, 2);
    assertMatchesSchedule(ctx, slurpOscs, slurpSchedule(2.5));
    // voix 1 et 2 : osc -> filter -> env -> destination
    for (const osc of slurpOscs.slice(0, 2)) {
      assert.ok(ctx.filters.includes(osc.connections[0]));
    }
    assert.ok(!ctx.filters.includes(slurpOscs[2].connections[0]), 'le « p » n\'est pas filtré');
  });

  test('état FINALE ; play et playCry -> false ; second playSlurp -> false', () => {
    const { ctx, player } = inFinale();
    assert.equal(player.state, MONSTER_AUDIO_STATE.FINALE);
    ctx.currentTime = 100;
    assert.equal(player.play(0.5), false);
    assert.equal(player.playCry(0.5), false);
    assert.equal(player.playSlurp(), false);
    assert.equal(ctx.oscillators.length, 3);
    assert.equal(ctx.suspendCalls, 0, 'aucune suspension immédiate');
  });

  test('IDLE, SUSPENDED, UNAVAILABLE -> false, état inchangé', () => {
    const idle = setup();
    assert.equal(idle.player.playSlurp(), false);
    assert.equal(idle.player.state, MONSTER_AUDIO_STATE.IDLE);
    assert.equal(idle.factoryCalls(), 0);

    const suspended = setup();
    suspended.player.resume();
    suspended.player.suspend();
    assert.equal(suspended.player.playSlurp(), false);
    assert.equal(suspended.player.state, MONSTER_AUDIO_STATE.SUSPENDED);
    assert.equal(suspended.ctx.oscillators.length, 0);

    const unavailable = createMonsterAudio({ createContext: () => null });
    unavailable.resume();
    assert.equal(unavailable.playSlurp(), false);
    assert.equal(unavailable.state, MONSTER_AUDIO_STATE.UNAVAILABLE);
  });
});

describe('fin naturelle du sluuurp', () => {
  test('onended de toutes les voix -> ctx.suspend() une fois, SUSPENDED', () => {
    const { ctx, player, slurpOscs } = inFinale();
    for (const osc of slurpOscs) osc.onended();
    assert.equal(ctx.suspendCalls, 1);
    assert.equal(player.state, MONSTER_AUDIO_STATE.SUSPENDED);
    slurpOscs.forEach((osc, i) => assert.ok(osc.disconnected >= 1, `osc ${i} non déconnecté`));
    for (const filter of ctx.filters) assert.ok(filter.disconnected >= 1, 'filtre non déconnecté');
    // un onended tardif ne relance rien
    slurpOscs[0].onended();
    assert.equal(ctx.suspendCalls, 1);
  });

  test('onended d\'une seule voix -> toujours FINALE', () => {
    const { ctx, player, slurpOscs } = inFinale();
    slurpOscs[0].onended();
    assert.equal(player.state, MONSTER_AUDIO_STATE.FINALE);
    assert.equal(ctx.suspendCalls, 0);
  });

  test('ctx.suspend rejeté à la fin naturelle : aucun rejet non géré', async () => {
    const { player, slurpOscs } = inFinale({ suspendImpl: () => Promise.reject(new Error('x')) });
    const seen = await unhandledRejectionsDuring(() => {
      for (const osc of slurpOscs) osc.onended();
    });
    assert.deepEqual(seen, []);
    assert.equal(player.state, MONSTER_AUDIO_STATE.SUSPENDED);
  });
});

describe('sortie de FINALE', () => {
  test('suspend() en FINALE -> voix arrêtées, SUSPENDED', () => {
    const { ctx, player, slurpOscs } = inFinale();
    player.suspend();
    assert.equal(player.state, MONSTER_AUDIO_STATE.SUSPENDED);
    assert.ok(ctx.suspendCalls >= 1);
    for (const osc of slurpOscs) assert.equal(osc.stopCalls.length, 2, 'sluuurp non coupé');
  });

  test('resume() en FINALE -> voix arrêtées, RUNNING, bong de nouveau possible', () => {
    const { ctx, player, slurpOscs } = inFinale();
    player.resume();
    assert.equal(player.state, MONSTER_AUDIO_STATE.RUNNING);
    for (const osc of slurpOscs) assert.equal(osc.stopCalls.length, 2, 'sluuurp non coupé');
    ctx.currentTime += 10;
    assert.equal(player.play(0.5), true);
    // la fin tardive des voix coupées ne suspend pas la nouvelle manche
    for (const osc of slurpOscs) osc.onended();
    assert.equal(player.state, MONSTER_AUDIO_STATE.RUNNING);
  });
});

describe('pannes pendant la programmation des cris', () => {
  test('createBiquadFilter qui lève au 2e : playSlurp false, voix créées arrêtées, SUSPENDED', () => {
    const { ctx, player } = setup({ failFilterAt: 1 });
    player.resume();
    let result;
    assert.doesNotThrow(() => { result = player.playSlurp(); });
    assert.equal(result, false);
    assert.equal(player.state, MONSTER_AUDIO_STATE.SUSPENDED);
    assert.ok(ctx.oscillators.length >= 1);
    for (const osc of ctx.oscillators) {
      assert.ok(osc.stopCalls.length >= 1, 'voix créée non arrêtée');
    }
  });

  test('createBiquadFilter qui lève dès le premier : playSlurp false, SUSPENDED', () => {
    const { player } = setup({ failFilterAt: 0 });
    player.resume();
    assert.equal(player.playSlurp(), false);
    assert.equal(player.state, MONSTER_AUDIO_STATE.SUSPENDED);
  });

  test('createOscillator qui lève au 2e : playCry false, voix créées arrêtées, RUNNING', () => {
    const { ctx, player } = setup({ failOscillatorAt: 1 });
    player.resume();
    let result;
    assert.doesNotThrow(() => { result = player.playCry(0.5); });
    assert.equal(result, false);
    assert.equal(player.state, MONSTER_AUDIO_STATE.RUNNING);
    assert.equal(ctx.oscillators.length, 1);
    assert.ok(ctx.oscillators[0].stopCalls.length >= 2, 'voix déjà créée non arrêtée');
  });

  test('createOscillator qui lève au 3e : playSlurp false, voix créées arrêtées, SUSPENDED', () => {
    const { ctx, player } = setup({ failOscillatorAt: 2 });
    player.resume();
    let result;
    assert.doesNotThrow(() => { result = player.playSlurp(); });
    assert.equal(result, false);
    assert.equal(player.state, MONSTER_AUDIO_STATE.SUSPENDED);
    assert.equal(ctx.oscillators.length, 2);
    for (const osc of ctx.oscillators) assert.ok(osc.stopCalls.length >= 2, 'voix non arrêtée');
  });
});

describe('playAlert', () => {
  test('en RUNNING : true, 4 oscillateurs en passe-bande, conformes à alertSchedule', () => {
    const { ctx, player } = setup();
    player.resume();
    ctx.currentTime = 5;
    assert.equal(player.playAlert(0.3), true);
    assert.equal(ctx.oscillators.length, 4);
    assert.equal(ctx.filters.length, 4);
    assert.ok(ctx.filters.every((f) => f.type === 'bandpass'));
    assertMatchesSchedule(ctx, ctx.oscillators, alertSchedule(5, 0.3));
  });

  test('gain invalide -> false ; gain > 1 borné à 1', () => {
    const { ctx, player } = setup();
    player.resume();
    for (const g of [0, -1, NaN, Infinity, '0.5', undefined, null]) {
      assert.equal(player.playAlert(g), false, String(g));
    }
    assert.equal(ctx.oscillators.length, 0);
    assert.equal(player.playAlert(3), true);
    assertMatchesSchedule(ctx, ctx.oscillators, alertSchedule(0, 1));
  });

  test('délai ALERT.minInterval, indépendant du cri et du bong', () => {
    const { ctx, player } = setup();
    player.resume();
    ctx.currentTime = 1;
    assert.equal(player.playAlert(0.3), true);
    assert.equal(player.playCry(0.2), true);
    assert.equal(player.play(0.5), true);
    ctx.currentTime = 1 + ALERT.minInterval / 2;
    assert.equal(player.playAlert(0.3), false);
    ctx.currentTime = 1 + ALERT.minInterval;
    assert.equal(player.playAlert(0.3), true);
  });

  test('hors RUNNING (IDLE, SUSPENDED, FINALE) -> false', () => {
    const idle = setup();
    assert.equal(idle.player.playAlert(0.3), false);
    const suspended = setup();
    suspended.player.resume();
    suspended.player.suspend();
    assert.equal(suspended.player.playAlert(0.3), false);
    const { player } = inFinale();
    assert.equal(player.playAlert(0.3), false);
  });

  test('filtre qui lève : false, aucune exception, voix créées arrêtées', () => {
    const { ctx, player } = setup({ failFilterAt: 2 });
    player.resume();
    let result;
    assert.doesNotThrow(() => { result = player.playAlert(0.3); });
    assert.equal(result, false);
    assert.equal(player.state, MONSTER_AUDIO_STATE.RUNNING);
    for (const osc of ctx.oscillators) assert.ok(osc.stopCalls.length >= 1 || osc.disconnected > 0);
  });

  test('suspend coupe une alerte en cours', () => {
    const { ctx, player } = setup();
    player.resume();
    player.playAlert(0.3);
    player.suspend();
    for (const osc of ctx.oscillators) assert.equal(osc.stopCalls.length, 2);
  });
});

// Renommage bong-player -> monster-audio (plan docs/design/audio-renommage.md, section Tests).
describe('renommage bong-player -> monster-audio', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const OLD_NAME = new RegExp('bong-player|BongPlayer|BONG_PLAYER|bongPlayer');

  function filesUnder(dir) {
    const out = [];
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...filesUnder(full));
      else out.push(full);
    }
    return out;
  }

  test('le fichier bong-player.js n\'existe plus et monster-audio.js existe', () => {
    assert.equal(existsSync(path.join(root, 'src', 'audio', 'bong-player.js')), false);
    assert.equal(existsSync(path.join(root, 'src', 'audio', 'monster-audio.js')), true);
  });

  test('monster-audio.js exporte createMonsterAudio et MONSTER_AUDIO_STATE aux valeurs inchangées', () => {
    assert.equal(typeof createMonsterAudio, 'function');
    assert.equal(Object.isFrozen(MONSTER_AUDIO_STATE), true);
    assert.deepEqual(
      Object.values(MONSTER_AUDIO_STATE).sort(),
      ['finale', 'idle', 'running', 'suspended', 'unavailable'],
    );
  });

  test('aucun ancien nom dans src/, docs/agents/ ni tests/ (hors ce fichier)', () => {
    const self = path.resolve(fileURLToPath(import.meta.url));
    const dirs = ['src', 'docs/agents', 'tests'].map((d) => path.join(root, d));
    const hits = [];
    for (const dir of dirs) {
      for (const file of filesUnder(dir)) {
        if (path.resolve(file) === self) continue;
        if (!/\.(js|mjs|md|html|css|json)$/.test(file)) continue;
        if (OLD_NAME.test(readFileSync(file, 'utf8'))) hits.push(path.relative(root, file));
      }
    }
    assert.deepEqual(hits, []);
  });
});

// Couper le son (T9, plan docs/design/couper-son.md, section Tests 2 à 5).
describe('couper le son : setMuted / isMuted', () => {
  /** Mémorise le dernier appel du contexte : 'resume' = le contexte tourne. */
  function trackContext(ctx) {
    ctx.lastCall = null;
    const { resume, suspend } = ctx;
    ctx.resume = () => { ctx.lastCall = 'resume'; return resume(); };
    ctx.suspend = () => { ctx.lastCall = 'suspend'; return suspend(); };
    return ctx;
  }

  test('isMuted faux par défaut, suit setMuted', () => {
    const { player } = setup();
    assert.equal(player.isMuted(), false);
    player.setMuted(true);
    assert.equal(player.isMuted(), true);
    player.setMuted(false);
    assert.equal(player.isMuted(), false);
  });

  test('table de vérité suspended x muted : le contexte tourne si et seulement si aucun des deux', () => {
    for (const suspended of [false, true]) {
      for (const muted of [false, true]) {
        const label = `suspended=${suspended} muted=${muted}`;
        const { ctx, player } = setup();
        trackContext(ctx);
        player.resume();
        player.setMuted(muted);
        if (suspended) player.suspend();
        else player.resume();
        const running = !suspended && !muted;
        assert.equal(ctx.lastCall, running ? 'resume' : 'suspend', label);
        assert.equal(player.state, running ? MONSTER_AUDIO_STATE.RUNNING : MONSTER_AUDIO_STATE.SUSPENDED, label);
      }
    }
  });

  test('setMuted(true) avant création du contexte : appliqué à la création, contexte jamais repris', () => {
    const { ctx, player, factoryCalls } = setup();
    trackContext(ctx);
    player.setMuted(true);
    player.resume();
    assert.equal(factoryCalls(), 1);
    assert.equal(player.state, MONSTER_AUDIO_STATE.SUSPENDED);
    assert.equal(ctx.lastCall, 'suspend');
    assert.equal(ctx.resumeCalls, 0);
    assert.equal(player.play(0.5), false);
    assert.equal(player.isMuted(), true);
  });

  test('coupé : play, playCry, playAlert et playSlurp ne programment rien', () => {
    const { ctx, player } = setup();
    player.resume();
    player.setMuted(true);
    ctx.currentTime = 10;
    assert.equal(player.play(0.5), false);
    assert.equal(player.playCry(0.5), false);
    assert.equal(player.playAlert(0.3), false);
    assert.equal(player.playSlurp(), false);
    assert.equal(ctx.oscillators.length, 0);
    assert.equal(ctx.filters.length, 0);
    assert.equal(player.state, MONSTER_AUDIO_STATE.SUSPENDED);
  });

  test('coupé : sons en cours arrêtés immédiatement ; rétabli : le bong reprend', () => {
    const { ctx, player } = setup();
    player.resume();
    assert.equal(player.play(0.5), true);
    player.setMuted(true);
    for (const osc of ctx.oscillators) assert.equal(osc.stopCalls.length, 2, 'voix non arrêtée');
    player.setMuted(false);
    assert.equal(player.state, MONSTER_AUDIO_STATE.RUNNING);
    ctx.currentTime = 10;
    assert.equal(player.play(0.5), true);
  });

  test('coupé pendant le sluuurp : voix coupées, état SUSPENDED, rétablir ne rejoue pas le sluuurp', () => {
    const { ctx, player, slurpOscs } = inFinale();
    player.setMuted(true);
    assert.equal(player.state, MONSTER_AUDIO_STATE.SUSPENDED);
    for (const osc of slurpOscs) assert.equal(osc.stopCalls.length, 2, 'sluuurp non coupé');
    const count = ctx.oscillators.length;
    player.setMuted(false);
    assert.equal(ctx.oscillators.length, count, 'aucune voix nouvelle au rétablissement');
  });

  test('resume() pendant la coupure ne lève pas la coupure et ne relance pas le contexte', () => {
    const { ctx, player } = setup();
    trackContext(ctx);
    player.resume();
    player.setMuted(true);
    const before = ctx.resumeCalls;
    player.resume();
    assert.equal(ctx.resumeCalls, before);
    assert.equal(ctx.lastCall, 'suspend');
    assert.equal(player.state, MONSTER_AUDIO_STATE.SUSPENDED);
    assert.equal(player.isMuted(), true);
  });

  test('sortie de pause alors que coupé : suspend/resume répétés ne relancent pas le contexte, isMuted stable', () => {
    const { ctx, player } = setup();
    trackContext(ctx);
    player.resume();
    player.setMuted(true);
    const before = ctx.resumeCalls;
    player.suspend();
    player.resume();
    player.suspend();
    player.resume();
    assert.equal(ctx.resumeCalls, before);
    assert.equal(ctx.lastCall, 'suspend');
    assert.equal(player.isMuted(), true);
  });

  test('pause, coupure puis rétablissement pendant la pause : reste muet jusqu\'à la reprise', () => {
    const { ctx, player } = setup();
    trackContext(ctx);
    player.resume();
    player.suspend();
    player.setMuted(true);
    player.setMuted(false);
    assert.equal(player.state, MONSTER_AUDIO_STATE.SUSPENDED);
    assert.equal(ctx.lastCall, 'suspend');
    assert.equal(player.play(0.5), false);
    player.resume();
    assert.equal(player.state, MONSTER_AUDIO_STATE.RUNNING);
    assert.equal(player.play(0.5), true);
  });

  test('aucun stockage : src/audio, src/main.js et src/game/input.js n\'utilisent ni localStorage, ni sessionStorage, ni indexedDB, ni cookie', () => {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
    const files = ['src/audio/monster-audio.js', 'src/main.js', 'src/game/input.js'];
    const STORAGE = /localStorage|sessionStorage|indexedDB|document\.cookie|caches\./;
    for (const rel of files) {
      assert.equal(STORAGE.test(readFileSync(path.join(root, rel), 'utf8')), false, rel);
    }
  });
});

// Son spatialisé (plan docs/design/son-spatialise.md §4.1 et §6, tests 11 à 16) : un
// StereoPannerNode par voix, pan borné, repli au centre, panner libéré en fin de voix.
function withPanner(ctx, { failCreate = false, failSetPan = false } = {}) {
  ctx.panners = [];
  ctx.createStereoPanner = () => {
    if (failCreate) throw new Error('createStereoPanner failure');
    const panner = {
      pan: failSetPan
        ? { setValueAtTime() { throw new Error('pan failure'); } }
        : fakeParam(),
      connections: [],
      disconnected: 0,
      connect(node) { this.connections.push(node); },
      disconnect() { this.disconnected += 1; },
    };
    ctx.panners.push(panner);
    return panner;
  };
  return ctx;
}

describe('son spatialisé : panoramique des bongs, alertes et cris', () => {
  test('play(gain, pan) : un panner par voix, pan.value posé au départ de chaque voix, env -> panner -> destination', () => {
    const { ctx, player } = setup();
    withPanner(ctx);
    player.resume();
    assert.equal(player.play(0.5, 0.6), true);
    assert.equal(ctx.panners.length, 4);
    const schedule = bongSchedule(0, 0.5);
    schedule.forEach((voice, i) => {
      assert.deepEqual(ctx.panners[i].pan.calls, [['set', 0.6, voice.start]], `voix ${i}`);
      assert.deepEqual(ctx.gains[i].connections, [ctx.panners[i]], `env ${i} -> panner`);
      assert.deepEqual(ctx.panners[i].connections, [ctx.destination], `panner ${i} -> destination`);
    });
  });

  test('playAlert(gain, pan) : 4 panners réglés à pan, chaîne conforme', () => {
    const { ctx, player } = setup();
    withPanner(ctx);
    player.resume();
    assert.equal(player.playAlert(0.2, -0.6), true);
    assert.equal(ctx.panners.length, 4);
    const schedule = alertSchedule(0, 0.2);
    schedule.forEach((voice, i) => {
      assert.deepEqual(ctx.panners[i].pan.calls, [['set', -0.6, voice.start]], `voix ${i}`);
      assert.deepEqual(ctx.gains[i].connections, [ctx.panners[i]]);
    });
  });

  test('playCry(gain, pan) : 3 panners réglés à pan, chaîne conforme', () => {
    const { ctx, player } = setup();
    withPanner(ctx);
    player.resume();
    assert.equal(player.playCry(0.1, 0.3), true);
    assert.equal(ctx.panners.length, 3);
    const schedule = crySchedule(0, 0.1);
    schedule.forEach((voice, i) => {
      assert.deepEqual(ctx.panners[i].pan.calls, [['set', 0.3, voice.start]], `voix ${i}`);
    });
  });

  test('pan absent : centre (0), pan hors bornes borné à [-1, 1]', () => {
    const cases = [
      [undefined, 0],
      [3, 1],
      [-3, -1],
      [0.25, 0.25],
    ];
    for (const [input, expected] of cases) {
      const { ctx, player } = setup();
      withPanner(ctx);
      player.resume();
      assert.equal(player.play(0.5, input), true, `play(${input})`);
      assert.deepEqual(ctx.panners[0].pan.calls[0].slice(0, 2), ['set', expected], `pan ${input}`);
    }
  });

  test('pan non numérique (NaN, Infinity, chaîne, null) : centre, aucune exception, retour inchangé', () => {
    for (const input of [NaN, Infinity, -Infinity, 'x', null]) {
      const { ctx, player } = setup();
      withPanner(ctx);
      player.resume();
      let result;
      assert.doesNotThrow(() => { result = player.playCry(0.1, input); }, String(input));
      assert.equal(result, true, `playCry(${String(input)})`);
      assert.equal(ctx.panners[0].pan.calls[0][1], 0, String(input));
    }
  });
});

describe('son spatialisé : repli au centre', () => {
  test('contexte sans createStereoPanner : voix branchées env -> destination, son programmé', () => {
    const { ctx, player } = setup();
    player.resume();
    assert.equal(player.play(0.5, 0.6), true);
    ctx.gains.forEach((env, i) => assert.deepEqual(env.connections, [ctx.destination], `env ${i}`));
  });

  test('createStereoPanner qui lève : son programmé, voix au centre, aucune voix abandonnée', () => {
    const { ctx, player } = setup();
    withPanner(ctx, { failCreate: true });
    player.resume();
    let result;
    assert.doesNotThrow(() => { result = player.play(0.5, 0.6); });
    assert.equal(result, true);
    assert.equal(ctx.oscillators.length, 4);
    ctx.oscillators.forEach((osc) => assert.equal(osc.startCalls.length, 1, 'voix démarrée'));
    ctx.gains.forEach((env, i) => assert.deepEqual(env.connections, [ctx.destination], `env ${i}`));
  });

  test('réglage de pan qui lève : panner déconnecté, voix au centre, son programmé', () => {
    const { ctx, player } = setup();
    withPanner(ctx, { failSetPan: true });
    player.resume();
    let result;
    assert.doesNotThrow(() => { result = player.playAlert(0.2, -0.6); });
    assert.equal(result, true);
    assert.equal(ctx.panners.length, 4);
    ctx.panners.forEach((panner, i) => assert.ok(panner.disconnected >= 1, `panner ${i} non déconnecté`));
    ctx.gains.forEach((env, i) => assert.deepEqual(env.connections, [ctx.destination], `env ${i}`));
  });
});

describe('son spatialisé : sluuurp, fin de voix, coupure', () => {
  test('playSlurp() : aucun panner créé, voix au centre', () => {
    const { ctx, player } = setup();
    withPanner(ctx);
    player.resume();
    assert.equal(player.playSlurp(), true);
    assert.equal(ctx.panners.length, 0);
    ctx.gains.forEach((env, i) => assert.deepEqual(env.connections, [ctx.destination], `env ${i}`));
  });

  test('fin de voix (onended) : chaque panner de la voix est déconnecté', () => {
    const { ctx, player } = setup();
    withPanner(ctx);
    player.resume();
    player.play(0.5, 0.6);
    for (const osc of ctx.oscillators) osc.onended();
    ctx.panners.forEach((panner, i) => assert.ok(panner.disconnected >= 1, `panner ${i} non déconnecté`));
  });

  test('son coupé : play, playCry, playAlert ne créent ni voix ni panner', () => {
    const { ctx, player } = setup();
    withPanner(ctx);
    player.resume();
    player.setMuted(true);
    assert.equal(player.play(0.5, 0.6), false);
    assert.equal(player.playCry(0.5, 0.6), false);
    assert.equal(player.playAlert(0.5, 0.6), false);
    assert.equal(ctx.oscillators.length, 0);
    assert.equal(ctx.panners.length, 0);
  });
});

// --- Fanfare de victoire (plan docs/design/victoire-musique-animation.md §3.2 et §6) ---------

describe('playVictory', () => {
  /** Lecteur dans l'état FINALE (fanfare programmée), avec les oscillateurs de la fanfare. */
  function inVictory(contextOptions) {
    const { ctx, player } = setup(contextOptions);
    player.resume();
    ctx.currentTime = 6;
    assert.equal(player.playVictory(), true);
    return { ctx, player, oscs: ctx.oscillators.slice() };
  }

  test('refusée hors RUNNING : IDLE, SUSPENDED, UNAVAILABLE, FINALE', () => {
    const idle = setup();
    assert.equal(idle.player.playVictory(), false);
    assert.equal(idle.player.state, MONSTER_AUDIO_STATE.IDLE);
    assert.equal(idle.factoryCalls(), 0);

    const suspended = setup();
    suspended.player.resume();
    suspended.player.suspend();
    assert.equal(suspended.player.playVictory(), false);
    assert.equal(suspended.player.state, MONSTER_AUDIO_STATE.SUSPENDED);
    assert.equal(suspended.ctx.oscillators.length, 0);

    const unavailable = createMonsterAudio({ createContext: () => null });
    unavailable.resume();
    assert.equal(unavailable.playVictory(), false);
    assert.equal(unavailable.state, MONSTER_AUDIO_STATE.UNAVAILABLE);

    const { ctx, player, oscs } = inVictory();
    assert.equal(player.playVictory(), false, 'déjà en FINALE');
    assert.equal(player.playSlurp(), false);
    assert.equal(ctx.oscillators.length, oscs.length);
  });

  test('refusée en muet, aucun oscillateur créé', () => {
    const { ctx, player } = setup();
    player.resume();
    player.setMuted(true);
    assert.equal(player.playVictory(), false);
    assert.equal(ctx.oscillators.length, 0);
    assert.notEqual(player.state, MONSTER_AUDIO_STATE.FINALE);
  });

  test('coupe les voix en cours puis programme victorySchedule(currentTime)', () => {
    const { ctx, player } = setup();
    player.resume();
    assert.equal(player.play(0.5), true);
    assert.equal(player.playCry(0.5), true);
    const before = ctx.oscillators.slice();
    ctx.currentTime = 2.5;
    assert.equal(player.playVictory(), true);
    for (const osc of before) assert.equal(osc.stopCalls.length, 2, 'voix antérieure non arrêtée');
    const voices = victorySchedule(2.5);
    assertMatchesSchedule(ctx, ctx.oscillators.slice(before.length), voices);
  });

  test('état FINALE ; aucun bong, cri ni alerte pendant la fanfare ; pas de suspend immédiat', () => {
    const { ctx, player, oscs } = inVictory();
    assert.equal(player.state, MONSTER_AUDIO_STATE.FINALE);
    ctx.currentTime = 100;
    assert.equal(player.play(0.5), false);
    assert.equal(player.playCry(0.5), false);
    assert.equal(player.playAlert(0.5), false);
    assert.equal(ctx.oscillators.length, oscs.length);
    assert.equal(ctx.suspendCalls, 0);
  });

  test('fin naturelle de la dernière voix -> SUSPENDED, contexte suspendu une fois', () => {
    const { ctx, player, oscs } = inVictory();
    for (const osc of oscs.slice(0, -1)) osc.onended();
    assert.equal(player.state, MONSTER_AUDIO_STATE.FINALE, 'encore une voix');
    assert.equal(ctx.suspendCalls, 0);
    oscs[oscs.length - 1].onended();
    assert.equal(player.state, MONSTER_AUDIO_STATE.SUSPENDED);
    assert.equal(ctx.suspendCalls, 1);
    for (const osc of oscs) assert.ok(osc.disconnected >= 1, 'voix non déconnectée');
  });

  test('suspend() en FINALE coupe la fanfare', () => {
    const { ctx, player, oscs } = inVictory();
    player.suspend();
    assert.equal(player.state, MONSTER_AUDIO_STATE.SUSPENDED);
    assert.ok(ctx.suspendCalls >= 1);
    for (const osc of oscs) assert.equal(osc.stopCalls.length, 2, 'fanfare non coupée');
  });

  test('resume() en FINALE coupe la fanfare, nouvelle manche possible', () => {
    const { ctx, player, oscs } = inVictory();
    player.resume();
    assert.equal(player.state, MONSTER_AUDIO_STATE.RUNNING);
    for (const osc of oscs) assert.equal(osc.stopCalls.length, 2, 'fanfare non coupée');
    ctx.currentTime += 10;
    assert.equal(player.play(0.5), true);
    for (const osc of oscs) osc.onended();
    assert.equal(player.state, MONSTER_AUDIO_STATE.RUNNING, 'fin tardive sans effet');
  });

  test('setMuted(true) en FINALE coupe la fanfare', () => {
    const { player, oscs } = inVictory();
    player.setMuted(true);
    assert.equal(player.state, MONSTER_AUDIO_STATE.SUSPENDED);
    for (const osc of oscs) assert.equal(osc.stopCalls.length, 2);
  });

  test('panne de createOscillator -> false sans exception, voix créées nettoyées', () => {
    for (const failAt of [0, 2]) {
      const { ctx, player } = setup({ failOscillatorAt: failAt });
      player.resume();
      let result;
      assert.doesNotThrow(() => { result = player.playVictory(); });
      assert.equal(result, false);
      assert.notEqual(player.state, MONSTER_AUDIO_STATE.FINALE);
      for (const osc of ctx.oscillators) assert.ok(osc.disconnected >= 1, 'voix orpheline');
    }
  });

  test('createGain qui lève -> false sans exception', () => {
    const { ctx, player } = setup();
    player.resume();
    ctx.createGain = () => { throw new Error('createGain failure'); };
    let result;
    assert.doesNotThrow(() => { result = player.playVictory(); });
    assert.equal(result, false);
  });

  test('non-régression : playSlurp inchangé (3 voix conformes à slurpSchedule)', () => {
    const { ctx, player } = setup();
    player.resume();
    ctx.currentTime = 1.5;
    assert.equal(player.playSlurp(), true);
    assertMatchesSchedule(ctx, ctx.oscillators, slurpSchedule(1.5));
    assert.equal(player.state, MONSTER_AUDIO_STATE.FINALE);
    assert.equal(player.playVictory(), false, 'pas de fanfare par-dessus le sluuurp');
  });
});

// --- Version Chasse (plan docs/design/version-tir.md §4.3 et §6) -------------------------
describe('playShot, playExplosion, playRespawn (version Chasse)', () => {
  test('playShot : 2 voix conformes à shotSchedule, sans filtre, centre', () => {
    const { ctx, player } = setup();
    player.resume();
    ctx.currentTime = 2;
    assert.equal(player.playShot(), true);
    assert.equal(ctx.oscillators.length, 2);
    assert.equal(ctx.filters.length, 0);
    assertMatchesSchedule(ctx, ctx.oscillators, shotSchedule(2));
  });

  test('playExplosion : 3 voix filtrées conformes à explosionSchedule', () => {
    const { ctx, player } = setup();
    player.resume();
    ctx.currentTime = 3;
    assert.equal(player.playExplosion(0.5), true);
    assert.equal(ctx.oscillators.length, 3);
    assert.equal(ctx.filters.length, 3);
    assertMatchesSchedule(ctx, ctx.oscillators, explosionSchedule(3, 0.5));
  });

  test('playRespawn : 2 voix conformes à respawnSchedule ; gain par défaut', () => {
    const { ctx, player } = setup();
    player.resume();
    ctx.currentTime = 1;
    assert.equal(player.playRespawn(), true);
    assertMatchesSchedule(ctx, ctx.oscillators, respawnSchedule(1, RESPAWN_SOUND.gain));
  });

  test('gain borné à 1 ; gain invalide ou <= 0 -> false', () => {
    const { ctx, player } = setup();
    player.resume();
    assert.equal(player.playExplosion(5), true);
    assertMatchesSchedule(ctx, ctx.oscillators, explosionSchedule(0, 1));
    ctx.currentTime = 10;
    for (const g of [0, -1, NaN, Infinity, '0.5', undefined]) {
      assert.equal(player.playExplosion(g), false, String(g));
    }
    assert.equal(player.playRespawn(0), false);
    assert.equal(player.playRespawn(NaN), false);
  });

  test('délais propres : tir 0,4 s, explosion 0,15 s, réapparition 0,5 s, indépendants', () => {
    const { ctx, player } = setup();
    player.resume();
    ctx.currentTime = 5;
    assert.equal(player.playShot(), true);
    assert.equal(player.playExplosion(0.5), true, 'délais indépendants entre types');
    assert.equal(player.playRespawn(), true);
    ctx.currentTime = 5 + SHOT_SOUND.minInterval - 0.01;
    assert.equal(player.playShot(), false);
    assert.equal(player.playExplosion(0.5), true, 'explosion : 0,15 s écoulées');
    assert.equal(player.playRespawn(), false);
    ctx.currentTime = 5 + SHOT_SOUND.minInterval;
    assert.equal(player.playShot(), true);
    ctx.currentTime = 5 + SHOT_SOUND.minInterval - 0.01 + 0.14; // 0,14 s après la 2e explosion
    assert.equal(player.playExplosion(0.5), false);
    assert.equal(player.playRespawn(), true);
  });

  test('refus avant resume (IDLE), en muet, suspendu et en FINALE', () => {
    const idle = setup();
    assert.equal(idle.player.playShot(), false);
    assert.equal(idle.player.playExplosion(0.5), false);
    assert.equal(idle.player.playRespawn(), false);
    const muted = setup();
    muted.player.resume();
    muted.player.setMuted(true);
    assert.equal(muted.player.playShot(), false);
    assert.equal(muted.player.playExplosion(0.5), false);
    assert.equal(muted.player.playRespawn(), false);
    const suspended = setup();
    suspended.player.resume();
    suspended.player.suspend();
    assert.equal(suspended.player.playShot(), false);
    const { player } = inFinale();
    assert.equal(player.playShot(), false);
    assert.equal(player.playExplosion(0.5), false);
    assert.equal(player.playRespawn(), false);
  });

  test('contexte indisponible : false sans exception', () => {
    const player = createMonsterAudio({ createContext: () => null });
    player.resume();
    assert.doesNotThrow(() => {
      assert.equal(player.playShot(), false);
      assert.equal(player.playExplosion(0.5), false);
      assert.equal(player.playRespawn(), false);
    });
  });

  test('coupés par playSlurp, playVictory et suspend', () => {
    for (const cut of [(p) => p.playSlurp(), (p) => p.playVictory(), (p) => p.suspend()]) {
      const { ctx, player } = setup();
      player.resume();
      player.playShot();
      player.playExplosion(0.5);
      player.playRespawn();
      const before = ctx.oscillators.slice();
      assert.equal(before.length, 7);
      cut(player);
      for (const osc of before) assert.ok(osc.stopCalls.length >= 2, 'voix stoppée par la coupure');
    }
  });

  test('pannes absorbées : oscillateur ou filtre qui lève -> false, voix libérées', () => {
    for (const [method, opts] of [
      ['playShot', { failOscillatorAt: 1 }],
      ['playExplosion', { failOscillatorAt: 2 }],
      ['playExplosion', { failFilterAt: 1 }],
      ['playRespawn', { failOscillatorAt: 1 }],
    ]) {
      const { ctx, player } = setup(opts);
      player.resume();
      let result;
      assert.doesNotThrow(() => { result = player[method](0.5); });
      assert.equal(result, false, `${method} ${JSON.stringify(opts)}`);
      for (const osc of ctx.oscillators) assert.ok(osc.disconnected >= 1, 'voix orpheline');
    }
  });

  test('un échec ne consomme pas le délai : réessai possible une fois la panne levée', () => {
    const { ctx, player } = setup();
    player.resume();
    const create = ctx.createOscillator;
    ctx.createOscillator = () => { throw new Error('createOscillator failure'); };
    assert.equal(player.playShot(), false);
    ctx.createOscillator = create;
    assert.equal(player.playShot(), true);
  });

  test('aucun createBuffer ni createBufferSource dans le module audio', () => {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    for (const file of ['monster-audio.js', 'shooter-sounds.js']) {
      const src = readFileSync(path.join(dir, '..', '..', 'src', 'audio', file), 'utf8');
      assert.doesNotMatch(src, /createBuffer/, file);
    }
  });

  test('non-régression : play, playCry et playAlert gardent leurs délais séparés', () => {
    const { ctx, player } = setup();
    player.resume();
    ctx.currentTime = 1;
    assert.equal(player.playShot(), true);
    assert.equal(player.play(0.5), true);
    assert.equal(player.playCry(0.2), true);
    assert.equal(player.playAlert(0.2), true);
  });
});
