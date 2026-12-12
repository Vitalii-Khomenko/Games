// Fifteen: pure rules of the sliding puzzle. No DOM; unit-tested in tests/core.test.mjs.
//
// The board is a list of tile numbers by cell, row by row; 0 is the gap. Solved: 1, 2, … n²−1, then the gap.
import { createRng } from '../../../shared/kit.js';

export const SIZES = {
  small: { label: '3×3', size: 3 },
  classic: { label: '4×4', size: 4 },
  large: { label: '5×5', size: 5 }
};

export const solvedBoard = (size) => Array.from({ length: size * size }, (_, i) => (i === size * size - 1 ? 0 : i + 1));
export const isSolved = (tiles) => tiles.every((tile, i) => tile === (i === tiles.length - 1 ? 0 : i + 1));

/** Inversions among the tiles (the gap left out). */
function inversions(tiles) {
  const list = tiles.filter(Boolean);
  let count = 0;
  for (let i = 0; i < list.length; i += 1) for (let j = i + 1; j < list.length; j += 1) if (list[i] > list[j]) count += 1;
  return count;
}

/**
 * Whether a board can be slid back to solved. Odd width: the inversions are even. Even width: inversions plus
 * the gap's row counted from the bottom (1-based) is odd.
 */
export function isSolvable(tiles) {
  const size = Math.round(Math.sqrt(tiles.length));
  const inv = inversions(tiles);
  if (size % 2) return inv % 2 === 0;
  const gapRowFromBottom = size - Math.floor(tiles.indexOf(0) / size);
  return (inv + gapRowFromBottom) % 2 === 1;
}

/** A random solvable board that is not already solved, from a seed. */
export function shuffleBoard(size, seed) {
  const rng = createRng(seed);
  for (;;) {
    const tiles = solvedBoard(size);
    for (let i = tiles.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
    }
    if (!isSolvable(tiles)) {
      // Swapping two tiles (not the gap) flips the parity.
      const [a, b] = tiles.map((tile, i) => (tile ? i : -1)).filter((i) => i >= 0);
      [tiles[a], tiles[b]] = [tiles[b], tiles[a]];
    }
    if (!isSolved(tiles) && manhattan(tiles) >= size * 2) return tiles;
  }
}

/** The sum of every tile's distance from its home: a lower bound for the moves still needed. */
export function manhattan(tiles) {
  const size = Math.round(Math.sqrt(tiles.length));
  return tiles.reduce((sum, tile, i) => {
    if (!tile) return sum;
    const home = tile - 1;
    return sum + Math.abs(Math.floor(home / size) - Math.floor(i / size)) + Math.abs((home % size) - (i % size));
  }, 0);
}

/** How many tiles sit at home. */
export const inPlace = (tiles) => tiles.reduce((sum, tile, i) => sum + (tile && tile === i + 1 ? 1 : 0), 0);

/**
 * Slides toward the gap every tile between `index` and the gap, if they share a row or column. Returns
 * { tiles, moved: [tile numbers that moved] }, or null if `index` is not in line with the gap.
 */
export function slide(tiles, index) {
  const size = Math.round(Math.sqrt(tiles.length));
  const gap = tiles.indexOf(0);
  if (index === gap || index < 0 || index >= tiles.length) return null;
  const sameRow = Math.floor(index / size) === Math.floor(gap / size);
  const sameCol = index % size === gap % size;
  if (!sameRow && !sameCol) return null;
  const step = sameRow ? Math.sign(index - gap) : Math.sign(index - gap) * size;
  const next = tiles.slice();
  const moved = [];
  for (let cell = gap; cell !== index; cell += step) {
    next[cell] = next[cell + step];
    moved.push(next[cell]);
  }
  next[index] = 0;
  return { tiles: next, moved };
}

/**
 * The cell whose tile an arrow key moves: the arrow is the direction the tile travels, so ← takes the tile to
 * the right of the gap. Returns -1 at the edge.
 */
export function arrowTarget(tiles, dir) {
  const size = Math.round(Math.sqrt(tiles.length));
  const gap = tiles.indexOf(0);
  const r = Math.floor(gap / size);
  const c = gap % size;
  const [tr, tc] = { left: [r, c + 1], right: [r, c - 1], up: [r + 1, c], down: [r - 1, c] }[dir];
  return tr >= 0 && tr < size && tc >= 0 && tc < size ? tr * size + tc : -1;
}

/** Validates a saved board: a permutation of 0 … n²−1 that can be solved. */
export function validBoard(tiles, size) {
  if (!Array.isArray(tiles) || tiles.length !== size * size) return false;
  const seen = new Set(tiles);
  return seen.size === tiles.length && tiles.every((tile) => Number.isInteger(tile) && tile >= 0 && tile < tiles.length) && isSolvable(tiles);
}
