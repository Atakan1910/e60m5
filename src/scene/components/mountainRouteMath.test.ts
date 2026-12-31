import { describe, expect, it } from 'vitest';
import type { RoadCurveSample, RoadWorldProjection } from './highwayCurveMath';
import { MOUNTAIN_LANE_XS } from './highwayTrafficMath';
import {
  MOUNTAIN_FINISH_S,
  MOUNTAIN_MAX_BANK_RAD,
  MOUNTAIN_ROUTE_LENGTH_M,
  MOUNTAIN_START_ALTITUDE_M,
  MOUNTAIN_SUMMIT_ALTITUDE_M,
  MOUNTAIN_TUNNEL_END_S,
  MOUNTAIN_TUNNEL_START_S,
  MOUNTAIN_ZONES,
  MountainRouteCourse,
  SHARP_CURVE_CURVATURE_THRESHOLD,
  getMountainZoneAtS,
  getOutsideCurveSide,
  isInsideMountainTunnel,
  isSharpMountainCurve,
  lowerBoundByS,
  stepMountainFinishZone,
} from './mountainRouteMath';
import {
  MOUNTAIN_ROAD_EDGE_X,
  MOUNTAIN_ROAD_HALF_WIDTH,
  MOUNTAIN_SHOULDER_WIDTH,
  evaluateBankedRoadEdgeY,
  sampleMountainSurfaceOffsetY,
} from './mountainTerrainMath';

describe('MountainRouteCourse 6.4 km Handcrafted Alpine Stage', () => {
  it('spans a handcrafted 5–8 km non-repeating stage across 5 biomes with rock tunnel and organic vegetation only', () => {
    const route = new MountainRouteCourse(202605);
    expect(route.totalLengthM).toBeGreaterThanOrEqual(5_000);
    expect(route.totalLengthM).toBeLessThanOrEqual(8_000);
    expect(route.finishS).toBe(MOUNTAIN_FINISH_S);

    // 5 proportional biomes from Vadi Ormanı -> Sisli Zirve
    expect(MOUNTAIN_ZONES).toHaveLength(5);
    expect(getMountainZoneAtS(200).id).toBe('valley_forest');
    expect(getMountainZoneAtS(1800).id).toBe('rocky_pass');
    expect(getMountainZoneAtS(3000).id).toBe('dense_pine');
    expect(getMountainZoneAtS(4400).id).toBe('steep_crag');
    expect(getMountainZoneAtS(6000).id).toBe('misty_summit');

    // Rock tunnel lies cleanly inside Kayalık Geçit
    expect(isInsideMountainTunnel(MOUNTAIN_TUNNEL_START_S + 20)).toBe(true);
    expect(isInsideMountainTunnel(MOUNTAIN_TUNNEL_END_S + 50)).toBe(false);
    expect(getMountainZoneAtS(MOUNTAIN_TUNNEL_START_S + 40).id).toBe('rocky_pass');

    const startAlt = route.sampleAltitudeMeters(0);
    const summitAlt = route.sampleAltitudeMeters(MOUNTAIN_ROUTE_LENGTH_M);
    expect(startAlt).toBeCloseTo(MOUNTAIN_START_ALTITUDE_M, -1);
    expect(summitAlt).toBeCloseTo(MOUNTAIN_SUMMIT_ALTITUDE_M, -1);
    expect(summitAlt).toBeGreaterThan(startAlt + 900);

    // Organic sorted InstancedMesh catalogs (pines, boulders, bushes) with NO roadside houses/sign spam
    expect(route.trees.length).toBeGreaterThan(600);
    expect(route.boulders.length).toBeGreaterThan(400);
    expect(route.bushes.length).toBeGreaterThan(500);
    for (let i = 1; i < route.trees.length; i++) {
      expect(route.trees[i].s).toBeGreaterThanOrEqual(route.trees[i - 1].s);
    }

    const idx3k = lowerBoundByS(route.trees, 3_000);
    expect(route.trees[idx3k].s).toBeGreaterThanOrEqual(3_000);
  });

  it('includes hairpins, S-curves, steep climbs & descents, banking, and sharp-curve-only guardrail thresholds', () => {
    const route = new MountainRouteCourse(202605);
    let maxAbsCurv = 0;
    let maxPosGrade = 0;
    let minNegGrade = 0;
    let sharpSamples = 0;
    let gentleSamples = 0;

    for (let s = 0; s <= MOUNTAIN_ROUTE_LENGTH_M; s += 15) {
      const sample = route.sampleRawAtWorldS(s, 1);
      maxAbsCurv = Math.max(maxAbsCurv, Math.abs(sample.curvature));
      maxPosGrade = Math.max(maxPosGrade, sample.grade);
      minNegGrade = Math.min(minNegGrade, sample.grade);
      if (isSharpMountainCurve(sample.curvature)) sharpSamples++;
      else gentleSamples++;
    }

    expect(maxAbsCurv).toBeGreaterThanOrEqual(0.025); // true alpine hairpin U-turns
    expect(maxPosGrade).toBeGreaterThanOrEqual(0.09); // crisp uphill climbs
    expect(minNegGrade).toBeLessThanOrEqual(-0.07); // exhilarating downhill plunges
    expect(sharpSamples).toBeGreaterThan(20);
    expect(gentleSamples).toBeGreaterThan(sharpSamples); // guardrails/chevrons NOT spammed everywhere!

    expect(isSharpMountainCurve(SHARP_CURVE_CURVATURE_THRESHOLD + 0.001)).toBe(true);
    expect(isSharpMountainCurve(SHARP_CURVE_CURVATURE_THRESHOLD - 0.001)).toBe(false);
    // Left bend (+curvature) -> outside is right (-1); right bend (-curvature) -> outside is left (+1)
    expect(getOutsideCurveSide(0.015)).toBe(-1);
    expect(getOutsideCurveSide(-0.015)).toBe(1);
  });

  it('bitiş noktası tetiklenir (worldS >= finishS) ve aracı Zirve alanında yumuşakça yavaşlatıp durdurur', () => {
    // Before finishS: not triggered
    const before = stepMountainFinishZone(MOUNTAIN_FINISH_S - 10, 110, 1, 0.02);
    expect(before.triggered).toBe(false);
    expect(before.arrivedStop).toBe(false);
    expect(before.autoBraking).toBe(false);

    // Crossing finishS: immediately triggers smooth deceleration (NOT instant jarring 0 on first frame!)
    let prog = MOUNTAIN_FINISH_S + 0.5;
    let speed = 108;
    const firstTick = stepMountainFinishZone(prog, speed, 1, 0.02);
    expect(firstTick.triggered).toBe(true);
    expect(firstTick.autoBraking).toBe(true);
    expect(firstTick.arrivedStop).toBe(false);
    expect(firstTick.nextSpeedKmh).toBeLessThan(speed);
    expect(firstTick.nextSpeedKmh).toBeGreaterThan(80);

    // Stepping forward smoothly brings the vehicle to a clean complete stop inside the Summit Plaza
    let arrived = false;
    for (let i = 0; i < 180; i++) {
      const step = stepMountainFinishZone(prog, speed, 1, 0.02);
      prog = step.nextProgressS;
      speed = step.nextSpeedKmh;
      if (step.arrivedStop) {
        arrived = true;
        break;
      }
    }
    expect(arrived).toBe(true);
    expect(speed).toBe(0);
    expect(prog).toBeGreaterThanOrEqual(MOUNTAIN_FINISH_S);
    expect(prog).toBeLessThanOrEqual(MOUNTAIN_FINISH_S + 28);
  });

  it('inverts curvature, grade, and banking accurately when driving in reverse return direction (-1)', () => {
    const route = new MountainRouteCourse(202605);
    const sampleS = 3120;
    const fwd = route.sampleRawAtWorldS(sampleS, 1);
    const rev = route.sampleRawAtWorldS(sampleS, -1);

    expect(rev.curvature).toBeCloseTo(-fwd.curvature, 6);
    expect(rev.grade).toBeCloseTo(-fwd.grade, 6);
    expect(rev.bank).toBeCloseTo(-fwd.bank, 6);
  });

  it('guarantees y(s + ds) > y(s) everywhere grade > 0, caps banking within ±6°, and aligns left/right lane heights consistently across 0..6.4 km', () => {
    const route = new MountainRouteCourse(202605);
    const sA: RoadCurveSample = { x: 0, y: 0, z: 0, heading: 0, curvature: 0, bank: 0, grade: 0 };
    const sB: RoadCurveSample = { x: 0, y: 0, z: 0, heading: 0, curvature: 0, bank: 0, grade: 0 };
    const projL: RoadWorldProjection = {
      worldS: 0, signedDist: 0, centerX: 0, centerY: 0, centerZ: 0,
      roadHeading: 0, roadBank: 0, roadGrade: 0, curvature: 0,
      surfaceY: 0, normalX: 0, normalY: 1, normalZ: 0, leftX: 1, leftZ: 0,
    };
    const projR: RoadWorldProjection = { ...projL };

    const maxAllowedBankRad = (6 * Math.PI) / 180; // ±6° hard ceiling
    expect(MOUNTAIN_MAX_BANK_RAD).toBeLessThanOrEqual(maxAllowedBankRad);
    expect(MOUNTAIN_SHOULDER_WIDTH).toBeGreaterThanOrEqual(1.2);
    expect(MOUNTAIN_ROAD_EDGE_X).toBeCloseTo(MOUNTAIN_ROAD_HALF_WIDTH + MOUNTAIN_SHOULDER_WIDTH, 6);

    let uphillChecked = 0;
    let downhillChecked = 0;

    for (let s = 0; s < MOUNTAIN_ROUTE_LENGTH_M; s += 10) {
      route.sampleAtWorldS(s, sA);
      route.sampleAtWorldS(s + 2.0, sB);

      // 1. Uphill grade > 0 MUST increase world Y monotonically (y(s + ds) > y(s))
      if (sA.grade > 0.005 && sB.grade > 0.005) {
        expect(sB.y).toBeGreaterThan(sA.y);
        uphillChecked++;
      } else if (sA.grade < -0.005 && sB.grade < -0.005) {
        expect(sB.y).toBeLessThan(sA.y);
        downhillChecked++;
      }

      // 2. Banking stays gentle (<= ±6°) and centripetally banked (left curve k>0 => bank<=0 lowering inner +X)
      expect(Math.abs(sA.bank)).toBeLessThanOrEqual(maxAllowedBankRad + 1e-6);
      if (sA.curvature > 0.001) expect(sA.bank).toBeLessThanOrEqual(0);
      if (sA.curvature < -0.001) expect(sA.bank).toBeGreaterThanOrEqual(0);

      // 3. Terrain inner edge NEVER rises above banked road outer shoulder edge on either side
      const roadLeftEdgeY = evaluateBankedRoadEdgeY('left', sA.bank);
      const roadRightEdgeY = evaluateBankedRoadEdgeY('right', sA.bank);
      const terrainLeftInnerY = sampleMountainSurfaceOffsetY(MOUNTAIN_ROAD_EDGE_X, s, sA.bank, false);
      const terrainRightInnerY = sampleMountainSurfaceOffsetY(-MOUNTAIN_ROAD_EDGE_X, s, sA.bank, false);
      expect(terrainLeftInnerY).toBeLessThanOrEqual(roadLeftEdgeY + 1e-4);
      expect(terrainRightInnerY).toBeLessThanOrEqual(roadRightEdgeY + 1e-4);

      // 4. Left (+2.15 m) & Right (-2.15 m) traffic/player lane centers match exact banked surface height
      const leftLaneX = MOUNTAIN_LANE_XS[0];
      const rightLaneX = MOUNTAIN_LANE_XS[1];
      const cosH = Math.cos(sA.heading);
      const sinH = Math.sin(sA.heading);
      route.projectWorldPoint(sA.x + cosH * leftLaneX, sA.z - sinH * leftLaneX, s, projL);
      route.projectWorldPoint(sA.x + cosH * rightLaneX, sA.z - sinH * rightLaneX, s, projR);

      const expectedLeftY = sA.y + leftLaneX * Math.sin(sA.bank);
      const expectedRightY = sA.y + rightLaneX * Math.sin(sA.bank);
      // 2.0 m polyline segment projection on tightest hairpins has <= 6 mm chord sagitta; verify < 1.5 cm everywhere
      expect(Math.abs(projL.surfaceY - expectedLeftY)).toBeLessThan(0.015);
      expect(Math.abs(projR.surfaceY - expectedRightY)).toBeLessThan(0.015);
      expect(Math.abs((projL.surfaceY - projR.surfaceY) - (leftLaneX - rightLaneX) * Math.sin(sA.bank))).toBeLessThan(0.015);
      expect(projL.normalY).toBeGreaterThan(0.95);
      expect(projR.normalY).toBeGreaterThan(0.95);
    }

    expect(uphillChecked).toBeGreaterThan(300);
    expect(downhillChecked).toBeGreaterThan(30);
  });
});
