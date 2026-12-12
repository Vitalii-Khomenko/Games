# Mahjong — technical specification

> Mahjong · v1.1.0

## Files

| File | Role |
| --- | --- |
| `src/core.js` | The 42 faces and what pairs, the ten layouts, random layouts, neighbour geometry, the solvable deal, free tiles, pairs and combo, the tray, hints, shuffle, daily seed, save checks |
| `src/app.js` | Tile buttons placed by layer, the tray, picking and pairing, undo, hint, shuffle, pause, campaign and daily, records, sounds, storage |
| `src/template.html` | HUD, tray, board, actions, panels |
| `src/styles.css` | Jade table, ivory tiles with a 3D edge (CSS only), selected, hint, blocked and removed states, combo badge, pause cover |
| `assets/*.webp` | The 42 tile faces (see below) |
| `tests/core.test.mjs` | Faces and pairing, layouts, random boards, free rules, seeded deals, clearability by search, combo, tray, hints, shuffle, daily, saves |
| `tests/e2e.test.mjs` | Real browsers: free and blocked tiles, a pair and undo, the tray (and keyboard), hint, shuffle, pause, a cleared level opening the next, daily, random boards and their reload |

## Model

- **Faces** are 0–41: dots 1–9, bamboo 1–9, characters 1–9, the four winds, the three dragons, four flowers, four
  seasons. `matchKey` makes all flowers one kind and all seasons another; `canPair` compares keys. A full set is 144
  tiles: four of each of the 34 kinds, one of each flower and season.
- **Layouts** (`LAYOUTS`) are lists of `[x, y, z]` in half-tile steps: a tile covers `x..x+1`, `y..y+1` on layer
  `z`, so tiles can sit half a tile over. They are written as rows of `#` per layer with an offset in tiles (which
  may be a half) and expanded by `layer()`. `geometry(id)` lists for every position the tiles `above` it (any higher
  layer, overlapping), and its `left` and `right` neighbours (same layer, touching).
- **Free**: nothing above, and no neighbour on the left or none on the right.
- **State** (plain JSON): `{ layout, faces[], tray[4], score, combo, lastAt, moves, shuffles }`. `faces[i]` is the
  face at position `i` or −1 when gone; a tray slot is `null` or `{ face, pos }` (where it came from). Every rule
  returns a new state or null; the app keeps the previous states for Undo (up to 300).

## Random boards

`randomLayout(difficulty, seed)` makes a layout up, mirrored left to right (`DIFFICULTIES` gives the ranges):

1. A base `w × h` tiles in one of four shapes — a block with a notch here and there, a diamond, an hourglass, or
   steps (a random walk of how far each row is cut in) — with a few mirrored holes on Medium and Hard.
2. Layers above (`upperLayer`): every tile that lies wholly over the layer below and keeps 1–2 half-tiles from its
   left and right edges and 1–3 from top and bottom, on the half-tile grid that keeps it centred — so each layer
   shrinks towards the middle and some sit half a tile over. Sometimes a mirrored hole.
3. On Hard, sometimes a lone tile on each side (like the turtle's). An odd count loses its topmost middle tile.
4. Kept only if the tile count and number of layers are in the difficulty's range; else another try (up to 80).

The id is `random-<difficulty>-<seed>`, so a save needs nothing more: `layoutById` rebuilds the layout from it
(cached). The name ("Misty Garden") comes from the same seed. `dealRandom` deals it with `deal`; if a shape cannot
be dealt clearable, it moves on to the next seed.

## The deal: always clearable

`arrange` works on the board as if it were full: it takes two free positions, gives them a pair, lifts them, and
repeats until the board is empty. That order is itself a way to clear the board, so the deal can always be
cleared. It prefers higher tiles a little, so the end is not one tall stack; if only one tile is free it tries again
(up to 60 times; in practice the first or second try works on every layout). Smaller layouts take a random subset
of the 72 pairs of a full set. The unit tests clear deals by depth-first search to prove it.

**Shuffle** puts the tray tiles back at their places, pairs up the faces left (by kind), and runs `arrange` on the
positions still filled. A few end shapes cannot be cleared whatever the faces (two tiles left in one stack); then it
simply mixes the faces — the tray still solves that case.

## Pairs, combo, tray, hints

- `takePair(state, a, b, now)` takes two free matching tiles, from the board (`{ pos }`) or the tray (`{ slot }`).
  `now` is the game clock in ms: a pair within `COMBO_MS` (4 s) of the last raises the combo; points are
  `10 × combo`.
- `toTray(state, pos, slot)` moves a free board tile to an empty slot. Tray tiles are always free.
- `findHint`: the first pair (tray pairs first, as they free a slot); else a free tile for the tray — the one that
  covers or shuts in most tiles; else "shuffle". `isStuck`: no pair, and the tray is full or has nothing to take.
- **Daily**: `daySeed(day)` is an FNV-1a hash of `mahjong:YYYY-MM-DD`; `dayLayout(day)` picks one of the eight
  larger layouts from it. The deal comes from the same seed, so every device gets the same board.

## Drawing the board

Tiles are buttons, created once per layout and placed with `--x` / `--y` (`translate`). The tile width fits the
layout into the frame's width and about two thirds of the window height (at most 88 px); the height is 1.3 × the
width. Each layer is drawn 12 % of a tile up and left of the one below, and a tile's 3D edge is a box shadow to the
lower right, so stacks read as stacks. Stacking order is `z`, then `y`, then `x`. A removed tile fades and shrinks
(`.gone`); blocked tiles are dimmed when that option is on. The tray shows the same faces in four slots.

## Tile faces

- `assets/<face>.webp`, 180 × 240, 2–7 KB each, about 170 KB in all; embedded by the build as data: URIs in
  `GAME_ASSETS` (STYLE_GUIDE.md §8). The picture has a white background and is drawn with `mix-blend-mode:
  multiply`, so the ivory tile shows through. Without a picture, a tile shows its mark in large type.
- Made by Antigravity (Gemini) from a brief asking for original artwork, a fixed palette and exact counts. All 42
  were drawn as SVG by its own generator scripts (the characters with a brush-stroke engine, no fonts) and rendered
  to PNG; the image model it tried for the bird, flowers and seasons was out of quota, so those are vector art too.
  Methods and the prompts it tried: [`assets/ART_NOTES.md`](assets/ART_NOTES.md). Every face was checked by eye for
  the right count and character.
- To replace them: put 3 : 4 PNGs named like the files in a folder and run
  `node scripts/import-art.mjs mahjong <folder> --size 180x240 --quality 80`, then `npm run build`.

## Storage

| Key | Content |
| --- | --- |
| `games.mahjong.save` | `{ version: 1, active, mode, level, difficulty, day, seed, state, hints, elapsed, won }` (checked: layout known, faces in range, tray places empty, every kind in pairs) |
| `games.mahjong.settings` | `{ mode, level, difficulty, dim, marks, sound }` |
| `games.mahjong.best` | `{ random: { easy \| medium \| hard: { won, time, score } }, reached, levels: [{ time, score } \| null] × 10, daily: { "YYYY-MM-DD": { time, score } } }` (the last 60 days) |

## Tests

```sh
npm run test -- mahjong
```

## Limits

- Undo history is not saved: after a reload, undo starts from there.
- On a phone held upright the widest layouts (the turtle is 15 tiles across) have small tiles; turn the phone.
