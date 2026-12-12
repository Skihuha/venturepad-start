// Routes like the Supabase API gateway: /auth/v1 → Auth, /rest/v1 → PostgREST,
// /functions/v1/<name>/... → that function (which sees /<name>/...).
import http from "node:http"; import fs from "node:fs";
const [gw, auth, rest, fnBase] = process.argv.slice(2).map(Number);
const portsFile = `${process.env.GEE_STACK_DIR ?? "/tmp/gee-stack"}/fn-ports.json`;
http.createServer((req, res) => {
  let port, p = req.url;
  if (p.startsWith("/auth/v1")) { port = auth; p = p.slice(8) || "/"; }
  else if (p.startsWith("/rest/v1")) { port = rest; p = p.slice(8) || "/"; }
  else if (p.startsWith("/functions/v1/")) {
    const name = p.slice(14).split(/[/?]/)[0];
    let ports = {}; try { ports = JSON.parse(fs.readFileSync(portsFile, "utf8")); } catch {}
    port = ports[name]; p = p.slice(13);
  }
  if (req.method === "OPTIONS" && !port) { res.writeHead(204, { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" }); return res.end(); }
  if (!port) { res.writeHead(404); return res.end("no route"); }
  const up = http.request({ host: "127.0.0.1", port, path: p, method: req.method, headers: { ...req.headers, host: `127.0.0.1:${port}` } }, (r) => {
    const h = { ...r.headers };
    if (!h["access-control-allow-origin"]) { h["access-control-allow-origin"] = "*"; h["access-control-allow-headers"] = "*"; h["access-control-allow-methods"] = "*"; }
    res.writeHead(r.statusCode, h); r.pipe(res);
  });
  up.on("error", (e) => { res.writeHead(502); res.end(String(e)); });
  req.pipe(up);
}).listen(gw, "127.0.0.1");
