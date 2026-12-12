// A tiny SMTP server that saves every message to <dir>/<recipient>.eml (local stack only).
import net from "node:net"; import fs from "node:fs"; import path from "node:path";
const [port, dir] = [Number(process.argv[2]), process.argv[3]];
fs.mkdirSync(dir, { recursive: true });
net.createServer((s) => {
  let data = false, buf = "", rcpt = [];
  const send = (l) => s.write(l + "\r\n");
  send("220 sink ESMTP");
  s.on("data", (chunk) => {
    buf += chunk.toString("utf8");
    let i;
    while ((i = buf.indexOf("\r\n")) >= 0 || (data && buf.includes("\r\n.\r\n"))) {
      if (data) {
        const end = buf.indexOf("\r\n.\r\n"); if (end < 0) return;
        const msg = buf.slice(0, end); buf = buf.slice(end + 5); data = false;
        for (const r of rcpt) fs.writeFileSync(path.join(dir, `${r.toLowerCase()}.eml`), msg);
        rcpt = []; send("250 OK"); continue;
      }
      const line = buf.slice(0, i); buf = buf.slice(i + 2);
      const cmd = line.slice(0, 4).toUpperCase();
      if (cmd === "EHLO" || cmd === "HELO") { s.write("250-sink\r\n250-AUTH PLAIN LOGIN\r\n250 OK\r\n"); }
      else if (cmd === "AUTH") send("235 OK");
      else if (cmd === "RCPT") { const m = /<([^>]+)>/.exec(line); if (m) rcpt.push(m[1]); send("250 OK"); }
      else if (cmd === "DATA") { data = true; send("354 go"); }
      else if (cmd === "QUIT") { send("221 bye"); s.end(); }
      else send("250 OK");
    }
  });
  s.on("error", () => {});
}).listen(port, "127.0.0.1");
