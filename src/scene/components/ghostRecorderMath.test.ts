import { describe, expect, it } from 'vitest';
import {
  GHOST_SAMPLE_DT,
  GhostRecorder,
  computeGhostDeltaAtWorldS,
  computeGhostDistanceFade,
  deserializeGhostRecording,
  isNewBestGhost,
  sampleGhostAtTime,
  serializeGhostRecording,
  type GhostDeltaResult,
  type GhostSample,
} from './ghostRecorderMath';

describe('Zero-GC Ghost Car Recorder, Playback Interpolation & Delta', () => {
  it('records fixed 20 Hz samples into pre-allocated Float32Array and interpolates smoothly between frames', () => {
    const rec = new GhostRecorder(200);
    // Simulate 1.0 second at 60 Hz (dt = 1/60); 20 Hz recorder should capture ~20 samples
    let t = 0;
    const dt = 1 / 60;
    for (let i = 0; i < 60; i++) {
      const worldS = t * 40; // 40 m/s = 144 km/h
      const latX = Math.sin(t * 2) * 1.5;
      const yaw = -0.15 * t;
      rec.recordStep(dt, t, worldS, latX, yaw, -0.02, 0.04, 0.35, 144);
      t += dt;
    }
    rec.appendFinalSample(1.0, 40, Math.sin(2) * 1.5, -0.15, -0.02, 0.04, 0.35, 144);
    expect(rec.sampleCount).toBeGreaterThanOrEqual(19);
    expect(rec.sampleCount).toBeLessThanOrEqual(23);

    const finalized = rec.finalize('mountain_6400', 'e60-m5', 1.0, [0.33, 0.33, 0.34], 144);

    // Mid-sample interpolation at t = 0.525s (between two 20 Hz ticks)
    const out: GhostSample = {
      timeSec: 0,
      worldS: 0,
      lateralOffset: 0,
      yaw: 0,
      pitch: 0,
      roll: 0,
      steerAngle: 0,
      speedKmh: 0,
    };
    expect(sampleGhostAtTime(finalized, 0.525, out)).toBe(true);
    expect(out.worldS).toBeCloseTo(21.0, 0);
    expect(out.speedKmh).toBeCloseTo(144, 1);
    expect(out.yaw).toBeCloseTo(-0.15 * 0.525, 2);
  });

  it('computes accurate negative (ahead) and positive (behind) time/speed deltas at identical worldS', () => {
    const rec = new GhostRecorder(64);
    for (let i = 0; i <= 20; i++) {
      const t = i * GHOST_SAMPLE_DT;
      rec.recordStep(GHOST_SAMPLE_DT, t, t * 50, 0, 0, 0, 0, 0, 180);
    }
    const ghost = rec.finalize('mountain_6400', 'e60-m5', 1.0, [0.33, 0.33, 0.34], 180);
    const delta: GhostDeltaResult = { timeDeltaSec: 0, speedDeltaKmh: 0, valid: false };

    // Ghost reaches 25m at t=0.50s -> player reaching 25m at t=0.40s is -0.10s AHEAD!
    computeGhostDeltaAtWorldS(ghost, 0.4, 25, 195, delta);
    expect(delta.valid).toBe(true);
    expect(delta.timeDeltaSec).toBeCloseTo(-0.1, 2);
    expect(delta.speedDeltaKmh).toBeCloseTo(15, 1);

    // Player reaching 25m at t=0.65s is +0.15s BEHIND!
    computeGhostDeltaAtWorldS(ghost, 0.65, 25, 160, delta);
    expect(delta.timeDeltaSec).toBeCloseTo(0.15, 2);
    expect(delta.speedDeltaKmh).toBeCloseTo(-20, 1);
  });

  it('compares best runs accurately and round-trips compact Int16+Base64 serialization cleanly', () => {
    const rec = new GhostRecorder(100);
    for (let i = 0; i <= 40; i++) {
      const t = i * 0.05;
      rec.recordStep(0.05, t, t * 35, -1.25, -0.18, 0.02, -0.05, 0.42, 126);
    }
    const orig = rec.finalize('mountain_6400', 'e60-m5', 182.45, [59.1, 61.2, 62.15], 248);

    expect(isNewBestGhost(190, null)).toBe(true);
    expect(isNewBestGhost(178.2, orig)).toBe(true);
    expect(isNewBestGhost(185.0, orig)).toBe(false);

    const packed = serializeGhostRecording(orig);
    const unpacked = deserializeGhostRecording(packed);
    expect(unpacked).not.toBeNull();
    expect(unpacked!.routeId).toBe('mountain_6400');
    expect(unpacked!.carId).toBe('e60-m5');
    expect(unpacked!.totalTimeSec).toBeCloseTo(182.45, 2);
    expect(unpacked!.sectorTimesSec[1]).toBeCloseTo(61.2, 2);
    expect(unpacked!.sampleCount).toBe(orig.sampleCount);

    const sOut: GhostSample = {
      timeSec: 0,
      worldS: 0,
      lateralOffset: 0,
      yaw: 0,
      pitch: 0,
      roll: 0,
      steerAngle: 0,
      speedKmh: 0,
    };
    sampleGhostAtTime(unpacked!, 1.0, sOut);
    expect(sOut.worldS).toBeCloseTo(35.0, 0);
    expect(sOut.lateralOffset).toBeCloseTo(-1.25, 2);
    expect(sOut.speedKmh).toBeCloseTo(126, 0);
  });

  it('fades hologram opacity smoothly down when ghost overlaps player car', () => {
    expect(computeGhostDistanceFade(0.5)).toBeCloseTo(0.14, 2);
    expect(computeGhostDistanceFade(12.0)).toBe(1.0);
    const mid = computeGhostDistanceFade(5.5);
    expect(mid).toBeGreaterThan(0.2);
    expect(mid).toBeLessThan(0.9);
  });
});
