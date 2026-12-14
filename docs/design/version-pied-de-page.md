# Pied de page : « Par DavidB » et version (voie courte)

## Résumé
Ligne discrète en bas de tous les écrans : « Par DavidB · Version 0.0.1 ». La version est le tag de release, injecté au déploiement, jamais lu à l'exécution (aucun appel réseau). Dans le dépôt et en local : « Version dev ».

## Fichiers touchés
- `src/version.js` (nouveau) : `export const APP_VERSION = 'dev';`.
- `scripts/write-version.mjs` (nouveau) : fonction pure `versionModule(tag)` (contenu du module, ou `null` si tag invalide) ; en CLI, `git describe --tags --abbrev=0` via `execFileSync` (sans shell), puis écriture de `src/version.js`.
- `.github/workflows/pages.yml` : `checkout` avec `fetch-depth: 0` ; étape `run: node scripts/write-version.mjs` après `npm test`, avant l'upload. Rien d'autre ne change (déclencheurs, permissions).
- `src/index.html` : `<footer class="app-footer"><p id="app-footer-text"></p></footer>`, dernier enfant de `.app`.
- `src/main.js` : après `applyTranslations`, `textContent = t('footer.credits', { version: APP_VERSION })`, import `./version.js`. Ignorer l'élément absent (`null`) : les faux DOM des tests fonctionnels ne le connaissent pas.
- `src/i18n/fr.js` : `'footer.credits': 'Par DavidB · Version {version}'`.
- `src/styles.css` : styles du pied de page.
- `docs/agents/build-and-tooling.md` : injection de la version ; après une release sans push, lancer « Run workflow » à la main sur `main`. Le tag doit être sur un commit de `main`.

## Comportement attendu
- Tag accepté : `^v?\d{1,4}\.\d{1,4}\.\d{1,4}$`, affiché sans le `v`. Tag absent ou invalide : fichier inchangé (`dev`), avertissement, code de sortie 0 (le déploiement continue).
- Texte petit (0.75rem), centré, `--color-muted`, non cliquable, une seule ligne.
- `.app` : `min-height` 100vh puis 100dvh ; footer en `margin-top: auto` (bas de l'écran même si le contenu est court).
- Footer dans le flux, jamais en `position: fixed/absolute` : il ne recouvre ni le canvas ni les boutons tactiles. En FPS, 0.65rem et interligne 1 ; la scène (flex) cède la hauteur.

## Cas de test
- `versionModule` : `0.0.1` et `v1.2.3` acceptés ; refus de vide, `1.2`, `1.2.3-rc1`, saut de ligne interne, `'; alert(1);//`.
- `src/version.js` du dépôt exporte `dev` ; clé `footer.credits` avec `{version}` ; footer présent dans `index.html`.
- Workflow : `fetch-depth: 0`, script après `npm test` et avant l'upload ; `pages-workflow.test.js` reste vert.
- Fonctionnel : au démarrage, le footer affiche « Par DavidB · Version dev ».

## Critères visuels
- V1 : à l'ouverture, écran titre : « Par DavidB · Version dev » lisible, centré, en bas.
- V2 : « Nouvelle partie » : le texte est sous le contenu de l'écran de choix ; idem sur l'écran des meilleurs scores.
- V3 : « Jouer » (fenêtre bureau) : vue 3D entière, texte sous la vue, sans défilement.
- V4 : « Jouer » en 375x667 puis 667x375 : boutons tactiles entiers, non recouverts, texte visible, sans défilement.

## Risques
- Pop-in des règles (`fixed`) : le footer passe sous son voile, c'est voulu.
- Cache CDN d'environ 10 min après déploiement.
