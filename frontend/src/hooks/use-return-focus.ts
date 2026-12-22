// ── Focus goes back to the button that opened the dialog ─────────────────────
// Radix does this only for dialogs opened by its own <Trigger>. Most of ours are opened
// from state, so closing one dropped keyboard and screen-reader users at the top of the page.
import { useRef } from "react";

export function useReturnFocus(p: { onOpenAutoFocus?: (e: Event) => void; onCloseAutoFocus?: (e: Event) => void }) {
  const opener = useRef<HTMLElement | null>(null);
  return {
    onOpenAutoFocus: (e: Event) => {
      const a = document.activeElement;
      if (a instanceof HTMLElement && a !== document.body) opener.current = a;
      p.onOpenAutoFocus?.(e);
    },
    onCloseAutoFocus: (e: Event) => {
      p.onCloseAutoFocus?.(e);
      if (!e.defaultPrevented && opener.current?.isConnected) opener.current.focus({ preventScroll: true });
    },
  };
}
