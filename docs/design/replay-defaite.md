# Replay après une défaite (T5, plan court)
## Résumé
« Revoir la partie » aussi après une défaite, même écran `REPLAY` que la victoire (remplace
l'exclusion de `replay-victoire.md`). Hors périmètre : nouvel effet visuel ou sonore, rendu.
## Fichiers
- `src/main.js` : `endRound()`, `showEndScreen()`, `openReplay()`, commentaires de `lastReplay`.
- `src/i18n/fr.js` : clé `replay.titleLost` = « Replay de ta défaite » (`replay.title` inchangée).
- Tests : `tests/functional/replay-victoire.test.js` (inverser « pas de replay après une
  défaite ») ; faux DOM des autres tests fonctionnels : ajouter `replay-title` si nécessaire.
- Docs : `docs/agents/architecture.md` (§ 10 bis), `testing.md` (« absent après défaite »).
- Inchangés : `replay.js`, `canvas-renderer.js`, `screens.js`, `index.html`, audio.
## Comportement
- `endRound()` : échantillon final forcé puis `finishReplay` quel que soit le résultat
  (`lastReplay` nul seulement sans enregistrement). Score réservé à la victoire.
- `#end-replay-button` visible si `lastReplay` existe ; `openReplay()` n'exige plus `WON`.
- `#replay-title` réécrit à chaque `openReplay()` selon le résultat.
- Fin de lecture : joueur à sa dernière position, monstre au contact, dessiné par-dessus et le
  recouvrant en partie (voulu). Légende et `aria-label` inchangés.
- Retour (bouton ou Échap) : écran « Attrapé ! » sans score, sur la dernière image FPS, focus sur
  « Revoir la partie ». En fin de partie, focus toujours sur « Rejouer ».
- Son : « sluuurp » joué une fois à la défaite. Ouvrir le replay ne le coupe pas (comme la
  fanfare) ; jamais rejoué. Le replay n'appelle ni `suspend` ni `resume`.
- « Rejouer », « Nouveau labyrinthe » et sortie FPS : comme avant.
## Cas de test (fonctionnels, `main.js` sous faux DOM)
- Défaite : bouton visible, score masqué ; entrée : titre « défaite », lecture ×1.
- Fin de lecture : boucle arrêtée, « t / t » ; dernier échantillon : joueur-monstre <= 0,6 tuile.
- Échap et « Retour au bilan » : « Attrapé ! », score masqué, focus sur le bouton.
- Victoire, défaite, victoire : le titre du replay suit chaque résultat.
- « Rejouer » : replay précédent inaccessible pendant la nouvelle manche.
- `playSlurp` une seule fois malgré entrée et sortie du replay.
## Critères visuels
Graine fixe (`?seed=1&w=4&h=4`), « Jouer », rester immobile jusqu'à la défaite.
- V1 : écran « Attrapé ! » avec « Revoir la partie », sans bloc de score.
- V2 : clic : titre « Replay de ta défaite », labyrinthe entier vu de dessus, deux points.
- V3 : fin de lecture : point rouge au contact du point clair, clair encore en partie visible.
- V4 : « Retour au bilan » : écran « Attrapé ! » par-dessus la dernière image FPS.
