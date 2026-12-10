import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LEVELS, LEVEL_IDS, PEERS, UNITS, conflicts, countSolutions, digitCounts, generatePuzzle, hasNote, isSolved, solvableBySingles, solve, toggleNote
} from '../src/core.js';

const valid = (grid) => UNITS.every((unit) => new Set(unit.map((i) => grid[i])).size === 9 && unit.every((i) => grid[i] >= 1 && grid[i] <= 9));

test('units and peers', () => {
  assert.equal(UNITS.length, 27);
  assert.ok(PEERS.every((peers) => peers.length === 20));
  assert.ok(PEERS[0].includes(80) === false && PEERS[0].includes(20));
});

for (const level of LEVEL_IDS) {
  test(level + ': puzzles are valid, unique and near the clue target', () => {
    for (let seed = 1; seed <= 6; seed += 1) {
      const puzzle = generatePuzzle(level, seed * 7919);
      assert.ok(valid(puzzle.solution), 'solution is a valid sudoku');
      assert.ok(puzzle.givens.every((value, i) => value === 0 || value === puzzle.solution[i]), 'givens agree with the solution');
      assert.equal(puzzle.givens.filter(Boolean).length, puzzle.clues);
      assert.ok(puzzle.clues <= LEVELS[level].clues + 3, 'clues ' + puzzle.clues + ' near target ' + LEVELS[level].clues);
      assert.equal(countSolutions(puzzle.givens, 2), 1, 'exactly one solution');
      assert.deepEqual(solve(puzzle.givens), puzzle.solution);
      for (let i = 0; i < 81; i += 1) assert.equal(puzzle.givens[i] !== 0, puzzle.givens[80 - i] !== 0, 'symmetric');
      if (LEVELS[level].singles) assert.ok(solvableBySingles(puzzle.givens), 'solvable with singles');
    }
  });
}

test('the same seed gives the same puzzle', () => {
  assert.deepEqual(generatePuzzle('hard', 42), generatePuzzle('hard', 42));
  assert.notDeepEqual(generatePuzzle('hard', 42).givens, generatePuzzle('hard', 43).givens);
});

test('a grid with a clash has no solution; an empty grid has many', () => {
  const grid = new Array(81).fill(0);
  grid[0] = 5;
  grid[1] = 5;
  assert.equal(countSolutions(grid, 2), 0);
  assert.equal(countSolutions(new Array(81).fill(0), 2), 2);
});

test('conflicts, counts and notes', () => {
  const values = new Array(81).fill(0);
  values[0] = 3;
  values[8] = 3; // same row
  values[40] = 3; // no clash with 0 or 8
  assert.deepEqual([...conflicts(values)].sort((a, b) => a - b), [0, 8]);
  assert.equal(digitCounts(values)[3], 3);
  let mask = 0;
  mask = toggleNote(mask, 4);
  mask = toggleNote(mask, 9);
  assert.ok(hasNote(mask, 4) && hasNote(mask, 9) && !hasNote(mask, 1));
  assert.equal(hasNote(toggleNote(mask, 4), 4), false);
  const puzzle = generatePuzzle('easy', 1);
  assert.ok(isSolved(puzzle.solution, puzzle.solution));
  assert.equal(isSolved(puzzle.givens, puzzle.solution), false);
});
