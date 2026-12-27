// Plan docs/design/titre-amiga.md (T1) : illustration « Amiga » de l'écran titre, dessinée
// en grille 160 x 100 par fillRect sous un contexte 2D factice. Ne lève jamais ; TITLE_ART
// gelé ; seul import : ./palette.js ; aucun dégradé, trait ni drawImage.
import { test, describe, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { TITLE_ART, TITLE_SCENE, drawTitleArt } from '../../src/render/title-renderer.js';
import { PALETTE } from '../../src/render/palette.js';

const GRID_W = 160;
const GRID_H = 100;

/**
 * Contexte 2D factice : enregistre chaque appel de méthode (nom et arguments, plus le
 * fillStyle courant pour fillRect). Les propriétés affectées restent lisibles.
 */
function fakeContext(calls) {
  const target = { fillStyle: '#000000' };
  return new Proxy(target, {
    get(obj, prop) {
      if (prop in obj) return obj[prop];
      if (typeof prop !== 'string') return undefined;
      return (...args) => {
        calls.push({ name: prop, args, fillStyle: obj.fillStyle });
      };
    },
  });
}

/** Canvas factice ; `context` : 'fake' (par défaut), null, ou un objet à renvoyer. */
function fakeCanvas({ clientWidth = 640, context = 'fake', parentWidth } = {}) {
  const calls = [];
  const canvas = {
    width: 300,
    height: 150,
    clientWidth,
    style: {},
    parentElement: parentWidth === undefined ? null : { clientWidth: parentWidth },
    getContext: () => (context === 'fake' ? fakeContext(calls) : context),
  };
  return { canvas, calls };
}

/**
 * Rejoue les fillRect dans la grille : chaque pixel reçoit la dernière couleur peinte.
 * Vérifie que chaque rectangle est entier, de taille positive et dans la grille 160 x 100.
 */
function paintGrid(calls) {
  const color = new Array(GRID_W * GRID_H).fill(null);
  for (const call of calls) {
    if (call.name !== 'fillRect') continue;
    const [x, y, w, h] = call.args;
    for (const v of [x, y, w, h]) assert.ok(Number.isInteger(v), `rectangle non entier : ${call.args}`);
    assert.ok(w > 0 && h > 0, `rectangle vide : ${call.args}`);
    assert.ok(x >= 0 && y >= 0 && x + w <= GRID_W && y + h <= GRID_H, `hors grille : ${call.args}`);
    for (let j = y; j < y + h; j++) {
      for (let i = x; i < x + w; i++) color[j * GRID_W + i] = call.fillStyle.toLowerCase();
    }
  }
  return color;
}

const pixel = (color, x, y) => color[y * GRID_W + x];

const savedDpr = Object.getOwnPropertyDescriptor(globalThis, 'devicePixelRatio');
function withDpr(value) {
  Object.defineProperty(globalThis, 'devicePixelRatio', { configurable: true, value, writable: true });
}
afterEach(() => {
  if (savedDpr) Object.defineProperty(globalThis, 'devicePixelRatio', savedDpr);
  else delete globalThis.devicePixelRatio;
});

describe('title-renderer.js (plan T1, titre-amiga)', () => {
  test('TITLE_ART gelé et de dimensions 160 x 100', () => {
    assert.ok(Object.isFrozen(TITLE_ART));
    assert.equal(TITLE_ART.width, GRID_W);
    assert.equal(TITLE_ART.height, GRID_H);
  });

  test('seul import : ./palette.js, aucun import de src/game/', () => {
    const code = readFileSync(new URL('../../src/render/title-renderer.js', import.meta.url), 'utf8');
    const imports = [...code.matchAll(/^\s*import\s[^;]*?from\s+['"]([^'"]+)['"]/gm)].map((m) => m[1]);
    assert.deepEqual(imports, ['./palette.js']);
    assert.doesNotMatch(code, /game\//);
  });

  test('palette : nouvelles clés titleSkin, titleSkinDark, titleEye, titleTooth en #rrggbb ; clés existantes conservées', () => {
    for (const key of ['titleSkin', 'titleSkinDark', 'titleEye', 'titleTooth']) {
      assert.match(PALETTE[key], /^#[0-9a-f]{6}$/i, key);
    }
    for (const key of ['titleBackground', 'titleWall', 'titleGlow']) {
      assert.match(PALETTE[key], /^#[0-9a-f]{6}$/i, key);
    }
  });

  test('taille : clientWidth 480 à dpr 1 donne 480 x 300', () => {
    withDpr(1);
    const { canvas } = fakeCanvas({ clientWidth: 480 });
    drawTitleArt(canvas);
    assert.equal(canvas.width, 480);
    assert.equal(canvas.height, 300);
  });

  test('taille : clientWidth 320 à dpr 1 donne 320 x 200', () => {
    withDpr(1);
    const { canvas } = fakeCanvas({ clientWidth: 320 });
    drawTitleArt(canvas);
    assert.equal(canvas.width, 320);
    assert.equal(canvas.height, 200);
  });

  test('taille : clientWidth 320 à dpr 2 donne 640 x 400', () => {
    withDpr(2);
    const { canvas } = fakeCanvas({ clientWidth: 320 });
    drawTitleArt(canvas);
    assert.equal(canvas.width, 640);
    assert.equal(canvas.height, 400);
  });

  test('taille : repli sur parentElement.clientWidth si clientWidth nul', () => {
    withDpr(1);
    const { canvas } = fakeCanvas({ clientWidth: 0, parentWidth: 320 });
    drawTitleArt(canvas);
    assert.equal(canvas.width, 320);
    assert.equal(canvas.height, 200);
  });

  test('taille : le renderer ne modifie pas canvas.style', () => {
    withDpr(1);
    const { canvas } = fakeCanvas({ clientWidth: 480 });
    drawTitleArt(canvas);
    assert.deepEqual(canvas.style, {});
  });

  test('dessin : transform uniforme k, aucun drawImage, dégradé ni trait', () => {
    withDpr(1);
    const { canvas, calls } = fakeCanvas({ clientWidth: 480 });
    drawTitleArt(canvas);
    const k = canvas.width / GRID_W;
    const transform = calls.find((c) => c.name === 'setTransform');
    assert.ok(transform, 'setTransform absent');
    assert.deepEqual(transform.args, [k, 0, 0, k, 0, 0]);
    const names = new Set(calls.map((c) => c.name));
    for (const forbidden of ['drawImage', 'createRadialGradient', 'createLinearGradient', 'stroke', 'arc']) {
      assert.equal(names.has(forbidden), false, `${forbidden} interdit`);
    }
    assert.ok(names.has('fillRect'));
  });

  test('dessin : rectangles entiers dans la grille, et les 16000 pixels sont couverts', () => {
    withDpr(1);
    const { canvas, calls } = fakeCanvas({ clientWidth: 480 });
    drawTitleArt(canvas);
    const color = paintGrid(calls);
    const covered = color.filter((c) => c !== null).length;
    assert.equal(covered, GRID_W * GRID_H);
  });

  test('dessin : deux appels successifs produisent le même dessin', () => {
    withDpr(1);
    const first = fakeCanvas({ clientWidth: 480 });
    const second = fakeCanvas({ clientWidth: 480 });
    drawTitleArt(first.canvas);
    drawTitleArt(second.canvas);
    assert.deepEqual(paintGrid(first.calls), paintGrid(second.calls));
  });

  test('palette surchargée : couleur de fond reprise', () => {
    withDpr(1);
    const { canvas, calls } = fakeCanvas({ clientWidth: 480 });
    drawTitleArt(canvas, { palette: { titleBackground: '#010203' } });
    assert.ok(calls.some((c) => c.name === 'fillRect' && c.fillStyle.toLowerCase() === '#010203'));
  });

  test('contexte null, getContext qui lève, canvas ou options invalides : ne lève jamais', () => {
    const { canvas: noContext } = fakeCanvas({ context: null });
    assert.doesNotThrow(() => drawTitleArt(noContext));
    const throwing = { ...fakeCanvas().canvas, getContext() { throw new Error('boom'); } };
    assert.doesNotThrow(() => drawTitleArt(throwing));
    assert.doesNotThrow(() => drawTitleArt(null));
    assert.doesNotThrow(() => drawTitleArt(undefined));
    assert.doesNotThrow(() => drawTitleArt({}));
    assert.doesNotThrow(() => drawTitleArt(fakeCanvas().canvas, null));
    assert.doesNotThrow(() => drawTitleArt(fakeCanvas().canvas, { palette: null }));
    assert.doesNotThrow(() => drawTitleArt(fakeCanvas().canvas, { palette: 42 }));
  });
});

// Plan docs/design/dessins-ecrans-titre.md (T5) : scènes escape / shooter, et les deux scènes des
// cartes de l'écran de version. Plan docs/design/titre-illustrations.md (T1) : nouveaux dessins des
// écrans titre, vérifiés par zones larges (les coordonnées exactes peuvent être ajustées à l'œil).
describe('title-renderer.js : scènes (plan T5, dessins-ecrans-titre)', () => {
  const hex = (key) => PALETTE[key].toLowerCase();
  const gridOf = (options) => {
    withDpr(1);
    const { canvas, calls } = fakeCanvas({ clientWidth: 480 });
    drawTitleArt(canvas, options);
    return { color: paintGrid(calls), calls, canvas };
  };
  const has = (color, key, test = () => true) => {
    for (let y = 0; y < GRID_H; y++) {
      for (let x = 0; x < GRID_W; x++) if (color[y * GRID_W + x] === hex(key) && test(x, y)) return true;
    }
    return false;
  };
  /** Pixels [x, y] de la grille peints avec la couleur `key`. */
  const pixelsOf = (color, key) => color.flatMap((c, i) => (c === hex(key) ? [[i % GRID_W, Math.floor(i / GRID_W)]] : []));
  const mean = (values) => values.reduce((sum, v) => sum + v, 0) / values.length;
  const centerOf = (points) => ({ x: mean(points.map((p) => p[0])), y: mean(points.map((p) => p[1])) });
  /** Amas de pixels voisins (diagonales comprises). */
  const clustersOf = (points) => {
    const left = new Set(points.map(([x, y]) => y * GRID_W + x));
    const clusters = [];
    while (left.size > 0) {
      const [first] = left;
      left.delete(first);
      const cluster = [];
      const stack = [[first % GRID_W, Math.floor(first / GRID_W)]];
      while (stack.length > 0) {
        const [x, y] = stack.pop();
        cluster.push([x, y]);
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            const inGrid = nx >= 0 && nx < GRID_W;
            if (inGrid && left.delete((y + dy) * GRID_W + nx)) stack.push([nx, y + dy]);
          }
        }
      }
      clusters.push(cluster);
    }
    return clusters;
  };
  /** Tous les pixels de `key` respectent `test` ; le message donne le premier fautif. */
  const assertAll = (color, key, test, message) => {
    const wrong = pixelsOf(color, key).find(([x, y]) => !test(x, y));
    assert.equal(wrong, undefined, `${key} : ${message} (trouvé en ${wrong})`);
  };
  const SHOT_EXPLOSION = ['shotCore', 'shotGlow', 'explosionCore', 'explosionMid', 'explosionEdge'];

  test('1. TITLE_SCENE gelé avec les quatre valeurs', () => {
    assert.ok(Object.isFrozen(TITLE_SCENE));
    assert.deepEqual({ ...TITLE_SCENE }, {
      ESCAPE: 'escape', SHOOTER: 'shooter', VERSION_ESCAPE: 'version-escape', VERSION_SHOOTER: 'version-shooter',
    });
  });

  // Empreintes calculées sur le code d'avant la refonte (commit 3eb2ca3), jamais sur le code modifié.
  test('2. cartes de l’écran de version inchangées au pixel près', () => {
    const digest = (scene) => createHash('sha256').update(gridOf({ scene }).color.join('|')).digest('hex');
    assert.equal(digest('version-escape'), '62de47c96256e606c82544bb0b85e94193600ff588910346955ac9000103043e');
    assert.equal(digest('version-shooter'), '74c43ec2999c09b50b6d3a9d69524f376e4e499804104c2ec90fb12fa1be444e');
  });

  test('3. non-régression Fuite : scène absente, inconnue ou invalide = escape', () => {
    const ref = gridOf(undefined).color;
    for (const options of [{ scene: 'escape' }, { scene: 'inconnue' }, { scene: 42 }, { scene: '__proto__' }, { scene: null }]) {
      assert.deepEqual(gridOf(options).color, ref, JSON.stringify(options));
    }
  });

  for (const scene of Object.values(TITLE_SCENE)) {
    test(`4. scène ${scene} : couverture, rectangles entiers, transform, pas de drawImage/arc/stroke/dégradé, déterminisme`, () => {
      const a = gridOf({ scene });
      assert.equal(a.color.filter((c) => c !== null).length, GRID_W * GRID_H);
      const k = a.canvas.width / GRID_W;
      assert.deepEqual(a.calls.find((c) => c.name === 'setTransform').args, [k, 0, 0, k, 0, 0]);
      const names = new Set(a.calls.map((c) => c.name));
      for (const forbidden of ['drawImage', 'createRadialGradient', 'createLinearGradient', 'stroke', 'arc']) {
        assert.equal(names.has(forbidden), false, forbidden);
      }
      assert.deepEqual(gridOf({ scene }).color, a.color);
    });
  }

  test('5. scène escape : deux yeux entiers, à gauche de l’arête de l’angle', () => {
    const { color } = gridOf({ scene: 'escape' });
    assert.equal(clustersOf(pixelsOf(color, 'titleEye')).length, 2, 'deux yeux');
    assertAll(color, 'titleEye', (x) => x > 80 && x < 120, 'œil hors du visage');
  });

  test('5 bis. scène escape : seule la main dépasse de l’arête, griffes au bout', () => {
    const { color } = gridOf({ scene: 'escape' });
    assertAll(color, 'titleSkin', (x) => x >= 66, 'peau trop loin de l’angle');
    for (const key of ['titleSkin', 'titleSkinDark', 'titleTooth']) {
      assertAll(color, key, (x, y) => x <= 122 || (y >= 54 && y <= 84), 'monstre devant le mur hors de la main');
      assertAll(color, key, (x, y) => y <= 88, 'pied visible');
    }
    const past = (key) => pixelsOf(color, key).filter(([x]) => x > 122);
    assert.ok(past('titleSkin').length > 0, 'doigts devant le mur');
    assert.ok(past('titleTooth').length > 0, 'griffes devant le mur');
    assert.ok(centerOf(past('titleTooth')).x > centerOf(past('titleSkin')).x, 'griffes au bout des doigts');
  });

  test('5 bis b. scène escape : deux cornes entières au-dessus du regard', () => {
    const { color } = gridOf({ scene: 'escape' });
    const eyes = centerOf(pixelsOf(color, 'titleEye'));
    const horns = clustersOf(pixelsOf(color, 'titleTooth').filter(([, y]) => y < 30)).filter((c) => c.length > 20);
    assert.equal(horns.length, 2, 'deux cornes');
    const sides = horns.map((c) => Math.sign(centerOf(c).x - eyes.x)).sort();
    assert.deepEqual(sides, [-1, 1], 'une corne de chaque côté');
  });

  test('5 ter. scène escape : lueur de la sortie sur le mur gauche et au sol, sans la porte', () => {
    const { color } = gridOf({ scene: 'escape' });
    assert.ok(has(color, 'exitGlow', (x, y) => x < 42 && y > 30 && y < 65), 'embrasure éclairée à gauche');
    assert.ok(has(color, 'exitGlow', (x, y) => x < 82 && y > 66), 'nappe au sol');
    assert.equal(has(color, 'exitCore'), false, 'cœur blanc de la porte');
  });

  test('5 quater. scène shooter : monstre entier, deux yeux', () => {
    const { color } = gridOf({ scene: 'shooter' });
    assert.equal(clustersOf(pixelsOf(color, 'titleEye')).length, 2, 'deux yeux');
    assertAll(color, 'titleEye', (x, y) => x > 92 && x < 122 && y < 45, 'œil hors du visage');
    assert.ok(has(color, 'titleSkin', (x, y) => y < 30), 'haut du corps');
    assert.ok(has(color, 'titleSkin', (x, y) => y > 70), 'jambes');
    assert.ok(has(color, 'titleTooth', (x, y) => y > 74), 'griffes des pieds');
  });

  test('5 quinquies. scène shooter : explosion sur le monstre, à gauche de ses yeux', () => {
    const { color } = gridOf({ scene: 'shooter' });
    for (const key of ['explosionCore', 'explosionMid', 'explosionEdge']) assert.ok(has(color, key), key);
    const impact = centerOf(pixelsOf(color, 'explosionCore'));
    const eyes = centerOf(pixelsOf(color, 'titleEye'));
    assert.ok(impact.x < eyes.x, 'à gauche des yeux');
    assert.ok(impact.y > eyes.y && impact.y < 70, 'à hauteur du torse');
    const near = pixelsOf(color, 'titleSkin').filter(([x, y]) => Math.hypot(x - impact.x, y - impact.y) < 20);
    assert.ok(near.length > 0, 'explosion au contact du monstre');
  });

  test('5 sexies. scène shooter : boule en bas à gauche, distincte de l’explosion ; aucune teinte de porte', () => {
    const { color } = gridOf({ scene: 'shooter' });
    assert.equal(clustersOf(pixelsOf(color, 'shotCore')).length, 1, 'une seule boule');
    assertAll(color, 'shotCore', (x, y) => x < 60 && y > 60, 'boule hors du bas gauche');
    assertAll(color, 'explosionCore', (x) => x > 60, 'explosion sur la boule');
    const ball = centerOf(pixelsOf(color, 'shotCore'));
    assert.ok(has(color, 'shotGlow', (x, y) => x < ball.x - 9 && y > ball.y), 'traînée vers le bas à gauche');
    for (const key of ['exitGlow', 'exitCore']) assert.equal(has(color, key), false, key);
  });

  test('6. scène escape : aucune teinte de tir ni d’explosion', () => {
    const { color } = gridOf({ scene: 'escape' });
    for (const key of SHOT_EXPLOSION) assert.equal(has(color, key), false, key);
  });

  // Lignes visibles quand la carte est rognée en bandeau (mobile).
  const inBand = (x, y) => y >= 14 && y <= 86;

  test('7. carte Fuite : porte, fuyard sombre, monstre à gauche ; aucune teinte de tir', () => {
    const { color } = gridOf({ scene: 'version-escape' });
    assert.ok(has(color, 'exitCore', (x, y) => inBand(x, y) && x > 90 && x < 118), 'porte lumineuse');
    assert.equal(pixel(color, 103, 56), hex('titleBackground'), 'fuyard à contre-jour');
    assert.equal(pixel(color, 31, 39), hex('titleEye'));
    for (const key of ['titleSkin', 'titleTooth', 'titleEye']) {
      assert.ok(has(color, key, (x, y) => inBand(x, y) && x < 66), key);
      assert.equal(has(color, key, (x) => x > 70), false, `${key} loin du monstre`);
    }
    for (const key of SHOT_EXPLOSION) assert.equal(has(color, key), false, key);
  });

  test('7 bis. carte Chasse : deux yeux, explosion sur le torse, boule à droite ; aucune teinte de porte', () => {
    const { color } = gridOf({ scene: 'version-shooter' });
    assert.equal(pixel(color, 69, 33), hex('titleEye'));
    assert.equal(pixel(color, 90, 33), hex('titleEye'));
    assert.equal(pixel(color, 80, 67), hex('explosionCore'));
    assert.equal(pixel(color, 121, 74), hex('shotCore'));
    for (const side of [(x) => x < 50, (x) => x > 110]) {
      assert.ok(has(color, 'titleTooth', (x, y) => inBand(x, y) && side(x)), 'griffes');
    }
    for (const key of ['exitGlow', 'exitCore']) assert.equal(has(color, key), false, key);
  });

  test('8. les quatre scènes donnent quatre grilles différentes', () => {
    const grids = Object.values(TITLE_SCENE).map((scene) => gridOf({ scene }).color.join('|'));
    assert.equal(new Set(grids).size, 4);
  });

  test('8 bis. le dessin mis en cache ne retient pas une palette surchargée', () => {
    const before = gridOf({ scene: 'version-escape' }).color;
    assert.ok(gridOf({ scene: 'version-escape', palette: { titleEye: '#010203' } }).color.includes('#010203'));
    assert.deepEqual(gridOf({ scene: 'version-escape' }).color, before);
  });

  test('9. palette surchargée appliquée en shooter ; ne lève jamais avec les autres scènes', () => {
    const { calls } = gridOf({ scene: 'shooter', palette: { shotCore: '#010203' } });
    assert.ok(calls.some((c) => c.name === 'fillRect' && c.fillStyle.toLowerCase() === '#010203'));
    for (const scene of ['shooter', 'version-escape', 'version-shooter']) {
      const { canvas: noContext } = fakeCanvas({ context: null });
      assert.doesNotThrow(() => drawTitleArt(noContext, { scene }));
      const throwing = { ...fakeCanvas().canvas, getContext() { throw new Error('boom'); } };
      assert.doesNotThrow(() => drawTitleArt(throwing, { scene }));
      assert.doesNotThrow(() => drawTitleArt(null, { scene }));
      assert.doesNotThrow(() => drawTitleArt({}, { scene }));
      assert.doesNotThrow(() => drawTitleArt(fakeCanvas().canvas, { scene, palette: null }));
    }
  });
});
