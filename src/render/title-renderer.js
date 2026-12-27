// Illustrations des écrans titre et de version : pixel art fixe en fausse 3D. Quatre scènes.
// Les deux cartes de l'écran de version montrent l'action de côté : fuyard à contre-jour devant
// la sortie, monstre entier qui prend une boule en plein torse. Les deux écrans titre mettent le
// joueur dedans : en Fuite, le monstre se penche d'un angle et nous regarde ; en Chasse, notre
// tir vient de toucher le monstre à l'épaule, il recule et la boule suivante part. Dessin dans
// une grille 160×100, peint par fillRect entiers ; aucune image, aucune animation, aucun texte
// utilisateur, aucun aléa (chaque scène est une fonction pure de la palette).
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
 * @returns {{ cells: string[], tools: Function, put: Function, each: Function }}
 */
function createGrid(p) {
  const { width: W, height: H } = TITLE_ART;
  const cells = new Array(W * H).fill(p.titleBackground);
  const tools = (minX, maxX) => {
    const put = (x, y, color) => {
      if (x >= minX && x <= maxX && y >= 0 && y < H) cells[y * W + x] = color;
    };
    const each = (fn) => {
      for (let y = 0; y < H; y += 1) {
        for (let x = Math.max(0, minX); x <= Math.min(W - 1, maxX); x += 1) fn(x, y);
      }
    };
    return { put, each };
  };
  return { cells, tools, ...tools(0, W - 1) };
}

/**
 * Scène Fuite : le monstre se penche d'un angle, à droite, et nous regarde. La sortie est hors
 * champ, derrière une embrasure du mur gauche : on n'en voit que la lueur dorée.
 */
function buildEscapeGrid(p) {
  const { cells, put, each, tools } = createGrid(p);
  const cx = 62;
  const corner = 120; // arête du mur proche : elle cache le monstre à partir de cette colonne

  // 1. Couloir. Le mur du fond (|dx| < 20) est de face, comme celui du passage latéral à droite
  // (dx de 30 à 58), où le sol et le plafond se prolongent. À gauche, une embrasure éclairée.
  each((x, y) => {
    const dx = x + 0.5 - cx;
    const dy = Math.abs(y + 0.5 - 50) * DEPTH_Y_SCALE;
    const passage = dx > 30 && x < corner;
    let color = corridorColor(p, x, y, cx, passage ? 0 : 1);
    let light = 0; // éclairage doré, de 0 (rien) à 1
    if (Math.abs(dx) < 20 && dy < 20) {
      color = dy < 18.4 ? dither(p.wall, p.textureGroove, 10, x, y) : p.titleBackground;
      if (dy < 18.4) light = 0.62 - Math.hypot(dx + 20, (y - 58) * 0.9) / 46;
    } else if (passage && dy < 30) {
      color = dither(p.titleBackground, p.textureGroove, 5, x, y);
    } else if (x >= corner && dx >= dy) {
      color = dither(p.titleWall, p.wall, 15 - (x - corner) * 0.3, x, y); // mur proche
      if (stoneSeam(x, y, cx)) color = p.textureGroove;
    } else if (dx <= -20 && -dx >= dy) {
      light = 0.3 - Math.max(0, -dx - 42) / 20; // mur gauche, autour de l'embrasure
    } else if (dx >= 20 && dx <= 30 && dx >= dy) {
      light = 0.35;
    } else if (y > 50) {
      // Nappe au sol : part de l'embrasure, s'élargit vers nous, s'éteint au pied du monstre.
      const across = dx / dy + 1; // 0 au pied du mur gauche, 2 au pied du mur droit
      light = Math.min(0.85, (46 + across * 26 - dy) / 20) - across * 0.36 - Math.max(0, x - 88) / 24;
    } else {
      light = 0.3 - Math.hypot(dx + 26, dy - 26) / 90;
    }
    if (bayer(x, y) < light * 16 - 2) put(x, y, p.exitGlow);
    else if (bayer(x, y) < light * 26) put(x, y, p.exitFrame);
    else put(x, y, color);
    // Bords gauche et bas assombris.
    if (bayer(x, y) < Math.max((16 - x) * 0.7, dx >= dy ? 0 : (y - 86) * 0.8)) put(x, y, p.titleBackground);
  });

  // 2. Embrasure dans le mur gauche, en perspective : cadre de pierre, tranche éclairée du mur,
  // et derrière elle la lueur de la sortie, qui reste hors champ.
  each((x, y) => {
    const d = cx - x - 0.5;
    const h = ((y + 0.5 - 50) * DEPTH_Y_SCALE) / d; // -1 au plafond, 1 au sol
    if (d < 21 || d > 46 || h < -0.72 || h > 1) return;
    if (d > 43 || h < -0.58) put(x, y, d > 45 || h < -0.68 ? p.titleBackground : p.titleWall);
    else if (d > 42 || h < -0.54) put(x, y, p.titleBackground);
    else if (d < 26) put(x, y, d > 25 ? p.exitFrame : p.exitGlow);
    else put(x, y, bayer(x, y) < (d - 24) * 0.55 - h * 3 ? p.exitFrame : p.exitGlow);
  });

  // 3. Épaule, flanc et bras : le reste du corps est derrière l'angle.
  const { put: putBehind, each: eachBehind } = tools(0, corner - 1);
  const rim = { dx: -2, dy: 0, color: p.exitGlow, from: (x) => x < 107 };
  const torso = [[108, 56, 119, 69, 16, 14]];
  const arm = [[103, 62, 97, 72, 8, 6.5], [97, 72, 108, 71, 6.5, 5.5], [108, 71, 118, 69, 5.5, 9]];
  const parts = [torso, arm];
  const head = tilted(103, 42, 12);
  const skull = (x, y) => head.ellipse(x, y, 0, 0, 23, 20);
  eachBehind((x, y) => {
    const halo = skull(x, y) <= 1.4 || parts.some((part) => inLimbs(part, x, y, 3));
    if (halo && bayer(x, y) < 5) putBehind(x, y, p.titleGlow);
  });
  for (const part of parts) {
    paintFlesh(eachBehind, putBehind, p, part, { dark: part === arm ? () => 4 : () => 10, rim });
  }

  // 4. Cornes recourbées, puis tête inclinée. La droite, redressée, reste entière devant l'angle.
  const horns = [
    [90, 29, 79, 27, 5.5, 4.2], [79, 27, 73, 15, 4.2, 0.6],
    [107, 25, 113, 19, 5.5, 4.2], [113, 19, 116, 7, 4.2, 0.6],
  ];
  eachBehind((x, y) => {
    if (inLimbs(horns, x, y, 0)) putBehind(x, y, inLimbs(horns, x, y + 2, 0) ? p.titleTooth : p.titleWall);
    else if (inLimbs(horns, x, y, 1)) putBehind(x, y, p.titleBackground);
  });
  eachBehind((x, y) => {
    const e = skull(x, y);
    if (e > 1) return;
    if (e > 0.89) putBehind(x, y, p.titleBackground);
    else if (e > 0.78 && x < 94 && bayer(x, y) < 12) putBehind(x, y, p.exitGlow);
    else putBehind(x, y, dither(p.titleSkin, p.titleSkinDark, y > 51 ? 9 : 3, x, y));
  });

  // 5. Regard et gueule.
  for (const side of [-1, 1]) {
    const [ex, ey] = head.at(side * 9, -3);
    eachBehind((x, y) => {
      if (((x + 0.5 - ex) / 7) ** 2 + ((y + 0.5 - ey) / 5) ** 2 <= 1) putBehind(x, y, p.titleBackground);
    });
    paintEye(eachBehind, putBehind, p, ex, ey, 6, 4);
    paintLimbs(eachBehind, putBehind, [[ex, ey - 2, ex, ey + 2, 1.2, 1.2]], p.titleBackground);
    const brow = [[...head.at(side * 16, -10), ...head.at(side * 3, -5), 1.6, 1.8]];
    paintLimbs(eachBehind, putBehind, brow, p.titleBackground);
  }
  eachBehind((x, y) => {
    if (head.ellipse(x, y, 0, 10, 14, 6) <= 1) putBehind(x, y, p.titleBackground);
  });
  for (const u of [-9, -3, 3, 9]) {
    const [x, y] = head.at(u, Math.abs(u) > 6 ? 6.5 : 5).map(Math.floor);
    fang(putBehind, x, y, 5, 1, p.titleTooth);
  }
  for (const u of [-6, 0, 6]) {
    const [x, y] = head.at(u, 14.5).map(Math.floor);
    fang(putBehind, x, y, 4, -1, p.titleTooth);
  }

  // 6. Arête du mur proche.
  for (let y = 14; y < 86; y += 1) {
    put(corner, y, p.titleWall);
    put(corner - 1, y, p.titleBackground);
  }

  // 7. Doigts qui tiennent l'arête, devant le mur.
  for (const [y, reach] of [[63, 128], [69, 130], [75, 127]]) {
    const finger = [[114, y, reach, y, 2.8, 2.3]];
    const claw = [[reach + 1.5, y, reach + 7, y + 1, 1.7, 0.4]];
    each((x, i) => {
      if (x >= corner - 2 && inLimbs(finger, x, i, 1)) put(x, i, p.titleBackground);
    });
    paintLimbs(each, put, claw, p.titleBackground, 1);
    each((x, i) => {
      if (inLimbs(finger, x, i, 0)) put(x, i, dither(p.titleSkin, p.titleSkinDark, i > y ? 8 : 0, x, i));
    });
    paintLimbs(each, put, claw, p.titleTooth);
  }

  return cells;
}

/**
 * Scène Chasse : notre tir vient de toucher l'épaule du monstre, qui recule, bras projetés ; au
 * premier plan, la boule suivante file vers lui.
 */
function buildShooterGrid(p) {
  const { cells, put, each } = createGrid(p);
  const burst = { x: 87, y: 46 };
  const ball = { x: 44, y: 77 };

  // 1. Couloir, rougi par l'explosion et bleui par la boule ; ombre du monstre au sol.
  each((x, y) => {
    const base = stoneSeam(x, y, 98) ? p.textureGroove : corridorColor(p, x, y, 98);
    const warm = 1 - Math.hypot(x - burst.x, y - burst.y) / 66;
    const cold = 1 - Math.hypot(x - ball.x, y - ball.y) / 26;
    if (((x - 116) / 26) ** 2 + ((y - 82) / 5) ** 2 <= 1 && bayer(x, y) < 12) put(x, y, p.titleBackground);
    else if (cold > 0 && bayer(x, y) < cold * 6) put(x, y, p.shotGlow);
    else if (warm > 0 && base !== p.titleBackground && bayer(x, y) < warm * 12) put(x, y, p.explosionEdge);
    else put(x, y, base);
  });

  // 2. Corps en déséquilibre, de l'arrière vers l'avant.
  const legs = [
    [[92, 62, 84, 71, 6, 5], [84, 71, 82, 80, 5, 4], [82, 81, 77, 82, 3, 2.4]],
    [[99, 62, 110, 70, 6, 5], [110, 70, 116, 80, 5, 4], [116, 81, 122, 82, 3, 2.4]],
  ];
  const arms = [
    [[92, 43, 76, 36, 5.5, 4.5], [76, 36, 66, 24, 4.5, 4]],
    [[112, 44, 126, 50, 5.5, 4.5], [126, 50, 136, 40, 4.5, 4]],
  ];
  const parts = [...legs, ...arms, [[102, 44, 94, 60, 13, 9]]];
  const shade = {
    hot: { ...burst, radius: 22 },
    rim: { dx: -2, dy: 0, color: p.shotGlow, from: (x, y) => y > 52 },
    dark: (x, y) => (x > 104 || y > 66 ? 9 : 5),
  };
  each((x, y) => {
    if (parts.some((part) => inLimbs(part, x, y, 3)) && bayer(x, y) < 5) put(x, y, p.titleGlow);
  });
  for (const part of parts) paintFlesh(each, put, p, part, shade);
  const claws = [
    [65, 22, 58, 18, 1.6, 0.4], [66, 21, 64, 12, 1.6, 0.4], [69, 22, 71, 14, 1.6, 0.4],
    [76, 81.5, 73, 83.5, 1.2, 0.4], [79, 83, 77, 85, 1.2, 0.4], [83, 83, 82, 85.5, 1.2, 0.4],
    [116, 83, 117, 85.5, 1.2, 0.4], [120, 83, 122, 85, 1.2, 0.4], [123, 81.5, 126, 83.5, 1.2, 0.4],
    [135, 37, 133, 29, 1.6, 0.4], [138, 37, 141, 29, 1.6, 0.4], [139, 40, 147, 36, 1.6, 0.4],
  ];
  paintLimbs(each, put, claws, p.titleBackground, 1);
  paintLimbs(each, put, claws, p.titleTooth);

  // 3. Tête rejetée en arrière.
  const horns = [
    [96, 24, 91, 22, 2.8, 2.4], [91, 22, 89, 14, 2.4, 0.4],
    [118, 24, 123, 22, 2.8, 2.4], [123, 22, 126, 14, 2.4, 0.4],
  ];
  paintHead(each, put, p, { cx: 107, cy: 31, rx: 13, ry: 11 });
  paintLimbs(each, put, horns, p.titleBackground, 1);
  paintLimbs(each, put, horns, p.titleTooth);
  for (const side of [-1, 1]) {
    paintEye(each, put, p, 107 + side * 5, 28, 3, 2);
    paintLimbs(each, put, [[107 + side * 5, 28, 107 + side * 5, 28, 0.8, 0.8]], p.titleBackground);
    paintLimbs(each, put, [[107 + side * 9, 24, 107 + side * 2, 26, 0.9, 1]], p.titleBackground);
  }
  each((x, y) => {
    if (((x + 0.5 - 107) / 7) ** 2 + ((y + 0.5 - 36) / 4) ** 2 <= 1) put(x, y, p.titleBackground);
  });
  for (const x of [103, 107, 110]) fang(put, x, 33, 2, 1, p.titleTooth);
  for (const x of [105, 109]) fang(put, x, 38, 2, -1, p.titleTooth);

  // 4. Explosion sur l'épaule, puis boule suivante, traînée dans l'axe du torse.
  const rays = [[-2, -13], [6, -8], [9, 1], [8, 10], [-1, 14], [-11, 10], [-17, 1], [-12, -9]];
  paintBlast(each, put, p, burst.x, burst.y, rays);
  paintShot(each, put, p, ball.x, ball.y, 9, { x: -26, y: 12 });

  return cells;
}

/**
 * Vrai sur un joint des pierres d'un mur latéral proche : assises qui fuient vers (cx, 50),
 * joints verticaux décalés d'une assise à l'autre. Au fond, les pierres seraient illisibles.
 */
function stoneSeam(x, y, cx) {
  const d = Math.abs(x + 0.5 - cx);
  if (d < 48 || d < Math.abs(y + 0.5 - 50) * DEPTH_Y_SCALE) return false;
  const course = ((y + 0.5 - 50) / d + 0.75) * 4;
  const row = Math.floor(course);
  return course - row < 4 / d || Math.abs(d - (row % 2 ? 74 : 88)) < 0.6;
}

/**
 * Repère incliné de degrees vers la gauche, d'origine (cx, cy) : at(u, v) donne le point de la
 * grille ; ellipse(x, y, u, v, ru, rv) vaut au plus 1 dans l'ellipse centrée en (u, v).
 */
function tilted(cx, cy, degrees) {
  const cos = Math.cos((degrees * Math.PI) / 180);
  const sin = Math.sin((degrees * Math.PI) / 180);
  return {
    at: (u, v) => [cx + u * cos + v * sin, cy - u * sin + v * cos],
    ellipse: (x, y, u, v, ru, rv) => {
      const px = x + 0.5 - cx;
      const py = y + 0.5 - cy;
      return ((px * cos - py * sin - u) / ru) ** 2 + ((px * sin + py * cos - v) / rv) ** 2;
    },
  };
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
  const shade = {
    hot: { ...burst, radius: 26 },
    rim: { dx: 2, dy: 1, color: p.shotGlow, from: (x) => x > 80 },
    dark: (x, y) => (y > 74 ? 10 : 5),
  };
  for (const part of parts) paintFlesh(each, put, p, part, shade);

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
  paintHead(each, put, p, { cx: 80, cy: 36, rx: 19, ry: 16 });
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
  const rays = [[0, -14], [9, -13], [16, -4], [13, 8], [4, 15], [-7, 12], [-16, 5], [-13, -8]];
  paintBlast(each, put, p, burst.x, burst.y, rays);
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

/**
 * Chair d'un membre du monstre : contour sombre, liseré de lumière, rougeur, peau tramée.
 * @param {{ dark: Function, hot?: { x, y, radius }, rim?: { dx, dy, color, from? } }} shade
 *   dark(x, y) : densité d'ombre ; hot : explosion proche ; rim : liseré du côté (dx, dy),
 *   limité aux pixels où from(x, y) est vrai.
 */
function paintFlesh(each, put, p, part, { dark, hot, rim }) {
  each((x, y) => {
    if (!inLimbs(part, x, y, 0)) return;
    const near = hot ? Math.hypot(x - hot.x, y - hot.y) : Infinity;
    if (!inLimbs(part, x, y, -1.2)) put(x, y, p.titleBackground);
    else if (rim && !inLimbs(part, x + rim.dx, y + rim.dy, -1.2)
      && (!rim.from || rim.from(x, y)) && bayer(x, y) < 12) put(x, y, rim.color);
    else if (bayer(x, y) < hot?.radius - near) put(x, y, p.explosionEdge);
    else put(x, y, dither(p.titleSkin, p.titleSkinDark, dark(x, y), x, y));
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
 * sombre en bas.
 */
function paintHead(each, put, p, { cx, cy, rx, ry }) {
  each((x, y) => {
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
 * Explosion centrée sur le pixel (cx, cy) : une gerbe effilée par vecteur de rays, en trois
 * teintes (bord rouge, orange, cœur jaune).
 */
function paintBlast(each, put, p, cx, cy, rays) {
  const x0 = cx + 0.5;
  const y0 = cy + 0.5;
  const spikes = (reach, r0, r1) => rays.map(([dx, dy]) => [x0, y0, x0 + dx * reach, y0 + dy * reach, r0, r1]);
  paintLimbs(each, put, spikes(1, 5, 0.6), p.explosionEdge, 1.4);
  paintLimbs(each, put, spikes(1, 5, 0.6), p.explosionMid);
  paintLimbs(each, put, spikes(0.6, 4, 0.5), p.explosionCore);
}

/**
 * Boule centrée sur le pixel (cx, cy), de rayon radius : traînée cyan tramée (de plus
 * en plus clairsemée) selon le vecteur trail, puis halo tramé, halo plein et cœur. trail est
 * donné pour un rayon de 6 ; par défaut, vers le bas à droite.
 */
function paintShot(each, put, p, cx, cy, radius, trail = { x: 20, y: 26 }) {
  const k = radius / 6;
  const from = { x: cx + 2 * k * Math.sign(trail.x), y: cy + 2 * k * Math.sign(trail.y) };
  const to = { x: cx + trail.x * k, y: cy + trail.y * k };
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
 * (cx, 50) ; xScale 0 supprime les murs : sol et plafond prolongés dans un passage latéral.
 */
function corridorColor(p, x, y, cx = 80, xScale = 1) {
  const dx = Math.abs(x + 0.5 - cx) * xScale;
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
