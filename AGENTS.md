# Game project rules

This project builds small browser games that the owner plays with friends. Most are 2D canvas or Three.js games with a Vite build. Some have a Node server with WebSockets for multiplayer rooms.

## Before you finish any task
- Open the game in a real browser and play the changed part. Do not report a change as done from code alone.
- Check the console for errors and fix them first.
- Main target is desktop and phone browser unless the user says otherwise, so check both widths.
- Test at desktop width and phone width.
- Take a screenshot of the result and tell the user what you checked and what you could not check.

## Show progress in the chat
- During a long task, post a progress update every 4 to 5 minutes while you work. Post at most one update per 3 minutes.
- Each progress update must say: what you are doing, what is done, what is next, and your rough minutes until the task is done (for example "about 15 more minutes"), updated each time.
- Include a screenshot of the game right now in each update, shown in the chat as an image in your message, not only a file path.
- Keep each update short.

## Gameplay and controls
- Change only what was asked. Do not rebalance or redesign unasked.
- Keep existing saves working. If a save format changes, migrate old saves.
- After changing controls, check keyboard and anything on screen matches, and test the opposite direction too.
- Block controls: hold the right mouse button (or hold the phone BLOCK button) to guard the front, release to drop the block. A front hit loses 75% damage and has no hit reaction; a hit from behind ignores the block. Each blocked hit costs a little stamina, and the block drops when stamina runs out. Blocking cancels a charge. Keep the on-screen hint and README in sync with these controls, and sync the block state and blocked-hit effect in co-op so every screen reads the same.
- Keep multiplayer server-authoritative for hits, health and scores.
- Enemy damage stays exact to its shown area. Every enemy attack may only damage players inside the ground marker it draws, and the marker must show the full reach of the attack, for its whole active time.
- Every enemy ground marker is synced to all players in multiplayer. The host sends each marker's shape, position, size and timing, and every client shows the same marker at the same place, size and time.

## Art and content
- Use original art, names and moves. Do not copy Pokemon, Nintendo or other game sprites, fonts or data.
- The IRONBLOOD logo and crest are approved art supplied by the owner as files. Always use the existing logo asset files as they are. Never redraw, trace, regenerate or recreate the logo or emblem with code, shapes or image generation. If a size is missing, resize the approved file with nearest neighbour. If a logo file is missing, stop and ask.
- Never use the owner's real name in game text, placeholders, examples or tests. Use neutral made-up names.
- Boon numbers are visually highlighted. On boon pick cards and anywhere a boon's effect is shown during a run, the numbers are bigger, bolder and brighter than the body text, in a bright colour such as gold, with the unit smaller than the number.
- Boon art comes only from free, human-made, credited sources (CC0 or CC-BY). Do not use code-drawn or AI-made boon icons. Record each icon and its licence in CREDITS.md. If no icon fits a boon, choose a different icon set instead of reusing a wrong icon.
- Use real licensed art from online packs and record it in CREDITS.md.
- Use real free licensed music and sound effects from online sources (CC0 or CC-BY) and record them in CREDITS.md. Put the license files in the repo. No silent games.
- Follow any style the game already has. Do not switch art style unless asked.
- Use the account skills when the request matches: web-game-playtest, design-game, game-visuals, create-game-assets, game-assets, threejs-debug-profiler, threejs-game-ui-designer, threejs-qa-release.

## Sharing and hosting
- A private preview link only works for the owner. When a game will be shared, make sure there is a public link and say how it is hosted.
- Games with a Node server, WebSockets or a database need a server host such as Render. Static games can use GitHub Pages or similar.
- Never ask the user to paste passwords, API keys or tokens in chat. Say where to save them.

## Discord posts
- Every deploy ends with a Discord post. Make the post with the shared script `tools/post_discord.sh` (copy it into the game repo if the repo does not have it). Do not write a one-off `curl` command instead.
- Every post must have all four parts: the game name, a short line on what changed in this update (`--changed`), the live link (from the README or `--live`), and one screenshot (desktop or phone width) of the live game as the attachment. The text comes from the arguments. The script refuses a post without `--game`, `--changed` or `--image`, so it can never post a bare "GAME is live" line. Do not use `--text` to stand in for `--changed`.
- The whole message text goes in ONE Discord content field with real newlines. Never split the lines into several `content` fields: Discord then keeps only one line, and the post shows only "GAME is live" (this happened on earlier deploys). The script now does this and checks that Discord echoed the same text back.
- When the agent makes a visual change (deploy or not), post a screenshot of it in the reply. After a deploy, also post the screenshot to Discord with the live link.

### Steps after every deploy, in this order
1. **Deploy** the build to the live host.
2. **Verify the live site before posting:**
   - Wait until the host build for the new commit reports success. Do not post while it is still building or failed.
   - Check that the live files match the local ones by sha256 (for example `js/game.js`, `style.css`, `index.html`, `CREDITS.md`, the README and the new images). Use a cache-bypass query or an incognito context, so you do not check an old cached copy.
   - Open the live URL in a real browser with the cache off: at desktop width (for example 1280×720) and at phone width (landscape touch, for example 844×390). Play the changed part, check that the console has no errors, and confirm the fix or feature is there.
   - If a live file does not match, or the change is missing or broken, stop. Fix it, deploy again, check again, then post.
3. **Take the screenshot** from the verified live page (one desktop or phone shot that shows the change).
4. **Post to Discord with the shared script.** Run it from the game repo folder, so it can read the live link from that game's README. The secret stays in the shell; the script prints only the result line and the message it sent.

```sh
# From the game repo folder, after the live site checks pass:
tools/post_discord.sh --game "GAME NAME" \
  --changed "first change" --changed "second change" \
  --image shots/live-desktop.png
# --game, --changed and --image are all required.
# Optional: --live https://... (if the README has no 'Play now' line), --text "extra line", --dry-run (prints the message, sends nothing)
```

- Where the script gets each part: `--game` is the game name (required); `--changed` items (one or more, or one string with `;` between items) are the short lines on what changed in this update (required; the script exits with code 2 if none are given); the live link is `--live`, or the first link on the README line that says "Play now", "Play:", "Live link", "Live game", "Live at" or "Live:" (plain link or markdown link). The script reads the README from the game repo root, also when it is run from `tools/`. If that line is missing, pass `--live`; `--image` is the screenshot to attach (.png, .jpg, .webp or .gif, up to 10 MB, required). `--text` only adds an optional line after the standard lines.
- The script sends the webhook URL from the `DISCORD_WEBHOOK_URL` secret with `curl` and multipart form data (`--form-string` parts for the message content and `-F file1=@...` for the screenshot).
- Keep the post short: game name, what changed, the link, one screenshot. No mentions or pings unless the user asks.
- If the secret is missing, the live link is not found, the image is missing, or the post fails, say so in the reply and show the script's result line (for example, the Discord HTTP status). Never print the webhook URL or its value in chat, logs or commits. Never run the script with `bash -x`.
- After a successful post, tell the user in the reply that it was posted and what Discord answered. Take the message id from the script's `OK: posted...` line, which now reads the top-level message id and also reports `text OK` when Discord stored the full text. If it says `WARNING: Discord text differs from what was sent`, say so in the reply.

## How to report back
- Lead with what works and how to try it.
- List anything left out or untested plainly.
- If something only the owner can do (sign in, pay, approve), say exactly what and why.

End by confirming the file is at the project root and that it applies to all games in this project.

## IRONBLOOD code facts
- Shared fighter scale: `Core.FIGHTER_SCALE = 0.85`; `js/game.js` uses the named `FIGHTER_SCALE` constant, and `art.js`/`sprites.js`/`enemyart.js` read `IB.Core.FIGHTER_SCALE` (fallback 0.85).
- Stage waves: `Core.stageWaveSpec` / `stageWaveRespawns` / `stageLiveCap` define totals, caps and opening groups. Opening plus one shared reserve (`scheduled + respawns`) spawn through `stageSpawnTick`, which fills every free slot up to the wave live cap immediately with no spawn gap: one kill refills one slot on the next update, and a multi-kill or wave start fills all open slots at once. The timed pool is folded into that reserve; the wave clears only when the reserve is spent and no foes are alive. A solo run resumed on wave II/III queues the saved wave in `game.pendingStageWave` while the opening arena entrance blocks spawns; `releaseArenaEntranceSpawns()` starts `beginStageWave(saved)` after the entrance instead of wave I, saved boss wave 3 still goes straight to `beginBossFight()`, and reset/start/boss/clear paths clear the queue; `enterEndState()` also clears the queue and arena entrance when a run ends, and `resetPvpRoundState()` clears both when a duel round starts.
- Boss stagger rule: regular hits never cancel, stagger or freeze a running boss attack; damage, damage numbers, hit sparks, screen shake and hit-stop still land. Bosses have no hit flash overlay or boss flash timer; regular stage foes keep their hit flash. Regular foes cancel on knockback; only boss death clears pending boss projectiles, telegraphs and rings.
- Entrance timing: stage foes about 0.55 s, bosses about 1.35 s, immune and harmless during spawn-in; host snapshot `ai`/`aif` keeps co-op in sync.
- Host frame rule: `hostFrameSimulation` only banks fixed-step time while `game.state === 'playing'`; paused, menu, upgrade and ended frames drop the accumulator so resume or run start never bursts catch-up steps into boss timers or status effects. The touch joystick accepts `pointermove` only from its owning pointer id and ignores a second pointer down.
- Long-frame stall rule: `noteLongFrameStall(rawDt, now)` runs before `netTick()` and the picker lock. `STALL_FRAME_S` is 1 s: 2/3/5/10 FPS and 0.5-1 s frames count full real time; a longer gap counts at most 1 s of active time and skips only the excess (`missedMs = (rawDt - STALL_FRAME_S) * 1000`): for a host it shifts guest peer clocks with `shiftHostPeerSeen(missedMs)` and adds `missedMs` to the picker deadline; for a guest it shifts host-silence and pending ack clocks with `shiftGuestStallClock()` and resets the keepalive; the picker lock clock is held at `now - STALL_FRAME_S * 1000`. Repeated multi-second stalls must never hold the deadline, silence timeouts or lock forever. `noteVisibleWake()` resyncs `lastFrame` after shifting hidden time. The victory ledger repaints from `sharedBoardRows()` when a shared leaderboard refresh lands while it is open. Closing the controls guide restores focus through `restoreDialogFocusSoon()` after Escape.
- HUD and boon overflow rule: `scoreFitScale(txt)` + `--score-scale` keep 7+ digit HUD scores inside the fixed desktop and phone plate; `#upgrade .upgrade-name` and `.upgrade-plate-detail` wrap (`white-space: normal; overflow-wrap: anywhere`) instead of overlapping the stats column or clipping.
- Co-op away and silence rule: a hidden guest tells the host it is away with `c: 1` (visibility change, blur, `guestHandleSnap`, hidden snapshot answers and hidden ticks) and clears it on visible. The host keeps away guests in every state, removes a closed link at once, and kicks a visible co-op guest only after 30 s of active play with no traffic of any kind; lobby, upgrade, pause, entrance and away time never count as silence. Picker time is never silence in either direction: guest host-silence checks only run in `playing`/`lobby`, idle time (picker, entrance, lobby, pause) pauses the host guest clock with `refreshHostPeerSeen(now, true)` so earlier active silence still adds up across waves instead of resetting, and a guest on its own picker sends an `alive` keepalive every 2 s.
- Network join rule: host/guest PeerJS peers use STUN first plus runtime-fetched, validated Metered TURN entries (5 s fetch timeout; HTTP errors, bad payloads and relay-less responses fall back to STUN and retry on the next join attempt, never caching STUN-only); a blocked guest join shows `JOIN_BLOCKED_NOTE` with RETRY JOIN. Picker `alive` keepalives and live duplicate `join` messages refresh `entry.lastSeen` only for the live connection (`entry.conn === conn`); a validated new connection from the same peer still replaces a stale link while old-link traffic stays ignored. Closed connections (`conn.open === false`) are ignored by the host data listener and rejected by the join/replacement checks. ICE URLs require a non-empty host and reject whitespace and control characters.
- Picker reload rule: solo wave/boss pickers write `ironblood.pending-pick.v1` via `rememberSoloPicker()` and `resumeSoloPendingPick()` restores the same cards and run totals on the next PLAY without replaying the cleared fight; the checkpoint clears when the pick applies, at run end and on a fresh saga, and invalid data is rejected. A finished run's shared post is written to `ironblood.pending-run.v1` before the request and retried on boot with the same run id; a fresh run start clears it. At the 500-boon cap, `save.wave` and `save.highestBoss` still advance. `rescaleBossForParty()` calls `checkPhase(boss)` after updating health.
- Three Rails picker rule: each rail offers only under-cap Tempers/Arts (below III) or unowned Runes; a capped/owned rail is omitted, never repeated. Runes are single-copy in saves and stats. A picker with no offer closes instead of softlocking. A late old shared-ledger submit must never clear or overwrite a newer pending run.
- Phone controls rule: `touchControlsWanted()` / `syncTouchControlsVisibility()` run each frame so touch controls show whenever `game.state === 'playing'` on touch devices with no pause/saga/settings/controls overlay, and wave/boss transitions still restore them directly. `openSettingsPanel()` only opens from `menu`, `playing` or `paused`, so it cannot cover the multiplayer room-code field. Coarse-pointer pause screens use the `@media (pointer: coarse)` fallback in addition to `body.touch`. The rotate screen uses `#130c0c`/3px `#46372d`/square/hard shadow/VT323 with a gold `#d9c49b` kicker and bone `#efe2c6` title and body. Keep 844x390 and portrait phone checks real-touch; desktop 1280x720 stays unchanged.
- Heavy-load frame rule: phase-2 boss transforms pixelate only the per-boss/layer painted rect in `PIX_EXTENTS` and reuse cached `ImageData`/`out32` buffers (`pixelateRGBA` still returns a fresh buffer); `elementPresence(list, out)` and `elementIdsForPlayer(p, out)` may reuse output arrays; element frame helpers reuse `._frame`; patch ticks reuse `patchHitEnemies`/`patchHitBoss`; particles keep the same counts and batching fast paths; do not raise particle/blood/text/patch/netFx caps or the 500-boon save cap to gain speed. Measure with `tools/_r19_bench.cjs` before and after any hot-path change and keep output pixel-identical.
- All 12 named synergies and their stack counts are listed in `README.md` and `docs/API.md`; keep those lists, the wave table in `docs/API.md` and these facts in sync with the code.

- Sound and loaded-file rule: arena entrances play `Sound.sfx('arenaEntrance')` once per new arena (host start or guest inactive-to-active snapshot transition), never on repeated snapshots. SOUND off persists in `ironblood.muted`; music/effects levels persist in `musicVol`/`sfxVol` (defaults 70/85). With reduced motion, `IB.ArenaEntrance.draw({ reducedMotion: true })` skips the full-screen strike flash; with CRT off, `body.crt-off` hides the glass warp/bloom layer and `glassUnwarpPoint`/`glassRedirectTarget`/`glassTouchEnabled`/`IB.PostFX.glassOn` treat the warp as off so pointer aim matches the picture.
