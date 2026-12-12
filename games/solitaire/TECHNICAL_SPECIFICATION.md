# Solitaire — technical specification

> Solitaire · v1.2.1

## Files

| File | Role |
| --- | --- |
| `src/core.js` | The seeded deal, drawing, legal moves, scoring, tap targets, hints, safe moves, finishing, save checks |
| `src/app.js` | 52 card buttons (from the cards kit), layout, taps and drags, undo, hints, finish, timer, records, sounds, storage |
| `src/template.html` | HUD, table, actions, panels |
| `src/styles.css` | The table height and the stock; felt, slots, cards, hint and drag states are in `shared/cards/cards.css` |
| `tests/core.test.mjs` | Deal, drawing and recycling, building rules, runs, foundations, tap targets, hints, safe moves, finish, saves |
| `tests/e2e.test.mjs` | Real browsers: deal, stock, tap, a refused tap, drag, undo, hint, help off (pick and put), Finish to a win, Draw 3 |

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

The cards come from the **cards kit** (`shared/cards/`, listed in `game.json` `"kits"`), shared with FreeCell:
`cards.js` (suits, ranks, names, shuffle), `faces.js` (`makeCardElement`, `suitIcon`) and `cards.css`. The cards are buttons with three parts: two corners (rank and a small suit) and a centre (a large suit; a framed
letter on J, Q, K when there is no picture). Suits are SVG shapes made in code (`createSvg`): a heart and a spade from Bézier curves, a
diamond, and a club from three circles and a stem. Card backs are CSS gradients. Sizes follow the table's width
(`--cw`, `--ch`); cards are placed with `--x` / `--y` and glide between piles with a CSS transition. Columns
squeeze their face-up step when they would run past the screen.

## Help on and off

- **Help on** (`settings.assist`, the default): a tap moves a card to its `bestTarget`; safe cards go home by
  themselves when `auto` is on; Hint and Finish are there.
- **Help off** (classic play): a tap picks a card up (`picked = { from, cards }`, marked `.picked`) and the next tap
  on a card or an empty slot puts it on that pile with `move`; a wrong pile shakes and puts it back, as do a second
  tap on the same card and `Esc`. `after()` does nothing more than render and save; Hint, Finish and the auto switch
  are hidden or disabled, and `H` does nothing. Foundation and column slots are buttons (`.slot.pile`,
  `data-pile`, `data-index`) in the tab order only while help is off. A drag works the same either way.

## Court-card pictures

- `shared/cards/art/{jack,queen,king}-{spades,hearts,diamonds,clubs}.webp`, 240 × 320, about 13 KB each. The build
  embeds a kit's `art/` pictures as data: URIs in `GAME_ASSETS` (STYLE_GUIDE.md §8); `makeCardElement` puts the
  picture in an `<img>` that fills the card, under the corners.
- Made with Gemini (Nano Banana image model) through Antigravity, from a brief that asked for original artwork
  (no copied deck), a fixed palette and no text; two anchor portraits set the style, the other ten used them as
  references. The prompts and the post-processing are in [`shared/cards/ART_NOTES.md`](../../shared/cards/ART_NOTES.md).
- To replace them: put new 3 : 4 PNGs with the same names in a folder and run
  `node scripts/import-art.mjs solitaire <folder>`, move the files to `shared/cards/art/`, then `npm run build`.

## Storage

| Key | Content |
| --- | --- |
| `games.solitaire.save` | `{ version: 1, active, seed, state, hints, elapsed, won }` (checked: every card once, foundations in order) |
| `games.solitaire.settings` | `{ draw, assist, auto, sound }` |
| `games.solitaire.best` | `{ played, won, draw1: { time, moves, score }, draw3: { … } }` |

## Tests

```sh
npm run test -- solitaire
```

## Limits

- Undo history is not saved: after a reload, undo starts from there.
