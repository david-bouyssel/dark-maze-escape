// Replay de la partie gagnée (plan docs/design/replay-victoire.md §3 et §6) :
// enregistrement borné, instantané, lecture interpolée, conversion tuiles -> cellules,
// pureté du module, option replay de drawMaze.
// Les états de lecture ne sont jamais recopiés par spread : on passe toujours par les
// fonctions du module (état gelé, champs internes possibles).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  REPLAY,
  createReplayRecording,
  recordReplaySample,
  finishReplay,
  replaySampleAt,
  replayTrail,
  recordReplayExplosion,
  replayExplosionsAt,
  createReplayPlayback,
  stepReplayPlayback,
  togglePlayback,
  cycleSpeed,
  tileToCellPoint,
} from '../../src/game/replay.js';
import { drawMaze } from '../../src/render/canvas-renderer.js';
import { generateMaze } from '../../src/maze/maze.js';
import { toTileGrid } from '../../src/maze/grid.js';
import { findExit } from '../../src/game/exit.js';

const TWO_PI = 2 * Math.PI;
const near = (a, b, eps = 1e-4, msg) => assert.ok(Math.abs(a - b) <= eps, msg ?? `${a} != ${b}`);
const P = (x, y, angle = 0) => ({ x, y, angle });
const M = (x, y) => ({ x, y });

/** Enregistre n échantillons réguliers : joueur (i, 2i), monstre (10 + i, 20 + i). */
function regular(n, options) {
  const rec = createReplayRecording(options);
  for (let i = 0; i < n; i += 1) {
    recordReplaySample(rec, i * rec.interval, P(i, 2 * i, 0), M(10 + i, 20 + i));
  }
  return rec;
}

describe('REPLAY', () => {
  test('constantes du plan, gelées', () => {
    assert.equal(REPLAY.sampleInterval, 0.1);
    assert.equal(REPLAY.maxSamples, 18000);
    assert.deepEqual([...REPLAY.speeds], [1, 2, 4]);
    assert.equal(REPLAY.stride, 5);
    assert.ok(Object.isFrozen(REPLAY));
    assert.ok(Object.isFrozen(REPLAY.speeds));
  });
});

describe('createReplayRecording', () => {
  test('vide, tampon de maxSamples * stride Float32', () => {
    const rec = createReplayRecording();
    assert.equal(rec.count, 0);
    assert.equal(rec.interval, REPLAY.sampleInterval);
    assert.ok(rec.data instanceof Float32Array);
    assert.equal(rec.data.length, REPLAY.maxSamples * REPLAY.stride);
    assert.equal(rec.data.byteLength, 18000 * 5 * 4);
  });

  test('options : interval et maxSamples personnalisés', () => {
    const rec = createReplayRecording({ interval: 0.5, maxSamples: 4 });
    assert.equal(rec.interval, 0.5);
    assert.equal(rec.data.length, 4 * REPLAY.stride);
  });

  test('options invalides -> erreurs', () => {
    for (const bad of [null, 5, 'x']) {
      assert.throws(() => createReplayRecording(bad), TypeError, String(bad));
    }
    for (const bad of [{ interval: '1' }, { maxSamples: '10' }]) {
      assert.throws(() => createReplayRecording(bad), TypeError, JSON.stringify(bad));
    }
    for (const bad of [{ interval: 0 }, { interval: -1 }, { interval: NaN }, { interval: Infinity },
      { maxSamples: 1 }, { maxSamples: 2.5 }, { maxSamples: 0 }, { maxSamples: -4 }]) {
      assert.throws(() => createReplayRecording(bad), RangeError, JSON.stringify(bad));
    }
  });
});

describe('recordReplaySample', () => {
  test('rythme : pas d\'échantillon avant interval, puis un par interval', () => {
    const rec = createReplayRecording();
    recordReplaySample(rec, 0, P(1.5, 1.5), M(5, 5));
    assert.equal(rec.count, 1);
    recordReplaySample(rec, 0.05, P(1.6, 1.5), M(5, 5));
    assert.equal(rec.count, 1, 'avant interval : ignoré');
    recordReplaySample(rec, 0.1, P(1.7, 1.5), M(5, 5));
    assert.equal(rec.count, 2);
    recordReplaySample(rec, 0.12, P(1.8, 1.5), M(5, 5));
    assert.equal(rec.count, 2);
    recordReplaySample(rec, 0.2, P(1.9, 1.5), M(5, 5));
    assert.equal(rec.count, 3);
    near(rec.data[2 * REPLAY.stride], 1.9);
  });

  test('force : échantillon ajouté même avant interval', () => {
    const rec = createReplayRecording();
    recordReplaySample(rec, 0, P(1.5, 1.5), M(5, 5), { force: true });
    recordReplaySample(rec, 0.03, P(2.5, 1.5, 1), M(6, 7), { force: true });
    assert.equal(rec.count, 2);
    const s = REPLAY.stride;
    near(rec.data[s], 2.5);
    near(rec.data[s + 2], 1);
    near(rec.data[s + 3], 6);
    near(rec.data[s + 4], 7);
  });

  test('valeurs non finies : échantillon ignoré, sans exception', () => {
    const rec = createReplayRecording();
    recordReplaySample(rec, 0, P(1.5, 1.5), M(5, 5));
    for (const [t, p, m] of [
      [0.1, P(NaN, 1), M(1, 1)], [0.1, P(1, Infinity), M(1, 1)], [0.1, P(1, 1, NaN), M(1, 1)],
      [0.1, P(1, 1), M(NaN, 1)], [0.1, P(1, 1), M(1, -Infinity)], [NaN, P(1, 1), M(1, 1)],
    ]) {
      assert.doesNotThrow(() => recordReplaySample(rec, t, p, m, { force: true }));
    }
    assert.equal(rec.count, 1);
    for (const v of rec.data.subarray(0, REPLAY.stride)) assert.ok(Number.isFinite(v));
  });

  test('enregistrement mal formé -> TypeError', () => {
    for (const bad of [null, undefined, {}, { count: 0, interval: 0.1, data: [] }]) {
      assert.throws(() => recordReplaySample(bad, 0, P(1, 1), M(1, 1)), TypeError);
    }
  });

  test('compaction à maxSamples : count / 2, interval * 2, premier et dernier conservés', () => {
    const max = 10;
    const rec = regular(max, { maxSamples: max });
    assert.equal(rec.count, max);
    const buffer = rec.data;
    // Nouvel échantillon au rythme doublé : plein -> compaction puis ajout.
    recordReplaySample(rec, max * 0.1 + 0.1, P(99, 98, 0), M(97, 96));
    assert.equal(rec.data, buffer, 'mémoire constante : même tampon');
    near(rec.interval, 0.2, 1e-9);
    assert.equal(rec.count, max / 2 + 1);
    near(rec.data[0], 0, 1e-6, 'premier échantillon conservé');
    near(rec.data[1], 0, 1e-6);
    const last = (rec.count - 1) * REPLAY.stride;
    near(rec.data[last], 99, 1e-6, 'dernier échantillon = celui ajouté');
    near(rec.data[last + 3], 97, 1e-6);
    // Les échantillons gardés sont un sur deux (0, 2, 4...).
    near(rec.data[REPLAY.stride], 2, 1e-6);
  });

  test('mémoire bornée : des heures de jeu, tampon unique, count <= maxSamples', () => {
    const rec = createReplayRecording({ maxSamples: 64 });
    const buffer = rec.data;
    for (let i = 0; i < 20000; i += 1) {
      recordReplaySample(rec, i * 0.1, P(i % 7, i % 5), M(1, 1));
      assert.ok(rec.count <= 64);
    }
    assert.equal(rec.data, buffer);
    assert.equal(rec.data.length, 64 * REPLAY.stride);
    assert.ok(rec.interval > 0.1);
  });
});

describe('finishReplay', () => {
  test('instantané gelé, copie indépendante, duration = dernier instant', () => {
    const rec = createReplayRecording();
    recordReplaySample(rec, 0, P(1.5, 1.5), M(5, 5), { force: true });
    recordReplaySample(rec, 0.1, P(2, 1.5), M(5, 6));
    recordReplaySample(rec, 0.15, P(2.2, 1.5), M(5, 6.5), { force: true });
    const replay = finishReplay(rec);
    assert.ok(Object.isFrozen(replay));
    assert.equal(replay.count, 3);
    assert.equal(replay.interval, rec.interval);
    near(replay.duration, 0.15, 1e-9);
    assert.ok(replay.samples instanceof Float32Array);
    assert.equal(replay.samples.length, 3 * REPLAY.stride);
    assert.notEqual(replay.samples.buffer, rec.data.buffer);
    const before = Array.from(replay.samples);
    rec.data.fill(42);
    recordReplaySample(rec, 5, P(9, 9), M(9, 9), { force: true });
    assert.deepEqual(Array.from(replay.samples), before);
    assert.equal(replay.count, 3);
  });

  test('enregistrement vide : duration 0 ; mal formé -> TypeError', () => {
    assert.equal(finishReplay(createReplayRecording()).duration, 0);
    assert.throws(() => finishReplay(null), TypeError);
    assert.throws(() => finishReplay({}), TypeError);
  });
});

describe('replaySampleAt', () => {
  const rec = createReplayRecording();
  recordReplaySample(rec, 0, P(1, 2, 0), M(10, 20));
  recordReplaySample(rec, 0.1, P(2, 4, 1), M(11, 22));
  recordReplaySample(rec, 0.2, P(4, 4, 2), M(13, 22));
  const replay = finishReplay(rec);

  test('bornes : t < 0 -> début, t > durée -> fin', () => {
    for (const t of [-5, 0, -Infinity, NaN]) {
      const s = replaySampleAt(replay, t);
      near(s.player.x, 1); near(s.player.y, 2); near(s.monster.x, 10); near(s.monster.y, 20);
    }
    for (const t of [0.2, 0.5, 100, Infinity]) {
      const s = replaySampleAt(replay, t);
      near(s.player.x, 4); near(s.player.y, 4); near(s.player.angle, 2); near(s.monster.x, 13);
    }
  });

  test('interpolation linéaire, résultat gelé, index', () => {
    const s = replaySampleAt(replay, 0.05);
    assert.ok(Object.isFrozen(s));
    assert.ok(Object.isFrozen(s.player));
    assert.ok(Object.isFrozen(s.monster));
    near(s.player.x, 1.5); near(s.player.y, 3); near(s.player.angle, 0.5);
    near(s.monster.x, 10.5); near(s.monster.y, 21);
    assert.equal(s.index, 0);
    const s2 = replaySampleAt(replay, 0.15);
    near(s2.player.x, 3);
    near(s2.monster.x, 12);
    assert.equal(s2.index, 1);
  });

  test('angle autour de 0 / 2π : plus court arc', () => {
    const r = createReplayRecording();
    recordReplaySample(r, 0, P(1, 1, TWO_PI - 0.2), M(1, 1));
    recordReplaySample(r, 0.1, P(1, 1, 0.2), M(1, 1));
    const mid = replaySampleAt(finishReplay(r), 0.05).player.angle;
    const wrapped = Math.min(Math.abs(mid), Math.abs(mid - TWO_PI));
    near(wrapped, 0, 1e-4, `angle ${mid} : attendu ~0 (pas ~π)`);
    const quarter = replaySampleAt(finishReplay(r), 0.025).player.angle;
    near(Math.atan2(Math.sin(quarter), Math.cos(quarter)), -0.1, 1e-4);
  });

  test('replay à 1 échantillon : toujours cet échantillon', () => {
    const r = createReplayRecording();
    recordReplaySample(r, 0, P(3, 4, 1), M(5, 6));
    const one = finishReplay(r);
    for (const t of [0, 1, -1]) {
      const s = replaySampleAt(one, t);
      near(s.player.x, 3); near(s.player.y, 4); near(s.monster.x, 5); near(s.monster.y, 6);
    }
  });

  test('replay vide ou mal formé -> TypeError', () => {
    assert.throws(() => replaySampleAt(finishReplay(createReplayRecording()), 0), TypeError);
    assert.throws(() => replaySampleAt(null, 0), TypeError);
  });
});

describe('replayTrail', () => {
  const replay = finishReplay(regular(6));

  test('nombre de points et dernier point = position interpolée', () => {
    for (const t of [0, 0.05, 0.25, 0.5, 10]) {
      const trail = replayTrail(replay, t);
      assert.ok(trail instanceof Float32Array);
      assert.equal(trail.length % 2, 0);
      assert.ok(trail.length / 2 <= replay.count + 1, `t=${t}`);
      const s = replaySampleAt(replay, t);
      near(trail[trail.length - 2], s.player.x);
      near(trail[trail.length - 1], s.player.y);
      near(trail[0], 0); near(trail[1], 0);
    }
    assert.equal(replayTrail(replay, 0.25).length / 2, 4, '3 échantillons passés + position courante');
  });
});

describe('lecture', () => {
  test('createReplayPlayback : ×1, depuis 0, en lecture, gelé', () => {
    const pb = createReplayPlayback();
    assert.equal(pb.time, 0);
    assert.equal(pb.speedIndex, 0);
    assert.equal(pb.playing, true);
    assert.ok(Object.isFrozen(pb));
  });

  test('stepReplayPlayback : vitesses ×1 / ×2 / ×4, état gelé et nouveau', () => {
    let pb = createReplayPlayback();
    const next = stepReplayPlayback(pb, 0.05, 10);
    assert.notEqual(next, pb);
    assert.ok(Object.isFrozen(next));
    near(next.time, 0.05);
    pb = cycleSpeed(pb);
    near(stepReplayPlayback(pb, 0.05, 10).time, 0.1);
    pb = cycleSpeed(pb);
    near(stepReplayPlayback(pb, 0.05, 10).time, 0.2);
  });

  test('dt borné à 0..0,1 ; négatif ou non fini sans effet', () => {
    const pb = createReplayPlayback();
    near(stepReplayPlayback(pb, 5, 10).time, 0.1);
    for (const dt of [-1, NaN, 0]) {
      assert.equal(stepReplayPlayback(pb, dt, 10).time, 0, String(dt));
    }
  });

  test('fin : time = duration, playing passe à faux ; pause : time inchangé', () => {
    let pb = createReplayPlayback();
    for (let i = 0; i < 20; i += 1) pb = stepReplayPlayback(pb, 0.1, 0.35);
    near(pb.time, 0.35);
    assert.equal(pb.playing, false);
    const paused = togglePlayback(stepReplayPlayback(createReplayPlayback(), 0.1, 1));
    assert.equal(paused.playing, false);
    near(stepReplayPlayback(paused, 0.1, 1).time, 0.1);
  });

  test('togglePlayback : lecture <-> pause ; à la fin repart de 0', () => {
    let pb = stepReplayPlayback(createReplayPlayback(), 0.1, 1);
    pb = togglePlayback(pb);
    assert.equal(pb.playing, false);
    near(pb.time, 0.1);
    pb = togglePlayback(pb);
    assert.equal(pb.playing, true);
    near(pb.time, 0.1);
    let end = createReplayPlayback();
    for (let i = 0; i < 5; i += 1) end = stepReplayPlayback(end, 0.1, 0.2);
    assert.equal(end.playing, false);
    const again = togglePlayback(end);
    assert.equal(again.playing, true);
    assert.equal(again.time, 0);
    assert.ok(Object.isFrozen(again));
  });

  test('cycleSpeed : 1 -> 2 -> 4 -> 1, temps et lecture conservés', () => {
    let pb = stepReplayPlayback(createReplayPlayback(), 0.1, 1);
    const seen = [];
    for (let i = 0; i < 4; i += 1) {
      seen.push(REPLAY.speeds[pb.speedIndex]);
      pb = cycleSpeed(pb);
      near(pb.time, 0.1);
      assert.equal(pb.playing, true);
      assert.ok(Object.isFrozen(pb));
    }
    assert.deepEqual(seen, [1, 2, 4, 1]);
  });
});

describe('tileToCellPoint', () => {
  test('départ (1,5 ; 1,5) -> (0,5 ; 0,5), gelé', () => {
    const p = tileToCellPoint({ x: 1.5, y: 1.5 });
    assert.deepEqual({ ...p }, { x: 0.5, y: 0.5 });
    assert.ok(Object.isFrozen(p));
  });

  test('sortie : centre de sa tuile -> centre de sa cellule', () => {
    for (const [w, h, seed] of [[4, 4, 1], [8, 6, 42], [12, 12, 7]]) {
      const exit = findExit(toTileGrid(generateMaze({ width: w, height: h, seed })));
      const p = tileToCellPoint({ x: exit.tx + 0.5, y: exit.ty + 0.5 });
      near(p.x, exit.cellX + 0.5, 1e-9);
      near(p.y, exit.cellY + 0.5, 1e-9);
    }
  });
});

describe('Chasse : N monstres et explosions (plan version-tir §3.7)', () => {
  test('foulée 5 par défaut (Fuite inchangée) ; monsterSlots = 3 -> 9', () => {
    const def = createReplayRecording();
    assert.equal(def.stride, 5);
    assert.equal(def.stride, REPLAY.stride);
    assert.equal(def.monsterSlots, 1);
    assert.equal(def.data.length, REPLAY.maxSamples * 5);
    const three = createReplayRecording({ monsterSlots: 3 });
    assert.equal(three.stride, 3 + 2 * 3);
    assert.equal(three.monsterSlots, 3);
    assert.equal(three.data.length, REPLAY.maxSamples * 9);
    assert.equal(REPLAY.maxExplosions, 256);
  });

  test('monsterSlots invalide -> erreur', () => {
    for (const monsterSlots of [0, -1, 1.5, NaN]) {
      assert.throws(() => createReplayRecording({ monsterSlots }), RangeError, String(monsterSlots));
    }
    assert.throws(() => createReplayRecording({ monsterSlots: '3' }), (e) => e instanceof TypeError || e instanceof RangeError);
  });

  test('Fuite : objet { x, y } -> monsters [monstre], monster = monsters[0]', () => {
    const rep = finishReplay(regular(3));
    const s = replaySampleAt(rep, rep.duration);
    assert.equal(s.monsters.length, 1);
    assert.deepEqual({ ...s.monster }, { ...s.monsters[0] });
    near(s.monster.x, 12);
    near(s.monster.y, 22);
  });

  test('monsterSlots = 3 : trois monstres relus, null -> absent (NaN)', () => {
    const rec = createReplayRecording({ monsterSlots: 3 });
    recordReplaySample(rec, 0, P(1, 1), [M(5, 5), null, M(9, 9)]);
    recordReplaySample(rec, 0.1, P(1.1, 1), [M(5.1, 5), null, M(9, 9.1)]);
    const rep = finishReplay(rec);
    assert.equal(rep.monsterSlots, 3);
    assert.equal(rep.stride, 9);
    const s0 = replaySampleAt(rep, 0);
    assert.equal(s0.monsters.length, 3);
    near(s0.monsters[0].x, 5);
    assert.equal(s0.monsters[1], null);
    near(s0.monsters[2].y, 9);
    assert.deepEqual({ ...s0.monster }, { ...s0.monsters[0] });
    const mid = replaySampleAt(rep, 0.05);
    near(mid.monsters[0].x, 5.05);
    near(mid.monsters[2].y, 9.05);
    assert.equal(mid.monsters[1], null);
    assert.ok(Object.isFrozen(mid.monsters));
  });

  test('emplacement 0 vide : monster = null', () => {
    const rec = createReplayRecording({ monsterSlots: 2 });
    recordReplaySample(rec, 0, P(1, 1), [null, M(3, 3)]);
    const s = replaySampleAt(finishReplay(rec), 0);
    assert.equal(s.monster, null);
    assert.equal(s.monsters[0], null);
  });

  test('pas de glissement au-delà de 2 tuiles (réapparition, 3 monstres) : échantillon le plus proche', () => {
    const rec = createReplayRecording({ monsterSlots: 3 });
    recordReplaySample(rec, 0, P(1, 1), [M(2, 2), M(5, 5), M(7, 7)]);
    recordReplaySample(rec, 0.1, P(1, 1), [M(12, 2), M(5.5, 5), M(7, 7)]);
    const rep = finishReplay(rec);
    near(replaySampleAt(rep, 0.03).monsters[0].x, 2);
    near(replaySampleAt(rep, 0.07).monsters[0].x, 12);
    near(replaySampleAt(rep, 0.05).monsters[1].x, 5.25);
    // Moins de 2 tuiles : interpolation linéaire.
    const rec2 = createReplayRecording({ monsterSlots: 1 });
    recordReplaySample(rec2, 0, P(1, 1), [M(2, 2)]);
    recordReplaySample(rec2, 0.1, P(1, 1), [M(3.5, 2)]);
    near(replaySampleAt(finishReplay(rec2), 0.05).monsters[0].x, 2.75);
  });

  test('Chasse à 1 monstre (m=1, défaut) : réapparition sans glissement (tableau de 1 emplacement)', () => {
    // Plan §3.7 : la règle des 2 tuiles vaut pour tout monstre ; la Chasse à 1 monstre
    // enregistre un tableau de longueur monsterSlots = 1.
    const rec = createReplayRecording({ monsterSlots: 1 });
    recordReplaySample(rec, 0, P(1, 1), [M(2, 2)]);
    recordReplaySample(rec, 0.1, P(1, 1), [M(12, 2)]);
    const rep = finishReplay(rec);
    near(replaySampleAt(rep, 0.03).monsters[0].x, 2);
    near(replaySampleAt(rep, 0.07).monsters[0].x, 12);
  });

  test('vide -> présent ou présent -> vide : jamais interpolé depuis NaN', () => {
    const rec = createReplayRecording({ monsterSlots: 1 });
    recordReplaySample(rec, 0, P(1, 1), [null]);
    recordReplaySample(rec, 0.1, P(1, 1), [M(4, 4)]);
    recordReplaySample(rec, 0.2, P(1, 1), [null]);
    const rep = finishReplay(rec);
    assert.equal(replaySampleAt(rep, 0.02).monsters[0], null);
    near(replaySampleAt(rep, 0.08).monsters[0].x, 4);
    near(replaySampleAt(rep, 0.12).monsters[0].x, 4);
    assert.equal(replaySampleAt(rep, 0.19).monsters[0], null);
    for (const t of [0, 0.05, 0.1, 0.15, 0.2]) {
      const m = replaySampleAt(rep, t).monsters[0];
      if (m !== null) assert.ok(Number.isFinite(m.x) && Number.isFinite(m.y), `t = ${t}`);
    }
  });

  test('explosions : enregistrées, fenêtre [time, time + 0,6[, âge', () => {
    const rec = createReplayRecording({ monsterSlots: 2 });
    recordReplaySample(rec, 0, P(1, 1), [M(5, 5), M(7, 7)]);
    recordReplayExplosion(rec, 1, 5, 5);
    recordReplaySample(rec, 2, P(1, 1), [null, M(7, 7)], { force: true });
    const rep = finishReplay(rec);
    assert.equal(rep.explosions.length, 1);
    assert.ok(Object.isFrozen(rep.explosions));
    assert.deepEqual(replayExplosionsAt(rep, 0.99).length, 0);
    const at = replayExplosionsAt(rep, 1.25);
    assert.equal(at.length, 1);
    near(at[0].x, 5);
    near(at[0].y, 5);
    near(at[0].age, 0.25);
    assert.ok(Object.isFrozen(at));
    assert.equal(replayExplosionsAt(rep, 1).length, 1, 'age 0 inclus');
    assert.equal(replayExplosionsAt(rep, 1 + REPLAY.explosionDuration).length, 0, 'borne exclue');
    near(REPLAY.explosionDuration, 0.6);
  });

  test('plafond de 256 explosions : les suivantes sont ignorées', () => {
    const rec = createReplayRecording({ monsterSlots: 1 });
    for (let i = 0; i < 300; i++) recordReplayExplosion(rec, i * 0.01, i, i);
    assert.equal(rec.explosions.length, REPLAY.maxExplosions);
    assert.equal(rec.explosions[255].x, 255);
    assert.equal(finishReplay(rec).explosions.length, 256);
  });

  test('compaction sans effet sur les explosions', () => {
    const rec = createReplayRecording({ monsterSlots: 2, maxSamples: 4 });
    recordReplayExplosion(rec, 0.05, 3, 3);
    for (let i = 0; i < 40; i++) recordReplaySample(rec, i * 0.1, P(i, 1), [M(i, 2), null]);
    recordReplayExplosion(rec, 3.95, 4, 4);
    assert.ok(rec.count <= 4);
    assert.deepEqual(rec.explosions.map((e) => e.x), [3, 4]);
    const rep = finishReplay(rec);
    assert.equal(rep.explosions.length, 2);
    assert.equal(replayExplosionsAt(rep, 0.1).length, 1);
  });

  test('finishReplay copie stride, monsterSlots et explosions (gelés, indépendants)', () => {
    const rec = createReplayRecording({ monsterSlots: 3 });
    recordReplaySample(rec, 0, P(1, 1), [M(1, 1), M(2, 2), M(3, 3)]);
    recordReplayExplosion(rec, 0, 2, 2);
    const rep = finishReplay(rec);
    recordReplayExplosion(rec, 0.5, 9, 9);
    assert.equal(rep.explosions.length, 1);
    assert.ok(Object.isFrozen(rep));
    for (const e of rep.explosions) assert.ok(Object.isFrozen(e));
    assert.equal(rep.stride, 9);
    assert.equal(rep.monsterSlots, 3);
  });

  test('explosion à valeurs non finies ou enregistrement mal formé : ignorée ou TypeError', () => {
    const rec = createReplayRecording();
    assert.doesNotThrow(() => recordReplayExplosion(rec, 0, NaN, 1));
    assert.equal(rec.explosions.length, 0);
    assert.throws(() => recordReplayExplosion(null, 0, 1, 1), TypeError);
    assert.throws(() => replayExplosionsAt(null, 0), TypeError);
  });
});

describe('pureté', () => {
  test('src/game/replay.js n\'importe rien et n\'accède à aucune API du navigateur', () => {
    const source = readFileSync(fileURLToPath(new URL('../../src/game/replay.js', import.meta.url)), 'utf8');
    assert.doesNotMatch(source, /^\s*import\s/m);
    assert.doesNotMatch(source, /\bimport\s*\(/);
    assert.doesNotMatch(source,
      /\b(document|window|globalThis|localStorage|sessionStorage|fetch|XMLHttpRequest|console|Math\.random|Date\.now|performance)\b/);
  });
});

// --- drawMaze : option replay (faux contexte) -------------------------------------------

function recordingCanvas() {
  const calls = [];
  const ctx = new Proxy({}, {
    get(target, key) {
      if (key in target) return target[key];
      return (...args) => { calls.push({ name: String(key), args, style: { ...target } }); };
    },
    set(target, key, value) {
      target[key] = value;
      calls.push({ name: `set:${String(key)}`, args: [value] });
      return true;
    },
  });
  const canvas = {
    width: 0, height: 0, style: {}, clientWidth: 400, clientHeight: 300,
    parentElement: { clientWidth: 400, clientHeight: 300 },
    getContext: () => ctx,
  };
  return { calls, canvas };
}

describe('drawMaze : option replay', () => {
  const maze = generateMaze({ width: 6, height: 4, seed: 5 });
  const palette = { replayPlayer: '#aaaaaa', replayMonster: '#ff0000', replayTrail: '#00ff00' };
  const replay = {
    player: { x: 0.5, y: 0.5, angle: 0 },
    monster: { x: 3.5, y: 2.5 },
    trail: new Float32Array([0.5, 0.5, 1.5, 0.5, 1.5, 1.5]),
  };
  const strip = (calls) => calls.map((c) => `${c.name}:${JSON.stringify(c.args)}`);

  test('sans option replay : appels identiques à un dessin sans option', () => {
    const a = recordingCanvas();
    drawMaze(a.canvas, maze, { exit: { cellX: 4, cellY: 2 } });
    const b = recordingCanvas();
    drawMaze(b.canvas, maze, { exit: { cellX: 4, cellY: 2 }, replay: undefined });
    assert.deepEqual(strip(b.calls), strip(a.calls));
    assert.equal(a.calls.filter((c) => c.name === 'arc').length, 0, 'aucun marqueur sans replay');
  });

  test('avec replay : un arc par marqueur, une polyligne, monstre après joueur, couleurs', () => {
    const base = recordingCanvas();
    drawMaze(base.canvas, maze, { palette, exit: { cellX: 4, cellY: 2 } });
    const { calls, canvas } = recordingCanvas();
    drawMaze(canvas, maze, { palette, exit: { cellX: 4, cellY: 2 }, replay });
    // Le dessin de base précède, inchangé.
    assert.deepEqual(strip(calls).slice(0, base.calls.length), strip(base.calls));
    const extra = calls.slice(base.calls.length);
    const arcs = extra.filter((c) => c.name === 'arc');
    assert.equal(arcs.length, 2, 'un arc pour le joueur, un pour le monstre');
    const lineTos = extra.filter((c) => c.name === 'lineTo');
    assert.ok(lineTos.length >= replay.trail.length / 2 - 1, 'polyligne de la trace');
    const strokes = extra.filter((c) => c.name === 'stroke');
    assert.ok(strokes.some((c) => c.style.strokeStyle === palette.replayTrail), 'trace en replayTrail');
    const fills = extra.filter((c) => c.name === 'fill');
    const playerFill = fills.findIndex((c) => c.style.fillStyle === palette.replayPlayer);
    const monsterFill = fills.findIndex((c) => c.style.fillStyle === palette.replayMonster);
    assert.ok(playerFill >= 0, 'joueur en replayPlayer');
    assert.ok(monsterFill > playerFill, 'monstre dessiné après le joueur');
    // Rayons : joueur 0,3 cellule, monstre 0,35 cellule.
    const [rPlayer, rMonster] = arcs.map((c) => c.args[2]);
    near(rMonster / rPlayer, 0.35 / 0.3, 1e-6);
  });

  test('replay partiel ou hostile : aucune exception', () => {
    for (const r of [{}, { player: null, monster: null, trail: null }, { trail: new Float32Array(0) },
      { player: { x: NaN, y: 1, angle: 0 } }]) {
      const { canvas } = recordingCanvas();
      assert.doesNotThrow(() => drawMaze(canvas, maze, { replay: r }), JSON.stringify(r));
    }
  });
});
