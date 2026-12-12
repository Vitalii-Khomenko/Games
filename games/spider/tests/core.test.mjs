import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COLUMNS, bestTarget, deal, dealBlock, dealRow, dealsLeft, faceOfId, findHint, isWon, lifted, move, runLength, tableValue, validState
} from '../src/core.js';
import { rankOf, suitOf } from '../../../shared/cards/cards.js';

/** An id with this rank in deck copy `copy` (0–7): in a game with 1 suit every copy is spades. */
const id = (rank, copy = 0) => copy * 13 + rank - 1;
/**
 * A state set by hand: the columns given (face up unless `hidden` says how many are face down), whole deals of the
 * other cards in the stock, and what is left over face down under column 1 (so every top card is one of the test's).
 */
function table({ suits = 1, tableau, hidden = [], done = [] }) {
  const cols = [...tableau, ...Array(COLUMNS - tableau.length).fill([])].map((t) => t.slice());
  const hide = Array.from({ length: COLUMNS }, (_, i) => hidden[i] ?? 0);
  const used = new Set([...cols.flat(), ...done.flat()]);
  const rest = Array.from({ length: 104 }, (_, i) => i).filter((i) => !used.has(i));
  const deals = Math.floor(rest.length / COLUMNS);
  const left = rest.slice(deals * COLUMNS);
  cols[0].unshift(...left);
  hide[0] += left.length;
  return { suits, stock: rest.slice(0, deals * COLUMNS), tableau: cols, hidden: hide, done, score: 500, moves: 0 };
}

test('a deal: 54 cards in ten columns, top cards up, 50 in the stock, the same for the same seed', () => {
  const state = deal(7, 2);
  assert.deepEqual(state.tableau.map((t) => t.length), [6, 6, 6, 6, 5, 5, 5, 5, 5, 5]);
  assert.deepEqual(state.hidden, [5, 5, 5, 5, 4, 4, 4, 4, 4, 4]);
  assert.equal(state.stock.length, 50);
  assert.equal(dealsLeft(state), 5);
  assert.deepEqual(deal(7, 2), state);
  assert.equal(validState(state), true);
});

test('suits: one suit is all spades, two are spades and hearts, four are all four, eight of each card', () => {
  for (const [suits, expected] of [[1, [0]], [2, [0, 1]], [4, [0, 1, 2, 3]]]) {
    const faces = Array.from({ length: 104 }, (_, i) => faceOfId(i, suits));
    assert.deepEqual([...new Set(faces.map(suitOf))].sort(), expected);
    for (let rank = 1; rank <= 13; rank += 1) assert.equal(faces.filter((f) => rankOf(f) === rank).length, 8);
  }
});

test('building: any suit on the next rank up; only runs in one suit move together', () => {
  const state = table({ suits: 4, tableau: [[id(10, 0)], [id(9, 1)], [id(9, 0), id(8, 1)], [id(7, 0), id(6, 0)]] });
  // Suit 4: copy 1 of a rank is hearts, copy 0 spades.
  assert.ok(move(state, { index: 1 }, { index: 0 }), 'a heart 9 on a spade 10');
  assert.equal(runLength(state, 2), 1, '9♠ 8♥ is not a run');
  assert.equal(lifted(state, { index: 2, count: 2 }).length, 0);
  assert.equal(runLength(state, 3), 2, '7♠ 6♠ is a run');
  assert.ok(move(state, { index: 3, count: 2 }, { index: 2 }), 'the run goes onto the 8');
  assert.equal(move(state, { index: 3, count: 1 }, { index: 0 }), null, 'a 6 does not go on a 10');
});

test('a full run, king to ace in one suit, leaves the table and turns the card under it', () => {
  const run = Array.from({ length: 13 }, (_, i) => id(13 - i, 2));
  const state = table({ tableau: [[id(5, 3), ...run.slice(0, 12)], [run[12]]], hidden: [1, 0] });
  const next = move(state, { index: 1 }, { index: 0 });
  assert.equal(next.done.length, 1);
  assert.deepEqual(next.done[0], run);
  assert.deepEqual(next.tableau[0], [id(5, 3)]);
  assert.equal(next.hidden[0], 0, 'the card under it turns over');
  assert.equal(next.score, 500 - 1 + 100);
  assert.equal(validState(next), true);
});

test('dealing puts a card on every column, but not with an empty column', () => {
  const state = deal(3, 1);
  const next = dealRow(state);
  assert.deepEqual(next.tableau.map((t) => t.length), [7, 7, 7, 7, 6, 6, 6, 6, 6, 6]);
  assert.equal(dealsLeft(next), 4);
  const gap = { ...state, tableau: state.tableau.map((t, i) => (i === 3 ? [] : t)) };
  assert.equal(dealBlock(gap), 'gap');
  assert.equal(dealRow(gap), null);
  assert.equal(dealBlock({ ...state, stock: [] }), 'empty');
});

test('tap targets: the same suit first, then any card one higher, then an empty column', () => {
  const state = table({ suits: 4, tableau: [[id(10, 1)], [id(10, 0)], [id(12, 2)], [id(9, 0)], [id(13, 0), id(4, 0)]] });
  state.tableau[5] = [];
  assert.deepEqual(bestTarget(state, { index: 3 }), { index: 1 }, '9♠ onto 10♠ rather than 10♥');
  assert.deepEqual(bestTarget(state, { index: 4 }), { index: 5 }, 'the 4 has only the empty column');
  assert.equal(bestTarget(state, { index: 2 }), null, 'a lone card is not moved to an empty column');
});

test('hints: a move that turns a card over, a deal when nothing helps, never the previous table', () => {
  const state = table({ tableau: [[id(3, 4), id(9, 0)], [id(10, 0)], [id(2, 1)], [id(5, 2)], [id(7, 3)], [id(4, 1)], [id(12, 2)], [id(13, 1)], [id(1, 6)]], hidden: [1] });
  // The 9 onto the 10 turns a card over; the hints get there within two moves (a line may tidy up first).
  let s1 = state;
  for (let k = 0; k < 2 && s1.hidden[0] === state.hidden[0]; k += 1) {
    const hint = findHint(s1);
    s1 = move(s1, hint.from, hint.to);
  }
  assert.equal(s1.hidden[0], state.hidden[0] - 1);
  assert.ok(tableValue(s1) > tableValue(state));
  // Nothing fits anywhere and no column is empty: deal.
  const flat = table({ tableau: [[id(2, 0)], [id(4, 0)], [id(6, 0)], [id(8, 0)], [id(10, 0)], [id(12, 0)], [id(2, 1)], [id(4, 1)], [id(6, 1)], [id(8, 1)]] });
  assert.deepEqual(findHint(flat), { deal: true });
  // Hints play a whole game of one suit without ever going round in a circle of two.
  let s = deal(42, 1);
  const recent = [];
  for (let k = 0; k < 600 && !isWon(s); k += 1) {
    const hint = findHint(s, recent.slice(-8));
    if (!hint) break;
    recent.push(s);
    s = hint.deal ? dealRow(s) : move(s, hint.from, hint.to);
    assert.ok(s && validState(s));
    if (recent.length > 2) assert.notDeepEqual(s.tableau, recent[recent.length - 2].tableau);
  }
});

test('saved states are checked', () => {
  assert.equal(validState(deal(5, 4)), true);
  assert.equal(validState(null), false);
  assert.equal(validState({ ...deal(5, 4), suits: 3 }), false);
  const twice = deal(5, 1);
  twice.tableau[0][0] = twice.tableau[1][0];
  assert.equal(validState(twice), false);
  const badRun = table({ tableau: [[id(5, 0)]], done: [Array.from({ length: 13 }, (_, i) => id(i + 1, 1))] });
  assert.equal(validState(badRun), false, 'a finished run goes king to ace');
});
