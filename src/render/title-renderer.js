// Illustrations des écrans titre et de version : pixel art fixe en fausse 3D. Quatre scènes :
// Fuite (couloir en perspective, monstre qui dépasse à moitié d'un angle), Chasse (monstre de
// face touché par une boule qui explose), et les deux cartes de l'écran de version : fuyard à
// contre-jour devant la sortie, monstre entier qui prend une boule en plein torse. Dessin dans une grille 160×100, peint par fillRect entiers ; aucune image, aucune animation, aucun
// texte utilisateur, aucun aléa (chaque scène est une fonction pure de la palette).
import { PALETTE } from './palette.js';

/** Grille de l'illustration (taille logique, en pixels de pixel art). */
export const TITLE_ART = Object.freeze({ width: 160, height: 100 });

/** Scènes disponibles. */
export const TITLE_SCENE = Object.freeze({
  ESCAPE: 'escape',
  SHOOTER: 'shooter',
  VERSION_ESCAPE: 'version-escape',
  VERSION_SHOOTER: 'version-shooter',
});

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
  paintRows(ctx, options?.palette ? buildGrid(palette, scene) : cachedGrid(scene));
}

/** Grilles de la palette du jeu, par scène : un redimensionnement ne recalcule pas le dessin. */
const gridCache = new Map();

function cachedGrid(scene) {
  if (!gridCache.has(scene)) gridCache.set(scene, buildGrid(PALETTE, scene));
  return gridCache.get(scene);
}

/** Grille de couleurs de la scène, ligne après ligne. */
function buildGrid(p, scene) {
  if (scene === TITLE_SCENE.SHOOTER) return buildShooterGrid(p);
  if (scene === TITLE_SCENE.VERSION_ESCAPE) return buildVersionEscapeGrid(p);
  if (scene === TITLE_SCENE.VERSION_SHOOTER) return buildVersionShooterGrid(p);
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

/**
 * Carte « Fuite » : au fond, la sortie lumineuse ; un fuyard à contre-jour court vers elle ; au
 * premier plan à gauche, la tête du monstre sort du noir, tournée vers lui. Les motifs
 * importants tiennent dans les lignes 14 à 86 : le dessin peut être rogné en bandeau.
 */
function buildVersionEscapeGrid(p) {
  const { cells, put, each } = createGrid(p);
  const cx = 104;

  // 1. Couloir, pierre éclairée par la porte (de moins en moins loin d'elle).
  each((x, y) => {
    const base = corridorColor(p, x, y, cx);
    const d = Math.max(Math.abs(x + 0.5 - cx), Math.abs(y + 0.5 - 50) * DEPTH_Y_SCALE);
    const light = 1 - (d - 14) / 52;
    if (base === p.titleBackground || light <= 0) put(x, y, base);
    else if (bayer(x, y) < light * 6) put(x, y, p.exitGlow);
    else put(x, y, bayer(x, y) < 3 + light * 14 ? p.exitFrame : base);
    // Obscurité d'où sort le monstre, de plus en plus dense vers la gauche.
    if (bayer(x, y) < (84 - x) * 0.26) put(x, y, p.titleBackground);
  });

  // 2. Porte ouverte au fond : cadre, lueur, cœur blanc.
  each((x, y) => {
    const dx = Math.abs(x + 0.5 - cx);
    const dy = Math.abs(y + 0.5 - 50);
    if (dx > 14 || dy > 9) return;
    if (dx > 12 || y < 43) put(x, y, p.exitFrame);
    else put(x, y, dx < 7 || bayer(x, y) < 7 ? p.exitCore : p.exitGlow);
  });

  // 3. Nappe de lumière au sol, dans l'axe de la porte.
  each((x, y) => {
    if (y < 59) return;
    const spread = Math.abs(x + 0.5 - cx) / (y - 50);
    if (spread < 1.25 && bayer(x, y) < 13 - (y - 59) * 0.26) put(x, y, y < 68 ? p.exitCore : p.exitGlow);
  });

  // 4. Fuyard à contre-jour : ombre allongée vers nous, silhouette, liseré de lumière.
  each((x, y) => {
    if (y < 75) return;
    const half = 4 + (y - 75) * 0.34;
    if (Math.abs(x + 0.5 - (cx - 1 - (y - 75) * 0.12)) < half) {
      put(x, y, bayer(x, y) < 13 ? p.titleBackground : p.exitFrame);
    }
  });
  const runner = [
    [cx, 45, cx, 46, 3.6, 3.6], // head
    [cx - 0.5, 52, cx - 1, 61, 4.2, 3], // torso
    [cx - 4, 52, cx - 9, 57, 1.7, 1.5], [cx - 9, 57, cx - 5, 61, 1.5, 1.2], // left arm
    [cx + 3, 52, cx + 9, 55, 1.7, 1.5], [cx + 9, 55, cx + 11, 49, 1.5, 1.2], // right arm
    [cx - 2, 62, cx - 5, 69, 2.4, 1.9], [cx - 5, 69, cx - 3, 77, 1.9, 1.5], // standing leg
    [cx + 1, 62, cx + 6, 67, 2.4, 1.9], [cx + 6, 67, cx + 12, 71, 1.9, 1.4], // trailing leg
  ];
  each((x, y) => {
    if (inLimbs(runner, x, y, 0)) put(x, y, p.titleBackground);
    else if (inLimbs(runner, x, y, 1)) put(x, y, p.exitGlow);
  });

  // 5. Tête du monstre, de trois quarts : crâne et museau réunis, noir à gauche.
  const head = (x, y) => Math.min(
    ((x + 0.5 - 12) / 36) ** 2 + ((y + 0.5 - 45) / 29) ** 2,
    ((x + 0.5 - 40) / 23) ** 2 + ((y + 0.5 - 58) / 17) ** 2,
  );
  each((x, y) => {
    const e = head(x, y);
    if (e > 1.3) return;
    if (e > 1) {
      if (bayer(x, y) < 6) put(x, y, p.titleGlow);
    } else if (e > 0.92) put(x, y, p.titleBackground);
    else if (e > 0.8 && x > 24 && y < 62 && bayer(x, y) < 11) put(x, y, p.exitGlow);
    else if (bayer(x, y) < 12 - x) put(x, y, p.titleBackground);
    else put(x, y, dither(p.titleSkin, p.titleSkinDark, y > 56 ? 9 : x < 24 ? 7 : 2, x, y));
  });

  // 6. Corne recourbée vers l'avant.
  const horn = [[16, 24, 27, 17, 5.5, 4], [27, 17, 42, 15, 4, 0.6]];
  each((x, y) => {
    if (inLimbs(horn, x, y, 0)) put(x, y, inLimbs(horn, x, y + 2, 0) ? p.titleTooth : p.titleWall);
    else if (inLimbs(horn, x, y, 1)) put(x, y, p.titleBackground);
  });

  // 7. Œil à pupille fendue, sourcil froncé, naseau.
  each((x, y) => {
    if (((x + 0.5 - 34) / 8) ** 2 + ((y + 0.5 - 39) / 6) ** 2 <= 1) put(x, y, p.titleBackground);
  });
  paintEye(each, put, p, 34, 39, 7, 5);
  paintLimbs(each, put, [[37, 36, 37, 42, 1.2, 1.2]], p.titleBackground);
  paintLimbs(each, put, [[24, 31, 43, 36, 2, 1.6]], p.titleBackground);
  paintLimbs(each, put, [[55, 49, 57, 50, 1.2, 1]], p.titleBackground);

  // 8. Gueule ouverte et crocs.
  const gap = (x) => 1.5 + (x - 26) * 0.17;
  each((x, y) => {
    if (x >= 26 && head(x, y) <= 1 && Math.abs(y + 0.5 - 60) <= gap(x)) put(x, y, p.titleBackground);
  });
  for (const x of [33, 41, 49, 56]) {
    fang(put, x, Math.round(60 - gap(x)), 5, 1, p.titleTooth);
    if (x < 56) fang(put, x + 4, Math.round(60 + gap(x + 4)) - 1, 4, -1, p.titleTooth);
  }

  // 9. Main griffue tendue vers le fuyard.
  const hand = [[0, 93, 36, 86, 8, 5], [36, 85, 50, 79, 3, 2], [37, 87, 54, 86, 3, 2], [36, 90, 50, 93, 3, 2]];
  each((x, y) => {
    if (inLimbs(hand, x, y, -1)) put(x, y, dither(p.titleSkin, p.titleSkinDark, y > 87 ? 9 : 4, x, y));
    else if (inLimbs(hand, x, y, 0.6)) put(x, y, p.titleBackground);
  });
  paintLimbs(each, put, [
    [51, 78.5, 58, 76, 1.6, 0.4], [55, 86, 62, 86, 1.6, 0.4], [51, 93.5, 58, 96, 1.6, 0.4],
  ], p.titleTooth);

  return cells;
}

/**
 * Carte « Chasse » : monstre entier, de face, bras levés, une boule d'énergie en approche et
 * l'explosion de la précédente sur son torse. Mêmes lignes utiles que la carte « Fuite ».
 */
function buildVersionShooterGrid(p) {
  const { cells, put, each } = createGrid(p);
  const burst = { x: 80, y: 67 };
  const ball = { x: 121, y: 74 };

  // 1. Couloir, rougi par l'explosion et bleui par la boule.
  each((x, y) => {
    const base = corridorColor(p, x, y);
    const warm = 1 - Math.hypot(x - burst.x, y - burst.y) / 74;
    const cold = 1 - Math.hypot(x - ball.x, y - ball.y) / 28;
    if (cold > 0 && bayer(x, y) < cold * 8) put(x, y, p.shotGlow);
    else if (warm > 0 && base !== p.titleBackground && bayer(x, y) < warm * 12) put(x, y, p.explosionEdge);
    else put(x, y, base);
  });

  // 2. Corps, de l'arrière vers l'avant : jambes, bras levés, torse. Côté droit bleui.
  const mirror = (limbs) => limbs.map(([x0, y0, x1, y1, r0, r1]) => [160 - x0, y0, 160 - x1, y1, r0, r1]);
  const leg = [[70, 78, 65, 90, 8, 6.5], [65, 90, 62, 99, 6.5, 7]];
  const arm = [[60, 56, 44, 53, 8, 6.5], [44, 53, 36, 34, 6.5, 5], [36, 33, 35, 30, 6.5, 6]];
  const parts = [leg, mirror(leg), arm, mirror(arm), [[80, 58, 80, 80, 23, 13]]];
  each((x, y) => {
    if (parts.some((part) => inLimbs(part, x, y, 3)) && bayer(x, y) < 5) put(x, y, p.titleGlow);
  });
  for (const part of parts) {
    each((x, y) => {
      if (!inLimbs(part, x, y, 0)) return;
      const near = Math.hypot(x - burst.x, y - burst.y);
      if (!inLimbs(part, x, y, -1.2)) put(x, y, p.titleBackground);
      else if (!inLimbs(part, x + 2, y + 1, -1.2) && x > 80 && bayer(x, y) < 12) put(x, y, p.shotGlow);
      else if (near < 26 && bayer(x, y) < 26 - near) put(x, y, p.explosionEdge);
      else put(x, y, dither(p.titleSkin, p.titleSkinDark, y > 74 ? 10 : 5, x, y));
    });
  }

  // 3. Griffes des mains levées.
  const claws = [[31, 27, 25, 19, 1.9, 0.4], [35, 25, 33, 15, 1.9, 0.4], [39, 26, 42, 17, 1.9, 0.4]];
  for (const set of [claws, mirror(claws)]) {
    paintLimbs(each, put, set, p.titleBackground, 1);
    paintLimbs(each, put, set, p.titleTooth);
  }

  // 4. Tête : cornes, yeux, sourcils froncés, gueule grande ouverte.
  const horn = [[68, 27, 58, 24, 4, 3], [58, 24, 55, 14, 3, 0.5]];
  for (const set of [horn, mirror(horn)]) {
    paintLimbs(each, put, set, p.titleBackground, 1);
    paintLimbs(each, put, set, p.titleTooth);
  }
  paintHead(each, put, p, { cx: 80, cy: 36, rx: 19, ry: 16, clipMaxX: Infinity });
  for (const side of [-1, 1]) {
    paintEye(each, put, p, 80 + side * 8, 33, 5, 3);
    paintLimbs(each, put, [[80 + side * 7, 33, 80 + side * 7, 33, 1.3, 1.3]], p.titleBackground);
    paintLimbs(each, put, [[80 + side * 14, 27, 80 + side * 3, 31, 1.2, 1.4]], p.titleBackground);
  }
  each((x, y) => {
    if (((x + 0.5 - 80) / 11) ** 2 + ((y + 0.5 - 44) / 5.5) ** 2 <= 1) put(x, y, p.titleBackground);
  });
  for (const x of [73, 78, 83, 87]) fang(put, x, 39 + (Math.abs(x - 80) > 6 ? 1 : 0), 3, 1, p.titleTooth);
  for (const x of [75, 80, 85]) fang(put, x, 48, 3, -1, p.titleTooth);

  // 5. Explosion sur le torse (gerbes inégales, puis cœur) et boule suivante en vol.
  const rays = [[0, -14], [9, -13], [16, -4], [13, 8], [4, 15], [-7, 12], [-16, 5], [-13, -8]]
    .map(([dx, dy]) => [burst.x + 0.5, burst.y + 0.5, burst.x + 0.5 + dx, burst.y + 0.5 + dy, 5, 0.6]);
  paintLimbs(each, put, rays, p.explosionEdge, 1.4);
  paintLimbs(each, put, rays, p.explosionMid);
  paintLimbs(each, put, rays.map(([x0, y0, x1, y1]) => (
    [x0, y0, x0 + (x1 - x0) * 0.6, y0 + (y1 - y0) * 0.6, 4, 0.5])), p.explosionCore);
  paintShot(each, put, p, ball.x, ball.y, 8);

  return cells;
}

/**
 * Vrai si le pixel (x, y) est dans l'un des membres : segments épais [x0, y0, x1, y1, r0, r1]
 * dont le rayon passe de r0 à r1. grow élargit (contour) ou rétrécit (remplissage) le tout.
 */
function inLimbs(limbs, x, y, grow) {
  for (const limb of limbs) {
    const px = x + 0.5 - limb[0];
    const py = y + 0.5 - limb[1];
    const dx = limb[2] - limb[0];
    const dy = limb[3] - limb[1];
    const length = dx * dx + dy * dy;
    const f = length === 0 ? 0 : Math.min(1, Math.max(0, (px * dx + py * dy) / length));
    const radius = limb[4] + (limb[5] - limb[4]) * f + grow;
    const ex = px - dx * f;
    const ey = py - dy * f;
    if (radius >= 0 && ex * ex + ey * ey <= radius * radius) return true;
  }
  return false;
}

/** Peint des membres (voir inLimbs) d'une seule couleur. */
function paintLimbs(each, put, limbs, color, grow = 0) {
  each((x, y) => {
    if (inLimbs(limbs, x, y, grow)) put(x, y, color);
  });
}

/** Croc triangulaire de hauteur size, base en (x, y) ; direction 1 : vers le bas, -1 : vers le haut. */
function fang(put, x, y, size, direction, color) {
  for (let j = 0; j < size; j += 1) {
    const half = (size - 1 - j) / 2;
    for (let i = Math.ceil(-half); i <= Math.floor(half); i += 1) put(x + i, y + j * direction, color);
  }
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
