// ── A search box whose words live in the address ─────────────────────────────
// Typing shows at once; the address follows after a short pause (browsers refuse
// too many address changes in a row). Only for lists that aren't private: addresses
// reach the site's analytics, so a founder's own investors use useDeviceSearch.
import { useEffect, useRef, useState } from "react";
import { useUrlState } from "@/hooks/use-url-state";

export function useUrlSearch(key = "q"): [string, (v: string) => void] {
  const [inUrl, setInUrl] = useUrlState<string>(key, "");
  const [text, setText] = useState(inUrl);
  const written = useRef(inUrl);
  // Back, a link or "Clear filters" changed the address: the box follows.
  useEffect(() => { if (inUrl !== written.current) { written.current = inUrl; setText(inUrl); } }, [inUrl]);
  useEffect(() => {
    const next = text.trim();
    if (next === written.current) return;
    const t = setTimeout(() => { written.current = next; setInUrl(next); }, 400);
    return () => clearTimeout(t);
  }, [text, setInUrl]);
  return [text, setText];
}

/** The same for private lists: kept in this tab only, and cleared on sign-out (lib/device-data.ts). */
export function useDeviceSearch(key: string): [string, (v: string) => void] {
  const [text, setText] = useState(() => { try { return sessionStorage.getItem(key) ?? ""; } catch { return ""; } });
  const set = (v: string) => {
    setText(v);
    try { if (v) sessionStorage.setItem(key, v); else sessionStorage.removeItem(key); } catch { /* storage blocked */ }
  };
  return [text, set];
}
