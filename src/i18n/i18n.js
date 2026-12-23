import { de } from './de.js';
import { en } from './en.js';
import { es } from './es.js';
import { fr } from './fr.js';
import { it } from './it.js';
import { ja } from './ja.js';
import { ko } from './ko.js';
import { pt } from './pt.js';
import { zh } from './zh.js';

/** Langues disponibles : code -> ressources. */
const LOCALES = Object.freeze({ fr, en, es, it, de, pt, zh, ja, ko });
export const DEFAULT_LOCALE = 'fr';
/** Codes des langues, dans l'ordre des drapeaux et de nextLocale. */
export const LOCALE_CODES = Object.freeze(['fr', 'en', 'es', 'it', 'de', 'pt', 'zh', 'ja', 'ko']);
let currentLocale = DEFAULT_LOCALE;

/** @returns {string} code de la langue courante (fr, en, es, it, de, pt, zh, ja ou ko) */
export function getLocale() {
  return currentLocale;
}

/**
 * Change la langue courante. Code inconnu -> ignoré.
 * @param {unknown} code
 * @returns {boolean} true si la langue a changé de valeur valide
 */
export function setLocale(code) {
  if (typeof code !== 'string' || !Object.hasOwn(LOCALES, code)) {
    return false;
  }
  currentLocale = code;
  return true;
}

/**
 * Langue initiale d'après la première langue du navigateur : sa variante prise en
 * charge (fr, en, es, it, de, pt, zh, ja, ko), anglais pour toute autre langue, français si
 * l'information manque.
 * @param {unknown} languages navigator.languages
 * @returns {string}
 */
export function detectLocale(languages) {
  if (!Array.isArray(languages) || typeof languages[0] !== 'string') {
    return DEFAULT_LOCALE;
  }
  const match = /^(fr|en|es|it|de|pt|zh|ja|ko)(-|$)/i.exec(languages[0]);
  return match === null ? 'en' : match[1].toLowerCase();
}

/**
 * Valeur BCP 47 de l'attribut `lang` pour un code de langue. Le chinois est précisé en
 * simplifié (`zh-Hans`), pour que le navigateur choisisse la bonne forme des idéogrammes.
 * Code inconnu -> langue par défaut.
 * @param {unknown} code
 * @returns {string}
 */
export function localeTag(code) {
  if (typeof code !== 'string' || !Object.hasOwn(LOCALES, code)) {
    return DEFAULT_LOCALE;
  }
  return code === 'zh' ? 'zh-Hans' : code;
}

/**
 * Langue suivante dans le cycle. Code inconnu -> langue par défaut.
 * @param {unknown} code
 * @returns {string}
 */
export function nextLocale(code) {
  const index = LOCALE_CODES.indexOf(code);
  return index === -1 ? DEFAULT_LOCALE : LOCALE_CODES[(index + 1) % LOCALE_CODES.length];
}

/**
 * Nom d'une langue dans sa propre langue ('lang.name'). Code inconnu -> le code.
 * @param {unknown} code
 * @returns {string}
 */
export function localeName(code) {
  if (typeof code !== 'string' || !Object.hasOwn(LOCALES, code)) {
    return String(code);
  }
  return LOCALES[code]['lang.name'];
}

const PARAM_PATTERN = /\{(\w+)\}/g;

/**
 * Renvoie le texte associé à une clé, avec remplacement des paramètres {nom}.
 * Clé inconnue -> la clé elle-même (jamais d'exception).
 * Paramètre absent -> le motif {nom} est laissé tel quel.
 * @param {string} key
 * @param {Record<string, unknown>} [params]
 * @returns {string}
 */
export function t(key, params) {
  const resources = LOCALES[currentLocale];
  const template = Object.prototype.hasOwnProperty.call(resources, key) ? resources[key] : null;
  if (typeof template !== 'string') {
    return String(key);
  }
  const merged = { ...params };
  return template.replace(PARAM_PATTERN, (match, name) =>
    Object.prototype.hasOwnProperty.call(merged, name) ? String(merged[name]) : match,
  );
}

/**
 * Applique les traductions sous `root` (et seulement sous lui) :
 * - [data-i18n] -> textContent
 * - [data-i18n-aria-label] -> attribut aria-label
 * @param {Document | Element} root
 */
export function applyTranslations(root) {
  for (const element of root.querySelectorAll('[data-i18n]')) {
    element.textContent = t(element.getAttribute('data-i18n'));
  }
  for (const element of root.querySelectorAll('[data-i18n-aria-label]')) {
    element.setAttribute('aria-label', t(element.getAttribute('data-i18n-aria-label')));
  }
}
