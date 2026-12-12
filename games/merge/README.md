# Merge

Slide all the tiles at once. Two equal tiles that meet merge into one with their sum, and you score that sum.
After every move a new 2 (sometimes a 4) appears. Reach the goal tile to win, then keep going for a record.

**Play:** [apps/merge.html](../../apps/merge.html) · part of [Games](../../README.md)

| Dark | Light | Phone |
| --- | --- | --- |
| ![Merge, dark theme](docs/screenshot-dark.png) | ![Merge, light theme](docs/screenshot-light.png) | ![Merge on a phone](docs/screenshot-mobile.png) |

## Rules

- A move slides every tile as far as it goes in one direction. Equal tiles that meet merge; a tile merges at
  most once per move, and the pair nearest the edge merges first (`2 2 2` → `4 2` towards the left).
- A move that changes nothing does not count and brings no new tile.
- The game ends when the board is full and no two neighbours match.

## Features

| Feature | |
| --- | --- |
| **Three boards** | 3×3 (goal 128), 4×4 (goal 2048), 5×5 (goal 4096) |
| **Swipes** | One move per swipe, as soon as the finger has gone 26 px; also arrow keys, `WASD` and optional arrow buttons |
| **Two undos per game** | The next tile comes from the seed and the move number, so an undo cannot change it |
| **Records** | Best score and top tile per board |
| **Saved game** | The board, the score and the last moves (for undo) come back after a reload |
| Motion | Tiles slide, merged tiles bump, new tiles pop in (off with reduced motion) |
| Sounds, vibration | A merge chimes higher the bigger the tile; both can be switched off |

## Controls

| Action | Touch | Keyboard |
| --- | --- | --- |
| Slide | Swipe on the board (or the arrow buttons) | `←` `↑` `↓` `→` or `W` `A` `S` `D` |
| Undo | Undo | `Ctrl`+`Z` or `U` |
| New game | New game | `N` |

## More

- [Technical specification](TECHNICAL_SPECIFICATION.md)
- [Changelog](CHANGELOG.md) · [Roadmap](ROADMAP.md)
