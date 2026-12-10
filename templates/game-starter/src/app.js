// __TITLE__: DOM wiring. Rules live in core.js; shared helpers in shared/game.js (see STYLE_GUIDE.md).
import { SIZE, generate, isClear, press } from './core.js';
import { formatClock, randomSeed } from '../../../shared/kit.js';
import { createNode, createStopwatch, initPage, openDialog, pauseWhenHidden, setStatus, storageGet, storageSet } from '../../../shared/game.js';

const SAVE_KEY = 'games.__NAME__.save';
const $ = (id) => document.getElementById(id);
const cells = [];
let game = { grid: [], history: [], solved: false };
const watch = createStopwatch((ms) => {
  $('hudTime').textContent = formatClock(ms);
});
pauseWhenHidden(watch, () => !game.solved);

function render() {
  cells.forEach((cell, index) => {
    cell.classList.toggle('on', game.grid[index]);
    cell.setAttribute('aria-pressed', String(game.grid[index]));
  });
  $('hudMoves').textContent = String(game.history.length);
  $('undoBtn').disabled = !game.history.length || game.solved;
}

function persist() {
  storageSet(SAVE_KEY, { active: !game.solved && game.history.length > 0, grid: game.grid, history: game.history, elapsed: Math.round(watch.elapsed()) });
}

function newGame() {
  game = { grid: generate(randomSeed()), history: [], solved: false };
  watch.reset(0);
  watch.start();
  render();
  persist();
  setStatus('New board. Switch every light off.', 'info');
}

async function tapCell(index) {
  if (game.solved) return;
  game.history.push(index);
  game.grid = press(game.grid, index);
  render();
  if (isClear(game.grid)) {
    game.solved = true;
    watch.stop();
    persist();
    setStatus('Solved in ' + game.history.length + ' moves.', 'success');
    const again = await openDialog({
      title: 'Solved',
      details: [['Moves', String(game.history.length)], ['Time', formatClock(watch.elapsed())]],
      actions: [{ label: 'Close', value: false, kind: 'ghost' }, { label: 'New game', value: true, kind: 'primary' }],
      dismissValue: false
    });
    if (again) newGame();
    return;
  }
  persist();
}

for (let index = 0; index < SIZE * SIZE; index += 1) {
  const cell = createNode('button', 'light');
  cell.type = 'button';
  cell.dataset.index = String(index);
  cell.setAttribute('aria-label', 'Light ' + (index + 1));
  cell.addEventListener('click', () => tapCell(index));
  cells.push(cell);
  $('board').append(cell);
}
$('newBtn').addEventListener('click', newGame);
$('undoBtn').addEventListener('click', () => {
  if (!game.history.length || game.solved) return;
  game.grid = press(game.grid, game.history.pop());
  render();
  persist();
});
window.addEventListener('pagehide', persist);

const saved = storageGet(SAVE_KEY, null);
if (saved?.active && Array.isArray(saved.grid) && saved.grid.length === SIZE * SIZE) {
  game = { grid: saved.grid.map(Boolean), history: Array.isArray(saved.history) ? saved.history : [], solved: false };
  watch.reset(Number(saved.elapsed) || 0);
  watch.start();
  render();
  setStatus('Welcome back. Your board is restored.', 'info');
} else {
  newGame();
}
initPage();
