# Saturn's Moons

Browser-based board-game reference and playable prototype.

## Current pages

- `index.html` — Board Inspector and rules reference for all seven moons, basic actions, dice, and the 100-card catalog.
- `game.html` — JavaScript playable prototype.

## Prototype status

Implemented in the current prototype:
- Random two-player game setup, separate Mimas and Enceladus boards, starting-city placement, dice selection and rolling, simultaneous charging, and the shared ten-cube limit.
- Produce, Manufacture, Grow, Build, Transport, and Research for basic actions.
- City-local goods, city growth costs, and physical city-token limits.
- Link geometry checks, chasm blocking, bridge/tunnel permissions, and Military Patrols same-edge overlap.
- Card charging from the exact per-step definitions for all 100 cards.
- Research draws, upgrade acquisition/storage, and supported card effects.
- Passive upgrades including symbol conversions, Engineering Lab, production bonuses, Manufacturing Optimizer, High-Speed Cargo Vehicle, construction bonuses, Androids, Salvage Bots, Smart Cargo Scanner, and Defensive Missiles.
- Several special effects, including charge changes, city downgrades, segment destruction, goods raids, Espionage, Defensive Missiles, Smart Cargo Scanner, and Military Planning.
- Transport visit tracking within each card resolution, with the restriction resetting between cards.
- Basic AI charging and simplified AI execution for supported effects.

Known limitations:
- The prototype is currently two-player; multiplayer for three to six players is not implemented.
- AI strategy and card selection/resolution are simplified. Some complex card effects and edge cases remain unsupported.
- Human-facing action resolution is not yet fully validated through browser play. Passing engine tests does not establish that every UI flow is correct.
- This remains a prototype, not a complete digital implementation of the rules.

Run the automated engine tests with `npm test`. Check the latest GitHub Actions run for the current branch before treating a commit as verified.

## Run locally

Serve the repository folder with any static HTTP server, then open `game.html` or `index.html`. For example:

```bash
python -m http.server 8000
```

Then visit `http://localhost:8000`.

## Render

For a Render Static Site:
- Root Directory: blank
- Build Command: blank
- Publish Directory: `.`

## Engine tests

With Node.js installed, run `npm test`.
