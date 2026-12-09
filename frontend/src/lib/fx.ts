// ── Exchange rate for advisor prices (US$ → KES) ─────────────────────────────
// Admins set it (app_settings.kes_per_usd, Settings › Admin). The payments
// function reads the same value, so what founders see is what they're charged.
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";

export const DEFAULT_KES_PER_USD = 130;
let current = DEFAULT_KES_PER_USD;

export const kesPerUsd = () => current;

async function load(): Promise<number> {
  const { data } = await supabase.from("app_settings").select("value").eq("key", "kes_per_usd").maybeSingle();
  const n = Number(data?.value);
  current = Number.isFinite(n) && n >= 50 && n <= 500 ? n : DEFAULT_KES_PER_USD;
  return current;
}

/** Loads the rate once per 10 minutes; components re-render when it arrives. */
export function useKesPerUsd(): number {
  const { data } = useQuery({ queryKey: ["app_settings", "kes_per_usd"], queryFn: load, staleTime: 10 * 60_000 });
  return data ?? current;
}
