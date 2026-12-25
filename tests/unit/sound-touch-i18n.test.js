// T1 (plan docs/design/tactile-son-sans-touche.md) : clés sound.muteTouch / sound.unmuteTouch
// dans les 9 langues. Même texte que sound.mute / sound.unmute, sans la parenthèse « touche X ».
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fr } from '../../src/i18n/fr.js';
import { en } from '../../src/i18n/en.js';
import { es } from '../../src/i18n/es.js';
import { it as itLocale } from '../../src/i18n/it.js';
import { de } from '../../src/i18n/de.js';
import { pt } from '../../src/i18n/pt.js';
import { zh } from '../../src/i18n/zh.js';
import { ja } from '../../src/i18n/ja.js';
import { ko } from '../../src/i18n/ko.js';

const LOCALES = { fr, en, es, it: itLocale, de, pt, zh, ja, ko };
const TOUCH_KEYS = ['sound.muteTouch', 'sound.unmuteTouch'];
const BASE_KEYS = ['sound.mute', 'sound.unmute'];

for (const [code, dict] of Object.entries(LOCALES)) {
  test(`${code} : clés *Touch présentes, non vides, sans « X »`, () => {
    for (const key of TOUCH_KEYS) {
      assert.equal(typeof dict[key], 'string', `${key} absente`);
      assert.ok(dict[key].trim().length > 0, `${key} vide`);
      assert.ok(!/X/.test(dict[key]), `${key} mentionne encore la touche X`);
      assert.ok(!/[()（）]/.test(dict[key]), `${key} contient une parenthèse`);
    }
  });

  test(`${code} : *Touch = texte de la clé de base moins la parenthèse finale`, () => {
    for (let i = 0; i < BASE_KEYS.length; i++) {
      const base = dict[BASE_KEYS[i]];
      const touch = dict[TOUCH_KEYS[i]];
      assert.ok(base.includes('X'), `${BASE_KEYS[i]} doit garder la touche X`);
      assert.ok(base.startsWith(touch), `${TOUCH_KEYS[i]} ne reprend pas le début de ${BASE_KEYS[i]}`);
      const rest = base.slice(touch.length).trim();
      assert.ok(/^[(（]/.test(rest), `reste de ${BASE_KEYS[i]} hors parenthèse : « ${rest} »`);
    }
  });
}

test('fr : libellés tactiles exacts (plan T1)', () => {
  assert.equal(fr['sound.muteTouch'], 'Couper le son');
  assert.equal(fr['sound.unmuteTouch'], 'Rétablir le son');
});
