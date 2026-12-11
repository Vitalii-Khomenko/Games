# Changelog — Sudoku

## 3.1.0 — 2026-12-11

### Added
- Sounds, with a *Sounds* switch in Options (on by default): placing a digit, a wrong digit, notes, erase,
  undo, hint, Check, a chime for a finished row, column or box (only while mistakes are shown), and a jingle
  for the solved puzzle.
- `games.sudoku.settings` gains `sound` (missing means on).

## 3.0.0 — 2026-12-10

Rewritten for the Games collection (previously the `Sudoku-2.0` repository).

### Added
- Generator with a uniqueness check: every puzzle has exactly one solution (before, random cells were removed
  and a puzzle could have several solutions while only one was accepted).
- Four levels (new: Expert), symmetric layouts, singles-only guarantee for Easy and Medium.
- Full 9-candidate notes (before: two notes per cell), notes cleared automatically, undo for every change.
- Hint, Check, mistakes counter, best times, keypad counts, same-digit highlight, keyboard play.
- Automatic save and restore, Neon Grid design, light and dark themes, phone layout, tests.

### Removed
- Russian, Ukrainian and German interface texts: English only.
- The developer integrity check that could block the game.
- The note font-size setting (notes now scale with the cell).

## 2.0 — 2025-04-17 / 2026-04-23
- Multilingual interface, three levels, two notes per cell with three font sizes, check with colours.
