# Refonte de l'interface : écran titre, choix du labyrinthe, jeu (T5)

## 1. Résumé

Demande : « joli écran titre avec image d'un labyrinthe et du monstre, bouton Nouvelle
partie, puis écran pour faire le labyrinthe, puis on joue. Le bouton de retour en jeu
s'appelle « Retour au choix de labyrinthe » ».

Ce plan pose la **navigation entre écrans** dont dépendent T1 (victoire), T4 (replay),
T6 (scores) et T7 (règles). Il doit être livré en premier parmi ces items.

**Dans le périmètre**
- Écran titre : titre du jeu, illustration générée en code (labyrinthe vu de dessus +
  monstre), boutons « Nouvelle partie », « Meilleurs scores » (T6), « Règles du jeu » (T7).
- Écran « choix du labyrinthe » (= vue de dessus actuelle : formulaire, aperçu, lien de
  partage) avec un bouton « Jouer » (ancien « Explorer en 3D ») et un bouton « Retour à
  l'écran titre ».
- Écran de jeu (= vue FPS actuelle) ; bouton de sortie renommé « Retour au choix de
  labyrinthe ».
- Machine à états pure des écrans (transitions autorisées), testable sous Node.
- Emplacements (sections HTML vides + transitions) réservés pour T4, T6, T7.

**Hors périmètre**
- Contenu des écrans scores (T6), règles (T7), replay (T4).
- Changement du comportement de jeu, de la génération, du lien de partage (sauf l'écran
  d'arrivée, §4.4).
- Musique d'écran titre (non demandée).

## 2. Impact architecture

| Fichier | Changement |
|---|---|
| `src/game/screens.js` (nouveau) | Pur, n'importe rien. Écrans et transitions. |
| `src/render/title-renderer.js` (nouveau) | Dessin de l'illustration de l'écran titre sur un canvas (4ᵉ fichier autorisé à toucher un contexte canvas). N'importe que `./palette.js` (et rien de `src/game/`). |
| `src/render/palette.js` | Clés `title*` (fond, murs, halo du monstre). |
| `src/index.html` | Sections `#title-screen`, `#scores-screen` (vide, T6), `#rules-screen` (vide, T7) ; l'existant est enveloppé dans `<section id="game-screen">` ; bouton `#setup-back-button`. |
| `src/styles.css` | Mise en page de l'écran titre (centré, illustration responsive), boutons empilés sur mobile. |
| `src/main.js` | `currentScreen`, `showScreen(screen)`, câblage des nouveaux boutons, dessin de l'illustration (chargement + `resize` si l'écran titre est visible). |
| `src/i18n/fr.js` | Nouvelles clés §5, valeurs modifiées de `fps.enter` et `fps.exit`. |
| `AGENTS.md`, `docs/agents/architecture.md`, `docs/agents/testing.md`, `README.md` | Parcours écran titre -> choix -> jeu, nouveaux modules, mise en route visual-qa (cliquer d'abord « Nouvelle partie »). |

Aucun modèle de données persistant, aucune migration. Les identifiants DOM existants
(`fps-enter-button`, `fps-exit-button`, `maze-canvas`, `end-screen`…) sont **conservés**
pour limiter la casse des tests fonctionnels à faux DOM.

## 3. Modèle de données (contrat partagé avec T1, T4, T6, T7)

`src/game/screens.js` :

```js
/** Écrans de l'application. */
export const SCREEN = Object.freeze({
  TITLE: 'title',   // écran titre
  SETUP: 'setup',   // choix du labyrinthe (vue de dessus)
  PLAY: 'play',     // vue FPS (manche, pause, animation de victoire T1, écran de fin)
  REPLAY: 'replay', // replay de la partie gagnée (T4)
  SCORES: 'scores', // meilleurs scores (T6)
  RULES: 'rules',   // règles du jeu (T7)
});

/** from -> liste gelée des écrans atteignables. */
export const SCREEN_TRANSITIONS = Object.freeze({
  title:  [SETUP, SCORES, RULES],
  setup:  [TITLE, PLAY],
  play:   [SETUP, REPLAY],
  replay: [PLAY, SETUP],
  scores: [TITLE],
  rules:  [TITLE],
});

/** true si value est un identifiant d'écran (liste blanche, jamais d'exception). */
export function isScreen(value) {}
/** true si la transition from -> to est autorisée ; false sinon (jamais d'exception). */
export function canNavigate(from, to) {}
/**
 * Écran suivant : to si la transition est autorisée, sinon from (même valeur).
 * @throws {TypeError} from ou to n'est pas un écran
 */
export function navigate(from, to) {}
```

Écran initial : `TITLE`, sauf lien de partage présent dans l'URL (§4.4) : `SETUP`.

Correspondance avec l'existant : `viewMode === VIEW_FPS` si et seulement si
`currentScreen === SCREEN.PLAY`. `enterFps()` / `exitFps()` gardent leur logique et
appellent `showScreen` ; **leurs gardes ne testent pas `currentScreen`** (les tests à faux
DOM cliquent `fps-enter-button` sans passer par l'écran titre).

Illustration : `drawTitleArt(canvas, { maze, monsterImage, palette? })` dans
`title-renderer.js`.
- `maze` : labyrinthe fixe généré par `main.js` avec `TITLE_ART = { width: 15, height: 9,
  seed: 1977 }` (constante gelée exportée par `title-renderer.js`, valeurs libres).
- Dessin : fond très sombre, murs du labyrinthe en perspective plate (vue de dessus,
  traits fins `titleWall`), vignette radiale assombrissant les bords, halo rouge
  (`titleGlow`) puis image du monstre (`monsterImages.get(MONSTER_FRAME_KINDS[2])`, mâchoire
  ouverte) centrée dans le tiers inférieur, agrandie sans lissage
  (`imageSmoothingEnabled = false`). Image absente : halo seul, sans erreur.
- Taille : largeur du conteneur, ratio 16:9, `devicePixelRatio` pris en compte comme
  `drawMaze`. Ne lève jamais (échec de contexte -> rien).
- `role="img"` + `aria-label` `title.artLabel`.

## 4. Interface utilisateur

### 4.1 Structure HTML
```
<main class="app">
  <section id="title-screen" class="screen screen-title">  h1 app.title, sous-titre,
      <canvas id="title-canvas">, boutons #title-new-game-button (primaire),
      #title-scores-button, #title-rules-button
  <section id="game-screen">   tout le contenu actuel (header, formulaire, partage,
      view-controls, aides, play-area) + #setup-back-button dans .view-controls
  <section id="scores-screen" class="screen" hidden>  (vide, rempli par T6)
  <section id="rules-screen" class="screen" hidden>   (vide, rempli par T7)
```
Au chargement, seules la section de l'écran initial et ses enfants sont visibles.

### 4.2 `showScreen(next)` (main.js)
1. `next = navigate(currentScreen, next)` ; même écran -> rien.
2. `#title-screen`, `#scores-screen`, `#rules-screen` : `hidden` sauf l'écran courant ;
   `#game-screen` visible pour `SETUP`, `PLAY`, `REPLAY`.
3. Focus : TITLE -> `#title-new-game-button` ; SETUP -> `#fps-enter-button` ; SCORES /
   RULES -> leur bouton « Retour » (T6/T7) ; PLAY / REPLAY : gérés par leurs fonctions.
4. TITLE : `drawTitleArt` (redessiné au `resize` tant que l'écran est visible).

### 4.3 Flux
- Titre -> « Nouvelle partie » -> SETUP (labyrinthe déjà généré au chargement, graine
  aléatoire ; aucune régénération).
- SETUP -> « Jouer » (`#fps-enter-button`) -> PLAY (`enterFps`, inchangé).
- PLAY -> « Retour au choix de labyrinthe » ou Échap -> SETUP (`exitFps`, inchangé).
- SETUP -> « Retour à l'écran titre » (`#setup-back-button`) -> TITLE. La manche en
  cours (`round`) est conservée comme aujourd'hui en vue de dessus.
- Pas d'Échap sur l'écran de choix (évite qu'un double Échap en jeu ramène au titre).
- Échap sur SCORES / RULES -> TITLE (sans `event.repeat`), géré par T6/T7 via le même
  `onKeyDown` (branche hors FPS, avant `boundKeyDownAction`, sans `preventDefault` sur
  les autres touches).
- Fin de partie (PLAY) : écran de fin inchangé ; T4 ajoute la transition PLAY -> REPLAY.

### 4.4 Lien de partage
`?seed=…` présent (valide ou invalide) : écran initial SETUP (le message
`errors.sharedLink` éventuel doit être visible). Absent : TITLE.

### 4.5 Textes du jeu
- `fps.enter` : « Jouer » (le bouton lance la partie depuis le choix).
- `fps.exit` : « Retour au choix de labyrinthe ».

## 5. Ressources (`src/i18n/fr.js`)
| Clé | Texte |
|---|---|
| `title.newGame` | Nouvelle partie |
| `title.scores` | Meilleurs scores |
| `title.rules` | Règles du jeu |
| `title.artLabel` | Un labyrinthe plongé dans le noir, où rôde le monstre |
| `title.tagline` | Trouve la sortie. Ne te fais pas attraper. |
| `setup.back` | Retour à l'écran titre |
| `fps.enter` (modifiée) | Jouer |
| `fps.exit` (modifiée) | Retour au choix de labyrinthe |

Les boutons `#title-scores-button` et `#title-rules-button` sont créés par T5 avec
`hidden` ; T6 et T7 retirent cet attribut quand leur écran existe. Aucun écran vide n'est
donc atteignable entre deux commits.

## 6. Plan de tests
Unitaires (`tests/unit/screens.test.js`) :
- `SCREEN` et `SCREEN_TRANSITIONS` gelés (profond), toutes les clés sont des écrans,
  chaque cible est un écran ; TITLE atteignable depuis SCORES et RULES ; PLAY seulement
  depuis SETUP (et REPLAY).
- `isScreen` : liste blanche, `'__proto__'`, `'constructor'`, non-chaînes -> false.
- `canNavigate` : chaque paire autorisée / refusée (ex. TITLE -> PLAY refusé).
- `navigate` : renvoie `to` ou `from`, `TypeError` si inconnu.
- Pureté : scan statique (ni DOM, ni `Date`, ni `Math.random`, aucun import).
- `title-renderer.js` (faux contexte) : ne lève pas sans image du monstre, ni avec un
  contexte `null` ; `TITLE_ART` gelé, taille dans `MAZE_LIMITS` ; aucun import de `src/game/`.
- `i18n.test.js` : nouvelles clés, nouvelles valeurs de `fps.enter`/`fps.exit` (mettre à
  jour les tests qui contiennent « Explorer en 3D » ou « Revenir à la vue de dessus » :
  `i18n.test.js`, `security-bong.test.js`, `fps-sound-captions.test.js`,
  `fps-round-announce.test.js`).

Fonctionnels :
- `main.js` réel sous faux DOM : au chargement sans requête, TITLE visible et
  `#game-screen` masqué ; « Nouvelle partie » -> SETUP, focus sur `fps-enter-button` ;
  « Jouer » -> FPS ; Échap -> SETUP ; « Retour à l'écran titre » -> TITLE ; avec
  `?seed=42&w=8&h=8` -> SETUP directement ; lien invalide -> SETUP + message.
- Les faux DOM existants (`ELEMENT_IDS` de `fps-mouse-look`, `fps-pause`,
  `fps-difficulty`, `fps-sound-toggle`, `fps-round-announce`, `fps-sound-captions`,
  `security-*`) reçoivent les nouveaux identifiants ; ils restent verts.
- `static-server.test.js` : `/` contient `title-screen`, `title-canvas`,
  `title-new-game-button`, `setup-back-button`, `game-screen` ; module `game/screens.js`
  et `render/title-renderer.js` servis.

## 6 bis. Critères visuels
- **V1** — au chargement (URL sans requête) : écran titre seul, titre lisible, illustration
  non vide (labyrinthe et monstre visibles au centre, halo rouge), bouton « Nouvelle
  partie » (« Meilleurs scores » et « Règles du jeu » une fois T6 et T7 livrés).
- **V2** — clic « Nouvelle partie » : écran de choix (formulaire, aperçu du labyrinthe en
  vue de dessus, bouton « Jouer », bouton « Retour à l'écran titre »), plus d'écran titre.
- **V3** — clic « Jouer » : vue FPS, bouton « Retour au choix de labyrinthe » visible.
- **V4** — viewport 375 x 812 sur l'écran titre : illustration entière, boutons empilés,
  aucun débordement horizontal.

## 7. Points d'attention / risques
- `main.js` dépasse 1000 lignes ; T1, T4, T6 y ajoutent du câblage. Garder la logique
  dans des modules purs (`screens.js`) et `main.js` comme simple câblage.
- Fichiers communs à presque tous les items (`main.js`, `index.html`, `fr.js`,
  `styles.css`) : le mode parallèle ne peut guère paralléliser T1, T4, T5, T6, T7.
  Ordre conseillé : T5 avant T1, T4, T6, T7.
- Faux DOM des tests fonctionnels : tout `getElementById` nouveau renvoie `null` tant
  que `ELEMENT_IDS` n'est pas complété. Le `developpeur` ne doit pas masquer l'erreur par
  des `?.` partout ; le `testeur` complète les listes.
- Garder les identifiants DOM existants (renommer `fps-enter-button` casserait de
  nombreux tests et la section visual-qa).
- Le lien de partage continue de ne jamais modifier la barre d'adresse.
- `docs/agents/testing.md` (visual-qa, mise en route) : ajouter le clic sur
  `#title-new-game-button` avant `#maze-seed`.

## 8. Questions ouvertes
- Arrivée par lien partagé : directement sur le choix (choix retenu) ou par l'écran
  titre ?
