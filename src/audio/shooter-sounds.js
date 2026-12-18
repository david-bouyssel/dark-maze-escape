/**
 * Sons de la version Chasse : tir (« pfiou »), explosion d'un monstre et réapparition.
 * Calcul pur des gains et des partitions, même forme de SynthVoice que monster-cries.js.
 * Aucun DOM, aucune API Web Audio, aucun tampon de bruit (le bruit est imité par des
 * oscillateurs inharmoniques) ; n'importe que ./bong.js.
 */
import { BONG, bongGain } from './bong.js';

/** Types d'événements consommés (SHOOTER_EVENT de game/shooter-round.js) ; recopiés, pas importés. */
export const SHOT_EVENT_TYPE = 'shot';
export const EXPLOSION_EVENT_TYPE = 'explosion';
export const RESPAWN_EVENT_TYPE = 'respawn';

/** Tir : sinus qui chute de 1400 à 380 Hz et son triangle à la quinte (x1,5), au centre. */
export const SHOT_SOUND = Object.freeze({
  gain: 0.3, // fixe
  minInterval: 0.4, // s entre deux débuts (< cadence de tir de 0,5 s)
  startFrequency: 1400,
  endFrequency: 380,
  duration: 0.18,
  attack: 0.005,
  floorGain: 0.0001,
  release: 0.02,
  components: Object.freeze([
    Object.freeze({ wave: 'sine', ratio: 1, level: 1 }),
    Object.freeze({ wave: 'triangle', ratio: 1.5, level: 0.4 }),
  ]),
});

/** Explosion : trois voix graves qui glissent vers 35-50 Hz, passe-bas qui se ferme. */
export const EXPLOSION_SOUND = Object.freeze({
  minInterval: 0.15, // s entre deux débuts
  minGain: 0.25, // gain à distance de silence (ou infinie)
  maxGain: 0.7, // gain à courte distance
  voices: Object.freeze([
    Object.freeze({ wave: 'sawtooth', startFrequency: 110, endFrequency: 38, level: 0.5 }),
    Object.freeze({ wave: 'square', startFrequency: 157, endFrequency: 50, level: 0.3 }),
    Object.freeze({ wave: 'sawtooth', startFrequency: 231, endFrequency: 45, level: 0.2 }),
  ]),
  filter: Object.freeze({
    type: 'lowpass', q: 1, startFrequency: 2400, endFrequency: 180,
  }),
  attack: 0.004,
  decay: 0.75, // descente exponentielle crête -> floorGain ; glissando de même durée
  floorGain: 0.0001,
  release: 0.02,
});

/** Réapparition : montée 140 -> 620 Hz avec vibrato, plus une octave sous, passe-bande. */
export const RESPAWN_SOUND = Object.freeze({
  gain: 0.3, // fixe
  minInterval: 0.5, // s entre deux débuts
  startFrequency: 140,
  endFrequency: 620,
  duration: 0.8,
  vibratoRate: 7, // Hz, vibrato en triangle
  vibratoDepth: 0.03,
  attack: 0.08,
  hold: 0.5, // crête tenue jusqu'ici, puis fondu de sortie jusqu'à duration
  floorGain: 0.0001,
  release: 0.02,
  filter: Object.freeze({ type: 'bandpass', q: 0.8, frequency: 600 }),
  components: Object.freeze([
    Object.freeze({ wave: 'sine', ratio: 1, level: 1 }),
    Object.freeze({ wave: 'triangle', ratio: 0.5, level: 0.6 }), // une octave sous
  ]),
});

/**
 * @typedef {{ time: number, value: number, ramp: 'set'|'linear'|'exponential' }} AutomationPoint
 * @typedef {{ wave: 'sine'|'square'|'sawtooth'|'triangle', start: number, stop: number,
 *             frequency: ReadonlyArray<AutomationPoint>,
 *             gain: ReadonlyArray<AutomationPoint>,
 *             filter: null | { type: 'lowpass'|'bandpass', q: number,
 *                              frequency: ReadonlyArray<AutomationPoint> } }} SynthVoice
 * Mêmes invariants que monster-cries.js : premier point de chaque liste en 'set' à
 * time === start ; temps croissants dans [start, stop] ; valeurs 'exponential' > 0.
 */

/** Tolérance sur les temps (arrondis en virgule flottante). */
const TIME_EPSILON = 1e-9;

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function point(time, value, ramp) {
  return Object.freeze({ time, value, ramp });
}

/**
 * @throws {TypeError} startTime ou gain non fini
 * @throws {RangeError} startTime < 0 ; gain hors [0, 1]
 */
function validateSchedule(startTime, gain) {
  if (!isFiniteNumber(startTime)) {
    throw new TypeError('startTime must be a finite number');
  }
  if (!isFiniteNumber(gain)) {
    throw new TypeError('gain must be a finite number');
  }
  if (startTime < 0) {
    throw new RangeError('startTime must be >= 0');
  }
  if (gain < 0 || gain > 1) {
    throw new RangeError('gain must be in [0, 1]');
  }
}

/**
 * Enveloppe : 0, rampe linéaire au pic, [tenue], rampe exponentielle au plancher.
 * @returns {ReadonlyArray<AutomationPoint>}
 */
function envelope(start, peak, attack, holdEnd, end, floorGain) {
  const points = [point(start, 0, 'set'), point(start + attack, peak, 'linear')];
  if (holdEnd !== null) points.push(point(start + holdEnd, peak, 'linear'));
  points.push(point(start + end, floorGain, 'exponential'));
  return Object.freeze(points);
}

/**
 * Gain du tir (fixe) si au moins un événement SHOT_EVENT_TYPE ; sinon 0.
 * @param {ReadonlyArray<{ type: string }>} events
 * @returns {number}
 * @throws {TypeError} events non tableau, élément non objet
 */
export function selectShotGain(events) {
  return fixedGain(events, SHOT_EVENT_TYPE, SHOT_SOUND.gain);
}

/**
 * Gain de la réapparition (fixe) si au moins un événement RESPAWN_EVENT_TYPE ; sinon 0.
 * @param {ReadonlyArray<{ type: string }>} events
 * @returns {number}
 * @throws {TypeError} events non tableau, élément non objet
 */
export function selectRespawnGain(events) {
  return fixedGain(events, RESPAWN_EVENT_TYPE, RESPAWN_SOUND.gain);
}

function fixedGain(events, type, gain) {
  if (!Array.isArray(events)) {
    throw new TypeError('events must be an array');
  }
  let found = false;
  for (const event of events) {
    if (event === null || typeof event !== 'object') {
      throw new TypeError('each event must be an object');
    }
    if (event.type === type) found = true;
  }
  return found ? gain : 0;
}

/**
 * Gain d'une explosion : la courbe de bongGain (linéaire entre 2 et 36 tuiles de chemin)
 * ramenée à [EXPLOSION_SOUND.minGain, EXPLOSION_SOUND.maxGain]. Infinity -> minGain.
 * @param {number} pathDistance  entier >= 0 ou Infinity
 * @returns {number} dans [0.25, 0.7]
 * @throws {TypeError} pathDistance non numérique ou NaN
 * @throws {RangeError} pathDistance < 0
 */
export function explosionGain(pathDistance) {
  const u = bongGain(pathDistance) / BONG.maxGain;
  return EXPLOSION_SOUND.minGain + (EXPLOSION_SOUND.maxGain - EXPLOSION_SOUND.minGain) * u;
}

/**
 * Maximum des explosionGain des événements EXPLOSION_EVENT_TYPE ; autres types ignorés ;
 * aucun -> 0.
 * @param {ReadonlyArray<{ type: string, pathDistance: number }>} events
 * @returns {number}
 * @throws {TypeError} events non tableau, élément non objet ; erreurs de explosionGain
 */
export function selectExplosionGain(events) {
  if (!Array.isArray(events)) {
    throw new TypeError('events must be an array');
  }
  let gain = 0;
  for (const event of events) {
    if (event === null || typeof event !== 'object') {
      throw new TypeError('each event must be an object');
    }
    if (event.type !== EXPLOSION_EVENT_TYPE) continue;
    gain = Math.max(gain, explosionGain(event.pathDistance));
  }
  return gain;
}

/**
 * Événement de gain maximal (strictement > 0) selon selectGain([event]) ; premier en cas
 * d'égalité ; aucun -> null. Sert à choisir le panoramique quand plusieurs monstres émettent.
 * @template {{ type: string }} E
 * @param {ReadonlyArray<E>} events
 * @param {(events: ReadonlyArray<E>) => number} selectGain
 * @returns {E | null}
 * @throws {TypeError} events non tableau, selectGain non fonction ; erreurs de selectGain
 */
export function selectLoudestEvent(events, selectGain) {
  if (!Array.isArray(events)) {
    throw new TypeError('events must be an array');
  }
  if (typeof selectGain !== 'function') {
    throw new TypeError('selectGain must be a function');
  }
  let best = null;
  let bestGain = 0;
  for (const event of events) {
    const gain = selectGain([event]);
    if (gain > bestGain) {
      best = event;
      bestGain = gain;
    }
  }
  return best;
}

/**
 * Partition du tir : une voix par composante (2 voix), sans filtre. Hauteur : rampe
 * exponentielle de startFrequency à endFrequency (x ratio) en duration. Enveloppe : 0,
 * linéaire à gain * level en attack, exponentielle à floorGain en duration ; stop = fin + release.
 * gain === 0 -> tableau vide.
 * @param {number} startTime  s, temps du contexte audio (>= 0)
 * @param {number} [gain=SHOT_SOUND.gain]  dans [0, 1]
 * @param {typeof SHOT_SOUND} [synth=SHOT_SOUND]
 * @returns {ReadonlyArray<SynthVoice>}  tableau gelé d'objets gelés
 * @throws {TypeError} startTime ou gain non fini
 * @throws {RangeError} startTime < 0 ; gain hors [0, 1]
 */
export function shotSchedule(startTime, gain = SHOT_SOUND.gain, synth = SHOT_SOUND) {
  validateSchedule(startTime, gain);
  if (gain === 0) return Object.freeze([]);
  const end = startTime + synth.duration;
  return Object.freeze(synth.components.map((component) => Object.freeze({
    wave: component.wave,
    start: startTime,
    stop: end + synth.release,
    frequency: Object.freeze([
      point(startTime, synth.startFrequency * component.ratio, 'set'),
      point(end, synth.endFrequency * component.ratio, 'exponential'),
    ]),
    gain: envelope(startTime, gain * component.level, synth.attack, null, synth.duration,
      synth.floorGain),
    filter: null,
  })));
}

/**
 * Partition de l'explosion : une voix par entrée de synth.voices (3 voix), chacune filtrée
 * par un passe-bas qui se ferme de startFrequency à endFrequency. Hauteur : rampe
 * exponentielle vers la fréquence de fin en decay. Enveloppe : 0, linéaire à gain * level en
 * attack, exponentielle à floorGain en decay ; stop = decay + release.
 * gain === 0 -> tableau vide.
 * @param {number} startTime  s, temps du contexte audio (>= 0)
 * @param {number} gain  dans [0, 1]
 * @param {typeof EXPLOSION_SOUND} [synth=EXPLOSION_SOUND]
 * @returns {ReadonlyArray<SynthVoice>}  tableau gelé d'objets gelés
 * @throws {TypeError} startTime ou gain non fini
 * @throws {RangeError} startTime < 0 ; gain hors [0, 1]
 */
export function explosionSchedule(startTime, gain, synth = EXPLOSION_SOUND) {
  validateSchedule(startTime, gain);
  if (gain === 0) return Object.freeze([]);
  const end = startTime + synth.decay;
  return Object.freeze(synth.voices.map((voice) => Object.freeze({
    wave: voice.wave,
    start: startTime,
    stop: end + synth.release,
    frequency: Object.freeze([
      point(startTime, voice.startFrequency, 'set'),
      point(end, voice.endFrequency, 'exponential'),
    ]),
    gain: envelope(startTime, gain * voice.level, synth.attack, null, synth.decay,
      synth.floorGain),
    filter: Object.freeze({
      type: synth.filter.type,
      q: synth.filter.q,
      frequency: Object.freeze([
        point(startTime, synth.filter.startFrequency, 'set'),
        point(end, synth.filter.endFrequency, 'exponential'),
      ]),
    }),
  })));
}

/**
 * Partition de la réapparition : deux voix (sinus, puis triangle une octave plus bas), en
 * passe-bande fixe. Hauteur : montée exponentielle de startFrequency à endFrequency (x ratio)
 * avec vibrato en triangle (points linéaires). Enveloppe : 0, linéaire à gain * level en
 * attack, tenue jusqu'à hold, exponentielle à floorGain en duration (fondu de sortie).
 * gain === 0 -> tableau vide.
 * @param {number} startTime  s, temps du contexte audio (>= 0)
 * @param {number} [gain=RESPAWN_SOUND.gain]  dans [0, 1]
 * @param {typeof RESPAWN_SOUND} [synth=RESPAWN_SOUND]
 * @returns {ReadonlyArray<SynthVoice>}  tableau gelé d'objets gelés
 * @throws {TypeError} startTime ou gain non fini
 * @throws {RangeError} startTime < 0 ; gain hors [0, 1]
 */
export function respawnSchedule(startTime, gain = RESPAWN_SOUND.gain, synth = RESPAWN_SOUND) {
  validateSchedule(startTime, gain);
  if (gain === 0) return Object.freeze([]);
  const end = startTime + synth.duration;
  const ratio = synth.endFrequency / synth.startFrequency;
  const step = 1 / (2 * synth.vibratoRate);
  return Object.freeze(synth.components.map((component) => {
    const frequency = [point(startTime, synth.startFrequency * component.ratio, 'set')];
    for (let k = 1; ; k += 1) {
      const t = k * step;
      if (t >= synth.duration - TIME_EPSILON) break;
      const sign = k % 2 === 1 ? 1 : -1;
      const base = synth.startFrequency * ratio ** (t / synth.duration) * component.ratio;
      frequency.push(point(startTime + t, base * (1 + sign * synth.vibratoDepth), 'linear'));
    }
    frequency.push(point(end, synth.endFrequency * component.ratio, 'exponential'));
    return Object.freeze({
      wave: component.wave,
      start: startTime,
      stop: end + synth.release,
      frequency: Object.freeze(frequency),
      gain: envelope(startTime, gain * component.level, synth.attack, synth.hold,
        synth.duration, synth.floorGain),
      filter: Object.freeze({
        type: synth.filter.type,
        q: synth.filter.q,
        frequency: Object.freeze([point(startTime, synth.filter.frequency, 'set')]),
      }),
    });
  }));
}
