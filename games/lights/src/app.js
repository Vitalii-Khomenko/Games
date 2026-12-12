// Lights: DOM wiring. Rules, the generator and the solver live in core.js.
import { PATTERNS, SIZES, generate, isDark, litCount, par, press, reach, solve, stars, validLights } from './core.js';
import { formatClock, randomSeed, seedCode } from '../../../shared/kit.js';
import {
  bindSegmented, createNode, createStopwatch, dialogOpen, initPage, openDialog, pauseWhenHidden, playTones, setSegmented, setStatus,
  storageGet, storageSet, vibrate
} from '../../../shared/game.js';

const SAVE_KEY = 'games.lights.save';
const SETTINGS_KEY = 'games.lights.settings';
const BEST_KEY = 'games.lights.best';
const $ = (id) => document.getElementById(id);

const storedSettings = storageGet(SETTINGS_KEY, {});
const settings = { level: 'medium', pattern: 'plus', preview: true, sound: true, ...(storedSettings && typeof storedSettings === 'object' ? storedSettings : {}) };
if (!Object.hasOwn(SIZES, settings.level)) settings.level = 'medium';
if (!Object.hasOwn(PATTERNS, settings.pattern)) settings.pattern = 'plus';
for (const key of ['preview', 'sound']) if (typeof settings[key] !== 'boolean') settings[key] = true;

const ui = { board: $('board'), sizes: $('sizes'), patterns: $('patterns') };
const game = { level: 'medium', pattern: 'plus', seed: 0, start: [], lights: [], history: [], par: 0, hints: 0, solved: false, focus: 0, hinted: -1 };
let cells = [];

const watch = createStopwatch((ms) => {
  $('hudTime').textContent = formatClock(ms);
});
pauseWhenHidden(watch, () => !game.solved && game.history.length > 0);

/* ---------- sounds ---------- */

const SOUNDS = {
  off: [{ frequency: 520, slide: 390, ms: 70, type: 'triangle', gain: 0.045 }],
  on: [{ frequency: 640, slide: 820, ms: 70, type: 'triangle', gain: 0.045 }],
  undo: [{ frequency: 520, slide: 380, ms: 60, type: 'triangle', gain: 0.045 }],
  hint: [{ frequency: 880, slide: 1320, ms: 150, type: 'sine', gain: 0.05 }],
  win: [{ frequency: 523, ms: 120 }, { frequency: 659, ms: 120, at: 110 }, { frequency: 784, ms: 120, at: 220 }, { frequency: 1047, ms: 340, at: 330 }]
};
function sound(name) {
  if (settings.sound) playTones(SOUNDS[name]);
}

/* ---------- storage ---------- */

const saveSettings = () => storageSet(SETTINGS_KEY, settings);
const keyOf = () => game.level + '-' + game.pattern;

function readBest() {
  const raw = storageGet(BEST_KEY, {});
  const best = { atPar: Number.isInteger(raw?.atPar) && raw.atPar >= 0 ? raw.atPar : 0, times: {} };
  for (const level of Object.keys(SIZES)) {
    for (const pattern of Object.keys(PATTERNS)) {
      const value = raw?.times?.[level + '-' + pattern];
      if (Number.isInteger(value) && value > 0) best.times[level + '-' + pattern] = value;
    }
  }
  return best;
}
const best = readBest();

function persist() {
  storageSet(SAVE_KEY, {
    version: 1, active: !game.solved && game.history.length > 0, level: game.level, pattern: game.pattern, seed: game.seed,
    start: game.start, lights: game.lights, history: game.history, hints: game.hints, elapsed: Math.round(watch.elapsed()), solved: game.solved
  });
}

/* ---------- board ---------- */

const width = () => SIZES[game.level].size;

function build() {
  const size = width();
  ui.board.style.setProperty('--size', String(size));
  ui.board.replaceChildren();
  cells = [];
  for (let index = 0; index < size * size; index += 1) {
    const cell = createNode('button', 'lt-cell');
    cell.type = 'button';
    cell.dataset.index = String(index);
    cell.tabIndex = -1;
    cell.addEventListener('click', () => tap(index));
    cell.addEventListener('pointerenter', () => showReach(index));
    cell.addEventListener('pointerleave', () => showReach(-1));
    cell.addEventListener('focus', () => showReach(index));
    cells.push(cell);
    ui.board.append(cell);
  }
}

let reachShown = -1;
function showReach(index) {
  reachShown = settings.preview && !game.solved ? index : -1;
  const flipped = new Set(reachShown >= 0 ? reach(width(), game.pattern, reachShown) : []);
  cells.forEach((cell, i) => cell.classList.toggle('reach', flipped.has(i)));
}

function render() {
  const size = width();
  cells.forEach((cell, index) => {
    const on = game.lights[index] === 1;
    cell.classList.toggle('on', on);
    cell.classList.toggle('hinted', index === game.hinted);
    cell.tabIndex = index === game.focus ? 0 : -1;
    cell.setAttribute('aria-label', 'Row ' + (Math.floor(index / size) + 1) + ', column ' + ((index % size) + 1) + ': ' + (on ? 'on' : 'off'));
    cell.setAttribute('aria-pressed', String(on));
    cell.disabled = game.solved;
  });
  ui.board.classList.toggle('solved', game.solved);
  $('hudMoves').textContent = String(game.history.length);
  $('hudPar').textContent = String(game.par);
  $('hudLit').textContent = String(litCount(game.lights));
  $('undoBtn').disabled = !game.history.length || game.solved;
  $('restartBtn').disabled = !game.history.length || game.solved;
  $('hintBtn').disabled = game.solved;
  $('record').textContent = best.atPar + ' at par';
  const time = best.times[keyOf()];
  $('patternHelper').textContent = SIZES[game.level].label + ', ' + PATTERNS[game.pattern].label + ': a press flips ' +
    (game.pattern === 'plus' ? 'the light and the four beside it.' : 'the light and the four at its corners.') +
    ' Best time: ' + (time ? formatClock(time) : '—') + '. Board #' + seedCode(game.seed) + '.';
  showReach(reachShown);
}

/* ---------- play ---------- */

function tap(index) {
  if (game.solved || dialogOpen()) return;
  if (!game.history.length) watch.start();
  game.focus = index;
  const wasOn = game.lights[index];
  game.lights = press(width(), game.pattern, game.lights, index);
  game.history.push(index);
  game.hinted = -1;
  if (isDark(game.lights)) {
    solved();
    return;
  }
  sound(wasOn ? 'off' : 'on');
  vibrate(8);
  render();
  persist();
  setStatus(litCount(game.lights) + ' light(s) on · ' + game.history.length + ' press(es), par ' + game.par + '.', 'info');
}

function undo() {
  if (!game.history.length || game.solved) return;
  const index = game.history.pop();
  game.lights = press(width(), game.pattern, game.lights, index);
  game.focus = index;
  game.hinted = -1;
  sound('undo');
  render();
  persist();
  setStatus('Undone.', 'info');
}

function restart() {
  if (!game.history.length || game.solved) return;
  game.lights = game.start.slice();
  game.history = [];
  game.hinted = -1;
  watch.reset(0);
  render();
  persist();
  setStatus('Back to the start of this board.', 'info');
}

function showHint() {
  if (game.solved) return;
  const plan = solve(width(), game.pattern, game.lights);
  const index = plan.indexOf(1);
  if (index < 0) return;
  game.hints += 1;
  game.hinted = index;
  game.focus = index;
  sound('hint');
  render();
  persist();
  const size = width();
  const left = plan.reduce((sum, v) => sum + v, 0);
  setStatus('Hint: press row ' + (Math.floor(index / size) + 1) + ', column ' + ((index % size) + 1) + '. ' + left + ' press(es) from here.', 'info');
  cells[index].focus();
}

async function solved() {
  game.solved = true;
  game.hinted = -1;
  watch.stop();
  const moves = game.history.length;
  const time = Math.round(watch.elapsed());
  const earned = stars(moves, game.par);
  const counts = !game.hints;
  let record = false;
  if (counts) {
    if (moves <= game.par) best.atPar += 1;
    if (!best.times[keyOf()] || time < best.times[keyOf()]) {
      best.times[keyOf()] = time;
      record = true;
    }
    storageSet(BEST_KEY, best);
  }
  render();
  persist();
  sound('win');
  vibrate([30, 60, 30]);
  const starText = '★'.repeat(earned) + '☆'.repeat(3 - earned);
  setStatus('All dark in ' + moves + ' presses (par ' + game.par + ') ' + starText + (game.hints ? ' — with ' + game.hints + ' hint(s).' : record ? ' — a new best time!' : '.'), 'success');
  await new Promise((resolve) => setTimeout(resolve, 500));
  if (!game.solved || dialogOpen()) return;
  const again = await openDialog({
    title: earned === 3 ? 'Solved at par ★★★' : 'Lights out ' + starText,
    text: moves <= game.par ? 'You found a shortest solution.' : 'A shortest solution needs ' + game.par + ' presses.',
    details: [['Presses', String(moves)], ['Par', String(game.par)], ['Time', formatClock(time)], ['Hints', String(game.hints)]],
    actions: [{ label: 'Close', value: false, kind: 'ghost' }, { label: 'New board', value: true, kind: 'primary' }],
    dismissValue: false
  });
  if (again) newGame();
}

function newGame(level = settings.level, pattern = settings.pattern) {
  const seed = randomSeed();
  const lights = generate(level, pattern, seed);
  Object.assign(game, { level, pattern, seed, start: lights.slice(), lights, history: [], hints: 0, solved: false, focus: 0, hinted: -1 });
  game.par = par(SIZES[level].size, pattern, lights);
  setSegmented(ui.sizes, level);
  setSegmented(ui.patterns, pattern);
  build();
  watch.reset(0);
  render();
  persist();
  setStatus('New ' + SIZES[level].label + ' board, ' + PATTERNS[pattern].label.toLowerCase() + ' pattern: ' + litCount(lights) + ' lights on, par ' + game.par + '. Switch them all off.', 'info');
}

async function requestNew(level = settings.level, pattern = settings.pattern) {
  if (!game.solved && game.history.length) {
    const ok = await openDialog({
      title: 'New board?',
      text: 'The current board is discarded.',
      actions: [{ label: 'Keep playing', value: false, kind: 'ghost' }, { label: 'New board', value: true, kind: 'primary' }],
      dismissValue: false
    });
    if (!ok) {
      setSegmented(ui.sizes, game.level);
      setSegmented(ui.patterns, game.pattern);
      return;
    }
  }
  Object.assign(settings, { level, pattern });
  saveSettings();
  newGame(level, pattern);
}

function moveFocus(dx, dy) {
  const size = width();
  const r = (Math.floor(game.focus / size) + dy + size) % size;
  const c = ((game.focus % size) + dx + size) % size;
  game.focus = r * size + c;
  render();
  cells[game.focus].focus();
}

/* ---------- input ---------- */

document.addEventListener('keydown', (event) => {
  if (dialogOpen() || event.altKey || event.metaKey) return;
  if (event.ctrlKey) {
    if (event.key === 'z' || event.key === 'Z') {
      event.preventDefault();
      undo();
    }
    return;
  }
  if (event.target.closest?.('.segmented, input')) return;
  const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  if (arrows[event.key]) moveFocus(...arrows[event.key]);
  else if ((event.key === ' ' || event.key === 'Enter') && event.target === document.body) tap(game.focus);
  else if (event.key === 'h' || event.key === 'H') showHint();
  else if (event.key === 'n' || event.key === 'N') requestNew();
  else return;
  event.preventDefault();
});

$('undoBtn').addEventListener('click', undo);
$('hintBtn').addEventListener('click', showHint);
$('restartBtn').addEventListener('click', restart);
$('newBtn').addEventListener('click', () => requestNew());
bindSegmented(ui.sizes, (level) => requestNew(level, settings.pattern));
bindSegmented(ui.patterns, (pattern) => requestNew(settings.level, pattern));
for (const [id, key] of [['optPreview', 'preview'], ['optSound', 'sound']]) {
  $(id).checked = settings[key];
  $(id).addEventListener('change', (event) => {
    settings[key] = event.target.checked;
    saveSettings();
    showReach(-1);
  });
}
window.addEventListener('pagehide', persist);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) persist();
});

/* ---------- start ---------- */

function restore() {
  const saved = storageGet(SAVE_KEY, null);
  if (!saved || saved.version !== 1 || !saved.active || !Object.hasOwn(SIZES, saved.level) || !Object.hasOwn(PATTERNS, saved.pattern)) return false;
  const { size } = SIZES[saved.level];
  if (!validLights(saved.start, size) || !validLights(saved.lights, size) || !Array.isArray(saved.history)) return false;
  if (!saved.history.every((index) => Number.isInteger(index) && index >= 0 && index < size * size)) return false;
  // The presses must lead from the start to the lights, and the start must be solvable.
  let check = saved.start;
  for (const index of saved.history) check = press(size, saved.pattern, check, index);
  if (check.join() !== saved.lights.join() || !solve(size, saved.pattern, saved.start) || isDark(saved.lights)) return false;
  Object.assign(game, {
    level: saved.level, pattern: saved.pattern, seed: Number.isInteger(saved.seed) ? saved.seed >>> 0 : 0, start: saved.start.slice(),
    lights: saved.lights.slice(), history: saved.history.slice(), hints: Number.isInteger(saved.hints) && saved.hints >= 0 ? saved.hints : 0,
    solved: false, focus: 0, hinted: -1
  });
  game.par = par(size, game.pattern, game.start);
  Object.assign(settings, { level: game.level, pattern: game.pattern });
  setSegmented(ui.sizes, game.level);
  setSegmented(ui.patterns, game.pattern);
  build();
  watch.reset(Math.max(0, Number(saved.elapsed) || 0));
  watch.start();
  render();
  setStatus('Welcome back — your board is restored.', 'info');
  return true;
}

setSegmented(ui.sizes, settings.level);
setSegmented(ui.patterns, settings.pattern);
if (!restore()) newGame();
initPage();
