// Plan docs/design/version-tir.md §3.1 et §6.1 : module pur src/game/game-variant.js.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  GAME_VARIANT, GAME_VARIANT_IDS, MONSTER_COUNT, isGameVariant, isMonsterCount,
} from '../../src/game/game-variant.js';

describe('constantes', () => {
  test('valeurs du plan, gelées', () => {
    assert.deepEqual({ ...GAME_VARIANT }, { ESCAPE: 'escape', SHOOTER: 'shooter' });
    assert.deepEqual([...GAME_VARIANT_IDS], ['escape', 'shooter']);
    assert.deepEqual({ ...MONSTER_COUNT }, { min: 1, max: 5, default: 1 });
    for (const c of [GAME_VARIANT, GAME_VARIANT_IDS, MONSTER_COUNT]) assert.ok(Object.isFrozen(c));
  });
});

describe('isGameVariant', () => {
  test('liste blanche', () => {
    assert.equal(isGameVariant('escape'), true);
    assert.equal(isGameVariant('shooter'), true);
  });

  test('noms de prototype, casse, inconnus, non-chaînes -> false sans exception', () => {
    for (const v of ['__proto__', 'toString', 'constructor', 'hasOwnProperty', 'valueOf', 'Escape',
      'SHOOTER', ' shooter', 'shooter ', '', 'hunt', 'ESCAPE', 0, 1, true, null, undefined, NaN, {},
      ['shooter'], new String('shooter'), Symbol('shooter'), () => 'shooter']) {
      assert.equal(isGameVariant(v), false, String(typeof v === 'symbol' ? 'symbol' : v));
    }
  });
});

describe('isMonsterCount', () => {
  test('1 à 5 entiers acceptés', () => {
    for (let n = 1; n <= 5; n++) assert.equal(isMonsterCount(n), true, String(n));
  });

  test('0, 6, 2.5, "3", NaN, Infinity, -1, non-nombres -> false sans exception', () => {
    for (const v of [0, 6, 2.5, '3', NaN, Infinity, -Infinity, -1, -0.5, null, undefined, true, {},
      [3], new Number(3), 3n, Symbol('3')]) {
      assert.equal(isMonsterCount(v), false, typeof v === 'symbol' ? 'symbol' : String(v));
    }
  });
});

test('pureté : aucun import, ni DOM, ni hasard', () => {
  const code = readFileSync(new URL('../../src/game/game-variant.js', import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(code, /\bimport\b|\brequire\s*\(/);
  assert.doesNotMatch(code, /\b(document|window|navigator|location)\b|Math\.random|\bDate\b/);
});
