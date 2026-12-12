# Changelog — Mahjong

## 1.1.0 — 2026-12-12

- Random boards: a third mode (Play → Random) makes up a new layout every game, with a name, in three
  difficulties — Easy (24–48 tiles, 1–2 layers), Medium (50–88, 2–3), Hard (90–144, 3–4). Mirrored shapes
  (block, diamond, hourglass, steps) with layers that shrink to the middle, some set half a tile over, a few holes.
  Every random board can be cleared, like the others. Best time, best score and boards cleared per difficulty.
- Save format: `difficulty` added to the save and settings, `random` to the records (older saves still load).

## 1.0.0 — 2026-12-12

- First version: mahjong solitaire with ten campaign layouts (24 to 144 tiles, up to five layers) and a daily
  challenge seeded by the date.
- Deals that can always be cleared: built backwards from a clearing order.
- A four-slot holding tray, combos for quick pairs, hints (tray included), undo, shuffle (solvable again when the
  shape allows it), pause.
- 42 original tile faces made for this game by Antigravity (Gemini) as vector art; methods in `assets/ART_NOTES.md`.
- Dim blocked tiles and corner numbers, both optional; keyboard play; saved game and records.
