// Lights: pure rules, the generator and an exact solver. No DOM; unit-tested in tests/core.test.mjs.
//
// Pressing a cell flips it and its neighbours (the pattern decides which). Every board comes from random
// presses on a dark board, so it can always be switched off. The solver works over GF(2): pressing a cell twice
// undoes it, so a solution is a set of cells, found by Gaussian elimination; the shortest one is the "par".
import { createRng } from '../../../shared/kit.js';

export const SIZES = {
  easy: { label: '4×4', size: 4 },
  medium: { label: '5×5', size: 5 },
  hard: { label: '6×6', size: 6 },
  expert: { label: '7×7', size: 7 }
};
export const PATTERNS = {
  plus: { label: 'Plus', offsets: [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]] },
  cross: { label: 'Cross', offsets: [[0, 0], [-1, -1], [-1, 1], [1, -1], [1, 1]] }
};

/** The cells a press on `index` flips. */
export function reach(size, pattern, index) {
  const row = Math.floor(index / size);
  const col = index % size;
  const cells = [];
  for (const [dr, dc] of PATTERNS[pattern].offsets) {
    const r = row + dr;
    const c = col + dc;
    if (r >= 0 && r < size && c >= 0 && c < size) cells.push(r * size + c);
  }
  return cells;
}

/** Presses a cell: returns a new board. */
export function press(size, pattern, lights, index) {
  const next = lights.slice();
  for (const cell of reach(size, pattern, index)) next[cell] ^= 1;
  return next;
}

export const isDark = (lights) => lights.every((on) => !on);
export const litCount = (lights) => lights.reduce((sum, on) => sum + on, 0);

/**
 * The fewest presses that switch every light off, as a 0/1 array per cell; null if impossible.
 * Gaussian elimination over GF(2), then every combination of the free cells (at most 2^12) for the shortest.
 */
export function solve(size, pattern, lights) {
  const n = size * size;
  // Row i of the system: which presses flip cell i, and whether cell i is lit.
  const rows = Array.from({ length: n }, (_, i) => {
    const row = new Uint8Array(n + 1);
    row[n] = lights[i];
    return row;
  });
  for (let j = 0; j < n; j += 1) for (const i of reach(size, pattern, j)) rows[i][j] = 1;
  const pivots = [];
  let rank = 0;
  for (let col = 0; col < n && rank < n; col += 1) {
    const found = rows.findIndex((row, i) => i >= rank && row[col]);
    if (found < 0) continue;
    [rows[rank], rows[found]] = [rows[found], rows[rank]];
    for (let i = 0; i < n; i += 1) {
      if (i !== rank && rows[i][col]) for (let k = col; k <= n; k += 1) rows[i][k] ^= rows[rank][k];
    }
    pivots.push(col);
    rank += 1;
  }
  for (let i = rank; i < n; i += 1) if (rows[i][n]) return null; // 0 = 1: no solution
  const isPivot = new Uint8Array(n);
  for (const col of pivots) isPivot[col] = 1;
  const free = [];
  for (let col = 0; col < n; col += 1) if (!isPivot[col]) free.push(col);
  let bestPresses = null;
  let bestCount = Infinity;
  const limit = 2 ** Math.min(free.length, 12);
  for (let mask = 0; mask < limit; mask += 1) {
    const x = new Uint8Array(n);
    free.forEach((col, k) => {
      x[col] = (mask >> k) & 1;
    });
    for (let r = rank - 1; r >= 0; r -= 1) {
      const col = pivots[r];
      let value = rows[r][n];
      for (const f of free) if (rows[r][f]) value ^= x[f];
      x[col] = value;
    }
    const count = x.reduce((sum, v) => sum + v, 0);
    if (count < bestCount) {
      bestCount = count;
      bestPresses = x;
    }
  }
  return Array.from(bestPresses);
}

/** The par of a board: its shortest solution's length. */
export const par = (size, pattern, lights) => solve(size, pattern, lights).reduce((sum, v) => sum + v, 0);

/**
 * A board from a seed: random distinct presses on a dark board (about a third of the cells), so it can be
 * solved; never already dark, and with a par of at least half the presses.
 */
export function generate(level, pattern, seed) {
  const { size } = SIZES[level];
  const rng = createRng(seed);
  const n = size * size;
  const presses = Math.max(3, Math.round(n / 3));
  for (;;) {
    const cells = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      [cells[i], cells[j]] = [cells[j], cells[i]];
    }
    let lights = new Array(n).fill(0);
    for (const cell of cells.slice(0, presses)) lights = press(size, pattern, lights, cell);
    if (!isDark(lights) && par(size, pattern, lights) >= Math.ceil(presses / 2)) return lights;
  }
}

/** Stars for a solved board: 3 at par, 2 within par + 3 (or + 25 %), else 1. */
export function stars(moves, best) {
  if (moves <= best) return 3;
  if (moves <= best + Math.max(3, Math.ceil(best / 4))) return 2;
  return 1;
}

export function validLights(lights, size) {
  return Array.isArray(lights) && lights.length === size * size && lights.every((on) => on === 0 || on === 1);
}
