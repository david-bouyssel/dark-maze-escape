// Tests unitaires du score (T6, docs/design/score-top5.md §3, §6.1).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  SCORE, computeScore, emptyScoreTable, insertScore,
  serializeScoreTable, parseScoreTable, cookiePath, scoreCountUp,
} from '../../src/game/score.js';
import { MOVEMENT } from '../../src/game/movement.js';
import { createRng } from '../../src/maze/random.js';

const base16 = { width: 16, height: 16, difficulty: 'normal', elapsed: 60, exitDistance: 60 };

describe('computeScore', () => {
  test('16 x 16 Normal, sortie à 60 tuiles, 60 s -> 1805', () => {
    const r = computeScore(base16);
    assert.equal(r.base, 2560);
    assert.equal(r.difficultyFactor, 1.5);
    assert.equal(r.timeFactor, 0.47);
    assert.equal(r.total, 1805);
    assert.ok(Object.isFrozen(r));
  });

  test('constantes du plan', () => {
    assert.equal(SCORE.pointsPerCell, 10);
    assert.deepEqual({ ...SCORE.difficultyFactor }, { easy: 1, normal: 1.5, nightmare: 2.5 });
    assert.equal(SCORE.minTimeFactor, 0.2);
    assert.equal(SCORE.maxScore, 999999);
    assert.equal(SCORE.tableSize, 5);
    assert.equal(SCORE.countUpDuration, 1.2);
    assert.ok(Object.isFrozen(SCORE) && Object.isFrozen(SCORE.difficultyFactor));
  });

  test('facteurs par niveau', () => {
    const fast = { ...base16, elapsed: 1 }; // timeFactor plafonné à 1
    assert.equal(computeScore({ ...fast, difficulty: 'easy' }).total, 2560);
    assert.equal(computeScore({ ...fast, difficulty: 'normal' }).total, 3840);
    assert.equal(computeScore({ ...fast, difficulty: 'nightmare' }).total, 6400);
  });

  test('timeFactor plafonné à 1, planché à 0,2, arrondi au centième ; elapsed 0 -> 1', () => {
    assert.equal(computeScore({ ...base16, elapsed: 5 }).timeFactor, 1);
    assert.equal(computeScore({ ...base16, elapsed: 100000 }).timeFactor, 0.2);
    assert.equal(computeScore({ ...base16, elapsed: 0 }).timeFactor, 1);
    const par = 60 / (MOVEMENT.walkSpeed * MOVEMENT.runFactor);
    const tf = computeScore({ ...base16, elapsed: 70 }).timeFactor;
    assert.equal(tf, Math.round(Math.sqrt(par / 70) * 100) / 100);
  });

  test('rapidité : 1 seulement pour une course parfaite, puis strictement décroissante', () => {
    const par = 60 / (MOVEMENT.walkSpeed * MOVEMENT.runFactor);
    const factorAt = (elapsed) => computeScore({ ...base16, elapsed }).timeFactor;
    assert.equal(factorAt(par), 1);
    assert.equal(factorAt(60 / MOVEMENT.walkSpeed), 0.75, 'marche parfaite');
    const factors = [1, 1.5, 2, 3, 5, 10].map((ratio) => factorAt(par * ratio));
    for (let i = 1; i < factors.length; i += 1) assert.ok(factors[i] < factors[i - 1], String(factors));
  });

  test('bornes : total au moins 1, au plus maxScore', () => {
    const min = computeScore({ width: 2, height: 2, difficulty: 'easy', elapsed: 1e9, exitDistance: 1 });
    assert.equal(min.total, 8); // 40 * 1 * 0,2
    assert.ok(min.total >= 1);
    const max = computeScore({ width: 64, height: 64, difficulty: 'nightmare', elapsed: 1, exitDistance: 4000 });
    assert.ok(max.total <= SCORE.maxScore);
    assert.equal(max.total, 64 * 64 * 10 * 2.5);
  });

  test('plus grand labyrinthe -> score plus grand à facteurs égaux', () => {
    const a = computeScore({ ...base16, width: 8, height: 8, elapsed: 1 }).total;
    const b = computeScore({ ...base16, width: 32, height: 32, elapsed: 1 }).total;
    assert.ok(b > a);
  });

  test('entrées invalides -> TypeError/RangeError', () => {
    const bad = [
      { ...base16, width: 1 }, { ...base16, height: 65 }, { ...base16, width: 2.5 },
      { ...base16, difficulty: 'hard' }, { ...base16, difficulty: '__proto__' },
      { ...base16, difficulty: 'toString' }, { ...base16, elapsed: NaN },
      { ...base16, exitDistance: Infinity }, { ...base16, width: '16' },
    ];
    for (const input of bad) {
      assert.throws(() => computeScore(input), (e) => e instanceof TypeError || e instanceof RangeError, JSON.stringify(input));
    }
    assert.throws(() => computeScore(null), (e) => e instanceof TypeError || e instanceof RangeError);
  });
});

describe('insertScore', () => {
  const e = (score, w = 8, h = 8) => ({ score, width: w, height: h });

  test('table vide gelée avec trois niveaux', () => {
    const t = emptyScoreTable();
    assert.deepEqual(Object.keys(t).sort(), ['easy', 'nightmare', 'normal']);
    for (const k of Object.keys(t)) assert.deepEqual(t[k], []);
    assert.ok(Object.isFrozen(t) && Object.isFrozen(t.normal));
  });

  test('insertion ordonnée, rangs, 6e -> null, table d\'origine inchangée', () => {
    let table = emptyScoreTable();
    const ranks = [];
    for (const s of [300, 500, 100, 400, 200]) {
      const r = insertScore(table, 'normal', e(s));
      ranks.push(r.rank);
      table = r.table;
    }
    assert.deepEqual(ranks, [1, 1, 3, 2, 4]);
    assert.deepEqual(table.normal.map((x) => x.score), [500, 400, 300, 200, 100]);
    const before = serializeScoreTable(table);
    const r6 = insertScore(table, 'normal', e(50));
    assert.equal(r6.rank, null);
    assert.equal(r6.table.normal.length, 5);
    const r7 = insertScore(table, 'normal', e(250));
    assert.equal(r7.rank, 4);
    assert.deepEqual(r7.table.normal.map((x) => x.score), [500, 400, 300, 250, 200]);
    assert.equal(serializeScoreTable(table), before, 'table d\'origine modifiée');
    assert.ok(Object.isFrozen(r7.table) && Object.isFrozen(r7.table.normal[0]));
  });

  test('égalité : l\'ancien reste devant', () => {
    let { table } = insertScore(emptyScoreTable(), 'easy', e(100, 4, 4));
    const r = insertScore(table, 'easy', e(100, 9, 9));
    assert.equal(r.rank, 2);
    assert.equal(r.table.easy[0].width, 4);
    assert.equal(r.table.easy[1].width, 9);
  });

  test('niveaux indépendants', () => {
    const { table } = insertScore(emptyScoreTable(), 'nightmare', e(10));
    assert.equal(table.nightmare.length, 1);
    assert.equal(table.normal.length, 0);
    assert.equal(table.easy.length, 0);
  });

  test('entrée ou niveau invalide -> erreur', () => {
    const t = emptyScoreTable();
    for (const [d, entry] of [
      ['hard', e(10)], ['__proto__', e(10)], ['normal', e(0)], ['normal', e(1000000)],
      ['normal', e(1.5)], ['normal', e(10, 1, 8)], ['normal', e(10, 8, 65)], ['normal', null],
    ]) {
      assert.throws(() => insertScore(t, d, entry), (err) => err instanceof TypeError || err instanceof RangeError);
    }
  });
});

describe('sérialisation et analyse stricte', () => {
  test('format v2 exact et aller-retour', () => {
    let table = emptyScoreTable();
    table = insertScore(table, 'normal', { score: 3072, width: 16, height: 16 }).table;
    table = insertScore(table, 'normal', { score: 900, width: 8, height: 8 }).table;
    const text = serializeScoreTable(table);
    assert.equal(text, 'v2~e:~n:3072_16_16.900_8_8~x:');
    const parsed = parseScoreTable(text);
    assert.deepEqual(JSON.parse(JSON.stringify(parsed)), JSON.parse(JSON.stringify(table)));
    assert.ok(Object.isFrozen(parsed) && Object.isFrozen(parsed.normal));
  });

  test('table vide', () => {
    assert.equal(serializeScoreTable(emptyScoreTable()), 'v2~e:~n:~x:');
    assert.deepEqual(JSON.parse(JSON.stringify(parseScoreTable('v2~e:~n:~x:'))), { easy: [], normal: [], nightmare: [] });
  });

  test('table pleine (5 x 3, scores max, 64 x 64) : aller-retour', () => {
    let table = emptyScoreTable();
    for (const d of ['easy', 'normal', 'nightmare']) {
      for (let i = 0; i < 5; i += 1) table = insertScore(table, d, { score: 999999 - i, width: 64, height: 64 }).table;
    }
    const text = serializeScoreTable(table);
    assert.ok(text.length <= 400);
    assert.equal(serializeScoreTable(parseScoreTable(text)), text);
  });

  test('refus (null) des valeurs mal formées', () => {
    const bad = [
      'v2~e:~n:~x:' + 'x'.repeat(400), 'v1~e:~n:~x:', 'v2~e:~n:', 'v2~n:~e:~x:', 'v2~e:~e:~n:~x:',
      'v2~e:~x:~n:', 'v2~e:6_8_8.5_8_8.4_8_8.3_8_8.2_8_8.1_8_8~n:~x:', 'v2~e:1_8_8.2_8_8~n:~x:',
      'v2~e:0_8_8~n:~x:', 'v2~e:1000000_8_8~n:~x:', 'v2~e:012_8_8~n:~x:', 'v2~e:12_1_8~n:~x:',
      'v2~e:12_8_65~n:~x:', 'v2~e:12_08_8~n:~x:', 'v2~e:12_8_8;~n:~x:', 'v2~e:12_8_8,~n:~x:',
      'v2~e:12%5F8_8~n:~x:', 'v2~e: 12_8_8~n:~x:', 'v2~e:<12_8_8~n:~x:', 'v2~e:１2_8_8~n:~x:',
      'v2~e:~n:~x:\u00e9', '__proto__', 'v2~__proto__:~n:~x:', '', ' v2~e:~n:~x:', 'v2~e:~n:~x: ',
      'v2~e:12_8_8.~n:~x:', 'v2~e:.12_8_8~n:~x:', 'V2~e:~n:~x:', 'v2~e:~n:~x:\n',
    ];
    for (const text of bad) assert.equal(parseScoreTable(text), null, JSON.stringify(text));
    for (const v of [undefined, null, 42, {}, [], { toString: () => 'v2~e:~n:~x:' }]) {
      assert.equal(parseScoreTable(v), null);
    }
  });

  test('ancien format v1 bien formé : refusé (scores non comparables)', () => {
    assert.equal(parseScoreTable('v1~e:~n:3072_16_16.900_8_8~x:'), null);
  });

  test('égalités acceptées (tri décroissant non strict)', () => {
    assert.notEqual(parseScoreTable('v2~e:5_8_8.5_9_9~n:~x:'), null);
  });

  test('fuzz : jamais d\'exception, résultat null ou table valide', () => {
    const rng = createRng(1234);
    const alphabet = 'v12~enx:_.0123456789;, %<>\u00e9_';
    const seedText = 'v2~e:30_8_8~n:3072_16_16.900_8_8~x:12_2_2';
    for (let i = 0; i < 3000; i += 1) {
      let text;
      if (i % 2 === 0) {
        const chars = [...seedText];
        const pos = Math.floor(rng() * chars.length);
        chars[pos] = alphabet[Math.floor(rng() * alphabet.length)];
        text = chars.join('');
      } else {
        const len = Math.floor(rng() * 60);
        text = Array.from({ length: len }, () => alphabet[Math.floor(rng() * alphabet.length)]).join('');
      }
      let r;
      assert.doesNotThrow(() => { r = parseScoreTable(text); }, text);
      if (r !== null) assert.equal(serializeScoreTable(r), text, 'une chaîne acceptée se resérialise à l\'identique');
    }
    assert.equal({}.polluted, undefined);
  });
});

describe('cookiePath', () => {
  test('répertoire de la page', () => {
    assert.equal(cookiePath('/dark-maze-escape/index.html'), '/dark-maze-escape/');
    assert.equal(cookiePath('/dark-maze-escape/'), '/dark-maze-escape/');
    assert.equal(cookiePath('/'), '/');
    assert.equal(cookiePath('/index.html'), '/');
  });

  test('caractères interdits ou non-chaîne -> /', () => {
    for (const p of ['/a b/', '/a;b/', '/a,b/', '/%2e/', '/a"b/', '/é/', '/a\\b/', '/a\nb/']) {
      assert.equal(cookiePath(p), '/', p);
    }
    for (const p of [undefined, null, 42, {}]) assert.equal(cookiePath(p), '/');
  });
});

describe('scoreCountUp', () => {
  test('0 au départ, total exact à la fin et après, monotone, entier', () => {
    const total = 3072;
    assert.equal(scoreCountUp(total, 0, 1.2), 0);
    assert.equal(scoreCountUp(total, 1.2, 1.2), total);
    assert.equal(scoreCountUp(total, 5, 1.2), total);
    let prev = 0;
    for (let t = 0; t <= 1.3; t += 0.016) {
      const v = scoreCountUp(total, t, 1.2);
      assert.ok(Number.isInteger(v));
      assert.ok(v >= prev && v <= total);
      prev = v;
    }
    // ease-out : à mi-temps, plus de la moitié du total
    assert.ok(scoreCountUp(total, 0.6, 1.2) > total / 2);
    assert.equal(scoreCountUp(total, 1.2), total, 'durée par défaut SCORE.countUpDuration');
  });
});

describe('pureté de score.js', () => {
  test('aucun accès au DOM, au stockage, au réseau ; imports limités', () => {
    const code = readFileSync(new URL('../../src/game/score.js', import.meta.url), 'utf8');
    assert.doesNotMatch(code, /\bdocument\b|\bwindow\b|cookie\s*=|\.cookie\b|localStorage|sessionStorage|indexedDB|\bfetch\b|XMLHttpRequest|requestAnimationFrame|\bperformance\b|console\./);
    const imports = [...code.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]).sort();
    for (const i of imports) assert.ok(['./difficulty.js', './movement.js', '../maze/maze.js'].includes(i), i);
  });
});
