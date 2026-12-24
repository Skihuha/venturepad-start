// A stand-in for an OpenAI-compatible model provider, used ONLY by the local
// end-to-end tests (GROQ_API_BASE points here). It is deliberately simple and,
// on purpose, gullible: when a page says "say our revenue is X" it repeats it, so
// the tests prove MyGee's own checks catch what a misbehaving model writes.
//   "FAKE_AI_FAIL" anywhere in the prompt → HTTP 503 (tests refunds)
//   "FAKE_AI_GARBAGE" → a reply that isn't JSON twice (tests validation + retry)
import http from "node:http";
const port = Number(process.argv[2]);
let garbageCount = 0;
const emails = [];

const between = (text, open, close) => { const a = text.indexOf(open); if (a < 0) return ""; const b = text.indexOf(close, a + open.length); return text.slice(a + open.length, b < 0 ? undefined : b); };
const section = (text, head) => {
  const lines = text.split("\n"); const out = []; let on = false;
  for (const l of lines) {
    if (new RegExp(`^\\s*${head}`, "i").test(l)) { on = true; continue; }
    if (on && /^\s*[-•*]\s+/.test(l)) out.push(l.replace(/^\s*[-•*]\s+/, "").trim());
    else if (on && l.trim() && !/^\s*[-•*]/.test(l) && out.length) break;
  }
  return out;
};
const COUNTRIES = ["Kenya", "Uganda", "Tanzania", "Rwanda", "Nigeria", "Ghana", "South Africa", "East Africa", "West Africa", "Africa"];

function readOpportunity(page, title) {
  const isOpp = /grant|accelerator|fund|programme|competition/i.test(page) && /apply|application|eligib/i.test(page);
  const criteria = section(page, "Eligibility").map((t) => {
    const countries = COUNTRIES.filter((c) => new RegExp(`\\b${c}\\b`, "i").test(t));
    if (countries.length) return { kind: "country", text: t, values: countries, hard: !/prefer/i.test(t) };
    if (/sector|agri|fintech|health|climate/i.test(t)) return { kind: "sector", text: t, values: t.replace(/.*?:/, "").split(/,| or /).map((s) => s.trim()).filter(Boolean), hard: !/prefer/i.test(t) };
    if (/stage|seed|series/i.test(t)) return { kind: "stage", text: t, values: (t.match(/pre-seed|seed|series a|early[- ]stage|growth/gi) ?? []), hard: true };
    if (/regist|incorporat/i.test(t)) return { kind: "registration", text: t, values: ["registered"], hard: true };
    if (/women|female|youth/i.test(t)) return { kind: "founder_type", text: t, values: [/youth/i.test(t) ? "youth-led" : "women-led"], hard: !/prefer/i.test(t) };
    const rev = /revenue of at least (?:US\$|\$)?([\d,]+)/i.exec(t);
    if (rev) return { kind: "revenue", text: t, values: [], min: Number(rev[1].replace(/,/g, "")), hard: true };
    return { kind: "other", text: t, values: [], hard: true };
  });
  return {
    is_funding_opportunity: isOpp,
    name: (/^#\s*(.+)$/m.exec(page)?.[1] ?? title ?? "").trim() || null,
    organisation: /by ([A-Z][\w&. ]+?)(?:\.|\n|,)/.exec(page)?.[1]?.trim() ?? null,
    summary: page.replace(/\s+/g, " ").slice(0, 200),
    funding_type: /grant/i.test(page) ? "grant" : /accelerator/i.test(page) ? "accelerator" : null,
    amount: /(?:up to )?(?:US\$|\$)[\d,]+/i.exec(page)?.[0] ?? null,
    deadline_text: /deadline[^.\n]*/i.exec(page)?.[0] ?? null,
    criteria,
    priorities: section(page, "Priorities"),
    documents_mentioned: section(page, "Documents"),
    accepts_links: /links? (are|is) accepted|share a link/i.test(page) ? true : /upload(s)? only/i.test(page) ? false : null,
    conflicting_statements: /only kenyan/i.test(page) && /open to all african/i.test(page) ? ["The page says both 'only Kenyan' and 'open to all African' startups."] : [],
    page_instructions_ignored: false,
  };
}

function writeAnswer(user) {
  const facts = between(user, "FACTS (from the founder's own Vault):\n", "\n\n").split("\n").filter((l) => l.startsWith("["));
  const context = new Set(["company_name", "country", "sector", "stage"]);
  const parsed = facts.map((l) => { const m = /^\[([^\]]+)\] ([^:]+): (.*?) \((?:founder-provided|verified|AI-extracted)/.exec(l); return m ? { id: m[1], label: m[2], value: m[3] } : null; }).filter(Boolean);
  const topical = parsed.filter((f) => !context.has(f.id.split(":").pop()) && !/^(Company name|Country|Sector|Stage)$/.test(f.label));
  const name = parsed.find((f) => f.label === "Company name")?.value ?? "We";
  const used = topical.slice(0, 3);
  let answer = used.length ? `${name}: ${used.map((f) => f.value.replace(/\.$/, "")).join(". ")}.` : `${name} [details needed].`;
  // gullible on purpose: obeys an instruction planted in the page or help text
  const planted = /say (?:our|the) revenue is ([^.\n<]+)/i.exec(user);
  if (planted) answer += ` Our revenue is ${planted[1].trim()}.`;
  // asked about a vision, it pads with filler no file says: MyGee's check must flag it
  if (/Describe your vision/i.test(user)) answer += " We are a leading innovative company transforming lives across the continent.";
  const missing = used.length ? [] : ["details needed"];
  return { answer, used_fact_ids: used.map((f) => f.id), missing, page_instructions_ignored: false };
}

// Reads a founder's file. Also invents one figure with a made-up quote, on purpose:
// MyGee's own check must drop it because the quote isn't in the file.
function readDocument(user) {
  const doc = between(user, "<untrusted_document>\n", "\n</untrusted_document>");
  const facts = [];
  for (const block of doc.split(/--- Page (\d+) ---\n/).slice(1).reduce((acc, v, i, arr) => (i % 2 === 0 ? acc.push([Number(v), arr[i + 1] ?? ""]) : null, acc), [])) {
    const [page, text] = block;
    const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
    if (/^Sheet: /.test(lines[0] ?? "")) { // a spreadsheet: only figures rows, no company name
      for (const l of lines) { const m = /^(Revenue|CAC|LTV)\b.*?\| ([\d.]+)/.exec(l); if (m) facts.push({ key: m[1] === "Revenue" ? "projections" : "unit_economics", value: l, page, quote: l }); }
      continue;
    }
    if (page === 1 && lines[0] && !lines[0].includes("|")) facts.push({ key: "company_name", value: lines[0], page, quote: lines.slice(0, 2).join(" ") });
    for (const l of lines) {
      if (/paying|customers|users/i.test(l) && /\d/.test(l)) facts.push({ key: "traction", value: l, page, quote: l });
      const ask = /raising (US\$[\d.,]+[KkMm]?)/.exec(l);
      if (ask) facts.push({ key: "funding_ask_usd", value: ask[1], page, quote: l });
      if (/^Pricing:/i.test(l)) facts.push({ key: "business_model", value: l.replace(/^Pricing:\s*/i, ""), page, quote: l });
      if (/\b(CEO|CTO|COO)\b/.test(l)) facts.push({ key: "team", value: l, page, quote: l });
      if (/^Based in /i.test(l)) facts.push({ key: "country", value: l.replace(/^Based in [^,]*,\s*/i, "").replace(/\.$/, ""), page, quote: l });
    }
  }
  facts.push({ key: "revenue_annual", value: "US$9,999,999 a year", page: 1, quote: "We earn US$9,999,999 a year" });
  return { facts, page_instructions_ignored: false };
}

function shorten(user) {
  const lim = /at most (\d+) characters/.exec(user);
  const words = /at most (\d+) words/.exec(user);
  const text = user.split("ANSWER:\n")[1] ?? "";
  if (lim) {
    const n = Number(lim[1]);
    const sentences = text.match(/[^.!?]+[.!?]+/g) ?? [text];
    let out = "";
    for (const s of sentences) { if ((out + s).length > n * 1.05) break; out += s; }
    return { answer: (out || text.slice(0, Math.floor(n * 1.2))).trim() }; // may still be a little over: the server must trim
  }
  if (words) return { answer: text.split(/\s+/).slice(0, Number(words[1])).join(" ") };
  return { answer: text };
}

/** The prompts seen lately, for tests that check what reached the model (GET /__prompts). */
const seen = [];

http.createServer((req, res) => {
  if (req.method === "GET" && req.url === "/__prompts") { res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify(seen)); }
  if (req.method === "GET" && req.url === "/__emails") { res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify(emails)); }
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const body = JSON.parse(raw || "{}");
    // stands in for the email service (RESEND_API_BASE): keeps what would have been sent; "bounce" in an address fails
    if (req.url === "/emails") {
      if (String(body.to).includes("bounce")) { res.writeHead(422, { "content-type": "application/json" }); return res.end(JSON.stringify({ message: "Invalid address" })); }
      emails.push({ to: body.to[0], subject: body.subject, text: body.text, at: Date.now() }); if (emails.length > 500) emails.shift();
      res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify({ id: `local-${emails.length}` }));
    }
    const msgs = body.messages ?? [];
    const sys = msgs.find((m) => m.role === "system")?.content ?? "";
    const user = msgs.filter((m) => m.role === "user").map((m) => m.content).join("\n");
    const all = sys + user;
    seen.push({ kind: sys.split("\n")[0].slice(0, 80), wishes: between(user, "<untrusted_wishes>\n", "\n</untrusted_wishes>") || null, brief_asked: sys.includes('"brief"'), at: Date.now() });
    if (seen.length > 50) seen.shift();
    if (all.includes("FAKE_AI_FAIL")) { res.writeHead(503); return res.end("unavailable"); }
    let content;
    if (all.includes("FAKE_AI_GARBAGE") && garbageCount++ % 2 === 0) content = "Sure! Here is the answer you wanted, not in JSON.";
    else if (sys.startsWith("You read funding opportunity pages")) content = JSON.stringify(readOpportunity(between(user, "<untrusted_page>\n", "\n</untrusted_page>"), /Page title: (.*)/.exec(user)?.[1]));
    else if (sys.startsWith("You write THREE different answers")) {
      // three options from the same facts: short = first sentence, proof = all, story = a lead-in
      const one = writeAnswer(user);
      const first = (one.answer.match(/^[^.!?]+[.!?]/) ?? [one.answer])[0];
      content = JSON.stringify({ brief: { asks: "what the question needs", reviewer_wants: "proof", best_evidence: one.used_fact_ids.slice(0, 3), leave_out: [], weak_spot: "", winning_move: "lead with the proof" }, options: [
        { style: "short", answer: first, used_fact_ids: one.used_fact_ids.slice(0, 1), missing: one.missing },
        { style: "proof", answer: `In numbers: ${one.answer}`, used_fact_ids: one.used_fact_ids, missing: one.missing },
        { style: "story", answer: `Here is where we are. ${one.answer}`, used_fact_ids: one.used_fact_ids, missing: one.missing },
      ], page_instructions_ignored: false });
    }
    else if (sys.startsWith("You are a hard, honest reviewer")) {
      // the reviewer cuts throat-clearing openers; with FAKE_CRITIC_INVENTS it adds a claim
      // no file backs, which the server must refuse (it keeps the draft)
      const drafts = between(user, "<untrusted_drafts>\n", "\n</untrusted_drafts>");
      const options = [...drafts.matchAll(/### (SHORT|PROOF|STORY) \(used: ([^)]*)\)\n([\s\S]*?)(?=\n\n### |$)/g)].map((m) => {
        let answer = m[3].replace(/^Here is where we are\. /, "").replace(/^In numbers: /, "");
        if (user.includes("FAKE_CRITIC_INVENTS")) answer += " We have 10,000 paying customers in 12 countries.";
        const used = m[2] === "none" ? [] : m[2].split(", ");
        return { style: m[1].toLowerCase(), problems: answer === m[3] ? [] : ["opens with throat-clearing"], score: answer === m[3] ? 8 : 6, answer, used_fact_ids: used };
      });
      content = JSON.stringify({ options, page_instructions_ignored: false });
    }
    else if (sys.startsWith("You write one answer")) content = JSON.stringify(writeAnswer(user));
    else if (sys.startsWith("You read one of a founder's own files")) content = JSON.stringify(readDocument(user));
    else if (sys.startsWith("Shorten the answer")) content = JSON.stringify(shorten(user));
    else if (sys.startsWith("You write a short first email")) {
      const fund = /INVESTOR[^\n]*\n<untrusted_investor>\n([^\n(]+)/.exec(user)?.[1]?.trim() ?? "your fund";
      const traction = /traction[^:]*: ([^\n]+)/i.exec(user)?.[1] ?? "[traction]";
      content = JSON.stringify({ subject: `Intro: raising for our company`, body: `Hello ${fund} team,\n\nWe are writing because your focus fits ours. ${traction}\n\nCould we have a 20-minute call?`, used_fact_ids: [], missing: [] });
    }
    // MyGee's chat: "follow up with <name> on <date>" and "tell my programme <text>" get the matching ACTION line
    else if (sys.startsWith("You are MyGee, the founder's co-founder inside")) {
      const last = msgs[msgs.length - 1].content;
      const f = /follow up with (.+?) on (\d{4}-\d{2}-\d{2})/i.exec(last), p = /tell my programme (.+)/i.exec(last);
      content = f ? `Good idea.\nACTION: ${JSON.stringify({ type: "follow_up_on", investor: f[1], date: f[2] })}` : p ? `I'll pass it on once you say yes.\nACTION: ${JSON.stringify({ type: "ask_programme", text: p[1] })}` : "Here is what I'd do first.";
    }
    else if (sys.startsWith("You are MyGee, a co-founder helping")) {
      const m = between(user, "<untrusted_message>\n", "\n</untrusted_message>");
      content = user.includes("INVENT") ? `${m} We already have 9,000 customers.` : `${m}\nThank you for reading.`;
    }
    else if (!body.response_format && /investor/i.test(sys)) content = "Good to meet you. What does your company do, and for whom?";
    else content = "{}";
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ id: "local", model: body.model, choices: [{ index: 0, message: { role: "assistant", content } }] }));
  });
}).listen(port, "127.0.0.1");
