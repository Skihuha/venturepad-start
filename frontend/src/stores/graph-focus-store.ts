import { create } from "zustand";

// Pages tell the network background what to highlight; any page can open the
// interactive explore mode (optionally focused on a node).
interface GraphFocusState {
  focusId: string | null;        // investor or company uuid
  explore: boolean;
  setFocus: (id: string | null) => void;
  openExplore: (focusId?: string | null) => void;
  closeExplore: () => void;
}

export const useGraphFocus = create<GraphFocusState>((set) => ({
  focusId: null,
  explore: false,
  setFocus: (id) => set({ focusId: id }),
  openExplore: (focusId) => set((s) => ({ explore: true, focusId: focusId === undefined ? s.focusId : focusId })),
  closeExplore: () => set({ explore: false }),
}));
