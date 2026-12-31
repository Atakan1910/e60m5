import { describe, expect, it } from 'vitest';
import {
  E60_SAMPLE_BANDS,
  HIGHWAY_BASE_SPEED_KMH,
  IDLE_RPM,
  REDLINE_RPM,
  computeE60BusGain,
  computeRoadAudioMix,
  computeSampleBandMix,
  computeV10FiringFrequency,
  stepDrivingPhysics,
  stepEngineRpm,
  type DrivingPhysicsState,
} from './v10EngineAudio';

describe('S85 V10 Engine Audio Math & Dynamic Driving Physics', () => {
  it('computes accurate 4-stroke V10 firing frequency', () => {
    expect(computeV10FiringFrequency(0)).toBe(0);
    expect(computeV10FiringFrequency(1200)).toBe(100);
    expect(computeV10FiringFrequency(REDLINE_RPM)).toBeCloseTo(687.5, 2);
    // Clamps above redline
    expect(computeV10FiringFrequency(12000)).toBeCloseTo(687.5, 2);
  });

  it('accelerates smoothly when revving and settles back to idle when released', () => {
    let rpm = IDLE_RPM;
    for (let i = 0; i < 20; i++) {
      rpm = stepEngineRpm(rpm, true, true, 0.05);
    }
    expect(rpm).toBeGreaterThan(5500);
    expect(rpm).toBeLessThanOrEqual(REDLINE_RPM);

    // Release throttle
    for (let i = 0; i < 60; i++) {
      rpm = stepEngineRpm(rpm, true, false, 0.05);
    }
    expect(rpm).toBe(IDLE_RPM);

    // Stop engine
    for (let i = 0; i < 20; i++) {
      rpm = stepEngineRpm(rpm, false, false, 0.05);
    }
    expect(rpm).toBe(0);
  });

  it('cruises steadily at 10 km/h on highway, accelerates on throttle, brakes to 0 km/h, and returns to 10 km/h on release', () => {
    let state = { rpm: 1280, speedKmh: HIGHWAY_BASE_SPEED_KMH, gear: 1, flameTrigger: 0 };
    let sawBackfire = false;
    let maxSpeed = 0;

    // 1. Without pressing gas, speed stays locked smoothly at 10 km/h!
    for (let i = 0; i < 40; i++) {
      state = stepDrivingPhysics(state, 'highway', false, 0.05, 8250, 625, true, false);
    }
    expect(state.speedKmh).toBeCloseTo(HIGHWAY_BASE_SPEED_KMH, 1);
    expect(state.gear).toBe(1);

    // 2. Hold full throttle for 10 seconds on night highway (authentic E60 M5 0-100 in ~4.7s, 0-200 in ~10-12s!)
    let speedAt4_8s = 0;
    for (let i = 0; i < 200; i++) {
      state = stepDrivingPhysics(state, 'highway', true, 0.05, 8250, 625, true, false);
      if (state.flameTrigger > 0) sawBackfire = true;
      if (state.speedKmh > maxSpeed) maxSpeed = state.speedKmh;
      if (i === 95) speedAt4_8s = state.speedKmh;
    }

    expect(speedAt4_8s).toBeGreaterThan(100);
    expect(maxSpeed).toBeGreaterThan(200);
    expect(state.gear).toBeGreaterThanOrEqual(4);
    expect(sawBackfire).toBe(true);

    // 3. Release throttle: speed MUST return smoothly all the way back to 10 km/h!
    for (let i = 0; i < 240; i++) {
      state = stepDrivingPhysics(state, 'highway', false, 0.05, 8250, 625, true, false);
    }
    expect(state.speedKmh).toBeCloseTo(HIGHWAY_BASE_SPEED_KMH, 1);
    expect(state.gear).toBe(1);
    expect(state.rpm).toBeLessThan(1500);

    // 4. Press brake: decelerates cleanly all the way down to 0 km/h & Neutral idle
    for (let i = 0; i < 60; i++) {
      state = stepDrivingPhysics(state, 'highway', false, 0.05, 8250, 625, true, true);
    }
    expect(state.speedKmh).toBe(0);
    expect(state.gear).toBe(0);

    // 5. Release brake: creeps smoothly back up to steady 10 km/h!
    for (let i = 0; i < 60; i++) {
      state = stepDrivingPhysics(state, 'highway', false, 0.05, 8250, 625, true, false);
    }
    expect(state.speedKmh).toBeCloseTo(HIGHWAY_BASE_SPEED_KMH, 1);
  });

  it('braking overrides throttle and stops the car rapidly in both highway and dyno modes', () => {
    let hw = { rpm: 6500, speedKmh: 210, gear: 4, flameTrigger: 0 };
    for (let i = 0; i < 60; i++) {
      hw = stepDrivingPhysics(hw, 'highway', true, 0.05, 8250, 625, true, true);
    }
    expect(hw.speedKmh).toBe(0);

    let dyno = { rpm: 7000, speedKmh: 190, gear: 4, flameTrigger: 0 };
    for (let i = 0; i < 60; i++) {
      dyno = stepDrivingPhysics(dyno, 'dyno', true, 0.05, 8250, 507, true, true);
    }
    expect(dyno.speedKmh).toBe(0);
    expect(dyno.gear).toBe(0);
  });

  it('pulls cleanly through gears in dyno mode and returns all the way to idle (850 RPM / 0 km/h) when throttle is released', () => {
    let state = { rpm: IDLE_RPM, speedKmh: 0, gear: 0, flameTrigger: 0 };
    let peakRpm = 0;
    let peakSpeed = 0;
    let upshiftCount = 0;
    let prevGear = 0;

    // Hold full throttle for 6 seconds on 4WD dyno
    for (let i = 0; i < 120; i++) {
      state = stepDrivingPhysics(state, 'dyno', true, 0.05, 8250, 507);
      if (state.rpm > peakRpm) peakRpm = state.rpm;
      if (state.speedKmh > peakSpeed) peakSpeed = state.speedKmh;
      if (prevGear > 0 && state.gear > prevGear) upshiftCount++;
      prevGear = state.gear;
    }

    // Must actually rev near redline and shift through gears smoothly
    expect(peakRpm).toBeGreaterThan(7600);
    expect(peakSpeed).toBeGreaterThan(160);
    expect(upshiftCount).toBeGreaterThanOrEqual(2);

    // Release throttle completely: RPM and speed MUST drop all the way to 850 RPM & 0 km/h (never get stuck!)
    for (let i = 0; i < 200; i++) {
      state = stepDrivingPhysics(state, 'dyno', false, 0.05, 8250, 507);
    }

    expect(state.speedKmh).toBe(0);
    expect(state.gear).toBe(0);
    expect(state.rpm).toBeCloseTo(IDLE_RPM, 0);
    expect(state.flameTrigger).toBe(0);
  });

  it('coasts smoothly to 0 RPM when engine is turned off in dyno mode', () => {
    let state = { rpm: 6400, speedKmh: 150, gear: 3, flameTrigger: 0 };
    for (let i = 0; i < 200; i++) {
      state = stepDrivingPhysics(state, 'dyno', false, 0.05, 8250, 507, false);
    }

    expect(state.speedKmh).toBe(0);
    expect(state.gear).toBe(0);
    expect(state.rpm).toBe(0);
  });

  it('computes equal-power octave-symmetric mix for pure 12-band BMW S85B50 V10 samples', () => {
    for (const testRpm of [800, 1200, 1960, 3200, 4400, 5800, 7000, 7600, 8250]) {
      const mix = computeSampleBandMix(testRpm, E60_SAMPLE_BANDS);
      expect(mix).toHaveLength(E60_SAMPLE_BANDS.length);
      const energy = mix.reduce((sum, entry) => sum + entry.gain * entry.gain, 0);
      expect(energy).toBeCloseTo(1.0, 5);
      for (const entry of mix) {
        expect(entry.playbackRate).toBeGreaterThanOrEqual(0.65);
        expect(entry.playbackRate).toBeLessThanOrEqual(1.6);
      }
    }

    // Idle band dominates at 800 RPM; top band dominates at 8400 RPM
    expect(computeSampleBandMix(800, E60_SAMPLE_BANDS)[0].gain).toBe(1);
    expect(computeSampleBandMix(8400, E60_SAMPLE_BANDS)[E60_SAMPLE_BANDS.length - 1].gain).toBe(1);
  });

  it('keeps E60 loudness strictly louder on throttle and monotonic with RPM (never dips on gas or swells on idle return)', () => {
    const rpms = [850, 1500, 2500, 3500, 4500, 6000, 8250];
    let prevOn = 0;
    let prevOff = 0;
    for (const r of rpms) {
      const gOn = computeE60BusGain(r, REDLINE_RPM, true, false);
      const gOff = computeE60BusGain(r, REDLINE_RPM, false, false);
      expect(gOn).toBeGreaterThan(gOff * 1.65);
      expect(gOn).toBeGreaterThanOrEqual(prevOn);
      expect(gOff).toBeGreaterThanOrEqual(prevOff);
      prevOn = gOn;
      prevOff = gOff;
    }
  });

  it('supports manual shifting with rev limiter & shift torque cut, plus realistic reverse gear', () => {
    // 1. Manual 1st gear hits rev limiter without auto-shifting to 2nd
    let st: DrivingPhysicsState = { rpm: 1400, speedKmh: 10, gear: 1, flameTrigger: 0, shiftCutTimer: 0 };
    for (let i = 0; i < 120; i++) {
      st = stepDrivingPhysics(st, 'mountain', true, 0.04, 8250, 507, true, false, undefined, 1.0, {
        transmissionMode: 'manual',
        disableAutoCreep: true,
      });
    }
    expect(st.gear).toBe(1);
    expect(st.revLimiterActive).toBe(true);
    expect(st.speedKmh).toBeLessThanOrEqual(70);

    // 2. Manual upshift triggers gear 2 + crisp shift torque cut timer
    st = stepDrivingPhysics(st, 'mountain', true, 0.02, 8250, 507, true, false, undefined, 1.0, {
      transmissionMode: 'manual',
      manualShiftCommand: 1,
      disableAutoCreep: true,
    });
    expect(st.gear).toBe(2);
    expect(st.shiftCutTimer).toBeGreaterThan(0.05);

    // 3. Holding brake at standstill with allowReverse engages Reverse gear (-1) and moves backward (<0 km/h)
    let rev: DrivingPhysicsState = { rpm: 850, speedKmh: 0, gear: 0, flameTrigger: 0, reverseHoldTimer: 0 };
    for (let i = 0; i < 30; i++) {
      rev = stepDrivingPhysics(rev, 'mountain', false, 0.04, 8250, 507, true, true, undefined, 1.0, {
        transmissionMode: 'auto',
        allowReverse: true,
        disableAutoCreep: true,
      });
    }
    expect(rev.gear).toBe(-1);
    expect(rev.speedKmh).toBeLessThan(-10);
  });

  it('synthesizes synchronized wind (120+ km/h), slip-driven tire screech, gravel shoulder & barrier scrape audio mixes', () => {
    // Low-speed calm asphalt cruise: silent wind, screech, gravel, scrape
    const calm = computeRoadAudioMix(70, 0.05, false, 0, 0.04, 0, 'asphalt');
    expect(calm.windGain).toBeLessThan(0.001);
    expect(calm.tireScreechGain).toBeLessThan(0.001);
    expect(calm.gravelGain).toBeLessThan(0.001);
    expect(calm.scrapeGain).toBeLessThan(0.001);

    // High-speed 220 km/h run: audible aerodynamic wind whoosh
    const fast = computeRoadAudioMix(220, 0.1, false, 0, 0.05, 0, 'asphalt');
    expect(fast.windGain).toBeGreaterThan(0.04);
    expect(fast.windHz).toBeGreaterThan(700);

    // Hard drift with high tireSlipRatio: loud resonant tire screech
    const drift = computeRoadAudioMix(95, 0.9, false, 0, 0.95, 0.85, 'asphalt');
    expect(drift.tireScreechGain).toBeGreaterThan(0.07);
    expect(drift.tireScreechHz).toBeGreaterThan(1100);

    // Off-road gravel shoulder rumble
    const gravel = computeRoadAudioMix(85, 0.2, false, 0, 0.2, 0, 'gravel');
    expect(gravel.gravelGain).toBeGreaterThan(0.08);

    // Barrier scrape metallic hiss
    const scrape = computeRoadAudioMix(110, 0.4, false, 0.75, 0.1, 0, 'asphalt');
    expect(scrape.scrapeGain).toBeGreaterThan(0.08);
  });

  it('produces gradual two-stage FH5 tire audio: silent <6°, soft rubber scrub at 6°–12°, and progressive screech above 12°', () => {
    const grip = computeRoadAudioMix(100, 0.25, false, 0, 0.1, 0, 'asphalt', 3.5);
    const limitScrub = computeRoadAudioMix(100, 0.65, false, 0, 0.35, 0.05, 'asphalt', 9.5);
    const midDrift = computeRoadAudioMix(100, 0.85, false, 0, 0.65, 0.45, 'asphalt', 18);
    const deepDrift = computeRoadAudioMix(100, 0.95, false, 0, 0.95, 0.82, 'asphalt', 30);

    // Below 6°: both scrub and screech remain silent
    expect(grip.tireScrubGain).toBeLessThan(0.001);
    expect(grip.tireScreechGain).toBeLessThan(0.001);

    // 6°–12°: soft rubber scrub whisper is clearly audible while loud screech stays quiet
    expect(limitScrub.tireScrubGain).toBeGreaterThan(0.02);
    expect(limitScrub.tireScreechGain).toBeLessThan(0.002);

    // Above 12°: screech rises gradually with slip angle without an abrupt binary snap
    expect(midDrift.tireScreechGain).toBeGreaterThan(0.02);
    expect(deepDrift.tireScreechGain).toBeGreaterThan(midDrift.tireScreechGain * 1.6);
    expect(deepDrift.tireScreechHz).toBeGreaterThan(midDrift.tireScreechHz);
  });

  it('guards road audio mixer against NaN, Infinity, and negative inputs without producing invalid frequencies or gains', () => {
    const safe = computeRoadAudioMix(
      Number.NaN,
      Number.POSITIVE_INFINITY,
      false,
      Number.NEGATIVE_INFINITY,
      Number.NaN,
      -5,
      'asphalt',
      Number.NaN,
    );
    for (const val of Object.values(safe)) {
      expect(Number.isFinite(val)).toBe(true);
      expect(val).toBeGreaterThan(0);
    }
  });
});
