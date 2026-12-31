/**
 * Headless Pure-Math "Top Speed / Drag Pisti" Track & Dragy Performance Telemetry Engine.
 *
 * 1. TopSpeedTrackCourse (implements WorldRoadQuery):
 *    - Strictly ZERO curvature, ZERO grade, ZERO banking across the entire infinite straight corridor (10+ km seamless!).
 *    - Guarantees zero steering disturbance or elevation dip even at 400+ km/h Vmax runs.
 *
 * 2. Dragy Performance Timer (Zero-GC, Zero-Re-Render):
 *    - Automatically arms at standstill (|speedKmh| < 1.5) and launches on throttle roll-out (>= 2.0 km/h)
 *    - Measures exact threshold-interpolated:
 *        * 0–100 km/h (seconds)
 *        * 100–200 km/h (seconds)
 *        * 0–400 m Quarter-Mile Drag time (seconds) & Trap Speed (km/h)
 *        * Live & Run Peak Vmax (km/h)
 *    - Automatically re-arms when the vehicle comes back to a full stop after a run
 *    - Persists per-car Personal Best (PB) records into localStorage cleanly
 */

import type { RoadCurveSample, RoadWorldProjection, WorldRoadQuery } from './highwayCurveMath';

export const TOP_SPEED_TRACK_LENGTH_M = 10_000; // 10 km marked runway (continues seamlessly infinitely!)
export const TOP_SPEED_ASPHALT_HALF_WIDTH = 10.5; // 21 m wide 4-lane runway/test-strip asphalt
export const TOP_SPEED_BARRIER_HALF_WIDTH = 11.4; // Generous safety runoff barriers
export const TOP_SPEED_DISTANCE_MARKERS_M = [100, 200, 400, 1000, 2000, 3000, 5000] as const;

export class TopSpeedTrackCourse implements WorldRoadQuery {
  public readonly nominalLengthM = TOP_SPEED_TRACK_LENGTH_M;

  public sampleAtWorldS(worldS: number, out: RoadCurveSample): RoadCurveSample {
    out.x = 0;
    out.y = 0;
    out.z = worldS;
    out.heading = 0;
    out.curvature = 0;
    out.bank = 0;
    out.grade = 0;
    return out;
  }

  public projectWorldPoint(
    wx: number,
    wz: number,
    _hintS: number,
    out: RoadWorldProjection,
  ): RoadWorldProjection {
    out.worldS = wz;
    out.signedDist = wx;
    out.centerX = 0;
    out.centerY = 0;
    out.centerZ = wz;
    out.roadHeading = 0;
    out.roadBank = 0;
    out.roadGrade = 0;
    out.curvature = 0;
    out.surfaceY = 0;
    out.normalX = 0;
    out.normalY = 1;
    out.normalZ = 0;
    out.leftX = 1;
    out.leftZ = 0;
    return out;
  }

  public sampleGroundHeight(wx = 0, wz = 0, hintS = 0): number {
    void wx;
    void wz;
    void hintS;
    return 0;
  }
}

export const activeTopSpeedCourse = new TopSpeedTrackCourse();

// ==================== DRAGY PERFORMANCE MEASUREMENT ENGINE ====================
export type DragyPhase = 'armed' | 'running' | 'cooldown';

export interface DragyBestRecord {
  zeroTo100Sec: number | null;
  hundredTo200Sec: number | null;
  quarterMileSec: number | null;
  quarterMileTrapKmh: number | null;
  vmaxKmh: number;
}

export interface DragyRunState {
  phase: DragyPhase;
  elapsedSec: number;
  startX: number;
  startZ: number;
  distanceM: number;
  prevSpeedKmh: number;
  prevDistanceM: number;
  zeroTo100Sec: number | null;
  tAt100Sec: number | null;
  hundredTo200Sec: number | null;
  quarterMileSec: number | null;
  quarterMileTrapKmh: number | null;
  vmaxKmh: number;
  standstillTimerSec: number;
  /** Set true on the frame a new Personal Best is achieved so caller can persist to localStorage */
  dirtyBest: boolean;
}

export function createEmptyDragyBest(): DragyBestRecord {
  return {
    zeroTo100Sec: null,
    hundredTo200Sec: null,
    quarterMileSec: null,
    quarterMileTrapKmh: null,
    vmaxKmh: 0,
  };
}

export function createInitialDragyState(): DragyRunState {
  return {
    phase: 'armed',
    elapsedSec: 0,
    startX: 0,
    startZ: 0,
    distanceM: 0,
    prevSpeedKmh: 0,
    prevDistanceM: 0,
    zeroTo100Sec: null,
    tAt100Sec: null,
    hundredTo200Sec: null,
    quarterMileSec: null,
    quarterMileTrapKmh: null,
    vmaxKmh: 0,
    standstillTimerSec: 0,
    dirtyBest: false,
  };
}

export function resetDragyRun(state: DragyRunState, curX = 0, curZ = 0): void {
  state.phase = 'armed';
  state.elapsedSec = 0;
  state.startX = curX;
  state.startZ = curZ;
  state.distanceM = 0;
  state.prevSpeedKmh = 0;
  state.prevDistanceM = 0;
  state.zeroTo100Sec = null;
  state.tAt100Sec = null;
  state.hundredTo200Sec = null;
  state.quarterMileSec = null;
  state.quarterMileTrapKmh = null;
  state.vmaxKmh = 0;
  state.standstillTimerSec = 0;
  state.dirtyBest = false;
}

function interpolateCrossingTime(
  prevVal: number,
  currVal: number,
  threshold: number,
  prevTime: number,
  dt: number,
): number {
  const denom = currVal - prevVal;
  if (denom <= 1e-6) return prevTime + dt;
  const frac = Math.max(0, Math.min(1, (threshold - prevVal) / denom));
  return prevTime + frac * dt;
}

/**
 * Steps the zero-GC Dragy launch/drag/Vmax timer inside the 60 FPS loop:
 * - Armed at rest -> auto-starts when forward speed crosses 2.0 km/h
 * - Interpolates exact 0–100 km/h, 100–200 km/h, 0–400 m time & trap speed, and live Vmax
 * - Auto-resets to `armed` cleanly when vehicle comes to a complete stop (<= 1.2 km/h) so a fresh pull starts effortlessly!
 */
export function stepDragyTelemetry(
  state: DragyRunState,
  best: DragyBestRecord,
  dt: number,
  speedKmh: number,
  worldX: number,
  worldZ: number,
): void {
  const safeDt = Math.max(0, Math.min(0.05, dt));
  const absSpd = Math.abs(speedKmh);
  state.dirtyBest = false;

  if (state.phase === 'armed') {
    if (absSpd >= 0.6) {
      // Fresh launch from standstill! Include launch frame dt from previous standstill sample for exact 0-100 timing.
      const prevSpd = state.prevSpeedKmh;
      state.phase = 'running';
      state.elapsedSec = 0;
      state.startX = worldX;
      state.startZ = worldZ;
      state.distanceM = 0;
      state.prevDistanceM = 0;
      state.prevSpeedKmh = prevSpd;
      state.zeroTo100Sec = null;
      state.tAt100Sec = null;
      state.hundredTo200Sec = null;
      state.quarterMileSec = null;
      state.quarterMileTrapKmh = null;
      state.vmaxKmh = absSpd;
      state.standstillTimerSec = 0;
    } else {
      state.prevSpeedKmh = absSpd;
      return;
    }
  }

  // Running phase
  const prevTime = state.elapsedSec;
  state.elapsedSec += safeDt;
  const dist = Math.hypot(worldX - state.startX, worldZ - state.startZ);
  state.distanceM = dist;

  if (absSpd > state.vmaxKmh) {
    state.vmaxKmh = absSpd;
    if (absSpd > best.vmaxKmh + 0.05) {
      best.vmaxKmh = Number(absSpd.toFixed(1));
      state.dirtyBest = true;
    }
  }

  // 0–100 km/h split (interpolated to sub-millisecond accuracy)
  if (state.zeroTo100Sec === null && absSpd >= 100) {
    const t100 = interpolateCrossingTime(state.prevSpeedKmh, absSpd, 100, prevTime, safeDt);
    state.zeroTo100Sec = t100;
    state.tAt100Sec = t100;
    if (best.zeroTo100Sec === null || t100 < best.zeroTo100Sec) {
      best.zeroTo100Sec = Number(t100.toFixed(2));
      state.dirtyBest = true;
    }
  }

  // 100–200 km/h split (works whether 100 was crossed in this launch or during a rolling acceleration)
  if (state.tAt100Sec === null && state.prevSpeedKmh < 100 && absSpd >= 100) {
    state.tAt100Sec = interpolateCrossingTime(state.prevSpeedKmh, absSpd, 100, prevTime, safeDt);
  }
  if (state.tAt100Sec !== null && state.hundredTo200Sec === null && absSpd >= 200) {
    const t200 = interpolateCrossingTime(state.prevSpeedKmh, absSpd, 200, prevTime, safeDt);
    const split100to200 = Math.max(0.01, t200 - state.tAt100Sec);
    state.hundredTo200Sec = split100to200;
    if (best.hundredTo200Sec === null || split100to200 < best.hundredTo200Sec) {
      best.hundredTo200Sec = Number(split100to200.toFixed(2));
      state.dirtyBest = true;
    }
  }

  // 0–400 m (Quarter-Mile Drag) time & exact trap speed at 400.0 m
  if (state.quarterMileSec === null && dist >= 400) {
    const t400 = interpolateCrossingTime(state.prevDistanceM, dist, 400, prevTime, safeDt);
    const frac = dist > state.prevDistanceM ? Math.max(0, Math.min(1, (400 - state.prevDistanceM) / (dist - state.prevDistanceM))) : 1;
    const trapKmh = state.prevSpeedKmh + (absSpd - state.prevSpeedKmh) * frac;
    state.quarterMileSec = t400;
    state.quarterMileTrapKmh = trapKmh;
    if (best.quarterMileSec === null || t400 < best.quarterMileSec) {
      best.quarterMileSec = Number(t400.toFixed(2));
      best.quarterMileTrapKmh = Number(trapKmh.toFixed(1));
      state.dirtyBest = true;
    }
  }

  state.prevSpeedKmh = absSpd;
  state.prevDistanceM = dist;

  // Auto re-arm once vehicle comes back to a full stop (<= 1.2 km/h for 0.35 s) while preserving last run readout until next launch!
  if (absSpd <= 1.2 && state.elapsedSec > 0.6) {
    state.standstillTimerSec += safeDt;
    if (state.standstillTimerSec >= 0.35) {
      state.phase = 'armed';
      state.standstillTimerSec = 0;
    }
  } else {
    state.standstillTimerSec = 0;
  }
}

const DRAGY_BEST_STORAGE_PREFIX = 'performans_garaji_dragy_pb_v1__';

export function loadBestDragyRecord(carId: string): DragyBestRecord {
  const empty = createEmptyDragyBest();
  try {
    if (typeof window === 'undefined' || !window.localStorage) return empty;
    const raw = window.localStorage.getItem(`${DRAGY_BEST_STORAGE_PREFIX}${carId}`);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<DragyBestRecord>;
    return {
      zeroTo100Sec:
        typeof parsed.zeroTo100Sec === 'number' && parsed.zeroTo100Sec > 0 ? parsed.zeroTo100Sec : null,
      hundredTo200Sec:
        typeof parsed.hundredTo200Sec === 'number' && parsed.hundredTo200Sec > 0
          ? parsed.hundredTo200Sec
          : null,
      quarterMileSec:
        typeof parsed.quarterMileSec === 'number' && parsed.quarterMileSec > 0
          ? parsed.quarterMileSec
          : null,
      quarterMileTrapKmh:
        typeof parsed.quarterMileTrapKmh === 'number' && parsed.quarterMileTrapKmh > 0
          ? parsed.quarterMileTrapKmh
          : null,
      vmaxKmh: typeof parsed.vmaxKmh === 'number' && parsed.vmaxKmh > 0 ? parsed.vmaxKmh : 0,
    };
  } catch {
    return empty;
  }
}

export function saveBestDragyRecord(carId: string, record: DragyBestRecord): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(`${DRAGY_BEST_STORAGE_PREFIX}${carId}`, JSON.stringify(record));
  } catch {
    // ignore quota/private-mode storage errors
  }
}
