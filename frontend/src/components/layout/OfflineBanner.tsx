// ── Offline banner: says so plainly when the phone loses its connection ───────
import { useEffect, useState } from "react";

export function OfflineBanner() {
  const [offline, setOffline] = useState(() => typeof navigator !== "undefined" && navigator.onLine === false);
  const [back, setBack] = useState(false);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const down = () => { setOffline(true); setBack(false); };
    const up = () => { setOffline(false); setBack(true); t = setTimeout(() => setBack(false), 3000); };
    window.addEventListener("offline", down);
    window.addEventListener("online", up);
    return () => { window.removeEventListener("offline", down); window.removeEventListener("online", up); if (t) clearTimeout(t); };
  }, []);
  if (!offline && !back) return null;
  return (
    <div role="status" aria-live="polite" data-testid="offline-banner"
      className={`fixed top-0 inset-x-0 z-[100] px-4 py-2 text-center text-sm font-semibold ${offline ? "bg-amber-500 text-black" : "bg-emerald-600 text-white"}`}>
      {offline ? "You're offline. Anything you save now may not go through; wait until you're back online." : "You're back online."}
    </div>
  );
}
