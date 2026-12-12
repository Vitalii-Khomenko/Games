# Fifteen — technical specification

> Fifteen · v1.0.0

## Files

| File | Role |
| --- | --- |
| `src/core.js` | The board, solvability, seeded shuffles, multi-slides, arrow targets, save checks |
| `src/app.js` | Tile buttons and their motion, taps and keys, Show goal, timer, records, sounds, storage |
| `src/template.html` | HUD, board, actions, panels |
| `src/styles.css` | Board sizing, tile placement by `--r` / `--c`, row colours per theme, the goal overlay |
| `tests/core.test.mjs` | Solved boards, solvability, shuffles, slides, arrows, save checks |
| `tests/e2e.test.mjs` | Real browsers: slides, a blocked tap, reload, Show goal, the winning slide |

## Model

- A board is an array of tile numbers by cell, row by row; `0` is the gap.
- **Solvable** (`isSolvable`): with an odd width, the number of inversions (pairs out of order, gap left out)
  is even; with an even width, inversions plus the gap's row counted from the bottom (1-based) is odd.
- **Shuffle** (`shuffleBoard(size, seed)`): a Fisher–Yates shuffle from `createRng(seed)`; if it cannot be
  solved, the first two tiles swap (this flips the parity). Boards that are solved or nearly so (Manhattan
  distance below 2 × size) are drawn again.
- **Slide** (`slide(tiles, index)`): if the cell shares a row or column with the gap, every tile from the gap
  to it moves one step towards the gap; the moves count is the number of tiles moved.

## Storage

| Key | Content |
| --- | --- |
| `games.fifteen.save` | `{ version: 1, active, size, seed, tiles: [n…], moves, elapsed, solved }` (checked to be a solvable permutation when read) |
| `games.fifteen.settings` | `{ size, colors, sound }` |
| `games.fifteen.best` | `{ small, classic, large }`, each `{ time (ms), moves }` |

## Tests

```sh
npm run test -- fifteen
```

## Limits

- No solver or hints: the classic puzzle is about finding the way yourself.
