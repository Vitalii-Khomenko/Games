# Lights

Switch every light off. Pressing a light flips it and its neighbours — the four beside it (**Plus**) or the four
at its corners (**Cross**). Every board can be solved, and an exact solver knows the fewest presses it takes:
solve it in par for three stars.

**Play:** [apps/lights.html](../../apps/lights.html) · part of [Games](../../README.md)

| Dark | Light | Phone |
| --- | --- | --- |
| ![Lights, dark theme](docs/screenshot-dark.png) | ![Lights, light theme](docs/screenshot-light.png) | ![Lights on a phone](docs/screenshot-mobile.png) |

## Rules

- A press flips the pressed light and its neighbours in the pattern (cells off the edge are skipped).
- Pressing a light twice undoes it, and the order of presses does not matter: a solution is a set of lights.
- **Par** is the size of the smallest set that switches every light off.

## Features

| Feature | |
| --- | --- |
| **Four sizes, two patterns** | 4×4 to 7×7; Plus or Cross |
| **Par and stars** | ★★★ at par, ★★ up to par + 3 (or + 25 %), ★ beyond |
| **Hint** | A light from a shortest solution of the board as it is now |
| **Preview** | Hover or focus a light to see what a press would flip (can be off) |
| **Undo, Restart** | Step back, or start the same board again |
| **Records** | Boards solved at par (without hints), best time per size and pattern |
| **Saved game** | The board, the presses and the time come back after a reload |

## Controls

| Action | Touch / mouse | Keyboard |
| --- | --- | --- |
| Press | Tap a light | `Space` / `Enter` |
| Move | — | Arrows |
| Hint · undo · new | Hint · Undo · New | `H` · `Ctrl`+`Z` · `N` |

## More

- [Technical specification](TECHNICAL_SPECIFICATION.md)
- [Changelog](CHANGELOG.md) · [Roadmap](ROADMAP.md)
