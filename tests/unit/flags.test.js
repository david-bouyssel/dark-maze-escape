// Plan docs/design/drapeaux-langues.md : drapeaux SVG générés en code.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FLAGS, createFlagSvg } from '../../src/i18n/flags.js';
import { LOCALE_CODES } from '../../src/i18n/i18n.js';

function fakeDoc() {
  const make = (ns, tag) => {
    const attrs = new Map();
    return {
      namespaceURI: ns, tagName: tag, children: [],
      setAttribute(n, v) { attrs.set(n, String(v)); },
      getAttribute(n) { return attrs.has(n) ? attrs.get(n) : null; },
      appendChild(c) { this.children.push(c); return c; },
    };
  };
  return { createElementNS: make };
}

describe('flags.js', () => {
  test('un descripteur par code de LOCALE_CODES (9 codes)', () => {
    assert.equal(LOCALE_CODES.length, 9);
    assert.deepEqual(Object.keys(FLAGS).sort(), [...LOCALE_CODES].sort());
  });

  test('formes non vides, couleurs #hex valides', () => {
    for (const code of LOCALE_CODES) {
      assert.ok(FLAGS[code].shapes.length > 0, code);
      for (const s of FLAGS[code].shapes) {
        assert.match(s.fill, /^#[0-9a-fA-F]{6}$/, code);
      }
    }
  });

  test('createFlagSvg : namespace SVG, aria-hidden, viewBox, enfants', () => {
    const doc = fakeDoc();
    for (const code of LOCALE_CODES) {
      const svg = createFlagSvg(doc, code);
      assert.equal(svg.tagName, 'svg');
      assert.equal(svg.namespaceURI, 'http://www.w3.org/2000/svg');
      assert.equal(svg.getAttribute('aria-hidden'), 'true');
      assert.equal(svg.getAttribute('focusable'), 'false');
      assert.equal(svg.getAttribute('viewBox'), FLAGS[code].viewBox);
      assert.equal(svg.children.length, FLAGS[code].shapes.length);
      for (const child of svg.children) {
        assert.ok(['rect', 'path'].includes(child.tagName));
        assert.equal(child.namespaceURI, 'http://www.w3.org/2000/svg');
        assert.match(child.getAttribute('fill'), /^#/);
      }
    }
  });

  test('code inconnu ou invalide -> null', () => {
    const doc = fakeDoc();
    for (const bad of ['xx', '', 'FR', '__proto__', 'constructor', undefined, null, 42]) {
      assert.equal(createFlagSvg(doc, bad), null, String(bad));
    }
  });

  test('aucun innerHTML dans flags.js', () => {
    const src = readFileSync(fileURLToPath(new URL('../../src/i18n/flags.js', import.meta.url)), 'utf8');
    assert.doesNotMatch(src, /innerHTML/);
  });
});
