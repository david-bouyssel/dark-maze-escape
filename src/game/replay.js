// Replay d'une manche : enregistrement borné des positions et lecture interpolée. Pur, n'importe rien.

export const REPLAY = Object.freeze({
  sampleInterval: 0.1, // s de jeu entre deux échantillons
  maxSamples: 18000, // 30 min à 0,1 s ; au-delà, compaction
  speeds: Object.freeze([1, 2, 4]),
  stride: 5, // px, py, angle, mx, my (Float32Array)
});

const TWO_PI = Math.PI * 2;
const MAX_STEP = 0.1; // s, dt maximal d'une image de lecture

/**
 * Enregistrement vide, mutable (possédé par l'appelant).
 * @param {{ interval?: number, maxSamples?: number }} [options]
 * @returns {{ interval: number, count: number, data: Float32Array, lastTime: number }}
 * @throws {TypeError} options ou valeur du mauvais type
 * @throws {RangeError} interval <= 0 ou non fini, maxSamples non entier ou < 2
 */
export function createReplayRecording(options = {}) {
  if (options === null || typeof options !== 'object') {
    throw new TypeError('options must be an object');
  }
  const { interval = REPLAY.sampleInterval, maxSamples = REPLAY.maxSamples } = options;
  if (typeof interval !== 'number' || typeof maxSamples !== 'number') {
    throw new TypeError('interval and maxSamples must be numbers');
  }
  if (!Number.isFinite(interval) || interval <= 0) {
    throw new RangeError('interval must be finite and > 0');
  }
  if (!Number.isInteger(maxSamples) || maxSamples < 2) {
    throw new RangeError('maxSamples must be an integer >= 2');
  }
  return { interval, count: 0, data: new Float32Array(maxSamples * REPLAY.stride), lastTime: 0 };
}

function assertRecording(recording) {
  if (
    recording === null || typeof recording !== 'object'
    || !(recording.data instanceof Float32Array)
    || recording.data.length === 0 || recording.data.length % REPLAY.stride !== 0
    || !Number.isFinite(recording.interval) || recording.interval <= 0
    || !Number.isInteger(recording.count) || recording.count < 0
    || recording.count > recording.data.length / REPLAY.stride
  ) {
    throw new TypeError('recording is malformed');
  }
}

/** Garde un échantillon sur deux (le premier compris) et double l'intervalle. */
function compact(recording) {
  const { data, count } = recording;
  const kept = Math.ceil(count / 2);
  for (let index = 1; index < kept; index += 1) {
    const from = index * 2 * REPLAY.stride;
    data.copyWithin(index * REPLAY.stride, from, from + REPLAY.stride);
  }
  recording.count = kept;
  recording.interval *= 2;
}

/**
 * Ajoute un échantillon si elapsed >= count * interval (ou si force). Modifie recording.
 * Plein : compaction, puis ajout. Temps ou positions non finis : échantillon ignoré.
 * @param {object} recording
 * @param {number} elapsed s de jeu (round.stats.elapsed)
 * @param {{ x: number, y: number, angle: number }} player en tuiles
 * @param {{ x: number, y: number }} monster en tuiles
 * @param {{ force?: boolean }} [opts]
 * @returns {boolean} true si un échantillon a été ajouté
 * @throws {TypeError} recording mal formé
 */
export function recordReplaySample(recording, elapsed, player, monster, opts) {
  assertRecording(recording);
  const force = opts?.force === true;
  if (!Number.isFinite(elapsed) || elapsed < 0) {
    return false;
  }
  if (!force && elapsed < recording.count * recording.interval) {
    return false;
  }
  const values = [player?.x, player?.y, player?.angle, monster?.x, monster?.y];
  if (!values.every((value) => Number.isFinite(value))) {
    return false;
  }
  if (recording.count === recording.data.length / REPLAY.stride) {
    compact(recording);
    // Odd capacity: the next sample of the doubled grid may not be due yet.
    if (!force && elapsed < recording.count * recording.interval) {
      return false;
    }
  }
  recording.data.set(values, recording.count * REPLAY.stride);
  recording.count += 1;
  recording.lastTime = elapsed;
  return true;
}

/**
 * Instantané gelé et copié de l'enregistrement.
 * @returns {{ interval: number, count: number, samples: Float32Array, duration: number }}
 * @throws {TypeError} recording mal formé
 */
export function finishReplay(recording) {
  assertRecording(recording);
  const { interval, count, data, lastTime } = recording;
  return Object.freeze({
    interval,
    count,
    samples: data.slice(0, count * REPLAY.stride),
    duration: count > 0 ? lastTime : 0,
  });
}

function assertReplay(replay) {
  if (
    replay === null || typeof replay !== 'object'
    || !(replay.samples instanceof Float32Array)
    || !Number.isInteger(replay.count) || replay.count < 1
    || replay.samples.length < replay.count * REPLAY.stride
    || !Number.isFinite(replay.interval) || replay.interval <= 0
    || !Number.isFinite(replay.duration) || replay.duration < 0
  ) {
    throw new TypeError('replay is malformed or empty');
  }
}

/** Instant t borné à [0, duration] et échantillons qui l'encadrent. */
function locate(replay, t) {
  const { count, interval, duration } = replay;
  const time = t > 0 ? Math.min(t, duration) : 0;
  const last = count - 1;
  if (last === 0 || (time >= duration && duration > 0)) {
    return { index: last, next: last, alpha: 0 };
  }
  const index = Math.min(Math.floor(time / interval), last - 1);
  const next = index + 1;
  // The last sample (forced) is at duration, not on the regular grid.
  const start = Math.min(index * interval, duration);
  const end = next === last ? duration : Math.min(next * interval, duration);
  const alpha = end > start ? Math.min(Math.max((time - start) / (end - start), 0), 1) : 0;
  return { index, next, alpha };
}

function lerp(samples, from, to, offset, alpha) {
  const a = samples[from * REPLAY.stride + offset];
  const b = samples[to * REPLAY.stride + offset];
  return a + (b - a) * alpha;
}

/** Interpolation d'angle par le plus court arc, résultat dans [0, 2π). */
function lerpAngle(a, b, alpha) {
  const delta = ((((b - a + Math.PI) % TWO_PI) + TWO_PI) % TWO_PI) - Math.PI;
  return (((a + delta * alpha) % TWO_PI) + TWO_PI) % TWO_PI;
}

/**
 * État interpolé à t (borné à [0, duration]), positions en tuiles, gelé.
 * @returns {{ player: {x: number, y: number, angle: number}, monster: {x: number, y: number}, index: number }}
 * @throws {TypeError} replay mal formé ou vide
 */
export function replaySampleAt(replay, t) {
  assertReplay(replay);
  const { index, next, alpha } = locate(replay, t);
  const { samples } = replay;
  return Object.freeze({
    player: Object.freeze({
      x: lerp(samples, index, next, 0, alpha),
      y: lerp(samples, index, next, 1, alpha),
      angle: lerpAngle(samples[index * REPLAY.stride + 2], samples[next * REPLAY.stride + 2], alpha),
    }),
    monster: Object.freeze({
      x: lerp(samples, index, next, 3, alpha),
      y: lerp(samples, index, next, 4, alpha),
    }),
    index,
  });
}

/**
 * Points du joueur de 0 à t : échantillons passés puis position interpolée.
 * @returns {Float32Array} nouveau tableau x, y alternés, au plus count + 1 points
 * @throws {TypeError} replay mal formé ou vide
 */
export function replayTrail(replay, t) {
  assertReplay(replay);
  const { index, next, alpha } = locate(replay, t);
  const { samples } = replay;
  const trail = new Float32Array((index + 2) * 2);
  for (let i = 0; i <= index; i += 1) {
    trail[i * 2] = samples[i * REPLAY.stride];
    trail[i * 2 + 1] = samples[i * REPLAY.stride + 1];
  }
  trail[(index + 1) * 2] = lerp(samples, index, next, 0, alpha);
  trail[(index + 1) * 2 + 1] = lerp(samples, index, next, 1, alpha);
  return trail;
}

/**
 * Nouvel état de lecture gelé. ended (non énumérable) : la lecture a atteint la fin.
 */
function playbackState(time, speedIndex, playing, ended = false) {
  return Object.freeze(Object.defineProperty({ time, speedIndex, playing }, 'ended', { value: ended }));
}

/** Lecture depuis le début, à ×1 : { time, speedIndex, playing } gelé. */
export function createReplayPlayback() {
  return playbackState(0, 0, true);
}

/**
 * Avance time de dt * vitesse si playing (dt borné à 0..0,1) ; à duration : playing = false.
 */
export function stepReplayPlayback(playback, dt, duration) {
  if (!playback.playing) {
    return playback;
  }
  const step = dt > 0 ? Math.min(dt, MAX_STEP) : 0;
  const total = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const time = Math.min(playback.time + step * REPLAY.speeds[playback.speedIndex], total);
  const ended = time >= total;
  return playbackState(time, playback.speedIndex, !ended, ended);
}

/** Lecture <-> pause ; après la fin : repart de 0. */
export function togglePlayback(playback) {
  if (playback.ended) {
    return playbackState(0, playback.speedIndex, true);
  }
  return playbackState(playback.time, playback.speedIndex, !playback.playing);
}

/** Vitesse suivante : 1 -> 2 -> 4 -> 1. */
export function cycleSpeed(playback) {
  const speedIndex = (playback.speedIndex + 1) % REPLAY.speeds.length;
  return playbackState(playback.time, speedIndex, playback.playing, playback.ended);
}

/** Tuiles -> unités de cellule de drawMaze : ((x - 0.5) / 2, (y - 0.5) / 2). */
export function tileToCellPoint(point) {
  return Object.freeze({ x: (point.x - 0.5) / 2, y: (point.y - 0.5) / 2 });
}
