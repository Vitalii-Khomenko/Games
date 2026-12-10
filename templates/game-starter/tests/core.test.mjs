import assert from 'node:assert/strict';
import test from 'node:test';
import { SIZE, generate, isClear, press } from '../src/core.js';

test('press flips the cell and its neighbours', () => {
  const grid = press(new Array(SIZE * SIZE).fill(false), 0);
  assert.deepEqual([0, 1, SIZE].map((i) => grid[i]), [true, true, true]);
  assert.equal(grid.filter(Boolean).length, 3);
  assert.ok(isClear(press(grid, 0)), 'pressing twice undoes it');
});

test('generate is seeded and never starts solved', () => {
  assert.deepEqual(generate(7), generate(7));
  for (let seed = 1; seed < 50; seed += 1) assert.equal(isClear(generate(seed)), false);
});
