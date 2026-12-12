// Kakuro: DOM wiring. Rules, the generator and the solver live in core.js.
import {
  LEVELS, clashes, emptyCount, generatePuzzle, initialEntries, isSolved, runCombos, runStates, runsOf, wrongCells
} from './core.js';
import { formatClock, randomSeed, seedCode } from '../../../shared/kit.js';
import {
  bindSegmented, createNode, createStopwatch, dialogOpen, initPage, openDialog, pauseWhenHidden, playTones, setSegmented, setStatus,
  storageGet, storageSet, vibrate
} from '../../../shared/game.js';

const SAVE_KEY = 'games.kakuro.save';
const SETTINGS_KEY = 'games.kakuro.settings';
const BEST_KEY = 'games.kakuro.best';
const $ = (id) => document.getElementById(id);

const storedSettings = storageGet(SETTINGS_KEY, {});
const settings = { level: 'easy', combos: true, mistakes: false, sound: true, ...(storedSettings && typeof storedSettings === 'object' ? storedSettings : {}) };
if (!Object.hasOwn(LEVELS, settings.level)) settings.level = 'easy';
for (const [key, fallback] of [['combos', true], ['mistakes', false], ['sound', true]]) if (typeof settings[key] !== 'boolean') settings[key] = fallback;

const ui = { board: $('board'), levels: $('levels'), keypad: $('keypad'), combos: $('combos') };
const game = {
  puzzle: null, entries: [], notes: [], selected: -1, notesMode: false, hints: 0, hinted: new Set(), history: [], solved: false
};
let cellNodes = []; // index → element (block or white cell)
let clueOf = new Map(); // block index → { across: run index, down: run index }

const watch = createStopwatch((ms) => {
  $('hudTime').textContent = formatClock(ms);
});
pauseWhenHidden(watch, () => Boolean(game.puzzle) && !game.solved);

/* ---------- sounds ---------- */

const SOUNDS = {
  digit: [{ frequency: 620, ms: 45, type: 'triangle', gain: 0.04 }],
  note: [{ frequency: 900, ms: 30, type: 'sine', gain: 0.03 }],
  erase: [{ frequency: 420, slide: 300, ms: 60, type: 'triangle', gain: 0.035 }],
  run: [{ frequency: 660, ms: 70, type: 'triangle', gain: 0.045 }, { frequency: 990, ms: 110, at: 60, type: 'triangle', gain: 0.045 }],
  clash: [{ frequency: 190, ms: 90, type: 'square', gain: 0.025 }],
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
  return Object.fromEntries(Object.keys(LEVELS).map((level) => [level, Number.isInteger(raw?.[level]) && raw[level] > 0 ? raw[level] : 0]));
}
const best = readBest();

function persist() {
  if (!game.puzzle) return;
  storageSet(SAVE_KEY, {
    version: 1, active: !game.solved, level: game.puzzle.level, seed: game.puzzle.seed, entries: game.entries, notes: game.notes,
    hints: game.hints, hinted: [...game.hinted], elapsed: Math.round(watch.elapsed()), solved: game.solved
  });
}

/* ---------- board ---------- */

function build() {
  const { size, open, runs, sums } = game.puzzle;
  ui.board.style.setProperty('--size', String(size));
  ui.board.replaceChildren();
  clueOf = new Map();
  runs.forEach((run, r) => {
    if (!clueOf.has(run.clue)) clueOf.set(run.clue, { across: -1, down: -1 });
    clueOf.get(run.clue)[run.dir] = r;
  });
  cellNodes = [];
  for (let index = 0; index < size * size; index += 1) {
    let node;
    if (open[index]) {
      node = createNode('button', 'kk-cell');
      node.type = 'button';
      node.setAttribute('role', 'gridcell');
      node.tabIndex = -1;
      node.append(createNode('span', 'v'), createNode('span', 'kk-notes'));
      node.addEventListener('click', () => select(index));
    } else {
      node = createNode('div', 'kk-block');
      const clue = clueOf.get(index);
      if (clue) {
        node.classList.add('clue');
        const parts = [];
        if (clue.across >= 0) {
          node.append(createNode('span', 'kk-sum across', String(sums[clue.across])));
          parts.push(sums[clue.across] + ' across');
        }
        if (clue.down >= 0) {
          node.append(createNode('span', 'kk-sum down', String(sums[clue.down])));
          parts.push(sums[clue.down] + ' down');
        }
        node.setAttribute('role', 'gridcell');
        node.setAttribute('aria-label', 'Clue: ' + parts.join(', '));
      }
    }
    node.dataset.index = String(index);
    cellNodes.push(node);
    ui.board.append(node);
  }
}

function render() {
  const { puzzle } = game;
  const { size, open, given, runs } = puzzle;
  const states = runStates(puzzle, game.entries);
  const clashing = clashes(puzzle, game.entries);
  const wrong = new Set(settings.mistakes ? wrongCells(puzzle, game.entries) : []);
  const focus = game.selected >= 0 ? runsOf(puzzle, game.selected) : { across: -1, down: -1 };
  const inFocus = new Set([...(focus.across >= 0 ? runs[focus.across].cells : []), ...(focus.down >= 0 ? runs[focus.down].cells : [])]);

  cellNodes.forEach((node, index) => {
    if (!open[index]) {
      const clue = clueOf.get(index);
      if (!clue) return;
      for (const dir of ['across', 'down']) {
        const r = clue[dir];
        const sum = node.querySelector('.kk-sum.' + dir);
        if (!sum) continue;
        sum.classList.toggle('ok', states[r] === 'ok');
        sum.classList.toggle('bad', states[r] === 'bad');
        sum.classList.toggle('focus', r === focus.across || r === focus.down);
      }
      return;
    }
    const value = game.entries[index];
    node.querySelector('.v').textContent = value ? String(value) : '';
    const notesNode = node.querySelector('.kk-notes');
    const mask = value ? 0 : game.notes[index];
    if (mask) {
      notesNode.replaceChildren(...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => createNode('span', 'kk-n', mask & (1 << d) ? String(d) : '')));
    } else if (notesNode.firstChild) notesNode.replaceChildren();
    node.classList.toggle('given', given[index]);
    node.classList.toggle('user', Boolean(value) && !given[index] && !game.hinted.has(index));
    node.classList.toggle('hinted', game.hinted.has(index));
    node.classList.toggle('selected', index === game.selected);
    node.classList.toggle('run', inFocus.has(index) && index !== game.selected);
    node.classList.toggle('clash', clashing.has(index));
    node.classList.toggle('wrong', wrong.has(index) && !clashing.has(index));
    node.tabIndex = index === game.selected || (game.selected < 0 && index === firstOpen()) ? 0 : -1;
    const r = Math.floor(index / size) + 1;
    const c = (index % size) + 1;
    node.setAttribute('aria-label', 'Row ' + r + ', column ' + c + ': ' + (value ? value + (given[index] ? ', given' : '') : 'empty'));
    node.setAttribute('aria-selected', String(index === game.selected));
  });
  ui.board.classList.toggle('solved', game.solved);
  ui.board.classList.toggle('notes-mode', game.notesMode);
  $('notesBtn').setAttribute('aria-pressed', String(game.notesMode));
  $('undoBtn').disabled = !game.history.length || game.solved;
  $('hintBtn').disabled = game.solved;
  $('eraseBtn').disabled = game.solved || game.selected < 0 || given[game.selected];
  for (const key of ui.keypad.querySelectorAll('.key')) key.disabled = game.solved;
  $('hudLeft').textContent = String(emptyCount(puzzle, game.entries));
  $('hudHints').textContent = String(game.hints);
  $('hudBest').textContent = best[puzzle.level] ? formatClock(best[puzzle.level]) : '—';
  $('puzzleCode').textContent = '#' + seedCode(puzzle.seed);
  const whites = open.filter(Boolean).length;
  $('levelHelper').textContent = LEVELS[puzzle.level].label + ': ' + size + '×' + size + ' grid, ' + whites + ' cells to fill, ' +
    runs.length + ' sums. Best time: ' + (best[puzzle.level] ? formatClock(best[puzzle.level]) : '—') + ' (without hints).';
  renderCombos(focus);
}

function renderCombos(focus) {
  ui.combos.hidden = !settings.combos;
  if (!settings.combos) return;
  const { runs, sums } = game.puzzle;
  if (game.selected < 0) {
    ui.combos.replaceChildren('Select a cell to see the digit sets its sums allow.');
    return;
  }
  const lines = [];
  for (const dir of ['across', 'down']) {
    const r = focus[dir];
    if (r < 0) continue;
    const run = runs[r];
    const placed = run.cells.map((cell) => game.entries[cell]).filter(Boolean);
    const sets = runCombos(run.cells.length, sums[r], [...new Set(placed)]);
    const line = createNode('span', '');
    line.append(createNode('b', '', sums[r] + ' in ' + run.cells.length), ' ' + dir + ': ');
    const shown = sets.slice(0, 6).map((set) => set.join('')).join(' · ');
    line.append(sets.length ? shown + (sets.length > 6 ? ' · +' + (sets.length - 6) + ' more' : '') : 'no set fits these digits');
    lines.push(line);
  }
  ui.combos.replaceChildren(...lines.flatMap((line, i) => (i ? [createNode('br'), line] : [line])));
}

const firstOpen = () => game.puzzle.open.findIndex((o, i) => o && !game.puzzle.given[i]);

/* ---------- play ---------- */

function select(index) {
  if (dialogOpen() || !game.puzzle.open[index]) return;
  game.selected = index;
  render();
  cellNodes[index].focus({ preventScroll: true });
}

function record(index) {
  game.history.push({ index, entry: game.entries[index], notes: game.notes[index] });
  if (game.history.length > 400) game.history.shift();
}

function enter(digit) {
  if (game.solved || dialogOpen()) return;
  const index = game.selected;
  if (index < 0) {
    setStatus('Select a white cell first.', 'warning');
    return;
  }
  if (game.puzzle.given[index]) {
    setStatus('That digit is given — it cannot change.', 'warning');
    return;
  }
  watch.start();
  if (game.notesMode) {
    if (game.entries[index]) return;
    record(index);
    game.notes[index] ^= 1 << digit;
    sound('note');
    render();
    persist();
    return;
  }
  record(index);
  const before = runStates(game.puzzle, game.entries);
  game.entries[index] = game.entries[index] === digit ? 0 : digit;
  game.hinted.delete(index);
  if (game.entries[index]) {
    // The digit is used: take it out of the notes in the same runs.
    const { across, down } = runsOf(game.puzzle, index);
    for (const r of [across, down]) if (r >= 0) for (const cell of game.puzzle.runs[r].cells) game.notes[cell] &= ~(1 << digit);
  }
  afterChange(before, index);
}

function erase() {
  const index = game.selected;
  if (game.solved || index < 0 || game.puzzle.given[index]) return;
  if (!game.entries[index] && !game.notes[index]) return;
  record(index);
  game.entries[index] = 0;
  game.notes[index] = 0;
  game.hinted.delete(index);
  sound('erase');
  render();
  persist();
}

function afterChange(before, index) {
  if (isSolved(game.puzzle, game.entries)) {
    solved();
    return;
  }
  const after = runStates(game.puzzle, game.entries);
  const clashing = clashes(game.puzzle, game.entries).has(index);
  const completed = after.some((state, r) => state === 'ok' && before[r] !== 'ok');
  if (clashing) {
    sound('clash');
    setStatus(game.entries[index] + ' is already in this run — each digit at most once.', 'warning');
  } else if (after.some((state, r) => state === 'bad' && before[r] !== 'bad')) {
    sound('clash');
    setStatus('That run does not add up to its clue.', 'warning');
  } else if (completed) {
    sound('run');
    setStatus('A run adds up. ' + emptyCount(game.puzzle, game.entries) + ' cell(s) to go.', 'success');
  } else if (game.entries[index]) sound('digit');
  else sound('erase');
  render();
  persist();
}

function undo() {
  if (game.solved || !game.history.length) return;
  const { index, entry, notes } = game.history.pop();
  game.entries[index] = entry;
  game.notes[index] = notes;
  game.selected = index;
  sound('erase');
  render();
  persist();
  setStatus('Undone.', 'info');
}

function hint() {
  if (game.solved) return;
  const { puzzle } = game;
  const needs = (i) => puzzle.open[i] && game.entries[i] !== puzzle.solution[i];
  let index = game.selected >= 0 && needs(game.selected) ? game.selected : -1;
  if (index < 0) {
    // A wrong digit first, then an empty cell in the selected runs, then any empty cell.
    const focus = game.selected >= 0 ? runsOf(puzzle, game.selected) : { across: -1, down: -1 };
    const near = [focus.across, focus.down].filter((r) => r >= 0).flatMap((r) => puzzle.runs[r].cells);
    index = wrongCells(puzzle, game.entries)[0] ?? near.find(needs) ?? puzzle.solution.findIndex((_, i) => needs(i));
  }
  if (index < 0) return;
  watch.start();
  record(index);
  const before = runStates(puzzle, game.entries);
  game.entries[index] = puzzle.solution[index];
  game.notes[index] = 0;
  game.hinted.add(index);
  game.hints += 1;
  game.selected = index;
  sound('hint');
  setStatus('Hint: ' + puzzle.solution[index] + ' goes here.', 'info');
  afterChange(before, index);
}

async function solved() {
  game.solved = true;
  watch.stop();
  const time = Math.round(watch.elapsed());
  const level = game.puzzle.level;
  const isBest = !game.hints && (!best[level] || time < best[level]);
  if (isBest) {
    best[level] = time;
    storageSet(BEST_KEY, best);
  }
  game.selected = -1;
  render();
  persist();
  sound('win');
  vibrate([30, 60, 30]);
  setStatus('Solved in ' + formatClock(time) + (game.hints ? ' with ' + game.hints + ' hint(s).' : isBest ? ' — a new best time!' : '.'), 'success');
  await new Promise((resolve) => setTimeout(resolve, 500));
  if (!game.solved || dialogOpen()) return;
  const again = await openDialog({
    title: isBest ? 'New best time' : 'Solved',
    text: 'Every run adds up.',
    details: [['Level', LEVELS[level].label], ['Time', formatClock(time)], ['Hints', String(game.hints)], ['Best', best[level] ? formatClock(best[level]) : '—']],
    actions: [{ label: 'Close', value: false, kind: 'ghost' }, { label: 'New puzzle', value: true, kind: 'primary' }],
    dismissValue: false
  });
  if (again) newGame();
}

function start(puzzle, entries, notes) {
  Object.assign(game, { puzzle, entries, notes, selected: -1, notesMode: false, history: [], solved: false });
  setSegmented(ui.levels, puzzle.level);
  build();
}

function newGame(level = settings.level) {
  const puzzle = generatePuzzle(level, randomSeed());
  start(puzzle, initialEntries(puzzle), new Array(puzzle.size * puzzle.size).fill(0));
  game.hints = 0;
  game.hinted = new Set();
  watch.reset(0);
  watch.start();
  render();
  persist();
  const givens = puzzle.given.filter(Boolean).length;
  setStatus('New ' + LEVELS[level].label.toLowerCase() + ' puzzle: ' + emptyCount(puzzle, game.entries) + ' cells to fill' +
    (givens ? ', ' + givens + ' digit(s) given' : '') + '. Tap a white cell.', 'info');
}

async function requestNew(level = settings.level) {
  const started = game.puzzle && !game.solved && game.entries.some((d, i) => d && !game.puzzle.given[i]);
  if (started) {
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
  settings.level = level;
  saveSettings();
  newGame(level);
}

function move(dx, dy) {
  const { size, open } = game.puzzle;
  let index = game.selected >= 0 ? game.selected : firstOpen();
  let r = Math.floor(index / size);
  let c = index % size;
  for (;;) {
    r += dy;
    c += dx;
    if (r < 0 || r >= size || c < 0 || c >= size) return;
    if (open[r * size + c]) break;
  }
  select(r * size + c);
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
  if (arrows[event.key]) move(...arrows[event.key]);
  else if (/^[1-9]$/.test(event.key)) enter(Number(event.key));
  else if (event.key === '0' || event.key === 'Backspace' || event.key === 'Delete') erase();
  else if (event.key === 'n' || event.key === 'N') toggleNotes();
  else if (event.key === 'h' || event.key === 'H') hint();
  else return;
  event.preventDefault();
});

function toggleNotes() {
  game.notesMode = !game.notesMode;
  render();
  setStatus(game.notesMode ? 'Notes on: digits go in as small pencil marks.' : 'Notes off.', 'info');
}

ui.keypad.addEventListener('click', (event) => {
  const key = event.target.closest('.key');
  if (key) enter(Number(key.dataset.key));
});
$('notesBtn').addEventListener('click', toggleNotes);
$('eraseBtn').addEventListener('click', erase);
$('undoBtn').addEventListener('click', undo);
$('hintBtn').addEventListener('click', hint);
$('newBtn').addEventListener('click', () => requestNew());
bindSegmented(ui.levels, (level) => requestNew(level));
for (const [id, key] of [['optCombos', 'combos'], ['optMistakes', 'mistakes'], ['optSound', 'sound']]) {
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
  if (!saved || saved.version !== 1 || !saved.active || !Object.hasOwn(LEVELS, saved.level) || !Number.isInteger(saved.seed)) return false;
  const puzzle = generatePuzzle(saved.level, saved.seed >>> 0);
  const n = puzzle.size * puzzle.size;
  const digit = (d) => Number.isInteger(d) && d >= 0 && d <= 9;
  if (!Array.isArray(saved.entries) || saved.entries.length !== n || !saved.entries.every(digit)) return false;
  if (!Array.isArray(saved.notes) || saved.notes.length !== n || !saved.notes.every((m) => Number.isInteger(m) && m >= 0 && m < 1024)) return false;
  const entries = saved.entries.map((d, i) => (puzzle.open[i] ? (puzzle.given[i] ? puzzle.solution[i] : d) : 0));
  if (isSolved(puzzle, entries)) return false;
  start(puzzle, entries, saved.notes.map((m, i) => (puzzle.open[i] ? m : 0)));
  game.hints = Number.isInteger(saved.hints) && saved.hints >= 0 ? saved.hints : 0;
  game.hinted = new Set(Array.isArray(saved.hinted) ? saved.hinted.filter((i) => Number.isInteger(i) && puzzle.open[i] && entries[i]) : []);
  settings.level = puzzle.level;
  watch.reset(Math.max(0, Number(saved.elapsed) || 0));
  watch.start();
  render();
  setStatus('Welcome back — your puzzle is restored.', 'info');
  return true;
}

setSegmented(ui.levels, settings.level);
if (!restore()) newGame();
initPage();
