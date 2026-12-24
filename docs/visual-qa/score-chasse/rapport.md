OK

Critères du plan `docs/design/score-chasse.md` (§9). Ils portent tous sur du HTML : jugés sur captures d'écran du navigateur, aucun PNG de canvas enregistré.

V5 et V8 : la fin de manche a été déclenchée sur une copie temporaire de `src` (hors dépôt), avec un déclencheur ajouté à `main.js`. La partie n'a pas été jouée. Le temps, la distance, le compteur et le message « sortie verrouillée » affichés derrière l'écran de fin viennent de ce raccourci.

- V1 : OK. Écran titre Chasse : « Meilleurs scores » présent, quatre boutons sans chevauchement.
- V2 : OK. « Chasse » sous le titre, 3 053 puis 1 920 en Normal, colonne « Monstres » alignée, tableaux vides en Cauchemar et Facile.
- V3 : OK. « Fuite » sous le titre, une ligne 3 072, trois colonnes.
- V4 : OK. Cookie v2 repris, 3 072 toujours affiché.
- V5 : OK. Total, détail (dont monstres et rapidité), monstres tués, top 5 à quatre colonnes avec la ligne de la partie mise en évidence ; défilement disponible.
- V6 : OK. Section « Score » des règles lisible, cite le nombre de monstres.
- V7 : OK. 375 × 812, français et allemand : quatre colonnes, aucun débordement horizontal.
- V8 : OK. Défaite : ni bloc de score ni top 5.
