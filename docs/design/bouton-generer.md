# Retirer le bouton « Nouveau labyrinthe » de l'écran de choix (T4, plan court)

## Résumé
On garde « Générer » et on retire `#new-maze-button`. « Nouveau labyrinthe » de l'écran de fin
(`#end-new-maze-button`, `end.newMaze`) ne change pas. Le champ graine est rempli après chaque génération :
sans correctif, « Générer » referait toujours le même labyrinthe.

## Comportement attendu
- « Générer » (clic ou Entrée), champ graine vide **ou égal à la graine du labyrinthe affiché** : graine au hasard.
- Autre graine saisie : ce labyrinthe est reproduit. Saisie invalide : `errors.seed`, comme aujourd'hui.
- Conséquence voulue : changer la taille sans toucher à la graine donne aussi une nouvelle graine.
- Lien partagé au chargement et écran de fin : inchangés.

## Fichiers
- `src/index.html` : supprimer la ligne `#new-maze-button`.
- `src/main.js` : supprimer `newMazeButton` et son écouteur. Dans le seul écouteur `submit`, sans nouvel état :
  `generateFromForm({ forceRandomSeed: currentMaze !== null && seedInput.value === String(currentMaze.seed) })`.
  `generateFromForm` ne change pas.
- `src/i18n/fr.js` : supprimer `form.newMaze`. Aucun nouveau texte.
- `docs/agents/architecture.md` (flux, point 3) et `docs/agents/testing.md` (vérification de l'écran de choix).

## Tests
- `tests/unit/i18n.test.js` : retirer `form.newMaze`.
- `tests/functional/share-link.test.js` (3 usages) et `security-share-link.test.js` (1) : remplacer le clic
  sur `new-maze-button` par une soumission du formulaire.
- Soumissions sans nouvelle graine (`fps-mouse-look`, `fps-round-announce`, `fps-sound-captions`,
  `unit/security-bong`) : elles tirent maintenant une autre graine. Si un test attend le même labyrinthe,
  vider puis ressaisir ne suffit pas : passer par une autre graine d'abord, ou adapter l'attente.
- Les listes d'identifiants factices qui citent `new-maze-button` peuvent être nettoyées (sans effet).
- Cas à couvrir : (1) « Générer » deux fois sans toucher la graine donne deux graines différentes ;
  (2) graine différente saisie : reproduite, lien de partage à jour ; (3) graine vide : hasard ;
  (4) lien `?seed=42` : 42 au chargement, puis « Générer » tire une autre graine ;
  (5) `#new-maze-button` absent de `index.html`, `end-new-maze-button` toujours fonctionnel.

## Critères visuels
- V1 : écran de choix : un seul bouton « Générer » dans le formulaire, aucun « Nouveau labyrinthe », pas de trou.
- V2 : ouvrir `?seed=42`, cliquer « Générer » : dessin et graine différents de la capture V1.
- V3 : à 375 x 812, bouton aligné proprement, pas de défilement horizontal.

## Risques
- Pour refaire la graine affichée avec une autre taille, il faut la modifier puis la ressaisir
  (ou passer par le lien partagé, `w`/`h`). Cas marginal, accepté.
