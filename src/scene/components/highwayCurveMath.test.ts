import { describe, expect, it } from 'vitest';
import {
  HIGHWAY_ROAD_MAX_REL_S,
  HIGHWAY_ROAD_MIN_REL_S,
  HighwayCourse,
  quinticSmooth,
  type RoadCurveSample,
} from './highwayCurveMath';

describe('HighwayCourse non-repeating procedural curve engine', () => {
  it('anchors relS = 0 exactly at origin with zero heading and integrates continuous curves ahead and behind', () => {
    const course = new HighwayCourse(4242);
    course.buildFrame(180);

    const out: RoadCurveSample = { x: 0, y: 0, z: 0, heading: 0, curvature: 0, bank: 0, grade: 0 };
    course.sampleAtRelS(0, out);
    expect(out.x).toBeCloseTo(0, 5);
    expect(out.y).toBeCloseTo(0, 5);
    expect(out.z).toBeCloseTo(0, 5);
    expect(out.heading).toBeCloseTo(0, 5);

    const ahead = course.sampleAtRelS(120, { ...out });
    const behind = course.sampleAtRelS(-40, { ...out });
    expect(ahead.z).toBeGreaterThan(80);
    expect(behind.z).toBeLessThan(-25);
    // Curve bends laterally away from pure straight line
    expect(Math.abs(ahead.x)).toBeGreaterThan(2.5);
  });

  it('generates varied non-repeating motorway curve archetypes over long distances without repeating consecutive identical kinds and keeps memory O(1)', () => {
    const course = new HighwayCourse(98765);
    const seenByIdx = new Map<number, string>();
    for (let s = 0; s <= 5200; s += 200) {
      course.ensureAhead(s);
      for (const seg of course.getSegments()) {
        seenByIdx.set(seg.index, seg.kind);
      }
    }
    const orderedKinds = Array.from(seenByIdx.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, kind]) => kind);
    expect(orderedKinds.length).toBeGreaterThan(22);

    const uniqueKinds = new Set(orderedKinds);
    // Must include rich variety of curve types (gentle, sweeper, tight, chicane, double_apex, straight)
    expect(uniqueKinds.size).toBeGreaterThanOrEqual(7);

    // No two consecutive segments share the exact same kind
    for (let i = 1; i < orderedKinds.length; i++) {
      expect(orderedKinds[i]).not.toBe(orderedKinds[i - 1]);
    }

    // Active segment window stays O(1) bounded after 5+ km of driving
    expect(course.getSegments().length).toBeLessThanOrEqual(12);
  });

  it('produces genuinely different road layouts for different session seeds and banks outside edge up into corners', () => {
    const a = new HighwayCourse(101);
    const b = new HighwayCourse(20202);
    a.buildFrame(420);
    b.buildFrame(420);
    const sa = a.sampleAtRelS(120, { x: 0, y: 0, z: 0, heading: 0, curvature: 0, bank: 0, grade: 0 });
    const sb = b.sampleAtRelS(120, { x: 0, y: 0, z: 0, heading: 0, curvature: 0, bank: 0, grade: 0 });
    expect(Math.abs(sa.x - sb.x) + Math.abs(sa.heading - sb.heading)).toBeGreaterThan(0.5);

    // Verify banking opposes curvature sign so outside edge rises on both left and right corners
    for (let s = 100; s <= 1500; s += 25) {
      const sample = a.sampleRawAtWorldS(s);
      if (sample.curvature > 0.001) expect(sample.bank).toBeLessThan(0);
      if (sample.curvature < -0.001) expect(sample.bank).toBeGreaterThan(0);
    }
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
});
