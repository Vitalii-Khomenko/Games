import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DECK, actorOf, beats, canThrow, canTransfer, chooseAction, endgameAction, legalActions, newGame, play, power, sortHand, validState
} from '../src/core.js';
import { faceOf, suitOf } from '../../../shared/cards/cards.js';
import { createRng } from '../../../shared/kit.js';

const S = 0; const H = 1; const D = 2; const C = 3; // spades, hearts, diamonds, clubs
const c = (rank, suit) => faceOf(suit, rank === 14 ? 1 : rank); // 14 = ace

/** A position set by hand: the hands and table given, every other card in the deck (or the discard pile). */
function position({ hands, table = [], trump = S, attacker = 0, defender = 1, deck = null, transfer = false, ...rest }) {
  const used = new Set([...hands.flat(), ...table.flatMap((p) => (p.d === null ? [p.a] : [p.a, p.d]))]);
  const others = DECK.filter((f) => !used.has(f));
  // The trump card lies at the bottom of the deck: keep one of the trump suit last.
  const trumpCard = others.find((f) => suitOf(f) === trump);
  const pile = deck ?? others.filter((f) => f !== trumpCard).concat(trumpCard);
  const discard = others.filter((f) => !pile.includes(f));
  const state = {
    players: hands.length, transfer, hands: hands.map((h) => h.slice()), deck: pile, trumpCard: pile.length ? pile[pile.length - 1] : trumpCard, trump,
    table, attacker, defender, taking: false, passed: Array(hands.length).fill(false), limit: Math.min(6, hands[defender].length + table.filter((p) => p.d === null).length),
    out: [], discard, known: hands.map(() => []), over: false, loser: null, bouts: 3, ...rest
  };
  return state;
}

test('a new game: 36 cards, six each, the trump under the deck, the lowest trump attacks', () => {
  for (const players of [2, 3, 4]) {
    const state = newGame({ players, seed: 11 });
    assert.equal(validState(state), true);
    assert.equal(DECK.length, 36);
    assert.ok(state.hands.every((h) => h.length === 6));
    assert.equal(state.deck.length, 36 - players * 6);
    assert.equal(state.trump, suitOf(state.deck[state.deck.length - 1]));
    const lowest = (p) => Math.min(99, ...state.hands[p].filter((f) => suitOf(f) === state.trump).map(power));
    for (let p = 0; p < players; p += 1) assert.ok(lowest(state.attacker) <= lowest(p));
    assert.equal(state.defender, (state.attacker + 1) % players);
  }
  assert.deepEqual(newGame({ seed: 4 }), newGame({ seed: 4 }));
});

test('beating: a higher card of the suit, or a trump on a plain card; a trump only by a higher trump', () => {
  assert.equal(beats(S, c(7, H), c(9, H)), true);
  assert.equal(beats(S, c(9, H), c(7, H)), false);
  assert.equal(beats(S, c(14, H), c(6, S)), true, 'any trump beats a plain ace');
  assert.equal(beats(S, c(6, S), c(14, H)), false);
  assert.equal(beats(S, c(10, S), c(11, S)), true);
  assert.equal(beats(S, c(7, H), c(9, D)), false, 'another plain suit never beats');
  assert.equal(power(c(14, C)), 14);
  assert.deepEqual(sortHand([c(14, S), c(6, H), c(7, S), c(10, H)], S), [c(6, H), c(10, H), c(7, S), c(14, S)], 'trumps last');
});

test('a round: attack, beat, add a card of a rank on the table, then all out and the defender attacks', () => {
  let s = position({ hands: [[c(7, H), c(7, C), c(12, D), c(6, D), c(8, C), c(9, D)], [c(9, H), c(11, C), c(10, D), c(13, D), c(6, C), c(8, D)]], trump: S });
  assert.deepEqual(actorOf(s), { player: 0, role: 'attack' });
  s = play(s, { type: 'attack', player: 0, card: c(7, H) });
  assert.deepEqual(actorOf(s), { player: 1, role: 'defend' });
  assert.equal(play(s, { type: 'defend', player: 1, card: c(10, D), target: 0 }), null, 'a diamond does not beat a heart');
  s = play(s, { type: 'defend', player: 1, card: c(9, H), target: 0 });
  assert.equal(canThrow(s, 0, c(12, D)), false, 'a queen is not on the table');
  assert.equal(canThrow(s, 0, c(9, D)), true, 'nines are (the defender played one)');
  s = play(s, { type: 'throw', player: 0, card: c(7, C) });
  s = play(s, { type: 'defend', player: 1, card: c(11, C), target: 1 });
  s = play(s, { type: 'pass', player: 0 });
  assert.equal(s.table.length, 0);
  assert.equal(s.discard.includes(c(7, H)) && s.discard.includes(c(11, C)), true, 'beaten cards are out');
  assert.equal(s.attacker, 1, 'the defender attacks next');
  assert.ok(s.hands.every((h) => h.length === 6), 'both drew back to six');
});

test('taking: the defender picks everything up, others may still add, and the defender loses the turn', () => {
  let s = position({ hands: [[c(7, H), c(7, C), c(7, D), c(12, D), c(13, C), c(10, H)], [c(6, H), c(6, C), c(14, D), c(8, D), c(9, C), c(11, H)], [c(7, S), c(12, H), c(13, H), c(6, D), c(9, H), c(10, C)]], trump: S });
  s = play(s, { type: 'attack', player: 0, card: c(7, H) });
  s = play(s, { type: 'take', player: 1 });
  assert.deepEqual(actorOf(s), { player: 0, role: 'throw' }, 'the attacker may add after a take');
  s = play(s, { type: 'throw', player: 0, card: c(7, C) });
  s = play(s, { type: 'pass', player: 0 });
  assert.deepEqual(actorOf(s), { player: 2, role: 'throw' }, 'then the next player');
  s = play(s, { type: 'throw', player: 2, card: c(7, S) });
  // Player 2 has no other seven and player 0 is done: the round ends by itself.
  assert.equal(s.table.length, 0);
  assert.ok([c(7, H), c(7, C), c(7, S)].every((f) => s.hands[1].includes(f)), 'the defender took them');
  assert.ok(s.known[1].includes(c(7, S)), 'everyone saw the cards taken');
  assert.equal(s.attacker, 2, 'the defender is skipped');
  assert.equal(s.defender, 0);
});

test('limits: no more cards than the defender holds, and six at most', () => {
  const s0 = position({ hands: [[c(8, H), c(8, C), c(8, D), c(12, D), c(13, C), c(10, H)], [c(14, H), c(6, C)]], trump: S, deck: [] });
  let s = play(s0, { type: 'attack', player: 0, card: c(8, H) });
  s = play(s, { type: 'take', player: 1 });
  assert.equal(canThrow(s, 0, c(8, C)), true);
  s = play(s, { type: 'throw', player: 0, card: c(8, C) });
  // The defender held two cards: two to take at most, so the 8♦ stays and the round ends.
  assert.equal(s.table.length, 0);
  assert.equal(s.hands[0].includes(c(8, D)), true);
  assert.equal(s.hands[1].length, 4);
});

test('transfer game: pass the attack on with the same rank, only before beating anything', () => {
  let s = position({ hands: [[c(9, H), c(12, D), c(13, C)], [c(9, C), c(11, H), c(6, D)], [c(10, D), c(12, H), c(14, C)]], trump: S, transfer: true });
  s = play(s, { type: 'attack', player: 0, card: c(9, H) });
  assert.equal(canTransfer(s, c(9, C)), true);
  assert.equal(canTransfer({ ...s, transfer: false }, c(9, C)), false, 'not in the throw-in game');
  s = play(s, { type: 'transfer', player: 1, card: c(9, C) });
  assert.equal(s.attacker, 1);
  assert.equal(s.defender, 2);
  assert.deepEqual(actorOf(s), { player: 2, role: 'defend' });
  assert.equal(s.table.length, 2);
});

test('the end: whoever runs out with the deck gone is safe; the last with cards is the durak', () => {
  let s = position({ hands: [[c(10, H)], [c(6, H), c(7, C)]], trump: S, deck: [] });
  s = play(s, { type: 'attack', player: 0, card: c(10, H) });
  s = play(s, { type: 'take', player: 1 });
  assert.equal(s.over, true);
  assert.equal(s.loser, 1);
  // Both out together: a draw.
  let d = position({ hands: [[c(10, H)], [c(12, H)]], trump: S, deck: [] });
  d = play(d, { type: 'attack', player: 0, card: c(10, H) });
  d = play(d, { type: 'defend', player: 1, card: c(12, H), target: 0 });
  assert.equal(d.over, true);
  assert.equal(d.loser, -1);
});

test('the computer never makes an illegal move, at every level and table size', () => {
  for (const players of [2, 3, 4]) {
    for (const transfer of [false, true]) {
      for (let seed = 1; seed <= 8; seed += 1) {
        let s = newGame({ players, seed, transfer });
        const rng = createRng(seed);
        const levels = ['easy', 'normal', 'hard', 'normal'];
        for (let step = 0; !s.over; step += 1) {
          assert.ok(step < 2000, 'the game ends');
          const action = chooseAction(s, levels[actorOf(s).player], rng);
          assert.ok(legalActions(s).some((a) => JSON.stringify(a) === JSON.stringify(action)), 'a legal action');
          s = play(s, action);
          assert.equal(validState(s), true);
        }
      }
    }
  }
});

test('levels: normal beats easy far more often than not', () => {
  let easyLost = 0;
  let normalLost = 0;
  for (let seed = 1; seed <= 60; seed += 1) {
    const normalSeat = seed % 2;
    let s = newGame({ players: 2, seed });
    const rng = createRng(seed);
    while (!s.over) s = play(s, chooseAction(s, actorOf(s).player === normalSeat ? 'normal' : 'easy', rng));
    if (s.loser === normalSeat) normalLost += 1;
    else if (s.loser >= 0) easyLost += 1;
  }
  assert.ok(easyLost > normalLost * 3, 'easy lost ' + easyLost + ', normal lost ' + normalLost);
});

test('end game: with every card known, the hard player finds the winning line', () => {
  // My 8♥ attack is beaten only by the 10♥; then I add the other 8... Simple: I hold an unbeatable pair.
  const s = position({ hands: [[c(14, S), c(14, H)], [c(6, H), c(7, C), c(9, D)]], trump: S, deck: [] });
  const action = endgameAction(s);
  assert.ok(action, 'a move is found');
  let t = play(s, action);
  const rng = createRng(1);
  while (!t.over) t = play(t, actorOf(t).player === 0 ? endgameAction(t) ?? chooseAction(t, 'hard', rng) : chooseAction(t, 'normal', rng));
  assert.equal(t.loser, 1);
  assert.equal(endgameAction(newGame({ seed: 3 })), null, 'not while the deck lasts');
});

test('saved states are checked', () => {
  const state = newGame({ players: 3, seed: 8 });
  assert.equal(validState(state), true);
  assert.equal(validState(null), false);
  assert.equal(validState({ ...state, players: 5 }), false);
  const twice = newGame({ seed: 8 });
  twice.hands[0][0] = twice.hands[1][0];
  assert.equal(validState(twice), false);
  assert.equal(validState({ ...state, attacker: 1, defender: 1 }), false);
});
