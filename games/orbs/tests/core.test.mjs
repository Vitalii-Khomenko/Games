import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CELLS, SIZE, adjacent, colorAt, createGame, deserialize, findLines, linePoints, serialize, swap, swapMakesLine, validMoves
} from '../src/core.js';

/** A board from 8 strings of digits (top row first). */
const boardOf = (rows) => Int8Array.from(rows.join(''), Number);
/** A game whose board is given; ids fresh, colour sequence from seed 1. */
function gameWith(rows, colors = 5) {
  const game = createGame(1, colors);
  game.board = boardOf(rows);
  return game;
}
// A checkerboard-like base with no lines and (almost) no moves, to edit.
const BASE = ['01230123', '23012301', '01230123', '23012301', '01230123', '23012301', '01230123', '23012301'];

test('new boards have no line, at least one move, and every colour', () => {
  for (let seed = 1; seed <= 50; seed += 1) {
    for (const colors of [5, 6, 7]) {
      const game = createGame(seed, colors);
      assert.equal(findLines(game.board).length, 0);
      assert.ok(validMoves(game.board).length > 0);
      assert.ok(game.board.every((color) => color >= 0 && color < colors));
    }
  }
  assert.notDeepEqual(createGame(1).board, createGame(2).board);
  assert.deepEqual(createGame(7).board, createGame(7).board);
});

test('colour sequence is spread over all colours', () => {
  const counts = [0, 0, 0, 0, 0];
  for (let n = 0; n < 5000; n += 1) counts[colorAt(99, n, 5)] += 1;
  assert.ok(counts.every((count) => count > 850 && count < 1150), counts.join());
});

test('lines: rows and columns of three or more', () => {
  const rows = [...BASE];
  rows[0] = '44430123';
  rows[1] = '23012304';
  const lines = findLines(boardOf(rows));
  assert.deepEqual(lines.map((line) => [line.cells, line.length]), [[[0, 1, 2], 3]]);
  assert.equal(linePoints(3), 15);
  assert.equal(linePoints(4), 30);
  assert.equal(linePoints(5), 50);
});

test('a swap is allowed only if it makes a line at once', () => {
  const rows = [...BASE];
  rows[0] = '44140123'; // swapping c8 (1) with d8 (4) makes 4 4 4 in the top row
  const game = gameWith(rows);
  assert.ok(adjacent(2, 3));
  assert.equal(adjacent(7, 8), false, 'not across rows');
  assert.equal(swapMakesLine(game.board, 2, 3), true);
  assert.equal(swapMakesLine(game.board, 4, 5), false);
  assert.equal(swapMakesLine(game.board, 0, 9), false, 'not diagonal');
  const before = Array.from(game.board);
  assert.equal(swap(game, 4, 5), null);
  assert.deepEqual(Array.from(game.board), before, 'a refused swap changes nothing');
  assert.equal(game.moves, 0);
});

test('a swap clears the line, orbs fall, new ones come from above, points are scored', () => {
  const rows = [...BASE];
  rows[0] = '44140123';
  const game = gameWith(rows);
  const idBelow = game.ids[SIZE + 4]; // e7: column e loses nothing, so its orbs stay put
  const result = swap(game, 2, 3);
  assert.ok(result);
  assert.equal(result.waves[0].cleared.length, 3);
  assert.equal(result.waves[0].points, 15);
  assert.equal(result.waves[0].born.length, 3);
  assert.ok(result.points >= 15);
  assert.equal(game.score, result.points);
  assert.equal(game.moves, 1);
  assert.equal(game.ids[SIZE + 4], idBelow);
  assert.equal(findLines(game.board).length, 0, 'the board is still at the end');
});

test('a longer line scores more; cascades multiply', () => {
  const rows = [...BASE];
  // 4 4 _ 4 4 in the top row and a 4 below the gap: swapping it up makes a line of five.
  rows[0] = '44244123';
  rows[1] = '23412301';
  const game = gameWith(rows);
  const result = swap(game, 2, 10);
  assert.ok(result);
  assert.equal(result.waves[0].lines[0].length, 5);
  assert.equal(result.waves[0].points, 50);
  result.waves.forEach((wave, i) => assert.equal(wave.chain, i + 1));
});

test('the game ends when no move is left', () => {
  assert.equal(validMoves(boardOf(BASE)).length, 0);
  const data = serialize(createGame(3, 5));
  const stuck = deserialize({ ...data, board: BASE.join('') });
  assert.equal(stuck.over, true);
  assert.equal(swap(stuck, 0, 1), null);
});

test('random play: the board is always full, still, and scores add up', () => {
  for (let seed = 1; seed <= 10; seed += 1) {
    const game = createGame(seed, 5);
    let points = 0;
    for (let turn = 0; turn < 200 && !game.over; turn += 1) {
      const moves = validMoves(game.board);
      const [a, b] = moves[(seed * 31 + turn * 17) % moves.length];
      const result = swap(game, a, b);
      assert.ok(result);
      points += result.points;
      assert.equal(findLines(game.board).length, 0);
      assert.equal(new Set(game.ids).size, CELLS, 'ids unique');
    }
    assert.equal(game.score, points);
  }
});

test('save and restore', () => {
  const game = createGame(42, 7);
  const [a, b] = validMoves(game.board)[0];
  swap(game, a, b);
  const data = JSON.parse(JSON.stringify(serialize(game)));
  const back = deserialize(data);
  assert.deepEqual(serialize(back), serialize(game));
  assert.deepEqual(Array.from(back.board), Array.from(game.board));
  assert.equal(deserialize({ ...data, colors: 3 }), null);
  assert.equal(deserialize({ ...data, board: data.board.replace(/./, '9') }), null);
  assert.equal(deserialize({ ...data, board: '000' + data.board.slice(3) }), null, 'a line on the board');
  assert.equal(deserialize(null), null);
});
