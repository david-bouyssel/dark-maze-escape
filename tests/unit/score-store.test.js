// Tests du store des meilleurs scores (T6, docs/design/score-top5.md §3.4, §6.2).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createScoreStore, SCORE_COOKIE } from '../../src/storage/score-store.js';
import { emptyScoreTable, insertScore } from '../../src/game/score.js';

const VALUE = 'v2~e:~n:3072_16_16.900_8_8~x:';

function env({ cookie = '', protocol = 'https:', pathname = '/dark-maze-escape/index.html' } = {}) {
  const writes = [];
  const document = {
    get cookie() { return cookie; },
    set cookie(v) { writes.push(v); },
  };
  return { env: { document, location: { pathname, protocol } }, writes };
}

const isEmpty = (t) => t.easy.length === 0 && t.normal.length === 0 && t.nightmare.length === 0;

describe('SCORE_COOKIE', () => {
  test('nom et durée du plan', () => {
    assert.equal(SCORE_COOKIE.name, 'labyrinthe_sombre_scores');
    assert.equal(SCORE_COOKIE.maxAge, 31536000);
    assert.ok(Object.isFrozen(SCORE_COOKIE));
  });
});

describe('load', () => {
  test('cookie absent -> table vide', () => {
    assert.ok(isEmpty(createScoreStore(env().env).load()));
  });

  test('cookie présent, seul ou entouré d\'autres cookies', () => {
    for (const cookie of [
      `labyrinthe_sombre_scores=${VALUE}`,
      `a=1; labyrinthe_sombre_scores=${VALUE}; b=2`,
      `xlabyrinthe_sombre_scores=v2~e:~n:~x:; labyrinthe_sombre_scores=${VALUE}`,
    ]) {
      const t = createScoreStore(env({ cookie }).env).load();
      assert.deepEqual(t.normal.map((e) => [e.score, e.width, e.height]), [[3072, 16, 16], [900, 8, 8]], cookie);
    }
  });

  test('nom préfixe ou suffixe ignoré, doublon -> vide, valeur invalide -> vide', () => {
    for (const cookie of [
      `xlabyrinthe_sombre_scores=${VALUE}`,
      `labyrinthe_sombre_scoresx=${VALUE}`,
      `labyrinthe_sombre_scores=${VALUE}; labyrinthe_sombre_scores=${VALUE}`,
      'labyrinthe_sombre_scores=v1~e:~n:3072_16_16~x:',
      'labyrinthe_sombre_scores=v2%7Ee%3A~n:~x:',
      'labyrinthe_sombre_scores=__proto__',
    ]) {
      assert.ok(isEmpty(createScoreStore(env({ cookie }).env).load()), cookie);
    }
  });

  test('getter qui lève ou env incomplet -> vide, sans exception', () => {
    const document = { get cookie() { throw new Error('blocked'); }, set cookie(v) { throw new Error('blocked'); } };
    const store = createScoreStore({ document, location: { pathname: '/', protocol: 'https:' } });
    assert.ok(isEmpty(store.load()));
    assert.equal(store.save(emptyScoreTable()), false);
    for (const bad of [undefined, null, {}, { document: null, location: null }]) {
      let s;
      assert.doesNotThrow(() => { s = createScoreStore(bad); });
      assert.doesNotThrow(() => s.load());
      assert.ok(isEmpty(s.load()));
      assert.doesNotThrow(() => s.save(emptyScoreTable()));
    }
  });

  test('store gelé', () => {
    assert.ok(Object.isFrozen(createScoreStore(env().env)));
  });
});

describe('save', () => {
  const table = insertScore(insertScore(emptyScoreTable(), 'normal', { score: 3072, width: 16, height: 16 }).table,
    'normal', { score: 900, width: 8, height: 8 }).table;

  test('https : chaîne exacte avec Secure, sans Domain', () => {
    const { env: e, writes } = env();
    assert.equal(createScoreStore(e).save(table), true);
    assert.deepEqual(writes, [
      `labyrinthe_sombre_scores=${VALUE}; Path=/dark-maze-escape/; Max-Age=31536000; SameSite=Strict; Secure`,
    ]);
    assert.doesNotMatch(writes[0], /domain/i);
  });

  test('http : pas de Secure ; chemin racine', () => {
    const { env: e, writes } = env({ protocol: 'http:', pathname: '/' });
    assert.equal(createScoreStore(e).save(table), true);
    assert.deepEqual(writes, [`labyrinthe_sombre_scores=${VALUE}; Path=/; Max-Age=31536000; SameSite=Strict`]);
  });

  test('chemin hostile -> Path=/', () => {
    const { env: e, writes } = env({ pathname: '/a;Domain=evil.example/' });
    createScoreStore(e).save(table);
    assert.match(writes[0], /; Path=\/; /);
    assert.doesNotMatch(writes[0], /evil|Domain/);
  });

  test('save puis load : relu à l\'identique', () => {
    let cookie = '';
    const document = { get cookie() { return cookie; }, set cookie(v) { cookie = v.split(';')[0]; } };
    const e = { document, location: { pathname: '/', protocol: 'http:' } };
    createScoreStore(e).save(table);
    assert.deepEqual(createScoreStore(e).load().normal.map((x) => x.score), [3072, 900]);
  });

  test('setter qui lève -> false', () => {
    const doc = { get cookie() { return ''; }, set cookie(v) { throw new Error('x'); } };
    assert.equal(createScoreStore({ document: doc, location: { pathname: '/', protocol: 'https:' } }).save(table), false);
  });
});
