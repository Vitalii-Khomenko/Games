# Spider — technical specification

> Spider · v1.0.0

## Files

| File | Role |
| --- | --- |
| `src/core.js` | Two-deck ids and their faces by number of suits, the seeded deal, runs, moves, finished runs, dealing, tap targets, the table value, hints, save checks |
| `src/app.js` | 104 card buttons (cards kit, made again when the number of suits changes), layout, taps and drags, help on/off, dealing, undo, hints, records, sounds, storage |
| `src/template.html` | HUD (score, moves, time, runs), table, actions, suits, options, rules |
| `src/styles.css` | Table height, larger corners for narrow cards, the stock and finished-run slots; cards and felt come from `shared/cards/cards.css` |
| `tests/core.test.mjs` | Deal shape, faces for 1/2/4 suits, building and runs, a finished run leaving, dealing rules, tap targets, hints (reveal first, deal, no back-and-forth over a whole game), saves |
| `tests/e2e.test.mjs` | Real browsers: a game, dealing by click and `D`, undo, two suits, a tap moving a run and turning a card, the empty-column rule, a drag, a hint, help off, the eighth run and the win |

## Model

- **Cards.** Ids 0–103. `faceOfId(id, suits)`: rank `id % 13 + 1`; suit spades for 1 suit, spades or hearts by
  `⌊id / 13⌋ mod 2` for 2, the four suits by `⌊id / 13⌋ mod 4` for 4 — always eight of each card. Faces are the
  cards kit's (0–51), so the same drawing and court portraits serve.
- **State** (plain JSON): `{ suits, stock, tableau[10], hidden[10], done, score, moves }`; `done` holds each
  finished run (13 ids, king first), so a saved game can be checked card by card.
- **Moves** (`move`): a run of `count` cards in one suit (`runLength`) onto a card one rank higher of any suit, or into
  an empty column. After each move or deal, `tidy` takes off any king-to-ace run in one suit (+100) and turns over
  the card it uncovers.
- **Deal** (`dealRow`): one card from the stock onto every column, refused while a column is empty (`dealBlock`).
- **Tap target** (`bestTarget`): a column whose top card is one higher in the same suit, else any one higher, else an
  empty column — never a whole column into an empty one.

## Hints

1. A move that turns a card over or finishes a run, the best one by table value.
2. Else a breadth-first search of up to 2,500 tables, 6 moves deep, over `usefulMoves` (no pointless moves: not off
   a card it already follows unless the suit gets better, not splitting a run onto another suit, not into an empty
   column unless it uncovers something). A line ends where it turns a card over, so the search never uses a card
   the player cannot see. The hint is the first move of the line with the highest `tableValue` (finished runs
   × 100, −12 per face-down card, an empty column 9 once the stock is out or 2 before, +3 per card on the next rank of
   its own suit, +1 of another), ties to the line whose first move gains most on its own.
3. Else deal; else, with an empty column blocking the deal, fill it with the card that costs least; else nothing.

Tables from the last eight states of the game (`recent`) count as seen, so hints do not send cards back and forth.
Played only by its own hints in Node, one suit wins about a quarter of deals and two suits about a tenth; a hint
takes 2–5 ms.

## Storage

| Key | Content |
| --- | --- |
| `games.spider.save` | `{ version: 1, active, seed, state, hints, elapsed, won }` (checked: every id once, finished runs king to ace in one suit, whole deals in the stock) |
| `games.spider.settings` | `{ suits, assist, sound }` |
| `games.spider.best` | `{ s1, s2, s4 }`, each `{ played, won, time, score }` |

## Tests

```sh
npm run test -- spider
```

## Limits

- Undo history is not saved: after a reload, undo starts from there.
- Not every deal can be won, and hints are a help, not a solver.
