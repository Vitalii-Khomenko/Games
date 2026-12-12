// Solitaire (Klondike): pure rules. No DOM; unit-tested in tests/core.test.mjs.
//
// A card is a number 0–51: suit = floor(card / 13) (0 spades, 1 hearts, 2 diamonds, 3 clubs), rank = card % 13 + 1
// (1 ace … 11 jack, 12 queen, 13 king). The state is plain JSON:
//   { draw: 1 | 3, stock: [cards, top last], waste: [cards, top last], foundations: [[cards] × 4, by suit],
//     tableau: [[cards] × 7, top last], hidden: [face-down count per column], score, moves, passes }
import { createRng } from '../../../shared/kit.js';

export const SUITS = ['spades', 'hearts', 'diamonds', 'clubs'];
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export const suitOf = (card) => Math.floor(card / 13);
export const rankOf = (card) => (card % 13) + 1;
export const isRed = (card) => suitOf(card) === 1 || suitOf(card) === 2;
export const cardName = (card) => RANKS[rankOf(card) - 1] + ' of ' + SUITS[suitOf(card)];

export const POINTS = { toFoundation: 10, wasteToTableau: 5, turnOver: 5, fromFoundation: -15, recycle: { 1: -100, 3: -20 } };

/** A shuffled deal from a seed: 28 cards in seven columns (1 … 7, only the top face up), the rest in the stock. */
export function deal(seed, draw = 1) {
  const rng = createRng(seed >>> 0);
  const deck = Array.from({ length: 52 }, (_, i) => i);
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const tableau = [];
  for (let col = 0; col < 7; col += 1) tableau.push(deck.splice(0, col + 1));
  return {
    draw: draw === 3 ? 3 : 1, stock: deck, waste: [], foundations: [[], [], [], []], tableau, hidden: [0, 1, 2, 3, 4, 5, 6],
    score: 0, moves: 0, passes: 0
  };
}

const clone = (s) => ({
  ...s, stock: s.stock.slice(), waste: s.waste.slice(), foundations: s.foundations.map((f) => f.slice()), tableau: s.tableau.map((t) => t.slice()),
  hidden: s.hidden.slice()
});
const topCard = (pile) => pile[pile.length - 1];

/** Can `card` go on a tableau column? Kings on empty columns; else one rank lower and the other colour. */
export function fitsTableau(state, card, col) {
  const column = state.tableau[col];
  if (!column.length) return rankOf(card) === 13;
  if (column.length <= state.hidden[col]) return false;
  const under = topCard(column);
  return rankOf(under) === rankOf(card) + 1 && isRed(under) !== isRed(card);
}

/** Can `card` go on its foundation? The next rank of its suit. */
export const fitsFoundation = (state, card) => state.foundations[suitOf(card)].length === rankOf(card) - 1;

/** Turns the stock: `draw` cards to the waste, or the whole waste back when the stock is empty. Null if both are empty. */
export function drawCards(state) {
  if (!state.stock.length && !state.waste.length) return null;
  const next = clone(state);
  if (!next.stock.length) {
    next.stock = next.waste.reverse();
    next.waste = [];
    next.passes += 1;
    next.score = Math.max(0, next.score + POINTS.recycle[next.draw]);
  } else {
    for (let k = 0; k < next.draw && next.stock.length; k += 1) next.waste.push(next.stock.pop());
  }
  next.moves += 1;
  return next;
}

/**
 * The cards a move would lift: from { pile: 'waste' | 'foundation' | 'tableau', index, count } — only the waste's or
 * a foundation's top card, or a face-up run from a column. Empty if not allowed.
 */
export function lifted(state, from) {
  if (from.pile === 'waste') return state.waste.length ? [topCard(state.waste)] : [];
  if (from.pile === 'foundation') return state.foundations[from.index]?.length ? [topCard(state.foundations[from.index])] : [];
  const column = state.tableau[from.index];
  const count = from.count ?? 1;
  if (!column || count < 1 || count > column.length - state.hidden[from.index]) return [];
  return column.slice(column.length - count);
}

/** Makes a move; returns the new state, or null if it is not allowed. `to`: { pile: 'foundation' | 'tableau', index }. */
export function move(state, from, to) {
  const cards = lifted(state, from);
  if (!cards.length) return null;
  if (from.pile === to.pile && from.index === to.index) return null;
  if (to.pile === 'foundation') {
    if (cards.length !== 1 || suitOf(cards[0]) !== to.index || !fitsFoundation(state, cards[0])) return null;
  } else if (to.pile === 'tableau') {
    if (to.index < 0 || to.index > 6 || !fitsTableau(state, cards[0], to.index)) return null;
  } else return null;

  const next = clone(state);
  if (from.pile === 'waste') next.waste.pop();
  else if (from.pile === 'foundation') next.foundations[from.index].pop();
  else next.tableau[from.index].splice(next.tableau[from.index].length - cards.length);
  if (to.pile === 'foundation') next.foundations[to.index].push(cards[0]);
  else next.tableau[to.index].push(...cards);

  if (to.pile === 'foundation' && from.pile !== 'foundation') next.score += POINTS.toFoundation;
  if (from.pile === 'waste' && to.pile === 'tableau') next.score += POINTS.wasteToTableau;
  if (from.pile === 'foundation') next.score = Math.max(0, next.score + POINTS.fromFoundation);
  // A column whose face-up cards are all gone shows its next card.
  if (from.pile === 'tableau') {
    const col = from.index;
    if (next.hidden[col] > 0 && next.hidden[col] >= next.tableau[col].length) {
      next.hidden[col] = next.tableau[col].length - 1;
      next.score += POINTS.turnOver;
    }
  }
  next.moves += 1;
  return next;
}

/** Where a tap on a card sends it: its foundation first (a single top card), else the first column that takes it. */
export function bestTarget(state, from) {
  const cards = lifted(state, from);
  if (!cards.length) return null;
  if (cards.length === 1 && from.pile !== 'foundation' && fitsFoundation(state, cards[0])) return { pile: 'foundation', index: suitOf(cards[0]) };
  // Prefer a column with cards over an empty one, and do not shuffle a king from one empty spot to another.
  const order = [0, 1, 2, 3, 4, 5, 6].filter((col) => !(from.pile === 'tableau' && col === from.index));
  const filled = order.filter((col) => state.tableau[col].length && fitsTableau(state, cards[0], col));
  if (filled.length) return { pile: 'tableau', index: filled[0] };
  const kingFromBottom = from.pile === 'tableau' && cards.length === state.tableau[from.index].length;
  if (!kingFromBottom) {
    const empty = order.find((col) => !state.tableau[col].length && fitsTableau(state, cards[0], col));
    if (empty !== undefined) return { pile: 'tableau', index: empty };
  }
  return null;
}

/**
 * A useful move, for the Hint button: to a foundation; a run that uncovers a face-down card or empties a column for a
 * king; the waste card to a column; else turning the stock. Null if nothing is left at all.
 */
export function findHint(state) {
  const candidates = [];
  for (let col = 0; col < 7; col += 1) {
    const column = state.tableau[col];
    if (!column.length) continue;
    const from = { pile: 'tableau', index: col, count: 1 };
    if (fitsFoundation(state, topCard(column))) candidates.push({ from, to: { pile: 'foundation', index: suitOf(topCard(column)) }, weight: 5 });
  }
  if (state.waste.length && fitsFoundation(state, topCard(state.waste))) {
    candidates.push({ from: { pile: 'waste', index: 0 }, to: { pile: 'foundation', index: suitOf(topCard(state.waste)) }, weight: 4 });
  }
  for (let col = 0; col < 7; col += 1) {
    const column = state.tableau[col];
    const up = column.length - state.hidden[col];
    if (!up) continue;
    // Only the whole face-up run is worth moving between columns: it uncovers a card or frees the column.
    const from = { pile: 'tableau', index: col, count: up };
    const card = column[column.length - up];
    const reveals = state.hidden[col] > 0;
    for (let to = 0; to < 7; to += 1) {
      if (to === col || !fitsTableau(state, card, to)) continue;
      if (!state.tableau[to].length && !reveals) continue; // a king from one empty column to another
      candidates.push({ from, to: { pile: 'tableau', index: to }, weight: reveals ? 3 : 1 });
    }
  }
  if (state.waste.length) {
    const card = topCard(state.waste);
    for (let to = 0; to < 7; to += 1) {
      if (fitsTableau(state, card, to)) candidates.push({ from: { pile: 'waste', index: 0 }, to: { pile: 'tableau', index: to }, weight: 2 });
    }
  }
  candidates.sort((a, b) => b.weight - a.weight);
  if (candidates.length) return { from: candidates[0].from, to: candidates[0].to };
  if (state.stock.length || state.waste.length) return { draw: true };
  return null;
}

export const isWon = (state) => state.foundations.every((f) => f.length === 13);

/** Everything face up and the stock and waste empty: the rest can be played to the foundations without thought. */
export const canFinish = (state) => !state.stock.length && !state.waste.length && state.hidden.every((h) => h === 0) && !isWon(state);

/** The next card to send home when finishing: the lowest top card that fits its foundation. */
export function finishStep(state) {
  let bestCol = -1;
  for (let col = 0; col < 7; col += 1) {
    const card = topCard(state.tableau[col]);
    if (card === undefined || !fitsFoundation(state, card)) continue;
    if (bestCol < 0 || rankOf(card) < rankOf(topCard(state.tableau[bestCol]))) bestCol = col;
  }
  return bestCol < 0 ? null : move(state, { pile: 'tableau', index: bestCol, count: 1 }, { pile: 'foundation', index: suitOf(topCard(state.tableau[bestCol])) });
}

/** Checks a saved state: every card exactly once, foundations in order, face-down counts in range. */
export function validState(raw) {
  if (!raw || typeof raw !== 'object' || (raw.draw !== 1 && raw.draw !== 3)) return false;
  const piles = [raw.stock, raw.waste, ...(raw.foundations ?? []), ...(raw.tableau ?? [])];
  if (!Array.isArray(raw.foundations) || raw.foundations.length !== 4 || !Array.isArray(raw.tableau) || raw.tableau.length !== 7) return false;
  if (!piles.every(Array.isArray)) return false;
  const all = piles.flat();
  if (all.length !== 52 || new Set(all).size !== 52 || !all.every((c) => Number.isInteger(c) && c >= 0 && c < 52)) return false;
  if (!raw.foundations.every((f, s) => f.every((c, i) => suitOf(c) === s && rankOf(c) === i + 1))) return false;
  if (!Array.isArray(raw.hidden) || raw.hidden.length !== 7) return false;
  if (!raw.hidden.every((h, col) => Number.isInteger(h) && h >= 0 && (h < raw.tableau[col].length || (h === 0 && !raw.tableau[col].length)))) return false;
  return ['score', 'moves', 'passes'].every((key) => Number.isInteger(raw[key]) && raw[key] >= 0);
}

/**
 * A card that can go home with no loss: an ace or a two, or a card whose two foundations of the other colour are
 * at most one rank behind (so nothing could still need it to build on). Returns the new state, or null.
 */
export function safeHome(state) {
  const safe = (card) => {
    if (!fitsFoundation(state, card)) return false;
    const rank = rankOf(card);
    if (rank <= 2) return true;
    const others = isRed(card) ? [0, 3] : [1, 2];
    return others.every((s) => state.foundations[s].length >= rank - 1);
  };
  if (state.waste.length && safe(topCard(state.waste))) return move(state, { pile: 'waste', index: 0 }, { pile: 'foundation', index: suitOf(topCard(state.waste)) });
  for (let col = 0; col < 7; col += 1) {
    const card = topCard(state.tableau[col]);
    if (card !== undefined && state.tableau[col].length > state.hidden[col] && safe(card)) {
      return move(state, { pile: 'tableau', index: col, count: 1 }, { pile: 'foundation', index: suitOf(card) });
    }
  }
  return null;
}
