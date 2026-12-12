import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bestTarget, deal, findHint, isStuck, isWon, legalMoves, lifted, maxMovable, move, runFor, runLength, safeMove, solve, validState
} from '../src/core.js';
import { RANKS, SUITS, faceOf } from '../../../shared/cards/cards.js';

const c = (rank, suit) => faceOf(suit, rank); // suit: 0 spades, 1 hearts, 2 diamonds, 3 clubs
const short = (face) => RANKS[face % 13] + 'SHDC'[Math.floor(face / 13)];
/**
 * A table set by hand: `home` cards of each suit already on the foundations (ace up), the given cells and columns;
 * every other card goes under column 8, so the state stays a full deck.
 */
function table({ cells = [null, null, null, null], tableau = [], home = [0, 0, 0, 0], ...rest }) {
  const foundations = home.map((n, s) => Array.from({ length: n }, (_, i) => c(i + 1, s)));
  const cols = [...tableau, ...Array(8 - tableau.length).fill([])].map((t) => t.slice());
  const used = new Set([...cells.filter((x) => x !== null), ...tableau.flat(), ...foundations.flat()]);
  for (let face = 51; face >= 0; face -= 1) if (!used.has(face)) cols[7].unshift(face);
  return { deal: 1, cells, foundations, tableau: cols, moves: 0, ...rest };
}

test('deal #1 is the classic one, and every deal is a full deck', () => {
  const d = deal(1);
  assert.deepEqual(d.tableau.map((t) => short(t[0])), ['JD', '2D', '9H', 'JC', '5D', '7H', '7C', '5H']);
  assert.deepEqual(d.tableau.map((t) => t.length), [7, 7, 7, 7, 6, 6, 6, 6]);
  for (const n of [1, 617, 11982, 32000, 1000000]) {
    const state = deal(n);
    assert.equal(validState(state), true, 'deal ' + n);
    assert.deepEqual(deal(n), state, 'the same number gives the same deal');
  }
  assert.notDeepEqual(deal(2).tableau, deal(3).tableau);
});

test('runs, and how many cards a move can carry', () => {
  assert.equal(runLength([c(13, 0), c(10, 0), c(9, 1), c(8, 0)]), 3);
  assert.equal(runLength([c(9, 1), c(9, 0)]), 1);
  assert.equal(runLength([]), 0);
  const state = table({ cells: [c(13, 0), null, null, null], tableau: [[c(10, 3)], [c(5, 1)], [], [c(2, 0)], [c(7, 2)], [c(6, 2)], [c(13, 2)]] });
  // 3 free cells, 1 empty column: (3 + 1) × 2 = 8; into the empty column itself only 4.
  assert.equal(maxMovable(state, false), 8);
  assert.equal(maxMovable(state, true), 4);
});

test('moves: building down in alternating colours, cells hold one card, foundations by suit', () => {
  const state = table({ tableau: [[c(10, 0)], [c(9, 1)], [c(9, 0)], [c(1, 2)], [c(4, 3)]] });
  assert.ok(move(state, { pile: 'tableau', index: 1 }, { pile: 'tableau', index: 0 }), 'red 9 on black 10');
  assert.equal(move(state, { pile: 'tableau', index: 2 }, { pile: 'tableau', index: 0 }), null, 'black 9 on black 10');
  const parked = move(state, { pile: 'tableau', index: 4 }, { pile: 'cell', index: 2 });
  assert.equal(parked.cells[2], c(4, 3));
  assert.equal(move(parked, { pile: 'tableau', index: 2 }, { pile: 'cell', index: 2 }), null, 'a cell holds one card');
  assert.ok(move(state, { pile: 'tableau', index: 3 }, { pile: 'foundation', index: 2 }), 'ace home');
  assert.equal(move(state, { pile: 'tableau', index: 3 }, { pile: 'foundation', index: 0 }), null, 'only on its own suit');
  assert.ok(move(parked, { pile: 'cell', index: 2 }, { pile: 'tableau', index: 5 }), 'any card into an empty column');
});

test('a long run needs room: free cells and empty columns', () => {
  const run = [c(9, 0), c(8, 1), c(7, 0), c(6, 1), c(5, 0)];
  const full = [c(13, 1), c(13, 2), c(13, 3), c(12, 1)];
  let state = table({ cells: full, tableau: [[c(13, 0), ...run], [c(10, 1)], [c(3, 3)], [c(3, 2)], [c(4, 2)], [c(4, 3)], [c(3, 1)], [c(12, 0)]] });
  assert.equal(lifted(state, { pile: 'tableau', index: 0, count: 5 }).length, 5);
  assert.equal(move(state, { pile: 'tableau', index: 0, count: 5 }, { pile: 'tableau', index: 1 }), null, 'no free cell: one card at a time');
  state = { ...state, cells: [null, null, full[2], full[3]] };
  state.tableau = state.tableau.map((t, i) => (i === 7 ? [c(12, 0), c(13, 1), c(13, 2)] : t));
  // Two free cells: three cards at once — not five.
  assert.equal(move(state, { pile: 'tableau', index: 0, count: 5 }, { pile: 'tableau', index: 1 }), null);
  assert.equal(runFor(state, 0, 1), null, 'the run that fits is too long');
  assert.equal(lifted(state, { pile: 'tableau', index: 0, count: 6 }).length, 0, 'the king is not part of the run');
});

test('tap targets: home, then a column, then an empty column, then a free cell', () => {
  const state = table({ tableau: [[c(10, 0)], [c(9, 1)], [c(1, 2)], [], [c(13, 0), c(5, 3)]] });
  assert.deepEqual(bestTarget(state, { pile: 'tableau', index: 2 }), { pile: 'foundation', index: 2 });
  assert.deepEqual(bestTarget(state, { pile: 'tableau', index: 1 }), { pile: 'tableau', index: 0 });
  assert.deepEqual(bestTarget(state, { pile: 'tableau', index: 4 }), { pile: 'tableau', index: 3 }, 'to the empty column');
  const noEmpty = table({ tableau: [[c(10, 0)], [c(9, 1)], [c(1, 2)], [c(2, 0)], [c(13, 0), c(5, 3)], [c(12, 2)], [c(8, 2)]] });
  assert.deepEqual(bestTarget(noEmpty, { pile: 'tableau', index: 4 }), { pile: 'cell', index: 0 });
});

test('safe cards home: aces and twos, and cards nothing can need', () => {
  const state = table({ tableau: [[c(13, 0), c(1, 1)], [c(5, 3)]] });
  assert.deepEqual(safeMove(state).to, { pile: 'foundation', index: 1 });
  // The 4 of hearts may still be needed for a black 3 while the black foundations are at the ace.
  const early = table({ home: [1, 3, 0, 1], tableau: [[c(13, 0), c(4, 1)]] });
  assert.equal(safeMove(early), null);
  const late = table({ home: [3, 3, 0, 3], tableau: [[c(13, 0), c(4, 1)]] });
  assert.deepEqual(safeMove(late).to, { pile: 'foundation', index: 1 });
});

test('the solver wins the first deals and every move it gives is legal', () => {
  for (const n of [1, 2, 3, 4, 5, 6]) {
    const line = solve(deal(n));
    assert.ok(line, 'deal ' + n + ' solved');
    let state = deal(n);
    for (const step of line) {
      state = move(state, step.from, step.to);
      assert.ok(state, 'a legal move in deal ' + n);
    }
    assert.equal(isWon(state), true);
  }
});

test('hints: a sure move when a win is found', () => {
  const hint = findHint(deal(1));
  assert.equal(hint.sure, true);
  assert.ok(move(deal(1), hint.from, hint.to));
});

test('a stuck table is recognised', () => {
  const cells = [c(13, 0), c(13, 1), c(12, 0), c(12, 1)];
  const tableau = [[c(1, 0), c(5, 2)], [c(1, 1), c(5, 3)], [c(1, 2), c(9, 0)], [c(1, 3), c(9, 3)], [c(7, 0)], [c(7, 3)], [c(11, 0)], [c(11, 3)]];
  const placed = new Set([...cells, ...tableau.flat()]);
  for (let face = 0; face < 52; face += 1) if (!placed.has(face)) tableau[(face % 4) + 4].unshift(face);
  const state = { deal: 1, cells, foundations: [[], [], [], []], tableau, moves: 5 };
  assert.equal(validState(state), true);
  // Full cells, tops of ranks 5, 7, 9 and J only: nothing fits anywhere and no ace is free.
  assert.deepEqual(legalMoves(state), []);
  assert.equal(isStuck(state), true);
  assert.equal(isStuck(deal(1)), false);
});

test('saved states are checked', () => {
  assert.equal(validState(deal(9)), true);
  assert.equal(validState(null), false);
  assert.equal(validState({ ...deal(9), deal: 0 }), false);
  const twice = deal(9);
  twice.tableau[0][0] = twice.tableau[1][0];
  assert.equal(validState(twice), false);
  const badHome = table({ tableau: [[c(1, 0)]] });
  badHome.foundations[0] = [c(2, 0)];
  assert.equal(validState(badHome), false);
  assert.equal(SUITS.length, 4);
});
