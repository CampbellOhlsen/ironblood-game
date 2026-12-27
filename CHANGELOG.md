# Changelog

All notable changes to IRONBLOOD are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- Music and effects volume sliders, shown below the SOUND button on the title
  screen and the pause screen. The SOUND button stays the mute. Each level is
  0–100 % and applies at once, also while dragging; the music track moves
  while the player drags. On phones each slider is a 44 px tall strip with a
  large thumb and the page does not scroll.
- `IB.Audio.setVolumes(music, sfx)`, `IB.Audio.getVolumes()` and the
  `IB.Audio.onVolumeChange` callback; `IB.Audio.state()` now reports
  `musicVol`, `sfxVol` and `musicDuck`, and `musicGain` / `sfxGain` report the
  two volume buses.
- `IB.Core.parseVolume(v)` and `IB.Core.VOLUME_DEFAULT` (100); `parseSave()`
  reads and clamps `musicVol` and `sfxVol`.
- Tests for volume parsing and save defaults (34 tests total).
- Co-op username field in the raid lobby (`#lobbyName`) for host and guest.
  Names go through the existing `IBNameFilter`; a refused name shows
  "That name is not allowed. Please pick another." and keeps the typed text.
  The last good name is saved in `ironblood.save.v2` and the field starts
  empty → default class name. Names show above the character in co-op.
- `IB.Core.resolvePlayerName(raw, fallback, isAllowed)`,
  `IB.Core.cleanParty(list, classIds, maxPlayers)`,
  `IB.Core.partyFromRun(playerList, board)` and `IB.Core.freshSaga()`;
  5 new tests (39 tests total).
- Leaderboard co-op entries: a game played as a party is shown as WARBAND
  with a `PARTY OF N` badge, the class list, and each member's name, class
  and own damage under `ONE PARTY · EACH VIKING'S DAMAGE`. Run records in
  `ironblood.runs.v1` gain an optional `party` array; old solo records show
  the same as before.
- `IB.BOSS_PAL` colour families: Syldr violet (`#b45cff`) and Fáfnir deep
  red (`#d62828`), shared by boss art, attacks, ground markers and effects.

### Changed

- The saga save (`ironblood.save.v2`) now stores `musicVol` and `sfxVol`.
  Old saves without these fields load with both at 100 %; no migration step
  is needed. The music track, sound effects, track gains and compressor are
  unchanged, and at 100 % the mix is identical to the previous release.
- Syldr's attacks, effects and ground markers use a new violet palette
  instead of the old red tint; Fáfnir's use a deep-red palette, including
  his cast-frame flame. Shapes and timings are unchanged, and the host sends
  the attack colour in the snapshot so every co-op screen matches.
- Charged attack ring is smaller (radius 40, was 50) with a smaller inner
  stamina ring; still clear of the HUD at 1280×720 and 844×390.
- Leaderboard column headers now sit exactly over their columns on desktop
  and phone: shared column widths, ellipsis on header text, hidden scrollbar
  on the row list and a wider DIFFICULTY column.
- Co-op traffic: guest input is change-detected, capped at 20 Hz with a
  5 Hz heartbeat, and urgent taps/dashes send at once. Host snapshots omit
  empty effect lists, include boons/picks only on full snapshots, and send
  a full snapshot only when state, players, boons or picks change (or once a
  second), at most 20 Hz.
- Hot loops reuse their objects and buffers (input, projectile trail, weather
  options, melee hit pass) to avoid per-frame allocations.

### Fixed

- A player can no longer change class from the pause screen. The pause class
  picker and its `setRunClass` path are removed on desktop and phone, solo
  and co-op; the co-op host also ignores guest class messages outside the
  lobby. The class stays the same after unpausing and after a reload. Class
  picks still work on the title screen before a run and in the co-op lobby.
- The MUSIC and EFFECTS sliders show only while SOUND is on. When SOUND is off
  the volume panel is hidden on the title and pause screens and the layout
  closes with no gap; the saved `musicVol` / `sfxVol` levels are kept and
  come back when SOUND is turned on again. `IB.Core.volumePanelKey()` and
  `IB.Core.canChangeClass()` hold the rules (5 new tests, 44 total).
- Co-op whole-party loss now clears every player's boons, health, stamina,
  score, kills and leftover boon picks for all players on every screen. The
  same fresh state applies when the host starts a new run or new cycle,
  quits the run, or a guest leaves and rejoins. A solo run keeps its boons
  only when it resumes a saga still in progress.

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
