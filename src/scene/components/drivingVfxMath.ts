/**
 * Zero-GC Structure-of-Arrays (SoA) object pools & thermal helpers for real-time driving VFX:
 * - Tire smoke puffs (drift / wheelspin / ABS-off lockup)
 * - Asphalt skid marks (road-relative relS strips curving seamlessly along the Frenet LUT)
 * - Metallic barrier scrape sparks (ballistic + ground bounce)
 * - Dynamic brake disc thermal heating/cooling model
 */

export const SMOKE_POOL_SIZE = 96;
export const SKID_POOL_SIZE = 144;
export const SPARK_POOL_SIZE = 56;

export class SmokeParticlePool {
  public readonly capacity: number;
  public readonly active: Uint8Array;
  public readonly x: Float32Array;
  public readonly y: Float32Array;
  public readonly z: Float32Array;
  public readonly vx: Float32Array;
  public readonly vy: Float32Array;
  public readonly vz: Float32Array;
  public readonly age: Float32Array;
  public readonly maxAge: Float32Array;
  public readonly startScale: Float32Array;
  public readonly endScale: Float32Array;
  public readonly rot: Float32Array;
  private cursor = 0;

  constructor(capacity = SMOKE_POOL_SIZE) {
    this.capacity = capacity;
    this.active = new Uint8Array(capacity);
    this.x = new Float32Array(capacity);
    this.y = new Float32Array(capacity);
    this.z = new Float32Array(capacity);
    this.vx = new Float32Array(capacity);
    this.vy = new Float32Array(capacity);
    this.vz = new Float32Array(capacity);
    this.age = new Float32Array(capacity);
    this.maxAge = new Float32Array(capacity);
    this.startScale = new Float32Array(capacity);
    this.endScale = new Float32Array(capacity);
    this.rot = new Float32Array(capacity);
  }

  public clear(): void {
    this.active.fill(0);
    this.cursor = 0;
  }

  public spawn(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    maxAge: number,
    startScale: number,
    endScale: number,
    rot = 0,
  ): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.capacity;
    this.active[i] = 1;
    this.x[i] = x;
    this.y[i] = y;
    this.z[i] = z;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.vz[i] = vz;
    this.age[i] = 0;
    this.maxAge[i] = Math.max(0.15, maxAge);
    this.startScale[i] = startScale;
    this.endScale[i] = endScale;
    this.rot[i] = rot;
  }

  public step(dt: number, roadSpeedMps: number): number {
    let alive = 0;
    const drag = Math.exp(-2.8 * dt);
    for (let i = 0; i < this.capacity; i++) {
      if (this.active[i] === 0) continue;
      const nextAge = this.age[i] + dt;
      if (nextAge >= this.maxAge[i]) {
        this.active[i] = 0;
        continue;
      }
      this.age[i] = nextAge;
      this.vx[i] *= drag;
      this.vy[i] *= Math.exp(-1.4 * dt);
      this.x[i] += this.vx[i] * dt;
      this.y[i] += this.vy[i] * dt;
      this.z[i] += (this.vz[i] - roadSpeedMps * 0.78) * dt;
      this.rot[i] += 0.9 * dt;
      alive++;
    }
    return alive;
  }
}

export class SkidMarkPool {
  public readonly capacity: number;
  public readonly active: Uint8Array;
  public readonly x: Float32Array;
  public readonly y: Float32Array;
  public readonly z: Float32Array;
  public readonly heading: Float32Array;
  public readonly pitch: Float32Array;
  public readonly roll: Float32Array;
  public readonly width: Float32Array;
  public readonly length: Float32Array;
  public readonly age: Float32Array;
  public readonly maxAge: Float32Array;
  private cursor = 0;

  constructor(capacity = SKID_POOL_SIZE) {
    this.capacity = capacity;
    this.active = new Uint8Array(capacity);
    this.x = new Float32Array(capacity);
    this.y = new Float32Array(capacity);
    this.z = new Float32Array(capacity);
    this.heading = new Float32Array(capacity);
    this.pitch = new Float32Array(capacity);
    this.roll = new Float32Array(capacity);
    this.width = new Float32Array(capacity);
    this.length = new Float32Array(capacity);
    this.age = new Float32Array(capacity);
    this.maxAge = new Float32Array(capacity);
  }

  public clear(): void {
    this.active.fill(0);
    this.cursor = 0;
  }

  public stampWorld(
    x: number,
    y: number,
    z: number,
    heading: number,
    pitch: number,
    roll: number,
    width: number,
    length: number,
    maxAge = 7.0,
  ): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.capacity;
    this.active[i] = 1;
    this.x[i] = x;
    this.y[i] = y;
    this.z[i] = z;
    this.heading[i] = heading;
    this.pitch[i] = pitch;
    this.roll[i] = roll;
    this.width[i] = width;
    this.length[i] = Math.max(0.35, Math.min(2.6, length));
    this.age[i] = 0;
    this.maxAge[i] = maxAge;
  }

  public step(dt: number): number {
    let alive = 0;
    for (let i = 0; i < this.capacity; i++) {
      if (this.active[i] === 0) continue;
      const nextAge = this.age[i] + dt;
      if (nextAge >= this.maxAge[i]) {
        this.active[i] = 0;
        continue;
      }
      this.age[i] = nextAge;
      alive++;
    }
    return alive;
  }
}

export class SparkParticlePool {
  public readonly capacity: number;
  public readonly active: Uint8Array;
  public readonly x: Float32Array;
  public readonly y: Float32Array;
  public readonly z: Float32Array;
  public readonly vx: Float32Array;
  public readonly vy: Float32Array;
  public readonly vz: Float32Array;
  public readonly age: Float32Array;
  public readonly maxAge: Float32Array;
  private cursor = 0;

  constructor(capacity = SPARK_POOL_SIZE) {
    this.capacity = capacity;
    this.active = new Uint8Array(capacity);
    this.x = new Float32Array(capacity);
    this.y = new Float32Array(capacity);
    this.z = new Float32Array(capacity);
    this.vx = new Float32Array(capacity);
    this.vy = new Float32Array(capacity);
    this.vz = new Float32Array(capacity);
    this.age = new Float32Array(capacity);
    this.maxAge = new Float32Array(capacity);
  }

  public clear(): void {
    this.active.fill(0);
    this.cursor = 0;
  }

  public spawn(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    maxAge: number,
  ): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.capacity;
    this.active[i] = 1;
    this.x[i] = x;
    this.y[i] = y;
    this.z[i] = z;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.vz[i] = vz;
    this.age[i] = 0;
    this.maxAge[i] = Math.max(0.08, maxAge);
  }

  public step(dt: number, roadSpeedMps = 0, groundY = 0): number {
    let alive = 0;
    const floorY = groundY + 0.04;
    for (let i = 0; i < this.capacity; i++) {
      if (this.active[i] === 0) continue;
      const nextAge = this.age[i] + dt;
      if (nextAge >= this.maxAge[i]) {
        this.active[i] = 0;
        continue;
      }
      this.age[i] = nextAge;
      this.vy[i] -= 15.5 * dt;
      this.x[i] += this.vx[i] * dt;
      this.y[i] += this.vy[i] * dt;
      this.z[i] += (this.vz[i] - roadSpeedMps * 0.85) * dt;
      if (this.y[i] < floorY) {
        this.y[i] = floorY;
        this.vy[i] = Math.abs(this.vy[i]) * 0.42;
      }
      alive++;
    }
    return alive;
  }
}

/**
 * Steps brake rotor thermal heat in [0, 1] based on active braking pressure and vehicle speed.
 * Sustained/heavy braking from high speed heats steel/carbon-ceramic discs visibly red-orange;
 * airflow cools them progressively once off the pedal.
 */
export function stepBrakeRotorHeat(
  currentHeat: number,
  braking: boolean,
  speedKmh: number,
  dt: number,
): number {
  const safeDt = Math.max(0, Math.min(0.05, dt));
  const absSpd = Math.abs(speedKmh);
  const speedNorm = Math.min(1, absSpd / 220);

  let next = currentHeat;
  if (braking && absSpd > 22) {
    const heatRate = 0.24 + speedNorm * 0.62;
    next += heatRate * safeDt;
  } else {
    const coolRate = 0.1 + speedNorm * 0.24;
    next -= coolRate * safeDt;
  }
  return next < 0 ? 0 : next > 1 ? 1 : next;
}

export interface BrakeRotorGlow {
  r: number;
  g: number;
  b: number;
  emissiveIntensity: number;
}

/**
 * Converts normalized brake rotor temperature [0..1] to physical blackbody RGB & emissive intensity.
 * Accepts a reusable `out` object for zero-allocation 60-FPS useFrame updates!
 * Below 0.18 discs stay cool steel; above 0.18 they glow deep cherry -> molten bright orange.
 */
export function evaluateBrakeRotorGlow(
  heat: number,
  out: BrakeRotorGlow = { r: 0, g: 0, b: 0, emissiveIntensity: 0 },
): BrakeRotorGlow {
  if (heat <= 0.18) {
    out.r = 0;
    out.g = 0;
    out.b = 0;
    out.emissiveIntensity = 0;
    return out;
  }
  const t = Math.min(1, (heat - 0.18) / 0.82);
  // Deep cherry red (#8a0a00) -> bright orange-red (#ff4808) -> glowing molten amber (#ff8820)
  out.r = 0.54 + t * 0.46;
  out.g = 0.03 + t * t * 0.52;
  out.b = Math.max(0, t - 0.55) * 0.28;
  out.emissiveIntensity = t * t * 2.85;
  return out;
}
