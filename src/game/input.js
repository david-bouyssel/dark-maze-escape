// Keyboard bindings and movement intent (pure, no DOM).
// Bindings use KeyboardEvent.code (physical key position): KeyW is Z on AZERTY
// and W on QWERTY, so both layouts work with the same table.

/** Actions de jeu (valeurs stockées par l'appelant dans son ensemble d'actions). */
export const ACTION = Object.freeze({
  FORWARD: 'forward',
  BACKWARD: 'backward',
  TURN_LEFT: 'turnLeft',
  TURN_RIGHT: 'turnRight',
  STRAFE_LEFT: 'strafeLeft',
  STRAFE_RIGHT: 'strafeRight',
  RUN: 'run',
  EXIT: 'exit',
  TOGGLE_MAP: 'toggleMap',
  PAUSE: 'pause',
  TOGGLE_SOUND: 'toggleSound',
  TOGGLE_RUN: 'toggleRun',
  FIRE: 'fire', // Hunt only: main.js ignores it in the Escape variant
});

/** Table gelée KeyboardEvent.code -> action. */
export const KEY_BINDINGS = Object.freeze({
  ArrowUp: ACTION.FORWARD,
  KeyW: ACTION.FORWARD, // Z on AZERTY
  ArrowDown: ACTION.BACKWARD,
  KeyS: ACTION.BACKWARD,
  ArrowLeft: ACTION.TURN_LEFT,
  KeyQ: ACTION.TURN_LEFT, // A on AZERTY
  ArrowRight: ACTION.TURN_RIGHT,
  KeyE: ACTION.TURN_RIGHT,
  KeyA: ACTION.STRAFE_LEFT, // Q on AZERTY
  KeyD: ACTION.STRAFE_RIGHT,
  ShiftLeft: ACTION.RUN,
  ShiftRight: ACTION.RUN,
  Escape: ACTION.EXIT,
  Tab: ACTION.TOGGLE_MAP, // same physical key on AZERTY and QWERTY
  KeyP: ACTION.PAUSE, // P on AZERTY and QWERTY
  KeyX: ACTION.TOGGLE_SOUND, // X on AZERTY and QWERTY
  Space: ACTION.FIRE, // same physical key on AZERTY and QWERTY
});

/**
 * Action liée à une touche physique.
 * @param {string} code KeyboardEvent.code
 * @returns {string | null} action, ou null si touche non liée (ou code non chaîne)
 */
export function actionForCode(code) {
  if (typeof code !== 'string' || !Object.hasOwn(KEY_BINDINGS, code)) {
    return null;
  }
  return KEY_BINDINGS[code];
}

/**
 * @typedef {Object} Intent  objet gelé
 * @property {-1|0|1} move    1 avancer, -1 reculer
 * @property {-1|0|1} strafe  1 pas à droite, -1 pas à gauche
 * @property {-1|0|1} turn    1 tourner à droite, -1 à gauche
 * @property {boolean} run
 */

/**
 * Intention de mouvement à partir de l'ensemble des actions enfoncées.
 * Deux actions opposées enfoncées ensemble s'annulent (0). EXIT, TOGGLE_MAP, PAUSE,
 * TOGGLE_SOUND, TOGGLE_RUN, FIRE et les valeurs inconnues sont ignorés.
 * Avec « toujours courir » (options.alwaysRun), la course est inversée : la marche
 * demande Maj (RUN).
 * @param {Iterable<string>} pressedActions par exemple un Set ou un tableau
 * @param {{ alwaysRun?: boolean }} [options] alwaysRun absent ou non booléen = faux
 * @returns {Intent}
 * @throws {TypeError} pressedActions non itérable, ou options non objet
 */
export function computeIntent(pressedActions, options = {}) {
  if (pressedActions === null || pressedActions === undefined
    || typeof pressedActions[Symbol.iterator] !== 'function') {
    throw new TypeError('pressedActions must be iterable');
  }
  if (options === null || typeof options !== 'object') {
    throw new TypeError('options must be an object');
  }
  const alwaysRun = options.alwaysRun === true;
  let forward = false;
  let backward = false;
  let turnLeft = false;
  let turnRight = false;
  let strafeLeft = false;
  let strafeRight = false;
  let runHeld = false;
  for (const action of pressedActions) {
    switch (action) {
      case ACTION.FORWARD: forward = true; break;
      case ACTION.BACKWARD: backward = true; break;
      case ACTION.TURN_LEFT: turnLeft = true; break;
      case ACTION.TURN_RIGHT: turnRight = true; break;
      case ACTION.STRAFE_LEFT: strafeLeft = true; break;
      case ACTION.STRAFE_RIGHT: strafeRight = true; break;
      case ACTION.RUN: runHeld = true; break;
      default: break;
    }
  }
  return Object.freeze({
    move: axis(forward, backward),
    strafe: axis(strafeRight, strafeLeft),
    turn: axis(turnRight, turnLeft),
    run: runHeld !== alwaysRun,
  });
}

/**
 * @typedef {Object} RunMode  objet gelé
 * @property {boolean} capsLock   dernier état connu de Verr Maj
 * @property {boolean} alwaysRun  « toujours courir » : on court sans tenir Maj
 */

/**
 * Mode de course initial : Verr Maj éteint, marche par défaut.
 * @returns {RunMode}
 */
export function createRunMode() {
  return Object.freeze({ capsLock: false, alwaysRun: false });
}

/**
 * Suit l'état réel de Verr Maj. Si l'état change, « toujours courir » prend cet état.
 * Sans changement (ou valeur non booléenne), le mode renvoyé est la même référence : une
 * bascule tactile n'est pas écrasée par une touche quelconque.
 * @param {RunMode} mode
 * @param {unknown} capsLock état lu sur l'événement (getModifierState('CapsLock'))
 * @returns {RunMode}
 * @throws {TypeError} mode non objet
 */
export function syncCapsLock(mode, capsLock) {
  assertRunMode(mode);
  if (typeof capsLock !== 'boolean' || capsLock === mode.capsLock) {
    return mode;
  }
  return Object.freeze({ capsLock, alwaysRun: capsLock });
}

/**
 * Bascule « toujours courir » (bouton tactile). L'état de Verr Maj est conservé.
 * @param {RunMode} mode
 * @returns {RunMode} nouveau mode gelé
 * @throws {TypeError} mode non objet
 */
export function toggleRunMode(mode) {
  assertRunMode(mode);
  return Object.freeze({ capsLock: mode.capsLock, alwaysRun: !mode.alwaysRun });
}

/**
 * @param {unknown} mode
 * @throws {TypeError} mode non objet
 */
function assertRunMode(mode) {
  if (mode === null || typeof mode !== 'object') {
    throw new TypeError('mode must be a RunMode');
  }
}

/**
 * @param {boolean} positive
 * @param {boolean} negative
 * @returns {-1|0|1}
 */
function axis(positive, negative) {
  if (positive === negative) return 0;
  return positive ? 1 : -1;
}
