// Navigation entre écrans : identifiants et transitions autorisées. Pur, n'importe rien.

/** Écrans de l'application. */
export const SCREEN = Object.freeze({
  VERSION: 'version', // choix de la version (Fuite / Chasse), écran initial sans lien
  TITLE: 'title', // écran titre
  SETUP: 'setup', // choix du labyrinthe (vue de dessus)
  PLAY: 'play', // vue FPS (manche, pause, animation de victoire, écran de fin)
  REPLAY: 'replay', // replay de la partie terminée
  SCORES: 'scores', // meilleurs scores
  RULES: 'rules', // règles du jeu
});

/** from -> liste gelée des écrans atteignables. */
export const SCREEN_TRANSITIONS = Object.freeze({
  [SCREEN.VERSION]: Object.freeze([SCREEN.TITLE]),
  [SCREEN.TITLE]: Object.freeze([SCREEN.SETUP, SCREEN.SCORES, SCREEN.RULES, SCREEN.VERSION]),
  [SCREEN.SETUP]: Object.freeze([SCREEN.TITLE, SCREEN.PLAY]),
  [SCREEN.PLAY]: Object.freeze([SCREEN.SETUP, SCREEN.REPLAY]),
  [SCREEN.REPLAY]: Object.freeze([SCREEN.PLAY, SCREEN.SETUP]),
  [SCREEN.SCORES]: Object.freeze([SCREEN.TITLE]),
  [SCREEN.RULES]: Object.freeze([SCREEN.TITLE]),
});

const SCREEN_IDS = Object.freeze(Object.values(SCREEN));

/** true si value est un identifiant d'écran (liste blanche, jamais d'exception). */
export function isScreen(value) {
  return SCREEN_IDS.includes(value);
}

/** true si la transition from -> to est autorisée ; false sinon (jamais d'exception). */
export function canNavigate(from, to) {
  return isScreen(from) && SCREEN_TRANSITIONS[from].includes(to);
}

/**
 * Écran suivant : to si la transition est autorisée, sinon from (même valeur).
 * @throws {TypeError} from ou to n'est pas un écran
 */
export function navigate(from, to) {
  if (!isScreen(from) || !isScreen(to)) {
    throw new TypeError('from and to must be screen identifiers');
  }
  return canNavigate(from, to) ? to : from;
}
