# Commandes façon Doom (T1)

Item T1 de `docs/todolist-commandes-doom.md`. Vagues et périmètres :
`docs/design/todolist-commandes-doom-vagues.md`. Voie complète, note M, surface sensible
(entrée clavier), Visuel : non.

## 1. Résumé

Le clavier passe au schéma de Doom, **flèches seules** (décision utilisateur, aucun doublon
ZQSD/WASD) :

| Geste | Action |
|---|---|
| ↑ / ↓ | avancer / reculer |
| ← / → | tourner |
| Alt (gauche ou droit) + ← / → | pas de côté |
| Ctrl (gauche ou droit), ou F (ajoutée depuis) | tirer (Chasse seulement), maintenu = tir continu |
| Maj | courir (inchangé) |
| Verr Maj | toujours courir (inchangé) |
| Tab, P, X, Échap | carte, pause, son, quitter (inchangés) |

Alt est un **modificateur vivant**, comme dans Doom : il change le sens des flèches ← → tant
qu'il est tenu, y compris si la flèche était déjà enfoncée avant lui (← tenue puis Alt =
pas de côté ; Alt relâché, ← toujours tenue = on tourne de nouveau).

**In** : `KEY_BINDINGS`, `computeIntent`, filtre des modificateurs et `preventDefault` de
`onKeyDown`/`onKeyUp`, textes des 6 langues, suppression des lettres de déplacement par
langue (`src/i18n/keys.js`, devenu sans objet), docs.
**Out** : tactile (T7), retrait des lignes d'aide au-dessus du jeu (T2), temporisation du
tir (T6), souris (inchangée : clic gauche capturé tire toujours, rotation souris jamais
transformée en pas de côté). Aucune touche configurable.

## 2. Impact architecture

Aucune nouvelle couche. Fichiers touchés :
- `src/game/input.js` : table et intention (logique pure, testée).
- `src/main.js` : `boundKeyDownAction`, `onKeyDown`, `onKeyUp`, `isFireKeyUpBlocked`
  (renommée, voir § 4.4).
- `src/i18n/{fr,en,es,it,de,pt}.js` : textes.
- `src/i18n/keys.js` : **supprimé** ; `src/i18n/i18n.js` : retirer l'import et la fusion
  `keyParams(currentLocale)` dans `t()` (`const merged = { ...params }` ou équivalent).
  **Extension de périmètre** à signaler à `lead-tech` : `src/i18n/keys.js`,
  `src/i18n/i18n.js`, `tests/unit/keys.test.js` (supprimé). Sans conflit : T1 est seul dans
  sa vague.
- `docs/agents/architecture.md`, `README.md`, `AGENTS.md` (résumé : « ZQSD/WASD + flèches »
  et « tir avec Espace » deviennent « flèches, Alt + ← → pas de côté, Ctrl tir »). Si
  `docs/agents/decisions.md` cite ZQSD/WASD ou Espace pour le tir, ajouter une entrée
  d'historique « schéma Doom, flèches seules (T1) ».

Pas de modèle de données persistant, pas de migration.

## 3. Modèle (src/game/input.js)

```js
ACTION.STRAFE_MOD = 'strafeMod' // nouveau : modificateur « pas de côté » (Alt)

KEY_BINDINGS = {
  ArrowUp: FORWARD, ArrowDown: BACKWARD, ArrowLeft: TURN_LEFT, ArrowRight: TURN_RIGHT,
  AltLeft: STRAFE_MOD, AltRight: STRAFE_MOD,
  ControlLeft: FIRE, ControlRight: FIRE,
  ShiftLeft: RUN, ShiftRight: RUN,
  Escape: EXIT, Tab: TOGGLE_MAP, KeyP: PAUSE, KeyX: TOGGLE_SOUND,
}
// Retirés : KeyW, KeyA, KeyS, KeyD, KeyQ, KeyE, Space.
```

- `computeIntent(pressedActions, options)` : si `STRAFE_MOD` est présent, `TURN_LEFT` /
  `TURN_RIGHT` comptent comme `STRAFE_LEFT` / `STRAFE_RIGHT` et ne tournent plus
  (`turn` = 0 pour eux). `STRAFE_LEFT`/`STRAFE_RIGHT` reçus directement (tactile) restent
  valables ; les opposés s'annulent toujours (ex. Alt + ← + ▶ tactile = 0). `STRAFE_MOD`
  seul ne bouge rien. Signature et exceptions inchangées ; mettre à jour la JSDoc.
- Nouvelle fonction pure :
  ```js
  /**
   * Actions de modificateur à corriger d'après l'état réel des touches lu sur un événement.
   * @param {Iterable<string>} pressedActions
   * @param {{ altKey?: unknown, ctrlKey?: unknown }} modifiers
   * @returns {{ add: readonly string[], remove: readonly string[] }} objet et tableaux gelés
   * @throws {TypeError} pressedActions non itérable, ou modifiers non objet
   */
  export function reconcileModifiers(pressedActions, modifiers)
  ```
  Règles : `altKey === true` et `STRAFE_MOD` absent → `add: [STRAFE_MOD]` ; `altKey !== true`
  et `STRAFE_MOD` présent → `remove` le contient ; `ctrlKey !== true` et `FIRE` présent →
  `remove` le contient. **Jamais d'ajout de `FIRE`** depuis `ctrlKey` (le tir ne part que
  d'un vrai appui sur Ctrl, qui arme aussi `fireQueued`). Valeur non booléenne = faux.

## 4. Points d'entrée (src/main.js)

### 4.1 `boundKeyDownAction(event)`
Nouveau filtre des modificateurs (remplace le rejet global Ctrl/Alt) :
1. Hors FPS ou `event.metaKey` → `null` (inchangé).
2. Shift+Tab → `null` (inchangé).
3. `action = actionForCode(event.code)`.
4. Si `event.ctrlKey || event.altKey` : seules `FORWARD`, `BACKWARD`, `TURN_LEFT`,
   `TURN_RIGHT`, `RUN`, `FIRE`, `STRAFE_MOD` passent ; les autres (Tab, P, X, Échap) →
   `null`, comportement natif conservé (Ctrl+Tab, Ctrl+P, Alt+Tab… restent au navigateur).
   Raison : on doit pouvoir courir, avancer et tourner en tirant ou en se décalant.
5. `FIRE` hors Chasse → `null` (inchangé ; Ctrl n'a pas d'effet par défaut).

### 4.2 `onKeyDown(event)`, avant tout autre filtre d'écran (juste après `syncRunModeWithEvent`)
- **Garde-fou navigation** : vue FPS (tous états : partie, pause, fin, victoire, replay) et
  `event.altKey` et `code` ∈ {`ArrowLeft`, `ArrowRight`} → `event.preventDefault()`
  (Alt+← / Alt+→ = page précédente/suivante : quitterait l'app, la barre d'adresse n'étant
  jamais modifiée). Puis le traitement continue normalement.
- En vue FPS : appliquer `reconcileModifiers(pressedActions, event)` — `remove` toujours ;
  `add` (Alt) seulement si la partie est en cours et hors pause (`isMouseLookActive()`
  et `currentScreen === SCREEN.PLAY`).
- Partie en cours, hors pause : `preventDefault` sur `AltLeft`/`AltRight` (déjà couvert par
  le `preventDefault` général des actions liées) et sur `ControlLeft`/`ControlRight` en
  Chasse (idem). En Fuite, Ctrl reste non lié et sans effet.
- Le reste du flux est inchangé : `STRAFE_MOD` est ajouté à `pressedActions` comme une
  action maintenue ; `FIRE` arme `fireQueued` sur un appui frais (pas `repeat`).
- Fin de partie : l'exception « `FIRE` + `repeat` → `preventDefault` » visait Espace
  (bouton focalisé). Elle devient : `event.code === 'Space'` et `event.repeat` →
  `preventDefault` (Espace tenu pendant la manche n'active pas le bouton de l'écran de fin),
  dans les deux versions.

### 4.3 `onKeyUp(event)`
- Relâchement : retire toujours l'action (inchangé), puis applique `reconcileModifiers`
  (`remove` seulement) : un Alt/Ctrl relâché hors fenêtre ou avalé ne reste pas collé.
- Partie en cours, hors pause : `preventDefault` sur le relâchement de `AltLeft`/`AltRight`
  (sinon Firefox/Chrome Windows donnent le focus à la barre de menus du navigateur et les
  flèches suivantes y partent).

### 4.4 Espace pendant la partie
Espace n'est plus liée, mais le focus est sur `fpsExitButton` pendant la partie : un appui
par habitude (ancien tir) activerait « Retour au choix de labyrinthe ». `isFireKeyUpBlocked`
devient `isSpaceBlocked()` = `currentScreen === SCREEN.PLAY && isMouseLookActive()`, **dans
les deux versions** : `keydown` et `keyup` d'Espace → `preventDefault`, aucune action. Pause,
fin, replay, écrans hors FPS : comportement natif.

### 4.5 Robustesse
- Perte de focus / page cachée : `clearHeldActions()` vide déjà `pressedActions` (Alt et Ctrl
  compris). Alt+Tab (OS) mène à `blur` → pause : rien à ajouter.
- Retour de focus avec Alt encore tenu : le premier événement clavier en FPS rétablit
  `STRAFE_MOD` par `reconcileModifiers`.
- Pause : `STRAFE_MOD`/`FIRE` ne sont pas dans `PAUSED_KEY_HANDLERS` → ni tenus ni
  `preventDefault` (sauf garde-fou Alt+←/→).

## 5. Ressources utilisateur (6 langues, mêmes clés, aucune clé nouvelle)

Clés `fps.help` et `rules.controlsKeyboard` : supprimer les paramètres
`{moveKeys}`, `{turnKeys}`, `{strafeKeys}` ; « `{moveKeys}` ou ↑ ↓ » → « ↑ ↓ » ;
« ← → ou `{turnKeys}` » → « ← → » ; `{strafeKeys}` → « Alt + ← → ». Exemple fr :
- `fps.help` : `Avancer / reculer : ↑ ↓ — Tourner : ← → (ou souris après un clic dans la vue, Échap la libère) — Pas de côté : Alt + ← → — Courir : Maj — Toujours courir : Verr Maj (Maj : marcher) — Carte : Tab — Pause : P — Son : X — Quitter : Échap`
- `rules.controlsKeyboard` : `Clavier : avancer et reculer ↑ ↓, tourner ← →, pas de côté Alt + ← →, courir Maj. Verr Maj : toujours courir (Verr Maj + Maj : marcher). Tab : carte. P : pause. X : son. Échap : quitter.`

Clés `fps.helpFire` et `rules.shooterFire` : le nom de la barre d'espace devient celui de
Ctrl. fr/en/es/it/pt : `Ctrl` ; de : `Strg`. Ex. fr `Tirer : Ctrl, ou clic gauche une fois la
souris capturée` ; en `Shoot: Ctrl, or left click once the mouse is captured` ; de
`Schießen: Strg oder Linksklick, sobald die Maus erfasst ist` ; de `rules.shooterFire` :
« mit der Leertaste » → « mit Strg ». Garder le reste de chaque phrase à l'identique.
`Alt` s'écrit `Alt` dans les 6 langues. Aucune autre clé ne change (`rules.monsterNoise` :
« tiens Maj » reste juste).

## 6. Plan de tests (testeur)

Unitaires `tests/unit/input.test.js` :
1. `KEY_BINDINGS` ne contient aucun de `KeyW KeyA KeyS KeyD KeyQ KeyE Space` ; contient
   les 4 flèches, `AltLeft`/`AltRight` → `STRAFE_MOD`, `ControlLeft`/`ControlRight` → `FIRE`,
   Maj, Tab, P, X, Échap ; table gelée.
2. `computeIntent` : ← seule → `turn -1, strafe 0` ; Alt + ← → `strafe -1, turn 0` ;
   Alt + → → `strafe 1` ; Alt seul → tout à 0 ; Alt + ↑ + ← → `move 1, strafe -1` ;
   Alt + ← + `STRAFE_RIGHT` (tactile) → `strafe 0` ; `STRAFE_LEFT` sans Alt reste valable ;
   Alt + `FIRE` + Maj → course conservée ; alwaysRun inchangé.
3. `reconcileModifiers` : chaque règle du § 3 (ajout Alt, retrait Alt, retrait Fire, jamais
   d'ajout Fire, rien à faire → tableaux vides), valeurs non booléennes, entrée non itérable
   ou `modifiers` non objet → `TypeError`, résultat gelé, entrée non modifiée.

Fonctionnels (`security-fps-keyboard`, `fps-shooter`, `fps-always-run`, `fps-automap`,
et tout test qui utilise `KeyW/KeyA/KeyS/KeyD/KeyQ/KeyE/Space` : remplacer par les flèches ou
Ctrl ; grep obligatoire, ~19 fichiers dont `fps-victory`, `fps-mouse-look`, `score-top5`,
`version-shooter`, `security-shooter-wiring`) :
4. Les anciennes lettres et Espace ne déplacent plus, ne tournent plus, ne tirent plus.
5. ← tenue puis Alt pressé : le joueur passe de la rotation au pas de côté ; Alt relâché :
   rotation de nouveau, sans relâcher ←.
6. Alt+← / Alt+→ : `defaultPrevented` en FPS pendant la partie, en pause et sur l'écran de
   fin ; non empêché hors vue FPS.
7. Relâchement d'Alt pendant la partie : `defaultPrevented`.
8. Chasse : Ctrl tire (appui bref = une boule) ; Ctrl tenu + ↑ + ← : avance, tourne et tire ;
   Ctrl + Maj : court. Fuite : Ctrl sans effet.
9. Alt ou Ctrl perdu : keyup d'une flèche avec `altKey: false` retire le pas de côté ;
   événement avec `ctrlKey: false` arrête le tir ; `blur` vide tout.
10. Ctrl+Tab, Ctrl+P, Alt+P, Ctrl+Échap : non empêchés, aucune action de jeu. Meta + flèche :
    ignoré.
11. Espace pendant la partie (deux versions) : `keydown`/`keyup` empêchés, aucun effet, le
    bouton focalisé n'est pas activé ; en pause/fin : comportement natif, sauf `repeat` en
    fin de partie (empêché).
12. i18n (`tests/unit/i18n*.test.js`) : `fps.help`, `rules.controlsKeyboard` sans accolade,
    contiennent `↑ ↓`, `← →`, `Alt + ← →` dans les 6 langues, plus aucune lettre Z/W/Q/A/D/E
    de déplacement ; `fps.helpFire`/`rules.shooterFire` contiennent `Ctrl` (de : `Strg`) et
    plus le nom d'Espace. `tests/unit/keys.test.js` supprimé avec `src/i18n/keys.js` ; retirer
    l'usage de `keyParams` dans `i18n.test.js` et `i18n-six-locales.test.js`.

## 7. Points d'attention / risques

- **Raccourcis non interceptables** : Ctrl+W (ancien réflexe « avancer » en tirant) ferme
  l'onglet, Ctrl+Tab change d'onglet, Alt+Maj change la disposition clavier sous Windows,
  Ctrl+flèches change de bureau sous macOS. Le navigateur/l'OS les garde : on ne les bloque
  pas et on ne les documente pas comme touches de jeu.
- **macOS** : Alt = Option (fonctionne) ; Ctrl+clic = clic droit (sans effet, tir souris =
  clic gauche).
- Alt+←/→ empêché dans toute la vue FPS, même en pause : le bouton Précédent du navigateur
  reste disponible.
- Espace neutralisée pendant la partie dans les deux versions : changement léger pour Fuite,
  justifié par le focus sur « Retour au choix de labyrinthe ».
- T2 retirera ensuite les lignes `fps.help*` : T1 les met quand même à jour (affichées jusque-là).
- T7 ajoutera une bascule tactile de pas de côté : elle pourra réutiliser `STRAFE_MOD`.

## 8. Questions ouvertes

Aucune bloquante.
