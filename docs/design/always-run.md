# Mode « toujours courir » (T2, plan court)

**Résumé** : bascule « Toujours courir ». Activée, on court sans tenir Maj ; Maj (ou le
bouton tactile « Courir ») fait alors marcher (inversion classique). Désactivée par
défaut, non stockée (perdue au rechargement), conservée entre les manches comme le son.

**Fichiers touchés**
- `src/game/input.js` : `ACTION.TOGGLE_RUN = 'toggleRun'`, `KEY_BINDINGS.KeyR`
  (R en AZERTY et QWERTY) ; `computeIntent(pressedActions, options = {})` :
  `run = runHeld !== (options.alwaysRun === true)` ; `options` non objet -> `TypeError` ;
  `TOGGLE_RUN` ignoré dans l'intention.
- `src/main.js` : `let alwaysRun = false` ; `toggleAlwaysRun()` (libellé + `aria-pressed`
  du bouton) ; `R` sans répétition en FPS, aussi en pause et sur l'écran de fin (comme X,
  via `PAUSED_KEY_HANDLERS` et la garde de fin de partie) ; `computeIntent(…, { alwaysRun })`.
- `src/index.html` : `#always-run-button` dans `.view-controls`, visible en FPS seulement
  (même règle que `#sound-toggle-button`, utilisable au doigt).
- `src/i18n/fr.js` : `run.alwaysOn` « Toujours courir : activé (R) », `run.alwaysOff`
  « Toujours courir : désactivé (R) » ; `fps.help` complété « — Toujours courir : R » ;
  `fps.helpTouch` : « … « Courir » accélère (ou fait marcher si « Toujours courir » est
  activé) ».
- `docs/agents/architecture.md` (Intent, input.js), `docs/agents/testing.md` (`KeyR`).

**Contrat avec T3** : « courir » = `intent.run` **effectif** (après inversion). En mode
toujours courir, le joueur attire donc le monstre en Normal et Cauchemar dès qu'il se
déplace ; il doit tenir Maj pour marcher discrètement. À dire dans les règles (T7).

**Cas de test**
- `input.test.js` : `KeyR` -> `toggleRun` ; `computeIntent` sans options = comportement
  actuel ; `alwaysRun` vrai sans Maj -> `run` vrai, avec Maj -> faux ; `alwaysRun` non
  booléen traité comme faux ; `options` `null` -> `TypeError` ; `toggleRun` n'influe pas
  sur `move/strafe/turn` ; gel.
- Fonctionnel (faux DOM) : bouton masqué hors FPS ; R bascule libellé et `aria-pressed` ;
  R répété ignoré ; R en pause et sur l'écran de fin ; état conservé après « Rejouer » ;
  joueur plus rapide en mode toujours courir (distance parcourue sur 1 s ≈ ×1,8).
- `i18n.test.js` : nouvelles clés ; `ELEMENT_IDS` des faux DOM : `always-run-button`.

**Critères visuels**
- **V1** — en FPS : bouton « Toujours courir : désactivé (R) » près de « Couper le son ».
- **V2** — après `KeyR` : libellé « … activé (R) », style pressé identique au bouton son.
