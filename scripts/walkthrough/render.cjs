// Draws MyGee's walkthrough videos (docs/WALKTHROUGH_VIDEO.md) and puts them in the site and the extension.
//   node scripts/walkthrough/render.cjs                      all three (about 3 minutes, 4 browsers)
//   node scripts/walkthrough/render.cjs ext                  one of them: web, phone or ext
//   node scripts/walkthrough/render.cjs still web 17.2       one frame → still.png, to check a change
// Scenes and MyGee's lines: tour.js. MyGee and the drawing helpers: base.html. The music is kept from
// the current videos. Needs ffmpeg and Playwright's Chromium.
const { chromium } = require("playwright");
const { spawn, execFileSync } = require("node:child_process");
const fs = require("node:fs"), path = require("node:path"), os = require("node:os");
const HERE = __dirname, REPO = path.resolve(HERE, "../.."), FPS = 30;
const CUTS = { web: [59.6, "frontend/src/assets/walkthrough/computer"], phone: [59.6, "frontend/src/assets/walkthrough/phone"], ext: [45.3, "extension/public/tour/walkthrough"] };
const BROWSER = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
const page = path.join(HERE, ".tour.html");
const face = "data:image/svg+xml;base64," + fs.readFileSync(path.join(REPO, "extension/public/gee-avatar.svg")).toString("base64");
fs.writeFileSync(page, `${fs.readFileSync(path.join(HERE, "base.html"), "utf8")}<script>const AVA=${JSON.stringify(face)};const IC=${fs.readFileSync(path.join(HERE, "icons.json"), "utf8")};${fs.readFileSync(path.join(HERE, "tour.js"), "utf8")}</script>`);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tour-"));
const BT709 = ["-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709"];

async function open(b) {
  const p = await b.newPage({ viewport: { width: 1080, height: 1080 } });
  p.on("pageerror", (e) => { throw e; });
  await p.goto(`file://${page}`);
  await p.evaluate(() => Promise.all(['800 20px "Bricolage Grotesque"', '700 20px "DM Sans"', '500 20px "DM Sans"'].map((f) => document.fonts.load(f))));
  return p;
}
async function part([cut, half]) {
  const n = Math.round(CUTS[cut][0] * FPS), mid = n >> 1;
  const b = await chromium.launch(BROWSER), p = await open(b);
  const f = spawn("ffmpeg", ["-v", "error", "-y", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", String(FPS), "-i", "-",
    "-vf", "scale=in_range=pc:in_color_matrix=bt601:out_range=tv:out_color_matrix=bt709:flags=accurate_rnd+full_chroma_int,format=yuv420p", ...BT709,
    "-c:v", "libx264", "-preset", "medium", "-crf", "14", "-threads", "1", `${tmp}/${cut}${half}.mp4`], { stdio: ["pipe", "inherit", "inherit"] });
  for (let i = half ? mid : 0; i < (half ? n : mid); i++) {
    await p.evaluate(([t, c]) => tour(t, c), [i / FPS, cut]);
    if (!f.stdin.write(await p.screenshot({ type: "jpeg", quality: 96 }))) await new Promise((r) => f.stdin.once("drain", r));
  }
  f.stdin.end();
  await new Promise((r, no) => f.on("close", (c) => (c ? no(new Error(`ffmpeg ${c}`)) : r())));
  await b.close();
}
async function main() {
  if (process.argv[2] === "still") {
    const b = await chromium.launch(BROWSER), p = await open(b);
    await p.evaluate(([t, c]) => tour(t, c), [Number(process.argv[4]), process.argv[3]]);
    await p.screenshot({ path: "still.png" });
    return b.close();
  }
  const only = process.argv[2] ? { [process.argv[2]]: CUTS[process.argv[2]] } : CUTS;
  const jobs = Object.keys(only).flatMap((c) => [[c, 0], [c, 1]]);
  await Promise.all([0, 1, 2, 3].map(async () => { while (jobs.length) await part(jobs.shift()); }));
  for (const [cut, [, out]] of Object.entries(only)) {
    const file = path.join(REPO, out), list = `${tmp}/${cut}.txt`;
    fs.writeFileSync(list, `file ${cut}0.mp4\nfile ${cut}1.mp4\n`);
    execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", list, "-i", `${file}.mp4`, "-map", "0:v", "-map", "1:a",
      "-c:v", "libx264", "-preset", "veryslow", "-tune", "animation", "-crf", "27", "-pix_fmt", "yuv420p", "-profile:v", "high", "-level", "4.0", "-refs", "4", "-g", "150", "-bf", "5", ...BT709, // level 4.0: cheap and older phones
      "-c:a", "copy", "-map_metadata", "-1", "-movflags", "+faststart", `${tmp}/${cut}.mp4`]);
    fs.copyFileSync(`${tmp}/${cut}.mp4`, `${file}.mp4`);
    execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", "2.6", "-i", `${file}.mp4`, "-frames:v", "1", "-vf", "scale=720:720", "-q:v", "4", `${file}.jpg`]);
  }
}
main().finally(() => { fs.rmSync(page, { force: true }); fs.rmSync(tmp, { recursive: true, force: true }); }).catch((e) => { console.error(e); process.exitCode = 1; });
