import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bestTarget, canFinish, deal, drawCards, findHint, finishStep, fitsTableau, isWon, lifted, move, safeHome, validState
} from '../src/core.js';
import { cardName, isRed, rankOf, suitOf } from '../../../shared/cards/cards.js';

const card = (rank, suit) => suit * 13 + rank - 1; // suit: 0 spades, 1 hearts, 2 diamonds, 3 clubs
/** An empty table with every card in the stock, to set up positions by hand. */
function emptyTable(draw = 1) {
  return { draw, stock: [], waste: [], foundations: [[], [], [], []], tableau: [[], [], [], [], [], [], []], hidden: [0, 0, 0, 0, 0, 0, 0], score: 0, moves: 0, passes: 0 };
}
/** Puts every card not yet placed into the stock, so the state stays a full deck. */
function complete(state) {
  const used = new Set([...state.stock, ...state.waste, ...state.foundations.flat(), ...state.tableau.flat()]);
  for (let c = 0; c < 52; c += 1) if (!used.has(c)) state.stock.push(c);
  return state;
}

test('cards: suits, ranks, colours, names', () => {
  assert.equal(cardName(card(1, 0)), 'A of spades');
  assert.equal(cardName(card(12, 1)), 'Q of hearts');
  assert.equal(isRed(card(5, 2)), true);
  assert.equal(isRed(card(5, 3)), false);
  assert.equal(rankOf(card(13, 3)), 13);
  assert.equal(suitOf(card(13, 3)), 3);
});

test('a deal: seven columns 1–7, only the tops face up, 24 in the stock', () => {
  const state = deal(42);
  assert.deepEqual(state.tableau.map((c) => c.length), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(state.hidden, [0, 1, 2, 3, 4, 5, 6]);
  assert.equal(state.stock.length, 24);
  assert.ok(validState(state));
  assert.deepEqual(deal(42), deal(42), 'seeded');
  assert.notDeepEqual(deal(42), deal(43));
});

test('drawing one or three, then turning the waste over', () => {
  let one = deal(1, 1);
  one = drawCards(one);
  assert.equal(one.waste.length, 1);
  let three = deal(1, 3);
  for (let k = 0; k < 8; k += 1) three = drawCards(three);
  assert.equal(three.stock.length, 0);
  assert.equal(three.waste.length, 24);
  const top = three.waste[three.waste.length - 1];
  three = drawCards(three);
  assert.equal(three.stock.length, 24, 'the waste goes back');
  assert.equal(three.stock[0], top, 'turned over: the last card shown is at the bottom');
  assert.equal(three.passes, 1);
  assert.equal(drawCards({ ...emptyTable(), stock: [], waste: [] }), null);
});

test('building down in alternating colours; kings to empty columns', () => {
  const state = emptyTable();
  state.tableau[0] = [card(10, 0)]; // 10 of spades
  state.tableau[1] = [card(9, 1)]; // 9 of hearts
  state.tableau[2] = [card(9, 3)]; // 9 of clubs
  state.tableau[3] = [card(13, 1)]; // K of hearts
  complete(state);
  assert.ok(fitsTableau(state, card(9, 1), 0));
  assert.equal(fitsTableau(state, card(9, 3), 0), false, 'same colour');
  assert.equal(fitsTableau(state, card(8, 1), 0), false, 'wrong rank');
  assert.ok(fitsTableau(state, card(13, 2), 4), 'a king on an empty column');
  assert.equal(fitsTableau(state, card(12, 2), 4), false);
  const next = move(state, { pile: 'tableau', index: 1, count: 1 }, { pile: 'tableau', index: 0 });
  assert.deepEqual(next.tableau[0], [card(10, 0), card(9, 1)]);
  assert.equal(move(state, { pile: 'tableau', index: 2, count: 1 }, { pile: 'tableau', index: 0 }), null);
});

test('runs move together, and the card under them turns over', () => {
  const state = emptyTable();
  state.tableau[0] = [card(4, 0), card(8, 3), card(7, 1)]; // hidden 4♠, then 8♣ 7♥ face up
  state.hidden[0] = 1;
  state.tableau[1] = [card(9, 2)];
  complete(state);
  assert.deepEqual(lifted(state, { pile: 'tableau', index: 0, count: 2 }), [card(8, 3), card(7, 1)]);
  assert.deepEqual(lifted(state, { pile: 'tableau', index: 0, count: 3 }), [], 'not a face-down card');
  const next = move(state, { pile: 'tableau', index: 0, count: 2 }, { pile: 'tableau', index: 1 });
  assert.deepEqual(next.tableau[1], [card(9, 2), card(8, 3), card(7, 1)]);
  assert.deepEqual(next.tableau[0], [card(4, 0)]);
  assert.equal(next.hidden[0], 0, 'turned over');
  assert.equal(next.score, 5);
});

test('foundations: by suit, ace up; scoring', () => {
  const state = emptyTable();
  state.waste = [card(1, 1)];
  state.tableau[0] = [card(2, 1)];
  complete(state);
  assert.equal(move(state, { pile: 'tableau', index: 0, count: 1 }, { pile: 'foundation', index: 1 }), null, 'a two before the ace');
  let next = move(state, { pile: 'waste', index: 0 }, { pile: 'foundation', index: 1 });
  next = move(next, { pile: 'tableau', index: 0, count: 1 }, { pile: 'foundation', index: 1 });
  assert.deepEqual(next.foundations[1], [card(1, 1), card(2, 1)]);
  assert.equal(next.score, 20);
  assert.equal(move(next, { pile: 'foundation', index: 1 }, { pile: 'foundation', index: 0 }), null);
});

test('a tap sends a card home first, else to the first column that takes it', () => {
  const state = emptyTable();
  state.waste = [card(1, 0)];
  state.tableau[0] = [card(8, 1)];
  state.tableau[1] = [card(7, 0)];
  state.tableau[2] = [card(13, 3)];
  complete(state);
  assert.deepEqual(bestTarget(state, { pile: 'waste', index: 0 }), { pile: 'foundation', index: 0 });
  assert.deepEqual(bestTarget(state, { pile: 'tableau', index: 1, count: 1 }), { pile: 'tableau', index: 0 });
  assert.equal(bestTarget(state, { pile: 'tableau', index: 2, count: 1 }), null, 'a lone king stays where it is');
});

test('hints prefer foundations, then uncovering cards, then the stock', () => {
  const state = emptyTable();
  state.tableau[0] = [card(5, 0), card(8, 3), card(7, 1)];
  state.hidden[0] = 1;
  state.tableau[1] = [card(9, 2)];
  state.tableau[2] = [card(1, 3)];
  complete(state);
  assert.deepEqual(findHint(state).to, { pile: 'foundation', index: 3 });
  const after = move(state, { pile: 'tableau', index: 2, count: 1 }, { pile: 'foundation', index: 3 });
  assert.deepEqual(findHint(after), { from: { pile: 'tableau', index: 0, count: 2 }, to: { pile: 'tableau', index: 1 } });
  assert.ok(findHint(complete({ ...emptyTable(), tableau: [[card(5, 0)], [], [], [], [], [], []] })).draw, 'nothing to move: turn the stock');
});

test('safe cards go home: aces, twos, and cards nobody can still use', () => {
  const state = emptyTable();
  state.tableau[0] = [card(1, 2)];
  complete(state);
  assert.deepEqual(safeHome(state).foundations[2], [card(1, 2)]);
  const later = emptyTable();
  later.foundations = [[card(1, 0), card(2, 0)], [card(1, 1), card(2, 1)], [card(1, 2), card(2, 2)], [card(1, 3)]];
  later.tableau[0] = [card(3, 1)]; // 3♥: black foundations are at 2 and 1 — the 2♣ could still want it
  later.tableau[1] = [card(2, 3)];
  complete(later);
  const next = safeHome(later);
  assert.deepEqual(next.foundations[3], [card(1, 3), card(2, 3)], 'the 2♣ goes first');
  assert.deepEqual(safeHome(next).foundations[1].length, 3, 'now the 3♥ is safe');
});

test('finishing: everything face up plays itself home', () => {
  const state = emptyTable();
  for (let s = 0; s < 4; s += 1) state.tableau[s] = Array.from({ length: 13 }, (_, i) => card(13 - i, s));
  assert.ok(validState(state));
  assert.ok(canFinish(state));
  let current = state;
  for (let k = 0; k < 52; k += 1) current = finishStep(current);
  assert.ok(isWon(current));
  assert.equal(finishStep(current), null);
});

test('saved states are checked', () => {
  const state = deal(5);
  assert.ok(validState(JSON.parse(JSON.stringify(state))));
  assert.equal(validState({ ...state, stock: state.stock.slice(1) }), false, 'a card missing');
  assert.equal(validState({ ...state, hidden: [0, 1, 2, 3, 4, 5, 9] }), false);
  assert.equal(validState({ ...state, foundations: [[card(2, 0)], [], [], []], stock: state.stock.filter((c) => c !== card(2, 0)) }), false);
  assert.equal(validState({ ...state, draw: 2 }), false);
  assert.equal(validState(null), false);
});
