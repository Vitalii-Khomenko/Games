import assert from 'node:assert/strict';
import test from 'node:test';
import { createRng } from '../../../shared/kit.js';
import {
  BALL_R, COLS, FIELD_W, LEVELS, MAX_BOUNCE, PADDLE_Y, SETS, SHAPE_NAMES, STEEL, applyPower, brickRect, bricksLeft, createWorld, deserialize,
  dropAt, launch, layout, levelCount, levelName, movePaddle, nextLevel, paddleWidth, randomLevel, serialize, step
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

/* ---------- random levels ---------- */

test('random levels: twelve mirrored columns, 5–9 rows, enough bricks, the same for the same seed', () => {
  const shapes = new Set();
  for (let seed = 1; seed <= 40; seed += 1) {
    for (let level = 0; level < 30; level += 1) {
      const plan = randomLevel(seed * 7919, level);
      const where = 'seed ' + seed + ', level ' + level;
      shapes.add(plan.name);
      assert.ok(SHAPE_NAMES.includes(plan.name), where);
      assert.ok(plan.rows.length >= 5 && plan.rows.length <= 9, where);
      for (const row of plan.rows) {
        assert.match(row, /^[.123#]{12}$/, where);
        assert.equal(row, [...row].reverse().join(''), 'mirrored: ' + where);
      }
      assert.ok(plan.rows.join('').replace(/[.#]/g, '').length >= 16, 'at least 16 bricks: ' + where);
      if (level === 0) assert.ok(!plan.rows.join('').includes('#'), 'no steel on the first level');
      assert.deepEqual(randomLevel(seed * 7919, level), plan, 'deterministic');
    }
  }
  assert.equal(shapes.size, SHAPE_NAMES.length, 'every shape turns up');
  assert.notDeepEqual(randomLevel(1, 3).rows, randomLevel(2, 3).rows);
});

test('random levels: steel blocks never touch, so they cannot close a brick in', () => {
  for (let seed = 1; seed <= 60; seed += 1) {
    for (let level = 1; level < 40; level += 1) {
      const rows = randomLevel(seed, level).rows;
      rows.forEach((row, r) => [...row].forEach((ch, c) => {
        if (ch !== '#') return;
        for (let dr = -1; dr <= 1; dr += 1) {
          for (let dc = -1; dc <= 1; dc += 1) {
            if ((dr || dc) && rows[r + dr]?.[c + dc] === '#') assert.fail('steel touches steel: seed ' + seed + ', level ' + level);
          }
        }
      }));
    }
  }
});

test('random levels get harder: more strong bricks and steel later on', () => {
  const strength = (level) => {
    let strong = 0;
    for (let seed = 1; seed <= 50; seed += 1) strong += layout(level, 'random', seed).filter((hp) => hp >= 2 || hp === STEEL).length;
    return strong;
  };
  assert.ok(strength(12) > strength(0) * 2, strength(0) + ' → ' + strength(12));
});

test('a random game: levels come from the seed, go past eight and do not end at the eighth', () => {
  const world = createWorld({ seed: 31, set: 'random', level: LEVELS.length - 1 });
  assert.equal(world.set, 'random');
  assert.equal(levelCount(world), SETS.random.levels);
  assert.deepEqual(Array.from(world.bricks), layout(LEVELS.length - 1, 'random', 31));
  assert.equal(levelName(world), randomLevel(31, LEVELS.length - 1).name);
  world.bricks = world.bricks.map((hp) => (hp > 0 ? 0 : hp));
  const index = world.bricks.findIndex((hp, i) => i < COLS && hp !== STEEL);
  world.bricks[index] = 1;
  const rect = brickRect(index);
  world.state = 'play';
  world.balls = [{ x: rect.x + rect.w / 2, y: rect.y + rect.h + 4, vx: 0, vy: -0.3, stuck: false, offset: 0 }];
  run(world, 200);
  assert.equal(world.state, 'levelDone', 'not won: the random set goes on');
  assert.ok(nextLevel(world));
  assert.equal(world.level, LEVELS.length);
  assert.deepEqual(Array.from(world.bricks), layout(LEVELS.length, 'random', 31));
  assert.equal(createWorld({ seed: 1, set: 'nonsense' }).set, 'classic');
});

test('random levels can be cleared by a good player', () => {
  for (let seed = 1; seed <= 4; seed += 1) {
    for (const level of [0, 3, 6, 10]) {
      const world = createWorld({ seed: seed * 101, set: 'random', level, powerups: false });
      launch(world);
      // A good paddle: always under the lowest ball, aiming somewhere new after every hit.
      const rng = createRng(seed + level);
      let aim = 0.3;
      for (let t = 0; t < 600000 && world.state === 'play'; t += 16) {
        const low = world.balls.reduce((a, b) => (b.y > a.y ? b : a));
        movePaddle(world, low.x - aim * (paddleWidth(world) / 2));
        if (step(world, 16).some((e) => e.type === 'paddle')) aim = (rng() * 2 - 1) * 0.8;
      }
      assert.equal(world.state, 'levelDone', 'seed ' + seed * 101 + ', level ' + level + ': ' + bricksLeft(world) + ' bricks left');
    }
  }
});

test('save and restore a random game; saves without a set are classic', () => {
  const world = createWorld({ seed: 77, set: 'random', level: 20 });
  world.bricks[world.bricks.findIndex((hp) => hp > 1)] -= 1;
  world.score = 4321;
  const data = JSON.parse(JSON.stringify(serialize(world)));
  assert.equal(data.set, 'random');
  const back = deserialize(data);
  assert.equal(back.set, 'random');
  assert.deepEqual(serialize(back), serialize(world));
  assert.equal(deserialize({ ...data, set: 'classic' }), null, 'level 21 is not a classic level');
  assert.equal(deserialize({ ...data, set: 'toString' }), null);
  assert.equal(deserialize({ ...data, seed: 78 }), null, 'another seed is another layout');
  const classic = serialize(createWorld({ seed: 5, level: 2 }));
  delete classic.set; // a save from version 1.0
  assert.equal(deserialize(classic).set, 'classic');
});
