OK

Rapport visual-qa : qualité adaptative étendue au sol et au plafond. Graine 42, 16 × 16, Normal,
canvas 944 × 580. Machine lente simulée : `requestAnimationFrame` remplacé, images de 40 ms puis
de 12 ms. Le palier est donc choisi par la vraie boucle de jeu, pas forcé.

| Critère | Verdict | Capture | Constat |
|---|---|---|---|
| V1 : rendu fin au départ | OK | `01-palier-2px.png` | Tampon 472 × 290. Sol, plafond et murs complets. |
| V2 : palier 3 px après 5 s à 40 ms | OK | `02-palier-3px.png` | Tampon 315 × 194. Joints du sol un peu crénelés, alignés avec les murs, sans bande vide. |
| V3 : palier 4 px après 5 s de plus | OK | `03-palier-4px.png` | Tampon 236 × 145. Crénelage plus visible sur les joints obliques, scène lisible. |
| V4 : retour à 2 px après 10 s à 12 ms | OK | `04-retour-2px.png` | Tampon 472 × 290, rendu fin retrouvé. |

Console sans erreur.
