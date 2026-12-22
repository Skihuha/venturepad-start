// ── NetworkBackground: the VenturePrep network behind every signed-in page ────
// Founders, investors and admins see the real investor ↔ startup network as the
// app's background (pages set what lights up via useGraphFocus). Anyone else,
// or before the snapshot has loaded, gets the previous decorative background.
import { lazy, Suspense, useCallback, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuthStore } from "@/stores/auth-store";
import { useGraphFocus } from "@/stores/graph-focus-store";
import { loadGraphSnapshot } from "@/lib/graph-snapshot";
import { NetworkCanvas } from "./NetworkCanvas";

const WovenCanvas = lazy(() => import("@/components/ui/woven-light-hero").then((m) => ({ default: m.WovenCanvas })));

// Decoration must never cost a phone its data, battery or smoothness: no 3D canvas and no
// graph download in the background on small screens, with data saver, or when the person asked for less motion.
export function decorationAllowed(w: Window = window): boolean {
  const conn = (w.navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return w.matchMedia("(min-width: 768px)").matches && !w.matchMedia("(prefers-reduced-motion: reduce)").matches && !conn?.saveData;
}

const GRAPH_ROLES = new Set(["founder", "investor", "admin"]);

export function NetworkBackground() {
  const user = useAuthStore((s) => s.user);
  const canSee = !!user && GRAPH_ROLES.has(user.role);
  const focusId = useGraphFocus((s) => s.focusId);
  const explore = useGraphFocus((s) => s.explore);
  const closeExplore = useGraphFocus((s) => s.closeExplore);
  const onClose = useCallback(() => closeExplore(), [closeExplore]);

  const [decorate] = useState(() => decorationAllowed());

  const { data: snapshot, isError } = useQuery({
    queryKey: ["graph-snapshot", user?.id],
    queryFn: loadGraphSnapshot,
    enabled: canSee && (decorate || explore),
    staleTime: 60 * 60_000,
    retry: 1,
  });

  if (!decorate && !explore) return null;
  // The weave is for people without the graph. Everyone else waits for their graph on a plain
  // background instead of downloading a 3D library to fill two seconds.
  if (canSee && !snapshot && !isError) return null;
  if (!canSee || !snapshot) {
    if (!decorate) return null;
    return (
      <div className="fixed inset-0 z-0 pointer-events-none opacity-20" aria-hidden>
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
