// Groq limits: the agents must keep answering when a model is busy (429),
// retired (404), slow, or when the whole app's daily allowance is used up.
import { assert, assertEquals, assertRejects } from "jsr:@std/assert@1";
import { aiChain, aiChat, AiError } from "./ai.ts";

type Script = (model: string, url: string) => Response | Promise<Response>;
const ok = (text: string) => new Response(JSON.stringify({ choices: [{ message: { content: text } }] }), { status: 200 });
const limited = (retryAfter = "1") => new Response("rate limit reached", { status: 429, headers: { "retry-after": retryAfter } });

async function withFakeGroq(script: Script, fn: (calls: string[]) => Promise<void>) {
  const realFetch = globalThis.fetch;
  const calls: string[] = [];
  Deno.env.set("GROQ_API_KEY", "test");
  Deno.env.delete("SUPABASE_URL"); // no budget check or error logging against a real database
  globalThis.fetch = (async (input: Request | URL | string, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    const model = JSON.parse(String(init?.body ?? "{}")).model ?? "";
    calls.push(model);
    return await script(model, url);
  }) as typeof fetch;
  try { await fn(calls); } finally { globalThis.fetch = realFetch; }
}

const MSG = [{ role: "user" as const, content: "hi" }];

Deno.test("chain: a busy model is retried once, then the next model answers", async () => {
  await withFakeGroq((m) => m === "a" ? limited("1") : ok("from b"), async (calls) => {
    const r = await aiChain(["groq:a", "groq:b"], MSG);
    assertEquals(r.text, "from b");
    assertEquals(calls, ["a", "a", "b"]);
  });
});

Deno.test("chain: a retired model (404) moves straight on", async () => {
  await withFakeGroq((m) => m === "old" ? new Response("model not found", { status: 404 }) : ok("fine"), async (calls) => {
    assertEquals((await aiChain(["groq:old", "groq:new"], MSG)).text, "fine");
    assertEquals(calls, ["old", "new"]);
  });
});

Deno.test("chain: a slow model times out and the next answers", async () => {
  await withFakeGroq((m) => m === "slow" ? new Promise<Response>(() => {}) : ok("quick"), async () => {
    // The fake never resolves for "slow"; the abort makes fetch reject in real life, so emulate it.
    const realFetch = globalThis.fetch;
    globalThis.fetch = ((i: string, init?: RequestInit) => {
      const model = JSON.parse(String(init?.body ?? "{}")).model;
      if (model !== "slow") return realFetch(i, init);
      return new Promise((_, rej) => init?.signal?.addEventListener("abort", () => rej(new DOMException("aborted", "AbortError"))));
    }) as typeof fetch;
    assertEquals((await aiChain(["groq:slow", "groq:fast"], MSG, { timeoutMs: 50 })).text, "quick");
  });
});

Deno.test("chain: every model limited → a clear 429, never made-up text", async () => {
  await withFakeGroq(() => limited("0"), async () => {
    const e = await assertRejects(() => aiChain(["groq:a", "groq:b"], MSG), AiError);
    assertEquals(e.status, 429);
  });
});

Deno.test("aiChat (Founder DNA, Deal Room…): default model limited → fallback model answers", async () => {
  await withFakeGroq((m) => m === "openai/gpt-oss-120b" ? limited("0") : ok(`from ${m}`), async (calls) => {
    const r = await aiChat(MSG);
    assertEquals(r.text, "from openai/gpt-oss-20b");
    assertEquals(r.model, "openai/gpt-oss-20b");
    assertEquals(calls, ["openai/gpt-oss-120b", "openai/gpt-oss-20b"]);
  });
});

Deno.test("aiChat: all Groq models limited → 429 AiError the function can show", async () => {
  await withFakeGroq(() => limited("0"), async (calls) => {
    const e = await assertRejects(() => aiChat(MSG), AiError);
    assertEquals(e.status, 429);
    assertEquals(calls.length, 3); // requested model + two fallbacks
  });
});

Deno.test("the whole app's daily AI allowance used up → refused before calling Groq", async () => {
  await withFakeGroq(() => ok("should not be called"), async (calls) => {
    Deno.env.set("SUPABASE_URL", "https://db.test");
    Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "svc");
    const realFetch = globalThis.fetch;
    globalThis.fetch = ((i: string, init?: RequestInit) =>
      String(i).includes("/rpc/rl_hit") ? Promise.resolve(new Response("false")) : realFetch(i, init)) as typeof fetch;
    try {
      const e = await assertRejects(() => aiChat(MSG), AiError);
      assertEquals(e.status, 429);
      assert(/today's limit/.test(e.message));
      assertEquals(calls.length, 0);
    } finally {
      Deno.env.delete("SUPABASE_URL");
      Deno.env.delete("SUPABASE_SERVICE_ROLE_KEY");
    }
  });
});

Deno.test("a backup provider is appended to every chain only when configured", async () => {
  const { withBackup, DEFAULT_BACKUP } = await import("./ai.ts");
  const chain = ["groq:openai/gpt-oss-120b"];
  assertEquals(withBackup(chain, { backup: null, anthropicKey: null }), chain);
  assertEquals(withBackup(chain, { backup: null, anthropicKey: "k" }), [...chain, DEFAULT_BACKUP]);
  assertEquals(withBackup(chain, { backup: "lovable:google/gemini-2.5-flash", anthropicKey: "k" }), [...chain, "lovable:google/gemini-2.5-flash"]);
  assertEquals(withBackup([...chain, DEFAULT_BACKUP], { backup: null, anthropicKey: "k" }), [...chain, DEFAULT_BACKUP]);
});

Deno.test("a smaller Groq model backs up every Groq chain", async () => {
  const { withBackup, DEFAULT_BACKUP, DEFAULT_GROQ_BACKUP } = await import("./ai.ts");
  const chain = ["groq:openai/gpt-oss-120b"];
  assertEquals(withBackup(chain, { groqKey: "g" }), [...chain, DEFAULT_GROQ_BACKUP]);
  assertEquals(withBackup(chain, { groqKey: "g", anthropicKey: "k" }), [...chain, DEFAULT_GROQ_BACKUP, DEFAULT_BACKUP]);
  assertEquals(withBackup([DEFAULT_GROQ_BACKUP], { groqKey: "g" }), [DEFAULT_GROQ_BACKUP]);
  assertEquals(withBackup(chain, { groqKey: "g", sameProvider: "none" }), chain);
  assertEquals(withBackup(["anthropic:x"], { groqKey: "g" }), ["anthropic:x"]);
});

Deno.test("background jobs have their own AI budget inside the total", async () => {
  const { aiBudgets, BACKGROUND_AI_AGENTS } = await import("./rate-limit.ts");
  assertEquals(aiBudgets(() => undefined), { total: 3500, background: 2000 });
  assertEquals(aiBudgets((k) => ({ AI_DAILY_CALLS: "1000", AI_BACKGROUND_DAILY_CALLS: "5000" } as Record<string, string>)[k]), { total: 1000, background: 1000 });
  assertEquals(BACKGROUND_AI_AGENTS.has("deal-radar") && !BACKGROUND_AI_AGENTS.has("founder-dna"), true);
});
