# Sudoku — technical specification

## Files

| File | Role |
| --- | --- |
| `src/core.js` | Units and peers, candidate bitmasks, solution counter, singles solver, generator, checks, notes |
| `src/app.js` | Board, keypad, notes, history, hints, timer, best times, settings, sounds, persistence |
| `tests/core.test.mjs` | Validity, uniqueness, symmetry, clue counts, seeding, conflicts, notes |
| `tests/e2e.test.mjs` | Real browsers: mistakes, undo, notes, reload, solving a whole puzzle |

## Generator

1. A full solution is built by randomised backtracking with a seeded RNG (`createRng`, mulberry32).
2. Cells are removed in symmetric pairs (cell *i* and 80 − *i*) in random order; a removal is kept only if
   `countSolutions(grid, 2)` still finds exactly one solution, and for Easy and Medium only if the grid is
   still solvable with naked and hidden singles.
3. Up to 12 attempts; the grid closest to the level's clue target wins.

| Level | Clue target | Technique limit | Measured clues |
| --- | --- | --- | --- |
| Easy | 38 | singles | 37–38 |
| Medium | 32 | singles | 31–32 |
| Hard | 27 | none | 26–28 |
| Expert | 24 | none | 24–26 |

Generation takes 2–25 ms. The solver uses bitmask candidates and the minimum-remaining-values heuristic.

## State

- `values[81]` (0 = empty), `notes[81]` (bitmask of digits 1–9), `mistakes`, `hints` (cells filled by hints),
  `history` (batches of cell changes, so a digit and the notes it cleared undo together).
- A puzzle is identified by its level and seed (`seedCode` shows it as a short code).

## Storage

| Key | Content |
| --- | --- |
| `games.sudoku.save` | `{ active, level, seed, values, notes, mistakes, hints, elapsed, solved }` |
| `games.sudoku.settings` | `{ level, showMistakes, highlightSame, autoNotes, sound }` |
| `games.sudoku.best` | `{ easy: ms, medium: ms, … }` |

The puzzle is regenerated from level and seed on load; saved values are checked against it.
