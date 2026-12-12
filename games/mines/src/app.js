// Mines: DOM wiring. Rules, the generator and the solver live in core.js.
import {
  LEVELS, chordTargets, createGame, deserialize, hint, minesLeft, reveal, safeLeft, serialize, toggleFlag
} from './core.js';
import { formatClock, randomSeed, seedCode } from '../../../shared/kit.js';
import {
  bindSegmented, createNode, createStopwatch, createSvg, dialogOpen, initPage, openDialog, pauseWhenHidden, playTones, setSegmented,
  setStatus, storageGet, storageSet, vibrate
} from '../../../shared/game.js';

const SAVE_KEY = 'games.mines.save';
const SETTINGS_KEY = 'games.mines.settings';
const BEST_KEY = 'games.mines.best';
const LONG_PRESS = 380; // ms: a finger held this long on a closed cell flags it
const $ = (id) => document.getElementById(id);

const storedSettings = storageGet(SETTINGS_KEY, {});
const settings = { level: 'easy', noGuess: true, sound: true, vibrate: true, ...(storedSettings && typeof storedSettings === 'object' ? storedSettings : {}) };
if (!Object.hasOwn(LEVELS, settings.level)) settings.level = 'easy';
for (const key of ['noGuess', 'sound', 'vibrate']) if (typeof settings[key] !== 'boolean') settings[key] = true;

const ui = { board: $('board'), levels: $('levels') };
let game = null;
let cells = [];
const play = {
  flagMode: false,
  hints: 0,
  assisted: false, // a take-back after a loss: the game no longer counts for the best time
  undo: null, // { open, flags } before the move that lost
  hinted: null, // { index, type } shown until the next move
  focus: 0
};

const watch = createStopwatch((ms) => {
  $('hudTime').textContent = formatClock(ms);
});
pauseWhenHidden(watch, () => game?.state === 'play');

/* ---------- sounds ---------- */

const SOUNDS = {
  open: [{ frequency: 520, slide: 640, ms: 45, type: 'triangle', gain: 0.05 }],
  flood: [{ frequency: 440, slide: 880, ms: 140, type: 'triangle', gain: 0.05 }, { frequency: 660, slide: 990, ms: 120, at: 60, type: 'sine', gain: 0.03 }],
  flag: [{ frequency: 760, ms: 50, type: 'square', gain: 0.025 }, { frequency: 980, ms: 60, at: 45, type: 'square', gain: 0.02 }],
  unflag: [{ frequency: 620, slide: 420, ms: 70, type: 'square', gain: 0.022 }],
  hint: [{ frequency: 880, slide: 1320, ms: 150, type: 'sine', gain: 0.05 }],
  boom: [{ frequency: 160, slide: 40, ms: 520, type: 'sawtooth', gain: 0.07 }, { frequency: 90, slide: 30, ms: 600, at: 30, type: 'square', gain: 0.04 }],
  back: [{ frequency: 520, slide: 380, ms: 60, type: 'triangle', gain: 0.045 }, { frequency: 380, slide: 300, ms: 50, at: 55, type: 'triangle', gain: 0.035 }],
  win: [{ frequency: 523, ms: 120 }, { frequency: 659, ms: 120, at: 110 }, { frequency: 784, ms: 120, at: 220 }, { frequency: 1047, ms: 340, at: 330 }]
};
function sound(name) {
  if (settings.sound) playTones(SOUNDS[name]);
}
function buzz(pattern) {
  if (settings.vibrate) vibrate(pattern);
}

/* ---------- storage ---------- */

function readBest() {
  const raw = storageGet(BEST_KEY, {});
  const best = {};
  for (const level of Object.keys(LEVELS)) {
    const value = raw?.[level];
    best[level] = Number.isInteger(value) && value > 0 ? value : 0;
  }
  return best;
}
let best = readBest();

function persist() {
  if (!game) return;
  storageSet(SAVE_KEY, {
    version: 1,
    active: game.state === 'play' || (game.state === 'lost' && Boolean(play.undo)),
    game: serialize(game),
    elapsed: Math.round(watch.elapsed()),
    hints: play.hints,
    assisted: play.assisted,
    undo: play.undo
  });
}

const saveSettings = () => storageSet(SETTINGS_KEY, settings);

/* ---------- board ---------- */

function icon(id) {
  const svg = createSvg('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true', focusable: 'false' });
  svg.append(createSvg('use', { href: '#' + id }));
  return svg;
}

function buildBoard() {
  const { cols, rows } = LEVELS[game.level];
  ui.board.style.setProperty('--cols', String(cols));
  ui.board.style.setProperty('--rows', String(rows));
  ui.board.replaceChildren();
  cells = [];
  for (let index = 0; index < cols * rows; index += 1) {
    const cell = createNode('button', 'mn-cell');
    cell.type = 'button';
    cell.dataset.index = String(index);
    cell.tabIndex = -1;
    bindCell(cell, index);
    cells.push(cell);
    ui.board.append(cell);
  }
  play.focus = Math.min(play.focus, cells.length - 1);
}

function cellLabel(index, content) {
  const { cols } = LEVELS[game.level];
  return 'Row ' + (Math.floor(index / cols) + 1) + ', column ' + ((index % cols) + 1) + ': ' + content;
}

function render() {
  const over = game.state === 'lost' || game.state === 'won';
  cells.forEach((cell, index) => {
    const open = game.open[index] === 1;
    const flag = game.flags[index] === 1;
    const mine = over && game.mines?.[index] === 1;
    const n = open && !mine ? game.nums[index] : -1;
    let key;
    let content;
    if (open && mine) {
      key = 'boom';
      content = 'mine, exploded';
    } else if (open) {
      key = 'n' + n;
      content = n ? String(n) : 'empty';
    } else if (flag) {
      key = game.state === 'lost' && !mine ? 'wrong' : 'flag';
      content = key === 'wrong' ? 'flag, no mine here' : 'flagged';
    } else if (mine) {
      key = 'mine';
      content = 'mine';
    } else {
      key = 'closed';
      content = 'closed';
    }
    const hinted = play.hinted?.index === index;
    const state = key + (hinted ? '!' + play.hinted.type : '') + (index === play.focus ? '*' : '');
    if (cell.dataset.state === state) return;
    cell.dataset.state = state;
    cell.className = 'mn-cell' + (open ? ' open' : '') + (open && n > 0 ? ' chord' : '') + (key === 'boom' ? ' boom' : '') +
      (key === 'wrong' ? ' wrong' : '') + (hinted ? ' hinted' + (play.hinted.type === 'safe' ? '' : ' mine-hint') : '');
    if (n > 0) cell.dataset.n = String(n);
    else delete cell.dataset.n;
    cell.replaceChildren();
    if (key === 'boom' || key === 'mine') cell.append(icon('mn-mine'));
    else if (key === 'flag' || key === 'wrong') cell.append(icon('mn-flag'));
    else if (n > 0) cell.textContent = String(n);
    cell.setAttribute('aria-label', cellLabel(index, content));
    cell.tabIndex = index === play.focus ? 0 : -1;
  });
  renderHud();
}

function renderHud() {
  const { mines } = LEVELS[game.level];
  $('hudMines').textContent = String(game.state === 'won' ? 0 : minesLeft(game));
  $('hudMines').classList.toggle('err', minesLeft(game) < 0);
  $('hudLeft').textContent = String(game.state === 'ready' ? game.open.length - mines : safeLeft(game));
  $('hudBest').textContent = best[game.level] ? formatClock(best[game.level]) : '—';
  $('gameCode').textContent = '#' + seedCode(game.seed);
  $('hintBtn').disabled = game.state !== 'play';
  $('undoBtn').disabled = !(game.state === 'lost' && play.undo);
  $('modeBtn').setAttribute('aria-pressed', String(play.flagMode));
  $('modeBtn').textContent = play.flagMode ? 'Flag mode: on' : 'Flag mode';
  const level = LEVELS[game.level];
  $('levelHelper').textContent = level.label + ': ' + level.cols + '×' + level.rows + ', ' + level.mines + ' mines. ' +
    (settings.noGuess ? 'No guessing: every board can be cleared by logic alone.' : 'Guessing allowed: some boards need luck.') +
    (settings.noGuess !== game.noGuess ? ' (From the next game.)' : '');
}

/* ---------- moves ---------- */

function open(index) {
  if (!['ready', 'play'].includes(game.state)) return;
  if (game.flags[index]) {
    setStatus('That cell has a flag. Take the flag away first (long-press, right-click or Flag mode).', 'warning');
    return;
  }
  if (game.open[index] && !chordTargets(game, index).length) return;
  const starting = game.state === 'ready';
  const before = { open: serialize(game).open, flags: serialize(game).flags };
  const result = reveal(game, index);
  if (!result.opened.length) return;
  play.hinted = null;
  if (starting) watch.start();
  if (result.boom >= 0) {
    play.undo = before;
    lose();
    return;
  }
  sound(result.opened.length > 3 ? 'flood' : 'open');
  if (game.state === 'won') {
    win();
    return;
  }
  render();
  persist();
  setStatus(starting ? 'Good start. ' + safeLeft(game) + ' safe cells to go.' : safeLeft(game) + ' safe cell(s) left · ' + minesLeft(game) + ' mine(s) to flag.', 'info');
}

function flag(index) {
  if (!toggleFlag(game, index)) return;
  play.hinted = null;
  const on = game.flags[index] === 1;
  sound(on ? 'flag' : 'unflag');
  buzz(on ? 18 : 8);
  render();
  persist();
  setStatus(minesLeft(game) < 0 ? 'More flags than mines: at least one flag is wrong.' : minesLeft(game) + ' mine(s) left to flag.', minesLeft(game) < 0 ? 'warning' : 'info');
}

function act(index) {
  play.focus = index;
  if (play.flagMode && !game.open[index]) flag(index);
  else open(index);
}

function lose() {
  watch.stop();
  sound('boom');
  buzz([80, 40, 120]);
  render();
  persist();
  setStatus('Boom! That was a mine. Take back the move, or start a new game.', 'error');
  setTimeout(async () => {
    if (game.state !== 'lost' || dialogOpen()) return;
    const choice = await openDialog({
      title: 'Boom!',
      text: 'You opened a mine. Take back the move to go on (the game will not count for the best time), or start again.',
      details: [['Time', formatClock(watch.elapsed())], ['Cells left', String(safeLeft(game))]],
      actions: [{ label: 'Close', value: 'close', kind: 'ghost' }, { label: 'Take back', value: 'back', kind: 'ghost' }, { label: 'New game', value: 'new', kind: 'primary' }],
      dismissValue: 'close'
    });
    if (choice === 'back') takeBack();
    else if (choice === 'new') newGame();
  }, 650);
}

async function win() {
  watch.stop();
  const time = Math.round(watch.elapsed());
  const counts = !play.hints && !play.assisted;
  const record = counts && (!best[game.level] || time < best[game.level]);
  if (record) {
    best[game.level] = time;
    storageSet(BEST_KEY, best);
  }
  render();
  persist();
  sound('win');
  buzz([30, 60, 30]);
  setStatus('Cleared in ' + formatClock(time) + (counts ? (record ? ' — a new best time!' : '.') : ' (with help, so it does not count for the best time).'), 'success');
  await new Promise((resolve) => setTimeout(resolve, 500));
  if (game.state !== 'won' || dialogOpen()) return;
  const again = await openDialog({
    title: record ? 'New best time' : 'Field cleared',
    text: 'Every safe cell is open and every mine is found.',
    details: [['Time', formatClock(time)], ['Level', LEVELS[game.level].label], ['Hints', String(play.hints)], ['Best', best[game.level] ? formatClock(best[game.level]) : '—']],
    actions: [{ label: 'Close', value: false, kind: 'ghost' }, { label: 'New game', value: true, kind: 'primary' }],
    dismissValue: false
  });
  if (again) newGame();
}

function takeBack() {
  if (game.state !== 'lost' || !play.undo) return;
  const restored = deserialize({ ...serialize(game), open: play.undo.open, flags: play.undo.flags, state: 'play', boom: -1 });
  if (!restored) return;
  game = restored;
  play.undo = null;
  play.assisted = true;
  sound('back');
  watch.start();
  render();
  persist();
  setStatus('Move taken back. Careful now — this game no longer counts for the best time.', 'warning');
}

function showHint() {
  const found = hint(game);
  if (!found) {
    setStatus('No sure step from here: you will have to guess.', 'warning');
    return;
  }
  play.hints += 1;
  play.hinted = found;
  play.focus = found.index;
  sound('hint');
  render();
  persist();
  const where = cellLabel(found.index, '').replace(/: $/, '').toLowerCase();
  const text = {
    wrongFlag: 'The flag at ' + where + ' is wrong: there is no mine there.',
    safe: 'The cell at ' + where + ' is safe to open.',
    mine: 'The cell at ' + where + ' must be a mine: flag it.'
  }[found.type];
  setStatus('Hint: ' + text, found.type === 'safe' ? 'info' : 'warning');
  cells[found.index].focus();
}

function newGame(level = settings.level) {
  game = createGame({ level, seed: randomSeed(), noGuess: settings.noGuess });
  Object.assign(play, { hints: 0, assisted: false, undo: null, hinted: null, focus: Math.floor(game.open.length / 2) });
  setSegmented(ui.levels, level);
  buildBoard();
  watch.reset(0);
  render();
  persist();
  const info = LEVELS[level];
  setStatus('New ' + info.label.toLowerCase() + ' field: ' + info.cols + '×' + info.rows + ' with ' + info.mines + ' mines. Open any cell — the first one is always safe.', 'info');
}

const inProgress = () => game.state === 'play' && game.open.some(Boolean);

async function requestNew(level = settings.level) {
  if (inProgress()) {
    const ok = await openDialog({
      title: 'New game?',
      text: 'The current field and its time are discarded.',
      actions: [{ label: 'Keep playing', value: false, kind: 'ghost' }, { label: 'New game', value: true, kind: 'primary' }],
      dismissValue: false
    });
    if (!ok) {
      setSegmented(ui.levels, game.level);
      return;
    }
  }
  settings.level = level;
  saveSettings();
  newGame(level);
}

/* ---------- input ---------- */

const press = { timer: 0, fired: -1 };
function bindCell(cell, index) {
  cell.addEventListener('pointerdown', (event) => {
    press.fired = -1;
    if (event.pointerType === 'mouse' || game.open[index] || !['ready', 'play'].includes(game.state)) return;
    clearTimeout(press.timer);
    press.timer = setTimeout(() => {
      press.fired = index;
      play.focus = index;
      flag(index);
    }, LONG_PRESS);
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) cell.addEventListener(type, () => clearTimeout(press.timer));
  cell.addEventListener('click', () => {
    if (press.fired === index) {
      press.fired = -1;
      return;
    }
    act(index);
  });
  cell.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    if (press.fired === index) return; // the long press already flagged it
    play.focus = index;
    flag(index);
  });
}

function moveFocus(dx, dy) {
  const { cols, rows } = LEVELS[game.level];
  const row = (Math.floor(play.focus / cols) + dy + rows) % rows;
  const col = ((play.focus % cols) + dx + cols) % cols;
  play.focus = row * cols + col;
  render();
  cells[play.focus].focus();
}

document.addEventListener('keydown', (event) => {
  if (!game || dialogOpen() || event.altKey || event.metaKey || event.ctrlKey) return;
  if (event.target.closest?.('.segmented, input')) return;
  const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  const onBoard = event.target.closest?.('.mn-cell');
  if (arrows[event.key]) moveFocus(...arrows[event.key]);
  else if (event.key === 'f' || event.key === 'F') flag(play.focus);
  else if (event.key === 'h' || event.key === 'H') {
    if (game.state === 'play') showHint();
  } else if (event.key === 'n' || event.key === 'N') requestNew();
  else if ((event.key === ' ' || event.key === 'Enter') && !onBoard && event.target === document.body) open(play.focus);
  else return;
  event.preventDefault();
});

$('modeBtn').addEventListener('click', () => {
  play.flagMode = !play.flagMode;
  renderHud();
  setStatus(play.flagMode ? 'Flag mode: a tap puts or takes away a flag. Tap Flag mode again to open cells.' : 'Open mode: a tap opens a cell.', 'info');
});
$('hintBtn').addEventListener('click', showHint);
$('undoBtn').addEventListener('click', takeBack);
$('newBtn').addEventListener('click', () => requestNew());
bindSegmented(ui.levels, (level) => requestNew(level));

$('optNoGuess').checked = settings.noGuess;
$('optNoGuess').addEventListener('change', (event) => {
  settings.noGuess = event.target.checked;
  saveSettings();
  if (game.state === 'ready') newGame();
  else {
    renderHud();
    setStatus((settings.noGuess ? 'No guessing' : 'Guessing allowed') + ' from the next game.', 'info');
  }
});
for (const [id, key] of [['optSound', 'sound'], ['optVibrate', 'vibrate']]) {
  $(id).checked = settings[key];
  $(id).addEventListener('change', (event) => {
    settings[key] = event.target.checked;
    saveSettings();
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
  if (!restored || !['play', 'lost'].includes(restored.state)) return false;
  game = restored;
  const undo = saved.undo;
  play.undo = restored.state === 'lost' && undo && typeof undo.open === 'string' && typeof undo.flags === 'string' ? undo : null;
  if (restored.state === 'lost' && !play.undo) return false;
  play.hints = Number.isInteger(saved.hints) && saved.hints >= 0 ? saved.hints : 0;
  play.assisted = saved.assisted === true;
  play.focus = game.first;
  settings.level = game.level;
  setSegmented(ui.levels, game.level);
  buildBoard();
  watch.reset(Math.max(0, Number(saved.elapsed) || 0));
  if (game.state === 'play') watch.start();
  render();
  setStatus(game.state === 'play' ? 'Welcome back — your field is restored.' : 'Welcome back. You hit a mine last time: take back the move, or start a new game.', game.state === 'play' ? 'info' : 'warning');
  return true;
}

setSegmented(ui.levels, settings.level);
if (!restore()) newGame();
initPage();
