// Pure helpers shared by every game (STYLE_GUIDE.md §10). No DOM: core.js files import from here and
// run in Node tests. The build places this file first in every page script, so these names are reserved.

/** Seeded pseudo-random generator (mulberry32): same seed, same numbers. Returns floats in [0, 1). */
export function createRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/** A fresh 32-bit seed from the platform's crypto source (Math.random as a fallback). */
export function randomSeed() {
  if (globalThis.crypto?.getRandomValues) return globalThis.crypto.getRandomValues(new Uint32Array(1))[0];
  return Math.floor(Math.random() * 4294967296);
}

/** Integer in [0, count). */
export const randomInt = (rng, count) => Math.floor(rng() * count);

/** Shuffles in place (Fisher–Yates) and returns the array. */
export function shuffle(array, rng = Math.random) {
  for (let i = array.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/**
 * Milliseconds as a clock: "4:05", "1:02:09". With tenths, times under 20 s show "9.4".
 * Rounds up, so a clock never shows 0:00 while time is left.
 */
export function formatClock(ms, { tenths = false } = {}) {
  const safe = Math.max(0, ms);
  if (tenths && safe < 20000) return (Math.ceil(safe / 100) / 10).toFixed(1);
  const total = tenths ? Math.ceil(safe / 1000) : Math.floor(safe / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, '0');
  return hours ? hours + ':' + String(minutes).padStart(2, '0') + ':' + seconds : minutes + ':' + seconds;
}

/** A short code for a seed, shown to the player ("#3K9QZ"). */
export const seedCode = (seed) => (seed >>> 0).toString(36).toUpperCase().padStart(7, '0');
