# Plantage en mode Chasse sur iPad Safari (plan court)

## Résumé
Plantage signalé en tirant sur iPad Safari, non reproduit. Cause probable (hypothèse) : `fogTintSprite`
redimensionne l'unique canvas `spriteScratch` à chaque changement de taille (monstre 64, boule 32,
explosion 48), plusieurs fois par image. Safari iOS réalloue alors la mémoire canvas et peut tuer l'onglet.
Examen de `updateShooterFrame` et de l'audio (voix bornées par `minInterval`, nœuds déconnectés
à `onended`) : pas d'autre cause évidente. Rien n'y change.

## Fichiers
- `src/render/fps-renderer.js` : `fogTintSprite` et la variable `spriteScratch`.
- `tests/unit/fps-renderer.test.js` : nouveaux cas.

## Comportement attendu
- `spriteScratch` devient `{ ownerDocument, canvases: Map<"LxH", { canvas, context }> }`.
- Un canvas par taille d'image : `width`/`height` fixés à la création, jamais réaffectés.
- Cache borné (constante, 8 entrées) ; plein : vidé avant ajout, comme les caches de textures.
- Changement d'`ownerDocument` : cache repart vide.
- Rendu identique : `clearRect`, `drawImage`, voile `source-atop` inchangés.
- Création impossible : `null`, sprite dessiné sans brouillard, sans exception (comme aujourd'hui).
- Signature de `drawFpsView` inchangée. Aucun texte, aucune donnée.

## Cas de test
1. Sprites de 64, 32 et 48 px dans une image, puis plusieurs images : 3 canvas de teinte créés au total.
2. Aucune réaffectation de `width`/`height` après création (setters espions).
3. Deux sprites de même taille : même canvas, teinté avant chaque dessin.
4. Plus de 8 tailles distinctes : pas d'exception, sprites dessinés, cache borné.
5. Nouveau `ownerDocument` : nouveaux canvas.
6. `getContext` nul sur le canvas de teinte : image source dessinée, pas d'exception.
7. Les tests existants (brouillard émissif, élévation, colonnes) restent verts.

## Critères visuels
- V1 — Chasse, tirer (Ctrl) dans un couloir : la boule est visible, sans rectangle opaque autour.
- V2 — Toucher un monstre : explosion visible, fond transparent, aucune trace d'un autre sprite.
- V3 — Monstre loin puis proche : entier, assombri par le brouillard au loin, plus clair de près.

## Points d'attention
- Correctif non vérifiable sans iPad : validation réelle par l'utilisateur (tir prolongé sur Safari).
  Si le plantage persiste, relever modèle, version iOS et moment exact avant de chercher ailleurs.
