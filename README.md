# Saturn's Moons

Browser-based board-game reference and playable prototype.

## Current pages

- `index.html` — Board Inspector and rules reference for all seven moons, basic actions, dice, and the 100-card catalog.
- `game.html` — early JavaScript playable prototype.

## Prototype status

The prototype currently implements:
- Random selection of one moon board for a two-player game.
- Random first player and the correct forward/reverse starting-city placement sequence.
- Separate Mimas and Enceladus boards, each with its own 7 × 5 layout.
- AI starting-city placement.
- The six-die pool and two-die selection/rolling.
- Simultaneous per-player use of the rolled symbols.
- Basic-action charge thresholds and symbol eligibility.
- Persistent partial charge and the ten-charge-cube limit.
- An initial AI charge-allocation policy with Easy, Medium, and Hard difficulty settings reserved for refinement.

**Implemented in the current prototype:** engine and player interface for Produce, Manufacture, and Grow; city-local goods display; manual selection of the city and upgrade goods; AI heuristics for those three actions; and round action-resolution sequencing.\n\n**Not yet implemented:** Build, Transport, and Research resolution; card charging and effects; link geometry; full multiplayer beyond two seats; and complete AI strategy. The AI uses simplified heuristics for the three supported actions and logs when it cannot carry out a required action. Unsupported actions cannot yet be resolved by the human interface. The current prototype is an engine/UI foundation, not yet a complete playable game. These rules will be implemented and tested in stages rather than approximated silently.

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