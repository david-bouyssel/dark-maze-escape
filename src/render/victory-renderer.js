// Dessin de l'animation de victoire, par-dessus la dernière image FPS. N'importe que la palette.
import { PALETTE } from './palette.js';

/**
 * Dessine le halo doré centré (rayon proportionnel à frame.glow), le voile blanc et les
 * étincelles. Remet globalAlpha à 1. Ne lève jamais (contexte absent ou image invalide : rien).
 * @param {HTMLCanvasElement} canvas  déjà dimensionné et dessiné par la vue FPS
 * @param {{ glow: number, flash: number,
 *           particles: ReadonlyArray<{ x: number, y: number, size: number, alpha: number }> }} frame
 *   état rendu par victoryFrame
 * @param {{ palette?: object }} [options]
 */
export function drawVictoryOverlay(canvas, frame, options) {
  let ctx = null;
  try {
    ctx = canvas.getContext('2d');
    if (ctx) draw(ctx, canvas, frame, { ...PALETTE, ...(options?.palette ?? {}) });
  } catch {
    // Canvas failure or invalid frame: the FPS picture stays as it is.
  } finally {
    if (ctx) ctx.globalAlpha = 1;
  }
}

function draw(ctx, canvas, { glow, flash, particles }, palette) {
  // Coordonnées en px CSS, comme la vue FPS.
  const ratio = globalThis.devicePixelRatio > 0 ? globalThis.devicePixelRatio : 1;
  const width = canvas.width / ratio;
  const height = canvas.height / ratio;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.globalAlpha = 1;

  if (glow > 0) {
    const x = width / 2;
    const y = height / 2;
    const radius = Math.max(1, glow * Math.hypot(x, y));
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, withAlpha(palette.victoryGlow, 0.95));
    gradient.addColorStop(0.5, withAlpha(palette.victoryGlow, 0.65));
    gradient.addColorStop(1, withAlpha(palette.victoryGlow, 0));
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
  }

  if (flash > 0) {
    ctx.globalAlpha = Math.min(1, flash);
    ctx.fillStyle = palette.victoryFlash;
    ctx.fillRect(0, 0, width, height);
  }

  ctx.fillStyle = palette.victorySpark;
  for (const { x, y, size, alpha } of particles) {
    if (!(alpha > 0)) continue;
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.fillRect(x * width - size / 2, y * height - size / 2, size, size);
  }
}

/** '#rrggbb' -> 'rgba(r, g, b, alpha)'. */
function withAlpha(hex, alpha) {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}
