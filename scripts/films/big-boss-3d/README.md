# The Big Boss in 3D: 50-second film

The third version of `../big-boss`: real 3D rooms in white and VenturePrep green, a new camera angle in almost every shot.

- `eng.js`: the drawing engine (three.js, flat shading, ink outlines, sculpted shapes, arms and legs)
- `ppl.js`: the people. `sets.js`: rooms, city, props and the goat
- `film.js`: the shots, cameras, words and timing (written on a 55-second clock, played 1.1 times faster)
- `snd.py`: the sound, made from scratch on the same clock

The investor, scores and figures are made up; the phone screen is marked "Example".

Run `npm ci` in `scripts/films` once, then `python3 -m http.server 8123 --bind 127.0.0.1 &` from the repository root, then in this folder:

    mkdir -p fr && for r in 0:12 12:25 25:38 38:50; do node shot.cjs fr/f 'k=1.5&ss=1.6' $r:24 & done; wait   # 1920 x 1080
    python3 snd.py
    ffmpeg -framerate 24 -i fr/f%04d.jpg -i s.wav -pix_fmt yuv420p -shortest story.mp4

`k=3` gives 3840 x 2160. `w=720&h=1280` gives the tall layout, which still needs its cameras checked shot by shot.
