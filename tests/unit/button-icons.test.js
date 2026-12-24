// Chaque bouton .button porte un mot et un pictogramme dessiné par styles.css (data-icon).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (file) => readFileSync(new URL(`../../src/${file}`, import.meta.url), 'utf8');
const html = read('index.html');
const css = read('styles.css');
const main = read('main.js');
const hasRule = (icon) => css.includes(`.button[data-icon="${icon}"] {`);

test('index.html : chaque .button a un data-icon dessiné par styles.css', () => {
  const buttons = html.match(/<button[^>]*class="button[ "][^>]*>/g);
  assert.ok(buttons.length >= 20);
  for (const button of buttons) {
    const icon = button.match(/data-icon="([^"]+)"/)?.[1];
    assert.ok(icon && hasRule(icon), button);
  }
});

test('main.js : les pictogrammes changés en cours de partie existent', () => {
  const icons = [...main.matchAll(/setIcon\(\w+, ([^;{]+)\);/g)].flatMap((m) => m[1].match(/'[^']+'/g));
  assert.ok(icons.length >= 6);
  for (const icon of icons) assert.ok(hasRule(icon.slice(1, -1)), icon);
});
