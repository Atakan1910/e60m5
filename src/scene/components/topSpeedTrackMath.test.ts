import { describe, expect, it } from 'vitest';
import type { RoadCurveSample, RoadWorldProjection } from './highwayCurveMath';
import {
  TOP_SPEED_DISTANCE_MARKERS_M,
  TOP_SPEED_TRACK_LENGTH_M,
  TopSpeedTrackCourse,
  createEmptyDragyBest,
  createInitialDragyState,
  stepDragyTelemetry,
} from './topSpeedTrackMath';

describe('Top Speed / Drag Strip Course & Dragy Telemetry Engine', () => {
  it('guarantees strictly zero curvature, zero grade, zero banking, and flat surface across 10+ km', () => {
    const track = new TopSpeedTrackCourse();
    expect(track.nominalLengthM).toBeGreaterThanOrEqual(10_000);
    expect(TOP_SPEED_DISTANCE_MARKERS_M).toEqual([100, 200, 400, 1000, 2000, 3000, 5000]);

    const s: RoadCurveSample = { x: 0, y: 0, z: 0, heading: 0, curvature: 0, bank: 0, grade: 0 };
    const p: RoadWorldProjection = {
      worldS: 0,
      signedDist: 0,
      centerX: 0,
      centerY: 0,
      centerZ: 0,
      roadHeading: 0,
      roadBank: 0,
      roadGrade: 0,
      curvature: 0,
      surfaceY: 0,
      normalX: 0,
      normalY: 1,
      normalZ: 0,
      leftX: 1,
      leftZ: 0,
    };

    for (let z = -100; z <= TOP_SPEED_TRACK_LENGTH_M + 2000; z += 125) {
      track.sampleAtWorldS(z, s);
      expect(s.x).toBe(0);
      expect(s.y).toBe(0);
      expect(s.z).toBe(z);
      expect(s.heading).toBe(0);
      expect(s.curvature).toBe(0);
      expect(s.grade).toBe(0);
      expect(s.bank).toBe(0);

      track.projectWorldPoint(3.4, z, z, p);
      expect(p.worldS).toBe(z);
      expect(p.signedDist).toBeCloseTo(3.4, 6);
      expect(p.surfaceY).toBe(0);
      expect(p.curvature).toBe(0);
      expect(p.roadGrade).toBe(0);
      expect(p.roadBank).toBe(0);
      expect(p.normalX).toBe(0);
      expect(p.normalY).toBe(1);
      expect(p.normalZ).toBe(0);
      expect(track.sampleGroundHeight(-4.2, z, z)).toBe(0);
    }
  });

  it('accurately measures 0–100 km/h, 100–200 km/h, 0–400 m (with trap speed), and Vmax, then auto-rearms at standstill', () => {
    const dragy = createInitialDragyState();
    const best = createEmptyDragyBest();

    // 1. Stationary before launch: stays armed, does not start timer
    stepDragyTelemetry(dragy, best, 0.05, 0, 0, 0);
    expect(dragy.phase).toBe('armed');
    expect(dragy.zeroTo100Sec).toBeNull();

    // 2. Constant acceleration pull: a = 9.0 m/s² (32.4 km/h/s)
    // Exact analytical predictions:
    // - 0–100 km/h: 27.778 / 9.0 = 3.086 s
    // - 100–200 km/h: 27.778 / 9.0 = 3.086 s (total 6.173 s)
    // - 0–400 m: sqrt(2 * 400 / 9.0) = 9.428 s, trap speed = 9.0 * 9.428 * 3.6 = 305.5 km/h
    const aMps2 = 9.0;
    const dt = 0.02;
    let vMps = 0;
    let z = 0;
    for (let step = 0; step < 520; step++) {
      vMps += aMps2 * dt;
      z += vMps * dt;
      stepDragyTelemetry(dragy, best, dt, vMps * 3.6, 0, z);
    }

    expect(dragy.phase).toBe('running');
    expect(dragy.zeroTo100Sec).not.toBeNull();
    expect(dragy.zeroTo100Sec!).toBeCloseTo(3.09, 1);
    expect(dragy.hundredTo200Sec).not.toBeNull();
    expect(dragy.hundredTo200Sec!).toBeCloseTo(3.09, 1);
    expect(dragy.quarterMileSec).not.toBeNull();
    expect(dragy.quarterMileSec!).toBeCloseTo(9.43, 1);
    expect(dragy.quarterMileTrapKmh).not.toBeNull();
    expect(dragy.quarterMileTrapKmh!).toBeGreaterThan(295);
    expect(dragy.quarterMileTrapKmh!).toBeLessThan(315);
    expect(dragy.vmaxKmh).toBeGreaterThan(320);

    // Personal Best record updated automatically
    expect(best.zeroTo100Sec).toBeCloseTo(3.09, 1);
    expect(best.hundredTo200Sec).toBeCloseTo(3.09, 1);
    expect(best.quarterMileSec).toBeCloseTo(9.43, 1);
    expect(best.vmaxKmh).toBeGreaterThan(320);

    // 3. Come to a full stop for 0.5 s -> auto re-arms while preserving previous splits until next roll-out!
    for (let i = 0; i < 30; i++) {
      stepDragyTelemetry(dragy, best, 0.02, 0, 0, z);
    }
    expect(dragy.phase).toBe('armed');
    expect(dragy.zeroTo100Sec).not.toBeNull();

    // 4. Faster second launch (a = 12.0 m/s² -> 0-100 in ~2.31 s) clears old run and beats PB!
    let v2 = 0;
    let z2 = z;
    for (let step = 0; step < 260; step++) {
      v2 += 12.0 * dt;
      z2 += v2 * dt;
      stepDragyTelemetry(dragy, best, dt, v2 * 3.6, 0, z2);
    }
    expect(dragy.phase).toBe('running');
    expect(dragy.zeroTo100Sec!).toBeCloseTo(2.31, 1);
    expect(best.zeroTo100Sec!).toBeCloseTo(2.31, 1);
  });
});
