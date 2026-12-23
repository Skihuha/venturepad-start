// ── MyGee chat, loaded after the page ──────────────────────────────────────────
// The chat (and the motion library it uses) is a separate download, so public pages
// paint first; the button appears as soon as it arrives.
import { lazy, Suspense } from "react";

const Chat = lazy(() => import("@/components/layout/VentureChat").then((m) => ({ default: m.VentureChat })));

export function VentureChatLazy(props: { aboveTabBar?: boolean }) {
  return <Suspense fallback={null}><Chat {...props} /></Suspense>;
}
