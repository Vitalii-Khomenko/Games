# Merge — technical specification

> Merge · v1.0.0

## Files

| File | Role |
| --- | --- |
| `src/core.js` | Boards, the move (slide and merge), seeded new tiles, the end test, save format |
| `src/app.js` | Tile elements and their animation, keys, swipes, arrow buttons, undo, records, dialogs, sounds, storage |
| `src/template.html` | HUD, board (cells and tiles), arrow buttons, actions, panels |
| `src/styles.css` | Board sizing, tile placement by `--r` / `--c`, tile colours per theme, motion |
| `tests/core.test.mjs` | New games, slides and merges, no-op moves, seeded tiles, immutability, the end, long games, save |
| `tests/e2e.test.mjs` | Real browsers: keys and swipes, undo, reload, reaching the goal, game over |

## Model

- A game: `{ board, seed, tiles: [{ id, value, r, c }], score, moves, spawns, nextId, undos, reached, over }`.
- **Move.** `move(state, dir)` returns a new state; the old one is not changed (undo keeps it). For each line
  across the direction of travel, tiles are taken from the far edge backwards: a tile equal to the last placed
  one (that has not merged yet) merges into it; otherwise it takes the next free slot. Returns
  `{ state, moved, gained, merges: [{ id, into, value }], removed, spawned }` for the animation.
- **New tiles.** `spawn` seeds `createRng` with a hash of the game's seed and `spawns` (the count of tiles placed
  so far): the empty cell and the value (2 with 90 %, else 4) are fixed by the game, not by when you play.
  Undo restores `spawns` too, so the same move after an undo brings the same tile.
- **End.** `canMove`: an empty cell, or two equal neighbours in a row or column.
- Goals: 128 on 3×3, 2048 on 4×4, 4096 on 5×5. `reached` records that the goal dialog was shown.

## Drawing (app.js)

Each tile is an absolutely placed element moved by `transform: translate(c × (100 % + gap), r × (100 % + gap))`
with a 110 ms transition. On a move, merged tiles slide onto their partner and are removed after the slide;
the partner then shows its new value with a bump; the new tile pops in. Restore and undo redraw without motion.

## Storage

| Key | Content |
| --- | --- |
| `games.merge.save` | `{ version: 1, active, game: { board, seed, tiles: [[value, r, c]…], score, moves, spawns, undos, reached }, history: [up to 2 earlier games] }` |
| `games.merge.settings` | `{ board, pad, sound, vibrate }` |
| `games.merge.best` | `{ small, classic, large }`, each `{ score, tile }` |

## Tests

```sh
npm run test -- merge
```

## Limits

- Two undos per game, by design.
