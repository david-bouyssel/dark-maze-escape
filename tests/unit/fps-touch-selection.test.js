// Non-régression du bug de focus tactile : en vue FPS, aucun élément du jeu ne doit
// pouvoir être sélectionné ni afficher le menu d'appui long (lecture de src/styles.css,
// comme fps-layout.test.js). Le champ de partage reste hors de la vue FPS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Fins de ligne normalisées : sous Windows, git peut extraire le fichier en CRLF.
const css = readFileSync(fileURLToPath(new URL('../../src/styles.css', import.meta.url)), 'utf8')
  .replace(/\r\n/g, '\n');

/** Corps de la règle dont le sélecteur contient `selector`, ou '' si absente. */
function ruleBody(selector) {
  const start = css.indexOf(selector);
  if (start < 0) return '';
  const open = css.indexOf('{', start);
  const close = css.indexOf('}', open);
  return css.slice(open + 1, close);
}

test('body.fps-active et ses descendants : user-select none (préfixe inclus)', () => {
  const body = ruleBody('body.fps-active,\nbody.fps-active *');
  assert.match(body, /-webkit-user-select:\s*none;/);
  assert.match(body, /(^|[\s;])user-select:\s*none;/);
});

test('body.fps-active et ses descendants : pas de menu d\'appui long ni de surbrillance tactile', () => {
  const body = ruleBody('body.fps-active,\nbody.fps-active *');
  assert.match(body, /-webkit-touch-callout:\s*none;/);
  assert.match(body, /-webkit-tap-highlight-color:\s*transparent;/);
});

test('zone de jeu FPS : touch-action manipulation (pas de zoom double tap)', () => {
  const body = ruleBody('body.fps-active .app,\nbody.fps-active .play-area');
  assert.match(body, /touch-action:\s*manipulation;/);
});

test('la règle de sélection FPS précède les règles compactes (valable sur tous les écrans)', () => {
  const index = css.indexOf('body.fps-active,\nbody.fps-active *');
  const compact = css.indexOf('@media (pointer: coarse), (max-width: 600px)');
  assert.ok(index >= 0, 'règle de sélection FPS absente');
  assert.ok(compact > index, 'la règle doit précéder le bloc compact');
});
