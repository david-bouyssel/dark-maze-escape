// Plan docs/design/version-tir.md §3.3 et §6.3 : module pur src/game/projectile.js.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  SHOT, createProjectile, pointBlankHit, stepProjectiles,
} from '../../src/game/projectile.js';
import { MOVEMENT } from '../../src/game/movement.js';
import { gridFromRows } from './fps-test-grids.js';

const EPS = 1e-9;
const LONG = gridFromRows(['#'.repeat(43), `#${'.'.repeat(41)}#`, '#'.repeat(43)]);
const NO_TARGETS = Object.freeze([]);

/** Boule gelée de test. */
function ball(x, y, angle = 0, age = 0) {
  return Object.freeze({ x, y, dx: Math.cos(angle), dy: Math.sin(angle), age });
}
const list = (...b) => Object.freeze(b);

describe('SHOT', () => {
  test('valeurs du plan, gelé', () => {
    assert.deepEqual({ ...SHOT }, {
      speed: 10, spawnOffset: 0.25, hitRadius: 0.45, maxLifetime: 3,
      maxSubstep: 0.2, maxProjectiles: 8, worldSize: 0.22,
    });
    assert.ok(Object.isFrozen(SHOT));
  });
});

describe('createProjectile', () => {
  test('part de player + (cos, sin) * spawnOffset, âge 0, gelée', () => {
    for (const angle of [0, Math.PI / 2, Math.PI, -Math.PI / 4, 2]) {
      const p = createProjectile({ x: 3.5, y: 1.5, angle });
      assert.ok(Object.isFrozen(p));
      assert.ok(Math.abs(p.x - (3.5 + Math.cos(angle) * SHOT.spawnOffset)) < EPS);
      assert.ok(Math.abs(p.y - (1.5 + Math.sin(angle) * SHOT.spawnOffset)) < EPS);
      assert.ok(Math.abs(Math.hypot(p.dx, p.dy) - 1) < EPS);
      assert.ok(Math.abs(p.dx - Math.cos(angle)) < EPS);
      assert.equal(p.age, 0);
      assert.deepEqual(Object.keys(p).sort(), ['age', 'dx', 'dy', 'x', 'y']);
    }
  });

  test('joueur mal formé -> TypeError', () => {
    for (const bad of [null, undefined, 1, {}, { x: 1, y: 1 }, { x: NaN, y: 1, angle: 0 },
      { x: 1, y: Infinity, angle: 0 }, { x: 1, y: 1, angle: '0' }]) {
      assert.throws(() => createProjectile(bad), TypeError);
    }
  });
});

describe('stepProjectiles : déplacement', () => {
  test('avance de speed * dt', () => {
    const r = stepProjectiles(list(ball(2, 1.5)), 0.05, LONG, NO_TARGETS);
    assert.equal(r.projectiles.length, 1);
    assert.ok(Math.abs(r.projectiles[0].x - (2 + SHOT.speed * 0.05)) < 1e-6);
    assert.ok(Math.abs(r.projectiles[0].y - 1.5) < EPS);
    assert.ok(Math.abs(r.projectiles[0].age - 0.05) < EPS);
    assert.deepEqual([...r.hits], []);
    assert.deepEqual([...r.walls], []);
  });

  test('dt borné à MOVEMENT.maxDt', () => {
    const r = stepProjectiles(list(ball(2, 1.5)), 5, LONG, NO_TARGETS);
    assert.ok(Math.abs(r.projectiles[0].x - (2 + SHOT.speed * MOVEMENT.maxDt)) < 1e-6);
  });

  test('entrées non modifiées, résultat gelé en profondeur', () => {
    const input = list(ball(2, 1.5));
    const r = stepProjectiles(input, 0.05, LONG, Object.freeze([{ slot: 0, x: 2.6, y: 1.5 }]));
    assert.equal(input[0].x, 2);
    assert.ok(Object.isFrozen(r));
    for (const k of ['projectiles', 'hits', 'walls']) {
      assert.ok(Object.isFrozen(r[k]), k);
      for (const e of r[k]) assert.ok(Object.isFrozen(e), k);
    }
  });

  test('liste vide -> résultat vide', () => {
    const r = stepProjectiles(list(), 0.05, LONG, NO_TARGETS);
    assert.equal(r.projectiles.length, 0);
    assert.equal(r.hits.length, 0);
    assert.equal(r.walls.length, 0);
  });
});

describe('stepProjectiles : murs', () => {
  test('arrêt au premier mur : boule retirée, impact dans walls', () => {
    const grid = gridFromRows(['#######', '#.....#', '#######']);
    const r = stepProjectiles(list(ball(5.6, 1.5)), 0.1, grid, NO_TARGETS);
    assert.equal(r.projectiles.length, 0);
    assert.equal(r.walls.length, 1);
    assert.equal(Math.floor(r.walls[0].x), 6, 'impact dans la tuile mur, pas au-delà');
  });

  test('ne traverse pas un coin de mur même avec dt maximal (sous-pas)', () => {
    // Le segment passe par le coin de la tuile mur (3, 1) puis finit sur le sol (3, 2).
    const grid = gridFromRows(['#######', '#..#..#', '#.....#', '#######']);
    const start = ball(2.95, 1.3, Math.PI / 4);
    const endX = 2.95 + Math.SQRT1_2 * SHOT.speed * MOVEMENT.maxDt;
    const endY = 1.3 + Math.SQRT1_2 * SHOT.speed * MOVEMENT.maxDt;
    assert.equal(grid.tiles[Math.floor(endY) * grid.width + Math.floor(endX)], 0, 'fin sur le sol');
    const r = stepProjectiles(list(start), MOVEMENT.maxDt, grid, NO_TARGETS);
    assert.equal(r.projectiles.length, 0);
    assert.equal(r.walls.length, 1);
  });

  test('mur d’une tuile : jamais de boule de l’autre côté', () => {
    const grid = gridFromRows(['#########', '#...#...#', '#########']);
    for (let x0 = 3.0; x0 < 4; x0 += 0.05) {
      const r = stepProjectiles(list(ball(x0, 1.5)), MOVEMENT.maxDt, grid, NO_TARGETS);
      assert.equal(r.projectiles.length, 0, `x0 = ${x0}`);
      for (const w of r.walls) assert.equal(Math.floor(w.x), 4);
    }
  });

  test('boule née dans un mur : retirée au premier pas', () => {
    const r = stepProjectiles(list(ball(0.5, 1.5, Math.PI)), 0.016, LONG, NO_TARGETS);
    assert.equal(r.projectiles.length, 0);
    const r2 = stepProjectiles(list(ball(0.9, 1.5, 0)), 0.001, LONG, NO_TARGETS);
    assert.equal(r2.projectiles.length, 0, 'même en sortant du mur');
  });
});

describe('stepProjectiles : durée de vie', () => {
  test('retirée à age >= maxLifetime', () => {
    const r = stepProjectiles(list(ball(2, 1.5, 0, SHOT.maxLifetime - 0.05)), 0.05, LONG, NO_TARGETS);
    assert.equal(r.projectiles.length, 0);
    assert.equal(r.hits.length, 0);
    const kept = stepProjectiles(list(ball(2, 1.5, 0, SHOT.maxLifetime - 0.1)), 0.05, LONG, NO_TARGETS);
    assert.equal(kept.projectiles.length, 1);
  });

  test('une boule tirée dans un très long couloir disparaît au plus tard après maxLifetime', () => {
    const grid = gridFromRows(['#'.repeat(70), `#${'.'.repeat(68)}#`, '#'.repeat(70)]);
    let p = list(ball(1.75, 1.5));
    let t = 0;
    while (p.length > 0 && t < 10) {
      p = stepProjectiles(p, 0.05, grid, NO_TARGETS).projectiles;
      t += 0.05;
    }
    assert.ok(t <= SHOT.maxLifetime + 0.05 + EPS, `t = ${t}`);
  });
});

describe('stepProjectiles : touches', () => {
  test('monstre sur la trajectoire : touche, boule retirée, position du monstre', () => {
    const targets = Object.freeze([{ slot: 1, x: 3, y: 1.5 }]);
    const r = stepProjectiles(list(ball(2, 1.5)), 0.1, LONG, targets);
    assert.deepEqual(r.hits.map((h) => ({ ...h })), [{ slot: 1, x: 3, y: 1.5 }]);
    assert.equal(r.projectiles.length, 0);
  });

  test('distance au segment : monstre « traversé » entre deux extrémités de sous-pas', () => {
    // Sous-pas de 0.2 : extrémités 3.95 et 4.15 ; monstre à 0.44 du segment, 0.451 des extrémités.
    const targets = Object.freeze([{ slot: 0, x: 4.05, y: 1.5 + 0.44 }]);
    const r = stepProjectiles(list(ball(3.75, 1.5)), 0.1, LONG, targets);
    assert.equal(r.hits.length, 1);
    assert.equal(r.hits[0].slot, 0);
  });

  test('hors de hitRadius : aucune touche', () => {
    const targets = Object.freeze([{ slot: 0, x: 4.05, y: 1.5 + SHOT.hitRadius + 0.01 }]);
    const r = stepProjectiles(list(ball(3.75, 1.5)), 0.1, LONG, targets);
    assert.equal(r.hits.length, 0);
    assert.equal(r.projectiles.length, 1);
  });

  test('monstre derrière la boule (hors segment) : aucune touche', () => {
    const r = stepProjectiles(list(ball(5, 1.5)), 0.05, LONG, Object.freeze([{ slot: 0, x: 4.4, y: 1.5 }]));
    assert.equal(r.hits.length, 0);
  });

  test('plusieurs monstres sur le segment : premier emplacement touché seulement', () => {
    const targets = Object.freeze([{ slot: 0, x: 3.5, y: 1.5 }, { slot: 2, x: 3.5, y: 1.5 }]);
    const r = stepProjectiles(list(ball(2.5, 1.5)), 0.1, LONG, targets);
    assert.deepEqual(r.hits.map((h) => h.slot), [0]);
  });

  test('un monstre touché au plus une fois par pas, même par deux boules', () => {
    const targets = Object.freeze([{ slot: 0, x: 3.5, y: 1.5 }]);
    const r = stepProjectiles(list(ball(2.5, 1.5), ball(2.6, 1.5)), 0.1, LONG, targets);
    assert.equal(r.hits.length, 1);
  });

  test('dt nul : aucune touche, boules inchangées', () => {
    const p = list(ball(2, 1.5));
    const r = stepProjectiles(p, 0, LONG, Object.freeze([{ slot: 0, x: 2.2, y: 1.5 }]));
    assert.equal(r.projectiles.length, 1);
    assert.equal(r.projectiles[0].x, 2);
    assert.equal(r.hits.length, 0);
  });
});

describe('stepProjectiles : erreurs', () => {
  test('projectiles, grille ou cibles mal formés -> TypeError', () => {
    const ok = list(ball(2, 1.5));
    for (const bad of [null, undefined, 'x', {}, [null], [{ x: 1 }]]) {
      assert.throws(() => stepProjectiles(bad, 0.05, LONG, NO_TARGETS), TypeError);
    }
    for (const bad of [null, {}, { width: 2, height: 2, tiles: new Uint8Array(3) }]) {
      assert.throws(() => stepProjectiles(ok, 0.05, bad, NO_TARGETS), TypeError);
    }
    for (const bad of [null, 'x', {}, [null], [{ x: 1, y: 1 }]]) {
      assert.throws(() => stepProjectiles(ok, 0.05, LONG, bad), TypeError);
    }
  });
});

test('imports : uniquement ../maze/grid.js ; ni DOM ni hasard', () => {
  const code = readFileSync(new URL('../../src/game/projectile.js', import.meta.url), 'utf8');
  const imports = [...code.matchAll(/^\s*import\b[^;]*?from\s+'([^']+)'/gm)].map((m) => m[1]);
  assert.deepEqual(imports, ['../maze/grid.js']);
  const bare = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(bare, /\b(document|window|navigator)\b|Math\.random|\bDate\b|performance/);
});

describe('pointBlankHit', () => {
  const player = { x: 5.5, y: 1.5, angle: 0 };
  for (const [label, dx, dy] of [
    ['sur le joueur', 0, 0], ['juste derrière', -0.15, 0], ['devant', 0.3, 0], ['de côté', 0.1, 0.4],
  ]) {
    test(`touche un monstre ${label}`, () => {
      const hit = pointBlankHit(player, [{ slot: 2, x: player.x + dx, y: player.y + dy }]);
      assert.equal(hit.slot, 2);
    });
  }
  test('rate un monstre loin ou loin derrière', () => {
    assert.equal(pointBlankHit(player, [{ slot: 0, x: 8.5, y: 1.5 }]), null);
    assert.equal(pointBlankHit(player, [{ slot: 0, x: 4.5, y: 1.5 }]), null);
  });
});
