# Plan court : zone des sous-titres au-dessus du canvas (T3)

## Résumé
Les sous-titres des sons (`#sound-captions`) sont aujourd'hui superposés en haut du canvas FPS
(absolu dans `#maze-stage`). Ils passent dans une bande dédiée juste au-dessus du jeu, sans
couvrir l'image. Hypothèse : T2 a retiré les lignes d'aide (`fps-help*`) ; `#fps-goal` reste.
Aucune logique nouvelle : `selectCaptions`/`stepCaptions` et le rendu des lignes (main.js
~1209, ~1409) restent inchangés.

## Fichiers touchés
- `src/index.html` : déplacer `<div id="sound-captions">` hors de `#maze-stage`, juste avant
  `<div id="play-area">` (après `#fps-goal`). Mêmes id/classe/attributs.
- `src/styles.css` : `.sound-captions` passe de `position:absolute` à un bloc statique ;
  supprimer la règle `.stage:has(.kill-counter...) .sound-captions` (le compteur de tués
  reste sur le canvas, plus de chevauchement possible).
- `src/main.js` : aucun changement attendu (id inchangé). Si le calcul de taille du canvas
  lit la hauteur du stage, il suit déjà le flex.
- Tests : `tests/unit/sound-captions.test.js`, `tests/functional/fps-sound-captions.test.js`
  (grep des anciens parents/sélecteurs du DOM et du CSS, mettre à jour).

## Comportement attendu
- Hors FPS : bande masquée (`display:none`, comme `hidden`).
- En FPS (`body.fps-active`) : hauteur **fixe réservée** (environ 2 lignes de 0,95rem, soit
  ~3.2rem ; 2.6rem en paysage tactile), `overflow:hidden`, lignes en flux wrap centré ou
  gauche/droite selon `.caption-left/right/front/back`. Au-delà de 2 lignes, les plus
  anciennes sont rognées (pas de scroll, pas de croissance).
- Vide ou `hidden` : la bande garde sa hauteur (`visibility:hidden`, pas `display:none`) pour
  que le canvas ne change jamais de taille quand un sous-titre apparaît.
- `#maze-stage` en `flex:1 1 0` rend la hauteur réservée au canvas moins la bande : aucun
  scroll de page, y compris mobile portrait/paysage (vérifier `.app` à `100dvh`).
- Les captions restent `pointer-events:none`, `aria-hidden="true"`.

## Tests à couvrir
- DOM : `#sound-captions` n'est plus descendant de `#maze-stage`, précède `#play-area`.
- Les lignes sont toujours créées/vidées/masquées comme avant (tests existants verts).
- Test de feuille CSS (si le pattern existe) : plus de `position:absolute` sur `.sound-captions`.

## Critères visuels (graine fixe, mode FPS, son activé)
- V1 : lancer une partie en FPS et rester immobile : la bande est vide, le canvas est
  entièrement visible, aucun scroll de page (barre de défilement absente).
- V2 : se placer près du monstre pour obtenir un « bong » : le sous-titre apparaît dans la
  bande au-dessus du canvas, jamais sur l'image, texte lisible sur fond sombre.
- V3 : comparer les tailles du canvas avec et sans sous-titre : identiques (pas de saut).
- V4 : en Chasse, tirer : le compteur de tués reste en haut à droite du canvas, les
  sous-titres (tir/explosion) dans la bande, sans chevauchement.
- V5 : viewport mobile (portrait 390x844 puis paysage) : bande visible, canvas et boutons
  tactiles entièrement à l'écran, sans scroll.

## Risques
- Rognage de lignes si > 2 sous-titres simultanés (acceptable, les plus récents priment :
  ordre d'affichage à vérifier dans main.js ~1209).
- Perte de ~3rem de hauteur de canvas en paysage mobile : réduire la taille de police.
