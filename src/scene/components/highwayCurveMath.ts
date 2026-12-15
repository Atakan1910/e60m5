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

const CURVE_KINDS: readonly HighwaySegmentKind[] = [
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

  constructor(seed = 1337) {
    this.rng = createMulberry32(seed);
    this.reset(seed);
  }

  public reset(seed: number): void {
    this.rng = createMulberry32(seed);
    this.segments = [];
    this.recentKinds = [];
    this.lastKind = 'straight_fast';
    this.cursorS = -80;
    this.nextSegIndex = 0;
    this.lastBuildS = Number.NaN;

    // Opening 115m straightaway so player enters cleanly centered, then immediately sees first curve sweeping ahead!
    this.pushSegment('straight_fast', 145, 0, 0, 0);
    // Guarantee an inviting first medium sweeper visible right from highway spawn (~65m ahead)
    const firstLeft = this.rng() >= 0.5;
    this.pushSegment(
      firstLeft ? 'sweeper_left' : 'sweeper_right',
      175 + this.rng() * 45,
      (firstLeft ? 1 : -1) * (0.0046 + this.rng() * 0.0014),
      0,
      0.014 * (this.rng() >= 0.5 ? 1 : -1),
    );
    this.ensureAhead(450);
    this.buildFrame(0);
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
    // Insert brisk breathing straightaways occasionally (never back-to-back)
    if (this.lastKind !== 'straight_fast' && r() < 0.24) {
      const len = 85 + r() * 115;
      const grade = (r() < 0.55 ? (r() >= 0.5 ? 1 : -1) * (0.01 + r() * 0.016) : 0);
      this.pushSegment('straight_fast', len, 0, 0, grade);
      return;
    }

    const prevSign = getTurnSign(this.lastKind);
    // Avoid repeating any of the last 3 exact kinds & encourage alternating left/right variety
    const filtered = CURVE_KINDS.filter((k) => {
      if (this.recentKinds.slice(-3).includes(k)) return false;
      if (prevSign !== 0 && getTurnSign(k) === prevSign && r() < 0.65) return false;
      return true;
    });
    const pool = filtered.length > 0 ? filtered : CURVE_KINDS.filter((k) => k !== this.lastKind);
    const kind = pool[Math.floor(r() * pool.length)];
    const grade = r() < 0.68 ? (r() >= 0.5 ? 1 : -1) * (0.012 + r() * 0.02) : 0;

    switch (kind) {
      case 'gentle_left':
      case 'gentle_right': {
        const sign = kind === 'gentle_left' ? 1 : -1;
        this.pushSegment(kind, 175 + r() * 115, sign * (0.0024 + r() * 0.0014), 0, grade);
        break;
      }
      case 'sweeper_left':
      case 'sweeper_right': {
        const sign = kind === 'sweeper_left' ? 1 : -1;
        this.pushSegment(kind, 145 + r() * 85, sign * (0.0044 + r() * 0.002), 0, grade);
        break;
      }
      case 'tight_left':
      case 'tight_right': {
        const sign = kind === 'tight_left' ? 1 : -1;
        this.pushSegment(kind, 115 + r() * 60, sign * (0.0066 + r() * 0.002), 0, grade * 0.7);
        break;
      }
      case 'chicane_lr':
      case 'chicane_rl': {
        const sign = kind === 'chicane_lr' ? 1 : -1;
        const k1 = sign * (0.0046 + r() * 0.0024);
        const k2 = -sign * (0.0048 + r() * 0.0026);
        this.pushSegment(kind, 210 + r() * 90, k1, k2, grade * 0.8);
        break;
      }
      case 'double_apex_left':
      case 'double_apex_right': {
        const sign = kind === 'double_apex_left' ? 1 : -1;
        const k1 = sign * (0.0042 + r() * 0.0018);
        const k2 = sign * (0.0058 + r() * 0.002);
        this.pushSegment(kind, 215 + r() * 85, k1, k2, grade);
        break;
      }
      default:
        this.pushSegment('straight_fast', 110 + r() * 80, 0, 0, grade);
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

  public sampleRawAtWorldS(worldS: number): { curvature: number; grade: number; bank: number } {
    this.ensureAhead(worldS);
    const seg = this.findSegment(worldS);
    if (!seg) return { curvature: 0, grade: 0, bank: 0 };
    const curvature = evaluateSegmentCurvature(seg, worldS);
    const grade = evaluateSegmentGrade(seg, worldS);
    const bank = Math.max(-MAX_BANK_RAD, Math.min(MAX_BANK_RAD, -curvature * BANK_PER_CURVATURE));
    return { curvature, grade, bank };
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
      this.lutBank[i] = Math.max(-MAX_BANK_RAD, Math.min(MAX_BANK_RAD, -k * BANK_PER_CURVATURE));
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
      const k = this.sampleRawAtWorldS(baseS + d).curvature;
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
    return { direction, severity, isChicane, peakAbsCurvature: peak };
  }
}

/**
 * Shared singleton course instance synchronized between StudioVenues (curved road/barriers/props),
 * HighwayTraffic3D (curved AI cars), GlbE60Model (centrifugal physics), and CameraRig (apex look-ahead).
 */
export const activeHighwayCourse = new HighwayCourse(Date.now() & 0xfffffff);
