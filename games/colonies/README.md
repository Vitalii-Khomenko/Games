# Colonies

A small turn-based strategy game on an alien planet, in the spirit of the classic 4X games: rival colony
expeditions land on an untamed world. Explore it, found colonies, mine ore and crystals, research, build an army —
and take every rival colony, or finish the Uplink first. One to three computer factions; a game takes an evening.

**Play:** [apps/colonies.html](../../apps/colonies.html) · part of [Games](../../README.md)

| Dark | Light | Phone |
| --- | --- | --- |
| ![Colonies, dark theme](docs/screenshot-dark.png) | ![Colonies, light theme](docs/screenshot-light.png) | ![Colonies on a phone](docs/screenshot-mobile.png) |

## How it plays

- **Explore.** The map starts dark. Scouts see far and move fast. Alien ruins give research, ore, a map of the land
  around or a lost survey crew. Native **xeno beasts** come out of their nests and attack whatever is near.
- **Expand.** A colony of size 2 or more builds a **colonist**, who founds a new colony at least three tiles from any
  other. Each colony claims the land around it — a wider ring from size 3 — and works its best tiles.
- **Exploit.** Tiles give **food** (growth), **ore** (building) and **science** (research). **Engineers** build farms,
  mines and crystal extractors on your land. A colony's **focus** (balanced, food, ore, science) steers which tiles
  it works. Each colony supports two units, plus one per person; every unit over that costs a point of ore a turn.
- **Research.** Thirteen technologies in four tiers unlock units, buildings and improvements. Tanks, walkers and the
  Uplink also need **crystal**: an extractor on a crystal field in your land.
- **Fight.** Attack and defence, health, terrain (forest and hills ×1.5, mountains ×2), fortifying (+25 %), colony
  walls (×1.25, ×2 with a shield dome) and veterans (+25 % after two kills) all count, and the preview shows the result
  before you commit. Artillery shoots from two tiles away and is not hit back. Drones fly over lakes and mountains.
  Moving next to an enemy ends the move. A melee winner moves into the tile — and takes a colony on it.
- **Win** by taking every rival colony, or by completing the **Uplink** (after Quantum link). If no one has by the
  last turn, the best score — people, colonies, buildings, technologies, improvements — wins.

## Units

| Unit | Cost | Attack / defence / moves | Needs |
| --- | --- | --- | --- |
| Scout | 20 | 1 / 1 / 3, sees 3 | — |
| Engineer | 30 | — / 1 / 2 | — |
| Colonist | 40 and a person | — / 1 / 2 | size 2 |
| Trooper | 25 | 2 / 3 / 1 | — |
| Raider | 35 | 3 / 1 / 3 | Hover drive |
| Artillery | 45 | 4 / 1 / 1, range 2 | Ballistics |
| Tank | 60 | 5 / 4 / 2 | Armour, crystal |
| Drone | 50 | 3 / 1 / 4, flies | Flight |
| Walker | 90 | 7 / 6 / 2 | Robotics, crystal |

## Features

| Feature | |
| --- | --- |
| **Three maps** | Small (16 × 12, two factions, 100 turns), medium (22 × 15, three, 120) and large (28 × 19, four, 140); a new planet every game |
| **Computer factions** | They explore, settle, build engineers and improvements, research, keep garrisons, and attack when they are stronger. Easy rivals produce a quarter less; hard ones 30 % more and take closer fights |
| **Fog of war** | Unexplored land is dark; land out of sight is dimmed and hides units |
| **Colony panel** | Food, ore, science, growth, focus, what is being built and how long it takes |
| **Records** | Games won and lost, best score, fastest win |
| **Saved game** | Leave and come back: the game is where you left it |

## Controls

| Action | Touch / mouse | Keyboard |
| --- | --- | --- |
| Pick a unit or colony | Tap it (tap a unit in a colony again for the colony) | `N` next unit |
| Move | Tap a lit tile | — |
| Attack | Tap a red tile to see the odds, tap again to attack | — |
| Fortify or skip · found a colony | Fortify / Skip · Found colony | `F` · `B` |
| End the turn | End turn | `E` |
| Zoom · deselect | − / + | `−` `+` · `Esc` |

## More

- [Technical specification](TECHNICAL_SPECIFICATION.md)
- [Changelog](CHANGELOG.md) · [Roadmap](ROADMAP.md)
- Sprites: [assets/ART_NOTES.md](assets/ART_NOTES.md)
