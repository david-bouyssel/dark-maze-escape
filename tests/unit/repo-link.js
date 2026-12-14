// Seule URL externe admise dans src/ : le lien cliquable vers le dépôt (aucun chargement
// automatique). Les scans statiques retirent cette balise exacte, rien d'autre.
export const REPO_URL = 'https://github.com/david-bouyssel/dark-maze-escape';
export const REPO_LINK = `<a href="${REPO_URL}" target="_blank" rel="noopener noreferrer" data-i18n="footer.repo"></a>`;
export const withoutRepoLink = (code) => code.replace(REPO_LINK, '');
