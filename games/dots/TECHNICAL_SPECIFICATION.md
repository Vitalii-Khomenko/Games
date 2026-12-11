# Dots — technical specification

## Files

| File | Role |
| --- | --- |
| `src/core.js` | Grid, walls, enclosed regions, captures and houses, scores, grounding, replay, area shapes, the computer |
| `src/app.js` | SVG board, input (mouse, touch with aiming, keyboard), turns, the computer's timed moves, dialogs, sounds, persistence |
| `src/template.html` | Page body: HUD, board, actions, panels |
| `src/styles.css` | Squared paper, dots, filled areas and chains, aim and ghost markers |
| `tests/core.test.mjs` | Captures, diagonal chains, edge, houses, freeing, illegal moves, replay, grounding, area shapes, AI |
| `tests/e2e.test.mjs` | Real browsers: two-player capture, refused move, undo, grounding, the computer's reply, reload |

## Model

- Points are indexed `y * w + x`. Per point: `dot` (0, RED = 1, BLUE = 2) and `area` (0, or the player whose
  captured territory covers it). A dot is **alive** unless it lies in the opponent's area; only alive dots are
  walls.
- An **enclosed region** for a player is a 4-connected set of points that cannot reach the edge without crossing
  that player's walls. Walls link in 8 directions, so diagonal chains close regions. A fast pre-check (a straight
  ray to the edge without a wall) avoids most flood fills.
- **A move** (`play`): the mover's dot is placed; if it links at least two of the mover's dots, every region on
  its four sides that holds an alive enemy dot is captured (`area` set to the mover; the mover's own dots inside
  an enemy area are freed). Then, if the new dot is still free and stands in an opponent's enclosed region (a
  house), the opponent captures that region.
- **Score**: enemy dots inside a player's area. **Grounding**: alive dots of the grounding player outside their
  own area and not linked by an 8-connected chain to the edge go to the opponent.
- The game is its move list: `replay()` rebuilds and checks it, which is also how undo and restore work.

## Drawing captured areas

`territory()` returns triangles of grid points for the fill and the edges used by only one triangle for the
outline. A unit square is filled when all four corners are captured points or walls touching them (with at least
one captured point); half a square when three are and its right-angle corner is a captured point. The outline
therefore runs through the chain's dots, straight or diagonal.

## The computer

Candidates are free points within two steps of any dot. `moveValue()` tells what a dot would capture (or lose in
an enemy house) without changing the game.

| Level | Behaviour |
| --- | --- |
| Easy | Shape with a lot of noise; takes a capture 60 % of the time, blocks a threat 35 % |
| Normal | Biggest capture, else blocks the biggest threat, else shape (contact with enemy dots, links, centre, not the edge) |
| Hard | Normal's priorities, each candidate weighed by a look-ahead: its capture, the opponent's best capturing reply, two replies that cannot both be blocked, and its own follow-up threats |

Measured (computer against itself, both colours): Normal beats Easy 16–0 on 20×16; Hard beats Normal 12–4 on
20×16 and 7–0 on 30×24. A move takes at most about 10 ms on 39×32. A fresh RNG per move is seeded from the
game seed and the move number, so a reloaded game continues the same way.

## Storage

| Key | Content |
| --- | --- |
| `games.dots.save` | `{ version: 1, active, size, mode, level, seed, moves, end }`, `end` = null or `{ reason: 'full' \| 'agreed' \| 'ground', by }` |
| `games.dots.settings` | `{ mode, level, size, sound, confirm, showLast }` |
| `games.dots.best` | `{ wins, losses, draws }` against the computer |

On load the moves are replayed; any illegal move or unknown value starts a new game.
