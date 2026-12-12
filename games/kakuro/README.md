# Kakuro

The sum-crossword. Fill the white cells with digits 1–9 so that every run adds up to its clue, with no digit
twice in a run. Every puzzle is generated on the device and has exactly one solution.

**Play:** [apps/kakuro.html](../../apps/kakuro.html) · part of [Games](../../README.md)

| Dark | Light | Phone |
| --- | --- | --- |
| ![Kakuro, dark theme](docs/screenshot-dark.png) | ![Kakuro, light theme](docs/screenshot-light.png) | ![Kakuro on a phone](docs/screenshot-mobile.png) |

## Rules

- A clue cell is split by a diagonal: the number **right** of it is the sum of the run going across, the number
  **below** it the sum of the run going down.
- Each run holds different digits 1–9.
- A puzzle may show a few digits from the start (with a small bar under them) when they are needed to keep the
  solution unique.

## Features

| Feature | |
| --- | --- |
| **Three levels** | Easy 6×6, Medium 8×8, Hard 10×10 grids, symmetric layouts, every one different |
| **Sum combinations** | For the selected cell: the digit sets its across and down sums allow, narrowed by digits placed (can be off) |
| **Run check** | A clue turns green when its run adds up, red when it cannot; a digit twice in a run is marked |
| **Notes** | Pencil marks; a digit placed is taken out of the notes in its runs |
| **Show mistakes** | Optional: digits that differ from the solution are struck through |
| **Hint, undo** | A hint places a right digit (the selected cell, else a wrong one, else one nearby) |
| **Records** | Best time per level, without hints |
| **Saved game** | Digits, notes, hints and time come back after a reload |

## Controls

| Action | Touch / mouse | Keyboard |
| --- | --- | --- |
| Select a cell | Tap it | Arrows |
| Enter / erase | Keypad / Erase | `1`–`9` / `0`, `Backspace` |
| Notes · hint · undo | Notes · Hint · Undo | `N` · `H` · `Ctrl`+`Z` |

## More

- [Technical specification](TECHNICAL_SPECIFICATION.md)
- [Changelog](CHANGELOG.md) · [Roadmap](ROADMAP.md)
