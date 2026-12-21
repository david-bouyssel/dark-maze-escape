import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../src/styles.css', import.meta.url), 'utf8');

test('aucune @media avec liste a virgules entre parentheses imbriquees', () => {
  assert.doesNotMatch(css, /@media\s*\(\s*\([^)]*\)\s*,/);
});
