import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BONUS_EVERY, BONUS_TICKS, GRID, LEVELS, MIN_LENGTH, START_LENGTH, WALL_PENALTY, WALL_SHRINK, createGame, nextCell, nextLevel, restoreGame, step,
  tickMs, turn
} from '../src/core.js';

const at = (x, y) => y * GRID + x;

test('every maze is connected, and the snake starts clear of the walls', () => {
  for (const [index, level] of LEVELS.entries()) {
    const walls = new Set(level.walls);
    const game = createGame({ level: index });
    assert.equal(game.snake.length, START_LENGTH);
    assert.ok(game.snake.every((c) => !walls.has(c)), level.name);
    assert.ok(game.food >= 0 && !walls.has(game.food) && !game.snake.includes(game.food));
    const free = [...Array(GRID * GRID).keys()].filter((c) => !walls.has(c));
    const seen = new Set([free[0]]);
    const stack = [free[0]];
    while (stack.length) {
      const c = stack.pop();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        let x = (c % GRID) + dx;
        let y = Math.floor(c / GRID) + dy;
        if (level.wrap) [x, y] = [(x + GRID) % GRID, (y + GRID) % GRID];
        if (x < 0 || y < 0 || x >= GRID || y >= GRID) continue;
        if (!walls.has(at(x, y)) && !seen.has(at(x, y))) {
          seen.add(at(x, y));
          stack.push(at(x, y));
        }
      }
    }
    assert.equal(seen.size, free.length, level.name + ' is connected');
  }
});

test('turns: no reversing, at most two queued', () => {
  const game = createGame();
  assert.equal(game.dir, 'right');
  assert.equal(turn(game, 'left'), false, 'no U-turn');
  assert.equal(turn(game, 'right'), false, 'already going that way');
  assert.equal(turn(game, 'up'), true);
  assert.equal(turn(game, 'down'), false, 'reverse of the queued turn');
  assert.equal(turn(game, 'left'), true);
  assert.equal(turn(game, 'down'), false, 'queue full');
  step(game);
  assert.equal(game.dir, 'up');
  step(game);
  assert.equal(game.dir, 'left');
});

test('moving, eating and growing', () => {
  const game = createGame({ seed: 5 });
  const head = game.snake[0];
  game.food = head + 1; // right in front
  const events = step(game);
  assert.deepEqual(events.map((e) => e.type), ['apple']);
  assert.equal(game.snake[0], head + 1);
  assert.equal(game.snake.length, START_LENGTH, 'grows on the next tick');
  step(game);
  assert.equal(game.snake.length, START_LENGTH + 1);
  assert.equal(game.eaten, 1);
  assert.equal(game.score, 20, '10 × normal speed');
  assert.ok(game.food >= 0 && !game.snake.includes(game.food));
});

test('a wall hit costs points and length, and the snake turns away', () => {
  const box = createGame({ level: 1, speed: 'fast' });
  box.snake = [at(18, 10), at(17, 10), at(16, 10), at(15, 10), at(14, 10), at(13, 10)];
  box.food = at(3, 3);
  box.score = 100;
  assert.equal(nextCell(box), at(19, 10));
  assert.deepEqual(step(box), [{ type: 'bump', lost: WALL_PENALTY * 3, shrink: WALL_SHRINK, turned: 'side' }]);
  assert.equal(box.score, 100 - WALL_PENALTY * 3);
  assert.equal(box.snake.length, 6 - WALL_SHRINK);
  assert.equal(box.lives, 3, 'no life lost');
  assert.ok(['up', 'down'].includes(box.dir));
  assert.deepEqual(step(box), [], 'and goes on');

  // In a corner it turns to the open side; points never go below zero.
  const corner = createGame({ level: 1 });
  corner.snake = [at(18, 1), at(17, 1), at(16, 1), at(15, 1)];
  corner.food = at(3, 3);
  assert.equal(step(corner)[0].lost, 0);
  assert.equal(corner.dir, 'down');

  // Shut in by a wall and its own body: it turns round, the tail end leading.
  const coiled = createGame({ level: 1 });
  coiled.snake = [[18, 1], [17, 1], [17, 2], [18, 2], [18, 3], [17, 3], [16, 3], [15, 3]].map(([x, y]) => at(x, y));
  coiled.food = at(3, 10);
  const events = step(coiled);
  assert.equal(events[0].turned, 'round');
  assert.equal(coiled.snake.length, 6);
  assert.equal(coiled.snake[0], at(17, 3), 'the old tail end leads');
  assert.equal(coiled.dir, 'left');
  assert.deepEqual(step(coiled), []);
  assert.equal(coiled.snake[0], at(16, 3));
});

test('a hit that would leave the snake too short costs a life; biting yourself does too', () => {
  const box = createGame({ level: 1 });
  box.snake = [at(18, 10), at(17, 10), at(16, 10)];
  box.food = at(3, 3);
  assert.ok(box.snake.length - WALL_SHRINK < MIN_LENGTH);
  assert.deepEqual(step(box), [{ type: 'crash', what: 'wall' }]);
  assert.equal(box.lives, 2);
  assert.equal(box.snake[0], at(...LEVELS[1].start.slice(0, 2)), 'back at the start');

  const open = createGame({ level: 0 });
  open.snake = [at(19, 4), at(18, 4), at(17, 4), at(16, 4)];
  open.food = at(3, 3);
  step(open);
  assert.equal(open.snake[0], at(0, 4), 'wrapped to the left edge');

  const coil = createGame({ level: 0, mode: 'endless' });
  coil.snake = [at(5, 5), at(6, 5), at(6, 6), at(5, 6), at(4, 6), at(4, 5)];
  coil.dir = 'down';
  coil.food = at(15, 15);
  assert.deepEqual(step(coil), [{ type: 'over', what: 'self' }], 'endless has one life');
  assert.equal(coil.over, true);
});

test('the head may take the cell the tail leaves', () => {
  const game = createGame({ level: 0 });
  game.snake = [at(5, 5), at(6, 5), at(6, 6), at(5, 6)];
  game.dir = 'down';
  game.food = at(15, 15);
  assert.deepEqual(step(game), []);
  assert.equal(game.snake[0], at(5, 6));
});

test('golden apples after every fifth apple, for a limited time', () => {
  const game = createGame({ level: 0, mode: 'endless', seed: 9 });
  for (let k = 0; k < BONUS_EVERY; k += 1) {
    game.food = nextCell(game);
    step(game);
  }
  assert.ok(game.bonus, 'a golden apple');
  game.bonus.cell = at(0, 0);
  game.snake = [at(10, 10), at(9, 10), at(8, 10), at(7, 10)];
  game.food = at(0, 19);
  game.grow = 0;
  let gone = false;
  for (let k = 0; k < BONUS_TICKS && !gone; k += 1) {
    if (k % 6 === 0) turn(game, k % 12 === 0 ? 'down' : 'right');
    if (k % 6 === 3) turn(game, k % 12 === 3 ? 'left' : 'up');
    gone = step(game).some((e) => e.type === 'bonusGone');
  }
  assert.ok(gone, 'it runs out');
});

test('clearing a level, the next maze, the last one', () => {
  const game = createGame({ level: 6, seed: 2 });
  game.eaten = LEVELS[6].goal - 1;
  game.food = nextCell(game);
  assert.deepEqual(step(game).map((e) => e.type), ['apple', 'level']);
  assert.equal(game.cleared, true);
  nextLevel(game);
  assert.equal(game.level, 7);
  assert.equal(game.eaten, 0);
  assert.equal(game.snake.length, START_LENGTH);
  game.eaten = LEVELS[7].goal - 1;
  game.food = nextCell(game);
  assert.deepEqual(step(game).map((e) => e.type), ['apple', 'won']);
  assert.equal(game.over, true);
});

test('speed rises with apples, within limits', () => {
  const game = createGame({ speed: 'fast' });
  const start = tickMs(game);
  game.eaten = 10;
  assert.ok(tickMs(game) < start);
  game.eaten = 1000;
  assert.equal(tickMs(game), Math.round(90 * 0.6));
});

test('saved games are checked', () => {
  const game = createGame({ level: 3, seed: 4 });
  step(game);
  assert.deepEqual(restoreGame(JSON.parse(JSON.stringify(game))).snake, game.snake);
  assert.equal(restoreGame({ ...game, level: 99 }), null);
  assert.equal(restoreGame({ ...game, snake: [game.snake[0], game.snake[0]] }), null);
  assert.equal(restoreGame({ ...game, snake: [LEVELS[3].walls[0], game.snake[0]] }), null, 'inside a wall');
  assert.equal(restoreGame({ ...game, lives: 9 }), null);
  assert.equal(restoreGame(null), null);
});
