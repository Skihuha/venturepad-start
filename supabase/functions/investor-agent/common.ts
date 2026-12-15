// ── investor-agent: shared settings and result types ──
import { chainFromEnv } from "../_shared/ai.ts";
import { type Person, type SiteFacts, type Peer } from "../_shared/investor-match.ts";
import { type TeamPerson, type WhoToEmail } from "../_shared/investor-edge.ts";

export const CREDITS_EACH = 2;                 // old credits per investor when there's no package
export const CACHE_DAYS = 30;
export const FREE_EXTRAS = 3;                  // "worth a try" fits given free on top
export const CHAIN = () => chainFromEnv("INVESTOR_AGENT_CHAIN", ["groq:openai/gpt-oss-20b", "groq:openai/gpt-oss-120b", "groq:qwen/qwen3.8-27b"]);

// deno-lint-ignore no-explicit-any
export type Any = any;

export interface Depth {
  portfolio_total: number; sector_count: number; africa_count: number; deals_total: number; leads: number;
  typical_round: string | null; last_deal: string | null; coinvestors: string[]; founders_here: number;
  well_known: boolean; specialist: boolean; confirmed: boolean;
}
export interface Result {
  id: string; slug: string; name: string; type: string; website: string | null; application_url: string | null;
  hq: string | null; countries: string[]; sectors: string[]; stages: string[]; ticket: string | null;
  score: number; strength: string; reasons: string[];
  /** 1 backed companies like yours lately, 2 backed them before, 3 nearby sectors, 4 only says so. */
  tier?: number; peers?: Peer[]; evidence: string[]; stated: string[]; free?: boolean; depth: Depth;
  portfolio: { id: string; name: string; website: string | null; country: string | null; sectors: string[]; relevant: boolean }[];
  deals: { company: string; stage: string | null; amount: string | null; date: string | null; source: string | null }[];
  contacts: { name: string; title: string | null; email: string | null; source: string | null }[];
  people?: Person[]; founders?: { company: string; people: Person[] }[]; facts?: SiteFacts | null; enriched?: boolean;
  /** true = a plain AI chatbot named them too; false = it didn't; null/absent = not checked. */
  chatbot?: boolean | null;
  /** The fund's people we can show, and the one to email first. */
  team?: TeamPerson[]; who?: WhoToEmail | null;
  fund_news?: { title: string; amount: string | null; date: string | null; url: string }[];
  /** Pooled, anonymous: shown only when 5+ founders contacted them. */
  outcomes?: { founders: number; replied: number; meetings: number; median_days: number | null } | null;
}
