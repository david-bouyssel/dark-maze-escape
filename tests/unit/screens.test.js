// Tests de sécurité (testeur-securite) de la navigation entre écrans (T5). Autonomes :
// faux DOM générique (tout identifiant existe), aucun accès réseau.
import '../french-navigator.js';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SCREEN, SCREEN_TRANSITIONS, canNavigate, navigate, isScreen } from '../../src/game/screens.js';
import { fr } from '../../src/i18n/fr.js';
import { withoutRepoLink } from './repo-link.js';

const HOSTILE = ['__proto__', 'constructor', 'toString', 'hasOwnProperty', '', 'TITLE', null,
  undefined, 0, {}, ['title']];

describe('sécurité : transitions d’écran', () => {
  test('identifiants hostiles refusés', () => {
    for (const value of HOSTILE) {
      assert.equal(isScreen(value), false);
      assert.equal(canNavigate(value, SCREEN.SETUP), false);
      assert.equal(canNavigate(SCREEN.TITLE, value), false);
      assert.throws(() => navigate(SCREEN.TITLE, value), TypeError);
      assert.throws(() => navigate(value, SCREEN.TITLE), TypeError);
    }
  });

  test('seules les paires déclarées passent ; table non modifiable', () => {
    for (const from of Object.values(SCREEN)) {
      for (const to of Object.values(SCREEN)) {
        const allowed = SCREEN_TRANSITIONS[from].includes(to);
        assert.equal(navigate(from, to), allowed ? to : from);
      }
      assert.throws(() => SCREEN_TRANSITIONS[from].push(SCREEN.PLAY), TypeError);
    }
    assert.equal(canNavigate(SCREEN.TITLE, SCREEN.PLAY), false);
  });
});

describe('sécurité statique : fichiers de T5', () => {
  const files = ['main.js', 'index.html', 'game/screens.js', 'render/title-renderer.js'];
  const forbidden = /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\s*\(|new\s+Function|\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|https?:\/\/|localStorage|sessionStorage|document\.cookie|\bconsole\./;

  test('ni injection HTML, ni réseau, ni stockage, ni log', () => {
    for (const file of files) {
      const code = withoutRepoLink(readFileSync(new URL(`../../src/${file}`, import.meta.url), 'utf8'));
      assert.doesNotMatch(code, forbidden, file);
    }
  });
});

/** Contexte 2D factice : toute méthode existe et renvoie un objet utilisable. */
function fakeContext() {
  const result = { addColorStop() {}, data: { set() {} }, width: 0 };
  return new Proxy({}, {
    get: (target, key) => (key in target ? target[key] : () => result),
    set: (target, key, value) => Reflect.set(target, key, value),
  });
}

function fakeElement() {
  const listeners = {};
  return {
    hidden: false, value: '', textContent: '', width: 640, height: 360, clientWidth: 640,
    style: {}, dataset: {},
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener(type, fn) { (listeners[type] ??= []).push(fn); },
    fire(type, event = {}) { for (const fn of listeners[type] ?? []) fn(event); },
    setAttribute() {}, removeAttribute() {}, focus() {}, blur() {}, select() {},
    getContext: fakeContext,
  };
}

let instance = 0;

/** Charge le vrai main.js (nouvelle instance) sur un faux DOM, avec la requête donnée. */
async function loadApp(search) {
  const elements = new Map();
  const byId = (id) => {
    if (!elements.has(id)) elements.set(id, fakeElement());
    return elements.get(id);
  };
  const documentEvents = fakeElement();
  const windowEvents = fakeElement();
  globalThis.document = {
    getElementById: byId,
    querySelectorAll: () => [],
    createElement: fakeElement,
    addEventListener: documentEvents.addEventListener,
    body: fakeElement(),
    title: '',
  };
  globalThis.window = { addEventListener: windowEvents.addEventListener, isSecureContext: false };
  globalThis.location = { search, href: `http://127.0.0.1/${search}` };
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};
  instance += 1;
  await import(`../../src/main.js?security=${instance}`);
  return {
    byId,
    elements,
    click: (id) => byId(id).fire('click'),
    key(code) {
      let prevented = false;
      windowEvents.fire('keydown', { code, repeat: false, preventDefault: () => { prevented = true; } });
      return prevented;
    },
    visible: () => ({
      version: !byId('version-screen').hidden,
      title: !byId('title-screen').hidden,
      game: !byId('game-screen').hidden,
    }),
  };
}

const VERSION_ONLY = { version: true, title: false, game: false };
const TITLE_ONLY = { version: false, title: true, game: false };
const GAME_ONLY = { version: false, title: false, game: true };

describe('sécurité : écrans dans main.js', () => {
  test('sans requête : écran de version, puis titre ; les touches de jeu y sont ignorées', async () => {
    const app = await loadApp('');
    // Le faux DOM part de hidden = false partout : seul l'état posé par main.js compte.
    assert.equal(app.visible().version, true);
    assert.equal(app.visible().game, false);
    for (const code of ['KeyW', 'ArrowUp', 'Space', 'Enter', 'Tab', 'Escape', 'KeyM', 'KeyP']) {
      assert.equal(app.key(code), false, code);
    }
    app.click('version-escape-button');
    assert.deepEqual(app.visible(), TITLE_ONLY);
    for (const code of ['KeyW', 'ArrowUp', 'Space', 'Enter', 'Tab', 'Escape', 'KeyM', 'KeyP']) {
      assert.equal(app.key(code), false, code);
    }
    assert.deepEqual(app.visible(), TITLE_ONLY);
  });

  test('transitions interdites sans effet : retour titre depuis la vue FPS', async () => {
    const app = await loadApp('');
    app.click('version-escape-button');
    app.click('title-new-game-button');
    app.click('fps-enter-button');
    app.click('setup-back-button'); // PLAY -> TITLE refusé
    assert.equal(app.byId('title-screen').hidden, true);
    assert.equal(app.byId('game-screen').hidden, false);
    app.click('fps-exit-button');
    app.click('setup-back-button'); // popin ouverte : toujours PLAY
    assert.deepEqual(app.visible(), GAME_ONLY);
    app.click('quit-confirm-button');
    assert.deepEqual(app.visible(), GAME_ONLY);
    app.click('setup-back-button');
    assert.deepEqual(app.visible(), TITLE_ONLY);
  });

  test('lien partagé valide : choix du labyrinthe directement', async () => {
    const app = await loadApp('?seed=42&w=8&h=8');
    assert.deepEqual(app.visible(), GAME_ONLY);
    assert.equal(app.byId('maze-seed').value, '42');
    assert.equal(app.byId('maze-error').textContent, '');
  });

  test('lien partagé hostile : message fixe, valeur reçue jamais affichée', async () => {
    const payload = '<img src=x onerror=alert(1)>';
    const app = await loadApp(`?seed=${encodeURIComponent(payload)}&w=8&h=8`);
    assert.deepEqual(app.visible(), GAME_ONLY);
    const shown = [...app.elements.values()].map((e) => `${e.textContent}|${e.value}`).join('\n');
    assert.ok(shown.includes(fr['errors.sharedLink']));
    assert.doesNotMatch(shown, /onerror|<img/);
  });
});

// --- Tests fonctionnels du plan docs/design/refonte-interface.md (§3, §6) ---

const ALL = Object.values(SCREEN);
/** Paires autorisées du plan (§3), indépendamment de la table du module. */
const PLAN_TRANSITIONS = {
  version: ['title'],
  title: ['setup', 'scores', 'rules', 'version'],
  setup: ['title', 'play'],
  play: ['setup', 'replay'],
  replay: ['play', 'setup'],
  scores: ['title'],
  rules: ['title'],
};

describe('screens.js : écrans et transitions (plan §3)', () => {
  test('SCREEN : valeurs du plan, objet gelé', () => {
    assert.deepEqual({ ...SCREEN }, {
      TITLE: 'title', SETUP: 'setup', PLAY: 'play', REPLAY: 'replay', SCORES: 'scores', RULES: 'rules',
      VERSION: 'version',
    });
    assert.ok(Object.isFrozen(SCREEN));
  });

  test('SCREEN_TRANSITIONS : gelé en profondeur, clés et cibles sont des écrans', () => {
    assert.ok(Object.isFrozen(SCREEN_TRANSITIONS));
    assert.deepEqual(Object.keys(SCREEN_TRANSITIONS).sort(), [...ALL].sort());
    for (const [from, targets] of Object.entries(SCREEN_TRANSITIONS)) {
      assert.ok(isScreen(from), from);
      assert.ok(Array.isArray(targets) && Object.isFrozen(targets), from);
      for (const to of targets) assert.ok(isScreen(to), `${from} -> ${to}`);
    }
  });

  test('table conforme au plan : mêmes cibles pour chaque écran', () => {
    for (const [from, targets] of Object.entries(PLAN_TRANSITIONS)) {
      assert.deepEqual([...SCREEN_TRANSITIONS[from]].sort(), [...targets].sort(), from);
    }
  });

  test('TITLE atteignable depuis SCORES, RULES, SETUP et VERSION seulement', () => {
    const from = ALL.filter((s) => canNavigate(s, SCREEN.TITLE));
    assert.deepEqual(from.sort(), [SCREEN.RULES, SCREEN.SCORES, SCREEN.SETUP, SCREEN.VERSION].sort());
  });

  test('VERSION (plan version-tir §3.9) : VERSION <-> TITLE seulement', () => {
    const into = ALL.filter((s) => canNavigate(s, SCREEN.VERSION));
    assert.deepEqual(into, [SCREEN.TITLE]);
    const out = ALL.filter((s) => canNavigate(SCREEN.VERSION, s));
    assert.deepEqual(out, [SCREEN.TITLE]);
    assert.equal(navigate(SCREEN.VERSION, SCREEN.SETUP), SCREEN.VERSION);
    assert.equal(navigate(SCREEN.VERSION, SCREEN.TITLE), SCREEN.TITLE);
    assert.equal(navigate(SCREEN.TITLE, SCREEN.VERSION), SCREEN.VERSION);
    assert.equal(isScreen('version'), true);
  });

  test('PLAY atteignable seulement depuis SETUP et REPLAY', () => {
    const from = ALL.filter((s) => canNavigate(s, SCREEN.PLAY));
    assert.deepEqual(from.sort(), [SCREEN.REPLAY, SCREEN.SETUP].sort());
    assert.equal(canNavigate(SCREEN.TITLE, SCREEN.PLAY), false);
    assert.equal(canNavigate(SCREEN.SCORES, SCREEN.PLAY), false);
  });

  test('isScreen : liste blanche ; __proto__, constructor, non-chaînes -> false', () => {
    for (const s of ALL) assert.equal(isScreen(s), true, s);
    for (const v of ['__proto__', 'constructor', 'Title', ' title', 'title ', 'end', 1, true,
      Symbol('title'), new String('title'), () => 'title', NaN]) {
      assert.equal(isScreen(v), false, String(v));
    }
  });

  test('canNavigate : chaque paire du plan autorisée, toute autre refusée (même écran compris)', () => {
    for (const from of ALL) {
      for (const to of ALL) {
        assert.equal(canNavigate(from, to), PLAN_TRANSITIONS[from].includes(to), `${from} -> ${to}`);
      }
    }
  });

  test('navigate : to si autorisée, sinon from ; TypeError si inconnu', () => {
    assert.equal(navigate(SCREEN.TITLE, SCREEN.SETUP), SCREEN.SETUP);
    assert.equal(navigate(SCREEN.SETUP, SCREEN.PLAY), SCREEN.PLAY);
    assert.equal(navigate(SCREEN.PLAY, SCREEN.SETUP), SCREEN.SETUP);
    assert.equal(navigate(SCREEN.SETUP, SCREEN.TITLE), SCREEN.TITLE);
    assert.equal(navigate(SCREEN.TITLE, SCREEN.PLAY), SCREEN.TITLE);
    assert.equal(navigate(SCREEN.PLAY, SCREEN.TITLE), SCREEN.PLAY);
    assert.equal(navigate(SCREEN.TITLE, SCREEN.TITLE), SCREEN.TITLE);
    assert.throws(() => navigate('end', SCREEN.TITLE), TypeError);
    assert.throws(() => navigate(SCREEN.TITLE, 'end'), TypeError);
    assert.throws(() => navigate(), TypeError);
  });

  test('pureté : aucun import, ni DOM, ni Date, ni Math.random', () => {
    const code = readFileSync(new URL('../../src/game/screens.js', import.meta.url), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(code, /\bimport\b|\brequire\s*\(/);
    assert.doesNotMatch(code, /\b(document|window|globalThis|navigator|location|requestAnimationFrame|performance)\b/);
    assert.doesNotMatch(code, /\bDate\b|Math\.random/);
  });
});
