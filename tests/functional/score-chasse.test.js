// Plan docs/design/score-chasse.md §5 et §8 : score de la Chasse dans le vrai src/main.js sous
// DOM factice, avec un faux cookie. Victoires jouées à 1 et 3 monstres, défaite, abandon,
// classements séparés, reprise du cookie v2, écran des scores selon la version, règles.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_DIFFICULTY } from '../../src/game/difficulty.js';
import { computeShooterScore, parseScoreBook } from '../../src/game/score.js';
import { fr } from '../../src/i18n/fr.js';
import { ja } from '../../src/i18n/ja.js';
import { setLocale, t } from '../../src/i18n/i18n.js';
import { loadMain, restoreGlobals, saveGlobals } from './main-dom.js';
import { findShooterRun, playShooterRun } from './shooter-run.js';

const COOKIE = 'labyrinthe_sombre_scores';
const LEVELS = ['nightmare', 'normal', 'easy'];
const RUN_1 = findShooterRun({ monsterCount: 1 });
const RUN_3 = findShooterRun({ monsterCount: 3 });

const link = (run) => `?seed=${run.seed}&w=${run.size}&h=${run.size}&v=shooter&m=${run.monsterCount}`;
const jarWith = (value = '') => ({ value: value === '' ? '' : `${COOKIE}=${value}`, writes: [] });
/** Texte écrit en dernier, sans le nom ni les attributs. */
const written = (jar) => jar.writes.at(-1).split(';')[0].slice(COOKIE.length + 1);
const digits = (text) => Number(String(text).replace(/\D/g, ''));
const expectedScore = (run) => computeShooterScore({
  width: run.size, height: run.size, difficulty: DEFAULT_DIFFICULTY,
  elapsed: run.elapsed, exitDistance: run.exitDistance, monsterCount: run.monsterCount,
});
const cells = (app, bodyId) => app.el(bodyId).children.map((row) => row.children.map((c) => c.textContent));

async function win(run, jar, atImage) {
  const app = await loadMain(link(run), jar);
  assert.equal(jar.writes.length, 0, 'aucune écriture au chargement');
  app.click('fps-enter-button');
  playShooterRun(app, run, atImage && ((index) => atImage(app, index)));
  assert.equal(app.el('end-screen').hidden, false, 'écran de fin');
  assert.equal(app.el('end-title').textContent, fr['end.wonTitle']);
  return app;
}

describe('score de la Chasse : main.js sous DOM factice', () => {
  before(saveGlobals);
  after(() => { setLocale('fr'); restoreGlobals(); });

  for (const run of [RUN_1, RUN_3]) {
    const n = run.monsterCount;
    test(`victoire à ${n} monstre(s) : une seule écriture v3, bonne liste, bon N, bon total`, async () => {
      const jar = jarWith();
      const app = await win(run, jar);
      const score = expectedScore(run);
      assert.equal(jar.writes.length, 1, 'une seule écriture');
      assert.equal(written(jar), `v3~e:~n:~x:~E:~N:${score.total}_${run.size}_${run.size}_${n}~X:`);
      for (let i = 0; i < 100; i += 1) app.step();
      assert.equal(jar.writes.length, 1, 'aucune écriture pendant le décompte');

      assert.equal(app.el('end-score').hidden, false);
      assert.equal(digits(app.el('end-score-total').textContent), score.total, 'total après décompte');
      assert.equal(app.el('end-score-monsters').hidden, false);
      const [head, value] = app.el('end-score-monsters').textContent.split('×');
      assert.equal(digits(head), n, 'nombre de monstres affiché');
      assert.equal(Number(value.trim().replace(',', '.')), score.monsterFactor, 'facteur affiché');
      assert.equal(app.el('end-stat-kills').hidden, false);
      assert.equal(app.el('end-top').hidden, false);
      assert.equal(app.el('end-top-monsters').hidden, false, 'colonne « Monstres »');
      const rows = app.el('end-top-body').children;
      assert.equal(rows.length, 1);
      assert.equal(rows[0].children.length, 4);
      assert.equal(digits(rows[0].children[1].textContent), score.total);
      assert.equal(rows[0].children[3].textContent, String(n));
      assert.equal(rows[0].classList.contains('is-current'), true);
    });
  }

  test('N figé par la manche : #maze-monsters changé en cours de partie est sans effet', async () => {
    for (const [run, forged] of [[RUN_1, '5'], [RUN_3, '1']]) {
      const jar = jarWith();
      const app = await win(run, jar, (a, index) => {
        if (index !== 5) return;
        a.el('maze-monsters').value = forged;
        a.el('maze-monsters').dispatch('input', {});
        a.el('maze-monsters').dispatch('change', {});
      });
      assert.equal(app.el('maze-monsters').value, forged, 'témoin : formulaire bien changé');
      assert.equal(jar.writes.length, 1);
      const [entry] = parseScoreBook(written(jar)).shooter[DEFAULT_DIFFICULTY];
      assert.equal(entry.monsters, run.monsterCount);
      assert.equal(entry.score, expectedScore(run).total);
      assert.equal(app.el('end-top-body').children[0].children[3].textContent, String(run.monsterCount));
    }
  });

  test('« Rejouer » puis nouvelle victoire : deux entrées, l’ancienne devant à égalité', async () => {
    const jar = jarWith();
    const app = await win(RUN_1, jar);
    app.click('replay-button');
    playShooterRun(app, RUN_1);
    assert.equal(jar.writes.length, 2);
    assert.equal(parseScoreBook(written(jar)).shooter[DEFAULT_DIFFICULTY].length, 2);
    assert.deepEqual(app.el('end-top-body').children.map((r) => r.classList.contains('is-current')), [false, true]);
  });

  test('scores de Fuite conservés (cookie v3 et cookie v2), Chasse triée', async () => {
    const total = expectedScore(RUN_1).total;
    const own = `${total}_3_3_1`;
    const v3 = jarWith('v3~e:30_8_8~n:3072_16_16~x:12_2_2~E:7_4_4_2~N:3053_16_16_3~X:');
    const app = await win(RUN_1, v3);
    assert.equal(written(v3), `v3~e:30_8_8~n:3072_16_16~x:12_2_2~E:7_4_4_2~N:3053_16_16_3.${own}~X:`);
    assert.deepEqual(cells(app, 'end-top-body').map((r) => [digits(r[1]), r[3]]), [[3053, '3'], [total, '1']]);
    const v2 = jarWith('v2~e:~n:3072_16_16.900_8_8~x:');
    await win(RUN_1, v2);
    assert.equal(written(v2), `v3~e:~n:3072_16_16.900_8_8~x:~E:~N:${own}~X:`);
  });

  test('changement de langue sur l’écran de fin : ligne des monstres retraduite, aucune écriture', async () => {
    try {
      const jar = jarWith();
      const app = await win(RUN_3, jar);
      app.el('lang-flags').children.find((b) => b.getAttribute('data-lang') === 'ja').dispatch('click', {});
      assert.ok(app.el('end-score-monsters').textContent.startsWith(ja['end.scoreDetailMonsters'].split('{')[0]));
      assert.equal(app.el('end-top-body').children[0].children[3].textContent, '3');
      assert.equal(jar.writes.length, 1);
    } finally {
      setLocale('fr');
    }
  });

  test('défaite : aucune écriture, bloc de score et top 5 masqués', async () => {
    const jar = jarWith('v3~e:~n:~x:~E:~N:3053_16_16_3~X:');
    const app = await loadMain(link(RUN_1), jar);
    app.click('fps-enter-button');
    for (let i = 0; i < 8000 && app.el('end-screen').hidden; i += 1) app.step();
    assert.equal(app.el('end-title').textContent, fr['end.lostTitle']);
    assert.equal(app.el('end-score').hidden, true);
    assert.equal(app.el('end-top').hidden, true);
    assert.deepEqual(jar.writes, []);
  });

  test('abandon : aucune écriture, pas d’écran de fin', async () => {
    const jar = jarWith();
    const app = await loadMain(link(RUN_1), jar);
    app.click('fps-enter-button');
    for (let i = 0; i < 50; i += 1) app.step();
    app.key('Escape');
    assert.equal(app.el('quit-screen').hidden, false);
    app.click('quit-confirm-button');
    assert.equal(app.inFps(), false);
    assert.equal(app.el('end-screen').hidden, true);
    assert.deepEqual(jar.writes, []);
  });

  /** Écran des scores ouvert : contenu et colonnes attendus pour la version. */
  function assertScores(app, variant, normalRows) {
    const shooter = variant === 'shooter';
    assert.deepEqual(app.visible(), ['scores']);
    assert.equal(app.el('scores-variant').getAttribute('data-i18n'), `version.${variant}`);
    assert.equal(app.el('scores-variant').textContent, fr[`version.${variant}`]);
    for (const d of LEVELS) assert.equal(app.el(`scores-monsters-${d}`).hidden, !shooter, d);
    const rows = cells(app, 'scores-body-normal').map((r) => [digits(r[1]), ...r.slice(2)]);
    assert.deepEqual(rows, normalRows);
    for (const d of ['nightmare', 'easy']) {
      assert.deepEqual(cells(app, `scores-body-${d}`), [[fr['scores.empty']]], d);
      assert.equal(app.el(`scores-body-${d}`).children[0].children[0].colSpan, shooter ? 4 : 3, d);
    }
  }

  test('écran des scores : contenu, version et colonnes, aussi après « Changer de version »', async () => {
    const jar = jarWith('v3~e:~n:3072_16_16~x:~E:~N:3053_16_16_3.1920_16_16_1~X:');
    const app = await loadMain('', jar);
    const hunt = [[3053, '16 × 16', '3'], [1920, '16 × 16', '1']];
    const open = () => { app.click('title-scores-button'); };
    app.click('version-shooter-button');
    open();
    assertScores(app, 'shooter', hunt);
    app.click('scores-back-button');
    app.click('title-version-button');
    app.click('version-escape-button');
    open();
    assertScores(app, 'escape', [[3072, '16 × 16']]);
    app.click('scores-back-button');
    app.click('title-version-button');
    app.click('version-shooter-button');
    open();
    assertScores(app, 'shooter', hunt);
    assert.deepEqual(jar.writes, [], 'la lecture n’écrit rien');
  });

  test('écran des scores ouvert en Chasse : changement de langue, contenu gardé', async () => {
    try {
      const app = await loadMain('', jarWith('v3~e:~n:3072_16_16~x:~E:~N:3053_16_16_3~X:'));
      app.click('version-shooter-button');
      app.click('title-scores-button');
      app.el('lang-flags').children.find((b) => b.getAttribute('data-lang') === 'ja').dispatch('click', {});
      assert.equal(app.el('scores-variant').getAttribute('data-i18n'), 'version.shooter');
      assert.deepEqual(cells(app, 'scores-body-easy'), [[ja['scores.empty']]]);
      const rows = cells(app, 'scores-body-normal');
      assert.equal(rows.length, 1);
      assert.equal(digits(rows[0][1]), 3053);
      assert.equal(rows[0][3], '3');
      assert.equal(app.el('scores-monsters-easy').hidden, false);
    } finally {
      setLocale('fr');
    }
  });

  test('règles de la Chasse : section Score après les difficultés', () => {
    const html = readFileSync(new URL('../../src/index.html', import.meta.url), 'utf8');
    const shooter = html.slice(html.indexOf('id="rules-shooter"'), html.indexOf('</section>', html.indexOf('id="rules-shooter"')));
    const title = shooter.indexOf('<h3 data-i18n="rules.scoreTitle">');
    assert.ok(title > shooter.lastIndexOf('</ul>'), 'titre Score après les listes');
    assert.ok(shooter.indexOf('<p data-i18n="rules.shooterScore">') > title);
    assert.equal(html.split('rules.shooterScore').length - 1, 1, 'seulement dans les règles de la Chasse');
    assert.notEqual(t('rules.shooterScore'), 'rules.shooterScore');
  });
});
