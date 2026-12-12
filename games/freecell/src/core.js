// FreeCell: pure rules and a solver. No DOM; unit-tested in tests/core.test.mjs.
//
// Cards are faces 0–51 from the cards kit (shared/cards/cards.js). The state is plain JSON:
//   { deal: deal number, cells: [face | null × 4], foundations: [[faces] × 4, by suit], tableau: [[faces] × 8, top last],
//     moves }
// A place is { pile: 'cell' | 'foundation' | 'tableau', index, count } (count: cards lifted from a column).
import { faceOf, isRed, rankOf, suitOf } from '../../../shared/cards/cards.js';

export const CELLS = 4;
export const COLUMNS = 8;
export const MAX_DEAL = 1000000;
/** Deals of the classic first 32,000 that cannot be won (the only one). */
export const LOST_DEALS = [11982];

/**
 * The deal with a number, in the numbering most FreeCell players know: a linear congruential generator picks the
 * cards from an ordered deck and lays them out row by row. Deal 1 starts J♦ 2♦ 9♥ J♣ 5♦ 7♥ 7♣ 5♥.
 */
export function deal(number) {
  let seed = number >>> 0;
  const rand = () => {
    seed = (Math.imul(seed, 214013) + 2531011) & 0x7fffffff;
    return seed >>> 16;
  };
  // The ordered deck: rank by rank, suits clubs, diamonds, hearts, spades (our suit numbers 3, 2, 1, 0).
  const deck = Array.from({ length: 52 }, (_, i) => faceOf(3 - (i % 4), Math.floor(i / 4) + 1));
  const tableau = Array.from({ length: COLUMNS }, () => []);
  for (let i = 0; i < 52; i += 1) {
    const left = 52 - i;
    const j = rand() % left;
    tableau[i % COLUMNS].push(deck[j]);
    deck[j] = deck[left - 1];
  }
  return { deal: number, cells: [null, null, null, null], foundations: [[], [], [], []], tableau, moves: 0 };
}

const clone = (s) => ({ ...s, cells: s.cells.slice(), foundations: s.foundations.map((f) => f.slice()), tableau: s.tableau.map((t) => t.slice()) });
const topOf = (pile) => pile[pile.length - 1];
export const freeCells = (state) => state.cells.filter((c) => c === null).length;
export const emptyColumns = (state) => state.tableau.filter((t) => !t.length).length;
const follows = (lower, upper) => rankOf(upper) === rankOf(lower) + 1 && isRed(upper) !== isRed(lower);

/** How many cards at the top of a column form a run (each one rank lower and the other colour than the one under it). */
export function runLength(column) {
  if (!column.length) return 0;
  let n = 1;
  while (n < column.length && follows(column[column.length - n], column[column.length - n - 1])) n += 1;
  return n;
}

/** The most cards one move can carry: one per free cell plus one, doubled for each empty column it does not land on. */
export const maxMovable = (state, toEmpty) => (freeCells(state) + 1) * 2 ** Math.max(0, emptyColumns(state) - (toEmpty ? 1 : 0));

export const fitsFoundation = (state, card) => state.foundations[suitOf(card)].length === rankOf(card) - 1;
export function fitsTableau(state, card, col) {
  const column = state.tableau[col];
  return !column.length || follows(card, topOf(column));
}

/** The cards a move from `from` would lift: a cell's card, a foundation's top, or a run from a column. Empty if none. */
export function lifted(state, from) {
  if (from.pile === 'cell') return state.cells[from.index] === null || state.cells[from.index] === undefined ? [] : [state.cells[from.index]];
  if (from.pile === 'foundation') return state.foundations[from.index]?.length ? [topOf(state.foundations[from.index])] : [];
  const column = state.tableau[from.index];
  const count = from.count ?? 1;
  if (!column || count < 1 || count > runLength(column)) return [];
  return column.slice(column.length - count);
}

/** Makes a move; the new state, or null if it is not allowed. */
export function move(state, from, to) {
  const cards = lifted(state, from);
  if (!cards.length || (from.pile === to.pile && from.index === to.index)) return null;
  if (to.pile === 'foundation') {
    if (cards.length !== 1 || suitOf(cards[0]) !== to.index || !fitsFoundation(state, cards[0])) return null;
  } else if (to.pile === 'cell') {
    if (cards.length !== 1 || to.index < 0 || to.index >= CELLS || state.cells[to.index] !== null) return null;
  } else if (to.pile === 'tableau') {
    if (to.index < 0 || to.index >= COLUMNS || !fitsTableau(state, cards[0], to.index)) return null;
    // A run moves one card at a time through the free cells and empty columns: there must be room for that.
    if (cards.length > maxMovable(state, !state.tableau[to.index].length)) return null;
  } else return null;

  const next = clone(state);
  if (from.pile === 'cell') next.cells[from.index] = null;
  else if (from.pile === 'foundation') next.foundations[from.index].pop();
  else next.tableau[from.index].splice(next.tableau[from.index].length - cards.length);
  if (to.pile === 'foundation') next.foundations[to.index].push(cards[0]);
  else if (to.pile === 'cell') next.cells[to.index] = cards[0];
  else next.tableau[to.index].push(...cards);
  next.moves += 1;
  return next;
}

/** The longest run from a column that may go onto column `to` (or null): onto a card, exactly the run that fits. */
export function runFor(state, col, to) {
  const column = state.tableau[col];
  const run = runLength(column);
  if (!run || col === to) return null;
  const target = state.tableau[to];
  if (target.length) {
    for (let count = 1; count <= run; count += 1) {
      if (follows(column[column.length - count], topOf(target))) return count <= maxMovable(state, false) ? count : null;
    }
    return null;
  }
  const count = Math.min(run, maxMovable(state, true));
  return count === column.length ? (count > 1 ? count - 1 : null) : count; // moving a whole column to an empty one changes nothing
}

/**
 * Where a tap sends a card (or the run from it): home first, then onto a column that takes it, then a whole run
 * into an empty column, then a free cell for a single card.
 */
export function bestTarget(state, from) {
  const cards = lifted(state, from);
  if (!cards.length) return null;
  if (cards.length === 1 && from.pile !== 'foundation' && fitsFoundation(state, cards[0])) return { pile: 'foundation', index: suitOf(cards[0]) };
  const others = [...Array(COLUMNS).keys()].filter((col) => !(from.pile === 'tableau' && col === from.index));
  const ok = (col) => move(state, from, { pile: 'tableau', index: col }) !== null;
  const filled = others.find((col) => state.tableau[col].length && ok(col));
  if (filled !== undefined) return { pile: 'tableau', index: filled };
  const wholeColumn = from.pile === 'tableau' && cards.length === state.tableau[from.index].length;
  if (!wholeColumn) {
    const empty = others.find((col) => !state.tableau[col].length && ok(col));
    if (empty !== undefined) return { pile: 'tableau', index: empty };
  }
  if (cards.length === 1 && from.pile !== 'cell') {
    const cell = state.cells.indexOf(null);
    if (cell >= 0) return { pile: 'cell', index: cell };
  }
  return null;
}

export const isWon = (state) => state.foundations.every((f) => f.length === 13);
export const homeCount = (state) => state.foundations.reduce((sum, f) => sum + f.length, 0);

/**
 * A card that can go home with no loss: an ace or a two, or a card whose two foundations of the other colour are at
 * most one rank behind (nothing could still need it to build on). The move, or null.
 */
export function safeMove(state) {
  const safe = (card) => {
    if (!fitsFoundation(state, card)) return false;
    const rank = rankOf(card);
    if (rank <= 2) return true;
    const others = isRed(card) ? [0, 3] : [1, 2];
    return others.every((s) => state.foundations[s].length >= rank - 1);
  };
  for (let i = 0; i < CELLS; i += 1) {
    const card = state.cells[i];
    if (card !== null && safe(card)) return { from: { pile: 'cell', index: i }, to: { pile: 'foundation', index: suitOf(card) } };
  }
  for (let col = 0; col < COLUMNS; col += 1) {
    const card = topOf(state.tableau[col]);
    if (card !== undefined && safe(card)) return { from: { pile: 'tableau', index: col, count: 1 }, to: { pile: 'foundation', index: suitOf(card) } };
  }
  return null;
}

/** Every legal move worth trying (no foundation-to-anywhere moves, no shuffling a whole column into an empty one). */
export function legalMoves(state) {
  const moves = [];
  const add = (from, to) => {
    if (move(state, from, to)) moves.push({ from, to });
  };
  for (let i = 0; i < CELLS; i += 1) {
    const card = state.cells[i];
    if (card === null) continue;
    if (fitsFoundation(state, card)) add({ pile: 'cell', index: i }, { pile: 'foundation', index: suitOf(card) });
    let triedEmpty = false;
    for (let col = 0; col < COLUMNS; col += 1) {
      const empty = !state.tableau[col].length;
      if (empty && triedEmpty) continue;
      if (empty) triedEmpty = true;
      add({ pile: 'cell', index: i }, { pile: 'tableau', index: col });
    }
  }
  for (let col = 0; col < COLUMNS; col += 1) {
    const column = state.tableau[col];
    if (!column.length) continue;
    const top = topOf(column);
    if (fitsFoundation(state, top)) add({ pile: 'tableau', index: col, count: 1 }, { pile: 'foundation', index: suitOf(top) });
    let triedEmpty = false;
    for (let to = 0; to < COLUMNS; to += 1) {
      if (to === col) continue;
      const empty = !state.tableau[to].length;
      if (empty && triedEmpty) continue;
      if (empty) triedEmpty = true;
      const count = runFor(state, col, to);
      if (count) add({ pile: 'tableau', index: col, count }, { pile: 'tableau', index: to });
      // Into an empty column, a single card is worth trying too.
      if (empty && count && count > 1) add({ pile: 'tableau', index: col, count: 1 }, { pile: 'tableau', index: to });
    }
    const cell = state.cells.indexOf(null);
    if (cell >= 0) add({ pile: 'tableau', index: col, count: 1 }, { pile: 'cell', index: cell });
  }
  return moves;
}

/** No move at all is left (not counting cards taken back from the foundations). */
export const isStuck = (state) => !isWon(state) && legalMoves(state).length === 0;

/* ---------- solver: best-first search, safe cards go home automatically ---------- */

const keyOf = (state) => {
  const cells = state.cells.filter((c) => c !== null).sort((a, b) => a - b).join(',');
  const columns = state.tableau.map((t) => t.join(',')).sort().join('|');
  return state.foundations.map((f) => f.length).join('.') + '/' + cells + '/' + columns;
};

function score(state) {
  let h = (52 - homeCount(state)) * 6;
  h += (CELLS - freeCells(state)) * 3;
  h -= emptyColumns(state) * 4;
  for (const column of state.tableau) {
    // Cards sitting on a card they do not follow, and low cards buried deep, are the work still to do.
    for (let i = 1; i < column.length; i += 1) if (!follows(column[i], column[i - 1])) h += 2;
    for (let i = 0; i < column.length; i += 1) {
      const card = column[i];
      const need = rankOf(card) - state.foundations[suitOf(card)].length; // 1 = next to go home
      if (need <= 2) h += (column.length - 1 - i) * (3 - need);
    }
  }
  return h;
}

/** Plays every safe card home; returns [state, moves made]. */
function settle(state) {
  const made = [];
  for (let step = safeMove(state); step; step = safeMove(state)) {
    state = move(state, step.from, step.to);
    made.push(step);
  }
  return [state, made];
}

class Heap {
  constructor() { this.items = []; }
  get size() { return this.items.length; }
  push(item) {
    const a = this.items;
    a.push(item);
    for (let i = a.length - 1; i > 0;) {
      const p = (i - 1) >> 1;
      if (a[p].f <= a[i].f) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop() {
    const a = this.items;
    const top = a[0];
    const last = a.pop();
    if (a.length) {
      a[0] = last;
      for (let i = 0; ;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && a[l].f < a[m].f) m = l;
        if (r < a.length && a[r].f < a[m].f) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}

/**
 * Looks for a way to win from `state`, trying at most `budget` positions. Returns the moves (safe cards home
 * included, in order), [] if it is already won, or null if none was found within the budget.
 */
export function solve(state, budget = 40000) {
  if (isWon(state)) return [];
  const [start, first] = settle(state);
  if (isWon(start)) return first;
  const seen = new Set([keyOf(start)]);
  const heap = new Heap();
  heap.push({ state: start, f: score(start), path: null, made: first });
  let visited = 0;
  while (heap.size && visited < budget) {
    const node = heap.pop();
    visited += 1;
    for (const step of legalMoves(node.state)) {
      const [next, auto] = settle(move(node.state, step.from, step.to));
      const key = keyOf(next);
      if (seen.has(key)) continue;
      seen.add(key);
      const child = { state: next, f: score(next) + (node.depth ?? 0) * 0.5, depth: (node.depth ?? 0) + 1, parent: node, steps: [step, ...auto] };
      if (isWon(next)) {
        const steps = [];
        for (let n = child; n.parent; n = n.parent) steps.unshift(...n.steps);
        return [...first, ...steps];
      }
      heap.push(child);
    }
  }
  return null;
}

/**
 * A hint: the first move of a winning line if the solver finds one quickly, else a sensible move (home, a run onto
 * a column, a card to a free cell). `{ from, to, sure }`; null when no move is left.
 */
export function findHint(state, budget = 40000) {
  if (isWon(state)) return null;
  const line = solve(state, budget);
  if (line?.length) return { ...line[0], sure: true };
  const moves = legalMoves(state);
  if (!moves.length) return null;
  const weight = (m) => (m.to.pile === 'foundation' ? 4 : m.to.pile === 'tableau' && state.tableau[m.to.index].length ? 3 : m.to.pile === 'tableau' ? 2 : 1);
  moves.sort((a, b) => weight(b) - weight(a));
  return { ...moves[0], sure: false };
}

/** Checks a saved state: every card exactly once, foundations in order, the right shapes. */
export function validState(raw) {
  if (!raw || typeof raw !== 'object' || !Number.isInteger(raw.deal) || raw.deal < 1 || raw.deal > MAX_DEAL) return false;
  if (!Array.isArray(raw.cells) || raw.cells.length !== CELLS || !Array.isArray(raw.foundations) || raw.foundations.length !== 4) return false;
  if (!Array.isArray(raw.tableau) || raw.tableau.length !== COLUMNS || ![...raw.foundations, ...raw.tableau].every(Array.isArray)) return false;
  const all = [...raw.cells.filter((c) => c !== null), ...raw.foundations.flat(), ...raw.tableau.flat()];
  if (all.length !== 52 || new Set(all).size !== 52 || !all.every((c) => Number.isInteger(c) && c >= 0 && c < 52)) return false;
  if (!raw.foundations.every((f, s) => f.every((c, i) => suitOf(c) === s && rankOf(c) === i + 1))) return false;
  return Number.isInteger(raw.moves) && raw.moves >= 0;
}
