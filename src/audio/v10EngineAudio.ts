/**
 * Procedural S85 5.0L V10 Engine Audio Synthesizer (Web Audio API)
 * Zero external MP3 dependencies — pure real-time harmonic synthesis.
 */

import type { BrandId, EngineLayout } from '../config/bmwFleet';
import type { CarDrivetrainSpec } from '../config/carDrivetrains';
import type { TuningStageId } from '../config/tuningConfig';

export const IDLE_RPM = 850;
export const REDLINE_RPM = 8250;
export const HIGHWAY_BASE_SPEED_KMH = 10;

export interface RpmSampleBand {
  id: string;
  url: string;
  nativeRpm: number;
  minRate: number;
  maxRate: number;
}

export interface SampleBandMixEntry {
  id: string;
  gain: number;
  playbackRate: number;
}

/**
 * Pure, Zero-Distortion Studio BMW E60 M5 S85B50 5.0L V10 Sample Bank
 * (12 cyclic phase-locked 0.985-0.997 loops across 800..8,400 RPM:
 *  - 800..2,400 RPM: warm A-weighted baritone low-end body (zero dead zone!)
 *  - 2,800..8,400 RPM: 100% untouched pristine F1 V10 S85B50 harmonics!)
 */
export const E60_SAMPLE_BANDS: readonly RpmSampleBand[] = [
  { id: 's85_800', url: './audio/e60/s85_800.wav', nativeRpm: 800, minRate: 0.72, maxRate: 1.5 },
  { id: 's85_1200', url: './audio/e60/s85_1200.wav', nativeRpm: 1200, minRate: 0.7, maxRate: 1.45 },
  { id: 's85_1600', url: './audio/e60/s85_1600.wav', nativeRpm: 1600, minRate: 0.7, maxRate: 1.42 },
  { id: 's85_2000', url: './audio/e60/s85_2000.wav', nativeRpm: 2000, minRate: 0.72, maxRate: 1.4 },
  { id: 's85_2400', url: './audio/e60/s85_2400.wav', nativeRpm: 2400, minRate: 0.72, maxRate: 1.38 },
  { id: 's85_2800', url: './audio/e60/s85_2800.wav', nativeRpm: 2800, minRate: 0.74, maxRate: 1.38 },
  { id: 's85_3400', url: './audio/e60/s85_3400.wav', nativeRpm: 3400, minRate: 0.74, maxRate: 1.35 },
  { id: 's85_4000', url: './audio/e60/s85_4000.wav', nativeRpm: 4000, minRate: 0.75, maxRate: 1.35 },
  { id: 's85_4800', url: './audio/e60/s85_4800.wav', nativeRpm: 4800, minRate: 0.76, maxRate: 1.32 },
  { id: 's85_5600', url: './audio/e60/s85_5600.wav', nativeRpm: 5600, minRate: 0.76, maxRate: 1.32 },
  { id: 's85_6800', url: './audio/e60/s85_6800.wav', nativeRpm: 6800, minRate: 0.78, maxRate: 1.3 },
  { id: 's85_8400', url: './audio/e60/s85_8400.wav', nativeRpm: 8400, minRate: 0.78, maxRate: 1.22 },
];

export const E60_REAL_IDLE_URL = './audio/e60/e60_real_idle.wav';
export const E60_START_SAMPLE_URL = './audio/e60/s85_start.wav';

/**
 * Equal-power octave-space (logarithmic) crossfade across multi-band RPM engine samples.
 * Guarantees constant acoustic energy (sum of squared gains = 1.0) and natural pitch ratios across 800..8,400 RPM.
 */
export function computeSampleBandMix(
  rpm: number,
  bands: readonly RpmSampleBand[] = E60_SAMPLE_BANDS,
  scratchOut?: SampleBandMixEntry[],
): SampleBandMixEntry[] {
  const safeRpm = Math.max(450, rpm);
  const lastIdx = bands.length - 1;
  let out: SampleBandMixEntry[];
  if (scratchOut && scratchOut.length === bands.length) {
    out = scratchOut;
    for (let i = 0; i < bands.length; i++) {
      const b = bands[i];
      out[i].id = b.id;
      out[i].gain = 0;
      out[i].playbackRate = Math.max(b.minRate, Math.min(b.maxRate, safeRpm / b.nativeRpm));
    }
  } else {
    out = bands.map((b) => ({
      id: b.id,
      gain: 0,
      playbackRate: Math.max(b.minRate, Math.min(b.maxRate, safeRpm / b.nativeRpm)),
    }));
  }

  if (safeRpm <= bands[0].nativeRpm) {
    out[0].gain = 1;
    return out;
  }
  if (safeRpm >= bands[lastIdx].nativeRpm) {
    out[lastIdx].gain = 1;
    return out;
  }

  for (let i = 0; i < lastIdx; i++) {
    const low = bands[i];
    const high = bands[i + 1];
    if (safeRpm >= low.nativeRpm && safeRpm <= high.nativeRpm) {
      const t = Math.log(safeRpm / low.nativeRpm) / Math.log(high.nativeRpm / low.nativeRpm);
      const theta = Math.max(0, Math.min(1, t)) * Math.PI * 0.5;
      out[i].gain = Math.cos(theta);
      out[i + 1].gain = Math.sin(theta);
      break;
    }
  }
  return out;
}

/**
 * Pure monotonic loudness envelope for the BMW E60 M5 S85B50 sound engine.
 * Guarantees:
 * - On-throttle (revving) is ALWAYS louder & punchier than off-throttle at every RPM (850..8,250 RPM)
 * - Gain rises monotonically with RPM on throttle (NEVER dips when accelerating)
 * - Gain falls monotonically back to calm idle off throttle (NEVER swells when returning to idle)
 */
export function computeE60BusGain(
  rpm: number,
  redlineRpm: number,
  revving: boolean,
  varexOpen: boolean,
): number {
  const norm = Math.min(1, Math.max(0, (rpm - IDLE_RPM) / Math.max(1000, redlineRpm - IDLE_RPM)));
  const varexMult = varexOpen ? 1.24 : 1.0;
  const base = revving ? 1.02 + Math.pow(norm, 0.72) * 0.3 : 0.46 + norm * 0.24;
  return Math.min(1.62, base * varexMult);
}

interface EngineAcousticProfile {
  /** Firing events per crankshaft revolution (4-stroke = cylinders / 2) */
  eventsPerRev: number;
  harmonicRatio: number;
  howlRatio: number;
  saturation: number;
  baseCutoff: number;
  turboWhistle: boolean;
  popAggression: number;
}

const ENGINE_PROFILES: Record<EngineLayout, EngineAcousticProfile> = {
  // S14 2.3L I4: High-revving DTM 4-cylinder bark
  i4: {
    eventsPerRev: 2.0,
    harmonicRatio: 2.0,
    howlRatio: 3.0,
    saturation: 22,
    baseCutoff: 280,
    turboWhistle: false,
    popAggression: 0.7,
  },
  // 2.0L Turbo I4 (Golf GTI, Evo IX 4G63T, Civic Type R K20C1, VW T5 BiTDI): Punchy turbo 4-cyl + loud BOV flutter
  i4_t: {
    eventsPerRev: 2.0,
    harmonicRatio: 2.0,
    howlRatio: 2.8,
    saturation: 24,
    baseCutoff: 255,
    turboWhistle: true,
    popAggression: 1.45,
  },
  // S50 / S54 3.2L I6: Metallic BMW inline-6 rasp & ITB howl
  i6: {
    eventsPerRev: 3.0,
    harmonicRatio: 1.5,
    howlRatio: 2.5,
    saturation: 24,
    baseCutoff: 260,
    turboWhistle: false,
    popAggression: 0.85,
  },
  // S55 / B58 3.0L Twin-Turbo I6: Deep turbo inline-6 + spool whistle + aggressive pops
  i6_tt: {
    eventsPerRev: 3.0,
    harmonicRatio: 1.5,
    howlRatio: 2.0,
    saturation: 20,
    baseCutoff: 220,
    turboWhistle: true,
    popAggression: 1.25,
  },
  // S62 4.9L / S65 4.0L NA V8: Cross-plane V8 rumble + crisp high-RPM scream
  v8_na: {
    eventsPerRev: 4.0,
    harmonicRatio: 1.25,
    howlRatio: 2.0,
    saturation: 20,
    baseCutoff: 210,
    turboWhistle: false,
    popAggression: 0.9,
  },
  // S63 4.4L Twin-Turbo V8: Thunderous low-end V8 + turbo whistle + loud overrun crackles
  v8_tt: {
    eventsPerRev: 4.0,
    harmonicRatio: 1.25,
    howlRatio: 1.75,
    saturation: 25,
    baseCutoff: 195,
    turboWhistle: true,
    popAggression: 1.4,
  },
  // S85 5.0L V10: F1-derived 10-cylinder scream (5 events/rev)
  v10: {
    eventsPerRev: 5.0,
    harmonicRatio: 1.5,
    howlRatio: 2.0,
    saturation: 18,
    baseCutoff: 240,
    turboWhistle: false,
    popAggression: 1.0,
  },
  // Lamborghini 6.5L NA V12: Iconic Italian 12-cylinder F1 shriek (6 events/rev)
  v12: {
    eventsPerRev: 6.0,
    harmonicRatio: 1.5,
    howlRatio: 2.25,
    saturation: 17,
    baseCutoff: 270,
    turboWhistle: false,
    popAggression: 1.3,
  },
  // Bugatti 8.0L Quad-Turbo W16: Deep jet-turbine hypercar roar (8 events/rev)
  w16: {
    eventsPerRev: 8.0,
    harmonicRatio: 1.25,
    howlRatio: 1.9,
    saturation: 23,
    baseCutoff: 235,
    turboWhistle: true,
    popAggression: 1.55,
  },
  // Porsche Mezger / 4.0L GT3 Flat-6: Metallic boxer rasp & 9000 RPM howl
  flat6: {
    eventsPerRev: 3.0,
    harmonicRatio: 1.5,
    howlRatio: 2.35,
    saturation: 22,
    baseCutoff: 290,
    turboWhistle: false,
    popAggression: 1.15,
  },
  // Nissan GT-R R35 VR38DETT 3.8L Twin-Turbo V6: Deep aggressive twin-turbo bark
  v6_tt: {
    eventsPerRev: 3.0,
    harmonicRatio: 1.33,
    howlRatio: 2.0,
    saturation: 24,
    baseCutoff: 215,
    turboWhistle: true,
    popAggression: 1.45,
  },
  // Mazda RX-7 FD 13B-REW Twin-Rotor Wankel: Iconic high-pitched rotary scream & spit-fire backfires
  rotary: {
    eventsPerRev: 2.0,
    harmonicRatio: 2.0,
    howlRatio: 3.4,
    saturation: 28,
    baseCutoff: 310,
    turboWhistle: true,
    popAggression: 1.8,
  },
};

export interface DrivingPhysicsState {
  rpm: number;
  /** Signed vehicle speed in km/h (>0 forward, 0 stopped, <0 reverse) */
  speedKmh: number;
  /** Active gear (-1 = Reverse, 0 = Neutral, 1..N = Forward gears) */
  gear: number;
  flameTrigger: number;
  /** Remaining torque interruption window in seconds during upshifts */
  shiftCutTimer?: number;
  /** True when bouncing against rev limiter */
  revLimiterActive?: boolean;
  /** Seconds brake has been held at standstill before auto-engaging Reverse */
  reverseHoldTimer?: number;
}

export type TransmissionMode = 'auto' | 'manual';

export interface DrivingPhysicsOptions {
  transmissionMode?: TransmissionMode;
  /** Manual shift impulse: +1 upshift, -1 downshift, 0 none */
  manualShiftCommand?: -1 | 0 | 1;
  /** Analog throttle 0..1 (defaults to revving ? 1 : 0) */
  throttleAmount?: number;
  /** Analog brake 0..1 (defaults to braking ? 1 : 0) */
  brakeAmount?: number;
  /** Handbrake engaged (Space) */
  handbrake?: boolean;
  /** ABS assist (default true) */
  absEnabled?: boolean;
  /** TCS assist (default true) */
  tcsEnabled?: boolean;
  /** Surface grip multiplier (1.0 asphalt, 0.74 wet, 0.62 gravel, 0.46 snow) */
  surfaceGrip?: number;
  /** Tuning stage throttle response multiplier (>= 1.0) */
  throttleResponseMult?: number;
  /** Enable automatic/manual Reverse gear below 0 km/h (default false for legacy cruise tests) */
  allowReverse?: boolean;
  /** Disable 10 km/h automatic highway creep when true (e.g. mountain standstill / manual neutral) */
  disableAutoCreep?: boolean;
}

// Default E60 M5 7-speed SMG III fallback curve when caller does not specify a drivetrain
const DEFAULT_DRIVETRAIN: CarDrivetrainSpec = {
  transmissionLabel: '7-İleri SMG III',
  driveLayout: 'RWD',
  gearTopSpeeds: [69, 104, 153, 198, 237, 275, 331],
  topSpeedKmh: 330,
  zeroToHundredSec: 4.7,
};

const REVERSE_TOP_SPEED_KMH = 44;

/**
 * Pure dynamic driving & 4WD Dyno pull integrator:
 * - Factory-verified transmissions (4..9 forward gears + Reverse), per-gear redline speeds,
 *   0-100 km/h launch thrust, Stage 1-3 power/response, and RWD/AWD/FWD launch traction
 * - Auto & Manual (E/Q or Shift/Ctrl) modes with crisp shift torque cut and hard rev limiter
 * - ABS brake modulation, TCS wheelspin traction control, and realistic reverse gear
 */
export function stepDrivingPhysics(
  state: DrivingPhysicsState,
  mode: 'dyno' | 'highway' | 'mountain',
  revving: boolean,
  dt: number,
  redlineRpm: number,
  horsepower: number,
  engineRunning = true,
  braking = false,
  drivetrain: CarDrivetrainSpec = DEFAULT_DRIVETRAIN,
  popMultiplier = 1.0,
  options?: DrivingPhysicsOptions,
): DrivingPhysicsState {
  const safeDt = Math.min(Math.max(dt, 0), 0.05);
  const gears = drivetrain.gearTopSpeeds;
  const maxGear = gears.length;
  const gearTop = (g: number) => gears[Math.max(0, Math.min(maxGear - 1, g - 1))];

  const txMode: TransmissionMode = options?.transmissionMode ?? 'auto';
  const manualShift = options?.manualShiftCommand ?? 0;
  const throttleAmt = Math.max(0, Math.min(1, options?.throttleAmount ?? (revving ? 1 : 0)));
  const brakeAmt = Math.max(0, Math.min(1, options?.brakeAmount ?? (braking ? 1 : 0)));
  const handbrake = Boolean(options?.handbrake);
  const absEnabled = options?.absEnabled ?? true;
  const tcsEnabled = options?.tcsEnabled ?? true;
  const surfaceGrip = Math.max(0.4, Math.min(1.15, options?.surfaceGrip ?? 1.0));
  const responseMult = Math.max(1.0, Math.min(1.5, options?.throttleResponseMult ?? 1.0));
  const allowReverse = Boolean(options?.allowReverse);
  const disableAutoCreep = Boolean(options?.disableAutoCreep);

  let { rpm, speedKmh, gear } = state;
  let shiftCutTimer = Math.max(0, (state.shiftCutTimer ?? 0) - safeDt);
  let reverseHoldTimer = state.reverseHoldTimer ?? 0;
  let flameTrigger = 0;
  let revLimiterActive = false;

  if (gear > maxGear) gear = maxGear;
  if (gear < -1) gear = -1;

  // Engine turned OFF: coast rollers/car smoothly to 0 km/h and drop RPM cleanly to 0
  if (!engineRunning) {
    const decel = (brakeAmt > 0.05 ? 115 : 48) + Math.abs(speedKmh) * (brakeAmt > 0.05 ? 0.45 : 0.25);
    if (speedKmh > 0) {
      speedKmh = Math.max(0, speedKmh - decel * safeDt);
    } else if (speedKmh < 0) {
      speedKmh = Math.min(0, speedKmh + decel * safeDt);
    }
    if (Math.abs(speedKmh) <= 1.2) {
      speedKmh = 0;
      gear = 0;
    } else if (gear > 1 && (speedKmh / gearTop(gear)) * redlineRpm < redlineRpm * 0.28) {
      gear -= 1;
    }
    rpm = Math.max(0, rpm - 3200 * safeDt);
    return { rpm, speedKmh, gear, flameTrigger: 0, shiftCutTimer: 0, revLimiterActive: false, reverseHoldTimer: 0 };
  }

  // Shift cut duration: crisp 95ms on DCT/PDK/SMG, 155ms on classic manuals
  const isManualBox = /manuel/i.test(drivetrain.transmissionLabel);
  const shiftCutDuration = isManualBox ? 0.155 : 0.095;

  // Handle Manual Shift Commands (E/Shift = +1 upshift, Q/Ctrl = -1 downshift)
  if (txMode === 'manual' && manualShift !== 0) {
    if (manualShift > 0 && gear < maxGear) {
      if (gear === -1 && speedKmh < -2) {
        // Prevent slamming into Neutral/1st while reversing fast; allow shift to Neutral
        gear = 0;
      } else {
        gear += 1;
        if (gear >= 2 && speedKmh > 25) {
          shiftCutTimer = shiftCutDuration;
          flameTrigger = Math.max(flameTrigger, 0.92);
        }
      }
    } else if (manualShift < 0) {
      if (gear > 1) {
        // Protect engine from extreme money-shift over-rev (> 118% redline)
        const targetGear = gear - 1;
        const projectedRpm = (Math.max(0, speedKmh) / gearTop(targetGear)) * redlineRpm;
        if (projectedRpm <= redlineRpm * 1.18) {
          gear = targetGear;
          rpm = Math.min(redlineRpm - 60, Math.max(rpm + 780, projectedRpm));
          if (speedKmh > 25) flameTrigger = Math.max(flameTrigger, 0.78);
        }
      } else if (gear === 1 && speedKmh <= 8) {
        gear = 0;
      } else if (gear === 0 && allowReverse && speedKmh <= 3) {
        gear = -1;
      }
    }
  }

  // Brake pedal overrides throttle when driving forward; in Reverse gear, W drives backward and S brakes!
  const driveLayout = drivetrain.driveLayout ?? 'RWD';
  const layoutTraction = driveLayout === 'AWD' ? 1.12 : driveLayout === 'FWD' ? 0.94 : 1.0;
  // TCS OFF allows high-power wheelspin slightly reducing low-gear traction on wet/snow while letting engine rev freely!
  const surfaceTractionMult =
    tcsEnabled
      ? Math.max(0.58, Math.min(1.08, (0.45 + 0.55 * surfaceGrip) * layoutTraction))
      : Math.max(0.46, Math.min(1.06, (0.35 + 0.65 * surfaceGrip) * layoutTraction));

  const absBrakeFactor =
    absEnabled || surfaceGrip >= 0.95 ? 1.0 : Math.max(0.66, 0.55 + surfaceGrip * 0.42);
  const effectiveBrakePower = Math.max(brakeAmt, handbrake ? 0.48 : 0) * absBrakeFactor;

  const maxSpeed = drivetrain.topSpeedKmh;

  // Compute physically grounded longitudinal acceleration (km/h/s) from real 0-100s benchmark,
  // RPM torque curve, gear torque multiplication, shift torque cut, and aerodynamic drag!
  const computePullAccel = (curGear: number, curSpeed: number, curRpm: number): number => {
    const baseLaunchKmhPerSec = 100 / Math.max(1.8, drivetrain.zeroToHundredSec);
    const gearTorque = Math.max(
      0.42,
      Math.min(1.36, (gearTop(1) / Math.max(45, gearTop(curGear))) * 1.15 + 0.24),
    );
    const rpmFrac = Math.max(0.08, Math.min(1, curRpm / Math.max(4000, redlineRpm)));
    const torqueBand = 0.84 + 0.24 * Math.sin(rpmFrac * Math.PI * 0.92);
    const speedFrac = Math.max(0, Math.min(0.995, curSpeed / Math.max(120, maxSpeed)));
    const aeroDragFactor = Math.max(0.07, 1 - speedFrac * speedFrac * 0.89);
    const highEndPower = curSpeed > 160 ? Math.min(1.38, 0.82 + horsepower / 1150) : 1.0;
    const hyperBoost = maxSpeed > 500 && curSpeed > 120 ? maxSpeed / 440 : 1.0;
    const shiftCutFactor = shiftCutTimer > 0 ? 0.14 : 1.0;
    return (
      baseLaunchKmhPerSec *
      1.32 *
      gearTorque *
      torqueBand *
      aeroDragFactor *
      highEndPower *
      hyperBoost *
      responseMult *
      surfaceTractionMult *
      shiftCutFactor
    );
  };

  // ==================== REVERSE GEAR OPERATION (Road modes when allowReverse = true) ====================
  if (mode !== 'dyno' && allowReverse && (gear === -1 || speedKmh < -0.25)) {
    const revInput = txMode === 'manual' ? throttleAmt : brakeAmt;
    const stopRevInput = txMode === 'manual' ? brakeAmt : throttleAmt;

    if (stopRevInput > 0.08) {
      // Braking out of reverse back toward 0 -> auto shifts into 1st once stopped
      const decel = 72 * absBrakeFactor * Math.max(0.5, stopRevInput);
      speedKmh = Math.min(0, speedKmh + decel * safeDt);
      if (speedKmh >= -0.8) {
        speedKmh = 0;
        if (txMode === 'auto') gear = 1;
      }
      const revRpm = Math.max(IDLE_RPM, (Math.abs(speedKmh) / REVERSE_TOP_SPEED_KMH) * redlineRpm * 0.82);
      rpm = rpm + (revRpm - rpm) * Math.min(1, safeDt * 12);
      return { rpm, speedKmh, gear, flameTrigger: 0, shiftCutTimer, revLimiterActive: false, reverseHoldTimer: 0 };
    }

    if (revInput > 0.05) {
      gear = -1;
      const revAccel = 34 * revInput * surfaceTractionMult;
      speedKmh = Math.max(-REVERSE_TOP_SPEED_KMH, speedKmh - revAccel * safeDt);
      const ratioRpm = (Math.abs(speedKmh) / REVERSE_TOP_SPEED_KMH) * redlineRpm * 0.85;
      const desiredRpm = Math.max(IDLE_RPM + 450 * revInput, ratioRpm);
      rpm = rpm + (desiredRpm - rpm) * Math.min(1, safeDt * 10);
      return { rpm, speedKmh, gear, flameTrigger: 0, shiftCutTimer, revLimiterActive: false, reverseHoldTimer };
    }

    // Coasting in reverse -> roll smoothly back to 0 km/h
    speedKmh = Math.min(0, speedKmh + 18 * safeDt);
    if (speedKmh >= -0.4) {
      speedKmh = 0;
      if (txMode === 'auto') gear = 0;
    }
    const coastRevRpm = Math.max(IDLE_RPM, (Math.abs(speedKmh) / REVERSE_TOP_SPEED_KMH) * redlineRpm * 0.82);
    rpm = rpm + (coastRevRpm - rpm) * Math.min(1, safeDt * 10);
    return { rpm, speedKmh, gear, flameTrigger: 0, shiftCutTimer, revLimiterActive: false, reverseHoldTimer: 0 };
  }

  const effectiveRev = throttleAmt > 0.04 && brakeAmt <= 0.05;

  if (mode === 'dyno') {
    if (effectiveRev) {
      if (txMode === 'auto') {
        if (gear < 1) gear = 1;
        while (gear > 1 && (speedKmh / gearTop(gear)) * redlineRpm < redlineRpm * 0.44) {
          gear -= 1;
        }
      }

      if (gear <= 0) {
        // Manual Neutral free-rev on dyno!
        rpm = stepEngineRpm(rpm, true, true, safeDt, redlineRpm);
        return { rpm, speedKmh: Math.max(0, speedKmh - 26 * safeDt), gear: 0, flameTrigger, shiftCutTimer, revLimiterActive: rpm >= redlineRpm - 180, reverseHoldTimer: 0 };
      }

      const currentGearLimit = txMode === 'manual' ? Math.min(maxSpeed, gearTop(gear)) : maxSpeed;
      const accel = computePullAccel(gear, speedKmh, rpm) * 1.15 * throttleAmt;
      speedKmh = Math.min(currentGearLimit, speedKmh + accel * safeDt);

      // Auto upshift crisply at 98.5% redline; Manual hits hard rev limiter!
      const ratioRpm = (speedKmh / gearTop(gear)) * redlineRpm;
      if (txMode === 'auto' && ratioRpm >= redlineRpm * 0.985 && gear < maxGear) {
        gear += 1;
        shiftCutTimer = shiftCutDuration;
        flameTrigger = 1.0;
      }

      const mechRpm = (speedKmh / gearTop(gear)) * redlineRpm;
      const launchFloor = gear === 1 ? IDLE_RPM + Math.min(1, speedKmh / 14) * 1650 : IDLE_RPM + 400;
      let desiredRpm = Math.max(launchFloor, mechRpm);

      if (
        speedKmh >= maxSpeed - 1.2 ||
        (txMode === 'manual' && ratioRpm >= redlineRpm * 0.98) ||
        (gear === maxGear && ratioRpm >= redlineRpm * 0.985)
      ) {
        revLimiterActive = true;
        const limPulse = Math.sin((typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.055);
        desiredRpm = Math.min(redlineRpm - 60, Math.max(desiredRpm, redlineRpm * 0.94)) + limPulse * 95;
        if (limPulse > 0.65) {
          flameTrigger = Math.max(flameTrigger, 0.9);
        }
      }

      const response = desiredRpm < rpm ? 18 : 11;
      rpm = rpm + (desiredRpm - rpm) * Math.min(1, safeDt * response);
      rpm = Math.max(IDLE_RPM, Math.min(redlineRpm - 40, rpm));
    } else {
      const wasMoving = speedKmh > 2.5;
      if (wasMoving) {
        const decel = (brakeAmt > 0.05 ? 115 * absBrakeFactor : 44) + speedKmh * (brakeAmt > 0.05 ? 0.48 : 0.28);
        speedKmh = Math.max(0, speedKmh - decel * safeDt);

        if (speedKmh <= 2.5) {
          speedKmh = 0;
          if (txMode === 'auto') gear = 0;
        } else if (txMode === 'auto') {
          if (gear < 1) gear = 1;
          while (gear > 1 && (speedKmh / gearTop(gear)) * redlineRpm < redlineRpm * 0.28) {
            gear -= 1;
          }
        }

        if (speedKmh > 24 && rpm > redlineRpm * 0.34 && Math.random() < safeDt * 5.2 * popMultiplier) {
          flameTrigger = Math.min(1.5, 0.95 * Math.sqrt(popMultiplier));
        }
      } else {
        speedKmh = 0;
        if (txMode === 'auto') gear = 0;
      }

      if (gear <= 0) {
        rpm = stepEngineRpm(rpm, true, false, safeDt, redlineRpm);
      } else {
        const coastRpm = Math.max(IDLE_RPM, (speedKmh / gearTop(gear)) * redlineRpm);
        rpm = rpm + (coastRpm - rpm) * Math.min(1, safeDt * 10);
        if (Math.abs(rpm - IDLE_RPM) < 12 && speedKmh < 4) {
          rpm = IDLE_RPM;
        }
      }
    }

    return { rpm, speedKmh, gear, flameTrigger, shiftCutTimer, revLimiterActive, reverseHoldTimer: 0 };
  }

  // ==================== ROAD DRIVING (NIGHT HIGHWAY & MOUNTAIN PASS) ====================
  const cruiseSpeed = disableAutoCreep || txMode === 'manual' ? 0 : HIGHWAY_BASE_SPEED_KMH;
  if (brakeAmt > 0.05) {
    // Realistic ABS/non-ABS braking + aerodynamic drag + rev-matched downshift blips
    const aeroBrake = speedKmh * speedKmh * 0.00125;
    const decel = (62 * Math.max(0.25, effectiveBrakePower)) + aeroBrake;
    speedKmh = Math.max(0, speedKmh - decel * safeDt);
    let downshifted = false;
    if (speedKmh <= 1.2) {
      speedKmh = 0;
      if (txMode === 'auto') {
        if (allowReverse) {
          reverseHoldTimer += safeDt;
          if (reverseHoldTimer >= 0.24) {
            gear = -1;
            speedKmh = -1.5;
          } else {
            gear = 0;
          }
        } else {
          gear = 0;
        }
      }
    } else {
      reverseHoldTimer = 0;
      if (txMode === 'auto') {
        if (gear < 1) gear = 1;
        while (gear > 1 && (speedKmh / gearTop(gear)) * redlineRpm < redlineRpm * 0.3) {
          gear -= 1;
          downshifted = true;
        }
      }
    }
    if (downshifted && speedKmh > 25) {
      rpm = Math.min(redlineRpm * 0.88, rpm + 920);
      flameTrigger = Math.max(flameTrigger, 0.78);
    }
    if (speedKmh > 30 && rpm > redlineRpm * 0.38 && Math.random() < safeDt * 4.5) {
      flameTrigger = Math.max(flameTrigger, 0.85);
    }
    if (gear <= 0) {
      rpm = stepEngineRpm(rpm, true, false, safeDt, redlineRpm);
    } else {
      const brakeRpm = Math.max(IDLE_RPM, (speedKmh / gearTop(gear)) * redlineRpm);
      rpm = rpm + (brakeRpm - rpm) * Math.min(1, safeDt * 12);
    }
    return { rpm, speedKmh, gear, flameTrigger, shiftCutTimer, revLimiterActive: false, reverseHoldTimer };
  }

  reverseHoldTimer = 0;

  if (effectiveRev) {
    if (txMode === 'auto') {
      if (gear < 1) gear = 1;
      while (gear > 1 && (speedKmh / gearTop(gear)) * redlineRpm < redlineRpm * 0.46) {
        gear -= 1;
      }
    }

    if (gear <= 0) {
      // Manual Neutral free-rev while coasting!
      rpm = stepEngineRpm(rpm, true, true, safeDt, redlineRpm);
      speedKmh = Math.max(0, speedKmh - (7 + speedKmh * speedKmh * 0.0005) * safeDt);
      return {
        rpm,
        speedKmh,
        gear: 0,
        flameTrigger,
        shiftCutTimer,
        revLimiterActive: rpm >= redlineRpm - 180,
        reverseHoldTimer: 0,
      };
    }

    const currentGearLimit = txMode === 'manual' ? Math.min(maxSpeed, gearTop(gear)) : maxSpeed;
    const rawAccel = computePullAccel(gear, speedKmh, rpm) * throttleAmt;
    // In manual mode, lugging a very tall gear from low speed accelerates more sluggishly (authentic ratios!)
    const gearMinSpeed = gear > 1 ? gearTop(gear - 1) * 0.35 : 0;
    const lugPenalty =
      txMode === 'manual' && gear > 1 && speedKmh < gearMinSpeed
        ? Math.max(0.32, speedKmh / Math.max(1, gearMinSpeed))
        : 1.0;
    const minPull = shiftCutTimer > 0 ? 0.5 : 3.2 * throttleAmt * lugPenalty;
    speedKmh = Math.min(currentGearLimit, speedKmh + Math.max(minPull, rawAccel * lugPenalty) * safeDt);

    const ratioRpm = (speedKmh / gearTop(gear)) * redlineRpm;
    if (txMode === 'auto' && ratioRpm >= redlineRpm * 0.985 && gear < maxGear) {
      gear += 1;
      shiftCutTimer = shiftCutDuration;
      flameTrigger = 1.0;
    }

    const mechRpm = (speedKmh / gearTop(gear)) * redlineRpm;
    const launchFloor = gear === 1 ? IDLE_RPM + Math.min(1, speedKmh / 14) * 1550 * throttleAmt : IDLE_RPM + 500;
    // Slight RPM flare under wheelspin when TCS is OFF!
    const wheelspinFlare = !tcsEnabled && surfaceGrip < 0.85 && gear <= 2 ? 420 * throttleAmt : 0;
    let desiredRpm = Math.max(launchFloor, mechRpm + wheelspinFlare);

    if (
      speedKmh >= maxSpeed - 1.2 ||
      (txMode === 'manual' && ratioRpm >= redlineRpm * 0.98) ||
      (gear === maxGear && ratioRpm >= redlineRpm * 0.985)
    ) {
      revLimiterActive = true;
      const limPulse = Math.sin((typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.055);
      desiredRpm = Math.min(redlineRpm - 60, Math.max(desiredRpm, redlineRpm * 0.94)) + limPulse * 95;
      if (limPulse > 0.65) flameTrigger = Math.max(flameTrigger, 0.85);
    }

    const response = desiredRpm < rpm ? 18 : 11;
    rpm = rpm + (desiredRpm - rpm) * Math.min(1, safeDt * response);
    rpm = Math.max(IDLE_RPM, Math.min(redlineRpm - 40, rpm));
  } else {
    // Realistic off-throttle coasting: rolling resistance + engine braking + quadratic aero drag
    if (speedKmh > cruiseSpeed) {
      const rpmNorm = Math.max(0, Math.min(1, rpm / Math.max(4000, redlineRpm)));
      const engineBrake = (gear > 0 ? 8.5 + rpmNorm * 11.5 : 4.5);
      const aeroCoast = speedKmh * speedKmh * 0.00062;
      const decel = engineBrake + aeroCoast;
      speedKmh = Math.max(cruiseSpeed, speedKmh - decel * safeDt);
      if (speedKmh > cruiseSpeed + 18 && rpm > redlineRpm * 0.34 && Math.random() < safeDt * 5.2 * popMultiplier) {
        flameTrigger = Math.min(1.5, 1.0 * Math.sqrt(popMultiplier));
      }
    } else if (speedKmh < cruiseSpeed) {
      speedKmh = Math.min(cruiseSpeed, speedKmh + 14 * safeDt);
    }

    if (txMode === 'auto') {
      if (speedKmh > 0.4) {
        if (gear < 1) gear = 1;
        while (gear > 1 && (speedKmh / gearTop(gear)) * redlineRpm < redlineRpm * 0.26) {
          gear -= 1;
        }
        if (cruiseSpeed > 0 && speedKmh <= cruiseSpeed + 0.6) {
          gear = 1;
        }
      } else {
        gear = 0;
      }
    }

    if (gear <= 0) {
      rpm = stepEngineRpm(rpm, true, false, safeDt, redlineRpm);
    } else {
      const creepRpm =
        cruiseSpeed > 0 && speedKmh <= cruiseSpeed + 0.6
          ? Math.max(IDLE_RPM + 200, (cruiseSpeed / gearTop(1)) * redlineRpm)
          : Math.max(IDLE_RPM + 200, (speedKmh / gearTop(gear)) * redlineRpm);
      rpm = rpm + (creepRpm - rpm) * Math.min(1, safeDt * 9);
      rpm = Math.max(IDLE_RPM, Math.min(redlineRpm - 80, rpm));
    }
  }

  return { rpm, speedKmh, gear, flameTrigger, shiftCutTimer, revLimiterActive, reverseHoldTimer };
}

/**
 * 4-stroke V10 firing frequency: 5 combustion events per revolution -> (RPM / 60) * 5 = RPM / 12
 */
export function computeV10FiringFrequency(rpm: number): number {
  const clamped = Math.max(0, Math.min(REDLINE_RPM, rpm));
  return clamped / 12;
}

/**
 * Generic 4-stroke engine firing frequency for any BMW M engine layout (I4, I6, V8, V10).
 */
export function computeEngineFiringFrequency(
  rpm: number,
  layout: EngineLayout = 'v10',
  redlineRpm = REDLINE_RPM,
): number {
  const clamped = Math.max(0, Math.min(redlineRpm, rpm));
  const profile = ENGINE_PROFILES[layout];
  return (clamped / 60) * profile.eventsPerRev;
}

/**
 * Pure RPM dynamics integrator for smooth throttle response and engine braking.
 */
export function stepEngineRpm(
  currentRpm: number,
  engineRunning: boolean,
  revving: boolean,
  dt: number,
  redlineRpm = REDLINE_RPM,
): number {
  const safeDt = Math.min(Math.max(dt, 0), 0.1);
  if (!engineRunning) {
    return Math.max(0, currentRpm - 3400 * safeDt);
  }

  if (revving) {
    const target = redlineRpm - 150;
    const accelRate = currentRpm < redlineRpm * 0.5 ? 4800 : 6200;
    const next = currentRpm + accelRate * safeDt;
    if (next >= target) {
      return redlineRpm - 180 + Math.sin(performance.now() * 0.06) * 160;
    }
    return next;
  }

  if (currentRpm > IDLE_RPM) {
    const decelRate = 2900 + (currentRpm - IDLE_RPM) * 0.45;
    return Math.max(IDLE_RPM, currentRpm - decelRate * safeDt);
  }

  return Math.min(IDLE_RPM, currentRpm + 2600 * safeDt);
}

const SATURATION_CURVE_CACHE = new Map<number, Float32Array<ArrayBuffer>>();

function createSaturationCurve(amount: number): Float32Array<ArrayBuffer> {
  const safeAmt = Number.isFinite(amount) ? Math.max(0, amount) : 18;
  const cached = SATURATION_CURVE_CACHE.get(safeAmt);
  if (cached) return cached;
  const samples = 512;
  const buffer = new ArrayBuffer(samples * Float32Array.BYTES_PER_ELEMENT);
  const curve = new Float32Array(buffer);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((Math.PI + safeAmt) * x) / (Math.PI + safeAmt * Math.abs(x));
  }
  SATURATION_CURVE_CACHE.set(safeAmt, curve);
  return curve;
}

export class V10EngineAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private oscPrimary: OscillatorNode | null = null;
  private oscBankB: OscillatorNode | null = null;
  private oscSub: OscillatorNode | null = null;
  private oscHarmonic: OscillatorNode | null = null;
  private oscHowl: OscillatorNode | null = null;
  private oscTurbo: OscillatorNode | null = null;
  private noiseSource: AudioBufferSourceNode | null = null;
  private cachedNoiseBuffer: AudioBuffer | null = null;
  private cachedCrashBuffer: AudioBuffer | null = null;
  private turboGain: GainNode | null = null;
  private noiseGain: GainNode | null = null;
  private exhaustFilter: BiquadFilterNode | null = null;
  private raspFilter: BiquadFilterNode | null = null;
  private raspGain: GainNode | null = null;
  private screamFilter: BiquadFilterNode | null = null;
  private screamGain: GainNode | null = null;
  private itbFilter: BiquadFilterNode | null = null;
  private itbGain: GainNode | null = null;
  private howlGain: GainNode | null = null;
  private roadSource: AudioBufferSourceNode | null = null;
  private roadFilter: BiquadFilterNode | null = null;
  private roadGain: GainNode | null = null;
  private tireFlexFilter: BiquadFilterNode | null = null;
  private tireFlexGain: GainNode | null = null;
  private scrubFilter: BiquadFilterNode | null = null;
  private scrubGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private gravelFilter: BiquadFilterNode | null = null;
  private gravelGain: GainNode | null = null;
  private scrapeFilter: BiquadFilterNode | null = null;
  private scrapeGain: GainNode | null = null;
  private tunnelDelay: DelayNode | null = null;
  private tunnelWetGain: GainNode | null = null;
  private tunnelFeedbackGain: GainNode | null = null;
  private lastShiftSoundTime = 0;
  private lastRevMatchTime = 0;
  private lastBumpSoundTime = 0;
  private isStarted = false;
  private volume = 0.1;
  private mixEngine = 1.0;
  private mixExhaust = 1.0;
  private mixEffects = 1.0;
  private lastPopTime = 0;
  private layout: EngineLayout = 'v10';
  private activeCarId = 'e60-m5';
  private redlineRpm = REDLINE_RPM;
  private customBuffer: AudioBuffer | null = null;
  private customSource: AudioBufferSourceNode | null = null;
  private customGain: GainNode | null = null;
  private e60RawCache: Map<string, ArrayBuffer> = new Map();
  private e60BankBuffers: Map<string, AudioBuffer> | null = null;
  private e60IdleBuffer: AudioBuffer | null = null;
  private e60StartBuffer: AudioBuffer | null = null;
  private e60LoadingPromise: Promise<boolean> | null = null;
  private e60BankNodes: Array<{
    band: RpmSampleBand;
    source: AudioBufferSourceNode;
    gain: GainNode;
  }> | null = null;
  private readonly e60MixScratch: SampleBandMixEntry[] = E60_SAMPLE_BANDS.map((b) => ({
    id: b.id,
    gain: 0,
    playbackRate: 1,
  }));
  private e60IdleSource: AudioBufferSourceNode | null = null;
  private e60MainBusGain: GainNode | null = null;
  private e60IdleBusGain: GainNode | null = null;
  private e60StartSource: AudioBufferSourceNode | null = null;
  private sampleToneFilter: BiquadFilterNode | null = null;
  private sampleBassShelf: BiquadFilterNode | null = null;
  private sampleBusGain: GainNode | null = null;
  private throttleLoad = 0;
  private lastLimiterPopTime = 0;
  private lastFlameTimestampMs = 0;
  private prevRpm = IDLE_RPM;
  private varexOpen = false;
  private tuningStage: TuningStageId = 'stock';
  private hasTurboBov = false;
  private lastBovTime = 0;
  private lastHornTime = 0;
  // Pooled reusable one-shot FX filter buses -> avoids per-trigger BiquadFilterNode allocation & graph churn!
  private masterLimiter: DynamicsCompressorNode | null = null;
  private fxHornFilter: BiquadFilterNode | null = null;
  private fxSnapFilter: BiquadFilterNode | null = null;
  private fxCrashFilter: BiquadFilterNode | null = null;
  private fxBlipFilter: BiquadFilterNode | null = null;
  private fxBovFilter: BiquadFilterNode | null = null;
  // Track all non-pooled live graph nodes & delayed stop timers so stop()/dispose() leaks ZERO AudioNodes!
  private activeGraphNodes: AudioNode[] = [];
  private pendingStopTimers = new Set<ReturnType<typeof setTimeout>>();

  private trackGraphNodes(...nodes: (AudioNode | null | undefined)[]): void {
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (n) this.activeGraphNodes.push(n);
    }
  }

  private scheduleStopCleanup(
    sources: Array<AudioScheduledSourceNode | null>,
    graphNodes: AudioNode[],
    delayMs: number,
  ): void {
    const timer = setTimeout(() => {
      this.pendingStopTimers.delete(timer);
      for (let i = 0; i < sources.length; i++) {
        const src = sources[i];
        if (!src) continue;
        try {
          src.stop();
        } catch {
          // already stopped
        }
        try {
          src.disconnect();
        } catch {
          // already disconnected
        }
      }
      for (let i = 0; i < graphNodes.length; i++) {
        try {
          graphNodes[i].disconnect();
        } catch {
          // already disconnected
        }
      }
    }, delayMs);
    this.pendingStopTimers.add(timer);
  }

  /** Safely disconnects temporary one-shot AudioNode chains as soon as playback ends. */
  private bindOneShotCleanup(
    source: AudioScheduledSourceNode,
    ...extraNodes: (AudioNode | null | undefined)[]
  ): void {
    source.onended = () => {
      source.onended = null;
      try {
        source.disconnect();
      } catch {
        // already disconnected
      }
      for (let i = 0; i < extraNodes.length; i++) {
        try {
          extraNodes[i]?.disconnect();
        } catch {
          // already disconnected
        }
      }
    };
  }

  private ensurePooledFxNodes(ctx: AudioContext): void {
    if (!this.masterGain) return;
    if (!this.fxHornFilter) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 1850;
      f.connect(this.masterGain);
      this.fxHornFilter = f;
    }
    if (!this.fxSnapFilter) {
      const f = ctx.createBiquadFilter();
      f.type = 'highpass';
      f.frequency.value = 2200;
      f.connect(this.masterGain);
      this.fxSnapFilter = f;
    }
    if (!this.fxCrashFilter) {
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 1100;
      f.Q.value = 1.1;
      f.connect(this.masterGain);
      this.fxCrashFilter = f;
    }
    if (!this.fxBlipFilter) {
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 1200;
      f.Q.value = 1.5;
      f.connect(this.masterGain);
      this.fxBlipFilter = f;
    }
    if (!this.fxBovFilter) {
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 2200;
      f.Q.value = 4.2;
      f.connect(this.masterGain);
      this.fxBovFilter = f;
    }
  }

  /** Toggle valved VAREX exhaust (open = straight-pipe rasp, higher volume, loud shotgun pops) */
  public setVarexOpen(open: boolean, playActuatorClick = false): void {
    const changed = this.varexOpen !== open;
    this.varexOpen = open;
    if (changed && playActuatorClick) {
      this.playVarexValveClick(open);
    }
  }

  public setTuningConfig(stage: TuningStageId, hasTurboBov: boolean): void {
    this.tuningStage = stage;
    this.hasTurboBov = hasTurboBov;
  }

  /** Real-time 3-channel audio mixer (Motor / Egzoz / Efekt) in [0..1] */
  public setAudioMix(mix: { engine?: number; exhaust?: number; effects?: number }): void {
    if (typeof mix.engine === 'number' && Number.isFinite(mix.engine)) {
      this.mixEngine = Math.max(0, Math.min(1, mix.engine));
    }
    if (typeof mix.exhaust === 'number' && Number.isFinite(mix.exhaust)) {
      this.mixExhaust = Math.max(0, Math.min(1, mix.exhaust));
    }
    if (typeof mix.effects === 'number' && Number.isFinite(mix.effects)) {
      this.mixEffects = Math.max(0, Math.min(1, mix.effects));
    }
    if (this.ctx && this.customGain) {
      this.customGain.gain.setTargetAtTime(0.85 * this.mixEngine, this.ctx.currentTime, 0.05);
    }
  }

  private playVarexValveClick(opening: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(opening ? 220 : 380, now);
    osc.frequency.exponentialRampToValueAtTime(opening ? 480 : 180, now + 0.08);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(gain).connect(this.masterGain);
    this.bindOneShotCleanup(osc, gain);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  /** Synthesizes the iconic turbo compressor surge / Blow-Off Valve flutter ("SU-TU-TU-TU"!) */
  public triggerTurboFlutter(intensity = 1.0): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    if (now - this.lastBovTime < 0.32) return;
    this.lastBovTime = now;

    const safeInt = Number.isFinite(intensity) ? Math.max(0.2, Math.min(2.0, intensity)) : 1.0;
    this.ensurePooledFxNodes(ctx);
    const bovFilter = this.fxBovFilter ?? this.masterGain;
    const pulseTimes = [0, 0.072, 0.148, 0.228];
    const stageBoost = this.tuningStage === 'stage3' ? 1.35 : this.tuningStage === 'stage2' ? 1.15 : 0.95;
    const amp = Math.min(0.32, 0.16 * safeInt * stageBoost) * this.mixExhaust;
    if (amp < 0.002) return;

    if (this.fxBovFilter) {
      this.fxBovFilter.frequency.setValueAtTime(2400, now);
      this.fxBovFilter.frequency.exponentialRampToValueAtTime(1620, now + 0.3);
    }

    for (let i = 0; i < pulseTimes.length; i++) {
      const t0 = now + pulseTimes[i];
      const decay = 1 - i * 0.2;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      const startHz = 2150 - i * 240;
      osc.frequency.setValueAtTime(startHz, t0);
      osc.frequency.exponentialRampToValueAtTime(startHz * 0.56, t0 + 0.06);

      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(amp * decay, t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.068);

      osc.connect(gain).connect(bovFilter);
      this.bindOneShotCleanup(osc, gain);
      osc.start(t0);
      osc.stop(t0 + 0.072);
    }
  }

  /** Crisp ascending harmonic ping when slicing a Highway MAKAS near-miss combo! */
  public playNearMissChime(combo: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const safeCombo = Number.isFinite(combo) ? combo : 1;
    const baseHz = 540 * Math.pow(1.075, Math.min(10, Math.max(0, safeCombo - 1)));

    for (const [offset, mult, vol] of [
      [0, 1.0, 0.14],
      [0.055, 1.5, 0.11],
    ] as const) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(baseHz * mult, now + offset);
      gain.gain.setValueAtTime(vol, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.18);
      osc.connect(gain).connect(this.masterGain);
      this.bindOneShotCleanup(osc, gain);
      osc.start(now + offset);
      osc.stop(now + offset + 0.2);
    }
  }

  /** Synthesized EDS speed radar camera shutter snap + dual alert chirp */
  public playRadarFlash(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    this.ensurePooledFxNodes(ctx);

    // 1. Crisp camera shutter snap using cached noise buffer & pooled highpass filter
    const snap = ctx.createBufferSource();
    snap.buffer = this.ensureNoiseBuffer(ctx);
    const snapGain = ctx.createGain();
    snapGain.gain.setValueAtTime(0.24, now);
    snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    snap.connect(snapGain).connect(this.fxSnapFilter ?? this.masterGain);
    this.bindOneShotCleanup(snap, snapGain);
    snap.start(now);
    snap.stop(now + 0.05);

    // 2. Dual police radar alert beep
    for (const [offset, hz] of [
      [0.03, 1780],
      [0.14, 2320],
    ] as const) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(hz, now + offset);
      gain.gain.setValueAtTime(0.11, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.09);
      osc.connect(gain).connect(this.masterGain);
      this.bindOneShotCleanup(osc, gain);
      osc.start(now + offset);
      osc.stop(now + offset + 0.1);
    }
  }

  /** Brand-authentic synthesized car horn (Tofaş Turkish horn, Italian Supercar, German Autobahn, Muscle) */
  public playHorn(brand: BrandId): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    if (now - this.lastHornTime < 0.24) return;
    this.lastHornTime = now;
    this.ensurePooledFxNodes(ctx);

    const toneMap: Record<BrandId, [number, number]> = {
      tofas: [440, 554],
      vw: [400, 500],
      renault: [422, 530],
      bmw: [410, 515],
      mercedes: [395, 495],
      audi: [405, 510],
      porsche: [435, 545],
      jdm: [425, 535],
      lambo: [515, 648],
      ferrari: [525, 660],
      bugatti: [480, 605],
      muscle: [340, 428],
    };
    const [f1, f2] = toneMap[brand] ?? [410, 515];
    const dur = brand === 'tofas' ? 0.22 : 0.28;
    const filter = this.fxHornFilter ?? this.masterGain;

    for (const freq of [f1, f2]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.16, now + 0.018);
      gain.gain.setValueAtTime(0.15, now + dur - 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(gain).connect(filter);
      this.bindOneShotCleanup(osc, gain);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }
  }

  /**
   * Silently pre-warms the AudioContext, pooled FX filters, shared white-noise buffer,
   * and E60 M5 WAV sample decoding on the very first user gesture so `Sürüşe Başla`
   * starts engine + road audio in <1ms with zero cold-start audio node stall!
   */
  public warmUp(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.ensureNoiseBuffer(ctx);
    this.ensurePooledFxNodes(ctx);
    if (this.activeCarId === 'e60-m5') {
      void this.ensureRealE60BankDecoded(ctx);
    }
  }

  /**
   * Zero-cost micro mechanical UI tick / tab transition sound (25-38ms).
   * Reuses the existing running AudioContext ONLY — never creates a new AudioContext!
   */
  public playUiTick(kind: 'tab' | 'click' = 'click'): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.masterGain || this.volume <= 0.005) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const dur = kind === 'tab' ? 0.036 : 0.026;
    osc.type = 'triangle';
    const startFreq = kind === 'tab' ? 520 : 680;
    const endFreq = kind === 'tab' ? 240 : 320;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + dur);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(kind === 'tab' ? 0.042 : 0.03, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain).connect(this.masterGain);
    this.bindOneShotCleanup(osc, gain);
    osc.start(now);
    osc.stop(now + dur + 0.01);
  }

  /** Returns 0..1 instantaneous exhaust flame intensity synced to real backfire pops */
  public getFlameIntensity(): number {
    const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - this.lastFlameTimestampMs;
    if (elapsed < 0 || elapsed > 260) return 0;
    return Math.pow(1 - elapsed / 260, 1.5);
  }

  public triggerBackfire(intensity = 1.0): void {
    const safeInt = Number.isFinite(intensity) ? Math.max(0.2, Math.min(2.5, intensity)) : 1.0;
    this.lastFlameTimestampMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.triggerExhaustPop(Math.max(0.8, safeInt * 1.35));
  }

  public setEngineProfile(layout: EngineLayout, redlineRpm: number, carId?: string): void {
    const nextCarId = carId ?? this.activeCarId;
    const changed =
      this.layout !== layout || this.redlineRpm !== redlineRpm || this.activeCarId !== nextCarId;
    this.layout = layout;
    this.redlineRpm = redlineRpm;
    this.activeCarId = nextCarId;
    if (this.activeCarId === 'e60-m5') {
      void this.prefetchE60RawSamples();
    }
    if (changed && this.isStarted && !this.customBuffer) {
      this.stop();
      this.start();
    }
  }

  public isUsingRealE60Samples(): boolean {
    return this.e60BankNodes !== null && this.e60BankNodes.length > 0;
  }

  /** Pre-fetches raw WAV bytes in the background (no AudioContext created before user gesture!) */
  private async prefetchE60RawSamples(): Promise<void> {
    if (typeof fetch === 'undefined') return;
    const urls = [
      ...E60_SAMPLE_BANDS.map((b) => b.url),
      E60_REAL_IDLE_URL,
      E60_START_SAMPLE_URL,
    ];
    await Promise.all(
      urls.map(async (url) => {
        if (this.e60RawCache.has(url)) return;
        try {
          const resp = await fetch(url);
          if (!resp.ok) return;
          const ab = await resp.arrayBuffer();
          this.e60RawCache.set(url, ab);
        } catch {
          // Offline / test environment: gracefully falls back to procedural S85 V10 synth
        }
      }),
    );
  }

  private async ensureRealE60BankDecoded(ctx: AudioContext): Promise<boolean> {
    if (this.e60BankBuffers && this.e60BankBuffers.size === E60_SAMPLE_BANDS.length) {
      return true;
    }
    if (this.e60LoadingPromise) return this.e60LoadingPromise;
    if (typeof fetch === 'undefined') return false;

    this.e60LoadingPromise = (async () => {
      try {
        await this.prefetchE60RawSamples();
        const decodedMap = new Map<string, AudioBuffer>();
        await Promise.all(
          E60_SAMPLE_BANDS.map(async (band) => {
            const raw = this.e60RawCache.get(band.url);
            if (!raw) return;
            const decoded = await ctx.decodeAudioData(raw.slice(0));
            decodedMap.set(band.id, decoded);
          }),
        );
        if (decodedMap.size < E60_SAMPLE_BANDS.length) return false;

        const rawIdle = this.e60RawCache.get(E60_REAL_IDLE_URL);
        if (rawIdle && !this.e60IdleBuffer) {
          this.e60IdleBuffer = await ctx.decodeAudioData(rawIdle.slice(0));
        }
        const rawStart = this.e60RawCache.get(E60_START_SAMPLE_URL);
        if (rawStart && !this.e60StartBuffer) {
          this.e60StartBuffer = await ctx.decodeAudioData(rawStart.slice(0));
        }
        this.e60BankBuffers = decodedMap;
        return true;
      } catch {
        return false;
      } finally {
        this.e60LoadingPromise = null;
      }
    })();

    return this.e60LoadingPromise;
  }

  private startRealE60SampleGraph(ctx: AudioContext, now: number, playStartBark: boolean): boolean {
    if (!this.masterGain || !this.e60BankBuffers) return false;

    // Clean throttle-load lowpass: wide open on gas (pure F1 V10!), warmly muffled off-throttle!
    const sampleToneFilter = ctx.createBiquadFilter();
    sampleToneFilter.type = 'lowpass';
    sampleToneFilter.frequency.setValueAtTime(3200, now);
    sampleToneFilter.Q.setValueAtTime(0.7, now);

    // Subtle chesty low-end warmth ONLY under 3,800 RPM on gas (leaves 4,000..8,250 RPM 100% pure!)
    const sampleBassShelf = ctx.createBiquadFilter();
    sampleBassShelf.type = 'lowshelf';
    sampleBassShelf.frequency.setValueAtTime(185, now);
    sampleBassShelf.gain.setValueAtTime(1.0, now);

    // Transparent safety peak limiter only (-1.2 dB threshold -> ZERO gain pumping or distortion!)
    const sampleCompressor = ctx.createDynamicsCompressor();
    sampleCompressor.threshold.setValueAtTime(-1.2, now);
    sampleCompressor.knee.setValueAtTime(6, now);
    sampleCompressor.ratio.setValueAtTime(3.5, now);
    sampleCompressor.attack.setValueAtTime(0.004, now);
    sampleCompressor.release.setValueAtTime(0.06, now);

    const sampleBusGain = ctx.createGain();
    const fadeStartDelay = playStartBark && this.e60StartBuffer ? 0.38 : 0;
    const engineMixScale = this.mixEngine > 0.01 ? 0.25 + 0.75 * this.mixEngine : 0.0001;
    const idleStartGain = Math.max(
      0.0001,
      computeE60BusGain(IDLE_RPM, this.redlineRpm, false, this.varexOpen) * engineMixScale,
    );
    sampleBusGain.gain.setValueAtTime(0.0001, now);
    if (fadeStartDelay > 0) {
      sampleBusGain.gain.setValueAtTime(0.0001, now + fadeStartDelay);
      sampleBusGain.gain.linearRampToValueAtTime(idleStartGain, now + fadeStartDelay + 0.36);
    } else {
      sampleBusGain.gain.linearRampToValueAtTime(idleStartGain, now + 0.14);
    }

    const mainBusGain = ctx.createGain();
    mainBusGain.gain.setValueAtTime(this.e60IdleBuffer ? 0.35 : 1.0, now);
    const idleBusGain = ctx.createGain();
    idleBusGain.gain.setValueAtTime(this.e60IdleBuffer ? 0.94 : 0.0001, now);

    mainBusGain.connect(sampleToneFilter);
    idleBusGain.connect(sampleToneFilter);
    sampleToneFilter
      .connect(sampleBassShelf)
      .connect(sampleBusGain)
      .connect(sampleCompressor)
      .connect(this.masterGain);
    this.trackGraphNodes(
      mainBusGain,
      idleBusGain,
      sampleToneFilter,
      sampleBassShelf,
      sampleBusGain,
      sampleCompressor,
    );

    const initRpm = this.prevRpm || IDLE_RPM;
    const mix = computeSampleBandMix(initRpm, E60_SAMPLE_BANDS);
    const bankNodes: Array<{ band: RpmSampleBand; source: AudioBufferSourceNode; gain: GainNode }> = [];
    for (let i = 0; i < E60_SAMPLE_BANDS.length; i++) {
      const band = E60_SAMPLE_BANDS[i];
      const buffer = this.e60BankBuffers.get(band.id);
      if (!buffer) continue;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.playbackRate.setValueAtTime(mix[i].playbackRate, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(Math.max(0.0001, mix[i].gain), now);

      source.connect(gain).connect(mainBusGain);
      this.trackGraphNodes(gain);
      source.start(now);
      bankNodes.push({ band, source, gain });
    }
    if (bankNodes.length === 0) return false;

    // Authentic phase-locked real BMW E60 M5 idle recording (blends smoothly off-throttle below 1,200 RPM!)
    let idleSource: AudioBufferSourceNode | null = null;
    if (this.e60IdleBuffer) {
      idleSource = ctx.createBufferSource();
      idleSource.buffer = this.e60IdleBuffer;
      idleSource.loop = true;
      idleSource.playbackRate.setValueAtTime(Math.max(0.84, Math.min(1.38, initRpm / 960)), now);
      idleSource.connect(idleBusGain);
      idleSource.start(now);
    }

    // Authentic BMW E60 M5 S85B50 starter crank + V10 ignition roar!
    if (playStartBark && this.e60StartBuffer) {
      const bark = ctx.createBufferSource();
      bark.buffer = this.e60StartBuffer;
      const barkGain = ctx.createGain();
      barkGain.gain.setValueAtTime(this.varexOpen ? 1.12 : 0.92, now);
      bark.connect(barkGain).connect(this.masterGain);
      this.bindOneShotCleanup(bark, barkGain);
      bark.start(now);
      this.e60StartSource = bark;
    }

    this.sampleToneFilter = sampleToneFilter;
    this.sampleBassShelf = sampleBassShelf;
    this.sampleBusGain = sampleBusGain;
    this.e60MainBusGain = mainBusGain;
    this.e60IdleBusGain = idleBusGain;
    this.e60BankNodes = bankNodes;
    this.e60IdleSource = idleSource;
    this.throttleLoad = 0;
    this.lastLimiterPopTime = 0;
    this.isStarted = true;

    this.startRoadDynamicsAudio(ctx, now);
    this.attachTunnelEcho(ctx, sampleCompressor, now);
    return true;
  }

  public async loadCustomAudioFile(file: File): Promise<void> {
    const ctx = this.ensureContext();
    if (!ctx) throw new Error('Tarayıcı ses motorunu desteklemiyor.');
    const arrayBuffer = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuffer);
    this.customBuffer = decoded;
    if (this.isStarted) {
      this.stop();
      this.start();
    }
  }

  public clearCustomAudio(): void {
    this.customBuffer = null;
    if (this.isStarted) {
      this.stop();
      this.start();
    }
  }

  public hasCustomAudio(): boolean {
    return this.customBuffer !== null;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;

      // Transparent master peak safety limiter prevents digital clipping/cızırtı when engine + backfire + crash overlap
      if (typeof this.ctx.createDynamicsCompressor === 'function') {
        const limiter = this.ctx.createDynamicsCompressor();
        limiter.threshold.value = -1.5;
        limiter.knee.value = 4;
        limiter.ratio.value = 12;
        limiter.attack.value = 0.002;
        limiter.release.value = 0.08;
        this.masterGain.connect(limiter).connect(this.ctx.destination);
        this.masterLimiter = limiter;
      } else {
        this.masterGain.connect(this.ctx.destination);
      }
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {
        // Autoplay blocked prior to user gesture; next user click/key resumes cleanly
      });
    }
    return this.ctx;
  }

  private ensureNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (!this.cachedNoiseBuffer || this.cachedNoiseBuffer.sampleRate !== ctx.sampleRate) {
      const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = nb.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.cachedNoiseBuffer = nb;
    }
    return this.cachedNoiseBuffer;
  }

  private startRoadDynamicsAudio(ctx: AudioContext, now: number): void {
    if (!this.masterGain || this.roadSource) return;
    const roadSource = ctx.createBufferSource();
    roadSource.buffer = this.ensureNoiseBuffer(ctx);
    roadSource.loop = true;

    const roadFilter = ctx.createBiquadFilter();
    roadFilter.type = 'bandpass';
    roadFilter.frequency.setValueAtTime(240, now);
    roadFilter.Q.setValueAtTime(0.68, now);

    const roadGain = ctx.createGain();
    roadGain.gain.setValueAtTime(0.0001, now);

    // Stage 1 (6°–12° slip): soft rubber flex / limit scrub whisper so driver hears grip limit!
    const tireFlexFilter = ctx.createBiquadFilter();
    tireFlexFilter.type = 'bandpass';
    tireFlexFilter.frequency.setValueAtTime(520, now);
    tireFlexFilter.Q.setValueAtTime(2.1, now);

    const tireFlexGain = ctx.createGain();
    tireFlexGain.gain.setValueAtTime(0.0001, now);

    // Stage 2 (12°+ slip): resonant tire screech band driven gradually by slip angle & wheelspin
    const scrubFilter = ctx.createBiquadFilter();
    scrubFilter.type = 'bandpass';
    scrubFilter.frequency.setValueAtTime(1020, now);
    scrubFilter.Q.setValueAtTime(6.2, now);

    const scrubGain = ctx.createGain();
    scrubGain.gain.setValueAtTime(0.0001, now);

    // 120+ km/h aerodynamic cabin wind whoosh
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.setValueAtTime(480, now);
    windFilter.Q.setValueAtTime(0.92, now);

    const windGain = ctx.createGain();
    windGain.gain.setValueAtTime(0.0001, now);

    // Dirt/gravel road shoulder pebble crunch & rumble
    const gravelFilter = ctx.createBiquadFilter();
    gravelFilter.type = 'bandpass';
    gravelFilter.frequency.setValueAtTime(640, now);
    gravelFilter.Q.setValueAtTime(2.1, now);

    const gravelGain = ctx.createGain();
    gravelGain.gain.setValueAtTime(0.0001, now);

    // Metallic barrier scrape harsh mid-high resonance
    const scrapeFilter = ctx.createBiquadFilter();
    scrapeFilter.type = 'bandpass';
    scrapeFilter.frequency.setValueAtTime(1650, now);
    scrapeFilter.Q.setValueAtTime(4.4, now);

    const scrapeGain = ctx.createGain();
    scrapeGain.gain.setValueAtTime(0.0001, now);

    roadSource.connect(roadFilter).connect(roadGain).connect(this.masterGain);
    roadSource.connect(tireFlexFilter).connect(tireFlexGain).connect(this.masterGain);
    roadSource.connect(scrubFilter).connect(scrubGain).connect(this.masterGain);
    roadSource.connect(windFilter).connect(windGain).connect(this.masterGain);
    roadSource.connect(gravelFilter).connect(gravelGain).connect(this.masterGain);
    roadSource.connect(scrapeFilter).connect(scrapeGain).connect(this.masterGain);
    this.trackGraphNodes(
      roadFilter,
      roadGain,
      tireFlexFilter,
      tireFlexGain,
      scrubFilter,
      scrubGain,
      windFilter,
      windGain,
      gravelFilter,
      gravelGain,
      scrapeFilter,
      scrapeGain,
    );
    roadSource.start(now);

    this.roadSource = roadSource;
    this.roadFilter = roadFilter;
    this.roadGain = roadGain;
    this.tireFlexFilter = tireFlexFilter;
    this.tireFlexGain = tireFlexGain;
    this.scrubFilter = scrubFilter;
    this.scrubGain = scrubGain;
    this.windFilter = windFilter;
    this.windGain = windGain;
    this.gravelFilter = gravelFilter;
    this.gravelGain = gravelGain;
    this.scrapeFilter = scrapeFilter;
    this.scrapeGain = scrapeGain;
  }

  private attachTunnelEcho(ctx: AudioContext, sourceNode: AudioNode, now: number): void {
    if (!this.masterGain || this.tunnelDelay) return;
    const delay = ctx.createDelay(0.25);
    delay.delayTime.setValueAtTime(0.068, now);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1950, now);

    const feedback = ctx.createGain();
    feedback.gain.setValueAtTime(0.0001, now);

    const wet = ctx.createGain();
    wet.gain.setValueAtTime(0.0001, now);

    sourceNode.connect(delay);
    delay.connect(filter);
    filter.connect(feedback);
    feedback.connect(delay);
    filter.connect(wet);
    wet.connect(this.masterGain);
    this.trackGraphNodes(delay, filter, feedback, wet);

    this.tunnelDelay = delay;
    this.tunnelWetGain = wet;
    this.tunnelFeedbackGain = feedback;
  }

  /** Smoothly blends motorway tunnel slapback exhaust reverb (0 = open air, 1 = inside tunnel) */
  public setTunnelEcho(amount: number): void {
    if (!this.ctx || !this.isStarted || !this.tunnelWetGain || !this.tunnelFeedbackGain) return;
    const safeAmt = Number.isFinite(amount) ? amount : 0;
    const clamped = Math.max(0, Math.min(1, safeAmt));
    const now = this.ctx.currentTime;
    this.tunnelWetGain.gain.setTargetAtTime(0.0001 + clamped * 0.34, now, 0.14);
    this.tunnelFeedbackGain.gain.setTargetAtTime(0.0001 + clamped * 0.44, now, 0.14);
  }

  /** Speed-scaled tire roll, 120+ km/h aero wind, two-stage slip-angle tire scrub/screech, gravel & barrier scrape */
  public updateRoadDynamics(
    speedKmh: number,
    lateralG: number,
    isWet: boolean,
    barrierScrape: number,
    tireSlipRatio = 0,
    driftIntensity = 0,
    surfaceType: 'asphalt' | 'wet' | 'snow' | 'gravel' = isWet ? 'wet' : 'asphalt',
    slipAngleDeg = 0,
  ): void {
    if (
      !this.ctx ||
      !this.isStarted ||
      !this.roadFilter ||
      !this.roadGain ||
      !this.scrubFilter ||
      !this.scrubGain
    ) {
      return;
    }
    const now = this.ctx.currentTime;
    const mix = computeRoadAudioMix(
      speedKmh,
      lateralG,
      isWet,
      barrierScrape,
      tireSlipRatio,
      driftIntensity,
      surfaceType,
      slipAngleDeg,
    );

    const fx = this.mixEffects;
    this.roadFilter.frequency.setTargetAtTime(mix.roadRollHz, now, 0.06);
    this.roadGain.gain.setTargetAtTime(0.0001 + mix.roadRollGain * fx, now, 0.065);
    if (this.tireFlexFilter && this.tireFlexGain) {
      this.tireFlexFilter.frequency.setTargetAtTime(mix.tireScrubHz, now, 0.05);
      this.tireFlexGain.gain.setTargetAtTime(0.0001 + mix.tireScrubGain * fx, now, 0.055);
    }
    this.scrubFilter.frequency.setTargetAtTime(mix.tireScreechHz, now, 0.045);
    this.scrubGain.gain.setTargetAtTime(0.0001 + mix.tireScreechGain * fx, now, 0.05);

    if (this.windFilter && this.windGain) {
      this.windFilter.frequency.setTargetAtTime(mix.windHz, now, 0.08);
      this.windGain.gain.setTargetAtTime(0.0001 + mix.windGain * fx, now, 0.08);
    }
    if (this.gravelFilter && this.gravelGain) {
      this.gravelFilter.frequency.setTargetAtTime(mix.gravelHz, now, 0.05);
      this.gravelGain.gain.setTargetAtTime(0.0001 + mix.gravelGain * fx, now, 0.05);
    }
    if (this.scrapeFilter && this.scrapeGain) {
      this.scrapeFilter.frequency.setTargetAtTime(mix.scrapeHz, now, 0.035);
      this.scrapeGain.gain.setTargetAtTime(0.0001 + mix.scrapeGain * fx, now, 0.035);
    }
  }

  /**
   * Authentic FH5 Downshift Rev-Match Throttle Blip + Exhaust Pop & Crackle:
   * - Instant intake/firing-order rev-match flare matching the active engine layout
   * - Followed tightly by 2–3 aggressive exhaust overrun pops/crackles + flame sync
   */
  public playDownshiftRevMatch(rpm: number, intensity = 1.0): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.isStarted) return;
    const now = ctx.currentTime;
    if (now - this.lastRevMatchTime < 0.14) return;
    this.lastRevMatchTime = now;

    const safeRpm = Number.isFinite(rpm) ? Math.max(IDLE_RPM, rpm) : 3200;
    const safeInt = Number.isFinite(intensity) ? intensity : 1.0;
    const clampedInt = Math.max(0.5, Math.min(1.6, safeInt));
    const varexBoost = this.varexOpen ? 1.32 : 1.0;
    const stageBoost =
      this.tuningStage === 'stage3'
        ? 1.45
        : this.tuningStage === 'stage2'
          ? 1.25
          : this.tuningStage === 'stage1'
            ? 1.12
            : 1.0;

    // 1. Crisp Rev-Match Throttle Blip (reuses pooled bandpass filter + auto-disconnects on end!)
    this.ensurePooledFxNodes(ctx);
    const baseHz = Math.max(
      48,
      computeEngineFiringFrequency(Math.max(1800, safeRpm * 0.85), this.layout, this.redlineRpm),
    );
    const peakHz = Math.min(920, baseHz * 1.42);
    const blipOsc = ctx.createOscillator();
    const blipGain = ctx.createGain();
    blipOsc.type = 'sawtooth';
    blipOsc.frequency.setValueAtTime(baseHz, now);
    blipOsc.frequency.exponentialRampToValueAtTime(peakHz, now + 0.058);
    blipOsc.frequency.exponentialRampToValueAtTime(baseHz * 1.08, now + 0.165);

    if (this.fxBlipFilter) {
      this.fxBlipFilter.frequency.setValueAtTime(Math.min(2600, peakHz * 2.8), now);
    }

    const blipAmp = Math.min(0.24, 0.13 * clampedInt * varexBoost * this.mixEngine);
    blipGain.gain.setValueAtTime(0.0001, now);
    blipGain.gain.linearRampToValueAtTime(Math.max(0.0002, blipAmp), now + 0.028);
    blipGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.175);

    blipOsc.connect(blipGain).connect(this.fxBlipFilter ?? this.masterGain);
    this.bindOneShotCleanup(blipOsc, blipGain);
    blipOsc.start(now);
    blipOsc.stop(now + 0.185);

    // If E60 real sample graph is active, momentarily snap tone filter open for authentic S85 throttle-blip bark!
    if (this.sampleToneFilter && this.sampleBusGain) {
      this.sampleToneFilter.frequency.setTargetAtTime(14500, now, 0.015);
      this.sampleBusGain.gain.setTargetAtTime(
        Math.min(1.55, 1.12 * varexBoost),
        now,
        0.018,
      );
    }

    // 2. Crisp mechanical downshift clunk
    this.playGearShift(false, false);

    // 3. Staggered Exhaust Pop & Crackle burst (2–3 crisp bangs synchronized with flame intensity)
    const crackleAgg = clampedInt * varexBoost * stageBoost;
    this.lastFlameTimestampMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.scheduleExhaustCrackle(now + 0.055, crackleAgg * 1.15);
    this.scheduleExhaustCrackle(now + 0.125, crackleAgg * 0.92);
    if (this.varexOpen || this.tuningStage !== 'stock') {
      this.scheduleExhaustCrackle(now + 0.195, crackleAgg * 0.72);
    }
  }

  private scheduleExhaustCrackle(startTime: number, aggression: number): void {
    if (!this.ctx || !this.masterGain) return;
    const safeStart = Number.isFinite(startTime) ? Math.max(this.ctx.currentTime, startTime) : this.ctx.currentTime;
    const safeAgg = Number.isFinite(aggression) ? Math.max(0.1, Math.min(3.0, aggression)) : 1.0;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(165 + Math.random() * 95, safeStart);
    osc.frequency.exponentialRampToValueAtTime(36, safeStart + 0.068);

    const peak = Math.max(0.0002, Math.min(0.4, 0.22 * safeAgg) * this.mixExhaust);
    gain.gain.setValueAtTime(0.0001, safeStart);
    gain.gain.linearRampToValueAtTime(peak, safeStart + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0008, safeStart + 0.075);

    osc.connect(gain).connect(this.masterGain);
    this.bindOneShotCleanup(osc, gain);
    osc.start(safeStart);
    osc.stop(safeStart + 0.082);
  }

  /** Mechanical transmission shift thump / DCT bark synced directly to gearbox transitions */
  public playGearShift(isUpshift: boolean, isManual: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.isStarted) return;
    const now = ctx.currentTime;
    if (now - this.lastShiftSoundTime < 0.12) return;
    this.lastShiftSoundTime = now;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isUpshift ? 132 : 168, now);
    osc.frequency.exponentialRampToValueAtTime(isUpshift ? 44 : 62, now + 0.075);

    const amp = (isManual ? 0.17 : 0.115) * (this.varexOpen ? 1.25 : 1.0);
    gain.gain.setValueAtTime(amp, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    osc.connect(gain).connect(this.masterGain);
    this.bindOneShotCleanup(osc, gain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  /** Tactile non-fatal guardrail / rock-wall bounce thud proportional to lateral impact velocity */
  public playBarrierBump(impactVelMps: number): void {
    if (!Number.isFinite(impactVelMps) || impactVelMps <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    if (now - this.lastBumpSoundTime < 0.22) return;
    this.lastBumpSoundTime = now;

    const strength = Math.max(0.18, Math.min(1.0, (impactVelMps - 1.2) / 6.5));
    const thud = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(112 + strength * 40, now);
    thud.frequency.exponentialRampToValueAtTime(34, now + 0.16);
    thudGain.gain.setValueAtTime(0.28 * strength, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    thud.connect(thudGain).connect(this.masterGain);
    this.bindOneShotCleanup(thud, thudGain);
    thud.start(now);
    thud.stop(now + 0.19);
  }

  public start(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.isStarted) return;

    const now = ctx.currentTime;

    // If user loaded a real recorded E60 M5 V10 audio sample, play it with dynamic RPM pitch!
    if (this.customBuffer) {
      const source = ctx.createBufferSource();
      source.buffer = this.customBuffer;
      source.loop = true;
      source.playbackRate.setValueAtTime(0.82, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.85, now + 0.25);

      source.connect(gain).connect(this.masterGain);
      this.trackGraphNodes(gain);
      source.start(now);

      this.customSource = source;
      this.customGain = gain;
      this.startRoadDynamicsAudio(ctx, now);
      this.attachTunnelEcho(ctx, gain, now);
      this.isStarted = true;
      return;
    }

    // For BMW E60 M5 (S85B50 V10): use the pure 12-band studio S85B50 bank + real E60 idle + real starter!
    if (this.activeCarId === 'e60-m5') {
      if (this.e60BankBuffers && this.e60BankBuffers.size === E60_SAMPLE_BANDS.length && this.startRealE60SampleGraph(ctx, now, true)) {
        return;
      }
      const startTimeSec = now;
      // Decode studio S85 WAV bank asynchronously while playing instant fallback; hot-swap cleanly!
      void this.ensureRealE60BankDecoded(ctx).then((ok) => {
        if (ok && this.isStarted && this.activeCarId === 'e60-m5' && !this.customBuffer && !this.e60BankNodes) {
          this.stop();
          const curCtx = this.ensureContext();
          if (curCtx) {
            const elapsed = curCtx.currentTime - startTimeSec;
            this.startRealE60SampleGraph(curCtx, curCtx.currentTime, elapsed < 1.2);
          }
        }
      });
    }

    const profile = ENGINE_PROFILES[this.layout];
    const idleFreq = Math.max(24, computeEngineFiringFrequency(IDLE_RPM, this.layout, this.redlineRpm));

    const engineGain = ctx.createGain();
    engineGain.gain.setValueAtTime(0.001, now);
    engineGain.gain.exponentialRampToValueAtTime(0.32, now + 0.35);

    const shaper = ctx.createWaveShaper();
    shaper.curve = createSaturationCurve(profile.saturation);
    shaper.oversample = '2x';

    const exhaustFilter = ctx.createBiquadFilter();
    exhaustFilter.type = 'lowpass';
    exhaustFilter.frequency.setValueAtTime(profile.baseCutoff, now);
    exhaustFilter.Q.setValueAtTime(2.6, now);

    // Primary firing sawtooth (Bank A: 5th order on S85 V10)
    const oscPrimary = ctx.createOscillator();
    oscPrimary.type = 'sawtooth';
    oscPrimary.frequency.setValueAtTime(idleFreq, now);

    // Dual-Bank detuned twin oscillator (authentic 90° V10/V8/V12 twin-bank X-pipe harmonic beating!)
    const isV10 = this.layout === 'v10';
    const oscBankB = ctx.createOscillator();
    oscBankB.type = 'sawtooth';
    oscBankB.frequency.setValueAtTime(idleFreq * (isV10 ? 1.0065 : 1.003), now);
    const bankBGain = ctx.createGain();
    bankBGain.gain.value = isV10 ? 0.68 : 0.34;

    // Sub-octave exhaust bass (2.5th order deep S85 V10 growl!)
    const oscSub = ctx.createOscillator();
    oscSub.type = 'sawtooth';
    oscSub.frequency.setValueAtTime(idleFreq * 0.5, now);
    const subGain = ctx.createGain();
    subGain.gain.value = isV10 ? 0.64 : 0.58;

    // Signature harmonic (7.5th order dry metallic trumpet rasp on S85 V10!)
    const oscHarmonic = ctx.createOscillator();
    oscHarmonic.type = isV10 ? 'sawtooth' : 'triangle';
    oscHarmonic.frequency.setValueAtTime(idleFreq * profile.harmonicRatio, now);
    const harmonicGain = ctx.createGain();
    harmonicGain.gain.value = isV10 ? 0.44 : 0.36;

    // High-RPM top-end F1 scream (10th order shriek on S85 V10!)
    const oscHowl = ctx.createOscillator();
    oscHowl.type = isV10 ? 'triangle' : 'sine';
    oscHowl.frequency.setValueAtTime(idleFreq * profile.howlRatio, now);
    const howlGain = ctx.createGain();
    howlGain.gain.value = 0.04;

    // Optional Twin-Turbo spool whistle (S55 / B58 / S63)
    const oscTurbo = ctx.createOscillator();
    oscTurbo.type = 'sine';
    oscTurbo.frequency.setValueAtTime(1450, now);
    const turboGain = ctx.createGain();
    turboGain.gain.value = 0.0001;

    // Cached white-noise buffer (allocated ONCE per AudioContext -> zero 96k-sample stall on car switch!)
    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = this.ensureNoiseBuffer(ctx);
    noiseSource.loop = true;

    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.value = 420;
    noiseFilter.Q.value = 0.9;

    const noiseGain = ctx.createGain();
    noiseGain.gain.value = 0.05;

    // Parallel Acoustic Resonators for authentic S85 5.0L V10 Eisenmann X-Pipe Rasp + F1 Shriek + 10-ITB Intake!
    const raspFilter = ctx.createBiquadFilter();
    raspFilter.type = 'bandpass';
    raspFilter.frequency.setValueAtTime(isV10 ? 780 : 620, now);
    raspFilter.Q.setValueAtTime(isV10 ? 3.2 : 2.0, now);
    const raspGain = ctx.createGain();
    raspGain.gain.setValueAtTime(isV10 ? 0.14 : 0.04, now);

    const screamFilter = ctx.createBiquadFilter();
    screamFilter.type = 'bandpass';
    screamFilter.frequency.setValueAtTime(isV10 ? 2150 : 1850, now);
    screamFilter.Q.setValueAtTime(isV10 ? 2.6 : 1.8, now);
    const screamGain = ctx.createGain();
    screamGain.gain.setValueAtTime(0.0001, now);

    // 10 Individual Throttle Bodies (ITB) carbon plenum induction roar (opens immediately under throttle!)
    const itbFilter = ctx.createBiquadFilter();
    itbFilter.type = 'bandpass';
    itbFilter.frequency.setValueAtTime(720, now);
    itbFilter.Q.setValueAtTime(1.65, now);
    const itbGain = ctx.createGain();
    itbGain.gain.setValueAtTime(0.0001, now);

    oscPrimary.connect(shaper);
    oscBankB.connect(bankBGain).connect(shaper);
    oscSub.connect(subGain).connect(shaper);
    oscHarmonic.connect(harmonicGain).connect(shaper);
    oscHowl.connect(howlGain).connect(shaper);
    noiseSource.connect(noiseFilter).connect(noiseGain).connect(shaper);

    // 3-Formant Exhaust Routing (Low Bass Body + Mid Metallic X-Pipe Rasp + High F1 Wail)
    shaper.connect(exhaustFilter);
    exhaustFilter.connect(engineGain);
    shaper.connect(raspFilter).connect(raspGain).connect(engineGain);
    shaper.connect(screamFilter).connect(screamGain).connect(engineGain);
    noiseSource.connect(itbFilter).connect(itbGain).connect(engineGain);
    oscTurbo.connect(turboGain).connect(engineGain);
    engineGain.connect(this.masterGain);
    this.trackGraphNodes(
      bankBGain,
      subGain,
      harmonicGain,
      howlGain,
      turboGain,
      noiseFilter,
      noiseGain,
      shaper,
      exhaustFilter,
      raspFilter,
      raspGain,
      screamFilter,
      screamGain,
      itbFilter,
      itbGain,
      engineGain,
    );

    oscPrimary.start(now);
    oscBankB.start(now);
    oscSub.start(now);
    oscHarmonic.start(now);
    oscHowl.start(now);
    oscTurbo.start(now);
    noiseSource.start(now);

    // Authentic S85 V10 cold-start ignition flare bark!
    const barkFreq = computeEngineFiringFrequency(isV10 ? 2450 : 2150, this.layout, this.redlineRpm);
    oscPrimary.frequency.setValueAtTime(Math.max(22, idleFreq * 0.65), now);
    oscPrimary.frequency.linearRampToValueAtTime(barkFreq, now + 0.26);
    oscPrimary.frequency.exponentialRampToValueAtTime(idleFreq, now + 0.92);
    oscBankB.frequency.setValueAtTime(Math.max(22, idleFreq * 0.655), now);
    oscBankB.frequency.linearRampToValueAtTime(barkFreq * 1.0065, now + 0.26);
    oscBankB.frequency.exponentialRampToValueAtTime(idleFreq * 1.0065, now + 0.92);

    this.engineGain = engineGain;
    this.oscPrimary = oscPrimary;
    this.oscBankB = oscBankB;
    this.oscSub = oscSub;
    this.oscHarmonic = oscHarmonic;
    this.oscHowl = oscHowl;
    this.oscTurbo = oscTurbo;
    this.noiseSource = noiseSource;
    this.turboGain = turboGain;
    this.noiseGain = noiseGain;
    this.exhaustFilter = exhaustFilter;
    this.raspFilter = raspFilter;
    this.raspGain = raspGain;
    this.screamFilter = screamFilter;
    this.screamGain = screamGain;
    this.itbFilter = itbFilter;
    this.itbGain = itbGain;
    this.howlGain = howlGain;
    this.startRoadDynamicsAudio(ctx, now);
    this.attachTunnelEcho(ctx, engineGain, now);
    this.prevRpm = IDLE_RPM;
    this.isStarted = true;
  }

  public update(rpm: number, revving: boolean): void {
    if (!this.ctx || !this.isStarted) return;
    rpm = Number.isFinite(rpm) ? Math.max(0, rpm) : IDLE_RPM;

    const norm = Math.min(1, Math.max(0, (rpm - IDLE_RPM) / Math.max(1000, this.redlineRpm - IDLE_RPM)));
    const varexMult = this.varexOpen ? 1.32 : 1.0;
    const stagePopMult =
      this.tuningStage === 'stage3'
        ? 1.95
        : this.tuningStage === 'stage2'
          ? 1.5
          : this.tuningStage === 'stage1'
            ? 1.2
            : 1.0;

    if (this.customSource && this.customGain) {
      const now = this.ctx.currentTime;
      const targetRate = 0.8 + norm * 0.95;
      this.customSource.playbackRate.setTargetAtTime(targetRate, now, 0.05);
      this.customGain.gain.setTargetAtTime(
        Math.min(1.15, (0.65 + norm * 0.35 + (revving ? 0.1 : 0)) * varexMult),
        now,
        0.05,
      );
      return;
    }

    // Pure 12-Band Studio BMW E60 M5 S85B50 V10 Engine + Authentic Real Idle + Clean Throttle Filter + Rev Limiter!
    if (
      this.e60BankNodes &&
      this.e60MainBusGain &&
      this.sampleToneFilter &&
      this.sampleBusGain
    ) {
      const now = this.ctx.currentTime;

      // 1. Update octave-symmetric equal-power 12-band S85B50 bank (zero GC allocations per frame!)
      const mix = computeSampleBandMix(rpm, E60_SAMPLE_BANDS, this.e60MixScratch);
      for (let i = 0; i < this.e60BankNodes.length; i++) {
        const entry = this.e60BankNodes[i];
        const m = mix[i];
        if (!m) continue;
        entry.source.playbackRate.setTargetAtTime(m.playbackRate, now, 0.02);
        entry.gain.gain.setTargetAtTime(Math.max(0.0001, m.gain), now, 0.024);
      }

      // 2. Smooth blend between real recorded E60 idle (calm off-throttle <1,200 RPM) and 12-band S85B50!
      //    Pressing throttle snaps IMMEDIATELY to 100% 12-band S85B50 -> instant punchy low-RPM response!
      const targetLoad = revving ? 1.0 : 0.0;
      this.throttleLoad += (targetLoad - this.throttleLoad) * (revving ? 0.36 : 0.16);
      if (this.e60IdleSource && this.e60IdleBusGain) {
        const idleRate = Math.max(0.84, Math.min(1.38, rpm / 960));
        this.e60IdleSource.playbackRate.setTargetAtTime(idleRate, now, 0.028);
        const rpmIdleZone = Math.max(0, Math.min(1, (1280 - rpm) / 380));
        const idlePresence = rpmIdleZone * (1 - this.throttleLoad);
        const theta = idlePresence * Math.PI * 0.5;
        this.e60IdleBusGain.gain.setTargetAtTime(Math.max(0.0001, Math.sin(theta)), now, 0.024);
        this.e60MainBusGain.gain.setTargetAtTime(Math.max(0.0001, Math.cos(theta)), now, 0.024);
      } else {
        this.e60MainBusGain.gain.setTargetAtTime(1.0, now, 0.024);
      }

      // 3. Warm low-end exhaust body ONLY below 3,800 RPM on gas (leaves 4,000..8,250 RPM 100% pure F1 V10!)
      const lowZone = Math.max(0, Math.min(1, (3800 - rpm) / 2950));
      const lowSmooth = lowZone * lowZone * (3 - 2 * lowZone);
      if (this.sampleBassShelf) {
        const bassDb =
          (revving ? 0.8 + lowSmooth * 3.0 : 0.4 + lowSmooth * 0.8) + (this.varexOpen ? 1.4 : 0);
        this.sampleBassShelf.frequency.setTargetAtTime(170 + lowSmooth * 40, now, 0.045);
        this.sampleBassShelf.gain.setTargetAtTime(bassDb, now, 0.04);
      }

      // 4. Natural throttle-valve lowpass: wide open on gas (pure S85!), muffled engine-braking off gas!
      const stageBright =
        this.tuningStage === 'stage3'
          ? 1800
          : this.tuningStage === 'stage2'
            ? 1100
            : this.tuningStage === 'stage1'
              ? 600
              : 0;
      const baseCutoff = revving ? 13500 + norm * 2400 : 2100 + norm * 2400;
      const targetCutoff = Math.min(15800, baseCutoff + (this.varexOpen ? 1800 : 0) + stageBright);
      this.sampleToneFilter.frequency.setTargetAtTime(targetCutoff, now, revving ? 0.025 : 0.065);
      this.sampleToneFilter.Q.setTargetAtTime(this.varexOpen && revving ? 0.95 : 0.7, now, 0.05);

      // 5. Monotonic Loudness + Authentic BMW M 8,250 RPM Hard Fuel-Cut Rev Limiter ("BAP-BAP-BAP!")
      const engineMixScale = this.mixEngine > 0.01 ? 0.25 + 0.75 * this.mixEngine : 0.0001;
      let targetBusGain = computeE60BusGain(rpm, this.redlineRpm, revving, this.varexOpen) * engineMixScale;
      const hittingLimiter = revving && rpm >= this.redlineRpm - 95;
      if (hittingLimiter) {
        const pulse = Math.sin(now * Math.PI * 2 * 14.5) > -0.15 ? 1.0 : 0.36;
        targetBusGain *= pulse;
        if (pulse < 0.5 && now - this.lastLimiterPopTime > 0.13) {
          this.lastLimiterPopTime = now;
          this.lastFlameTimestampMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
          this.triggerExhaustPop((this.varexOpen ? 1.4 : 0.9) * stagePopMult);
        }
      }
      this.sampleBusGain.gain.setTargetAtTime(
        Math.max(0.0001, targetBusGain),
        now,
        hittingLimiter ? 0.008 : revving ? 0.025 : 0.065,
      );

      // 6. Authentic Overrun Exhaust Crackles & Burbles on Lift-Off!
      const isFalling = this.prevRpm - rpm > 12;
      this.prevRpm = rpm;
      const totalPopAgg = stagePopMult * (this.varexOpen ? 1.85 : 1.0);
      const popGap = Math.max(0.065, (0.18 + Math.random() * 0.2) / totalPopAgg);
      const popMinRpm = this.varexOpen || this.tuningStage !== 'stock' ? 2150 : 2650;
      if (!revving && isFalling && rpm > popMinRpm && now - this.lastPopTime > popGap) {
        this.lastFlameTimestampMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
        this.triggerExhaustPop(totalPopAgg);
        this.lastPopTime = now;
      }
      return;
    }

    if (!this.oscPrimary || !this.oscSub || !this.oscHarmonic || !this.oscHowl) {
      return;
    }

    const profile = ENGINE_PROFILES[this.layout];
    const isV10 = this.layout === 'v10';
    const now = this.ctx.currentTime;
    const baseFreq = Math.max(24, computeEngineFiringFrequency(rpm, this.layout, this.redlineRpm));

    this.oscPrimary.frequency.setTargetAtTime(baseFreq, now, 0.032);
    if (this.oscBankB) {
      this.oscBankB.frequency.setTargetAtTime(baseFreq * (isV10 ? 1.0065 : 1.003), now, 0.032);
    }
    this.oscSub.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.032);
    this.oscHarmonic.frequency.setTargetAtTime(baseFreq * profile.harmonicRatio, now, 0.032);
    this.oscHowl.frequency.setTargetAtTime(baseFreq * profile.howlRatio, now, 0.032);

    if (this.oscTurbo && this.turboGain) {
      if (profile.turboWhistle || this.hasTurboBov) {
        const stageWhistle = this.tuningStage === 'stage3' ? 1.45 : this.tuningStage === 'stage2' ? 1.2 : 1.0;
        const whistleHz = 1400 + norm * 3600 + (revving ? 720 : 0);
        const whistleVol = (revving ? 0.014 + norm * 0.048 : 0.002 + norm * 0.014) * stageWhistle;
        this.oscTurbo.frequency.setTargetAtTime(whistleHz, now, 0.065);
        this.turboGain.gain.setTargetAtTime(Math.min(0.09, whistleVol), now, 0.075);
      } else {
        this.turboGain.gain.setTargetAtTime(0.0001, now, 0.05);
      }
    }

    if (this.exhaustFilter) {
      const varexCutoffBoost = this.varexOpen ? 980 : 0;
      const stageCutoffBoost = this.tuningStage === 'stock' ? 0 : 320;
      const cutoff = profile.baseCutoff + varexCutoffBoost + stageCutoffBoost + norm * (isV10 ? 2100 : 2500) + (revving ? 480 : 0);
      this.exhaustFilter.frequency.setTargetAtTime(cutoff, now, 0.04);
      this.exhaustFilter.Q.setTargetAtTime(this.varexOpen ? 3.8 : 2.6, now, 0.06);
    }

    // Dynamic S85 V10 Metallic X-Pipe Rasp + F1 Top-End Scream + 10-ITB Carbon Induction Formants!
    if (this.raspFilter && this.raspGain) {
      const raspHz = (isV10 ? 720 : 580) + norm * (isV10 ? 920 : 620) + (revving ? 140 : 0);
      const raspAmt =
        (isV10 ? 0.14 + Math.pow(norm, 1.15) * 0.44 : 0.04 + norm * 0.14) *
        (revving ? 1.25 : 0.72) *
        (this.varexOpen ? 1.42 : 1.0);
      this.raspFilter.frequency.setTargetAtTime(raspHz, now, 0.04);
      this.raspGain.gain.setTargetAtTime(Math.min(0.68, raspAmt), now, 0.045);
    }
    if (this.screamFilter && this.screamGain) {
      const highRpmKick = Math.max(0, (norm - 0.36) / 0.64);
      const screamHz = (isV10 ? 1900 : 1650) + highRpmKick * (isV10 ? 2150 : 1400);
      const screamAmt =
        (isV10 ? Math.pow(highRpmKick, 1.5) * 0.46 : Math.pow(highRpmKick, 1.8) * 0.14) *
        (this.varexOpen ? 1.35 : 1.0);
      this.screamFilter.frequency.setTargetAtTime(screamHz, now, 0.045);
      this.screamGain.gain.setTargetAtTime(Math.max(0.0001, Math.min(0.55, screamAmt)), now, 0.05);
    }
    if (this.itbFilter && this.itbGain) {
      const itbHz = 680 + norm * 1680;
      const itbAmt = revving
        ? (isV10 ? 0.06 + norm * 0.16 : 0.025 + norm * 0.07) * (this.varexOpen ? 1.2 : 1.0)
        : 0.0001;
      this.itbFilter.frequency.setTargetAtTime(itbHz, now, 0.04);
      this.itbGain.gain.setTargetAtTime(itbAmt, now, 0.045);
    }

    if (this.howlGain) {
      const howlAmt = (0.04 + Math.pow(norm, isV10 ? 1.45 : 1.8) * (isV10 ? 0.46 : 0.34)) * (this.varexOpen ? 1.28 : 1.0);
      this.howlGain.gain.setTargetAtTime(howlAmt, now, 0.05);
    }

    if (this.noiseGain) {
      const noiseAmt = (0.04 + norm * 0.16 + (revving ? 0.05 : 0)) * (this.varexOpen ? 1.55 : 1.0);
      this.noiseGain.gain.setTargetAtTime(Math.min(0.45, noiseAmt), now, 0.045);
    }

    if (this.engineGain) {
      const gainAmt = (0.24 + norm * 0.24 + (revving ? 0.06 : 0)) * varexMult * (0.25 + 0.75 * this.mixEngine);
      this.engineGain.gain.setTargetAtTime(Math.max(0.0001, Math.min(0.72, gainAmt * (this.mixEngine > 0.01 ? 1 : 0.001))), now, 0.05);
    }

    // Overrun exhaust pop/crackle ONLY when lifting throttle and RPM is actively dropping!
    const isFalling = this.prevRpm - rpm > 12;
    this.prevRpm = rpm;
    const totalPopAgg = profile.popAggression * stagePopMult * (this.varexOpen ? 1.85 : 1.0);
    const popGap = Math.max(0.065, (0.18 + Math.random() * 0.2) / totalPopAgg);
    const popMinRpm = this.varexOpen || this.tuningStage !== 'stock' ? 2150 : 2650;
    if (!revving && isFalling && rpm > popMinRpm && now - this.lastPopTime > popGap) {
      this.lastFlameTimestampMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      this.triggerExhaustPop(totalPopAgg);
      this.lastPopTime = now;
    }
  }

  private triggerExhaustPop(aggression = 1.0): void {
    if (!this.ctx || !this.masterGain) return;
    const safeAgg = Number.isFinite(aggression) ? Math.max(0.1, Math.min(3.0, aggression)) : 1.0;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(155 + Math.random() * 85, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.07);

    gain.gain.setValueAtTime(Math.max(0.0002, Math.min(0.38, 0.24 * safeAgg) * this.mixExhaust), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

    osc.connect(gain).connect(this.masterGain);
    this.bindOneShotCleanup(osc, gain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  public playSignalClick(high: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(high ? 1150 : 840, now);
    gain.gain.setValueAtTime(0.04, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.025);

    osc.connect(gain).connect(this.masterGain);
    this.bindOneShotCleanup(osc, gain);
    osc.start(now);
    osc.stop(now + 0.03);
  }

  /** Synthesized metallic impact crunch + low sub-bass thud on highway collision */
  public playCrashImpact(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    this.ensurePooledFxNodes(ctx);

    // 1. Sub-bass impact punch
    const thud = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(125, now);
    thud.frequency.exponentialRampToValueAtTime(26, now + 0.34);
    thudGain.gain.setValueAtTime(0.7, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    thud.connect(thudGain).connect(this.masterGain);
    this.bindOneShotCleanup(thud, thudGain);
    thud.start(now);
    thud.stop(now + 0.4);

    // 2. Filtered metallic crunch burst (cached buffer + pooled bandpass filter -> zero graph leak!)
    if (!this.cachedCrashBuffer || this.cachedCrashBuffer.sampleRate !== ctx.sampleRate) {
      const len = Math.floor(ctx.sampleRate * 0.48);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.7);
      }
      this.cachedCrashBuffer = buf;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = this.cachedCrashBuffer;

    if (this.fxCrashFilter) {
      this.fxCrashFilter.frequency.setValueAtTime(1100, now);
      this.fxCrashFilter.frequency.exponentialRampToValueAtTime(240, now + 0.45);
    }

    const crunchGain = ctx.createGain();
    crunchGain.gain.setValueAtTime(0.65, now);
    crunchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);

    noise.connect(crunchGain).connect(this.fxCrashFilter ?? this.masterGain);
    this.bindOneShotCleanup(noise, crunchGain);
    noise.start(now);
    noise.stop(now + 0.49);
  }

  public setVolume(vol: number): void {
    if (!Number.isFinite(vol)) return;
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.04);
    }
  }

  public stop(): void {
    if (!this.ctx || !this.isStarted) return;
    const now = this.ctx.currentTime;
    if (this.roadGain) {
      this.roadGain.gain.setTargetAtTime(0.0001, now, 0.05);
    }
    if (this.tireFlexGain) {
      this.tireFlexGain.gain.setTargetAtTime(0.0001, now, 0.05);
    }
    if (this.scrubGain) {
      this.scrubGain.gain.setTargetAtTime(0.0001, now, 0.05);
    }
    if (this.windGain) {
      this.windGain.gain.setTargetAtTime(0.0001, now, 0.05);
    }
    if (this.gravelGain) {
      this.gravelGain.gain.setTargetAtTime(0.0001, now, 0.05);
    }
    if (this.scrapeGain) {
      this.scrapeGain.gain.setTargetAtTime(0.0001, now, 0.05);
    }
    if (this.tunnelWetGain) {
      this.tunnelWetGain.gain.setTargetAtTime(0.0001, now, 0.05);
    }
    if (this.tunnelFeedbackGain) {
      this.tunnelFeedbackGain.gain.setTargetAtTime(0.0001, now, 0.05);
    }
    const roadSrc = this.roadSource;
    this.roadSource = null;
    this.roadFilter = null;
    this.roadGain = null;
    this.tireFlexFilter = null;
    this.tireFlexGain = null;
    this.scrubFilter = null;
    this.scrubGain = null;
    this.windFilter = null;
    this.windGain = null;
    this.gravelFilter = null;
    this.gravelGain = null;
    this.scrapeFilter = null;
    this.scrapeGain = null;
    this.tunnelDelay = null;
    this.tunnelWetGain = null;
    this.tunnelFeedbackGain = null;

    const graphNodesToRelease = this.activeGraphNodes;
    this.activeGraphNodes = [];

    if (this.customSource && this.customGain) {
      this.customGain.gain.setTargetAtTime(0.0001, now, 0.06);
      const src = this.customSource;
      this.scheduleStopCleanup([src, roadSrc], graphNodesToRelease, 140);
      this.customSource = null;
      this.customGain = null;
      this.isStarted = false;
      return;
    }

    if (this.e60BankNodes && this.sampleBusGain) {
      this.sampleBusGain.gain.setTargetAtTime(0.0001, now, 0.06);
      const activeToStop: Array<AudioScheduledSourceNode | null> = [
        ...this.e60BankNodes.map((n) => n.source),
        this.e60IdleSource,
        this.e60StartSource,
        roadSrc,
      ];
      this.scheduleStopCleanup(activeToStop, graphNodesToRelease, 160);
      this.e60BankNodes = null;
      this.e60IdleSource = null;
      this.e60MainBusGain = null;
      this.e60IdleBusGain = null;
      this.e60StartSource = null;
      this.sampleToneFilter = null;
      this.sampleBassShelf = null;
      this.sampleBusGain = null;
      this.throttleLoad = 0;
      this.lastLimiterPopTime = 0;
      this.prevRpm = IDLE_RPM;
      this.isStarted = false;
      return;
    }

    if (this.engineGain) {
      this.engineGain.gain.setTargetAtTime(0.0001, now, 0.08);
    }
    const nodes: Array<AudioScheduledSourceNode | null> = [
      this.oscPrimary,
      this.oscBankB,
      this.oscSub,
      this.oscHarmonic,
      this.oscHowl,
      this.oscTurbo,
      this.noiseSource,
      roadSrc,
    ];
    this.scheduleStopCleanup(nodes, graphNodesToRelease, 180);

    this.oscPrimary = null;
    this.oscBankB = null;
    this.oscSub = null;
    this.oscHarmonic = null;
    this.oscHowl = null;
    this.oscTurbo = null;
    this.noiseSource = null;
    this.turboGain = null;
    this.engineGain = null;
    this.noiseGain = null;
    this.exhaustFilter = null;
    this.raspFilter = null;
    this.raspGain = null;
    this.screamFilter = null;
    this.screamGain = null;
    this.itbFilter = null;
    this.itbGain = null;
    this.howlGain = null;
    this.prevRpm = IDLE_RPM;
    this.isStarted = false;
  }

  public dispose(): void {
    this.stop();
    for (const timer of this.pendingStopTimers) {
      clearTimeout(timer);
    }
    this.pendingStopTimers.clear();
    for (const node of this.activeGraphNodes) {
      try {
        node.disconnect();
      } catch {
        // already disconnected
      }
    }
    this.activeGraphNodes = [];
    for (const fx of [
      this.fxHornFilter,
      this.fxSnapFilter,
      this.fxCrashFilter,
      this.fxBlipFilter,
      this.fxBovFilter,
      this.masterGain,
      this.masterLimiter,
    ]) {
      try {
        fx?.disconnect();
      } catch {
        // already disconnected
      }
    }
    this.fxHornFilter = null;
    this.fxSnapFilter = null;
    this.fxCrashFilter = null;
    this.fxBlipFilter = null;
    this.fxBovFilter = null;
    this.masterGain = null;
    this.masterLimiter = null;
    this.cachedNoiseBuffer = null;
    this.cachedCrashBuffer = null;
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}

export interface RoadAudioMix {
  roadRollGain: number;
  roadRollHz: number;
  windGain: number;
  windHz: number;
  /** Stage 1 (6°–12° slip): subtle rubber flex / limit scrub whisper */
  tireScrubGain: number;
  tireScrubHz: number;
  /** Stage 2 (12°+ slip): resonant high-intensity tire screech */
  tireScreechGain: number;
  tireScreechHz: number;
  gravelGain: number;
  gravelHz: number;
  scrapeGain: number;
  scrapeHz: number;
}

function smoothstepRange(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(edge1 - edge0, 1e-6)));
  return t * t * (3 - 2 * t);
}

/**
 * Pure headless mixer translating real-time FH5 handling physics (speed, slipAngleDeg, tireSlipRatio,
 * driftIntensity, road surfaceType, and barrierScrape) into synchronized Web Audio filter & gain targets.
 * - 0°–6° slip: silent tires (pure mechanical grip)
 * - 6°–12° slip: progressive soft rubber flex / scrub whisper (audible grip limit cue!)
 * - 12°+ slip: gradual resonant tire screech rising cleanly with drift angle & wheelspin
 */
export function computeRoadAudioMix(
  speedKmh: number,
  lateralG: number,
  isWet: boolean,
  barrierScrape: number,
  tireSlipRatio = 0,
  driftIntensity = 0,
  surfaceType: 'asphalt' | 'wet' | 'snow' | 'gravel' = isWet ? 'wet' : 'asphalt',
  slipAngleDeg = 0,
): RoadAudioMix {
  const spd = Number.isFinite(speedKmh) ? Math.max(0, speedKmh) : 0;
  const safeLatG = Number.isFinite(lateralG) ? lateralG : 0;
  const safeScrape = Number.isFinite(barrierScrape) ? barrierScrape : 0;
  const safeSlipRatio = Number.isFinite(tireSlipRatio) ? Math.max(0, tireSlipRatio) : 0;
  const safeDriftInt = Number.isFinite(driftIntensity) ? Math.max(0, driftIntensity) : 0;
  const safeSlipDeg = Number.isFinite(slipAngleDeg) ? Math.max(0, slipAngleDeg) : 0;
  const speedNorm = Math.min(1, spd / 280);
  const scrape = Math.max(0, Math.min(1, safeScrape));
  const wetSurface = isWet || surfaceType === 'wet';

  // 1. Tire-on-asphalt rolling bed
  const roadRollGain =
    spd > 10
      ? 0.0001 + Math.pow(speedNorm, 1.5) * (wetSurface ? 0.12 : 0.075)
      : 0.0001;
  const roadRollHz = (wetSurface ? 360 : 210) + speedNorm * (wetSurface ? 880 : 560);

  // 2. 120+ km/h aerodynamic wind whoosh
  const windFactor = Math.max(0, Math.min(1, (spd - 120) / 180));
  const windGain = windFactor > 0.001 ? 0.0001 + Math.pow(windFactor, 1.35) * 0.145 : 0.0001;
  const windHz = 380 + windFactor * 980;

  // 3. FH5 Two-Stage Gradual Tire Audio (6°–12° Scrub Whisper -> 12°+ Progressive Screech)
  // Derive effective slip angle in degrees when caller omits explicit slipAngleDeg (backward compatible)
  const gFallbackDeg = Math.max(0, (Math.abs(safeLatG) - 0.58) * 18);
  const ratioFallbackDeg = Math.max(safeSlipRatio * 26, safeDriftInt * 34);
  const effectiveSlipDeg =
    safeSlipDeg > 0.01 ? Math.max(safeSlipDeg, safeDriftInt * 28) : Math.max(ratioFallbackDeg, gFallbackDeg);

  const slipSpeedGate = smoothstepRange(10, 28, spd);
  const surfaceScreechScale =
    surfaceType === 'gravel' ? 0.25 : surfaceType === 'snow' ? 0.35 : wetSurface ? 0.55 : 1.0;

  // Stage 1: 6°–12° gentle rubber flex / scrub whisper (stays as soft underlayer during screech)
  const scrubRamp = smoothstepRange(6.0, 12.0, effectiveSlipDeg);
  const rawScrub = scrubRamp * slipSpeedGate * (surfaceType === 'snow' ? 0.45 : 1.0);
  const tireScrubGain = rawScrub > 0.005 ? Math.min(0.068, 0.0001 + rawScrub * 0.062) : 0.0001;
  const tireScrubHz = (wetSurface ? 410 : 480) + Math.min(1, effectiveSlipDeg / 24) * 210;

  // Stage 2: 12°+ progressive resonant tire screech (NEVER snaps abruptly!)
  const screechRamp = smoothstepRange(12.0, 34.0, effectiveSlipDeg);
  const wheelspinBonus = Math.max(0, safeSlipRatio - 0.85) * 0.45;
  const rawScreech = Math.min(1.25, screechRamp + wheelspinBonus) * slipSpeedGate * surfaceScreechScale;
  const tireScreechGain = rawScreech > 0.008 ? Math.min(0.145, 0.0001 + rawScreech * 0.125) : 0.0001;
  const tireScreechHz =
    (wetSurface ? 790 : 940) + Math.min(1, Math.max(0, (effectiveSlipDeg - 10) / 26)) * 410;

  // 4. Dirt / gravel shoulder pebble rumble
  const gravelFactor = surfaceType === 'gravel' && spd > 6 ? Math.min(1, spd / 115) : 0;
  const gravelGain = gravelFactor > 0 ? 0.0001 + Math.pow(gravelFactor, 1.1) * 0.15 : 0.0001;
  const gravelHz = 460 + gravelFactor * 640;

  // 5. Metallic guardrail / rock barrier scrape
  const scrapeGain = scrape > 0.02 ? Math.min(0.16, 0.0001 + scrape * 0.145) : 0.0001;
  const scrapeHz = 1280 + speedNorm * 820 + scrape * 260;

  return {
    roadRollGain,
    roadRollHz,
    windGain,
    windHz,
    tireScrubGain,
    tireScrubHz,
    tireScreechGain,
    tireScreechHz,
    gravelGain,
    gravelHz,
    scrapeGain,
    scrapeHz,
  };
}

export const v10Audio = new V10EngineAudio();
