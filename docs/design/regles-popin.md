# Règles du jeu en pop-in (T7, plan court)

**Résumé** : les règles s'ouvrent en dialogue modal par-dessus l'écran titre ; textes corrigés.
`SCREEN.RULES` et `screens.js` sont inchangés. **Dépend de T3** (`courir-verr-maj.md`) : passer après.

## Fichiers
- `src/index.html` : `#rules-screen` reste une `<section hidden>` (voile), avec un panneau
  `<div class="rules-dialog" role="dialog" aria-modal="true" aria-labelledby="rules-title">` (mêmes id).
  Difficultés : `<ul>` de 3 `<li>`. Retirer le `<p>` de `rules.monsterGrace`.
- `src/styles.css` : `.screen-rules` fixe (`inset: 0`, `z-index: 10`, voile sombre, centré, marge 16px) ;
  `.rules-dialog` 60ch max, `max-height: 100%`, `overflow-y: auto`, `overscroll-behavior: contain` ;
  bouton de fermeture `position: sticky; bottom: 0`, toujours visible. Reporter les styles h2/h3/p/ul.
- `src/main.js` : `applyScreen` laisse l'écran titre visible sous RULES et pose `titleScreen.inert`
  (retiré avant tout focus) ; redessiner l'illustration au resize aussi sous RULES ; un clic dont
  `target === rulesScreen` appelle `leaveRules`. Échap et `leaveRules` existent déjà.
- `src/i18n/fr.js` :
  - `rules.goal` : « Trouve la porte lumineuse de la sortie avant que le monstre ne t’attrape. »
  - supprimer `rules.monsterGrace` et `rules.difficulty` ; `rules.back` : « Fermer ».
  - `rules.difficultyEasy` : « Facile : monstre plus lent, qui t’entend et te voit de moins loin, et la course ne l’attire pas. »
  - `rules.difficultyNormal` : « Normal : réglages de référence. »
  - `rules.difficultyNightmare` : « Cauchemar : monstre plus rapide, qui t’entend et te voit de plus loin, et brouillard plus épais. »
  - `rules.controlsKeyboard` : remplacer la phrase sur R par « Verr Maj : toujours courir (Verr Maj + Maj : marcher). »
  - `rules.controlsTouch` : ajouter « La bascule « Toujours courir », en bas de l’écran, s’active d’un appui :
    tu cours sans rien tenir, et « Courir » fait alors marcher. » (libellé et place : ceux livrés par T3).

## Comportement
Ouverture : focus sur `#rules-title`, titre visible derrière mais inerte, haut du texte affiché.
Fermeture (bouton, Échap, clic sur le voile) : focus sur « Règles du jeu ». Un clic dans le panneau ne ferme pas.
Sur petit écran, seul le panneau défile.

## Tests
- `screens-navigation.test.js` : visibles `['title','rules']` quand ouvert ; `inert` vrai puis faux ;
  clic sur le voile ferme, clic ciblant un enfant ne ferme pas ; Échap, bouton et focus inchangés.
- `i18n.test.js` : touches sans `R`, avec « Verr Maj » ; ni « cul-de-sac » ni « immobile quelques secondes » ;
  3 `li` de difficulté ; `role="dialog"` et `aria-modal` présents.

## Critères visuels
- V1 — titre, clic « Règles du jeu » : panneau centré sur voile, écran titre deviné derrière.
- V2 — même vue : difficultés en 3 puces ; aucune des deux phrases retirées.
- V3 — fenêtre 360x640, défilement jusqu'en bas : panneau dans l'écran, « Fermer » visible, rien de coupé.
- V4 — clic « Fermer » : écran titre net, sans voile.
