# Vagues — todolist-commandes-doom (X = 3, dégradé à 1)

Liste : `docs/todolist-commandes-doom.md` (n'entre dans aucun périmètre, coché par lead-tech).
Les 7 items touchent tous `src/main.js` et la plupart `src/index.html`, `src/styles.css`,
`src/i18n/*.js` (6 langues, mêmes clés). Deux items qui partagent un fichier vont dans des vagues
différentes : **7 vagues d'un développeur**, dans l'ordre de la liste. Aucun lot (`main.js` partagé).
Chaque item de voie non express a un plan `docs/design/<nom>.md` à rédiger par `concepteur`
avant sa vague (T3/T4 : plan court). Tests existants dont une valeur change : dans le périmètre
de l'item qui les modifie (grep des anciennes valeurs obligatoire). `docs/visual-qa/<item>/` est
dans le périmètre de chaque item `Visuel : oui`.

## Tri
| Item | Voie | Note | Surface sensible | Visuel | Plan |
|---|---|---|---|---|---|
| T1 | complète | M | oui (entrée clavier) | non | `commandes-doom.md` |
| T2 | express | S | non | oui | aucun |
| T3 | courte | S | non | oui | `sous-titres-zone.md` (court) |
| T4 | courte | M | non | oui | `comment-jouer-par-mode.md` (court) |
| T5 | complète | L | non | oui | `dessins-ecrans-titre.md` |
| T6 | complète | M | oui (entrée, état de jeu) | oui | `tir-temporisation.md` |
| T7 | complète | L | oui (entrée tactile) | oui | `tactile-allege.md` |

## Vagues
- Vague 1 : T1 (M)
- Vague 2 : T2 (S)
- Vague 3 : T3 (S)
- Vague 4 : T4 (M)
- Vague 5 : T5 (L)
- Vague 6 : T6 (M)
- Vague 7 : T7 (L)

Ordre imposé par les dépendances : T1 avant T2/T4 (textes de commandes), T2 avant T3 (même
bloc HTML au-dessus du jeu), T6 avant T7 (le bouton tir tactile suit la nouvelle règle de tir),
T7 en dernier (pavé tactile final d'après T1 pas de côté/course).

## Périmètres (code ; tests)
- T1 : `src/game/input.js`, `src/game/touch-input.js` (seulement si une action change),
  `src/main.js` (gestion keydown/keyup : Alt, Ctrl, preventDefault pour Alt+flèches, Ctrl+...),
  `src/i18n/{fr,en,es,it,de,pt}.js` (textes de commandes), `docs/agents/architecture.md`,
  `README.md` ; `tests/unit/input.test.js`, `tests/functional/security-fps-keyboard.test.js`,
  `tests/functional/fps-shooter.test.js`, `tests/functional/fps-always-run.test.js`,
  `tests/functional/fps-automap.test.js`, `tests/unit/i18n*.test.js`.
- T2 : `src/index.html`, `src/main.js`, `src/styles.css`, `src/i18n/{fr,en,es,it,de,pt}.js`
  (clés `fps.help*` devenues inutiles), `docs/visual-qa/commandes-retirees/` ;
  tests i18n / `tests/functional/*` qui référencent `fps-help*` ou `fps.help*`.
- T3 : `src/index.html` (déplacement de `#sound-captions` hors de `#maze-stage`),
  `src/styles.css`, `src/main.js` (seulement si le calcul de taille du canvas en dépend),
  `docs/visual-qa/sous-titres-zone/` ; `tests/unit/sound-captions.test.js`,
  `tests/functional/fps-sound-captions.test.js`.
- T4 : `src/index.html` (bloc règles), `src/main.js` (bascule du bloc par version),
  `src/i18n/{fr,en,es,it,de,pt}.js`, `src/styles.css`, `docs/visual-qa/comment-jouer-par-mode/` ;
  `tests/functional/screens-navigation.test.js`, `tests/functional/version-shooter.test.js`,
  `tests/unit/i18n*.test.js`.
- T5 : `src/render/title-renderer.js`, `src/render/` (nouveau fichier d'art si utile),
  `src/main.js` (appels de dessin), `src/index.html` + `src/styles.css` (canvas de l'écran de
  version), `docs/visual-qa/dessins-ecrans-titre/` ; `tests/unit/title-renderer.test.js`,
  `tests/functional/version-shooter.test.js`.
- T6 : `src/game/projectile.js`, `src/game/shooter-round.js`, `src/game/difficulty.js` (durées
  par difficulté, ≤ 2 s), `src/main.js`, `src/index.html`, `src/styles.css`,
  `src/i18n/{fr,en,es,it,de,pt}.js` (libellé accessible de la barre),
  `docs/visual-qa/tir-temporisation/` ; `tests/unit/projectile.test.js`,
  `tests/unit/shooter-round.test.js`, `tests/unit/difficulty.test.js`,
  `tests/functional/fps-shooter.test.js`, `tests/functional/security-shooter-wiring.test.js`.
- T7 : `src/index.html` (pavés tactiles), `src/styles.css`, `src/game/touch-input.js`,
  `src/main.js`, `src/i18n/{fr,en,es,it,de,pt}.js`, `docs/visual-qa/tactile-allege/` ;
  `tests/unit/touch-input.test.js`, `tests/unit/security-touch-input.test.js`,
  `tests/functional/fps-touch.test.js`, `tests/functional/security-touch-wiring.test.js`, `tests/unit/i18n.test.js`, `tests/functional/fps-always-run.test.js`, et tout faux DOM de test listant `toggle-run-button`.
- Extensions de périmètre ajoutées après les plans : T5 += `tests/unit/i18n*.test.js`, `docs/agents/architecture.md`, `AGENTS.md` ; T6 += `tests/unit/security-shooter.test.js`.

## Points à trancher par le concepteur (hypothèses retenues)
- T1 : les touches ZQSD/WASD/E/Espace sont remplacées par le schéma Doom (flèches seules) ;
  Alt + flèche gauche/droite = pas de côté ; Ctrl = tir. Risque : Alt+flèche = navigation
  arrière/avant du navigateur, Ctrl+touche = raccourcis ; `preventDefault` en partie.
  **Décision utilisateur : flèches seules, aucun doublon ZQSD/WASD** (retirer `KeyW/A/S/D/Q/E`
  et `Space` de `KEY_BINDINGS`).
- T2 : seules les lignes de commandes sont retirées ; le but (`fps-goal`) reste.
- T5 : « écran titre commun » = écran de choix de version (Fuite / Chasse).
- T6 : **décision utilisateur** : Facile 0,3 s, Normal 0,7 s, Cauchemar 1,3 s (plafond 2 s
  respecté).
- T7 : **décision utilisateur** : à gauche le pavé de déplacement (avancer, reculer, tourner
  gauche/droite) ; à droite uniquement Tir (mode tir), Carte, Pause, bascule « pas de côté »
  (les boutons de rotation deviennent pas de côté tant qu'elle est active) et bascule
  « course ». Plus de bouton Course maintenue. Nouvelle action de bascule dans
  `src/game/input.js` et `src/game/touch-input.js` (ajoutés au périmètre de T7, avec
  `tests/unit/input.test.js`).

## Consommation
Journal : `.orchestration/suivi-commandes-doom.md` (ignoré par git). Estimation : S = 1,
M = 3, L = 8 fois le coût d'une invocation légère.
