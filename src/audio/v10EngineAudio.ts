/**
 * Procedural S85 5.0L V10 Engine Audio Synthesizer (Web Audio API)
 * Zero external MP3 dependencies — pure real-time harmonic synthesis.
 */

export const IDLE_RPM = 850;
export const REDLINE_RPM = 8250;

/**
 * 4-stroke V10 firing frequency: 5 combustion events per revolution -> (RPM / 60) * 5 = RPM / 12
 */
export function computeV10FiringFrequency(rpm: number): number {
  const clamped = Math.max(0, Math.min(REDLINE_RPM, rpm));
  return clamped / 12;
}

/**
 * Pure RPM dynamics integrator for smooth throttle response and engine braking.
 */
export function stepEngineRpm(
  currentRpm: number,
  engineRunning: boolean,
  revving: boolean,
  dt: number,
): number {
  const safeDt = Math.min(Math.max(dt, 0), 0.1);
  if (!engineRunning) {
    return Math.max(0, currentRpm - 3400 * safeDt);
  }

  if (revving) {
    // Fast V10 climb with slight redline bounce
    const target = REDLINE_RPM - 150;
    const accelRate = currentRpm < 4000 ? 4800 : 6200;
    const next = currentRpm + accelRate * safeDt;
    if (next >= target) {
      // Soft rev-limiter oscillation near 8200 RPM
      return REDLINE_RPM - 180 + Math.sin(performance.now() * 0.06) * 160;
    }
    return next;
  }

  // Decelerate smoothly back toward idle
  if (currentRpm > IDLE_RPM) {
    const decelRate = 2900 + (currentRpm - IDLE_RPM) * 0.45;
    return Math.max(IDLE_RPM, currentRpm - decelRate * safeDt);
  }

  // Smooth startup climb to idle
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
  private noiseGain: GainNode | null = null;
  private exhaustFilter: BiquadFilterNode | null = null;
  private howlGain: GainNode | null = null;
  private isStarted = false;
  private volume = 0.72;
  private lastPopTime = 0;
  private customBuffer: AudioBuffer | null = null;
  private customSource: AudioBufferSourceNode | null = null;
  private customGain: GainNode | null = null;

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

    const engineGain = ctx.createGain();
    engineGain.gain.setValueAtTime(0.001, now);
    engineGain.gain.exponentialRampToValueAtTime(0.32, now + 0.35);

    const shaper = ctx.createWaveShaper();
    shaper.curve = createSaturationCurve(18);
    shaper.oversample = '2x';

    const exhaustFilter = ctx.createBiquadFilter();
    exhaustFilter.type = 'lowpass';
    exhaustFilter.frequency.setValueAtTime(240, now);
    exhaustFilter.Q.setValueAtTime(2.6, now);

    // Primary V10 firing sawtooth
    const oscPrimary = ctx.createOscillator();
    oscPrimary.type = 'sawtooth';
    oscPrimary.frequency.setValueAtTime(computeV10FiringFrequency(IDLE_RPM), now);

    // Sub-octave exhaust bass
    const oscSub = ctx.createOscillator();
    oscSub.type = 'sawtooth';
    oscSub.frequency.setValueAtTime(computeV10FiringFrequency(IDLE_RPM) * 0.5, now);
    const subGain = ctx.createGain();
    subGain.gain.value = 0.55;

    // 1.5x V10 characteristic harmonic
    const oscHarmonic = ctx.createOscillator();
    oscHarmonic.type = 'triangle';
    oscHarmonic.frequency.setValueAtTime(computeV10FiringFrequency(IDLE_RPM) * 1.5, now);
    const harmonicGain = ctx.createGain();
    harmonicGain.gain.value = 0.36;

    // 2.0x high-RPM F1 howl
    const oscHowl = ctx.createOscillator();
    oscHowl.type = 'sine';
    oscHowl.frequency.setValueAtTime(computeV10FiringFrequency(IDLE_RPM) * 2.0, now);
    const howlGain = ctx.createGain();
    howlGain.gain.value = 0.04;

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
    engineGain.connect(this.masterGain);

    oscPrimary.start(now);
    oscSub.start(now);
    oscHarmonic.start(now);
    oscHowl.start(now);
    noiseSource.start(now);

    // Cold-start bark envelope
    const barkFreq = computeV10FiringFrequency(2150);
    oscPrimary.frequency.setValueAtTime(48, now);
    oscPrimary.frequency.linearRampToValueAtTime(barkFreq, now + 0.28);
    oscPrimary.frequency.exponentialRampToValueAtTime(computeV10FiringFrequency(IDLE_RPM), now + 0.95);

    this.engineGain = engineGain;
    this.oscPrimary = oscPrimary;
    this.oscSub = oscSub;
    this.oscHarmonic = oscHarmonic;
    this.oscHowl = oscHowl;
    this.noiseGain = noiseGain;
    this.exhaustFilter = exhaustFilter;
    this.howlGain = howlGain;
    this.isStarted = true;
  }

  public update(rpm: number, revving: boolean): void {
    if (!this.ctx || !this.isStarted) return;

    if (this.customSource && this.customGain) {
      const now = this.ctx.currentTime;
      const norm = Math.min(1, Math.max(0, (rpm - IDLE_RPM) / (REDLINE_RPM - IDLE_RPM)));
      const targetRate = 0.8 + norm * 0.95;
      this.customSource.playbackRate.setTargetAtTime(targetRate, now, 0.05);
      this.customGain.gain.setTargetAtTime(0.65 + norm * 0.35 + (revving ? 0.1 : 0), now, 0.05);
      return;
    }

    if (!this.oscPrimary || !this.oscSub || !this.oscHarmonic || !this.oscHowl) {
      return;
    }

    const now = this.ctx.currentTime;
    const baseFreq = Math.max(32, computeV10FiringFrequency(rpm));
    const norm = Math.min(1, Math.max(0, (rpm - IDLE_RPM) / (REDLINE_RPM - IDLE_RPM)));

    this.oscPrimary.frequency.setTargetAtTime(baseFreq, now, 0.035);
    this.oscSub.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.035);
    this.oscHarmonic.frequency.setTargetAtTime(baseFreq * 1.5, now, 0.035);
    this.oscHowl.frequency.setTargetAtTime(baseFreq * 2.0, now, 0.035);

    if (this.exhaustFilter) {
      const cutoff = 230 + norm * 2400 + (revving ? 420 : 0);
      this.exhaustFilter.frequency.setTargetAtTime(cutoff, now, 0.045);
    }

    if (this.howlGain) {
      // V10 scream comes alive above 4000 RPM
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
    if (!revving && rpm > 3200 && now - this.lastPopTime > 0.18 + Math.random() * 0.24) {
      this.triggerExhaustPop();
      this.lastPopTime = now;
    }
  }

  private triggerExhaustPop(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(145 + Math.random() * 70, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.065);

    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

    osc.connect(gain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.08);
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
    const nodes = [this.oscPrimary, this.oscSub, this.oscHarmonic, this.oscHowl];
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
