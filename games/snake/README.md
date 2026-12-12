# Snake

The classic snake, through eight mazes. Eat the apples a maze asks for to open the next one, or play endless on
any maze you have reached — a little faster with every apple.

**Play:** [apps/snake.html](../../apps/snake.html) · part of [Games](../../README.md)

| Dark | Light | Phone |
| --- | --- | --- |
| ![Snake, dark theme](docs/screenshot-dark.png) | ![Snake, light theme](docs/screenshot-light.png) | ![Snake on a phone](docs/screenshot-mobile.png) |

## Rules

- Steer the snake to the apples; each one makes it one longer.
- Hitting a **wall** costs points (20 × the speed factor) and two segments, and the snake turns away to the side
  with more room (or turns round, tail first, if both sides are shut). When the snake is too short for that, the hit
  costs a life instead.
- Biting yourself costs a life. On a field with a dashed edge the edges wrap around.
- A golden apple shows up after every fifth apple and stays for a few seconds (its ring runs down).

## Features

| Feature | |
| --- | --- |
| **Eight mazes** | Open field, Box, Pillars, Cross, Rooms, Lanes, Zigzag, Fortress — 10 to 20 apples each |
| **Two modes** | Levels: the mazes in a row, three lives, score carried on. Endless: one life, any maze reached, a record per maze |
| **Three speeds** | Slow, Normal, Fast; faster speeds score ×2 and ×3 |
| **Points** | Apple 10, golden apple 50, cleared maze 100 (times the speed factor) |
| **Controls** | Swipes on the field (two turns in one drag), an arrow pad under the field (on by default on touch screens), keys |
| **Saved game** | Pauses itself when you leave and comes back after a reload |

## Controls

| Action | Touch | Keyboard |
| --- | --- | --- |
| Steer | Swipe on the field, or the arrow pad | Arrows or `WASD` |
| Pause / resume | Pause, or the pad's middle button | `Space`, `P`, `Esc` |
| Start / go on | The button on the field, or any direction | `Enter`, or any direction |

## More

- [Technical specification](TECHNICAL_SPECIFICATION.md)
- [Changelog](CHANGELOG.md) · [Roadmap](ROADMAP.md)
