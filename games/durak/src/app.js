// Durak: seats, the table, your hand, the computer players' turns, records. The rules and the computer players live
// in core.js; the cards themselves (drawing, court pictures) come from the cards kit in shared/cards.
import {
  DECK, LEVELS, actorOf, beats, canThrow, canTransfer, chooseAction, legalActions, newGame, play, sortHand, validState
} from './core.js';
import { RANKS, SUITS, rankOf, suitOf } from '../../../shared/cards/cards.js';
import { makeCardElement } from '../../../shared/cards/faces.js';
import { randomSeed } from '../../../shared/kit.js';
import {
  bindSegmented, createNode, dialogOpen, initPage, openDialog, playTones, setSegmented, setStatus, storageGet, storageSet, vibrate
} from '../../../shared/game.js';

const SAVE_KEY = 'games.durak.save';
const SETTINGS_KEY = 'games.durak.settings';
const BEST_KEY = 'games.durak.best';
const $ = (id) => document.getElementById(id);
const NAMES = ['You', 'Ivan', 'Olga', 'Misha'];
const SUIT_MARKS = ['♠', '♥', '♦', '♣'];

const storedSettings = storageGet(SETTINGS_KEY, {});
const settings = {
  players: 2, level: 'normal', transfer: false, assist: true, fast: false, sound: true,
  ...(storedSettings && typeof storedSettings === 'object' ? storedSettings : {})
};
if (![2, 3, 4].includes(settings.players)) settings.players = 2;
if (!LEVELS.includes(settings.level)) settings.level = 'normal';
for (const key of ['transfer', 'assist', 'fast', 'sound']) if (typeof settings[key] !== 'boolean') settings[key] = key === 'assist' || key === 'sound';
const saveSettings = () => storageSet(SETTINGS_KEY, settings);

function readBest() {
  const raw = storageGet(BEST_KEY, {});
  const count = (value) => (Number.isInteger(value) && value >= 0 ? value : 0);
  return { played: count(raw?.played), won: count(raw?.won), lost: count(raw?.lost), draws: count(raw?.draws), streak: count(raw?.streak), bestStreak: count(raw?.bestStreak) };
}
const best = readBest();

const table = $('table');
const game = { state: null, level: 'normal', counted: false, finished: false };
const short = (face) => RANKS[rankOf(face) - 1] + SUIT_MARKS[suitOf(face)];
const who = (p) => NAMES[p];

/* ---------- sounds ---------- */

const SOUNDS = {
  play: [{ frequency: 520, ms: 45, type: 'triangle', gain: 0.045 }],
  beat: [{ frequency: 700, ms: 50, type: 'triangle', gain: 0.045 }, { frequency: 940, ms: 60, at: 45, type: 'triangle', gain: 0.04 }],
  take: [{ frequency: 420, slide: 220, ms: 220, type: 'triangle', gain: 0.045 }],
  out: [{ frequency: 300, slide: 600, ms: 140, type: 'triangle', gain: 0.035 }],
  pass: [{ frequency: 620, ms: 40, type: 'sine', gain: 0.03 }],
  nope: [{ frequency: 180, ms: 90, type: 'square', gain: 0.025 }],
  shuffle: [{ frequency: 300, slide: 600, ms: 120, type: 'triangle', gain: 0.035 }, { frequency: 450, slide: 900, ms: 120, at: 100, type: 'triangle', gain: 0.03 }],
  win: [{ frequency: 523, ms: 120 }, { frequency: 659, ms: 120, at: 110 }, { frequency: 784, ms: 120, at: 220 }, { frequency: 1047, ms: 160, at: 330 }, { frequency: 1319, ms: 420, at: 480 }],
  lose: [{ frequency: 392, ms: 180, type: 'triangle' }, { frequency: 330, ms: 180, at: 170, type: 'triangle' }, { frequency: 262, ms: 420, at: 340, type: 'triangle' }]
};
function sound(name) {
  if (settings.sound) playTones(SOUNDS[name]);
}

/* ---------- the table, built once ---------- */

const cardEls = new Map(DECK.map((face) => [face, makeCardElement(face)]));
const seatEls = NAMES.map(() => createNode('div', 'seat'));
const deckCount = createNode('div', 'pile-count');
const discardCount = createNode('div', 'pile-count');
table.append(...seatEls, deckCount, discardCount, ...cardEls.values());

/* ---------- layout ---------- */

const geo = { cw: 60, ch: 84, gap: 8 };
function place(el, x, y) {
  el.style.setProperty('--x', x + 'px');
  el.style.setProperty('--y', y + 'px');
}

let picked = null; // a card of yours picked up to beat a chosen card

function render() {
  const { state } = game;
  const width = table.clientWidth || 600;
  geo.gap = Math.max(4, Math.min(10, width * 0.014));
  geo.cw = Math.max(40, Math.min(74, width / 8.2));
  geo.ch = geo.cw * 1.4;
  const { cw, ch, gap } = geo;
  table.style.setProperty('--cw', cw + 'px');
  table.style.setProperty('--ch', ch + 'px');
  const actor = actorOf(state);
  const myTurn = actor?.player === 0 && !game.finished;
  const reveal = state.over;

  let z = 1;
  const show = (face, x, y, up, extra = {}) => {
    const el = cardEls.get(face);
    place(el, x, y);
    el.style.zIndex = String(extra.z ?? z);
    z += 1;
    el.classList.toggle('down', !up);
    el.classList.toggle('trump-card', Boolean(extra.trump));
    el.classList.toggle('mine', Boolean(extra.mine));
    el.tabIndex = extra.focus ? 0 : -1;
    el.setAttribute('aria-label', up ? short(face) + (extra.label ?? '') : 'Face-down card');
    el.hidden = Boolean(extra.hide);
  };
  const fan = (cards, centerX, y, room, up, extra = {}) => {
    const step = cards.length > 1 ? Math.min(extra.step ?? cw * 0.28, (room - cw) / (cards.length - 1)) : 0;
    const startX = centerX - (step * (cards.length - 1) + cw) / 2;
    cards.forEach((face, i) => show(face, startX + i * step, y, up, extra));
  };

  // Opponents across the top, in the order of play from your left.
  const others = [...Array(state.players).keys()].slice(1);
  const slot = (width - gap * 2) / others.length;
  const labelH = 22;
  others.forEach((p, k) => {
    const cx = gap + slot * (k + 0.5);
    fan(sortHand(state.hands[p], state.trump), cx, gap, Math.min(slot - gap, cw * 3.2), reveal);
    place(seatEls[p], cx, gap + ch + 4);
  });
  for (let p = state.players; p < NAMES.length; p += 1) seatEls[p].hidden = true;

  // The deck on the left with the trump card under it; the discard pile on the right.
  const midY = gap + ch + labelH + gap * 2;
  const deckX = gap + ch * 0.15;
  const deckCards = state.deck;
  deckCards.forEach((face, i) => {
    const isTrumpCard = i === deckCards.length - 1;
    if (isTrumpCard) show(face, deckX + cw * 0.3, midY + (ch - cw) / 2 + cw * 0.15, true, { trump: true, z: 1, label: ', the trump card' });
    else show(face, deckX - Math.min(i, 6) * 0.6, midY - Math.min(i, 6) * 0.6, false, { z: 2 + (deckCards.length - i) });
  });
  z = 60;
  place(deckCount, deckX + cw / 2, midY + ch + 4);
  deckCount.textContent = state.deck.length ? state.deck.length + ' left' : '';
  const discardX = width - gap - cw;
  state.discard.forEach((face, i) => show(face, discardX + ((face * 7) % 9) - 4, midY + ((face * 5) % 7) - 3, false, { z: 20 + i }));
  place(discardCount, discardX + cw / 2, midY + ch + 4);
  discardCount.textContent = state.discard.length ? state.discard.length + ' out' : '';

  // The table: attack cards with their answers on top, in rows.
  const areaX = deckX + ch + gap;
  const areaW = discardX - gap - areaX;
  const pairW = cw * 1.32;
  const perRow = Math.max(2, Math.min(6, Math.floor(areaW / pairW)));
  const rows = Math.ceil(Math.max(1, state.table.length) / perRow);
  const rowsShown = Math.max(rows, Math.ceil(6 / perRow) > 1 ? 2 : 1);
  const rowH = ch * 1.24;
  const startX = areaX + (areaW - Math.min(perRow, Math.max(1, state.table.length)) * pairW) / 2;
  z = 100;
  const targets = picked !== null ? beatTargets(picked) : [];
  state.table.forEach((pair, i) => {
    const x = startX + (i % perRow) * pairW;
    const y = midY + Math.floor(i / perRow) * rowH;
    show(pair.a, x, y, true, { z: 100 + i * 2, label: pair.d === null ? ', to beat' : '', focus: myTurn && actor.role === 'defend' && picked !== null && targets.includes(i) });
    cardEls.get(pair.a).classList.toggle('beatable', targets.includes(i));
    if (pair.d !== null) show(pair.d, x + cw * 0.22, y + ch * 0.18, true, { z: 101 + i * 2, label: ', beating ' + short(pair.a) });
  });

  // Your hand at the bottom.
  const handY = midY + rowsShown * rowH + gap * 2;
  const mine = sortHand(state.hands[0], state.trump);
  const playable = new Set(settings.assist && myTurn ? legalActions(state).filter((a) => a.card !== undefined).map((a) => a.card) : []);
  z = 300;
  fan(mine, width / 2, handY, width - gap * 2, true, { step: cw * 0.78, mine: true, focus: true });
  for (const [face, el] of cardEls) {
    const inHand = state.hands[0].includes(face);
    el.classList.toggle('playable', inHand && playable.has(face) && picked !== face);
    el.classList.toggle('picked', inHand && picked === face);
    if (!state.table.some((pair) => pair.a === face)) el.classList.remove('beatable');
  }
  place(seatEls[0], width / 2, handY + ch + 6);
  table.style.setProperty('--h', Math.ceil(handY + ch + labelH + gap * 2) + 'px');

  // Seat labels: name, cards, role.
  for (let p = 0; p < state.players; p += 1) {
    const el = seatEls[p];
    el.hidden = false;
    const out = state.out.includes(p);
    const role = out ? 'out' : p === state.attacker ? 'attacks' : p === state.defender ? 'defends' : '';
    el.replaceChildren(createNode('b', '', who(p)), document.createTextNode(' · ' + state.hands[p].length + (role ? ' · ' + role : '')));
    el.className = 'seat' + (out ? ' out' : p === state.attacker ? ' attack' : p === state.defender ? ' defend' : '') +
      (actor?.player === p && !state.over ? ' turn' : '') + (state.over && state.loser === p ? ' fool' : '');
    if (state.over && state.loser === p) el.replaceChildren(createNode('b', '', who(p)), document.createTextNode(' · durak'));
  }

  // HUD and buttons.
  $('hudTurn').textContent = state.over ? 'Over' : !actor ? '—' : actor.player === 0 ? (actor.role === 'defend' ? 'Defend' : actor.role === 'attack' ? 'Attack' : 'Add?') : who(actor.player);
  $('hudTrump').textContent = SUIT_MARKS[state.trump];
  $('hudTrump').classList.toggle('err', state.trump === 1 || state.trump === 2);
  $('hudDeck').textContent = String(state.deck.length);
  $('hudRecord').textContent = best.won + '–' + best.lost;
  const actions = myTurn ? legalActions(state) : [];
  $('takeBtn').disabled = !actions.some((a) => a.type === 'take');
  $('doneBtn').disabled = !actions.some((a) => a.type === 'pass');
  $('transferBtn').hidden = !state.transfer;
  $('actions').classList.toggle('grid-4', state.transfer);
  $('actions').classList.toggle('grid-3', !state.transfer);
  $('transferBtn').disabled = !actions.some((a) => a.type === 'transfer' && (picked === null || a.card === picked));
  $('record').textContent = best.won + ' won';
  $('newHelper').textContent = 'Played ' + best.played + ': won ' + best.won + ', durak ' + best.lost + (best.draws ? ', drawn ' + best.draws : '') +
    '. Streak ' + best.streak + (best.bestStreak ? ' (best ' + best.bestStreak + ')' : '') + '.';
}

/* ---------- moves ---------- */

let aiTimer = 0;
const pause = (ms) => (settings.fast ? Math.round(ms * 0.45) : ms);

function describe(action, before, after) {
  const name = who(action.player);
  const you = action.player === 0;
  switch (action.type) {
    case 'attack': return name + (you ? ' attack' : ' attacks') + ' with ' + short(action.card) + '.';
    case 'throw': return name + (you ? ' add ' : ' adds ') + short(action.card) + '.';
    case 'defend': return name + (you ? ' beat ' : ' beats ') + short(before.table[action.target].a) + ' with ' + short(action.card) + '.';
    case 'transfer': return name + (you ? ' pass' : ' passes') + ' it on with ' + short(action.card) + ' — ' + who(after.defender) + (after.defender === 0 ? ' defend now.' : ' defends now.');
    case 'take': return name + (you ? ' take' : ' takes') + ' the cards.';
    case 'pass': return name + (you ? ' are' : ' is') + ' done.';
    default: return '';
  }
}

function act(action) {
  const before = game.state;
  const after = play(before, action);
  if (!after) return false;
  clearTimeout(aiTimer);
  picked = null;
  game.state = after;
  if (!game.counted && action.player === 0) {
    game.counted = true;
    best.played += 1;
    storageSet(BEST_KEY, best);
  }
  let message = describe(action, before, after);
  const boutOver = before.table.length && !after.table.length;
  if (boutOver) {
    const took = before.taking;
    message += took ? ' ' + who(before.defender) + (before.defender === 0 ? ' pick up ' : ' picks up ') + before.table.flatMap((p) => (p.d === null ? [p.a] : [p.a, p.d])).length + ' cards.'
      : ' All beaten: the cards go out.';
    const newlyOut = after.out.filter((p) => !before.out.includes(p));
    for (const p of newlyOut) message += ' ' + who(p) + (p === 0 ? ' are out of cards — safe!' : ' is out of cards.');
    sound(took ? 'take' : 'out');
  } else sound(action.type === 'defend' ? 'beat' : action.type === 'take' ? 'take' : action.type === 'pass' ? 'pass' : 'play');
  if (action.card !== undefined) {
    const el = cardEls.get(action.card);
    el.classList.remove('fresh');
    void el.offsetWidth;
    el.classList.add('fresh');
  }
  render();
  persist();
  if (after.over) {
    finish();
    return true;
  }
  const next = actorOf(after);
  if (next?.player === 0) message += ' ' + yourTurnText(next.role);
  setStatus(message, next?.player === 0 ? 'success' : 'info');
  schedule(boutOver ? 900 : 650);
  return true;
}

function yourTurnText(role) {
  if (role === 'attack') return 'Your attack: play any card.';
  if (role === 'defend') return 'Beat it, or take.';
  return 'Add a card of the same rank, or press Done.';
}

/** Lets a computer player act after a short pause. */
function schedule(ms) {
  clearTimeout(aiTimer);
  const actor = actorOf(game.state);
  if (!actor || actor.player === 0 || game.finished) return;
  aiTimer = setTimeout(() => {
    if (dialogOpen()) {
      schedule(400);
      return;
    }
    act(chooseAction(game.state, game.level));
  }, pause(ms));
}

/** Which uncovered cards on the table `face` beats. */
function beatTargets(face) {
  const { state } = game;
  return state.table.map((pair, i) => (pair.d === null && beats(state.trump, pair.a, face) ? i : -1)).filter((i) => i >= 0);
}

function refuse(text) {
  sound('nope');
  setStatus(text, 'warning');
}

function tapHand(face) {
  if (game.finished || dialogOpen()) return;
  const { state } = game;
  const actor = actorOf(state);
  if (!actor || actor.player !== 0) {
    refuse('Wait: it is ' + who(actor?.player ?? 0) + '’s turn.');
    return;
  }
  if (actor.role === 'attack' || actor.role === 'throw') {
    if (canThrow(state, 0, face)) act({ type: actor.role, player: 0, card: face });
    else if (state.table.length >= state.limit) refuse('No more cards this round: the table is full.');
    else refuse(short(face) + ' cannot be added: only ranks already on the table.');
    return;
  }
  // Defending.
  if (picked === face) {
    picked = null;
    render();
    setStatus('Put back.', 'info');
    return;
  }
  const targets = beatTargets(face);
  const transfer = canTransfer(state, face);
  if (!targets.length && !transfer) {
    refuse(short(face) + ' beats nothing on the table' + (state.transfer ? ' and cannot pass it on.' : '.'));
    return;
  }
  if (settings.assist && targets.length + (transfer ? 1 : 0) === 1) {
    if (transfer) act({ type: 'transfer', player: 0, card: face });
    else act({ type: 'defend', player: 0, card: face, target: targets[0] });
    return;
  }
  picked = face;
  render();
  setStatus(short(face) + ' picked up — tap the card it should beat' + (transfer ? ', or press Transfer to pass it on.' : '.'), 'info');
}

function tapTable(face) {
  if (picked === null || game.finished) return;
  const target = game.state.table.findIndex((pair) => pair.a === face && pair.d === null);
  if (target < 0) return;
  if (!act({ type: 'defend', player: 0, card: picked, target })) refuse(short(picked) + ' does not beat ' + short(face) + '.');
}

function humanAction(type) {
  if (game.finished || dialogOpen()) return;
  const actions = legalActions(game.state);
  if (type === 'transfer') {
    const options = actions.filter((a) => a.type === 'transfer' && (picked === null || a.card === picked));
    if (options.length === 1 || (options.length && picked !== null)) act(options[0]);
    else if (options.length) setStatus('Tap the card to pass it on with.', 'info');
    return;
  }
  const action = actions.find((a) => a.type === type && a.player === 0);
  if (action) act(action);
}

table.addEventListener('click', (event) => {
  const el = event.target.closest('.card');
  if (!el) {
    if (picked !== null) {
      picked = null;
      render();
    }
    return;
  }
  const face = Number(el.dataset.card);
  if (game.state.hands[0].includes(face)) tapHand(face);
  else tapTable(face);
});

/* ---------- game ---------- */

async function finish() {
  game.finished = true;
  clearTimeout(aiTimer);
  const { state } = game;
  const lost = state.loser === 0;
  const draw = state.loser === -1;
  if (game.counted) {
    if (draw) best.draws += 1;
    else if (lost) best.lost += 1;
    else best.won += 1;
    best.streak = lost ? 0 : best.streak + (draw ? 0 : 1);
    best.bestStreak = Math.max(best.bestStreak, best.streak);
    storageSet(BEST_KEY, best);
  }
  render();
  persist();
  sound(lost ? 'lose' : 'win');
  if (!lost) vibrate([30, 60, 30]);
  const text = draw ? 'A draw: the last cards went out together.' : lost ? 'You are the durak this time.' : 'You are safe — ' + who(state.loser) + ' is the durak.';
  setStatus(text, lost ? 'warning' : 'success');
  await new Promise((resolve) => setTimeout(resolve, 900));
  if (!game.finished || dialogOpen() || game.state !== state) return;
  const again = await openDialog({
    title: draw ? 'A draw' : lost ? 'Durak!' : 'You won',
    text,
    details: [['Won', String(best.won)], ['Durak', String(best.lost)], ['Streak', String(best.streak)]],
    actions: [{ label: 'Close', value: false, kind: 'ghost' }, { label: 'Deal again', value: true, kind: 'primary' }],
    dismissValue: false
  });
  if (again) newDeal();
}

function persist() {
  if (!game.state) return;
  storageSet(SAVE_KEY, { version: 1, active: !game.state.over, level: game.level, counted: game.counted, state: game.state });
}

function newDeal() {
  clearTimeout(aiTimer);
  picked = null;
  game.state = newGame({ players: settings.players, seed: randomSeed(), transfer: settings.transfer });
  game.level = settings.level;
  game.counted = false;
  game.finished = false;
  sound('shuffle');
  render();
  persist();
  const { state } = game;
  const first = state.attacker;
  setStatus('Trump: ' + SUITS[state.trump] + ' ' + SUIT_MARKS[state.trump] + '. ' + (first === 0 ? 'You have the lowest trump — your attack.' : who(first) + ' has the lowest trump and attacks first.'),
    first === 0 ? 'success' : 'info');
  schedule(1100);
}

async function requestNew() {
  if (game.counted && !game.finished) {
    const ok = await openDialog({
      title: 'New game?',
      text: 'This game is not finished: leaving it counts as a loss.',
      actions: [{ label: 'Keep playing', value: false, kind: 'ghost' }, { label: 'New game', value: true, kind: 'primary' }],
      dismissValue: false
    });
    if (!ok) return;
    best.lost += 1;
    best.streak = 0;
    storageSet(BEST_KEY, best);
  }
  newDeal();
}

/* ---------- controls ---------- */

document.addEventListener('keydown', (event) => {
  if (dialogOpen() || event.altKey || event.metaKey || event.ctrlKey) return;
  if (event.target.closest?.('.segmented, input')) return;
  const key = event.key.toLowerCase();
  if (event.key === 'Escape' && picked !== null) {
    picked = null;
    render();
    setStatus('Put back.', 'info');
  } else if (key === 't') humanAction('take');
  else if (key === 'd') humanAction('pass');
  else if (key === 'r') humanAction('transfer');
  else if (key === 'n') requestNew();
  else return;
  event.preventDefault();
});
$('takeBtn').addEventListener('click', () => humanAction('take'));
$('doneBtn').addEventListener('click', () => humanAction('pass'));
$('transferBtn').addEventListener('click', () => humanAction('transfer'));
$('newBtn').addEventListener('click', requestNew);
bindSegmented($('players'), (value) => {
  settings.players = Number(value);
  saveSettings();
  setStatus('Next game: ' + value + ' players. Press New game to start it now.', 'info');
});
bindSegmented($('levels'), (value) => {
  settings.level = value;
  saveSettings();
  if (!game.counted) game.level = value;
  setStatus('Opponents: ' + value + (game.counted ? ', from the next game.' : '.'), 'info');
});
$('optTransfer').checked = settings.transfer;
$('optTransfer').addEventListener('change', (event) => {
  settings.transfer = event.target.checked;
  saveSettings();
  setStatus((settings.transfer ? 'Transfer game' : 'Throw-in game') + ' from the next game. Press New game to start it now.', 'info');
});
for (const [id, key] of [['optAssist', 'assist'], ['optFast', 'fast'], ['optSound', 'sound']]) {
  $(id).checked = settings[key];
  $(id).addEventListener('change', (event) => {
    settings[key] = event.target.checked;
    saveSettings();
    if (game.state) render();
  });
}
new ResizeObserver(() => {
  if (game.state) render();
}).observe(table);
window.addEventListener('pagehide', persist);

/* ---------- start ---------- */

function restore() {
  const saved = storageGet(SAVE_KEY, null);
  if (!saved || saved.version !== 1 || !saved.active || !validState(saved.state) || saved.state.over) return false;
  game.state = saved.state;
  game.level = LEVELS.includes(saved.level) ? saved.level : 'normal';
  // The panel shows the game on the table.
  Object.assign(settings, { players: saved.state.players, transfer: saved.state.transfer, level: game.level });
  $('optTransfer').checked = settings.transfer;
  game.counted = Boolean(saved.counted);
  game.finished = false;
  render();
  const actor = actorOf(game.state);
  setStatus('Welcome back — your game is restored. ' + (actor?.player === 0 ? yourTurnText(actor.role) : ''), 'info');
  schedule(900);
  return true;
}

setSegmented($('players'), String(settings.players));
setSegmented($('levels'), settings.level);
if (!restore()) newDeal();
initPage();
