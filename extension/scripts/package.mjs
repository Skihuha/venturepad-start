// Zips a build into a zip: dist/ → gee-extension-<version>.zip (unpacked-id build),
// --store: dist-store/ → gee-chrome-<version>.zip, --edge: dist-edge/ → gee-edge-<version>.zip.
// Refuses a test build, and checks the manifest's site access is exactly what MyGee declares.
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateRawSync, crc32 } from "node:zlib";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const edge = process.argv.includes("--edge");
const store = process.argv.includes("--store");
const dist = join(root, edge ? "dist-edge" : store ? "dist-store" : "dist");
const manifest = JSON.parse(readFileSync(join(dist, "manifest.json"), "utf8"));
// Since 1.2.0 MyGee is on every https and http site from install (it acts only on applications,
// funding calls and investor pages, or when asked). Exactly those two patterns: never local
// test hosts, files, <all_urls> or other schemes.
const ALL_SITES = ["http://*/*", "https://*/*"];
const sameSites = (list) => JSON.stringify([...(list ?? [])].sort()) === JSON.stringify(ALL_SITES);
const odd = [...(manifest.host_permissions ?? []), ...(manifest.content_scripts ?? []).flatMap((c) => c.matches ?? [])]
  .filter((h) => /127\.0\.0\.1|localhost|<all_urls>|^file:|^\*:/.test(h));
if (/test build/i.test(manifest.name) || odd.length) throw new Error(`dist/ is a test build or asks for local or file access (${odd.join(", ")}). Run npm run build.`);
if (!sameSites(manifest.host_permissions)) throw new Error(`host_permissions must be exactly ${ALL_SITES.join(" and ")}: ${JSON.stringify(manifest.host_permissions)}`);
if (manifest.optional_host_permissions?.length) throw new Error("No optional host permissions: MyGee asks for every site at install.");
if ((store || edge) && manifest.key) throw new Error("Store packages must not carry a key field (the store gives MyGee its id).");
if (!/^https:\/\//.test(manifest.content_security_policy.extension_pages.match(/connect-src (\S+)/)?.[1] ?? "")) throw new Error("connect-src must be an https origin.");

const files = [];
const walk = (d) => { for (const f of readdirSync(d).sort()) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else files.push(p); } };
walk(dist);

// minimal zip writer (deflate), no dependencies
const parts = [], central = [];
let offset = 0;
for (const p of files) {
  const name = Buffer.from(relative(dist, p).split("\\").join("/"));
  const data = readFileSync(p);
  const comp = deflateRawSync(data, { level: 9 });
  const crc = crc32(data);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0, 6); local.writeUInt16LE(8, 8);
  local.writeUInt32LE(0, 10); local.writeUInt32LE(crc >>> 0, 14); local.writeUInt32LE(comp.length, 18); local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(name.length, 26); local.writeUInt16LE(0, 28);
  parts.push(local, name, comp);
  const c = Buffer.alloc(46);
  c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0, 8); c.writeUInt16LE(8, 10);
  c.writeUInt32LE(0, 12); c.writeUInt32LE(crc >>> 0, 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(data.length, 24);
  c.writeUInt16LE(name.length, 28); c.writeUInt32LE(offset, 42);
  central.push(c, name);
  offset += 30 + name.length + comp.length;
}
const cd = Buffer.concat(central);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
const out = join(root, `gee-${edge ? "edge" : store ? "chrome" : "extension"}-${manifest.version}.zip`);
writeFileSync(out, Buffer.concat([...parts, cd, end]));
console.log(`${out}: ${files.length} files, ${(statSync(out).size / 1024).toFixed(0)} KB`);
