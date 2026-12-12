// ── Export Gee's poses as standalone SVG files ─────────────────────────────────
// Reads the same path data the app uses (frontend/src/components/g/g-art.ts) and
// writes frontend/public/brand/g/*.svg for design, email and social use.
// Run from the repository root:  node scripts/g/export-svgs.mjs
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const art = fs.readFileSync(path.join(root, "frontend/src/components/g/g-art.ts"), "utf8");
const P = Object.fromEntries([...art.matchAll(/^  (\w+): "([^"]+)",$/gm)].map((m) => [m[1], m[2]]));
const out = path.join(root, "frontend/public/brand/g");
fs.mkdirSync(out, { recursive: true });

const BODY = "#2c3135", GREEN = "#7ED957", GROUND = "#d1d5db";
const css = `.l,.n,.h{transform-box:fill-box}.l{transform-origin:50% 0}.n{transform-origin:30% 92%}.h{transform-origin:50% 88%}`;
const eye = (x) => `<circle cx="${x}" cy="35.8" r="0.95" fill="#fff"/>`;

function giraffe({ neck = 0, head = 0, legs = {}, eyes = "side", bob = 0 } = {}) {
  const leg = (k, cls) => `<path class="l" d="${P[k]}" fill="${BODY}"${legs[cls] ? ` style="transform:rotate(${legs[cls]}deg)"` : ""}/>`;
  return `<g transform="translate(0 ${bob})"><path d="${P.tail}" fill="none" stroke="${BODY}" stroke-width="1.3" stroke-linecap="round"/><path d="${P.tuft}" fill="${BODY}"/>`
    + leg("legRF", "rf") + leg("legFF", "ff") + `<path d="${P.torso}" fill="${BODY}"/>`
    + `<g class="n" style="transform:rotate(${neck}deg)"><path d="${P.neck}" fill="${BODY}"/><g class="h" style="transform:rotate(${head}deg)"><path d="${P.head}" fill="${BODY}"/>`
    + (eyes === "both" ? eye(22.6) + eye(27.4) : eye(22.9)) + `</g></g>` + leg("legRN", "rn") + leg("legFN", "fn") + `</g>`;
}
const ground = `<line x1="-4" x2="108" y1="219.4" y2="219.4" stroke="${GROUND}" stroke-width="0.8" stroke-linecap="round"/>`;
const svg = (title, body, viewBox = "-4 14 112 210") =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" role="img" aria-label="${title}"><title>${title}</title><style>${css}</style>${body}</svg>\n`;

const files = {
  "g-silhouette.svg": svg("Gee, the VenturePrep giraffe (silhouette)", `<g>${giraffe().replace(/<circle[^>]+>/g, "")}</g>`),
  "g-standing.svg": svg("Gee standing, looking towards the horizon", giraffe()),
  "g-thinking.svg": svg("Gee thinking", giraffe({ neck: -2, head: -11 }) + `<circle cx="36" cy="27" r="1.1" fill="${GREEN}"/><circle cx="39.6" cy="23.2" r="1.5" fill="${GREEN}"/><circle cx="44" cy="18.8" r="2" fill="${GREEN}"/>`),
  "g-reviewing.svg": svg("Gee reviewing a document", giraffe({ neck: -7, head: 16 }) + `<rect x="3" y="44" width="15" height="19" rx="1.6" fill="#fff" stroke="${BODY}" stroke-width="0.9"/><line x1="6" x2="15" y1="49" y2="49" stroke="${GREEN}" stroke-width="1.2" stroke-linecap="round"/><line x1="6" x2="14" y1="53" y2="53" stroke="${BODY}" stroke-width="0.8" stroke-linecap="round"/><line x1="6" x2="12" y1="56.5" y2="56.5" stroke="${BODY}" stroke-width="0.8" stroke-linecap="round"/>`),
  "g-acknowledging.svg": svg("Gee facing you, acknowledging", giraffe({ head: 5, eyes: "both" })),
  "g-running.svg": svg("Gee running (one frame of the loop)", ground + giraffe({ neck: -3, legs: { fn: 20, ff: -16, rn: -17, rf: 18 }, bob: -1.2 })),
  "g-avatar.svg": svg("Gee (head)", `<circle cx="24.5" cy="33.5" r="13.5" fill="${GREEN}" fill-opacity="0.18"/><path d="${P.neck}" fill="${BODY}"/><path d="${P.head}" fill="${BODY}"/>${eye(22.9)}`, "11 20 27 27"),
  "g-loading.svg": svg("Gee loading (still)", ground + giraffe()),
  "g-reduced-motion.svg": svg("Gee (still, for reduced motion)", ground + giraffe()),
};
for (const [name, body] of Object.entries(files)) fs.writeFileSync(path.join(out, name), body);
console.log(Object.keys(files).map((f) => `${f} ${fs.statSync(path.join(out, f)).size} B`).join("\n"));
