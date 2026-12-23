// Six langues (fr, en, es, it, de, pt) : parité, détection, cycle, noms, touches.
import { test, describe, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fr } from '../../src/i18n/fr.js';
import { en } from '../../src/i18n/en.js';
import { es } from '../../src/i18n/es.js';
import { it as itLocale } from '../../src/i18n/it.js';
import { de } from '../../src/i18n/de.js';
import { pt } from '../../src/i18n/pt.js';
import {
  t, setLocale, getLocale, detectLocale, nextLocale, localeName, LOCALE_CODES, DEFAULT_LOCALE,
} from '../../src/i18n/i18n.js';

const ALL = { fr, en, es, it: itLocale, de, pt };
const params = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('parité des 6 locales avec fr', () => {
  for (const [code, loc] of Object.entries(ALL)) {
    test(`${code} : mêmes clés que fr`, () => {
      assert.deepEqual(Object.keys(loc).sort(), Object.keys(fr).sort());
    });
    test(`${code} : mêmes placeholders par clé`, () => {
      for (const key of Object.keys(fr)) assert.deepEqual(params(loc[key]), params(fr[key]), `${code} ${key}`);
    });
    test(`${code} : valeurs chaînes non vides`, () => {
      for (const key of Object.keys(loc)) {
        assert.equal(typeof loc[key], 'string', `${code} ${key}`);
        assert.notEqual(loc[key].trim(), '', `${code} ${key}`);
      }
    });
    test(`${code} : lang.groupLabel présent`, () => {
      assert.ok(loc['lang.groupLabel'].length > 0);
    });
  }
  test('popin « Quitter la partie ? » : 4 clés traduites dans chaque langue, textes propres à chacune', () => {
    const keys = ['quit.title', 'quit.message', 'quit.cancel', 'quit.confirm'];
    for (const key of keys) {
      for (const [code, loc] of Object.entries(ALL)) {
        assert.ok(typeof loc[key] === 'string' && loc[key].trim() !== '', `${code} ${key}`);
      }
      if (key !== 'quit.confirm') {
        assert.equal(new Set(Object.values(ALL).map((loc) => loc[key])).size, 6, key);
      }
    }
    assert.equal(fr['quit.title'], 'Quitter la partie ?');
    assert.equal(fr['quit.cancel'], 'Continuer la partie');
    assert.equal(fr['quit.confirm'], 'Quitter');
  });
  test('aide « plan masqué » retirée : ni clé, ni élément, ni usage dans le code', () => {
    for (const [code, loc] of Object.entries(ALL)) assert.equal('setup.hiddenMap' in loc, false, code);
    for (const file of ['index.html', 'main.js']) {
      const source = readFileSync(new URL(`../../src/${file}`, import.meta.url), 'utf8');
      assert.doesNotMatch(source, /hiddenMap|hidden-map/, file);
    }
  });
  test('lang.name distincts', () => {
    const names = Object.values(ALL).map((l) => l['lang.name']);
    assert.equal(new Set(names).size, 6);
  });
});

describe('setLocale / t avec les nouvelles langues', () => {
  afterEach(() => setLocale(DEFAULT_LOCALE));
  test('es, it, de, pt acceptées et t() change', () => {
    for (const [code, loc] of Object.entries(ALL)) {
      assert.equal(setLocale(code), true);
      assert.equal(getLocale(), code);
      assert.equal(t('title.newGame'), loc['title.newGame']);
    }
  });
  test('invalides toujours refusées', () => {
    for (const bad of ['ja', '', 'DE', 'constructor', null, 3]) assert.equal(setLocale(bad), false);
  });
});

describe('detectLocale 6 langues', () => {
  test('variantes -> code', () => {
    const cases = { es: 'es', 'es-MX': 'es', 'it-IT': 'it', 'de-DE': 'de', 'de-AT': 'de', 'pt-BR': 'pt', 'PT-pt': 'pt', 'en-US': 'en', 'fr-CA': 'fr' };
    for (const [l, exp] of Object.entries(cases)) assert.equal(detectLocale([l]), exp, l);
  });
  test('autres -> en', () => {
    for (const l of ['ja', 'zh-CN', 'frisian', 'deutsch']) assert.equal(detectLocale([l]), 'en', l);
  });
  test('première langue seulement', () => {
    assert.equal(detectLocale(['de', 'fr']), 'de');
    assert.equal(detectLocale(['ja', 'de']), 'en');
  });
  test('absent/invalide -> fr', () => {
    for (const v of [undefined, null, [], 'fr', 3, [null], {}]) assert.equal(detectLocale(v), 'fr');
  });
});

describe('nextLocale / localeName / LOCALE_CODES', () => {
  test('ordre des codes', () => {
    assert.deepEqual([...LOCALE_CODES], ['fr', 'en', 'es', 'it', 'de', 'pt']);
  });
  test('cycle fr->en->es->it->de->pt->fr', () => {
    const seq = ['fr', 'en', 'es', 'it', 'de', 'pt', 'fr'];
    for (let i = 0; i < seq.length - 1; i++) assert.equal(nextLocale(seq[i]), seq[i + 1]);
  });
  test('6 appels ramènent à l’origine', () => {
    for (const c of LOCALE_CODES) {
      let x = c;
      for (let i = 0; i < 6; i++) x = nextLocale(x);
      assert.equal(x, c);
    }
  });
  test('code inconnu -> fr', () => {
    for (const bad of ['ja', '', null, undefined, 3, 'constructor']) assert.equal(nextLocale(bad), 'fr');
  });
  test('localeName : nom propre', () => {
    const exp = { fr: 'Français', en: 'English', es: 'Español', it: 'Italiano', de: 'Deutsch', pt: 'Português' };
    for (const [c, n] of Object.entries(exp)) assert.equal(localeName(c), n);
  });
});

describe('touches affichées', () => {
  const keyTexts = (l) => [l['rules.controlsKeyboard']];
  test('schéma Doom : ↑ ↓, ← →, Alt + ← →, sans paramètre ni lettre de déplacement', () => {
    for (const [code, l] of Object.entries(ALL)) {
      for (const s of keyTexts(l)) {
        assert.doesNotMatch(s, /[{}]/, code);
        assert.match(s, /↑ ↓/, code);
        assert.match(s, /← →/, code);
        assert.match(s, /Alt \+ ← →/, code);
        assert.doesNotMatch(s, /\b(Z S|W S|Q D|A D|A E|Q E)\b/, code);
      }
    }
  });
  test('tir : Ctrl (Strg en allemand), plus Espace', () => {
    for (const [code, l] of Object.entries(ALL)) {
      const name = code === 'de' ? 'Strg' : 'Ctrl';
      for (const key of ['rules.shooterFire']) {
        assert.ok(l[key].includes(name), `${code} ${key}`);
        assert.doesNotMatch(l[key], /Espace|Space|Espacio|Spazio|Espaço|Leertaste/, `${code} ${key}`);
      }
    }
  });
  test('la carte n\'est plus « M »', () => {
    for (const [code, l] of Object.entries(ALL)) {
      for (const s of keyTexts(l)) assert.doesNotMatch(s, /(\bM ?:|: M\b|\bM \()/, code);
    }
  });
  test('la carte est « Tab »', () => {
    for (const [code, l] of Object.entries(ALL)) {
      for (const s of keyTexts(l)) assert.match(s, /(\bTab ?:|: Tab\b)/, code);
    }
  });
});
