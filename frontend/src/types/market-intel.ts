// Central re-export for Market Intelligence types, so new code imports from one
// place instead of reaching into component files (the pre-existing pattern this
// was consolidating away from).
export type { MarketIntelDeal } from "@/components/market-intel/DealRow";
export type { MarketIntelCompany } from "@/components/market-intel/CompanyCard";
