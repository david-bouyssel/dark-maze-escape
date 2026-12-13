# T1 : écran titre en pixel art « Amiga » (plan court)

**Résumé** : remplacer l'illustration (labyrinthe vu de dessus) par un dessin fixe, plus petit, en fausse 3D : on est dans un couloir, le monstre dépasse à moitié d'un angle. Œuvre originale, générée en code : ni fichier image, ni animation, ni nouveau texte (`title.artLabel` reste juste).

## Fichiers (périmètre exclusif)
- Code : `src/render/title-renderer.js`, `src/render/palette.js`, `src/main.js`, `src/styles.css`. Tests : `tests/unit/title-renderer.test.js`.

## Comportement
- `TITLE_ART = Object.freeze({ width: 160, height: 100 })` (grille). `drawTitleArt(canvas, { palette } = {})` ne lève jamais, seul import `./palette.js`. `main.js` : `renderTitleArt` appelle `drawTitleArt(titleCanvas)` ; retirer `titleMaze` et l'import `TITLE_ART` (garder `generateMaze`).
- Taille : le renderer ne touche plus `canvas.style`. `w = clientWidth || parentElement?.clientWidth || 480`, `k = max(1, round(w * dpr / 160))`, canvas `160k × 100k`, `setTransform(k,0,0,k,0,0)`. Tout en `fillRect` sur coordonnées entières de la grille : ni `drawImage`, ni dégradé, ni trait.
- CSS `.title-art canvas` : `width: min(100%, 480px); height: auto; image-rendering: pixelated; border-radius: 4px`. Ensuite `max-width: 600px` : `min(100%, 320px)` ; puis `max-height: 500px` : `width: 160px` et `.screen-title { gap: 8px }`.
- Palette, clés ajoutées : `titleSkin #6a4a80`, `titleSkinDark #3d2b4f`, `titleEye #e8ff7a`, `titleTooth #f2efe6`. Réutilisées : K=`titleBackground`, S1=`textureGroove`, S2=`wall`, S3=`titleWall`, F=`floorAlt`, C=`ceilingLine`, `titleGlow`. Garder les clés `title*` existantes.
- Tramage Bayer 4×4 `[0,8,2,10, 12,4,14,6, 3,11,1,9, 15,7,13,5]` : `(A,B,n)` = couleur B si `bayer[(y%4)*4 + x%4] < n`, sinon A.

## Composition (grille 160×100, `x`,`y` = coin du pixel, rectangles `(x,y,l,h)`)
1. **Couloir**, pixel par pixel : `dx = |x+0.5-80|`, `dy = |y+0.5-50|*1.6`, `d = max(dx,dy)` ; mur si `dx >= dy`, sinon plafond (`y<50`) ou sol. Bandes : 0 (`d>68`), 1 (`48<d<=68`), 2 (`24<d<=48`), 3 (`14<d<=24`), fond (`d<=14`, K uni).
   - Murs, bandes 0 à 3 : (S3,S2,8), (S2,S1,4), (S2,S1,12), (S1,K,8). Sol : (F,S1,6), (F,K,4), (F,K,8), (F,K,12). Plafond : comme le sol avec C au lieu de F.
   - Joints en K, pour h = 14, 24, 48, 68 : mur si `h-1 < d <= h`, sol/plafond si `h-1.6 < d <= h`.
2. **Passage latéral à droite** (écrase 1), `128<=x<148` : `y<20` plafond (C,K,4) ; `20<=y<80` mur du fond (K,S1,6) ; `80<=y<92` sol (F,K,4). Colonnes `x=128` et `x=147` en S3 pour `20<=y<80` (arêtes de l'angle).
3. **Tête**, seulement `x<148` (le reste est caché par le mur) : `e = ((x+0.5-148)/30)² + ((y+0.5-48)/23)²`. Halo si `1<e<=1.5` : pixel `titleGlow` quand bayer < 5. `e<=1` : contour K si `e>0.88`, sinon (titleSkin, titleSkinDark, 8 si `y>=52`, 3 sinon).
4. **Corne** (titleTooth) : (133,24,6,4), (131,21,5,3), (129,18,4,3), (128,15,2,3).
5. **Œil** (titleEye) : ellipse centre (133,42), rayons 6×4 ; pupille K (132,39,2,7). Sourcil K : (125,35,8,2), (132,37,9,2).
6. **Gueule** K (127,55,21,10). Dents titleTooth : hautes pour t = 128, 134, 140 : (t,55,4,2) et (t+1,57,2,2) ; basses pour t = 131, 137, 143 : (t,63,4,2) et (t+1,61,2,2).
7. **Doigts** agrippés à l'angle, devant le mur, pour y = 71, 77, 83 : (143,y,11,3) titleSkin, (143,y+3,11,1) K, griffe (141,y+1,2,2) titleTooth.

## Tests (réécrire ceux qui portent sur labyrinthe, halo, 16:9 et `drawImage`)
- `TITLE_ART` gelé 160×100 ; import unique ; les 4 nouvelles clés en `#rrggbb` ; `palette` surchargée reprise.
- Taille : `clientWidth` 480 puis 320 (dpr 1) donne 480×300 puis 320×200 ; dpr 2 avec 320 donne 640×400 ; repli parent ; `style` inchangé.
- Rejouer les `fillRect` dans une grille : 16000 pixels couverts ; rectangles entiers dans la grille ; aucun `drawImage` ; œil en (135,42) ; aucun `titleSkin` pour `x<118` ; deux dessins identiques.
- Contexte nul, `getContext` qui lève, canvas ou options invalides : pas d'exception. `npm test` complet au vert.

## Critères visuels (ouvrir `/` sans requête)
- V1 (1366×650) : dessin net, pixels carrés, 480×300 environ ; titre et 3 boutons visibles sans défiler.
- V2 (360×640) : dessin 320×200 environ ; 3 boutons visibles sans défiler, aucun débordement horizontal.
- V3 : un couloir en perspective se lit (murs, sol, plafond, fond noir), avec un passage à droite.
- V4 : à droite, seule une partie de la tête dépasse de l'angle (un œil, des dents), coupée net par le mur ; des doigts agrippent l'arête.
- V5 : œil et dents ressortent nettement sur le fond sombre ; palette limitée, tramage visible, aucun flou.

## Risques
- Coordonnées non vues à l'écran : retouches de quelques pixels permises si V3-V5 échouent. En paysage très bas (moins de 360 px de haut), le non-défilement n'est pas garanti.
