import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  REPLAY, createReplayRecording, recordReplaySample, finishReplay, replaySampleAt, replayTrail,
} from '../../src/game/replay.js';

const player = { x: 1.5, y: 1.5, angle: 0 };
const monster = { x: 3.5, y: 3.5 };

test('enregistrement borné : mémoire fixe même après des heures de jeu', () => {
  const rec = createReplayRecording({ maxSamples: 5 });
  const { length } = rec.data;
  for (let i = 0; i < 10000; i += 1) {
    recordReplaySample(rec, i * 0.1, player, monster);
    assert.ok(rec.count <= 5);
  }
  recordReplaySample(rec, 1000, player, monster, { force: true });
  assert.equal(rec.data.length, length);
  assert.ok(finishReplay(rec).samples.length <= length);
});

test('entrées hostiles : échantillons ignorés ou rejet explicite', () => {
  const rec = createReplayRecording();
  for (const bad of [NaN, Infinity, -1, '1', null, undefined]) {
    assert.equal(recordReplaySample(rec, bad, player, monster, { force: true }), false);
  }
  for (const bad of [null, {}, { x: NaN, y: 1, angle: 0 }, { x: '1', y: 1, angle: 0 }]) {
    assert.equal(recordReplaySample(rec, 0, bad, monster), false);
    assert.equal(recordReplaySample(rec, 0, player, bad), false);
  }
  assert.equal(rec.count, 0);
  for (const bad of [{ interval: 0 }, { interval: NaN }, { maxSamples: 1 }, { maxSamples: Infinity }]) {
    assert.throws(() => createReplayRecording(bad), RangeError);
  }
  assert.throws(() => recordReplaySample({ ...rec, count: 1e9 }, 0, player, monster), TypeError);
  assert.throws(() => replaySampleAt(finishReplay(rec), 0), TypeError);
});

test('lecture : temps hostile borné, trace finie et bornée', () => {
  const rec = createReplayRecording();
  recordReplaySample(rec, 0, player, monster);
  recordReplaySample(rec, 0.1, player, monster);
  const replay = finishReplay(rec);
  for (const t of [NaN, -Infinity, Infinity, 1e12, 'x']) {
    assert.ok(Number.isFinite(replaySampleAt(replay, t).player.x));
    const trail = replayTrail(replay, t);
    assert.ok(trail.length <= (replay.count + 1) * 2);
    assert.ok(trail.every(Number.isFinite));
  }
  assert.ok(REPLAY.maxSamples * REPLAY.stride * Float32Array.BYTES_PER_ELEMENT <= 1024 * 1024);
});

test('replay : ni réseau, ni stockage, ni HTML injecté, ni log', () => {
  const source = readFileSync(new URL('../../src/game/replay.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /\b(fetch|XMLHttpRequest|WebSocket|sendBeacon|localStorage|sessionStorage|indexedDB|cookie|innerHTML|eval|console|import)\b\s*[.(]?/);
});
