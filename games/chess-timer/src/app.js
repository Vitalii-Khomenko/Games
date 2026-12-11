// Chess Clock: DOM wiring. Rules live in core.js.
import { ChessClock, PRESETS, controlLabel, parseSetup, presetFor } from './core.js';
import { formatClock } from '../../../shared/kit.js';
import {
  bindSegmented, createNode, dialogOpen, initPage, openDialog, playTones, setSegmented, setStatus, storageGet, storageRemove, storageSet, vibrate
} from '../../../shared/game.js';

const SETTINGS_KEY = 'games.chess-timer.settings';
const SAVE_KEY = 'games.chess-timer.save';
const $ = (id) => document.getElementById(id);

const storedSettings = storageGet(SETTINGS_KEY, {});
const settings = { minutes: 5, increment: 0, faceToFace: true, vibrate: true, sound: true, wake: true, ...(storedSettings && typeof storedSettings === 'object' ? storedSettings : {}) };
// Until 2.1 sound was off by default, so a stored "off" was usually never chosen: switch it on once.
if (settings.soundDefault !== 2) {
  settings.sound = true;
  settings.soundDefault = 2;
}
const ui = {
  setup: $('setupScreen'),
  clock: $('clockScreen'),
  presets: $('presets'),
  minutes: $('minutes'),
  increment: $('increment'),
  start: $('startBtn'),
  resume: $('resumeBtn'),
  sides: [$('side0'), $('side1')],
  times: [$('time0'), $('time1')],
  moves: [$('moves0'), $('moves1')],
  notes: [$('note0'), $('note1')],
  pause: $('pauseBtn'),
  barInfo: $('barInfo'),
  full: $('fullBtn')
};

let clock = null;
let frameId = null;
let wakeLock = null;
let suppressClick = false;
let lowWarned = [false, false];
let lastTick = -1; // the last whole second that ticked in the final ten

/* ---------- setup screen ---------- */

function buildPresets() {
  for (const preset of [...PRESETS, { id: 'custom', group: 'Your own' }]) {
    const option = createNode('button', 'preset');
    option.type = 'button';
    option.setAttribute('role', 'radio');
    option.setAttribute('aria-checked', 'false');
    option.dataset.value = preset.id;
    option.append(createNode('span', 'preset-id', preset.id === 'custom' ? 'Custom' : preset.id), createNode('span', 'preset-group', preset.group));
    ui.presets.append(option);
  }
}

function saveSettings() {
  storageSet(SETTINGS_KEY, settings);
}

function readSetup() {
  const result = parseSetup(ui.minutes.value, ui.increment.value);
  ui.minutes.setAttribute('aria-invalid', String(result.field === 'minutes'));
  ui.increment.setAttribute('aria-invalid', String(result.field === 'increment'));
  ui.start.disabled = !result.ok;
  if (!result.ok) {
    setStatus(result.error, 'error');
    return null;
  }
  settings.minutes = result.minutes;
  settings.increment = result.increment;
  saveSettings();
  return result;
}

function updatePreview() {
  const result = readSetup();
  if (!result) return;
  setSegmented(ui.presets, presetFor(result.minutes, result.increment));
  const time = formatClock(result.minutes * 60000);
  $('previewTime1').textContent = time;
  $('previewTime2').textContent = time;
  $('previewControl').textContent = controlLabel(result.minutes, result.increment);
  $('previewTop').classList.toggle('flip', settings.faceToFace);
  if (!loadSave()) setStatus(result.minutes + ' min per player' + (result.increment ? ', +' + result.increment + ' s per move' : ', no increment') + '. Press Start.', 'info');
}

function loadSave() {
  const save = storageGet(SAVE_KEY, null);
  return save && save.active ? ChessClock.restore(save.clock) : null;
}

function showSavedGame() {
  const saved = loadSave();
  ui.resume.hidden = !saved;
  if (saved) {
    setStatus('A paused game is saved: ' + formatClock(saved.times[0]) + ' – ' + formatClock(saved.times[1]) + '. Resume it or start a new one.', 'warning');
  }
}

/* ---------- clock screen ---------- */

function persist() {
  if (!clock) return;
  storageSet(SAVE_KEY, { active: clock.started && !clock.over, clock: clock.snapshot(performance.now()) });
}

function showClock() {
  ui.setup.hidden = true;
  ui.clock.hidden = false;
  document.body.classList.add('playing');
  ui.clock.classList.toggle('face', settings.faceToFace);
  lowWarned = [clock.isLow(0), clock.isLow(1)];
  render();
  loop();
}

function showSetup() {
  if (clock?.running) pauseClock();
  stopLoop();
  releaseWake();
  ui.clock.hidden = true;
  ui.setup.hidden = false;
  document.body.classList.remove('playing');
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  showSavedGame();
  if (ui.resume.hidden) updatePreview();
}

function startNew() {
  const result = readSetup();
  if (!result) return;
  clock = new ChessClock(result);
  storageRemove(SAVE_KEY);
  showClock();
}

function render() {
  if (!clock) return;
  const now = performance.now();
  const wasOver = clock.over;
  clock.tick(now);
  if (!wasOver && clock.over) onFlag();
  for (const player of [0, 1]) {
    const side = ui.sides[player];
    const time = clock.times[player];
    ui.times[player].textContent = formatClock(time, { tenths: true });
    ui.moves[player].textContent = 'Moves ' + clock.moves[player];
    const active = clock.active === player;
    side.classList.toggle('active', active && !clock.over);
    side.classList.toggle('running', active && clock.running);
    side.classList.toggle('low', clock.isLow(player));
    side.classList.toggle('lost', clock.flagged === player);
    side.classList.toggle('won', clock.over && clock.flagged !== player);
    let note = '';
    if (!clock.started) note = 'Tap to start your clock';
    else if (clock.flagged === player) note = 'Time up';
    else if (clock.over) note = 'Wins on time';
    else if (active && !clock.running) note = 'Paused';
    else if (active) note = clock.incrementMs ? 'Your move · +' + clock.incrementMs / 1000 + ' s' : 'Your move';
    ui.notes[player].textContent = note;
    if (clock.isLow(player) && !lowWarned[player] && clock.running && active) {
      lowWarned[player] = true;
      sound('low');
    } else if (clock.running && active && time <= 10000) {
      const second = Math.ceil(time / 1000);
      if (second !== lastTick && second > 0) {
        lastTick = second;
        sound('tick');
      }
    }
  }
  ui.clock.classList.toggle('paused', clock.started && !clock.running && !clock.over);
  ui.pause.disabled = !clock.started || clock.over;
  ui.pause.textContent = clock.running || !clock.started ? 'Pause' : 'Resume';
  ui.pause.setAttribute('aria-pressed', String(clock.started && !clock.running && !clock.over));
  ui.barInfo.textContent = clock.over ? 'Game over' : !clock.started ? 'Tap a side' : controlLabel(clock.baseMs / 60000, clock.incrementMs / 1000);
}

function loop() {
  stopLoop();
  const step = () => {
    render();
    frameId = clock && clock.running ? requestAnimationFrame(step) : null;
  };
  frameId = requestAnimationFrame(step);
}

function stopLoop() {
  if (frameId !== null) cancelAnimationFrame(frameId);
  frameId = null;
}

function onFlag() {
  sound('flag');
  haptic([200, 100, 200]);
  releaseWake();
  persist();
}

function tapSide(player) {
  if (!clock || dialogOpen()) return;
  const result = clock.tap(player, performance.now());
  if (result === 'ignored') {
    ui.sides[player].classList.remove('nudge');
    void ui.sides[player].offsetWidth;
    ui.sides[player].classList.add('nudge');
    return;
  }
  if (result === 'switch' || result === 'start') {
    haptic(18);
    sound(result === 'start' ? 'start' : 'switch');
    lastTick = -1;
    requestWake();
  }
  persist();
  render();
  loop();
}

function pauseClock() {
  if (clock?.pause(performance.now())) {
    sound('pause');
    releaseWake();
    persist();
    render();
  }
}

function togglePause() {
  if (!clock || clock.over || !clock.started) return;
  if (clock.running) pauseClock();
  else if (clock.resume(performance.now())) {
    sound('resume');
    requestWake();
    persist();
    loop();
  }
}

async function confirmReset() {
  if (!clock) return;
  const wasRunning = clock.running;
  pauseClock();
  const ok = await openDialog({
    title: 'Reset clock',
    text: 'Both clocks go back to ' + formatClock(clock.baseMs) + '. The move counters are cleared.',
    actions: [{ label: 'Cancel', value: false, kind: 'ghost' }, { label: 'Reset', value: true, kind: 'primary' }],
    dismissValue: false
  });
  if (ok) {
    clock = new ChessClock({ minutes: clock.baseMs / 60000, increment: clock.incrementMs / 1000 });
    storageRemove(SAVE_KEY);
    lowWarned = [false, false];
    sound('reset');
    render();
  } else if (wasRunning) {
    togglePause();
  }
}

/* ---------- device helpers ---------- */

function haptic(pattern) {
  if (settings.vibrate) vibrate(pattern);
}

/* Synthesized sounds (see playTones): a two-part "clack" for the clock button, ticks in the last ten seconds. */
const SOUNDS = {
  start: [{ frequency: 660, ms: 60, type: 'triangle', gain: 0.07 }, { frequency: 990, ms: 100, at: 70, type: 'triangle', gain: 0.07 }],
  switch: [{ frequency: 1700, slide: 900, ms: 25, type: 'square', gain: 0.025 }, { frequency: 260, slide: 130, ms: 55, type: 'triangle', gain: 0.1 }],
  tick: [{ frequency: 1900, ms: 18, type: 'square', gain: 0.018 }],
  low: [{ frequency: 990, ms: 90, type: 'triangle', gain: 0.06 }, { frequency: 990, ms: 90, at: 160, type: 'triangle', gain: 0.06 }],
  flag: [{ frequency: 880, ms: 170, type: 'square', gain: 0.04 }, { frequency: 880, ms: 170, at: 230, type: 'square', gain: 0.04 }, { frequency: 440, ms: 650, at: 460, type: 'square', gain: 0.045 }],
  pause: [{ frequency: 560, slide: 360, ms: 100, type: 'triangle', gain: 0.05 }],
  resume: [{ frequency: 360, slide: 560, ms: 100, type: 'triangle', gain: 0.05 }],
  reset: [{ frequency: 700, slide: 1100, ms: 120, type: 'triangle', gain: 0.05 }]
};

function sound(name) {
  if (settings.sound) playTones(SOUNDS[name]);
}

async function requestWake() {
  if (!settings.wake || wakeLock || !navigator.wakeLock) return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => {
      wakeLock = null;
    });
  } catch {
    wakeLock = null; // Not allowed (for example on file:// or in power-saving mode).
  }
}

function releaseWake() {
  wakeLock?.release().catch(() => {});
  wakeLock = null;
}

/* ---------- events ---------- */

buildPresets();
ui.minutes.value = settings.minutes;
ui.increment.value = settings.increment;
$('optFaceToFace').checked = settings.faceToFace;
$('optVibrate').checked = settings.vibrate;
$('optSound').checked = settings.sound;
$('optWake').checked = settings.wake;

bindSegmented(ui.presets, (id) => {
  const preset = PRESETS.find((item) => item.id === id);
  if (preset) {
    ui.minutes.value = preset.minutes;
    ui.increment.value = preset.increment;
    updatePreview();
  } else {
    ui.minutes.focus();
    ui.minutes.select();
  }
});
for (const field of [ui.minutes, ui.increment]) field.addEventListener('input', updatePreview);
for (const [id, key] of [['optFaceToFace', 'faceToFace'], ['optVibrate', 'vibrate'], ['optSound', 'sound'], ['optWake', 'wake']]) {
  $(id).addEventListener('change', (event) => {
    settings[key] = event.target.checked;
    saveSettings();
    updatePreview();
  });
}

ui.start.addEventListener('click', startNew);
ui.resume.addEventListener('click', () => {
  clock = loadSave();
  if (clock) showClock();
});
for (const field of [ui.minutes, ui.increment]) {
  field.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') startNew();
  });
}

for (const side of ui.sides) {
  const player = Number(side.dataset.player);
  side.addEventListener('pointerdown', (event) => {
    if (event.button > 0) return;
    suppressClick = true;
    tapSide(player);
  });
  side.addEventListener('click', () => {
    if (suppressClick) suppressClick = false;
    else tapSide(player);
  });
}
ui.pause.addEventListener('click', togglePause);
$('resetBtn').addEventListener('click', confirmReset);
$('setupBtn').addEventListener('click', showSetup);
ui.full.hidden = !document.fullscreenEnabled;
ui.full.addEventListener('click', () => {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else document.documentElement.requestFullscreen().catch(() => {});
});

document.addEventListener('keydown', (event) => {
  if (ui.clock.hidden || dialogOpen() || event.repeat) return;
  if (event.key === ' ') {
    event.preventDefault();
    tapSide(clock?.active ?? 0);
  } else if (event.key === 'p' || event.key === 'P' || event.key === 'Escape') {
    event.preventDefault();
    togglePause();
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) persist();
  else if (clock?.running) {
    requestWake();
    loop();
  }
});
window.addEventListener('pagehide', persist);

updatePreview();
showSavedGame();
initPage();
