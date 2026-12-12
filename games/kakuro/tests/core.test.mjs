import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LEVELS, clashes, combos, countSolutions, emptyCount, findRuns, generatePuzzle, initialEntries, isSolved, runCombos, runStates, runsOf,
  wrongCells
} from '../src/core.js';

test('combinations: the classic forced sums', () => {
  assert.deepEqual(runCombos(2, 3), [[1, 2]]);
  assert.deepEqual(runCombos(2, 16), [[7, 9]]);
  assert.deepEqual(runCombos(2, 17), [[8, 9]]);
  assert.deepEqual(runCombos(3, 6), [[1, 2, 3]]);
  assert.deepEqual(runCombos(3, 24), [[7, 8, 9]]);
  assert.deepEqual(runCombos(9, 45), [[1, 2, 3, 4, 5, 6, 7, 8, 9]]);
  assert.equal(combos(2, 10).length, 4, '1+9, 2+8, 3+7, 4+6');
  assert.deepEqual(runCombos(3, 15, [9]), [[1, 5, 9], [2, 4, 9]], 'fits the digits placed');
  assert.deepEqual(runCombos(2, 19), []);
});

test('runs: rows and columns of open cells, with the block before each', () => {
  // 4×4: row and column 0 are blocks; a 3×3 open square.
  const open = [0, 0, 0, 0, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1].map(Boolean);
  const runs = findRuns(4, open);
  assert.equal(runs.length, 6);
  assert.deepEqual(runs[0], { dir: 'across', clue: 4, cells: [5, 6, 7] });
  assert.deepEqual(runs.find((r) => r.dir === 'down'), { dir: 'down', clue: 1, cells: [5, 9, 13] });
});

test('the solver counts solutions', () => {
  // 3×3 with a 2×2 open square: two runs across, two down.
  const open = [0, 0, 0, 0, 1, 1, 0, 1, 1].map(Boolean);
  const runs = findRuns(3, open);
  const sumsOf = (grid) => runs.map((run) => run.cells.reduce((s, c) => s + grid[c], 0));
  // 1 2 / 2 1 has the swap 2 1 / 1 2: same sums (3, 3, 3, 3) → two solutions.
  assert.equal(countSolutions(3, runs, sumsOf([0, 0, 0, 0, 1, 2, 0, 2, 1])).count, 2);
  // 1 3 / 2 1: across 4 and 3, down 3 and 4 — only one way.
  const unique = countSolutions(3, runs, sumsOf([0, 0, 0, 0, 1, 3, 0, 2, 1]));
  assert.equal(unique.count, 1);
  assert.deepEqual([4, 5, 7, 8].map((c) => unique.solution.get(c)), [1, 3, 2, 1]);
  assert.equal(countSolutions(3, runs, [3, 3, 3, 3], { 4: 2 }).count, 1, 'a given digit settles it');
});

test('generated puzzles: seeded, valid runs, exactly one solution', () => {
  for (const level of Object.keys(LEVELS)) {
    for (let seed = 1; seed <= (level === 'hard' ? 3 : 8); seed += 1) {
      const puzzle = generatePuzzle(level, seed * 101);
      const { size, open, runs, sums, solution, given } = puzzle;
      assert.equal(open.length, size * size);
      for (let i = 0; i < size; i += 1) assert.ok(!open[i] && !open[i * size], 'row and column 0 are blocks');
      for (const [r, run] of runs.entries()) {
        assert.ok(run.cells.length >= 2 && run.cells.length <= 9, 'runs are 2–9 long');
        const digits = run.cells.map((c) => solution[c]);
        assert.equal(new Set(digits).size, digits.length, 'no digit twice in a run');
        assert.equal(digits.reduce((a, b) => a + b, 0), sums[r]);
        assert.equal(open[run.clue], false, 'the clue sits on a block');
      }
      for (let i = 0; i < size * size; i += 1) {
        if (open[i]) assert.ok(runsOf(puzzle, i).across >= 0 && runsOf(puzzle, i).down >= 0, 'every cell is in two runs');
      }
      const fixed = Object.fromEntries(solution.map((d, i) => [i, given[i] ? d : 0]).filter(([, d]) => d));
      assert.equal(countSolutions(size, runs, sums, fixed, 2).count, 1, level + ' #' + seed);
      assert.ok(given.filter(Boolean).length < open.filter(Boolean).length / 3, 'most cells are to be found');
    }
    assert.deepEqual(generatePuzzle(level, 7), generatePuzzle(level, 7));
  }
});

test('playing: run states, clashes, mistakes, solved', () => {
  const puzzle = generatePuzzle('easy', 42);
  const entries = initialEntries(puzzle);
  assert.equal(emptyCount(puzzle, entries), puzzle.open.filter(Boolean).length - puzzle.given.filter(Boolean).length);
  assert.equal(isSolved(puzzle, entries), false);
  const run = puzzle.runs.find((r) => r.cells.every((c) => !puzzle.given[c]));
  const [a, b] = run.cells;
  entries[a] = 5;
  entries[b] = 5;
  assert.deepEqual([...clashes(puzzle, entries)].sort(), [a, b].sort());
  assert.equal(runStates(puzzle, entries)[puzzle.runs.indexOf(run)], 'bad');
  entries[a] = puzzle.solution[a];
  entries[b] = puzzle.solution[b] === 9 ? 8 : 9;
  assert.ok(wrongCells(puzzle, entries).includes(b));
  const done = puzzle.solution.slice();
  assert.ok(isSolved(puzzle, done));
  assert.ok(runStates(puzzle, done).every((s) => s === 'ok'));
});
