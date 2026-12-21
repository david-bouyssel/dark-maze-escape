OK
Barre en DOM (hors canvas) : jugée sur screenshot de la page ; la lenteur de requestAnimationFrame dans le panneau empêche de chronométrer le vidage, couvert par les tests (fps-tir-temporisation.test.js).
- V1 OK : après un tir (Ctrl, Cauchemar), une barre rouge de 120x6 px apparaît en haut centre de la zone de jeu, partiellement vidée.
- V2 OK : barre masquée avant le premier tir et une fois vide (hidden=true, mesuré).
- V3 OK : le sous-titre « [tir] devant » reste visible dans la bande au-dessus du labyrinthe.
- V4 corrigé : deux sous-titres empilés étaient rognés (bande 51 px, 2 x 30,8 px). Correctif CSS (padding et line-height de .caption), bande inchangée en portrait, +3,2 px en paysage.
- Non concluant : vidage progressif et durées 0,3/0,7/1,3 s non chronométrables dans le navigateur de la vague (frames trop lentes) ; couverts par les tests unitaires et fonctionnels.
