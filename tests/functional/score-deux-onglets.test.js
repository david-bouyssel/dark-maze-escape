// Meilleurs scores avec deux onglets ouverts : le vrai src/main.js sous DOM factice. L'autre
// onglet est simulé en changeant le cookie (jar.value) pendant que la page reste ouverte.
import '../french-navigator.js';
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_DIFFICULTY } from '../../src/game/difficulty.js';
import { parseScoreBook } from '../../src/game/score.js';
import { loadMain, restoreGlobals, saveGlobals } from './main-dom.js';
import { findShooterRun, playShooterRun } from './shooter-run.js';

const COOKIE = 'labyrinthe_sombre_scores';
const RUN = findShooterRun({ monsterCount: 1 });
const LINK = `?seed=${RUN.seed}&w=${RUN.size}&h=${RUN.size}&v=shooter&m=1`;
const cookie = (value) => `${COOKIE}=${value}`;
const written = (jar) => parseScoreBook(jar.writes.at(-1).split(';')[0].slice(COOKIE.length + 1));
const digits = (text) => Number(String(text).replace(/\D/g, ''));
const scoresOf = (list) => list.map((entry) => entry.score);

/** Partie gagnée ; `during` est appelé une fois, en cours de manche. */
async function win(jar, during) {
  const app = await loadMain(LINK, jar);
  app.click('fps-enter-button');
  playShooterRun(app, RUN, (index) => { if (index === 5) during(); });
  assert.equal(app.el('end-screen').hidden, false, 'écran de fin');
  return app;
}

describe('meilleurs scores : deux onglets ouverts', () => {
  before(saveGlobals);
  after(restoreGlobals);

  test('score enregistré par l\'autre onglet pendant la manche : gardé, rang et top 5 à jour', async () => {
    const jar = { value: '', writes: [] };
    const app = await win(jar, () => {
      jar.value = cookie('v3~e:~n:3072_16_16~x:~E:~N:900000_16_16_5~X:');
    });
    assert.equal(jar.writes.length, 1, 'une seule écriture');
    const book = written(jar);
    assert.deepEqual(scoresOf(book.escape.normal), [3072], 'Fuite de l\'autre onglet gardée');
    const list = book.shooter[DEFAULT_DIFFICULTY];
    assert.equal(list.length, 2, 'les deux scores de Chasse');
    assert.equal(list[0].score, 900000);
    const rows = app.el('end-top-body').children;
    assert.equal(rows.length, 2);
    assert.equal(digits(rows[0].children[1].textContent), 900000);
    assert.deepEqual(rows.map((row) => row.classList.contains('is-current')), [false, true]);
  });

  test('cookie disparu ou illisible pendant la manche : scores de la session gardés', async () => {
    for (const value of ['', cookie('v3~n:<script>'), cookie('v9~')]) {
      const jar = { value: cookie('v3~e:~n:3072_16_16~x:~E:~N:900000_16_16_5~X:'), writes: [] };
      await win(jar, () => { jar.value = value; });
      const book = written(jar);
      assert.deepEqual(scoresOf(book.escape.normal), [3072], value);
      assert.equal(book.shooter[DEFAULT_DIFFICULTY].length, 2, value);
    }
  });

  test('cookie inchangé : aucun score en double', async () => {
    const jar = { value: cookie('v3~e:~n:3072_16_16.3072_16_16~x:~E:~N:900000_16_16_5~X:'), writes: [] };
    await win(jar, () => {});
    const book = written(jar);
    assert.deepEqual(scoresOf(book.escape.normal), [3072, 3072], 'deux vrais ex aequo gardés');
    assert.equal(book.shooter[DEFAULT_DIFFICULTY].length, 2);
  });

  test('écran des scores : montre le score de l\'autre onglet, sans écrire', async () => {
    const jar = { value: '', writes: [] };
    const app = await loadMain('', jar);
    app.click('version-escape-button');
    jar.value = cookie('v3~e:~n:3072_16_16~x:~E:~N:~X:');
    app.click('title-scores-button');
    const rows = app.el('scores-body-normal').children;
    assert.equal(digits(rows[0].children[1]?.textContent), 3072);
    assert.deepEqual(jar.writes, []);
  });
});
