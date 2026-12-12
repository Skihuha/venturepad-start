// Runs Edge Functions under Deno, one process each, like the Supabase edge runtime.
// node functions.mjs <first-port> <functions-dir>; names come from GEE_STACK_FUNCTIONS (default "gee,dataroom").
import { spawn } from "node:child_process"; import path from "node:path"; import fs from "node:fs";
const [base, dir] = [Number(process.argv[2]), process.argv[3]];
const names = (process.env.GEE_STACK_FUNCTIONS ?? "gee,dataroom").split(",");
const wrapper = path.join(path.dirname(new URL(import.meta.url).pathname), "serve-fn.ts");
const ports = {};
names.forEach((n, i) => {
  ports[n] = base + 10 + i;
  const p = spawn("deno", ["run", "--allow-all", "--no-check", "--node-modules-dir=none", wrapper, String(ports[n]), path.join(dir, n, "index.ts")], { stdio: "inherit", env: process.env });
  p.on("exit", (c) => { console.error(`${n} exited ${c}`); process.exit(1); });
});
fs.writeFileSync(path.join(process.env.GEE_STACK_DIR ?? "/tmp/gee-stack", "fn-ports.json"), JSON.stringify(ports));
// a tiny health endpoint on the base port so up.sh knows the router is alive
import http from "node:http";
http.createServer((_q, r) => { r.end(JSON.stringify(ports)); }).listen(base, "127.0.0.1");
