// Tests de sécurité / robustesse de la vue FPS (testeur-securite) : entrées hostiles
// sur les fonctions pures appelées en boucle chaude, et absence d'emballement.
// Aucun DOM, aucun réseau, aléa déterministe (createRng du projet).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { isWallTile, toTileGrid, TILE } from '../../src/maze/grid.js';
import { generateMaze } from '../../src/maze/maze.js';
import { createRng } from '../../src/maze/random.js';
import { stepPlayer, MOVEMENT } from '../../src/game/movement.js';
import { createPlayer } from '../../src/game/player.js';
import { ACTION, KEY_BINDINGS, actionForCode, computeIntent, reconcileModifiers } from '../../src/game/input.js';
import { createGameLoop } from '../../src/game/loop.js';
import { castRays } from '../../src/render/raycaster.js';

const HOSTILE_VALUES = [
  undefined, null, true, false, 0, -0, 1, -1, 1.5, -1.5, NaN, Infinity, -Infinity,
  Number.MAX_SAFE_INTEGER, Number.MIN_SAFE_INTEGER, Number.MAX_VALUE, 2 ** 53 + 2,
  '', '1', '0', 'abc', '__proto__', [], [1], {}, { valueOf: () => 1 }, 1n, Symbol('s'),
  () => 0,
];

const realGrid = toTileGrid(generateMaze({ width: 8, height: 8, seed: 42 }));

const HOSTILE_GRIDS = [
  undefined, null, 0, 'grid', [], {},
  { width: 3, height: 3 },
  { width: 3, height: 3, tiles: null },
  { width: 3, height: 3, tiles: '000000000' },
  { width: 3, height: 3, tiles: {} },
  { width: 3, height: 3, tiles: new Uint8Array(0) },
  { width: 3, height: 3, tiles: new Uint8Array(2) },
  { width: -3, height: -3, tiles: new Uint8Array(9) },
  { width: 2.5, height: 2.5, tiles: new Uint8Array(9) },
  { width: NaN, height: NaN, tiles: new Uint8Array(9) },
  { width: Infinity, height: Infinity, tiles: new Uint8Array(9) },
  { width: '3', height: '3', tiles: new Uint8Array(9) },
  { width: 3, height: 3, tiles: [0, 0, 0, 0, 0, 0, 0, 0, 0] },
  Object.create(null),
  realGrid,
];

describe('isWallTile : entrées hostiles', () => {
  test('ne lève jamais et renvoie toujours un booléen (grilles x coordonnées hostiles)', () => {
    let calls = 0;
    for (const grid of HOSTILE_GRIDS) {
      for (const tx of HOSTILE_VALUES) {
        for (const ty of HOSTILE_VALUES) {
          let result;
          assert.doesNotThrow(() => {
            result = isWallTile(grid, tx, ty);
          }, `isWallTile grille #${HOSTILE_GRIDS.indexOf(grid)}, ${typeof tx}, ${typeof ty}`);
          assert.equal(typeof result, 'boolean');
          calls += 1;
        }
      }
    }
    assert.ok(calls > 10000);
  });

  test('coordonnée non entière (types non numériques compris) -> mur (monde fermé)', () => {
    for (const v of HOSTILE_VALUES) {
      if (typeof v === 'number' && Number.isInteger(v)) continue;
      assert.equal(isWallTile(realGrid, v, 1), true, `tx=${String(v)}`);
      assert.equal(isWallTile(realGrid, 1, v), true, `ty=${String(v)}`);
    }
  });

  test('hors grille et grille mal formée -> mur, jamais de lecture hors tableau prise pour du sol', () => {
    assert.equal(isWallTile(realGrid, -1, 1), true);
    assert.equal(isWallTile(realGrid, realGrid.width, 1), true);
    assert.equal(isWallTile(realGrid, 1, realGrid.height), true);
    assert.equal(isWallTile(realGrid, Number.MAX_SAFE_INTEGER, 1), true);
    // tiles plus court que width*height : l'index manquant ne doit pas devenir du sol.
    const short = { width: 3, height: 3, tiles: new Uint8Array(4) };
    assert.equal(isWallTile(short, 2, 2), true);
    // Dimensions non numériques : aucune tuile considérée comme sol.
    for (const grid of HOSTILE_GRIDS.slice(0, 12)) {
      assert.equal(isWallTile(grid, 1, 1), true, `grille ${JSON.stringify(grid)}`);
    }
  });

  test('cohérence avec tiles sur une vraie grille (pas de faux sol)', () => {
    for (let ty = 0; ty < realGrid.height; ty++) {
      for (let tx = 0; tx < realGrid.width; tx++) {
        const expected = realGrid.tiles[ty * realGrid.width + tx] !== TILE.FLOOR;
        assert.equal(isWallTile(realGrid, tx, ty), expected);
      }
    }
  });
});

describe('déplacement : pas de sortie du monde ni de traversée de mur', () => {
  test('dt énorme ou hostile : déplacement borné par walkSpeed * runFactor * maxDt', () => {
    const start = createPlayer(realGrid);
    const intent = computeIntent(['forward', 'strafeRight', 'run']);
    const bound = MOVEMENT.walkSpeed * MOVEMENT.runFactor * MOVEMENT.maxDt + 1e-9;
    for (const dt of [1e9, Infinity, -Infinity, NaN, -1, '10', null, undefined, {}]) {
      const next = stepPlayer(start, intent, dt, realGrid);
      assert.ok(Math.hypot(next.x - start.x, next.y - start.y) <= bound, `dt=${String(dt)}`);
      assert.ok(Number.isFinite(next.x) && Number.isFinite(next.y) && Number.isFinite(next.angle));
    }
  });

  test('intention hostile (axes non {-1,0,1}) : aucun mouvement amplifié', () => {
    const start = createPlayer(realGrid);
    const hostile = { move: 1e9, strafe: Infinity, turn: NaN, run: 'yes' };
    const next = stepPlayer(start, hostile, 0.05, realGrid);
    assert.deepEqual({ ...next }, { ...start });
  });

  test('marche aléatoire longue : le joueur reste toujours sur une tuile sol de la grille', () => {
    const rng = createRng(1234);
    const actionsPool = ['forward', 'backward', 'turnLeft', 'turnRight', 'strafeLeft', 'strafeRight', 'run'];
    let player = createPlayer(realGrid);
    for (let i = 0; i < 20000; i++) {
      const pressed = actionsPool.filter(() => rng() < 0.4);
      const dt = rng() < 0.01 ? 5 : rng() * 0.05;
      player = stepPlayer(player, computeIntent(pressed), dt, realGrid);
      const tx = Math.floor(player.x);
      const ty = Math.floor(player.y);
      assert.equal(isWallTile(realGrid, tx, ty), false, `itération ${i} : joueur dans un mur (${player.x}, ${player.y})`);
    }
  });
});

describe('raycaster : terminaison garantie', () => {
  test('grille entièrement ouverte : les rayons s\'arrêtent (hors grille = mur), distances finies', () => {
    const open = { width: 40, height: 40, tiles: new Uint8Array(1600).fill(TILE.FLOOR) };
    const hits = castRays(open, { x: 20.5, y: 20.5, angle: 0.3 }, 400);
    assert.equal(hits.length, 400);
    for (const h of hits) assert.ok(Number.isFinite(h.distance) && h.distance > 0);
  });

  test('grille déclarée immense mais tiles vide : arrêt immédiat, pas de boucle', () => {
    const huge = { width: 1e9, height: 1e9, tiles: new Uint8Array(0) };
    const before = process.hrtime.bigint();
    const hits = castRays(huge, { x: 5.5, y: 5.5, angle: 1 }, 200);
    const elapsedMs = Number(process.hrtime.bigint() - before) / 1e6;
    assert.equal(hits.length, 200);
    assert.ok(elapsedMs < 1000, `castRays trop lent : ${elapsedMs} ms`);
  });

  test('joueur hors grille ou à coordonnées extrêmes : pas d\'exception ni de NaN', () => {
    for (const [x, y] of [[-100.5, -100.5], [1e12, 3.5], [3.5, -1e12], [1e300, 1e300]]) {
      const hits = castRays(realGrid, { x, y, angle: 2 }, 50);
      for (const h of hits) {
        assert.ok(Number.isFinite(h.distance));
        assert.ok(h.wallX >= 0 && h.wallX < 1);
      }
    }
  });
});

describe('clavier : table de liaisons non contournable', () => {
  test('codes hostiles (prototype, non chaînes) -> null', () => {
    for (const code of ['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'valueOf', '', 'keyw', ...HOSTILE_VALUES]) {
      assert.equal(actionForCode(code), null, `code=${String(code)}`);
    }
  });

  test('touches navigateur essentielles jamais liées (Tab, F5, F11, F12, Meta...)', () => {
    for (const code of ['KeyM', 'Semicolon', 'F5', 'F11', 'F12', 'MetaLeft', 'MetaRight', 'Enter', 'KeyL', 'KeyT', 'KeyN', 'Backspace', 'PageUp', 'PageDown', 'Home', 'End']) {
      assert.equal(actionForCode(code), null, code);
    }
  });

  test('Ctrl : seule liaison au tir, liée à FIRE et à rien d\'autre ; table gelée', () => {
    assert.equal(actionForCode('ControlLeft'), ACTION.FIRE);
    assert.equal(actionForCode('Space'), null);
    const fireCodes = Object.keys(KEY_BINDINGS).filter((code) => KEY_BINDINGS[code] === ACTION.FIRE);
    assert.deepEqual(fireCodes, ['ControlLeft', 'ControlRight']);
    assert.ok(Object.isFrozen(KEY_BINDINGS));
    assert.ok(Object.isFrozen(ACTION));
    assert.throws(() => { 'use strict'; KEY_BINDINGS.Enter = ACTION.FIRE; }, TypeError);
    assert.equal(actionForCode('Enter'), null);
  });

  test('FIRE n\'influe jamais sur le déplacement (computeIntent)', () => {
    const idle = computeIntent([]);
    assert.deepEqual(computeIntent([ACTION.FIRE]), idle);
    assert.deepEqual(computeIntent([ACTION.FIRE], { alwaysRun: true }), computeIntent([], { alwaysRun: true }));
  });
});

describe('boucle de jeu : pas d\'emballement', () => {
  function fakeScheduler() {
    const queue = new Map();
    let nextId = 1;
    return {
      queue,
      requestFrame(cb) {
        const id = nextId++;
        queue.set(id, cb);
        return id;
      },
      cancelFrame(id) {
        queue.delete(id);
      },
      runOne(t) {
        const [[id, cb]] = queue;
        queue.delete(id);
        cb(t);
      },
    };
  }

  test('au plus une image en attente, malgré start répétés et horodatages hostiles', () => {
    const s = fakeScheduler();
    let updates = 0;
    const loop = createGameLoop({
      update(dt) {
        updates += 1;
        assert.ok(Number.isFinite(dt) && dt >= 0, `dt=${dt}`);
      },
      render() {},
      requestFrame: s.requestFrame,
      cancelFrame: s.cancelFrame,
    });
    for (let i = 0; i < 100; i++) loop.start();
    assert.equal(s.queue.size, 1);
    for (const t of [0, NaN, -1e9, Infinity, 16, -Infinity, 1e300, 32, undefined, 'x']) {
      s.runOne(t);
      assert.equal(s.queue.size, 1, 'une seule image replanifiée par image');
    }
    assert.equal(updates, 10);
    loop.stop();
    assert.equal(s.queue.size, 0);
  });

  test('stop/start depuis update : jamais deux chaînes d\'images concurrentes', () => {
    const s = fakeScheduler();
    let loop;
    loop = createGameLoop({
      update() {
        loop.stop();
        loop.start();
        loop.start();
      },
      render() {},
      requestFrame: s.requestFrame,
      cancelFrame: s.cancelFrame,
    });
    loop.start();
    for (let i = 0; i < 50; i++) {
      s.runOne(i * 16);
      assert.equal(s.queue.size, 1);
    }
    loop.stop();
    assert.equal(s.queue.size, 0);
  });

  test('callback périmé (après stop) : aucun update ni replanification', () => {
    const s = fakeScheduler();
    let updates = 0;
    const loop = createGameLoop({
      update() { updates += 1; },
      render() {},
      requestFrame: s.requestFrame,
      cancelFrame: () => {}, // annulation ignorée : le callback périmé sera quand même appelé
    });
    loop.start();
    loop.stop();
    s.runOne(16);
    assert.equal(updates, 0);
    assert.equal(s.queue.size, 0);
  });
});

describe('sécurité : reconcileModifiers / STRAFE_MOD (entrées hostiles)', () => {
  test('modifiers non objet ou pressedActions non itérable : TypeError', () => {
    for (const m of [undefined, null, 0, 'altKey', true, 1n, Symbol('s')]) {
      assert.throws(() => reconcileModifiers([], m), TypeError, String(typeof m));
    }
    for (const a of [undefined, null, 0, 1n, true, {}, { [Symbol.iterator]: 1 }]) {
      assert.throws(() => reconcileModifiers(a, {}), TypeError);
    }
  });

  test('seul true strict compte ; jamais d\'ajout de FIRE ; résultat gelé', () => {
    for (const v of HOSTILE_VALUES.filter((x) => x !== true)) {
      const r = reconcileModifiers([ACTION.FIRE], { altKey: v, ctrlKey: v });
      assert.deepEqual(r.add, [], 'rien ajouté');
      assert.deepEqual(r.remove, [ACTION.FIRE]);
    }
    const r = reconcileModifiers([], { altKey: true, ctrlKey: true });
    assert.deepEqual(r.add, [ACTION.STRAFE_MOD]);
    assert.ok(!r.add.includes(ACTION.FIRE) && Object.isFrozen(r) && Object.isFrozen(r.add) && Object.isFrozen(r.remove));
  });

  test('getters piégeux / prototype pollué : pas d\'exception ni de FIRE', () => {
    const evil = { get altKey() { return true; }, ctrlKey: true };
    assert.deepEqual(reconcileModifiers([], evil).add, [ACTION.STRAFE_MOD]);
    assert.deepEqual(reconcileModifiers(new Set([ACTION.FIRE]), Object.create({ ctrlKey: true })).remove, []);
    assert.doesNotThrow(() => reconcileModifiers(['__proto__', 42, null, ACTION.RUN], { __proto__: null }));
  });

  test('Alt/Ctrl bloqués : un événement sans modificateur les retire', () => {
    const held = new Set([ACTION.STRAFE_MOD, ACTION.FIRE, ACTION.FORWARD]);
    const { remove } = reconcileModifiers(held, { altKey: false, ctrlKey: false });
    assert.deepEqual([...remove].sort(), [ACTION.FIRE, ACTION.STRAFE_MOD].sort());
  });

  test('touches de jeu : table gelée sans lettres ni Espace ; codes non chaînes ignorés', () => {
    for (const c of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'Space', 'MetaLeft', 'F5', 'KeyR', 'KeyW ']) {
      assert.equal(actionForCode(c), null, c);
    }
    for (const c of HOSTILE_VALUES.filter((x) => typeof x !== 'string')) assert.equal(actionForCode(c), null);
    for (const c of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) assert.equal(actionForCode(c), null);
    assert.ok(Object.isFrozen(KEY_BINDINGS));
  });

  test('computeIntent : STRAFE_MOD avec actions hostiles reste borné', () => {
    const i = computeIntent([ACTION.STRAFE_MOD, ACTION.TURN_LEFT, ACTION.TURN_RIGHT, null, 7, {}, '__proto__']);
    assert.deepEqual({ m: i.move, s: i.strafe, t: i.turn }, { m: 0, s: 0, t: 0 });
    assert.equal(computeIntent([ACTION.STRAFE_MOD]).turn, 0);
    assert.equal(computeIntent([ACTION.STRAFE_MOD, ACTION.TURN_LEFT]).strafe, -1);
  });
});
