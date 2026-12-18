OK

Vague visual-qa — version-tir (graine 42, 8 × 8, `v=shooter&m=3`). Les captures ne
contiennent que le canvas ; les critères sur du HTML (écrans, boutons, compteur, légendes)
sont jugés sur capture d'écran du navigateur et décrits ici.

| Critère | Verdict | Capture | Constat |
|---|---|---|---|
| V1 | OK | — (HTML) | Écran de version au chargement : titre, boutons « Fuite » et « Chasse » avec leur description, pas de canvas vide. |
| V2 | OK | `02-titre-fuite.png` | Fuite : écran titre identique (pixel art, Nouvelle partie, Meilleurs scores, Règles du jeu) + « Changer de version ». |
| V3 | OK | — (HTML) | Chasse : accroche « Tire, fais-les exploser, et trouve la sortie. », pas de bouton « Meilleurs scores ». |
| V4 | OK | — (HTML) | Champ « Monstres » (1 à 5) à côté de la difficulté en Chasse ; absent avec `?seed=42&w=8&h=8`. |
| V5 | OK | `05-fps-chasse.png` | Vue FPS texturée, « Monstres tués : 0 » en haut à droite, ligne d'aide « Tirer ». |
| V6 | OK | `06-tir.png` | Espace : boule lumineuse au centre, à hauteur des yeux ; on reste en FPS ; légende « [tir] devant ». |
| V7 | OK | `07-explosion.png` | Gerbe orange et jaune à la place du monstre ; compteur « Monstres tués : 1 » ; légende « [explosion] devant ». |
| V8 | OK | `08-apres-reapparition.png` | 2,5 s après : couloir vide devant le joueur ; légende « [un monstre renaît] à gauche ». |
| V9 | OK | — (HTML) | « Attrapé ! » : bilan avec « Monstres tués : 1 », aucun score ni top 5. |
| V10 | OK | `10-replay-explosion.png` | Replay : 3 points rouges (monstres) et un cercle orange à l'instant de l'explosion. |
| V11 | OK | — (HTML) | 375 × 812, Chasse : bouton « Tirer » dans le pavé d'actions, `scrollWidth` = 375 ; en Fuite, bouton et compteur absents. |
| V12 | OK | — (HTML) | Drapeau anglais sur l'écran de version : « Escape » et « Hunt ». |
