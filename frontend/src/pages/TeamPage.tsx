import { useState } from "react";
import {
  Users,
  Plus,
  Edit2,
  Trash2,
  ExternalLink,
  Trophy,
  Loader2,
  UserPlus,
  X,
  Save,
  Globe,
} from "lucide-react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";

// ── Types ─────────────────────────────────────────────────────────────────────
interface TeamMember {
  id: string;
  full_name: string;
  role: string;
  bio?: string;
  key_win?: string;
  linkedin_url?: string;
  order_index: number;
  created_at: string;
}

interface TeamMemberFormData {
  full_name: string;
  role: string;
  bio: string;
  key_win: string;
  linkedin_url: string;
}

const EMPTY_FORM: TeamMemberFormData = {
  full_name: "",
  role: "",
  bio: "",
  key_win: "",
  linkedin_url: "",
};

// ── Avatar helper ─────────────────────────────────────────────────────────────
function getInitials(name: string): string {
  return name
    .split(" ")
    .slice(0, 2)
    .map((n) => n[0]?.toUpperCase() ?? "")
    .join("");
}

// Deterministic colour from name
const AVATAR_COLORS = [
  "bg-violet-500",
  "bg-blue-500",
  "bg-emerald-500",
  "bg-amber-500",
  "bg-rose-500",
  "bg-indigo-500",
  "bg-teal-500",
  "bg-orange-500",
];

function avatarColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) & 0xffff;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

// ── Skeleton cards ────────────────────────────────────────────────────────────
function TeamCardSkeleton() {
  return (
    <Card className="p-6 space-y-4">
      <div className="flex items-start gap-4">
        <Skeleton className="h-14 w-14 rounded-full shrink-0" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-5 w-3/4" />
          <Skeleton className="h-4 w-1/3" />
        </div>
      </div>
      <Skeleton className="h-3 w-full" />
      <Skeleton className="h-3 w-5/6" />
      <div className="flex gap-2 pt-2">
        <Skeleton className="h-8 w-16 rounded-md" />
        <Skeleton className="h-8 w-16 rounded-md" />
      </div>
    </Card>
  );
}

// ── Team member card ──────────────────────────────────────────────────────────
interface TeamMemberCardProps {
  member: TeamMember;
  onEdit: (member: TeamMember) => void;
  onDelete: (id: string) => void;
  isDeleting: boolean;
}

function TeamMemberCard({ member, onEdit, onDelete, isDeleting }: TeamMemberCardProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);

  const handleDeleteClick = () => {
    if (confirmDelete) {
      onDelete(member.id);
      setConfirmDelete(false);
    } else {
      setConfirmDelete(true);
      // Auto-reset after 3 seconds
      setTimeout(() => setConfirmDelete(false), 3000);
    }
  };

  return (
    <Card className="p-6 flex flex-col h-full hover:shadow-none transition-all border-border hover:border-primary/50 group">
      {/* ── Header ─────────────────────────────────────────────────────── */}
      <div className="flex items-start gap-4 mb-4">
        <div
          className={`h-14 w-14 rounded-full flex items-center justify-center text-white font-sans font-bold text-lg shrink-0 ${avatarColor(
            member.full_name
          )}`}
        >
          {getInitials(member.full_name)}
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="font-sans font-bold text-lg leading-tight truncate">
            {member.full_name}
          </h3>
          <Badge
            variant="outline"
            className="mt-1 text-xs bg-primary/10 text-primary border-primary/20"
          >
            {member.role}
          </Badge>
        </div>
      </div>

      {/* ── Bio ────────────────────────────────────────────────────────── */}
      {member.bio && (
        <p className="text-sm text-muted-foreground line-clamp-3 mb-3 flex-1 leading-relaxed">
          {member.bio}
        </p>
      )}

      {/* ── Key win ────────────────────────────────────────────────────── */}
      {member.key_win && (
        <div className="flex items-start gap-2 bg-amber-50 dark:bg-amber-500/10 border border-amber-200/60 dark:border-amber-500/20 rounded-lg px-3 py-2 mb-4">
          <Trophy className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
          <p className="text-xs text-amber-800 dark:text-amber-300 leading-snug font-medium">
            {member.key_win}
          </p>
        </div>
      )}

      {/* ── LinkedIn ───────────────────────────────────────────────────── */}
      {member.linkedin_url && (
        <a
          href={member.linkedin_url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-primary transition-colors mb-4"
        >
          <Globe className="h-3.5 w-3.5" />
          <span>LinkedIn Profile</span>
          <ExternalLink className="h-3 w-3" />
        </a>
      )}

      {/* ── Actions ────────────────────────────────────────────────────── */}
      <div className="flex gap-2 mt-auto pt-3 border-t border-border/50">
        <Button
          variant="outline"
          size="sm"
          className="gap-1.5 flex-1"
          onClick={() => onEdit(member)}
        >
          <Edit2 className="h-3.5 w-3.5" />
          Edit
        </Button>
        <Button
          variant={confirmDelete ? "destructive" : "outline"}
          size="sm"
          className="gap-1.5 flex-1"
          onClick={handleDeleteClick}
          disabled={isDeleting}
        >
          {isDeleting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : confirmDelete ? (
            <>
              <X className="h-3.5 w-3.5" />
              Confirm?
            </>
          ) : (
            <>
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </>
          )}
        </Button>
      </div>
    </Card>
  );
}

// ── Member form inside Sheet ──────────────────────────────────────────────────
interface MemberFormProps {
  form: TeamMemberFormData;
  onChange: (field: keyof TeamMemberFormData, value: string) => void;
  onSubmit: () => void;
  onClose: () => void;
  isEditing: boolean;
  isSubmitting: boolean;
}

function MemberForm({
  form,
  onChange,
  onSubmit,
  onClose,
  isEditing,
  isSubmitting,
}: MemberFormProps) {
  const isValid = form.full_name.trim() !== "" && form.role.trim() !== "";

  return (
    <div className="flex flex-col h-full">
      <SheetHeader className="mb-6">
        <SheetTitle className="font-sans font-bold text-xl flex items-center gap-2">
          <UserPlus className="h-5 w-5 text-primary" />
          {isEditing ? "Edit Team Member" : "Add Team Member"}
        </SheetTitle>
        <SheetDescription>
          {isEditing
            ? "Update this team member's details."
            : "Add a new member to your founding team profile."}
        </SheetDescription>
      </SheetHeader>

      <div className="flex-1 space-y-5 overflow-y-auto pr-1">
        {/* Full name */}
        <div className="space-y-1.5">
          <Label htmlFor="full_name">
            Full Name <span className="text-destructive">*</span>
          </Label>
          <Input
            id="full_name"
            placeholder="e.g. Amara Diallo"
            value={form.full_name}
            onChange={(e) => onChange("full_name", e.target.value)}
          />
        </div>

        {/* Role */}
        <div className="space-y-1.5">
          <Label htmlFor="role">
            Role / Title <span className="text-destructive">*</span>
          </Label>
          <Input
            id="role"
            placeholder="e.g. CEO & Co-Founder"
            value={form.role}
            onChange={(e) => onChange("role", e.target.value)}
          />
        </div>

        {/* Bio */}
        <div className="space-y-1.5">
          <Label htmlFor="bio">Bio</Label>
          <Textarea
            id="bio"
            placeholder="Brief background — expertise, previous roles, domain authority..."
            rows={4}
            value={form.bio}
            onChange={(e) => onChange("bio", e.target.value)}
            className="resize-none"
          />
        </div>

        {/* Key win */}
        <div className="space-y-1.5">
          <Label htmlFor="key_win" className="flex items-center gap-1.5">
            <Trophy className="h-3.5 w-3.5 text-amber-500" />
            Biggest Win
          </Label>
          <Input
            id="key_win"
            placeholder="e.g. $1M revenue, exited SaaS, raised Series A"
            value={form.key_win}
            onChange={(e) => onChange("key_win", e.target.value)}
          />
        </div>

        {/* LinkedIn */}
        <div className="space-y-1.5">
          <Label htmlFor="linkedin_url" className="flex items-center gap-1.5">
            <Globe className="h-3.5 w-3.5 text-muted-foreground" />
            LinkedIn URL
          </Label>
          <Input
            id="linkedin_url"
            placeholder="https://linkedin.com/in/username"
            value={form.linkedin_url}
            onChange={(e) => onChange("linkedin_url", e.target.value)}
          />
        </div>
      </div>

      {/* Footer actions */}
      <div className="flex gap-3 pt-6 mt-6 border-t border-border">
        <Button variant="outline" className="flex-1" onClick={onClose}>
          <X className="h-4 w-4 mr-1.5" />
          Cancel
        </Button>
        <Button
          className="flex-1 gap-2"
          onClick={onSubmit}
          disabled={!isValid || isSubmitting}
        >
          {isSubmitting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}
          {isEditing ? "Save Changes" : "Add Member"}
        </Button>
      </div>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function TeamPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<TeamMember | null>(null);
  const [form, setForm] = useState<TeamMemberFormData>(EMPTY_FORM);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // ── Fetch ────────────────────────────────────────────────────────────────
  const { data: members = [], isLoading } = useQuery<TeamMember[]>({
    queryKey: ["team"],
    queryFn: () => apiClient.get<TeamMember[]>("/team"),
    staleTime: 60_000,
  });

  // ── Mutations ────────────────────────────────────────────────────────────
  const createMutation = useMutation({
    mutationFn: (body: Omit<TeamMemberFormData, "bio" | "key_win" | "linkedin_url"> & Partial<TeamMemberFormData>) =>
      apiClient.post<TeamMember>("/team", body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["team"] });
      toast({ title: "Team member added", description: `${form.full_name} has been added to your team.` });
      closeSheet();
    },
    onError: () => {
      toast({ title: "Failed to add member", variant: "destructive" });
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Partial<TeamMemberFormData> }) =>
      apiClient.put<TeamMember>(`/team/${id}`, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["team"] });
      toast({ title: "Team member updated", description: `${form.full_name}'s profile has been saved.` });
      closeSheet();
    },
    onError: () => {
      toast({ title: "Failed to update member", variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiClient.delete(`/team/${id}`),
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: ["team"] });
      toast({ title: "Team member removed" });
      if (deletingId === id) setDeletingId(null);
    },
    onError: () => {
      setDeletingId(null);
      toast({ title: "Failed to delete member", variant: "destructive" });
    },
  });

  // ── Handlers ─────────────────────────────────────────────────────────────
  const openAddSheet = () => {
    setEditingMember(null);
    setForm(EMPTY_FORM);
    setSheetOpen(true);
  };

  const openEditSheet = (member: TeamMember) => {
    setEditingMember(member);
    setForm({
      full_name: member.full_name,
      role: member.role,
      bio: member.bio ?? "",
      key_win: member.key_win ?? "",
      linkedin_url: member.linkedin_url ?? "",
    });
    setSheetOpen(true);
  };

  const closeSheet = () => {
    setSheetOpen(false);
    setEditingMember(null);
    setForm(EMPTY_FORM);
  };

  const handleFormChange = (field: keyof TeamMemberFormData, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = () => {
    const body = {
      full_name: form.full_name.trim(),
      role: form.role.trim(),
      ...(form.bio.trim() && { bio: form.bio.trim() }),
      ...(form.key_win.trim() && { key_win: form.key_win.trim() }),
      ...(form.linkedin_url.trim() && { linkedin_url: form.linkedin_url.trim() }),
    };

    if (editingMember) {
      updateMutation.mutate({ id: editingMember.id, body });
    } else {
      createMutation.mutate(body);
    }
  };

  const handleDelete = (id: string) => {
    setDeletingId(id);
    deleteMutation.mutate(id);
  };

  const handleAutofillDeck = () => {
    toast({
      title: "Team profiles queued",
      description: "Team profiles will be used when generating your next deck section.",
    });
  };

  const isSubmitting = createMutation.isPending || updateMutation.isPending;

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="max-w-5xl mx-auto w-full space-y-8 animate-fade-in pb-12">
      {/* ── Page header ──────────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-sans text-2xl lg:text-3xl font-bold flex items-center gap-2">
            <Users className="h-7 w-7 text-primary" />
            Team
          </h1>
          <p className="text-muted-foreground mt-1">
            {isLoading ? (
              <Skeleton className="h-4 w-32 inline-block" />
            ) : (
              <>
                <span className="font-semibold text-foreground">{members.length}</span>{" "}
                team member{members.length !== 1 ? "s" : ""}
              </>
            )}
          </p>
        </div>
        <div className="flex gap-3">
          <Button variant="outline" onClick={handleAutofillDeck} className="gap-2">
            <Trophy className="h-4 w-4 text-primary" />
            Auto-fill Deck
          </Button>
          <Button onClick={openAddSheet} className="gap-2">
            <Plus className="h-4 w-4" />
            Add Member
          </Button>
        </div>
      </div>

      {/* ── Content ──────────────────────────────────────────────────────── */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <TeamCardSkeleton key={i} />
          ))}
        </div>
      ) : members.length === 0 ? (
        /* ── Empty state ───────────────────────────────────────────────── */
        <div className="flex flex-col items-center justify-center py-24 text-center bg-card border border-dashed border-border rounded-[8px]">
          <div className="h-20 w-20 rounded-full bg-primary/10 flex items-center justify-center mb-5">
            <Users className="h-10 w-10 text-primary opacity-60" />
          </div>
          <h2 className="font-sans font-bold text-xl mb-2">Build your team profile</h2>
          <p className="text-muted-foreground text-sm max-w-sm mb-6 leading-relaxed">
            Add your co-founders and key team members. Investors always ask about the team —
            give yours the spotlight it deserves.
          </p>
          <Button onClick={openAddSheet} size="lg" className="gap-2">
            <UserPlus className="h-5 w-5" />
            Add Your First Member
          </Button>
        </div>
      ) : (
        /* ── Team grid ─────────────────────────────────────────────────── */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {members.map((member) => (
            <TeamMemberCard
              key={member.id}
              member={member}
              onEdit={openEditSheet}
              onDelete={handleDelete}
              isDeleting={deletingId === member.id && deleteMutation.isPending}
            />
          ))}
          {/* ── Add new card shortcut ─────────────────────────────────── */}
          <button
            onClick={openAddSheet}
            className="rounded-[8px] border-2 border-dashed border-border hover:border-primary/50 bg-card hover:bg-primary/5 transition-all p-6 flex flex-col items-center justify-center gap-3 text-muted-foreground hover:text-primary min-h-[200px] group"
          >
            <div className="h-12 w-12 rounded-full border-2 border-dashed border-current flex items-center justify-center group-hover:scale-110 transition-transform">
              <Plus className="h-6 w-6" />
            </div>
            <span className="text-sm font-medium">Add team member</span>
          </button>
        </div>
      )}

      {/* ── Floating add button (mobile) ──────────────────────────────────── */}
      <Button
        onClick={openAddSheet}
        size="lg"
        className="fixed bottom-6 right-6 h-14 w-14 rounded-full shadow-none sm:hidden p-0 z-40"
        aria-label="Add team member"
      >
        <Plus className="h-6 w-6" />
      </Button>

      {/* ── Slide-over sheet ──────────────────────────────────────────────── */}
      <Sheet open={sheetOpen} onOpenChange={(open) => { if (!open) closeSheet(); }}>
        <SheetContent side="right" className="w-full sm:max-w-md flex flex-col">
          <MemberForm
            form={form}
            onChange={handleFormChange}
            onSubmit={handleSubmit}
            onClose={closeSheet}
            isEditing={!!editingMember}
            isSubmitting={isSubmitting}
          />
        </SheetContent>
      </Sheet>
    </div>
  );
}
