import assert from 'node:assert/strict';
import test from 'node:test';
import { BOARDS, UNDOS, canMove, createGame, deserialize, maxTile, move, serialize, spawn } from '../src/core.js';

/** A game with exactly these tiles: rows of values (0 = empty). */
function board(rows, name = 'classic') {
  const state = createGame({ board: name, seed: 5 });
  state.tiles = [];
  state.nextId = 1;
  rows.forEach((row, r) => row.forEach((value, c) => {
    if (value) state.tiles.push({ id: state.nextId++, value, r, c });
  }));
  return state;
}
function grid(state) {
  const { size } = BOARDS[state.board];
  const rows = Array.from({ length: size }, () => new Array(size).fill(0));
  for (const tile of state.tiles) rows[tile.r][tile.c] = tile.value;
  return rows;
}
/** The board after a move, without the new tile. */
function slid(rows, dir) {
  const result = move(board(rows), dir);
  const after = grid({ ...result.state, tiles: result.state.tiles.filter((tile) => tile.id !== result.spawned?.id) });
  return { after, result };
}

test('a new game has two tiles of 2 or 4, from the seed', () => {
  for (const name of Object.keys(BOARDS)) {
    const state = createGame({ board: name, seed: 11 });
    assert.equal(state.tiles.length, 2);
    for (const tile of state.tiles) assert.ok([2, 4].includes(tile.value));
    assert.deepEqual(serialize(createGame({ board: name, seed: 11 })), serialize(state));
  }
});

test('tiles slide to the edge; equal neighbours merge once per move', () => {
  const rows = [[2, 2, 2, 2], [4, 0, 4, 8], [0, 0, 0, 2], [2, 4, 8, 16]];
  const { after, result } = slid(rows, 'left');
  assert.deepEqual(after, [[4, 4, 0, 0], [8, 8, 0, 0], [2, 0, 0, 0], [2, 4, 8, 16]]);
  assert.equal(result.gained, 4 + 4 + 8);
  assert.equal(result.merges.length, 3);
  assert.deepEqual(slid(rows, 'right').after, [[0, 0, 4, 4], [0, 0, 8, 8], [0, 0, 0, 2], [2, 4, 8, 16]]);
  assert.deepEqual(slid([[2, 0, 0, 0], [2, 0, 0, 0], [4, 0, 0, 0], [4, 0, 0, 0]], 'up').after.map((row) => row[0]), [4, 8, 0, 0]);
  assert.deepEqual(slid([[2, 0, 0, 0], [2, 0, 0, 0], [2, 0, 0, 0], [0, 0, 0, 0]], 'down').after.map((row) => row[0]), [0, 0, 2, 4],
    'the pair nearest the edge merges first');
});

test('a move that changes nothing is no move: no new tile, the same state', () => {
  const state = board([[2, 4, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  const result = move(state, 'left');
  assert.equal(result.moved, false);
  assert.equal(result.state, state);
  assert.ok(move(state, 'right').moved);
});

test('after a move one tile appears, and the same moves bring the same tiles', () => {
  const a = createGame({ seed: 77 });
  const b = createGame({ seed: 77 });
  for (const dir of ['left', 'up', 'right', 'down', 'left']) {
    const ra = move(a, dir);
    const rb = move(b, dir);
    if (ra.moved) {
      assert.equal(ra.state.tiles.length, a.tiles.length - ra.merges.length + 1);
      Object.assign(a, ra.state);
      Object.assign(b, rb.state);
    }
  }
  assert.deepEqual(serialize(a), serialize(b));
});

test('the old state is never changed by a move (undo keeps it)', () => {
  const state = board([[2, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  const before = JSON.stringify(state);
  move(state, 'left');
  assert.equal(JSON.stringify(state), before);
});

test('the game is over when the board is full and no neighbours match', () => {
  const full = board([[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 2]]);
  assert.equal(canMove(full), false);
  const almost = board([[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 4]]);
  assert.equal(canMove(almost), true);
  assert.equal(spawn(full), null, 'no room for a tile');
});

test('a long game ends, scores add up, values stay powers of two', () => {
  for (const name of Object.keys(BOARDS)) {
    let state = createGame({ board: name, seed: 2024 });
    let score = 0;
    for (let n = 0; n < 5000 && !state.over; n += 1) {
      const result = ['down', 'left', 'right', 'up'].map((dir) => move(state, dir)).find((r) => r.moved);
      if (!result) break;
      score += result.gained;
      state = result.state;
      for (const tile of state.tiles) assert.equal(tile.value & (tile.value - 1), 0);
    }
    assert.ok(state.over, name + ' ends');
    assert.equal(state.score, score);
    assert.ok(maxTile(state) >= 16);
  }
});

test('save and restore; broken saves are refused', () => {
  let state = createGame({ seed: 9 });
  for (const dir of ['left', 'up', 'left', 'down']) state = move(state, dir).state;
  const data = JSON.parse(JSON.stringify(serialize(state)));
  const back = deserialize(data);
  assert.deepEqual(serialize(back), data);
  // The next tile after a reload is the one that would have come anyway.
  assert.deepEqual(serialize(move(back, 'right').state), serialize(move(state, 'right').state));
  assert.equal(deserialize({ ...data, board: 'huge' }), null);
  assert.equal(deserialize({ ...data, tiles: [[3, 0, 0]] }), null, 'not a power of two');
  assert.equal(deserialize({ ...data, tiles: [[2, 0, 0], [4, 0, 0]] }), null, 'two tiles in one cell');
  assert.equal(deserialize({ ...data, undos: UNDOS + 1 }), null);
});
