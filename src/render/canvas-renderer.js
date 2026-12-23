import { PALETTE } from './palette.js';
import { computeCellSize, wallSegments } from './maze-geometry.js';

const DEFAULT_PADDING = 16;
/** Durée d'affichage d'une explosion au replay, en s (= REPLAY.explosionDuration de game/). */
const EXPLOSION_REPLAY_DURATION = 0.6;

/**
 * Dessine fond, sols de cellules et murs (lineCap/lineJoin "round").
 * La zone disponible est celle du parent du canvas (repli : taille actuelle du canvas).
 * Gère devicePixelRatio pour un rendu net.
 * @param {HTMLCanvasElement} canvas
 * @param {import('../maze/maze.js').Maze} maze
 * @param {{ palette?: object, padding?: number, exit?: { cellX: number, cellY: number } }} [options]
 *        exit : cellule de sortie, marqueur dessiné après le sol et avant les murs
 *        explored : masque de tuiles (2w+1) × (2h+1) (automap.js) ; seuls le contour et ce qui
 *        est marqué (cellules, murs, sortie) sont dessinés ; absent : labyrinthe entier
 *        replay : { player: {x, y, angle}, monster: {x, y} ou monsters: Array<{x, y} | null>,
 *        explosions?: Array<{x, y, age}> (age en s, 0..0.6), trail: Float32Array (x, y
 *        alternés) }, en unités de cellule ; trace et marqueurs dessinés par-dessus les murs
 */
export function drawMaze(canvas, maze, options = {}) {
  const palette = { ...PALETTE, ...(options.palette ?? {}) };
  const padding = Number.isFinite(options.padding) && options.padding >= 0
    ? options.padding
    : DEFAULT_PADDING;

  const explored = options.explored ?? null;
  const gridWidth = 2 * maze.width + 1;
  // A mask of the wrong size reads undefined: hidden, never revealed by mistake.
  const isSeen = (tx, ty) => explored === null || explored[ty * gridWidth + tx] === 1;
  const isCellSeen = (x, y) => isSeen(2 * x + 1, 2 * y + 1);

  const container = canvas.parentElement;
  const availableWidth = container?.clientWidth || canvas.clientWidth || canvas.width;
  const availableHeight = container?.clientHeight || canvas.clientHeight || canvas.height;

  const cellSize = computeCellSize(maze, availableWidth, availableHeight, padding);
  const mazeWidth = cellSize * maze.width;
  const mazeHeight = cellSize * maze.height;
  const cssWidth = mazeWidth + 2 * padding;
  const cssHeight = mazeHeight + 2 * padding;

  const ratio = globalThis.devicePixelRatio > 0 ? globalThis.devicePixelRatio : 1;
  canvas.style.width = `${cssWidth}px`;
  canvas.style.height = `${cssHeight}px`;
  canvas.width = Math.round(cssWidth * ratio);
  canvas.height = Math.round(cssHeight * ratio);

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return;
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, cssWidth, cssHeight);

  // Fond crème arrondi.
  ctx.fillStyle = palette.background;
  fillRoundedRect(ctx, 0, 0, cssWidth, cssHeight, Math.min(24, padding + cellSize / 2));

  // Sol rose poudré, avec un damier menthe très léger pour un effet carrelage doux.
  ctx.fillStyle = palette.floor;
  fillRoundedRect(ctx, padding, padding, mazeWidth, mazeHeight, cellSize / 3);
  if (explored !== null) {
    ctx.fillStyle = palette.background;
    for (let y = 0; y < maze.height; y += 1) {
      for (let x = 0; x < maze.width; x += 1) {
        if (!isCellSeen(x, y)) {
          ctx.fillRect(padding + x * cellSize, padding + y * cellSize, cellSize, cellSize);
        }
      }
    }
  }
  ctx.save();
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = palette.accent;
  for (let y = 0; y < maze.height; y += 1) {
    for (let x = (y % 2); x < maze.width; x += 2) {
      if (!isCellSeen(x, y)) continue;
      fillRoundedRect(
        ctx,
        padding + x * cellSize + cellSize * 0.2,
        padding + y * cellSize + cellSize * 0.2,
        cellSize * 0.6,
        cellSize * 0.6,
        cellSize * 0.2,
      );
    }
  }
  ctx.restore();

  // Marqueur de sortie : carré arrondi (60 % du côté de la cellule), sous les murs.
  const exit = options.exit;
  if (
    exit && Number.isInteger(exit.cellX) && Number.isInteger(exit.cellY)
    && exit.cellX >= 0 && exit.cellX < maze.width
    && exit.cellY >= 0 && exit.cellY < maze.height
    && isCellSeen(exit.cellX, exit.cellY)
  ) {
    ctx.fillStyle = palette.topExit;
    fillRoundedRect(
      ctx,
      padding + exit.cellX * cellSize + cellSize * 0.2,
      padding + exit.cellY * cellSize + cellSize * 0.2,
      cellSize * 0.6,
      cellSize * 0.6,
      cellSize * 0.2,
    );
  }

  // Murs lavande, traits épais et arrondis.
  ctx.strokeStyle = palette.wall;
  ctx.lineWidth = Math.max(1, cellSize * 0.22);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (const { x1, y1, x2, y2 } of wallSegments(maze)) {
    // A unit segment lies on the wall tile (x1 + x2, y1 + y2); the outline is always drawn.
    const outline = (x1 === x2 && (x1 === 0 || x1 === maze.width))
      || (y1 === y2 && (y1 === 0 || y1 === maze.height));
    if (!outline && !isSeen(x1 + x2, y1 + y2)) continue;
    ctx.moveTo(padding + x1 * cellSize, padding + y1 * cellSize);
    ctx.lineTo(padding + x2 * cellSize, padding + y2 * cellSize);
  }
  ctx.stroke();

  if (options.replay) {
    drawReplay(ctx, options.replay, palette, padding, cellSize);
  }
}

/** Trace du chemin, joueur (disque et pointe d'orientation), puis monstre par-dessus. */
function drawReplay(ctx, replay, palette, padding, cellSize) {
  const { player, trail } = replay;
  // Fuite: `monster` ; Chasse: `monsters` (liste, éléments absents ignorés).
  const monsters = Array.isArray(replay.monsters)
    ? replay.monsters
    : (replay.monster ? [replay.monster] : []);
  const toPixel = (value) => padding + value * cellSize;
  ctx.save();

  if (trail && trail.length >= 4) {
    ctx.globalAlpha = 0.7;
    ctx.strokeStyle = palette.replayTrail;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(toPixel(trail[0]), toPixel(trail[1]));
    for (let i = 2; i + 1 < trail.length; i += 2) {
      ctx.lineTo(toPixel(trail[i]), toPixel(trail[i + 1]));
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  if (player) {
    const x = toPixel(player.x);
    const y = toPixel(player.y);
    const radius = cellSize * 0.3;
    ctx.fillStyle = palette.replayPlayer;
    fillDisc(ctx, x, y, radius);
    // Orientation: triangle pointing out of the disc.
    const corner = (offset, distance) => [
      x + Math.cos(player.angle + offset) * distance,
      y + Math.sin(player.angle + offset) * distance,
    ];
    ctx.beginPath();
    ctx.moveTo(...corner(0, radius * 1.7));
    ctx.lineTo(...corner(0.8, radius));
    ctx.lineTo(...corner(-0.8, radius));
    ctx.closePath();
    ctx.fill();
  }

  let monsterStyleSet = false;
  for (const monster of monsters) {
    if (monster && Number.isFinite(monster.x) && Number.isFinite(monster.y)) {
      if (!monsterStyleSet) {
        ctx.fillStyle = palette.replayMonster;
        monsterStyleSet = true;
      }
      fillDisc(ctx, toPixel(monster.x), toPixel(monster.y), cellSize * 0.35);
    }
  }

  // Explosions: orange circle whose radius grows and alpha fades over EXPLOSION_REPLAY_DURATION.
  if (Array.isArray(replay.explosions)) {
    ctx.fillStyle = palette.replayExplosion;
    for (const explosion of replay.explosions) {
      if (!explosion || !Number.isFinite(explosion.x) || !Number.isFinite(explosion.y)
        || !Number.isFinite(explosion.age)) {
        continue;
      }
      const progress = Math.min(1, Math.max(0, explosion.age / EXPLOSION_REPLAY_DURATION));
      ctx.globalAlpha = 0.85 * (1 - progress);
      fillDisc(ctx, toPixel(explosion.x), toPixel(explosion.y), cellSize * (0.3 + 0.6 * progress));
    }
    ctx.globalAlpha = 1;
  }

  ctx.restore();
}

function fillDisc(ctx, x, y, radius) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

function fillRoundedRect(ctx, x, y, width, height, radius) {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
  ctx.fill();
}
