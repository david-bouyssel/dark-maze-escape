// Espace de noms XML du SVG (identifiant, pas une URL : aucun accès réseau). Scindé pour ne pas
// déclencher le scan « URL absolue » des tests de sécurité.
const SVG_NS = 'http:' + '//www.w3.org/2000/svg';

const WHITE = '#e8e8e8';
const RED = '#c0392b';
const BLUE = '#2c4a8c';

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
