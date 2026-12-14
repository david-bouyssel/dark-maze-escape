// Injecte la version de release dans src/version.js à partir du dernier tag git.
// Tag absent ou invalide : fichier inchangé (`dev`), avertissement, code de sortie 0.
// Usage : node scripts/write-version.mjs
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const TAG_PATTERN = /^v?(\d{1,4}\.\d{1,4}\.\d{1,4})$/;

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const versionFile = path.resolve(scriptDir, '..', 'src', 'version.js');

/**
 * Contenu du module `src/version.js` pour un tag de release.
 * Le tag doit être `X.Y.Z` (chiffres, 1 à 4 par champ) avec un `v` facultatif ;
 * le `v` n'est pas affiché.
 * @param {string} tag
 * @returns {string | null} contenu du module, ou `null` si le tag est invalide
 */
export function versionModule(tag) {
  if (typeof tag !== 'string') {
    return null;
  }
  const match = TAG_PATTERN.exec(tag);
  if (match === null) {
    return null;
  }
  return `// Généré au déploiement par scripts/write-version.mjs (tag de release) ; \`dev\` dans le dépôt.\nexport const APP_VERSION = '${match[1]}';\n`;
}

/**
 * Dernier tag git atteignable (sans shell).
 * @returns {string | null} tag, ou `null` si git ou le tag est absent
 */
function readLatestTag() {
  try {
    const output = execFileSync('git', ['describe', '--tags', '--abbrev=0'], {
      cwd: path.resolve(scriptDir, '..'),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return output.trim();
  } catch {
    return null;
  }
}

function main() {
  const tag = readLatestTag();
  const content = tag === null ? null : versionModule(tag);
  if (content === null) {
    console.warn('Version : aucun tag valide (X.Y.Z), src/version.js inchangé (dev).');
    return;
  }
  writeFileSync(versionFile, content, 'utf8');
  console.log(`Version écrite : ${tag}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main();
}
