# Changelog — Solitaire

## 1.2.1 — 2026-12-12

- The cards (drawing, court pictures, styles) moved to the shared cards kit in `shared/cards/`, so FreeCell and
  the next card games use the very same deck. Nothing changes in play.

## 1.2.0 — 2026-12-12

- Help can be switched off (Options → Help) for classic play: a tap only picks a card (or a run) up and a second
  tap on a pile puts it down; nothing goes home by itself; Hint and Finish are hidden. Drag works as before; `Esc`
  or a second tap on the same card puts a picked card back. Empty columns and foundations are now buttons, so the
  keyboard can put a card there too. Help stays on by default.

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
