# Orbs — technical specification

## Files

| File | Role |
| --- | --- |
| `src/core.js` | Board, lines, allowed swaps, cascades, scoring, the end, the colour sequence, save format |
| `src/app.js` | Orb buttons and their animation, tap, drag and keyboard input, hint, dialogs, sounds, storage |
| `src/template.html` | Orb artwork (SVG symbols), HUD, board, actions, panels |
| `src/styles.css` | Orb colours, board, movement, pop and shake animations, floating points |
| `tests/core.test.mjs` | New boards, colour spread, lines, refused and allowed swaps, scoring, chains, the end, random play, save |
| `tests/e2e.test.mjs` | Real browsers: a refused swap, an allowed swap, hint, drag, reload |

## Model

- The board is an `Int8Array(64)` of colours (index `row * 8 + col`, row 0 at the top) and an `Int32Array(64)`
  of orb ids: every orb keeps its id while it moves, so the page can move its element instead of redrawing.
- **Colours** come from `colorAt(seed, n, colors)`, a hash of the seed and the draw number. A save keeps only
  the seed and the number of draws, and the orbs that fall in after a reload are the same as before it.
- **New board:** filled in order, redrawing any orb that would complete a line with the two to its left or above;
  if the board has no allowed swap, it is filled again.
- **Allowed swap:** neighbours of different colours whose exchange puts one of them in a line (checked only
  through those two cells). `validMoves()` lists them all; the game is over when it is empty.
- **swap():** exchanges, then repeats: find all lines (`findLines`), score them (`5 × n(n − 1) / 2` each, times the
  wave number), remove their cells, let each column fall and fill the top from the sequence. It returns the
  waves (cells cleared, board and ids after the fall, ids of new orbs) for the page to animate.

## Animation

Each orb is a `<button>` placed with `transform: translate(col × 100%, row × 100%)` from CSS custom properties,
with a transition. A swap moves two orbs; a wave adds the `pop` class to the cleared orbs, removes them, creates
the new orbs above the board (as many rows up as fall into their column), lays them out, then sets every orb's
target cell so all fall together.

## Storage

| Key | Content |
| --- | --- |
| `games.orbs.save` | `{ version: 1, active, hints, game: { seed, colors, board, drawn, score, moves, lines, best, over } }` |
| `games.orbs.settings` | `{ colors, sound, symbols, count }` |
| `games.orbs.best` | `{ 5: score, 6: score, 7: score }` |
