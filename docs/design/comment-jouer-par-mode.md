# Plan court — « Comment jouer » propre à chaque mode (T4)

## Résumé
`#rules-screen` (bouton `title.rules`) affiche aujourd'hui un texte commun Fuite, avec seuls
`#rules-shooter` (Chasse) et `#rules-score` (Fuite) basculés. Cible : deux contenus complets,
un par version, sans mention de l'autre mode. Hors périmètre : écran, ouverture/fermeture, style général.

## Fichiers touchés
- `src/index.html` : dans `.rules-body`, deux blocs frères `#rules-escape` et `#rules-shooter`
  (remplace l'ancien `#rules-shooter`, `#rules-score` disparaît) ; chacun a son but, ses commandes, ses règles.
  Bloc commun hors blocs : `rules.shareTitle` / `rules.share`.
  `#rules-title` et le pied de page restent hors blocs.
- `src/main.js` (~l.208-211 et l.510-511) : remplacer `rulesScore`/`rulesShooter` par
  `rulesEscape`/`rulesShooter` ; `setHidden(rulesEscape, shooter)`, `setHidden(rulesShooter, !shooter)`
  dans la même fonction de bascule de version (ne pas ajouter d'appel ailleurs).
- `src/i18n/{fr,en,es,it,de,pt}.js` : mêmes clés partout.
- `src/styles.css` : seulement si un espacement de bloc est nécessaire.

## Contenu attendu (commandes de T1 : flèches seules)
- Fuite : but (sortie lumineuse) ; commandes : ↑ ↓ avancer/reculer, ← → tourner, Alt+← → pas de côté,
  Maj course, Verr Maj toujours courir, Tab carte, P pause, X son, Échap ; souris ; tactile ; monstre
  (traque, sons, bruit) ; difficultés ; score. Pas de Ctrl/tir.
- Chasse : but (tuer les monstres, compteur, pas de score) ; mêmes commandes de déplacement + Ctrl tir
  (ou clic souris capturée, bouton tactile « Tirer ») ; boule, explosion, réapparition loin 2 s après ;
  monstre dangereux au contact ; difficultés (si elles s'appliquent encore), sans score.
- Clés : conserver `rules.title/goalTitle/...` existantes pour Fuite en retirant tout texte Chasse ;
  nouvelles clés `rules.shooterGoal`, `rules.shooterControlsKeyboard`, `rules.shooterControlsMouse`,
  `rules.shooterControlsTouch`, `rules.shooterMonster` + existantes `shooterTitle/Fire/Respawn` réutilisées
  ou renommées. `rules.controlsKeyboard` (Fuite) sans Ctrl ; texte T1 harmonisé avec l'aide retirée en T2.
  Placeholders `{moveKeys}` etc. : n'utiliser que ceux encore fournis par T1 (vérifier avant écriture).

## Tests à couvrir
- `tests/unit/i18n*.test.js` : 6 langues, mêmes clés, aucune clé orpheline, aucun placeholder non résolu.
- `tests/functional/screens-navigation.test.js` : version Fuite, `#rules-escape` visible, `#rules-shooter`
  masqué ; texte Fuite sans « Ctrl ».
- `tests/functional/version-shooter.test.js` : version Chasse, inverse ; texte Chasse contient Ctrl, pas « score ».
  Retour en Fuite après Chasse (nouveau choix de version) : blocs rebasculés.
- Grep des tests pour `rules-score`, `rulesScore`, anciennes clés renommées, et corriger dans le même changement.

## Critères visuels (`docs/visual-qa/comment-jouer-par-mode/`, graine fixe)
- V1 — choisir Fuite, écran titre, « Comment jouer » : seules les règles Fuite (monstre, sortie, score) sont
  visibles, aucun mot sur tir/Ctrl, texte lisible et défilable sans coupure.
- V2 — retour, choisir Chasse, « Comment jouer » : règles tir/réapparition/compteur et Ctrl visibles,
  rien sur sortie ni score.
- V3 — dans chaque mode, bouton de retour visible en bas, titre non tronqué.

## Risques
Ordre des vagues : T1 doit être mergé (touches). Mode fixé à l'ouverture des règles : s'assurer que la
bascule s'exécute avant l'affichage, y compris après retour à l'écran de version.
