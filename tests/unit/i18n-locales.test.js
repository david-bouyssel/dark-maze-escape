// Langues de l'interface : parité des clés et des paramètres entre fr.js et en.js,
// sélection de la langue (setLocale, detectLocale) et effet sur t().
import { test, describe, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { fr } from '../../src/i18n/fr.js';
import { en } from '../../src/i18n/en.js';
import { t, setLocale, getLocale, detectLocale, DEFAULT_LOCALE } from '../../src/i18n/i18n.js';

const params = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('parité fr / en', () => {
  test('mêmes clés', () => {
    assert.deepEqual(Object.keys(en).sort(), Object.keys(fr).sort());
  });

  test('mêmes paramètres {nom} pour chaque clé', () => {
    for (const key of Object.keys(fr)) {
      assert.deepEqual(params(en[key]), params(fr[key]), key);
    }
  });

  test('aucune valeur vide ; ressources gelées', () => {
    for (const key of Object.keys(en)) {
      assert.equal(typeof en[key], 'string');
      assert.notEqual(en[key].trim(), '', key);
    }
    assert.ok(Object.isFrozen(en));
  });

  test('l’anglais est réellement traduit (au moins 80 % des textes diffèrent)', () => {
    const same = Object.keys(fr).filter((key) => fr[key] === en[key]).length;
    assert.ok(same / Object.keys(fr).length < 0.2, `${same} textes identiques`);
  });
});

describe('langue courante', () => {
  afterEach(() => setLocale(DEFAULT_LOCALE));

  test('français par défaut', () => {
    assert.equal(getLocale(), 'fr');
    assert.equal(t('title.newGame'), fr['title.newGame']);
  });

  test('setLocale("en") change t() ; retour au français', () => {
    assert.equal(setLocale('en'), true);
    assert.equal(getLocale(), 'en');
    assert.equal(t('title.newGame'), 'New game');
    assert.equal(t('info.current', { seed: 1, width: 2, height: 3 }), 'Seed: 1 — 2 × 3');
    setLocale('fr');
    assert.equal(t('title.newGame'), 'Nouvelle partie');
  });

  test('code inconnu ou non chaîne : ignoré, langue inchangée', () => {
    for (const bad of ['ja', '', 'constructor', '__proto__', null, undefined, 3, {}]) {
      assert.equal(setLocale(bad), false);
      assert.equal(getLocale(), 'fr');
    }
  });

  test('clé inconnue en anglais -> la clé elle-même', () => {
    setLocale('en');
    assert.equal(t('nope.key'), 'nope.key');
    assert.equal(t('constructor'), 'constructor');
  });
});

describe('detectLocale', () => {
  test('français et variantes -> fr', () => {
    for (const l of ['fr', 'fr-FR', 'fr-CA', 'FR-be']) assert.equal(detectLocale([l, 'en']), 'fr');
  });

  test('autre langue en tête -> en', () => {
    for (const l of ['en-US', 'ja', 'zh-CN', 'frisian']) assert.equal(detectLocale([l, 'fr']), 'en');
  });

  test('information absente ou invalide -> fr', () => {
    for (const v of [undefined, null, [], 'fr', 3, [null], {}]) assert.equal(detectLocale(v), 'fr');
  });
});
