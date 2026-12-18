// Tests de src/render/explosion-sprite.js, d'après docs/design/version-tir.md §3 et §4.2.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  EXPLOSION_ELEVATION,
  EXPLOSION_FRAME_COUNT,
  EXPLOSION_FRAME_KINDS,
  EXPLOSION_SPRITE_SIZE,
  EXPLOSION_WORLD_SIZE,
  explosionFrameSprite,
  generateExplosionFrames,
} from '../../src/render/explosion-sprite.js';

const alphaAt = (sprite, x, y) => sprite.data[(y * sprite.width + x) * 4 + 3];

describe('generateExplosionFrames', () => {
  const frames = generateExplosionFrames();

  test('4 images carrées gelées', () => {
    assert.equal(EXPLOSION_FRAME_COUNT, 4);
    assert.equal(frames.length, 4);
    assert.ok(Object.isFrozen(frames));
    for (const f of frames) {
      assert.equal(f.width, EXPLOSION_SPRITE_SIZE);
      assert.equal(f.height, EXPLOSION_SPRITE_SIZE);
      assert.equal(f.data.length, EXPLOSION_SPRITE_SIZE ** 2 * 4);
      assert.ok(Object.isFrozen(f));
    }
  });

  test('coins transparents, centre opaque, pour chaque image', () => {
    for (const size of [16, 48, 96]) {
      for (const f of generateExplosionFrames(size)) {
        for (const [x, y] of [[0, 0], [size - 1, 0], [0, size - 1], [size - 1, size - 1]]) {
          assert.equal(alphaAt(f, x, y), 0);
        }
        assert.equal(alphaAt(f, size / 2, size / 2), 255);
      }
    }
  });

  test('4 images deux à deux distinctes', () => {
    const keys = new Set(frames.map((f) => Buffer.from(f.data).toString('base64')));
    assert.equal(keys.size, 4);
  });

  test('déterministe (graine constante)', () => {
    const again = generateExplosionFrames();
    frames.forEach((f, i) => assert.deepEqual([...f.data], [...again[i].data]));
  });

  test('la boule de feu de l\'image 1 est plus grande que celle de l\'image 0', () => {
    const count = (f) => { let n = 0; for (let i = 3; i < f.data.length; i += 4) if (f.data[i] > 0) n++; return n; };
    assert.ok(count(frames[1]) > count(frames[0]));
  });

  test('taille invalide -> RangeError', () => {
    for (const size of [0, 15, 257, 20.5, NaN, '48']) {
      assert.throws(() => generateExplosionFrames(size), RangeError, String(size));
    }
  });

  test('importe au plus maze/random.js', () => {
    const src = readFileSync(new URL('../../src/render/explosion-sprite.js', import.meta.url), 'utf8');
    const imports = [...src.matchAll(/^import .* from '([^']+)'/gm)].map((m) => m[1]);
    assert.deepEqual(imports, ['../maze/random.js']);
    assert.doesNotMatch(src, /Math\.random|Date/);
  });
});

describe('explosionFrameSprite', () => {
  const D = 0.6;
  test('image choisie selon l\'âge : k = min(3, floor(age / D * 4))', () => {
    const cases = [[0, 0], [0.149, 0], [0.15, 1], [0.3, 2], [0.45, 3], [0.6, 3], [5, 3]];
    for (const [age, k] of cases) {
      assert.equal(explosionFrameSprite({ x: 1, y: 2, age }, D).kind, `explosion-${k}`, `age ${age}`);
    }
    assert.deepEqual([...EXPLOSION_FRAME_KINDS], ['explosion-0', 'explosion-1', 'explosion-2', 'explosion-3']);
  });

  test('forme du sprite : position, taille, élévation, emissive, gel', () => {
    const s = explosionFrameSprite({ x: 3.5, y: 4.5, age: 0.2 }, D);
    assert.equal(s.x, 3.5);
    assert.equal(s.y, 4.5);
    assert.equal(s.worldSize, EXPLOSION_WORLD_SIZE);
    assert.equal(s.worldSize, 0.9);
    assert.equal(s.elevation, EXPLOSION_ELEVATION);
    assert.equal(s.elevation, 0.05);
    assert.equal(s.emissive, true);
    assert.ok(Object.isFrozen(s));
  });

  test('erreurs : TypeError (forme), RangeError (âge négatif, durée)', () => {
    for (const bad of [null, 3, { x: NaN, y: 0, age: 0 }, { x: 0, y: 0 }, { x: 0, y: Infinity, age: 0 }]) {
      assert.throws(() => explosionFrameSprite(bad, D), TypeError);
    }
    assert.throws(() => explosionFrameSprite({ x: 0, y: 0, age: -0.1 }, D), RangeError);
    for (const d of [0, -1, NaN, Infinity, '0.6', undefined]) {
      assert.throws(() => explosionFrameSprite({ x: 0, y: 0, age: 0 }, d), RangeError, String(d));
    }
  });
});
