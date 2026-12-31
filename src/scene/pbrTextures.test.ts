import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  PBR_SURFACE_SPECS,
  classifySurfaceKind,
  getPbrProps,
  upgradeFlatSceneMaterials,
} from './pbrTextures';

describe('pbrTextures procedural PBR specifications & material upgrade', () => {
  it('enforces physically distinct metalness and roughness across metal, stone/earth, wood, plastic, and rubber', () => {
    expect(PBR_SURFACE_SPECS.metal.metalness).toBeGreaterThanOrEqual(0.85);
    expect(PBR_SURFACE_SPECS.metal.roughness).toBeLessThanOrEqual(0.25);

    expect(PBR_SURFACE_SPECS.chrome.metalness).toBeGreaterThanOrEqual(0.9);
    expect(PBR_SURFACE_SPECS.chrome.roughness).toBeLessThanOrEqual(0.18);

    for (const dielectric of ['stone', 'earth', 'concrete', 'bark'] as const) {
      expect(PBR_SURFACE_SPECS[dielectric].metalness).toBe(0.0);
      expect(PBR_SURFACE_SPECS[dielectric].roughness).toBeGreaterThanOrEqual(0.88);
    }

    expect(PBR_SURFACE_SPECS.wood.metalness).toBe(0.0);
    expect(PBR_SURFACE_SPECS.wood.roughness).toBeGreaterThanOrEqual(0.7);

    expect(PBR_SURFACE_SPECS.plastic.metalness).toBeLessThanOrEqual(0.05);
    expect(PBR_SURFACE_SPECS.plastic.roughness).toBeGreaterThanOrEqual(0.45);
    expect(PBR_SURFACE_SPECS.plastic.roughness).toBeLessThanOrEqual(0.65);

    expect(PBR_SURFACE_SPECS.rubber.metalness).toBe(0.0);
    expect(PBR_SURFACE_SPECS.rubber.roughness).toBeGreaterThanOrEqual(0.82);
  });

  it('classifies surface kinds accurately from material/mesh semantics and fallback parameters', () => {
    expect(classifySurfaceKind('guardrail_steel', 'rail', 0.6, 0.4)).toBe('painted_metal');
    expect(classifySurfaceKind('guardrail_steel', 'rail', 0.85, 0.25)).toBe('metal');
    expect(classifySurfaceKind('granite_cliff', 'boulder', 0.0, 0.9)).toBe('stone');
    expect(classifySurfaceKind('pine_trunk_bark', 'tree', 0.0, 0.9)).toBe('bark');
    expect(classifySurfaceKind('oak_workbench', 'plank', 0.0, 0.75)).toBe('wood');
    expect(classifySurfaceKind('michelin_tire', 'wheel', 0.0, 0.85)).toBe('rubber');
    expect(classifySurfaceKind('dashboard_trim', 'dash', 0.0, 0.6)).toBe('plastic');
    expect(classifySurfaceKind('seat_leather', 'chair', 0.0, 0.55)).toBe('leather');
    expect(classifySurfaceKind('', '', 0.92, 0.14)).toBe('chrome');
    expect(classifySurfaceKind('', '', 0.75, 0.3)).toBe('metal');
    expect(classifySurfaceKind('', '', 0.0, 0.92, new THREE.Color('#888888'))).toBe('concrete');
  });

  it('returns safe headless PBR props in Node without throwing when document is unavailable', () => {
    const metalProps = getPbrProps('metal');
    expect(metalProps.metalness).toBe(0.85);
    expect(metalProps.roughness).toBe(0.25);

    const customStone = getPbrProps('stone', { roughness: 0.95 });
    expect(customStone.metalness).toBe(0.0);
    expect(customStone.roughness).toBe(0.95);
  });

  it('converts opaque MeshBasicMaterial into MeshStandardMaterial while preserving VFX and physical materials', () => {
    const root = new THREE.Group();

    const opaqueWall: THREE.Mesh = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({ name: 'concrete_wall', color: '#cccccc' }),
    );
    const vfxFlame = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        name: 'exhaust_flame',
        color: '#ff6600',
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const carClearcoat = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshPhysicalMaterial({ name: 'car_paint', clearcoat: 1.0 }),
    );

    root.add(opaqueWall, vfxFlame, carClearcoat);

    const firstPass = upgradeFlatSceneMaterials(root);
    expect(firstPass).toBe(1);
    expect(opaqueWall.material).toBeInstanceOf(THREE.MeshStandardMaterial);
    const converted = opaqueWall.material as THREE.MeshStandardMaterial;
    expect(converted.metalness).toBe(0.0);
    expect(converted.roughness).toBeGreaterThanOrEqual(0.85);

    // VFX & MeshPhysicalMaterial must stay untouched
    expect(vfxFlame.material).toBeInstanceOf(THREE.MeshBasicMaterial);
    expect(carClearcoat.material).toBeInstanceOf(THREE.MeshPhysicalMaterial);

    // Second pass is idempotent
    const secondPass = upgradeFlatSceneMaterials(root);
    expect(secondPass).toBe(0);

    opaqueWall.geometry.dispose();
    converted.dispose();
    vfxFlame.geometry.dispose();
    (vfxFlame.material as THREE.Material).dispose();
    carClearcoat.geometry.dispose();
    (carClearcoat.material as THREE.Material).dispose();
  });
});
