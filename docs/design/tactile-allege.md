# Tactile allégé (T7, todolist-commandes-doom)

## 1. Résumé
Le mode tactile est injouable sur téléphone : trop de boutons, la vue de jeu est écrasée
(7 boutons à droite sur 4 rangées). Décision utilisateur (voir
`docs/design/todolist-commandes-doom-vagues.md`, section T7) :
- **à gauche** : pavé de déplacement inchangé (▲ avancer, ▼ reculer, ↺ ↻ tourner) ;
- **à droite**, seulement : « Tirer » (Chasse), « Carte », « Pause », bascule
  « Pas de côté », bascule « Toujours courir » ;
- supprimés : bouton « Courir » maintenu, boutons ◀ ▶ de pas de côté séparés.

Bascule « Pas de côté » active : les boutons ↺ ↻ du pavé gauche font un pas de côté
(gauche / droite) au lieu de tourner, comme Alt au clavier (T1).

**In** : actions tactiles, câblage `main.js`, HTML des pavés, CSS mobile portrait et
paysage, textes 6 langues, tests tactiles.
**Out** : clavier (T1), souris, règle de tir et barre de temporisation (T6 : le bouton
« Tirer » garde le comportement livré par T6), vue ordinateur (pavés toujours masqués).

Pré-requis : T1 à T6 committés. Le plan vise l'état après T1 (flèches seules, Alt =
pas de côté) et après T2 (lignes d'aide au-dessus du jeu peut-être retirées, voir §5).

## 2. Impact architecture
Aucune nouvelle couche. Fichiers touchés :
- `src/game/input.js` : nouvelle action `ACTION.TOGGLE_STRAFE = 'toggleStrafe'`, non liée
  au clavier (absente de `KEY_BINDINGS`), ignorée par `computeIntent` (comme
  `TOGGLE_RUN`). Mettre à jour la JSDoc de `computeIntent`.
- `src/game/touch-input.js` : liste `TOUCH_ACTIONS` réduite, nouvelle fonction pure
  `applyTouchStrafe` (§3).
- `src/main.js` : état `touchStrafe`, gestion du tap, libellés des boutons de rotation,
  `aria-pressed`.
- `src/index.html` : pavé d'actions réduit, ids sur les boutons de rotation.
- `src/styles.css` (l. 806-1011) : grille du pavé d'actions, taille des boutons.
- `src/i18n/{fr,en,es,it,de,pt}.js` : nouvelles clés, clés retirées, textes d'aide.
- `docs/agents/testing.md` (vérification manuelle « Tactile », tableau `input.test.js`).

Aucun stockage, aucune migration. L'état `touchStrafe` vit en mémoire dans `main.js`.

## 3. Modèle de données
### `src/game/input.js`
```js
ACTION.TOGGLE_STRAFE = 'toggleStrafe' // touch only; computeIntent ignores it
```
Si T1 a ajouté une action de modificateur « pas de côté » (Alt maintenu) prise en compte
par `computeIntent`, ne pas la réutiliser pour le tactile : la bascule tactile ne doit
pas transformer les flèches du clavier.

### `src/game/touch-input.js`
```js
export const TOUCH_ACTIONS = Object.freeze([
  ACTION.FORWARD, ACTION.BACKWARD, ACTION.TURN_LEFT, ACTION.TURN_RIGHT,
  ACTION.TOGGLE_STRAFE, ACTION.TOGGLE_RUN, ACTION.TOGGLE_MAP, ACTION.PAUSE, ACTION.FIRE,
]);
```
- `STRAFE_LEFT`, `STRAFE_RIGHT` et `RUN` sortent de `TOUCH_ACTIONS` : un `data-action`
  `run`, `strafeLeft` ou `strafeRight` (forgé) est ignoré par `touchActionFor` et
  `pressTouch`.
- `pressTouch` : `TOGGLE_STRAFE` rejoint les bascules non maintenues (`TOGGLE_MAP`,
  `TOGGLE_RUN`, `PAUSE`) : même référence renvoyée.

```js
/**
 * Actions maintenues vues par computeIntent, bascule « pas de côté » appliquée.
 * strafe vrai : TURN_LEFT -> STRAFE_LEFT, TURN_RIGHT -> STRAFE_RIGHT ; autres actions
 * inchangées. strafe non booléen = faux. Résultat gelé, sans doublon, ordre conservé.
 * @param {Iterable<string>} actions  par exemple touchActions(state)
 * @param {boolean} strafe
 * @returns {ReadonlyArray<string>}
 * @throws {TypeError} actions non itérable
 */
export function applyTouchStrafe(actions, strafe)
```
La conversion se fait **à la lecture** (chaque image), pas à l'appui : basculer pendant
qu'un doigt tient ↺ change aussitôt la rotation en pas de côté, et inversement. Le
clavier n'est jamais converti.

## 4. Interface utilisateur
### HTML (`src/index.html`)
- Pavé gauche `#touch-pad-move` : inchangé, sauf ids `touch-turn-left` et
  `touch-turn-right` sur les boutons `turnLeft` / `turnRight`.
- Pavé droit `#touch-pad-actions`, dans cet ordre :
  1. `#touch-fire-button` (`data-action="fire"`, masqué en Fuite, comme aujourd'hui) ;
  2. `#toggle-strafe-button` (`data-action="toggleStrafe"`, `aria-pressed="false"`,
     `data-i18n="touch.strafeMode"`, `data-i18n-aria-label="touch.strafeModeLabel"`) ;
  3. `#toggle-run-button` (inchangé) ;
  4. bouton `toggleMap` ; 5. bouton `pause`.
- Retirer les boutons `strafeLeft`, `strafeRight` et `run`.

### Comportement (`src/main.js`)
- `let touchStrafe = false;` remis à `false` à chaque entrée en FPS (`enterFps`), conservé
  pendant la manche, la pause, « Rejouer » et la perte de focus (`clearHeldActions` ne
  le touche pas).
- `onTouchPointerDown` : `TOGGLE_STRAFE` traité comme `TOGGLE_RUN` (après les filtres
  victoire, fin de manche, pause) : `touchStrafe = !touchStrafe`, puis
  `refreshStrafeButtons()`, `return` (pas de `pressTouch`, pas de `is-pressed`). En
  pause, le tap est ignoré.
- Les trois lectures de `touchActions(touchState)` (l. 331, 821, et `isFireHeld` l. 902)
  passent par `applyTouchStrafe(touchActions(touchState), touchStrafe)` pour les deux
  premières (mouvement) ; `isFireHeld` peut rester sur `touchActions`.
- `refreshStrafeButtons()` :
  - `toggleStrafeButton.setAttribute('aria-pressed', String(touchStrafe))` ;
  - sur `#touch-turn-left` / `#touch-turn-right`, poser `data-i18n` et
    `data-i18n-aria-label` sur `touch.strafeLeft` / `touch.strafeLeftLabel` (resp.
    `Right`) quand `touchStrafe`, sinon `touch.turnLeft` / `touch.turnLeftLabel`, puis
    `applyTranslations(<pavé gauche>)`. Ainsi un changement de langue
    (`applyTranslations(document)`) garde le bon libellé sans code de plus. Garder un
    repli si l'élément est `null` (faux DOM des tests).
  - le pavé gauche reçoit la classe `is-strafe` quand la bascule est active (repère CSS).
- `toggleRun` : inchangé (`aria-pressed` suit `runMode.alwaysRun`, Verr Maj le synchronise).
  Sans bouton « Courir » maintenu, au tactile on marche en désactivant la bascule.

### CSS (`src/styles.css`)
- Variable `--touch-size: clamp(44px, 14vmin, 56px)` sur `.touch-pad` ; les 56px codés en
  dur des grilles et de `.touch-button` (`min-width`, `min-height`) l'utilisent. 44px
  reste la taille minimale de cible tactile.
- `#touch-pad-actions` : grille 2 colonnes de `var(--touch-size)` au moins, 3 rangées :
  - rangée 1 : « Tirer » sur les 2 colonnes (cible plus large, Chasse) ;
  - rangée 2 : « Pas de côté », « Toujours courir » ;
  - rangée 3 : « Carte », « Pause ».
  En Fuite (« Tirer » masqué), 2 rangées. Le pavé ne dépasse jamais la hauteur du pavé
  de déplacement (3 rangées).
- `.touch-button[data-action="toggleStrafe"]` : même style deux lignes que
  `toggleRun` (l. 880-887). Les deux bascules actives : même mise en évidence
  `aria-pressed="true"` (déjà en place l. 872-876).
- `.touch-pad-move.is-strafe [data-action^="turn"]` : bordure en pointillés (ou autre
  indice non coloré seul) pour signaler le mode pas de côté en plus du changement de
  symbole.
- **Portrait** (`@media (pointer: coarse), (max-width: 600px)`) : garder la grille
  « stage / move actions ». Le pavé des pas tient en `3 × --touch-size + 2 gaps` de haut ;
  la vue de jeu prend le reste. Viser au moins 45 % de la hauteur du viewport pour
  `#maze-stage` en 375 × 812 et 360 × 740.
- **Paysage** (`... and (orientation: landscape)`) : garder « move stage actions » ; les
  deux pavés en 3 rangées au plus, centrés verticalement. Viser une largeur de
  `#maze-stage` d'au moins 50 % du viewport en 812 × 375 et 740 × 360, sans défilement.
- La règle « écran de fin : pavés masqués » (l. 966-969) reste.

## 5. Ressources utilisateur (6 langues, mêmes clés)
Nouvelles clés :
| Clé | fr | en | es | it | de | pt |
|---|---|---|---|---|---|---|
| `touch.strafeMode` | Pas de côté | Strafe | Paso lateral | Passo laterale | Seitwärts | Passo lateral |
| `touch.strafeModeLabel` | Mode pas de côté : les boutons de rotation font un pas de côté | Strafe mode: the turn buttons step sideways | Modo paso lateral: los botones de giro dan un paso lateral | Modalità passo laterale: i pulsanti di rotazione fanno un passo laterale | Seitwärtsmodus: die Drehtasten machen einen Seitschritt | Modo passo lateral: os botões de rotação dão um passo lateral |

Clés retirées (plus utilisées) : `touch.run`, `touch.runLabel`. Clés conservées :
`touch.strafeLeft*`, `touch.strafeRight*` (libellés des boutons ↺ ↻ en mode pas de côté).

Textes à réécrire s'ils existent encore après T2 / T4 (sens fr, à décliner) :
- `fps.helpTouch` : « Maintiens ▲ ▼ pour avancer, ↺ ↻ pour tourner. « Pas de côté »
  change ↺ ↻ en pas de côté (◀ ▶). « Toujours courir » active ou coupe la course.
  « Pause » arrête la partie. » (garder la fin « « Pause » arrête la partie. »).
- `rules.controlsTouch` (ou sa clé héritière de T4) : pavé ▲ ▼ ↺ ↻ à gauche ; à droite
  « Pas de côté », « Toujours courir », « Carte », « Pause » (et « Tirer » en Chasse).
- `rules.monsterNoise` : retirer « (ou « Courir » au tactile) » ; au tactile, on marche
  en coupant « Toujours courir ».
Aucun texte en dur.

## 6. Plan de tests attendu
Unitaires (`tests/unit/input.test.js`, `touch-input.test.js`,
`security-touch-input.test.js`, `i18n.test.js`) :
1. `ACTION.TOGGLE_STRAFE === 'toggleStrafe'` ; absent des valeurs de `KEY_BINDINGS` ;
   `computeIntent([TOGGLE_STRAFE])` donne `{ move: 0, strafe: 0, turn: 0, run: false }`.
2. `TOUCH_ACTIONS` exact (9 valeurs, ordre ci-dessus), gelé ; `touchActionFor` refuse
   `run`, `strafeLeft`, `strafeRight`, accepte `toggleStrafe`.
3. `pressTouch(s, id, TOGGLE_STRAFE)` et `pressTouch(s, id, RUN)` : même référence.
4. `applyTouchStrafe` : faux -> identique ; vrai -> `turnLeft`->`strafeLeft`,
   `turnRight`->`strafeRight`, `forward`/`fire` inchangés ; gel ; sans doublon ; ordre ;
   `strafe` non booléen (`1`, `'true'`, `null`) = faux ; entrée non itérable -> `TypeError` ;
   valeurs hostiles (`'__proto__'`, objets) recopiées sans exception.
5. Avec `computeIntent` : `applyTouchStrafe([TURN_LEFT], true)` -> `strafe: -1, turn: 0` ;
   `[TURN_RIGHT]` -> `strafe: 1` ; `[FORWARD, TURN_RIGHT]` -> `move: 1, strafe: 1`.
6. Remplacer les cas existants qui utilisent `ACTION.RUN` au tactile (rafales, plein,
   `touch-input.test.js` l. 79, 87, 118 ; `security-touch-input.test.js` l. 53-70) par
   `FORWARD` ou `FIRE`, et vérifier que `RUN` est désormais refusé.
7. i18n : `touch.strafeMode` et `touch.strafeModeLabel` non vides dans les 6 langues ;
   `touch.run` / `touch.runLabel` absents ; tests qui lisent `touch.run` ou l'ancien
   `fps.helpTouch` mis à jour (grep `touch.run`, `helpTouch`, `Courir`).

Fonctionnels (`tests/functional/fps-touch.test.js`, `security-touch-wiring.test.js`,
`fps-always-run.test.js`) :
8. `fps-touch` : remplacer « forward + run » par « forward + toggleRun (alwaysRun) va plus
   loin » ; ajouter : turnRight maintenu avec bascule -> x/y changent latéralement, angle
   inchangé ; sans bascule -> angle change, position inchangée.
9. `main.js` sous faux DOM : tap `toggleStrafe` -> `aria-pressed` `true` puis `false` ;
   ignoré en pause, en fin de manche, en vue de dessus ; libellé / `aria-label` de
   `#touch-turn-left` = textes `touch.strafeLeft*` quand actif, `touch.turnLeft*` sinon ;
   remis à `false` à la réentrée en FPS ; conservé après « Rejouer ».
10. Sécurité câblage : `data-action` forgé `run`, `strafeLeft`, `strafeRight` ignorés (pas
    de `preventDefault`, pas de capture, pas de `is-pressed`) ; tap `toggleStrafe` n'ajoute
    pas de pointeur ; la rafale de 200 doigts utilise `forward` au lieu de `run`.
11. Ajouter `toggle-strafe-button`, `touch-turn-left`, `touch-turn-right` aux listes
    d'ids des faux DOM qui listent `toggle-run-button` (grep dans `tests/functional/`).
12. `static-server.test.js` ou test HTML : `index.html` contient `data-action="toggleStrafe"`
    et plus de `data-action="run"` / `strafeLeft` / `strafeRight`.

## 6 bis. Critères visuels
Viewport mobile émulé, `?seed=42&w=8&h=8` (Fuite) et `&v=shooter&m=1` (Chasse), « Jouer ».
Gestes tactiles : `PointerEvent` `pointerType: 'touch'` (voir `docs/agents/testing.md`).
- V1 — 375 × 812 portrait, Chasse, entrée en FPS : pavé ▲ ▼ ↺ ↻ à gauche, à droite
  « Tirer » (pleine largeur) puis « Pas de côté », « Toujours courir », « Carte »,
  « Pause » ; aucun bouton « Courir » ni ◀ ▶ ; vue 3D visible sur au moins ~45 % de la
  hauteur, sans défilement.
- V2 — 375 × 812 portrait, Fuite : pas de « Tirer » ; pavé droit sur 2 rangées ; vue 3D
  au moins aussi haute qu'en V1.
- V3 — 812 × 375 paysage, Chasse : pavé gauche, vue 3D au centre (au moins ~50 % de la
  largeur), pavé droit ; tous les boutons entiers, rien ne déborde, pas de défilement.
- V4 — 360 × 740 portrait, Chasse : boutons non tronqués (libellés « Pas de côté » et
  « Toujours courir » lisibles), pavés côte à côte sans chevauchement.
- V5 — tap « Pas de côté » : bouton en surbrillance (même style que « Toujours courir »
  actif) ; les boutons de rotation affichent ◀ ▶ et un repère de mode (bordure).
- V6 — mode pas de côté actif, ▶ maintenu 1 s : la vue glisse latéralement (murs
  décalés, même orientation que la capture d'avant) ; nouveau tap : ↺ ↻ reviennent.
- V7 — langue anglaise (drapeau), mode actif : « Strafe » et ◀ ▶ affichés.

## 7. Points d'attention / risques
- Surface sensible (entrée tactile) : liste blanche `TOUCH_ACTIONS` réduite, actions
  retirées refusées ; aucun `innerHTML` (libellés par `applyTranslations` / `t`).
- Faux DOM des tests : `main.js` lit de nouveaux ids ; tout test qui construit un faux DOM
  sans ces ids doit renvoyer un élément ou `main.js` doit tolérer `null`. Faire le grep.
- `tests/unit/i18n.test.js` et `tests/unit/input.test.js` ne sont pas dans le périmètre
  T7 du fichier des vagues (seul `input.test.js` y est ajouté) : **ajouter
  `tests/unit/i18n.test.js` au périmètre de tests de T7** (assertions sur `touch.run`,
  `fps.helpTouch`). `tests/functional/fps-always-run.test.js` aussi si son faux DOM change.
- Perte du bouton « Courir » maintenu : au tactile, marcher en « toujours courir » exige
  de couper la bascule (deux taps). Accepté par l'utilisateur ; textes des règles adaptés.
- Bascule oubliée active : ↺ ↻ ne tournent plus. Atténué par le changement de symbole,
  le repère de bordure et la remise à `false` à chaque entrée en FPS.
- `14vmin` : vérifier en paysage bas (360 px de haut) que 3 rangées + barre de tir T6 +
  bouton de sortie tiennent sans défilement.
- Si T2 a supprimé `#fps-help-touch` et `fps.helpTouch`, ne pas les recréer.

## 8. Questions ouvertes
Aucune bloquante. Hypothèses retenues : bascule « pas de côté » non mémorisée entre deux
entrées en FPS ; libellé visible de « Toujours courir » inchangé.
