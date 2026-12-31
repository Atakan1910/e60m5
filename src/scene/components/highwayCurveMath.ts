/**
 * Procedural, non-repeating curved motorway course generator & zero-allocation Frenet frame sampler.
 *
 * Coordinate conventions (matching StudioVenues, HighwayTraffic3D & GlbE60Model):
 * - +Z: forward direction along car's current road tangent at relS = 0
 * - +X: left side of road (fast lane = +4.6m)
 * - -X: right side of road (slow lane = -4.6m)
 * - +Y: up
 * - curvature > 0 => LEFT curve (+X), heading increases positively
 * - curvature < 0 => RIGHT curve (-X), heading decreases negatively
 * - bankRad = -clamp(curvature * BANK_GAIN, -MAX_BANK, MAX_BANK) so outside edge rises into every turn
 */

export type CourseProfile = 'highway' | 'mountain';

export type HighwaySegmentKind =
  | 'straight_fast'
  | 'gentle_left'
  | 'gentle_right'
  | 'sweeper_left'
  | 'sweeper_right'
  | 'tight_left'
  | 'tight_right'
  | 'chicane_lr'
  | 'chicane_rl'
  | 'double_apex_left'
  | 'double_apex_right';

export interface HighwayCourseSegment {
  index: number;
  kind: HighwaySegmentKind;
  startS: number;
  endS: number;
  length: number;
  /** Peak primary curvature in rad/m (+ left, - right) */
  peakCurvature: number;
  /** Secondary curvature for S-chicanes / double-apex bends */
  secondaryCurvature: number;
  /** Gentle rolling elevation grade peak in rad (viaduct crests/dips) */
  peakGrade: number;
}

export interface RoadCurveSample {
  x: number;
  y: number;
  z: number;
  heading: number;
  curvature: number;
  bank: number;
  grade: number;
}

export interface RoadWorldProjection {
  worldS: number;
  /** Signed lateral distance from road centerline: + = LEFT (+left normal), - = RIGHT (-left normal) */
  signedDist: number;
  centerX: number;
  centerY: number;
  centerZ: number;
  roadHeading: number;
  roadBank: number;
  roadGrade: number;
  curvature: number;
  /** Exact surface elevation at world (x, z) including superelevation and shoulder/embankment */
  surfaceY: number;
  /** World-space unit surface normal */
  normalX: number;
  normalY: number;
  normalZ: number;
  /** Road left-side unit horizontal vector (cos(roadHeading), 0, -sin(roadHeading)) */
  leftX: number;
  leftZ: number;
}

export interface WorldRoadQuery {
  sampleAtWorldS(worldS: number, out: RoadCurveSample): RoadCurveSample;
  projectWorldPoint(
    wx: number,
    wz: number,
    hintS: number,
    out: RoadWorldProjection,
  ): RoadWorldProjection;
  sampleGroundHeight(wx: number, wz: number, hintS: number): number;
}

export interface UpcomingCurveAlert {
  /** -1 = right, 0 = straight, 1 = left */
  direction: -1 | 0 | 1;
  /** 0 = straight, 1 = gentle, 2 = medium sweeper, 3 = sharp curve */
  severity: 0 | 1 | 2 | 3;
  isChicane: boolean;
  /** Peak curvature magnitude ahead in rad/m */
  peakAbsCurvature: number;
}

export const HIGHWAY_ROAD_MIN_REL_S = -52;
export const HIGHWAY_ROAD_MAX_REL_S = 224;
export const HIGHWAY_LUT_STEPS = 138; // 2.0m resolution across 276m span

const MAX_BANK_RAD = 0.055; // ~3.15 deg motorway superelevation
const BANK_PER_CURVATURE = 6.2;
/** Autobahn max curvature (rad/m): R >= ~870 m -> comfortable 300+ km/h full-throttle sweeps! */
export const AUTOBAHN_MAX_CURVATURE = 0.00115;
/** Autobahn max gentle grade (rad): ±1.8% so Vmax acceleration & sightlines stay clean */
export const AUTOBAHN_MAX_GRADE = 0.018;
const MOUNTAIN_MAX_BANK_RAD = 0.068; // ~3.9 deg alpine mountain pass banking
const MOUNTAIN_BANK_PER_CURVATURE = 5.4;
export const MOUNTAIN_BASE_ALTITUDE_M = 1460;

/** C2-continuous quintic smoothstep (0..1 -> 0..1 with zero 1st & 2nd derivatives at endpoints) */
export function quinticSmooth(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * c * (c * (c * 6 - 15) + 10);
}

/** Deterministic Mulberry32 PRNG for reproducible tests & fresh randomized runs */
function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth bell envelope for a single corner with clothoid entry/exit ramps */
function cornerEnvelope(u: number, ramp = 0.24): number {
  if (u <= 0 || u >= 1) return 0;
  if (u < ramp) return quinticSmooth(u / ramp);
  if (u > 1 - ramp) return quinticSmooth((1 - u) / ramp);
  return 1;
}

export function evaluateSegmentCurvature(seg: HighwayCourseSegment, s: number): number {
  const u = (s - seg.startS) / Math.max(seg.length, 1);
  if (u <= 0 || u >= 1) return 0;

  if (seg.kind === 'straight_fast') {
    return 0;
  }

  if (seg.kind === 'chicane_lr' || seg.kind === 'chicane_rl') {
    // Two smoothly linked opposite-direction bends (first half -> inflection -> second half)
    if (u < 0.5) {
      return seg.peakCurvature * cornerEnvelope(u * 2, 0.3);
    }
    return seg.secondaryCurvature * cornerEnvelope((u - 0.5) * 2, 0.3);
  }

  if (seg.kind === 'double_apex_left' || seg.kind === 'double_apex_right') {
    // Classic Autobahn / C1 double-apex bend: eases slightly mid-corner then tightens smoothly on exit!
    const base = cornerEnvelope(u, 0.2);
    const wave = 0.72 + 0.28 * Math.cos((u - 0.5) * Math.PI * 2) * -1;
    const tighten = u > 0.52 ? seg.secondaryCurvature / Math.max(Math.abs(seg.peakCurvature), 1e-4) : 1;
    return seg.peakCurvature * base * (0.65 + 0.35 * wave) * (0.85 + 0.15 * Math.abs(tighten));
  }

  return seg.peakCurvature * cornerEnvelope(u, 0.25);
}

export function evaluateSegmentGrade(seg: HighwayCourseSegment, s: number): number {
  if (Math.abs(seg.peakGrade) < 1e-5) return 0;
  const u = (s - seg.startS) / Math.max(seg.length, 1);
  if (u <= 0 || u >= 1) return 0;
  // Balanced full-period sine wave with zero net altitude drift over long runs
  return seg.peakGrade * Math.sin(u * Math.PI * 2) * cornerEnvelope(u, 0.18);
}

const AUTOBAHN_CURVE_KINDS: readonly HighwaySegmentKind[] = [
  'gentle_left',
  'gentle_right',
  'sweeper_left',
  'sweeper_right',
];

const MOUNTAIN_CURVE_KINDS: readonly HighwaySegmentKind[] = [
  'gentle_left',
  'gentle_right',
  'sweeper_left',
  'sweeper_right',
  'tight_left',
  'tight_right',
  'chicane_lr',
  'chicane_rl',
  'double_apex_left',
  'double_apex_right',
];

function getTurnSign(kind: HighwaySegmentKind): -1 | 0 | 1 {
  if (kind.endsWith('_left') || kind === 'chicane_lr') return 1;
  if (kind.endsWith('_right') || kind === 'chicane_rl') return -1;
  return 0;
}

/**
 * Infinite, non-repeating procedural motorway course with zero-allocation per-frame LUT integration.
 */
export class HighwayCourse {
  private rng: () => number;
  private profile: CourseProfile = 'highway';
  private segments: HighwayCourseSegment[] = [];
  private lastKind: HighwaySegmentKind = 'straight_fast';
  private recentKinds: HighwaySegmentKind[] = [];
  private cursorS = 0;
  private nextSegIndex = 0;
  private lastBuildS = Number.NaN;

  // Pre-allocated lookup tables spanning [MIN_REL_S .. MAX_REL_S]
  public readonly sampleCount = HIGHWAY_LUT_STEPS + 1;
  public readonly stepS = (HIGHWAY_ROAD_MAX_REL_S - HIGHWAY_ROAD_MIN_REL_S) / HIGHWAY_LUT_STEPS;
  private readonly lutX = new Float32Array(HIGHWAY_LUT_STEPS + 1);
  private readonly lutY = new Float32Array(HIGHWAY_LUT_STEPS + 1);
  private readonly lutZ = new Float32Array(HIGHWAY_LUT_STEPS + 1);
  private readonly lutHeading = new Float32Array(HIGHWAY_LUT_STEPS + 1);
  private readonly lutCurvature = new Float32Array(HIGHWAY_LUT_STEPS + 1);
  private readonly lutBank = new Float32Array(HIGHWAY_LUT_STEPS + 1);
  private readonly lutGrade = new Float32Array(HIGHWAY_LUT_STEPS + 1);

  // Persistent World-Space Spine LUT (step = 2.0m, origin s=0 at (0,0,0) facing +Z)
  public readonly worldMinS = -120;
  public readonly worldStepS = 2.0;
  private worldCount = 0;
  private worldCapacity = 4096;
  private wX = new Float32Array(4096);
  private wY = new Float32Array(4096);
  private wZ = new Float32Array(4096);
  private wHeading = new Float32Array(4096);
  private wCurv = new Float32Array(4096);
  private wBank = new Float32Array(4096);
  private wGrade = new Float32Array(4096);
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

  constructor(seed = 1337, profile: CourseProfile = 'highway') {
    this.rng = createMulberry32(seed);
    this.reset(seed, profile);
  }

  public getProfile(): CourseProfile {
    return this.profile;
  }

  public reset(seed: number, profile: CourseProfile = 'highway'): void {
    this.rng = createMulberry32(seed);
    this.profile = profile;
    this.segments = [];
    this.recentKinds = [];
    this.lastKind = 'straight_fast';
    this.cursorS = -80;
    this.nextSegIndex = 0;
    this.lastBuildS = Number.NaN;

    if (profile === 'mountain') {
      // Short scenic overlook launch straightaway curving immediately into a sunlit alpine pass bend
      this.pushSegment('straight_fast', 118, 0, 0, 0.018);
      const firstLeft = this.rng() >= 0.5;
      this.pushSegment(
        firstLeft ? 'sweeper_left' : 'sweeper_right',
        120 + this.rng() * 35,
        (firstLeft ? 1 : -1) * (0.0072 + this.rng() * 0.0018),
        0,
        0.032 * (this.rng() >= 0.5 ? 1 : -1),
      );
    } else {
      // German Autobahn profile: immediate 2.6 km dead-straight launch corridor for full Stage 1-3 Vmax pulls!
      this.pushSegment('straight_fast', 2680, 0, 0, 0);
      // Followed by a sweeping ultra-wide radius curve (R ~1,100 m, flat-out at 320+ km/h!)
      const firstLeft = this.rng() >= 0.5;
      this.pushSegment(
        firstLeft ? 'gentle_left' : 'gentle_right',
        620 + this.rng() * 180,
        (firstLeft ? 1 : -1) * (0.00072 + this.rng() * 0.00028),
        0,
        0.011 * (this.rng() >= 0.5 ? 1 : -1),
      );
    }
    this.ensureAhead(450);
    this.initWorldSpine();
    this.buildFrame(0);
  }

  private growWorldBuffers(neededCount: number): void {
    if (neededCount <= this.worldCapacity) return;
    let nextCap = this.worldCapacity;
    while (nextCap < neededCount) nextCap *= 2;
    const grow = (src: Float32Array) => {
      const dst = new Float32Array(nextCap);
      dst.set(src.subarray(0, this.worldCount));
      return dst;
    };
    this.wX = grow(this.wX);
    this.wY = grow(this.wY);
    this.wZ = grow(this.wZ);
    this.wHeading = grow(this.wHeading);
    this.wCurv = grow(this.wCurv);
    this.wBank = grow(this.wBank);
    this.wGrade = grow(this.wGrade);
    this.worldCapacity = nextCap;
  }

  private initWorldSpine(): void {
    const zeroIdx = Math.round((0 - this.worldMinS) / this.worldStepS);
    const initCount = zeroIdx + 240; // -120m .. +360m
    this.growWorldBuffers(initCount);
    this.worldCount = initCount;

    for (let i = 0; i < initCount; i++) {
      const s = this.worldMinS + i * this.worldStepS;
      const raw = this.sampleRawAtWorldS(s);
      this.wCurv[i] = raw.curvature;
      this.wGrade[i] = raw.grade;
      this.wBank[i] = raw.bank;
    }

    this.wX[zeroIdx] = 0;
    this.wY[zeroIdx] = 0;
    this.wZ[zeroIdx] = 0;
    this.wHeading[zeroIdx] = 0;

    const step = this.worldStepS;
    for (let i = zeroIdx + 1; i < initCount; i++) {
      const kMid = 0.5 * (this.wCurv[i - 1] + this.wCurv[i]);
      const gMid = 0.5 * (this.wGrade[i - 1] + this.wGrade[i]);
      const hPrev = this.wHeading[i - 1];
      const hMid = hPrev + 0.5 * kMid * step;
      this.wHeading[i] = hPrev + kMid * step;
      this.wX[i] = this.wX[i - 1] + Math.sin(hMid) * step;
      this.wZ[i] = this.wZ[i - 1] + Math.cos(hMid) * step;
      this.wY[i] = this.wY[i - 1] + gMid * step;
    }
    for (let i = zeroIdx - 1; i >= 0; i--) {
      const kMid = 0.5 * (this.wCurv[i + 1] + this.wCurv[i]);
      const gMid = 0.5 * (this.wGrade[i + 1] + this.wGrade[i]);
      const hNext = this.wHeading[i + 1];
      const hMid = hNext - 0.5 * kMid * step;
      this.wHeading[i] = hNext - kMid * step;
      this.wX[i] = this.wX[i + 1] - Math.sin(hMid) * step;
      this.wZ[i] = this.wZ[i + 1] - Math.cos(hMid) * step;
      this.wY[i] = this.wY[i + 1] - gMid * step;
    }
  }

  private ensureWorldSpineTo(targetWorldS: number): void {
    const neededIdx = Math.ceil((targetWorldS + 320 - this.worldMinS) / this.worldStepS);
    if (neededIdx < this.worldCount) return;
    const prevCount = this.worldCount;
    const nextCount = neededIdx + 64;
    this.ensureAhead(this.worldMinS + nextCount * this.worldStepS);
    this.growWorldBuffers(nextCount);
    const step = this.worldStepS;
    for (let i = prevCount; i < nextCount; i++) {
      const s = this.worldMinS + i * step;
      const raw = this.sampleRawAtWorldS(s);
      this.wCurv[i] = raw.curvature;
      this.wGrade[i] = raw.grade;
      this.wBank[i] = raw.bank;
      const kMid = 0.5 * (this.wCurv[i - 1] + this.wCurv[i]);
      const gMid = 0.5 * (this.wGrade[i - 1] + this.wGrade[i]);
      const hPrev = this.wHeading[i - 1];
      const hMid = hPrev + 0.5 * kMid * step;
      this.wHeading[i] = hPrev + kMid * step;
      this.wX[i] = this.wX[i - 1] + Math.sin(hMid) * step;
      this.wZ[i] = this.wZ[i - 1] + Math.cos(hMid) * step;
      this.wY[i] = this.wY[i - 1] + gMid * step;
    }
    this.worldCount = nextCount;
  }

  /** Zero-allocation O(1) world-space query along the motorway centerline */
  public sampleAtWorldS(worldS: number, out: RoadCurveSample): RoadCurveSample {
    this.ensureWorldSpineTo(worldS);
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

  /** Projects any world-space point (wx, wz) onto the closest motorway centerline point & ground surface */
  public projectWorldPoint(
    wx: number,
    wz: number,
    hintS: number,
    out: RoadWorldProjection,
  ): RoadWorldProjection {
    this.ensureWorldSpineTo(Math.max(0, hintS) + 120);
    const maxI = this.worldCount - 1;
    const hintIdx = Math.max(0, Math.min(maxI, Math.round((hintS - this.worldMinS) / this.worldStepS)));
    const lo = Math.max(0, hintIdx - 48);
    const hi = Math.min(maxI, hintIdx + 48);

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
    // Global fallback if vehicle wandered far from hintS
    if (bestD2 > 900) {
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

    // Refine continuous arc-length along adjacent segment(s)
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
    const surfaceY = cy + signedDist * Math.sin(bank);

    // Surface normal rotated by grade (pitch) and bank (roll) along road tangent
    const sinB = Math.sin(bank);
    const cosB = Math.cos(bank);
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

  public getSegments(): readonly HighwayCourseSegment[] {
    return this.segments;
  }

  private pushSegment(
    kind: HighwaySegmentKind,
    length: number,
    peakCurvature: number,
    secondaryCurvature: number,
    peakGrade: number,
  ): void {
    const seg: HighwayCourseSegment = {
      index: this.nextSegIndex++,
      kind,
      startS: this.cursorS,
      endS: this.cursorS + length,
      length,
      peakCurvature,
      secondaryCurvature,
      peakGrade,
    };
    this.segments.push(seg);
    this.cursorS = seg.endS;
    this.lastKind = kind;
    this.recentKinds.push(kind);
    if (this.recentKinds.length > 4) {
      this.recentKinds.shift();
    }
  }

  private appendRandomSegment(): void {
    const r = this.rng;
    const isMountain = this.profile === 'mountain';

    if (!isMountain) {
      // AUTOBAHN HIGH-SPEED PROFILE:
      // - >= 75-80% pure dead-straight corridors (each 2.2 .. 3.8 km uninterrupted!)
      // - Remaining 20-25% ultra-wide 300+ km/h sweepers (|curvature| <= 0.00115 rad/m, R >= 870 m)
      // - Gentle grades strictly <= ±1.6% (±0.016 rad) so Vmax pulls & sightlines remain pristine
      if (this.lastKind !== 'straight_fast') {
        const straightLen = 2200 + r() * 1600; // 2.2 km .. 3.8 km uninterrupted straightaway!
        const gentleGrade = r() < 0.5 ? (r() >= 0.5 ? 1 : -1) * (0.006 + r() * 0.01) : 0;
        this.pushSegment('straight_fast', straightLen, 0, 0, gentleGrade);
        return;
      }

      const prevCurve = [...this.recentKinds].reverse().find((k) => k !== 'straight_fast');
      const prevSign = prevCurve ? getTurnSign(prevCurve) : 0;
      const filtered = AUTOBAHN_CURVE_KINDS.filter((k) => {
        if (k === prevCurve) return false;
        if (prevSign !== 0 && getTurnSign(k) === prevSign && r() < 0.72) return false;
        return true;
      });
      const pool = filtered.length > 0 ? filtered : AUTOBAHN_CURVE_KINDS;
      const kind = pool[Math.floor(r() * pool.length)];
      const sign = kind.endsWith('_left') ? 1 : -1;
      const grade = r() < 0.45 ? (r() >= 0.5 ? 1 : -1) * (0.006 + r() * 0.01) : 0;

      if (kind === 'gentle_left' || kind === 'gentle_right') {
        this.pushSegment(kind, 540 + r() * 240, sign * (0.00055 + r() * 0.00028), 0, grade);
      } else {
        this.pushSegment(kind, 580 + r() * 260, sign * (0.00078 + r() * 0.00032), 0, grade);
      }
      return;
    }

    // Legacy mountain curve profile (used by highwayCurveMath tests)
    if (this.lastKind !== 'straight_fast' && r() < 0.16) {
      const len = 52 + r() * 58;
      const grade = (r() >= 0.5 ? 1 : -1) * (0.022 + r() * 0.03);
      this.pushSegment('straight_fast', len, 0, 0, grade);
      return;
    }

    const prevSign = getTurnSign(this.lastKind);
    const filtered = MOUNTAIN_CURVE_KINDS.filter((k) => {
      if (this.recentKinds.slice(-3).includes(k)) return false;
      if (prevSign !== 0 && getTurnSign(k) === prevSign && r() < 0.78) return false;
      return true;
    });
    const pool = filtered.length > 0 ? filtered : MOUNTAIN_CURVE_KINDS.filter((k) => k !== this.lastKind);
    const kind = pool[Math.floor(r() * pool.length)];
    const grade = (r() >= 0.45 ? 1 : -1) * (0.024 + r() * 0.032);

    switch (kind) {
      case 'gentle_left':
      case 'gentle_right': {
        const sign = kind === 'gentle_left' ? 1 : -1;
        this.pushSegment(kind, 110 + r() * 65, sign * (0.0044 + r() * 0.0018), 0, grade);
        break;
      }
      case 'sweeper_left':
      case 'sweeper_right': {
        const sign = kind === 'sweeper_left' ? 1 : -1;
        this.pushSegment(kind, 100 + r() * 55, sign * (0.0068 + r() * 0.0024), 0, grade);
        break;
      }
      case 'tight_left':
      case 'tight_right': {
        const sign = kind === 'tight_left' ? 1 : -1;
        this.pushSegment(kind, 82 + r() * 42, sign * (0.0092 + r() * 0.0025), 0, grade * 0.75);
        break;
      }
      case 'chicane_lr':
      case 'chicane_rl': {
        const sign = kind === 'chicane_lr' ? 1 : -1;
        const k1 = sign * (0.0068 + r() * 0.0026);
        const k2 = -sign * (0.0072 + r() * 0.0028);
        this.pushSegment(kind, 155 + r() * 60, k1, k2, grade * 0.85);
        break;
      }
      case 'double_apex_left':
      case 'double_apex_right': {
        const sign = kind === 'double_apex_left' ? 1 : -1;
        const k1 = sign * (0.0062 + r() * 0.0022);
        const k2 = sign * (0.0085 + r() * 0.0024);
        this.pushSegment(kind, 150 + r() * 55, k1, k2, grade);
        break;
      }
      default:
        this.pushSegment('straight_fast', 65 + r() * 50, 0, 0, grade);
    }
  }

  public ensureAhead(worldS: number): void {
    const needed = worldS + HIGHWAY_ROAD_MAX_REL_S + 160;
    while (this.cursorS < needed) {
      this.appendRandomSegment();
    }
    // Prune ancient passed segments far behind the horizon so memory stays bounded O(1) even after 1000 km!
    const pruneBefore = worldS + HIGHWAY_ROAD_MIN_REL_S - 180;
    while (this.segments.length > 6 && this.segments[0].endS < pruneBefore) {
      this.segments.shift();
    }
  }

  private findSegment(worldS: number): HighwayCourseSegment | null {
    const segs = this.segments;
    for (let i = 0; i < segs.length; i++) {
      const seg = segs[i];
      if (worldS >= seg.startS && worldS <= seg.endS) {
        return seg;
      }
    }
    return null;
  }

  private computeBank(curvature: number): number {
    const maxB = this.profile === 'mountain' ? MOUNTAIN_MAX_BANK_RAD : MAX_BANK_RAD;
    const gain = this.profile === 'mountain' ? MOUNTAIN_BANK_PER_CURVATURE : BANK_PER_CURVATURE;
    return Math.max(-maxB, Math.min(maxB, -curvature * gain));
  }

  private readonly rawSampleScratch = { curvature: 0, grade: 0, bank: 0 };
  private readonly alertScratch: UpcomingCurveAlert = {
    direction: 0,
    severity: 0,
    isChicane: false,
    peakAbsCurvature: 0,
  };

  public sampleRawAtWorldS(
    worldS: number,
    out: { curvature: number; grade: number; bank: number } = { curvature: 0, grade: 0, bank: 0 },
  ): { curvature: number; grade: number; bank: number } {
    this.ensureAhead(worldS);
    const seg = this.findSegment(worldS);
    if (!seg) {
      out.curvature = 0;
      out.grade = 0;
      out.bank = 0;
      return out;
    }
    const curvature = evaluateSegmentCurvature(seg, worldS);
    const grade = evaluateSegmentGrade(seg, worldS);
    const bank = this.computeBank(curvature);
    out.curvature = curvature;
    out.grade = grade;
    out.bank = bank;
    return out;
  }

  /** Smooth scenic altitude estimate along the mountain pass (meters above sea level) */
  public sampleAltitudeMeters(worldS: number): number {
    const ridgeWave =
      Math.sin(worldS * 0.0022) * 85 +
      Math.sin(worldS * 0.0068 + 0.9) * 32 +
      Math.cos(worldS * 0.0011) * 48;
    return Math.round(MOUNTAIN_BASE_ALTITUDE_M + ridgeWave);
  }

  /**
   * Builds the relative Frenet LUT centered at player's current world odometer `baseS`
   * (where relS = 0 sits at exact origin (0, 0, 0) with heading = 0 pointing along +Z).
   */
  public buildFrame(baseS: number): void {
    if (Math.abs(baseS - this.lastBuildS) < 1e-4) return;
    this.lastBuildS = baseS;
    this.ensureAhead(baseS);

    const step = this.stepS;
    const count = this.sampleCount;
    const zeroIdx = Math.round((0 - HIGHWAY_ROAD_MIN_REL_S) / step);

    // 1. Sample curvature, grade & banking at every LUT node
    for (let i = 0; i < count; i++) {
      const worldS = baseS + HIGHWAY_ROAD_MIN_REL_S + i * step;
      const seg = this.findSegment(worldS);
      const k = seg ? evaluateSegmentCurvature(seg, worldS) : 0;
      const g = seg ? evaluateSegmentGrade(seg, worldS) : 0;
      this.lutCurvature[i] = k;
      this.lutGrade[i] = g;
      this.lutBank[i] = this.computeBank(k);
    }

    // 2. Anchor origin at zeroIdx (relS = 0)
    this.lutX[zeroIdx] = 0;
    this.lutY[zeroIdx] = 0;
    this.lutZ[zeroIdx] = 0;
    this.lutHeading[zeroIdx] = 0;

    // 3. Integrate forward from relS = 0 -> +MAX_REL_S (midpoint Runge-Kutta 2nd order -> exact arc width!)
    for (let i = zeroIdx + 1; i < count; i++) {
      const kMid = 0.5 * (this.lutCurvature[i - 1] + this.lutCurvature[i]);
      const gMid = 0.5 * (this.lutGrade[i - 1] + this.lutGrade[i]);
      const hPrev = this.lutHeading[i - 1];
      const hMid = hPrev + 0.5 * kMid * step;
      const hNext = hPrev + kMid * step;
      this.lutHeading[i] = hNext;
      this.lutX[i] = this.lutX[i - 1] + Math.sin(hMid) * step;
      this.lutZ[i] = this.lutZ[i - 1] + Math.cos(hMid) * step;
      this.lutY[i] = this.lutY[i - 1] + gMid * step;
    }

    // 4. Integrate backward from relS = 0 -> MIN_REL_S
    for (let i = zeroIdx - 1; i >= 0; i--) {
      const kMid = 0.5 * (this.lutCurvature[i + 1] + this.lutCurvature[i]);
      const gMid = 0.5 * (this.lutGrade[i + 1] + this.lutGrade[i]);
      const hNext = this.lutHeading[i + 1];
      const hMid = hNext - 0.5 * kMid * step;
      const hPrev = hNext - kMid * step;
      this.lutHeading[i] = hPrev;
      this.lutX[i] = this.lutX[i + 1] - Math.sin(hMid) * step;
      this.lutZ[i] = this.lutZ[i + 1] - Math.cos(hMid) * step;
      this.lutY[i] = this.lutY[i + 1] - gMid * step;
    }
  }

  /**
   * Zero-allocation interpolated query of the current frame LUT at any relative arc distance `relS`.
   */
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

  /**
   * Scans the upcoming 18m..115m lookahead window to drive HUD corner warning cues and adaptive camera look-ahead.
   */
  public getUpcomingCurveAlert(baseS: number): UpcomingCurveAlert {
    let maxPos = 0;
    let maxNeg = 0;
    let firstSign: -1 | 0 | 1 = 0;
    for (let d = 14; d <= 114; d += 10) {
      const k = this.sampleRawAtWorldS(baseS + d, this.rawSampleScratch).curvature;
      if (k > maxPos) maxPos = k;
      if (-k > maxNeg) maxNeg = -k;
      if (firstSign === 0 && Math.abs(k) > 0.0022) {
        firstSign = k > 0 ? 1 : -1;
      }
    }
    const peak = Math.max(maxPos, maxNeg);
    const isChicane = maxPos > 0.0032 && maxNeg > 0.0032;
    const direction: -1 | 0 | 1 =
      peak < 0.0022 ? 0 : isChicane ? firstSign : maxPos >= maxNeg ? 1 : -1;
    const severity: 0 | 1 | 2 | 3 =
      peak >= 0.0062 ? 3 : peak >= 0.004 ? 2 : peak >= 0.0022 ? 1 : 0;
    const out = this.alertScratch;
    out.direction = direction;
    out.severity = severity;
    out.isChicane = isChicane;
    out.peakAbsCurvature = peak;
    return out;
  }
}

/**
 * Shared singleton course instance synchronized between StudioVenues (curved road/barriers/props),
 * HighwayTraffic3D (curved AI cars), GlbE60Model (centrifugal physics), and CameraRig (apex look-ahead).
 */
export const activeHighwayCourse = new HighwayCourse(Date.now() & 0xfffffff);
