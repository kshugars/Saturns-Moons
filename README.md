# Saturn's Moons

Browser-based board-game reference and playable prototype.

## Current pages

- `index.html` — Board Inspector and rules reference for all seven moons, basic actions, dice, and the 100-card catalog.
- `game.html` — early JavaScript playable prototype.

## Prototype status

Implemented in the current prototype:
- Random moon selection for a two-player game, separate Mimas and Enceladus boards, starting-city placement, dice selection and rolling, simultaneous charging, and the ten-cube limit.
- Produce, Manufacture, Grow, Build-segment placement, Transport, and Research draw interfaces.
- City-local goods and growth-token limits.
- Link geometry checks, chasm blocking, river bridge and mountain tunnel permissions, and Military Patrols same-edge overlap permission.
- Card charging from the exact per-step definitions for all 100 cards.
- Research draws, upgrade acquisition/storage, and common basic card effects.
- Transport good tracking within a card resolution, with visit restrictions resetting between cards.
- Basic AI charging and simplified AI execution for supported effects.

Still incomplete:
- Passive upgrade effects beyond the currently wired Build permissions.
- Special card effects, destruction/downgrade effects, complex production/manufacturing/transport modifiers, and some multi-segment Build bonuses.
- Full strategic AI behavior and multiplayer beyond two seats.
- Some mandatory effects remain unsupported; the prototype blocks rather than silently skipping those effects.

This is an evolving prototype, not yet a complete rules implementation. Run the tests locally with `npm test`; automated CI status should be checked against the latest commit before treating changes as verified.
 
## Run locally

Serve the repository folder with any static HTTP server, then open `game.html` or `index.html`. For example:

```bash
python -m http.server 8000
```

Then visit `http://localhost:8000`.

## Render

Use a Render Static Site with:
- Root Directory: blank
- Build Command: blank
- Publish Directory: `.`
\n\n## Engine tests\n\nWith Node.js installed, run `npm test` to execute the engine unit tests. The tests have been added; run them locally with `npm test`.\n