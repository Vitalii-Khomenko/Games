# Chess Clock — technical specification

## Files

| File | Role |
| --- | --- |
| `src/core.js` | `ChessClock` (pure, time passed in), presets, limits, setup parsing |
| `src/app.js` | Setup and clock screens, `requestAnimationFrame` loop, input, sound, vibration, Wake Lock, full screen, storage |
| `tests/core.test.mjs` | Clock logic: start, switch, increment, pause, flag, low time, snapshot / restore, parsing |
| `tests/e2e.test.mjs` | Real browsers: preset, start, tap, switch, pause, resume after reload |

## Clock model

- `new ChessClock({ minutes, increment })` keeps `times[2]` (ms left), `moves[2]`, `active`, `running`,
  `started`, `over`, `flagged`. All methods take `now` (ms from `performance.now()`), so tests run without timers.
- `tap(player, now)`: before the start, the tapped player's clock starts (`'start'`); the running player's tap
  ends the move, adds the increment and starts the other clock (`'switch'`); other taps are `'ignored'`; a tap
  after time ran out returns `'flag'`.
- `tick(now)` charges elapsed time to the running side and returns the flagged player, if any. No increment
  is added after a flag.
- `isLow(player)`: under 10 s (`LOW_TIME_MS`).
- `snapshot(now)` / `ChessClock.restore(data)`: plain JSON; a restored clock is always paused and invalid data
  returns `null`.

## Interface

- Player 1 is the bottom half (`#side0`), Player 2 the top half (`#side1`), turned 180° in face-to-face mode.
- Input on `pointerdown` for instant response; the click that follows is suppressed; keyboard clicks still work.
- The loop runs only while the clock runs and redraws at display rate. Sounds (`SOUNDS` in `app.js`, played by the
  shared `playTones()`, on by default): start, switch click, a tick per second in the last 10 s, low-time
  warning, flag alarm, pause, resume, reset. Vibration on switch and flag.
- Wake Lock is requested while running and released on pause; it is re-requested when the page becomes visible.

## Storage

| Key | Content |
| --- | --- |
| `games.chess-timer.save` | `{ active, clock: snapshot }` — written on every switch, pause and on `pagehide` |
| `games.chess-timer.settings` | `{ minutes, increment, faceToFace, vibrate, sound, wake, soundDefault }` (`soundDefault: 2` marks the 2.1 sound-on migration) |
