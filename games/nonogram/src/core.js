// Nonogram: pure rules, the picture generator and a line solver. No DOM; unit-tested in tests/core.test.mjs.
//
// Every puzzle is generated so that line logic alone solves it: the solution is unique and the player never
// has to guess.
import { createRng, randomInt } from '../../../shared/kit.js';

export const SIZES = {
  easy: { label: 'Easy', size: 5 },
  medium: { label: 'Medium', size: 8 },
  hard: { label: 'Hard', size: 10 },
  expert: { label: 'Expert', size: 12 }
};
export const EMPTY = 0;
export const FILL = 1;
export const CROSS = 2;
const UNKNOWN = -1;

/** The clue of a line: the lengths of its runs of filled cells ([] for an empty line). */
export function clue(line) {
  const runs = [];
  let run = 0;
  for (const cell of line) {
    if (cell === FILL) run += 1;
    else if (run) {
      runs.push(run);
      run = 0;
    }
  }
  if (run) runs.push(run);
  return runs;
}

export const rowOf = (grid, size, r) => grid.slice(r * size, r * size + size);
export const colOf = (grid, size, c) => Array.from({ length: size }, (_, r) => grid[r * size + c]);

/**
 * Line logic: every way to place the runs of `runs` on a line of `known` cells (FILL, 0 for empty, UNKNOWN),
 * folded into what all of them agree on. Returns the line with every forced cell set, or null if no
 * placement fits (a contradiction).
 */
export function solveLine(runs, known) {
  const length = known.length;
  let agreed = null;
  const line = new Array(length).fill(0);
  // Cells from i on can hold runs k… only if nothing before i is a forced FILL left uncovered.
  const place = (k, start) => {
    if (k === runs.length) {
      for (let i = start; i < length; i += 1) if (known[i] === FILL) return;
      if (!agreed) agreed = line.slice();
      else for (let i = 0; i < length; i += 1) if (agreed[i] !== line[i]) agreed[i] = UNKNOWN;
      return;
    }
    const rest = runs.slice(k + 1).reduce((sum, run) => sum + run + 1, 0);
    for (let at = start; at + runs[k] + rest <= length; at += 1) {
      if (at > start && known[at - 1] === FILL) break; // a forced FILL would be skipped
      let fits = true;
      for (let i = at; i < at + runs[k]; i += 1) if (known[i] === 0) fits = false;
      if (at + runs[k] < length && known[at + runs[k]] === FILL) fits = false;
      if (!fits) continue;
      for (let i = at; i < at + runs[k]; i += 1) line[i] = FILL;
      place(k + 1, at + runs[k] + 1);
      for (let i = at; i < at + runs[k]; i += 1) line[i] = 0;
      if (agreed && agreed.every((cell, i) => cell === UNKNOWN || known[i] !== UNKNOWN)) return; // nothing more to learn
    }
  };
  place(0, 0);
  return agreed;
}

/**
 * Solves a puzzle by line logic alone, from `start` (cells FILL / 0 / UNKNOWN; all UNKNOWN if omitted).
 * Returns { grid, solved, contradiction }.
 */
export function solveLogic(size, rows, cols, start = null) {
  const grid = start ? start.slice() : new Array(size * size).fill(UNKNOWN);
  const dirty = { rows: new Set(rows.keys()), cols: new Set(cols.keys()) };
  while (dirty.rows.size || dirty.cols.size) {
    for (const r of [...dirty.rows]) {
      dirty.rows.delete(r);
      const next = solveLine(rows[r], rowOf(grid, size, r));
      if (!next) return { grid, solved: false, contradiction: true };
      next.forEach((cell, c) => {
        if (cell !== UNKNOWN && grid[r * size + c] === UNKNOWN) {
          grid[r * size + c] = cell;
          dirty.cols.add(c);
        }
      });
    }
    for (const c of [...dirty.cols]) {
      dirty.cols.delete(c);
      const next = solveLine(cols[c], colOf(grid, size, c));
      if (!next) return { grid, solved: false, contradiction: true };
      next.forEach((cell, r) => {
        if (cell !== UNKNOWN && grid[r * size + c] === UNKNOWN) {
          grid[r * size + c] = cell;
          dirty.rows.add(r);
        }
      });
    }
  }
  return { grid, solved: !grid.includes(UNKNOWN), contradiction: false };
}

export const cluesOf = (solution, size) => ({
  rows: Array.from({ length: size }, (_, r) => clue(rowOf(solution, size, r))),
  cols: Array.from({ length: size }, (_, c) => clue(colOf(solution, size, c)))
});

/** A random picture with some shape: noise, smoothed once, sometimes mirrored. */
function picture(size, rng) {
  let grid = Array.from({ length: size * size }, () => (rng() < 0.52 ? FILL : 0));
  for (let pass = 0; pass < 1; pass += 1) {
    grid = grid.map((cell, index) => {
      const r = Math.floor(index / size);
      const c = index % size;
      let around = 0;
      for (let dr = -1; dr <= 1; dr += 1) {
        for (let dc = -1; dc <= 1; dc += 1) {
          const rr = r + dr;
          const cc = c + dc;
          if (rr >= 0 && rr < size && cc >= 0 && cc < size && grid[rr * size + cc] === FILL) around += 1;
        }
      }
      return around >= 5 ? FILL : around <= 3 ? 0 : cell;
    });
  }
  if (rng() < 0.4) {
    for (let r = 0; r < size; r += 1) for (let c = 0; c < size / 2; c += 1) grid[r * size + size - 1 - c] = grid[r * size + c];
  }
  return grid;
}

/**
 * A puzzle for a level from a seed: { level, seed, size, solution, rows, cols }. The picture is changed cell
 * by cell where logic gets stuck, until line logic solves it alone.
 */
export function generatePuzzle(level, seed) {
  const { size } = SIZES[level];
  const rng = createRng(seed);
  for (let attempt = 0; ; attempt += 1) {
    const solution = picture(size, rng);
    const filled = solution.filter((cell) => cell === FILL).length / solution.length;
    if (attempt < 50 && (filled < 0.38 || filled > 0.72)) continue;
    for (let fix = 0; fix < size * 3; fix += 1) {
      const { rows, cols } = cluesOf(solution, size);
      const result = solveLogic(size, rows, cols);
      if (result.solved) return { level, seed, size, solution, rows, cols };
      // Settle one cell logic could not: fill an unknown empty cell, or clear an unknown filled one.
      const unknown = result.grid.map((cell, index) => (cell === UNKNOWN ? index : -1)).filter((index) => index >= 0);
      const index = unknown[randomInt(rng, unknown.length)];
      solution[index] = solution[index] === FILL ? 0 : FILL;
    }
  }
}

/* ---------- playing ---------- */

/** Whether the marks show the picture: filled exactly where the solution is (crosses do not matter). */
export const isSolved = (puzzle, marks) => puzzle.solution.every((cell, index) => (cell === FILL) === (marks[index] === FILL));

/** For each row and column: whether its filled marks already match its clue. */
export function lineStates(puzzle, marks) {
  const { size, rows, cols } = puzzle;
  const filled = marks.map((mark) => (mark === FILL ? FILL : 0));
  const same = (a, b) => a.length === b.length && a.every((value, i) => value === b[i]);
  return {
    rows: rows.map((runs, r) => same(clue(rowOf(filled, size, r)), runs)),
    cols: cols.map((runs, c) => same(clue(colOf(filled, size, c)), runs))
  };
}

/** Marks that disagree with the solution: a fill on an empty cell, or a cross on a filled one. */
export const wrongMarks = (puzzle, marks) =>
  marks.map((mark, index) => ((mark === FILL && puzzle.solution[index] !== FILL) || (mark === CROSS && puzzle.solution[index] === FILL) ? index : -1))
    .filter((index) => index >= 0);

/**
 * The next step a careful player can take: a wrong mark first; else a cell line logic proves from the correct
 * marks; else any cell still missing. Returns { type: 'wrong' | 'fill' | 'cross', index } or null when solved.
 */
export function hint(puzzle, marks) {
  const wrong = wrongMarks(puzzle, marks);
  if (wrong.length) return { type: 'wrong', index: wrong[0] };
  if (isSolved(puzzle, marks)) return null;
  const { size, rows, cols } = puzzle;
  const start = marks.map((mark) => (mark === FILL ? FILL : mark === CROSS ? 0 : UNKNOWN));
  const deduced = solveLogic(size, rows, cols, start).grid;
  const open = (index) => marks[index] === EMPTY;
  let index = deduced.findIndex((cell, i) => open(i) && cell === FILL);
  if (index < 0) index = deduced.findIndex((cell, i) => open(i) && cell === 0 && puzzle.solution[i] !== FILL);
  if (index < 0) index = puzzle.solution.findIndex((cell, i) => open(i) && cell === FILL);
  if (index < 0) return null;
  return { type: puzzle.solution[index] === FILL ? 'fill' : 'cross', index };
}

/** Marks as a string, one digit (0 / 1 / 2) per cell. */
export const encodeMarks = (marks) => marks.join('');
export function decodeMarks(text, size) {
  if (typeof text !== 'string' || text.length !== size * size || !/^[012]*$/.test(text)) return null;
  return Array.from(text, Number);
}
