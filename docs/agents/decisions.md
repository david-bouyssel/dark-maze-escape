# Décisions de conception et historique

Mémoire des choix qui ne se lisent pas dans le code. Les plans détaillés de chaque
fonctionnalité sont dans `docs/design/` ; ce document en garde l'essentiel. Il remplace les
anciennes todolists (`docs/todolist-*.md`, retirées : leur historique reste dans git).

## Contraintes permanentes
- Zéro dépendance npm, aucun fichier image ni son (tout est généré en code), aucun appel
  réseau sortant.
- Aucun stockage hormis le cookie des meilleurs scores.
- Neuf langues. Chinois simplifié seul (les variantes traditionnelles le reçoivent aussi).
  Polices système uniquement pour le chinois, le japonais et le coréen : aucune police
  embarquée ni téléchargée.
- La génération du labyrinthe (`src/maze/`) ne change pas : mêmes graines, mêmes labyrinthes.
  Sortie, monstre et difficulté en dérivent sans toucher à `generateMaze`.
- Entrée utilisateur (URL partagée, formulaire) : validation stricte, jamais d'`innerHTML`.

## Principes de conception du jeu
- **Sortie** : cellule la plus éloignée du départ en distance de chemin (BFS pur),
  déterministe par graine. Atteindre la sortie en FPS = victoire.
- **Monstre** : module pur `src/game/monster.js`, PRNG dédié (`maze.seed ^ SALT`),
  apparition loin du joueur, délai de grâce, errance puis traque par plus court chemin
  (seuil + hystérésis). Vitesse entre la marche et la course : on peut le semer en
  courant. Figé hors vue FPS.
- **Sons** : synthèse Web Audio, `AudioContext` créé au premier geste utilisateur, gain
  décroissant avec la distance de chemin, panoramique selon l'angle joueur-monstre, coupé
  hors vue FPS et page cachée. Sous-titres à l'écran pour jouer sans le son.
- **Difficulté** : agit sur `MONSTER` (vitesse, seuil de traque, grâce, portée de vue) et
  le brouillard, jamais sur le labyrinthe.
- **Manche** : état pur dans `src/game/round.js` ; `main.js` ne garde que le câblage DOM.
- **Versions Fuite et Chasse** : écran de version au chargement (non mémorisé). La Chasse a
  sa propre manche pure (`src/game/shooter-round.js` : 1 à 5 monstres, boules, explosions,
  réapparition 2 s plus tard loin du joueur avec 1 s de grâce, compteur de tués, sortie
  verrouillée) ; la Fuite
  garde `round.js` sans changement de code ni de graine. Chaque version a son score et son
  top 5 (voir « Score en Chasse »). Nom affiché « Chasse » (identifiant `shooter`,
  figé par les liens partagés `v=shooter&m=<n>`). Ctrl et F ne tirent qu'en Chasse ;
  en Fuite elles restent des touches non liées.
- **Seconde touche de tir (F)** : sur macOS, Ctrl + ← → change de bureau par défaut, donc tirer en
  tournant quitterait le jeu. F plutôt qu'Espace : Alt + Espace ouvre le menu de la fenêtre sous
  Windows (tir pendant un pas de côté), et F est à la même place en AZERTY et en QWERTY.
- **Porte verrouillée en Chasse** : la sortie s'ouvre quand le nombre de monstres tués atteint
  le nombre choisi (1 à 5), et reste ouverte. Avant cette règle, un joueur simulé gagnait
  85 % des manches Normal à 1 monstre avec 0,2 tué en moyenne : tirer ne servait à rien. L'état
  se lit par la couleur de la porte, le compteur, l'objectif et l'annonce, jamais par la
  couleur seule.
- **Plan entier avant la partie** : l'écran de choix montre tout le labyrinthe, mais jamais la
  sortie ni le départ, même après une manche. Une fois la partie commencée, le plan n'est plus
  accessible : quitter met fin à la manche, après confirmation. Une copie d'écran faite avant
  de jouer reste possible, c'est assumé.
- **Score** : la rapidité se mesure par rapport à une course parfaite, avec une racine
  carrée, pour que chaque seconde compte sans écraser les joueurs lents. Cookie passé en v2,
  anciens scores abandonnés (choix assumé : ils n'étaient plus comparables).
- **Score en Chasse** (`docs/design/score-chasse.md`) : formule de la Fuite, multipliée par
  1 + 0,25 par monstre au-delà du premier ; sans ce facteur, choisir 1 monstre serait toujours
  le meilleur calcul. La référence de temps ajoute les délais de tir imposés. Les monstres tués en
  plus ne rapportent rien (ils réapparaissent sans fin : les compter récompenserait l'attente) ;
  les tirs manqués ne coûtent que leur délai. Classements séparés, car les règles diffèrent et
  le facteur monstres peut doubler un total. Un seul cookie, en v3 : les scores v2 de la Fuite,
  dont la formule ne change pas, sont repris. Équilibre fondé sur une hypothèse de temps, non mesuré.
- **Titre et description fixes en anglais** : seule exception à « aucun texte en dur ». Les aperçus
  de liens et des moteurs de recherche lisent la page sans exécuter le JavaScript, donc sans la
  langue du visiteur. `lang="en"` suit ce texte ; `main.js` remplace ensuite titre et `lang`.
- **Scores et onglets** : une victoire réécrit tout le cookie, donc il est relu et fusionné juste
  avant. Fusion et non remplacement : sans cookie (refusé, effacé), la session garde ses scores.
  Deux parties strictement égales (score, taille, monstres) gagnées dans deux onglets ne comptent
  qu'une fois : rien dans le cookie ne les distingue.
- **Écran de version en deux cartes** : même poids pour les deux versions, dessin fixe, effet au
  survol en CSS seulement. Écrans titre : même monstre et même finition, compositions
  différentes des cartes. Les cartes montrent la scène de côté, l'écran titre met le joueur
  dedans. Fuite : le monstre se penche d'un angle et nous regarde, la lueur de la sortie
  (hors champ) dore le fond. Chasse : notre tir vient de toucher son épaule, il recule et la
  boule suivante part.
- **Rendu adaptatif** : pixels de 2 à 4 px selon le temps d'image, mesure du temps injectée
  (pas de `performance` dans `src/render/`). Un seul palier pour les murs, le sol et le plafond.
  La borne `MAX_SURFACE_PIXELS` baisse avec le palier : sinon un grand écran, déjà borné, ne
  gagnerait rien à 3 px.
- **Temps de jeu** : `main.js` borne le temps d'une image à `MOVEMENT.maxDt` avant la manche.
  Chrono, délai de tir et replay avancent donc comme le joueur et le monstre : sous 10 images/s,
  le jeu ralentit au lieu de fausser le score.

## Pistes écartées
- **Politique de sécurité du contenu (CSP)** : écartée. Le jeu n'affiche aucun contenu externe : gain
  modeste, contre une ligne à modifier à chaque ajout externe.
- **Taille minimale relevée à 5** : écartée, le minimum reste 2. Conséquence assumée : en Fuite,
  un labyrinthe 2 x 2 est ingagnable (le monstre barre l'unique chemin) et un 3 x 3 l'est souvent.
- **Meilleur temps par graine** : demanderait `localStorage` ; la règle « aucun stockage »
  est maintenue.
- **`.github/CODEOWNERS`** : le compte nommé est voulu, fichier gardé tel quel.
- **Fruits et score de collecte** : retirés au profit du monstre et de la sortie
  (`docs/design/dark-retrait-fruits.md`).

## Historique (ordre des vagues)
1. Version sombre : renommage, retrait des fruits, thème sombre, sortie et victoire,
   monstre (déplacement, apparence), son « bong » (`docs/design/dark-*.md`).
2. Améliorations : pause, chrono et bilan, indicateur de danger, couper le son, difficulté,
   souris, partage par URL, sous-titres, annonce de manche, allègement de `main.js`,
   rendu adaptatif, son spatialisé (`docs/design/*` du même nom).
3. Interface : refonte, règles, scores top 5, replay, pied de page (version, dépôt).
4. Langues (6), puis version Chasse à côté de la Fuite (`docs/design/version-tir.md`).
5. Commandes façon Doom, flèches seules (T1, `docs/design/commandes-doom.md`) : Alt + ← →
   pas de côté, Ctrl tir ; disposition par langue (`src/i18n/keys.js`) supprimée.
6. Textes de fin et de pause retraduits au changement de langue, plan masqué, score v2, porte
   verrouillée en Chasse, écran de version en deux cartes.
7. Plan entier avant la partie (remplace le plan masqué), confirmation avant de quitter une
   manche (`docs/design/plan-avant-partie.md`).
8. Chinois, japonais et coréen (`docs/design/langues-zh-ja-ko.md`).
9. Score et top 5 en Chasse, cookie v3 (`docs/design/score-chasse.md`).
10. Boutons : pictogramme (polygones CSS, sans `url(`) et libellé explicite, après un test par
    une personne qui ne comprenait pas le sens de certains boutons.
