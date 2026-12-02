import { describe, expect, it } from 'vitest';
import {
  IDLE_RPM,
  REDLINE_RPM,
  computeV10FiringFrequency,
  stepEngineRpm,
} from './v10EngineAudio';

describe('S85 V10 Engine Audio Math', () => {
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
});
