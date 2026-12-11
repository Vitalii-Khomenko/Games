# Blockfall

A falling-blocks puzzle in **five levels**. Each level drops a **fixed number of pieces**, and each is faster
than the last: place them all without filling the well to clear the level. Keyboard, touch buttons and swipes.

**Play:** [apps/blockfall.html](../../apps/blockfall.html) · part of [Games](../../README.md)

| Dark | Light | Phone |
| --- | --- | --- |
| ![Blockfall, dark theme](docs/screenshot-dark.png) | ![Blockfall, light theme](docs/screenshot-light.png) | ![Blockfall on a phone](docs/screenshot-mobile.png) |

## Rules

- Pieces of four blocks fall into a well 10 wide and 20 deep. Move and turn them as they fall; a row filled
  from wall to wall disappears and everything above it moves down.
- Every level drops a fixed number of pieces. When the last one is placed, the level is cleared and the next,
  faster level starts with an empty well. Levels 3–5 start with rows of junk at the bottom, each with one gap.
- The game is over when a new piece has no room at the top of the well.

| Level | Pieces | Fall speed | Junk rows |
| --- | --- | --- | --- |
| 1 | 40 | 1.3 rows/s | — |
| 2 | 50 | 1.7 rows/s | — |
| 3 | 60 | 2.3 rows/s | 2 |
| 4 | 70 | 3.2 rows/s | 4 |
| 5 | 80 | 4.8 rows/s | 6 |

**Points:** 1, 2, 3 or 4 rows at once score 100, 300, 500 or 800 × the level number; each row of soft drop
scores 1 and of hard drop 2; a cleared level adds 1000 × its number.

## Features

- Hold a piece for later (once per piece), the next three pieces (never more than the level still has), a
  landing shadow, a progress bar for the level.
- Pieces appear in bags of all seven in a random order, so no piece is missing for long.
- A short lock delay: a piece that lands can still slide or turn for half a second.
- Levels unlock as you clear them; a new game can start at any unlocked level. Best score and games won are kept.
- Sounds for moves, turns, drops, cleared rows (four rows sound different), levels and the end.
- The game pauses when the page is hidden and is saved; it comes back paused after a reload.

## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Move | `←` `→` (hold to repeat) | ◀ ▶, or drag sideways on the well |
| Turn right / left | `↑` or `X` / `Z` | the turn buttons, or tap the well |
| Fall faster | `↓` (hold) | ▼ (hold), or drag down |
| Drop | `Space` | Drop, or flick down on the well |
| Hold | `C` or `Shift` | Hold |
| Pause | `P` or `Esc` | Pause |

## More

- [Technical specification](TECHNICAL_SPECIFICATION.md)
- [Changelog](CHANGELOG.md) · [Roadmap](ROADMAP.md)
