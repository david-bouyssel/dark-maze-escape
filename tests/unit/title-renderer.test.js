// Plan docs/design/refonte-interface.md (T5), §3 « Illustration » et §6 : drawTitleArt sous un
// contexte 2D factice. Ne lève jamais ; TITLE_ART gelé et dans MAZE_LIMITS ; aucun import de
// src/game/.
import { test, describe, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TITLE_ART, drawTitleArt } from '../../src/render/title-renderer.js';
import { PALETTE } from '../../src/render/palette.js';
import { MAZE_LIMITS, generateMaze } from '../../src/maze/maze.js';

const maze = generateMaze({ width: TITLE_ART.width, height: TITLE_ART.height, seed: TITLE_ART.seed });

/** Contexte factice qui journalise les appels (nom) et les affectations (nom=valeur). */
function fakeContext(log) {
  const gradient = { stops: [], addColorStop(o, c) { this.stops.push([o, c]); } };
  return new Proxy({}, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (prop === 'createRadialGradient' || prop === 'createLinearGradient') {
        return () => { log.push(String(prop)); return gradient; };
      }
      return (...args) => { log.push(String(prop)); log.args.push([String(prop), args]); };
    },
    set(target, prop, value) {
      log.push(`${String(prop)}=${typeof value === 'object' ? 'object' : String(value)}`);
      target[prop] = value;
      return true;
    },
  });
}

function fakeCanvas({ clientWidth = 640, context = 'fake', parentWidth } = {}) {
  const log = [];
  log.args = [];
  const canvas = {
    width: 300, height: 150, clientWidth, style: {},
    parentElement: parentWidth === undefined ? null : { clientWidth: parentWidth },
    getContext: () => (context === 'fake' ? fakeContext(log) : context),
  };
  return { canvas, log };
}

const savedDpr = Object.getOwnPropertyDescriptor(globalThis, 'devicePixelRatio');
afterEach(() => {
  if (savedDpr) Object.defineProperty(globalThis, 'devicePixelRatio', savedDpr);
  else delete globalThis.devicePixelRatio;
});

describe('title-renderer.js (plan §3)', () => {
  test('TITLE_ART gelé, taille dans MAZE_LIMITS, graine entière positive', () => {
    assert.ok(Object.isFrozen(TITLE_ART));
    for (const key of ['width', 'height']) {
      assert.ok(Number.isInteger(TITLE_ART[key]), key);
      assert.ok(TITLE_ART[key] >= MAZE_LIMITS.minSize && TITLE_ART[key] <= MAZE_LIMITS.maxSize, key);
    }
    assert.ok(Number.isInteger(TITLE_ART.seed) && TITLE_ART.seed >= 0);
  });

  test('aucun import de src/game/, seul import : ./palette.js', () => {
    const code = readFileSync(new URL('../../src/render/title-renderer.js', import.meta.url), 'utf8');
    const imports = [...code.matchAll(/^\s*import\s[^;]*?from\s+['"]([^'"]+)['"]/gm)].map((m) => m[1]);
    assert.deepEqual(imports, ['./palette.js']);
    assert.doesNotMatch(code, /game\//);
  });

  test('palette : clés title* présentes, #rrggbb', () => {
    for (const key of ['titleBackground', 'titleWall', 'titleGlow']) {
      assert.match(PALETTE[key], /^#[0-9a-f]{6}$/i, key);
    }
  });

  test('sans image du monstre : dessin (fond, murs, halo) sans drawImage, sans erreur', () => {
    const { canvas, log } = fakeCanvas();
    assert.doesNotThrow(() => drawTitleArt(canvas, { maze }));
    assert.ok(log.includes('fillRect'), 'fond non dessiné');
    assert.ok(log.includes('stroke'), 'murs non dessinés');
    assert.ok(log.includes('createRadialGradient'), 'halo / vignette absents');
    assert.equal(log.includes('drawImage'), false);
  });

  test('avec image : monstre dessiné sans lissage, après le halo', () => {
    const { canvas, log } = fakeCanvas();
    const image = { width: 32, height: 32 };
    drawTitleArt(canvas, { maze, monsterImage: image });
    const drawAt = log.indexOf('drawImage');
    assert.ok(drawAt >= 0, 'monstre absent');
    assert.ok(log.lastIndexOf('createRadialGradient') < drawAt, 'halo dessiné après le monstre');
    assert.ok(log.lastIndexOf('imageSmoothingEnabled=false') >= 0 && log.lastIndexOf('imageSmoothingEnabled=false') < drawAt);
    const [, args] = log.args.find(([name]) => name === 'drawImage');
    assert.equal(args[0], image);
    // Monstre dans la moitié inférieure, centré horizontalement (tiers inférieur visé).
    const [, x, y, w, h] = args;
    const cssHeight = 640 * 9 / 16;
    assert.ok(Math.abs(x + w / 2 - 320) < 1, 'monstre non centré');
    assert.ok(y + h / 2 > cssHeight / 2, 'monstre pas dans le bas de l’illustration');
  });

  test('ratio 16:9 et devicePixelRatio pris en compte', () => {
    Object.defineProperty(globalThis, 'devicePixelRatio', { configurable: true, value: 2, writable: true });
    const { canvas } = fakeCanvas({ clientWidth: 640 });
    drawTitleArt(canvas, { maze });
    assert.equal(canvas.width, 1280);
    assert.equal(canvas.height, 720);
  });

  test('largeur nulle : repli sur le parent', () => {
    const { canvas } = fakeCanvas({ clientWidth: 0, parentWidth: 320 });
    drawTitleArt(canvas, { maze });
    assert.equal(canvas.width, 320);
    assert.equal(canvas.height, 180);
  });

  test('contexte null, getContext qui lève, canvas ou options invalides : ne lève jamais', () => {
    const { canvas } = fakeCanvas({ context: null });
    assert.doesNotThrow(() => drawTitleArt(canvas, { maze }));
    const throwing = { ...fakeCanvas().canvas, getContext() { throw new Error('boom'); } };
    assert.doesNotThrow(() => drawTitleArt(throwing, { maze }));
    for (const [c, o] of [[null, { maze }], [undefined, undefined], [fakeCanvas().canvas, undefined],
      [fakeCanvas().canvas, { maze: null }], [fakeCanvas().canvas, { maze: {} }], [{}, { maze }]]) {
      assert.doesNotThrow(() => drawTitleArt(c, o));
    }
  });

  test('palette surchargée : couleur de fond reprise', () => {
    const { canvas, log } = fakeCanvas();
    drawTitleArt(canvas, { maze, palette: { titleBackground: '#010203' } });
    assert.ok(log.includes('fillStyle=#010203'));
  });
});
