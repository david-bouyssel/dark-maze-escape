# Score, décompte et top 5 par difficulté (T6)

## 1. Résumé

« Faire des décomptes de score, calcul en fonction de la difficulté et de la taille du
labyrinthe. Top 5 trié par difficulté, stocké en cookie chez le joueur. Mettre la taille
du labyrinthe en face du score. Accessible depuis le menu titre. »

**Dans le périmètre**
- Calcul du score d'une victoire (taille, difficulté, et un facteur temps, §3.1).
- Décompte animé du score sur l'écran de fin (de 0 au total, avec le détail).
- Top 5 **par niveau de difficulté** (3 tableaux), chaque ligne : rang, score, taille.
- Persistance dans **un cookie** limité au chemin de l'application, validé strictement
  à la lecture.
- Écran « Meilleurs scores » depuis l'écran titre (T5, `SCREEN.SCORES`).

**Hors périmètre** : défaite (pas de score), pseudonyme, date, partage des scores,
classement en ligne, bouton d'effacement (voir §8).

**Exception explicite à la règle « Aucun stockage »** : demandée par l'utilisateur pour
ce seul cookie. Aucun autre stockage (localStorage, etc.) n'est introduit.

## 2. Impact architecture

| Fichier | Changement |
|---|---|
| `src/game/score.js` (nouveau) | Pur. Calcul, tableau des scores, sérialisation et analyse stricte, chemin du cookie, décompte. N'importe que `./difficulty.js`, `./movement.js` (`MOVEMENT.walkSpeed`) et `../maze/maze.js` (`MAZE_LIMITS`). |
| `src/storage/score-store.js` (nouveau) | **Seul fichier** qui lit/écrit un cookie. Reçoit `{ document, location }` par injection (`createScoreStore`) : pas d'accès global. Ne lève jamais. |
| `src/main.js` | Chargement du tableau au démarrage, insertion à la victoire, décompte dans `showEndScreen()` (T1), écran des scores. Ne contient **pas** le mot `cookie` (scans existants). |
| `src/index.html` | `#end-score` dans `#end-screen` ; contenu de `#scores-screen` ; `#title-scores-button` rendu visible. |
| `src/i18n/fr.js`, `src/styles.css` | Textes, tableaux. |
| `AGENTS.md`, `README.md`, `docs/agents/architecture.md`, `conventions.md`, `testing.md` | « Aucun stockage » -> « aucun stockage hormis le cookie des meilleurs scores (`src/storage/score-store.js`) » ; modèle de données (persistance, format v1, migration) ; nouvelle couche `src/storage/`. |
| Tests de sécurité statiques | Voir §6.3. |

Nouvelle couche `src/storage/` : justifiée par l'isolement de la seule surface de
stockage ; règle : n'importe que `../game/score.js` ; aucun autre fichier de `src/`
n'accède à `.cookie`, `localStorage`, `sessionStorage`, `indexedDB`, `caches`.

## 3. Modèle de données

### 3.1 Calcul (`score.js`)
```js
export const SCORE = Object.freeze({
  pointsPerCell: 10,
  difficultyFactor: Object.freeze({ easy: 1, normal: 1.5, nightmare: 2.5 }),
  minTimeFactor: 0.2,
  maxScore: 999999,
  tableSize: 5,
  countUpDuration: 1.2, // s
});
/**
 * @param {{ width, height, difficulty, elapsed, exitDistance }} input
 *   exitDistance : currentExit.distance (tuiles), elapsed : round.stats.elapsed (s)
 * @returns {{ base, difficultyFactor, timeFactor, total }} gelé
 *   base = width * height * pointsPerCell
 *   par = exitDistance / MOVEMENT.walkSpeed  (temps du plus court chemin en marchant)
 *   timeFactor = clamp(2 * par / elapsed, minTimeFactor, 1), arrondi au centième
 *                (elapsed <= 0 -> 1)
 *   total = clamp(round(base * difficultyFactor * timeFactor), 1, maxScore)
 * @throws {TypeError|RangeError} taille hors MAZE_LIMITS, difficulté inconnue, nombres non finis
 */
export function computeScore(input) {}
```
Le temps compte : sans lui, une même taille et une même difficulté donneraient toujours
le même score et le top 5 n'aurait pas de sens (réserve, §7). Exemple : 16 × 16 Normal,
sortie à 60 tuiles (par = 24 s), victoire en 60 s -> 2560 × 1,5 × 0,8 = 3072.

### 3.2 Tableau
```js
/** ScoreEntry gelé : { score: int 1..maxScore, width: int, height: int } */
/** ScoreTable gelé : { easy: ScoreEntry[], normal: [], nightmare: [] }, ≤ 5, tri décroissant */
export function emptyScoreTable() {}
/**
 * Insère et garde les 5 meilleurs. Égalité : l'ancien reste devant.
 * @returns {{ table: ScoreTable, rank: number|null }} rank 1..5, null si hors top 5
 */
export function insertScore(table, difficulty, entry) {}
```

### 3.3 Format du cookie (version 1)
- Nom : `labyrinthe_sombre_scores` (`SCORE_COOKIE.name`).
- Valeur : `v1~e:<entrées>~n:<entrées>~x:<entrées>` (`e` easy, `n` normal, `x`
  nightmare, ordre fixe), entrées séparées par `.`, entrée `<score>_<w>_<h>`.
  Exemple : `v1~e:~n:3072_16_16.900_8_8~x:`. Caractères tous valides pour un cookie
  (pas de virgule, point-virgule, espace, guillemet, antislash) : aucun encodage.
- `serializeScoreTable(table)` -> chaîne ; `parseScoreTable(text)` -> `ScoreTable` gelé
  ou `null`. **Validation stricte**, tout ou rien :
  - type chaîne, longueur ≤ 400 ;
  - regex complète `^v1~e:(E(\.E){0,4})?~n:(…)?~x:(…)?$` avec
    `E = [1-9]\d{0,5}_[1-9]\d?_[1-9]\d?` ;
  - score ≤ `maxScore`, largeur et hauteur dans `MAZE_LIMITS` ;
  - au plus 5 entrées par niveau, chaque liste triée de façon décroissante ;
  - toute anomalie -> `null` (le tableau en mémoire repart vide ; le cookie fautif est
    remplacé à la prochaine victoire).
  - Version inconnue (`v2…`) -> `null` (migration future : ajouter un analyseur v2).
- `cookiePath(pathname)` : répertoire de la page (`/poc-fps-dark/index.html` ->
  `/poc-fps-dark/`, `/` -> `/`) ; caractères autorisés `[A-Za-z0-9._~/-]`, sinon `/`.

### 3.4 Store (`src/storage/score-store.js`)
```js
export const SCORE_COOKIE = Object.freeze({ name: 'labyrinthe_sombre_scores', maxAge: 31536000 });
/**
 * @param {{ document: { cookie: string }, location: { pathname: string, protocol: string } }} env
 * @returns {{ load(): ScoreTable, save(table): boolean }}  gelé ; ne lève jamais
 */
export function createScoreStore(env) {}
```
- `load()` : lit `env.document.cookie` (dans un `try`), découpe sur `;`, garde les paires
  dont le nom est exactement `SCORE_COOKIE.name` ; zéro ou plus d'une -> table vide ;
  sinon `parseScoreTable` (null -> table vide). Jamais `decodeURIComponent`, jamais
  `eval`/`JSON.parse`.
- `save(table)` : écrit
  `name=value; Path=<cookiePath>; Max-Age=31536000; SameSite=Strict` (+ `; Secure` si
  `location.protocol === 'https:'`). Aucun attribut `Domain` (cookie limité à l'hôte).
  Échec (cookies désactivés, exception) -> `false`, le jeu continue avec le tableau en
  mémoire.

## 4. Interface utilisateur

### 4.1 Victoire (dans `showEndScreen()`, après l'animation T1)
1. `result = computeScore({ width, height, difficulty: round difficulty, elapsed,
   exitDistance: currentExit.distance })` ; `{ table, rank } = insertScore(...)` ;
   `scoreStore.save(table)`.
2. `#end-score` (dans `#end-screen`, sous le bilan) : ligne principale `end.score` avec
   décompte de 0 à `total` sur 1,2 s (`scoreCountUp(total, t, duration)` pur, ease-out,
   entier, atteint exactement `total`), puis le détail `end.scoreDetail*`, puis
   `end.scoreRank` si `rank`. Boucle : `createGameLoop` dédiée, arrêtée à la fin, à
   « Rejouer », à la sortie. `prefers-reduced-motion` : total affiché directement.
   Valeur finale annoncée une fois par `#round-status` (`end.scoreAnnouncement`) ; le
   décompte lui-même est `aria-hidden`.
3. Défaite : `#end-score` masqué.
La difficulté utilisée est celle de la manche (figée dans `round`, cf. `round.settings`) :
`main.js` garde l'identifiant lu au `startRound()`.

### 4.2 Écran « Meilleurs scores » (`SCREEN.SCORES`)
- Bouton `#title-scores-button` (T5, rendu visible ici). Retour : `#scores-back-button`
  et Échap -> TITLE.
- Trois `<table>` dans l'ordre Cauchemar, Normal, Facile (du plus dur au plus facile),
  `<caption>` = nom du niveau ; colonnes `scores.rank`, `scores.score`, `scores.size`.
  Lignes construites par `createElement` + `textContent` (jamais `innerHTML`).
  Taille : `scores.sizeValue` « 16 × 16 ». Score avec séparateur de milliers français
  (`toLocaleString('fr-FR')` ou formatage pur dans `score.js`, au choix du développeur).
- Niveau sans score : une ligne `scores.empty`.
- Note sous les tableaux : `scores.storageNote`.

## 5. Ressources (`fr.js`)
| Clé | Texte |
|---|---|
| `end.score` | Score : {value} |
| `end.scoreDetailSize` | Labyrinthe {width} × {height} : {value} points |
| `end.scoreDetailDifficulty` | Difficulté {difficulty} : × {value} |
| `end.scoreDetailTime` | Rapidité : × {value} |
| `end.scoreRank` | Nouveau record : {rank}ᵉ place en {difficulty} ! |
| `end.scoreRankFirst` | Nouveau record : meilleur score en {difficulty} ! |
| `end.scoreAnnouncement` | Score final : {value} |
| `scores.title` | Meilleurs scores |
| `scores.rank` | Rang |
| `scores.score` | Score |
| `scores.size` | Taille |
| `scores.sizeValue` | {width} × {height} |
| `scores.empty` | Aucun score pour l'instant |
| `scores.back` | Retour à l'écran titre |
| `scores.storageNote` | Les scores sont gardés dans un cookie de ce navigateur, sur cet appareil seulement. |

## 6. Plan de tests

### 6.1 Unitaires (`score.test.js`)
- `computeScore` : exemple §3.1 exact ; facteurs par niveau ; `timeFactor` plafonné à 1
  et planché à 0,2 ; `elapsed` 0 ; bornes `maxScore` et 1 ; taille hors bornes,
  difficulté inconnue ou `'__proto__'`, NaN -> erreurs ; plus grand labyrinthe -> score
  plus grand à facteurs égaux ; gel.
- `insertScore` : insertion ordonnée, 6ᵉ -> `rank` null, égalité, niveaux indépendants,
  entrée invalide -> erreur, tableau d'origine inchangé.
- `serializeScoreTable` / `parseScoreTable` : aller-retour ; table vide ; refus de :
  chaîne > 400, version `v2`, niveau manquant / dupliqué / désordonné, 6 entrées, liste
  non triée, score 0 ou ≥ 10⁶, zéro initial, taille 1 ou 65, caractères `;`, `,`, `%`,
  espace, `<`, unicode, `__proto__` ; jamais d'exception sur entrée hostile (fuzz avec
  `createRng`).
- `cookiePath` : cas §3.3, caractères interdits -> `/`, chemin non chaîne.
- `scoreCountUp` : 0 à t = 0, `total` exact à la fin, monotone, entier.
- Pureté de `score.js` (scan statique).

### 6.2 Store (`score-store.test.js`, faux `document`/`location`)
- `load` : cookie absent, présent, avec autres cookies autour, nom préfixe
  (`xlabyrinthe_sombre_scores=`) ignoré, doublon -> vide, valeur invalide -> vide,
  getter qui lève -> vide.
- `save` : chaîne écrite exacte (Path, Max-Age, SameSite=Strict, pas de Domain), `Secure`
  seulement en https, setter qui lève -> `false`.

### 6.3 Sécurité (`testeur-securite`, mise à jour des scans existants)
- `security-static-scan.test.js` : la règle « aucun stockage » devient : `\.cookie\b`
  n'apparaît que dans `src/storage/score-store.js` ; `localStorage`, `sessionStorage`,
  `indexedDB`, `caches` toujours interdits partout ; `score-store.js` n'écrit jamais
  `Domain=`, ni `innerHTML`, ni réseau.
- `security-share-link.test.js` (liste incluant `document.cookie` sur tout `src/`) :
  même exception, limitée à ce fichier.
- Les scans qui visent `main.js` (`monster-audio.test.js`, `security-wall-textures`,
  `security-monster-robustness`, `round.test.js`) restent inchangés : `main.js` ne
  contient pas `cookie`.
- Le score affiché passe par `textContent` uniquement.

### 6.4 Fonctionnels
- `main.js` sous faux DOM avec faux cookie : victoire -> cookie écrit au bon format ;
  rechargement simulé (nouveau module) -> scores relus et affichés dans l'écran des
  scores, ordre des niveaux, taille en face ; cookie corrompu -> écran « Aucun score »
  sans erreur ; défaite -> aucun écrit.

## 6 bis. Critères visuels
- **V1** — après une victoire (16 x 16 non requis : 2 x 2 suffit) et la fin de l'animation
  T1 : écran de fin avec « Score : N » (N final après 1,5 s), lignes de détail, « Nouveau
  record : meilleur score en Normal ! ».
- **V2** — écran titre -> « Meilleurs scores » : trois tableaux (Cauchemar, Normal,
  Facile), la ligne de la victoire en Normal avec la taille « 2 × 2 » en face du score,
  « Aucun score pour l'instant » pour les deux autres.
- **V3** — rechargement de la page puis « Meilleurs scores » : même tableau (cookie relu).

## 7. Points d'attention / risques
- **Réserve consignée** : la demande ne cite que difficulté et taille. Sans facteur
  temps, le score serait constant pour un couple (taille, difficulté) et le top 5
  dégénérerait en « plus grand labyrinthe gagné ». Choix retenu : facteur temps borné
  [0,2 ; 1]. À confirmer par l'utilisateur.
- **Exception à « Aucun stockage »** (AGENTS.md, README, architecture) : à documenter dans
  le même commit ; le cookie n'est ni envoyé à un tiers ni lu par un serveur (GitHub
  Pages l'ignore), mais il est envoyé à chaque requête vers `/poc-fps-dark/` : valeur
  courte (≤ 400 octets).
- GitHub Pages : domaine `*.github.io` partagé par d'autres projets du même compte :
  `Path` limité au répertoire de l'application, aucun `Domain`.
- Le joueur peut modifier son cookie : un score falsifié mais valide est accepté (pas
  d'enjeu, local). La validation protège contre les valeurs mal formées, pas contre la
  triche.
- Mode privé ou cookies bloqués : scores gardés pour la session seulement, sans message
  d'erreur.
- Dépend de T5 (écran SCORES, bouton titre) et de T1 (`showEndScreen`).

## 8. Questions ouvertes
- Facteur temps dans le score ? Choix par défaut : oui (§7).
- « Top 5 trié par difficulté » : un top 5 par niveau (choix retenu) ou un seul top 5
  trié par difficulté puis score ?
- Bouton « Effacer les scores » ? Choix par défaut : non (le joueur peut effacer les
  cookies du site).
