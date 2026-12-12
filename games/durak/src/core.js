// Durak: pure rules and the computer players. No DOM; unit-tested in tests/core.test.mjs.
//
// A 36-card deck (six to ace) of card faces from the cards kit (shared/cards/cards.js). Player 0 is the person,
// 1–3 are the computer. The state is plain JSON:
//   { players, transfer, hands: [[faces]], deck: [faces, drawn from the front; the last one is the trump card],
//     trumpCard, trump, table: [{ a: attack face, d: defence face | null }], attacker, defender, taking, passed: [bool],
//     limit, out: [players in the order they finished], discard: [faces], known: [[faces each player is known to hold]],
//     over, loser (player, or -1 for a draw), bouts }
import { createRng } from '../../../shared/kit.js';
import { rankOf, shuffleDeck, suitOf } from '../../../shared/cards/cards.js';

export const HAND = 6;
export const MAX_TABLE = 6;
export const LEVELS = ['easy', 'normal', 'hard'];

/** Card strength in Durak: six lowest, ace highest. */
export const power = (face) => (rankOf(face) === 1 ? 14 : rankOf(face));
/** The 36 faces of the deck: six to king and the ace of every suit. */
export const DECK = Array.from({ length: 52 }, (_, f) => f).filter((f) => power(f) >= 6);

/** Does `defence` beat `attack`? A higher card of the same suit, or any trump on a card that is not a trump. */
export function beats(trump, attack, defence) {
  if (suitOf(defence) === suitOf(attack)) return power(defence) > power(attack);
  return suitOf(defence) === trump && suitOf(attack) !== trump;
}

/** Sorts a hand for show: by suit (trumps last), low to high. */
export function sortHand(hand, trump) {
  const key = (f) => (suitOf(f) === trump ? 4 : suitOf(f)) * 20 + power(f);
  return hand.slice().sort((a, b) => key(a) - key(b));
}

/** A new game: shuffle, six cards each, the last card of the deck shows the trump. The lowest trump attacks first. */
export function newGame({ players = 2, seed = 1, transfer = false } = {}) {
  const count = Math.min(4, Math.max(2, players));
  const deck = shuffleDeck(DECK.slice(), createRng(seed >>> 0));
  const hands = Array.from({ length: count }, () => []);
  for (let round = 0; round < HAND; round += 1) for (let p = 0; p < count; p += 1) hands[p].push(deck.shift());
  const trumpCard = deck[deck.length - 1];
  const trump = suitOf(trumpCard);
  let attacker = 0;
  let lowest = 99;
  hands.forEach((hand, p) => {
    for (const f of hand) {
      if (suitOf(f) === trump && power(f) < lowest) {
        lowest = power(f);
        attacker = p;
      }
    }
  });
  const state = {
    players: count, transfer: Boolean(transfer), hands, deck, trumpCard, trump, table: [], attacker, defender: (attacker + 1) % count,
    taking: false, passed: Array(count).fill(false), limit: 0, out: [], discard: [], known: hands.map(() => []), over: false, loser: null, bouts: 0
  };
  state.limit = Math.min(MAX_TABLE, state.hands[state.defender].length);
  return state;
}

const clone = (s) => ({
  ...s, hands: s.hands.map((h) => h.slice()), deck: s.deck.slice(), table: s.table.map((p) => ({ ...p })), passed: s.passed.slice(),
  out: s.out.slice(), discard: s.discard.slice(), known: s.known.map((k) => k.slice())
});
const isActive = (state, p) => !state.out.includes(p);
/** The next player still in the game after `p`, going round the table. */
export function nextActive(state, p) {
  for (let k = 1; k <= state.players; k += 1) {
    const q = (p + k) % state.players;
    if (isActive(state, q)) return q;
  }
  return p;
}

/** The players who may add cards, in the order they are asked: the attacker, then round the table, not the defender. */
export function throwOrder(state) {
  const order = [];
  for (let k = 0; k < state.players; k += 1) {
    const p = (state.attacker + k) % state.players;
    if (p !== state.defender && isActive(state, p) && state.hands[p].length) order.push(p);
  }
  return order;
}

const ranksOnTable = (state) => new Set(state.table.flatMap((pair) => (pair.d === null ? [pair.a] : [pair.a, pair.d])).map(power));
const uncovered = (state) => state.table.filter((pair) => pair.d === null).length;

/** Can `player` add `face` to the table now (an attack on an empty table, else a card of a rank already there)? */
export function canThrow(state, player, face) {
  if (state.over || player === state.defender || !state.hands[player].includes(face)) return false;
  if (state.table.length >= state.limit) return false;
  if (!state.taking && uncovered(state) + 1 > state.hands[state.defender].length) return false;
  if (!state.table.length) return player === state.attacker;
  return ranksOnTable(state).has(power(face));
}

/** Can the defender pass the attack on with `face` (transfer game, nothing beaten yet, same rank, room next door)? */
export function canTransfer(state, face) {
  if (!state.transfer || state.taking || !state.table.length || state.table.some((pair) => pair.d !== null)) return false;
  if (!state.hands[state.defender].includes(face) || !state.table.every((pair) => power(pair.a) === power(face))) return false;
  return state.hands[nextActive(state, state.defender)].length >= state.table.length + 1;
}

/** Who is to act and how: { player, role: 'attack' | 'defend' | 'throw' }, or null when the game is over. */
export function actorOf(state) {
  if (state.over) return null;
  if (!state.table.length) return { player: state.attacker, role: 'attack' };
  if (!state.taking && uncovered(state)) return { player: state.defender, role: 'defend' };
  const thrower = throwOrder(state).find((p) => !state.passed[p]);
  return thrower === undefined ? null : { player: thrower, role: 'throw' };
}

/** Every legal action for the player to act. */
export function legalActions(state) {
  const actor = actorOf(state);
  if (!actor) return [];
  const { player, role } = actor;
  const hand = state.hands[player];
  const actions = [];
  if (role === 'attack' || role === 'throw') {
    for (const card of hand) if (canThrow(state, player, card)) actions.push({ type: role, player, card });
    if (role === 'throw') actions.push({ type: 'pass', player });
    return actions;
  }
  state.table.forEach((pair, target) => {
    if (pair.d !== null) return;
    for (const card of hand) if (beats(state.trump, pair.a, card)) actions.push({ type: 'defend', player, card, target });
  });
  for (const card of hand) if (canTransfer(state, card)) actions.push({ type: 'transfer', player, card });
  actions.push({ type: 'take', player });
  return actions;
}

const removeCard = (hand, face) => hand.splice(hand.indexOf(face), 1);
const forget = (state, player, face) => {
  const i = state.known[player].indexOf(face);
  if (i >= 0) state.known[player].splice(i, 1);
};

/** Applies an action for the player to act; returns the new state (bouts finished, cards drawn), or null if illegal. */
export function play(state, action) {
  const actor = actorOf(state);
  if (!actor || action.player !== actor.player) return null;
  const next = clone(state);
  const { player, card } = action;
  switch (action.type) {
    case 'attack':
    case 'throw':
      if (action.type !== actor.role || !canThrow(state, player, card)) return null;
      removeCard(next.hands[player], card);
      forget(next, player, card);
      next.table.push({ a: card, d: null });
      break;
    case 'defend': {
      const pair = next.table[action.target];
      if (actor.role !== 'defend' || !pair || pair.d !== null || !next.hands[player].includes(card) || !beats(next.trump, pair.a, card)) return null;
      removeCard(next.hands[player], card);
      forget(next, player, card);
      pair.d = card;
      next.passed.fill(false); // a new rank on the table: everyone may add again
      break;
    }
    case 'transfer':
      if (actor.role !== 'defend' || !canTransfer(state, card)) return null;
      removeCard(next.hands[player], card);
      forget(next, player, card);
      next.table.push({ a: card, d: null });
      next.attacker = player;
      next.defender = nextActive(next, player);
      next.limit = Math.min(MAX_TABLE, next.hands[next.defender].length);
      next.passed.fill(false);
      break;
    case 'take':
      if (actor.role !== 'defend') return null;
      next.taking = true;
      next.passed.fill(false);
      break;
    case 'pass':
      if (actor.role !== 'throw') return null;
      next.passed[player] = true;
      break;
    default:
      return null;
  }
  return settle(next);
}

/** Skips throwers with nothing to add, and finishes the bout once nobody can or will. */
function settle(state) {
  for (;;) {
    const actor = actorOf(state);
    if (!actor) return state.over ? state : endBout(state);
    if (actor.role !== 'throw') return state;
    if (state.hands[actor.player].some((card) => canThrow(state, actor.player, card))) return state;
    state.passed[actor.player] = true;
  }
}

function endBout(state) {
  const took = state.taking;
  const cards = state.table.flatMap((pair) => (pair.d === null ? [pair.a] : [pair.a, pair.d]));
  if (took) {
    state.hands[state.defender].push(...cards);
    state.known[state.defender].push(...cards);
  } else state.discard.push(...cards);
  // Draw up to six: the attacker first, then the others in order, the defender last.
  const order = [];
  for (let k = 0; k < state.players; k += 1) {
    const p = (state.attacker + k) % state.players;
    if (p !== state.defender && isActive(state, p)) order.push(p);
  }
  order.push(state.defender);
  for (const p of order) while (state.hands[p].length < HAND && state.deck.length) state.hands[p].push(state.deck.shift());
  state.table = [];
  state.taking = false;
  state.passed.fill(false);
  state.bouts += 1;
  // With the deck gone, a player without cards is out.
  if (!state.deck.length) {
    for (let k = 0; k < state.players; k += 1) {
      const p = (state.attacker + k) % state.players;
      if (!state.hands[p].length && !state.out.includes(p)) state.out.push(p);
    }
  }
  const left = [...Array(state.players).keys()].filter((p) => isActive(state, p));
  if (left.length <= 1) {
    state.over = true;
    state.loser = left.length ? left[0] : -1;
    return state;
  }
  const from = took ? nextActive(state, state.defender) : isActive(state, state.defender) ? state.defender : nextActive(state, state.defender);
  state.attacker = from;
  state.defender = nextActive(state, from);
  state.limit = Math.min(MAX_TABLE, state.hands[state.defender].length);
  return state;
}

/* ---------- the computer players ---------- */

const isTrump = (state, face) => suitOf(face) === state.trump;
/** What a card costs to give away: trumps much more, then by strength. */
const cost = (state, face) => power(face) + (isTrump(state, face) ? 13 : 0);

/** Cards nobody can see from `player`'s seat: not in their hand, not on the table, not discarded, not the trump card. */
function unseen(state, player) {
  const seen = new Set([...state.hands[player], ...state.discard, ...state.table.flatMap((p) => [p.a, p.d]).filter((f) => f !== null)]);
  if (state.deck.length) seen.add(state.trumpCard);
  return DECK.filter((f) => !seen.has(f));
}

/** The cheapest card that beats `attack`, or null. */
function cheapestBeat(state, hand, attack) {
  let best = null;
  for (const card of hand) if (beats(state.trump, attack, card) && (best === null || cost(state, card) < cost(state, best))) best = card;
  return best;
}

/** A plan to beat every uncovered card: [{ card, target }] in order, or null if some card cannot be beaten. */
function defencePlan(state, hand) {
  const left = hand.slice();
  const plan = [];
  // The strongest attacks first, so cheap cards are not wasted on them.
  const targets = state.table.map((pair, target) => ({ pair, target })).filter(({ pair }) => pair.d === null)
    .sort((x, y) => cost(state, y.pair.a) - cost(state, x.pair.a));
  for (const { pair, target } of targets) {
    const card = cheapestBeat(state, left, pair.a);
    if (card === null) return null;
    left.splice(left.indexOf(card), 1);
    plan.push({ card, target });
  }
  return plan;
}

/**
 * End game with two players and no deck: every card is known (what is not in my hand, on the table or discarded is
 * in theirs), so search the rest of the game. Returns the best action for the player to act, or null if the search
 * runs past `budget` positions.
 */
export function endgameAction(state, budget = 30000) {
  const me = actorOf(state)?.player;
  if (me === undefined || state.deck.length || state.players - state.out.length !== 2) return null;
  const memo = new Map();
  let nodes = 0;
  const keyOf = (s) => s.hands.map((h) => h.slice().sort((a, b) => a - b).join(',')).join('/') + '|' + s.table.map((p) => p.a + ':' + p.d).join(',') +
    '|' + s.attacker + s.defender + (s.taking ? 'T' : '') + s.passed.map(Number).join('');
  // Value for `me`: 1 a win, -1 a loss, 0 a draw.
  const search = (s, alpha, beta) => {
    if (s.over) return s.loser === me ? -1 : s.loser === -1 ? 0 : 1;
    nodes += 1;
    if (nodes > budget) throw new Error('budget');
    const key = keyOf(s);
    if (memo.has(key)) return memo.get(key);
    const maximise = actorOf(s).player === me;
    let best = maximise ? -2 : 2;
    for (const action of distinctActions(s)) {
      const value = search(play(s, action), alpha, beta);
      if (maximise ? value > best : value < best) best = value;
      if (maximise) alpha = Math.max(alpha, best);
      else beta = Math.min(beta, best);
      if (alpha >= beta) break;
    }
    if (best > alpha && best < beta) memo.set(key, best); // only exact values are kept
    return best;
  };
  try {
    let best = null;
    let bestValue = -2;
    for (const action of distinctActions(state)) {
      const value = search(play(state, action), bestValue, 2);
      if (value > bestValue) {
        bestValue = value;
        best = action;
      }
      if (bestValue === 1) break;
    }
    return best;
  } catch {
    return null;
  }
}

/** Legal actions without twins: cards of the same rank and suit class (trump or not) that act alike are tried once. */
function distinctActions(state) {
  const seen = new Set();
  return legalActions(state).filter((a) => {
    const key = a.type + (a.card === undefined ? '' : ':' + a.card) + (a.target === undefined ? '' : '@' + a.target);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).sort((x, y) => (x.type === 'pass' || x.type === 'take' ? 1 : 0) - (y.type === 'pass' || y.type === 'take' ? 1 : 0));
}

/**
 * The computer's move for the player to act. `level`: easy (plays anything that is allowed, defends when it can),
 * normal (keeps trumps and high cards, takes rather than spend big trumps early, adds cheap cards), hard (also
 * counts cards: attacks with what the defender cannot beat, and in the end game empties its hand on purpose).
 */
export function chooseAction(state, level = 'normal', rng = Math.random) {
  const actor = actorOf(state);
  if (!actor) return null;
  const { player, role } = actor;
  const actions = legalActions(state);
  const hand = state.hands[player];
  const pick = (list) => list[Math.floor(rng() * list.length)];
  const deckLeft = state.deck.length;
  if (level === 'hard') {
    const exact = endgameAction(state);
    if (exact) return exact;
  }

  if (role === 'defend') {
    const defenceMoves = actions.filter((a) => a.type === 'defend');
    const transfers = actions.filter((a) => a.type === 'transfer');
    if (level === 'easy') {
      if (transfers.length && rng() < 0.3) return pick(transfers);
      return defenceMoves.length ? pick(defenceMoves) : { type: 'take', player };
    }
    // Pass it on with a cheap card of the same rank when allowed.
    const cheapTransfer = transfers.filter((a) => !isTrump(state, a.card) && power(a.card) <= (deckLeft ? 11 : 14))
      .sort((x, y) => cost(state, x.card) - cost(state, y.card))[0];
    if (cheapTransfer) return cheapTransfer;
    const plan = defencePlan(state, hand);
    if (!plan) return { type: 'take', player };
    const spent = plan.map((step) => step.card);
    const bigTrumps = spent.filter((f) => isTrump(state, f) && power(f) >= 11).length;
    const trumps = spent.filter((f) => isTrump(state, f)).length;
    // Early on, a few low cards are cheaper to take than a high trump is to spend.
    if (deckLeft > 8 && (bigTrumps > 0 || trumps > 1) && state.table.length <= 3) return { type: 'take', player };
    return { type: 'defend', player, card: plan[0].card, target: plan[0].target };
  }

  const throws = actions.filter((a) => a.type === 'attack' || a.type === 'throw');
  if (role === 'throw' && !throws.length) return { type: 'pass', player };
  if (level === 'easy') {
    if (role === 'attack') return throws.sort((x, y) => cost(state, x.card) - cost(state, y.card))[Math.floor(rng() * Math.min(3, throws.length))];
    return rng() < 0.45 ? pick(throws) : { type: 'pass', player };
  }

  const defender = state.defender;
  const theirCards = level === 'hard' && deckLeft === 0 && state.players === 2 ? unseen(state, player) : state.known[defender];
  const unbeatable = (face) => !theirCards.some((f) => beats(state.trump, face, f));
  const score = (face) => {
    let value = cost(state, face);
    const pairs = hand.filter((f) => power(f) === power(face)).length;
    if (pairs > 1 && !isTrump(state, face)) value -= 3; // a rank I can add again
    if (level === 'hard' && unbeatable(face)) value -= deckLeft ? 4 : 30;
    return value;
  };
  if (role === 'attack') return throws.sort((x, y) => score(x.card) - score(y.card))[0];

  // Adding cards: cheap ones always; anything once the deck is gone (an empty hand wins).
  const endGame = deckLeft === 0;
  const worth = throws.filter((a) => (endGame ? true : !isTrump(state, a.card) && power(a.card) <= (state.taking ? 11 : 10)))
    .sort((x, y) => score(x.card) - score(y.card));
  if (!worth.length) return { type: 'pass', player };
  if (endGame && level === 'normal' && isTrump(state, worth[0].card) && rng() < 0.5) return { type: 'pass', player };
  return worth[0];
}

/** Checks a saved state: every card of the deck exactly once, in range, with sane seats. */
export function validState(raw) {
  if (!raw || typeof raw !== 'object' || !Number.isInteger(raw.players) || raw.players < 2 || raw.players > 4) return false;
  if (!Array.isArray(raw.hands) || raw.hands.length !== raw.players || !raw.hands.every(Array.isArray)) return false;
  if (!Array.isArray(raw.deck) || !Array.isArray(raw.table) || !Array.isArray(raw.discard) || !Array.isArray(raw.out)) return false;
  if (!raw.table.every((pair) => pair && Number.isInteger(pair.a) && (pair.d === null || Number.isInteger(pair.d)))) return false;
  const all = [...raw.hands.flat(), ...raw.deck, ...raw.discard, ...raw.table.flatMap((pair) => (pair.d === null ? [pair.a] : [pair.a, pair.d]))];
  if (all.length !== 36 || new Set(all).size !== 36 || !all.every((f) => DECK.includes(f))) return false;
  if (!DECK.includes(raw.trumpCard) || raw.trump !== suitOf(raw.trumpCard)) return false;
  const seat = (p) => Number.isInteger(p) && p >= 0 && p < raw.players;
  if (!seat(raw.attacker) || !seat(raw.defender) || raw.attacker === raw.defender) return false;
  if (!Array.isArray(raw.passed) || raw.passed.length !== raw.players || !Array.isArray(raw.known) || raw.known.length !== raw.players) return false;
  return Number.isInteger(raw.limit) && typeof raw.taking === 'boolean' && typeof raw.over === 'boolean';
}
