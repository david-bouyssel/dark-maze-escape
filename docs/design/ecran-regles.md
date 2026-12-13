# Écran des règles du jeu (T7, plan court)

**Résumé** : bouton « Règles du jeu » de l'écran titre (créé masqué par T5, rendu visible
ici) -> écran `SCREEN.RULES` statique (but, commandes, monstre, difficultés, score).
Retour par `#rules-back-button` ou Échap -> titre. Dépend de T5 ; décrit T2, T3, T6 tels
que livrés (phrase omise si l'item n'est pas livré).

**Fichiers touchés**
- `src/index.html` : `#rules-screen` : `h2` (`tabindex="-1"`), sections `h3`/`p`/`ul`,
  toutes en `data-i18n` (aucun texte en dur), `#rules-back-button`.
- `src/main.js` : bouton titre -> `showScreen(SCREEN.RULES)` ; retour et Échap (sans
  `event.repeat`) -> TITLE ; focus sur le `h2` à l'arrivée, sur `#title-rules-button` au retour.
- `src/styles.css` : largeur de lecture ~60 caractères, défilement vertical si besoin.
- `src/i18n/fr.js` : clés `rules.*` (tutoiement, ton de l'app).

**Textes** (`rules.*`) : `title` « Règles du jeu » ; `goalTitle`/`goal` (trouver la porte
lumineuse avant d'être attrapé) ; `controlsTitle`/`controlsKeyboard` (ZQSD ou flèches,
Maj courir, R toujours courir, M carte, P pause, X son, Échap retour), `controlsMouse`
(clic dans la vue puis souris), `controlsTouch` (boutons à l'écran) ;
`monsterTitle`/`monsterGrace` (immobile au début), `monsterHunt` (erre puis traque ; plus
rapide que la marche, moins que la course), `monsterSound` (bong bong à chaque virage,
plus fort quand il est proche, à gauche ou à droite ; alerte quand il traque ; cri quand
il te voit), `monsterNoise` (Normal et Cauchemar : courir l'attire de plus loin, marcher
le fait renoncer ; en « toujours courir », tenir Maj pour marcher) ;
`difficultyTitle`/`difficulty` (vitesse, portée, brouillard) ; `scoreTitle`/`score`
(taille × difficulté × rapidité, 5 meilleurs par difficulté, cookie de ce navigateur) ;
`shareTitle`/`share` (« Copier le lien » sur l'écran de choix) ; `back` « Retour à
l'écran titre ».

**Cas de test**
- `i18n.test.js` : chaque `data-i18n` de `#rules-screen` existe dans `fr.js`, non vide ;
  les touches de `rules.controlsKeyboard` existent dans `KEY_BINDINGS` (R, M, P, X).
- `static-server.test.js` : `/` contient `rules-screen` et `rules-back-button`.
- Fonctionnel (faux DOM) : titre -> Règles -> retour (bouton, Échap) ; focus ; Échap sur
  RULES n'a pas d'autre effet.

**Critères visuels**
- **V1** — titre -> « Règles du jeu » : texte lisible, sections titrées, bouton retour.
- **V2** — viewport 375 x 812 : texte dans la largeur, aucun débordement horizontal.
