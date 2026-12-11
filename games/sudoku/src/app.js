// Sudoku: DOM wiring. Rules, solver and generator live in core.js.
import { LEVELS, PEERS, boxOf, candidates, colOf, conflicts, digitCounts, generatePuzzle, hasNote, isSolved, rowOf, toggleNote } from './core.js';
import { formatClock, randomSeed, seedCode } from '../../../shared/kit.js';
import {
  bindSegmented, createNode, createStopwatch, dialogOpen, getSegmented, initPage, openDialog, pauseWhenHidden, playTones, setSegmented,
  setStatus, storageGet, storageSet, vibrate
} from '../../../shared/game.js';

const SAVE_KEY = 'games.sudoku.save';
const SETTINGS_KEY = 'games.sudoku.settings';
const BEST_KEY = 'games.sudoku.best';
const $ = (id) => document.getElementById(id);

const settings = { showMistakes: true, highlightSame: true, autoNotes: true, sound: true, ...storageGet(SETTINGS_KEY, {}) };
const ui = { board: $('board'), keypad: $('keypad'), levels: $('levels'), notes: $('notesBtn') };
const game = {
  puzzle: null,
  values: [],
  notes: [],
  marked: new Set(), // wrong cells revealed by Check
  hints: new Set(),
  history: [],
  mistakes: 0,
  selected: 40,
  notesMode: false,
  solved: false
};
const cells = [];

const watch = createStopwatch((ms) => {
  $('hudTime').textContent = formatClock(ms);
});
pauseWhenHidden(watch, () => game.puzzle && !game.solved);

/* ---------- sounds (synthesized, see playTones) ---------- */

const SOUNDS = {
  place: [{ frequency: 660, slide: 520, ms: 60, type: 'triangle', gain: 0.07 }],
  note: [{ frequency: 1250, ms: 35, type: 'triangle', gain: 0.035 }],
  erase: [{ frequency: 440, slide: 300, ms: 70, type: 'triangle', gain: 0.05 }],
  undo: [{ frequency: 520, slide: 380, ms: 60, type: 'triangle', gain: 0.045 }, { frequency: 380, slide: 300, ms: 50, at: 55, type: 'triangle', gain: 0.035 }],
  wrong: [{ frequency: 220, ms: 90, type: 'square', gain: 0.03 }, { frequency: 185, ms: 150, at: 95, type: 'square', gain: 0.03 }],
  unit: [{ frequency: 784, ms: 70, type: 'triangle', gain: 0.06 }, { frequency: 1047, ms: 130, at: 70, type: 'triangle', gain: 0.06 }],
  hint: [{ frequency: 880, slide: 1320, ms: 150, type: 'sine', gain: 0.05 }],
  checkOk: [{ frequency: 660, ms: 80, type: 'triangle', gain: 0.06 }, { frequency: 880, ms: 130, at: 85, type: 'triangle', gain: 0.06 }],
  toggle: [{ frequency: 900, ms: 30, type: 'triangle', gain: 0.035 }],
  start: [{ frequency: 523, ms: 70, type: 'triangle', gain: 0.05 }, { frequency: 659, ms: 90, at: 75, type: 'triangle', gain: 0.05 }],
  win: [{ frequency: 523, ms: 120 }, { frequency: 659, ms: 120, at: 110 }, { frequency: 784, ms: 120, at: 220 }, { frequency: 1047, ms: 340, at: 330 }]
};

function sound(name) {
  if (settings.sound) playTones(SOUNDS[name]);
}

/** True when placing at `index` just finished its row, column or box with correct digits. */
function completesUnit(index) {
  const { solution } = game.puzzle;
  const done = (test) => game.values.every((value, i) => !test(i) || value === solution[i]);
  return done((i) => rowOf(i) === rowOf(index)) || done((i) => colOf(i) === colOf(index)) || done((i) => boxOf(i) === boxOf(index));
}

/* ---------- board ---------- */

function buildBoard() {
  for (let index = 0; index < 81; index += 1) {
    const cell = createNode('button', 'cell');
    cell.type = 'button';
    cell.dataset.index = String(index);
    const value = createNode('span', 'v');
    const notes = createNode('span', 'notes');
    for (let digit = 1; digit <= 9; digit += 1) notes.append(createNode('span', 'n'));
    cell.append(value, notes);
    cell.addEventListener('click', () => select(index));
    cells.push(cell);
    ui.board.append(cell);
  }
}

const isWrong = (index) => game.values[index] && game.values[index] !== game.puzzle.solution[index];

function render() {
  const { puzzle, values, notes, selected } = game;
  const clash = conflicts(values);
  const selectedValue = values[selected];
  cells.forEach((cell, index) => {
    const given = puzzle.givens[index] !== 0;
    const value = values[index];
    const peer = rowOf(index) === rowOf(selected) || colOf(index) === colOf(selected) || boxOf(index) === boxOf(selected);
    const wrong = !given && isWrong(index) && (settings.showMistakes || game.marked.has(index));
    cell.className = 'cell' +
      (colOf(index) % 3 === 2 && colOf(index) < 8 ? ' edge-r' : '') + (rowOf(index) % 3 === 2 && rowOf(index) < 8 ? ' edge-b' : '') +
      (given ? ' given' : value ? ' user' : '') + (index === selected ? ' selected' : peer ? ' peer' : '') +
      (settings.highlightSame && selectedValue && value === selectedValue && index !== selected ? ' same' : '') +
      (clash.has(index) ? ' clash' : '') + (wrong ? ' wrong' : '') + (game.hints.has(index) ? ' hinted' : '') + (game.solved ? ' solved' : '');
    cell.children[0].textContent = value ? String(value) : '';
    const noteSpans = cell.children[1].children;
    for (let digit = 1; digit <= 9; digit += 1) {
      const on = !value && hasNote(notes[index], digit);
      noteSpans[digit - 1].textContent = on ? String(digit) : '';
      noteSpans[digit - 1].classList.toggle('match', on && settings.highlightSame && digit === selectedValue);
    }
    cell.setAttribute('aria-label', 'Row ' + (rowOf(index) + 1) + ', column ' + (colOf(index) + 1) + ', ' +
      (value ? value : 'empty') + (given ? ', given' : '') + (!value && notes[index] ? ', notes ' + noteList(notes[index]) : ''));
    cell.setAttribute('aria-pressed', String(index === selected));
  });
  const counts = digitCounts(values);
  for (const key of ui.keypad.querySelectorAll('.key')) {
    const digit = Number(key.dataset.key);
    const left = Math.max(0, 9 - counts[digit]);
    key.querySelector('.count').textContent = left ? String(left) : '';
    key.classList.toggle('done', left === 0);
    key.disabled = game.solved;
  }
  const editable = !game.solved && puzzle.givens[selected] === 0;
  $('eraseBtn').disabled = !editable || (!values[selected] && !notes[selected]);
  $('undoBtn').disabled = game.solved || !game.history.length;
  $('hintBtn').disabled = game.solved;
  $('checkBtn').disabled = game.solved;
  ui.notes.disabled = game.solved;
  ui.notes.setAttribute('aria-pressed', String(game.notesMode));
  ui.notes.textContent = game.notesMode ? 'Notes on' : 'Notes';
  ui.board.classList.toggle('notes-mode', game.notesMode);
  $('hudLevel').textContent = LEVELS[puzzle.level].label;
  $('hudMistakes').textContent = String(game.mistakes);
  $('hudMistakes').classList.toggle('err', game.mistakes > 0);
  const best = storageGet(BEST_KEY, {})[puzzle.level];
  $('hudBest').textContent = best ? formatClock(best) : '—';
  $('puzzleCode').textContent = '#' + seedCode(puzzle.seed);
}

const noteList = (mask) => [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((digit) => hasNote(mask, digit)).join(' ');

/* ---------- state ---------- */

function persist() {
  if (!game.puzzle) return;
  storageSet(SAVE_KEY, {
    active: !game.solved,
    level: game.puzzle.level,
    seed: game.puzzle.seed,
    values: game.values,
    notes: game.notes,
    mistakes: game.mistakes,
    hints: [...game.hints],
    elapsed: Math.round(watch.elapsed()),
    solved: game.solved
  });
}

function startPuzzle(level, seed = randomSeed(), saved = null) {
  const puzzle = generatePuzzle(level, seed);
  game.puzzle = puzzle;
  game.values = [...puzzle.givens];
  game.notes = new Array(81).fill(0);
  game.marked = new Set();
  game.hints = new Set();
  game.history = [];
  game.mistakes = 0;
  game.solved = false;
  game.notesMode = false;
  if (saved) {
    const digit = (value) => (Number.isInteger(value) && value >= 0 && value <= 9 ? value : 0);
    if (Array.isArray(saved.values) && saved.values.length === 81) game.values = saved.values.map((value, i) => (puzzle.givens[i] || digit(value)));
    if (Array.isArray(saved.notes) && saved.notes.length === 81) game.notes = saved.notes.map((mask) => (Number.isInteger(mask) ? mask & 0x3fe : 0));
    game.hints = new Set((saved.hints ?? []).filter((i) => Number.isInteger(i) && puzzle.givens[i] === 0));
    game.mistakes = Math.max(0, Number(saved.mistakes) || 0);
    game.solved = Boolean(saved.solved) && isSolved(game.values, puzzle.solution);
  }
  game.selected = puzzle.givens.indexOf(0);
  setSegmented(ui.levels, level);
  settings.level = level;
  storageSet(SETTINGS_KEY, settings);
  watch.reset(saved ? Math.max(0, Number(saved.elapsed) || 0) : 0);
  render();
  if (!game.solved) watch.start();
  persist();
  const empty = game.values.filter((value) => !value).length;
  if (saved) setStatus(game.solved ? 'This puzzle is solved. Start a new one when you are ready.' : 'Welcome back — ' + empty + ' cell(s) to go.', game.solved ? 'success' : 'info');
  else {
    sound('start');
    setStatus('New ' + LEVELS[level].label.toLowerCase() + ' puzzle: ' + puzzle.clues + ' givens, ' + empty + ' empty cells. Tap a cell, then a digit.', 'info');
  }
}

/* ---------- actions ---------- */

function select(index) {
  game.selected = index;
  render();
}

function commit(changes) {
  game.history.push(changes);
  if (game.history.length > 500) game.history.shift();
}

function placeDigit(index, digit, { hint = false } = {}) {
  const changes = [{ index, value: game.values[index], notes: game.notes[index], hinted: game.hints.has(index) }];
  game.values[index] = digit;
  game.notes[index] = 0;
  game.marked.delete(index);
  if (hint) game.hints.add(index);
  else game.hints.delete(index);
  if (settings.autoNotes && digit) {
    for (const peer of PEERS[index]) {
      if (hasNote(game.notes[peer], digit)) {
        changes.push({ index: peer, value: game.values[peer], notes: game.notes[peer], hinted: game.hints.has(peer) });
        game.notes[peer] = toggleNote(game.notes[peer], digit);
      }
    }
  }
  commit(changes);
}

function enterDigit(digit, asNote = false) {
  const index = game.selected;
  if (game.solved) return;
  if (game.puzzle.givens[index]) {
    setStatus('That cell is given. Pick an empty cell.', 'warning');
    return;
  }
  if (game.notesMode || asNote) {
    if (game.values[index]) {
      setStatus('Erase the digit first to add notes to this cell.', 'warning');
      return;
    }
    commit([{ index, value: 0, notes: game.notes[index], hinted: false }]);
    game.notes[index] = toggleNote(game.notes[index], digit);
    sound('note');
    render();
    persist();
    return;
  }
  if (game.values[index] === digit) return;
  placeDigit(index, digit);
  vibrate(8);
  if (settings.showMistakes && digit !== game.puzzle.solution[index]) {
    game.mistakes += 1;
    setStatus('That ' + digit + ' does not belong here. Mistakes: ' + game.mistakes + '.', 'error');
    vibrate([20, 40, 20]);
    sound('wrong');
  } else {
    // The chime for a finished row, column or box would give answers away while mistakes are hidden.
    if (!isSolved(game.values, game.puzzle.solution)) sound(settings.showMistakes && completesUnit(index) ? 'unit' : 'place');
    const left = game.values.filter((value) => !value).length;
    setStatus(left ? left + ' cell(s) to go.' : 'The grid is full — some digits are wrong. Press Check.', left ? 'info' : 'warning');
  }
  render();
  persist();
  if (isSolved(game.values, game.puzzle.solution)) onSolved();
}

function erase() {
  const index = game.selected;
  if (game.solved || game.puzzle.givens[index] || (!game.values[index] && !game.notes[index])) return;
  commit([{ index, value: game.values[index], notes: game.notes[index], hinted: game.hints.has(index) }]);
  game.values[index] = 0;
  game.notes[index] = 0;
  game.marked.delete(index);
  game.hints.delete(index);
  sound('erase');
  render();
  persist();
}

function undo() {
  const changes = game.history.pop();
  if (!changes || game.solved) return;
  for (const change of changes) {
    game.values[change.index] = change.value;
    game.notes[change.index] = change.notes;
    game.marked.delete(change.index);
    if (change.hinted) game.hints.add(change.index);
    else game.hints.delete(change.index);
  }
  game.selected = changes[0].index;
  sound('undo');
  render();
  persist();
  setStatus('Undone.', 'info');
}

function hint() {
  if (game.solved) return;
  const { solution, givens } = game.puzzle;
  const open = (index) => !givens[index] && game.values[index] !== solution[index];
  let target = open(game.selected) ? game.selected : -1;
  if (target < 0) {
    // The open cell with the fewest candidates: the most natural next step.
    const grid = game.values.map((value, index) => (value === solution[index] ? value : 0));
    let fewest = 10;
    for (let index = 0; index < 81; index += 1) {
      if (!open(index)) continue;
      let count = 0;
      for (let m = candidates(grid, index); m; m &= m - 1) count += 1;
      if (count < fewest) {
        fewest = count;
        target = index;
      }
    }
  }
  if (target < 0) return;
  game.selected = target;
  placeDigit(target, solution[target], { hint: true });
  if (!isSolved(game.values, solution)) sound('hint');
  setStatus('Hint: row ' + (rowOf(target) + 1) + ', column ' + (colOf(target) + 1) + ' is ' + solution[target] + '.', 'info');
  render();
  persist();
  if (isSolved(game.values, solution)) onSolved();
}

function check() {
  const wrong = game.values.flatMap((value, index) => (!game.puzzle.givens[index] && value && value !== game.puzzle.solution[index] ? [index] : []));
  const empty = game.values.filter((value) => !value).length;
  game.marked = new Set(wrong);
  render();
  if (wrong.length) setStatus(wrong.length + ' wrong digit(s) marked in red. ' + (empty ? empty + ' cell(s) still empty.' : ''), 'error');
  else setStatus('No mistakes so far. ' + empty + ' cell(s) to go.', 'success');
  sound(wrong.length ? 'wrong' : 'checkOk');
}

function toggleNotesMode() {
  if (game.solved) return;
  game.notesMode = !game.notesMode;
  sound('toggle');
  render();
  setStatus(game.notesMode ? 'Notes on: digits are pencil marks. Tap Notes again to place digits.' : 'Notes off: digits are placed.', 'info');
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
  sound('win');
  setStatus('Solved in ' + formatClock(time) + '. Mistakes: ' + game.mistakes + ', hints: ' + game.hints.size + '.', 'success');
  const again = await openDialog({
    title: record ? 'New best time' : 'Solved',
    text: 'Every row, column and box is complete.',
    details: [['Time', formatClock(time)], ['Level', LEVELS[level].label], ['Mistakes', String(game.mistakes)], ['Hints', String(game.hints.size)]],
    actions: [{ label: 'Close', value: false, kind: 'ghost' }, { label: 'New puzzle', value: true, kind: 'primary' }],
    dismissValue: false
  });
  if (again) startPuzzle(getSegmented(ui.levels));
}

async function requestNew(level) {
  const touched = game.puzzle && !game.solved && game.values.some((value, index) => value && !game.puzzle.givens[index]);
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
  const row = (rowOf(game.selected) + dy + 9) % 9;
  const col = (colOf(game.selected) + dx + 9) % 9;
  select(row * 9 + col);
  cells[game.selected].focus();
}

/* ---------- events ---------- */

buildBoard();
for (const [id, key] of [['optMistakes', 'showMistakes'], ['optSame', 'highlightSame'], ['optAutoNotes', 'autoNotes'], ['optSound', 'sound']]) {
  $(id).checked = Boolean(settings[key]);
  $(id).addEventListener('change', (event) => {
    settings[key] = event.target.checked;
    storageSet(SETTINGS_KEY, settings);
    if (game.puzzle) render();
  });
}
ui.keypad.addEventListener('click', (event) => {
  const key = event.target.closest('[data-key]');
  if (key) enterDigit(Number(key.dataset.key));
});
ui.notes.addEventListener('click', toggleNotesMode);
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
  if (event.target.closest?.('.segmented, input')) return;
  const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  const digit = /^Digit[1-9]$|^Numpad[1-9]$/.test(event.code) ? Number(event.code.slice(-1)) : /^[1-9]$/.test(event.key) ? Number(event.key) : 0;
  if (digit) enterDigit(digit, event.shiftKey);
  else if (['Backspace', 'Delete', '0'].includes(event.key)) erase();
  else if (arrows[event.key]) moveSelection(...arrows[event.key]);
  else if (event.key === 'n' || event.key === 'N') toggleNotesMode();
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
if (!restored) startPuzzle(settings.level && LEVELS[settings.level] ? settings.level : 'easy');
initPage();
