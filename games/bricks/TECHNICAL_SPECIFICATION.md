# Bricks — technical specification

## Files

| File | Role |
| --- | --- |
| `src/core.js` | Field, paddle, balls, bricks, collisions, power-ups, levels (classic and generated), scoring, save format |
| `src/app.js` | Canvas drawing, the animation loop, input (mouse, touch, keys), overlay cards, sounds, storage |
| `src/template.html` | HUD, canvas, touch strip, overlay card, actions, panels |
| `src/styles.css` | Field colours per theme (read by the script), touch strip, overlay, power-up legend |
| `tests/core.test.mjs` | Layouts, serve and launch, walls, paddle angles, brick strength and steel, side hits, lives, power-ups, level clear, a long run, save; random levels (shape, symmetry, steel apart, harder later, clearable, save) |
| `tests/e2e.test.mjs` | Real browsers: start, keys and mouse, launch, a lost ball, pause and reload, clearing a level, the random set, the touch strip |

## Model

- The field is 480 × 640 units; time is in milliseconds. Bricks sit in 12 columns of 36 × 16 with a gap of 2,
  from y = 64. The paddle's top edge is at y = 596; the ball's radius is 7.
- `world`: `{ seed, set: classic | random, mode, powerups, level, bricks (Int8Array of strength left; −1 steel), kinds (starting
  strength), lives, score, paddle { x, w }, balls [{ x, y, vx, vy, stuck }], drops, effects { wide, slow }, hits,
  state: serve | play | levelDone | over | won }`.
- **step(world, dt)** moves every ball in sub-steps of at most 3 units, so it never passes through a brick.
  Walls reflect; the paddle reflects only a falling ball that reaches its top edge, at an angle of
  `offset × 60°` from straight up, where `offset` is −1…1 across the paddle. A ball touching a brick is pushed
  out along the contact normal and reflected on that axis (one brick per sub-step). The step returns events
  (wall, paddle, brick, break, steel, power, lost, level, won, over) for sounds and messages.
- **Speed:** `0.34 + 0.022 × level` units/ms, up to 24% faster over a rally of 40 paddle hits, at most 0.62,
  times the mode's factor (0.85, 1, 1.18). The slow capsule multiplies it by 0.7.
- **Power-ups:** whether a brick drops one, and which, is a hash of the seed, the level and the brick, so it is
  the same after a reload. Capsules fall at 0.13 units/ms and are caught by touching the paddle.
- Losing the last ball costs a life and brings a new ball on the paddle; clearing the last breakable brick
  ends the level (`levelDone`, or `won` after level 8) with a bonus of 500 × the level.

## Level sets

| Set | Levels | Layout |
| --- | --- | --- |
| `classic` | 8 | `LEVELS`, written by hand; the last one wins the game |
| `random` | 999 (no end in practice) | `randomLevel(seed, level)` |

`randomLevel` seeds `createRng` with the game's seed and the level, so a level is the same after a reload or a
retry. It picks one of eight shapes (a rule on the left six columns, mirrored to the right) and 5–9 rows
(more from level 5 and 9). Strength: a brick is 2 with probability `0.15 + 0.45 h`, and then 3 with
`0.15 + 0.4 h`, where `h = min(1, level / 12)`. Steel, from the second level on: up to `1 + 3 h` mirrored
pairs, never in the centre columns, and never next to other steel, not even at a corner; so steel can never
close a brick in. A layout with fewer than 16 bricks is drawn again (eight tries, then a plain block).

## Drawing and input (app.js)

`requestAnimationFrame` steps the world (at most 34 ms a frame) and redraws the canvas, sized to its element
times the device pixel ratio. Colours are CSS custom properties of the canvas, read again when the theme
changes. The mouse steers by moving and launches on press; a finger steers anywhere on the field and launches
with a tap (a touch that did not move). Keys move the paddle at 0.62 units/ms.

**Touch strip.** `#pad` sits under the canvas inside the frame, exactly as wide as the field, so a finger's x
maps straight to the paddle's x and the finger stays below the paddle. It takes the same pointer handlers as
the canvas (`bindSteering`). `#padGrip` marks the paddle's place and width. Its height is
`clamp(56px, 9svh, 84px)`; while it is shown (`body.with-pad`), the field's width is reduced by the strip's
height × 0.75 so the page still fits the viewport. On by default where `(pointer: coarse)` matches.

## Storage

| Key | Content |
| --- | --- |
| `games.bricks.save` | `{ version: 1, active, world: { seed, set, mode, powerups, level, bricks, lives, score, state } }` (a save without `set`, from 1.0, is a classic game) (saved at a serve, a pause, a lost ball, a level end and when the page closes; a restored game waits with the ball on the paddle) |
| `games.bricks.settings` | `{ mode, set, level, powerups, sound, trail, sparks, pad }` |
| `games.bricks.best` | `{ score, reached (highest unlocked level, 0–7), wins, random: { score, level (most random levels cleared in one game) } }` |
