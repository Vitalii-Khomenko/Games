// Orbs: pure rules for the swap-to-match puzzle. Board, the only-if-it-matches swap, cascades, scoring,
// the end of the game and the seeded colour sequence. No DOM; unit-tested in tests/core.test.mjs.

export const SIZE = 8;
export const CELLS = SIZE * SIZE;
export const COLOR_NAMES = ['Red', 'Yellow', 'Green', 'Blue', 'Violet', 'White', 'Orange'];
export const MODES = {
  5: { label: 'Relaxed', note: '5 colours: lines are easy to find and games last long.' },
  6: { label: 'Classic', note: '6 colours: plan ahead, or the moves run out.' },
  7: { label: 'Hard', note: '7 colours: every move counts.' }
};

export const rowOf = (cell) => Math.floor(cell / SIZE);
export const colOf = (cell) => cell % SIZE;
export const adjacent = (a, b) => (rowOf(a) === rowOf(b) && Math.abs(a - b) === 1) || Math.abs(a - b) === SIZE;
export const cellName = (cell) => 'abcdefgh'[colOf(cell)] + (SIZE - rowOf(cell));

/** Points for one line of `length` orbs: 5 × 1 + 2 + … + (length − 1): 15, 30, 50, 75, 105, 140. */
export const linePoints = (length) => (5 * length * (length - 1)) / 2;

/** A colour from the game's sequence: a hash of the seed and the draw number, so a save needs only the count. */
export function colorAt(seed, n, colors) {
  let h = (seed ^ Math.imul(n + 1, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return h % colors;
}

function draw(game) {
  const color = colorAt(game.seed, game.drawn, game.colors);
  game.drawn += 1;
  return color;
}

/** Lines of three or more of one colour: [{ cells, color, length }], rows first. */
export function findLines(board) {
  const lines = [];
  for (const horizontal of [true, false]) {
    for (let a = 0; a < SIZE; a += 1) {
      let run = [];
      for (let b = 0; b <= SIZE; b += 1) {
        const cell = horizontal ? a * SIZE + b : b * SIZE + a;
        if (b < SIZE && run.length && board[cell] === board[run[0]]) run.push(cell);
        else {
          if (run.length >= 3) lines.push({ cells: run, color: board[run[0]], length: run.length });
          run = b < SIZE ? [cell] : [];
        }
      }
    }
  }
  return lines;
}

/** Would the orb at `cell` be part of a line (looking only at lines through it)? */
function inLine(board, cell) {
  const color = board[cell];
  const r = rowOf(cell);
  const c = colOf(cell);
  let across = 1;
  for (let x = c - 1; x >= 0 && board[r * SIZE + x] === color; x -= 1) across += 1;
  for (let x = c + 1; x < SIZE && board[r * SIZE + x] === color; x += 1) across += 1;
  if (across >= 3) return true;
  let down = 1;
  for (let y = r - 1; y >= 0 && board[y * SIZE + c] === color; y -= 1) down += 1;
  for (let y = r + 1; y < SIZE && board[y * SIZE + c] === color; y += 1) down += 1;
  return down >= 3;
}

/** Does swapping a and b make a line? */
export function swapMakesLine(board, a, b) {
  if (!adjacent(a, b) || board[a] === board[b]) return false;
  [board[a], board[b]] = [board[b], board[a]];
  const result = inLine(board, a) || inLine(board, b);
  [board[a], board[b]] = [board[b], board[a]];
  return result;
}

/** Every allowed swap, as [a, b] with a < b. */
export function validMoves(board) {
  const moves = [];
  for (let cell = 0; cell < CELLS; cell += 1) {
    if (colOf(cell) < SIZE - 1 && swapMakesLine(board, cell, cell + 1)) moves.push([cell, cell + 1]);
    if (rowOf(cell) < SIZE - 1 && swapMakesLine(board, cell, cell + SIZE)) moves.push([cell, cell + SIZE]);
  }
  return moves;
}

/**
 * A new game: the board is filled from the colour sequence with no line on it and at least one move.
 * { seed, colors, board, ids (one id per orb, for animation), nextId, drawn, score, moves, lines, best, over }
 */
export function createGame(seed, colors = 6) {
  const game = {
    seed: seed >>> 0, colors, board: new Int8Array(CELLS), ids: new Int32Array(CELLS), nextId: 0, drawn: 0,
    score: 0, moves: 0, lines: 0, best: 0, over: false
  };
  do {
    for (let cell = 0; cell < CELLS; cell += 1) {
      do game.board[cell] = draw(game);
      while (
        (colOf(cell) >= 2 && game.board[cell - 1] === game.board[cell] && game.board[cell - 2] === game.board[cell]) ||
        (rowOf(cell) >= 2 && game.board[cell - SIZE] === game.board[cell] && game.board[cell - 2 * SIZE] === game.board[cell])
      );
    }
  } while (!validMoves(game.board).length);
  for (let cell = 0; cell < CELLS; cell += 1) game.ids[cell] = game.nextId++;
  return game;
}

/**
 * Swaps a and b if that makes a line, then clears lines and lets orbs fall until the board is still.
 * Returns null for a refused swap, else { waves: [{ cleared, lines, points, chain, board, ids, born }], points }.
 * Each wave lists the cells cleared (on the board before it falls) and the board after the fall; `born` are the
 * ids of the new orbs, which come in from above. Waves after the first multiply their points (×2, ×3…).
 */
export function swap(game, a, b) {
  if (game.over || !swapMakesLine(game.board, a, b)) return null;
  const { board, ids } = game;
  [board[a], board[b]] = [board[b], board[a]];
  [ids[a], ids[b]] = [ids[b], ids[a]];
  game.moves += 1;
  const waves = [];
  let total = 0;
  for (let chain = 1; ; chain += 1) {
    const lines = findLines(board);
    if (!lines.length) break;
    const cleared = new Set(lines.flatMap((line) => line.cells));
    const points = lines.reduce((sum, line) => sum + linePoints(line.length), 0) * chain;
    total += points;
    game.lines += lines.length;
    game.best = Math.max(game.best, ...lines.map((line) => line.length));
    // Fall: each column keeps its surviving orbs in order at the bottom; new ones fill the top.
    const born = [];
    for (let col = 0; col < SIZE; col += 1) {
      const keep = [];
      for (let row = SIZE - 1; row >= 0; row -= 1) {
        const cell = row * SIZE + col;
        if (!cleared.has(cell)) keep.push([board[cell], ids[cell]]);
      }
      for (let row = SIZE - 1, k = 0; row >= 0; row -= 1, k += 1) {
        const cell = row * SIZE + col;
        if (k < keep.length) [board[cell], ids[cell]] = keep[k];
        else {
          board[cell] = draw(game);
          ids[cell] = game.nextId++;
          born.push(ids[cell]);
        }
      }
    }
    waves.push({ cleared: [...cleared], lines, points, chain, board: Int8Array.from(board), ids: Int32Array.from(ids), born });
  }
  game.score += total;
  game.over = validMoves(board).length === 0;
  return { waves, points: total };
}

/* ---------- saving ---------- */

export function serialize(game) {
  const { seed, colors, drawn, score, moves, lines, best, over } = game;
  return { seed, colors, board: Array.from(game.board).join(''), drawn, score, moves, lines, best, over };
}

const isCount = (value) => Number.isInteger(value) && value >= 0;

/** The game from `serialize()` (with fresh orb ids), or null if anything is out of range. */
export function deserialize(data) {
  if (!data || typeof data !== 'object') return null;
  const { seed, colors, board, drawn, score, moves, lines, best, over } = data;
  if (!isCount(seed) || seed > 0xffffffff || !MODES[colors] || typeof over !== 'boolean') return null;
  if (typeof board !== 'string' || board.length !== CELLS || ![...board].every((ch) => Number(ch) < colors)) return null;
  if (![drawn, score, moves, lines, best].every(isCount)) return null;
  const game = { seed, colors, board: Int8Array.from(board, Number), ids: new Int32Array(CELLS), nextId: 0, drawn, score, moves, lines, best, over };
  if (findLines(game.board).length) return null;
  for (let cell = 0; cell < CELLS; cell += 1) game.ids[cell] = game.nextId++;
  game.over = validMoves(game.board).length === 0;
  return game;
}
