# Changelog — Chess Clock

## 2.1.0 — 2026-12-11

### Changed
- Sounds are on by default and richer: a two-part click when a player ends the move, a tick every second in
  the last ten seconds, a low-time warning, a three-tone flag alarm, and tones for pause, resume and reset.
- Saved settings: `games.chess-timer.settings` gains `soundDefault: 2`. A stored setting without it is switched
  to sound on once, because until now "off" was only the default.

## 2.0.0 — 2026-12-10

Rebuilt for the Games collection (previously the `Chess-Timer` repository).

### Added
- 12 presets, custom time and increment with validation, Neon Grid design in light and dark.
- Saved state: a paused or running game survives a reload (*Resume*).
- Sound and vibration options, Wake Lock, full screen, move counters, tenths of a second under 20 s.
- Keyboard: `Space` ends the move, `P`/`Esc` pause.
- Clock logic in a pure, unit-tested module; end-to-end tests in Chromium and Firefox.

### Kept
- The original rule that tapping a side before the start starts that player's clock.
- Face-to-face layout, low-time warning in the last 10 seconds, "Time up" on a flag.

## 1.0 — 2026-02-15
- First version: two timers, increment, face-to-face mode, pause, reset, new game.
