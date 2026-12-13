# Semer le monstre en courant (T8)

## Résumé et cause
Vitesses (tuiles/s) : marche 2,5 ; course 4,5 ; traque 2,9 / 3,4 / 4,1 (Facile / Normal / Cauchemar). La course ne gagne que 1,6 / 1,1 / 0,4.
1. La seule sortie de traque est la distance de chemin : `d > 12 / 14 / 18`. En courant, l'ouïe la repousse à `d > 18 / 24` (Normal / Cauchemar, `monster.js` l. 388-392). De `d = 3`, il faut 13,6 s (61 tuiles) en Normal et 52 s (236 tuiles) en Cauchemar, sans erreur.
2. La position du joueur est connue à chaque tuile (BFS) : ni virage ni perte de vue ne comptent. Les boucles raccourcissent `d` ; un cul-de-sac est fatal.
3. Au clavier ou au tactile, un quart de tour prend 0,6 s (2,6 rad/s), soit 2 à 2,5 tuiles de gagnées par le monstre.

## Comportement
Le bruit attire toujours (traque `lured` inchangée), mais ne retient plus un monstre qui a trouvé le joueur (traque non `lured`).
- Traque non `lured` : elle finit par distance (`d > chaseDistance + 6`, même si le joueur court ; supprimer le passage à `lured`) ou après `loseTime` s **en courant hors de sa vue**.
- `unseenTime` : augmente si traque non `lured`, `!seesPlayer` et `loseTime > 0` (le joueur court) ; remis à 0 s'il voit le joueur, ou hors traque non `lured` ; **figé**, non remis à 0, quand le joueur ne court pas (pivot sur place).
- Perte de piste (les deux cas, joueur courant) : `WANDER`, `calmRemaining = calmDuration`. Pendant ce répit : sourd, et ne reprend la traque que si `d <= chaseDistance` **et** `seesPlayer`. Ensuite, règles normales.
- Coût conservé : courir attire encore un monstre errant de loin, dès la fin du répit. Sans course, trajets et tirages identiques (contrat de graine).

| Réglage (course seulement) | Facile | Normal | Cauchemar |
|---|---|---|---|
| `loseTime` (s) | 1,5 | 2,5 | 3,5 |
| `calmDuration` (s) | 6 | 4 | 3 |

## Fichiers
- `src/game/monster.js` : `MONSTER.loseTime = 0`, `calmDuration = 0` ; état `unseenTime`, `calmRemaining` (0 à la création, absents acceptés, sinon nombre fini >= 0, `TypeError`) ; règle ci-dessus (`loseTime` évalué en fin de pas, après la vue). Aucun événement ni BFS ajouté.
- `src/game/difficulty.js` : ces deux réglages dans `monsterRunning` seulement ; `monster` et `round.js` inchangés.
- `src/i18n/fr.js` (après la pop-in T7, mêmes clés, pas de HTML) : à la fin de `rules.monsterHunt`, ajouter « Pour le semer, cours hors de sa vue quelques secondes en enchaînant les virages : il t’ignore ensuite un court instant. » ; à la fin de `rules.monsterNoise`, « Une fois qu’il t’a trouvé, le bruit ne le retient plus. »
- `docs/agents/architecture.md` : MonsterState, Difficulté, règle de traque.

## Tests (`tests/`)
- `unit/monster.test.js` : perte à `loseTime` et pas avant ; vue remet à 0 ; marche fige ; traque `lured` non concernée ; répit (bruit ignoré, proximité sans vue ignorée, proximité avec vue = traque, fin du répit) ; champs forgés ; inverser le cas « au-delà de l'hystérésis mais entendue » (l. 1061).
- **Simulation** (grille en escalier, segments de 4 tuiles, monstre 6 tuiles derrière, joueur scripté) : à 4,5 t/s, chaque niveau passe en `WANDER` sans contact ; même trajet à 2,5 t/s : rattrapé ; couloir droit en courant : toujours en traque.
- `unit/difficulty.test.js`, `functional/security-difficulty.test.js` (l. 87-92) : nouvelles clés et valeurs ; `functional/fps-monster.test.js` : attraction et arrêt de course toujours valides. Vérifier les tests sur la forme de l'état et sur les textes `rules.*`.

## Visuel : non
Aucun élément nouveau ; une fuite n'est pas reproductible de façon fiable en capture.

## Risques
Pas de signal « semé » (on le déduit des sons et de la vignette) : à ajouter seulement si demandé. Cauchemar reste serré au clavier ; valeurs à ajuster après essai.
