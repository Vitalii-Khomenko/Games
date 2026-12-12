// Solitaire: the table, cards (drawn with CSS and SVG suit shapes), taps, drags, undo, hints, records.
// The rules live in core.js.
import {
  RANKS, SUITS, bestTarget, canFinish, cardName, deal, drawCards, findHint, finishStep, isRed, isWon, lifted, move, rankOf, safeHome, suitOf,
  validState
} from './core.js';
import { formatClock, randomSeed } from '../../../shared/kit.js';
import {
  bindSegmented, createNode, createStopwatch, createSvg, dialogOpen, initPage, openDialog, pauseWhenHidden, playTones, setSegmented,
  setStatus, storageGet, storageSet, vibrate
} from '../../../shared/game.js';

const SAVE_KEY = 'games.solitaire.save';
const SETTINGS_KEY = 'games.solitaire.settings';
const BEST_KEY = 'games.solitaire.best';
const $ = (id) => document.getElementById(id);

const storedSettings = storageGet(SETTINGS_KEY, {});
const settings = { draw: 1, assist: true, auto: true, sound: true, ...(storedSettings && typeof storedSettings === 'object' ? storedSettings : {}) };
if (settings.draw !== 1 && settings.draw !== 3) settings.draw = 1;
for (const key of ['assist', 'auto', 'sound']) if (typeof settings[key] !== 'boolean') settings[key] = true;
const saveSettings = () => storageSet(SETTINGS_KEY, settings);

function readBest() {
  const raw = storageGet(BEST_KEY, {});
  const count = (value) => (Number.isInteger(value) && value >= 0 ? value : 0);
  const mode = (m) => ({ time: count(m?.time), moves: count(m?.moves), score: count(m?.score) });
  return { played: count(raw?.played), won: count(raw?.won), draw1: mode(raw?.draw1), draw3: mode(raw?.draw3) };
}
const best = readBest();

const table = $('table');
const game = { seed: 0, state: null, history: [], hints: 0, counted: false, won: false };
const watch = createStopwatch((ms) => {
  $('hudTime').textContent = formatClock(ms);
});
pauseWhenHidden(watch, () => Boolean(game.state) && game.state.moves > 0 && !game.won);

/* ---------- sounds ---------- */

const SOUNDS = {
  flip: [{ frequency: 1400, slide: 900, ms: 40, type: 'triangle', gain: 0.03 }],
  place: [{ frequency: 520, ms: 45, type: 'triangle', gain: 0.045 }],
  home: [{ frequency: 660, ms: 60, type: 'triangle', gain: 0.05 }, { frequency: 990, ms: 90, at: 55, type: 'triangle', gain: 0.045 }],
  turn: [{ frequency: 780, ms: 40, type: 'sine', gain: 0.03 }],
  nope: [{ frequency: 180, ms: 90, type: 'square', gain: 0.025 }],
  recycle: [{ frequency: 400, slide: 800, ms: 160, type: 'triangle', gain: 0.035 }],
  shuffle: [{ frequency: 300, slide: 600, ms: 120, type: 'triangle', gain: 0.035 }, { frequency: 450, slide: 900, ms: 120, at: 100, type: 'triangle', gain: 0.03 }],
  hint: [{ frequency: 880, slide: 1320, ms: 150, type: 'sine', gain: 0.05 }],
  win: [{ frequency: 523, ms: 120 }, { frequency: 659, ms: 120, at: 110 }, { frequency: 784, ms: 120, at: 220 }, { frequency: 1047, ms: 160, at: 330 }, { frequency: 1319, ms: 420, at: 480 }]
};
function sound(name) {
  if (settings.sound) playTones(SOUNDS[name]);
}

/* ---------- cards, drawn once ---------- */

const SUIT_SHAPES = [
  [['path', { d: 'M50 6 C64 28 92 40 92 61 C92 75 82 83 70 83 C62 83 56 79 53 73 C54 83 58 90 66 96 H34 C42 90 46 83 47 73 C44 79 38 83 30 83 C18 83 8 75 8 61 C8 40 36 28 50 6 Z' }]],
  [['path', { d: 'M50 90 C22 66 6 50 6 31 C6 17 17 7 30 7 C40 7 47 13 50 21 C53 13 60 7 70 7 C83 7 94 17 94 31 C94 50 78 66 50 90 Z' }]],
  [['path', { d: 'M50 4 L86 50 L50 96 L14 50 Z' }]],
  [
    ['circle', { cx: 50, cy: 29, r: 19 }], ['circle', { cx: 28, cy: 60, r: 19 }], ['circle', { cx: 72, cy: 60, r: 19 }],
    ['path', { d: 'M45 50 H55 C55 74 59 86 67 95 H33 C41 86 45 74 45 50 Z' }]
  ]
];
function suitIcon(suit) {
  const svg = createSvg('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true', focusable: 'false' });
  for (const [tag, attrs] of SUIT_SHAPES[suit]) svg.append(createSvg(tag, attrs));
  return svg;
}

// Court-card pictures (assets/*.webp, embedded by the build); without them J, Q, K show a framed letter.
const ART = typeof GAME_ASSETS === 'object' ? GAME_ASSETS : {};
const COURT = { 11: 'jack', 12: 'queen', 13: 'king' };

const cardEls = [];
for (let card = 0; card < 52; card += 1) {
  const el = createNode('button', 'card' + (isRed(card) ? ' red' : ''));
  el.type = 'button';
  el.dataset.card = String(card);
  const rank = RANKS[rankOf(card) - 1];
  for (const cls of ['corner', 'corner end']) {
    const corner = createNode('span', cls);
    corner.append(createNode('span', '', rank), suitIcon(suitOf(card)));
    el.append(corner);
  }
  const picture = ART[COURT[rankOf(card)] + '-' + SUITS[suitOf(card)]];
  if (picture) {
    const img = createNode('img', 'art');
    img.src = picture;
    img.alt = '';
    img.draggable = false;
    el.classList.add('pictured');
    el.prepend(img);
  } else if (rankOf(card) > 10) {
    const face = createNode('span', 'face', rank);
    face.append(suitIcon(suitOf(card)));
    el.append(face);
  } else {
    const pip = createNode('span', 'pip');
    pip.append(suitIcon(suitOf(card)));
    el.append(pip);
  }
  cardEls.push(el);
}

const stockSlot = createNode('button', 'slot stock');
stockSlot.type = 'button';
stockSlot.setAttribute('aria-label', 'Stock');
// Foundations and columns are buttons too: with help off, a picked card goes to the one pressed next.
const pileSlot = (label, pile, index) => {
  const slot = createNode('button', 'slot pile');
  slot.type = 'button';
  slot.setAttribute('aria-label', label);
  slot.dataset.pile = pile;
  slot.dataset.index = String(index);
  return slot;
};
const foundationSlots = SUITS.map((name, suit) => {
  const slot = pileSlot(name[0].toUpperCase() + name.slice(1) + ' foundation', 'foundation', suit);
  slot.append(suitIcon(suit));
  return slot;
});
const wasteSlot = createNode('div', 'slot');
const columnSlots = [0, 1, 2, 3, 4, 5, 6].map((col) => pileSlot('Column ' + (col + 1), 'tableau', col));
table.append(stockSlot, wasteSlot, ...foundationSlots, ...columnSlots, ...cardEls);

/* ---------- layout ---------- */

const geo = { cw: 70, ch: 98, gap: 6, tabY: 120, down: 10, up: 26 };
const pos = new Map(); // card → { x, y }
const colX = (i) => geo.gap + i * (geo.cw + geo.gap);

function measure() {
  const width = table.clientWidth || 600;
  geo.gap = Math.max(3, Math.min(10, width * 0.014));
  geo.cw = (width - geo.gap * 8) / 7;
  geo.ch = geo.cw * 1.4;
  geo.tabY = geo.gap * 2 + geo.ch;
  geo.down = geo.ch * 0.11;
  geo.up = geo.ch * 0.31;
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
  place(stockSlot, colX(0), geo.gap);
  place(wasteSlot, colX(1), geo.gap);
  foundationSlots.forEach((slot, s) => place(slot, colX(3 + s), geo.gap));
  columnSlots.forEach((slot, i) => place(slot, colX(i), geo.tabY));
  stockSlot.textContent = !state.stock.length && state.waste.length ? '↻' : '';
  stockSlot.setAttribute('aria-label', state.stock.length ? 'Stock: ' + state.stock.length + ' cards, turn them' : state.waste.length ? 'Turn the waste over' : 'Stock: empty');

  let z = 1;
  const show = (card, x, y, up, active) => {
    const el = cardEls[card];
    pos.set(card, { x, y });
    if (!el.classList.contains('dragging')) place(el, x, y);
    el.style.zIndex = String(z);
    z += 1;
    el.classList.toggle('down', !up);
    el.tabIndex = active ? 0 : -1;
    el.setAttribute('aria-label', up ? cardName(card) : 'Face-down card');
  };
  state.stock.forEach((card, i) => show(card, colX(0), geo.gap, false, i === state.stock.length - 1));
  const fan = state.draw === 3 ? Math.min(3, state.waste.length) : 1;
  state.waste.forEach((card, i) => {
    const k = i - (state.waste.length - fan); // 0 … fan-1 for the fanned cards
    show(card, colX(1) + Math.max(0, k) * geo.cw * 0.3, geo.gap, true, i === state.waste.length - 1);
  });
  state.foundations.forEach((pile, s) => pile.forEach((card, i) => show(card, colX(3 + s), geo.gap, true, i === pile.length - 1)));

  // Columns: squeeze the face-up step when a column would run past the screen.
  const avail = Math.max(geo.ch * 3.4, window.innerHeight - 250 - geo.tabY);
  let bottom = geo.tabY + geo.ch * 2.4;
  state.tableau.forEach((column, col) => {
    const hidden = state.hidden[col];
    const upCount = column.length - hidden;
    let up = geo.up;
    if (upCount > 1) {
      const natural = hidden * geo.down + (upCount - 1) * up + geo.ch;
      if (natural > avail) up = Math.max(geo.ch * 0.15, (avail - geo.ch - hidden * geo.down) / (upCount - 1));
    }
    let y = geo.tabY;
    column.forEach((card, i) => {
      show(card, colX(col), y, i >= hidden, i >= hidden);
      y += i < hidden ? geo.down : up;
    });
    bottom = Math.max(bottom, y - (column.length ? up : 0) + geo.ch + geo.gap);
  });
  table.style.setProperty('--h', Math.ceil(bottom + geo.gap) + 'px');

  table.classList.toggle('won', game.won);
  $('hudScore').textContent = String(state.score);
  $('hudMoves').textContent = String(state.moves);
  const home = state.foundations.reduce((sum, f) => sum + f.length, 0);
  $('hudHome').textContent = home + '/52';
  $('undoBtn').disabled = !game.history.length || game.won;
  $('hintBtn').disabled = game.won;
  $('finishBtn').disabled = !canFinish(state);
  $('hintBtn').hidden = !settings.assist;
  $('finishBtn').hidden = !settings.assist;
  $('optAuto').disabled = !settings.assist;
  for (const slot of [...foundationSlots, ...columnSlots]) slot.tabIndex = settings.assist ? -1 : 0;
  for (const [card, el] of cardEls.entries()) el.classList.toggle('picked', Boolean(picked?.cards.includes(card)));
  $('record').textContent = best.won + ' won';
  const mode = best['draw' + state.draw];
  $('drawHelper').textContent = 'Draw ' + state.draw + (state.draw === 1 ? ': one card at a time, easier.' : ': three at a time, only the top one playable — harder.') +
    ' Best: ' + (mode.time ? formatClock(mode.time) + ', ' + mode.moves + ' moves, ' + mode.score + ' points' : 'not won yet') + '. Won ' + best.won + ' of ' + best.played + '.';
}

/* ---------- moves ---------- */

let autoTimer = 0;
function apply(next, effect) {
  if (!next) return false;
  clearTimeout(autoTimer);
  clearHint();
  picked = null;
  game.history.push(game.state);
  if (game.history.length > 300) game.history.shift();
  const turned = next.hidden.some((h, col) => h < game.state.hidden[col]);
  game.state = next;
  if (!game.counted) {
    game.counted = true;
    best.played += 1;
    storageSet(BEST_KEY, best);
  }
  watch.start();
  sound(turned ? 'turn' : effect);
  after();
  return true;
}

/** After a move: safe cards home one by one (if on), then a win or a note about finishing. */
function after() {
  render();
  persist();
  if (isWon(game.state)) {
    won();
    return;
  }
  if (!settings.assist) return;
  if (settings.auto) {
    const next = safeHome(game.state);
    if (next) {
      autoTimer = setTimeout(() => {
        game.state = next;
        sound('home');
        after();
      }, 150);
      return;
    }
  }
  if (canFinish(game.state)) setStatus('Every card is face up — press Finish to send them all home.', 'success');
}

function draw() {
  if (game.won || dialogOpen()) return;
  const next = drawCards(game.state);
  if (!next) {
    setStatus('The stock and the waste are both empty.', 'info');
    return;
  }
  const recycled = !game.state.stock.length;
  apply(next, recycled ? 'recycle' : 'flip');
  if (recycled) setStatus('Waste turned over' + (next.draw === 1 ? ' (−100 points).' : ' (−20 points).'), 'info');
}

/** Where a card is: { pile, index, count } for a move, or null if it cannot be picked up. */
function locate(card) {
  const { state } = game;
  if (state.waste[state.waste.length - 1] === card) return { pile: 'waste', index: 0 };
  for (let s = 0; s < 4; s += 1) if (state.foundations[s][state.foundations[s].length - 1] === card) return { pile: 'foundation', index: s };
  for (let col = 0; col < 7; col += 1) {
    const i = state.tableau[col].indexOf(card);
    if (i >= 0) return i >= state.hidden[col] ? { pile: 'tableau', index: col, count: state.tableau[col].length - i } : null;
  }
  if (state.stock[state.stock.length - 1] === card) return { pile: 'stock' };
  return null;
}

function shake(cards) {
  for (const card of cards) {
    const el = cardEls[card];
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
  }
}

/** The pile a card lies in, as a place to put cards: a foundation or a column (any card of it), else null. */
function pileOf(card) {
  const { state } = game;
  for (let s = 0; s < 4; s += 1) if (state.foundations[s].includes(card)) return { pile: 'foundation', index: s };
  for (let col = 0; col < 7; col += 1) if (state.tableau[col].includes(card)) return { pile: 'tableau', index: col };
  return null;
}

/* With help off (classic play) a tap only picks a card up; the next tap on a pile puts it there. */
let picked = null; // { from, cards }

function unpick() {
  if (!picked) return;
  picked = null;
  render();
}

/** Put the picked cards on a pile; a miss puts them back. */
function putDown(to) {
  const current = picked;
  picked = null;
  const next = to && move(game.state, current.from, to);
  if (next) {
    apply(next, to.pile === 'foundation' ? 'home' : 'place');
    return;
  }
  if (to && !(to.pile === current.from.pile && to.index === current.from.index)) {
    sound('nope');
    shake(current.cards);
    setStatus(cardName(current.cards[0]) + ' does not go there.', 'warning');
  } else setStatus('Put back.', 'info');
  render();
}

function pick(card) {
  if (picked) {
    putDown(picked.cards.includes(card) ? null : pileOf(card));
    return;
  }
  const from = locate(card);
  if (!from) return;
  picked = { from, cards: lifted(game.state, from) };
  sound('flip');
  setStatus(cardName(card) + (picked.cards.length > 1 ? ' (with ' + (picked.cards.length - 1) + ' more)' : '') + ' picked up — tap where it goes.', 'info');
  render();
}

function tap(card) {
  if (game.won || dialogOpen()) return;
  const from = locate(card);
  if (from?.pile === 'stock') {
    unpick();
    draw();
    return;
  }
  if (!settings.assist) {
    pick(card);
    return;
  }
  if (!from) return;
  const to = bestTarget(game.state, from);
  if (!to) {
    sound('nope');
    shake(lifted(game.state, from));
    setStatus(cardName(card) + ' has nowhere to go right now.', 'warning');
    return;
  }
  apply(move(game.state, from, to), to.pile === 'foundation' ? 'home' : 'place');
}

/* ---------- dragging ---------- */

let drag = null;
let stockPress = null; // a press on the stock (its top card or the empty spot) turns cards on release
table.addEventListener('pointerdown', (event) => {
  if (event.button > 0 || game.won || dialogOpen()) return;
  const el = event.target.closest('.card');
  const onStock = el ? locate(Number(el.dataset.card))?.pile === 'stock' : Boolean(event.target.closest('.stock'));
  if (onStock) {
    stockPress = event.pointerId;
    return;
  }
  if (!el) {
    const slot = event.target.closest('.slot.pile');
    if (picked && slot) putDown({ pile: slot.dataset.pile, index: Number(slot.dataset.index) });
    else unpick();
    return;
  }
  const card = Number(el.dataset.card);
  const from = locate(card);
  if (!from) return;
  const cards = lifted(game.state, from);
  if (!cards.length) return;
  drag = { from, cards, x: event.clientX, y: event.clientY, id: event.pointerId, moved: false };
  try {
    table.setPointerCapture(event.pointerId);
  } catch {
    // Synthetic pointers (tests) cannot be captured.
  }
});
table.addEventListener('pointermove', (event) => {
  if (!drag || event.pointerId !== drag.id) return;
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
  const target = dropTarget(event);
  for (const [i, slot] of foundationSlots.entries()) slot.classList.toggle('target', target?.pile === 'foundation' && target.index === i);
  for (const [i, slot] of columnSlots.entries()) slot.classList.toggle('target', target?.pile === 'tableau' && target.index === i);
});

/** The pile under the pointer (foundations by their slot, columns by their whole height). */
function dropTarget(event) {
  const rect = table.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  const col = Math.floor((x - geo.gap / 2) / (geo.cw + geo.gap));
  if (col < 0 || col > 6) return null;
  if (y < geo.tabY - geo.gap) return col >= 3 ? { pile: 'foundation', index: col - 3 } : null;
  return { pile: 'tableau', index: col };
}

function endDrag(event, cancelled) {
  if (!drag || event.pointerId !== drag.id) return;
  const current = drag;
  drag = null;
  for (const slot of [...foundationSlots, ...columnSlots]) slot.classList.remove('target');
  if (!current.moved) {
    if (!cancelled) tap(current.cards[0]);
    return;
  }
  for (const card of current.cards) cardEls[card].classList.remove('dragging');
  const target = cancelled ? null : dropTarget(event);
  const next = target && move(game.state, current.from, target);
  if (!next || !apply(next, target.pile === 'foundation' ? 'home' : 'place')) {
    if (target && !(target.pile === current.from.pile && target.index === current.from.index)) {
      sound('nope');
      setStatus(cardName(current.cards[0]) + ' does not go there.', 'warning');
    }
    render();
  }
}
table.addEventListener('pointerup', (event) => {
  if (stockPress !== null && stockPress === event.pointerId) {
    stockPress = null;
    draw();
    return;
  }
  endDrag(event, false);
});
table.addEventListener('pointercancel', (event) => {
  stockPress = null;
  endDrag(event, true);
});
// Keyboard: Enter or Space on a focused card (a click with no pointer).
table.addEventListener('click', (event) => {
  if (event.detail !== 0) return;
  const el = event.target.closest('.card');
  const slot = event.target.closest('.slot.pile');
  if (el) tap(Number(el.dataset.card));
  else if (event.target.closest('.stock')) draw();
  else if (slot && picked) putDown({ pile: slot.dataset.pile, index: Number(slot.dataset.index) });
});

/* ---------- hint, undo, finish ---------- */

let hinted = [];
function clearHint() {
  for (const card of hinted) cardEls[card].classList.remove('hint');
  hinted = [];
}

function hint() {
  if (game.won || !settings.assist) return;
  clearHint();
  const found = findHint(game.state);
  game.hints += 1;
  sound('hint');
  if (!found) {
    setStatus('No moves left. Undo a few moves, or start a new deal.', 'warning');
    return;
  }
  if (found.draw) {
    const top = game.state.stock[game.state.stock.length - 1];
    if (top !== undefined) hinted = [top];
    setStatus(game.state.stock.length ? 'Turn a card from the stock.' : 'Turn the waste over and go through the stock again.', 'info');
  } else {
    hinted = lifted(game.state, found.from);
    const where = found.to.pile === 'foundation' ? 'home to its foundation'
      : game.state.tableau[found.to.index].length ? 'onto the ' + cardName(game.state.tableau[found.to.index][game.state.tableau[found.to.index].length - 1])
        : 'into the empty column';
    setStatus('Hint: move the ' + cardName(hinted[0]) + (hinted.length > 1 ? ' (with ' + (hinted.length - 1) + ' more)' : '') + ' ' + where + '.', 'info');
  }
  for (const card of hinted) cardEls[card].classList.add('hint');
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

function finish() {
  if (!settings.assist || !canFinish(game.state)) return;
  game.history.push(game.state);
  const stepHome = () => {
    const next = finishStep(game.state);
    if (!next) return;
    game.state = next;
    sound('home');
    render();
    if (isWon(game.state)) {
      persist();
      won();
    } else autoTimer = setTimeout(stepHome, 90);
  };
  clearTimeout(autoTimer);
  stepHome();
}

/* ---------- game ---------- */

async function won() {
  game.won = true;
  clearTimeout(autoTimer);
  watch.stop();
  const time = Math.round(watch.elapsed());
  const { state } = game;
  const mode = best['draw' + state.draw];
  best.won += 1;
  const isBest = !mode.time || time < mode.time;
  if (isBest) mode.time = time;
  if (!mode.moves || state.moves < mode.moves) mode.moves = state.moves;
  if (state.score > mode.score) mode.score = state.score;
  storageSet(BEST_KEY, best);
  render();
  persist();
  sound('win');
  vibrate([30, 60, 30]);
  setStatus('Won in ' + formatClock(time) + ', ' + state.moves + ' moves, ' + state.score + ' points' + (isBest ? ' — a new best time!' : '.'), 'success');
  await new Promise((resolve) => setTimeout(resolve, 700));
  if (!game.won || dialogOpen()) return;
  const again = await openDialog({
    title: isBest ? 'New best time' : 'You won!',
    text: 'All fifty-two cards are home.',
    details: [['Time', formatClock(time)], ['Moves', String(state.moves)], ['Score', String(state.score)], ['Won', best.won + ' of ' + best.played]],
    actions: [{ label: 'Close', value: false, kind: 'ghost' }, { label: 'New deal', value: true, kind: 'primary' }],
    dismissValue: false
  });
  if (again) newDeal();
}

function persist() {
  if (!game.state) return;
  storageSet(SAVE_KEY, { version: 1, active: !game.won && game.state.moves > 0, seed: game.seed, state: game.state, hints: game.hints, elapsed: Math.round(watch.elapsed()), won: game.won });
}

function newDeal() {
  clearTimeout(autoTimer);
  clearHint();
  game.seed = randomSeed();
  Object.assign(game, { state: deal(game.seed, settings.draw), history: [], hints: 0, counted: false, won: false });
  watch.reset(0);
  sound('shuffle');
  render();
  persist();
  setStatus('New deal, draw ' + settings.draw + '. Tap a card to move it, or drag it.', 'info');
}

async function requestNew() {
  if (game.state && game.state.moves > 0 && !game.won) {
    const ok = await openDialog({
      title: 'New deal?',
      text: 'This game counts as played and is not finished.',
      actions: [{ label: 'Keep playing', value: false, kind: 'ghost' }, { label: 'New deal', value: true, kind: 'primary' }],
      dismissValue: false
    });
    if (!ok) {
      setSegmented($('draws'), String(game.state.draw));
      return;
    }
  }
  newDeal();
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
  } else if (event.key === 'd' || event.key === 'D') draw();
  else if (event.key === 'h' || event.key === 'H') hint();
  else if (event.key === 'n' || event.key === 'N') requestNew();
  else return;
  event.preventDefault();
});
$('undoBtn').addEventListener('click', undo);
$('hintBtn').addEventListener('click', hint);
$('finishBtn').addEventListener('click', finish);
$('newBtn').addEventListener('click', requestNew);
bindSegmented($('draws'), (value) => {
  settings.draw = Number(value);
  saveSettings();
  requestNew();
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
      setStatus(settings.assist ? 'Help on: a tap sends a card where it fits; Hint and Finish are back.'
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
    seed: Number.isInteger(saved.seed) ? saved.seed >>> 0 : 0, state: saved.state, history: [], won: false, counted: true,
    hints: Number.isInteger(saved.hints) && saved.hints >= 0 ? saved.hints : 0
  });
  settings.draw = saved.state.draw;
  watch.reset(Math.max(0, Number(saved.elapsed) || 0));
  watch.start();
  render();
  setStatus('Welcome back — your game is restored.', 'info');
  return true;
}

setSegmented($('draws'), String(settings.draw));
if (!restore()) newDeal();
setSegmented($('draws'), String(game.state.draw));
initPage();
