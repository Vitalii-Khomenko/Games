# Changelog — Crossnumber

## 3.1.0 — 2026-12-11

### Added
- Sounds, with a new Options panel and a *Sounds* switch (on by default): placing a digit, a chime when a row
  or column hits its target, a buzz when a sum goes over, erase, undo, hint, Check, and a jingle when solved.
- New storage key `games.crossnumber.settings` = `{ sound }`.

## 3.0.0 — 2026-12-10

Rewritten for the Games collection (previously the `Cross-number-2.0` repository).

### Added
- Unique puzzles: before, a puzzle could have several solutions but only one was accepted, so correct
  answers could be marked wrong.
- Expert level (6×6), more open cells per level, live sums with states, Hint, Check, undo, timer, best times.
- Keypad and keyboard play, automatic save and restore, Neon Grid design, light and dark themes, tests.

### Removed
- Russian, Ukrainian and German interface texts: English only.
- The developer attribution integrity check.

## 2.0 — 2025-04-17 / 2026-04-23
- Three sizes (3×3–5×5), four interface languages, check with colours.
