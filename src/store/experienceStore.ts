import { create } from 'zustand';
import { LanguageEntry, TOTAL_INSTANCES, TOTAL_LANGUAGES } from '../data/languageData';

export type ExperienceStage = 'SCATTER' | 'FORM' | 'BLOOM' | 'QUOTE';

export interface InspectedPhrase {
  instanceIndex: number;
  language: LanguageEntry;
  partName: string;
  worldPosition: [number, number, number];
  distanceToCamera: number;
}

/**
 * High-frequency 60fps animation driver mutated directly by GSAP & R3F useFrame
 * so WebGL renders smoothly without triggering React re-renders.
 */
export const animationDriver = {
  formProgress: 0, // 0 = SCATTER, 1 = stem + leaves + closed rosebud formed
  bloomProgress: 0, // 0 = closed rosebud, 1 = physically unfolded full rose
  scatterGlow: 0.15,
  quoteOpacity: 0,
  elapsedTime: 0,
};

interface ExperienceStore {
  hasEntered: boolean;
  stage: ExperienceStage;
  autoPlay: boolean;
  manualCameraActive: boolean;
  stageProgress: number;
  replayCounter: number;
  hudCollapsed: boolean;
  reducedMotion: boolean;

  selectedPhrase: InspectedPhrase | null;
  hoveredPhrase: InspectedPhrase | null;

  audioInitialized: boolean;
  soundEnabled: boolean;
  ambientOnly: boolean;
  volume: number;

  enterExperience: () => void;
  setStage: (stage: ExperienceStage, fromAutoPlay?: boolean) => void;
  replayExperience: () => void;
  setAutoPlay: (autoPlay: boolean) => void;
  setManualCameraActive: (active: boolean) => void;
  setStageProgress: (progress: number) => void;
  toggleHudCollapsed: () => void;
  setSelectedPhrase: (phrase: InspectedPhrase | null) => void;
  setHoveredPhrase: (phrase: InspectedPhrase | null) => void;
  setAudioInitialized: (ready: boolean) => void;
  toggleSound: () => void;
  setAmbientOnly: (ambientOnly: boolean) => void;
  setVolume: (volume: number) => void;
}

export const useExperienceStore = create<ExperienceStore>((set) => ({
  hasEntered: false,
  stage: 'SCATTER',
  autoPlay: true,
  manualCameraActive: false,
  stageProgress: 0,
  replayCounter: 0,
  hudCollapsed: false,
  reducedMotion:
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,

  selectedPhrase: null,
  hoveredPhrase: null,

  audioInitialized: false,
  soundEnabled: true,
  ambientOnly: false,
  volume: 0.72,

  enterExperience: () =>
    set({
      hasEntered: true,
      stage: 'SCATTER',
      autoPlay: true,
      manualCameraActive: false,
      stageProgress: 0,
    }),

  setStage: (stage, fromAutoPlay = false) =>
    set((state) => ({
      stage,
      autoPlay: fromAutoPlay ? state.autoPlay : false,
      manualCameraActive: fromAutoPlay ? state.manualCameraActive : false,
    })),

  replayExperience: () =>
    set((state) => ({
      stage: 'SCATTER',
      autoPlay: true,
      manualCameraActive: false,
      stageProgress: 0,
      selectedPhrase: null,
      hoveredPhrase: null,
      replayCounter: state.replayCounter + 1,
    })),

  setAutoPlay: (autoPlay) => set({ autoPlay }),
  setManualCameraActive: (manualCameraActive) => set({ manualCameraActive }),
  setStageProgress: (stageProgress) => set({ stageProgress }),
  toggleHudCollapsed: () => set((s) => ({ hudCollapsed: !s.hudCollapsed })),
  setSelectedPhrase: (selectedPhrase) => set({ selectedPhrase }),
  setHoveredPhrase: (hoveredPhrase) => set({ hoveredPhrase }),
  setAudioInitialized: (audioInitialized) => set({ audioInitialized }),
  toggleSound: () => set((s) => ({ soundEnabled: !s.soundEnabled })),
  setAmbientOnly: (ambientOnly) => set({ ambientOnly }),
  setVolume: (volume) => set({ volume: Math.max(0, Math.min(1, volume)) }),
}));

export const EXPERIENCE_COUNTS = {
  totalInstances: TOTAL_INSTANCES,
  totalLanguages: TOTAL_LANGUAGES,
};
