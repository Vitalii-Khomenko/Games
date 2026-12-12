# Changelog — Bricks

## 1.1.0 — 2026-12-12

### Added

- **Touch strip under the field.** A finger slides along a strip below the paddle to steer, and a tap there
  launches, so the hand never hides the paddle or the ball. The strip has a marker that shows where the
  paddle is. It is on by default on touch screens and can be switched in Options (`pad` in
  `games.bricks.settings`). The field gets a little smaller to make room, so the page still fits the screen.
- **Random levels.** *Classic 8* or *Random ∞* in New game. Random levels are made from the game's seed
  (eight shapes: Blocks, Pyramid, Diamond, Scatter, Stripes, Pillars, Rings, Chevrons), mirrored, with more
  strong bricks and steel as you go; steel blocks never touch, so no brick is ever closed in. A random game
  has no last level. Its record is kept apart: best score and most levels cleared (`random` in
  `games.bricks.best`).

### Changed

- **Save format.** `games.bricks.save` now stores `set` (`classic` or `random`). Saves from 1.0 have no `set`
  and load as classic games; the format version stays 1.

## 1.0.0 — 2026-12-11

First version.

- Brick breaker on a 480 × 640 field: paddle bounce angle by contact point, bricks of 1–3 hits and steel,
  speed-up during a rally and per level, three balls (five on Easy).
- Eight original levels that unlock as they are cleared; Easy, Normal and Hard.
- Power-ups: wide paddle, three balls, slow ball, extra ball.
- Mouse, touch and keyboard; trail and sparks; sounds; best score (`games.bricks.best`); saved game
  (`games.bricks.save`, format version 1); both themes; tests.
