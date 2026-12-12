# Bricks

The classic brick breaker. Steer the paddle along the bottom, keep the ball in play and break every brick.
Bricks take one to three hits, steel never breaks, and capsules from broken bricks give power-ups. Eight
original levels, or random levels made fresh for every game with no end. On a phone, steer with your thumb on
a strip under the field, so your hand never hides the paddle.

**Play:** [apps/bricks.html](../../apps/bricks.html) · part of [Games](../../README.md)

| Dark | Light | Phone |
| --- | --- | --- |
| ![Bricks, dark theme](docs/screenshot-dark.png) | ![Bricks, light theme](docs/screenshot-light.png) | ![Bricks on a phone](docs/screenshot-mobile.png) |

## Rules

- The paddle moves left and right at the bottom. The ball bounces off the walls, the top, the bricks and the
  paddle; the further from the paddle's centre it lands, the wider it flies off (up to 60°).
- Bricks need 1, 2 or 3 hits (marked with bars; a dented brick shows a crack). Steel never breaks and does not
  have to be broken. Break every other brick to clear the level.
- A ball that falls past the paddle is lost. You have 3 balls (5 on Easy); with none left the game is over.
- The ball speeds up a little as the rally goes on and with each level.
- Points: 10 per strength of a broken brick, 5 per dent, 50 per power-up caught, 500 × level for a cleared level.

## Power-ups

About one broken brick in eight drops a capsule; catch it with the paddle. (They can be turned off.)

| Capsule | Effect |
| --- | --- |
| **W** | Wide paddle for 15 s |
| **M** | Three balls |
| **S** | Slow ball for 10 s |
| **+** | An extra ball |

## Features

- Easy (5 balls, slower ball, wider paddle), Normal, Hard (faster ball, narrower paddle).
- Two level sets: **Classic 8** (eight levels; they unlock as you clear them, and a new game can start at any
  unlocked level) and **Random ∞** (see below).
- Mouse, touch and keyboard. On a touch screen a **touch strip** sits under the field: slide a finger along it
  to steer and tap it to launch; a marker shows where the paddle is. Your finger stays below the paddle, so it
  never hides the ball. (Steering on the field itself still works; the strip can be switched off in Options.)
- Ball trail and brick sparks (both optional), sounds, best score.
- Pauses when the page is hidden; the game (bricks, score, balls) is saved and comes back paused, with the ball
  on the paddle.

## Random levels

Choose *Random ∞* in New game. Every game makes its own levels from a random seed, one after another, with no
last level:

- eight shapes (Blocks, Pyramid, Diamond, Scatter, Stripes, Pillars, Rings, Chevrons), always mirrored;
- more rows, more bricks of strength 2 and 3, and more steel as you go (no steel on the first level);
- steel blocks never touch each other, so every brick can be reached;
- a lost game can be tried again from the same level: it is made from the same seed, so it comes back the same.

Random games keep their own record: the best score and the most levels cleared in one game.

## Controls

| Action | Mouse / touch | Keyboard |
| --- | --- | --- |
| Move the paddle | Move over the field, or slide on the touch strip | `←` `→` or `A` `D` |
| Launch | Click, or tap the field or the strip | `Space` or `↑` |
| Pause | Pause | `P` or `Esc` |

## More

- [Technical specification](TECHNICAL_SPECIFICATION.md)
- [Changelog](CHANGELOG.md) · [Roadmap](ROADMAP.md)
