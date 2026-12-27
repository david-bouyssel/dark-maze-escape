# Architecture

Application navigateur en JavaScript ES modules vanilla, exécutée telle quelle (aucune
étape de compilation). Node >= 20 sert uniquement aux tests et au serveur de dev.

## Structure du code

```
package.json                     # scripts npm, "type": "module", aucune dépendance
src/                             # racine servie au navigateur (et seulement elle)
  index.html                     # page, sans texte en dur (attributs data-i18n), sauf titre et description en anglais
  styles.css                     # mise en page + variables CSS sombres
  main.js                        # câblage DOM : écrans (showScreen), formulaire -> génération -> rendu,
                                 # bascule vue de dessus <-> FPS, clavier, boucle, audio,
                                 # cycle de manche (startRound/endRound, animation de victoire,
                                 # écran de fin showEndScreen, enregistrement et écran REPLAY) ;
                                 # l'état de manche est délégué à game/round.js (Fuite) ou
                                 # game/shooter-round.js (Chasse) ; version courante currentVariant
                                 # (écran de version, jamais stockée), tir, compteur, sons de la Chasse
  i18n/
    fr.js                        # ressources texte françaises (export nommé `fr`)
    en.js                        # ressources texte anglaises (export nommé `en`, mêmes clés)
    es.js, it.js, de.js, pt.js   # idem : espagnol, italien, allemand, portugais
    zh.js, ja.js, ko.js          # idem : chinois simplifié, japonais, coréen
    flags.js                     # FLAGS, createFlagSvg(doc, code) : drapeaux SVG dessinés en code
    i18n.js                      # t(key, params), applyTranslations(root), setLocale/getLocale/detectLocale/localeTag (attribut `lang`)
  storage/
    score-store.js               # SCORE_COOKIE, createScoreStore({ document, location }) : load() / save(book) d'un ScoreBook (Fuite et Chasse), seul accès au cookie, ne lève jamais
  maze/
    random.js                    # PRNG déterministe mulberry32
    maze.js                      # génération, accès aux murs, constantes
    grid.js                      # grille de tuiles (toTileGrid) + isWallTile
  game/                          # logique pure du jeu (vue FPS)
    player.js                    # createPlayer(grid), normalizeAngle, PLAYER_RADIUS
    input.js                     # ACTION (dont TOGGLE_SOUND, KeyX, TOGGLE_RUN et TOGGLE_STRAFE boutons tactiles), KEY_BINDINGS (KeyboardEvent.code), computeIntent, RunMode (createRunMode, syncCapsLock, toggleRunMode)
    touch-input.js               # TOUCH_ACTIONS, touchActionFor, TouchState (pressTouch/releaseTouch/touchActions) : doigts -> actions ; applyTouchStrafe (bascule « Pas de côté »)
    movement.js                  # stepPlayer (rotation, déplacement, collisions), MOVEMENT
    mouse-look.js                # rotation à la souris (pur) : MOUSE_LOOK, mouseTurnDelta, accumulateTurn, applyMouseTurn
    loop.js                      # createGameLoop (requestFrame/cancelFrame injectés)
    render-quality.js            # qualité de rendu adaptative (pure) : RENDER_QUALITY, createRenderQuality, stepRenderQuality (dt injecté), columnWidthFor (2, 3 ou 4 px : murs, sol et plafond)
    pathfinding.js               # BFS sur la grille de tuiles : tileDistances, pathDistance, shortestPath, cellToTile, tileAt, hasLineOfSight
    exit.js                      # findExit(grid) (cul-de-sac le plus éloigné de (0, 0)), isAtExit
    game-state.js                # GAME_STATUS, createGameState, checkVictory, declareDefeat, isGameOver
    pause.js                     # PAUSE_REASON, createPauseState, pauseGame, resumeGame, isPaused, canPause
    monster.js                   # monstre (pur) : createMonster (placement.avoid), createMonsterAt, stepMonster, isCatching, monsterSprite, MONSTER
    danger.js                    # indicateur de danger (pur) : dangerLevel(pathDistance), DANGER (niveau 0..1 selon la distance de chemin)
    difficulty.js                # niveaux de difficulté (pur) : DIFFICULTY, DIFFICULTY_IDS, DIFFICULTY_SETTINGS (réglages du monstre + fogDistance + fireCooldown : délai entre deux tirs de la Chasse, 0,3 / 0,7 / 1,3 s ; Fuite l'ignore), isDifficulty, difficultySettings
    game-variant.js              # versions (pur, n'importe rien) : GAME_VARIANT (escape, shooter), GAME_VARIANT_IDS, isGameVariant, MONSTER_COUNT (1..5, défaut 1), isMonsterCount
    projectile.js                # boules de la Chasse (pur, n'importe que ../maze/grid.js) : SHOT, createProjectile, stepProjectiles (sous-pas, mur, touche)
    shooter-round.js             # manche Chasse (pure) : SHOOTER, SHOOTER_EVENT, RESPAWN_SEED_SALT, monsterSeedFor, createShooterRound, stepShooterRound, isExitLocked (porte fermée tant que kills < killsRequired), isShooterRoundOver, shooterRoundDanger, liveMonsters, fireCooldownFraction (part 0..1 du délai de tir restant, pour la barre)
    round.js                     # manche (pure) : createRound, stepRound (pas d'une image : souris, joueur, bilan, victoire, monstre, défaite), isRoundOver, roundDanger
    replay.js                    # replay de la partie terminée (pur, n'importe rien) : REPLAY, createReplayRecording (monsterSlots), recordReplaySample, recordReplayExplosion, finishReplay, replaySampleAt, replayExplosionsAt, replayTrail, createReplayPlayback, stepReplayPlayback, togglePlayback, cycleSpeed, tileToCellPoint
    score.js                     # score (pur) : SCORE, computeScore (Fuite), computeShooterScore (Chasse), emptyScoreTable, insertScore, emptyScoreBook, mergeScoreBooks, serializeScoreBook, parseScoreBook (format v3, lit aussi v2, tout ou rien), cookiePath, scoreCountUp ; n'importe que ./difficulty.js, ./game-variant.js, ./movement.js et ../maze/maze.js
    screens.js                   # écrans (pur, n'importe rien) : SCREEN (version, title, setup, play, replay, scores, rules), SCREEN_TRANSITIONS, isScreen, canNavigate, navigate
    share-link.js                # lien de partage (pur) : SHARE_PARAM, SHARE_LIMITS, SHARE_STATUS, parseNonNegativeInteger (règle unique du formulaire et de l'URL), parseShareParams (?seed=&w=&h=&d=&v=&m=, tout ou rien), buildShareUrl
  render/
    palette.js                   # couleurs sombres (constantes, dont teintes FPS, textures et vignette de danger `dangerVignette`) ; LOCKED_EXIT_PALETTE : sortie verrouillée (Chasse), rouge sombre
    maze-geometry.js             # labyrinthe -> segments de murs (pur)
    canvas-renderer.js           # dessin de la vue de dessus (canvas) : labyrinthe entier ; options `exit` et `replay` pour le replay seulement
    title-renderer.js            # illustrations des écrans titre et de version (canvas) : pixel art fixe en fausse 3D, grille TITLE_ART 160×100, drawTitleArt(canvas, { palette?, scene? }), scènes TITLE_SCENE (escape : monstre penché d'un angle à droite, griffes sur l'arête, lueur dorée d'une embrasure à gauche ; shooter : monstre entier en recul, explosion sur l'épaule, boule suivante en bas à gauche ; version-escape et version-shooter : cartes de l'écran de version, motifs utiles dans les lignes 14 à 86 pour un rognage en bandeau ; absente ou inconnue -> escape), déterministes ; n'importe que ./palette.js
    raycaster.js                 # raycasting DDA pur : castRays, projectColumn, fogFactor, FOG_DISTANCE, mixColor
    wall-textures.js             # textures procédurales des murs FPS (pur) : motifs RGBA, choix par tuile, mapping texel
    surface-textures.js          # textures procédurales du sol et du plafond FPS (pur) : motifs RGBA, floor casting, taille du tampon
    fps-renderer.js              # dessin de la vue FPS (canvas) : drawFpsView (option danger : vignette rouge des bords ; option fogDistance : portée du brouillard des murs, sol, plafond et sprites ; option columnWidth : 2, 3 ou 4 px CSS pour les murs, le sol et le plafond, défaut 2, pilotée par `render-quality.js`), cache de textures hors écran, tampon sol/plafond
    automap.js                   # automap (pur) : masque d'exploration, révélation par le champ de vision, mise en page mini/plein écran
    automap-renderer.js          # dessin de l'automap (canvas) : drawAutomap, par-dessus la vue FPS
    sprites.js                   # projection des sprites (pur) : projectSprites (option par sprite elevation, emissive recopié), isSpriteColumnVisible
    shot-sprite.js               # sprite de la boule (pur, n'importe rien) : generateShotSprite (RGBA), SHOT_SPRITE_KIND
    explosion-sprite.js          # explosion (pure, n'importe que ../maze/random.js) : generateExplosionFrames (4 images RGBA, graine fixe), explosionFrameSprite, EXPLOSION_FRAME_KINDS
    exit-texture.js              # texture de la porte de sortie (pur) : generateExitTexture, isExitFace, EXIT_FOG_SCALE
    monster-sprite.js            # sprite du monstre (pur) : generateMonsterSprite (3 images RGBA), monsterFrame (cycle de mâchoire), monsterFrameSprite
    victory-animation.js         # animation de victoire (pure) : VICTORY_ANIMATION (2,4 s, 70 particules, graine fixe), createVictoryParticles, victoryFrame (glow, flash, particules, done) ; n'importe que ../maze/random.js
    victory-renderer.js          # dessin de la victoire (canvas) : drawVictoryOverlay(canvas, frame, { palette? }) par-dessus l'image FPS ; n'importe que ./palette.js
  audio/
    bong.js                      # son « bong bong » (pur) : BONG, BONG_SYNTH, bongGain (distance de chemin -> gain), selectBongGain, bongSchedule
    monster-cries.js             # cris du monstre (pur) : ALERT, CRY, SLURP, ALERT_SYNTH, CRY_SYNTH, SLURP_SYNTH, alertGain, selectAlertGain, alertSchedule, cryGain, selectCryGain, crySchedule, slurpSchedule
    sound-captions.js            # sous-titres des sons (pur) : CAPTION, captionSide, selectCaptions, createCaptionState, stepCaptions (légendes « [bong bong] à gauche », « [alerte] », « [cri] », et en Chasse « [tir] », « [explosion] », « [un monstre renaît] » ; 4 lignes au plus)
    shooter-sounds.js            # sons de la Chasse (pur, n'importe que ./bong.js) : SHOT_SOUND, EXPLOSION_SOUND, RESPAWN_SOUND, explosionGain, selectShotGain, selectExplosionGain, selectRespawnGain, selectLoudestEvent, shotSchedule, explosionSchedule, respawnSchedule
    victory-music.js             # fanfare de victoire (pure) : VICTORY_MUSIC, VICTORY_SYNTH, victorySchedule (arpège montant puis accord, 2,6 s)
    monster-audio.js               # lecteur Web Audio des sons du monstre et de la fanfare (contexte injecté) : createMonsterAudio (play, playAlert, playCry, playShot, playExplosion, playRespawn, playSlurp, playVictory, setMuted/isMuted : coupure indépendante de suspend/resume ; play/playAlert/playCry prennent un pan [-1, 1], playSlurp au centre), MONSTER_AUDIO_STATE
    spatial.js                   # panoramique stéréo (pur) : SPATIAL, stereoPan (joueur + monstre -> pan), relativeLateral
scripts/
  static-server.mjs              # createStaticServer({ root }) : bibliothèque testable
  serve.mjs                      # CLI : lance le serveur sur src/
  sync-agents.mjs                # synchro .claude/agents <-> .github/agents
tests/
  unit/                          # tests unitaires node:test
  functional/                    # tests fonctionnels (serveur statique)
.github/workflows/
  check-agents-sync.yml          # CI : synchro des agents
  pages.yml                      # CI : npm test puis publication de src/ sur GitHub Pages
  tests.yml                      # CI : npm test sur les pull requests (Node 20 et 24)
```

### Couches et règles de dépendance
| Couche | Rôle | Règles |
|---|---|---|
| `src/maze/` | Logique pure | Aucun DOM, `window`, `Math.random`, `Date`. N'importe que `src/maze/`. Importable sous Node et navigateur. |
| `src/game/` | Logique pure du jeu | Aucun DOM, `window`, `document`, `Math.random`, `Date`, `performance`, `requestAnimationFrame`. N'importe que `src/game/` et `src/maze/`. `loop.js` reçoit `requestFrame`/`cancelFrame` par injection, sans valeur par défaut globale. `pathfinding.js`, `exit.js` et `game-state.js` n'importent que `src/game/` et `../maze/grid.js` ; `pause.js` n'importe que `./game-state.js` ; `mouse-look.js` n'importe que `./player.js` (`normalizeAngle`) ; `monster.js` n'importe que `./pathfinding.js`, `../maze/random.js` et `../maze/grid.js` ; `share-link.js` n'importe que `../maze/maze.js` (`MAZE_LIMITS`) et `../maze/random.js` (`MAX_SEED`) et reçoit `location.search` / `location.href` de `main.js` ; `round.js` n'importe que `./player.js`, `./movement.js`, `./mouse-look.js`, `./monster.js`, `./game-state.js`, `./round-stats.js`, `./difficulty.js` et `./danger.js` (composition des appels existants, aucun BFS de plus) ; `shooter-round.js` (Chasse) n'importe que `./player.js`, `./movement.js`, `./mouse-look.js`, `./monster.js`, `./projectile.js`, `./pathfinding.js`, `./game-state.js`, `./round-stats.js`, `./difficulty.js`, `./danger.js`, `./game-variant.js` et `../maze/random.js` (un BFS par réapparition, jamais un par image) ; `projectile.js` n'importe que `../maze/grid.js` ; `game-variant.js` n'importe rien ; `share-link.js` n'importe pas `game-variant.js` (listes blanches et bornes reçues en options) ; la Fuite ne passe jamais par `shooter-round.js` ; `danger.js`, `difficulty.js` et `render-quality.js` sont purs et n'importent rien (`render-quality.js` : `stepRenderQuality(state, dt)` et `columnWidthFor(state)` ; le dt vient de `createGameLoop`, `main.js` passe `columnWidth` à `drawFpsView`). Les BFS (`findExit`, monstre) ne tournent jamais à chaque image : une fois par génération, ou par arrivée du monstre sur une tuile. |
| `src/render/` | Dessin | Seuls `canvas-renderer.js`, `fps-renderer.js`, `automap-renderer.js`, `title-renderer.js` et `victory-renderer.js` touchent au contexte canvas. `victory-animation.js` reste pur et n'importe que `../maze/random.js`. `maze-geometry.js`, `raycaster.js`, `wall-textures.js`, `surface-textures.js`, `automap.js` (n'importe que `../maze/grid.js` et `./raycaster.js`), `exit-texture.js` (n'importe au plus `./wall-textures.js`), `monster-sprite.js` (n'importe rien : kind et modes recopiés de `game/monster.js`), `shot-sprite.js` (n'importe rien), `explosion-sprite.js` (n'importe que `../maze/random.js`) et `palette.js` restent purs ; `wall-textures.js` n'importe que `./raycaster.js` et renvoie des tableaux RGBA (`Uint8ClampedArray`) ; `surface-textures.js` n'importe que `./raycaster.js` et `./wall-textures.js` et écrit seulement dans le tableau reçu (`castSurfaces`) ; seul `fps-renderer.js` crée canvas et `ImageData`. N'importe jamais `src/game/` : le joueur est lu par sa forme `{ x, y, angle }`. |
| `src/audio/` | Son | `bong.js` est pur : aucun DOM, `window`, `Math.random`, `Date`, `performance`, aucune API Web Audio ; n'importe rien. `monster-cries.js` est pur au même titre et n'importe que `./bong.js` (réutilise `bongGain`). `sound-captions.js` est pur au même titre (aucun DOM, Web Audio, `Math.random`, `Date`) et n'importe que `./bong.js` et `./monster-cries.js` (sélecteurs de gain : une légende par type si gain > 0). `victory-music.js` est pur au même titre (aucune API Web Audio ni DOM) et n'importe au plus `./monster-cries.js`. `shooter-sounds.js` (Chasse) est pur au même titre et n'importe que `./bong.js` ; types d'événements recopiés (`'shot'`, `'explosion'`, `'respawn'`) ; `sound-captions.js` et `monster-audio.js` l'importent aussi. `monster-audio.js` n'importe que `./bong.js`, `./monster-cries.js` et `./victory-music.js`, ne crée que des nœuds `createOscillator`, `createGain`, `createBiquadFilter` et `createStereoPanner` (ce dernier seulement s'il existe : sinon le son est joué au centre ; un échec du panner ne fait jamais abandonner le son ; jamais `createPanner`, `createBuffer` ni worklet). Le lecteur reçoit le contexte par la fabrique injectée `createContext` (création paresseuse au premier `resume()`) : jamais de `window`, `AudioContext` ou `webkitAudioContext` global, ni `fetch`, `decodeAudioData`, élément `<audio>`, `MediaStream` ou micro. Ses méthodes ne lèvent jamais. N'importe jamais `src/game/` : l'événement est lu par sa forme `{ type, pathDistance }` (`'turn'` recopié dans `TURN_EVENT_TYPE`, `'spot'` dans `SPOT_EVENT_TYPE`). Un seul `AudioContext` dans l'application : le cri, le sluuurp et la fanfare de victoire passent par le même lecteur. Aucun fichier son. `spatial.js` est pur (aucun DOM, Web Audio, `Math.random`, `Date`) et n'importe rien : il calcule le panoramique (`stereoPan`, `relativeLateral`) à partir de la position du joueur et du monstre ; `main.js` l'importe et passe un nombre `pan` au lecteur (qui n'importe pas `spatial.js`). |
| `src/game/touch-input.js` | Suivi des doigts (pur) | Aucun DOM, `window`, `document`, `performance`, `Date` ; n'importe que `./input.js`. Seul `main.js` lit les `PointerEvent` et passe par `touchActionFor` (liste blanche). |
| `src/storage/` | Persistance | Seule couche qui lit ou écrit un cookie (meilleurs scores). N'importe que `../game/score.js`. `document` et `location` sont injectés, aucun accès global. Aucun autre fichier de `src/` n'accède à un stockage du navigateur ; `localStorage`, `sessionStorage`, `indexedDB` et `caches` restent interdits partout. |
| `src/i18n/` | Ressources texte | Pur. `applyTranslations(root)` ne touche qu'au `root` reçu. |
| `src/main.js` | Point d'entrée navigateur | Seul fichier qui lit/écrit le DOM global (en `textContent` uniquement), tire une graine aléatoire (`crypto.getRandomValues`), pose les écouteurs clavier/`blur`/`visibilitychange`, souris (`click` sur le canvas, `mousemove`, `mousedown`/`mouseup` (tir de la Chasse, souris capturée), `pointerlockchange`, `pointerlockerror` sur `document`, Pointer Lock API), fournit `requestAnimationFrame`/`cancelAnimationFrame` à la boucle et la fabrique d'`AudioContext` au lecteur de bongs (seul fichier qui lit `window.AudioContext`, repli `window.webkitAudioContext`). |
| `scripts/` | Outillage Node | Serveur de dev générique ; ne connaît aucun fichier de `src/` hormis `/` -> `index.html`. |

Sens des dépendances : `main.js` -> `game/`, `render/`, `maze/`, `i18n/`, `audio/`,
`storage/` ; `storage/` -> `game/score.js` ;
`audio/` -> rien d'extérieur ; `game/` ->
`maze/` ; `render/` -> `maze/` ; `maze/` -> rien d'extérieur. `scripts/` n'importe rien de `src/` (il sert des fichiers).

## Modèle de données

Une seule persistance : le **cookie des meilleurs scores** (`labyrinthe_sombre_scores`,
`Path` = répertoire de la page, `Max-Age` d'un an, `SameSite=Strict`, `Secure` en https, sans
`Domain`). Il contient un `ScoreBook` `{ escape, shooter }` : un classement par version. Format
v3 : `v3~e:<F>~n:<F>~x:<F>~E:<C>~N:<C>~X:<C>` (facile, normal, cauchemar ; minuscules pour la
Fuite, majuscules pour la Chasse), entrée Fuite `<score>_<largeur>_<hauteur>`, entrée Chasse
`<score>_<largeur>_<hauteur>_<monstres>`, entrées séparées par `.`, au plus 5 par niveau, triées.
Lecture stricte, tout ou rien (512 caractères au plus) : valeur invalide ou version inconnue ->
deux classements vides. Une v2 valide (`v2~e:<F>~n:<F>~x:<F>`) est reprise : scores de Fuite
conservés, Chasse vide ; la lecture n'écrit rien, le passage en v3 se fait à la première victoire.
La v1 avait une rapidité moins exigeante : ses scores ne sont pas comparables, donc elle est lue
comme vide. Changer une formule de score impose de changer de version.

Rapidité : `timeFactor = sqrt(référence / temps)`, bornée à [0,2 ; 1], arrondie au centième.
Référence : `exitDistance / (walkSpeed × runFactor)`, le plus court chemin en courant.
Chasse (`computeShooterScore`, N = `round.killsRequired`) : même formule, multipliée par
`1 + 0,25 × (N − 1)` ; la référence ajoute `(N − 1) × fireCooldown` du niveau. Les monstres
tués au-delà de N et les tirs manqués ne comptent pas.

Coordonnées `(x, y)` : `x` colonnes vers la
droite, `y` lignes vers le bas, index de cellule `y * width + x`.

- **Maze** (`generateMaze({ width, height, seed })`, objet gelé) : `width`, `height`
  (bornes `MAZE_LIMITS` = 2..64), `seed` (entier 0..`MAX_SEED` = `0xFFFFFFFF`), `cells`
  (`Uint8Array` de `width * height` masques de murs). Arbre couvrant par DFS itératif,
  puis `addLoops` ouvre jusqu'à `round(width * height * LOOP_RATIO)` murs internes
  (`LOOP_RATIO = 0.15`) tirés au hasard, sans toucher aux culs-de-sac de l'arbre ni créer
  de bloc 2x2 ouvert : plusieurs chemins pour semer le monstre.
- **Bits de mur** `WALL` : `N = 1`, `E = 2`, `S = 4`, `W = 8` (bit à 1 = mur présent ;
  `ALL_WALLS = 15`). Lecture via `hasWall(maze, x, y, wall)`.
- **Grille de tuiles** (`toTileGrid(maze)`) : `(2w+1) x (2h+1)`, `TILE.FLOOR = 0`,
  `TILE.WALL = 1`, index `ty * width + tx`. `isWallTile(grid, tx, ty)` : `true` si mur,
  hors grille ou coordonnées non entières (monde fermé), sans exception.
- **Repère FPS** : unité = 1 tuile ; angle en radians, `0` = est (`+x`), `PI/2` = sud
  (`+y`), normalisé dans `[0, 2*PI)`. Centre de la cellule `(cx, cy)` :
  `(2*cx + 1.5, 2*cy + 1.5)`.
- **Player** (`createPlayer(grid)`, objet gelé) : `{ x, y, angle }`, départ en
  `(1.5, 1.5)` (cellule (0, 0)), orienté est si la tuile `(2, 1)` est un sol, sinon sud.
  Rayon de collision `PLAYER_RADIUS = 0.2`.
- **Intent** (`computeIntent(pressedActions, { alwaysRun })`, objet gelé) : `move`, `strafe`, `turn`
  (`-1|0|1`), `run` (booléen). Les actions opposées s'annulent. `alwaysRun` (« Toujours
  courir », `main.js`) inverse la course : `run = Maj xor alwaysRun`. Il suit l'état de
  Verr Maj (lu sur `keydown`, `keyup` et `pointerdown` souris, avant tout filtre, via
  `syncCapsLock`) et le bouton tactile `toggleRun` (`toggleRunMode`, sans appui maintenu).
  Pas de touche R.
- **RayHit** (`castRays`) : `distance` perpendiculaire (anti fish-eye, `>= MIN_DISTANCE`),
  `side` (`'x'|'y'`), `tileX`, `tileY`, `wallX` dans `[0, 1)`.
- **TextureData** (`generateWallTexture(kind, palette, size)`, objet gelé) : `width`,
  `height` (`TEXTURE_SIZE = 32`), `data` (`Uint8ClampedArray` RGBA, alpha 255). Motifs
  `WALL_TEXTURE` : `bricks`, `planks`, `dots`, `hearts` (poids 10/4/3/3). Motif d'une
  tuile mur = `textureIndexForTile(tileX, tileY)` (hachage entier déterministe, sans
  aléa) : mêmes coordonnées -> même motif, donc même graine -> mêmes textures.
- **TextureData sol/plafond** (`generateSurfaceTexture(kind, palette, size)`, `kind` de
  `SURFACE_TEXTURE` : `floor` carrelé, `ceiling` à panneaux sombres) : même forme que les
  murs. `castSurfaces` applique ces textures par floor casting dans un tampon RGBA réduit
  (`SURFACE_SCALE = 2`, au plus `MAX_SURFACE_PIXELS` ; pixels de 3 ou 4 px et borne
  abaissée d'autant quand la qualité adaptative baisse), avec le même brouillard que les
  murs. `fps-renderer.js` dessine ce tampon (agrandi sans lissage) avant les murs ; repli
  sur le dégradé ciel / `ground` en cas d'échec.
- **Masque d'exploration** (`createExploredMask(grid)`) : `Uint8Array` de
  `width * height` de la grille de tuiles (`0` non vue, `1` vue). Structure
  **mutable** : appartient à `main.js`, `revealVisibleTiles` la modifie sur place. Liée à la
  manche : créée neuve par `startRound()`, elle ne sert qu'à l'automap et au bilan.
  Seconde structure mutable, même règle : l'**enregistrement du replay**
  (`createReplayRecording()`, `{ interval, count, data: Float32Array }`, 5 valeurs par
  échantillon, tampon unique alloué par manche, compaction au-delà de `REPLAY.maxSamples`),
  modifié sur place par `recordReplaySample`. `finishReplay` en tire un instantané gelé et
  copié (`lastReplay`).
  `ACTION.TOGGLE_MAP` (`Tab`, même touche sur QWERTY et AZERTY ; Maj+Tab ignoré, `preventDefault` de Tab seulement en vue FPS) bascule
  `AUTOMAP_MODE.MINI` / `FULL` ; `drawAutomap` est appelé après `drawFpsView`.
  `ACTION.TOGGLE_SOUND` (`KeyX`, bouton `#sound-toggle-button`) appelle `toggleSound()` :
  `monsterAudio.setMuted(!isMuted())`, libellé et `aria-pressed` mis à jour. Actif en FPS,
  en pause (`PAUSED_KEY_HANDLERS`) et sur l'écran de fin ; l'état n'est pas réinitialisé
  entre parties. Non stocké (perdu au rechargement).
- **État de pause** (`pause.js`) : `{ paused, reason }` gelé, `reason` dans
  `PAUSE_REASON` (`manual`, `blur`, `hidden`) ou `null`. `pauseGame` garde la première
  raison, `resumeGame` et `pauseGame` renvoient la même référence si rien ne change,
  `canPause` exige une manche hors pause et non finie. Vit dans `main.js` (`pauseState`),
  hors de `GameState` ; remis à zéro par `startRound()` et `exitFps()`.
- **Difficulté** (`difficulty.js`) : trois niveaux (`easy`, `normal`, `nightmare`), chacun
  `{ monster, monsterRunning, fogDistance, fireCooldown }` gelé en profondeur. `monsterRunning` =
  `monster` + `hearingDistance` (facile 0, normal 18, cauchemar 24 tuiles de chemin) +
  `loseTime` (facile 1,5 ; normal 2,5 ; cauchemar 3,5 s) + `calmDuration` (facile 6 ; normal 4 ;
  cauchemar 3 s), appliqué par `stepRound` quand le joueur court. `loseTime` et
  `calmDuration` ne figurent que dans `monsterRunning` (0 dans `MONSTER`). `monster` surcharge `chaseSpeed`,
  `chaseDistance`, `graceDuration` et `sightDistance` de `MONSTER` (passé en `options` à
  `createMonster` et `stepMonster`) ; « Normal » vaut exactement `MONSTER` et
  `FOG_DISTANCE`. Le niveau est lu dans `#maze-difficulty` par `main.js` (liste blanche
  `isDifficulty`, sinon `normal`) au début de chaque manche et figé dans `round.settings` ;
  un changement de niveau en vue de dessus ne met à jour que le lien de partage (aucune
  manche n'existe hors FPS). La graine, le
  labyrinthe, la sortie et la case d'apparition du monstre n'en dépendent pas. Non stocké.
- **Sprites** : `projectSprites(sprites, player, w, h, options)` reprend la caméra de `castRays`
  et renvoie `{ kind, depth, screenX, size, left, right, top, bottom, worldSize }` du plus
  loin au plus proche ; taille monde = `sprite.worldSize` s'il est fourni, sinon
  `options.worldSize`, sinon 0.35 tuile. `isSpriteColumnVisible(depth, hit)` assure
  l'occlusion par les murs. `drawFpsView(..., { sprites, spriteImages })` dessine après
  les murs, avec des images fournies par l'appelant (`Map` kind -> image) ; un kind absent
  de la Map est ignoré, le renderer ne génère aucune image de sprite. Ordre : sol/plafond,
  murs, sprites, automap. Les images du monstre (`monster-sprite.js`) sont créées par
  `main.js` au démarrage (canvas hors écran, Map indexée par `MONSTER_FRAME_KINDS`).
- **Exit** (`findExit(grid)`, objet gelé) : `{ cellX, cellY, tx, ty, x, y, distance }`.
  Parmi les culs-de-sac (repli : toutes les cellules s'il n'y en a aucun), cellule dont
  la tuile centrale est la plus éloignée de la tuile (1, 1) au sens de
  `tileDistances` (BFS 4-connexité, voisins dans l'ordre `NEIGHBOR_OFFSETS` N, E, S, W) ;
  égalité -> plus petit index de cellule. Cul-de-sac sur les labyrinthes générés, jamais
  (0, 0). Les
  renderers la reçoivent par l'option facultative `exit` (`{ tx, ty }` pour
  `drawFpsView`/`drawAutomap`, `{ cellX, cellY }` pour `drawMaze`).
- **GameState** (`createGameState()`, objet gelé) : `{ status }`, `GAME_STATUS` =
  `playing | won | lost`. `checkVictory` et `declareDefeat` renvoient un nouvel état ou
  la même référence ; le premier état final l'emporte.
- **MonsterState** (`createMonster(grid, seed, { exit })`, objet gelé) : `{ tx, ty,
  nextTx, nextTy, fromTx, fromTy, progress, x, y, mode, heading, pathDistance,
  graceRemaining, rngState, seesPlayer, lured, unseenTime, calmRemaining }`. Déplacement de tuile en tuile (centre à centre) ; `x, y`
  en tuiles, même repère que le joueur. `mode` : `MONSTER_MODE` `wander | chase`
  (traque si distance de chemin `<= chaseDistance`, retour en errance au-delà de
  `chaseDistance + chaseHysteresis`). Ouïe : si `hearingDistance > 0` (joueur qui court) et
  distance `<= hearingDistance`, le monstre passe en traque avec `lured = true` (même `HUNT`,
  aucun tirage) ; cette traque cesse à la décision suivante sans course ou hors de portée
  d'ouïe, sauf à `<= chaseDistance` (`lured = false`, traque ordinaire) ; une traque ordinaire
  qui dépasse l'hystérésis mais reste entendue est perdue (errance) ; `heading` : `N | E | S | W | null` ;
  perte de piste (joueur qui court, `loseTime > 0`) : une traque non `lured` s'arrête à
  l'hystérésis, ou après `loseTime` s hors de vue (`unseenTime`, figé si le joueur ne court pas,
  remis à 0 à la vue) ; elle passe alors en errance avec un répit `calmRemaining` (`calmDuration`
  s) pendant lequel le bruit est ignoré et la traque ne reprend qu'à `<= chaseDistance` et en vue.
  Vérifié en fin de pas, après la vue ; aucun BFS ni événement ajouté ;
  `graceRemaining > 0` : endormi. Le tirage d'errance n'est pas une fermeture stockée :
  `rngState` (uint32) est rejoué par `createRng` à chaque tirage. `stepMonster` renvoie
  `{ monster, events }` (événements `TURN` gelés `{ type, heading, pathDistance, x, y }`,
  à chaque changement de cap, `HUNT` gelé `{ type, pathDistance, x, y }` au passage `wander` ->
  `chase` (avant le `TURN` de la même décision, au plus un par pas), et `SPOT` gelé `{ type, pathDistance, x, y }` quand le monstre
  se met à voir le joueur : `seesPlayer` passe à `true` en fin de pas (distance euclidienne
  `<= sightDistance` et `hasLineOfSight` sans mur), après les `TURN`, au plus un par pas ;
  pour le son ; `SPOT` ne change ni le mode ni les tirages). `monsterSprite(monster)` donne
  `{ x, y, kind: 'monster' }` pour `drawFpsView` ; `monsterFrameSprite` le transforme en
  `{ x, y, kind: 'monster-<n>', worldSize }` selon `monsterFrame(time, mode, graceRemaining)`
  (mâchoire 0, 1, 2, 1 ; cycle de 0.8 s en errance, 0.4 s en traque ; image 0 pendant la
  grâce). `round.time` avance dans `stepRound` et repart à 0 à chaque manche. Sans
  image `monster-<n>` dans `spriteImages`, le sprite est ignoré. Réglages dans `MONSTER` (surcharge partielle
  par `options`). Lié à la manche : recréé par `startRound()`, `null` après génération.
- **Round** (`round.js`, objet gelé, une manche) : `{ grid, exit, settings, player,
  monster, state, time, stats }`. `settings` : réglages de difficulté de la manche
  (`difficultySettings`) ; `state` : `GameState` ; `time` : secondes de jeu (horloge de la
  mâchoire) ; `stats` : `RoundStats` du bilan (temps et distance, horloge distincte de
  `time`). `createRound({ grid, seed, exit, difficulty })` propage les erreurs de
  `difficultySettings`, `createPlayer` et `createMonster`. `stepRound(round, intent, dt,
  turn)` rend `{ round, events, monsterStepped, ended, running }` gelé (`running` :
  `intent.run` et déplacement réel pendant ce pas) : manche finie -> même
  référence, `events` vide, `ended` faux, horloges non avancées. `roundDanger(round)` : 0
  pendant la grâce et en fin de manche, sinon `dangerLevel(monster.pathDistance)`. Dans
  `main.js`, `round` vaut toujours `null` en vue de dessus : `startRound()` le crée à l'entrée en
  FPS, `exitFps()` l'oublie. Le masque d'exploration reste dans
  `main.js` (il dépend de `render/automap.js`).
- **Bong** : `bongGain(pathDistance)` vaut `BONG.maxGain` (0.75) jusqu'à 2 tuiles de
  chemin, décroît linéairement en `(1 - u)` jusqu'au silence à 36 tuiles (et `Infinity`).
  `selectBongGain(events)` garde le maximum des événements `turn` d'un pas (un bong par
  image). `bongSchedule(startTime, gain)` donne 4 voix gelées (2 coups graves 98 Hz puis
  73.42 Hz à 0.3 s, chacun fondamentale `sine` + partiel `triangle` x2.76). Le lecteur
  (`createMonsterAudio`, états `idle | running | suspended | unavailable`) n'enchaîne pas
  deux bongs à moins de `BONG.minInterval` (0.9 s, horloge `ctx.currentTime`) et arrête
  les voix en cours à `suspend()`.
- **Cris du monstre** : `cryGain(pathDistance)` suit la courbe de `bongGain` avec
  `CRY.maxGain` (0.5) ; `selectCryGain(events)` garde le maximum des événements `spot`.
  `crySchedule(startTime, gain)` donne 3 voix stridentes (dents de scie et carré autour de
  1300 Hz, vibrato 22 Hz, 0.72 s) ; `slurpSchedule(startTime)` donne 3 voix (glissando
  grave 260 -> 70 Hz filtré en passe-bas résonant, puis un « p » final ; 1.25 s). Voix
  `SynthVoice` à points d'automation (`set | linear | exponential`). Le lecteur refuse un
  cri à moins de `CRY.minInterval` (6 s) du précédent, indépendamment des bongs.
  `playSlurp()` coupe toutes les voix, joue le sluuurp et passe en état `finale` (seul le
  sluuurp sonne) ; à la fin naturelle de sa dernière voix, le contexte est suspendu
  (`suspended`). `suspend()` et `resume()` en `finale` coupent le sluuurp.
- **Fanfare de victoire** : `victorySchedule(startTime, gain)` donne des voix `SynthVoice`
  (arpège do majeur montant puis accord tenu, 2,6 s, toutes >= 400 Hz). `playVictory()`
  partage l'état `finale` du sluuurp : refusée (`false`) hors `running` ou en muet, sinon
  coupe toutes les voix, joue la fanfare, puis contexte suspendu à la fin naturelle ;
  `suspend()` et `resume()` en `finale` la coupent.
- **Animation de victoire** : `victoryFrame(particles, t, { reducedMotion })` renvoie une
  image gelée en coordonnées normalisées (`glow` 0 -> 1, `flash` un seul pic <= 0,35,
  particules montantes, `done` à `VICTORY_ANIMATION.duration`) ; `reducedMotion` donne
  directement l'image finale (`glow` 1, sans particule, `done`).
- **Segments de murs** (`wallSegments(maze)`) : `{ x1, y1, x2, y2 }` en unités de cellule,
  sans doublon.

Stabilité des graines : le résultat « graine -> labyrinthe » dépend de mulberry32, du
départ (0, 0), de l'ordre de tirage des voisins (DFS itératif), de `randomInt`, de
`LOOP_RATIO` et de l'ordre des candidats de `addLoops`. Tout
changement de l'un d'eux casse les graines déjà partagées. La sortie d'une graine dépend
en plus de `toTileGrid`, de l'ordre des voisins du BFS, de la préférence pour les
culs-de-sac et de la règle d'égalité de
`findExit` (jamais le labyrinthe). Le monstre d'une graine (apparition, errance) dépend
de `MONSTER_SEED_SALT`, de l'ordre des candidats (index croissant), de `NEIGHBOR_OFFSETS`
et de l'ordre des tirages (jamais le labyrinthe). Un lien partagé (`?seed=&w=&h=&d=`)
dépend en plus des noms de paramètres (`SHARE_PARAM`) et des identifiants de difficulté
(`easy`, `normal`, `nightmare`) : les renommer casse les liens déjà partagés.

## Flux de données

1. Chargement de `index.html` (servi par `npm start` en local, ou par GitHub Pages sous
   `/dark-maze-escape/`) -> `main.js` (module).
2. `main.js` appelle `applyTranslations(document)`, renseigne `document.title`, puis lit
   une seule fois `location.search` par `parseShareParams` (dans un `try`). Lien absent :
   graine aléatoire et taille par défaut (16 x 16). Lien valide : le formulaire est
   prérempli (taille, graine, difficulté) puis `generateFromForm` le revalide. Lien
   invalide (ou exception) : valeurs par défaut, graine aléatoire, puis
   `errors.sharedLink` (texte fixe, jamais la valeur reçue). La barre d'adresse n'est
   jamais modifiée (pas de `history`). Toute génération réussie (et un changement de
   difficulté en vue de dessus) écrit dans `#share-link` (`.value`) le lien
   `buildShareUrl(location.href, …)` ; `d` est omis pour le niveau par défaut. « Copier le
   lien » : `navigator.clipboard.writeText` seulement si `isSecureContext`, sinon ou en cas
   d'échec, sélection du champ et `share.copyManual`. `#share-panel` est masqué en FPS.
2 bis. Écrans (`game/screens.js`, `currentScreen` dans `main.js`) : écran initial VERSION
   (`#version-screen`, deux cartes `.version-card` qui sont chacune un bouton entier :
   `#version-escape-button` et `#version-shooter-button`, avec un canvas décoratif
   (`#version-escape-canvas`, `#version-shooter-canvas`, scènes `version-escape` et
   `version-shooter` de `drawTitleArt`, redessinées à l'affichage et au `resize`), le nom et une
   phrase ; côte à côte, ou empilées avec dessin en bandeau sur mobile ; focus sur la version
   courante, Fuite au chargement) ; un choix fixe `currentVariant` (aucune manche n'existe
   sur cet écran, labyrinthe gardé) puis ouvre TITLE ; « Changer de version » (`#title-version-button`) ramène à
   VERSION. `applyVariant()` paramètre les écrans selon la version (Chasse : phrase du titre,
   version affichée et colonne « Monstres » de l'écran des scores, sous-titre, champ
   « Monstres », règles `#rules-shooter` au lieu de `#rules-escape`, objectif FPS, légende du replay, bouton tactile « Tirer »). Écran titre TITLE
   (`#title-screen`, illustration `drawTitleArt` en pixel art fixe (grille `TITLE_ART`, scène `shooter` en
   Chasse, `escape` en Fuite, libellé accessible basculé par `applyVariant()`), redessinée
   au `resize` tant que l'écran est visible), ou SETUP si l'URL contient un lien de partage
   (valide ou non, pour que `errors.sharedLink` soit visible), dans la version du lien (`v`, Fuite
   si absent ou lien invalide ; `m` choisit le nombre de monstres). `showScreen(next)` applique
   `navigate(currentScreen, next)` (transition refusée -> rien), masque les sections
   (`#title-screen`, `#scores-screen`, `#rules-screen` ; `#game-screen` visible pour SETUP,
   PLAY, REPLAY) et place le focus (TITLE -> « Nouvelle partie », SETUP -> « Jouer ce labyrinthe »).
   « Nouvelle partie » -> SETUP (aucune régénération), « Retour à l'écran titre »
   (`#setup-back-button`) -> TITLE (aucune manche à conserver). `viewMode === 'fps'` si et seulement
   si `currentScreen === PLAY` : `enterFps()` / `exitFps()` posent PLAY / SETUP eux-mêmes,
   leurs gardes ne testent que `viewMode`. Pas d'Échap sur l'écran de choix. « Règles du jeu » (`#title-rules-button`) -> RULES : boîte modale
   (`#rules-screen`, voile, panneau `.rules-dialog` qui défile seul) par-dessus l'écran titre, rendu
   inerte (`titleScreen.inert`) et laissé visible derrière. Fermeture (« Fermer », Échap, clic sur le voile) -> TITLE.
3. Soumission (clic « Changer le plan » ou Entrée) : si le champ graine est vide ou égal à la graine du
   labyrinthe affiché, `main.js` tire une graine au hasard (`forceRandomSeed`) ; sinon il reproduit
   la graine saisie. `main.js` valide les champs (entiers, `MAZE_LIMITS`, `MAX_SEED`) ; si invalide,
   affiche un texte de ressource dans la zone `role="alert"` et conserve le labyrinthe précédent.
4. Saisie valide : `generateMaze` -> `drawTopView()` -> mise à jour de la ligne
   d'information (`info.current`).
5. Redimensionnement de la fenêtre : nouveau `drawTopView()` du même labyrinthe (pas de
   regénération) ; rien à faire en vue FPS (chaque image s'adapte à la taille).
6. Toute génération réussie calcule aussi `currentGrid = toTileGrid(maze)` et
   `currentExit = findExit(currentGrid)` (dans le même `try` que `generateMaze` : échec ->
   `errors.generic`, labyrinthe précédent conservé), remet `round` à `null` (départ
   réinitialisé) et masque l'écran de fin. La vue de
   dessus (`drawTopView()`) dessine le labyrinthe entier par `drawMaze(canvas, maze)` sans
   option : jamais la sortie, le départ, le joueur ni le monstre, même après une manche. Le
   plan n'est jamais dessiné pendant une manche.
7. « Jouer ce labyrinthe » (`#fps-enter-button`) : toujours une manche neuve par `startRound()` (échec de
   `createRound` -> `errors.round`, on reste en vue de dessus), `viewMode = 'fps'`, formulaire et
   bouton d'entrée masqués (`hidden`), bouton de sortie, aide et objectif (`#fps-goal`)
   affichés, `aria-label` du canvas -> `canvas.labelFps`, ensemble des actions vidé,
   `monsterAudio.resume()` (le premier appel crée le contexte audio, dans le geste du
   clic), `gameLoop.start()`, focus sur le bouton de sortie. Un seul canvas sert aux deux vues.
   `startRound()` : `round = createRound({ grid: currentGrid, seed: currentMaze.seed,
   exit, difficulty })` (joueur au départ, monstre déterministe : même départ et même
   errance à chaque « Rejouer » ; échec -> `errors.round`), exploration remise à zéro,
   actions vidées, écran de fin masqué.
8. En FPS, sur `window` (hors FPS : ignorés) ; `actionForCode(event.code)` (position
   physique, schéma Doom : flèches seules ; Alt = `STRAFE_MOD` qui change ← → en pas de côté, Ctrl = `FIRE`, F = `FIRE_KEY`). `keydown` : ignoré avec Meta ; avec Ctrl/Alt, seules flèches, Maj, Alt, Ctrl et F passent (Ctrl+F reste la recherche du navigateur) (`reconcileModifiers` resynchronise Alt/Ctrl d'après l'événement) ; Alt+←/→ empêché en vue FPS ; touche non
   liée -> rien ; touche liée -> `preventDefault()`, puis `EXIT` (Échap, sans répétition) -> `requestExit()` (étape 11),
   `PAUSE` (`KeyP`, sans répétition) -> `pauseRound('manual')`, sinon ajout de l'action
   dans un `Set` (valeurs d'`ACTION`). En pause : seules les touches de
   `PAUSED_KEY_HANDLERS` sont traitées (`P` reprend, Échap demande à quitter) ; les autres sont
   ignorées sans `preventDefault()` ni ajout au `Set`. `keyup` : retrait de
   l'action quels que soient les modificateurs, sans `preventDefault()`.
8 bis. Pointeurs (tactile, souris) : écouteurs délégués sur `#touch-pad-move` et
   `#touch-pad-actions` (affichés en FPS, visibles par CSS sur écran compact :
   `(pointer: coarse), (max-width: 600px)`). Pavé gauche : ▲ ▼ ↺ ↻ ; pavé droit : « Tirer »
   (Chasse), « Pas de côté », « Toujours courir », « Carte », « Pause » (plus de « Courir »
   maintenu ni de ◀ ▶ séparés). Les boutons « Toujours courir » (`data-action="toggleRun"`)
   et « Pas de côté » (`toggleStrafe`, état `touchStrafe` de `main.js`, remis à faux à
   chaque `enterFps`) sont des bascules, non maintenues. Bascule « Pas de côté » active :
   `applyTouchStrafe` change à la lecture `turnLeft`/`turnRight` tactiles en
   `strafeLeft`/`strafeRight` (jamais le clavier), et `refreshStrafeButtons()` passe les
   libellés de `#touch-turn-left`/`#touch-turn-right` sur `touch.strafe*` (◀ ▶) et pose la
   classe `is-strafe` sur le pavé gauche. `pointerdown` sur un `[data-action]` :
   ignoré hors FPS ou partie finie ; `touchActionFor`, `preventDefault()`,
   `setPointerCapture` (dans un `try/catch`) ; `pause` -> `pauseRound('manual')` ou
   `resumeRound()` (bascule, sans état ; en pause, tout autre bouton est ignoré) ;
   `toggleMap` -> `toggleMap()` sans état,
   sinon `touchState = pressTouch(...)` et classe `is-pressed`. `pointerup`,
   `pointercancel`, `lostpointercapture` : `releaseTouch`. L'intention de chaque image est
   `computeIntent([...pressedActions, ...applyTouchStrafe(touchActions(touchState), touchStrafe)])`
   (`currentIntent()`). `clearHeldActions()`
   (clavier + tactile) remplace le vidage seul de l'ensemble (`startRound`, `endRound`,
   entrée/sortie FPS, `blur`, `visibilitychange`). `body.fps-active` active la mise en
   page compacte.
8 ter. Souris (Pointer Lock) : `click` sur le canvas en FPS, partie en cours, hors pause,
   non verrouillé, `pointerType` ni `touch` ni `pen` -> `canvas.requestPointerLock()`
   (garde `typeof`, `try/catch`, promesse rejetée absorbée ; refus silencieux), jamais
   automatique. `mousemove` sur `document`, verrouillé, FPS, partie en cours, hors pause :
   `pendingMouseTurn = accumulateTurn(pendingMouseTurn, mouseTurnDelta(event.movementX))`
   (`movementX` non fini -> 0, borné à `MOUSE_LOOK.maxEventDelta` px, cumul borné à
   `maxFrameTurn`) ; `movementY` ignoré. `update(dt)` passe `pendingMouseTurn` à
   `stepRound`, qui applique `applyMouseTurn` avant `stepPlayer`, puis vide le cumul ; `clearHeldActions()` le vide
   aussi. `pointerlockchange` : verrou perdu en FPS, partie en cours, hors pause et popin fermée ->
   `pauseRound('manual')` (Échap consommé par le navigateur). `pointerlockerror` : sans
   effet. Échap livré alors que le verrou est actif : `preventDefault()`, verrou libéré, on
   reste en FPS. `releasePointerLock()` (garde `typeof`, `try/catch`) est appelée après le
   changement d'état (vue, statut, pause), si bien que le `pointerlockchange` qui suit ne
   fait rien. La reprise après pause ne reprend pas le verrou : un clic le reprend.
9. Chaque image (`createGameLoop`, horodatage rAF) : `update(dt)` -> partie finie : rien ;
   sinon `stepRenderQuality`, puis `step = stepRound(round, intent, dt, pendingMouseTurn)`.
   `stepRound` fait, dans l'ordre : `time += dt`, `applyMouseTurn`, `stepPlayer` (`dt`
   borné à `MOVEMENT.maxDt`, collisions par axes séparés avec glissement), `advanceStats`,
   `checkVictory` ; ensuite, seulement si la partie continue, `stepMonster(monster,
   player, dt, grid, running ? settings.monsterRunning : settings.monster)` (pas borné à `MONSTER.maxDt`) puis `declareDefeat`
   si `isCatching(monster, player)` (le contact compte aussi pendant la grâce ; sortie et
   contact dans la même image -> victoire). `main.js` appelle ensuite
   `revealVisibleTiles(explored, currentGrid, round.player)` ; puis, si
   `step.monsterStepped` : annonce de traque (`HUNT`),
   `monsterAudio.play(selectBongGain(step.events))` si le gain est `> 0`, puis
   `monsterAudio.playAlert(selectAlertGain(step.events))` si le gain est `> 0`, puis
   `monsterAudio.playCry(selectCryGain(step.events))` si le gain est `> 0`, puis
   `captionState = stepCaptions(captionState, step.events, player, dt)` puis
   `renderSoundCaptions()` (légendes, indépendantes du lecteur : affichées même son
   coupé) ; enfin `endRound()` si `step.ended`. Ensuite `render()` ->
   `drawFpsView(canvas, currentGrid, round.player, { exit,
   sprites: [monsterFrameSprite(monsterSprite(monster), frame)], spriteImages,
   danger: roundDanger(round), fogDistance: round.settings.fogDistance, columnWidth })` puis
   `drawAutomap(..., { exit })`. `roundDanger(round)` vaut 0 pendant la grâce du monstre et
   en fin de partie, sinon `dangerLevel(monster.pathDistance)` ; la vignette rouge des
   bords (`palette.dangerVignette`, alpha = niveau × 0,6) est dessinée par `drawFpsView`
   par-dessus les sprites. Hors FPS, la
   boucle est arrêtée : le monstre est figé ; la carte plein écran ne met pas en pause.
   En pause, la boucle est aussi arrêtée : rien n'avance (joueur, monstre, mâchoire), et
   la première image après `gameLoop.start()` a `dt = 0`.
10. Fin de manche (`endRound()`, victoire ou défaite, lue dans `round.state.status`) :
    `gameLoop.stop()`, défaite : `monsterAudio.playSlurp()` (coupe bongs et cri, sluuurp par-dessus l'écran de
    fin) ; victoire : `monsterAudio.playVictory()` (fanfare) ; son refusé (muet, pas
    d'audio) : `monsterAudio.suspend()`. Puis actions vidées, `mapMode` repassé en mini,
    annonce et légendes vidées, verrou du pointeur libéré. Défaite : dernière image
    dessinée puis `showEndScreen()`. Victoire : animation (`victoryLoop`, seconde instance
    de `createGameLoop`, jamais en même temps que `gameLoop`) : `victoryState = { time,
    particles, reducedMotion }`, `#victory-hint` (`victory.skipHint`) affiché, légende
    `captions.victory` dans `#sound-captions` (même son coupé) ; chaque image dessine
    `drawFpsFrame()` puis `drawVictoryOverlay(canvas, victoryFrame(...))`. Fin (`done`, 2,4
    s) ou saut : `finishVictory()` arrête la boucle, laisse l'image finale (glow 1), vide la
    légende et appelle `showEndScreen()`. Saut : toute touche liée sans répétition (Échap
    compris, on reste en FPS ; `preventDefault()` sur toute touche liée), clic sur le
    canvas, `pointerdown` sur un bouton tactile, `blur`, page cachée.
    `prefers-reduced-motion: reduce` (`window.matchMedia`, absent -> faux) : une image
    statique puis `showEndScreen()` immédiat, la fanfare joue quand même. `startRound()` et
    `exitFps()` arrêtent l'animation par sécurité. `render()` (redimensionnement) redessine
    l'image finale dorée sous l'écran de fin d'une victoire. `showEndScreen()` (point
    d'accroche unique de l'écran de fin) : titre et message `end.won*` ou `end.lost*` et
    bilan en `textContent`, écran de fin (`#end-screen`, `role="alertdialog"`) affiché
    par-dessus le canvas, focus sur « Rejouer ». Partie finie : seul Échap est
    traité, les autres touches liées sont ignorées sans `preventDefault()` (Tab, Entrée,
    Espace restent utilisables sur les boutons). « Rejouer » : `startRound()`,
    `monsterAudio.resume()` puis `gameLoop.start()` (même labyrinthe, même sortie). « Nouveau labyrinthe » de l'écran
    de fin : génération avec une graine aléatoire et la taille courante des champs ; si
    succès, on reste en FPS (`startRound()`, `monsterAudio.resume()`, `gameLoop.start()`), sinon l'erreur
    s'affiche et l'écran de fin reste. Le verrou du pointeur est libéré dès la fin de
    manche (boutons de l'écran de fin cliquables).
10 bis. Replay de la manche terminée (gagnée ou perdue) : `startRound()` crée l'enregistrement et y met un
    échantillon forcé à 0 ; chaque `update(dt)`, après `stepRound`, appelle
    `recordReplaySample(recording, round.stats.elapsed, round.player, round.monster)` ;
    `endRound()` ajoute un échantillon forcé (position finale) puis
    `lastReplay = finishReplay(recording)` (`null` sans enregistrement). Génération, sortie de
    la vue FPS (`exitFps()`) et `startRound()` oublient le replay. `showEndScreen()` affiche
    `#end-replay-button` (`end.replayGame`) si `lastReplay` non nul.
    Clic : `#replay-title` réécrit (`replay.title` si gagnée, `replay.titleLost` si perdue),
    `showScreen(SCREEN.REPLAY)` (`viewMode` reste `fps`), écran de fin, aides FPS,
    objectif, pavés tactiles, légendes et bouton de sortie FPS masqués, `#replay-controls`
    affiché sous le canvas, `aria-label` `replay.canvasLabel`, lecture automatique à ×1.
    `replayLoop` (troisième instance de `createGameLoop`) : `stepReplayPlayback` puis
    `drawMaze(canvas, maze, { exit, replay: { player, monster, trail } })`, positions
    converties par `tileToCellPoint` (trace dans un tampon réutilisé) ; arrêt quand la
    lecture s'arrête (dernière image conservée). Contrôles : Lecture / Pause
    (`aria-pressed`), vitesse ×1 -> ×2 -> ×4, « Recommencer », temps `formatDuration` et
    `<progress>`. Échap (seule touche traitée) ou « Quitter le replay » : boucle arrêtée,
    retour à `PLAY`, image finale redessinée sous l'écran de fin, focus sur « Revoir la
    partie ». `blur` et page cachée mettent la lecture en pause (pas d'écran de pause) ;
    `resize` redessine l'image courante. Aucun son pendant le replay.
11. Sortie (bouton ou Échap) : `requestExit()`. Manche finie (écran de fin, animation de
    victoire) ou popin absente de la page : `exitFps()` direct. Manche en cours ou en pause :
    popin de confirmation (étape 11 bis). `exitFps()` : popin fermée, boucles arrêtées, manche
    et replay oubliés (`round = null`, `clearReplay()`), `monsterAudio.suspend()`, actions
    vidées, écran de fin et objectif masqués, vue de dessus restaurée (`drawTopView()`,
    `aria-label` d'origine), focus sur « Jouer ». L'état de pause est remis à zéro et l'écran
    de pause masqué. Ni score ni écran de fin pour une manche abandonnée. Le verrou du
    pointeur est libéré après le retour à la vue de dessus.
11 bis. Popin « Quitter la partie ? » (`#quit-screen`, `role="alertdialog"`, hors de
    `#game-screen`), état `quitPromptOpen` de `main.js` (ni un écran `SCREEN`, ni une pause).
    `openQuitPrompt()` : état posé d'abord, puis verrou du pointeur libéré, `gameLoop.stop()`,
    `monsterAudio.suspend()`, actions vidées, image FPS redessinée, `gameScreen.inert`, focus
    sur « Continuer la partie ». `pauseState`, carte, légendes et compteur ne changent pas.
    `cancelQuit()` (bouton ou Échap) : `inert` retiré avant le focus ; la manche en cours repart
    (premier `dt` nul), la manche en pause reste en pause. `confirmQuit()` : `exitFps()`.
    Clavier (`onQuitPromptKeyDown`) : Tab et Maj+Tab alternent les deux boutons, Entrée et
    Espace sont natives, leurs répétitions et celle d'Échap sont ignorées, aucune touche de jeu
    n'agit. Un clic sur le voile ne fait rien. Entrée maintenue est aussi empêchée sur les
    écrans SETUP et PLAY : le focus vient de changer de bouton.
12. `blur` de la fenêtre ou `visibilitychange` (page cachée) : actions vidées (pas de
    touche « collée »), animation de victoire sautée (`finishVictory()`, sans pause), puis
    `pauseRound('blur')` ou `pauseRound('hidden')` (sans effet
    hors FPS ou partie finie : le sluuurp et la fanfare ne sont jamais coupés par `blur`). Page cachée :
    `monsterAudio.suspend()` aussi hors FPS. Popin « Quitter » ouverte : elle reste, sans mise en
    pause, et le son ne reprend pas au retour. Page de nouveau visible en FPS, partie en
    cours, hors pause et popin fermée : `monsterAudio.resume()` (contexte déjà débloqué par le geste
    initial). En pause, rien ne repart : la reprise est toujours explicite. Toute entrée
    en pause (touche, bouton, `blur`, page cachée, perte du verrou) libère le verrou du
    pointeur.
13. Pause (`pauseRound(reason)`, FPS, popin « Quitter » fermée et `canPause` vrai) : `pauseGame`, `gameLoop.stop()`,
    `monsterAudio.suspend()`, actions vidées, dernière image dessinée (`mapMode`
    conservé), message `pause.message` (manuel) ou `pause.messageAuto` (`blur`, page
    cachée) en `textContent`, `#pause-screen` affiché, focus sur « Reprendre ». Reprise
    (`resumeRound()` : `P`, « Reprendre », bouton tactile « Pause ») : `resumeGame`, écran
    masqué, actions vidées, `monsterAudio.resume()`, `gameLoop.start()`, focus sur le
    bouton de sortie. Redimensionnement en pause : `render()` redessine la dernière image
    (boucle arrêtée). La carte (`Tab`, bouton « Carte ») est ignorée en pause.
14. Sous-titres des sons (`main.js`, `captionState` gelé, `createCaptionState()`) : `stepCaptions`
    à chaque pas de monstre (étape 9), rendu par `renderSoundCaptions()` dans `#sound-captions`
    (`aria-hidden="true"`, un `<p>` par légende, libellé en `textContent` depuis `fr.js` via
    `captions.*`, zone masquée sans légende ou hors FPS). `clearCaptions()` vide l'état et la
    zone au démarrage de manche (`startRound`), en fin de manche (`endRound`), en pause
    (`pauseRound`) et à la sortie FPS (`exitFps`). Les légendes ne dépendent pas de `monsterAudio`.
    Seule exception : la légende `captions.victory`, posée directement pendant l'animation
    de victoire et vidée à l'affichage de l'écran de fin.

15. Scores : `main.js` charge le `ScoreBook` au démarrage (`scoreStore.load()`) et le garde en
    mémoire. `refreshScoreBook()` (`mergeScoreBooks(cookie, mémoire)`) y ajoute les scores d'un
    autre onglet, avant chaque écriture et à l'ouverture de l'écran SCORES. À la victoire, `endRound()` appelle `recordScore()` : `computeScore` en Fuite,
    `computeShooterScore` en Chasse (niveau figé par `startRound()`, nombre de monstres
    `round.killsRequired`), `insertScore` dans le classement de la version, puis `save` ; `showEndScreen()` affiche `#end-score`
    (décompte par une boucle dédiée `scoreLoop`, total direct avec
    `prefers-reduced-motion` ou au retour du replay, valeur finale annoncée par
    `#round-status`). Défaite : bloc masqué. Écran SCORES (bouton du titre ; retour par
    bouton ou Échap) : trois tableaux (cauchemar, normal, facile) de la version courante
    (`#scores-variant`), remplis par `createElement` et `textContent` ; quatrième colonne
    « Monstres » en Chasse seulement, comme dans `#end-top`.
16. Version Chasse (`currentVariant === 'shooter'`, plan `docs/design/version-tir.md`) :
    `startRound()` crée `createShooterRound({ ..., monsterCount })` (champ `#maze-monsters`,
    liste blanche `isMonsterCount`, 1 par défaut) au lieu de `createRound`, et un
    enregistrement de replay à `monsterSlots = N`. Chaque image, `updateShooterFrame(dt)`
    appelle `stepShooterRound(round, intent, dt, turn, fire)` avec `fire = fireQueued ||
    tir maintenu` (Ctrl ou F dans `pressedActions`, clic gauche souris capturée `fireHeld`,
    bouton tactile « Tirer » maintenu) ; `fireQueued` (appui bref : keydown sans répétition,
    `mousedown`, `pointerdown`) est consommé par l'image. Effets : échantillon de replay
    (`slots.map(s => s.monster)`, `null` = emplacement vide), `recordReplayExplosion` par
    `EXPLOSION`, annonce `shooter.killAnnouncement`, compteur `#kill-counter` (textContent),
    sortie verrouillée tant que `isExitLocked(round)` : `stepShooterRound` ne teste pas la
    victoire, porte et automap dessinées avec `LOCKED_EXIT_PALETTE`, compteur « n / quota » ;
    `UNLOCK` (une fois, au tir qui atteint `killsRequired` = nombre de monstres) change
    l'annonce, le compteur et `#fps-goal` (`renderFpsGoal`), sans son propre,
    barre rouge de temporisation du tir `#fire-cooldown` (`renderFireCooldown`, `scaleX` =
    `fireCooldownFraction(round)`, masquée à 0 ; rendue à chaque image et aux changements d'écran),
    sons (bong, alerte, cri : `selectLoudestEvent` pour le panoramique ; `playShot` au centre ;
    `playExplosion(explosionGain(d), pan)` ; `playRespawn`), légendes de tous les événements.
    Rendu : monstres vivants, boules (`elevation` 0,39, `emissive`) et explosions
    (`explosionFrameSprite`), danger `shooterRoundDanger`. Fin : score comme en
    Fuite (point 15), avec la ligne `#end-score-monsters` ; ligne `#end-stat-kills` ; défaite :
    ni score ni écriture, message `end.lostMessageShooter`. Replay : `monsters` (liste) et `explosions` passés à `drawMaze`.
    Ctrl et F : en Fuite, `FIRE` et `FIRE_KEY` sont filtrés (`boundKeyDownAction` renvoie
    null : touches non liées). F a sa propre action : `reconcileModifiers` retire `FIRE` dès
    qu'un événement arrive sans Ctrl, ce qui couperait un tir maintenu avec F. Espace n'est plus liée mais, partie en cours et hors pause (les deux versions),
    `preventDefault()` sur `keydown` **et** `keyup` d'Espace (`isSpaceBlocked`, exception
    documentée à « keyup sans preventDefault » : sinon Espace active `#fps-exit-button`) ;
    de même le `keyup` d'Alt (sinon le focus part dans la barre de menus). Partie finie,
    l'auto-répétition d'Espace est absorbée (n'active pas le bouton de l'écran de fin).
    Contrats de graine : Fuite inchangée (`createMonster` sans `avoid`, foulée de replay 5,
    lien sans `v` ni `m`) ; Chasse : monstre `i` = `createMonster(grid, monsterSeedFor(seed,
    i), { exit, avoid: tuiles des monstres 0..i-1 })` (monstre 0 = celui de la Fuite),
    réapparitions tirées de `RESPAWN_SEED_SALT` dans l'ordre (index, `rngState`,
    `respawnRngState`), ordre des emplacements ; lien : `v=shooter&m=<n>`, identifiants
    `escape` et `shooter` figés (les renommer casse les liens partagés).

Aucune donnée n'est envoyée à un tiers (le cookie des scores accompagne seulement les
requêtes vers le répertoire de l'application, qui l'ignore) ; le seul réseau est le chargement des fichiers
statiques depuis leur origine (local ou GitHub Pages). Le son est synthétisé en Web Audio (API locale), sans
fichier son ni requête.
