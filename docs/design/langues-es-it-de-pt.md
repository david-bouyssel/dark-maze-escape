# Langues es, it, de, pt (plan court, item 1)

## Résumé
Ajouter espagnol, italien, allemand, portugais à l'i18n (6 langues : fr, en, es, it, de, pt). Ressources + sélection/détection + cycle minimal du bouton existant. Hors périmètre : drapeaux (item 2), touche de carte Tab (item 4, garder « M » dans les textes d'aide), stockage de la langue (aucun).

## Fichiers touchés
- Nouveaux : `src/i18n/es.js`, `it.js`, `de.js`, `pt.js` (mêmes clés que `fr.js`, même forme d'export que `en.js`).
- `src/i18n/i18n.js` : `LOCALES = { fr, en, es, it, de, pt }` ; exports `LOCALE_CODES` (ordre fr,en,es,it,de,pt), `nextLocale(code)` (cycle, inconnu -> DEFAULT_LOCALE), `localeName(code)` (lit `lang.name` de la langue cible) ; `detectLocale` étendu ; doc JSDoc à jour.
- `fr.js`, `en.js` : remplacer `lang.switch` par `lang.name` (nom de la langue dans sa propre langue : Français, English, Español, Italiano, Deutsch, Português) ; `lang.switchLabel` devient `'... {language}'` (ex. fr « Passer l’interface en {language} »).
- `src/main.js` : `toggleLocale` -> `setLocale(nextLocale(getLocale()))` ; `applyLocale` pose pour le bouton `textContent = localeName(next)`, `aria-label = t('lang.switchLabel', {language})`, `lang = next`.
- `src/index.html` : retirer `data-i18n`/`data-i18n-aria-label` du bouton `#lang-toggle-button` (rempli par `applyLocale`) ; reste du pied de page inchangé.
- `docs/agents/conventions.md` (l.59) et `AGENTS.md` : mentionner 6 langues, cycle du bouton.

## Comportement
- `detectLocale(languages)` : regarde la première langue seulement ; `/^(fr|en|es|it|de|pt)(-|$)/i` -> ce code (minuscules) ; autre langue connue -> `en` (comportement actuel) ; absent/invalide -> `fr`. `frisian`, `deutsch` ne matchent pas.
- Touches : `fr` AZERTY (Z S, A E, Q D) ; `en/es/it/de/pt` (W S, Q E, A D) ; clé de carte reste « M » partout. `de` : libellés QWERTZ identiques à en (W A S D).
- Toutes les clés identiques à `fr.js`, placeholders `{x}` identiques par clé, aucune valeur vide ; textes naturels, pas de traduction mot à mot des sous-titres de sons.
- Bouton : affiche le nom de la langue suivante du cycle ; 6 clics ramènent à la langue d'origine. Le reste de `toggleLocale` inchangé.

## Tests (testeur)
Unitaires (`tests/unit/i18n-locales.test.js`, à étendre) :
- parité : pour chaque locale, ensemble de clés == celui de `fr` ; pour chaque clé, ensemble de `{x}` == celui de `fr` ; valeurs `string` non vides.
- `lang.name` distinct et non vide par locale ; `lang.switchLabel` contient `{language}` partout.
- `setLocale` accepte es/it/de/pt, `t()` change ; invalides toujours `false`.
- `detectLocale` : `es`, `es-MX`, `it-IT`, `de-AT`, `pt-BR`, `PT-pt` -> code attendu ; `en-US`, `ja`, `frisian` -> `en` ; `['de','fr']` -> `de` ; undefined/null/[]/'fr'/3/[null]/{} -> `fr`.
- `nextLocale` : ordre fr->en->es->it->de->pt->fr ; code inconnu -> `fr`. `localeName` : nom propre de chaque langue.
- Clés de touches : `fr` contient Z/Q, les autres W/A, aucune ne change « M ».
Existants à adapter :
- `tests/functional/screens-navigation.test.js` l.163-193 : le bouton cycle désormais ; test 1 (en-US, 1 clic) -> attendu `es` et `lang` du bouton `it` (plus `fr`/`en`) ; test 2 : 1 clic -> `en`, 6 clics -> retour `fr`. Ajouter un test navigateur `['de-DE']` -> `documentElement.lang === 'de'`.
- Grep des anciennes valeurs : `lang.switch`, `'Français'`, `Switch the interface` (aucun test hors fonctionnel ci-dessus trouvé) ; `tests/unit/version-footer.test.js` l.60 (regex du bouton avec `[^>]*`) doit rester vert.
- Tout test comparant les libellés de touches ou `detectLocale(['de'...]) === 'en'` (l.73 : `de`, `es-ES` attendus `en` -> remplacer par `ja`, `zh-CN`).

## Risques
- Qualité des traductions (relecture humaine conseillée).
- Longueur des textes allemands/portugais : débordement possible dans règles, bilan, boutons tactiles (vérifier en item 2).
- `lang.switch` supprimé : grep final sur tout `src/` et `tests/` pour aucune référence résiduelle.
