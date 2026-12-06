/**
 * Procedural S85 5.0L V10 Engine Audio Synthesizer (Web Audio API)
 * Zero external MP3 dependencies — pure real-time harmonic synthesis.
 */

import type { EngineLayout } from '../config/bmwFleet';

export const IDLE_RPM = 850;
export const REDLINE_RPM = 8250;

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

const GEAR_TOP_SPEEDS = [0, 62, 108, 156, 206, 255, 298, 330];

/**
 * Pure dynamic driving & 4WD Dyno pull integrator:
 * simulates realistic gear ratios, upshift drops, highway cruise/boost, and backfire flame triggers.
 */
export function stepDrivingPhysics(
  state: DrivingPhysicsState,
  mode: 'dyno' | 'highway',
  revving: boolean,
  dt: number,
  redlineRpm: number,
  horsepower: number,
): DrivingPhysicsState {
  const safeDt = Math.min(Math.max(dt, 0), 0.05);
  const powerFactor = Math.max(0.75, Math.min(1.5, horsepower / 480));
  let { rpm, speedKmh, gear } = state;
  let flameTrigger = 0;

  if (gear < 1) gear = 1;

  if (mode === 'dyno') {
    // 4WD Dyno pulls continuously sweep 3rd/4th gear when revving, or realistic dyno warmup sweep
    const targetSpeed = revving ? 248 : 138;
    const accel = (revving ? 46 : 22) * powerFactor;
    if (speedKmh < targetSpeed) {
      speedKmh = Math.min(targetSpeed, speedKmh + accel * safeDt);
    } else if (!revving && speedKmh > targetSpeed + 4) {
      speedKmh = Math.max(targetSpeed, speedKmh - 36 * safeDt);
      if (rpm > redlineRpm * 0.52 && Math.random() < safeDt * 5.2) {
        flameTrigger = 0.95;
      }
    }
  } else {
    // Gece Otoyolu: smooth 125 km/h night cruise, surges up to 315+ km/h when holding Gaz Ver!
    const topV = Math.min(325, 265 + horsepower * 0.095);
    const targetSpeed = revving ? topV : 128;
    const accel = (revving ? 38 : 18) * powerFactor * (1 - speedKmh / 420);
    if (speedKmh < targetSpeed) {
      speedKmh = Math.min(targetSpeed, speedKmh + Math.max(10, accel) * safeDt);
    } else {
      const decel = revving ? 8 : 34;
      speedKmh = Math.max(targetSpeed, speedKmh - decel * safeDt);
      if (!revving && speedKmh > targetSpeed + 8 && Math.random() < safeDt * 6.0) {
        flameTrigger = 1.0;
      }
    }
  }

  // Select optimal gear for current speed & trigger crisp upshift flame pop!
  let nextGear = 1;
  for (let g = 1; g <= 7; g++) {
    if (speedKmh <= GEAR_TOP_SPEEDS[g] * (revving ? 0.97 : 0.72) || g === 7) {
      nextGear = g;
      break;
    }
  }
  if (nextGear > gear) {
    flameTrigger = 1.0;
  }
  gear = nextGear;

  const gearLow = GEAR_TOP_SPEEDS[gear - 1] * 0.56;
  const gearHigh = GEAR_TOP_SPEEDS[gear];
  const gearFrac = Math.max(0, Math.min(1, (speedKmh - gearLow) / Math.max(25, gearHigh - gearLow)));
  const desiredRpm = IDLE_RPM + 1100 + gearFrac * (redlineRpm - IDLE_RPM - 1250);
  rpm = rpm + (desiredRpm - rpm) * Math.min(1, safeDt * 9.5);
  rpm = Math.max(IDLE_RPM, Math.min(redlineRpm - 120, rpm));

  if (revving && rpm > redlineRpm * 0.91 && Math.random() < safeDt * 4.5) {
    flameTrigger = Math.max(flameTrigger, 0.85);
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

    // Filtered noise for exhaust air rush
    const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = noiseBuffer;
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
    this.turboGain = turboGain;
    this.noiseGain = noiseGain;
    this.exhaustFilter = exhaustFilter;
    this.howlGain = howlGain;
    this.isStarted = true;
  }

  public update(rpm: number, revving: boolean): void {
    if (!this.ctx || !this.isStarted) return;

    const norm = Math.min(1, Math.max(0, (rpm - IDLE_RPM) / Math.max(1000, this.redlineRpm - IDLE_RPM)));

    if (this.customSource && this.customGain) {
      const now = this.ctx.currentTime;
      const targetRate = 0.8 + norm * 0.95;
      this.customSource.playbackRate.setTargetAtTime(targetRate, now, 0.05);
      this.customGain.gain.setTargetAtTime(0.65 + norm * 0.35 + (revving ? 0.1 : 0), now, 0.05);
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
      if (profile.turboWhistle) {
        const whistleHz = 1400 + norm * 3400 + (revving ? 650 : 0);
        const whistleVol = revving ? 0.012 + norm * 0.042 : 0.002 + norm * 0.012;
        this.oscTurbo.frequency.setTargetAtTime(whistleHz, now, 0.07);
        this.turboGain.gain.setTargetAtTime(whistleVol, now, 0.08);
      } else {
        this.turboGain.gain.setTargetAtTime(0.0001, now, 0.05);
      }
    }

    if (this.exhaustFilter) {
      const cutoff = profile.baseCutoff + norm * 2400 + (revving ? 420 : 0);
      this.exhaustFilter.frequency.setTargetAtTime(cutoff, now, 0.045);
    }

    if (this.howlGain) {
      const howlAmt = 0.03 + Math.pow(norm, 1.8) * 0.34;
      this.howlGain.gain.setTargetAtTime(howlAmt, now, 0.05);
    }

    if (this.noiseGain) {
      this.noiseGain.gain.setTargetAtTime(0.04 + norm * 0.16 + (revving ? 0.05 : 0), now, 0.05);
    }

    if (this.engineGain) {
      this.engineGain.gain.setTargetAtTime(0.24 + norm * 0.24 + (revving ? 0.06 : 0), now, 0.05);
    }

    // Overrun exhaust pop/crackle when lifting throttle at high RPM
    const popGap = (0.18 + Math.random() * 0.2) / profile.popAggression;
    if (!revving && rpm > 2650 && now - this.lastPopTime > popGap) {
      this.lastFlameTimestampMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      this.triggerExhaustPop(profile.popAggression);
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
    const nodes = [this.oscPrimary, this.oscSub, this.oscHarmonic, this.oscHowl, this.oscTurbo];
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
    this.turboGain = null;
    this.engineGain = null;
    this.noiseGain = null;
    this.exhaustFilter = null;
    this.howlGain = null;
    this.isStarted = false;
  }

  public dispose(): void {
    this.stop();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}

export const v10Audio = new V10EngineAudio();
