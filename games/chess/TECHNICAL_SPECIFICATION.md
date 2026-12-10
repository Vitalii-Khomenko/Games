# Chess — technical specification

## Files

| File | Role |
| --- | --- |
| `src/core.js` | `chessKernel()`: board, move generation, rules, notation, PGN/FEN import, evaluation, search, worker entry |
| `src/app.js` | Board UI, input (tap, drag, keyboard), engine worker, panels, sounds, save/load, persistence |
| `src/template.html` | Page body and the piece symbols (`<symbol id="pc-p|n|b|r|q|k">`) |
| `src/styles.css` | Board, pieces, player strips, move list, result badge, promotion picker |
| `tests/core.test.mjs` | Perft, every rule, notation, PGN round trip and import, engine sanity |
| `tests/e2e.test.mjs` | Real browsers: engine reply, undo, castling, en passant, checkmate display, promotion, save/open |

## Rules engine

- **Board:** 0x88 array (`Int8Array(128)`), pieces as signed codes; king squares tracked.
- **Moves:** pseudo-legal generation, legality by make / unmake and an attack test; moves are packed integers
  (from, to, promotion, flags: capture, double push, en passant, castle).
- **State:** side, castling rights, en-passant square, half-move clock, full-move number, Zobrist hash and a
  history of hashes for repetition.
- **Verification:** perft node counts match the published values for the start position (depth 4: 197 281),
  Kiwipete (depth 3: 97 862) and positions 3–6 of the Chess Programming Wiki suite.
- **Game end:** `status()` returns `{ over, result, reason, winner, check }`; reasons are checkmate, stalemate,
  threefold repetition (same position, side, castling rights and en-passant square), fifty-move rule and
  insufficient material (K v K, K+minor v K, K+B v K+B with bishops on one colour).

## Notation and files

- **SAN** with disambiguation by file, rank or both, `x`, `=Q`, `+`, `#`, `O-O`, `O-O-O`.
- **Export:** PGN with the seven-tag roster, `SetUp`/`FEN` when the game did not start from the initial
  position, and three extra tags the app reads back: `Mode` (`Engine` | `TwoPlayers`), `PlayerColor`
  (`White` | `Black`), `EngineLevel` (`1`–`5`). Other programs ignore unknown tags.
- **Import** (`ChessGame.fromText`): the first game of a PGN file; skips comments `{…}` and `;…`,
  nested variations `(…)`, NAGs `$n`, move numbers and results; accepts `0-0`, `e8Q`, over-specified moves and
  UCI moves. A single FEN line opens as a position. Errors name the move that is not legal. Files over 2 MB are
  refused. A game without our tags continues in the current mode, with you playing the side to move.

## Engine

- Negamax alpha-beta with iterative deepening, principal variation search, a transposition table
  (2¹⁸ entries), null-move pruning, late-move reductions, killer and history move ordering, quiescence search
  on captures, check extension and mate-distance pruning.
- Tapered evaluation: material plus middlegame / endgame piece-square tables.
- Levels limit depth and time and add evaluation noise at the root for the lower levels:

  | Level | Name | Depth | Time | Noise (cp) |
  | --- | --- | --- | --- | --- |
  | 1 | Rookie | 1 | 400 ms | 240 |
  | 2 | Casual | 2 | 500 ms | 110 |
  | 3 | Club | 3 | 700 ms | 35 |
  | 4 | Expert | up to 64 | 1.0 s | 0 |
  | 5 | Master | up to 64 | 2.6 s | 0 |

  A small noise in the first six plies varies the openings at every level. Mate scores are never blurred.
- **Worker:** the worker is created from `'(' + chessKernel.toString() + ')().workerMain(self)'` in a `blob:`
  URL; this is why `game.json` widens the CSP with `worker-src blob:` (the only widening). If workers are
  unavailable the search runs on the main thread. Cancelled searches terminate the worker.
- The engine waits at least 450 ms before moving so its reply is visible.

## Interface

- Squares are `<button>`s with `data-square` (0 = a8 … 63 = h1) and descriptive `aria-label`s.
- Input: pointer down selects / moves, drag shows a floating piece, the click that follows a pointer press is
  ignored; keyboard and assistive-technology clicks select and move.
- Game end: `.mated` king, `#resultBadge` on the board, status line; the dialog opens after 1.6 s and only if
  the same game is still on the board.
- Sounds: `playTones()` from `shared/game.js` (Web Audio oscillators), silent until the first user gesture.

## Storage

| Key | Content |
| --- | --- |
| `games.chess.save` | `{ active, mode, human, level, flipped, startFen, moves: [uci…] }` |
| `games.chess.settings` | `{ mode, side, level, sound, showLegal, coords, autoFlip }` |

A saved game is replayed move by move on load; an illegal or corrupt save is ignored.
