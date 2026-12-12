# Nonogram — technical specification

> Nonogram · v1.0.0

## Files

| File | Role |
| --- | --- |
| `src/core.js` | Clues, the line solver (`solveLine`, `solveLogic`), the picture generator, line states, wrong marks, hints, mark encoding |
| `src/app.js` | Board and clues, strokes (press, drag along a line, release), tools, auto-cross, undo, timer, sounds, storage |
| `src/template.html` | HUD, board, tools and actions, panels |
| `src/styles.css` | Clue grid sized by `--n` and `--clue`, cell marks, 5-cell guides, the solved look |
| `tests/core.test.mjs` | Clues, the line solver against brute force, generated puzzles, solving, wrong marks, hints, encoding |
| `tests/e2e.test.mjs` | Real browsers: sizes, a dragged stroke and undo, crosses, reload, solving, a hint |

## Model

- Sizes: `easy` 5, `medium` 8, `hard` 10, `expert` 12. Cells are `FILL` (1) or empty (0) in a solution; a
  player's marks are `EMPTY` (0), `FILL` (1) or `CROSS` (2).
- **Line solver.** `solveLine(runs, known)` walks every placement of the runs that fits the known cells
  (filled, empty or unknown) and keeps the cells all placements agree on; `null` if none fits. It stops early
  once every unknown cell has seen both values.
- **Puzzle solver.** `solveLogic(size, rows, cols, start?)` applies `solveLine` to rows and columns until nothing
  changes. If it fills the whole grid, the solution is unique and reachable without guessing.
- **Generator.** `generatePuzzle(level, seed)`: noise (52 % filled) from `createRng(seed)`, smoothed once by a
  3×3 majority, mirrored in 40 % of cases; pictures outside 38–72 % filled are drawn again. While logic gets
  stuck, one cell it could not decide is flipped and the clues are made again (at most 3 × size flips, then a
  new picture). About 0.2–0.5 ms a puzzle.
- **Hint.** A wrong mark first (it is cleared); else a cell `solveLogic` proves from the player's marks; else any
  cell still missing.

## Input (app.js)

A press starts a stroke: its value is the tool's mark, or empty if the cell already has it (right button: the
cross). Dragging fixes the stroke to the first direction moved (row or column) and covers every cell from the
start to the pointer. A filling stroke only changes empty cells; a clearing stroke only cells marked like the
first. The stroke shows live and becomes one undo step on release, with any automatic crosses.

## Storage

| Key | Content |
| --- | --- |
| `games.nonogram.save` | `{ version: 1, active, level, seed, marks: "0120…", elapsed, hints, solved }` — the puzzle is rebuilt from level and seed |
| `games.nonogram.settings` | `{ level, tool, autoCross, mistakes, sound }` |
| `games.nonogram.best` | `{ easy, medium, hard, expert }`: best times in ms, puzzles without hints |

## Tests

```sh
npm run test -- nonogram
```

## Limits

- Pictures are abstract shapes, not drawings of things.
- Undo history is not saved: after a reload it starts empty.
