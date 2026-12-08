import { useEffect, useMemo, useState } from "react";
import { Gauge, Play, Copy, Loader2, Info } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { supabase, supabaseUrl, supabaseAnonKey } from "@/lib/supabase";
import { backend, functionRegionHeaders } from "@/lib/backend-config";
import { bust, sample, summarize, timeToFirstToken, verdict, type Stats, type Verdict } from "@/lib/latency";
import { cn } from "@/lib/utils";

// ── Speed Test (admin) ───────────────────────────────────────────────────────
// Open this on a phone/laptop where your founders are (e.g. Nairobi, Lagos) and
// press "Run all". Every number is measured from THIS device, so it shows the
// real distance to each backend before we decide where the single backend lives.

interface TestDef {
  id: string;
  group: string;
  label: string;
  why: string;
  target: number;
  run: () => Promise<Stats>;
}

const STORAGE_KEY = "vp_latency_inputs";
const VERDICT_STYLE: Record<Verdict, string> = {
  good: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  ok: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
  slow: "bg-red-500/10 text-red-700 dark:text-red-400",
  "n/a": "bg-muted text-muted-foreground",
};
const VERDICT_LABEL: Record<Verdict, string> = { good: "Good", ok: "OK", slow: "Slow", "n/a": "—" };

function loadInputs() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}") as Record<string, string>;
  } catch {
    return {};
  }
}

export default function AdminLatencyPage() {
  const [inputs, setInputs] = useState<Record<string, string>>(loadInputs);
  const [results, setResults] = useState<Record<string, Stats>>({});
  const [extras, setExtras] = useState<Record<string, string>>({});
  const [running, setRunning] = useState<string | null>(null);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(inputs)); } catch { /* storage blocked */ }
  }, [inputs]);

  const fnUrl = `${supabaseUrl}/functions/v1/latency-ping`;
  const baseHeaders = { apikey: supabaseAnonKey, Authorization: `Bearer ${supabaseAnonKey}`, ...functionRegionHeaders() };

  const aiTest = (provider: "lovable" | "groq") => async (): Promise<Stats> => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return summarize([], 1, "Sign in first");
    const times: number[] = [];
    let errors = 0;
    let note = "";
    for (let i = 0; i < 2; i++) {
      const t0 = performance.now();
      try {
        const res = await fetch(bust(`${fnUrl}?ai=${provider}`), {
          headers: { apikey: supabaseAnonKey, Authorization: `Bearer ${session.access_token}`, ...functionRegionHeaders() },
        });
        const r = await timeToFirstToken(res, t0);
        times.push(r.ms);
        note = `model: ${res.headers.get("X-Model") || "?"} · first words: "${r.text.trim()}"`;
      } catch (e: any) {
        errors++;
        note = e?.message || String(e);
      }
    }
    return summarize(times, errors, note);
  };

  const tests: TestDef[] = useMemo(() => {
    const list: TestDef[] = [
      {
        id: "cloud-net", group: `Current backend: ${backend.label}`, label: "Network round trip", target: 250,
        why: "Pure distance to the project: a tiny request to the auth server.",
        run: () => sample(7, async () => {
          const r = await fetch(bust(`${supabaseUrl}/auth/v1/health`), { headers: { apikey: supabaseAnonKey } });
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
        }),
      },
      {
        id: "cloud-db", group: `Current backend: ${backend.label}`, label: "Database read", target: 300,
        why: "One small query through the API, like most page data.",
        run: () => sample(7, async () => {
          const { error } = await supabase.from("profiles").select("id").limit(1);
          if (error) throw new Error(error.message);
        }),
      },
      {
        id: "session-local", group: "Sign-in", label: "Session check (in browser)", target: 20,
        why: "Reading the saved login token locally — what the app now uses.",
        run: () => sample(5, () => supabase.auth.getSession()),
      },
      {
        id: "session-server", group: "Sign-in", label: "Session check (asks server)", target: 300,
        why: "The old way: asks the auth server every time. Shown for comparison.",
        run: () => sample(5, async () => {
          const { error } = await supabase.auth.getUser();
          if (error) throw new Error(error.message);
        }),
      },
      {
        id: "me", group: "Sign-in", label: "Load my role + profile", target: 600,
        why: "What happens after every sign-in and page reload.",
        // Calls get_me directly (bypassing the app's short de-duplication cache) so
        // every sample is a real round trip. Falls back to the two-query path if
        // the get_me migration isn't applied yet.
        run: () => sample(5, async () => {
          const { error } = await supabase.rpc("get_me");
          if (!error) return;
          const { data: { session } } = await supabase.auth.getSession();
          const id = session?.user?.id;
          if (!id) throw new Error("Sign in first");
          const [a, b] = await Promise.all([
            supabase.from("user_roles").select("role").eq("user_id", id),
            supabase.from("profiles").select("*").eq("id", id).maybeSingle(),
          ]);
          if (a.error || b.error) throw new Error((a.error || b.error)!.message);
        }),
      },
      {
        id: "edge", group: "Server functions", label: "Function round trip", target: 400,
        why: "Calls the latency-ping function (where Vee and other AI features run).",
        run: async () => {
          let last: any = null;
          const s = await sample(7, async () => {
            const r = await fetch(bust(fnUrl), { headers: baseHeaders });
            if (r.status === 404) throw new Error("latency-ping isn't deployed yet");
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            last = await r.json();
          });
          if (last) setExtras((x) => ({ ...x, edge: `function region: ${last.region ?? "unknown"} · function→database: ${last.db_ms} ms` }));
          return s;
        },
      },
      {
        id: "ai-lovable", group: "AI first word (streamed)", label: "Lovable AI gateway (Gemini Flash; Lovable Cloud only)", target: 1500,
        why: "Time until the first words of a reply appear. Admin only; costs a few tokens.",
        run: aiTest("lovable"),
      },
      {
        id: "ai-groq", group: "AI first word (streamed)", label: "Groq (gpt-oss-20b, the simulation's model)", target: 1000,
        why: "Same model the Render simulation uses. Needs GROQ_API_KEY on the project.",
        run: aiTest("groq"),
      },
    ];
    const renderUrl = (inputs.renderUrl || "").replace(/\/$/, "");
    list.push({
      id: "render", group: "Render (Python server)", label: renderUrl ? `GET ${renderUrl}/health` : "Add the Render URL above", target: 300,
      why: "Distance to the Render server. A first call of 30 s+ means it was asleep (free plan).",
      run: () => renderUrl
        ? sample(7, () => fetch(bust(`${renderUrl}/health`), { mode: "no-cors" }))
        : Promise.resolve(summarize([], 0, "No URL entered")),
    });
    const otherUrl = (inputs.otherUrl || "").replace(/\/$/, "");
    list.push({
      id: "other", group: "Candidate Supabase project", label: otherUrl ? `${inputs.otherLabel || otherUrl}` : "Add a test project above", target: 250,
      why: "Compare a project in another region (e.g. London vs Frankfurt) before creating the real one.",
      run: () => otherUrl && inputs.otherKey
        ? sample(7, async () => {
            const r = await fetch(bust(`${otherUrl}/auth/v1/health`), { headers: { apikey: inputs.otherKey } });
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
          })
        : Promise.resolve(summarize([], 0, "No project entered")),
    });
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inputs]);

  const runOne = async (t: TestDef) => {
    setRunning(t.id);
    try {
      const s = await t.run();
      setResults((r) => ({ ...r, [t.id]: s }));
    } finally {
      setRunning(null);
    }
  };
  const runAll = async () => {
    setResults({});
    setExtras({});
    for (const t of tests) await runOne(t);
  };

  const envInfo = useMemo(() => {
    const conn = (navigator as any).connection;
    return [
      `Time zone: ${Intl.DateTimeFormat().resolvedOptions().timeZone}`,
      conn?.effectiveType ? `Connection: ${conn.effectiveType}${conn.rtt ? ` (~${conn.rtt} ms RTT)` : ""}` : null,
      `Device: ${/Mobi/i.test(navigator.userAgent) ? "phone" : "desktop"}`,
    ].filter(Boolean).join(" · ");
  }, []);

  const copyResults = async () => {
    const lines = [`VenturePrep speed test — ${new Date().toISOString()}`, envInfo, ""];
    for (const t of tests) {
      const s = results[t.id];
      if (!s) continue;
      lines.push(`${t.group} — ${t.label}: median ${s.median ?? "-"} ms, p90 ${s.p90 ?? "-"} ms, first ${s.first ?? "-"} ms` +
        `${s.errors ? `, ${s.errors} errors` : ""} [${VERDICT_LABEL[verdict(s.median, t.target)]}, target ${t.target} ms]` +
        `${s.note ? ` — ${s.note}` : ""}${extras[t.id] ? ` — ${extras[t.id]}` : ""}`);
    }
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      toast.success("Results copied — paste them into the chat");
    } catch {
      toast.error("Couldn't copy; select the table text instead");
    }
  };

  const groups = Array.from(new Set(tests.map((t) => t.group)));

  return (
    <div className="max-w-4xl mx-auto w-full space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Gauge className="h-6 w-6" /> Speed test</h1>
          <p className="text-sm text-muted-foreground mt-1">Measured from this device. Run it where your founders are, on phone and laptop.</p>
          <p className="text-xs text-muted-foreground mt-1">{envInfo}</p>
        </div>
        <div className="flex gap-2">
          <Button onClick={runAll} disabled={!!running} className="gap-1.5">
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} Run all
          </Button>
          <Button variant="outline" onClick={copyResults} disabled={!Object.keys(results).length} className="gap-1.5">
            <Copy className="h-4 w-4" /> Copy results
          </Button>
        </div>
      </div>

      <Card className="p-4 grid gap-3 sm:grid-cols-2">
        <label className="text-sm space-y-1">
          <span className="font-medium">Render server URL</span>
          <Input placeholder="https://your-service.onrender.com" value={inputs.renderUrl || ""}
            onChange={(e) => setInputs((x) => ({ ...x, renderUrl: e.target.value.trim() }))} />
        </label>
        <label className="text-sm space-y-1">
          <span className="font-medium">Candidate project name (optional)</span>
          <Input placeholder="e.g. London test" value={inputs.otherLabel || ""}
            onChange={(e) => setInputs((x) => ({ ...x, otherLabel: e.target.value }))} />
        </label>
        <label className="text-sm space-y-1">
          <span className="font-medium">Candidate Supabase URL</span>
          <Input placeholder="https://xxxx.supabase.co" value={inputs.otherUrl || ""}
            onChange={(e) => setInputs((x) => ({ ...x, otherUrl: e.target.value.trim() }))} />
        </label>
        <label className="text-sm space-y-1">
          <span className="font-medium">Candidate publishable/anon key</span>
          <Input placeholder="sb_publishable_… (public key only)" value={inputs.otherKey || ""}
            onChange={(e) => setInputs((x) => ({ ...x, otherKey: e.target.value.trim() }))} />
        </label>
        <p className="text-[11px] text-muted-foreground sm:col-span-2 flex gap-1">
          <Info className="h-3 w-3 mt-0.5 shrink-0" /> Only public keys go here (the same kind every website ships). They're saved in this browser only.
        </p>
      </Card>

      {groups.map((g) => (
        <section key={g} aria-labelledby={`g-${g}`}>
          <h2 id={`g-${g}`} className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">{g}</h2>
          <div className="space-y-2">
            {tests.filter((t) => t.group === g).map((t) => {
              const s = results[t.id];
              const v = verdict(s?.median ?? null, t.target);
              return (
                <Card key={t.id} className="p-4">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-sm break-words">{t.label}</p>
                      <p className="text-xs text-muted-foreground">{t.why} Target ≤ {t.target} ms.</p>
                      {(s?.note || extras[t.id]) && (
                        <p className="text-xs mt-1 break-words">{[extras[t.id], s?.note].filter(Boolean).join(" · ")}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <dl className="grid grid-cols-3 gap-3 text-center text-xs tabular-nums">
                        <div><dt className="text-muted-foreground">median</dt><dd className="font-bold text-base">{s?.median ?? "–"}</dd></div>
                        <div><dt className="text-muted-foreground">p90</dt><dd className="font-semibold">{s?.p90 ?? "–"}</dd></div>
                        <div><dt className="text-muted-foreground">first</dt><dd className="font-semibold">{s?.first ?? "–"}</dd></div>
                      </dl>
                      <span className={cn("text-xs font-semibold px-2 py-1 rounded-full w-14 text-center", VERDICT_STYLE[v])}>{VERDICT_LABEL[v]}</span>
                      <Button size="sm" variant="ghost" onClick={() => runOne(t)} disabled={!!running} aria-label={`Run ${t.label}`}>
                        {running === t.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                      </Button>
                    </div>
                  </div>
                  {s && s.errors > 0 && <p className="text-xs text-destructive mt-2">{s.errors} of {s.errors + s.samples.length} calls failed.</p>}
                </Card>
              );
            })}
          </div>
        </section>
      ))}

      <Card className="p-4 text-xs text-muted-foreground space-y-1">
        <p><strong className="text-foreground">How to read this:</strong> "median" is the typical time; "p90" is a bad-but-common case; "first" includes connection setup.</p>
        <p>Run it 2–3 times at different hours, on mobile data and Wi-Fi, then press "Copy results" and share them.</p>
      </Card>
    </div>
  );
}
