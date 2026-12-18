// Tests de src/render/shot-sprite.js, d'après docs/design/version-tir.md §3 et §4.2.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generateShotSprite, SHOT_SPRITE_KIND, SHOT_SPRITE_SIZE } from '../../src/render/shot-sprite.js';
import { PALETTE } from '../../src/render/palette.js';

const alphaAt = (sprite, x, y) => sprite.data[(y * sprite.width + x) * 4 + 3];

describe('generateShotSprite', () => {
  test('constantes, dimensions et gel', () => {
    assert.equal(SHOT_SPRITE_KIND, 'shot');
    const sprite = generateShotSprite();
    assert.equal(sprite.width, SHOT_SPRITE_SIZE);
    assert.equal(sprite.height, SHOT_SPRITE_SIZE);
    assert.equal(sprite.data.length, SHOT_SPRITE_SIZE * SHOT_SPRITE_SIZE * 4);
    assert.ok(Object.isFrozen(sprite));
  });

  test('coins transparents, centre opaque et clair', () => {
    for (const size of [8, 32, 64]) {
      const s = generateShotSprite(size);
      for (const [x, y] of [[0, 0], [size - 1, 0], [0, size - 1], [size - 1, size - 1]]) {
        assert.equal(alphaAt(s, x, y), 0, `coin ${x},${y} taille ${size}`);
      }
      const c = size / 2;
      assert.equal(alphaAt(s, c, c), 255);
      const i = (c * size + c) * 4;
      assert.ok(s.data[i] > 200 && s.data[i + 1] > 200 && s.data[i + 2] > 200, 'cœur clair');
    }
  });

  test('halo : alpha décroissant du centre vers le bord', () => {
    const s = generateShotSprite(64);
    const row = 32;
    let previous = 256;
    for (let x = 32; x < 64; x++) {
      const a = alphaAt(s, x, row);
      assert.ok(a <= previous, `alpha croissant en x=${x}`);
      previous = a;
    }
    assert.equal(previous, 0);
  });

  test('déterministe', () => {
    assert.deepEqual([...generateShotSprite(32).data], [...generateShotSprite(32).data]);
  });

  test('taille invalide -> RangeError', () => {
    for (const size of [0, 7, 257, 12.5, NaN, '32', null]) {
      assert.throws(() => generateShotSprite(size), RangeError, String(size));
    }
  });

  test('teintes de la palette présentes, format #rrggbb', () => {
    for (const key of ['shotCore', 'shotGlow', 'explosionCore', 'explosionMid', 'explosionEdge', 'replayExplosion']) {
      assert.match(PALETTE[key], /^#[0-9a-f]{6}$/i, key);
    }
  });

  test('module pur : aucun import de game/, DOM ni Date', () => {
    const src = readFileSync(new URL('../../src/render/shot-sprite.js', import.meta.url), 'utf8');
    assert.doesNotMatch(src, /^import /m);
    assert.doesNotMatch(src, /document|Math\.random|Date/);
  });
});
