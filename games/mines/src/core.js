// Mines: pure rules, the generator and a logic solver. No DOM; unit-tested in tests/core.test.mjs.
//
// Mines are placed after the first tap, never on it or next to it. With "No guessing" on, a board is kept only
// if the solver below can clear it from that first tap by logic alone, so the player never has to guess.
import { createRng } from '../../../shared/kit.js';

/** Board sizes: portrait-friendly, so a phone shows the whole board with cells big enough for a finger. */
export const LEVELS = {
  easy: { label: 'Easy', cols: 9, rows: 9, mines: 10 },
  medium: { label: 'Medium', cols: 10, rows: 14, mines: 24 },
  hard: { label: 'Hard', cols: 12, rows: 18, mines: 45 }
};
const MAX_TRIES = 400;

/** The up-to-eight cells around `index`. */
export function neighbours(level, index) {
  const { cols, rows } = LEVELS[level];
  const row = Math.floor(index / cols);
  const col = index % cols;
  const list = [];
  for (let dr = -1; dr <= 1; dr += 1) {
    for (let dc = -1; dc <= 1; dc += 1) {
      const r = row + dr;
      const c = col + dc;
      if ((dr || dc) && r >= 0 && r < rows && c >= 0 && c < cols) list.push(r * cols + c);
    }
  }
  return list;
}

const cellCount = (level) => LEVELS[level].cols * LEVELS[level].rows;

/** Mines from a seed: never on `first` or around it. Returns a Uint8Array of 0/1. */
export function placeMines(level, seed, first) {
  const total = cellCount(level);
  const safe = new Set([first, ...neighbours(level, first)]);
  const spots = [];
  for (let i = 0; i < total; i += 1) if (!safe.has(i)) spots.push(i);
  const rng = createRng(seed);
  const mines = new Uint8Array(total);
  for (let k = 0; k < LEVELS[level].mines; k += 1) {
    const pick = k + Math.floor(rng() * (spots.length - k));
    [spots[k], spots[pick]] = [spots[pick], spots[k]];
    mines[spots[k]] = 1;
  }
  return mines;
}

/** The number on every cell: how many of its neighbours are mines (-1 on a mine). */
export function numbers(level, mines) {
  return Int8Array.from(mines, (mine, index) => (mine ? -1 : neighbours(level, index).reduce((sum, n) => sum + mines[n], 0)));
}

/** Opens `index`, and floods on through cells with a 0. Marks `open` in place; returns the cells it opened. */
function flood(level, nums, open, index) {
  const opened = [];
  const stack = [index];
  while (stack.length) {
    const cell = stack.pop();
    if (open[cell]) continue;
    open[cell] = 1;
    opened.push(cell);
    if (nums[cell] === 0) for (const n of neighbours(level, cell)) if (!open[n]) stack.push(n);
  }
  return opened;
}

/**
 * One round of deductions from what is in view: `open` cells show their numbers, `known` marks proven mines.
 * Uses the single-cell rules (all mines found → the rest are safe; as many unknowns as mines → all are mines),
 * then the subset rule between neighbouring numbers, then the mine count. Returns { safe: [], mine: [] }.
 */
export function deduce(level, nums, open, known) {
  const { cols, mines } = LEVELS[level];
  const total = cellCount(level);
  const safe = new Set();
  const mine = new Set();
  const constraints = new Map(); // number cell → { cells: unknown neighbours, need }
  for (let i = 0; i < total; i += 1) {
    if (!open[i] || nums[i] <= 0) continue;
    const around = neighbours(level, i);
    const cells = around.filter((n) => !open[n] && !known[n]);
    if (!cells.length) continue;
    const need = nums[i] - around.filter((n) => known[n]).length;
    constraints.set(i, { cells, need });
    if (need === 0) cells.forEach((n) => safe.add(n));
    else if (need === cells.length) cells.forEach((n) => mine.add(n));
  }
  if (!safe.size && !mine.size) {
    // Subset rule: A's unknowns inside B's → B's other unknowns hold B.need − A.need mines.
    for (const [a, A] of constraints) {
      const row = Math.floor(a / cols);
      const col = a % cols;
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          const b = (row + dr) * cols + col + dc;
          const B = constraints.get(b);
          if (!B || b === a || col + dc < 0 || col + dc >= cols || B.cells.length <= A.cells.length) continue;
          if (!A.cells.every((n) => B.cells.includes(n))) continue;
          const rest = B.cells.filter((n) => !A.cells.includes(n));
          const left = B.need - A.need;
          if (left === 0) rest.forEach((n) => safe.add(n));
          else if (left === rest.length) rest.forEach((n) => mine.add(n));
        }
      }
    }
  }
  if (!safe.size && !mine.size) {
    // Mine count: every mine found → every unknown is safe; as many unknowns as mines left → all mines.
    const unknown = [];
    let found = 0;
    for (let i = 0; i < total; i += 1) {
      if (known[i]) found += 1;
      else if (!open[i]) unknown.push(i);
    }
    if (found === mines) unknown.forEach((n) => safe.add(n));
    else if (unknown.length === mines - found) unknown.forEach((n) => mine.add(n));
  }
  return { safe: [...safe], mine: [...mine] };
}

/** Whether logic alone clears the board from the first tap. */
export function solvable(level, mines, first) {
  const nums = numbers(level, mines);
  const open = new Uint8Array(mines.length);
  const known = new Uint8Array(mines.length);
  flood(level, nums, open, first);
  const goal = mines.length - LEVELS[level].mines;
  let opened = open.reduce((sum, value) => sum + value, 0);
  while (opened < goal) {
    const { safe, mine } = deduce(level, nums, open, known);
    if (!safe.length && !mine.length) return false;
    for (const n of mine) known[n] = 1;
    for (const n of safe) if (!open[n]) opened += flood(level, nums, open, n).length;
  }
  return true;
}

/** The seed of try `attempt` for a game seed: tries are independent but repeatable. */
const trySeed = (seed, attempt) => (seed + Math.imul(attempt, 0x9e3779b9)) >>> 0;

/** The mines of a game: from its seed and first tap; with noGuess, the first layout logic can clear. */
export function layMines(level, seed, first, noGuess) {
  for (let attempt = 0; attempt < (noGuess ? MAX_TRIES : 1); attempt += 1) {
    const mines = placeMines(level, trySeed(seed, attempt), first);
    if (!noGuess || solvable(level, mines, first)) return mines;
  }
  return placeMines(level, trySeed(seed, 0), first); // practically never: fall back to a plain board
}

/* ---------- a game ---------- */

export function createGame({ level = 'easy', seed = 1, noGuess = true } = {}) {
  const total = cellCount(level);
  return {
    level, seed: seed >>> 0, noGuess, first: -1, mines: null, nums: null,
    open: new Uint8Array(total), flags: new Uint8Array(total), state: 'ready', boom: -1
  };
}

const startMines = (game, first) => {
  game.first = first;
  game.mines = layMines(game.level, game.seed, first, game.noGuess);
  game.nums = numbers(game.level, game.mines);
  game.state = 'play';
};

export const minesLeft = (game) => LEVELS[game.level].mines - game.flags.reduce((sum, flag) => sum + flag, 0);
export const safeLeft = (game) => game.open.length - LEVELS[game.level].mines - game.open.reduce((sum, value) => sum + value, 0);

function finishIfWon(game) {
  if (game.state === 'play' && safeLeft(game) === 0) {
    game.state = 'won';
    // Every mine gets its flag at the end.
    game.flags = Uint8Array.from(game.mines);
  }
}

/**
 * Opens a cell (the first one lays the mines). A tap on an open number whose flags are all placed opens the
 * rest around it ("chord"). Returns { opened: [cells], boom: index | -1 }; nothing happens on a flag.
 */
export function reveal(game, index) {
  const result = { opened: [], boom: -1 };
  if (!['ready', 'play'].includes(game.state) || game.flags[index]) return result;
  if (game.state === 'ready') startMines(game, index);
  const targets = game.open[index] ? chordTargets(game, index) : [index];
  for (const cell of targets) {
    if (game.open[cell] || game.flags[cell]) continue;
    if (game.mines[cell]) {
      game.open[cell] = 1;
      game.state = 'lost';
      game.boom = cell;
      result.boom = cell;
      result.opened.push(cell);
      return result;
    }
    result.opened.push(...flood(game.level, game.nums, game.open, cell));
  }
  // A flood can open a flagged cell that was wrong: its flag goes.
  for (const cell of result.opened) game.flags[cell] = 0;
  finishIfWon(game);
  return result;
}

/** The cells a chord on an open number would open: only when its flags match the number. */
export function chordTargets(game, index) {
  if (!game.open[index] || game.nums[index] <= 0) return [];
  const around = neighbours(game.level, index);
  const flags = around.filter((n) => game.flags[n]).length;
  return flags === game.nums[index] ? around.filter((n) => !game.open[n] && !game.flags[n]) : [];
}

/** Puts or takes away a flag on a closed cell. Returns whether anything changed. */
export function toggleFlag(game, index) {
  if (!['ready', 'play'].includes(game.state) || game.open[index]) return false;
  game.flags[index] = game.flags[index] ? 0 : 1;
  return true;
}

/**
 * A hint from what is in view: a wrong flag first, then a cell that logic proves safe, then a proven mine
 * without a flag. Returns { type: 'wrongFlag' | 'safe' | 'mine', index } or null.
 */
export function hint(game) {
  if (game.state !== 'play') return null;
  const wrong = game.flags.findIndex((flag, index) => flag && !game.mines[index]);
  if (wrong >= 0) return { type: 'wrongFlag', index: wrong };
  const known = new Uint8Array(game.open.length);
  for (;;) {
    const { safe, mine } = deduce(game.level, game.nums, game.open, known);
    if (safe.length) return { type: 'safe', index: Math.min(...safe) };
    if (!mine.length) break;
    for (const n of mine) known[n] = 1;
  }
  const mine = known.findIndex((value, index) => value && !game.flags[index]);
  return mine >= 0 ? { type: 'mine', index: mine } : null;
}

/* ---------- saving ---------- */

const bits = (array) => Array.from(array, (value) => (value ? '1' : '0')).join('');

export function serialize(game) {
  return {
    level: game.level, seed: game.seed, noGuess: game.noGuess, first: game.first,
    open: bits(game.open), flags: bits(game.flags), state: game.state, boom: game.boom
  };
}

/** Rebuilds a game from serialize(); null if anything does not fit. The mines come back from seed and first. */
export function deserialize(data) {
  if (!data || typeof data !== 'object' || !Object.hasOwn(LEVELS, data.level)) return null;
  const { level, seed, noGuess, first, open, flags, state, boom } = data;
  const total = cellCount(level);
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff || typeof noGuess !== 'boolean') return null;
  if (!['ready', 'play', 'won', 'lost'].includes(state) || !Number.isInteger(first) || first < -1 || first >= total) return null;
  if (typeof open !== 'string' || typeof flags !== 'string' || !/^[01]*$/.test(open + flags) || open.length !== total || flags.length !== total) return null;
  const game = createGame({ level, seed, noGuess });
  if (state === 'ready') return first === -1 && !open.includes('1') ? Object.assign(game, { flags: Uint8Array.from(flags, Number) }) : null;
  if (first < 0) return null;
  startMines(game, first);
  game.open = Uint8Array.from(open, Number);
  game.flags = Uint8Array.from(flags, Number);
  game.state = state;
  game.boom = Number.isInteger(boom) ? boom : -1;
  if (!game.open[first]) return null;
  // An opened mine only where the game was lost.
  const openMines = game.open.reduce((sum, value, index) => sum + (value && game.mines[index] ? 1 : 0), 0);
  if (state === 'lost' ? openMines !== 1 || !game.mines[game.boom] || !game.open[game.boom] : openMines !== 0) return null;
  if (game.open.some((value, index) => value && game.flags[index])) return null;
  if ((state === 'won') !== (safeLeft(game) === 0)) return null;
  return game;
}
