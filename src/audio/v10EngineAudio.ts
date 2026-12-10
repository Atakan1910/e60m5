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
  speedKmh: number;
  gear: number;
  flameTrigger: number;
}

// Default E60 M5 7-speed SMG III fallback curve when caller does not specify a drivetrain
const DEFAULT_DRIVETRAIN: CarDrivetrainSpec = {
  transmissionLabel: '7-İleri SMG III',
  gearTopSpeeds: [69, 104, 153, 198, 237, 275, 331],
  topSpeedKmh: 330,
  zeroToHundredSec: 4.7,
};

/**
 * Pure dynamic driving & 4WD Dyno pull integrator:
 * uses each car's factory-verified transmission gear count (4..9 gears), per-gear redline speeds,
 * 0-100 km/h launch thrust, aerodynamic drag up to true Vmax, full braking, and deceleration overrun backfires.
 */
export function stepDrivingPhysics(
  state: DrivingPhysicsState,
  mode: 'dyno' | 'highway',
  revving: boolean,
  dt: number,
  redlineRpm: number,
  horsepower: number,
  engineRunning = true,
  braking = false,
  drivetrain: CarDrivetrainSpec = DEFAULT_DRIVETRAIN,
  popMultiplier = 1.0,
): DrivingPhysicsState {
  const safeDt = Math.min(Math.max(dt, 0), 0.05);
  const gears = drivetrain.gearTopSpeeds;
  const maxGear = gears.length;
  const gearTop = (g: number) => gears[Math.max(0, Math.min(maxGear - 1, g - 1))];

  let { rpm, speedKmh, gear } = state;
  let flameTrigger = 0;

  if (gear > maxGear) gear = maxGear;

  // Engine turned OFF: coast rollers/car smoothly to 0 km/h and drop RPM cleanly to 0
  if (!engineRunning) {
    const decel = (braking ? 115 : 48) + speedKmh * (braking ? 0.45 : 0.25);
    speedKmh = Math.max(0, speedKmh - decel * safeDt);
    if (speedKmh <= 1.2) {
      speedKmh = 0;
      gear = 0;
    } else if (gear > 1 && (speedKmh / gearTop(gear)) * redlineRpm < redlineRpm * 0.28) {
      gear -= 1;
    }
    rpm = Math.max(0, rpm - 3200 * safeDt);
    return { rpm, speedKmh, gear, flameTrigger: 0 };
  }

  // Brake pedal overrides throttle on ALL cars in both Dyno and Highway modes!
  const effectiveRev = revving && !braking;
  const maxSpeed = drivetrain.topSpeedKmh;

  // Compute physically grounded longitudinal acceleration (km/h/s) from real 0-100s benchmark,
  // gear torque multiplication, and quadratic aerodynamic drag tapering smoothly at true Vmax!
  const computePullAccel = (curGear: number, curSpeed: number): number => {
    const baseLaunchKmhPerSec = 100 / Math.max(1.8, drivetrain.zeroToHundredSec);
    // Low gears deliver strong wheel torque; upper gears fight quadratic air drag toward real topSpeedKmh
    const gearTorque = Math.max(0.42, Math.min(1.38, gearTop(1) / Math.max(45, gearTop(curGear)) * 1.18 + 0.24));
    const speedFrac = Math.max(0, Math.min(0.995, curSpeed / Math.max(120, maxSpeed)));
    const aeroDragFactor = Math.max(0.08, 1 - Math.pow(speedFrac, 1.85) * 0.88);
    // Subtle HP bonus in top-end pull above 180 km/h (high-HP V8/V10/V12/W16 pull harder at high speed)
    const highEndPower = curSpeed > 160 ? Math.min(1.38, 0.82 + horsepower / 1150) : 1.0;
    return baseLaunchKmhPerSec * 1.38 * gearTorque * aeroDragFactor * highEndPower;
  };

  if (mode === 'dyno') {
    if (effectiveRev) {
      if (gear < 1) gear = 1;
      while (gear > 1 && (speedKmh / gearTop(gear)) * redlineRpm < redlineRpm * 0.44) {
        gear -= 1;
      }

      const accel = computePullAccel(gear, speedKmh) * 1.15;
      speedKmh = Math.min(maxSpeed, speedKmh + accel * safeDt);

      // Upshift crisply at 98.5% redline through car's exact factory gear count (4..9)
      const ratioRpm = (speedKmh / gearTop(gear)) * redlineRpm;
      if (ratioRpm >= redlineRpm * 0.985 && gear < maxGear) {
        gear += 1;
        flameTrigger = 1.0;
      }

      const mechRpm = (speedKmh / gearTop(gear)) * redlineRpm;
      const launchFloor = gear === 1 ? IDLE_RPM + Math.min(1, speedKmh / 14) * 1650 : IDLE_RPM + 400;
      let desiredRpm = Math.max(launchFloor, mechRpm);

      // Vmax / top-gear rev-limiter bounce + crackle flames
      if (speedKmh >= maxSpeed - 1.2 || (gear === maxGear && ratioRpm >= redlineRpm * 0.985)) {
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
      // Throttle released or braking on Dyno: coast/brake smoothly all the way to 0 km/h & 850 RPM idle!
      const wasMoving = speedKmh > 2.5;
      if (wasMoving) {
        const decel = (braking ? 115 : 44) + speedKmh * (braking ? 0.48 : 0.28);
        speedKmh = Math.max(0, speedKmh - decel * safeDt);

        if (speedKmh <= 2.5) {
          speedKmh = 0;
          gear = 0;
        } else {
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
        gear = 0;
      }

      if (gear === 0) {
        rpm = stepEngineRpm(rpm, true, false, safeDt, redlineRpm);
      } else {
        const coastRpm = Math.max(IDLE_RPM, (speedKmh / gearTop(gear)) * redlineRpm);
        rpm = rpm + (coastRpm - rpm) * Math.min(1, safeDt * 10);
        if (Math.abs(rpm - IDLE_RPM) < 12 && speedKmh < 4) {
          rpm = IDLE_RPM;
        }
      }
    }

    return { rpm, speedKmh, gear, flameTrigger };
  }

  // ==================== GECE OTOYOLU (NIGHT HIGHWAY) ====================
  // Steady 10 km/h creep baseline; authentic car-specific gear ratios & top speed on throttle;
  // full braking down to 0 km/h; smooth return back to 10 km/h on release!
  const cruiseSpeed = HIGHWAY_BASE_SPEED_KMH;
  if (braking) {
    const decel = 108 + speedKmh * 0.5;
    speedKmh = Math.max(0, speedKmh - decel * safeDt);
    if (speedKmh <= 1.2) {
      speedKmh = 0;
      gear = 0;
    } else {
      if (gear < 1) gear = 1;
      while (gear > 1 && (speedKmh / gearTop(gear)) * redlineRpm < redlineRpm * 0.26) {
        gear -= 1;
      }
    }
    if (speedKmh > 30 && rpm > redlineRpm * 0.38 && Math.random() < safeDt * 4.5) {
      flameTrigger = 0.85;
    }
    if (gear === 0) {
      rpm = stepEngineRpm(rpm, true, false, safeDt, redlineRpm);
    } else {
      const brakeRpm = Math.max(IDLE_RPM, (speedKmh / gearTop(gear)) * redlineRpm);
      rpm = rpm + (brakeRpm - rpm) * Math.min(1, safeDt * 12);
    }
    return { rpm, speedKmh, gear, flameTrigger };
  }

  if (effectiveRev) {
    if (gear < 1) gear = 1;
    while (gear > 1 && (speedKmh / gearTop(gear)) * redlineRpm < redlineRpm * 0.46) {
      gear -= 1;
    }

    const accel = computePullAccel(gear, speedKmh);
    speedKmh = Math.min(maxSpeed, speedKmh + Math.max(3.5, accel) * safeDt);

    const ratioRpm = (speedKmh / gearTop(gear)) * redlineRpm;
    if (ratioRpm >= redlineRpm * 0.985 && gear < maxGear) {
      gear += 1;
      flameTrigger = 1.0;
    }

    const mechRpm = (speedKmh / gearTop(gear)) * redlineRpm;
    const launchFloor = gear === 1 ? IDLE_RPM + Math.min(1, speedKmh / 14) * 1550 : IDLE_RPM + 500;
    let desiredRpm = Math.max(launchFloor, mechRpm);

    if (speedKmh >= maxSpeed - 1.2 || (gear === maxGear && ratioRpm >= redlineRpm * 0.985)) {
      const limPulse = Math.sin((typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.055);
      desiredRpm = Math.min(redlineRpm - 60, Math.max(desiredRpm, redlineRpm * 0.94)) + limPulse * 95;
      if (limPulse > 0.65) flameTrigger = Math.max(flameTrigger, 0.85);
    }

    const response = desiredRpm < rpm ? 18 : 11;
    rpm = rpm + (desiredRpm - rpm) * Math.min(1, safeDt * response);
    rpm = Math.max(IDLE_RPM, Math.min(redlineRpm - 40, rpm));
  } else {
    // Off throttle & off brake on highway: smoothly return all the way back to steady 10 km/h creep!
    if (speedKmh > cruiseSpeed) {
      const decel = 34 + (speedKmh - cruiseSpeed) * 0.28;
      speedKmh = Math.max(cruiseSpeed, speedKmh - decel * safeDt);
      if (speedKmh > cruiseSpeed + 18 && rpm > redlineRpm * 0.34 && Math.random() < safeDt * 5.2 * popMultiplier) {
        flameTrigger = Math.min(1.5, 1.0 * Math.sqrt(popMultiplier));
      }
    } else if (speedKmh < cruiseSpeed) {
      speedKmh = Math.min(cruiseSpeed, speedKmh + 14 * safeDt);
    }

    if (gear < 1) gear = 1;
    while (gear > 1 && (speedKmh / gearTop(gear)) * redlineRpm < redlineRpm * 0.26) {
      gear -= 1;
    }
    if (speedKmh <= cruiseSpeed + 0.6) {
      gear = 1;
    }

    const creepRpm =
      speedKmh <= cruiseSpeed + 0.6
        ? Math.max(IDLE_RPM + 200, (cruiseSpeed / gearTop(1)) * redlineRpm)
        : Math.max(IDLE_RPM + 200, (speedKmh / gearTop(gear)) * redlineRpm);
    rpm = rpm + (creepRpm - rpm) * Math.min(1, safeDt * 9);
    rpm = Math.max(IDLE_RPM, Math.min(redlineRpm - 80, rpm));
  }

  return { rpm, speedKmh, gear, flameTrigger };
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

function createSaturationCurve(amount: number): Float32Array<ArrayBuffer> {
  const samples = 512;
  const buffer = new ArrayBuffer(samples * Float32Array.BYTES_PER_ELEMENT);
  const curve = new Float32Array(buffer);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((Math.PI + amount) * x) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

export class V10EngineAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private oscPrimary: OscillatorNode | null = null;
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
  private howlGain: GainNode | null = null;
  private isStarted = false;
  private volume = 0.72;
  private lastPopTime = 0;
  private layout: EngineLayout = 'v10';
  private redlineRpm = REDLINE_RPM;
  private customBuffer: AudioBuffer | null = null;
  private customSource: AudioBufferSourceNode | null = null;
  private customGain: GainNode | null = null;
  private lastFlameTimestampMs = 0;
  private prevRpm = IDLE_RPM;
  private varexOpen = false;
  private tuningStage: TuningStageId = 'stock';
  private hasTurboBov = false;
  private lastBovTime = 0;
  private lastHornTime = 0;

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

    const pulseTimes = [0, 0.072, 0.148, 0.228];
    const stageBoost = this.tuningStage === 'stage3' ? 1.35 : this.tuningStage === 'stage2' ? 1.15 : 0.95;
    const amp = Math.min(0.32, 0.16 * intensity * stageBoost);

    for (let i = 0; i < pulseTimes.length; i++) {
      const t0 = now + pulseTimes[i];
      const decay = 1 - i * 0.2;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      const startHz = 2150 - i * 240;
      osc.frequency.setValueAtTime(startHz, t0);
      osc.frequency.exponentialRampToValueAtTime(startHz * 0.56, t0 + 0.06);

      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2400 - i * 260, t0);
      filter.Q.value = 4.2;

      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(amp * decay, t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.068);

      osc.connect(filter).connect(gain).connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.072);
    }
  }

  /** Crisp ascending harmonic ping when slicing a Highway MAKAS near-miss combo! */
  public playNearMissChime(combo: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const baseHz = 540 * Math.pow(1.075, Math.min(10, Math.max(0, combo - 1)));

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
      osc.start(now + offset);
      osc.stop(now + offset + 0.2);
    }
  }

  /** Brand-authentic synthesized car horn (Tofaş Turkish horn, Italian Supercar, German Autobahn, Muscle) */
  public playHorn(brand: BrandId): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    if (now - this.lastHornTime < 0.24) return;
    this.lastHornTime = now;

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

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1850;
    filter.connect(this.masterGain);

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
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }
  }

  /** Returns 0..1 instantaneous exhaust flame intensity synced to real backfire pops */
  public getFlameIntensity(): number {
    const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - this.lastFlameTimestampMs;
    if (elapsed < 0 || elapsed > 260) return 0;
    return Math.pow(1 - elapsed / 260, 1.5);
  }

  public triggerBackfire(intensity = 1.0): void {
    this.lastFlameTimestampMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.triggerExhaustPop(Math.max(0.8, intensity * 1.35));
  }

  public setEngineProfile(layout: EngineLayout, redlineRpm: number): void {
    const changed = this.layout !== layout || this.redlineRpm !== redlineRpm;
    this.layout = layout;
    this.redlineRpm = redlineRpm;
    if (changed && this.isStarted && !this.customBuffer) {
      this.stop();
      this.start();
    }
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
      this.masterGain.connect(this.ctx.destination);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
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
      source.start(now);

      this.customSource = source;
      this.customGain = gain;
      this.isStarted = true;
      return;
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

    // Primary firing sawtooth
    const oscPrimary = ctx.createOscillator();
    oscPrimary.type = 'sawtooth';
    oscPrimary.frequency.setValueAtTime(idleFreq, now);

    // Sub-octave exhaust bass
    const oscSub = ctx.createOscillator();
    oscSub.type = 'sawtooth';
    oscSub.frequency.setValueAtTime(idleFreq * 0.5, now);
    const subGain = ctx.createGain();
    subGain.gain.value = 0.58;

    // Signature harmonic (I4 bark / I6 rasp / V8 rumble / V10 howl)
    const oscHarmonic = ctx.createOscillator();
    oscHarmonic.type = 'triangle';
    oscHarmonic.frequency.setValueAtTime(idleFreq * profile.harmonicRatio, now);
    const harmonicGain = ctx.createGain();
    harmonicGain.gain.value = 0.36;

    // High-RPM top-end scream
    const oscHowl = ctx.createOscillator();
    oscHowl.type = 'sine';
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
    if (!this.cachedNoiseBuffer || this.cachedNoiseBuffer.sampleRate !== ctx.sampleRate) {
      const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = nb.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.cachedNoiseBuffer = nb;
    }
    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = this.cachedNoiseBuffer;
    noiseSource.loop = true;

    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.value = 420;
    noiseFilter.Q.value = 0.9;

    const noiseGain = ctx.createGain();
    noiseGain.gain.value = 0.05;

    oscPrimary.connect(shaper);
    oscSub.connect(subGain).connect(shaper);
    oscHarmonic.connect(harmonicGain).connect(shaper);
    oscHowl.connect(howlGain).connect(shaper);
    noiseSource.connect(noiseFilter).connect(noiseGain).connect(shaper);

    shaper.connect(exhaustFilter);
    exhaustFilter.connect(engineGain);
    oscTurbo.connect(turboGain).connect(engineGain);
    engineGain.connect(this.masterGain);

    oscPrimary.start(now);
    oscSub.start(now);
    oscHarmonic.start(now);
    oscHowl.start(now);
    oscTurbo.start(now);
    noiseSource.start(now);

    // Cold-start bark envelope
    const barkFreq = computeEngineFiringFrequency(2150, this.layout, this.redlineRpm);
    oscPrimary.frequency.setValueAtTime(Math.max(22, idleFreq * 0.65), now);
    oscPrimary.frequency.linearRampToValueAtTime(barkFreq, now + 0.28);
    oscPrimary.frequency.exponentialRampToValueAtTime(idleFreq, now + 0.95);

    this.engineGain = engineGain;
    this.oscPrimary = oscPrimary;
    this.oscSub = oscSub;
    this.oscHarmonic = oscHarmonic;
    this.oscHowl = oscHowl;
    this.oscTurbo = oscTurbo;
    this.noiseSource = noiseSource;
    this.turboGain = turboGain;
    this.noiseGain = noiseGain;
    this.exhaustFilter = exhaustFilter;
    this.howlGain = howlGain;
    this.prevRpm = IDLE_RPM;
    this.isStarted = true;
  }

  public update(rpm: number, revving: boolean): void {
    if (!this.ctx || !this.isStarted) return;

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

    if (!this.oscPrimary || !this.oscSub || !this.oscHarmonic || !this.oscHowl) {
      return;
    }

    const profile = ENGINE_PROFILES[this.layout];
    const now = this.ctx.currentTime;
    const baseFreq = Math.max(24, computeEngineFiringFrequency(rpm, this.layout, this.redlineRpm));

    this.oscPrimary.frequency.setTargetAtTime(baseFreq, now, 0.035);
    this.oscSub.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.035);
    this.oscHarmonic.frequency.setTargetAtTime(baseFreq * profile.harmonicRatio, now, 0.035);
    this.oscHowl.frequency.setTargetAtTime(baseFreq * profile.howlRatio, now, 0.035);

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
      const cutoff = profile.baseCutoff + varexCutoffBoost + stageCutoffBoost + norm * 2500 + (revving ? 480 : 0);
      this.exhaustFilter.frequency.setTargetAtTime(cutoff, now, 0.04);
      this.exhaustFilter.Q.setTargetAtTime(this.varexOpen ? 3.8 : 2.6, now, 0.06);
    }

    if (this.howlGain) {
      const howlAmt = (0.03 + Math.pow(norm, 1.8) * 0.34) * (this.varexOpen ? 1.28 : 1.0);
      this.howlGain.gain.setTargetAtTime(howlAmt, now, 0.05);
    }

    if (this.noiseGain) {
      const noiseAmt = (0.04 + norm * 0.16 + (revving ? 0.05 : 0)) * (this.varexOpen ? 1.55 : 1.0);
      this.noiseGain.gain.setTargetAtTime(Math.min(0.45, noiseAmt), now, 0.045);
    }

    if (this.engineGain) {
      const gainAmt = (0.24 + norm * 0.24 + (revving ? 0.06 : 0)) * varexMult;
      this.engineGain.gain.setTargetAtTime(Math.min(0.72, gainAmt), now, 0.05);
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
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(155 + Math.random() * 85, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.07);

    gain.gain.setValueAtTime(Math.min(0.38, 0.24 * aggression), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

    osc.connect(gain).connect(this.masterGain);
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
    osc.start(now);
    osc.stop(now + 0.03);
  }

  /** Synthesized metallic impact crunch + low sub-bass thud on highway collision */
  public playCrashImpact(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    // 1. Sub-bass impact punch
    const thud = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(125, now);
    thud.frequency.exponentialRampToValueAtTime(26, now + 0.34);
    thudGain.gain.setValueAtTime(0.7, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    thud.connect(thudGain).connect(this.masterGain);
    thud.start(now);
    thud.stop(now + 0.4);

    // 2. Filtered metallic crunch burst (cached buffer -> zero allocation hitch on impact!)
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

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1100, now);
    filter.frequency.exponentialRampToValueAtTime(240, now + 0.45);
    filter.Q.value = 1.1;

    const crunchGain = ctx.createGain();
    crunchGain.gain.setValueAtTime(0.65, now);
    crunchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);

    noise.connect(filter).connect(crunchGain).connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 0.49);
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.04);
    }
  }

  public stop(): void {
    if (!this.ctx || !this.isStarted) return;
    const now = this.ctx.currentTime;
    if (this.customSource && this.customGain) {
      this.customGain.gain.setTargetAtTime(0.0001, now, 0.06);
      const src = this.customSource;
      setTimeout(() => {
        try {
          src.stop();
          src.disconnect();
        } catch {
          // already stopped
        }
      }, 140);
      this.customSource = null;
      this.customGain = null;
      this.isStarted = false;
      return;
    }
    if (this.engineGain) {
      this.engineGain.gain.setTargetAtTime(0.0001, now, 0.08);
    }
    const nodes: Array<AudioScheduledSourceNode | null> = [
      this.oscPrimary,
      this.oscSub,
      this.oscHarmonic,
      this.oscHowl,
      this.oscTurbo,
      this.noiseSource,
    ];
    setTimeout(() => {
      for (const node of nodes) {
        try {
          node?.stop();
          node?.disconnect();
        } catch {
          // already stopped
        }
      }
    }, 180);

    this.oscPrimary = null;
    this.oscSub = null;
    this.oscHarmonic = null;
    this.oscHowl = null;
    this.oscTurbo = null;
    this.noiseSource = null;
    this.turboGain = null;
    this.engineGain = null;
    this.noiseGain = null;
    this.exhaustFilter = null;
    this.howlGain = null;
    this.prevRpm = IDLE_RPM;
    this.isStarted = false;
  }

  public dispose(): void {
    this.stop();
    this.cachedNoiseBuffer = null;
    this.cachedCrashBuffer = null;
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}

export const v10Audio = new V10EngineAudio();
