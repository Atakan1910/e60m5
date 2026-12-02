import { create } from 'zustand';
import type { CameraViewId, PaintId, SignalMode, WheelId } from '../config/e60Config';

export interface DoorsState {
  frontLeft: boolean;
  frontRight: boolean;
  rearLeft: boolean;
  rearRight: boolean;
}

export interface GlbRigReport {
  fileName: string;
  paintMeshes: number;
  lightMeshes: number;
  signalMeshes: number;
  wheelMeshes: number;
  movableParts: string[];
}

export interface ConfiguratorState {
  // Appearance
  paintId: PaintId;
  wheelId: WheelId;
  nightMode: boolean;

  // Lighting
  angelEyesOn: boolean;
  angelEyesColor: string;
  headlightsOn: boolean;
  signalMode: SignalMode;

  // Articulated parts
  hoodOpen: boolean;
  trunkOpen: boolean;
  doors: DoorsState;

  // Camera & Showroom
  cameraView: CameraViewId;
  showroomTour: boolean;

  // Engine & Audio
  engineRunning: boolean;
  revving: boolean;
  rpm: number;
  volume: number;
  customAudioName: string | null;

  // Custom Real E60 GLB Model
  glbUrl: string | null;
  glbName: string | null;
  glbReport: GlbRigReport | null;
  glbError: string | null;

  // Actions
  setPaintId: (id: PaintId) => void;
  setWheelId: (id: WheelId) => void;
  toggleNightMode: () => void;
  setAngelEyesOn: (on: boolean) => void;
  setAngelEyesColor: (hex: string) => void;
  toggleHeadlights: () => void;
  setSignalMode: (mode: SignalMode) => void;
  toggleHood: () => void;
  toggleTrunk: () => void;
  toggleDoor: (door: keyof DoorsState) => void;
  toggleAllDoors: () => void;
  closeAllPanels: () => void;
  setCameraView: (view: CameraViewId) => void;
  toggleShowroomTour: () => void;
  setEngineRunning: (running: boolean) => void;
  setRevving: (revving: boolean) => void;
  setRpm: (rpm: number) => void;
  setVolume: (volume: number) => void;
  setCustomAudioName: (name: string | null) => void;
  setGlbModel: (url: string | null, name: string | null) => void;
  setGlbReport: (report: GlbRigReport | null) => void;
  setGlbError: (error: string | null) => void;
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function sanitizeHexColor(input: string, fallback = '#e8f4ff'): string {
  const trimmed = input.trim();
  return HEX_COLOR_RE.test(trimmed) ? trimmed.toLowerCase() : fallback;
}

export function areAnyDoorsOpen(doors: DoorsState): boolean {
  return doors.frontLeft || doors.frontRight || doors.rearLeft || doors.rearRight;
}

export const useConfiguratorStore = create<ConfiguratorState>((set) => ({
  paintId: 'siyah',
  wheelId: 'style166',
  nightMode: true,

  angelEyesOn: true,
  angelEyesColor: '#e8f4ff',
  headlightsOn: false,
  signalMode: 'off',

  hoodOpen: false,
  trunkOpen: false,
  doors: {
    frontLeft: false,
    frontRight: false,
    rearLeft: false,
    rearRight: false,
  },

  cameraView: 'hero',
  showroomTour: false,

  engineRunning: false,
  revving: false,
  rpm: 0,
  volume: 0.72,
  customAudioName: null,

  glbUrl: null,
  glbName: null,
  glbReport: null,
  glbError: null,

  setPaintId: (paintId) => set({ paintId }),
  setWheelId: (wheelId) => set({ wheelId }),
  toggleNightMode: () => set((s) => ({ nightMode: !s.nightMode })),
  setAngelEyesOn: (angelEyesOn) => set({ angelEyesOn }),
  setAngelEyesColor: (hex) =>
    set((s) => ({
      angelEyesColor: sanitizeHexColor(hex, s.angelEyesColor),
      angelEyesOn: true,
    })),
  toggleHeadlights: () => set((s) => ({ headlightsOn: !s.headlightsOn })),
  setSignalMode: (mode) =>
    set((s) => ({
      signalMode: s.signalMode === mode ? 'off' : mode,
    })),
  toggleHood: () =>
    set((s) => ({
      hoodOpen: !s.hoodOpen,
      cameraView: !s.hoodOpen ? 'engine' : s.cameraView,
      showroomTour: false,
    })),
  toggleTrunk: () =>
    set((s) => ({
      trunkOpen: !s.trunkOpen,
      cameraView: !s.trunkOpen ? 'rear' : s.cameraView,
      showroomTour: false,
    })),
  toggleDoor: (door) =>
    set((s) => ({
      doors: { ...s.doors, [door]: !s.doors[door] },
    })),
  toggleAllDoors: () =>
    set((s) => {
      const next = !areAnyDoorsOpen(s.doors);
      return {
        doors: {
          frontLeft: next,
          frontRight: next,
          rearLeft: next,
          rearRight: next,
        },
      };
    }),
  closeAllPanels: () =>
    set({
      hoodOpen: false,
      trunkOpen: false,
      doors: {
        frontLeft: false,
        frontRight: false,
        rearLeft: false,
        rearRight: false,
      },
    }),
  setCameraView: (cameraView) => set({ cameraView, showroomTour: false }),
  toggleShowroomTour: () => set((s) => ({ showroomTour: !s.showroomTour })),
  setEngineRunning: (engineRunning) =>
    set((s) => ({
      engineRunning,
      revving: engineRunning ? s.revving : false,
      rpm: engineRunning ? 850 : 0,
    })),
  setRevving: (revving) =>
    set((s) => ({
      revving: s.engineRunning ? revving : false,
    })),
  setRpm: (rpm) => set({ rpm: Math.max(0, Math.min(8250, Math.round(rpm))) }),
  setVolume: (volume) => set({ volume: Math.max(0, Math.min(1, volume)) }),
  setCustomAudioName: (customAudioName) => set({ customAudioName }),
  setGlbModel: (glbUrl, glbName) => set({ glbUrl, glbName, glbError: null }),
  setGlbReport: (glbReport) => set({ glbReport }),
  setGlbError: (glbError) => set({ glbError }),
}));
