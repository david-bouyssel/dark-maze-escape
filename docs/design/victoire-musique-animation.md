# Musique et animation de victoire (T1)

## 1. Résumé

À l'entrée dans la sortie, au lieu du silence immédiat et de l'écran de fin direct :
une courte **fanfare synthétisée** (Web Audio, sans fichier) et une **animation** sur la
vue FPS (lumière dorée qui envahit l'écran depuis la porte, étincelles qui montent),
puis l'écran de fin.

**Dans le périmètre**
- Module pur de partition (`victorySchedule`), lecture par le lecteur audio existant
  (un seul `AudioContext`), respect de la coupure du son (X).
- Module pur de l'animation (particules déterministes, état à l'instant t) et son dessin
  canvas par-dessus la dernière image FPS.
- Durée fixe 2,4 s ; passer l'animation par une touche ou un clic ; `prefers-reduced-motion`
  respecté.

**Hors périmètre** : défaite (sluuurp inchangé), musique d'ambiance, écran titre.

Dépend de T5 (écran `PLAY`) ; T6 (décompte du score) et T4 (bouton « Revoir la partie »)
démarrent **après** l'affichage de l'écran de fin, donc après cette animation (§4.3).

## 2. Impact architecture

| Fichier | Changement |
|---|---|
| `src/audio/victory-music.js` (nouveau) | Pur, n'importe rien de plus que `./monster-cries.js` si besoin du type de voix. `VICTORY_MUSIC`, `VICTORY_SYNTH`, `victorySchedule`. |
| `src/audio/monster-audio.js` | `playVictory()` : même mécanique que `playSlurp()` (factoriser une fonction privée `playFinale(voices)`). |
| `src/render/victory-animation.js` (nouveau) | Pur, n'importe que `../maze/random.js`. Particules et état d'une image. |
| `src/render/victory-renderer.js` (nouveau) | Seul nouveau fichier qui touche un contexte canvas pour la victoire : `drawVictoryOverlay`. N'importe que `./palette.js`. |
| `src/render/palette.js` | Clés `victoryGlow`, `victoryFlash`, `victorySpark`. |
| `src/main.js` | Boucle d'animation (`createGameLoop` dédiée), branche victoire de `endRound`, saut, extraction de `showEndScreen()`. |
| `src/index.html`, `src/styles.css`, `src/i18n/fr.js` | `#victory-hint` (dans `#maze-stage`, masqué), style ; clés §5. |
| `docs/agents/architecture.md`, `testing.md` | Nouveaux modules ; règle d'import de `monster-audio.js` étendue à `./victory-music.js` ; état `FINALE` partagé sluuurp / fanfare ; vérification manuelle. |

## 3. Modèle de données

### 3.1 Musique (`src/audio/victory-music.js`)
```js
export const VICTORY_MUSIC = Object.freeze({ gain: 0.32, duration: 2.6 });
/** Notes (Hz) et instants (s) : arpège do majeur montant puis accord tenu. */
export const VICTORY_SYNTH = Object.freeze({ ... });
/**
 * @param {number} startTime  ctx.currentTime, fini >= 0
 * @param {number} [gain=VICTORY_MUSIC.gain]  ]0, 1]
 * @returns {ReadonlyArray<SynthVoice>}  même forme que slurpSchedule (points
 *   set | linear | exponential), gelé en profondeur, triées par début
 * @throws {TypeError|RangeError}
 */
export function victorySchedule(startTime, gain) {}
```
Partition conseillée (le développeur peut l'ajuster, les tests portent sur les
invariants) : do5 523,25 / mi5 659,25 / sol5 783,99 à 0 / 0,15 / 0,30 s (0,18 s chacune,
`triangle`), do6 1046,5 à 0,45 s tenu 0,5 s, puis accord do5-mi5-sol5 de 0,95 à 2,6 s
(`sine`, déclin exponentiel). Attaque ≥ 10 ms (pas de clic). Somme des gains crête
≤ 0,6.

### 3.2 Lecteur (`monster-audio.js`)
`playVictory()` : refusé (renvoie `false`) hors état `RUNNING` ou si `muted` ; sinon
coupe toutes les voix, programme `victorySchedule(ctx.currentTime)`, passe en `FINALE` ;
à la fin naturelle de la dernière voix, contexte suspendu (`SUSPENDED`). `suspend()` et
`resume()` en `FINALE` coupent la fanfare (comme le sluuurp). Ne lève jamais.

### 3.3 Animation (`src/render/victory-animation.js`)
```js
export const VICTORY_ANIMATION = Object.freeze({
  duration: 2.4,      // s
  particleCount: 70,
  seed: 0x5EC0DE,     // particules identiques à chaque victoire
});
/** Particules gelées { x0 [0,1], speed, size, phase } tirées par createRng(seed). */
export function createVictoryParticles(count?, seed?) {}
/**
 * État d'une image, coordonnées normalisées [0, 1] (le renderer multiplie par la taille).
 * @param {ReadonlyArray} particles
 * @param {number} t  s depuis la victoire, borné à [0, duration]
 * @param {{ reducedMotion?: boolean }} [options]
 * @returns {{ glow: number, flash: number, particles: ReadonlyArray<{x, y, size, alpha}>,
 *             done: boolean }}  gelé
 *   glow : 0 -> 1 (ease-out) sur 0..1,6 s ; flash : pic 0,35 à 0,9 s puis 0 ;
 *   particules montantes, alpha 0 hors écran ; done = t >= duration.
 *   reducedMotion : glow = 1, flash = 0, aucune particule, done = true.
 * @throws {TypeError} particles non tableau, t non nombre
 */
export function victoryFrame(particles, t, options) {}
```

### 3.4 Dessin (`victory-renderer.js`)
`drawVictoryOverlay(canvas, frame, { palette? })` : par-dessus l'image FPS déjà dessinée,
dégradé radial doré centré (rayon ∝ `glow`), voile blanc `flash`, étincelles (carrés de
`size` px CSS, `victorySpark`). Restaure `globalAlpha` à 1. Ne lève pas si le contexte
est `null`.

## 4. Interface utilisateur

### 4.1 Déroulé de la victoire (`endRound`, statut `WON`)
1. `gameLoop.stop()`, actions vidées, `mapMode` mini, verrou du pointeur libéré.
2. `monsterAudio.playVictory()` ; s'il renvoie `false`, `monsterAudio.suspend()`.
3. `victoryState = { time: 0, particles }` ; `victoryLoop.start()` (instance de
   `createGameLoop`, même injection rAF). `update(dt)` : `time += dt` ; `render()` :
   `drawFpsFrame()` puis `drawVictoryOverlay(canvas, victoryFrame(...))`.
4. Fin (`done`) ou saut : `victoryLoop.stop()`, dernière image (glow 1) laissée, puis
   **`showEndScreen()`** (code actuel de l'écran de fin extrait en fonction : titres,
   bilan, focus « Rejouer »). T4 et T6 s'accrochent à `showEndScreen()`.
5. `prefers-reduced-motion: reduce` (`matchMedia`, lu par `main.js`, absent -> faux) :
   une seule image statique puis `showEndScreen()` immédiat. La musique joue quand même.

Défaite : inchangée (`showEndScreen()` appelé directement).

### 4.2 Saut et interruptions pendant l'animation
- Toute touche liée (Échap compris, sans quitter le FPS), clic sur le canvas, ou
  `pointerdown` sur un bouton tactile : saut (étape 4). `preventDefault()` seulement sur
  les touches liées.
- `blur` / page cachée : saut immédiat (pas de pause : la partie est finie) ; la page
  cachée suspend la fanfare comme aujourd'hui.
- « Rejouer », « Nouveau labyrinthe », sortie FPS : impossibles pendant l'animation
  (écran de fin masqué) ; `startRound()` et `exitFps()` arrêtent `victoryLoop` par
  sécurité.
- `resize` pendant l'animation : la boucle redessine à l'image suivante.

### 4.3 Contrat avec les autres items
- `showEndScreen()` est le point d'accroche unique : T6 y lance le décompte du score, T4
  y affiche « Revoir la partie ».
- Écran T5 : tout se passe dans `SCREEN.PLAY` ; aucune nouvelle transition.

## 5. Ressources (`fr.js`)
| Clé | Texte |
|---|---|
| `victory.skipHint` | Appuie sur une touche pour passer |
| `captions.victory` | [fanfare de victoire] |

`victory.skipHint` : petit texte (`#victory-hint`, `aria-hidden="true"`) en bas de la
vue pendant l'animation. `captions.victory` : légende affichée dans `#sound-captions`
pendant la fanfare (cohérent avec les sous-titres), même son coupé.

## 6. Plan de tests
Unitaires :
- `victory-music.test.js` : constantes gelées ; `victorySchedule` : voix triées, toutes
  les fréquences ≥ 400 Hz (fanfare claire, distincte des bongs graves), première note
  plus grave que la dernière note de l'arpège (montée), fin ≤ `duration`, attaques
  ≥ 10 ms, gains finis dans ]0, 1], somme crête ≤ 0,6, gel profond, erreurs
  (`startTime` négatif/NaN, `gain` hors bornes) ; pureté (scan : ni Web Audio, ni DOM).
- `monster-audio.test.js` (faux contexte) : `playVictory` refusé hors `RUNNING` et en
  muet ; voix coupées avant ; paramètres conformes à `victorySchedule` ; état `FINALE`
  puis `SUSPENDED` à la fin naturelle ; `suspend`/`resume` en `FINALE` coupent ; panne de
  `createOscillator` -> `false` sans exception ; `playSlurp` inchangé (non-régression).
- `victory-animation.test.js` : particules déterministes (même seed -> mêmes valeurs),
  nombre exact, valeurs dans les bornes ; `victoryFrame` : `glow` croissant et borné,
  `flash` nul à 0 et à la fin, `done` à `duration`, `t` borné (négatif -> 0, au-delà ->
  durée), `reducedMotion`, gel, erreurs ; aucun import hors `../maze/random.js`.
- `victory-renderer` (faux contexte) : `globalAlpha` remis à 1, pas d'exception avec un
  contexte `null`.
Fonctionnels :
- `main.js` sous faux DOM (rAF manuel) : victoire -> `#end-screen` masqué tant que
  l'animation dure, visible après 2,4 s simulées ; touche pendant l'animation -> écran de
  fin immédiat, on reste en FPS ; `blur` -> écran de fin, pas d'écran de pause ;
  `matchMedia` reduced -> écran de fin sans attendre ; défaite -> écran de fin immédiat
  et sluuurp (non-régression `fps-monster-cries`) ; « Rejouer » après victoire repart
  proprement (aucune boucle d'animation active).
- Mettre à jour `fps-monster-cries.test.js` (« victoire -> `suspend` sans sluuurp » devient
  « victoire -> `playVictory`, `suspend` seulement en cas d'échec »).

## 6 bis. Critères visuels
Mise en route : graine fixe, labyrinthe 2 x 2 (sortie à quelques pas), puis avancer
jusqu'à la porte (chemin calculable par `import('./game/pathfinding.js')` dans la page).
- **V1** — ~0,8 s après l'entrée dans la sortie : la vue FPS est recouverte d'un halo
  doré centré et d'étincelles claires ; l'image n'est ni noire ni vide.
- **V2** — ~1,6 s : halo plus large qu'en V1, étincelles plus hautes.
- **V3** — après 2,5 s : écran de fin « Tu t'en es sorti ! » par-dessus une image dorée
  figée, boutons visibles.
- **V4** — nouvelle victoire, touche `KeyW` à 0,3 s : écran de fin affiché sans attendre.

## 7. Points d'attention / risques
- Le lecteur s'appelle `monster-audio` mais porte désormais une musique non liée au
  monstre ; ne pas créer de second `AudioContext` (règle d'architecture). Renommage hors
  périmètre.
- Un test existant attend `suspend()` à la victoire : comportement volontairement modifié.
- Flash blanc : pic limité à 0,35 d'opacité, un seul pic (pas de clignotement, risque
  photosensible).
- Pendant l'animation `round` est fini : `update` de `gameLoop` ne doit jamais tourner en
  même temps que `victoryLoop`.
- `matchMedia` : seul `main.js` le lit (DOM global).

## 8. Questions ouvertes
Aucune bloquante. Choix par défaut : fanfare lumineuse majeure de 2,6 s.
