// FreeCell: the table, taps, drags, undo, hints (from the solver in core.js), numbered deals, records.
// The cards themselves (drawing, court pictures) come from the cards kit in shared/cards.
import {
  CELLS, COLUMNS, LOST_DEALS, MAX_DEAL, bestTarget, deal, findHint, fitsTableau, homeCount, isStuck, isWon, lifted, maxMovable, move, runLength, safeMove,
  validState
} from './core.js';
import { SUITS, cardName, suitOf } from '../../../shared/cards/cards.js';
import { makeCardElement, suitIcon } from '../../../shared/cards/faces.js';
import { formatClock, randomSeed } from '../../../shared/kit.js';
import {
  createNode, createStopwatch, dialogOpen, initPage, openDialog, pauseWhenHidden, playTones, setStatus, storageGet, storageSet, vibrate
} from '../../../shared/game.js';

const SAVE_KEY = 'games.freecell.save';
const SETTINGS_KEY = 'games.freecell.settings';
const BEST_KEY = 'games.freecell.best';
const $ = (id) => document.getElementById(id);

const storedSettings = storageGet(SETTINGS_KEY, {});
const settings = { assist: true, auto: true, sound: true, ...(storedSettings && typeof storedSettings === 'object' ? storedSettings : {}) };
for (const key of ['assist', 'auto', 'sound']) if (typeof settings[key] !== 'boolean') settings[key] = true;
const saveSettings = () => storageSet(SETTINGS_KEY, settings);

function readBest() {
  const raw = storageGet(BEST_KEY, {});
  const count = (value) => (Number.isInteger(value) && value >= 0 ? value : 0);
  return {
    played: count(raw?.played), won: count(raw?.won), streak: count(raw?.streak), bestStreak: count(raw?.bestStreak),
    time: count(raw?.time), moves: count(raw?.moves)
  };
}
const best = readBest();

const table = $('table');
const game = { state: null, history: [], hints: 0, counted: false, won: false };
const watch = createStopwatch((ms) => {
  $('hudTime').textContent = formatClock(ms);
});
pauseWhenHidden(watch, () => Boolean(game.state) && game.state.moves > 0 && !game.won);

/* ---------- sounds ---------- */

const SOUNDS = {
  lift: [{ frequency: 1400, slide: 900, ms: 40, type: 'triangle', gain: 0.03 }],
  place: [{ frequency: 520, ms: 45, type: 'triangle', gain: 0.045 }],
  park: [{ frequency: 440, ms: 50, type: 'triangle', gain: 0.04 }],
  home: [{ frequency: 660, ms: 60, type: 'triangle', gain: 0.05 }, { frequency: 990, ms: 90, at: 55, type: 'triangle', gain: 0.045 }],
  nope: [{ frequency: 180, ms: 90, type: 'square', gain: 0.025 }],
  shuffle: [{ frequency: 300, slide: 600, ms: 120, type: 'triangle', gain: 0.035 }, { frequency: 450, slide: 900, ms: 120, at: 100, type: 'triangle', gain: 0.03 }],
  hint: [{ frequency: 880, slide: 1320, ms: 150, type: 'sine', gain: 0.05 }],
  stuck: [{ frequency: 300, slide: 160, ms: 260, type: 'triangle', gain: 0.04 }],
  win: [{ frequency: 523, ms: 120 }, { frequency: 659, ms: 120, at: 110 }, { frequency: 784, ms: 120, at: 220 }, { frequency: 1047, ms: 160, at: 330 }, { frequency: 1319, ms: 420, at: 480 }]
};
function sound(name) {
  if (settings.sound) playTones(SOUNDS[name]);
}

/* ---------- the table, built once ---------- */

const cardEls = Array.from({ length: 52 }, (_, card) => makeCardElement(card));
const pileSlot = (label, pile, index, extra = '') => {
  const slot = createNode('button', 'slot pile' + extra);
  slot.type = 'button';
  slot.setAttribute('aria-label', label);
  slot.dataset.pile = pile;
  slot.dataset.index = String(index);
  return slot;
};
const cellSlots = Array.from({ length: CELLS }, (_, i) => pileSlot('Free cell ' + (i + 1), 'cell', i, ' cell'));
const foundationSlots = SUITS.map((name, suit) => {
  const slot = pileSlot(name[0].toUpperCase() + name.slice(1) + ' foundation', 'foundation', suit);
  slot.append(suitIcon(suit));
  return slot;
});
const columnSlots = Array.from({ length: COLUMNS }, (_, col) => pileSlot('Column ' + (col + 1), 'tableau', col));
table.append(...cellSlots, ...foundationSlots, ...columnSlots, ...cardEls);

/* ---------- layout ---------- */

const geo = { cw: 70, ch: 98, gap: 6, tabY: 120, up: 26 };
const pos = new Map(); // card → { x, y }
const colX = (i) => geo.gap + i * (geo.cw + geo.gap);

function measure() {
  const width = table.clientWidth || 600;
  geo.gap = Math.max(3, Math.min(10, width * 0.012));
  geo.cw = (width - geo.gap * (COLUMNS + 1)) / COLUMNS;
  geo.ch = geo.cw * 1.4;
  geo.tabY = geo.gap * 2.5 + geo.ch;
  geo.up = geo.ch * 0.3;
  table.style.setProperty('--cw', geo.cw + 'px');
  table.style.setProperty('--ch', geo.ch + 'px');
}

function place(el, x, y) {
  el.style.setProperty('--x', x + 'px');
  el.style.setProperty('--y', y + 'px');
}

function render() {
  const { state } = game;
  measure();
  cellSlots.forEach((slot, i) => place(slot, colX(i), geo.gap));
  foundationSlots.forEach((slot, s) => place(slot, colX(CELLS + s), geo.gap));
  columnSlots.forEach((slot, i) => place(slot, colX(i), geo.tabY));

  let z = 1;
  const show = (card, x, y, active) => {
    const el = cardEls[card];
    pos.set(card, { x, y });
    if (!el.classList.contains('dragging')) place(el, x, y);
    el.style.zIndex = String(z);
    z += 1;
    el.tabIndex = active ? 0 : -1;
  };
  state.cells.forEach((card, i) => {
    if (card !== null) show(card, colX(i), geo.gap, true);
  });
  state.foundations.forEach((pile, s) => pile.forEach((card, i) => show(card, colX(CELLS + s), geo.gap, i === pile.length - 1)));

  // Columns: squeeze the step when a column would run past the screen.
  const avail = Math.max(geo.ch * 3.6, window.innerHeight - 250 - geo.tabY);
  let bottom = geo.tabY + geo.ch * 3;
  state.tableau.forEach((column, col) => {
    const run = runLength(column);
    let up = geo.up;
    if (column.length > 1) {
      const natural = (column.length - 1) * up + geo.ch;
      if (natural > avail) up = Math.max(geo.ch * 0.14, (avail - geo.ch) / (column.length - 1));
    }
    column.forEach((card, i) => show(card, colX(col), geo.tabY + i * up, i >= column.length - run));
    bottom = Math.max(bottom, geo.tabY + Math.max(0, column.length - 1) * up + geo.ch + geo.gap);
  });
  table.style.setProperty('--h', Math.ceil(bottom + geo.gap) + 'px');

  table.classList.toggle('won', game.won);
  table.classList.toggle('stuck', !game.won && isStuck(state));
  $('hudDeal').textContent = '#' + state.deal;
  $('hudMoves').textContent = String(state.moves);
  $('hudHome').textContent = homeCount(state) + '/52';
  $('undoBtn').disabled = !game.history.length || game.won;
  $('hintBtn').disabled = game.won;
  $('hintBtn').hidden = !settings.assist;
  $('restartBtn').disabled = !game.counted || game.won;
  $('optAuto').disabled = !settings.assist;
  for (const slot of [...cellSlots, ...foundationSlots, ...columnSlots]) slot.tabIndex = settings.assist ? -1 : 0;
  for (const [card, el] of cardEls.entries()) el.classList.toggle('picked', Boolean(picked?.cards.includes(card)));
  $('record').textContent = best.won + ' won';
  $('dealHelper').textContent = 'Deal #' + state.deal + '. Won ' + best.won + ' of ' + best.played +
    (best.time ? '; best time ' + formatClock(best.time) + ', fewest moves ' + best.moves : '') +
    '; streak ' + best.streak + (best.bestStreak ? ' (best ' + best.bestStreak + ')' : '') + '.';
}

/* ---------- moves ---------- */

let autoTimer = 0;
const effectOf = (to) => (to.pile === 'foundation' ? 'home' : to.pile === 'cell' ? 'park' : 'place');

function apply(next, effect) {
  if (!next) return false;
  clearTimeout(autoTimer);
  clearHint();
  picked = null;
  game.history.push(game.state);
  if (game.history.length > 500) game.history.shift();
  game.state = next;
  if (!game.counted) {
    game.counted = true;
    best.played += 1;
    storageSet(BEST_KEY, best);
  }
  watch.start();
  sound(effect);
  after();
  return true;
}

/** After a move: safe cards home one by one (if on), then a win or a note when no move is left. */
function after() {
  render();
  persist();
  if (isWon(game.state)) {
    won();
    return;
  }
  if (settings.assist && settings.auto) {
    const step = safeMove(game.state);
    if (step) {
      autoTimer = setTimeout(() => {
        game.state = move(game.state, step.from, step.to);
        sound('home');
        after();
      }, 140);
      return;
    }
  }
  if (isStuck(game.state)) {
    sound('stuck');
    setStatus('No moves left. Undo a few moves, or restart the deal.', 'warning');
  }
}

/** Where a card is: { pile, index, count } for a move, or null if it cannot be picked up. */
function locate(card) {
  const { state } = game;
  const cell = state.cells.indexOf(card);
  if (cell >= 0) return { pile: 'cell', index: cell };
  for (let s = 0; s < 4; s += 1) if (state.foundations[s][state.foundations[s].length - 1] === card) return { pile: 'foundation', index: s };
  for (let col = 0; col < COLUMNS; col += 1) {
    const column = state.tableau[col];
    const i = column.indexOf(card);
    if (i >= 0) return column.length - i <= runLength(column) ? { pile: 'tableau', index: col, count: column.length - i } : null;
  }
  return null;
}

/** The pile a card lies in, as a place to put cards, or null. */
function pileOf(card) {
  const { state } = game;
  const cell = state.cells.indexOf(card);
  if (cell >= 0) return { pile: 'cell', index: cell };
  for (let s = 0; s < 4; s += 1) if (state.foundations[s].includes(card)) return { pile: 'foundation', index: s };
  for (let col = 0; col < COLUMNS; col += 1) if (state.tableau[col].includes(card)) return { pile: 'tableau', index: col };
  return null;
}

/** A drop on the foundations means the card's own; a drop on a full cell means the first free one. */
function normalise(to, cards) {
  if (!to) return null;
  if (to.pile === 'foundation' && cards.length === 1) return { pile: 'foundation', index: suitOf(cards[0]) };
  if (to.pile === 'cell' && game.state.cells[to.index] !== null) {
    const free = game.state.cells.indexOf(null);
    return free >= 0 ? { pile: 'cell', index: free } : to;
  }
  return to;
}

function shake(cards) {
  for (const card of cards) {
    const el = cardEls[card];
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
  }
}

function refuse(cards, to) {
  sound('nope');
  shake(cards);
  const tooLong = cards.length > 1 && to?.pile === 'tableau' && fitsTableau(game.state, cards[0], to.index);
  setStatus(tooLong
    ? 'Not enough room to move ' + cards.length + ' cards: this move can carry ' + maxMovable(game.state, !game.state.tableau[to.index].length) + '. Free a cell or a column.'
    : cardName(cards[0]) + (cards.length > 1 ? ' (with ' + (cards.length - 1) + ' more)' : '') + ' does not go there.', 'warning');
}

/* With help off (classic play) a tap only picks a card up; the next tap on a pile puts it there. */
let picked = null; // { from, cards }

function unpick() {
  if (!picked) return;
  picked = null;
  render();
}

function putDown(to) {
  const current = picked;
  picked = null;
  const target = normalise(to, current.cards);
  const next = target && move(game.state, current.from, target);
  if (next) {
    apply(next, effectOf(target));
    return;
  }
  if (target && !(target.pile === current.from.pile && target.index === current.from.index)) refuse(current.cards, target);
  else setStatus('Put back.', 'info');
  render();
}

function pick(card) {
  if (picked) {
    putDown(picked.cards.includes(card) ? null : pileOf(card));
    return;
  }
  const from = locate(card);
  if (!from) {
    setStatus('Only the cards in order at the bottom of a column move together.', 'info');
    return;
  }
  picked = { from, cards: lifted(game.state, from) };
  sound('lift');
  setStatus(cardName(card) + (picked.cards.length > 1 ? ' (with ' + (picked.cards.length - 1) + ' more)' : '') + ' picked up — tap where it goes.', 'info');
  render();
}

function tap(card) {
  if (game.won || dialogOpen()) return;
  if (!settings.assist) {
    pick(card);
    return;
  }
  const from = locate(card);
  if (!from) {
    sound('nope');
    shake([card]);
    setStatus('Only the cards in order at the bottom of a column move together.', 'warning');
    return;
  }
  const to = bestTarget(game.state, from);
  if (!to) {
    refuse(lifted(game.state, from), null);
    setStatus(cardName(card) + (from.count > 1 ? ' and the cards on it have' : ' has') + ' nowhere to go right now.', 'warning');
    return;
  }
  apply(move(game.state, from, to), effectOf(to));
}

/* ---------- dragging ---------- */

let drag = null;
table.addEventListener('pointerdown', (event) => {
  if (event.button > 0 || game.won || dialogOpen()) return;
  const el = event.target.closest('.card');
  if (!el) {
    const slot = event.target.closest('.slot.pile');
    if (picked && slot) putDown({ pile: slot.dataset.pile, index: Number(slot.dataset.index) });
    else unpick();
    return;
  }
  const card = Number(el.dataset.card);
  const from = locate(card);
  drag = { card, from, cards: from ? lifted(game.state, from) : [], x: event.clientX, y: event.clientY, id: event.pointerId, moved: false };
  try {
    table.setPointerCapture(event.pointerId);
  } catch {
    // Synthetic pointers (tests) cannot be captured.
  }
});
table.addEventListener('pointermove', (event) => {
  if (!drag || event.pointerId !== drag.id || !drag.cards.length) return;
  const dx = event.clientX - drag.x;
  const dy = event.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) < 7) return;
  if (!drag.moved) {
    drag.moved = true;
    clearTimeout(autoTimer);
    if (picked) unpick();
    drag.cards.forEach((card, k) => {
      cardEls[card].classList.add('dragging');
      cardEls[card].style.zIndex = String(1000 + k);
    });
  }
  for (const card of drag.cards) {
    const p = pos.get(card);
    place(cardEls[card], p.x + dx, p.y + dy);
  }
  const target = normalise(dropTarget(event), drag.cards);
  const mark = (slots, pile) => slots.forEach((slot, i) => slot.classList.toggle('target', target?.pile === pile && target.index === i));
  mark(cellSlots, 'cell');
  mark(foundationSlots, 'foundation');
  mark(columnSlots, 'tableau');
});

/** The pile under the pointer: cells and foundations by their slot, columns by their whole height. */
function dropTarget(event) {
  const rect = table.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  const col = Math.floor((x - geo.gap / 2) / (geo.cw + geo.gap));
  if (col < 0 || col >= COLUMNS) return null;
  if (y < geo.tabY - geo.gap) return col < CELLS ? { pile: 'cell', index: col } : { pile: 'foundation', index: col - CELLS };
  return { pile: 'tableau', index: col };
}

function endDrag(event, cancelled) {
  if (!drag || event.pointerId !== drag.id) return;
  const current = drag;
  drag = null;
  for (const slot of [...cellSlots, ...foundationSlots, ...columnSlots]) slot.classList.remove('target');
  if (!current.moved) {
    if (!cancelled) tap(current.card);
    return;
  }
  for (const card of current.cards) cardEls[card].classList.remove('dragging');
  const target = cancelled ? null : normalise(dropTarget(event), current.cards);
  const next = target && move(game.state, current.from, target);
  if (!next || !apply(next, effectOf(target))) {
    if (target && !(target.pile === current.from.pile && target.index === current.from.index)) refuse(current.cards, target);
    render();
  }
}
table.addEventListener('pointerup', (event) => endDrag(event, false));
table.addEventListener('pointercancel', (event) => endDrag(event, true));
// Keyboard: Enter or Space on a focused card or slot (a click with no pointer).
table.addEventListener('click', (event) => {
  if (event.detail !== 0) return;
  const el = event.target.closest('.card');
  const slot = event.target.closest('.slot.pile');
  if (el) tap(Number(el.dataset.card));
  else if (slot && picked) putDown({ pile: slot.dataset.pile, index: Number(slot.dataset.index) });
});

/* ---------- hint, undo, restart ---------- */

let hinted = [];
let hintedSlot = null;
function clearHint() {
  for (const card of hinted) cardEls[card].classList.remove('hint');
  hintedSlot?.classList.remove('target');
  hinted = [];
  hintedSlot = null;
}

function hint() {
  if (game.won || !settings.assist || dialogOpen()) return;
  clearHint();
  game.hints += 1;
  setStatus('Thinking…', 'info');
  // Let the status paint before the solver runs (a few tens of milliseconds, rarely a second).
  setTimeout(() => {
    const found = findHint(game.state, 25000);
    sound('hint');
    if (!found) {
      setStatus('No moves left. Undo a few moves, or restart the deal.', 'warning');
      return;
    }
    hinted = lifted(game.state, found.from);
    for (const card of hinted) cardEls[card].classList.add('hint');
    const { to } = found;
    const where = to.pile === 'foundation' ? 'home to its foundation' : to.pile === 'cell' ? 'to a free cell'
      : game.state.tableau[to.index].length ? 'onto the ' + cardName(game.state.tableau[to.index][game.state.tableau[to.index].length - 1]) : 'into the empty column';
    if (to.pile === 'tableau' && !game.state.tableau[to.index].length) hintedSlot = columnSlots[to.index];
    if (to.pile === 'cell') hintedSlot = cellSlots[to.index];
    hintedSlot?.classList.add('target');
    setStatus('Hint: move the ' + cardName(hinted[0]) + (hinted.length > 1 ? ' (with ' + (hinted.length - 1) + ' more)' : '') + ' ' + where + '.' +
      (found.sure ? ' This deal can still be won.' : ' (No sure way to win was found from here — Undo may help.)'), found.sure ? 'info' : 'warning');
  }, 30);
}

function undo() {
  if (!game.history.length || game.won) return;
  clearTimeout(autoTimer);
  clearHint();
  picked = null;
  game.state = game.history.pop();
  sound('place');
  render();
  persist();
  setStatus('Undone.', 'info');
}

/* ---------- game ---------- */

async function won() {
  game.won = true;
  clearTimeout(autoTimer);
  watch.stop();
  const time = Math.round(watch.elapsed());
  const { state } = game;
  best.won += 1;
  best.streak += 1;
  best.bestStreak = Math.max(best.bestStreak, best.streak);
  const isBest = !best.time || time < best.time;
  if (isBest) best.time = time;
  if (!best.moves || state.moves < best.moves) best.moves = state.moves;
  storageSet(BEST_KEY, best);
  render();
  persist();
  sound('win');
  vibrate([30, 60, 30]);
  setStatus('Deal #' + state.deal + ' won in ' + formatClock(time) + ', ' + state.moves + ' moves' + (isBest ? ' — a new best time!' : '.'), 'success');
  await new Promise((resolve) => setTimeout(resolve, 700));
  if (!game.won || dialogOpen()) return;
  const again = await openDialog({
    title: isBest ? 'New best time' : 'You won!',
    text: 'Deal #' + state.deal + ': all fifty-two cards are home.',
    details: [['Time', formatClock(time)], ['Moves', String(state.moves)], ['Streak', String(best.streak)], ['Won', best.won + ' of ' + best.played]],
    actions: [{ label: 'Close', value: false, kind: 'ghost' }, { label: 'Next deal', value: true, kind: 'primary' }],
    dismissValue: false
  });
  if (again) start(randomDeal());
}

function persist() {
  if (!game.state) return;
  storageSet(SAVE_KEY, { version: 1, active: !game.won && game.state.moves > 0, state: game.state, hints: game.hints, elapsed: Math.round(watch.elapsed()), won: game.won });
}

/** A random deal of the classic 32,000, leaving out the one that cannot be won. */
function randomDeal() {
  let number;
  do number = (randomSeed() % 32000) + 1;
  while (LOST_DEALS.includes(number));
  return number;
}

function start(number, restart = false) {
  clearTimeout(autoTimer);
  clearHint();
  picked = null;
  if (game.counted && !game.won && !restart) {
    best.streak = 0; // a deal given up breaks the streak
    storageSet(BEST_KEY, best);
  }
  Object.assign(game, { state: deal(number), history: [], hints: 0, won: false, counted: restart && game.counted });
  watch.reset(0);
  $('dealInput').value = String(number);
  sound('shuffle');
  render();
  persist();
  setStatus((restart ? 'Deal #' + number + ' again, from the start.' : 'Deal #' + number + '.') +
    (LOST_DEALS.includes(number) ? ' This is the famous deal that cannot be won — good luck.' : ' Tap a card to move it, or drag it.'), 'info');
  if (settings.assist && settings.auto) after();
}

async function confirmLeave(title) {
  if (!game.state || !game.counted || game.won) return true; // only a game the player has made a move in
  return openDialog({
    title,
    text: 'This game counts as played and is not finished' + (title.startsWith('Restart') ? '.' : '; leaving it ends your winning streak.'),
    actions: [{ label: 'Keep playing', value: false, kind: 'ghost' }, { label: title.replace('?', ''), value: true, kind: 'primary' }],
    dismissValue: false
  });
}

async function requestNew(number = randomDeal()) {
  if (await confirmLeave('New deal?')) start(number);
}
async function requestRestart() {
  if (!game.counted) return;
  if (await confirmLeave('Restart this deal?')) start(game.state.deal, true);
}

/* ---------- controls ---------- */

document.addEventListener('keydown', (event) => {
  if (dialogOpen() || event.altKey || event.metaKey) return;
  if (event.ctrlKey) {
    if (event.key === 'z' || event.key === 'Z') {
      event.preventDefault();
      undo();
    }
    return;
  }
  if (event.target.closest?.('input, form')) return;
  if (event.key === 'Escape' && picked) {
    unpick();
    setStatus('Put back.', 'info');
  } else if (event.key === 'h' || event.key === 'H') hint();
  else if (event.key === 'n' || event.key === 'N') requestNew();
  else if (event.key === 'r' || event.key === 'R') requestRestart();
  else return;
  event.preventDefault();
});
$('undoBtn').addEventListener('click', undo);
$('hintBtn').addEventListener('click', hint);
$('restartBtn').addEventListener('click', requestRestart);
$('newBtn').addEventListener('click', () => requestNew());
$('dealForm').addEventListener('submit', (event) => {
  event.preventDefault();
  const number = Number($('dealInput').value);
  if (!Number.isInteger(number) || number < 1 || number > MAX_DEAL) {
    $('dealInput').setAttribute('aria-invalid', 'true');
    setStatus('A deal number is a whole number from 1 to 1,000,000.', 'warning');
    return;
  }
  $('dealInput').removeAttribute('aria-invalid');
  requestNew(number);
});
for (const [id, key] of [['optAssist', 'assist'], ['optAuto', 'auto'], ['optSound', 'sound']]) {
  $(id).checked = settings[key];
  $(id).addEventListener('change', (event) => {
    settings[key] = event.target.checked;
    saveSettings();
    if (key === 'assist') {
      clearTimeout(autoTimer);
      clearHint();
      picked = null;
      setStatus(settings.assist ? 'Help on: a tap sends a card where it fits; Hint is back.'
        : 'Classic play: tap a card to pick it up, then tap where it goes. No hints, nothing moves by itself.', 'info');
    }
    if (game.state && !game.won) {
      if ((key === 'auto' || key === 'assist') && settings.assist) after();
      else render();
    }
  });
}
new ResizeObserver(() => {
  if (game.state) render();
}).observe(table);
window.addEventListener('pagehide', persist);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) persist();
});

/* ---------- start ---------- */

function restore() {
  const saved = storageGet(SAVE_KEY, null);
  if (!saved || saved.version !== 1 || !saved.active || !validState(saved.state) || isWon(saved.state)) return false;
  Object.assign(game, {
    state: saved.state, history: [], won: false, counted: true, hints: Number.isInteger(saved.hints) && saved.hints >= 0 ? saved.hints : 0
  });
  $('dealInput').value = String(saved.state.deal);
  watch.reset(Math.max(0, Number(saved.elapsed) || 0));
  watch.start();
  render();
  setStatus('Welcome back — deal #' + saved.state.deal + ' is restored.', 'info');
  return true;
}

if (!restore()) start(randomDeal());
initPage();
