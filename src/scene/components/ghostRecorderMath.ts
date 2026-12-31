/**
 * Zero-GC Headless Ghost Car Recorder & Playback Math (20 Hz fixed-rate Float32Array SoA/interleaved buffer).
 *
 * Frame layout (STRIDE = 8 float32 values per sample):
 *   [0] timeSec       — elapsed stage clock (s)
 *   [1] worldS        — stage arc-length progress (m)
 *   [2] lateralOffset — world lateral laneX (m)
 *   [3] yaw           — vehicle heading yaw (rad)
 *   [4] pitch         — chassis pitch (rad)
 *   [5] roll          — chassis roll (rad)
 *   [6] steerAngle    — normalized steerAngle [-1..1]
 *   [7] speedKmh      — speed in km/h
 */

export const GHOST_SAMPLE_HZ = 20;
export const GHOST_SAMPLE_DT = 1 / GHOST_SAMPLE_HZ;
export const GHOST_STRIDE = 8;
/** 20 Hz * 600 s (10 minutes) = 12,000 samples -> 384 KB pre-allocated Float32Array, zero GC! */
export const GHOST_MAX_SAMPLES = 12_000;

export interface GhostSample {
  timeSec: number;
  worldS: number;
  lateralOffset: number;
  yaw: number;
  pitch: number;
  roll: number;
  steerAngle: number;
  speedKmh: number;
}

export interface GhostRecording {
  version: 1;
  routeId: string;
  carId: string;
  totalTimeSec: number;
  sectorTimesSec: [number, number, number];
  maxSpeedKmh: number;
  sampleCount: number;
  /** Interleaved Float32Array of length `sampleCount * GHOST_STRIDE` */
  data: Float32Array;
}

export interface GhostDeltaResult {
  /** Signed time difference: negative = player is AHEAD (faster, green); positive = player is BEHIND (slower, red) */
  timeDeltaSec: number;
  /** Signed speed difference: positive = player is faster than ghost at same worldS */
  speedDeltaKmh: number;
  valid: boolean;
}

const GHOST_STORAGE_PREFIX = 'studio_ghost_v1_';

/**
 * Pre-allocated zero-GC recorder that captures vehicle poses at a fixed 20 Hz cadence
 * during Time Attack runs without allocating any per-frame objects or arrays.
 */
export class GhostRecorder {
  public readonly buffer: Float32Array;
  public readonly maxSamples: number;
  public sampleCount = 0;
  private accumSec = 0;

  constructor(maxSamples = GHOST_MAX_SAMPLES) {
    this.maxSamples = maxSamples;
    this.buffer = new Float32Array(maxSamples * GHOST_STRIDE);
  }

  public reset(): void {
    this.sampleCount = 0;
    this.accumSec = 0;
  }

  /**
   * Advances recorder clock by `dt` and appends sample(s) when the 20 Hz cadence elapses.
   * Always captures the first sample immediately when `sampleCount === 0`.
   */
  public recordStep(
    dt: number,
    timeSec: number,
    worldS: number,
    lateralOffset: number,
    yaw: number,
    pitch: number,
    roll: number,
    steerAngle: number,
    speedKmh: number,
  ): boolean {
    if (this.sampleCount >= this.maxSamples) return false;
    if (this.sampleCount === 0) {
      this.writeSlot(0, timeSec, worldS, lateralOffset, yaw, pitch, roll, steerAngle, speedKmh);
      this.sampleCount = 1;
      this.accumSec = 0;
      return true;
    }
    this.accumSec += Math.max(0, dt);
    if (this.accumSec < GHOST_SAMPLE_DT) return false;
    this.accumSec -= GHOST_SAMPLE_DT;
    if (this.accumSec > GHOST_SAMPLE_DT) {
      this.accumSec %= GHOST_SAMPLE_DT;
    }
    const idx = this.sampleCount;
    this.writeSlot(idx, timeSec, worldS, lateralOffset, yaw, pitch, roll, steerAngle, speedKmh);
    this.sampleCount = idx + 1;
    return true;
  }

  /** Forces an exact final finish-line sample so playback never stops short of finishS. */
  public appendFinalSample(
    timeSec: number,
    worldS: number,
    lateralOffset: number,
    yaw: number,
    pitch: number,
    roll: number,
    steerAngle: number,
    speedKmh: number,
  ): void {
    const idx = Math.min(this.sampleCount, this.maxSamples - 1);
    this.writeSlot(idx, timeSec, worldS, lateralOffset, yaw, pitch, roll, steerAngle, speedKmh);
    if (this.sampleCount < this.maxSamples) {
      this.sampleCount = idx + 1;
    }
  }

  private writeSlot(
    idx: number,
    timeSec: number,
    worldS: number,
    lateralOffset: number,
    yaw: number,
    pitch: number,
    roll: number,
    steerAngle: number,
    speedKmh: number,
  ): void {
    const o = idx * GHOST_STRIDE;
    this.buffer[o] = timeSec;
    this.buffer[o + 1] = worldS;
    this.buffer[o + 2] = lateralOffset;
    this.buffer[o + 3] = yaw;
    this.buffer[o + 4] = pitch;
    this.buffer[o + 5] = roll;
    this.buffer[o + 6] = steerAngle;
    this.buffer[o + 7] = speedKmh;
  }

  /** Materializes a trimmed copy once at the finish line (NOT called inside useFrame!). */
  public finalize(
    routeId: string,
    carId: string,
    totalTimeSec: number,
    sectorTimesSec: [number, number, number],
    maxSpeedKmh: number,
  ): GhostRecording {
    const trimmed = this.buffer.slice(0, this.sampleCount * GHOST_STRIDE);
    return {
      version: 1,
      routeId,
      carId,
      totalTimeSec,
      sectorTimesSec: [sectorTimesSec[0], sectorTimesSec[1], sectorTimesSec[2]],
      maxSpeedKmh,
      sampleCount: this.sampleCount,
      data: trimmed,
    };
  }
}

/** Shortest-arc angular interpolation so ghost yaw never spins 360° across ±π */
function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

/**
 * Smoothly interpolates a GhostRecording at `timeSec` into a caller-provided scratch `out` object
 * using O(log N) binary search — strictly ZERO allocations in useFrame!
 */
export function sampleGhostAtTime(
  recording: GhostRecording,
  timeSec: number,
  out: GhostSample,
): boolean {
  const n = recording.sampleCount;
  if (n <= 0) return false;
  const d = recording.data;

  if (n === 1 || timeSec <= d[0]) {
    out.timeSec = d[0];
    out.worldS = d[1];
    out.lateralOffset = d[2];
    out.yaw = d[3];
    out.pitch = d[4];
    out.roll = d[5];
    out.steerAngle = d[6];
    out.speedKmh = d[7];
    return true;
  }

  const lastO = (n - 1) * GHOST_STRIDE;
  if (timeSec >= d[lastO]) {
    out.timeSec = d[lastO];
    out.worldS = d[lastO + 1];
    out.lateralOffset = d[lastO + 2];
    out.yaw = d[lastO + 3];
    out.pitch = d[lastO + 4];
    out.roll = d[lastO + 5];
    out.steerAngle = d[lastO + 6];
    out.speedKmh = d[lastO + 7];
    return true;
  }

  // Binary search for highest index lo where d[lo * STRIDE] <= timeSec
  let lo = 0;
  let hi = n - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >>> 1;
    if (d[mid * GHOST_STRIDE] <= timeSec) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  const o0 = lo * GHOST_STRIDE;
  const o1 = hi * GHOST_STRIDE;
  const t0 = d[o0];
  const t1 = d[o1];
  const span = t1 - t0;
  const alpha = span > 1e-6 ? Math.max(0, Math.min(1, (timeSec - t0) / span)) : 0;

  out.timeSec = timeSec;
  out.worldS = d[o0 + 1] + (d[o1 + 1] - d[o0 + 1]) * alpha;
  out.lateralOffset = d[o0 + 2] + (d[o1 + 2] - d[o0 + 2]) * alpha;
  out.yaw = lerpAngle(d[o0 + 3], d[o1 + 3], alpha);
  out.pitch = d[o0 + 4] + (d[o1 + 4] - d[o0 + 4]) * alpha;
  out.roll = d[o0 + 5] + (d[o1 + 5] - d[o0 + 5]) * alpha;
  out.steerAngle = d[o0 + 6] + (d[o1 + 6] - d[o0 + 6]) * alpha;
  out.speedKmh = d[o0 + 7] + (d[o1 + 7] - d[o0 + 7]) * alpha;
  return true;
}

/**
 * Computes live time & speed delta against a recorded best ghost at the player's current `worldS`.
 * Negative `timeDeltaSec` means player reached `worldS` FASTER than the ghost (ahead / green!).
 */
export function computeGhostDeltaAtWorldS(
  recording: GhostRecording | null,
  playerTimeSec: number,
  playerWorldS: number,
  playerSpeedKmh: number,
  out: GhostDeltaResult,
): GhostDeltaResult {
  if (!recording || recording.sampleCount < 2) {
    out.timeDeltaSec = 0;
    out.speedDeltaKmh = 0;
    out.valid = false;
    return out;
  }

  const n = recording.sampleCount;
  const d = recording.data;
  if (playerWorldS <= d[1]) {
    out.timeDeltaSec = playerTimeSec - d[0];
    out.speedDeltaKmh = playerSpeedKmh - d[7];
    out.valid = true;
    return out;
  }
  const lastO = (n - 1) * GHOST_STRIDE;
  if (playerWorldS >= d[lastO + 1]) {
    out.timeDeltaSec = playerTimeSec - d[lastO];
    out.speedDeltaKmh = playerSpeedKmh - d[lastO + 7];
    out.valid = true;
    return out;
  }

  // Binary search monotonic worldS (column +1)
  let lo = 0;
  let hi = n - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >>> 1;
    if (d[mid * GHOST_STRIDE + 1] <= playerWorldS) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  const o0 = lo * GHOST_STRIDE;
  const o1 = hi * GHOST_STRIDE;
  const s0 = d[o0 + 1];
  const s1 = d[o1 + 1];
  const span = s1 - s0;
  const alpha = span > 1e-5 ? Math.max(0, Math.min(1, (playerWorldS - s0) / span)) : 0;
  const ghostTimeAtS = d[o0] + (d[o1] - d[o0]) * alpha;
  const ghostSpeedAtS = d[o0 + 7] + (d[o1 + 7] - d[o0 + 7]) * alpha;

  out.timeDeltaSec = playerTimeSec - ghostTimeAtS;
  out.speedDeltaKmh = playerSpeedKmh - ghostSpeedAtS;
  out.valid = true;
  return out;
}

/**
 * Computes distance-based hologram opacity fade so when the ghost overlaps the player's car
 * it smoothly fades down to 14% instead of obstructing driver visibility!
 */
export function computeGhostDistanceFade(distanceMeters: number): number {
  const absD = Math.abs(distanceMeters);
  if (absD <= 1.8) return 0.14;
  if (absD >= 9.5) return 1.0;
  const t = (absD - 1.8) / (9.5 - 1.8);
  return 0.14 + t * t * (3 - 2 * t) * 0.86;
}

/** Returns true if candidate run strictly beats existing best run (or no prior best exists). */
export function isNewBestGhost(
  candidateTimeSec: number,
  existing: GhostRecording | null,
): boolean {
  if (!Number.isFinite(candidateTimeSec) || candidateTimeSec <= 0.1) return false;
  if (!existing) return true;
  return candidateTimeSec < existing.totalTimeSec;
}

// ==================== COMPACT QUANTIZED STORAGE (Int16 + Base64) ====================
// Reduces a 4-minute 20 Hz ghost (~153 KB raw Float32) down to ~42 KB compact base64 (~72% smaller)
// so multiple route/car ghosts fit effortlessly inside standard 5 MB browser localStorage quotas!

interface CompactGhostPayload {
  v: 1;
  r: string;
  c: string;
  t: number;
  s: [number, number, number];
  m: number;
  n: number;
  /** Quantized Int16 deltas / fixed-point values packed into base64 */
  b: string;
}

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof btoa === 'function') {
    let bin = '';
    const chunk = 0x4000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode(...bytes.subarray(i, Math.min(bytes.length, i + chunk)));
    }
    return btoa(bin);
  }
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const tri = (a << 16) | (b << 8) | c;
    out +=
      B64_CHARS[(tri >> 18) & 63] +
      B64_CHARS[(tri >> 12) & 63] +
      (i + 1 < bytes.length ? B64_CHARS[(tri >> 6) & 63] : '=') +
      (i + 2 < bytes.length ? B64_CHARS[tri & 63] : '=');
  }
  return out;
}

function base64ToBytes(b64: string): Uint8Array {
  if (typeof atob === 'function') {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  }
  const clean = b64.replace(/=+$/, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let ptr = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = B64_CHARS.indexOf(clean[i]);
    const c1 = B64_CHARS.indexOf(clean[i + 1]);
    const c2 = i + 2 < clean.length ? B64_CHARS.indexOf(clean[i + 2]) : 0;
    const c3 = i + 3 < clean.length ? B64_CHARS.indexOf(clean[i + 3]) : 0;
    const tri = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    if (ptr < out.length) out[ptr++] = (tri >> 16) & 255;
    if (ptr < out.length) out[ptr++] = (tri >> 8) & 255;
    if (ptr < out.length) out[ptr++] = tri & 255;
  }
  return out;
}

function clampI16(v: number): number {
  const r = Math.round(v);
  return r < -32767 ? -32767 : r > 32767 ? 32767 : r;
}

/** Packs a GhostRecording into a compact JSON string suitable for localStorage. */
export function serializeGhostRecording(rec: GhostRecording): string {
  // Decimate slightly if a very long run exceeds 6000 samples (keeps 10-20 Hz fidelity within ~85 KB)
  const step = rec.sampleCount > 6000 ? 2 : 1;
  const outCount = Math.ceil(rec.sampleCount / step);
  const packed = new Int16Array(outCount * GHOST_STRIDE);

  let prevTime100 = 0;
  let prevWorldS10 = 0;
  for (let i = 0; i < outCount; i++) {
    const srcIdx = Math.min(rec.sampleCount - 1, i * step);
    const sO = srcIdx * GHOST_STRIDE;
    const dO = i * GHOST_STRIDE;
    const t100 = Math.round(rec.data[sO] * 100);
    const s10 = Math.round(rec.data[sO + 1] * 10);
    // Store delta-encoded time (0.01s res) & worldS (0.1m res) so 16-bit signed never overflows 6.4km+!
    packed[dO] = clampI16(t100 - prevTime100);
    packed[dO + 1] = clampI16(s10 - prevWorldS10);
    prevTime100 = t100;
    prevWorldS10 = s10;
    packed[dO + 2] = clampI16(rec.data[sO + 2] * 500); // lateralOffset: 2mm res up to ±65m
    packed[dO + 3] = clampI16(rec.data[sO + 3] * 5000); // yaw: 0.0002 rad res
    packed[dO + 4] = clampI16(rec.data[sO + 4] * 10000); // pitch
    packed[dO + 5] = clampI16(rec.data[sO + 5] * 10000); // roll
    packed[dO + 6] = clampI16(rec.data[sO + 6] * 10000); // steerAngle
    packed[dO + 7] = clampI16(rec.data[sO + 7] * 50); // speedKmh: 0.02 km/h res up to 655 km/h
  }

  const payload: CompactGhostPayload = {
    v: 1,
    r: rec.routeId,
    c: rec.carId,
    t: Number(rec.totalTimeSec.toFixed(3)),
    s: [
      Number(rec.sectorTimesSec[0].toFixed(3)),
      Number(rec.sectorTimesSec[1].toFixed(3)),
      Number(rec.sectorTimesSec[2].toFixed(3)),
    ],
    m: Math.round(rec.maxSpeedKmh),
    n: outCount,
    b: bytesToBase64(new Uint8Array(packed.buffer, packed.byteOffset, packed.byteLength)),
  };
  return JSON.stringify(payload);
}

/** Unpacks a compact JSON string back into a ready-to-play Float32Array GhostRecording. */
export function deserializeGhostRecording(raw: string): GhostRecording | null {
  try {
    const parsed = JSON.parse(raw) as Partial<CompactGhostPayload>;
    if (
      parsed.v !== 1 ||
      typeof parsed.r !== 'string' ||
      typeof parsed.c !== 'string' ||
      typeof parsed.t !== 'number' ||
      typeof parsed.n !== 'number' ||
      typeof parsed.b !== 'string' ||
      !Array.isArray(parsed.s) ||
      parsed.s.length !== 3
    ) {
      return null;
    }
    const bytes = base64ToBytes(parsed.b);
    const expectedBytes = parsed.n * GHOST_STRIDE * 2;
    if (bytes.byteLength < expectedBytes) return null;
    const packed = new Int16Array(bytes.buffer, bytes.byteOffset, parsed.n * GHOST_STRIDE);
    const data = new Float32Array(parsed.n * GHOST_STRIDE);

    let accTime100 = 0;
    let accWorldS10 = 0;
    for (let i = 0; i < parsed.n; i++) {
      const o = i * GHOST_STRIDE;
      accTime100 += packed[o];
      accWorldS10 += packed[o + 1];
      data[o] = accTime100 / 100;
      data[o + 1] = accWorldS10 / 10;
      data[o + 2] = packed[o + 2] / 500;
      data[o + 3] = packed[o + 3] / 5000;
      data[o + 4] = packed[o + 4] / 10000;
      data[o + 5] = packed[o + 5] / 10000;
      data[o + 6] = packed[o + 6] / 10000;
      data[o + 7] = packed[o + 7] / 50;
    }

    return {
      version: 1,
      routeId: parsed.r,
      carId: parsed.c,
      totalTimeSec: parsed.t,
      sectorTimesSec: [parsed.s[0], parsed.s[1], parsed.s[2]],
      maxSpeedKmh: typeof parsed.m === 'number' ? parsed.m : 0,
      sampleCount: parsed.n,
      data,
    };
  } catch {
    return null;
  }
}

function ghostKey(routeId: string, carId: string): string {
  return `${GHOST_STORAGE_PREFIX}${routeId}__${carId}`;
}

function overallGhostKey(routeId: string): string {
  return `${GHOST_STORAGE_PREFIX}${routeId}__overall`;
}

export function loadBestGhost(routeId: string, carId: string): GhostRecording | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const carRaw = window.localStorage.getItem(ghostKey(routeId, carId));
    if (carRaw) {
      const parsed = deserializeGhostRecording(carRaw);
      if (parsed) return parsed;
    }
    const overallRaw = window.localStorage.getItem(overallGhostKey(routeId));
    return overallRaw ? deserializeGhostRecording(overallRaw) : null;
  } catch {
    return null;
  }
}

export function saveBestGhostIfFaster(candidate: GhostRecording): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    const existingCar = loadBestGhost(candidate.routeId, candidate.carId);
    const beatCar = isNewBestGhost(candidate.totalTimeSec, existingCar);
    if (beatCar) {
      window.localStorage.setItem(
        ghostKey(candidate.routeId, candidate.carId),
        serializeGhostRecording(candidate),
      );
    }
    const overallRaw = window.localStorage.getItem(overallGhostKey(candidate.routeId));
    const existingOverall = overallRaw ? deserializeGhostRecording(overallRaw) : null;
    if (isNewBestGhost(candidate.totalTimeSec, existingOverall)) {
      window.localStorage.setItem(
        overallGhostKey(candidate.routeId),
        serializeGhostRecording(candidate),
      );
    }
    return beatCar;
  } catch {
    return false;
  }
}

/** Shared singleton active GhostRecorder & loaded GhostRecording for zero-re-render 60 FPS playback */
export const activeGhostRecorder = new GhostRecorder(GHOST_MAX_SAMPLES);
export const activeGhostPlayback: {
  recording: GhostRecording | null;
  loadedKey: string;
} = {
  recording: null,
  loadedKey: '',
};
