// Orbs: DOM wiring and animation. The rules live in core.js.
import {
  CELLS, COLOR_NAMES, MODES, SIZE, adjacent, cellName, colOf, createGame, deserialize, rowOf, serialize, swap, validMoves
} from './core.js';
import { randomSeed } from '../../../shared/kit.js';
import {
  bindSegmented, createNode, createSvg, dialogOpen, initPage, openDialog, playTones, setSegmented, setStatus, storageGet, storageSet, vibrate
} from '../../../shared/game.js';

const SAVE_KEY = 'games.orbs.save';
const SETTINGS_KEY = 'games.orbs.settings';
const BEST_KEY = 'games.orbs.best';
const SAVE_VERSION = 1;
const SWAP_MS = 170;
const POP_MS = 230;
const FALL_MS = 260;
const $ = (id) => document.getElementById(id);

const storedSettings = storageGet(SETTINGS_KEY, {});
const settings = { colors: 6, sound: true, symbols: true, count: true, ...(storedSettings && typeof storedSettings === 'object' ? storedSettings : {}) };
if (!MODES[settings.colors]) settings.colors = 6;

const ui = { board: $('board'), modes: $('modes') };
const state = { game: null, selected: -1, hint: null, hints: 0, busy: false, focus: 0 };
const orbs = new Map(); // orb id → its button

/* ---------- sounds (synthesized, see playTones) ---------- */

const SOUNDS = {
  select: [{ frequency: 880, ms: 35, type: 'triangle', gain: 0.035 }],
  swap: [{ frequency: 520, slide: 700, ms: 90, type: 'sine', gain: 0.05 }],
  refuse: [{ frequency: 220, ms: 70, type: 'square', gain: 0.03 }, { frequency: 180, ms: 90, at: 80, type: 'square', gain: 0.03 }],
  hint: [{ frequency: 880, slide: 1320, ms: 150, type: 'sine', gain: 0.05 }],
  start: [{ frequency: 523, ms: 70, type: 'triangle', gain: 0.05 }, { frequency: 784, ms: 110, at: 75, type: 'triangle', gain: 0.05 }],
  over: [{ frequency: 523, ms: 160 }, { frequency: 440, ms: 160, at: 150 }, { frequency: 349, ms: 420, at: 300 }],
  best: [{ frequency: 523, ms: 120 }, { frequency: 659, ms: 120, at: 110 }, { frequency: 784, ms: 120, at: 220 }, { frequency: 1047, ms: 340, at: 330 }]
};

function sound(name) {
  if (settings.sound) playTones(SOUNDS[name]);
}

/** A pop that rises with the chain, and a chord for a long line. */
function popSound(chain, longest) {
  if (!settings.sound) return;
  const base = 520 * 2 ** ((chain - 1) / 6);
  const notes = [{ frequency: base, slide: base * 1.5, ms: 110, type: 'triangle', gain: 0.06 }];
  if (longest >= 4) notes.push({ frequency: base * 1.25, ms: 140, at: 60, type: 'triangle', gain: 0.05 });
  if (longest >= 5) notes.push({ frequency: base * 1.5, ms: 220, at: 120, type: 'triangle', gain: 0.05 });
  playTones(notes);
}

/* ---------- orbs on the board ---------- */

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function makeOrb(id, color) {
  const button = createNode('button', 'orb c' + color);
  button.type = 'button';
  button.tabIndex = -1;
  button.dataset.id = String(id);
  const svg = createSvg('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true', focusable: 'false' });
  svg.append(createSvg('use', { href: '#orb' }), createSvg('use', { href: '#mk-' + color, class: 'mark' }));
  button.append(svg);
  orbs.set(id, button);
  return button;
}

function place(button, cell, rowShift = 0) {
  button.style.setProperty('--c', String(colOf(cell)));
  button.style.setProperty('--r', String(rowOf(cell) - rowShift));
  button.dataset.cell = String(cell);
}

/** Builds every orb afresh (a new or restored game). */
function rebuild() {
  orbs.clear();
  ui.board.replaceChildren();
  const { game } = state;
  for (let cell = 0; cell < CELLS; cell += 1) {
    const button = makeOrb(game.ids[cell], game.board[cell]);
    place(button, cell);
    ui.board.append(button);
  }
  sync();
}

/** Puts every orb where the game has it, with its labels and marks. */
function sync() {
  const { game } = state;
  const hinted = new Set(state.hint ?? []);
  const hadFocus = ui.board.contains(document.activeElement);
  for (let cell = 0; cell < CELLS; cell += 1) {
    const button = orbs.get(game.ids[cell]);
    place(button, cell);
    button.classList.toggle('selected', cell === state.selected);
    button.classList.toggle('hint', hinted.has(cell));
    button.tabIndex = cell === state.focus ? 0 : -1;
    button.setAttribute('aria-label', COLOR_NAMES[game.board[cell]] + ' orb, ' + cellName(cell) + (cell === state.selected ? ', picked' : ''));
  }
  if (hadFocus) orbs.get(game.ids[state.focus])?.focus({ preventScroll: true });
  ui.board.classList.toggle('symbols', settings.symbols);
  ui.board.classList.toggle('over', game.over);
  renderHud();
}

function readBest() {
  const raw = storageGet(BEST_KEY, {});
  const best = {};
  for (const colors of Object.keys(MODES)) best[colors] = Number.isInteger(raw?.[colors]) && raw[colors] >= 0 ? raw[colors] : 0;
  return best;
}

function renderHud() {
  const { game } = state;
  const best = readBest()[game.colors];
  $('hudScore').textContent = game.score.toLocaleString('en-US');
  $('hudMoves').textContent = String(game.moves);
  $('hudPossible').textContent = settings.count ? String(validMoves(game.board).length) : '—';
  $('hudBest').textContent = Math.max(best, game.score).toLocaleString('en-US');
  $('record').textContent = 'Best ' + readBest()[settings.colors].toLocaleString('en-US');
  $('modeHelper').textContent = MODES[settings.colors].note;
  $('hintBtn').disabled = state.busy || game.over;
}

/* ---------- save ---------- */

function persist() {
  storageSet(SAVE_KEY, { version: SAVE_VERSION, active: !state.game.over && state.game.moves > 0, hints: state.hints, game: serialize(state.game) });
}

function restore() {
  const saved = storageGet(SAVE_KEY, null);
  if (!saved || typeof saved !== 'object' || saved.version !== SAVE_VERSION || !saved.active) return false;
  const game = deserialize(saved.game);
  if (!game || game.over) return false;
  Object.assign(state, { game, selected: -1, hint: null, hints: Number.isInteger(saved.hints) && saved.hints >= 0 ? saved.hints : 0, busy: false });
  settings.colors = game.colors;
  setSegmented(ui.modes, String(game.colors));
  return true;
}

/* ---------- playing ---------- */

function newGame() {
  Object.assign(state, { game: createGame(randomSeed(), settings.colors), selected: -1, hint: null, hints: 0, busy: false, focus: 0 });
  rebuild();
  persist();
  sound('start');
  setStatus(MODES[settings.colors].label + ': swap two neighbours to make a line of three.', 'info');
}

function pick(cell) {
  state.focus = cell;
  if (state.selected === cell) {
    state.selected = -1;
  } else if (state.selected >= 0 && adjacent(state.selected, cell)) {
    trySwap(state.selected, cell);
    return;
  } else {
    state.selected = cell;
    sound('select');
    setStatus(COLOR_NAMES[state.game.board[cell]] + ' orb at ' + cellName(cell) + ': now pick a neighbour.', 'info');
  }
  sync();
}

function refuse(a, b) {
  sound('refuse');
  vibrate(30);
  for (const cell of [a, b]) {
    const button = orbs.get(state.game.ids[cell]);
    button.classList.remove('refused');
    void button.offsetWidth; // restart the animation
    button.classList.add('refused');
  }
  state.selected = -1;
  sync();
  setStatus('No line: that swap is not allowed.', 'warning');
}

async function trySwap(a, b) {
  if (state.busy || state.game.over) return;
  const { game } = state;
  const before = Int32Array.from(game.ids);
  const result = swap(game, a, b);
  if (!result) {
    refuse(a, b);
    return;
  }
  state.busy = true;
  state.selected = -1;
  state.hint = null;
  state.focus = b;
  sound('swap');
  renderHud();
  // The swap itself.
  for (const button of orbs.values()) button.classList.remove('selected', 'hint');
  place(orbs.get(before[a]), b);
  place(orbs.get(before[b]), a);
  await wait(SWAP_MS);
  let ids = before;
  [ids[a], ids[b]] = [ids[b], ids[a]];
  for (const wave of result.waves) {
    // Lines pop…
    const longest = Math.max(...wave.lines.map((line) => line.length));
    popSound(wave.chain, longest);
    if (longest >= 5) vibrate(25);
    for (const cell of wave.cleared) orbs.get(ids[cell]).classList.add('pop');
    showPoints(wave);
    await wait(POP_MS);
    for (const cell of wave.cleared) {
      const id = ids[cell];
      orbs.get(id).remove();
      orbs.delete(id);
    }
    // …the rest falls, and new orbs come in from above.
    const born = new Set(wave.born);
    const perColumn = new Array(SIZE).fill(0);
    for (let cell = 0; cell < CELLS; cell += 1) if (born.has(wave.ids[cell])) perColumn[colOf(cell)] += 1;
    for (let cell = 0; cell < CELLS; cell += 1) {
      if (!born.has(wave.ids[cell])) continue;
      const button = makeOrb(wave.ids[cell], wave.board[cell]);
      place(button, cell, perColumn[colOf(cell)]);
      ui.board.append(button);
    }
    ui.board.getBoundingClientRect(); // lay out the new orbs above the board before they move
    for (let cell = 0; cell < CELLS; cell += 1) place(orbs.get(wave.ids[cell]), cell);
    await wait(FALL_MS);
    ids = wave.ids;
  }
  state.busy = false;
  sync();
  persist();
  const waves = result.waves.length;
  const longest = Math.max(...result.waves.flatMap((wave) => wave.lines.map((line) => line.length)));
  setStatus('+' + result.points + (waves > 1 ? ' with a chain of ' + waves : longest > 3 ? ' for a line of ' + longest : '') + '.', waves > 1 || longest > 3 ? 'success' : 'info');
  if (game.over) finish();
}

/** "+30" (and "×2" in a chain) floats up from the middle of the cleared orbs. */
function showPoints(wave) {
  const rows = wave.cleared.map(rowOf);
  const cols = wave.cleared.map(colOf);
  const mid = (list) => (Math.min(...list) + Math.max(...list)) / 2;
  const label = createNode('span', 'float', '+' + wave.points + (wave.chain > 1 ? ' ×' + wave.chain : ''));
  label.style.setProperty('--c', String(mid(cols)));
  label.style.setProperty('--r', String(mid(rows)));
  ui.board.append(label);
  setTimeout(() => label.remove(), 900);
}

function hint() {
  if (state.busy || state.game.over) return;
  const moves = validMoves(state.game.board);
  const move = moves[Math.floor(Math.random() * moves.length)];
  state.hint = move;
  state.hints += 1;
  state.selected = -1;
  sound('hint');
  sync();
  persist();
  setStatus('Try swapping ' + cellName(move[0]) + ' and ' + cellName(move[1]) + '.', 'info');
}

async function finish() {
  const { game } = state;
  const best = readBest();
  const record = game.score > best[game.colors];
  if (record) {
    best[game.colors] = game.score;
    storageSet(BEST_KEY, best);
  }
  sound(record ? 'best' : 'over');
  vibrate([30, 60, 30]);
  sync();
  setStatus('No swap can make a line: the game is over. Score ' + game.score.toLocaleString('en-US') + (record ? ', a new best!' : '.'), record ? 'success' : 'info');
  await wait(700);
  if (state.game !== game || dialogOpen()) return;
  const again = await openDialog({
    title: record ? 'A new best!' : 'No moves left',
    text: 'No swap can make a line any more.',
    details: [['Score', game.score.toLocaleString('en-US')], ['Moves', String(game.moves)], ['Longest line', String(game.best)], ['Hints', String(state.hints)]],
    actions: [{ label: 'Close', value: false, kind: 'ghost' }, { label: 'New game', value: true, kind: 'primary' }],
    dismissValue: false
  });
  if (again) newGame();
}

async function requestNew() {
  if (state.busy) return;
  if (!state.game.over && state.game.moves > 0) {
    const ok = await openDialog({
      title: 'New game?',
      text: 'The current game ends here, and its score is not kept.',
      actions: [{ label: 'Keep playing', value: false, kind: 'ghost' }, { label: 'New game', value: true, kind: 'primary' }],
      dismissValue: false
    });
    if (!ok) return;
  }
  newGame();
}

/* ---------- input ---------- */

const drag = { id: -1, cell: -1, x: 0, y: 0, used: false };

ui.board.addEventListener('pointerdown', (event) => {
  const button = event.target.closest('.orb');
  if (!button || state.busy || state.game.over) return;
  Object.assign(drag, { id: event.pointerId, cell: Number(button.dataset.cell), x: event.clientX, y: event.clientY, used: false });
});
ui.board.addEventListener('pointermove', (event) => {
  if (event.pointerId !== drag.id || drag.used) return;
  const size = ui.board.clientWidth / SIZE;
  const dx = event.clientX - drag.x;
  const dy = event.clientY - drag.y;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < size * 0.4) return;
  drag.used = true;
  const from = drag.cell;
  let to = -1;
  if (Math.abs(dx) > Math.abs(dy)) to = dx > 0 && colOf(from) < SIZE - 1 ? from + 1 : dx < 0 && colOf(from) > 0 ? from - 1 : -1;
  else to = dy > 0 && rowOf(from) < SIZE - 1 ? from + SIZE : dy < 0 && rowOf(from) > 0 ? from - SIZE : -1;
  if (to >= 0) trySwap(from, to);
});
for (const type of ['pointerup', 'pointercancel']) {
  ui.board.addEventListener(type, (event) => {
    if (event.pointerId === drag.id) drag.id = -1;
  });
}
ui.board.addEventListener('click', (event) => {
  const button = event.target.closest('.orb');
  if (!button) return;
  if (drag.used) {
    drag.used = false; // the drag already swapped
    return;
  }
  if (state.busy) return;
  if (state.game.over) {
    setStatus('The game is over. Press New game to play again.', 'info');
    return;
  }
  pick(Number(button.dataset.cell));
});

ui.board.addEventListener('keydown', (event) => {
  const steps = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  if (event.key === 'Escape') {
    state.selected = -1;
    sync();
    return;
  }
  if (!(event.key in steps)) return;
  event.preventDefault();
  if (state.busy) return;
  const [dx, dy] = steps[event.key];
  const col = colOf(state.focus) + dx;
  const row = rowOf(state.focus) + dy;
  if (col < 0 || col >= SIZE || row < 0 || row >= SIZE) return;
  const next = row * SIZE + col;
  if (state.selected === state.focus) trySwap(state.focus, next);
  else {
    state.focus = next;
    sync();
    orbs.get(state.game.ids[next]).focus();
  }
});
document.addEventListener('keydown', (event) => {
  if (dialogOpen() || event.ctrlKey || event.metaKey || event.altKey || event.target.closest?.('input, [role="radiogroup"]')) return;
  if (event.key === 'h' || event.key === 'H') hint();
});

$('hintBtn').addEventListener('click', hint);
$('newBtn').addEventListener('click', requestNew);
$('newBtnBottom').addEventListener('click', requestNew);

function saveSettings() {
  storageSet(SETTINGS_KEY, settings);
}

setSegmented(ui.modes, String(settings.colors));
bindSegmented(ui.modes, (value) => {
  settings.colors = Number(value);
  saveSettings();
  if (!state.busy && (state.game.moves === 0 || state.game.over)) newGame();
  else {
    renderHud();
    setStatus(MODES[settings.colors].label + ' from the next game. Press New game to start it.', 'info');
  }
});
for (const [id, key] of [['optSound', 'sound'], ['optSymbols', 'symbols'], ['optCount', 'count']]) {
  $(id).checked = Boolean(settings[key]);
  $(id).addEventListener('change', (event) => {
    settings[key] = event.target.checked;
    saveSettings();
    if (!state.busy) sync();
  });
}
window.addEventListener('pagehide', () => {
  if (!state.busy) persist();
});

/* ---------- start ---------- */

if (restore()) {
  rebuild();
  setStatus('Welcome back. ' + validMoves(state.game.board).length + ' swaps make a line.', 'info');
} else {
  newGame();
}
initPage();
