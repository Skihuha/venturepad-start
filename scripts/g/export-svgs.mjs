// ── Export MyGee's poses as standalone SVG files ─────────────────────────────────
// Reads the same path data the app uses (frontend/src/components/g/g-art.ts) and
// writes frontend/public/brand/g/*.svg for design, email and social use.
// Run from the repository root:  node scripts/g/export-svgs.mjs
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const art = fs.readFileSync(path.join(root, "frontend/src/components/g/g-art.ts"), "utf8");
const P = Object.fromEntries([...art.matchAll(/^  (\w+): "([^"]+)",$/gm)].map((m) => [m[1], m[2]]));
// The coat (patches, mane, hooves, face) from g-coat.ts, written by gen-coat.py.
const coatTs = fs.readFileSync(path.join(root, "frontend/src/components/g/g-coat.ts"), "utf8");
const C = JSON.parse(coatTs.split("// COAT-JSON-START")[1].split("// COAT-JSON-END")[0].replace(/^\s*export const G_COAT = /, "").replace(/ as const;\s*$/, ""));
const out = path.join(root, "frontend/public/brand/g");
fs.mkdirSync(out, { recursive: true });

// Same colours as styles/g.css.
const K = { coat: "#f0cd8c", cream: "#f8ecd6", a: "#af5f27", b: "#97491c", mane: "#743a1b", face: "#ecc483", muzzle: "#f3e2c4", ear: "#e4a674", dark: "#352015", tail: "#c08a4a", eye: "#1f130c" };
const BODY = K.dark, GREEN = "#7ED957", GROUND = "#d1d5db";
const css = `.l,.n,.h{transform-box:fill-box}.l{transform-origin:50% 0}.n{transform-origin:30% 92%}.h{transform-origin:50% 88%}.f{filter:brightness(.84) saturate(1.1)}`;
const defs = `<defs><linearGradient id="leg" x1="0" y1="0" x2="0" y2="1"><stop offset=".45" stop-color="${K.coat}"/><stop offset=".86" stop-color="${K.cream}"/></linearGradient></defs>`;
const eye = (x) => `<circle cx="${x}" cy="35.8" r="1.15" fill="${K.eye}"/><circle cx="${x + 0.36}" cy="35.44" r="0.34" fill="#fff"/>`;
const patches = (d) => `<path d="${d[0]}" fill="${K.a}"/><path d="${d[1]}" fill="${K.b}"/>`;
const headArt = (eyes) => `<path d="${P.head}" fill="${K.face}"/><path d="${C.ears}" fill="${K.ear}"/><path d="${C.headSpots}" fill="${K.a}"/>`
  + `<path d="${C.muzzle}" fill="${K.muzzle}"/><path d="${C.nostrils}" fill="${K.dark}"/><path d="${C.horns}" fill="${K.dark}"/>`
  + (eyes === "both" ? eye(22.6) + eye(27.4) : eye(22.9));
const neckArt = () => `<path d="${P.neck}" fill="none"/><path d="${C.neckBase}" fill="${K.coat}"/>${patches(C.neck)}<path d="${C.mane}" fill="${K.mane}"/>`;

function giraffe({ neck = 0, head = 0, legs = {}, eyes = "side", bob = 0 } = {}) {
  const leg = (k, cls, far) => `<g class="l${far ? " f" : ""}"${legs[cls] ? ` style="transform:rotate(${legs[cls]}deg)"` : ""}><path d="${P[k]}" fill="none"/>`
    + `<path d="${C[k + "Base"]}" fill="url(#leg)"/>${patches(C[k])}<path d="${C[k + "Hoof"]}" fill="${K.dark}"/></g>`;
  return `<g transform="translate(0 ${bob})"><path d="${P.tail}" fill="none" stroke="${K.tail}" stroke-width="1.3" stroke-linecap="round"/><path d="${P.tuft}" fill="${K.dark}"/>`
    + leg("legRF", "rf", true) + leg("legFF", "ff", true) + `<path d="${P.torso}" fill="${K.coat}"/>${patches(C.torso)}`
    + `<g class="n" style="transform:rotate(${neck}deg)">${neckArt()}<g class="h" style="transform:rotate(${head}deg)">${headArt(eyes)}`
    + `</g></g>` + leg("legRN", "rn") + leg("legFN", "fn") + `</g>`;
}
const ground = `<line x1="-4" x2="108" y1="219.4" y2="219.4" stroke="${GROUND}" stroke-width="0.8" stroke-linecap="round"/>`;
const svg = (title, body, viewBox = "-4 14 112 210") =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" role="img" aria-label="${title}"><title>${title}</title><style>${css}</style>${defs}${body}</svg>\n`;

const files = {
  // The logo-style silhouette: one flat colour, outlines only.
  "g-silhouette.svg": svg("MyGee, the VenturePrep giraffe (silhouette)", `<g fill="#2c3135">${["tuft", "legRF", "legFF", "torso", "neck", "head", "legRN", "legFN"].map((k) => `<path d="${P[k]}"/>`).join("")}<path d="${P.tail}" fill="none" stroke="#2c3135" stroke-width="1.3" stroke-linecap="round"/></g>`),
  "g-standing.svg": svg("MyGee standing, looking towards the horizon", giraffe()),
  "g-thinking.svg": svg("MyGee thinking", giraffe({ neck: -2, head: -11 }) + `<circle cx="36" cy="27" r="1.1" fill="${GREEN}"/><circle cx="39.6" cy="23.2" r="1.5" fill="${GREEN}"/><circle cx="44" cy="18.8" r="2" fill="${GREEN}"/>`),
  "g-reviewing.svg": svg("MyGee reviewing a document", giraffe({ neck: -7, head: 16 }) + `<rect x="3" y="44" width="15" height="19" rx="1.6" fill="#fff" stroke="${BODY}" stroke-width="0.9"/><line x1="6" x2="15" y1="49" y2="49" stroke="${GREEN}" stroke-width="1.2" stroke-linecap="round"/><line x1="6" x2="14" y1="53" y2="53" stroke="${BODY}" stroke-width="0.8" stroke-linecap="round"/><line x1="6" x2="12" y1="56.5" y2="56.5" stroke="${BODY}" stroke-width="0.8" stroke-linecap="round"/>`),
  "g-acknowledging.svg": svg("MyGee facing you, acknowledging", giraffe({ head: 5, eyes: "both" })),
  "g-running.svg": svg("MyGee running (one frame of the loop)", ground + giraffe({ neck: -3, legs: { fn: 20, ff: -16, rn: -17, rf: 18 }, bob: -1.2 })),
  "g-avatar.svg": svg("MyGee (head)", `<circle cx="24.5" cy="33.5" r="13.5" fill="${GREEN}" fill-opacity="0.18"/>${neckArt()}${headArt("side")}`, "11 20 27 27"),
  // Square app icon (Google sign-in branding, app stores): MyGee's head on a soft green tile.
  "g-app-icon.svg": svg("MyGee, the VenturePrep giraffe", `<rect x="11" y="20" width="27" height="27" fill="#eef8e6"/>${neckArt()}${headArt("side")}`, "11 20 27 27"),
  "g-loading.svg": svg("MyGee loading (still)", ground + giraffe()),
  "g-reduced-motion.svg": svg("MyGee (still, for reduced motion)", ground + giraffe()),
};
for (const [name, body] of Object.entries(files)) fs.writeFileSync(path.join(out, name), body);
console.log(Object.keys(files).map((f) => `${f} ${fs.statSync(path.join(out, f)).size} B`).join("\n"));
