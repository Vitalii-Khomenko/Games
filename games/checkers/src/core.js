// Checkers: pure rules for Russian and English draughts, notation and the computer's search. No DOM;
// unit-tested in tests/core.test.mjs.
//
// The board is 64 squares, index = row * 8 + col, row 0 at the top. Pieces: LIGHT man 1, LIGHT king 2,
// DARK man -1, DARK king -2. Light starts on rows 5–7 and moves up; dark starts on rows 0–2 and moves down.
// Only dark squares ((row + col) odd) are used, so a1 (row 7, col 0) is dark, as on a real board.
import { randomInt } from '../../../shared/kit.js';

export const LIGHT = 1;
export const DARK = -1;
export const SIDE_NAMES = { [LIGHT]: 'Light', [DARK]: 'Dark' };

/**
 * flying: kings move and capture along whole diagonals; menBack: men may capture backwards;
 * crown: a man that reaches the far row during a capture is crowned and keeps capturing (Russian),
 * otherwise the move ends there (English). quietLimit: plies of king moves without a capture that draw.
 */
export const VARIANTS = {
  russian: { label: 'Russian', flying: true, menBack: true, crown: true, first: LIGHT, kingValue: 280, quietLimit: 30 },
  english: { label: 'English', flying: false, menBack: false, crown: false, first: DARK, kingValue: 160, quietLimit: 80 }
};
export const LEVELS = {
  easy: { label: 'Easy' },
  normal: { label: 'Normal' },
  hard: { label: 'Hard' }
};

const DIRECTIONS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const rowOf = (square) => square >> 3;
const colOf = (square) => square & 7;
const inside = (row, col) => row >= 0 && row < 8 && col >= 0 && col < 8;
const forward = (side) => (side === LIGHT ? -1 : 1);
const farRow = (side) => (side === LIGHT ? 0 : 7);
export const isDark = (square) => (rowOf(square) + colOf(square)) % 2 === 1;
export const sideOf = (piece) => Math.sign(piece);
export const isKing = (piece) => Math.abs(piece) === 2;

/** "a1" … "h8": file from the left, rank from the bottom (Light's side). */
export const squareName = (square) => 'abcdefgh'[colOf(square)] + (8 - rowOf(square));
export function parseSquare(name) {
  const match = /^([a-h])([1-8])$/.exec(name);
  return match ? (8 - Number(match[2])) * 8 + 'abcdefgh'.indexOf(match[1]) : -1;
}
/** "c3-d4" for a step, "c3:e5:c7" for a capture. */
export const moveName = (move) => move.path.map(squareName).join(move.captured.length ? ':' : '-');

export function startBoard() {
  const board = new Int8Array(64);
  for (let square = 0; square < 64; square += 1) {
    if (!isDark(square)) continue;
    if (rowOf(square) < 3) board[square] = -1;
    else if (rowOf(square) > 4) board[square] = 1;
  }
  return board;
}

/* ---------- move generation ---------- */

/** Every capture sequence of the piece on `from`. Captured pieces stay on the board until the move ends. */
function captureSequences(board, from, rules, out) {
  const piece = board[from];
  const side = sideOf(piece);
  board[from] = 0; // the moving piece may pass its own starting square
  const path = [from];
  const captured = [];

  /** The jumps from `square`: [{ over, landings }] (more than one landing only for a flying king). */
  const jumps = (square, king) => {
    const list = [];
    for (const [dr, dc] of DIRECTIONS) {
      if (!king && !rules.menBack && dr !== forward(side)) continue;
      let r = rowOf(square) + dr;
      let c = colOf(square) + dc;
      if (king && rules.flying) {
        while (inside(r, c) && board[r * 8 + c] === 0) {
          r += dr;
          c += dc;
        }
      }
      if (!inside(r, c)) continue;
      const over = r * 8 + c;
      if (sideOf(board[over]) !== -side || captured.includes(over)) continue;
      const landings = [];
      for (let lr = r + dr, lc = c + dc; inside(lr, lc) && board[lr * 8 + lc] === 0; lr += dr, lc += dc) {
        landings.push(lr * 8 + lc);
        if (!(king && rules.flying)) break;
      }
      if (landings.length) list.push({ over, landings });
    }
    return list;
  };

  const walk = (square, king) => {
    const options = jumps(square, king);
    if (!options.length) {
      if (captured.length) out.push({ from, to: square, path: [...path], captured: [...captured], promote: king && !isKing(piece) });
      return;
    }
    for (const { over, landings } of options) {
      captured.push(over);
      // A flying king that can keep capturing from some landing squares must land on one of those.
      let choices = landings;
      if (landings.length > 1) {
        const onward = landings.filter((land) => jumps(land, true).length > 0);
        if (onward.length) choices = onward;
      }
      for (const land of choices) {
        const crowned = !king && rowOf(land) === farRow(side);
        path.push(land);
        if (crowned && !rules.crown) out.push({ from, to: land, path: [...path], captured: [...captured], promote: true });
        else walk(land, king || crowned);
        path.pop();
      }
      captured.pop();
    }
  };

  walk(from, isKing(piece));
  board[from] = piece;
}

/** All legal moves for `side`. Capturing is compulsory, and a capture must be taken to its end. */
export function generateMoves(board, side, rules) {
  const captures = [];
  for (let square = 0; square < 64; square += 1) {
    if (sideOf(board[square]) === side) captureSequences(board, square, rules, captures);
  }
  if (captures.length) return captures;
  const moves = [];
  for (let from = 0; from < 64; from += 1) {
    const piece = board[from];
    if (sideOf(piece) !== side) continue;
    const king = isKing(piece);
    for (const [dr, dc] of DIRECTIONS) {
      if (!king && dr !== forward(side)) continue;
      for (let r = rowOf(from) + dr, c = colOf(from) + dc; inside(r, c) && board[r * 8 + c] === 0; r += dr, c += dc) {
        const to = r * 8 + c;
        moves.push({ from, to, path: [from, to], captured: [], promote: !king && r === farRow(side) });
        if (!(king && rules.flying)) break;
      }
    }
  }
  return moves;
}

function makeOnBoard(board, move) {
  const piece = board[move.from];
  const removed = move.captured.map((square) => board[square]);
  board[move.from] = 0;
  for (const square of move.captured) board[square] = 0;
  board[move.to] = move.promote ? sideOf(piece) * 2 : piece;
  return { piece, removed };
}

function undoOnBoard(board, move, saved) {
  board[move.to] = 0;
  move.captured.forEach((square, i) => {
    board[square] = saved.removed[i];
  });
  board[move.from] = saved.piece;
}

/* ---------- a game ---------- */

const positionKey = (board, side) => side + ':' + board.join(',');

export function createGame(variant = 'russian') {
  const rules = VARIANTS[variant];
  const board = startBoard();
  const game = { variant, rules, board, turn: rules.first, quiet: 0, seen: new Map(), moves: [] };
  game.seen.set(positionKey(board, game.turn), 1);
  return game;
}

export const legalMoves = (game) => generateMoves(game.board, game.turn, game.rules);

export function applyMove(game, move) {
  const piece = game.board[move.from];
  makeOnBoard(game.board, move);
  game.quiet = move.captured.length || !isKing(piece) ? 0 : game.quiet + 1;
  game.turn = -game.turn;
  game.moves.push(move);
  const key = positionKey(game.board, game.turn);
  game.seen.set(key, (game.seen.get(key) ?? 0) + 1);
}

/** The legal move with this path (a list of squares), or null. */
export function findMove(game, path) {
  return legalMoves(game).find((move) => move.path.length === path.length && move.path.every((square, i) => square === path[i])) ?? null;
}

/** Rebuilds a game from its move paths; null if one is illegal. */
export function replay(variant, paths) {
  if (!VARIANTS[variant]) return null;
  const game = createGame(variant);
  for (const path of paths) {
    const move = Array.isArray(path) ? findMove(game, path) : null;
    if (!move) return null;
    applyMove(game, move);
  }
  return game;
}

export function pieceCount(board, side) {
  let count = 0;
  for (const piece of board) if (sideOf(piece) === side) count += 1;
  return count;
}

/**
 * { over, winner, reason }: a side that cannot move loses ('captured' when it has no pieces, else 'blocked');
 * the same position three times ('repetition') or too many quiet king moves ('quiet') is a draw (winner 0).
 */
export function status(game) {
  if (!legalMoves(game).length) {
    return { over: true, winner: -game.turn, reason: pieceCount(game.board, game.turn) ? 'blocked' : 'captured' };
  }
  if ((game.seen.get(positionKey(game.board, game.turn)) ?? 0) >= 3) return { over: true, winner: 0, reason: 'repetition' };
  if (game.quiet >= game.rules.quietLimit) return { over: true, winner: 0, reason: 'quiet' };
  return { over: false, winner: 0, reason: '' };
}

/* ---------- the computer ---------- */

const WIN = 100000;

/** Score for Light: material, men's progress, centre, the back row kept as a guard against crowning. */
export function evaluate(board, rules) {
  let score = 0;
  for (let square = 0; square < 64; square += 1) {
    const piece = board[square];
    if (!piece) continue;
    const side = sideOf(piece);
    const row = rowOf(square);
    const col = colOf(square);
    let value;
    if (isKing(piece)) value = rules.kingValue;
    else {
      const progress = side === LIGHT ? 7 - row : row;
      value = 100 + progress * 3 + (progress === 0 ? 6 : 0);
    }
    if (row >= 2 && row <= 5 && col >= 2 && col <= 5) value += 6;
    if (col === 0 || col === 7) value -= 3;
    score += side * value;
  }
  return score;
}

const now = () => globalThis.performance?.now() ?? Date.now();

class TimeUp extends Error {}

function negamax(board, side, depth, alpha, beta, rules, context, ply) {
  context.nodes += 1;
  if ((context.nodes & 1023) === 0 && now() > context.deadline) throw new TimeUp();
  const moves = generateMoves(board, side, rules);
  if (!moves.length) return -WIN + ply;
  const forced = moves[0].captured.length > 0;
  // Captures are compulsory, so they are searched past the horizon (up to a limit) to avoid blunders.
  if (depth <= 0 && (!forced || ply >= context.maxPly)) return side * evaluate(board, rules);
  if (forced) moves.sort((a, b) => b.captured.length - a.captured.length);
  let best = -Infinity;
  for (const move of moves) {
    const saved = makeOnBoard(board, move);
    const score = -negamax(board, -side, depth - 1, -beta, -alpha, rules, context, ply + 1);
    undoOnBoard(board, move, saved);
    if (score > best) best = score;
    if (score > alpha) alpha = score;
    if (alpha >= beta) break;
  }
  return best;
}

/** Scores of the root moves for the side to move, searched to `depth`. */
function scoreRoot(game, moves, depth, context) {
  const board = Int8Array.from(game.board);
  return moves.map((move) => {
    const saved = makeOnBoard(board, move);
    const score = -negamax(board, -game.turn, depth - 1, -WIN * 2, WIN * 2, game.rules, context, 1);
    undoOnBoard(board, move, saved);
    return score;
  });
}

/**
 * The computer's move. easy: two plies with a lot of noise; normal: four plies; hard: deepening search for
 * up to `budgetMs` (ten plies at most). Returns null when there is no legal move.
 */
export function chooseMove(game, level, rng, budgetMs = 700) {
  const moves = legalMoves(game);
  if (moves.length <= 1) return moves[0] ?? null;
  const settings = { easy: { depth: 2, noise: 90 }, normal: { depth: 4, noise: 12 }, hard: { depth: 10, noise: 2 } }[level] ?? { depth: 4, noise: 12 };
  const context = { nodes: 0, deadline: level === 'hard' ? now() + budgetMs : Infinity, maxPly: 24 };
  let scores = scoreRoot(game, moves, 1, context);
  let order = moves.map((_, i) => i);
  for (let depth = 2; depth <= settings.depth; depth += 1) {
    // Best moves first: alpha-beta then cuts the others sooner.
    order.sort((a, b) => scores[b] - scores[a]);
    try {
      const deeper = scoreRoot(game, order.map((i) => moves[i]), depth, context);
      const next = new Array(moves.length);
      order.forEach((index, k) => {
        next[index] = deeper[k];
      });
      scores = next;
    } catch (error) {
      if (error instanceof TimeUp) break;
      throw error;
    }
    if (Math.max(...scores) > WIN / 2) break; // a forced win is found
  }
  const noisy = scores.map((score) => score + (rng() * 2 - 1) * settings.noise);
  let best = 0;
  for (let i = 1; i < moves.length; i += 1) if (noisy[i] > noisy[best]) best = i;
  return moves[best];
}

/** A random legal move (for tests and as a fallback). */
export function randomMove(game, rng) {
  const moves = legalMoves(game);
  return moves.length ? moves[randomInt(rng, moves.length)] : null;
}
