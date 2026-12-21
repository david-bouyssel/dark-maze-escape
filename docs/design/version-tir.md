# Version « Chasse » (tir) à côté de la version « Fuite »

> Cadence de tir remplacée par docs/design/tir-temporisation.md

Plan de conception, workflow "new func". Les décisions de cadrage de l'utilisateur (8 réponses)
sont reprises telles quelles ; ce document les traduit en architecture, sans les rediscuter.

## 1. Résumé et périmètre

Un nouvel écran **choix de la version** s'ouvre au chargement. Il propose deux versions :

- **Fuite** : le jeu actuel, sans changement de règle. Son écran titre, ses scores et ses
  règles restent les mêmes. Une graine donne le même labyrinthe, la même sortie et le même
  monstre qu'avant.
- **Chasse** (nouvelle) : même interface (écran titre, écran de choix du labyrinthe, vue FPS,
  pause, carte, replay). En plus :
  - on choisit de 1 à 5 monstres (champ du formulaire, visible seulement en Chasse, 1 par
    défaut) ;
  - on tire des boules : Espace, clic gauche quand la souris est capturée, bouton tactile
    « Tirer ». Le tir est illimité, à raison d'une boule toutes les 0,5 s au plus ;
  - une boule avance en ligne droite et disparaît contre un mur. Si elle touche un monstre,
    il explose. 2 s plus tard, il réapparaît sur une case éloignée du joueur ;
  - un compteur de monstres tués s'affiche pendant la partie et sur l'écran de fin ;
  - trois nouveaux sons Web Audio synthétisés (tir, explosion, réapparition), sous-titrés.

La fin de partie est la même qu'en Fuite : la sortie donne la victoire, le contact d'un
monstre donne la défaite.

**Dans le périmètre** : écran de version ; écran titre partagé et paramétré par la version ;
champ « Monstres » ; manche Chasse (N monstres, boules, explosions, réapparitions,
compteur) ; sons, sous-titres, HUD, bilan ; replay enrichi (N monstres et explosions) ; lien
de partage `v` et `m` ; 6 langues ; règles du jeu propres à la Chasse.

**Hors périmètre** :
- pas de score calculé ni stocké en Chasse : le cookie et le top 5 restent ceux de la Fuite,
  au même format v1 ;
- pas de munitions, de vie, de dégâts de zone ni d'arme alternative ;
- pas de monstres sur l'automap ;
- la version choisie n'est pas mémorisée : aucun stockage, retour au choix de version à
  chaque rechargement.

## 2. Impact architecture

Principe directeur : **la Fuite ne change pas de code de manche**. `src/game/round.js`, le
contrat de `round.monster` et les ~260 usages dans les tests restent intacts. La Chasse a
sa propre manche pure. `main.js` choisit la manche à créer et à faire avancer selon la
version.

| Couche | Fichier | Nature |
|---|---|---|
| game | `src/game/game-variant.js` (**nouveau**, pur, n'importe rien) | `GAME_VARIANT`, `GAME_VARIANT_IDS`, `isGameVariant`, `MONSTER_COUNT` (min 1, max 5, défaut 1), `isMonsterCount` |
| game | `src/game/projectile.js` (**nouveau**, pur, n'importe que `../maze/grid.js`) | `SHOT`, `createProjectile`, `stepProjectiles` (déplacement en sous-pas, mur, touche) |
| game | `src/game/shooter-round.js` (**nouveau**, pur) | `SHOOTER`, `SHOOTER_EVENT`, `createShooterRound`, `stepShooterRound`, `isShooterRoundOver`, `shooterRoundDanger`, `liveMonsters`, `monsterSeedFor` |
| game | `src/game/monster.js` | + `placement.avoid` (tuiles exclues des candidats) ; + `createMonsterAt` (monstre neuf sur une tuile donnée) |
| game | `src/game/screens.js` | + `SCREEN.VERSION` et ses transitions |
| game | `src/game/share-link.js` | + paramètres `v` (version) et `m` (nombre de monstres) |
| game | `src/game/input.js` | + `ACTION.FIRE`, `Space` -> `FIRE` |
| game | `src/game/touch-input.js` | + `ACTION.FIRE` dans `TOUCH_ACTIONS` (action maintenue) |
| game | `src/game/replay.js` | foulée variable (N monstres), explosions enregistrées |
| render | `src/render/shot-sprite.js` (**nouveau**, pur) | `generateShotSprite` (boule lumineuse RGBA), `SHOT_SPRITE_KIND` |
| render | `src/render/explosion-sprite.js` (**nouveau**, pur, n'importe au plus `../maze/random.js`) | `generateExplosionFrames` (4 images RGBA), `explosionFrameSprite` |
| render | `src/render/sprites.js` | option par sprite `elevation` (hauteur au-dessus du sol) et `emissive` propagée |
| render | `src/render/fps-renderer.js` | sprite `emissive` : brouillard × `EXIT_FOG_SCALE` (comme la porte de sortie) |
| render | `src/render/canvas-renderer.js` | option `replay` : `monsters` (liste) et `explosions` |
| render | `src/render/palette.js` | teintes `shotCore`, `shotGlow`, `explosionCore`, `explosionMid`, `explosionEdge`, `replayExplosion` |
| audio | `src/audio/shooter-sounds.js` (**nouveau**, pur, n'importe au plus `./bong.js`) | `SHOT_SOUND`, `EXPLOSION_SOUND`, `RESPAWN_SOUND`, synthèses, `*Schedule`, `*Gain`, types d'événements recopiés |
| audio | `src/audio/monster-audio.js` | + `playShot`, `playExplosion(gain, pan)`, `playRespawn(gain, pan)` |
| audio | `src/audio/sound-captions.js` | + types `shot`, `explosion`, `respawn` ; `CAPTION.maxLines` 3 -> 4 |
| UI | `src/index.html`, `src/styles.css` | écran de version, bouton « Changer de version », champ « Monstres », compteur HUD, ligne du bilan, bouton tactile, aide et règles Chasse |
| UI | `src/main.js` | `currentVariant`, `currentMonsterCount`, aiguillage de manche, tir (clavier, souris, tactile), sons, HUD, replay |
| i18n | `src/i18n/{fr,en,es,it,de,pt}.js` | nouvelles clés (§5) |
| docs | `AGENTS.md`, `docs/agents/architecture.md`, `testing.md`, `decisions.md` | écran initial, nouveaux modules, contrats de graine, mise en route visual-qa |

Règles de dépendance : celles de `architecture.md`. Ajouts à inscrire dans le tableau des
couches :
- `shooter-round.js` n'importe que `./player.js`, `./movement.js`, `./mouse-look.js`,
  `./monster.js`, `./projectile.js`, `./pathfinding.js`, `./game-state.js`,
  `./round-stats.js`, `./difficulty.js`, `./danger.js`, `./game-variant.js` et
  `../maze/random.js` ;
- `projectile.js` n'importe que `../maze/grid.js` ;
- `game-variant.js` n'importe rien.

`render/` et `audio/` n'importent toujours pas `src/game/`. Les identifiants d'événements
sont recopiés en constantes, comme `TURN_EVENT_TYPE`.

Aucun nouveau stockage. Aucun réseau. Aucun fichier image ni son. Aucune dépendance.

## 3. Modèle de données

### 3.1 Version et nombre de monstres (`game-variant.js`)

```js
export const GAME_VARIANT = Object.freeze({ ESCAPE: 'escape', SHOOTER: 'shooter' });
export const GAME_VARIANT_IDS = Object.freeze(['escape', 'shooter']);
export const MONSTER_COUNT = Object.freeze({ min: 1, max: 5, default: 1 });
/** Liste blanche ; noms de prototype refusés ; jamais d'exception. */
export function isGameVariant(value): boolean
/** Entier de MONSTER_COUNT.min à MONSTER_COUNT.max (type number) ; jamais d'exception. */
export function isMonsterCount(value): boolean
```

Les identifiants `escape` et `shooter` entrent dans le contrat des liens partagés : les
renommer casse les liens existants.

### 3.2 Monstres multiples, déterministes par graine (`monster.js`, `shooter-round.js`)

- `createMonster(grid, seed, placement, options)` : `placement.avoid` est un tableau
  facultatif de `{ tx, ty }` entiers (sinon `TypeError`). Ces tuiles sont retirées de la
  première liste de candidats. Si la liste devient vide, `avoid` est ignoré et le repli
  actuel s'applique. **Sans `avoid`, les candidats, les tirages et le résultat sont
  identiques à aujourd'hui** : une graine partagée donne le même monstre en Fuite.
- `monsterSeedFor(seed, index)` (dans `shooter-round.js`, exporté pour les tests) :
  - `index === 0` -> `seed` ;
  - sinon `(seed ^ Math.imul(index, 0x9E3779B9)) >>> 0`.
- Monstre `i` de la Chasse = `createMonster(grid, monsterSeedFor(seed, i), { exit, avoid })`.
  `avoid` contient les tuiles des monstres `0..i-1`. Le monstre 0 de la Chasse est donc
  celui de la Fuite pour la même graine.
- `createMonsterAt(grid, tx, ty, rngState, options)` crée un état neuf sur une tuile de sol
  donnée : centre de la tuile, `WANDER`, `heading` null, `graceRemaining =
  options.graceDuration ?? MONSTER.graceDuration`, `pathDistance` reçu dans `options` ou
  `Infinity`. `TypeError` ou `RangeError` comme `createMonster` (tuile mur, `rngState` hors
  uint32). Il réutilise `makeState`. Aucun BFS.

### 3.3 Boules (`projectile.js`)

```js
export const SHOT = Object.freeze({
  speed: 10,          // tuiles/s (course 4,5)
  cooldown: 0.5,      // s entre deux tirs
  spawnOffset: 0.25,  // tuiles devant le joueur
  hitRadius: 0.45,    // distance boule-monstre qui déclenche l'explosion
  maxLifetime: 3,     // s, garde-fou (portée 30 tuiles)
  maxSubstep: 0.2,    // tuiles par sous-pas (pas de traversée de mur)
  maxProjectiles: 8,  // au-delà, le tir est refusé
  worldSize: 0.22,    // taille du sprite
});
/** Boule gelée { x, y, dx, dy, age } partant de player + (cos, sin) * spawnOffset. */
export function createProjectile(player): Projectile
/**
 * Avance chaque boule par sous-pas de maxSubstep au plus. Une boule s'arrête :
 * - dès qu'un sous-pas la met dans une tuile mur (isWallTile(floor(x), floor(y))) ;
 * - à age >= maxLifetime ;
 * - au premier monstre (ordre des emplacements) dont la distance au segment du sous-pas
 *   est <= hitRadius.
 * @param projectiles  liste gelée
 * @param targets  [{ slot, x, y }] des monstres vivants
 * @returns gelé { projectiles, hits: [{ slot, x, y }], walls: [{ x, y }] }
 *   un monstre est touché au plus une fois par pas ; dt borné à MOVEMENT.maxDt
 */
export function stepProjectiles(projectiles, dt, grid, targets)
```

Une boule née dans un mur (joueur collé à un mur) disparaît au premier pas. Le tir a quand
même lieu : son et sous-titre.

### 3.4 Manche Chasse (`shooter-round.js`)

```js
export const SHOOTER = Object.freeze({
  respawnDelay: 2,         // s entre l'explosion et la réapparition
  respawnGrace: 1,         // s d'immobilité du monstre réapparu
  respawnMinFraction: 0.5, // case à >= ceil(0.5 * distance max) du joueur
  explosionDuration: 0.6,  // s d'animation
});
export const SHOOTER_EVENT = Object.freeze({ SHOT: 'shot', EXPLOSION: 'explosion', RESPAWN: 'respawn' });
export const RESPAWN_SEED_SALT = 0xC2B2AE35;
```

`ShooterRound` est un objet gelé :

```
{ variant: 'shooter', grid, exit, settings, player, state, time, stats,
  slots: [ { monster: MonsterState | null, respawnRemaining: number } ] (N gelés),
  projectiles: [Projectile], explosions: [{ x, y, age }],
  kills: number, fireCooldown: number, respawnRngState: uint32 }
```

`createShooterRound({ grid, seed, exit, difficulty, monsterCount })` :
- `monsterCount` est validé par `isMonsterCount` (sinon `RangeError`) ;
- les monstres sont créés comme au §3.2, avec `settings.monster` en `options` ;
- `respawnRngState = (seed ^ RESPAWN_SEED_SALT) >>> 0` ;
- `kills` et `fireCooldown` valent 0.

`stepShooterRound(round, intent, dt, turn, fire)` renvoie un objet gelé
`{ round, events, monsterStepped, ended, running }`, de même forme que `stepRound`. Ordre
d'une image (contrat, à mettre en en-tête du module) :
1. Manche finie : même référence, `events` vide.
2. `time += dt`, `applyMouseTurn`, `stepPlayer`, `running`, `advanceStats`,
   `checkVictory`. Victoire : on s'arrête là, comme en Fuite.
3. `fireCooldown = max(0, fireCooldown - dt)`. Si les trois conditions sont vraies, une
   boule est créée, `fireCooldown = SHOT.cooldown` et l'événement `SHOT { x, y }` (position
   du joueur) est émis :
   - `fire === true` ;
   - `fireCooldown === 0` ;
   - il y a moins de `maxProjectiles` boules.
4. Chaque monstre vivant fait `stepMonster` avec `running ? monsterRunning : monster`. Ses
   événements (`TURN`, `HUNT`, `SPOT`, avec `x` et `y`) sont concaténés dans l'ordre des
   emplacements.
5. `stepProjectiles` contre les monstres vivants, à leur position de fin d'étape 4. Pour
   chaque touche :
   - l'emplacement passe à `monster: null` et `respawnRemaining: SHOOTER.respawnDelay` ;
   - `kills += 1` ;
   - une explosion `{ x, y, age: 0 }` est ajoutée ;
   - l'événement `EXPLOSION { x, y, pathDistance }` est émis (`pathDistance` = celle du
     monstre détruit).
6. Les explosions vieillissent de `dt` et sont retirées à `explosionDuration`.
7. Réapparitions : chaque emplacement vide avec `respawnRemaining > 0` décroît de `dt`. À 0,
   le monstre réapparaît (§3.5) et l'événement `RESPAWN { x, y, pathDistance }` est émis. Un
   emplacement vidé à l'étape 5 de cette image ne décroît pas encore.
8. Défaite si `isCatching` est vrai pour au moins un monstre vivant. Un monstre détruit
   dans la même image ne compte pas : **la touche passe avant le contact**. La sortie passe
   avant tout (étape 2).

`monsterStepped` vaut vrai si l'étape 4 a eu lieu. `events` est la liste gelée de tous les
événements de l'image.

Autres fonctions :
- `isShooterRoundOver(round)` ;
- `shooterRoundDanger(round)` : 0 en fin de manche, sinon le maximum de
  `dangerLevel(pathDistance)` sur les monstres vivants hors grâce (0 s'il n'y en a aucun) ;
- `liveMonsters(round)` : `[{ slot, monster }]` gelé, utilisé par le rendu, le son et le
  replay.

Validation par `assertShooterRound` (`TypeError`), même style que `assertRound`.

### 3.5 Réapparition déterministe

Une réapparition coûte un BFS, `tileDistances` depuis la tuile du joueur (`tileAt`). Il y en
a au plus une par mort, jamais une par image.
1. Candidats : tuiles (impair, impair) atteintes, hors sortie, hors tuile d'un monstre
   vivant, avec `d >= ceil(respawnMinFraction * dMax)`. `dMax` est la plus grande distance
   d'une tuile (impair, impair) au joueur. Les candidats sont triés par index croissant.
2. Repli : toute tuile atteinte (impair, impair) autre que celle du joueur.
3. Tirage : `r = createRng(respawnRngState)`, `index = randomInt(r, n)`,
   `rngState = randomInt(r, MAX_SEED + 1)`, puis `respawnRngState = randomInt(r, MAX_SEED + 1)`.
4. `createMonsterAt(grid, tx, ty, rngState, { ...settings.monster, graceDuration:
   SHOOTER.respawnGrace, pathDistance: d })`.

Mêmes gestes avec la même graine : mêmes réapparitions. Le résultat dépend de la position du
joueur, donc il n'y a pas de position fixe par graine. Contrat de graine de la Chasse :
`monsterSeedFor`, `RESPAWN_SEED_SALT`, l'ordre des tirages ci-dessus et l'ordre des
emplacements.

### 3.6 Coût

5 monstres en traque font environ 5 × 3,4 = 17 BFS/s. Sur un 64 × 64 (16 641 tuiles), c'est
de l'ordre de quelques ms par seconde : acceptable, et toujours jamais un BFS par image et
par monstre. Il faut y ajouter un BFS par réapparition. `hasLineOfSight` tourne une fois par
monstre et par image (bon marché). Les boules ne font aucun BFS. Le rendu adaptatif
(`render-quality.js`) absorbe le surcoût des sprites (au plus 5 monstres, 8 boules et
5 explosions).

### 3.7 Replay (`replay.js`)

- `createReplayRecording({ monsterSlots = 1, ... })` : la foulée vaut
  `3 + 2 * monsterSlots`. Avec 1, elle vaut 5 : la Fuite est inchangée. `REPLAY.stride`
  reste exporté (5) ; l'enregistrement porte son champ `stride`.
- `recordReplaySample(recording, elapsed, player, monsters)` : `monsters` est un objet
  `{ x, y }` (Fuite, comme aujourd'hui) ou un tableau de longueur `monsterSlots` dont chaque
  élément est `{ x, y }` ou `null`. Un `null` est écrit `NaN` (emplacement vide).
- `recordReplayExplosion(recording, elapsed, x, y)` : ajoute à `recording.explosions`. Au
  plus `REPLAY.maxExplosions = 256` explosions ; au-delà, elles sont ignorées. La compaction
  ne touche pas aux explosions.
- `finishReplay` copie `stride`, `monsterSlots` et les explosions (gelés).
- `replaySampleAt` renvoie en plus `monsters` (tableau, `null` si absent). `monster` reste
  égal à `monsters[0]`. Interpolation d'un monstre entre deux échantillons :
  - les deux sont finis et à moins de 2 tuiles l'un de l'autre : interpolation linéaire ;
  - sinon : valeur de l'échantillon le plus proche (`null` si `NaN`). Pas de glissement à
    travers les murs lors d'une réapparition.
- `replayExplosionsAt(replay, t)` : `[{ x, y, age }]` des explosions avec
  `0 <= t - time < REPLAY.explosionDuration` (0,6 s).

### 3.8 Lien de partage (`share-link.js`)

- `SHARE_PARAM` gagne `variant: 'v'` et `monsters: 'm'` (dans `KNOWN_PARAMS`).
- `parseShareParams(search, { difficulties, variants })`. Le résultat valide gagne
  `variant` (chaîne ou `null`) et `monsterCount` (entier ou `null`). Règles :
  - `v` absent ou vide : `variant = null`, ce qui veut dire Fuite ;
  - `v` hors de `variants` : `invalid('variant')` ;
  - `m` présent (même vide) avec une version autre que `shooter` : `invalid('monsters')` ;
  - `m` avec `v=shooter` : `parseNonNegativeInteger`, puis bornes de `MONSTER_COUNT`
    passées en option `monsterCount: { min, max }`, sinon `invalid('monsters')` ;
  - ordre des raisons : `malformed`, `size`, `seed`, `difficulty`, `variant`, `monsters`.
- `buildShareUrl(base, { ..., variant, monsterCount })` :
  - Fuite ou `null` : ni `v` ni `m`. Les liens actuels restent identiques ;
  - Chasse : `v=shooter&m=<n>`, `m` toujours présent ;
  - `RangeError` si `m` est hors bornes en Chasse.
- `share-link.js` n'importe pas `game-variant.js` : bornes et listes blanches arrivent en
  options, comme `difficulties`.

### 3.9 Écrans (`screens.js`)

`SCREEN.VERSION = 'version'`. Transitions :
- `VERSION -> [TITLE]` ;
- `TITLE -> [SETUP, SCORES, RULES, VERSION]`.

Les autres transitions ne changent pas. La version courante vit dans `main.js`
(`currentVariant`), pas dans `screens.js`.

## 4. Interface utilisateur

### 4.1 Parcours

```
chargement sans lien  -> VERSION
VERSION « Fuite »     -> TITLE (version Fuite, écran actuel)
VERSION « Chasse »    -> TITLE (version Chasse)
TITLE « Changer de version » -> VERSION
lien partagé (valide ou non) -> SETUP, version du lien (Fuite si absente ou lien invalide)
```

- **Écran de version** `#version-screen`, section `.screen`, avant `#title-screen` :
  - `h1` `app.title`, puis la phrase `version.prompt` ;
  - deux grands boutons empilés sur mobile, côte à côte au-delà de 600 px. Chacun contient
    un titre (`version.escape`, `version.shooter`) et une ligne de description
    (`version.escapeDetail`, `version.shooterDetail`) ;
  - ids `#version-escape-button`, `#version-shooter-button` ;
  - le focus initial va sur « Fuite » ;
  - le pied de page (drapeaux) reste visible ;
  - pas d'illustration.
- **Écran titre** (même section, paramétré par `applyVariant()`) :
  - Fuite : contenu actuel, plus le bouton `#title-version-button`
    (`title.changeVersion`) ;
  - Chasse : sous-titre `title.taglineShooter`, bouton des scores masqué (`hidden`),
    même illustration ;
  - Échap sur le titre ne fait rien (pas de nouvelle touche).
- **Changer de version** : `currentVariant` change, `round = null`, replay oublié. Le
  labyrinthe courant est gardé : même graine, mêmes champs.
- **Écran de choix (SETUP)** :
  - en Chasse, le sous-titre de `#game-screen` passe à `app.subtitleShooter` ;
  - le champ `.field-monsters` (label `form.monsters`, `<select id="maze-monsters">`
    1..5, 1 sélectionné) n'est visible qu'en Chasse (`hidden` sinon) ;
  - lecture par liste blanche `isMonsterCount(Number(value))`, sinon 1 ;
  - un changement du nombre de monstres en vue de dessus abandonne la manche
    (`round = null`) et réécrit le lien de partage, comme la difficulté ;
  - le bouton « Retour à l'écran titre » ramène au titre de la version courante.
- **Règles** (`#rules-screen`) : en Chasse, une section `#rules-shooter` est affichée
  (`rules.shooterTitle`, `rules.shooterGoal`, `rules.shooterFire`, `rules.shooterRespawn`)
  et la section Score (`rules.scoreTitle`, `rules.score`) est masquée. En Fuite : contenu
  actuel exact.

### 4.2 Vue FPS en Chasse

- **Tir** : `fireRequested = fireHeld || fireQueued`, transmis à `stepShooterRound`, puis
  `fireQueued = false` après le pas.
  - Clavier : `Space` -> `ACTION.FIRE`. `keydown` sans répétition : `fireQueued = true`. La
    touche entre dans `pressedActions` : maintenue, elle tire en continu à la cadence.
  - Souris : `mousedown`, `button === 0`, sur `document`, verrou actif, FPS, partie en
    cours, hors pause : `fireQueued = true` et `fireHeld = true`. `mouseup` (`button 0`) :
    `fireHeld = false`. Le clic qui capture la souris ne tire pas (verrou pas encore actif).
  - Tactile : bouton `data-action="fire"` (`touch.fire` « Tirer », `touch.fireLabel`) dans
    `#touch-pad-actions`, masqué en Fuite. `pressTouch` le maintient. `pointerdown` met
    aussi `fireQueued = true`.
  - `clearHeldActions()` remet `fireHeld` et `fireQueued` à faux.
- **Fuite** : `FIRE` est filtré dans `main.js`. Espace est alors traitée comme une touche
  non liée : ni `preventDefault()` ni ajout au `Set`. Le comportement actuel d'Espace ne
  change pas.
- **Espace et focus** : en FPS, le focus est sur `#fps-exit-button`. En Chasse, partie en
  cours et hors pause, `preventDefault()` est appelé sur `keydown` **et** sur `keyup`
  d'Espace, sinon Espace « clique » le bouton de sortie. C'est une exception documentée à
  la règle « `keyup` sans `preventDefault` » ; l'action est retirée du `Set` comme
  d'habitude. Partie finie, pause ou écran de fin : Espace n'est pas traitée et active les
  boutons normalement.
- **Animation de victoire** : Espace, touche liée, la saute comme les autres touches.
- **Rendu** (`drawFpsFrame`) :
  - sprites des monstres vivants (`monsterFrameSprite` chacun) ;
  - boules : `{ x, y, kind: 'shot', worldSize: SHOT.worldSize, elevation: 0.5 -
    worldSize / 2, emissive: true }` ;
  - explosions : `explosionFrameSprite({ x, y, age }, SHOOTER.explosionDuration)` donne
    `{ x, y, kind: 'explosion-<k>', worldSize: 0.9, elevation: 0.05, emissive: true }`,
    avec `k` de 0 à 3 selon `age` ;
  - images créées au démarrage, comme celles du monstre ;
  - `danger: shooterRoundDanger(round)`.
- **Sprites** : `projectSprites` accepte `sprite.elevation` (tuiles, >= 0, défaut 0) :
  `bottom = horizon + viewHeight * (0.5 - elevation) / depth`. Sans `elevation`, le résultat
  est identique à aujourd'hui. `emissive` est recopié tel quel. `drawSprite` multiplie le
  brouillard par `EXIT_FOG_SCALE` si `emissive`.
- **Apparence** :
  - boule : disque blanc bleuté au centre, halo cyan dégradé vers l'alpha 0 ;
  - explosion : 4 images. Une boule orange-jaune grossit, puis devient un anneau rouge
    sombre et des éclats qui s'éteignent. Motif fixe : générateur de graine constante.
- **HUD** : `<p id="kill-counter" class="kill-counter" aria-hidden="true" hidden>` dans
  `#maze-stage`, en haut à droite, par-dessus le canvas.
  - Texte `shooter.kills` (`{count}`), visible en FPS Chasse, y compris en pause et sur
    l'écran de fin ; masqué pendant le replay et en Fuite.
  - Chaque explosion appelle `announce(t('shooter.killAnnouncement', { count }))` via
    `#round-status`.
- **Objectif et aide** : `#fps-goal` prend `fps.goalShooter` en Chasse. Une ligne
  `#fps-help-fire` (`fps.helpFire`) et une ligne tactile `#fps-help-touch-fire`
  (`fps.helpTouchFire`) apparaissent en Chasse seulement.
- **Sons et sous-titres** (en Chasse ; la Fuite garde exactement son code actuel) :
  - pour bong, alerte et cri : un seul lecteur, donc les délais `minInterval` actuels
    s'appliquent déjà à tous les monstres à la fois. On garde l'événement de gain maximal
    (`selectLoudestEvent(events, selectGain)`, nouvelle fonction pure de
    `shooter-sounds.js`) et `pan = stereoPan(player, event)` ;
  - `SHOT` -> `monsterAudio.playShot()`, au centre ;
  - `EXPLOSION` -> `playExplosion(explosionGain(pathDistance), pan)` ;
  - `RESPAWN` -> `playRespawn(RESPAWN_SOUND.gain, pan)` ;
  - `stepCaptions` reçoit tous les événements de l'image.
- **Fin de manche** : comme en Fuite (sluuurp ou fanfare, replay) mais **sans**
  `computeScore`, `insertScore` ni `save`. `#end-score` et `#end-top` restent masqués. Le
  bilan gagne `#end-stat-kills` (`end.statKills`), visible en Chasse seulement. Le message
  de défaite devient `end.lostMessageShooter`.
- **Replay** :
  - `startRound()` crée l'enregistrement avec `monsterSlots = N` ;
  - chaque image : `recordReplaySample(..., slots.map(s => s.monster))` ;
  - chaque explosion : `recordReplayExplosion` ;
  - `drawMaze` reçoit `replay: { player, monsters, trail, explosions }`. Un point rouge par
    monstre présent. Une explosion est dessinée comme un cercle orange (`replayExplosion`)
    dont le rayon grandit et l'alpha baisse sur 0,6 s ;
  - en Fuite, `main.js` passe toujours `monster`. `canvas-renderer` accepte `monster` ou
    `monsters`, et les appels de dessin de la Fuite restent identiques ;
  - légende `replay.legendShooter` en Chasse (mentionne les explosions).
- **`toggleLocale()`** : rafraîchit le compteur, le bilan des tués et les textes de version
  visibles.

### 4.3 Sons synthétisés (`shooter-sounds.js`)

Toutes les voix sont des `SynthVoice` à points d'automation (même forme que
`monster-cries.js`). On n'utilise que oscillateur, gain, biquad et panner. Le bruit est
imité par des oscillateurs inharmoniques, sans `createBuffer`.

| Son | Constante | Synthèse | Gain | Délai mini |
|---|---|---|---|---|
| Tir « pfiou » | `SHOT_SOUND` | `sine` 1400 -> 380 Hz exponentiel + `triangle` ×1,5, attaque 5 ms, 0,18 s | 0,3 fixe, centre | 0,4 s (< cadence 0,5 s) |
| Explosion | `EXPLOSION_SOUND` | 3 voix `sawtooth` ou `square` (110, 157, 231 Hz) qui glissent vers 35-50 Hz, passe-bas 2400 -> 180 Hz, attaque 4 ms, décroissance 0,75 s | `explosionGain(d)` : courbe de `bongGain` ramenée à [0,25 ; 0,7], `Infinity` -> 0,25 | 0,15 s |
| Réapparition | `RESPAWN_SOUND` | `sine` 140 -> 620 Hz sur 0,8 s avec vibrato 7 Hz, plus `triangle` une octave sous, passe-bande 600 Hz, fondu de sortie | 0,3 fixe, pan selon la position | 0,5 s |

`createMonsterAudio` gagne `playShot()`, `playExplosion(gain, pan)` et
`playRespawn(gain, pan)`. Même garde que `playCry` : seulement en `RUNNING`, refus en muet ou
en `FINALE`, délai propre, ne lève jamais. Le sluuurp et la fanfare coupent ces voix comme
les autres. Ces trois méthodes ne sont jamais appelées en Fuite.

Sous-titres : `CAPTION_KIND_KEY` gagne `shot`, `explosion` et `respawn`, avec des cooldowns
égaux aux délais mini. `KIND_SELECTORS` gagne trois sélecteurs : gain fixe > 0 pour un
événement du bon type, `explosionGain` pour l'explosion. Le côté du tir vaut toujours
« devant » (source = joueur). `CAPTION.maxLines` passe à 4 ; c'est sans effet en Fuite, qui
n'a que 3 types.

## 5. Ressources utilisateur

À ajouter dans `fr.js` et `en.js`, puis dans `es.js`, `it.js`, `de.js` et `pt.js`
(traduction par le développeur). Les six fichiers ont les mêmes clés et les mêmes
paramètres `{…}`. Le tutoiement reste celui des textes actuels.

| Clé | fr | en |
|---|---|---|
| `version.prompt` | Choisis ta version du cauchemar | Choose your nightmare |
| `version.escape` | Fuite | Escape |
| `version.escapeDetail` | Trouve la sortie, sème le monstre. Aucune arme. | Find the exit, lose the monster. No weapon. |
| `version.shooter` | Chasse | Hunt |
| `version.shooterDetail` | Trouve la sortie et fais exploser les monstres. Ils reviennent toujours. | Find the exit and blow the monsters up. They always come back. |
| `title.changeVersion` | Changer de version | Change version |
| `title.taglineShooter` | Tire, fais-les exploser, et trouve la sortie. | Shoot, blow them up, and find the exit. |
| `app.subtitleShooter` | Un labyrinthe sombre peuplé de monstres : tire et trouve la sortie | A dark maze full of monsters: shoot and find the exit |
| `form.monsters` | Monstres | Monsters |
| `fps.goalShooter` | Trouve la porte lumineuse de la sortie. Fais exploser les monstres qui te barrent la route ! | Find the glowing exit door. Blow up the monsters in your way! |
| `fps.helpFire` | Tirer : Espace, ou clic gauche une fois la souris capturée | Shoot: Space, or left click once the mouse is captured |
| `fps.helpTouchFire` | « Tirer » lance une boule ; maintiens-le pour tirer en continu. | “Shoot” fires a ball; hold it to keep firing. |
| `touch.fire` | Tirer | Shoot |
| `touch.fireLabel` | Tirer (maintenir pour tirer en continu) | Shoot (hold to keep firing) |
| `shooter.kills` | Monstres tués : {count} | Monsters killed: {count} |
| `shooter.killAnnouncement` | Monstre détruit ({count}) | Monster destroyed ({count}) |
| `end.statKills` | Monstres tués : {value} | Monsters killed: {value} |
| `end.lostMessageShooter` | Un monstre t’a rattrapé avant la sortie. | A monster caught you before the exit. |
| `captions.shot` | [tir] | [shot] |
| `captions.explosion` | [explosion] | [explosion] |
| `captions.respawn` | [un monstre renaît] | [a monster respawns] |
| `replay.legendShooter` | Point clair : toi. Points rouges : les monstres. Cercles orange : explosions. | Light dot: you. Red dots: the monsters. Orange circles: explosions. |
| `rules.shooterTitle` | Version Chasse | Hunt version |
| `rules.shooterGoal` | Même but : atteindre la sortie. Un contact avec un monstre te fait perdre. Tu choisis de 1 à 5 monstres sur l’écran de choix du labyrinthe. | Same goal: reach the exit. Touching a monster makes you lose. Pick 1 to 5 monsters on the maze screen. |
| `rules.shooterFire` | Tire des boules avec Espace, le clic gauche (souris capturée) ou « Tirer » : une toutes les demi-secondes, sans limite. Une boule file droit et s’éteint contre un mur ; un monstre touché explose. | Fire balls with Space, left click (mouse captured) or “Shoot”: one every half second, no limit. A ball flies straight and dies against a wall; a monster hit explodes. |
| `rules.shooterRespawn` | 2 secondes après, le monstre renaît loin de toi. Le compteur garde le nombre de monstres tués, sans score enregistré. | 2 seconds later, the monster respawns far from you. The counter shows how many you killed; no score is saved. |
| `errors.sharedLink` | (inchangé) | (inchangé) |

Le texte de `replay.legend` reste celui de la Fuite. Aucun texte en dur dans `index.html`
ni dans le JS. Le libellé visible de `version.*` passe par `data-i18n` sur des `<span>`
dans les boutons.

## 6. Plan de tests attendu (agent testeur)

Tests unitaires (obligatoires) :
1. **`game-variant.test.js`** :
   - gel des constantes ;
   - `isGameVariant` : liste blanche, `__proto__`, `toString`, non-chaînes ;
   - `isMonsterCount` : 0, 1, 5, 6, 2.5, `'3'`, `NaN`.
2. **`monster.test.js`** (ajouts) :
   - sans `avoid`, même résultat qu'avant pour plusieurs graines (non-régression du
     contrat) ;
   - `avoid` exclut les tuiles ; s'il vide la liste, il est ignoré ; `avoid` mal formé ->
     `TypeError` ;
   - `createMonsterAt` : état, grâce, tuile mur ou `rngState` invalide -> erreur, gel.
3. **`projectile.test.js`** :
   - déplacement de `speed * dt` ;
   - arrêt au premier mur, sans traverser un mur d'une tuile même avec `dt` maximal ;
   - boule née dans un mur retirée ;
   - `maxLifetime` ;
   - touche par distance au segment, y compris un monstre « traversé » dans un sous-pas ;
   - premier emplacement touché seulement ;
   - un monstre touché au plus une fois par pas ;
   - gel, erreurs.
4. **`shooter-round.test.js`** :
   - `createShooterRound` : N monstres, monstre 0 identique à `createRound` (Fuite) pour la
     même graine, tuiles distinctes, déterminisme, `monsterCount` invalide -> `RangeError`,
     gel ;
   - `monsterSeedFor` ;
   - tir : cadence (deux tirs à 0,5 s d'écart, pas avant), `fire` faux -> aucun tir,
     `maxProjectiles`, événement `SHOT` ;
   - touche : emplacement vide, `kills + 1`, `EXPLOSION` avec position, explosion retirée
     après 0,6 s ;
   - réapparition : pas avant 2 s, exactement une fois, événement `RESPAWN`, tuile sol à
     distance >= seuil du joueur, hors sortie et hors autre monstre, grâce
     `respawnGrace`, déterministe (même suite de gestes -> mêmes cases) ;
   - ordre : victoire prioritaire ; touche avant contact (pas de défaite si le monstre en
     contact est détruit dans l'image) ; défaite par n'importe quel monstre vivant ;
   - manche finie -> même référence ;
   - `shooterRoundDanger` (maximum, grâce, fin) ;
   - `liveMonsters` ;
   - pureté et imports (scan statique, comme `round.test.js`).
5. **`share-link.test.js`** (ajouts) :
   - `v` absent -> `variant` null ;
   - `v=shooter` sans `m` ;
   - `m` hors bornes, vide, signé, en double ;
   - `m` sans `v=shooter` -> `invalid('monsters')` ;
   - `v` inconnu ou nom de prototype -> `invalid('variant')` ;
   - ordre des raisons ;
   - `buildShareUrl` : Fuite sans `v` ni `m` (lien identique à l'actuel), Chasse avec
     `v` et `m` ;
   - aller-retour.
6. **`screens.test.js`** : `VERSION` et transitions `VERSION <-> TITLE` ; aucune autre
   transition ajoutée.
7. **`input.test.js` et `touch-input.test.js`** : `Space` -> `FIRE` ; `computeIntent`
   ignore `FIRE` (forme de l'`Intent` inchangée) ; `FIRE` dans `TOUCH_ACTIONS` et maintenu
   par `pressTouch`. Mettre à jour les tests qui listent les liaisons exactes.
8. **`replay.test.js`** (ajouts) :
   - foulée 5 par défaut (Fuite inchangée) ;
   - `monsterSlots = 3` ;
   - `null` -> absent ;
   - pas de glissement au-delà de 2 tuiles ;
   - explosions (plafond 256, fenêtre de 0,6 s, compaction sans effet) ;
   - gel.
9. **`sprites.test.js`** (ajouts) : `elevation` absente -> résultat identique ;
   `elevation` 0,39 -> sprite centré sur l'horizon ; `elevation` invalide -> `RangeError` ;
   `emissive` propagé.
10. **`shot-sprite.test.js` et `explosion-sprite.test.js`** :
    - dimensions, alpha 0 aux coins, centre opaque, déterminisme ;
    - 4 images distinctes ;
    - `explosionFrameSprite` (images selon `age`, gel, erreurs).
11. **`shooter-sounds.test.js`** :
    - gel ;
    - tir aigu descendant ;
    - explosion grave (fin <= 60 Hz) ;
    - réapparition montante ;
    - durées < délais ;
    - `explosionGain` (bornes, `Infinity`) ;
    - `selectLoudestEvent` ;
    - types d'événements égaux à `SHOOTER_EVENT`.
12. **`monster-audio.test.js`** (ajouts, faux `AudioContext`) :
    - `playShot`, `playExplosion` et `playRespawn` conformes aux partitions ;
    - délais propres ;
    - refus en muet et en `FINALE` ;
    - coupés par `playSlurp`, `playVictory` et `suspend` ;
    - pannes absorbées ;
    - aucun `createBuffer`.
13. **`sound-captions.test.js`** (ajouts) : légendes des 3 types, tir « devant »,
    `maxLines` 4, aucun changement pour les événements de la Fuite.
14. **`i18n-locales.test.js`** : parité des nouvelles clés dans les 6 langues (déjà
    générique, vérifier qu'il couvre bien les nouvelles clés).
15. **`canvas-replay.test.js`** : `monsters` -> un arc par monstre présent ; `explosions`
    -> arc orange ; appels de la Fuite identiques à avant.

Tests fonctionnels (le flux utilisateur change) :
16. **`fps-shooter.test.js`** (simulation par `stepShooterRound`) :
    - joueur qui tire face à un monstre dans un couloir -> explosion, `kills` 1, puis
      réapparition loin ;
    - 3 monstres -> manche jouable jusqu'à la sortie (`WON`) ;
    - joueur immobile sans tir -> `LOST` ;
    - « Rejouer » déterministe.
17. **`main.js` sous faux DOM** (adapter les tests existants qui supposent l'écran initial
    TITLE) :
    - chargement sans lien -> `#version-screen` visible ;
    - « Fuite » -> titre avec scores ; « Chasse » -> titre sans scores ;
    - « Changer de version » ;
    - champ Monstres visible seulement en Chasse ;
    - lien `?seed=42&w=8&h=8&v=shooter&m=3` -> SETUP Chasse, 3 sélectionné ;
    - lien Fuite actuel -> SETUP Fuite ;
    - Espace en Fuite sans `preventDefault` ; Espace en Chasse avec `preventDefault` sur
      `keydown` et `keyup` ;
    - clic gauche verrouillé -> tir ;
    - victoire Chasse -> cookie non écrit, `#end-score` masqué, `#end-stat-kills` visible.
18. **`static-server.test.js`** : nouveaux modules servis ; ids `version-screen`,
    `kill-counter`, `maze-monsters` dans `/`.
19. **Sécurité** (pour `testeur-securite`) : paramètres `v` et `m` hostiles (longueur,
    encodages, prototype) ; aucun nouvel accès au stockage ; `textContent` seulement pour
    le compteur et le bilan ; aucun `createBuffer`, `fetch` ni `<audio>`.

## 6 bis. Critères visuels (vague visual-qa)

Serveur et entrées : `docs/agents/testing.md`. Graine fixe 42, 8 × 8. Le serveur visual-qa
doit servir une page qui s'ouvre désormais sur l'écran de version : mettre à jour la
« Mise en route » de `testing.md`.

- **V1** — chargement de `http://127.0.0.1:8765/` sans paramètre : l'écran de version est
  visible, avec le titre du jeu et deux boutons lisibles « Fuite » et « Chasse », chacun
  avec sa description. Aucun canvas vide en arrière-plan.
- **V2** — clic « Fuite » : l'écran titre est identique à l'actuel (illustration pixel art,
  « Nouvelle partie », « Meilleurs scores », « Règles du jeu »), avec en plus « Changer de
  version ».
- **V3** — « Changer de version » puis « Chasse » : l'écran titre montre la phrase de la
  Chasse et **pas** de bouton « Meilleurs scores ».
- **V4** — Chasse, « Nouvelle partie » : le champ « Monstres » (1 par défaut) apparaît
  dans le formulaire, à côté de la difficulté. En Fuite (lien `?seed=42&w=8&h=8`), ce champ
  est absent.
- **V5** — lien `?seed=42&w=8&h=8&v=shooter&m=3`, « Jouer » : la vue FPS n'est pas vide, les
  murs sont visibles, le compteur « Monstres tués : 0 » est en haut à droite du canvas, et
  l'aide montre la ligne « Tirer ».
- **V6** — en FPS Chasse, Espace pressée une fois : une boule lumineuse est visible au
  centre de la vue, à hauteur des yeux (pas au sol), et on reste en FPS (pas de retour à la
  vue de dessus).
- **V7** — tourner vers un monstre visible, puis tirer jusqu'à la touche (au besoin, faire
  venir le monstre ; un `javascript_tool` qui maintient Espace) : capture pendant
  l'explosion, où une gerbe orange et jaune est visible là où était le monstre. Ensuite le
  compteur vaut « Monstres tués : 1 » et une légende « [explosion] » est affichée.
- **V8** — même scène, 2,5 s après V7 : l'emplacement de l'explosion est vide (le monstre ne
  réapparaît pas devant le joueur), et une légende « [un monstre renaît] » est apparue.
- **V9** — se faire attraper : l'écran « Attrapé ! » montre le bilan avec « Monstres tués :
  N » et aucun bloc de score ni top 5.
- **V10** — « Revoir la partie » : la vue de dessus montre plusieurs points rouges (3
  monstres) et, à l'instant d'une explosion, un cercle orange.
- **V11** — viewport 375 × 812, FPS Chasse : le bouton tactile « Tirer » est visible dans
  le pavé d'actions, sans débordement ni défilement horizontal. En Fuite, il est absent.
- **V12** — passer à l'anglais (drapeau) sur l'écran de version : « Escape » et « Hunt »
  remplacent « Fuite » et « Chasse ».

## 7. Points d'attention / risques

- **Ampleur** (réserve du concepteur, pour information) : c'est la plus grosse
  fonctionnalité depuis le monstre. Elle touche une vingtaine de fichiers et `main.js`
  (~1 850 lignes), déjà le point de couplage principal. Recommandation à `lead-tech` :
  3 lots.
  - **A** — logique pure : `game-variant.js`, `projectile.js`, `shooter-round.js`,
    `monster.js`, `replay.js`, `screens.js`, `share-link.js`, `input.js`,
    `touch-input.js`.
  - **B** — rendu et audio : `shot-sprite.js`, `explosion-sprite.js`, `sprites.js`,
    `fps-renderer.js`, `canvas-renderer.js`, `palette.js`, `shooter-sounds.js`,
    `monster-audio.js`, `sound-captions.js`.
  - **C** — intégration : `main.js`, `index.html`, `styles.css`, i18n ×6, docs.

  Le lot C dépend des signatures des §3 et §4, qui sont le contrat inter-lots. Si
  `main.js` grossit trop, isoler le câblage Chasse (tir, HUD, sons) dans des fonctions
  locales bien nommées, plutôt qu'une nouvelle couche.
- **Non-régression de la Fuite** : aucun appel de `round.js` ne change, et la Fuite ne
  passe jamais par `shooter-round.js`. Sont à surveiller : `createMonster` sans `avoid`,
  `REPLAY.stride` 5, `buildShareUrl` sans `v`, les sous-titres, Espace non liée, le cookie.
  Les tests existants doivent passer sans modification, sauf ceux qui supposent l'écran
  initial TITLE ou la liste exacte des liaisons ou des actions tactiles.
- **Écran initial** : les tests fonctionnels sous faux DOM et la mise en route visual-qa
  supposent TITLE au chargement. Ils doivent passer par l'écran de version (ou par un lien
  partagé).
- **Espace et bouton focalisé** : sans `preventDefault` sur `keyup`, Espace active
  `#fps-exit-button` et fait quitter la FPS. Le critère V6 le vérifie.
- **Brouillard** : sans `emissive`, boules et explosions disparaissent dans le noir à
  quelques tuiles, surtout en Cauchemar.
- **Coût** : 5 monstres sur 64 × 64, au plus 17 BFS/s. À vérifier à la main (fluidité). Le
  rendu adaptatif reste la soupape.
- **Équilibrage** : avec 5 monstres en Cauchemar, la partie peut être très dure (vitesse de
  traque 3,4 contre une boule toutes les 0,5 s). Les constantes (`SHOT`, `SHOOTER`) sont
  isolées pour être réglées sans toucher au code.
- **Cacophonie** : les délais du lecteur sont globaux, ce qui limite déjà les sons. Les
  sous-titres passent à 4 lignes ; au-delà, la plus ancienne disparaît.
- **Contrats de graine** : à documenter dans `architecture.md` :
  - Fuite inchangée ;
  - Chasse : `monsterSeedFor`, l'ordre `avoid`, `RESPAWN_SEED_SALT`, l'ordre des tirages ;
  - lien : `v`, `m`, `escape`, `shooter`.

## 8. Questions ouvertes (non bloquantes, défauts retenus)

- **Nom affiché de la nouvelle version** : « Chasse » (en : « Hunt ») par défaut. Si
  l'utilisateur préfère « Tir » ou « Combat », seules les clés `version.shooter*`,
  `rules.shooterTitle` et leurs traductions changent. L'identifiant `shooter` reste.
- **Grâce de 1 s à la réapparition** : choix de confort, non demandé. Mettre
  `SHOOTER.respawnGrace` à 0 si l'utilisateur veut un monstre actif tout de suite.
