// Nonogram: DOM wiring. Rules, the generator and the solver live in core.js.
import {
  CROSS, EMPTY, FILL, SIZES, decodeMarks, encodeMarks, generatePuzzle, hint, isSolved, lineStates, wrongMarks
} from './core.js';
import { formatClock, randomSeed, seedCode } from '../../../shared/kit.js';
import {
  bindSegmented, createNode, createStopwatch, dialogOpen, getSegmented, initPage, openDialog, pauseWhenHidden, playTones, setSegmented,
  setStatus, storageGet, storageSet, vibrate
} from '../../../shared/game.js';

const SAVE_KEY = 'games.nonogram.save';
const SETTINGS_KEY = 'games.nonogram.settings';
const BEST_KEY = 'games.nonogram.best';
const $ = (id) => document.getElementById(id);

const storedSettings = storageGet(SETTINGS_KEY, {});
const settings = {
  level: 'hard', tool: 'fill', autoCross: true, mistakes: false, sound: true,
  ...(storedSettings && typeof storedSettings === 'object' ? storedSettings : {})
};
if (!Object.hasOwn(SIZES, settings.level)) settings.level = 'hard';
if (!['fill', 'cross'].includes(settings.tool)) settings.tool = 'fill';
for (const key of ['autoCross', 'mistakes', 'sound']) if (typeof settings[key] !== 'boolean') settings[key] = key !== 'mistakes';

const ui = { board: $('board'), levels: $('levels'), tools: $('tools') };
const game = { puzzle: null, marks: [], history: [], hints: 0, solved: false, focus: 0, hinted: -1 };
let cells = [];
let rowClues = [];
let colClues = [];

const watch = createStopwatch((ms) => {
  $('hudTime').textContent = formatClock(ms);
});
pauseWhenHidden(watch, () => game.puzzle && !game.solved && game.marks.some(Boolean));

/* ---------- sounds ---------- */

const SOUNDS = {
  fill: [{ frequency: 600, slide: 700, ms: 40, type: 'triangle', gain: 0.045 }],
  cross: [{ frequency: 420, slide: 360, ms: 40, type: 'square', gain: 0.018 }],
  clear: [{ frequency: 380, slide: 280, ms: 50, type: 'triangle', gain: 0.035 }],
  line: [{ frequency: 784, ms: 70, type: 'triangle', gain: 0.05 }, { frequency: 1047, ms: 120, at: 70, type: 'triangle', gain: 0.05 }],
  wrong: [{ frequency: 220, ms: 90, type: 'square', gain: 0.03 }, { frequency: 185, ms: 150, at: 95, type: 'square', gain: 0.03 }],
  undo: [{ frequency: 520, slide: 380, ms: 60, type: 'triangle', gain: 0.045 }],
  hint: [{ frequency: 880, slide: 1320, ms: 150, type: 'sine', gain: 0.05 }],
  win: [{ frequency: 523, ms: 120 }, { frequency: 659, ms: 120, at: 110 }, { frequency: 784, ms: 120, at: 220 }, { frequency: 1047, ms: 340, at: 330 }]
};
function sound(name) {
  if (settings.sound) playTones(SOUNDS[name]);
}

/* ---------- storage ---------- */

const saveSettings = () => storageSet(SETTINGS_KEY, settings);

function readBest() {
  const raw = storageGet(BEST_KEY, {});
  return Object.fromEntries(Object.keys(SIZES).map((level) => [level, Number.isInteger(raw?.[level]) && raw[level] > 0 ? raw[level] : 0]));
}
const best = readBest();

function persist() {
  if (!game.puzzle) return;
  storageSet(SAVE_KEY, {
    version: 1,
    active: !game.solved && game.marks.some(Boolean),
    level: game.puzzle.level,
    seed: game.puzzle.seed,
    marks: encodeMarks(game.marks),
    elapsed: Math.round(watch.elapsed()),
    hints: game.hints,
    solved: game.solved
  });
}

/* ---------- board ---------- */

function buildBoard() {
  const { size, rows, cols } = game.puzzle;
  const widest = Math.max(1, ...rows.map((runs) => runs.length));
  ui.board.style.setProperty('--n', String(size));
  ui.board.style.setProperty('--clue', String(Math.max(1.6, widest * 0.72 + 0.5)));
  ui.board.replaceChildren(createNode('div', 'ng-corner'));
  cells = [];
  rowClues = [];
  colClues = [];
  for (let c = 0; c < size; c += 1) {
    const node = createNode('div', 'ng-clue col');
    for (const run of cols[c].length ? cols[c] : [0]) node.append(createNode('span', '', String(run)));
    node.setAttribute('aria-label', 'Column ' + (c + 1) + ': ' + (cols[c].join(', ') || '0'));
    colClues.push(node);
    ui.board.append(node);
  }
  for (let r = 0; r < size; r += 1) {
    const node = createNode('div', 'ng-clue row');
    for (const run of rows[r].length ? rows[r] : [0]) node.append(createNode('span', '', String(run)));
    node.setAttribute('aria-label', 'Row ' + (r + 1) + ': ' + (rows[r].join(', ') || '0'));
    rowClues.push(node);
    ui.board.append(node);
    for (let c = 0; c < size; c += 1) {
      const index = r * size + c;
      const cell = createNode('button', 'ng-cell' + (c % 5 === 4 && c < size - 1 ? ' edge-r' : '') + (r % 5 === 4 && r < size - 1 ? ' edge-b' : ''));
      cell.type = 'button';
      cell.dataset.index = String(index);
      cell.tabIndex = -1;
      cells.push(cell);
      ui.board.append(cell);
    }
  }
}

const MARK_NAMES = ['empty', 'filled', 'crossed'];

function render() {
  const { puzzle, marks } = game;
  const { size } = puzzle;
  const lines = lineStates(puzzle, marks);
  const wrong = settings.mistakes && !game.solved ? new Set(wrongMarks(puzzle, marks).filter((index) => marks[index] === FILL)) : new Set();
  const focusRow = Math.floor(game.focus / size);
  const focusCol = game.focus % size;
  cells.forEach((cell, index) => {
    const r = Math.floor(index / size);
    const c = index % size;
    cell.dataset.mark = String(marks[index]);
    cell.classList.toggle('peer', !game.solved && (r === focusRow || c === focusCol) && index !== game.focus);
    cell.classList.toggle('wrong', wrong.has(index));
    cell.classList.toggle('hinted', index === game.hinted);
    cell.tabIndex = index === game.focus ? 0 : -1;
    cell.setAttribute('aria-label', 'Row ' + (r + 1) + ', column ' + (c + 1) + ': ' + MARK_NAMES[marks[index]]);
  });
  rowClues.forEach((node, r) => {
    node.classList.toggle('done', lines.rows[r]);
    node.classList.toggle('peer', !game.solved && r === focusRow);
  });
  colClues.forEach((node, c) => {
    node.classList.toggle('done', lines.cols[c]);
    node.classList.toggle('peer', !game.solved && c === focusCol);
  });
  ui.board.classList.toggle('solved', game.solved);
  const need = puzzle.solution.filter((cell) => cell === FILL).length;
  $('hudSize').textContent = size + '×' + size;
  $('hudFilled').textContent = marks.filter((mark) => mark === FILL).length + '/' + need;
  $('hudBest').textContent = best[puzzle.level] ? formatClock(best[puzzle.level]) : '—';
  $('puzzleCode').textContent = '#' + seedCode(puzzle.seed);
  $('undoBtn').disabled = !game.history.length || game.solved;
  $('hintBtn').disabled = game.solved;
  return lines;
}

/* ---------- marking ---------- */

/** Applies changes [[index, mark]…] as one undo step; then auto-crosses, checks and answers. */
function commit(changes, { hinted = false } = {}) {
  if (game.solved) return;
  const step = [];
  const before = lineStates(game.puzzle, game.marks);
  for (const [index, mark] of changes) {
    if (game.marks[index] === mark) continue;
    step.push([index, game.marks[index]]);
    game.marks[index] = mark;
  }
  if (!step.length) return;
  if (!watch.running) watch.start();
  const after = lineStates(game.puzzle, game.marks);
  if (settings.autoCross) autoCross(before, after, step);
  game.history.push(step);
  game.hinted = -1;
  if (isSolved(game.puzzle, game.marks)) {
    solved();
    return;
  }
  render();
  persist();
  const newLine = after.rows.some((done, r) => done && !before.rows[r]) || after.cols.some((done, c) => done && !before.cols[c]);
  const lastMark = changes[changes.length - 1][1];
  if (settings.mistakes && step.some(([index]) => game.marks[index] === FILL && game.puzzle.solution[index] !== FILL)) {
    sound('wrong');
    vibrate(40);
    setStatus('That cell is not part of the picture (Show mistakes is on).', 'warning');
  } else if (!hinted) {
    sound(newLine ? 'line' : lastMark === FILL ? 'fill' : lastMark === CROSS ? 'cross' : 'clear');
  }
}

/** Lines that just matched their clue get crosses in their empty cells. */
function autoCross(before, after, step) {
  const { size } = game.puzzle;
  const cross = (index) => {
    if (game.marks[index] !== EMPTY) return;
    step.push([index, EMPTY]);
    game.marks[index] = CROSS;
  };
  after.rows.forEach((done, r) => {
    if (done && !before.rows[r]) for (let c = 0; c < size; c += 1) cross(r * size + c);
  });
  after.cols.forEach((done, c) => {
    if (done && !before.cols[c]) for (let r = 0; r < size; r += 1) cross(r * size + c);
  });
}

function undo() {
  const step = game.history.pop();
  if (!step || game.solved) return;
  for (let i = step.length - 1; i >= 0; i -= 1) game.marks[step[i][0]] = step[i][1];
  game.hinted = -1;
  sound('undo');
  render();
  persist();
  setStatus('Undone.', 'info');
}

function showHint() {
  if (game.solved) return;
  const found = hint(game.puzzle, game.marks);
  if (!found) return;
  game.hints += 1;
  game.focus = found.index;
  const { size } = game.puzzle;
  const where = 'row ' + (Math.floor(found.index / size) + 1) + ', column ' + ((found.index % size) + 1);
  sound('hint');
  if (found.type === 'wrong') {
    const mark = game.marks[found.index];
    commit([[found.index, EMPTY]], { hinted: true });
    setStatus('Hint: the ' + (mark === FILL ? 'fill' : 'cross') + ' at ' + where + ' was wrong — cleared.', 'warning');
  } else {
    commit([[found.index, found.type === 'fill' ? FILL : CROSS]], { hinted: true });
    if (!game.solved) setStatus('Hint: ' + where + ' is ' + (found.type === 'fill' ? 'filled' : 'empty') + '.', 'info');
  }
  if (!game.solved) {
    game.hinted = found.index;
    render();
    persist();
  }
}

async function solved() {
  game.solved = true;
  game.hinted = -1;
  watch.stop();
  const time = Math.round(watch.elapsed());
  const level = game.puzzle.level;
  const record = !game.hints && (!best[level] || time < best[level]);
  if (record) {
    best[level] = time;
    storageSet(BEST_KEY, best);
  }
  render();
  persist();
  sound('win');
  vibrate([30, 60, 30]);
  setStatus('Picture complete in ' + formatClock(time) + (game.hints ? ' with ' + game.hints + ' hint(s).' : record ? ' — a new best time!' : '.'), 'success');
  await new Promise((resolve) => setTimeout(resolve, 700));
  if (!game.solved || dialogOpen()) return;
  const again = await openDialog({
    title: record ? 'New best time' : 'Picture complete',
    text: 'Every row and column matches its numbers.',
    details: [['Time', formatClock(time)], ['Size', game.puzzle.size + '×' + game.puzzle.size], ['Hints', String(game.hints)], ['Best', best[level] ? formatClock(best[level]) : '—']],
    actions: [{ label: 'Close', value: false, kind: 'ghost' }, { label: 'New puzzle', value: true, kind: 'primary' }],
    dismissValue: false
  });
  if (again) startPuzzle(getSegmented(ui.levels));
}

/* ---------- strokes: press, drag along a line, release ---------- */

const stroke = { active: false, pointer: -1, origin: -1, from: EMPTY, value: EMPTY, axis: null, last: -1 };

function cellAt(x, y) {
  const node = document.elementFromPoint(x, y)?.closest?.('.ng-cell');
  return node && ui.board.contains(node) ? Number(node.dataset.index) : -1;
}

/** The cells a stroke covers: from its origin to `index`, kept on the origin's row or column. */
function strokeCells(index) {
  const { size } = game.puzzle;
  const [or, oc] = [Math.floor(stroke.origin / size), stroke.origin % size];
  const [r, c] = [Math.floor(index / size), index % size];
  if (!stroke.axis && index !== stroke.origin) stroke.axis = Math.abs(c - oc) >= Math.abs(r - or) ? 'row' : 'col';
  const list = [stroke.origin];
  if (stroke.axis === 'row') for (let cc = Math.min(c, oc); cc <= Math.max(c, oc); cc += 1) list.push(or * size + cc);
  if (stroke.axis === 'col') for (let rr = Math.min(r, or); rr <= Math.max(r, or); rr += 1) list.push(rr * size + oc);
  return list;
}

/** A stroke paints over empty cells, or clears cells marked like its first cell. */
function paint(index) {
  const changes = [];
  for (const cell of strokeCells(index)) {
    const mark = game.marks[cell];
    if (cell === stroke.origin || (stroke.value === EMPTY ? mark === stroke.from : mark === EMPTY)) changes.push([cell, stroke.value]);
  }
  return changes;
}

let pending = []; // the current stroke, shown live, committed on release
function showStroke(index) {
  for (const [cell] of pending) cells[cell].dataset.mark = String(game.marks[cell]);
  pending = paint(index);
  for (const [cell, mark] of pending) cells[cell].dataset.mark = String(mark);
}

ui.board.addEventListener('pointerdown', (event) => {
  const index = event.target.closest?.('.ng-cell') ? Number(event.target.closest('.ng-cell').dataset.index) : -1;
  if (index < 0 || game.solved || dialogOpen() || (event.pointerType === 'mouse' && event.button > 2)) return;
  event.preventDefault();
  const tool = event.button === 2 ? CROSS : settings.tool === 'cross' ? CROSS : FILL;
  Object.assign(stroke, { active: true, pointer: event.pointerId, origin: index, from: game.marks[index], axis: null, last: index });
  stroke.value = game.marks[index] === tool ? EMPTY : tool;
  game.focus = index;
  try {
    ui.board.setPointerCapture(event.pointerId);
  } catch {
    // Synthetic pointers cannot be captured.
  }
  pending = [];
  showStroke(index);
});
ui.board.addEventListener('pointermove', (event) => {
  if (!stroke.active || event.pointerId !== stroke.pointer) return;
  const index = cellAt(event.clientX, event.clientY);
  if (index < 0 || index === stroke.last) return;
  stroke.last = index;
  showStroke(index);
});
function endStroke(event) {
  if (!stroke.active || event.pointerId !== stroke.pointer) return;
  stroke.active = false;
  const changes = pending;
  pending = [];
  for (const [cell] of changes) cells[cell].dataset.mark = String(game.marks[cell]);
  commit(changes);
  render();
}
ui.board.addEventListener('pointerup', endStroke);
ui.board.addEventListener('pointercancel', endStroke);
ui.board.addEventListener('contextmenu', (event) => event.preventDefault());
// Keyboard "clicks" (Enter / Space on a focused cell) have detail 0; pointer clicks were handled above.
ui.board.addEventListener('click', (event) => {
  const cell = event.target.closest?.('.ng-cell');
  if (cell && event.detail === 0) markFocused(settings.tool === 'cross' ? CROSS : FILL, Number(cell.dataset.index));
});

function markFocused(tool, index = game.focus) {
  if (game.solved) return;
  game.focus = index;
  commit([[index, game.marks[index] === tool ? EMPTY : tool]]);
  render();
}

function moveFocus(dx, dy) {
  const { size } = game.puzzle;
  const r = (Math.floor(game.focus / size) + dy + size) % size;
  const c = ((game.focus % size) + dx + size) % size;
  game.focus = r * size + c;
  render();
  cells[game.focus].focus();
}

/* ---------- games ---------- */

function startPuzzle(level, seed = randomSeed(), saved = null) {
  game.puzzle = generatePuzzle(level, seed);
  const { size } = game.puzzle;
  game.marks = (saved && decodeMarks(saved.marks, size)) || new Array(size * size).fill(EMPTY);
  game.history = [];
  game.hints = saved && Number.isInteger(saved.hints) && saved.hints >= 0 ? saved.hints : 0;
  game.solved = Boolean(saved?.solved) && isSolved(game.puzzle, game.marks);
  game.focus = 0;
  game.hinted = -1;
  settings.level = level;
  saveSettings();
  setSegmented(ui.levels, level);
  buildBoard();
  watch.reset(saved ? Math.max(0, Number(saved.elapsed) || 0) : 0);
  if (saved && !game.solved && game.marks.some(Boolean)) watch.start();
  render();
  persist();
  if (saved) setStatus('Welcome back — your ' + size + '×' + size + ' picture is restored.', 'info');
  else setStatus('New ' + size + '×' + size + ' picture. Fill the cells the numbers ask for; drag to mark many at once.', 'info');
}

async function requestNew(level) {
  if (game.puzzle && !game.solved && game.marks.some(Boolean)) {
    const ok = await openDialog({
      title: 'New puzzle?',
      text: 'The current picture and its time are discarded.',
      actions: [{ label: 'Keep playing', value: false, kind: 'ghost' }, { label: 'New puzzle', value: true, kind: 'primary' }],
      dismissValue: false
    });
    if (!ok) {
      setSegmented(ui.levels, game.puzzle.level);
      return;
    }
  }
  startPuzzle(level);
}

/* ---------- controls ---------- */

setSegmented(ui.tools, settings.tool);
bindSegmented(ui.tools, (tool) => {
  settings.tool = tool;
  saveSettings();
  setStatus(tool === 'fill' ? 'Fill: tap or drag to fill cells.' : 'Cross: tap or drag to mark cells you know are empty.', 'info');
});
bindSegmented(ui.levels, (level) => requestNew(level));
$('newBtn').addEventListener('click', () => requestNew(getSegmented(ui.levels)));
$('undoBtn').addEventListener('click', undo);
$('hintBtn').addEventListener('click', showHint);
for (const [id, key] of [['optAutoCross', 'autoCross'], ['optMistakes', 'mistakes'], ['optSound', 'sound']]) {
  $(id).checked = settings[key];
  $(id).addEventListener('change', (event) => {
    settings[key] = event.target.checked;
    saveSettings();
    if (key === 'mistakes') render();
  });
}

document.addEventListener('keydown', (event) => {
  if (!game.puzzle || dialogOpen() || event.altKey || event.metaKey) return;
  if (event.ctrlKey) {
    if (event.key === 'z' || event.key === 'Z') {
      event.preventDefault();
      undo();
    }
    return;
  }
  if (event.target.closest?.('.segmented, input')) return;
  const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  const onCell = event.target.closest?.('.ng-cell');
  if (arrows[event.key]) moveFocus(...arrows[event.key]);
  else if (event.key === 'f' || event.key === 'F' || ((event.key === ' ' || event.key === 'Enter') && !onCell && event.target === document.body)) markFocused(FILL);
  else if (event.key === 'x' || event.key === 'X') markFocused(CROSS);
  else if (event.key === 'h' || event.key === 'H') showHint();
  else return;
  event.preventDefault();
});
window.addEventListener('pagehide', persist);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) persist();
});

/* ---------- start ---------- */

const saved = storageGet(SAVE_KEY, null);
let restored = false;
if (saved && saved.version === 1 && saved.active && Object.hasOwn(SIZES, saved.level) && Number.isInteger(saved.seed) && saved.seed >= 0) {
  startPuzzle(saved.level, saved.seed >>> 0, saved);
  restored = true;
}
if (!restored) startPuzzle(settings.level);
initPage();
