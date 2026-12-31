import { describe, expect, it } from 'vitest';
import {
  AUTOBAHN_MAX_CURVATURE,
  AUTOBAHN_MAX_GRADE,
  HIGHWAY_ROAD_MAX_REL_S,
  HIGHWAY_ROAD_MIN_REL_S,
  HighwayCourse,
  quinticSmooth,
  type RoadCurveSample,
} from './highwayCurveMath';

describe('HighwayCourse German Autobahn High-Speed Motorway Engine', () => {
  it('anchors relS = 0 at origin and delivers a >= 75% dead-straight Autobahn layout with 2-4 km uninterrupted straights and ultra-low 300+ km/h curve curvature', () => {
    const course = new HighwayCourse(4242, 'highway');
    course.buildFrame(0);

    const out: RoadCurveSample = { x: 0, y: 0, z: 0, heading: 0, curvature: 0, bank: 0, grade: 0 };
    course.sampleAtRelS(0, out);
    expect(out.x).toBeCloseTo(0, 5);
    expect(out.y).toBeCloseTo(0, 5);
    expect(out.z).toBeCloseTo(0, 5);
    expect(out.heading).toBeCloseTo(0, 5);

    // Sample 24 km of Autobahn at 25 m resolution to verify straight ratio, curvature cap, and gentle grade cap!
    let totalSamples = 0;
    let straightSamples = 0;
    let maxAbsCurv = 0;
    let maxAbsGrade = 0;
    let longestStraightRunM = 0;
    let currentStraightRunM = 0;

    const stepM = 25;
    for (let s = 0; s <= 24_000; s += stepM) {
      const raw = course.sampleRawAtWorldS(s);
      totalSamples++;
      const absK = Math.abs(raw.curvature);
      const absG = Math.abs(raw.grade);
      if (absK > maxAbsCurv) maxAbsCurv = absK;
      if (absG > maxAbsGrade) maxAbsGrade = absG;

      if (absK < 1e-4) {
        straightSamples++;
        currentStraightRunM += stepM;
        if (currentStraightRunM > longestStraightRunM) {
          longestStraightRunM = currentStraightRunM;
        }
      } else {
        currentStraightRunM = 0;
      }

      // Banking always opposes curvature sign so outside edge rises gently into every sweep
      if (raw.curvature > 1e-4) expect(raw.bank).toBeLessThan(0);
      if (raw.curvature < -1e-4) expect(raw.bank).toBeGreaterThan(0);
    }

    const straightRatio = straightSamples / totalSamples;
    // At least 75% of the Autobahn is dead straight (|curvature| < 1e-4) with >= 2 km straightaways!
    expect(straightRatio).toBeGreaterThanOrEqual(0.75);
    expect(longestStraightRunM).toBeGreaterThanOrEqual(2000);
    // Remaining curves stay ultra-wide (R >= 870 m -> flat-out 300+ km/h) with gentle <= ±2% grades
    expect(maxAbsCurv).toBeGreaterThan(0.0004);
    expect(maxAbsCurv).toBeLessThanOrEqual(AUTOBAHN_MAX_CURVATURE + 1e-6);
    expect(maxAbsGrade).toBeLessThanOrEqual(AUTOBAHN_MAX_GRADE + 0.002);
  });

  it('keeps segment memory O(1) bounded over 20+ km and generates varied sweepers without repeating consecutive identical kinds', () => {
    const course = new HighwayCourse(98765, 'highway');
    const seenByIdx = new Map<number, string>();
    for (let s = 0; s <= 22_000; s += 500) {
      course.ensureAhead(s);
      for (const seg of course.getSegments()) {
        seenByIdx.set(seg.index, seg.kind);
      }
    }
    const orderedKinds = Array.from(seenByIdx.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, kind]) => kind);
    expect(orderedKinds.length).toBeGreaterThan(10);

    for (let i = 1; i < orderedKinds.length; i++) {
      expect(orderedKinds[i]).not.toBe(orderedKinds[i - 1]);
    }

    // Active segment window stays O(1) bounded after 22+ km of driving
    expect(course.getSegments().length).toBeLessThanOrEqual(12);
  });

  it('produces genuinely different Autobahn layouts across distinct session seeds', () => {
    const a = new HighwayCourse(101, 'highway');
    const b = new HighwayCourse(20202, 'highway');
    // Sample inside the first sweeper zone after the opening 2.6 km straightaway
    const sa = a.sampleRawAtWorldS(2900);
    const sb = b.sampleRawAtWorldS(2900);
    expect(Math.abs(sa.curvature - sb.curvature) + Math.abs(sa.grade - sb.grade)).toBeGreaterThan(0.0001);
  });

  it('keeps quintic smoothstep C2-bounded and clamps out-of-range LUT queries safely', () => {
    expect(quinticSmooth(-0.5)).toBe(0);
    expect(quinticSmooth(0.5)).toBeCloseTo(0.5, 6);
    expect(quinticSmooth(1.5)).toBe(1);

    const course = new HighwayCourse(77);
    course.buildFrame(0);
    const lo = course.sampleAtRelS(HIGHWAY_ROAD_MIN_REL_S - 100, {
      x: 0, y: 0, z: 0, heading: 0, curvature: 0, bank: 0, grade: 0,
    });
    const hi = course.sampleAtRelS(HIGHWAY_ROAD_MAX_REL_S + 100, {
      x: 0, y: 0, z: 0, heading: 0, curvature: 0, bank: 0, grade: 0,
    });
    expect(Number.isFinite(lo.z)).toBe(true);
    expect(Number.isFinite(hi.z)).toBe(true);
  });

  it('generates tighter alpine mountain pass curves, stronger elevation grades, and smooth altitude readings in mountain profile', () => {
    const mountain = new HighwayCourse(5150, 'mountain');
    expect(mountain.getProfile()).toBe('mountain');

    let peakCurvature = 0;
    let peakGrade = 0;
    const altitudes = new Set<number>();
    for (let s = 0; s <= 2400; s += 20) {
      const sample = mountain.sampleRawAtWorldS(s);
      peakCurvature = Math.max(peakCurvature, Math.abs(sample.curvature));
      peakGrade = Math.max(peakGrade, Math.abs(sample.grade));
      altitudes.add(mountain.sampleAltitudeMeters(s));
    }

    expect(peakCurvature).toBeGreaterThan(0.0085);
    expect(peakGrade).toBeGreaterThan(0.025);
    expect(altitudes.size).toBeGreaterThan(15);
    expect(mountain.getSegments().length).toBeLessThanOrEqual(14);
  });
});
