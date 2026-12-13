# T3 — « Toujours courir » : Verr Maj (bureau), bascule tactile (mobile)

## Résumé
Le bouton du haut et la touche R disparaissent. Bureau : le mode suit l'état réel de Verr Maj (Maj fait alors marcher, comme dans Doom). Mobile : bouton bascule en bas, dans le pavé d'actions. Aucun stockage.

## Fichiers
- Code : `src/game/input.js`, `src/game/touch-input.js`, `src/main.js`, `src/index.html`, `src/styles.css`, `src/i18n/fr.js` ; doc : `docs/agents/architecture.md`, `docs/agents/testing.md` (entrées).
- Tests : `tests/unit/{input,touch-input,i18n}.test.js`, `tests/functional/fps-always-run.test.js` ; les DOM factices qui citent `always-run-button` peuvent le perdre.

## Comportement
- `input.js` : retirer `KeyR` de `KEY_BINDINGS` (garder `ACTION.TOGGLE_RUN`, réservée au tactile). `computeIntent` inchangé (XOR). Ajouter en pur, objets gelés : `createRunMode()` -> `{ capsLock: false, alwaysRun: false }` ; `syncCapsLock(mode, capsLock)` : si booléen différent de `mode.capsLock`, `{ capsLock, alwaysRun: capsLock }`, sinon même référence ; `toggleRunMode(mode)` : inverse `alwaysRun`, garde `capsLock`.
- `main.js` : lire `event.getModifierState?.('CapsLock')` sur `keydown`, `keyup` et `pointerdown` de souris (`pointerType === 'mouse'`, jamais tactile), AVANT tout filtre (écran, vue, Ctrl/Alt, pause, répétition). Pas de compteur d'appuis, pas de `preventDefault` ajouté. Verr Maj déjà actif est pris en compte au premier clic ou à la première touche.
- Conflit clavier/tactile (hybride) : la dernière action gagne ; une touche sans changement de Verr Maj n'écrase pas la bascule tactile.
- Retirer `#always-run-button`, `toggleAlwaysRun` lié à R, ses entrées dans `PAUSED_KEY_HANDLERS` et dans l'exception de fin de manche.
- Verr Maj actif : ZQSD/WASD, M, P, X passent par `event.code`, donc rien à changer (à tester).
- Tactile : `TOGGLE_RUN` ajouté à `TOUCH_ACTIONS`, non maintenu (`pressTouch` l'ignore, comme Carte/Pause) ; ignoré en pause et en fin de manche. Bouton `data-action="toggleRun"` juste après « Courir », `aria-pressed="false"` mis à jour à chaque changement (Verr Maj compris), `data-i18n-aria-label`.
- Style : `[aria-pressed="true"]` aussi visible que `.is-pressed` ; libellé sur deux lignes autorisé ; 6 boutons en 3 x 2 (retirer la règle pleine largeur de « Pause »).
- Mode conservé entre manches et vues, comme aujourd'hui.

## Textes (`fr.js`)
- Supprimer `run.alwaysOn`, `run.alwaysOff`. Ajouter `touch.alwaysRun` et `touch.alwaysRunLabel` : « Toujours courir ».
- `fps.help` : « … Courir : Maj — Toujours courir : Verr Maj (Maj : marcher) — Carte : M … ».
- `fps.helpTouch` : « … « Courir » accélère ; « Toujours courir » active ou coupe la course permanente (« Courir » fait alors marcher). « Pause » arrête la partie. »
- Pour T7 (`rules.*`) : `controlsKeyboard` : « Verr Maj : toujours courir (Maj fait alors marcher). » au lieu de « R : … » ; `controlsTouch` : ajouter « « Toujours courir » bascule la course permanente. » ; `monsterNoise` : « tiens Maj (ou « Courir » au tactile) pour marcher ». `i18n.test.js` exige la lettre R (`KeyR`) : à retirer dès T3.

## Cas de test
- Unitaires : `KeyR` -> `null` ; `syncCapsLock` (changement, identique, non booléen) ; bascule tactile puis sync identique : conservée ; `touchActionFor('toggleRun')` ; `pressTouch` l'ignore ; textes.
- Fonctionnels : Verr Maj (vrai/faux) course x1,8 / marche ; avec Maj : marche ; activé avant « Jouer », en pause, en fin de manche ; `KeyW` + `key:'W'` + Verr Maj avance ; R sans effet ni `preventDefault` ; événement sans `getModifierState` sans erreur ; tap bascule `aria-pressed` deux fois, sans effet en pause.

## Critères visuels
- V1 — bureau, vue FPS : en haut, aucun bouton « Toujours courir » ; l'aide cite Verr Maj, plus R.
- V2 — 375 x 812 : pavé d'actions 3 x 2 avec « Toujours courir » en bas, lisible, sans débordement.
- V3 — même vue, après un tap : bouton mis en évidence ; second tap : aspect normal.
- V4 — même vue, `keydown` avec `modifierCapsLock: true` : bouton en évidence.
- V5 — 812 x 375 : pavé et canvas entiers, pas de défilement.

## Points d'attention
- Bureau : plus d'indicateur à l'écran, seul le voyant clavier renseigne (demande explicite).
- Option Windows « Maj désactive Verr Maj » : Maj coupe alors le mode au lieu de faire marcher (état réel suivi). Linux/macOS : l'état peut n'être juste qu'à l'événement suivant.
