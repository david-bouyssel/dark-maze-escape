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

  test('dessin : œil en (135,42) couleur titleEye ; aucun titleSkin pour x < 118', () => {
    withDpr(1);
    const { canvas, calls } = fakeCanvas({ clientWidth: 480 });
    drawTitleArt(canvas);
    const color = paintGrid(calls);
    assert.equal(pixel(color, 135, 42), PALETTE.titleEye.toLowerCase());
    const skin = PALETTE.titleSkin.toLowerCase();
    for (let y = 0; y < GRID_H; y++) {
      for (let x = 0; x < 118; x++) {
        assert.notEqual(pixel(color, x, y), skin, `titleSkin en (${x},${y})`);
      }
    }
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
// cartes de l'écran de version.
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
  const SHOT_EXPLOSION = ['shotCore', 'shotGlow', 'explosionCore', 'explosionMid', 'explosionEdge'];

  test('1. TITLE_SCENE gelé avec les quatre valeurs', () => {
    assert.ok(Object.isFrozen(TITLE_SCENE));
    assert.deepEqual({ ...TITLE_SCENE }, {
      ESCAPE: 'escape', SHOOTER: 'shooter', VERSION_ESCAPE: 'version-escape', VERSION_SHOOTER: 'version-shooter',
    });
  });

  test('2. dessins des deux écrans titre inchangés au pixel près', () => {
    const digest = (scene) => createHash('sha256').update(gridOf({ scene }).color.join('|')).digest('hex');
    assert.equal(digest('escape'), '99da03a582dfb155d0ee2eac5ffabaddd84c16adac38fc887b04713e86f919c5');
    assert.equal(digest('shooter'), '82edd8901b0830ca08695ef6cdcbd869daaa1478b59dde83a4ebdfa9659bed50');
  });

  test('3. non-régression Fuite : scène absente, inconnue ou invalide = escape', () => {
    const ref = gridOf(undefined).color;
    for (const options of [{ scene: 'escape' }, { scene: 'inconnue' }, { scene: 42 }, { scene: '__proto__' }, { scene: null }]) {
      assert.deepEqual(gridOf(options).color, ref, JSON.stringify(options));
    }
    assert.equal(pixel(ref, 135, 42), hex('titleEye'));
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

  test('5. scène shooter : ancrages, teintes de tir et d’explosion, monstre centré', () => {
    const { color } = gridOf({ scene: 'shooter' });
    assert.equal(pixel(color, 73, 40), hex('titleEye'));
    assert.equal(pixel(color, 87, 40), hex('titleEye'));
    assert.equal(pixel(color, 64, 34), hex('explosionCore'));
    assert.equal(pixel(color, 104, 70), hex('shotCore'));
    for (const key of ['explosionMid', 'explosionEdge', 'shotGlow']) assert.ok(has(color, key), key);
    assert.ok(has(color, 'titleSkin', (x) => x < 118), 'titleSkin à x < 118');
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
