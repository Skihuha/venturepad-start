// ── Get the term sheet's text: upload, paste, or pick from the Vault ────────
import { useEffect, useRef, useState } from "react";
import { FileUp, Loader2, Vault } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { fileText, vaultDocText } from "@/lib/doc-text";
import { listDocs, type VaultDoc } from "@/lib/vault-api";

type Props = { busy: boolean; cost: number; again: boolean; onSubmit: (text: string, sourceName: string) => void };

export function DocumentInput({ busy, cost, again, onSubmit }: Props) {
  const [tab, setTab] = useState<"upload" | "paste" | "vault">("upload");
  const [text, setText] = useState("");
  const [source, setSource] = useState("");
  const [reading, setReading] = useState(false);
  const [err, setErr] = useState("");
  const [docs, setDocs] = useState<VaultDoc[] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (tab !== "vault" || docs) return;
    listDocs().then((d) => setDocs(d.filter((x) => ["pdf", "doc", "text"].includes(x.kind)))).catch(() => setDocs([]));
  }, [tab, docs]);

  const load = async (fn: () => Promise<string>, name: string) => {
    setErr(""); setReading(true);
    try {
      const t = await fn();
      if (t.length < 120) setErr("We could only read a few words. If it's a scanned PDF, paste the text instead.");
      setText(t); setSource(name); setTab("paste");
    } catch (e) {
      setErr((e as Error).message || "Couldn't read that file.");
    } finally { setReading(false); }
  };

  const ready = text.trim().length >= 120;
  return (
    <div className="space-y-3">
      <div className="flex gap-1 rounded-lg bg-secondary/40 p-1 w-fit">
        {([["upload", "Upload"], ["paste", "Paste text"], ["vault", "From my Vault"]] as const).map(([k, l]) => (
          <button key={k} type="button" onClick={() => setTab(k)} className={cn("px-3 py-1.5 rounded-md text-xs font-bold", tab === k ? "bg-card shadow-sm" : "text-muted-foreground")}>{l}</button>
        ))}
      </div>

      {tab === "upload" && (
        <div className="rounded-xl border-2 border-dashed p-6 text-center space-y-2">
          <FileUp className="h-6 w-6 mx-auto text-muted-foreground" />
          <p className="text-sm font-bold">PDF, Word (.docx) or text file</p>
          <p className="text-[11px] text-muted-foreground">The file is read on your device; only its text is sent for review.</p>
          <input ref={fileRef} type="file" accept=".pdf,.docx,.txt,.md,application/pdf" className="hidden" aria-label="Term sheet file"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) load(() => fileText(f), f.name); e.target.value = ""; }} />
          <Button type="button" variant="outline" size="sm" disabled={reading} onClick={() => fileRef.current?.click()}>
            {reading ? <><Loader2 className="h-4 w-4 animate-spin mr-1" />Reading…</> : "Choose file"}
          </Button>
        </div>
      )}

      {tab === "paste" && (
        <div className="space-y-1">
          {source && <p className="text-[11px] text-muted-foreground">From <b>{source}</b> — check it's the whole document.</p>}
          <Textarea aria-label="Term sheet text" rows={8} value={text} placeholder="Paste the term sheet, SAFE, loan offer or the investor's email here…"
            onChange={(e) => { setText(e.target.value); if (!source) setSource("Pasted text"); }} />
          <p className="text-[10px] text-muted-foreground">{text.length.toLocaleString()} characters{text.length > 60000 && " — too long; keep just the term sheet"}</p>
        </div>
      )}

      {tab === "vault" && (
        <div className="space-y-2 max-h-64 overflow-y-auto">
          {!docs ? <p className="text-xs text-muted-foreground"><Loader2 className="h-3 w-3 inline animate-spin mr-1" />Loading your Vault…</p>
            : docs.length === 0 ? <p className="text-xs text-muted-foreground">No PDFs or Word files in your Vault yet.</p>
            : docs.map((d) => (
              <button key={d.id} type="button" disabled={reading} onClick={() => load(() => vaultDocText(d), d.display_name || d.filename)}
                className="w-full flex items-center gap-2 rounded-lg border p-2 text-left text-xs hover:bg-secondary/40">
                <Vault className="h-4 w-4 text-muted-foreground shrink-0" />
                <span className="flex-1 truncate font-bold">{d.display_name || d.filename}</span>
                <span className="text-muted-foreground uppercase text-[10px]">{d.kind}</span>
              </button>
            ))}
        </div>
      )}

      {err && <p className="text-xs text-red-600">{err}</p>}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" disabled={!ready || busy || text.length > 60000} onClick={() => onSubmit(text, source || "Pasted text")}>
          {busy ? <><Loader2 className="h-4 w-4 animate-spin mr-1" />Reading the terms…</> : again ? "Read the new version" : "Read this term sheet"}
        </Button>
        <span className="text-[11px] text-muted-foreground">{cost} credits · charged only if it works{again && " · new versions cost less"}</span>
      </div>
    </div>
  );
}
