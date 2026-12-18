// Replay d'une manche : enregistrement borné des positions et lecture interpolée. Pur, n'importe rien.
//
// Échantillon : px, py, angle, puis x, y de chaque emplacement de monstre (foulée
// 3 + 2 * monsterSlots ; 5 pour la Fuite, un seul monstre). Emplacement vide (monstre
// détruit en Chasse) : NaN. Les explosions de la Chasse sont une liste à part, bornée, que
// la compaction ne touche pas.

export const REPLAY = Object.freeze({
  sampleInterval: 0.1, // s de jeu entre deux échantillons
  maxSamples: 18000, // 30 min à 0,1 s ; au-delà, compaction
  speeds: Object.freeze([1, 2, 4]),
  stride: 5, // px, py, angle, mx, my (Float32Array) ; foulée d'un enregistrement à 1 monstre
  maxExplosions: 256, // au-delà, les explosions sont ignorées
  explosionDuration: 0.6, // s, fenêtre de replayExplosionsAt (SHOOTER.explosionDuration)
  maxMonsterJump: 2, // tuiles : au-delà, pas d'interpolation (réapparition, Chasse)
});

const TWO_PI = Math.PI * 2;
const MAX_STEP = 0.1; // s, dt maximal d'une image de lecture

/** Foulée d'un enregistrement (champ stride, sinon REPLAY.stride). */
function strideOf(value) {
  return value.stride === undefined ? REPLAY.stride : value.stride;
}

/** Nombre d'emplacements de monstre (champ monsterSlots, sinon 1). */
function slotsOf(value) {
  return value.monsterSlots === undefined ? 1 : value.monsterSlots;
}

/**
 * Enregistrement vide, mutable (possédé par l'appelant).
 * @param {{ interval?: number, maxSamples?: number, monsterSlots?: number }} [options]
 *   monsterSlots : nombre d'emplacements de monstre (1 par défaut : Fuite)
 * @returns {{ interval: number, count: number, data: Float32Array, lastTime: number,
 *             stride: number, monsterSlots: number,
 *             explosions: Array<{ time: number, x: number, y: number }> }}
 * @throws {TypeError} options ou valeur du mauvais type
 * @throws {RangeError} interval <= 0 ou non fini, maxSamples non entier ou < 2,
 *   monsterSlots non entier ou < 1
 */
export function createReplayRecording(options = {}) {
  if (options === null || typeof options !== 'object') {
    throw new TypeError('options must be an object');
  }
  const {
    interval = REPLAY.sampleInterval, maxSamples = REPLAY.maxSamples, monsterSlots = 1,
  } = options;
  if (typeof interval !== 'number' || typeof maxSamples !== 'number'
    || typeof monsterSlots !== 'number') {
    throw new TypeError('interval, maxSamples and monsterSlots must be numbers');
  }
  if (!Number.isFinite(interval) || interval <= 0) {
    throw new RangeError('interval must be finite and > 0');
  }
  if (!Number.isInteger(maxSamples) || maxSamples < 2) {
    throw new RangeError('maxSamples must be an integer >= 2');
  }
  if (!Number.isInteger(monsterSlots) || monsterSlots < 1) {
    throw new RangeError('monsterSlots must be an integer >= 1');
  }
  const stride = 3 + 2 * monsterSlots;
  return {
    interval,
    count: 0,
    data: new Float32Array(maxSamples * stride),
    lastTime: 0,
    stride,
    monsterSlots,
    explosions: [],
  };
}

/**
 * true si stride et monsterSlots sont cohérents (absents : 5 et 1).
 * @param {object} value  enregistrement ou replay (objet déjà vérifié)
 */
function hasValidLayout(value) {
  const stride = strideOf(value);
  const slots = slotsOf(value);
  return Number.isInteger(slots) && slots >= 1 && stride === 3 + 2 * slots;
}

function assertRecording(recording) {
  if (
    recording === null || typeof recording !== 'object'
    || !hasValidLayout(recording)
    || !(recording.data instanceof Float32Array)
    || recording.data.length === 0 || recording.data.length % strideOf(recording) !== 0
    || !Number.isFinite(recording.interval) || recording.interval <= 0
    || !Number.isInteger(recording.count) || recording.count < 0
    || recording.count > recording.data.length / strideOf(recording)
    || (recording.explosions !== undefined && !Array.isArray(recording.explosions))
  ) {
    throw new TypeError('recording is malformed');
  }
}

/** Garde un échantillon sur deux (le premier compris) et double l'intervalle. */
function compact(recording) {
  const { data, count } = recording;
  const stride = strideOf(recording);
  const kept = Math.ceil(count / 2);
  for (let index = 1; index < kept; index += 1) {
    const from = index * 2 * stride;
    data.copyWithin(index * stride, from, from + stride);
  }
  recording.count = kept;
  recording.interval *= 2;
}

/**
 * Valeurs des monstres d'un échantillon, ou null si l'échantillon est à ignorer.
 * - objet { x, y } (Fuite) : emplacement 0 (positions finies exigées), autres en NaN ;
 * - tableau de longueur monsterSlots : { x, y } fini, ou null -> NaN (emplacement vide).
 * @returns {number[] | null}
 * @throws {TypeError} tableau de mauvaise longueur
 */
function monsterValues(monsters, slots) {
  const values = new Array(slots * 2).fill(NaN);
  if (!Array.isArray(monsters)) {
    if (!Number.isFinite(monsters?.x) || !Number.isFinite(monsters?.y)) return null;
    values[0] = monsters.x;
    values[1] = monsters.y;
    return values;
  }
  if (monsters.length !== slots) {
    throw new TypeError('monsters must have one entry per monster slot');
  }
  for (let slot = 0; slot < slots; slot += 1) {
    const monster = monsters[slot];
    if (monster === null) continue;
    if (!Number.isFinite(monster?.x) || !Number.isFinite(monster?.y)) return null;
    values[slot * 2] = monster.x;
    values[slot * 2 + 1] = monster.y;
  }
  return values;
}

/**
 * Ajoute un échantillon si elapsed >= count * interval (ou si force). Modifie recording.
 * Plein : compaction, puis ajout. Temps ou positions non finis : échantillon ignoré.
 * @param {object} recording
 * @param {number} elapsed s de jeu (round.stats.elapsed)
 * @param {{ x: number, y: number, angle: number }} player en tuiles
 * @param {{ x: number, y: number } | ReadonlyArray<{ x: number, y: number } | null>} monsters
 *   en tuiles : un objet (Fuite) ou un tableau de longueur monsterSlots (null = vide)
 * @param {{ force?: boolean }} [opts]
 * @returns {boolean} true si un échantillon a été ajouté
 * @throws {TypeError} recording mal formé, tableau monsters de mauvaise longueur
 */
export function recordReplaySample(recording, elapsed, player, monsters, opts) {
  assertRecording(recording);
  const force = opts?.force === true;
  if (!Number.isFinite(elapsed) || elapsed < 0) {
    return false;
  }
  if (!force && elapsed < recording.count * recording.interval) {
    return false;
  }
  const stride = strideOf(recording);
  const playerValues = [player?.x, player?.y, player?.angle];
  if (!playerValues.every((value) => Number.isFinite(value))) {
    return false;
  }
  const monsterPart = monsterValues(monsters, slotsOf(recording));
  if (monsterPart === null) {
    return false;
  }
  const values = [...playerValues, ...monsterPart];
  if (recording.count === recording.data.length / stride) {
    compact(recording);
    // Odd capacity: the next sample of the doubled grid may not be due yet.
    if (!force && elapsed < recording.count * recording.interval) {
      return false;
    }
  }
  recording.data.set(values, recording.count * stride);
  if (Array.isArray(monsters)) {
    // Hunt format (one entry per slot): replay never slides a respawned monster.
    recording.hunt = true;
  }
  recording.count += 1;
  recording.lastTime = elapsed;
  return true;
}

/**
 * Enregistre une explosion (Chasse) à elapsed. Modifie recording. Au plus
 * REPLAY.maxExplosions : au-delà, ignorée. Temps ou position non finis : ignorée.
 * @param {object} recording
 * @param {number} elapsed s de jeu (round.stats.elapsed)
 * @param {number} x en tuiles
 * @param {number} y en tuiles
 * @returns {boolean} true si l'explosion a été ajoutée
 * @throws {TypeError} recording mal formé
 */
export function recordReplayExplosion(recording, elapsed, x, y) {
  assertRecording(recording);
  if (![elapsed, x, y].every((value) => Number.isFinite(value)) || elapsed < 0) {
    return false;
  }
  if (recording.explosions === undefined) {
    recording.explosions = [];
  }
  if (recording.explosions.length >= REPLAY.maxExplosions) {
    return false;
  }
  recording.explosions.push(Object.freeze({ time: elapsed, x, y }));
  return true;
}

/**
 * Instantané gelé et copié de l'enregistrement.
 * @returns {{ interval: number, count: number, samples: Float32Array, duration: number,
 *             stride: number, monsterSlots: number, hunt: boolean,
 *             explosions: ReadonlyArray<{ time: number, x: number, y: number }> }}
 *   hunt : true si au moins un échantillon a été enregistré au format Chasse (tableau)
 * @throws {TypeError} recording mal formé
 */
export function finishReplay(recording) {
  assertRecording(recording);
  const { interval, count, data, lastTime } = recording;
  const stride = strideOf(recording);
  const explosions = (recording.explosions ?? [])
    .filter((e) => e !== null && typeof e === 'object'
      && [e.time, e.x, e.y].every((value) => Number.isFinite(value)))
    .slice(0, REPLAY.maxExplosions)
    .map((e) => Object.freeze({ time: e.time, x: e.x, y: e.y }));
  return Object.freeze({
    interval,
    count,
    samples: data.slice(0, count * stride),
    duration: count > 0 ? lastTime : 0,
    stride,
    monsterSlots: slotsOf(recording),
    hunt: recording.hunt === true,
    explosions: Object.freeze(explosions),
  });
}

function assertReplay(replay) {
  if (
    replay === null || typeof replay !== 'object'
    || !hasValidLayout(replay)
    || !(replay.samples instanceof Float32Array)
    || !Number.isInteger(replay.count) || replay.count < 1
    || replay.samples.length < replay.count * strideOf(replay)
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

function lerp(samples, stride, from, to, offset, alpha) {
  const a = samples[from * stride + offset];
  const b = samples[to * stride + offset];
  return a + (b - a) * alpha;
}

/**
 * Monstre d'un emplacement à l'instant (index, next, alpha), gelé, ou null (absent).
 * - Fuite (un emplacement, format objet) : interpolation linéaire, comme avant.
 * - Chasse (format tableau, quel que soit le nombre d'emplacements) : linéaire si les deux échantillons sont finis et à moins de
 *   maxMonsterJump tuiles l'un de l'autre ; sinon échantillon le plus proche (null si NaN).
 */
function monsterAt(replay, slot, index, next, alpha) {
  const { samples } = replay;
  const stride = strideOf(replay);
  const offset = 3 + slot * 2;
  const ax = samples[index * stride + offset];
  const ay = samples[index * stride + offset + 1];
  const bx = samples[next * stride + offset];
  const by = samples[next * stride + offset + 1];
  const finite = Number.isFinite(ax) && Number.isFinite(ay)
    && Number.isFinite(bx) && Number.isFinite(by);
  const flee = replay.hunt !== true && slotsOf(replay) === 1;
  if (finite && (flee
    || Math.hypot(bx - ax, by - ay) < REPLAY.maxMonsterJump)) {
    return Object.freeze({ x: ax + (bx - ax) * alpha, y: ay + (by - ay) * alpha });
  }
  const [x, y] = alpha < 0.5 ? [ax, ay] : [bx, by];
  return Number.isFinite(x) && Number.isFinite(y) ? Object.freeze({ x, y }) : null;
}

/** Interpolation d'angle par le plus court arc, résultat dans [0, 2π). */
function lerpAngle(a, b, alpha) {
  const delta = ((((b - a + Math.PI) % TWO_PI) + TWO_PI) % TWO_PI) - Math.PI;
  return (((a + delta * alpha) % TWO_PI) + TWO_PI) % TWO_PI;
}

/**
 * État interpolé à t (borné à [0, duration]), positions en tuiles, gelé.
 * monsters : un élément par emplacement ({ x, y } gelé, ou null si absent) ;
 * monster === monsters[0].
 * @returns {{ player: {x: number, y: number, angle: number},
 *             monster: {x: number, y: number} | null,
 *             monsters: ReadonlyArray<{x: number, y: number} | null>, index: number }}
 * @throws {TypeError} replay mal formé ou vide
 */
export function replaySampleAt(replay, t) {
  assertReplay(replay);
  const { index, next, alpha } = locate(replay, t);
  const { samples } = replay;
  const stride = strideOf(replay);
  const monsters = [];
  for (let slot = 0; slot < slotsOf(replay); slot += 1) {
    monsters.push(monsterAt(replay, slot, index, next, alpha));
  }
  return Object.freeze({
    player: Object.freeze({
      x: lerp(samples, stride, index, next, 0, alpha),
      y: lerp(samples, stride, index, next, 1, alpha),
      angle: lerpAngle(samples[index * stride + 2], samples[next * stride + 2], alpha),
    }),
    monster: monsters[0],
    monsters: Object.freeze(monsters),
    index,
  });
}

/**
 * Explosions visibles à t : celles avec 0 <= t - time < REPLAY.explosionDuration.
 * @param {object} replay  replay de finishReplay
 * @param {number} t  s
 * @returns {ReadonlyArray<{ x: number, y: number, age: number }>} gelé (entrées gelées),
 *   dans l'ordre d'enregistrement ; vide si t non fini
 * @throws {TypeError} replay mal formé ou vide
 */
export function replayExplosionsAt(replay, t) {
  assertReplay(replay);
  if (!Array.isArray(replay.explosions) || !Number.isFinite(t)) {
    return Object.freeze([]);
  }
  const visible = [];
  for (const explosion of replay.explosions) {
    const age = t - explosion.time;
    if (age >= 0 && age < REPLAY.explosionDuration) {
      visible.push(Object.freeze({ x: explosion.x, y: explosion.y, age }));
    }
  }
  return Object.freeze(visible);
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
  const stride = strideOf(replay);
  const trail = new Float32Array((index + 2) * 2);
  for (let i = 0; i <= index; i += 1) {
    trail[i * 2] = samples[i * stride];
    trail[i * 2 + 1] = samples[i * stride + 1];
  }
  trail[(index + 1) * 2] = lerp(samples, stride, index, next, 0, alpha);
  trail[(index + 1) * 2 + 1] = lerp(samples, stride, index, next, 1, alpha);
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
