# Touches de déplacement selon la langue (plan court)

## Résumé
Libellés de touches répétés en dur dans chaque phrase d'aide. On les centralise par langue et on
les injecte via placeholders. Constat : `fr.js` est déjà exact pour AZERTY (KeyW=Z, KeyQ=A,
KeyA=Q) ; `en.js` exact pour QWERTY. Le gain est la centralisation + cohérence testée avec
`KEY_BINDINGS` pour fr/en et les langues à venir (es, it, de, pt). Hors périmètre : changer
`KEY_BINDINGS` (codes physiques), remapper les touches, détecter la disposition réelle du clavier.
La langue ne fait que présumer la disposition (fr = AZERTY, autres = QWERTY/QWERTZ ; W,A,S,D,Q,E
identiques en QWERTZ).

## Fichiers touchés
- `src/i18n/keys.js` (nouveau) : `KEY_LAYOUT = { fr: 'azerty' }`, défaut `'qwerty'` ;
  `KEY_LABELS` par disposition : lettre affichée par action, p.ex. azerty
  `{forward:'Z', back:'S', turnLeft:'A', turnRight:'E', strafeLeft:'Q', strafeRight:'D', map:'M'}` ;
  qwerty `{forward:'W', back:'S', turnLeft:'Q', turnRight:'E', strafeLeft:'A', strafeRight:'D', map:'M'}`.
  Export `keyParams(locale)` -> placeholders `{moveKeys}`, `{turnKeys}`, `{strafeKeys}`, `{mapKey}`
  (`moveKeys` = « Z S » / « W S », `turnKeys` = « A E » / « Q E », `strafeKeys` = « Q D » / « A D »).
- `src/i18n/i18n.js` : `t(key, params)` fusionne `keyParams(locale courant)` avec `params` (params
  explicites prioritaires). Obligatoire : `applyTranslations` appelle `t(key)` sans params pour
  `data-i18n` (fps.help est dans `index.html`).
- `src/i18n/fr.js`, `en.js` : `fps.help` et `rules.controlsKeyboard` utilisent `{moveKeys}`,
  `{turnKeys}`, `{strafeKeys}`. Le fr affiche donc toujours la forme actuelle (« Z S », « A E », « Q D ») ;
  accepter aussi « ZQSD » dans l'intitulé du test fonctionnel (`screens-navigation.test.js:254`, nom seul).
  M, P, X, Maj, Échap restent dans les phrases (identiques sur les dispositions ; M est
  physiquement `Semicolon` en AZERTY mais la lettre M s'affiche partout). Les futurs es/it/de/pt
  réutilisent les mêmes placeholders (aucun libellé de lettre en dur).
- Sans changement : `pause.message*` (« P »), `sound.mute/unmute` (« X »), `victory.skipHint`.
- `src/game/input.js` : commentaires seulement, aucun changement de logique.

## Comportement
Changer de langue (bouton FR/EN) change les lettres du texte d'aide et des règles au prochain
rendu, sans rechargement. Placeholder inconnu : comportement actuel de `t()` conservé.

## Tests (testeur)
- Unit `keys.test.js` : `keyParams('fr')` -> Z S / A E / Q D ; `keyParams('en')` -> W S / Q E / A D ;
  locale inconnue -> qwerty.
- Cohérence : pour chaque locale et chaque action, retrouver dans `KEY_BINDINGS` le code
  (`KeyW`...) ; convertir le code en lettre via table AZERTY (KeyW->Z, KeyQ->A, KeyA->Q, autres
  identiques) pour fr, identité pour les autres ; doit égaler la lettre affichée.
- `t('fps.help')` et `t('rules.controlsKeyboard')` : aucun `{` résiduel, contiennent les bonnes
  lettres, par langue disponible ; `t(key, {moveKeys:'X'})` écrase la valeur par défaut.
- Adapter `tests/unit/i18n.test.js:93` (texte fr attendu, inchangé si rendu identique ; sinon
  mettre à jour) et vérifier la parité des clés fr/en.
- Fonctionnel : bascule de langue met à jour `#fps-help` (data-i18n).

## Critères visuels
- V1 : écran de règles en fr : « Z S », « A E », « Q D » affichés, sans accolade `{}` visible.
- V2 : en jeu FPS en fr puis en en (bouton langue) : l'aide en bas affiche Z S/A E/Q D puis W S/Q E/A D.

## Risques
- Un clavier QWERTY avec navigateur en français verra des lettres fausses : limite connue, hors
  périmètre (pas de détection de disposition ; `navigator.keyboard.getLayoutMap` non retenu).
- Oublier le params par défaut dans `t()` laisserait `{moveKeys}` brut dans l'index.html.
