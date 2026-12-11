// Dots: DOM wiring. Rules, captures, grounding and the computer's moves live in core.js.
import {
  BLUE, LEVELS, PLAYER_NAMES, RED, SIZES, alive, canPlace, chooseMove, createGame, freePoints, other, play, pointName, replay, result,
  score, territory
} from './core.js';
import { createRng, randomSeed } from '../../../shared/kit.js';
import {
  bindSegmented, createSvg, dialogOpen, initPage, openDialog, playTones, setSegmented, setStatus, storageGet, storageSet, vibrate
} from '../../../shared/game.js';

const SAVE_KEY = 'games.dots.save';
const SETTINGS_KEY = 'games.dots.settings';
const BEST_KEY = 'games.dots.best';
const SAVE_VERSION = 1;
const HUMAN = RED; // against the computer you play Red and move first
const CPU_DELAY = 380;
const STEP = 10; // grid spacing in SVG units
const PAD = 8;
const $ = (id) => document.getElementById(id);

const storedSettings = storageGet(SETTINGS_KEY, {});
const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
const settings = {
  mode: 'cpu',
  level: 'normal',
  size: window.matchMedia?.('(max-width: 560px)').matches ? 'small' : 'medium',
  sound: true,
  confirm: coarse,
  showLast: true,
  ...(storedSettings && typeof storedSettings === 'object' ? storedSettings : {})
};
if (!SIZES[settings.size]) settings.size = 'small';
if (!LEVELS[settings.level]) settings.level = 'normal';
if (settings.mode !== 'cpu' && settings.mode !== 'duo') settings.mode = 'cpu';

const ui = { board: $('board'), modes: $('modes'), levels: $('levels'), sizes: $('sizes') };
const state = {
  game: null,
  size: settings.size,
  mode: settings.mode,
  level: settings.level,
  seed: 0,
  end: null, // { reason: 'full' | 'agreed' | 'ground', by }
  aim: -1, // the point aimed at with the keyboard or a first tap
  hover: -1, // the point under the mouse
  thinking: false
};
let cpuTimer = null;
let lastPointer = 'mouse';
const layers = {};

/* ---------- sounds (synthesized, see playTones) ---------- */

const SOUNDS = {
  red: [{ frequency: 720, slide: 560, ms: 55, type: 'triangle', gain: 0.07 }],
  blue: [{ frequency: 520, slide: 400, ms: 55, type: 'triangle', gain: 0.07 }],
  capture: [{ frequency: 523, ms: 80, type: 'triangle', gain: 0.07 }, { frequency: 659, ms: 80, at: 75, type: 'triangle', gain: 0.07 }, { frequency: 988, ms: 160, at: 150, type: 'triangle', gain: 0.07 }],
  captured: [{ frequency: 392, ms: 110, type: 'triangle', gain: 0.06 }, { frequency: 311, ms: 110, at: 100, type: 'triangle', gain: 0.06 }, { frequency: 233, ms: 200, at: 200, type: 'triangle', gain: 0.06 }],
  invalid: [{ frequency: 190, ms: 110, type: 'square', gain: 0.03 }],
  aim: [{ frequency: 1100, ms: 25, type: 'triangle', gain: 0.03 }],
  undo: [{ frequency: 520, slide: 380, ms: 60, type: 'triangle', gain: 0.045 }, { frequency: 380, slide: 300, ms: 50, at: 55, type: 'triangle', gain: 0.035 }],
  ground: [{ frequency: 300, slide: 120, ms: 260, type: 'sawtooth', gain: 0.03 }],
  start: [{ frequency: 523, ms: 70, type: 'triangle', gain: 0.05 }, { frequency: 659, ms: 90, at: 75, type: 'triangle', gain: 0.05 }],
  win: [{ frequency: 523, ms: 120 }, { frequency: 659, ms: 120, at: 110 }, { frequency: 784, ms: 120, at: 220 }, { frequency: 1047, ms: 340, at: 330 }],
  lose: [{ frequency: 440, ms: 160 }, { frequency: 370, ms: 160, at: 150 }, { frequency: 294, ms: 420, at: 300 }],
  draw: [{ frequency: 587, ms: 160 }, { frequency: 587, ms: 260, at: 190 }]
};

function sound(name) {
  if (settings.sound) playTones(SOUNDS[name]);
}

/* ---------- names ---------- */

const versusCpu = () => state.mode === 'cpu';
const nameOf = (player) => (versusCpu() ? (player === HUMAN ? 'You' : 'Computer') : PLAYER_NAMES[player]);
/** The player in a sentence: "you", "the computer", "Red", "Blue". */
const callOf = (player) => (versusCpu() ? (player === HUMAN ? 'you' : 'the computer') : PLAYER_NAMES[player]);
const over = () => state.end !== null;
const humanToMove = () => !over() && !state.thinking && (!versusCpu() || state.game.turn === HUMAN);

/* ---------- the board (SVG) ---------- */

const px = (index) => PAD + (index % state.game.w) * STEP;
const py = (index) => PAD + Math.floor(index / state.game.w) * STEP;

function buildBoard() {
  const { w, h } = state.game;
  const width = (w - 1) * STEP + PAD * 2;
  const height = (h - 1) * STEP + PAD * 2;
  ui.board.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
  document.body.style.setProperty('--board-ratio', String(width / height));
  let grid = '';
  for (let x = 0; x < w; x += 1) grid += 'M' + (PAD + x * STEP) + ' ' + PAD + 'V' + (height - PAD);
  for (let y = 0; y < h; y += 1) grid += 'M' + PAD + ' ' + (PAD + y * STEP) + 'H' + (width - PAD);
  layers.paper = createSvg('rect', { class: 'paper', x: 0, y: 0, width, height, rx: 4 });
  layers.grid = createSvg('path', { class: 'grid', d: grid });
  layers.fillRed = createSvg('path', { class: 'area red' });
  layers.fillBlue = createSvg('path', { class: 'area blue' });
  layers.lineRed = createSvg('path', { class: 'chain red' });
  layers.lineBlue = createSvg('path', { class: 'chain blue' });
  layers.dots = createSvg('g', { class: 'stones' });
  layers.last = createSvg('circle', { class: 'pt-last', r: 4.6 });
  layers.ghost = createSvg('circle', { class: 'pt-ghost', r: 2.8 });
  layers.aim = createSvg('circle', { class: 'pt-aim', r: 5.2 });
  ui.board.replaceChildren(layers.paper, layers.grid, layers.fillRed, layers.fillBlue, layers.lineRed, layers.lineBlue, layers.dots, layers.last, layers.ghost, layers.aim);
}

function areaPaths(player) {
  const { triangles, outline } = territory(state.game, player);
  const at = (i) => px(i) + ' ' + py(i);
  return {
    fill: triangles.map(([a, b, c]) => 'M' + at(a) + 'L' + at(b) + 'L' + at(c) + 'Z').join(''),
    line: outline.map(([a, b]) => 'M' + at(a) + 'L' + at(b)).join('')
  };
}

function renderBoard() {
  const { game } = state;
  const red = areaPaths(RED);
  const blue = areaPaths(BLUE);
  layers.fillRed.setAttribute('d', red.fill);
  layers.lineRed.setAttribute('d', red.line);
  layers.fillBlue.setAttribute('d', blue.fill);
  layers.lineBlue.setAttribute('d', blue.line);
  const last = game.moves[game.moves.length - 1];
  const dots = [];
  for (let i = 0; i < game.dot.length; i += 1) {
    const player = game.dot[i];
    if (!player) continue;
    const dead = !alive(game, i, player);
    dots.push(createSvg('circle', { class: 'stone ' + (player === RED ? 'red' : 'blue') + (dead ? ' dead' : '') + (i === last ? ' fresh' : ''), cx: px(i), cy: py(i), r: dead ? 2.2 : 2.8 }));
  }
  layers.dots.replaceChildren(...dots);
  layers.last.classList.toggle('on', settings.showLast && last !== undefined);
  if (last !== undefined) {
    layers.last.setAttribute('cx', String(px(last)));
    layers.last.setAttribute('cy', String(py(last)));
    layers.last.classList.toggle('blue', game.dot[last] === BLUE);
  }
  renderPointer();
}

/** The aim ring and the ghost dot under the mouse. */
function renderPointer() {
  const { game } = state;
  const turnClass = game.turn === RED ? 'red' : 'blue';
  const ghost = humanToMove() && state.hover >= 0 && canPlace(game, state.hover) ? state.hover : -1;
  layers.ghost.setAttribute('class', 'pt-ghost ' + turnClass + (ghost >= 0 ? ' on' : ''));
  if (ghost >= 0) {
    layers.ghost.setAttribute('cx', String(px(ghost)));
    layers.ghost.setAttribute('cy', String(py(ghost)));
  }
  const aim = !over() && state.aim >= 0 ? state.aim : -1;
  layers.aim.setAttribute('class', 'pt-aim ' + turnClass + (aim >= 0 ? ' on' : '') + (aim >= 0 && !canPlace(game, aim) ? ' blocked' : ''));
  if (aim >= 0) {
    layers.aim.setAttribute('cx', String(px(aim)));
    layers.aim.setAttribute('cy', String(py(aim)));
  }
  ui.board.setAttribute('aria-label', 'Board ' + game.w + ' by ' + game.h + ' points' +
    (aim >= 0 ? ', aiming at ' + pointName(game, aim) + (canPlace(game, aim) ? ', free' : ', not free') : '') + '. Arrows aim, Enter places.');
}

function renderHud() {
  const { game } = state;
  const final = over() ? result(game, state.end) : null;
  const points = final ? final.points : score(game);
  $('hudTurn').textContent = final ? (final.winner ? nameOf(final.winner) + (versusCpu() && final.winner === HUMAN ? ' win' : ' wins') : 'Draw') : state.thinking ? 'Thinking' : nameOf(game.turn);
  $('hudTurn').className = 'hud-value ' + (final ? (final.winner === RED ? 'red' : final.winner === BLUE ? 'blue' : '') : game.turn === RED ? 'red' : 'blue');
  $('hudRed').textContent = String(points[RED]);
  $('hudBlue').textContent = String(points[BLUE]);
  $('hudRedLabel').textContent = versusCpu() ? 'You take' : 'Red takes';
  $('hudBlueLabel').textContent = versusCpu() ? 'CPU takes' : 'Blue takes';
  $('hudFree').textContent = String(freePoints(game));
  $('undoBtn').disabled = over() || state.thinking || !undoCount();
  $('groundBtn').disabled = !humanToMove() || !game.moves.length;
  $('endBtn').disabled = !humanToMove() || !game.moves.length;
  const record = readRecord();
  $('record').textContent = record.wins + 'W · ' + record.losses + 'L' + (record.draws ? ' · ' + record.draws + 'D' : '');
  ui.levels.hidden = settings.mode !== 'cpu';
  $('newHelper').textContent = settings.mode === 'cpu'
    ? 'You play Red and move first. 39×32 is the classic tournament board.'
    : 'Two players on one device: Red moves first. 39×32 is the classic tournament board.';
}

function render() {
  renderBoard();
  renderHud();
}

/* ---------- record ---------- */

function readRecord() {
  const raw = storageGet(BEST_KEY, {});
  const count = (value) => (Number.isInteger(value) && value >= 0 ? value : 0);
  return { wins: count(raw?.wins), losses: count(raw?.losses), draws: count(raw?.draws) };
}

/* ---------- save and restore ---------- */

function persist() {
  if (!state.game) return;
  storageSet(SAVE_KEY, {
    version: SAVE_VERSION,
    active: !over() && state.game.moves.length > 0,
    size: state.size,
    mode: state.mode,
    level: state.level,
    seed: state.seed,
    moves: state.game.moves,
    end: state.end
  });
}

function restore(saved) {
  if (!saved || typeof saved !== 'object' || saved.version !== SAVE_VERSION) return false;
  const size = SIZES[saved.size];
  if (!size || !LEVELS[saved.level] || (saved.mode !== 'cpu' && saved.mode !== 'duo') || !Array.isArray(saved.moves)) return false;
  if (!saved.moves.every(Number.isInteger) || !Number.isInteger(saved.seed)) return false;
  const game = replay(size.w, size.h, saved.moves);
  if (!game) return false;
  let end = null;
  if (saved.end) {
    const { reason, by } = saved.end;
    if (!['full', 'agreed', 'ground'].includes(reason) || (reason === 'ground' && by !== RED && by !== BLUE)) return false;
    end = reason === 'ground' ? { reason, by } : { reason };
  }
  Object.assign(state, { game, size: saved.size, mode: saved.mode, level: saved.level, seed: saved.seed >>> 0, end, aim: -1, hover: -1, thinking: false });
  // The switches show the game on the board.
  Object.assign(settings, { size: saved.size, mode: saved.mode, level: saved.level });
  return true;
}

/* ---------- playing ---------- */

function newGame() {
  clearTimeout(cpuTimer);
  const size = SIZES[settings.size];
  Object.assign(state, {
    game: createGame(size.w, size.h),
    size: settings.size,
    mode: settings.mode,
    level: settings.level,
    seed: randomSeed(),
    end: null,
    aim: -1,
    hover: -1,
    thinking: false
  });
  buildBoard();
  render();
  persist();
  sound('start');
  setStatus('New ' + size.label + ' board. ' + (versusCpu() ? 'You are Red and move first: tap a point where lines cross.' : 'Red moves first: tap a point where lines cross.'), 'info');
}

function describeMove(move) {
  const name = nameOf(move.player);
  const parts = [];
  for (const item of move.captures) {
    const taker = nameOf(item.by);
    if (item.by === move.player) {
      parts.push(taker + (taker === 'You' ? ' surround ' : ' surrounds ') + item.dots + ' dot(s)' + (item.freed ? ' and free(s) ' + item.freed + ' of ' + (taker === 'You' ? 'yours' : 'its own') : '') + '!');
    } else {
      parts.push((move.player === HUMAN && versusCpu() ? 'Your dot' : name + '\'s dot') + ' landed in a house and was captured.');
    }
  }
  return parts.join(' ');
}

/** Sounds and the status line after a move; then the end check and the computer's reply. */
function afterMove(move) {
  const mine = move.captures.filter((item) => item.by === move.player).reduce((sum, item) => sum + item.dots, 0);
  const lost = move.captures.filter((item) => item.by !== move.player).reduce((sum, item) => sum + item.dots, 0);
  const humanSide = !versusCpu() || move.player === HUMAN;
  if (mine) {
    sound(humanSide ? 'capture' : 'captured');
    vibrate(humanSide ? [20, 30, 20] : [60]);
  } else if (lost) {
    sound(humanSide ? 'captured' : 'capture');
  } else {
    sound(move.player === RED ? 'red' : 'blue');
  }
  const captures = describeMove(move);
  render();
  persist();
  if (freePoints(state.game) === 0) {
    finish({ reason: 'full' });
    return;
  }
  const where = pointName(state.game, move.index);
  if (versusCpu() && state.game.turn !== HUMAN) {
    setStatus((captures ? captures + ' ' : 'Dot at ' + where + '. ') + 'The computer is thinking…', mine ? 'success' : lost ? 'warning' : 'info');
    scheduleCpu();
  } else if (versusCpu()) {
    setStatus('The computer played ' + where + '. ' + (captures ? captures + ' ' : '') + 'Your move.', mine ? 'error' : lost ? 'success' : 'info');
  } else {
    setStatus(PLAYER_NAMES[move.player] + ' at ' + where + '. ' + (captures ? captures + ' ' : '') + PLAYER_NAMES[state.game.turn] + ' to move.', move.captures.length ? 'success' : 'info');
  }
}

function humanMove(index) {
  if (over()) {
    setStatus('The game is over. Press New game to play again.', 'info');
    return;
  }
  if (!humanToMove()) {
    setStatus('Wait for the computer\'s move.', 'warning');
    return;
  }
  const { game } = state;
  if (!canPlace(game, index)) {
    sound('invalid');
    setStatus(game.dot[index] ? 'That point is taken. Pick a free point.' : 'That point is inside a captured area: no dots may go there.', 'warning');
    return;
  }
  state.aim = index;
  afterMove(play(game, index));
}

function scheduleCpu() {
  state.thinking = true;
  renderHud();
  clearTimeout(cpuTimer);
  cpuTimer = setTimeout(cpuMove, CPU_DELAY);
}

function cpuMove() {
  cpuTimer = null;
  state.thinking = false;
  if (over() || !versusCpu() || state.game.turn === HUMAN) return;
  // A fresh RNG per move, seeded from the game, so a reloaded game continues the same way.
  const index = chooseMove(state.game, state.level, createRng(state.seed + state.game.moves.length * 7919));
  if (index < 0) {
    finish({ reason: 'full' });
    return;
  }
  afterMove(play(state.game, index));
}

/** Moves to take back: in a game against the computer, your last move and its reply. */
function undoCount() {
  const count = state.game.moves.length;
  if (!versusCpu()) return count ? 1 : 0;
  if (state.game.turn === HUMAN) return count >= 2 ? 2 : 0;
  return count ? 1 : 0;
}

function undo() {
  const count = undoCount();
  if (!count || over() || state.thinking) return;
  const { w, h, moves } = state.game;
  state.game = replay(w, h, moves.slice(0, moves.length - count));
  state.aim = -1;
  sound('undo');
  render();
  persist();
  setStatus('Taken back. ' + nameOf(state.game.turn) + (versusCpu() ? ' — your move.' : ' to move.'), 'info');
}

async function finish(end) {
  clearTimeout(cpuTimer);
  state.thinking = false;
  state.end = end;
  state.aim = -1;
  const final = result(state.game, end);
  if (versusCpu()) {
    const record = readRecord();
    if (!final.winner) record.draws += 1;
    else if (final.winner === HUMAN) record.wins += 1;
    else record.losses += 1;
    storageSet(BEST_KEY, record);
  }
  render();
  persist();
  const { points, winner, bonus } = final;
  const scoreLine = 'Red ' + points[RED] + ' : ' + points[BLUE] + ' Blue';
  const grounded = callOf(end.by);
  const why = end.reason === 'full' ? 'The board is full.' : end.reason === 'agreed' ? 'Ended by agreement.'
    : grounded[0].toUpperCase() + grounded.slice(1) + ' grounded: ' + bonus + ' unlinked dot(s) went to ' + callOf(other(end.by)) + '.';
  const title = !winner ? 'Draw' : versusCpu() ? (winner === HUMAN ? 'You win' : 'The computer wins') : PLAYER_NAMES[winner] + ' wins';
  sound(!winner ? 'draw' : versusCpu() && winner !== HUMAN ? 'lose' : 'win');
  vibrate([30, 60, 30]);
  setStatus(why + ' ' + title + ', ' + scoreLine + '.', !winner ? 'info' : versusCpu() && winner !== HUMAN ? 'error' : 'success');
  const game = state.game;
  await new Promise((resolve) => setTimeout(resolve, 900));
  if (state.game !== game || dialogOpen()) return;
  const again = await openDialog({
    title,
    text: why,
    details: [['Red', String(points[RED])], ['Blue', String(points[BLUE])], ['Moves', String(game.moves.length)]],
    actions: [{ label: 'Close', value: false, kind: 'ghost' }, { label: 'New game', value: true, kind: 'primary' }],
    dismissValue: false
  });
  if (again) newGame();
}

async function ground() {
  if (!humanToMove() || !state.game.moves.length) return;
  const player = state.game.turn;
  const preview = result(state.game, { reason: 'ground', by: player });
  const who = versusCpu() ? 'your' : PLAYER_NAMES[player] + '\'s';
  const ok = await openDialog({
    title: 'Ground and finish?',
    text: 'The game ends now. ' + preview.bonus + ' of ' + who + ' dots are not linked to the edge and go to ' + callOf(other(player)) + '.',
    details: [['Red', String(preview.points[RED])], ['Blue', String(preview.points[BLUE])]],
    actions: [{ label: 'Play on', value: false, kind: 'ghost' }, { label: 'Ground', value: true, kind: 'primary' }],
    dismissValue: false
  });
  if (!ok || !humanToMove()) return;
  sound('ground');
  finish({ reason: 'ground', by: player });
}

async function endByAgreement() {
  if (!humanToMove() || !state.game.moves.length) return;
  const points = score(state.game);
  if (versusCpu()) {
    if (points[BLUE] < points[HUMAN]) {
      sound('invalid');
      setStatus('The computer will not agree while it is behind. Play on, or press Ground to finish.', 'warning');
      return;
    }
  }
  const ok = await openDialog({
    title: 'End the game here?',
    text: versusCpu() ? 'The computer agrees. The score stays as it is.' : 'Both players agree to stop. The score stays as it is.',
    details: [['Red', String(points[RED])], ['Blue', String(points[BLUE])]],
    actions: [{ label: 'Play on', value: false, kind: 'ghost' }, { label: 'End game', value: true, kind: 'primary' }],
    dismissValue: false
  });
  if (ok && humanToMove()) finish({ reason: 'agreed' });
}

async function requestNew() {
  if (!over() && state.game.moves.length) {
    const ok = await openDialog({
      title: 'New game?',
      text: 'The current game is abandoned. It does not count as a loss.',
      actions: [{ label: 'Keep playing', value: false, kind: 'ghost' }, { label: 'New game', value: true, kind: 'primary' }],
      dismissValue: false
    });
    if (!ok) return;
  }
  newGame();
}

/* ---------- input ---------- */

function pointFromEvent(event) {
  const rect = ui.board.getBoundingClientRect();
  const box = ui.board.viewBox.baseVal;
  if (!rect.width || !box.width) return -1;
  const x = Math.round((((event.clientX - rect.left) / rect.width) * box.width - PAD) / STEP);
  const y = Math.round((((event.clientY - rect.top) / rect.height) * box.height - PAD) / STEP);
  const { w, h } = state.game;
  return x >= 0 && y >= 0 && x < w && y < h ? y * w + x : -1;
}

ui.board.addEventListener('pointerdown', (event) => {
  lastPointer = event.pointerType || 'mouse';
});
ui.board.addEventListener('click', (event) => {
  const point = pointFromEvent(event);
  if (point < 0) return;
  const touch = lastPointer === 'touch' || lastPointer === 'pen';
  lastPointer = 'mouse';
  if (touch && settings.confirm && state.aim !== point && humanToMove()) {
    state.aim = point;
    renderPointer();
    sound('aim');
    setStatus(canPlace(state.game, point) ? 'Aiming at ' + pointName(state.game, point) + '. Tap it again to place your dot.' : 'That point is not free. Tap a free point.', canPlace(state.game, point) ? 'info' : 'warning');
    return;
  }
  humanMove(point);
});
ui.board.addEventListener('pointermove', (event) => {
  if (event.pointerType !== 'mouse') return;
  const point = pointFromEvent(event);
  if (point !== state.hover) {
    state.hover = point;
    renderPointer();
  }
});
ui.board.addEventListener('pointerleave', () => {
  state.hover = -1;
  renderPointer();
});
ui.board.addEventListener('keydown', (event) => {
  const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
  const { w, h, moves } = state.game;
  if (step) {
    event.preventDefault();
    const from = state.aim >= 0 ? state.aim : moves.length ? moves[moves.length - 1] : Math.floor(h / 2) * w + Math.floor(w / 2);
    const x = Math.min(w - 1, Math.max(0, (from % w) + (state.aim >= 0 ? step[0] : 0)));
    const y = Math.min(h - 1, Math.max(0, Math.floor(from / w) + (state.aim >= 0 ? step[1] : 0)));
    state.aim = y * w + x;
    renderPointer();
  } else if ((event.key === 'Enter' || event.key === ' ') && state.aim >= 0) {
    event.preventDefault();
    humanMove(state.aim);
  }
});

$('undoBtn').addEventListener('click', undo);
$('groundBtn').addEventListener('click', ground);
$('endBtn').addEventListener('click', endByAgreement);
$('newBtn').addEventListener('click', requestNew);

function saveSettings() {
  storageSet(SETTINGS_KEY, settings);
}

/** A change of mode, level or size starts a new game at once while nothing has been played yet. */
function choose(key, value, label) {
  settings[key] = value;
  saveSettings();
  if (!state.game.moves.length && !over()) newGame();
  else {
    renderHud();
    setStatus(label + ' from the next game. Press New game to start it.', 'info');
  }
}

setSegmented(ui.modes, settings.mode);
setSegmented(ui.levels, settings.level);
setSegmented(ui.sizes, settings.size);
bindSegmented(ui.modes, (value) => choose('mode', value, value === 'cpu' ? 'Against the computer' : 'Two players'));
bindSegmented(ui.levels, (value) => choose('level', value, LEVELS[value].label + ' computer'));
bindSegmented(ui.sizes, (value) => choose('size', value, 'The ' + SIZES[value].label + ' board'));
for (const [id, key] of [['optSound', 'sound'], ['optConfirm', 'confirm'], ['optLast', 'showLast']]) {
  $(id).checked = Boolean(settings[key]);
  $(id).addEventListener('change', (event) => {
    settings[key] = event.target.checked;
    saveSettings();
    if (state.aim >= 0 && key === 'confirm') state.aim = -1;
    renderBoard();
  });
}

document.addEventListener('keydown', (event) => {
  if (dialogOpen() || !event.ctrlKey || event.altKey || event.metaKey) return;
  if (event.key === 'z' || event.key === 'Z') {
    event.preventDefault();
    undo();
  }
});
window.addEventListener('pagehide', persist);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) persist();
});

/* ---------- start ---------- */

if (restore(storageGet(SAVE_KEY, null))) {
  setSegmented(ui.modes, settings.mode);
  setSegmented(ui.levels, settings.level);
  setSegmented(ui.sizes, settings.size);
  buildBoard();
  render();
  if (over()) {
    const final = result(state.game, state.end);
    setStatus('The last game is over: Red ' + final.points[RED] + ' : ' + final.points[BLUE] + ' Blue. Press New game to play again.', 'info');
  } else if (versusCpu() && state.game.turn !== HUMAN) {
    setStatus('Welcome back. The computer is thinking…', 'info');
    scheduleCpu();
  } else {
    setStatus('Welcome back. ' + (versusCpu() ? 'Your move.' : PLAYER_NAMES[state.game.turn] + ' to move.'), 'info');
  }
} else {
  newGame();
}
initPage();
