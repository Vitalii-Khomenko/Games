# FreeCell — technical specification

> FreeCell · v1.0.0

## Files

| File | Role |
| --- | --- |
| `src/core.js` | Numbered deals, runs and how many cards a move may carry, legal moves, tap targets, safe moves, the solver, hints, save checks |
| `src/app.js` | 52 card buttons (cards kit), cells, foundations and columns as buttons, layout, taps and drags, help on/off, undo, restart, hints, records, sounds, storage |
| `src/template.html` | HUD (deal, moves, time, home), table, actions, deal form, options, rules |
| `src/styles.css` | Table height, free cells, the deal form; cards and felt come from `shared/cards/cards.css` |
| `tests/core.test.mjs` | Deal #1, deck checks, runs and room to move, building rules, tap targets, safe moves, the solver on real deals, stuck tables, saves |
| `tests/e2e.test.mjs` | Real browsers: a deal, a deal by number, a hint, taps to a column, an empty column and a cell, undo, a drag to a cell, help off, a win |

## Cards

The game lists `"kits": ["cards"]` in `game.json`: the build adds `shared/cards/cards.js` (suits, ranks, names),
`shared/cards/faces.js` (`makeCardElement`, `suitIcon`), `shared/cards/cards.css` and the court pictures in
`shared/cards/art/` — the deck Solitaire uses. A card is a face 0–51: suit `⌊face / 13⌋` (spades, hearts,
diamonds, clubs), rank `face % 13 + 1`.

## Model

- State (plain JSON): `{ deal, cells[4] (face or null), foundations[4] (by suit), tableau[8], moves }`. Columns list
  cards bottom to top. A place is `{ pile: 'cell' | 'foundation' | 'tableau', index, count }`.
- **Deals** (`deal(number)`): the linear congruential generator `seed = (seed × 214013 + 2531011) mod 2³¹`,
  `rand = seed >> 16`, picks cards from a deck ordered A♣ A♦ A♥ A♠ 2♣ … and lays them out row by row over eight
  columns — the numbering in common use, so deal numbers match other FreeCell games. Checked against deal #1.
- **Room to move** (`maxMovable`): (free cells + 1) × 2^(empty columns), one empty column fewer when the run lands in
  one. `move` refuses a longer run; the app explains why.
- **Tap target** (`bestTarget`): home if it fits; else a column with cards; else an empty column (never a whole
  column into another empty one); else a free cell for a single card.
- **Safe moves** (`safeMove`): an ace or a two, or a card whose two other-colour foundations are at least one rank
  below it.
- **Stuck** (`isStuck`): no legal move at all (`legalMoves` is empty); the table dims and the status says so.

## Solver and hints

- `solve(state, budget)`: best-first search over positions, at most `budget` positions (25,000 for a hint).
  Safe cards go home after every move (`settle`), which removes most of the search. Moves tried (`legalMoves`):
  home; a cell card onto a column or into one empty column; the run that fits onto another column, or the longest
  movable run and a single card into one empty column; a top card into a cell. Positions are keyed with cells and
  columns sorted, so the same position in another order is seen once.
- Score to sort by: 6 per card not home, 3 per used cell, −4 per empty column, 2 per card not following the one
  under it, and the depth of the next cards each foundation needs; half a point per move already made.
- Measured in Node on deals 1–100 and 1000–1299: 97–98 % solved within 40,000 positions, about 30 ms on average,
  about 1 s at worst. Deal #11982 has no solution and runs out the budget.
- `findHint`: the first move of the solver's line (`sure: true`), else the best-looking legal move (home, onto a
  column, into an empty column, to a cell) with `sure: false`, and the status says no sure win was found.
- The hint runs on the page's thread after a 30 ms pause that lets "Thinking…" show.

## Help on and off

As in Solitaire: help on (default) — a tap moves a card to `bestTarget`, safe cards go home by themselves when `auto`
is on, Hint is there. Help off — a tap picks a card up (`.picked`) and the next tap on a card, a cell, a foundation
or an empty column puts it there; `Esc` or a second tap on the same card puts it back. A drop or a put on the
foundation row goes to the card's own suit; a drop on a full cell goes to the first free one.

## Storage

| Key | Content |
| --- | --- |
| `games.freecell.save` | `{ version: 1, active, state, hints, elapsed, won }` (checked: deal number, every card once, foundations in order) |
| `games.freecell.settings` | `{ assist, auto, sound }` |
| `games.freecell.best` | `{ played, won, streak, bestStreak, time, moves }` |

A deal counts as played with the first move the player makes. Leaving a played deal unfinished for another one
ends the streak (the game asks first); restarting the same deal does not.

## Tests

```sh
npm run test -- freecell
```

## Limits

- Undo history is not saved: after a reload, undo starts from there.
- The solver gives up on a few hard deals within its budget; the hint then says it found no sure way.
