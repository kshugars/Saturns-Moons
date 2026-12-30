# Saturn's Moons — Board Inspector

A static preview for checking the seven moon boards from `board-data.json`.

## Run locally
Open a terminal in this folder and run:

```bash
python -m http.server 8000
```

Then open http://localhost:8000.

The browser fetches `board-data.json`, so use a local web server rather than opening `index.html` directly.

## Deploy on Render
Create a **Static Site** connected to this GitHub repository:
- Root Directory: blank
- Build Command: blank
- Publish Directory: `.`

This is a board-layout verification preview, not the full game.
