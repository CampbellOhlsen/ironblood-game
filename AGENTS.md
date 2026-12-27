# Game project rules

This project builds small browser games that the owner plays with friends. Most are 2D canvas or Three.js games with a Vite build. Some have a Node server with WebSockets for multiplayer rooms.

## Before you finish any task
- Open the game in a real browser and play the changed part. Do not report a change as done from code alone.
- Check the console for errors and fix them first.
- Main target is desktop and phone browser unless the user says otherwise, so check both widths.
- Test at desktop width and phone width.
- Take a screenshot of the result and tell the user what you checked and what you could not check.

## Show progress in the chat
- During a long task, after each big step, stop and post a short update in the chat.
- Include a screenshot of the game right now, shown in the chat as an image in your message, not only a file path.
- Keep each update short: what changed and what is next.

## Gameplay and controls
- Change only what was asked. Do not rebalance or redesign unasked.
- Keep existing saves working. If a save format changes, migrate old saves.
- After changing controls, check keyboard and anything on screen matches, and test the opposite direction too.
- Keep multiplayer server-authoritative for hits, health and scores.
- Enemy damage stays exact to its shown area. Every enemy attack may only damage players inside the ground marker it draws, and the marker must show the full reach of the attack, for its whole active time.
- Every enemy ground marker is synced to all players in multiplayer. The host sends each marker's shape, position, size and timing, and every client shows the same marker at the same place, size and time.

## Art and content
- Use original art, names and moves. Do not copy Pokemon, Nintendo or other game sprites, fonts or data.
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

## How to report back
- Lead with what works and how to try it.
- List anything left out or untested plainly.
- If something only the owner can do (sign in, pay, approve), say exactly what and why.

End by confirming the file is at the project root and that it applies to all games in this project.
