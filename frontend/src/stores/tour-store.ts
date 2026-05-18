import { create } from "zustand";
import { Step } from "react-joyride";

export type TourType = "welcome" | "deck_builder" | "simulation" | null;

interface TourStore {
  activeTour: TourType;
  run: boolean;
  stepIndex: number;
  startTour: (tour: TourType) => void;
  stopTour: () => void;
  setStepIndex: (index: number) => void;
}

export const useTourStore = create<TourStore>((set) => ({
  activeTour: null,
  run: false,
  stepIndex: 0,
  startTour: (tour) => set({ activeTour: tour, run: true, stepIndex: 0 }),
  stopTour: () => set({ activeTour: null, run: false, stepIndex: 0 }),
  setStepIndex: (index) => set({ stepIndex: index }),
}));
