# Mode tactile : bouton du son sans « (touche X) » (T1, plan court)

## Résumé
En mode tactile, le bouton son affiche « Couper le son » / « Rétablir le son » sans mention
de touche. Ailleurs, libellés inchangés. Hors périmètre : écran des règles, touche X.

## Mode tactile (détection commune à T1 et T2)
- Vrai si `window.matchMedia('(pointer: coarse), (max-width: 600px)').matches` : même requête
  que la mise en page tactile de `src/styles.css`. `matchMedia` absent ou qui lève : faux.
- Une seule fonction dans `src/main.js`, réutilisée par T2.
- L'évènement `change` de la requête rafraîchit les libellés déjà affichés.

## Fichiers touchés
- `src/main.js`
- `src/i18n/{fr,en,es,it,de,pt,zh,ja,ko}.js` : clés `sound.muteTouch`, `sound.unmuteTouch`,
  égales au texte actuel moins la parenthèse (fr : « Couper le son », « Rétablir le son »).

## Comportement attendu
- La clé suit deux états : son coupé ou non, tactile ou non.
- La règle s'applique au chargement, au clic, au changement de langue et au changement de la
  requête média.
- Poser la clé avec `setI18nKey` (et non `textContent` seul), sinon `applyTranslations`
  remet `sound.mute`. `index.html` garde `data-i18n="sound.mute"`.
- `aria-pressed`, icône et état du son inchangés.

## Cas de test
- Sans `matchMedia` ou sans correspondance : libellés avec « (touche X) » (tests actuels verts).
- Tactile : libellé sans mention, avant et après clic.
- Tactile puis changement de langue : reste sans mention, état coupé conservé.
- `change` de la requête média : le libellé bascule dans les deux sens.
- 9 langues : clés `*Touch` présentes, non vides, sans « X ».

## Critères visuels
- V1 : fenêtre de 375 px, partie en Fuite : le bouton affiche « Couper le son », sans parenthèse.
- V2 : même fenêtre, après un appui : « Rétablir le son », sans parenthèse.
- V3 : fenêtre d'ordinateur (1280 px) : « Couper le son (touche X) ».

## Points d'attention
- Une fenêtre d'ordinateur de 600 px ou moins compte comme tactile (boutons tactiles affichés).
- Une tablette avec clavier (`pointer: coarse`) perd la mention ; la touche X reste active.
