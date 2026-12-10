// Crossnumber: DOM wiring. Rules and the generator live in core.js.
import { LEVELS, evaluate, generatePuzzle, initialEntries, wrongCells } from './core.js';
import { formatClock, randomSeed, seedCode } from '../../../shared/kit.js';
import {
  bindSegmented, createNode, createStopwatch, dialogOpen, getSegmented, initPage, openDialog, pauseWhenHidden, setSegmented,
  setStatus, storageGet, storageSet, vibrate
} from '../../../shared/game.js';

const SAVE_KEY = 'games.crossnumber.save';
const BEST_KEY = 'games.crossnumber.best';
const $ = (id) => document.getElementById(id);

const ui = {
  board: $('board'),
  levels: $('levels'),
  keypad: $('keypad'),
  time: $('hudTime'),
  level: $('hudLevel'),
  left: $('hudLeft'),
  best: $('hudBest'),
  code: $('puzzleCode')
};

const game = {
  puzzle: null,
  entries: [],
  hints: new Set(),
  marked: new Set(), // wrong cells shown by Check
  history: [],
  selected: -1,
  solved: false
};
let cells = [];
let rowSums = [];
let colSums = [];

const watch = createStopwatch((ms) => {
  ui.time.textContent = formatClock(ms);
});
pauseWhenHidden(watch, () => game.puzzle && !game.solved);

/* ---------- game state ---------- */

function persist() {
  if (!game.puzzle) return;
  storageSet(SAVE_KEY, {
    active: !game.solved,
    level: game.puzzle.level,
    seed: game.puzzle.seed,
    entries: game.entries,
    hints: [...game.hints],
    elapsed: Math.round(watch.elapsed()),
    solved: game.solved
  });
}

function startPuzzle(level, seed = randomSeed(), saved = null) {
  game.puzzle = generatePuzzle(level, seed);
  game.entries = initialEntries(game.puzzle);
  game.hints = new Set();
  game.marked = new Set();
  game.history = [];
  game.solved = false;
  if (saved && Array.isArray(saved.entries) && saved.entries.length === game.entries.length) {
    game.entries = game.entries.map((value, index) => (game.puzzle.given[index] ? value : clampDigit(saved.entries[index])));
    game.hints = new Set((saved.hints ?? []).filter((index) => !game.puzzle.given[index]));
    game.solved = Boolean(saved.solved);
  }
  setSegmented(ui.levels, level);
  buildBoard();
  game.selected = game.puzzle.given.indexOf(false);
  watch.reset(saved ? Math.max(0, Number(saved.elapsed) || 0) : 0);
  render();
  if (!game.solved) watch.start();
  persist();
  const info = LEVELS[level];
  if (saved) setStatus(game.solved ? 'This puzzle is solved. Start a new one when you are ready.' : 'Welcome back — your ' + info.size + '×' + info.size + ' puzzle is restored.', game.solved ? 'success' : 'info');
  else setStatus('New ' + info.label.toLowerCase() + ' puzzle: ' + info.size + '×' + info.size + ', ' + evaluate(game.puzzle, game.entries).open + ' empty cells. Make every row and column hit its target.', 'info');
}

const clampDigit = (value) => (Number.isInteger(value) && value >= 1 && value <= 9 ? value : 0);

/* ---------- board ---------- */

function buildBoard() {
  const { size } = game.puzzle;
  ui.board.replaceChildren();
  ui.board.style.setProperty('--n', String(size + 1));
  cells = [];
  rowSums = [];
  colSums = [];
  for (let row = 0; row <= size; row += 1) {
    for (let col = 0; col <= size; col += 1) {
      if (row < size && col < size) {
        const index = row * size + col;
        const cell = createNode('button', 'cell');
        cell.type = 'button';
        cell.dataset.index = String(index);
        cell.addEventListener('click', () => select(index));
        cells.push(cell);
        ui.board.append(cell);
      } else if (row < size || col < size) {
        const sum = createNode('div', 'sum');
        sum.append(createNode('span', 'sum-target'), createNode('span', 'sum-now'));
        (col === size ? rowSums : colSums).push(sum);
        ui.board.append(sum);
      } else {
        ui.board.append(createNode('div', 'corner', 'Σ'));
      }
    }
  }
}

function render() {
  const { puzzle, entries } = game;
  const { size } = puzzle;
  const result = evaluate(puzzle, entries);
  const selectedRow = game.selected >= 0 ? Math.floor(game.selected / size) : -1;
  const selectedCol = game.selected >= 0 ? game.selected % size : -1;
  cells.forEach((cell, index) => {
    const value = entries[index];
    const given = puzzle.given[index];
    const row = Math.floor(index / size);
    const col = index % size;
    cell.textContent = value ? String(value) : '';
    cell.className = 'cell' + (given ? ' given' : ' open') + (index === game.selected ? ' selected' : '') +
      (row === selectedRow || col === selectedCol ? ' peer' : '') + (game.hints.has(index) ? ' hinted' : '') +
      (game.marked.has(index) ? ' wrong' : '') + (game.solved ? ' solved' : '');
    cell.setAttribute('aria-label', 'Row ' + (row + 1) + ', column ' + (col + 1) + ', ' + (value ? value : 'empty') + (given ? ', given' : ''));
    cell.setAttribute('aria-pressed', String(index === game.selected));
  });
  const paint = (node, line, label) => {
    node.className = 'sum ' + line.state;
    node.children[0].textContent = String(line.target);
    node.children[1].textContent = line.complete || line.sum > 0 ? 'Σ ' + line.sum : '';
    node.setAttribute('aria-label', label + ' target ' + line.target + ', now ' + line.sum);
  };
  result.rows.forEach((line, i) => paint(rowSums[i], line, 'Row ' + (i + 1)));
  result.cols.forEach((line, i) => paint(colSums[i], line, 'Column ' + (i + 1)));
  const info = LEVELS[puzzle.level];
  ui.level.textContent = info.size + '×' + info.size;
  ui.left.textContent = String(result.open);
  const best = storageGet(BEST_KEY, {})[puzzle.level];
  ui.best.textContent = best ? formatClock(best) : '—';
  ui.code.textContent = '#' + seedCode(puzzle.seed);
  const editable = game.selected >= 0 && !puzzle.given[game.selected] && !game.solved;
  for (const key of ui.keypad.querySelectorAll('.key')) key.disabled = !editable;
  $('eraseBtn').disabled = !editable || !entries[game.selected];
  $('undoBtn').disabled = !game.history.length || game.solved;
  $('hintBtn').disabled = game.solved;
  $('checkBtn').disabled = game.solved;
  return result;
}

/* ---------- actions ---------- */

function select(index) {
  game.selected = index;
  render();
}

function setCell(index, value, { hint = false } = {}) {
  if (game.solved || index < 0 || game.puzzle.given[index]) return false;
  const before = game.entries[index];
  if (before === value && !hint) return false;
  game.history.push({ index, value: before, hinted: game.hints.has(index) });
  game.entries[index] = value;
  game.marked.delete(index);
  if (hint) game.hints.add(index);
  else game.hints.delete(index);
  const result = render();
  persist();
  if (result.solved) onSolved();
  return true;
}

function enterDigit(digit) {
  if (game.selected < 0 || game.puzzle.given[game.selected]) {
    setStatus('Pick an empty cell first — given digits cannot be changed.', 'warning');
    return;
  }
  if (setCell(game.selected, digit)) {
    vibrate(8);
    const result = evaluate(game.puzzle, game.entries);
    if (!result.solved && result.open === 0) setStatus('The grid is full, but some sums are off. Red targets show where.', 'warning');
    else if (!result.solved) setStatus(result.open + ' cell(s) left.', 'info');
  }
}

function erase() {
  if (game.selected >= 0 && game.entries[game.selected]) setCell(game.selected, 0);
}

function undo() {
  const step = game.history.pop();
  if (!step || game.solved) return;
  game.entries[step.index] = step.value;
  if (step.hinted) game.hints.add(step.index);
  else game.hints.delete(step.index);
  game.marked.delete(step.index);
  game.selected = step.index;
  render();
  persist();
  setStatus('Undone.', 'info');
}

function hint() {
  if (game.solved) return;
  const { puzzle, entries } = game;
  const wrong = (index) => !puzzle.given[index] && entries[index] !== puzzle.solution[index];
  const target = wrong(game.selected) ? game.selected : entries.findIndex((_, index) => wrong(index));
  if (target < 0) return;
  game.selected = target;
  setCell(target, puzzle.solution[target], { hint: true });
  if (!game.solved) setStatus('Hint: row ' + (Math.floor(target / puzzle.size) + 1) + ', column ' + (target % puzzle.size + 1) + ' is ' + puzzle.solution[target] + '.', 'info');
}

function check() {
  const wrong = wrongCells(game.puzzle, game.entries);
  game.marked = new Set(wrong);
  const open = evaluate(game.puzzle, game.entries).open;
  render();
  if (wrong.length) setStatus(wrong.length + ' digit(s) are wrong — marked in red. ' + (open ? open + ' cell(s) still empty.' : ''), 'error');
  else if (open) setStatus('No mistakes so far. ' + open + ' cell(s) left.', 'success');
}

async function onSolved() {
  game.solved = true;
  game.marked.clear();
  watch.stop();
  const time = watch.elapsed();
  const level = game.puzzle.level;
  const best = storageGet(BEST_KEY, {});
  const record = !game.hints.size && (!best[level] || time < best[level]);
  if (record) {
    best[level] = Math.round(time);
    storageSet(BEST_KEY, best);
  }
  render();
  persist();
  vibrate([30, 60, 30]);
  setStatus('Solved in ' + formatClock(time) + (game.hints.size ? ' with ' + game.hints.size + ' hint(s).' : record ? ' — a new best time!' : '.'), 'success');
  const again = await openDialog({
    title: record ? 'New best time' : 'Solved',
    text: 'Every row and column hits its target.',
    details: [['Time', formatClock(time)], ['Level', LEVELS[level].label], ['Hints', String(game.hints.size)], ['Best', best[level] ? formatClock(best[level]) : '—']],
    actions: [{ label: 'Close', value: false, kind: 'ghost' }, { label: 'New puzzle', value: true, kind: 'primary' }],
    dismissValue: false
  });
  if (again) startPuzzle(getSegmented(ui.levels));
}

async function requestNew(level) {
  const touched = game.puzzle && !game.solved && game.entries.some((value, index) => !game.puzzle.given[index] && value);
  if (touched) {
    const ok = await openDialog({
      title: 'New puzzle?',
      text: 'The current puzzle and its time are discarded.',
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

function moveSelection(dx, dy) {
  const { size } = game.puzzle;
  const current = game.selected < 0 ? 0 : game.selected;
  const row = (Math.floor(current / size) + dy + size) % size;
  const col = ((current % size) + dx + size) % size;
  select(row * size + col);
  cells[game.selected]?.focus();
}

/* ---------- events ---------- */

ui.keypad.addEventListener('click', (event) => {
  const key = event.target.closest('[data-key]');
  if (key) enterDigit(Number(key.dataset.key));
});
$('eraseBtn').addEventListener('click', erase);
$('undoBtn').addEventListener('click', undo);
$('hintBtn').addEventListener('click', hint);
$('checkBtn').addEventListener('click', check);
$('newBtn').addEventListener('click', () => requestNew(getSegmented(ui.levels)));
bindSegmented(ui.levels, (level) => requestNew(level));

document.addEventListener('keydown', (event) => {
  if (!game.puzzle || dialogOpen() || event.altKey || event.metaKey) return;
  if (event.ctrlKey) {
    if (event.key === 'z' || event.key === 'Z') {
      event.preventDefault();
      undo();
    }
    return;
  }
  if (event.target.closest?.('.segmented')) return;
  const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  if (/^[1-9]$/.test(event.key)) enterDigit(Number(event.key));
  else if (['Backspace', 'Delete', '0'].includes(event.key)) erase();
  else if (arrows[event.key]) moveSelection(...arrows[event.key]);
  else if (event.key === 'h' || event.key === 'H') hint();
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
if (saved && LEVELS[saved.level] && Number.isInteger(saved.seed)) {
  try {
    startPuzzle(saved.level, saved.seed >>> 0, saved);
    restored = true;
  } catch {
    restored = false;
  }
}
if (!restored) startPuzzle('medium');
initPage();
