# Vagues : liste « bugs UI » (new todolist, mode parallèle, X = 3)

## Résultat

7 vagues d'un seul item : aucune paire ne peut tourner en parallèle sans changer l'ordre de la
liste entre deux items qui partagent un fichier.

- `src/main.js` : T1, T3, T4, T5, T6, T7.
- `src/styles.css` : T1, T2, T3, T7.
- T2 ne partage rien avec T4, T5 ou T6, mais doit précéder T3, qui précède T4, T5 et T6.
- T7 dépend de T3.

Aucun lot : un développeur par item, tous en voie courte.

| Vague | Item | Plan | Note | Visuel |
|---|---|---|---|---|
| 1 | T1 | `titre-amiga.md` | M | oui |
| 2 | T2 | `vue-3d-visible.md` | M | oui |
| 3 | T3 | `courir-verr-maj.md` | M | oui |
| 4 | T4 | `bouton-generer.md` | M | oui |
| 5 | T5 | `replay-defaite.md` | M | oui |
| 6 | T6 | `message-lien-invalide.md` | S | oui |
| 7 | T7 | `regles-popin.md` | M | oui |

## Règles communes

- Chaque périmètre de commit ajoute à la liste ci-dessous le plan de l'item
  (`docs/design/<plan>`) et `docs/visual-qa/<item>/`, `<item>` étant le nom du plan sans `.md`.
- Ce fichier (`docs/design/bugs-ui-vagues.md`) part avec le commit de T1.
- « Faux DOM » : un test fonctionnel ou unitaire qui charge `main.js` avec une liste
  d'identifiants factices. Il n'entre dans le périmètre que si l'item le casse.
- Une vague ne démarre qu'après le commit de la précédente.

## T1 : écran titre en pixel art (vague 1)

- Code : `src/render/title-renderer.js`, `src/render/palette.js`, `src/main.js`, `src/styles.css`.
- Tests : `tests/unit/title-renderer.test.js`.
- À vérifier sans modification attendue : `tests/unit/theme-sombre.test.js` (palette et CSS),
  `tests/functional/static-server.test.js` (exports `drawTitleArt` et `TITLE_ART`, conservés).
- Docs : `docs/agents/architecture.md` (`title-renderer.js`, flux de l'écran titre),
  `docs/agents/testing.md` (vérification manuelle de l'illustration), `README.md` et
  `AGENTS.md` (description de l'illustration « labyrinthe et monstre »).

## T2 : vue 3D entièrement visible (vague 2)

- Code : `src/styles.css`.
- Tests : `tests/unit/fps-layout.test.js` (nouveau).
- À vérifier sans modification attendue : les tests qui lisent `styles.css`
  (`fps-mouse-look`, `unit/round-announce`, `unit/theme-sombre`).
- Docs : aucune.

## T3 : « Toujours courir » par Verr Maj et bascule tactile (vague 3)

- Code : `src/game/input.js`, `src/game/touch-input.js`, `src/main.js`, `src/index.html`,
  `src/styles.css`, `src/i18n/fr.js`.
- Tests : `tests/unit/input.test.js`, `tests/unit/touch-input.test.js`,
  `tests/unit/i18n.test.js`, `tests/functional/fps-always-run.test.js`.
- Tests à adapter si cassés : `tests/unit/security-touch-input.test.js`,
  `tests/functional/security-touch-wiring.test.js`, `security-fps-keyboard.test.js` (`KeyR`),
  `security-pause.test.js`, `static-server.test.js`, et les faux DOM qui citent
  `always-run-button`.
- Docs : `docs/agents/architecture.md`, `docs/agents/testing.md`.

## T4 : retrait du bouton « Nouveau labyrinthe » de l'écran de choix (vague 4)

- Code : `src/index.html`, `src/main.js`, `src/i18n/fr.js`.
- Tests : `tests/unit/i18n.test.js`, `tests/functional/share-link.test.js`,
  `tests/functional/security-share-link.test.js`.
- Tests à adapter si cassés par la nouvelle graine à la soumission : `fps-mouse-look`,
  `fps-round-announce`, `fps-sound-captions`, `fps-always-run`, `fps-difficulty`,
  `fps-sound-toggle`, `security-difficulty`, `security-fps-keyboard`, `security-mouse-look`,
  `security-pause`, `unit/security-bong`, `unit/security-monster-robustness`.
- Docs : `docs/agents/architecture.md` (flux, point 3), `docs/agents/testing.md`.

## T5 : replay après une défaite (vague 5)

- Code : `src/main.js`, `src/i18n/fr.js` (`#replay-title` existe déjà dans `index.html`).
- Tests : `tests/functional/replay-victoire.test.js`.
- Tests à adapter si cassés : faux DOM sans `replay-title`, `tests/unit/i18n.test.js`.
- Docs : `docs/agents/architecture.md` (§ 10 bis), `docs/agents/testing.md` (replay).

## T6 : effacement du message de lien invalide (vague 6)

- Code : `src/main.js`.
- Tests : `tests/functional/share-link.test.js`.
- Docs : aucune.

## T7 : règles du jeu en pop-in (vague 7, après T3)

- Code : `src/index.html`, `src/styles.css`, `src/main.js`, `src/i18n/fr.js`.
- Tests : `tests/functional/screens-navigation.test.js`, `tests/unit/i18n.test.js`.
- Tests à adapter si cassés : faux DOM sans la propriété ou l'élément attendu par
  `applyScreen` (`inert` sur `title-screen`), `tests/functional/static-server.test.js`.
- Docs : `docs/agents/architecture.md` (écrans), `docs/agents/testing.md`.

## Vague 8 : T8 (ajouté en cours de liste)

- Plan : `docs/design/semer-le-monstre.md`. Note M, visuel : non.
- Périmètre : fichiers de code et de tests listés dans le plan. Après T7 (`src/i18n/fr.js`).
