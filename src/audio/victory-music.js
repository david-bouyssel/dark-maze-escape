/**
 * Fanfare de victoire : arpège de do majeur montant puis accord tenu.
 * Calcul pur d'une partition. Aucun DOM, aucune API Web Audio, aucun import.
 */

/** Réglages de la fanfare. gain : facteur des niveaux de voix ; duration : durée totale (s). */
export const VICTORY_MUSIC = Object.freeze({ gain: 0.32, duration: 2.6 });

/**
 * Notes (Hz) et instants (s, relatifs au début). Une voix par note. level : part du gain ;
 * hold : instant de fin de la tenue, relatif au début de la note.
 */
export const VICTORY_SYNTH = Object.freeze({
  notes: Object.freeze([
    // Arpège montant : do5, mi5, sol5, do6.
    Object.freeze({ wave: 'triangle', offset: 0, duration: 0.18, frequency: 523.25, level: 0.25, attack: 0.012, hold: 0.09 }),
    Object.freeze({ wave: 'triangle', offset: 0.15, duration: 0.18, frequency: 659.25, level: 0.25, attack: 0.012, hold: 0.09 }),
    Object.freeze({ wave: 'triangle', offset: 0.3, duration: 0.18, frequency: 783.99, level: 0.25, attack: 0.012, hold: 0.09 }),
    Object.freeze({ wave: 'triangle', offset: 0.45, duration: 0.5, frequency: 1046.5, level: 0.25, attack: 0.012, hold: 0.3 }),
    // Accord final : do5, mi5, sol5.
    Object.freeze({ wave: 'sine', offset: 0.95, duration: 1.63, frequency: 523.25, level: 0.25, attack: 0.03, hold: 0.4 }),
    Object.freeze({ wave: 'sine', offset: 0.95, duration: 1.63, frequency: 659.25, level: 0.25, attack: 0.03, hold: 0.4 }),
    Object.freeze({ wave: 'sine', offset: 0.95, duration: 1.63, frequency: 783.99, level: 0.25, attack: 0.03, hold: 0.4 }),
  ]),
  floorGain: 0.0001,
  release: 0.02, // arrêt de l'oscillateur après la descente
});

/**
 * @param {number} time
 * @param {number} value
 * @param {'set'|'linear'|'exponential'} ramp
 */
function point(time, value, ramp) {
  return Object.freeze({ time, value, ramp });
}

/**
 * Partition de la fanfare.
 * Enveloppe de chaque voix : 0 au début, rampe linéaire à peak = gain * level en attack,
 * tenue jusqu'à hold, rampe exponentielle à floorGain en fin de note ; stop = fin + release.
 * @param {number} startTime  s, temps du contexte audio (fini, >= 0)
 * @param {number} [gain=VICTORY_MUSIC.gain]  dans ]0, 1]
 * @returns {ReadonlyArray<import('./monster-cries.js').SynthVoice>}  tableau gelé d'objets
 *   gelés, triés par début
 * @throws {TypeError} startTime ou gain non fini
 * @throws {RangeError} startTime < 0 ; gain hors ]0, 1]
 */
export function victorySchedule(startTime, gain = VICTORY_MUSIC.gain) {
  if (!Number.isFinite(startTime)) {
    throw new TypeError('startTime must be a finite number');
  }
  if (!Number.isFinite(gain)) {
    throw new TypeError('gain must be a finite number');
  }
  if (startTime < 0) {
    throw new RangeError('startTime must be >= 0');
  }
  if (gain <= 0 || gain > 1) {
    throw new RangeError('gain must be in ]0, 1]');
  }

  return Object.freeze(VICTORY_SYNTH.notes.map((note) => {
    const start = startTime + note.offset;
    const end = start + note.duration;
    const peak = gain * note.level;
    return Object.freeze({
      wave: note.wave,
      start,
      stop: end + VICTORY_SYNTH.release,
      frequency: Object.freeze([point(start, note.frequency, 'set')]),
      gain: Object.freeze([
        point(start, 0, 'set'),
        point(start + note.attack, peak, 'linear'),
        point(start + note.hold, peak, 'linear'),
        point(end, VICTORY_SYNTH.floorGain, 'exponential'),
      ]),
      filter: null,
    });
  }));
}
