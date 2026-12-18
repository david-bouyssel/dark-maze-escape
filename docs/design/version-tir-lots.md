# Découpage en lots : version Chasse (tir)

Plan source : [`version-tir.md`](version-tir.md). Décision : **3 lots**. Les lots A et B
sont indépendants et tournent en parallèle. Le lot C (intégration) dépend de A et B et
se lance après eux.

Les signatures et formes d'objets des §3 et §4 du plan sont le contrat. Aucun lot ne
modifie un fichier d'un autre lot ; un besoin de changement de contrat passe par
`lead-tech`.

## Ordre de lancement

1. **Lot A** et **Lot B** en parallèle (aucun import croisé, `render/` et `audio/`
   n'importent pas `src/game/`).
2. **Lot C** après A et B terminés (il câble leurs exports dans `main.js` et lance la
   suite complète).
3. Intégration `lead-tech`, puis `testeur-securite`, `testeur`, visual-qa.

## Lot A : logique pure (jeu)  -- complexité L

Raison du L : `shooter-round.js` (ordre d'image, contrat de graine, réapparition
déterministe), non-régression du contrat de `createMonster`.

Fichiers de code (exclusifs) :
- `src/game/game-variant.js` (nouveau)
- `src/game/projectile.js` (nouveau)
- `src/game/shooter-round.js` (nouveau)
- `src/game/monster.js` (`placement.avoid`, `createMonsterAt`)
- `src/game/replay.js`
- `src/game/screens.js`
- `src/game/share-link.js`
- `src/game/input.js`
- `src/game/touch-input.js`

Fichiers de tests (exclusifs) :
- `tests/unit/game-variant.test.js`, `projectile.test.js`, `shooter-round.test.js` (nouveaux)
- `tests/unit/monster.test.js`, `replay.test.js`, `screens.test.js`, `share-link.test.js`,
  `input.test.js`, `touch-input.test.js` (ajouts / mises à jour des listes exactes)
- `tests/functional/fps-shooter.test.js` (nouveau, simulation par `stepShooterRound`)
- `tests/functional/screens-navigation.test.js` et `tests/functional/share-link.test.js`
  seulement si la nouvelle transition ou `parseShareParams` les casse

Dépendances : aucune. Exports livrés à C : tout §3.1 à §3.9 et `ACTION.FIRE`
(`input.js`, `touch-input.js`), `SCREEN.VERSION`.

## Lot B : rendu et audio  -- complexité M

Patterns déjà présents (`monster-sprite`, `monster-cries`, `exit`), logique bornée.

Fichiers de code (exclusifs) :
- `src/render/shot-sprite.js` (nouveau)
- `src/render/explosion-sprite.js` (nouveau)
- `src/render/sprites.js` (`elevation`, `emissive`)
- `src/render/fps-renderer.js` (`emissive` : brouillard x `EXIT_FOG_SCALE`)
- `src/render/canvas-renderer.js` (option `replay.monsters`, `replay.explosions`)
- `src/render/palette.js`
- `src/audio/shooter-sounds.js` (nouveau)
- `src/audio/monster-audio.js` (`playShot`, `playExplosion`, `playRespawn`)
- `src/audio/sound-captions.js` (3 types, `maxLines` 4)

Fichiers de tests (exclusifs) :
- `tests/unit/shot-sprite.test.js`, `explosion-sprite.test.js`, `shooter-sounds.test.js`,
  `canvas-replay.test.js` (nouveaux)
- `tests/unit/sprites.test.js`, `fps-renderer.test.js`, `monster-audio.test.js`,
  `sound-captions.test.js`, `palette-exit.test.js` (ajouts)

Dépendances : aucune (identifiants d'événements recopiés en constantes, valeurs
`'shot'`, `'explosion'`, `'respawn'`, `'turn'`, `'hunt'`, `'spot'` du plan). Exports livrés à C :
`generateShotSprite`, `SHOT_SPRITE_KIND`, `generateExplosionFrames`, `explosionFrameSprite`,
`SHOT_SOUND`, `EXPLOSION_SOUND`, `RESPAWN_SOUND`, `explosionGain`, `selectLoudestEvent`,
méthodes de `createMonsterAudio`.

## Lot C : intégration UI  -- complexité L

Raison du L : `main.js` (~1 850 lignes, point de couplage), aiguillage de manche,
Espace/`preventDefault`, adaptation des tests supposant TITLE au chargement.

Fichiers de code (exclusifs) :
- `src/main.js`
- `src/index.html`
- `src/styles.css`
- `src/i18n/fr.js`, `en.js`, `es.js`, `it.js`, `de.js`, `pt.js`
- `AGENTS.md`, `docs/agents/architecture.md`, `testing.md`, `decisions.md`

Fichiers de tests (exclusifs) :
- Tests `main.js` sous faux DOM (nouveaux ou adaptés) : tout test fonctionnel de
  `tests/functional/` qui suppose l'écran initial TITLE (`fps-*.test.js`, `form-bornes`,
  `score-top5`, `replay-victoire`, `security-*.test.js` concernés, hors
  `screens-navigation` et `share-link` qui sont au lot A)
- `tests/functional/static-server.test.js`, `tests/unit/i18n-locales.test.js`,
  `tests/unit/i18n-six-locales.test.js`

Dépendances : **A et B** (importe leurs exports ; ne peut être validé qu'après eux).
Contrats consommés : `isGameVariant`, `isMonsterCount`, `MONSTER_COUNT`,
`createShooterRound`, `stepShooterRound`, `isShooterRoundOver`, `shooterRoundDanger`,
`liveMonsters`, `SHOOTER_EVENT`, `SHOT`, `SHOOTER`, `recordReplayExplosion`,
`replayExplosionsAt`, `parseShareParams({ difficulties, variants })` (+ `monsterCount`),
`buildShareUrl({ variant, monsterCount })`, `ACTION.FIRE`, `SCREEN.VERSION`, sprites
et sons du lot B.

## Règles communes

- Zéro chevauchement : un fichier n'apparaît que dans un lot. Un test qui touche deux
  lots est écrit par le lot de la fonction testée.
- Un développeur qui constate qu'un contrat du plan est incomplet ou ambigu le
  signale à `lead-tech` (technique) ou au concepteur (produit) via l'orchestrateur.
- La Fuite reste inchangée : les tests existants passent sans modification, sauf ceux
  qui supposent TITLE au chargement ou la liste exacte des liaisons/actions tactiles.
