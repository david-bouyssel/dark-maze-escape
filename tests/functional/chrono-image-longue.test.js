// Image longue (page gelée, machine lente) : joueur et monstre avancent d'au plus MOVEMENT.maxDt,
// donc le chrono, le délai de tir et l'horloge du replay n'avancent pas davantage. Câblage réel de
// src/main.js sous DOM factice.
import '../french-navigator.js';
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { loadMain, saveGlobals, restoreGlobals } from './main-dom.js';

/** « Temps : 1:05 » -> 65. */
function seconds(text) {
  const match = /(\d+):(\d{2})/.exec(text);
  assert.ok(match, `durée introuvable : ${text}`);
  return Number(match[1]) * 60 + Number(match[2]);
}

describe('image longue : le temps de jeu suit la simulation', () => {
  before(saveGlobals);
  after(restoreGlobals);

  test('gel de 60 s : le chrono du bilan ne compte pas le gel', async () => {
    // 2 x 2 : le monstre rejoint toujours un joueur immobile en quelques secondes.
    const app = await loadMain('?seed=42&w=2&h=2');
    app.click('fps-enter-button');
    app.step();
    app.step();
    app.stall(60000);
    let frames = 0;
    while (app.el('end-screen').hidden && frames < 60 * 60) {
      app.step();
      frames += 1;
    }
    assert.equal(app.el('end-screen').hidden, false, 'manche finie');
    const simulated = (frames + 2) * 0.016 + 0.1;
    assert.ok(seconds(app.el('end-stat-time').textContent) <= Math.ceil(simulated),
      `${app.el('end-stat-time').textContent} pour ${simulated.toFixed(1)} s simulées`);
  });

  test('Chasse, gel de 3 s : le délai de tir reste en cours', async () => {
    const app = await loadMain('?seed=42&w=16&h=16&v=shooter&m=1');
    app.click('fps-enter-button');
    app.step();
    app.key('ControlLeft', 'keydown', { ctrlKey: true });
    app.step();
    app.key('ControlLeft', 'keyup');
    assert.equal(app.el('fire-cooldown').hidden, false, 'tir parti');
    app.stall(3000);
    assert.equal(app.el('fire-cooldown').hidden, false, 'délai toujours en cours après le gel');
  });
});

describe('popin des règles : rien de focalisable derrière le voile', () => {
  before(saveGlobals);
  after(restoreGlobals);

  test('pied de page inerte sous les règles, actif après retour', async () => {
    const app = await loadMain();
    app.click('version-escape-button');
    assert.ok(!app.el('app-footer').inert);
    app.click('title-rules-button');
    assert.equal(app.el('app-footer').inert, true);
    app.click('rules-back-button');
    assert.equal(app.el('app-footer').inert, false);
  });
});
