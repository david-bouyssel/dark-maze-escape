// Tests unitaires de la partition de la fanfare de victoire (plan
// docs/design/victoire-musique-animation.md §3.1 et §6) : invariants, gel, erreurs, pureté.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { VICTORY_MUSIC, VICTORY_SYNTH, victorySchedule } from '../../src/audio/victory-music.js';
import { BONG_SYNTH } from '../../src/audio/bong.js';

const EPS = 1e-9;
const RAMPS = new Set(['set', 'linear', 'exponential']);

/** Fin d'une voix : dernier point de son enveloppe (avant l'arrêt de l'oscillateur). */
const voiceEnd = (v) => v.gain[v.gain.length - 1].time;
/** Gain crête d'une voix. */
const peakOf = (v) => Math.max(...v.gain.map((p) => p.value));

/** Gain total des voix qui sonnent à l'instant t (enveloppes interpolées). */
function gainAt(voices, t) {
  let total = 0;
  for (const v of voices) {
    const pts = v.gain;
    if (t < pts[0].time || t > pts[pts.length - 1].time) continue;
    let value = pts[0].value;
    for (let i = 1; i < pts.length; i += 1) {
      const a = pts[i - 1];
      const b = pts[i];
      if (t >= a.time && t <= b.time) {
        const u = b.time === a.time ? 1 : (t - a.time) / (b.time - a.time);
        value = a.value + (b.value - a.value) * u;
        break;
      }
    }
    total += value;
  }
  return total;
}

function isDeepFrozen(value) {
  if (value === null || typeof value !== 'object') return true;
  if (!Object.isFrozen(value)) return false;
  return Object.values(value).every(isDeepFrozen);
}

describe('VICTORY_MUSIC et VICTORY_SYNTH', () => {
  test('constantes gelées en profondeur', () => {
    assert.ok(isDeepFrozen(VICTORY_MUSIC));
    assert.ok(isDeepFrozen(VICTORY_SYNTH));
  });

  test('gain par défaut dans ]0, 1], durée 2,6 s', () => {
    assert.ok(VICTORY_MUSIC.gain > 0 && VICTORY_MUSIC.gain <= 1);
    assert.equal(VICTORY_MUSIC.duration, 2.6);
  });
});

describe('victorySchedule : invariants', () => {
  const start = 3;
  const voices = victorySchedule(start);

  test('au moins une voix, triées par début, toutes après startTime', () => {
    assert.ok(voices.length >= 4, 'arpège + accord');
    for (let i = 1; i < voices.length; i += 1) {
      assert.ok(voices[i].start >= voices[i - 1].start, `voix ${i} non triée`);
    }
    for (const v of voices) assert.ok(v.start >= start - EPS);
    assert.ok(Math.abs(voices[0].start - start) < EPS, 'la fanfare commence tout de suite');
  });

  test('forme SynthVoice : wave, start, stop, frequency, gain, filter ; rampes connues', () => {
    for (const v of voices) {
      assert.equal(typeof v.wave, 'string');
      assert.ok(['sine', 'triangle', 'square', 'sawtooth'].includes(v.wave));
      assert.ok(Number.isFinite(v.start) && Number.isFinite(v.stop));
      assert.ok(v.stop > v.start);
      assert.ok(Array.isArray(v.frequency) && v.frequency.length >= 1);
      assert.ok(Array.isArray(v.gain) && v.gain.length >= 2);
      for (const p of [...v.frequency, ...v.gain]) {
        assert.ok(RAMPS.has(p.ramp), `rampe inconnue ${p.ramp}`);
        assert.ok(Number.isFinite(p.time) && Number.isFinite(p.value));
      }
      assert.equal(v.frequency[0].ramp, 'set');
      assert.equal(v.gain[0].ramp, 'set');
      assert.ok(v.filter === null || v.filter === undefined || typeof v.filter === 'object');
    }
  });

  test('points d\'automation dans l\'ordre du temps, entre start et stop', () => {
    for (const v of voices) {
      for (const pts of [v.frequency, v.gain]) {
        for (let i = 1; i < pts.length; i += 1) assert.ok(pts[i].time >= pts[i - 1].time);
        for (const p of pts) assert.ok(p.time >= v.start - EPS && p.time <= v.stop + EPS);
      }
    }
  });

  test('toutes les fréquences >= 400 Hz, au-dessus des bongs graves', () => {
    const bongMax = Math.max(...BONG_SYNTH.hits.flatMap((h) => [h.frequency, h.startFrequency ?? 0]
      .filter(Number.isFinite)));
    for (const v of voices) {
      for (const p of v.frequency) {
        assert.ok(p.value >= 400, `fréquence ${p.value} < 400 Hz`);
        assert.ok(p.value > bongMax);
      }
    }
  });

  test('arpège montant : la première note est plus grave que la plus aiguë de l\'arpège', () => {
    const first = voices[0].frequency[0].value;
    const triangles = voices.filter((v) => v.start < start + 0.95 - EPS);
    assert.ok(triangles.length >= 2, 'arpège de plusieurs notes');
    for (let i = 1; i < triangles.length; i += 1) {
      assert.ok(triangles[i].frequency[0].value > triangles[i - 1].frequency[0].value, 'arpège non montant');
    }
    assert.ok(first < triangles[triangles.length - 1].frequency[0].value);
  });

  test('fin <= duration : enveloppes et arrêts dans la durée de la fanfare (marge de release)', () => {
    for (const v of voices) {
      assert.ok(voiceEnd(v) <= start + VICTORY_MUSIC.duration + EPS, `fin ${voiceEnd(v)}`);
      assert.ok(v.stop <= start + VICTORY_MUSIC.duration + 0.1 + EPS, `stop ${v.stop}`);
    }
    const last = Math.max(...voices.map(voiceEnd));
    assert.ok(last >= start + VICTORY_MUSIC.duration - 0.1, 'fanfare plus courte que prévu');
  });

  test('attaques >= 10 ms (pas de clic) : enveloppe de 0 au départ, crête atteinte après 10 ms', () => {
    for (const v of voices) {
      assert.equal(v.gain[0].value, 0, 'enveloppe non nulle au départ');
      const peak = peakOf(v);
      const reach = v.gain.find((p) => p.value === peak);
      assert.ok(reach.time - v.start >= 0.01 - EPS, `attaque ${reach.time - v.start}`);
    }
  });

  test('gains finis dans ]0, 1] et fin quasi nulle', () => {
    for (const v of voices) {
      const peak = peakOf(v);
      assert.ok(peak > 0 && peak <= 1);
      for (const p of v.gain) assert.ok(p.value >= 0 && p.value <= 1);
      for (const p of v.gain.filter((q) => q.ramp === 'exponential')) {
        assert.ok(p.value > 0, 'rampe exponentielle vers 0 interdite');
      }
      assert.ok(v.gain[v.gain.length - 1].value < 0.01);
    }
  });

  test('somme des gains crête <= 0,6 au gain par défaut', () => {
    const vs = victorySchedule(0);
    const times = vs.flatMap((v) => v.gain.map((p) => p.time));
    for (let t = 0; t <= VICTORY_MUSIC.duration; t += 0.005) times.push(t);
    for (const t of times) {
      assert.ok(gainAt(vs, t) <= 0.6 + EPS, `somme ${gainAt(vs, t)} à ${t}`);
    }
    assert.ok(voices.reduce((s, v) => s + peakOf(v), 0) <= 0.6 + EPS, 'somme des crêtes');
  });

  test('gain proportionnel : gain 2x -> crêtes 2x', () => {
    const a = victorySchedule(0, 0.2);
    const b = victorySchedule(0, 0.4);
    a.forEach((v, i) => assert.ok(Math.abs(peakOf(b[i]) - 2 * peakOf(v)) < 1e-9));
  });

  test('translation : startTime décale tout sans changer la forme', () => {
    const a = victorySchedule(0);
    const b = victorySchedule(10);
    a.forEach((v, i) => {
      assert.ok(Math.abs(b[i].start - v.start - 10) < EPS);
      assert.ok(Math.abs(b[i].stop - v.stop - 10) < EPS);
      assert.deepEqual(b[i].frequency.map((p) => p.value), v.frequency.map((p) => p.value));
    });
  });

  test('gel profond et déterminisme', () => {
    assert.ok(isDeepFrozen(voices));
    assert.deepEqual(victorySchedule(start), voices);
    assert.throws(() => { voices[0].start = 0; }, TypeError);
  });

  test('gain omis = VICTORY_MUSIC.gain', () => {
    assert.deepEqual(victorySchedule(1), victorySchedule(1, VICTORY_MUSIC.gain));
  });
});

describe('victorySchedule : erreurs', () => {
  test('startTime négatif -> RangeError ; NaN, Infinity, non nombre -> TypeError', () => {
    assert.throws(() => victorySchedule(-0.1), RangeError);
    for (const bad of [NaN, Infinity, -Infinity, '1', null, undefined, {}]) {
      assert.throws(() => victorySchedule(bad), TypeError, String(bad));
    }
  });

  test('gain hors ]0, 1] -> RangeError ; non fini -> TypeError', () => {
    for (const bad of [0, -0.1, 1.0001, 5]) assert.throws(() => victorySchedule(0, bad), RangeError, String(bad));
    for (const bad of [NaN, Infinity, '0.5', null]) assert.throws(() => victorySchedule(0, bad), TypeError, String(bad));
    assert.doesNotThrow(() => victorySchedule(0, 1));
    assert.doesNotThrow(() => victorySchedule(0, 1e-6));
  });
});

describe('victory-music.js : pureté', () => {
  const source = readFileSync(new URL('../../src/audio/victory-music.js', import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');

  test('ni Web Audio, ni DOM, ni aléa, ni horloge', () => {
    assert.doesNotMatch(source, /AudioContext|\.create\w+\s*\(|\.connect\s*\(|\.start\s*\(|AudioParam|\bctx\b/);
    assert.doesNotMatch(source, /\bdocument\b|\bwindow\b|\bnavigator\b|\bglobalThis\b|requestAnimationFrame/);
    assert.doesNotMatch(source, /Math\.random|\bDate\b|\bperformance\b|setTimeout|setInterval/);
  });

  test('imports : aucun, ou ./monster-cries.js seulement', () => {
    const imports = [...source.matchAll(/^\s*import\b[^;]*?from\s*['"]([^'"]+)['"]/gm)].map((m) => m[1]);
    for (const spec of imports) assert.equal(spec, './monster-cries.js');
    assert.doesNotMatch(source, /\bimport\s*\(/);
  });
});
