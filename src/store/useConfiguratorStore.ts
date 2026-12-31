import { create } from 'zustand';
import { getCarById, type BmwCarId } from '../config/bmwFleet';
import type {
  GearRatioPresetId,
  PaintFinishId,
  SpoilerId,
  SuspensionStiffnessId,
  TuningStageId,
  TurboIntakeId,
  WheelSizeInch,
  WindowTintId,
} from '../config/tuningConfig';
import type { AngelEyesEffectId } from '../scene/angelEyesEffects';
import type {
  CameraViewId,
  PaintId,
  SeatId,
  SignalMode,
  WheelId,
} from '../config/e60Config';
import {
  readBestDriftScore,
  readBestTimeAttackSec,
  type GameMode,
} from '../scene/components/gameModeMath';

export type QualityMode = 'balanced' | 'ultra';
export type VfxDensity = 'low' | 'medium' | 'high';
export type VenueId = 'borusan' | 'parking' | 'highway' | 'topspeed' | 'mountain' | 'dyno' | 'studio';
export type WeatherMode = 'clear' | 'rain' | 'fog' | 'snow';
export type TimeOfDay = 'noon' | 'sunset' | 'night';
export type DriveCameraMode = 'chase_near' | 'chase_far' | 'hood' | 'cockpit' | 'orbit';
export type DrivingMode = 'static' | 'dyno' | 'highway' | 'topspeed' | 'mountain';
export type ActiveMenuTab = 'none' | 'garage' | 'tuning' | 'map' | 'settings';
export type ActiveTuningSubTab = 'motor' | 'paint' | 'wheels' | 'spoiler' | 'exhaust' | 'optics' | 'inspect';
export type TransmissionMode = 'auto' | 'manual';
/** Physics driving mode: 'normal' (Normal Sürüş — default) vs 'drift' (Drift Modu — pro drift mechanical setup) */
export type SteeringMode = 'normal' | 'drift';
/** Driver steering direction: +1 = RIGHT (D / ArrowRight / -X), -1 = LEFT (A / ArrowLeft / +X), 0 = straight */
export type SteerDirection = -1 | 0 | 1;

export interface AudioMixSettings {
  engine: number;
  exhaust: number;
  effects: number;
}

export interface StageFinishSummary {
  gameMode: GameMode;
  endpoint: 'summit' | 'start';
  totalTimeSec: number;
  sectorTimes: [number | null, number | null, number | null];
  bestSectorTimes: [number, number, number] | null;
  isNewTimeRecord: boolean;
  bestTimeSec: number | null;
  maxSpeedKmh: number;
  distanceKm: number;
  driftScore: number;
  isNewDriftRecord: boolean;
  bestDriftScore: number;
  hasGhostAvailable: boolean;
}

export const DRIVE_CAMERA_ORDER: readonly DriveCameraMode[] = [
  'chase_near',
  'chase_far',
  'hood',
  'cockpit',
  'orbit',
] as const;

export function getDriveCameraLabel(mode: DriveCameraMode): string {
  switch (mode) {
    case 'chase_near':
      return 'Takip (Yakın)';
    case 'chase_far':
      return 'Takip (Uzak)';
    case 'hood':
      return 'Kaput Kamerası';
    case 'cockpit':
      return 'Kokpit (İç)';
    case 'orbit':
      return 'Serbest / Fotoğraf';
  }
}

export function isRoadDrivingMode(mode: DrivingMode): mode is 'highway' | 'topspeed' | 'mountain' {
  return mode === 'highway' || mode === 'topspeed' || mode === 'mountain';
}

export interface CrashInfo {
  impactSpeedKmh: number;
  vehicleLabel: string;
  maxSpeedKmh: number;
  distanceKm: number;
  makasScore?: number;
  bestCombo?: number;
}

export interface MakasToastEvent {
  id: number;
  points: number;
  combo: number;
  label: string;
}

export const HIGHWAY_SPEED_LIMIT_KMH = 130;

export interface RadarTicket {
  id: number;
  ticketCode: string;
  carName: string;
  speedKmh: number;
  limitKmh: number;
  excessKmh: number;
  fineTl: number;
  tierLabel: string;
  kmMark: string;
}

/** Turkish motorway EDS speed radar fine tiers (130 km/h limit) */
export function computeRadarFine(
  speedKmh: number,
  limitKmh = HIGHWAY_SPEED_LIMIT_KMH,
): { fineTl: number; tierLabel: string } | null {
  const rounded = Math.round(speedKmh);
  if (rounded <= limitKmh) return null;
  const pct = ((rounded - limitKmh) / limitKmh) * 100;
  if (pct <= 30) return { fineTl: 2167, tierLabel: '%10–30 Hız Aşımı' };
  if (pct <= 50) return { fineTl: 4512, tierLabel: '%30–50 Hız Aşımı' };
  return { fineTl: 9267, tierLabel: '%50+ Aşırı Hız' };
}

const BEST_MAKAS_STORAGE_KEY = 'performans_garaji_best_makas_v1';

function readBestMakasScore(): number {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 0;
    const raw = window.localStorage.getItem(BEST_MAKAS_STORAGE_KEY);
    const parsed = raw ? Number.parseInt(raw, 10) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function writeBestMakasScore(score: number): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(BEST_MAKAS_STORAGE_KEY, String(Math.round(score)));
    }
  } catch {
    // ignore storage quota/privacy restrictions
  }
}

import {
  activeHighwayCourse,
  type CourseProfile,
} from '../scene/components/highwayCurveMath';
import {
  MOUNTAIN_ROUTE_LENGTH_M,
  MOUNTAIN_START_ALTITUDE_M,
  activeMountainRoute,
  type MountainRouteDirection,
} from '../scene/components/mountainRouteMath';
import {
  createEmptyDragyBest,
  createInitialDragyState,
  resetDragyRun,
} from '../scene/components/topSpeedTrackMath';
import type { RoadSurfaceType } from '../scene/components/highwayHandlingMath';

/**
 * Shared 60-FPS mutable motion channel (zero React re-renders!) so vehicle steering,
 * curved highway/mountain physics, traffic collision, Selektör flash, run stats, and CameraRig stay frame-locked.
 */
export const liveDriveMotion = {
  // TRUE WORLD-SPACE 3D RIGID-BODY STATE (updated at 120 Hz fixed substep -> zero React re-renders!)
  x: 0,
  y: 0,
  z: 0,
  vx: 0,
  vz: 0,
  heading: 0,
  yawRate: 0,
  vLong: 0,
  vLat: 0,
  alphaFront: 0,
  alphaRear: 0,
  steerAngle: 0,
  counterSteerBias: 0,
  driftAngleRad: 0,
  fzFront: 8400,
  fzRear: 7900,
  wheelSpin: [0, 0, 0, 0] as [number, number, number, number],
  susp: [0, 0, 0, 0] as [number, number, number, number],

  // Legacy-compatible road-projection & sprung telemetry mirrors (derived purely from rigid-body state!)
  laneX: 0,
  laneY: 0,
  sprungY: 0,
  latVel: 0,
  steerInput: 0,
  frontWheelSteerRad: 0,
  rootRotX: 0,
  yawRad: 0,
  rootRotZ: 0,
  rollRad: 0,
  pitchRad: 0,
  lateralG: 0,
  longG: 0,
  peakLatG: 0,
  peakLongG: 0,
  throttleAmount: 0,
  brakeAmount: 0,
  steerAngleNorm: 0,
  frontGripLoad: 0.5,
  rearGripLoad: 0.5,
  rpmLive: 0,
  gearLive: 0,
  redlineLive: 8250,
  tireSlipRatio: 0,
  driftIntensity: 0,
  wheelSpinRatio: 0,
  brakeHeat: 0,
  rearWheelsLocked: false,
  brakingActive: false,
  absActive: false,
  surfaceType: 'asphalt' as RoadSurfaceType,
  roadCurvature: 0,
  roadBankRad: 0,
  roadGradeRad: 0,
  lookAheadHeading: 0,
  upcomingCurveDir: 0 as -1 | 0 | 1,
  upcomingCurveSeverity: 0 as 0 | 1 | 2 | 3,
  upcomingCurveChicane: false,
  barrierScrape: 0,
  barrierSide: 0 as -1 | 0 | 1,
  crashShake: 0,
  speedKmh: 0,
  lookBackActive: false,
  maxSpeedKmh: 10,
  distanceMeters: 0,
  routeProgressMeters: 0,
  altitudeMeters: MOUNTAIN_START_ALTITUDE_M,
  inTunnel: false,
  finishingMountain: false,
  gamepadConnected: false,
  // FAZ 3 Live Game-Mode & Ghost Telemetry (zero React re-renders!)
  countdownSec: 0,
  raceElapsedSec: 0,
  sectorSplits: [null, null, null] as [number | null, number | null, number | null],
  lastSectorIdx: -1 as -1 | 0 | 1 | 2,
  lastSectorDeltaSec: null as number | null,
  ghostDeltaSec: 0,
  ghostSpeedDeltaKmh: 0,
  ghostDeltaValid: false,
  driftTotalScore: 0,
  driftActivePoints: 0,
  driftCombo: 1,
  driftIsActive: false,
  driftComboBrokenTimer: 0,
  driftLastBrokenPoints: 0,
  /** Queued single-frame manual shift command (+1 up, -1 down, 0 none) */
  pendingManualShift: 0 as -1 | 0 | 1,
  /** Nonce incremented by R ("Yola Sıfırla") to recenter car cleanly without restarting stage */
  roadResetNonce: 0,
  /** Live zero-re-render Dragy 0-100 / 100-200 / 0-400m / Vmax telemetry for Top Speed track */
  dragy: createInitialDragyState(),
  dragyBest: createEmptyDragyBest(),
  hasHoodPivot: false,
  hasTrunkPivot: false,
  highBeamFlashUntil: 0,
  selektorNonce: 0,
  bestCombo: 0,
};

/**
 * Zero-React-re-render 60 FPS WebGL renderer & frame-time diagnostics channel for the F4 Hitch Monitor.
 */
export const livePerfStats = {
  fps: 60,
  frameMs: 16.6,
  avgFrameMs: 16.6,
  maxFrameMs3s: 16.6,
  drawCalls: 0,
  triangles: 0,
  programs: 0,
  geometries: 0,
  textures: 0,
  hitchCount: 0,
};

function resetRoadLiveMotion(profile: CourseProfile | 'topspeed' | null): void {
  const isRoad = profile !== null;
  const isTopSpeed = profile === 'topspeed';
  liveDriveMotion.x = 0;
  liveDriveMotion.y = 0;
  liveDriveMotion.z = 0;
  liveDriveMotion.vx = 0;
  liveDriveMotion.vz = 0;
  liveDriveMotion.heading = 0;
  liveDriveMotion.yawRate = 0;
  liveDriveMotion.vLong = 0;
  liveDriveMotion.vLat = 0;
  liveDriveMotion.alphaFront = 0;
  liveDriveMotion.alphaRear = 0;
  liveDriveMotion.steerAngle = 0;
  liveDriveMotion.counterSteerBias = 0;
  liveDriveMotion.driftAngleRad = 0;
  liveDriveMotion.fzFront = 8400;
  liveDriveMotion.fzRear = 7900;
  liveDriveMotion.wheelSpin[0] = 0;
  liveDriveMotion.wheelSpin[1] = 0;
  liveDriveMotion.wheelSpin[2] = 0;
  liveDriveMotion.wheelSpin[3] = 0;
  liveDriveMotion.susp[0] = 0;
  liveDriveMotion.susp[1] = 0;
  liveDriveMotion.susp[2] = 0;
  liveDriveMotion.susp[3] = 0;
  liveDriveMotion.laneX = 0;
  liveDriveMotion.laneY = 0;
  liveDriveMotion.latVel = 0;
  liveDriveMotion.steerInput = 0;
  liveDriveMotion.frontWheelSteerRad = 0;
  liveDriveMotion.rootRotX = 0;
  liveDriveMotion.yawRad = 0;
  liveDriveMotion.rootRotZ = 0;
  liveDriveMotion.rollRad = 0;
  liveDriveMotion.pitchRad = 0;
  liveDriveMotion.lateralG = 0;
  liveDriveMotion.longG = 0;
  liveDriveMotion.peakLatG = 0;
  liveDriveMotion.peakLongG = 0;
  liveDriveMotion.throttleAmount = 0;
  liveDriveMotion.brakeAmount = 0;
  liveDriveMotion.steerAngleNorm = 0;
  liveDriveMotion.frontGripLoad = 0.5;
  liveDriveMotion.rearGripLoad = 0.5;
  liveDriveMotion.tireSlipRatio = 0;
  liveDriveMotion.driftIntensity = 0;
  liveDriveMotion.wheelSpinRatio = 0;
  liveDriveMotion.brakeHeat = 0;
  liveDriveMotion.rearWheelsLocked = false;
  liveDriveMotion.brakingActive = false;
  liveDriveMotion.absActive = false;
  liveDriveMotion.surfaceType = 'asphalt';
  liveDriveMotion.roadCurvature = 0;
  liveDriveMotion.roadBankRad = 0;
  liveDriveMotion.roadGradeRad = 0;
  liveDriveMotion.lookAheadHeading = 0;
  liveDriveMotion.upcomingCurveDir = 0;
  liveDriveMotion.upcomingCurveSeverity = 0;
  liveDriveMotion.upcomingCurveChicane = false;
  liveDriveMotion.barrierScrape = 0;
  liveDriveMotion.barrierSide = 0;
  liveDriveMotion.crashShake = 0;
  liveDriveMotion.speedKmh = isRoad && !isTopSpeed ? 10 : 0;
  liveDriveMotion.lookBackActive = false;
  liveDriveMotion.maxSpeedKmh = isRoad && !isTopSpeed ? 10 : 0;
  liveDriveMotion.distanceMeters = 0;
  liveDriveMotion.routeProgressMeters = 0;
  liveDriveMotion.altitudeMeters = MOUNTAIN_START_ALTITUDE_M;
  liveDriveMotion.inTunnel = false;
  liveDriveMotion.finishingMountain = false;
  liveDriveMotion.countdownSec = 0;
  liveDriveMotion.raceElapsedSec = 0;
  liveDriveMotion.sectorSplits = [null, null, null];
  liveDriveMotion.lastSectorIdx = -1;
  liveDriveMotion.lastSectorDeltaSec = null;
  liveDriveMotion.ghostDeltaSec = 0;
  liveDriveMotion.ghostSpeedDeltaKmh = 0;
  liveDriveMotion.ghostDeltaValid = false;
  liveDriveMotion.driftTotalScore = 0;
  liveDriveMotion.driftActivePoints = 0;
  liveDriveMotion.driftCombo = 1;
  liveDriveMotion.driftIsActive = false;
  liveDriveMotion.driftComboBrokenTimer = 0;
  liveDriveMotion.driftLastBrokenPoints = 0;
  liveDriveMotion.pendingManualShift = 0;
  liveDriveMotion.bestCombo = 0;
  resetDragyRun(liveDriveMotion.dragy, 0, 0);
  if (profile === 'highway') {
    // Generate a brand-new non-repeating Autobahn motorway course on every highway session/restart!
    const freshSeed = ((Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0) || 1337;
    activeHighwayCourse.reset(freshSeed, 'highway');
  } else if (profile === 'mountain') {
    activeMountainRoute.buildFrame(0, 1);
  }
}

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
  paintFinish: PaintFinishId;
  customPaintHex: string | null;
  windowTint: WindowTintId;
  wheelId: WheelId;
  nightMode: boolean;
  timeOfDay: TimeOfDay;
  qualityMode: QualityMode;

  // Performance Tuning, Exhaust & Aero Customization
  tuningStage: TuningStageId;
  turboIntake: TurboIntakeId;
  suspensionStiffness: SuspensionStiffnessId;
  gearRatioPreset: GearRatioPresetId;
  spoiler: SpoilerId;
  wheelSizeInch: WheelSizeInch;
  varexOpen: boolean;

  // Graphics, Audio Mixer, Camera Sensitivity, Ghost & Telemetry Settings
  shadowsEnabled: boolean;
  bloomEnabled: boolean;
  vfxDensity: VfxDensity;
  audioMix: AudioMixSettings;
  cameraSensitivity: number;
  ghostEnabled: boolean;
  telemetryVisible: boolean;
  physicsDebugVisible: boolean;
  perfMonitorVisible: boolean;

  // Game Modes & Stage Completion Summary
  gameMode: GameMode;
  stageFinishSummary: StageFinishSummary | null;
  bestTimeAttackSec: number | null;
  bestDriftScore: number;

  // Suspension / Air Ride Lowering (0 = Stock, -80 = Slammed)
  rideHeightMm: number;

  // Lighting (strictly exterior factory optics — zero underglow & zero cabin ambient light)
  angelEyesOn: boolean;
  angelEyesColor: string;
  angelEyesEffect: AngelEyesEffectId;
  angelEyesEffectNonce: number;
  headlightsOn: boolean;
  signalMode: SignalMode;

  // Venue, Weather, Driving Mode, Exhaust Flames & Brand Gauge Cluster
  venueId: VenueId;
  weatherMode: WeatherMode;
  drivingMode: DrivingMode;
  speedKmh: number;
  gear: number;
  crashed: boolean;
  crashInfo: CrashInfo | null;
  highwayResetNonce: number;
  mountainRouteDirection: MountainRouteDirection;
  mountainFinished: 'summit' | 'start' | null;
  showGaugeCluster: boolean;
  photoMode: boolean;

  // Highway Makas Near-Miss Combo & High-Score
  makasScore: number;
  makasCombo: number;
  bestMakasScore: number;
  makasToast: MakasToastEvent | null;

  // Highway Roadside Speed Radar Tickets (EDS)
  radarTicketCount: number;
  totalFineTl: number;
  activeRadarTicket: RadarTicket | null;
  radarFlashNonce: number;

  // Articulated parts
  hoodOpen: boolean;
  trunkOpen: boolean;
  doors: DoorsState;

  // Camera, Showroom & Cabin Seating
  cameraView: CameraViewId;
  cameraFocusNonce: number;
  activeMenuTab: ActiveMenuTab;
  activeTuningSubTab: ActiveTuningSubTab;
  driveCameraMode: DriveCameraMode;
  seatedSeat: SeatId;
  showroomTour: boolean;

  // Driving Assists, Transmission & Traffic
  transmissionMode: TransmissionMode;
  steeringMode: SteeringMode;
  absEnabled: boolean;
  tcsEnabled: boolean;
  trafficEnabled: boolean;
  handbrake: boolean;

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
  setPaintFinish: (finish: PaintFinishId) => void;
  setCustomPaintHex: (hex: string | null) => void;
  setWindowTint: (tint: WindowTintId) => void;
  setWheelId: (id: WheelId) => void;
  setWheelSizeInch: (inch: WheelSizeInch) => void;
  setTuningStage: (stage: TuningStageId) => void;
  setTurboIntake: (intake: TurboIntakeId) => void;
  setSuspensionStiffness: (stiffness: SuspensionStiffnessId) => void;
  setGearRatioPreset: (preset: GearRatioPresetId) => void;
  setSpoiler: (spoiler: SpoilerId) => void;
  toggleVarex: () => void;
  setShadowsEnabled: (on: boolean) => void;
  setBloomEnabled: (on: boolean) => void;
  setVfxDensity: (density: VfxDensity) => void;
  setAudioMix: (partial: Partial<AudioMixSettings>) => void;
  setCameraSensitivity: (val: number) => void;
  toggleGhostEnabled: () => void;
  setGhostEnabled: (on: boolean) => void;
  toggleTelemetryVisible: () => void;
  togglePhysicsDebug: () => void;
  togglePerfMonitor: () => void;
  setGameMode: (mode: GameMode) => void;
  startMountainGameMode: (mode: GameMode) => void;
  toggleMountainDriftMode: () => void;
  completeMountainStage: (summary: StageFinishSummary) => void;
  toggleNightMode: () => void;
  setTimeOfDay: (tod: TimeOfDay) => void;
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
  setActiveMenuTab: (tab: ActiveMenuTab) => void;
  setActiveTuningSubTab: (sub: ActiveTuningSubTab) => void;
  setDriveCameraMode: (mode: DriveCameraMode) => void;
  cycleDriveCameraMode: () => void;
  setSeatedSeat: (seat: SeatId) => void;
  toggleShowroomTour: () => void;
  setEngineRunning: (running: boolean) => void;
  setRevving: (revving: boolean) => void;
  setBraking: (braking: boolean) => void;
  setHandbrake: (handbrake: boolean) => void;
  setSteerDir: (dir: SteerDirection) => void;
  setTransmissionMode: (mode: TransmissionMode) => void;
  toggleTransmissionMode: () => void;
  setSteeringMode: (mode: SteeringMode) => void;
  toggleSteeringMode: () => void;
  toggleAbs: () => void;
  toggleTcs: () => void;
  toggleTraffic: () => void;
  setTrafficEnabled: (enabled: boolean) => void;
  queueManualShift: (dir: -1 | 1) => void;
  resetVehicleToRoad: () => void;
  setRpm: (rpm: number) => void;
  setTelemetry: (rpm: number, speedKmh: number, gear: number) => void;
  triggerSelektorFlash: () => void;
  togglePhotoMode: () => void;
  setPhotoMode: (on: boolean) => void;
  awardMakas: (basePoints: number, vehicleLabel: string) => void;
  resetMakasCombo: () => void;
  issueRadarTicket: (speedKmh: number, carName: string, distanceMeters: number) => void;
  dismissRadarTicket: () => void;
  setVolume: (volume: number) => void;
  setCustomAudioName: (name: string | null) => void;
  setVenueId: (venue: VenueId) => void;
  setWeatherMode: (weather: WeatherMode) => void;
  setDrivingMode: (mode: DrivingMode) => void;
  triggerCrash: (info: CrashInfo) => void;
  restartHighway: () => void;
  restartMountain: () => void;
  turnAroundMountain: () => void;
  jumpMountainToMeters: (meters: number) => void;
  setMountainFinished: (endpoint: 'summit' | 'start' | null) => void;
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
  paintFinish: 'gloss',
  customPaintHex: null,
  windowTint: 'medium',
  wheelId: 'style166',
  wheelSizeInch: 19,
  tuningStage: 'stock',
  turboIntake: 'stock',
  suspensionStiffness: 'sport',
  gearRatioPreset: 'balanced',
  spoiler: 'none',
  varexOpen: false,
  shadowsEnabled: true,
  bloomEnabled: false,
  vfxDensity: 'medium',
  audioMix: { engine: 1.0, exhaust: 1.0, effects: 1.0 },
  cameraSensitivity: 1.0,
  ghostEnabled: true,
  telemetryVisible: false,
  physicsDebugVisible: false,
  perfMonitorVisible: false,
  gameMode: 'free_roam',
  stageFinishSummary: null,
  bestTimeAttackSec: readBestTimeAttackSec('mountain_6400'),
  bestDriftScore: readBestDriftScore(),
  nightMode: true,
  timeOfDay: 'night',
  qualityMode: 'balanced',
  rideHeightMm: 0,

  angelEyesOn: true,
  angelEyesColor: '#e8f4ff',
  angelEyesEffect: 'static',
  angelEyesEffectNonce: 0,
  headlightsOn: false,
  signalMode: 'off',

  venueId: 'borusan',
  weatherMode: 'clear',
  drivingMode: 'static',
  speedKmh: 0,
  gear: 0,
  crashed: false,
  crashInfo: null,
  highwayResetNonce: 0,
  mountainRouteDirection: 1,
  mountainFinished: null,
  showGaugeCluster: true,
  photoMode: false,

  makasScore: 0,
  makasCombo: 0,
  bestMakasScore: readBestMakasScore(),
  makasToast: null,

  radarTicketCount: 0,
  totalFineTl: 0,
  activeRadarTicket: null,
  radarFlashNonce: 0,

  hoodOpen: false,
  trunkOpen: false,
  doors: {
    frontLeft: false,
    frontRight: false,
    rearLeft: false,
    rearRight: false,
  },

  cameraView: 'hero',
  cameraFocusNonce: 0,
  activeMenuTab: 'none',
  activeTuningSubTab: 'motor',
  driveCameraMode: 'chase_near',
  seatedSeat: 'none',
  showroomTour: false,

  transmissionMode: 'auto',
  steeringMode: 'normal',
  absEnabled: true,
  tcsEnabled: true,
  trafficEnabled: true,
  handbrake: false,

  engineRunning: false,
  revving: false,
  braking: false,
  steerDir: 0,
  rpm: 0,
  volume: 0.1,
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
        // Default Clio V 1.3 TCe straight into authentic Iron Blue (Demir Mavi, slot 'lacivert') matching owner spec!
        paintId: activeCarId === 'clio-13tce' ? 'lacivert' : s.paintId,
        customPaintHex: activeCarId === 'clio-13tce' ? null : s.customPaintHex,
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
        handbrake: false,
        steerDir: 0,
        crashed: false,
        crashInfo: null,
        speedKmh: isRoadDrivingMode(s.drivingMode) ? 10 : 0,
        gear: isRoadDrivingMode(s.drivingMode) ? 1 : 0,
        rpm: isRoadDrivingMode(s.drivingMode) ? 1280 : s.engineRunning ? 850 : 0,
      };
    }),
  setPaintId: (paintId) => set({ paintId, customPaintHex: null }),
  setPaintFinish: (paintFinish) => set({ paintFinish }),
  setCustomPaintHex: (hex) =>
    set({ customPaintHex: hex ? sanitizeHexColor(hex, '#10141c') : null }),
  setWindowTint: (windowTint) => set({ windowTint }),
  setWheelId: (wheelId) => set({ wheelId }),
  setTuningStage: (tuningStage) => set({ tuningStage }),
  toggleVarex: () => set((s) => ({ varexOpen: !s.varexOpen })),
  toggleNightMode: () =>
    set((s) => {
      const nextNight = !s.nightMode;
      return { nightMode: nextNight, timeOfDay: nextNight ? 'night' : 'noon' };
    }),
  setTimeOfDay: (timeOfDay) =>
    set({
      timeOfDay,
      nightMode: timeOfDay === 'night',
      headlightsOn: timeOfDay === 'night' ? true : timeOfDay === 'sunset',
    }),
  setQualityMode: (qualityMode) =>
    set({
      qualityMode,
      bloomEnabled: qualityMode === 'ultra',
    }),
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
    set((s) => ({
      cameraView,
      cameraFocusNonce: s.cameraFocusNonce + 1,
      driveCameraMode: 'orbit',
      seatedSeat: 'none',
      showroomTour: false,
    })),
  setActiveMenuTab: (activeMenuTab) =>
    set((s) => {
      const enteringMotor = activeMenuTab === 'tuning' && s.activeTuningSubTab === 'motor';
      const leavingTuning = s.activeMenuTab === 'tuning' && activeMenuTab !== 'tuning';
      return {
        activeMenuTab,
        seatedSeat: activeMenuTab === 'none' || activeMenuTab === 'garage' || activeMenuTab === 'map' ? 'none' : s.seatedSeat,
        showroomTour: false,
        hoodOpen: enteringMotor ? true : leavingTuning ? false : s.hoodOpen,
      };
    }),
  setActiveTuningSubTab: (activeTuningSubTab) =>
    set((s) => ({
      activeTuningSubTab,
      activeMenuTab: 'tuning',
      seatedSeat: activeTuningSubTab === 'inspect' ? s.seatedSeat : 'none',
      showroomTour: false,
      hoodOpen: activeTuningSubTab === 'motor',
    })),
  setDriveCameraMode: (driveCameraMode) =>
    set({
      driveCameraMode,
      seatedSeat: driveCameraMode === 'cockpit' ? 'driver' : 'none',
      showroomTour: false,
    }),
  cycleDriveCameraMode: () =>
    set((s) => {
      const idx = DRIVE_CAMERA_ORDER.indexOf(s.driveCameraMode);
      const next = DRIVE_CAMERA_ORDER[(idx + 1) % DRIVE_CAMERA_ORDER.length];
      return {
        driveCameraMode: next,
        seatedSeat: next === 'cockpit' ? 'driver' : 'none',
        showroomTour: false,
      };
    }),
  setSeatedSeat: (seatedSeat) =>
    set((s) => {
      const nextSeat = s.seatedSeat === seatedSeat ? 'none' : seatedSeat;
      return {
        seatedSeat: nextSeat,
        driveCameraMode: nextSeat === 'driver' ? 'cockpit' : s.driveCameraMode === 'cockpit' ? 'chase_near' : s.driveCameraMode,
        showroomTour: false,
      };
    }),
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
  setHandbrake: (handbrake) => set({ handbrake }),
  setSteerDir: (steerDir) => set({ steerDir }),
  setTransmissionMode: (transmissionMode) => set({ transmissionMode }),
  toggleTransmissionMode: () =>
    set((s) => ({ transmissionMode: s.transmissionMode === 'auto' ? 'manual' : 'auto' })),
  setSteeringMode: (steeringMode) => set({ steeringMode }),
  toggleSteeringMode: () =>
    set((s) => ({ steeringMode: s.steeringMode === 'normal' ? 'drift' : 'normal' })),
  toggleAbs: () => set((s) => ({ absEnabled: !s.absEnabled })),
  toggleTcs: () => set((s) => ({ tcsEnabled: !s.tcsEnabled })),
  toggleTraffic: () => set((s) => ({ trafficEnabled: !s.trafficEnabled })),
  setTrafficEnabled: (trafficEnabled) => set({ trafficEnabled }),
  queueManualShift: (dir) => {
    liveDriveMotion.pendingManualShift = dir;
  },
  resetVehicleToRoad: () =>
    set((s) => {
      if (!isRoadDrivingMode(s.drivingMode)) return s;
      liveDriveMotion.laneX = 0;
      liveDriveMotion.latVel = 0;
      liveDriveMotion.yawRad = 0;
      liveDriveMotion.rollRad = 0;
      liveDriveMotion.pitchRad = 0;
      liveDriveMotion.driftAngleRad = 0;
      liveDriveMotion.counterSteerBias = 0;
      liveDriveMotion.driftIntensity = 0;
      liveDriveMotion.barrierScrape = 0;
      liveDriveMotion.crashShake = 0;
      liveDriveMotion.finishingMountain = false;
      liveDriveMotion.roadResetNonce += 1;
      return {
        crashed: false,
        crashInfo: null,
        mountainFinished: null,
        handbrake: false,
        braking: false,
        revving: false,
        steerDir: 0,
        engineRunning: true,
        speedKmh: Math.min(25, Math.max(0, Math.abs(s.speedKmh))),
        gear: Math.max(1, s.gear),
      };
    }),
  setRpm: (rpm) =>
    set((s) => {
      if (!Number.isFinite(rpm)) return s;
      const maxRpm = getCarById(s.activeCarId).redlineRpm;
      return { rpm: Math.max(0, Math.min(maxRpm, Math.round(rpm))) };
    }),
  setTelemetry: (rpm, speedKmh, gear) =>
    set((s) => {
      const maxRpm = getCarById(s.activeCarId).redlineRpm;
      const safeRpm = Number.isFinite(rpm) ? rpm : s.rpm;
      const safeSpd = Number.isFinite(speedKmh) ? speedKmh : s.speedKmh;
      const safeGear = Number.isFinite(gear) ? gear : s.gear;
      return {
        rpm: Math.max(0, Math.min(maxRpm, Math.round(safeRpm))),
        speedKmh: Math.max(-60, Math.min(550, Math.round(safeSpd))),
        gear: Math.max(-1, Math.min(9, Math.round(safeGear))),
      };
    }),
  triggerSelektorFlash: () => {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    liveDriveMotion.highBeamFlashUntil = now + 480;
    liveDriveMotion.selektorNonce += 1;
  },
  togglePhotoMode: () => set((s) => ({ photoMode: !s.photoMode })),
  setPhotoMode: (photoMode) => set({ photoMode }),
  awardMakas: (basePoints, vehicleLabel) =>
    set((s) => {
      const nextCombo = s.makasCombo + 1;
      const earned = Math.round(basePoints * Math.min(8, nextCombo));
      const nextScore = s.makasScore + earned;
      const nextBest = Math.max(s.bestMakasScore, nextScore);
      if (nextBest > s.bestMakasScore) {
        writeBestMakasScore(nextBest);
      }
      liveDriveMotion.bestCombo = Math.max(liveDriveMotion.bestCombo, nextCombo);
      return {
        makasScore: nextScore,
        makasCombo: nextCombo,
        bestMakasScore: nextBest,
        makasToast: {
          id: (s.makasToast?.id ?? 0) + 1,
          points: earned,
          combo: nextCombo,
          label: vehicleLabel,
        },
      };
    }),
  resetMakasCombo: () => set({ makasCombo: 0 }),
  issueRadarTicket: (speedKmh, carName, distanceMeters) =>
    set((s) => {
      const fine = computeRadarFine(speedKmh, HIGHWAY_SPEED_LIMIT_KMH);
      if (!fine) return s;
      const nextCount = s.radarTicketCount + 1;
      const roundedSpeed = Math.round(speedKmh);
      const kmVal = Math.max(0.1, distanceMeters / 1000).toFixed(1);
      const ticket: RadarTicket = {
        id: (s.activeRadarTicket?.id ?? 0) + 1,
        ticketCode: `EDS-${String(nextCount).padStart(4, '0')}`,
        carName,
        speedKmh: roundedSpeed,
        limitKmh: HIGHWAY_SPEED_LIMIT_KMH,
        excessKmh: roundedSpeed - HIGHWAY_SPEED_LIMIT_KMH,
        fineTl: fine.fineTl,
        tierLabel: fine.tierLabel,
        kmMark: `KM ${kmVal}`,
      };
      return {
        radarTicketCount: nextCount,
        totalFineTl: s.totalFineTl + fine.fineTl,
        activeRadarTicket: ticket,
        radarFlashNonce: s.radarFlashNonce + 1,
      };
    }),
  dismissRadarTicket: () => set({ activeRadarTicket: null }),
  setVolume: (volume) =>
    set((s) => ({
      volume: Number.isFinite(volume) ? Math.max(0, Math.min(1, volume)) : s.volume,
    })),
  setCustomAudioName: (customAudioName) => set({ customAudioName }),
  setVenueId: (venueId) =>
    set((s) => {
      if (s.venueId === venueId) return s;
      const nextDriving: DrivingMode =
        venueId === 'dyno'
          ? 'dyno'
          : venueId === 'highway'
            ? 'highway'
            : venueId === 'topspeed'
              ? 'topspeed'
              : venueId === 'mountain'
                ? 'mountain'
                : 'static';
      const activeDynamic = nextDriving !== 'static';
      const isRoad = isRoadDrivingMode(nextDriving);
      const isMountain = nextDriving === 'mountain';
      const isTopSpeed = nextDriving === 'topspeed';
      resetRoadLiveMotion(isRoad ? nextDriving : null);
      const nextNight =
        venueId === 'highway'
          ? true
          : venueId === 'studio' || isMountain || isTopSpeed
            ? false
            : s.nightMode;
      return {
        venueId,
        drivingMode: nextDriving,
        driveCameraMode: isRoad ? (s.driveCameraMode === 'orbit' ? 'chase_near' : s.driveCameraMode) : 'orbit',
        nightMode: nextNight,
        timeOfDay: nextNight ? 'night' : s.timeOfDay === 'sunset' && (isMountain || isTopSpeed) ? 'sunset' : 'noon',
        weatherMode: isMountain || isTopSpeed ? 'clear' : s.weatherMode,
        trafficEnabled: isTopSpeed ? false : venueId === 'highway' ? true : s.trafficEnabled,
        headlightsOn: venueId === 'highway' ? true : isMountain || isTopSpeed ? false : s.headlightsOn,
        engineRunning: activeDynamic ? true : s.engineRunning,
        revving: false,
        braking: false,
        makasScore: isRoad ? 0 : s.makasScore,
        makasCombo: 0,
        makasToast: null,
        radarTicketCount: isRoad ? 0 : s.radarTicketCount,
        totalFineTl: isRoad ? 0 : s.totalFineTl,
        activeRadarTicket: null,
        steerDir: 0,
        crashed: false,
        crashInfo: null,
        highwayResetNonce: isRoad ? s.highwayResetNonce + 1 : s.highwayResetNonce,
        mountainRouteDirection: 1,
        mountainFinished: null,
        rpm: isTopSpeed ? 850 : isRoad ? 1280 : activeDynamic ? 850 : s.engineRunning ? 850 : 0,
        speedKmh: isTopSpeed ? 0 : isRoad ? 10 : 0,
        gear: isTopSpeed ? 0 : isRoad ? 1 : 0,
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
            : drivingMode === 'topspeed'
              ? 'topspeed'
              : drivingMode === 'mountain'
                ? 'mountain'
                : s.venueId === 'dyno' ||
                    s.venueId === 'highway' ||
                    s.venueId === 'topspeed' ||
                    s.venueId === 'mountain'
                  ? 'borusan'
                  : s.venueId;
      const activeDynamic = drivingMode !== 'static';
      const isRoad = isRoadDrivingMode(drivingMode);
      const isMountain = drivingMode === 'mountain';
      const isTopSpeed = drivingMode === 'topspeed';
      resetRoadLiveMotion(isRoad ? drivingMode : null);
      const nextNight = drivingMode === 'highway' ? true : isMountain || isTopSpeed ? false : s.nightMode;
      return {
        drivingMode,
        venueId: nextVenue,
        activeMenuTab: activeDynamic ? 'none' : s.activeMenuTab,
        driveCameraMode: isRoad ? (s.driveCameraMode === 'orbit' ? 'chase_near' : s.driveCameraMode) : 'orbit',
        nightMode: nextNight,
        timeOfDay: nextNight ? 'night' : s.timeOfDay === 'sunset' && (isMountain || isTopSpeed) ? 'sunset' : 'noon',
        weatherMode: isMountain || isTopSpeed ? 'clear' : s.weatherMode,
        trafficEnabled: isTopSpeed ? false : drivingMode === 'highway' ? true : s.trafficEnabled,
        headlightsOn: drivingMode === 'highway' ? true : isMountain || isTopSpeed ? false : s.headlightsOn,
        engineRunning: activeDynamic ? true : s.engineRunning,
        revving: false,
        braking: false,
        makasScore: isRoad ? 0 : s.makasScore,
        makasCombo: 0,
        makasToast: null,
        radarTicketCount: isRoad ? 0 : s.radarTicketCount,
        totalFineTl: isRoad ? 0 : s.totalFineTl,
        activeRadarTicket: null,
        steerDir: 0,
        crashed: false,
        crashInfo: null,
        highwayResetNonce: isRoad ? s.highwayResetNonce + 1 : s.highwayResetNonce,
        mountainRouteDirection: 1,
        mountainFinished: null,
        rpm: isTopSpeed ? 850 : isRoad ? 1280 : activeDynamic ? 850 : s.engineRunning ? 850 : 0,
        speedKmh: isTopSpeed ? 0 : isRoad ? 10 : 0,
        gear: isTopSpeed ? 0 : isRoad ? 1 : 0,
        hoodOpen: activeDynamic ? false : s.hoodOpen,
        trunkOpen: activeDynamic ? false : s.trunkOpen,
        doors: activeDynamic
          ? { frontLeft: false, frontRight: false, rearLeft: false, rearRight: false }
          : s.doors,
      };
    }),
  triggerCrash: (info) =>
    set((s) => ({
      crashed: true,
      crashInfo: {
        ...info,
        makasScore: s.makasScore,
        bestCombo: liveDriveMotion.bestCombo,
      },
      revving: false,
      braking: true,
      steerDir: 0,
      engineRunning: false,
      signalMode: 'hazard',
      speedKmh: 0,
      gear: 0,
      rpm: 0,
    })),
  restartHighway: () =>
    set((s) => {
      if (s.drivingMode === 'topspeed') {
        resetRoadLiveMotion('topspeed');
        return {
          drivingMode: 'topspeed',
          venueId: 'topspeed',
          crashed: false,
          crashInfo: null,
          signalMode: 'off',
          engineRunning: true,
          revving: false,
          braking: false,
          makasScore: 0,
          makasCombo: 0,
          makasToast: null,
          steerDir: 0,
          speedKmh: 0,
          gear: 0,
          rpm: 850,
          highwayResetNonce: s.highwayResetNonce + 1,
        };
      }
      resetRoadLiveMotion('highway');
      return {
        drivingMode: 'highway',
        venueId: 'highway',
        nightMode: true,
        timeOfDay: 'night',
        headlightsOn: true,
        crashed: false,
        crashInfo: null,
        signalMode: 'off',
        engineRunning: true,
        revving: false,
        braking: false,
        makasScore: 0,
        makasCombo: 0,
        makasToast: null,
        radarTicketCount: 0,
        totalFineTl: 0,
        activeRadarTicket: null,
        steerDir: 0,
        speedKmh: 10,
        gear: 1,
        rpm: 1280,
        highwayResetNonce: s.highwayResetNonce + 1,
      };
    }),
  restartMountain: () =>
    set((s) => {
      resetRoadLiveMotion('mountain');
      return {
        drivingMode: 'mountain',
        venueId: 'mountain',
        nightMode: false,
        timeOfDay: 'noon',
        weatherMode: 'clear',
        headlightsOn: false,
        crashed: false,
        crashInfo: null,
        mountainRouteDirection: 1,
        mountainFinished: null,
        stageFinishSummary: null,
        signalMode: 'off',
        engineRunning: true,
        revving: false,
        braking: false,
        makasScore: 0,
        makasCombo: 0,
        makasToast: null,
        radarTicketCount: 0,
        totalFineTl: 0,
        activeRadarTicket: null,
        steerDir: 0,
        speedKmh: s.gameMode === 'time_attack' ? 0 : 10,
        gear: s.gameMode === 'time_attack' ? 0 : 1,
        rpm: s.gameMode === 'time_attack' ? 1100 : 1280,
        trafficEnabled: s.gameMode === 'time_attack' ? false : s.trafficEnabled,
        highwayResetNonce: s.highwayResetNonce + 1,
      };
    }),
  setWheelSizeInch: (wheelSizeInch) => set({ wheelSizeInch }),
  setTurboIntake: (turboIntake) => set({ turboIntake }),
  setSuspensionStiffness: (suspensionStiffness) => set({ suspensionStiffness }),
  setGearRatioPreset: (gearRatioPreset) => set({ gearRatioPreset }),
  setSpoiler: (spoiler) => set({ spoiler }),
  setShadowsEnabled: (shadowsEnabled) => set({ shadowsEnabled }),
  setBloomEnabled: (bloomEnabled) => set({ bloomEnabled }),
  setVfxDensity: (vfxDensity) => set({ vfxDensity }),
  setAudioMix: (partial) =>
    set((s) => {
      const nextEng =
        typeof partial.engine === 'number' && Number.isFinite(partial.engine)
          ? partial.engine
          : s.audioMix.engine;
      const nextExh =
        typeof partial.exhaust === 'number' && Number.isFinite(partial.exhaust)
          ? partial.exhaust
          : s.audioMix.exhaust;
      const nextFx =
        typeof partial.effects === 'number' && Number.isFinite(partial.effects)
          ? partial.effects
          : s.audioMix.effects;
      return {
        audioMix: {
          engine: Math.max(0, Math.min(1, nextEng)),
          exhaust: Math.max(0, Math.min(1, nextExh)),
          effects: Math.max(0, Math.min(1, nextFx)),
        },
      };
    }),
  setCameraSensitivity: (val) =>
    set((s) => ({
      cameraSensitivity: Number.isFinite(val)
        ? Math.max(0.4, Math.min(1.8, Number(val.toFixed(2))))
        : s.cameraSensitivity,
    })),
  toggleGhostEnabled: () => set((s) => ({ ghostEnabled: !s.ghostEnabled })),
  setGhostEnabled: (ghostEnabled) => set({ ghostEnabled }),
  toggleTelemetryVisible: () => set((s) => ({ telemetryVisible: !s.telemetryVisible })),
  togglePhysicsDebug: () => set((s) => ({ physicsDebugVisible: !s.physicsDebugVisible })),
  setGameMode: (gameMode) =>
    set((s) => ({
      gameMode,
      trafficEnabled: gameMode === 'time_attack' ? false : s.trafficEnabled,
    })),
  toggleMountainDriftMode: () =>
    set((s) => {
      const nextDrift = s.gameMode !== 'drift_challenge';
      return {
        gameMode: nextDrift ? 'drift_challenge' : 'free_roam',
        tcsEnabled: nextDrift ? false : true,
      };
    }),
  startMountainGameMode: (mode) =>
    set((s) => {
      resetRoadLiveMotion('mountain');
      if (mode === 'time_attack') {
        liveDriveMotion.countdownSec = 3.0;
        liveDriveMotion.speedKmh = 0;
        liveDriveMotion.maxSpeedKmh = 0;
      }
      return {
        gameMode: mode,
        drivingMode: 'mountain',
        venueId: 'mountain',
        driveCameraMode: s.driveCameraMode === 'orbit' ? 'chase_near' : s.driveCameraMode,
        nightMode: false,
        timeOfDay: mode === 'free_roam' ? s.timeOfDay : 'noon',
        weatherMode: mode === 'free_roam' ? s.weatherMode : 'clear',
        trafficEnabled: mode === 'time_attack' ? false : mode === 'drift_challenge' ? false : true,
        headlightsOn: false,
        crashed: false,
        crashInfo: null,
        mountainRouteDirection: 1,
        mountainFinished: null,
        stageFinishSummary: null,
        signalMode: 'off',
        engineRunning: true,
        revving: false,
        braking: false,
        handbrake: false,
        steerDir: 0,
        speedKmh: mode === 'time_attack' ? 0 : 10,
        gear: mode === 'time_attack' ? 0 : 1,
        rpm: mode === 'time_attack' ? 1100 : 1280,
        hoodOpen: false,
        trunkOpen: false,
        doors: { frontLeft: false, frontRight: false, rearLeft: false, rearRight: false },
        highwayResetNonce: s.highwayResetNonce + 1,
      };
    }),
  completeMountainStage: (summary) =>
    set((s) => ({
      mountainFinished: summary.endpoint,
      stageFinishSummary: summary,
      bestTimeAttackSec: summary.bestTimeSec ?? s.bestTimeAttackSec,
      bestDriftScore: Math.max(s.bestDriftScore, summary.bestDriftScore),
      revving: false,
      braking: true,
      handbrake: false,
      speedKmh: 0,
      gear: 0,
      rpm: 850,
    })),
  turnAroundMountain: () =>
    set((s) => {
      if (s.drivingMode !== 'mountain') return s;
      const nextDir: MountainRouteDirection = s.mountainRouteDirection === 1 ? -1 : 1;
      const clampedS = Math.max(
        2,
        Math.min(MOUNTAIN_ROUTE_LENGTH_M - 2, liveDriveMotion.routeProgressMeters),
      );
      const sample = { x: 0, y: 0, z: 0, heading: 0, curvature: 0, bank: 0, grade: 0 };
      activeMountainRoute.sampleAtWorldS(clampedS, sample);
      const newHeading = nextDir === 1 ? sample.heading : sample.heading + Math.PI;
      liveDriveMotion.routeProgressMeters = clampedS;
      liveDriveMotion.x = sample.x;
      liveDriveMotion.y = sample.y;
      liveDriveMotion.z = sample.z;
      liveDriveMotion.heading = newHeading;
      liveDriveMotion.yawRad = newHeading;
      liveDriveMotion.vx = Math.sin(newHeading) * 4;
      liveDriveMotion.vz = Math.cos(newHeading) * 4;
      liveDriveMotion.yawRate = 0;
      liveDriveMotion.laneX = 0;
      liveDriveMotion.latVel = 0;
      return {
        mountainRouteDirection: nextDir,
        mountainFinished: null,
        stageFinishSummary: null,
        revving: false,
        braking: false,
        handbrake: false,
        steerDir: 0,
        engineRunning: true,
        speedKmh: 14,
        gear: 1,
        rpm: 1500,
        highwayResetNonce: s.highwayResetNonce + 1,
      };
    }),
  jumpMountainToMeters: (meters) =>
    set((s) => {
      const targetS = Math.max(0, Math.min(MOUNTAIN_ROUTE_LENGTH_M - 25, Math.round(meters)));
      const sample = { x: 0, y: 0, z: 0, heading: 0, curvature: 0, bank: 0, grade: 0 };
      activeMountainRoute.sampleAtWorldS(targetS, sample);
      liveDriveMotion.routeProgressMeters = targetS;
      liveDriveMotion.x = sample.x;
      liveDriveMotion.y = sample.y;
      liveDriveMotion.z = sample.z;
      liveDriveMotion.heading = sample.heading;
      liveDriveMotion.yawRad = sample.heading;
      liveDriveMotion.vx = 0;
      liveDriveMotion.vz = 0;
      liveDriveMotion.yawRate = 0;
      liveDriveMotion.laneX = 0;
      liveDriveMotion.latVel = 0;
      liveDriveMotion.finishingMountain = false;
      liveDriveMotion.altitudeMeters = activeMountainRoute.sampleAltitudeMeters(targetS);
      return {
        drivingMode: 'mountain',
        venueId: 'mountain',
        mountainRouteDirection: 1,
        mountainFinished: null,
        stageFinishSummary: null,
        nightMode: false,
        weatherMode: 'clear',
        headlightsOn: false,
        crashed: false,
        crashInfo: null,
        engineRunning: true,
        revving: false,
        braking: false,
        handbrake: false,
        steerDir: 0,
        speedKmh: 0,
        gear: 1,
        rpm: 1100,
        highwayResetNonce: s.highwayResetNonce + 1,
      };
    }),
  setMountainFinished: (mountainFinished) =>
    set((s) => ({
      mountainFinished,
      revving: mountainFinished ? false : s.revving,
      braking: mountainFinished ? true : s.braking,
      handbrake: false,
      speedKmh: mountainFinished ? 0 : s.speedKmh,
      gear: mountainFinished ? 0 : s.gear,
      rpm: mountainFinished ? 850 : s.rpm,
    })),
  toggleGaugeCluster: () => set((s) => ({ showGaugeCluster: !s.showGaugeCluster })),
  togglePerfMonitor: () => set((s) => ({ perfMonitorVisible: !s.perfMonitorVisible })),
  setGlbModel: (glbUrl, glbName) => set({ glbUrl, glbName, glbError: null }),
  setGlbReport: (glbReport) => set({ glbReport }),
  setGlbError: (glbError) => set({ glbError }),
}));
