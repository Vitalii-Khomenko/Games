// __TITLE__: pure rules, no DOM. Everything here is unit-tested in tests/core.test.mjs.
import { createRng, randomInt } from '../../../shared/kit.js';

export const SIZE = 5;

/** Flips a cell and its orthogonal neighbours. Returns a new grid. */
export function press(grid, index) {
  const next = [...grid];
  const row = Math.floor(index / SIZE);
  const col = index % SIZE;
  for (const [r, c] of [[row, col], [row - 1, col], [row + 1, col], [row, col - 1], [row, col + 1]]) {
    if (r >= 0 && r < SIZE && c >= 0 && c < SIZE) next[r * SIZE + c] = !next[r * SIZE + c];
  }
  return next;
}

/** A solvable start: random presses from an all-off board. */
export function generate(seed, presses = 8) {
  const rng = createRng(seed);
  let grid = new Array(SIZE * SIZE).fill(false);
  for (let i = 0; i < presses; i += 1) grid = press(grid, randomInt(rng, SIZE * SIZE));
  return grid.some(Boolean) ? grid : press(grid, 12);
}

export const isClear = (grid) => grid.every((on) => !on);
