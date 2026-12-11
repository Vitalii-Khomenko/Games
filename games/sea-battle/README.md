# Sea Battle

The classic grid naval battle against the computer. Place your fleet of ten ships on a 10×10 grid, then take
turns calling shots at the enemy's hidden fleet. Sink all ten ships first to win.

**Play:** [apps/sea-battle.html](../../apps/sea-battle.html) · part of [Games](../../README.md)

| Dark | Light | Phone |
| --- | --- | --- |
| ![Sea Battle, dark theme](docs/screenshot-dark.png) | ![Sea Battle, light theme](docs/screenshot-light.png) | ![Sea Battle on a phone](docs/screenshot-mobile.png) |

## Rules

- The grid is 10×10: columns **A–J**, rows **1–10**. A shot is named like **B5**.
- Each side has **10 ships**: one battleship (4 cells), two cruisers (3), three destroyers (2) and four torpedo
  boats (1). Ships are straight (horizontal or vertical) and never touch, not even at a corner.
- Players take turns firing at the other grid. A **hit** (×) earns another shot; a **miss** (•) passes the turn.
- When every cell of a ship is hit, it is **sunk**, and the water around it is marked.
- The first to sink the whole enemy fleet wins.

## Features

- Place ships by hand: tap a cell to drop the next ship (largest first), tap a placed ship to pick it up,
  *Rotate* turns it. A green or red preview shows whether a ship fits (mouse and keyboard). Or press *Random*.
- Three opponents: **Easy** shoots at random and often forgets what it knows, **Normal** hunts on a checkerboard
  and finishes every ship it hits, **Hard** fires where the most fleet layouts still fit.
- Known water is marked automatically: the corners of every hit and the ring around a sunk ship.
- HUD: whose turn it is, your shots, accuracy, ships afloat on both sides; fleet trackers under each grid.
- Sounds (splash, hit, sinking, fanfares) and vibration, each with a switch. Wins, losses and your best win
  (fewest shots) are kept.
- The battle is saved after every shot and survives a reload, even in the middle of the enemy's turn.

## Controls

| Action | Touch / mouse | Keyboard |
| --- | --- | --- |
| Place the next ship | Tap a cell on your grid | Arrows, then `Enter` |
| Pick up a placed ship | Tap it | `Enter` on it |
| Rotate the ship being placed | *Rotate* | `R` |
| Fire | Tap a cell in the enemy waters | Arrows, then `Enter` |

## More

- [Technical specification](TECHNICAL_SPECIFICATION.md)
- [Changelog](CHANGELOG.md) · [Roadmap](ROADMAP.md)
