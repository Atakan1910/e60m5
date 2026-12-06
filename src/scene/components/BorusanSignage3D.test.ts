import { describe, expect, it } from 'vitest';
import { buildChannelTextGeometries } from './BorusanSignage3D';

describe('BorusanSignage3D channel-letter builder', () => {
  it('builds valid non-empty 3D ExtrudeGeometry glyphs for BORUSAN OTOMOTİV', () => {
    const built = buildChannelTextGeometries('BORUSAN OTOMOTİV', 0.43, 0.105, 0.145);

    // 7 letters in BORUSAN + 8 letters in OTOMOTİV = 15 extruded glyphs
    expect(built.geometries).toHaveLength(15);
    expect(built.totalWidth).toBeGreaterThan(4.5);
    expect(built.totalWidth).toBeLessThan(6.5);

    let prevX = -1;
    for (const item of built.geometries) {
      expect(item.x).toBeGreaterThan(prevX);
      prevX = item.x;

      const pos = item.geometry.getAttribute('position');
      expect(pos.count).toBeGreaterThan(12);
      for (let i = 0; i < pos.count; i++) {
        expect(Number.isFinite(pos.getX(i))).toBe(true);
        expect(Number.isFinite(pos.getY(i))).toBe(true);
        expect(Number.isFinite(pos.getZ(i))).toBe(true);
      }

      item.geometry.computeBoundingBox();
      expect(item.geometry.boundingBox).not.toBeNull();
      const box = item.geometry.boundingBox!;
      expect(box.max.x - box.min.x).toBeGreaterThan(0.05);
      expect(box.max.y - box.min.y).toBeGreaterThan(0.38);
      expect(box.max.z - box.min.z).toBeGreaterThan(0.08);
      item.geometry.dispose();
    }
  });

  it('fits BORUSAN and OTOMOTİV cleanly inside the 1.24m pylon cassette width', () => {
    const line1 = buildChannelTextGeometries('BORUSAN', 0.165, 0.032, 0.14);
    const line2 = buildChannelTextGeometries('OTOMOTİV', 0.118, 0.026, 0.18);

    expect(line1.totalWidth).toBeLessThan(1.1);
    expect(line2.totalWidth).toBeLessThan(1.0);

    for (const item of [...line1.geometries, ...line2.geometries]) {
      item.geometry.dispose();
    }
  });
});
