import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTION, KEY_BINDINGS, actionForCode, computeIntent,
  createRunMode, syncCapsLock, toggleRunMode,
} from '../../src/game/input.js';

const EXPECTED_ACTION = {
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
  FIRE: 'fire',
};

const EXPECTED_BINDINGS = {
  ArrowUp: 'forward',
  KeyW: 'forward',
  ArrowDown: 'backward',
  KeyS: 'backward',
  ArrowLeft: 'turnLeft',
  KeyQ: 'turnLeft',
  ArrowRight: 'turnRight',
  KeyE: 'turnRight',
  KeyA: 'strafeLeft',
  KeyD: 'strafeRight',
  ShiftLeft: 'run',
  ShiftRight: 'run',
  Escape: 'exit',
  Tab: 'toggleMap',
  KeyP: 'pause',
  KeyX: 'toggleSound',
  Space: 'fire',
};

describe('ACTION et KEY_BINDINGS', () => {
  test('ACTION conforme au plan et gelé', () => {
    assert.deepEqual({ ...ACTION }, EXPECTED_ACTION);
    assert.ok(Object.isFrozen(ACTION));
  });

  test('KEY_BINDINGS conforme au plan et gelé', () => {
    assert.deepEqual({ ...KEY_BINDINGS }, EXPECTED_BINDINGS);
    assert.ok(Object.isFrozen(KEY_BINDINGS));
  });
});

describe('actionForCode', () => {
  for (const [code, action] of Object.entries(EXPECTED_BINDINGS)) {
    test(`${code} -> ${action}`, () => {
      assert.equal(actionForCode(code), action);
    });
  }

  test('codes inconnus -> null', () => {
    for (const code of ['KeyZ', 'Enter', 'KeyM', 'Semicolon', 'F5', '', undefined, null, 'keyw', 'w', 'toString', '__proto__', 'constructor']) {
      assert.equal(actionForCode(code), null, String(code));
    }
  });
});

describe('computeIntent', () => {
  const intent = (actions) => computeIntent(actions);

  test('vide -> {0, 0, 0, false}', () => {
    assert.deepEqual({ ...intent([]) }, { move: 0, strafe: 0, turn: 0, run: false });
    assert.deepEqual({ ...intent(new Set()) }, { move: 0, strafe: 0, turn: 0, run: false });
  });

  test('avancer seul -> move 1 ; reculer seul -> move -1', () => {
    assert.equal(intent(['forward']).move, 1);
    assert.equal(intent(['backward']).move, -1);
  });

  test('avancer + reculer -> move 0', () => {
    assert.equal(intent(['forward', 'backward']).move, 0);
  });

  test('tourner : droite 1, gauche -1, les deux 0', () => {
    assert.equal(intent(['turnRight']).turn, 1);
    assert.equal(intent(['turnLeft']).turn, -1);
    assert.equal(intent(['turnLeft', 'turnRight']).turn, 0);
  });

  test('pas de côté : droite 1, gauche -1, les deux 0', () => {
    assert.equal(intent(['strafeRight']).strafe, 1);
    assert.equal(intent(['strafeLeft']).strafe, -1);
    assert.equal(intent(['strafeLeft', 'strafeRight']).strafe, 0);
  });

  test('run', () => {
    assert.equal(intent(['run']).run, true);
    assert.equal(intent(['forward']).run, false);
  });

  test('fire ignoré : forme de l’Intent inchangée (plan version-tir §6.7)', () => {
    assert.deepEqual({ ...intent([ACTION.FIRE]) }, { move: 0, strafe: 0, turn: 0, run: false });
    assert.deepEqual({ ...intent(['forward', ACTION.FIRE]) }, { move: 1, strafe: 0, turn: 0, run: false });
    assert.deepEqual(Object.keys(intent([ACTION.FIRE])).sort(), ['move', 'run', 'strafe', 'turn']);
  });

  test('exit ignoré', () => {
    assert.deepEqual({ ...intent(['exit']) }, { move: 0, strafe: 0, turn: 0, run: false });
  });

  test('toggleMap ignoré (intention nulle)', () => {
    assert.deepEqual({ ...intent([ACTION.TOGGLE_MAP]) }, { move: 0, strafe: 0, turn: 0, run: false });
    assert.deepEqual({ ...intent(['forward', ACTION.TOGGLE_MAP]) }, { move: 1, strafe: 0, turn: 0, run: false });
  });

  test('pause ignoré (intention nulle, plan pause.md §6 cas 9)', () => {
    assert.equal(actionForCode('KeyP'), 'pause');
    assert.deepEqual({ ...intent([ACTION.PAUSE]) }, { move: 0, strafe: 0, turn: 0, run: false });
    assert.deepEqual({ ...intent(['forward', ACTION.PAUSE]) }, { move: 1, strafe: 0, turn: 0, run: false });
  });

  test('toggleSound ignoré (intention nulle, couper le son ne bouge pas le joueur)', () => {
    assert.equal(actionForCode('KeyX'), 'toggleSound');
    assert.deepEqual({ ...intent([ACTION.TOGGLE_SOUND]) }, { move: 0, strafe: 0, turn: 0, run: false });
    assert.deepEqual({ ...intent(['forward', ACTION.TOGGLE_SOUND]) }, { move: 1, strafe: 0, turn: 0, run: false });
  });

  test('combinaison complète', () => {
    assert.deepEqual(
      { ...intent(new Set(['forward', 'strafeLeft', 'turnRight', 'run'])) },
      { move: 1, strafe: -1, turn: 1, run: true },
    );
  });

  test('accepte un Set et un tableau, même résultat', () => {
    const list = ['backward', 'strafeRight', 'turnLeft'];
    assert.deepEqual({ ...intent(new Set(list)) }, { ...intent(list) });
  });

  test('actions inconnues ignorées', () => {
    assert.deepEqual({ ...intent(['jump', 'KeyW']) }, { move: 0, strafe: 0, turn: 0, run: false });
  });

  test('résultat gelé, entrée non modifiée', () => {
    const set = new Set(['forward']);
    const r = intent(set);
    assert.ok(Object.isFrozen(r));
    assert.deepEqual([...set], ['forward']);
  });

  test('chaîne de bout en bout : codes physiques -> intention', () => {
    const pressed = new Set(['KeyW', 'KeyA', 'ArrowRight', 'ShiftLeft'].map(actionForCode));
    assert.deepEqual({ ...computeIntent(pressed) }, { move: 1, strafe: -1, turn: 1, run: true });
  });
});

describe('toujours courir (T2, options.alwaysRun)', () => {
  test('KeyR non liée, et toggleRun (tactile) ignoré dans l\'intention', () => {
    assert.equal(actionForCode('KeyR'), null);
    assert.deepEqual({ ...computeIntent([ACTION.TOGGLE_RUN]) }, { move: 0, strafe: 0, turn: 0, run: false });
    assert.deepEqual({ ...computeIntent(['forward', ACTION.TOGGLE_RUN]) }, { move: 1, strafe: 0, turn: 0, run: false });
  });

  test('sans options : comportement actuel (Maj = course, rien sinon)', () => {
    assert.equal(computeIntent(['run']).run, true);
    assert.equal(computeIntent(['forward']).run, false);
    assert.equal(computeIntent(['forward'], {}).run, false);
    assert.equal(computeIntent(['run'], {}).run, true);
  });

  test('alwaysRun vrai : course sans Maj, marche avec Maj', () => {
    assert.equal(computeIntent(['forward'], { alwaysRun: true }).run, true);
    assert.equal(computeIntent([], { alwaysRun: true }).run, true);
    assert.equal(computeIntent(['run'], { alwaysRun: true }).run, false);
    assert.equal(computeIntent(['forward', 'run'], { alwaysRun: true }).run, false);
  });

  test('alwaysRun faux explicite = comportement par défaut', () => {
    assert.equal(computeIntent(['forward'], { alwaysRun: false }).run, false);
    assert.equal(computeIntent(['run'], { alwaysRun: false }).run, true);
  });

  test('alwaysRun non booléen traité comme faux', () => {
    for (const alwaysRun of [1, 'true', {}, [], null, undefined, 0, NaN]) {
      assert.equal(computeIntent(['forward'], { alwaysRun }).run, false, String(alwaysRun));
      assert.equal(computeIntent(['run'], { alwaysRun }).run, true, String(alwaysRun));
    }
  });

  test('options null ou non objet -> TypeError', () => {
    for (const options of [null, 1, 'x', true]) {
      assert.throws(() => computeIntent(['forward'], options), TypeError, String(options));
    }
  });

  test('toggleRun n\'influe pas sur move, strafe, turn', () => {
    const base = computeIntent(['forward', 'strafeLeft', 'turnRight'], { alwaysRun: true });
    const withToggle = computeIntent(['forward', 'strafeLeft', 'turnRight', ACTION.TOGGLE_RUN], { alwaysRun: true });
    assert.equal(withToggle.move, base.move);
    assert.equal(withToggle.strafe, base.strafe);
    assert.equal(withToggle.turn, base.turn);
    assert.equal(withToggle.run, base.run);
  });

  test('résultat gelé avec options', () => {
    assert.ok(Object.isFrozen(computeIntent(['forward'], { alwaysRun: true })));
  });
});

describe('toujours courir (T3) : Verr Maj et bascule tactile (createRunMode, syncCapsLock, toggleRunMode)', () => {
  test('createRunMode : Verr Maj éteint, marche par défaut, gelé', () => {
    const m = createRunMode();
    assert.deepEqual({ ...m }, { capsLock: false, alwaysRun: false });
    assert.ok(Object.isFrozen(m));
  });

  test('syncCapsLock : changement de Verr Maj -> alwaysRun suit, nouvel objet gelé', () => {
    const m0 = createRunMode();
    const on = syncCapsLock(m0, true);
    assert.notEqual(on, m0);
    assert.deepEqual({ ...on }, { capsLock: true, alwaysRun: true });
    assert.ok(Object.isFrozen(on));
    const off = syncCapsLock(on, false);
    assert.deepEqual({ ...off }, { capsLock: false, alwaysRun: false });
    assert.deepEqual({ ...m0 }, { capsLock: false, alwaysRun: false }, 'entrée non modifiée');
  });

  test('syncCapsLock : état identique -> même référence', () => {
    const m = createRunMode();
    assert.equal(syncCapsLock(m, false), m);
    const on = syncCapsLock(m, true);
    assert.equal(syncCapsLock(on, true), on);
  });

  test('syncCapsLock : valeur non booléenne -> même référence', () => {
    const m = createRunMode();
    for (const v of [undefined, null, 0, 1, 'true', {}, NaN]) {
      assert.equal(syncCapsLock(m, v), m, String(v));
    }
  });

  test('syncCapsLock : mode non objet -> TypeError', () => {
    for (const bad of [null, undefined, 1, 'x']) {
      assert.throws(() => syncCapsLock(bad, true), TypeError, String(bad));
    }
  });

  test('toggleRunMode : inverse alwaysRun, conserve capsLock, gelé', () => {
    const m0 = createRunMode();
    const m1 = toggleRunMode(m0);
    assert.deepEqual({ ...m1 }, { capsLock: false, alwaysRun: true });
    assert.ok(Object.isFrozen(m1));
    assert.deepEqual({ ...toggleRunMode(m1) }, { capsLock: false, alwaysRun: false });
    const onCaps = syncCapsLock(m0, true);
    assert.deepEqual({ ...toggleRunMode(onCaps) }, { capsLock: true, alwaysRun: false });
  });

  test('bascule tactile conservée quand Verr Maj n\'a pas changé', () => {
    let m = toggleRunMode(createRunMode());
    m = syncCapsLock(m, false);
    assert.equal(m.alwaysRun, true, 'touche sans changement de Verr Maj');
  });

  test('toggleRunMode : mode non objet -> TypeError', () => {
    for (const bad of [null, undefined, 1]) {
      assert.throws(() => toggleRunMode(bad), TypeError, String(bad));
    }
  });
});
