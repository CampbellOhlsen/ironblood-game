# IRONBLOOD JavaScript Style Guide

This is a plain-script browser project: no bundler, no transpiler, no npm
dependencies at runtime. Follow this guide for every change in `js/`.

## Formatting

- 2-space indentation, LF line endings, UTF-8, one trailing newline.
- Semicolons at the end of statements.
- Single quotes for strings, template literals for interpolation.
- Keep lines under ~120 characters where practical.
- Never use the project owner's real name in game text, placeholders, tests
  or documentation prose; use in-world names and "the owner" in notes.
- No trailing whitespace. An `.editorconfig` at the repo root mirrors these
  rules for editors.
- No automatic reformatting of untouched code: format only what you change so
  diffs stay reviewable.

## Language level

- Modern browsers: `const`/`let`, arrow functions, template literals, `Map`,
  `Set`, optional chaining are fine. No modules (`import`/`export`) in shipped
  files: scripts share the `window.IB` namespace and load in the order listed
  in `index.html`.
- `'use strict'` at the top of every file.

## Structure

- Pure rules and helpers go in `js/core.js` (`IB.Core`). They must not touch
  the DOM, the canvas, timers or audio, so they can be tested in Node.
- Browser code stays in `js/game.js` (loop, rules glue, input, UI, co-op) and
  the art/audio modules (`js/art.js`, `js/bossart.js`, `js/arenaart.js`,
  `js/fxart.js`, `js/enemyart.js`, `js/sprites.js`, `js/audio.js`).
- `js/game.js` calls into `IB.*` modules; modules never call back into
  `game.js` (one-way dependency).
- Each module is an IIFE that publishes one object on `window.IB`.

## Naming

- Functions and variables: `camelCase`. Constants that never change:
  `UPPER_SNAKE_CASE`.
- Booleans read as questions or states: `isGuest`, `hasBoonScale`, `dead`.
- Event handlers: `onKeyDown`, `onHostData`, `onGuestConnClosed`.
- Network wire fields stay short (`st`, `hp`, `tg`) and are documented in
  `docs/API.md`. Do not rename them without bumping the snapshot format note.
- DOM ids and classes: `camelCase` ids, `kebab-case` classes.

## Functions and complexity

- Keep functions small and single-purpose. Target fewer than 10 decision
  points (`if`, `for`, `while`, `case`, `catch`, `&&`, `||`, ternary) per
  function. The co-op helpers added in December 2026 (`applySnapshot`,
  `onHostData`, `guestSendInput`, `setSavedName`, `pickLobbyClass`,
  `renderRunBoard`, `hostSendSnapshot`) are split into small helpers. Old
  dispatch-heavy functions (`bindEvents`, `onKeyDown`, `updatePlayer`,
  `renderUpgradeScreen`, `updateBoss`, `updateEnemies`, `applyGuestFx`,
  `guestLocalUpdate`) remain documented exceptions; extract helpers when you
  touch them. Single-purpose wire/state mappers such as
  `applySnapshotPlayers`, `applySnapshotTelegraphs` and `applySnapshotMeta`
  can exceed 10 because inline defaults and `||` / `?:` count in the heuristic;
  keep them single-purpose and list them in `docs/CODE-REVIEW.md`.
- Prefer early `return` over deep nesting.
- Never leave a parameter unused; delete dead code instead of commenting it out.
- Extract repeated literals and formulas into named constants
  (`PLAYER_SPEED`, `STAM_MAX`, `BLOCK_CUT`, ...).

## Hot path rules (`updateGame`, `render`, `syncHud`, `buildSnapshot`)

- No per-frame object or array literals when a module-level scratch value can
  be reused (see `drawList`, `labelOptsOn`, `PARTICLE_DEFAULTS`).
- Remove items from per-frame lists by in-place compaction or swap-pop, not by
  `splice` inside a loop and not by `filter` allocates.
- Cache DOM writes behind `hudCache` keys; a frame with unchanged values must
  not touch the DOM.
- Reuse preallocated pools where they exist (`BLOOD_POOL`). Cache pre-tinted
  sprite frames instead of rebuilding them per frame (for example
  `chargeTintFrame` in `js/sprites.js` and `fafnirFlameFrame`). Charge glow
  reuses the cached colour tint and silhouette-punched rim (`chargeRimFrame`);
  the optional big orb (off by default) rebuilds one radial gradient per
  charging player each frame when enabled. Keep it additive with no canvas
  filters.
- Guest snapshots reuse fixed buffers and objects (`snapPlayerBufs`,
  `snapEnemyBufs`, entity buffers, same-key boss, enemies by id + kind, a
  reused `dashDir`); do not add per-snapshot object churn.

## Async and resources

- Timer ids live in named fields (`net.retryTimer`, `net.timeoutTimer`,
  `copyLinkTimer`, and the `net.closeTimers` Set used by `closeConnSoon()`) and
  every clear path clears them (`clearCloseTimers()` runs in `destroyPeer()`).
- Every network send goes through `safeSend(conn, msg)` or `sendGuest(msg)`;
  never call `conn.send()` directly.
- PeerJS handles are dropped through `disposePeer()` / `destroyPeer()` so
  listeners are removed before destroy.
- Network callbacks check identity first (`net.peer === peer`,
  `net.conn === conn`) before acting; guest snapshot lists and vectors default
  safely through `snapList()`, `dd` and `tr` checks.
- Cache DOM lookups used on a per-frame path (for example the volume panel,
  menu and pause elements cached in `audio.js` `initVolumeControls()`).
- Audio nodes are created per sound and left to the Web Audio graph to collect;
  music nodes cross-fade and stop the old source.
- Wrap optional browser APIs (`localStorage`, `clipboard`, `setPointerCapture`)
  in `try/catch`; the game must keep working in private mode.

## Safety

- Never put untrusted text into `innerHTML` without `escapeHtml` or
  `cleanPlayerName`. Names from the network are validated on both sides.
- No `eval`, no `new Function`, no inline event handler attributes in HTML.
- No secrets in the repo. `DISCORD_WEBHOOK_URL` comes from the environment.

## Documentation

- Every exported `IB.Core` function has a JSDoc block with `@param`/`@returns`.
- New helpers in `game.js` get a one-line JSDoc or a short block comment.
- Update `CHANGELOG.md` for behaviour changes and `docs/API.md` for module
  boundary changes.

## Commits

- One logical change per commit. Subject in the imperative mood, then a short
  body that says why. End with:

```
🤖 Generated with Freebuff
Co-Authored-By: Freebuff <noreply@freebuff.com>
```
