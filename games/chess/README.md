# Chess

Play chess in the browser against a built-in engine with five levels, or against a friend on one device.
Original geometric piece set, full rules, sounds, hints, and game files you can save and open later.

**Play:** [apps/chess.html](../../apps/chess.html) · part of [Games](../../README.md)

| Dark | Light | Phone |
| --- | --- | --- |
| ![Chess, dark theme](docs/screenshot-dark.png) | ![Chess, light theme](docs/screenshot-light.png) | ![Chess on a phone](docs/screenshot-mobile.png) |

## Features

- **Two modes:** you against the engine (play White, Black or a random colour) or two players on one device,
  with an option to turn the board for whoever is to move.
- **Engine levels** — 1 Rookie, 2 Casual, 3 Club, 4 Expert, 5 Master. It runs in a background Web Worker, so
  the page never freezes; the level can be changed during a game.
- **All the rules:** castling (not out of, through or into check), en passant, promotion to any piece,
  checkmate, stalemate, draws by threefold repetition, the fifty-move rule and insufficient material.
- **The end stays visible:** the mated king is highlighted, a badge on the board shows the result, the status
  line keeps it, and the summary dialog appears only after a short pause.
- **Save & load:** *Save game file* writes a standard `.pgn` file with your opponent, colour and level.
  *Open game file* (or drop a file on the board) continues it — on this or any other device. PGN and FEN from
  other chess programs open too. *Copy PGN* puts the game on the clipboard.
- **Sounds** for moves, captures, castling, check, promotion and the result (synthesized, with an off switch).
- Legal-move dots and capture rings, last-move and check highlights, coordinates, flip, hint, undo,
  move list in standard notation, captured pieces with material balance, engine depth and evaluation.
- The game in progress is saved automatically and restored when you come back.

## Controls

| Action | Touch / mouse | Keyboard |
| --- | --- | --- |
| Move a piece | Tap the piece, then a square — or drag it | Tab to the board, arrow keys, Enter on the piece and on the target |
| Undo | Undo | `U` |
| Hint | Hint | `H` |
| Flip the board | Flip | `F` |
| New game | New / Start new game | — |

When playing the engine, Undo takes back your move and the engine's reply.

## Saved data

`games.chess.save` (the current game as start position + moves, mode, colour, level) and
`games.chess.settings` in `localStorage`. Nothing is sent anywhere.

## More

- [Technical specification](TECHNICAL_SPECIFICATION.md)
- [Changelog](CHANGELOG.md) · [Roadmap](ROADMAP.md)
