// Sea Battle: pure rules, fleet placement and the computer's shots. No DOM; unit-tested in tests/core.test.mjs.
import { randomInt } from '../../../shared/kit.js';

export const SIZE = 10;
export const CELLS = SIZE * SIZE;
export const COLUMNS = 'ABCDEFGHIJ';
/** The classic fleet: one 4-cell ship, two 3-cell, three 2-cell and four 1-cell ships. Ships never touch. */
export const FLEET = [4, 3, 3, 2, 2, 2, 1, 1, 1, 1];
export const SHIP_NAMES = { 4: 'battleship', 3: 'cruiser', 2: 'destroyer', 1: 'torpedo boat' };
export const LEVELS = {
  easy: { label: 'Easy' },
  normal: { label: 'Normal' },
  hard: { label: 'Hard' }
};

/** States of a cell in a board's shot grid. MARK = water that is known without a shot (next to a hit or a sunk ship). */
export const EMPTY = 0;
export const MISS = 1;
export const HIT = 2;
export const MARK = 3;

export const rowOfCell = (index) => Math.floor(index / SIZE);
export const colOfCell = (index) => index % SIZE;
/** "A1" … "J10": letter for the column, number for the row. */
export const cellName = (index) => COLUMNS[colOfCell(index)] + (rowOfCell(index) + 1);
export const shipName = (size) => size + '-cell ' + SHIP_NAMES[size];

/** Cells of a ship { row, col, size, vertical }, from its first cell. */
export function shipCells({ row, col, size, vertical }) {
  const cells = [];
  for (let i = 0; i < size; i += 1) cells.push((row + (vertical ? i : 0)) * SIZE + col + (vertical ? 0 : i));
  return cells;
}

export function inBounds({ row, col, size, vertical }) {
  return Number.isInteger(row) && Number.isInteger(col) && row >= 0 && col >= 0 &&
    (vertical ? row + size : row + 1) <= SIZE && (vertical ? col + 1 : col + size) <= SIZE;
}

const OFFSETS8 = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
const around = (index, offsets) => {
  const row = rowOfCell(index);
  const col = colOfCell(index);
  const list = [];
  for (const [dr, dc] of offsets) {
    const r = row + dr;
    const c = col + dc;
    if (r >= 0 && r < SIZE && c >= 0 && c < SIZE) list.push(r * SIZE + c);
  }
  return list;
};
/** The up to eight cells around a cell. */
export const neighbours = (index) => around(index, OFFSETS8);
/** The up to four cells that share a side with a cell. */
export const sideNeighbours = (index) => around(index, [[-1, 0], [0, -1], [0, 1], [1, 0]]);
const diagonals = (index) => around(index, [[-1, -1], [-1, 1], [1, -1], [1, 1]]);

/** Cells that a new ship may not use: the ships themselves and the ring of water around each. */
function blocked(ships) {
  const taken = new Set();
  for (const ship of ships) {
    for (const cell of shipCells(ship)) {
      taken.add(cell);
      for (const near of neighbours(cell)) taken.add(near);
    }
  }
  return taken;
}

/** True when `ship` fits on the grid without touching any of `ships`, even at a corner. */
export function canPlace(ships, ship) {
  if (!inBounds(ship)) return false;
  const taken = blocked(ships);
  return shipCells(ship).every((cell) => !taken.has(cell));
}

/** Sizes still to place, largest first. */
export function missingSizes(ships) {
  const left = [...FLEET];
  for (const ship of ships) {
    const at = left.indexOf(ship.size);
    if (at >= 0) left.splice(at, 1);
  }
  return left;
}

export const fleetComplete = (ships) => ships.length === FLEET.length && missingSizes(ships).length === 0;

/** A random legal layout of the whole fleet. */
export function randomFleet(rng, sizes = FLEET) {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const ships = [];
    for (const size of sizes) {
      const taken = blocked(ships);
      const options = [];
      for (const vertical of size > 1 ? [false, true] : [false]) {
        for (let row = 0; row < SIZE; row += 1) {
          for (let col = 0; col < SIZE; col += 1) {
            const ship = { row, col, size, vertical };
            if (inBounds(ship) && shipCells(ship).every((cell) => !taken.has(cell))) options.push(ship);
          }
        }
      }
      if (!options.length) break;
      ships.push(options[randomInt(rng, options.length)]);
    }
    if (ships.length === sizes.length) return ships;
  }
  throw new Error('No layout found for the fleet.');
}

/**
 * Checks ships read from storage: well-formed, inside the grid, not touching, and sizes from the fleet.
 * Returns clean copies, or null.
 */
export function validFleet(raw, { complete = false } = {}) {
  if (!Array.isArray(raw) || raw.length > FLEET.length) return null;
  const ships = [];
  const left = [...FLEET];
  for (const item of raw) {
    if (!item || typeof item !== 'object') return null;
    const ship = { row: item.row, col: item.col, size: item.size, vertical: item.vertical === true };
    const at = left.indexOf(ship.size);
    if (at < 0 || !canPlace(ships, ship)) return null;
    left.splice(at, 1);
    ships.push(ship);
  }
  if (complete && left.length) return null;
  return ships;
}

/* ---------- a board: ships and the shots fired at them ---------- */

export const createBoard = (ships) => ({ ships: ships.map((ship) => ({ ...ship })), shots: new Array(CELLS).fill(EMPTY) });

export const shipAt = (ships, index) => ships.find((ship) => shipCells(ship).includes(index)) ?? null;
export const isSunk = (board, ship) => shipCells(ship).every((cell) => board.shots[cell] === HIT);
export const allSunk = (board) => board.ships.every((ship) => isSunk(board, ship));
export const shipsLeft = (board) => board.ships.filter((ship) => !isSunk(board, ship)).length;

/** Shots fired at a board and how many of them hit. */
export function shotStats(board) {
  let shots = 0;
  let hits = 0;
  for (const state of board.shots) {
    if (state === MISS || state === HIT) shots += 1;
    if (state === HIT) hits += 1;
  }
  return { shots, hits };
}

/** A board from storage: a valid full fleet and shots that agree with it. Returns a clean board, or null. */
export function restoreBoard(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const ships = validFleet(raw.ships, { complete: true });
  if (!ships || !Array.isArray(raw.shots) || raw.shots.length !== CELLS) return null;
  const board = createBoard(ships);
  for (let index = 0; index < CELLS; index += 1) {
    const state = raw.shots[index];
    if (![EMPTY, MISS, HIT, MARK].includes(state)) return null;
    const ship = shipAt(ships, index) !== null;
    if ((state === HIT && !ship) || ((state === MISS || state === MARK) && ship)) return null;
    board.shots[index] = state;
  }
  return board;
}

/**
 * Fires at a cell. Mutates the board and returns { result, ship, marked }:
 * result = 'miss' | 'hit' | 'sunk' | 'repeat' (already fired there) | 'known' (marked water: refused unless
 * `intoMarked`, then it is an ordinary miss — the Easy computer does not read the marks);
 * marked = cells newly marked as water (diagonals of a hit; the ring around a sunk ship).
 */
export function fire(board, index, intoMarked = false) {
  const state = board.shots[index];
  if (state === MISS || state === HIT) return { result: 'repeat', ship: null, marked: [] };
  if (state === MARK && !intoMarked) return { result: 'known', ship: null, marked: [] };
  const ship = shipAt(board.ships, index);
  if (!ship) {
    board.shots[index] = MISS;
    return { result: 'miss', ship: null, marked: [] };
  }
  board.shots[index] = HIT;
  const marked = [];
  const mark = (cell) => {
    if (board.shots[cell] === EMPTY) {
      board.shots[cell] = MARK;
      marked.push(cell);
    }
  };
  // Ships are straight and never touch, so the corners of a hit are always water.
  for (const cell of diagonals(index)) mark(cell);
  if (!isSunk(board, ship)) return { result: 'hit', ship, marked };
  for (const cell of shipCells(ship)) for (const near of neighbours(cell)) mark(near);
  return { result: 'sunk', ship, marked };
}

/* ---------- the computer's shots ---------- */

/**
 * What a shooter may know about a board: 0 unknown, 1 water (missed), 2 hit (ship afloat), 3 sunk,
 * 4 water known without a shot (marked); and the sizes of the ships afloat.
 */
export function knowledge(board) {
  const grid = new Array(CELLS).fill(0);
  for (let index = 0; index < CELLS; index += 1) {
    const state = board.shots[index];
    if (state === MISS) grid[index] = 1;
    else if (state === MARK) grid[index] = 4;
    else if (state === HIT) grid[index] = 2;
  }
  const remaining = [];
  for (const ship of board.ships) {
    if (isSunk(board, ship)) for (const cell of shipCells(ship)) grid[cell] = 3;
    else remaining.push(ship.size);
  }
  return { grid, remaining };
}

/** Hits of ships still afloat, grouped into connected lines (one group per wounded ship). */
function woundedGroups(grid) {
  const seen = new Set();
  const groups = [];
  for (let index = 0; index < CELLS; index += 1) {
    if (grid[index] !== 2 || seen.has(index)) continue;
    const group = [];
    const stack = [index];
    seen.add(index);
    while (stack.length) {
      const cell = stack.pop();
      group.push(cell);
      for (const near of sideNeighbours(cell)) {
        if (grid[near] === 2 && !seen.has(near)) {
          seen.add(near);
          stack.push(near);
        }
      }
    }
    groups.push(group.sort((a, b) => a - b));
  }
  return groups;
}

/** Unknown cells that can continue a wounded ship: its line ends, or all four sides of a single hit. */
function targetCells(grid, group, free) {
  const open = (cell) => cell >= 0 && free(grid[cell]);
  if (group.length === 1) return sideNeighbours(group[0]).filter(open);
  const first = group[0];
  const last = group[group.length - 1];
  const vertical = colOfCell(first) === colOfCell(last);
  const ends = vertical
    ? [first - SIZE, last + SIZE]
    : [colOfCell(first) > 0 ? first - 1 : -1, colOfCell(last) < SIZE - 1 ? last + 1 : -1];
  return ends.filter((cell) => cell >= 0 && cell < CELLS && open(cell));
}

/**
 * How many placements of the ships afloat cover each unknown cell. With `cover`, only placements that
 * include every cell of that wounded group count (target mode); otherwise placements must avoid hits.
 */
function density(view, cover = null) {
  const score = new Array(CELLS).fill(0);
  for (const size of view.remaining) {
    if (cover && size < cover.length) continue;
    for (const vertical of size > 1 ? [false, true] : [false]) {
      for (let row = 0; row < SIZE; row += 1) {
        for (let col = 0; col < SIZE; col += 1) {
          const ship = { row, col, size, vertical };
          if (!inBounds(ship)) continue;
          const cells = shipCells(ship);
          let hits = 0;
          let fits = true;
          for (const cell of cells) {
            const state = view.grid[cell];
            if (state === 1 || state === 3 || state === 4) fits = false;
            else if (state === 2) hits += 1;
          }
          if (!fits) continue;
          if (cover ? hits !== cover.length || !cover.every((cell) => cells.includes(cell)) : hits > 0) continue;
          for (const cell of cells) if (view.grid[cell] === 0) score[cell] += 1;
        }
      }
    }
  }
  return score;
}

const pickOne = (list, rng) => list[randomInt(rng, list.length)];

/** The highest-scoring cells among `cells` (ties broken by the RNG). */
function bestCell(score, cells, rng) {
  let top = -1;
  let ties = [];
  for (const cell of cells) {
    if (score[cell] > top) {
      top = score[cell];
      ties = [cell];
    } else if (score[cell] === top) ties.push(cell);
  }
  return pickOne(ties, rng);
}

/**
 * The computer's next shot at a board, from public knowledge only (shots, hits, sunk ships).
 * easy: random shots that often ignore the marked water, follows up a hit only half the time;
 * normal: hunts on a checkerboard, then finishes every wounded ship;
 * hard: shoots where the most fleet layouts still fit, in hunt and target mode.
 */
export function chooseShot(view, level, rng) {
  const blind = level === 'easy' && rng() < 0.5; // Easy reads the marked water only every other shot
  const free = blind ? (state) => state === 0 || state === 4 : (state) => state === 0;
  const unknown = [];
  for (let index = 0; index < CELLS; index += 1) if (free(view.grid[index])) unknown.push(index);
  if (!unknown.length) return -1;
  const group = woundedGroups(view.grid)[0];
  const targets = group ? targetCells(view.grid, group, free) : [];
  if (targets.length && (level !== 'easy' || rng() < 0.5)) {
    return level === 'hard' ? bestCell(density(view, group), targets, rng) : pickOne(targets, rng);
  }
  if (level === 'hard') return bestCell(density(view), unknown, rng);
  if (level === 'normal') {
    const smallest = Math.min(...view.remaining);
    const parity = unknown.filter((index) => (rowOfCell(index) + colOfCell(index)) % 2 === 0);
    if (smallest > 1 && parity.length) return pickOne(parity, rng);
  }
  return pickOne(unknown, rng);
}
