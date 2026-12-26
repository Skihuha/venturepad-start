// ── A choice that lives in the address ───────────────────────────────────────
// Tabs, views and filters read and write ?key=value, so a refresh, a shared link
// and the Back button keep what the person was looking at. The default value is
// left out of the address; an unknown value falls back to it.
import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";

export function useUrlState<T extends string>(key: string, fallback: T, allowed?: readonly T[]): [T, (next: T) => void] {
  const [params, setParams] = useSearchParams();
  const raw = params.get(key);
  const value = raw === null || (allowed && !allowed.includes(raw as T)) ? fallback : (raw as T);
  const set = useCallback((next: T) => {
    setParams((now) => {
      const p = new URLSearchParams(now);
      if (next === fallback) p.delete(key); else p.set(key, next);
      return p;
    }, { replace: true });
  }, [key, fallback, setParams]);
  return [value, set];
}
