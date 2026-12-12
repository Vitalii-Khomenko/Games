# Fifteen

The sliding-tile puzzle. Slide the tiles back into order — 1, 2, 3 … row by row — with the gap in the
bottom-right corner. A tap slides a whole row or column of tiles at once.

**Play:** [apps/fifteen.html](../../apps/fifteen.html) · part of [Games](../../README.md)

| Dark | Light | Phone |
| --- | --- | --- |
| ![Fifteen, dark theme](docs/screenshot-dark.png) | ![Fifteen, light theme](docs/screenshot-light.png) | ![Fifteen on a phone](docs/screenshot-mobile.png) |

## Rules

- Tap a tile in the same row or column as the gap: it slides into the gap, pushing the tiles between them along.
  Every tile that moves counts as one move.
- Half of all mixed-up boards can never be solved. The shuffle only gives boards that can.

## Features

| Feature | |
| --- | --- |
| **Three sizes** | 3×3 (8 tiles), 4×4 (15), 5×5 (24) |
| **Multi-slide** | A tap moves every tile between it and the gap |
| **Colour by row** | Each tile in the colour of the row it belongs in; tiles at home get a dot (can be off) |
| **Show goal** | A quick look at the finished order |
| **Records** | Best time and fewest moves per size |
| **Saved game** | The board, moves and time come back after a reload |

## Controls

| Action | Touch / mouse | Keyboard |
| --- | --- | --- |
| Slide | Tap a tile | Arrows (or `WASD`): the tile next to the gap moves that way |
| Show goal | Show goal | `G` |
| Shuffle | Shuffle | `N` |

## More

- [Technical specification](TECHNICAL_SPECIFICATION.md)
- [Changelog](CHANGELOG.md) · [Roadmap](ROADMAP.md)
