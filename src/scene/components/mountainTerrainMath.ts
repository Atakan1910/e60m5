/**
 * Pure-Math Mountain Trail Cross-Section & Terrain Elevation Model (Headless, Zero-GC).
 *
 * Single source of truth shared by:
 * - `mountainRouteMath.ts` (ground height & surface normal queries)
 * - `MountainTrailVenue.tsx` (road, markings, and split Left/Right terrain ribbons)
 * - Vitest geometry invariants (`MountainTrailVenue.test.ts`, `mountainRouteMath.test.ts`)
 *
 * Coordinate convention (road Frenet frame):
 * - +u (+X) = LEFT side (steep rocky mountain cliff)
 * - -u (-X) = RIGHT side (deep valley / abyss drop-off)
 * - |u| <= MOUNTAIN_ROAD_HALF_WIDTH (4.2 m) = paved 2-lane asphalt (lane centers at ±2.15 m)
 * - 4.2 m < |u| <= MOUNTAIN_ROAD_EDGE_X (5.6 m) = flat co-planar gravel/earth shoulder (1.4 m >= 1.2 m)
 * - |u| >= 5.6 m = split Left (+X) and Right (-X) terrain strips with -0.18 m downward seam skirts.
 *   ZERO terrain triangles exist inside |u| < 5.6 m -> terrain can NEVER poke through asphalt!
 */

import { quinticSmooth } from './highwayCurveMath';

export const MOUNTAIN_ROAD_HALF_WIDTH = 4.2;
export const MOUNTAIN_SHOULDER_WIDTH = 1.4; // >= 1.2 m co-planar flat shoulder before slope begins
export const MOUNTAIN_ROAD_EDGE_X = MOUNTAIN_ROAD_HALF_WIDTH + MOUNTAIN_SHOULDER_WIDTH; // 5.6 m
export const MOUNTAIN_TERRAIN_SKIRT_DEPTH = 0.18; // downward-only seam skirt (-0.18 m)
export const MOUNTAIN_MARKING_LIFT_M = 0.022; // road lane lines lifted +2.2 cm along surface normal

export const MOUNTAIN_BIOME_BOUNDARIES_M = [1280, 2560, 3840, 5120] as const;

/** Lateral distances outward from the shoulder outer edge (+5.6 m for Left cliff, -5.6 m for Right valley) */
export const MOUNTAIN_CLIFF_OFFSETS_M = [0, 1.8, 5.6, 12.4, 26.4, 50.4, 82.4] as const;
export const MOUNTAIN_VALLEY_OFFSETS_M = [0, 1.8, 5.6, 12.4, 26.4, 52.4, 102.4] as const;

/**
 * Biome cliff rise deltas (m >= 0) relative to the banked outer shoulder edge at u = +5.6 m.
 * Index 0 (d = 0) is ALWAYS 0.0 so the terrain inner edge meets the banked shoulder seam seamlessly!
 */
export const BIOME_CLIFF_RISE_M: readonly (readonly number[])[] = [
  // 0: Vadi Ormanı
  [0, 0.32, 2.2, 7.2, 16.0, 28.0, 42.0],
  // 1: Kayalık Geçit
  [0, 0.48, 3.8, 12.5, 26.0, 42.0, 58.0],
  // 2: Sık Çam Ormanı
  [0, 0.36, 2.6, 8.6, 19.0, 32.0, 48.0],
  // 3: Sarp Kayalık
  [0, 0.56, 4.4, 14.5, 30.0, 48.0, 66.0],
  // 4: Sisli Zirve
  [0, 0.34, 2.5, 8.2, 18.0, 30.0, 46.0],
];

/**
 * Biome valley drop deltas (m >= 0, subtracted from banked right edge y) relative to u = -5.6 m.
 * Index 0 (d = 0) is ALWAYS 0.0 so the right terrain inner edge meets the banked shoulder seam seamlessly!
 */
export const BIOME_VALLEY_DROP_M: readonly (readonly number[])[] = [
  // 0: Vadi Ormanı
  [0, 0.32, 1.8, 6.4, 16.5, 29.0, 40.0],
  // 1: Kayalık Geçit
  [0, 0.46, 2.8, 10.5, 24.5, 39.0, 52.0],
  // 2: Sık Çam Ormanı
  [0, 0.36, 2.1, 8.2, 20.0, 34.0, 46.0],
  // 3: Sarp Kayalık
  [0, 0.54, 3.6, 14.8, 32.0, 49.0, 64.0],
  // 4: Sisli Zirve
  [0, 0.44, 3.0, 12.4, 28.0, 45.0, 58.0],
];

export interface BiomeBlendResult {
  a: number;
  b: number;
  t: number;
}

export function getMountainBiomeBlend(
  worldS: number,
  out: BiomeBlendResult = { a: 0, b: 0, t: 0 },
): BiomeBlendResult {
  const halfBlend = 150;
  for (let i = 0; i < MOUNTAIN_BIOME_BOUNDARIES_M.length; i++) {
    const boundary = MOUNTAIN_BIOME_BOUNDARIES_M[i];
    if (worldS < boundary - halfBlend) {
      out.a = i;
      out.b = i;
      out.t = 0;
      return out;
    }
    if (worldS <= boundary + halfBlend) {
      const u = (worldS - (boundary - halfBlend)) / (halfBlend * 2);
      out.a = i;
      out.b = i + 1;
      out.t = quinticSmooth(u);
      return out;
    }
  }
  out.a = 4;
  out.b = 4;
  out.t = 0;
  return out;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-6, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Evaluates smooth organic terrain height delta relative to the banked outer shoulder edge (u = ±5.6 m).
 * - `dOut = |u| - MOUNTAIN_ROAD_EDGE_X >= 0`
 * - Guaranteed `0` with smooth tangent at `dOut = 0` so slope NEVER intrudes into the road/shoulder!
 */
export function evaluateMountainShoulderSlopeDelta(
  side: 'left' | 'right',
  dOut: number,
  worldS: number,
  includeRipple = true,
): number {
  if (dOut <= 0) return 0;
  const blend = getMountainBiomeBlend(worldS, _blendScratch);
  const offsets = side === 'left' ? MOUNTAIN_CLIFF_OFFSETS_M : MOUNTAIN_VALLEY_OFFSETS_M;
  const table = side === 'left' ? BIOME_CLIFF_RISE_M : BIOME_VALLEY_DROP_M;
  const arrA = table[blend.a];
  const arrB = table[blend.b];
  const bt = blend.t;

  const last = offsets.length - 1;
  let mag: number;
  if (dOut >= offsets[last]) {
    mag = arrA[last] + (arrB[last] - arrA[last]) * bt;
  } else {
    mag = 0;
    for (let i = 0; i < last; i++) {
      if (dOut >= offsets[i] && dOut <= offsets[i + 1]) {
        const rawU = (dOut - offsets[i]) / Math.max(1e-5, offsets[i + 1] - offsets[i]);
        // Smoothstep on the first transition span [0 .. 1.8m] gives a soft C1 shoulder-to-slope fillet
        const u = i === 0 ? rawU * rawU * (3 - 2 * rawU) : rawU;
        const h0 = arrA[i] + (arrB[i] - arrA[i]) * bt;
        const h1 = arrA[i + 1] + (arrB[i + 1] - arrA[i + 1]) * bt;
        mag = h0 + (h1 - h0) * u;
        break;
      }
    }
  }

  let ripple = 0;
  if (includeRipple && dOut > 3.0) {
    const rippleMask = smoothstep(3.0, 11.0, dOut);
    const amp = Math.min(2.2, dOut * 0.045) * rippleMask;
    ripple = Math.sin(worldS * 0.026 + dOut * 0.14 + (side === 'left' ? 0.5 : 2.7)) * amp;
  }

  return side === 'left' ? mag + ripple : -(mag - ripple * 0.65);
}

const _blendScratch: BiomeBlendResult = { a: 0, b: 0, t: 0 };

/**
 * Evaluates exact world-relative Y height at lateral offset `offsetX` (+X left cliff, -X right valley)
 * including road banking across `[-5.6, +5.6]` and smooth off-shoulder terrain beyond `±5.6 m`.
 */
export function sampleMountainSurfaceOffsetY(
  offsetX: number,
  worldS = 0,
  bankRad = 0,
  includeRipple = false,
): number {
  const sinB = Math.sin(bankRad);
  if (Math.abs(offsetX) <= MOUNTAIN_ROAD_EDGE_X) {
    return offsetX * sinB;
  }
  if (offsetX > MOUNTAIN_ROAD_EDGE_X) {
    const edgeY = MOUNTAIN_ROAD_EDGE_X * sinB;
    const dOut = offsetX - MOUNTAIN_ROAD_EDGE_X;
    return edgeY + evaluateMountainShoulderSlopeDelta('left', dOut, worldS, includeRipple);
  }
  const edgeY = -MOUNTAIN_ROAD_EDGE_X * sinB;
  const dOut = -MOUNTAIN_ROAD_EDGE_X - offsetX;
  return edgeY + evaluateMountainShoulderSlopeDelta('right', dOut, worldS, includeRipple);
}

/**
 * Exact lateral road/shoulder edge height (relative to centerline `centerY`) on the banked road deck.
 * Both the road edge and the matching terrain inner seam vertex evaluate to this exact value!
 */
export function evaluateBankedRoadEdgeY(side: 'left' | 'right', bankRad: number): number {
  const edgeX = side === 'left' ? MOUNTAIN_ROAD_EDGE_X : -MOUNTAIN_ROAD_EDGE_X;
  return edgeX * Math.sin(bankRad);
}
