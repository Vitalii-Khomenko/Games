# Blockfall — technical specification

## Files

| File | Role |
| --- | --- |
| `src/core.js` | Well, pieces and turns, the piece sequence, line clears, scoring, levels, hold, save format |
| `src/app.js` | The animation loop (gravity, lock delay, row flash), input (keys, pad, gestures), overlays, sounds, storage |
| `src/template.html` | HUD, well, Hold/Next tray, overlay card, touch pad, panels |
| `src/styles.css` | Well, block colours (per theme), shadow and flash, tray, overlay, pad |
| `tests/core.test.mjs` | Levels, bags, spawning, walls and kicks, drops and scores, level quotas, garbage, game over, hold, save |
| `tests/e2e.test.mjs` | Real browsers: start, keys, pad, hold, pause and reload, clearing a level, a full well |

## Model

- The well is an `Int8Array` of 10 × 22: two hidden rows above the 20 visible ones. Values: 0 empty, 1–7 the
  piece types (I, O, T, S, Z, J, L), 8 junk.
- A piece is `{ type, rot, x, y }`. Its cells come from the spawn shape turned clockwise in its box (4 for I,
  2 for O, 3 for the others). A turn that does not fit tries a short list of shifts (sideways, up one, two
  sideways, down one) and takes the first that fits; O does not turn.
- **Sequence:** the n-th piece is `pieceAt(seed, n)`: bag `n / 7` is the seven types shuffled with a generator
  seeded from the game seed and the bag number. The game only stores the seed and how many pieces were drawn.
- **Levels:** `LEVELS[i] = { pieces, ms, garbage }`. `placed` counts the pieces locked in the level; when it
  reaches `pieces` the level is done (`levelDone`, or `won` after level 5) and the bonus is added.
  `startLevel()` empties the well, adds the junk rows (one gap each, seeded by seed and level) and spawns.
  The Next preview never shows more pieces than the level still has.
- **Spawning:** the piece appears in the middle, its top row on the first visible row (one row higher if that
  does not fit). If it still does not fit, or a piece locks entirely in the hidden rows, the game is over.
- **Hold:** once per piece. With the hold empty, the next piece from the sequence comes in (not allowed for the
  last piece of a level); otherwise the held piece swaps in at the top.
- `serialize()` stores the board as a string of digits; `deserialize()` checks every field and that the piece
  fits, else the save is ignored.

## Timing (app.js)

`requestAnimationFrame` drives the game; elapsed time is capped at 100 ms a frame. The piece falls one row per
`LEVELS[level].ms` (40 ms while soft-dropping). On the stack it locks after 500 ms; a move or turn there restarts
that time, at most 15 times per piece. Full rows flash for 220 ms before the board shows the result (the board
with the piece is drawn from a copy taken before `lock()`). Nothing moves while a dialog is open or the page is
hidden (it pauses).

## Input

- Keys: arrows, `X`/`Z`, `Space`, `C`/`Shift`, `P`/`Esc`, `Enter` for the card's button. Left and right repeat
  after 170 ms every 50 ms (the browser's own key repeat is ignored); `↓` sets soft drop while held. Keys are
  ignored in form fields, segmented controls and dialogs.
- Pad buttons act on `pointerdown`, repeat while held (moves and soft drop) and never take the focus, so the
  keyboard stays with the game; a click without a pointer (keyboard, assistive technology) acts once.
- Gestures on the well (can be turned off): a short tap turns right, a drag moves one column per cell width and
  falls one row per cell height, a quick flick down drops.

## Storage

| Key | Content |
| --- | --- |
| `games.blockfall.save` | `{ version: 1, active, game: serialize(game) }` |
| `games.blockfall.settings` | `{ level (start level), sound, shadow, gestures }` |
| `games.blockfall.best` | `{ score, reached (highest unlocked level, 0–4), wins }` |
