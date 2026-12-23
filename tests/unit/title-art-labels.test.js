// Plan docs/design/dessins-ecrans-titre.md (T5) §6 cas 10-11 : libellés des dessins et cartes de l'écran de version.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fr } from '../../src/i18n/fr.js';
import { en } from '../../src/i18n/en.js';
import { es } from '../../src/i18n/es.js';
import { it as itLocale } from '../../src/i18n/it.js';
import { de } from '../../src/i18n/de.js';
import { pt } from '../../src/i18n/pt.js';
import { zh } from '../../src/i18n/zh.js';
import { ja } from '../../src/i18n/ja.js';
import { ko } from '../../src/i18n/ko.js';

const ALL = { fr, en, es, it: itLocale, de, pt, zh, ja, ko };

test('10. title.artLabelShooter non vide dans les 9 langues ; version.artLabel (ancien diptyque) retirée', () => {
  for (const [code, loc] of Object.entries(ALL)) {
    const key = 'title.artLabelShooter';
    assert.equal(typeof loc[key], 'string', `${code} ${key}`);
    assert.ok(loc[key].trim().length > 0, `${code} ${key} vide`);
    assert.equal(Object.hasOwn(loc, 'version.artLabel'), false, code);
  }
});

test('11. index.html : chaque carte est un bouton avec dessin décoratif, nom et phrase', () => {
  const html = readFileSync(new URL('../../src/index.html', import.meta.url), 'utf8');
  for (const id of ['escape', 'shooter']) {
    const card = html.match(new RegExp(`<button id="version-${id}-button"[\\s\\S]*?</button>`));
    assert.ok(card, `#version-${id}-button absent`);
    const canvas = card[0].match(new RegExp(`<canvas id="version-${id}-canvas"[^>]*>`));
    assert.ok(canvas, `#version-${id}-canvas hors de sa carte`);
    assert.match(canvas[0], /aria-hidden="true"/, 'le nom et la phrase décrivent déjà la carte');
    const detail = card[0].indexOf(`data-i18n="version.${id}Detail"`);
    const name = card[0].indexOf(`data-i18n="version.${id}"`);
    assert.ok(card[0].indexOf('<canvas') < name && name < detail);
  }
  assert.doesNotMatch(html, /id="version-canvas"/);
});
