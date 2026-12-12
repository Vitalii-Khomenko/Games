# Notes for coding agents

Read [STYLE_GUIDE.md](STYLE_GUIDE.md) first: it is the contract for the look, the page rules and new games.

## Ground rules

- **Edit sources, then build.** Never edit `apps/*.html` or `index.html` by hand. Change files under
  `games/<name>/src`, `hub/` or `shared/`, then run `npm run build`. Built files are committed.
- **Run `npm run check` before you finish.** It builds and runs unit tests, page-rule tests and end-to-end
  tests in Chromium and Firefox (missing browsers are skipped; say so in your report).
- **English only** in UI text, code comments and docs.
- **No dependencies, no network.** No npm packages, CDNs, web fonts or `fetch`. The CSP blocks them anyway.
  The one exception is the generated service worker `sw.js` (install as an app): it fetches the site's own
  files only, to keep them for offline play. Pages register it only when served over https.
- **No `innerHTML`, `eval`, `new Function`, inline handlers or `style=""`.** Use `createNode()` / `textContent`
  and classes. Setting `element.style.*` from script is allowed (Chess drag ghost).
- **Unique top-level names.** The build concatenates `shared/kit.js`, `shared/game.js`, `core.js` and `app.js`;
  a name declared twice fails the build.
- **Rules in `core.js`, DOM in `app.js`.** `core.js` must import nothing from the DOM so unit tests can load it.
- **Keep saved data compatible.** Storage keys are `games.theme`, `games.<name>.save` (with `active`),
  `games.<name>.settings`, `games.<name>.best`. Validate what you read; bump the game version and note any
  change of format in its `CHANGELOG.md`.
- **Synthetic data only** in tests and screenshots: the repository is public.
- **Versioning.** Semantic versions in `game.json`; every user-visible change gets a `CHANGELOG.md` entry.

## Git and CI

- **Commit straight to `main`.** No feature branches and no pull requests unless the owner asks for one.
  Push `main`, then follow the run to the end: `gh run watch <id> --exit-status`.
- **CI is green and silent.** A run must pass with no warnings or annotations. When GitHub warns (for
  example about an action on an old Node.js runtime), update the action to its current major version in
  `.github/workflows/check.yml` in the same change, and add it to `NODE24_MAJOR` in `tests/build.test.mjs`
  if it is new. Pin actions to a major version (`@v7`), never to `@main`.
- **Local first.** Run `npm run check` (or `node scripts/build.mjs && node scripts/test.mjs` where npm is not
  installed) before you push; CI runs the same steps.

## Where things are

| Task | Files |
| --- | --- |
| Change the shared look | `shared/game.css` (tokens §2, components §5 of the style guide) |
| Shared helpers | `shared/kit.js` (pure), `shared/game.js` (DOM, storage, dialog, sounds) |
| Playing cards (Solitaire, FreeCell, Spider, Durak) | `shared/cards/` kit: `cards.js`, `faces.js`, `cards.css`, `art/` (STYLE_GUIDE.md §8) |
| Page head, CSP, top bar, footer, hub cards | `scripts/build.mjs` |
| Test harness (browsers) | `shared/test-kit.mjs`, `scripts/test.mjs` |
| Chess engine and rules | `games/chess/src/core.js` (`chessKernel`, also run in a Worker via `toString()`) |
| Screenshots | `scripts/screenshots.mjs` (one scene per game) |
| New game | `npm run new-game -- <name>`, template in `templates/game-starter` |

## Gotchas

- The built page is one classic script, so a top-level name must not clash with a browser global either:
  `const top`, `name`, `status`, `length`, `parent`, `self`, `close`… fail with "already declared" and the page
  never sets `data-ready`. Use specific names (`topCard`).

- `chessKernel` in `games/chess/src/core.js` must stay self-contained (no outer references): the worker is
  built from its source text.
- E2E pages are opened from `file://`; every page sets `data-ready="true"` on `<html>` when its script has
  run, and tests wait for it.
- `vibrate()` and `playTones()` stay silent until the user has interacted with the page; tests that dispatch
  synthetic events therefore produce no audio errors.
