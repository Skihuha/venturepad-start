import { useState } from "react";
import { ListChecks, Loader2, ArrowRight, LayoutDashboard } from "@/components/icons";
import {
  Dialog,
  DialogContent,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { FeaturePicker, countSelectedFeatures } from "./FeaturePicker";
import { ResponsiveModal } from "@/components/ui/responsive-modal";
import { useIsMobile } from "@/hooks/use-mobile";
import { DEFAULT_ENABLED_KEYS, FEATURE_REGISTRY } from "@/lib/feature-registry";
import { apiClient } from "@/lib/api-client";
import { useMutation } from "@tanstack/react-query";

interface FeatureGateProps {
  onComplete: (features: string[]) => void;
}

// Mandatory, first-login feature picker. Visually matches LayoutOnboarding's
// split-panel treatment so it reads as part of the same onboarding sequence.
// Unlike LayoutOnboarding, there is no skip: no Escape, no click-outside, no X.
// Everything starts switched on so "Continue" is always a valid, one-click path
// and nobody misses a feature -- mandatory to complete, not to customize.
export function FeatureGate({ onComplete }: FeatureGateProps) {
  const [features, setFeatures] = useState<string[]>(DEFAULT_ENABLED_KEYS);

  const saveMutation = useMutation({
    mutationFn: (keys: string[]) => apiClient.put("/account/settings", { enabled_features: keys }),
    onSuccess: () => onComplete(features),
  });

  const isMobile = useIsMobile();
  const continueButton = (
    <Button
      className="w-full h-12 rounded-[8px] bg-black text-white font-bold gap-2 shrink-0"
      onClick={() => saveMutation.mutate(features)}
      disabled={saveMutation.isPending}
    >
      {saveMutation.isPending ? (
        <Loader2 className="h-5 w-5 animate-spin" />
      ) : (
        <>
          {countSelectedFeatures(features) === FEATURE_REGISTRY.length ? `Continue with all ${FEATURE_REGISTRY.length} features` : `Continue with ${countSelectedFeatures(features)} features`}
          <ArrowRight className="h-4 w-4" />
        </>
      )}
    </Button>
  );
  const saveError = saveMutation.isError ? (
    <p className="text-xs text-destructive mt-2" role="alert">Couldn't save — check your connection and try again.</p>
  ) : null;

  // Phone: a full-height bottom sheet — picker scrolls, Continue stays pinned.
  if (isMobile) {
    return (
      <ResponsiveModal
        open
        onOpenChange={() => {}}
        dismissible={false}
        title={<><LayoutDashboard className="h-5 w-5 text-accent" /> Build your workspace</>}
        description="Everything is on. Switch off what you don't need — you can change it any time from your Dashboard."
        footer={<>{continueButton}{saveError}</>}
      >
        <FeaturePicker value={features} onChange={setFeatures} />
      </ResponsiveModal>
    );
  }

  return (
    <Dialog open={true} onOpenChange={() => {}}>
      <DialogContent
        hideClose
        onEscapeKeyDown={(e) => e.preventDefault()}
        onPointerDownOutside={(e) => e.preventDefault()}
        onInteractOutside={(e) => e.preventDefault()}
        className="max-w-5xl max-h-[85vh] p-0 overflow-hidden border-none bg-background rounded-[32px] shadow-none"
      >
        <div className="flex flex-col md:flex-row h-full min-h-[450px] max-h-[85vh]">
          {/* Left visual side */}
          <div className="w-full md:w-[32%] shrink-0 bg-black p-8 text-white flex flex-col justify-between relative overflow-hidden">
            <div className="absolute inset-0 bg-gradient-to-br from-gold/20 via-transparent to-transparent opacity-50" />

            <div className="relative z-10">
              <div className="h-12 w-12 rounded-[8px] bg-accent/20 flex items-center justify-center mb-6 border border-accent/30">
                <LayoutDashboard className="h-6 w-6 text-accent" />
              </div>
              <h2 className="text-3xl font-sans font-black leading-tight">
                Build Your Workspace
              </h2>
              <p className="text-sm text-white/60 mt-4 leading-relaxed">
                Everything is switched on, so you can see all we have. Switch off what you don't need — your menu will only show what stays on. You can change it any time from your Dashboard.
              </p>
            </div>

            <div className="relative z-10 pt-8">
              <p className="text-[10px] uppercase tracking-[0.2em] font-black text-accent">Required — takes 10 seconds</p>
            </div>
          </div>

          {/* Right content side */}
          <div className="flex-1 p-8 md:p-12 flex flex-col bg-card/10 max-h-[85vh] overflow-hidden">
            <div className="mb-6">
              <h3 className="text-xl font-bold flex items-center gap-2">
                <ListChecks className="h-5 w-5 text-accent" />
                Choose Your Features
              </h3>
              <p className="text-sm text-muted-foreground mt-1">
                Everything is on. Switch off what you don't need, or just continue.
              </p>
            </div>

            <div className="flex-1 overflow-y-auto -mx-1 px-1">
              <FeaturePicker value={features} onChange={setFeatures} />
            </div>

            <div className="mt-6">{continueButton}{saveError}</div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
