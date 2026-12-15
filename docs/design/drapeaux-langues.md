# Drapeaux de langue dans le pied de page (plan court)

Prérequis : item 1 fait (`LOCALE_CODES` exporté par `src/i18n/i18n.js`, clé `lang.name` = nom de la langue dans sa propre langue, présente dans les 6 locales). Pas de réserve.

## Résumé
Remplacer `#lang-toggle-button` (bascule fr/en) par une rangée de 6 boutons-drapeaux (fr, en, es, it, de, pt). Clic = choisir cette langue. Aucun fichier image, aucun emoji (illisibles sous Windows) : SVG généré en code.

## Fichiers touchés
- `src/i18n/flags.js` (nouveau) : `FLAGS` = descripteurs de données par code : `{ viewBox:'0 0 3 2', shapes:[{x,y,w,h,fill}|{d,fill,stroke?}] }`. Fonction `createFlagSvg(doc, code)` : construit l'élément via `createElementNS('http://www.w3.org/2000/svg', …)` (pas d'`innerHTML`), `aria-hidden="true"`, `focusable="false"`. Code inconnu : retourne `null`. Sans dépendance, sans texte.
  - FR : 3 bandes verticales bleu/blanc/rouge. IT : vert/blanc/rouge. ES : rouge/jaune/rouge horizontales (jaune 2x large). DE : noir/rouge/or horizontales. PT : bande verte (2/5) + rouge (3/5) verticales, pastille jaune simple optionnelle. EN : Union Jack simplifié (fond bleu, diagonales blanches, croix blanche, croix rouge).
  - Couleurs sombres/ternes cohérentes avec la palette ; contour fin clair pour que le blanc ressorte sur fond sombre.
- `src/index.html` : dans le `<footer>`, remplacer le `<p><button id="lang-toggle-button">…` par `<p id="lang-flags" role="group" data-i18n-aria-label="lang.groupLabel"></p>` (boutons créés par JS).
- `src/main.js` : à `init`, pour chaque code de `LOCALE_CODES` créer `<button type="button" class="flag-button" data-lang="<code>">` + SVG. `applyLocale()` : pour chaque bouton, `lang = code`, `aria-label = nom` (`t('lang.name')` ne donne que la langue courante : lire le nom de chaque locale directement dans son dictionnaire exporté, ex. via un helper `getLocaleName(code)` dans `i18n.js`), `title` identique, `aria-pressed = (code === getLocale())`. Remplacer `toggleLocale` par `selectLocale(code)` (même corps, `setLocale(code)` ; no-op si déjà courante). Supprimer `langToggleButton`. Pas de stockage.
- `src/i18n/i18n.js` : `getLocaleName(code)` si absent. `fr.js`/`en.js`/… : ajouter `lang.groupLabel` ("Langue" / "Language" / …) dans les 6 locales ; supprimer `lang.switch` et `lang.switchLabel` (6 locales).
- `src/styles.css` : `.flag-button` : fond transparent, bordure 1px discrète, padding 2px, `svg` ~24x16 px, `display:inline-flex`, gap entre boutons ; `[aria-pressed="true"]` : bordure/contour claire + opacité 1 ; non sélectionné : opacité ~0.6 ; `:hover`/`:focus-visible` visibles. Cible tactile >= 32 px de large si possible.

## Comportement
Rangée de 6 drapeaux centrée dans le pied de page. Langue courante : `aria-pressed="true"` + style marqué. Clic : tous les textes, titre de page, `html lang`, pied de page et textes dynamiques sont retraduits (comme l'ancien toggle) ; `aria-pressed` mis à jour. Clavier : Tab + Entrée/Espace.

## Tests
Unitaires (`tests/unit/flags.test.js`) : un descripteur par code de `LOCALE_CODES` ; formes non vides, couleurs `#hex` valides ; `createFlagSvg` avec faux document : namespace SVG, `aria-hidden`, `viewBox`, nombre d'enfants ; code inconnu -> `null` ; aucun `innerHTML`. `getLocaleName` : non vide pour chaque code. Parité des clés i18n (`lang.name`, `lang.groupLabel`) dans les 6 locales.
Fonctionnels (adapter le faux DOM de `loadMain` si besoin pour `createElementNS`/`setAttribute`/`dataset`) : 6 boutons créés dans `#lang-flags` ; navigateur `en-US` -> bouton `en` pressé, `fr` non ; clic sur `fr` -> `html lang` = `fr`, textes français, `aria-pressed` inversé ; clic sur la langue courante : rien ne change ; chaque bouton a `lang` = son code et un `aria-label` non vide égal à son nom propre.
Tests à adapter :
- `tests/functional/screens-navigation.test.js:163-193` (2 tests utilisant `lang-toggle-button`) : cliquer le bouton `[data-lang=...]` ; l'assertion `.lang === 'en'` devient `aria-pressed`.
- `tests/unit/version-footer.test.js:60` : regex du footer à réécrire pour `<p id="lang-flags"…></p>`.
- Grep `lang.switch` dans `tests/` (parité i18n éventuelle) après suppression des clés.

## Critères visuels
- V1 : écran titre, bas de page : les 6 drapeaux sont visibles, reconnaissables (FR, EN, ES, IT, DE, PT) et lisibles (pas de blanc perdu sur fond sombre).
- V2 : le drapeau de la langue courante est visiblement mis en évidence (contour/opacité) par rapport aux 5 autres.
- V3 : clic sur un autre drapeau : les textes de l'écran titre changent de langue et la mise en évidence suit le drapeau cliqué.

## Risques
- Faux DOM des tests minimal : `createElementNS` absent -> prévoir une extension du harnais, ou injecter `doc` dans `createFlagSvg` (déjà le cas).
- Ordre : `LOCALE_CODES` doit exister (item 1). Si `lang.name` manque dans une locale, `getLocaleName` retombe sur le code en majuscules.
- Drapeaux = langues : sensibilité politique faible, acceptée (demande explicite).
