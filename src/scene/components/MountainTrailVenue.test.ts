import { describe, expect, it } from 'vitest';
import type * as THREE from 'three';
import type { RoadCurveSample } from './highwayCurveMath';
import { MOUNTAIN_ROUTE_LENGTH_M, activeMountainRoute } from './mountainRouteMath';
import {
  MOUNTAIN_ROAD_EDGE_X,
  MOUNTAIN_ROAD_HALF_WIDTH,
  MOUNTAIN_TERRAIN_SKIRT_DEPTH,
  evaluateBankedRoadEdgeY,
} from './mountainTerrainMath';
import {
  LEFT_TERRAIN_STATION_COUNT,
  RIGHT_TERRAIN_STATION_COUNT,
  TRAIL_SLICE_COUNT,
  createSplitTerrainGeometries,
  sampleMountainSlopeY,
  updateSplitTerrainGeometries,
} from './MountainTrailVenue';

describe('MountainTrailVenue split cliff/valley terrain geometry & anti-clipping invariants', () => {
  it('rises steeply up the rocky mountain cliff (+X) and drops sharply into the deep valley abyss (-X)', () => {
    const roadEdgeLeft = sampleMountainSlopeY(MOUNTAIN_ROAD_EDGE_X);
    const midCliff = sampleMountainSlopeY(18.0);
    const highRidge = sampleMountainSlopeY(60.0);

    expect(midCliff).toBeGreaterThan(roadEdgeLeft + 7.0);
    expect(highRidge).toBeGreaterThan(midCliff + 20.0);

    const roadEdgeRight = sampleMountainSlopeY(-MOUNTAIN_ROAD_EDGE_X);
    const valleyDrop = sampleMountainSlopeY(-25.0);
    const deepAbyss = sampleMountainSlopeY(-90.0);

    expect(valleyDrop).toBeLessThan(roadEdgeRight - 9.0);
    expect(deepAbyss).toBeLessThan(valleyDrop - 15.0);
  });

  it('maintains steep cliff (+X) and deep drop-off (-X) across all 5 scaled biomes (0..6.4 km)', () => {
    const biomeSamples = [400, 1800, 3200, 4500, 5900];
    for (const s of biomeSamples) {
      const cliffY = sampleMountainSlopeY(32.0, s);
      const abyssY = sampleMountainSlopeY(-38.0, s);
      expect(cliffY).toBeGreaterThan(13.0);
      expect(abyssY).toBeLessThan(-15.0);
    }

    // Sarp Kayalık (biome 4) features the steepest cliff & deepest abyss drop
    expect(sampleMountainSlopeY(32.0, 4500)).toBeGreaterThan(sampleMountainSlopeY(32.0, 400));
    expect(sampleMountainSlopeY(-38.0, 4500)).toBeLessThan(sampleMountainSlopeY(-38.0, 400));
  });

  it('leaves ZERO terrain vertices inside the paved roadbed and locks terrain inner edge Y <= road edge Y across the entire 0..6.4 km route', () => {
    const { terrainLeft, terrainRight } = createSplitTerrainGeometries(TRAIL_SLICE_COUNT);
    const scratch: RoadCurveSample = { x: 0, y: 0, z: 0, heading: 0, curvature: 0, bank: 0, grade: 0 };
    const roadCheck: RoadCurveSample = { x: 0, y: 0, z: 0, heading: 0, curvature: 0, bank: 0, grade: 0 };

    // Sweep the full 6,400 m stage in overlapping 320 m windows to test every curve, hairpin, grade & biome
    const windowSpan = 320;
    for (let winStart = 0; winStart < MOUNTAIN_ROUTE_LENGTH_M; winStart += windowSpan) {
      const winEnd = Math.min(MOUNTAIN_ROUTE_LENGTH_M, winStart + windowSpan);
      updateSplitTerrainGeometries(
        terrainLeft,
        terrainRight,
        TRAIL_SLICE_COUNT,
        winStart,
        winEnd,
        scratch,
        6,
      );

      const lPos = (terrainLeft.getAttribute('position') as THREE.BufferAttribute).array as Float32Array;
      const lNorm = (terrainLeft.getAttribute('normal') as THREE.BufferAttribute).array as Float32Array;
      const rPos = (terrainRight.getAttribute('position') as THREE.BufferAttribute).array as Float32Array;
      const rNorm = (terrainRight.getAttribute('normal') as THREE.BufferAttribute).array as Float32Array;

      for (let i = 0; i <= TRAIL_SLICE_COUNT; i++) {
        const worldS = winStart + (i / TRAIL_SLICE_COUNT) * (winEnd - winStart);
        activeMountainRoute.sampleAtWorldS(worldS, roadCheck);
        const cosH = Math.cos(roadCheck.heading);
        const sinH = Math.sin(roadCheck.heading);
        const cosB = Math.cos(roadCheck.bank);

        const roadEdgeLeftY = roadCheck.y + evaluateBankedRoadEdgeY('left', roadCheck.bank);
        const roadEdgeRightY = roadCheck.y + evaluateBankedRoadEdgeY('right', roadCheck.bank);

        // Left terrain strip: seam vertex is j = LEFT_TERRAIN_STATION_COUNT - 2, downward skirt is j = LEFT_TERRAIN_STATION_COUNT - 1
        const lSeamIdx = (i * LEFT_TERRAIN_STATION_COUNT + (LEFT_TERRAIN_STATION_COUNT - 2)) * 3;
        const lSkirtIdx = (i * LEFT_TERRAIN_STATION_COUNT + (LEFT_TERRAIN_STATION_COUNT - 1)) * 3;
        expect(lPos[lSeamIdx + 1]).toBeLessThanOrEqual(roadEdgeLeftY + 1e-4);
        expect(lPos[lSeamIdx + 1]).toBeCloseTo(roadEdgeLeftY, 3);
        expect(lPos[lSkirtIdx + 1]).toBeLessThan(roadEdgeLeftY - MOUNTAIN_TERRAIN_SKIRT_DEPTH * 0.8);

        // Right terrain strip: downward skirt is j = 0, seam vertex is j = 1
        const rSkirtIdx = (i * RIGHT_TERRAIN_STATION_COUNT + 0) * 3;
        const rSeamIdx = (i * RIGHT_TERRAIN_STATION_COUNT + 1) * 3;
        expect(rPos[rSeamIdx + 1]).toBeLessThanOrEqual(roadEdgeRightY + 1e-4);
        expect(rPos[rSeamIdx + 1]).toBeCloseTo(roadEdgeRightY, 3);
        expect(rPos[rSkirtIdx + 1]).toBeLessThan(roadEdgeRightY - MOUNTAIN_TERRAIN_SKIRT_DEPTH * 0.8);

        // Every vertex in both terrain meshes MUST stay completely outside the paved asphalt (|u| > 4.2 m)
        // and outside the shoulder edge (|u| >= 5.6*cosB - 0.03) — ZERO terrain triangles under road/shoulder!
        const minEdgeLateral = MOUNTAIN_ROAD_EDGE_X * cosB - 0.03;
        for (let j = 0; j < LEFT_TERRAIN_STATION_COUNT; j++) {
          const o = (i * LEFT_TERRAIN_STATION_COUNT + j) * 3;
          const latU = (lPos[o] - roadCheck.x) * cosH - (lPos[o + 2] - roadCheck.z) * sinH;
          expect(latU).toBeGreaterThan(MOUNTAIN_ROAD_HALF_WIDTH + 1.0);
          expect(latU).toBeGreaterThanOrEqual(minEdgeLateral);
        }
        for (let j = 0; j < RIGHT_TERRAIN_STATION_COUNT; j++) {
          const o = (i * RIGHT_TERRAIN_STATION_COUNT + j) * 3;
          const latU = (rPos[o] - roadCheck.x) * cosH - (rPos[o + 2] - roadCheck.z) * sinH;
          expect(latU).toBeLessThan(-(MOUNTAIN_ROAD_HALF_WIDTH + 1.0));
          expect(latU).toBeLessThanOrEqual(-minEdgeLateral);
        }

        // FrontSide CCW winding produces upward-facing (+Y) normals across interior slope vertices
        if (i > 0 && i < TRAIL_SLICE_COUNT) {
          const lSlopeNormIdx = (i * LEFT_TERRAIN_STATION_COUNT + 3) * 3;
          const rSlopeNormIdx = (i * RIGHT_TERRAIN_STATION_COUNT + 4) * 3;
          expect(lNorm[lSlopeNormIdx + 1]).toBeGreaterThan(0.2);
          expect(rNorm[rSlopeNormIdx + 1]).toBeGreaterThan(0.2);
        }
      }
    }

    terrainLeft.dispose();
    terrainRight.dispose();
  });
});
