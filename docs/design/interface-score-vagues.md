# Vagues de la todolist « interface et score » (max-devs = 3)

Plans dans `docs/design/`, jamais dans un périmètre de développement. Le fichier checklist
de la liste n'appartient à aucun périmètre (seul `lead-tech` le modifie au commit).

## Récapitulatif

| Vague | Item (note) | Voie | Devs | Dépend de |
|---|---|---|---|---|
| 1 | T2 toujours courir (M) | courte | 1 | aucune |
| 2 | T3 la course attire le monstre (M) | complète | 1 | T2 (contrat `intent.run`) |
| 3 | T5 refonte interface (L) | complète | 2 lots | aucune |
| 4 | T1 victoire : musique et animation (L) | complète | 2 lots | T5 |
| 5 | T4 replay (L) | complète | 2 lots | T5, T1 |
| 6 | T6 score et top 5 (L) | complète | 2 lots | T5, T1 |
| 7 | T7 écran des règles (M) | courte | 1 | T5, T2, T3, T6 |

Une seule propriété d'item par vague, pour deux raisons :
- `src/main.js`, `src/index.html`, `src/i18n/fr.js`, `src/styles.css` et les faux DOM sont
  partagés par T1, T2, T4, T5, T6, T7 ;
- T3 ne partage aucun code avec T2 ni T5, mais doit modifier
  `tests/functional/security-difficulty.test.js` (liste exacte des clés de
  `settings.monster`, toutes > 0) et `tests/unit/security-monster-robustness.test.js`,
  qui sont aussi des faux DOM de T2 et T5.

T5 passe avant T1 (dépendance, contre l'ordre de la liste).

## Ensemble « faux DOM » (FD)

Fichiers qui chargent `src/main.js` ou listent `ELEMENT_IDS` ; cités par `FD` plus bas.
- `tests/functional/` : `form-bornes`, `fps-difficulty`, `fps-monster-appearance`,
  `fps-mouse-look`, `fps-pause`, `fps-round-announce`, `fps-sound-captions`,
  `fps-sound-toggle`, `security-difficulty`, `security-fps-keyboard`,
  `security-mouse-look`, `security-pause`, `security-share-link`, `security-touch-wiring`,
  `share-link` (`.test.js`).
- `tests/unit/` : `security-bong`, `security-monster-robustness` (`.test.js`).

Dans chaque item, `docs/visual-qa/<item>/` appartient aussi à son périmètre.

## Vague 1 : T2 « toujours courir » (M)

Plan : `always-run.md`. Visuel : oui.
- Code : `src/game/input.js`, `src/main.js`, `src/index.html`, `src/i18n/fr.js`,
  `src/styles.css` (si nécessaire), `docs/agents/architecture.md`, `docs/agents/testing.md`.
- Tests : `tests/unit/input.test.js`, `tests/unit/i18n.test.js`, FD,
  `tests/functional/fps-always-run.test.js` (nouveau).
- Attention : `security-fps-keyboard.test.js` utilise `KeyR` comme touche non liée.

## Vague 2 : T3 « la course attire le monstre » (M)

Plan : `course-attire-monstre.md`. Visuel : non.
- Code : `src/game/monster.js`, `src/game/difficulty.js`, `src/game/round.js`,
  `docs/agents/architecture.md`.
- Tests : `tests/unit/monster.test.js`, `tests/unit/difficulty.test.js`,
  `tests/unit/round.test.js`, `tests/unit/security-monster-robustness.test.js`,
  `tests/functional/fps-monster.test.js`,
  `tests/functional/security-difficulty.test.js`.

## Vague 3 : T5 « refonte de l'interface » (L)

Plan : `refonte-interface.md`. Visuel : oui.
- Lot A (M) : `src/game/screens.js` (nouveau), `src/render/title-renderer.js` (nouveau),
  `src/render/palette.js`.
- Lot B (L) : `src/main.js`, `src/index.html`, `src/styles.css`, `src/i18n/fr.js`,
  `AGENTS.md`, `README.md`, `docs/agents/architecture.md`, `docs/agents/testing.md`.
- Contrat : §3 du plan (`SCREEN`, `SCREEN_TRANSITIONS`, `isScreen`, `canNavigate`,
  `navigate`, `drawTitleArt(canvas, { maze, monsterImage, palette? })`, `TITLE_ART`).
- Tests : `tests/unit/screens.test.js`, `tests/unit/title-renderer.test.js` (nouveaux),
  `tests/unit/i18n.test.js`, `tests/unit/theme-sombre.test.js`,
  `tests/functional/static-server.test.js`,
  `tests/functional/screens-navigation.test.js` (nouveau), FD.

## Vague 4 : T1 « victoire : musique et animation » (L)

Plan : `victoire-musique-animation.md`. Visuel : oui.
- Lot A (M) : `src/audio/victory-music.js` (nouveau), `src/audio/monster-audio.js`,
  `src/render/victory-animation.js` (nouveau), `src/render/victory-renderer.js`
  (nouveau), `src/render/palette.js`.
- Lot B (L) : `src/main.js`, `src/index.html`, `src/styles.css`, `src/i18n/fr.js`,
  `docs/agents/architecture.md`, `docs/agents/testing.md`.
- Contrat : §3 du plan (`victorySchedule`, `monsterAudio.playVictory(): boolean`,
  `VICTORY_ANIMATION`, `createVictoryParticles`, `victoryFrame`,
  `drawVictoryOverlay(canvas, frame, { palette? })`). `showEndScreen()` (lot B) est le
  point d'accroche de T4 et T6.
- Tests : `tests/unit/victory-music.test.js`, `tests/unit/victory-animation.test.js`,
  `tests/unit/victory-renderer.test.js`, `tests/functional/fps-victory.test.js`
  (nouveaux), `tests/unit/monster-audio.test.js`, `tests/unit/i18n.test.js`,
  `tests/functional/fps-monster-cries.test.js`, `tests/functional/fps-exit.test.js`, FD.

## Vague 5 : T4 « replay » (L)

Plan : `replay-victoire.md`. Visuel : oui.
- Lot A (M) : `src/game/replay.js` (nouveau), `src/render/canvas-renderer.js`,
  `src/render/palette.js`.
- Lot B (L) : `src/main.js`, `src/index.html`, `src/styles.css`, `src/i18n/fr.js`,
  `docs/agents/architecture.md`, `docs/agents/testing.md`.
- Contrat : §3 du plan. Option de dessin
  `drawMaze(canvas, maze, { exit, replay: { player: {x, y, angle}, monster: {x, y},
  trail: Float32Array } })`, tout en unités de cellule ; `trail` = x, y alternés. Lot B
  convertit avec `tileToCellPoint` (trace comprise) avant l'appel.
- Tests : `tests/unit/replay.test.js`, `tests/unit/canvas-replay.test.js`,
  `tests/functional/fps-replay.test.js` (nouveaux), `tests/unit/i18n.test.js`,
  `tests/functional/fps-monster-appearance.test.js`, FD.

## Vague 6 : T6 « score et top 5 » (L, surface sensible : cookie)

Plan : `score-top5.md`. Visuel : oui.
- Lot A (L) : `src/game/score.js`, `src/storage/score-store.js` (nouveaux).
- Lot B (M) : `src/main.js`, `src/index.html`, `src/styles.css`, `src/i18n/fr.js`,
  `AGENTS.md`, `README.md`, `docs/agents/architecture.md`,
  `docs/agents/conventions.md`, `docs/agents/testing.md`.
- Contrat : §3 du plan (`computeScore`, `emptyScoreTable`, `insertScore`,
  `scoreCountUp(total, t, duration)`, `SCORE.countUpDuration`,
  `createScoreStore({ document, location })` avec `load()` / `save(table)`). Le formatage
  des milliers (`toLocaleString('fr-FR')`) est fait par le lot B. `main.js` ne contient
  pas le mot `cookie`.
- Tests : `tests/unit/score.test.js`, `tests/unit/score-store.test.js`,
  `tests/functional/fps-score.test.js` (nouveaux), `tests/unit/i18n.test.js`,
  `tests/unit/security-static-scan.test.js`,
  `tests/functional/static-server.test.js`, FD.

## Vague 7 : T7 « écran des règles » (M)

Plan : `ecran-regles.md`. Visuel : oui.
- Code : `src/index.html`, `src/main.js`, `src/styles.css`, `src/i18n/fr.js`.
- Tests : `tests/unit/i18n.test.js`, `tests/functional/static-server.test.js`,
  `tests/functional/rules-screen.test.js` (nouveau), FD.
