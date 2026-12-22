import { toast } from "sonner";
import { create } from "zustand";
import { apiClient } from "@/lib/api-client";

export type CRMStage = {
  id: string;
  name: string;
  color: string;
  order_index?: number;
};

export type CRMInvestor = {
  id: string;
  name: string;
  organization: string;
  stageId: string;
  lastContact?: string;
  notes?: string;
  amount?: string;
  email?: string;
  website?: string;
  investor_listing_id?: string;
  primaryContact?: { name: string; email: string; linkedin?: string; role: string };
  scouts?: { name: string; linkedin?: string; email?: string; role?: string }[];
  portfolioBenchmarks?: { company: string; contact: string; raiseDate?: string; amount?: string; details?: string; linkedin?: string }[];
  
  // New matching and verification properties
  relevanceScore?: number;
  matchRationale?: string;
  verificationStatus?: "unverified" | "verified" | "risky" | "bounced";
  /** yyyy-mm-dd: Home shows it under "Follow up today" once it's due. */
  nextFollowUp?: string;
};

export type ICPProfile = {
  targetStages: string[];
  targetSectors: string[];
  targetGeographies: string[];
  minCheckSize: number;
  maxCheckSize: number;
};

const DEFAULT_STAGES: CRMStage[] = [
  { id: "lead",          name: "Lead",          color: "#94a3b8", order_index: 0 },
  { id: "outreach",      name: "Outreach Sent", color: "#38bdf8", order_index: 1 },
  { id: "first-call",    name: "First Call",    color: "#818cf8", order_index: 2 },
  { id: "due-diligence", name: "Due Diligence", color: "#7ED957", order_index: 3 },
  { id: "term-sheet",    name: "Term Sheet",    color: "#f472b6", order_index: 4 },
  { id: "closed",        name: "Closed / Won",  color: "#10b981", order_index: 5 },
];

interface InvestorCRMState {
  stages: CRMStage[];
  investors: CRMInvestor[];
  icp: ICPProfile | null;
  loaded: boolean;
  /** The last load failed: what is on screen may be out of date. */
  loadFailed: boolean;
  
  loadFromAPI: () => Promise<void>;
  addInvestor: (investor: Omit<CRMInvestor, "id"> & { id?: string }) => Promise<CRMInvestor>;
  moveInvestor: (investorId: string, stageId: string) => Promise<void>;
  removeInvestor: (investorId: string) => Promise<void>;
  updateInvestor: (investorId: string, updates: Partial<CRMInvestor>) => Promise<void>;
  addStage: (name: string, color: string) => Promise<void>;
  removeStage: (stageId: string) => Promise<void>;
  
  // Ranks 1-5 Copilot Actions
  loadICP: () => Promise<void>;
  saveICP: (updates: Partial<ICPProfile>) => Promise<void>;
  triggerMatch: (investorId: string) => Promise<{ relevanceScore: number; matchRationale: string }>;
  triggerVerify: (investorId: string) => Promise<"unverified" | "verified" | "risky" | "bounced">;
}

/** Changes show at once and are saved behind the scenes; when saving fails, say so. */
const notSaved = (detail: string) => toast.error("That didn't save", { description: detail });

export const useInvestorCRMStore = create<InvestorCRMState>((set, get) => ({
  stages: DEFAULT_STAGES,
  investors: [],
  icp: null,
  loaded: false,
  loadFailed: false,

  loadFromAPI: async () => {
    try {
      const [investors, stages] = await Promise.all([
        apiClient.get<CRMInvestor[]>("/crm/investors"),
        apiClient.get<CRMStage[]>("/crm/stages"),
      ]);
      set({
        investors: investors || [],
        stages: (stages && stages.length > 0) ? stages : DEFAULT_STAGES,
        loaded: true,
        loadFailed: false,
      });
    } catch {
      // Keep what is on screen; the page says it couldn't load rather than showing an empty tracker.
      set({ loaded: true, loadFailed: true });
    }
  },

  addInvestor: async (investor) => {
    // Optimistic local update
    const tempId = investor.id || `temp-${Date.now()}`;
    const tempEntry: CRMInvestor = { ...investor, id: tempId } as CRMInvestor;
    set((state) => {
      if (state.investors.find((i) => i.id === tempId)) return state;
      return { investors: [...state.investors, tempEntry] };
    });

    try {
      const created = await apiClient.post<CRMInvestor>("/crm/investors", {
        name: investor.name,
        organization: investor.organization || "",
        stageId: investor.stageId || "lead",
        lastContact: investor.lastContact,
        notes: investor.notes,
        amount: investor.amount,
        email: investor.email,
        website: investor.website,
        primaryContact: investor.primaryContact,
        scouts: investor.scouts,
        portfolioBenchmarks: investor.portfolioBenchmarks,
        investor_listing_id: investor.investor_listing_id,
      });
      // Replace temp entry with real persisted one
      set((state) => ({
        investors: state.investors.map((i) => i.id === tempId ? created : i),
      }));
      return created;
    } catch (e) {
      // Not saved: take it off the screen again and let the caller say so.
      set((state) => ({ investors: state.investors.filter((i) => i.id !== tempId) }));
      throw e;
    }
  },

  moveInvestor: async (investorId, stageId) => {
    const before = get().investors.find((i) => i.id === investorId)?.stageId;
    set((state) => ({
      investors: state.investors.map((i) =>
        i.id === investorId ? { ...i, stageId } : i
      ),
    }));
    try {
      await apiClient.patch(`/crm/investors/${investorId}`, { stageId });
    } catch {
      if (before) set((state) => ({ investors: state.investors.map((i) => (i.id === investorId ? { ...i, stageId: before } : i)) }));
      notSaved("The investor is back where they were.");
    }
  },

  removeInvestor: async (investorId) => {
    const before = get().investors.find((i) => i.id === investorId);
    set((state) => ({
      investors: state.investors.filter((i) => i.id !== investorId),
    }));
    try {
      await apiClient.delete(`/crm/investors/${investorId}`);
    } catch {
      if (before) set((state) => ({ investors: [...state.investors, before] }));
      notSaved("The investor is still in your tracker.");
    }
  },

  updateInvestor: async (investorId, updates) => {
    set((state) => ({
      investors: state.investors.map((i) =>
        i.id === investorId ? { ...i, ...updates } : i
      ),
    }));
    try {
      await apiClient.patch(`/crm/investors/${investorId}`, updates);
    } catch { notSaved("Your change is on this screen only. Try again before you leave."); }
  },

  addStage: async (name, color) => {
    const stage_id = name.toLowerCase().replace(/\s+/g, "-");
    set((state) => ({
      stages: [...state.stages, { id: stage_id, name, color, order_index: 100 }],
    }));
    try {
      await apiClient.post("/crm/stages", { name, color });
    } catch {
      set((state) => ({ stages: state.stages.filter((s) => s.id !== stage_id) }));
      notSaved("The stage wasn't added.");
    }
  },

  removeStage: async (stageId) => {
    const { stages, investors } = get();
    set((state) => ({
      stages: state.stages.filter((s) => s.id !== stageId),
      investors: state.investors.map((i) =>
        i.stageId === stageId ? { ...i, stageId: "lead" } : i
      ),
    }));
    try {
      await apiClient.delete(`/crm/stages/${stageId}`);
    } catch {
      set({ stages, investors });
      notSaved("The stage is still there.");
    }
  },

  // ── Ranks 1-5 Copilot Store Actions ──
  loadICP: async () => {
    try {
      const icp = await apiClient.get<ICPProfile>("/crm/icp");
      set({ icp });
    } catch (e) {
      console.warn("Failed to load ICP criteria:", e);
    }
  },

  saveICP: async (updates) => {
    const current = get().icp || {
      targetStages: [],
      targetSectors: [],
      targetGeographies: [],
      minCheckSize: 0,
      maxCheckSize: 1000000
    };
    const merged = { ...current, ...updates };
    set({ icp: merged });
    
    try {
      await apiClient.post("/crm/icp", {
        target_stages: merged.targetStages,
        target_sectors: merged.targetSectors,
        target_geographies: merged.targetGeographies,
        min_check_size: merged.minCheckSize,
        max_check_size: merged.maxCheckSize
      });
    } catch (e) {
      console.error("Failed to persist ICP criteria:", e);
      notSaved("Your filter is on this screen only.");
    }
  },

  triggerMatch: async (investorId) => {
    try {
      const res = await apiClient.post<{ id: string; relevanceScore: number; matchRationale: string }>(
        `/crm/investors/${investorId}/match`
      );
      set((state) => ({
        investors: state.investors.map((i) =>
          i.id === investorId
            ? { ...i, relevanceScore: res.relevanceScore, matchRationale: res.matchRationale }
            : i
        ),
      }));
      return { relevanceScore: res.relevanceScore, matchRationale: res.matchRationale };
    } catch (e: any) {
      // No made-up score: the page shows the error and the entry keeps what it had.
      console.error("Matching failed:", e);
      throw e;
    }
  },

  triggerVerify: async (investorId) => {
    try {
      const res = await apiClient.post<{ id: string; verificationStatus: "unverified" | "verified" | "risky" | "bounced" }>(
        `/crm/investors/${investorId}/verify`
      );
      set((state) => ({
        investors: state.investors.map((i) =>
          i.id === investorId ? { ...i, verificationStatus: res.verificationStatus } : i
        ),
      }));
      return res.verificationStatus;
    } catch (e) {
      console.error("Email verification failed:", e);
      throw e;
    }
  }
}));
