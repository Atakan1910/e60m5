import {
  HIGHWAY_LUT_STEPS,
  HIGHWAY_ROAD_MAX_REL_S,
  HIGHWAY_ROAD_MIN_REL_S,
  quinticSmooth,
  type RoadCurveSample,
  type RoadWorldProjection,
  type UpcomingCurveAlert,
  type WorldRoadQuery,
} from './highwayCurveMath';
import {
  MOUNTAIN_ROAD_EDGE_X,
  sampleMountainSurfaceOffsetY,
} from './mountainTerrainMath';

/** Full 6.4 km (5-8 km target) handcrafted, non-repeating alpine mountain stage (~3-5 min spirited drive) */
export const MOUNTAIN_ROUTE_LENGTH_M = 6_400;
export const MOUNTAIN_FINISH_S = MOUNTAIN_ROUTE_LENGTH_M;
export const MOUNTAIN_PLAZA_RUNOFF_M = 28;
export const MOUNTAIN_START_ALTITUDE_M = 920;
export const MOUNTAIN_SUMMIT_ALTITUDE_M = 1_960;

/** Carved Rock Passage / Mountain Tunnel span inside the Kayalık Geçit biome */
export const MOUNTAIN_TUNNEL_START_S = 1_680;
export const MOUNTAIN_TUNNEL_END_S = 1_860;

/** Guardrails and sharp-curve chevron signs are placed ONLY where |curvature| exceeds this threshold (R < ~87m) */
export const SHARP_CURVE_CURVATURE_THRESHOLD = 0.0115;

export type MountainRouteDirection = 1 | -1; // 1 = Çıkış (0 -> finishS), -1 = Dönüş (finishS -> 0)
export type BranchSide = 'left' | 'right';

export type MountainZoneId =
  | 'valley_forest'
  | 'rocky_pass'
  | 'dense_pine'
  | 'steep_crag'
  | 'misty_summit';

export interface MountainZoneInfo {
  id: MountainZoneId;
  index: 0 | 1 | 2 | 3 | 4;
  name: string;
  startS: number;
  endS: number;
}

/** 5 proportionally spaced alpine biomes from valley floor to misty summit */
export const MOUNTAIN_ZONES: readonly MountainZoneInfo[] = [
  { id: 'valley_forest', index: 0, name: 'Vadi Ormanı', startS: 0, endS: 1280 },
  { id: 'rocky_pass', index: 1, name: 'Kayalık Geçit', startS: 1280, endS: 2560 },
  { id: 'dense_pine', index: 2, name: 'Sık Çam Ormanı', startS: 2560, endS: 3840 },
  { id: 'steep_crag', index: 3, name: 'Sarp Kayalık', startS: 3840, endS: 5120 },
  { id: 'misty_summit', index: 4, name: 'Sisli Zirve', startS: 5120, endS: MOUNTAIN_ROUTE_LENGTH_M },
] as const;

export const MOUNTAIN_BIOME_BOUNDARIES = [1280, 2560, 3840, 5120] as const;

export type MountainSegmentPattern =
  | 'straight'
  | 'sweeper'
  | 'hairpin'
  | 'chicane'
  | 'double_apex'
  | 'tunnel';

export interface MountainSegment {
  index: number;
  name: string;
  pattern: MountainSegmentPattern;
  startS: number;
  endS: number;
  length: number;
  /** Peak primary curvature in rad/m (+ left toward +X, - right toward -X) */
  peakCurvature: number;
  /** Secondary curvature for S-chicanes / double-apex corners */
  secondaryCurvature: number;
  /** Road longitudinal slope grade in radians (+ uphill, - downhill) */
  peakGrade: number;
}

export interface WorldTreeProp {
  s: number;
  /** World lateral offset (+X steep cliffside, -X deep valley slope) */
  xOffset: number;
  scale: number;
  rotY: number;
  tiltX: number;
  tiltZ: number;
  colorIdx: number;
}

export interface WorldBoulderProp {
  s: number;
  xOffset: number;
  sx: number;
  sy: number;
  sz: number;
  rotY: number;
  colorIdx: number;
}

export interface WorldBushProp {
  s: number;
  xOffset: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  rotY: number;
  colorIdx: number;
}

export interface MountainFinishStepResult {
  /** True once vehicle crosses finishS (or startS on return) */
  triggered: boolean;
  /** True once smooth deceleration has brought the vehicle to a clean stop inside the plaza */
  arrivedStop: boolean;
  nextProgressS: number;
  nextSpeedKmh: number;
  autoBraking: boolean;
}

/** Banking capped at ±4.5° (0.0785 rad) — centripetally banked, never exaggerating left-lane drop */
export const MOUNTAIN_MAX_BANK_RAD = 0.0785;
const BANK_PER_CURVATURE = 2.65;

function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function cornerEnvelope(u: number, ramp = 0.24): number {
  if (u <= 0 || u >= 1) return 0;
  if (u < ramp) return quinticSmooth(u / ramp);
  if (u > 1 - ramp) return quinticSmooth((1 - u) / ramp);
  return 1;
}

export function getMountainZoneAtS(worldS: number): MountainZoneInfo {
  const clamped = Math.max(0, Math.min(MOUNTAIN_ROUTE_LENGTH_M, worldS));
  for (let i = 0; i < MOUNTAIN_ZONES.length; i++) {
    const z = MOUNTAIN_ZONES[i];
    if (clamped >= z.startS && clamped <= z.endS) return z;
  }
  return MOUNTAIN_ZONES[MOUNTAIN_ZONES.length - 1];
}

export function isInsideMountainTunnel(worldS: number): boolean {
  return worldS >= MOUNTAIN_TUNNEL_START_S && worldS <= MOUNTAIN_TUNNEL_END_S;
}

/** Guardrails and sharp-curve chevrons appear ONLY on truly sharp curves (|curvature| > threshold) */
export function isSharpMountainCurve(curvature: number): boolean {
  return Math.abs(curvature) > SHARP_CURVE_CURVATURE_THRESHOLD;
}

/**
 * Returns the world X sign of the OUTSIDE edge of a curve:
 * - Left bend (curvature > 0, curving to +X) -> outside edge is -1 (-X right side)
 * - Right bend (curvature < 0, curving to -X) -> outside edge is +1 (+X left side)
 */
export function getOutsideCurveSide(curvature: number): 1 | -1 {
  return curvature > 0 ? -1 : 1;
}

/**
 * Smoothly detects crossing `finishS` (or `0` on reverse descent) and decelerates the vehicle
 * gently to a stop inside the Summit Overlook & Parking Plaza.
 */
export function stepMountainFinishZone(
  progressS: number,
  speedKmh: number,
  direction: MountainRouteDirection,
  dt: number,
  finishS = MOUNTAIN_FINISH_S,
): MountainFinishStepResult {
  const safeDt = Math.max(0.001, Math.min(0.05, dt));
  const absSpeed = Math.abs(speedKmh);

  if (direction === 1) {
    if (progressS < finishS) {
      return {
        triggered: false,
        arrivedStop: false,
        nextProgressS: progressS,
        nextSpeedKmh: speedKmh,
        autoBraking: false,
      };
    }
    // Smooth progressive deceleration inside Summit Plaza (finishS .. finishS + 26m)
    const decelKmhPerSec = 38 + absSpeed * 0.55;
    const nextSpeed = Math.max(0, absSpeed - decelKmhPerSec * safeDt);
    const maxPlazaS = finishS + MOUNTAIN_PLAZA_RUNOFF_M - 2;
    const nextProg = Math.min(maxPlazaS, progressS + (nextSpeed / 3.6) * safeDt);
    const arrivedStop = nextSpeed <= 1.2 || nextProg >= maxPlazaS - 0.15;
    return {
      triggered: true,
      arrivedStop,
      nextProgressS: nextProg,
      nextSpeedKmh: arrivedStop ? 0 : nextSpeed,
      autoBraking: !arrivedStop,
    };
  }

  // Return descent finishing back at Start Gate (progressS <= 0)
  if (progressS > 0) {
    return {
      triggered: false,
      arrivedStop: false,
      nextProgressS: progressS,
      nextSpeedKmh: speedKmh,
      autoBraking: false,
    };
  }
  const decelKmhPerSec = 38 + absSpeed * 0.55;
  const nextSpeed = Math.max(0, absSpeed - decelKmhPerSec * safeDt);
  const nextProg = Math.max(-16, progressS - (nextSpeed / 3.6) * safeDt);
  const arrivedStop = nextSpeed <= 1.2 || nextProg <= -15.8;
  return {
    triggered: true,
    arrivedStop,
    nextProgressS: nextProg,
    nextSpeedKmh: arrivedStop ? 0 : nextSpeed,
    autoBraking: !arrivedStop,
  };
}

interface StageBlueprint {
  name: string;
  pattern: MountainSegmentPattern;
  length: number;
  k1: number;
  k2?: number;
  grade: number;
}

/**
 * Hand-crafted 6.4 km (6,400 m) non-repeating mountain rally/pass sequence across all 5 biomes:
 * - Zero repeating patterns: each corner, hairpin, S-bend, crest, tunnel & straight is uniquely sculpted.
 * - Sum of forward lengths from s=0 to s=6400 equals exactly 6,400 m.
 */
const HANDCRAFTED_MOUNTAIN_BLUEPRINT: readonly StageBlueprint[] = [
  // === BIOME 1: VADİ ORMANI (0 .. 1,280 m) ===
  { name: 'Başlangıç Düzlüğü', pattern: 'straight', length: 110, k1: 0, grade: 0.032 },
  { name: 'Vadi İlk Sol Viraj', pattern: 'sweeper', length: 145, k1: 0.0095, grade: 0.055 },
  { name: 'Hızlı Orman S-Virajı', pattern: 'chicane', length: 215, k1: -0.0115, k2: 0.0128, grade: 0.048 },
  { name: 'Dere Boyu Kısa Düzlük', pattern: 'straight', length: 125, k1: 0, grade: 0.025 },
  { name: 'Çift Apeks Sağ Viraj', pattern: 'double_apex', length: 190, k1: -0.0082, k2: -0.0148, grade: 0.068 },
  { name: 'Vadi İniş Kıvrımı', pattern: 'sweeper', length: 150, k1: 0.0118, grade: -0.062 },
  { name: 'İlk Hairpin U-Dönüşü', pattern: 'hairpin', length: 115, k1: -0.0245, grade: 0.072 },
  { name: 'Geçit Yaklaşım S-Virajı', pattern: 'chicane', length: 230, k1: 0.0088, k2: -0.0102, grade: 0.058 },

  // === BIOME 2: KAYALIK GEÇİT (1,280 .. 2,560 m) — includes Rock Tunnel at 1,680..1,860 m ===
  { name: 'Kaya Duvarı Sol Viraj', pattern: 'sweeper', length: 135, k1: 0.0142, grade: 0.075 },
  { name: 'Kanyon Dar Sağ Dönüş', pattern: 'hairpin', length: 115, k1: -0.0225, grade: 0.062 },
  { name: 'Tünel Giriş Düzlüğü', pattern: 'straight', length: 150, k1: 0, grade: 0.042 },
  { name: 'Kaya Geçidi Tüneli', pattern: 'tunnel', length: 180, k1: 0.0038, grade: 0.035 },
  { name: 'Tünel Çıkışı Hızlı Dalış', pattern: 'sweeper', length: 155, k1: -0.0108, grade: -0.088 },
  { name: 'Kanyon Sıkı Sol Hairpin', pattern: 'hairpin', length: 105, k1: 0.0268, grade: 0.055 },
  { name: 'Kayalık S-Kompleksi', pattern: 'chicane', length: 225, k1: -0.0135, k2: 0.0148, grade: 0.082 },
  { name: 'Geçit Çıkışı Kısa Düzlük', pattern: 'straight', length: 100, k1: 0, grade: 0.064 },
  { name: 'Orman Sınırı Sağ Viraj', pattern: 'sweeper', length: 115, k1: -0.0124, grade: 0.052 },

  // === BIOME 3: SIK ÇAM ORMANI (2,560 .. 3,840 m) ===
  { name: 'Çamlık Akıcı Sol-Sağ', pattern: 'chicane', length: 235, k1: 0.0102, k2: -0.0114, grade: 0.044 },
  { name: 'Gölge Orman Düzlüğü', pattern: 'straight', length: 165, k1: 0, grade: -0.038 },
  { name: 'Sıkı Sol Çift Apeks', pattern: 'double_apex', length: 195, k1: 0.0096, k2: 0.0168, grade: 0.078 },
  { name: 'Çamlık Sağ U-Dönüşü', pattern: 'hairpin', length: 110, k1: -0.0258, grade: 0.086 },
  { name: 'Hızlı Orman Dalışı', pattern: 'sweeper', length: 145, k1: 0.0086, grade: -0.076 },
  { name: 'Teknik S-Viraj Serisi', pattern: 'chicane', length: 220, k1: -0.0145, k2: 0.0156, grade: 0.068 },
  { name: 'Orman Üstü Sol Hairpin', pattern: 'hairpin', length: 105, k1: 0.0242, grade: 0.092 },
  { name: 'Ağaç Sınırı Kısa Düzlük', pattern: 'straight', length: 105, k1: 0, grade: 0.058 },

  // === BIOME 4: SARP KAYALIK (3,840 .. 5,120 m) ===
  { name: 'Uçurum Kenarı Sağ Viraj', pattern: 'sweeper', length: 140, k1: -0.0138, grade: 0.095 },
  { name: 'Sarp Sol Hairpin #1', pattern: 'hairpin', length: 110, k1: 0.0285, grade: 0.088 },
  { name: 'Kaya Balkonu Düzlüğü', pattern: 'straight', length: 115, k1: 0, grade: 0.074 },
  { name: 'Sarp Sağ Hairpin #2', pattern: 'hairpin', length: 110, k1: -0.0292, grade: 0.096 },
  { name: 'Yüksek Sırt S-Virajı', pattern: 'chicane', length: 215, k1: 0.0132, k2: -0.0162, grade: -0.052 },
  { name: 'Kaya Çıkıntısı Çift Apeks', pattern: 'double_apex', length: 185, k1: 0.0112, k2: 0.0185, grade: 0.104 },
  { name: 'Dar Sol U-Dönüşü', pattern: 'hairpin', length: 105, k1: 0.0274, grade: 0.085 },
  { name: 'Zirve Altı Hız Düzlüğü', pattern: 'straight', length: 155, k1: 0, grade: 0.068 },
  { name: 'Sarp Çıkış Sağ Viraj', pattern: 'sweeper', length: 145, k1: -0.0146, grade: 0.082 },

  // === BIOME 5: SİSLİ ZİRVE (5,120 .. 6,400 m) ===
  { name: 'Sisli Sırt Sol Viraj', pattern: 'sweeper', length: 165, k1: 0.0104, grade: 0.064 },
  { name: 'Bulut Üstü S-Virajı', pattern: 'chicane', length: 235, k1: -0.0122, k2: 0.0134, grade: 0.048 },
  { name: 'Zirve Öncesi Kısa İniş', pattern: 'straight', length: 130, k1: 0, grade: -0.054 },
  { name: 'Son Keskin Sağ Hairpin', pattern: 'hairpin', length: 110, k1: -0.0252, grade: 0.076 },
  { name: 'Panoramik Sol Çift Apeks', pattern: 'double_apex', length: 195, k1: 0.0094, k2: 0.0154, grade: 0.066 },
  { name: 'Zirve Hızlı S-Geçişi', pattern: 'chicane', length: 205, k1: -0.0096, k2: 0.0084, grade: 0.036 },
  { name: 'Zirve Son Sağ Viraj', pattern: 'sweeper', length: 100, k1: -0.0076, grade: 0.022 },
  { name: 'Zirve Finiş Düzlüğü', pattern: 'straight', length: 140, k1: 0, grade: 0.0 },
] as const;

/**
 * Handcrafted 6.4 km deterministic, non-repeating, bidirectional mountain pass course with:
 * - Physical Start Gate (0 m) & Summit Finish Arch + Overlook Plaza (6,400 m)
 * - 5 seamless alpine biomes (Vadi Ormanı -> Kayalık Geçit -> Sık Çam Ormanı -> Sarp Kayalık -> Sisli Zirve)
 * - Carved 180 m Rock Tunnel / Kaya Geçidi inside Biome 2
 * - Organic InstancedMesh prop catalogs (pines, granite boulders, alpine bushes — ZERO houses, ZERO sign spam!)
 * - Zero-allocation per-frame Frenet LUT sampler
 */
export class MountainRouteCourse {
  public readonly totalLengthM = MOUNTAIN_ROUTE_LENGTH_M;
  public readonly finishS = MOUNTAIN_FINISH_S;
  public readonly sampleCount = HIGHWAY_LUT_STEPS + 1;
  public readonly stepS = (HIGHWAY_ROAD_MAX_REL_S - HIGHWAY_ROAD_MIN_REL_S) / HIGHWAY_LUT_STEPS;

  private segments: MountainSegment[] = [];

  // Pre-allocated LUTs spanning [MIN_REL_S .. MAX_REL_S] in active travel direction
  private readonly lutX = new Float32Array(HIGHWAY_LUT_STEPS + 1);
  private readonly lutY = new Float32Array(HIGHWAY_LUT_STEPS + 1);
  private readonly lutZ = new Float32Array(HIGHWAY_LUT_STEPS + 1);
  private readonly lutHeading = new Float32Array(HIGHWAY_LUT_STEPS + 1);
  private readonly lutCurvature = new Float32Array(HIGHWAY_LUT_STEPS + 1);
  private readonly lutBank = new Float32Array(HIGHWAY_LUT_STEPS + 1);
  private readonly lutGrade = new Float32Array(HIGHWAY_LUT_STEPS + 1);

  private lastBuildS = Number.NaN;
  private lastBuildDir: MountainRouteDirection = 1;

  // Non-repeating sorted 6.4 km world-S organic environment catalogs (zero houses, zero sign spam!)
  public readonly trees: WorldTreeProp[] = [];
  public readonly boulders: WorldBoulderProp[] = [];
  public readonly bushes: WorldBushProp[] = [];

  // Pre-allocated permanent 3D world-space spine LUT (-120m .. 6600m at 2.0m step = 3,361 nodes)
  public readonly worldMinS = -120;
  public readonly worldMaxS = MOUNTAIN_ROUTE_LENGTH_M + 200;
  public readonly worldStepS = 2.0;
  public readonly worldCount: number;
  private readonly wX: Float32Array;
  private readonly wY: Float32Array;
  private readonly wZ: Float32Array;
  private readonly wHeading: Float32Array;
  private readonly wCurv: Float32Array;
  private readonly wBank: Float32Array;
  private readonly wGrade: Float32Array;
  private readonly _heightScratch: RoadWorldProjection = {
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

  constructor(seed = 202605) {
    this.worldCount = Math.round((this.worldMaxS - this.worldMinS) / this.worldStepS) + 1;
    this.wX = new Float32Array(this.worldCount);
    this.wY = new Float32Array(this.worldCount);
    this.wZ = new Float32Array(this.worldCount);
    this.wHeading = new Float32Array(this.worldCount);
    this.wCurv = new Float32Array(this.worldCount);
    this.wBank = new Float32Array(this.worldCount);
    this.wGrade = new Float32Array(this.worldCount);
    this.generateFullRoute(seed);
    this.buildWorldSpine();
  }

  private buildWorldSpine(): void {
    const count = this.worldCount;
    const step = this.worldStepS;
    const zeroIdx = Math.round((0 - this.worldMinS) / step);

    for (let i = 0; i < count; i++) {
      const s = this.worldMinS + i * step;
      const raw = this.sampleRawAtWorldS(s, 1);
      this.wCurv[i] = raw.curvature;
      this.wGrade[i] = raw.grade;
      this.wBank[i] = raw.bank;
    }

    this.wX[zeroIdx] = 0;
    this.wY[zeroIdx] = 0;
    this.wZ[zeroIdx] = 0;
    this.wHeading[zeroIdx] = 0;

    for (let i = zeroIdx + 1; i < count; i++) {
      const kMid = 0.5 * (this.wCurv[i - 1] + this.wCurv[i]);
      const gMid = 0.5 * (this.wGrade[i - 1] + this.wGrade[i]);
      const hPrev = this.wHeading[i - 1];
      const hMid = hPrev + 0.5 * kMid * step;
      const horizStep = Math.cos(gMid) * step;
      this.wHeading[i] = hPrev + kMid * step;
      this.wX[i] = this.wX[i - 1] + Math.sin(hMid) * horizStep;
      this.wZ[i] = this.wZ[i - 1] + Math.cos(hMid) * horizStep;
      this.wY[i] = this.wY[i - 1] + Math.sin(gMid) * step;
    }

    for (let i = zeroIdx - 1; i >= 0; i--) {
      const kMid = 0.5 * (this.wCurv[i + 1] + this.wCurv[i]);
      const gMid = 0.5 * (this.wGrade[i + 1] + this.wGrade[i]);
      const hNext = this.wHeading[i + 1];
      const hMid = hNext - 0.5 * kMid * step;
      const horizStep = Math.cos(gMid) * step;
      this.wHeading[i] = hNext - kMid * step;
      this.wX[i] = this.wX[i + 1] - Math.sin(hMid) * horizStep;
      this.wZ[i] = this.wZ[i + 1] - Math.cos(hMid) * horizStep;
      this.wY[i] = this.wY[i + 1] - Math.sin(gMid) * step;
    }
  }

  /** Zero-allocation O(1) world-space centerline sample at any stage arc-length worldS */
  public sampleAtWorldS(worldS: number, out: RoadCurveSample): RoadCurveSample {
    const f = (worldS - this.worldMinS) / this.worldStepS;
    const maxI = this.worldCount - 1;
    if (f <= 0) {
      out.x = this.wX[0];
      out.y = this.wY[0];
      out.z = this.wZ[0];
      out.heading = this.wHeading[0];
      out.curvature = this.wCurv[0];
      out.bank = this.wBank[0];
      out.grade = this.wGrade[0];
      return out;
    }
    if (f >= maxI) {
      out.x = this.wX[maxI];
      out.y = this.wY[maxI];
      out.z = this.wZ[maxI];
      out.heading = this.wHeading[maxI];
      out.curvature = this.wCurv[maxI];
      out.bank = this.wBank[maxI];
      out.grade = this.wGrade[maxI];
      return out;
    }
    const i0 = Math.floor(f);
    const i1 = i0 + 1;
    const t = f - i0;
    out.x = this.wX[i0] + (this.wX[i1] - this.wX[i0]) * t;
    out.y = this.wY[i0] + (this.wY[i1] - this.wY[i0]) * t;
    out.z = this.wZ[i0] + (this.wZ[i1] - this.wZ[i0]) * t;
    out.heading = this.wHeading[i0] + (this.wHeading[i1] - this.wHeading[i0]) * t;
    out.curvature = this.wCurv[i0] + (this.wCurv[i1] - this.wCurv[i0]) * t;
    out.bank = this.wBank[i0] + (this.wBank[i1] - this.wBank[i0]) * t;
    out.grade = this.wGrade[i0] + (this.wGrade[i1] - this.wGrade[i0]) * t;
    return out;
  }

  /**
   * Projects an arbitrary world-space vehicle position (wx, wz) onto the closest point on the
   * 6.4 km mountain road centerline, returning worldS, signed lateral offset, elevation, and surface normal.
   */
  public projectWorldPoint(
    wx: number,
    wz: number,
    hintS: number,
    out: RoadWorldProjection,
  ): RoadWorldProjection {
    const maxI = this.worldCount - 1;
    const hintIdx = Math.max(0, Math.min(maxI, Math.round((hintS - this.worldMinS) / this.worldStepS)));
    const lo = Math.max(0, hintIdx - 50);
    const hi = Math.min(maxI, hintIdx + 50);

    let bestI = hintIdx;
    let bestD2 = Number.POSITIVE_INFINITY;
    for (let i = lo; i <= hi; i++) {
      const dx = wx - this.wX[i];
      const dz = wz - this.wZ[i];
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestI = i;
      }
    }
    if (bestD2 > 784) {
      for (let i = 0; i <= maxI; i += 2) {
        const dx = wx - this.wX[i];
        const dz = wz - this.wZ[i];
        const d2 = dx * dx + dz * dz;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestI = i;
        }
      }
    }

    let bestS = this.worldMinS + bestI * this.worldStepS;
    let minSegD2 = bestD2;
    for (let segStart = Math.max(0, bestI - 1); segStart <= Math.min(maxI - 1, bestI); segStart++) {
      const ax = this.wX[segStart];
      const az = this.wZ[segStart];
      const bx = this.wX[segStart + 1];
      const bz = this.wZ[segStart + 1];
      const abx = bx - ax;
      const abz = bz - az;
      const abLen2 = abx * abx + abz * abz;
      const t =
        abLen2 > 1e-6
          ? Math.max(0, Math.min(1, ((wx - ax) * abx + (wz - az) * abz) / abLen2))
          : 0;
      const px = ax + abx * t;
      const pz = az + abz * t;
      const d2 = (wx - px) * (wx - px) + (wz - pz) * (wz - pz);
      if (d2 <= minSegD2) {
        minSegD2 = d2;
        bestS = this.worldMinS + (segStart + t) * this.worldStepS;
      }
    }

    const f = Math.max(0, Math.min(maxI, (bestS - this.worldMinS) / this.worldStepS));
    const i0 = Math.min(maxI - 1, Math.floor(f));
    const i1 = i0 + 1;
    const t = f - i0;
    const cx = this.wX[i0] + (this.wX[i1] - this.wX[i0]) * t;
    const cy = this.wY[i0] + (this.wY[i1] - this.wY[i0]) * t;
    const cz = this.wZ[i0] + (this.wZ[i1] - this.wZ[i0]) * t;
    const heading = this.wHeading[i0] + (this.wHeading[i1] - this.wHeading[i0]) * t;
    const bank = this.wBank[i0] + (this.wBank[i1] - this.wBank[i0]) * t;
    const grade = this.wGrade[i0] + (this.wGrade[i1] - this.wGrade[i0]) * t;
    const curv = this.wCurv[i0] + (this.wCurv[i1] - this.wCurv[i0]) * t;

    const leftX = Math.cos(heading);
    const leftZ = -Math.sin(heading);
    const signedDist = (wx - cx) * leftX + (wz - cz) * leftZ;

    // Co-planar banked road + 1.4 m gravel shoulder up to ±5.6 m; beyond ±5.6 m follows smooth hillside/valley slope
    const surfaceY = cy + sampleMountainSurfaceOffsetY(signedDist, bestS, bank, false);
    let extraSlope = 0;
    if (signedDist > MOUNTAIN_ROAD_EDGE_X) {
      const yA = sampleMountainSurfaceOffsetY(signedDist - 0.2, bestS, bank, false);
      const yB = sampleMountainSurfaceOffsetY(signedDist + 0.2, bestS, bank, false);
      extraSlope = Math.atan2(yB - yA, 0.4) - bank;
    } else if (signedDist < -MOUNTAIN_ROAD_EDGE_X) {
      const yA = sampleMountainSurfaceOffsetY(signedDist - 0.2, bestS, bank, false);
      const yB = sampleMountainSurfaceOffsetY(signedDist + 0.2, bestS, bank, false);
      extraSlope = Math.atan2(yB - yA, 0.4) - bank;
    }

    const effBank = bank + extraSlope;
    const sinB = Math.sin(effBank);
    const cosB = Math.cos(effBank);
    const sinG = Math.sin(grade);
    const cosG = Math.cos(grade);
    const fwdX = Math.sin(heading);
    const fwdZ = Math.cos(heading);
    const nx = -leftX * sinB - fwdX * sinG * cosB;
    const ny = cosB * cosG;
    const nz = -leftZ * sinB - fwdZ * sinG * cosB;
    const nLen = Math.hypot(nx, ny, nz) || 1;

    out.worldS = bestS;
    out.signedDist = signedDist;
    out.centerX = cx;
    out.centerY = cy;
    out.centerZ = cz;
    out.roadHeading = heading;
    out.roadBank = bank;
    out.roadGrade = grade;
    out.curvature = curv;
    out.surfaceY = surfaceY;
    out.normalX = nx / nLen;
    out.normalY = ny / nLen;
    out.normalZ = nz / nLen;
    out.leftX = leftX;
    out.leftZ = leftZ;
    return out;
  }

  public sampleGroundHeight(wx: number, wz: number, hintS: number): number {
    return this.projectWorldPoint(wx, wz, hintS, this._heightScratch).surfaceY;
  }

  public getSegments(): readonly MountainSegment[] {
    return this.segments;
  }

  private generateFullRoute(seed: number): void {
    this.segments = [];
    let idx = 0;

    // Launch apron behind Start Gate (-80 m .. 0 m)
    this.segments.push({
      index: idx++,
      name: 'Başlangıç Alanı',
      pattern: 'straight',
      startS: -80,
      endS: 0,
      length: 80,
      peakCurvature: 0,
      secondaryCurvature: 0,
      peakGrade: 0,
    });

    let cursorS = 0;
    for (const bp of HANDCRAFTED_MOUNTAIN_BLUEPRINT) {
      this.segments.push({
        index: idx++,
        name: bp.name,
        pattern: bp.pattern,
        startS: cursorS,
        endS: cursorS + bp.length,
        length: bp.length,
        peakCurvature: bp.k1,
        secondaryCurvature: bp.k2 ?? 0,
        peakGrade: bp.grade,
      });
      cursorS += bp.length;
    }

    // Summit Overlook & Parking Plaza runoff apron (finishS .. finishS + 140 m)
    this.segments.push({
      index: idx++,
      name: 'Zirve Seyir ve Park Alanı',
      pattern: 'straight',
      startS: cursorS,
      endS: cursorS + 140,
      length: 140,
      peakCurvature: 0,
      secondaryCurvature: 0,
      peakGrade: 0,
    });

    this.generateOrganicWorldProps(seed + 733);
    this.buildFrame(0, 1);
  }

  /**
   * Generates organic, non-repeating InstancedMesh catalogs (pines, boulders, alpine bushes)
   * across the 6.4 km stage with biome-specific density, randomized scales, rotations & distances.
   * Contains ZERO houses/chalets and ZERO roadside milestone sign spam.
   */
  private generateOrganicWorldProps(seed: number): void {
    const rng = createMulberry32(seed);
    this.trees.length = 0;
    this.boulders.length = 0;
    this.bushes.length = 0;

    // 1. Pine / Spruce Trees: organic clusters shaped by the 5 biomes
    for (let s = -45; s <= MOUNTAIN_ROUTE_LENGTH_M + 75; s += 5.2) {
      // Keep Start Gate, Rock Tunnel, and Summit Overlook Plaza clear of trees on roadbed
      if (Math.abs(s) < 18 || s >= MOUNTAIN_FINISH_S - 24) continue;
      if (s >= MOUNTAIN_TUNNEL_START_S - 14 && s <= MOUNTAIN_TUNNEL_END_S + 14) continue;

      const zone = getMountainZoneAtS(s);
      const countHere =
        zone.id === 'dense_pine'
          ? 3
          : zone.id === 'valley_forest'
            ? 2
            : zone.id === 'rocky_pass'
              ? rng() < 0.48
                ? 1
                : 0
              : zone.id === 'steep_crag'
                ? rng() < 0.34
                  ? 1
                  : 0
                : rng() < 0.28 // misty_summit: sparse wind-sculpted treeline pines
                  ? 1
                  : 0;

      for (let k = 0; k < countHere; k++) {
        const treeS = s + rng() * 4.9;
        // Steep rocky mountain cliff is on +X; deep valley / abyss drop-off is on -X
        const onCliffSide =
          zone.id === 'steep_crag' || zone.id === 'misty_summit'
            ? rng() < 0.78
            : rng() < 0.62;
        const xOffset = onCliffSide
          ? 8.0 + Math.pow(rng(), 0.72) * 34.0
          : -(9.2 + Math.pow(rng(), 0.84) * 32.0);

        const baseScale =
          zone.id === 'misty_summit'
            ? 0.52 + rng() * 0.52
            : zone.id === 'dense_pine'
              ? 0.95 + rng() * 1.15
              : zone.id === 'steep_crag'
                ? 0.65 + rng() * 0.7
                : 0.8 + rng() * 0.95;

        this.trees.push({
          s: treeS,
          xOffset,
          scale: baseScale,
          rotY: rng() * Math.PI * 2,
          tiltX: (rng() - 0.5) * 0.1,
          tiltZ: (rng() - 0.5) * 0.1,
          colorIdx: Math.floor(rng() * 4),
        });
      }
    }
    this.trees.sort((a, b) => a.s - b.s);

    // 2. Granite Boulders & Cliff Outcrops (dense along rocky cliff face +X and in Kayalık Geçit / Sarp Kayalık)
    for (let s = -30; s <= MOUNTAIN_ROUTE_LENGTH_M + 60; s += 11.5) {
      if (s >= MOUNTAIN_TUNNEL_START_S - 6 && s <= MOUNTAIN_TUNNEL_END_S + 6) continue;
      if (s >= MOUNTAIN_FINISH_S - 10 && s <= MOUNTAIN_FINISH_S + 34) continue;

      const zone = getMountainZoneAtS(s);
      const reps =
        zone.id === 'rocky_pass' || zone.id === 'steep_crag'
          ? 3
          : zone.id === 'misty_summit'
            ? 2
            : 1;

      for (let k = 0; k < reps; k++) {
        const bS = s + rng() * 10.5;
        const onCliff = rng() < 0.82;
        const xOffset = onCliff
          ? 6.6 + Math.pow(rng(), 1.18) * 24.0
          : -(7.0 + Math.pow(rng(), 1.1) * 16.0);
        const base =
          zone.id === 'rocky_pass' || zone.id === 'steep_crag'
            ? 0.95 + rng() * 2.15
            : 0.55 + rng() * 1.3;
        this.boulders.push({
          s: bS,
          xOffset,
          sx: base * (0.95 + rng() * 0.75),
          sy: base * (0.65 + rng() * 0.65),
          sz: base * (0.9 + rng() * 0.65),
          rotY: rng() * Math.PI * 2,
          colorIdx: Math.floor(rng() * 3),
        });
      }
    }
    this.boulders.sort((a, b) => a.s - b.s);

    // 3. Organic Alpine Bushes / Scrub (Çalılar) scattered along shoulders, forest understory & summit ridge
    for (let s = -30; s <= MOUNTAIN_ROUTE_LENGTH_M + 50; s += 6.2) {
      if (Math.abs(s) < 14 || s >= MOUNTAIN_FINISH_S - 14) continue;
      if (s >= MOUNTAIN_TUNNEL_START_S - 10 && s <= MOUNTAIN_TUNNEL_END_S + 10) continue;

      const zone = getMountainZoneAtS(s);
      const countHere =
        zone.id === 'valley_forest' || zone.id === 'dense_pine'
          ? 2
          : rng() < 0.65
            ? 1
            : 0;

      for (let k = 0; k < countHere; k++) {
        const bushS = s + rng() * 5.8;
        const onCliff = rng() < 0.58;
        const xOffset = onCliff
          ? 6.3 + Math.pow(rng(), 0.9) * 18.0
          : -(6.5 + Math.pow(rng(), 0.9) * 14.0);
        const sc = zone.id === 'misty_summit' ? 0.55 + rng() * 0.5 : 0.72 + rng() * 0.85;
        this.bushes.push({
          s: bushS,
          xOffset,
          scaleX: sc * (0.9 + rng() * 0.45),
          scaleY: sc * (0.65 + rng() * 0.42),
          scaleZ: sc * (0.9 + rng() * 0.45),
          rotY: rng() * Math.PI * 2,
          colorIdx: Math.floor(rng() * 4),
        });
      }
    }
    this.bushes.sort((a, b) => a.s - b.s);
  }

  private findSegment(worldS: number): MountainSegment | null {
    const segs = this.segments;
    let lo = 0;
    let hi = segs.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >>> 1;
      const seg = segs[mid];
      if (worldS < seg.startS) {
        hi = mid - 1;
      } else if (worldS > seg.endS) {
        lo = mid + 1;
      } else {
        return seg;
      }
    }
    return null;
  }

  private readonly rawSampleScratch = { curvature: 0, grade: 0, bank: 0 };
  private readonly alertScratch: UpcomingCurveAlert = {
    direction: 0,
    severity: 0,
    isChicane: false,
    peakAbsCurvature: 0,
  };

  /** Evaluates true world curvature, grade & bank at `worldS` along travel `direction` (+1 ascent, -1 return). Pass `out` for zero-GC hot loops! */
  public sampleRawAtWorldS(
    worldS: number,
    direction: MountainRouteDirection = 1,
    out: { curvature: number; grade: number; bank: number } = { curvature: 0, grade: 0, bank: 0 },
  ): { curvature: number; grade: number; bank: number } {
    const seg = this.findSegment(worldS);
    if (!seg) {
      out.curvature = 0;
      out.grade = 0;
      out.bank = 0;
      return out;
    }

    const u = (worldS - seg.startS) / Math.max(seg.length, 1);
    let baseCurv = 0;
    if (u > 0 && u < 1) {
      if (seg.pattern === 'chicane') {
        baseCurv =
          u < 0.5
            ? seg.peakCurvature * cornerEnvelope(u * 2, 0.28)
            : seg.secondaryCurvature * cornerEnvelope((u - 0.5) * 2, 0.28);
      } else if (seg.pattern === 'double_apex') {
        const env = cornerEnvelope(u, 0.2);
        const midEase = 0.74 + 0.26 * Math.cos((u - 0.5) * Math.PI * 2) * -1;
        const blendK = seg.peakCurvature + (seg.secondaryCurvature - seg.peakCurvature) * quinticSmooth(u);
        baseCurv = blendK * env * (0.72 + 0.28 * midEase);
      } else if (seg.pattern === 'hairpin') {
        baseCurv = seg.peakCurvature * cornerEnvelope(u, 0.22);
      } else {
        baseCurv = seg.peakCurvature * cornerEnvelope(u, 0.26);
      }
    }

    const baseGrade = u > 0 && u < 1 ? seg.peakGrade * cornerEnvelope(u, 0.2) : 0;

    // Reverse travel inverts curvature sign and slope grade cleanly
    // Centripetal banking: left bend (k > 0, toward +X) lowers left inner edge (+X) via bank < 0, raises right outside (-X)!
    const curvature = baseCurv * direction;
    const grade = baseGrade * direction;
    const bank = Math.max(
      -MOUNTAIN_MAX_BANK_RAD,
      Math.min(MOUNTAIN_MAX_BANK_RAD, -curvature * BANK_PER_CURVATURE),
    );
    out.curvature = curvature;
    out.grade = grade;
    out.bank = bank;
    return out;
  }

  /** Smooth alpine altitude profile rising from 920 m (Start) to 1,960 m (Misty Summit Finish) */
  public sampleAltitudeMeters(worldS: number): number {
    const t = Math.max(0, Math.min(1, worldS / MOUNTAIN_ROUTE_LENGTH_M));
    const climb =
      MOUNTAIN_START_ALTITUDE_M +
      (MOUNTAIN_SUMMIT_ALTITUDE_M - MOUNTAIN_START_ALTITUDE_M) * quinticSmooth(t);
    const endFade = Math.sin(t * Math.PI);
    const undulation = (Math.sin(worldS * 0.0042) * 34 + Math.cos(worldS * 0.0085) * 16) * endFade;
    return Math.round(climb + undulation);
  }

  /** Builds the relative zero-allocation Frenet LUT centered at `progressS` facing `direction` */
  public buildFrame(progressS: number, direction: MountainRouteDirection = 1): void {
    if (Math.abs(progressS - this.lastBuildS) < 1e-4 && direction === this.lastBuildDir) {
      return;
    }
    this.lastBuildS = progressS;
    this.lastBuildDir = direction;

    const step = this.stepS;
    const count = this.sampleCount;
    const zeroIdx = Math.round((0 - HIGHWAY_ROAD_MIN_REL_S) / step);

    for (let i = 0; i < count; i++) {
      const relS = HIGHWAY_ROAD_MIN_REL_S + i * step;
      const worldS = progressS + relS * direction;
      const raw = this.sampleRawAtWorldS(worldS, direction, this.rawSampleScratch);
      this.lutCurvature[i] = raw.curvature;
      this.lutGrade[i] = raw.grade;
      this.lutBank[i] = raw.bank;
    }

    this.lutX[zeroIdx] = 0;
    this.lutY[zeroIdx] = 0;
    this.lutZ[zeroIdx] = 0;
    this.lutHeading[zeroIdx] = 0;

    for (let i = zeroIdx + 1; i < count; i++) {
      const kMid = 0.5 * (this.lutCurvature[i - 1] + this.lutCurvature[i]);
      const gMid = 0.5 * (this.lutGrade[i - 1] + this.lutGrade[i]);
      const hPrev = this.lutHeading[i - 1];
      const hMid = hPrev + 0.5 * kMid * step;
      this.lutHeading[i] = hPrev + kMid * step;
      this.lutX[i] = this.lutX[i - 1] + Math.sin(hMid) * step;
      this.lutZ[i] = this.lutZ[i - 1] + Math.cos(hMid) * step;
      this.lutY[i] = this.lutY[i - 1] + gMid * step;
    }

    for (let i = zeroIdx - 1; i >= 0; i--) {
      const kMid = 0.5 * (this.lutCurvature[i + 1] + this.lutCurvature[i]);
      const gMid = 0.5 * (this.lutGrade[i + 1] + this.lutGrade[i]);
      const hNext = this.lutHeading[i + 1];
      const hMid = hNext - 0.5 * kMid * step;
      this.lutHeading[i] = hNext - kMid * step;
      this.lutX[i] = this.lutX[i + 1] - Math.sin(hMid) * step;
      this.lutZ[i] = this.lutZ[i + 1] - Math.cos(hMid) * step;
      this.lutY[i] = this.lutY[i + 1] - gMid * step;
    }
  }

  public sampleAtRelS(relS: number, out: RoadCurveSample): RoadCurveSample {
    const f = (relS - HIGHWAY_ROAD_MIN_REL_S) / this.stepS;
    const maxI = this.sampleCount - 1;
    if (f <= 0) {
      out.x = this.lutX[0];
      out.y = this.lutY[0];
      out.z = this.lutZ[0];
      out.heading = this.lutHeading[0];
      out.curvature = this.lutCurvature[0];
      out.bank = this.lutBank[0];
      out.grade = this.lutGrade[0];
      return out;
    }
    if (f >= maxI) {
      out.x = this.lutX[maxI];
      out.y = this.lutY[maxI];
      out.z = this.lutZ[maxI];
      out.heading = this.lutHeading[maxI];
      out.curvature = this.lutCurvature[maxI];
      out.bank = this.lutBank[maxI];
      out.grade = this.lutGrade[maxI];
      return out;
    }
    const i0 = Math.floor(f);
    const i1 = i0 + 1;
    const t = f - i0;
    out.x = this.lutX[i0] + (this.lutX[i1] - this.lutX[i0]) * t;
    out.y = this.lutY[i0] + (this.lutY[i1] - this.lutY[i0]) * t;
    out.z = this.lutZ[i0] + (this.lutZ[i1] - this.lutZ[i0]) * t;
    out.heading = this.lutHeading[i0] + (this.lutHeading[i1] - this.lutHeading[i0]) * t;
    out.curvature = this.lutCurvature[i0] + (this.lutCurvature[i1] - this.lutCurvature[i0]) * t;
    out.bank = this.lutBank[i0] + (this.lutBank[i1] - this.lutBank[i0]) * t;
    out.grade = this.lutGrade[i0] + (this.lutGrade[i1] - this.lutGrade[i0]) * t;
    return out;
  }

  public getUpcomingCurveAlert(
    progressS: number,
    direction: MountainRouteDirection = 1,
  ): UpcomingCurveAlert {
    let maxPos = 0;
    let maxNeg = 0;
    let firstSign: -1 | 0 | 1 = 0;
    for (let d = 14; d <= 114; d += 10) {
      const k = this.sampleRawAtWorldS(progressS + d * direction, direction, this.rawSampleScratch).curvature;
      if (k > maxPos) maxPos = k;
      if (-k > maxNeg) maxNeg = -k;
      if (firstSign === 0 && Math.abs(k) > 0.0028) {
        firstSign = k > 0 ? 1 : -1;
      }
    }
    const peak = Math.max(maxPos, maxNeg);
    const isChicane = maxPos > 0.0042 && maxNeg > 0.0042;
    const directionSign: -1 | 0 | 1 =
      peak < 0.0028 ? 0 : isChicane ? firstSign : maxPos >= maxNeg ? 1 : -1;
    const severity: 0 | 1 | 2 | 3 =
      peak >= 0.017 ? 3 : peak >= 0.009 ? 2 : peak >= 0.004 ? 1 : 0;
    const out = this.alertScratch;
    out.direction = directionSign;
    out.severity = severity;
    out.isChicane = isChicane;
    out.peakAbsCurvature = peak;
    return out;
  }
}

/** O(log N) lower-bound binary search for sorted world-S prop arrays */
export function lowerBoundByS<T extends { s: number }>(arr: readonly T[], minS: number): number {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (arr[mid].s < minS) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Shared singleton 6.4 km handcrafted Mountain Trail route implementing WorldRoadQuery */
export const activeMountainRoute: MountainRouteCourse & WorldRoadQuery = new MountainRouteCourse(202605);
