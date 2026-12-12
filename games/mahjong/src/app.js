// Mahjong: the board of tiles, the holding tray, picking pairs, combo, hints, shuffle, pause, campaign and daily
// challenge, records. The rules live in core.js.
import {
  DIFFICULTIES, FACES, LAYOUTS, TRAY_SIZE, canPair, dayKey, dayLayout, daySeed, deal, dealRandom, faceAt, faceLabel, faceName, findHint, geometry, isCleared, isFree,
  isStuck, layoutById, pairsNow, shuffleTiles, takePair, tilesLeft, toTray, validState
} from './core.js';
import { formatClock, randomSeed } from '../../../shared/kit.js';
import {
  bindSegmented, createNode, createStopwatch, dialogOpen, initPage, openDialog, pauseWhenHidden, playTones, setSegmented, setStatus,
  storageGet, storageSet, vibrate
} from '../../../shared/game.js';

const SAVE_KEY = 'games.mahjong.save';
const SETTINGS_KEY = 'games.mahjong.settings';
const BEST_KEY = 'games.mahjong.best';
const $ = (id) => document.getElementById(id);

const storedSettings = storageGet(SETTINGS_KEY, {});
const settings = { mode: 'campaign', level: 0, difficulty: 'medium', dim: true, marks: true, sound: true, ...(storedSettings && typeof storedSettings === 'object' ? storedSettings : {}) };
if (!['campaign', 'daily', 'random'].includes(settings.mode)) settings.mode = 'campaign';
if (!Object.hasOwn(DIFFICULTIES, settings.difficulty)) settings.difficulty = 'medium';
if (!Number.isInteger(settings.level) || settings.level < 0 || settings.level >= LAYOUTS.length) settings.level = 0;
for (const key of ['dim', 'marks', 'sound']) if (typeof settings[key] !== 'boolean') settings[key] = true;
const saveSettings = () => storageSet(SETTINGS_KEY, settings);

function readBest() {
  const raw = storageGet(BEST_KEY, {});
  const count = (value, max = Infinity) => (Number.isInteger(value) && value >= 0 ? Math.min(value, max) : 0);
  const result = (r) => (r && count(r.time) > 0 ? { time: count(r.time), score: count(r.score) } : null);
  const daily = {};
  for (const [day, r] of Object.entries(raw?.daily && typeof raw.daily === 'object' ? raw.daily : {})) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(day) && result(r)) daily[day] = result(r);
  }
  const random = {};
  for (const key of Object.keys(DIFFICULTIES)) {
    const r = raw?.random?.[key];
    random[key] = { won: count(r?.won), ...(result(r) ?? { time: 0, score: 0 }) };
  }
  return {
    random,
    reached: count(raw?.reached, LAYOUTS.length - 1),
    levels: LAYOUTS.map((_, i) => result(Array.isArray(raw?.levels) ? raw.levels[i] : null)),
    daily
  };
}
const best = readBest();

const board = $('board');
const trayEl = $('tray');
const game = { mode: 'campaign', level: 0, difficulty: 'medium', day: '', seed: 0, state: null, history: [], hints: 0, won: false, paused: false, sel: null };
const watch = createStopwatch((ms) => {
  $('hudTime').textContent = formatClock(ms);
});
pauseWhenHidden(watch, () => Boolean(game.state) && game.state.moves > 0 && !game.won && !game.paused);

/* ---------- sounds ---------- */

const SOUNDS = {
  pick: [{ frequency: 880, ms: 35, type: 'triangle', gain: 0.035 }],
  pair: [{ frequency: 660, ms: 60, type: 'triangle', gain: 0.05 }, { frequency: 990, ms: 90, at: 50, type: 'triangle', gain: 0.045 }],
  combo: [{ frequency: 784, ms: 60, type: 'triangle', gain: 0.05 }, { frequency: 1047, ms: 70, at: 50, type: 'triangle', gain: 0.05 }, { frequency: 1319, ms: 110, at: 105, type: 'triangle', gain: 0.045 }],
  tray: [{ frequency: 520, slide: 700, ms: 70, type: 'sine', gain: 0.04 }],
  nope: [{ frequency: 180, ms: 90, type: 'square', gain: 0.025 }],
  shuffle: [{ frequency: 300, slide: 600, ms: 120, type: 'triangle', gain: 0.035 }, { frequency: 450, slide: 900, ms: 120, at: 100, type: 'triangle', gain: 0.03 }],
  hint: [{ frequency: 880, slide: 1320, ms: 150, type: 'sine', gain: 0.05 }],
  win: [{ frequency: 523, ms: 120 }, { frequency: 659, ms: 120, at: 110 }, { frequency: 784, ms: 120, at: 220 }, { frequency: 1047, ms: 160, at: 330 }, { frequency: 1319, ms: 420, at: 480 }]
};
function sound(name) {
  if (settings.sound) playTones(SOUNDS[name]);
}

/* ---------- tile faces ---------- */

// Pictures from assets/ (embedded by the build); without one a tile shows its mark in large type.
const ART = typeof GAME_ASSETS === 'object' ? GAME_ASSETS : {};
const GLYPHS = { wind: ['東', '南', '西', '北'], dragon: ['中', '發', '□'] };

/** Fills `el` with the face: the picture (or a large mark) and the small corner mark. */
function paintFace(el, face) {
  if (Number(el.dataset.face) === face) return;
  el.dataset.face = String(face);
  el.replaceChildren();
  if (face < 0) return;
  const name = FACES[face];
  const group = name.split('-')[0];
  el.dataset.group = group;
  if (ART[name]) {
    const img = createNode('img', 'art');
    img.src = ART[name];
    img.alt = '';
    img.draggable = false;
    el.append(img);
  } else {
    const glyph = group === 'wind' ? GLYPHS.wind[face - 27] : group === 'dragon' ? GLYPHS.dragon[face - 31]
      : group === 'flower' ? '✿' : group === 'season' ? '❄' : faceLabel(face) + (group === 'dots' ? '●' : group === 'bamboo' ? '‖' : '萬');
    el.append(createNode('span', 'glyph', glyph));
  }
  el.append(createNode('span', 'mark', faceLabel(face)));
}

/* ---------- board ---------- */

let tileEls = [];
const slotEls = Array.from({ length: TRAY_SIZE }, (_, slot) => {
  const el = createNode('button', 'tray-slot');
  el.type = 'button';
  el.dataset.slot = String(slot);
  const face = createNode('span', 'face');
  face.dataset.face = '-1';
  el.append(face);
  trayEl.append(el);
  return el;
});

function buildTiles(layoutId) {
  if (board.dataset.layout === layoutId) return;
  board.dataset.layout = layoutId;
  for (const el of tileEls) el.remove();
  const geo = geometry(layoutId);
  tileEls = geo.pos.map(([x, y, z], pos) => {
    const el = createNode('button', 'tile');
    el.type = 'button';
    el.dataset.pos = String(pos);
    el.style.zIndex = String(z * 1000 + y * 32 + x + 1);
    const face = createNode('span', 'face');
    face.dataset.face = '-1';
    el.append(face);
    return el;
  });
  board.prepend(...tileEls);
}

const geoPx = { tw: 48, th: 62, d: 4, pad: 8 };
function measure(geo) {
  const frame = board.parentElement;
  const width = Math.max(240, frame.clientWidth - 12);
  const height = Math.max(300, Math.min(window.innerHeight * 0.66, 760));
  const cols = geo.width / 2;
  const rows = geo.height / 2;
  const layers = geo.depth - 1;
  const pad = Math.max(6, Math.min(14, width * 0.02));
  const tw = Math.min(88, (width - pad * 2) / (cols + layers * 0.12 + 0.08), (height - pad * 2) / (rows * 1.3 + layers * 0.12 + 0.08));
  Object.assign(geoPx, { tw, th: tw * 1.3, d: tw * 0.12, pad });
  const usedW = cols * tw + (layers + 1) * geoPx.d;
  geoPx.ox = Math.max(pad, (width - usedW) / 2);
  geoPx.oy = pad;
  board.style.setProperty('--tw', tw.toFixed(2) + 'px');
  board.style.setProperty('--th', geoPx.th.toFixed(2) + 'px');
  board.style.setProperty('--edge', Math.max(2, tw * 0.08).toFixed(2) + 'px');
  board.style.setProperty('--h', Math.ceil(rows * geoPx.th + (layers + 1) * geoPx.d + pad * 2) + 'px');
  trayEl.style.setProperty('--tw', Math.min(64, Math.max(40, tw)).toFixed(2) + 'px');
}

const refEl = (ref) => (ref.slot !== undefined ? slotEls[ref.slot] : tileEls[ref.pos]);
const isSameRef = (a, b) => Boolean(a && b) && (a.slot !== undefined ? a.slot === b.slot : b.slot === undefined && a.pos === b.pos);

function render() {
  const { state } = game;
  if (!state) return;
  const geo = geometry(state.layout);
  buildTiles(state.layout);
  measure(geo);
  const lift = geo.depth - 1;
  board.classList.toggle('dim', settings.dim);
  board.classList.toggle('marks', settings.marks);
  board.classList.toggle('paused', game.paused);
  trayEl.classList.toggle('marks', settings.marks);
  geo.pos.forEach(([x, y, z], pos) => {
    const el = tileEls[pos];
    const face = state.faces[pos];
    const gone = face < 0;
    const free = !gone && isFree(state, pos);
    el.style.setProperty('--x', (geoPx.ox + (x / 2) * geoPx.tw + (lift - z) * geoPx.d).toFixed(2) + 'px');
    el.style.setProperty('--y', (geoPx.oy + (y / 2) * geoPx.th + (lift - z) * geoPx.d).toFixed(2) + 'px');
    if (!gone) paintFace(el.firstChild, face);
    el.classList.toggle('gone', gone);
    el.classList.toggle('free', free);
    el.classList.toggle('blocked', !gone && !free);
    el.classList.toggle('selected', isSameRef(game.sel, { pos }));
    el.tabIndex = free && !game.paused ? 0 : -1;
    el.disabled = gone;
    if (!gone) el.setAttribute('aria-label', faceName(face) + (free ? '' : ', blocked'));
  });
  state.tray.forEach((t, slot) => {
    const el = slotEls[slot];
    paintFace(el.firstChild, t ? t.face : -1);
    el.classList.toggle('filled', Boolean(t));
    el.classList.toggle('selected', isSameRef(game.sel, { slot }));
    el.setAttribute('aria-label', 'Tray slot ' + (slot + 1) + ': ' + (t ? faceName(t.face) : 'empty'));
  });
  $('cover').hidden = !game.paused;
  const left = tilesLeft(state);
  $('hudTiles').textContent = String(left);
  $('hudScore').textContent = String(state.score);
  $('hudLevel').textContent = game.mode === 'daily' ? game.day.slice(5) : game.mode === 'random' ? DIFFICULTIES[game.difficulty].label : (game.level + 1) + '/' + LAYOUTS.length;
  $('hudLevelLabel').textContent = game.mode === 'daily' ? 'Daily' : game.mode === 'random' ? 'Random' : 'Level';
  const busy = game.won || game.paused;
  $('undoBtn').disabled = !game.history.length || busy;
  $('hintBtn').disabled = busy || isCleared(state);
  $('shuffleBtn').disabled = busy || left < 4;
  $('pauseBtn').disabled = game.won;
  $('pauseBtn').textContent = game.paused ? 'Resume' : 'Pause';
  renderSide();
}

function renderSide() {
  const cleared = best.levels.filter(Boolean).length;
  $('record').textContent = cleared + '/' + LAYOUTS.length + ' cleared';
  setSegmented($('modes'), settings.mode);
  $('levels').hidden = settings.mode !== 'campaign';
  $('difficulty').hidden = settings.mode !== 'random';
  setSegmented($('difficulty'), settings.difficulty);
  for (const button of $('levels').querySelectorAll('button')) button.disabled = Number(button.dataset.value) > best.reached;
  setSegmented($('levels'), String(settings.level));
  if (settings.mode === 'random') {
    const d = DIFFICULTIES[settings.difficulty];
    const mine = best.random[settings.difficulty];
    const now = game.mode === 'random' && game.difficulty === settings.difficulty ? layoutById(game.state.layout) : null;
    $('playHelper').textContent = d.label + ': a made-up board of ' + d.tiles[0] + '–' + d.tiles[1] + ' tiles in ' + d.depth[0] + '–' + d.depth[1] +
      ' layers, new every game' + (now ? ' — now ' + now.name + ', ' + now.tiles.length + ' tiles' : '') + '. ' +
      (mine.won ? 'Cleared ' + mine.won + '; best ' + formatClock(mine.time) + ', ' + mine.score + ' points.' : 'None cleared yet.');
  } else if (settings.mode === 'daily') {
    const today = dayKey();
    const layout = layoutById(dayLayout(today));
    const mine = best.daily[today];
    $('playHelper').textContent = 'Today (' + today + '): ' + layout.name + ', ' + layout.tiles.length + ' tiles — the same deal for everyone. ' +
      (mine ? 'Cleared in ' + formatClock(mine.time) + ' with ' + mine.score + ' points.' : 'Not cleared yet.');
  } else {
    const layout = LAYOUTS[settings.level];
    const mine = best.levels[settings.level];
    $('playHelper').textContent = 'Level ' + (settings.level + 1) + ': ' + layout.name + ', ' + layout.tiles.length + ' tiles in ' +
      geometry(layout.id).depth + (geometry(layout.id).depth > 1 ? ' layers' : ' layer') + '. ' +
      (mine ? 'Best: ' + formatClock(mine.time) + ', ' + mine.score + ' points.' : 'Clear it to open the next level.');
  }
}

/* ---------- moves ---------- */

let comboTimer = 0;
function showCombo(n) {
  const el = $('combo');
  clearTimeout(comboTimer);
  el.textContent = 'Combo ×' + n;
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
  comboTimer = setTimeout(() => el.classList.remove('show'), 1100);
}

function clearHint() {
  for (const el of [...tileEls, ...slotEls]) el.classList.remove('hint');
}

function apply(next) {
  if (!next) return false;
  clearHint();
  game.history.push(game.state);
  if (game.history.length > 300) game.history.shift();
  game.state = next;
  game.sel = null;
  if (!watch.running && !game.paused) watch.start();
  render();
  persist();
  if (isCleared(next)) won();
  else if (isStuck(next)) setStatus('No pairs, and the tray cannot help. Shuffle, or undo a few moves.', 'warning');
  else if (!pairsNow(next).length) setStatus('No pairs right now. Put a tile in the tray, or shuffle.', 'info');
  return true;
}

function shake(el) {
  el.classList.remove('shake');
  void el.offsetWidth;
  el.classList.add('shake');
}

/** A tap on a tile (board or tray): pick it, let it go, pair it, or pick another. */
function choose(ref) {
  if (!game.state || game.won || game.paused || dialogOpen()) return;
  const { state } = game;
  const face = faceAt(state, ref);
  if (face < 0) return;
  if (ref.pos !== undefined && !isFree(state, ref.pos)) {
    sound('nope');
    shake(refEl(ref));
    setStatus('That ' + faceName(face) + ' is blocked: a tile lies on it, or both its sides are shut.', 'warning');
    return;
  }
  if (isSameRef(game.sel, ref)) {
    game.sel = null;
    render();
    return;
  }
  if (game.sel && canPair(faceAt(state, game.sel), face)) {
    const next = takePair(state, game.sel, ref, Math.round(watch.elapsed()));
    if (apply(next)) {
      vibrate(14);
      if (next.combo > 1) {
        sound('combo');
        showCombo(next.combo);
      } else sound('pair');
      if (!isCleared(next) && !isStuck(next) && pairsNow(next).length) {
        setStatus('Pair! ' + tilesLeft(next) + ' tiles left' + (next.combo > 1 ? ' — combo ×' + next.combo + '.' : '.'), 'success');
      }
    }
    return;
  }
  game.sel = ref;
  sound('pick');
  clearHint();
  setStatus(faceName(face) + ' picked. Tap its twin' + (ref.pos !== undefined && state.tray.includes(null) ? ', or an empty tray slot.' : '.'), 'info');
  render();
}

/** Send a board tile to the tray: the picked one, to `slot` or the first empty slot. */
function sendToTray(slot) {
  if (!game.state || game.won || game.paused) return;
  if (!game.sel || game.sel.pos === undefined) {
    setStatus('Pick a free tile on the board first, then an empty tray slot.', 'info');
    return;
  }
  const at = slot ?? game.state.tray.indexOf(null);
  if (at < 0) {
    sound('nope');
    setStatus('The tray is full. Pair a tile from it first.', 'warning');
    return;
  }
  const name = faceName(faceAt(game.state, game.sel));
  if (apply(toTray(game.state, game.sel.pos, at))) {
    sound('tray');
    if (!isStuck(game.state) && pairsNow(game.state).length) setStatus(name + ' is in the tray; it stays free until you pair it.', 'info');
  }
}

board.addEventListener('click', (event) => {
  const el = event.target.closest('.tile');
  if (el) choose({ pos: Number(el.dataset.pos) });
  else if (!event.target.closest('.mj-cover') && game.sel) {
    game.sel = null;
    render();
  }
});
trayEl.addEventListener('click', (event) => {
  const el = event.target.closest('.tray-slot');
  if (!el) return;
  const slot = Number(el.dataset.slot);
  if (game.state?.tray[slot]) choose({ slot });
  else sendToTray(slot);
});

/* ---------- undo, hint, shuffle, pause ---------- */

function undo() {
  if (!game.history.length || game.won || game.paused) return;
  clearHint();
  game.state = game.history.pop();
  game.sel = null;
  sound('pick');
  render();
  persist();
  setStatus('Undone.', 'info');
}

function hint() {
  if (!game.state || game.won || game.paused || isCleared(game.state)) return;
  clearHint();
  game.sel = null;
  const found = findHint(game.state);
  game.hints += 1;
  sound('hint');
  render();
  if (found.pair) {
    for (const ref of found.pair) refEl(ref).classList.add('hint');
    const [a, b] = found.pair.map((ref) => faceName(faceAt(game.state, ref)));
    setStatus('Hint: ' + (a === b ? 'the two ' + a + ' tiles' : 'the ' + a + ' and the ' + b) + ' make a pair' + (found.pair.some((r) => r.slot !== undefined) ? ' (one is in the tray).' : '.'), 'info');
  } else if (found.tray !== undefined) {
    tileEls[found.tray].classList.add('hint');
    slotEls[game.state.tray.indexOf(null)].classList.add('hint');
    setStatus('Hint: no pairs now — put the ' + faceName(game.state.faces[found.tray]) + ' in the tray to open the board.', 'info');
  } else setStatus('Hint: no pairs and the tray is full — shuffle, or undo.', 'warning');
  persist();
}

function shuffleBoard() {
  if (!game.state || game.won || game.paused || tilesLeft(game.state) < 4) return;
  if (apply(shuffleTiles(game.state, randomSeed()))) {
    sound('shuffle');
    if (!isStuck(game.state)) setStatus('Shuffled (−30 points). The tray tiles went back on the board.', 'info');
  }
}

function setPaused(on) {
  if (!game.state || game.won || game.paused === on) return;
  game.paused = on;
  game.sel = null;
  clearHint();
  if (on) watch.stop();
  else if (game.state.moves > 0) watch.start();
  render();
  setStatus(on ? 'Paused. The clock is stopped.' : 'Back to the game.', 'info');
  if (!on) $('pauseBtn').focus();
}

/* ---------- games ---------- */

async function won() {
  game.won = true;
  watch.stop();
  const time = Math.max(1000, Math.round(watch.elapsed()));
  const { state } = game;
  const result = { time, score: state.score };
  let isBest = false;
  let nextLevel = -1;
  if (game.mode === 'random') {
    const mine = best.random[game.difficulty];
    isBest = mine.won > 0 && time < mine.time;
    if (!mine.won || isBest) Object.assign(mine, result);
    mine.score = Math.max(mine.score, result.score);
    mine.won += 1;
  } else if (game.mode === 'daily') {
    const old = best.daily[game.day];
    isBest = !old || time < old.time;
    if (isBest) best.daily[game.day] = result;
    const days = Object.keys(best.daily).sort();
    for (const day of days.slice(0, Math.max(0, days.length - 60))) delete best.daily[day];
  } else {
    const old = best.levels[game.level];
    isBest = Boolean(old) && time < old.time;
    if (!old || isBest) best.levels[game.level] = result;
    if (game.level + 1 < LAYOUTS.length) {
      nextLevel = game.level + 1;
      best.reached = Math.max(best.reached, nextLevel);
    }
  }
  storageSet(BEST_KEY, best);
  persist();
  render();
  sound('win');
  vibrate([20, 40, 20]);
  const layoutName = layoutById(state.layout)?.name ?? '';
  const title = game.mode === 'random' ? layoutName + ' cleared' : game.mode === 'daily' ? 'Daily challenge cleared' : nextLevel < 0 ? 'The turtle is cleared — campaign complete!' : 'Level ' + (game.level + 1) + ' cleared';
  setStatus(title + ' in ' + formatClock(time) + '.', 'success');
  const go = await openDialog({
    title: isBest ? title + ' — new best' : title,
    text: game.mode === 'random' ? DIFFICULTIES[game.difficulty].label + ' board — ' + best.random[game.difficulty].won + ' cleared at this difficulty.' : game.mode === 'daily' ? 'Come back tomorrow for a new board.' : nextLevel < 0 ? 'Every layout is open: play any of them again.' : 'Level ' + (nextLevel + 1) + ', ' + LAYOUTS[nextLevel].name + ', is open.',
    details: [['Time', formatClock(time)], ['Score', String(state.score)], ['Shuffles', String(state.shuffles)], ['Hints', String(game.hints)]],
    actions: [{ label: 'Close', value: false, kind: 'ghost' }, ...(nextLevel >= 0 ? [{ label: 'Next level', value: true, kind: 'primary' }] : []),
      ...(game.mode === 'random' ? [{ label: 'Another board', value: true, kind: 'primary' }] : [])],
    dismissValue: false
  });
  if (go && game.mode === 'random') newGame();
  else if (go && nextLevel >= 0) {
    settings.level = nextLevel;
    saveSettings();
    newGame();
  }
}

function persist() {
  if (!game.state) return;
  storageSet(SAVE_KEY, {
    version: 1, active: !game.won && game.state.moves > 0, mode: game.mode, level: game.level, difficulty: game.difficulty, day: game.day, seed: game.seed,
    state: game.state, hints: game.hints, elapsed: Math.round(watch.elapsed()), won: game.won
  });
}

function newGame() {
  clearHint();
  const daily = settings.mode === 'daily';
  const random = settings.mode === 'random';
  const day = dayKey();
  const level = Math.min(settings.level, best.reached);
  const seed = daily ? daySeed(day) : randomSeed();
  const state = random ? dealRandom(settings.difficulty, seed) : deal(daily ? dayLayout(day) : LAYOUTS[level].id, seed);
  const layout = state.layout;
  Object.assign(game, {
    mode: settings.mode, level, difficulty: settings.difficulty, day: daily ? day : '', seed, state, history: [], hints: 0, won: false, paused: false, sel: null
  });
  watch.reset(0);
  sound('shuffle');
  render();
  persist();
  const info = layoutById(layout);
  const head = daily ? 'Daily challenge ' + day + ': ' : random ? DIFFICULTIES[settings.difficulty].label + ' random board: ' : 'Level ' + (level + 1) + ': ';
  setStatus(head + info.name + ', ' + info.tiles.length + ' tiles in ' + geometry(layout).depth + (geometry(layout).depth > 1 ? ' layers' : ' layer') + '. Tap two free tiles that match.', 'info');
}

async function requestNew() {
  if (game.state && game.state.moves > 0 && !game.won) {
    const ok = await openDialog({
      title: 'Start a new game?',
      text: 'The board you are playing is lost.',
      actions: [{ label: 'Keep playing', value: false, kind: 'ghost' }, { label: 'New game', value: true, kind: 'primary' }],
      dismissValue: false
    });
    if (!ok) {
      settings.mode = game.mode;
      if (game.mode === 'campaign') settings.level = game.level;
      if (game.mode === 'random') settings.difficulty = game.difficulty;
      renderSide();
      return;
    }
  }
  newGame();
}

/* ---------- controls ---------- */

for (const [i, layout] of LAYOUTS.entries()) {
  const button = createNode('button', '', String(i + 1));
  button.type = 'button';
  button.setAttribute('role', 'radio');
  button.setAttribute('aria-checked', 'false');
  button.setAttribute('aria-label', 'Level ' + (i + 1) + ': ' + layout.name);
  button.title = layout.name;
  button.dataset.value = String(i);
  $('levels').append(button);
}
bindSegmented($('modes'), (value) => {
  settings.mode = value;
  saveSettings();
  requestNew();
});
bindSegmented($('difficulty'), (value) => {
  settings.difficulty = value;
  saveSettings();
  requestNew();
});
bindSegmented($('levels'), (value) => {
  settings.level = Number(value);
  saveSettings();
  requestNew();
});
$('newBtn').addEventListener('click', requestNew);
$('undoBtn').addEventListener('click', undo);
$('hintBtn').addEventListener('click', hint);
$('shuffleBtn').addEventListener('click', shuffleBoard);
$('pauseBtn').addEventListener('click', () => setPaused(!game.paused));
$('resumeBtn').addEventListener('click', () => setPaused(false));
for (const [id, key] of [['optDim', 'dim'], ['optMarks', 'marks'], ['optSound', 'sound']]) {
  $(id).checked = settings[key];
  $(id).addEventListener('change', (event) => {
    settings[key] = event.target.checked;
    saveSettings();
    render();
  });
}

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
  const key = event.key.toLowerCase();
  if (key === 'escape' && game.sel) {
    game.sel = null;
    render();
  } else if (key === 't') sendToTray();
  else if (key === 'h') hint();
  else if (key === 's') shuffleBoard();
  else if (key === 'p') setPaused(!game.paused);
  else if (key === 'n') requestNew();
  else return;
  event.preventDefault();
});

new ResizeObserver(() => render()).observe(board.parentElement);
window.addEventListener('pagehide', persist);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) persist();
});

/* ---------- start ---------- */

function restore() {
  const saved = storageGet(SAVE_KEY, null);
  if (!saved || saved.version !== 1 || !saved.active || !validState(saved.state) || isCleared(saved.state)) return false;
  const mode = ['daily', 'random'].includes(saved.mode) ? saved.mode : 'campaign';
  const level = Number.isInteger(saved.level) && saved.level >= 0 && saved.level < LAYOUTS.length ? saved.level : 0;
  if (mode === 'campaign' && LAYOUTS[level].id !== saved.state.layout) return false;
  const randomDifficulty = layoutById(saved.state.layout)?.difficulty;
  if ((mode === 'random') !== Boolean(randomDifficulty)) return false;
  Object.assign(game, {
    mode, level, difficulty: randomDifficulty ?? settings.difficulty, day: mode === 'daily' && typeof saved.day === 'string' ? saved.day : '', seed: Number.isInteger(saved.seed) ? saved.seed >>> 0 : 0,
    state: saved.state, history: [], hints: Number.isInteger(saved.hints) && saved.hints >= 0 ? saved.hints : 0, won: false, paused: false, sel: null
  });
  settings.mode = mode;
  if (mode === 'campaign') {
    settings.level = level;
    best.reached = Math.max(best.reached, level);
  }
  if (randomDifficulty) settings.difficulty = randomDifficulty;
  watch.reset(Math.max(0, Number(saved.elapsed) || 0));
  watch.start();
  render();
  setStatus('Welcome back — your board is restored.', 'info');
  return true;
}

if (!restore()) newGame();
initPage();
