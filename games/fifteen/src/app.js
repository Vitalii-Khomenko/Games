// Fifteen: DOM wiring. The rules live in core.js.
import { SIZES, arrowTarget, inPlace, isSolved, shuffleBoard, slide, validBoard } from './core.js';
import { formatClock, randomSeed, seedCode } from '../../../shared/kit.js';
import {
  bindSegmented, createNode, createStopwatch, dialogOpen, initPage, openDialog, pauseWhenHidden, playTones, setSegmented, setStatus,
  storageGet, storageSet, vibrate
} from '../../../shared/game.js';

const SAVE_KEY = 'games.fifteen.save';
const SETTINGS_KEY = 'games.fifteen.settings';
const BEST_KEY = 'games.fifteen.best';
const $ = (id) => document.getElementById(id);

const storedSettings = storageGet(SETTINGS_KEY, {});
const settings = { size: 'classic', colors: true, sound: true, ...(storedSettings && typeof storedSettings === 'object' ? storedSettings : {}) };
if (!Object.hasOwn(SIZES, settings.size)) settings.size = 'classic';
for (const key of ['colors', 'sound']) if (typeof settings[key] !== 'boolean') settings[key] = true;

const ui = { board: $('board'), sizes: $('sizes') };
const game = { size: 'classic', seed: 0, tiles: [], moves: 0, solved: false, peek: false };
const elements = new Map(); // tile number → button
let goal = null;

const watch = createStopwatch((ms) => {
  $('hudTime').textContent = formatClock(ms);
});
pauseWhenHidden(watch, () => !game.solved && game.moves > 0);

/* ---------- sounds ---------- */

const SOUNDS = {
  slide: [{ frequency: 360, slide: 300, ms: 50, type: 'triangle', gain: 0.045 }],
  blocked: [{ frequency: 170, ms: 60, type: 'square', gain: 0.02 }],
  shuffle: [{ frequency: 300, slide: 600, ms: 160, type: 'triangle', gain: 0.04 }, { frequency: 450, slide: 900, ms: 140, at: 90, type: 'sine', gain: 0.03 }],
  win: [{ frequency: 523, ms: 120 }, { frequency: 659, ms: 120, at: 110 }, { frequency: 784, ms: 120, at: 220 }, { frequency: 1047, ms: 340, at: 330 }]
};
function sound(name, pitch = 1) {
  if (!settings.sound) return;
  playTones(pitch === 1 ? SOUNDS[name] : SOUNDS[name].map((note) => ({ ...note, frequency: note.frequency * pitch, slide: note.slide && note.slide * pitch })));
}

/* ---------- storage ---------- */

const saveSettings = () => storageSet(SETTINGS_KEY, settings);

function readBest() {
  const raw = storageGet(BEST_KEY, {});
  const ok = (value) => Number.isInteger(value) && value > 0;
  return Object.fromEntries(Object.keys(SIZES).map((size) => [size, { time: ok(raw?.[size]?.time) ? raw[size].time : 0, moves: ok(raw?.[size]?.moves) ? raw[size].moves : 0 }]));
}
const best = readBest();

function persist() {
  storageSet(SAVE_KEY, {
    version: 1, active: !game.solved && game.moves > 0, size: game.size, seed: game.seed, tiles: game.tiles, moves: game.moves,
    elapsed: Math.round(watch.elapsed()), solved: game.solved
  });
}

/* ---------- board ---------- */

const width = () => SIZES[game.size].size;

function build() {
  const size = width();
  ui.board.style.setProperty('--size', String(size));
  ui.board.replaceChildren();
  elements.clear();
  for (let tile = 1; tile < size * size; tile += 1) {
    const button = createNode('button', 'ff-tile');
    button.type = 'button';
    button.dataset.tile = String(tile);
    button.append(createNode('span', '', String(tile)));
    button.addEventListener('click', () => tap(tile));
    elements.set(tile, button);
    ui.board.append(button);
  }
  goal = createNode('div', 'ff-goal');
  goal.setAttribute('aria-hidden', 'true');
  for (let tile = 1; tile < size * size; tile += 1) goal.append(createNode('span', '', String(tile)));
  goal.hidden = true;
  ui.board.append(goal);
}

function render() {
  const size = width();
  game.tiles.forEach((tile, index) => {
    if (!tile) return;
    const button = elements.get(tile);
    const r = Math.floor(index / size);
    const c = index % size;
    button.style.setProperty('--r', String(r));
    button.style.setProperty('--c', String(c));
    if (settings.colors) button.dataset.row = String(Math.floor((tile - 1) / size));
    else delete button.dataset.row;
    const home = tile === index + 1;
    button.classList.toggle('home', settings.colors && home);
    button.setAttribute('aria-label', 'Tile ' + tile + ', row ' + (r + 1) + ', column ' + (c + 1) + (home ? ', in place' : ''));
    button.disabled = game.solved;
  });
  ui.board.classList.toggle('solved', game.solved);
  ui.board.classList.toggle('peek', game.peek);
  goal.hidden = !game.peek;
  $('peekBtn').setAttribute('aria-pressed', String(game.peek));
  $('hudMoves').textContent = String(game.moves);
  $('hudPlaced').textContent = inPlace(game.tiles) + '/' + (size * size - 1);
  const record = best[game.size];
  $('hudBest').textContent = record.time ? formatClock(record.time) : '—';
  $('puzzleCode').textContent = '#' + seedCode(game.seed);
  $('sizeHelper').textContent = SIZES[game.size].label + ': ' + (size * size - 1) + ' tiles. Best: ' +
    (record.time ? formatClock(record.time) + ', fewest moves ' + record.moves : 'not solved yet') + '.';
}

/* ---------- play ---------- */

function tap(tile) {
  if (game.solved || dialogOpen()) return;
  const index = game.tiles.indexOf(tile);
  const result = slide(game.tiles, index);
  if (!result) {
    sound('blocked');
    setStatus('Tile ' + tile + ' is not in line with the gap. Tap a tile in the gap\'s row or column.', 'warning');
    return;
  }
  if (!game.moves) watch.start();
  game.tiles = result.tiles;
  game.moves += result.moved.length;
  if (game.peek) game.peek = false;
  sound('slide', 1 + Math.min(result.moved.length - 1, 3) * 0.08);
  if (isSolved(game.tiles)) {
    solved();
    return;
  }
  render();
  persist();
  const placed = inPlace(game.tiles);
  setStatus(placed + ' of ' + (game.tiles.length - 1) + ' tiles in place.', 'info');
}

async function solved() {
  game.solved = true;
  watch.stop();
  const time = Math.round(watch.elapsed());
  const record = best[game.size];
  const newTime = !record.time || time < record.time;
  const newMoves = !record.moves || game.moves < record.moves;
  if (newTime) record.time = time;
  if (newMoves) record.moves = game.moves;
  if (newTime || newMoves) storageSet(BEST_KEY, best);
  render();
  persist();
  sound('win');
  vibrate([30, 60, 30]);
  setStatus('Solved in ' + game.moves + ' moves and ' + formatClock(time) + (newTime ? ' — a new best time!' : newMoves ? ' — your fewest moves!' : '.'), 'success');
  await new Promise((resolve) => setTimeout(resolve, 500));
  if (!game.solved || dialogOpen()) return;
  const again = await openDialog({
    title: newTime ? 'New best time' : 'Solved',
    text: 'Every tile is home.',
    details: [['Moves', String(game.moves)], ['Time', formatClock(time)], ['Best time', formatClock(record.time)], ['Fewest moves', String(record.moves)]],
    actions: [{ label: 'Close', value: false, kind: 'ghost' }, { label: 'Shuffle again', value: true, kind: 'primary' }],
    dismissValue: false
  });
  if (again) newGame();
}

function newGame(size = settings.size) {
  Object.assign(game, { size, seed: randomSeed(), moves: 0, solved: false, peek: false });
  game.tiles = shuffleBoard(SIZES[size].size, game.seed);
  setSegmented(ui.sizes, size);
  build();
  watch.reset(0);
  render();
  persist();
  sound('shuffle');
  setStatus('Shuffled. Put the tiles in order, 1 to ' + (game.tiles.length - 1) + ', with the gap last.', 'info');
}

async function requestNew(size = settings.size) {
  if (!game.solved && game.moves > 0) {
    const ok = await openDialog({
      title: 'Shuffle again?',
      text: 'The current puzzle and its time are discarded.',
      actions: [{ label: 'Keep playing', value: false, kind: 'ghost' }, { label: 'Shuffle', value: true, kind: 'primary' }],
      dismissValue: false
    });
    if (!ok) {
      setSegmented(ui.sizes, game.size);
      return;
    }
  }
  settings.size = size;
  saveSettings();
  newGame(size);
}

function togglePeek() {
  if (game.solved) return;
  game.peek = !game.peek;
  render();
  setStatus(game.peek ? 'The goal: tiles in order, the gap last. Tap Show goal again (or any tile) to hide it.' : 'Back to the puzzle.', 'info');
}

/* ---------- input ---------- */

const ARROWS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', a: 'left', d: 'right', w: 'up', s: 'down' };
document.addEventListener('keydown', (event) => {
  if (dialogOpen() || event.altKey || event.metaKey || event.ctrlKey || event.target.closest?.('.segmented, input')) return;
  const dir = ARROWS[event.key] ?? ARROWS[event.key.toLowerCase?.()];
  if (dir) {
    const index = arrowTarget(game.tiles, dir);
    if (index >= 0) tap(game.tiles[index]);
    else sound('blocked');
  } else if (event.key === 'g' || event.key === 'G') togglePeek();
  else if (event.key === 'n' || event.key === 'N') requestNew();
  else return;
  event.preventDefault();
});

$('peekBtn').addEventListener('click', togglePeek);
$('newBtn').addEventListener('click', () => requestNew());
bindSegmented(ui.sizes, (size) => requestNew(size));
for (const [id, key] of [['optColors', 'colors'], ['optSound', 'sound']]) {
  $(id).checked = settings[key];
  $(id).addEventListener('change', (event) => {
    settings[key] = event.target.checked;
    saveSettings();
    render();
  });
}
window.addEventListener('pagehide', persist);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) persist();
});

/* ---------- start ---------- */

function restore() {
  const saved = storageGet(SAVE_KEY, null);
  if (!saved || saved.version !== 1 || !saved.active || !Object.hasOwn(SIZES, saved.size)) return false;
  if (!validBoard(saved.tiles, SIZES[saved.size].size) || isSolved(saved.tiles)) return false;
  Object.assign(game, {
    size: saved.size, seed: Number.isInteger(saved.seed) ? saved.seed >>> 0 : 0, tiles: saved.tiles.slice(),
    moves: Number.isInteger(saved.moves) && saved.moves >= 0 ? saved.moves : 0, solved: false, peek: false
  });
  settings.size = game.size;
  setSegmented(ui.sizes, game.size);
  build();
  watch.reset(Math.max(0, Number(saved.elapsed) || 0));
  if (game.moves) watch.start();
  render();
  setStatus('Welcome back — your puzzle is restored.', 'info');
  return true;
}

setSegmented(ui.sizes, settings.size);
if (!restore()) newGame();
initPage();
