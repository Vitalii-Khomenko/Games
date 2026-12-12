# Nonogram

Fill the grid so every row and column shows its runs of filled cells, and a hidden picture appears. The numbers
beside a row (and above a column) are the lengths of its runs, in order. Every picture is new, has exactly one
solution, and can be solved line by line without guessing.

**Play:** [apps/nonogram.html](../../apps/nonogram.html) · part of [Games](../../README.md)

| Dark | Light | Phone |
| --- | --- | --- |
| ![Nonogram, dark theme](docs/screenshot-dark.png) | ![Nonogram, light theme](docs/screenshot-light.png) | ![Nonogram on a phone](docs/screenshot-mobile.png) |

## Rules

- A clue `3 1` means: somewhere in the line, three filled cells in a row, then at least one empty cell, then one
  filled cell. `0` means the line is empty.
- Mark cells you know are empty with a cross. Crosses only help you: the picture is finished when exactly the
  right cells are filled.

## Features

| Feature | |
| --- | --- |
| **Four sizes** | 5×5, 8×8, 10×10, 12×12 |
| **Fair pictures** | Generated from a seed and kept only if line logic solves them: one solution, no guessing |
| **Drag to mark** | Press and drag along a row or column to fill, cross or clear many cells at once |
| **Fill and Cross tools** | Or the right mouse button for crosses |
| **Finished lines** | Their numbers grey out; with *Cross off finished lines* (on) their empty cells get crosses |
| **Show mistakes at once** | Optional: a wrong fill turns red as soon as you make it |
| **Hint** | Clears a wrong mark, else makes the next step line logic allows |
| **Undo** | Whole strokes, including the automatic crosses |
| **Best times** | Per size, for puzzles solved without hints |
| **Saved game** | The picture and the time come back after a reload |

## Controls

| Action | Touch | Mouse | Keyboard |
| --- | --- | --- | --- |
| Fill / clear | Tap (Fill tool) | Left button | `F` or `Space` |
| Cross / clear | Tap (Cross tool) | Right button | `X` |
| Many cells | Drag along a line | Drag | — |
| Move | — | — | Arrows |
| Hint · undo | Hint · Undo | Hint · Undo | `H` · `Ctrl`+`Z` |

## More

- [Technical specification](TECHNICAL_SPECIFICATION.md)
- [Changelog](CHANGELOG.md) · [Roadmap](ROADMAP.md)
