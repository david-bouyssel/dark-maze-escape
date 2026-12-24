// Tests de sécurité statiques (testeur-securite) : analyse du code source réellement
// livré dans src/ et scripts/, et de package.json. Aucun accès réseau, aucun DOM.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withoutRepoLink } from './repo-link.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const srcDir = path.join(repoRoot, 'src');
const appScripts = ['scripts/static-server.mjs', 'scripts/serve.mjs'].map((p) =>
  path.join(repoRoot, p),
);

/** Parcours récursif compatible Node 20 (sans readdir recursive). */
function listFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full));
    else out.push(full);
  }
  return out;
}

/** Retire commentaires bloc et ligne (approximation suffisante pour ce code). */
function stripComments(code) {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:\\'"`])\/\/.*$/gm, '$1')
    .replace(/<!--[\s\S]*?-->/g, '');
}

const srcFiles = listFiles(srcDir);
const srcJsFiles = srcFiles.filter((f) => f.endsWith('.js'));
const rel = (f) => path.relative(repoRoot, f).split(path.sep).join('/');
const read = (f) => readFileSync(f, 'utf8');
/** Seul fichier de src/ autorisé à lire/écrire un cookie (T6, score-top5.md). */
const SCORE_STORE = 'src/storage/score-store.js';

/**
 * Vérifie qu'aucun motif interdit n'apparaît (hors commentaires) dans les fichiers.
 * @param {string[]} files
 * @param {Array<[RegExp, string]>} patterns
 */
function assertNoPattern(files, patterns) {
  const hits = [];
  for (const file of files) {
    const code = withoutRepoLink(stripComments(read(file)));
    for (const [pattern, label] of patterns) {
      const lines = code.split('\n');
      lines.forEach((line, i) => {
        if (pattern.test(line)) hits.push(`${rel(file)}:${i + 1} [${label}] ${line.trim()}`);
      });
    }
  }
  assert.deepEqual(hits, [], `Motifs interdits trouvés :\n${hits.join('\n')}`);
}

describe('sécurité statique : arborescence servie src/', () => {
  test('src/ ne contient que des extensions de la liste blanche, ni fichier caché ni test', () => {
    const allowed = new Set(['.html', '.js', '.css']);
    const bad = srcFiles.filter((f) => {
      const name = path.basename(f);
      return (
        !allowed.has(path.extname(f).toLowerCase()) ||
        name.startsWith('.') ||
        /\.test\.js$/.test(name)
      );
    });
    assert.deepEqual(bad.map(rel), []);
  });

  test('aucun sink HTML / exécution dynamique (innerHTML, eval, Function, document.write...)', () => {
    assertNoPattern(srcJsFiles, [
      [/\binnerHTML\b/, 'innerHTML'],
      [/\bouterHTML\b/, 'outerHTML'],
      [/\binsertAdjacentHTML\b/, 'insertAdjacentHTML'],
      [/\bcreateContextualFragment\b/, 'createContextualFragment'],
      [/\bDOMParser\b/, 'DOMParser'],
      [/\beval\s*\(/, 'eval'],
      [/\bnew\s+Function\b/, 'new Function'],
      [/(^|[^.\w])Function\s*\(/, 'Function()'],
      [/\bdocument\s*\.\s*write(ln)?\b/, 'document.write'],
      [/\b(setTimeout|setInterval)\s*\(\s*['"`]/, 'timer avec chaîne'],
      [/\bsrcdoc\b/, 'srcdoc'],
      [/javascript:/i, 'URL javascript:'],
      [/\.\s*setAttribute\s*\(\s*['"]on\w+/i, 'gestionnaire on* via setAttribute'],
    ]);
  });

  test('aucun accès réseau sortant dans src/ (fetch, XHR, WebSocket, import dynamique, URL absolue)', () => {
    assertNoPattern(srcFiles, [
      [/\bfetch\s*\(/, 'fetch'],
      [/\bXMLHttpRequest\b/, 'XMLHttpRequest'],
      [/\bWebSocket\b/, 'WebSocket'],
      [/\bEventSource\b/, 'EventSource'],
      [/\bsendBeacon\b/, 'sendBeacon'],
      [/\bRTCPeerConnection\b/, 'WebRTC'],
      [/\bnew\s+Worker\b|\bSharedWorker\b|\bserviceWorker\b/, 'worker'],
      [/(^|[^\w.])import\s*\(/, 'import dynamique'],
      [/\b(https?|wss?|ftp):\/\//i, 'URL absolue'],
      [/(src|href)\s*=\s*["']\s*\/\//i, 'URL protocole-relative'],
      [/@import\s+url\s*\(\s*["']?\s*(https?:)?\/\//i, '@import externe'],
    ]);
  });

  test('aucun stockage navigateur (localStorage, sessionStorage, indexedDB, cookie, Cache API)', () => {
    assertNoPattern(srcJsFiles, [
      [/\blocalStorage\b/, 'localStorage'],
      [/\bsessionStorage\b/, 'sessionStorage'],
      [/\bindexedDB\b/, 'indexedDB'],
      [/\bcaches\s*\./, 'Cache API'],
      [/\bopenDatabase\b/, 'WebSQL'],
      [/\bcookieStore\b/, 'Cookie Store API'],
    ]);
    // Seule exception : le cookie des scores, lu et écrit uniquement par score-store.js.
    assertNoPattern(
      srcJsFiles.filter((f) => rel(f) !== SCORE_STORE),
      [[/\bdocument\s*\.\s*cookie\b/, 'document.cookie']],
    );
  });

  test('aucun log console dans src/ (pas de fuite de données dans les logs)', () => {
    assertNoPattern(srcJsFiles, [[/\bconsole\s*\./, 'console']]);
  });

  test('imports de src/ uniquement relatifs avec extension .js', () => {
    const bad = [];
    for (const file of srcJsFiles) {
      const code = stripComments(read(file));
      for (const m of code.matchAll(/\b(?:import|export)\b[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]/g)) {
        if (!/^\.{1,2}\/[\w./-]+\.js$/.test(m[1])) bad.push(`${rel(file)} -> ${m[1]}`);
      }
      for (const m of code.matchAll(/^\s*import\s*['"]([^'"]+)['"]/gm)) {
        if (!/^\.{1,2}\/[\w./-]+\.js$/.test(m[1])) bad.push(`${rel(file)} -> ${m[1]}`);
      }
    }
    assert.deepEqual(bad, []);
  });

  test('valeurs affichées via textContent (main.js et i18n.js)', () => {
    const main = stripComments(read(path.join(srcDir, 'main.js')));
    assert.match(main, /errorElement\.textContent\s*=/);
    assert.match(main, /infoElement\.textContent\s*=/);
    const i18n = stripComments(read(path.join(srcDir, 'i18n', 'i18n.js')));
    assert.match(i18n, /\.textContent\s*=\s*t\(/);
    // innerText / outerText non utilisés non plus : textContent est la seule voie.
    assertNoPattern(srcJsFiles, [[/\b(innerText|outerText)\s*=/, 'innerText/outerText']]);
  });

  test('graine aléatoire via crypto.getRandomValues, jamais Math.random dans src/', () => {
    assertNoPattern(srcJsFiles, [[/\bMath\s*\.\s*random\b/, 'Math.random']]);
  });

  test('index.html : aucun script inline, aucun gestionnaire on*, ressources locales relatives', () => {
    const html = withoutRepoLink(stripComments(read(path.join(srcDir, 'index.html'))));
    const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
    assert.ok(scripts.length >= 1, 'au moins un script attendu');
    for (const [, attrs, body] of scripts) {
      assert.equal(body.trim(), '', 'script inline interdit');
      assert.match(attrs, /\bsrc\s*=\s*["']\.\/[\w./-]+\.js["']/, `src relatif attendu : ${attrs}`);
      assert.match(attrs, /\btype\s*=\s*["']module["']/);
    }
    assert.doesNotMatch(html, /\son\w+\s*=/i, 'attribut on* interdit');
    for (const m of html.matchAll(/(?<![\w-])(?:src|href|action)\s*=\s*["']([^"']*)["']/gi)) {
      assert.match(m[1], /^\.\/[\w./-]+$/, `ressource non locale : ${m[1]}`);
    }
    assert.doesNotMatch(html, /<(iframe|object|embed|base)\b/i);
  });
});

describe('sécurité statique : secrets en dur', () => {
  const files = [...srcFiles, ...appScripts, path.join(repoRoot, 'package.json')];
  const secretPatterns = [
    [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'clé privée PEM'],
    [/\bAKIA[0-9A-Z]{16}\b/, 'clé AWS'],
    [/\bgh[pousr]_[A-Za-z0-9]{36,}\b/, 'token GitHub'],
    [/\bgithub_pat_[A-Za-z0-9_]{20,}\b/, 'token GitHub fin'],
    [/\bsk-[A-Za-z0-9_-]{20,}\b/, 'clé API type sk-'],
    [/\bxox[abpr]-[A-Za-z0-9-]{10,}\b/, 'token Slack'],
    [/\bAIza[0-9A-Za-z_-]{35}\b/, 'clé Google'],
    [/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, 'JWT'],
    [
      /\b(api[_-]?key|secret|token|passw(or)?d|pwd|private[_-]?key|auth|credential)s?\b\s*[:=]\s*['"`][^'"`\s]{6,}['"`]/i,
      'affectation de secret',
    ],
    [/\b[a-z][a-z0-9+.-]*:\/\/[^/\s:@'"]+:[^/\s@'"]+@/i, 'identifiants dans une URL'],
  ];

  test('aucun motif de secret dans src/, scripts/ applicatifs et package.json', () => {
    const hits = [];
    for (const file of files) {
      read(file)
        .split('\n')
        .forEach((line, i) => {
          for (const [pattern, label] of secretPatterns) {
            if (pattern.test(line)) hits.push(`${rel(file)}:${i + 1} [${label}]`);
          }
        });
    }
    assert.deepEqual(hits, []);
  });

  test('aucun fichier de secrets/config machine dans src/', () => {
    const bad = srcFiles.filter((f) =>
      /(^|[\\/])(\.env.*|.*\.(pem|key|p12|pfx|crt)|id_rsa.*|\.npmrc)$/i.test(f),
    );
    assert.deepEqual(bad.map(rel), []);
  });
});

describe('sécurité statique : dépendances et chaîne d\'outillage', () => {
  const pkg = JSON.parse(read(path.join(repoRoot, 'package.json')));

  test('package.json : zéro dépendance npm', () => {
    for (const key of [
      'dependencies',
      'devDependencies',
      'optionalDependencies',
      'peerDependencies',
      'bundleDependencies',
      'bundledDependencies',
    ]) {
      const value = pkg[key];
      const count = value == null ? 0 : Array.isArray(value) ? value.length : Object.keys(value).length;
      assert.equal(count, 0, `${key} doit être vide`);
    }
  });

  test('package.json : privé, aucun script de cycle de vie npm (install/prepare...)', () => {
    assert.equal(pkg.private, true);
    const lifecycle = Object.keys(pkg.scripts ?? {}).filter((s) =>
      /^(pre|post)?(install|uninstall|prepare|prepublish|prepublishOnly|prepack|postpack|publish)$/.test(s),
    );
    assert.deepEqual(lifecycle, []);
    assert.equal(pkg.scripts?.start, 'node scripts/serve.mjs');
  });

  test('aucun node_modules ni lockfile avec paquets', () => {
    assert.equal(existsSync(path.join(repoRoot, 'node_modules')), false, 'node_modules présent');
    const lock = path.join(repoRoot, 'package-lock.json');
    if (existsSync(lock)) {
      const packages = Object.keys(JSON.parse(read(lock)).packages ?? {}).filter((k) => k !== '');
      assert.deepEqual(packages, [], 'package-lock.json référence des paquets');
    }
  });

  test('scripts serveur : imports limités aux modules natifs node: et locaux', () => {
    const bad = [];
    for (const file of appScripts) {
      const code = stripComments(read(file));
      for (const m of code.matchAll(/\bfrom\s*['"]([^'"]+)['"]/g)) {
        if (!/^(node:|\.\/)/.test(m[1])) bad.push(`${rel(file)} -> ${m[1]}`);
      }
      assert.doesNotMatch(code, /\brequire\s*\(/, `${rel(file)} : require interdit`);
      assert.doesNotMatch(code, /\bchild_process\b|\beval\s*\(|new\s+Function\b/);
    }
    assert.deepEqual(bad, []);
  });

  test('serve.mjs : hôte 127.0.0.1 en dur, racine servie = src/ (jamais la racine du dépôt)', () => {
    const code = stripComments(read(appScripts[1]));
    assert.match(code, /const HOST\s*=\s*'127\.0\.0\.1'/);
    assert.match(code, /\.listen\(\s*port\s*,\s*HOST\b/);
    assert.match(code, /path\.resolve\(\s*scriptDir\s*,\s*'\.\.'\s*,\s*'src'\s*\)/);
    assert.doesNotMatch(code, /0\.0\.0\.0|'::'|process\.env\.HOST/);
  });

  test('static-server.mjs : en-têtes nosniff posés, aucune réponse de détail d\'erreur', () => {
    const code = stripComments(read(appScripts[0]));
    assert.match(code, /'X-Content-Type-Options',\s*'nosniff'/);
    assert.doesNotMatch(code, /error\.(stack|message)|String\(error\)/, 'détail d\'erreur renvoyé');
    assert.doesNotMatch(code, /readdir|opendir/, 'listing de répertoire possible');
    assert.doesNotMatch(code, /\bconsole\s*\./, 'log dans la bibliothèque serveur');
  });
});

describe('sécurité : cookie des meilleurs scores (T6)', () => {
  const store = stripComments(read(path.join(repoRoot, SCORE_STORE)));
  const scoreSrc = stripComments(read(path.join(srcDir, 'game', 'score.js')));
  const main = stripComments(read(path.join(srcDir, 'main.js')));

  /** Environnement factice : cookie en lecture (texte ou getter qui lève), écritures journalisées. */
  function fakeEnv({ cookie = '', pathname = '/dark-maze-escape/index.html', protocol = 'https:', throwOnRead = false,
    throwOnWrite = false } = {}) {
    const writes = [];
    const document = {
      get cookie() {
        if (throwOnRead) throw new Error('SecurityError');
        return cookie;
      },
      set cookie(value) {
        if (throwOnWrite) throw new Error('SecurityError');
        writes.push(value);
      },
    };
    return { env: { document, location: { pathname, protocol } }, writes };
  }

  /** Gel profond : aucune valeur relue ne peut être modifiée après validation. */
  function assertBookFrozen(value) {
    assert.ok(Object.isFrozen(value), 'valeur relue non gelée');
    for (const child of Object.values(value)) if (typeof child === 'object') assertBookFrozen(child);
  }

  test('score-store.js : aucun accès global, ni réseau, ni log, ni écriture de location', () => {
    assert.doesNotMatch(store, /\b(window|globalThis|self|navigator|history)\b/);
    assert.doesNotMatch(store, /(^|[^.\w])(document|location)\b/m, 'document/location doivent venir de env');
    assert.doesNotMatch(store, /\blocation\s*\.\s*\w+\s*=(?!=)|location\s*=(?!=)/, 'écriture de location');
    assert.doesNotMatch(store, /\b(fetch|XMLHttpRequest|WebSocket|sendBeacon|console|eval|innerHTML)\b/);
    assert.doesNotMatch(store, /\b(JSON\.parse|decodeURIComponent|unescape|atob)\b/, 'décodage permissif');
  });

  test('score.js pur et main.js sans le mot cookie (persistance confinée à score-store.js)', () => {
    assert.doesNotMatch(scoreSrc, /\b(document|location|window|cookie\s*=|fetch|console)\b/);
    assert.doesNotMatch(main, /cookie/i);
    assert.match(main, /createScoreStore\(\{/);
  });

  test('main.js : tableaux et bloc de score affichés via textContent, jamais de HTML', () => {
    const body = main.slice(main.indexOf('function renderScoreTables'), main.indexOf('function clearRoundStatus'));
    assert.ok(body.length > 0, 'renderScoreTables introuvable');
    assert.match(body, /replaceChildren\(/);
    assert.doesNotMatch(body, /innerHTML|outerHTML|insertAdjacent|innerText|\.append\(\s*['"`]/);
    assert.match(main, /function createCell[\s\S]{0,120}\.textContent\s*=\s*text/);
    // Fonctions d'affichage des valeurs relues du cookie, monstres compris.
    for (const name of ['createEntryCells', 'renderEndScoreMonsters', 'renderEndTop', 'renderEndScoreTexts']) {
      const start = main.indexOf(`function ${name}(`);
      assert.notEqual(start, -1, `${name} introuvable`);
      const code = main.slice(start, main.indexOf('\nfunction ', start + 1));
      assert.doesNotMatch(code, /innerHTML|outerHTML|insertAdjacent|innerText|createContextualFragment/, name);
    }
  });

  test('cookie hostile, falsifié ou énorme : load() rend deux classements vides gelés, sans lever', async () => {
    const { createScoreStore, SCORE_COOKIE } = await import('../../src/storage/score-store.js');
    const name = SCORE_COOKIE.name;
    const { emptyScoreBook } = await import('../../src/game/score.js');
    const valid = 'v2~e:500_10_10~n:~x:';
    const validV3 = 'v3~e:500_10_10~n:~x:~E:~N:700_16_16_3~X:';
    const hunt = (entries) => `${name}=v3~e:500_10_10~n:~x:~E:~N:${entries}~X:`;
    const hostile = [
      `${name}=<img src=x onerror=alert(1)>`,
      `${name}=v2~e:<script>alert(1)</script>_10_10~n:~x:`,
      `${name}=v2~e:500_10_10~n:~x:&lt;b&gt;`,
      `${name}=${encodeURIComponent(valid)}`,
      `${name}={"__proto__":{"polluted":1},"easy":[]}`,
      `${name}=v2~e:9999999_10_10~n:~x:`,
      `${name}=v2~e:0_10_10~n:~x:`,
      `${name}=v2~e:500_1_10~n:~x:`,
      `${name}=v2~e:500_99_10~n:~x:`,
      `${name}=v2~e:-5_10_10~n:~x:`,
      `${name}=v2~e:1e5_10_10~n:~x:`,
      `${name}=v2~e:100_10_10.500_10_10~n:~x:`,
      `${name}=v2~e:6_10_10.5_10_10.4_10_10.3_10_10.2_10_10.1_10_10~n:~x:`,
      `${name}=v1~e:~n:~x:`,
      `${name}=v2~n:~e:~x:`,
      `${name}= ${valid}`,
      `${name}=${valid}; ${name}=v2~e:999999_10_10~n:~x:`,
      `${name}=${valid}x`,
      `${name}=${valid}\u0000`,
      `${name}=v2~e:${'1_10_10.'.repeat(80)}1_10_10~n:~x:`,
      `${name}=${'9'.repeat(200000)}`,
      `${name}=v2~e:${'1'.repeat(100000)}_10_10~n:~x:`,
      // Format v3 : section de la Chasse falsifiée, la Fuite valide ne doit pas passer seule.
      hunt('<img src=x onerror=alert(1)>_10_10_1'),
      hunt('700_16_16_<b>'),
      hunt('700_16_16'),
      hunt('700_16_16_0'),
      hunt('700_16_16_6'),
      hunt('700_16_16_9'),
      hunt('700_16_16_10'),
      hunt('700_16_16_-1'),
      hunt('700_16_16_3_3'),
      hunt('0_16_16_3'),
      hunt('0700_16_16_3'),
      hunt('1000000_16_16_3'),
      hunt('700_1_16_3'),
      hunt('700_16_99_3'),
      hunt('700_16_16_\u0663'),
      hunt('100_16_16_1.700_16_16_1'),
      hunt(Array(6).fill('5_10_10_1').join('.')),
      hunt('700_16_16_3.'),
      hunt(`${'1_10_10_1.'.repeat(80)}1_10_10_1`),
      hunt('1'.repeat(100000)),
      `${name}=v3~e:500_10_10_3~n:~x:~E:~N:~X:`,
      `${name}=v3~e:500_10_10~n:~x:`,
      `${name}=v3~e:500_10_10~n:~x:~E:~N:`,
      `${name}=v3~E:~N:~X:~e:~n:~x:`,
      `${name}=v2~e:500_10_10~n:~x:~E:~N:700_16_16_3~X:`,
      `${name}=v4~e:500_10_10~n:~x:~E:~N:~X:`,
      `${name}=${encodeURIComponent(validV3).replaceAll('~', '%7E')}`,
      `${name}=${validV3}\n~`,
      `${name}=${validV3}\u0000`,
      `${name}=${validV3}~__proto__:`,
      `${name}=${validV3}; ${name}=${validV3}`,
      `${name}=${valid}; ${name}=${validV3}`,
      `${name}=`,
      `${name}`,
      '',
      null,
      undefined,
      42,
      { toString() { throw new Error('boom'); } },
    ];
    for (const [index, cookie] of hostile.entries()) {
      const label = `#${index} ${typeof cookie === 'string' ? cookie.slice(0, 60) : typeof cookie}`;
      const { env, writes } = fakeEnv({ cookie });
      const start = process.hrtime.bigint();
      const book = createScoreStore(env).load();
      const ms = Number(process.hrtime.bigint() - start) / 1e6;
      assert.ok(ms < 200, `analyse trop lente (${ms} ms) : ${label}`);
      assert.deepEqual(book, emptyScoreBook(), `accepté : ${label}`);
      assert.deepEqual(writes, [], `écriture pendant la lecture : ${label}`);
      assertBookFrozen(book);
    }
    assert.equal({}.polluted, undefined, 'prototype pollué');
    // Lecture qui lève (cookies bloqués) : tableau vide, pas d'exception.
    assert.deepEqual(createScoreStore(fakeEnv({ throwOnRead: true }).env).load(), emptyScoreBook());
    // Cookie d'un autre nom qui contient le nom recherché : ignoré.
    const other = createScoreStore(fakeEnv({ cookie: `x${name}=${validV3}; ${name}x=${validV3}` }).env).load();
    assert.deepEqual(other, emptyScoreBook());
    // Témoin : la valeur valide est bien relue, au milieu d'autres cookies.
    const ok = createScoreStore(fakeEnv({ cookie: `a=1; ${name}=${valid}; b=<x>` }).env).load();
    assert.deepEqual(ok.escape.easy, [{ score: 500, width: 10, height: 10 }]);
    assert.deepEqual(ok.shooter, emptyScoreBook().shooter, 'v2 : Chasse vide');
    assertBookFrozen(ok);
    const okV3 = createScoreStore(fakeEnv({ cookie: `a=1; ${name}=${validV3}; b=<x>` }).env).load();
    assert.deepEqual(okV3.escape.easy, [{ score: 500, width: 10, height: 10 }]);
    assert.deepEqual(okV3.shooter.normal, [{ score: 700, width: 16, height: 16, monsters: 3 }]);
    assertBookFrozen(okV3);
  });

  test('parseScoreBook : tout texte v3 accepté est canonique (mutations d\'un caractère), taille bornée', async () => {
    const { parseScoreBook, serializeScoreBook } = await import('../../src/game/score.js');
    const list = (entry) => Array(5).fill(entry).join('.');
    const full = `v3~e:${list('999999_64_64')}~n:${list('999999_64_64')}~x:${list('999999_64_64')}`
      + `~E:${list('999999_64_64_5')}~N:${list('999999_64_64_5')}~X:${list('999999_64_64_5')}`;
    assert.equal(serializeScoreBook(parseScoreBook(full)), full, 'livre plein relu');
    assert.ok(full.length <= 512);
    const seed = 'v3~e:500_10_10~n:~x:~E:~N:700_16_16_3.90_9_9_1~X:';
    let accepted = 0;
    for (let i = 0; i <= seed.length; i += 1) {
      for (const char of ['', '0', '1', '9', '_', '.', '~', ':', '-', '+', 'e', 'E', ' ', '\n', '<', '%', ';']) {
        for (const text of [seed.slice(0, i) + char + seed.slice(i + 1), seed.slice(0, i) + char + seed.slice(i)]) {
          const book = parseScoreBook(text);
          if (book === null) continue;
          accepted += 1;
          assert.equal(serializeScoreBook(book), text, `texte non canonique accepté : ${JSON.stringify(text)}`);
        }
      }
    }
    assert.ok(accepted > 0, 'témoin : des mutations restent valides');
    for (const text of [`${full}\n`, full.padEnd(512, '9'), full.padEnd(513, '9'), [full], new String(full), { toString: () => full }]) {
      assert.equal(parseScoreBook(text), null);
    }
  });

  test('save() : attributs Path/Max-Age/SameSite=Strict/Secure, valeur sans donnée personnelle', async () => {
    const { createScoreStore, SCORE_COOKIE } = await import('../../src/storage/score-store.js');
    const { emptyScoreTable, insertScore } = await import('../../src/game/score.js');
    // Champs en trop (nom, date) : jamais écrits.
    const extra = { name: 'Alice', date: '2026-01-01' };
    const book = {
      escape: insertScore(emptyScoreTable(), 'normal', { score: 1234, width: 21, height: 15, ...extra }).table,
      shooter: { ...emptyScoreTable(), easy: [{ score: 987, width: 16, height: 16, monsters: 3, ...extra }] },
    };

    const https = fakeEnv({ pathname: '/dark-maze-escape/index.html', protocol: 'https:' });
    assert.equal(createScoreStore(https.env).save(book), true);
    assert.equal(https.writes.length, 1);
    const [pair, ...attrs] = https.writes[0].split('; ');
    assert.equal(pair, `${SCORE_COOKIE.name}=v3~e:~n:1234_21_15~x:~E:987_16_16_3~N:~X:`);
    assert.match(pair.split('=')[1], /^[v0-9_.~:enxENX]+$/, 'caractère hors format v3');
    assert.deepEqual(attrs, ['Path=/dark-maze-escape/', 'Max-Age=31536000', 'SameSite=Strict', 'Secure']);
    assert.doesNotMatch(https.writes[0], /Domain=|Expires=|HttpOnly|SameSite=None|SameSite=Lax/i);

    // http (local) : pas de Secure (sinon le navigateur refuse l'écriture), le reste identique.
    const http = fakeEnv({ pathname: '/', protocol: 'http:' });
    createScoreStore(http.env).save(book);
    assert.deepEqual(http.writes[0].split('; ').slice(1), ['Path=/', 'Max-Age=31536000', 'SameSite=Strict']);

    // Chemin hostile : jamais injecté dans les attributs.
    for (const pathname of ['/a;Domain=evil.example/x', '/a b/', '/%3B/', '//evil/', 'evil/', '/a\r\nSet-Cookie:x/']) {
      const env = fakeEnv({ pathname, protocol: 'https:' });
      createScoreStore(env.env).save(book);
      const attrsHostile = env.writes[0].split('; ').slice(1);
      assert.equal(attrsHostile.length, 4, `attributs injectés via ${JSON.stringify(pathname)}`);
      assert.match(attrsHostile[0], /^Path=\/[A-Za-z0-9._~/-]*$/);
      // Path reste un chemin de la même origine (pas de Domain possible) : aucune injection d'attribut.
      assert.doesNotMatch(env.writes[0], /Domain|[\r\n]|Set-Cookie/);
    }
  });

  test('save() : classements falsifiés refusés (false, aucune écriture), écriture bloquée sans exception', async () => {
    const { createScoreStore } = await import('../../src/storage/score-store.js');
    const { emptyScoreBook, emptyScoreTable } = await import('../../src/game/score.js');
    const empty = emptyScoreTable();
    const forgedTables = [
      null,
      { easy: [{ score: '1; Domain=evil', width: 10, height: 10 }], normal: [], nightmare: [] },
      { easy: [{ score: 5, width: 10, height: '10; Path=/' }], normal: [], nightmare: [] },
      { easy: [{ score: 1e9, width: 10, height: 10 }], normal: [], nightmare: [] },
      { easy: [], normal: [] },
      { easy: Array(6).fill({ score: 1, width: 10, height: 10 }), normal: [], nightmare: [] },
    ];
    const huntEntry = (fields) => ({ easy: [{ score: 5, width: 10, height: 10, monsters: 1, ...fields }], normal: [], nightmare: [] });
    assert.equal(createScoreStore(fakeEnv().env).save({ escape: empty, shooter: huntEntry({}) }), true, 'témoin');
    const forged = [
      null,
      undefined,
      'v3~e:~n:~x:~E:~N:~X:',
      empty,
      { escape: empty },
      { shooter: empty },
      Object.create(emptyScoreBook()),
      ...forgedTables.flatMap((table) => [{ escape: table, shooter: empty }, { escape: empty, shooter: table }]),
      ...['1; Domain=evil', '1', 0, 6, 1.5, NaN, null, undefined, [1]]
        .map((monsters) => ({ escape: empty, shooter: huntEntry({ monsters }) })),
      { escape: empty, shooter: huntEntry({ score: '5; Path=/' }) },
    ];
    for (const book of forged) {
      const { env, writes } = fakeEnv();
      assert.equal(createScoreStore(env).save(book), false);
      assert.deepEqual(writes, []);
    }
    const blocked = fakeEnv({ throwOnWrite: true });
    assert.equal(createScoreStore(blocked.env).save(emptyScoreBook()), false);
    const noLocation = { document: fakeEnv().env.document, location: null };
    assert.equal(createScoreStore(noLocation).save(emptyScoreBook()), false);
  });
});
