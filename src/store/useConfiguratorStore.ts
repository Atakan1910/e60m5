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
export type VenueId = 'borusan' | 'parking' | 'highway' | 'dyno' | 'studio';
export type WeatherMode = 'clear' | 'rain' | 'snow';
export type DrivingMode = 'static' | 'dyno' | 'highway';
export type SteerDirection = -1 | 0 | 1; // 1 = left (+X), -1 = right (-X), 0 = straight

export interface CrashInfo {
  impactSpeedKmh: number;
  vehicleLabel: string;
  maxSpeedKmh: number;
  distanceKm: number;
}

/**
 * Shared 60-FPS mutable motion channel (zero React re-renders!) so vehicle steering,
 * highway traffic collision, run stats, and CameraRig stay frame-locked on the Night Highway.
 */
export const liveDriveMotion = {
  laneX: 0,
  yawRad: 0,
  crashShake: 0,
  maxSpeedKmh: 10,
  distanceMeters: 0,
};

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

  // Lighting (NO underglow per user request — cabin interior ambient light only!)
  angelEyesOn: boolean;
  angelEyesColor: string;
  angelEyesEffect: AngelEyesEffectId;
  angelEyesEffectNonce: number;
  headlightsOn: boolean;
  signalMode: SignalMode;
  ambientLightOn: boolean;
  ambientLightColor: string;

  // Venue, Weather, Driving Mode, Exhaust Flames & Brand Gauge Cluster
  venueId: VenueId;
  weatherMode: WeatherMode;
  drivingMode: DrivingMode;
  speedKmh: number;
  gear: number;
  crashed: boolean;
  crashInfo: CrashInfo | null;
  highwayResetNonce: number;
  exhaustFlamesOn: boolean;
  showGaugeCluster: boolean;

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
  braking: boolean;
  steerDir: SteerDirection;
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
  setBraking: (braking: boolean) => void;
  setSteerDir: (dir: SteerDirection) => void;
  setRpm: (rpm: number) => void;
  setTelemetry: (rpm: number, speedKmh: number, gear: number) => void;
  setVolume: (volume: number) => void;
  setCustomAudioName: (name: string | null) => void;
  setVenueId: (venue: VenueId) => void;
  setWeatherMode: (weather: WeatherMode) => void;
  setDrivingMode: (mode: DrivingMode) => void;
  triggerCrash: (info: CrashInfo) => void;
  restartHighway: () => void;
  toggleExhaustFlames: () => void;
  setAmbientLightOn: (on: boolean) => void;
  setAmbientLightColor: (hex: string) => void;
  toggleGaugeCluster: () => void;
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
  ambientLightOn: true,
  ambientLightColor: '#ff8a1e',

  venueId: 'borusan',
  weatherMode: 'clear',
  drivingMode: 'static',
  speedKmh: 0,
  gear: 0,
  crashed: false,
  crashInfo: null,
  highwayResetNonce: 0,
  exhaustFlamesOn: true,
  showGaugeCluster: true,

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
  braking: false,
  steerDir: 0,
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
        revving: false,
        braking: false,
        steerDir: 0,
        crashed: false,
        crashInfo: null,
        speedKmh: s.drivingMode === 'highway' ? 10 : 0,
        gear: s.drivingMode === 'highway' ? 1 : 0,
        rpm: s.drivingMode === 'highway' ? 1280 : s.engineRunning ? 850 : 0,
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
      braking: engineRunning ? s.braking : false,
      rpm: engineRunning ? 850 : 0,
    })),
  setRevving: (revving) =>
    set((s) => ({
      revving: s.engineRunning ? revving : false,
    })),
  setBraking: (braking) => set({ braking }),
  setSteerDir: (steerDir) => set({ steerDir }),
  setRpm: (rpm) =>
    set((s) => {
      const maxRpm = getCarById(s.activeCarId).redlineRpm;
      return { rpm: Math.max(0, Math.min(maxRpm, Math.round(rpm))) };
    }),
  setTelemetry: (rpm, speedKmh, gear) =>
    set((s) => {
      const maxRpm = getCarById(s.activeCarId).redlineRpm;
      return {
        rpm: Math.max(0, Math.min(maxRpm, Math.round(rpm))),
        speedKmh: Math.max(0, Math.min(380, Math.round(speedKmh))),
        gear: Math.max(0, Math.min(9, Math.round(gear))),
      };
    }),
  setVolume: (volume) => set({ volume: Math.max(0, Math.min(1, volume)) }),
  setCustomAudioName: (customAudioName) => set({ customAudioName }),
  setVenueId: (venueId) =>
    set((s) => {
      if (s.venueId === venueId) return s;
      const nextDriving: DrivingMode =
        venueId === 'dyno'
          ? 'dyno'
          : venueId === 'highway'
            ? 'highway'
            : 'static';
      const activeDynamic = nextDriving !== 'static';
      const isHighway = nextDriving === 'highway';
      liveDriveMotion.laneX = 0;
      liveDriveMotion.yawRad = 0;
      liveDriveMotion.crashShake = 0;
      liveDriveMotion.maxSpeedKmh = isHighway ? 10 : 0;
      liveDriveMotion.distanceMeters = 0;
      return {
        venueId,
        drivingMode: nextDriving,
        nightMode: venueId === 'highway' ? true : venueId === 'studio' ? false : s.nightMode,
        headlightsOn: venueId === 'highway' ? true : s.headlightsOn,
        engineRunning: activeDynamic ? true : s.engineRunning,
        revving: false,
        braking: false,
        steerDir: 0,
        crashed: false,
        crashInfo: null,
        highwayResetNonce: isHighway ? s.highwayResetNonce + 1 : s.highwayResetNonce,
        rpm: isHighway ? 1280 : activeDynamic ? 850 : s.engineRunning ? 850 : 0,
        speedKmh: isHighway ? 10 : 0,
        gear: isHighway ? 1 : 0,
        hoodOpen: activeDynamic ? false : s.hoodOpen,
        trunkOpen: activeDynamic ? false : s.trunkOpen,
        doors: activeDynamic
          ? { frontLeft: false, frontRight: false, rearLeft: false, rearRight: false }
          : s.doors,
      };
    }),
  setWeatherMode: (weatherMode) => set({ weatherMode }),
  setDrivingMode: (drivingMode) =>
    set((s) => {
      if (s.drivingMode === drivingMode) return s;
      const nextVenue: VenueId =
        drivingMode === 'dyno'
          ? 'dyno'
          : drivingMode === 'highway'
            ? 'highway'
            : s.venueId === 'dyno' || s.venueId === 'highway'
              ? 'borusan'
              : s.venueId;
      const activeDynamic = drivingMode !== 'static';
      const isHighway = drivingMode === 'highway';
      liveDriveMotion.laneX = 0;
      liveDriveMotion.yawRad = 0;
      liveDriveMotion.crashShake = 0;
      liveDriveMotion.maxSpeedKmh = isHighway ? 10 : 0;
      liveDriveMotion.distanceMeters = 0;
      return {
        drivingMode,
        venueId: nextVenue,
        nightMode: drivingMode === 'highway' ? true : s.nightMode,
        headlightsOn: drivingMode === 'highway' ? true : s.headlightsOn,
        engineRunning: activeDynamic ? true : s.engineRunning,
        revving: false,
        braking: false,
        steerDir: 0,
        crashed: false,
        crashInfo: null,
        highwayResetNonce: isHighway ? s.highwayResetNonce + 1 : s.highwayResetNonce,
        rpm: isHighway ? 1280 : activeDynamic ? 850 : s.engineRunning ? 850 : 0,
        speedKmh: isHighway ? 10 : 0,
        gear: isHighway ? 1 : 0,
        hoodOpen: activeDynamic ? false : s.hoodOpen,
        trunkOpen: activeDynamic ? false : s.trunkOpen,
        doors: activeDynamic
          ? { frontLeft: false, frontRight: false, rearLeft: false, rearRight: false }
          : s.doors,
      };
    }),
  triggerCrash: (info) =>
    set({
      crashed: true,
      crashInfo: info,
      revving: false,
      braking: true,
      steerDir: 0,
      engineRunning: false,
      signalMode: 'hazard',
      speedKmh: 0,
      gear: 0,
      rpm: 0,
    }),
  restartHighway: () =>
    set((s) => {
      liveDriveMotion.laneX = 0;
      liveDriveMotion.yawRad = 0;
      liveDriveMotion.crashShake = 0;
      liveDriveMotion.maxSpeedKmh = 10;
      liveDriveMotion.distanceMeters = 0;
      return {
        drivingMode: 'highway',
        venueId: 'highway',
        nightMode: true,
        headlightsOn: true,
        crashed: false,
        crashInfo: null,
        signalMode: 'off',
        engineRunning: true,
        revving: false,
        braking: false,
        steerDir: 0,
        speedKmh: 10,
        gear: 1,
        rpm: 1280,
        highwayResetNonce: s.highwayResetNonce + 1,
      };
    }),
  toggleExhaustFlames: () => set((s) => ({ exhaustFlamesOn: !s.exhaustFlamesOn })),
  setAmbientLightOn: (ambientLightOn) => set({ ambientLightOn }),
  setAmbientLightColor: (hex) =>
    set((s) => ({
      ambientLightColor: sanitizeHexColor(hex, s.ambientLightColor),
      ambientLightOn: true,
    })),
  toggleGaugeCluster: () => set((s) => ({ showGaugeCluster: !s.showGaugeCluster })),
  setGlbModel: (glbUrl, glbName) => set({ glbUrl, glbName, glbError: null }),
  setGlbReport: (glbReport) => set({ glbReport }),
  setGlbError: (glbError) => set({ glbError }),
}));
