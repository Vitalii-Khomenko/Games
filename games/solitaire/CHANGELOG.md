# Changelog — Solitaire

## 1.1.0 — 2026-12-12

- Court cards have pictures: twelve original portraits (jack, queen and king of each suit) fill the card, with the
  rank and suit corners on top. Made for this game with Gemini (Nano Banana) through Antigravity; the prompts
  are in `assets/ART_NOTES.md`. Embedded in the page as WebP (about 150 KB in all).

## 1.0.1 — 2026-12-12

- Fixed: a mouse click (or a tap) on the stock did nothing while it held cards — only `D` and `Enter` turned
  them. A press on the stock now turns cards for mouse, touch and pen.

## 1.0.0 — 2026-12-12

First version.

- Klondike with Draw 1 and Draw 3, cards drawn in CSS with SVG suit shapes.
- Tap or drag to move, undo, hints, safe cards home by themselves, Finish, standard scoring.
- Records per draw mode (`games.solitaire.best`), saved game (`games.solitaire.save`, format version 1), sounds,
  both themes, tests.
