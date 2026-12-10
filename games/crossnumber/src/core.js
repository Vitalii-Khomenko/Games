// Crossnumber rules and generator (no DOM). A puzzle is a size × size grid of digits 1–9. Some cells are
// given; the player fills the others so that every row and column adds up to its target sum. Every
// generated puzzle has exactly one solution, so it can be solved by logic alone.
import { createRng, randomInt, shuffle } from '../../../shared/kit.js';

export const LEVELS = {
  easy: { label: 'Easy', size: 3, hidden: 5 },
  medium: { label: 'Medium', size: 4, hidden: 8 },
  hard: { label: 'Hard', size: 5, hidden: 12 },
  expert: { label: 'Expert', size: 6, hidden: 16 }
};
export const LEVEL_IDS = Object.keys(LEVELS);

const SEARCH_LIMIT = 200000;

/**
 * Counts solutions up to `limit`. cells: digits for given cells, 0 for open cells.
 * Returns the count, or `limit` when the search gives up (treated as "not unique").
 */
export function countSolutions(size, cells, rowSums, colSums, limit = 2) {
  const open = [];
  const rowLeft = [...rowSums];
  const colLeft = [...colSums];
  const rowOpen = new Array(size).fill(0);
  const colOpen = new Array(size).fill(0);
  for (let index = 0; index < size * size; index += 1) {
    const row = Math.floor(index / size);
    const col = index % size;
    if (cells[index]) {
      rowLeft[row] -= cells[index];
      colLeft[col] -= cells[index];
    } else {
      open.push(index);
      rowOpen[row] += 1;
      colOpen[col] += 1;
    }
  }
  const range = (left, count) => (count === 1 ? [left, left] : [left - 9 * (count - 1), left - (count - 1)]);
  for (let line = 0; line < size; line += 1) {
    if (rowOpen[line] === 0 && rowLeft[line] !== 0) return 0;
    if (colOpen[line] === 0 && colLeft[line] !== 0) return 0;
  }
  const filled = new Uint8Array(size * size);
  let found = 0;
  let nodes = 0;

  const solve = (remaining) => {
    if (found >= limit) return;
    if (++nodes > SEARCH_LIMIT) {
      found = limit;
      return;
    }
    if (remaining === 0) {
      found += 1;
      return;
    }
    // The open cell with the fewest candidates first.
    let best = -1;
    let bestLow = 0;
    let bestHigh = 0;
    for (const index of open) {
      if (filled[index]) continue;
      const row = Math.floor(index / size);
      const col = index % size;
      const [rowLow, rowHigh] = range(rowLeft[row], rowOpen[row]);
      const [colLow, colHigh] = range(colLeft[col], colOpen[col]);
      const low = Math.max(1, rowLow, colLow);
      const high = Math.min(9, rowHigh, colHigh);
      if (low > high) return;
      if (best < 0 || high - low < bestHigh - bestLow) {
        best = index;
        bestLow = low;
        bestHigh = high;
        if (low === high) break;
      }
    }
    const row = Math.floor(best / size);
    const col = best % size;
    filled[best] = 1;
    rowOpen[row] -= 1;
    colOpen[col] -= 1;
    for (let value = bestLow; value <= bestHigh && found < limit; value += 1) {
      rowLeft[row] -= value;
      colLeft[col] -= value;
      solve(remaining - 1);
      rowLeft[row] += value;
      colLeft[col] += value;
    }
    filled[best] = 0;
    rowOpen[row] += 1;
    colOpen[col] += 1;
  };
  solve(open.length);
  return found;
}

export function lineSums(size, values) {
  const rows = new Array(size).fill(0);
  const cols = new Array(size).fill(0);
  values.forEach((value, index) => {
    rows[Math.floor(index / size)] += value;
    cols[index % size] += value;
  });
  return { rows, cols };
}

/**
 * A puzzle for a level and a seed (same seed, same puzzle):
 * { level, seed, size, solution, given (booleans), rowSums, colSums }.
 */
export function generatePuzzle(levelId, seed) {
  const level = LEVELS[levelId];
  if (!level) throw new Error('Unknown level: ' + levelId);
  const rng = createRng(seed);
  const { size } = level;
  let best = null;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const solution = Array.from({ length: size * size }, () => 1 + randomInt(rng, 9));
    const { rows, cols } = lineSums(size, solution);
    const cells = [...solution];
    let hidden = 0;
    for (const index of shuffle([...cells.keys()], rng)) {
      if (hidden === level.hidden) break;
      const value = cells[index];
      cells[index] = 0;
      if (countSolutions(size, cells, rows, cols) === 1) hidden += 1;
      else cells[index] = value;
    }
    if (!best || hidden > best.hidden) best = { solution, cells, rows, cols, hidden };
    if (hidden === level.hidden) break;
  }
  return {
    level: levelId,
    seed,
    size,
    solution: best.solution,
    given: best.cells.map((value) => value !== 0),
    rowSums: best.rows,
    colSums: best.cols
  };
}

/**
 * Live state of every row and column for the player's entries (0 = empty; givens included).
 * state: 'open' (not full, not over), 'ok' (full and right), 'over' (above target), 'bad' (full and wrong).
 */
export function evaluate(puzzle, entries) {
  const { size } = puzzle;
  const line = (target, values) => {
    const sum = values.reduce((total, value) => total + value, 0);
    const complete = values.every((value) => value > 0);
    const state = sum > target ? 'over' : complete ? (sum === target ? 'ok' : 'bad') : 'open';
    return { sum, target, complete, state };
  };
  const rows = [];
  const cols = [];
  for (let i = 0; i < size; i += 1) {
    rows.push(line(puzzle.rowSums[i], entries.slice(i * size, i * size + size)));
    cols.push(line(puzzle.colSums[i], entries.filter((_, index) => index % size === i)));
  }
  const solved = rows.every((row) => row.state === 'ok') && cols.every((col) => col.state === 'ok');
  const open = entries.filter((value) => value === 0).length;
  return { rows, cols, solved, open };
}

/** Indices of filled, editable cells whose digit differs from the solution. */
export const wrongCells = (puzzle, entries) =>
  entries.flatMap((value, index) => (!puzzle.given[index] && value && value !== puzzle.solution[index] ? [index] : []));

/** Starting entries: givens filled, open cells 0. */
export const initialEntries = (puzzle) => puzzle.solution.map((value, index) => (puzzle.given[index] ? value : 0));
