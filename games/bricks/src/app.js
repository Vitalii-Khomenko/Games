// Bricks: drawing (canvas), timing, input and screens. The rules and physics live in core.js.
import {
  BALL_R, BRICK_H, FIELD_H, FIELD_W, LEVELS, LEVEL_BONUS, MODES, PADDLE_H, PADDLE_Y, POWERS, SETS, STEEL, brickRect, bricksLeft, createWorld,
  deserialize, launch, levelCount, levelName, levelPlan, movePaddle, nextLevel, paddleWidth, serialize, step
} from './core.js';
import { randomSeed } from '../../../shared/kit.js';
import {
  bindSegmented, dialogOpen, initPage, openDialog, playTones, setSegmented, setStatus, storageGet, storageSet, vibrate
} from '../../../shared/game.js';

const SAVE_KEY = 'games.bricks.save';
const SETTINGS_KEY = 'games.bricks.settings';
const BEST_KEY = 'games.bricks.best';
const SAVE_VERSION = 1;
const KEY_SPEED = 0.62; // paddle speed with the keyboard, units per ms
const $ = (id) => document.getElementById(id);

const storedSettings = storageGet(SETTINGS_KEY, {});
// The touch strip under the field is on by default where the main pointer is a finger.
const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
const settings = {
  mode: 'normal', set: 'classic', level: 0, powerups: true, sound: true, trail: true, sparks: true, pad: coarsePointer,
  ...(storedSettings && typeof storedSettings === 'object' ? storedSettings : {})
};
if (!Object.hasOwn(MODES, settings.mode)) settings.mode = 'normal';
if (!Object.hasOwn(SETS, settings.set)) settings.set = 'classic';
if (typeof settings.pad !== 'boolean') settings.pad = coarsePointer;

function readBest() {
  const raw = storageGet(BEST_KEY, {});
  const count = (value, max = Infinity) => (Number.isInteger(value) && value >= 0 && value <= max ? value : 0);
  return {
    score: count(raw?.score), reached: count(raw?.reached, LEVELS.length - 1), wins: count(raw?.wins),
    // The random set keeps its own record: best score and the most random levels cleared in one game.
    random: { score: count(raw?.random?.score), level: count(raw?.random?.level) }
  };
}
let best = readBest();
if (!Number.isInteger(settings.level) || settings.level < 0 || settings.level > best.reached) settings.level = 0;

const canvas = $('field');
const ctx = canvas.getContext('2d');
const ui = { overlay: $('overlay'), modes: $('modes'), sets: $('sets'), levels: $('levels'), pad: $('pad'), grip: $('padGrip') };
const state = {
  world: null,
  phase: 'ready', // ready | run | paused | levelDone | over | won
  overlayAction: null,
  keys: { left: false, right: false },
  sparks: [],
  trails: new Map(),
  lastHud: '',
  lastGrip: ''
};
let lastTime = 0;

/* ---------- sounds (synthesized, see playTones) ---------- */

const SOUNDS = {
  wall: [{ frequency: 300, ms: 30, type: 'square', gain: 0.02 }],
  paddle: [{ frequency: 420, slide: 520, ms: 55, type: 'triangle', gain: 0.06 }],
  brick: [{ frequency: 640, ms: 45, type: 'square', gain: 0.03 }],
  steel: [{ frequency: 1250, ms: 60, type: 'triangle', gain: 0.04 }, { frequency: 1870, ms: 80, at: 10, type: 'sine', gain: 0.02 }],
  launch: [{ frequency: 523, slide: 784, ms: 110, type: 'triangle', gain: 0.05 }],
  power: [{ frequency: 660, ms: 70, type: 'triangle', gain: 0.06 }, { frequency: 880, ms: 70, at: 65, type: 'triangle', gain: 0.06 }, { frequency: 1320, ms: 120, at: 130, type: 'triangle', gain: 0.06 }],
  lost: [{ frequency: 440, slide: 110, ms: 420, type: 'sawtooth', gain: 0.035 }],
  pause: [{ frequency: 600, slide: 400, ms: 90, type: 'sine', gain: 0.05 }],
  level: [{ frequency: 523, ms: 110 }, { frequency: 659, ms: 110, at: 100 }, { frequency: 784, ms: 110, at: 200 }, { frequency: 1047, ms: 300, at: 300 }],
  win: [{ frequency: 523, ms: 120 }, { frequency: 659, ms: 120, at: 110 }, { frequency: 784, ms: 120, at: 220 }, { frequency: 1047, ms: 160, at: 330 }, { frequency: 1319, ms: 420, at: 480 }],
  over: [{ frequency: 392, ms: 160 }, { frequency: 330, ms: 160, at: 150 }, { frequency: 262, ms: 160, at: 300 }, { frequency: 196, ms: 460, at: 450 }]
};

function sound(name, pitch = 1) {
  if (!settings.sound) return;
  playTones(pitch === 1 ? SOUNDS[name] : SOUNDS[name].map((note) => ({ ...note, frequency: note.frequency * pitch, slide: note.slide && note.slide * pitch })));
}

/* ---------- colours (from CSS, so both themes work) ---------- */

let colors = {};
function readColors() {
  const style = getComputedStyle(canvas);
  const get = (name) => style.getPropertyValue(name).trim();
  colors = {
    bg: get('--field-bg'), line: get('--field-line'), steel: get('--steel'), steelLine: get('--steel-line'), paddle: get('--accent'),
    ball: get('--ball'), text: get('--muted'),
    rows: ['--row0', '--row1', '--row2', '--row3', '--row4', '--row5'].map(get),
    powers: { wide: get('--p-wide'), multi: get('--p-multi'), slow: get('--p-slow'), life: get('--p-life') }
  };
}
new MutationObserver(readColors).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

/* ---------- drawing ---------- */

function resize() {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.round(canvas.clientWidth * ratio);
  if (width && canvas.width !== width) {
    canvas.width = width;
    canvas.height = Math.round((width * FIELD_H) / FIELD_W);
  }
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function draw() {
  const { world } = state;
  const scale = canvas.width / FIELD_W;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.fillStyle = colors.bg;
  ctx.fillRect(0, 0, FIELD_W, FIELD_H);
  ctx.strokeStyle = colors.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 40; x < FIELD_W; x += 40) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, FIELD_H);
  }
  for (let y = 40; y < FIELD_H; y += 40) {
    ctx.moveTo(0, y);
    ctx.lineTo(FIELD_W, y);
  }
  ctx.stroke();

  // Bricks.
  world.bricks.forEach((hp, index) => {
    if (!hp) return;
    const r = brickRect(index);
    if (hp === STEEL) {
      roundRect(r.x, r.y, r.w, r.h, 3);
      ctx.fillStyle = colors.steel;
      ctx.fill();
      ctx.strokeStyle = colors.steelLine;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = colors.steelLine;
      for (const dx of [5, r.w - 5]) {
        ctx.beginPath();
        ctx.arc(r.x + dx, r.y + r.h / 2, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }
    const color = colors.rows[Math.floor(index / 12) % colors.rows.length];
    roundRect(r.x, r.y, r.w, r.h, 3);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.fillStyle = 'rgb(255 255 255 / 30%)';
    ctx.fillRect(r.x + 2, r.y + 2, r.w - 4, 3);
    ctx.fillStyle = 'rgb(0 0 0 / 22%)';
    ctx.fillRect(r.x + 2, r.y + r.h - 4, r.w - 4, 2);
    // Strength: one bar per extra hit needed.
    ctx.fillStyle = 'rgb(0 0 0 / 38%)';
    for (let bar = 1; bar < hp; bar += 1) ctx.fillRect(r.x + r.w / 2 - 10 + (bar - 1) * 12, r.y + r.h / 2 - 1.5, 8, 3);
    // A dent shows as a crack.
    if (hp < world.kinds[index]) {
      ctx.strokeStyle = 'rgb(0 0 0 / 45%)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(r.x + 8, r.y + 2);
      ctx.lineTo(r.x + 13, r.y + 8);
      ctx.lineTo(r.x + 10, r.y + r.h - 2);
      ctx.stroke();
    }
  });

  // Power-up capsules.
  ctx.font = '700 11px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const drop of world.drops) {
    roundRect(drop.x - 15, drop.y - 7, 30, 14, 7);
    ctx.fillStyle = colors.powers[drop.type];
    ctx.fill();
    ctx.fillStyle = '#0b1020';
    ctx.fillText(POWERS[drop.type].letter, drop.x, drop.y + 0.5);
  }

  // Sparks.
  for (const spark of state.sparks) {
    ctx.globalAlpha = Math.max(0, spark.life / 500);
    ctx.fillStyle = spark.color;
    ctx.fillRect(spark.x - 2, spark.y - 2, 4, 4);
  }
  ctx.globalAlpha = 1;

  // Paddle.
  const w = paddleWidth(world);
  const px = world.paddle.x - w / 2;
  ctx.shadowColor = colors.paddle;
  ctx.shadowBlur = world.effects.wide > 0 ? 18 : 10;
  roundRect(px, PADDLE_Y, w, PADDLE_H, 7);
  ctx.fillStyle = colors.paddle;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgb(255 255 255 / 35%)';
  ctx.fillRect(px + 6, PADDLE_Y + 3, w - 12, 3);

  // Balls and their trails.
  for (const ball of world.balls) {
    if (settings.trail) {
      const trail = state.trails.get(ball) ?? [];
      trail.forEach(([x, y], i) => {
        ctx.globalAlpha = ((i + 1) / trail.length) * 0.25;
        ctx.fillStyle = colors.ball;
        ctx.beginPath();
        ctx.arc(x, y, BALL_R * ((i + 4) / (trail.length + 4)), 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.globalAlpha = 1;
    }
    ctx.shadowColor = colors.ball;
    ctx.shadowBlur = 12;
    ctx.fillStyle = colors.ball;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, BALL_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  // Running effects.
  const labels = [];
  if (world.effects.wide > 0) labels.push('WIDE ' + Math.ceil(world.effects.wide / 1000) + 's');
  if (world.effects.slow > 0) labels.push('SLOW ' + Math.ceil(world.effects.slow / 1000) + 's');
  if (labels.length) {
    ctx.fillStyle = colors.text;
    ctx.textAlign = 'left';
    ctx.fillText(labels.join('  '), 10, FIELD_H - 12);
  }
}

function renderHud() {
  const { world } = state;
  const hud = [world.set, world.level, world.lives, world.score, bricksLeft(world), state.phase, best.random.level].join();
  if (hud === state.lastHud) return;
  state.lastHud = hud;
  $('hudLevel').textContent = world.level + 1 + '/' + (world.set === 'random' ? '∞' : levelCount(world));
  $('hudLives').textContent = String(world.lives);
  $('hudScore').textContent = world.score.toLocaleString('en-US');
  $('hudBricks').textContent = String(bricksLeft(world));
  const random = world.set === 'random';
  $('record').textContent = random
    ? 'Best ' + best.random.score.toLocaleString('en-US') + ' · ' + best.random.level + ' lv'
    : 'Best ' + best.score.toLocaleString('en-US');
  $('record').title = random ? 'Best score and most levels cleared with random levels' : 'Best score';
  $('launchBtn').disabled = !(state.phase === 'run' && world.state === 'serve');
  $('pauseBtn').disabled = !['run', 'paused'].includes(state.phase);
  $('pauseBtn').textContent = state.phase === 'paused' ? 'Resume' : 'Pause';
}

/* ---------- screens ---------- */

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

const levelTitle = (world) => (world.set === 'random' ? 'Random level ' + (world.level + 1) : 'Level ' + (world.level + 1) + ' of ' + levelCount(world));

function persist() {
  if (!state.world) return;
  const active = !['over', 'won'].includes(state.phase);
  storageSet(SAVE_KEY, { version: SAVE_VERSION, active, world: serialize(state.world) });
}

/** The record the current game counts towards. */
const record = () => (state.world.set === 'random' ? best.random : best);

function noteScore() {
  if (state.world.score > record().score) {
    record().score = state.world.score;
    storageSet(BEST_KEY, best);
  }
}

/** The first level of a new game: random games always start at 1. */
const startLevel = () => (settings.set === 'random' ? 0 : settings.level);

function newGame(level = startLevel(), seed = randomSeed()) {
  state.world = createWorld({ seed, mode: settings.mode, powerups: settings.powerups, level, set: settings.set });
  state.sparks = [];
  intro();
  persist();
}

function intro() {
  state.phase = 'ready';
  const { world } = state;
  showOverlay(levelTitle(world), levelName(world), bricksLeft(world) + ' bricks to break. ' + MODES[world.mode].label + ', ' +
    world.lives + ' balls.', 'Start', run);
  draw();
  renderHud();
  setStatus(levelTitle(world) + ': ' + levelName(world) + '. Press Start or Enter.', 'info');
}

function run() {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  hideOverlay();
  state.phase = 'run';
  lastTime = 0;
  renderHud();
  setStatus(state.world.state === 'serve'
    ? (settings.pad ? 'Slide a finger along the strip under the field to steer, tap to launch.' : 'Steer with the mouse, a finger or ← →. Click, tap or press Space to launch.')
    : 'Go!', 'info');
}

function pause() {
  if (state.phase !== 'run') return;
  state.phase = 'paused';
  sound('pause');
  showOverlay(levelTitle(state.world), 'Paused', bricksLeft(state.world) + ' bricks left, ' + state.world.lives + ' balls.', 'Resume', run);
  renderHud();
  persist();
  setStatus('Paused. Press Resume, P or Esc.', 'info');
}

function doLaunch() {
  if (state.phase !== 'run' || !launch(state.world)) return;
  sound('launch');
  renderHud();
  setStatus(levelName(state.world) + ': ' + bricksLeft(state.world) + ' bricks to go.', 'info');
}

function levelCleared() {
  const { world } = state;
  noteScore();
  const next = world.level + 1;
  const random = world.set === 'random';
  const unlocked = !random && next > best.reached;
  if (unlocked) best.reached = next;
  if (random && next > best.random.level) best.random.level = next;
  storageSet(BEST_KEY, best);
  unlockLevels();
  state.phase = 'levelDone';
  sound('level');
  vibrate([20, 40, 20]);
  const nextName = levelPlan(next, world.set, world.seed).name;
  showOverlay(levelName(world) + ' cleared', '+' + (LEVEL_BONUS * (world.level + 1)).toLocaleString('en-US') + ' bonus',
    'Next: level ' + (next + 1) + ', ' + nextName + '.', 'Start level ' + (next + 1), () => {
      nextLevel(state.world);
      state.sparks = [];
      persist();
      run();
    });
  renderHud();
  persist();
  setStatus(random ? 'Random level ' + next + ' cleared! Next: ' + nextName + '.'
    : 'Level ' + next + ' cleared! Level ' + (next + 1) + (unlocked ? ' is unlocked.' : ' is next.'), 'success');
}

function won() {
  const { world } = state;
  state.phase = 'won';
  best.wins += 1;
  noteScore();
  storageSet(BEST_KEY, best);
  sound('win');
  vibrate([30, 60, 30, 60, 60]);
  showOverlay('All ' + levelCount(world) + ' levels cleared', 'You win!', 'Score ' + world.score.toLocaleString('en-US') + ' with ' + world.lives + ' balls to spare.', 'Play again', () => {
    newGame(0);
  });
  renderHud();
  persist();
  setStatus('Every brick is broken. Final score ' + world.score.toLocaleString('en-US') + '.', 'success');
}

function gameOver() {
  const { world } = state;
  state.phase = 'over';
  const isRecord = world.score > record().score;
  noteScore();
  sound('over');
  vibrate([60, 40, 60]);
  const { level, seed, set } = world;
  showOverlay(levelTitle(world) + ' · ' + bricksLeft(world) + ' bricks left', 'Game over',
    'Score ' + world.score.toLocaleString('en-US') + (isRecord ? ' — a new best!' : '.'), 'Try level ' + (level + 1) + ' again', () => {
      // A random level comes back the same: it is made from the seed.
      newGame(level, set === 'random' ? seed : randomSeed());
      run();
    });
  renderHud();
  persist();
  setStatus('No balls left. Score ' + world.score.toLocaleString('en-US') + '.', 'error');
}

/* ---------- the loop ---------- */

function handle(events) {
  const { world } = state;
  for (const event of events) {
    switch (event.type) {
      case 'wall':
        sound('wall');
        break;
      case 'paddle':
        sound('paddle');
        break;
      case 'brick':
        sound('brick', 0.8);
        break;
      case 'break': {
        sound('brick', 1 + event.strength * 0.15);
        if (settings.sparks) {
          const r = brickRect(event.index);
          const color = colors.rows[Math.floor(event.index / 12) % colors.rows.length];
          for (let i = 0; i < 8; i += 1) {
            const angle = (i / 8) * Math.PI * 2;
            state.sparks.push({ x: r.x + r.w / 2, y: r.y + BRICK_H / 2, vx: Math.cos(angle) * 0.12, vy: Math.sin(angle) * 0.12 - 0.05, life: 500, color });
          }
        }
        break;
      }
      case 'steel':
        sound('steel');
        break;
      case 'power':
        sound('power');
        vibrate(15);
        setStatus(POWERS[event.power].label + '!', 'success');
        break;
      case 'lost':
        sound('lost');
        vibrate(80);
        setStatus('Ball lost. ' + world.lives + (world.lives === 1 ? ' ball' : ' balls') + ' left — launch when ready.', 'warning');
        persist();
        break;
      default:
    }
  }
  const last = events[events.length - 1]?.type;
  if (last === 'level') levelCleared();
  else if (last === 'won') won();
  else if (last === 'over') gameOver();
}

function frame(time) {
  requestAnimationFrame(frame);
  const dt = lastTime ? Math.min(34, time - lastTime) : 0;
  lastTime = time;
  resize();
  if (!state.world) return;
  if (state.phase === 'run' && !dialogOpen()) {
    const { world } = state;
    const dir = (state.keys.right ? 1 : 0) - (state.keys.left ? 1 : 0);
    if (dir) movePaddle(world, world.paddle.x + dir * KEY_SPEED * dt);
    const events = step(world, dt);
    if (settings.trail) {
      for (const ball of world.balls) {
        const trail = state.trails.get(ball) ?? [];
        trail.push([ball.x, ball.y]);
        if (trail.length > 7) trail.shift();
        state.trails.set(ball, trail);
      }
    }
    if (events.length) handle(events);
  }
  for (const spark of state.sparks) {
    spark.x += spark.vx * dt;
    spark.y += spark.vy * dt;
    spark.vy += 0.0006 * dt;
    spark.life -= dt;
  }
  state.sparks = state.sparks.filter((spark) => spark.life > 0);
  draw();
  renderHud();
  canvas.dataset.paddle = String(Math.round(state.world.paddle.x)); // for tests
  renderGrip();
}

/** The marker on the touch strip shows where the paddle is. */
function renderGrip() {
  if (ui.pad.hidden) return;
  const w = paddleWidth(state.world);
  const grip = ((state.world.paddle.x - w / 2) / FIELD_W * 100).toFixed(2) + ',' + (w / FIELD_W * 100).toFixed(2);
  if (grip === state.lastGrip) return;
  state.lastGrip = grip;
  const [left, width] = grip.split(',');
  ui.grip.style.left = left + '%';
  ui.grip.style.width = width + '%';
}

/* ---------- input ---------- */

/** The field x under the pointer. The touch strip is exactly as wide as the field, so x maps straight down. */
function fieldX(event) {
  const rect = canvas.getBoundingClientRect();
  return ((event.clientX - rect.left) / rect.width) * FIELD_W;
}

/**
 * Steering on the field and on the touch strip under it: the mouse steers by moving and launches on press;
 * a finger steers by sliding and launches with a tap (a touch that did not move).
 */
const touch = { id: -1, x: 0, y: 0 };
function bindSteering(element) {
  element.addEventListener('pointerdown', (event) => {
    if (state.phase !== 'run') return;
    movePaddle(state.world, fieldX(event));
    if (event.pointerType === 'mouse') {
      doLaunch();
      return;
    }
    Object.assign(touch, { id: event.pointerId, x: event.clientX, y: event.clientY });
    try {
      element.setPointerCapture(event.pointerId); // keep steering when the finger slides off the strip
    } catch {
      // Synthetic pointers cannot be captured; steering still works while the finger stays on.
    }
    element.classList.add('steering');
  });
  element.addEventListener('pointermove', (event) => {
    if (state.phase !== 'run') return;
    if (event.pointerType === 'mouse' || event.pointerId === touch.id) movePaddle(state.world, fieldX(event));
  });
  element.addEventListener('pointerup', (event) => {
    if (event.pointerId !== touch.id) return;
    touch.id = -1;
    element.classList.remove('steering');
    // A tap (not a steering drag) launches.
    if (Math.hypot(event.clientX - touch.x, event.clientY - touch.y) < 12) doLaunch();
  });
  element.addEventListener('pointercancel', () => {
    touch.id = -1;
    element.classList.remove('steering');
  });
  element.addEventListener('contextmenu', (event) => event.preventDefault()); // a long press must not open a menu
}
bindSteering(canvas);
bindSteering(ui.pad);

const KEYS = { ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right' };
document.addEventListener('keydown', (event) => {
  if (dialogOpen() || event.ctrlKey || event.metaKey || event.altKey || event.target.closest?.('input, [role="radiogroup"], dialog')) return;
  if (event.key === 'Enter' && state.overlayAction && !ui.overlay.hidden && event.target === document.body) {
    event.preventDefault();
    state.overlayAction();
    return;
  }
  if (state.phase === 'run' && KEYS[event.key]) {
    event.preventDefault();
    state.keys[KEYS[event.key]] = true;
  } else if (state.phase === 'run' && (event.key === ' ' || event.key === 'ArrowUp')) {
    event.preventDefault();
    doLaunch();
  } else if (event.key === 'p' || event.key === 'P' || event.key === 'Escape') {
    if (state.phase === 'run') pause();
    else if (state.phase === 'paused' && event.key !== 'Escape') run();
  }
});
document.addEventListener('keyup', (event) => {
  if (KEYS[event.key]) state.keys[KEYS[event.key]] = false;
});
window.addEventListener('blur', () => {
  state.keys.left = false;
  state.keys.right = false;
});

$('overlayBtn').addEventListener('click', () => state.overlayAction?.());
$('launchBtn').addEventListener('click', doLaunch);
$('pauseBtn').addEventListener('click', () => {
  if (state.phase === 'run') pause();
  else if (state.phase === 'paused') run();
});

async function requestNew() {
  if (['run', 'paused'].includes(state.phase) && (state.world.score > 0 || state.world.state === 'play')) {
    pause();
    const ok = await openDialog({
      title: 'New game?',
      text: 'The current game ends here. Its score still counts for your best.',
      actions: [{ label: 'Keep playing', value: false, kind: 'ghost' }, { label: 'New game', value: true, kind: 'primary' }],
      dismissValue: false
    });
    if (!ok) return;
    noteScore();
  }
  newGame();
}
$('newBtn').addEventListener('click', requestNew);

function saveSettings() {
  storageSet(SETTINGS_KEY, settings);
}

function unlockLevels() {
  const random = settings.set === 'random';
  ui.levels.hidden = random;
  for (const button of ui.levels.querySelectorAll('[role="radio"]')) {
    const level = Number(button.dataset.value);
    button.disabled = level > best.reached;
    button.title = button.disabled ? 'Clear level ' + level + ' to unlock' : LEVELS[level].name;
  }
  const mode = MODES[settings.mode];
  $('modeHelper').textContent = mode.label + ': ' + mode.lives + ' balls' + (mode.speed < 1 ? ', a slower ball and a wider paddle' : mode.speed > 1 ? ', a faster ball and a narrower paddle' : '') +
    (random
      ? '. Random: every game makes new levels, one after another with no end; they get harder as you go.'
      : '. Start at level ' + (settings.level + 1) + ' (' + LEVELS[settings.level].name + ')' + (best.reached < LEVELS.length - 1 ? '; clear a level to unlock the next.' : '.'));
}

/** A change starts a new game at once if nothing is in play yet. */
function choose(key, value, label) {
  settings[key] = value;
  saveSettings();
  unlockLevels();
  if (['ready', 'over', 'won'].includes(state.phase)) newGame();
  else setStatus(label + ' from the next game. Press New game to start it.', 'info');
}

setSegmented(ui.modes, settings.mode);
setSegmented(ui.sets, settings.set);
setSegmented(ui.levels, String(settings.level));
bindSegmented(ui.modes, (value) => choose('mode', value, MODES[value].label));
bindSegmented(ui.sets, (value) => choose('set', value, SETS[value].label + ' levels'));
bindSegmented(ui.levels, (value) => choose('level', Number(value), 'Level ' + (Number(value) + 1)));
$('optPowerups').checked = settings.powerups;
$('optPowerups').addEventListener('change', (event) => choose('powerups', event.target.checked, event.target.checked ? 'Power-ups' : 'No power-ups'));
for (const [id, key] of [['optSound', 'sound'], ['optTrail', 'trail'], ['optSparks', 'sparks']]) {
  $(id).checked = Boolean(settings[key]);
  $(id).addEventListener('change', (event) => {
    settings[key] = event.target.checked;
    saveSettings();
  });
}

/** Shows or hides the touch strip; the field gets smaller to make room for it, so everything still fits. */
function applyPad() {
  ui.pad.hidden = !settings.pad;
  document.body.classList.toggle('with-pad', settings.pad);
  state.lastGrip = '';
}
$('optPad').checked = settings.pad;
$('optPad').addEventListener('change', (event) => {
  settings.pad = event.target.checked;
  saveSettings();
  applyPad();
  setStatus(settings.pad ? 'Touch strip on: slide a finger under the field to steer, so it never hides the paddle.' : 'Touch strip off: steer on the field itself.', 'info');
});
applyPad();

document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause();
});
window.addEventListener('pagehide', persist);

/* ---------- start ---------- */

function restore() {
  const saved = storageGet(SAVE_KEY, null);
  if (!saved || typeof saved !== 'object' || saved.version !== SAVE_VERSION || !saved.active) return false;
  const world = deserialize(saved.world);
  if (!world) return false;
  state.world = world;
  if (world.state === 'levelDone') {
    levelCleared();
    return true;
  }
  state.phase = 'run';
  pause();
  setStatus('Welcome back. Your game is paused: the ball waits on the paddle.', 'info');
  return true;
}

readColors();
resize();
unlockLevels();
if (!restore()) newGame(settings.level);
requestAnimationFrame(frame);
initPage();
