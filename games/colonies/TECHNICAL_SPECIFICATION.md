# Colonies — technical specification

> Colonies · v1.0.0

## Files

| File | Role |
| --- | --- |
| `src/core.js` | Hexes, map generation, the game state, yields, growth, building, research, movement, combat, capture, xenos, turns, victory, the computer factions, save checks |
| `src/app.js` | The SVG map (terrain, deposits, territories, fog, marks, colonies, units), selection and orders, the selection panel, research and factions panels, turns, the end dialog, records, storage |
| `src/template.html` | HUD (turn, science, colonies, score), map with zoom, selection panel, turn buttons, research, factions and events, new game, options, rules |
| `src/styles.css` | Terrain and team colours, fog, reach and target marks, unit rings and health bars, the selection panel and lists |
| `assets/*.webp` | 26 sprites (units, colonies, buildings, terrain features), embedded by the build in `GAME_ASSETS` |
| `tests/core.test.mjs` | Hexes, new games for every size, movement rules, combat and its preview, conquest, founding, engineers, growth and building, research, upkeep, Uplink and score victories, whole computer games, saves |
| `tests/e2e.test.mjs` | Real browsers: a new game, research and build choices, moving, the end-turn question, an attack, founding with a key, the Uplink victory, restore, zoom, theme, phone width |

## Map

Pointy-top hexes in "odd-r" offset layout (odd rows shifted right); a tile is `y × w + x`. `neighbours`,
`distance` (through cube coordinates) and `within` work on indices.

`generateMap(w, h, seed)` blends two value-noise layers for height and one for moisture: lakes below 0.24, mountains
above 0.8, hills above 0.66; then forest (wet), dunes (dry), a few craters, and plains. Deposits are rolled per land
tile: ore (6 %), crystal (4 %), ruins (2.5 %), nests (1.5 %). `newGame` retries the map until `pickStarts` finds
starting tiles on plains, dunes or hills with at least 15 land tiles within two steps, spread at least 45 % of the
map's shorter side apart; no nest within four tiles of a start.

| Terrain | Food / ore / science | Move cost | Defence |
| --- | --- | --- | --- |
| Moss plain `p` | 2 / 1 / 0 | 1 | ×1 |
| Dunes `d` | 1 / 1 / 0 | 1 | ×1 |
| Fungus forest `f` | 1 / 2 / 0 | 2 | ×1.5 |
| Hills `h` | 1 / 2 / 0 | 2 | ×1.5 |
| Mountain `m` | 0 / 1 / 0 | — | ×2 |
| Lake `w` | 2 / 0 / 0 | — | ×1 |
| Crater `c` | 0 / 1 / 1 | 1 | ×1 |

Deposits add ore +1 or crystal science +1. Improvements: farm +2 food (plains, dunes, craters), mine +2 ore
(hills or ore; +1 more with Deep core), extractor +1 ore +2 science (crystal; also the source of crystal).

## State

Plain JSON: `{ version, seed, size, level, w, h, turn, maxTurns, terrain (string), feature[], improvement[], claim[],
factions: [{ name, color, human, alive, tech[], research, progress, explored (string of 0/1), score }], colonies:
[{ id, name, owner, at, size, food, build, progress, buildings[], focus, capital, founded }], units: [{ id, type,
owner (−1 = xeno), at, hp, moves, fortified, vet, kills, task, attacked }], nextId, names, log: [{ turn, to, text }],
over, winner, victory, nestTimer }`.

Every action (`moveUnit`, `attack`, `found`, `improve`, `fortify`, `disband`, `setBuild`, `setFocus`,
`setResearch`, `endTurn`) returns a new state or `null` when not allowed.

## Colonies

- Worked tiles: the colony's own tile and the best `size` tiles of its own land within one step (two from size 3),
  ranked by the focus weights; tiles with an enemy on them are not worked.
- Yields: the worked tiles, plus 2 food, 1 ore and 1 + ⌊size / 2⌋ science for the colony itself, buildings, and
  2 ore and 2 science for the capital. Computer factions' ore and science are scaled by the level (0.75, 1, 1.3).
- Food: each person eats 2. A colony grows at 8 + 5 × size food (a third less with Genetics), up to size 8, and
  shrinks when it starves.
- Upkeep: two units per colony plus one per person are free; each unit over (colonists excepted) costs one ore,
  taken from the biggest colonies first.
- Building: ore goes into `progress`; when it reaches the cost the unit appears on the colony, or next to it when the
  tile is taken. You keep building the same unit; a colonist (which costs a person) or a building is not repeated.

## Movement and combat

- `reachable`: a breadth-first search over move points. Units do not stack (one a tile); lakes and mountains are
  walls except for drones; a unit stops on entering a tile next to an enemy; a unit with full moves may always take
  one step. Colonists and engineers cannot enter enemy colonies; other units take an empty one by walking in.
- `preview`: strength = attack or defence × (0.5 + hp / 20) × 1.25 for veterans; the defender also × terrain,
  × 1.25 fortified, × 1.25 in its colony (× 2 with a shield dome). Damage = round(9.5 × a / (a + d)), at least 1;
  retaliation = round(5.5 × d / (a + d)), none for a kill, a ranged attack or a defender with no attack.
- One attack a turn, which ends the unit's move. A melee winner moves into the empty tile and captures a colony
  there (size −1, the shield dome and Uplink lost, its land re-claimed). A faction with no colonies is out.
- Healing at the end of a turn: +3 in a colony (+5 with a shield dome), +2 for a unit that has not moved.

## Turns

`endTurn`: the computer factions move, the xenos move, then for every faction research advances and colonies eat,
grow and build, engineers work, units heal; then the turn counter, fresh moves for everyone, scores and fog.

Xenos: every seventh turn a nest may send out a beast (while there are fewer than 2 + factions of them). A beast
attacks a unit next to it when it would do at least 3 damage, else roams toward the nearest unit within six tiles.

## Computer factions

- Research by a fixed priority (Mining, Agronomy, Hover drive, Survey, Ballistics, …, Quantum link).
- Building (`aiBuild`): the Uplink when possible; a defender in every colony (two under threat); a colonist while
  good sites remain near; engineers (one per two colonies, at most four); one scout; the buildings; artillery and
  drones as a fifth of the army; otherwise the best attack unit until stronger than the strongest rival by 30 %.
- Colonists walk to the best site by `siteValue` minus 2.2 per step (real steps around lakes and mountains) and
  found when the site scores over 18. Engineers improve the best tile of their land in reach (extractor, mine, farm).
  Scouts head for ruins and the nearest unexplored tile.
- Soldiers attack when the preview favours them (by a point on normal, evenly on hard), go home under 5 hp, keep a
  garrison, and march on the nearest known enemy colony when their army is stronger than its owner's (80 % on hard,
  any after turn 60), engaging units within five tiles on the way.
- Paths: a breadth-first step field from the goal over land (`stepsFrom`), so units go round lakes and mountains.
- Measured: whole games of computer factions take 1–8 ms a turn and end by conquest or the Uplink around turn
  70–90, a few on score.

## Map drawing

One SVG with a `viewBox` in map units (hex radius 24); the element's CSS width is the frame width × zoom (1, 1.5, 2,
3; the first that makes a hex 34 px or more by default), and the frame scrolls. Layers: ground (hex polygons with
`data-tile`, the only ones that take clicks), deco (sprites, rebuilt per tile only when its terrain, deposit or
improvement changes), claims, borders (one path per faction along the edges between territories), marks (reach),
places, units, fog, top (targets, selection). Without a sprite a lettered disc stands in.

## Storage

| Key | Contents |
| --- | --- |
| `games.colonies.save` | `{ version: 1, active, counted, state }` |
| `games.colonies.settings` | `{ size, level, confirm, grid, sound, zoom }` |
| `games.colonies.best` | `{ played, won, lost, bestScore, fastest }` |

A game counts as played from your first order; leaving it unfinished for a new one counts as a loss.
