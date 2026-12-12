// Spider: the table, taps, drags, dealing, undo, hints, records. The rules live in core.js; the cards themselves
// (drawing, court pictures) come from the cards kit in shared/cards.
import {
  COLUMNS, RUNS, bestTarget, deal, dealBlock, dealRow, dealsLeft, faceOfId, findHint, isWon, lifted, move, runLength, validState
} from './core.js';
import { cardName } from '../../../shared/cards/cards.js';
import { makeCardElement } from '../../../shared/cards/faces.js';
import { formatClock, randomSeed } from '../../../shared/kit.js';
import {
  bindSegmented, createNode, createStopwatch, dialogOpen, initPage, openDialog, pauseWhenHidden, playTones, setSegmented, setStatus,
  storageGet, storageSet, vibrate
} from '../../../shared/game.js';

const SAVE_KEY = 'games.spider.save';
const SETTINGS_KEY = 'games.spider.settings';
const BEST_KEY = 'games.spider.best';
const $ = (id) => document.getElementById(id);
const SUIT_COUNTS = [1, 2, 4];

const storedSettings = storageGet(SETTINGS_KEY, {});
const settings = { suits: 1, assist: true, sound: true, ...(storedSettings && typeof storedSettings === 'object' ? storedSettings : {}) };
if (!SUIT_COUNTS.includes(settings.suits)) settings.suits = 1;
for (const key of ['assist', 'sound']) if (typeof settings[key] !== 'boolean') settings[key] = true;
const saveSettings = () => storageSet(SETTINGS_KEY, settings);

function readBest() {
  const raw = storageGet(BEST_KEY, {});
  const count = (value) => (Number.isInteger(value) && value >= 0 ? value : 0);
  const mode = (m) => ({ played: count(m?.played), won: count(m?.won), time: count(m?.time), score: count(m?.score) });
  return { s1: mode(raw?.s1), s2: mode(raw?.s2), s4: mode(raw?.s4) };
}
const best = readBest();
const totalWon = () => best.s1.won + best.s2.won + best.s4.won;

const table = $('table');
const game = { seed: 0, state: null, history: [], hints: 0, counted: false, won: false };
const watch = createStopwatch((ms) => {
  $('hudTime').textContent = formatClock(ms);
});
pauseWhenHidden(watch, () => Boolean(game.state) && game.counted && !game.won);

/* ---------- sounds ---------- */

const SOUNDS = {
  lift: [{ frequency: 1400, slide: 900, ms: 40, type: 'triangle', gain: 0.03 }],
  place: [{ frequency: 520, ms: 45, type: 'triangle', gain: 0.045 }],
  turn: [{ frequency: 780, ms: 40, type: 'sine', gain: 0.03 }],
  deal: [{ frequency: 300, slide: 700, ms: 140, type: 'triangle', gain: 0.035 }],
  run: [{ frequency: 523, ms: 80, type: 'triangle', gain: 0.05 }, { frequency: 784, ms: 80, at: 70, type: 'triangle', gain: 0.05 }, { frequency: 1047, ms: 160, at: 140, type: 'triangle', gain: 0.05 }],
  nope: [{ frequency: 180, ms: 90, type: 'square', gain: 0.025 }],
  shuffle: [{ frequency: 300, slide: 600, ms: 120, type: 'triangle', gain: 0.035 }, { frequency: 450, slide: 900, ms: 120, at: 100, type: 'triangle', gain: 0.03 }],
  hint: [{ frequency: 880, slide: 1320, ms: 150, type: 'sine', gain: 0.05 }],
  win: [{ frequency: 523, ms: 120 }, { frequency: 659, ms: 120, at: 110 }, { frequency: 784, ms: 120, at: 220 }, { frequency: 1047, ms: 160, at: 330 }, { frequency: 1319, ms: 420, at: 480 }]
};
function sound(name) {
  if (settings.sound) playTones(SOUNDS[name]);
}

/* ---------- the table ---------- */

const stockSlot = createNode('button', 'slot stock');
stockSlot.type = 'button';
const doneSlot = createNode('div', 'slot done');
const columnSlots = Array.from({ length: COLUMNS }, (_, col) => {
  const slot = createNode('button', 'slot pile');
  slot.type = 'button';
  slot.setAttribute('aria-label', 'Column ' + (col + 1));
  slot.dataset.pile = 'tableau';
  slot.dataset.index = String(col);
  return slot;
});
table.append(doneSlot, stockSlot, ...columnSlots);

// 104 card buttons; their faces depend on the number of suits, so they are made again for each game.
let cardEls = [];
let cardsFor = 0;
function makeCards(suits) {
  if (cardsFor === suits) return;
  for (const el of cardEls) el.remove();
  cardEls = Array.from({ length: 104 }, (_, id) => makeCardElement(faceOfId(id, suits), id));
  table.append(...cardEls);
  cardsFor = suits;
}

/* ---------- layout ---------- */

const geo = { cw: 60, ch: 84, gap: 5, tabY: 100, down: 8, up: 22 };
const pos = new Map(); // id → { x, y }
const colX = (i) => geo.gap + i * (geo.cw + geo.gap);

function measure() {
  const width = table.clientWidth || 600;
  geo.gap = Math.max(2, Math.min(8, width * 0.01));
  geo.cw = (width - geo.gap * (COLUMNS + 1)) / COLUMNS;
  geo.ch = geo.cw * 1.4;
  geo.tabY = geo.gap * 2.5 + geo.ch;
  geo.down = geo.ch * 0.1;
  geo.up = geo.ch * 0.27;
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
  place(doneSlot, colX(0), geo.gap);
  place(stockSlot, colX(COLUMNS - 1), geo.gap);
  columnSlots.forEach((slot, i) => place(slot, colX(i), geo.tabY));
  const deals = dealsLeft(state);
  stockSlot.textContent = deals ? '' : '·';
  stockSlot.setAttribute('aria-label', deals ? 'Stock: ' + deals + (deals === 1 ? ' deal' : ' deals') + ' left, deal a row' : 'Stock: empty');

  let z = 1;
  const show = (id, x, y, up, active) => {
    const el = cardEls[id];
    pos.set(id, { x, y });
    if (!el.classList.contains('dragging')) place(el, x, y);
    el.style.zIndex = String(z);
    z += 1;
    el.classList.toggle('down', !up);
    el.tabIndex = active ? 0 : -1;
    el.setAttribute('aria-label', up ? cardName(faceOfId(id, state.suits)) : 'Face-down card');
  };
  // Finished runs, overlapping from the left, the king on top of each.
  state.done.forEach((run, k) => {
    for (let i = run.length - 1; i >= 0; i -= 1) show(run[i], colX(0) + k * geo.cw * 0.32, geo.gap, true, false);
  });
  // The stock: one small pile per deal left, fanned to the left of its slot.
  state.stock.forEach((id, i) => {
    const pile = Math.floor(i / COLUMNS);
    show(id, colX(COLUMNS - 1) - (deals - 1 - pile) * geo.cw * 0.28, geo.gap, false, i === state.stock.length - 1);
  });

  // Columns: squeeze the steps when a column would run past the screen.
  const avail = Math.max(geo.ch * 3.4, window.innerHeight - 240 - geo.tabY);
  let bottom = geo.tabY + geo.ch * 3;
  state.tableau.forEach((column, col) => {
    const hidden = state.hidden[col];
    const upCount = column.length - hidden;
    let up = geo.up;
    let down = geo.down;
    const natural = hidden * down + Math.max(0, upCount - 1) * up + geo.ch;
    if (natural > avail && column.length > 1) {
      down = Math.min(down, geo.ch * 0.06);
      if (upCount > 1) up = Math.max(geo.ch * 0.13, (avail - geo.ch - hidden * down) / (upCount - 1));
    }
    const run = runLength(state, col);
    let y = geo.tabY;
    column.forEach((id, i) => {
      show(id, colX(col), y, i >= hidden, i >= column.length - run);
      y += i < hidden ? down : up;
    });
    bottom = Math.max(bottom, y - (column.length ? up : 0) + geo.ch + geo.gap);
  });
  table.style.setProperty('--h', Math.ceil(bottom + geo.gap) + 'px');

  table.classList.toggle('won', game.won);
  $('hudScore').textContent = String(state.score);
  $('hudMoves').textContent = String(state.moves);
  $('hudRuns').textContent = state.done.length + '/' + RUNS;
  $('undoBtn').disabled = !game.history.length || game.won;
  $('hintBtn').disabled = game.won;
  $('hintBtn').hidden = !settings.assist;
  $('dealBtn').disabled = game.won || !state.stock.length;
  $('dealBtn').textContent = state.stock.length ? 'Deal (' + deals + ')' : 'Deal';
  for (const slot of columnSlots) slot.tabIndex = settings.assist ? -1 : 0;
  for (const [id, el] of cardEls.entries()) el.classList.toggle('picked', Boolean(picked?.cards.includes(id)));
  $('record').textContent = totalWon() + ' won';
  const mode = best['s' + state.suits];
  $('suitsHelper').textContent = (state.suits === 1 ? '1 suit: all spades, the gentle start.' : state.suits === 2 ? '2 suits: spades and hearts.' : '4 suits: the real challenge.') +
    ' Won ' + mode.won + ' of ' + mode.played + (mode.time ? '; best time ' + formatClock(mode.time) + ', best score ' + mode.score : '') + '.';
}

/* ---------- moves ---------- */

function apply(next, effect) {
  if (!next) return false;
  clearHint();
  picked = null;
  const before = game.state;
  game.history.push(before);
  if (game.history.length > 400) game.history.shift();
  game.state = next;
  if (!game.counted) {
    game.counted = true;
    best['s' + next.suits].played += 1;
    storageSet(BEST_KEY, best);
  }
  watch.start();
  if (next.done.length > before.done.length) {
    sound('run');
    setStatus('A full run of ' + ['spades', 'hearts', 'diamonds', 'clubs'][Math.floor(faceOfId(next.done[next.done.length - 1][0], next.suits) / 13)] + ' is off the table — ' +
      (RUNS - next.done.length) + ' to go.', 'success');
  } else if (next.hidden.some((h, col) => h < before.hidden[col])) sound('turn');
  else sound(effect);
  render();
  persist();
  if (isWon(next)) won();
  return true;
}

function dealCards() {
  if (game.won || dialogOpen()) return;
  const block = dealBlock(game.state);
  if (block) {
    sound('nope');
    setStatus(block === 'gap' ? 'Every column needs a card before you deal: fill the empty one first.' : 'The stock is empty: no deals left.', 'warning');
    return;
  }
  apply(dealRow(game.state), 'deal');
  setStatus('Dealt a row. ' + (dealsLeft(game.state) ? dealsLeft(game.state) + (dealsLeft(game.state) === 1 ? ' deal' : ' deals') + ' left.' : 'That was the last deal.'), 'info');
}

/** Where a card is: { index, count } for a move from its column, 'stock', or null. */
function locate(id) {
  const { state } = game;
  if (state.stock.includes(id)) return 'stock';
  for (let col = 0; col < COLUMNS; col += 1) {
    const i = state.tableau[col].indexOf(id);
    if (i >= 0) {
      const count = state.tableau[col].length - i;
      return i >= state.hidden[col] && count <= runLength(state, col) ? { index: col, count } : null;
    }
  }
  return null;
}
const columnOf = (id) => {
  const col = game.state.tableau.findIndex((column) => column.includes(id));
  return col >= 0 ? { index: col } : null;
};

function shake(ids) {
  for (const id of ids) {
    const el = cardEls[id];
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
  }
}
const nameOf = (id) => cardName(faceOfId(id, game.state.suits));
const notRun = 'Only cards in order and in one suit move together.';

/* With help off (classic play) a tap only picks a run up; the next tap on a column puts it there. */
let picked = null; // { from, cards }

function unpick() {
  if (!picked) return;
  picked = null;
  render();
}

function putDown(to) {
  const current = picked;
  picked = null;
  const next = to && move(game.state, current.from, to);
  if (next) {
    apply(next, 'place');
    return;
  }
  if (to && to.index !== current.from.index) {
    sound('nope');
    shake(current.cards);
    setStatus(nameOf(current.cards[0]) + ' does not go there: it needs a card one rank higher.', 'warning');
  } else setStatus('Put back.', 'info');
  render();
}

function tap(id) {
  if (game.won || dialogOpen()) return;
  const from = locate(id);
  if (from === 'stock') {
    unpick();
    dealCards();
    return;
  }
  if (!settings.assist) {
    if (picked) {
      putDown(picked.cards.includes(id) ? null : columnOf(id));
      return;
    }
    if (!from) {
      setStatus(notRun, 'info');
      return;
    }
    picked = { from, cards: lifted(game.state, from) };
    sound('lift');
    setStatus(nameOf(id) + (picked.cards.length > 1 ? ' (with ' + (picked.cards.length - 1) + ' more)' : '') + ' picked up — tap where it goes.', 'info');
    render();
    return;
  }
  if (!from) {
    sound('nope');
    shake([id]);
    setStatus(notRun, 'warning');
    return;
  }
  const to = bestTarget(game.state, from);
  if (!to) {
    sound('nope');
    shake(lifted(game.state, from));
    setStatus(nameOf(id) + ' has nowhere to go right now.', 'warning');
    return;
  }
  apply(move(game.state, from, to), 'place');
}

/* ---------- dragging ---------- */

let drag = null;
let stockPress = null;
table.addEventListener('pointerdown', (event) => {
  if (event.button > 0 || game.won || dialogOpen()) return;
  const el = event.target.closest('.card');
  const onStock = el ? locate(Number(el.dataset.card)) === 'stock' : Boolean(event.target.closest('.stock'));
  if (onStock) {
    stockPress = event.pointerId;
    return;
  }
  if (!el) {
    const slot = event.target.closest('.slot.pile');
    if (picked && slot) putDown({ index: Number(slot.dataset.index) });
    else unpick();
    return;
  }
  const id = Number(el.dataset.card);
  const from = locate(id);
  drag = { id, from, cards: from && from !== 'stock' ? lifted(game.state, from) : [], x: event.clientX, y: event.clientY, pointer: event.pointerId, moved: false };
  try {
    table.setPointerCapture(event.pointerId);
  } catch {
    // Synthetic pointers (tests) cannot be captured.
  }
});
table.addEventListener('pointermove', (event) => {
  if (!drag || event.pointerId !== drag.pointer || !drag.cards.length) return;
  const dx = event.clientX - drag.x;
  const dy = event.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) < 7) return;
  if (!drag.moved) {
    drag.moved = true;
    if (picked) unpick();
    drag.cards.forEach((id, k) => {
      cardEls[id].classList.add('dragging');
      cardEls[id].style.zIndex = String(1000 + k);
    });
  }
  for (const id of drag.cards) {
    const p = pos.get(id);
    place(cardEls[id], p.x + dx, p.y + dy);
  }
  const target = dropTarget(event);
  columnSlots.forEach((slot, i) => slot.classList.toggle('target', target?.index === i));
});

/** The column under the pointer (by its whole height), or null. */
function dropTarget(event) {
  const rect = table.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  const col = Math.floor((x - geo.gap / 2) / (geo.cw + geo.gap));
  if (col < 0 || col >= COLUMNS || y < geo.tabY - geo.gap) return null;
  return { index: col };
}

function endDrag(event, cancelled) {
  if (!drag || event.pointerId !== drag.pointer) return;
  const current = drag;
  drag = null;
  for (const slot of columnSlots) slot.classList.remove('target');
  if (!current.moved) {
    if (!cancelled) tap(current.id);
    return;
  }
  for (const id of current.cards) cardEls[id].classList.remove('dragging');
  const target = cancelled ? null : dropTarget(event);
  const next = target && move(game.state, current.from, target);
  if (!next || !apply(next, 'place')) {
    if (target && target.index !== current.from.index) {
      sound('nope');
      setStatus(nameOf(current.cards[0]) + ' does not go there: it needs a card one rank higher.', 'warning');
    }
    render();
  }
}
table.addEventListener('pointerup', (event) => {
  if (stockPress !== null && stockPress === event.pointerId) {
    stockPress = null;
    dealCards();
    return;
  }
  endDrag(event, false);
});
table.addEventListener('pointercancel', (event) => {
  stockPress = null;
  endDrag(event, true);
});
// Keyboard: Enter or Space on a focused card or slot (a click with no pointer).
table.addEventListener('click', (event) => {
  if (event.detail !== 0) return;
  const el = event.target.closest('.card');
  const slot = event.target.closest('.slot.pile');
  if (el) tap(Number(el.dataset.card));
  else if (event.target.closest('.stock')) dealCards();
  else if (slot && picked) putDown({ index: Number(slot.dataset.index) });
});

/* ---------- hint, undo ---------- */

let hinted = [];
function clearHint() {
  for (const id of hinted) cardEls[id]?.classList.remove('hint');
  for (const slot of columnSlots) slot.classList.remove('target');
  hinted = [];
}

function hint() {
  if (game.won || !settings.assist || dialogOpen()) return;
  clearHint();
  const found = findHint(game.state, game.history.slice(-8));
  game.hints += 1;
  sound('hint');
  if (!found) {
    setStatus('No useful move left. Undo a few moves, or start a new game.', 'warning');
    return;
  }
  if (found.deal) {
    hinted = [game.state.stock[game.state.stock.length - 1]];
    setStatus('Nothing better on the table: deal a new row.', 'info');
  } else {
    hinted = lifted(game.state, found.from);
    const target = game.state.tableau[found.to.index];
    if (!target.length) columnSlots[found.to.index].classList.add('target');
    else hinted.push(target[target.length - 1]);
    setStatus('Hint: move the ' + nameOf(hinted[0]) + (found.from.count > 1 ? ' (with ' + (found.from.count - 1) + ' more)' : '') + ' ' +
      (target.length ? 'onto the ' + nameOf(target[target.length - 1]) : 'into the empty column') + '.', 'info');
  }
  for (const id of hinted) cardEls[id].classList.add('hint');
}

function undo() {
  if (!game.history.length || game.won) return;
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
  watch.stop();
  const time = Math.round(watch.elapsed());
  const { state } = game;
  const mode = best['s' + state.suits];
  mode.won += 1;
  const isBest = !mode.time || time < mode.time;
  if (isBest) mode.time = time;
  if (state.score > mode.score) mode.score = state.score;
  storageSet(BEST_KEY, best);
  render();
  persist();
  sound('win');
  vibrate([30, 60, 30]);
  setStatus('All eight runs cleared in ' + formatClock(time) + ', ' + state.moves + ' moves, ' + state.score + ' points' + (isBest ? ' — a new best time!' : '.'), 'success');
  await new Promise((resolve) => setTimeout(resolve, 700));
  if (!game.won || dialogOpen()) return;
  const again = await openDialog({
    title: isBest ? 'New best time' : 'You won!',
    text: 'All eight runs are off the table (' + state.suits + (state.suits === 1 ? ' suit).' : ' suits).'),
    details: [['Time', formatClock(time)], ['Moves', String(state.moves)], ['Score', String(state.score)], ['Won', mode.won + ' of ' + mode.played]],
    actions: [{ label: 'Close', value: false, kind: 'ghost' }, { label: 'New game', value: true, kind: 'primary' }],
    dismissValue: false
  });
  if (again) newGame();
}

function persist() {
  if (!game.state) return;
  storageSet(SAVE_KEY, { version: 1, active: !game.won && game.counted, seed: game.seed, state: game.state, hints: game.hints, elapsed: Math.round(watch.elapsed()), won: game.won });
}

function newGame() {
  clearHint();
  picked = null;
  game.seed = randomSeed();
  Object.assign(game, { state: deal(game.seed, settings.suits), history: [], hints: 0, counted: false, won: false });
  makeCards(settings.suits);
  watch.reset(0);
  sound('shuffle');
  render();
  persist();
  setStatus('New game, ' + settings.suits + (settings.suits === 1 ? ' suit' : ' suits') + '. Tap a card to move it, or drag it; tap the stock to deal.', 'info');
}

async function requestNew() {
  if (game.state && game.counted && !game.won) {
    const ok = await openDialog({
      title: 'New game?',
      text: 'This game counts as played and is not finished.',
      actions: [{ label: 'Keep playing', value: false, kind: 'ghost' }, { label: 'New game', value: true, kind: 'primary' }],
      dismissValue: false
    });
    if (!ok) {
      setSegmented($('suits'), String(game.state.suits));
      return;
    }
  }
  newGame();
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
  if (event.target.closest?.('.segmented, input')) return;
  if (event.key === 'Escape' && picked) {
    unpick();
    setStatus('Put back.', 'info');
  } else if (event.key === 'd' || event.key === 'D') dealCards();
  else if (event.key === 'h' || event.key === 'H') hint();
  else if (event.key === 'n' || event.key === 'N') requestNew();
  else return;
  event.preventDefault();
});
$('undoBtn').addEventListener('click', undo);
$('hintBtn').addEventListener('click', hint);
$('dealBtn').addEventListener('click', dealCards);
$('newBtn').addEventListener('click', requestNew);
bindSegmented($('suits'), (value) => {
  settings.suits = Number(value);
  saveSettings();
  requestNew();
});
for (const [id, key] of [['optAssist', 'assist'], ['optSound', 'sound']]) {
  $(id).checked = settings[key];
  $(id).addEventListener('change', (event) => {
    settings[key] = event.target.checked;
    saveSettings();
    if (key === 'assist') {
      clearHint();
      picked = null;
      setStatus(settings.assist ? 'Help on: a tap sends a run where it fits; Hint is back.'
        : 'Classic play: tap a card to pick its run up, then tap where it goes. No hints.', 'info');
    }
    if (game.state) render();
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
    seed: Number.isInteger(saved.seed) ? saved.seed >>> 0 : 0, state: saved.state, history: [], won: false, counted: true,
    hints: Number.isInteger(saved.hints) && saved.hints >= 0 ? saved.hints : 0
  });
  settings.suits = saved.state.suits;
  makeCards(saved.state.suits);
  watch.reset(Math.max(0, Number(saved.elapsed) || 0));
  watch.start();
  render();
  setStatus('Welcome back — your game is restored.', 'info');
  return true;
}

if (!restore()) newGame();
setSegmented($('suits'), String(game.state.suits));
initPage();
