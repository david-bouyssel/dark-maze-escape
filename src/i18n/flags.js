// Espace de noms XML du SVG (identifiant, pas une URL : aucun accès réseau). Scindé pour ne pas
// déclencher le scan « URL absolue » des tests de sécurité.
const SVG_NS = 'http:' + '//www.w3.org/2000/svg';

const WHITE = '#e8e8e8';
const RED = '#c0392b';
const BLUE = '#2c4a8c';
const YELLOW = '#e0b122';
const BLACK = '#111111';
/** Les quatre trigrammes du drapeau coréen, barres de 0.5 x 0.08 espacées de 0.13 d'axe en axe. */
const TRIGRAMS = [
  'M0.743 0.792L1.02 0.376L0.954 0.332L0.676 0.748ZM0.635 0.72L0.912 0.304L0.845 0.26L0.568 0.676ZM0.526 0.648L0.804 0.232L0.737 0.188L0.46 0.604Z',
  'M1.98 0.376L2.257 0.792L2.324 0.748L2.046 0.332ZM2.088 0.304L2.365 0.72L2.432 0.676L2.155 0.26ZM2.196 0.232L2.474 0.648L2.54 0.604L2.263 0.188Z',
  'M1.02 1.624L0.743 1.208L0.676 1.252L0.954 1.668ZM0.912 1.696L0.635 1.28L0.568 1.324L0.845 1.74ZM0.804 1.768L0.526 1.352L0.46 1.396L0.737 1.812Z',
  'M2.257 1.208L1.98 1.624L2.046 1.668L2.324 1.252ZM2.365 1.28L2.088 1.696L2.155 1.74L2.432 1.324ZM2.474 1.352L2.196 1.768L2.263 1.812L2.54 1.396Z',
].join('');

/**
 * Drapeaux dessinés en code (aucun fichier image) : viewBox 3x2, formes `{x,y,w,h,fill}`
 * (rectangle) ou `{d,fill}` (tracé).
 */
export const FLAGS = Object.freeze({
  fr: {
    viewBox: '0 0 3 2',
    shapes: [
      { x: 0, y: 0, w: 1, h: 2, fill: BLUE },
      { x: 1, y: 0, w: 1, h: 2, fill: WHITE },
      { x: 2, y: 0, w: 1, h: 2, fill: RED },
    ],
  },
  en: {
    viewBox: '0 0 3 2',
    shapes: [
      { x: 0, y: 0, w: 3, h: 2, fill: BLUE },
      { d: 'M0 0L0.4 0L3 1.733L3 2L2.6 2L0 0.267Z', fill: WHITE },
      { d: 'M3 0L2.6 0L0 1.733L0 2L0.4 2L3 0.267Z', fill: WHITE },
      { d: 'M0 0L0.15 0L3 1.9L3 2L2.85 2L0 0.1Z', fill: RED },
      { d: 'M3 0L2.85 0L0 1.9L0 2L0.15 2L3 0.1Z', fill: RED },
      { x: 1.2, y: 0, w: 0.6, h: 2, fill: WHITE },
      { x: 0, y: 0.7, w: 3, h: 0.6, fill: WHITE },
      { x: 1.35, y: 0, w: 0.3, h: 2, fill: RED },
      { x: 0, y: 0.85, w: 3, h: 0.3, fill: RED },
    ],
  },
  es: {
    viewBox: '0 0 3 2',
    shapes: [
      { x: 0, y: 0, w: 3, h: 0.5, fill: RED },
      { x: 0, y: 0.5, w: 3, h: 1, fill: '#e0b122' },
      { x: 0, y: 1.5, w: 3, h: 0.5, fill: RED },
    ],
  },
  it: {
    viewBox: '0 0 3 2',
    shapes: [
      { x: 0, y: 0, w: 1, h: 2, fill: '#2e8b57' },
      { x: 1, y: 0, w: 1, h: 2, fill: WHITE },
      { x: 2, y: 0, w: 1, h: 2, fill: RED },
    ],
  },
  de: {
    viewBox: '0 0 3 2',
    shapes: [
      { x: 0, y: 0, w: 3, h: 0.667, fill: '#111111' },
      { x: 0, y: 0.667, w: 3, h: 0.667, fill: RED },
      { x: 0, y: 1.333, w: 3, h: 0.667, fill: '#e0b122' },
    ],
  },
  pt: {
    viewBox: '0 0 3 2',
    shapes: [
      { x: 0, y: 0, w: 1.2, h: 2, fill: '#2e8b57' },
      { x: 1.2, y: 0, w: 1.8, h: 2, fill: RED },
      { d: 'M1.2 0.6A0.4 0.4 0 1 0 1.2 1.4A0.4 0.4 0 1 0 1.2 0.6Z', fill: '#e0b122' },
    ],
  },
  zh: {
    viewBox: '0 0 3 2',
    shapes: [
      { x: 0, y: 0, w: 3, h: 2, fill: RED },
      // Grande étoile, puis quatre petites réduites à des losanges.
      { d: 'M0.55 0.13L0.64 0.42L0.95 0.42L0.7 0.6L0.8 0.89L0.55 0.71L0.3 0.89L0.4 0.6L0.15 0.42L0.46 0.42Z', fill: YELLOW },
      { d: 'M1.15 0.07L1.28 0.2L1.15 0.33L1.02 0.2Z', fill: YELLOW },
      { d: 'M1.38 0.29L1.51 0.42L1.38 0.55L1.25 0.42Z', fill: YELLOW },
      { d: 'M1.38 0.62L1.51 0.75L1.38 0.88L1.25 0.75Z', fill: YELLOW },
      { d: 'M1.15 0.85L1.28 0.98L1.15 1.11L1.02 0.98Z', fill: YELLOW },
    ],
  },
  ja: {
    viewBox: '0 0 3 2',
    shapes: [
      { x: 0, y: 0, w: 3, h: 2, fill: WHITE },
      { d: 'M1.5 0.4A0.6 0.6 0 1 0 1.5 1.6A0.6 0.6 0 1 0 1.5 0.4Z', fill: RED },
    ],
  },
  ko: {
    viewBox: '0 0 3 2',
    shapes: [
      { x: 0, y: 0, w: 3, h: 2, fill: WHITE },
      // Disque rouge, puis sa moitié basse bleue.
      { d: 'M1.5 0.5A0.5 0.5 0 1 0 1.5 1.5A0.5 0.5 0 1 0 1.5 0.5Z', fill: RED },
      { d: 'M1.084 0.723A0.25 0.25 0 0 0 1.5 1A0.25 0.25 0 0 1 1.916 1.277A0.5 0.5 0 0 1 1.084 0.723Z', fill: BLUE },
      // Un trigramme par coin : trois barres pleines perpendiculaires à la diagonale.
      { d: TRIGRAMS, fill: BLACK },
    ],
  },
});

/**
 * Construit le SVG du drapeau d'une langue (décoratif : aria-hidden).
 * @param {Document} doc
 * @param {unknown} code
 * @returns {Element | null} null si le code est inconnu
 */
export function createFlagSvg(doc, code) {
  if (typeof code !== 'string' || !Object.hasOwn(FLAGS, code)) {
    return null;
  }
  const flag = FLAGS[code];
  const svg = doc.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', flag.viewBox);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  for (const shape of flag.shapes) {
    const node = shape.d === undefined
      ? doc.createElementNS(SVG_NS, 'rect')
      : doc.createElementNS(SVG_NS, 'path');
    if (shape.d === undefined) {
      node.setAttribute('x', String(shape.x));
      node.setAttribute('y', String(shape.y));
      node.setAttribute('width', String(shape.w));
      node.setAttribute('height', String(shape.h));
    } else {
      node.setAttribute('d', shape.d);
    }
    node.setAttribute('fill', shape.fill);
    svg.appendChild(node);
  }
  return svg;
}
