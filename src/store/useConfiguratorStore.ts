import { create } from 'zustand';
import { getCarById, type BmwCarId } from '../config/bmwFleet';
import type { AngelEyesEffectId } from '../scene/angelEyesEffects';
import type {
  CameraViewId,
  PaintId,
  SeatId,
  SignalMode,
  WheelId,
} from '../config/e60Config';

export type QualityMode = 'balanced' | 'ultra';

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
  // Active BMW M Garage Model
  activeCarId: BmwCarId;

  // Appearance
  paintId: PaintId;
  wheelId: WheelId;
  nightMode: boolean;
  qualityMode: QualityMode;

  // Suspension / Air Ride Lowering (0 = Stock, -80 = Slammed)
  rideHeightMm: number;

  // Lighting
  angelEyesOn: boolean;
  angelEyesColor: string;
  angelEyesEffect: AngelEyesEffectId;
  angelEyesEffectNonce: number;
  headlightsOn: boolean;
  signalMode: SignalMode;

  // Articulated parts
  hoodOpen: boolean;
  trunkOpen: boolean;
  doors: DoorsState;

  // Camera, Showroom & Cabin Seating
  cameraView: CameraViewId;
  seatedSeat: SeatId;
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
  selectCar: (id: BmwCarId) => void;
  setPaintId: (id: PaintId) => void;
  setWheelId: (id: WheelId) => void;
  toggleNightMode: () => void;
  setQualityMode: (mode: QualityMode) => void;
  setRideHeightMm: (mm: number) => void;
  setAngelEyesOn: (on: boolean) => void;
  setAngelEyesColor: (hex: string) => void;
  setAngelEyesEffect: (effect: AngelEyesEffectId) => void;
  toggleHeadlights: () => void;
  setSignalMode: (mode: SignalMode) => void;
  toggleHood: () => void;
  toggleTrunk: () => void;
  toggleDoor: (door: keyof DoorsState) => void;
  toggleAllDoors: () => void;
  closeAllPanels: () => void;
  setCameraView: (view: CameraViewId) => void;
  setSeatedSeat: (seat: SeatId) => void;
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

export function clampRideHeightMm(mm: number): number {
  if (!Number.isFinite(mm)) return 0;
  return Math.max(-80, Math.min(0, Math.round(mm)));
}

export function areAnyDoorsOpen(doors: DoorsState): boolean {
  return doors.frontLeft || doors.frontRight || doors.rearLeft || doors.rearRight;
}

export const useConfiguratorStore = create<ConfiguratorState>((set) => ({
  activeCarId: 'e60-m5',
  paintId: 'siyah',
  wheelId: 'style166',
  nightMode: true,
  qualityMode: 'balanced',
  rideHeightMm: 0,

  angelEyesOn: true,
  angelEyesColor: '#e8f4ff',
  angelEyesEffect: 'static',
  angelEyesEffectNonce: 0,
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
  seatedSeat: 'none',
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

  selectCar: (activeCarId) =>
    set((s) => {
      if (s.activeCarId === activeCarId) return s;
      const car = getCarById(activeCarId);
      if (s.glbUrl && s.glbUrl.startsWith('blob:')) {
        URL.revokeObjectURL(s.glbUrl);
      }
      return {
        activeCarId,
        angelEyesColor: car.defaultDrlHex,
        hoodOpen: false,
        trunkOpen: false,
        doors: {
          frontLeft: false,
          frontRight: false,
          rearLeft: false,
          rearRight: false,
        },
        seatedSeat: 'none',
        glbUrl: null,
        glbName: null,
        glbReport: null,
        glbError: null,
        rpm: s.engineRunning ? 850 : 0,
      };
    }),
  setPaintId: (paintId) => set({ paintId }),
  setWheelId: (wheelId) => set({ wheelId }),
  toggleNightMode: () => set((s) => ({ nightMode: !s.nightMode })),
  setQualityMode: (qualityMode) => set({ qualityMode }),
  setRideHeightMm: (mm) => set({ rideHeightMm: clampRideHeightMm(mm) }),
  setAngelEyesOn: (angelEyesOn) =>
    set((s) => ({
      angelEyesOn,
      angelEyesEffectNonce: angelEyesOn ? s.angelEyesEffectNonce + 1 : s.angelEyesEffectNonce,
    })),
  setAngelEyesColor: (hex) =>
    set((s) => ({
      angelEyesColor: sanitizeHexColor(hex, s.angelEyesColor),
      angelEyesOn: true,
    })),
  setAngelEyesEffect: (angelEyesEffect) =>
    set((s) => ({
      angelEyesEffect,
      angelEyesEffectNonce: s.angelEyesEffectNonce + 1,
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
      seatedSeat: !s.hoodOpen ? 'none' : s.seatedSeat,
      showroomTour: false,
    })),
  toggleTrunk: () =>
    set((s) => ({
      trunkOpen: !s.trunkOpen,
      cameraView: !s.trunkOpen ? 'rear' : s.cameraView,
      seatedSeat: !s.trunkOpen ? 'none' : s.seatedSeat,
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
  setCameraView: (cameraView) =>
    set({ cameraView, seatedSeat: 'none', showroomTour: false }),
  setSeatedSeat: (seatedSeat) =>
    set((s) => ({
      seatedSeat: s.seatedSeat === seatedSeat ? 'none' : seatedSeat,
      showroomTour: false,
    })),
  toggleShowroomTour: () =>
    set((s) => ({
      showroomTour: !s.showroomTour,
      seatedSeat: !s.showroomTour ? 'none' : s.seatedSeat,
    })),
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
  setRpm: (rpm) =>
    set((s) => {
      const maxRpm = getCarById(s.activeCarId).redlineRpm;
      return { rpm: Math.max(0, Math.min(maxRpm, Math.round(rpm))) };
    }),
  setVolume: (volume) => set({ volume: Math.max(0, Math.min(1, volume)) }),
  setCustomAudioName: (customAudioName) => set({ customAudioName }),
  setGlbModel: (glbUrl, glbName) => set({ glbUrl, glbName, glbError: null }),
  setGlbReport: (glbReport) => set({ glbReport }),
  setGlbError: (glbError) => set({ glbError }),
}));
