import { en } from './en.js';
import { fr } from './fr.js';

/** Langues disponibles : code -> ressources. */
const LOCALES = Object.freeze({ fr, en });
export const DEFAULT_LOCALE = 'fr';
let currentLocale = DEFAULT_LOCALE;

/** @returns {string} code de la langue courante ('fr' ou 'en') */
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
 * Langue initiale d'après les langues du navigateur : français si la première
 * est une variante du français, anglais pour toute autre langue connue,
 * français si l'information manque.
 * @param {unknown} languages navigator.languages
 * @returns {string}
 */
export function detectLocale(languages) {
  if (!Array.isArray(languages) || typeof languages[0] !== 'string') {
    return DEFAULT_LOCALE;
  }
  return /^fr(-|$)/i.test(languages[0]) ? 'fr' : 'en';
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
  if (!params) {
    return template;
  }
  return template.replace(PARAM_PATTERN, (match, name) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match,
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
