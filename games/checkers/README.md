# Checkers

Draughts on an 8×8 board, with **Russian** rules (flying kings, men capture backwards) or **English** rules.
Against the computer in three levels or a friend on one device. The pieces are an original set drawn for this
project in the same style as the Chess pieces.

**Play:** [apps/checkers.html](../../apps/checkers.html) · part of [Games](../../README.md)

| Dark | Light | Phone |
| --- | --- | --- |
| ![Checkers, dark theme](docs/screenshot-dark.png) | ![Checkers, light theme](docs/screenshot-light.png) | ![Checkers on a phone](docs/screenshot-mobile.png) |

## Rules

- Twelve pieces each, on the dark squares of the first three rows. Men move one square diagonally forward.
- **Capturing is compulsory**: jump an enemy piece on a neighbouring diagonal square to the empty square behind
  it, and keep jumping with the same piece while you can. The captured pieces leave the board when the move ends;
  a piece cannot be jumped twice. Any capture may be chosen when there are several.
- A man that reaches the far row becomes a **king** (shown with a crown) and moves backwards too.
- **Russian:** Light moves first; men also capture backwards; kings move and capture along whole diagonals and
  may land on any free square behind the captured piece (but on one from which the capture goes on, if there is
  one); a man crowned during a capture continues it as a king.
- **English:** Dark moves first; men capture forwards only; kings move and capture one square at a time;
  crowning ends the move.
- You lose with no pieces or no legal move. Three repetitions of a position, or a long run of king moves without
  a capture (15 moves each in Russian, 40 in English), is a draw.

## Features

- **vs Computer** (Easy, Normal, Hard; play Light or Dark) or **2 players** on one device.
- Pieces that may move are outlined; the chosen piece shows its targets, and pieces already jumped in a
  multi-capture are crossed out. The last move is highlighted.
- **Capture trail:** after a capture the route stays on the board until the next move (a dashed line, numbered
  landings for a multi-jump) and the pieces taken stay as faded, crossed-out ghosts.
- Undo (against the computer it takes back your move and the reply), Hint, Flip the board, Resign.
- Sounds for moves, captures, crowning and the result; wins, losses and draws against the computer are kept.
- The game is saved after every move and survives a reload.

## Controls

| Action | Touch / mouse | Keyboard |
| --- | --- | --- |
| Move | Tap a piece, then its target | Arrows to move the focus, `Enter` |
| Multi-capture | Tap the last landing square, or each landing in turn | the same |
| Cancel the choice | Tap another piece | `Esc` |
| Take back | Undo | `Ctrl` + `Z` |

## More

- [Technical specification](TECHNICAL_SPECIFICATION.md)
- [Changelog](CHANGELOG.md) · [Roadmap](ROADMAP.md)
