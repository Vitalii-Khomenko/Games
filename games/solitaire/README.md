# Solitaire

Klondike patience: build the four suits from ace to king. The cards are drawn by the game itself — CSS faces and
SVG suit shapes — and the jacks, queens and kings carry twelve original portraits made for this game.

**Play:** [apps/solitaire.html](../../apps/solitaire.html) · part of [Games](../../README.md)

| Dark | Light | Phone |
| --- | --- | --- |
| ![Solitaire, dark theme](docs/screenshot-dark.png) | ![Solitaire, light theme](docs/screenshot-light.png) | ![Solitaire on a phone](docs/screenshot-mobile.png) |

## Rules

- Seven columns are dealt, 1 to 7 cards, only the top one face up; the other 24 cards are the stock.
- Build the **foundations** (top right) up by suit, ace to king.
- In the **columns**, build down in alternating colours (a red 9 on a black 10). A face-up run moves as one. Only
  a king goes in an empty column. When a column's last face-up card leaves, the card under it turns over.
- Turn the **stock** one card at a time (Draw 1) or three (Draw 3, only the top one playable). When it is empty,
  turn the waste over and go through it again.

## Features

| Feature | |
| --- | --- |
| **Court cards** | Twelve original portraits, one style for the deck: red suits in crimson and gold, black suits in ink, slate and cyan |
| **Tap or drag** | A tap sends a card where it fits (its foundation first); or drag it to the pile you want |
| **Help off** | Classic play: a tap picks a card up, a second tap puts it down; no auto-moves, no Hint or Finish |
| **Draw 1 / Draw 3** | Easier or harder; records kept for each |
| **Safe cards home** | Aces, twos, and cards no other card can still need go home by themselves (can be off) |
| **Finish** | With everything face up, one tap plays the rest home |
| **Undo, Hint** | Undo any number of moves; a hint marks a useful move or says to turn the stock |
| **Score** | 10 to a foundation, 5 waste to column, 5 for turning a card, −15 back from a foundation, −100 (Draw 1) or −20 (Draw 3) per pass through the waste |
| **Records** | Games won of played, best time, fewest moves and best score per draw mode |
| **Saved game** | The table, score and time come back after a reload |

## Controls

| Action | Touch / mouse | Keyboard |
| --- | --- | --- |
| Move a card | Tap it, or drag it (help off: tap it, then tap the pile) | `Tab` to it, `Enter` (help off: `Enter`, `Tab` to the pile, `Enter`; `Esc` puts it back) |
| Turn the stock | Tap the stock | `D` |
| Hint · undo · new deal | Hint · Undo · New deal | `H` · `Ctrl`+`Z` · `N` |

## More

- [Technical specification](TECHNICAL_SPECIFICATION.md)
- [Changelog](CHANGELOG.md) · [Roadmap](ROADMAP.md)
