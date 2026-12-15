import { generateMaze, MAZE_LIMITS } from './maze/maze.js';
import { MAX_SEED } from './maze/random.js';
import { toTileGrid } from './maze/grid.js';
import {
  ACTION,
  actionForCode,
  computeIntent,
  createRunMode,
  syncCapsLock,
  toggleRunMode,
} from './game/input.js';
import {
  createTouchState,
  pressTouch,
  releaseTouch,
  touchActionFor,
  touchActions,
} from './game/touch-input.js';
import { accumulateTurn, mouseTurnDelta } from './game/mouse-look.js';
import { createGameLoop } from './game/loop.js';
import { columnWidthFor, createRenderQuality, stepRenderQuality } from './game/render-quality.js';
import { findExit } from './game/exit.js';
import { GAME_STATUS } from './game/game-state.js';
import { createRound, isRoundOver, roundDanger, stepRound } from './game/round.js';
import {
  PAUSE_REASON,
  canPause,
  createPauseState,
  isPaused,
  pauseGame,
  resumeGame,
} from './game/pause.js';
import { MONSTER_EVENT, monsterSprite } from './game/monster.js';
import { DEFAULT_DIFFICULTY, DIFFICULTY, DIFFICULTY_IDS, isDifficulty } from './game/difficulty.js';
import { buildShareUrl, parseNonNegativeInteger, parseShareParams, SHARE_STATUS } from './game/share-link.js';
import { exploredRatio, formatDistance, formatDuration } from './game/round-stats.js';
import { SCREEN, navigate } from './game/screens.js';
import { SCORE, computeScore, insertScore, scoreCountUp } from './game/score.js';
import { createScoreStore } from './storage/score-store.js';
import {
  REPLAY,
  createReplayPlayback,
  createReplayRecording,
  cycleSpeed,
  finishReplay,
  recordReplaySample,
  replaySampleAt,
  replayTrail,
  stepReplayPlayback,
  tileToCellPoint,
  togglePlayback,
} from './game/replay.js';
import { drawMaze } from './render/canvas-renderer.js';
import { drawTitleArt } from './render/title-renderer.js';
import { drawFpsView } from './render/fps-renderer.js';
import {
  AUTOMAP_MODE,
  createExploredMask,
  revealVisibleTiles,
} from './render/automap.js';
import { drawAutomap } from './render/automap-renderer.js';
import { VICTORY_ANIMATION, createVictoryParticles, victoryFrame } from './render/victory-animation.js';
import { drawVictoryOverlay } from './render/victory-renderer.js';
import {
  MONSTER_FRAME_COUNT,
  MONSTER_FRAME_KINDS,
  generateMonsterSprite,
  monsterFrame,
  monsterFrameSprite,
} from './render/monster-sprite.js';
import { applyTranslations, detectLocale, getLocale, LOCALE_CODES, localeName, setLocale, t } from './i18n/i18n.js';
import { createFlagSvg } from './i18n/flags.js';
import { APP_VERSION } from './version.js';
import { selectBongGain } from './audio/bong.js';
import { selectAlertGain, selectCryGain } from './audio/monster-cries.js';
import { createMonsterAudio } from './audio/monster-audio.js';
import { stereoPan } from './audio/spatial.js';
import {
  CAPTION_KIND_KEY,
  CAPTION_SIDE_KEY,
  createCaptionState,
  stepCaptions,
} from './audio/sound-captions.js';

const DEFAULT_SIZE = 16;
/** Ordre des tableaux des meilleurs scores : du niveau le plus dur au plus facile. */
const SCORE_TABLE_ORDER = Object.freeze([DIFFICULTY.NIGHTMARE, DIFFICULTY.NORMAL, DIFFICULTY.EASY]);

const form = document.getElementById('maze-form');
const widthInput = document.getElementById('maze-width');
const heightInput = document.getElementById('maze-height');
const seedInput = document.getElementById('maze-seed');
const difficultySelect = document.getElementById('maze-difficulty');
const infoElement = document.getElementById('maze-info');
const errorElement = document.getElementById('maze-error');
const canvas = document.getElementById('maze-canvas');
const fpsEnterButton = document.getElementById('fps-enter-button');
const fpsExitButton = document.getElementById('fps-exit-button');
const soundToggleButton = document.getElementById('sound-toggle-button');
const langFlags = document.getElementById('lang-flags');
/** Boutons-drapeaux, remplis par buildFlagButtons. */
const flagButtons = [];
const toggleRunButton = document.getElementById('toggle-run-button');
const fpsHelp = document.getElementById('fps-help');
const fpsHelpTouch = document.getElementById('fps-help-touch');
const touchPads = [
  document.getElementById('touch-pad-move'),
  document.getElementById('touch-pad-actions'),
];
const fpsGoal = document.getElementById('fps-goal');
const endScreen = document.getElementById('end-screen');
const endTitle = document.getElementById('end-title');
const endMessage = document.getElementById('end-message');
const replayButton = document.getElementById('replay-button');
const endNewMazeButton = document.getElementById('end-new-maze-button');
const endReplayButton = document.getElementById('end-replay-button');
const replayControls = document.getElementById('replay-controls');
const replayTitle = document.getElementById('replay-title');
const replayPlayButton = document.getElementById('replay-play-button');
const replaySpeedButton = document.getElementById('replay-speed-button');
const replayRestartButton = document.getElementById('replay-restart-button');
const replayCloseButton = document.getElementById('replay-close-button');
const replayTime = document.getElementById('replay-time');
const replayProgress = document.getElementById('replay-progress');
const endStatTime = document.getElementById('end-stat-time');
const endStatExplored = document.getElementById('end-stat-explored');
const endStatDistance = document.getElementById('end-stat-distance');
const endScore = document.getElementById('end-score');
const endScoreTotal = document.getElementById('end-score-total');
const endScoreSize = document.getElementById('end-score-size');
const endScoreDifficulty = document.getElementById('end-score-difficulty');
const endScoreTime = document.getElementById('end-score-time');
const endScoreRank = document.getElementById('end-score-rank');
const endTop = document.getElementById('end-top');
const endTopTitle = document.getElementById('end-top-title');
const endTopBody = document.getElementById('end-top-body');
const pauseScreen = document.getElementById('pause-screen');
const pauseMessage = document.getElementById('pause-message');
const resumeButton = document.getElementById('resume-button');
const roundStatus = document.getElementById('round-status');
const soundCaptions = document.getElementById('sound-captions');
const victoryHint = document.getElementById('victory-hint');
const sharePanel = document.getElementById('share-panel');
const shareLinkInput = document.getElementById('share-link');
const shareCopyButton = document.getElementById('share-copy-button');
const shareStatus = document.getElementById('share-status');
const titleScreen = document.getElementById('title-screen');
const titleCanvas = document.getElementById('title-canvas');
const titleNewGameButton = document.getElementById('title-new-game-button');
const titleScoresButton = document.getElementById('title-scores-button');
const scoresBackButton = document.getElementById('scores-back-button');
const scoreBodies = new Map(SCORE_TABLE_ORDER.map((id) => [id, document.getElementById(`scores-body-${id}`)]));
const gameScreen = document.getElementById('game-screen');
const scoresScreen = document.getElementById('scores-screen');
const rulesScreen = document.getElementById('rules-screen');
const rulesTitle = document.getElementById('rules-title');
const rulesBackButton = document.getElementById('rules-back-button');
const titleRulesButton = document.getElementById('title-rules-button');
const setupBackButton = document.getElementById('setup-back-button');

const VIEW_TOP = 'top';
const VIEW_FPS = 'fps';

/** Labyrinthe actuellement affiché (conservé en cas d'erreur de saisie). */
let currentMaze = null;
/** Grille de tuiles du labyrinthe courant (vue FPS). */
let currentGrid = null;
/** Sortie du labyrinthe courant (Exit gelé) ; null avant la première génération. */
let currentExit = null;
/**
 * Manche courante (Round gelé de ./game/round.js : joueur, monstre, statut, horloge, bilan,
 * réglages de difficulté) ; null après une génération et avant la première entrée en FPS.
 */
let round = null;
/** Images de la mâchoire : Map kind -> canvas hors écran (vide si la création a échoué). */
let monsterImages = new Map();
/** @type {'top' | 'fps'} */
let viewMode = VIEW_TOP;
/**
 * Écran affiché (valeur de SCREEN) ; viewMode === VIEW_FPS si et seulement si PLAY ou REPLAY
 * (le replay part de l'écran de fin et y revient, sans quitter la vue FPS).
 */
let currentScreen = SCREEN.TITLE;
/** Masque des tuiles explorées du labyrinthe courant (mutable) ; null avant génération. */
let explored = null;
/** Mode d'affichage de la carte en FPS. */
let mapMode = AUTOMAP_MODE.MINI;
/** État de pause de la manche (PauseState gelé) ; remis à zéro par startRound() et exitFps(). */
let pauseState = createPauseState();
/** Qualité de rendu adaptative (RenderQuality gelé) : largeur de colonne selon le temps d'image ; remise à zéro par startRound() et enterFps(). */
let renderQuality = createRenderQuality();
/** Actions (valeurs de ACTION) actuellement enfoncées. */
const pressedActions = new Set();
/** Image d'annonce en attente (requestAnimationFrame) ; 0 si aucune. */
let pendingAnnounceFrame = 0;
/** Doigts posés sur les boutons tactiles (TouchState gelé, remplacé à chaque changement). */
let touchState = createTouchState();
/** Rotation à la souris (rad) cumulée depuis la dernière image ; vidée par clearHeldActions(). */
let pendingMouseTurn = 0;
/**
 * Mode de course (RunMode gelé de ./game/input.js) : « toujours courir » suit Verr Maj et le
 * bouton tactile. Conservé entre manches et vues (non stocké).
 */
let runMode = createRunMode();
/** Légendes des sons visibles (CaptionState gelé) ; vidées par clearCaptions(). */
let captionState = createCaptionState();
/** Clé de la dernière liste de légendes dessinée (évite de reconstruire le DOM à chaque image). */
let renderedCaptionKey = '';
let resizeFrame = 0;
/** Particules de l'animation de victoire (gelées, identiques à chaque victoire) ; créées à la première victoire. */
let victoryParticles = null;
/**
 * Animation de victoire en cours ({ time (s), particles, reducedMotion }) ; null hors
 * animation. Jamais non null pendant que gameLoop tourne.
 */
let victoryState = null;
/**
 * Enregistrement du replay de la manche courante (structure mutable de ./game/replay.js,
 * comme le masque d'exploration) ; null hors manche ou si sa création a échoué.
 */
let replayRecording = null;
/** Replay de la dernière manche terminée, gagnée ou perdue (instantané gelé) ; null sans enregistrement, après une nouvelle manche ou génération. */
let lastReplay = null;
/** Lecture du replay ({ time, speedIndex, playing } gelé). */
let replayPlayback = createReplayPlayback();
/** Tampon de la trace convertie en unités de cellule (alloué à l'entrée du replay, réutilisé à chaque image). */
let replayTrailBuffer = null;
/** Seul accès à la persistance des meilleurs scores (ne lève jamais). */
const scoreStore = createScoreStore({
  document,
  // No location (non-browser host): a neutral one.
  location: globalThis.location ?? { pathname: '/', protocol: 'file:' },
});
/** Meilleurs scores (ScoreTable gelé) : lus au démarrage, gardés en mémoire même si l'écriture échoue. */
let scoreTable = scoreStore.load();
/** Niveau de la manche courante, figé par startRound(). */
let roundDifficulty = DEFAULT_DIFFICULTY;
/**
 * Score de la dernière manche gagnée ({ result, rank, difficulty, width, height, counted }) ;
 * null après une défaite. `counted` : le décompte a déjà été montré (retour du replay).
 */
let lastScore = null;
/** Temps écoulé du décompte du score (s). */
let countUpTime = 0;

/**
 * Fabrique du contexte audio (seul accès à window.AudioContext du projet).
 * @returns {AudioContext | null} null si le navigateur n'a pas Web Audio
 */
function createAudioContext() {
  const AudioContextClass = window.AudioContext ?? window.webkitAudioContext;
  return AudioContextClass ? new AudioContextClass() : null;
}

/** Lecteur des bongs du monstre ; contexte audio créé au premier « Jouer ». */
const monsterAudio = createMonsterAudio({ createContext: createAudioContext });

const gameLoop = createGameLoop({
  update(dt) {
    if (isRoundOver(round)) {
      return;
    }
    renderQuality = stepRenderQuality(renderQuality, dt);
    // Game logic of the frame lives in stepRound: mouse turn (before the move, so this
    // frame's move follows it), stepPlayer, checkVictory, then the monster only if the
    // round goes on (reaching the exit at the moment of contact is a victory).
    // Only DOM and audio effects stay here.
    const intent = computeIntent([...pressedActions, ...touchActions(touchState)], { alwaysRun: runMode.alwaysRun });
    const step = stepRound(round, intent, dt, pendingMouseTurn);
    pendingMouseTurn = 0;
    round = step.round;
    recordReplay(false);
    const { player } = round;
    // The exploration mask only feeds the automap: revealed from the new position.
    revealVisibleTiles(explored, currentGrid, player);
    if (step.monsterStepped) {
      // One HUNT per switch from wander to chase: one announcement per hunt.
      if (step.events.some((event) => event.type === MONSTER_EVENT.HUNT)) {
        announce(t('round.huntAnnouncement'));
      }
      const bongGainValue = selectBongGain(step.events);
      const alertGainValue = selectAlertGain(step.events);
      const cryGainValue = selectCryGain(step.events);
      if (bongGainValue > 0 || alertGainValue > 0 || cryGainValue > 0) {
        // Pan from the end-of-step positions (player and monster already moved this frame).
        const pan = stereoPan(player, round.monster);
        if (bongGainValue > 0) monsterAudio.play(bongGainValue, pan);
        if (alertGainValue > 0) monsterAudio.playAlert(alertGainValue, pan);
        if (cryGainValue > 0) monsterAudio.playCry(cryGainValue, pan);
      }
      // Captions follow the monster events, not the audio player: shown even when muted.
      captionState = stepCaptions(captionState, step.events, player, dt);
      renderSoundCaptions();
    }
    if (step.ended) {
      endRound();
    }
  },
  render() {
    // Round over: endRound already drew the last image (defeat) or the victory overlay
    // (reduced motion, golden image); render() runs after update() even once stopped.
    if (!isRoundOver(round)) {
      drawFpsFrame();
    }
  },
  requestFrame: (callback) => requestAnimationFrame(callback),
  cancelFrame: (id) => cancelAnimationFrame(id),
});

/** Boucle de lecture du replay (écran REPLAY seulement ; arrêtée quand la lecture s'arrête). */
const replayLoop = createGameLoop({
  update(dt) {
    if (lastReplay !== null) {
      replayPlayback = stepReplayPlayback(replayPlayback, dt, lastReplay.duration);
    }
  },
  render() {
    if (currentScreen !== SCREEN.REPLAY || lastReplay === null) {
      replayLoop.stop();
      return;
    }
    drawReplayFrame();
    updateReplayControls();
    // End of playback: the last image stays.
    if (!replayPlayback.playing) {
      replayLoop.stop();
    }
  },
  requestFrame: (callback) => requestAnimationFrame(callback),
  cancelFrame: (id) => cancelAnimationFrame(id),
});

/** Boucle du décompte du score sur l'écran de fin (arrêtée au total ou quand l'écran est masqué). */
const scoreLoop = createGameLoop({
  update(dt) {
    countUpTime += dt;
  },
  render() {
    if (lastScore === null) {
      scoreLoop.stop();
      return;
    }
    renderScoreTotal(scoreCountUp(lastScore.result.total, countUpTime, SCORE.countUpDuration));
    if (countUpTime >= SCORE.countUpDuration) {
      scoreLoop.stop();
    }
  },
  requestFrame: (callback) => requestAnimationFrame(callback),
  cancelFrame: (id) => cancelAnimationFrame(id),
});

/** Boucle de l'animation de victoire (round fini : gameLoop est toujours arrêtée en même temps). */
const victoryLoop = createGameLoop({
  update(dt) {
    if (victoryState !== null) {
      victoryState = { ...victoryState, time: victoryState.time + dt };
    }
  },
  render() {
    if (victoryState === null) {
      return;
    }
    const frame = drawVictoryFrame(victoryState.time, victoryState.reducedMotion);
    if (frame.done) {
      finishVictory();
    }
  },
  requestFrame: (callback) => requestAnimationFrame(callback),
  cancelFrame: (id) => cancelAnimationFrame(id),
});

function isValidSize(value) {
  return value !== null && value >= MAZE_LIMITS.minSize && value <= MAZE_LIMITS.maxSize;
}

function randomSeed() {
  const buffer = new Uint32Array(1);
  crypto.getRandomValues(buffer);
  return buffer[0];
}

/**
 * Niveau choisi dans le formulaire : la valeur du <select> si c'est un niveau connu, sinon
 * DEFAULT_DIFFICULTY. Ne lève jamais.
 * @returns {string} valeur de DIFFICULTY
 */
function readDifficulty() {
  const value = difficultySelect.value;
  return isDifficulty(value) ? value : DEFAULT_DIFFICULTY;
}

function showError(key, params) {
  errorElement.textContent = t(key, params);
}

function clearError() {
  errorElement.textContent = '';
}

/**
 * Difficulté écrite dans le lien : null pour le niveau par défaut (lien plus court, même
 * partie puisqu'un `d` absent donne le niveau par défaut).
 * @returns {string | null}
 */
function shareDifficulty() {
  const difficulty = readDifficulty();
  return difficulty === DEFAULT_DIFFICULTY ? null : difficulty;
}

/**
 * Met à jour le lien de la partie courante (labyrinthe généré + difficulté choisie) et vide
 * le statut de copie. Si le lien ne peut être construit, le panneau est masqué, sans erreur.
 */
function updateShareLink() {
  shareStatus.textContent = '';
  if (currentMaze === null) {
    return;
  }
  try {
    shareLinkInput.value = buildShareUrl(location.href, {
      width: currentMaze.width,
      height: currentMaze.height,
      seed: currentMaze.seed,
      difficulty: shareDifficulty(),
    });
    sharePanel.hidden = viewMode !== VIEW_TOP;
  } catch {
    shareLinkInput.value = '';
    sharePanel.hidden = true;
  }
}

/** Repli de copie : lien sélectionné, l'utilisateur le copie lui-même. */
function selectShareLinkForManualCopy() {
  try {
    shareLinkInput.focus();
    shareLinkInput.select();
  } catch {
    // Selection unavailable: the manual-copy message is shown anyway.
  }
  shareStatus.textContent = t('share.copyManual');
}

/** Clic sur « Copier le lien » : écriture seule dans le presse-papiers, repli par sélection. */
function copyShareLink() {
  const link = shareLinkInput.value;
  if (link === '') {
    return;
  }
  let pending;
  try {
    const clipboard = window.isSecureContext === true ? navigator.clipboard : undefined;
    if (typeof clipboard?.writeText !== 'function') {
      selectShareLinkForManualCopy();
      return;
    }
    pending = clipboard.writeText(link);
  } catch {
    selectShareLinkForManualCopy();
    return;
  }
  Promise.resolve(pending).then(
    () => {
      shareStatus.textContent = t('share.copied');
    },
    () => {
      selectShareLinkForManualCopy();
    },
  );
}

/** Remet la taille et la graine du formulaire aux valeurs par défaut. */
function resetFormDefaults() {
  widthInput.value = String(DEFAULT_SIZE);
  heightInput.value = String(DEFAULT_SIZE);
  seedInput.value = '';
}

/**
 * Génération initiale : labyrinthe du lien partagé (?seed=&w=&h=&d=) s'il est valide,
 * labyrinthe aléatoire sinon. Lien invalide : message fixe, jamais la valeur reçue.
 * @returns {boolean} true si l'URL contient un lien de partage (valide ou invalide)
 */
function generateInitialMaze() {
  let shared;
  try {
    // No location (non-browser host): same as a page opened without a query.
    const search = typeof location === 'undefined' ? '' : location.search;
    shared = parseShareParams(search, { difficulties: DIFFICULTY_IDS });
  } catch {
    shared = { status: SHARE_STATUS.INVALID };
  }
  if (shared.status === SHARE_STATUS.ABSENT) {
    generateFromForm({ forceRandomSeed: true });
    return false;
  }
  if (shared.status === SHARE_STATUS.VALID) {
    widthInput.value = String(shared.width ?? DEFAULT_SIZE);
    heightInput.value = String(shared.height ?? DEFAULT_SIZE);
    seedInput.value = shared.seed === null ? '' : String(shared.seed);
    if (shared.difficulty !== null && isDifficulty(shared.difficulty)) {
      difficultySelect.value = shared.difficulty;
    }
    if (generateFromForm({ forceRandomSeed: false })) {
      return true;
    }
  }
  resetFormDefaults();
  difficultySelect.value = DEFAULT_DIFFICULTY;
  generateFromForm({ forceRandomSeed: true });
  showError('errors.sharedLink');
  return true;
}

/**
 * Images de la mâchoire du monstre (une par MONSTER_FRAME_KINDS), hors écran. Une image qui
 * ne peut être créée est omise : le monstre est alors invisible sur cette image, sans erreur.
 * @returns {Map<string, HTMLCanvasElement>}
 */
function buildMonsterImages() {
  const images = new Map();
  for (let frame = 0; frame < MONSTER_FRAME_COUNT; frame += 1) {
    try {
      const sprite = generateMonsterSprite(frame);
      const element = document.createElement('canvas');
      element.width = sprite.width;
      element.height = sprite.height;
      const context = element.getContext('2d');
      const imageData = context.createImageData(sprite.width, sprite.height);
      imageData.data.set(sprite.data);
      context.putImageData(imageData, 0, 0);
      images.set(MONSTER_FRAME_KINDS[frame], element);
    } catch {
      // No canvas support: this frame is simply not drawn.
    }
  }
  return images;
}

/** @returns {boolean} vrai si une manche existe et qu'elle est finie (victoire ou défaite) */
function isCurrentRoundOver() {
  return round !== null && isRoundOver(round);
}

/** Dessine une image FPS (vue 3D puis automap) de la manche courante. */
function drawFpsFrame() {
  const { player, monster } = round;
  const frame = monsterFrame(round.time, monster.mode, monster.graceRemaining);
  drawFpsView(canvas, currentGrid, player, {
    exit: currentExit,
    sprites: [monsterFrameSprite(monsterSprite(monster), frame)],
    spriteImages: monsterImages,
    // Danger: none during the monster's grace delay and once the round is over.
    danger: roundDanger(round),
    fogDistance: round.settings.fogDistance,
    columnWidth: columnWidthFor(renderQuality),
  });
  drawAutomap(canvas, currentGrid, explored, player, mapMode, { exit: currentExit });
}

/**
 * Dessine une image FPS puis, par-dessus, l'animation de victoire à l'instant donné.
 * @param {number} time s depuis la victoire (borné par victoryFrame)
 * @param {boolean} reducedMotion prefers-reduced-motion: une seule image statique
 * @returns {{ done: boolean }} état de l'image (victoryFrame)
 */
function drawVictoryFrame(time, reducedMotion) {
  victoryParticles ??= createVictoryParticles();
  drawFpsFrame();
  const frame = victoryFrame(victoryParticles, time, { reducedMotion });
  drawVictoryOverlay(canvas, frame);
  return frame;
}

/** @returns {boolean} vrai si l'utilisateur demande moins d'animations (matchMedia absent -> faux) */
function prefersReducedMotion() {
  if (typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches === true;
  } catch {
    return false;
  }
}

function render() {
  if (currentScreen === SCREEN.REPLAY) {
    // Replay (resize, pause): the current image of the playback is drawn again.
    if (lastReplay !== null) {
      drawReplayFrame();
    }
  } else if (viewMode === VIEW_TOP && currentMaze) {
    drawMaze(canvas, currentMaze, { exit: currentExit });
  } else if (viewMode === VIEW_FPS && round !== null && !gameLoop.isRunning() && !victoryLoop.isRunning()) {
    // Round over or paused: keep the last frame (and the map) visible under the overlay.
    // Victory: the golden last image of the animation stays under the end screen.
    if (isRoundOver(round) && round.state.status === GAME_STATUS.WON) {
      drawVictoryFrame(VICTORY_ANIMATION.duration, prefersReducedMotion());
    } else {
      drawFpsFrame();
    }
  }
}

/** Dessine l'illustration de l'écran titre (pixel art fixe, sans état). */
function renderTitleArt() {
  drawTitleArt(titleCanvas);
}

/**
 * Affiche un écran sans contrôle de transition : sections visibles, dessin, focus.
 * PLAY et REPLAY gèrent leur focus eux-mêmes (enterFps, T4).
 * @param {string} screen valeur de SCREEN
 * @param {{ focus: boolean }} options focus : déplacer le focus vers le bouton de l'écran
 */
function applyScreen(screen, { focus }) {
  currentScreen = screen;
  // Rules are a dialog over the title screen: the title stays visible behind it, but inert.
  titleScreen.hidden = screen !== SCREEN.TITLE && screen !== SCREEN.RULES;
  titleScreen.inert = screen === SCREEN.RULES;
  scoresScreen.hidden = screen !== SCREEN.SCORES;
  rulesScreen.hidden = screen !== SCREEN.RULES;
  gameScreen.hidden = screen !== SCREEN.SETUP && screen !== SCREEN.PLAY && screen !== SCREEN.REPLAY;
  if (screen === SCREEN.TITLE) {
    renderTitleArt();
    if (focus) titleNewGameButton.focus();
  } else if (screen === SCREEN.SCORES) {
    renderScoreTables();
    if (focus) scoresBackButton.focus();
  } else if (screen === SCREEN.RULES) {
    // titleScreen.inert est déjà retiré hors RULES, avant ce focus.
    if (focus) rulesTitle.focus();
  } else if (screen === SCREEN.SETUP) {
    // The game screen was hidden: its canvas is sized again now that it is visible.
    render();
    if (focus) fpsEnterButton.focus();
  }
}

/**
 * Passe à l'écran demandé si la transition est autorisée (SCREEN_TRANSITIONS), sinon rien.
 * @param {string} next valeur de SCREEN
 */
function showScreen(next) {
  const screen = navigate(currentScreen, next);
  if (screen === currentScreen) {
    return;
  }
  const leftScreen = currentScreen;
  applyScreen(screen, { focus: true });
  // Leaving the setup screen clears its messages (e.g. invalid shared link).
  if (leftScreen === SCREEN.SETUP) {
    clearError();
  }
}

/**
 * Retour de l'écran des règles vers le titre ; le focus revient sur le bouton « Règles du jeu ».
 */
function leaveRules() {
  if (currentScreen !== SCREEN.RULES) {
    return;
  }
  showScreen(SCREEN.TITLE);
  titleRulesButton.focus();
}

function hideEndScreen() {
  scoreLoop.stop();
  endScreen.hidden = true;
}

/** Nombre au format français (séparateur de milliers, virgule décimale). */
function formatNumber(value) {
  return value.toLocaleString('fr-FR');
}

function renderScoreTotal(value) {
  endScoreTotal.textContent = t('end.score', { value: formatNumber(value) });
}

/**
 * Calcule le score de la manche gagnée, l'insère dans le tableau et enregistre celui-ci.
 * Une seule fois par victoire (endRound), même si l'écran de fin n'est jamais affiché.
 * @returns {object | null} valeur de lastScore ; null si le score n'a pas pu être calculé
 */
function recordScore() {
  const { width, height } = currentMaze;
  const difficulty = roundDifficulty;
  try {
    const result = computeScore({
      width,
      height,
      difficulty,
      elapsed: round.stats.elapsed,
      exitDistance: currentExit.distance,
    });
    const { table, rank } = insertScore(scoreTable, difficulty, { score: result.total, width, height });
    scoreTable = table;
    scoreStore.save(table);
    return { result, rank, difficulty, width, height, counted: false };
  } catch {
    // Unexpected values: the end screen is shown without a score.
    return null;
  }
}

/**
 * Tableau du top 5 de la difficulté jouée sur l'écran de victoire. La ligne de la partie
 * actuelle est `rank - 1` (jamais une comparaison de valeurs) ; aucune ligne si rank est null.
 */
function renderEndTop() {
  endTop.hidden = lastScore === null;
  if (lastScore === null) {
    return;
  }
  endTopTitle.textContent = t('end.topTitle', { difficulty: t(`difficulty.${lastScore.difficulty}`) });
  const currentIndex = lastScore.rank === null ? -1 : lastScore.rank - 1;
  const rows = scoreTable[lastScore.difficulty].map(({ score, width, height }, index) => {
    const rankCell = createCell('td', String(index + 1));
    const row = document.createElement('tr');
    if (index === currentIndex) {
      row.classList.add('is-current');
      const marker = createCell('span', t('end.topCurrent'));
      marker.className = 'sr-only';
      rankCell.append(' ', marker);
    }
    row.replaceChildren(
      rankCell,
      createCell('td', formatNumber(score)),
      createCell('td', t('scores.sizeValue', { width, height })),
    );
    return row;
  });
  endTopBody.replaceChildren(...rows);
}

/**
 * Bloc de score de l'écran de fin : détail, rang, puis total. Première fois après la victoire :
 * décompte de 0 au total et annonce de la valeur finale ; ensuite (ou reduced motion) : total.
 */
function showEndScore() {
  scoreLoop.stop();
  endScore.hidden = lastScore === null;
  renderEndTop();
  if (lastScore === null) {
    return;
  }
  const { result, rank, width, height } = lastScore;
  const difficulty = t(`difficulty.${lastScore.difficulty}`);
  endScoreSize.textContent = t('end.scoreDetailSize', { width, height, value: formatNumber(result.base) });
  endScoreDifficulty.textContent = t('end.scoreDetailDifficulty', {
    difficulty,
    value: formatNumber(result.difficultyFactor),
  });
  endScoreTime.textContent = t('end.scoreDetailTime', { value: formatNumber(result.timeFactor) });
  endScoreRank.hidden = rank === null;
  endScoreRank.textContent = rank === null
    ? ''
    : t(rank === 1 ? 'end.scoreRankFirst' : 'end.scoreRank', { rank, difficulty });
  if (lastScore.counted) {
    renderScoreTotal(result.total);
    return;
  }
  lastScore.counted = true;
  announce(t('end.scoreAnnouncement', { value: formatNumber(result.total) }));
  if (prefersReducedMotion()) {
    renderScoreTotal(result.total);
    return;
  }
  countUpTime = 0;
  renderScoreTotal(0);
  scoreLoop.start();
}

function createCell(tag, text) {
  const cell = document.createElement(tag);
  cell.textContent = text;
  return cell;
}

/** Remplit les trois tableaux des meilleurs scores (textContent uniquement). */
function renderScoreTables() {
  for (const [difficulty, body] of scoreBodies) {
    const rows = scoreTable[difficulty].map(({ score, width, height }, index) => {
      const row = document.createElement('tr');
      row.replaceChildren(
        createCell('td', String(index + 1)),
        createCell('td', formatNumber(score)),
        createCell('td', t('scores.sizeValue', { width, height })),
      );
      return row;
    });
    if (rows.length === 0) {
      const cell = createCell('td', t('scores.empty'));
      cell.colSpan = 3;
      const row = document.createElement('tr');
      row.replaceChildren(cell);
      rows.push(row);
    }
    body.replaceChildren(...rows);
  }
}

/**
 * Vide la zone d'annonce (lecteur d'écran) et annule une écriture en attente.
 * Sans effet visuel : la zone est `sr-only`.
 */
function clearRoundStatus() {
  if (pendingAnnounceFrame) {
    cancelAnimationFrame(pendingAnnounceFrame);
    pendingAnnounceFrame = 0;
  }
  roundStatus.textContent = '';
}

/**
 * Annonce un texte à l'écran de lecture : la zone est vidée puis réécrite à l'image suivante,
 * pour que la même phrase soit relue à chaque annonce.
 * @param {string} text
 */
function announce(text) {
  clearRoundStatus();
  pendingAnnounceFrame = requestAnimationFrame(() => {
    pendingAnnounceFrame = 0;
    roundStatus.textContent = text;
  });
}

/**
 * Vide les légendes des sons (état remis à zéro) et masque leur zone.
 */
function clearCaptions() {
  captionState = createCaptionState();
  renderSoundCaptions();
}

/**
 * Dessine les légendes courantes : une ligne par légende, texte par textContent (libellés
 * de fr.js). Zone masquée hors FPS ou sans légende. Ne reconstruit rien si rien ne change.
 */
function renderSoundCaptions() {
  const lines = viewMode === VIEW_FPS ? captionState.lines : [];
  const key = lines.map((line) => `${line.kind}:${line.side}`).join('|');
  if (key !== renderedCaptionKey) {
    renderedCaptionKey = key;
    soundCaptions.replaceChildren(...lines.map((line) => {
      const element = document.createElement('p');
      element.className = `caption caption-${line.side}`;
      element.textContent = `${t(CAPTION_KIND_KEY[line.kind])} ${t(CAPTION_SIDE_KEY[line.side])}`;
      return element;
    }));
  }
  soundCaptions.hidden = lines.length === 0;
}

/** Sort de pause sans reprendre la boucle : état remis à zéro, écran de pause masqué. */
function clearPause() {
  pauseState = createPauseState();
  pauseScreen.hidden = true;
}

/**
 * Valide la saisie puis génère et affiche un labyrinthe.
 * @param {{ forceRandomSeed: boolean }} options
 * @returns {boolean} true si un nouveau labyrinthe a été généré
 */
function generateFromForm({ forceRandomSeed }) {
  const width = parseNonNegativeInteger(widthInput.value);
  const height = parseNonNegativeInteger(heightInput.value);
  if (!isValidSize(width) || !isValidSize(height)) {
    showError('errors.size', { min: MAZE_LIMITS.minSize, max: MAZE_LIMITS.maxSize });
    return false;
  }

  let seed;
  if (forceRandomSeed || seedInput.value.trim() === '') {
    seed = randomSeed();
  } else {
    seed = parseNonNegativeInteger(seedInput.value);
    if (seed === null || seed > MAX_SEED) {
      showError('errors.seed', { max: MAX_SEED });
      return false;
    }
  }

  let maze;
  let grid;
  let exit;
  try {
    maze = generateMaze({ width, height, seed });
    grid = toTileGrid(maze);
    exit = findExit(grid);
  } catch {
    showError('errors.generic');
    return false;
  }

  seedInput.value = String(seed);
  currentMaze = maze;
  currentGrid = grid;
  currentExit = exit;
  round = null;
  clearReplay();
  explored = createExploredMask(currentGrid);
  hideEndScreen();
  clearRoundStatus();
  clearError();
  infoElement.textContent = t('info.current', {
    seed: maze.seed,
    width: maze.width,
    height: maze.height,
  });
  updateShareLink();
  render();
  return true;
}

/**
 * Changement de niveau en vue de dessus : la manche en cours est abandonnée (comme après
 * « Générer »), le labyrinthe, la graine et la sortie restent. Le prochain « Jouer »
 * démarre une manche neuve au nouveau niveau. Un changement forgé en FPS est ignoré.
 */
function onDifficultyChange() {
  if (viewMode !== VIEW_TOP || round === null || currentGrid === null) {
    return;
  }
  round = null;
  clearReplay();
  explored = createExploredMask(currentGrid);
}

function onResize() {
  if (resizeFrame) {
    return;
  }
  resizeFrame = requestAnimationFrame(() => {
    resizeFrame = 0;
    if (currentScreen === SCREEN.TITLE || currentScreen === SCREEN.RULES) {
      renderTitleArt();
    } else {
      render();
    }
  });
}

/**
 * Démarre une manche neuve sur le labyrinthe courant (même sortie) : joueur au départ,
 * monstre à son départ (déterministe par graine), exploration remise à zéro, partie en
 * cours, écran de fin masqué.
 * @returns {boolean} false si le joueur ou le monstre n'a pas pu être créé (erreur affichée)
 */
function startRound() {
  let nextRound;
  try {
    nextRound = createRound({
      grid: currentGrid,
      seed: currentMaze.seed,
      exit: currentExit,
      difficulty: readDifficulty(),
    });
  } catch {
    showError('errors.round');
    return false;
  }
  stopVictory();
  round = nextRound;
  roundDifficulty = readDifficulty();
  clearReplay();
  try {
    replayRecording = createReplayRecording();
  } catch {
    // No buffer (memory): the round is played without a replay.
    replayRecording = null;
  }
  recordReplay(true);
  explored = createExploredMask(currentGrid);
  renderQuality = createRenderQuality();
  clearHeldActions();
  hideEndScreen();
  clearPause();
  clearRoundStatus();
  clearCaptions();
  return true;
}

/**
 * Termine la manche (victoire ou défaite) : boucle arrêtée, dernière image dessinée,
 * écran de fin affiché avec le focus sur « Rejouer ».
 */
function endRound() {
  gameLoop.stop();
  const won = round.state.status === GAME_STATUS.WON;
  // Final position (inside the exit on a victory, at the monster on a defeat); won or lost,
  // the round can be replayed.
  recordReplay(true);
  lastReplay = replayRecording !== null ? finishReplay(replayRecording) : null;
  lastScore = won ? recordScore() : null;
  // Victory: the fanfare, defeat: the slurp; each plays over the end screen and cuts every
  // other sound. Refused (muted, no audio): sounds suspended.
  const finalePlayed = won ? monsterAudio.playVictory() : monsterAudio.playSlurp();
  if (!finalePlayed) {
    monsterAudio.suspend();
  }
  clearHeldActions();
  mapMode = AUTOMAP_MODE.MINI;
  canvas.setAttribute('aria-label', t('canvas.labelFps'));
  clearRoundStatus();
  clearCaptions();
  // State already over: the pointerlockchange that follows does nothing.
  releasePointerLock();
  if (won) {
    startVictory();
    return;
  }
  drawFpsFrame();
  showEndScreen();
}

/**
 * Lance l'animation de victoire (end screen masqué tant qu'elle dure). Reduced motion :
 * une seule image statique, puis l'écran de fin sans attendre.
 */
function startVictory() {
  victoryParticles ??= createVictoryParticles();
  victoryState = { time: 0, particles: victoryParticles, reducedMotion: prefersReducedMotion() };
  showVictoryCaption();
  if (victoryState.reducedMotion) {
    finishVictory();
    return;
  }
  victoryHint.hidden = false;
  victoryLoop.start();
}

/** Légende de la fanfare dans la zone des légendes (affichée même son coupé). */
function showVictoryCaption() {
  const element = document.createElement('p');
  element.className = 'caption caption-front';
  element.textContent = t('captions.victory');
  soundCaptions.replaceChildren(element);
  // Any later clearCaptions() redraws (empty key differs).
  renderedCaptionKey = 'victory';
  soundCaptions.hidden = false;
}

/** Arrête l'animation de victoire sans afficher l'écran de fin (sans effet hors animation). */
function stopVictory() {
  victoryLoop.stop();
  victoryState = null;
  victoryHint.hidden = true;
}

/**
 * Fin de l'animation de victoire (durée écoulée ou saut) : dernière image (glow 1) laissée,
 * puis écran de fin. Sans effet hors animation.
 */
function finishVictory() {
  if (victoryState === null) {
    return;
  }
  const { reducedMotion } = victoryState;
  stopVictory();
  drawVictoryFrame(VICTORY_ANIMATION.duration, reducedMotion);
  clearCaptions();
  showEndScreen();
}

/** @returns {boolean} vrai pendant l'animation de victoire */
function isVictoryPlaying() {
  return victoryState !== null;
}

/**
 * Affiche l'écran de fin de la manche terminée (titres, bilan) avec le focus sur
 * « Rejouer ». Point d'accroche unique de l'écran de fin (score, revoir la partie).
 */
function showEndScreen() {
  const won = round.state.status === GAME_STATUS.WON;
  endTitle.textContent = t(won ? 'end.wonTitle' : 'end.lostTitle');
  endMessage.textContent = t(won ? 'end.wonMessage' : 'end.lostMessage');
  endStatTime.textContent = t('end.statTime', { value: formatDuration(round.stats.elapsed) });
  endStatExplored.textContent = t('end.statExplored', {
    value: exploredRatio(explored, currentGrid),
  });
  endStatDistance.textContent = t('end.statDistance', {
    value: formatDistance(round.stats.distance),
  });
  endReplayButton.hidden = lastReplay === null;
  endScreen.hidden = false;
  showEndScore();
  replayButton.focus();
}

/**
 * Ajoute un échantillon de la manche courante à l'enregistrement du replay (sans effet sans
 * enregistrement ni manche).
 * @param {boolean} force échantillon ajouté quel que soit l'intervalle (départ, fin)
 */
function recordReplay(force) {
  if (replayRecording === null || round === null) {
    return;
  }
  recordReplaySample(replayRecording, round.stats.elapsed, round.player, round.monster, { force });
}

/** Oublie le replay (enregistrement et instantané) : nouvelle manche, génération, niveau. */
function clearReplay() {
  replayRecording = null;
  lastReplay = null;
  replayTrailBuffer = null;
}

/**
 * Dessine l'image courante du replay en vue de dessus : labyrinthe entier, sortie, trace du
 * joueur, joueur et monstre (positions converties des tuiles en unités de cellule).
 */
function drawReplayFrame() {
  const { time } = replayPlayback;
  const sample = replaySampleAt(lastReplay, time);
  const trail = replayTrail(lastReplay, time);
  if (replayTrailBuffer === null || replayTrailBuffer.length < trail.length) {
    replayTrailBuffer = new Float32Array(trail.length);
  }
  for (let i = 0; i + 1 < trail.length; i += 2) {
    const point = tileToCellPoint({ x: trail[i], y: trail[i + 1] });
    replayTrailBuffer[i] = point.x;
    replayTrailBuffer[i + 1] = point.y;
  }
  const playerPoint = tileToCellPoint(sample.player);
  drawMaze(canvas, currentMaze, {
    exit: currentExit,
    replay: {
      player: { x: playerPoint.x, y: playerPoint.y, angle: sample.player.angle },
      monster: tileToCellPoint(sample.monster),
      trail: replayTrailBuffer.subarray(0, trail.length),
    },
  });
}

/** Met à jour la barre de contrôle du replay (lecture, vitesse, temps, progression). */
function updateReplayControls() {
  const { playing, speedIndex, time } = replayPlayback;
  const duration = lastReplay === null ? 0 : lastReplay.duration;
  replayPlayButton.textContent = t(playing ? 'replay.pause' : 'replay.play');
  replayPlayButton.setAttribute('aria-pressed', String(playing));
  replaySpeedButton.textContent = t('replay.speed', { value: REPLAY.speeds[speedIndex] });
  replayTime.textContent = t('replay.time', {
    current: formatDuration(Math.min(time, duration)),
    total: formatDuration(duration),
  });
  replayProgress.max = duration > 0 ? duration : 1;
  replayProgress.value = Math.min(time, duration);
}

/** Relance ou arrête la boucle de lecture selon l'état de lecture, puis redessine. */
function syncReplayLoop() {
  if (replayPlayback.playing) {
    replayLoop.start();
  } else {
    replayLoop.stop();
  }
  drawReplayFrame();
  updateReplayControls();
}

/**
 * « Revoir la partie » (écran de fin d'une manche terminée, gagnée ou perdue) : écran REPLAY,
 * titre selon le résultat, lecture automatique à ×1 depuis le début.
 */
function openReplay() {
  if (lastReplay === null || !isCurrentRoundOver()) {
    return;
  }
  showScreen(SCREEN.REPLAY);
  if (currentScreen !== SCREEN.REPLAY) {
    return;
  }
  replayTitle.textContent = t(round.state.status === GAME_STATUS.WON ? 'replay.title' : 'replay.titleLost');
  hideEndScreen();
  fpsExitButton.hidden = true;
  fpsHelp.hidden = true;
  fpsHelpTouch.hidden = true;
  fpsGoal.hidden = true;
  setTouchPadsHidden(true);
  clearCaptions();
  soundCaptions.hidden = true;
  replayControls.hidden = false;
  canvas.setAttribute('aria-label', t('replay.canvasLabel'));
  replayPlayback = Object.freeze({ ...createReplayPlayback(), time: 0, speedIndex: 0, playing: true });
  syncReplayLoop();
  replayPlayButton.focus();
}

/**
 * « Retour au bilan » ou Échap : fin du replay, retour à l'écran de fin par-dessus la
 * dernière image FPS, focus sur « Revoir la partie ».
 */
function closeReplay() {
  if (currentScreen !== SCREEN.REPLAY) {
    return;
  }
  replayLoop.stop();
  replayControls.hidden = true;
  showScreen(SCREEN.PLAY);
  fpsExitButton.hidden = false;
  fpsHelp.hidden = false;
  fpsHelpTouch.hidden = false;
  fpsGoal.hidden = false;
  setTouchPadsHidden(false);
  canvas.setAttribute('aria-label', t('canvas.labelFps'));
  // Last FPS image (end-of-round image) under the end screen.
  render();
  showEndScreen();
  endReplayButton.focus();
}

/** Lecture / Pause (à la fin : repart du début). */
function toggleReplayPlayback() {
  if (currentScreen !== SCREEN.REPLAY || lastReplay === null) {
    return;
  }
  replayPlayback = togglePlayback(replayPlayback);
  syncReplayLoop();
}

/** Vitesse suivante (×1 -> ×2 -> ×4 -> ×1), lecture inchangée. */
function cycleReplaySpeed() {
  if (currentScreen !== SCREEN.REPLAY) {
    return;
  }
  replayPlayback = cycleSpeed(replayPlayback);
  updateReplayControls();
}

/** « Recommencer » : retour au début, lecture relancée (vitesse conservée). */
function restartReplay() {
  if (currentScreen !== SCREEN.REPLAY || lastReplay === null) {
    return;
  }
  replayPlayback = Object.freeze({ ...replayPlayback, time: 0, playing: true });
  syncReplayLoop();
}

/** Perte de focus ou page cachée pendant le replay : lecture mise en pause (pas d'écran de pause). */
function pauseReplayPlayback() {
  if (currentScreen !== SCREEN.REPLAY || !replayPlayback.playing) {
    return;
  }
  replayPlayback = togglePlayback(replayPlayback);
  syncReplayLoop();
}

/**
 * Met la manche en pause (FPS, partie en cours, pas déjà en pause) : boucle arrêtée,
 * sons suspendus, dernière image dessinée (mode de carte conservé), écran de pause affiché.
 * @param {string} reason valeur de PAUSE_REASON
 */
function pauseRound(reason) {
  if (viewMode !== VIEW_FPS || round === null || !canPause(pauseState, round.state)) {
    return;
  }
  pauseState = pauseGame(pauseState, reason);
  // State already paused: the pointerlockchange that follows does nothing.
  releasePointerLock();
  gameLoop.stop();
  monsterAudio.suspend();
  clearHeldActions();
  clearCaptions();
  drawFpsFrame();
  const messageKey = reason === PAUSE_REASON.MANUAL ? 'pause.message' : 'pause.messageAuto';
  pauseMessage.textContent = t(messageKey);
  pauseScreen.hidden = false;
  resumeButton.focus();
}

/**
 * Reprend la manche en pause. La boucle repart par start() : le premier dt vaut 0, la durée
 * de la pause n'est jamais intégrée.
 */
function resumeRound() {
  if (viewMode !== VIEW_FPS || !isPaused(pauseState)) {
    return;
  }
  pauseState = resumeGame(pauseState);
  pauseScreen.hidden = true;
  clearHeldActions();
  monsterAudio.resume();
  gameLoop.start();
  fpsExitButton.focus();
}

/** « Rejouer » : manche neuve sur le même labyrinthe (même sortie). */
function replay() {
  if (viewMode !== VIEW_FPS || !startRound()) {
    return;
  }
  monsterAudio.resume();
  gameLoop.start();
  fpsExitButton.focus();
}

/** « Nouveau labyrinthe » de l'écran de fin : autre graine, on reste en FPS. */
function newMazeFromEndScreen() {
  if (viewMode !== VIEW_FPS) {
    return;
  }
  // On failure the error is shown and the end screen stays.
  if (!generateFromForm({ forceRandomSeed: true }) || !startRound()) {
    return;
  }
  monsterAudio.resume();
  gameLoop.start();
  fpsExitButton.focus();
}

/** Passe en vue à la première personne (labyrinthe courant, sans regénération). */
function enterFps() {
  if (viewMode === VIEW_FPS || !currentGrid) {
    return;
  }
  // A finished round is never resumed as is.
  if ((round === null || isRoundOver(round)) && !startRound()) {
    return;
  }
  // Playing clears the setup messages (e.g. invalid shared link).
  clearError();
  viewMode = VIEW_FPS;
  // Guard on viewMode only, not on the screen: PLAY is set directly so that the screen
  // always follows the view (viewMode === VIEW_FPS if and only if PLAY).
  applyScreen(SCREEN.PLAY, { focus: false });
  renderQuality = createRenderQuality();
  mapMode = AUTOMAP_MODE.MINI;
  form.hidden = true;
  sharePanel.hidden = true;
  fpsEnterButton.hidden = true;
  setupBackButton.hidden = true;
  fpsExitButton.hidden = false;
  soundToggleButton.hidden = false;
  fpsHelp.hidden = false;
  fpsHelpTouch.hidden = false;
  setTouchPadsHidden(false);
  document.body.classList.add('fps-active');
  fpsGoal.hidden = false;
  canvas.setAttribute('aria-label', t('canvas.labelFps'));
  clearHeldActions();
  // First call creates the audio context, inside the click gesture (autoplay policy).
  monsterAudio.resume();
  gameLoop.start();
  fpsEnterButton.blur();
  fpsExitButton.focus();
}

/** Revient à la vue de dessus ; la position du joueur est conservée. */
function exitFps() {
  if (viewMode !== VIEW_FPS) {
    return;
  }
  gameLoop.stop();
  stopVictory();
  replayLoop.stop();
  replayControls.hidden = true;
  monsterAudio.suspend();
  clearHeldActions();
  viewMode = VIEW_TOP;
  // View already top: the pointerlockchange that follows does nothing.
  releasePointerLock();
  mapMode = AUTOMAP_MODE.MINI;
  form.hidden = false;
  sharePanel.hidden = shareLinkInput.value === '';
  fpsEnterButton.hidden = false;
  setupBackButton.hidden = false;
  fpsExitButton.hidden = true;
  soundToggleButton.hidden = true;
  fpsHelp.hidden = true;
  fpsHelpTouch.hidden = true;
  setTouchPadsHidden(true);
  document.body.classList.remove('fps-active');
  fpsGoal.hidden = true;
  hideEndScreen();
  clearPause();
  clearRoundStatus();
  clearCaptions();
  canvas.setAttribute('aria-label', t('canvas.label'));
  // Redraws the top view and focuses « Jouer ».
  applyScreen(SCREEN.SETUP, { focus: true });
}

/**
 * Traduit un appui clavier en action FPS (ignoré hors FPS ou avec Ctrl/Meta/Alt).
 * @param {KeyboardEvent} event
 * @returns {string | null} action liée, ou null si l'événement doit être ignoré
 */
function boundKeyDownAction(event) {
  if (viewMode !== VIEW_FPS || event.ctrlKey || event.metaKey || event.altKey) {
    return null;
  }
  // Shift+Tab keeps its native browser behaviour (focus backward).
  if (event.shiftKey && event.code === 'Tab') {
    return null;
  }
  return actionForCode(event.code);
}

/** Bascule mini-carte / carte plein écran et met à jour le libellé ARIA du canvas. */
function toggleMap() {
  const full = mapMode === AUTOMAP_MODE.MINI;
  mapMode = full ? AUTOMAP_MODE.FULL : AUTOMAP_MODE.MINI;
  canvas.setAttribute('aria-label', t(full ? 'canvas.labelFpsMap' : 'canvas.labelFps'));
}

/**
 * Coupe ou rétablit le son du monstre (état conservé entre parties et vues).
 * Le libellé et aria-pressed suivent l'état : pressé = son coupé.
 */
function toggleSound() {
  monsterAudio.setMuted(!monsterAudio.isMuted());
  const muted = monsterAudio.isMuted();
  soundToggleButton.textContent = t(muted ? 'sound.unmute' : 'sound.mute');
  soundToggleButton.setAttribute('aria-pressed', String(muted));
}

/** aria-pressed du bouton tactile « Toujours courir » suit le mode : pressé = activé. */
function refreshRunModeButton() {
  toggleRunButton.setAttribute('aria-pressed', String(runMode.alwaysRun));
}

/**
 * Bascule « Toujours courir » (bouton tactile). Activée, on court sans Maj ; Maj fait
 * alors marcher.
 */
function toggleAlwaysRun() {
  runMode = toggleRunMode(runMode);
  refreshRunModeButton();
}

/**
 * Suit l'état de Verr Maj lu sur un événement clavier ou souris. Appelée avant tout filtre.
 * @param {Event} event
 */
function syncRunModeWithEvent(event) {
  const next = syncCapsLock(runMode, event.getModifierState?.('CapsLock'));
  if (next !== runMode) {
    runMode = next;
    refreshRunModeButton();
  }
}

/** @param {PointerEvent} event pointerdown de souris (jamais tactile ni stylet) */
function onMousePointerDown(event) {
  if (event.pointerType === 'mouse') {
    syncRunModeWithEvent(event);
  }
}

/** Relâche toutes les actions maintenues (clavier, tactile et rotation souris en attente). */
function clearHeldActions() {
  pressedActions.clear();
  touchState = createTouchState();
  pendingMouseTurn = 0;
  for (const button of document.querySelectorAll('.touch-button.is-pressed')) {
    button.classList.remove('is-pressed');
  }
}

function setTouchPadsHidden(hidden) {
  for (const pad of touchPads) {
    pad.hidden = hidden;
  }
}

/** Bouton tactile (avec data-action reconnu) sous la cible d'un événement, sinon null. */
function touchButtonOf(event) {
  const button = event.target instanceof Element ? event.target.closest('[data-action]') : null;
  return button !== null && touchActionFor(button.dataset.action) !== null ? button : null;
}

function onTouchPointerDown(event) {
  const button = touchButtonOf(event);
  if (button === null || viewMode !== VIEW_FPS) {
    return;
  }
  // Victory animation: any touch button skips it.
  if (isVictoryPlaying()) {
    event.preventDefault();
    finishVictory();
    return;
  }
  if (isCurrentRoundOver()) {
    return;
  }
  const action = touchActionFor(button.dataset.action);
  // Paused: only the pause button (resume) is handled.
  if (isPaused(pauseState) && action !== ACTION.PAUSE) {
    return;
  }
  event.preventDefault();
  try {
    button.setPointerCapture(event.pointerId);
  } catch {
    // Synthetic or already released pointer: capture is optional.
  }
  if (action === ACTION.PAUSE) {
    if (isPaused(pauseState)) {
      resumeRound();
    } else {
      pauseRound(PAUSE_REASON.MANUAL);
    }
    return;
  }
  if (action === ACTION.TOGGLE_MAP) {
    toggleMap();
    return;
  }
  if (action === ACTION.TOGGLE_RUN) {
    toggleAlwaysRun();
    return;
  }
  touchState = pressTouch(touchState, event.pointerId, action);
  button.classList.add('is-pressed');
}

function onTouchPointerEnd(event) {
  touchState = releaseTouch(touchState, event.pointerId);
  const button = touchButtonOf(event);
  if (button !== null) {
    button.classList.remove('is-pressed');
  }
}

/** @returns {boolean} vrai si le canvas détient le verrou du pointeur */
function isPointerLocked() {
  return document.pointerLockElement === canvas;
}

/** Peut-on tourner à la souris ? FPS, partie en cours et hors pause. */
function isMouseLookActive() {
  return viewMode === VIEW_FPS && !isCurrentRoundOver() && !isPaused(pauseState);
}

/** Libère le verrou du pointeur s'il est tenu par le canvas (sans effet sinon, ne lève jamais). */
function releasePointerLock() {
  if (typeof document.exitPointerLock !== 'function' || !isPointerLocked()) {
    return;
  }
  try {
    document.exitPointerLock();
  } catch {
    // Release refused: nothing else to do.
  }
}

/**
 * Clic sur le canvas : prend le verrou du pointeur (FPS, partie en cours, hors pause, souris).
 * Un refus du navigateur est silencieux : le clavier reste complet.
 * @param {MouseEvent} event
 */
function onCanvasClick(event) {
  // Victory animation: a click skips it (no pointer lock, the round is over).
  if (viewMode === VIEW_FPS && isVictoryPlaying()) {
    finishVictory();
    return;
  }
  if (
    !isMouseLookActive()
    || isPointerLocked()
    || event.pointerType === 'touch'
    || event.pointerType === 'pen'
    || typeof canvas.requestPointerLock !== 'function'
  ) {
    return;
  }
  try {
    const result = canvas.requestPointerLock();
    if (result !== null && typeof result === 'object' && typeof result.catch === 'function') {
      result.catch(() => {});
    }
  } catch {
    // Lock refused (sandboxed iframe, unsupported): keyboard play goes on.
  }
}

/** @param {MouseEvent} event */
function onMouseMove(event) {
  if (!isPointerLocked() || !isMouseLookActive()) {
    return;
  }
  pendingMouseTurn = accumulateTurn(pendingMouseTurn, mouseTurnDelta(event.movementX));
}

/** Perte du verrou pendant une manche en cours (Échap, typiquement) : mise en pause. */
function onPointerLockChange() {
  if (isPointerLocked() || !isMouseLookActive()) {
    return;
  }
  pauseRound(PAUSE_REASON.MANUAL);
}

/** Touches traitées pendant la pause : action -> gestionnaire (event). */
const PAUSED_KEY_HANDLERS = Object.freeze({
  [ACTION.PAUSE]: (event) => {
    if (!event.repeat) {
      resumeRound();
    }
  },
  [ACTION.EXIT]: () => exitFps(),
  [ACTION.TOGGLE_SOUND]: (event) => {
    if (!event.repeat) {
      toggleSound();
    }
  },
});

function onKeyDown(event) {
  // Verr Maj is read before any filter (screen, view, modifiers, pause, repeat).
  syncRunModeWithEvent(event);
  // Best scores and rules screens (outside the FPS view): Escape goes back to the title screen.
  if (currentScreen === SCREEN.SCORES || currentScreen === SCREEN.RULES) {
    if (actionForCode(event.code) === ACTION.EXIT && !event.repeat
      && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      if (currentScreen === SCREEN.RULES) {
        leaveRules();
      } else {
        showScreen(SCREEN.TITLE);
      }
    }
    return;
  }
  const action = boundKeyDownAction(event);
  if (action === null) {
    return;
  }
  // Replay: only Escape is handled (back to the end screen); other keys keep their default
  // behaviour (Tab, Enter and Space stay usable on the replay buttons).
  if (currentScreen === SCREEN.REPLAY) {
    if (action === ACTION.EXIT) {
      event.preventDefault();
      if (!event.repeat) {
        closeReplay();
      }
    }
    return;
  }
  // Victory animation: any bound key (Escape included) skips it, staying in FPS. A key
  // still held from the walk into the exit (auto-repeat) does not skip.
  if (isVictoryPlaying()) {
    // Tab keeps its native behaviour here (neither skip nor map toggle).
    if (action === ACTION.TOGGLE_MAP) {
      return;
    }
    event.preventDefault();
    if (!event.repeat) {
      finishVictory();
    }
    return;
  }
  // Round over: only Escape and the sound key are handled; other keys keep their default
  // behaviour (Tab, Enter and Space stay usable on the end screen buttons).
  if (isCurrentRoundOver() && action !== ACTION.EXIT && action !== ACTION.TOGGLE_SOUND) {
    return;
  }
  // Paused: only the keys of PAUSED_KEY_HANDLERS are handled; others keep their default
  // behaviour (Tab, Enter and Space stay usable on « Reprendre ») and are not held.
  if (isPaused(pauseState)) {
    const handler = PAUSED_KEY_HANDLERS[action];
    if (handler !== undefined) {
      event.preventDefault();
      handler(event);
    }
    return;
  }
  event.preventDefault();
  if (action === ACTION.EXIT) {
    // Locked (browser delivered Escape anyway): free the mouse and stay in FPS; the
    // pointerlockchange that follows pauses the round.
    if (isPointerLocked()) {
      releasePointerLock();
      return;
    }
    exitFps();
    return;
  }
  if (action === ACTION.PAUSE) {
    if (!event.repeat) {
      pauseRound(PAUSE_REASON.MANUAL);
    }
    return;
  }
  if (action === ACTION.TOGGLE_MAP) {
    if (!event.repeat) {
      toggleMap();
    }
    return;
  }
  if (action === ACTION.TOGGLE_SOUND) {
    if (!event.repeat) {
      toggleSound();
    }
    return;
  }
  pressedActions.add(action);
}

/**
 * Release always removes the action, whatever the modifiers (avoids stuck keys when
 * Ctrl/Meta/Alt is pressed while walking). No preventDefault on release.
 * @param {KeyboardEvent} event
 */
function onKeyUp(event) {
  // Verr Maj is read before any filter, as on keydown.
  syncRunModeWithEvent(event);
  if (viewMode !== VIEW_FPS) {
    return;
  }
  const action = actionForCode(event.code);
  if (action !== null) {
    pressedActions.delete(action);
  }
}

/**
 * Applique la langue courante : textes statiques, titre de page, attribut lang, pied de
 * page et bouton de langue. Aucun stockage : la langue n'est pas conservée.
 */
function applyLocale() {
  const locale = getLocale();
  applyTranslations(document);
  document.title = t('app.title');
  if (document.documentElement) {
    document.documentElement.lang = locale;
  }
  const footerText = document.getElementById('app-footer-text');
  if (footerText !== null) {
    footerText.textContent = t('footer.credits', { version: APP_VERSION });
  }
  for (const button of flagButtons) {
    const code = button.getAttribute('data-lang');
    const language = localeName(code);
    button.lang = code;
    button.setAttribute('aria-label', language);
    button.title = language;
    button.setAttribute('aria-pressed', String(code === locale));
  }
}

/** Crée un bouton-drapeau par langue dans #lang-flags. */
function buildFlagButtons() {
  // Sans DOM complet (faux DOM minimal des tests), pas de drapeaux : la langue reste détectée.
  if (langFlags === null || typeof document.createElementNS !== 'function') {
    return;
  }
  for (const code of LOCALE_CODES) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'flag-button';
    button.setAttribute('data-lang', code);
    const svg = createFlagSvg(document, code);
    if (svg !== null) {
      button.appendChild(svg);
    }
    button.addEventListener('click', () => selectLocale(code));
    langFlags.appendChild(button);
    flagButtons.push(button);
  }
}

/** Choisit la langue `code` ; sans effet si elle est déjà la langue courante. */
function selectLocale(code) {
  if (code === getLocale()) {
    return;
  }
  setLocale(code);
  applyLocale();
  // Dynamic texts already on screen (texts built later use the new language by themselves).
  soundToggleButton.textContent = t(monsterAudio.isMuted() ? 'sound.unmute' : 'sound.mute');
  clearError();
  shareStatus.textContent = '';
  if (currentMaze !== null) {
    infoElement.textContent = t('info.current', {
      seed: currentMaze.seed,
      width: currentMaze.width,
      height: currentMaze.height,
    });
  }
  canvas.setAttribute('aria-label', t('canvas.label'));
  if (!scoresScreen.hidden) {
    renderScoreTables();
  }
  updateReplayControls();
}

/** Langues préférées du navigateur ; `undefined` si indisponibles (ne lève jamais). */
function readBrowserLanguages() {
  try {
    return typeof navigator === 'undefined' ? undefined : navigator.languages;
  } catch {
    return undefined;
  }
}

function init() {
  setLocale(detectLocale(readBrowserLanguages()));
  buildFlagButtons();
  applyLocale();

  widthInput.min = heightInput.min = String(MAZE_LIMITS.minSize);
  widthInput.max = heightInput.max = String(MAZE_LIMITS.maxSize);
  seedInput.min = '0';
  seedInput.max = String(MAX_SEED);

  widthInput.value = String(DEFAULT_SIZE);
  heightInput.value = String(DEFAULT_SIZE);
  monsterImages = buildMonsterImages();
  // Replay bar texts (speed, time) filled once, so that the bar is never shown empty.
  updateReplayControls();

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    // Same seed as the displayed maze: draw a new one instead of reproducing it.
    generateFromForm({
      forceRandomSeed: currentMaze !== null && seedInput.value === String(currentMaze.seed),
    });
  });
  difficultySelect.addEventListener('change', () => {
    onDifficultyChange();
    if (viewMode === VIEW_TOP) {
      updateShareLink();
    }
  });
  shareCopyButton.addEventListener('click', copyShareLink);
  window.addEventListener('resize', onResize);

  titleNewGameButton.addEventListener('click', () => showScreen(SCREEN.SETUP));
  setupBackButton.addEventListener('click', () => showScreen(SCREEN.TITLE));
  titleScoresButton.addEventListener('click', () => showScreen(SCREEN.SCORES));
  scoresBackButton.addEventListener('click', () => showScreen(SCREEN.TITLE));
  titleRulesButton.addEventListener('click', () => showScreen(SCREEN.RULES));
  rulesBackButton.addEventListener('click', leaveRules);
  // Click on the veil (outside the dialog panel) closes the rules; a click inside does not.
  rulesScreen.addEventListener('click', (event) => {
    if (event.target === rulesScreen) {
      leaveRules();
    }
  });
  fpsEnterButton.addEventListener('click', enterFps);
  fpsExitButton.addEventListener('click', exitFps);
  soundToggleButton.addEventListener('click', toggleSound);
  replayButton.addEventListener('click', replay);
  endNewMazeButton.addEventListener('click', newMazeFromEndScreen);
  endReplayButton.addEventListener('click', openReplay);
  replayPlayButton.addEventListener('click', toggleReplayPlayback);
  replaySpeedButton.addEventListener('click', cycleReplaySpeed);
  replayRestartButton.addEventListener('click', restartReplay);
  replayCloseButton.addEventListener('click', closeReplay);
  resumeButton.addEventListener('click', resumeRound);
  canvas.addEventListener('click', onCanvasClick);
  for (const pad of touchPads) {
    pad.addEventListener('pointerdown', onTouchPointerDown);
    pad.addEventListener('pointerup', onTouchPointerEnd);
    pad.addEventListener('pointercancel', onTouchPointerEnd);
    pad.addEventListener('lostpointercapture', onTouchPointerEnd);
    pad.addEventListener('contextmenu', (event) => event.preventDefault());
  }
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('pointerdown', onMousePointerDown);
  window.addEventListener('blur', () => {
    clearHeldActions();
    // Victory animation: skipped (no pause, the round is over).
    finishVictory();
    pauseReplayPlayback();
    pauseRound(PAUSE_REASON.BLUR);
  });
  document.addEventListener('mousemove', onMouseMove);
  document.addEventListener('pointerlockchange', onPointerLockChange);
  // Lock refused: no effect (listener only so that no error is left unhandled).
  document.addEventListener('pointerlockerror', () => {});
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      clearHeldActions();
      monsterAudio.suspend();
      // Victory animation: skipped; the suspend above already cut the fanfare.
      finishVictory();
      pauseReplayPlayback();
      pauseRound(PAUSE_REASON.HIDDEN);
    } else if (viewMode === VIEW_FPS && !isCurrentRoundOver() && !isPaused(pauseState)) {
      // Context already unlocked by the initial gesture; never created here outside FPS.
      // Paused: nothing restarts, the resume is always explicit.
      monsterAudio.resume();
    }
  });

  // Shared link (valid or not): straight to the maze choice, so that its error is visible.
  const fromSharedLink = generateInitialMaze();
  applyScreen(fromSharedLink ? SCREEN.SETUP : SCREEN.TITLE, { focus: false });
}

init();
