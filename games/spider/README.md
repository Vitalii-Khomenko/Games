# Spider

Two decks, ten columns: build king-to-ace runs in one suit, and each full run leaves the table. Clear all eight to
win. One suit for a gentle game, two for a fair fight, four for the real thing. Same deck as Solitaire and FreeCell.

**Play:** [apps/spider.html](../../apps/spider.html) · part of [Games](../../README.md)

| Dark | Light | Phone |
| --- | --- | --- |
| ![Spider, dark theme](docs/screenshot-dark.png) | ![Spider, light theme](docs/screenshot-light.png) | ![Spider on a phone](docs/screenshot-mobile.png) |

## Rules

- 104 cards (two decks): 54 dealt into ten columns (6, 6, 6, 6, 5, 5, 5, 5, 5, 5), only the top card of each face up;
  50 stay in the **stock** for five deals of ten.
- Put a card on any card one rank higher, whatever its suit. Any card or run may go in an empty column.
- Only cards in order **and in one suit** move together.
- A full run, king down to ace in one suit, leaves the table by itself. Eight runs win.
- **Deal** puts one card face up on every column; it needs every column to hold a card.
- Score: 500 to start, −1 per move or deal, +100 per finished run.

## Features

| Feature | |
| --- | --- |
| **1, 2 or 4 suits** | Spades only; spades and hearts; all four. Records for each |
| **Tap or drag** | A tap sends a run where it fits — onto its own suit first, then any card one higher, then an empty column. Or drag it |
| **Help off** | Classic play: a tap picks a run up, a second tap puts it down; no hints |
| **Hints that do not peek** | First a move that turns a card over; else a short search a few moves ahead for the best-looking table, never looking at face-down cards, never sending a card back where it just came from; else deal |
| **Undo** | Any number of moves, deals included |
| **Records** | Won of played, best time and best score for each number of suits |
| **Saved game** | The table, score and time come back after a reload |

## Controls

| Action | Touch / mouse | Keyboard |
| --- | --- | --- |
| Move a run | Tap its first card, or drag it (help off: tap it, then tap the column) | `Tab` to it, `Enter` (help off: `Enter`, `Tab` to the column, `Enter`; `Esc` puts it back) |
| Deal | Tap the stock, or Deal | `D` |
| Hint · undo · new game | Hint · Undo · New game | `H` · `Ctrl`+`Z` · `N` |

## More

- [Technical specification](TECHNICAL_SPECIFICATION.md)
- [Changelog](CHANGELOG.md) · [Roadmap](ROADMAP.md)
