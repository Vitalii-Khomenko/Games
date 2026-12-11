# Checkers — technical specification

## Files

| File | Role |
| --- | --- |
| `src/core.js` | Board, move generation for both rule sets, game state, results, notation, replay, the computer |
| `src/app.js` | Board of buttons, taps and keyboard, multi-capture input, the computer's timed moves, dialogs, sounds, persistence |
| `src/template.html` | Checker artwork (SVG symbols `ck-man`, `ck-king`), HUD, board, actions, panels |
| `src/styles.css` | Piece colours, board, move markers |
| `tests/core.test.mjs` | Opening moves, compulsory and backward captures, multi-jumps, flying kings, crowning, replay, results, AI |
| `tests/e2e.test.mjs` | Real browsers: the computer's reply, undo, a compulsory capture, reload, resign |

## Model

- The board is an `Int8Array(64)`, index `row * 8 + col` with row 0 at the top (Dark's side). Pieces: Light man
  `1`, Light king `2`, Dark man `-1`, Dark king `-2`. Only squares with `(row + col)` odd are used; `a1` is dark.
- `VARIANTS` holds the rule switches: `flying` kings, `menBack` (men capture backwards), `crown` (a man crowned
  in a capture continues as a king), the side to move `first`, the computer's king value and the `quietLimit`.
- **Moves** are `{ from, to, path, captured, promote }`. `generateMoves()` returns only captures when any exists.
  Capture sequences are found by depth-first search with the moving piece lifted and the captured pieces left on
  the board (marked as taken), so a piece cannot be jumped twice and taken pieces block further jumps, as the
  rules require. A flying king that can go on capturing from some landing squares must land on one of those.
- **A game** is `{ variant, rules, board, turn, quiet, seen, moves }`. `seen` counts positions (board and side to
  move) for the threefold repetition; `quiet` counts king moves without a capture.
- `status()` gives `{ over, winner, reason }`: `captured` or `blocked` (the side to move loses), `repetition`
  or `quiet` (draw). A resignation is stored by the page.
- The game is its list of move paths: `replay()` rebuilds and checks it, which is also how undo and restore work.
- Notation: `c3-d4` for a step, `c3:e5:c7` for a capture, files a–h from the left, ranks 1–8 from Light's side.

## The computer

Negamax with alpha-beta pruning over the real move generator. Captures are compulsory, so at the horizon a
position with a capture to make is searched further (up to 24 plies from the root) instead of being evaluated
in the middle of an exchange. The evaluation counts material (a man 100, a king 280 in Russian and 160 in
English), the progress of men, the centre, the edges and the back row.

| Level | Search |
| --- | --- |
| Easy | 2 plies, scores blurred by ±90 (it gives pieces away and misses captures of several) |
| Normal | 4 plies, ±12 |
| Hard | iterative deepening up to 10 plies within 600 ms, the best moves of the last depth searched first |

Each move uses a random generator seeded from the game seed and the move number, so a restored game continues
the same way. In 6-game matches (each level plays both colours; a win counts +1, a loss −1) Normal scored +6
against Easy and Hard +6 against Normal with Russian rules; with English rules, +4 and +5. Hard is the slowest at about 0.7 s per move; the search runs on the main thread after a short
delay, so the board is drawn first.

## Input

A tap on a piece that can move selects it and marks its targets (the next landing of each legal move, and its
final square). A tap on a final square plays the move when only one move ends there; otherwise the player taps
the landings in turn, and the pieces already jumped are crossed out. When a capture is compulsory, a tap on a
piece that cannot capture is refused with a warning.

## Capture trail

When the last move was a capture, `lastTrail()` in the page replays the game without it to learn which pieces
it took (cached per position). The board then draws an `<svg class="trail">` over the squares (viewBox
`0 0 8 8`, one unit per square, flipped with the board) with a polyline through the move's path, numbers the
landings of a multi-jump, and shows the taken pieces as faded ghosts with a cross (`.sq.gone`). Undo and a
reload rebuild it from the move list, so nothing extra is saved.

## Storage

| Key | Content |
| --- | --- |
| `games.checkers.save` | `{ version: 1, active, variant, mode, level, human: 'light'\|'dark', seed, flipped, moves: [path…], end }` |
| `games.checkers.settings` | `{ variant, mode, level, side, sound, showLegal, coords }` |
| `games.checkers.best` | `{ wins, losses, draws }` against the computer |

Everything read is validated; an invalid save is ignored and a new game starts.
