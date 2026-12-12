import assert from 'node:assert/strict';
import test from 'node:test';
import { createRng } from '../../../shared/kit.js';
import {
  LEVELS, chordTargets, createGame, deduce, deserialize, hint, layMines, minesLeft, neighbours, numbers, placeMines, reveal, safeLeft,
  serialize, solvable, toggleFlag
} from '../src/core.js';

const count = (array) => array.reduce((sum, value) => sum + (value ? 1 : 0), 0);
const total = (level) => LEVELS[level].cols * LEVELS[level].rows;

/** Plays a game to the end with hints only: open what is safe, flag what is a mine. */
function playByHints(game) {
  for (let steps = 0; steps < 2000 && game.state === 'play'; steps += 1) {
    const found = hint(game);
    if (!found) return false;
    if (found.type === 'safe') reveal(game, found.index);
    else toggleFlag(game, found.index);
  }
  return game.state === 'won';
}

test('levels fit a phone: at most 12 columns, about one cell in five a mine', () => {
  for (const [name, level] of Object.entries(LEVELS)) {
    assert.ok(level.cols <= 12 && level.rows >= level.cols, name);
    const density = level.mines / (level.cols * level.rows);
    assert.ok(density > 0.1 && density < 0.22, name + ' ' + density);
  }
});

test('neighbours: eight inside, three in a corner, five on an edge', () => {
  assert.equal(neighbours('easy', 40).length, 8);
  assert.deepEqual(neighbours('easy', 0).sort((a, b) => a - b), [1, 9, 10]);
  assert.equal(neighbours('easy', 4).length, 5);
  assert.equal(neighbours('hard', total('hard') - 1).length, 3);
});

test('mines: the right number, seeded, never on the first cell or around it', () => {
  for (const level of Object.keys(LEVELS)) {
    for (const first of [0, 13, total(level) - 1]) {
      const mines = placeMines(level, 77, first);
      assert.equal(count(mines), LEVELS[level].mines);
      for (const cell of [first, ...neighbours(level, first)]) assert.equal(mines[cell], 0);
      assert.deepEqual(placeMines(level, 77, first), mines);
    }
  }
  assert.notDeepEqual(placeMines('easy', 1, 40), placeMines('easy', 2, 40));
});

test('numbers count the mines around each cell', () => {
  const mines = new Uint8Array(81);
  mines[0] = 1;
  mines[2] = 1;
  const nums = numbers('easy', mines);
  assert.equal(nums[0], -1);
  assert.equal(nums[1], 2);
  assert.equal(nums[10], 2);
  assert.equal(nums[40], 0);
});

test('No guessing: logic alone clears every board, from any first tap', () => {
  const rng = createRng(5);
  for (const level of Object.keys(LEVELS)) {
    for (let seed = 1; seed <= 12; seed += 1) {
      const first = Math.floor(rng() * total(level));
      const mines = layMines(level, seed * 1000 + 7, first, true);
      assert.equal(count(mines), LEVELS[level].mines);
      assert.equal(mines[first], 0);
      assert.ok(solvable(level, mines, first), level + ' seed ' + seed);
    }
  }
});

test('deductions are sound: a cell called safe is never a mine, a cell called a mine always is', () => {
  const rng = createRng(11);
  for (let round = 0; round < 60; round += 1) {
    const level = ['easy', 'medium', 'hard'][round % 3];
    const first = Math.floor(rng() * total(level));
    const mines = placeMines(level, round + 1, first);
    const game = createGame({ level, seed: round + 1, noGuess: false });
    reveal(game, first);
    game.mines = mines; // the test owns the layout
    game.nums = numbers(level, mines);
    const known = new Uint8Array(mines.length);
    for (let i = 0; i < 40; i += 1) {
      const { safe, mine } = deduce(level, game.nums, game.open, known);
      for (const n of safe) assert.equal(mines[n], 0, 'safe cell is a mine');
      for (const n of mine) assert.equal(mines[n], 1, 'mine cell is safe');
      if (!safe.length && !mine.length) break;
      for (const n of mine) known[n] = 1;
      for (const n of safe) if (!game.open[n]) reveal(game, n);
    }
  }
});

test('the first tap opens an area; numbers chord when their flags are placed', () => {
  const game = createGame({ level: 'easy', seed: 42 });
  assert.equal(game.state, 'ready');
  const { opened, boom } = reveal(game, 40);
  assert.equal(boom, -1);
  assert.equal(game.state, 'play');
  assert.ok(opened.length >= 9, 'the first cell has no mine around it, so it floods');
  // Find an open number with a closed neighbour, flag its mines and chord.
  const index = game.open.findIndex((value, i) => value && game.nums[i] > 0 && neighbours('easy', i).some((n) => !game.open[n] && !game.mines[n]));
  if (index >= 0) {
    assert.deepEqual(chordTargets(game, index), [], 'no chord before the flags');
    for (const n of neighbours('easy', index)) if (game.mines[n]) toggleFlag(game, n);
    const targets = chordTargets(game, index);
    assert.ok(targets.length > 0);
    reveal(game, index);
    for (const n of targets) assert.equal(game.open[n], 1);
  }
});

test('flags: only on closed cells, they block opening, and they count down the mines', () => {
  const game = createGame({ level: 'easy', seed: 3 });
  reveal(game, 40);
  const closed = game.open.findIndex((value) => !value);
  assert.ok(toggleFlag(game, closed));
  assert.equal(minesLeft(game), 9);
  assert.deepEqual(reveal(game, closed).opened, [], 'a flag blocks opening');
  assert.equal(toggleFlag(game, 40), false, 'not on an open cell');
  toggleFlag(game, closed);
  assert.equal(minesLeft(game), 10);
});

test('opening a mine loses; opening every safe cell wins and flags every mine', () => {
  const lost = createGame({ level: 'easy', seed: 8 });
  reveal(lost, 40);
  const mine = lost.mines.indexOf(1);
  assert.equal(reveal(lost, mine).boom, mine);
  assert.equal(lost.state, 'lost');
  assert.deepEqual(reveal(lost, 0).opened, [], 'nothing happens after the end');

  const won = createGame({ level: 'easy', seed: 8 });
  reveal(won, 40);
  for (let i = 0; i < total('easy'); i += 1) if (!won.mines[i] && !won.open[i]) reveal(won, i);
  assert.equal(won.state, 'won');
  assert.equal(safeLeft(won), 0);
  assert.equal(minesLeft(won), 0);
});

test('hints alone win every No-guessing game; a wrong flag is pointed out first', () => {
  for (const level of Object.keys(LEVELS)) {
    for (let seed = 1; seed <= 6; seed += 1) {
      const game = createGame({ level, seed: seed * 31 });
      reveal(game, Math.floor(total(level) / 2) + seed);
      assert.ok(playByHints(game), level + ' seed ' + seed);
    }
  }
  const game = createGame({ level: 'easy', seed: 5 });
  reveal(game, 40);
  const safe = game.mines.findIndex((mine, i) => !mine && !game.open[i]);
  toggleFlag(game, safe);
  assert.deepEqual(hint(game), { type: 'wrongFlag', index: safe });
});

test('save and restore, and broken saves are refused', () => {
  const game = createGame({ level: 'medium', seed: 99 });
  reveal(game, 70);
  toggleFlag(game, game.open.findIndex((value) => !value));
  const data = JSON.parse(JSON.stringify(serialize(game)));
  const back = deserialize(data);
  assert.deepEqual(serialize(back), data);
  assert.deepEqual(Array.from(back.mines), Array.from(game.mines));
  assert.equal(deserialize({ ...data, level: 'giant' }), null);
  assert.equal(deserialize({ ...data, open: data.open.slice(1) }), null);
  assert.equal(deserialize({ ...data, state: 'won' }), null, 'not all safe cells are open');
  const mine = game.mines.indexOf(1);
  const withMine = [...data.open];
  withMine[mine] = '1';
  assert.equal(deserialize({ ...data, open: withMine.join('') }), null, 'an open mine without a loss');
  assert.equal(deserialize({ ...data, state: 'lost', boom: mine, open: withMine.join('') }).state, 'lost');
  const ready = serialize(createGame({ level: 'easy', seed: 4 }));
  assert.equal(deserialize(ready).state, 'ready');
});
