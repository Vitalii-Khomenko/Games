// Blockfall: DOM wiring, timing and input. The rules live in core.js.
import {
  HIDDEN, LEVELS, PIECES, VISIBLE, WIDTH, addDropPoints, cellsOf, createGame, deserialize, dropDistance, ghostOf, holdPiece, lock, move,
  nextLevel, piecesLeft, rotate, serialize, stepDown, upcoming
} from './core.js';
import { randomSeed } from '../../../shared/kit.js';
import {
  bindSegmented, createNode, dialogOpen, initPage, openDialog, playTones, setSegmented, setStatus, storageGet, storageSet, vibrate
} from '../../../shared/game.js';

const SAVE_KEY = 'games.blockfall.save';
const SETTINGS_KEY = 'games.blockfall.settings';
const BEST_KEY = 'games.blockfall.best';
const SAVE_VERSION = 1;
const LOCK_MS = 500; // time a piece may rest on the stack before it locks
const LOCK_RESETS = 15; // moves or turns on the stack that restart that time, per piece
const SOFT_MS = 40; // time per row while soft-dropping
const FLASH_MS = 220; // full rows flash before they vanish
const DAS_MS = 170; // hold a move key this long before it repeats…
const ARR_MS = 50; // …every this many ms
const NEXT_COUNT = 3;
const $ = (id) => document.getElementById(id);

const storedSettings = storageGet(SETTINGS_KEY, {});
const settings = {
  level: 0,
  sound: true,
  shadow: true,
  gestures: true,
  ...(storedSettings && typeof storedSettings === 'object' ? storedSettings : {})
};

function readBest() {
  const raw = storageGet(BEST_KEY, {});
  const count = (value, max = Infinity) => (Number.isInteger(value) && value >= 0 && value <= max ? value : 0);
  return { score: count(raw?.score), reached: count(raw?.reached, LEVELS.length - 1), wins: count(raw?.wins) };
}
let best = readBest();
if (!Number.isInteger(settings.level) || settings.level < 0 || settings.level > best.reached) settings.level = 0;

const ui = { well: $('well'), overlay: $('overlay'), levels: $('levels') };
const state = {
  game: null,
  phase: 'ready', // ready | play | paused | flash | levelDone | over | won
  flash: null, // { board, rows } while full rows flash
  pending: null, // the lock result handled when the flash ends
  overlayAction: null
};
const timing = { last: 0, fall: 0, lock: 0, resets: 0, soft: false, flashUntil: 0 };

/* ---------- sounds (synthesized, see playTones) ---------- */

const SOUNDS = {
  move: [{ frequency: 520, ms: 22, type: 'triangle', gain: 0.025 }],
  rotate: [{ frequency: 700, slide: 900, ms: 40, type: 'triangle', gain: 0.03 }],
  lock: [{ frequency: 180, slide: 120, ms: 60, type: 'square', gain: 0.025 }],
  drop: [{ frequency: 260, slide: 90, ms: 90, type: 'square', gain: 0.035 }],
  hold: [{ frequency: 440, slide: 660, ms: 70, type: 'sine', gain: 0.05 }],
  line1: [{ frequency: 660, ms: 90, type: 'triangle', gain: 0.06 }, { frequency: 880, ms: 120, at: 70, type: 'triangle', gain: 0.06 }],
  line2: [{ frequency: 660, ms: 80, type: 'triangle', gain: 0.06 }, { frequency: 880, ms: 80, at: 70 }, { frequency: 1047, ms: 140, at: 140, type: 'triangle', gain: 0.06 }],
  line3: [{ frequency: 587, ms: 70 }, { frequency: 784, ms: 70, at: 60 }, { frequency: 988, ms: 70, at: 120 }, { frequency: 1175, ms: 160, at: 180 }],
  line4: [{ frequency: 523, ms: 80, type: 'square', gain: 0.04 }, { frequency: 659, ms: 80, at: 70, type: 'square', gain: 0.04 }, { frequency: 784, ms: 80, at: 140, type: 'square', gain: 0.04 }, { frequency: 1047, ms: 260, at: 210, type: 'square', gain: 0.04 }],
  start: [{ frequency: 523, ms: 70, type: 'triangle', gain: 0.05 }, { frequency: 784, ms: 110, at: 75, type: 'triangle', gain: 0.05 }],
  pause: [{ frequency: 600, slide: 400, ms: 90, type: 'sine', gain: 0.05 }],
  level: [{ frequency: 523, ms: 110 }, { frequency: 659, ms: 110, at: 100 }, { frequency: 784, ms: 110, at: 200 }, { frequency: 1047, ms: 300, at: 300 }],
  win: [{ frequency: 523, ms: 120 }, { frequency: 659, ms: 120, at: 110 }, { frequency: 784, ms: 120, at: 220 }, { frequency: 1047, ms: 160, at: 330 }, { frequency: 1319, ms: 420, at: 480 }],
  over: [{ frequency: 392, ms: 160 }, { frequency: 330, ms: 160, at: 150 }, { frequency: 262, ms: 160, at: 300 }, { frequency: 196, ms: 460, at: 450 }]
};

function sound(name) {
  if (settings.sound) playTones(SOUNDS[name]);
}

/* ---------- drawing ---------- */

const cells = [];
const shown = [];

function buildWell() {
  for (let i = 0; i < WIDTH * VISIBLE; i += 1) {
    const cell = createNode('div', 'cell');
    cells.push(cell);
    shown.push('cell');
    ui.well.append(cell);
  }
}

/** A small drawing of a piece type for the Hold and Next boxes. */
function miniPiece(type, dim = false) {
  const list = cellsOf({ type, rot: 0, x: 0, y: 0 });
  const xs = list.map(([x]) => x);
  const ys = list.map(([, y]) => y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const width = Math.max(...xs) - left + 1;
  const height = Math.max(...ys) - top + 1;
  const grid = createNode('div', 'mini-piece' + (dim ? ' dim' : ''));
  grid.style.gridTemplateColumns = 'repeat(' + width + ', var(--mini))';
  const filled = new Set(list.map(([x, y]) => (y - top) * width + (x - left)));
  for (let i = 0; i < width * height; i += 1) grid.append(createNode('span', filled.has(i) ? 'mini-cell b' + (type + 1) : 'mini-cell'));
  grid.setAttribute('aria-label', PIECES[type].name + ' piece');
  return grid;
}

function render() {
  const { game, flash } = state;
  const view = new Array(WIDTH * VISIBLE).fill('cell');
  const board = flash ? flash.board : game.board;
  for (let i = 0; i < WIDTH * VISIBLE; i += 1) {
    const value = board[i + HIDDEN * WIDTH];
    if (value) view[i] = 'cell b' + value;
  }
  if (flash) {
    for (const row of flash.rows) for (let x = 0; x < WIDTH; x += 1) view[(row - HIDDEN) * WIDTH + x] += ' flash';
  } else if (game.piece && (state.phase === 'play' || state.phase === 'paused' || state.phase === 'ready')) {
    const name = 'b' + (game.piece.type + 1);
    if (settings.shadow) {
      for (const [x, y] of cellsOf(ghostOf(game))) if (y >= HIDDEN && view[(y - HIDDEN) * WIDTH + x] === 'cell') view[(y - HIDDEN) * WIDTH + x] = 'cell shade ' + name;
    }
    for (const [x, y] of cellsOf(game.piece)) if (y >= HIDDEN) view[(y - HIDDEN) * WIDTH + x] = 'cell live ' + name;
  }
  for (let i = 0; i < view.length; i += 1) {
    if (shown[i] !== view[i]) {
      shown[i] = view[i];
      cells[i].className = view[i];
    }
  }
  renderSide();
}

let sideKey = '';
function renderSide() {
  const { game } = state;
  const left = state.phase === 'levelDone' || state.phase === 'won' ? 0 : piecesLeft(game);
  $('hudLevel').textContent = game.level + 1 + '/' + LEVELS.length;
  $('hudLeft').textContent = String(left);
  $('hudScore').textContent = game.score.toLocaleString('en-US');
  $('hudLines').textContent = String(game.lines);
  $('meterFill').style.width = ((LEVELS[game.level].pieces - left) / LEVELS[game.level].pieces) * 100 + '%';
  const next = upcoming(game, NEXT_COUNT);
  const key = game.hold + ':' + game.holdUsed + ':' + next.join('') + ':' + state.phase;
  if (key === sideKey) return;
  sideKey = key;
  $('holdBox').replaceChildren(...(game.hold >= 0 ? [miniPiece(game.hold, game.holdUsed)] : []));
  $('nextBox').replaceChildren(...next.map((type) => miniPiece(type)));
  $('pauseBtn').textContent = state.phase === 'paused' ? 'Resume' : 'Pause';
  $('pauseBtn').setAttribute('aria-label', state.phase === 'paused' ? 'Resume' : 'Pause');
  for (const button of document.querySelectorAll('#pad .pad-btn')) {
    if (button.dataset.act !== 'pause') button.disabled = state.phase !== 'play';
  }
  $('pauseBtn').disabled = !['play', 'paused'].includes(state.phase);
  $('record').textContent = 'Best ' + best.score.toLocaleString('en-US');
}

function showOverlay(kicker, title, text, label, action) {
  $('overlayKicker').textContent = kicker;
  $('overlayTitle').textContent = title;
  $('overlayText').textContent = text;
  $('overlayBtn').textContent = label;
  state.overlayAction = action;
  ui.overlay.hidden = false;
}

function hideOverlay() {
  ui.overlay.hidden = true;
  state.overlayAction = null;
}

const speed = (level) => (1000 / LEVELS[level].ms).toFixed(1) + ' rows/s';
function levelLine(level) {
  const { pieces, garbage } = LEVELS[level];
  return pieces + ' pieces, ' + speed(level) + (garbage ? ', ' + garbage + ' junk rows' : '');
}

/* ---------- save ---------- */

function persist() {
  if (!state.game) return;
  const active = !['over', 'won'].includes(state.phase);
  storageSet(SAVE_KEY, { version: SAVE_VERSION, active, game: serialize(state.game) });
}

function saveBest() {
  storageSet(BEST_KEY, best);
}

function noteScore() {
  if (state.game.score > best.score) {
    best.score = state.game.score;
    saveBest();
  }
}

/* ---------- flow ---------- */

function resetTiming() {
  Object.assign(timing, { last: 0, fall: 0, lock: 0, resets: 0, soft: false });
}

function newGame(level = settings.level) {
  state.game = createGame(randomSeed(), level);
  state.flash = null;
  state.pending = null;
  resetTiming();
  intro();
  persist();
}

/** The card shown before a level starts. */
function intro() {
  state.phase = 'ready';
  const level = state.game.level;
  showOverlay('Level ' + (level + 1) + ' of ' + LEVELS.length, LEVELS[level].pieces + ' pieces',
    'Place them all without filling the well. ' + speed(level) + (LEVELS[level].garbage ? '; ' + LEVELS[level].garbage + ' junk rows at the bottom.' : '.'),
    'Start', start);
  render();
  setStatus('Level ' + (level + 1) + ': ' + levelLine(level) + '. Press Start or Enter.', 'info');
}

function start() {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  hideOverlay();
  state.phase = 'play';
  resetTiming();
  sound('start');
  render();
  setStatus('Level ' + (state.game.level + 1) + ' — ' + piecesLeft(state.game) + ' pieces to go.', 'info');
}

function pause() {
  if (state.phase !== 'play') return;
  state.phase = 'paused';
  stopRepeats();
  sound('pause');
  showOverlay('Level ' + (state.game.level + 1) + ' of ' + LEVELS.length, 'Paused', piecesLeft(state.game) + ' pieces left in this level.', 'Resume', resume);
  render();
  persist();
  setStatus('Paused. Press Resume, P or Esc.', 'info');
}

function resume() {
  if (state.phase !== 'paused') return;
  start();
}

/** Fixes the piece, then flashes the full rows (if any) before going on. */
function lockNow() {
  const { game } = state;
  const snapshot = Int8Array.from(game.board);
  for (const [x, y] of cellsOf(game.piece)) snapshot[y * WIDTH + x] = game.piece.type + 1;
  const result = lock(game);
  timing.lock = 0;
  timing.resets = 0;
  timing.fall = 0;
  if (result.rows.length) {
    state.flash = { board: snapshot, rows: result.rows };
    state.pending = result;
    state.phase = 'flash';
    timing.flashUntil = performance.now() + FLASH_MS;
    sound('line' + result.rows.length);
    vibrate(result.rows.length === 4 ? [20, 40, 20] : 15);
    const name = ['', 'One row', 'Two rows', 'Three rows', 'Four rows'][result.rows.length];
    setStatus(name + '! +' + (result.points - (result.levelDone ? 1000 * (game.level + 1) : 0)).toLocaleString('en-US') + ' · ' + piecesLeft(game) + ' pieces left.', 'success');
    render();
    return;
  }
  sound('lock');
  afterLock(result);
}

function afterLock(result) {
  const { game } = state;
  state.flash = null;
  state.pending = null;
  noteScore();
  if (result.over) {
    gameOver();
    return;
  }
  if (result.levelDone) {
    levelCleared();
    return;
  }
  state.phase = 'play';
  const left = piecesLeft(game);
  if (left <= 5 && !result.rows.length) setStatus(left === 1 ? 'Last piece of the level!' : left + ' pieces left in this level.', 'warning');
  render();
  persist();
}

function levelCleared() {
  const { game } = state;
  stopRepeats();
  if (game.state === 'won') {
    state.phase = 'won';
    best.wins += 1;
    noteScore();
    saveBest();
    sound('win');
    vibrate([30, 60, 30, 60, 60]);
    showOverlay('All levels cleared', 'You win!', 'Score ' + game.score.toLocaleString('en-US') + ' · ' + game.lines + ' rows.', 'Play again', () => {
      newGame(0);
    });
    render();
    persist();
    setStatus('All five levels cleared! Final score ' + game.score.toLocaleString('en-US') + '.', 'success');
    return;
  }
  state.phase = 'levelDone';
  const next = game.level + 1;
  if (next > best.reached) {
    best.reached = next;
    saveBest();
    unlockLevels();
  }
  sound('level');
  vibrate([20, 40, 20]);
  showOverlay('Level ' + (game.level + 1) + ' cleared', '+' + (1000 * (game.level + 1)).toLocaleString('en-US') + ' bonus',
    'Next: level ' + (next + 1) + ' — ' + levelLine(next) + '.', 'Start level ' + (next + 1), () => {
      nextLevel(state.game);
      start();
      persist();
    });
  render();
  persist();
  setStatus('Level ' + (game.level + 1) + ' cleared with ' + game.levelLines + ' rows. Level ' + (next + 1) + ' is unlocked.', 'success');
}

function gameOver() {
  const { game } = state;
  state.phase = 'over';
  stopRepeats();
  noteScore();
  sound('over');
  vibrate([60, 40, 60]);
  const level = game.level;
  showOverlay('Level ' + (level + 1) + ' · ' + piecesLeft(game) + ' pieces were left', 'The well is full',
    'Score ' + game.score.toLocaleString('en-US') + (game.score >= best.score && game.score > 0 ? ' — a new best!' : '') + '.', 'Try level ' + (level + 1) + ' again', () => {
      newGame(level);
      start();
    });
  render();
  persist();
  setStatus('The well is full. Score ' + game.score.toLocaleString('en-US') + '.', 'error');
}

/* ---------- the loop ---------- */

function frame(time) {
  requestAnimationFrame(frame);
  const dt = timing.last ? Math.min(100, time - timing.last) : 0;
  timing.last = time;
  if (dialogOpen()) return; // nothing falls behind a dialog
  if (state.phase === 'flash') {
    if (time >= timing.flashUntil) afterLock(state.pending);
    return;
  }
  if (state.phase !== 'play') return;
  const { game } = state;
  const interval = timing.soft ? Math.min(SOFT_MS, LEVELS[game.level].ms) : LEVELS[game.level].ms;
  timing.fall += dt;
  let moved = false;
  while (timing.fall >= interval) {
    timing.fall -= interval;
    if (!stepDown(game)) {
      timing.fall = 0;
      break;
    }
    moved = true;
    timing.lock = 0;
    if (timing.soft) addDropPoints(game, 1, false);
  }
  if (dropDistance(game) === 0) {
    timing.lock += dt;
    if (timing.lock >= LOCK_MS) {
      lockNow();
      return;
    }
  }
  if (moved) render();
}

/* ---------- actions ---------- */

/** A move or turn while resting on the stack restarts the lock time (a limited number of times). */
function shifted() {
  if (dropDistance(state.game) === 0 && timing.resets < LOCK_RESETS) {
    timing.lock = 0;
    timing.resets += 1;
  }
  render();
}

function act(name) {
  if (name === 'pause') {
    if (state.phase === 'play') pause();
    else resume();
    return;
  }
  if (state.phase !== 'play') return;
  const { game } = state;
  switch (name) {
    case 'left':
    case 'right':
      if (move(game, name === 'left' ? -1 : 1)) {
        sound('move');
        shifted();
      }
      break;
    case 'cw':
    case 'ccw':
      if (rotate(game, name === 'cw' ? 1 : -1)) {
        sound('rotate');
        shifted();
      }
      break;
    case 'down':
      if (stepDown(game)) {
        addDropPoints(game, 1, false);
        timing.fall = 0;
        render();
      }
      break;
    case 'drop': {
      const distance = dropDistance(game);
      game.piece = { ...game.piece, y: game.piece.y + distance };
      addDropPoints(game, distance, true);
      sound('drop');
      lockNow();
      break;
    }
    case 'hold':
      if (holdPiece(game)) {
        timing.lock = 0;
        timing.resets = 0;
        timing.fall = 0;
        sound('hold');
        render();
      } else setStatus(game.holdUsed ? 'Hold once per piece.' : 'Nothing left to swap in: this is the last piece.', 'warning');
      break;
    default:
  }
}

/* Auto-repeat for held keys and buttons: one step at once, then repeats after a short delay. */
const repeats = new Map();
function startRepeat(id, name) {
  stopRepeat(id);
  act(name);
  const handle = { timeout: 0, interval: 0 };
  handle.timeout = setTimeout(() => {
    handle.interval = setInterval(() => act(name), name === 'down' ? SOFT_MS : ARR_MS);
  }, name === 'down' ? SOFT_MS * 3 : DAS_MS);
  repeats.set(id, handle);
}
function stopRepeat(id) {
  const handle = repeats.get(id);
  if (!handle) return;
  clearTimeout(handle.timeout);
  clearInterval(handle.interval);
  repeats.delete(id);
}
function stopRepeats() {
  for (const id of [...repeats.keys()]) stopRepeat(id);
  timing.soft = false;
}

/* ---------- input ---------- */

const KEYS = {
  ArrowLeft: 'left', ArrowRight: 'right', ArrowDown: 'down', ArrowUp: 'cw', x: 'cw', X: 'cw', z: 'ccw', Z: 'ccw', ' ': 'drop',
  c: 'hold', C: 'hold', Shift: 'hold', p: 'pause', P: 'pause', Escape: 'pause'
};
const REPEATING = new Set(['left', 'right']);

function gameKeyTarget(event) {
  return !event.target.closest?.('input, select, textarea, [role="radiogroup"], dialog');
}

document.addEventListener('keydown', (event) => {
  if (dialogOpen() || event.ctrlKey || event.metaKey || event.altKey || !gameKeyTarget(event)) return;
  if (event.key === 'Enter' && state.overlayAction && !ui.overlay.hidden && event.target === document.body) {
    event.preventDefault();
    state.overlayAction();
    return;
  }
  const name = KEYS[event.key];
  if (!name || (name !== 'pause' && state.phase !== 'play') || (name === 'pause' && !['play', 'paused'].includes(state.phase))) return;
  if (event.key === 'Escape' && state.phase === 'paused') return; // Escape pauses; it does not resume
  event.preventDefault();
  if (event.repeat) return; // repeats are ours, not the keyboard's
  if (REPEATING.has(name)) startRepeat(event.key, name);
  else if (name === 'down') {
    timing.soft = true;
    act('down');
  } else act(name);
});
document.addEventListener('keyup', (event) => {
  const name = KEYS[event.key];
  if (REPEATING.has(name)) stopRepeat(event.key);
  if (name === 'down') timing.soft = false;
  if (name && state.phase === 'play') event.preventDefault();
});
window.addEventListener('blur', stopRepeats);

// Pad buttons act on pointerdown (no delay, auto-repeat while held) and never take the focus, so the keyboard
// stays with the game. A click without a pointer (keyboard or assistive technology) acts once.
for (const button of document.querySelectorAll('#pad .pad-btn')) {
  const name = button.dataset.act;
  button.tabIndex = -1;
  button.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    if (button.disabled) return;
    if (name === 'left' || name === 'right' || name === 'down') startRepeat('pad-' + name, name);
    else act(name);
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) button.addEventListener(type, () => stopRepeat('pad-' + name));
  button.addEventListener('click', (event) => {
    if (event.detail === 0) act(name);
  });
  button.addEventListener('contextmenu', (event) => event.preventDefault());
}

// Gestures on the well: tap to turn, drag sideways to move a column at a time, drag down to fall faster,
// flick down to drop.
const gesture = { id: -1, x: 0, y: 0, t: 0, moved: false, steps: 0, rows: 0 };
const wellFrame = ui.well.parentElement;
wellFrame.addEventListener('pointerdown', (event) => {
  if (!settings.gestures || state.phase !== 'play' || event.button > 0 || event.target.closest('.overlay')) return;
  Object.assign(gesture, { id: event.pointerId, x: event.clientX, y: event.clientY, t: performance.now(), moved: false, steps: 0, rows: 0 });
  wellFrame.setPointerCapture?.(event.pointerId);
});
wellFrame.addEventListener('pointermove', (event) => {
  if (event.pointerId !== gesture.id || state.phase !== 'play') return;
  const size = ui.well.clientWidth / WIDTH;
  const dx = event.clientX - gesture.x;
  const dy = event.clientY - gesture.y;
  if (Math.abs(dx) > 8 || Math.abs(dy) > 8) gesture.moved = true;
  const steps = Math.trunc(dx / size);
  while (gesture.steps < steps) {
    gesture.steps += 1;
    act('right');
  }
  while (gesture.steps > steps) {
    gesture.steps -= 1;
    act('left');
  }
  const rows = Math.abs(dx) < size ? Math.trunc(dy / size) : gesture.rows;
  while (gesture.rows < rows) {
    gesture.rows += 1;
    act('down');
  }
});
function endGesture(event) {
  if (event.pointerId !== gesture.id) return;
  gesture.id = -1;
  if (state.phase !== 'play') return;
  const dt = performance.now() - gesture.t;
  const dy = event.clientY - gesture.y;
  const dx = event.clientX - gesture.x;
  if (!gesture.moved && dt < 350) act('cw');
  else if (dy > 40 && dy / dt > 0.6 && Math.abs(dx) < dy) act('drop');
}
wellFrame.addEventListener('pointerup', endGesture);
wellFrame.addEventListener('pointercancel', (event) => {
  if (event.pointerId === gesture.id) gesture.id = -1;
});

$('overlayBtn').addEventListener('click', () => state.overlayAction?.());

async function requestNew() {
  const running = ['play', 'paused', 'flash'].includes(state.phase) && (state.game.placed > 0 || state.game.score > 0);
  if (running) {
    pause();
    const ok = await openDialog({
      title: 'New game?',
      text: 'The current game ends here. Its score still counts for your best.',
      actions: [{ label: 'Keep playing', value: false, kind: 'ghost' }, { label: 'New game', value: true, kind: 'primary' }],
      dismissValue: false
    });
    if (!ok) return;
  }
  newGame(settings.level);
}
$('newBtn').addEventListener('click', requestNew);

function saveSettings() {
  storageSet(SETTINGS_KEY, settings);
}

function unlockLevels() {
  for (const button of ui.levels.querySelectorAll('[role="radio"]')) {
    const level = Number(button.dataset.value);
    button.disabled = level > best.reached;
    button.title = button.disabled ? 'Clear level ' + level + ' to unlock' : 'Level ' + (level + 1) + ': ' + levelLine(level);
  }
  $('levelHelper').textContent = 'Start at level ' + (settings.level + 1) + ': ' + levelLine(settings.level) + '. ' +
    (best.reached < LEVELS.length - 1 ? 'Clear a level to unlock the next.' : 'All levels unlocked.') +
    (best.wins ? ' Games won: ' + best.wins + '.' : '');
}

setSegmented(ui.levels, String(settings.level));
bindSegmented(ui.levels, (value) => {
  settings.level = Number(value);
  saveSettings();
  unlockLevels();
  if (state.phase === 'ready' || state.phase === 'over' || state.phase === 'won') newGame(settings.level);
  else setStatus('Level ' + (settings.level + 1) + ' from the next game. Press New game to start it.', 'info');
});
for (const [id, key] of [['optSound', 'sound'], ['optShadow', 'shadow'], ['optGestures', 'gestures']]) {
  $(id).checked = Boolean(settings[key]);
  $(id).addEventListener('change', (event) => {
    settings[key] = event.target.checked;
    saveSettings();
    render();
  });
}

$('levelsTable').replaceChildren(...LEVELS.map((level, i) => {
  const row = createNode('tr');
  for (const value of [String(i + 1), String(level.pieces), speed(i), level.garbage ? String(level.garbage) : '—']) row.append(createNode('td', '', value));
  return row;
}));

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    pause();
    persist();
  }
});
window.addEventListener('pagehide', persist);

/* ---------- start ---------- */

function restore() {
  const saved = storageGet(SAVE_KEY, null);
  if (!saved || typeof saved !== 'object' || saved.version !== SAVE_VERSION || !saved.active) return false;
  const game = deserialize(saved.game);
  if (!game || game.state === 'over' || game.state === 'won') return false;
  state.game = game;
  if (game.state === 'levelDone') {
    levelCleared();
    return true;
  }
  state.phase = 'play';
  pause();
  setStatus('Welcome back. Your game is paused: press Resume.', 'info');
  return true;
}

buildWell();
unlockLevels();
if (!restore()) newGame(settings.level);
requestAnimationFrame(frame);
initPage();
