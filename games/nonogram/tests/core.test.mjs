import assert from 'node:assert/strict';
import test from 'node:test';
import { createRng } from '../../../shared/kit.js';
import {
  CROSS, EMPTY, FILL, SIZES, clue, cluesOf, decodeMarks, encodeMarks, generatePuzzle, hint, isSolved, lineStates, solveLine, solveLogic,
  wrongMarks
} from '../src/core.js';

const UNKNOWN = -1;

test('clues: runs of filled cells, in order', () => {
  assert.deepEqual(clue([1, 1, 0, 1, 0, 0, 1, 1, 1]), [2, 1, 3]);
  assert.deepEqual(clue([0, 0, 0]), []);
  assert.deepEqual(clue([1, 1, 1]), [3]);
});

test('line logic agrees with trying every line', () => {
  const rng = createRng(3);
  for (let round = 0; round < 400; round += 1) {
    const length = 3 + Math.floor(rng() * 7);
    const truth = Array.from({ length }, () => (rng() < 0.5 ? FILL : 0));
    const runs = clue(truth);
    const known = truth.map((cell) => (rng() < 0.3 ? cell : UNKNOWN));
    // Every line of this length with these runs and these known cells.
    let agreed = null;
    for (let bits = 0; bits < 1 << length; bits += 1) {
      const line = Array.from({ length }, (_, i) => ((bits >> i) & 1 ? FILL : 0));
      if (clue(line).join() !== runs.join() || line.some((cell, i) => known[i] !== UNKNOWN && known[i] !== cell)) continue;
      agreed = agreed ? agreed.map((cell, i) => (cell === line[i] ? cell : UNKNOWN)) : line;
    }
    const solved = solveLine(runs, known);
    // solveLine may stop early once it learns nothing new; it must never claim more than the truth allows.
    for (let i = 0; i < length; i += 1) {
      if (known[i] === UNKNOWN && agreed[i] !== UNKNOWN) assert.equal(solved[i], agreed[i], 'forced cell ' + i + ' of ' + runs);
      if (solved[i] !== UNKNOWN) assert.equal(solved[i], truth[i]);
    }
  }
  assert.equal(solveLine([3], [FILL, 0, FILL, UNKNOWN]), null, 'a contradiction');
});

test('every puzzle is solved by line logic alone (so its picture is unique)', () => {
  for (const level of Object.keys(SIZES)) {
    for (let seed = 1; seed <= 25; seed += 1) {
      const puzzle = generatePuzzle(level, seed * 7);
      assert.equal(puzzle.size, SIZES[level].size);
      assert.deepEqual(cluesOf(puzzle.solution, puzzle.size), { rows: puzzle.rows, cols: puzzle.cols });
      const { grid, solved } = solveLogic(puzzle.size, puzzle.rows, puzzle.cols);
      assert.ok(solved, level + ' seed ' + seed);
      assert.deepEqual(grid, puzzle.solution);
      const filled = puzzle.solution.filter((cell) => cell === FILL).length;
      assert.ok(filled > 0 && filled < puzzle.solution.length, 'a picture, not a blank or full grid');
    }
  }
  assert.deepEqual(generatePuzzle('hard', 42), generatePuzzle('hard', 42), 'seeded');
  assert.notDeepEqual(generatePuzzle('hard', 1).solution, generatePuzzle('hard', 2).solution);
});

test('solved means the right cells are filled; crosses do not matter', () => {
  const puzzle = generatePuzzle('easy', 9);
  const marks = puzzle.solution.map((cell) => (cell === FILL ? FILL : EMPTY));
  assert.ok(isSolved(puzzle, marks));
  assert.ok(isSolved(puzzle, marks.map((mark) => (mark === EMPTY ? CROSS : mark))));
  const missing = marks.slice();
  missing[puzzle.solution.indexOf(FILL)] = EMPTY;
  assert.equal(isSolved(puzzle, missing), false);
  const states = lineStates(puzzle, marks);
  assert.ok(states.rows.every(Boolean) && states.cols.every(Boolean));
});

test('wrong marks: a fill outside the picture, a cross on it', () => {
  const puzzle = generatePuzzle('easy', 4);
  const marks = new Array(25).fill(EMPTY);
  const out = puzzle.solution.indexOf(0);
  const inside = puzzle.solution.indexOf(FILL);
  marks[out] = FILL;
  marks[inside] = CROSS;
  assert.deepEqual(wrongMarks(puzzle, marks).sort((a, b) => a - b), [out, inside].sort((a, b) => a - b));
});

test('hints alone finish every puzzle, wrong marks first', () => {
  for (const level of Object.keys(SIZES)) {
    for (let seed = 1; seed <= 5; seed += 1) {
      const puzzle = generatePuzzle(level, seed * 13);
      const marks = new Array(puzzle.size ** 2).fill(EMPTY);
      const out = puzzle.solution.indexOf(0);
      if (out >= 0) marks[out] = FILL;
      assert.deepEqual(hint(puzzle, marks), { type: 'wrong', index: out });
      if (out >= 0) marks[out] = EMPTY;
      for (let steps = 0; steps < 400 && !isSolved(puzzle, marks); steps += 1) {
        const found = hint(puzzle, marks);
        assert.notEqual(found.type, 'wrong');
        marks[found.index] = found.type === 'fill' ? FILL : CROSS;
      }
      assert.ok(isSolved(puzzle, marks), level + ' seed ' + seed);
      assert.equal(hint(puzzle, marks), null);
    }
  }
});

test('marks round-trip as text; bad text is refused', () => {
  const marks = [0, 1, 2, 1, 0, 0, 2, 2, 1];
  assert.deepEqual(decodeMarks(encodeMarks(marks), 3), marks);
  assert.equal(decodeMarks('0123', 2), null);
  assert.equal(decodeMarks('010', 2), null);
  assert.equal(decodeMarks(null, 2), null);
});
