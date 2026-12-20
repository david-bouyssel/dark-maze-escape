// Tests de sécurité du câblage clavier réel de src/main.js (testeur-securite).
// main.js est importé tel quel sous Node, avec un DOM factice minimal (aucune
// dépendance) : on vérifie que preventDefault ne touche que les touches liées, jamais
// avec Ctrl/Meta/Alt, jamais sur keyup, jamais hors vue FPS ; que des événements
// hostiles ne lèvent pas ; que la boucle n'a jamais plus d'une image en attente ; et
// qu'aucun écouteur global inattendu (message, storage...) n'est posé.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateMaze } from '../../src/maze/maze.js';
import { toTileGrid } from '../../src/maze/grid.js';
import { createPlayer } from '../../src/game/player.js';
import { actionForCode, computeIntent } from '../../src/game/input.js';
import { stepPlayer } from '../../src/game/movement.js';
import { findExit } from '../../src/game/exit.js';
import { shortestPath } from '../../src/game/pathfinding.js';

const ELEMENT_IDS = [ 'victory-hint',
  'maze-form', 'maze-width', 'maze-height', 'maze-seed', 'maze-difficulty', 'new-maze-button', 'maze-info',
  'maze-error', 'maze-canvas', 'fps-enter-button', 'fps-exit-button', 'sound-toggle-button', 'toggle-run-button', 'fps-help',
  'fps-goal', 'end-screen', 'end-title', 'end-message', 'end-stat-time', 'end-stat-explored', 'end-stat-distance', 'replay-button', 'end-new-maze-button',
  'touch-pad-move', 'touch-pad-actions', 'fps-help-touch',
  'pause-screen', 'pause-message', 'resume-button', 'round-status', 'sound-captions',
  'share-panel', 'share-link', 'share-copy-button', 'share-status',
  'title-screen', 'title-canvas', 'title-new-game-button', 'game-screen', 'scores-screen', 'rules-screen', 'rules-title', 'rules-back-button', 'title-rules-button', 'end-score', 'end-score-total', 'end-score-size', 'end-score-difficulty', 'end-score-time', 'end-score-rank', 'end-top', 'end-top-title', 'end-top-body', 'title-scores-button', 'scores-back-button', 'scores-body-nightmare', 'scores-body-normal', 'scores-body-easy', 
  'setup-back-button',
  'end-replay-button', 'replay-controls', 'replay-play-button', 'replay-speed-button', 'replay-restart-button', 'replay-close-button', 'replay-time', 'replay-progress',
];
/** Éléments masqués au chargement, comme dans src/index.html. */
const HIDDEN_AT_LOAD = new Set([ 'victory-hint', 'sound-captions', 'end-replay-button', 'replay-controls',
  'fps-exit-button', 'sound-toggle-button', 'fps-help', 'fps-goal', 'end-screen',
  'touch-pad-move', 'touch-pad-actions', 'fps-help-touch', 'pause-screen',
]);
/** Toute écriture HTML (innerHTML, outerHTML, insertAdjacentHTML) est journalisée ici. */
const htmlWrites = [];

/** Contexte 2D factice : toute méthode est un no-op, toute propriété est affectable. */
function fakeContext() {
  const gradient = { addColorStop() {} };
  return new Proxy({}, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') return () => gradient;
      return () => {};
    },
    set(target, prop, value) {
      target[prop] = value;
      return true;
    },
  });
}

function makeListenerHost() {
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
    dispatch(type, event) {
      for (const fn of [...(listeners.get(type) ?? [])]) fn(event);
    },
  };
}

function makeElement(id) {
  const host = makeListenerHost();
  const attributes = new Map();
  const element = {
    ...host,
    id,
    hidden: HIDDEN_AT_LOAD.has(id), replaceChildren(...nodes) { this.children = nodes; },
    textContent: '',
    value: '',
    style: {},
    width: 300,
    height: 150,
    clientWidth: 0,
    clientHeight: 0,
    parentElement: { clientWidth: 640, clientHeight: 480 },
    setAttribute(name, value) { attributes.set(name, String(value)); },
    getAttribute(name) { return attributes.has(name) ? attributes.get(name) : null; },
    focus() { fakeDocument.activeElement = element; },
    blur() {},
    getContext() { return fakeContext(); },
    insertAdjacentHTML(position, html) { htmlWrites.push(`${id}.insertAdjacentHTML`); },
  };
  for (const prop of ['innerHTML', 'outerHTML']) {
    Object.defineProperty(element, prop, {
      get() { return ''; },
      set() { htmlWrites.push(`${id}.${prop}`); },
    });
  }
  return element;
}

const elements = new Map(ELEMENT_IDS.map((id) => [id, makeElement(id)]));
elements.get('maze-difficulty').value = 'normal';
const fakeWindow = makeListenerHost();
const fakeDocument = {
  ...makeListenerHost(),
  title: '',
  hidden: false,
  activeElement: null,
  getElementById: (id) => elements.get(id) ?? null,
  createElement: (tag) => ({ tagName: tag, textContent: '', className: '' }),
  querySelectorAll: () => [],
  body: { classList: { add() {}, remove() {} } },
};

const frames = new Map();
let nextFrameId = 1;
const saved = {};
const GLOBALS = ['window', 'document', 'requestAnimationFrame', 'cancelAnimationFrame'];

function keyEvent(code, modifiers = {}) {
  return {
    code,
    key: typeof code === 'string' ? code : '',
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    repeat: false,
    ...modifiers,
    defaultPrevented: false,
    preventDefault() { this.defaultPrevented = true; },
  };
}

function press(type, code, modifiers) {
  const event = keyEvent(code, modifiers);
  fakeWindow.dispatch(type, event);
  return event;
}

// « Alt+ArrowLeft » : Alt tenu puis flèche (pas de côté).
function pressKey(type, key) {
  if (!key.startsWith('Alt+')) return press(type, key);
  const code = key.slice(4);
  if (type === 'keydown') {
    press('keydown', 'AltLeft', { altKey: true });
    return press('keydown', code, { altKey: true });
  }
  press('keyup', code, { altKey: true });
  return press('keyup', 'AltLeft');
}
const actionsOf = (key) => (key.startsWith('Alt+') ? ['AltLeft', key.slice(4)] : [key]).map(actionForCode);

// L'annonce de manche (requestAnimationFrame, zone sr-only) partage la file : on ne
// compte et ne joue que les images de la boucle de jeu.
function isAnnounceFrame(cb) {
  return String(cb).includes('roundStatus');
}

function loopFrameCount() {
  return [...frames.values()].filter((cb) => !isAnnounceFrame(cb)).length;
}

function runFrame(t) {
  const entries = [...frames];
  const [id, cb] = entries.find(([, fn]) => !isAnnounceFrame(fn)) ?? entries[0];
  frames.delete(id);
  cb(t);
}

const BOUND = [
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'AltLeft', 'AltRight',
  'ShiftLeft', 'ShiftRight',
];
// Anciennes touches (schéma ZQSD/WASD, Espace) : plus liées. Espace est bloquée à part.
const OLD_KEYS = ['KeyW', 'KeyS', 'KeyQ', 'KeyE', 'KeyA', 'KeyD'];
const UNBOUND = [
  'KeyM', 'Semicolon', 'F5', 'F11', 'F12', 'KeyL', 'KeyT', 'KeyN', 'Enter',
  'Backspace', 'PageUp', 'PageDown', 'Home', 'End', 'Digit1', 'ControlLeft', 'ControlRight',
  'MetaLeft', ...OLD_KEYS, 'KeyZ', 'KeyR', 'CapsLock',
];
const MODIFIERS = [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { ctrlKey: true, shiftKey: true }];

const enterButton = () => elements.get('fps-enter-button');
const form = () => elements.get('maze-form');
const mapLabel = () => elements.get('maze-canvas').getAttribute('aria-label');

describe('sécurité du câblage clavier de main.js (DOM factice)', () => {
  before(async () => {
    for (const name of GLOBALS) saved[name] = Object.getOwnPropertyDescriptor(globalThis, name);
    globalThis.window = fakeWindow;
    globalThis.document = fakeDocument;
    globalThis.requestAnimationFrame = (cb) => {
      const id = nextFrameId++;
      frames.set(id, cb);
      return id;
    };
    globalThis.cancelAnimationFrame = (id) => { frames.delete(id); };
    elements.get('maze-width').value = '8';
    elements.get('maze-height').value = '8';
    await import('../../src/main.js');
  });

  after(() => {
    for (const name of GLOBALS) {
      if (saved[name]) Object.defineProperty(globalThis, name, saved[name]);
      else delete globalThis[name];
    }
  });

  test('initialisation : seuls les écouteurs globaux attendus sont posés', () => {
    assert.deepEqual([...fakeWindow.listeners.keys()].sort(), ['blur', 'keydown', 'keyup', 'pointerdown', 'resize']);
    assert.deepEqual([...fakeDocument.listeners.keys()].sort(),
      ['mousedown', 'mousemove', 'mouseup', 'pointerlockchange', 'pointerlockerror', 'visibilitychange']);
    assert.equal(elements.get('maze-error').textContent, '', 'aucune erreur au démarrage');
    assert.notEqual(elements.get('maze-info').textContent, '');
  });

  const runPressed = () => elements.get('toggle-run-button').getAttribute('aria-pressed');
  const withCaps = (value) => ({ getModifierState: (name) => name === 'CapsLock' && value });

  test('Verr Maj : état lu hors FPS, sans preventDefault ; valeurs hostiles ou absentes ignorées', () => {
    for (const value of [undefined, null, 1, 'true', {}]) {
      press('keydown', 'CapsLock', { getModifierState: () => value });
      assert.equal(runPressed(), null, `ignoré : ${String(value)}`);
    }
    assert.doesNotThrow(() => press('keydown', 'ArrowUp')); // sans getModifierState
    assert.equal(press('keydown', 'CapsLock', withCaps(true)).defaultPrevented, false);
    assert.equal(runPressed(), 'true');
    assert.equal(press('keyup', 'CapsLock', withCaps(false)).defaultPrevented, false);
    assert.equal(runPressed(), 'false');
  });

  test('pointerdown : souris seule lue ; tactile, stylet et type forgé ignorés ; jamais de preventDefault', () => {
    for (const pointerType of ['touch', 'pen', undefined, '', 'MOUSE']) {
      const event = { pointerType, ...withCaps(true), preventDefault() { assert.fail('preventDefault'); } };
      fakeWindow.dispatch('pointerdown', event);
      assert.equal(runPressed(), 'false', String(pointerType));
    }
    const mouseDown = (value) => fakeWindow.dispatch('pointerdown', {
      pointerType: 'mouse', ...withCaps(value), preventDefault() { assert.fail('preventDefault'); },
    });
    mouseDown(true);
    assert.equal(runPressed(), 'true');
    mouseDown(false);
    assert.equal(runPressed(), 'false');
    assert.doesNotThrow(() => fakeWindow.dispatch('pointerdown', { pointerType: 'mouse' }));
  });

  test('vue de dessus : aucune touche (même liée) n\'est bloquée', () => {
    for (const code of [...BOUND.filter((c) => !c.startsWith('Alt')), 'Escape', ...UNBOUND]) {
      assert.equal(press('keydown', code).defaultPrevented, false, `keydown ${code}`);
      assert.equal(press('keyup', code).defaultPrevented, false, `keyup ${code}`);
    }
    assert.equal(loopFrameCount(), 0, 'aucune boucle de jeu hors FPS');
  });

  test('vue de dessus : Tab reste natif (pas de preventDefault)', () => {
    assert.equal(press('keydown', 'Tab').defaultPrevented, false);
    assert.equal(press('keydown', 'Tab', { shiftKey: true }).defaultPrevented, false);
    press('keyup', 'Tab');
  });

  test('entrée en FPS : une seule image en attente, formulaire masqué', () => {
    enterButton().dispatch('click', {});
    assert.equal(form().hidden, true);
    assert.equal(loopFrameCount(), 1);
    enterButton().dispatch('click', {}); // double clic : pas de seconde boucle
    assert.equal(loopFrameCount(), 1);
  });

  test('FPS : preventDefault sur keydown des touches liées sans modificateur', () => {
    for (const code of BOUND) {
      assert.equal(press('keydown', code).defaultPrevented, true, `keydown ${code}`);
      press('keyup', code);
    }
    assert.equal(press('keydown', 'ArrowUp', { shiftKey: true }).defaultPrevented, true, 'Maj = courir, reste lié');
    press('keyup', 'ArrowUp');
  });

  test('FPS : Ctrl/Alt + touches de jeu (flèches, Maj) liées ; Meta ignorée', () => {
    for (const code of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft']) {
      for (const mod of [{ ctrlKey: true }, { altKey: true }]) {
        assert.equal(press('keydown', code, mod).defaultPrevented, true, `${code} ${JSON.stringify(mod)}`);
        press('keyup', code);
      }
      assert.equal(press('keydown', code, { metaKey: true }).defaultPrevented, false, `${code} Meta`);
    }
    press('keyup', 'AltLeft');
  });

  test('FPS : Ctrl/Meta/Alt + touches non compatibles : raccourcis navigateur préservés', () => {
    for (const code of ['Escape', 'Tab', 'KeyP', 'KeyX', 'KeyR', 'CapsLock', 'KeyL', 'KeyT', ...OLD_KEYS]) {
      for (const mod of MODIFIERS) {
        assert.equal(press('keydown', code, mod).defaultPrevented, false, `keydown ${code} ${JSON.stringify(mod)}`);
      }
    }
    assert.equal(form().hidden, true, 'Ctrl/Alt+Échap ne quitte pas la vue FPS');
  });

  test('FPS : Espace (plus liée) : keydown et keyup empêchés pendant la partie', () => {
    assert.equal(press('keydown', 'Space').defaultPrevented, true);
    assert.equal(press('keyup', 'Space').defaultPrevented, true);
  });

  test('FPS : Alt + flèche gauche/droite empêché, relâchement d\'Alt empêché', () => {
    for (const code of ['ArrowLeft', 'ArrowRight']) {
      assert.equal(press('keydown', code, { altKey: true }).defaultPrevented, true, code);
      press('keyup', code);
    }
    assert.equal(press('keyup', 'AltLeft').defaultPrevented, true);
    assert.equal(press('keyup', 'AltRight').defaultPrevented, true);
  });

  test('FPS : Tab bascule la carte avec preventDefault, une seule fois par appui (répétition filtrée)', () => {
    const before = mapLabel();
    assert.equal(press('keydown', 'Tab').defaultPrevented, true, 'Tab lié en FPS');
    const open = mapLabel();
    assert.notEqual(open, before, 'carte plein écran ouverte');
    for (let i = 0; i < 5; i++) {
      assert.equal(press('keydown', 'Tab', { repeat: true }).defaultPrevented, true);
    }
    assert.equal(mapLabel(), open, 'auto-répétition : aucune bascule');
    assert.equal(press('keyup', 'Tab').defaultPrevented, false, 'keyup jamais bloqué');
    press('keydown', 'Tab');
    press('keyup', 'Tab');
    assert.equal(mapLabel(), before, 'second appui : retour à la mini-carte');
  });

  test('FPS : Maj/Ctrl/Meta/Alt+Tab ignorés (natif), carte inchangée', () => {
    const before = mapLabel();
    for (const mod of [{ shiftKey: true }, ...MODIFIERS]) {
      assert.equal(press('keydown', 'Tab', mod).defaultPrevented, false, JSON.stringify(mod));
      press('keyup', 'Tab', mod);
    }
    assert.equal(mapLabel(), before);
  });

  test('FPS : M et Semicolon ne bloquent rien et ne basculent pas la carte', () => {
    const before = mapLabel();
    for (const code of ['KeyM', 'Semicolon']) {
      assert.equal(press('keydown', code).defaultPrevented, false, code);
      press('keyup', code);
    }
    assert.equal(mapLabel(), before);
  });

  test('FPS : touches non liées (F5, F11, F12, M...) jamais bloquées', () => {
    for (const code of UNBOUND) {
      assert.equal(press('keydown', code).defaultPrevented, false, `keydown ${code}`);
    }
  });

  test('FPS : keyup jamais bloqué, quels que soient la touche et les modificateurs', () => {
    // Exception documentée : le relâchement d'Alt est empêché (sinon menu du navigateur).
    for (const code of [...BOUND.filter((c) => !c.startsWith('Alt')), 'Escape', ...UNBOUND]) {
      assert.equal(press('keyup', code).defaultPrevented, false, `keyup ${code}`);
      assert.equal(press('keyup', code, { ctrlKey: true }).defaultPrevented, false, `keyup Ctrl+${code}`);
    }
  });

  test('FPS : événements hostiles (code absent, prototype, non chaîne) sans exception ni blocage', () => {
    const hostile = [undefined, null, '', '__proto__', 'constructor', 'toString', 'hasOwnProperty', 42, {}, [], 'keyw'];
    for (const code of hostile) {
      for (const type of ['keydown', 'keyup']) {
        let event;
        assert.doesNotThrow(() => { event = press(type, code); }, `${type} ${String(code)}`);
        assert.equal(event.defaultPrevented, false, `${type} ${String(code)}`);
      }
    }
  });

  test('FPS : images avec horodatages hostiles et touches maintenues, sans exception ni emballement', () => {
    press('keydown', 'ArrowUp');
    press('keydown', 'ShiftLeft');
    press('keydown', 'ArrowLeft');
    for (const t of [0, 16, NaN, -1e9, 1e12, Infinity, 48, undefined, 64, 80]) {
      assert.doesNotThrow(() => runFrame(t), `image t=${String(t)}`);
      assert.equal(loopFrameCount(), 1, 'une seule image replanifiée');
    }
    // T6 : perte de focus = pause (boucle arrêtée), aucune reprise au retour visible.
    fakeWindow.dispatch('blur', {});
    assert.equal(loopFrameCount(), 0, 'blur : boucle arrêtée (pause)');
    fakeDocument.hidden = true;
    fakeDocument.dispatch('visibilitychange', {});
    fakeDocument.hidden = false;
    fakeDocument.dispatch('visibilitychange', {});
    assert.equal(loopFrameCount(), 0, 'retour visible : aucune reprise implicite');
    assert.equal(elements.get('pause-screen').hidden, false, 'écran de pause affiché');
    const pausedMap = mapLabel();
    assert.equal(press('keydown', 'Tab').defaultPrevented, false, 'pause : Tab natif');
    press('keyup', 'Tab');
    assert.equal(mapLabel(), pausedMap, 'pause : carte inchangée');
    assert.equal(press('keydown', 'KeyP').defaultPrevented, true, 'P reprend');
    press('keyup', 'KeyP');
    assert.equal(loopFrameCount(), 1, 'reprise explicite : une seule image en attente');
    for (let i = 0; i < 20; i++) runFrame(100 + i * 16);
    assert.equal(loopFrameCount(), 1);
    assert.equal(elements.get('maze-error').textContent, '');
  });

  test('Échap (sans modificateur) quitte la vue FPS : boucle arrêtée, plus aucun blocage', () => {
    const event = press('keydown', 'Escape');
    assert.equal(event.defaultPrevented, true);
    assert.equal(form().hidden, false);
    assert.equal(loopFrameCount(), 0, 'image en attente annulée');
    for (const code of [...BOUND, 'Escape']) {
      assert.equal(press('keydown', code).defaultPrevented, false, `après sortie : keydown ${code}`);
    }
  });

  // --- Fin de manche (T4 : sortie et victoire) ---------------------------------------
  // Pilote automatique en lockstep : le test rejoue en local le même joueur (mêmes
  // fonctions pures, mêmes dt) et choisit les touches pour suivre le plus court chemin
  // jusqu'à la sortie. Sans rotation : l'orientation de départ (est ou sud) fixe le sens
  // des touches W/S/A/D.
  const endScreen = () => elements.get('end-screen');
  const FRAME_MS = 50;

  function generateSmallMaze() {
    elements.get('maze-width').value = '3';
    elements.get('maze-height').value = '3';
    elements.get('maze-seed').value = '42';
    form().dispatch('submit', { preventDefault() {} });
    assert.equal(elements.get('maze-error').textContent, '', 'génération 3 x 3 sans erreur');
  }

  function currentLocalGrid() {
    const maze = generateMaze({
      width: Number(elements.get('maze-width').value),
      height: Number(elements.get('maze-height').value),
      seed: Number(elements.get('maze-seed').value),
    });
    return toTileGrid(maze);
  }

  /** Touche pour aller dans la direction (dx, dy) selon l'orientation de départ. */
  function keyFor(angle, dx, dy) {
    const east = angle === 0;
    if (dx > 0) return east ? 'ArrowUp' : 'Alt+ArrowLeft';
    if (dx < 0) return east ? 'ArrowDown' : 'Alt+ArrowRight';
    if (dy > 0) return east ? 'Alt+ArrowRight' : 'ArrowUp';
    return east ? 'Alt+ArrowLeft' : 'ArrowDown';
  }

  /** Mène le joueur à la sortie ; renvoie l'horodatage suivant. */
  function walkToExit(startTime) {
    const grid = currentLocalGrid();
    const exit = findExit(grid);
    let local = createPlayer(grid);
    const path = shortestPath(grid, 1, 1, exit.tx, exit.ty);
    let target = 1;
    let t = startTime;
    let first = true;
    let held = null;
    for (let i = 0; i < 2000 && loopFrameCount() > 0 && endScreen().hidden; i++) {
      const node = path[Math.min(target, path.length - 1)];
      const ex = node.tx + 0.5 - local.x;
      const ey = node.ty + 0.5 - local.y;
      if (Math.abs(ex) < 0.15 && Math.abs(ey) < 0.15 && target < path.length - 1) target++;
      let key = null;
      if (Math.abs(ex) > 0.1) key = keyFor(local.angle, Math.sign(ex), 0);
      else if (Math.abs(ey) > 0.1) key = keyFor(local.angle, 0, Math.sign(ey));
      if (key !== held) {
        if (held) pressKey('keyup', held);
        if (key) assert.equal(pressKey('keydown', key).defaultPrevented, true, 'touche liée en cours de partie');
        held = key;
      }
      runFrame(t);
      const dt = first ? 0 : FRAME_MS / 1000;
      first = false;
      const actions = new Set(held ? actionsOf(held) : []);
      local = stepPlayer(local, computeIntent(actions), dt, grid);
      t += FRAME_MS;
    }
    if (held) pressKey('keyup', held);
    assert.equal(endScreen().hidden, false, 'écran de fin affiché à la sortie');
    assert.equal(loopFrameCount(), 0, 'boucle arrêtée en fin de manche');
    return t;
  }

  test('fin de manche : écran de fin via textContent, boucle arrêtée, focus sur Rejouer', () => {
    generateSmallMaze();
    assert.equal(endScreen().hidden, true);
    enterButton().dispatch('click', {});
    assert.equal(loopFrameCount(), 1);
    assert.equal(elements.get('fps-goal').hidden, false, 'objectif affiché en FPS');
    walkToExit(1_000_000);
    assert.notEqual(elements.get('end-title').textContent, '');
    assert.notEqual(elements.get('end-message').textContent, '');
    assert.equal(fakeDocument.activeElement, elements.get('replay-button'));
  });

  test('fin de manche : seule Échap est traitée, aucune autre touche bloquée ni relance', () => {
    const others = [...BOUND, 'Tab', 'KeyM', 'Semicolon', 'Enter', 'Space', 'NumpadEnter', 'F5'];
    const endMap = mapLabel();
    assert.equal(press('keydown', 'Tab').defaultPrevented, false, 'fin : Tab natif');
    assert.equal(mapLabel(), endMap, 'fin : carte inchangée');
    for (const code of others) {
      assert.equal(press('keydown', code).defaultPrevented, false, `fin : keydown ${code}`);
      assert.equal(press('keyup', code).defaultPrevented, false, `fin : keyup ${code}`);
    }
    for (const code of ['__proto__', 'constructor', undefined, null, 42]) {
      assert.doesNotThrow(() => press('keydown', code));
    }
    for (const mod of MODIFIERS) {
      assert.equal(press('keydown', 'Escape', mod).defaultPrevented, false, 'Échap + modificateur ignoré');
    }
    assert.equal(loopFrameCount(), 0, 'aucune touche ne relance la boucle');
    assert.equal(endScreen().hidden, false, 'écran de fin toujours visible');
    const event = press('keydown', 'Escape');
    assert.equal(event.defaultPrevented, true, 'Échap traitée en fin de manche');
    assert.equal(form().hidden, false, 'retour à la vue de dessus');
    assert.equal(endScreen().hidden, true, 'écran de fin masqué');
    assert.equal(loopFrameCount(), 0);
  });

  test('boutons de fin hors FPS : sans effet (aucune boucle lancée)', () => {
    elements.get('replay-button').dispatch('click', {});
    elements.get('end-new-maze-button').dispatch('click', {});
    assert.equal(loopFrameCount(), 0);
    assert.equal(form().hidden, false);
  });

  test('Rejouer et Nouveau labyrinthe : une seule boucle, manche neuve, clics répétés sûrs', () => {
    enterButton().dispatch('click', {});
    assert.equal(loopFrameCount(), 1, 'une partie finie reprend en manche neuve');
    assert.equal(endScreen().hidden, true);
    let t = walkToExit(2_000_000);
    elements.get('replay-button').dispatch('click', {});
    elements.get('replay-button').dispatch('click', {});
    assert.equal(loopFrameCount(), 1, 'double clic Rejouer : une seule boucle');
    assert.equal(endScreen().hidden, true);
    t = walkToExit(t + 1000);
    elements.get('end-new-maze-button').dispatch('click', {});
    elements.get('end-new-maze-button').dispatch('click', {});
    assert.equal(loopFrameCount(), 1, 'double clic Nouveau labyrinthe : une seule boucle');
    assert.equal(endScreen().hidden, true);
    assert.equal(form().hidden, true, 'on reste en FPS');
    assert.equal(elements.get('maze-error').textContent, '');
    press('keydown', 'Escape');
    assert.equal(loopFrameCount(), 0);
  });

  test('HUD et textes : aucune écriture HTML (innerHTML/outerHTML/insertAdjacentHTML)', () => {
    assert.deepEqual(htmlWrites, []);
  });
});
