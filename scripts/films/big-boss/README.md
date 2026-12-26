# The Big Boss: 45-second film

One meeting with a big investor, met in practice first. People in `head.js` (faces, hair, expressions)
and `cast.js` (bodies, hands, clothes, the investor); they replace the first paper figures in `rig.js`, which still holds
the props. The 17 scenes with their timing are in `film.js`, sound in `snd.py` (made from scratch), two tall layouts in `tall.js`.
The investor, scores and figures are made up; the phone screen is marked "Example".

From the repository root: `python3 -m http.server 8123 --bind 127.0.0.1 &`, then in this folder:

    mkdir -p fr && for i in 0 1 2; do node shot.cjs fr/ 1.5 $((i*15)):$((i*15+15)):24 & done; wait   # 1920 x 1080
    python3 snd.py
    ffmpeg -framerate 24 -i fr/%04d.jpg -i s.wav -pix_fmt yuv420p -t 45 story.mp4
