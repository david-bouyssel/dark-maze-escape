// Persistance des meilleurs scores (ScoreBook : Fuite et Chasse) dans un cookie limité au chemin de l'application.
// Seul fichier de src/ qui lit ou écrit un cookie. document et location sont injectés :
// aucun accès global. Ne lève jamais : en cas d'échec, le jeu garde les scores en mémoire.

import { cookiePath, emptyScoreBook, parseScoreBook, serializeScoreBook } from '../game/score.js';

/** Nom et durée de vie (s, un an) du cookie des scores. */
export const SCORE_COOKIE = Object.freeze({ name: 'labyrinthe_sombre_scores', maxAge: 31536000 });

function readCookieText(env) {
  try {
    const text = env.document.cookie;
    return typeof text === 'string' ? text : '';
  } catch {
    return '';
  }
}

/**
 * Store des scores.
 * @param {{ document: { cookie: string }, location: { pathname: string, protocol: string } }} env
 * @returns {{ load(): object, save(book: object): boolean }} gelé ; ne lève jamais
 */
export function createScoreStore(env) {
  /** ScoreBook relu du cookie ; absent, en double ou invalide -> classements vides. */
  function load() {
    try {
      const values = [];
      for (const part of readCookieText(env).split(';')) {
        const pair = part.trim();
        const separator = pair.indexOf('=');
        if (separator !== -1 && pair.slice(0, separator) === SCORE_COOKIE.name) {
          values.push(pair.slice(separator + 1));
        }
      }
      if (values.length !== 1) {
        return emptyScoreBook();
      }
      return parseScoreBook(values[0]) ?? emptyScoreBook();
    } catch {
      return emptyScoreBook();
    }
  }

  /** Écrit les deux classements ; false si la sérialisation ou l'écriture échoue. */
  function save(book) {
    try {
      const value = serializeScoreBook(book);
      const path = cookiePath(env.location.pathname);
      const secure = env.location.protocol === 'https:' ? '; Secure' : '';
      env.document.cookie =
        `${SCORE_COOKIE.name}=${value}; Path=${path}; Max-Age=${SCORE_COOKIE.maxAge}; SameSite=Strict${secure}`;
      return true;
    } catch {
      return false;
    }
  }

  return Object.freeze({ load, save });
}
