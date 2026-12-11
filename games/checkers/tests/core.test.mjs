import assert from 'node:assert/strict';
import test from 'node:test';
import { createRng } from '../../../shared/kit.js';
import {
  DARK, LIGHT, VARIANTS, applyMove, chooseMove, createGame, findMove, generateMoves, legalMoves, moveName, parseSquare, pieceCount,
  randomMove, replay, squareName, startBoard, status
} from '../src/core.js';

const sq = parseSquare;
/** A board with pieces given as { a1: 1, c3: -2, … }. */
function boardOf(pieces) {
  const board = new Int8Array(64);
  for (const [name, piece] of Object.entries(pieces)) board[sq(name)] = piece;
  return board;
}
const names = (moves) => moves.map(moveName).sort();

test('squares and the starting position', () => {
  assert.equal(squareName(sq('a1')), 'a1');
  assert.equal(squareName(sq('h8')), 'h8');
  assert.equal(sq('a1'), 56);
  const board = startBoard();
  assert.equal(pieceCount(board, LIGHT), 12);
  assert.equal(pieceCount(board, DARK), 12);
  assert.equal(board[sq('a1')], 1);
  assert.equal(board[sq('h8')], -1);
});

test('opening moves: seven for the side to move in both rule sets', () => {
  const russian = createGame('russian');
  assert.equal(russian.turn, LIGHT, 'Light moves first in Russian draughts');
  assert.deepEqual(names(legalMoves(russian)), ['a3-b4', 'c3-b4', 'c3-d4', 'e3-d4', 'e3-f4', 'g3-f4', 'g3-h4']);
  const english = createGame('english');
  assert.equal(english.turn, DARK, 'Dark moves first in English draughts');
  assert.equal(legalMoves(english).length, 7);
});

test('capturing is compulsory', () => {
  const board = boardOf({ c3: 1, d4: -1, g3: 1 });
  const moves = generateMoves(board, LIGHT, VARIANTS.russian);
  assert.deepEqual(names(moves), ['c3:e5']);
});

test('Russian men capture backwards, English men do not', () => {
  const board = boardOf({ d4: 1, c3: -1 });
  assert.deepEqual(names(generateMoves(board, LIGHT, VARIANTS.russian)), ['d4:b2']);
  assert.deepEqual(names(generateMoves(board, LIGHT, VARIANTS.english)), ['d4-c5', 'd4-e5']);
});

test('a capture continues to the end, and the same piece cannot be jumped twice', () => {
  const board = boardOf({ a1: 1, b2: -1, d4: -1, f6: -1 });
  assert.deepEqual(names(generateMoves(board, LIGHT, VARIANTS.russian)), ['a1:c3:e5:g7']);
});

test('Russian kings fly, and must land where the capture can continue', () => {
  const board = boardOf({ a1: 2, h8: -1 });
  const moves = generateMoves(board, LIGHT, VARIANTS.russian);
  assert.deepEqual(names(moves), ['a1-b2', 'a1-c3', 'a1-d4', 'a1-e5', 'a1-f6', 'a1-g7']);
  // King on a1 jumps c3; it may land on d4 or e5, but only from e5 can it go on to take d6, so it must land
  // there. After d6 it may stop on c7 or b8: both are legal.
  const chase = boardOf({ a1: 2, c3: -1, d6: -1 });
  assert.deepEqual(names(generateMoves(chase, LIGHT, VARIANTS.russian)), ['a1:e5:b8', 'a1:e5:c7']);
});

test('English kings move one step', () => {
  const board = boardOf({ d4: 2 });
  assert.deepEqual(names(generateMoves(board, LIGHT, VARIANTS.english)), ['d4-c3', 'd4-c5', 'd4-e3', 'd4-e5']);
});

test('crowning in a capture: Russian keeps capturing as a king, English stops', () => {
  // The man on b6 jumps c7 and lands on d8, the far row; in Russian draughts it goes on as a king over f6.
  const board = boardOf({ b6: 1, c7: -1, f6: -1 });
  const russian = generateMoves(board, LIGHT, VARIANTS.russian);
  assert.deepEqual(names(russian), ['b6:d8:g5', 'b6:d8:h4']);
  assert.ok(russian.every((move) => move.promote));
  const english = generateMoves(board, LIGHT, VARIANTS.english);
  assert.deepEqual(names(english), ['b6:d8']);
  assert.equal(english[0].promote, true);
});

test('applying moves, finding them by path, replaying a game', () => {
  const game = createGame('russian');
  const move = findMove(game, [sq('c3'), sq('d4')]);
  assert.ok(move);
  applyMove(game, move);
  assert.equal(game.turn, DARK);
  assert.equal(findMove(game, [sq('c3'), sq('d4')]), null);
  const paths = [[sq('c3'), sq('d4')], [sq('f6'), sq('e5')], [sq('d4'), sq('f6')]];
  const replayed = replay('russian', paths);
  assert.ok(replayed);
  assert.equal(pieceCount(replayed.board, DARK), 11, 'd4 took e5');
  assert.equal(replay('russian', [[sq('c3'), sq('c4')]]), null);
  assert.equal(replay('nope', []), null);
});

test('status: no pieces or no moves loses; repetition draws', () => {
  const game = createGame('russian');
  game.board = boardOf({ a1: 1 });
  game.turn = DARK;
  assert.deepEqual(status(game), { over: true, winner: LIGHT, reason: 'captured' });
  game.board = boardOf({ h8: -1, g7: 1, f6: 1 });
  assert.deepEqual(status(game), { over: true, winner: LIGHT, reason: 'blocked' });

  const kings = createGame('russian');
  kings.board = boardOf({ a1: 2, h6: -2 }); // not on one diagonal, so no capture ever becomes compulsory
  kings.seen = new Map();
  const shuffle = [['a1', 'b2'], ['h6', 'g5'], ['b2', 'a1'], ['g5', 'h6']];
  for (let round = 0; round < 3 && !status(kings).over; round += 1) {
    for (const [from, to] of shuffle) if (!status(kings).over) applyMove(kings, findMove(kings, [sq(from), sq(to)]));
  }
  assert.equal(status(kings).reason, 'repetition');
});

test('the computer takes a free piece and avoids giving one away', () => {
  const game = createGame('russian');
  // c3-d4 walks into e5:c3; normal and hard see it and play elsewhere.
  game.board = boardOf({ c3: 1, a1: 1, e5: -1, h8: -1 });
  game.turn = LIGHT;
  for (const level of ['normal', 'hard']) assert.notEqual(moveName(chooseMove(game, level, createRng(1), 200)), 'c3-d4');
  const free = createGame('russian');
  free.board = boardOf({ c3: 1, h2: 1, d4: -1, h8: -1 });
  for (const level of ['easy', 'normal', 'hard']) assert.equal(moveName(chooseMove(free, level, createRng(2), 200)), 'c3:e5');
});

function match(lightLevel, darkLevel, seed, variant = 'russian') {
  const game = createGame(variant);
  for (let ply = 0; ply < 160; ply += 1) {
    const state = status(game);
    if (state.over) return state.winner;
    const level = game.turn === LIGHT ? lightLevel : darkLevel;
    const move = level === 'random' ? randomMove(game, createRng(seed + ply)) : chooseMove(game, level, createRng(seed + ply * 7919), 60);
    applyMove(game, move);
  }
  return Math.sign(pieceCount(game.board, LIGHT) - pieceCount(game.board, DARK)) || 0;
}

test('normal beats random play in both rule sets', () => {
  for (const variant of ['russian', 'english']) {
    let total = 0;
    for (let seed = 1; seed <= 3; seed += 1) total += match('normal', 'random', seed, variant) - match('random', 'normal', seed, variant);
    assert.ok(total >= 5, variant + ': ' + total);
  }
});

test('random games stay legal to the end', () => {
  for (let seed = 1; seed <= 20; seed += 1) {
    for (const variant of ['russian', 'english']) {
      const game = createGame(variant);
      let guard = 0;
      while (!status(game).over && guard < 300) {
        applyMove(game, randomMove(game, createRng(seed * 100 + guard)));
        guard += 1;
      }
      assert.ok(pieceCount(game.board, LIGHT) <= 12 && pieceCount(game.board, DARK) <= 12);
      assert.ok(replay(variant, game.moves.map((move) => move.path)), 'replayable');
    }
  }
});
