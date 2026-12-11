# Orbs

A swap-to-match puzzle with a strict rule: two neighbouring orbs may be swapped **only if the swap makes a line**
of three or more of one colour at once. Lines vanish, new orbs fall in, and the game ends when no swap can make
a line any more, so every move is about keeping moves for later.

**Play:** [apps/orbs.html](../../apps/orbs.html) · part of [Games](../../README.md)

| Dark | Light | Phone |
| --- | --- | --- |
| ![Orbs, dark theme](docs/screenshot-dark.png) | ![Orbs, light theme](docs/screenshot-light.png) | ![Orbs on a phone](docs/screenshot-mobile.png) |

## Rules

- The 8×8 board is full of orbs. Swap two neighbours (across or up and down, not diagonally).
- The swap is allowed only if it makes a line of three or more of one colour, across or down. No trial swaps.
- Lines vanish; the orbs above fall and new orbs drop in from the top. Lines made by the fall vanish too.
- 5 points per orb, more for longer lines: a line of 3 scores 15, 4 scores 30, 5 scores 50, 6 scores 75.
  The second wave of a chain scores double, the third triple, and so on.
- The game ends when no swap can make a line.

## Features

- Three modes: **Relaxed** (5 colours), **Classic** (6 colours), **Hard** (7 colours). The best score is kept
  per mode.
- Animated swaps, popping lines and falling orbs; refused swaps shake; points float up from each line.
- A counter of the swaps that would make a line (can be turned off), and a Hint.
- Each colour also has its own symbol, so the orbs can be told apart without colour (can be turned off).
- Tap, or drag an orb onto its neighbour; full keyboard control. Sounds; the game is saved after every move.

## Controls

| Action | Touch / mouse | Keyboard |
| --- | --- | --- |
| Swap | Tap an orb, then a neighbour; or drag it onto the neighbour | Arrows to move, `Enter` to pick, then an arrow |
| Cancel | Tap the picked orb again | `Esc` |
| Hint | Hint | `H` |

## More

- [Technical specification](TECHNICAL_SPECIFICATION.md)
- [Changelog](CHANGELOG.md) · [Roadmap](ROADMAP.md)
