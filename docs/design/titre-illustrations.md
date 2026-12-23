# Illustrations des écrans titre (T1)

## 1. Résumé et périmètre
Refaire les deux dessins de l'écran titre (scènes `escape` et `shooter`) au niveau de finition des
cartes de l'écran de version : même monstre, mêmes outils, lumière tramée.
- **Idée** : les cartes montrent la scène de côté ; l'écran titre met le joueur dedans. Fuite : le
  monstre se penche d'un angle et nous regarde. Chasse : on vient de tirer.
- **Exclu** : les deux cartes (inchangées au pixel près), API publique, palette, CSS, HTML,
  `main.js`, sprites FPS, animation.
- **Textes** : aucun changement. `title.artLabel` et `title.artLabelShooter` restent justes dans les
  6 langues.

## 2. Impact technique
Un seul fichier de code, `src/render/title-renderer.js` (lot unique, aucune surface sensible, pas de
modèle de données). Conservés : grille 160×100, fonction pure de la palette, aucun aléa, `fillRect`
entiers, seul import `./palette.js`, clés de palette existantes.

**Repère** : point de fuite `(cx, 50)`, `d = max(|x − cx|, |y − 50| × 1.6)` (voir `corridorColor`).
Les coordonnées ci-dessous sont des **points de départ** : le développeur les ajuste d'après le
rendu, sans changer l'idée, les plans ni les sources de lumière.

## 3. Scène Fuite : le monstre se penche d'un angle
Point de fuite `cx = 62`. Lumière : la sortie, **hors champ**, derrière une embrasure latérale dans le mur gauche ;
on n'en voit que la lueur dorée. Ni porte de sortie ni fuyard (réservés à la carte).

Géométrie de l'angle (elle corrige le « bandeau ») : le mur droit proche s'arrête à une arête
verticale en `x = 118` (`d = 56`), de `y = 15` à `y = 85` seulement ; plafond et sol filent en
oblique, sans coupure. Le passage latéral occupe `x` 92 à 118 : pour `|y − 50| ≤ 19`, son mur du
fond, **de face**, sombre ; au-delà, sol et plafond du couloir prolongés (couleur de `corridorColor`
pour `dx = 0`, joints horizontaux continus).

Ordre de peinture :
1. **Couloir** `corridorColor(p, x, y, 62)`, puis passage latéral.
2. **Fond** : mur de face (`d ≤ 20`, soit `x` 42 à 82, `y` 38 à 62), doré par la gauche : `exitGlow`,
   puis `exitFrame`, puis pierre. Cadre de pierre, sans cœur blanc : ce n'est pas la porte de sortie.
3. **Lumière** : nappe dorée tramée au sol, de l'embrasure vers le bas à droite, éteinte vers `d = 50` ;
   reflets `exitFrame` sur les murs du fond ; bords gauche et bas assombris.
4. **Monstre**, peint seulement pour `x < 118` (outils bornés `tools(0, 117)` de `createGrid`) :
   - torse `(112, 66)` à `(112, 84)`, rayon 15 ; ni jambe ni pied visibles (cachés par l'angle) ;
   - tête de face, **inclinée** à gauche d'environ 12°, centre `(102, 45)`, demi-axes 23×20 : l'arête
     en cache un peu, les deux yeux restent visibles ;
   - halo `titleGlow`, contour noir, peau tramée, liseré `exitGlow` à gauche (côté sortie) ;
   - corne gauche recourbée `(85, 34)`, `(76, 31)`, pointe `(72, 20)`, avec contour ; corne droite
     cachée par le mur, ou visible jusqu'à l'arête si elle se lit bien ;
   - yeux vers `(92, 44)` et `(109, 40)`, 6×4, pupilles fendues vers nous, sourcils froncés ; gueule
     inclinée vers `y = 56`, crocs `fang` en haut et en bas ;
   - avant-bras relié à l'épaule, `(101, 80)` à `(117, 69)`.
5. **Arête** : une colonne claire `titleWall`, une colonne sombre.
6. **Doigts**, devant le mur : trois, à `y` 62, 68 et 74, de `x = 116` à 131 environ, griffes claires
   au bout **droit**, contour noir, ombre d'un pixel dessous. La main touche l'avant-bras.

## 4. Scène Chasse : la boule vient de toucher
Point de fuite `cx = 98`. Le monstre, entier, est au milieu du couloir et recule sous l'impact. Au
premier plan en bas à gauche, notre boule suivante file vers lui. Deux lumières : explosion chaude,
boule froide.

Ordre de peinture :
1. **Couloir** `corridorColor(p, x, y, 98)`, rougi (`explosionEdge`) autour de l'impact, bleui
   (`shotGlow`) autour de la boule ; même recette que la carte.
2. **Ombre** tramée au sol, à droite des pieds (opposée à l'explosion).
3. **Corps** en déséquilibre vers la droite, halo, contour noir, peau tramée :
   - jambes `(90, 62)`, `(84, 71)`, `(82, 80)` et `(99, 62)`, `(110, 70)`, `(116, 80)`, pieds au sol ;
   - bras projetés, asymétriques : `(92, 43)`, `(76, 36)`, `(66, 24)` et `(112, 44)`, `(126, 50)`,
     `(136, 40)` ; trois griffes par main ;
   - torse de `(102, 44)` à `(94, 60)`, rayon 13 puis 9 ; peau rougie près de l'impact, liseré
     `shotGlow` en bas à gauche.
4. **Tête** rejetée en arrière, attachée au torse, centre `(107, 31)`, demi-axes 13×11 ; deux cornes
   entières (racines `(97, 24)` et `(117, 24)`), deux yeux, sourcils, gueule ouverte à crocs.
5. **Explosion** sur l'épaule gauche, centre `(87, 46)` : gerbes inégales en trois teintes comme sur
   la carte, plus courtes vers la tête ; ni les yeux ni les cornes ne sont couverts.
6. **Boule** centre `(44, 77)`, rayon 9, traînée vers le bas à **gauche** ; l'axe traînée-boule,
   prolongé, passe par le torse.

## 5. Factorisation et code à retirer
- `paintShot` : direction de traînée facultative, défaut = l'actuelle (carte Chasse). Gerbes de la
  carte : extraire un outil commun, permis seulement si l'empreinte ne change pas (test A).
- À supprimer si plus rien ne les utilise : `HEAD_X`, `PASSAGE_X`, `paintBurst`, `BURST_SPARKS`,
  l'option `clipMaxX`, l'outil `rect`, le paramètre `xScale` (jamais passé aujourd'hui ; `xScale = 0`
  donne le cas `dx = 0` du passage : s'en servir ou le retirer). Mettre à jour l'en-tête du fichier.

## 6. Tests (`tests/unit/title-renderer.test.js`)
Zones larges plutôt que pixels isolés, car les coordonnées peuvent bouger.
- **A.** Remplace le test 2 : empreintes SHA-256 de `version-escape` et `version-shooter`, calculées
  sur `git show 3eb2ca3:src/render/title-renderer.js`, jamais sur le code modifié. Les nouveaux
  dessins titre ne sont pas figés par empreinte : B et C gardent les invariants, l'œil juge le reste.
- **B. Fuite** (remplace le test « œil en (135,42) » et la dernière assertion du test 3) : `titleEye`
  en deux amas, entre `x` 80 et 118 ; ni `titleEye` ni `titleSkin` pour `x < 66` ; pour `x > 120`,
  `titleSkin` seulement entre `y` 54 et 84 (doigts) et `titleTooth` présent (griffes) ; `exitGlow`
  présent pour `x < 82` ; aucun `exitCore`, aucune teinte de tir ni d'explosion (test 6 conservé).
- **C. Chasse** (remplace le test 5) : `titleEye` en deux amas, entre `x` 92 et 122, `y < 45` ;
  `titleSkin` au-dessus de `y = 30` et au-dessous de `y = 70` (monstre entier) ; barycentre
  d'`explosionCore` à gauche des yeux ; `shotCore` présent, tout entier dans `x < 60` et `y > 60` ;
  `explosionMid`, `explosionEdge`, `shotGlow` présents ; aucun `exitGlow` ni `exitCore`.
- **D.** Tous les autres tests du fichier restent tels quels.

## 7. Documentation
- `docs/agents/decisions.md` : remplacer « Les dessins des deux écrans titre restent inchangés » par
  « même monstre et même finition, compositions différentes des cartes », avec l'idée de chaque scène.
- `docs/agents/architecture.md` (ligne `title-renderer.js`) et `docs/agents/testing.md`
  (« Vérification manuelle ») : décrire les deux scènes.
- `AGENTS.md` : « monstre de face touché » devient « monstre entier touché ».

## 8. Critères visuels
Écran titre ouvert en cliquant la carte de la version, 1024×768 sauf mention contraire.
- **V1 (Fuite)** : l'angle se lit comme un coin de mur ; plafond et sol continus, sans bandeau vertical.
- **V2 (Fuite)** : le monstre se penche de derrière l'angle : deux yeux tournés vers nous, corne
  recourbée, crocs, corps sous la tête ; la main tient l'arête et tient au bras.
- **V3 (Fuite)** : le centre n'est plus un rectangle noir : embrasure éclairée à gauche et lueur dorée au sol, sans la porte de sortie.
- **V4 (Chasse)** : monstre entier en recul, tête attachée, pieds au sol, deux cornes, deux yeux.
- **V5 (Chasse)** : explosion sur l'épaule ; la boule, en bas à gauche, vise clairement le torse.
- **V6 (écran de version, puis titres)** : même monstre et même finition, images différentes de la
  carte cliquée ; cartes identiques à avant.
- **V7 (375×812, deux versions)** : dessin entier et net, sans défilement horizontal ; monstre, angle,
  explosion et boule reconnaissables.

## 9. Points d'attention
- Risque principal, le rendu : le développeur exporte une image agrandie des deux scènes hors dépôt,
  la regarde et itère avant de rendre. Il ne juge pas sur les coordonnées seules.
- Peau violette sur pierre sombre : garder halo et contour partout, y compris sur les doigts.
- Écran bas (`max-height: 500px`) : dessin à 160 px de large, pas de détail essentiel sous 2 px.
