// Snake: drawing (canvas), timing, input and screens. The rules live in core.js.
import {
  BONUS_TICKS, DIRS, GRID, LEVELS, MODES, SPEEDS, createGame, nextLevel, restoreGame, step, tickMs, turn
} from './core.js';
import { randomSeed } from '../../../shared/kit.js';
import {
  bindSegmented, createNode, dialogOpen, initPage, playTones, setSegmented, setStatus, storageGet, storageSet, vibrate
} from '../../../shared/game.js';

const SAVE_KEY = 'games.snake.save';
const SETTINGS_KEY = 'games.snake.settings';
const BEST_KEY = 'games.snake.best';
const $ = (id) => document.getElementById(id);

const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
const storedSettings = storageGet(SETTINGS_KEY, {});
const settings = {
  mode: 'levels', speed: 'normal', level: 0, pad: coarsePointer, sound: true,
  ...(storedSettings && typeof storedSettings === 'object' ? storedSettings : {})
};
if (!Object.hasOwn(MODES, settings.mode)) settings.mode = 'levels';
if (!Object.hasOwn(SPEEDS, settings.speed)) settings.speed = 'normal';
if (typeof settings.pad !== 'boolean') settings.pad = coarsePointer;
if (typeof settings.sound !== 'boolean') settings.sound = true;

function readBest() {
  const raw = storageGet(BEST_KEY, {});
  const count = (value, max = Infinity) => (Number.isInteger(value) && value >= 0 && value <= max ? value : 0);
  return {
    levels: count(raw?.levels), reached: count(raw?.reached, LEVELS.length - 1), wins: count(raw?.wins),
    endless: LEVELS.map((_, i) => count(raw?.endless?.[i]))
  };
}
const best = readBest();
if (!Number.isInteger(settings.level) || settings.level < 0 || settings.level > best.reached) settings.level = 0;

const canvas = $('field');
const ctx = canvas.getContext('2d');
const ui = { overlay: $('overlay'), modes: $('modes'), speeds: $('speeds'), levels: $('levels'), dpad: $('dpad') };
const state = { game: null, phase: 'ready', overlayAction: null, acc: 0, pulse: 0, flash: 0, bumpAt: -1 }; // phase: ready | run | paused | crashed | levelDone | over | won
let lastTime = 0;

/* ---------- sounds ---------- */

const SOUNDS = {
  eat: [{ frequency: 520, slide: 780, ms: 70, type: 'triangle', gain: 0.05 }],
  turn: [{ frequency: 300, ms: 18, type: 'sine', gain: 0.015 }],
  bonusSpawn: [{ frequency: 988, ms: 60, type: 'sine', gain: 0.04 }, { frequency: 1319, ms: 90, at: 60, type: 'sine', gain: 0.04 }],
  bonus: [{ frequency: 784, ms: 70, type: 'triangle', gain: 0.06 }, { frequency: 1047, ms: 70, at: 65, type: 'triangle', gain: 0.06 }, { frequency: 1568, ms: 140, at: 130, type: 'triangle', gain: 0.06 }],
  bonusGone: [{ frequency: 660, slide: 440, ms: 120, type: 'sine', gain: 0.03 }],
  crash: [{ frequency: 330, slide: 90, ms: 360, type: 'sawtooth', gain: 0.04 }],
  bump: [{ frequency: 180, slide: 120, ms: 120, type: 'square', gain: 0.035 }],
  pause: [{ frequency: 600, slide: 400, ms: 90, type: 'sine', gain: 0.05 }],
  level: [{ frequency: 523, ms: 110 }, { frequency: 659, ms: 110, at: 100 }, { frequency: 784, ms: 110, at: 200 }, { frequency: 1047, ms: 300, at: 300 }],
  won: [{ frequency: 523, ms: 120 }, { frequency: 659, ms: 120, at: 110 }, { frequency: 784, ms: 120, at: 220 }, { frequency: 1047, ms: 160, at: 330 }, { frequency: 1319, ms: 420, at: 480 }],
  over: [{ frequency: 392, ms: 160 }, { frequency: 330, ms: 160, at: 150 }, { frequency: 262, ms: 160, at: 300 }, { frequency: 196, ms: 460, at: 450 }]
};
function sound(name, pitch = 1) {
  if (!settings.sound) return;
  playTones(pitch === 1 ? SOUNDS[name] : SOUNDS[name].map((note) => ({ ...note, frequency: note.frequency * pitch, slide: note.slide && note.slide * pitch })));
}

/* ---------- colours ---------- */

let colors = {};
function readColors() {
  const style = getComputedStyle(canvas);
  const get = (name) => style.getPropertyValue(name).trim();
  colors = {
    bg: get('--field-bg'), line: get('--field-line'), wall: get('--wall'), wallLine: get('--wall-line'), head: get('--snake-head'),
    tail: get('--snake-tail'), eye: get('--eye'), apple: get('--apple'), leaf: get('--leaf'), gold: get('--gold'), wrap: get('--wrap')
  };
}
new MutationObserver(readColors).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

/** Mixes two #rrggbb colours. */
function mix(a, b, t) {
  const parse = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  if (!/^#[0-9a-f]{6}$/i.test(a) || !/^#[0-9a-f]{6}$/i.test(b)) return a;
  const [x, y] = [parse(a), parse(b)];
  return 'rgb(' + x.map((v, i) => Math.round(v + (y[i] - v) * t)).join(' ') + ')';
}

/* ---------- drawing ---------- */

const CELL = 24;
const SIDE = GRID * CELL;

function resize() {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.round(canvas.clientWidth * ratio);
  if (width && canvas.width !== width) {
    canvas.width = width;
    canvas.height = width;
  }
}

const cx = (index) => (index % GRID) * CELL + CELL / 2;
const cy = (index) => Math.floor(index / GRID) * CELL + CELL / 2;

function draw() {
  const { game } = state;
  const scale = canvas.width / SIDE;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.fillStyle = colors.bg;
  ctx.fillRect(0, 0, SIDE, SIDE);
  ctx.strokeStyle = colors.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let k = 1; k < GRID; k += 1) {
    ctx.moveTo(k * CELL, 0);
    ctx.lineTo(k * CELL, SIDE);
    ctx.moveTo(0, k * CELL);
    ctx.lineTo(SIDE, k * CELL);
  }
  ctx.stroke();
  if (!game) return;
  const level = LEVELS[game.level];

  if (level.wrap) {
    ctx.save();
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = colors.wrap;
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, SIDE - 2, SIDE - 2);
    ctx.restore();
  }

  // Walls.
  for (const index of level.walls) {
    const x = (index % GRID) * CELL;
    const y = Math.floor(index / GRID) * CELL;
    ctx.fillStyle = colors.wall;
    ctx.beginPath();
    ctx.roundRect(x + 1, y + 1, CELL - 2, CELL - 2, 4);
    ctx.fill();
    ctx.strokeStyle = colors.wallLine;
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Apple.
  const glow = 0.5 + 0.5 * Math.sin(state.pulse / 220);
  if (game.food >= 0) {
    const x = cx(game.food);
    const y = cy(game.food);
    ctx.fillStyle = colors.apple;
    ctx.shadowColor = colors.apple;
    ctx.shadowBlur = 6 + glow * 6;
    ctx.beginPath();
    ctx.arc(x, y + 1, CELL * 0.36, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = colors.leaf;
    ctx.beginPath();
    ctx.ellipse(x + 3, y - CELL * 0.34, 4, 2, -0.6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Golden apple with a ring that runs down.
  if (game.bonus) {
    const x = cx(game.bonus.cell);
    const y = cy(game.bonus.cell);
    ctx.fillStyle = colors.gold;
    ctx.shadowColor = colors.gold;
    ctx.shadowBlur = 10 + glow * 8;
    ctx.beginPath();
    for (let k = 0; k < 10; k += 1) {
      const r = k % 2 ? CELL * 0.18 : CELL * 0.42;
      const a = -Math.PI / 2 + (k * Math.PI) / 5;
      ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = colors.gold;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, CELL * 0.62, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * game.bonus.ticks) / BONUS_TICKS);
    ctx.stroke();
  }

  // Snake: thick rounded segments from tail to head, the colour running from tail to head.
  const body = game.snake;
  const n = body.length;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let k = n - 1; k > 0; k -= 1) {
    const a = body[k];
    const b = body[k - 1];
    const adjacent = Math.abs(cx(a) - cx(b)) + Math.abs(cy(a) - cy(b)) === CELL;
    ctx.strokeStyle = mix(colors.tail, colors.head, 1 - k / n);
    ctx.lineWidth = CELL * (0.62 + 0.16 * (1 - k / n));
    ctx.beginPath();
    ctx.moveTo(cx(a), cy(a));
    if (adjacent) ctx.lineTo(cx(b), cy(b));
    else ctx.lineTo(cx(a) + 0.01, cy(a)); // across a wrapping edge: no line through the field
    ctx.stroke();
  }
  const head = body[0];
  const [dx, dy] = DIRS[game.dir];
  // A wall hit: the field's edge and the snake's head flash red for a moment.
  if (state.flash > 0) {
    ctx.save();
    ctx.globalAlpha = state.flash / 420;
    ctx.strokeStyle = colors.apple;
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, SIDE - 6, SIDE - 6);
    ctx.fillStyle = colors.apple;
    ctx.beginPath();
    ctx.arc(cx(head), cy(head), CELL * 0.75, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = state.phase === 'over' || state.phase === 'crashed' || state.flash > 0 ? colors.apple : colors.head;
  ctx.beginPath();
  ctx.arc(cx(head), cy(head), CELL * 0.46, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = colors.eye;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(cx(head) + dx * 4 - dy * side * 5, cy(head) + dy * 4 + dx * side * 5, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

/* ---------- HUD and screens ---------- */

let lastHud = '';
function renderHud() {
  const { game } = state;
  const level = LEVELS[game.level];
  const hud = [game.level, game.eaten, game.score, game.lives, game.mode, state.phase].join('|');
  if (hud === lastHud) return;
  lastHud = hud;
  $('hudLevel').textContent = String(game.level + 1);
  $('hudApples').textContent = game.mode === 'levels' ? game.eaten + '/' + level.goal : String(game.eaten);
  $('hudScore').textContent = String(game.score);
  $('hudLives').textContent = String(game.lives);
  $('pauseBtn').textContent = state.phase === 'paused' ? 'Resume' : 'Pause';
  $('pauseBtn').disabled = !['run', 'paused'].includes(state.phase);
  $('record').textContent = 'Best ' + (game.mode === 'levels' ? best.levels : best.endless[game.level]);
}

function renderPanel() {
  setSegmented(ui.modes, settings.mode);
  setSegmented(ui.speeds, settings.speed);
  for (const button of ui.levels.querySelectorAll('button')) button.disabled = Number(button.dataset.value) > best.reached;
  setSegmented(ui.levels, String(settings.level));
  const level = LEVELS[settings.level];
  $('levelHelper').textContent = (settings.level + 1) + '. ' + level.name + (level.wrap ? ' — the edges wrap around' : '') +
    (settings.mode === 'levels' ? '. Start here and play on through the mazes; ' + level.goal + ' apples clear it.' : '. Endless: best ' + best.endless[settings.level] + '.') +
    (best.reached < LEVELS.length - 1 ? ' Clear a maze in Levels to unlock the next.' : '');
  ui.dpad.hidden = !settings.pad;
  document.body.classList.toggle('with-pad', settings.pad);
}

function showOverlay(kicker, title, text, label, action) {
  $('overlayKicker').textContent = kicker;
  $('overlayTitle').textContent = title;
  $('overlayText').textContent = text;
  $('overlayBtn').textContent = label;
  state.overlayAction = action;
  ui.overlay.hidden = false;
}
function hideOverlay() {
  ui.overlay.hidden = true;
  state.overlayAction = null;
}

const levelKicker = (game) => (game.mode === 'levels' ? 'Level ' + (game.level + 1) + ' of ' + LEVELS.length : 'Endless · ' + SPEEDS[game.speed].label);

function persist() {
  if (!state.game) return;
  storageSet(SAVE_KEY, { version: 1, active: !['over', 'won'].includes(state.phase), phase: state.phase, game: state.game });
}

function showReady() {
  const { game } = state;
  const level = LEVELS[game.level];
  state.phase = 'ready';
  showOverlay(levelKicker(game), level.name, game.mode === 'levels'
    ? 'Eat ' + level.goal + ' apples to clear this maze.' + (level.wrap ? ' The edges wrap around.' : '')
    : 'One life. Every apple makes you a little faster.', 'Start', run);
  renderHud();
}

function run() {
  if (!state.game || ['over', 'won'].includes(state.phase)) return;
  hideOverlay();
  state.phase = 'run';
  state.acc = 0;
  renderHud();
  setStatus(state.game.mode === 'levels' ? LEVELS[state.game.level].name + ': ' + (LEVELS[state.game.level].goal - state.game.eaten) + ' apples to go.' : 'Go!', 'info');
}

function pause() {
  if (state.phase !== 'run') return;
  state.phase = 'paused';
  sound('pause');
  showOverlay(levelKicker(state.game), 'Paused', 'Your game is saved.', 'Resume', run);
  renderHud();
  persist();
}

function togglePause() {
  if (state.phase === 'run') pause();
  else if (state.phase === 'paused') run();
}

function newGame() {
  state.game = createGame({ mode: settings.mode, level: settings.level, speed: settings.speed, seed: randomSeed() });
  lastHud = '';
  showReady();
  persist();
  setStatus(MODES[settings.mode].label + ' on ' + LEVELS[settings.level].name + ', ' + SPEEDS[settings.speed].label.toLowerCase() + '. Press Start, an arrow, or swipe.', 'info');
}

function record() {
  const { game } = state;
  let isBest = false;
  if (game.mode === 'levels' && game.score > best.levels) {
    best.levels = game.score;
    isBest = true;
  }
  if (game.mode === 'endless' && game.score > best.endless[game.level]) {
    best.endless[game.level] = game.score;
    isBest = true;
  }
  storageSet(BEST_KEY, best);
  return isBest;
}

function handle(events) {
  const { game } = state;
  for (const event of events) {
    switch (event.type) {
      case 'apple':
        sound('eat', 1 + Math.min(game.eaten, 20) * 0.02);
        vibrate(8);
        if (game.mode === 'levels' && !game.cleared) {
          const left = LEVELS[game.level].goal - game.eaten;
          setStatus(left + (left === 1 ? ' apple' : ' apples') + ' to go.', 'info');
        } else if (game.mode === 'endless') setStatus(game.eaten + (game.eaten === 1 ? ' apple' : ' apples') + ', length ' + game.snake.length + '.', 'info');
        break;
      case 'bonusSpawn':
        sound('bonusSpawn');
        setStatus('A golden apple! Get it before its ring runs out.', 'success');
        break;
      case 'bonus':
        sound('bonus');
        vibrate(20);
        setStatus('Golden apple: +' + 50 * SPEEDS[game.speed].points + '!', 'success');
        break;
      case 'bonusGone':
        sound('bonusGone');
        setStatus('The golden apple is gone.', 'info');
        break;
      case 'bump':
        sound('bump');
        vibrate(60);
        state.flash = 420;
        state.bumpAt = game.snake[0];
        setStatus('Bump! ' + (event.lost ? '−' + event.lost + ' points, ' : '') + event.shrink + ' segments shorter' +
          (event.turned === 'round' ? ' — no room to the sides, so the snake turned round.' : '.') +
          (game.snake.length - 2 < 2 ? ' One more hit costs a life.' : ''), 'warning');
        break;
      case 'crash':
        sound('crash');
        vibrate(120);
        state.phase = 'crashed';
        showOverlay(levelKicker(game), event.what === 'self' ? 'Bitten!' : 'Bump!', game.lives + (game.lives === 1 ? ' life' : ' lives') + ' left. The snake starts again; the apples you ate still count.', 'Go on', run);
        setStatus('Crashed into ' + (event.what === 'self' ? 'yourself' : 'a wall') + '. ' + game.lives + ' left.', 'warning');
        persist();
        break;
      case 'level': {
        sound('level');
        vibrate([20, 40, 20]);
        state.phase = 'levelDone';
        if (game.level + 1 > best.reached) best.reached = game.level + 1;
        record();
        showOverlay(levelKicker(game), 'Maze cleared!', LEVELS[game.level].name + ' done: +' + 100 * SPEEDS[game.speed].points + '. Next: ' + LEVELS[game.level + 1].name + '.', 'Next level', () => {
          nextLevel(state.game);
          settings.level = state.game.level;
          renderPanel();
          showReady();
          persist();
        });
        setStatus('Maze cleared. Score ' + game.score + '.', 'success');
        renderPanel();
        persist();
        break;
      }
      case 'won': {
        sound('won');
        state.phase = 'won';
        best.wins += 1;
        const isBest = record();
        showOverlay(levelKicker(game), 'All mazes cleared!', 'Score ' + game.score + (isBest ? ' — a new best!' : '.'), 'Play again', newGame);
        setStatus('You cleared all ' + LEVELS.length + ' mazes!', 'success');
        renderPanel();
        persist();
        break;
      }
      case 'over': {
        sound('over');
        vibrate(160);
        state.phase = 'over';
        const isBest = record();
        showOverlay(levelKicker(game), 'Game over', 'Score ' + game.score + ', ' + game.total + (game.total === 1 ? ' apple' : ' apples') + (isBest ? ' — a new best!' : '.'), 'Play again', newGame);
        setStatus('Game over. Score ' + game.score + (isBest ? ' — a new best!' : '.'), isBest ? 'success' : 'warning');
        renderPanel();
        persist();
        break;
      }
      default:
    }
  }
}

/* ---------- loop ---------- */

function frame(time) {
  requestAnimationFrame(frame);
  const dt = lastTime ? Math.min(100, time - lastTime) : 0;
  lastTime = time;
  state.pulse += dt;
  state.flash = Math.max(0, state.flash - dt);
  if (state.phase === 'run' && state.game) {
    state.acc += dt;
    let guard = 4;
    while (state.phase === 'run' && state.acc >= tickMs(state.game) && guard > 0) {
      state.acc -= tickMs(state.game);
      guard -= 1;
      handle(step(state.game));
    }
    if (!guard) state.acc = 0;
  }
  resize();
  draw();
  if (state.game) renderHud();
}

/* ---------- input ---------- */

function steer(dir) {
  if (!state.game || dialogOpen()) return;
  if (state.phase === 'ready' || state.phase === 'crashed') run();
  if (state.phase !== 'run') return;
  if (turn(state.game, dir)) sound('turn');
}

const KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right' };
document.addEventListener('keydown', (event) => {
  if (dialogOpen() || event.altKey || event.metaKey || event.ctrlKey || event.target.closest?.('.segmented, input')) return;
  const dir = KEYS[event.key] ?? KEYS[event.key.toLowerCase?.()];
  if (dir) steer(dir);
  else if (event.key === ' ' || event.key === 'p' || event.key === 'P' || event.key === 'Escape') togglePause();
  else if (event.key === 'Enter' && state.overlayAction && !event.target.closest?.('button')) state.overlayAction();
  else return;
  event.preventDefault();
});

// Swipes on the field: each 22 px of travel in one direction is a turn, so a drag can turn twice.
let swipe = null;
canvas.addEventListener('pointerdown', (event) => {
  swipe = { x: event.clientX, y: event.clientY, id: event.pointerId };
  try {
    canvas.setPointerCapture(event.pointerId);
  } catch {
    // Synthetic pointers (tests) cannot be captured.
  }
});
canvas.addEventListener('pointermove', (event) => {
  if (!swipe || event.pointerId !== swipe.id) return;
  const dx = event.clientX - swipe.x;
  const dy = event.clientY - swipe.y;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 22) return;
  steer(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
  swipe.x = event.clientX;
  swipe.y = event.clientY;
});
for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, () => {
  swipe = null;
});

ui.dpad.addEventListener('pointerdown', (event) => {
  const button = event.target.closest('[data-dir]');
  if (!button) return;
  event.preventDefault();
  if (button.dataset.dir === 'pause') togglePause();
  else steer(button.dataset.dir);
});
ui.dpad.addEventListener('click', (event) => {
  // Keyboard activation of the pad (Enter / Space on a focused button); pointer presses are handled above.
  const button = event.target.closest('[data-dir]');
  if (!button || event.detail !== 0) return;
  if (button.dataset.dir === 'pause') togglePause();
  else steer(button.dataset.dir);
});

$('overlayBtn').addEventListener('click', () => state.overlayAction?.());
$('pauseBtn').addEventListener('click', togglePause);
$('newBtn').addEventListener('click', () => {
  saveSettings();
  newGame();
});

LEVELS.forEach((level, index) => {
  const button = createNode('button', '', String(index + 1));
  button.type = 'button';
  button.setAttribute('role', 'radio');
  button.setAttribute('aria-checked', 'false');
  button.setAttribute('aria-label', 'Level ' + (index + 1) + ': ' + level.name);
  button.title = level.name;
  button.dataset.value = String(index);
  ui.levels.append(button);
});

const saveSettings = () => storageSet(SETTINGS_KEY, settings);
// A new choice takes effect with the next game; a game in progress keeps going.
const choose = (key, value) => {
  settings[key] = value;
  saveSettings();
  renderPanel();
  if (!state.game || ['ready', 'over', 'won'].includes(state.phase)) newGame();
  else setStatus('Press New game to play with this choice.', 'info');
};
bindSegmented(ui.modes, (mode) => choose('mode', mode));
bindSegmented(ui.speeds, (speed) => choose('speed', speed));
bindSegmented(ui.levels, (level) => choose('level', Number(level)));
for (const [id, key] of [['optPad', 'pad'], ['optSound', 'sound']]) {
  $(id).checked = settings[key];
  $(id).addEventListener('change', (event) => {
    settings[key] = event.target.checked;
    saveSettings();
    renderPanel();
  });
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    pause();
    persist();
  }
});
window.addEventListener('pagehide', persist);
window.addEventListener('blur', pause);

/* ---------- start ---------- */

function restore() {
  const saved = storageGet(SAVE_KEY, null);
  if (!saved || saved.version !== 1 || !saved.active) return false;
  const game = restoreGame(saved.game);
  if (!game) return false;
  state.game = game;
  lastHud = '';
  if (saved.phase === 'levelDone' && game.level < LEVELS.length - 1 && game.eaten >= LEVELS[game.level].goal) {
    nextLevel(game);
    showReady();
  } else if (saved.phase === 'ready') showReady();
  else {
    state.phase = 'paused';
    showOverlay(levelKicker(game), 'Welcome back', 'Your game is where you left it.', 'Resume', run);
  }
  // A saved game on a maze means that maze was reached.
  if (game.mode === 'levels' && game.level > best.reached) best.reached = game.level;
  Object.assign(settings, { mode: game.mode, speed: game.speed, level: game.level });
  setStatus('Welcome back — your game is restored.', 'info');
  return true;
}

readColors();
renderPanel();
if (!restore()) newGame();
renderPanel();
requestAnimationFrame(frame);
initPage();
