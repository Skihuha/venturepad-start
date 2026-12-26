# MyGee's walkthrough videos

Three short square videos: MyGee shows a new person around, so they learn the product without clicking through steps.
No voice: every word is in MyGee's chat boxes, music only when someone turns the sound on.

| Video | Length | Where | File |
|---|---|---|---|
| Computer | 60 s | beside the cursor on Home | `frontend/src/assets/walkthrough/computer.mp4` |
| Phone | 60 s | above the tab bar, about half the screen | `frontend/src/assets/walkthrough/phone.mp4` |
| Extension | 45 s | beside the steps on the welcome tab | `extension/public/tour/walkthrough.mp4` |

**When (site, founders only).** The goal questions mark the founder as due (`vp-walkthrough:<user id>`); it opens the first
time they are on Home after that, once per device. Replay: Tutorials, More › Show me around, Ask MyGee. Existing founders never get
it unasked. Investors and advisors keep the 3-stop walk (their menus differ), and so does a founder whose browser can't load the video.

**How it behaves.** Not a modal: the page keeps working. Escape, × or opening another page closes it. It starts without sound;
reduced motion, save-data and 2G wait for a tap. It ends on the founder's real next step (`loadFounderPath().next`), so
the button is part of the page, never drawn in the video. Player `components/walkthrough/WalkthroughVideo.tsx`, rules
`lib/walkthrough.ts` (tested), opened from `AppLayout.tsx`; extension `extension/src/panel/views/TourVideo.tsx`.

**Counting.** Site: funnel event `gee_tour_video` with `action` (`open`, `sound`, `next_step`, `close`, `finish`, `error`), `via`
(`auto`, `replay`), `cut` and, on closing, the `stop` (1 to 8) and seconds. Extension: `tour` on `gee_welcome_done`.

**The two site cuts differ.** Computers show the menu on the left with MyGee at the bottom of it (`side`, `SIDE`, `tellSide`); phones
show the tab bar. Both open on Home as it is: "Do this next", "This week", readiness.

**Changing it.** Scenes and lines are in `scripts/walkthrough/tour.js`. Check a frame with
`node scripts/walkthrough/render.cjs still web 17.2`, then `node scripts/walkthrough/render.cjs` redraws all three. When a menu
name, a tool or a line changes, also change `transcript()` in `lib/walkthrough.ts` (and `LINES` in `TourVideo.tsx`): that is what screen
readers get. Startups, grants and numbers in the videos are made up and marked "Example".

**Music.** "Sunsides, Mentor's speech" (royalty-free, supplied by the founder), re-cut to the scenes. Keep its licence page.
