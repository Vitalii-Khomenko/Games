import assert from 'node:assert/strict';
import test from 'node:test';
import { SIZES, arrowTarget, inPlace, isSolvable, isSolved, manhattan, shuffleBoard, slide, solvedBoard, validBoard } from '../src/core.js';

test('the solved board: 1 … n²−1, then the gap', () => {
  assert.deepEqual(solvedBoard(3), [1, 2, 3, 4, 5, 6, 7, 8, 0]);
  assert.ok(isSolved(solvedBoard(4)));
  assert.equal(inPlace(solvedBoard(4)), 15);
  assert.equal(manhattan(solvedBoard(5)), 0);
});

test('solvability: two swapped tiles cannot be solved; a slid board can', () => {
  for (const size of [3, 4, 5]) {
    const board = solvedBoard(size);
    assert.ok(isSolvable(board));
    const swapped = board.slice();
    [swapped[0], swapped[1]] = [swapped[1], swapped[0]];
    assert.equal(isSolvable(swapped), false, size + ': the famous 14-15 swap');
    let walk = board.slice();
    for (let step = 0; step < 200; step += 1) {
      const gap = walk.indexOf(0);
      const options = [gap - 1, gap + 1, gap - size, gap + size].filter((i) => i >= 0 && i < walk.length && (Math.floor(i / size) === Math.floor(gap / size) || i % size === gap % size));
      walk = slide(walk, options[step % options.length]).tiles;
    }
    assert.ok(isSolvable(walk), size + ': any slid board');
  }
});

test('shuffles are seeded, solvable and not solved', () => {
  for (const { size } of Object.values(SIZES)) {
    for (let seed = 1; seed <= 50; seed += 1) {
      const tiles = shuffleBoard(size, seed);
      assert.ok(validBoard(tiles, size));
      assert.equal(isSolved(tiles), false);
      assert.ok(manhattan(tiles) >= size * 2, 'well mixed');
    }
    assert.deepEqual(shuffleBoard(size, 7), shuffleBoard(size, 7));
  }
});

test('a tap slides every tile between it and the gap', () => {
  const board = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 0];
  const row = slide(board, 12);
  assert.deepEqual(row.tiles.slice(12), [0, 13, 14, 15]);
  assert.deepEqual(row.moved, [15, 14, 13]);
  const col = slide(board, 3);
  assert.deepEqual([3, 7, 11, 15].map((i) => col.tiles[i]), [0, 4, 8, 12]);
  assert.equal(slide(board, 0), null, 'not in line with the gap');
  assert.equal(slide(board, 15), null, 'the gap itself');
});

test('arrows move the tile next to the gap the way they point', () => {
  const board = [1, 2, 3, 4, 0, 5, 6, 7, 8];
  assert.equal(arrowTarget(board, 'left'), 5, 'the tile right of the gap moves left');
  assert.equal(arrowTarget(board, 'right'), 3);
  assert.equal(arrowTarget(board, 'up'), 7);
  assert.equal(arrowTarget(board, 'down'), 1);
  assert.equal(arrowTarget(solvedBoard(3), 'left'), -1, 'nothing right of a corner gap');
});

test('saved boards are checked', () => {
  assert.ok(validBoard(shuffleBoard(4, 3), 4));
  assert.equal(validBoard([1, 2, 3, 4, 5, 6, 8, 7, 0], 3), false, 'unsolvable');
  assert.equal(validBoard([1, 1, 3, 4, 5, 6, 7, 8, 0], 3), false, 'a tile twice');
  assert.equal(validBoard([1, 2, 3], 3), false);
  assert.equal(validBoard(null, 3), false);
});
