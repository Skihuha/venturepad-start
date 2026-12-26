import { PageHeader } from "@/components/layout/PageHeader";
import { openUrl } from "@/lib/safe-url";
import { useState, useRef, useEffect, useCallback } from "react";
import { RoleGoalCard } from "@/components/dashboard/RoleGoalCard";
import { dataroomUrl } from "@/lib/auth-redirect";
import { useSearchParams } from "react-router-dom";
import { Award, Clock, CheckCircle2, AlertTriangle, Briefcase, MessageSquare, ChevronLeft, PauseCircle, PlayCircle, RefreshCw, Loader2, Send, Paperclip, FileText, Upload, Video, Mic, Link2, CheckCircle, XCircle, RotateCcw, Eye, Package, BookOpen, PenLine, Trash2, ExternalLink, Heart, Banknote, Flame, Rocket, Timer } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SharedReports } from "@/components/advisor/SharedReports";
import { ApplicationStatusCard } from "@/components/onboarding/ApplicationStatusCard";
import { AdvisorSetupChecklist } from "@/components/onboarding/AdvisorSetupChecklist";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { needsPayment } from "@/lib/advisor-price";
import { useKesPerUsd } from "@/lib/fx";
import { cn } from "@/lib/utils";

// ── Types ─────────────────────────────────────────────────────────────────────

const STATUS_COLORS: Record<string, string> = {
  review_pending: "bg-brand-100 text-brand-800 border-brand-200",
  pending: "bg-brand-100 text-brand-800 border-brand-200",
  accepted: "bg-blue-100 text-blue-700 border-blue-200",
  in_progress: "bg-purple-100 text-purple-700 border-purple-200",
  revision_requested: "bg-orange-100 text-orange-700 border-orange-200",
  delivered: "bg-emerald-100 text-emerald-700 border-emerald-200",
  completed: "bg-green-100 text-green-700 border-green-200",
  declined: "bg-red-100 text-red-700 border-red-200",
};

const DELIVERABLE_TYPES = [
  { value: "document", label: "Document", icon: FileText },
  { value: "loom_video", label: "Loom Video", icon: Video },
  { value: "voice_note", label: "Voice Note", icon: Mic },
  { value: "video_file", label: "Video File", icon: Video },
  { value: "link", label: "Link / URL", icon: Link2 },
];

// ── Sub-components ─────────────────────────────────────────────────────────────

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium tabular-nums">{children}</dd>
    </div>
  );
}

function BadgeChip({ badge }: { badge: { name: string; icon: string; color: string } }) {
  const colorMap: Record<string, string> = {
    green: "bg-green-500/10 text-green-700 dark:text-green-400 border-green-500/30",
    blue: "bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/30",
    purple: "bg-purple-500/10 text-purple-700 dark:text-purple-400 border-purple-500/30",
    brand: "bg-brand-500/10 text-brand-700 dark:text-brand-400 border-brand-500/30",
    teal: "bg-teal-500/10 text-teal-700 dark:text-teal-400 border-teal-500/30",
  };
  return (
    <span className={cn("inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border", colorMap[badge.color] ?? colorMap.blue)}>
      <Award className="h-3 w-3" />{badge.name}
    </span>
  );
}

function JobBadge({ label }: { label: string }) {
  if (label === "High Value") return <span className="px-2 py-0.5 rounded text-xs font-semibold bg-brand-500/10 text-brand-700 dark:text-brand-400"><Banknote className="inline-block h-3.5 w-3.5 mr-1 -mt-0.5 align-middle h-3 w-3" />High Value</span>;
  if (label === "Express") return <span className="px-2 py-0.5 rounded text-xs font-semibold bg-red-500/10 text-red-700 dark:text-red-400"><Timer className="inline-block h-3.5 w-3.5 mr-1 -mt-0.5 align-middle h-3 w-3" />Express</span>;
  if (label === "Fast Track") return <span className="px-2 py-0.5 rounded text-xs font-semibold bg-orange-500/10 text-orange-700 dark:text-orange-400"><Rocket className="inline-block h-3.5 w-3.5 mr-1 -mt-0.5 align-middle h-3 w-3" />Fast Track</span>;
  if (label === "Urgent") return <span className="px-2 py-0.5 rounded text-xs font-semibold bg-red-500/20 text-red-700 dark:text-red-400"><Flame className="inline-block h-3.5 w-3.5 mr-1 -mt-0.5 align-middle h-3 w-3" />Urgent</span>;
  return <span className="px-2 py-0.5 rounded text-xs font-semibold bg-muted text-muted-foreground">{label}</span>;
}

function DeliverableCard({ d }: { d: any }) {
  const icon = d.deliverable_type === "loom_video" || d.deliverable_type === "video_file" ? Video
    : d.deliverable_type === "voice_note" ? Mic
    : d.deliverable_type === "link" ? Link2
    : FileText;
  const IconComp = icon;

  const url = d.loom_url || d.video_url || d.voice_url || d.file_url;

  const statusColor = d.status === "accepted" ? "text-green-600" : d.status === "revision_requested" ? "text-orange-600" : "text-muted-foreground";

  return (
    <div className="p-4 rounded-lg border bg-muted/20 space-y-2">
      <div className="flex items-center gap-2">
        <IconComp className="h-4 w-4 text-primary shrink-0" />
        <p className="font-semibold text-sm flex-1 truncate">{d.title || "Deliverable"}</p>
        <span className={cn("text-xs font-semibold capitalize ", statusColor)}>{d.status}</span>
      </div>
      {d.description && <p className="text-xs text-muted-foreground">{d.description}</p>}
      {d.revision_notes && (
        <div className="p-2.5 rounded-lg bg-orange-50 dark:bg-orange-950/20 border border-orange-200 dark:border-orange-800">
          <p className="text-xs text-orange-700 dark:text-orange-300"><strong>Revision notes:</strong> {d.revision_notes}</p>
        </div>
      )}
      {url && (
        <Button size="sm" variant="outline" className="h-7 text-xs gap-1.5 w-full" onClick={() => openUrl(url)}>
          <Eye className="h-3 w-3" /> View Deliverable
        </Button>
      )}
    </div>
  );
}

// ── Workspace (advisor-side messaging + deliverable submission) ───────────────

function JobWorkspace({ job, onBack, onStatusChange }: {
  job: any; onBack: () => void; onStatusChange: (id: string, status: string) => void;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [showDeliverableForm, setShowDeliverableForm] = useState(false);
  const [delivType, setDelivType] = useState("document");
  const [delivTitle, setDelivTitle] = useState("");
  const [delivDesc, setDelivDesc] = useState("");
  const [delivUrl, setDelivUrl] = useState("");
  const [delivLoomUrl, setDelivLoomUrl] = useState("");
  const [delivVoiceUrl, setDelivVoiceUrl] = useState("");
  const [delivSubmitting, setDelivSubmitting] = useState(false);

  // Fetch messages for this specific job
  const { data: messages = [], refetch: refetchMessages } = useQuery({
    queryKey: ["jobMessages", job.id],
    queryFn: () => apiClient.get<any[]>(`/advisor/jobs/${job.id}/messages`),
    staleTime: 5_000,
    refetchInterval: 15_000,
  });

  // Fetch deliverables
  const { data: deliverables = [], refetch: refetchDeliverables } = useQuery({
    queryKey: ["jobDeliverables", job.id],
    queryFn: () => apiClient.get<any[]>(`/advisor/jobs/${job.id}/deliverables`),
    staleTime: 10_000,
  });

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const sendMessage = async () => {
    if (!chatInput.trim()) return;
    const msg = chatInput;
    setChatInput("");
    setChatLoading(true);
    try {
      await apiClient.post(`/advisor/jobs/${job.id}/messages`, { content: msg });
      refetchMessages();
    } catch {
      toast({ title: "Failed to send", variant: "destructive" });
      setChatInput(msg);
    } finally {
      setChatLoading(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setChatLoading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("job_id", job.id);
      const res = await apiClient.upload<any>("/advisor/upload", fd);
      await apiClient.post(`/advisor/jobs/${job.id}/messages`, {
        content: `Shared: ${file.name}`,
        file_url: res.file_url,
        message_type: "file",
      });
      refetchMessages();
      toast({ title: "File shared" });
    } catch {
      toast({ title: "Upload failed", variant: "destructive" });
    } finally {
      setChatLoading(false);
      if (e.target) e.target.value = "";
    }
  };

  const submitDeliverable = async () => {
    if (!delivTitle.trim()) {
      toast({ title: "Add a title", variant: "destructive" });
      return;
    }
    const urlField =
      delivType === "loom_video" ? delivLoomUrl
      : delivType === "voice_note" ? delivVoiceUrl
      : delivUrl;
    if (!urlField.trim()) {
      toast({ title: "Add a URL / file URL", variant: "destructive" });
      return;
    }
    setDelivSubmitting(true);
    try {
      const payload: any = {
        title: delivTitle,
        description: delivDesc,
        deliverable_type: delivType,
      };
      if (delivType === "loom_video") payload.loom_url = delivLoomUrl;
      else if (delivType === "voice_note") payload.voice_url = delivVoiceUrl;
      else payload.file_url = delivUrl;

      await apiClient.post(`/advisor/jobs/${job.id}/deliverables`, payload);
      toast({ title: "Deliverable submitted!", description: "The founder will be notified." });
      setShowDeliverableForm(false);
      setDelivTitle(""); setDelivDesc(""); setDelivUrl(""); setDelivLoomUrl(""); setDelivVoiceUrl("");
      refetchDeliverables();
      queryClient.invalidateQueries({ queryKey: ["advisorPanel"] });
    } catch (err: any) {
      toast({ title: "Submission failed", description: err.detail || err.message, variant: "destructive" });
    } finally {
      setDelivSubmitting(false);
    }
  };

  const activeDeliverables = deliverables.filter((d: any) => d.status !== "accepted");
  const acceptedDeliverables = deliverables.filter((d: any) => d.status === "accepted");

  return (
    <div className="max-w-5xl mx-auto space-y-4 animate-fade-in py-4 pb-12">
      {/* Back */}
      <button
        onClick={onBack}
        className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
      >
        <ChevronLeft className="h-4 w-4" /> Back to Panel
      </button>

      {/* Job Header */}
      <div className="bg-card border rounded-lg p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="font-semibold text-xl">{job.service_type || "Review Request"}</h2>
          <div className="flex items-center gap-2 mt-1 flex-wrap">
            <span className={cn(
              "inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border",
              STATUS_COLORS[job.status] || "bg-muted text-muted-foreground border-border"
            )}>
              {job.status?.replace(/_/g, " ")}
            </span>
            {job.turnaround_tier && job.turnaround_tier !== "standard" && (
              <span className="text-xs font-semibold text-orange-600 bg-orange-100 dark:bg-orange-950/30 px-2 py-0.5 rounded-full">
                {job.turnaround_tier === "express" ? <><Timer className="inline-block h-3.5 w-3.5 mr-1 -mt-0.5 align-middle h-3 w-3" />Express</> : <><Rocket className="inline-block h-3.5 w-3.5 mr-1 -mt-0.5 align-middle h-3 w-3" />Fast Track</>}
              </span>
            )}
            {job.deadline && (
              <span className="text-xs text-muted-foreground flex items-center gap-1">
                <Clock className="h-3 w-3" /> Due {new Date(job.deadline).toLocaleDateString()}
              </span>
            )}
          </div>
        </div>
        <div className="flex flex-col items-end gap-2">
          <p className="text-2xl font-semibold text-primary">${job.price_usd?.toFixed(0)}</p>
          {job.revision_count > 0 && (
            <p className="text-xs text-muted-foreground">{job.revision_count}/{job.max_revisions} revisions</p>
          )}
        </div>
      </div>

      {/* Brief */}
      {job.description && (
        <Card className="p-4 bg-muted/30">
          <p className="text-xs font-semibold text-muted-foreground mb-1">Founder's Brief</p>
          <p className="text-sm leading-relaxed">{job.description}</p>
        </Card>
      )}

      {/* ── Founder Documents (data room link) ──────────────────────────── */}
      {job.dataroom_token && (
        <Card className="p-4 border-primary/20 bg-primary/[0.03]">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
                <Eye className="h-4 w-4 text-primary" />
              </div>
              <div>
                <p className="text-sm font-semibold">Founder's Documents</p>
                <p className="text-xs text-muted-foreground">
                  {job.dataroom_file_ids?.length
                    ? `${job.dataroom_file_ids.length} document${job.dataroom_file_ids.length !== 1 ? "s" : ""} shared for this engagement`
                    : "Documents shared for this engagement"}
                </p>
              </div>
            </div>
            <a
              href={dataroomUrl(job.dataroom_token)}
              target="_blank"
              rel="noreferrer"
            >
              <Button size="sm" className="gap-1.5 flex-shrink-0">
                <ExternalLink className="h-3.5 w-3.5" /> View Documents
              </Button>
            </a>
          </div>
        </Card>
      )}

      {/* Job Actions (new request — status is review_pending or pending) */}
      {(job.status === "review_pending" || job.status === "pending") && (
        <Card className="p-4 border-brand-200 dark:border-brand-800 bg-brand-50/50 dark:bg-brand-950/20">
          <p className="text-sm font-semibold mb-1 flex items-center gap-2">
            <Briefcase className="h-4 w-4 text-brand-600" /> New Request — Action Required
          </p>
          <p className="text-xs text-muted-foreground mb-3">Review the founder's brief above, then accept to start the engagement or decline if it's not a fit.</p>
          <div className="flex gap-3">
            <Button className="flex-1 gap-2" onClick={() => onStatusChange(job.id, "accepted")}>
              <CheckCircle className="h-4 w-4" /> Accept Job
            </Button>
            <Button variant="outline" className="gap-2 text-red-600 hover:text-red-700" onClick={() => onStatusChange(job.id, "declined")}>
              <XCircle className="h-4 w-4" /> Decline
            </Button>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* ── Messaging (2/3 width) ── */}
        <Card className="flex flex-col h-[60vh] lg:col-span-2">
          <div className="px-4 py-3 border-b flex items-center justify-between">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-primary" />
              <p className="font-semibold text-sm">Messages</p>
            </div>
            {job.unread_messages > 0 && (
              <span className="h-5 w-5 rounded-full bg-primary text-primary-foreground text-xs font-semibold flex items-center justify-center">
                {job.unread_messages}
              </span>
            )}
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {messages.length === 0 && (
              <div className="h-full flex flex-col items-center justify-center text-center text-muted-foreground">
                <MessageSquare className="h-10 w-10 mb-3 opacity-20" />
                <p className="text-sm font-medium">No messages yet</p>
                <p className="text-xs mt-1">Introduce yourself and let the founder know you're on it</p>
              </div>
            )}
            {messages.map((m: any, i: number) => (
              <div key={m.id || i} className={`flex ${m.role === "advisor" ? "justify-end" : "justify-start"}`}>
                <div className={cn(
                  "max-w-[75%] rounded-lg p-3.5 text-sm",
                  m.role === "advisor"
                    ? "bg-primary text-primary-foreground rounded-br-sm"
                    : "bg-muted border rounded-bl-sm"
                )}>
                  {m.role !== "advisor" && (
                    <p className="text-xs font-semibold text-primary mb-1">Founder</p>
                  )}
                  <p className="whitespace-pre-wrap">{m.content}</p>
                  {m.file_url && (
                    <div
                      className="mt-2 p-2.5 bg-black/10 dark:bg-white/10 rounded-lg flex items-center gap-2 cursor-pointer hover:opacity-80"
                      onClick={() => openUrl(m.file_url)}
                    >
                      <FileText className="h-4 w-4 shrink-0" />
                      <span className="text-xs font-medium truncate">View attachment</span>
                    </div>
                  )}
                  <p className={cn("text-xs mt-1.5 opacity-60", m.role === "advisor" ? "text-right" : "text-left")}>
                    {m.timestamp || ""}
                  </p>
                </div>
              </div>
            ))}
            {chatLoading && (
              <div className="flex justify-end">
                <div className="bg-primary/20 rounded-lg px-4 py-3">
                  <Loader2 className="h-4 w-4 animate-spin" />
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Chat input */}
          <div className="border-t p-3 flex gap-2">
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileUpload}
              className="hidden"
              accept=".pdf,.pptx,.docx,.xlsx,.png,.jpg"
            />
            <Button
              variant="outline" size="icon" className="h-10 w-10 shrink-0"
              onClick={() => fileInputRef.current?.click()}
              disabled={chatLoading}
              title="Share a file"
            >
              <Paperclip className="h-4 w-4" />
            </Button>
            <Input
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && sendMessage()}
              placeholder="Reply to founder..."
              className="h-10 flex-1"
              disabled={chatLoading}
            />
            <Button aria-label="Send message"
              size="icon" className="h-10 w-10 shrink-0"
              onClick={sendMessage}
              disabled={chatLoading || !chatInput.trim()}
            >
              <Send className="h-4 w-4" />
            </Button>
          </div>
        </Card>

        {/* ── Deliverables sidebar (1/3 width) ── */}
        <div className="space-y-4">
          {/* Submit Deliverable */}
          {(job.status === "accepted" || job.status === "in_progress" || job.status === "revision_requested") && (
            <Card className="p-4 border-primary/30 bg-primary/5">
              {!showDeliverableForm ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 mb-2">
                    <Package className="h-4 w-4 text-primary" />
                    <p className="font-semibold text-sm">Send your review</p>
                  </div>
                  {job.status === "revision_requested" && (
                    <div className="p-2.5 rounded-lg bg-orange-50 dark:bg-orange-950/20 border border-orange-200">
                      <p className="text-xs text-orange-700 dark:text-orange-300 flex items-center gap-1.5">
                        <RotateCcw className="h-3 w-3" /> Revision #{job.revision_count} requested
                      </p>
                    </div>
                  )}
                  <Button className="w-full gap-2" onClick={() => setShowDeliverableForm(true)}>
                    <Upload className="h-4 w-4" />
                    {job.status === "revision_requested" ? "Submit Revision" : "Submit Work"}
                  </Button>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="font-semibold text-sm">New Deliverable</p>
                    <button onClick={() => setShowDeliverableForm(false)} className="text-muted-foreground hover:text-foreground text-xs">Cancel</button>
                  </div>

                  {/* Type selector */}
                  <div className="grid grid-cols-2 gap-1.5">
                    {DELIVERABLE_TYPES.map((t) => {
                      const IconT = t.icon;
                      return (
                        <button aria-pressed={delivType === t.value}
                          key={t.value}
                          onClick={() => setDelivType(t.value)}
                          className={cn(
                            "flex items-center gap-1.5 p-2 rounded-lg border text-xs font-semibold transition-colors",
                            delivType === t.value ? "bg-primary text-primary-foreground border-primary" : "bg-muted hover:border-primary/50"
                          )}
                        >
                          <IconT className="h-3 w-3 shrink-0" /> {t.label}
                        </button>
                      );
                    })}
                  </div>

                  <Input
                    placeholder="Title (e.g. Pitch Deck Review - v1)"
                    value={delivTitle}
                    onChange={(e) => setDelivTitle(e.target.value)}
                    className="h-9 text-sm"
                  />
                  <Textarea
                    placeholder="Summary for the founder (optional)..."
                    rows={2}
                    value={delivDesc}
                    onChange={(e) => setDelivDesc(e.target.value)}
                    className="text-sm"
                  />

                  {delivType === "loom_video" && (
                    <Input placeholder="Loom URL (https://loom.com/share/...)" value={delivLoomUrl} onChange={(e) => setDelivLoomUrl(e.target.value)} className="h-9 text-sm" />
                  )}
                  {delivType === "voice_note" && (
                    <Input placeholder="Voice URL (Anchor, Buzzsprout, etc.)" value={delivVoiceUrl} onChange={(e) => setDelivVoiceUrl(e.target.value)} className="h-9 text-sm" />
                  )}
                  {(delivType === "document" || delivType === "video_file" || delivType === "link") && (
                    <Input placeholder={delivType === "link" ? "https://..." : "File URL or upload link"} value={delivUrl} onChange={(e) => setDelivUrl(e.target.value)} className="h-9 text-sm" />
                  )}

                  <Button className="w-full gap-2" onClick={submitDeliverable} disabled={delivSubmitting}>
                    {delivSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                    Submit
                  </Button>
                </div>
              )}
            </Card>
          )}

          {/* Active Deliverables */}
          {activeDeliverables.length > 0 && (
            <Card className="p-4">
              <p className="text-xs font-semibold text-muted-foreground mb-3 flex items-center gap-1.5">
                <Package className="h-3 w-3" /> Submitted
              </p>
              <div className="space-y-3">
                {activeDeliverables.map((d: any) => <DeliverableCard key={d.id} d={d} />)}
              </div>
            </Card>
          )}

          {/* Accepted Deliverables */}
          {acceptedDeliverables.length > 0 && (
            <Card className="p-4">
              <p className="text-xs font-semibold text-green-600 mb-3 flex items-center gap-1.5">
                <CheckCircle className="h-3 w-3" /> Accepted Work
              </p>
              <div className="space-y-3">
                {acceptedDeliverables.map((d: any) => <DeliverableCard key={d.id} d={d} />)}
              </div>
            </Card>
          )}

          {/* Mark in-progress */}
          {needsPayment(job) && (
            <p className="rounded-lg border border-border p-3 text-xs text-muted-foreground">Waiting for the founder to pay. The job starts by itself once they do.</p>
          )}
          {job.status === "accepted" && !needsPayment(job) && (
            <Button
              variant="outline"
              className="w-full text-xs gap-2"
              onClick={() => onStatusChange(job.id, "in_progress")}
            >
              <RefreshCw className="h-3.5 w-3.5" /> Mark In Progress
            </Button>
          )}

          {/* Dispute */}
          {["accepted", "in_progress", "revision_requested"].includes(job.status) && (
            <DisputePanel jobId={job.id} />
          )}
        </div>
      </div>
    </div>
  );
}

function DisputePanel({ jobId }: { jobId: string }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    if (!reason.trim()) return;
    setLoading(true);
    try {
      await apiClient.post(`/advisor/jobs/${jobId}/dispute`, { reason });
      toast({ title: "Dispute raised", description: "Our team will review within 48 hours." });
      setOpen(false);
      setReason("");
    } catch (err: any) {
      toast({ title: "Failed", description: err.detail || err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  if (!open) {
    return (
      <Button
        variant="ghost"
        className="w-full text-xs gap-1.5 text-muted-foreground hover:text-red-600"
        onClick={() => setOpen(true)}
      >
        <AlertTriangle className="h-3.5 w-3.5" /> Raise a Dispute
      </Button>
    );
  }

  return (
    <Card className="p-4 border-red-200 dark:border-red-900 bg-red-50/30 dark:bg-red-950/10 space-y-3">
      <p className="text-xs font-semibold text-red-700 dark:text-red-400 flex items-center gap-1.5">
        <AlertTriangle className="h-3.5 w-3.5" /> Raise a Dispute
      </p>
      <Textarea
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Briefly describe the issue (e.g. founder unresponsive, scope creep, payment issue)..."
        rows={3}
        className="text-xs"
      />
      <div className="flex gap-2">
        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setOpen(false)}>Cancel</Button>
        <Button size="sm" className="h-7 text-xs gap-1.5 bg-red-600 hover:bg-red-700" onClick={submit} disabled={loading || !reason.trim()}>
          {loading ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
          Send dispute
        </Button>
      </div>
    </Card>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function AdvisorPanelPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeJob, setActiveJob] = useState<any>(null);
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  // Active tab driven by ?tab= query param so navbar links deep-link
  const activeTab = searchParams.get("tab") || "dashboard";
  const setActiveTab = useCallback((tab: string) => {
    setSearchParams(tab === "dashboard" ? {} : { tab });
  }, [setSearchParams]);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["advisorPanel"],
    queryFn: () => apiClient.get<any>("/advisor/panel"),
    staleTime: 30_000,
    retry: 1,
  });

  const statusMutation = useMutation({
    mutationFn: ({ jobId, status }: { jobId: string; status: string }) =>
      apiClient.patch(`/advisor/jobs/${jobId}/status?new_status=${status}`, {}),
    onSuccess: (_, vars) => {
      toast({
        title: vars.status === "accepted" ? "Job accepted" : vars.status === "declined" ? "Job declined" : "Status updated",
      });
      queryClient.invalidateQueries({ queryKey: ["advisorPanel"] });
      // If we're in workspace view, update the active job status
      if (activeJob && activeJob.id === vars.jobId) {
        setActiveJob((j: any) => ({ ...j, status: vars.status }));
      }
    },
    onError: (err: any) => {
      toast({ title: "Update failed", description: err.detail || err.message, variant: "destructive" });
    },
  });

  const updateAvailability = async (status: string) => {
    setAvailabilityLoading(true);
    try {
      await apiClient.patch(`/advisor/panel/availability?availability_status=${status}`, {});
      toast({ title: `Availability set to "${status}"` });
      queryClient.invalidateQueries({ queryKey: ["advisorPanel"] });
    } catch (err: any) {
      toast({ title: "Update failed", description: err.detail || err.message, variant: "destructive" });
    } finally {
      setAvailabilityLoading(false);
    }
  };

  // If advisor clicked into a job workspace
  if (activeJob) {
    return (
      <JobWorkspace
        job={activeJob}
        onBack={() => { setActiveJob(null); refetch(); }}
        onStatusChange={(id, status) => statusMutation.mutate({ jobId: id, status })}
      />
    );
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="text-center space-y-3">
          <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto" />
          <p className="text-sm text-muted-foreground">Loading your panel...</p>
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-center p-8 space-y-4">
        <div className="h-16 w-16 rounded-lg bg-brand-500/10 flex items-center justify-center">
          <AlertTriangle className="h-8 w-8 text-brand-500" />
        </div>
        <h2 className="text-xl font-semibold">Panel Unavailable</h2>
        <p className="text-muted-foreground max-w-sm">Your advisor profile may still be provisioning. Try refreshing — if this persists contact admin.</p>
        <Button onClick={() => refetch()} className="gap-2"><RefreshCw className="h-4 w-4" /> Try Again</Button>
      </div>
    );
  }

  if (!data) return null;

  const { advisor, today_focus, job_counts, jobs, performance, earnings, workload, reputation, suggestions } = data;
  const tf = today_focus || {};
  const perf = performance || {};
  const earn = earnings || {};
  const work = workload || {};
  const rep = reputation || {};

  const AVAILABILITY_OPTIONS = [
    { value: "available", label: "Available", color: "text-green-600" },
    { value: "busy", label: "Busy", color: "text-brand-600" },
    { value: "accepting_express_only", label: "Express Only", color: "text-orange-600" },
    { value: "on_leave", label: "On Leave", color: "text-red-600" },
  ];

  const currentAvail = advisor?.availability_status || "available";

  function renderJobList(jobList: any[], showActions: boolean) {
    if (!jobList?.length) {
      return (
        <div className="text-center py-10 text-muted-foreground text-sm">
          <Briefcase className="h-8 w-8 mx-auto mb-2 opacity-30" />
          No jobs here.
        </div>
      );
    }
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {jobList.map((job: any) => {
          const isOverdue = job.days_until_deadline !== null && job.days_until_deadline < 0;
          const isUrgent = job.days_until_deadline !== null && job.days_until_deadline <= 2 && job.days_until_deadline >= 0;
          return (
            <div
              key={job.id}
              className={cn(
                "p-4 rounded-lg border bg-card hover:shadow-sm hover:border-primary/40 cursor-pointer transition-all",
                isOverdue ? "border-red-400/40 bg-red-50/30 dark:bg-red-950/10" : ""
              )}
              onClick={() => setActiveJob(job)}
            >
              <div className="flex items-start justify-between gap-3 mb-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <p className="font-semibold text-sm">{job.service_type}</p>
                    {job.badges?.map((b: string) => <JobBadge key={b} label={b} />)}
                    {isOverdue && <span className="px-2 py-0.5 rounded text-xs font-semibold bg-red-500/20 text-red-600">OVERDUE</span>}
                    {job.unread_messages > 0 && (
                      <span className="h-5 w-5 rounded-full bg-primary text-primary-foreground text-xs font-semibold flex items-center justify-center">
                        {job.unread_messages}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground line-clamp-2">{job.description || "No description."}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-semibold text-base text-primary">${job.price_usd?.toFixed(0)}</p>
                  {job.deadline && (
                    <p className={cn("text-xs font-semibold", isOverdue ? "text-red-600" : isUrgent ? "text-brand-600" : "text-muted-foreground")}>
                      {isOverdue ? `${Math.abs(job.days_until_deadline)}d overdue` : job.days_until_deadline === 0 ? "Due today" : `${job.days_until_deadline}d left`}
                    </p>
                  )}
                </div>
              </div>
              {showActions && (job.status === "review_pending" || job.status === "pending") && (
                <div className="flex gap-2 mt-3 pt-3 border-t" onClick={(e) => e.stopPropagation()}>
                  <Button size="sm" className="flex-1 h-8 text-xs gap-1" onClick={() => statusMutation.mutate({ jobId: job.id, status: "accepted" })}>
                    <CheckCircle className="h-3.5 w-3.5" /> Accept
                  </Button>
                  <Button size="sm" variant="outline" className="h-8 text-xs px-3 text-red-600" onClick={() => statusMutation.mutate({ jobId: job.id, status: "declined" })}>
                    Decline
                  </Button>
                </div>
              )}
              <div className="flex items-center justify-end mt-2">
                <span className="text-xs text-primary font-semibold">Open</span>
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={activeTab === "profile" ? "Your profile" : activeTab === "insights" ? "Insights" : activeTab === "shared" ? "Shared with you" : "Your panel"}
        description={activeTab === "profile" ? "What founders see when they choose an advisor." : null}
        actions={
        <>
          {/* Availability selector */}
          <div className="relative">
            <select
              aria-label="Your availability"
              value={currentAvail}
              onChange={(e) => updateAvailability(e.target.value)}
              disabled={availabilityLoading}
              className="h-10 cursor-pointer rounded-md border border-input bg-background px-3 text-sm"
            >
              {AVAILABILITY_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>
        </>
        }
      />

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList>
          <TabsTrigger value="dashboard">Requests</TabsTrigger>
          <TabsTrigger value="shared">Shared with you</TabsTrigger>
          <TabsTrigger value="insights">Insights</TabsTrigger>
          <TabsTrigger value="profile">Profile</TabsTrigger>
        </TabsList>

        <TabsContent value="dashboard" className="space-y-8">
          <ApplicationStatusCard kind="advisor" />
          <AdvisorSetupChecklist advisor={advisor} onOpenTab={setActiveTab} />

          <section className="space-y-3" aria-labelledby="panel-requests">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 id="panel-requests" className="text-lg font-semibold">Requests from founders</h2>
              <p className="text-sm text-muted-foreground">
                {[
                  tf.overdue_count > 0 && `${tf.overdue_count} overdue`,
                  tf.urgent_count > 0 && `${tf.urgent_count} due soon`,
                  `${work.active_count ?? 0} of ${advisor?.max_active_jobs || 5} active jobs`,
                ].filter(Boolean).join(" · ")}
              </p>
            </div>
            <Tabs defaultValue="new">
              <TabsList>
                <TabsTrigger value="new">New {job_counts?.new ? job_counts.new : ""}</TabsTrigger>
                <TabsTrigger value="active">Active {job_counts?.active ? job_counts.active : ""}</TabsTrigger>
                <TabsTrigger value="delivered">Delivered {job_counts?.delivered ? job_counts.delivered : ""}</TabsTrigger>
              </TabsList>
              <TabsContent value="new" className="mt-4">{renderJobList(jobs?.new || [], true)}</TabsContent>
              <TabsContent value="active" className="mt-4">{renderJobList(jobs?.active || [], true)}</TabsContent>
              <TabsContent value="delivered" className="mt-4">{renderJobList(jobs?.delivered || [], false)}</TabsContent>
            </Tabs>
          </section>

          {suggestions?.length > 0 && (
            <section className="space-y-2" aria-labelledby="panel-suggestions">
              <h2 id="panel-suggestions" className="text-lg font-semibold">Worth doing</h2>
              <ul className="divide-y divide-border">
                {suggestions.map((s: any, i: number) => (
                  <li key={i} className="flex items-start gap-2 py-2.5 text-sm">
                    {s.type === "warning" && <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />}
                    {s.text}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="grid gap-x-10 gap-y-8 md:grid-cols-2">
            <section className="space-y-2" aria-labelledby="panel-earnings">
              <h2 id="panel-earnings" className="text-lg font-semibold">Earnings</h2>
              <dl className="divide-y divide-border text-sm">
                <Fact label="Paid out">${(earn.total_earned ?? 0).toLocaleString()}</Fact>
                <Fact label="Held for you">${(earn.pending_payout ?? 0).toLocaleString()}</Fact>
                <Fact label="From active jobs">${(earn.projected ?? 0).toLocaleString()}</Fact>
              </dl>
              <p className="text-xs leading-relaxed text-muted-foreground">
                The founder pays after you accept, and we hold the money. We pay you 3–5 business days after they accept your work. If there's a dispute, contact support: we hold the money until it's settled.
              </p>
            </section>
            <section className="space-y-2" aria-labelledby="panel-record">
              <h2 id="panel-record" className="text-lg font-semibold">Your record</h2>
              <dl className="divide-y divide-border text-sm">
                <Fact label="Jobs completed">{rep.total_completed ?? 0}</Fact>
                <Fact label="Requests answered">{perf.response_rate == null ? "Not yet" : `${perf.response_rate}%`}</Fact>
                <Fact label="Delivered on time">{perf.delivery_rate == null ? "Not yet" : `${perf.delivery_rate}%`}</Fact>
                <Fact label="Average rating">{rep.avg_rating > 0 ? `${rep.avg_rating.toFixed(1)} of 5` : "Not yet"}</Fact>
              </dl>
              {rep.badges?.length > 0 ? (
                <div className="flex flex-wrap gap-2 pt-1">{rep.badges.map((b: any, i: number) => <BadgeChip key={i} badge={b} />)}</div>
              ) : (
                <p className="text-xs text-muted-foreground">Your first badge comes after 10 deliveries.</p>
              )}
            </section>
          </div>
          <RoleGoalCard />
        </TabsContent>

        <TabsContent value="profile">
          <AdvisorProfileOptimizer advisor={advisor} refetchPanel={refetch} />
        </TabsContent>

        <TabsContent value="insights">
          <InsightsEditor />
        </TabsContent>
        <TabsContent value="shared">
          <SharedReports />
        </TabsContent>
      </Tabs>
    </div>
  );
}

// ── Insights / Blog editor (advisor-facing) ────────────────────────────────────

const ARTICLE_CATEGORIES = ["general", "fundraising", "operations", "growth", "legal", "mindset"];

function InsightsEditor() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [showForm, setShowForm] = useState(false);
  const [editArticle, setEditArticle] = useState<any>(null);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    title: "",
    excerpt: "",
    body: "",
    category: "general",
    tags: "",
    is_native: true,
    url: "",
    is_featured: false,
  });

  // "Write about it" from Market Signals (advisor view) leaves a draft here.
  useEffect(() => {
    const raw = sessionStorage.getItem("vp-article-draft");
    if (!raw) return;
    sessionStorage.removeItem("vp-article-draft");
    try {
      const d = JSON.parse(raw);
      setForm((f) => ({ ...f, title: d.title || "", body: d.body || "", category: "fundraising", tags: "market signals" }));
      setShowForm(true);
    } catch { /* ignore a bad draft */ }
  }, []);

  const { data: myArticles = [], refetch } = useQuery({
    queryKey: ["myArticles"],
    queryFn: () => apiClient.get<any[]>("/articles/my"),
    staleTime: 60_000,
  });

  const resetForm = () => {
    setForm({ title: "", excerpt: "", body: "", category: "general", tags: "", is_native: true, url: "", is_featured: false });
    setEditArticle(null);
    setShowForm(false);
  };

  const startEdit = (a: any) => {
    setEditArticle(a);
    setForm({
      title: a.title || "",
      excerpt: a.excerpt || "",
      body: a.body || "",
      category: a.category || "general",
      tags: Array.isArray(a.tags) ? a.tags.join(", ") : (a.tags || ""),
      is_native: a.is_native ?? true,
      url: a.url || "",
      is_featured: a.is_featured ?? false,
    });
    setShowForm(true);
  };

  const submit = async () => {
    if (!form.title.trim()) { toast({ title: "Enter a title", variant: "destructive" }); return; }
    if (form.is_native && !form.body.trim()) { toast({ title: "Write the post body", variant: "destructive" }); return; }
    if (!form.is_native && !form.url.trim()) { toast({ title: "Enter the article URL", variant: "destructive" }); return; }

    setSubmitting(true);
    const payload = {
      title: form.title,
      excerpt: form.excerpt || undefined,
      body: form.body || undefined,
      category: form.category,
      tags: form.tags ? form.tags.split(",").map((t: string) => t.trim()).filter(Boolean) : [],
      is_native: form.is_native,
      url: form.is_native ? undefined : form.url,
      is_featured: form.is_featured,
    };

    try {
      if (editArticle) {
        await apiClient.patch(`/articles/${editArticle.id}`, payload);
        toast({ title: "Article updated" });
      } else {
        await apiClient.post("/articles", payload);
        toast({ title: "Article published", description: "Founders can now read it in Insights." });
      }
      refetch();
      queryClient.invalidateQueries({ queryKey: ["articles"] });
      resetForm();
    } catch (err: any) {
      toast({ title: "Failed", description: err.detail || err.message, variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  const deleteArticle = async (id: string) => {
    try {
      await apiClient.delete(`/articles/${id}`);
      toast({ title: "Article deleted" });
      refetch();
    } catch {
      toast({ title: "Delete failed", variant: "destructive" });
    }
  };

  return (
    <Card className="p-6 space-y-5">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">Founders read these in Insights.</p>
        {!showForm && (
          <Button size="sm" className="gap-2" onClick={() => setShowForm(true)}>
            <PenLine className="h-3.5 w-3.5" /> Write an article
          </Button>
        )}
      </div>

      {showForm && (
        <div className="space-y-4 p-4 rounded-lg border bg-muted/20">
          <div className="flex gap-2">
            <button aria-pressed={!!form.is_native}
              onClick={() => setForm({ ...form, is_native: true })}
              className={cn("flex-1 py-2 rounded-lg text-xs font-semibold border transition-all",
                form.is_native ? "bg-primary text-primary-foreground border-primary" : "bg-card hover:border-primary/40")}
            >
              Write it here
            </button>
            <button aria-pressed={!form.is_native}
              onClick={() => setForm({ ...form, is_native: false })}
              className={cn("flex-1 py-2 rounded-lg text-xs font-semibold border transition-all",
                !form.is_native ? "bg-primary text-primary-foreground border-primary" : "bg-card hover:border-primary/40")}
            >
              Link to one elsewhere
            </button>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="advisor-panel-title" className="text-xs font-semibold">Title</Label>
            <Input id="advisor-panel-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. The 5 things investors look for in a pitch deck" className="h-9" />
          </div>

          {!form.is_native && (
            <div className="space-y-1.5">
              <Label htmlFor="advisor-panel-article-url" className="text-xs font-semibold">Article address</Label>
              <Input id="advisor-panel-article-url" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://..." className="h-9" />
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="advisor-panel-summary-excerpt" className="text-xs font-semibold">Summary (optional)</Label>
            <Textarea id="advisor-panel-summary-excerpt" value={form.excerpt} onChange={(e) => setForm({ ...form, excerpt: e.target.value })} placeholder="One or two lines founders see in the list" rows={2} className="text-sm" />
          </div>

          {form.is_native && (
            <div className="space-y-1.5">
              <Label htmlFor="advisor-panel-post-body" className="text-xs font-semibold">Article</Label>
              <Textarea id="advisor-panel-post-body"
                value={form.body}
                onChange={(e) => setForm({ ...form, body: e.target.value })}
                placeholder=""
                rows={8}
                className="text-sm"
              />
              {form.body && (
                <p className="text-xs text-muted-foreground">
                  ~{Math.max(1, Math.round(form.body.split(" ").length / 200))} min read · {form.body.split(" ").length} words
                </p>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="advisor-panel-category" className="text-xs font-semibold">Category</Label>
              <select id="advisor-panel-category"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border text-sm bg-card"
              >
                {ARTICLE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c.charAt(0).toUpperCase() + c.slice(1)}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="advisor-panel-tags" className="text-xs font-semibold">Tags (separate with commas)</Label>
              <Input id="advisor-panel-tags" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="fundraising, pitch, vc" className="h-9 text-sm" />
            </div>
          </div>

          <div className="flex gap-3 justify-end">
            <Button variant="outline" size="sm" onClick={resetForm} disabled={submitting}>Cancel</Button>
            <Button size="sm" onClick={submit} disabled={submitting} className="gap-2">
              {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PenLine className="h-3.5 w-3.5" />}
              {editArticle ? "Update" : "Publish"}
            </Button>
          </div>
        </div>
      )}

      {/* Article list */}
      {(myArticles as any[]).length === 0 && !showForm ? (
        <div className="text-center py-8 text-muted-foreground">
          <BookOpen className="h-8 w-8 mx-auto mb-2 opacity-30" />
          <p className="text-sm">No articles yet.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {(myArticles as any[]).map((a: any) => (
            <div key={a.id} className="flex items-center justify-between gap-3 p-3 rounded-lg border bg-muted/20 hover:bg-muted/40 transition-colors">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold truncate">{a.title}</p>
                <div className="flex items-center gap-3 text-xs text-muted-foreground mt-0.5">
                  <span className="capitalize">{a.category}</span>
                  <span>{a.is_native ? "Article" : "Link"}</span>
                  <span className="flex items-center gap-0.5"><Eye className="h-3 w-3" />{a.views_count ?? 0}</span>
                  <span className="flex items-center gap-0.5"><Heart className="h-3 w-3" />{a.likes_count ?? 0}</span>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {!a.is_native && a.url && (
                  <Button aria-label="Open article" size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={() => openUrl(a.url)}>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Button>
                )}
                <Button aria-label="Edit article" size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={() => startEdit(a)}>
                  <PenLine className="h-3.5 w-3.5" />
                </Button>
                <Button aria-label="Delete article" size="sm" variant="ghost" className="h-7 w-7 p-0 text-red-500 hover:text-red-600" onClick={() => deleteArticle(a.id)}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}


function AdvisorProfileOptimizer({ advisor, refetchPanel }: { advisor: any; refetchPanel: () => void }) {
  const kesRate = useKesPerUsd();
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [photoUploading, setPhotoUploading] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState({
    full_name: "",
    bio: "",
    years_experience: 0,
    avatar_url: "",
    linkedin_url: "",
    portfolio_url: "",
    calendar_link: "",
    video_intro_url: "",
    key_win: "",
    advising_style: "",
    min_founder_score: 0,
    standard_usd: "",
    expertise: "",
    sector_focus: "",
    stage_focus: "",
    geography: "",
    notable_alumni: "",
    vetting_sweet_spot: "",
    vetting_experience: "",
    vetting_milestone: "",
    vetting_philosophy: "",
  });

  useEffect(() => {
    if (advisor) {
      setForm({
        full_name: advisor.full_name || "",
        bio: advisor.bio || "",
        years_experience: advisor.years_experience || 0,
        avatar_url: advisor.avatar_url || "",
        linkedin_url: advisor.linkedin_url || "",
        portfolio_url: advisor.portfolio_url || "",
        calendar_link: advisor.calendar_link || "",
        video_intro_url: advisor.extra_data?.video_intro_url || advisor.video_intro_url || "",
        key_win: advisor.key_win || "",
        advising_style: advisor.advising_style || "",
        min_founder_score: advisor.min_founder_score || 0,
        standard_usd: advisor.pricing?.standard_usd > 0 ? String(advisor.pricing.standard_usd) : "",
        expertise: Array.isArray(advisor.expertise) ? advisor.expertise.join(", ") : "",
        sector_focus: Array.isArray(advisor.sector_focus) ? advisor.sector_focus.join(", ") : "",
        stage_focus: Array.isArray(advisor.stage_focus) ? advisor.stage_focus.join(", ") : "",
        geography: Array.isArray(advisor.geography) ? advisor.geography.join(", ") : "",
        notable_alumni: Array.isArray(advisor.notable_alumni) ? advisor.notable_alumni.join(", ") : "",
        vetting_sweet_spot: advisor.vetting_sweet_spot || "",
        vetting_experience: advisor.vetting_experience || "",
        vetting_milestone: advisor.vetting_milestone || "",
        vetting_philosophy: advisor.vetting_philosophy || "",
      });
    }
  }, [advisor]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      toast({ title: "Only JPG, PNG, or WEBP allowed", variant: "destructive" }); return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast({ title: "Photo must be under 5 MB", variant: "destructive" }); return;
    }
    setPhotoUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await apiClient.upload<{ url: string }>("/advisor/panel/photo", fd);
      setForm(f => ({ ...f, avatar_url: res.url }));
      toast({ title: "Photo uploaded" });
    } catch (err: any) {
      toast({ title: "Upload failed", description: err.detail || err.message, variant: "destructive" });
    } finally {
      setPhotoUploading(false);
    }
  };

  const handleSave = async () => {
    setLoading(true);
    try {
      const payload = {
        ...form,
        video_intro_url: form.video_intro_url || null,
        expertise: form.expertise.split(",").map((s: string) => s.trim()).filter(Boolean),
        sector_focus: form.sector_focus.split(",").map((s: string) => s.trim()).filter(Boolean),
        stage_focus: form.stage_focus.split(",").map((s: string) => s.trim()).filter(Boolean),
        geography: form.geography.split(",").map((s: string) => s.trim()).filter(Boolean),
        notable_alumni: form.notable_alumni.split(",").map((s: string) => s.trim()).filter(Boolean),
      };

      await apiClient.put("/advisor/profile", payload);
      toast({ title: "Profile saved", description: "Founders see the changes now." });
      refetchPanel();
    } catch (err: any) {
      toast({ title: "Failed to save profile", description: err.detail || err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card className="p-6 space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="space-y-4">
          <h3 className="font-semibold text-sm border-b pb-1.5 text-muted-foreground">About you</h3>
          
          <div className="space-y-1.5">
            <Label htmlFor="advisor-panel-full-name" className="text-xs font-semibold">Full name</Label>
            <Input id="advisor-panel-full-name" value={form.full_name} onChange={e => setForm({...form, full_name: e.target.value})} className="h-9" />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="advisor-panel-profile-photo" className="text-xs font-semibold">Photo</Label>
            <div className="flex items-center gap-3">
              {form.avatar_url ? (
                <img src={form.avatar_url} alt="avatar" className="h-14 w-14 rounded-full object-cover border-2 border-primary/30 shrink-0" />
              ) : (
                <div className="h-14 w-14 rounded-full bg-muted border-2 border-dashed border-muted-foreground/30 flex items-center justify-center shrink-0">
                  <Upload className="h-5 w-5 text-muted-foreground/50" />
                </div>
              )}
              <div className="flex-1 space-y-1.5">
                <input ref={photoInputRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={handlePhotoUpload} className="hidden" />
                <Button type="button" variant="outline" size="sm" className="h-8 text-xs gap-1.5 w-full" onClick={() => photoInputRef.current?.click()} disabled={photoUploading}>
                  {photoUploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                  {photoUploading ? "Uploading…" : "Upload a photo"}
                </Button>
                <Input id="advisor-panel-profile-photo" value={form.avatar_url} onChange={e => setForm({...form, avatar_url: e.target.value})} placeholder="or paste an image address" className="h-8 text-xs" />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="advisor-panel-linkedin-profile-url" className="text-xs font-semibold">LinkedIn</Label>
              <Input id="advisor-panel-linkedin-profile-url" value={form.linkedin_url} onChange={e => setForm({...form, linkedin_url: e.target.value})} placeholder="https://linkedin.com/in/..." className="h-9" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="advisor-panel-portfolio-website" className="text-xs font-semibold">Website</Label>
              <Input id="advisor-panel-portfolio-website" value={form.portfolio_url} onChange={e => setForm({...form, portfolio_url: e.target.value})} placeholder="https://..." className="h-9" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="advisor-panel-calendly-calendar-link" className="text-xs font-semibold">Booking link</Label>
              <Input id="advisor-panel-calendly-calendar-link" value={form.calendar_link} onChange={e => setForm({...form, calendar_link: e.target.value})} placeholder="https://calendly.com/..." className="h-9" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="advisor-panel-years-of-experience" className="text-xs font-semibold">Years of experience</Label>
              <Input id="advisor-panel-years-of-experience" type="number" value={form.years_experience} onChange={e => setForm({...form, years_experience: parseInt(e.target.value) || 0})} className="h-9" />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="advisor-panel-video-intro-url" className="text-xs font-semibold flex items-center gap-1.5">
              Intro video link
              <span className="font-normal text-muted-foreground">(Loom, YouTube, Vimeo)</span>
            </Label>
            <Input id="advisor-panel-video-intro-url" value={form.video_intro_url} onChange={e => setForm({...form, video_intro_url: e.target.value})} placeholder="https://loom.com/share/..." className="h-9" />
            <p className="text-xs text-muted-foreground">60 to 90 seconds about who you help and how.</p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="advisor-panel-bio-pitch" className="text-xs font-semibold">About you (2 or 3 sentences)</Label>
            <Textarea id="advisor-panel-bio-pitch" value={form.bio} onChange={e => setForm({...form, bio: e.target.value})} rows={3} placeholder="What you've done, and who you've helped" className="text-sm" />
          </div>
        </div>

        <div className="space-y-4">
          <h3 className="font-semibold text-sm border-b pb-1.5 text-muted-foreground">What you help with</h3>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="advisor-panel-advising-style-philosophy" className="text-xs font-semibold">How you work</Label>
              <Input id="advisor-panel-advising-style-philosophy" value={form.advising_style} onChange={e => setForm({...form, advising_style: e.target.value})} placeholder="e.g. Written notes, then a call" className="h-9" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="advisor-panel-velvet-rope-filter" className="text-xs font-semibold">Lowest readiness score you accept</Label>
              <Input id="advisor-panel-velvet-rope-filter" type="number" value={form.min_founder_score} onChange={e => setForm({...form, min_founder_score: parseInt(e.target.value) || 0})} className="h-9" placeholder="e.g. 80" />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="advisor-panel-fee" className="text-xs font-semibold">Your fee for one review (US$)</Label>
            <Input id="advisor-panel-fee" type="number" inputMode="numeric" min={1} max={5000} value={form.standard_usd} onChange={e => setForm({...form, standard_usd: e.target.value})} placeholder="e.g. 50" className="h-10" />
            <p className="text-xs text-muted-foreground">
              {Number(form.standard_usd) > 0 ? `Founders see KES ${Math.round(Number(form.standard_usd) * kesRate).toLocaleString()} for a 7-day review; 1.5 times that in 3 days, 2.5 times in 24 hours.` : "Founders can't ask you for a review until you set a fee."}
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="advisor-panel-key-operational-win" className="text-xs font-semibold">Your biggest win</Label>
            <Input id="advisor-panel-key-operational-win" value={form.key_win} onChange={e => setForm({...form, key_win: e.target.value})} placeholder="e.g. Guided SaaS startup to $12M exit or Ex-YCombinator Partner" className="h-9" />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="advisor-panel-expertise-tag-areas" className="text-xs font-semibold">Expertise (separate with commas)</Label>
            <Input id="advisor-panel-expertise-tag-areas" value={form.expertise} onChange={e => setForm({...form, expertise: e.target.value})} placeholder="e.g., Pitch Decks, Financial Modeling, GTM" className="h-9" />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="advisor-panel-deep-sector-focus" className="text-xs font-semibold">Sectors (separate with commas)</Label>
            <Input id="advisor-panel-deep-sector-focus" value={form.sector_focus} onChange={e => setForm({...form, sector_focus: e.target.value})} placeholder="e.g., fintech, B2B SaaS, agtech" className="h-9" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="advisor-panel-startup-stage-focus" className="text-xs font-semibold">Stages</Label>
              <Input id="advisor-panel-startup-stage-focus" value={form.stage_focus} onChange={e => setForm({...form, stage_focus: e.target.value})} placeholder="e.g., pre-seed, seed" className="h-9" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="advisor-panel-geographies-covered" className="text-xs font-semibold">Countries or regions</Label>
              <Input id="advisor-panel-geographies-covered" value={form.geography} onChange={e => setForm({...form, geography: e.target.value})} placeholder="e.g., East Africa, West Africa" className="h-9" />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="advisor-panel-notable-alumni-networks" className="text-xs font-semibold">Companies and programmes you've been part of</Label>
            <Input id="advisor-panel-notable-alumni-networks" value={form.notable_alumni} onChange={e => setForm({...form, notable_alumni: e.target.value})} placeholder="e.g., Paystack, Y Combinator, Techstars" className="h-9" />
          </div>
        </div>
      </div>

      <div className="space-y-4 pt-4 border-t">
        <h3 className="font-semibold text-sm">Questions founders read before choosing</h3>
        
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="space-y-1.5">
            <Label htmlFor="advisor-panel-what-is-your-sweet-spot-when" className="text-xs font-semibold">When are you most useful to an early-stage founder?</Label>
            <Textarea id="advisor-panel-what-is-your-sweet-spot-when" value={form.vetting_sweet_spot} onChange={e => setForm({...form, vetting_sweet_spot: e.target.value})} rows={3} placeholder="Explain exactly when and how you can add the most value to a seed startup..." className="text-sm" />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="advisor-panel-which-sectors-industries-do-" className="text-xs font-semibold">Which sectors have you worked in yourself?</Label>
            <Textarea id="advisor-panel-which-sectors-industries-do-" value={form.vetting_experience} onChange={e => setForm({...form, vetting_experience: e.target.value})} rows={3} placeholder="Highlight companies you've founded, worked at, or exited in specific sectors..." className="text-sm" />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="advisor-panel-can-you-describe-a-key-miles" className="text-xs font-semibold">What did you recently help an early-stage startup achieve?</Label>
            <Textarea id="advisor-panel-can-you-describe-a-key-miles" value={form.vetting_milestone} onChange={e => setForm({...form, vetting_milestone: e.target.value})} rows={3} placeholder="e.g., Helped an AgriTech startup build their MVP, or structure their financial model to raise $500k in 3 months..." className="text-sm" />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="advisor-panel-what-is-your-typical-turnaro" className="text-xs font-semibold">How quickly do you reply, and how do you work?</Label>
            <Textarea id="advisor-panel-what-is-your-typical-turnaro" value={form.vetting_philosophy} onChange={e => setForm({...form, vetting_philosophy: e.target.value})} rows={3} placeholder="How do you work? Direct Slack feedback, Loom screen recordings, or deep collaborative work?" className="text-sm" />
          </div>
        </div>
      </div>

      <div className="flex justify-end pt-4 border-t">
        <Button onClick={handleSave} disabled={loading} className="gap-2">
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle className="h-4 w-4" />}
          Save profile
        </Button>
      </div>
    </Card>
  );
}

