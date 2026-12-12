// Tests unitaires du dessin de l'animation de victoire (plan
// docs/design/victoire-musique-animation.md §3.4 et §6) : faux contexte 2D, globalAlpha remis à 1,
// aucune exception avec un contexte null, couleurs de la palette, imports.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { drawVictoryOverlay } from '../../src/render/victory-renderer.js';
import { createVictoryParticles, victoryFrame } from '../../src/render/victory-animation.js';
import { PALETTE } from '../../src/render/palette.js';

/** Faux contexte 2D : journalise fillRect (avec style et alpha courants) et les dégradés. */
function fakeCtx() {
  const ctx = {
    globalAlpha: 1,
    fillStyle: '#000000',
    rects: [],
    gradients: [],
    alphas: [],
    setTransform() {},
    save() {},
    restore() {},
    beginPath() {},
    arc() {},
    fill() { ctx.rects.push({ style: ctx.fillStyle, alpha: ctx.globalAlpha }); },
    fillRect(x, y, w, h) { ctx.rects.push({ x, y, w, h, style: ctx.fillStyle, alpha: ctx.globalAlpha }); },
    createRadialGradient(...args) {
      const g = { args, stops: [], addColorStop(o, c) { this.stops.push([o, c]); } };
      ctx.gradients.push(g);
      return g;
    },
    createLinearGradient(...args) {
      const g = { args, stops: [], addColorStop(o, c) { this.stops.push([o, c]); } };
      ctx.gradients.push(g);
      return g;
    },
  };
  return ctx;
}

const fakeCanvas = (ctx, width = 400, height = 300) => ({
  width, height, clientWidth: width, clientHeight: height, getContext: () => ctx,
});

const particles = createVictoryParticles();

describe('palette', () => {
  test('clés victoryGlow, victoryFlash, victorySpark : couleurs #rrggbb', () => {
    for (const key of ['victoryGlow', 'victoryFlash', 'victorySpark']) {
      assert.match(PALETTE[key], /^#[0-9a-f]{6}$/i, key);
    }
  });
});

describe('drawVictoryOverlay', () => {
  test('globalAlpha remis à 1 après le dessin, à chaque instant', () => {
    for (const t of [0, 0.3, 0.9, 1.6, 2.4]) {
      const ctx = fakeCtx();
      drawVictoryOverlay(fakeCanvas(ctx), victoryFrame(particles, t));
      assert.equal(ctx.globalAlpha, 1, `t = ${t}`);
    }
  });

  test('halo doré : dégradé radial centré quand glow > 0', () => {
    const ctx = fakeCtx();
    drawVictoryOverlay(fakeCanvas(ctx), victoryFrame(particles, 1));
    assert.ok(ctx.gradients.length >= 1, 'aucun dégradé');
    assert.ok(ctx.rects.length >= 1, 'rien n\'est dessiné');
  });

  test('halo plus large quand glow augmente', () => {
    const radius = (t) => {
      const ctx = fakeCtx();
      drawVictoryOverlay(fakeCanvas(ctx), victoryFrame(particles, t));
      const g = ctx.gradients[0];
      return Math.max(g.args[2], g.args[5]);
    };
    assert.ok(radius(1.2) > radius(0.4));
  });

  test('étincelles dessinées avec victorySpark, voile avec victoryFlash', () => {
    const ctx = fakeCtx();
    drawVictoryOverlay(fakeCanvas(ctx), victoryFrame(particles, 0.9));
    const styles = ctx.rects.map((r) => String(r.style).toLowerCase());
    assert.ok(styles.includes(PALETTE.victorySpark.toLowerCase()), 'aucune étincelle');
    assert.ok(styles.includes(PALETTE.victoryFlash.toLowerCase()), 'aucun voile');
    for (const r of ctx.rects) assert.ok(r.alpha >= 0 && r.alpha <= 1);
  });

  test('palette surchargée par options.palette', () => {
    const ctx = fakeCtx();
    drawVictoryOverlay(fakeCanvas(ctx), victoryFrame(particles, 0.9), { palette: { victorySpark: '#123456' } });
    assert.ok(ctx.rects.some((r) => r.style === '#123456'));
  });

  test('reducedMotion : image statique dorée, sans étincelle ni voile', () => {
    const ctx = fakeCtx();
    drawVictoryOverlay(fakeCanvas(ctx), victoryFrame(particles, 0, { reducedMotion: true }));
    assert.ok(ctx.gradients.length >= 1, 'pas de halo');
    const styles = ctx.rects.map((r) => String(r.style).toLowerCase());
    assert.ok(!styles.includes(PALETTE.victorySpark.toLowerCase()));
    assert.equal(ctx.globalAlpha, 1);
  });

  test('contexte null : aucune exception', () => {
    assert.doesNotThrow(() => drawVictoryOverlay(fakeCanvas(null), victoryFrame(particles, 1)));
  });

  test('canvas sans getContext ou image invalide : aucune exception, globalAlpha à 1', () => {
    assert.doesNotThrow(() => drawVictoryOverlay({ width: 10, height: 10 }, victoryFrame(particles, 1)));
    const ctx = fakeCtx();
    assert.doesNotThrow(() => drawVictoryOverlay(fakeCanvas(ctx), null));
    assert.doesNotThrow(() => drawVictoryOverlay(fakeCanvas(ctx), { glow: 0.5, flash: 0.2, particles: null }));
    assert.equal(ctx.globalAlpha, 1);
  });

  test('getContext qui lève : aucune exception', () => {
    const canvas = { width: 10, height: 10, getContext() { throw new Error('x'); } };
    assert.doesNotThrow(() => drawVictoryOverlay(canvas, victoryFrame(particles, 1)));
  });
});

describe('victory-renderer.js : imports', () => {
  test('n\'importe que ./palette.js', () => {
    const source = readFileSync(new URL('../../src/render/victory-renderer.js', import.meta.url), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:])\/\/.*$/gm, '$1');
    const imports = [...source.matchAll(/^\s*import\b[^;]*?from\s*['"]([^'"]+)['"]/gm)].map((m) => m[1]);
    assert.deepEqual(imports, ['./palette.js']);
    assert.doesNotMatch(source, /\bimport\s*\(|\bdocument\b|Math\.random/);
  });
});
