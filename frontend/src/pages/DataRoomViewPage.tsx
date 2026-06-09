import { useState, useEffect } from "react";
import { useParams } from "react-router-dom";
import {
  Building2, FileText, FileSpreadsheet, FileCode, FolderOpen,
  Lock, CheckCircle2, Loader2, Eye, Download, Shield, AlertCircle,
  BarChart2, Users, Globe, TrendingUp, Cpu, ShieldCheck, Star
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/lib/utils";

// ── Types ─────────────────────────────────────────────────────────────────────

interface RoomFile {
  id: string;
  filename: string;
  display_name: string;
  description?: string;
  file_type: string;
  file_size: number;
  category: string;
  section: string;
  is_featured: boolean;
  created_at: string;
}

interface RoomData {
  share_id: string;
  token: string;
  label?: string;
  investor_name?: string;
  investor_firm?: string;
  requires_nda: boolean;
  nda_accepted: boolean;
  nda_required: boolean;
  startup_name: string;
  files: RoomFile[];
  total_files: number;
}

// ── Section config ────────────────────────────────────────────────────────────

const SECTIONS = [
  { key: "overview",   label: "Company Overview", icon: Building2 },
  { key: "financials", label: "Financials",        icon: BarChart2 },
  { key: "legal",      label: "Legal",             icon: ShieldCheck },
  { key: "team",       label: "Team",              icon: Users },
  { key: "product",    label: "Product",           icon: Cpu },
  { key: "market",     label: "Market",            icon: Globe },
  { key: "traction",   label: "Traction",          icon: TrendingUp },
  { key: "other",      label: "Other",             icon: FolderOpen },
];

// ── Helpers ───────────────────────────────────────────────────────────────────

function fileIcon(fileType: string) {
  if (fileType?.includes("pdf")) return <FileText className="h-5 w-5 text-red-400" />;
  if (fileType?.includes("sheet") || fileType?.includes("excel") || fileType?.includes("xlsx"))
    return <FileSpreadsheet className="h-5 w-5 text-green-400" />;
  if (fileType?.includes("csv")) return <FileSpreadsheet className="h-5 w-5 text-teal-400" />;
  return <FileText className="h-5 w-5 text-muted-foreground" />;
}

function fmtBytes(b: number) {
  if (!b) return "—";
  if (b < 1048576) return `${(b / 1024).toFixed(0)} KB`;
  return `${(b / 1048576).toFixed(1)} MB`;
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function DataRoomViewPage() {
  const { token } = useParams<{ token: string }>();
  const [room, setRoom] = useState<RoomData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<string>("all");
  const [ndaName, setNdaName] = useState("");
  const [ndaEmail, setNdaEmail] = useState("");
  const [acceptingNda, setAcceptingNda] = useState(false);
  const [ndaDone, setNdaDone] = useState(false);

  useEffect(() => {
    if (token) loadRoom();
  }, [token]);

  const loadRoom = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiClient.get<RoomData>(`/vault/dataroom/view/${token}`);
      setRoom(data);
      // Log room_open event
      apiClient.post(`/vault/dataroom/view/${token}/log`, { event: "room_open" }).catch(() => {});
    } catch (err: any) {
      setError(err?.message || "This data room could not be loaded.");
    } finally {
      setLoading(false);
    }
  };

  const handleAcceptNda = async () => {
    if (!ndaName.trim()) return;
    setAcceptingNda(true);
    try {
      await apiClient.post(`/vault/dataroom/view/${token}/nda`, {
        viewer_name: ndaName,
        viewer_email: ndaEmail || undefined,
      });
      setNdaDone(true);
      // Reload room to get files
      await loadRoom();
    } catch {
      setError("Failed to accept NDA. Please try again.");
    } finally {
      setAcceptingNda(false);
    }
  };

  // ── Loading / error states ────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (error || !room) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background px-4">
        <div className="text-center max-w-sm space-y-3">
          <AlertCircle className="h-12 w-12 text-destructive mx-auto" />
          <h1 className="text-xl font-bold">Data Room Unavailable</h1>
          <p className="text-sm text-muted-foreground">{error || "This link is invalid or has been deactivated."}</p>
        </div>
      </div>
    );
  }

  // ── NDA Gate ──────────────────────────────────────────────────────────────

  if (room.nda_required && !ndaDone) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background px-4">
        <Card className="w-full max-w-md p-8 space-y-6">
          <div className="text-center space-y-2">
            <div className="flex items-center justify-center h-14 w-14 rounded-full bg-purple-500/10 mx-auto">
              <Shield className="h-7 w-7 text-purple-500" />
            </div>
            <h1 className="text-xl font-black">{room.startup_name || "Data Room"}</h1>
            <p className="text-sm text-muted-foreground">
              This data room requires you to acknowledge a Non-Disclosure Agreement before accessing documents.
            </p>
          </div>
          <div className="space-y-3">
            <div>
              <Label>Your Full Name <span className="text-destructive">*</span></Label>
              <Input value={ndaName} onChange={e => setNdaName(e.target.value)} placeholder="Enter your full name" />
            </div>
            <div>
              <Label>Email Address <span className="text-muted-foreground text-xs">(optional)</span></Label>
              <Input type="email" value={ndaEmail} onChange={e => setNdaEmail(e.target.value)} placeholder="your@email.com" />
            </div>
          </div>
          <div className="text-xs text-muted-foreground bg-muted/40 rounded-lg p-3">
            By clicking "Agree & Access", you acknowledge that all materials in this data room are confidential and proprietary. You agree not to disclose, copy, or use any information for any purpose other than evaluating a potential investment.
          </div>
          <Button className="w-full" onClick={handleAcceptNda} disabled={acceptingNda || !ndaName.trim()}>
            {acceptingNda ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Lock className="h-4 w-4 mr-2" />}
            Agree & Access Data Room
          </Button>
        </Card>
      </div>
    );
  }

  // ── Room view ─────────────────────────────────────────────────────────────

  const sectionKeys = [...new Set(room.files.map(f => f.section || "other"))];
  const filteredFiles = activeSection === "all" ? room.files : room.files.filter(f => (f.section || "other") === activeSection);
  const featuredFiles = room.files.filter(f => f.is_featured);

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="border-b border-border/60 bg-card/50 backdrop-blur sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-4 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-lg font-black">{room.startup_name || "Data Room"}</h1>
            <p className="text-xs text-muted-foreground">{room.total_files} document{room.total_files !== 1 ? "s" : ""} available</p>
          </div>
          <div className="flex items-center gap-2">
            {room.nda_accepted && (
              <Badge variant="outline" className="text-[10px] border-purple-500/40 text-purple-400 gap-1">
                <CheckCircle2 className="h-2.5 w-2.5" /> NDA Signed
              </Badge>
            )}
            <Badge variant="outline" className="text-[10px] gap-1">
              <Eye className="h-2.5 w-2.5" /> Confidential
            </Badge>
          </div>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 py-6">
        <div className="grid grid-cols-1 lg:grid-cols-[200px_1fr] gap-6">
          {/* Sidebar */}
          <div className="space-y-1">
            <button
              onClick={() => setActiveSection("all")}
              className={cn("w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors", activeSection === "all" ? "bg-primary/10 text-primary" : "hover:bg-muted/60 text-muted-foreground")}
            >
              <FolderOpen className="h-4 w-4" />
              All Documents
              <span className="ml-auto text-xs opacity-60">{room.files.length}</span>
            </button>
            {SECTIONS.filter(s => sectionKeys.includes(s.key)).map(s => {
              const count = room.files.filter(f => (f.section || "other") === s.key).length;
              return (
                <button
                  key={s.key}
                  onClick={() => setActiveSection(s.key)}
                  className={cn("w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors", activeSection === s.key ? "bg-primary/10 text-primary" : "hover:bg-muted/60 text-muted-foreground")}
                >
                  <s.icon className="h-4 w-4" />
                  {s.label}
                  <span className="ml-auto text-xs opacity-60">{count}</span>
                </button>
              );
            })}
          </div>

          {/* Files */}
          <div className="space-y-4">
            {/* Featured */}
            {activeSection === "all" && featuredFiles.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground flex items-center gap-1">
                  <Star className="h-3 w-3 text-yellow-500" /> Featured
                </p>
                {featuredFiles.map(file => (
                  <FileCard key={file.id} file={file} token={token!} />
                ))}
              </div>
            )}

            {/* All / filtered */}
            {(activeSection !== "all" || featuredFiles.length < filteredFiles.length) && (
              <div className="space-y-2">
                {activeSection === "all" && featuredFiles.length > 0 && (
                  <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">All Documents</p>
                )}
                {filteredFiles
                  .filter(f => activeSection !== "all" || !f.is_featured)
                  .map(file => (
                    <FileCard key={file.id} file={file} token={token!} />
                  ))}
              </div>
            )}

            {filteredFiles.length === 0 && (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <FolderOpen className="h-10 w-10 text-muted-foreground/40 mb-3" />
                <p className="text-muted-foreground">No documents in this section</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="border-t border-border/40 mt-12 py-4 text-center text-xs text-muted-foreground/50">
        Powered by VenturePrep · All materials are confidential
      </div>
    </div>
  );
}

// ── File Card ─────────────────────────────────────────────────────────────────

function FileCard({ file, token }: { file: RoomFile; token: string }) {
  const logView = () => {
    apiClient.post(`/vault/dataroom/view/${token}/log`, {
      event: "file_view",
      files_viewed: [file.id],
    }).catch(() => {});
  };

  return (
    <div
      className="flex items-start gap-3 p-4 rounded-xl border border-border/60 hover:border-primary/20 hover:bg-primary/[0.02] transition-colors cursor-pointer group"
      onClick={logView}
    >
      <div className="mt-0.5 flex-shrink-0">{fileIcon(file.file_type)}</div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <p className="font-medium text-sm truncate">{file.display_name || file.filename}</p>
          {file.is_featured && <Star className="h-3 w-3 text-yellow-500 fill-yellow-500 flex-shrink-0" />}
        </div>
        {file.description && <p className="text-xs text-muted-foreground mt-0.5">{file.description}</p>}
        <p className="text-[10px] text-muted-foreground/50 mt-1">{fmtBytes(file.file_size)}</p>
      </div>
      <Eye className="h-4 w-4 text-muted-foreground/40 group-hover:text-primary/60 transition-colors flex-shrink-0 mt-0.5" />
    </div>
  );
}
