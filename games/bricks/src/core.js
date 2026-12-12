// Bricks: pure rules and physics for the brick breaker. Field, paddle, balls, bricks, power-ups, levels.
// Units are field units (the field is 480 × 640) and milliseconds. No DOM; unit-tested in tests/core.test.mjs.
import { createRng, randomInt } from '../../../shared/kit.js';

export const FIELD_W = 480;
export const FIELD_H = 640;
export const COLS = 12;
export const BRICK_W = 36;
export const BRICK_H = 16;
export const GAP = 2;
export const LEFT = (FIELD_W - COLS * (BRICK_W + GAP) + GAP) / 2;
export const TOP = 64;
export const PADDLE_Y = 596; // top edge of the paddle
export const PADDLE_H = 14;
export const BALL_R = 7;
export const STEEL = -1;
export const MAX_BOUNCE = (60 * Math.PI) / 180; // angle from straight up at the paddle's very end
export const DROP_SPEED = 0.13;

/** Difficulty: lives, ball speed factor, paddle width. */
export const MODES = {
  easy: { label: 'Easy', lives: 5, speed: 0.85, paddle: 96 },
  normal: { label: 'Normal', lives: 3, speed: 1, paddle: 84 },
  hard: { label: 'Hard', lives: 3, speed: 1.18, paddle: 70 }
};

export const POWERS = {
  wide: { label: 'Wide paddle', letter: 'W', ms: 15000 },
  multi: { label: 'Three balls', letter: 'M' },
  slow: { label: 'Slow ball', letter: 'S', ms: 10000 },
  life: { label: 'Extra life', letter: '+' }
};

/** Original layouts. 1–3: hits needed; #: steel (never breaks); .: empty. Twelve columns each. */
export const LEVELS = [
  { name: 'Warm-up', rows: ['............', '111111111111', '111111111111', '111111111111', '111111111111', '111111111111'] },
  { name: 'Diamond', rows: ['.....11.....', '....1111....', '...112211...', '..11222211..', '.1122332211.', '..11222211..', '...112211...', '....1111....', '.....11.....'] },
  { name: 'Checker', rows: ['1.2.1.2.1.2.', '.2.1.2.1.2.1', '2.1.2.1.2.1.', '.1.2.1.2.1.2', '1.2.1.2.1.2.', '.2.1.2.1.2.1', '2.1.2.1.2.1.'] },
  { name: 'Gates', rows: ['222222222222', '1..........1', '1.33333333.1', '1.3......3.1', '1.3.1111.3.1', '1.3......3.1', '1.33333333.1', '1..........1', '##.######.##'] },
  { name: 'Heart', rows: ['..22....22..', '.2222..2222.', '222222222222', '222233332222', '.2223333222.', '..22233222..', '...222222...', '....2222....', '.....22.....'] },
  { name: 'Waves', rows: ['3..........3', '23........32', '123......321', '.123....321.', '..123..321..', '...123321...', '....1221....', '..##....##..'] },
  { name: 'Towers', rows: ['3333....3333', '#22#....#22#', '#11#.33.#11#', '#11#.33.#11#', '#22#.22.#22#', '##.#....#.##'] },
  { name: 'Core', rows: ['333333333333', '322222222223', '321111111123', '321#3333#123', '321#3333#123', '321111111123', '322222222223', '333333333333', '#....##....#'] }
];

const LEVEL_SPEED = (level) => 0.34 + level * 0.022; // units per ms
const MAX_SPEED = 0.62;
export const LEVEL_BONUS = 500;

/** Level sets: the eight original layouts, or layouts generated from the game's seed (practically endless). */
export const SETS = {
  classic: { label: 'Classic', levels: LEVELS.length },
  random: { label: 'Random', levels: 999 }
};

/* ---------- random levels ---------- */

/** Shapes of the generator, each a rule on the left half (c 0 = the wall side, 5 = next to the centre). */
const SHAPES = {
  Blocks: ({ rows, rng }) => {
    const gap = rows > 5 ? 1 + randomInt(rng, rows - 2) : -1;
    return (r) => r !== gap;
  },
  Pyramid: ({ rows, rng }) => {
    const down = rng() < 0.5;
    return (r, c) => 5 - c <= (down ? rows - 1 - r : r);
  },
  Diamond: ({ rows }) => (r, c) => Math.abs(r - (rows - 1) / 2) + (5 - c) * 0.8 <= rows / 2,
  Scatter: ({ rng, hard }) => {
    const density = 0.5 + 0.25 * hard;
    const cells = Array.from({ length: 10 * 6 }, () => rng() < density);
    return (r, c) => cells[r * 6 + c];
  },
  Stripes: ({ rng }) => {
    const phase = randomInt(rng, 2);
    return (r) => r % 2 === phase;
  },
  Pillars: ({ rng }) => {
    const phase = randomInt(rng, 2);
    return (r, c) => c % 2 === phase;
  },
  Rings: ({ rows }) => (r, c) => Math.min(r, rows - 1 - r, c) % 2 === 0,
  Chevrons: ({ rng }) => {
    const phase = randomInt(rng, 3);
    return (r, c) => (r + c + phase) % 3 !== 0;
  }
};
export const SHAPE_NAMES = Object.keys(SHAPES);
const MIN_BRICKS = 16;

/**
 * A generated layout for `level` of the random set: the same seed and level always give the same layout.
 * Mirror-symmetric, 5–9 rows; stronger bricks and some steel as the levels go on. Steel blocks never touch
 * each other (not even at a corner), so they can never close a brick in. Returns { name, rows } like LEVELS.
 */
export function randomLevel(seed, level) {
  const rng = createRng((seed ^ Math.imul(level + 1, 0x9e3779b1)) >>> 0);
  const hard = Math.min(1, level / 12);
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const name = SHAPE_NAMES[randomInt(rng, SHAPE_NAMES.length)];
    const rows = 5 + randomInt(rng, 3) + Math.min(2, Math.floor(level / 4));
    const rule = SHAPES[name]({ rows, rng, hard });
    const grid = Array.from({ length: rows }, () => new Array(COLS).fill(0));
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < COLS / 2; c += 1) {
        if (!rule(r, c)) continue;
        let hp = 1;
        if (rng() < 0.15 + 0.45 * hard) hp = rng() < 0.15 + 0.4 * hard ? 3 : 2;
        grid[r][c] = hp;
        grid[r][COLS - 1 - c] = hp;
      }
    }
    if (level > 0) {
      let pairs = 1 + Math.floor(3 * hard);
      const free = (r, c) => {
        for (let dr = -1; dr <= 1; dr += 1) for (let dc = -1; dc <= 1; dc += 1) if (grid[r + dr]?.[c + dc] === STEEL) return false;
        return true;
      };
      for (let tries = 0; pairs > 0 && tries < 40; tries += 1) {
        const r = randomInt(rng, rows);
        const c = randomInt(rng, COLS / 2 - 1); // never the centre column: its mirror would touch it
        if (rng() < 0.6 - 0.3 * hard || !free(r, c) || !free(r, COLS - 1 - c)) continue;
        grid[r][c] = STEEL;
        grid[r][COLS - 1 - c] = STEEL;
        pairs -= 1;
      }
    }
    const rowsText = grid.map((row) => row.map((hp) => (hp === STEEL ? '#' : hp ? String(hp) : '.')).join(''));
    if (rowsText.join('').replace(/[.#]/g, '').length >= MIN_BRICKS) return { name, rows: rowsText };
  }
  return { name: 'Blocks', rows: ['............', '111111111111', '111111111111', '111111111111', '111111111111'] };
}

/** The plan ({ name, rows }) of a level of a set. */
export function levelPlan(level, set = 'classic', seed = 0) {
  return set === 'random' ? randomLevel(seed, level) : LEVELS[level];
}

/** The brick strengths of a level's layout, row by row: 0 empty, 1–3, STEEL. */
export function layout(level, set = 'classic', seed = 0) {
  return levelPlan(level, set, seed).rows.flatMap((row) => [...row].map((ch) => (ch === '#' ? STEEL : ch === '.' ? 0 : Number(ch))));
}

/** The name of the world's current level. */
export const levelName = (world) => levelPlan(world.level, world.set, world.seed).name;

/** How many levels the world's set has. */
export const levelCount = (world) => SETS[world.set].levels;

export const brickRect = (index) => {
  const row = Math.floor(index / COLS);
  const col = index % COLS;
  return { x: LEFT + col * (BRICK_W + GAP), y: TOP + row * (BRICK_H + GAP), w: BRICK_W, h: BRICK_H };
};

/** Bricks that still have to be broken. */
export const bricksLeft = (world) => world.bricks.reduce((sum, hp) => sum + (hp > 0 ? 1 : 0), 0);

/** Whether breaking brick `index` of `level` drops a power-up, and which: from a hash of the seed. */
export function dropAt(seed, level, index) {
  let h = (seed ^ Math.imul(level * 131 + index + 1, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  const roll = h % 1000;
  if (roll >= 130) return null; // 13% of bricks
  if (roll < 12) return 'life';
  return ['wide', 'multi', 'slow'][roll % 3];
}

/* ---------- a world ---------- */

export function createWorld({ seed = 1, mode = 'normal', powerups = true, level = 0, set = 'classic' } = {}) {
  const world = {
    seed: seed >>> 0,
    set: Object.hasOwn(SETS, set) ? set : 'classic',
    mode,
    powerups,
    level,
    bricks: null,
    lives: MODES[mode].lives,
    score: 0,
    paddle: { x: FIELD_W / 2, w: MODES[mode].paddle },
    balls: [],
    drops: [],
    effects: { wide: 0, slow: 0 },
    hits: 0,
    state: 'serve' // serve | play | levelDone | over | won
  };
  loadLevel(world, level);
  return world;
}

export function loadLevel(world, level) {
  world.level = level;
  world.bricks = Int8Array.from(layout(level, world.set, world.seed));
  world.kinds = Int8Array.from(world.bricks); // starting strength of each brick, for points
  world.drops = [];
  world.effects = { wide: 0, slow: 0 };
  world.hits = 0;
  resetPaddle(world);
  serve(world);
}

function resetPaddle(world) {
  world.paddle = { x: FIELD_W / 2, w: MODES[world.mode].paddle };
}

/** One ball resting on the paddle, waiting for launch(). */
export function serve(world) {
  world.balls = [{ x: world.paddle.x, y: PADDLE_Y - BALL_R, vx: 0, vy: 0, stuck: true, offset: 0 }];
  world.state = 'serve';
}

export function ballSpeed(world) {
  return Math.min(MAX_SPEED, LEVEL_SPEED(world.level) * (1 + Math.min(world.hits, 40) * 0.006)) * MODES[world.mode].speed;
}

/** Sends the resting ball off at a small angle (towards the side the paddle is off-centre). */
export function launch(world) {
  if (world.state !== 'serve') return false;
  const ball = world.balls[0];
  // Towards the middle of the field: off to the right from the centre, inwards from either side.
  const lean = (world.paddle.x - FIELD_W / 2) / (FIELD_W / 2);
  const angle = Math.abs(lean) < 0.1 ? 0.2 : -Math.sign(lean) * Math.max(0.15, Math.abs(lean) * 0.45);
  const speed = ballSpeed(world);
  Object.assign(ball, { stuck: false, vx: speed * Math.sin(angle), vy: -speed * Math.cos(angle) });
  world.state = 'play';
  return true;
}

export function paddleWidth(world) {
  return world.effects.wide > 0 ? Math.round(world.paddle.w * 1.5) : world.paddle.w;
}

/** Moves the paddle's centre to x (kept inside the field); a resting ball goes with it. */
export function movePaddle(world, x) {
  const half = paddleWidth(world) / 2;
  world.paddle.x = Math.max(half, Math.min(FIELD_W - half, x));
  for (const ball of world.balls) if (ball.stuck) ball.x = world.paddle.x + ball.offset;
}

/** The bounce off the paddle: the further from the centre, the wider the angle (up to 60°). */
export function paddleBounce(world, ball) {
  const half = paddleWidth(world) / 2;
  const offset = Math.max(-1, Math.min(1, (ball.x - world.paddle.x) / half));
  const angle = offset * MAX_BOUNCE;
  const speed = ballSpeed(world);
  ball.vx = speed * Math.sin(angle);
  ball.vy = -speed * Math.cos(angle);
  ball.y = PADDLE_Y - BALL_R;
}

/** Circle against rectangle: the push-out normal if they overlap, else null. */
function overlap(ball, rect) {
  const cx = Math.max(rect.x, Math.min(ball.x, rect.x + rect.w));
  const cy = Math.max(rect.y, Math.min(ball.y, rect.y + rect.h));
  const dx = ball.x - cx;
  const dy = ball.y - cy;
  const dist = dx * dx + dy * dy;
  if (dist > BALL_R * BALL_R) return null;
  if (dx === 0 && dy === 0) {
    // The centre is inside: push out the way the ball came from.
    return Math.abs(ball.vx) > Math.abs(ball.vy) ? { nx: -Math.sign(ball.vx), ny: 0 } : { nx: 0, ny: -Math.sign(ball.vy) };
  }
  const length = Math.sqrt(dist);
  return { nx: dx / length, ny: dy / length, depth: BALL_R - length };
}

/** The first brick the ball touches, or -1. */
function touchedBrick(world, ball) {
  const rows = world.bricks.length / COLS;
  const col0 = Math.max(0, Math.floor((ball.x - BALL_R - LEFT) / (BRICK_W + GAP)));
  const col1 = Math.min(COLS - 1, Math.floor((ball.x + BALL_R - LEFT) / (BRICK_W + GAP)));
  const row0 = Math.max(0, Math.floor((ball.y - BALL_R - TOP) / (BRICK_H + GAP)));
  const row1 = Math.min(rows - 1, Math.floor((ball.y + BALL_R - TOP) / (BRICK_H + GAP)));
  for (let row = row0; row <= row1; row += 1) {
    for (let col = col0; col <= col1; col += 1) {
      const index = row * COLS + col;
      if (world.bricks[index] !== 0 && overlap(ball, brickRect(index))) return index;
    }
  }
  return -1;
}

/**
 * Advances the world by `dt` ms. Returns the events of the step, for sounds and messages:
 * [{ type: 'wall' | 'paddle' | 'brick' | 'break' | 'steel' | 'power' | 'lost' | 'life' | 'level' | 'over' | 'won', … }]
 */
export function step(world, dt) {
  const events = [];
  if (world.state !== 'play') return events;
  for (const key of Object.keys(world.effects)) world.effects[key] = Math.max(0, world.effects[key] - dt);
  movePaddle(world, world.paddle.x); // the paddle may have shrunk
  const factor = world.effects.slow > 0 ? 0.7 : 1;
  const travel = ballSpeed(world) * factor * dt;
  const steps = Math.max(1, Math.ceil(travel / 3));
  for (let s = 0; s < steps; s += 1) {
    for (const ball of world.balls) moveBall(world, ball, (dt / steps) * factor, events);
    world.balls = world.balls.filter((ball) => !ball.gone);
    if (world.state !== 'play') break;
  }
  moveDrops(world, dt, events);
  if (world.state === 'play' && !world.balls.length) {
    world.lives -= 1;
    world.drops = [];
    world.effects = { wide: 0, slow: 0 };
    if (world.lives <= 0) {
      world.lives = 0;
      world.state = 'over';
      events.push({ type: 'over' });
    } else {
      events.push({ type: 'lost', lives: world.lives });
      serve(world);
    }
  }
  return events;
}

function moveBall(world, ball, dt, events) {
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  // Walls.
  if (ball.x < BALL_R) {
    ball.x = BALL_R;
    ball.vx = Math.abs(ball.vx);
    events.push({ type: 'wall' });
  } else if (ball.x > FIELD_W - BALL_R) {
    ball.x = FIELD_W - BALL_R;
    ball.vx = -Math.abs(ball.vx);
    events.push({ type: 'wall' });
  }
  if (ball.y < BALL_R) {
    ball.y = BALL_R;
    ball.vy = Math.abs(ball.vy);
    events.push({ type: 'wall' });
  }
  // Paddle: only while falling, and only from above.
  const half = paddleWidth(world) / 2;
  if (ball.vy > 0 && ball.y + BALL_R >= PADDLE_Y && ball.y - ball.vy * dt + BALL_R <= PADDLE_Y + 6 &&
    ball.x >= world.paddle.x - half - BALL_R && ball.x <= world.paddle.x + half + BALL_R) {
    world.hits += 1;
    paddleBounce(world, ball);
    events.push({ type: 'paddle' });
  }
  if (ball.y > FIELD_H + BALL_R) {
    ball.gone = true;
    return;
  }
  // Bricks: one per sub-step, the ball reflected along the contact normal.
  const index = touchedBrick(world, ball);
  if (index < 0) return;
  const contact = overlap(ball, brickRect(index));
  if (Math.abs(contact.nx) >= Math.abs(contact.ny)) {
    ball.vx = Math.abs(ball.vx) * Math.sign(contact.nx || -ball.vx);
  } else {
    ball.vy = Math.abs(ball.vy) * Math.sign(contact.ny || -ball.vy);
  }
  ball.x += contact.nx * (contact.depth ?? 1);
  ball.y += contact.ny * (contact.depth ?? 1);
  hitBrick(world, index, events);
}

function hitBrick(world, index, events) {
  const hp = world.bricks[index];
  if (hp === STEEL) {
    events.push({ type: 'steel', index });
    return;
  }
  world.bricks[index] = hp - 1;
  if (hp > 1) {
    world.score += 5;
    events.push({ type: 'brick', index });
    return;
  }
  const strength = Math.max(1, world.kinds[index]);
  world.score += 10 * strength;
  events.push({ type: 'break', index, strength });
  const power = world.powerups ? dropAt(world.seed, world.level, index) : null;
  if (power) {
    const rect = brickRect(index);
    world.drops.push({ x: rect.x + rect.w / 2, y: rect.y + rect.h / 2, type: power });
  }
  if (!bricksLeft(world)) {
    world.score += LEVEL_BONUS * (world.level + 1);
    world.balls = [];
    world.drops = [];
    if (world.level === levelCount(world) - 1) {
      world.state = 'won';
      events.push({ type: 'won' });
    } else {
      world.state = 'levelDone';
      events.push({ type: 'level' });
    }
  }
}

function moveDrops(world, dt, events) {
  const half = paddleWidth(world) / 2;
  for (const drop of world.drops) {
    drop.y += DROP_SPEED * dt;
    if (drop.y + 8 >= PADDLE_Y && drop.y - 8 <= PADDLE_Y + PADDLE_H && Math.abs(drop.x - world.paddle.x) <= half + 14) {
      drop.taken = true;
      applyPower(world, drop.type);
      events.push({ type: 'power', power: drop.type });
    } else if (drop.y > FIELD_H + 10) drop.taken = true;
  }
  world.drops = world.drops.filter((drop) => !drop.taken);
}

export function applyPower(world, power) {
  world.score += 50;
  if (power === 'wide') world.effects.wide = POWERS.wide.ms;
  else if (power === 'slow') world.effects.slow = POWERS.slow.ms;
  else if (power === 'life') world.lives = Math.min(9, world.lives + 1);
  else if (power === 'multi') {
    const extra = [];
    for (const ball of world.balls.filter((b) => !b.stuck).slice(0, 3)) {
      for (const turn of [-0.35, 0.35]) {
        const cos = Math.cos(turn);
        const sin = Math.sin(turn);
        extra.push({ x: ball.x, y: ball.y, vx: ball.vx * cos - ball.vy * sin, vy: ball.vx * sin + ball.vy * cos, stuck: false, offset: 0 });
      }
    }
    for (const ball of extra) if (ball.vy > -0.05) ball.vy = -Math.abs(ball.vy) - 0.1; // never sideways or down
    world.balls.push(...extra);
  }
}

/** Advances from a cleared level to the next. */
export function nextLevel(world) {
  if (world.state !== 'levelDone') return false;
  loadLevel(world, world.level + 1);
  return true;
}

/* ---------- saving (between serves: the bricks, the score and the lives) ---------- */

export function serialize(world) {
  return {
    seed: world.seed,
    set: world.set,
    mode: world.mode,
    powerups: world.powerups,
    level: world.level,
    bricks: Array.from(world.bricks, (hp) => (hp === STEEL ? '#' : String(hp))).join(''),
    lives: world.lives,
    score: world.score,
    state: world.state === 'levelDone' ? 'levelDone' : 'serve'
  };
}

export function deserialize(data) {
  if (!data || typeof data !== 'object') return null;
  const { seed, mode, powerups, level, bricks, lives, score, state, set = 'classic' } = data; // saves from 1.0 have no set
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff || !MODES[mode] || typeof powerups !== 'boolean') return null;
  if (!Object.hasOwn(SETS, set)) return null;
  if (!Number.isInteger(level) || level < 0 || level >= SETS[set].levels || !Number.isInteger(lives) || lives < 1 || lives > 9) return null;
  if (!Number.isInteger(score) || score < 0 || (state !== 'serve' && state !== 'levelDone')) return null;
  const original = layout(level, set, seed);
  if (typeof bricks !== 'string' || bricks.length !== original.length) return null;
  const hp = [...bricks].map((ch) => (ch === '#' ? STEEL : Number(ch)));
  // Steel stays where the layout has it; other bricks can only have lost strength.
  if (hp.some((value, i) => (original[i] === STEEL ? value !== STEEL : !(value >= 0 && value <= original[i])))) return null;
  const world = createWorld({ seed, mode, powerups, level, set });
  world.bricks = Int8Array.from(hp);
  world.lives = lives;
  world.score = score;
  if (state === 'levelDone') {
    world.balls = [];
    world.state = 'levelDone';
  } else if (!bricksLeft(world)) return null;
  return world;
}
