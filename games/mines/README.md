# Mines

Open every cell that hides no mine. Each number tells how many of the eight cells around it hide one. The first
cell you open is always safe, and with **No guessing** on, every board can be cleared by logic alone: you never
have to gamble.

**Play:** [apps/mines.html](../../apps/mines.html) · part of [Games](../../README.md)

| Dark | Light | Phone |
| --- | --- | --- |
| ![Mines, dark theme](docs/screenshot-dark.png) | ![Mines, light theme](docs/screenshot-light.png) | ![Mines on a phone](docs/screenshot-mobile.png) |

## Rules

- Open a cell: a mine ends the game; otherwise it shows a number, and a cell with no mines around it opens its
  neighbours too.
- The first cell and the eight around it never hide a mine, so the first tap always opens an area.
- Flag the cells you think hide a mine. Tap an open number whose mines are all flagged to open the rest around
  it at once.
- The field is cleared when every safe cell is open.

## Features

| Feature | |
| --- | --- |
| **Three sizes** | 9×9 with 10 mines, 10×14 with 24, 12×18 with 45: tall boards that fit a phone held upright |
| **No guessing** | On by default: a board is kept only if a solver can clear it from your first tap by logic |
| **Flags** | Long-press (touch), right-click (mouse), `F` (keyboard), or *Flag mode* for tap-to-flag |
| **Hint** | Shows a wrong flag, else a cell logic proves safe, else a mine to flag |
| **Take back** | After a mine: undo that move and play on (the game then no longer counts for the best time) |
| **Best times** | Per size, for games without hints or a take-back |
| **Saved game** | The field comes back after a reload, also after a mine (to take the move back) |
| Sounds, vibration | Both can be switched off in Options |

## Controls

| Action | Touch | Mouse | Keyboard |
| --- | --- | --- | --- |
| Open | Tap | Click | `Space` / `Enter` |
| Flag | Long-press, or *Flag mode* and tap | Right-click | `F` |
| Open around a number | Tap the number | Click the number | `Space` on the number |
| Move | — | — | Arrows |
| Hint · new game | Hint · New | Hint · New | `H` · `N` |

## More

- [Technical specification](TECHNICAL_SPECIFICATION.md)
- [Changelog](CHANGELOG.md) · [Roadmap](ROADMAP.md)
