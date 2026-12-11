import assert from 'node:assert/strict';
import test from 'node:test';
import {
  HEIGHT, HIDDEN, LEVELS, LEVEL_BONUS, PIECES, TOTAL_PIECES, WIDTH, cellsOf, createGame, deserialize, dropDistance, fits, fullRows,
  ghostOf, hardDrop, holdPiece, lock, move, nextLevel, pieceAt, piecesLeft, rotate, serialize, stepDown, upcoming
} from '../src/core.js';

const type = (name) => PIECES.findIndex((piece) => piece.name === name);
/** Puts `name` in play at its spawn place (replacing the current piece). */
function force(game, name) {
  game.piece = { type: type(name), rot: 0, x: 3, y: HIDDEN };
  return game;
}
/** Fills the bottom `rows` rows except the columns in `gaps`. */
function fillBottom(game, rows, gaps = []) {
  for (let row = HEIGHT - rows; row < HEIGHT; row += 1) {
    for (let x = 0; x < WIDTH; x += 1) game.board[row * WIDTH + x] = gaps.includes(x) ? 0 : 8;
  }
}

test('five levels, each with a fixed number of pieces, faster each time', () => {
  assert.equal(LEVELS.length, 5);
  assert.deepEqual(LEVELS.map((level) => level.pieces), [40, 50, 60, 70, 80]);
  assert.equal(TOTAL_PIECES, 300);
  for (let i = 1; i < LEVELS.length; i += 1) assert.ok(LEVELS[i].ms < LEVELS[i - 1].ms);
});

test('the piece sequence: every bag of seven has each piece once, and a seed repeats it', () => {
  for (let bag = 0; bag < 10; bag += 1) {
    const types = Array.from({ length: 7 }, (_, i) => pieceAt(42, bag * 7 + i));
    assert.deepEqual([...types].sort(), [0, 1, 2, 3, 4, 5, 6]);
  }
  assert.equal(pieceAt(42, 20), pieceAt(42, 20));
  const a = Array.from({ length: 21 }, (_, i) => pieceAt(1, i)).join('');
  const b = Array.from({ length: 21 }, (_, i) => pieceAt(2, i)).join('');
  assert.notEqual(a, b);
});

test('every piece has four blocks and four orientations of the same shape', () => {
  for (let t = 0; t < 7; t += 1) {
    for (let rot = 0; rot < 4; rot += 1) assert.equal(cellsOf({ type: t, rot, x: 0, y: 0 }).length, 4);
  }
});

test('a new piece spawns visible at the top, in the middle', () => {
  const game = createGame(7);
  const cells = cellsOf(game.piece);
  assert.equal(Math.min(...cells.map(([, y]) => y)), HIDDEN);
  assert.ok(cells.every(([x]) => x >= 3 && x <= 6));
  assert.equal(piecesLeft(game), 40);
});

test('moving stops at the walls; rotating next to a wall kicks the piece in', () => {
  const game = force(createGame(7), 'I');
  let steps = 0;
  while (move(game, -1)) steps += 1;
  assert.equal(steps, 3);
  assert.equal(Math.min(...cellsOf(game.piece).map(([x]) => x)), 0);
  // Vertical I against the right wall, then rotate back to horizontal: it is pushed left to fit.
  force(game, 'I');
  assert.ok(rotate(game, 1));
  while (move(game, 1));
  assert.ok(rotate(game, 1));
  assert.ok(cellsOf(game.piece).every(([x]) => x < WIDTH));
  // The O does not turn.
  force(game, 'O');
  assert.equal(rotate(game, 1), false);
});

test('falling, the ghost, a hard drop that clears lines and scores', () => {
  const game = force(createGame(7), 'I');
  fillBottom(game, 2, [3, 4, 5, 6]);
  assert.equal(ghostOf(game).y, game.piece.y + dropDistance(game));
  assert.ok(stepDown(game));
  const result = hardDrop(game);
  assert.deepEqual(result.rows, [HEIGHT - 1]);
  assert.equal(result.points, 100);
  assert.equal(game.lines, 1);
  // The second row moved down into the last one; its gap is still open.
  assert.deepEqual(Array.from(game.board.slice((HEIGHT - 1) * WIDTH)), [8, 8, 8, 0, 0, 0, 0, 8, 8, 8]);
  assert.ok(game.score >= 100 + 2 * 15, 'hard drop points');
  assert.equal(game.placed, 1);
  assert.equal(piecesLeft(game), 39);
});

test('four lines at once on level two score 800 × 2', () => {
  const game = createGame(7, 1);
  fillBottom(game, 4, [0]);
  game.piece = { type: type('I'), rot: 1, x: -2, y: HIDDEN }; // vertical I in column 0
  assert.ok(fits(game.board, game.piece));
  const before = game.score;
  const result = hardDrop(game);
  assert.equal(result.rows.length, 4);
  assert.equal(result.points, 1600);
  assert.equal(game.score - before, 1600 + 2 * result.distance);
  assert.equal(fullRows(game.board).length, 0);
});

test('a level ends after its quota of pieces; the next starts with garbage rows', () => {
  const game = createGame(3);
  for (let i = 0; i < LEVELS[0].pieces - 1; i += 1) {
    game.board.fill(0); // keep the well empty so the pieces never stack up
    hardDrop(game);
    assert.equal(game.state, 'play');
  }
  assert.equal(upcoming(game, 3).length, 0, 'no preview past the quota');
  game.board.fill(0);
  const score = game.score;
  const result = hardDrop(game);
  assert.equal(result.levelDone, true);
  assert.equal(game.state, 'levelDone');
  assert.ok(game.score - score >= LEVEL_BONUS);
  assert.ok(nextLevel(game));
  assert.equal(game.level, 1);
  assert.equal(piecesLeft(game), 50);
  // Level 3 starts with two garbage rows, one gap each.
  const third = createGame(3, 2);
  const filled = (row) => Array.from(third.board.slice(row * WIDTH, row * WIDTH + WIDTH)).filter(Boolean).length;
  assert.equal(filled(HEIGHT - 1), 9);
  assert.equal(filled(HEIGHT - 2), 9);
  assert.equal(filled(HEIGHT - 3), 0);
});

test('clearing the last level wins the game', () => {
  const game = createGame(5, 4);
  for (let i = 0; i < LEVELS[4].pieces; i += 1) {
    game.board.fill(0);
    hardDrop(game);
  }
  assert.equal(game.state, 'won');
});

test('the game is over when a new piece has no room', () => {
  const game = createGame(9);
  for (let row = HIDDEN; row < HEIGHT; row += 1) {
    for (let x = 0; x < WIDTH; x += 1) if (x !== 0) game.board[row * WIDTH + x] = 8;
  }
  const result = hardDrop(game);
  assert.equal(result.over, true);
  assert.equal(game.state, 'over');
  assert.equal(move(game, 1), false);
});

test('hold: swap once per piece; the held piece comes back later', () => {
  const game = createGame(11);
  const first = game.piece.type;
  const second = pieceAt(11, 1);
  assert.ok(holdPiece(game));
  assert.equal(game.hold, first);
  assert.equal(game.piece.type, second);
  assert.equal(holdPiece(game), false, 'only once per piece');
  hardDrop(game);
  assert.ok(holdPiece(game));
  assert.equal(game.piece.type, first);
  assert.equal(game.placed, 1);
});

test('save and restore', () => {
  const game = createGame(123, 3);
  move(game, 1);
  hardDrop(game);
  holdPiece(game);
  const data = JSON.parse(JSON.stringify(serialize(game)));
  const back = deserialize(data);
  assert.deepEqual(serialize(back), serialize(game));
  assert.equal(deserialize({ ...data, level: 5 }), null);
  assert.equal(deserialize({ ...data, board: data.board.slice(1) }), null);
  assert.equal(deserialize({ ...data, piece: { ...data.piece, x: -5 } }), null);
  assert.equal(deserialize(null), null);
});
