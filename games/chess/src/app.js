// Chess: DOM wiring. Rules, notation and the engine live in core.js; the engine runs in a Web Worker
// built from chessKernel.toString(), with the main thread as a fallback.
import { ChessGame, LEVELS, chessKernel, think } from './core.js';
import {
  bindSegmented, copyText, createNode, createSvg, dialogOpen, downloadText, initPage, openDialog, playTones, setSegmented,
  setStatus, storageGet, storageSet, vibrate
} from '../../../shared/game.js';

const SAVE_KEY = 'games.chess.save';
const SETTINGS_KEY = 'games.chess.settings';
const ENGINE_MIN_DELAY_MS = 450;
const PIECE_NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const COLOR_NAMES = { w: 'White', b: 'Black' };
const $ = (id) => document.getElementById(id);

const settings = { mode: 'engine', side: 'w', level: 3, sound: true, showLegal: true, coords: true, autoFlip: false, ...storageGet(SETTINGS_KEY, {}) };
const state = {
  game: new ChessGame(),
  mode: 'engine',
  human: 'w',
  level: 3,
  flipped: false,
  selected: -1,
  targets: [],
  hint: null,
  lastMove: null,
  thinking: false,
  generation: 0,
  arrived: -1
};
const ui = {
  board: $('board'),
  top: $('playerTop'),
  bottom: $('playerBottom'),
  moveList: $('moveList'),
  engineInfo: $('engineInfo')
};
const squares = [];
let drag = null;
let lastPointerDown = -Infinity;

const levelInfo = (level) => LEVELS[Math.min(5, Math.max(1, Number(level) || 3)) - 1];
const squareName = (index) => 'abcdefgh'[index % 8] + (8 - Math.floor(index / 8));
const squareIndex = (name) => (8 - Number(name[1])) * 8 + name.charCodeAt(0) - 97;
const opposite = (color) => (color === 'w' ? 'b' : 'w');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/* ---------- engine (worker with a main-thread fallback) ---------- */

let worker = null;
let workerBroken = false;
let nextJob = 0;
const jobs = new Map();

function runOnPage(job) {
  setTimeout(() => {
    try {
      job.resolve(think(job.request));
    } catch (error) {
      job.resolve({ error: String(error.message ?? error) });
    }
  }, 30);
}

function startWorker() {
  if (worker || workerBroken || typeof Worker === 'undefined') return worker;
  try {
    const source = '(' + chessKernel.toString() + ')().workerMain(self);';
    const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    worker = new Worker(url);
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    worker.onmessage = (event) => {
      const job = jobs.get(event.data.id);
      if (!job) return;
      jobs.delete(event.data.id);
      job.resolve(event.data);
    };
    worker.onerror = (event) => {
      event.preventDefault?.();
      workerBroken = true;
      worker?.terminate();
      worker = null;
      const waiting = [...jobs.values()];
      jobs.clear();
      waiting.forEach(runOnPage);
    };
  } catch {
    workerBroken = true;
    worker = null;
  }
  return worker;
}

function askEngine(request) {
  return new Promise((resolve) => {
    const job = { request: { ...request, id: ++nextJob }, resolve };
    if (startWorker()) {
      jobs.set(job.request.id, job);
      worker.postMessage(job.request);
    } else {
      runOnPage(job);
    }
  });
}

/** Cancels any search: results that arrive later are ignored, a busy worker is replaced. */
function stopEngine() {
  state.generation += 1;
  state.thinking = false;
  if (worker && jobs.size) {
    worker.terminate();
    worker = null;
    for (const job of jobs.values()) job.resolve({ cancelled: true });
    jobs.clear();
  }
}

function describeScore(result, forColor) {
  if (!result || result.uci === undefined) return '';
  const sign = forColor === 'w' ? 1 : -1;
  if (result.mate) return 'mate in ' + Math.abs(result.mate) + (result.mate * sign > 0 ? ' for White' : ' for Black');
  const pawns = (result.score * sign) / 100;
  return (pawns >= 0 ? '+' : '') + pawns.toFixed(2);
}

/* ---------- sounds (synthesized, see playTones) ---------- */

const SOUNDS = {
  move: [{ frequency: 620, slide: 420, ms: 70, type: 'triangle', gain: 0.09 }],
  capture: [{ frequency: 330, slide: 180, ms: 110, type: 'square', gain: 0.035 }, { frequency: 760, slide: 520, ms: 60, at: 10, type: 'triangle', gain: 0.06 }],
  castle: [{ frequency: 600, slide: 420, ms: 60, type: 'triangle', gain: 0.08 }, { frequency: 600, slide: 420, ms: 60, at: 90, type: 'triangle', gain: 0.08 }],
  check: [{ frequency: 880, ms: 90, type: 'triangle', gain: 0.07 }, { frequency: 1175, ms: 140, at: 85, type: 'triangle', gain: 0.07 }],
  promote: [{ frequency: 523, ms: 80, type: 'triangle', gain: 0.07 }, { frequency: 784, ms: 80, at: 70, type: 'triangle', gain: 0.07 }, { frequency: 1047, ms: 130, at: 140, type: 'triangle', gain: 0.07 }],
  win: [{ frequency: 523, ms: 120 }, { frequency: 659, ms: 120, at: 110 }, { frequency: 784, ms: 120, at: 220 }, { frequency: 1047, ms: 320, at: 330 }],
  lose: [{ frequency: 440, ms: 160 }, { frequency: 370, ms: 160, at: 150 }, { frequency: 294, ms: 380, at: 300 }],
  draw: [{ frequency: 587, ms: 160 }, { frequency: 587, ms: 260, at: 190 }],
  load: [{ frequency: 700, slide: 1100, ms: 120, type: 'triangle', gain: 0.05 }]
};

function sound(name) {
  if (settings.sound) playTones(SOUNDS[name]);
}

function moveSound(record) {
  const status = state.game.status();
  if (status.over) return; // the game-over jingle follows
  if (status.check) sound('check');
  else if (record.promotion) sound('promote');
  else if (record.captured) sound('capture');
  else if (record.piece === 'k' && Math.abs(record.from - record.to) === 2) sound('castle');
  else sound('move');
}

/* ---------- board ---------- */

function buildBoard() {
  for (let display = 0; display < 64; display += 1) {
    const square = createNode('button', 'sq');
    square.type = 'button';
    square.tabIndex = display === 56 ? 0 : -1;
    square.append(createNode('span', 'mark'), createNode('span', 'coord-rank'), createNode('span', 'coord-file'));
    squares.push(square);
    ui.board.append(square);
  }
}

function pieceSvg(piece, extra = '') {
  const svg = createSvg('svg', { class: 'piece ' + piece.color + (extra ? ' ' + extra : ''), viewBox: '0 0 100 100', 'aria-hidden': 'true', focusable: 'false' });
  svg.append(createSvg('use', { href: '#pc-' + piece.type }));
  return svg;
}

/** White at the bottom? */
function whiteBottom() {
  let bottom = 'w';
  if (state.mode === 'engine') bottom = state.human;
  else if (settings.autoFlip) bottom = state.game.turn;
  return (bottom === 'w') !== state.flipped;
}

function humanCanMove() {
  if (state.thinking || state.game.status().over || dialogOpen()) return false;
  return state.mode === 'local' || state.game.turn === state.human;
}

function render() {
  const game = state.game;
  const board = game.board();
  const status = game.status();
  const whiteDown = whiteBottom();
  const targets = new Map(state.targets.map((move) => [move.to, move]));
  const checkSquare = status.check ? game.kingSquare(game.turn) : -1;
  squares.forEach((button, display) => {
    const index = whiteDown ? display : 63 - display;
    const piece = board[index];
    const row = Math.floor(display / 8);
    const col = display % 8;
    button.dataset.square = String(index);
    const light = (Math.floor(index / 8) + (index % 8)) % 2 === 0;
    const target = targets.get(index);
    button.className = 'sq ' + (light ? 'light' : 'dark') +
      (index === state.selected ? ' selected' : '') +
      (state.lastMove && (index === state.lastMove.from || index === state.lastMove.to) ? ' last' : '') +
      (settings.showLegal && target ? (target.capture || board[index] ? ' target capture' : ' target') : '') +
      (state.hint && (index === state.hint.from || index === state.hint.to) ? ' hint' : '') +
      (index === checkSquare ? (status.reason === 'checkmate' ? ' check mated' : ' check') : '');
    const key = piece ? piece.color + piece.type : '';
    if (button.dataset.piece !== key || index === state.arrived) {
      button.querySelector('svg.piece')?.remove();
      if (piece) button.prepend(pieceSvg(piece, index === state.arrived ? 'arrive' : ''));
      button.dataset.piece = key;
    }
    button.querySelector('.coord-rank').textContent = settings.coords && col === 0 ? String(8 - Math.floor(index / 8)) : '';
    button.querySelector('.coord-file').textContent = settings.coords && row === 7 ? 'abcdefgh'[index % 8] : '';
    button.setAttribute('aria-label', squareName(index) + ', ' + (piece ? COLOR_NAMES[piece.color].toLowerCase() + ' ' + PIECE_NAMES[piece.type] : 'empty') +
      (target ? ', move here' : '') + (index === state.selected ? ', selected' : ''));
  });
  state.arrived = -1;
  ui.board.classList.toggle('busy', state.thinking);
  renderPlayers(whiteDown, status);
  renderMoves();
  renderResult(status);
  const canUndo = state.game.records.length > 0 && (state.mode === 'local' || state.game.records.some((record) => record.color === state.human));
  $('undoBtn').disabled = !canUndo && !state.thinking;
  $('hintBtn').disabled = !humanCanMove();
}

/** A badge on the board while the game is over, so the final position and the result stay in view. */
function renderResult(status) {
  const badge = $('resultBadge');
  badge.hidden = !status.over;
  ui.board.classList.toggle('over', status.over);
  if (!status.over) return;
  badge.dataset.kind = status.winner ? 'mate' : 'draw';
  badge.querySelector('.result-title').textContent = status.reason === 'checkmate' ? 'Checkmate' : status.reason === 'stalemate' ? 'Stalemate' : 'Draw';
  const line = status.winner ? COLOR_NAMES[status.winner] + ' wins' : status.reason[0].toUpperCase() + status.reason.slice(1);
  badge.querySelector('.result-line').textContent = line + ' · ' + status.result;
}

function playerName(color) {
  if (state.mode === 'local') return COLOR_NAMES[color];
  if (color === state.human) return 'You · ' + COLOR_NAMES[color];
  return 'Engine · ' + levelInfo(state.level).name;
}

function renderPlayers(whiteDown, status) {
  const { taken, balance } = state.game.material();
  for (const [strip, color] of [[ui.bottom, whiteDown ? 'w' : 'b'], [ui.top, whiteDown ? 'b' : 'w']]) {
    strip.dataset.color = color;
    strip.querySelector('.player-name').textContent = playerName(color);
    strip.classList.toggle('turn', !status.over && state.game.turn === color);
    strip.classList.toggle('thinking-on', state.thinking && state.game.turn === color);
    const box = strip.querySelector('.taken');
    box.replaceChildren(...taken[opposite(color)].map((type) => pieceSvg({ color: opposite(color), type }, 'mini')));
    const lead = color === 'w' ? balance : -balance;
    strip.querySelector('.balance').textContent = lead > 0 ? '+' + lead : '';
  }
}

function renderMoves() {
  const records = state.game.records;
  const blackFirst = state.game.startFen.split(' ')[1] === 'b';
  ui.moveList.replaceChildren();
  let row = null;
  records.forEach((record, i) => {
    if (record.color === 'w' || !row) {
      row = createNode('li', 'move-row');
      row.append(createNode('span', 'move-no', String(Math.floor((i + (blackFirst ? 1 : 0)) / 2) + 1) + '.'));
      if (record.color === 'b') row.append(createNode('span', 'move-san', '…'));
      ui.moveList.append(row);
    }
    const san = createNode('span', 'move-san' + (i === records.length - 1 ? ' current' : ''), record.san);
    row.append(san);
  });
  $('movesEmpty').hidden = records.length > 0;
  $('moveCount').textContent = String(Math.ceil(records.length / 2));
  ui.moveList.scrollTop = ui.moveList.scrollHeight;
}

/* ---------- moves ---------- */

function clearSelection() {
  state.selected = -1;
  state.targets = [];
}

function select(index) {
  state.selected = index;
  state.targets = state.game.movesFrom(index);
  state.hint = null;
}

function ownPiece(index) {
  const piece = state.game.board()[index];
  return piece && piece.color === state.game.turn && (state.mode === 'local' || piece.color === state.human);
}

/** A tap or click on a square. Returns true when it started or kept a selection on that square. */
function pressSquare(index, { toggle = true } = {}) {
  if (!humanCanMove()) {
    if (state.thinking) setStatus('Wait for the engine to move.', 'warning');
    return false;
  }
  if (state.selected >= 0 && state.targets.some((move) => move.to === index)) {
    tryMove(state.selected, index);
    return false;
  }
  if (ownPiece(index)) {
    if (state.selected === index && toggle) clearSelection();
    else select(index);
    render();
    return state.selected === index;
  }
  if (state.selected >= 0) {
    clearSelection();
    render();
  }
  return false;
}

async function tryMove(from, to) {
  const options = state.game.movesFrom(from).filter((move) => move.to === to);
  if (!options.length) return;
  let choice = options[0];
  if (options.length > 1) {
    const promotion = await choosePromotion(state.game.turn);
    if (!promotion) {
      render();
      return;
    }
    choice = options.find((move) => move.promotion === promotion) ?? options[0];
  }
  const record = state.game.play(choice.uci);
  if (record) afterMove(record, false);
}

function afterMove(record, byEngine) {
  state.lastMove = { from: record.from, to: record.to };
  state.arrived = record.to;
  clearSelection();
  state.hint = null;
  vibrate(byEngine ? [6] : 10);
  moveSound(record);
  render();
  persist();
  const status = state.game.status();
  if (status.over) {
    gameOver(status, true);
    return;
  }
  announceTurn(byEngine ? 'Engine played ' + record.san + '.' : '');
  maybeEngineMove();
}

function announceTurn(prefix = '') {
  const status = state.game.status();
  const turn = state.game.turn;
  let text;
  if (state.mode === 'engine') text = turn === state.human ? (status.check ? 'Check! Your move.' : 'Your move.') : levelInfo(state.level).name + ' is thinking…';
  else text = COLOR_NAMES[turn] + ' to move' + (status.check ? ' — check!' : '.');
  setStatus((prefix ? prefix + ' ' : '') + text, status.check ? 'warning' : 'info');
}

function resultText(status) {
  if (!status.winner) return 'Draw by ' + status.reason + '.';
  const winner = COLOR_NAMES[status.winner];
  if (state.mode === 'engine') return (status.winner === state.human ? 'You win' : 'The engine wins') + ' by ' + status.reason + '.';
  return winner + ' wins by ' + status.reason + '.';
}

const RESULT_DIALOG_DELAY_MS = 1600;

async function gameOver(status, withDialog) {
  const game = state.game;
  const headline = status.reason === 'checkmate' ? 'Checkmate! ' + resultText(status).replace(' by checkmate', '') : 'Game over: ' + resultText(status);
  setStatus(headline + ' Result ' + status.result + '.',
    status.winner && state.mode === 'engine' && status.winner !== state.human ? 'error' : 'success');
  render();
  if (!withDialog) return;
  vibrate([30, 60, 30]);
  if (!status.winner) sound('draw');
  else sound(state.mode === 'engine' && status.winner !== state.human ? 'lose' : 'win');
  // Let the final position (the mated king, the badge) be seen before the summary covers the board.
  await sleep(RESULT_DIALOG_DELAY_MS);
  if (state.game !== game || dialogOpen() || !game.status().over) return;
  const again = await openDialog({
    title: status.reason === 'checkmate' ? 'Checkmate' : status.reason === 'stalemate' ? 'Stalemate' : 'Draw',
    text: resultText(status),
    details: [['Result', status.result], ['Moves', String(Math.ceil(game.records.length / 2))], ['Mode', state.mode === 'engine' ? 'Level ' + state.level : '2 players']],
    actions: [{ label: 'View board', value: false, kind: 'ghost' }, { label: 'New game', value: true, kind: 'primary' }],
    dismissValue: false
  });
  if (again) newGame(false);
}

async function maybeEngineMove() {
  const game = state.game;
  if (state.mode !== 'engine' || game.status().over || game.turn === state.human) return;
  const generation = ++state.generation;
  state.thinking = true;
  render();
  announceTurn();
  const started = performance.now();
  const result = await askEngine({ fen: game.startFen, moves: game.uciMoves(), level: state.level });
  const wait = ENGINE_MIN_DELAY_MS - (performance.now() - started);
  if (wait > 0) await sleep(wait);
  if (generation !== state.generation || result.cancelled) return;
  state.thinking = false;
  if (result.error || !result.uci) {
    render();
    setStatus('The engine could not move: ' + (result.error ?? 'no legal move') + '. Start a new game.', 'error');
    return;
  }
  ui.engineInfo.textContent = 'depth ' + result.depth + ' · ' + describeScore(result, opposite(state.human)) + ' · ' + Math.round(result.nodes / 1000) + 'k nodes';
  const record = game.play(result.uci);
  if (record) afterMove(record, true);
}

async function showHint() {
  if (!humanCanMove()) return;
  const game = state.game;
  const ply = game.records.length;
  $('hintBtn').disabled = true;
  setStatus('Looking for a good move…', 'info');
  const result = await askEngine({ fen: game.startFen, moves: game.uciMoves(), level: 4, timeMs: 700 });
  if (result.cancelled || game !== state.game || ply !== game.records.length) return;
  if (!result.uci) {
    render();
    return;
  }
  state.hint = { from: squareIndex(result.uci.slice(0, 2)), to: squareIndex(result.uci.slice(2, 4)) };
  clearSelection();
  render();
  setStatus('Hint: ' + result.san + ' (' + describeScore(result, game.turn) + ' for ' + COLOR_NAMES[game.turn] + ').', 'info');
}

function undoMove() {
  if (dialogOpen()) return;
  if (state.thinking) stopEngine();
  const game = state.game;
  if (!game.records.length) {
    render();
    return;
  }
  game.undo();
  if (state.mode === 'engine') {
    while (game.records.length && game.turn !== state.human) game.undo();
  }
  const last = game.records.at(-1);
  state.lastMove = last ? { from: last.from, to: last.to } : null;
  clearSelection();
  state.hint = null;
  render();
  persist();
  setStatus('Move taken back.', 'info');
  maybeEngineMove();
}

/* ---------- promotion picker ---------- */

function choosePromotion(color) {
  return new Promise((resolve) => {
    const dialog = createNode('dialog', 'dialog promotion');
    dialog.setAttribute('aria-label', 'Promote the pawn');
    dialog.append(createNode('h2', 'dialog-title', 'Promote to'));
    const row = createNode('div', 'promo-row');
    const finish = (value) => {
      dialog.close();
      dialog.remove();
      resolve(value);
    };
    for (const type of ['q', 'r', 'b', 'n']) {
      const button = createNode('button', 'promo-option');
      button.type = 'button';
      button.dataset.piece = type;
      button.setAttribute('aria-label', PIECE_NAMES[type]);
      button.append(pieceSvg({ color, type }));
      button.addEventListener('click', () => finish(type));
      row.append(button);
    }
    dialog.append(row);
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      finish(null);
    });
    document.body.append(dialog);
    dialog.showModal();
    row.firstChild.focus();
  });
}

/* ---------- game lifecycle ---------- */

function persist() {
  const game = state.game;
  storageSet(SAVE_KEY, {
    active: game.records.length > 0 && !game.status().over,
    mode: state.mode,
    human: state.human,
    level: state.level,
    flipped: state.flipped,
    startFen: game.startFen,
    moves: game.uciMoves()
  });
}

function saveSettings() {
  storageSet(SETTINGS_KEY, settings);
}

async function newGame(confirm = true) {
  const game = state.game;
  if (confirm && game.records.length && !game.status().over) {
    const ok = await openDialog({
      title: 'New game?',
      text: 'The current game is discarded.',
      actions: [{ label: 'Keep playing', value: false, kind: 'ghost' }, { label: 'New game', value: true, kind: 'primary' }],
      dismissValue: false
    });
    if (!ok) return;
  }
  stopEngine();
  state.mode = settings.mode;
  state.human = settings.side === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : settings.side;
  state.level = settings.level;
  state.flipped = false;
  state.game = new ChessGame();
  state.lastMove = null;
  state.hint = null;
  clearSelection();
  ui.engineInfo.textContent = 'engine idle';
  render();
  persist();
  if (state.mode === 'engine') {
    setStatus('New game: you play ' + COLOR_NAMES[state.human] + ' against ' + levelInfo(state.level).name + ' (level ' + state.level + ').' +
      (state.human === 'w' ? ' Your move.' : ''), 'info');
  } else {
    setStatus('New game for two players. White to move.', 'info');
  }
  maybeEngineMove();
}

function restore() {
  const saved = storageGet(SAVE_KEY, null);
  if (!saved || !Array.isArray(saved.moves)) return false;
  try {
    state.game = ChessGame.replay(saved.startFen, saved.moves);
  } catch {
    return false;
  }
  state.mode = saved.mode === 'local' ? 'local' : 'engine';
  state.human = saved.human === 'b' ? 'b' : 'w';
  state.level = levelInfo(saved.level).level;
  state.flipped = Boolean(saved.flipped);
  const last = state.game.records.at(-1);
  state.lastMove = last ? { from: last.from, to: last.to } : null;
  render();
  const status = state.game.status();
  if (status.over) gameOver(status, false);
  else announceTurn(state.game.records.length ? 'Game restored.' : '');
  maybeEngineMove();
  return true;
}

/* ---------- settings panel ---------- */

function syncPanel() {
  setSegmented($('mode'), settings.mode);
  setSegmented($('side'), settings.side);
  setSegmented($('level'), String(settings.level));
  $('levelName').textContent = levelInfo(settings.level).name;
  $('sideRow').hidden = settings.mode !== 'engine';
  $('levelRow').hidden = settings.mode !== 'engine';
}

function freshGame() {
  return !state.game.records.length;
}

/* ---------- pointer: tap, tap; or drag and drop ---------- */

function squareAt(x, y) {
  const element = document.elementFromPoint(x, y)?.closest('.sq');
  return element && ui.board.contains(element) ? Number(element.dataset.square) : -1;
}

ui.board.addEventListener('pointerdown', (event) => {
  if (event.button > 0 || !event.isPrimary) return;
  const button = event.target.closest('.sq');
  if (!button) return;
  event.preventDefault();
  lastPointerDown = performance.now();
  const index = Number(button.dataset.square);
  const wasSelected = state.selected === index;
  const kept = pressSquare(index, { toggle: false });
  if (kept) {
    drag = { index, pointer: event.pointerId, x: event.clientX, y: event.clientY, active: false, wasSelected, ghost: null };
    try {
      ui.board.setPointerCapture(event.pointerId);
    } catch {
      // Firefox refuses capture for some pointers (e.g. synthetic ones); dragging still works without it.
    }
  }
});

ui.board.addEventListener('pointermove', (event) => {
  if (!drag || event.pointerId !== drag.pointer) return;
  if (!drag.active) {
    if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6) return;
    drag.active = true;
    const source = squares.find((square) => Number(square.dataset.square) === drag.index);
    const size = source.getBoundingClientRect().width;
    drag.ghost = pieceSvg(state.game.board()[drag.index], 'ghost');
    drag.ghost.style.width = size + 'px';
    drag.ghost.style.height = size + 'px';
    document.body.append(drag.ghost);
    source.classList.add('lifted');
  }
  const size = drag.ghost.getBoundingClientRect().width;
  drag.ghost.style.transform = 'translate(' + (event.clientX - size / 2) + 'px, ' + (event.clientY - size / 2) + 'px)';
});

function endDrag(event, cancelled) {
  if (!drag || event.pointerId !== drag.pointer) return;
  const current = drag;
  drag = null;
  current.ghost?.remove();
  for (const square of squares) square.classList.remove('lifted');
  if (current.active && !cancelled) {
    const target = squareAt(event.clientX, event.clientY);
    if (target >= 0 && target !== current.index && state.targets.some((move) => move.to === target)) tryMove(current.index, target);
    else render();
  } else if (!current.active && current.wasSelected && !cancelled) {
    clearSelection();
    render();
  }
}
ui.board.addEventListener('pointerup', (event) => endDrag(event, false));
ui.board.addEventListener('pointercancel', (event) => endDrag(event, true));

// The click that follows a pointer press was already handled on pointerdown; other clicks come from
// the keyboard or assistive technology.
ui.board.addEventListener('click', (event) => {
  if (performance.now() - lastPointerDown < 1000) return;
  const button = event.target.closest('.sq');
  if (button) pressSquare(Number(button.dataset.square));
});

ui.board.addEventListener('keydown', (event) => {
  const steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 };
  if (!(event.key in steps)) return;
  event.preventDefault();
  const current = squares.indexOf(document.activeElement);
  const from = current < 0 ? 56 : current;
  const col = from % 8;
  let next = from + steps[event.key];
  if ((event.key === 'ArrowLeft' && col === 0) || (event.key === 'ArrowRight' && col === 7) || next < 0 || next > 63) next = from;
  squares[from].tabIndex = -1;
  squares[next].tabIndex = 0;
  squares[next].focus();
});

/* ---------- controls ---------- */

buildBoard();
syncPanel();
for (const [id, key] of [['optSound', 'sound'], ['optLegal', 'showLegal'], ['optCoords', 'coords'], ['optAutoFlip', 'autoFlip']]) {
  $(id).checked = Boolean(settings[key]);
  $(id).addEventListener('change', (event) => {
    settings[key] = event.target.checked;
    saveSettings();
    render();
  });
}
bindSegmented($('mode'), (value) => {
  settings.mode = value;
  saveSettings();
  syncPanel();
  if (freshGame()) newGame(false);
  else setStatus('The opponent changes with the next game. Press Start new game.', 'info');
});
bindSegmented($('side'), (value) => {
  settings.side = value;
  saveSettings();
  if (freshGame()) newGame(false);
  else setStatus('Your colour changes with the next game. Press Start new game.', 'info');
});
bindSegmented($('level'), (value) => {
  settings.level = Number(value);
  saveSettings();
  syncPanel();
  if (state.mode === 'engine') {
    state.level = settings.level;
    persist();
    render();
    setStatus('Engine level ' + state.level + ' (' + levelInfo(state.level).name + ') — from the next engine move.', 'info');
  }
});
$('newBtn').addEventListener('click', () => newGame(true));
$('newQuickBtn').addEventListener('click', () => newGame(true));
$('undoBtn').addEventListener('click', undoMove);
$('hintBtn').addEventListener('click', showHint);
$('flipBtn').addEventListener('click', () => {
  state.flipped = !state.flipped;
  persist();
  render();
});
$('copyPgnBtn').addEventListener('click', async () => {
  const ok = await copyText(pgnText());
  setStatus(ok ? 'PGN copied to the clipboard.' : 'Copying is blocked here. Use Save game file.', ok ? 'success' : 'warning');
});
$('saveFileBtn').addEventListener('click', () => {
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-');
  downloadText(pgnText(), 'chess-' + stamp + '.pgn', 'application/x-chess-pgn');
  setStatus('Game saved as chess-' + stamp + '.pgn. Open it with Open game file to continue.', 'success');
});
$('openFileBtn').addEventListener('click', () => $('openFile').click());
$('openFile').addEventListener('change', async (event) => {
  const [file] = event.target.files;
  event.target.value = '';
  if (file) await openGameFile(file);
});
for (const type of ['dragenter', 'dragover']) {
  document.addEventListener(type, (event) => {
    if (!event.dataTransfer?.types?.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    ui.board.classList.add('drop');
  });
}
document.addEventListener('dragleave', (event) => {
  if (!event.relatedTarget) ui.board.classList.remove('drop');
});
document.addEventListener('drop', (event) => {
  if (!event.dataTransfer?.files?.length) return;
  event.preventDefault();
  ui.board.classList.remove('drop');
  openGameFile(event.dataTransfer.files[0]);
});

/** Our own tags, so a saved file restores the opponent, colour and level. Other programs ignore them. */
function gameTags() {
  return [['Mode', state.mode === 'engine' ? 'Engine' : 'TwoPlayers'], ['PlayerColor', COLOR_NAMES[state.human]], ['EngineLevel', String(state.level)]];
}

function pgnText() {
  const engineName = 'Engine (' + levelInfo(state.level).name + ', level ' + state.level + ')';
  const names = state.mode === 'engine'
    ? { white: state.human === 'w' ? 'You' : engineName, black: state.human === 'b' ? 'You' : engineName }
    : { white: 'White', black: 'Black' };
  return state.game.pgn({ ...names, extra: gameTags() });
}

async function openGameFile(file) {
  if (dialogOpen()) return;
  if (file.size > 2 * 1024 * 1024) {
    setStatus('That file is too large for a chess game (over 2 MB).', 'error');
    return;
  }
  let loaded;
  try {
    loaded = ChessGame.fromText(await file.text());
  } catch (error) {
    setStatus('Could not open ' + file.name + ': ' + error.message, 'error');
    return;
  }
  const current = state.game;
  if (current.records.length && !current.status().over) {
    const ok = await openDialog({
      title: 'Open this game?',
      text: file.name + ' replaces the game on the board.',
      actions: [{ label: 'Cancel', value: false, kind: 'ghost' }, { label: 'Open', value: true, kind: 'primary' }],
      dismissValue: false
    });
    if (!ok) return;
  }
  const { game, tags } = loaded;
  stopEngine();
  const ours = tags.Mode === 'Engine' || tags.Mode === 'TwoPlayers';
  state.mode = ours ? (tags.Mode === 'Engine' ? 'engine' : 'local') : settings.mode;
  // A game from another program: you continue with the side to move.
  state.human = ours && (tags.PlayerColor === 'White' || tags.PlayerColor === 'Black') ? (tags.PlayerColor === 'White' ? 'w' : 'b') : game.turn;
  state.level = levelInfo(ours ? tags.EngineLevel : settings.level).level;
  state.flipped = false;
  state.game = game;
  const last = game.records.at(-1);
  state.lastMove = last ? { from: last.from, to: last.to } : null;
  state.hint = null;
  clearSelection();
  settings.mode = state.mode;
  settings.level = state.level;
  if (state.mode === 'engine') settings.side = state.human;
  saveSettings();
  syncPanel();
  ui.engineInfo.textContent = 'engine idle';
  render();
  persist();
  sound('load');
  const status = game.status();
  const summary = 'Opened ' + file.name + ' (' + game.records.length + ' half-moves).';
  if (status.over) gameOver(status, false);
  else announceTurn(summary);
  if (status.over) setStatus(summary + ' The game is over: ' + resultText(status), 'info');
  maybeEngineMove();
}

document.addEventListener('keydown', (event) => {
  if (dialogOpen() || event.ctrlKey || event.metaKey || event.altKey || event.target.closest?.('input, .segmented')) return;
  if (event.key === 'u' || event.key === 'U') undoMove();
  else if (event.key === 'f' || event.key === 'F') $('flipBtn').click();
  else if (event.key === 'h' || event.key === 'H') showHint();
});

if (!restore()) newGame(false);
initPage();
