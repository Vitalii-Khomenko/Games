// Sudoku rules, solver and generator (no DOM). A grid is an array of 81 digits, 0 = empty, index = row * 9 + col.
import { createRng, shuffle } from '../../../shared/kit.js';

export const LEVELS = {
  easy: { label: 'Easy', clues: 38, singles: true },
  medium: { label: 'Medium', clues: 32, singles: true },
  hard: { label: 'Hard', clues: 27, singles: false },
  expert: { label: 'Expert', clues: 24, singles: false }
};
export const LEVEL_IDS = Object.keys(LEVELS);
const ALL = 0x3fe; // bits 1..9

export const rowOf = (index) => Math.floor(index / 9);
export const colOf = (index) => index % 9;
export const boxOf = (index) => Math.floor(rowOf(index) / 3) * 3 + Math.floor(colOf(index) / 3);

/** UNITS: 27 lists of 9 indices (rows, columns, boxes). PEERS[i]: the 20 cells that share a unit with i. */
export const UNITS = [];
for (let i = 0; i < 9; i += 1) {
  UNITS.push(Array.from({ length: 9 }, (_, k) => i * 9 + k));
  UNITS.push(Array.from({ length: 9 }, (_, k) => k * 9 + i));
  UNITS.push(Array.from({ length: 9 }, (_, k) => (Math.floor(i / 3) * 3 + Math.floor(k / 3)) * 9 + (i % 3) * 3 + (k % 3)));
}
export const PEERS = Array.from({ length: 81 }, (_, index) => {
  const set = new Set();
  for (const unit of UNITS) if (unit.includes(index)) for (const other of unit) if (other !== index) set.add(other);
  return [...set];
});

const bitCount = (mask) => {
  let count = 0;
  for (let m = mask; m; m &= m - 1) count += 1;
  return count;
};

/** Bitmask of digits still possible in a cell (bit d set = digit d allowed). */
export function candidates(grid, index) {
  let used = 0;
  for (const peer of PEERS[index]) used |= 1 << grid[peer];
  return ALL & ~used;
}

/**
 * Counts solutions up to `limit` (depth-first, fewest candidates first).
 * With `rng`, candidates are tried in random order and `onSolution` receives the first grid found.
 */
export function countSolutions(input, limit = 2, { rng = null, onSolution = null } = {}) {
  const grid = [...input];
  for (let index = 0; index < 81; index += 1) {
    if (grid[index] && !(candidates(grid, index) & (1 << grid[index]))) return 0; // givens clash
  }
  let found = 0;
  const solve = () => {
    let best = -1;
    let bestMask = 0;
    let bestCount = 10;
    for (let index = 0; index < 81; index += 1) {
      if (grid[index]) continue;
      const mask = candidates(grid, index);
      const count = bitCount(mask);
      if (count === 0) return;
      if (count < bestCount) {
        best = index;
        bestMask = mask;
        bestCount = count;
        if (count === 1) break;
      }
    }
    if (best < 0) {
      found += 1;
      if (onSolution && found === 1) onSolution([...grid]);
      return;
    }
    const digits = [];
    for (let d = 1; d <= 9; d += 1) if (bestMask & (1 << d)) digits.push(d);
    if (rng) shuffle(digits, rng);
    for (const digit of digits) {
      grid[best] = digit;
      solve();
      if (found >= limit) break;
    }
    grid[best] = 0;
  };
  solve();
  return found;
}

/** The solution of a grid, or null when it has none. */
export function solve(grid) {
  let solution = null;
  countSolutions(grid, 1, { onSolution: (result) => (solution = result) });
  return solution;
}

/** True when naked and hidden singles alone solve the grid (a gentle, guess-free puzzle). */
export function solvableBySingles(input) {
  const grid = [...input];
  let progress = true;
  while (progress) {
    progress = false;
    for (let index = 0; index < 81; index += 1) {
      if (grid[index]) continue;
      const mask = candidates(grid, index);
      if (!mask) return false;
      if (bitCount(mask) === 1) {
        grid[index] = Math.log2(mask);
        progress = true;
      }
    }
    for (const unit of UNITS) {
      for (let digit = 1; digit <= 9; digit += 1) {
        if (unit.some((index) => grid[index] === digit)) continue;
        const spots = unit.filter((index) => !grid[index] && candidates(grid, index) & (1 << digit));
        if (spots.length === 0) return false;
        if (spots.length === 1) {
          grid[spots[0]] = digit;
          progress = true;
        }
      }
    }
  }
  return grid.every(Boolean);
}

/** A complete random grid. */
export function generateSolution(rng) {
  let solution = null;
  countSolutions(new Array(81).fill(0), 1, { rng, onSolution: (grid) => (solution = grid) });
  return solution;
}

/**
 * A puzzle for a level and seed (same seed, same puzzle): { level, seed, givens, solution, clues }.
 * Cells are removed in symmetric pairs while the solution stays unique, down to the level's clue count
 * (or as low as the grid allows). Easy and Medium must also be solvable with singles only.
 */
export function generatePuzzle(levelId, seed) {
  const level = LEVELS[levelId];
  if (!level) throw new Error('Unknown level: ' + levelId);
  const rng = createRng(seed);
  let best = null;
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const solution = generateSolution(rng);
    const grid = [...solution];
    let clues = 81;
    const order = shuffle(Array.from({ length: 41 }, (_, i) => i), rng);
    for (const index of order) {
      if (clues <= level.clues) break;
      const mirror = 80 - index;
      const pair = index === mirror ? [index] : [index, mirror];
      if (clues - pair.length < level.clues - 1) continue;
      const saved = pair.map((i) => grid[i]);
      for (const i of pair) grid[i] = 0;
      const unique = countSolutions(grid, 2) === 1;
      if (unique && (!level.singles || solvableBySingles(grid))) clues -= pair.length;
      else pair.forEach((i, k) => (grid[i] = saved[k]));
    }
    if (!best || clues < best.clues) best = { grid: [...grid], solution, clues };
    if (clues <= level.clues + 1) break;
  }
  return { level: levelId, seed, givens: best.grid, solution: best.solution, clues: best.clues };
}

/** Indices of filled cells that repeat a digit in their row, column or box. */
export function conflicts(values) {
  const out = new Set();
  for (let index = 0; index < 81; index += 1) {
    if (!values[index]) continue;
    for (const peer of PEERS[index]) {
      if (values[peer] === values[index]) {
        out.add(index);
        out.add(peer);
      }
    }
  }
  return out;
}

/** How many times each digit 1–9 is placed (index 0 unused). */
export function digitCounts(values) {
  const counts = new Array(10).fill(0);
  for (const value of values) if (value) counts[value] += 1;
  return counts;
}

export const isSolved = (values, solution) => values.every((value, index) => value === solution[index]);

/** Notes are bitmasks: bit d set = digit d noted. */
export const toggleNote = (mask, digit) => mask ^ (1 << digit);
export const hasNote = (mask, digit) => Boolean(mask & (1 << digit));
