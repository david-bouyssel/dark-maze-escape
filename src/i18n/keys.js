/**
 * Libellés des touches de déplacement affichés dans les textes d'aide, selon la langue.
 * La langue ne fait que présumer la disposition du clavier (fr = AZERTY, autres = QWERTY/QWERTZ).
 * Les codes physiques réels restent dans `src/game/input.js` (KEY_BINDINGS).
 */

/** Disposition présumée par langue ; défaut 'qwerty'. */
export const KEY_LAYOUT = Object.freeze({ fr: 'azerty' });
const DEFAULT_LAYOUT = 'qwerty';

/** Lettre affichée par action et par disposition. */
export const KEY_LABELS = Object.freeze({
  azerty: Object.freeze({
    forward: 'Z',
    back: 'S',
    turnLeft: 'A',
    turnRight: 'E',
    strafeLeft: 'Q',
    strafeRight: 'D',
    map: 'M',
  }),
  qwerty: Object.freeze({
    forward: 'W',
    back: 'S',
    turnLeft: 'Q',
    turnRight: 'E',
    strafeLeft: 'A',
    strafeRight: 'D',
    map: 'M',
  }),
});

/**
 * Paramètres de texte {moveKeys}, {turnKeys}, {strafeKeys}, {mapKey} pour une langue.
 * Langue inconnue -> disposition QWERTY.
 * @param {unknown} locale
 * @returns {{moveKeys: string, turnKeys: string, strafeKeys: string, mapKey: string}}
 */
export function keyParams(locale) {
  const layout =
    typeof locale === 'string' && Object.hasOwn(KEY_LAYOUT, locale)
      ? KEY_LAYOUT[locale]
      : DEFAULT_LAYOUT;
  const k = KEY_LABELS[layout];
  return {
    moveKeys: `${k.forward} ${k.back}`,
    turnKeys: `${k.turnLeft} ${k.turnRight}`,
    strafeKeys: `${k.strafeLeft} ${k.strafeRight}`,
    mapKey: k.map,
  };
}
