# Courir attire le monstre (T3)

## 1. Résumé

« Quand on court, cela attire plus le monstre en mode normal et cauchemar. Pas en mode
facile. Cela s'arrête quand on arrête de courir. »

Traduction en règle de jeu : en Normal et Cauchemar, un joueur **qui court** est
**entendu** par le monstre de plus loin que sa portée de traque normale. Le monstre
entendu passe en traque (avec l'alerte et l'annonce existantes). Dès que le joueur arrête
de courir, cette traque « par le bruit » cesse à la décision suivante du monstre, sauf
s'il est alors à portée de traque normale.

**Dans le périmètre** : règle de l'ouïe dans `monster.js`, réglages par difficulté,
détection de la course dans `round.js`.
**Hors périmètre** : indicateur visuel « tu fais du bruit » (non demandé, voir §8),
bruit des pas, effet de la marche.

## 2. Impact architecture

| Fichier | Changement |
|---|---|
| `src/game/monster.js` | Réglage `hearingDistance` dans `MONSTER` (défaut 0 = sourd) ; champ d'état `lured` ; règle §3.2. |
| `src/game/difficulty.js` | Par niveau : `monsterRunning` (réglages du monstre quand le joueur court). |
| `src/game/round.js` | `running` calculé à chaque pas ; options du monstre choisies selon `running`. |
| `docs/agents/architecture.md` | MonsterState (`lured`), Difficulté, Round, étape 9 du flux. |

Aucune nouvelle dépendance entre modules (round.js importe déjà difficulty.js).

## 3. Modèle de données

### 3.1 Réglages
- `MONSTER.hearingDistance = 0` (tuiles de chemin). 0 = le monstre n'entend jamais.
- `difficulty.js` : `level(monster, fogDistance, hearingDistance)` renvoie
  `{ monster, monsterRunning, fogDistance }` gelé en profondeur, avec
  `monsterRunning = freeze({ ...monster, hearingDistance })`.
  - Facile : `hearingDistance` 0 (`monsterRunning` équivalent à `monster`).
  - Normal : 18 (≈ 9 cellules ; traque normale 8).
  - Cauchemar : 24 (traque normale 12).
  - « Normal » : `monster` reste strictement égal à `MONSTER` (contrat existant).

### 3.2 Règle dans `decide()` (stepMonster)
`hearing = settings.hearingDistance > 0 && d <= settings.hearingDistance`.
`settings.hearingDistance > 0` signifie « le joueur court pendant ce pas » (c'est
`round.js` qui ne passe ces réglages que dans ce cas).
1. `WANDER` et `d <= chaseDistance` -> `CHASE`, `lured = false` (inchangé).
2. `WANDER` et `hearing` -> `CHASE`, `lured = true`. Événement `HUNT` comme aujourd'hui
   (alerte sonore, annonce et sous-titre existants : le joueur sait qu'il a été entendu).
3. `CHASE` et `lured` :
   - `d <= chaseDistance` -> `lured = false` (traque ordinaire, hystérésis normale) ;
   - sinon, `!hearing` -> `WANDER`, `lured = false` (le joueur a cessé de courir ou est
     hors de portée d'ouïe).
4. `CHASE` et `!lured` : hystérésis actuelle (`d > chaseDistance + chaseHysteresis`).
Correctif de l'étape 4 : si `hearing`, la traque ordinaire ne retombe pas en errance, elle reste `CHASE` avec `lured = true` (évite un `HUNT` répété).
Aucun tirage aléatoire ajouté ou retiré : sans course (ou en Facile), le monstre d'une
graine se comporte **exactement** comme avant (contrat de graine).
La décision n'a lieu qu'à l'arrivée sur une tuile : l'effet de l'arrêt de la course
apparaît en moins de 1 / `chaseSpeed` s (≈ 0,3 s).

### 3.3 État
`MonsterState.lured` (booléen, `false` à la création) ; `makeState` l'ajoute après
`seesPlayer` ; `validateMonster` accepte `undefined` ou un booléen (comme `seesPlayer`).

### 3.4 `round.js`
Dans `stepRound`, après `stepPlayer` :
`running = intent.run === true && (player.x !== turned.x || player.y !== turned.y)`
(courir sur place ou bloqué contre un mur ne fait pas de bruit). Le monstre reçoit
`running ? settings.monsterRunning : settings.monster`. `stepRound` renvoie en plus
`running` (booléen) dans son résultat gelé, pour un usage futur (non affiché).
`intent.run` est l'intention **effective** : avec T2 (toujours courir), le joueur fait du
bruit sauf s'il tient Maj.

## 4. Interface utilisateur
Aucun nouvel élément. Le retour au joueur passe par les signaux existants du passage en
traque (alerte « bip bip », annonce `round.huntAnnouncement`, sous-titre, vignette de
danger). Les règles (T7) expliquent la mécanique.

## 5. Ressources
Aucune nouvelle clé. T7 décrit la règle (« Courir fait du bruit… »).

## 6. Plan de tests
Unitaires :
- `difficulty.test.js` : `monsterRunning` présent à chaque niveau, gelé ; Facile :
  `hearingDistance` 0 ; Normal 18, Cauchemar 24 ; `hearingDistance > chaseDistance`
  pour Normal et Cauchemar ; « Normal » `monster` toujours égal à `MONSTER` ; mise à jour
  de la liste de clés attendues.
- `monster.test.js` (couloir maîtrisé) :
  - monstre en errance à `d` = 12 (Normal) : sans `hearingDistance` reste en errance ; avec
    `hearingDistance` 18 passe en `CHASE`, `lured` vrai, un `HUNT` émis ;
  - monstre attiré, pas suivant sans `hearingDistance` et `d` = 12 -> `WANDER`,
    `lured` faux, aucun `HUNT` ;
  - monstre attiré qui arrive à `d <= chaseDistance` -> `lured` faux, puis reste en traque
    après l'arrêt de la course (hystérésis ordinaire) ;
  - au-delà de `hearingDistance` : pas d'attraction ;
  - `hearingDistance` 0 : suite d'états identique à l'ancienne (même graine, même trajet
    du joueur, comparaison pas à pas des `rngState`) ;
  - `validateMonster` : `lured` non booléen -> `TypeError`, absent accepté ; gel.
- `round.test.js` : `running` vrai seulement si `intent.run` et déplacement réel ; faux
  contre un mur ; Facile : même monstre avec ou sans course ; Normal : la course déclenche
  la traque plus tôt qu'en marchant (même trajet scripté) ; `running` dans le résultat.
Fonctionnel (`fps-monster.test.js`) : en Normal, joueur qui court vers une zone à
`d` ≈ 14 -> `HUNT` ; s'arrête -> retour en errance ; en Facile, aucun `HUNT` dans la même
situation ; « Rejouer » toujours déterministe.

## 6 bis. Critères visuels
Effet visible seulement via les signaux existants (vignette, sous-titres) et difficile à
reproduire de façon fiable en navigateur : pas de critère visuel. Vérification par tests.

## 7. Points d'attention / risques
- Équilibrage : courir reste nécessaire pour semer le monstre (la traque est plus lente
  que la course). La traque par le bruit rend Normal nettement plus dur ; les valeurs 18
  et 24 sont des réglages, à ajuster après essai.
- Interaction T2 : en « toujours courir », le joueur attire le monstre en permanence. C'est
  voulu (contrat T2/T3) mais doit être expliqué (T7, aide).
- Tests de forme de `MonsterState` (ordre ou liste de clés) et de `DIFFICULTY_SETTINGS`
  à mettre à jour.
- Coût : aucun BFS supplémentaire (`d` est déjà calculé à chaque décision).

## 8. Questions ouvertes
- Faut-il un indicateur visuel « tu fais du bruit » pendant la course ? Choix par défaut :
  non (les signaux de traque suffisent).
