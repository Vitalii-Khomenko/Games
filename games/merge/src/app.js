// Merge: DOM wiring. The rules live in core.js.
import { BOARDS, UNDOS, clone, createGame, deserialize, maxTile, move, serialize } from './core.js';
import { randomSeed } from '../../../shared/kit.js';
import {
  bindSegmented, createNode, dialogOpen, initPage, openDialog, playTones, setSegmented, setStatus, storageGet, storageSet, vibrate
} from '../../../shared/game.js';

const SAVE_KEY = 'games.merge.save';
const SETTINGS_KEY = 'games.merge.settings';
const BEST_KEY = 'games.merge.best';
const SLIDE_MS = 110;
const SWIPE = 26; // px a finger must travel to count as a swipe
const $ = (id) => document.getElementById(id);

const storedSettings = storageGet(SETTINGS_KEY, {});
const settings = { board: 'classic', pad: false, sound: true, vibrate: true, ...(storedSettings && typeof storedSettings === 'object' ? storedSettings : {}) };
if (!Object.hasOwn(BOARDS, settings.board)) settings.board = 'classic';
for (const key of ['pad', 'sound', 'vibrate']) if (typeof settings[key] !== 'boolean') settings[key] = key !== 'pad';

const ui = { board: $('board'), cells: $('cells'), tiles: $('tiles'), boards: $('boards') };
let state = null;
let history = []; // earlier states, for undo
const elements = new Map(); // tile id → element

/* ---------- sounds ---------- */

const SOUNDS = {
  slide: [{ frequency: 300, slide: 240, ms: 60, type: 'triangle', gain: 0.03 }],
  blocked: [{ frequency: 160, ms: 70, type: 'square', gain: 0.02 }],
  undo: [{ frequency: 520, slide: 380, ms: 60, type: 'triangle', gain: 0.045 }, { frequency: 380, slide: 300, ms: 50, at: 55, type: 'triangle', gain: 0.035 }],
  goal: [{ frequency: 523, ms: 120 }, { frequency: 659, ms: 120, at: 110 }, { frequency: 784, ms: 120, at: 220 }, { frequency: 1047, ms: 340, at: 330 }],
  over: [{ frequency: 392, ms: 160 }, { frequency: 330, ms: 160, at: 150 }, { frequency: 262, ms: 420, at: 300 }]
};
function sound(name) {
  if (settings.sound) playTones(SOUNDS[name]);
}
/** A merge chimes higher the bigger the new tile. */
function mergeSound(value) {
  if (!settings.sound) return;
  const step = Math.log2(value);
  playTones([{ frequency: 330 * 2 ** (step / 6), ms: 90, type: 'triangle', gain: 0.05 }, { frequency: 330 * 2 ** ((step + 4) / 6), ms: 110, at: 60, type: 'sine', gain: 0.035 }]);
}
function buzz(pattern) {
  if (settings.vibrate) vibrate(pattern);
}

/* ---------- storage ---------- */

const saveSettings = () => storageSet(SETTINGS_KEY, settings);

function readBest() {
  const raw = storageGet(BEST_KEY, {});
  const best = {};
  for (const board of Object.keys(BOARDS)) {
    const entry = raw?.[board];
    const ok = (value) => Number.isInteger(value) && value >= 0;
    best[board] = { score: ok(entry?.score) ? entry.score : 0, tile: ok(entry?.tile) ? entry.tile : 0 };
  }
  return best;
}
const best = readBest();

function noteBest() {
  const record = best[state.board];
  let changed = false;
  if (state.score > record.score) {
    record.score = state.score;
    changed = true;
  }
  if (maxTile(state) > record.tile) {
    record.tile = maxTile(state);
    changed = true;
  }
  if (changed) storageSet(BEST_KEY, best);
}

function persist() {
  if (!state) return;
  storageSet(SAVE_KEY, { version: 1, active: !state.over && state.moves > 0, game: serialize(state), history: history.map(serialize) });
}

/* ---------- drawing ---------- */

function buildCells() {
  const { size } = BOARDS[state.board];
  ui.board.style.setProperty('--size', String(size));
  ui.cells.replaceChildren(...Array.from({ length: size * size }, () => createNode('span')));
}

function placeTile(element, tile) {
  element.style.setProperty('--r', String(tile.r));
  element.style.setProperty('--c', String(tile.c));
}

function paintTile(element, value) {
  const text = String(value);
  element.dataset.v = String(value);
  element.dataset.len = String(text.length);
  element.classList.toggle('max', value > 2048);
  element.firstChild.textContent = text;
}

function tileElement(tile, className = '') {
  const element = createNode('div', 'mg-tile' + (className ? ' ' + className : ''));
  element.append(createNode('span', 'mg-face'));
  placeTile(element, tile);
  paintTile(element, tile.value);
  elements.set(tile.id, element);
  ui.tiles.append(element);
  return element;
}

/** Draws the board from scratch (start, restore, undo). */
function rebuild() {
  elements.clear();
  ui.tiles.replaceChildren();
  for (const tile of state.tiles) tileElement(tile);
  renderHud();
}

/** Animates one move: tiles slide, merged ones fold into their partner, the new tile pops in. */
function animate(result) {
  const byId = new Map(result.state.tiles.map((tile) => [tile.id, tile]));
  for (const tile of result.removed) {
    const element = elements.get(tile.id);
    if (!element) continue;
    elements.delete(tile.id);
    element.classList.add('gone');
    placeTile(element, tile);
    setTimeout(() => element.remove(), SLIDE_MS);
  }
  for (const [id, element] of elements) {
    const tile = byId.get(id);
    if (tile) placeTile(element, tile);
  }
  for (const merge of result.merges) {
    const element = elements.get(merge.into);
    if (!element) continue;
    setTimeout(() => {
      paintTile(element, merge.value);
      element.classList.remove('merged');
      void element.offsetWidth; // restart the animation
      element.classList.add('merged');
    }, SLIDE_MS);
  }
  if (result.spawned) {
    const element = tileElement(result.spawned, 'pop');
    element.hidden = true;
    setTimeout(() => {
      element.hidden = false;
    }, SLIDE_MS);
  }
}

function renderHud() {
  const { goal } = BOARDS[state.board];
  $('hudScore').textContent = state.score.toLocaleString('en-US');
  $('hudBest').textContent = Math.max(best[state.board].score, state.score).toLocaleString('en-US');
  $('hudTile').textContent = String(maxTile(state));
  $('hudMoves').textContent = String(state.moves);
  const undoBtn = $('undoBtn');
  undoBtn.disabled = !history.length || state.undos <= 0;
  undoBtn.textContent = 'Undo (' + state.undos + ')';
  ui.board.classList.toggle('over', state.over);
  $('boardHelper').textContent = BOARDS[state.board].label + ': reach ' + goal.toLocaleString('en-US') + ' to win, then play on. ' +
    'Best here: ' + Math.max(best[state.board].score, state.score).toLocaleString('en-US') + ' points, top tile ' + Math.max(best[state.board].tile, maxTile(state)) + '.';
  document.querySelector('.mg-pad').hidden = !settings.pad;
}

/* ---------- moves ---------- */

const DIR_NAMES = { left: 'left', right: 'right', up: 'up', down: 'down' };

function slide(dir) {
  if (!state || state.over || dialogOpen()) return;
  const result = move(state, dir);
  if (!result.moved) {
    sound('blocked');
    setStatus('Nothing moves ' + DIR_NAMES[dir] + '. Try another direction.', 'warning');
    return;
  }
  history.push(clone(state));
  if (history.length > UNDOS) history.shift();
  const before = maxTile(state);
  state = result.state;
  animate(result);
  if (result.merges.length) {
    mergeSound(Math.max(...result.merges.map((merge) => merge.value)));
    buzz(result.merges.length > 1 ? [10, 30, 10] : 10);
  } else sound('slide');
  noteBest();
  renderHud();
  persist();
  const top = maxTile(state);
  const { goal } = BOARDS[state.board];
  if (top >= goal && !state.reached) {
    state.reached = true;
    persist();
    reachedGoal();
  } else if (state.over) {
    gameOver();
  } else if (top > before && top >= 64) {
    setStatus('New top tile: ' + top + '!', 'success');
  } else if (result.gained) {
    setStatus('+' + result.gained + (result.merges.length > 1 ? ' from ' + result.merges.length + ' merges.' : '.'), 'info');
  } else {
    setStatus('Moved ' + DIR_NAMES[dir] + '.', 'info');
  }
}

async function reachedGoal() {
  const { goal } = BOARDS[state.board];
  sound('goal');
  buzz([30, 60, 30]);
  setStatus('You made ' + goal + '! You win — keep going for a bigger tile.', 'success');
  await new Promise((resolve) => setTimeout(resolve, SLIDE_MS * 3));
  const again = await openDialog({
    title: 'You made ' + goal + '!',
    text: 'You win. Keep sliding for a bigger tile and a higher score, or start again.',
    details: [['Score', state.score.toLocaleString('en-US')], ['Moves', String(state.moves)]],
    actions: [{ label: 'New game', value: true, kind: 'ghost' }, { label: 'Keep going', value: false, kind: 'primary' }],
    dismissValue: false
  });
  if (again) newGame();
}

async function gameOver() {
  const record = state.score >= best[state.board].score && state.score > 0;
  sound('over');
  buzz([60, 40, 60]);
  setStatus('No moves left. Final score ' + state.score.toLocaleString('en-US') + (record ? ' — a new best!' : '.'), 'error');
  await new Promise((resolve) => setTimeout(resolve, 600));
  if (!state.over || dialogOpen()) return;
  const choice = await openDialog({
    title: record ? 'New best score' : 'No moves left',
    text: 'The board is full and no two neighbours match.',
    details: [['Score', state.score.toLocaleString('en-US')], ['Top tile', String(maxTile(state))], ['Moves', String(state.moves)], ['Best', best[state.board].score.toLocaleString('en-US')]],
    actions: [
      ...(history.length && state.undos > 0 ? [{ label: 'Undo (' + state.undos + ')', value: 'undo', kind: 'ghost' }] : []),
      { label: 'Close', value: 'close', kind: 'ghost' },
      { label: 'New game', value: 'new', kind: 'primary' }
    ],
    dismissValue: 'close'
  });
  if (choice === 'undo') undo();
  else if (choice === 'new') newGame();
}

function undo() {
  if (!history.length || state.undos <= 0 || dialogOpen()) return;
  const undos = state.undos - 1;
  state = history.pop();
  state.undos = undos;
  state.over = false;
  for (const earlier of history) earlier.undos = undos;
  sound('undo');
  rebuild();
  persist();
  setStatus('Move undone. ' + (undos ? undos + ' undo' + (undos === 1 ? '' : 's') + ' left.' : 'No undos left in this game.'), 'info');
}

function newGame(board = settings.board) {
  state = createGame({ board, seed: randomSeed() });
  history = [];
  setSegmented(ui.boards, board);
  buildCells();
  rebuild();
  persist();
  setStatus('New ' + BOARDS[board].label + ' game. Swipe or use the arrow keys; reach ' + BOARDS[board].goal + ' to win.', 'info');
}

async function requestNew(board = settings.board) {
  if (state && !state.over && state.moves > 0) {
    const ok = await openDialog({
      title: 'New game?',
      text: 'The current game ends here. Its score still counts for your best.',
      actions: [{ label: 'Keep playing', value: false, kind: 'ghost' }, { label: 'New game', value: true, kind: 'primary' }],
      dismissValue: false
    });
    if (!ok) {
      setSegmented(ui.boards, state.board);
      return;
    }
  }
  settings.board = board;
  saveSettings();
  newGame(board);
}

/* ---------- input ---------- */

const KEYS = {
  ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down',
  a: 'left', d: 'right', w: 'up', s: 'down', A: 'left', D: 'right', W: 'up', S: 'down'
};
document.addEventListener('keydown', (event) => {
  if (!state || dialogOpen() || event.altKey || event.metaKey) return;
  if (event.ctrlKey) {
    if (event.key === 'z' || event.key === 'Z') {
      event.preventDefault();
      undo();
    }
    return;
  }
  if (event.target.closest?.('.segmented, input')) return;
  if (KEYS[event.key]) slide(KEYS[event.key]);
  else if (event.key === 'u' || event.key === 'U') undo();
  else if (event.key === 'n' || event.key === 'N') requestNew();
  else return;
  event.preventDefault();
});

// Swipes: one move per touch, as soon as the finger has travelled far enough.
const swipe = { id: -1, x: 0, y: 0, done: false };
ui.board.addEventListener('pointerdown', (event) => {
  Object.assign(swipe, { id: event.pointerId, x: event.clientX, y: event.clientY, done: false });
  try {
    ui.board.setPointerCapture(event.pointerId);
  } catch {
    // Synthetic pointers cannot be captured.
  }
});
function trySwipe(event) {
  if (event.pointerId !== swipe.id || swipe.done) return;
  const dx = event.clientX - swipe.x;
  const dy = event.clientY - swipe.y;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE) return;
  swipe.done = true;
  slide(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
}
ui.board.addEventListener('pointermove', trySwipe);
ui.board.addEventListener('pointerup', (event) => {
  trySwipe(event);
  swipe.id = -1;
});
ui.board.addEventListener('pointercancel', () => {
  swipe.id = -1;
});

for (const button of document.querySelectorAll('.mg-pad [data-dir]')) button.addEventListener('click', () => slide(button.dataset.dir));
$('undoBtn').addEventListener('click', undo);
$('newBtn').addEventListener('click', () => requestNew());
bindSegmented(ui.boards, (board) => requestNew(board));
for (const [id, key] of [['optPad', 'pad'], ['optSound', 'sound'], ['optVibrate', 'vibrate']]) {
  $(id).checked = settings[key];
  $(id).addEventListener('change', (event) => {
    settings[key] = event.target.checked;
    saveSettings();
    if (key === 'pad') renderHud();
  });
}
window.addEventListener('pagehide', persist);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) persist();
});

/* ---------- start ---------- */

function restore() {
  const saved = storageGet(SAVE_KEY, null);
  if (!saved || typeof saved !== 'object' || saved.version !== 1 || !saved.active) return false;
  const restored = deserialize(saved.game);
  if (!restored || restored.over) return false;
  state = restored;
  history = (Array.isArray(saved.history) ? saved.history : []).map(deserialize).filter((earlier) => earlier && earlier.board === state.board).slice(-UNDOS);
  settings.board = state.board;
  setSegmented(ui.boards, state.board);
  buildCells();
  rebuild();
  setStatus('Welcome back — your ' + BOARDS[state.board].label + ' game is restored.', 'info');
  return true;
}

setSegmented(ui.boards, settings.board);
if (!restore()) newGame();
initPage();
