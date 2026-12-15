import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KEY_BINDINGS, ACTION } from '../../src/game/input.js';
import { keyParams, KEY_LAYOUT } from '../../src/i18n/keys.js';
import { LOCALE_CODES, setLocale, t, getLocale } from '../../src/i18n/i18n.js';

const KEYS = ['fps.help', 'rules.controlsKeyboard'];
// Code physique -> lettre affichée sur AZERTY.
const AZERTY = { KeyW: 'Z', KeyQ: 'A', KeyA: 'Q' };
const letter = (code, locale) =>
  KEY_LAYOUT[locale] === 'azerty' && AZERTY[code] ? AZERTY[code] : code.slice(3);
const codeFor = (action) => Object.keys(KEY_BINDINGS).find((c) => c.startsWith('Key') && KEY_BINDINGS[c] === action);

function withLocale(code, fn) {
  const before = getLocale();
  setLocale(code);
  try {
    fn();
  } finally {
    setLocale(before);
  }
}

test('keyParams fr = AZERTY', () => {
  assert.deepEqual(keyParams('fr'), { moveKeys: 'Z S', turnKeys: 'A E', strafeKeys: 'Q D', mapKey: 'M' });
});

test('keyParams en = QWERTY', () => {
  assert.deepEqual(keyParams('en'), { moveKeys: 'W S', turnKeys: 'Q E', strafeKeys: 'A D', mapKey: 'M' });
});

test('keyParams autres langues et inconnues = QWERTY', () => {
  for (const l of ['es', 'it', 'de', 'pt', 'xx', '', undefined, null, 42, '__proto__']) {
    assert.deepEqual(keyParams(l), keyParams('en'), String(l));
  }
});

for (const locale of LOCALE_CODES) {
  test(`${locale} : aucune accolade résiduelle sans params`, () => {
    withLocale(locale, () => {
      for (const key of KEYS) {
        assert.doesNotMatch(t(key), /[{}]/, `${locale} ${key}`);
      }
    });
  });

  test(`${locale} : lettres affichées cohérentes avec KEY_BINDINGS`, () => {
    withLocale(locale, () => {
      const p = keyParams(locale);
      const L = (a) => letter(codeFor(a), locale);
      assert.equal(p.moveKeys, `${L(ACTION.FORWARD)} ${L(ACTION.BACKWARD)}`);
      assert.equal(p.turnKeys, `${L(ACTION.TURN_LEFT)} ${L(ACTION.TURN_RIGHT)}`);
      assert.equal(p.strafeKeys, `${L(ACTION.STRAFE_LEFT)} ${L(ACTION.STRAFE_RIGHT)}`);
      for (const key of KEYS) {
        const text = t(key);
        assert.ok(text.includes(p.moveKeys), `${key} moveKeys`);
        assert.ok(text.includes(p.turnKeys), `${key} turnKeys`);
        assert.ok(text.includes(p.strafeKeys), `${key} strafeKeys`);
      }
    });
  });

  test(`${locale} : params explicites l'emportent`, () => {
    withLocale(locale, () => {
      for (const key of KEYS) {
        const text = t(key, { moveKeys: 'ZZ9', turnKeys: 'TT9', strafeKeys: 'SS9' });
        assert.ok(text.includes('ZZ9') && text.includes('TT9') && text.includes('SS9'), key);
        assert.ok(!text.includes(keyParams(locale).moveKeys), key);
      }
    });
  });
}

test('placeholder inconnu laissé tel quel', () => {
  assert.equal(t('fps.help', {}).includes('{'), false);
  withLocale('fr', () => {
    assert.equal(t('nope.key'), 'nope.key');
  });
});
