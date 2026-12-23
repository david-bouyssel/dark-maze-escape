// Changement de langue avec des textes dynamiques à l'écran : pause, écran de fin, replay,
// libellé du canvas, format des nombres (vrai src/main.js sous DOM factice).
import { test, describe, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { fr } from '../../src/i18n/fr.js';
import { en } from '../../src/i18n/en.js';
import { setLocale } from '../../src/i18n/i18n.js';
import { loadMain, restoreGlobals, saveGlobals } from './main-dom.js';

const flag = (app, code) => app.el('lang-flags').children
  .find((button) => button.getAttribute('data-lang') === code).dispatch('click', {});
const label = (app) => app.el('maze-canvas').getAttribute('aria-label');

/** Partie 3 x 3 perdue sans bouger : le monstre rejoint le joueur. */
async function lose() {
  const app = await loadMain('?seed=5&w=3&h=3');
  app.click('fps-enter-button');
  for (let i = 0; i < 6000 && app.el('end-screen').hidden; i += 1) app.step();
  assert.equal(app.el('end-screen').hidden, false, 'défaite attendue');
  return app;
}

describe('langue changée en cours de partie', () => {
  before(saveGlobals);
  after(restoreGlobals);
  afterEach(() => setLocale('fr'));

  test('pause manuelle et pause automatique : message retraduit', async () => {
    const app = await loadMain('?seed=42&w=8&h=8');
    app.click('fps-enter-button');
    app.key('KeyP');
    assert.equal(app.el('pause-message').textContent, fr['pause.message']);
    flag(app, 'en');
    assert.equal(app.el('pause-message').textContent, en['pause.message']);
    app.key('KeyP');
    app.win.dispatch('blur', {});
    assert.equal(app.el('pause-message').textContent, en['pause.messageAuto']);
    flag(app, 'fr');
    assert.equal(app.el('pause-message').textContent, fr['pause.messageAuto']);
  });

  test('libellé du canvas : FPS, carte plein écran, vue de dessus', async () => {
    const app = await loadMain('?seed=42&w=8&h=8');
    app.click('fps-enter-button');
    flag(app, 'en');
    assert.equal(label(app), en['canvas.labelFps']);
    app.key('Tab');
    flag(app, 'fr');
    assert.equal(label(app), fr['canvas.labelFpsMap']);
    app.key('Tab');
    assert.equal(label(app), fr['canvas.labelFps']);
    app.click('fps-exit-button');
    app.click('quit-confirm-button');
    flag(app, 'en');
    assert.equal(label(app), en['canvas.label']);
  });

  test('écran de fin : titre, message et bilan retraduits, focus inchangé', async () => {
    const app = await lose();
    assert.equal(app.el('end-title').textContent, fr['end.lostTitle']);
    assert.match(app.el('end-stat-distance').textContent, /\d,\d/);
    app.el('end-new-maze-button').focus();
    flag(app, 'en');
    assert.equal(app.el('end-title').textContent, en['end.lostTitle']);
    assert.equal(app.el('end-message').textContent, en['end.lostMessage']);
    assert.ok(app.el('end-stat-time').textContent.startsWith(en['end.statTime'].split('{')[0]));
    assert.match(app.el('end-stat-distance').textContent, /\d\.\d/);
    assert.equal(app.doc.activeElement.id, 'end-new-maze-button');
  });

  test('replay d’une défaite : le titre reste celui de la défaite', async () => {
    const app = await lose();
    app.click('end-replay-button');
    assert.equal(app.el('replay-title').textContent, fr['replay.titleLost']);
    // applyTranslations relit cet attribut au changement de langue.
    assert.equal(app.el('replay-title').getAttribute('data-i18n'), 'replay.titleLost');
    flag(app, 'en');
    assert.equal(label(app), en['replay.canvasLabel']);
  });
});
