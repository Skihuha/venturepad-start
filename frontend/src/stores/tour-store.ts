import { create } from "zustand";
import { Step } from "react-joyride";

export type TourType = "welcome" | "deck_builder" | "simulation" | null;

interface TourStore {
  activeTour: TourType;
  run: boolean;
  stepIndex: number;
  enabledFeatures: string[] | null | undefined;
  startTour: (tour: TourType, enabledFeatures?: string[] | null) => void;
  stopTour: () => void;
  setStepIndex: (index: number) => void;
}

export const useTourStore = create<TourStore>((set) => ({
  activeTour: null,
  run: false,
  stepIndex: 0,
  enabledFeatures: undefined,
  startTour: (tour, enabledFeatures) => set({ activeTour: tour, run: true, stepIndex: 0, enabledFeatures }),
  stopTour: () => set({ activeTour: null, run: false, stepIndex: 0 }),
  setStepIndex: (index) => set({ stepIndex: index }),
}));
