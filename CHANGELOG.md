# Changelog

All notable changes to IRONBLOOD are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.0.0] - 2026-12-27

Code quality pass on the 7f66d8b baseline. Gameplay, visuals, audio mix and
the co-op wire format are unchanged.

### Added

- `js/core.js`: pure game rules and helpers published as `IB.Core` and usable
  from Node (`module.exports`). Covers cycle scaling, boon power and scaling,
  weighted boon rolls, ground hit shapes (`inCircle`, `inLine`, `inCone`,
  `inRing`), run sorting, save parsing and name/HTML sanitising.
- `tests/core.test.cjs` and `tests/perf.test.cjs`: 32 tests with the Node
  built-in runner; 99.76 % line coverage of `js/core.js`.
- `tools/browser-perf.js`: `IRONBLOOD_PERF(ms)` frame-time probe for the
  update/draw loop.
- `package.json` with `test`, `test:coverage` and `serve` scripts (no
  dependencies).
- Documentation: `docs/ARCHITECTURE.md` (with diagrams), `docs/API.md`,
  `docs/STYLE.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, and a rewritten README
  section on running, testing and extending the game.
- `.editorconfig`.

### Changed

- Hot paths in `js/game.js` reuse scratch objects and compact entity lists in
  place instead of allocating new arrays and closures every frame.
- `render()` draws fighters through `drawFighters()`; `syncHud()` splits out
  `partyKeyOf()` and `syncHudCentre()`; `buildSnapshot()` builds each entity
  through a named `snap*` mapper.
- `pagehide` now runs the full peer teardown after sending `bye`.

### Fixed

- Co-op teardown: PeerJS listeners are removed through `disposePeer()` before
  destroy, including on host retry paths; a guest retry closes a stale
  half-open connection first.
- The invite-link copy reset timer is tracked and cleared on teardown.
- Save loading rejects malformed values through the tested `parseSave`
  (cycles, boss progress, boon ids, class, difficulty, blocked names).

### Breaking changes

- None for players. Internal helpers that previously lived only in
  `js/game.js` (boon roll, save parsing, hit shapes, formatting) now come from
  `IB.Core`; `docs/STYLE.md` documents the new module boundary.
- `IB.Audio.state()` returns three extra fields (`sfxGain`, `musicGain`,
  `trackGain`). Existing fields are unchanged.

## [0.9.0] - 2026-12-26

- Rollback to commit `7f66d8b` as the baseline for the quality pass.

[Unreleased]: https://github.com/CampbellOhlsen/ironblood-game/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/CampbellOhlsen/ironblood-game/releases/tag/v1.0.0
