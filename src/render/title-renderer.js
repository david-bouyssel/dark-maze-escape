// Illustration de l'écran titre : pixel art fixe en fausse 3D (couloir en perspective, monstre
// qui dépasse à moitié d'un angle). Dessin dans une grille 160×100, peint par fillRect entiers ;
// aucune image, aucune animation, aucun texte utilisateur.
import { PALETTE } from './palette.js';

/** Grille de l'illustration (taille logique, en pixels de pixel art). */
export const TITLE_ART = Object.freeze({ width: 160, height: 100 });

const DEFAULT_CSS_WIDTH = 480;
// Matrice de tramage de Bayer 4×4 : seuil de chaque pixel de la grille.
const BAYER = Object.freeze([0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]);
// Une unité verticale du couloir vaut 1.6 unité horizontale.
const DEPTH_Y_SCALE = 1.6;
// Distances d des joints entre bandes de profondeur.
const JOINTS = Object.freeze([14, 24, 48, 68]);
// Bandes de profondeur (d > 68, > 48, > 24, > 14) : [couleur A, couleur B, seuil de tramage].
// B est utilisée si le seuil de Bayer du pixel est inférieur au seuil.
const WALL_BANDS = Object.freeze([
  ['titleWall', 'wall', 8],
  ['wall', 'textureGroove', 4],
  ['wall', 'textureGroove', 12],
  ['textureGroove', 'titleBackground', 8],
]);
const FLOOR_BANDS = Object.freeze([
  ['floorAlt', 'textureGroove', 6],
  ['floorAlt', 'titleBackground', 4],
  ['floorAlt', 'titleBackground', 8],
  ['floorAlt', 'titleBackground', 12],
]);
const CEILING_BANDS = Object.freeze(FLOOR_BANDS.map(([, b, n]) => ['ceilingLine', b, n]));
// Abscisse de l'angle où la tête dépasse, et colonnes du passage latéral.
const HEAD_X = 148;
const PASSAGE_X = Object.freeze({ from: 128, to: 148 });

/**
 * Dessine l'illustration dans le canvas : taille CSS lue (repli : parent, puis 480), un pixel
 * de la grille = k pixels réels, devicePixelRatio pris en compte. Ne lève jamais.
 * @param {HTMLCanvasElement} canvas
 * @param {{ palette?: object }} [options]  palette : surcharge partielle de PALETTE
 */
export function drawTitleArt(canvas, options) {
  try {
    draw(canvas, options);
  } catch {
    // Canvas non pris en charge ou argument invalide : pas d'illustration.
  }
}

function draw(canvas, options) {
  const palette = { ...PALETTE, ...(options?.palette ?? {}) };
  const width = canvas.clientWidth || canvas.parentElement?.clientWidth || DEFAULT_CSS_WIDTH;
  const ratio = globalThis.devicePixelRatio > 0 ? globalThis.devicePixelRatio : 1;
  const scale = Math.max(1, Math.round((width * ratio) / TITLE_ART.width));
  canvas.width = TITLE_ART.width * scale;
  canvas.height = TITLE_ART.height * scale;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return;
  }
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  paintRows(ctx, buildGrid(palette));
}

/** Grille de couleurs, ligne après ligne ; couches peintes dans l'ordre du dessin. */
function buildGrid(p) {
  const { width: W, height: H } = TITLE_ART;
  const cells = new Array(W * H).fill(p.titleBackground);
  const put = (x, y, color) => {
    if (x >= 0 && x < W && y >= 0 && y < H) cells[y * W + x] = color;
  };
  const rect = (x, y, w, h, color) => {
    for (let j = y; j < y + h; j += 1) {
      for (let i = x; i < x + w; i += 1) put(i, j, color);
    }
  };
  const each = (fn) => {
    for (let y = 0; y < H; y += 1) {
      for (let x = 0; x < W; x += 1) fn(x, y);
    }
  };

  // 1. Couloir, vu en perspective.
  each((x, y) => put(x, y, corridorColor(p, x, y)));

  // 2. Passage latéral à droite (écrase le couloir).
  for (let y = 0; y < H; y += 1) {
    for (let x = PASSAGE_X.from; x < PASSAGE_X.to; x += 1) {
      if (y < 20) put(x, y, dither(p.ceilingLine, p.titleBackground, 4, x, y));
      else if (y < 80) put(x, y, dither(p.titleBackground, p.textureGroove, 6, x, y));
      else if (y < 92) put(x, y, dither(p.floorAlt, p.titleBackground, 4, x, y));
    }
  }
  for (let y = 20; y < 80; y += 1) {
    put(PASSAGE_X.from, y, p.titleWall);
    put(PASSAGE_X.to - 1, y, p.titleWall);
  }

  // 3. Tête, visible seulement à gauche de l'angle : halo puis peau et contour.
  each((x, y) => {
    if (x >= HEAD_X) return;
    const e = ((x + 0.5 - HEAD_X) / 30) ** 2 + ((y + 0.5 - 48) / 23) ** 2;
    if (e > 1 && e <= 1.5) {
      if (bayer(x, y) < 5) put(x, y, p.titleGlow);
    } else if (e <= 1) {
      if (e > 0.88) put(x, y, p.titleBackground);
      else put(x, y, dither(p.titleSkin, p.titleSkinDark, y >= 52 ? 8 : 3, x, y));
    }
  });

  // 4. Corne.
  rect(133, 24, 6, 4, p.titleTooth);
  rect(131, 21, 5, 3, p.titleTooth);
  rect(129, 18, 4, 3, p.titleTooth);
  rect(128, 15, 2, 3, p.titleTooth);

  // 5. Œil, pupille et sourcils.
  each((x, y) => {
    if (((x + 0.5 - 133) / 6) ** 2 + ((y + 0.5 - 42) / 4) ** 2 <= 1) put(x, y, p.titleEye);
  });
  rect(132, 39, 2, 7, p.titleBackground);
  rect(125, 35, 8, 2, p.titleBackground);
  rect(132, 37, 9, 2, p.titleBackground);

  // 6. Gueule et dents.
  rect(127, 55, 21, 10, p.titleBackground);
  for (const t of [128, 134, 140]) {
    rect(t, 55, 4, 2, p.titleTooth);
    rect(t + 1, 57, 2, 2, p.titleTooth);
  }
  for (const t of [131, 137, 143]) {
    rect(t, 63, 4, 2, p.titleTooth);
    rect(t + 1, 61, 2, 2, p.titleTooth);
  }

  // 7. Doigts agrippés à l'arête, devant le mur.
  for (const y of [71, 77, 83]) {
    rect(143, y, 11, 3, p.titleSkin);
    rect(143, y + 3, 11, 1, p.titleBackground);
    rect(141, y + 1, 2, 2, p.titleTooth);
  }

  return cells;
}

/** Couleur du couloir (murs, sol, plafond, fond et joints) au pixel (x, y). */
function corridorColor(p, x, y) {
  const dx = Math.abs(x + 0.5 - 80);
  const dy = Math.abs(y + 0.5 - 50) * DEPTH_Y_SCALE;
  const d = Math.max(dx, dy);
  const wall = dx >= dy;
  const jointed = JOINTS.some((h) => (wall ? h - 1 : h - 1.6) < d && d <= h);
  if (jointed) return p.titleBackground;
  const band = d > 68 ? 0 : d > 48 ? 1 : d > 24 ? 2 : d > 14 ? 3 : -1;
  if (band < 0) return p.titleBackground;
  let spec;
  if (wall) spec = WALL_BANDS[band];
  else spec = (y < 50 ? CEILING_BANDS : FLOOR_BANDS)[band];
  const [a, b, n] = spec;
  return dither(p[a], p[b], n, x, y);
}

/** Seuil de tramage Bayer du pixel (x, y). */
function bayer(x, y) {
  return BAYER[(y % 4) * 4 + (x % 4)];
}

/** Couleur b si le seuil de Bayer du pixel est inférieur à n, sinon a. */
function dither(a, b, n, x, y) {
  return bayer(x, y) < n ? b : a;
}

/** Peint la grille ligne par ligne, par segments de couleur identique (fillRect entiers). */
function paintRows(ctx, cells) {
  const { width: W, height: H } = TITLE_ART;
  for (let y = 0; y < H; y += 1) {
    let x = 0;
    while (x < W) {
      const color = cells[y * W + x];
      let end = x + 1;
      while (end < W && cells[y * W + end] === color) end += 1;
      ctx.fillStyle = color;
      ctx.fillRect(x, y, end - x, 1);
      x = end;
    }
  }
}
