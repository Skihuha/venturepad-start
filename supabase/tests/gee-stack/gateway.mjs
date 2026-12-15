// Routes like the Supabase API gateway: /auth/v1 → Auth, /rest/v1 → PostgREST,
// /functions/v1/<name>/... → that function (which sees /<name>/...), and /storage/v1/object
// → a stand-in for Supabase Storage that keeps objects in $GEE_STACK_DIR/storage (service key only).
import http from "node:http"; import fs from "node:fs";
const [gw, auth, rest, fnBase] = process.argv.slice(2).map(Number);
const portsFile = `${process.env.GEE_STACK_DIR ?? "/tmp/gee-stack"}/fn-ports.json`;
const storeDir = `${process.env.GEE_STACK_DIR ?? "/tmp/gee-stack"}/storage`;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
function storage(req, res) {
  const send = (code, body) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
  if ((req.headers.authorization ?? "") !== `Bearer ${SERVICE}`) return send(403, { statusCode: "403", error: "Unauthorized", message: "service key only in this stand-in" });
  const rest = decodeURIComponent(req.url.split("?")[0].slice("/storage/v1/object/".length));
  if (rest.includes("..")) return send(400, { message: "bad path" });
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const body = Buffer.concat(chunks);
    if (req.method === "POST" || req.method === "PUT") {
      const file = `${storeDir}/${rest}`;
      if (fs.existsSync(file) && req.headers["x-upsert"] !== "true") return send(409, { statusCode: "409", error: "Duplicate", message: "The resource already exists" });
      fs.mkdirSync(file.slice(0, file.lastIndexOf("/")), { recursive: true });
      fs.writeFileSync(file, body);
      fs.writeFileSync(`${file}.type`, String(req.headers["content-type"] ?? ""));
      return send(200, { Key: rest, Id: rest });
    }
    if (req.method === "DELETE") {
      const bucket = rest.split("/")[0];
      const { prefixes = [] } = JSON.parse(body.toString() || "{}");
      for (const p of prefixes) { fs.rmSync(`${storeDir}/${bucket}/${p}`, { force: true }); fs.rmSync(`${storeDir}/${bucket}/${p}.type`, { force: true }); }
      return send(200, prefixes.map((name) => ({ name })));
    }
    if (req.method === "GET") {
      const file = `${storeDir}/${rest}`;
      if (!fs.existsSync(file)) return send(404, { statusCode: "404", error: "not_found", message: "Object not found" });
      const type = fs.existsSync(`${file}.type`) ? fs.readFileSync(`${file}.type`, "utf8") : "";
      res.writeHead(200, { "content-type": type || "application/octet-stream" });
      return res.end(fs.readFileSync(file));
    }
    send(405, { message: "method" });
  });
}

http.createServer((req, res) => {
  if (req.url.startsWith("/storage/v1/object/")) return storage(req, res);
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
    // functions that decide CORS themselves (Vary: Origin) are left alone, like Supabase does
    if (!h["access-control-allow-origin"] && !/origin/i.test(String(h["vary"] ?? ""))) { h["access-control-allow-origin"] = "*"; h["access-control-allow-headers"] = "*"; h["access-control-allow-methods"] = "*"; }
    res.writeHead(r.statusCode, h); r.pipe(res);
  });
  up.on("error", (e) => { res.writeHead(502); res.end(String(e)); });
  req.pipe(up);
}).listen(gw, "127.0.0.1");
