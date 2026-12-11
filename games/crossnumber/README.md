# Crossnumber

A sum puzzle: fill the grid with digits 1–9 so that every row and every column adds up to its target.

**Play:** [apps/crossnumber.html](../../apps/crossnumber.html) · part of [Games](../../README.md)

| Dark | Light | Phone |
| --- | --- | --- |
| ![Crossnumber, dark theme](docs/screenshot-dark.png) | ![Crossnumber, light theme](docs/screenshot-light.png) | ![Crossnumber on a phone](docs/screenshot-mobile.png) |

## Rules

Some digits are given. Fill the empty cells with digits 1–9 (digits may repeat) so that the sum of each row
matches the number on its right and the sum of each column matches the number below it.

## Features

- Four sizes: **Easy** 3×3 (5 open cells), **Medium** 4×4 (8), **Hard** 5×5 (12), **Expert** 6×6 (16).
- Every puzzle has exactly one solution, so logic always works.
- Live sums: each sum shows the current total and turns green when met, amber while open, red when it is
  already too high or complete but wrong.
- Hint, Check, undo, timer, cells-left counter, best time per level (without hints).
- Sounds (switch in Options): a chime when a row or column hits its target, a buzz when a sum goes over.
- The game in progress is saved automatically.

## Controls

| Action | Touch / mouse | Keyboard |
| --- | --- | --- |
| Select a cell | Tap | Arrow keys |
| Enter a digit | Keypad | `1`–`9` |
| Erase | Erase | `Backspace`, `Delete`, `0` |
| Undo | Undo | `Ctrl` + `Z` |
| Hint | Hint | `H` |

## More

- [Technical specification](TECHNICAL_SPECIFICATION.md)
- [Changelog](CHANGELOG.md) · [Roadmap](ROADMAP.md)
