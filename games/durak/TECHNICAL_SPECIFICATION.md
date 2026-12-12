# Durak — technical specification

> Durak · v1.0.0

## Files

| File | Role |
| --- | --- |
| `src/core.js` | The 36-card deck, beating, the round as a state machine (who acts, legal actions, play, the end of a round, drawing, who is out), the computer players, the end-game search, save checks |
| `src/app.js` | Seats, the deck and its trump card, the table, the discard pile, your hand; taps, the computer's turns on a timer, messages, records, storage |
| `src/template.html` | HUD (turn, trump, deck, won–lost), table, actions, new-game panel, options, rules |
| `src/styles.css` | Seat labels, the turned trump card, playable and beatable marks; cards and felt come from `shared/cards/cards.css` |
| `tests/core.test.mjs` | Dealing, beating, a whole round, taking with cards added after, limits, transfer, the end and a draw, legal moves at every level for 2–4 players, normal against easy, the end-game search, saves |
| `tests/e2e.test.mjs` | Real browsers: the deal, your attack and the computer's answer, defending with help, taking, help off, a transfer, the end dialog |

## Cards

Faces from the cards kit (`shared/cards/`, listed in `game.json` `"kits"`), the deck Solitaire, FreeCell and Spider
use. The 36 cards are the faces of rank six to king and the aces; `power` puts the ace above the king (14).

## Model

State (plain JSON): `{ players, transfer, hands, deck, trumpCard, trump, table: [{ a, d }], attacker, defender, taking,
passed, limit, out, discard, known, over, loser, bouts }`.

- **Who acts** (`actorOf`): on an empty table the attacker attacks; with a card unbeaten (and no take), the defender
  defends; otherwise the next player in `throwOrder` (the attacker, then round the table, never the defender) who
  has not passed may add a card.
- **Legal actions** (`legalActions`): attack or add (`canThrow`: a rank on the table, the table under `limit`, never
  more unbeaten cards than the defender holds), pass; defend a card it beats (`beats`), transfer (`canTransfer`), take.
- **Play** (`play`): returns a new state or null. A defence lets everyone add again (a new rank is on the table).
  After each action `settle` passes for players who have nothing they may add, and ends the round when nobody is
  left to act: the cards go out or to the defender, everyone draws to six (the attacker first, the defender last),
  players without cards are out once the deck is gone, the next attacker is the defender (or the one after them when
  they took), and the game ends when one player — the durak — or nobody is left.
- `limit` is six, or the defender's hand at the start of the round if smaller. After a transfer it is the new
  defender's hand.
- `known[p]`: cards everyone saw player p pick up, until p plays them. The computer uses only this, its own hand and
  what is on the table or discarded — never the deck or another hand.

## Computer players

- **Easy**: attacks with one of its three cheapest cards, defends with any card that beats, adds at random.
- **Normal**: attacks with its cheapest card (trumps cost 13 more; a card it holds twice is cheaper, it can add the
  other). Defends with a plan that beats the strongest attack with the cheapest card first; takes when the plan
  needs a trump of jack or higher, or two trumps, while more than eight cards are in the deck and the table is small;
  passes an attack on with a plain card of jack or lower in the transfer game. Adds plain cards up to ten (jack when
  the defender takes), and anything once the deck is gone.
- **Hard**: as normal, and also prefers attacks that the defender is known not to beat. With two players left and no
  deck, every card is known, so `endgameAction` searches the rest of the game (alpha–beta over win/draw/loss,
  positions remembered, at most 30,000 positions) and plays a winning line when there is one.
- Measured in Node over 400 games of two players: normal loses to easy about 1 game in 10; hard against normal
  loses about 45 % to normal's 55 %. A hard move takes 9 ms on average, 170 ms at most.

## Storage

| Key | Content |
| --- | --- |
| `games.durak.save` | `{ version: 1, active, level, counted, state }` (checked: all 36 cards once, the trump, the seats) |
| `games.durak.settings` | `{ players, level, transfer, assist, fast, sound }` |
| `games.durak.best` | `{ played, won, lost, draws, streak, bestStreak }` |

A game counts once you have made a move. Starting a new one before the end counts as a loss (the game asks first).

## Tests

```sh
npm run test -- durak
```

## Limits

- No "first round at most five cards" rule, no showing a trump to transfer, no cheating variants.
