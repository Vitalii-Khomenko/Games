// Spider: pure rules. No DOM; unit-tested in tests/core.test.mjs.
//
// Two decks, 104 cards with ids 0–103. With one suit all are spades, with two spades and hearts, with four the usual
// four: faceOfId(id, suits) gives the card face (0–51, cards kit: suit = ⌊face / 13⌋, rank = face % 13 + 1).
// The state is plain JSON:
//   { suits: 1 | 2 | 4, stock: [ids, the next deal last], tableau: [[ids] × 10, top last], hidden: [face-down count × 10],
//     done: [[13 ids, king first] for each finished run], score, moves }
import { createRng } from '../../../shared/kit.js';
import { rankOf, shuffleDeck, suitOf } from '../../../shared/cards/cards.js';

export const COLUMNS = 10;
export const RUNS = 8;
export const POINTS = { start: 500, move: -1, run: 100 };
const SUIT_SETS = { 1: [0], 2: [0, 1], 4: [0, 1, 2, 3] };

/** The face of card `id` in a game with 1, 2 or 4 suits. */
export function faceOfId(id, suits) {
  const set = SUIT_SETS[suits] ?? SUIT_SETS[4];
  return set[Math.floor(id / 13) % set.length] * 13 + (id % 13);
}
export const rankOfId = (state, id) => rankOf(faceOfId(id, state.suits));
export const suitOfId = (state, id) => suitOf(faceOfId(id, state.suits));

/** A seeded deal: 54 cards in ten columns (6, 6, 6, 6, 5 × 6), only the top ones face up; 50 in the stock. */
export function deal(seed, suits = 1) {
  const count = SUIT_SETS[suits] ? suits : 1;
  const ids = shuffleDeck(Array.from({ length: 104 }, (_, i) => i), createRng(seed >>> 0));
  const tableau = [];
  for (let col = 0; col < COLUMNS; col += 1) tableau.push(ids.splice(0, col < 4 ? 6 : 5));
  return { suits: count, stock: ids, tableau, hidden: tableau.map((t) => t.length - 1), done: [], score: POINTS.start, moves: 0 };
}

const clone = (s) => ({ ...s, stock: s.stock.slice(), tableau: s.tableau.map((t) => t.slice()), hidden: s.hidden.slice(), done: s.done.map((d) => d.slice()) });
const lastOf = (pile) => pile[pile.length - 1];
/** `upper` may lie on `lower` in a run: one rank lower and the same suit. */
const inSuit = (state, lower, upper) => rankOfId(state, upper) === rankOfId(state, lower) - 1 && suitOfId(state, upper) === suitOfId(state, lower);

/** How many face-up cards at the top of a column form a run in one suit (they move together). */
export function runLength(state, col) {
  const column = state.tableau[col];
  const up = column.length - state.hidden[col];
  if (up <= 0) return 0;
  let n = 1;
  while (n < up && inSuit(state, column[column.length - n - 1], column[column.length - n])) n += 1;
  return n;
}

/** The cards lifted from a column: `count` cards from the top, if they are a run in one suit. */
export function lifted(state, from) {
  const column = state.tableau[from.index];
  const count = from.count ?? 1;
  if (!column || count < 1 || count > runLength(state, from.index)) return [];
  return column.slice(column.length - count);
}

/** Can a card go on column `col`? On any card one rank higher, whatever its suit, or into an empty column. */
export function fits(state, id, col) {
  const column = state.tableau[col];
  return !column.length || rankOfId(state, lastOf(column)) === rankOfId(state, id) + 1;
}

/** Takes finished runs (king to ace in one suit) off the columns and turns over the cards under them. */
function tidy(state) {
  for (let col = 0; col < COLUMNS; col += 1) {
    const column = state.tableau[col];
    if (runLength(state, col) >= 13 && rankOfId(state, column[column.length - 13]) === 13) {
      state.done.push(column.splice(column.length - 13));
      state.score += POINTS.run;
    }
    if (state.hidden[col] > 0 && state.hidden[col] >= column.length) state.hidden[col] = column.length - 1;
  }
  return state;
}

/** Moves a run; the new state, or null if not allowed. `from`: { index, count }; `to`: { index }. */
export function move(state, from, to) {
  const cards = lifted(state, from);
  if (!cards.length || from.index === to.index || to.index < 0 || to.index >= COLUMNS || !fits(state, cards[0], to.index)) return null;
  const next = clone(state);
  next.tableau[from.index].splice(next.tableau[from.index].length - cards.length);
  next.tableau[to.index].push(...cards);
  next.moves += 1;
  next.score += POINTS.move;
  return tidy(next);
}

/** Why the stock cannot be dealt now: 'empty', 'gap' (a column is empty), or null when it can. */
export function dealBlock(state) {
  if (!state.stock.length) return 'empty';
  if (state.tableau.some((t) => !t.length)) return 'gap';
  return null;
}

/** Deals one card face up onto every column. Null if not allowed. */
export function dealRow(state) {
  if (dealBlock(state)) return null;
  const next = clone(state);
  for (let col = 0; col < COLUMNS; col += 1) next.tableau[col].push(next.stock.pop());
  next.moves += 1;
  next.score += POINTS.move;
  return tidy(next);
}

export const dealsLeft = (state) => Math.floor(state.stock.length / COLUMNS);
export const isWon = (state) => state.done.length === RUNS;

/** Every move between columns that is not pointless, with what it gains. */
export function usefulMoves(state) {
  const moves = [];
  for (let col = 0; col < COLUMNS; col += 1) {
    const run = runLength(state, col);
    const column = state.tableau[col];
    for (let count = 1; count <= run; count += 1) {
      const card = column[column.length - count];
      const under = column[column.length - count - 1];
      const reveals = count === column.length - state.hidden[col] && state.hidden[col] > 0;
      const empties = count === column.length;
      const breaksRun = count < run; // splits a run in one suit
      for (let to = 0; to < COLUMNS; to += 1) {
        if (to === col || !fits(state, card, to)) continue;
        const target = state.tableau[to];
        if (!target.length) {
          // Into an empty column only when it uncovers something; a whole column into an empty one changes nothing.
          if (empties || breaksRun) continue;
          moves.push({ from: { index: col, count }, to: { index: to }, weight: reveals ? 3 : 0.5 });
          continue;
        }
        const sameSuit = suitOfId(state, lastOf(target)) === suitOfId(state, card);
        // Moving off a card it already follows (same rank above) gains nothing unless the suit improves.
        const alreadyOn = under !== undefined && count + state.hidden[col] < column.length && rankOfId(state, under) === rankOfId(state, card) + 1;
        if (alreadyOn && (!sameSuit || suitOfId(state, under) === suitOfId(state, card))) continue;
        if (breaksRun && !sameSuit) continue;
        let weight = sameSuit ? 4 : 2;
        if (reveals) weight += 3;
        if (empties) weight += 2;
        moves.push({ from: { index: col, count }, to: { index: to }, weight });
      }
    }
  }
  return moves.sort((a, b) => b.weight - a.weight);
}

/**
 * How good a table looks, from what can be seen: finished runs, cards turned over, empty columns, cards lying on
 * the next rank up (more in the same suit). Used to rank hint lines.
 */
export function tableValue(state) {
  let value = state.done.length * 100 - state.hidden.reduce((sum, h) => sum + h, 0) * 12;
  for (let col = 0; col < COLUMNS; col += 1) {
    const column = state.tableau[col];
    if (!column.length) {
      // An empty column is worth most once the stock is out; before that it must be filled again to deal.
      value += state.stock.length ? 2 : 9;
      continue;
    }
    for (let i = state.hidden[col] + 1; i < column.length; i += 1) {
      if (rankOfId(state, column[i]) !== rankOfId(state, column[i - 1]) - 1) continue;
      value += suitOfId(state, column[i]) === suitOfId(state, column[i - 1]) ? 3 : 1;
    }
  }
  return value;
}

const tableKey = (state) => state.tableau.map((t, i) => state.hidden[i] + ':' + t.join(',')).join('|');

/**
 * A hint: a move that turns a card over (or finishes a run) if there is one; else a short search (up to `budget`
 * positions, a few moves deep) for the line of moves that leads to the best-
 * looking table, returning its first move. A line stops where it turns a card over: the hint never peeks at
 * face-down cards. Tables in `recent` (the last few states of the game) are never aimed for again, so hints do
 * not send a card back and forth. With nothing better, deal; with an empty column blocking the deal, fill it; else null.
 */
export function findHint(state, recent = [], budget = 2500) {
  if (isWon(state)) return null;
  const base = tableValue(state);
  const seen = new Set([state, ...recent].map(tableKey));
  // A move that turns a card over or finishes a run comes first: that is new information.
  let reveal = null;
  for (const step of usefulMoves(state)) {
    const after = move(state, step.from, step.to);
    const turned = after.hidden.some((h, col) => h < state.hidden[col]) || after.done.length > state.done.length;
    if (turned && !seen.has(tableKey(after)) && (!reveal || tableValue(after) > reveal.value)) reveal = { value: tableValue(after), step };
  }
  if (reveal) return { from: reveal.step.from, to: reveal.step.to };
  let best = null;
  let frontier = [{ state, first: null }];
  let visited = 0;
  for (let depth = 0; depth < 6 && frontier.length && visited < budget; depth += 1) {
    const next = [];
    for (const node of frontier) {
      for (const step of usefulMoves(node.state)) {
        if (visited >= budget) break;
        const after = move(node.state, step.from, step.to);
        const key = tableKey(after);
        if (seen.has(key)) continue;
        seen.add(key);
        visited += 1;
        const first = node.first ?? { from: step.from, to: step.to };
        const gain = node.first ? node.gain : tableValue(after) - base; // what the first move does on its own
        const value = tableValue(after) - depth * 0.5; // shorter lines win ties
        if (!best || value > best.value || (value === best.value && gain > best.gain)) best = { value, first, gain };
        const turned = after.hidden.some((h, col) => h < node.state.hidden[col]) || after.done.length > node.state.done.length;
        if (!turned) next.push({ state: after, first, gain });
      }
    }
    frontier = next;
  }
  if (best && best.value > base) return best.first;
  if (!dealBlock(state)) return { deal: true };
  if (dealBlock(state) === 'gap') {
    // An empty column blocks the deal: fill it with the card that costs least.
    let fill = null;
    for (let col = 0; col < COLUMNS; col += 1) {
      const column = state.tableau[col];
      if (column.length < 2 || !runLength(state, col)) continue;
      const to = state.tableau.findIndex((t) => !t.length);
      const after = move(state, { index: col, count: 1 }, { index: to });
      const value = tableValue(after);
      if (seen.has(tableKey(after))) continue;
      if (!fill || value > fill.value) fill = { value, step: { from: { index: col, count: 1 }, to: { index: to } } };
    }
    if (fill) return fill.step;
  }
  return null;
}

/** Where a tap sends a run: onto the same suit first, then onto any card one higher, then an empty column. */
export function bestTarget(state, from) {
  const cards = lifted(state, from);
  if (!cards.length) return null;
  const order = [...Array(COLUMNS).keys()].filter((col) => col !== from.index && fits(state, cards[0], col));
  const suit = suitOfId(state, cards[0]);
  const same = order.find((col) => state.tableau[col].length && suitOfId(state, lastOf(state.tableau[col])) === suit);
  if (same !== undefined) return { index: same };
  const any = order.find((col) => state.tableau[col].length);
  if (any !== undefined) return { index: any };
  const whole = cards.length === state.tableau[from.index].length;
  const empty = order.find((col) => !state.tableau[col].length);
  return empty !== undefined && !whole ? { index: empty } : null;
}

/** Checks a saved state: every id exactly once, the right shapes, face-down counts in range. */
export function validState(raw) {
  if (!raw || typeof raw !== 'object' || !SUIT_SETS[raw.suits]) return false;
  if (!Array.isArray(raw.stock) || !Array.isArray(raw.tableau) || raw.tableau.length !== COLUMNS || !raw.tableau.every(Array.isArray)) return false;
  if (!Array.isArray(raw.done) || raw.done.length > RUNS || !raw.done.every((d) => Array.isArray(d) && d.length === 13)) return false;
  const ids = [...raw.stock, ...raw.tableau.flat(), ...raw.done.flat()];
  if (ids.length !== 104 || new Set(ids).size !== 104 || !ids.every((id) => Number.isInteger(id) && id >= 0 && id < 104)) return false;
  // A finished run is king to ace in one suit.
  if (!raw.done.every((d) => d.every((id, i) => rankOf(faceOfId(id, raw.suits)) === 13 - i && suitOf(faceOfId(id, raw.suits)) === suitOf(faceOfId(d[0], raw.suits))))) return false;
  if (raw.stock.length % COLUMNS !== 0) return false;
  if (!Array.isArray(raw.hidden) || raw.hidden.length !== COLUMNS) return false;
  if (!raw.hidden.every((h, col) => Number.isInteger(h) && h >= 0 && (h < raw.tableau[col].length || (h === 0 && !raw.tableau[col].length)))) return false;
  return Number.isInteger(raw.score) && Number.isInteger(raw.moves) && raw.moves >= 0;
}
