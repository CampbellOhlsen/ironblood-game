# Contributing to IRONBLOOD

Thanks for helping. IRONBLOOD is a static site: plain HTML, CSS and browser
JavaScript, no build step, no package dependencies. Keep it that way.

## Set up

1. Install Node 20 or newer (only for tests) and Python 3 (only for the
   local static server and the optional art tools).
2. Clone the repo. There is nothing to install; there is no `node_modules`.
3. Start the local server:

   ```sh
   python3 -m http.server 8080
   ```

   Open http://localhost:8080.

## Run the tests

```sh
npm test                # node --test tests/*.test.cjs
npm run test:coverage   # coverage for js/core.js
```

Both call Node's built-in test runner and need no network.

- Put pure rules in `js/core.js` and test them in `tests/core.test.cjs`.
- Performance budgets live in `tests/perf.test.cjs`. If a change makes one
  fail, fix the code; do not raise the ceiling without a measured reason.
- New tests use `node:test` and `node:assert/strict`. Prefer deterministic
  inputs (fixed RNG seeds) over timing or random values.

## Check in a real browser

Every change that touches `game.js`, `index.html`, `style.css` or a draw or
audio module needs a browser check before you open a pull request:

1. Desktop: 1280×720. Title, solo run, move, attack, charge, block, dash,
   pause/resume, boon pick, boss HUD, end screen. Console must have no errors.
2. Phone: 844×390 (landscape, touch). Title, solo run, touch controls visible
   and working, console clean.
3. Co-op: host a room in one tab, join with the code in a second tab, start
   the run, confirm both screens show both players, then return to the menu
   and confirm no console errors.
4. Frame time probe (optional): paste `tools/browser-perf.js` in the DevTools
   console during a run and call `await IRONBLOOD_PERF(3000)`.

## Code style

Follow [docs/STYLE.md](docs/STYLE.md). Key points:

- 2-space indent, single quotes, semicolons, `.editorconfig` handles editors.
- Pure rules go in `js/core.js` with JSDoc and no browser globals.
- Keep functions under about 10 decision points; extract helpers.
- Do not allocate objects in per-frame loops when a scratch value will do.
- Never write untrusted text with `innerHTML`; use `textContent`,
  `escapeHtml` or `cleanPlayerName`.
- Do not reformat untouched code; keep diffs focused.

## Documentation

Update these when your change affects them:

- `docs/API.md` for module exports or the co-op snapshot fields.
- `docs/ARCHITECTURE.md` for new modules, load-order changes or new data
  flows.
- `CHANGELOG.md` under `Unreleased` for player-visible or breaking changes.
- `README.md` for controls, rules or how to play.

## Pull requests

- Branch from `main`, keep one topic per pull request.
- Rebase or merge `main` locally so the branch applies cleanly.
- Describe what changed and why, and list the checks you ran (tests and
  browser viewports).
- Include a screenshot for visual changes.
- Do not commit save data, secrets or generated screenshots outside the
  existing `screenshots/` folder.
- Use short imperative commit subjects and end the message with:

```
🤖 Generated with Freebuff
Co-Authored-By: Freebuff <noreply@freebuff.com>
```

## Adding a boon

1. Add the boon to `UPGRADES` in `js/game.js` (`id`, `name`, `desc`,
   `rarity`, `power`).
2. Add the id to the right class pool(s) in `BOON_POOLS` in `js/core.js`.
3. Implement its effect where the upgrade stats are computed in `js/game.js`.
4. Add or update tests in `tests/core.test.cjs` (pool rolls, scaling) and
   check the pick screen in the browser.

## Art and licence rules

- Only CC0 or CC BY assets. Record every source in `CREDITS.md`.
- Do not edit generated sheets by hand; change the Python tool and rebuild.
- Do not commit secrets. The Discord release script reads its webhook from
  the environment (`DISCORD_WEBHOOK_URL`).
