# Score en Chasse

## 1. Résumé

Une victoire en Chasse donne un score, comme en Fuite : détail et décompte sur l'écran de fin,
top 5 par difficulté, consultation depuis l'écran titre, conservation dans le cookie des
meilleurs scores.

**Dans le périmètre** : formule de la Chasse, classement séparé, format v3 du cookie avec
reprise des scores v2, écrans (titre, scores, fin, règles), 9 langues, documentation.

**Hors périmètre** : formule et valeurs de la Fuite (inchangées), points par monstre tué,
bonus de précision, score en cas de défaite ou d'abandon, onglets Fuite/Chasse dans l'écran des
scores, partage de score, tout changement de `shooter-round.js`.

Ce plan remplace la décision « pas de score en Chasse » de `docs/design/version-tir.md`.

## 2. Choix

### 2.1 Formule

```
total = arrondi(base × difficulté × monstres × rapidité), borné à [1 ; 999 999]

base       = largeur × hauteur × 10                      (comme en Fuite)
difficulté = 1 / 1,5 / 2,5                               (comme en Fuite)
monstres   = 1 + 0,25 × (N − 1)                          -> 1 / 1,25 / 1,5 / 1,75 / 2
rapidité   = racine(référence / temps), bornée à [0,2 ; 1], arrondie au centième
référence  = distance de la sortie / 4,5 + (N − 1) × délai de tir de la difficulté
```

N est le nombre de monstres choisi (1 à 5), qui est aussi le nombre à détruire pour ouvrir la
sortie. Le délai de tir est `fireCooldown` (0,3 / 0,7 / 1,3 s).

Pourquoi cette formule :
- **Même échelle que la Fuite** : trois facteurs sur quatre sont déjà connus du joueur. À
  N = 1, les deux formules donnent le même total pour le même temps.
- **Référence** : détruire N monstres demande au moins N tirs (une boule s'arrête au premier
  monstre), donc N − 1 délais imposés. La référence reste volontairement exigeante : ni la
  recherche des monstres ni les détours n'y figurent. Le facteur rapidité n'atteint donc
  presque jamais 1, et chaque seconde continue de compter.
- **Facteur monstres** : plus de monstres allongent la partie et augmentent le danger. Sans ce
  facteur, choisir 1 monstre serait toujours le meilleur calcul.

Exemple de référence (à reprendre dans les tests) : 16 × 16, Normal, N = 3, sortie à 45 tuiles,
40 s. Base 2 560 ; × 1,5 ; × 1,5 ; référence 10 + 1,4 = 11,4 s ; rapidité 0,53 ; **total 3 053**.
Les mêmes valeurs avec N = 1 donnent une rapidité de 0,50 et un total de 1 920, comme en Fuite.

Vérification de l'équilibre, sur une **hypothèse** (non mesurée) de temps : deux fois le trajet
de 10 s, plus 8 s par monstre, en Normal.

| N | Temps | Rapidité | Monstres × rapidité |
|---|---|---|---|
| 1 | 28 s | 0,60 | 0,60 |
| 3 | 44 s | 0,51 | 0,77 |
| 5 | 60 s | 0,46 | 0,92 |

### 2.2 Ce qui ne compte pas

- **Monstres tués au-delà de N** : aucun point. Les monstres réapparaissent sans fin ; les
  compter récompenserait l'attente devant un point de réapparition.
- **Tirs, tirs manqués** : aucun effet direct. Un tir manqué coûte déjà du temps par le délai
  de tir. Une pénalité ferait hésiter à tirer, ce qui contredit l'esprit de la Chasse, et
  demanderait un compteur de plus dans la manche.

### 2.3 Classements séparés

Un top 5 par difficulté pour chaque version. Les règles diffèrent et le facteur monstres peut
doubler un total : dans un tableau commun, la Chasse chasserait les scores de Fuite. L'écran des
scores montre la version courante, celle dont on vient de quitter l'écran titre.

Dans une même difficulté, tous les N partagent le même top 5 : le facteur monstres sert à les
comparer. Le nombre de monstres est affiché sur chaque ligne.

### 2.4 Un seul cookie, format v3

Le cookie `labyrinthe_sombre_scores` reste le seul stockage (contrainte permanente). Il contient
les deux classements. Un deuxième cookie isolerait mieux les données, mais élargirait cette
contrainte sans besoin réel.

## 3. Impact architecture

Aucune nouvelle couche, aucun nouveau fichier de `src/`.

| Fichier | Changement |
|---|---|
| `src/game/score.js` | Formule de la Chasse, `ScoreBook`, format v3, lecture v2 |
| `src/storage/score-store.js` | Lit et écrit un `ScoreBook` au lieu d'un `ScoreTable` |
| `src/main.js` | Câblage : enregistrement, écran de fin, écran des scores, bouton du titre |
| `src/index.html` | Colonne « Monstres », ligne de détail, version affichée, section des règles |
| `src/styles.css` | Seulement si la quatrième colonne déborde à 375 px |
| `src/i18n/*.js` (9) | Textes du §6 |

`score.js` importe en plus `./game-variant.js` (`GAME_VARIANT`, `GAME_VARIANT_IDS`,
`MONSTER_COUNT`, `isMonsterCount`) et `difficultySettings` de `./difficulty.js`. Il reste pur.
`score-store.js` n'importe toujours que `../game/score.js`.

Un seul développeur suffit : `score.js` et `main.js` sont étroitement liés.

## 4. Modèle de données

### 4.1 Types

- `ScoreEntry` Fuite : `{ score, width, height }` (inchangé).
- `ScoreEntry` Chasse : `{ score, width, height, monsters }`, `monsters` validé par
  `isMonsterCount`.
- `ScoreTable` : `{ easy, normal, nightmare }`, 5 entrées au plus, triées (inchangé).
- `ScoreBook` : `{ escape: ScoreTable, shooter: ScoreTable }`, gel profond, clés =
  `GAME_VARIANT_IDS`.

### 4.2 Fonctions de `score.js`

```js
SCORE.monsterStep = 0.25

computeScore(input)                       // Fuite : signature, résultat et valeurs inchangés
computeShooterScore({ width, height, difficulty, elapsed, exitDistance, monsterCount })
  // -> gelé { base, difficultyFactor, monsterFactor, timeFactor, total }
  // mêmes erreurs que computeScore ; monsterCount non numérique : TypeError,
  // hors isMonsterCount : RangeError

emptyScoreTable()                         // inchangé
insertScore(table, difficulty, entry, variant = GAME_VARIANT.ESCAPE)
  // variant 'shooter' : entry.monsters obligatoire et gardé ; 'escape' : comme aujourd'hui
  // variant inconnu : RangeError

emptyScoreBook()                          // -> ScoreBook
serializeScoreBook(book)                  // -> texte v3 ; TypeError si le book est invalide
parseScoreBook(text)                      // -> ScoreBook gelé ou null ; lit v3 et v2 ; ne lève jamais
```

`serializeScoreTable` et `parseScoreTable` ne sont plus exportées : `parseScoreBook` et
`serializeScoreBook` les remplacent, sans garder de code mort. Les validations et le calcul
communs aux deux formules sont factorisés dans des fonctions internes.

`elapsed <= 0` donne une rapidité de 1, comme en Fuite.

### 4.3 Format du cookie

```
v3~e:<F>~n:<F>~x:<F>~E:<C>~N:<C>~X:<C>
```

- `e`, `n`, `x` : Fuite (facile, normal, cauchemar). `E`, `N`, `X` : Chasse, même ordre.
- Entrée Fuite `<F>` : `<score>_<largeur>_<hauteur>`.
- Entrée Chasse `<C>` : `<score>_<largeur>_<hauteur>_<monstres>`.
- Entrées séparées par `.`, 0 à 5 par liste. Ordre des sections fixe, toutes présentes.

Exemple : `v3~e:~n:3072_16_16~x:~E:~N:3053_16_16_3.1920_16_16_1~X:`

**Taille** : 434 caractères au plus (30 entrées de longueur maximale). `MAX_TEXT_LENGTH` passe de
400 à 512. Avec le nom, le cookie reste sous 500 octets, loin de la limite usuelle de 4 096.

**Validation** : liste blanche stricte, comme aujourd'hui.
1. Type chaîne et longueur au plus 512, avant toute expression régulière.
2. Expression ancrée, à répétitions bornées (aucun retour arrière coûteux).
3. Bornes de chaque valeur (`isMazeSize`, `maxScore`, `isMonsterCount`) et tri décroissant.
4. Tout ou rien : une seule erreur donne `null`, donc des classements vides.
5. Aucun décodage (`decodeURIComponent`), aucune évaluation.

### 4.4 Compatibilité

| Cookie lu | Résultat |
|---|---|
| v3 valide | Les deux classements |
| **v2 valide** | **Scores de Fuite conservés**, Chasse vide |
| v1, inconnu, corrompu, en double, absent | Deux classements vides |

La formule de la Fuite ne change pas : ses scores v2 restent comparables et ne doivent pas être
perdus. La lecture n'écrit rien. Le passage en v3 se fait à la première victoire, quelle que
soit la version jouée. Nom, `Path`, `Max-Age`, `SameSite` et `Secure` ne changent pas.

`createScoreStore(env)` garde sa forme : `load()` renvoie un `ScoreBook` (`emptyScoreBook()` en
cas d'échec), `save(book)` renvoie un booléen ; aucune des deux ne lève.

## 5. Interface

### 5.1 Écran titre
`#title-scores-button` est visible dans les deux versions : retirer la ligne
`titleScoresButton.hidden = shooter` de `applyVariant()`.

### 5.2 Écran des scores
- Sous le `<h1>`, nouveau `<p id="scores-variant" class="help">` : nom de la version, avec les
  clés existantes `version.escape` / `version.shooter`, fixé dans `applyVariant()` par
  `setI18nKey`.
- `renderScoreTables()` lit `scoreBook[currentVariant]`.
- Quatrième colonne « Monstres » en Chasse seulement. En-têtes `<th scope="col">` avec la clé
  existante `form.monsters`, identifiants `scores-monsters-nightmare`, `scores-monsters-normal`,
  `scores-monsters-easy`, masqués en Fuite par `setHidden`. La cellule n'est créée qu'en Chasse.
- Ligne « Aucun score » : `colSpan` 4 en Chasse, 3 en Fuite.
- La navigation entre écrans ne change pas (`screens.js` intact).

### 5.3 Écran de fin
- `endRound()` : `lastScore = won ? recordScore() : null`.
- `recordScore()` choisit la formule avec `isShooterRound(round)`. Le nombre de monstres vient
  de **`round.killsRequired`**, jamais du formulaire. Il insère dans le classement de la version,
  recompose un `ScoreBook` gelé, puis enregistre. `lastScore` reçoit en plus `variant` et
  `monsters` (`null` en Fuite).
- Nouvelle ligne `<p id="end-score-monsters" hidden>` entre la difficulté et la rapidité, visible
  en Chasse seulement.
- `#end-top` : lignes de `scoreBook[lastScore.variant][lastScore.difficulty]`, colonne
  « Monstres » (`<th id="end-top-monsters">`) en Chasse seulement. La ligne de la partie en
  cours reste repérée par son rang.
- Décompte, annonce, mouvement réduit, « Rejouer » et changement de langue : mécanique
  existante. La ligne `#end-stat-kills` reste affichée.
- Défaite ou abandon en Chasse : ni score, ni écriture du cookie, comme en Fuite.

### 5.4 Règles
Dans `#rules-shooter`, après la liste des difficultés : `<h3 data-i18n="rules.scoreTitle">` et
`<p data-i18n="rules.shooterScore">`. Les règles de la Fuite ne changent pas.

## 6. Ressources utilisateur

Clés réutilisées : `form.monsters`, `version.escape`, `version.shooter`, `rules.scoreTitle`,
`scores.*`, `end.score*`, `end.topTitle`.

**Nouvelle clé `end.scoreDetailMonsters`** (paramètres `{count}` et `{value}`)

| Langue | Texte |
|---|---|
| fr | `Monstres ({count}) : × {value}` (mêmes espaces insécables que `end.scoreDetailTime`) |
| en | `Monsters ({count}): × {value}` |
| es | `Monstruos ({count}): × {value}` |
| it | `Mostri ({count}): × {value}` |
| de | `Monster ({count}): × {value}` |
| pt | `Monstros ({count}): × {value}` |
| zh | `怪物数量（{count}）：× {value}` |
| ja | `モンスター数（{count}）：× {value}` |
| ko | `괴물 수({count}): × {value}` |

**Nouvelle clé `rules.shooterScore`**

| Langue | Texte |
|---|---|
| fr | Le score d’une victoire combine la taille du labyrinthe, la difficulté, le nombre de monstres choisi (de × 1 à × 2) et ta rapidité : chaque seconde compte. Tuer plus de monstres que nécessaire ne rapporte rien. Les 5 meilleurs sont gardés par difficulté, à part de ceux de la Fuite, dans un cookie de ce navigateur. |
| en | A win’s score combines the maze size, the difficulty, the number of monsters you picked (from × 1 to × 2) and your speed: every second counts. Killing more monsters than needed earns nothing. The 5 best are kept per difficulty, apart from the Escape scores, in a cookie of this browser. |
| es | La puntuación de una victoria combina el tamaño del laberinto, la dificultad, el número de monstruos elegido (de × 1 a × 2) y tu rapidez: cada segundo cuenta. Abatir más monstruos de los necesarios no da nada. Las 5 mejores se guardan por dificultad, aparte de las de la Huida, en una cookie de este navegador. |
| it | Il punteggio di una vittoria combina la dimensione del labirinto, la difficoltà, il numero di mostri scelto (da × 1 a × 2) e la tua rapidità: ogni secondo conta. Uccidere più mostri del necessario non dà nulla. I 5 migliori sono salvati per difficoltà, a parte da quelli della Fuga, in un cookie di questo browser. |
| de | Die Punkte eines Sieges verbinden die Größe des Labyrinths, die Schwierigkeit, die gewählte Zahl der Monster (von × 1 bis × 2) und deine Schnelligkeit: Jede Sekunde zählt. Mehr Monster als nötig zu töten bringt nichts. Die 5 besten werden je Schwierigkeit, getrennt von denen der Flucht, in einem Cookie dieses Browsers gespeichert. |
| pt | A pontuação de uma vitória combina o tamanho do labirinto, a dificuldade, o número de monstros escolhido (de × 1 a × 2) e a sua rapidez: cada segundo conta. Abater mais monstros do que o necessário não rende nada. As 5 melhores são guardadas por dificuldade, à parte das da Fuga, num cookie deste navegador. |
| zh | 胜利得分取决于迷宫大小、难度、所选怪物数量（× 1 至 × 2）和你的速度：分秒必争。击杀超出所需数量的怪物不会加分。每个难度保留前 5 名，与“逃脱”模式分开，保存在此浏览器的 Cookie 中。 |
| ja | クリア時のスコアは、迷路の大きさ、難易度、選んだモンスター数（× 1～× 2）、速さで決まります。1秒が勝負です。必要な数より多く倒しても加点されません。難易度ごとに上位5件が、「脱出」とは別に、このブラウザーのCookieに保存されます。 |
| ko | 탈출에 성공하면 미로 크기, 난이도, 선택한 괴물 수(× 1~× 2), 속도에 따라 점수가 매겨집니다. 1초 1초가 중요합니다. 필요한 수보다 더 많이 처치해도 점수는 오르지 않습니다. 난이도별 상위 5개 기록이 ‘탈출’ 모드와 별도로 이 브라우저의 쿠키에 저장됩니다. |

**Clé modifiée `rules.shooterRespawn`** : retirer la mention « sans score enregistré ». Seule la
seconde phrase change.

| Langue | Nouvelle seconde phrase |
|---|---|
| fr | Le compteur garde le nombre de monstres tués. |
| en | The counter shows how many you killed. |
| es | El contador guarda el número de monstruos abatidos. |
| it | Il contatore tiene il numero di mostri uccisi. |
| de | Der Zähler zeigt, wie viele Monster du getötet hast. |
| pt | O contador guarda o número de monstros abatidos. |
| zh | 计数器记录击杀数。 |
| ja | カウンターは撃破数を示します。 |
| ko | 카운터에는 처치한 괴물 수가 표시됩니다. |

## 7. Documentation à mettre à jour (développeur)

- `AGENTS.md` : retirer « pas de score » de la Chasse ; score et top 5 dans les deux versions.
- `README.md` : paragraphe « Chaque victoire en Fuite donne un score ».
- `docs/agents/architecture.md` : ligne de `score.js` et de `score-store.js`, imports de
  `score.js`, « Modèle de données » (v3, reprise de la v2, 512 caractères, formule de la
  Chasse), câblage (bouton masqué et règles de la Chasse vers la ligne 326, point 15, fin de
  manche de la Chasse vers la ligne 558).
- `docs/agents/decisions.md` : remplacer « Pas de score en Chasse » ; ajouter à « Score » les
  choix du §2 ; compléter l'historique.
- `docs/agents/testing.md` : tables de tests, et cookie d'exemple pour les captures.

## 8. Plan de tests

### Unitaires : `score.test.js`
- `computeScore` : valeurs existantes inchangées (non-régression).
- `computeShooterScore` : exemple à 3 053 ; N = 1 égal à `computeScore` ; facteurs 1 / 1,25 /
  1,5 / 1,75 / 2 ; référence selon le délai de tir de chaque difficulté ; plus lent donne une
  rapidité inférieure ou égale ; bornes 0,2 et 1 ; `elapsed` 0 ; labyrinthe 64 × 64 Cauchemar
  N = 5 sous `maxScore` ; résultat gelé.
- Erreurs : `monsterCount` 0, 6, 1.5, `NaN`, `'3'`, absent.
- `insertScore` Chasse : `monsters` conservé ; absent ou hors bornes refusé ; égalité (l'ancien
  reste devant) ; version inconnue refusée ; entrée d'origine non modifiée.
- `parseScoreBook` / `serializeScoreBook` : aller-retour v3 (vide, partiel, plein) ; livre plein
  de 434 caractères accepté ; v2 vers Fuite conservée et Chasse vide ; v1 refusée.
- Refus : section manquante ou permutée, entrée Chasse sans monstres, entrée Fuite avec
  monstres, monstres 0 ou 6, 6 entrées, liste non triée, zéro initial, espace, retour à la
  ligne final, plus de 512 caractères, valeur non chaîne, `__proto__`.

### Unitaires : autres
- `score-store.test.js` : lecture v2 et v3, écriture v3 (chaîne exacte), doublon, échecs muets,
  aucune écriture pendant `load`.
- `i18n*.test.js` : nouvelles clés présentes dans les 9 langues avec les mêmes paramètres ; plus
  aucune mention « sans score » dans `rules.shooterRespawn`.

### Fonctionnels
- Victoire en Chasse : une seule écriture v3, dans la bonne liste, avec le bon N ;
  `#end-score`, `#end-score-monsters` et `#end-top` visibles ; total = `computeShooterScore`.
- N figé par la manche, même si `#maze-monsters` change ensuite.
- Défaite et abandon en Chasse : aucune écriture, bloc masqué.
- Victoire en Fuite avec un cookie v3 contenant des scores de Chasse : ceux-ci sont conservés ;
  et l'inverse. Victoire en Chasse avec un cookie v2 : scores de Fuite conservés.
- Écran des scores : contenu, nom de version et nombre de colonnes selon la version, y compris
  après « Changer de version » ; changement de langue écran ouvert.
- Règles de la Chasse : section Score présente.

### Tests existants à adapter
Ils décrivent l'ancienne règle ou l'ancien format :
- `tests/unit/security-shooter.test.js` (ligne 57 : `recordScore()` interdit en Chasse) ;
- `tests/functional/version-shooter.test.js` (lignes 86, 132, 159, 252 et suivantes) ;
- `tests/functional/security-shooter-wiring.test.js` (cookie jamais écrit, ligne 324) ;
- `tests/unit/score.test.js`, `tests/unit/score-store.test.js`,
  `tests/unit/security-static-scan.test.js` (chaîne `v2~` écrite, forme du tableau) ;
- `tests/functional/score-top5.test.js` et tout autre usage de `parseScoreTable` ;
- listes d'identifiants des DOM factices (`security-share-link.test.js`,
  `security-shooter-wiring.test.js`), pour les nouveaux éléments.

Les protections de sécurité restent : cookie lu et écrit seulement par `score-store.js`,
affichage par `textContent`, un seul appel à `recordScore()`, gardé par `won`.

## 9. Critères visuels

Cookie de test, à poser par `javascript_tool` à la racine du serveur, puis recharger :

```js
document.cookie = 'labyrinthe_sombre_scores=v3~e:~n:3072_16_16~x:~E:~N:3053_16_16_3.1920_16_16_1~X:; Path=/';
```

- **V1** — « Chasse » sur l'écran de version : l'écran titre montre le bouton « Meilleurs
  scores », sans chevauchement avec les autres boutons.
- **V2** — cookie de test, Chasse, « Meilleurs scores » : « Chasse » sous le titre ; en Normal,
  deux lignes (3 053, 16 × 16, 3 puis 1 920, 16 × 16, 1) ; colonne « Monstres » alignée ;
  « Aucun score pour l'instant » en Cauchemar et en Facile, sur toute la largeur.
- **V3** — même cookie, « Changer de version », Fuite, « Meilleurs scores » : « Fuite » sous le
  titre ; une seule ligne en Normal (3 072, 16 × 16) ; trois colonnes, pas de « Monstres ».
- **V4** — cookie `labyrinthe_sombre_scores=v2~e:~n:3072_16_16~x:`, rechargement, Fuite,
  « Meilleurs scores » : le score 3 072 est toujours là.
- **V5** — victoire en Chasse (petit labyrinthe, ex. `?seed=42&w=4&h=4&v=shooter&m=1`), décompte
  terminé : total, lignes taille, difficulté, monstres et rapidité, « Monstres tués », puis top 5
  à quatre colonnes avec la ligne de la partie mise en évidence. Rien n'est coupé, le défilement
  donne accès à tout.
- **V6** — titre de la Chasse, « Règles du jeu », défilement jusqu'à la fin : section « Score »
  lisible, qui cite le nombre de monstres.
- **V7** — V2 à 375 × 812, en français puis en allemand : les quatre colonnes tiennent, sans
  débordement horizontal ni texte coupé.
- **V8** — défaite en Chasse : aucun bloc de score ni top 5.

Si la victoire de V5 n'est pas atteinte au pilotage, le critère est `non concluant` ; le test
fonctionnel couvre alors le contenu, mais pas la mise en page.

## 10. Points d'attention / risques

- **Équilibre non mesuré** : le pas de 0,25 par monstre repose sur l'hypothèse du §2.1. Changer
  la formule une fois publiée rendrait les scores enregistrés incomparables et imposerait une
  nouvelle version du format. Quelques parties réelles à N = 1, 3 et 5 avant publication sont
  utiles.
- **Retour à une ancienne version de l'application** : elle ne lit pas le v3, affiche des
  tableaux vides, et sa prochaine victoire écrase le cookie. Risque accepté.
- **Tout ou rien** : une corruption touche maintenant les deux classements. Le cookie n'est écrit
  que par l'application, déjà validé avant écriture.
- **Deux onglets ouverts** : le dernier à enregistrer l'emporte, comme aujourd'hui.
- **Scores falsifiables** en modifiant le cookie : sans enjeu, le classement est local.

## 11. Questions ouvertes

Aucune question bloquante.
