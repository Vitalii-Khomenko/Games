# Sea Battle — technical specification

## Files

| File | Role |
| --- | --- |
| `src/core.js` | Grid geometry, fleet rules, placement checks, random layouts, firing, storage validation, the computer's shots |
| `src/app.js` | Both grids, placing the fleet, turns, the enemy's timed shots, HUD, trackers, sounds, record, persistence |
| `src/template.html` | Page body and the shot markers (`<symbol id="mk-hit|mk-miss|mk-mark">`) |
| `src/styles.css` | Grids with coordinates, ship hulls drawn across cells, markers, previews, trackers |
| `tests/core.test.mjs` | Coordinates, placement and touching, random fleets, firing and marks, validation, AI strength |
| `tests/e2e.test.mjs` | Real browsers: placing, refusing a touching ship, Random, a miss and the enemy turn, reload, winning |

## Model

- Cells are indexed `row * 10 + col`; `cellName()` gives `A1` … `J10` (letter = column, number = row).
- A ship is `{ row, col, size, vertical }` with `(row, col)` its first cell. `canPlace()` refuses ships off the
  grid, overlapping, or touching another ship on a side or at a corner.
- A board is `{ ships, shots }`; `shots[100]` holds `0` untouched, `1` miss, `2` hit, `3` marked water.
- `fire()` returns `miss | hit | sunk | repeat | known`. A hit marks its four diagonal cells as water (ships are
  straight and never touch); a sunk ship marks every cell around it. Players cannot fire at marked water.

## The computer

`chooseShot(view, level, rng)` sees only `knowledge(board)`: misses, marked water, hits on ships afloat, sunk
ships and the sizes still afloat; never a hidden ship. A fresh RNG per shot is seeded from the game seed and
the shot number, so a reloaded game continues the same way.

| Level | Hunting | After a hit | Average shots to sink a fleet (200 games) |
| --- | --- | --- | --- |
| Easy | Random; every other shot ignores the marked water (and may land in it, as a miss) | Follows up only half the time | ≈ 71 |
| Normal | Random; on a checkerboard once every 1-cell ship is sunk | Sides of a single hit, then the ends of the line | ≈ 58 |
| Hard | Cell covered by the most placements of the ships afloat | The same count, restricted to placements through all the hits | ≈ 55 |

A hard shot takes about 0.1 ms. The enemy fires one shot every 700 ms so each one can be followed.

## Storage

| Key | Content |
| --- | --- |
| `games.sea-battle.save` | `{ version: 1, active, phase, level, seed, turn, aiShots, lastPlayer, lastEnemy, fleet, player, enemy }` |
| `games.sea-battle.settings` | `{ level, sound, vibrate }` |
| `games.sea-battle.best` | `{ wins, losses, fewest }` — `fewest` is the fewest shots in a won game |

`active` is true during a battle. On load, `validFleet()` and `restoreBoard()` check the fleets (legal, complete)
and that every hit is on a ship and every miss or mark on water; anything else starts a new game.
