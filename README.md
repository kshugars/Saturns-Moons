# Saturn's Moons

Browser-based board-game reference and playable prototype.

## Current pages

- `index.html` — Board Inspector and rules reference for all seven moons, basic actions, dice, and the 100-card catalog.
- `game.html` — JavaScript playable prototype for 2–6 players (one human player and one to five AI opponents).

## Prototype status

Implemented in the current prototype:

- Random board selection based on player count: one board for 2 players, two for 3–4, and three for 5–6.
- Seven distinct moon boards, including separate 7×5 Mimas and Enceladus boards; Enceladus has eight geothermal-zone spaces.
- Starting-city placement, dice selection and rolling, and simultaneous charging with one cube per action/card track. A cube advances along its track as charge accumulates; the ten-cube limit counts occupied tracks, not charge steps. Cubes are not reconfigured between tracks.
- Produce, Manufacture, Grow, Build, Transport, and Research basic actions.
- City-local goods, city growth costs, scoring, and physical city-token limits.
- Link geometry checks, chasm blocking, bridge/tunnel permissions, and Military Patrols same-edge overlap.
- Card charging from the per-step definitions for the 100-card catalog.
- Research draws, upgrade acquisition/storage, and AI resolution for a broad set of card effects.
- Passive upgrades including symbol conversions, production bonuses, Factory Automation System, High-Speed Cargo Vehicle, construction bonuses, Androids, Salvage Bots, Cargo Inspection Scanner, and Missile Defense Battery.
- Transport visit tracking within each card resolution, with the restriction resetting between cards.
- AI charging and action resolution, including resource-aware production/manufacturing, growth prioritization, route-based link building, transport selection, and special-card targeting.

Known limitations:

- AI strategy is still simplified and is not yet balanced through extensive match testing.
- Some complex card interactions and unusual edge cases may still need refinement.
- Human-facing action resolution has not yet been fully validated through complete browser playthroughs. Passing engine tests does not establish that every UI flow is correct.
- This remains a prototype, not a finished digital implementation of the full tabletop rules.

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

## Tests

With Node.js installed, run:

```bash
npm test
```

GitHub Actions also checks JavaScript syntax and runs the test suite on pushes and pull requests to `playable-game-prototype`. Check the latest run before treating a commit as verified.
