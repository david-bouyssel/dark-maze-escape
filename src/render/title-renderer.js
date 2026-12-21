// Illustrations des écrans titre et de version : pixel art fixe en fausse 3D. Trois scènes :
// Fuite (couloir en perspective, monstre qui dépasse à moitié d'un angle), Chasse (monstre de
// face touché par une boule qui explose) et choix de version (diptyque Fuite / Chasse). Dessin
// dans une grille 160×100, peint par fillRect entiers ; aucune image, aucune animation, aucun
// texte utilisateur, aucun aléa (chaque scène est une fonction pure de la palette).
import { PALETTE } from './palette.js';

/** Grille de l'illustration (taille logique, en pixels de pixel art). */
export const TITLE_ART = Object.freeze({ width: 160, height: 100 });

/** Scènes disponibles. */
export const TITLE_SCENE = Object.freeze({ ESCAPE: 'escape', SHOOTER: 'shooter', VERSION: 'version' });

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
// Abscisse de l'angle où la tête dépasse, et colonnes du passage latéral (scène Fuite).
const HEAD_X = 148;
const PASSAGE_X = Object.freeze({ from: 128, to: 148 });
// Éclats d'une explosion à l'échelle 1 : [dx, dy, largeur, hauteur], entre r = 10 et r = 14.
const BURST_SPARKS = Object.freeze([
  Object.freeze([0, -12, 1, 2]),
  Object.freeze([8, -8, 2, 1]),
  Object.freeze([12, -1, 2, 1]),
  Object.freeze([9, 8, 1, 1]),
  Object.freeze([-1, 12, 1, 2]),
  Object.freeze([-9, 7, 2, 1]),
  Object.freeze([-12, -2, 1, 1]),
  Object.freeze([-8, -9, 1, 2]),
]);
// Scène de version : dernière colonne du panneau gauche, fissure, première colonne du droit.
const VERSION_SPLIT = Object.freeze({ leftMax: 78, crack: 79, rightMin: 81 });

/**
 * Dessine l'illustration dans le canvas : taille CSS lue (repli : parent, puis 480), un pixel
 * de la grille = k pixels réels, devicePixelRatio pris en compte. Ne lève jamais.
 * @param {HTMLCanvasElement} canvas
 * @param {{ palette?: object, scene?: string }} [options]  palette : surcharge partielle de
 *   PALETTE ; scene : valeur de TITLE_SCENE (absente, inconnue ou non chaîne : Fuite)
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
  const scene = Object.values(TITLE_SCENE).includes(options?.scene) ? options.scene : TITLE_SCENE.ESCAPE;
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
  paintRows(ctx, buildGrid(palette, scene));
}

/** Grille de couleurs de la scène, ligne après ligne. */
function buildGrid(p, scene) {
  if (scene === TITLE_SCENE.SHOOTER) return buildShooterGrid(p);
  if (scene === TITLE_SCENE.VERSION) return buildVersionGrid(p);
  return buildEscapeGrid(p);
}

/**
 * Grille vide (fond) et outils de peinture bornés à [minX, maxX] (toute la largeur par défaut).
 * @returns {{ cells: string[], put: Function, rect: Function, each: Function }}
 */
function createGrid(p) {
  const { width: W, height: H } = TITLE_ART;
  const cells = new Array(W * H).fill(p.titleBackground);
  const tools = (minX, maxX) => {
    const put = (x, y, color) => {
      if (x >= minX && x <= maxX && y >= 0 && y < H) cells[y * W + x] = color;
    };
    const rect = (x, y, w, h, color) => {
      for (let j = y; j < y + h; j += 1) {
        for (let i = x; i < x + w; i += 1) put(i, j, color);
      }
    };
    const each = (fn) => {
      for (let y = 0; y < H; y += 1) {
        for (let x = Math.max(0, minX); x <= Math.min(W - 1, maxX); x += 1) fn(x, y);
      }
    };
    return { put, rect, each };
  };
  return { cells, tools, ...tools(0, W - 1) };
}

/** Scène Fuite : couloir, passage latéral, monstre qui dépasse de l'angle droit. */
function buildEscapeGrid(p) {
  const { height: H } = TITLE_ART;
  const { cells, put, rect, each } = createGrid(p);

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
  paintHead(each, put, p, { cx: HEAD_X, cy: 48, rx: 30, ry: 23, clipMaxX: HEAD_X });

  // 4. Corne.
  rect(133, 24, 6, 4, p.titleTooth);
  rect(131, 21, 5, 3, p.titleTooth);
  rect(129, 18, 4, 3, p.titleTooth);
  rect(128, 15, 2, 3, p.titleTooth);

  // 5. Œil, pupille et sourcils.
  paintEye(each, put, p, 133, 42, 6, 4);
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

/** Scène Chasse : monstre de face au fond du couloir, explosion sur sa tête, boule en vol. */
function buildShooterGrid(p) {
  const { cells, put, rect, each } = createGrid(p);

  // 1. Couloir plein largeur.
  each((x, y) => put(x, y, corridorColor(p, x, y)));

  // 2. Monstre de face : tête, cornes, sourcils, yeux, gueule.
  paintHead(each, put, p, { cx: 80, cy: 44, rx: 18, ry: 14, clipMaxX: Infinity });
  for (const [x, y, w, h] of [[66, 31, 5, 3], [64, 28, 4, 3], [63, 25, 2, 3]]) {
    rect(x, y, w, h, p.titleTooth);
    rect(160 - x - w, y, w, h, p.titleTooth);
  }
  rect(68, 35, 3, 1, p.titleBackground);
  rect(71, 36, 4, 1, p.titleBackground);
  rect(89, 35, 3, 1, p.titleBackground);
  rect(85, 36, 4, 1, p.titleBackground);
  for (const cx of [73, 87]) {
    paintEye(each, put, p, cx, 40, 3, 2);
    rect(cx - 1, 39, 1, 3, p.titleBackground);
  }
  rect(71, 50, 19, 6, p.titleBackground);
  for (const t of [72, 78, 84]) {
    rect(t, 50, 3, 1, p.titleTooth);
    rect(t + 1, 51, 1, 1, p.titleTooth);
  }
  for (const t of [75, 81, 87]) {
    rect(t, 55, 3, 1, p.titleTooth);
    rect(t + 1, 54, 1, 1, p.titleTooth);
  }

  // 3. Explosion de la boule précédente, sur le haut gauche de la tête.
  paintBurst(each, put, p, 64, 34, 1);

  // 4. Boule suivante, en vol vers le monstre, traînée en bas à droite.
  paintShot(each, put, p, 104, 70, 6);

  return cells;
}

/** Scène de version : à gauche la Fuite (porte au fond), à droite la Chasse, fissure au milieu. */
function buildVersionGrid(p) {
  const { height: H } = TITLE_ART;
  const { cells, tools } = createGrid(p);

  // Panneau gauche, Fuite : couloir comprimé, porte lumineuse, monstre qui guette au bord.
  const left = tools(0, VERSION_SPLIT.leftMax);
  left.each((x, y) => left.put(x, y, corridorColor(p, x, y, 40, 2)));
  left.rect(34, 41, 12, 18, p.exitFrame);
  left.rect(36, 43, 8, 15, p.exitGlow);
  left.rect(38, 47, 4, 7, p.exitCore);
  // Lueur de la porte sur le sol, tramée.
  for (let y = 59; y < 63; y += 1) {
    for (let x = 35 - (y - 59); x < 45 + (y - 59); x += 1) {
      if (bayer(x, y) < 4 - (y - 59)) left.put(x, y, p.exitGlow);
    }
  }
  // Œil au bord gauche, dans un halo rouge.
  left.each((x, y) => {
    const e = ((x + 0.5 - 6) / 7) ** 2 + ((y + 0.5 - 38) / 5) ** 2;
    if (e <= 1 && bayer(x, y) < 5) left.put(x, y, p.titleGlow);
  });
  paintEye(left.each, left.put, p, 6, 38, 3, 2);
  left.rect(6, 37, 1, 3, p.titleBackground);
  // Griffes agrippées au bord.
  for (const y of [62, 66, 70]) {
    left.rect(0, y - 1, 2, 3, p.titleSkinDark);
    left.rect(0, y, 2, 1, p.titleSkin);
    left.rect(2, y, 3, 1, p.titleTooth);
  }

  // Panneau droit, Chasse : monstre de face, explosion, boule.
  const right = tools(VERSION_SPLIT.rightMin, TITLE_ART.width - 1);
  right.each((x, y) => right.put(x, y, corridorColor(p, x, y, 120, 2)));
  paintHead(right.each, right.put, p, { cx: 120, cy: 46, rx: 12, ry: 10, clipMaxX: Infinity });
  for (const [x, y, w, h] of [[110, 35, 3, 2], [109, 33, 2, 2]]) {
    right.rect(x, y, w, h, p.titleTooth);
    right.rect(240 - x - w, y, w, h, p.titleTooth);
  }
  right.rect(112, 40, 3, 1, p.titleBackground);
  right.rect(126, 40, 3, 1, p.titleBackground);
  for (const cx of [115, 125]) {
    paintEye(right.each, right.put, p, cx, 43, 2, 1.5);
    right.rect(cx - 1, 42, 1, 2, p.titleBackground);
  }
  right.rect(114, 49, 12, 4, p.titleBackground);
  for (const t of [115, 119, 123]) right.rect(t, 49, 2, 1, p.titleTooth);
  for (const t of [117, 121]) right.rect(t, 52, 2, 1, p.titleTooth);
  paintBurst(right.each, right.put, p, 111, 38, 2 / 3);
  paintShot(right.each, right.put, p, 138, 70, 4);

  // Fissure : colonne gauche toujours sombre, lueur rouge tramée en zigzag.
  const all = tools(0, TITLE_ART.width - 1);
  for (let y = 0; y < H; y += 1) {
    all.put(VERSION_SPLIT.crack, y, p.titleBackground);
    all.put(VERSION_SPLIT.crack + 1, y, p.titleBackground);
    const lit = VERSION_SPLIT.crack + 1 + (Math.floor(y / 8) % 2);
    all.put(lit, y, dither(p.titleBackground, p.titleGlow, 6, lit, y));
  }

  return cells;
}

/**
 * Tête du monstre (ellipse) : halo rouge tramé autour, contour sombre, peau tramée plus
 * sombre en bas. Rien n'est peint à partir de clipMaxX.
 */
function paintHead(each, put, p, { cx, cy, rx, ry, clipMaxX }) {
  each((x, y) => {
    if (x >= clipMaxX) return;
    const e = ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2;
    if (e > 1 && e <= 1.5) {
      if (bayer(x, y) < 5) put(x, y, p.titleGlow);
    } else if (e <= 1) {
      if (e > 0.88) put(x, y, p.titleBackground);
      else put(x, y, dither(p.titleSkin, p.titleSkinDark, y >= cy + 4 ? 8 : 3, x, y));
    }
  });
}

/** Œil plein (ellipse de demi-axes rx, ry centrée en (cx, cy)). */
function paintEye(each, put, p, cx, cy, rx, ry) {
  each((x, y) => {
    if (((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1) put(x, y, p.titleEye);
  });
}

/**
 * Explosion centrée sur le pixel (cx, cy) : cœur jaune, anneau orange, bord rouge tramé
 * (pixel inchangé hors trame), éclats fixes. scale : 1 = rayons 3, 6, 9.
 */
function paintBurst(each, put, p, cx, cy, scale) {
  each((x, y) => {
    const d = Math.hypot(x - cx, y - cy);
    if (d <= 3 * scale) put(x, y, p.explosionCore);
    else if (d <= 6 * scale) put(x, y, p.explosionMid);
    else if (d <= 9 * scale && bayer(x, y) < 8) put(x, y, p.explosionEdge);
  });
  for (const [dx, dy, w, h] of BURST_SPARKS) {
    const sx = cx + Math.round(dx * scale);
    const sy = cy + Math.round(dy * scale);
    for (let j = 0; j < h; j += 1) {
      for (let i = 0; i < w; i += 1) put(sx + i, sy + j, p.explosionMid);
    }
  }
}

/**
 * Boule centrée sur le pixel (cx, cy), de rayon radius : traînée cyan tramée vers le bas à
 * droite (de plus en plus clairsemée), puis halo tramé, halo plein et cœur.
 */
function paintShot(each, put, p, cx, cy, radius) {
  const k = radius / 6;
  const from = { x: cx + 2 * k, y: cy + 2 * k };
  const to = { x: cx + 20 * k, y: cy + 26 * k };
  const steps = Math.max(4, Math.round(16 * k));
  each((x, y) => {
    for (let s = 0; s <= steps; s += 1) {
      const f = s / steps;
      const tx = from.x + (to.x - from.x) * f;
      const ty = from.y + (to.y - from.y) * f;
      const r = (radius * 0.6 + 0.5) * (1 - f) + 0.5;
      if (Math.hypot(x - tx, y - ty) <= r && bayer(x, y) < Math.round(10 * (1 - f)) + 1) {
        put(x, y, p.shotGlow);
        return;
      }
    }
  });
  each((x, y) => {
    const d = Math.hypot(x - cx, y - cy);
    if (d <= radius / 3) put(x, y, p.shotCore);
    else if (d <= (radius * 2) / 3) put(x, y, p.shotGlow);
    else if (d <= radius && bayer(x, y) < 6) put(x, y, p.shotGlow);
  });
}

/**
 * Couleur du couloir (murs, sol, plafond, fond et joints) au pixel (x, y). Point de fuite en
 * (cx, 50) ; xScale > 1 comprime le couloir en largeur (joints des murs élargis d'autant).
 */
function corridorColor(p, x, y, cx = 80, xScale = 1) {
  const dx = Math.abs(x + 0.5 - cx) * xScale;
  const dy = Math.abs(y + 0.5 - 50) * DEPTH_Y_SCALE;
  const d = Math.max(dx, dy);
  const wall = dx >= dy;
  const jointed = JOINTS.some((h) => (wall ? h - xScale : h - 1.6) < d && d <= h);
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
