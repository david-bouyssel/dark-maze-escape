import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { versionModule } from '../../scripts/write-version.mjs';
import { APP_VERSION } from '../../src/version.js';
import { fr } from '../../src/i18n/fr.js';
import { t } from '../../src/i18n/i18n.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');

test('versionModule accepte X.Y.Z avec ou sans v, sans afficher le v', () => {
  const plain = versionModule('0.0.1');
  assert.equal(typeof plain, 'string');
  assert.match(plain, /export const APP_VERSION = '0\.0\.1';/);
  const withV = versionModule('v1.2.3');
  assert.match(withV, /export const APP_VERSION = '1\.2\.3';/);
  assert.doesNotMatch(withV, /'v1\.2\.3'/);
});

test('versionModule refuse les tags invalides (null)', () => {
  const invalid = [
    '',
    '1.2',
    '1.2.3-rc1',
    '1.2.3\n',
    '1.2.3\nexport const X = 1;',
    "'; alert(1);//",
    '12345.0.0',
    '1.2.3.4',
    ' 1.2.3',
  ];
  for (const tag of invalid) {
    assert.equal(versionModule(tag), null, `tag refusé : ${JSON.stringify(tag)}`);
  }
});

test('versionModule refuse les valeurs non chaîne', () => {
  for (const value of [undefined, null, 1, 1.2, {}, ['1.2.3']]) {
    assert.equal(versionModule(value), null);
  }
});

test('src/version.js du dépôt exporte la valeur dev', () => {
  assert.equal(APP_VERSION, 'dev');
  assert.match(read('src/version.js'), /export const APP_VERSION = 'dev';/);
});

test('clé footer.credits avec paramètre {version}', () => {
  assert.equal(typeof fr['footer.credits'], 'string');
  assert.match(fr['footer.credits'], /\{version\}/);
  assert.equal(t('footer.credits', { version: APP_VERSION }), 'Par DavidB · Version dev');
  assert.equal(t('footer.credits', { version: '0.0.1' }), 'Par DavidB · Version 0.0.1');
});

test('index.html contient le pied de page, dernier enfant de main.app', () => {
  const html = read('src/index.html');
  assert.match(html, /<footer id="app-footer" class="app-footer"><p id="app-footer-text"><\/p><p id="lang-flags"[^>]*><\/p><p><a [^>]*data-i18n="footer\.repo"><\/a><\/p><\/footer>/);
  assert.match(html, /<main class="app">/);
  assert.match(html, /<footer id="app-footer" class="app-footer">[^]*<\/footer>\s*<\/main>/);
});

test('main.js importe APP_VERSION et écrit le pied de page', () => {
  const main = read('src/main.js');
  assert.match(main, /import \{ APP_VERSION \} from '\.\/version\.js';/);
  assert.match(main, /getElementById\('app-footer-text'\)/);
  assert.match(main, /t\('footer\.credits', \{ version: APP_VERSION \}\)/);
});

test('styles : pied de page dans le flux, bas de l\'écran via margin-top auto', () => {
  const css = read('src/styles.css');
  const block = /\.app-footer\s*\{([^}]*)\}/.exec(css);
  assert.ok(block, '.app-footer absent de styles.css');
  assert.match(block[1], /margin-top:\s*auto/);
  assert.match(block[1], /font-size:\s*0\.75rem/);
  assert.match(block[1], /color:\s*var\(--color-muted\)/);
  assert.doesNotMatch(block[1], /position\s*:\s*(fixed|absolute)/);
  const appBlock = /\.app\s*\{([^}]*)\}/.exec(css);
  assert.match(appBlock[1], /min-height:\s*100vh/);
  assert.match(appBlock[1], /min-height:\s*100dvh/);
});

test('workflow pages : fetch-depth 0, script de version après npm test et avant l\'upload', () => {
  const wf = read('.github/workflows/pages.yml');
  const checkout = /actions\/checkout@v\d+\s*\n\s*with:\s*\n\s*fetch-depth:\s*0/.test(wf);
  assert.ok(checkout, 'fetch-depth: 0 absent du checkout');
  const testStep = wf.indexOf('npm test');
  const versionStep = wf.indexOf('node scripts/write-version.mjs');
  const uploadStep = wf.indexOf('actions/upload-pages-artifact');
  assert.ok(testStep > 0 && versionStep > 0 && uploadStep > 0, 'étape manquante');
  assert.ok(testStep < versionStep && versionStep < uploadStep, 'ordre des étapes incorrect');
});

test('lien vers le dépôt : sous la version, nouvel onglet sans accès à la page', () => {
  const html = readFileSync(new URL('../../src/index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('<a href="https://github.com/david-bouyssel/dark-maze-escape" target="_blank" rel="noopener noreferrer" data-i18n="footer.repo"></a>'));
  assert.equal(t('footer.repo'), 'Code source sur GitHub');
});
