import { useUrlState } from "@/hooks/use-url-state";
import { PageHeader } from "@/components/layout/PageHeader";
import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Settings, CreditCard, Trash2, Loader2, CheckCircle2 } from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { useAuthStore } from "@/stores/auth-store";
import { PillNavPreview, SidebarNavPreview } from "@/components/settings/NavPreviews";
import { cn } from "@/lib/utils";
import { InvestorVisibilityCard } from "@/components/settings/InvestorVisibilityCard";
import { EmailPrefs } from "@/components/settings/EmailPrefs";
import { TwoStepCard } from "@/components/settings/TwoStepCard";
import { ExchangeRateCard } from "@/components/settings/ExchangeRateCard";
import { DownloadDataCard } from "@/components/settings/DownloadDataCard";

interface AccountSettings {
  full_name: string;
  email: string;
  subscription?: { plan: string; status: string };
}

const SETTINGS_TABS = ["profile", "notifications", "billing"] as const;
type SettingsTab = (typeof SETTINGS_TABS)[number];

export default function AccountSettingsPage() {
  const [tab, setTab] = useUrlState<SettingsTab>("tab", "profile", SETTINGS_TABS);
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
    <div className="max-w-3xl space-y-6">
      <PageHeader title="Account settings" />

      <Tabs value={tab} onValueChange={(v) => setTab(v as SettingsTab)}>
        <TabsList>
          <TabsTrigger value="profile">Profile</TabsTrigger>
          <TabsTrigger value="notifications">Notifications</TabsTrigger>
          <TabsTrigger value="billing">Billing</TabsTrigger>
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
                    <Label htmlFor="account-settings-full-name">Full name</Label>
                    <Input id="account-settings-full-name" placeholder="Your name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="account-settings-email">Email</Label>
                    <Input id="account-settings-email" placeholder="you@example.com" value={settings?.email || ""} disabled />
                  </div>
                </div>
                <Button onClick={() => saveProfile.mutate()} disabled={saveProfile.isPending}>
                  {saveProfile.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                  Save changes
                </Button>
              </>
            )}
          </Card>

          {(user?.role ?? "founder") === "founder" && <InvestorVisibilityCard />}

          <TwoStepCard />

          {user?.role === "admin" && <ExchangeRateCard />}

          <Card className="p-6 space-y-4">
            <div>
              <h2 className="font-semibold">Menu</h2>
              <p className="text-sm text-muted-foreground mt-0.5">Where the menu sits on a computer. The page reloads when you switch.</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <button aria-pressed={navLayout === "pill"}
                type="button"
                onClick={() => applyNavLayout("pill")}
                className={cn(
                  "flex flex-col gap-3 p-4 rounded-lg border-2 transition-all text-left",
                  navLayout === "pill" ? "border-accent bg-accent/5" : "border-border hover:border-accent/30 hover:bg-muted/50"
                )}
              >
                <PillNavPreview active={navLayout === "pill"} />
                <span className="flex min-h-5 items-center justify-between text-sm font-semibold">Bar at the bottom{navLayout === "pill" && <CheckCircle2 className="h-5 w-5 shrink-0 text-accent" />}</span>
              </button>

              <button aria-pressed={navLayout === "sidebar"}
                type="button"
                onClick={() => applyNavLayout("sidebar")}
                className={cn(
                  "flex flex-col gap-3 p-4 rounded-lg border-2 transition-all text-left",
                  navLayout === "sidebar" ? "border-accent bg-accent/5" : "border-border hover:border-accent/30 hover:bg-muted/50"
                )}
              >
                <SidebarNavPreview active={navLayout === "sidebar"} />
                <span className="flex min-h-5 items-center justify-between text-sm font-semibold">Sidebar on the left{navLayout === "sidebar" && <CheckCircle2 className="h-5 w-5 shrink-0 text-accent" />}</span>
              </button>
            </div>
          </Card>

          <DownloadDataCard />

          <Card className="p-6">
            <h2 className="font-semibold mb-2">Delete account</h2>
            <p className="text-sm text-muted-foreground mb-4">
              This deletes your account and everything in it. It can't be undone.
            </p>
            {deleteConfirming ? (
              <div className="flex flex-col sm:flex-row gap-2 items-start sm:items-center">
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
              <Button variant="outline" className="gap-2 text-destructive hover:text-destructive" onClick={() => setDeleteConfirming(true)}>
                <Trash2 className="h-4 w-4" />
                Delete account
              </Button>
            )}
          </Card>
        </TabsContent>

        <TabsContent value="notifications" className="mt-6">
          <EmailPrefs />
        </TabsContent>

        <TabsContent value="billing" className="mt-6">
          <Card className="p-6">
            <h2 className="font-semibold mb-2">Packages</h2>
            <p className="text-sm text-muted-foreground mb-4">
              Pay for the days you need, with M-Pesa or a card. Nothing renews.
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
