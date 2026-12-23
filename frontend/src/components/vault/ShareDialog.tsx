// ── Create or edit an investor link ──────────────────────────────────────────
// Every gate is off by default: the founder decides what to ask investors for
// (many investors won't type an email just to read a deck).
import { useEffect, useState } from "react";
import { Check, Copy, Loader2, MessageCircle, Mail, ChevronDown, Shield, ShieldCheck, GraduationCap, Rocket } from "@/components/icons";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  createShare, updateShare, listAdvisorJobs, listCrm, listRoomItems, orderFolders, sendLinkToAdvisor, shareUrl, vaultStatus,
  type AdvisorJob, type CrmEntry, type Room, type Share, type ShareInput, type VaultDoc,
} from "@/lib/vault-api";
import { ToggleRow, docTitle, errMsg } from "./common";

export type ShareTarget = { file_id: string } | { room_id: string } | { vault: true };

const emptyForm = {
  label: "", investor_name: "", investor_email: "", investor_firm: "",
  require_email: false, verify_email: false, requires_nda: false, allow_download: false,
  password: "", expires_at: "", allow_domains: "", block_domains: "",
  enable_qa: true, enable_ai_qa: false, notify_founder: true, crm_entry_id: "", crm_autopilot: true,
  ai_review: false, purpose: "investor" as "investor" | "advisor", allow_comments: false, advisor_job: "",
  ask_email: true, folders: [] as string[],
};
type Form = typeof emptyForm;

// Three ready-made levels so a first-time founder doesn't face ten switches; "Customise" shows them all.
type Preset = "quick" | "standard" | "confidential" | "advisor";
const PRESETS: Record<Preset, { label: string; hint: string; icon: typeof Rocket; apply: (f: Form, emailReady: boolean) => Form }> = {
  quick: { label: "Quick", hint: "No gates; email optional. Best for a first, cold send.", icon: Rocket,
    apply: (f) => ({ ...f, purpose: "investor", require_email: false, verify_email: false, ask_email: true, requires_nda: false, allow_download: false,
      enable_qa: true, enable_ai_qa: false, ai_review: false, allow_comments: false }) },
  standard: { label: "Standard", hint: "Asks for their email. MyGee drafts answers, you approve them.", icon: Shield,
    apply: (f) => ({ ...f, purpose: "investor", require_email: true, verify_email: false, requires_nda: false, allow_download: false,
      enable_qa: true, enable_ai_qa: true, ai_review: true, allow_comments: false }) },
  confidential: { label: "Confidential", hint: "Verified email, NDA, no downloads. For diligence.", icon: ShieldCheck,
    apply: (f, emailReady) => ({ ...f, purpose: "investor", require_email: true, verify_email: emailReady, requires_nda: true, allow_download: false,
      enable_qa: true, enable_ai_qa: true, ai_review: true, allow_comments: false }) },
  advisor: { label: "Advisor review", hint: "An advisor reads and leaves page comments for you.", icon: GraduationCap,
    apply: (f) => ({ ...f, purpose: "advisor", require_email: true, verify_email: false, requires_nda: false, allow_download: false,
      enable_qa: false, enable_ai_qa: false, ai_review: false, allow_comments: true, crm_entry_id: "" }) },
};

const splitList = (s: string) => s.split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter(Boolean);

export function ShareDialog({ open, onClose, target, share, docs, rooms, startupName, onSaved }: {
  open: boolean;
  onClose: () => void;
  target: ShareTarget | null;
  share?: Share | null;
  docs: VaultDoc[];
  rooms: Room[];
  startupName?: string;
  onSaved: (s: Share) => void;
}) {
  const { toast } = useToast();
  const [form, setForm] = useState(emptyForm);
  const [crm, setCrm] = useState<CrmEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<Share | null>(null);
  const [copied, setCopied] = useState(false);
  const [more, setMore] = useState(false);
  const [preset, setPreset] = useState<Preset | null>("quick");
  const [emailReady, setEmailReady] = useState(true);
  const [jobs, setJobs] = useState<AdvisorJob[]>([]);
  useEffect(() => { if (open) void vaultStatus().then((st) => setEmailReady(st.email_ready)); }, [open]);
  useEffect(() => { if (open && form.purpose === "advisor") listAdvisorJobs().then(setJobs).catch(() => setJobs([])); }, [open, form.purpose]);
  const choose = (p: Preset) => { setPreset(p); setForm((f) => PRESETS[p].apply(f, emailReady)); };
  const set = <K extends keyof typeof emptyForm>(k: K, v: (typeof emptyForm)[K]) => setForm((f) => ({ ...f, [k]: v }));

  useEffect(() => {
    if (!open) return;
    setCreated(null); setCopied(false); setMore(false); setPreset(share ? null : "quick");
    if (share) {
      setForm({
        label: share.label ?? "", investor_name: share.investor_name ?? "", investor_email: share.investor_email ?? "",
        investor_firm: share.investor_firm ?? "", require_email: share.require_email, verify_email: share.verify_email,
        requires_nda: share.requires_nda, allow_download: share.allow_download, password: "",
        expires_at: share.expires_at ? share.expires_at.slice(0, 10) : "",
        allow_domains: (share.allow_domains ?? []).join(", "), block_domains: (share.block_domains ?? []).join(", "),
        enable_qa: share.enable_qa, enable_ai_qa: share.enable_ai_qa, notify_founder: share.notify_founder,
        crm_entry_id: share.crm_entry_id ?? "", crm_autopilot: share.crm_autopilot,
        ai_review: share.ai_review, purpose: share.purpose, allow_comments: share.allow_comments, advisor_job: "",
        ask_email: share.ask_email !== false, folders: share.room_id ? share.visible_sections ?? [] : [],
      });
    } else setForm(emptyForm);
    listCrm().then(setCrm).catch(() => setCrm([]));
  }, [open, share]);

  const t = share ? (share.file_id ? { file_id: share.file_id } : share.room_id ? { room_id: share.room_id } : { vault: true as const }) : target;
  // A room link can show only some folders (e.g. an angel gets Pitch and Traction; diligence gets everything).
  const roomId = t && "room_id" in t ? t.room_id : null;
  const roomForLink = roomId ? rooms.find((r) => r.id === roomId) : undefined;
  const [roomFolders, setRoomFolders] = useState<string[]>([]);
  useEffect(() => {
    if (!open || !roomId) { setRoomFolders([]); return; }
    listRoomItems(roomId).then((items) => setRoomFolders(orderFolders(items.map((i) => i.folder || "Other"), roomForLink?.branding?.folder_order ?? [])))
      .catch(() => setRoomFolders([]));
  }, [open, roomId]); // eslint-disable-line react-hooks/exhaustive-deps
  const emailMode = form.verify_email ? "verified" : form.require_email ? "required" : form.ask_email ? "optional" : "off";
  const setEmailMode = (m: string) => setForm((f) => ({
    ...f, ask_email: m !== "off", require_email: m === "required" || m === "verified", verify_email: m === "verified" && emailReady,
  }));
  const targetName = !t ? "" : "file_id" in t ? docTitle(docs.find((d) => d.id === t.file_id) ?? { display_name: "Document", filename: "" })
    : "room_id" in t ? rooms.find((r) => r.id === t.room_id)?.name ?? "Data room" : "Whole vault";

  const pickCrm = (id: string) => {
    const c = crm.find((x) => x.id === id);
    setForm((f) => ({
      ...f, crm_entry_id: id,
      investor_name: c && !f.investor_name ? c.name : f.investor_name,
      investor_firm: c && !f.investor_firm ? c.organization : f.investor_firm,
      investor_email: c?.email && !f.investor_email ? c.email : f.investor_email,
    }));
  };

  const save = async () => {
    if (!t) return;
    setBusy(true);
    try {
      const input: ShareInput = {
        label: form.label.trim() || undefined,
        investor_name: form.investor_name.trim() || undefined,
        investor_email: form.investor_email.trim().toLowerCase() || undefined,
        investor_firm: form.investor_firm.trim() || undefined,
        require_email: form.require_email || form.verify_email,
        verify_email: form.verify_email,
        requires_nda: form.requires_nda,
        allow_download: form.allow_download,
        expires_at: form.expires_at ? new Date(`${form.expires_at}T23:59:59`).toISOString() : null,
        allow_domains: splitList(form.allow_domains),
        block_domains: splitList(form.block_domains),
        enable_qa: form.enable_qa,
        enable_ai_qa: form.enable_qa && form.enable_ai_qa,
        notify_founder: form.notify_founder,
        crm_entry_id: form.crm_entry_id || null,
        crm_autopilot: form.crm_autopilot,
        ai_review: form.enable_qa && form.enable_ai_qa && form.ai_review,
        purpose: form.purpose,
        allow_comments: form.allow_comments,
        ask_email: form.ask_email,
      };
      // Every folder ticked = no limit, so folders added later show up too.
      if (roomId) input.visible_sections = form.folders.length && form.folders.length < roomFolders.length ? form.folders : [];
      if (form.password) input.password = form.password;
      if (!share) {
        if ("file_id" in t) input.file_id = t.file_id;
        if ("room_id" in t) input.room_id = t.room_id;
      }
      const saved = share ? await updateShare(share.id, input) : await createShare(input);
      onSaved(saved);
      if (!share && form.purpose === "advisor" && form.advisor_job) {
        try { await sendLinkToAdvisor(form.advisor_job, shareUrl(saved.token), ""); toast({ title: "Sent to your advisor", description: "It's in your job chat." }); }
        catch { toast({ variant: "destructive", title: "Link created, but we couldn't post it in the job chat", description: "Copy it and send it yourself." }); }
      }
      if (share) { toast({ title: "Link updated" }); onClose(); }
      else setCreated(saved);
    } catch (e) {
      toast({ variant: "destructive", title: "Couldn't save the link", description: errMsg(e) });
    } finally {
      setBusy(false);
    }
  };

  const url = created ? shareUrl(created.token) : "";
  const greeting = created?.investor_name ? `Hi ${created.investor_name.split(" ")[0]}, ` : "Hi, ";
  const message = `${greeting}here is ${startupName ? `${startupName}'s ` : "our "}${targetName.toLowerCase().includes("deck") ? "deck" : targetName}: ${url}`;
  const copy = () => navigator.clipboard.writeText(url).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 2000); });

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{share ? "Edit link" : created ? "Your link is ready" : "Share with an investor"}</DialogTitle>
          <DialogDescription>{targetName}</DialogDescription>
        </DialogHeader>

        {created ? (
          <div className="space-y-4">
            <div className="flex gap-2">
              <Input readOnly value={url} className="text-xs" onFocus={(e) => e.target.select()} />
              <Button aria-label={copied ? "Copied" : "Copy link"} onClick={copy} className="shrink-0">{copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}</Button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" asChild>
                <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer"><MessageCircle className="h-4 w-4 mr-1.5" /> WhatsApp</a>
              </Button>
              <Button variant="outline" asChild>
                <a href={`mailto:${created.investor_email ?? ""}?subject=${encodeURIComponent(`${startupName || "Our startup"}: ${targetName}`)}&body=${encodeURIComponent(message)}`}>
                  <Mail className="h-4 w-4 mr-1.5" /> Email
                </a>
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              You'll get a notification when it's opened. Make one link per investor: that's how you'll know who read what.
            </p>
            <Button className="w-full" variant="secondary" onClick={onClose}>Done</Button>
          </div>
        ) : (
          <div className="space-y-4">
            {!share && (
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(PRESETS) as Preset[]).map((k) => {
                  const P = PRESETS[k];
                  return (
                    <button aria-pressed={preset === k} key={k} type="button" onClick={() => choose(k)}
                      className={cn("rounded-lg border p-2.5 text-left transition-colors", preset === k ? "border-primary bg-primary/5" : "border-border/60 hover:border-primary/30")}>
                      <p className="text-sm font-semibold flex items-center gap-1.5"><P.icon className="h-3.5 w-3.5 text-primary" /> {P.label}</p>
                      <p className="text-xs text-muted-foreground leading-snug mt-0.5">{P.hint}</p>
                    </button>
                  );
                })}
              </div>
            )}
            {form.purpose === "advisor" && !share && (
              <div>
                <Label htmlFor="share-dialog-send-it-into-an-advisor-job" className="text-xs">Send it into an advisor job (optional)</Label>
                <select id="share-dialog-send-it-into-an-advisor-job" value={form.advisor_job} onChange={(e) => set("advisor_job", e.target.value)} className="w-full h-9 rounded-md border border-input bg-background px-2 text-sm">
                  <option value="">Just give me the link</option>
                  {jobs.map((j) => <option key={j.id} value={j.id}>{j.service_type || "Advisor job"}{j.status ? ` · ${j.status}` : ""}</option>)}
                </select>
              </div>
            )}
            <div className="space-y-2">
              {crm.length > 0 && form.purpose === "investor" && (
                <div>
                  <Label htmlFor="share-dialog-from-your-investor-crm" className="text-xs">From your investor CRM (optional)</Label>
                  <select id="share-dialog-from-your-investor-crm" value={form.crm_entry_id} onChange={(e) => pickCrm(e.target.value)}
                    className="w-full h-9 rounded-md border border-input bg-background px-2 text-sm">
                    <option value="">Not linked</option>
                    {crm.map((c) => <option key={c.id} value={c.id}>{c.name}{c.organization ? ` · ${c.organization}` : ""}</option>)}
                  </select>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <div><Label htmlFor="share-dialog-investor-name" className="text-xs">Investor name</Label><Input id="share-dialog-investor-name" value={form.investor_name} onChange={(e) => set("investor_name", e.target.value)} placeholder="Amina Yusuf" /></div>
                <div><Label htmlFor="share-dialog-fund" className="text-xs">Fund</Label><Input id="share-dialog-fund" value={form.investor_firm} onChange={(e) => set("investor_firm", e.target.value)} placeholder="Savannah Ventures" /></div>
              </div>
              <div><Label htmlFor="share-dialog-their-email" className="text-xs">Their email (only for your records and forward detection)</Label>
                <Input id="share-dialog-their-email" type="email" value={form.investor_email} onChange={(e) => set("investor_email", e.target.value)} placeholder="amina@fund.com" /></div>
              <div><Label htmlFor="share-dialog-label-for-you" className="text-xs">Label for you</Label><Input id="share-dialog-label-for-you" value={form.label} onChange={(e) => set("label", e.target.value)} placeholder="e.g. Intro via Demo Day" /></div>
            </div>

            {preset && !share && (
              <button type="button" className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground" onClick={() => setPreset(null)}>
                <ChevronDown className="h-3.5 w-3.5" /> Customise the settings
              </button>
            )}
            {(!preset || share) && (<>
            <div className="rounded-lg border border-border/60 px-3 divide-y divide-border/50">
              <div className="py-3 space-y-1.5">
                <Label htmlFor="email-mode" className="text-sm font-medium">Their email on the welcome screen</Label>
                <select id="email-mode" value={emailMode} onChange={(e) => setEmailMode(e.target.value)}
                  className="w-full h-10 rounded-md border border-input bg-background px-2 text-sm">
                  <option value="optional">Ask, but let them skip it (recommended)</option>
                  <option value="required">Required</option>
                  <option value="verified" disabled={!emailReady}>Required and checked with a code{emailReady ? "" : " (not available yet)"}</option>
                  <option value="off">Don't ask</option>
                </select>
                <p className="text-xs text-muted-foreground">
                  {emailMode === "optional" ? "Most investors open it straight away; the ones who type their email tell you who to follow up with."
                    : emailMode === "required" ? "Some investors won't open links that insist on an email."
                    : emailMode === "verified" ? "We email a 6-digit code before they can open it. Best for diligence."
                    : "Nobody is asked. You still see what anonymous visitors read."}
                  {t && "file_id" in t ? " A single deck opens straight on the deck, so “optional” has no effect on this link." : ""}
                </p>
              </div>
              {roomId && roomFolders.length > 1 && (
                <div className="py-3 space-y-2">
                  <p className="text-sm font-medium">Folders this link shows</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                    {roomFolders.map((name) => {
                      const all = form.folders.length === 0;
                      const on = all || form.folders.includes(name);
                      return (
                        <label key={name} className="flex items-center gap-2 text-sm min-h-[40px] cursor-pointer">
                          <input type="checkbox" className="h-4 w-4" checked={on} onChange={(e) => setForm((f) => {
                            const cur = f.folders.length === 0 ? roomFolders : f.folders;
                            const next = e.target.checked ? [...new Set([...cur, name])] : cur.filter((x) => x !== name);
                            return { ...f, folders: next.length === roomFolders.length ? [] : next.length ? next : cur };
                          })} />
                          {name}
                        </label>
                      );
                    })}
                  </div>
                  <p className="text-xs text-muted-foreground">An angel may only need the pitch and traction; a fund doing diligence gets everything. At least one folder stays on.</p>
                </div>
              )}
              <ToggleRow label="Require an NDA" hint="They type their name and accept before opening." checked={form.requires_nda} onChange={(v) => set("requires_nda", v)} />
              <ToggleRow label="Allow downloads" hint="Off: they can read but not save the files." checked={form.allow_download} onChange={(v) => set("allow_download", v)} />
              <ToggleRow label="Let them ask questions" checked={form.enable_qa} onChange={(v) => set("enable_qa", v)} />
              {form.enable_qa && (
                <ToggleRow label="Answers from your documents" hint="Only answers what your documents say, with page references. You see every question."
                  checked={form.enable_ai_qa} onChange={(v) => set("enable_ai_qa", v)} />
              )}
              {form.enable_qa && form.enable_ai_qa && (
                <ToggleRow label="I approve answers first" hint="Safer: MyGee drafts, you approve or edit, then they see it. Off: they get the answer instantly."
                  checked={form.ai_review} onChange={(v) => set("ai_review", v)} />
              )}
              <ToggleRow label="Page comments" hint="For advisors or co-founders reviewing: comments come only to you." checked={form.allow_comments} onChange={(v) => set("allow_comments", v)} />
            </div>
            </>)}

            <button type="button" className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground" onClick={() => setMore((m) => !m)}>
              <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", more && "rotate-180")} /> More options
            </button>
            {more && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <div><Label htmlFor="share-dialog-password" className="text-xs">Password {share?.has_password && "(set; leave blank to keep)"}</Label>
                    <Input id="share-dialog-password" type="password" autoComplete="new-password" value={form.password} onChange={(e) => set("password", e.target.value)} placeholder="Optional" /></div>
                  <div><Label htmlFor="share-dialog-expires" className="text-xs">Expires</Label><Input id="share-dialog-expires" type="date" value={form.expires_at} onChange={(e) => set("expires_at", e.target.value)} /></div>
                </div>
                {(form.require_email || form.verify_email) && (
                  <>
                    <div><Label htmlFor="share-dialog-only-these-emails-or-domains" className="text-xs">Only these emails or domains</Label>
                      <Input id="share-dialog-only-these-emails-or-domains" value={form.allow_domains} onChange={(e) => set("allow_domains", e.target.value)} placeholder="fund.com, partner@other.com" /></div>
                    <div><Label htmlFor="share-dialog-block-these-emails-or-domain" className="text-xs">Block these emails or domains</Label>
                      <Input id="share-dialog-block-these-emails-or-domain" value={form.block_domains} onChange={(e) => set("block_domains", e.target.value)} placeholder="competitor.com" /></div>
                  </>
                )}
                <div className="rounded-lg border border-border/60 px-3 divide-y divide-border/50">
                  <ToggleRow label="Notify me" hint="When it's opened, forwarded, downloaded or a question comes in." checked={form.notify_founder} onChange={(v) => set("notify_founder", v)} />
                  {form.crm_entry_id && (
                    <ToggleRow label="Update my CRM automatically" hint="Moves the investor from Lead to Outreach and logs the contact when they open it."
                      checked={form.crm_autopilot} onChange={(v) => set("crm_autopilot", v)} />
                  )}
                </div>
              </div>
            )}

            <div className="flex gap-2 pt-1">
              <Button className="flex-1" onClick={save} disabled={busy || !t}>
                {busy && <Loader2 className="h-4 w-4 animate-spin mr-2" />}{share ? "Save" : "Create link"}
              </Button>
              <Button variant="outline" onClick={onClose}>Cancel</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
