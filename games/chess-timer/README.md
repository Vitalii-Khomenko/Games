# Chess Clock

A full-screen two-player chess clock for a phone or tablet lying between the players.

**Play:** [apps/chess-timer.html](../../apps/chess-timer.html) · part of [Games](../../README.md)

| Setup (dark) | Setup (light) | Clock on a phone |
| --- | --- | --- |
| ![Setup, dark theme](docs/screenshot-dark.png) | ![Setup, light theme](docs/screenshot-light.png) | ![Running clock on a phone](docs/screenshot-mobile.png) |

## Features

- 12 presets from bullet to classical (1+0 … 60+30) or any time from 1 to 180 minutes with a Fischer
  increment of 0–60 seconds.
- Big digits, the side to move glows; tenths of a second in the last 20 seconds, a warning colour in the
  last 10, a clear "Time up" when a flag falls.
- Face-to-face layout (the far side is turned 180°), move counters per player.
- Pause and resume, reset with confirmation, full screen.
- Sounds (on by default): a click on every move, ticks in the last ten seconds, a flag alarm; vibration.
- Keeps the screen awake while the clock runs (Wake Lock, where the browser supports it).
- A paused or running game survives reloads and closing the tab: *Resume* brings it back.

## How to use

1. Pick a preset or type minutes and increment, then press **Start**.
2. Tap the side whose clock should run first (usually White's): that clock starts.
3. After each move, tap **your own side**: your clock stops, the increment is added and the opponent's runs.

## Controls

| Action | Touch | Keyboard |
| --- | --- | --- |
| End your move | Tap your half of the screen | `Space` (the running side) |
| Pause / resume | Pause | `P` or `Esc` |
| Reset the same control | Reset | — |
| Back to setup | New | — |

## More

- [Technical specification](TECHNICAL_SPECIFICATION.md)
- [Changelog](CHANGELOG.md) · [Roadmap](ROADMAP.md)
