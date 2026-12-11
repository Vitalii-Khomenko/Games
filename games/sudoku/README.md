# Sudoku

Classic 9×9 sudoku with four levels, pencil notes, hints and a timer. Every puzzle has exactly one solution.

**Play:** [apps/sudoku.html](../../apps/sudoku.html) · part of [Games](../../README.md)

| Dark | Light | Phone |
| --- | --- | --- |
| ![Sudoku, dark theme](docs/screenshot-dark.png) | ![Sudoku, light theme](docs/screenshot-light.png) | ![Sudoku on a phone](docs/screenshot-mobile.png) |

## Rules

Fill the grid so that every row, every column and every 3×3 box holds the digits 1–9 exactly once.

## Features

- Four levels: **Easy** (about 38 clues) and **Medium** (about 32) solvable with singles only; **Hard** (about
  27) and **Expert** (about 24) need deeper reasoning. Symmetric layouts, one solution each.
- Pencil notes (all nine per cell) with automatic clearing of notes when a digit is placed.
- Hints fill the cell with the fewest candidates; *Check* marks wrong digits; undo for every change.
- Options: show mistakes at once, highlight the same digits, auto-clear notes, sounds.
- Synthesized sounds for digits, notes, mistakes, hints and a chime for every finished row, column or box.
- Keypad shows how many of each digit are left; timer (pauses when the tab is hidden); mistakes counter;
  best time per level (only for games without hints). Each puzzle has a code shown in the panel.
- The game in progress is saved automatically.

## Controls

| Action | Touch / mouse | Keyboard |
| --- | --- | --- |
| Select a cell | Tap | Arrow keys |
| Enter a digit | Keypad | `1`–`9` |
| Add or remove a note | Notes on, then keypad | `Shift` + digit, or `N` to switch notes mode |
| Erase | Erase | `Backspace`, `Delete`, `0` |
| Undo | Undo | `Ctrl` + `Z` |
| Hint | Hint | `H` |

## More

- [Technical specification](TECHNICAL_SPECIFICATION.md)
- [Changelog](CHANGELOG.md) · [Roadmap](ROADMAP.md)
