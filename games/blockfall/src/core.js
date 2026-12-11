// Blockfall: pure rules for the falling-blocks game. Well, pieces, rotation, the seeded piece sequence,
// line clears, scoring and the five levels with fixed piece quotas. No DOM; unit-tested in tests/core.test.mjs.
import { createRng, shuffle } from '../../../shared/kit.js';

export const WIDTH = 10;
export const VISIBLE = 20;
export const HIDDEN = 2; // rows above the visible well where pieces may still be
export const HEIGHT = VISIBLE + HIDDEN;

/**
 * Each level drops a fixed number of pieces. Survive them all to clear the level. `ms` is the time per row
 * of fall; `garbage` rows with one gap each are in the well when the level starts.
 */
export const LEVELS = [
  { pieces: 40, ms: 800, garbage: 0 },
  { pieces: 50, ms: 600, garbage: 0 },
  { pieces: 60, ms: 440, garbage: 2 },
  { pieces: 70, ms: 310, garbage: 4 },
  { pieces: 80, ms: 210, garbage: 6 }
];
export const TOTAL_PIECES = LEVELS.reduce((sum, level) => sum + level.pieces, 0);

/** The seven pieces of four blocks, as (x, y) cells in their box, spawn orientation. Value in the well = index + 1. */
export const PIECES = [
  { name: 'I', size: 4, cells: [[0, 1], [1, 1], [2, 1], [3, 1]] },
  { name: 'O', size: 2, cells: [[0, 0], [1, 0], [0, 1], [1, 1]] },
  { name: 'T', size: 3, cells: [[1, 0], [0, 1], [1, 1], [2, 1]] },
  { name: 'S', size: 3, cells: [[1, 0], [2, 0], [0, 1], [1, 1]] },
  { name: 'Z', size: 3, cells: [[0, 0], [1, 0], [1, 1], [2, 1]] },
  { name: 'J', size: 3, cells: [[0, 0], [0, 1], [1, 1], [2, 1]] },
  { name: 'L', size: 3, cells: [[2, 0], [0, 1], [1, 1], [2, 1]] }
];

/** ROTATIONS[type][rot] = cells; rot 0–3 clockwise: (x, y) → (size − 1 − y, x). */
const ROTATIONS = PIECES.map(({ size, cells }) => {
  const states = [cells];
  for (let r = 1; r < 4; r += 1) states.push(states[r - 1].map(([x, y]) => [size - 1 - y, x]));
  return states;
});

/** Shifts tried, in order, when a rotation does not fit where it is (dy < 0 is up). */
const KICKS = [[0, 0], [-1, 0], [1, 0], [0, -1], [-1, -1], [1, -1], [-2, 0], [2, 0], [0, 1]];

/** Line-clear points, multiplied by the level number. */
export const LINE_POINTS = [0, 100, 300, 500, 800];
export const LEVEL_BONUS = 1000; // × level number, for clearing a level

/** The type (0–6) of the n-th piece of a game: bags of all seven in a seeded random order. */
export function pieceAt(seed, n) {
  const bag = Math.floor(n / 7);
  const order = shuffle([0, 1, 2, 3, 4, 5, 6], createRng((seed ^ Math.imul(bag + 1, 0x9e3779b1)) >>> 0));
  return order[n % 7];
}

export const cellsOf = (piece) => ROTATIONS[piece.type][piece.rot].map(([x, y]) => [piece.x + x, piece.y + y]);

export function fits(board, piece) {
  return cellsOf(piece).every(([x, y]) => x >= 0 && x < WIDTH && y >= 0 && y < HEIGHT && board[y * WIDTH + x] === 0);
}

/* ---------- a game ---------- */

/** Garbage rows of a level: full rows with one gap each, from the level's own seed. */
function fillGarbage(board, seed, level) {
  const rows = LEVELS[level].garbage;
  const rng = createRng((seed + level * 104729) >>> 0);
  for (let row = HEIGHT - rows; row < HEIGHT; row += 1) {
    const gap = Math.floor(rng() * WIDTH);
    for (let x = 0; x < WIDTH; x += 1) board[row * WIDTH + x] = x === gap ? 0 : 8;
  }
}

/**
 * { seed, level (0–4), board, drawn (pieces taken from the sequence), placed (locked this level), piece, hold,
 *   holdUsed, score, lines, levelLines, state: 'play' | 'levelDone' | 'won' | 'over' }
 */
export function createGame(seed, level = 0) {
  const game = {
    seed: seed >>> 0,
    level,
    board: new Int8Array(WIDTH * HEIGHT),
    drawn: 0,
    placed: 0,
    piece: null,
    hold: -1,
    holdUsed: false,
    score: 0,
    lines: 0,
    levelLines: 0,
    state: 'play'
  };
  startLevel(game, level);
  return game;
}

/** Empties the well (plus the level's garbage) and starts `level`. Score and lines carry over. */
export function startLevel(game, level) {
  game.level = level;
  game.board.fill(0);
  fillGarbage(game.board, game.seed, level);
  game.placed = 0;
  game.levelLines = 0;
  game.hold = -1;
  game.holdUsed = false;
  game.state = 'play';
  spawn(game, pieceAt(game.seed, game.drawn));
  game.drawn += 1;
}

/** Pieces still to come in this level, counting the one in play. */
export const piecesLeft = (game) => LEVELS[game.level].pieces - game.placed;

/** The next `count` piece types from the sequence, but never more than the level still has to drop. */
export function upcoming(game, count) {
  const left = Math.max(0, piecesLeft(game) - 1);
  const list = [];
  for (let i = 0; i < Math.min(count, left); i += 1) list.push(pieceAt(game.seed, game.drawn + i));
  return list;
}

/** Puts a new piece at the top; it is placed fully visible if it fits, else one row higher; else the game is over. */
function spawn(game, type) {
  const { size, cells } = PIECES[type];
  const top = Math.min(...cells.map(([, y]) => y));
  const piece = { type, rot: 0, x: Math.floor((WIDTH - size) / 2), y: HIDDEN - top };
  if (!fits(game.board, piece)) piece.y -= 1;
  game.piece = piece;
  if (!fits(game.board, piece)) {
    game.state = 'over';
    return false;
  }
  return true;
}

export function move(game, dx) {
  if (game.state !== 'play') return false;
  const next = { ...game.piece, x: game.piece.x + dx };
  if (!fits(game.board, next)) return false;
  game.piece = next;
  return true;
}

/** Rotates by `dir` (1 clockwise, −1 counter-clockwise), shifting the piece if needed. */
export function rotate(game, dir) {
  if (game.state !== 'play' || PIECES[game.piece.type].size === 2) return false;
  const rot = (game.piece.rot + dir + 4) % 4;
  for (const [dx, dy] of KICKS) {
    const next = { ...game.piece, rot, x: game.piece.x + dx, y: game.piece.y + dy };
    if (fits(game.board, next)) {
      game.piece = next;
      return true;
    }
  }
  return false;
}

/** One row down; false when the piece rests on something. */
export function stepDown(game) {
  if (game.state !== 'play') return false;
  const next = { ...game.piece, y: game.piece.y + 1 };
  if (!fits(game.board, next)) return false;
  game.piece = next;
  return true;
}

/** How far the piece can still fall. */
export function dropDistance(game) {
  let distance = 0;
  while (fits(game.board, { ...game.piece, y: game.piece.y + distance + 1 })) distance += 1;
  return distance;
}

export const ghostOf = (game) => ({ ...game.piece, y: game.piece.y + dropDistance(game) });

/** Full rows of the board, top to bottom. */
export function fullRows(board) {
  const rows = [];
  for (let row = 0; row < HEIGHT; row += 1) {
    let full = true;
    for (let x = 0; x < WIDTH && full; x += 1) full = board[row * WIDTH + x] !== 0;
    if (full) rows.push(row);
  }
  return rows;
}

function removeRows(board, rows) {
  for (const row of rows) {
    board.copyWithin(WIDTH, 0, row * WIDTH);
    board.fill(0, 0, WIDTH);
  }
}

/**
 * Fixes the piece in the well, clears full rows, scores, and brings the next piece (or ends the level).
 * Returns { rows (the cleared rows, top to bottom), points, levelDone, over }.
 */
export function lock(game) {
  if (game.state !== 'play') return { rows: [], points: 0, levelDone: false, over: false };
  const cells = cellsOf(game.piece);
  for (const [x, y] of cells) game.board[y * WIDTH + x] = game.piece.type + 1;
  const rows = fullRows(game.board);
  removeRows(game.board, rows);
  const levelNumber = game.level + 1;
  let points = LINE_POINTS[rows.length] * levelNumber;
  game.lines += rows.length;
  game.levelLines += rows.length;
  game.placed += 1;
  game.holdUsed = false;
  // Locked entirely above the visible well: the stack has reached the top.
  if (cells.every(([, y]) => y < HIDDEN) && !rows.length) {
    game.state = 'over';
    game.score += points;
    return { rows, points, levelDone: false, over: true };
  }
  if (game.placed >= LEVELS[game.level].pieces) {
    points += LEVEL_BONUS * levelNumber;
    game.score += points;
    game.state = game.level === LEVELS.length - 1 ? 'won' : 'levelDone';
    game.piece = null;
    return { rows, points, levelDone: true, over: false };
  }
  game.score += points;
  spawn(game, pieceAt(game.seed, game.drawn));
  game.drawn += 1;
  return { rows, points, levelDone: false, over: game.state === 'over' };
}

/** Points for a drop: 1 per row of soft drop, 2 per row of hard drop. */
export function addDropPoints(game, rows, hard) {
  game.score += rows * (hard ? 2 : 1);
}

/** Drops the piece to the bottom and locks it. */
export function hardDrop(game) {
  const rows = dropDistance(game);
  game.piece = { ...game.piece, y: game.piece.y + rows };
  addDropPoints(game, rows, true);
  return { distance: rows, ...lock(game) };
}

/** Swaps the piece in play with the held one (once per piece). */
export function holdPiece(game) {
  if (game.state !== 'play' || game.holdUsed) return false;
  const current = game.piece.type;
  if (game.hold < 0) {
    // The held piece leaves play: the next one comes from the sequence; it still counts once it is locked.
    if (piecesLeft(game) <= 1) return false; // nothing left to bring in
    game.hold = current;
    spawn(game, pieceAt(game.seed, game.drawn));
    game.drawn += 1;
  } else {
    const held = game.hold;
    game.hold = current;
    spawn(game, held);
  }
  game.holdUsed = true;
  return true;
}

/** Advances from a cleared level to the next. */
export function nextLevel(game) {
  if (game.state !== 'levelDone') return false;
  startLevel(game, game.level + 1);
  return true;
}

/* ---------- saving ---------- */

/** A plain object for storage (the board as a string of digits). */
export function serialize(game) {
  return {
    seed: game.seed,
    level: game.level,
    board: Array.from(game.board).join(''),
    drawn: game.drawn,
    placed: game.placed,
    piece: game.piece && { ...game.piece },
    hold: game.hold,
    holdUsed: game.holdUsed,
    score: game.score,
    lines: game.lines,
    levelLines: game.levelLines,
    state: game.state
  };
}

const isCount = (value) => Number.isInteger(value) && value >= 0;

/** The game from `serialize()`, or null if anything is out of range. */
export function deserialize(data) {
  if (!data || typeof data !== 'object') return null;
  const { seed, level, board, drawn, placed, piece, hold, holdUsed, score, lines, levelLines, state } = data;
  if (!isCount(seed) || seed > 0xffffffff || !Number.isInteger(level) || level < 0 || level >= LEVELS.length) return null;
  if (typeof board !== 'string' || board.length !== WIDTH * HEIGHT || !/^[0-8]+$/.test(board)) return null;
  if (![drawn, placed, score, lines, levelLines].every(isCount) || placed > LEVELS[level].pieces || drawn > TOTAL_PIECES + LEVELS.length) return null;
  if (!['play', 'levelDone', 'won', 'over'].includes(state) || !Number.isInteger(hold) || hold < -1 || hold > 6 || typeof holdUsed !== 'boolean') return null;
  const game = {
    seed, level, board: Int8Array.from(board, Number), drawn, placed, piece: null, hold, holdUsed, score, lines, levelLines, state
  };
  if (state === 'play') {
    if (!piece || typeof piece !== 'object' || ![piece.type, piece.rot].every(Number.isInteger) || piece.type < 0 || piece.type > 6 || piece.rot < 0 || piece.rot > 3) return null;
    if (!Number.isInteger(piece.x) || !Number.isInteger(piece.y)) return null;
    game.piece = { type: piece.type, rot: piece.rot, x: piece.x, y: piece.y };
    if (!fits(game.board, game.piece)) return null;
  }
  return game;
}
