import assert from 'node:assert/strict';
import test from 'node:test';
import { createRng } from '../../../shared/kit.js';
import {
  BLUE, RED, canPlace, chooseMove, createGame, freePoints, moveValue, play, replay, result, score, territory, ungrounded
} from '../src/core.js';

const W = 12;
const H = 10;
const at = (x, y) => y * W + x;

/** Plays alternating moves given as [x, y] pairs (Red first). */
function game(...points) {
  const g = createGame(W, H);
  for (const [x, y] of points) assert.ok(play(g, at(x, y)), 'legal move ' + x + ',' + y);
  return g;
}
const PASS_BLUE = [[0, 9], [1, 9], [2, 9], [3, 9], [4, 9], [5, 9], [6, 9], [7, 9]]; // harmless blue edge moves
const blueAway = (k) => PASS_BLUE[k];

test('a ring of four red dots captures a blue dot', () => {
  const g = game([5, 4], [5, 5], [4, 5], blueAway(0), [6, 5], blueAway(1));
  assert.equal(score(g)[RED], 0);
  const move = play(g, at(5, 6));
  assert.deepEqual(move.captures.map((c) => [c.by, c.dots]), [[RED, 1]]);
  assert.deepEqual(score(g), { [RED]: 1, [BLUE]: 0 });
  assert.equal(canPlace(g, at(5, 5)), false);
});

test('diagonal links close a chain', () => {
  // A diamond with diagonal links around (5,5) and (6,5): red at (5,4),(6,4),(7,5),(6,6),(5,6),(4,5).
  const g = game([5, 4], [5, 5], [6, 4], [6, 5], [7, 5], blueAway(0), [6, 6], blueAway(1), [4, 5], blueAway(2));
  assert.equal(score(g)[RED], 0);
  const move = play(g, at(5, 6));
  assert.equal(move.captures[0].dots, 2);
  assert.equal(score(g)[RED], 2);
});

test('dots on the edge can never be captured', () => {
  // Blue at (0,5) on the left edge; red "surrounds" it from three sides.
  const g = game([0, 4], [0, 5], [1, 5], blueAway(1), [0, 6], blueAway(2));
  assert.equal(score(g)[RED], 0);
  assert.equal(g.area[at(0, 5)], 0);
});

test('an empty loop is a house: an enemy dot placed inside is captured at once', () => {
  const g = game([5, 4], blueAway(0), [4, 5], blueAway(1), [6, 5], blueAway(2), [5, 6]);
  assert.equal(score(g)[RED], 0, 'no capture without an enemy dot');
  assert.equal(canPlace(g, at(5, 5)), true, 'the house is still open to play');
  assert.equal(moveValue(g, at(5, 5), BLUE), -1, 'the computer sees the trap');
  const move = play(g, at(5, 5)); // Blue walks in
  assert.deepEqual(move.captures.map((c) => [c.by, c.dots]), [[RED, 1]]);
  assert.equal(score(g)[RED], 1);
});

test('surrounding a capture frees the dots inside it', () => {
  // Red captures blue (5,5); then blue builds a bigger ring around red's ring and captures it all.
  const g = createGame(W, H);
  const red = [[5, 4], [4, 5], [6, 5], [5, 6]];
  const blueRing = [[5, 3], [4, 4], [6, 4], [3, 5], [7, 5], [4, 6], [6, 6], [5, 7]];
  const redSpare = [[11, 0], [11, 1], [11, 2], [11, 3], [11, 4], [11, 5], [11, 6], [11, 7]];
  play(g, at(...red[0]));
  play(g, at(5, 5)); // blue, about to be captured
  play(g, at(...red[1]));
  play(g, at(...blueRing[0]));
  play(g, at(...red[2]));
  play(g, at(...blueRing[1]));
  const captured = play(g, at(...red[3]));
  assert.equal(captured.captures[0].dots, 1);
  assert.equal(score(g)[RED], 1);
  let spare = 0;
  for (const point of blueRing.slice(2)) {
    play(g, at(...point)); // blue
    if (g.turn === RED && point !== blueRing[blueRing.length - 1]) play(g, at(...redSpare[spare++]));
  }
  // Blue's ring now encloses red's whole ring and the captured blue dot.
  assert.equal(score(g)[BLUE], 4, 'four red dots taken');
  assert.equal(score(g)[RED], 0, 'the blue dot inside is free again');
  assert.equal(g.area[at(5, 5)], BLUE);
});

test('no dot may be placed inside a captured area; replay rebuilds a game and rejects illegal moves', () => {
  const g = game([5, 4], [5, 5], [4, 5], blueAway(0), [6, 5], blueAway(1), [5, 6]);
  assert.equal(play(g, at(5, 5)), null);
  const copy = replay(W, H, g.moves);
  assert.deepEqual(score(copy), score(g));
  assert.equal(replay(W, H, [at(1, 1), at(1, 1)]), null);
  assert.equal(replay(W, H, [-1]), null);
});

test('grounding hands unlinked dots to the opponent', () => {
  // Red: a chain (0,3)-(1,4)-(2,5) from the edge, and a lone dot at (6,6). Blue: some dots.
  const g = game([0, 3], [8, 8], [1, 4], [9, 8], [2, 5], [10, 8], [6, 6], [8, 2]);
  assert.equal(ungrounded(g, RED), 1, 'only the lone dot is unlinked');
  assert.equal(ungrounded(g, BLUE), 4, 'none of blue\'s dots touch the edge');
  const end = result(g, { reason: 'ground', by: RED });
  assert.deepEqual(end.points, { [RED]: 0, [BLUE]: 1 });
  assert.equal(end.winner, BLUE);
  assert.equal(result(g, { reason: 'agreed' }).winner, 0, 'a draw at 0 : 0');
});

test('territory: the fill covers the captured point, the outline runs through the ring', () => {
  const g = game([5, 4], [5, 5], [4, 5], blueAway(0), [6, 5], blueAway(1), [5, 6]);
  const { triangles, outline } = territory(g, RED);
  assert.equal(triangles.length, 4, 'a diamond of four half-squares');
  assert.equal(outline.length, 4, 'four diagonal edges');
  const ring = new Set([at(5, 4), at(4, 5), at(6, 5), at(5, 6)]);
  for (const [u, v] of outline) assert.ok(ring.has(u) && ring.has(v));
  assert.deepEqual(territory(g, BLUE), { triangles: [], outline: [] });
});

test('the computer takes a capture and blocks one', () => {
  const g = game([5, 4], [5, 5], [4, 5], blueAway(0), [6, 5], blueAway(1)); // Red threatens (5,6)
  // Blue to move: every level blocks (Easy only sometimes), Normal and Hard always.
  for (const level of ['normal', 'hard']) {
    assert.equal(chooseMove(g, level, createRng(3)), at(5, 6), level + ' blocks');
  }
  play(g, at(9, 9)); // Blue looks away
  for (const level of ['normal', 'hard']) assert.equal(chooseMove(g, level, createRng(4)), at(5, 6), level + ' captures');
});

/** Computer against computer; returns Red's margin. */
function match(redLevel, blueLevel, seed, w = 16, h = 12, limit = 140) {
  const g = createGame(w, h);
  for (let turn = 0; turn < limit && freePoints(g) > 0; turn += 1) {
    const level = g.turn === RED ? redLevel : blueLevel;
    const move = chooseMove(g, level, createRng(seed + turn * 7919));
    assert.ok(play(g, move), 'the computer plays only legal moves');
  }
  const points = score(g);
  return points[RED] - points[BLUE];
}

test('the levels get stronger', () => {
  let hardVsEasy = 0;
  let normalVsEasy = 0;
  for (let seed = 1; seed <= 4; seed += 1) {
    hardVsEasy += match('hard', 'easy', seed) - match('easy', 'hard', seed + 50);
    normalVsEasy += match('normal', 'easy', seed) - match('easy', 'normal', seed + 50);
  }
  let hardVsNormal = 0;
  for (let seed = 1; seed <= 4; seed += 1) hardVsNormal += match('hard', 'normal', seed * 13, 20, 16, 220) - match('normal', 'hard', seed * 13, 20, 16, 220);
  assert.ok(normalVsEasy > 0, 'normal beats easy: ' + normalVsEasy);
  assert.ok(hardVsEasy > 0, 'hard beats easy: ' + hardVsEasy);
  assert.ok(hardVsNormal > 0, 'hard beats normal: ' + hardVsNormal);
});

test('a full board leaves no free points', () => {
  const g = createGame(4, 3);
  let guard = 0;
  while (freePoints(g) > 0 && guard < 20) {
    assert.ok(play(g, chooseMove(g, 'normal', createRng(guard))));
    guard += 1;
  }
  assert.equal(freePoints(g), 0);
  assert.equal(chooseMove(g, 'hard', createRng(1)), -1);
});
