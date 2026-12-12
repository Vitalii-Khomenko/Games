# Snake — technical specification

> Snake · v1.0.0

## Files

| File | Role |
| --- | --- |
| `src/core.js` | Mazes, the game state, turns, ticks (moving, eating, crashing, golden apples, levels), save checks |
| `src/app.js` | Canvas drawing, the frame loop, overlay screens, swipes, the arrow pad, keys, sounds, storage |
| `src/template.html` | HUD, field, overlay, arrow pad, panels |
| `src/styles.css` | Field colours per theme (read by the canvas), overlay, arrow pad |
| `tests/core.test.mjs` | Mazes connected, turns, eating and growing, crashes, wrapping, golden apples, levels, speed, saves |
| `tests/e2e.test.mjs` | Real browsers: start with a key, pause, reload, a crash on Box, unlocked mazes, the pad |

## Model

- The field is 20 × 20 cells, index `y * 20 + x`. A maze is a sorted list of wall cells, made by small drawing
  helpers (`border`, `hline`, `vline`, `rect`, `open`); `wrap` levels lead around the edges.
- The state is plain JSON: `{ mode, level, speed, seed, snake: [cells, head first], dir, queue, grow, food, bonus,
  score, eaten, total, lives, ticks, placed, over, cleared }`.
- **Turns** go in a queue of up to two, so a quick double turn is not lost; reversing is ignored.
- **A tick** takes the next turn, moves the head, and checks walls and the body (the tail cell is free unless the
  snake grows). An apple adds one to `grow`; the next food cell is drawn from `createRng(seed + placed × φ)`, so
  a reloaded game goes on with the same apples.
- **Speed.** `tickMs` = the speed's base (170 / 125 / 90 ms) minus 1.5 ms per apple and 3 ms per level (Endless:
  1.2 ms per apple), never below 60 % of the base.
- **Wall hits** (`bump`): the score drops by `WALL_PENALTY` × the speed factor (never below 0), the snake loses
  `WALL_SHRINK` segments and the move is cancelled. It turns to the free side with the longer runway; with both
  sides shut it reverses (the tail end leads). If that would leave it shorter than `MIN_LENGTH`, or the reversed
  snake is blocked too, the hit is a crash.
- **Lives.** A crash (biting yourself, or a wall hit when too short) costs one. Levels: three; the snake goes back
  to the maze's start, the apples eaten still count. Endless: one.

## Storage

| Key | Content |
| --- | --- |
| `games.snake.save` | `{ version: 1, active, phase, game }` — restored paused |
| `games.snake.settings` | `{ mode, speed, level, pad, sound }` |
| `games.snake.best` | `{ levels: score, reached: maze index, wins, endless: [score per maze] }` |

## Tests

```sh
npm run test -- snake
```
