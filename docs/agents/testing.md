# Tests

Runner natif `node:test` + `node:assert/strict`. Zéro dépendance.

## Lancer les tests
- Tous les tests (unitaires + fonctionnels) : `npm test`
- Vérification complète : `npm run build` (alias de `npm test`, pas de compilation)
- Un seul fichier : `node --test tests/unit/maze.test.js`
- Tests d'une liste de fichiers seulement (mode parallèle de "new todolist") :
  `node --test <fichier1> <fichier2> ...` (chemins explicites, pas de glob)

`npm test` lance `node --test` **sans argument** : Node découvre automatiquement les
fichiers `*.test.js` (motif par défaut, `node_modules` exclu). Ne pas ajouter de glob en
argument : non supporté en Node 20 (version de la CI).

Pas de test navigateur automatisé (pas de Playwright) : le rendu canvas et le câblage
DOM se vérifient manuellement (voir plus bas).

## Vérification visuelle (vague visual-qa)
- Dossier servi : `src`
- Serveur : `node scripts/visual-qa-server.mjs --root src --out docs/visual-qa`
- URL : `http://127.0.0.1:8765/`
- Mise en route : sans paramètre, la page s'ouvre sur l'écran de choix de la version
  (`#version-screen`) ; cliquer `#version-escape-button` (« Fuite ») ou
  `#version-shooter-button` (« Chasse ») pour ouvrir l'écran titre (`#title-screen`,
  « Changer de version » : `#title-version-button`) ; cliquer `#title-new-game-button`
  (écran de choix du labyrinthe), saisir une graine fixe dans `#maze-seed` (ex. `42`),
  cliquer `#generate-button` (vue de dessus), puis `#fps-enter-button` (« Jouer », vue
  FPS). Raccourcis : `?seed=42&w=8&h=8` ouvre directement l'écran de choix en Fuite,
  `?seed=42&w=8&h=8&v=shooter&m=3` en Chasse avec 3 monstres. Écran de fin :
  `#end-screen` (HTML, à juger sur le `screenshot`).
- Entrées (`KeyboardEvent.code`) : `ArrowUp` avancer, `ArrowDown` reculer,
  `ArrowLeft`/`ArrowRight` tourner, `AltLeft` + flèche pas de côté,
  `ShiftLeft` courir, `ControlLeft` tirer (Chasse seulement ; maintenue, tir continu),
  `Tab` carte plein écran, `KeyP` pause / reprise (`#pause-screen`,
  HTML), `Escape` ouvre la popin « Quitter la partie ? » (`#quit-screen`, HTML ;
  `#quit-cancel-button`, `#quit-confirm-button` ; un second `Escape` annule), directement
  la vue de dessus si la manche est finie. Si le navigateur piloté perd le focus, la
  manche se met en pause (`blur`) : vérifier que `#pause-screen` est masqué avant de
  juger un critère, un `KeyP` le referme.
- Souris (Pointer Lock) : clic `computer` au centre du canvas en FPS, puis vérifier
  `document.pointerLockElement === document.querySelector('canvas')` par
  `javascript_tool`. Rotation : `document.dispatchEvent(new MouseEvent('mousemove',
  { movementX: 200 }))` (sans effet hors verrou). Le navigateur automatisé peut refuser le
  verrou : les critères qui l'exigent sont alors `non concluant`. Chasse : un clic gauche
  (`mousedown` `button: 0`) tire seulement souris capturée.

- Gestes tactiles (viewport 375 x 812, ou 812 x 375 en paysage) : `javascript_tool` envoie
  un `PointerEvent` (`pointerType: 'touch'`, `pointerId` fixe, `bubbles: true`) sur un
  bouton `[data-action="forward"]` etc. : `pointerdown`, attente, puis `pointerup`.
  Les boutons ne sont visibles qu'en FPS sur écran compact.

- Scores : une victoire écrit le cookie `labyrinthe_sombre_scores`, gardé après
  rechargement. Pour repartir d'un tableau vide avant des captures, `javascript_tool` :
  `document.cookie = 'labyrinthe_sombre_scores=; Path=/; Max-Age=0'`. Écran des scores :
  `#title-scores-button` sur l'écran titre, dans les deux versions. Exemple avec des scores de
  Fuite et de Chasse, à poser à la racine du serveur puis recharger :
  `document.cookie = 'labyrinthe_sombre_scores=v3~e:~n:3072_16_16~x:~E:~N:3053_16_16_3.1920_16_16_1~X:; Path=/'`.

## Écrire un test
- Emplacement : `tests/unit/` (logique pure : `src/maze/`, `src/game/`,
  `src/render/maze-geometry.js`, `src/render/raycaster.js`, `src/render/wall-textures.js`,
  `src/render/surface-textures.js`, `src/render/automap.js`, `src/i18n/`) et
  `tests/functional/` (serveur statique, flux bout en bout côté Node, dont la balade FPS
  `fps-walkthrough.test.js`).
  Jamais dans `src/` : tout `src/` est servi au navigateur.
- Nommage : `<module>.test.js` (ex. `maze.test.js`, `static-server.test.js`).
- Import du code testé par chemin relatif avec extension :
  `import { generateMaze } from '../../src/maze/maze.js';`.
- Tests déterministes : utiliser des graines fixes ; ne pas dépendre de `Math.random`.
- Serveur : `createStaticServer({ root })` depuis `scripts/static-server.mjs`, puis
  `listen(0, '127.0.0.1')` (port éphémère) et `close()` dans `after`.
- Grilles de test : pour une géométrie maîtrisée (couloir, pièce fermée), construire
  directement `{ width, height, tiles: Uint8Array }` (`TILE.FLOOR = 0`, `TILE.WALL = 1`).
- Boucle de jeu : `createGameLoop` se teste avec un faux `requestFrame` qui empile les
  callbacks et que le test avance à la main (horodatages fixés) ; aucun `setTimeout`.
- Clavier : utiliser des codes physiques (`ArrowUp`, `ArrowLeft`…) via `actionForCode`.
- Aléa dans les tests de propriété : `createRng` du projet, jamais `Math.random`.
- Rôles : seuls les agents `testeur` et `testeur-securite` écrivent dans `tests/`.

### Tests de la vue FPS
| Fichier | Couvre |
|---|---|
| `tests/unit/grid.test.js` | `isWallTile` (cohérence avec `tiles`, hors grille, non entier) |
| `tests/unit/player.test.js` | départ, orientation, gel, erreurs, `normalizeAngle` |
| `tests/unit/input.test.js` | `KEY_BINDINGS`, `actionForCode`, `computeIntent`, `createRunMode`, `syncCapsLock` (Verr Maj), `toggleRunMode` (bouton « Toujours courir ») |
| `tests/unit/movement.test.js` | vitesses, rotation, bornage de `dt`, collisions, glissement, non-tunnel |
| `tests/unit/loop.test.js` | ordre `update`/`render`, `dt`, `start` idempotent, `stop` |
| `tests/unit/raycaster.test.js` | distances DDA, anti fish-eye, angles alignés, `projectColumn`, `fogFactor`, `FOG_DISTANCE`, `mixColor` |
| `tests/unit/wall-textures.test.js` | `generateWallTexture` (couleurs, déterminisme, joint de bord, erreurs), `shadeTexture`, `textureIndexForTile` (répartition, reproductibilité), `textureColumn`, `textureSlice`, clés `texture*` de `PALETTE` |
| `tests/unit/surface-textures.test.js` | `generateSurfaceTexture` (couleurs, déterminisme, joints, erreurs), `surfaceBufferSize`, `surfaceRowDistance`, `castSurfaces` (remplissage, brouillard, portée `fogDistance`, mapping, translation entière, erreurs), clés `floor*` / `ceiling*` de `PALETTE` |
| `tests/unit/automap.test.js` | `createExploredMask`, `revealVisibleTiles` (voisines, couloir, murs, portée, idempotence, erreurs), `automapLayout` (mini, plein écran, petits canvas), clés `automap*` de `PALETTE` |
| `tests/functional/fps-automap.test.js` | exploration le long du parcours BFS : tuiles traversées marquées, labyrinthe non entièrement révélé |
| `tests/unit/sprites.test.js` | projection (cohérence avec `castRays`, tri, exclusions), `worldSize` par sprite |
| `tests/unit/i18n-locales.test.js` | parité des clés et paramètres `fr`/`en`, `setLocale`, `detectLocale` |
| `tests/unit/i18n-all-locales.test.js` | les 9 langues : parité des clés et paramètres, ordre, détection, noms propres |
| `tests/unit/i18n.test.js` | clés `fps.*` (dont `fps.goal`), `end.*`, `canvas.labelFps` et `canvas.labelFpsMap` |
| `tests/functional/fps-walkthrough.test.js` | parcours BFS de la cellule (0, 0) à (7, 7) sans collision |
| `tests/functional/static-server.test.js` | modules `game/`, `render/` et `audio/` FPS servis (dont sortie, état de partie, `render/monster-sprite.js`, `audio/bong.js`, `audio/monster-cries.js`, `audio/monster-audio.js` et `audio/spatial.js`), boutons FPS, `end-screen`, `replay-button`, `end-new-maze-button` et `fps-goal` dans `/` |
| `tests/unit/fps-renderer.test.js` | non-régression : `globalAlpha` à 1 pour chaque tranche de mur, voile de brouillard borné, option `fogDistance` (voile plus fort si plus courte, valeur invalide = défaut) |
| `tests/unit/share-link.test.js` | `parseNonNegativeInteger` (formats refusés, 10 chiffres au plus), `parseShareParams` (absent, valide, bornes, doublons, longueur, difficulté en liste blanche, ordre des raisons, gel, erreurs), `buildShareUrl` (chemin conservé, requête et fragment remplacés, `d` facultatif, erreurs), aller-retour, pureté |
| `tests/functional/share-link.test.js` | lien construit puis analysé : même labyrinthe, même sortie, même départ du monstre que la génération directe |
| `tests/unit/difficulty.test.js` | `DIFFICULTY`, `DIFFICULTY_IDS`, `DIFFICULTY_SETTINGS` (gel profond, clés, « Normal » = `MONSTER` et `FOG_DISTANCE`, marche < traque < course, ordre des niveaux), `isDifficulty` (liste blanche, noms de prototype), `difficultySettings` (erreurs), contrat de graine (même apparition aux trois niveaux) |
| `tests/unit/pathfinding.test.js` | `tileDistances`, `pathDistance`, `shortestPath` (couloir, pièce séparée, chemin contigu, déterminisme, gel, erreurs), `cellToTile`, `tileAt` |
| `tests/unit/exit.test.js` | `findExit` (plusieurs graines et tailles, jamais (0, 0), distance maximale parmi les culs-de-sac, préférence cul-de-sac, repli sans cul-de-sac, règle d'égalité, gel, erreurs), `isAtExit` |
| `tests/unit/game-state.test.js` | `createGameState`, `checkVictory`, `declareDefeat` (premier état final l'emporte, même référence), `isGameOver`, erreurs |
| `tests/unit/round.test.js` | `createRound` (mêmes joueur et monstre qu'avant l'extraction de `main.js`, réglages de chaque difficulté, gel, déterminisme par graine, erreurs propagées), `stepRound` (équivalence avec l'ancienne image de `update()`, rotation souris avant le pas, bilan, victoire avant le monstre, victoire prioritaire au contact, défaite au contact pendant la grâce, partie finie -> même référence, `monsterStepped`, `ended` une seule fois, `dt` 0, `TypeError`), `isRoundOver`, `roundDanger` (0 en grâce et en fin de partie), pureté et imports (scan statique) |
| `tests/unit/exit-texture.test.js` | `generateExitTexture` (cadre, centre, 3 couleurs, déterminisme, erreurs), `isExitFace` (faces vues depuis la sortie, face opposée d'un mur partagé, exit absent) |
| `tests/unit/monster.test.js` | `createMonster` (cellule, distance minimale, sortie évitée, déterminisme, repli, erreurs), `stepMonster` (grâce, bornage, déplacement, jamais sur un mur, errance, traque et hystérésis, événements `TURN` et `SPOT` (forme, ordre, au plus un par pas, sans tirage), pureté), `isCatching`, capture garantie, `monsterSprite` |
| `tests/functional/fps-monster.test.js` | simulation de `update` par `stepRound` : capture d'un joueur immobile (`LOST`), fuite en courant (`WON`), capture en marchant, victoire prioritaire, « Rejouer » déterministe |
| `tests/functional/fps-exit.test.js` | parcours `shortestPath` jusqu'à la sortie avec `stepPlayer` : `PLAYING` avant la tuile de sortie, `WON` en y entrant, `declareDefeat` sans effet ensuite |
| `tests/unit/monster-sprite.test.js` | `generateMonsterSprite` (3 images distinctes, déterminisme, alpha 0/255, centre opaque, yeux et dents présents, bouche plus ouverte en image 2, erreurs), `monsterFrame` (cycle 0, 1, 2, 1, périodes 0.8 s en errance et 0.4 s en traque, grâce -> image 0, erreurs), `monsterFrameSprite` (kind `monster-k`, `worldSize`, gel, erreurs), constantes égales à celles de `game/monster.js` |
| `tests/unit/bong.test.js` | constantes `BONG` et `BONG_SYNTH` (gel, coups graves, durée <= `minInterval`), `bongGain` (formule quadratique, repères, silence à partir de 36, continuité, surcharge, erreurs), `selectBongGain` (maximum des `turn`, types ignorés, événements réels de `stepMonster`, erreurs), `bongSchedule` (4 voix, valeurs exactes, gel, erreurs) |
| `tests/unit/monster-audio.test.js` | faux `AudioContext` injecté : création paresseuse, `UNAVAILABLE`, rejets absorbés, paramètres conformes à `bongSchedule`, gain borné, délai `minInterval`, `suspend` (arrêt des voix), `onended`, exception en cours de programmation, `playCry` (paramètres conformes à `crySchedule`, délai `CRY.minInterval`, indépendance cri/bong), `playAlert` (4 voix en passe-bande conformes à `alertSchedule`, délai `ALERT.minInterval`), `playSlurp` (voix coupées, filtres chaînés, état `FINALE`, fin naturelle -> `SUSPENDED`), `suspend`/`resume` en `FINALE`, pannes de `createBiquadFilter` et `createOscillator` |
| `tests/unit/monster-cries.test.js` | constantes `CRY`, `SLURP`, `CRY_SYNTH`, `SLURP_SYNTH` (gel, `SPOT_EVENT_TYPE` égal à `MONSTER_EVENT.SPOT`), cri aigu (>= 1000 Hz jusqu'à 0.35 s, >= 500 Hz partout), sluuurp grave (fin <= 100 Hz, coupure décroissante), durées, `cryGain`, `selectCryGain`, `crySchedule` et `slurpSchedule` (voix, invariants, vibrato, filtres, gel, erreurs) |
| `tests/functional/fps-monster-cries.test.js` | simulation de `update` (par `stepRound`) et `endRound` : un seul cri au début de la traque, défaite -> sluuurp sans `suspend` immédiat puis `SUSPENDED`, victoire -> `playVictory` sans sluuurp, `suspend` seulement en cas d'échec, « Rejouer » et sortie FPS pendant le sluuurp |
| `tests/functional/fps-bong.test.js` | simulation de `update` : premier bong à la fin de la grâce, gains croissants à l'approche, silence au-delà de la portée, cycle `resume`/`suspend` (entrée, sortie, retour, fin de partie) |
| `tests/unit/mouse-look.test.js` | `MOUSE_LOOK` (gel, valeurs finies positives), `mouseTurnDelta` (signe, valeur, borne `maxEventDelta`, valeurs non finies ou non nombres -> 0, surcharge et erreurs d'`options`), `accumulateTurn` (somme, borne `maxFrameTurn`, `delta` non fini ignoré, `pending` non fini -> 0), `applyMouseTurn` (x et y inchangés, normalisation, gel, même référence pour 0 ou non fini, erreurs, pureté), même sens que `stepPlayer` avec `turn: 1` |
| `tests/functional/fps-mouse-look.test.js` | `main.js` réel sous faux DOM (`requestPointerLock`, `exitPointerLock`, `pointerLockElement` espionnés) : verrou au clic en FPS seulement (pas en tactile, partie finie, pause), refus absorbés, rotation verrouillée seulement, cumul vidé par `blur`/`startRound`, perte du verrou -> pause, libération à la sortie, en fin de manche et en pause sans double pause, Échap verrouillé, non-régression clavier |
| `tests/unit/pause.test.js` | `PAUSE_REASON` (gel, 3 valeurs), `createPauseState`, `pauseGame` (première raison conservée, même référence), `resumeGame`, `isPaused`, `canPause` (pause, `WON`, `LOST`), erreurs |
| `tests/functional/fps-pause.test.js` | simulation de la boucle : monstre figé et premier `dt` nul à la reprise, pas de défaite en pause, `suspend`/`resume` une seule fois, pas de pause en fin de partie, reprise déterministe, câblage de `main.js` (source : `blur`, `visibilitychange`, `startRound`, `exitFps`) |
| `tests/functional/fps-monster-appearance.test.js` | sans DOM (faux canvas) : monstre derrière un mur non dessiné par `drawFpsView`, image dessinée = image de `monsterFrame`, grâce -> `monster-0`, aucun monstre dans `drawAutomap` ; dans `drawMaze`, le monstre n'apparaît que via l'option `replay` (source de `main.js`) |
| `tests/unit/replay.test.js` | `createReplayRecording`, `recordReplaySample` (rythme, `force`, valeurs non finies ignorées, compaction, mémoire constante), `finishReplay` (copie, gel, `duration`), `replaySampleAt` (bornes, interpolation, angle par le plus court arc), `replayTrail`, lecture (`stepReplayPlayback`, `togglePlayback`, `cycleSpeed`), `tileToCellPoint`, pureté |
| `tests/unit/canvas-replay.test.js` | `drawMaze` (faux contexte) : sans option `replay`, appels identiques à avant ; avec, un arc par marqueur et une polyligne |
| `tests/functional/plan-avant-partie.test.js` | `main.js` sous faux DOM : plan entier sans sortie ni joueur (chargement, génération, abandon, défaite), jamais dessiné en FPS, pause ou popin, abandon sans score ni replay puis manche neuve |
| `tests/functional/quitter-partie.test.js` | popin « Quitter la partie ? » : ouverture, annulation, confirmation, clavier, souris capturée, perte de focus, tactile, langue, attributs ARIA, popin absente |
| `tests/functional/replay-victoire.test.js` | simulation jusqu'à la victoire avec enregistrement (premier échantillon au départ, dernier dans la sortie, monstre identique) ; `main.js` sous faux DOM : bouton présent après victoire comme après défaite (titre « défaite » pour la seconde), entrée et sortie du replay, Échap -> écran de fin, « Rejouer » efface le replay |
| `tests/unit/score.test.js` | `computeScore` et `computeShooterScore` (exemples des plans, facteurs, bornes, erreurs), `insertScore` (Fuite et Chasse), format v3 (v2 reprise, v1 refusée, aller-retour, refus stricts, entrées hostiles), `cookiePath`, `scoreCountUp`, pureté |
| `tests/unit/score-store.test.js` | faux `document` / `location` : `load` (v3, v2, absent, voisins, doublon, valeur invalide, getter qui lève), `save` (chaîne exacte, `Secure` en https, setter qui lève) |
| `tests/functional/fps-score.test.js` | `main.js` sous faux DOM et faux cookie : victoire -> écriture, relecture, écran des scores, cookie corrompu, défaite sans écriture |
| `tests/functional/score-deux-onglets.test.js` | cookie changé pendant la manche (autre onglet) : scores gardés et rang à jour ; cookie effacé ou illisible : scores de la session gardés ; écran des scores relu |

Dans `fps-renderer.js`, seul l'état `globalAlpha` du dessin des murs texturés est
testé (faux contexte, `tests/unit/fps-renderer.test.js`). Le reste (cache de
textures, rendu visuel, repli en aplat) et le câblage clavier de `main.js` (canvas,
DOM) se vérifient manuellement.

## Tests de la publication GitHub Pages
- `tests/unit/pages-workflow.test.js` : analyse textuelle (sans parseur YAML) de
  `.github/workflows/pages.yml` : déclencheurs, permissions minimales, `concurrency`,
  actions `actions/*@vN`, publication de `src` seul, `npm test` avant l'upload, absence
  de secrets et de `npm install`, non-régression de `check-agents-sync.yml`.
- `tests/unit/subpath-resolution.test.js` : vérifie que les références de `index.html`
  et les imports de `src/**/*.js` se résolvent sous un sous-chemin
  (`https://example.github.io/dark-maze-escape/`) vers des fichiers existants de
  `src/`, et qu'aucun chemin absolu `/…` n'existe.
- `tests/unit/security-static-scan.test.js` couvre déjà l'absence de réseau sortant et
  les imports non relatifs : ne pas le dupliquer.

## Pièges connus
- **Traversée de chemin** : `fetch` normalise les `..` avant l'envoi. Pour tester
  `/../package.json`, `/%2e%2e/...`, `/..%5c...`, `/%00`, utiliser `node:http`
  (`http.request({ path })`) avec le chemin brut.
- **HEAD** : vérifier l'absence de corps, pas seulement le statut.
- **Modules purs** : `src/maze/`, `src/game/`, `maze-geometry.js`, `raycaster.js`,
  `wall-textures.js`, `surface-textures.js`, `automap.js`, `sprites.js`, `monster-sprite.js`, `src/audio/` et `src/i18n/` doivent rester importables sous Node ; un accès au DOM, à
  `requestAnimationFrame` ou à `performance` y casse les tests unitaires.
- **Fermeture du serveur** : oublier `server.close()` laisse le processus de test ouvert.
- **Node 20 vs plus récent** : `pages.yml` tourne en Node 20 et `tests.yml` en Node 20 et 24 ;
  éviter les API plus récentes que Node 20.
- **Langue du poste** : depuis Node 21, `navigator.languages` suit la langue de la machine. Un test
  qui charge `src/main.js` et attend des textes français importe `../french-navigator.js` en
  premier, ou pose son propre `navigator`.
- **Image longue** : `stall(ms)` de `main-dom.js` simule une image en retard (page gelée).
- **Chemins absolus `/…`** : ils fonctionnent avec `npm start` (servi à la racine) mais
  cassent sur GitHub Pages (servi sous `/dark-maze-escape/`). Toujours `./` ou `../`.

## Vérification manuelle
`npm start`, ouvrir `http://127.0.0.1:8080/` : écran titre seul au chargement (titre,
illustration pixel art en fausse 3D, « Nouvelle partie » ; en Fuite, monstre penché d'un angle de
mur, griffes sur l'arête, lueur dorée d'une embrasure à gauche ; en Chasse, monstre entier en recul,
explosion sur l'épaule, boule en bas à gauche qui vise le torse) ;
« Nouvelle partie » -> écran de choix du labyrinthe (labyrinthe affiché, « Jouer » et
« Retour à l'écran titre ») ; « Retour à l'écran titre » -> écran titre ; lien partagé
(`?seed=…`, valide ou non) -> écran de choix directement ; en 375 x 812, illustration
entière, boutons empilés, pas de défilement horizontal ; « Générer » sans toucher la graine change la graine et le dessin ; graine saisie différente + « Générer » reproduit ce labyrinthe ; graine affichée
ressaisie telle quelle + « Générer » -> autre graine ; taille 65 -> message d'erreur, ancien labyrinthe conservé ;
redimensionnement -> même labyrinthe redessiné ; console sans erreur.

Vue FPS : « Jouer » -> vue FPS, formulaire masqué, aide visible ; ↑ avance,
↓ recule, ←/→ tournent, Alt + ←/→ pas de côté, Maj accélère ; murs infranchissables, glissement le long des murs ; les flèches ne font pas
défiler la page ; Ctrl+R / Ctrl+L fonctionnent ; Échap et le bouton « Retour au choix
de labyrinthe » ouvrent la popin « Quitter la partie ? » (jeu figé, muet) ; Échap ou « Continuer la
partie » -> la partie reprend là où elle en était ; « Quitter » -> vue de dessus (même labyrinthe
entier, ni sortie ni départ), puis « Jouer » -> manche neuve depuis le départ ; Tab et Maj+Tab
restent dans la popin ; clic sur le voile -> rien ; « Nouveau labyrinthe » puis « Jouer » -> départ réinitialisé ;
Alt+Tab en marchant -> pas de touche collée et manche en pause au retour ; redimensionnement en FPS -> image nette,
sans déformation ; fluidité correcte en 64x64 ; console sans erreur.

Pause (vue FPS) : `P` met en pause (écran « En pause ») et coupe le son ; `P` reprend et
les bongs reviennent ; Alt+Tab vers une autre fenêtre visible -> manche en pause au
retour ; changement d'onglet -> manche en pause au retour, muette jusqu'à la reprise ;
Échap en pause -> popin « Quitter la partie ? », Échap -> toujours en pause, « Quitter » -> vue de
dessus, puis « Jouer » -> manche neuve hors pause ; Tab en pause atteint
« Reprendre » ; le bouton tactile « Pause » met en pause et reprend ; console sans
erreur.

Souris (vue FPS, ordinateur) : clic dans la vue -> curseur capturé ; souris à droite ->
la vue tourne à droite, à gauche -> à gauche ; mouvement vertical sans effet ; clavier
toujours complet ; Échap -> souris libérée et écran « En pause » (on reste en FPS), puis
la règle de la pause s'applique ; « Reprendre » ne recapture pas la souris, un clic dans
la vue la reprend ; écran de fin et sortie FPS -> curseur libre, boutons cliquables ;
clic en vue de dessus -> rien ; sur téléphone, aucun verrou ; console sans erreur.

Textures des murs (vue FPS) : murs texturés (briques majoritaires, quelques lames, pois
et cœurs) ; faces est/ouest plus claires que nord/sud ; brouillard visible au loin ;
collé contre un mur, texture rognée sans étirement aberrant ni trou ; motifs nets (pas
de flou) ; même graine regénérée -> mêmes textures aux mêmes endroits ;
redimensionnement en FPS -> rendu toujours net ; fluidité correcte en 64 x 64 ; console
sans erreur.

Automap (vue FPS) : mini-carte semi-transparente en bas à gauche, centrée sur le joueur,
nord en haut ; elle se remplit en explorant ; aucune zone non vue n'apparaît ; Tab (AZERTY
et QWERTY) ouvre la carte plein écran cadrée sur tout le labyrinthe, Tab la ferme ;
maintenir Tab ne fait pas clignoter ; on peut marcher carte ouverte ; Échap carte ouverte ->
popin, annuler -> carte toujours ouverte ; quitter puis « Jouer » -> mini-carte, exploration remise à zéro ; « Nouveau labyrinthe » ->
exploration remise à zéro ; redimensionnement -> carte toujours en bas à gauche, nette ;
fluidité correcte en 64 x 64 carte ouverte ; console sans erreur.

Sol et plafond (vue FPS) : `npm start`, « Jouer » ; sol carrelé sombre et plafond
sombre à panneaux (bordures de panneau un peu plus claires), sans trou ni décalage à la jonction avec les murs ; motif fixe dans le
monde quand on avance ou tourne (il ne glisse pas avec la caméra) ; brouillard du sol
raccordé à celui des murs au loin, moiré faible ; redimensionnement -> rendu net ;
fluidité correcte en 64 x 64 et en plein écran ; console sans erreur.

Sortie et victoire : porte lumineuse visible au loin en FPS, cadrée, jamais sur la face
opposée d'un mur ; vue de dessus : jamais de marqueur de sortie, même après une
manche terminée (le replay, lui, la montre) ; Chasse : porte rouge sombre, puis dorée une fois le quota atteint ; automap : sortie affichée
seulement une fois vue ; objectif affiché sous l'aide en FPS ; entrée dans la sortie ->
écran de fin, boucle arrêtée, mini-carte visible dessous, focus sur « Rejouer » ; Tab
passe d'un bouton à l'autre ; « Rejouer » -> départ, même sortie, exploration vide ;
« Nouveau labyrinthe » -> autre graine, on reste en FPS ; Échap sur l'écran de fin ->
vue de dessus sans popin, puis « Jouer » -> manche neuve ; même graine -> même sortie ;
console sans erreur.

Monstre (à vérifier une fois son apparence livrée, il est invisible avant) : il ne bouge
qu'en FPS, et pas pendant les 3 premières secondes ; il traque à l'approche et on le
distance en courant ; le contact affiche l'écran « Attrapé ! » ; « Rejouer » redonne le
même départ du monstre ; console sans erreur.

Son « bong bong » : aucun son en vue de dessus, ni avant le premier « Jouer » ;
en FPS, premier « bong bong » à la fin de la grâce (3 s), si le monstre est à portée ;
bongs plus forts à l'approche du monstre, silence quand il est très loin ; son coupé à
l'instant même à l'ouverture de la popin « Quitter » (Échap), au changement d'onglet et sur l'écran de fin ;
son de retour au retour sur l'onglet en FPS et à « Rejouer » ; console sans erreur ni
avertissement d'autoplay bloquant ; navigateur sans Web Audio (ou fabrique forcée en
échec) : le jeu fonctionne, muet.

Cris du monstre : cri aigu à l'instant où le monstre se met à traquer, pas de cri répété
pendant la poursuite ; nouveau cri seulement après l'avoir semé puis être revenu à
portée. Contact : « sluuurp » complet par-dessus l'écran « Attrapé ! », plus aucun bong ni
cri. Échap ou changement d'onglet pendant le sluuurp : coupure immédiate. « Rejouer »
pendant le sluuurp : coupure, puis bongs normaux. Console sans erreur.

Victoire : à l'entrée dans la sortie, fanfare (arpège montant puis accord, environ 2,6 s,
plus aucun bong ni cri), halo doré et étincelles montantes sur la vue FPS, indication
« Appuie sur une touche pour passer » en bas et légende « [fanfare de victoire] » ; écran
de fin après 2,4 s par-dessus une image dorée figée. Une touche (Z, Échap…), un clic sur
la vue ou un bouton tactile pendant l'animation : écran de fin aussitôt, on reste en FPS ;
une touche encore tenue en entrant dans la sortie ne passe pas l'animation. Changement
d'onglet pendant l'animation : écran de fin et fanfare coupée. Son coupé (X) : animation
et légende sans fanfare. Système réglé sur « réduire les animations » : écran de fin
immédiat sur l'image dorée, fanfare jouée. « Rejouer » ensuite : partie normale, console
sans erreur.

Replay : après une victoire ou une défaite, « Revoir la partie » sur l'écran de fin (titre
« Replay de ta victoire » ou « Replay de ta défaite »). Défaite : écran « Attrapé ! » sans
score, « Quitter le replay » ramène sur la dernière image FPS. Vue de dessus du labyrinthe entier avec la sortie, point clair au départ et
triangle d'orientation, point rouge du monstre, trait du chemin derrière le point clair,
barre de contrôle sous la vue (Lecture / Pause, Vitesse ×1 -> ×2 -> ×4, Recommencer,
temps « 0:12 / 1:03 » et barre de progression). Fin de lecture : point clair sur la
sortie, temps « t / t », dernière image conservée ; Lecture repart du début. Échap ou
« Quitter le replay » : écran de fin sur l'image dorée, focus sur « Revoir la partie ».
Changement d'onglet : lecture en pause. Aucun son. « Rejouer » ou « Nouveau labyrinthe »
effacent le replay. Console sans erreur.

Son spatialisé : au casque, monstre à gauche -> bong à gauche ; on tourne de 180° -> bong
à droite ; monstre devant -> centre ; sluuurp au centre ; navigateur sans
`StereoPannerNode` : sons au centre, console sans erreur.

Tactile (vrai téléphone) : « Jouer » -> croix à gauche et actions à droite, en
portrait comme en paysage, sans défilement ni zoom ; ▲ avance, ↺ ↻ tournent, plusieurs
doigts ensemble (avancer + tourner) ; « Pas de côté » change ↺ ↻ en ◀ ▶ (pas de côté,
bordure en pointillés) et un nouvel appui les rétablit ; « Toujours courir » active ou
coupe la course ; pas de bouton « Courir » maintenu ; « Carte » bascule la carte ;
lever le doigt arrête le mouvement ; pas de menu contextuel à l'appui long.

## Vérification en ligne
Après un push sur `main` et un run « Publier sur GitHub Pages » vert, ouvrir
<https://david-bouyssel.github.io/dark-maze-escape/> et dérouler la même liste que
la vérification manuelle ci-dessus. Seule exception tolérée en console : un 404 sur
`/favicon.ico`. Vérifier aussi que l'URL sans `/` final (`…/dark-maze-escape`)
redirige vers l'URL avec `/`. Le CDN peut servir l'ancienne version quelques minutes.
