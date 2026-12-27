# dark-maze-escape

Démo en ligne : <https://david-bouyssel.github.io/dark-maze-escape/>

Application concrète du POC
[**poc-orchestration**](https://github.com/david-bouyssel/poc-orchestration) : un
**FPS « sombre »** jouable dans le navigateur, développé entièrement par le workflow
multi-agents de ce POC.

Le dépôt d'origine définit un processus de développement orchestré par des agents IA,
indépendant de toute technologie. Ce dépôt en est une copie qui le met à l'épreuve sur un
vrai produit : chaque fonctionnalité du jeu est demandée avec la phrase **"new func"** et
traverse toute la chaîne d'agents, de la conception au commit.

## Le jeu

Parcours : choix de la version sur deux cartes illustrées, écran titre (« Nouvelle partie »),
écran de choix du labyrinthe, puis la partie (« Jouer ce labyrinthe »).

Deux versions :

- **Fuite** : trouver la sortie sans se faire attraper par le monstre. Aucune arme.
- **Chasse** : 1 à 5 monstres et des boules d'énergie à tirer. La sortie est verrouillée (porte
  rouge) jusqu'à ce que le joueur ait tué autant de monstres qu'il en a choisi. Un monstre tué
  réapparaît plus loin et compte à nouveau.

État actuel : génération d'un labyrinthe aléatoire à boucles (plusieurs chemins pour semer le
monstre), reproductible par graine, affiché en vue de dessus (canvas 2D, palette sombre) sur
l'écran de choix. Le plan y est entier, sans la sortie ni le départ ; une fois la partie
commencée, il n'est plus accessible. Une fois généré, on peut l'explorer en vue FPS (raycasting, déplacement clavier façon Doom) :
murs et sol texturés, plafond à panneaux sombres, mini-carte des zones explorées et carte plein écran.
Un monstre traque le joueur (il émet des sons synthétisés en Web Audio, avec sous-titres
et bouton pour couper le son), et la porte lumineuse de la sortie permet de gagner. Un
contact avec le monstre fait perdre. Trois difficultés (Facile, Normal, Cauchemar), une
pause, une fenêtre de règles, un bilan de fin (temps, exploration, distance) et un replay
de la partie vu de dessus complètent le parcours. L'interface existe en neuf
langues (français, anglais, espagnol, italien, allemand, portugais, chinois simplifié,
japonais, coréen) : la langue suit le
navigateur, et les drapeaux du pied de page en changent (sans stockage).
Le champ « Lien de cette partie » donne une URL (`?seed=&w=&h=&d=`, plus `v` et `m` en Chasse) qui rouvre le même
labyrinthe, avec la même sortie, le même monstre et la même difficulté.

Chaque victoire donne un score (taille du labyrinthe, difficulté, rapidité par rapport à
une course parfaite jusqu'à la sortie ; en Chasse, le nombre de monstres choisi compte aussi). Les cinq
meilleurs scores de chaque difficulté, séparés entre Fuite et Chasse, sont consultables depuis
l'écran titre, avec la taille du labyrinthe et, en Chasse, le nombre de monstres. Ils sont gardés dans un cookie de ce navigateur (`labyrinthe_sombre_scores`),
limité au chemin de l'application : c'est le seul stockage du jeu.

- Stack : HTML + JavaScript ES modules vanilla, sans bundler ni dépendance npm.
- Node >= 20 sert uniquement aux tests et au serveur local.

Commandes en vue FPS (schéma Doom, flèches seules, mêmes touches sur tous les claviers) :

| Action | Touches |
|---|---|
| Avancer / reculer | ↑ ↓ |
| Tourner | ← → |
| Tourner à la souris | Clic dans la vue, puis bouger la souris (sensibilité fixe) |
| Libérer la souris | Échap (la partie se met alors en pause) |
| Pas de côté | Alt + ← → |
| Tirer (version Chasse) | Ctrl ou F (maintenu : tir continu) |
| Courir | Maj (gauche ou droite) |
| Toujours courir | Verr Maj (Maj fait alors marcher) |
| Carte plein écran (zones explorées) | Tab |
| Pause / reprise | P (ou le bouton « Reprendre ») |
| Couper / rétablir le son | X |
| Quitter la partie (confirmation demandée, la partie en cours est perdue) | Échap (ou le bouton « Quitter la partie ») |

Sur écran tactile, des boutons à l'écran reprennent ces actions : ▲ ▼ (avancer, reculer),
↺ ↻ (tourner), « Pas de côté » (↺ ↻ font alors un pas de côté), « Toujours courir », « Carte »,
« Pause », et « Tirer » en Chasse. La partie se met aussi en
pause quand la fenêtre perd le focus ou que la page est cachée ; la reprise est toujours
explicite.

| Action | Commande |
|---|---|
| Lancer en local (`http://127.0.0.1:8080/`) | `npm start` |
| Tests | `npm test` |
| Déploiement GitHub Pages | automatique à chaque push sur `main` |

## Le workflow d'orchestration

Le fonctionnement du workflow multi-agents (`new func`, `new todolist`, choix du modèle,
sécurité des agents) est décrit dans le dépôt d'origine
[poc-orchestration](https://github.com/david-bouyssel/poc-orchestration). Les plans
produits pour le jeu sont dans [`docs/design/`](docs/design/).

## Contenu du dépôt

| Chemin | Rôle |
|---|---|
| `src/` | Code du jeu, publié tel quel sur GitHub Pages |
| `tests/unit/`, `tests/functional/` | Tests (`node --test`) |
| `scripts/serve.mjs`, `scripts/static-server.mjs` | Serveur statique local |
| `scripts/write-version.mjs` | Écrit la version (dernier tag git) dans `src/version.js` au déploiement |
| `docs/design/` | Plans de conception produits par le concepteur |
| `docs/agents/` | Architecture, conventions, tests et build du jeu |
| `docs/visual-qa/` | Captures et rapports de la vague `visual-qa`, par item |
| `AGENTS.md` | Guide pour tout agent IA travaillant sur le dépôt |
| `CLAUDE.md` | Point d'entrée Claude Code (importe `AGENTS.md` et les règles d'orchestration) |
| `.github/copilot-instructions.md` | Règles d'orchestration (`new func`, backlog, `new todolist`, `visual-qa`, choix du modèle) et schéma Mermaid |
| `.github/agents/*.agent.md` | Définition de chaque agent (rôle, outils, limites) |
| `.claude/agents/*.md` | Agents Claude Code, synchronisés avec `.github/agents/` |
| `.claude/settings.json` | Hook Claude Code : synchro après chaque édition |
| `scripts/sync-agents.mjs` | Synchro bidirectionnelle des agents (`--check` pour vérifier) |
| `.githooks/pre-commit` | Synchro des agents avant chaque commit |
| `.github/workflows/check-agents-sync.yml` | CI : échoue si les agents divergent |
| `.github/workflows/pages.yml` | CI : `npm test` puis publication de `src/` sur GitHub Pages |
| `scripts/visual-qa-server.mjs` | Serveur local de la vague `visual-qa` : sert le jeu et enregistre les captures |
| `scripts/audit-agents.mjs` | Audit de sécurité des fichiers des agents (tests : `node --test "scripts/*.test.mjs"`) |
| `.github/workflows/audit-agents.yml` | CI : audit de sécurité de chaque PR et tests du scanner |
| `.github/CODEOWNERS` | Propriétaires de revue des fichiers des agents, hooks, scripts et CI (effectif seulement avec la protection de branche « Require review from Code Owners ») |

## Relation avec poc-orchestration

Ce dépôt est une copie indépendante de
[poc-orchestration](https://github.com/david-bouyssel/poc-orchestration), et non un fork
GitHub. En local, le remote `upstream` pointe vers le POC d'origine pour récupérer les
évolutions du workflow. Pour adopter le workflow dans un autre projet, partir du POC
d'origine plutôt que de ce dépôt.
