# Durak

The card game everyone in Russia grows up with: beat what you are attacked with, or take it — and do not be the
last one holding cards, the *durak* (the fool). Play against one, two or three computer players.

**Play:** [apps/durak.html](../../apps/durak.html) · part of [Games](../../README.md)

| Dark | Light | Phone |
| --- | --- | --- |
| ![Durak, dark theme](docs/screenshot-dark.png) | ![Durak, light theme](docs/screenshot-light.png) | ![Durak on a phone](docs/screenshot-mobile.png) |

## Rules

- 36 cards, six to ace. Six each; the card under the deck shows the **trump** suit. The lowest trump attacks first.
- The **attacker** plays a card. The **defender** beats it with a higher card of the same suit, or with any trump; a
  trump is beaten only by a higher trump.
- The other players may **add** cards of any rank already on the table (attack or defence), up to six in a round and
  never more than the defender can answer.
- Everything beaten: the cards go out, and the defender attacks next. Otherwise the defender **takes** every card on
  the table (the others may still add some) and loses the turn to attack.
- After each round everyone draws back up to six — the attacker first, the defender last — while the deck lasts.
  Once it is gone, a player with no cards is out and safe. The last player holding cards is the durak; if the last
  cards go out together, it is a draw.
- **Transfer game** (option): before beating anything, the defender may add a card of the same rank and pass the
  whole attack to the next player, who must hold enough cards to answer it.

## Features

| Feature | |
| --- | --- |
| **2, 3 or 4 players** | You and one to three computer players (Ivan, Olga, Misha) |
| **Throw-in or transfer** | Podkidnoy, the classic; or Perevodnoy, where an attack can be passed on |
| **Three levels** | Easy plays whatever it may. Normal keeps its trumps, takes cheap cards rather than spend a high trump early, adds only low cards. Hard also counts cards and, once the deck is gone, plays the end game out exactly |
| **Help** | Marks the cards you can play; a tap plays where it can (switch off to choose the card to beat yourself) |
| **Quick opponents** | The computer moves at twice the speed |
| **Records** | Games won, times durak, draws, winning streak |
| **Saved game** | Leave and come back: the game is where you left it |

## Controls

| Action | Touch / mouse | Keyboard |
| --- | --- | --- |
| Attack or add a card | Tap it | `Tab` to it, `Enter` |
| Beat a card | Tap your card (help on, if it has one place); else tap your card, then the card to beat | `Enter` on your card, `Tab` to the card to beat, `Enter` |
| Take · done · transfer · new game | Take · Done · Transfer · New game | `T` · `D` · `R` · `N` (`Esc` puts a picked card back) |

## More

- [Technical specification](TECHNICAL_SPECIFICATION.md)
- [Changelog](CHANGELOG.md) · [Roadmap](ROADMAP.md)
