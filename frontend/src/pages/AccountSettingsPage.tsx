import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Settings, User, Bell, CreditCard, Trash2, Loader2, Monitor, PanelLeft, CheckCircle2 } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { useAuthStore } from "@/stores/auth-store";
import { PillNavPreview, SidebarNavPreview } from "@/components/onboarding/LayoutOnboarding";
import { cn } from "@/lib/utils";
import { InvestorVisibilityCard } from "@/components/settings/InvestorVisibilityCard";
import { NudgesSwitch } from "@/components/settings/NudgesSwitch";

interface NotificationPrefs {
  email_deck_analysis: boolean;
  email_advisor_updates: boolean;
  email_score_changes: boolean;
}

interface AccountSettings {
  full_name: string;
  email: string;
  notification_preferences: NotificationPrefs;
  subscription?: { plan: string; status: string };
}

export default function AccountSettingsPage() {
  const { toast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const logout = useAuthStore((s) => s.logout);
  const user = useAuthStore((s) => s.user);

  const { data: settings, isLoading } = useQuery({
    queryKey: ["accountSettings"],
    queryFn: () => apiClient.get<AccountSettings>("/account/settings"),
  });

  const [fullName, setFullName] = useState("");
  const [prefs, setPrefs] = useState<NotificationPrefs>({
    email_deck_analysis: true,
    email_advisor_updates: true,
    email_score_changes: true,
  });
  const [deleteConfirming, setDeleteConfirming] = useState(false);

  // Layout preference (pill nav vs. sidebar) lives in localStorage only, read
  // once at mount by AppLayout's own hook -- there's no shared store, so a
  // change here can't reactively repaint the live nav. A full reload is the
  // simplest reliable way to actually apply it, same tradeoff other purely
  // localStorage-driven prefs in this app already accept.
  const [navLayout, setNavLayout] = useState<"pill" | "sidebar">(
    () => (localStorage.getItem("vp-layout") as "pill" | "sidebar") || "pill"
  );
  const applyNavLayout = (value: "pill" | "sidebar") => {
    if (value === navLayout) return;
    setNavLayout(value);
    localStorage.setItem("vp-layout", value);
    toast({ title: "Navigation style updated", description: "Reloading to apply..." });
    setTimeout(() => window.location.reload(), 600);
  };

  useEffect(() => {
    if (settings) {
      setFullName(settings.full_name || "");
      setPrefs(settings.notification_preferences);
    }
  }, [settings]);

  const saveProfile = useMutation({
    mutationFn: () => apiClient.put("/account/settings", { full_name: fullName }),
    onSuccess: () => {
      toast({ title: "Saved", description: "Your profile has been updated." });
      queryClient.invalidateQueries({ queryKey: ["accountSettings"] });
    },
    onError: (err: any) => {
      toast({ title: "Save failed", description: err?.detail || err?.message, variant: "destructive" });
    },
  });

  const savePrefs = useMutation({
    mutationFn: (next: NotificationPrefs) => apiClient.put("/account/settings", { notification_preferences: next }),
    onError: (err: any) => {
      toast({ title: "Couldn't save preference", description: err?.detail || err?.message, variant: "destructive" });
      // Revert to last known-good state from the server on failure.
      queryClient.invalidateQueries({ queryKey: ["accountSettings"] });
    },
  });

  const handlePrefToggle = (key: keyof NotificationPrefs, value: boolean) => {
    const next = { ...prefs, [key]: value };
    setPrefs(next);
    savePrefs.mutate(next);
  };

  const deleteAccount = useMutation({
    mutationFn: () => apiClient.delete("/account/delete"),
    onSuccess: () => {
      toast({ title: "Account deleted", description: "Your account and data have been removed." });
      logout();
      navigate("/");
    },
    onError: (err: any) => {
      toast({ title: "Delete failed", description: err?.detail || err?.message, variant: "destructive" });
      setDeleteConfirming(false);
    },
  });

  return (
    <div className="max-w-3xl mx-auto space-y-6 animate-fade-in">
      <div>
        <h1 className="font-sans text-2xl lg:text-3xl font-bold">Account Settings</h1>
        <p className="text-muted-foreground mt-1">Manage your profile and preferences</p>
      </div>

      <Tabs defaultValue="profile">
        <TabsList>
          <TabsTrigger value="profile" className="gap-2"><User className="h-4 w-4" /> Profile</TabsTrigger>
          <TabsTrigger value="notifications" className="gap-2"><Bell className="h-4 w-4" /> Notifications</TabsTrigger>
          <TabsTrigger value="billing" className="gap-2"><CreditCard className="h-4 w-4" /> Billing</TabsTrigger>
        </TabsList>

        <TabsContent value="profile" className="mt-6 space-y-6">
          <Card className="p-6 space-y-4">
            {isLoading ? (
              <div className="flex items-center gap-2 text-muted-foreground text-sm py-4">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading...
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Full Name</Label>
                    <Input placeholder="Your name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
                  </div>
                  <div className="space-y-2">
                    <Label>Email</Label>
                    <Input placeholder="you@example.com" value={settings?.email || ""} disabled />
                  </div>
                </div>
                <Button onClick={() => saveProfile.mutate()} disabled={saveProfile.isPending}>
                  {saveProfile.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                  Save Changes
                </Button>
              </>
            )}
          </Card>

          {(user?.role ?? "founder") === "founder" && <InvestorVisibilityCard />}

          <Card className="p-6 space-y-4">
            <div>
              <h3 className="font-sans font-semibold">Navigation Style</h3>
              <p className="text-sm text-muted-foreground mt-0.5">Switch anytime — takes a moment to reload.</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <button
                type="button"
                onClick={() => applyNavLayout("pill")}
                className={cn(
                  "flex flex-col gap-3 p-4 rounded-[8px] border-2 transition-all text-left",
                  navLayout === "pill" ? "border-accent bg-accent/5" : "border-border hover:border-accent/30 hover:bg-muted/50"
                )}
              >
                <PillNavPreview active={navLayout === "pill"} />
                <div className="flex items-center justify-between">
                  <div className={cn("h-8 w-8 rounded-[8px] flex items-center justify-center shrink-0", navLayout === "pill" ? "bg-accent text-black" : "bg-secondary")}>
                    <Monitor className="h-4 w-4" />
                  </div>
                  {navLayout === "pill" && <CheckCircle2 className="h-5 w-5 text-accent shrink-0" />}
                </div>
                <p className="text-sm font-bold italic">Focus Bar (Dynamic Pill)</p>
              </button>

              <button
                type="button"
                onClick={() => applyNavLayout("sidebar")}
                className={cn(
                  "flex flex-col gap-3 p-4 rounded-[8px] border-2 transition-all text-left",
                  navLayout === "sidebar" ? "border-accent bg-accent/5" : "border-border hover:border-accent/30 hover:bg-muted/50"
                )}
              >
                <SidebarNavPreview active={navLayout === "sidebar"} />
                <div className="flex items-center justify-between">
                  <div className={cn("h-8 w-8 rounded-[8px] flex items-center justify-center shrink-0", navLayout === "sidebar" ? "bg-accent text-black" : "bg-secondary")}>
                    <PanelLeft className="h-4 w-4" />
                  </div>
                  {navLayout === "sidebar" && <CheckCircle2 className="h-5 w-5 text-accent shrink-0" />}
                </div>
                <p className="text-sm font-bold italic">System Sidebar</p>
              </button>
            </div>
          </Card>

          <Card className="p-6 border-destructive/30">
            <h3 className="font-sans font-semibold text-destructive mb-2">Danger Zone</h3>
            <p className="text-sm text-muted-foreground mb-4">
              Permanently delete your account and all associated data. This action cannot be undone.
            </p>
            {deleteConfirming ? (
              <div className="flex flex-col sm:flex-row gap-2 items-start sm:items-center">
                <p className="text-sm font-medium">Are you sure? This can't be undone.</p>
                <div className="flex gap-2">
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => deleteAccount.mutate()}
                    disabled={deleteAccount.isPending}
                  >
                    {deleteAccount.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                    Yes, delete my account
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setDeleteConfirming(false)}>Cancel</Button>
                </div>
              </div>
            ) : (
              <Button variant="destructive" className="gap-2" onClick={() => setDeleteConfirming(true)}>
                <Trash2 className="h-4 w-4" />
                Delete Account
              </Button>
            )}
          </Card>
        </TabsContent>

        <TabsContent value="notifications" className="mt-6">
          <Card className="p-6 space-y-4">
            <NudgesSwitch />
            <Separator />
            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium text-sm">Deck analysis complete</p>
                <p className="text-xs text-muted-foreground">Email when your deck analysis is ready</p>
              </div>
              <Switch checked={prefs.email_deck_analysis} onCheckedChange={(v) => handlePrefToggle("email_deck_analysis", v)} />
            </div>
            <Separator />
            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium text-sm">Advisor updates</p>
                <p className="text-xs text-muted-foreground">Email for advisor job status changes</p>
              </div>
              <Switch checked={prefs.email_advisor_updates} onCheckedChange={(v) => handlePrefToggle("email_advisor_updates", v)} />
            </div>
            <Separator />
            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium text-sm">Score changes</p>
                <p className="text-xs text-muted-foreground">Email when your readiness score changes</p>
              </div>
              <Switch checked={prefs.email_score_changes} onCheckedChange={(v) => handlePrefToggle("email_score_changes", v)} />
            </div>
          </Card>
        </TabsContent>

        <TabsContent value="billing" className="mt-6">
          <Card className="p-6">
            <h3 className="font-sans font-semibold mb-2">Current Plan</h3>
            <p className="text-sm text-muted-foreground mb-4">
              VenturePrep is pay as you go, not a subscription. Buy a package for the days you need it — Day Access is KES 100 — with M-Pesa or a card.
            </p>
            <Button className="gap-2" onClick={() => navigate("/credits")}>
              <CreditCard className="h-4 w-4" />
              See packages
            </Button>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
