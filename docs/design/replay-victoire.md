# Replay de la partie gagnée (T4)

## 1. Résumé

Après une victoire, l'écran de fin propose « Revoir la partie » : la manche est rejouée
en **vue de dessus** (labyrinthe entier, sortie), avec la position et l'orientation du
joueur, la position du monstre et la trace du chemin parcouru, avec lecture / pause,
vitesse ×1 / ×2 / ×4 et retour au bilan.

**Dans le périmètre** : enregistrement des positions pendant la manche (mémoire bornée),
lecture interpolée, dessin en vue de dessus, écran `REPLAY` (contrat T5).
**Hors périmètre** : replay après défaite, défilement manuel (barre de recherche),
export ou partage du replay, stockage (le replay disparaît à la manche suivante).

## 2. Impact architecture

| Fichier | Changement |
|---|---|
| `src/game/replay.js` (nouveau) | Pur, n'importe rien. Enregistrement (structure mutable possédée par `main.js`, comme le masque d'exploration), instantané gelé, lecture. |
| `src/render/canvas-renderer.js` | Option `replay` de `drawMaze` (marqueurs + trace). |
| `src/render/palette.js` | `replayPlayer`, `replayMonster`, `replayTrail`. |
| `src/index.html` | `#end-replay-button` dans `.end-buttons` ; `#replay-controls` (masqué) dans `#game-screen`. |
| `src/main.js` | Enregistrement à chaque image, écran `REPLAY`, boucle de lecture (`createGameLoop`). |
| `src/i18n/fr.js`, `src/styles.css` | Textes, barre de contrôle. |
| `docs/agents/architecture.md`, `testing.md` | Module, flux, structure mutable. |

## 3. Modèle de données (`src/game/replay.js`)

```js
export const REPLAY = Object.freeze({
  sampleInterval: 0.1,  // s de jeu entre deux échantillons
  maxSamples: 18000,    // 30 min à 0,1 s ; au-delà, compaction
  speeds: Object.freeze([1, 2, 4]),
  stride: 5,            // px, py, angle, mx, my (Float32Array)
});

/** Enregistrement vide, mutable : { interval, count, data: Float32Array(maxSamples*stride) } */
export function createReplayRecording(options?) {}
/**
 * Ajoute un échantillon si elapsed >= count * interval (ou si force). Modifie recording.
 * Plein : compaction (garde un échantillon sur deux, interval *= 2), puis ajout.
 * Ne lève pas pour des positions non finies : échantillon ignoré.
 * @param {object} recording  @param {number} elapsed s (round.stats.elapsed)
 * @param {{x,y,angle}} player  @param {{x,y}} monster  @param {{force?: boolean}} [opts]
 * @throws {TypeError} recording mal formé
 */
export function recordReplaySample(recording, elapsed, player, monster, opts) {}
/** Instantané gelé et copié : { interval, count, samples: Float32Array, duration }. */
export function finishReplay(recording) {}
/**
 * État interpolé à t (borné à [0, duration]) : { player: {x, y, angle}, monster: {x, y},
 * index } gelé, positions en tuiles ; angle par le plus court arc.
 */
export function replaySampleAt(replay, t) {}
/** Points du joueur de 0 à t (Float32Array x, y alternés, au plus count + 1 points). */
export function replayTrail(replay, t) {}
/** Lecture : { time, speedIndex, playing } gelé. */
export function createReplayPlayback() {}
/** Avance time de dt * speed si playing ; à duration : playing = false. dt borné 0..0,1. */
export function stepReplayPlayback(playback, dt, duration) {}
export function togglePlayback(playback) {}   // à la fin : repart de 0
export function cycleSpeed(playback) {}        // 1 -> 2 -> 4 -> 1
/** Tuiles -> unités de cellule de drawMaze : ((x - 0.5) / 2, (y - 0.5) / 2). */
export function tileToCellPoint(point) {}
```
Mémoire bornée : `18000 × 5 × 4` octets ≈ 360 Ko, alloués une fois par manche.

## 4. Interface utilisateur

### 4.1 Enregistrement (`main.js`)
- `startRound()` : `recording = createReplayRecording()` puis échantillon forcé à 0.
- `update(dt)`, après `stepRound` : `recordReplaySample(recording, round.stats.elapsed,
  round.player, round.monster)`.
- `endRound()` : échantillon forcé (position finale dans la sortie) ; victoire :
  `lastReplay = finishReplay(recording)` ; défaite : `lastReplay = null`.
- Nouvelle génération ou `startRound()` : `lastReplay = null`.

### 4.2 Accès
`#end-replay-button` « Revoir la partie » : visible seulement si la manche est gagnée et
`lastReplay` non nul (affiché dans `showEndScreen()`, point d'accroche de T1). Clic ->
`showScreen(SCREEN.REPLAY)` (transition T5 `PLAY -> REPLAY`).

### 4.3 Écran REPLAY
- `#end-screen` masqué, aides FPS, pavés tactiles, sous-titres et bouton de sortie FPS
  masqués ; `#replay-controls` affiché sous le canvas ; `aria-label` du canvas
  `replay.canvasLabel`.
- Canvas : `drawMaze(canvas, currentMaze, { exit, replay: { player, monster, trail } })`
  avec les positions converties par `tileToCellPoint`.
  - Trace : polyligne `replayTrail`, 2 px, alpha 0,7.
  - Joueur : disque `replayPlayer` (clair) de 0,3 cellule + triangle d'orientation.
  - Monstre : disque `replayMonster` (rouge) de 0,35 cellule, dessiné après le joueur.
- Lecture automatique à l'entrée (×1). `replayLoop` (`createGameLoop`) : `update(dt)` ->
  `stepReplayPlayback` ; `render()` -> dessin. Arrêt de la boucle quand `playing` passe à
  faux (dernière image conservée).
- Contrôles : `#replay-play-button` (Lecture / Pause, `aria-pressed`),
  `#replay-speed-button` (« Vitesse ×1 » -> ×2 -> ×4), `#replay-restart-button`,
  `#replay-close-button` « Retour au bilan », `#replay-time` (`aria-live="off"`)
  « 0:12 / 1:03 » (`formatDuration`), `<progress id="replay-progress">`.
- Échap ou « Retour au bilan » : `replayLoop.stop()`, retour à `PLAY` avec l'écran de fin
  et la dernière image FPS (`drawFpsFrame`), focus sur `#end-replay-button`.
- `blur` / page cachée : lecture mise en pause (pas d'écran de pause).
- `resize` : redessin de l'image courante.
- Aucun son pendant le replay (le contexte est déjà suspendu après la fanfare T1).

## 5. Ressources (`fr.js`)
| Clé | Texte |
|---|---|
| `end.replayGame` | Revoir la partie |
| `replay.title` | Replay de ta victoire |
| `replay.play` | Lecture |
| `replay.pause` | Pause |
| `replay.speed` | Vitesse ×{value} |
| `replay.restart` | Recommencer |
| `replay.close` | Retour au bilan |
| `replay.time` | {current} / {total} |
| `replay.canvasLabel` | Replay de la partie vu de dessus : toi en clair, le monstre en rouge |
| `replay.legend` | Toi : point clair — Monstre : point rouge — Trait : ton chemin |

## 6. Plan de tests
Unitaires (`replay.test.js`) :
- `createReplayRecording` : vide, taille du tampon, options invalides -> erreurs.
- `recordReplaySample` : rythme (pas d'échantillon avant `interval`), `force`, valeurs
  non finies ignorées, compaction à `maxSamples` (count divisé par 2, interval doublé,
  premier et dernier échantillons conservés), mémoire constante.
- `finishReplay` : copie indépendante (modifier l'enregistrement ne change pas
  l'instantané), gel, `duration`.
- `replaySampleAt` : bornes (t < 0, t > durée), interpolation linéaire, angle autour de
  0 / 2π (plus court arc), replay à 1 échantillon.
- `replayTrail` : nombre de points, dernier point = position interpolée.
- Lecture : `stepReplayPlayback` (vitesses, fin -> `playing` faux, `dt` borné/négatif),
  `togglePlayback` (à la fin repart de 0), `cycleSpeed`, gel.
- `tileToCellPoint` : départ (1,5 ; 1,5) -> (0,5 ; 0,5) ; sortie au centre de sa cellule.
- Pureté (scan statique).
- `canvas-renderer` (faux contexte) : sans option `replay`, appels identiques à avant ;
  avec, un arc par marqueur et une polyligne.
Fonctionnels :
- Simulation par `stepRound` jusqu'à la victoire (`fps-exit`) + enregistrement : dernier
  échantillon dans la tuile de sortie, premier au départ ; positions du monstre égales à
  celles de la simulation aux mêmes instants.
- `main.js` sous faux DOM : bouton absent après défaite, présent après victoire ; entrée /
  sortie du replay, Échap -> écran de fin ; « Rejouer » efface le replay.
- Mettre à jour `fps-monster-appearance.test.js` (« aucun monstre dans `drawMaze` ») :
  le monstre n'apparaît dans `drawMaze` que via l'option `replay`.

## 6 bis. Critères visuels
Mise en route : graine fixe, labyrinthe 2 x 2 ou 4 x 4, victoire (voir T1), attendre
l'écran de fin, clic « Revoir la partie ».
- **V1** — entrée du replay : vue de dessus du labyrinthe entier, marqueur de sortie,
  point clair au départ (coin haut gauche), point rouge ailleurs, barre de contrôle.
- **V2** — après 2 s de lecture : trait du chemin visible derrière le point clair.
- **V3** — fin de lecture : point clair sur la sortie, temps « t / t ».
- **V4** — « Retour au bilan » : écran de fin par-dessus la dernière image FPS.

## 7. Points d'attention / risques
- Mémoire : tampon unique par manche, jamais d'allocation par image.
- Le replay montre le labyrinthe entier et la trajectoire du monstre : c'est une
  révélation après coup, sans effet sur la partie suivante (même graine -> même monstre au
  départ, mais l'errance dépend du joueur).
- `drawMaze` reçoit des positions en unités de cellule : ne pas importer `src/game/` dans
  `render/` (conversion faite par `main.js`).
- Dépend de T5 (`SCREEN.REPLAY`) et de T1 (`showEndScreen`).

## 8. Questions ouvertes
- Replay aussi après une défaite ? Choix par défaut : non (demande : « quand on a gagné »).
