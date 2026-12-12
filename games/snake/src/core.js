// Snake: pure rules. No DOM; unit-tested in tests/core.test.mjs.
//
// The field is GRID × GRID cells, indexed y * GRID + x. A game state is plain JSON, so it can be saved as is.
// `step` advances one tick and mutates the state in place, returning what happened as events.
import { createRng } from '../../../shared/kit.js';

export const GRID = 20;
export const MODES = { levels: { label: 'Levels', lives: 3 }, endless: { label: 'Endless', lives: 1 } };
export const SPEEDS = {
  slow: { label: 'Slow', ms: 170, points: 1 },
  normal: { label: 'Normal', ms: 125, points: 2 },
  fast: { label: 'Fast', ms: 90, points: 3 }
};
export const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const OPPOSITE = { up: 'down', down: 'up', left: 'right', right: 'left' };
export const START_LENGTH = 4;
export const BONUS_EVERY = 5; // a golden apple after every 5th apple
export const BONUS_TICKS = 50; // … that stays this many ticks
export const APPLE_POINTS = 10;
export const BONUS_POINTS = 50;
export const LEVEL_POINTS = 100;
export const WALL_PENALTY = 20; // points lost per wall hit (times the speed factor)
export const WALL_SHRINK = 2; // segments lost per wall hit
export const MIN_LENGTH = 2; // shorter than this after a hit: the hit costs a life instead

/* ---------- mazes ---------- */

const at = (x, y) => y * GRID + x;
function maze(draw) {
  const walls = new Set();
  const put = (x, y) => walls.add(at(x, y));
  const tools = {
    border() {
      for (let i = 0; i < GRID; i += 1) {
        put(i, 0);
        put(i, GRID - 1);
        put(0, i);
        put(GRID - 1, i);
      }
    },
    hline(y, x0, x1) {
      for (let x = x0; x <= x1; x += 1) put(x, y);
    },
    vline(x, y0, y1) {
      for (let y = y0; y <= y1; y += 1) put(x, y);
    },
    rect(x0, y0, x1, y1) {
      for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) put(x, y);
    },
    open(x, y) {
      walls.delete(at(x, y));
    }
  };
  draw(tools);
  return [...walls].sort((a, b) => a - b);
}

/** The levels: a maze, where the snake starts, and how many apples clear it. `wrap`: the edges lead around. */
export const LEVELS = [
  { name: 'Open field', wrap: true, goal: 10, start: [6, 10, 'right'], walls: maze(() => {}) },
  { name: 'Box', wrap: false, goal: 12, start: [6, 10, 'right'], walls: maze((m) => m.border()) },
  {
    name: 'Pillars', wrap: false, goal: 14, start: [6, 10, 'right'],
    walls: maze((m) => {
      m.border();
      for (const [x, y] of [[5, 5], [13, 5], [5, 13], [13, 13]]) m.rect(x, y, x + 1, y + 1);
    })
  },
  {
    name: 'Cross', wrap: true, goal: 15, start: [6, 2, 'right'],
    walls: maze((m) => {
      m.rect(9, 4, 10, 15);
      m.rect(4, 9, 15, 10);
    })
  },
  {
    name: 'Rooms', wrap: false, goal: 16, start: [6, 5, 'right'],
    walls: maze((m) => {
      m.border();
      m.vline(10, 1, 18);
      m.hline(10, 1, 18);
      for (const y of [4, 5, 14, 15]) m.open(10, y);
      for (const x of [4, 5, 14, 15]) m.open(x, 10);
    })
  },
  {
    name: 'Lanes', wrap: false, goal: 18, start: [6, 2, 'right'],
    walls: maze((m) => {
      m.border();
      m.hline(5, 1, 14);
      m.hline(9, 5, 18);
      m.hline(13, 1, 14);
      m.hline(16, 5, 18);
    })
  },
  {
    name: 'Zigzag', wrap: false, goal: 18, start: [2, 6, 'down'],
    walls: maze((m) => {
      m.border();
      m.vline(4, 1, 14);
      m.vline(8, 5, 18);
      m.vline(12, 1, 14);
      m.vline(16, 5, 18);
    })
  },
  {
    name: 'Fortress', wrap: false, goal: 20, start: [8, 2, 'right'],
    walls: maze((m) => {
      m.border();
      m.hline(5, 5, 14);
      m.hline(14, 5, 14);
      m.vline(5, 5, 14);
      m.vline(14, 5, 14);
      for (const k of [9, 10]) {
        m.open(k, 5);
        m.open(k, 14);
        m.open(5, k);
        m.open(14, k);
      }
      m.rect(9, 9, 10, 10);
    })
  }
];

/* ---------- the game ---------- */

/** The snake at a level's start: head first, trailing behind it. */
function startSnake(level) {
  const [x, y, dir] = LEVELS[level].start;
  const [dx, dy] = DIRS[dir];
  return { snake: Array.from({ length: START_LENGTH }, (_, k) => at(x - dx * k, y - dy * k)), dir };
}

export function createGame({ mode = 'levels', level = 0, speed = 'normal', seed = 1 } = {}) {
  const game = {
    mode, level, speed, seed: seed >>> 0, ...startSnake(level), queue: [], grow: 0, food: -1, bonus: null, score: 0,
    eaten: 0, total: 0, lives: MODES[mode].lives, ticks: 0, placed: 0, over: false, cleared: false
  };
  game.food = placeFood(game);
  return game;
}

/** A free cell, chosen from the seed and how many items were placed so far (so a saved game goes on the same). */
function placeFood(game, avoid = -1) {
  const walls = new Set(LEVELS[game.level].walls);
  const body = new Set(game.snake);
  const free = [];
  for (let index = 0; index < GRID * GRID; index += 1) {
    if (!walls.has(index) && !body.has(index) && index !== avoid && index !== game.food && index !== game.bonus?.cell) free.push(index);
  }
  if (!free.length) return -1;
  const rng = createRng((game.seed + Math.imul(game.placed + 1, 0x9e3779b1)) >>> 0);
  game.placed += 1;
  return free[Math.floor(rng() * free.length)];
}

/** Queues a turn (up to two ahead, so quick double turns work). Reversing and repeating are ignored. */
export function turn(game, dir) {
  if (!DIRS[dir]) return false;
  const last = game.queue.length ? game.queue[game.queue.length - 1] : game.dir;
  if (dir === last || dir === OPPOSITE[last] || game.queue.length >= 2) return false;
  game.queue.push(dir);
  return true;
}

/** Milliseconds per tick: the speed, a little faster on later levels and with every apple, never below 60 %. */
export function tickMs(game) {
  const base = SPEEDS[game.speed].ms;
  const faster = game.mode === 'endless' ? game.eaten * 1.2 : game.eaten * 1.5 + game.level * 3;
  return Math.max(Math.round(base * 0.6), Math.round(base - faster));
}

/** Where the head goes next: an index, or -1 for the wall at the edge of a field that does not wrap. */
export function nextCell(game, dir = game.dir) {
  const [dx, dy] = DIRS[dir];
  let x = (game.snake[0] % GRID) + dx;
  let y = Math.floor(game.snake[0] / GRID) + dy;
  if (x < 0 || y < 0 || x >= GRID || y >= GRID) {
    if (!LEVELS[game.level].wrap) return -1;
    x = (x + GRID) % GRID;
    y = (y + GRID) % GRID;
  }
  return at(x, y);
}

/**
 * One tick. Events: { type: 'apple' | 'bonus' | 'bonusSpawn' | 'bonusGone' | 'bump' | 'crash' | 'level' | 'over' | 'won' }.
 * A wall hit is a 'bump': points and length lost, the snake turns away and goes on. Biting itself, or a bump that
 * would leave it too short, is a 'crash': a life lost, the snake back at the start. After 'level' call nextLevel.
 */
export function step(game) {
  const events = [];
  if (game.over || game.cleared) return events;
  if (game.queue.length) game.dir = game.queue.shift();
  game.ticks += 1;
  const head = nextCell(game);
  const growing = game.grow > 0;
  // The tail moves away this tick unless the snake grows, so the head may take its cell.
  const body = growing ? game.snake : game.snake.slice(0, -1);
  if (head < 0 || LEVELS[game.level].walls.includes(head)) return bump(game, events);
  if (body.includes(head)) return crash(game, events, 'self');
  game.snake.unshift(head);
  if (growing) game.grow -= 1;
  else game.snake.pop();

  const points = SPEEDS[game.speed].points;
  if (head === game.food) {
    game.eaten += 1;
    game.total += 1;
    game.grow += 1;
    game.score += APPLE_POINTS * points;
    events.push({ type: 'apple' });
    if (game.mode === 'levels' && game.eaten >= LEVELS[game.level].goal) {
      game.cleared = true;
      game.score += LEVEL_POINTS * points;
      game.food = -1;
      game.bonus = null;
      events.push({ type: game.level === LEVELS.length - 1 ? 'won' : 'level' });
      if (game.level === LEVELS.length - 1) game.over = true;
      return events;
    }
    game.food = placeFood(game);
    if (game.eaten % BONUS_EVERY === 0 && !game.bonus) {
      const cell = placeFood(game);
      if (cell >= 0) {
        game.bonus = { cell, ticks: BONUS_TICKS };
        events.push({ type: 'bonusSpawn' });
      }
    }
  } else if (game.bonus && head === game.bonus.cell) {
    game.score += BONUS_POINTS * points;
    game.bonus = null;
    events.push({ type: 'bonus' });
  }
  if (game.bonus) {
    game.bonus.ticks -= 1;
    if (game.bonus.ticks <= 0) {
      game.bonus = null;
      events.push({ type: 'bonusGone' });
    }
  }
  if (game.food < 0 && !game.cleared) {
    // The snake fills every free cell: nothing left to eat.
    game.over = true;
    events.push({ type: 'won' });
  }
  return events;
}

/** Is the next cell in `dir` free for the head (the tail is about to move away)? */
function freeAhead(game, dir) {
  const cell = nextCell(game, dir);
  return cell >= 0 && !LEVELS[game.level].walls.includes(cell) && !game.snake.slice(0, -1).includes(cell);
}

/** How many free cells lie straight ahead in `dir`, up to the field's size. */
function runway(game, dir) {
  const walls = new Set(LEVELS[game.level].walls);
  const body = new Set(game.snake);
  const probe = { ...game, snake: [game.snake[0]] };
  let count = 0;
  for (; count < GRID; count += 1) {
    const cell = nextCell(probe, dir);
    if (cell < 0 || walls.has(cell) || body.has(cell)) break;
    probe.snake = [cell];
  }
  return count;
}

/** A wall hit: lose points and length, then turn to the side with more room, or turn round if both are shut. */
function bump(game, events) {
  if (game.snake.length - WALL_SHRINK < MIN_LENGTH) return crash(game, events, 'wall');
  const lost = Math.min(game.score, WALL_PENALTY * SPEEDS[game.speed].points);
  game.score -= lost;
  game.grow = 0;
  game.snake.length -= WALL_SHRINK;
  game.queue = [];
  const sides = game.dir === 'up' || game.dir === 'down' ? ['left', 'right'] : ['up', 'down'];
  const open = sides.filter((dir) => freeAhead(game, dir)).sort((a, b) => runway(game, b) - runway(game, a));
  let turned = 'side';
  if (open.length) game.dir = open[0];
  else {
    // Turn round: the tail leads now, moving away from the segment behind it.
    game.snake.reverse();
    const [a, b] = game.snake;
    const dx = ((a % GRID) - (b % GRID) + GRID + 1) % GRID - 1;
    const dy = ((Math.floor(a / GRID) - Math.floor(b / GRID) + GRID + 1) % GRID) - 1;
    game.dir = Object.keys(DIRS).find((dir) => DIRS[dir][0] === dx && DIRS[dir][1] === dy) ?? game.dir;
    turned = 'round';
    if (!freeAhead(game, game.dir)) return crash(game, events, 'wall');
  }
  events.push({ type: 'bump', lost, shrink: WALL_SHRINK, turned });
  return events;
}

function crash(game, events, what) {
  game.lives -= 1;
  if (game.lives <= 0) {
    game.over = true;
    events.push({ type: 'over', what });
    return events;
  }
  Object.assign(game, startSnake(game.level), { queue: [], grow: 0, bonus: null });
  if (game.snake.includes(game.food)) game.food = placeFood(game);
  events.push({ type: 'crash', what });
  return events;
}

/** After a cleared level: the next maze, the snake back to its start length, lives kept. */
export function nextLevel(game) {
  Object.assign(game, { level: game.level + 1, ...startSnake(game.level + 1), queue: [], grow: 0, bonus: null, eaten: 0, cleared: false });
  game.food = placeFood(game);
  return game;
}

/** Checks a saved state; returns a clean copy or null. */
export function restoreGame(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (!Object.hasOwn(MODES, raw.mode) || !Object.hasOwn(SPEEDS, raw.speed)) return null;
  if (!Number.isInteger(raw.level) || raw.level < 0 || raw.level >= LEVELS.length) return null;
  const cell = (v) => Number.isInteger(v) && v >= 0 && v < GRID * GRID;
  const count = (v) => Number.isInteger(v) && v >= 0;
  if (!Array.isArray(raw.snake) || raw.snake.length < 2 || !raw.snake.every(cell) || new Set(raw.snake).size !== raw.snake.length) return null;
  const walls = new Set(LEVELS[raw.level].walls);
  if (raw.snake.some((c) => walls.has(c))) return null;
  if (!DIRS[raw.dir] || !(cell(raw.food) || raw.food === -1)) return null;
  for (const key of ['grow', 'score', 'eaten', 'total', 'ticks', 'placed', 'seed']) if (!count(raw[key])) return null;
  if (!Number.isInteger(raw.lives) || raw.lives < 1 || raw.lives > MODES[raw.mode].lives) return null;
  const bonus = raw.bonus && cell(raw.bonus.cell) && count(raw.bonus.ticks) ? { cell: raw.bonus.cell, ticks: raw.bonus.ticks } : null;
  return {
    mode: raw.mode, level: raw.level, speed: raw.speed, seed: raw.seed >>> 0, snake: raw.snake.slice(), dir: raw.dir, queue: [],
    grow: raw.grow, food: raw.food, bonus, score: raw.score, eaten: raw.eaten, total: raw.total, lives: raw.lives, ticks: raw.ticks,
    placed: raw.placed, over: false, cleared: false
  };
}
