# Dessins pixel art des écrans de version et de titre Chasse (T5)

Item T5 de `docs/todolist-commandes-doom.md`, voie complète, note L, `Visuel : oui`.
Vagues : `docs/design/todolist-commandes-doom-vagues.md` (vague 5, seul item).

## 1. Résumé

Deux nouvelles illustrations pixel art, générées en code (aucun fichier image), dans le
style de l'illustration actuelle de l'écran titre Fuite (`src/render/title-renderer.js`) :
même grille 160 × 100, même couloir en fausse 3D tramé (Bayer 4 × 4), mêmes teintes
`title*` de la palette, peinture par `fillRect` entiers.

1. **Écran de choix de version** (`#version-screen`), aujourd'hui sans illustration :
   un canvas ajouté entre l'en-tête et les deux boutons. Diptyque : à gauche la Fuite
   (porte lumineuse au bout du couloir, monstre qui guette au bord), à droite la Chasse
   (monstre touché par une boule d'énergie qui explose).
2. **Écran titre de la version Chasse** (`#title-screen` quand la version est Chasse),
   aujourd'hui identique à celui de la Fuite : couloir, monstre de face au fond, éclat
   d'explosion sur sa tête, boule de tir cyan en vol vers lui.

**In** : deux scènes nouvelles, choix de la scène par `main.js`, libellés accessibles
(aria-label) des deux canvas, redessin au redimensionnement.
**Out** : aucune animation, aucun texte dans le dessin, aucune modification de la scène
Fuite (pixel pour pixel identique), aucun changement du flux d'écrans.

## 2. Impact architecture

| Couche | Fichier | Changement |
|---|---|---|
| Rendu | `src/render/title-renderer.js` | Option `scene` de `drawTitleArt`, deux scènes nouvelles, helpers partagés |
| Rendu | `src/render/palette.js` | Aucun changement (toutes les teintes nécessaires existent) |
| Câblage | `src/main.js` | Choix de la scène, dessin de l'écran de version, aria-label selon la version |
| Vue | `src/index.html` | Canvas `#version-canvas` dans `#version-screen` |
| Style | `src/styles.css` | Espacement de `.screen-version` en petite hauteur (le reste est hérité de `.title-art canvas`) |
| Textes | `src/i18n/{fr,en,es,it,de,pt}.js` | 2 clés : `version.artLabel`, `title.artLabelShooter` |

**Pas de nouveau fichier** : tout reste dans `title-renderer.js`. Raison : le test
existant impose `./palette.js` comme seul import de ce fichier. Un fichier de scènes à
part obligerait à importer ses helpers. Le fichier passera d'environ 190 à environ
400 lignes, ce qui reste lisible si chaque scène est une fonction distincte.
**Interdit** : importer `src/game/`, `../maze/random.js`, `shot-sprite.js` ou
`explosion-sprite.js`. La boule et l'explosion sont **redessinées** en pixel art avec les
teintes `shotCore`, `shotGlow`, `explosionCore`, `explosionMid`, `explosionEdge` de
`PALETTE`. Elles ne réutilisent pas les sprites RGBA.

Pas de modèle de données ni de migration. Aucun stockage, aucun réseau.

## 3. API et rendu (`src/render/title-renderer.js`)

```js
/** Scènes disponibles. */
export const TITLE_SCENE = Object.freeze({ ESCAPE: 'escape', SHOOTER: 'shooter', VERSION: 'version' });
export const TITLE_ART; // inchangé, gelé, { width: 160, height: 100 }

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{ palette?: object, scene?: string }} [options]
 *   scene : valeur de TITLE_SCENE ; absente, inconnue ou non chaîne -> ESCAPE.
 */
export function drawTitleArt(canvas, options) // ne lève jamais (inchangé)
```

- Taille, `devicePixelRatio`, `setTransform(k…)`, `paintRows` : inchangés, communs aux 3 scènes.
- `buildGrid(p)` devient `buildGrid(p, scene)`, qui aiguille vers `buildEscapeGrid`,
  `buildShooterGrid` ou `buildVersionGrid`. La scène se lit avec
  `Object.values(TITLE_SCENE).includes(options?.scene)`. Ne pas indexer un objet par une
  valeur fournie (`scenes[options.scene]`), à cause des clés héritées comme `__proto__`.
- **Déterminisme** : chaque scène est une fonction pure de `(palette, scene)`. Pas de
  `Math.random`, pas de date, pas de générateur pseudo-aléatoire. Les éclats sont une
  liste fixe de coordonnées dans le code (constante gelée).
- Helpers à extraire et à partager, sans changer le rendu Fuite :
  - `corridorColor(p, x, y, cx = 80, xScale = 1)` : `dx = |x + 0.5 − cx| × xScale`.
    Avec les valeurs par défaut, le calcul est identique à l'actuel.
  - `paintHead(put, p, { cx, cy, rx, ry, clipMaxX })` : halo `titleGlow` (1 < e ≤ 1.5, Bayer < 5),
    contour `titleBackground` (e > 0.88), peau `titleSkin`/`titleSkinDark` tramée.
    `clipMaxX` vaut `HEAD_X` pour la Fuite et `Infinity` ailleurs.
  - `paintBurst(put, p, cx, cy, scale)` : explosion (disques concentriques + éclats fixes).
  - `paintShot(put, p, cx, cy, radius)` : boule (cœur, halo, traînée).

### Scène `escape` (Fuite)
L'actuelle, **identique pixel pour pixel** (non-régression testée).

### Scène `shooter` (titre Chasse), grille 160 × 100
Ordre des couches :
1. Couloir plein largeur : `corridorColor` par défaut, sans passage latéral.
2. Monstre de face au fond : `paintHead` centre (80, 44), rx 18, ry 14, sans découpe.
   Deux cornes `titleTooth` symétriques (coin haut-gauche ≈ (64, 28) et (92, 28),
   escalier de 3 rectangles comme la corne actuelle). Deux yeux `titleEye`, ellipses rx 3, ry 2
   centrées en (73, 40) et (87, 40), pupille verticale `titleBackground` de 1 × 3.
   Gueule `titleBackground` rect (71, 50, 19, 6) avec 3 dents hautes et 3 dents basses
   `titleTooth`.
3. Éclat d'explosion sur le haut gauche de la tête, centre (64, 34). Disque r ≤ 3 :
   `explosionCore`. Anneau r ≤ 6 : `explosionMid`. Anneau r ≤ 9 : `explosionEdge`
   tramé (Bayer < 8, sinon pixel inchangé). Ajouter 8 éclats fixes `explosionMid` de
   1 ou 2 px, entre r = 10 et r = 14 (liste gelée `BURST_SPARKS`).
4. Boule de tir en vol, centre (104, 70). r ≤ 2 : `shotCore`. r ≤ 4 : `shotGlow`.
   r ≤ 6 : `shotGlow` tramé (Bayer < 6). Traînée vers le bas à droite, de (106, 72) à
   (124, 96) environ : pixels `shotGlow` tramés, de plus en plus clairsemés (seuil Bayer
   décroissant).

Lecture : on a tiré, une boule arrive, la précédente vient d'exploser sur le monstre.

### Scène `version` (écran de choix), grille 160 × 100
Deux panneaux de 80 colonnes, séparés par une fissure :
- **Panneau gauche (x 0–78), Fuite** : couloir `corridorColor(p, x, y, 40, 2)` (couloir
  comprimé, point de fuite (40, 50)). Porte au fond : cadre `exitFrame` rect
  (34, 41, 12, 18), intérieur `exitGlow` rect (36, 43, 8, 15), cœur `exitCore` rect
  (38, 47, 4, 7). Au bord gauche, le monstre guette : œil `titleEye` ellipse rx 3, ry 2
  en (6, 38), halo `titleGlow` tramé autour. Trois griffes `titleTooth` 3 × 1 en
  x = 2, y ∈ {62, 66, 70}.
- **Fissure (x 79–80)** : `titleBackground` sur toute la hauteur. Colonne x = 80
  tramée `titleGlow` (Bayer < 6), en zigzag d'un pixel toutes les 8 lignes.
  Le zigzag est facultatif. La colonne x = 79 reste toujours `titleBackground`.
- **Panneau droit (x 81–159), Chasse** : couloir `corridorColor(p, x, y, 120, 2)`.
  Monstre de face `paintHead` centre (120, 46), rx 12, ry 10, yeux `titleEye` en
  (115, 43) et (125, 43). Explosion à l'échelle 2/3, centre (111, 38). Boule
  r ≤ 4, centre (138, 70), avec une courte traînée.
- Aucune teinte de tir ou d'explosion dans le panneau gauche, et aucune teinte de
  sortie dans le panneau droit. Chaque panneau est découpé à ses bornes : un helper
  `put` borné par panneau.

Les coordonnées sont des repères de composition. Le développeur peut les ajuster d'un
ou deux pixels pour l'œil. En revanche, les **points d'ancrage testés** (section 6)
doivent rester exacts. Si un ancrage gêne, le signaler au concepteur.

## 4. Interface et câblage

### `src/index.html`
Dans `#version-screen`, entre `<header class="title-header">` et `.version-buttons` :
```html
<div class="title-art">
  <canvas id="version-canvas" role="img" data-i18n-aria-label="version.artLabel"></canvas>
</div>
```
Le canvas `#title-canvas` est inchangé et garde `data-i18n-aria-label="title.artLabel"`
par défaut.

### `src/styles.css`
Les règles `.title-art canvas` (480 px, 320 px en largeur ≤ 600 px, 160 px en hauteur
≤ 500 px) s'appliquent telles quelles. Seul ajout : sous `@media (max-height: 500px)`,
`.screen-version { gap: 8px; }`, pour que les deux boutons restent visibles sur mobile
en paysage.

### `src/main.js`
- Import : `import { drawTitleArt, TITLE_SCENE } from './render/title-renderer.js';`.
- `const versionCanvas = document.getElementById('version-canvas');` : peut valoir
  null dans les bouchons de test, et `drawTitleArt(null)` ne lève pas.
- `renderTitleArt()` : `drawTitleArt(titleCanvas, { scene: isShooterVariant() ? TITLE_SCENE.SHOOTER : TITLE_SCENE.ESCAPE })`.
- Nouvelle fonction `renderVersionArt()` : `drawTitleArt(versionCanvas, { scene: TITLE_SCENE.VERSION })`.
- `applyScreen` : branche `SCREEN.VERSION`, appeler `renderVersionArt()` avant le focus.
  Cela couvre le chargement (`applyScreen(SCREEN.VERSION, …)`) et le retour par
  « Changer de version ».
- `onResize` : `SCREEN.VERSION` appelle `renderVersionArt()`. TITLE et RULES appellent
  `renderTitleArt()`. Le reste est inchangé.
- `applyVariant()` : bascule le libellé accessible du titre avec
  `setI18nAriaKey(titleCanvas, shooter ? 'title.artLabelShooter' : 'title.artLabel')`.
  Nouveau helper null-safe, voisin de `setI18nKey`. Il pose `data-i18n-aria-label`
  (relu par `applyTranslations` au changement de langue) et `aria-label = t(key)`.
- Dessin au passage à TITLE : `chooseVariant` appelle `setVariant` (donc `applyVariant`)
  avant `showScreen(SCREEN.TITLE)`, et la scène suit donc la version choisie.

## 5. Ressources utilisateur (6 langues, mêmes clés)

| Clé | fr | en |
|---|---|---|
| `version.artLabel` | À gauche, la sortie lumineuse au bout d'un couloir ; à droite, un monstre touché par une boule d'énergie qui explose | On the left, the glowing exit at the end of a corridor; on the right, a monster hit by an exploding energy ball |
| `title.artLabelShooter` | Un monstre au bout du couloir, touché par une boule d'énergie qui explose | A monster at the end of the corridor, hit by an exploding energy ball |

| Clé | es | it | de | pt |
|---|---|---|---|---|
| `version.artLabel` | A la izquierda, la salida luminosa al final de un pasillo; a la derecha, un monstruo alcanzado por una bola de energía que explota | A sinistra, l'uscita luminosa in fondo a un corridoio; a destra, un mostro colpito da una sfera di energia che esplode | Links der leuchtende Ausgang am Ende eines Gangs; rechts ein Monster, getroffen von einer explodierenden Energiekugel | À esquerda, a saída luminosa no fim de um corredor; à direita, um monstro atingido por uma bola de energia que explode |
| `title.artLabelShooter` | Un monstruo al final del pasillo, alcanzado por una bola de energía que explota | Un mostro in fondo al corridoio, colpito da una sfera di energia che esplode | Ein Monster am Ende des Gangs, getroffen von einer explodierenden Energiekugel | Um monstro no fim do corredor, atingido por uma bola de energia que explode |

Garder l'apostrophe typographique `’` si les fichiers de langue l'utilisent déjà (cas
de fr et it). Respecter aussi la convention d'apostrophe du fichier.

## 6. Plan de tests attendu

### Unitaires : `tests/unit/title-renderer.test.js` (compléter, garder les tests existants)
Réutiliser `fakeCanvas` et `paintGrid`.
1. `TITLE_SCENE` est gelé et vaut `{ ESCAPE: 'escape', SHOOTER: 'shooter', VERSION: 'version' }`.
2. Seul import : `./palette.js` (test existant, inchangé ; il garantit l'absence
   d'import des sprites et de `random.js`).
3. **Non-régression Fuite** : les grilles de `drawTitleArt(c)`,
   `drawTitleArt(c, { scene: 'escape' })`, `{ scene: 'inconnue' }`, `{ scene: 42 }` et
   `{ scene: '__proto__' }` sont identiques. Les ancrages existants restent valides : œil
   (135, 42), pas de `titleSkin` pour x < 118.
4. Pour chaque scène (3 cas) : les 16 000 pixels sont couverts, les rectangles sont
   entiers et dans la grille, `setTransform` vaut `[k,0,0,k,0,0]`, aucun `drawImage`,
   dégradé, `arc` ni `stroke`, et deux appels donnent la même grille (déterminisme).
5. Scène `shooter`, ancrages exacts : (73, 40) et (87, 40) en `titleEye`, (64, 34) en
   `explosionCore`, (104, 70) en `shotCore`. Au moins un pixel `explosionMid`, un
   `explosionEdge` et un `shotGlow`. Des pixels `titleSkin` à x < 118 : le monstre est
   centré, contrairement à la Fuite.
6. Scène `escape` : aucun pixel `shotCore`, `shotGlow`, `explosionCore`, `explosionMid`
   ni `explosionEdge`.
7. Scène `version`, ancrages : (40, 50) en `exitCore`. Colonne x = 79 en
   `titleBackground` sur les 100 lignes. Pour x ≤ 78 : aucune teinte de tir ni
   d'explosion. Pour x ≥ 81 : aucune `exitGlow` ni `exitCore`. (120, 46) n'est pas en
   `titleBackground` (tête présente). (115, 43) est en `titleEye`.
8. Les trois scènes donnent trois grilles différentes deux à deux.
9. Une palette surchargée s'applique à chaque scène, par exemple `shotCore: '#010203'`
   en scène `shooter`. Les cas « ne lève jamais » (test existant) sont rejoués avec
   `{ scene: 'shooter' }` et `{ scene: 'version' }`.

### i18n : `tests/unit/i18n*.test.js` (hors périmètre T5 selon les vagues : lead-tech l'ajoute s'il le faut)
10. `version.artLabel` et `title.artLabelShooter` présentes et non vides dans les
    6 langues (le test de parité des clés existant doit passer).
11. `index.html` : `#version-canvas` a `role="img"` et
    `data-i18n-aria-label="version.artLabel"`, et se trouve dans `#version-screen`,
    avant `#version-escape-button`.

### Fonctionnels : `tests/functional/version-shooter.test.js`
12. Au chargement (écran VERSION), `#version-canvas` reçoit des `fillRect`, dont au
    moins un en `exitCore` et un en `shotCore`.
13. Choix « Chasse » : `#title-canvas` reçoit au moins un `fillRect` en `shotCore`, et
    son `aria-label` vaut `t('title.artLabelShooter')`.
14. Retour à l'écran de version puis choix « Fuite » : aucun `fillRect` en `shotCore`
    sur `#title-canvas` depuis ce choix, et l'`aria-label` vaut `t('title.artLabel')`.
15. Un `resize` sur l'écran VERSION redessine `#version-canvas`, et sur l'écran TITLE
    Chasse il redessine la scène `shooter`.
16. Avec `getElementById('version-canvas')` à null, le chargement et la navigation ne
    lèvent pas.

## 6 bis. Critères visuels

Capture : poster `document.querySelector('#version-canvas')` ou `'#title-canvas'`, et
**non** `querySelector('canvas')`, qui renverra désormais le canvas de version (premier
dans le DOM), même masqué.

- **V1** : au chargement (`http://127.0.0.1:8765/`, sans paramètre). Au-dessus des
  boutons « Fuite » / « Chasse », un dessin pixel art net (pixels carrés, non flous).
  On y voit deux panneaux séparés par une fissure sombre. Canvas non vide (plus de
  10 couleurs distinctes dans un échantillon `getImageData`).
- **V2** : même capture. Panneau gauche : un couloir en perspective avec une porte
  dorée lumineuse au fond, et un œil jaune-vert au bord gauche. Panneau droit : un
  monstre violet de face, un éclat orange-jaune sur sa tête, une boule cyan en
  vol.
- **V3** : clic sur « Chasse ». Le dessin du titre n'est pas celui de la Fuite : le
  monstre est de face au centre du couloir, il n'y a ni angle ni doigts sur la droite,
  et on voit une explosion orange-jaune et une boule cyan avec sa traînée.
- **V4** : « Changer de version » puis « Fuite ». Le dessin du titre est l'actuel :
  monstre qui dépasse de l'angle droit, doigts agrippés. Aucune teinte cyan ni orange.
- **V5** : même style dans les trois dessins. Mêmes proportions (16:10), même tramage
  à damier, mêmes murs gris et fond quasi noir. Aucun dessin ne déborde de son cadre.
- **V6** : fenêtre de 800 × 450 (hauteur ≤ 500 px), écran de version. Le dessin est
  réduit (160 px de large) et les deux boutons restent visibles sans défilement.

## 7. Points d'attention / risques

- **Non-régression Fuite** : refactorer `corridorColor` et l'aiguillage des scènes sans
  changer un seul pixel de la scène Fuite. Le test 3 compare les grilles.
- **Import unique** : ne pas importer les sprites RGBA. Le test existant échouerait,
  et la boule et l'explosion doivent rester en pixel art plein, sans alpha.
- **Sélecteur de capture visual-qa** : voir 6 bis. `querySelector('canvas')` capturerait
  le mauvais canvas.
- **Bouchons de test** : beaucoup de tests fonctionnels listent les ids attendus. Un
  `getElementById('version-canvas')` absent renvoie null. Le câblage doit rester
  null-safe, ce qui est le cas via `drawTitleArt`. Le `setI18nAriaKey` reste aussi
  null-safe sur `titleCanvas`.
- **Valeur `scene`** : seules les 3 valeurs connues sont acceptées. Ne jamais indexer un
  objet par la valeur reçue.
- **Docs** : la ligne `title-renderer.js` de `docs/agents/architecture.md` (option
  `scene`, `TITLE_SCENE`) et le résumé de `AGENTS.md` (illustrations de l'écran de
  version et du titre Chasse) sont à mettre à jour. Ces fichiers sont hors du
  périmètre listé de T5, mais aucun autre item ne les touche en vague 5 : lead-tech
  peut les y ajouter.
- **Tests i18n** : ils sont hors du périmètre de tests de T5, mais les nouvelles clés
  doivent passer le test de parité des 6 langues.

## 8. Questions ouvertes

Aucune. Hypothèse retenue (fichier des vagues) : l'« écran titre commun » est l'écran de
choix de version.
