OK
Pavés en DOM (hors canvas) : jugés sur screenshots du panneau navigateur, aucune capture PNG enregistrable.
- V1 OK (375x812, Chasse) : à gauche le pavé de déplacement (▲ ▼ ↺ ↻), à droite Tirer, Pas de côté, Toujours courir, Carte, Pause ; plus de bouton Courir ni de pas de côté séparés. Page de 812 px sans défilement, vue 359x344 px (42 % de la hauteur).
- V2 OK : toutes les cibles tactiles font 53 px de haut au moins.
- V3 OK : la bascule « Pas de côté » s'active (aria-pressed, fond rouge) et les boutons ↺ ↻ deviennent ◀ ▶ en pointillés.
- V4 OK (590x360 paysage, requête média corrigée) : pavé de déplacement à gauche, actions à droite, vue au centre, aucun défilement (scrollHeight 360). Vue 208x177 px : petite sur 590 px de large (35 %) ; sur un téléphone 812 px elle gagne environ 220 px de large.
- Bug pré-existant corrigé : `@media ((pointer: coarse), (max-width: 600px)) and (orientation: landscape)` était invalide, la mise en page paysage ne s'appliquait jamais ; remplacée par `((pointer: coarse) or (max-width: 600px)) and (orientation: landscape)`, avec test `css-media-valid.test.js`.
- Non concluant : paysage 812x375 non vérifiable dans l'émulateur (pas de pointeur « coarse » au-delà de 768 px).
