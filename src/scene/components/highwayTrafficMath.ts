export type TrafficVehicleKind = 'sedan' | 'coupe' | 'suv' | 'taxi' | 'van' | 'truck';

export interface TrafficArchetype {
  kind: TrafficVehicleKind;
  label: string;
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

export const TRAFFIC_ARCHETYPES: readonly TrafficArchetype[] = [
  {
    kind: 'sedan',
    label: 'Gümüş Sedan',
    bodyColor: '#aeb8c6',
    accentColor: '#1f2530',
    width: 1.84,
    length: 4.62,
    bodyHeight: 0.64,
    cabinHeight: 0.56,
    minSpeedKmh: 76,
    maxSpeedKmh: 108,
    allowedLanes: [0, 1],
  },
  {
    kind: 'sedan',
    label: 'Lacivert Sedan',
    bodyColor: '#1a2f52',
    accentColor: '#18202c',
    width: 1.84,
    length: 4.65,
    bodyHeight: 0.64,
    cabinHeight: 0.56,
    minSpeedKmh: 72,
    maxSpeedKmh: 104,
    allowedLanes: [0, 1, 2],
  },
  {
    kind: 'taxi',
    label: 'Sarı Taksi',
    bodyColor: '#f2b814',
    accentColor: '#181b20',
    width: 1.8,
    length: 4.48,
    bodyHeight: 0.62,
    cabinHeight: 0.56,
    minSpeedKmh: 68,
    maxSpeedKmh: 96,
    allowedLanes: [1, 2],
  },
  {
    kind: 'suv',
    label: 'Siyah SUV',
    bodyColor: '#1d222b',
    accentColor: '#2c3442',
    width: 1.98,
    length: 4.82,
    bodyHeight: 0.84,
    cabinHeight: 0.68,
    minSpeedKmh: 74,
    maxSpeedKmh: 106,
    allowedLanes: [0, 1],
  },
  {
    kind: 'coupe',
    label: 'Kırmızı Spor Coupe',
    bodyColor: '#b81c28',
    accentColor: '#141820',
    width: 1.86,
    length: 4.42,
    bodyHeight: 0.56,
    cabinHeight: 0.48,
    minSpeedKmh: 88,
    maxSpeedKmh: 122,
    allowedLanes: [0, 1],
  },
  {
    kind: 'van',
    label: 'Beyaz Panelvan',
    bodyColor: '#e4e9f0',
    accentColor: '#285496',
    width: 2.02,
    length: 5.35,
    bodyHeight: 1.28,
    cabinHeight: 0.72,
    minSpeedKmh: 62,
    maxSpeedKmh: 84,
    allowedLanes: [1, 2],
  },
  {
    kind: 'truck',
    label: 'Kargo Kamyonu',
    bodyColor: '#e9eef4',
    accentColor: '#d94818',
    width: 2.18,
    length: 6.25,
    bodyHeight: 2.38,
    cabinHeight: 0.52,
    minSpeedKmh: 58,
    maxSpeedKmh: 78,
    allowedLanes: [2],
  },
  {
    kind: 'suv',
    label: 'Beyaz SUV',
    bodyColor: '#dfe6f0',
    accentColor: '#262d38',
    width: 1.96,
    length: 4.78,
    bodyHeight: 0.82,
    cabinHeight: 0.66,
    minSpeedKmh: 74,
    maxSpeedKmh: 102,
    allowedLanes: [0, 1, 2],
  },
  {
    kind: 'sedan',
    label: 'Bordo Sedan',
    bodyColor: '#6d1826',
    accentColor: '#1a1f28',
    width: 1.82,
    length: 4.58,
    bodyHeight: 0.64,
    cabinHeight: 0.55,
    minSpeedKmh: 70,
    maxSpeedKmh: 98,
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
  speedKmh: number;
  wheelAngle: number;
  nearMissAwarded: boolean;
}

export function getPlayerLaneIndex(playerX: number): number {
  if (playerX > 2.2) return 0; // Left (+4.6)
  if (playerX < -2.2) return 2; // Right (-4.6)
  return 1; // Center (0)
}

/**
 * Generates an initial, fair traffic layout cleanly ahead of the player (+36m .. +196m)
 * with guaranteed open weaving gaps and zero unfair instant rear-end collisions.
 */
export function createInitialTrafficPool(): TrafficCarState[] {
  const pool: TrafficCarState[] = [];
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
      speedKmh: midSpeed,
      wheelAngle: 0,
      nearMissAwarded: false,
    });
  }
  return pool;
}

/**
 * Picks a fair lane & Z spawn slot that:
 * 1. Never spawns faster overtaking traffic directly behind the player's occupied lane (no unfair rear-end!).
 * 2. Keeps generous longitudinal spacing (>= 26m in same lane) and never creates an impassable 3-lane wall.
 */
export function pickFairRespawn(
  car: TrafficCarState,
  pool: readonly TrafficCarState[],
  spawnAhead: boolean,
  playerX: number,
  rng: () => number = Math.random,
): { laneIndex: number; z: number; speedKmh: number } {
  const arch = TRAFFIC_ARCHETYPES[car.archetypeIndex];
  const playerLane = getPlayerLaneIndex(playerX);

  const candidates = arch.allowedLanes.filter((l) => {
    // When faster traffic enters from behind while player cruises slowly, NEVER enter player's own lane!
    if (!spawnAhead && l === playerLane) return false;
    return true;
  });
  const usableLanes = candidates.length > 0 ? candidates : [playerLane === 0 ? 2 : 0];
  const laneIndex = usableLanes[Math.floor(rng() * usableLanes.length)];

  let z = spawnAhead ? 128 + rng() * 72 : -44 - rng() * 26;

  // Enforce safe same-lane longitudinal clearance & prevent 3-lane wall formations
  for (let attempt = 0; attempt < 8; attempt++) {
    let blockedSameLane = false;
    const occupiedNearZ = new Set<number>();
    for (const other of pool) {
      if (other.id === car.id) continue;
      if (other.laneIndex === laneIndex && Math.abs(other.z - z) < 28) {
        blockedSameLane = true;
      }
      if (Math.abs(other.z - z) < 15) {
        occupiedNearZ.add(other.laneIndex);
      }
    }
    if (!blockedSameLane && occupiedNearZ.size < 2) {
      break;
    }
    z += spawnAhead ? 24 : -18;
  }

  const speedKmh = Math.round(
    arch.minSpeedKmh + rng() * (arch.maxSpeedKmh - arch.minSpeedKmh),
  );
  return { laneIndex, z, speedKmh };
}

/**
 * Selektör (High-Beam Flash): prompts the closest traffic car ahead in the player's lane
 * to politely yield into an open adjacent lane if safe clearance exists!
 */
export function yieldTrafficAhead(pool: TrafficCarState[], playerX: number): number {
  const playerLane = getPlayerLaneIndex(playerX);
  let targetCar: TrafficCarState | null = null;
  let minZ = Infinity;

  for (const car of pool) {
    if (car.targetLaneIndex === playerLane && car.z > 4 && car.z < 78 && car.z < minZ) {
      minZ = car.z;
      targetCar = car;
    }
  }
  if (!targetCar) return 0;

  // Prefer moving right (towards slower lane: +1 index) first, else left (-1)
  const candidateLanes =
    playerLane === 0 ? [1] : playerLane === 2 ? [1] : [2, 0];

  for (const nextLane of candidateLanes) {
    const blocked = pool.some(
      (other) =>
        other.id !== targetCar.id &&
        (other.laneIndex === nextLane || other.targetLaneIndex === nextLane) &&
        Math.abs(other.z - targetCar.z) < 16,
    );
    if (!blocked) {
      targetCar.targetLaneIndex = nextLane;
      return 1;
    }
  }
  return 0;
}

/**
 * Steps all AI traffic relative to player speed, smoothly executes Selektör lane yields,
 * awards thrilling Makas near-miss passes, and enforces exact AABB collision detection.
 */
export function stepHighwayTraffic(
  pool: TrafficCarState[],
  playerX: number,
  playerSpeedKmh: number,
  playerLengthMeters: number,
  dt: number,
  rng: () => number = Math.random,
  onNearMiss?: (arch: TrafficArchetype, gapMeters: number) => void,
): TrafficArchetype | null {
  const safeDt = Math.min(Math.max(dt, 0), 0.05);
  const playerHalfW = 0.84;
  const playerHalfL = playerLengthMeters * 0.44;

  // Prevent AI cars in the same lane from ghosting through each other
  for (const car of pool) {
    // Smooth Selektör lane-yield lateral steering
    const targetX = HIGHWAY_LANE_XS[car.targetLaneIndex];
    const dxLane = targetX - car.x;
    if (Math.abs(dxLane) > 0.02) {
      const stepX = Math.sign(dxLane) * Math.min(Math.abs(dxLane), 3.6 * safeDt);
      car.x += stepX;
      if (Math.abs(targetX - car.x) < 0.45) {
        car.laneIndex = car.targetLaneIndex;
      }
    }

    let effSpeed = car.speedKmh;
    for (const ahead of pool) {
      if (ahead.id === car.id || ahead.laneIndex !== car.laneIndex) continue;
      const gap = ahead.z - car.z;
      if (gap > 0 && gap < 16) {
        effSpeed = Math.min(effSpeed, ahead.speedKmh);
      }
    }

    const relMps = (effSpeed - playerSpeedKmh) / 3.6;
    car.z += relMps * safeDt;
    car.wheelAngle += (effSpeed / 3.6 / 0.34) * safeDt;

    // Recycle cars that pass far behind or pull far ahead out of fog
    if (car.z < -62) {
      const next = pickFairRespawn(car, pool, true, playerX, rng);
      car.laneIndex = next.laneIndex;
      car.targetLaneIndex = next.laneIndex;
      car.x = HIGHWAY_LANE_XS[next.laneIndex];
      car.z = next.z;
      car.speedKmh = next.speedKmh;
      car.nearMissAwarded = false;
    } else if (car.z > 215) {
      const next = pickFairRespawn(car, pool, false, playerX, rng);
      car.laneIndex = next.laneIndex;
      car.targetLaneIndex = next.laneIndex;
      car.x = HIGHWAY_LANE_XS[next.laneIndex];
      car.z = next.z;
      car.speedKmh = next.speedKmh;
      car.nearMissAwarded = false;
    }
  }

  // Exact AABB collision detection against player vehicle centered at (playerX, z = 0)
  for (const car of pool) {
    const arch = TRAFFIC_ARCHETYPES[car.archetypeIndex];
    const halfW = arch.width * 0.46;
    const halfL = arch.length * 0.46;
    if (Math.abs(playerX - car.x) < playerHalfW + halfW && Math.abs(car.z) < playerHalfL + halfL) {
      return arch;
    }
  }

  // Makas (High-Speed Near-Miss) detection when slicing cleanly past a traffic car at >= 85 km/h!
  if (onNearMiss && playerSpeedKmh >= 85) {
    for (const car of pool) {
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
