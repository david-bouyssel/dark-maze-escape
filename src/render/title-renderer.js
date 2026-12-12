// Illustration de l'écran titre : labyrinthe vu de dessus et monstre dans un halo rouge.
// N'importe que la palette : le labyrinthe et l'image du monstre sont fournis par l'appelant.
import { PALETTE } from './palette.js';

/** Labyrinthe fixe de l'illustration, à passer à generateMaze. */
export const TITLE_ART = Object.freeze({ width: 15, height: 9, seed: 1977 });

const ASPECT_RATIO = 16 / 9;
// Bits de mur d'une cellule (= WALL de maze/maze.js).
const WALL_N = 1;
const WALL_E = 2;
const WALL_S = 4;
const WALL_W = 8;
/** Monstre : centre vertical et côté, en part de la hauteur du canvas. */
const MONSTER_CENTER_Y = 0.72;
const MONSTER_SIZE = 0.5;

/**
 * Dessine l'illustration : fond, murs, vignette, halo puis monstre. Largeur du canvas (repli :
 * celle du parent), ratio 16:9, devicePixelRatio pris en compte. Ne lève jamais.
 * @param {HTMLCanvasElement} canvas
 * @param {{ maze: import('../maze/maze.js').Maze, monsterImage?: CanvasImageSource,
 *           palette?: object }} options  monsterImage absente : halo seul
 */
export function drawTitleArt(canvas, options) {
  try {
    draw(canvas, options);
  } catch {
    // Canvas non pris en charge ou argument invalide : pas d'illustration.
  }
}

function draw(canvas, { maze, monsterImage, palette: overrides }) {
  const palette = { ...PALETTE, ...(overrides ?? {}) };

  // Taille CSS fluide, lue avant d'être convertie en pixels réels.
  canvas.style.width = '100%';
  canvas.style.height = 'auto';
  const width = canvas.clientWidth || canvas.parentElement?.clientWidth || canvas.width;
  if (!(width > 0)) {
    return;
  }
  const height = width / ASPECT_RATIO;
  const ratio = globalThis.devicePixelRatio > 0 ? globalThis.devicePixelRatio : 1;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return;
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.fillStyle = palette.titleBackground;
  ctx.fillRect(0, 0, width, height);

  drawWalls(ctx, maze, width, height, palette.titleWall);

  // Vignette : bords assombris.
  fillRadial(ctx, width, height, width / 2, height / 2, height * 0.25, width * 0.6, [
    [0, withAlpha(palette.fog, 0)],
    [1, withAlpha(palette.fog, 0.92)],
  ]);

  const size = height * MONSTER_SIZE;
  const centerX = width / 2;
  const centerY = height * MONSTER_CENTER_Y;
  fillRadial(ctx, width, height, centerX, centerY, size * 0.2, size * 0.9, [
    [0, withAlpha(palette.titleGlow, 0.8)],
    [1, withAlpha(palette.titleGlow, 0)],
  ]);

  if (monsterImage) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(monsterImage, centerX - size / 2, centerY - size / 2, size, size);
  }
}

/** Murs en traits fins, labyrinthe centré avec une petite marge. */
function drawWalls(ctx, maze, width, height, color) {
  const cell = Math.min(width / maze.width, height / maze.height) * 0.94;
  const left = (width - cell * maze.width) / 2;
  const top = (height - cell * maze.height) / 2;
  const line = (x1, y1, x2, y2) => {
    ctx.moveTo(left + x1 * cell, top + y1 * cell);
    ctx.lineTo(left + x2 * cell, top + y2 * cell);
  };

  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, cell * 0.1);
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let y = 0; y < maze.height; y += 1) {
    for (let x = 0; x < maze.width; x += 1) {
      const walls = maze.cells[y * maze.width + x];
      if (y === 0 && walls & WALL_N) line(x, y, x + 1, y);
      if (x === 0 && walls & WALL_W) line(x, y, x, y + 1);
      if (walls & WALL_E) line(x + 1, y, x + 1, y + 1);
      if (walls & WALL_S) line(x, y + 1, x + 1, y + 1);
    }
  }
  ctx.stroke();
}

/** Remplit tout le canvas avec un dégradé radial. */
function fillRadial(ctx, width, height, x, y, inner, outer, stops) {
  const gradient = ctx.createRadialGradient(x, y, inner, x, y, outer);
  for (const [offset, color] of stops) {
    gradient.addColorStop(offset, color);
  }
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
}

/** '#rrggbb' -> 'rgba(r, g, b, alpha)'. */
function withAlpha(hex, alpha) {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}
