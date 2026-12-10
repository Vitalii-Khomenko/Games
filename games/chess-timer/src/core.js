// Chess clock rules (no DOM). Times are in milliseconds; every method takes `now` (performance.now())
// so the clock is exact and testable. Players are 0 (bottom, "Player 1") and 1 (top, "Player 2").

export const PRESETS = [
  { id: '1+0', group: 'Bullet', minutes: 1, increment: 0 },
  { id: '2+1', group: 'Bullet', minutes: 2, increment: 1 },
  { id: '3+0', group: 'Blitz', minutes: 3, increment: 0 },
  { id: '3+2', group: 'Blitz', minutes: 3, increment: 2 },
  { id: '5+0', group: 'Blitz', minutes: 5, increment: 0 },
  { id: '5+3', group: 'Blitz', minutes: 5, increment: 3 },
  { id: '10+0', group: 'Rapid', minutes: 10, increment: 0 },
  { id: '10+5', group: 'Rapid', minutes: 10, increment: 5 },
  { id: '15+10', group: 'Rapid', minutes: 15, increment: 10 },
  { id: '30+0', group: 'Classical', minutes: 30, increment: 0 },
  { id: '30+20', group: 'Classical', minutes: 30, increment: 20 },
  { id: '60+30', group: 'Classical', minutes: 60, increment: 30 }
];

export const LIMITS = { minutes: [1, 180], increment: [0, 60] };
export const LOW_TIME_MS = 10000;

/** The preset id for these values, or 'custom'. */
export function presetFor(minutes, increment) {
  return PRESETS.find((preset) => preset.minutes === minutes && preset.increment === increment)?.id ?? 'custom';
}

/** Validates the setup fields. Returns { ok, minutes, increment, error }. */
export function parseSetup(minutesText, incrementText) {
  const minutes = Number(String(minutesText).trim());
  const increment = Number(String(incrementText).trim());
  if (!Number.isInteger(minutes) || minutes < LIMITS.minutes[0] || minutes > LIMITS.minutes[1]) {
    return { ok: false, field: 'minutes', error: 'Minutes must be a whole number from 1 to 180.' };
  }
  if (!Number.isInteger(increment) || increment < LIMITS.increment[0] || increment > LIMITS.increment[1]) {
    return { ok: false, field: 'increment', error: 'Increment must be a whole number of seconds from 0 to 60.' };
  }
  return { ok: true, minutes, increment };
}

export class ChessClock {
  constructor({ minutes = 5, increment = 0 } = {}) {
    this.baseMs = minutes * 60000;
    this.incrementMs = increment * 1000;
    this.times = [this.baseMs, this.baseMs];
    this.moves = [0, 0];
    this.active = null; // whose clock runs (or ran last, when paused)
    this.running = false;
    this.flagged = null; // player who ran out of time
    this.last = 0;
  }

  get started() {
    return this.active !== null;
  }

  get over() {
    return this.flagged !== null;
  }

  /** Brings the running clock up to `now`. Returns the flagged player, if any. */
  tick(now) {
    if (this.running && this.active !== null) {
      const elapsed = Math.max(0, now - this.last);
      this.last = now;
      this.times[this.active] -= elapsed;
      if (this.times[this.active] <= 0) {
        this.times[this.active] = 0;
        this.flagged = this.active;
        this.running = false;
      }
    }
    return this.flagged;
  }

  remaining(player, now) {
    this.tick(now);
    return this.times[player];
  }

  /**
   * A tap on a player's side.
   *  - before the start: that player's clock starts ('start');
   *  - the side whose clock runs (or is paused): the move ends, the increment is added, the other clock starts ('switch');
   *  - anything else: 'ignored'.
   */
  tap(player, now) {
    if (this.over) return 'ignored';
    if (this.active === null) {
      this.active = player;
      this.running = true;
      this.last = now;
      return 'start';
    }
    if (player !== this.active) return 'ignored';
    this.tick(now);
    if (this.over) return 'flag';
    this.times[player] += this.incrementMs;
    this.moves[player] += 1;
    this.active = 1 - player;
    this.running = true;
    this.last = now;
    return 'switch';
  }

  pause(now) {
    if (!this.running) return false;
    this.tick(now);
    this.running = false;
    return true;
  }

  resume(now) {
    if (this.running || this.active === null || this.over) return false;
    this.running = true;
    this.last = now;
    return true;
  }

  isLow(player) {
    return this.times[player] > 0 && this.times[player] <= LOW_TIME_MS;
  }

  /** Plain data for storage. A restored clock is always paused. */
  snapshot(now) {
    this.tick(now);
    return {
      baseMs: this.baseMs,
      incrementMs: this.incrementMs,
      times: [...this.times],
      moves: [...this.moves],
      active: this.active,
      flagged: this.flagged
    };
  }

  static restore(data) {
    const clock = new ChessClock();
    const valid = data && Array.isArray(data.times) && data.times.length === 2 && data.times.every((t) => Number.isFinite(t) && t >= 0) &&
      Number.isFinite(data.baseMs) && data.baseMs > 0 && Number.isFinite(data.incrementMs) && data.incrementMs >= 0;
    if (!valid) return null;
    clock.baseMs = data.baseMs;
    clock.incrementMs = data.incrementMs;
    clock.times = [...data.times];
    clock.moves = Array.isArray(data.moves) ? data.moves.map((n) => Math.max(0, n | 0)).slice(0, 2) : [0, 0];
    clock.active = data.active === 0 || data.active === 1 ? data.active : null;
    clock.flagged = data.flagged === 0 || data.flagged === 1 ? data.flagged : null;
    clock.running = false;
    return clock;
  }
}

/** "5+3", "10 min + 5 s" style label of a clock. */
export const controlLabel = (minutes, increment) => minutes + '+' + increment;
