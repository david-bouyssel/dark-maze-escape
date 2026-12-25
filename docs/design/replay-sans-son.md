# Replay sans bouton « Couper le son » (T3, plan court)

## Résumé
Le bouton son est masqué pendant le replay et revient à l'écran de fin. Vaut pour les deux
versions, sur ordinateur et en mode tactile. Aucun texte nouveau.

## Fichiers touchés
- `src/main.js` : `openReplay` et `closeReplay`.

## Comportement attendu
- `openReplay` : masque `#sound-toggle-button` une fois l'écran REPLAY réellement affiché
  (pas si la fonction sort avant).
- `closeReplay` (bouton de retour ou Échap) : le réaffiche, avec le même libellé, le même
  `aria-pressed` et le même état du son.
- Quitter la partie, rejouer ou changer de labyrinthe : visibilité inchangée par rapport à
  aujourd'hui.
- Touche X en replay : elle doit rester inerte. Elle l'est déjà (`onKeyDown` ne traite
  qu'Échap en replay) : aucun code à ajouter, seulement un test de non-régression.

## Cas de test
- Écran de fin (victoire et défaite) : bouton visible.
- « Revoir la partie » : bouton masqué.
- Retour par bouton, puis par Échap : bouton visible.
- Son coupé avant le replay : toujours coupé au retour, libellé « Rétablir le son… ».
- Touche X en replay : libellé, `aria-pressed` et état du son inchangés.
- Après un aller-retour, X fonctionne de nouveau sur l'écran de fin.

## Critères visuels
- V1 : fin de manche, « Revoir la partie » : aucun bouton son à l'écran.
- V2 : retour à l'écran de fin : le bouton son est de nouveau visible.

## Points d'attention
- Un son de fin encore en cours à l'ouverture du replay ne peut pas être coupé pendant le
  replay. Il est bref : accepté.
