// Plan docs/design/refonte-interface.md (T5), §4 et §6 « Fonctionnels » : vrai src/main.js sous
// un DOM factice construit d'après src/index.html (identifiants et attribut hidden réels).
// Parcours écran titre -> choix du labyrinthe -> jeu -> choix -> titre, et arrivée par lien.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { fr } from '../../src/i18n/fr.js';
import { en } from '../../src/i18n/en.js';
import { zh } from '../../src/i18n/zh.js';
import { ja } from '../../src/i18n/ja.js';
import { ko } from '../../src/i18n/ko.js';
import { setLocale, localeTag } from '../../src/i18n/i18n.js';

const html = readFileSync(fileURLToPath(new URL('../../src/index.html', import.meta.url)), 'utf8');
const TAGS = [...html.matchAll(/<[^>]*\sid="([^"]+)"[^>]*>/g)]
  .map((m) => ({ id: m[1], hidden: /\shidden[\s>]/.test(m[0]) }));
const ELEMENT_IDS = TAGS.map((tag) => tag.id);
const HIDDEN_AT_LOAD = new Set(TAGS.filter((tag) => tag.hidden).map((tag) => tag.id));

const GLOBALS = ['window', 'document', 'requestAnimationFrame', 'cancelAnimationFrame', 'Element',
  'location', 'navigator', 'crypto'];
const saved = {};
let instance = 0;

/** Contexte 2D factice ; `log` (facultatif) compte les appels de méthode. */
function fake2d(log) {
  const gradient = { addColorStop() {} };
  return new Proxy({}, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') return () => gradient;
      if (prop === 'getImageData' || prop === 'createImageData') {
        return (...a) => ({ width: a[2] ?? a[0], height: a[3] ?? a[1], data: new Uint8ClampedArray(4) });
      }
      return () => { if (log) log.count += 1; };
    },
    set(target, prop, value) {
      target[prop] = value;
      return true;
    },
  });
}

function makeHost() {
  const listeners = new Map();
  return {
    listeners,
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = listeners.get(type) ?? [];
      const i = list.indexOf(fn);
      if (i >= 0) list.splice(i, 1);
    },
    dispatch(type, ev = {}) { for (const fn of [...(listeners.get(type) ?? [])]) fn(ev); },
  };
}

function makeClassList() {
  const set = new Set();
  return {
    add: (c) => set.add(c), remove: (c) => set.delete(c), has: (c) => set.has(c),
    contains: (c) => set.has(c), toggle: (c, on) => (on ?? !set.has(c) ? set.add(c) : set.delete(c)),
  };
}

/** Charge une instance neuve de main.js avec la requête donnée. */
async function loadMain(search = '', languages = undefined) {
  const fakeDocument = {
    ...makeHost(), title: '', hidden: false, activeElement: null, pointerLockElement: null,
    querySelectorAll: () => [],
    body: { classList: makeClassList() },
    documentElement: { lang: 'fr' },
    exitPointerLock() {},
  };
  const titleDraws = { count: 0 };
  function makeElement(id) {
    const attrs = new Map();
    const node = {
      ...makeHost(), id, hidden: HIDDEN_AT_LOAD.has(id), value: '', textContent: '', style: {},
      dataset: {},
      replaceChildren(...nodes) { this.children = nodes; },
      append(...nodes) { this.children.push(...nodes); },
      appendChild(child) { (this.children ??= []).push(child); return child; },
      width: 300, height: 150, clientWidth: 640, clientHeight: 360,
      parentElement: { clientWidth: 640, clientHeight: 360 },
      classList: makeClassList(),
      setAttribute(n, v) { attrs.set(n, String(v)); },
      getAttribute(n) { return attrs.has(n) ? attrs.get(n) : null; },
      removeAttribute(n) { attrs.delete(n); },
      focus() { fakeDocument.activeElement = node; }, blur() {}, select() {},
      requestPointerLock() {},
      getContext() { return fake2d(id === 'title-canvas' ? titleDraws : null); },
    };
    return node;
  }
  const elements = new Map(ELEMENT_IDS.map((id) => [id, makeElement(id)]));
  if (elements.has('maze-difficulty')) elements.get('maze-difficulty').value = 'normal';
  fakeDocument.getElementById = (id) => elements.get(id) ?? null;
  fakeDocument.createElement = (tag) => {
    const node = makeElement('');
    node.tagName = tag;
    node.width = 0;
    node.height = 0;
    node.className = '';
    node.getContext = () => fake2d(null);
    return node;
  };
  fakeDocument.createElementNS = (ns, tag) => ({ ...makeElement(''), tagName: tag, namespaceURI: ns });

  const fakeWindow = makeHost();
  fakeWindow.isSecureContext = false;
  let nextFrame = 1;
  const frames = new Map();
  globalThis.window = fakeWindow;
  globalThis.document = fakeDocument;
  globalThis.Element = class FakeElement {};
  globalThis.requestAnimationFrame = (cb) => { const id = nextFrame++; frames.set(id, cb); return id; };
  globalThis.cancelAnimationFrame = (id) => { frames.delete(id); };
  Object.defineProperty(globalThis, 'location', {
    configurable: true, writable: true,
    value: { href: `http://127.0.0.1:8080/dark-maze-escape/${search}`, search, hash: '',
      origin: 'http://127.0.0.1:8080', pathname: '/dark-maze-escape/' },
  });
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true, get: () => ({ userAgent: 'test', languages }),
  });
  Object.defineProperty(globalThis, 'crypto', {
    configurable: true, writable: true,
    value: { getRandomValues(buffer) { buffer.fill(4242); return buffer; } },
  });
  await import(`../../src/main.js?screens-navigation=${++instance}`);

  const el = (id) => elements.get(id);
  return {
    el,
    document: fakeDocument,
    frames,
    window: fakeWindow,
    titleDraws,
    click: (id) => el(id).dispatch('click'),
    focused: () => fakeDocument.activeElement?.id ?? null,
    /** keydown sur window ; rend true si preventDefault a été appelé. */
    key(code) {
      let prevented = false;
      fakeWindow.dispatch('keydown', { code, key: code, repeat: false, preventDefault() { prevented = true; } });
      fakeWindow.dispatch('keyup', { code, key: code, repeat: false, preventDefault() {} });
      return prevented;
    },
    /** Écrans visibles : 'version', 'title', 'game', 'scores', 'rules'. */
    visible() {
      return ['version-screen', 'title-screen', 'game-screen', 'scores-screen', 'rules-screen']
        .filter((id) => !el(id).hidden).map((id) => id.replace('-screen', ''));
    },
    /** true si la vue FPS est active (formulaire masqué, sortie visible). */
    inFps: () => el('maze-form').hidden && !el('fps-exit-button').hidden,
  };
}

/** Chargement sans lien puis « Fuite » (plan version-tir §4.1) : écran titre de la Fuite. */
async function loadTitle(languages = undefined) {
  const app = await loadMain('', languages);
  app.click('version-escape-button');
  return app;
}

describe('navigation entre écrans (T5) : main.js sous DOM factice', () => {
  before(() => {
    for (const n of GLOBALS) saved[n] = Object.getOwnPropertyDescriptor(globalThis, n);
  });
  after(() => {
    for (const n of GLOBALS) {
      if (saved[n]) Object.defineProperty(globalThis, n, saved[n]); else delete globalThis[n];
    }
  });

  test('langue : navigateur anglais -> interface anglaise, le bouton passe à la langue suivante (es)', async () => {
    try {
      const app = await loadMain('', ['en-US']);
      assert.equal(app.document.title, en['app.title']);
      assert.equal(app.document.documentElement.lang, 'en');
      assert.equal(app.el('app-footer-text').textContent, en['footer.credits'].replace('{version}', 'dev'));
      assert.match(app.el('maze-info').textContent, /^Seed: /);
      const flag = (code) => app.el('lang-flags').children.find((b) => b.getAttribute('data-lang') === code);
      assert.equal(flag('en').getAttribute('aria-pressed'), 'true');
      flag('es').dispatch('click');
      assert.equal(app.document.documentElement.lang, 'es');
      assert.match(app.el('maze-info').textContent, /^Semilla: /);
      assert.equal(flag('es').getAttribute('aria-pressed'), 'true');
      assert.equal(flag('en').getAttribute('aria-pressed'), 'false');
    } finally {
      setLocale('fr');
    }
  });

  test('langue : sans information du navigateur -> français ; bascule vers l’anglais et retour', async () => {
    try {
      const app = await loadTitle();
      assert.equal(app.document.documentElement.lang, 'fr');
      assert.match(app.el('maze-info').textContent, /^Graine : /);
      const flag = (code) => app.el('lang-flags').children.find((b) => b.getAttribute('data-lang') === code);
      flag('en').dispatch('click');
      assert.equal(app.document.documentElement.lang, 'en');
      assert.match(app.el('maze-info').textContent, /^Seed: /);
      flag('fr').dispatch('click');
      assert.equal(app.document.documentElement.lang, 'fr');
      assert.match(app.el('maze-info').textContent, /^Graine : /);
    } finally {
      setLocale('fr');
    }
  });

  test('drapeaux : 9 boutons, lang/aria-label propres, clic sur la langue courante sans effet', async () => {
    try {
      const app = await loadMain('', ['en-US']);
      const buttons = app.el('lang-flags').children;
      assert.deepEqual(buttons.map((b) => b.getAttribute('data-lang')), ['fr', 'en', 'es', 'it', 'de', 'pt', 'zh', 'ja', 'ko']);
      for (const b of buttons) {
        assert.equal(b.lang, localeTag(b.getAttribute('data-lang')));
        assert.ok(b.getAttribute('aria-label').length > 0);
        assert.equal(b.title, b.getAttribute('aria-label'));
        assert.equal(b.children.length, 1);
      }
      assert.deepEqual(buttons.filter((b) => b.getAttribute('aria-pressed') === 'true')
        .map((b) => b.lang), ['en']);
      const before = app.el('maze-info').textContent;
      buttons.find((b) => b.lang === 'en').dispatch('click');
      assert.equal(app.document.documentElement.lang, 'en');
      assert.equal(app.el('maze-info').textContent, before);
      assert.equal(buttons.filter((b) => b.getAttribute('aria-pressed') === 'true').length, 1);
    } finally {
      setLocale('fr');
    }
  });

  test('langue : navigateur zh-TW -> lang zh-Hans et interface chinoise ; clic sur ja puis ko', async () => {
    try {
      const app = await loadMain('', ['zh-TW']);
      const flag = (code) => app.el('lang-flags').children.find((b) => b.getAttribute('data-lang') === code);
      const check = (code, tag, texts) => {
        assert.equal(app.document.documentElement.lang, tag);
        assert.equal(app.document.title, texts['app.title']);
        assert.equal(app.el('app-footer-text').textContent, texts['footer.credits'].replace('{version}', 'dev'));
        assert.ok(app.el('maze-info').textContent.startsWith(texts['info.current'].split('{')[0]), code);
        assert.equal(flag(code).getAttribute('aria-pressed'), 'true');
        assert.equal(flag(code).getAttribute('aria-label'), texts['lang.name']);
        assert.equal(flag('zh').lang, 'zh-Hans');
      };
      check('zh', 'zh-Hans', zh);
      flag('ja').dispatch('click');
      check('ja', 'ja', ja);
      flag('ko').dispatch('click');
      check('ko', 'ko', ko);
    } finally {
      setLocale('fr');
    }
  });

  test('chargement sans requête : écran de version seul (plan version-tir §4.1)', async () => {
    const app = await loadMain('');
    assert.deepEqual(app.visible(), ['version']);
    assert.equal(app.el('version-escape-button').hidden, false);
    assert.equal(app.el('version-shooter-button').hidden, false);
    assert.equal(app.focused(), 'version-escape-button', 'focus initial sur « Fuite »');
    assert.equal(app.inFps(), false);
  });

  test('« Fuite » -> écran titre seul, jeu masqué, illustration dessinée', async () => {
    const app = await loadTitle();
    assert.deepEqual(app.visible(), ['title']);
    assert.equal(app.el('game-screen').hidden, true);
    assert.equal(app.el('title-new-game-button').hidden, false);
    assert.ok(app.titleDraws.count > 0, 'illustration non dessinée au chargement');
    assert.equal(app.el('maze-error').textContent, '');
  });

  test('bouton Scores visible (T6) ; bouton Règles visible (T7)', async () => {
    const app = await loadTitle();
    assert.equal(app.el('title-scores-button').hidden, false);
    assert.equal(app.el('title-rules-button').hidden, false);
    assert.equal(app.el('rules-screen').hidden, true);
  });

  test('règles (T7) : titre -> Règles -> focus sur le titre de l’écran, aucun autre écran', async () => {
    const app = await loadTitle();
    app.click('title-rules-button');
    assert.deepEqual(app.visible(), ['title', 'rules']);
    assert.equal(app.focused(), 'rules-title');
    assert.equal(app.el('game-screen').hidden, true);
    assert.equal(app.inFps(), false);
  });

  test('règles (T7) : « Retour à l’écran titre » -> titre, focus sur « Règles du jeu »', async () => {
    const app = await loadTitle();
    app.click('title-rules-button');
    app.click('rules-back-button');
    assert.deepEqual(app.visible(), ['title']);
    assert.equal(app.focused(), 'title-rules-button');
  });

  test('règles (T7) : Échap -> titre, focus sur « Règles du jeu », preventDefault', async () => {
    const app = await loadTitle();
    app.click('title-rules-button');
    assert.equal(app.key('Escape'), true);
    assert.deepEqual(app.visible(), ['title']);
    assert.equal(app.focused(), 'title-rules-button');
  });

  test('règles (T7) : Échap répété (auto-répétition) ignoré', async () => {
    const app = await loadTitle();
    app.click('title-rules-button');
    let prevented = false;
    app.window.dispatch('keydown', { code: 'Escape', key: 'Escape', repeat: true, preventDefault() { prevented = true; } });
    assert.deepEqual(app.visible(), ['title', 'rules']);
    assert.equal(prevented, false);
  });

  test('règles (T7) : Échap avec Ctrl/Alt/Meta ignoré', async () => {
    const app = await loadTitle();
    app.click('title-rules-button');
    for (const mod of ['ctrlKey', 'altKey', 'metaKey']) {
      app.window.dispatch('keydown', { code: 'Escape', key: 'Escape', repeat: false, [mod]: true, preventDefault() {} });
    }
    assert.deepEqual(app.visible(), ['title', 'rules']);
  });

  test('règles (T7) : touches de jeu (flèches, Tab, P) sans effet sur l’écran des règles', async () => {
    const app = await loadTitle();
    app.click('title-rules-button');
    for (const code of ['ArrowUp', 'Tab', 'KeyP', 'KeyX', 'Space']) app.key(code);
    assert.deepEqual(app.visible(), ['title', 'rules']);
    assert.equal(app.inFps(), false);
  });

  test('règles (T7) : Retour depuis les règles puis « Nouvelle partie » fonctionne', async () => {
    const app = await loadTitle();
    app.click('title-rules-button');
    app.key('Escape');
    app.click('title-new-game-button');
    assert.deepEqual(app.visible(), ['game']);
    assert.equal(app.focused(), 'fps-enter-button');
  });

  test('« Nouvelle partie » -> choix du labyrinthe, focus sur « Jouer », labyrinthe déjà généré', async () => {
    const app = await loadTitle();
    const info = app.el('maze-info').textContent;
    const seed = app.el('maze-seed').value;
    assert.notEqual(info, '', 'labyrinthe généré dès le chargement');
    app.click('title-new-game-button');
    assert.deepEqual(app.visible(), ['game']);
    assert.equal(app.focused(), 'fps-enter-button');
    assert.equal(app.el('maze-form').hidden, false);
    assert.equal(app.el('setup-back-button').hidden, false);
    assert.equal(app.el('maze-info').textContent, info, 'aucune régénération');
    assert.equal(app.el('maze-seed').value, seed);
  });

  test('« Jouer » -> FPS ; Échap puis « Quitter » -> choix ; « Retour au choix » puis « Quitter » -> choix', async () => {
    const app = await loadTitle();
    app.click('title-new-game-button');
    app.click('fps-enter-button');
    assert.ok(app.inFps(), 'FPS non atteinte');
    assert.deepEqual(app.visible(), ['game']);
    assert.equal(app.el('setup-back-button').hidden, true, 'retour titre masqué en jeu');
    app.key('Escape');
    assert.ok(app.inFps(), 'confirmation demandée avant de quitter');
    assert.equal(app.el('quit-screen').hidden, false);
    app.click('quit-confirm-button');
    assert.equal(app.el('quit-screen').hidden, true);
    assert.equal(app.inFps(), false);
    assert.deepEqual(app.visible(), ['game']);
    assert.equal(app.el('maze-form').hidden, false);
    assert.equal(app.el('setup-back-button').hidden, false);

    app.click('fps-enter-button');
    assert.ok(app.inFps());
    app.click('fps-exit-button');
    assert.ok(app.inFps(), 'confirmation demandée avant de quitter');
    app.click('quit-confirm-button');
    assert.equal(app.inFps(), false);
    assert.deepEqual(app.visible(), ['game']);
  });

  test('« Retour à l’écran titre » -> titre, focus sur « Nouvelle partie », illustration redessinée', async () => {
    const app = await loadTitle();
    app.click('title-new-game-button');
    const info = app.el('maze-info').textContent;
    app.titleDraws.count = 0;
    app.click('setup-back-button');
    assert.deepEqual(app.visible(), ['title']);
    assert.equal(app.focused(), 'title-new-game-button');
    assert.ok(app.titleDraws.count > 0);
    // Retour au choix : même labyrinthe.
    app.click('title-new-game-button');
    assert.deepEqual(app.visible(), ['game']);
    assert.equal(app.el('maze-info').textContent, info);
  });

  test('double Échap en jeu : le second annule la popin ; Échap sur le choix du labyrinthe : pas de retour au titre', async () => {
    const app = await loadTitle();
    app.click('title-new-game-button');
    app.click('fps-enter-button');
    app.key('Escape');
    app.key('Escape');
    assert.deepEqual(app.visible(), ['game']);
    assert.ok(app.inFps(), 'le second Échap annule la popin');
    assert.equal(app.el('quit-screen').hidden, true);
    app.key('Escape');
    app.click('quit-confirm-button');
    app.key('Escape');
    app.key('Escape');
    assert.deepEqual(app.visible(), ['game']);
    assert.equal(app.inFps(), false);
  });

  test('Échap sur l’écran titre : rien ne change, pas de preventDefault', async () => {
    const app = await loadTitle();
    assert.equal(app.key('Escape'), false);
    assert.deepEqual(app.visible(), ['title']);
  });

  test('redimensionnement sur l’écran titre : illustration redessinée', async () => {
    const app = await loadTitle();
    app.titleDraws.count = 0;
    app.window.dispatch('resize');
    for (const [id, cb] of [...app.frames]) {
      app.frames.delete(id);
      cb(0);
    }
    assert.ok(app.titleDraws.count > 0, 'illustration non redessinée au resize');
  });

  test('lien valide ?seed=42&w=8&h=8 : choix du labyrinthe directement, sans message', async () => {
    const app = await loadMain('?seed=42&w=8&h=8');
    assert.deepEqual(app.visible(), ['game']);
    assert.equal(app.el('maze-seed').value, '42');
    assert.equal(app.el('maze-error').textContent, '');
    assert.equal(app.inFps(), false, 'pas d’entrée automatique en FPS');
    app.click('setup-back-button');
    assert.deepEqual(app.visible(), ['title']);
  });

  test('lien invalide : choix du labyrinthe directement, message errors.sharedLink visible', async () => {
    const app = await loadMain('?seed=abc&w=8&h=8');
    assert.deepEqual(app.visible(), ['game']);
    assert.equal(app.el('maze-error').textContent, fr['errors.sharedLink']);
    assert.equal(app.el('maze-error').hidden, false);
  });

  test('règles (T7) : titre visible mais inerte sous les règles, actif après retour', async () => {
    const app = await loadTitle();
    assert.ok(!app.el('title-screen').inert, 'titre inerte avant ouverture');
    app.click('title-rules-button');
    assert.equal(app.el('title-screen').inert, true);
    assert.equal(app.el('title-screen').hidden, false);
    app.click('rules-back-button');
    assert.equal(app.el('title-screen').inert, false);
    assert.deepEqual(app.visible(), ['title']);
  });

  test('règles (T7) : clic sur le voile ferme les règles, focus sur « Règles du jeu »', async () => {
    const app = await loadTitle();
    app.click('title-rules-button');
    const veil = app.el('rules-screen');
    veil.dispatch('click', { target: veil });
    assert.deepEqual(app.visible(), ['title']);
    assert.equal(app.focused(), 'title-rules-button');
  });

  test('règles (T7) : clic sur un enfant du panneau ne ferme pas les règles', async () => {
    const app = await loadTitle();
    app.click('title-rules-button');
    const veil = app.el('rules-screen');
    veil.dispatch('click', { target: app.el('rules-title') });
    veil.dispatch('click', { target: app.el('rules-back-button') });
    assert.deepEqual(app.visible(), ['title', 'rules']);
  });

  test('règles (T7) : panneau role="dialog", aria-modal="true", relié à #rules-title', () => {
    const dialog = html.match(/<div class="rules-dialog"[^>]*>/);
    assert.ok(dialog, 'panneau .rules-dialog absent');
    assert.match(dialog[0], /\srole="dialog"/);
    assert.match(dialog[0], /\saria-modal="true"/);
    assert.match(dialog[0], /\saria-labelledby="rules-title"/);
  });

  test('règles (T7) : difficultés en liste de 3 li', () => {
    const start = html.indexOf('data-i18n="rules.difficultyTitle"');
    const end = html.indexOf('data-i18n="rules.scoreTitle"');
    assert.ok(start >= 0 && end > start, 'section difficultés introuvable');
    const block = html.slice(start, end);
    assert.match(block, /<ul\b/);
    assert.equal((block.match(/<li\b/g) ?? []).length, 3);
  });
});
