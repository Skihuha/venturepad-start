# VenturePrep films

Short product films for Instagram, TikTok and X: `sim` (Pitch Simulator) and `room` (Data Room).
A green giraffe coin leads each film and turns into the logo's giraffe at the end.

- `film.js`: every scene. Each frame depends only on the time, so any moment can be redrawn.
- `stage.html`: the page the film is drawn on. `render.cjs`: saves the frames.
- `sound.py`: music and effects, made from scratch, timed to the same beat as the picture.
- `finish.sh`: joins frames and sound into the Instagram, TikTok and X files.
- `cover.cjs`: the two Instagram cover images, readable inside the profile grid crop.
- `logo.json`, `ventureprep-logo-traced.svg`: the logo traced from the 331 x 200 PNG
  (`logo-trace.py`, then `logo-trace.js`). Replace it if the designer's original turns up.
- `land.json`: dots for the globe (`land.mjs`, Natural Earth outlines).

Everything shown on the phones is made up and marked "Example" on screen.

From the repository root, with Playwright, ffmpeg and numpy available:

    npm install --prefix scripts/films
    python3 -m http.server 8123 --bind 127.0.0.1 &
    cd scripts/films && mkdir -p final
    for w in 0 1 2 3; do node render.cjs sim P $w 4 & done; wait    # film, P tall or L wide; 4K at 60 a second
    python3 sound.py sim sim.wav
    ffmpeg -i sim.wav -af loudnorm=I=-14:TP=-1.5:LRA=9 -ar 48000 sim_m.wav
    bash finish.sh sim P

All four versions take about an hour on 4 cores. For a quick look: `node render.cjs sim P 0 1 1 30` (small, 30 a second).
The tall picture is drawn slightly larger than needed; Instagram and TikTok are two crops of it, TikTok's moved
up and left, away from its buttons.
