# FreeCell

The patience of skill: all 52 cards are dealt face up, and four free cells give room to work. Almost every deal can
be won — the game's own solver says so with each hint. Same deck as Solitaire, court portraits included.

**Play:** [apps/freecell.html](../../apps/freecell.html) · part of [Games](../../README.md)

| Dark | Light | Phone |
| --- | --- | --- |
| ![FreeCell, dark theme](docs/screenshot-dark.png) | ![FreeCell, light theme](docs/screenshot-light.png) | ![FreeCell on a phone](docs/screenshot-mobile.png) |

## Rules

- Eight columns are dealt face up (7, 7, 7, 7, 6, 6, 6, 6 cards).
- Build the four **foundations** (top right) up by suit, ace to king. That wins.
- In the **columns**, build down in alternating colours (a red 9 on a black 10). Any card may go in an empty column.
- The four **free cells** (top left) hold one card each.
- Only one card moves at a time, so a run moves as one only when there is room to move it card by card:
  (free cells + 1) × 2 for each empty column (not counting the one it lands in).

## Features

| Feature | |
| --- | --- |
| **Numbered deals** | Deals 1 to 1,000,000 in the numbering FreeCell players know: deal #1 starts J♦ 2♦ 9♥ J♣ 5♦ 7♥ 7♣ 5♥, and #11982 is the famous one nobody can win. New deal picks one of the first 32,000 (never #11982) |
| **Hints from a solver** | A hint is the first move of a winning line found by a best-first search; it also tells you whether the deal can still be won from here |
| **Tap or drag** | A tap sends a card where it fits: home, onto a column, into an empty column, else a free cell. Or drag it where you want |
| **Help off** | Classic play: a tap picks a card up, a second tap puts it down; no auto-moves, no hints |
| **Safe cards home** | Aces, twos and cards no other card can still need go home by themselves (can be off) |
| **Undo, Restart** | Undo any number of moves; restart the same deal from the start |
| **Records** | Won of played, winning streak and best streak, best time, fewest moves |
| **Saved game** | The table and the time come back after a reload |

## Controls

| Action | Touch / mouse | Keyboard |
| --- | --- | --- |
| Move a card | Tap it, or drag it (help off: tap it, then tap the pile) | `Tab` to it, `Enter` (help off: `Enter`, `Tab` to the pile, `Enter`; `Esc` puts it back) |
| Hint · undo · restart · new deal | Hint · Undo · Restart · New deal | `H` · `Ctrl`+`Z` · `R` · `N` |
| A deal by number | Deal panel → number → Play this deal | |

## More

- [Technical specification](TECHNICAL_SPECIFICATION.md)
- [Changelog](CHANGELOG.md) · [Roadmap](ROADMAP.md)
