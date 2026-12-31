export type TrafficVehicleKind = 'sedan' | 'coupe' | 'suv' | 'taxi' | 'van' | 'truck';
export type TrafficRoadMode = 'highway' | 'topspeed' | 'mountain';

export interface TrafficArchetype {
  kind: TrafficVehicleKind;
  label: string;
  modelUrl?: string;
  modelId?: string;
  bodyColor: string;
  accentColor: string;
  width: number;
  length: number;
  bodyHeight: number;
  cabinHeight: number;
  minSpeedKmh: number;
  maxSpeedKmh: number;
  allowedLanes: readonly number[]; // indices into HIGHWAY_LANE_XS (0=Left/+4.6, 1=Center/0, 2=Right/-4.6)
}

/** Exact 3-lane highway centers (Left +X, Center 0, Right -X) matching buildHighwayRoadTexture() */
export const HIGHWAY_LANE_XS = [4.6, 0, -4.6] as const;

/** Exact 2-lane alpine mountain pass centers (Left +2.15m, Right -2.15m) matching MountainTrailVenue */
export const MOUNTAIN_LANE_XS = [2.15, -2.15] as const;

/** Curvature magnitude threshold above which traffic MUST NOT spawn (no blind-corner pop-ins!) */
export const BLIND_CURVE_SPAWN_THRESHOLD = 0.0072;

/** Minimum forward clearance (m) ahead of player when spawning new traffic */
export const MIN_AHEAD_SPAWN_Z = 104;

export const TRAFFIC_ARCHETYPES: readonly TrafficArchetype[] = [
  {
    kind: 'sedan',
    label: 'BMW F90 M5',
    modelUrl: './models/2018_bmw_m5_f90.glb',
    modelId: 'f90-m5',
    bodyColor: '#aeb8c6',
    accentColor: '#1f2530',
    width: 1.9,
    length: 4.96,
    bodyHeight: 0.64,
    cabinHeight: 0.56,
    minSpeedKmh: 76,
    maxSpeedKmh: 108,
    allowedLanes: [0, 1],
  },
  {
    kind: 'sedan',
    label: 'Mercedes C63 AMG',
    modelUrl: './models/w204_c63_bs.glb',
    modelId: 'w204-c63',
    bodyColor: '#1a2f52',
    accentColor: '#18202c',
    width: 1.84,
    length: 4.7,
    bodyHeight: 0.64,
    cabinHeight: 0.56,
    minSpeedKmh: 72,
    maxSpeedKmh: 104,
    allowedLanes: [0, 1, 2],
  },
  {
    kind: 'sedan',
    label: 'VW Golf 7 GTI',
    modelUrl: './models/vw_golf7_gti.glb',
    modelId: 'vw-golf7-gti',
    bodyColor: '#d92632',
    accentColor: '#181b20',
    width: 1.8,
    length: 4.27,
    bodyHeight: 0.62,
    cabinHeight: 0.56,
    minSpeedKmh: 68,
    maxSpeedKmh: 96,
    allowedLanes: [1, 2],
  },
  {
    kind: 'sedan',
    label: 'Mitsubishi Evo IX',
    modelUrl: './models/mitsubishi_evo9_mr.glb',
    modelId: 'evo-9',
    bodyColor: '#c41e2e',
    accentColor: '#2c3442',
    width: 1.82,
    length: 4.49,
    bodyHeight: 0.62,
    cabinHeight: 0.54,
    minSpeedKmh: 74,
    maxSpeedKmh: 106,
    allowedLanes: [0, 1],
  },
  {
    kind: 'coupe',
    label: 'Porsche 911 GT3',
    modelUrl: './models/porsche_997_gt3.glb',
    modelId: 'porsche-997',
    bodyColor: '#e4e9f0',
    accentColor: '#141820',
    width: 1.85,
    length: 4.46,
    bodyHeight: 0.56,
    cabinHeight: 0.48,
    minSpeedKmh: 88,
    maxSpeedKmh: 122,
    allowedLanes: [0, 1],
  },
  {
    kind: 'van',
    label: 'VW Transporter T5',
    modelUrl: './models/vw_transporter_t5.glb',
    modelId: 'vw-t5',
    bodyColor: '#e4e9f0',
    accentColor: '#285496',
    width: 1.98,
    length: 4.9,
    bodyHeight: 1.18,
    cabinHeight: 0.68,
    minSpeedKmh: 62,
    maxSpeedKmh: 84,
    allowedLanes: [1, 2],
  },
  {
    kind: 'coupe',
    label: 'BMW F82 M4',
    modelUrl: './models/f82_m4.glb',
    modelId: 'f82-m4',
    bodyColor: '#2563eb',
    accentColor: '#181c24',
    width: 1.87,
    length: 4.67,
    bodyHeight: 0.58,
    cabinHeight: 0.5,
    minSpeedKmh: 74,
    maxSpeedKmh: 106,
    allowedLanes: [0, 1, 2],
  },
  {
    kind: 'coupe',
    label: 'BMW F87 M2',
    modelUrl: './models/f87_m2.glb',
    modelId: 'f87-m2',
    bodyColor: '#2aa6e8',
    accentColor: '#262d38',
    width: 1.85,
    length: 4.46,
    bodyHeight: 0.58,
    cabinHeight: 0.5,
    minSpeedKmh: 74,
    maxSpeedKmh: 104,
    allowedLanes: [0, 1, 2],
  },
  {
    kind: 'sedan',
    label: 'BMW F80 M3',
    modelUrl: './models/2015_bmw_m3_f80.glb',
    modelId: 'f80-m3',
    bodyColor: '#6d1826',
    accentColor: '#1a1f28',
    width: 1.87,
    length: 4.67,
    bodyHeight: 0.62,
    cabinHeight: 0.54,
    minSpeedKmh: 70,
    maxSpeedKmh: 100,
    allowedLanes: [1, 2],
  },
];

export interface TrafficCarState {
  id: number;
  archetypeIndex: number;
  laneIndex: number;
  targetLaneIndex: number;
  x: number;
  z: number;
  /** Desired free-flow cruise speed in km/h */
  cruiseSpeedKmh: number;
  /** Current live speed in km/h (adapts smoothly to lead vehicles & sharp corners!) */
  speedKmh: number;
  /** True when actively braking behind a slower lead car or for a sharp mountain corner */
  braking: boolean;
  wheelAngle: number;
  nearMissAwarded: boolean;
}

export interface FairRespawnOptions {
  mode?: TrafficRoadMode;
  /** Optional sampler returning road curvature (rad/m) at relative arc offset `relS` */
  sampleCurvature?: (relS: number) => number;
  /** Optional predicate returning true if a spawn slot lies inside a restricted zone (e.g. Finish Plaza) */
  isRestrictedRelS?: (relS: number) => boolean;
}

export interface TrafficStepOptions {
  mode?: TrafficRoadMode;
  sampleCurvature?: (relS: number) => number;
  isRestrictedRelS?: (relS: number) => boolean;
}

export function getLaneXsForMode(mode: TrafficRoadMode = 'highway'): readonly number[] {
  return mode === 'mountain' ? MOUNTAIN_LANE_XS : HIGHWAY_LANE_XS;
}

export function getPlayerLaneIndex(
  playerX: number,
  mode: TrafficRoadMode = 'highway',
): number {
  if (mode === 'mountain') {
    return playerX >= 0 ? 0 : 1; // 0 = Left (+2.15), 1 = Right (-2.15)
  }
  if (playerX > 2.2) return 0; // Left (+4.6)
  if (playerX < -2.2) return 2; // Right (-4.6)
  return 1; // Center (0)
}

/**
 * Generates an initial, fair traffic layout cleanly ahead of the player
 * with guaranteed open weaving gaps and zero unfair instant rear-end collisions.
 */
export function createInitialTrafficPool(mode: TrafficRoadMode = 'highway'): TrafficCarState[] {
  const pool: TrafficCarState[] = [];

  if (mode === 'mountain') {
    // 5 well-spaced scenic mountain pass cruisers on the 2-lane road (far ahead, clear start gate!)
    const mtArchetypes = [2, 5, 0, 3, 7] as const;
    const mtLanes = [1, 0, 1, 0, 1] as const; // alternate right (-2.15) and left (+2.15) lanes with huge gaps
    const mtBaseZ = [58, 102, 138, 174, 206] as const;
    const mtSpeeds = [58, 50, 66, 62, 56] as const;

    for (let i = 0; i < mtArchetypes.length; i++) {
      const archIdx = mtArchetypes[i];
      const laneIndex = mtLanes[i];
      pool.push({
        id: i,
        archetypeIndex: archIdx,
        laneIndex,
        targetLaneIndex: laneIndex,
        x: MOUNTAIN_LANE_XS[laneIndex],
        z: mtBaseZ[i],
        cruiseSpeedKmh: mtSpeeds[i],
        speedKmh: mtSpeeds[i],
        braking: false,
        wheelAngle: 0,
        nearMissAwarded: false,
      });
    }
    return pool;
  }

  const laneOrder = [0, 2, 1, 0, 2, 1, 2, 0, 1];
  // Closest cars sit visibly in Left/Right lanes (+16m, +26m) while center lane stays clear up to +44m!
  const baseZ = [16, 26, 44, 62, 82, 102, 122, 144, 168];

  for (let i = 0; i < TRAFFIC_ARCHETYPES.length; i++) {
    const arch = TRAFFIC_ARCHETYPES[i];
    const preferredLane = laneOrder[i % laneOrder.length];
    const laneIndex = arch.allowedLanes.includes(preferredLane)
      ? preferredLane
      : arch.allowedLanes[0];
    const midSpeed = Math.round((arch.minSpeedKmh + arch.maxSpeedKmh) * 0.5);
    pool.push({
      id: i,
      archetypeIndex: i,
      laneIndex,
      targetLaneIndex: laneIndex,
      x: HIGHWAY_LANE_XS[laneIndex],
      z: baseZ[i],
      cruiseSpeedKmh: midSpeed,
      speedKmh: midSpeed,
      braking: false,
      wheelAngle: 0,
      nearMissAwarded: false,
    });
  }
  return pool;
}

/**
 * Picks a fair lane & Z spawn slot that:
 * 1. NEVER spawns directly on top of the player (strict >= 104m ahead or <= -46m behind).
 * 2. NEVER spawns faster overtaking traffic directly behind the player's occupied lane.
 * 3. NEVER spawns inside a blind sharp curve (|curvature| >= BLIND_CURVE_SPAWN_THRESHOLD).
 * 4. Keeps generous same-lane spacing (>= 32m) and never forms an impassable wall across all lanes.
 */
const MOUNTAIN_ALLOWED_LANES: readonly number[] = [0, 1];
const _respawnCandidatesScratch: number[] = [];
const _respawnResultScratch = { laneIndex: 0, z: 0, speedKmh: 0 };

export function pickFairRespawn(
  car: TrafficCarState,
  pool: readonly TrafficCarState[],
  spawnAhead: boolean,
  playerX: number,
  rng: () => number = Math.random,
  options?: FairRespawnOptions,
): { laneIndex: number; z: number; speedKmh: number } {
  const mode = options?.mode ?? 'highway';
  const laneXs = getLaneXsForMode(mode);
  const arch = TRAFFIC_ARCHETYPES[car.archetypeIndex];
  const playerLane = getPlayerLaneIndex(playerX, mode);

  const allowedForMode =
    mode === 'mountain'
      ? MOUNTAIN_ALLOWED_LANES
      : arch.allowedLanes;

  _respawnCandidatesScratch.length = 0;
  for (let i = 0; i < allowedForMode.length; i++) {
    const l = allowedForMode[i];
    // When faster traffic enters from behind while player cruises slowly, NEVER enter player's own lane!
    if (!spawnAhead && l === playerLane) continue;
    _respawnCandidatesScratch.push(l);
  }
  const laneIndex =
    _respawnCandidatesScratch.length > 0
      ? _respawnCandidatesScratch[Math.floor(rng() * _respawnCandidatesScratch.length)]
      : playerLane === 0
        ? laneXs.length - 1
        : 0;

  let z = spawnAhead ? MIN_AHEAD_SPAWN_Z + 18 + rng() * 68 : -48 - rng() * 24;
  const maxBlockedLanes = Math.max(1, laneXs.length - 1);

  // Enforce blind-curve avoidance, safe same-lane clearance, and open weaving gap
  for (let attempt = 0; attempt < 16; attempt++) {
    let blockedSameLane = false;
    let occupiedLaneMask = 0;
    let occupiedCount = 0;

    for (let i = 0; i < pool.length; i++) {
      const other = pool[i];
      if (other.id === car.id) continue;
      if (other.laneIndex === laneIndex && Math.abs(other.z - z) < 32) {
        blockedSameLane = true;
      }
      if (Math.abs(other.z - z) < 18) {
        const bit = 1 << other.laneIndex;
        if ((occupiedLaneMask & bit) === 0) {
          occupiedLaneMask |= bit;
          occupiedCount++;
        }
      }
    }

    const inBlindCurve =
      options?.sampleCurvature !== undefined &&
      Math.abs(options.sampleCurvature(z)) >= BLIND_CURVE_SPAWN_THRESHOLD;
    const inRestricted =
      options?.isRestrictedRelS !== undefined && options.isRestrictedRelS(z);
    const tooCloseToPlayer = z > -44 && z < MIN_AHEAD_SPAWN_Z;

    if (
      !blockedSameLane &&
      occupiedCount < maxBlockedLanes &&
      !inBlindCurve &&
      !inRestricted &&
      !tooCloseToPlayer
    ) {
      break;
    }
    z += spawnAhead ? 16 : -16;
  }

  const rawSpeed =
    mode === 'mountain'
      ? 48 + rng() * 24
      : arch.minSpeedKmh + rng() * (arch.maxSpeedKmh - arch.minSpeedKmh);
  const speedKmh = Math.round(rawSpeed);
  _respawnResultScratch.laneIndex = laneIndex;
  _respawnResultScratch.z = z;
  _respawnResultScratch.speedKmh = speedKmh;
  return _respawnResultScratch;
}

/**
 * Selektör (High-Beam Flash): prompts the closest traffic car ahead in the player's lane
 * to politely yield into an open adjacent lane if safe clearance exists!
 */
export function yieldTrafficAhead(
  pool: TrafficCarState[],
  playerX: number,
  mode: TrafficRoadMode = 'highway',
): number {
  const playerLane = getPlayerLaneIndex(playerX, mode);
  let targetCar: TrafficCarState | null = null;
  let minZ = Infinity;

  for (const car of pool) {
    if (car.targetLaneIndex === playerLane && car.z > 4 && car.z < 78 && car.z < minZ) {
      minZ = car.z;
      targetCar = car;
    }
  }
  if (!targetCar) return 0;

  const candidateLanes =
    mode === 'mountain'
      ? [playerLane === 0 ? 1 : 0]
      : playerLane === 0
        ? [1]
        : playerLane === 2
          ? [1]
          : [2, 0];

  for (const nextLane of candidateLanes) {
    const blocked = pool.some(
      (other) =>
        other.id !== targetCar.id &&
        (other.laneIndex === nextLane || other.targetLaneIndex === nextLane) &&
        Math.abs(other.z - targetCar.z) < 18,
    );
    if (!blocked) {
      targetCar.targetLaneIndex = nextLane;
      return 1;
    }
  }
  return 0;
}

/**
 * Steps all AI traffic relative to player speed with:
 * - Accurate lane centering & smooth Selektör yields
 * - Adaptive IDM-like slowdown behind slower lead vehicles (illuminating brake lights!)
 * - Automatic speed modulation in sharp corners (realistic alpine driving)
 * - Fair blind-curve & distance-checked respawning
 * - Makas high-speed near-miss detection & exact AABB collision detection
 */
export function stepHighwayTraffic(
  pool: TrafficCarState[],
  playerX: number,
  playerSpeedKmh: number,
  playerLengthMeters: number,
  dt: number,
  rng: () => number = Math.random,
  onNearMiss?: (arch: TrafficArchetype, gapMeters: number) => void,
  options?: TrafficStepOptions,
): TrafficArchetype | null {
  const safeDt = Math.min(Math.max(dt, 0), 0.05);
  const mode = options?.mode ?? 'highway';
  const laneXs = getLaneXsForMode(mode);
  const playerHalfW = 0.84;
  const playerHalfL = playerLengthMeters * 0.44;
  const respawnOpts: FairRespawnOptions = {
    mode,
    sampleCurvature: options?.sampleCurvature,
    isRestrictedRelS: options?.isRestrictedRelS,
  };

  for (let i = 0; i < pool.length; i++) {
    const car = pool[i];

    // 1. Smooth lane centering / Selektör lane-yield steering
    const targetX = laneXs[car.targetLaneIndex] ?? laneXs[0];
    const dxLane = targetX - car.x;
    if (Math.abs(dxLane) > 0.02) {
      const stepX = Math.sign(dxLane) * Math.min(Math.abs(dxLane), 3.6 * safeDt);
      car.x += stepX;
      if (Math.abs(targetX - car.x) < 0.45) {
        car.laneIndex = car.targetLaneIndex;
      }
    }

    // 2. Compute adaptive target speed: free-flow cruise -> corner speed limit -> slower lead vehicle headway!
    let targetSpeed = car.cruiseSpeedKmh;
    if (options?.sampleCurvature) {
      const absK = Math.abs(options.sampleCurvature(car.z));
      if (absK > 0.005) {
        const cornerSafeKmh = Math.max(38, 108 - absK * 2800);
        targetSpeed = Math.min(targetSpeed, cornerSafeKmh);
      }
    }

    let closestGap = Infinity;
    let leadSpeed = targetSpeed;
    for (let j = 0; j < pool.length; j++) {
      if (j === i) continue;
      const ahead = pool[j];
      const sameLane =
        ahead.laneIndex === car.laneIndex ||
        ahead.targetLaneIndex === car.laneIndex ||
        Math.abs(ahead.x - car.x) < 1.55;
      if (!sameLane) continue;
      const gap = ahead.z - car.z;
      if (gap > 0 && gap < 38 && gap < closestGap) {
        closestGap = gap;
        leadSpeed = ahead.speedKmh;
      }
    }

    if (closestGap < 38) {
      if (closestGap < 14) {
        // Emergency safe buffer so AI never clips or ghost-passes a slower vehicle
        targetSpeed = Math.min(targetSpeed, Math.max(24, leadSpeed - 8));
      } else {
        const blend = (closestGap - 14) / 24; // 0 close -> 1 far
        const desiredFollow = leadSpeed + (targetSpeed - leadSpeed) * blend;
        targetSpeed = Math.min(targetSpeed, desiredFollow);
      }
    }

    // Smoothly accelerate or brake toward targetSpeed and flag brake lights when actively slowing
    const speedDiff = targetSpeed - car.speedKmh;
    if (speedDiff < -1.2) {
      const decel = Math.min(-speedDiff, (closestGap < 18 ? 46 : 26) * safeDt);
      car.speedKmh = Math.max(20, car.speedKmh - decel);
      car.braking = true;
    } else if (speedDiff > 0.6) {
      const accel = Math.min(speedDiff, 14 * safeDt);
      car.speedKmh += accel;
      car.braking = false;
    } else {
      car.braking = false;
    }

    const relMps = (car.speedKmh - playerSpeedKmh) / 3.6;
    car.z += relMps * safeDt;
    car.wheelAngle += (car.speedKmh / 3.6 / 0.34) * safeDt;

    // Recycle cars that fall far behind or pull beyond the horizon
    if (car.z < -62) {
      const next = pickFairRespawn(car, pool, true, playerX, rng, respawnOpts);
      car.laneIndex = next.laneIndex;
      car.targetLaneIndex = next.laneIndex;
      car.x = laneXs[next.laneIndex] ?? 0;
      car.z = next.z;
      car.cruiseSpeedKmh = next.speedKmh;
      car.speedKmh = next.speedKmh;
      car.braking = false;
      car.nearMissAwarded = false;
    } else if (car.z > 218) {
      const next = pickFairRespawn(car, pool, false, playerX, rng, respawnOpts);
      car.laneIndex = next.laneIndex;
      car.targetLaneIndex = next.laneIndex;
      car.x = laneXs[next.laneIndex] ?? 0;
      car.z = next.z;
      car.cruiseSpeedKmh = next.speedKmh;
      car.speedKmh = next.speedKmh;
      car.braking = false;
      car.nearMissAwarded = false;
    }
  }

  // Exact AABB collision detection against player vehicle centered at (playerX, z = 0)
  for (let i = 0; i < pool.length; i++) {
    const car = pool[i];
    const arch = TRAFFIC_ARCHETYPES[car.archetypeIndex];
    const halfW = arch.width * 0.46;
    const halfL = arch.length * 0.46;
    if (Math.abs(playerX - car.x) < playerHalfW + halfW && Math.abs(car.z) < playerHalfL + halfL) {
      return arch;
    }
  }

  // Makas (High-Speed Near-Miss) detection when slicing cleanly past a traffic car at >= 85 km/h!
  if (onNearMiss && playerSpeedKmh >= 85) {
    for (let i = 0; i < pool.length; i++) {
      const car = pool[i];
      if (car.nearMissAwarded) continue;
      if (car.z <= 0.6 && car.z >= -4.8) {
        const arch = TRAFFIC_ARCHETYPES[car.archetypeIndex];
        const combinedHalfW = playerHalfW + arch.width * 0.46;
        const latDist = Math.abs(playerX - car.x);
        if (latDist >= combinedHalfW && latDist <= combinedHalfW + 1.95) {
          car.nearMissAwarded = true;
          onNearMiss(arch, Math.max(0.08, latDist - combinedHalfW));
        }
      }
    }
  }

  return null;
}
