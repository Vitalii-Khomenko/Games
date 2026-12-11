# Dots

The classic squared-paper game for two. Take turns placing dots where the grid lines cross, and close chains
of your dots around your opponent's dots to capture them. Against the computer or a friend on one device.

**Play:** [apps/dots.html](../../apps/dots.html) · part of [Games](../../README.md)

| Dark | Light | Phone |
| --- | --- | --- |
| ![Dots, dark theme](docs/screenshot-dark.png) | ![Dots, light theme](docs/screenshot-light.png) | ![Dots on a phone](docs/screenshot-mobile.png) |

## Rules

- Players place dots of their colour (Red moves first) on free points of the grid.
- A **chain** links dots one step apart: across, down or diagonally. A chain that closes around at least one
  of the opponent's dots **captures** the area: it is filled, and the dots inside are taken and leave the game.
- A closed loop with no enemy dot inside is a **house**. You may still play inside your own house; an enemy dot
  placed there is captured at once.
- Surrounding a capture frees your own dots inside it (they stop counting for the opponent).
- Dots on the edge of the board can never be captured. No dot may be placed inside a captured area.
- The game ends when no free point is left, when both sides agree, or when a player **grounds**: every dot of
  theirs that a chain does not link to the edge of the board goes to the opponent, and the game ends at once.
  Most captured dots wins.

## Features

- **vs Computer** in three levels or **2 players** on one device; boards of 20×16, 30×24 and 39×32 points
  (39×32 is the classic tournament size).
- Captured areas are filled and outlined through the chain; captured dots fade. The last move is marked.
- Undo (against the computer it takes back your move and the reply), Ground, End game by agreement (the
  computer agrees only when it is not behind).
- **Touch: tap twice to place** (on by default on touch screens): the first tap aims, the second places, so
  small points on a big board are easy to hit.
- Sounds for moves, captures and the result; wins, losses and draws against the computer are kept.
- The game is saved after every move and survives a reload.

## Controls

| Action | Touch / mouse | Keyboard |
| --- | --- | --- |
| Place a dot | Tap a point (twice with *tap twice to place*) | Arrows to aim, `Enter` |
| Take back | Undo | `Ctrl` + `Z` |
| Finish | Ground, or End game | — |

## More

- [Technical specification](TECHNICAL_SPECIFICATION.md)
- [Changelog](CHANGELOG.md) · [Roadmap](ROADMAP.md)
