import { chromium } from "playwright";
const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
const p = await b.newPage();
await p.goto("https://naiban.co/apply/", { waitUntil: "networkidle", timeout: 45000 }).catch(e => console.log("goto:", e.message.split("\n")[0]));
console.log("title:", await p.title());
console.log("iframes:", JSON.stringify(await p.evaluate(() => [...document.querySelectorAll("iframe")].map(f => ({ src: f.src.slice(0, 120), w: f.offsetWidth, h: f.offsetHeight })))));
for (const f of p.frames()) console.log("frame:", f.url().slice(0, 100));
await b.close();
