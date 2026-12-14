# Meilleurs scores sur l'écran de victoire (voie courte)

## Résumé
L'overlay de victoire (`#end-screen`) affiche le top 5 de la difficulté jouée, avec la ligne de la partie
actuelle en jaune si elle y figure. Hors périmètre : écran de défaite, écran `#scores-screen` (inchangé),
autres difficultés, stockage (aucune nouvelle écriture), format du cookie, `score.js`.

## Fichiers touchés
`src/index.html`, `src/main.js`, `src/styles.css`, `src/i18n/fr.js`, tests (`tests/functional/score-top5.test.js`).

## Comportement attendu
- Bloc `#end-top` : tableau (classe `score-table`), `<caption>`, colonnes `scores.rank`, `scores.score`,
  `scores.size`, corps `#end-top-body`. Aucun nouvel overlay, aucun élément focalisable.
- **Placé après `.end-buttons`** dans le DOM : « Rejouer » reste visible et focalisé sur petit écran, le
  tableau se lit en faisant défiler l'overlay (déjà `overflow-y: auto`). Ne pas le placer avant les boutons.
- Affiché seulement si victoire et `lastScore !== null` ; masqué (`hidden`) sinon, dont la défaite.
  Rendu dans `showEndScore()`, donc aussi au retour du replay.
- Lignes : `scoreTable[lastScore.difficulty]` (0 à 5, pas de ligne vide de remplissage), `textContent` seul.
- Ligne courante : **index `lastScore.rank - 1`**, jamais une comparaison de valeurs (à score égal, seule la
  partie actuelle est jaune). `rank === null` : aucune ligne surlignée.
- Ligne courante : classe `is-current`, texte jaune (nouvelle variable `--color-highlight: #ffd84a`), gras,
  plus un `<span class="sr-only">` « partie actuelle » (la couleur n'est pas le seul signal).
- Tableau compact (police 0,85 rem, cellules 2px 10px), styles limités à `.end-top`.
- Le tableau montre tout de suite le score final (le décompte de `#end-score-total` reste tel quel).
- `#end-score-rank`, « Revoir la partie », focus et animation de victoire : inchangés.

## Textes (`src/i18n/fr.js`)
- `end.topTitle` : « Meilleurs scores en {difficulty} »
- `end.topCurrent` : « (partie actuelle) »

## Cas de test
- Victoire, stockage vide : une ligne, en `is-current`.
- Victoire classée au milieu : ordre correct, seule la ligne `rank - 1` surlignée ; idem au 1er et au 5e rang.
- Égalité avec un ancien score : l'ancien n'est pas surligné, le nouveau (après lui) l'est.
- Hors top 5 (dont égalité avec le 5e) : 5 lignes, aucune surlignée.
- Titre et lignes de la difficulté jouée uniquement.
- Défaite, y compris après une victoire : `#end-top` masqué.
- Retour du replay : même tableau, même surlignage, une seule insertion / écriture du cookie.
- Focus sur `#replay-button` à l'ouverture ; « Rejouer » puis nouvelle victoire : pas de lignes dupliquées.

## Critères visuels
- V1 : gagner (stockage vide, 1280x720) : tableau titré à la difficulté jouée, ligne du score en jaune.
- V2 : gagner avec 5 meilleurs scores déjà enregistrés : 5 lignes blanches, aucune jaune, pas de rang.
- V3 : viewport 375x667, victoire : « Rejouer » visible sans défiler ; faire défiler montre les lignes entières.
- V4 : viewport 667x375, victoire : titre ou boutons non coupés, défilement jusqu'à la dernière ligne.
- V5 : perdre : aucun tableau.

## Risques
- Overlay plus haut : défilement attendu sur petit écran ; vérifier que le pied de page `.app-footer` ne
  recouvre rien et que le défilement tactile de l'overlay fonctionne.
