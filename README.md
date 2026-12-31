# Saturn's Moons — Board Inspector

A static browser-based reference and verification tool for the Saturn's Moons board game.

## What's included

- Interactive layouts for all seven moons, including the shared physical board used by Mimas and Enceladus.
- Terrain counts, board dimensions, barriers, and special terrain.
- Basic actions, dice symbols, action charging, and card activation rules.
- A searchable, filterable reference for all 100 cards, including card effects and charge-step requirements.
- City placement, growth, scoring, resource production, storage, manufacturing, transportation, and link rules.
- Research, card draws, discards, upgrades, and game-end scoring rules.

## Run locally

Open a terminal in this folder and run:

```bash
python -m http.server 8000
```

Then open http://localhost:8000.

The browser fetches the JSON data files, so use a local web server rather than opening `index.html` directly.

## Deploy on Render

Create a **Static Site** connected to this GitHub repository:
- Root Directory: blank
- Build Command: blank
- Publish Directory: `.`

The site is static and uses the files in this repository:
- `index.html`
- `board-data.json`
- `cards-data.json`
- `card-charge-data.json`
