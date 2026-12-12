# Kakuro — technical specification

> Kakuro · v1.0.0

## Files

| File | Role |
| --- | --- |
| `src/core.js` | Sum combinations, layouts, runs, the solution counter, the generator, run states, clashes |
| `src/app.js` | Grid, keypad, notes, the combinations line, hints, undo, timer, records, sounds, storage |
| `src/template.html` | HUD, grid, combinations line, keypad, actions, panels |
| `src/styles.css` | Clue cells with the diagonal, white cells, notes, run highlight |
| `tests/core.test.mjs` | Combinations, runs, the solver, generated puzzles (unique), play helpers |
| `tests/e2e.test.mjs` | Real browsers: digits, a clash, undo, notes, reload, a hint, solving, Hard |

## Model

- A puzzle is a square grid (`size` 6, 8 or 10) whose row 0 and column 0 are blocks. `open[i]` marks white
  cells. `findRuns` lists the runs `{ dir, clue, cells }`; `sums[r]` is run `r`'s clue.
- **Combinations.** `combos(length, sum)` lists the sets of different digits as bit masks (bit d = digit d),
  cached. `runCombos` keeps those that contain the digits already placed.
- **Layout.** Random blocks with 180° symmetry; white cells that would be in a run of one are closed (in
  pairs) until none is left; runs longer than 9, layouts under 55 % white or not connected are drawn again.
- **Solution counter.** `countSolutions(size, runs, sums, fixed, limit, budget)` backtracks on the cell with
  the fewest candidates. A cell's candidates are the digits in some combination of each of its runs that fits
  the remaining sum and avoids the digits already used. It stops at `limit` solutions; past `budget` steps it
  reports `limit`, so a puzzle it cannot settle quickly is never taken as unique.
- **Generator.** For a layout: a random fill (extreme digits weighted first, since their sums have fewer
  combinations), sums from it, then the solution count. While two solutions exist, our digit is given in a
  cell where the two differ (that rules one out); then every given that is not needed is dropped again. Up to
  six fills are tried and the one with the fewest givens kept (zero ends the search). The same level and seed
  always give the same puzzle; Hard takes about 0.1–0.5 s.

## Storage

| Key | Content |
| --- | --- |
| `games.kakuro.save` | `{ version: 1, active, level, seed, entries: [digit or 0], notes: [bit mask], hints, hinted: [cells], elapsed, solved }` — the puzzle is generated again from `level` and `seed` |
| `games.kakuro.settings` | `{ level, combos, mistakes, sound }` |
| `games.kakuro.best` | `{ easy, medium, hard }`: best time in ms, games without hints |

## Tests

```sh
npm run test -- kakuro
```

## Limits

- Puzzles may give a few digits (about 10 % of the cells on Hard): hand-made Kakuro needs none, but a generator
  that always reached zero would be far slower.
