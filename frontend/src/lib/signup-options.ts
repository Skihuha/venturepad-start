// ── Sign-up option lists ──────────────────────────────────────────────────────
// Shared by AuthPage, CompleteProfilePage and signup-validation so the lists
// never drift apart.

export const SECTORS = [
  "Fintech", "Agtech", "Healthtech", "Edtech", "Logistics", "E-commerce",
  "Climate/Cleantech", "Media & Entertainment", "SaaS / B2B", "Hardware / IoT",
  "Social Enterprise", "Other",
];
export const STAGES = [
  { value: "idea", label: "Idea Stage", desc: "Pre-product, validating concept" },
  { value: "mvp", label: "MVP", desc: "Product built, testing with users" },
  { value: "seed", label: "Seed", desc: "Revenue or traction, raising seed" },
  { value: "series_a", label: "Series A+", desc: "Scaling, raising $1M+" },
];
export const COUNTRIES = [
  "Nigeria", "Kenya", "Ghana", "South Africa", "Ethiopia", "Uganda", "Tanzania",
  "Rwanda", "Senegal", "Egypt", "Morocco", "Côte d'Ivoire", "Cameroon",
  "Zimbabwe", "Mozambique", "Zambia", "Other Africa", "Global / Diaspora",
];
export const EXPERTISE_OPTIONS = [
  "Pitch Decks", "Financial Modeling", "B2B SaaS", "Go-To-Market",
  "Due Diligence", "Fundraising Strategy", "Storytelling & Narrative",
  "Legal & Term Sheets", "Product Strategy", "Africa Market Entry",
  "Impact / ESG Reporting", "Grant Writing",
];
export const GEOGRAPHY_OPTIONS = [
  "East Africa", "West Africa", "Southern Africa", "North Africa",
  "Pan-Africa", "Global / Diaspora",
];

// Narrows the broad sector selection into something an investor's actual thesis
// can match against — "Fintech" alone throws away most of the matching signal.
export const SUB_VERTICALS: Record<string, string[]> = {
  "Fintech": ["Payments", "Lending / Credit", "Insurtech", "Wealthtech / Investing", "Remittances", "Banking Infrastructure / BaaS", "Crypto / Web3"],
  "Agtech": ["Farm Inputs / Marketplace", "Supply Chain / Logistics", "AgFi (Financial Services for Farmers)", "Precision Ag / IoT"],
  "Healthtech": ["Telemedicine", "Diagnostics", "Health Insurance", "Pharma Supply Chain", "Mental Health"],
  "Edtech": ["K-12", "Higher Ed", "Vocational / Upskilling", "Test Prep", "School Management Tools"],
  "Logistics": ["Last-Mile Delivery", "Freight / Trucking", "Warehousing", "Fleet Management"],
  "E-commerce": ["Marketplace", "D2C Brand", "Social Commerce", "B2B Wholesale"],
  "Climate/Cleantech": ["Solar / Off-Grid Energy", "Carbon / ESG", "Waste Management", "Water"],
  "Media & Entertainment": ["Streaming / Content", "Gaming", "Creator Tools", "News / Publishing"],
  "SaaS / B2B": ["HR Tech", "Sales / Marketing Tools", "DevTools", "Vertical SaaS"],
  "Hardware / IoT": ["Consumer Hardware", "Industrial IoT", "Sensors / Devices"],
  "Social Enterprise": ["Financial Inclusion", "Skills / Livelihoods", "Environmental Impact", "Health Access"],
  "Other": [],
};
export const BUSINESS_MODELS = ["B2B", "B2C", "B2B2C", "Marketplace"];
export const CUSTOMER_SEGMENTS = ["SMEs", "Enterprise", "Consumers / Mass Market", "Underbanked / Financial Inclusion", "Government / Public Sector"];
export const REVENUE_RANGES = [
  { value: "pre_revenue", label: "Pre-revenue" },
  { value: "under_1k", label: "Under $1k/mo" },
  { value: "1k_10k", label: "$1k – $10k/mo" },
  { value: "10k_50k", label: "$10k – $50k/mo" },
  { value: "50k_plus", label: "$50k+/mo" },
];
export const FUNDING_RANGES = [
  { value: "none", label: "None / Bootstrapped" },
  { value: "friends_family", label: "Friends & family" },
  { value: "pre_seed_50k_250k", label: "Pre-seed ($50k–$250k)" },
  { value: "seed_250k_1m", label: "Seed ($250k–$1M)" },
  { value: "over_1m", label: "$1M+" },
];

/** Sectors that have a specialisation list (the specialisation is then required). */
export const SUB_VERTICALS_KEYS_WITH_OPTIONS = new Set(
  Object.entries(SUB_VERTICALS).filter(([, v]) => v.length > 0).map(([k]) => k),
);
