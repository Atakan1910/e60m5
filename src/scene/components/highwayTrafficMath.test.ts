import { describe, expect, it } from 'vitest';
import {
  BLIND_CURVE_SPAWN_THRESHOLD,
  HIGHWAY_LANE_XS,
  MIN_AHEAD_SPAWN_Z,
  MOUNTAIN_LANE_XS,
  TRAFFIC_ARCHETYPES,
  createInitialTrafficPool,
  pickFairRespawn,
  stepHighwayTraffic,
  yieldTrafficAhead,
} from './highwayTrafficMath';

describe('Highway AI Traffic & AABB Collision System', () => {
  it('spawns initial traffic cleanly ahead of the player with zero immediate collisions', () => {
    const pool = createInitialTrafficPool();
    expect(pool.length).toBeGreaterThanOrEqual(8);
    for (const car of pool) {
      expect(car.z).toBeGreaterThanOrEqual(15);
      expect(HIGHWAY_LANE_XS).toContain(car.x);
    }

    // Cruising steadily at 10 km/h in center lane must NOT suffer unfair rear-end crashes!
    for (let i = 0; i < 200; i++) {
      const hit = stepHighwayTraffic(pool, 0, 10, 4.85, 0.05, () => 0.42);
      expect(hit).toBeNull();
    }
  });

  it('never respawns faster approaching traffic behind the player in the player occupied lane', () => {
    const pool = createInitialTrafficPool();
    for (const playerX of HIGHWAY_LANE_XS) {
      for (let i = 0; i < pool.length; i++) {
        const respawn = pickFairRespawn(pool[i], pool, false, playerX, () => 0.5);
        expect(HIGHWAY_LANE_XS[respawn.laneIndex]).not.toBe(playerX);
      }
    }
  });

  it('triggers exact AABB collision when player strikes a traffic vehicle and clears cleanly in adjacent lanes', () => {
    const pool = createInitialTrafficPool();
    // Place first vehicle right in front of player in center lane (x=0, z=4.5)
    pool[0].laneIndex = 1;
    pool[0].x = 0;
    pool[0].z = 4.6;
    pool[0].speedKmh = 60;

    // Passing in left lane (+4.6) at 200 km/h -> clean overtake, NO crash!
    const safePass = stepHighwayTraffic(pool, 4.6, 200, 4.85, 0.05);
    expect(safePass).toBeNull();

    // Driving directly into center lane (x=0) -> CRASH detected!
    pool[0].z = 2.0;
    const hit = stepHighwayTraffic(pool, 0, 180, 4.85, 0.05);
    expect(hit).not.toBeNull();
    expect(hit?.label.length).toBeGreaterThan(2);
  });

  it('yields traffic ahead smoothly on Selektör flash and awards Makas near-miss passes at high speed', () => {
    const pool = createInitialTrafficPool();
    // Place all other cars far away so lane 1 (center) is clean & lane 2 (right) is open
    for (let i = 1; i < pool.length; i++) {
      pool[i].z = 160 + i * 15;
    }
    pool[0].laneIndex = 1;
    pool[0].targetLaneIndex = 1;
    pool[0].x = HIGHWAY_LANE_XS[1];
    pool[0].z = 28;
    pool[0].nearMissAwarded = false;

    const yielded = yieldTrafficAhead(pool, 0);
    expect(yielded).toBe(1);
    expect(pool[0].targetLaneIndex).toBe(2);

    // Step traffic so car glides right out of center lane
    for (let s = 0; s < 30; s++) {
      stepHighwayTraffic(pool, 0, 90, 4.85, 0.05);
    }
    expect(pool[0].x).toBeLessThan(-2.5);

    // Tight high-speed Makas pass beside pool[0] -> awards near-miss without crashing!
    pool[0].x = -2.25;
    pool[0].targetLaneIndex = 2;
    pool[0].z = 0.2;
    pool[0].nearMissAwarded = false;
    let makasCount = 0;
    const hit = stepHighwayTraffic(pool, 0, 180, 4.85, 0.05, Math.random, () => {
      makasCount += 1;
    });
    expect(hit).toBeNull();
    expect(makasCount).toBe(1);
  });

  it('uses subpath-safe relative ./models/ URLs for every GLB traffic archetype (GitHub Pages compatible)', () => {
    for (const arch of TRAFFIC_ARCHETYPES) {
      if (arch.modelUrl) {
        expect(arch.modelUrl.startsWith('./models/')).toBe(true);
      }
    }
  });

  it('slows down adaptively with brake lights behind slower lead traffic and never spawns in blind curves or near the player', () => {
    const pool = createInitialTrafficPool('mountain');
    expect(pool.length).toBeGreaterThanOrEqual(4);
    for (const c of pool) {
      expect(MOUNTAIN_LANE_XS).toContain(c.x);
      expect(c.z).toBeGreaterThanOrEqual(50);
    }

    // Place a faster follower behind a slow lead vehicle in the same lane -> must decelerate & light brake lamps
    pool[0].laneIndex = 1;
    pool[0].targetLaneIndex = 1;
    pool[0].x = MOUNTAIN_LANE_XS[1];
    pool[0].z = 80;
    pool[0].cruiseSpeedKmh = 45;
    pool[0].speedKmh = 45;

    pool[1].laneIndex = 1;
    pool[1].targetLaneIndex = 1;
    pool[1].x = MOUNTAIN_LANE_XS[1];
    pool[1].z = 60;
    pool[1].cruiseSpeedKmh = 80;
    pool[1].speedKmh = 80;

    let sawBraking = false;
    for (let i = 0; i < 20; i++) {
      stepHighwayTraffic(pool, 2.15, 60, 4.85, 0.05, () => 0.5, undefined, { mode: 'mountain' });
      if (pool[1].braking) sawBraking = true;
    }
    expect(pool[1].speedKmh).toBeLessThan(65);
    expect(sawBraking).toBe(true);

    // Blind curve between z=100..155m -> pickFairRespawn MUST skip blind curve and spawn cleanly ahead!
    const respawn = pickFairRespawn(pool[2], pool, true, 0, () => 0.1, {
      mode: 'mountain',
      sampleCurvature: (relS) => (relS >= 100 && relS <= 155 ? BLIND_CURVE_SPAWN_THRESHOLD + 0.006 : 0.001),
    });
    expect(respawn.z).toBeGreaterThanOrEqual(MIN_AHEAD_SPAWN_Z);
    expect(respawn.z).toBeGreaterThan(155);
  });
});
