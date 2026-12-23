// Tests de sécurité (testeur-securite) : langues zh, ja, ko. Entrées hostiles de la détection
// de langue et contenu des fichiers de langue (les scans de security-static-scan.test.js
// couvrent déjà tout src/ : sinks HTML, réseau, stockage, console, secrets).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { detectLocale, localeTag, LOCALE_CODES } from '../../src/i18n/i18n.js';
import { zh } from '../../src/i18n/zh.js';
import { ja } from '../../src/i18n/ja.js';
import { ko } from '../../src/i18n/ko.js';

const TAGS = ['fr', 'en', 'es', 'it', 'de', 'pt', 'zh-Hans', 'ja', 'ko'];
// Caractères de contrôle, de format (dont bidirectionnels, largeur nulle, BOM) ou invisibles.
const INVISIBLE = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\u034F\u115F\u1160\u3164\uFFA0]/u;

describe('sécurité : détection de langue', () => {
  const hostile = [
    undefined, null, 0, true, 3n, Symbol('s'), '', 'zh', {}, { 0: 'zh', length: 1 },
    { toString() { throw new Error('boom'); } },
  ];

  test('localeTag : toute entrée hostile donne la langue par défaut', () => {
    for (const code of [...hostile.filter((v) => v !== 'zh'), '__proto__', 'constructor', 'toString',
      'hasOwnProperty', ['zh'], new String('zh'), 'ZH', 'zh-Hans', 'zh\u0000', 'a'.repeat(1e6)]) {
      assert.equal(localeTag(code), 'fr');
    }
    assert.deepEqual(LOCALE_CODES.map(localeTag), TAGS);
  });

  test('detectLocale : navigator.languages forgé, résultat toujours dans la liste, sans lever', () => {
    for (const value of hostile) {
      assert.equal(detectLocale(value), 'fr');
      assert.ok(LOCALE_CODES.includes(detectLocale([value])));
    }
    for (const first of ['__proto__', 'constructor', 'zh_CN', ' zh', 'zhx', '<img src=x>', '../zh',
      'a'.repeat(1e6), '-'.repeat(1e6)]) {
      assert.equal(detectLocale([first]), 'en');
    }
    for (const first of ['ZH-' + 'a'.repeat(1e6), 'zh-"><script>']) {
      assert.equal(detectLocale([first]), 'zh');
    }
  });
});

describe('sécurité : fichiers de langue zh, ja, ko', () => {
  for (const [code, resources] of Object.entries({ zh, ja, ko })) {
    test(`${code}.js : aucun caractère invisible ou bidirectionnel, aucun balisage ni URL`, () => {
      const source = readFileSync(new URL(`../../src/i18n/${code}.js`, import.meta.url), 'utf8');
      source.split(/\r?\n/).forEach((line, i) => {
        assert.doesNotMatch(line.replaceAll('\t', ' '), INVISIBLE, `${code}.js:${i + 1}`);
      });
      // Valeurs décodées : un caractère écrit en échappement \uXXXX est vu aussi.
      for (const [key, value] of Object.entries(resources)) {
        assert.equal(typeof value, 'string', key);
        assert.doesNotMatch(value.replaceAll('\n', ' '), INVISIBLE, key);
        assert.doesNotMatch(value, /<[a-z!/]|[a-z]+:\/\/|javascript:|www\./i, key);
      }
    });
  }
});
