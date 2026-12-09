// Cloud routes: simulation. Moved from cloud-routes.ts without changes; the route table stays there.
import { supabase } from "@/lib/supabase";
import { characterName, fundDescriptor } from "@/lib/persona-character";
import { type Ctx, requireUserId, callFunction } from "./shared";

// ── Investor Simulation (VC Simulator) ──────────────────────────────────────
export const SIMULATION_PERSONAS = [
  {
    id: "alex_chen",
    name: "Alex Chen",
    firm: "Meridian Ventures",
    role: "Partner, Early-Stage",
    geography: "Global (US / Europe / MENA)",
    stage: "seed",
    ticket_size: "$250K–$2M",
    sector_focus: ["SaaS", "Marketplace", "Dev Tools"],
    stage_focus: ["pre_seed", "seed"],
    last_investments: ["Forge", "Stackwise", "Parity"],
    description: "Sector-agnostic early-stage investor obsessed with unit economics, early customer proof, and go-to-market sharpness.",
    personality: "Warm but rigorous. Holds an exceptionally high bar for unit margins and repeatable sales motion.",
  },
  {
    id: "priya_sharma",
    name: "Priya Sharma",
    firm: "Catalyst Ventures",
    role: "General Partner",
    geography: "Global (US / Southeast Asia / India)",
    stage: "seed",
    ticket_size: "$500K–$5M",
    sector_focus: ["Enterprise SaaS", "Climate", "Health Tech"],
    stage_focus: ["seed", "series_a"],
    last_investments: ["Vanta", "Greencore", "MedPath"],
    description: "Impact-first B2B investor evaluating measurable customer outcomes alongside enterprise sales velocity and long-term defensibility.",
    personality: "Strategic, probing. Pushes deep on customer retention, sales cycle length, and pricing power.",
  },
  {
    id: "marcus_okafor",
    name: "Marcus Okafor",
    firm: "Summit Growth Capital",
    role: "Managing Director",
    geography: "Global (US / UK / Africa)",
    stage: "series_a",
    ticket_size: "$1M–$10M",
    sector_focus: ["Fintech", "Logistics", "B2B Platforms"],
    stage_focus: ["series_a", "series_b"],
    last_investments: ["TradeFlow", "LumiFin", "RouteX"],
    description: "Growth-stage specialist focused on compounding distribution flywheels, gross margin expansion, and market defensibility.",
    personality: "Direct, quantitative. Cuts through narrative to look at cohort retention graphs and payback periods.",
  },
  {
    id: "grace_mukami",
    name: "Grace Mukami",
    firm: "Groundwork Seed Partners",
    role: "Principal",
    geography: "Global (Emerging Markets)",
    stage: "pre_seed",
    ticket_size: "$100K–$1M",
    sector_focus: ["Fintech", "AgriTech", "Commerce"],
    stage_focus: ["pre_seed", "seed"],
    last_investments: ["Farmable", "Payd", "StoreLink"],
    description: "Hands-on operator backing zero-to-one founders building in underserved markets with deep customer intimacy.",
    personality: "Insightful, empathetic, highly focused on founder grit, problem intimacy, and defensible distribution.",
  },
  {
    id: "ben_horowitz",
    name: "Daniel Mercer",
    firm: "Ironside Capital",
    role: "General Partner",
    geography: "Global",
    stage: "series_b",
    ticket_size: "$1M–$15M",
    sector_focus: ["Enterprise", "Infrastructure", "AI / ML"],
    stage_focus: ["series_a", "series_b"],
    last_investments: ["Ironclad", "Databricks", "Airship"],
    description: "Multi-stage institutional partner focused on leadership under stress, company culture, and building durable competitive moats.",
    personality: "Brutally honest, seasoned operator. Dissects logic like an engine mechanic. No tolerance for hand-waving.",
  },
  {
    id: "sarah_kim",
    name: "Sarah Kim",
    firm: "Apex Frontier Fund",
    role: "Partner, Deep Tech",
    geography: "Global (US / Asia-Pacific)",
    stage: "seed",
    ticket_size: "$300K–$3M",
    sector_focus: ["AI / ML", "Bio Tech", "Deep Tech"],
    stage_focus: ["seed", "series_a"],
    last_investments: ["NeuralOps", "BioSync", "QuantumBridge"],
    description: "Deep-tech investor backing technical founders with platform-level differentiation, strong IP, and clear commercialisation paths.",
    personality: "Technically rigorous, curious. Will go deep on your technology and ask why a larger incumbent can't replicate it.",
  },
];

// Fallback in-memory stores for real-time state during session
export const pitchReportsMemory = new Map<string, any>();

// Investor personas for the simulator, straight from the database (same
// selection and shape as the Python /simulation/personas): the 12 newest open
// investor listings, AI-verified first, optionally filtered by stage. Served
// here so the lobby loads instantly even while the Python API is waking up.
// The ids are investor_listings ids, which the Python /simulation/start accepts.
export const PERSONA_STAGE_ALIASES: Record<string, string[]> = {
  pre_seed: ["pre-seed", "pre_seed"],
  seed: ["seed"],
  series_a: ["series a", "series_a", "series-a"],
  series_b: ["series b", "series_b", "series-b"],
};
export async function simulationPersonas({ url }: Ctx) {
  const stage = url.searchParams.get("stage");
  const { data, error } = await supabase
    .from("investor_listings")
    .select("id, name, organization, contact_name, description, amount_display, sector_focus_json, geography_focus, stage_focus, portfolio_companies, ai_verified, created_at")
    .eq("status", "open")
    .order("ai_verified", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(50);
  if (error || !data?.length) {
    // database unreachable: the built-in personas keep the simulator usable
    if (stage && stage !== "all") {
      const filtered = SIMULATION_PERSONAS.filter((p) => p.stage === stage);
      return { personas: filtered.length > 0 ? filtered : SIMULATION_PERSONAS };
    }
    return { personas: SIMULATION_PERSONAS };
  }
  const list = (v: unknown): any[] => (Array.isArray(v) ? v : []);
  let rows = data as any[];
  const aliases = stage ? PERSONA_STAGE_ALIASES[stage] : undefined;
  if (aliases) {
    const matched = rows.filter((r) => list(r.stage_focus).some((sf) => aliases.some((a) => String(sf).toLowerCase().includes(a))));
    if (matched.length) rows = matched; // fall back to all when nothing matches
  }
  const personas = rows.slice(0, 12).map((r) => {
    const sectors = list(r.sector_focus_json).map(String);
    const geographies = list(r.geography_focus).map(String);
    const stages = list(r.stage_focus).map(String);
    const label = [sectors.slice(0, 2).join(", "), stages.slice(0, 2).join(" / "), geographies[0]].filter(Boolean).join(" · ");
    // An invented character (never a real person); the real fund only shapes the thesis.
    const fund = r.organization || r.name;
    return {
      id: r.id,
      name: characterName(r.id),
      firm: fundDescriptor({ stages, geography: geographies }).replace(/^an? /, "").replace(/^./, (c: string) => c.toUpperCase()),
      modelled_on: fund,
      geography: geographies.slice(0, 2).join(", "),
      ticket_size: r.amount_display || "",
      avatar_url: null,
      description: `Fictional investor. Thesis modelled on the public focus of ${fund}.`,
      sector_focus: sectors,
      stage_focus: stages,
      focus_label: label,
      last_investments: [],
      source: "db",
    };
  });
  return { personas };
}

export async function simulationWhisperSTT(_: Ctx) {
  // Voice answers go through the sim-room Edge Function (Groq Whisper); there is
  // no browser-side transcription, so never return made-up text here.
  throw new Error("Voice transcription is handled by the meeting room — update the page and try again.");
}

export async function crmObjectionHandler({ body }: Ctx) {
  await requireUserId();
  return callFunction("crm-ai", { action: "objection", objection: body?.objection }, "Couldn't write answers right now. Try again.");
}

// ── Pitch Master (Voice & Video Pitch Analysis) ──────────────────────────────

// ── Video Pitch Analysis ───────────────────────────────────────────────────
