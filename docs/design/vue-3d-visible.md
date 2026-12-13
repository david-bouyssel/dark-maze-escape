# T2 — Vue 3D entièrement visible au lancement (plan court)

## Résumé
Bug : en FPS, en-tête, infos, boutons et aides s'empilent au-dessus d'une scène à hauteur fixe
(`75vh` / `50vh`), qui déborde sous l'écran. Correctif **CSS seul** : en FPS, la page fait
exactement un viewport et la scène prend la place restante (comme déjà en paysage compact).
Hors périmètre : écrans titre, choix, scores, règles ; textes ; `main.js`, `index.html`, rendu.

## Fichiers touchés
- `src/styles.css`
- `tests/unit/fps-layout.test.js` (nouveau)

## Comportement attendu (`body.fps-active`, sauf mention)
1. `.app` : `height: 100vh` puis `100dvh`, `padding: 8px`, `gap: 8px` (toutes tailles).
2. `.app-header` et `#maze-info` masqués (toutes tailles).
3. `#maze-stage` : `flex: 1 1 0`, `height: auto`, `min-height: 160px`, `overflow: hidden`.
4. Compact : `.play-area` en `flex: 1 1 0; min-height: 0`, `grid-template-rows: minmax(160px, 1fr) auto` ;
   `#maze-stage` étiré, sans le `height: min(50vh, …)`. Le paysage compact garde ses règles
   (`min-height: 0`), placées après pour l'emporter.
5. Compact, écran de fin affiché : `.play-area:has(#end-screen:not([hidden])) .touch-pad:not([hidden])`
   en `display: none` (boutons inertes à ce moment ; la scène s'agrandit, « Rejouer » reste visible).
6. Aucun `scrollTo` : sans débordement, le navigateur ramène le défilement à 0.
7. « Rejouer » et « Nouveau labyrinthe » : boutons tactiles de retour, vue entière. Replay : la scène
   rétrécit et la barre de contrôle tient dessous. Retour au choix : mise en page d'origine.

## Cas de test (lecture de `styles.css`, comme `fps-mouse-look.test.js`)
- `.app` en FPS a `100dvh` avec repli `100vh`, hors de toute media query.
- En-tête et `#maze-info` masqués en FPS.
- `#maze-stage` en FPS : `flex: 1 1 0` ; plus aucune hauteur `50vh`.
- Règle `:has(#end-screen:not([hidden]))` masquant les boutons tactiles.
- Sans `fps-active`, `.stage` garde sa hauteur actuelle. Suite existante au vert.

## Critères visuels (graine 42, capture du viewport, sans défiler)
- V1 — 1280×720, « Jouer » : canvas 3D entier (quatre coins arrondis), mini-carte comprise.
- V2 — 375×812, « Jouer » : canvas 3D entier et tous les boutons tactiles entiers.
- V3 — 812×375, « Jouer » : canvas et boutons entiers, côte à côte.
- V4 — 375×812, écran de fin (défaite : attendre le monstre) : « Rejouer » entier, pas de bouton tactile.
- V5 — après « Rejouer » (375×812) : même résultat que V2.
- V6 — replay après victoire (1280×720 et 375×812) : labyrinthe entier et barre de contrôle entière.

## Points d'attention
- T-autres : « Toujours courir » quitte le haut et rejoint les boutons tactiles. La scène flexible
  absorbe le changement ; garder le pavé d'actions en 3 rangées au plus, puis rejouer V2 et V3.
- Très petits écrans : la scène s'arrête à 160 px et la page peut alors défiler (assumé).
- V6 exige une victoire : `non concluant` accepté si le parcours n'est pas pilotable.
