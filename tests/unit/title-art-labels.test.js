// Plan docs/design/dessins-ecrans-titre.md (T5) §6 cas 10-11 : libellés des dessins et canvas de version.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fr } from '../../src/i18n/fr.js';
import { en } from '../../src/i18n/en.js';
import { es } from '../../src/i18n/es.js';
import { it as itLocale } from '../../src/i18n/it.js';
import { de } from '../../src/i18n/de.js';
import { pt } from '../../src/i18n/pt.js';

const ALL = { fr, en, es, it: itLocale, de, pt };

test('10. version.artLabel et title.artLabelShooter présentes et non vides dans les 6 langues', () => {
  for (const [code, loc] of Object.entries(ALL)) {
    for (const key of ['version.artLabel', 'title.artLabelShooter']) {
      assert.equal(typeof loc[key], 'string', `${code} ${key}`);
      assert.ok(loc[key].trim().length > 0, `${code} ${key} vide`);
    }
  }
});

test('11. index.html : #version-canvas (role img, aria-label i18n) dans #version-screen avant #version-escape-button', () => {
  const html = readFileSync(new URL('../../src/index.html', import.meta.url), 'utf8');
  const tag = html.match(/<canvas[^>]*\sid="version-canvas"[^>]*>/);
  assert.ok(tag, '#version-canvas absent');
  assert.match(tag[0], /role="img"/);
  assert.match(tag[0], /data-i18n-aria-label="version\.artLabel"/);
  const screen = html.indexOf('id="version-screen"');
  const canvas = html.indexOf('id="version-canvas"');
  const button = html.indexOf('id="version-escape-button"');
  assert.ok(screen >= 0 && screen < canvas && canvas < button);
});
