// Tests unitaires du score (docs/design/score-top5.md §3, §6.1 ; score-chasse.md §2, §4, §8).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  SCORE, computeScore, computeShooterScore, emptyScoreTable, emptyScoreBook, insertScore,
  mergeScoreBooks, serializeScoreBook, parseScoreBook, cookiePath, scoreCountUp,
} from '../../src/game/score.js';
import { difficultySettings } from '../../src/game/difficulty.js';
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

describe('computeShooterScore', () => {
  const hunt = { width: 16, height: 16, difficulty: 'normal', elapsed: 40, exitDistance: 45, monsterCount: 3 };
  const LEVELS = ['easy', 'normal', 'nightmare'];

  test('exemple du plan : 16 x 16 Normal, 3 monstres, 45 tuiles, 40 s -> 3053, gelé', () => {
    const r = computeShooterScore(hunt);
    assert.deepEqual({ ...r }, { base: 2560, difficultyFactor: 1.5, monsterFactor: 1.5, timeFactor: 0.53, total: 3053 });
    assert.ok(Object.isFrozen(r));
    const one = computeShooterScore({ ...hunt, monsterCount: 1 });
    assert.equal(one.timeFactor, 0.5);
    assert.equal(one.total, 1920);
  });

  test('N = 1 : même total et même rapidité que computeScore', () => {
    for (const difficulty of LEVELS) {
      for (const elapsed of [0, 5, 13, 40, 90, 1e6]) {
        const input = { width: 12, height: 20, difficulty, elapsed, exitDistance: 45 };
        const a = computeShooterScore({ ...input, monsterCount: 1 });
        const b = computeScore(input);
        assert.equal(a.total, b.total, `${difficulty} ${elapsed}`);
        assert.equal(a.timeFactor, b.timeFactor);
        assert.equal(a.monsterFactor, 1);
      }
    }
  });

  test('facteur monstres 1 / 1,25 / 1,5 / 1,75 / 2', () => {
    assert.equal(SCORE.monsterStep, 0.25);
    assert.deepEqual([1, 2, 3, 4, 5].map((monsterCount) => computeShooterScore({ ...hunt, monsterCount }).monsterFactor),
      [1, 1.25, 1.5, 1.75, 2]);
  });

  test('référence : trajet en courant plus N - 1 délais de tir de la difficulté', () => {
    for (const [difficulty, delay] of [['easy', 0.3], ['normal', 0.7], ['nightmare', 1.3]]) {
      assert.equal(difficultySettings(difficulty).fireCooldown, delay, 'témoin');
      for (const monsterCount of [1, 2, 5]) {
        const par = 10 + (monsterCount - 1) * delay;
        const at = (elapsed) => computeShooterScore({ ...hunt, difficulty, monsterCount, elapsed }).timeFactor;
        assert.equal(at(par), 1, 'partie parfaite');
        assert.equal(at(par * 4), 0.5);
        assert.equal(at(par * 3), 0.58);
      }
    }
  });

  test('rapidité : jamais croissante avec le temps, bornée à [0,2 ; 1], elapsed 0 -> 1', () => {
    let previous = 1;
    for (let elapsed = 0; elapsed <= 600; elapsed += 1) {
      const { timeFactor } = computeShooterScore({ ...hunt, elapsed });
      assert.ok(timeFactor <= previous && timeFactor >= 0.2, String(elapsed));
      previous = timeFactor;
    }
    assert.equal(previous, 0.2);
    assert.equal(computeShooterScore({ ...hunt, elapsed: 0 }).timeFactor, 1);
  });

  test('plus gros total (64 x 64, Cauchemar, 5 monstres) sous maxScore', () => {
    const { total } = computeShooterScore({ width: 64, height: 64, difficulty: 'nightmare', elapsed: 0, exitDistance: 4000, monsterCount: 5 });
    assert.equal(total, 204800);
    assert.ok(total <= SCORE.maxScore);
  });

  test('erreurs : monsterCount et entrées communes', () => {
    for (const monsterCount of ['3', undefined, null]) {
      assert.throws(() => computeShooterScore({ ...hunt, monsterCount }), TypeError, String(monsterCount));
    }
    for (const monsterCount of [0, 6, 1.5]) {
      assert.throws(() => computeShooterScore({ ...hunt, monsterCount }), RangeError, String(monsterCount));
    }
    const typed = (e) => e instanceof TypeError || e instanceof RangeError;
    assert.throws(() => computeShooterScore({ ...hunt, monsterCount: NaN }), typed);
    for (const change of [{ width: 1 }, { height: 65 }, { difficulty: '__proto__' }, { elapsed: NaN }, { exitDistance: Infinity }]) {
      assert.throws(() => computeShooterScore({ ...hunt, ...change }), typed, JSON.stringify(change));
    }
    assert.throws(() => computeShooterScore(null), typed);
  });
});

describe('insertScore : Chasse', () => {
  const e = (score, monsters = 3) => ({ score, width: 8, height: 8, monsters });

  test('monsters conservé, égalité : l\'ancien reste devant, origine non modifiée', () => {
    const entry = e(100, 2);
    const first = insertScore(emptyScoreTable(), 'normal', entry, 'shooter');
    assert.equal(first.rank, 1);
    assert.deepEqual(first.table.normal, [e(100, 2)]);
    const second = insertScore(first.table, 'normal', e(100, 5), 'shooter');
    assert.equal(second.rank, 2);
    assert.deepEqual(second.table.normal.map((x) => x.monsters), [2, 5]);
    assert.equal(first.table.normal.length, 1);
    assert.deepEqual(entry, e(100, 2));
    assert.ok(Object.isFrozen(second.table) && Object.isFrozen(second.table.normal[0]));
  });

  test('6e score -> rang null, 5 entrées', () => {
    let table = emptyScoreTable();
    for (const s of [5, 4, 3, 2, 1]) ({ table } = insertScore(table, 'easy', e(s + 10), 'shooter'));
    const r = insertScore(table, 'easy', e(1), 'shooter');
    assert.equal(r.rank, null);
    assert.equal(r.table.easy.length, 5);
  });

  test('monsters absent ou hors bornes, version inconnue : refusés', () => {
    const typed = (err) => err instanceof TypeError || err instanceof RangeError;
    const { monsters, ...without } = e(10);
    assert.equal(monsters, 3);
    assert.throws(() => insertScore(emptyScoreTable(), 'normal', without, 'shooter'), typed);
    for (const m of [0, 6, 1.5, NaN, '3', null]) {
      assert.throws(() => insertScore(emptyScoreTable(), 'normal', e(10, m), 'shooter'), typed, String(m));
    }
    for (const variant of ['boss', '__proto__', '']) {
      assert.throws(() => insertScore(emptyScoreTable(), 'normal', e(10), variant), RangeError, variant);
    }
  });

  test('Fuite par défaut : monsters jamais gardé', () => {
    const { table } = insertScore(emptyScoreTable(), 'normal', { score: 10, width: 8, height: 8 });
    assert.deepEqual(table.normal, [{ score: 10, width: 8, height: 8 }]);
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
    const before = JSON.stringify(table);
    const r6 = insertScore(table, 'normal', e(50));
    assert.equal(r6.rank, null);
    assert.equal(r6.table.normal.length, 5);
    const r7 = insertScore(table, 'normal', e(250));
    assert.equal(r7.rank, 4);
    assert.deepEqual(r7.table.normal.map((x) => x.score), [500, 400, 300, 250, 200]);
    assert.equal(JSON.stringify(table), before, 'table d\'origine modifiée');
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

describe('mergeScoreBooks', () => {
  const book = (text) => {
    const parsed = parseScoreBook(text);
    assert.notEqual(parsed, null, text);
    return parsed;
  };
  const merged = (a, b) => serializeScoreBook(mergeScoreBooks(book(a), book(b)));

  test('scores différents : réunis et triés, par niveau et par version', () => {
    assert.equal(
      merged('v3~e:~n:900_8_8~x:~E:~N:500_8_8_2~X:', 'v3~e:70_4_4~n:3072_16_16.80_4_4~x:~E:~N:600_8_8_1~X:9_4_4_1'),
      'v3~e:70_4_4~n:3072_16_16.900_8_8.80_4_4~x:~E:~N:600_8_8_1.500_8_8_2~X:9_4_4_1',
    );
  });
  test('entrée commune comptée une fois, vrais ex aequo gardés', () => {
    const twice = 'v3~e:~n:900_8_8.900_8_8~x:~E:~N:~X:';
    const once = 'v3~e:~n:900_8_8~x:~E:~N:~X:';
    assert.equal(merged(twice, twice), twice);
    assert.equal(merged(twice, once), twice);
    assert.equal(merged(once, twice), twice);
  });
  test('même score, taille ou monstres différents : deux entrées, celle du premier devant', () => {
    assert.equal(
      merged('v3~e:~n:900_8_9~x:~E:~N:500_8_8_2~X:', 'v3~e:~n:900_9_8~x:~E:~N:500_8_8_1~X:'),
      'v3~e:~n:900_8_9.900_9_8~x:~E:~N:500_8_8_2.500_8_8_1~X:',
    );
  });
  test('plus de 5 scores : les 5 meilleurs', () => {
    assert.equal(
      merged('v3~e:~n:90_4_4.70_4_4.50_4_4.30_4_4.10_4_4~x:~E:~N:~X:', 'v3~e:~n:80_4_4.60_4_4.40_4_4.20_4_4~x:~E:~N:~X:'),
      'v3~e:~n:90_4_4.80_4_4.70_4_4.60_4_4.50_4_4~x:~E:~N:~X:',
    );
  });
  test('avec un livre vide : inchangé ; résultat gelé, entrées non modifiées', () => {
    const text = 'v3~e:~n:900_8_8~x:~E:~N:500_8_8_2~X:';
    const full = book(text);
    for (const result of [mergeScoreBooks(full, emptyScoreBook()), mergeScoreBooks(emptyScoreBook(), full)]) {
      assert.deepEqual(result, full);
      assert.ok(Object.isFrozen(result) && Object.isFrozen(result.escape)
        && Object.isFrozen(result.escape.normal) && Object.isFrozen(result.escape.normal[0]));
    }
    assert.equal(serializeScoreBook(full), text);
  });
  test('livre invalide -> TypeError', () => {
    for (const bad of [null, undefined, 5, {}, { escape: emptyScoreTable() }]) {
      assert.throws(() => mergeScoreBooks(bad, emptyScoreBook()), TypeError);
      assert.throws(() => mergeScoreBooks(emptyScoreBook(), bad), TypeError);
    }
  });
});

describe('sérialisation et analyse stricte (v3, reprise v2)', () => {
  const EMPTY = 'v3~e:~n:~x:~E:~N:~X:';
  const five = (entry) => Array(5).fill(entry).join('.');
  const escapeOnly = (section) => `v3~e:${section}~n:~x:~E:~N:~X:`;
  const shooterOnly = (section) => `v3~e:~n:~x:~E:~N:${section}~X:`;

  test('livre vide gelé', () => {
    const book = emptyScoreBook();
    assert.deepEqual(book, { escape: emptyScoreTable(), shooter: emptyScoreTable() });
    assert.ok(Object.isFrozen(book) && Object.isFrozen(book.shooter) && Object.isFrozen(book.shooter.easy));
    assert.equal(serializeScoreBook(book), EMPTY);
    assert.deepEqual(parseScoreBook(EMPTY), book);
  });

  test('format v3 exact (exemple du plan) et aller-retour', () => {
    let shooter = emptyScoreTable();
    shooter = insertScore(shooter, 'normal', { score: 1920, width: 16, height: 16, monsters: 1 }, 'shooter').table;
    shooter = insertScore(shooter, 'normal', { score: 3053, width: 16, height: 16, monsters: 3 }, 'shooter').table;
    const escape = insertScore(emptyScoreTable(), 'normal', { score: 3072, width: 16, height: 16 }).table;
    const text = serializeScoreBook({ escape, shooter });
    assert.equal(text, 'v3~e:~n:3072_16_16~x:~E:~N:3053_16_16_3.1920_16_16_1~X:');
    const parsed = parseScoreBook(text);
    assert.deepEqual(parsed, { escape, shooter });
    assert.ok(Object.isFrozen(parsed) && Object.isFrozen(parsed.shooter.normal) && Object.isFrozen(parsed.shooter.normal[0]));
  });

  test('livre plein : 434 caractères, accepté, aller-retour', () => {
    const f = five('999999_64_64');
    const c = five('999999_64_64_5');
    const text = `v3~e:${f}~n:${f}~x:${f}~E:${c}~N:${c}~X:${c}`;
    assert.equal(text.length, 434);
    const book = parseScoreBook(text);
    assert.notEqual(book, null);
    assert.equal(serializeScoreBook(book), text);
  });

  test('v2 : Fuite conservée, Chasse vide ; v1 refusée', () => {
    const book = parseScoreBook('v2~e:30_8_8~n:3072_16_16.900_8_8~x:12_2_2');
    assert.equal(serializeScoreBook(book), 'v3~e:30_8_8~n:3072_16_16.900_8_8~x:12_2_2~E:~N:~X:');
    assert.deepEqual(book.shooter, emptyScoreTable());
    assert.equal(parseScoreBook('v1~e:~n:3072_16_16.900_8_8~x:'), null);
  });

  test('serializeScoreBook : livre invalide -> TypeError', () => {
    for (const bad of [null, undefined, {}, emptyScoreTable(), { escape: emptyScoreTable() }]) {
      assert.throws(() => serializeScoreBook(bad), TypeError);
    }
  });

  test('refus (null) des valeurs v3 mal formées', () => {
    const bad = [
      'v3~e:~n:~x:', 'v3~e:~n:~x:~E:~N:', 'v3~e:~x:~n:~E:~N:~X:', 'v3~E:~N:~X:~e:~n:~x:', 'v3~e:~n:~x:~E:~X:~N:',
      'v2~e:~n:~x:~E:~N:~X:', 'v4~e:~n:~x:~E:~N:~X:', 'V3~e:~n:~x:~E:~N:~X:',
      shooterOnly('700_16_16'), escapeOnly('700_16_16_3'), shooterOnly('700_16_16_0'), shooterOnly('700_16_16_6'),
      shooterOnly('700_16_16_03'), shooterOnly('0700_16_16_3'), shooterOnly('700_016_16_3'),
      shooterOnly('0_16_16_3'), shooterOnly('1000000_16_16_3'), shooterOnly('700_1_16_3'), shooterOnly('700_16_65_3'),
      shooterOnly(Array(6).fill('5_8_8_1').join('.')), escapeOnly(Array(6).fill('5_8_8').join('.')),
      shooterOnly('1_8_8_1.2_8_8_1'), escapeOnly('1_8_8.2_8_8'), shooterOnly('700_16_16_3.'), shooterOnly(' 700_16_16_3'),
      `${EMPTY}\n`, `${EMPTY} `, ` ${EMPTY}`, EMPTY + 'x'.repeat(512), '__proto__', 'v3~__proto__:~n:~x:~E:~N:~X:', '',
    ];
    for (const text of bad) assert.equal(parseScoreBook(text), null, JSON.stringify(text));
    for (const v of [undefined, null, 42, {}, [], [EMPTY], { toString: () => EMPTY }]) {
      assert.equal(parseScoreBook(v), null);
    }
  });

  test('refus (null) des valeurs v2 mal formées', () => {
    const bad = [
      'v2~e:~n:~x:' + 'x'.repeat(512), 'v1~e:~n:~x:', 'v2~e:~n:', 'v2~n:~e:~x:', 'v2~e:~e:~n:~x:',
      'v2~e:~x:~n:', 'v2~e:6_8_8.5_8_8.4_8_8.3_8_8.2_8_8.1_8_8~n:~x:', 'v2~e:1_8_8.2_8_8~n:~x:',
      'v2~e:0_8_8~n:~x:', 'v2~e:1000000_8_8~n:~x:', 'v2~e:012_8_8~n:~x:', 'v2~e:12_1_8~n:~x:',
      'v2~e:12_8_65~n:~x:', 'v2~e:12_08_8~n:~x:', 'v2~e:12_8_8;~n:~x:', 'v2~e:12_8_8,~n:~x:',
      'v2~e:12%5F8_8~n:~x:', 'v2~e: 12_8_8~n:~x:', 'v2~e:<12_8_8~n:~x:', 'v2~e:１2_8_8~n:~x:',
      'v2~e:~n:~x:\u00e9', 'v2~__proto__:~n:~x:', ' v2~e:~n:~x:', 'v2~e:~n:~x: ',
      'v2~e:12_8_8.~n:~x:', 'v2~e:.12_8_8~n:~x:', 'V2~e:~n:~x:', 'v2~e:~n:~x:\n',
    ];
    for (const text of bad) assert.equal(parseScoreBook(text), null, JSON.stringify(text));
  });

  test('égalités acceptées (tri décroissant non strict)', () => {
    assert.notEqual(parseScoreBook('v2~e:5_8_8.5_9_9~n:~x:'), null);
    assert.notEqual(parseScoreBook(shooterOnly('5_8_8_1.5_9_9_4')), null);
  });

  test('fuzz : jamais d\'exception, résultat null ou livre valide', () => {
    const rng = createRng(1234);
    const alphabet = 'v123~enxENX:_.0123456789;, %<>\u00e9_';
    const seedText = 'v3~e:30_8_8~n:3072_16_16.900_8_8~x:12_2_2~E:~N:700_9_9_3~X:';
    for (let i = 0; i < 3000; i += 1) {
      let text;
      if (i % 2 === 0) {
        const chars = [...seedText];
        chars[Math.floor(rng() * chars.length)] = alphabet[Math.floor(rng() * alphabet.length)];
        text = chars.join('');
      } else {
        const len = Math.floor(rng() * 60);
        text = Array.from({ length: len }, () => alphabet[Math.floor(rng() * alphabet.length)]).join('');
      }
      let r;
      assert.doesNotThrow(() => { r = parseScoreBook(text); }, text);
      if (r !== null) assert.equal(serializeScoreBook(r), text, 'une chaîne acceptée se resérialise à l\'identique');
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
    for (const i of imports) assert.ok(['./difficulty.js', './game-variant.js', './movement.js', '../maze/maze.js'].includes(i), i);
  });
});
