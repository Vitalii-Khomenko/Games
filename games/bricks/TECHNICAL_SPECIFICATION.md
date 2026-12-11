# Bricks — technical specification

## Files

| File | Role |
| --- | --- |
| `src/core.js` | Field, paddle, balls, bricks, collisions, power-ups, levels, scoring, save format |
| `src/app.js` | Canvas drawing, the animation loop, input (mouse, touch, keys), overlay cards, sounds, storage |
| `src/template.html` | HUD, canvas, overlay card, actions, panels |
| `src/styles.css` | Field colours per theme (read by the script), overlay, power-up legend |
| `tests/core.test.mjs` | Layouts, serve and launch, walls, paddle angles, brick strength and steel, side hits, lives, power-ups, level clear, a long run, save |
| `tests/e2e.test.mjs` | Real browsers: start, keys and mouse, launch, a lost ball, pause and reload, clearing a level |

## Model

- The field is 480 × 640 units; time is in milliseconds. Bricks sit in 12 columns of 36 × 16 with a gap of 2,
  from y = 64. The paddle's top edge is at y = 596; the ball's radius is 7.
- `world`: `{ seed, mode, powerups, level, bricks (Int8Array of strength left; −1 steel), kinds (starting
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

## Drawing and input (app.js)

`requestAnimationFrame` steps the world (at most 34 ms a frame) and redraws the canvas, sized to its element
times the device pixel ratio. Colours are CSS custom properties of the canvas, read again when the theme
changes. The mouse steers by moving and launches on press; a finger steers anywhere on the field and launches
with a tap (a touch that did not move). Keys move the paddle at 0.62 units/ms.

## Storage

| Key | Content |
| --- | --- |
| `games.bricks.save` | `{ version: 1, active, world: { seed, mode, powerups, level, bricks, lives, score, state } }` (saved at a serve, a pause, a lost ball, a level end and when the page closes; a restored game waits with the ball on the paddle) |
| `games.bricks.settings` | `{ mode, level, powerups, sound, trail, sparks }` |
| `games.bricks.best` | `{ score, reached (highest unlocked level, 0–7), wins }` |
