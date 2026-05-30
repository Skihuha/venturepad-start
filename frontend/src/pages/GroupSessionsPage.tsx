import { useState } from "react";
import {
  Users, Calendar, Clock, Video, Globe, Search, ChevronRight,
  Loader2, CheckCircle, PlayCircle, Plus, Mic, Star, Zap, ExternalLink, Linkedin, MessageSquare
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { useAuthStore } from "@/stores/auth-store";
import { cn } from "@/lib/utils";

const SESSION_TYPES: Record<string, { label: string; color: string; icon: any }> = {
  office_hours: { label: "Office Hours", color: "bg-blue-100 text-blue-700", icon: Clock },
  workshop:     { label: "Workshop",     color: "bg-purple-100 text-purple-700", icon: Users },
  ama:          { label: "AMA",          color: "bg-green-100 text-green-700", icon: Mic },
  masterclass:  { label: "Masterclass",  color: "bg-amber-100 text-amber-700", icon: Star },
};

const MOCK_PEERS = [
  { id: 1, name: "Chioma Adebayo", startup: "PayHut", sector: "Fintech", stage: "Pre-seed", linkedin: "https://linkedin.com", location: "Lagos, NG" },
  { id: 2, name: "David Osei", startup: "AgriConnect", sector: "Agritech", stage: "Seed", linkedin: "https://linkedin.com", location: "Accra, GH" },
  { id: 3, name: "Sarah Njoroge", startup: "MedixAI", sector: "Healthtech", stage: "Series A", linkedin: "https://linkedin.com", location: "Nairobi, KE" },
  { id: 4, name: "Tunde Babalola", startup: "SolarGrid", sector: "Cleantech", stage: "Pre-seed", linkedin: "https://linkedin.com", location: "Lagos, NG" },
  { id: 5, name: "Emma Mwangi", startup: "EdVance", sector: "Edtech", stage: "Seed", linkedin: "https://linkedin.com", location: "Nairobi, KE" },
  { id: 6, name: "Kofi Mensah", startup: "LogisFast", sector: "Logistics", stage: "Series A", linkedin: "https://linkedin.com", location: "Accra, GH" },
];

function getGoogleCalendarLink(ev: any) {
  let startStr = "20260612T150000Z"; 
  let endStr = "20260612T170000Z";

  try {
    const rawDateStr = ev.date_time || "";
    if (rawDateStr.includes("June 12")) {
      startStr = "20260612T150000Z";
      endStr = "20260612T170000Z";
    } else if (rawDateStr.includes("June 28")) {
      startStr = "20260628T143000Z";
      endStr = "20260628T163000Z";
    } else if (rawDateStr.includes("July 10")) {
      startStr = "20260710T150000Z";
      endStr = "20260710T170000Z";
    } else if (rawDateStr.includes("July 05")) {
      startStr = "20260705T120000Z";
      endStr = "20260705T140000Z";
    } else if (rawDateStr.includes("June 15")) {
      startStr = "20260615T160000Z";
      endStr = "20260615T180000Z";
    } else if (rawDateStr.includes("August 02")) {
      startStr = "20260802T143000Z";
      endStr = "20260802T163000Z";
    }
  } catch (err) {
    console.error(err);
  }

  const details = `${ev.tips || ""}\n\nConfirmed High-Value Attendees:\n${ev.confirmed_attendees || ""}`;
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(ev.title)}&dates=${startStr}/${endStr}&details=${encodeURIComponent(details)}&location=${encodeURIComponent(ev.location)}`;
}

function SessionCard({
  session,
  onJoin,
  onManage,
  isAdvisor,
}: {
  session: any;
  onJoin?: (s: any) => void;
  onManage?: (s: any) => void;
  isAdvisor: boolean;
}) {
  const typeInfo = SESSION_TYPES[session.session_type] || SESSION_TYPES.office_hours;
  const TypeIcon = typeInfo.icon;
  const date = new Date(session.scheduled_at);
  const isFull = session.attendee_count >= session.max_attendees;
  const isPast = date < new Date();

  return (
    <Card className="p-5 flex flex-col h-full hover:shadow-none transition-all border">
      <div className="flex items-start justify-between gap-2 mb-3">
        <span className={cn("text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full flex items-center gap-1", typeInfo.color)}>
          <TypeIcon className="h-3 w-3" /> {typeInfo.label}
        </span>
        {session.price_usd > 0 ? (
          <span className="text-sm font-bold text-primary">${session.price_usd}</span>
        ) : (
          <span className="text-[10px] font-bold text-green-600 bg-green-50 px-2 py-0.5 rounded-full">FREE</span>
        )}
      </div>

      <h3 className="font-sans font-bold text-base mb-2 leading-tight">{session.title}</h3>

      {session.description && (
        <p className="text-xs text-muted-foreground mb-3 line-clamp-2 leading-relaxed">{session.description}</p>
      )}

      <div className="space-y-1.5 mb-4">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Calendar className="h-3.5 w-3.5 shrink-0" />
          <span>{date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" })}</span>
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Clock className="h-3.5 w-3.5 shrink-0" />
          <span>{date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })} · {session.duration_minutes} min</span>
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Users className="h-3.5 w-3.5 shrink-0" />
          <span>
            {session.attendee_count} / {session.max_attendees} registered
            {isFull && <span className="ml-1 text-red-500 font-semibold">(Full)</span>}
          </span>
        </div>
        {session.recording_url && (
          <div className="flex items-center gap-2 text-xs text-purple-600 font-medium">
            <PlayCircle className="h-3.5 w-3.5 shrink-0" />
            <a href={session.recording_url} target="_blank" rel="noopener noreferrer" className="hover:underline">
              Recording available
            </a>
          </div>
        )}
      </div>

      {session.tags?.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-3">
          {session.tags.slice(0, 3).map((tag: string) => (
            <span key={tag} className="px-2 py-0.5 rounded text-[10px] font-semibold bg-muted text-muted-foreground">
              {tag}
            </span>
          ))}
        </div>
      )}

      <div className="mt-auto pt-3 border-t">
        {isAdvisor ? (
          <Button size="sm" variant="outline" className="w-full gap-2" onClick={() => onManage?.(session)}>
            Manage Session <ChevronRight className="h-3.5 w-3.5" />
          </Button>
        ) : isPast ? (
          <Button size="sm" variant="ghost" className="w-full text-muted-foreground" disabled>
            Session ended
          </Button>
        ) : isFull ? (
          <Button size="sm" variant="outline" className="w-full" disabled>
            Session Full
          </Button>
        ) : (
          <Button
            size="sm"
            className="w-full gap-2"
            onClick={() => onJoin?.(session)}
          >
            <CheckCircle className="h-3.5 w-3.5" />
            {session.price_usd > 0 ? `Register · $${session.price_usd}` : "Register Free"}
          </Button>
        )}
      </div>
    </Card>
  );
}

// ── Create session form (advisor only) ───────────────────────────────────────

function CreateSessionModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({
    title: "",
    description: "",
    session_type: "office_hours",
    max_attendees: 10,
    price_usd: 0,
    scheduled_at: "",
    duration_minutes: 60,
    meeting_link: "",
    tags: "",
  });

  const submit = async () => {
    if (!form.title.trim() || !form.scheduled_at) {
      toast({ title: "Fill in title and date/time", variant: "destructive" });
      return;
    }
    setLoading(true);
    try {
      await apiClient.post("/sessions", {
        ...form,
        price_usd: Number(form.price_usd),
        max_attendees: Number(form.max_attendees),
        duration_minutes: Number(form.duration_minutes),
        tags: form.tags ? form.tags.split(",").map((t) => t.trim()).filter(Boolean) : [],
      });
      toast({ title: "Session created ✅" });
      onCreated();
      onClose();
    } catch (err: any) {
      toast({ title: "Failed", description: err.detail || err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const field = (key: string, label: string, type: string = "text", placeholder: string = "") => (
    <div className="space-y-1.5">
      <Label className="text-xs font-semibold">{label}</Label>
      <Input
        type={type}
        placeholder={placeholder}
        value={(form as any)[key]}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
        className="h-9 text-sm"
      />
    </div>
  );

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <Card className="max-w-lg w-full p-6 shadow-none space-y-4 max-h-[90vh] overflow-y-auto">
        <h2 className="font-sans font-bold text-xl">Create New Session</h2>

        {field("title", "Session Title", "text", "e.g. Office Hours: Pitch Deck Teardown")}

        <div className="space-y-1.5">
          <Label className="text-xs font-semibold">Description</Label>
          <Textarea
            placeholder="What will you cover? Who should attend?"
            rows={2}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="text-sm"
          />
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs font-semibold">Session Type</Label>
          <div className="grid grid-cols-2 gap-2">
            {Object.entries(SESSION_TYPES).map(([val, info]) => {
              const Icon = info.icon;
              return (
                <button
                  key={val}
                  onClick={() => setForm({ ...form, session_type: val })}
                  className={cn(
                    "p-2.5 rounded-lg border text-left flex items-center gap-2 text-xs font-semibold transition-all",
                    form.session_type === val ? "border-primary bg-primary/5" : "hover:border-primary/30"
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {info.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {field("scheduled_at", "Date & Time", "datetime-local")}
          {field("duration_minutes", "Duration (minutes)", "number")}
        </div>

        <div className="grid grid-cols-2 gap-3">
          {field("max_attendees", "Max Attendees", "number")}
          {field("price_usd", "Price (USD, 0 = free)", "number")}
        </div>

        {field("meeting_link", "Meeting Link", "url", "https://meet.google.com/... or Zoom link")}
        {field("tags", "Tags (comma-separated)", "text", "fundraising, pitch deck, market sizing")}

        <div className="flex gap-3 justify-end pt-2 border-t">
          <Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button>
          <Button onClick={submit} disabled={loading} className="gap-2">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            Create Session
          </Button>
        </div>
      </Card>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function GroupSessionsPage() {
  const { toast } = useToast();
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const isAdvisor = user?.role === "advisor";

  const [search, setSearch] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [joining, setJoining] = useState<string | null>(null);

  const { data: sessions = [], isLoading, refetch } = useQuery({
    queryKey: ["groupSessions"],
    queryFn: () => apiClient.get<any[]>("/sessions"),
    staleTime: 30_000,
  });

  const { data: myRegistrations = [] } = useQuery({
    queryKey: ["mySessionRegistrations"],
    queryFn: () => apiClient.get<any[]>("/sessions/my/registrations"),
    staleTime: 30_000,
    enabled: !isAdvisor,
  });

  const { data: networkingEvents = [], isLoading: eventsLoading } = useQuery({
    queryKey: ["networkingEvents"],
    queryFn: () => apiClient.get<any[]>("/networking-events"),
    staleTime: 30_000,
  });

  const registeredIds = new Set((myRegistrations as any[]).map((r: any) => r.id));

  const filtered = (sessions as any[]).filter((s: any) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      s.title?.toLowerCase().includes(q) ||
      s.description?.toLowerCase().includes(q) ||
      s.session_type?.toLowerCase().includes(q) ||
      s.tags?.some((t: string) => t.toLowerCase().includes(q))
    );
  });

  const handleJoin = async (session: any) => {
    setJoining(session.id);
    try {
      const res = await apiClient.post<any>(`/sessions/${session.id}/join`, {});
      toast({
        title: "Registered ✅",
        description: session.meeting_link
          ? `Meeting link: ${session.meeting_link}`
          : "You'll receive the meeting link before the session.",
      });
      refetch();
      queryClient.invalidateQueries({ queryKey: ["mySessionRegistrations"] });
    } catch (err: any) {
      toast({ title: "Registration failed", description: err.detail || err.message, variant: "destructive" });
    } finally {
      setJoining(null);
    }
  };

  return (
    <div className="max-w-5xl mx-auto w-full space-y-6 animate-fade-in py-4 pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3 mb-1">
            <div className="h-10 w-10 rounded-[8px] bg-primary/10 flex items-center justify-center">
              <Users className="h-5 w-5 text-primary" />
            </div>
            <h1 className="font-sans text-3xl font-bold">Group Sessions</h1>
          </div>
          <p className="text-muted-foreground">Live workshops, office hours, and AMAs with our top advisors.</p>
        </div>
        {isAdvisor && (
          <Button onClick={() => setShowCreate(true)} className="gap-2 shrink-0">
            <Plus className="h-4 w-4" /> Create Session
          </Button>
        )}
      </div>

      <Tabs defaultValue="vc-events">
        <TabsList className="h-11">
          <TabsTrigger value="upcoming" className="gap-2 px-5">Upcoming Sessions</TabsTrigger>
          <TabsTrigger value="vc-events" className="gap-2 px-5">VC Events & Networking</TabsTrigger>
          <TabsTrigger value="peer-directory" className="gap-2 px-5">Peer Directory</TabsTrigger>
          {!isAdvisor && (
            <TabsTrigger value="mine" className="gap-2 px-5">
              My Registrations
              {(myRegistrations as any[]).length > 0 && (
                <span className="h-5 w-5 rounded-full bg-primary text-primary-foreground text-[10px] font-bold flex items-center justify-center ml-1">
                  {(myRegistrations as any[]).length}
                </span>
              )}
            </TabsTrigger>
          )}
        </TabsList>

        <TabsContent value="upcoming" className="mt-6 space-y-5">
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search sessions by topic, type, or tag..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-10 h-11"
            />
          </div>

          {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {Array.from({ length: 3 }).map((_, i) => <Card key={i} className="p-5 animate-pulse h-64" />)}
            </div>
          ) : filtered.length === 0 ? (
            <Card className="p-12 text-center">
              <Video className="h-10 w-10 text-muted-foreground mx-auto mb-3 opacity-30" />
              <h3 className="font-semibold text-base mb-1">No upcoming sessions</h3>
              <p className="text-muted-foreground text-sm">
                {isAdvisor
                  ? "Create your first group session to connect with founders."
                  : "Check back soon — advisors are scheduling new sessions."}
              </p>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {filtered.map((s: any) => (
                <div key={s.id} className="relative">
                  {registeredIds.has(s.id) && (
                    <div className="absolute -top-2 -right-2 z-10 bg-green-500 text-white text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1">
                      <CheckCircle className="h-3 w-3" /> Registered
                    </div>
                  )}
                  <SessionCard
                    session={s}
                    onJoin={!registeredIds.has(s.id) ? handleJoin : undefined}
                    isAdvisor={isAdvisor}
                  />
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="vc-events" className="mt-6 space-y-6">
          {/* Explanation Header */}
          <div className="p-6 rounded-[16px] bg-accent/5 border border-accent/15 space-y-3 relative overflow-hidden backdrop-blur-md">
            <div className="absolute top-0 right-0 p-8 text-accent/10 opacity-30 pointer-events-none">
              <Globe className="h-32 w-32 translate-x-12 -translate-y-12 animate-spin-slow" />
            </div>
            <h3 className="font-sans font-black text-xl text-foreground flex items-center gap-2">
              <Zap className="h-5 w-5 text-accent animate-pulse" /> Network Over Cold Emails
            </h3>
            <p className="text-sm text-muted-foreground leading-relaxed max-w-2xl">
              Fundraising is a game of relationships and trust, not volume and spam. Inboxes are flooded, but <strong>90% of early-stage checks</strong> originate from warm connections made face-to-face. 
              Below are premium upcoming tech mixers, investor socials, and pitch nights scraped from <strong>Luma</strong> and venture calendars where you can meet regional investors in person.
            </p>
            <div className="flex flex-wrap gap-2 pt-1.5">
              <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-secondary/80 border text-foreground flex items-center gap-1.5">
                💡 Face-to-face networking is 10× more effective than unsolicited emails.
              </span>
            </div>
          </div>

          {eventsLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {Array.from({ length: 4 }).map((_, i) => (
                <Card key={i} className="p-6 animate-pulse h-60 border" />
              ))}
            </div>
          ) : networkingEvents.length === 0 ? (
            <Card className="p-12 text-center border">
              <Globe className="h-10 w-10 text-muted-foreground mx-auto mb-3 opacity-30 animate-spin" />
              <h3 className="font-semibold text-base mb-1">Scraping latest events...</h3>
              <p className="text-muted-foreground text-sm">We are actively crawling Luma and other tech pages for founder-VC mixers.</p>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {networkingEvents.map((ev: any) => {
                const isPitch = ev.category === "pitch";
                const isMixer = ev.category === "mixer";
                const isDemo = ev.category === "demo-day";
                const isPanel = ev.category === "panel";

                return (
                  <Card key={ev.id} className="p-6 flex flex-col justify-between hover:shadow-none hover:border-accent/40 transition-all duration-300 border border-border/80 relative overflow-hidden group">
                    <div className="space-y-4">
                      <div className="flex items-start justify-between gap-2">
                        <Badge variant="outline" className={cn("text-[10px] font-bold uppercase tracking-wider", 
                          isPitch && "bg-rose-500/10 text-rose-600 border-rose-500/20",
                          isMixer && "bg-sky-500/10 text-sky-600 border-sky-500/20",
                          isDemo && "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
                          isPanel && "bg-amber-500/10 text-amber-600 border-amber-500/20"
                        )}>
                          {ev.category}
                        </Badge>
                        <span className="text-[10px] text-muted-foreground font-black uppercase tracking-widest bg-secondary/80 px-2 py-0.5 rounded">
                          Luma Scraped
                        </span>
                      </div>

                      <div>
                        <h3 className="font-sans font-bold text-lg mb-1 leading-tight group-hover:text-primary transition-colors">{ev.title}</h3>
                        <p className="text-xs text-muted-foreground flex items-center gap-1.5 mt-1 font-medium">
                          <Globe className="h-3.5 w-3.5" /> {ev.location}
                        </p>
                      </div>

                      <div className="space-y-2 pt-2">
                        <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                          <Calendar className="h-4 w-4 text-primary shrink-0" />
                          <span>{ev.date_time}</span>
                        </div>

                        {ev.key_investors && (
                          <div className="p-2.5 rounded-lg bg-secondary/30 border border-border/50 text-xs">
                            <span className="font-black uppercase text-[9px] tracking-wider text-muted-foreground block mb-0.5">Key VCs Attending</span>
                            <span className="font-bold text-foreground/80 leading-normal">{ev.key_investors}</span>
                          </div>
                        )}

                        {ev.confirmed_attendees && (
                          <div className="p-2.5 rounded-lg bg-emerald-500/5 border border-emerald-500/10 text-xs">
                            <span className="font-black uppercase text-[9px] tracking-wider text-emerald-600 dark:text-emerald-400 block mb-0.5">⭐ Confirmed High-Value Attendees</span>
                            <span className="font-bold text-foreground/80 leading-normal">{ev.confirmed_attendees}</span>
                          </div>
                        )}

                        {ev.tips && (
                          <div className="p-3 rounded-lg bg-accent/5 border border-accent/10 text-xs">
                            <span className="font-black uppercase text-[9px] tracking-wider text-accent block mb-0.5">💡 Strategy Tip</span>
                            <p className="text-muted-foreground leading-relaxed italic">"{ev.tips}"</p>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="mt-6 pt-4 border-t border-border/60 flex items-center justify-between">
                      <Button
                        variant="outline"
                        size="sm"
                        className="rounded-lg h-9 text-xs font-bold gap-1 border-2"
                        onClick={() => {
                          window.open(getGoogleCalendarLink(ev), "_blank");
                        }}
                      >
                        Add to Calendar
                      </Button>
                      <Button
                        size="sm"
                        className="rounded-lg h-9 text-xs font-black px-5 gap-1.5"
                        onClick={() => window.open(ev.link, "_blank")}
                      >
                        Get Tickets <ChevronRight className="h-4 w-4" />
                      </Button>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        {!isAdvisor && (
          <TabsContent value="mine" className="mt-6">
            {(myRegistrations as any[]).length === 0 ? (
              <Card className="p-12 text-center">
                <Calendar className="h-10 w-10 text-muted-foreground mx-auto mb-3 opacity-30" />
                <h3 className="font-semibold text-base mb-1">No registrations yet</h3>
                <p className="text-muted-foreground text-sm">Browse upcoming sessions and register to learn from advisors live.</p>
              </Card>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {(myRegistrations as any[]).map((s: any) => (
                  <SessionCard
                    key={s.id}
                    session={s}
                    isAdvisor={false}
                  />
                ))}
              </div>
            )}
          </TabsContent>
        )}

        <TabsContent value="peer-directory" className="mt-6 space-y-6">
          <div className="p-6 rounded-[16px] bg-primary/5 border border-primary/15 space-y-3 relative overflow-hidden backdrop-blur-md">
             <div className="absolute top-0 right-0 p-8 text-primary/10 opacity-30 pointer-events-none">
               <Users className="h-32 w-32 translate-x-12 -translate-y-12" />
             </div>
             <h3 className="font-sans font-black text-xl text-foreground flex items-center gap-2 relative z-10">
               Cohort Directory
             </h3>
             <p className="text-sm text-muted-foreground leading-relaxed max-w-2xl relative z-10">
               Connect with founders in your cohort. Warm intros and peer learning are some of the highest ROI activities you can do.
             </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {MOCK_PEERS.map(peer => (
               <Card key={peer.id} className="p-5 flex flex-col hover:border-primary/40 transition-all border border-border/80 relative overflow-hidden group">
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div>
                       <h4 className="font-bold text-lg leading-tight">{peer.name}</h4>
                       <p className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5"><Globe className="h-3.5 w-3.5" /> {peer.location}</p>
                    </div>
                    <Button variant="ghost" size="icon" className="h-8 w-8 text-blue-500 hover:text-blue-600 hover:bg-blue-50 shrink-0" onClick={() => window.open(peer.linkedin, "_blank")}>
                      <Linkedin className="h-4 w-4" />
                    </Button>
                  </div>
                  <div className="space-y-1 mb-4">
                     <p className="text-sm"><strong>{peer.startup}</strong></p>
                     <p className="text-xs text-muted-foreground">{peer.sector} · {peer.stage}</p>
                  </div>
                  <div className="mt-auto pt-3 border-t border-border/60">
                     <Button size="sm" variant="outline" className="w-full gap-2 border-primary/20 hover:bg-primary/5" onClick={() => {
                        window.open(`mailto:hello@${peer.startup.toLowerCase()}.com?subject=VP Cohort Connect: ${peer.startup}`, "_blank");
                     }}>
                        <MessageSquare className="h-3.5 w-3.5" /> DM Founder
                     </Button>
                  </div>
               </Card>
            ))}
          </div>
        </TabsContent>
      </Tabs>

      {showCreate && (
        <CreateSessionModal
          onClose={() => setShowCreate(false)}
          onCreated={refetch}
        />
      )}
    </div>
  );
}
