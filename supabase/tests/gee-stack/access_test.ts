// Access rules end to end against the local stack (supabase/tests/gee-stack/up.sh):
// two founders, an advisor and an admin, each trying what only another may do.
// The emailed-code test needs the dataroom function to have email set up; without it links skip
// the code, so it is skipped unless ACCESS_EMAIL=1 (EMAIL_FROM set on that function).
//   deno test --allow-all --no-check --node-modules-dir=none supabase/tests/gee-stack/access_test.ts
import { assert, assertEquals } from "jsr:@std/assert@1";
import { strToU8, zipSync } from "npm:fflate@0.8.4";

const env = Object.fromEntries((await Deno.readTextFile(`${Deno.env.get("GEE_STACK_DIR") ?? "/tmp/gee-stack"}/env`)).trim().split("\n")
  .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
const BASE = env.SUPABASE_URL, ANON = env.SUPABASE_ANON_KEY, SERVICE = env.SUPABASE_SERVICE_ROLE_KEY;
type R = { status: number; body: any };
async function call(method: string, path: string, body?: unknown, token = ANON, headers: Record<string, string> = {}): Promise<R> {
  const form = body instanceof FormData;
  const r = await fetch(BASE + path, {
    method, body: body === undefined ? undefined : form ? body : JSON.stringify(body),
    headers: { apikey: token === SERVICE ? SERVICE : ANON, authorization: `Bearer ${token}`, prefer: "return=representation", ...(form ? {} : { "content-type": "application/json" }), "user-agent": "Mozilla/5.0 access-test", ...headers },
  });
  const text = await r.text();
  try { return { status: r.status, body: JSON.parse(text) }; } catch { return { status: r.status, body: text }; }
}
const fn = (name: string, body: unknown, token = ANON, h = {}) => call("POST", `/functions/v1/${name}`, body, token, h);
const svc = async (method: string, path: string, body?: unknown) => { const r = await call(method, `/rest/v1/${path}`, body, SERVICE); assert(r.status < 300, `${path}: ${JSON.stringify(r.body)}`); return r.body; };
async function person(role: string) {
  const email = `access-${role}-${crypto.randomUUID().slice(0, 8)}@test.local`, password = "correct-horse-9";
  const u = await call("POST", "/auth/v1/admin/users", { email, password, email_confirm: true }, SERVICE);
  await svc("DELETE", `user_roles?user_id=eq.${u.body.id}`);
  await svc("POST", "user_roles", { user_id: u.body.id, role });
  const s = await call("POST", "/auth/v1/token?grant_type=password", { email, password });
  return { id: u.body.id as string, email, token: s.body.access_token as string, refresh: s.body.refresh_token as string };
}
type P = Awaited<ReturnType<typeof person>>;
const file = async (p: P, path: string, token = p.token) => await call("POST", "/rest/v1/vault_files", { user_id: p.id, filename: "deck.pdf", kind: "pdf", storage_path: path, file_type: "application/pdf" }, token);
const link = async (p: P, fileId: string, extra = {}) => (await svc("POST", "dataroom_shares", { user_id: p.id, file_id: fileId, token: crypto.randomUUID().replaceAll("-", ""), require_email: false, allow_download: true, ...extra }))[0];

const a = await person("founder"), b = await person("founder"), adv = await person("advisor"), boss = await person("admin");
const bPath = `${b.id}/private.pdf`;

Deno.test("a founder can't reach another founder's file through a path", async () => {
  assertEquals((await file(a, bPath)).status, 403);
  assertEquals((await file(a, `${a.id}/../${bPath}`)).status, 403);
  // Even if a bad path got into the table, the function doesn't sign it.
  const bad = await file(a, bPath, SERVICE);
  if (bad.status >= 400) return; // the table refuses it from the server too
  const s = await link(a, bad.body[0].id);
  const open = await fn("dataroom", { action: "access", token: s.token });
  const got = await fn("dataroom", { action: "file", token: s.token, viewer_token: open.body.viewer_token, file_id: bad.body[0].id });
  assert(got.status >= 400, JSON.stringify(got.body)); assert(!JSON.stringify(got.body).includes(b.id));
});

const mine = (await file(a, `${a.id}/deck.pdf`)).body[0].id as string;

Deno.test("password guesses are limited: one address, many addresses, all at once", async () => {
  const s = await link(a, mine, { password_hash: "right-password" });
  const tries = await Promise.all(Array.from({ length: 60 }, (_, i) => fn("dataroom", { action: "access", token: s.token, password: `no${i}` }, ANON, { "x-forwarded-for": "10.9.9.9" })));
  assert(tries.filter((r) => r.status === 401).length <= 16);
  assertEquals(tries.filter((r) => r.status === 200).length, 0);
  const s2 = await link(a, mine, { password_hash: "right-password" });
  let stopped = false;
  for (let i = 0; i < 70 && !stopped; i++) stopped = (await fn("dataroom", { action: "access", token: s2.token, password: `no${i}` }, ANON, { "x-forwarded-for": `10.1.${i}.9` })).status === 429;
  assert(stopped, "guesses from many addresses are stopped");
});

Deno.test({ name: "an emailed code can be guessed five times, even all at once", ignore: Deno.env.get("ACCESS_EMAIL") !== "1", fn: async () => {
  const s = await link(a, mine, { require_email: true, verify_email: true });
  const email = "reader@fund.test";
  const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${s.id}:${email}:123456`)))].map((x) => x.toString(16).padStart(2, "0")).join("");
  await svc("POST", "dataroom_email_codes", { share_id: s.id, email, code_hash: hash, expires_at: new Date(Date.now() + 600_000).toISOString() });
  const tries = await Promise.all(Array.from({ length: 40 }, (_, i) => fn("dataroom", { action: "access", token: s.token, email, code: String(200000 + i) }, ANON, { "x-forwarded-for": `10.2.${i}.9` })));
  assertEquals(tries.filter((r) => r.body?.code === "code_invalid").length, 5);
} });

Deno.test("a colleague's link needs the same password and stops with the first link", async () => {
  const s = await link(a, mine, { require_email: true, password_hash: "right-password" });
  const open = await fn("dataroom", { action: "access", token: s.token, password: "right-password", email: "one@fund.test" });
  assertEquals(open.status, 200);
  await fn("dataroom", { action: "invite", token: s.token, viewer_token: open.body.viewer_token, email: "two@fund.test" });
  const [child] = await svc("GET", `dataroom_shares?parent_share_id=eq.${s.id}&select=token`);
  assertEquals((await fn("dataroom", { action: "access", token: child.token, email: "two@fund.test" })).body.code, "password_required");
  assertEquals((await fn("dataroom", { action: "access", token: child.token, email: "two@fund.test", password: "right-password" })).status, 200);
  await call("PATCH", `/rest/v1/dataroom_shares?id=eq.${s.id}`, { is_active: false }, a.token);
  assertEquals((await fn("dataroom", { action: "access", token: child.token, email: "two@fund.test", password: "right-password" })).status, 403);
});

Deno.test("an advisor can't release the money held for their job", async () => {
  await svc("POST", "advisor_profiles?on_conflict=user_id", { user_id: adv.id, full_name: "Access Advisor" }).catch(() => null);
  const [prof] = await svc("GET", `advisor_profiles?user_id=eq.${adv.id}&select=id`);
  const [job] = await svc("POST", "advisor_requests", { user_id: a.id, advisor_id: prof.id, service_type: "deck_review", status: "in_progress", payment_status: "held" });
  assertEquals((await call("PATCH", `/rest/v1/advisor_requests?id=eq.${job.id}`, { payment_status: "released" }, adv.token)).status, 403);
  for (const status of ["completed", "revision_requested"]) {
    const r = await fn("advisor-panel", { action: "status", job_id: job.id, status }, adv.token);
    assertEquals(r.status, 403, JSON.stringify(r.body));
  }
  const [after] = await svc("GET", `advisor_requests?id=eq.${job.id}&select=status,payment_status`);
  assertEquals(after, { status: "in_progress", payment_status: "held" });
  // the founder's word does it, once the work is in
  await svc("PATCH", `advisor_requests?id=eq.${job.id}`, { status: "review_pending" });
  const done = await fn("advisor-panel", { action: "status", job_id: job.id, status: "completed" }, a.token);
  assertEquals(done.status, 200, JSON.stringify(done.body));
});

Deno.test("suspending someone ends their sessions", async () => {
  const c = await person("founder");
  assertEquals((await fn("deck-doctor", { action: "list" }, c.token)).status === 401, false);
  const r = await fn("admin-users", { action: "suspend", user_id: c.id }, boss.token);
  assertEquals(r.status, 200, JSON.stringify(r.body));
  assertEquals((await call("POST", "/auth/v1/token?grant_type=refresh_token", { refresh_token: c.refresh })).status >= 400, true);
  assertEquals((await fn("deck-doctor", { action: "list" }, c.token)).status, 401);
});

Deno.test("uploads: type, name, contents and unpacked size are checked", async () => {
  const reg = await call("POST", "/functions/v1/gee/v1/auth/session", { device_label: "access test" }, a.token);
  assertEquals(reg.status, 200, JSON.stringify(reg.body));
  const send = (name: string, bytes: Uint8Array, type = "application/octet-stream") => {
    const f = new FormData(); f.append("file", new File([bytes as BlobPart], name, { type })); f.append("slot", "other");
    return call("POST", "/functions/v1/gee/v1/vault/upload", f, a.token, { "x-gee-session": reg.body.session_id });
  };
  for (const [name, bytes] of [["run.exe", strToU8("MZ")], ["deck.pdf.exe", strToU8("%PDF-1.4")], ["page.html", strToU8("<script>1</script>")], ["x.svg", strToU8("<svg/>")]] as const) {
    assertEquals((await send(name, bytes, "application/pdf")).status, 415, name);
  }
  assertEquals((await send("fake.pdf", strToU8("MZ this is not a pdf"))).status, 422, "a PDF that isn't one");
  assertEquals((await send("fake.docx", strToU8("not a zip"))).status, 422, "a Word file that isn't one");
  // 200 MB of zeros in a small .docx, honest about its size and lying about it
  const bomb = zipSync({ "word/document.xml": new Uint8Array(200 * 1024 * 1024) }, { level: 9 });
  assertEquals((await send("bomb.docx", bomb)).status, 422, "zip bomb");
  // lying about it: only the declared 1,000 bytes are ever unpacked, so nothing is read
  const lie = bomb.slice(); const v = new DataView(lie.buffer);
  for (let i = 0; i < lie.length - 30; i++) {
    if (v.getUint32(i, true) === 0x02014b50) v.setUint32(i + 24, 1000, true);
    if (v.getUint32(i, true) === 0x04034b50) v.setUint32(i + 22, 1000, true);
  }
  const lied = await send("lie.docx", lie);
  assert([201, 422].includes(lied.status), JSON.stringify(lied.body));
  const [stored] = await svc("GET", `vault_files?user_id=eq.${a.id}&filename=eq.lie.docx&select=id,page_count`);
  assertEquals(stored?.page_count ?? 0, 0, "nothing was unpacked from it");
  const ok = await send("../../x/..\\evil name.csv", strToU8(`metric,value\nmonthly revenue,12000\n${crypto.randomUUID()},1`), "text/csv");
  assert(ok.status < 300, JSON.stringify(ok.body));
  const rows = await svc("GET", `vault_files?user_id=eq.${a.id}&kind=eq.sheet&select=storage_path`);
  for (const r of rows) assert(/^[0-9a-f-]{36}\/[\w.-]+$/.test(r.storage_path) && r.storage_path.startsWith(a.id), r.storage_path);
});
