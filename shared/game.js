// Shared DOM kit for every game (STYLE_GUIDE.md §10). app.js imports from here; the build places this
// file after shared/kit.js in the page script. Names declared here are reserved in every game.

export const THEME_KEY = 'games.theme';

/** The status line: one sentence, type = info | success | warning | error. */
export function setStatus(message, type = 'info') {
  const status = document.getElementById('status');
  if (!status) return;
  status.textContent = message;
  status.dataset.status = type;
}

/* ---------- theme ---------- */

export function applyTheme(theme, persist = false) {
  const isDark = theme === 'dark';
  document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
  const toggle = document.getElementById('themeToggle');
  if (toggle) {
    toggle.textContent = isDark ? 'Light' : 'Dark';
    toggle.setAttribute('aria-pressed', String(isDark));
    toggle.setAttribute('aria-label', isDark ? 'Switch to light theme' : 'Switch to dark theme');
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', isDark ? '#05070d' : '#eef2f8');
  if (persist) storageSet(THEME_KEY, isDark ? 'dark' : 'light');
}

/** Stored choice first, then prefers-color-scheme; dark when neither says otherwise. */
export function initTheme() {
  const stored = storageGet(THEME_KEY, null);
  const prefersLight = window.matchMedia?.('(prefers-color-scheme: light)').matches;
  applyTheme(stored === 'dark' || stored === 'light' ? stored : prefersLight ? 'light' : 'dark');
  document.getElementById('themeToggle')?.addEventListener('click', () => {
    applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark', true);
  });
}

/** Call once at the end of app.js: theme, then mark the page ready (tests wait for it). */
export function initPage() {
  initTheme();
  initInstall();
  document.documentElement.dataset.ready = 'true';
}

/* ---------- install as an app (STYLE_GUIDE.md §8) ---------- */
// Only where the pages are served over https (GitHub Pages) or from localhost: there the browser offers
// "Install app" / "Add to Home Screen", and the service worker keeps every game for offline play. A page opened
// from a file gets none of this and makes no requests.

let installPrompt = null;

export const isServed = () => location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
export const isStandalone = () => Boolean(window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone);
export const isAppleMobile = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

function initInstall() {
  if (!isServed()) return;
  const base = document.documentElement.dataset.root || './';
  for (const [rel, href] of [['manifest', 'manifest.webmanifest'], ['apple-touch-icon', 'icons/apple-touch-icon.png']]) {
    const link = document.createElement('link');
    link.rel = rel;
    link.href = base + href;
    document.head.append(link);
  }
  navigator.serviceWorker?.register(base + 'sw.js', { scope: base }).catch(() => {
    // Offline play is a convenience; the page works without it.
  });
  window.addEventListener('beforeinstallprompt', (event) => {
    // Pages with an install button (the hub) show their own; elsewhere the browser's own prompt stays.
    if (!document.querySelector('[data-install]')) return;
    event.preventDefault();
    installPrompt = event;
    document.dispatchEvent(new CustomEvent('installable'));
  });
  window.addEventListener('appinstalled', () => {
    installPrompt = null;
    document.dispatchEvent(new CustomEvent('installed'));
  });
}

/** Shows the browser's install dialog (after a beforeinstallprompt); true if the app was installed. */
export async function promptInstall() {
  const event = installPrompt;
  installPrompt = null;
  if (!event) return false;
  event.prompt();
  const choice = await event.userChoice.catch(() => null);
  return choice?.outcome === 'accepted';
}

/* ---------- storage (private mode or blocked storage must not break a game) ---------- */

export function storageGet(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function storageSet(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Persistence is a convenience only.
  }
}

export function storageRemove(key) {
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore.
  }
}

/* ---------- elements ---------- */

/** Element with an optional class and text (text goes through textContent only). */
export function createNode(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== '') node.textContent = text;
  return node;
}

/** SVG element with attributes. */
export function createSvg(tag, attributes = {}) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
  return node;
}

/* ---------- segmented control: div.segmented[role=radiogroup] > button[role=radio][data-value] ---------- */

export function getSegmented(group) {
  return group.querySelector('[aria-checked="true"]')?.dataset.value ?? null;
}

export function setSegmented(group, value) {
  for (const option of group.querySelectorAll('[role="radio"]')) {
    const on = option.dataset.value === String(value);
    option.setAttribute('aria-checked', String(on));
    option.tabIndex = on ? 0 : -1;
  }
}

export function bindSegmented(group, onChange) {
  const options = () => [...group.querySelectorAll('[role="radio"]:not(:disabled)')];
  const choose = (option) => {
    if (!option || option.getAttribute('aria-checked') === 'true') return;
    setSegmented(group, option.dataset.value);
    option.focus();
    onChange(option.dataset.value);
  };
  group.addEventListener('click', (event) => choose(event.target.closest('[role="radio"]')));
  group.addEventListener('keydown', (event) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const list = options();
    const index = list.indexOf(document.activeElement);
    choose(list[(index + step + list.length) % list.length]);
  });
  setSegmented(group, getSegmented(group));
}

/* ---------- dialog ---------- */

/**
 * Modal dialog. actions: [{ label, value, kind: 'primary' | 'ghost' | 'danger' }].
 * Resolves to the chosen value, or to `dismissValue` on Escape.
 */
export function openDialog({ title, text = '', details = [], actions = [{ label: 'OK', value: true, kind: 'primary' }], dismissValue = null }) {
  return new Promise((resolve) => {
    const dialog = createNode('dialog', 'dialog');
    dialog.setAttribute('aria-labelledby', 'dialogTitle');
    const titleNode = createNode('h2', 'dialog-title', title);
    titleNode.id = 'dialogTitle';
    dialog.append(titleNode);
    if (text) dialog.append(createNode('p', 'dialog-text', text));
    if (details.length) {
      const list = createNode('dl', 'dialog-details');
      for (const [label, value] of details) {
        const row = createNode('div');
        row.append(createNode('dt', '', label), createNode('dd', '', value));
        list.append(row);
      }
      dialog.append(list);
    }
    const buttons = createNode('div', 'dialog-actions');
    let done = false;
    const finish = (value) => {
      if (done) return;
      done = true;
      dialog.close();
      dialog.remove();
      resolve(value);
    };
    for (const action of actions) {
      const button = createNode('button', 'button ' + (action.kind ?? ''), action.label);
      button.type = 'button';
      button.dataset.value = String(action.value);
      button.addEventListener('click', () => finish(action.value));
      buttons.append(button);
    }
    dialog.append(buttons);
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      finish(dismissValue);
    });
    document.body.append(dialog);
    dialog.showModal();
    (buttons.querySelector('.primary') ?? buttons.querySelector('button'))?.focus();
  });
}

/** True while a dialog from openDialog() is open. */
export const dialogOpen = () => Boolean(document.querySelector('dialog.dialog[open]'));

/* ---------- time ---------- */

/** Counts elapsed time; onTick(ms) runs about 4 times a second while running and on every change. */
export function createStopwatch(onTick) {
  let base = 0;
  let startedAt = null;
  let timer = null;
  const elapsed = () => base + (startedAt === null ? 0 : performance.now() - startedAt);
  return {
    elapsed,
    get running() {
      return startedAt !== null;
    },
    start() {
      if (startedAt !== null) return;
      startedAt = performance.now();
      timer = setInterval(() => onTick(elapsed()), 250);
      onTick(elapsed());
    },
    stop() {
      if (startedAt === null) return;
      base = elapsed();
      startedAt = null;
      clearInterval(timer);
      onTick(base);
    },
    reset(ms = 0) {
      this.stop();
      base = ms;
      onTick(base);
    }
  };
}

/** Pauses a running stopwatch while the page is hidden and resumes it afterwards. */
export function pauseWhenHidden(stopwatch, isActive) {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopwatch.stop();
    else if (isActive()) stopwatch.start();
  });
}

/* ---------- device ---------- */


let audioContext = null;

/**
 * Short synthesized sounds: no audio files, nothing to download. notes = [{ frequency, ms, at = 0 (ms from now),
 * gain = 0.06, type = 'sine' | 'triangle' | 'square' | 'sawtooth', slide (end frequency) }].
 * Silent until the visitor has interacted with the page (browsers block audio before that).
 */
export function playTones(notes) {
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  try {
    audioContext ??= new (window.AudioContext || window.webkitAudioContext)();
    if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
    const now = audioContext.currentTime + 0.01;
    for (const note of notes) {
      const start = now + (note.at ?? 0) / 1000;
      const end = start + note.ms / 1000;
      const oscillator = audioContext.createOscillator();
      const volume = audioContext.createGain();
      oscillator.type = note.type ?? 'sine';
      oscillator.frequency.setValueAtTime(note.frequency, start);
      if (note.slide) oscillator.frequency.exponentialRampToValueAtTime(note.slide, end);
      volume.gain.setValueAtTime(0.0001, start);
      volume.gain.exponentialRampToValueAtTime(note.gain ?? 0.06, start + 0.006);
      volume.gain.exponentialRampToValueAtTime(0.0001, end);
      oscillator.connect(volume).connect(audioContext.destination);
      oscillator.start(start);
      oscillator.stop(end + 0.02);
    }
  } catch {
    // No Web Audio on this device: play silently.
  }
}

/** Short haptic feedback where the device supports it. */
export function vibrate(pattern = 12) {
  // Browsers refuse (and log) vibration before the first real user gesture.
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // Not supported.
  }
}

/** Clipboard API where allowed (secure context), otherwise a hidden-textarea copy. Resolves to true / false. */
export async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to the selection copy.
    }
  }
  const area = createNode('textarea', 'visually-hidden');
  area.value = text;
  area.setAttribute('readonly', '');
  document.body.append(area);
  area.select();
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  }
  area.remove();
  return copied;
}

export function downloadText(text, fileName, type = 'text/plain;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = createNode('a');
  link.href = url;
  link.download = fileName;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
