// Merge: pure rules for sliding tiles that merge. No DOM; unit-tested in tests/core.test.mjs.
//
// Every move slides all tiles to one side; two equal tiles that meet become one with their sum. After a move a
// new tile appears. Where and what it is comes from the seed and the move number, so a game replays the same
// after a reload, and an undo cannot change what comes next.
import { createRng } from '../../../shared/kit.js';

export const BOARDS = {
  small: { label: '3×3', size: 3, goal: 128 },
  classic: { label: '4×4', size: 4, goal: 2048 },
  large: { label: '5×5', size: 5, goal: 4096 }
};
export const UNDOS = 2; // per game
export const DIRS = {
  left: { dr: 0, dc: -1 },
  right: { dr: 0, dc: 1 },
  up: { dr: -1, dc: 0 },
  down: { dr: 1, dc: 0 }
};

const mix = (seed, n) => {
  let h = (seed ^ Math.imul(n + 1, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  return (h ^ (h >>> 13)) >>> 0;
};

/** A tile on an empty cell: 2 (nine times in ten) or 4, chosen by the seed and a counter. */
export function spawn(state) {
  const { size } = BOARDS[state.board];
  const taken = new Set(state.tiles.map((tile) => tile.r * size + tile.c));
  const empty = [];
  for (let i = 0; i < size * size; i += 1) if (!taken.has(i)) empty.push(i);
  if (!empty.length) return null;
  const rng = createRng(mix(state.seed, state.spawns));
  const cell = empty[Math.floor(rng() * empty.length)];
  const tile = { id: state.nextId, value: rng() < 0.9 ? 2 : 4, r: Math.floor(cell / size), c: cell % size };
  state.nextId += 1;
  state.spawns += 1;
  state.tiles.push(tile);
  return tile;
}

export function createGame({ board = 'classic', seed = 1 } = {}) {
  const state = { board, seed: seed >>> 0, tiles: [], score: 0, moves: 0, spawns: 0, nextId: 1, undos: UNDOS, reached: false, over: false };
  spawn(state);
  spawn(state);
  return state;
}

export const clone = (state) => ({ ...state, tiles: state.tiles.map((tile) => ({ ...tile })) });

export const maxTile = (state) => state.tiles.reduce((max, tile) => Math.max(max, tile.value), 0);

/**
 * Slides every tile towards `dir`. Returns { state, moved, gained, merges: [{ id, into, value }], spawned }
 * with a new state (the old one is untouched). A move that changes nothing returns moved: false.
 */
export function move(state, dir) {
  const { size } = BOARDS[state.board];
  const { dr, dc } = DIRS[dir];
  const next = clone(state);
  const at = new Map(next.tiles.map((tile) => [tile.r * size + tile.c, tile]));
  const merges = [];
  let gained = 0;
  let moved = false;
  // Lines across the direction of travel; cells along each, from the far edge backwards.
  for (let line = 0; line < size; line += 1) {
    const cells = [];
    for (let step = 0; step < size; step += 1) {
      const lead = dr + dc > 0 ? size - 1 - step : step;
      cells.push(dr ? [lead, line] : [line, lead]);
    }
    let target = 0; // the next free slot, counted from the far edge
    let last = null; // the tile in the slot before, if it may still merge
    for (const [r, c] of cells) {
      const tile = at.get(r * size + c);
      if (!tile) continue;
      if (last && last.value === tile.value) {
        last.value *= 2;
        gained += last.value;
        merges.push({ id: tile.id, into: last.id, value: last.value });
        tile.gone = true;
        tile.r = last.r;
        tile.c = last.c;
        last = null;
        moved = true;
        continue;
      }
      const [tr, tc] = cells[target];
      if (tr !== tile.r || tc !== tile.c) moved = true;
      tile.r = tr;
      tile.c = tc;
      target += 1;
      last = tile;
    }
  }
  if (!moved) return { state, moved: false, gained: 0, merges: [], spawned: null, removed: [] };
  const removed = next.tiles.filter((tile) => tile.gone);
  next.tiles = next.tiles.filter((tile) => !tile.gone);
  next.score += gained;
  next.moves += 1;
  const spawned = spawn(next);
  next.over = !canMove(next);
  return { state: next, moved: true, gained, merges, spawned, removed };
}

/** Whether any move would change the board. */
export function canMove(state) {
  const { size } = BOARDS[state.board];
  if (state.tiles.length < size * size) return true;
  const grid = new Map(state.tiles.map((tile) => [tile.r * size + tile.c, tile.value]));
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      const value = grid.get(r * size + c);
      if ((c + 1 < size && grid.get(r * size + c + 1) === value) || (r + 1 < size && grid.get((r + 1) * size + c) === value)) return true;
    }
  }
  return false;
}

/* ---------- saving ---------- */

export function serialize(state) {
  return {
    board: state.board, seed: state.seed, tiles: state.tiles.map((tile) => [tile.value, tile.r, tile.c]),
    score: state.score, moves: state.moves, spawns: state.spawns, undos: state.undos, reached: state.reached
  };
}

const isPower = (value) => Number.isInteger(value) && value >= 2 && value <= 2 ** 20 && (value & (value - 1)) === 0;

/** Rebuilds a game from serialize(); null if anything does not fit. */
export function deserialize(data) {
  if (!data || typeof data !== 'object' || !Object.hasOwn(BOARDS, data.board)) return null;
  const { size } = BOARDS[data.board];
  const { seed, tiles, score, moves, spawns, undos, reached } = data;
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff || !Array.isArray(tiles) || !tiles.length || tiles.length > size * size) return null;
  for (const value of [score, moves, spawns, undos]) if (!Number.isInteger(value) || value < 0) return null;
  if (undos > UNDOS || typeof reached !== 'boolean' || spawns < tiles.length) return null;
  const seen = new Set();
  const list = [];
  for (const tile of tiles) {
    if (!Array.isArray(tile) || tile.length !== 3) return null;
    const [value, r, c] = tile;
    if (!isPower(value) || !Number.isInteger(r) || !Number.isInteger(c) || r < 0 || c < 0 || r >= size || c >= size || seen.has(r * size + c)) return null;
    seen.add(r * size + c);
    list.push({ id: list.length + 1, value, r, c });
  }
  const state = { board: data.board, seed, tiles: list, score, moves, spawns, nextId: list.length + 1, undos, reached, over: false };
  state.over = !canMove(state);
  return state;
}
