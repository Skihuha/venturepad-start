import { useState, useRef, useEffect } from "react";
import { dataroomUrl } from "@/lib/auth-redirect";
import { useSearchParams } from "react-router-dom";
import {
  UserCheck, Star, Briefcase, Search, ArrowRight, Send,
  Loader2, CheckCircle, Award, MessageSquare, Paperclip,
  FileText, ChevronLeft, Clock, Database, Globe, Upload,
  Video, Mic, Link2, Eye, Package, ThumbsUp, Share2,
  Zap, Timer, AlertCircle, RotateCcw, Linkedin, Calendar, Lock, Sparkles, CreditCard, Smartphone,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const SERVICE_TYPES = [
  "Pitch Deck Review",
  "Financial Model Review",
  "Go-To-Market Strategy",
  "Fundraising Readiness",
  "Investor Targeting",
  "Due Diligence Prep",
  "Quick Feedback",
];

const STATUS_COLORS: Record<string, string> = {
  review_pending: "bg-gray-100 text-gray-700 border-gray-200",
  review_accepted: "bg-brand-100 text-brand-800 border-brand-200 font-semibold animate-pulse",
  pending: "bg-brand-100 text-brand-700 border-brand-200",
  accepted: "bg-blue-100 text-blue-700 border-blue-200",
  in_progress: "bg-purple-100 text-purple-700 border-purple-200",
  revision_requested: "bg-orange-100 text-orange-700 border-orange-200",
  delivered: "bg-emerald-100 text-emerald-700 border-emerald-200",
  completed: "bg-green-100 text-green-700 border-green-200",
  declined: "bg-red-100 text-red-700 border-red-200",
};

const TIERS = [
  {
    value: "standard",
    label: "Standard",
    days: "7 days",
    multiplier: "1×",
    icon: Timer,
    desc: "Full deep-dive review",
    color: "border-border",
    activeColor: "border-primary bg-primary/5",
  },
  {
    value: "fast",
    label: "Fast",
    days: "3 days",
    multiplier: "1.5×",
    icon: Zap,
    desc: "Priority queue",
    color: "border-border",
    activeColor: "border-orange-400 bg-orange-50 dark:bg-orange-950/20",
  },
  {
    value: "express",
    label: "Express",
    days: "24 hrs",
    multiplier: "2.5×",
    icon: AlertCircle,
    desc: "Same-day turnaround",
    color: "border-border",
    activeColor: "border-red-400 bg-red-50 dark:bg-red-950/20",
  },
];

const AVAIL_BADGE: Record<string, { label: string; color: string }> = {
  available: { label: "Available", color: "bg-green-100 text-green-700 dark:bg-green-950/30 dark:text-green-400" },
  busy: { label: "Busy", color: "bg-brand-100 text-brand-700 dark:bg-brand-950/30 dark:text-brand-400" },
  accepting_express_only: { label: "Express Only", color: "bg-orange-100 text-orange-700 dark:bg-orange-950/30 dark:text-orange-400" },
  on_leave: { label: "On Leave", color: "bg-red-100 text-red-700 dark:bg-red-950/30 dark:text-red-400" },
};

// ── Deliverable card (founder view) ──────────────────────────────────────────

function DeliverableViewer({ d, jobId, onAccepted }: { d: any; jobId: string; onAccepted: () => void }) {
  const { toast } = useToast();
  const [revNotes, setRevNotes] = useState("");
  const [showRevForm, setShowRevForm] = useState(false);
  const [loading, setLoading] = useState(false);

  const url = d.loom_url || d.video_url || d.voice_url || d.file_url;

  const accept = async () => {
    setLoading(true);
    try {
      await apiClient.patch(`/advisor/jobs/${jobId}/deliverables/${d.id}/accept`, {});
      toast({ title: "Deliverable accepted ✅", description: "Payment will be processed." });
      onAccepted();
    } catch (err: any) {
      toast({ title: "Failed", description: err.detail || err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const requestRevision = async () => {
    if (!revNotes.trim()) { toast({ title: "Add revision notes", variant: "destructive" }); return; }
    setLoading(true);
    try {
      await apiClient.patch(`/advisor/jobs/${jobId}/deliverables/${d.id}/revision`, { notes: revNotes });
      toast({ title: "Revision requested", description: "The advisor has been notified." });
      setShowRevForm(false);
      onAccepted();
    } catch (err: any) {
      toast({ title: "Failed", description: err.detail || err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const typeIcon = d.deliverable_type === "loom_video" || d.deliverable_type === "video_file" ? Video
    : d.deliverable_type === "voice_note" ? Mic
    : d.deliverable_type === "link" ? Link2
    : FileText;
  const IconComp = typeIcon;

  return (
    <div className="p-4 rounded-[8px] border bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800 space-y-3">
      <div className="flex items-center gap-2">
        <Package className="h-4 w-4 text-emerald-600" />
        <p className="font-semibold text-sm flex-1">Deliverable Ready</p>
        <span className={cn("text-[10px] font-bold uppercase px-2 py-0.5 rounded-full",
          d.status === "accepted" ? "bg-green-100 text-green-700" : "bg-emerald-100 text-emerald-700"
        )}>{d.status}</span>
      </div>
      {d.title && <p className="font-semibold text-sm">{d.title}</p>}
      {d.description && <p className="text-xs text-muted-foreground">{d.description}</p>}

      {url && (
        <Button variant="outline" size="sm" className="gap-2 w-full" onClick={() => window.open(url, "_blank")}>
          <Eye className="h-3.5 w-3.5" /> <IconComp className="h-3.5 w-3.5" /> View Deliverable
        </Button>
      )}

      {d.status === "submitted" && (
        <div className="space-y-2 pt-2 border-t">
          {!showRevForm ? (
            <div className="flex gap-2">
              <Button size="sm" className="flex-1 gap-1.5 text-xs" onClick={accept} disabled={loading}>
                {loading ? <Loader2 className="h-3 w-3 animate-spin" /> : <ThumbsUp className="h-3 w-3" />}
                Accept
              </Button>
              <Button size="sm" variant="outline" className="flex-1 gap-1.5 text-xs text-orange-600" onClick={() => setShowRevForm(true)}>
                <RotateCcw className="h-3 w-3" /> Request Revision
              </Button>
            </div>
          ) : (
            <div className="space-y-2">
              <Textarea
                placeholder="Describe what needs to be changed..."
                rows={2}
                value={revNotes}
                onChange={(e) => setRevNotes(e.target.value)}
                className="text-xs"
              />
              <div className="flex gap-2">
                <Button size="sm" className="flex-1 text-xs" onClick={requestRevision} disabled={loading}>
                  {loading ? <Loader2 className="h-3 w-3 animate-spin" /> : "Send Revision Request"}
                </Button>
                <Button size="sm" variant="outline" className="text-xs" onClick={() => setShowRevForm(false)}>Cancel</Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Review form ───────────────────────────────────────────────────────────────

function ReviewForm({ jobId, onSubmitted }: { jobId: string; onSubmitted: () => void }) {
  const { toast } = useToast();
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    if (rating === 0) { toast({ title: "Select a star rating", variant: "destructive" }); return; }
    setLoading(true);
    try {
      await apiClient.post("/advisor/reviews", { request_id: jobId, rating, review_text: text || null });
      toast({ title: "Review submitted ✅", description: "Thank you for your feedback!" });
      onSubmitted();
    } catch (err: any) {
      toast({ title: "Failed", description: err.detail || err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card className="p-4 border-brand-200 dark:border-brand-800 bg-brand-50/30 dark:bg-brand-950/20 space-y-3">
      <p className="font-semibold text-sm flex items-center gap-2">
        <Star className="h-4 w-4 text-brand-500" /> Rate this delivery
      </p>
      <div className="flex gap-1">
        {[1, 2, 3, 4, 5].map((s) => (
          <button
            key={s}
            onMouseEnter={() => setHover(s)}
            onMouseLeave={() => setHover(0)}
            onClick={() => setRating(s)}
            className="transition-transform hover:scale-110"
          >
            <Star className={cn(
              "h-7 w-7 transition-colors",
              (hover || rating) >= s ? "fill-brand-400 text-brand-400" : "text-muted-foreground/30"
            )} />
          </button>
        ))}
      </div>
      <Textarea
        placeholder="Share your experience (optional)..."
        rows={2}
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="text-sm"
      />
      <Button size="sm" className="gap-2" onClick={submit} disabled={loading || rating === 0}>
        {loading ? <Loader2 className="h-3 w-3 animate-spin" /> : <ThumbsUp className="h-3 w-3" />}
        Submit Review
      </Button>
    </Card>
  );
}

// ── Data Room panel for a job ─────────────────────────────────────────────────

function DataRoomJobPanel({ job, onUpdated }: { job: any; onUpdated: () => void }) {
  const { toast } = useToast();
  const [showVaultPicker, setShowVaultPicker] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [sharing, setSharing] = useState(false);

  const { data: vaultFiles = [] } = useQuery({
    queryKey: ["vaultFiles"],
    queryFn: () => apiClient.get<any[]>("/vault/files"),
    staleTime: 60_000,
  });

  const handleShare = async () => {
    if (!selectedIds.length) return;
    setSharing(true);
    try {
      const res = await apiClient.post<any>(`/advisor/jobs/${job.id}/share-vault`, {
        vault_file_ids: selectedIds,
      });
      toast({ title: `${res.files_shared} file(s) added to data room` });
      setShowVaultPicker(false);
      setSelectedIds([]);
      onUpdated();
    } catch (err: any) {
      toast({ variant: "destructive", title: "Failed to share files", description: err?.detail });
    } finally {
      setSharing(false);
    }
  };

  return (
    <Card className="p-4 border-primary/20 bg-primary/[0.02]">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
            <Database className="h-4 w-4 text-primary" />
          </div>
          <div>
            <p className="text-sm font-semibold">Advisor Data Room</p>
            {job.dataroom_token ? (
              <p className="text-xs text-muted-foreground">
                {job.dataroom_file_ids?.length || 0} document(s) shared · advisor can view at any time
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">No documents shared yet</p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {job.dataroom_token && (
            <a href={dataroomUrl(job.dataroom_token)} target="_blank" rel="noreferrer">
              <Button size="sm" variant="outline" className="gap-1.5 text-xs">
                <Eye className="h-3 w-3" /> Preview as Advisor
              </Button>
            </a>
          )}
          <Button size="sm" className="gap-1.5 text-xs" onClick={() => setShowVaultPicker(v => !v)}>
            <Upload className="h-3 w-3" /> Share from Vault
          </Button>
        </div>
      </div>

      {showVaultPicker && (
        <div className="mt-3 pt-3 border-t border-border/40 space-y-2">
          <p className="text-xs text-muted-foreground">Select files to add to this advisor's data room:</p>
          <div className="max-h-36 overflow-y-auto space-y-1 p-2 bg-muted/30 rounded-lg border border-dashed">
            {(vaultFiles as any[]).length === 0 ? (
              <p className="text-[10px] text-muted-foreground text-center py-3">
                No files in vault. <a href="/project" className="underline">Upload documents →</a>
              </p>
            ) : (
              (vaultFiles as any[]).map((f: any) => (
                <label key={f.id} className="flex items-center gap-2 text-xs cursor-pointer p-1 hover:bg-white/40 rounded">
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(f.id)}
                    onChange={e => setSelectedIds(prev => e.target.checked ? [...prev, f.id] : prev.filter(x => x !== f.id))}
                    className="h-3.5 w-3.5"
                  />
                  <span className="truncate font-medium">{f.display_name || f.filename}</span>
                  {f.section && f.section !== "other" && (
                    <span className="text-[9px] text-muted-foreground/60 flex-shrink-0">· {f.section}</span>
                  )}
                </label>
              ))
            )}
          </div>
          <div className="flex gap-2">
            <Button size="sm" onClick={handleShare} disabled={sharing || !selectedIds.length} className="gap-1.5">
              {sharing ? <Loader2 className="h-3 w-3 animate-spin" /> : <Share2 className="h-3 w-3" />}
              {job.dataroom_token ? "Add to Data Room" : "Create Data Room Link"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => { setShowVaultPicker(false); setSelectedIds([]); }}>Cancel</Button>
          </div>
        </div>
      )}
    </Card>
  );
}

// ── Workspace (founder side) ──────────────────────────────────────────────────

function JobWorkspace({ job, allAdvisors, onBack, refetchJobs }: {
  job: any; allAdvisors: any[]; onBack: () => void; refetchJobs: () => void;
}) {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();

  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [reviewDone, setReviewDone] = useState(false);

  const advisorName = allAdvisors.find((a: any) => a.id === job.advisor_id)?.full_name || "Advisor";

  // Live messages
  const { data: messages = [], refetch: refetchMessages } = useQuery({
    queryKey: ["jobMessages", job.id],
    queryFn: () => apiClient.get<any[]>(`/advisor/jobs/${job.id}/messages`),
    staleTime: 5_000,
    refetchInterval: 15_000,
  });

  // Deliverables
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
      const res = await apiClient.upload<any>("/advisor/upload", fd);
      await apiClient.post(`/advisor/jobs/${job.id}/messages`, {
        content: `📎 Shared: ${file.name}`,
        file_url: res.file_url,
        message_type: "file",
      });
      refetchMessages();
      toast({ title: "File shared ✅" });
    } catch {
      toast({ title: "Upload failed", variant: "destructive" });
    } finally {
      setChatLoading(false);
      if (e.target) e.target.value = "";
    }
  };

  const pendingDeliverables = deliverables.filter((d: any) => d.status === "submitted");
  const acceptedDeliverables = deliverables.filter((d: any) => d.status === "accepted");
  const showReviewForm = job.status === "completed" && !reviewDone;

  return (
    <div className="max-w-5xl mx-auto w-full space-y-4 animate-fade-in py-4 pb-12">
      {/* Back */}
      <button onClick={onBack} className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors">
        <ChevronLeft className="h-4 w-4" /> Back to Advisors
      </button>

      {/* Header */}
      <div className="bg-card border rounded-[8px] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="font-sans font-bold text-xl">{job.service_type || "Review Request"}</h2>
          <div className="flex items-center gap-2 mt-1 flex-wrap">
            <p className="text-muted-foreground text-sm">
              With <span className="font-semibold text-foreground">{advisorName}</span>
            </p>
            {job.turnaround_tier && job.turnaround_tier !== "standard" && (
              <span className={cn(
                "text-[10px] font-bold px-2 py-0.5 rounded-full",
                job.turnaround_tier === "express" ? "bg-red-100 text-red-700" : "bg-orange-100 text-orange-700"
              )}>
                {job.turnaround_tier === "express" ? "⚡ Express" : "🚀 Fast Track"}
              </span>
            )}
            {job.deadline && (
              <span className="text-xs text-muted-foreground flex items-center gap-1">
                <Clock className="h-3 w-3" /> Due {new Date(job.deadline).toLocaleDateString()}
              </span>
            )}
          </div>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <span className={cn(
            "inline-flex items-center px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider border",
            STATUS_COLORS[job.status] || "bg-muted text-muted-foreground border-border"
          )}>
            {job.status?.replace(/_/g, " ") || "Pending"}
          </span>
          <p className="text-sm font-bold text-primary">${job.price_usd?.toFixed(0)}</p>
        </div>
      </div>

      {/* Brief */}
      {job.description && (
        <Card className="p-4 bg-muted/30">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1">Your Brief</p>
          <p className="text-sm leading-relaxed">{job.description}</p>
        </Card>
      )}

      {/* ── Data Room for this job ──────────────────────────────────────── */}
      <DataRoomJobPanel job={job} onUpdated={refetchJobs} />

      {/* Deliverables (pending review) */}
      {pendingDeliverables.map((d: any) => (
        <DeliverableViewer
          key={d.id}
          d={d}
          jobId={job.id}
          onAccepted={() => { refetchDeliverables(); refetchJobs(); queryClient.invalidateQueries({ queryKey: ["myAdvisorJobs"] }); }}
        />
      ))}

      {/* Accepted deliverables */}
      {acceptedDeliverables.length > 0 && (
        <Card className="p-4 space-y-3">
          <p className="text-xs font-bold uppercase tracking-wide text-green-600 flex items-center gap-1.5">
            <CheckCircle className="h-3 w-3" /> Accepted Work
          </p>
          {acceptedDeliverables.map((d: any) => (
            <DeliverableViewer key={d.id} d={d} jobId={job.id} onAccepted={() => {}} />
          ))}
        </Card>
      )}

      {/* Review form */}
      {showReviewForm && <ReviewForm jobId={job.id} onSubmitted={() => setReviewDone(true)} />}

      {/* Chat */}
      <Card className="flex flex-col h-[55vh]">
        <div className="px-4 py-3 border-b flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-primary" />
          <p className="font-semibold text-sm">Workspace Chat</p>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {messages.length === 0 && (
            <div className="h-full flex flex-col items-center justify-center text-center text-muted-foreground">
              <MessageSquare className="h-10 w-10 mb-3 opacity-30" />
              <p className="text-sm font-medium">No messages yet</p>
              <p className="text-xs mt-1">Send a message or share documents with your advisor</p>
            </div>
          )}
          {messages.map((m: any, i: number) => (
            <div key={m.id || i} className={`flex ${m.role === "founder" ? "justify-end" : "justify-start"}`}>
              <div className={cn(
                "max-w-[75%] rounded-[8px] p-3.5 text-sm",
                m.role === "founder"
                  ? "bg-primary text-primary-foreground rounded-br-sm"
                  : "bg-muted border rounded-bl-sm"
              )}>
                {m.role !== "founder" && (
                  <p className="text-[10px] font-bold text-primary mb-1 uppercase tracking-wide">{advisorName}</p>
                )}
                <p className="whitespace-pre-wrap">{m.content}</p>
                {m.file_url && (
                  <div
                    className="mt-2 p-2.5 bg-black/10 dark:bg-white/10 rounded-lg flex items-center gap-2 cursor-pointer hover:opacity-80"
                    onClick={() => window.open(m.file_url, "_blank")}
                  >
                    <FileText className="h-4 w-4 shrink-0" />
                    <span className="text-xs font-medium truncate">View attachment</span>
                  </div>
                )}
                <p className={cn("text-[10px] mt-1.5 opacity-60", m.role === "founder" ? "text-right" : "text-left")}>
                  {m.timestamp || ""}
                </p>
              </div>
            </div>
          ))}
          {chatLoading && (
            <div className="flex justify-end">
              <div className="bg-primary/20 rounded-[8px] px-4 py-3">
                <Loader2 className="h-4 w-4 animate-spin" />
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        <div className="border-t p-3 flex gap-2">
          {job.status === "completed" ? (
             <div className="w-full text-center p-2 text-sm text-muted-foreground bg-muted/30 rounded-md border border-dashed flex items-center justify-center">
                <AlertCircle className="h-4 w-4 mr-2" />
                This job is completed. Chat is permanently locked.
             </div>
          ) : (
             <>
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
                 title="Share a document"
               >
                 <Paperclip className="h-4 w-4" />
               </Button>
               <Input
                 value={chatInput}
                 onChange={(e) => setChatInput(e.target.value)}
                 onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && sendMessage()}
                 placeholder="Message your advisor..."
                 className="h-10 flex-1"
                 disabled={chatLoading}
               />
               <Button
                 size="icon" className="h-10 w-10 shrink-0"
                 onClick={sendMessage}
                 disabled={chatLoading || !chatInput.trim()}
               >
                 <Send className="h-4 w-4" />
               </Button>
             </>
          )}
        </div>
      </Card>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function AdvisorsPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [searchParams, setSearchParams] = useSearchParams();

  // Handle Paystack payment return
  useEffect(() => {
    const paymentRef = searchParams.get("payment_ref");
    if (!paymentRef) return;

    // Remove from URL immediately
    setSearchParams((p) => { p.delete("payment_ref"); return p; }, { replace: true });

    // Verify payment status
    apiClient.get<any>(`/advisor/pay/status?reference=${paymentRef}`)
      .then((res) => {
        if (res.status === "held" || res.status === "transferred") {
          toast({
            title: "Payment confirmed ✅",
            description: `$${res.amount_usd} received. Your advisor has been notified.`,
          });
        } else {
          toast({
            title: "Payment pending",
            description: "Your payment is being processed. You'll be notified when confirmed.",
          });
        }
        queryClient.invalidateQueries({ queryKey: ["myAdvisorJobs"] });
      })
      .catch(() => {
        toast({ title: "Could not verify payment", description: "Please check your requests." });
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Browse state
  const [search, setSearch] = useState(() => searchParams.get("q") ?? ""); // ?q=lawyer from the Deal Interrogator
  const [viewingAdvisor, setViewingAdvisor] = useState<any>(null);
  const { data: viewingAdvisorReviews = [] } = useQuery({
    queryKey: ["advisorReviews", viewingAdvisor?.id],
    queryFn: () => apiClient.get<any[]>(`/advisor/advisors/${viewingAdvisor.id}/reviews`),
    enabled: !!viewingAdvisor?.id,
  });
  const [lockedAdvisor, setLockedAdvisor] = useState<any>(null);
  const [requestModal, setRequestModal] = useState<any>(null);
  const [serviceType, setServiceType] = useState(SERVICE_TYPES[0]);
  const [description, setDescription] = useState("");
  const [hardestObjection, setHardestObjection] = useState("");
  const [targetSlide, setTargetSlide] = useState("");
  const [selectedPackage, setSelectedPackage] = useState<any>(null);
  const [deckLink, setDeckLink] = useState("");
  const [docSource, setDocSource] = useState<"vault" | "upload" | "none">("none");
  const [selectedVaultIds, setSelectedVaultIds] = useState<string[]>([]);
  const [tier, setTier] = useState("standard");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Workspace
  const [activeJob, setActiveJob] = useState<any>(null);

  // ── Queries ────────────────────────────────────────────────────────────────
  const { data: rawData, isLoading } = useQuery({
    queryKey: ["advisorDirectory"],
    queryFn: () => apiClient.get<any>("/advisor/directory"),
    staleTime: 5 * 60_000,   // matches prefetch TTL — avoids re-fetch on mount
    retry: 1,
  });

  const { data: vaultFiles = [] } = useQuery({
    queryKey: ["vaultFiles"],
    queryFn: () => apiClient.get<any[]>("/vault/files"),
    staleTime: 60_000,
  });

  const { data: readinessData } = useQuery({
    queryKey: ["readiness"],
    queryFn: () => apiClient.get<any>("/dashboard/readiness"),
    staleTime: 60_000,
  });
  const founderScore = readinessData?.overall || 0;

  const { data: jobsData, refetch: refetchJobs } = useQuery({
    queryKey: ["myAdvisorJobs"],
    queryFn: () => apiClient.get<any[]>("/advisor/jobs"),
    staleTime: 30_000,
    retry: 1,
    // Poll every 10s while any job is awaiting advisor action (review_pending / review_accepted)
    refetchInterval: (query) => {
      const jobs = query.state.data as any[] | undefined;
      const hasPending = jobs?.some((j: any) => ["review_pending", "review_accepted"].includes(j.status));
      return hasPending ? 10_000 : false;
    },
  });

  // Notify founder when advisor accepts (review_pending → review_accepted)
  const prevJobStatuses = useRef<Record<string, string>>({});
  useEffect(() => {
    if (!jobsData) return;
    (jobsData as any[]).forEach((job: any) => {
      const prev = prevJobStatuses.current[job.id];
      if (prev === "review_pending" && job.status === "review_accepted") {
        toast({
          title: "🎉 Advisor Accepted Your Request!",
          description: `${job.service_type || "Your request"} has been approved. Pay to activate your workspace.`,
        });
      }
      prevJobStatuses.current[job.id] = job.status;
    });
  }, [jobsData]);

  const allAdvisors: any[] = rawData?.advisors || [];
  const jobs: any[] = jobsData || [];

  const sorted = [...allAdvisors].sort((a, b) => {
    if (a.availability_status === "on_leave" && b.availability_status !== "on_leave") return 1;
    if (b.availability_status === "on_leave" && a.availability_status !== "on_leave") return -1;
    if (b.verified !== a.verified) return b.verified ? 1 : -1;
    return (b.avg_rating || b.rating || 0) - (a.avg_rating || a.rating || 0);
  });

  const filtered = sorted.filter((a) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      a.full_name?.toLowerCase().includes(q) ||
      a.bio?.toLowerCase().includes(q) ||
      a.expertise?.some((e: string) => e.toLowerCase().includes(q)) ||
      a.geography?.some?.((g: string) => g.toLowerCase().includes(q)) ||
      a.sector_focus?.some?.((s: string) => s.toLowerCase().includes(q))
    );
  });

  // ── Payment state ──────────────────────────────────────────────────────────
  const [paymentJob, setPaymentJob] = useState<any>(null);
  const [initializingPayment, setInitializingPayment] = useState(false);
  const [payMethod, setPayMethod] = useState<"card" | "mpesa" | "credits" | "sandbox">("card");
  const [mpesaPhone, setMpesaPhone] = useState("");
  const [mpesaLoading, setMpesaLoading] = useState(false);
  const [creditsLoading, setCreditsLoading] = useState(false);
  const [sandboxLoading, setSandboxLoading] = useState(false);

  const handlePayMpesa = async () => {
    if (!paymentJob || !mpesaPhone) return;
    setMpesaLoading(true);
    try {
      const res = await apiClient.post<any>(`/advisor/jobs/${paymentJob.id}/pay/mpesa`, {
        phone_number: mpesaPhone,
      });
      if (res.status === "pending") {
        toast({
          title: "STK Push Initiated 📲",
          description: "Please check your phone and enter your Safaricom PIN to complete direct payment.",
        });
        setPaymentJob(null);
        setMpesaPhone("");
        refetchJobs();
      }
    } catch (err: any) {
      toast({ title: "M-Pesa payment failed", description: err.detail || err.message, variant: "destructive" });
    } finally {
      setMpesaLoading(false);
    }
  };

  const handlePayCredits = async () => {
    if (!paymentJob) return;
    setCreditsLoading(true);
    try {
      await apiClient.post<any>(`/advisor/jobs/${paymentJob.id}/pay/credits`, {});
      toast({
        title: "Paid with Credits ✅",
        description: "50 VenturePad Credits applied. Workspace unlocked.",
      });
      const updatedJob = { ...paymentJob, status: "in_progress", payment_status: "held" };
      setPaymentJob(null);
      setActiveJob(updatedJob);
      refetchJobs();
    } catch (err: any) {
      toast({ title: "Credits payment failed", description: err.detail || err.message, variant: "destructive" });
    } finally {
      setCreditsLoading(false);
    }
  };

  const handlePaySandbox = async () => {
    if (!paymentJob) return;
    setSandboxLoading(true);
    try {
      await apiClient.post<any>(`/advisor/jobs/${paymentJob.id}/pay/sandbox`, {});
      toast({
        title: "Test Mode Activated ⚡",
        description: "Instant sandbox activation complete. Entering workspace...",
      });
      const updatedJob = { ...paymentJob, status: "in_progress", payment_status: "held" };
      setPaymentJob(null);
      setActiveJob(updatedJob);
      refetchJobs();
    } catch (err: any) {
      toast({ title: "Sandbox activation failed", description: err.detail || err.message, variant: "destructive" });
    } finally {
      setSandboxLoading(false);
    }
  };

  // ── Submit request ─────────────────────────────────────────────────────────
  const handleRequest = async () => {
    if (!description.trim()) {
      toast({ title: "Describe what you need", variant: "destructive" });
      return;
    }
    setIsSubmitting(true);
    try {
      const finalDescription = `**Hardest Objection:** ${hardestObjection || "None provided"}\n**Target Slide/Focus:** ${targetSlide || "General"}\n**Main Concern:** ${description}${deckLink ? `\n\n**Deck Link:** ${deckLink}` : ""}`;
      const finalServiceType = selectedPackage ? selectedPackage.name : serviceType;
      const finalPrice = selectedPackage ? selectedPackage.price_usd : (requestModal.review_price_usd || requestModal.pricing?.standard_usd || 0);

      const newJob = await apiClient.post<any>(
        `/advisor/jobs/${requestModal.id}`,
        {
          service_type: finalServiceType,
          description: finalDescription,
          price_usd: finalPrice,
          turnaround_tier: tier,
          vault_file_ids: selectedVaultIds,
        },
      );
      setRequestModal(null);
      setDescription("");
      setHardestObjection("");
      setTargetSlide("");
      setDeckLink("");
      setSelectedVaultIds([]);
      setDocSource("none");
      setTier("standard");

      // If there is a price, prompt for payment before entering workspace
      if ((newJob.price_usd || 0) > 0) {
        setPaymentJob(newJob);
      } else {
        toast({ title: "Request submitted ✅", description: "Your workspace has been created." });
        setActiveJob(newJob);
      }
      refetchJobs();
    } catch (err: any) {
      toast({ title: "Error", description: err.detail || err.message, variant: "destructive" });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePayNow = async () => {
    if (!paymentJob) return;
    setInitializingPayment(true);
    try {
      const res = await apiClient.post<any>(`/advisor/jobs/${paymentJob.id}/pay/initialize`, {});
      if (res.authorization_url) {
        // Redirect to Paystack checkout in same tab; they'll come back to /advisors
        window.location.href = res.authorization_url;
      } else {
        toast({ title: "Payment error", description: "No checkout URL returned", variant: "destructive" });
      }
    } catch (err: any) {
      toast({ title: "Payment failed", description: err.detail || err.message, variant: "destructive" });
    } finally {
      setInitializingPayment(false);
    }
  };

  // Compute price preview
  const basePrice = selectedPackage ? selectedPackage.price_usd : (requestModal?.review_price_usd || requestModal?.pricing?.standard_usd || 0);
  const tierMultiplier = tier === "express" ? 2.5 : tier === "fast" ? 1.5 : 1.0;
  const estimatedPrice = Math.round(basePrice * tierMultiplier);

  // Workspace view
  if (activeJob) {
    return (
      <JobWorkspace
        job={activeJob}
        allAdvisors={allAdvisors}
        onBack={() => { setActiveJob(null); refetchJobs(); }}
        refetchJobs={refetchJobs}
      />
    );
  }

  return (
    <div className="max-w-5xl mx-auto w-full space-y-6 animate-fade-in py-4 pb-12">

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3 mb-1">
            <div className="h-10 w-10 rounded-[8px] bg-primary/10 flex items-center justify-center">
              <UserCheck className="h-5 w-5 text-primary" />
            </div>
            <h1 className="font-sans text-3xl font-bold">Expert Advisors</h1>
          </div>
          <p className="text-muted-foreground">Human experts who review your work, challenge your thinking, and open doors.</p>
        </div>
        <Button variant="outline" onClick={() => (window.location.href = "/advisor/apply")} className="shrink-0 gap-2">
          Become an Advisor <ArrowRight className="h-4 w-4" />
        </Button>
      </div>

      <Tabs defaultValue="browse">
        <TabsList className="h-11">
          <TabsTrigger value="browse" className="gap-2 px-5">Browse Experts</TabsTrigger>
          <TabsTrigger value="requests" className="gap-2 px-5">
            My Requests
            {jobs.length > 0 && (
              <span className="h-5 w-5 rounded-full bg-primary text-primary-foreground text-[10px] font-bold flex items-center justify-center">
                {jobs.length}
              </span>
            )}
          </TabsTrigger>
        </TabsList>

        {/* ── Browse tab ── */}
        <TabsContent value="browse" className="mt-6 space-y-5">
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by name, expertise, sector, geography..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-10 h-11"
            />
          </div>

          {!isLoading && (
            <p className="text-sm text-muted-foreground">
              {filtered.length} advisor{filtered.length !== 1 ? "s" : ""} available
              {search ? ` matching "${search}"` : ""}
            </p>
          )}

          {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {Array.from({ length: 6 }).map((_, i) => (
                <Card key={i} className="p-6 animate-pulse space-y-4">
                  <div className="flex items-center gap-3">
                    <div className="h-12 w-12 rounded-full bg-muted shrink-0" />
                    <div className="space-y-2 flex-1">
                      <div className="h-4 bg-muted rounded w-3/4" />
                      <div className="h-3 bg-muted rounded w-1/2" />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <div className="h-3 bg-muted rounded w-full" />
                    <div className="h-3 bg-muted rounded w-5/6" />
                    <div className="h-3 bg-muted rounded w-4/6" />
                  </div>
                  <div className="flex gap-2">
                    <div className="h-6 bg-muted rounded-full w-16" />
                    <div className="h-6 bg-muted rounded-full w-20" />
                    <div className="h-6 bg-muted rounded-full w-14" />
                  </div>
                  <div className="h-9 bg-muted rounded-lg" />
                </Card>
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <Card className="p-10 text-center">
              <UserCheck className="h-10 w-10 text-muted-foreground mx-auto mb-3 opacity-40" />
              <p className="text-muted-foreground">{search ? "No advisors match your search." : "No advisors available yet."}</p>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {filtered.map((adv: any, idx: number) => {
                const avail = AVAIL_BADGE[adv.availability_status] || AVAIL_BADGE.available;
                const rating = adv.avg_rating || adv.rating;
                const geoList = Array.isArray(adv.geography) ? adv.geography.join(", ") : adv.geography;
                const minScore = adv.min_founder_score || 0;
                const isLocked = founderScore < minScore;

                return (
                  <Card
                    key={adv.id}
                    onClick={() => {
                      if (isLocked) {
                        setLockedAdvisor(adv);
                      } else if (adv.availability_status !== "on_leave") {
                        setViewingAdvisor(adv);
                      }
                    }}
                    className={cn(
                      "p-6 flex flex-col h-full bg-card hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-sm cursor-pointer transition-all border",
                      idx === 0 && !search ? "border-primary/40 ring-1 ring-primary/20" : "border-border",
                      adv.availability_status === "on_leave" ? "opacity-60 cursor-not-allowed" : "",
                      isLocked ? "bg-muted/10 border-rose-500/20 hover:border-rose-500/40 transition-colors" : ""
                    )}
                  >
                    {idx === 0 && !search && (
                      <div className="flex items-center gap-1.5 text-[10px] font-bold text-primary uppercase tracking-widest mb-3">
                        <Award className="h-3 w-3" /> Top Ranked
                      </div>
                    )}

                    <div className="flex gap-4 items-start mb-4">
                      {adv.avatar_url ? (
                        <img src={adv.avatar_url} alt={adv.full_name} className="h-14 w-14 rounded-full object-cover shrink-0" />
                      ) : (
                        <div className={cn(
                          "h-14 w-14 rounded-full flex items-center justify-center text-lg font-black text-white shrink-0",
                          idx === 0 ? "bg-primary" : "bg-gradient-to-br from-zinc-400 to-zinc-600"
                        )}>
                          {adv.full_name?.split(" ").map((n: string) => n[0]).join("").slice(0, 2) || "?"}
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <h3 className="font-sans font-bold text-base leading-tight">{adv.full_name}</h3>
                        <div className="flex items-center gap-2 mt-1 flex-wrap">
                          {rating > 0 && (
                            <span className="flex items-center gap-1 text-brand-500 text-xs font-semibold">
                              <Star className="h-3 w-3 fill-brand-500" /> {rating.toFixed(1)}
                            </span>
                          )}
                          <span className="flex items-center gap-1 text-xs text-muted-foreground">
                            <Briefcase className="h-3 w-3" /> {adv.jobs_completed || 0} jobs (100%)
                          </span>
                          <span className="flex items-center gap-1 text-xs text-muted-foreground">
                            <Clock className="h-3 w-3" /> &lt; 2h SLA
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                          {adv.verified && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-green-600 dark:text-green-400">
                              <CheckCircle className="h-3 w-3" /> Verified
                            </span>
                          )}
                          <span className={cn("text-[10px] font-bold px-2 py-0.5 rounded-full", avail.color)}>
                            {avail.label}
                          </span>
                          {(adv.extra_data?.video_intro_url || adv.video_intro_url) && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-purple-600 dark:text-purple-400">
                              <Video className="h-3 w-3" /> Video Intro
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {(adv.expertise || adv.expertise_areas)?.length > 0 && (
                      <div className="flex flex-wrap gap-1 mb-3">
                        {adv.advising_style && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wide bg-rose-500/10 text-rose-600 dark:text-rose-400 mr-1">
                            {adv.advising_style}
                          </span>
                        )}
                        {(adv.expertise || adv.expertise_areas).slice(0, 3).map((ex: string) => (
                          <span key={ex} className="px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide bg-primary/10 text-primary">
                            {ex}
                          </span>
                        ))}
                      </div>
                    )}

                    {adv.key_win && (
                      <div className="mb-3 px-3 py-2 bg-brand-500/10 border border-brand-500/20 rounded-lg flex items-center gap-2">
                        <Award className="h-4 w-4 text-brand-500 shrink-0" />
                        <span className="text-xs font-bold text-brand-700 dark:text-brand-500">{adv.key_win}</span>
                      </div>
                    )}

                    <p className="text-xs text-muted-foreground flex-1 leading-relaxed line-clamp-3 mb-3 bg-muted/30 p-3 rounded-lg border italic">
                      "{adv.bio || "Experienced advisor helping founders grow."}"
                    </p>

                    {adv.notable_alumni?.length > 0 && (
                      <div className="mb-3 flex items-center gap-2 flex-wrap">
                        <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Notable Clients:</span>
                        <div className="flex gap-1.5 flex-wrap">
                          {adv.notable_alumni.map((a: string) => <span key={a} className="text-[10px] font-bold text-foreground px-1.5 py-0.5 bg-muted rounded">{a}</span>)}
                        </div>
                      </div>
                    )}

                    {geoList && (
                      <p className="text-[11px] text-muted-foreground mb-3 flex items-center gap-1">
                        <Globe className="h-3 w-3" /> {geoList}
                      </p>
                    )}

                    <div className="flex items-center justify-between pt-3 border-t mt-auto" onClick={e => e.stopPropagation()}>
                      <div>
                        <p className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wide">Average Price</p>
                        <p className="font-bold text-base">${adv.review_price_usd || "250"}</p>
                      </div>
                      
                      {isLocked ? (
                        <Button 
                          variant="outline" 
                          className="gap-2 text-xs border-rose-500/30 text-rose-500 bg-rose-500/5 hover:bg-rose-500/10 cursor-pointer"
                          onClick={(e) => {
                            e.stopPropagation();
                            setLockedAdvisor(adv);
                          }}
                        >
                          <AlertCircle className="h-3.5 w-3.5 animate-pulse" /> Unlock with Score ({minScore}+)
                        </Button>
                      ) : (
                        <Button
                          onClick={() => {
                            if (adv.availability_status !== "on_leave") {
                              setViewingAdvisor(adv);
                            }
                          }}
                          className="gap-2 shadow-sm font-bold"
                          disabled={adv.availability_status === "on_leave"}
                        >
                          Request Review
                        </Button>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        {/* ── My Requests tab ── */}
        <TabsContent value="requests" className="mt-6">
          {jobs.length === 0 ? (
            <Card className="p-12 text-center">
              <Briefcase className="h-10 w-10 text-muted-foreground mx-auto mb-3 opacity-30" />
              <h3 className="font-semibold text-base mb-1">No active requests</h3>
              <p className="text-muted-foreground text-sm">Browse experts and submit your work for review.</p>
            </Card>
          ) : (
            <div className="space-y-3">
              {jobs.map((job: any) => {
                const advisorName = allAdvisors.find((a: any) => a.id === job.advisor_id)?.full_name || "Advisor";
                const lastMsg = job.messages?.[job.messages.length - 1];
                const hasPendingDeliverable = job.deliverables?.some((d: any) => d.status === "submitted");
                return (
                  <Card
                    key={job.id}
                    onClick={() => {
                      if (job.status === "review_accepted") {
                        setPaymentJob(job);
                      } else if (job.status === "review_pending") {
                        toast({ title: "Review Pending", description: "Waiting for the advisor to accept your request." });
                      } else {
                        setActiveJob(job);
                      }
                    }}
                    className="p-5 cursor-pointer hover:border-primary/50 hover:shadow-sm transition-all group"
                  >
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div className="flex items-start gap-4">
                        <div className="h-11 w-11 rounded-[8px] bg-primary/10 flex items-center justify-center shrink-0 group-hover:bg-primary/20 transition-colors">
                          <MessageSquare className="h-5 w-5 text-primary" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap mb-1">
                            <h3 className="font-semibold text-base">{job.service_type || "Review Request"}</h3>
                            <span className={cn(
                              "px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide border",
                              STATUS_COLORS[job.status] || "bg-muted text-muted-foreground"
                            )}>
                              {job.status?.replace(/_/g, " ") || "Pending"}
                            </span>
                            {hasPendingDeliverable && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700 border border-emerald-200">
                                📦 Deliverable Ready
                              </span>
                            )}
                            {job.turnaround_tier && job.turnaround_tier !== "standard" && (
                              <span className={cn(
                                "text-[10px] font-bold px-2 py-0.5 rounded-full",
                                job.turnaround_tier === "express" ? "bg-red-100 text-red-700" : "bg-orange-100 text-orange-700"
                              )}>
                                {job.turnaround_tier === "express" ? "⚡" : "🚀"} {job.turnaround_tier}
                              </span>
                            )}
                          </div>
                          <p className="text-sm text-muted-foreground line-clamp-1">{job.description}</p>
                          <p className="text-xs text-muted-foreground mt-1.5 flex items-center gap-1.5">
                            <UserCheck className="h-3 w-3" /> {advisorName}
                            {lastMsg && <><span>·</span><Clock className="h-3 w-3" /><span>{lastMsg.timestamp || "Recently"}</span></>}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0" onClick={e => e.stopPropagation()}>
                        <p className="font-bold text-primary">${job.price_usd?.toFixed(0)}</p>
                        {job.status === "review_accepted" ? (
                          <Button 
                            className="bg-brand-500 hover:bg-brand-600 text-white font-bold animate-pulse" 
                            size="sm"
                            onClick={() => setPaymentJob(job)}
                          >
                            Pay & Activate →
                          </Button>
                        ) : job.status === "review_pending" ? (
                          <Button variant="outline" size="sm" disabled>Awaiting Approval</Button>
                        ) : (
                          <Button variant="secondary" size="sm" onClick={() => setActiveJob(job)}>Open Workspace →</Button>
                        )}
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* ── Request modal ── */}
      {/* ── Payment modal ── */}
      {paymentJob && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <Card className="max-w-md w-full p-6 shadow-none space-y-5">
            <div className="text-center">
              <div className="h-14 w-14 rounded-full bg-brand-500/10 flex items-center justify-center mx-auto mb-3">
                <CheckCircle className="h-7 w-7 text-brand-500" />
              </div>
              <h2 className="font-sans font-bold text-xl">Review Request Approved!</h2>
              <p className="text-muted-foreground text-sm mt-1">
                Your advisor is ready. Complete your payment to activate the workspace.
              </p>
            </div>
            
            <div className="bg-muted/40 rounded-[8px] p-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Service Type</span>
                <span className="font-medium">{paymentJob.service_type}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Turnaround</span>
                <span className="font-medium capitalize">{paymentJob.turnaround_tier}</span>
              </div>
              <div className="flex justify-between border-t pt-2 mt-2">
                <span className="font-semibold text-foreground">Total USD</span>
                <span className="font-bold text-primary text-base">${paymentJob.price_usd?.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>Equivalent KES (for M-Pesa)</span>
                <span className="font-semibold">{Math.round(paymentJob.price_usd * 130).toLocaleString()} KES</span>
              </div>
            </div>

            {/* Payment Method Selector */}
            <div className="space-y-4 pt-2">
              <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Choose Payment Gateway</Label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <Button 
                  type="button" 
                  variant={payMethod === "card" ? "default" : "outline"} 
                  className="h-10 text-[11px] gap-1.5 px-2" 
                  onClick={() => setPayMethod("card")}
                >
                  <CreditCard className="h-3.5 w-3.5 shrink-0" /> Card
                </Button>
                <Button 
                  type="button" 
                  variant={payMethod === "mpesa" ? "default" : "outline"} 
                  className="h-10 text-[11px] gap-1.5 px-2" 
                  onClick={() => setPayMethod("mpesa")}
                >
                  <Smartphone className="h-3.5 w-3.5 shrink-0" /> M-Pesa
                </Button>
                <Button 
                  type="button" 
                  variant={payMethod === "credits" ? "default" : "outline"} 
                  className="h-10 text-[11px] gap-1.5 px-2" 
                  onClick={() => setPayMethod("credits")}
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-brand-500" /> Credits
                </Button>
                <Button 
                  type="button" 
                  variant={payMethod === "sandbox" ? "default" : "outline"} 
                  className="h-10 text-[11px] gap-1.5 px-2 text-primary font-bold" 
                  onClick={() => setPayMethod("sandbox")}
                >
                  <Zap className="h-3.5 w-3.5 shrink-0 text-amber-500" /> Sandbox
                </Button>
              </div>

              {payMethod === "card" && (
                <Button
                  onClick={handlePayNow}
                  disabled={initializingPayment}
                  className="w-full gap-2 mt-2"
                  size="lg"
                >
                  {initializingPayment ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CreditCard className="h-4 w-4" />
                  )}
                  Pay ${paymentJob.price_usd?.toFixed(2)} via Paystack
                </Button>
              )}

              {payMethod === "mpesa" && (
                <div className="space-y-3 mt-2 border p-3.5 rounded-[8px] bg-muted/20">
                  <div className="space-y-1.5">
                    <Label htmlFor="mpesa-phone" className="text-xs font-semibold text-foreground">Safaricom Phone Number</Label>
                    <Input 
                      id="mpesa-phone" 
                      placeholder="e.g. 254712345678" 
                      value={mpesaPhone} 
                      onChange={(e) => setMpesaPhone(e.target.value)} 
                      className="h-10"
                    />
                    <p className="text-[10px] text-muted-foreground">Format: 2547XXXXXXXX or 07XXXXXXXX</p>
                  </div>
                  <Button
                    onClick={handlePayMpesa}
                    disabled={mpesaLoading || !mpesaPhone}
                    className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                    size="lg"
                  >
                    {mpesaLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Smartphone className="h-4 w-4" />
                    )}
                    Pay KES {Math.round(paymentJob.price_usd * 130).toLocaleString()} via M-Pesa
                  </Button>
                </div>
              )}

              {payMethod === "credits" && (
                <div className="space-y-3 mt-2 border p-3.5 rounded-[8px] bg-primary/5 border-primary/20">
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-foreground flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-brand-500" /> Pay with VenturePad Credits
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Deduct directly from your platform balance. Instant escrow verification with 0 payment processing fees.
                    </p>
                  </div>
                  <Button
                    onClick={handlePayCredits}
                    disabled={creditsLoading}
                    className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-bold"
                    size="lg"
                  >
                    {creditsLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Sparkles className="h-4 w-4" />
                    )}
                    Pay with 50 VenturePad Credits
                  </Button>
                </div>
              )}

              {payMethod === "sandbox" && (
                <div className="space-y-3 mt-2 border p-3.5 rounded-[8px] bg-amber-500/10 border-amber-500/20">
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-foreground flex items-center gap-1.5">
                      <Zap className="h-3.5 w-3.5 text-amber-500" /> Instant Sandbox / Dev Activation
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Bypass payment gateway for local preview and testing. Instantly holds escrow in memory and opens your live advisor workspace.
                    </p>
                  </div>
                  <Button
                    onClick={handlePaySandbox}
                    disabled={sandboxLoading}
                    className="w-full bg-amber-600 hover:bg-amber-700 text-white font-bold"
                    size="lg"
                  >
                    {sandboxLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Zap className="h-4 w-4" />
                    )}
                    ⚡ Activate Instantly (Sandbox Test)
                  </Button>
                </div>
              )}
            </div>

            <Button 
              variant="ghost" 
              className="w-full text-xs text-muted-foreground hover:text-foreground" 
              onClick={() => { setPaymentJob(null); setMpesaPhone(""); }}
              disabled={initializingPayment || mpesaLoading}
            >
              Cancel
            </Button>
          </Card>
        </div>
      )}

      {requestModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <Card className="max-w-lg w-full p-6 shadow-none space-y-5 max-h-[90vh] overflow-y-auto">
            <div>
              <h2 className="font-sans font-bold text-xl">Request {requestModal.full_name}</h2>
              <p className="text-muted-foreground text-sm mt-1">Choose your turnaround speed and describe your need clearly.</p>
            </div>

            {/* Productized Packages or Turnaround/Service */}
            {requestModal.packages?.length > 0 ? (
              <div className="space-y-2">
                <Label className="text-sm font-semibold">Select a Productized Package</Label>
                <div className="space-y-2">
                  {requestModal.packages.map((pkg: any) => (
                    <button
                      key={pkg.name}
                      onClick={() => setSelectedPackage(pkg)}
                      className={cn(
                        "w-full p-4 rounded-[8px] border text-left transition-all flex justify-between items-center",
                        selectedPackage?.name === pkg.name ? "border-primary bg-primary/5 shadow-none" : "bg-card hover:border-primary/30"
                      )}
                    >
                      <div className="flex flex-col">
                        <p className="font-bold text-sm text-foreground">{pkg.name}</p>
                        {pkg.description && <p className="text-xs text-muted-foreground mt-1">{pkg.description}</p>}
                      </div>
                      <div className="flex flex-col items-end">
                        <p className="font-black text-lg text-primary ml-4 shrink-0">${pkg.price_usd}</p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                {/* Turnaround Tier */}
                <div className="space-y-2">
                  <Label className="text-sm font-semibold">Turnaround Speed</Label>
                  <div className="grid grid-cols-3 gap-2">
                    {TIERS.map((t) => {
                      const TIcon = t.icon;
                      const isActive = tier === t.value;
                      const price = basePrice ? Math.round(basePrice * (t.value === "express" ? 2.5 : t.value === "fast" ? 1.5 : 1)) : null;
                      return (
                        <button
                          key={t.value}
                          onClick={() => setTier(t.value)}
                          className={cn(
                            "p-3 rounded-[8px] border text-left transition-all",
                            isActive ? t.activeColor + " shadow-sm" : "bg-card hover:border-primary/30"
                          )}
                        >
                          <TIcon className={cn("h-4 w-4 mb-1.5", isActive ? "text-primary" : "text-muted-foreground")} />
                          <p className="font-bold text-sm">{t.label}</p>
                          <p className="text-[10px] text-muted-foreground">{t.days}</p>
                          {price !== null && <p className="text-xs font-bold text-primary mt-1">${price}</p>}
                        </button>
                      );
                    })}
                  </div>
                  {basePrice > 0 && (
                    <p className="text-xs text-muted-foreground">
                      Estimated total: <span className="font-bold text-foreground">${estimatedPrice}</span>
                      {tier !== "standard" && <span className="text-primary"> ({tierMultiplier}× multiplier)</span>}
                    </p>
                  )}
                </div>

                {/* Service Type */}
                <div className="space-y-2">
                  <Label className="text-sm font-semibold">Service Type</Label>
                  <div className="flex flex-wrap gap-2">
                    {SERVICE_TYPES.map((s) => (
                      <button
                        key={s}
                        onClick={() => setServiceType(s)}
                        className={cn(
                          "px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors",
                          serviceType === s
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-muted text-muted-foreground hover:border-primary/50"
                        )}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            {/* Deck link */}
            <div className="space-y-2">
              <Label className="text-sm font-semibold">Pitch Deck Link (Optional)</Label>
              <Input placeholder="https://docsend.com/view/..." value={deckLink} onChange={(e) => setDeckLink(e.target.value)} />
            </div>

            {/* Structured Intake */}
            <div className="space-y-4 pt-2 border-t border-border/50">
              <Label className="text-sm font-bold uppercase tracking-widest text-muted-foreground w-full flex">Structured Intake Brief</Label>
              
              <div className="space-y-1.5">
                 <Label className="text-xs font-semibold text-foreground">What is the hardest objection investors give you?</Label>
                 <Input placeholder="e.g. They don't believe the market is big enough..." value={hardestObjection} onChange={(e) => setHardestObjection(e.target.value)} className="h-10" />
              </div>
              
              <div className="space-y-1.5">
                 <Label className="text-xs font-semibold text-foreground">Which slide are you least confident about?</Label>
                 <Input placeholder="e.g. The Unit Economics / Financials slide..." value={targetSlide} onChange={(e) => setTargetSlide(e.target.value)} className="h-10" />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-foreground">What exactly do you want the advisor to solve?</Label>
                <Textarea
                  placeholder="e.g. I need you to stress-test my CAC assumptions and tell me why this fails."
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="resize-none"
                />
              </div>
            </div>

            {/* Vault files */}
            <div className="space-y-3">
              <Label className="text-sm font-semibold">Context Documents</Label>
              <div className="grid grid-cols-2 gap-2">
                <Button type="button" variant={docSource === "vault" ? "default" : "outline"} className="h-9 text-xs gap-2" onClick={() => setDocSource("vault")}>
                  <Database className="h-3.5 w-3.5" /> Use Vault
                </Button>
                <Button type="button" variant={docSource === "none" ? "default" : "outline"} className="h-9 text-xs gap-2" onClick={() => setDocSource("none")}>
                  Skip
                </Button>
              </div>

              {docSource === "vault" && (
                <>
                  <div className="mt-2 space-y-1 max-h-40 overflow-y-auto p-2 bg-muted/30 rounded-lg border border-dashed">
                    {(vaultFiles as any[]).length === 0 ? (
                      <p className="text-[10px] text-muted-foreground text-center py-4">Your vault is empty. <a href="/project" className="underline">Upload documents →</a></p>
                    ) : (
                      (vaultFiles as any[]).map((file: any) => (
                        <div key={file.id} className="flex items-center gap-2 p-1.5 hover:bg-white/50 rounded transition-colors">
                          <input
                            type="checkbox"
                            id={`vault-${file.id}`}
                            checked={selectedVaultIds.includes(file.id)}
                            onChange={(e) => {
                              if (e.target.checked) setSelectedVaultIds([...selectedVaultIds, file.id]);
                              else setSelectedVaultIds(selectedVaultIds.filter((id) => id !== file.id));
                            }}
                            className="h-3.5 w-3.5 rounded border-gray-300"
                          />
                          <Label htmlFor={`vault-${file.id}`} className="text-[11px] truncate cursor-pointer font-medium">
                            {file.display_name || file.filename}
                          </Label>
                        </div>
                      ))
                    )}
                  </div>
                  {selectedVaultIds.length > 0 && (
                    <div className="flex items-start gap-2 p-2.5 bg-primary/5 border border-primary/20 rounded-lg">
                      <svg className="h-3.5 w-3.5 text-primary mt-0.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M12 2a10 10 0 100 20A10 10 0 0012 2z" /></svg>
                      <p className="text-[10px] text-primary/80 leading-relaxed">
                        A <strong>private data room link</strong> will be auto-generated scoped to these {selectedVaultIds.length} file(s). The advisor accesses it via a secure link — you can track when they open it.
                      </p>
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="flex gap-3 justify-end pt-2 border-t">
              <Button variant="outline" onClick={() => { setRequestModal(null); setSelectedVaultIds([]); setDocSource("none"); setTier("standard"); }} disabled={isSubmitting}>
                Cancel
              </Button>
              <Button onClick={handleRequest} disabled={isSubmitting || !description.trim()} className="gap-2">
                {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                {estimatedPrice > 0 ? `Submit Request · Continue to Payment` : "Submit Review Request · FREE"}
              </Button>
            </div>
          </Card>
        </div>
      )}
      {viewingAdvisor && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <Card className="max-w-2xl w-full p-6 shadow-none space-y-6 max-h-[90vh] overflow-y-auto relative animate-in fade-in zoom-in-95">
            {/* Banner/Header */}
            <div className="flex gap-5 items-start border-b pb-5">
              {viewingAdvisor.avatar_url ? (
                <img src={viewingAdvisor.avatar_url} alt={viewingAdvisor.full_name} className="h-20 w-20 rounded-full object-cover shrink-0 border-2 border-primary" />
              ) : (
                <div className="h-20 w-20 rounded-full flex items-center justify-center text-2xl font-black text-white shrink-0 bg-primary">
                  {viewingAdvisor.full_name?.split(" ").map((n: string) => n[0]).join("").slice(0, 2) || "?"}
                </div>
              )}
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="font-sans font-bold text-2xl leading-none">{viewingAdvisor.full_name}</h2>
                  {viewingAdvisor.verified && (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-green-600 dark:text-green-400 bg-green-500/10 px-2 py-0.5 rounded-full">
                      <CheckCircle className="h-3.5 w-3.5" /> Verified Expert
                    </span>
                  )}
                </div>
                
                {viewingAdvisor.advising_style && (
                  <span className="inline-block px-2.5 py-0.5 rounded text-xs font-bold uppercase tracking-wide bg-rose-500/10 text-rose-600 dark:text-rose-400">
                    Style: {viewingAdvisor.advising_style}
                  </span>
                )}

                <p className="text-sm text-muted-foreground font-medium leading-relaxed italic mt-1">
                  "{viewingAdvisor.bio || "Helping early-stage founders raise capital and optimize operations."}"
                </p>

                {/* Social Links & Scheduling */}
                <div className="flex items-center gap-4 pt-2">
                  {viewingAdvisor.linkedin_url && (
                    <a href={viewingAdvisor.linkedin_url} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs text-muted-foreground hover:text-primary font-semibold transition-colors">
                      <Linkedin className="h-4 w-4 text-blue-600 shrink-0" /> LinkedIn
                    </a>
                  )}
                  {viewingAdvisor.portfolio_url && (
                    <a href={viewingAdvisor.portfolio_url} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs text-muted-foreground hover:text-primary font-semibold transition-colors">
                      <Globe className="h-4 w-4 text-primary shrink-0" /> Website
                    </a>
                  )}
                  {viewingAdvisor.calendar_link && (
                    <a href={viewingAdvisor.calendar_link} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs text-muted-foreground hover:text-primary font-semibold transition-colors">
                      <Calendar className="h-4 w-4 text-emerald-600 shrink-0" /> Book Call
                    </a>
                  )}
                </div>
              </div>
            </div>

            {/* Quick Metrics */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-center py-3 bg-muted/40 rounded-lg border">
              <div>
                <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">Jobs Done</p>
                <p className="text-lg font-black text-foreground">{viewingAdvisor.jobs_completed || "0"}</p>
              </div>
              <div>
                <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">Rating</p>
                <p className="text-lg font-black text-brand-500 flex items-center justify-center gap-1">
                  <Star className="h-4 w-4 fill-brand-500" /> {(viewingAdvisor.avg_rating || viewingAdvisor.rating || 5.0).toFixed(1)}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">Completion</p>
                <p className="text-lg font-black text-emerald-600">100%</p>
              </div>
              <div>
                <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">SLA</p>
                <p className="text-lg font-black text-blue-600">&lt; 2 hrs</p>
              </div>
            </div>

            {/* Focus Tags */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Expertise Areas</p>
                <div className="flex flex-wrap gap-1">
                  {(viewingAdvisor.expertise || viewingAdvisor.expertise_areas || []).map((ex: string) => (
                    <span key={ex} className="px-2 py-0.5 rounded text-xs font-bold uppercase tracking-wide bg-primary/10 text-primary">
                      {ex}
                    </span>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Deep Sectors Covered</p>
                <div className="flex flex-wrap gap-1">
                  {(viewingAdvisor.sector_focus || []).map((s: string) => (
                    <span key={s} className="px-2 py-0.5 rounded text-xs font-bold uppercase tracking-wide bg-brand-500/10 text-brand-700 dark:text-brand-400">
                      {s}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* In-depth Vetting Q&A */}
            <div className="space-y-4 border-t pt-5">
              <h3 className="font-sans font-bold text-sm uppercase tracking-wider text-primary border-b pb-1">Vetted Partner Insights</h3>

              <div className="space-y-3.5">
                {viewingAdvisor.vetting_sweet_spot && (
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-foreground">💡 What is your sweet spot when advising early-stage founders?</p>
                    <p className="text-xs text-muted-foreground bg-muted/30 p-2.5 rounded-lg leading-relaxed italic">
                      "{viewingAdvisor.vetting_sweet_spot}"
                    </p>
                  </div>
                )}

                {viewingAdvisor.vetting_experience && (
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-foreground">💼 Which sectors/industries do you have the deepest direct operational experience in?</p>
                    <p className="text-xs text-muted-foreground bg-muted/30 p-2.5 rounded-lg leading-relaxed italic">
                      "{viewingAdvisor.vetting_experience}"
                    </p>
                  </div>
                )}

                {viewingAdvisor.vetting_milestone && (
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-foreground">🏆 Can you describe a key milestone you recently helped an early-stage startup achieve?</p>
                    <p className="text-xs text-muted-foreground bg-muted/30 p-2.5 rounded-lg leading-relaxed italic">
                      "{viewingAdvisor.vetting_milestone}"
                    </p>
                  </div>
                )}

                {viewingAdvisor.vetting_philosophy && (
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-foreground">🤝 What is your typical turnaround time and advisory philosophy?</p>
                    <p className="text-xs text-muted-foreground bg-muted/30 p-2.5 rounded-lg leading-relaxed italic">
                      "{viewingAdvisor.vetting_philosophy}"
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Recent Reviews */}
            <div className="space-y-4 border-t pt-5">
              <h3 className="font-sans font-bold text-sm uppercase tracking-wider text-primary border-b pb-1 flex items-center gap-2">
                <Star className="h-4 w-4" /> Recent Founder Reviews
              </h3>
              <div className="space-y-3">
                {viewingAdvisorReviews.length === 0 ? (
                  <p className="text-xs text-muted-foreground italic p-3 bg-muted/20 border rounded-lg">
                    No reviews yet — be the first founder to work with this advisor.
                  </p>
                ) : (
                  viewingAdvisorReviews.slice(0, 5).map((r: any) => (
                    <div key={r.id} className="p-3 bg-muted/20 border rounded-lg">
                      <div className="flex justify-between items-start mb-2">
                        <div className="flex gap-1">
                          {[1,2,3,4,5].map(i => (
                            <Star key={i} className={cn("h-3 w-3", i <= r.rating ? "fill-brand-500 text-brand-500" : "text-muted-foreground/30")} />
                          ))}
                        </div>
                        <span className="text-[10px] text-muted-foreground">{new Date(r.created_at).toLocaleDateString()}</span>
                      </div>
                      {r.review_text && <p className="text-xs text-muted-foreground italic">"{r.review_text}"</p>}
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* CTAs */}
            <div className="flex gap-3 justify-end pt-4 border-t">
              <Button variant="outline" onClick={() => setViewingAdvisor(null)}>
                Close Profile
              </Button>
              <Button
                onClick={() => {
                  setRequestModal(viewingAdvisor);
                  setSelectedPackage(viewingAdvisor.packages?.[0] || null);
                  setViewingAdvisor(null);
                }}
                className="gap-2 font-bold px-6 shadow-sm"
              >
                Proceed to Request Review
              </Button>
            </div>
          </Card>
        </div>
      )}

      {lockedAdvisor && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <Card className="max-w-md w-full p-6 shadow-2xl relative border-rose-500/30 bg-background/95 animate-in fade-in zoom-in-95 overflow-hidden">
            {/* Lock animation and decoration */}
            <div className="absolute top-0 right-0 w-24 h-24 bg-rose-500/10 rounded-full blur-2xl -mr-6 -mt-6" />
            <div className="absolute bottom-0 left-0 w-32 h-32 bg-primary/10 rounded-full blur-2xl -ml-10 -mb-10" />

            <div className="text-center space-y-4 relative">
              <div className="mx-auto h-16 w-16 rounded-full bg-rose-500/10 flex items-center justify-center border border-rose-500/20 text-rose-500">
                <Lock className="h-8 w-8 animate-pulse" />
              </div>

              <div className="space-y-1">
                <h3 className="font-sans font-black text-xl text-foreground tracking-tight">Velvet-Rope Access Protocol</h3>
                <p className="text-xs text-muted-foreground">Premium Investor Advisory Office Hours</p>
              </div>

              <div className="p-4 rounded-xl bg-muted/40 border border-border/60 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    {lockedAdvisor.avatar_url ? (
                      <img src={lockedAdvisor.avatar_url} alt={lockedAdvisor.full_name} className="h-8 w-8 rounded-full object-cover border" />
                    ) : (
                      <div className="h-8 w-8 rounded-full bg-primary flex items-center justify-center text-xs font-bold text-white shrink-0">
                        {lockedAdvisor.full_name?.split(" ").map((n: string) => n[0]).join("") || "?"}
                      </div>
                    )}
                    <span className="text-xs font-bold">{lockedAdvisor.full_name}</span>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 bg-rose-500/10 text-rose-500 border border-rose-500/20 rounded-full">Elite Advisor</span>
                </div>

                <div className="border-t pt-2.5 flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Required Pitch Score:</span>
                  <span className="font-black text-rose-500">{lockedAdvisor.min_founder_score}+</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Your Current Score:</span>
                  <span className="font-black text-foreground">{Math.round(founderScore)} / 100</span>
                </div>

                {/* Custom Progress bar */}
                <div className="w-full bg-muted rounded-full h-1.5 overflow-hidden">
                  <div 
                    className="bg-rose-500 h-1.5 rounded-full transition-all duration-500" 
                    style={{ width: `${Math.min((founderScore / (lockedAdvisor.min_founder_score || 80)) * 100, 100)}%` }}
                  />
                </div>
              </div>

              <div className="space-y-2 text-left bg-primary/5 p-4 rounded-xl border border-primary/10">
                <h4 className="text-xs font-bold text-primary uppercase tracking-wider flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5" /> What Unlocks at {lockedAdvisor.min_founder_score}+ Score?
                </h4>
                <ul className="text-xs text-muted-foreground space-y-1.5 pl-1">
                  <li className="flex items-start gap-1.5">
                    <span className="text-emerald-500">✓</span> 1:1 Live Office Hours Booking
                  </li>
                  <li className="flex items-start gap-1.5">
                    <span className="text-emerald-500">✓</span> Direct Pitch Slide Vetting & Audit
                  </li>
                  <li className="flex items-start gap-1.5">
                    <span className="text-emerald-500">✓</span> Verified VenturePrep Dossier Endorsement
                  </li>
                </ul>
              </div>

              <p className="text-xs text-muted-foreground leading-normal">
                "Our top advisors reserve their time for founders who have verified their core numbers in the Pitch Simulator. Let's get your readiness score up!"
              </p>

              <div className="flex gap-2.5 pt-2">
                <Button variant="outline" className="flex-1 font-bold text-xs" onClick={() => setLockedAdvisor(null)}>
                  Close
                </Button>
                <a href="/simulation" className="flex-1">
                  <Button className="w-full font-bold text-xs bg-rose-600 hover:bg-rose-700 text-white gap-1.5 shadow-md">
                    <Sparkles className="h-3.5 w-3.5" /> Enter Simulator
                  </Button>
                </a>
              </div>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
