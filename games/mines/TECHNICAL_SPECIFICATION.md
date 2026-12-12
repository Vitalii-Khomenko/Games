# Mines — technical specification

> Mines · v1.0.0

## Files

| File | Role |
| --- | --- |
| `src/core.js` | Levels, mine placement, numbers, flood opening, chords, flags, the solver (`deduce`, `solvable`), No-guessing generation, hints, save format |
| `src/app.js` | Board buttons, long press and right-click, Flag mode, keyboard, timer, dialogs, sounds, storage |
| `src/template.html` | HUD, board, actions, panels, the flag and mine symbols |
| `src/styles.css` | Board sizing, cell states, number colours per theme, the flag and mine art |
| `tests/core.test.mjs` | Placement, numbers, solver soundness, No-guessing boards, chords, flags, win and loss, hints, save |
| `tests/e2e.test.mjs` | Real browsers: first tap, flags, reload, clearing the field, a mine and Take back, levels |

## Model

- Levels: `easy` 9×9 / 10, `medium` 10×14 / 24, `hard` 12×18 / 45 (columns × rows / mines).
- A game: `{ level, seed, noGuess, first, mines, nums, open, flags, state: ready | play | won | lost, boom }`.
  `mines`, `open` and `flags` are `Uint8Array`s, one entry per cell; `nums` is the number on each cell.
- **Placement.** The first `reveal` lays the mines: `placeMines(level, seed, first)` shuffles every cell except
  `first` and its neighbours with `createRng(seed)` and takes the first *mines* of them.
- **No guessing.** `layMines` tries seeds `seed + k × 0x9e3779b9` (k = 0, 1, …, at most 400) and keeps the first
  layout that `solvable` clears. Measured: about 1 try on 9×9, 2 on 10×14 and 9 on 12×18 (about 5 ms a try).
- **Solver.** `deduce(level, nums, open, known)` returns cells proven safe or mined from what is in view:
  1. a number whose mines are all known → its other unknown neighbours are safe; as many unknown neighbours as
     mines still to find → all are mines;
  2. subset rule: if the unknowns of number A are all among those of a nearby number B, B's other unknowns hold
     `B.need − A.need` mines (0 → safe; as many as cells → mines);
  3. mine count: all mines known → every unknown is safe; as many unknowns as mines left → all mines.
  `solvable` repeats it from the first tap until the field is cleared (true) or nothing follows (false).
- **Hints** run the same solver on the player's view. Order: a wrong flag, a safe cell, a mine without a flag.
- A flood opens through cells with 0 and removes wrong flags it passes over. Winning flags every mine.

## Input (app.js)

A touch held for 380 ms on a closed cell flags it (the click that follows is ignored); a right-click flags; a
tap in *Flag mode* flags. A tap on an open number opens its neighbours if its flags match it.

## Storage

| Key | Content |
| --- | --- |
| `games.mines.save` | `{ version: 1, active, game: { level, seed, noGuess, first, open: "0101…", flags: "…", state, boom }, elapsed, hints, assisted, undo: { open, flags } \| null }` — the mines are rebuilt from `seed` and `first`. `active` is true while playing, and after a mine while the move can still be taken back. |
| `games.mines.settings` | `{ level, noGuess, sound, vibrate }` |
| `games.mines.best` | `{ easy, medium, hard }`: best times in ms, only for games without hints or a take-back |

## Tests

```sh
npm run test -- mines
```

## Limits

- The solver does not try whole-board case analysis, so No guessing skips a few boards a stronger solver
  could clear; the boards it keeps are always fair.
- Without No guessing, some boards need a guess (as in the classic game).
