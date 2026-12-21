# Tir temporisé par difficulté (Chasse) — T6

Item T6 de `docs/todolist-commandes-doom.md`. Vagues et périmètres :
`docs/design/todolist-commandes-doom-vagues.md`.

## 1. Résumé
En Chasse, le délai entre deux tirs dépend de la difficulté : **Facile 0,3 s, Normal 0,7 s,
Cauchemar 1,3 s** (décision utilisateur, plafond 2 s). Au tir, une petite barre rouge apparaît
en haut, au centre de la zone de jeu. Elle est pleine puis se vide sur la durée du délai. Elle
disparaît une fois vide. Tant qu'elle n'est pas vide, le tir est impossible.

- **Dans le périmètre** : délai par difficulté, fonction pure de remplissage, barre DOM, câblage
  dans `main.js`.
- **Hors périmètre** : la Fuite (aucun tir, aucune barre), le replay (la barre n'est pas
  enregistrée), le son, les sous-titres, les textes i18n, le bouton tactile (T7 suit la règle).

## 2. Impact architecture
Aucune nouvelle couche ni nouveau fichier source. Fichiers touchés :
- `src/game/difficulty.js` : nouveau champ `fireCooldown` par niveau.
- `src/game/projectile.js` : `SHOT.cooldown` est **supprimé**. Le délai n'est plus une constante
  du tir. Pas de constante morte.
- `src/game/shooter-round.js` : l'étape 3 lit `round.settings.fireCooldown`. Nouvelle fonction
  pure `fireCooldownFraction`.
- `src/index.html`, `src/styles.css` : élément `#fire-cooldown`.
- `src/main.js` : fonction `renderFireCooldown()`.

Pas de migration : aucune donnée persistée ne change. Le cookie des scores n'est pas concerné,
car la Chasse n'a pas de score. Le lien partagé porte déjà `d`.

## 3. Modèle de données
### 3.1 `difficulty.js`
`level(monster, fogDistance, running, fireCooldown)` ajoute `fireCooldown` (secondes) au niveau
gelé. Les clés d'un niveau deviennent `fireCooldown`, `fogDistance`, `monster`, `monsterRunning`.

| Niveau | `fireCooldown` |
|---|---|
| `easy` | 0.3 |
| `normal` | 0.7 |
| `nightmare` | 1.3 |

Invariant documenté en en-tête : `0 < easy < normal < nightmare <= 2`. La Fuite ignore ce champ.
Placé ici, et non dans `SHOT`, parce que `createShooterRound` garde déjà `settings` (référence
gelée) dans la manche. On n'ajoute ni argument ni champ à la manche.

### 3.2 `shooter-round.js`
- Étape 3 (et commentaire d'en-tête du module) : après un tir, `fireCooldown =
  round.settings.fireCooldown` (au lieu de `SHOT.cooldown`). Le reste ne change pas : la
  décroissance a lieu avant le test, le tir est refusé si `fireCooldown > 0` ou si
  `maxProjectiles` est atteint.
- `assertShooterRound` exige en plus que `round.settings.fireCooldown` soit un nombre fini > 0.
  Sans cela, le calcul de la fraction ou du délai pourrait rendre `NaN`.
- Nouvelle fonction exportée :
  ```js
  /**
   * Part restante du délai de tir, pour la barre : 0 si la manche est finie, sinon
   * clamp(round.fireCooldown / round.settings.fireCooldown, 0, 1).
   * @param {ShooterRound} round
   * @returns {number} 0..1 (1 juste après un tir, 0 = tir possible)
   * @throws {TypeError} manche mal formée
   */
  export function fireCooldownFraction(round)
  ```

## 4. Interface utilisateur
### 4.1 Élément
Dans `#maze-stage`, juste après `#kill-counter` :
`<div id="fire-cooldown" class="fire-cooldown" aria-hidden="true" hidden></div>`.
Un seul élément, sans enfant. La barre se vide par `style.transform = scaleX(f)`, avec
`transform-origin: left`.

**DOM plutôt que canvas** : l'élément suit le modèle de `#kill-counter`. Le raycaster et
l'automap ne bougent pas. On évite aussi le coût d'un redessin, et la barre reste au-dessus du
voile de pause.

### 4.2 Style (`styles.css`)
- `position: absolute`, `top: 12px`, centré (`left: 50%` et `translate` / `margin-left`
  négatif), `width: 120px`, `height: 6px`, `border-radius: 3px`.
- Couleur : rouge franc lisible sur la palette sombre (ex. `#d32f2f`), avec un fin contour sombre
  semi-opaque pour rester visible sur un plafond clair.
- `z-index: 1`, `pointer-events: none`.
- **Aucune `transition` CSS** : la valeur change à chaque image, une transition la retarderait.
- Ni la barre ni le compteur ne se chevauchent : la barre est au centre, le compteur en haut à
  droite. Vérifier que les sous-titres, que T3 place hors de `#maze-stage`, ne la masquent pas.

### 4.3 Câblage (`main.js`)
- `const fireCooldownBar = document.getElementById('fire-cooldown');` à côté de `killCounter`.
  Le garde-fou `null` est le même que pour `renderKillCounter`, car les DOM factices des tests
  fonctionnels ne listent pas tous les id.
- `renderFireCooldown()` : la barre est visible **si et seulement si** toutes les conditions
  suivantes sont vraies :
  - `viewMode === VIEW_FPS` ;
  - `currentScreen === SCREEN.PLAY` ;
  - `isShooterRound(round)` ;
  - la manche n'est pas finie ;
  - `fireCooldownFraction(round) > 0`.

  Sinon : `hidden = true`. Quand la barre est visible, `transform = scaleX(f)`.
- Appels : à la fin de `updateShooterFrame` (chaque image), puis aux endroits où
  `renderKillCounter()` est appelé (nouvelle manche, entrée et sortie de la vue FPS, replay,
  retour du replay, fin de manche). La barre est donc masquée sur l'écran de fin et en replay.

### 4.4 Comportements
- **Touche ou clic maintenu** (`isFireHeld`) : le tir repart à la première image où le délai
  atteint 0. La barre se remplit donc aussitôt. La rafale suit la cadence de la difficulté.
- **Appui pendant que la barre se vide** : ignoré et **jamais mis en file d'attente**.
  `fireQueued` est consommé puis remis à `false` à l'image suivante (comportement actuel). Le
  joueur doit appuyer de nouveau, ou maintenir.
- **Pause** (P, perte du focus, page cachée) : la boucle s'arrête, donc `fireCooldown` est figé.
  La barre reste affichée à son niveau sous l'écran de pause. À la reprise, le premier `dt` vaut
  0 : la durée de la pause ne vide pas la barre. Le blur remet `fireHeld` à `false` (existant).
- **Victoire** : l'étape 2 sort avant l'étape 3, donc le délai ne décroît plus. La barre est
  masquée par la fin de manche.
- **Fuite** : barre toujours masquée.

### 4.5 Accessibilité
Barre purement visuelle, avec `aria-hidden="true"`. Aucune annonce : une annonce toutes les
0,3 s saturerait le lecteur d'écran. L'absence de tir pendant le délai est perceptible par
l'absence du son de tir et de son sous-titre. Il n'y a ni nouveau son ni nouveau sous-titre.

## 5. Ressources utilisateur
**Aucun nouveau texte.** Les fichiers `src/i18n/*.js` restent inchangés, malgré leur présence
dans le périmètre des vagues.

## 6. Plan de tests
Unitaires :
- `difficulty.test.js` :
  - les clés d'un niveau incluent `fireCooldown` (mettre à jour l'assertion de la ligne 52) ;
  - valeurs exactes 0.3, 0.7 et 1.3 ;
  - ordre strict `easy < normal < nightmare`, et tout délai dans `]0, 2]` ;
  - gel profond conservé.
- `projectile.test.js` : le `deepEqual` de `SHOT` (ligne 22) n'a plus de `cooldown`.
- `shooter-round.test.js` :
  - après un tir, `fireCooldown === settings.fireCooldown` pour chaque difficulté ;
  - cadence en tir maintenu : avec `dt = 1/16` sur `normal`, tirs aux images 0, 12 et 24
    (0,7 s arrondi à l'image suivante, soit 0,75 s). Adapter les attentes `[0, 8, 16]` et
    `[0, 9]` actuelles ;
  - en `easy`, la cadence est plus rapide qu'en `nightmare` sur 3 s ;
  - un appui isolé pendant le délai est refusé et ne tire pas plus tard sans nouvel appui ;
  - `fireCooldownFraction` vaut :
    - 0 sur une manche neuve ;
    - 1 juste après un tir ;
    - environ 0,5 à mi-délai ;
    - 0 une fois le délai écoulé ;
    - 0 sur une manche finie ;
    - borné à [0, 1] pour une manche forgée avec `fireCooldown` supérieur au réglage ;
  - `fireCooldownFraction` lève `TypeError` pour une manche mal formée ou un
    `settings.fireCooldown` absent, nul ou `NaN` ;
  - non-régression : `maxProjectiles` est toujours respecté.
- `security-shooter.test.js` (ligne 137) : la cadence est bornée par
  `settings.fireCooldown`, et non plus par `SHOT.cooldown`. **Hors du périmètre de tests T6 listé :
  à ajouter au périmètre** (voir §7).

Fonctionnels (`fps-shooter.test.js`, `security-shooter-wiring.test.js`, DOM factice) :
- ajouter `fire-cooldown` à `ELEMENT_IDS` et à `HIDDEN_AT_LOAD` ;
- en Chasse, après un tir, `#fire-cooldown` est visible ; il est masqué une fois le délai écoulé ;
- l'élément est masqué : en Fuite, sur l'écran de fin, en replay, en vue de dessus ;
- pendant la pause, la barre reste visible et sa valeur ne change pas ;
- aucune écriture HTML : seuls `hidden` et `style.transform` changent.

## 6 bis. Critères visuels
Partie : `?seed=12345&w=15&h=15&d=nightmare&v=shooter&m=1`. Entrer en FPS, cliquer dans la vue,
puis tirer (touche de tir après T1, ou clic gauche). La barre est en HTML : juger sur le
`screenshot`, pas sur la capture du canvas.
- **V1** — juste avant le tir : aucune barre rouge en haut de la vue.
- **V2** — juste après le tir (< 0,3 s) : barre rouge horizontale, fine, centrée en haut de la
  vue, presque pleine. Elle est nettement visible sur le fond sombre.
- **V3** — environ 0,7 s après le tir : barre plus courte, vide environ à moitié depuis la
  droite. L'ancrage reste à gauche.
- **V4** — 1,5 s après le tir : plus de barre.
- **V5** — après un tir, avec le compteur de tués visible : la barre et le compteur ne se
  chevauchent pas, et aucun sous-titre ne recouvre la barre.
- **V6** — tir puis P aussitôt : la barre est visible, partiellement remplie, avec l'écran de
  pause.
- **V7** — même graine en Fuite (sans `v`), après un appui sur la touche de tir : aucune barre.

## 7. Points d'attention / risques
- **Périmètre de tests** : `tests/unit/security-shooter.test.js` utilise `SHOT.cooldown`. Il
  casse si on supprime la constante. `lead-tech` doit l'ajouter au périmètre de T6.
- **Grep obligatoire** de `SHOT.cooldown`, `cooldown: 0.5`, `[0, 8, 16]` et `[0, 9]` dans
  `tests/` et `docs/`.
- **Doc** : mettre à jour la mention de cadence dans `docs/agents/architecture.md` s'il y en a
  une (0,5 s). Dans `AGENTS.md`, rien à changer : le résumé ne cite pas la cadence.
- **Équilibrage** : en Cauchemar, 1,3 s entre deux tirs contre 5 monstres plus rapides est
  sévère. C'est le choix assumé de l'utilisateur.
- **Granularité** : le délai effectif est arrondi à l'image suivante (au plus 1/60 s de plus).
  C'est sans effet visible.
- **Capture `visual-qa`** : le délai est court. Enchaîner tir et `screenshot` dans un seul
  `browser_batch` ; Cauchemar (1,3 s) laisse la marge nécessaire.
- **Dépendance** : T7 (bouton tactile de tir) suit cette règle sans code de plus, car le tir
  tactile passe par `isFireHeld` et `fireQueued`.

## 8. Questions ouvertes
Aucune.
