import { create } from 'zustand';
import { LanguageEntry, TOTAL_INSTANCES, TOTAL_LANGUAGES } from '../data/languageData';
import { getDistributionSummary } from '../lib/particlePositions';

export type ExperienceStage = 'SCATTER' | 'STEM' | 'BLOOM' | 'QUOTE';

export interface InspectedPhrase {
  instanceIndex: number;
  language: LanguageEntry;
  partName: string;
  worldPosition: [number, number, number];
  distanceToCamera: number;
}

export interface RenderTelemetry {
  fps: number;
  drawCalls: number;
  triangles: number;
  pixelRatio: number;
  atlasResolution: number;
  backend: string;
  isMobile: boolean;
}

/**
 * High-frequency 60fps animation driver mutated directly by GSAP & R3F useFrame
 * to avoid React re-renders during continuous WebGL animation.
 */
export const animationDriver = {
  stemProgress: 0,
  bloomProgress: 0,
  scatterGlow: 0.15,
  quoteOpacity: 0,
  elapsedTime: 0,
};

interface ExperienceStore {
  hasEntered: boolean;
  stage: ExperienceStage;
  autoPlay: boolean;
  manualCameraActive: boolean;
  stageProgress: number; // 0..1 within timeline
  replayCounter: number;

  // UI panels
  inspectorOpen: boolean;
  hudCollapsed: boolean;
  reducedMotion: boolean;

  // Interactive phrase inspection
  selectedPhrase: InspectedPhrase | null;
  hoveredPhrase: InspectedPhrase | null;

  // Audio state (remembered for session)
  audioInitialized: boolean;
  soundEnabled: boolean;
  ambientOnly: boolean;
  volume: number;

  // Live telemetry for JSON Inspector
  cameraPosition: [number, number, number];
  cameraTarget: [number, number, number];
  cameraDistance: number;
  cameraFov: number;
  renderTelemetry: RenderTelemetry;

  // Actions
  enterExperience: () => void;
  setStage: (stage: ExperienceStage, fromAutoPlay?: boolean) => void;
  replayExperience: () => void;
  setAutoPlay: (autoPlay: boolean) => void;
  setManualCameraActive: (active: boolean) => void;
  setStageProgress: (progress: number) => void;
  toggleInspector: () => void;
  setInspectorOpen: (open: boolean) => void;
  toggleHudCollapsed: () => void;
  setReducedMotion: (reduced: boolean) => void;
  setSelectedPhrase: (phrase: InspectedPhrase | null) => void;
  setHoveredPhrase: (phrase: InspectedPhrase | null) => void;
  setAudioInitialized: (ready: boolean) => void;
  toggleSound: () => void;
  setSoundEnabled: (enabled: boolean) => void;
  setAmbientOnly: (ambientOnly: boolean) => void;
  setVolume: (volume: number) => void;
  updateCameraTelemetry: (
    pos: [number, number, number],
    target: [number, number, number],
    distance: number,
    fov: number
  ) => void;
  updateRenderTelemetry: (partial: Partial<RenderTelemetry>) => void;
}

export const useExperienceStore = create<ExperienceStore>((set) => ({
  hasEntered: false,
  stage: 'SCATTER',
  autoPlay: true,
  manualCameraActive: false,
  stageProgress: 0,
  replayCounter: 0,

  inspectorOpen: false,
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

  cameraPosition: [0, 0.8, 12.5],
  cameraTarget: [0, 0.2, 0],
  cameraDistance: 12.5,
  cameraFov: 48,
  renderTelemetry: {
    fps: 60,
    drawCalls: 1,
    triangles: TOTAL_INSTANCES * 2,
    pixelRatio: typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1,
    atlasResolution: 4096,
    backend: 'WebGL2',
    isMobile: false,
  },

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
      replayCounter: state.replayCounter + 1,
    })),

  setAutoPlay: (autoPlay) => set({ autoPlay }),
  setManualCameraActive: (manualCameraActive) => set({ manualCameraActive }),
  setStageProgress: (stageProgress) => set({ stageProgress }),
  toggleInspector: () => set((s) => ({ inspectorOpen: !s.inspectorOpen })),
  setInspectorOpen: (inspectorOpen) => set({ inspectorOpen }),
  toggleHudCollapsed: () => set((s) => ({ hudCollapsed: !s.hudCollapsed })),
  setReducedMotion: (reducedMotion) => set({ reducedMotion }),
  setSelectedPhrase: (selectedPhrase) => set({ selectedPhrase }),
  setHoveredPhrase: (hoveredPhrase) => set({ hoveredPhrase }),
  setAudioInitialized: (audioInitialized) => set({ audioInitialized }),
  toggleSound: () => set((s) => ({ soundEnabled: !s.soundEnabled })),
  setSoundEnabled: (soundEnabled) => set({ soundEnabled }),
  setAmbientOnly: (ambientOnly) => set({ ambientOnly }),
  setVolume: (volume) => set({ volume: Math.max(0, Math.min(1, volume)) }),

  updateCameraTelemetry: (cameraPosition, cameraTarget, cameraDistance, cameraFov) =>
    set({ cameraPosition, cameraTarget, cameraDistance, cameraFov }),

  updateRenderTelemetry: (partial) =>
    set((state) => ({
      renderTelemetry: { ...state.renderTelemetry, ...partial },
    })),
}));

export const DATASET_SUMMARY = {
  totalInstances: TOTAL_INSTANCES,
  totalLanguages: TOTAL_LANGUAGES,
  distribution: getDistributionSummary(),
};
