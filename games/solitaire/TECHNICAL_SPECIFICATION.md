# Solitaire — technical specification

> Solitaire · v1.0.0

## Files

| File | Role |
| --- | --- |
| `src/core.js` | Cards, the seeded deal, drawing, legal moves, scoring, tap targets, hints, safe moves, finishing, save checks |
| `src/app.js` | 52 card buttons with SVG suits, layout, taps and drags, undo, hints, finish, timer, records, sounds, storage |
| `src/template.html` | HUD, table, actions, panels |
| `src/styles.css` | Felt, slots, card faces and backs (CSS only), hint and drag states |
| `tests/core.test.mjs` | Deal, drawing and recycling, building rules, runs, foundations, tap targets, hints, safe moves, finish, saves |
| `tests/e2e.test.mjs` | Real browsers: deal, stock, tap, a refused tap, drag, undo, hint, Finish to a win, Draw 3 |

## Model

- A card is 0–51: suit `⌊card / 13⌋` (spades, hearts, diamonds, clubs), rank `card % 13 + 1`.
- The state is plain JSON: `{ draw, stock, waste, foundations[4], tableau[7], hidden[7], score, moves, passes }`.
  Piles list cards bottom to top; `hidden[col]` counts the face-down cards at the bottom of a column.
- Every rule returns a new state (`drawCards`, `move`), or null when the move is not allowed; the app keeps the
  previous states for Undo (up to 300).
- **Deal.** Fisher–Yates with `createRng(seed)`. Deals are random; not every deal can be won.
- **Tap target** (`bestTarget`): the card's foundation if it fits; else the first column with cards that takes it;
  else an empty column — but never a king that already heads a column of its own.
- **Hint** (`findHint`): a card to a foundation; a whole face-up run that uncovers a card; the waste card to a
  column; a run to another column; else turn the stock.
- **Safe moves** (`safeHome`): an ace or a two, or a card whose two other-colour foundations are at least one rank
  below it, so no card can still need it to build on.

## Drawing the cards

The cards are buttons with three parts: two corners (rank and a small suit) and a centre (a large suit; a framed
letter on J, Q, K). Suits are SVG shapes made in code (`createSvg`): a heart and a spade from Bézier curves, a
diamond, and a club from three circles and a stem. Card backs are CSS gradients. Sizes follow the table's width
(`--cw`, `--ch`); cards are placed with `--x` / `--y` and glide between piles with a CSS transition. Columns
squeeze their face-up step when they would run past the screen.

## Storage

| Key | Content |
| --- | --- |
| `games.solitaire.save` | `{ version: 1, active, seed, state, hints, elapsed, won }` (checked: every card once, foundations in order) |
| `games.solitaire.settings` | `{ draw, auto, sound }` |
| `games.solitaire.best` | `{ played, won, draw1: { time, moves, score }, draw3: { … } }` |

## Tests

```sh
npm run test -- solitaire
```

## Limits

- Undo history is not saved: after a reload, undo starts from there.
