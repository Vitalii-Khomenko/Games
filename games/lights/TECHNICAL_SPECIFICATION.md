# Lights — technical specification

> Lights · v1.0.0

## Files

| File | Role |
| --- | --- |
| `src/core.js` | Patterns, presses, the GF(2) solver, par, the generator, stars, save checks |
| `src/app.js` | Lamp buttons, press preview, undo, restart, hints, timer, records, sounds, storage |
| `src/template.html` | HUD, board, actions, panels |
| `src/styles.css` | Lamps (on, off, preview, hint) per theme, pattern icons |
| `tests/core.test.mjs` | Presses, the solver against brute force, unsolvable boards, generated boards, stars |
| `tests/e2e.test.mjs` | Real browsers: a press and undo, reload, a hint, solving at par, Cross and 7×7 |

## Model

- A board is an array of 0/1 by cell. `press` flips the cells of the pattern around a cell.
- **Solver.** Over GF(2) a board `b` is solved by a set of presses `x` with `A·x = b`, where column `j` of `A`
  holds the cells a press on `j` flips. `solve` reduces `[A | b]` by Gaussian elimination; a row `0 = 1` means
  no solution. Free columns (the null space: 4 on 4×4 Plus, 2 on 5×5 Plus, 0 on 6×6 and 7×7 Plus) are tried in
  every combination (at most 2¹²), and the combination with the fewest presses is returned. Its size is the
  par.
- **Generator.** `generate(level, pattern, seed)` presses about a third of the cells (distinct, from
  `createRng(seed)`) on a dark board, so the result is always solvable; it is drawn again if it is dark or its
  par is below half the presses.
- **Stars.** 3 at par; 2 within `par + max(3, ⌈par / 4⌉)`; else 1.

## Storage

| Key | Content |
| --- | --- |
| `games.lights.save` | `{ version: 1, active, level, pattern, seed, start, lights, history: [cells], hints, elapsed, solved }` — checked: the history must lead from `start` to `lights`, and `start` must be solvable |
| `games.lights.settings` | `{ level, pattern, preview, sound }` |
| `games.lights.best` | `{ atPar, times: { "<level>-<pattern>": ms } }`, only games without hints |

## Tests

```sh
npm run test -- lights
```

## Limits

- The shortest-solution search tries every null-space combination; that is at most 2¹² here, but would grow
  for boards with a larger null space (for example 9×9 Plus has 8 free cells: still fine).
