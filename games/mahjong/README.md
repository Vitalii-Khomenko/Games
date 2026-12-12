# Mahjong

Mahjong solitaire: take matching pairs of free tiles until the board is clear. Ten layouts from a flat block to the
144-tile turtle, random boards in three difficulties, a daily challenge that is the same for everyone, a four-slot holding tray, combos, hints and a
shuffle. Every deal can be cleared. The 42 tile faces are original artwork made for this game.

**Play:** [apps/mahjong.html](../../apps/mahjong.html) · part of [Games](../../README.md)

| Dark | Light | Phone |
| --- | --- | --- |
| ![Mahjong, dark theme](docs/screenshot-dark.png) | ![Mahjong, light theme](docs/screenshot-light.png) | ![Mahjong on a phone](docs/screenshot-mobile.png) |

## Rules

- Take two **matching** tiles to remove them: the same face, or any two **flowers**, or any two **seasons**.
- Only **free** tiles can be taken: no tile lies on it (even partly), and its left or right side is open.
- The **tray** above the board holds up to four tiles. Pick a free tile, then an empty slot: the tile leaves the
  board, and what lay under it or beside it opens up. Tiles in the tray are always free and pair with the board or
  with each other.
- Clear every tile to win. **Shuffle** deals the tiles left anew over the same places (the tray tiles go back),
  so they can be cleared again, for 30 points.

## Features

| Feature | |
| --- | --- |
| **Campaign** | Ten layouts, each opening the next: First steps, Two floors, Pyramid, Twin towers, Fortress, Cross, Diamond, Pagoda, Gate, Turtle |
| **Random boards** | A new made-up layout every game, with a name: Easy (24–48 tiles, 1–2 layers), Medium (50–88, 2–3) or Hard (90–144, 3–4) |
| **Daily challenge** | One layout and one deal per date (`YYYY-MM-DD`), the same on every device; your best result per day is kept |
| **Always solvable** | Each deal is built backwards from a way to clear it, so no board is lost from the start |
| **Holding tray** | Four slots for tiles you want out of the way; Undo puts a tile back at its place |
| **Combo** | Pairs within four seconds of each other multiply the points: ×2, ×3… |
| **Hint · Undo · Shuffle · Pause** | A hint marks a pair (tray included), or a tile to park in the tray; undo any number of moves; pause hides the board and stops the clock |
| **Easy to read** | Large tiles that fill the screen, blocked tiles dimmed, small numbers in the corners (both can be off) |
| **Tile art** | 42 original faces: dots, bamboo, characters, winds, dragons, flowers and seasons |
| **Saved game** | The board, tray, score and time come back after a reload |

## Controls

| Action | Touch / mouse | Keyboard |
| --- | --- | --- |
| Pick a tile, take a pair | Tap a free tile, then its twin | `Tab` to a tile, `Enter` |
| Park a tile in the tray | Tap the tile, then an empty slot | `T` |
| Let go of a tile | Tap it again | `Esc` |
| Hint · shuffle · pause · undo · new | Hint · Shuffle · Pause · Undo · New game | `H` · `S` · `P` · `Ctrl`+`Z` · `N` |

## More

- [Technical specification](TECHNICAL_SPECIFICATION.md)
- [Changelog](CHANGELOG.md) · [Roadmap](ROADMAP.md)
