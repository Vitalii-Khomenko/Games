// Checkers: DOM wiring. Rules and the computer's search live in core.js.
import {
  DARK, LEVELS, LIGHT, SIDE_NAMES, VARIANTS, applyMove, chooseMove, createGame, isDark, isKing, legalMoves, moveName, pieceCount, replay,
  sideOf, squareName, status
} from './core.js';
import { createRng, randomSeed } from '../../../shared/kit.js';
import {
  bindSegmented, createNode, createSvg, dialogOpen, initPage, openDialog, playTones, setSegmented, setStatus, storageGet, storageSet, vibrate
} from '../../../shared/game.js';

const SAVE_KEY = 'games.checkers.save';
const SETTINGS_KEY = 'games.checkers.settings';
const BEST_KEY = 'games.checkers.best';
const SAVE_VERSION = 1;
const CPU_DELAY = 260;
const CPU_BUDGET = 600; // ms of thinking for the Hard level
const $ = (id) => document.getElementById(id);

const storedSettings = storageGet(SETTINGS_KEY, {});
const settings = {
  variant: 'russian',
  mode: 'cpu',
  level: 'normal',
  side: 'light',
  sound: true,
  showLegal: true,
  coords: true,
  ...(storedSettings && typeof storedSettings === 'object' ? storedSettings : {})
};
if (!VARIANTS[settings.variant]) settings.variant = 'russian';
if (!LEVELS[settings.level]) settings.level = 'normal';
if (settings.mode !== 'cpu' && settings.mode !== 'duo') settings.mode = 'cpu';
if (settings.side !== 'light' && settings.side !== 'dark') settings.side = 'light';

const ui = { board: $('board'), variants: $('variants'), modes: $('modes'), levels: $('levels'), sides: $('sides') };
const state = {
  game: null,
  mode: 'cpu',
  level: 'normal',
  human: LIGHT,
  seed: 0,
  flipped: false,
  end: null, // { reason: 'resign', winner } when a player resigned
  selected: -1,
  partial: [], // landing squares already tapped in a multi-jump capture
  hint: null,
  thinking: false,
  focus: 0
};
let cpuTimer = null;
const squares = [];
let trailLine = null;
let trailCache = { key: '', trail: null };

/* ---------- sounds (synthesized, see playTones) ---------- */

const SOUNDS = {
  move: [{ frequency: 600, slide: 420, ms: 70, type: 'triangle', gain: 0.09 }],
  capture: [{ frequency: 330, slide: 180, ms: 110, type: 'square', gain: 0.035 }, { frequency: 760, slide: 520, ms: 60, at: 10, type: 'triangle', gain: 0.06 }],
  promote: [{ frequency: 523, ms: 80, type: 'triangle', gain: 0.07 }, { frequency: 784, ms: 80, at: 70, type: 'triangle', gain: 0.07 }, { frequency: 1047, ms: 140, at: 140, type: 'triangle', gain: 0.07 }],
  select: [{ frequency: 900, ms: 30, type: 'triangle', gain: 0.035 }],
  invalid: [{ frequency: 190, ms: 110, type: 'square', gain: 0.03 }],
  undo: [{ frequency: 520, slide: 380, ms: 60, type: 'triangle', gain: 0.045 }, { frequency: 380, slide: 300, ms: 50, at: 55, type: 'triangle', gain: 0.035 }],
  hint: [{ frequency: 880, slide: 1320, ms: 150, type: 'sine', gain: 0.05 }],
  start: [{ frequency: 523, ms: 70, type: 'triangle', gain: 0.05 }, { frequency: 659, ms: 90, at: 75, type: 'triangle', gain: 0.05 }],
  win: [{ frequency: 523, ms: 120 }, { frequency: 659, ms: 120, at: 110 }, { frequency: 784, ms: 120, at: 220 }, { frequency: 1047, ms: 340, at: 330 }],
  lose: [{ frequency: 440, ms: 160 }, { frequency: 370, ms: 160, at: 150 }, { frequency: 294, ms: 420, at: 300 }],
  draw: [{ frequency: 587, ms: 160 }, { frequency: 587, ms: 260, at: 190 }]
};

function sound(name) {
  if (settings.sound) playTones(SOUNDS[name]);
}

/* ---------- helpers ---------- */

const versusCpu = () => state.mode === 'cpu';
const outcome = () => state.end ?? status(state.game);
const isOver = () => outcome().over;
const humanToMove = () => !isOver() && !state.thinking && (!versusCpu() || state.game.turn === state.human);
const nameOf = (side) => (versusCpu() ? (side === state.human ? 'You' : 'Computer') : SIDE_NAMES[side]);
const displayToSquare = (display) => (state.flipped ? 63 - display : display);

/** Moves of the selected piece that agree with the landings tapped so far. */
function candidates() {
  if (state.selected < 0) return [];
  const prefix = [state.selected, ...state.partial];
  return legalMoves(state.game).filter((move) => move.from === state.selected && prefix.every((square, i) => move.path[i] === square));
}

/** The pieces under the jumps already tapped. */
function takenSoFar(list) {
  return list.length ? list[0].captured.slice(0, state.partial.length) : [];
}

/* ---------- board ---------- */

function buildBoard() {
  for (let display = 0; display < 64; display += 1) {
    const square = createNode('button', 'sq');
    square.type = 'button';
    square.tabIndex = display === 56 ? 0 : -1;
    square.dataset.display = String(display);
    square.addEventListener('click', () => onSquare(displayToSquare(display)));
    squares.push(square);
    ui.board.append(square);
  }
  // The route of the last capture, drawn over the squares (viewBox: one unit per square).
  const svg = createSvg('svg', { class: 'trail', viewBox: '0 0 8 8', preserveAspectRatio: 'none', 'aria-hidden': 'true', focusable: 'false' });
  trailLine = createSvg('polyline', { class: 'trail-line', points: '' });
  svg.append(trailLine);
  ui.board.append(svg);
}

/**
 * The last move if it was a capture: its path and the pieces it took ({ square, piece }), found by replaying the
 * game without it. Cached per position, so it is worked out once per move.
 */
function lastTrail() {
  const { game } = state;
  const last = game.moves[game.moves.length - 1];
  if (!last || !last.captured.length) return null;
  const key = game.variant + ':' + game.moves.map(moveName).join(' ');
  if (trailCache.key !== key) {
    const before = replay(game.variant, game.moves.slice(0, -1).map((move) => move.path));
    trailCache = { key, trail: { path: last.path, captured: last.captured.map((square) => ({ square, piece: before.board[square] })) } };
  }
  return trailCache.trail;
}

function drawTrail(trail) {
  const centre = (square) => {
    const display = state.flipped ? 63 - square : square;
    return ((display & 7) + 0.5) + ',' + ((display >> 3) + 0.5);
  };
  trailLine.setAttribute('points', trail ? trail.path.map(centre).join(' ') : '');
}

function pieceSvg(piece) {
  const svg = createSvg('svg', { class: 'piece ' + (sideOf(piece) === LIGHT ? 'light' : 'dark'), viewBox: '0 0 100 100', 'aria-hidden': 'true', focusable: 'false' });
  svg.append(createSvg('use', { href: isKing(piece) ? '#ck-king' : '#ck-man' }));
  return svg;
}

function render() {
  const { game } = state;
  const result = outcome();
  const list = candidates();
  const targets = new Set(list.map((move) => move.path[state.partial.length + 1]));
  const finals = new Set(list.map((move) => move.to));
  const taken = new Set(takenSoFar(list));
  const movable = new Set(humanToMove() && settings.showLegal ? legalMoves(game).map((move) => move.from) : []);
  const last = game.moves[game.moves.length - 1];
  const lastPath = new Set(last ? last.path : []);
  const hintPath = new Set(state.hint ? state.hint.path : []);
  const trail = lastTrail();
  const gone = new Map(trail ? trail.captured.map(({ square, piece }) => [square, piece]) : []);
  drawTrail(trail);
  squares.forEach((node, display) => {
    const square = displayToSquare(display);
    const piece = game.board[square];
    const dark = isDark(square);
    const target = settings.showLegal && (targets.has(square) || finals.has(square));
    node.className = 'sq' + (dark ? ' dark' : '') + (square === state.selected ? ' selected' : '') +
      (state.partial.includes(square) ? ' passed' : '') + (target ? ' target' : '') + (taken.has(square) ? ' taken' : '') +
      (lastPath.has(square) ? ' last' : '') + (gone.has(square) ? ' gone' : '') + (movable.has(square) && state.selected < 0 ? ' movable' : '') + (hintPath.has(square) ? ' hint' : '');
    const children = [];
    if (piece) {
      const svg = pieceSvg(piece);
      if (last && square === last.to) svg.classList.add('arrive');
      children.push(svg);
    } else if (gone.has(square)) {
      // A piece taken by the last move stays as a faded, crossed-out ghost until the next move.
      const svg = pieceSvg(gone.get(square));
      svg.classList.add('removed');
      children.push(svg);
    }
    const hop = trail && trail.path.length > 2 ? trail.path.indexOf(square) : -1;
    if (hop > 0) children.push(createNode('span', 'hop', String(hop)));
    if (target) children.push(createNode('span', 'mark'));
    if (settings.coords && display % 8 === 0) children.push(createNode('span', 'coord-rank', squareName(square).slice(1)));
    if (settings.coords && display >= 56) children.push(createNode('span', 'coord-file', squareName(square)[0]));
    node.replaceChildren(...children);
    node.setAttribute('aria-label', squareName(square) + ', ' + (piece ? SIDE_NAMES[sideOf(piece)].toLowerCase() + (isKing(piece) ? ' king' : ' man') : dark ? 'empty' : 'light square') +
      (square === state.selected ? ', selected' : '') + (target ? ', can move here' : '') +
      (gone.has(square) ? ', just captured' : ''));
  });
  ui.board.classList.toggle('busy', state.thinking);
  ui.board.classList.toggle('over', result.over);
  renderHud(result);
}

function renderHud(result) {
  const { game } = state;
  $('hudTurn').textContent = result.over ? (result.winner ? nameOf(result.winner) + (versusCpu() && result.winner === state.human ? ' win' : ' wins') : 'Draw') : state.thinking ? 'Thinking' : nameOf(game.turn);
  $('hudLight').textContent = String(pieceCount(game.board, LIGHT));
  $('hudDark').textContent = String(pieceCount(game.board, DARK));
  $('hudLightLabel').textContent = versusCpu() ? (state.human === LIGHT ? 'Your pieces' : 'CPU pieces') : 'Light pieces';
  $('hudDarkLabel').textContent = versusCpu() ? (state.human === DARK ? 'Your pieces' : 'CPU pieces') : 'Dark pieces';
  $('hudMoves').textContent = String(game.moves.length);
  $('undoBtn').disabled = result.over || state.thinking || !undoCount();
  $('hintBtn').disabled = !humanToMove();
  $('resignBtn').disabled = !humanToMove() || !game.moves.length;
  const record = readRecord();
  $('record').textContent = record.wins + 'W · ' + record.losses + 'L' + (record.draws ? ' · ' + record.draws + 'D' : '');
  $('cpuOptions').hidden = settings.mode !== 'cpu';
  const rules = VARIANTS[settings.variant];
  $('rulesHelper').textContent = rules.label + ' rules: ' + SIDE_NAMES[rules.first] + ' moves first' +
    (rules.flying ? ', kings fly, men capture backwards.' : ', kings move one square, men capture forwards only.');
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
    active: !isOver() && state.game.moves.length > 0,
    variant: state.game.variant,
    mode: state.mode,
    level: state.level,
    human: state.human === LIGHT ? 'light' : 'dark',
    seed: state.seed,
    flipped: state.flipped,
    moves: state.game.moves.map((move) => move.path),
    end: state.end
  });
}

function restore(saved) {
  if (!saved || typeof saved !== 'object' || saved.version !== SAVE_VERSION) return false;
  if (!VARIANTS[saved.variant] || !LEVELS[saved.level] || !['cpu', 'duo'].includes(saved.mode) || !['light', 'dark'].includes(saved.human)) return false;
  if (!Array.isArray(saved.moves) || !Number.isInteger(saved.seed)) return false;
  const game = replay(saved.variant, saved.moves);
  if (!game) return false;
  let end = null;
  if (saved.end) {
    if (saved.end.reason !== 'resign' || (saved.end.winner !== LIGHT && saved.end.winner !== DARK)) return false;
    end = { over: true, winner: saved.end.winner, reason: 'resign' };
  }
  Object.assign(state, {
    game,
    mode: saved.mode,
    level: saved.level,
    human: saved.human === 'light' ? LIGHT : DARK,
    seed: saved.seed >>> 0,
    flipped: Boolean(saved.flipped),
    end,
    selected: -1,
    partial: [],
    hint: null,
    thinking: false
  });
  Object.assign(settings, { variant: saved.variant, mode: saved.mode, level: saved.level, side: saved.human });
  return true;
}

/* ---------- playing ---------- */

function newGame() {
  clearTimeout(cpuTimer);
  const human = settings.side === 'dark' ? DARK : LIGHT;
  Object.assign(state, {
    game: createGame(settings.variant),
    mode: settings.mode,
    level: settings.level,
    human,
    seed: randomSeed(),
    flipped: settings.mode === 'cpu' && human === DARK,
    end: null,
    selected: -1,
    partial: [],
    hint: null,
    thinking: false
  });
  render();
  persist();
  sound('start');
  const rules = VARIANTS[settings.variant];
  if (versusCpu() && state.game.turn !== human) {
    setStatus(rules.label + ' rules. You play Dark; the computer opens.', 'info');
    scheduleCpu();
  } else {
    setStatus(rules.label + ' rules. ' + (versusCpu() ? 'Your move: tap a piece, then where it goes.' : SIDE_NAMES[rules.first] + ' moves first.'), 'info');
  }
}

function describe(move, side) {
  const who = nameOf(side);
  const verb = move.captured.length ? (who === 'You' ? ' capture ' : ' captures ') : (who === 'You' ? ' play ' : ' plays ');
  return who + verb + moveName(move) + (move.captured.length > 1 ? ' (' + move.captured.length + ' pieces)' : '') + (move.promote ? ' and crown a king' : '') + '.';
}

function play(move) {
  const side = state.game.turn;
  applyMove(state.game, move);
  state.selected = -1;
  state.partial = [];
  state.hint = null;
  if (move.promote) sound('promote');
  else sound(move.captured.length ? 'capture' : 'move');
  vibrate(move.captured.length ? [12, 30, 12] : 10);
  render();
  persist();
  const result = outcome();
  if (result.over) {
    finish(result);
    return;
  }
  const text = describe(move, side);
  if (versusCpu() && state.game.turn !== state.human) {
    setStatus(text + ' The computer is thinking…', 'info');
    scheduleCpu();
  } else {
    const forced = legalMoves(state.game)[0]?.captured.length;
    setStatus(text + ' ' + (versusCpu() ? 'Your move' : SIDE_NAMES[state.game.turn] + ' to move') + (forced ? ' — a capture is compulsory.' : '.'), versusCpu() && move.captured.length ? 'warning' : 'info');
  }
}

function scheduleCpu() {
  state.thinking = true;
  render();
  clearTimeout(cpuTimer);
  cpuTimer = setTimeout(cpuMove, CPU_DELAY);
}

function cpuMove() {
  cpuTimer = null;
  if (isOver() || !versusCpu() || state.game.turn === state.human) {
    state.thinking = false;
    render();
    return;
  }
  // A fresh RNG per move, seeded from the game, so a reloaded game continues the same way.
  const move = chooseMove(state.game, state.level, createRng(state.seed + state.game.moves.length * 7919), CPU_BUDGET);
  state.thinking = false;
  if (move) play(move);
}

function onSquare(square) {
  state.focus = squares.findIndex((_, display) => displayToSquare(display) === square);
  if (isOver()) {
    setStatus('The game is over. Press New game to play again.', 'info');
    return;
  }
  if (!humanToMove()) {
    setStatus('Wait for the computer\'s move.', 'warning');
    return;
  }
  const { game } = state;
  const list = candidates();
  if (state.selected >= 0 && list.length) {
    const step = list.filter((move) => move.path[state.partial.length + 1] === square);
    const ending = list.filter((move) => move.to === square);
    if (step.length) {
      // One more landing of a capture (or the target of a simple move).
      const complete = step.filter((move) => move.path.length === state.partial.length + 2);
      if (step.length === 1 || (complete.length === step.length && complete.length === 1)) {
        play(step[0]);
        return;
      }
      if (complete.length === step.length) {
        // Same landing, different pieces taken (a flying king can do this): pick the first, it is legal.
        play(complete[0]);
        return;
      }
      state.partial.push(square);
      sound('select');
      render();
      setStatus('Keep jumping: tap the next landing square.', 'info');
      return;
    }
    if (ending.length) {
      if (ending.length === 1) {
        play(ending[0]);
        return;
      }
      setStatus('Several captures end there. Tap each landing square in turn.', 'warning');
      return;
    }
  }
  const moves = legalMoves(game);
  if (sideOf(game.board[square]) === game.turn) {
    if (moves.some((move) => move.from === square)) {
      state.selected = square;
      state.partial = [];
      state.hint = null;
      sound('select');
      render();
      setStatus(moves[0].captured.length ? 'Capture! Tap the landing square.' : 'Tap where the piece goes.', 'info');
    } else {
      sound('invalid');
      setStatus(moves[0]?.captured.length ? 'A capture is compulsory: move a piece that can capture (marked).' : 'That piece cannot move.', 'warning');
      state.selected = -1;
      state.partial = [];
      render();
    }
    return;
  }
  if (state.selected >= 0) {
    sound('invalid');
    setStatus(isDark(square) ? 'The piece cannot go there.' : 'Pieces stay on the dark squares.', 'warning');
    state.selected = -1;
    state.partial = [];
    render();
  }
}

function undoCount() {
  const count = state.game.moves.length;
  if (!versusCpu()) return count ? 1 : 0;
  // Back to the last position where it was your move.
  if (state.game.turn === state.human) return count >= 2 ? 2 : 0;
  return count && !(count === 1 && state.game.rules.first !== state.human) ? 1 : 0;
}

function undo() {
  const count = undoCount();
  if (!count || isOver() || state.thinking) return;
  const paths = state.game.moves.map((move) => move.path);
  state.game = replay(state.game.variant, paths.slice(0, paths.length - count));
  Object.assign(state, { selected: -1, partial: [], hint: null });
  sound('undo');
  render();
  persist();
  setStatus('Taken back. ' + (versusCpu() ? 'Your move.' : SIDE_NAMES[state.game.turn] + ' to move.'), 'info');
}

function hint() {
  if (!humanToMove()) return;
  const move = chooseMove(state.game, 'normal', createRng(randomSeed()));
  if (!move) return;
  state.hint = move;
  state.selected = -1;
  state.partial = [];
  sound('hint');
  render();
  setStatus('Hint: ' + moveName(move) + '.', 'info');
}

async function resign() {
  if (!humanToMove() || !state.game.moves.length) return;
  const side = state.game.turn;
  const ok = await openDialog({
    title: 'Resign?',
    text: versusCpu() ? 'The computer wins this game.' : SIDE_NAMES[side] + ' resigns; ' + SIDE_NAMES[-side] + ' wins.',
    actions: [{ label: 'Play on', value: false, kind: 'ghost' }, { label: 'Resign', value: true, kind: 'danger' }],
    dismissValue: false
  });
  if (!ok || !humanToMove()) return;
  state.end = { over: true, winner: -side, reason: 'resign' };
  render();
  persist();
  finish(state.end);
}

async function finish(result) {
  clearTimeout(cpuTimer);
  state.thinking = false;
  if (versusCpu()) {
    const record = readRecord();
    if (!result.winner) record.draws += 1;
    else if (result.winner === state.human) record.wins += 1;
    else record.losses += 1;
    storageSet(BEST_KEY, record);
  }
  render();
  persist();
  const why = {
    captured: 'No pieces left.',
    blocked: 'No legal move left.',
    repetition: 'The same position came up three times.',
    quiet: 'Too many king moves without a capture.',
    resign: 'Resigned.'
  }[result.reason];
  const title = !result.winner ? 'Draw' : versusCpu() ? (result.winner === state.human ? 'You win' : 'The computer wins') : SIDE_NAMES[result.winner] + ' wins';
  sound(!result.winner ? 'draw' : versusCpu() && result.winner !== state.human ? 'lose' : 'win');
  vibrate([30, 60, 30]);
  setStatus(why + ' ' + title + '.', !result.winner ? 'info' : versusCpu() && result.winner !== state.human ? 'error' : 'success');
  const game = state.game;
  await new Promise((resolve) => setTimeout(resolve, 900));
  if (state.game !== game || dialogOpen()) return;
  const again = await openDialog({
    title,
    text: why,
    details: [['Light', String(pieceCount(game.board, LIGHT))], ['Dark', String(pieceCount(game.board, DARK))], ['Moves', String(game.moves.length)]],
    actions: [{ label: 'Close', value: false, kind: 'ghost' }, { label: 'New game', value: true, kind: 'primary' }],
    dismissValue: false
  });
  if (again) newGame();
}

async function requestNew() {
  if (!isOver() && state.game.moves.length) {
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

/* ---------- events ---------- */

buildBoard();
$('undoBtn').addEventListener('click', undo);
$('hintBtn').addEventListener('click', hint);
$('flipBtn').addEventListener('click', () => {
  state.flipped = !state.flipped;
  render();
  persist();
});
$('resignBtn').addEventListener('click', resign);
$('newBtn').addEventListener('click', requestNew);

function saveSettings() {
  storageSet(SETTINGS_KEY, settings);
}

/** A change starts a new game at once while nothing has been played yet. */
function choose(key, value, label) {
  settings[key] = value;
  saveSettings();
  if (!state.game.moves.length && !isOver() && !state.thinking) newGame();
  else {
    renderHud(outcome());
    setStatus(label + ' from the next game. Press New game to start it.', 'info');
  }
}

for (const [group, key] of [[ui.variants, 'variant'], [ui.modes, 'mode'], [ui.levels, 'level'], [ui.sides, 'side']]) setSegmented(group, settings[key]);
bindSegmented(ui.variants, (value) => choose('variant', value, VARIANTS[value].label + ' rules'));
bindSegmented(ui.modes, (value) => choose('mode', value, value === 'cpu' ? 'Against the computer' : 'Two players'));
bindSegmented(ui.levels, (value) => choose('level', value, LEVELS[value].label + ' computer'));
bindSegmented(ui.sides, (value) => choose('side', value, value === 'light' ? 'Light pieces' : 'Dark pieces'));
for (const [id, key] of [['optSound', 'sound'], ['optLegal', 'showLegal'], ['optCoords', 'coords']]) {
  $(id).checked = Boolean(settings[key]);
  $(id).addEventListener('change', (event) => {
    settings[key] = event.target.checked;
    saveSettings();
    render();
  });
}

ui.board.addEventListener('keydown', (event) => {
  const steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 };
  if (event.key === 'Escape') {
    state.selected = -1;
    state.partial = [];
    render();
    return;
  }
  if (!(event.key in steps)) return;
  event.preventDefault();
  const from = squares.indexOf(document.activeElement);
  if (from < 0) return;
  const col = from % 8;
  let next = from + steps[event.key];
  if ((event.key === 'ArrowLeft' && col === 0) || (event.key === 'ArrowRight' && col === 7) || next < 0 || next > 63) next = from;
  squares[from].tabIndex = -1;
  squares[next].tabIndex = 0;
  squares[next].focus();
});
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
  for (const [group, key] of [[ui.variants, 'variant'], [ui.modes, 'mode'], [ui.levels, 'level'], [ui.sides, 'side']]) setSegmented(group, settings[key]);
  render();
  const result = outcome();
  if (result.over) setStatus('The last game is over. Press New game to play again.', 'info');
  else if (versusCpu() && state.game.turn !== state.human) {
    setStatus('Welcome back. The computer is thinking…', 'info');
    scheduleCpu();
  } else setStatus('Welcome back. ' + (versusCpu() ? 'Your move.' : SIDE_NAMES[state.game.turn] + ' to move.'), 'info');
} else {
  newGame();
}
initPage();
