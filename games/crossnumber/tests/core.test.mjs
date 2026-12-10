import assert from 'node:assert/strict';
import test from 'node:test';
import { LEVELS, LEVEL_IDS, countSolutions, evaluate, generatePuzzle, initialEntries, lineSums, wrongCells } from '../src/core.js';

for (const level of LEVEL_IDS) {
  test(level + ': puzzles have one solution and the target number of open cells', () => {
    for (let seed = 1; seed <= 25; seed += 1) {
      const puzzle = generatePuzzle(level, seed * 104729);
      const { size } = puzzle;
      assert.equal(size, LEVELS[level].size);
      assert.ok(puzzle.solution.every((d) => d >= 1 && d <= 9));
      const { rows, cols } = lineSums(size, puzzle.solution);
      assert.deepEqual(puzzle.rowSums, rows);
      assert.deepEqual(puzzle.colSums, cols);
      const open = puzzle.given.filter((g) => !g).length;
      assert.ok(open >= LEVELS[level].hidden - 1 && open <= LEVELS[level].hidden, 'open cells ' + open);
      assert.equal(countSolutions(size, initialEntries(puzzle), rows, cols), 1, 'unique');
    }
  });
}

test('the same seed gives the same puzzle', () => {
  assert.deepEqual(generatePuzzle('expert', 7), generatePuzzle('expert', 7));
});

test('countSolutions sees ambiguous grids', () => {
  // Two open cells in one row and one column each: 1+2 / 2+1 style swaps are possible.
  const solution = [4, 5, 6, 7];
  const { rows, cols } = lineSums(2, solution);
  assert.equal(countSolutions(2, [0, 0, 0, 0], rows, cols), 2);
  assert.equal(countSolutions(2, [4, 0, 6, 7], rows, cols), 1);
  assert.equal(countSolutions(2, [4, 5, 6, 7], [1, 1], [1, 1]), 0);
});

test('evaluate: open, over, bad, ok and solved', () => {
  const puzzle = { size: 2, rowSums: [9, 13], colSums: [10, 12], solution: [4, 5, 6, 7], given: [true, false, true, false] };
  let state = evaluate(puzzle, [4, 0, 6, 0]);
  assert.deepEqual(state.rows.map((r) => r.state), ['open', 'open']);
  assert.equal(state.open, 2);
  state = evaluate(puzzle, [4, 9, 6, 0]);
  assert.equal(state.rows[0].state, 'over');
  state = evaluate(puzzle, [4, 1, 6, 7]);
  assert.equal(state.rows[0].state, 'bad');
  assert.deepEqual(wrongCells(puzzle, [4, 1, 6, 7]), [1]);
  state = evaluate(puzzle, [4, 5, 6, 7]);
  assert.ok(state.solved);
  assert.deepEqual(wrongCells(puzzle, [4, 5, 6, 7]), []);
});
