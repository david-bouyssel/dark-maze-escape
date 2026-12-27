# Conventions

## Code
- **Langage** : JavaScript ES modules vanilla (`"type": "module"`). Pas de TypeScript, de
  bundler, de framework ni de dépendance npm.
- **Fichiers** : nommage kebab-case (`maze-geometry.js`, `canvas-renderer.js`). `.js`
  pour le code servi au navigateur (`src/`), `.mjs` pour l'outillage Node (`scripts/`).
- **Imports** : chemins relatifs avec extension explicite (`./maze/maze.js`), pour
  fonctionner à la fois sous Node et dans le navigateur.
- **Exports** : exports nommés uniquement (pas d'`export default`).
- **Identifiants** en anglais ; constantes partagées gelées (`Object.freeze`) en
  `UPPER_SNAKE_CASE` (`WALL`, `MAZE_LIMITS`, `PALETTE`).
- **JSDoc** obligatoire sur toute l'API publique (paramètres, retour, exceptions).
- **Erreurs** : validation stricte des entrées des modules ; lever `TypeError` (type
  invalide, argument absent) ou `RangeError` (valeur hors bornes). Messages en anglais,
  destinés au développeur, citant le nom du paramètre fautif. L'UI n'affiche jamais
  `error.message` : elle affiche un texte de ressource.
- **Pureté** : `src/maze/`, `src/game/`, `src/render/maze-geometry.js`,
  `src/render/raycaster.js`, `src/render/wall-textures.js`,
  `src/render/surface-textures.js` et `src/i18n/` n'accèdent ni
  au DOM, ni à `window`, ni à `document`, ni à `Math.random`, ni à `Date`. `src/game/`,
  `raycaster.js`, `wall-textures.js` et `surface-textures.js` (ni canvas, ni `ImageData`) n'accèdent
  pas non plus à `performance` ni à `requestAnimationFrame` : le temps et la planification
  des images sont injectés par `main.js` (`createGameLoop`).
- **Objets du jeu** : `Player`, `Intent` et les constantes exportées (`ACTION`,
  `KEY_BINDINGS`, `MOVEMENT`) sont gelés ; `stepPlayer` renvoie un nouveau joueur sans
  modifier l'ancien.
- **Clavier** : lire `KeyboardEvent.code` (position physique), jamais `event.key`.
  Sur `keydown` : `preventDefault()` uniquement sur une touche liée et jamais avec
  Meta, et avec Ctrl/Alt seulement pour flèches, Maj, Alt, Ctrl et F (Ctrl+F exclu ; ne pas casser les
  raccourcis navigateur ni Tab). Exceptions documentées : Alt+←/→ (navigation), keyup Alt, Espace. Sur `keyup` : toujours
  retirer l'action de l'ensemble, quels que soient les modificateurs, sans
  `preventDefault()` (pas de touche « collée »).
- **Attribut `hidden`** : la règle CSS `[hidden] { display: none !important; }` garantit
  qu'un élément masqué le reste malgré le `display` de sa classe.
- **Stockage** : aucun, hormis le cookie des meilleurs scores, lu et écrit par le seul
  `src/storage/score-store.js` (`document` et `location` injectés). La valeur lue est
  validée strictement (`parseScoreBook`), jamais décodée ni évaluée. `localStorage`,
  `sessionStorage`, `indexedDB` et `caches` sont interdits.
- **Sécurité UI** : valeurs dynamiques insérées via `textContent` uniquement, jamais
  `innerHTML`.
- **Compatibilité** : n'utiliser que des API disponibles en Node 20 (pas
  d'`import.meta.dirname` ni d'`import.meta.main` ; utiliser
  `fileURLToPath(import.meta.url)`).
- **Chemins** (outillage) : `path.resolve` + vérification de préfixe avec `path.sep`,
  jamais de comparaison de chaînes naïve (Windows).

## Ressources utilisateur
- Tous les textes affichés vivent dans `src/i18n/{fr,en,es,it,de,pt,zh,ja,ko}.js` : objets gelés
  à plat, mêmes clés et mêmes paramètres `{nom}` (vérifié par
  `tests/unit/i18n-locales.test.js`), clés pointées (`form.width`, `errors.seed`…).
  Toute nouvelle clé s'ajoute à tous les fichiers.
- Accès : `t(key, params)` (clé inconnue -> renvoie la clé, jamais d'exception).
- `index.html` ne contient aucun texte visible en dur (seule exception : `<title>` et
  `<meta name="description">`, fixes en anglais) : les éléments portent
  `data-i18n="<clé>"` (rempli en `textContent`) ou `data-i18n-aria-label="<clé>"`
  (rempli en `aria-label`) via `applyTranslations(root)`. `document.title` est renseigné
  par `main.js` via `t('app.title')`.
- Langue : français par défaut ; au chargement, `detectLocale(navigator.languages)` choisit
  la première langue du navigateur si elle est prise en charge (9 langues : fr, en, es, it,
  de, pt, zh, ja, ko), sinon l'anglais. Toute variante de `zh` donne le chinois simplifié.
  Le pied de page porte un drapeau par langue (`#lang-flags`), sans stockage (la langue
  n'est pas conservée). L'attribut `lang` reçoit `localeTag(code)` (`zh` -> `zh-Hans`).
  `main.js` rafraîchit les textes dynamiques visibles dans `selectLocale(code)` : tout
  nouveau texte dynamique affiché hors vue FPS doit y être rafraîchi.
- Ajouter une langue : nouveau fichier `src/i18n/<code>.js` de mêmes clés, à enregistrer
  dans `LOCALES`, `LOCALE_CODES` et `detectLocale` de `i18n.js`, avec son drapeau dans
  `FLAGS` (`flags.js`) ; compléter `localeTag` et une police `:lang()` (`styles.css`) si
  besoin.
- Les messages de console de l'outillage (`scripts/`) et les messages d'erreur
  développeur ne passent pas par `fr.js`.

## Documentation
- Plan de conception de chaque fonctionnalité : `docs/design/<feature>.md` (agent
  `concepteur`), découpage éventuel : `docs/design/<feature>-lots.md` (agent `lead-tech`).
- Mettre à jour `AGENTS.md` et `docs/agents/*.md` quand une fonctionnalité change
  l'architecture, les commandes, les conventions ou l'outillage.
- Documentation en français ; code et commentaires de code en anglais.
