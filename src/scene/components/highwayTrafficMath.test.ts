import { describe, expect, it } from 'vitest';
import {
  HIGHWAY_LANE_XS,
  createInitialTrafficPool,
  pickFairRespawn,
  stepHighwayTraffic,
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
});
