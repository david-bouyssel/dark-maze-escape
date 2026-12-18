// Tests de src/audio/shooter-sounds.js, d'après docs/design/version-tir.md §4.3.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  EXPLOSION_EVENT_TYPE, EXPLOSION_SOUND, RESPAWN_EVENT_TYPE, RESPAWN_SOUND, SHOT_EVENT_TYPE,
  SHOT_SOUND, explosionGain, explosionSchedule, respawnSchedule, selectExplosionGain,
  selectLoudestEvent, selectRespawnGain, selectShotGain, shotSchedule,
} from '../../src/audio/shooter-sounds.js';
import { BONG } from '../../src/audio/bong.js';

const lastValue = (points) => points[points.length - 1].value;

describe('constantes', () => {
  test('gelées, valeurs du plan', () => {
    for (const c of [SHOT_SOUND, EXPLOSION_SOUND, RESPAWN_SOUND]) assert.ok(Object.isFrozen(c));
    assert.equal(SHOT_SOUND.gain, 0.3);
    assert.equal(SHOT_SOUND.minInterval, 0.4);
    assert.equal(EXPLOSION_SOUND.minInterval, 0.15);
    assert.equal(RESPAWN_SOUND.gain, 0.3);
    assert.equal(RESPAWN_SOUND.minInterval, 0.5);
  });

  test('types d\'événements égaux à ceux de SHOOTER_EVENT (valeurs recopiées)', () => {
    assert.equal(SHOT_EVENT_TYPE, 'shot');
    assert.equal(EXPLOSION_EVENT_TYPE, 'explosion');
    assert.equal(RESPAWN_EVENT_TYPE, 'respawn');
  });

  test('durée du tir inférieure à son délai mini, lui-même sous la cadence de tir', () => {
    assert.ok(SHOT_SOUND.duration < SHOT_SOUND.minInterval);
    assert.ok(SHOT_SOUND.minInterval < 0.5, 'délai du tir < cadence de tir');
  });
});

describe('shotSchedule', () => {
  const voices = shotSchedule(2);
  test('2 voix, sans filtre, aiguës et descendantes', () => {
    assert.equal(voices.length, 2);
    assert.deepEqual(voices.map((v) => v.wave), ['sine', 'triangle']);
    for (const v of voices) {
      assert.equal(v.filter, null);
      assert.ok(v.frequency[0].value >= 1400 - 1e-9);
      assert.ok(lastValue(v.frequency) < v.frequency[0].value);
      assert.equal(v.frequency[0].time, v.start);
      assert.equal(v.start, 2);
    }
    assert.equal(voices[0].frequency[0].value, 1400);
    assert.equal(lastValue(voices[0].frequency), 380);
    assert.equal(voices[1].frequency[0].value, 2100);
  });
  test('durée 0,18 s + release < délai mini ; attaque 5 ms', () => {
    for (const v of voices) {
      assert.ok(v.stop - v.start < SHOT_SOUND.minInterval);
      assert.ok(Math.abs(v.gain[1].time - v.start - 0.005) < 1e-9);
      assert.equal(v.gain[0].ramp, 'set');
      assert.equal(v.gain[0].value, 0);
    }
  });
  test('gain 0 -> vide ; invalide -> erreurs ; gel', () => {
    assert.deepEqual([...shotSchedule(0, 0)], []);
    assert.throws(() => shotSchedule(-1), RangeError);
    assert.throws(() => shotSchedule(0, 1.5), RangeError);
    assert.throws(() => shotSchedule(NaN), TypeError);
    assert.throws(() => shotSchedule(0, '0.3'), TypeError);
    assert.ok(Object.isFrozen(voices) && voices.every(Object.isFrozen));
  });
});

describe('explosionSchedule', () => {
  const voices = explosionSchedule(1, 0.7);
  test('3 voix graves qui glissent vers 35-50 Hz (fin <= 60 Hz), passe-bas qui se ferme', () => {
    assert.equal(voices.length, 3);
    assert.deepEqual(voices.map((v) => v.frequency[0].value), [110, 157, 231]);
    for (const v of voices) {
      assert.ok(['sawtooth', 'square'].includes(v.wave));
      const end = lastValue(v.frequency);
      assert.ok(end >= 35 && end <= 50, `fin ${end}`);
      assert.equal(v.filter.type, 'lowpass');
      assert.equal(v.filter.frequency[0].value, 2400);
      assert.equal(lastValue(v.filter.frequency), 180);
    }
  });
  test('enveloppe : attaque 4 ms, décroissance 0,75 s, somme des crêtes <= gain', () => {
    for (const v of voices) {
      assert.ok(Math.abs(v.gain[1].time - 1 - 0.004) < 1e-9);
      assert.ok(Math.abs(v.gain[2].time - 1 - 0.75) < 1e-9);
    }
    const sum = voices.reduce((s, v) => s + v.gain[1].value, 0);
    assert.ok(sum <= 0.7 + 1e-9 && sum > 0.5);
  });
  test('gain 0 -> vide ; erreurs', () => {
    assert.deepEqual([...explosionSchedule(0, 0)], []);
    assert.throws(() => explosionSchedule(0, 2), RangeError);
    assert.throws(() => explosionSchedule(-1, 0.5), RangeError);
    assert.throws(() => explosionSchedule(0, NaN), TypeError);
  });
});

describe('respawnSchedule', () => {
  const voices = respawnSchedule(3);
  test('2 voix montantes, vibrato, passe-bande 600 Hz, octave sous pour le triangle', () => {
    assert.equal(voices.length, 2);
    assert.equal(voices[0].wave, 'sine');
    assert.equal(voices[1].wave, 'triangle');
    assert.equal(voices[0].frequency[0].value, 140);
    assert.equal(lastValue(voices[0].frequency), 620);
    assert.equal(voices[1].frequency[0].value, 70);
    assert.equal(lastValue(voices[1].frequency), 310);
    for (const v of voices) {
      assert.ok(v.frequency.length > 5, 'points de vibrato');
      assert.ok(v.frequency.some((p) => p.ramp === 'linear'));
      assert.equal(v.filter.type, 'bandpass');
      assert.equal(v.filter.frequency[0].value, 600);
    }
  });
  test('invariants : premier point set, temps croissants dans [start, stop], valeurs > 0', () => {
    for (const v of voices) {
      for (const list of [v.frequency, v.gain, v.filter.frequency]) {
        assert.equal(list[0].ramp, 'set');
        assert.equal(list[0].time, v.start);
        for (let i = 1; i < list.length; i++) assert.ok(list[i].time >= list[i - 1].time);
        assert.ok(list.every((p) => p.time >= v.start && p.time <= v.stop));
      }
      assert.ok(v.frequency.every((p) => p.value > 0));
      assert.ok(v.gain.filter((p) => p.ramp === 'exponential').every((p) => p.value > 0));
    }
  });
  test('fondu de sortie : le gain finit au plancher', () => {
    for (const v of voices) assert.equal(lastValue(v.gain), RESPAWN_SOUND.floorGain);
  });
  test('gain 0 -> vide ; erreurs', () => {
    assert.deepEqual([...respawnSchedule(0, 0)], []);
    assert.throws(() => respawnSchedule(0, -0.1), RangeError);
    assert.throws(() => respawnSchedule(Infinity), TypeError);
  });
});

describe('explosionGain', () => {
  test('bornes [0,25 ; 0,7], Infinity -> 0,25, décroissant', () => {
    assert.equal(explosionGain(0), 0.7);
    assert.equal(explosionGain(BONG.nearDistance), 0.7);
    assert.equal(explosionGain(Infinity), 0.25);
    assert.equal(explosionGain(BONG.silenceDistance), 0.25);
    let previous = Infinity;
    for (const d of [2, 5, 10, 20, 30, 36, 100]) {
      const g = explosionGain(d);
      assert.ok(g >= 0.25 && g <= 0.7 && g <= previous);
      previous = g;
    }
  });
  test('erreurs', () => {
    assert.throws(() => explosionGain(-1), RangeError);
    assert.throws(() => explosionGain(NaN), TypeError);
    assert.throws(() => explosionGain('3'), TypeError);
  });
});

describe('sélecteurs et selectLoudestEvent', () => {
  const events = [
    { type: 'turn', pathDistance: 1 },
    { type: 'explosion', pathDistance: 20, x: 1, y: 1 },
    { type: 'explosion', pathDistance: 4, x: 2, y: 2 },
    { type: 'shot', x: 0, y: 0 },
    { type: 'respawn', pathDistance: 8, x: 3, y: 3 },
  ];
  test('gains fixes ou maximum, 0 sans événement du type', () => {
    assert.equal(selectShotGain(events), 0.3);
    assert.equal(selectRespawnGain(events), 0.3);
    assert.equal(selectExplosionGain(events), explosionGain(4));
    assert.equal(selectShotGain([]), 0);
    assert.equal(selectRespawnGain([events[0]]), 0);
    assert.equal(selectExplosionGain([events[0]]), 0);
  });
  test('erreurs de forme', () => {
    for (const fn of [selectShotGain, selectRespawnGain, selectExplosionGain]) {
      assert.throws(() => fn('x'), TypeError);
      assert.throws(() => fn([null]), TypeError);
    }
  });
  test('selectLoudestEvent : le plus fort, premier à égalité, null sans gain', () => {
    assert.equal(selectLoudestEvent(events, selectExplosionGain), events[2]);
    assert.equal(selectLoudestEvent(events, selectRespawnGain), events[4]);
    assert.equal(selectLoudestEvent([events[0]], selectShotGain), null);
    assert.equal(selectLoudestEvent([], selectShotGain), null);
    const a = { type: 'explosion', pathDistance: 6 };
    const b = { type: 'explosion', pathDistance: 6 };
    assert.equal(selectLoudestEvent([a, b], selectExplosionGain), a);
    assert.throws(() => selectLoudestEvent('x', selectShotGain), TypeError);
    assert.throws(() => selectLoudestEvent([], null), TypeError);
  });
});

describe('pureté', () => {
  test('n\'importe que ./bong.js ; aucun buffer ni Math.random', () => {
    const src = readFileSync(new URL('../../src/audio/shooter-sounds.js', import.meta.url), 'utf8');
    const imports = [...src.matchAll(/^import .* from '([^']+)'/gms)].map((m) => m[1]);
    assert.deepEqual(imports, ['./bong.js']);
    assert.doesNotMatch(src, /createBuffer|Math\.random|AudioContext/);
  });
});
