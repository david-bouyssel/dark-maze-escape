// Neuf langues (fr, en, es, it, de, pt, zh, ja, ko) : parité, détection, cycle, noms, touches,
// balise lang et règles d'écriture de docs/design/langues-zh-ja-ko.md.
import { test, describe, afterEach } from 'node:test';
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
import {
  t, setLocale, getLocale, detectLocale, nextLocale, localeName, localeTag, LOCALE_CODES, DEFAULT_LOCALE,
} from '../../src/i18n/i18n.js';

const ALL = { fr, en, es, it: itLocale, de, pt, zh, ja, ko };
const params = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('parité des 9 locales avec fr', () => {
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
        assert.equal(new Set(Object.values(ALL).map((loc) => loc[key])).size, LOCALE_CODES.length, key);
      }
    }
    assert.equal(fr['quit.title'], 'Quitter la partie ?');
    assert.equal(fr['quit.cancel'], 'Continuer la partie');
    assert.equal(fr['quit.confirm'], 'Quitter la partie');
  });
  test('score de la Chasse : clés présentes et paramètres dans les 9 langues, plus de « sans score »', () => {
    const noScore = {
      fr: /score/i, en: /score/i, es: /puntuaci/i, it: /punteggi/i, de: /punkt|score/i,
      pt: /pontua/i, zh: /分数|得分|计分/, ja: /スコア/, ko: /점수/,
    };
    for (const [code, loc] of Object.entries(ALL)) {
      assert.deepEqual(params(loc['end.scoreDetailMonsters']), ['count', 'value'], code);
      assert.deepEqual(params(loc['rules.shooterScore']), [], code);
      assert.doesNotMatch(loc['rules.shooterRespawn'], noScore[code], code);
    }
    assert.equal(new Set(Object.values(ALL).map((loc) => loc['rules.shooterScore'])).size, LOCALE_CODES.length);
  });
  test('aide « plan masqué » retirée : ni clé, ni élément, ni usage dans le code', () => {
    for (const [code, loc] of Object.entries(ALL)) assert.equal('setup.hiddenMap' in loc, false, code);
    for (const file of ['index.html', 'main.js']) {
      const source = readFileSync(new URL(`../../src/${file}`, import.meta.url), 'utf8');
      assert.doesNotMatch(source, /hiddenMap|hidden-map/, file);
    }
  });
  test('ALL couvre exactement LOCALE_CODES', () => {
    assert.deepEqual(Object.keys(ALL), [...LOCALE_CODES]);
  });
  test('zh, ja, ko : mêmes clés dans le même ordre que fr, objets gelés', () => {
    for (const [code, loc] of Object.entries({ zh, ja, ko })) {
      assert.deepEqual(Object.keys(loc), Object.keys(fr), code);
      assert.ok(Object.isFrozen(loc), code);
    }
  });
  test('lang.name distincts', () => {
    const names = Object.values(ALL).map((l) => l['lang.name']);
    assert.equal(new Set(names).size, LOCALE_CODES.length);
  });
});

describe('setLocale / t avec les nouvelles langues', () => {
  afterEach(() => setLocale(DEFAULT_LOCALE));
  test('toutes les langues acceptées et t() change', () => {
    for (const [code, loc] of Object.entries(ALL)) {
      assert.equal(setLocale(code), true);
      assert.equal(getLocale(), code);
      assert.equal(t('title.newGame'), loc['title.newGame']);
    }
  });
  test('invalides toujours refusées', () => {
    for (const bad of ['xx', '', 'DE', 'zh-CN', 'zh-Hans', 'constructor', null, 3]) assert.equal(setLocale(bad), false);
  });
});

describe('detectLocale 9 langues', () => {
  test('variantes -> code', () => {
    const cases = { es: 'es', 'es-MX': 'es', 'it-IT': 'it', 'de-DE': 'de', 'de-AT': 'de', 'pt-BR': 'pt', 'PT-pt': 'pt', 'en-US': 'en', 'fr-CA': 'fr',
      zh: 'zh', 'zh-CN': 'zh', 'zh-TW': 'zh', 'zh-HK': 'zh', 'zh-Hant-TW': 'zh', 'ZH-cn': 'zh', 'ja-JP': 'ja', 'ko-KR': 'ko' };
    for (const [l, exp] of Object.entries(cases)) assert.equal(detectLocale([l]), exp, l);
  });
  test('autres -> en', () => {
    for (const l of ['ru', 'xx', 'zhx', 'jam', 'kok', 'frisian', 'deutsch']) assert.equal(detectLocale([l]), 'en', l);
  });
  test('première langue seulement', () => {
    assert.equal(detectLocale(['de', 'fr']), 'de');
    assert.equal(detectLocale(['ja', 'de']), 'ja');
    assert.equal(detectLocale(['ru', 'ja']), 'en');
  });
  test('absent/invalide -> fr', () => {
    for (const v of [undefined, null, [], 'fr', 3, [null], {}]) assert.equal(detectLocale(v), 'fr');
  });
});

describe('nextLocale / localeName / LOCALE_CODES', () => {
  test('ordre des codes', () => {
    assert.deepEqual([...LOCALE_CODES], ['fr', 'en', 'es', 'it', 'de', 'pt', 'zh', 'ja', 'ko']);
  });
  test('cycle fr->en->es->it->de->pt->zh->ja->ko->fr', () => {
    const seq = ['fr', 'en', 'es', 'it', 'de', 'pt', 'zh', 'ja', 'ko', 'fr'];
    for (let i = 0; i < seq.length - 1; i++) assert.equal(nextLocale(seq[i]), seq[i + 1]);
  });
  test('un tour complet ramène à l’origine', () => {
    for (const c of LOCALE_CODES) {
      let x = c;
      for (let i = 0; i < LOCALE_CODES.length; i++) x = nextLocale(x);
      assert.equal(x, c);
    }
  });
  test('code inconnu -> fr', () => {
    for (const bad of ['xx', '', null, undefined, 3, 'constructor']) assert.equal(nextLocale(bad), 'fr');
  });
  test('localeName : nom propre', () => {
    const exp = { fr: 'Français', en: 'English', es: 'Español', it: 'Italiano', de: 'Deutsch', pt: 'Português', zh: '简体中文', ja: '日本語', ko: '한국어' };
    for (const [c, n] of Object.entries(exp)) assert.equal(localeName(c), n);
  });
});

describe('localeTag', () => {
  test('neuf codes : zh -> zh-Hans, les autres tels quels', () => {
    for (const code of LOCALE_CODES) assert.equal(localeTag(code), code === 'zh' ? 'zh-Hans' : code, code);
  });
  test('code inconnu ou non-chaîne -> langue par défaut', () => {
    for (const bad of ['xx', '', 'ZH', 'zh-CN', 'constructor', '__proto__', undefined, null, 3, {}, ['zh']]) {
      assert.equal(localeTag(bad), DEFAULT_LOCALE, String(bad));
    }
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
  test('tir : Ctrl (Strg en allemand) ou F, plus Espace', () => {
    for (const [code, l] of Object.entries(ALL)) {
      const name = code === 'de' ? 'Strg' : 'Ctrl';
      for (const key of ['rules.shooterFire', 'rules.shooterControlsKeyboard']) {
        assert.ok(l[key].includes(name), `${code} ${key}`);
        assert.match(l[key], new RegExp(`${name} ?[^ ,.。、]+ ?F(?![a-z])`), `${code} ${key} : F`);
        assert.doesNotMatch(l[key], /Espace|Space|Espacio|Spazio|Espaço|Leertaste|空格|スペース|스페이스/, `${code} ${key}`);
      }
    }
  });
  test('la carte n\'est plus « M »', () => {
    for (const [code, l] of Object.entries(ALL)) {
      for (const s of keyTexts(l)) assert.doesNotMatch(s, /(\bM ?[:：]|[:：] ?M\b|\bM ?[(（])/, code);
    }
  });
  test('la carte est « Tab »', () => {
    for (const [code, l] of Object.entries(ALL)) {
      for (const s of keyTexts(l)) assert.match(s, /(\bTab ?[:：]|[:：] ?Tab\b)/, code);
    }
  });
});

// Plan langues-zh-ja-ko §4, §6 et §8 : règles d'écriture des textes zh, ja, ko.
const CJK = { zh, ja, ko };
const HAN = /\p{Script=Han}/u;
const KANA = /[\p{Script=Hiragana}\p{Script=Katakana}]/u;
const HANGUL = /\p{Script=Hangul}/u;
const UNCHANGED = [
  'app.title', 'scores.sizeValue', 'replay.time', 'touch.forward', 'touch.backward',
  'touch.turnLeft', 'touch.turnRight', 'touch.strafeLeft', 'touch.strafeRight',
];
const translated = Object.keys(fr).filter((key) => !UNCHANGED.includes(key) && !key.startsWith('footer.'));
// Longueur en caractères pleine chasse : un caractère ASCII compte pour un demi.
const width = (text) => [...text].reduce((sum, c) => sum + (c.codePointAt(0) < 128 ? 0.5 : 1), 0);

describe('textes zh, ja, ko', () => {
  test('écriture de chaque texte', () => {
    for (const key of translated) {
      assert.match(zh[key], HAN, `zh ${key}: ${zh[key]}`);
      assert.doesNotMatch(zh[key], KANA, `zh ${key}: ${zh[key]}`);
      assert.doesNotMatch(zh[key], HANGUL, `zh ${key}: ${zh[key]}`);
      assert.ok(HAN.test(ja[key]) || KANA.test(ja[key]), `ja ${key}: ${ja[key]}`);
      assert.doesNotMatch(ja[key], HANGUL, `ja ${key}: ${ja[key]}`);
      assert.match(ko[key], HANGUL, `ko ${key}: ${ko[key]}`);
      assert.doesNotMatch(ko[key], KANA, `ko ${key}: ${ko[key]}`);
    }
    assert.ok(Object.values(ja).some((text) => KANA.test(text)), 'ja sans kana');
  });
  test('textes inchangés et noms de langue', () => {
    for (const [code, loc] of Object.entries(CJK)) {
      for (const key of UNCHANGED) assert.equal(loc[key], fr[key], `${code} ${key}`);
    }
    assert.deepEqual([zh['lang.name'], ja['lang.name'], ko['lang.name']], ['简体中文', '日本語', '한국어']);
  });
  test('moins de 10 % de textes égaux à l’anglais', () => {
    for (const [code, loc] of Object.entries(CJK)) {
      const same = Object.keys(en).filter((key) => loc[key] === en[key]);
      assert.ok(same.length / Object.keys(en).length < 0.1, `${code}: ${same.join(', ')}`);
    }
  });
  test('limites de longueur (§4)', () => {
    const limits = [
      [/^touch\.(map|pause|fire)$/, 4], [/^touch\.(strafeMode|alwaysRun)$/, 6],
      [/^(version\..*Detail|quit\.message)$/, 40],
      [/^(title\.(newGame|scores|rules|changeVersion)|fps\.exit|quit\.(cancel|confirm))$/, 12],
    ];
    for (const [code, loc] of Object.entries(CJK)) {
      const all = code === 'ko' ? limits : [...limits, [/^victory\.skipHint$/, 10]];
      for (const [pattern, max] of all) {
        const keys = Object.keys(loc).filter((key) => pattern.test(key));
        assert.ok(keys.length > 0, String(pattern));
        for (const key of keys) assert.ok(width(loc[key]) <= max, `${code} ${key}: ${loc[key]} > ${max}`);
      }
    }
  });
  test('ko : aucune particule dépendant de la consonne finale après un paramètre', () => {
    for (const [key, text] of Object.entries(ko)) assert.doesNotMatch(text, /\}(은|는|이|가|을|를|으로|로)/, key);
  });
  test('zh, ja : ponctuation pleine chasse ; légendes entre [ ] ASCII', () => {
    for (const [code, loc] of Object.entries({ zh, ja })) {
      for (const [key, text] of Object.entries(loc)) {
        assert.doesNotMatch(text.replace('Dark Maze Escape', ''), /[,;:!?()]|[、。，：！？] | [、。，：！？（）]/, `${code} ${key}: ${text}`);
      }
    }
    for (const [code, loc] of Object.entries(CJK)) {
      for (const [key, text] of Object.entries(loc)) {
        if (key.startsWith('captions.') && !/\.(left|right|front|back)$/.test(key)) {
          assert.match(text, /^\[.+\]$/, `${code} ${key}`);
        }
        assert.doesNotMatch(text, /[０-９［］]/, `${code} ${key}`);
      }
    }
  });
  test('ko : ponctuation demi-chasse ; ja sans あなた', () => {
    for (const [key, text] of Object.entries(ko)) assert.doesNotMatch(text, /[、。，：；！？（）]/, key);
    for (const [key, text] of Object.entries(ja)) assert.doesNotMatch(text, /あなた/, key);
  });
  test('noms de touches (§6)', () => {
    for (const [code, loc] of Object.entries(CJK)) {
      for (const key of ['rules.controlsKeyboard', 'rules.shooterControlsKeyboard']) {
        for (const name of ['↑ ↓', '← →', 'Alt + ← →', 'Shift', 'Caps Lock', 'Tab', 'Esc']) {
          assert.ok(loc[key].includes(name), `${code} ${key} : ${name}`);
        }
      }
    }
    for (const key of ['rules.controlsKeyboard', 'rules.shooterControlsKeyboard']) {
      assert.ok(ja[key].includes('Shift + Caps Lock'), `ja ${key}`);
      assert.ok(ko[key].includes('왼쪽 Alt + ← →'), `ko ${key}`);
    }
  });
});

describe('boutons cités dans une phrase', () => {
  test('texte du bouton repris à l’identique (zh, ja, ko)', () => {
    const touch = ['touch.strafeMode', 'touch.alwaysRun', 'touch.map', 'touch.pause'];
    const cases = [
      ['rules.controlsTouch', touch],
      ['rules.shooterControlsTouch', [...touch, 'touch.fire']],
      ['rules.shooterFire', ['touch.fire']],
      ['rules.share', ['share.copy']],
      ['pause.message', ['pause.resume']],
      ['pause.messageAuto', ['pause.resume']],
    ];
    for (const [code, loc] of Object.entries(CJK)) {
      for (const [key, buttons] of cases) {
        for (const button of buttons) assert.ok(loc[key].includes(loc[button]), `${code} ${key} : ${loc[button]}`);
      }
    }
  });
});

// Plan §4 : polices système, coupure de ligne, rangée de drapeaux.
describe('styles.css pour zh, ja, ko', () => {
  const css = readFileSync(new URL('../../src/styles.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rule = (selector) => {
    const found = css.match(new RegExp(`(?:^|\\})\\s*${selector}\\s*\\{([^}]*)\\}`));
    assert.ok(found, `règle ${selector} absente`);
    return found[1];
  };
  test('une règle :lang() de police par langue, police CJK en premier', () => {
    assert.match(rule('body:lang\\(zh\\)'), /font-family:\s*"PingFang SC",[^;]*sans-serif;/);
    assert.match(rule('body:lang\\(ja\\)'), /font-family:\s*"Hiragino Sans",[^;]*"Yu Gothic UI"[^;]*sans-serif;/);
    assert.match(rule('body:lang\\(ko\\)'), /font-family:\s*"Apple SD Gothic Neo",[^;]*sans-serif;/);
    assert.doesNotMatch(css, /"Yu Gothic"/);
  });
  test('ni @font-face ni url(', () => {
    assert.doesNotMatch(css, /@font-face|url\(/);
  });
  test('coupure de ligne : keep-all en ko, strict en ja, lignes équilibrées en zh et ja', () => {
    assert.match(rule('body:lang\\(ko\\)'), /word-break:\s*keep-all;/);
    assert.match(rule('body:lang\\(ko\\)'), /overflow-wrap:\s*break-word;/);
    assert.match(rule('body:lang\\(ja\\)'), /line-break:\s*strict;/);
    assert.match(css, /:lang\(zh\) :is\(\.subtitle, \.end-message, \.help\),\s*:lang\(ja\) :is\(\.subtitle, \.end-message, \.help\)\s*\{\s*text-wrap:\s*balance;/);
  });
  test('drapeaux : retour à la ligne, espace réduit sous 400 px', () => {
    assert.match(rule('#lang-flags'), /flex-wrap:\s*wrap;/);
    assert.match(css, /@media \(max-width: 400px\)\s*\{\s*#lang-flags\s*\{[^}]*gap:\s*4px;/);
  });
});
