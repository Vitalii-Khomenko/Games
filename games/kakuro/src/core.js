// Kakuro: pure rules, the generator and a solver. No DOM; unit-tested in tests/core.test.mjs.
//
// The grid has block cells (some carry sums) and open cells. A run is a row or column stretch of open cells;
// its digits are 1–9, all different, and add up to the run's sum. A puzzle is kept only when the solver finds
// exactly one solution; if a random fill has more, a few of its digits are given until only one is left.
import { createRng, randomInt } from '../../../shared/kit.js';

export const LEVELS = {
  easy: { label: 'Easy', size: 6, blocks: 0.18 },
  medium: { label: 'Medium', size: 8, blocks: 0.24 },
  hard: { label: 'Hard', size: 10, blocks: 0.26 }
};
const FILL_TRIES = 24;
const KEEP_TRIES = 6; // fills that need givens: try this many and keep the one with the fewest
const BUDGET = 60000; // search steps for one uniqueness check
const WEIGHT = [0, 5, 3, 2, 1, 1, 1, 2, 3, 5];

const bitCount = (mask) => {
  let count = 0;
  for (let m = mask; m; m &= m - 1) count += 1;
  return count;
};
const digitsOf = (mask) => [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => mask & (1 << d));

/** Every set of `length` different digits 1–9 that adds up to `sum`, as bit masks (bit d = digit d). */
const comboCache = new Map();
export function combos(length, sum) {
  const key = length * 100 + sum;
  if (comboCache.has(key)) return comboCache.get(key);
  const list = [];
  const walk = (from, left, total, mask) => {
    if (!left) {
      if (total === sum) list.push(mask);
      return;
    }
    for (let d = from; d <= 9; d += 1) {
      if (total + d > sum) break;
      walk(d + 1, left - 1, total + d, mask | (1 << d));
    }
  };
  walk(1, length, 0, 0);
  comboCache.set(key, list);
  return list;
}

/** The combinations of a run that still fit the digits already in it, as arrays of digits. */
export function runCombos(length, sum, placed = []) {
  const need = placed.reduce((mask, d) => mask | (1 << d), 0);
  return combos(length, sum).filter((mask) => (mask & need) === need).map(digitsOf);
}

/* ---------- the layout ---------- */

/**
 * Runs of a layout (`open[i]` true for open cells, size × size, row 0 and column 0 always blocks):
 * [{ dir: 'across' | 'down', clue: index of the block before it, cells: [indexes] }].
 */
export function findRuns(size, open) {
  const runs = [];
  for (const dir of ['across', 'down']) {
    for (let a = 0; a < size; a += 1) {
      let cells = [];
      for (let b = 0; b <= size; b += 1) {
        const index = dir === 'across' ? a * size + b : b * size + a;
        if (b < size && open[index]) {
          cells.push(index);
          continue;
        }
        if (cells.length) {
          const first = cells[0];
          runs.push({ dir, clue: dir === 'across' ? first - 1 : first - size, cells });
        }
        cells = [];
      }
    }
  }
  return runs;
}

/** A random layout with 180° symmetry: every run 2–9 long, open cells all connected. */
export function makeLayout(level, rng) {
  const { size, blocks } = LEVELS[level];
  for (;;) {
    const open = new Array(size * size).fill(false);
    for (let r = 1; r < size; r += 1) for (let c = 1; c < size; c += 1) open[r * size + c] = true;
    const mirror = (index) => {
      // Rotate inside the inner square (rows and columns 1 … size−1).
      const r = Math.floor(index / size);
      const c = index % size;
      return (size - r) * size + (size - c);
    };
    const inner = (size - 1) * (size - 1);
    for (let k = 0; k < Math.round((inner * blocks) / 2); k += 1) {
      const index = (1 + randomInt(rng, size - 1)) * size + 1 + randomInt(rng, size - 1);
      open[index] = false;
      open[mirror(index)] = false;
    }
    // Close cells left in a run of one, until none is left.
    for (let changed = true; changed;) {
      changed = false;
      for (let index = 0; index < size * size; index += 1) {
        if (!open[index]) continue;
        const r = Math.floor(index / size);
        const c = index % size;
        const across = (c > 1 && open[index - 1]) || (c < size - 1 && open[index + 1]);
        const down = (r > 1 && open[index - size]) || (r < size - 1 && open[index + size]);
        if (!across || !down) {
          open[index] = false;
          open[mirror(index)] = false;
          changed = true;
        }
      }
    }
    const cells = open.map((o, i) => (o ? i : -1)).filter((i) => i >= 0);
    if (cells.length < inner * 0.55) continue;
    if (findRuns(size, open).some((run) => run.cells.length > 9)) continue;
    // Connected?
    const seen = new Set([cells[0]]);
    const stack = [cells[0]];
    while (stack.length) {
      const index = stack.pop();
      for (const next of [index - 1, index + 1, index - size, index + size]) {
        if (next >= 0 && next < size * size && open[next] && !seen.has(next) && Math.abs((next % size) - (index % size)) <= 1) {
          seen.add(next);
          stack.push(next);
        }
      }
    }
    if (seen.size === cells.length) return open;
  }
}

/* ---------- solving ---------- */

/**
 * Counts solutions (up to `limit`) of runs with sums, given some fixed digits. Returns { count, solution,
 * solutions } (the solutions found, as Maps cell → digit). Past `budget` search steps it gives up and reports
 * `limit` solutions, so a puzzle it cannot settle quickly is never taken for a unique one.
 * Backtracking on the cell with the fewest candidates; a run's candidates allow only digits that leave its
 * remaining sum reachable with the digits still free.
 */
export function countSolutions(size, runs, sums, fixed = {}, limit = 2, budget = Infinity) {
  const cellRuns = new Map();
  runs.forEach((run, r) => run.cells.forEach((cell) => {
    if (!cellRuns.has(cell)) cellRuns.set(cell, []);
    cellRuns.get(cell).push(r);
  }));
  const cells = [...cellRuns.keys()];
  const value = new Map(cells.map((cell) => [cell, 0]));
  const used = runs.map(() => 0); // mask of digits in each run
  const total = runs.map(() => 0);
  const filled = runs.map(() => 0);
  const allowed = runs.map((run, r) => combos(run.cells.length, sums[r]).reduce((mask, combo) => mask | combo, 0));
  const place = (cell, d, sign) => {
    value.set(cell, sign > 0 ? d : 0);
    for (const r of cellRuns.get(cell)) {
      used[r] ^= 1 << d;
      total[r] += sign * d;
      filled[r] += sign;
    }
  };
  for (const [cell, d] of Object.entries(fixed)) {
    const index = Number(cell);
    if (value.has(index) && d) place(index, d, 1);
  }
  /** Digits a cell can take now. */
  const candidates = (cell) => {
    let mask = 0b1111111110;
    for (const r of cellRuns.get(cell)) {
      const left = runs[r].cells.length - filled[r];
      const need = sums[r] - total[r];
      let runMask = 0;
      // Digits d such that the other left−1 cells can make need−d from digits not used and not d.
      for (const combo of combos(left, need)) if ((combo & used[r]) === 0) runMask |= combo;
      mask &= runMask & allowed[r];
    }
    return mask;
  };
  let count = 0;
  let steps = 0;
  const solutions = [];
  const search = () => {
    if ((steps += 1) > budget) {
      count = limit;
      return;
    }
    let best = -1;
    let bestMask = 0;
    let bestCount = 10;
    for (const cell of cells) {
      if (value.get(cell)) continue;
      const mask = candidates(cell);
      const n = bitCount(mask);
      if (!n) return;
      if (n < bestCount) {
        best = cell;
        bestMask = mask;
        bestCount = n;
        if (n === 1) break;
      }
    }
    if (best < 0) {
      count += 1;
      solutions.push(new Map(value));
      return;
    }
    for (const d of digitsOf(bestMask)) {
      place(best, d, 1);
      search();
      place(best, d, -1);
      if (count >= limit) return;
    }
  };
  search();
  return { count, solution: solutions[0] ?? null, solutions };
}

/** Random digits for every open cell, all different along each run. */
function fillDigits(size, runs, rng) {
  const cellRuns = new Map();
  runs.forEach((run, r) => run.cells.forEach((cell) => {
    if (!cellRuns.has(cell)) cellRuns.set(cell, []);
    cellRuns.get(cell).push(r);
  }));
  const cells = [...cellRuns.keys()];
  const value = new Map();
  const used = runs.map(() => 0);
  let steps = 0;
  const walk = (k) => {
    if (k === cells.length) return true;
    if ((steps += 1) > 20000) return false;
    const cell = cells[k];
    // Extreme digits first, more often: their sums have fewer combinations, so fewer puzzles need givens.
    const digits = [1, 2, 3, 4, 5, 6, 7, 8, 9]
      .map((d) => ({ d, key: rng() * WEIGHT[d] }))
      .sort((a, b) => b.key - a.key)
      .map((entry) => entry.d);
    for (const d of digits) {
      if (cellRuns.get(cell).some((r) => used[r] & (1 << d))) continue;
      value.set(cell, d);
      for (const r of cellRuns.get(cell)) used[r] |= 1 << d;
      if (walk(k + 1)) return true;
      for (const r of cellRuns.get(cell)) used[r] &= ~(1 << d);
    }
    value.delete(cell);
    return false;
  };
  return walk(0) ? value : null;
}

/**
 * A puzzle from a level and a seed: { level, seed, size, open, runs, sums, solution (digit per cell, 0 on
 * blocks), given (true for digits shown from the start) }. The same level and seed always give the same puzzle.
 */
export function generatePuzzle(level, seed) {
  const { size } = LEVELS[level];
  const rng = createRng(seed);
  for (;;) {
    const open = makeLayout(level, rng);
    const runs = findRuns(size, open);
    let best = null;
    let tried = 0;
    for (let attempt = 0; attempt < FILL_TRIES && tried < KEEP_TRIES; attempt += 1) {
      const digits = fillDigits(size, runs, rng);
      if (!digits) continue;
      const sums = runs.map((run) => run.cells.reduce((sum, cell) => sum + digits.get(cell), 0));
      const given = givensFor(size, runs, sums, digits, rng);
      if (!given) continue;
      tried += 1;
      if (!best || given.size < best.given.size) best = { digits, sums, given };
      if (!given.size) break;
    }
    if (best) return finish(level, seed, size, open, runs, best.sums, best.digits, best.given);
  }
}

/**
 * The digits to show so that the solution is unique: while two solutions exist, give our digit in a cell where
 * they differ (that rules one out); then drop every given the puzzle does not need. null if a check runs out of
 * budget.
 */
function givensFor(size, runs, sums, digits, rng) {
  const fixedOf = (given) => Object.fromEntries([...given].map((cell) => [cell, digits.get(cell)]));
  const given = new Set();
  for (;;) {
    const { count, solutions } = countSolutions(size, runs, sums, fixedOf(given), 2, BUDGET);
    if (count === 1) break;
    if (solutions.length < 2) return null;
    const [a, b] = solutions;
    const differs = [...digits.keys()].filter((cell) => !given.has(cell) && a.get(cell) !== b.get(cell));
    given.add(differs[randomInt(rng, differs.length)]);
  }
  for (const cell of [...given]) {
    given.delete(cell);
    if (countSolutions(size, runs, sums, fixedOf(given), 2, BUDGET).count !== 1) given.add(cell);
  }
  return given;
}

function finish(level, seed, size, open, runs, sums, digits, given) {
  const solution = new Array(size * size).fill(0);
  for (const [cell, d] of digits) solution[cell] = d;
  return { level, seed, size, open, runs, sums, solution, given: solution.map((_, i) => given.has(i)) };
}

/* ---------- playing ---------- */

/**
 * The state of each run for some entries: 'open' (not full, no clash), 'ok' (full and right), 'bad' (a digit
 * twice, or full with the wrong sum, or already over the sum).
 */
export function runStates(puzzle, entries) {
  return puzzle.runs.map((run, r) => {
    const digits = run.cells.map((cell) => entries[cell]).filter(Boolean);
    const total = digits.reduce((sum, d) => sum + d, 0);
    if (new Set(digits).size !== digits.length || total > puzzle.sums[r]) return 'bad';
    if (digits.length < run.cells.length) return 'open';
    return total === puzzle.sums[r] ? 'ok' : 'bad';
  });
}

/** Cells whose digit appears twice in one of its runs. */
export function clashes(puzzle, entries) {
  const out = new Set();
  for (const run of puzzle.runs) {
    const seen = new Map();
    for (const cell of run.cells) {
      const d = entries[cell];
      if (!d) continue;
      if (seen.has(d)) {
        out.add(cell);
        out.add(seen.get(d));
      } else seen.set(d, cell);
    }
  }
  return out;
}

export const isSolved = (puzzle, entries) => puzzle.solution.every((d, i) => !puzzle.open[i] || entries[i] === d);
export const wrongCells = (puzzle, entries) => puzzle.solution.map((d, i) => (puzzle.open[i] && entries[i] && entries[i] !== d ? i : -1)).filter((i) => i >= 0);
export const emptyCount = (puzzle, entries) => puzzle.open.reduce((sum, open, i) => sum + (open && !entries[i] ? 1 : 0), 0);
export const initialEntries = (puzzle) => puzzle.solution.map((d, i) => (puzzle.given[i] ? d : 0));

/** The runs through a cell: { across, down } (indexes into puzzle.runs, -1 if none). */
export function runsOf(puzzle, cell) {
  const result = { across: -1, down: -1 };
  puzzle.runs.forEach((run, r) => {
    if (run.cells.includes(cell)) result[run.dir] = r;
  });
  return result;
}
