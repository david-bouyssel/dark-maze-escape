// Tests de non-régression du rendu des murs texturés (docs/design/fix-murs-invisibles.md) :
// chaque tranche de mur est dessinée à globalAlpha = 1 (la fuite du voile de brouillard
// de la colonne précédente ne doit plus l'atténuer), le voile reste dans ]0, 1], et son
// ordre par colonne est préservé. Canvas et contexte factices instrumentés : lecture de
// globalAlpha au moment de chaque appel, pas seulement en fin de frame.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { drawFpsView } from '../../src/render/fps-renderer.js';
import { PALETTE } from '../../src/render/palette.js';
import { WALL_TEXTURE_KINDS } from '../../src/render/wall-textures.js';
import { room } from './fps-test-grids.js';

/** Taille CSS de la vue : container factice 160 x 120 (pas de devicePixelRatio sous Node). */
const VIEW_WIDTH = 160;
const VIEW_HEIGHT = 120;
/** Voile de brouillard : plafond de DEFAULT_MAX_FOG (thème sombre : noir total, ]0, 1]). */
const MAX_FOG_ALPHA = 1;

/**
 * Contexte 2D factice : journalise, dans une séquence unique et dans l'ordre d'appel,
 * chaque drawImage et fillRect avec le globalAlpha et le fillStyle au moment de l'appel.
 */
function fakeContext(sequence) {
  return {
    globalAlpha: 1,
    fillStyle: '#000000',
    imageSmoothingEnabled: true,
    setTransform() {},
    createLinearGradient() { return { addColorStop() {} }; },
    fillRect(...args) {
      sequence.push({ kind: 'fill', args, fillStyle: this.fillStyle, globalAlpha: this.globalAlpha });
    },
    drawImage(image, ...args) {
      sequence.push({ kind: 'draw', image, args, globalAlpha: this.globalAlpha });
    },
    createImageData(w, h) {
      return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
    },
    putImageData() {},
  };
}

/**
 * Document factice. `created` garde l'ordre de création des canvas hors écran :
 * [0] = tampon sol/plafond, puis 2 canvas par type de mur. Les sprites n'en créent aucun.
 */
function makeEnv() {
  const sequence = [];
  const created = [];
  const ownerDocument = {
    createElement(tag) {
      const context = fakeContext([]);
      const element = {
        tag,
        width: 0,
        height: 0,
        getContext: () => context,
      };
      created.push(element);
      return element;
    },
  };
  const mainContext = fakeContext(sequence);
  const canvas = {
    width: 0,
    height: 0,
    clientWidth: 0,
    clientHeight: 0,
    style: {},
    parentElement: { clientWidth: VIEW_WIDTH, clientHeight: VIEW_HEIGHT },
    ownerDocument,
    getContext: () => mainContext,
  };
  return { sequence, created, canvas, mainContext };
}

/** Images de murs : canvas créés par getWallTextures (après le tampon sol/plafond). */
function wallImagesOf(created) {
  return new Set(created.slice(1, 1 + 2 * WALL_TEXTURE_KINDS.length));
}

/** Image de sprite fournie par l'appelant (Map kind -> image) : taille de texel connue. */
const SPRITE_KIND = 'testSprite';
const SPRITE_IMAGE = Object.freeze({ width: 8, height: 8 });

/** Palette valide unique par test (évite les effets du cache module de textures). */
let paletteCounter = 0;
function uniquePalette() {
  paletteCounter += 1;
  return { ...PALETTE, textureHeart: `#${paletteCounter.toString(16).padStart(6, '0')}` };
}

const grid = room(6, 6);
const player = { x: 2.5, y: 2.5, angle: 0.3 };

describe('drawFpsView : murs texturés opaques, voile de brouillard seul atténué', () => {
  test('chaque drawImage de mur est à globalAlpha === 1 au moment de l\'appel', () => {
    const env = makeEnv();
    const palette = uniquePalette();
    drawFpsView(env.canvas, grid, player, { palette });
    const walls = wallImagesOf(env.created);
    const wallDraws = env.sequence.filter((op) => op.kind === 'draw' && walls.has(op.image));
    assert.ok(wallDraws.length >= 2, `au moins 2 colonnes de mur attendues, obtenu ${wallDraws.length}`);
    for (const op of wallDraws) {
      assert.equal(op.globalAlpha, 1, `drawImage mur en x=${op.args[4]} : globalAlpha=${op.globalAlpha}`);
    }
  });

  test('voile de brouillard : fillRect à palette.fog avec 0 < globalAlpha <= 1', () => {
    const env = makeEnv();
    const palette = uniquePalette();
    drawFpsView(env.canvas, grid, player, { palette });
    const fogFills = env.sequence.filter((op) => op.kind === 'fill' && op.fillStyle === palette.fog);
    assert.ok(fogFills.length > 0, 'aucun voile de brouillard dessiné');
    for (const op of fogFills) {
      assert.ok(op.globalAlpha > 0 && op.globalAlpha <= MAX_FOG_ALPHA,
        `voile en x=${op.args[0]} : globalAlpha=${op.globalAlpha}`);
    }
  });

  test('ordre par colonne : le drawImage du mur précède le fillRect de son voile', () => {
    const env = makeEnv();
    const palette = uniquePalette();
    drawFpsView(env.canvas, grid, player, { palette });
    const ops = env.sequence;
    const fogIndexes = ops
      .map((op, i) => ({ op, i }))
      .filter(({ op }) => op.kind === 'fill' && op.fillStyle === palette.fog);
    assert.ok(fogIndexes.length > 0, 'aucun voile de brouillard dessiné');
    for (const { op, i } of fogIndexes) {
      const column = op.args[0];
      const previous = ops[i - 1];
      assert.ok(previous && previous.kind === 'draw' && previous.args[4] === column,
        `voile en x=${column} non précédé du drawImage de son mur`);
    }
  });

  test('globalAlpha === 1 en fin de frame, y compris sur deux frames consécutives', () => {
    const env = makeEnv();
    const palette = uniquePalette();
    const walls = () => wallImagesOf(env.created);

    drawFpsView(env.canvas, grid, player, { palette });
    assert.equal(env.mainContext.globalAlpha, 1, 'fin de frame 1');

    env.sequence.length = 0;
    drawFpsView(env.canvas, grid, player, { palette });
    assert.equal(env.mainContext.globalAlpha, 1, 'fin de frame 2');
    const firstWall = env.sequence.find((op) => op.kind === 'draw' && walls().has(op.image));
    assert.ok(firstWall, 'aucun mur dessiné en frame 2');
    assert.equal(firstWall.globalAlpha, 1, 'premier mur de la frame 2 à globalAlpha 1');
    for (const op of env.sequence.filter((o) => o.kind === 'draw' && walls().has(o.image))) {
      assert.equal(op.globalAlpha, 1, `frame 2, mur en x=${op.args[4]}`);
    }
  });

  test('avec sprites devant le joueur : les murs restent à globalAlpha === 1', () => {
    const env = makeEnv();
    const palette = uniquePalette();
    const sprites = [{ x: 3.2, y: 2.6, kind: SPRITE_KIND }];
    drawFpsView(env.canvas, grid, player, { palette, sprites, spriteImages: new Map([[SPRITE_KIND, SPRITE_IMAGE]]) });
    const walls = wallImagesOf(env.created);
    const wallDraws = env.sequence.filter((op) => op.kind === 'draw' && walls.has(op.image));
    const spriteDraws = env.sequence.filter((op) => op.kind === 'draw' && op.image === SPRITE_IMAGE);
    assert.ok(spriteDraws.length > 0, 'le sprite devant le joueur doit être dessiné (sinon test vide)');
    assert.ok(wallDraws.length >= 2, 'au moins 2 colonnes de mur attendues');
    for (const op of wallDraws) {
      assert.equal(op.globalAlpha, 1, `mur en x=${op.args[4]} avec sprites : globalAlpha=${op.globalAlpha}`);
    }
    assert.equal(env.mainContext.globalAlpha, 1, 'fin de frame avec sprites');
  });

  test('sprite dont le kind est absent de spriteImages : ignoré, aucune exception', () => {
    const env = makeEnv();
    const sprites = [{ x: 3.2, y: 2.6, kind: 'absent' }];
    assert.doesNotThrow(() => drawFpsView(env.canvas, grid, player, {
      palette: uniquePalette(), sprites, spriteImages: new Map([[SPRITE_KIND, SPRITE_IMAGE]]),
    }));
    assert.equal(env.sequence.filter((op) => op.kind === 'draw' && op.image === SPRITE_IMAGE).length, 0);
    assert.equal(env.mainContext.globalAlpha, 1);
  });

  test('sans sprites : spriteImages jamais consultée, aucune image de sprite dessinée', () => {
    const env = makeEnv();
    let reads = 0;
    const spy = { get() { reads += 1; return SPRITE_IMAGE; } };
    drawFpsView(env.canvas, grid, player, { palette: uniquePalette(), spriteImages: spy });
    drawFpsView(env.canvas, grid, player, { palette: uniquePalette(), sprites: [], spriteImages: spy });
    assert.equal(reads, 0, 'aucune lecture de la Map sans sprites');
    assert.equal(env.sequence.filter((op) => op.kind === 'draw' && op.image === SPRITE_IMAGE).length, 0);
  });

  test('worldSize par sprite : le sprite plus grand est dessiné deux fois plus haut', () => {
    const heightFor = (worldSize) => {
      const env = makeEnv();
      const sprites = [{ x: 3.2, y: 2.6, kind: SPRITE_KIND, worldSize }];
      drawFpsView(env.canvas, grid, player, {
        palette: uniquePalette(), sprites, spriteImages: new Map([[SPRITE_KIND, SPRITE_IMAGE]]),
      });
      const heights = env.sequence
        .filter((op) => op.kind === 'draw' && op.image === SPRITE_IMAGE)
        .map((op) => op.args[7]);
      assert.ok(heights.length > 0, `worldSize ${worldSize} : sprite non dessiné`);
      assert.ok(heights.every((h) => h === heights[0]), 'hauteur constante sur les bandes');
      return heights[0];
    };
    const base = heightFor(0.35);
    const double = heightFor(0.7);
    assert.ok(Math.abs(double / base - 2) < 1e-6, `ratio ${double / base}`);
  });

  test('worldSize invalide (<= 0, non fini) : sprite ignoré, aucune exception', () => {
    for (const worldSize of [0, -1, NaN, Infinity]) {
      const env = makeEnv();
      const sprites = [{ x: 3.2, y: 2.6, kind: SPRITE_KIND, worldSize }];
      assert.doesNotThrow(() => drawFpsView(env.canvas, grid, player, {
        palette: uniquePalette(), sprites, spriteImages: new Map([[SPRITE_KIND, SPRITE_IMAGE]]),
      }), String(worldSize));
      assert.equal(env.sequence.filter((op) => op.kind === 'draw' && op.image === SPRITE_IMAGE).length, 0, String(worldSize));
      assert.equal(env.mainContext.globalAlpha, 1, String(worldSize));
    }
  });
});

// --- Sortie : option exit (plan docs/design/dark-sortie-victoire.md §4.1) ---
import { fogFactor, mixColor, castRays } from '../../src/render/raycaster.js';
import { EXIT_FOG_SCALE } from '../../src/render/exit-texture.js';
import { gridFromRows } from './fps-test-grids.js';

/** Env. dont les canvas hors écran gardent les pixels posés (repère la texture de sortie). */
function makeExitEnv({ withDocument = true } = {}) {
  const base = makeEnv();
  const pixelsOf = new Map();
  if (withDocument) {
    base.canvas.ownerDocument = {
      createElement(tag) {
        const context = fakeContext([]);
        const element = { tag, width: 0, height: 0, getContext: () => context };
        context.putImageData = (imageData) => { pixelsOf.set(element, imageData.data); };
        base.created.push(element);
        return element;
      },
    };
  } else {
    delete base.canvas.ownerDocument;
  }
  return { ...base, pixelsOf };
}

/** Palette avec couleurs exit* uniques (évite le cache module), cœur reconnaissable. */
let exitPaletteCounter = 0;
function exitPalette() {
  exitPaletteCounter += 1;
  const n = exitPaletteCounter.toString(16).padStart(4, '0');
  return { ...uniquePalette(), exitFrame: `#01${n}`, exitGlow: `#02${n}`, exitCore: `#03${n}` };
}

function hasColor(data, color) {
  const r = parseInt(color.slice(1, 3), 16);
  const g = parseInt(color.slice(3, 5), 16);
  const b = parseInt(color.slice(5, 7), 16);
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] === r && data[i + 1] === g && data[i + 2] === b) return true;
  }
  return false;
}

function exitImagesOf(env, palette) {
  return new Set([...env.pixelsOf].filter(([, data]) => hasColor(data, palette.exitCore)).map(([el]) => el));
}

// Couloir est-ouest long : sortie en (8, 1), joueur en (1.5, 1.5) regardant l'est vers le
// mur (9, 1), face tournée vers la sortie.
const exitCorridor = gridFromRows(['##########', '#........#', '##########']);
const exitPlayer = { x: 1.5, y: 1.5, angle: 0 };
const corridorExit = Object.freeze({ tx: 8, ty: 1 });

describe('drawFpsView : faces de sortie (option exit)', () => {
  test('faces tournées vers la sortie : texture de sortie dessinée, à globalAlpha 1', () => {
    const env = makeExitEnv();
    const palette = exitPalette();
    drawFpsView(env.canvas, exitCorridor, exitPlayer, { palette, exit: corridorExit });
    const exitImages = exitImagesOf(env, palette);
    assert.equal(exitImages.size, 1, 'une texture de sortie hors écran');
    const draws = env.sequence.filter((op) => op.kind === 'draw' && exitImages.has(op.image));
    assert.ok(draws.length > 0, 'aucune colonne de sortie dessinée');
    for (const op of draws) assert.equal(op.globalAlpha, 1);
  });

  test('voile de brouillard des faces de sortie = voile normal * EXIT_FOG_SCALE', () => {
    const fogByColumn = (exit) => {
      const env = makeExitEnv();
      const palette = exitPalette();
      drawFpsView(env.canvas, exitCorridor, exitPlayer, { palette, exit });
      const exitImages = exitImagesOf(env, palette);
      const result = new Map();
      env.sequence.forEach((op, i) => {
        if (op.kind !== 'fill' || op.fillStyle !== palette.fog) return;
        const prev = env.sequence[i - 1];
        if (prev?.kind !== 'draw') return;
        result.set(op.args[0], { alpha: op.globalAlpha, exit: exitImages.has(prev.image) });
      });
      return result;
    };
    const normal = fogByColumn(undefined);
    const withExit = fogByColumn(corridorExit);
    let compared = 0;
    for (const [x, { alpha, exit }] of withExit) {
      if (!exit) continue;
      const ref = normal.get(x);
      assert.ok(ref, `colonne ${x} : voile normal absent`);
      assert.ok(Math.abs(alpha - ref.alpha * EXIT_FOG_SCALE) < 1e-9, `colonne ${x} : ${alpha} vs ${ref.alpha}`);
      compared++;
    }
    assert.ok(compared > 0, 'aucune colonne de sortie avec voile (test vide)');
  });

  test('sans exit (absent ou null) : aucune texture de sortie dessinée', () => {
    for (const exit of [undefined, null]) {
      const env = makeExitEnv();
      const palette = exitPalette();
      drawFpsView(env.canvas, exitCorridor, exitPlayer, { palette, exit });
      const exitImages = exitImagesOf(env, palette);
      const draws = env.sequence.filter((op) => op.kind === 'draw' && exitImages.has(op.image));
      assert.equal(draws.length, 0, String(exit));
    }
  });

  test('exit ailleurs (face non tournée vers la sortie) : aucune colonne de sortie', () => {
    const env = makeExitEnv();
    const palette = exitPalette();
    // Sortie en (1, 1) derrière le joueur regardant l'est : le mur (9, 1) n'est pas adjacent.
    drawFpsView(env.canvas, exitCorridor, { x: 4.5, y: 1.5, angle: 0 }, { palette, exit: { tx: 1, ty: 1 } });
    const exitImages = exitImagesOf(env, palette);
    const draws = env.sequence.filter((op) => op.kind === 'draw' && exitImages.has(op.image));
    // Le champ de vision (est) ne montre pas le mur ouest (0, 1).
    assert.equal(draws.length, 0);
  });

  test('exit mal formé : aucune exception', () => {
    for (const exit of [{}, { tx: NaN, ty: 1 }, { tx: '8', ty: 1 }, 42]) {
      const env = makeExitEnv();
      assert.doesNotThrow(() => drawFpsView(env.canvas, exitCorridor, exitPlayer, { palette: exitPalette(), exit }));
      assert.equal(env.mainContext.globalAlpha, 1);
    }
  });

  test('repli aplat (pas de ownerDocument) : exitGlow mélangé vers fog * EXIT_FOG_SCALE', () => {
    const env = makeExitEnv({ withDocument: false });
    const palette = exitPalette();
    assert.doesNotThrow(() => drawFpsView(env.canvas, exitCorridor, exitPlayer, { palette, exit: corridorExit }));
    const hits = castRays(exitCorridor, exitPlayer, VIEW_WIDTH / 2);
    const expected = new Set(hits.map((h) => mixColor(palette.exitGlow, palette.fog, fogFactor(h.distance) * EXIT_FOG_SCALE)));
    const fills = env.sequence.filter((op) => op.kind === 'fill' && expected.has(op.fillStyle));
    assert.ok(fills.length > 0, 'aucune colonne de sortie en aplat');
  });
});

/**
 * Vignette de danger (plan docs/design/indicateur-danger.md) : le contexte factice reçoit
 * createRadialGradient ; chaque dégradé créé et ses arrêts sont journalisés.
 */
function makeDangerEnv() {
  const env = makeEnv();
  const gradients = [];
  env.mainContext.createRadialGradient = () => {
    const stops = [];
    const gradient = { stops, addColorStop(offset, color) { stops.push([offset, color]); } };
    gradients.push(gradient);
    return gradient;
  };
  return { ...env, gradients };
}

/** Remplissages de la vignette : fillRect dont le fillStyle est un dégradé créé. */
function vignetteFillsOf(env) {
  return env.sequence.filter((op) => op.kind === 'fill' && env.gradients.includes(op.fillStyle));
}

describe('drawFpsView : vignette de danger (option danger)', () => {
  test('danger absent : aucun dégradé créé, aucune vignette', () => {
    const env = makeDangerEnv();
    drawFpsView(env.canvas, grid, player, { palette: uniquePalette() });
    assert.equal(env.gradients.length, 0);
    assert.equal(vignetteFillsOf(env).length, 0);
  });

  test('danger 0 : rien dessiné', () => {
    const env = makeDangerEnv();
    drawFpsView(env.canvas, grid, player, { palette: uniquePalette(), danger: 0 });
    assert.equal(env.gradients.length, 0);
    assert.equal(vignetteFillsOf(env).length, 0);
  });

  test('danger NaN : rien dessiné, aucune exception', () => {
    const env = makeDangerEnv();
    assert.doesNotThrow(() => drawFpsView(env.canvas, grid, player, { palette: uniquePalette(), danger: NaN }));
    assert.equal(env.gradients.length, 0);
    assert.equal(vignetteFillsOf(env).length, 0);
  });

  test('danger négatif : rien dessiné', () => {
    const env = makeDangerEnv();
    drawFpsView(env.canvas, grid, player, { palette: uniquePalette(), danger: -0.5 });
    assert.equal(env.gradients.length, 0);
    assert.equal(vignetteFillsOf(env).length, 0);
  });

  test('danger 0.5 : un dégradé radial et un fillRect plein canvas, alpha 0.3', () => {
    const env = makeDangerEnv();
    drawFpsView(env.canvas, grid, player, { palette: uniquePalette(), danger: 0.5 });
    assert.equal(env.gradients.length, 1);
    const fills = vignetteFillsOf(env);
    assert.equal(fills.length, 1);
    assert.equal(fills[0].args[0], 0);
    assert.equal(fills[0].args[1], 0);
    assert.ok(Math.abs(fills[0].globalAlpha - 0.3) < 1e-12, `globalAlpha=${fills[0].globalAlpha}`);
  });

  test('vignette dessinée après les sprites et les murs (en dernier)', () => {
    const env = makeDangerEnv();
    drawFpsView(env.canvas, grid, player, { palette: uniquePalette(), danger: 0.5 });
    const lastIndex = env.sequence.findIndex((op) => env.gradients.includes(op.fillStyle));
    assert.ok(lastIndex >= 0);
    const after = env.sequence.slice(lastIndex + 1);
    assert.equal(after.length, 0, `opérations après la vignette : ${after.length}`);
  });

  test('couleur : arrêt 1 du dégradé = palette.dangerVignette', () => {
    const env = makeDangerEnv();
    const palette = { ...uniquePalette(), dangerVignette: '#123456' };
    drawFpsView(env.canvas, grid, player, { palette, danger: 1 });
    const stops = env.gradients[0].stops;
    assert.ok(stops.some(([offset, color]) => offset === 1 && color === '#123456'),
      `arrêts : ${JSON.stringify(stops)}`);
  });

  test('danger 5 : clampé à 1, alpha 0.6 (DANGER_MAX_ALPHA)', () => {
    const env = makeDangerEnv();
    drawFpsView(env.canvas, grid, player, { palette: uniquePalette(), danger: 5 });
    const fills = vignetteFillsOf(env);
    assert.equal(fills.length, 1);
    assert.ok(Math.abs(fills[0].globalAlpha - 0.6) < 1e-12, `globalAlpha=${fills[0].globalAlpha}`);
  });

  test('globalAlpha final = 1 après une frame avec vignette', () => {
    const env = makeDangerEnv();
    drawFpsView(env.canvas, grid, player, { palette: uniquePalette(), danger: 0.7 });
    assert.equal(env.mainContext.globalAlpha, 1);
  });

  test('murs toujours à globalAlpha 1 avec vignette active', () => {
    const env = makeDangerEnv();
    drawFpsView(env.canvas, grid, player, { palette: uniquePalette(), danger: 0.7 });
    const walls = wallImagesOf(env.created);
    const wallDraws = env.sequence.filter((op) => op.kind === 'draw' && walls.has(op.image));
    assert.ok(wallDraws.length >= 2);
    for (const op of wallDraws) assert.equal(op.globalAlpha, 1);
  });
});

// --- Difficulté (plan docs/design/difficulte.md §6, test 13) : option fogDistance ---

/** Voiles de brouillard des murs (fillRect à palette.fog), indexés par x. */
function fogVeils(fogDistance, withOption = true) {
  const env = makeEnv();
  const palette = uniquePalette();
  const options = withOption ? { palette, fogDistance } : { palette };
  drawFpsView(env.canvas, grid, player, options);
  const walls = wallImagesOf(env.created);
  const wallDraws = env.sequence.filter((op) => op.kind === 'draw' && walls.has(op.image));
  const veils = new Map();
  for (const op of env.sequence) {
    if (op.kind === 'fill' && op.fillStyle === palette.fog) veils.set(op.args[0], op.globalAlpha);
  }
  return { veils, wallDraws, env };
}

describe('drawFpsView : option fogDistance', () => {
  test('portée plus courte : voile de chaque mur au moins aussi fort, plus fort au total', () => {
    const base = fogVeils(undefined, false).veils;
    const short = fogVeils(4.5).veils;
    assert.ok(base.size > 0);
    let stronger = 0;
    for (const [x, alpha] of base) {
      assert.ok(short.has(x), `voile absent en x=${x} avec portée 4.5`);
      assert.ok(short.get(x) >= alpha - 1e-12, `x=${x} : ${short.get(x)} < ${alpha}`);
      if (short.get(x) > alpha + 1e-9) stronger++;
    }
    assert.ok(stronger > 0, 'aucun voile plus fort avec une portée plus courte');
  });

  test('portée plus longue : voiles plus faibles', () => {
    const base = fogVeils(undefined, false).veils;
    const long = fogVeils(8).veils;
    let weaker = 0;
    for (const [x, alpha] of base) {
      if (long.has(x)) {
        assert.ok(long.get(x) <= alpha + 1e-12, `x=${x}`);
        if (long.get(x) < alpha - 1e-9) weaker++;
      } else {
        weaker++;
      }
    }
    assert.ok(weaker > 0);
  });

  test('valeur invalide : aucune exception, même résultat que la valeur par défaut', () => {
    const base = [...fogVeils(undefined, false).veils];
    for (const v of [0, -2, NaN, Infinity, -Infinity, '4', null, {}]) {
      let got;
      assert.doesNotThrow(() => { got = fogVeils(v).veils; }, String(v));
      assert.deepEqual([...got], base, `fogDistance=${String(v)}`);
    }
    assert.deepEqual([...fogVeils(6).veils], base, 'FOG_DISTANCE explicite');
  });

  test('globalAlpha === 1 pour chaque tranche de mur, quelle que soit la portée', () => {
    for (const v of [4.5, 6, 8, 0.5, 50]) {
      const { wallDraws } = fogVeils(v);
      assert.ok(wallDraws.length >= 2, `fogDistance=${v}`);
      for (const op of wallDraws) assert.equal(op.globalAlpha, 1, `fogDistance=${v}`);
    }
  });
});

// --- Qualité de rendu adaptative (docs/design/rendu-adaptatif.md, T16) : option columnWidth ---

/** Tranches de mur dessinées : { x, w } par drawImage de mur, dans l'ordre d'appel. */
function wallSlices(options) {
  const env = makeEnv();
  const palette = uniquePalette();
  drawFpsView(env.canvas, grid, player, { palette, ...options });
  const walls = wallImagesOf(env.created);
  return env.sequence
    .filter((op) => op.kind === 'draw' && walls.has(op.image))
    .map((op) => ({ x: op.args[4], w: op.args[6] }));
}

describe('drawFpsView : option columnWidth (qualité de rendu adaptative)', () => {
  for (const cw of [2, 3, 4]) {
    test(`columnWidth ${cw} : ceil(${VIEW_WIDTH} / ${cw}) colonnes, couvrant la vue sans trou`, () => {
      const slices = wallSlices({ columnWidth: cw });
      assert.equal(slices.length, Math.ceil(VIEW_WIDTH / cw));
      let expectedX = 0;
      for (const { x, w } of slices) {
        assert.equal(x, expectedX, `colonne en x=${x}`);
        assert.ok(w > 0 && w <= cw, `largeur ${w} pour columnWidth ${cw}`);
        expectedX += w;
      }
      assert.equal(expectedX, VIEW_WIDTH, 'couverture exacte de la largeur');
    });
  }

  test('columnWidth 4 : chaque tranche (sauf la dernière) fait 4 px', () => {
    const slices = wallSlices({ columnWidth: 4 });
    for (const { w } of slices.slice(0, -1)) assert.equal(w, 4);
  });

  test('valeurs invalides (absente, 0, 1, 5, 2.5, \'3\', null, NaN, -2, 6) : même rendu que 2 px', () => {
    const base = wallSlices({});
    assert.equal(base.length, Math.ceil(VIEW_WIDTH / 2));
    assert.deepEqual(wallSlices({}), base);
    for (const v of [0, 1, 5, 2.5, '3', null, NaN, -2, 6]) {
      assert.deepEqual(wallSlices({ columnWidth: v }), base, `columnWidth=${String(v)}`);
    }
  });

  test('sol et plafond : tampon au même palier que les murs, étiré sur toute la vue', () => {
    for (const [cw, width, height] of [[2, 80, 60], [3, 54, 40], [4, 40, 30], [2, 80, 60], [5, 80, 60]]) {
      const env = makeEnv();
      drawFpsView(env.canvas, grid, player, { palette: uniquePalette(), columnWidth: cw });
      const buffer = env.created[0];
      assert.deepEqual([buffer.width, buffer.height], [width, height], `columnWidth ${cw}`);
      const draws = env.sequence.filter((op) => op.kind === 'draw' && op.image === buffer);
      assert.deepEqual(draws.map((op) => op.args), [[0, 0, width, height, 0, 0, VIEW_WIDTH, VIEW_HEIGHT]]);
    }
  });

  test('changement de palier en cours de partie : nouveau tampon une seule fois', () => {
    const env = makeEnv();
    const palette = uniquePalette();
    const createdAfter = (cw) => {
      drawFpsView(env.canvas, grid, player, { palette, columnWidth: cw });
      return env.created.length;
    };
    const start = createdAfter(2);
    assert.equal(createdAfter(2), start, 'même palier : tampon réutilisé');
    assert.equal(createdAfter(3), start + 1, 'palier 3 : un tampon de plus');
    assert.equal(createdAfter(3), start + 1, 'palier 3 stable : tampon réutilisé');
  });

  test('valeur invalide : aucune exception', () => {
    for (const v of [0, 5, 2.5, '3', null, NaN, undefined]) {
      assert.doesNotThrow(() => wallSlices({ columnWidth: v }), String(v));
    }
  });

  for (const cw of [3, 4]) {
    test(`sprites alignés sur la grille de ${cw} px`, () => {
      const env = makeEnv();
      const palette = uniquePalette();
      const sprites = [{ x: 3.2, y: 2.6, kind: SPRITE_KIND }];
      drawFpsView(env.canvas, grid, player, {
        palette,
        sprites,
        spriteImages: new Map([[SPRITE_KIND, SPRITE_IMAGE]]),
        columnWidth: cw,
      });
      const spriteDraws = env.sequence.filter((op) => op.kind === 'draw' && op.image === SPRITE_IMAGE);
      assert.ok(spriteDraws.length > 0, 'le sprite doit être dessiné (sinon test vide)');
      assert.ok(spriteDraws.length >= 2, 'plusieurs tranches attendues pour le sprite');
      // Le premier morceau part du bord gauche du sprite (fractionnaire) ; les suivants
      // commencent sur la grille de colonnes. Aucune tranche ne dépasse une colonne.
      for (const op of spriteDraws.slice(1)) {
        assert.equal(op.args[4] % cw, 0, `sprite en x=${op.args[4]} non aligné sur ${cw} px`);
      }
      for (const op of spriteDraws) {
        assert.ok(op.args[6] <= cw + 1e-9, `tranche de sprite plus large que ${cw} px : ${op.args[6]}`);
      }
    });
  }
});

describe('drawFpsView : sprites émissifs et élévation (version Chasse)', () => {
  /** Alpha du voile de brouillard appliqué au sprite (fillRect sur le canvas de teinte). */
  function spriteFogAlpha(extra) {
    const env = makeEnv();
    const alphas = [];
    env.mainContext.canvas = env.canvas; // the sprite fog tint reads ctx.canvas.ownerDocument
    const originalCreate = env.canvas.ownerDocument.createElement;
    env.canvas.ownerDocument.createElement = (tag) => {
      const element = originalCreate(tag);
      const context = element.getContext('2d');
      const originalFill = context.fillRect;
      context.clearRect = () => {};
      context.fillRect = function fillRect(...args) {
        if (this.globalCompositeOperation === 'source-atop') alphas.push(this.globalAlpha);
        return originalFill.apply(this, args);
      };
      return element;
    };
    drawFpsView(env.canvas, grid, { x: 1.5, y: 3, angle: 0 }, {
      palette: uniquePalette(),
      fogDistance: 6,
      sprites: [{ x: 4.5, y: 3, kind: SPRITE_KIND, ...extra }],
      spriteImages: new Map([[SPRITE_KIND, SPRITE_IMAGE]]),
    });
    assert.ok(env.sequence.some((op) => op.kind === 'draw' && op.image !== undefined), 'dessin attendu');
    return alphas;
  }

  test('emissive : brouillard du sprite réduit (x EXIT_FOG_SCALE), sinon inchangé', () => {
    const normal = spriteFogAlpha({});
    const emissive = spriteFogAlpha({ emissive: true });
    assert.ok(normal.length > 0 && normal[0] > 0, 'brouillard attendu sur le sprite normal');
    assert.ok(emissive.length > 0, 'brouillard attendu sur le sprite émissif');
    assert.ok(emissive[0] < normal[0], `émissif ${emissive[0]} < normal ${normal[0]}`);
    assert.ok(Math.abs(emissive[0] / normal[0] - EXIT_FOG_SCALE) < 1e-9);
  });

  test('elevation : le sprite est dessiné plus haut qu\'au sol', () => {
    const topFor = (elevation) => {
      const env = makeEnv();
      drawFpsView(env.canvas, grid, { x: 1.5, y: 3, angle: 0 }, {
        palette: uniquePalette(),
        sprites: [{ x: 3.5, y: 3, kind: SPRITE_KIND, worldSize: 0.2, elevation }],
        spriteImages: new Map([[SPRITE_KIND, SPRITE_IMAGE]]),
      });
      const draws = env.sequence.filter((op) => op.kind === 'draw' && op.image === SPRITE_IMAGE);
      assert.ok(draws.length > 0, `elevation ${elevation} : sprite non dessiné`);
      return draws[0].args[5];
    };
    assert.ok(topFor(0.4) < topFor(0));
  });

  test('elevation invalide : sprite ignoré, aucune exception, globalAlpha remis à 1', () => {
    for (const elevation of [-1, NaN, 'x']) {
      const env = makeEnv();
      assert.doesNotThrow(() => drawFpsView(env.canvas, grid, player, {
        palette: uniquePalette(),
        sprites: [{ x: 3.2, y: 2.6, kind: SPRITE_KIND, elevation }],
        spriteImages: new Map([[SPRITE_KIND, SPRITE_IMAGE]]),
      }));
      assert.equal(env.sequence.filter((op) => op.kind === 'draw' && op.image === SPRITE_IMAGE).length, 0);
      assert.equal(env.mainContext.globalAlpha, 1);
    }
  });
});

// --- Brouillard des sprites : un canvas de teinte par taille d'image (docs/design/plantage-tir-ipad.md) ---

/** Contexte 2D factice journalisant dans `log` ; `element` = canvas propriétaire (null = principal). */
function spriteContext(log, element) {
  return {
    element,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '#000000',
    imageSmoothingEnabled: true,
    canvas: null,
    setTransform() {}, save() {}, restore() {}, beginPath() {}, closePath() {},
    moveTo() {}, lineTo() {}, rect() {}, fill() {}, clip() {}, translate() {}, scale() {},
    createLinearGradient() { return { addColorStop() {} }; },
    clearRect() { log.push({ kind: 'clear', element }); },
    fillRect(...args) {
      log.push({ kind: 'fill', element, args, composite: this.globalCompositeOperation, globalAlpha: this.globalAlpha });
    },
    drawImage(image, ...args) {
      log.push({ kind: 'draw', element, image, args, composite: this.globalCompositeOperation });
    },
    createImageData(w, h) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; },
    putImageData() {},
  };
}

/** Document factice : canvas avec setters espionnés (width/height). `state.failTint` : getContext nul. */
function spriteDocument(env) {
  return {
    createElement(tag) {
      const element = {
        tag,
        widthSets: 0,
        heightSets: 0,
        _w: 0,
        _h: 0,
        get width() { return this._w; },
        set width(v) { this.widthSets += 1; this._w = v; },
        get height() { return this._h; },
        set height(v) { this.heightSets += 1; this._h = v; },
      };
      const context = spriteContext(env.log, element);
      element.getContext = () => (env.state.failTint ? null : context);
      return element;
    },
  };
}

function spriteEnv() {
  const env = { log: [], state: { failTint: false } };
  env.ownerDocument = spriteDocument(env);
  env.mainContext = spriteContext(env.log, null);
  env.canvas = {
    width: 0,
    height: 0,
    clientWidth: 0,
    clientHeight: 0,
    style: {},
    parentElement: { clientWidth: VIEW_WIDTH, clientHeight: VIEW_HEIGHT },
    ownerDocument: env.ownerDocument,
    getContext: () => env.mainContext,
  };
  env.mainContext.canvas = env.canvas;
  return env;
}

/** Canvas de teinte : canvas hors écran ayant reçu un voile source-atop. */
function tintCanvasesOf(env) {
  const tints = new Set();
  for (const op of env.log) {
    if (op.kind === 'fill' && op.element && op.composite === 'source-atop') tints.add(op.element);
  }
  return [...tints];
}

const SPRITE_PLAYER = Object.freeze({ x: 1.5, y: 3, angle: 0 });
function spriteAt(kind) { return { x: 4.5, y: 3, kind }; }
function sized(n) { return { width: n, height: n }; }
function drawSprites(env, palette, sprites, images) {
  drawFpsView(env.canvas, grid, SPRITE_PLAYER, { palette, fogDistance: 6, sprites, spriteImages: images });
}

describe('drawFpsView : brouillard des sprites, canvas de teinte par taille (plantage iPad)', () => {
  test('sprites de 64, 32 et 48 px puis plusieurs images : 3 canvas de teinte au total', () => {
    const env = spriteEnv();
    const palette = uniquePalette();
    const images = new Map([['big', sized(64)], ['small', sized(32)], ['mid', sized(48)]]);
    const sprites = [spriteAt('big'), spriteAt('small'), spriteAt('mid')];
    for (let frame = 0; frame < 3; frame += 1) drawSprites(env, palette, sprites, images);
    const tints = tintCanvasesOf(env);
    assert.equal(tints.length, 3, `canvas de teinte créés : ${tints.length}`);
    assert.deepEqual(tints.map((t) => t.width).sort((a, b) => a - b), [32, 48, 64]);
  });

  test('width/height fixés à la création : jamais réaffectés (setters espions)', () => {
    const env = spriteEnv();
    const palette = uniquePalette();
    const images = new Map([['big', sized(64)], ['small', sized(32)], ['mid', sized(48)]]);
    const sprites = [spriteAt('big'), spriteAt('small'), spriteAt('mid')];
    drawSprites(env, palette, sprites, images);
    const afterFirst = tintCanvasesOf(env).map((t) => [t.widthSets, t.heightSets]);
    assert.equal(afterFirst.length, 3, 'trois canvas de teinte à la première image');
    drawSprites(env, palette, sprites, images);
    drawSprites(env, palette, sprites, images);
    const tints = tintCanvasesOf(env);
    assert.equal(tints.length, 3, 'aucun canvas de teinte recréé');
    for (const t of tints) {
      assert.equal(t.widthSets, 1, `width réaffectée : ${t.widthSets} fois`);
      assert.equal(t.heightSets, 1, `height réaffectée : ${t.heightSets} fois`);
    }
  });

  test('deux sprites de même taille : même canvas, teinté avant chaque dessin', () => {
    const env = spriteEnv();
    const palette = uniquePalette();
    const images = new Map([['a', sized(64)], ['b', sized(64)]]);
    drawSprites(env, palette, [spriteAt('a'), spriteAt('b')], images);
    const tints = tintCanvasesOf(env);
    assert.equal(tints.length, 1, 'un seul canvas pour deux sprites de même taille');
    const tint = tints[0];
    const ops = env.log;
    const fillIdx = [];
    const drawIdx = [];
    ops.forEach((op, i) => {
      if (op.kind === 'fill' && op.element === tint && op.composite === 'source-atop') fillIdx.push(i);
      if (op.kind === 'draw' && op.element === null && op.image === tint) drawIdx.push(i);
    });
    assert.equal(fillIdx.length, 2, 'une teinte par sprite');
    assert.ok(drawIdx.length >= 2, 'le canvas de teinte est dessiné pour chaque sprite');
    for (const i of drawIdx) {
      const k = fillIdx.filter((j) => j < i).length;
      assert.ok(k >= 1, `dessin du canvas de teinte en ${i} sans teinte préalable`);
      const fill = fillIdx[k - 1];
      const from = k >= 2 ? fillIdx[k - 2] : -1;
      const between = ops.slice(from + 1, fill);
      assert.ok(between.some((op) => op.kind === 'clear' && op.element === tint),
        `canvas non effacé avant la teinte n°${k}`);
      assert.ok(between.some((op) => op.kind === 'draw' && op.element === tint),
        `aucun dessin du sprite dans le canvas de teinte avant la teinte n°${k}`);
    }
  });

  test('plus de 8 tailles distinctes : pas d\'exception, sprites dessinés', () => {
    const env = spriteEnv();
    const palette = uniquePalette();
    const images = new Map();
    const sprites = [];
    for (let n = 0; n < 10; n += 1) {
      images.set(`s${n}`, sized(8 + n * 4));
      sprites.push(spriteAt(`s${n}`));
    }
    assert.doesNotThrow(() => drawSprites(env, palette, sprites, images));
    const drawnTints = tintCanvasesOf(env)
      .filter((t) => env.log.some((op) => op.kind === 'draw' && op.element === null && op.image === t));
    assert.ok(drawnTints.length >= 10, `sprites dessinés via teinte : ${drawnTints.length}`);
    assert.equal(env.mainContext.globalAlpha, 1);
  });

  test('cache borné à 8 tailles : 8 gardées, la 9e vide le cache', () => {
    const env = spriteEnv();
    const palette = uniquePalette();
    const images = new Map();
    for (let n = 0; n < 9; n += 1) images.set(`k${n}`, sized(16 + n * 4));
    for (let n = 0; n < 8; n += 1) drawSprites(env, palette, [spriteAt(`k${n}`)], images);
    assert.equal(tintCanvasesOf(env).length, 8, 'huit canvas pour huit tailles');
    for (let n = 0; n < 8; n += 1) drawSprites(env, palette, [spriteAt(`k${n}`)], images);
    assert.equal(tintCanvasesOf(env).length, 8, 'huit tailles déjà en cache : aucun canvas de plus');
    drawSprites(env, palette, [spriteAt('k8')], images);
    const after9 = tintCanvasesOf(env).length;
    assert.equal(after9, 9, 'neuvième taille créée');
    drawSprites(env, palette, [spriteAt('k0')], images);
    assert.ok(tintCanvasesOf(env).length > after9, 'k0 recréé : le cache a été vidé à 8 entrées');
  });

  test('changement d\'ownerDocument : cache repart vide, nouveaux canvas', () => {
    const env = spriteEnv();
    const palette = uniquePalette();
    const images = new Map([['big', sized(64)]]);
    drawSprites(env, palette, [spriteAt('big')], images);
    const first = tintCanvasesOf(env);
    assert.equal(first.length, 1);
    const other = spriteEnv();
    env.canvas.ownerDocument = other.ownerDocument;
    drawSprites(env, palette, [spriteAt('big')], images);
    const second = tintCanvasesOf(other);
    assert.ok(second.length >= 1, 'canvas de teinte créé dans le nouveau document');
    for (const t of second) assert.ok(!first.includes(t), 'canvas de l\'ancien document réutilisé');
  });

  test('getContext nul sur le canvas de teinte : image source dessinée, pas d\'exception', () => {
    const env = spriteEnv();
    const palette = uniquePalette();
    const images = new Map([['big', sized(64)]]);
    const sprite = images.get('big');
    drawFpsView(env.canvas, grid, SPRITE_PLAYER, { palette, fogDistance: 6 });
    env.state.failTint = true;
    env.log.length = 0;
    assert.doesNotThrow(() => drawSprites(env, palette, [spriteAt('big')], images));
    const sourceDraws = env.log.filter((op) => op.kind === 'draw' && op.element === null && op.image === sprite);
    assert.ok(sourceDraws.length > 0, 'image source du sprite non dessinée');
    assert.equal(tintCanvasesOf(env).length, 0, 'aucun voile de teinte sans contexte');
    assert.equal(env.mainContext.globalAlpha, 1);
  });
});
