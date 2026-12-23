# Lots : langues zh, ja, ko

Plan : `docs/design/langues-zh-ja-ko.md`. Trois développeurs en parallèle, périmètres
exclusifs. Aucun lot ne touche `tests/` (rôle des testeurs, §8) ni ne committe.

## Lot 1 — socle et docs (complexité M)
- `src/i18n/i18n.js`, `src/i18n/flags.js`, `src/main.js`, `src/styles.css`
- `AGENTS.md`, `README.md`
- `docs/agents/conventions.md`, `architecture.md`, `decisions.md`, `testing.md`
- Contenu : §2 (hors fichiers de langue), §3, §4, §5, §7.

## Lot 2 — textes chinois et japonais (complexité M)
Périmètre : `src/i18n/zh.js`, `ja.js` (nouveaux). Contenu : §6, limites du §4.

## Lot 3 — texte coréen (complexité M)
Périmètre : `src/i18n/ko.js` (nouveau). Contenu : §6, limites du §4.

## Contrats entre lots
- Exports nommés : `export const zh`, `ja`, `ko` = `Object.freeze({ … })`, importés par le
  lot 1 depuis `./zh.js`, `./ja.js`, `./ko.js`. Les fichiers de langue n'importent rien.
- Clés : celles de `fr.js`, toutes, dans le même ordre. Valeurs : chaînes non vides.
- Paramètres : mêmes `{nom}` que `fr.js`, clé par clé, même nombre d'occurrences
  (`{count}`, `{current}`, `{difficulty}`, `{height}`, `{max}`, `{min}`, `{rank}`,
  `{required}`, `{seed}`, `{total}`, `{value}`, `{version}`, `{width}`).
- Inchangés par rapport à `fr.js` : `app.title`, symboles tactiles, `scores.sizeValue`,
  `replay.time`.
- `lang.name` : `简体中文`, `日本語`, `한국어`.
- Constantes (lot 1) : `LOCALE_CODES = ['fr','en','es','it','de','pt','zh','ja','ko']`,
  même ordre dans `LOCALES` et `FLAGS` ; `DEFAULT_LOCALE` reste `'fr'`.
- Fonction (lot 1) : `localeTag(code: unknown): string` exportée par `i18n.js`
  (`'zh'` donne `'zh-Hans'`, code connu inchangé, sinon `DEFAULT_LOCALE`).

## Contrôles autonomes (Git Bash, à la racine du dépôt)
Lots 2 et 3 (lot 3 : remplacer `zh ja` par `ko`) :

```bash
node --input-type=module -e '
import { fr } from "./src/i18n/fr.js";
const p = (s) => (s.match(/\{\w+\}/g) ?? []).sort().join();
let ko = 0;
for (const code of process.argv.slice(1)) {
  const r = (await import(`./src/i18n/${code}.js`))[code];
  const bad = Object.keys(fr).filter((k) => typeof r[k] !== "string" || !r[k].trim() || p(r[k]) !== p(fr[k]));
  const order = Object.keys(r).join() === Object.keys(fr).join();
  if (bad.length || !order || !Object.isFrozen(r)) ko = 1;
  console.log(code, { bad, order, frozen: Object.isFrozen(r) });
}
process.exit(ko);
' zh ja
```

Lot 1 (`i18n.js` n'est pas importable sans les lots 2 et 3 : syntaxe et drapeaux seuls) :

```bash
for f in src/i18n/i18n.js src/i18n/flags.js src/main.js; do node --check "$f" || exit 1; done
node --input-type=module -e 'import { FLAGS } from "./src/i18n/flags.js"; console.log(Object.keys(FLAGS).join())'
```

Intégration : `npm test` seulement une fois les trois lots réunis. Des tests qui figent six
langues (liste du §8) échoueront jusqu'au passage des testeurs : échecs attendus.
