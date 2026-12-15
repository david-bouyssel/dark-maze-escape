# Carte : touche Tab (remplace M) — plan court

## Résumé
En desktop, la touche Tab (`event.code === 'Tab'`) bascule mini-carte / carte plein écran, comme dans Doom. M (`KeyM`) et `Semicolon` (M AZERTY) ne font plus rien. Bouton tactile « Carte » inchangé. Hors périmètre : autres touches, logique automap.

## Fichiers touchés
- `src/game/input.js` : `KEY_BINDINGS` : retirer `KeyM` et `Semicolon`, ajouter `Tab: ACTION.TOGGLE_MAP`. Adapter les commentaires.
- `src/main.js` `boundKeyDownAction` (l.1392) : retourner `null` si `event.shiftKey && event.code === 'Tab'` (Maj+Tab garde son comportement navigateur). Reste inchangé : `onKeyDown` (l.1680) ignore déjà `event.repeat`.
- `src/i18n/fr.js` l.28 et l.83 : « Carte : M » -> « Carte : Tab » ; « M : carte. » -> « Tab : carte. ».
- `src/i18n/en.js` l.29 et l.84 : « Map: M » -> « Map: Tab » ; « M: map. » -> « Tab: map. ».
- Pas d'autre fichier de langue (es/it/de/pt absents). S'il en existe à l'implémentation : même mise à jour, mêmes clés `fps.help`, `rules.controlsKeyboard`.
- `README.md` / `docs/agents/*` / `AGENTS.md` : grep « touche M » / « M ) » et corriger (AGENTS mentionne « carte plein écran avec la touche M »).

## Comportement attendu
- Tab, en vue FPS en jeu (ni pause, ni fin, ni victoire, ni replay, ni règles/scores, sans Ctrl/Méta/Alt) : `preventDefault` + bascule, une fois par appui (pas de répétition).
- Partout ailleurs, Tab garde son comportement natif (déjà garanti : `onKeyDown` rend la main avant `preventDefault` en pause/fin/replay/écrans ; l.1649-1654). Pas de piège de focus en menus.
- Maj+Tab en FPS : non géré, comportement natif.
- Dans la vue de dessus (hors FPS) : Tab natif.
- `onKeyUp` : `pressedActions.delete(TOGGLE_MAP)` inoffensif, inchangé.
- M / `Semicolon` en FPS : `actionForCode` renvoie `null`, aucun effet (pas de preventDefault).

## Tests à adapter / ajouter
- `tests/unit/input.test.js` : Tab -> TOGGLE_MAP ; KeyM, Semicolon -> `null`.
- `tests/unit/security-automap.test.js` (~l.171), `tests/unit/screens.test.js` (~l.115), `tests/unit/i18n.test.js` (~l.470), `security-fps-robustness.test.js` : remplacer M par Tab dans attentes et textes d'aide ; vérifier fr/en mêmes clés.
- `tests/functional/security-fps-keyboard.test.js` (~l.411) : retirer 'Tab' des touches non liées, y mettre `KeyM`/`Semicolon`. Ajouter : Tab FPS -> `defaultPrevented` vrai ; Maj+Tab -> faux et carte inchangée ; Tab répété -> une seule bascule.
- `tests/functional/security-pause.test.js`, `fps-automap.test.js`, `fps-victory.test.js`, `screens-navigation.test.js` : remplacer M par Tab. Ajouter : Tab en pause, fin de partie, victoire, replay, règles : `defaultPrevented` faux et carte inchangée.
- Grep `KeyM|Semicolon|touche M|: M` dans `tests/` : aucun reste.

## Critères visuels (seed fixe, vue FPS)
- V1 : après un appui sur Tab, la carte plein écran est ouverte, joueur visible.
- V2 : second appui sur Tab : retour à la mini-carte en bas à gauche, vue FPS normale.
- V3 : appui sur M : aucun changement (mini-carte).
- V4 : l'aide FPS affiche « Carte : Tab » ; la fenêtre de règles affiche « Tab : carte ».

## Risques
- Tab ouvre la carte mais `preventDefault` empêche de sortir du canvas au clavier en jeu : Échap reste la sortie. Acceptable (même contrat que ZQSD).
- Faux positifs de tests : anciens tests listant 'Tab' comme non lié.
