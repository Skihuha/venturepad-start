# VenturePrep films

Short product films for Instagram, TikTok and X: `sim` (Pitch Simulator) and `room` (Data Room).
A green giraffe coin leads each film and turns into the logo's giraffe at the end.

- `film.js`: every scene. Each frame depends only on the time, so any moment can be redrawn.
- `stage.html`: the page the film is drawn on. `render.cjs`: saves the frames.
- `logo.json`, `ventureprep-logo-traced.svg`: the logo traced from the 331 x 200 PNG
  (`logo-trace.py`, then `logo-trace.js`). Replace it if the designer's original turns up.
- `land.json`: dots for the globe (`land.mjs`, Natural Earth outlines).

Everything shown on the phones is made up and marked "Example" on screen.

From the repository root, with Playwright available:

    npm install --prefix scripts/films
    python3 -m http.server 8123 --bind 127.0.0.1 &
    cd scripts/films && node render.cjs sim P 30      # film, P tall or L wide, frames a second
    node render.cjs sim P 60 4                        # 4 = 4K
    ffmpeg -framerate 30 -i out/simP/%04d.jpg -c:v libx264 -crf 18 -pix_fmt yuv420p sim-tall.mp4
