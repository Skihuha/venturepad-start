// ── NetworkBackground: the VenturePrep network behind every signed-in page ────
// Founders, investors and admins see the real investor ↔ startup network as the
// app's background (pages set what lights up via useGraphFocus). Anyone else,
// or before the snapshot has loaded, gets the previous decorative background.
import { lazy, Suspense, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuthStore } from "@/stores/auth-store";
import { useGraphFocus } from "@/stores/graph-focus-store";
import { loadGraphSnapshot } from "@/lib/graph-snapshot";
import { NetworkCanvas } from "./NetworkCanvas";

const WovenCanvas = lazy(() => import("@/components/ui/woven-light-hero").then((m) => ({ default: m.WovenCanvas })));

const GRAPH_ROLES = new Set(["founder", "investor", "admin"]);

export function NetworkBackground() {
  const user = useAuthStore((s) => s.user);
  const canSee = !!user && GRAPH_ROLES.has(user.role);
  const focusId = useGraphFocus((s) => s.focusId);
  const explore = useGraphFocus((s) => s.explore);
  const closeExplore = useGraphFocus((s) => s.closeExplore);
  const onClose = useCallback(() => closeExplore(), [closeExplore]);

  const { data: snapshot } = useQuery({
    queryKey: ["graph-snapshot", user?.id],
    queryFn: loadGraphSnapshot,
    enabled: canSee,
    staleTime: 60 * 60_000,
    retry: 1,
  });

  if (!canSee || !snapshot) {
    return (
      <div className="fixed inset-0 z-0 pointer-events-none opacity-20">
        <Suspense fallback={null}><WovenCanvas /></Suspense>
      </div>
    );
  }
  return (
    <>
      <div className="fixed inset-0 z-0 pointer-events-none opacity-35 dark:opacity-45" aria-hidden>
        <NetworkCanvas snapshot={snapshot} mode="background" focusId={focusId} />
      </div>
      {explore && <NetworkCanvas snapshot={snapshot} mode="explore" focusId={focusId} onClose={onClose} />}
    </>
  );
}
