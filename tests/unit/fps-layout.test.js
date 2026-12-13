// Plan docs/design/vue-3d-visible.md (T2), §Cas de test : mise en page FPS en CSS seul.
// Lecture de src/styles.css, comme fps-mouse-look.test.js. Les règles générales FPS
// doivent précéder la première media query (elles valent sur tous les écrans) ; les
// règles compactes, qui l'emportent, sont dans les media queries.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const css = readFileSync(fileURLToPath(new URL('../../src/styles.css', import.meta.url)), 'utf8');
const COMPACT_MEDIA = css.indexOf('@media (pointer: coarse), (max-width: 600px)');

/** Position de la première occurrence de `pattern`, avec contrôle qu'elle précède le bloc compact. */
function generalRuleIndex(pattern, label) {
  const match = pattern.exec(css);
  assert.ok(match, `${label} absent de styles.css`);
  assert.ok(match.index < COMPACT_MEDIA, `${label} doit précéder les règles compactes`);
  return match.index;
}

describe('mise en page FPS (styles.css, plan vue-3d-visible)', () => {
  test('.app en FPS : 100vh avec repli 100dvh, hors de toute media query', () => {
    const index = generalRuleIndex(
      /body\.fps-active \.app \{[^}]*height:\s*100vh;\s*height:\s*100dvh;[^}]*\}/,
      'règle .app FPS 100vh/100dvh',
    );
    assert.ok(index >= 0);
  });

  test('.app en FPS : padding et gap à 8px, hors de toute media query', () => {
    generalRuleIndex(
      /body\.fps-active \.app \{[^}]*padding:\s*8px;[^}]*gap:\s*8px;[^}]*\}/,
      'padding/gap .app FPS',
    );
  });

  test('en-tête et #maze-info masqués en FPS, hors de toute media query', () => {
    generalRuleIndex(
      /body\.fps-active \.app-header,\s*body\.fps-active #maze-info \{\s*display:\s*none;\s*\}/,
      'masquage de .app-header et #maze-info en FPS',
    );
  });

  test('#maze-stage en FPS : flex 1 1 0, hauteur auto, minimum 160px, sans débordement', () => {
    generalRuleIndex(
      /body\.fps-active #maze-stage \{[^}]*flex:\s*1 1 0;[^}]*height:\s*auto;[^}]*min-height:\s*160px;[^}]*overflow:\s*hidden;[^}]*\}/,
      'règle #maze-stage FPS',
    );
  });

  test('plus aucune hauteur 50vh dans la feuille de style', () => {
    assert.doesNotMatch(css, /50vh/);
  });

  test('compact : la zone de jeu prend le reste et sa première rangée a 160px minimum', () => {
    assert.match(
      css,
      /body\.fps-active \.play-area \{[^}]*flex:\s*1 1 0;[^}]*min-height:\s*0;[^}]*grid-template-rows:\s*minmax\(160px,\s*1fr\)\s*auto;[^}]*\}/,
    );
  });

  test('compact : la règle de fin masque les boutons tactiles quand #end-screen est affiché', () => {
    const match = /\.play-area:has\(#end-screen:not\(\[hidden\]\)\) \.touch-pad:not\(\[hidden\]\) \{\s*display:\s*none;?\s*\}/.exec(css);
    assert.ok(match, 'règle :has(#end-screen:not([hidden])) absente');
    assert.ok(match.index > css.indexOf('body.fps-active .touch-pad:not([hidden])'), 'doit suivre l\'affichage des boutons');
  });

  test('hors FPS, .stage garde sa hauteur actuelle', () => {
    assert.match(css, /\.stage \{[^}]*height:\s*min\(75vh,\s*100vw - 32px\);[^}]*\}/);
  });
});
