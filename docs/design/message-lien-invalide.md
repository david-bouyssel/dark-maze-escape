# Effacement du message de lien invalide (T6, plan court)

## Résumé
Bug : `errors.sharedLink` reste affiché dans `#maze-error` après les actions suivantes. Seule une
génération réussie l'efface (`generateFromForm`), pas « Jouer » ni un changement d'écran.

Règle : le message s'efface à la prochaine action « générer », « jouer » ou « changer d'écran ».
Pas de délai (le texte doit rester lisible tant que l'utilisateur n'a pas agi).

Hors périmètre : validation de l'URL, texte de `fr.js`, `index.html`, styles. La valeur reçue
n'est jamais réaffichée.

## Fichiers touchés
- `src/main.js`, deux appels à la fonction existante `clearError()` :
  - `showScreen` : quand la transition est acceptée et que l'écran quitté est `SCREEN.SETUP`.
    Ne pas le placer dans `applyScreen`, que `init` utilise pour afficher le message.
  - `enterFps` : après la garde `startRound()`. Un échec garde ainsi `errors.round` affiché, et
    la reprise d'une manche existante (sans `startRound`) efface aussi le message.
- `tests/functional/share-link.test.js` : nouveaux cas à côté de « la génération suivante efface
  le message ».

## Comportement attendu
- Au chargement avec un mauvais lien : écran de choix, message visible (inchangé).
- « Jouer » : message effacé, y compris en vue FPS et au retour au choix.
- « Retour à l'écran titre », puis « Nouvelle partie » : message absent.
- « Générer » ou « Nouveau labyrinthe » réussi : message effacé (inchangé).
- Saisie refusée : l'erreur de saisie remplace le message (inchangé).
- Changer le niveau, copier le lien ou redimensionner la fenêtre : message conservé.
- Les autres erreurs de `#maze-error` suivent la même règle en quittant l'écran ou en jouant.

## Cas de test (lien `?seed=-1`)
1. « Jouer » : `maze-error` vide en FPS, puis toujours vide après « Retour au choix ».
2. Retour titre puis « Nouvelle partie » : `maze-error` vide.
3. Changement de niveau seul : message toujours présent.
4. Saisie invalide soumise : `errors.size` remplace le message.
5. Non-régression : message présent au chargement, effacé par « Nouveau labyrinthe » (existants).

## Critères visuels (URL `?seed=abc`)
- V1 : au chargement, le message de lien invalide est lisible sur l'écran de choix.
- V2 : après « Jouer », aucun message d'erreur au-dessus ou au-dessous de la vue FPS.
- V3 : après « Retour au choix de labyrinthe », aucun message ni espace d'erreur vide.
- V4 : recharger, « Retour à l'écran titre », « Nouvelle partie » : aucun message.
