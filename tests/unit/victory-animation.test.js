// Tests unitaires de l'animation de victoire (plan docs/design/victoire-musique-animation.md
// §3.3 et §6) : particules déterministes, état d'une image, reducedMotion, gel, erreurs, imports.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  VICTORY_ANIMATION, createVictoryParticles, victoryFrame,
} from '../../src/render/victory-animation.js';

const D = VICTORY_ANIMATION.duration;

function isDeepFrozen(value) {
  if (value === null || typeof value !== 'object') return true;
  if (!Object.isFrozen(value)) return false;
  return Object.values(value).every(isDeepFrozen);
}

describe('VICTORY_ANIMATION', () => {
  test('gelé ; durée 2,4 s, 70 particules, graine fixe', () => {
    assert.ok(Object.isFrozen(VICTORY_ANIMATION));
    assert.equal(VICTORY_ANIMATION.duration, 2.4);
    assert.equal(VICTORY_ANIMATION.particleCount, 70);
    assert.equal(VICTORY_ANIMATION.seed, 0x5EC0DE);
  });
});

describe('createVictoryParticles', () => {
  test('nombre par défaut = particleCount ; nombre exact demandé', () => {
    assert.equal(createVictoryParticles().length, VICTORY_ANIMATION.particleCount);
    assert.equal(createVictoryParticles(5).length, 5);
    assert.equal(createVictoryParticles(0).length, 0);
  });

  test('déterministe : même graine -> mêmes valeurs ; défaut = graine du module', () => {
    assert.deepEqual(createVictoryParticles(30, 7), createVictoryParticles(30, 7));
    assert.deepEqual(createVictoryParticles(), createVictoryParticles(VICTORY_ANIMATION.particleCount, VICTORY_ANIMATION.seed));
    assert.notDeepEqual(createVictoryParticles(30, 7), createVictoryParticles(30, 8));
  });

  test('valeurs dans les bornes : x0 et phase dans [0, 1], speed et size finis > 0', () => {
    for (const p of createVictoryParticles(200, 123)) {
      assert.ok(p.x0 >= 0 && p.x0 <= 1, `x0 ${p.x0}`);
      assert.ok(p.phase >= 0 && p.phase <= 1, `phase ${p.phase}`);
      assert.ok(Number.isFinite(p.speed) && p.speed > 0);
      assert.ok(Number.isFinite(p.size) && p.size > 0);
    }
  });

  test('gel profond', () => {
    const particles = createVictoryParticles(10);
    assert.ok(isDeepFrozen(particles));
    assert.throws(() => { particles[0].x0 = 2; }, TypeError);
  });

  test('count invalide -> erreur', () => {
    for (const bad of [-1, 1.5, NaN, '3']) {
      assert.throws(() => createVictoryParticles(bad), (e) => e instanceof TypeError || e instanceof RangeError);
    }
  });
});

describe('victoryFrame', () => {
  const particles = createVictoryParticles();

  test('glow croissant de 0 à 1, borné ; égal à 1 dès 1,6 s', () => {
    assert.equal(victoryFrame(particles, 0).glow, 0);
    let prev = -1;
    for (let t = 0; t <= D; t += 0.05) {
      const { glow } = victoryFrame(particles, t);
      assert.ok(glow >= 0 && glow <= 1, `glow ${glow}`);
      assert.ok(glow >= prev - 1e-12, `glow décroissant à ${t}`);
      prev = glow;
    }
    assert.ok(Math.abs(victoryFrame(particles, 1.6).glow - 1) < 1e-9);
    assert.equal(victoryFrame(particles, D).glow, 1);
  });

  test('glow ease-out : à mi-montée, plus de la moitié', () => {
    assert.ok(victoryFrame(particles, 0.8).glow > 0.5);
  });

  test('flash : nul à 0 et à la fin, un seul pic <= 0,35 vers 0,9 s', () => {
    assert.equal(victoryFrame(particles, 0).flash, 0);
    assert.equal(victoryFrame(particles, D).flash, 0);
    const samples = [];
    for (let t = 0; t <= D + 1e-9; t += 0.01) samples.push(victoryFrame(particles, t).flash);
    const max = Math.max(...samples);
    assert.ok(max > 0 && max <= 0.35 + 1e-9, `pic ${max}`);
    assert.ok(Math.abs(victoryFrame(particles, 0.9).flash - max) < 0.02, 'pic à 0,9 s');
    // Un seul pic : monte puis descend, jamais de seconde montée (pas de clignotement).
    let rising = true;
    for (let i = 1; i < samples.length; i += 1) {
      if (samples[i] < samples[i - 1] - 1e-12) rising = false;
      else if (!rising) assert.ok(samples[i] <= samples[i - 1] + 1e-12, `seconde montée à ${i / 100} s`);
    }
  });

  test('done : faux avant la durée, vrai à la durée et au-delà', () => {
    assert.equal(victoryFrame(particles, 0).done, false);
    assert.equal(victoryFrame(particles, D - 0.01).done, false);
    assert.equal(victoryFrame(particles, D).done, true);
    assert.equal(victoryFrame(particles, D + 5).done, true);
  });

  test('t borné : négatif -> image de 0, au-delà -> image de la durée', () => {
    const neg = victoryFrame(particles, -3);
    const zero = victoryFrame(particles, 0);
    assert.equal(neg.glow, zero.glow);
    assert.equal(neg.flash, zero.flash);
    assert.deepEqual(neg.particles, zero.particles);
    const far = victoryFrame(particles, 100);
    const end = victoryFrame(particles, D);
    assert.equal(far.glow, end.glow);
    assert.deepEqual(far.particles, end.particles);
    assert.equal(victoryFrame(particles, Infinity).glow, 1);
  });

  test('particules : une par entrée, coordonnées normalisées, alpha 0 hors écran', () => {
    for (const t of [0, 0.4, 1, 1.8, D]) {
      const frame = victoryFrame(particles, t);
      assert.equal(frame.particles.length, particles.length);
      for (const p of frame.particles) {
        for (const k of ['x', 'y', 'size', 'alpha']) assert.ok(Number.isFinite(p[k]), `${k} non fini`);
        assert.ok(p.alpha >= 0 && p.alpha <= 1);
        assert.ok(p.x >= 0 && p.x <= 1, `x ${p.x}`);
        if (p.y < 0 || p.y > 1) assert.equal(p.alpha, 0, 'particule hors écran visible');
      }
    }
  });

  test('particules montantes : y décroît avec le temps', () => {
    const a = victoryFrame(particles, 0.5).particles;
    const b = victoryFrame(particles, 1.5).particles;
    a.forEach((p, i) => assert.ok(b[i].y < p.y, `particule ${i} ne monte pas`));
  });

  test('étincelles visibles en cours d\'animation', () => {
    const visible = victoryFrame(particles, 0.8).particles.filter((p) => p.alpha > 0);
    assert.ok(visible.length > 0);
  });

  test('reducedMotion : glow 1, flash 0, aucune particule, done, quel que soit t', () => {
    for (const t of [0, 1, D, -1]) {
      const frame = victoryFrame(particles, t, { reducedMotion: true });
      assert.equal(frame.glow, 1);
      assert.equal(frame.flash, 0);
      assert.equal(frame.particles.length, 0);
      assert.equal(frame.done, true);
    }
    assert.equal(victoryFrame(particles, 0, { reducedMotion: false }).done, false);
    assert.equal(victoryFrame(particles, 0, {}).done, false);
  });

  test('image gelée en profondeur, déterministe', () => {
    const frame = victoryFrame(particles, 1.2);
    assert.ok(isDeepFrozen(frame));
    assert.deepEqual(victoryFrame(particles, 1.2), frame);
    assert.ok(isDeepFrozen(victoryFrame(particles, 0, { reducedMotion: true })));
  });

  test('erreurs : particles non tableau, t non nombre -> TypeError', () => {
    for (const bad of [null, undefined, {}, 'abc', 3]) {
      assert.throws(() => victoryFrame(bad, 0), TypeError);
    }
    for (const bad of ['1', null, undefined, {}, NaN]) {
      assert.throws(() => victoryFrame(particles, bad), TypeError, String(bad));
    }
  });

  test('tableau vide accepté', () => {
    assert.equal(victoryFrame([], 1).particles.length, 0);
  });
});

describe('victory-animation.js : pureté', () => {
  const source = readFileSync(new URL('../../src/render/victory-animation.js', import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');

  test('n\'importe que ../maze/random.js', () => {
    const imports = [...source.matchAll(/^\s*import\b[^;]*?from\s*['"]([^'"]+)['"]/gm)].map((m) => m[1]);
    assert.deepEqual(imports, ['../maze/random.js']);
    assert.doesNotMatch(source, /\bimport\s*\(/);
  });

  test('ni DOM, ni canvas, ni aléa global, ni horloge', () => {
    assert.doesNotMatch(source, /\bdocument\b|\bwindow\b|getContext|fillRect|requestAnimationFrame/);
    assert.doesNotMatch(source, /Math\.random|\bDate\b|\bperformance\b|setTimeout|setInterval/);
  });
});
