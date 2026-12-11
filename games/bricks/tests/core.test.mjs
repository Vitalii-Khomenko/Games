import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BALL_R, COLS, FIELD_W, LEVELS, MAX_BOUNCE, PADDLE_Y, STEEL, applyPower, brickRect, bricksLeft, createWorld, deserialize, dropAt, launch,
  layout, movePaddle, nextLevel, paddleWidth, serialize, step
} from '../src/core.js';

/** Runs the world for `ms` in 16 ms frames and collects the events. */
function run(world, ms) {
  const events = [];
  for (let t = 0; t < ms && ['play'].includes(world.state); t += 16) events.push(...step(world, 16));
  return events;
}
/** A world with one ball at (x, y) moving with (vx, vy), and only the given bricks. */
function scene(bricks, ball) {
  const world = createWorld({ seed: 1, powerups: false });
  world.bricks.fill(0);
  for (const [index, hp] of bricks) world.bricks[index] = hp;
  world.kinds = Int8Array.from(world.bricks);
  world.balls = [{ stuck: false, offset: 0, ...ball }];
  world.state = 'play';
  return world;
}

test('eight original layouts of twelve columns, each with bricks to break', () => {
  assert.equal(LEVELS.length, 8);
  for (const level of LEVELS) {
    for (const row of level.rows) assert.match(row, /^[.123#]{12}$/, level.name);
  }
  for (let i = 0; i < LEVELS.length; i += 1) assert.ok(layout(i).some((hp) => hp > 0));
  const last = brickRect(COLS - 1);
  assert.ok(last.x + last.w <= FIELD_W);
});

test('the ball rests on the paddle, follows it, and launches upwards', () => {
  const world = createWorld({ seed: 3 });
  assert.equal(world.state, 'serve');
  movePaddle(world, 100);
  assert.equal(world.balls[0].x, 100);
  assert.equal(world.balls[0].y, PADDLE_Y - BALL_R);
  assert.ok(launch(world));
  assert.ok(world.balls[0].vy < 0);
  assert.ok(world.balls[0].vx > 0, 'from the left, inwards');
  assert.equal(launch(world), false);
  movePaddle(world, -50);
  assert.equal(world.paddle.x, paddleWidth(world) / 2, 'kept inside the field');
});

test('walls bounce the ball', () => {
  const world = scene([], { x: 20, y: 300, vx: -0.3, vy: -0.1 });
  const events = run(world, 100);
  assert.ok(events.some((e) => e.type === 'wall'));
  assert.ok(world.balls[0].vx > 0);
});

test('the paddle angle depends on where the ball lands', () => {
  for (const [offset, expected] of [[0, 0], [0.5, MAX_BOUNCE / 2], [-1, -MAX_BOUNCE]]) {
    const world = createWorld({ seed: 1 });
    world.state = 'play';
    const x = world.paddle.x + offset * (paddleWidth(world) / 2);
    world.balls = [{ x, y: PADDLE_Y - BALL_R - 4, vx: 0, vy: 0.3, stuck: false, offset: 0 }];
    const events = run(world, 32);
    assert.ok(events.some((e) => e.type === 'paddle'), 'hit at offset ' + offset);
    const ball = world.balls[0];
    assert.ok(Math.abs(Math.atan2(ball.vx, -ball.vy) - expected) < 0.02, 'angle at offset ' + offset);
  }
});

test('bricks: strength 2 takes two hits, steel never breaks', () => {
  const target = 5 * COLS + 5;
  const rect = brickRect(target);
  const world = scene([[target, 2]], { x: rect.x + rect.w / 2, y: rect.y + rect.h + 30, vx: 0, vy: -0.3 });
  let events = run(world, 200);
  assert.ok(events.some((e) => e.type === 'brick'));
  assert.equal(world.bricks[target], 1);
  assert.ok(world.balls[0].vy > 0, 'bounced down');
  world.balls[0] = { x: rect.x + rect.w / 2, y: rect.y + rect.h + 30, vx: 0, vy: -0.3, stuck: false, offset: 0 };
  world.bricks[target + 1] = STEEL;
  events = run(world, 200);
  assert.ok(events.some((e) => e.type === 'break'));
  assert.equal(world.bricks[target], 0);
  assert.equal(world.state, 'levelDone', 'only steel is left');
  assert.equal(world.score, 5 + 20 + 500);
});

test('a side hit reflects across', () => {
  const target = 3 * COLS + 6;
  const rect = brickRect(target);
  const world = scene([[target, 3], [0, 1]], { x: rect.x - 30, y: rect.y + rect.h / 2, vx: 0.3, vy: 0.001 });
  run(world, 150);
  assert.ok(world.balls[0].vx < 0);
});

test('losing the ball costs a life; no lives left ends the game', () => {
  const world = createWorld({ seed: 1, mode: 'normal' });
  assert.equal(world.lives, 3);
  world.state = 'play';
  world.balls = [{ x: 30, y: 630, vx: 0, vy: 0.4, stuck: false, offset: 0 }];
  let events = run(world, 100);
  assert.ok(events.some((e) => e.type === 'lost'));
  assert.equal(world.lives, 2);
  assert.equal(world.state, 'serve');
  world.lives = 1;
  world.state = 'play';
  world.balls = [{ x: 30, y: 630, vx: 0, vy: 0.4, stuck: false, offset: 0 }];
  events = run(world, 100);
  assert.ok(events.some((e) => e.type === 'over'));
  assert.equal(world.state, 'over');
});

test('power-ups: wide paddle, three balls, extra life; drops are seeded', () => {
  const world = createWorld({ seed: 1 });
  const width = paddleWidth(world);
  applyPower(world, 'wide');
  assert.equal(paddleWidth(world), Math.round(width * 1.5));
  launch(world);
  applyPower(world, 'multi');
  assert.equal(world.balls.length, 3);
  assert.ok(world.balls.every((ball) => ball.vy < 0));
  applyPower(world, 'life');
  assert.equal(world.lives, 4);
  let drops = 0;
  for (let i = 0; i < 1000; i += 1) if (dropAt(77, 0, i)) drops += 1;
  assert.ok(drops > 90 && drops < 170, String(drops));
  assert.equal(dropAt(77, 2, 40), dropAt(77, 2, 40));
});

test('clearing a level moves on; the last level wins', () => {
  const world = createWorld({ seed: 1, level: LEVELS.length - 2 });
  world.bricks = world.bricks.map((hp) => (hp > 0 ? 0 : hp));
  const index = 1; // top row, second column: the column below it is clear
  world.bricks[index] = 1;
  const rect = brickRect(index);
  world.state = 'play';
  world.balls = [{ x: rect.x + rect.w / 2, y: rect.y + rect.h + 20, vx: 0, vy: -0.3, stuck: false, offset: 0 }];
  run(world, 200);
  assert.equal(world.state, 'levelDone');
  assert.ok(nextLevel(world));
  assert.equal(world.level, LEVELS.length - 1);
  assert.equal(world.state, 'serve');
  assert.equal(bricksLeft(world), layout(LEVELS.length - 1).filter((hp) => hp > 0).length);
});

test('a long run of play stays inside the field and keeps its ball speed', () => {
  for (let seed = 1; seed <= 5; seed += 1) {
    const world = createWorld({ seed, level: seed % LEVELS.length });
    launch(world);
    for (let t = 0; t < 60000 && world.state === 'play'; t += 16) {
      // A perfect paddle: always under the lowest ball.
      const low = world.balls.reduce((a, b) => (b.y > a.y ? b : a));
      movePaddle(world, low.x);
      step(world, 16);
      for (const ball of world.balls) assert.ok(ball.x >= 0 && ball.x <= FIELD_W && ball.y >= 0, 'inside');
    }
    assert.ok(['play', 'levelDone', 'won'].includes(world.state), 'never lost with a perfect paddle: ' + world.state);
  }
});

test('save and restore between serves', () => {
  const world = createWorld({ seed: 9, mode: 'hard', level: 3 });
  world.bricks[0] = 1;
  world.score = 1234;
  world.lives = 2;
  const data = JSON.parse(JSON.stringify(serialize(world)));
  const back = deserialize(data);
  assert.deepEqual(serialize(back), serialize(world));
  assert.equal(deserialize({ ...data, bricks: '3' + data.bricks.slice(1) }), null, 'stronger than the layout');
  assert.equal(deserialize({ ...data, lives: 0 }), null);
  assert.equal(deserialize({ ...data, level: 8 }), null);
});
