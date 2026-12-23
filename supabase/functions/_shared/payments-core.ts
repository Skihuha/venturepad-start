// ── Payments: pure helpers (tested in payments-core_test.ts) ─────────────────
/** The app's fixed rate for advisor prices listed in US$. */
export const KES_PER_USD = 130;
export const TIER: Record<string, number> = { standard: 1, fast: 1.5, express: 2.5 };

export async function validSignature(raw: string, signature: string, secret: string): Promise<boolean> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw)));
  const hex = Array.from(mac, (b) => b.toString(16).padStart(2, "0")).join("");
  if (hex.length !== signature.length) return false;
  let diff = 0;
  for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ signature.toLowerCase().charCodeAt(i);
  return diff === 0;
}

/** 0712 345 678 / 712345678 / 254712345678 / +254712345678 → +254712345678 (Safaricom 07xx and 01xx). */
export function kenyanPhone(input: unknown): string | null {
  const d = String(input ?? "").replace(/[^\d]/g, "");
  const local = d.startsWith("254") ? d.slice(3) : d.startsWith("0") ? d.slice(1) : d;
  return /^[17]\d{8}$/.test(local) ? `+254${local}` : null;
}

/** Advisor price in US$: the package the founder picked (by name) or the advisor's standard price, × turnaround.
    0 when the advisor hasn't set one: never charge a price nobody chose. */
export function advisorPriceUsd(profile: { pricing?: any; packages?: any } | null, serviceType: string, tier: string): number {
  const pkgs: any[] = Array.isArray(profile?.packages) ? profile!.packages : [];
  const pkg = pkgs.find((p) => p && typeof p.name === "string" && p.name === serviceType && Number(p.price_usd) > 0);
  const base = pkg ? Number(pkg.price_usd) : Number(profile?.pricing?.standard_usd) > 0 ? Number(profile!.pricing.standard_usd) : 0;
  return Math.round(base * (TIER[tier] ?? 1));
}


// ── Refunds and disputes (Paystack webhooks after a successful charge) ──────
// Maps a webhook event to what billing_reverse() should do, or null to ignore.
export type Reversal = { reference: string; kind: "refund" | "dispute" | "dispute_won" | "dispute_lost" };
export function reversalFrom(evt: { event?: string; data?: Record<string, unknown> } | null | undefined): Reversal | null {
  // deno-lint-ignore no-explicit-any
  const d = (evt?.data ?? {}) as Record<string, any>;
  const reference = String(d.transaction?.reference ?? d.transaction_reference ?? d.reference ?? "");
  if (!reference) return null;
  switch (evt?.event) {
    case "refund.processed":
      return { reference, kind: "refund" };
    case "charge.dispute.create":
      return { reference, kind: "dispute" };
    case "charge.dispute.resolve": {
      const r = String(d.resolution ?? d.status ?? "").toLowerCase();
      if (/declined|merchant.?won|won/.test(r)) return { reference, kind: "dispute_won" };
      if (/accepted|lost|refund|resolved/.test(r)) return { reference, kind: "dispute_lost" };
      return null;
    }
    default:
      return null;
  }
}
