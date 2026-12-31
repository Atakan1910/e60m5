import { describe, expect, it } from 'vitest';
import { isBrakeRotorMaterialOrMesh } from '../bmwCadProfiles';
import {
  SkidMarkPool,
  SmokeParticlePool,
  SparkParticlePool,
  evaluateBrakeRotorGlow,
  stepBrakeRotorHeat,
} from './drivingVfxMath';

describe('Zero-GC Driving VFX Pools & Thermal Brake Rotor Model', () => {
  it('recycles SmokeParticlePool slots with ring buffer and ages puffs cleanly to expiry', () => {
    const pool = new SmokeParticlePool(4);
    for (let i = 0; i < 6; i++) {
      pool.spawn(i, 0.2, -1.5, 0.5, 0.8, 0, 0.5, 0.25, 1.2, 0);
    }
    expect(pool.step(0.1, 20)).toBe(4);
    // Puffs move backward relative to forward road velocity
    expect(pool.z[0]).toBeLessThan(-1.5);
    // After exceeding maxAge, all puffs deactivate without reallocation
    expect(pool.step(0.6, 20)).toBe(0);
  });

  it('stamps world-space SkidMarkPool strips at fixed 3D coordinates and ages them to expiry', () => {
    const pool = new SkidMarkPool(6);
    pool.stampWorld(12.5, 4.2, 88.4, -0.35, 0.04, -0.02, 0.26, 1.2, 4.0);
    expect(pool.step(0.5)).toBe(1);
    expect(pool.x[0]).toBeCloseTo(12.5, 3);
    expect(pool.y[0]).toBeCloseTo(4.2, 3);
    expect(pool.z[0]).toBeCloseTo(88.4, 3);
    expect(pool.heading[0]).toBeCloseTo(-0.35, 3);
    // After exceeding maxAge, strip expires cleanly
    expect(pool.step(3.8)).toBe(0);
  });

  it('simulates SparkParticlePool gravity and ground bounce cleanly', () => {
    const pool = new SparkParticlePool(4);
    pool.spawn(3.5, 0.2, 0, -2.0, -3.0, -2.0, 0.4);
    const alive = pool.step(0.1, 25);
    expect(alive).toBe(1);
    // Bounced cleanly at y ≈ 0.04 (Float32Array precision) with positive upward velocity
    expect(pool.y[0]).toBeCloseTo(0.04, 5);
    expect(pool.vy[0]).toBeGreaterThan(0);
  });

  it('heats brake discs under high-speed braking, cools off-pedal, and emits blackbody orange glow', () => {
    let heat = 0;
    for (let i = 0; i < 40; i++) {
      heat = stepBrakeRotorHeat(heat, true, 210, 0.05);
    }
    expect(heat).toBeGreaterThan(0.75);

    const scratch = { r: 0, g: 0, b: 0, emissiveIntensity: 0 };
    const hotGlow = evaluateBrakeRotorGlow(heat, scratch);
    expect(hotGlow).toBe(scratch);
    expect(hotGlow.emissiveIntensity).toBeGreaterThan(1.0);
    expect(hotGlow.r).toBeGreaterThan(hotGlow.g);

    // Off-pedal airflow cools rotors back down to zero glow
    for (let i = 0; i < 120; i++) {
      heat = stepBrakeRotorHeat(heat, false, 120, 0.05);
    }
    expect(heat).toBe(0);
    const coldGlow = evaluateBrakeRotorGlow(heat, scratch);
    expect(coldGlow.emissiveIntensity).toBe(0);
  });

  it('identifies brake disc meshes/materials while excluding calipers, tires, and rims', () => {
    expect(isBrakeRotorMaterialOrMesh('Brake_Disk_FL', 'brakedisk.045')).toBe(true);
    expect(isBrakeRotorMaterialOrMesh('Disk_RF', 'Steel')).toBe(true);
    expect(isBrakeRotorMaterialOrMesh('geo_disc_lf', 'brakes1')).toBe(true);
    expect(isBrakeRotorMaterialOrMesh('Brembo1_Caliper', 'caliper_red')).toBe(false);
    expect(isBrakeRotorMaterialOrMesh('WheelFL_Rim', 'alloy_silver')).toBe(false);
    expect(isBrakeRotorMaterialOrMesh('Tire_FL', 'rubber_tread')).toBe(false);
  });
});
