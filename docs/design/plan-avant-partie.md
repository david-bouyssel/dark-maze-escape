# Plan entier avant la partie, confirmation avant de quitter (T2)

## 1. Résumé
- **Écran de choix** : labyrinthe toujours entier. Jamais la sortie, le départ ni le joueur, même après une manche finie ou abandonnée.
- **Partie commencée** (dès « Jouer ») : le plan entier n'est plus accessible sans finir la manche.
- **Quitter une manche en cours ou en pause** : popin de confirmation. Confirmer termine la manche (ni score, ni écran de fin, ni reprise). Annuler rend l'état d'avant.
- **Hors périmètre** : la copie d'écran et l'ouverture du lien dans un autre onglet (tranché par l'utilisateur), l'automap (inchangée), un texte d'aide sur l'écran de choix.

## 2. Impact architecture
Aucun nouveau module, écran `SCREEN` ni dépendance. Aucun changement de modèle de données ni de cookie : la popin est un état de `main.js`, comme la pause. Un seul développeur suffit.

| Fichier | Changement |
|---|---|
| `src/main.js` | §3 et §4 |
| `src/index.html` | popin ajoutée, `#hidden-map-hint` retiré |
| `src/styles.css` | styles de la popin |
| `src/i18n/{fr,en,es,it,de,pt}.js` | 4 clés ajoutées, `setup.hiddenMap` retirée |
| `src/render/canvas-renderer.js` | option `explored` retirée (`isSeen`, `isCellSeen`, masquage du sol, filtre des murs et de la sortie, JSDoc) |
| `src/game/round.js` | `startingPlayer` retirée : seul le plan masqué s'en servait |

## 3. Fin de manche en quittant (`main.js`)
- **À retirer** : `mazeRevealed`, `hiddenMapHint`, `renderHiddenMapHint()` et ses appels, l'import `startingPlayer`, l'affectation dans `endRound()`.
- `drawTopView()` se réduit à `drawMaze(canvas, currentMaze)`, sans option. Garder `exit` et `replay` pour `drawReplayFrame()`.
- `exitFps()` oublie la manche : `round = null`, `clearReplay()`, après l'arrêt des boucles et avant `renderKillCounter()` et `applyScreen(SETUP)`. Elle ferme aussi la popin si elle est ouverte. Elle garde `clearPause()`.
- **Invariant** : `viewMode === VIEW_TOP` implique `round === null`. Conséquences :
  - `enterFps()` appelle toujours `startRound()` ;
  - `onDifficultyChange()` est supprimée, les deux écouteurs `change` ne gardent que `updateShareLink()` en vue de dessus ;
  - `setVariant()` ne remet plus à zéro `round`, le replay ni `explored` ;
  - `explored` n'est créé que par `startRound()` (retirer aussi la création dans `generateFromForm`). `generateFromForm` garde `round = null` et `clearReplay()` (« Nouveau labyrinthe » de l'écran de fin).

### Revue des chemins vers le plan
| Chemin | Résultat attendu |
|---|---|
| Redimensionnement en FPS, pause ou popin | `render()` redessine l'image FPS, jamais le plan |
| Langue changée | textes seulement, aucun dessin du plan |
| Version, titre, scores, règles | accessibles seulement depuis l'écran de choix, donc manche déjà finie |
| Lien partagé, F5, bouton précédent du navigateur | page rechargée : la manche est perdue. Restauration par le navigateur (bfcache) : la partie revient en pause. Pas de `beforeunload` |
| « Rejouer », « Nouveau labyrinthe » | manche finie ; on reste en FPS, le nouveau plan n'est pas montré |
| Replay | manche finie : plan, sortie et trajets restent visibles |
| Écran de fin ou animation de victoire, puis retour au choix | direct, sans popin ; Échap pendant l'animation la saute, comme avant |
| Popin ouverte avant la première image FPS | l'ouverture appelle `drawFpsFrame()`, le canvas ne garde pas le plan |

## 4. Popin
### Structure
Dans `<main class="app">`, juste avant `<footer>` et **hors** de `#game-screen` (qui devient inerte) :
```html
<div id="quit-screen" class="quit-screen" hidden>
  <div class="quit-dialog" role="alertdialog" aria-modal="true" aria-labelledby="quit-title" aria-describedby="quit-message">
    <!-- h2#quit-title.end-title, p#quit-message.end-message, puis div.buttons.end-buttons : -->
    <!-- button#quit-cancel-button.button.button-primary, button#quit-confirm-button.button.button-secondary -->
  </div>
</div>
```
Titre, message et boutons portent `data-i18n` (`quit.title`, `quit.message`, `quit.cancel`, `quit.confirm`), sans texte en dur.
CSS : `.quit-screen` reprend le voile de `.screen-rules` et `.quit-dialog` le panneau de `.rules-dialog` (ajouter des règles groupées, garder les anciens sélecteurs). Panneau : au plus `44ch` de large, contenu centré, marge interne de 24 px, défilement si l'écran est trop bas. Boutons de 44 px de haut au moins. Le voile couvre toute la page, pavés tactiles compris.

### Fonctions
- État : `let quitPromptOpen = false`. Ne jamais lire l'état dans `.hidden` (les faux DOM partent de `hidden = false`).
- `requestExit()` remplace `exitFps` sur les trois chemins (`#fps-exit-button`, Échap, `PAUSED_KEY_HANDLERS[EXIT]`). Hors FPS ou popin déjà ouverte : rien. `round === null`, manche finie, ou élément `#quit-screen` absent : `exitFps()` direct. Sinon `openQuitPrompt()`.
- `openQuitPrompt()` : `quitPromptOpen = true` **d'abord**, puis `releasePointerLock()`, `gameLoop.stop()`, `monsterAudio.suspend()`, `clearHeldActions()`, `drawFpsFrame()`, popin affichée, `gameScreen.inert = true`, focus sur « Continuer la partie ». `pauseState`, carte, légendes et compteur ne changent pas ; l'écran de pause reste derrière le voile.
- `cancelQuit()` : popin fermée, `inert` retiré avant le focus.
  - Manche en cours : `clearHeldActions()`, `monsterAudio.resume()`, `gameLoop.start()` (premier `dt` nul), focus sur `#fps-exit-button`.
  - En pause : rien ne repart ; focus sur « Reprendre », ou sur `#fps-exit-button` s'il avait le focus à l'ouverture.
- `confirmQuit()` : popin fermée, `exitFps()`, focus sur « Jouer ».
- Les boutons appellent `cancelQuit` et `confirmQuit`. Un clic sur le voile ne fait rien : la reprise doit être explicite.
- Les 5 éléments sont lus de façon tolérante (`?.`, `setHidden`), comme les autres éléments facultatifs. Sans popin, quitter termine quand même la manche.

### Interactions
| Événement | Popin ouverte |
|---|---|
| Échap | annule ; répétition automatique ignorée (`preventDefault`) |
| Tab, Maj+Tab | `preventDefault`, passe à l'autre bouton ; focus perdu (clic sur le voile) : retour sur « Continuer la partie » |
| Entrée, Espace | natifs sur le bouton ; répétitions empêchées |
| Verr Maj | état suivi (`syncRunModeWithEvent` reste avant tout filtre) |
| P, X, carte, flèches, Ctrl | aucun effet, rien n'est maintenu ; Alt + ← → reste empêché (retour du navigateur) ; les autres raccourcis avec Ctrl, Meta ou Alt restent natifs |
| Perte du focus, page cachée | la popin reste, sans mise en pause ; page de nouveau visible : pas de reprise du son |
| Pointer Lock | libéré à l'ouverture, sans pause ; jamais repris seul (un clic dans la vue le reprend) |
| Doigts posés | oubliés ; `onTouchPointerDown` ignoré |
| Langue | textes repris par `applyTranslations` |

Câblage : dans `onKeyDown`, la branche popin vient juste après le bloc `viewMode === VIEW_FPS` (Alt + flèches, modificateurs). `isMouseLookActive()` devient fausse popin ouverte (couvre souris, tir, `pointerlockchange`, Espace). Garde aussi dans `pauseRound`, `resumeRound`, `onTouchPointerDown` et la branche « page visible » de `visibilitychange`.

**Touches gardées enfoncées** (sinon la popin clignote ou relance une partie) :
- `ACTION.EXIT` : `requestExit()` seulement si `!event.repeat`, en jeu, en pause et sur l'écran de fin ; `preventDefault()` dans tous les cas.
- Entrée et `NumpadEnter` en répétition : `preventDefault()` sur les écrans SETUP et PLAY. Le focus revient en effet sur « Retour au choix » ou « Jouer ».

Souris capturée : le premier Échap libère la souris et met en pause (inchangé) ; le suivant ouvre la popin.

## 5. Ressources utilisateur
| Clé | fr | en | es |
|---|---|---|---|
| `quit.title` | Quitter la partie ? | Quit this game? | ¿Salir de la partida? |
| `quit.message` | La partie en cours sera perdue. Tu pourras rejouer ce labyrinthe depuis le début. | The current game will be lost. You can replay this maze from the start. | La partida en curso se perderá. Podrás volver a jugar este laberinto desde el principio. |
| `quit.cancel` | Continuer la partie | Keep playing | Seguir jugando |
| `quit.confirm` | Quitter | Quit | Salir |

| Clé | it | de | pt |
|---|---|---|---|
| `quit.title` | Uscire dalla partita? | Spiel beenden? | Sair da partida? |
| `quit.message` | La partita in corso andrà persa. Potrai rigiocare questo labirinto dall’inizio. | Das laufende Spiel geht verloren. Du kannst dieses Labyrinth von vorn spielen. | A partida em curso será perdida. Pode voltar a jogar este labirinto desde o início. |
| `quit.cancel` | Continua a giocare | Weiterspielen | Continuar a jogar |
| `quit.confirm` | Esci | Beenden | Sair |

Les règles du jeu ne changent pas : « Échap : quitter » et « Échap la libère » restent justes.

### Documentation à corriger
- `AGENTS.md` l. 9 : « le plan n'y montre que les zones explorées… » devient « le plan y est entier, sans sortie ni départ » ; l. 13 : le retour à la vue de dessus termine la manche, après confirmation.
- `README.md` l. 29-30 (« Le plan n'y montre que… ») et l. 66 (Quitter : confirmation, la partie est perdue).
- `decisions.md` l. 41-43 : remplacer « Plan masqué » par « Plan entier avant la partie » (sans sortie ni départ, inaccessible une fois la partie commencée, quitter = fin de manche confirmée, copie d'écran assumée) ; historique : ajouter un point 7, garder le 6.
- `architecture.md` l. 56 (option `explored`), 164-165 (masque créé à chaque manche), 192 et 253-254 (niveau, `round` nul), 308-309, 319 et 333 (manche oubliée ou conservée), 344-353 (`drawTopView`, aide), 354-364 (« Jouer » = manche neuve), 365-372 (Échap), 467-468, 483-488 (sortie), 489-505 (popin et perte de focus).
- `testing.md` l. 36, 169-171, 178, 199-200, 211, 216 (Échap, réentrée, marqueur de sortie) et le tableau des tests. Pas de changement dans `conventions.md`.

## 6. Plan de tests attendu
### Tests existants
- **À supprimer** : `tests/unit/canvas-explored.test.js`, `tests/functional/hidden-map.test.js` (remplacé par `plan-avant-partie.test.js`).
- **À adapter, DOM tiré d'`index.html`** (la sortie en cours de manche doit cliquer `quit-confirm-button`) : `fps-round-announce` (l. 142, 221), `fps-sound-captions` (l. 133, 236), `screens-navigation` (l. 335-353, et l. 370-378 : le second Échap annule, on reste en FPS), `locale-live` (l. 52), `tests/unit/screens.test.js` (l. 141).
- **À adapter, DOM à liste fixe** (sans popin, sortie directe) : `fps-difficulty` (l. 271-281 : la manche ne reprend plus, durée égale à `ref.normal`), `security-difficulty` (commentaire l. 318), `share-link` (commentaire l. 197-200).
- **À relancer, sans changement attendu** : `fps-mouse-look`, `fps-pause`, `fps-always-run`, `fps-sound-toggle`, `fps-tir-temporisation`, `fps-victory`, `replay-victoire`, `score-top5`, `touch-strafe-toggle`, `version-shooter`, `fps-commandes-doom`, `security-*`, `canvas-replay`, `i18n*`, `version-footer`.

### Nouveau `tests/functional/plan-avant-partie.test.js` (avec `main-dom.js`)
1. Au chargement par lien, après « Générer », après un abandon confirmé et après une défaite : tous les murs, aucun remplissage `topExit` ni marqueur de joueur.
2. FPS, pause et popin : redimensionnement et changement de langue ne dessinent jamais le plan (Fuite et Chasse).
3. Abandon confirmé : aucun écran de fin, aucun cookie, replay oublié ; « Jouer » repart du départ avec chrono, exploration et compteur à zéro. Même chose après retour au titre et changement de version.

### Nouveau `tests/functional/quitter-partie.test.js`
1. Ouverture par le bouton, par Échap et par Échap en pause : boucle arrêtée, son suspendu, focus sur « Continuer la partie », `#game-screen` inerte.
2. Annuler (bouton, Échap) : en cours, une seule boucle et joueur, monstre, chrono inchangés malgré une longue attente ; en pause, toujours en pause avec le même message.
3. Confirmer : écran de choix, focus sur « Jouer », aucune boucle, `inert` retiré.
4. Écran de fin et animation de victoire : bouton sans popin ; replay : Échap revient au bilan.
5. Clavier : Tab et Maj+Tab alternent ; Échap, Entrée et Espace répétés sans effet ; P, X, carte, flèches et Ctrl sans effet après annulation ; Verr Maj suivi ; Entrée maintenue après confirmation ne lance pas de partie.
6. Souris capturée : verrou libéré sans pause en ouvrant par le bouton (touche Entrée), jamais repris seul ; Échap verrouillé donne la pause, puis Échap la popin.
7. `blur`, page cachée puis visible : popin toujours ouverte, pas de reprise du son, `pauseState` inchangé.
8. Tactile : bouton tenu à l'ouverture relâché ; pavés ignorés ; clic sur le voile sans effet.
9. Langue changée popin ouverte : attributs `data-i18n` corrects. Attributs ARIA dans `index.html`. Popin absente du DOM (`without`) : sortie directe, manche oubliée.

**Unitaires** : clés `quit.*` non vides dans les 6 langues, `setup.hiddenMap` absente partout (code et `index.html`) ; `drawMaze` sans option : tous les murs, ni sortie ni marqueur (dans `canvas-replay.test.js`).

## 6 bis. Critères visuels
- **V1** — `?seed=42&w=16&h=16`, bureau : labyrinthe entier, murs intérieurs visibles, ni marqueur doré, ni point clair, ni texte « Le plan se dévoile… ».
- **V2** — Jouer, avancer 1 s, Échap : popin centrée sur voile sombre, vue FPS devinée derrière, titre, message et deux boutons lisibles, « Continuer la partie » mis en avant.
- **V3** — P puis Échap puis Échap : l'écran « En pause » est de nouveau visible, sans popin.
- **V4** — Échap puis « Quitter » : écran de choix identique à V1 (même graine), sans trace d'exploration.
- **V5** — 375×812, Jouer puis « Retour au choix de labyrinthe » : popin entière dans l'écran, sans défilement horizontal, boutons non coupés, pavés tactiles sous le voile.
- **V6** — Perdre une manche (`?seed=5&w=3&h=3`, sans bouger), retour au choix : pas de popin, plan entier sans sortie.
- **V7** — Jouer, avancer, Tab : la carte plein écran ne montre que les zones explorées.

## 7. Points d'attention / risques
- Ordre d'ouverture : l'état avant `releasePointerLock()`, sinon `pointerlockchange` met la partie en pause.
- `inert` retiré avant tout `focus()`, sinon le focus est refusé par le navigateur.
- `pause.js` et `screens.js` ne changent pas. Aucune surface sensible. Aucune question ouverte.
