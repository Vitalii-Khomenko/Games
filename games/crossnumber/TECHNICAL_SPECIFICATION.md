# Crossnumber — technical specification

## Files

| File | Role |
| --- | --- |
| `src/core.js` | Levels, line sums, solution counter, generator, evaluation |
| `src/app.js` | Board with sum cells, keypad, history, hints, timer, best times, sounds, persistence |
| `tests/core.test.mjs` | Uniqueness and open-cell targets for 100 puzzles, ambiguity detection, evaluation states |
| `tests/e2e.test.mjs` | Real browsers: level switch, live sums, solving a puzzle |

## Generator

1. A random solution grid of digits 1–9 (seeded RNG) and its row and column sums.
2. Cells are opened in random order; an opening is kept only while `countSolutions` still finds exactly one
   completion. `countSolutions` is a backtracking search that fills the most constrained cell first and prunes
   with the lower and upper bounds of each row and column sum.
3. Up to 40 attempts; the grid with the most open cells up to the level's target wins.

| Level | Size | Open cells | Measured (200 puzzles each) |
| --- | --- | --- | --- |
| Easy | 3×3 | 5 | 5 |
| Medium | 4×4 | 8 | 8 |
| Hard | 5×5 | 12 | 12 |
| Expert | 6×6 | 16 | 16 (rarely 15) |

Each puzzle takes under 1 ms.

## Evaluation

`evaluate(puzzle, entries)` returns per row and column `{ sum, target, complete, state }`, where state is
`open` (incomplete and not over), `over` (already above the target), `bad` (complete and wrong) or `ok`, plus
`solved` and the number of open cells. `wrongCells` lists entries that differ from the solution (used by
Check); with a unique solution this is the same as "cannot be part of any solution".

## Storage

| Key | Content |
| --- | --- |
| `games.crossnumber.save` | `{ active, level, seed, entries, hints, elapsed, solved }` |
| `games.crossnumber.best` | `{ easy: ms, … }` |
| `games.crossnumber.settings` | `{ sound }` |
