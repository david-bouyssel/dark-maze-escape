# Mode tactile : écran de pause sans « touche P » (T2, plan court)

## Résumé
En mode tactile, le message de pause (manuelle et automatique) ne cite plus la touche P.
Ailleurs, inchangé. Hors périmètre : écran des règles, touche P, bouton tactile « Pause ».

## Fichiers touchés
- `src/main.js` : `renderPauseMessage`.
- `src/i18n/{fr,en,es,it,de,pt,zh,ja,ko}.js` : clés `pause.messageTouch` et
  `pause.messageAutoTouch`.

## Textes
- fr : « Appuie sur « Reprendre » pour continuer. »
- fr auto : « La partie s’est mise en pause quand la fenêtre a perdu le focus. Appuie sur
  « Reprendre » pour continuer. »
- Autres langues : même phrase sans la touche P. Le nom du bouton reprend exactement
  `pause.resume` (test existant pour zh, ja, ko).

## Comportement attendu
- Réutiliser la fonction de détection tactile de T1, sans seconde détection.
- La clé suit la raison de la pause (manuelle ou automatique) et le mode tactile.
- Le changement de langue en pause et le `change` de la requête média (écouteur de T1)
  redessinent le message.

## Cas de test
- Ordinateur : messages actuels inchangés, manuel et automatique.
- Tactile, pause manuelle (bouton tactile) : `pause.messageTouch`.
- Tactile, perte de focus et page cachée : `pause.messageAutoTouch`.
- Tactile, changement de langue en pause : message tactile dans la nouvelle langue.
- `change` de la requête média en pause : le message bascule.
- 9 langues : clés présentes, contiennent `pause.resume`, sans « P » isolé.

## Critères visuels
- V1 : fenêtre de 375 px, appui sur « Pause » : message sans « P », bouton « Reprendre » visible.
- V2 : même fenêtre, pause par perte de focus : message automatique sans « P ».
- V3 : fenêtre d'ordinateur (1280 px), touche P : « Appuie sur P ou sur « Reprendre »… ».
