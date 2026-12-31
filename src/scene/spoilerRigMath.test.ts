import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BMW_FLEET, getCarById } from '../config/bmwFleet';
import * as tuningConfig from '../config/tuningConfig';
import { useConfiguratorStore } from '../store/useConfiguratorStore';
import {
  SPOILER_MAX_WIDTH_RATIO,
  SPOILER_MIN_WIDTH_RATIO,
  SPOILER_SEAT_EMBED_M,
  buildSpoilerGeometryBundle,
  computeDynamicSpoilerPlacement,
} from './bmwCadProfiles';

/**
 * Helper: builds a clean synthetic Sedan body (front = +Z, rear = -Z, ground = Y=0)
 * with a distinct lower trunk deck + hinged trunkPivot so tests verify exact surface seating & parenting.
 */
function buildSyntheticSedan(options?: {
  length?: number;
  width?: number;
  trunkY?: number;
  roofY?: number;
  withTrunkPivot?: boolean;
  rearBumperOverhang?: number;
}) {
  const length = options?.length ?? 4.86;
  const width = options?.width ?? 1.84;
  const trunkY = options?.trunkY ?? 1.02;
  const roofY = options?.roofY ?? 1.44;
  const bumperOverhang = options?.rearBumperOverhang ?? 0.12;
  const halfL = length * 0.5;
  const trunkMinZ = -halfL + bumperOverhang;
  const trunkMaxZ = trunkMinZ + 0.88;

  const sprung = new THREE.Group();
  sprung.name = 'sprung_wrapper';

  // Lower main chassis + rear bumper extending bumperOverhang further back at lower Y
  const lowerChassis = new THREE.Mesh(
    new THREE.BoxGeometry(width, trunkY - 0.32, length),
    new THREE.MeshStandardMaterial({ name: 'body_paint' }),
  );
  lowerChassis.name = 'chassis_lower';
  lowerChassis.position.set(0, (trunkY - 0.32) * 0.5 + 0.18, 0);
  sprung.add(lowerChassis);

  // Mid cabin greenhouse + roof (stops well ahead of rear trunk deck)
  const cabinLen = length * 0.42;
  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.78, roofY - 0.85, cabinLen),
    new THREE.MeshStandardMaterial({ name: 'body_roof' }),
  );
  cabin.name = 'cabin_roof';
  cabin.position.set(0, 0.85 + (roofY - 0.85) * 0.5, 0.08);
  sprung.add(cabin);

  // Rear trunk deck (either static or inside a hinged trunkPivot!)
  const trunkDeckDepth = trunkMaxZ - trunkMinZ;
  const trunkWidth = width * 0.92;
  const trunkMesh = new THREE.Mesh(
    new THREE.BoxGeometry(trunkWidth, 0.16, trunkDeckDepth),
    new THREE.MeshStandardMaterial({ name: 'body_trunk' }),
  );
  trunkMesh.name = 'trunk_lid_skin';

  let trunkPivot: THREE.Group | null = null;
  if (options?.withTrunkPivot !== false) {
    trunkPivot = new THREE.Group();
    trunkPivot.name = 'trunk_pivot';
    trunkPivot.position.set(0, trunkY - 0.015, trunkMaxZ - 0.02);
    sprung.add(trunkPivot);

    trunkMesh.position.set(
      0,
      trunkY - 0.08 - trunkPivot.position.y,
      (trunkMinZ + trunkMaxZ) * 0.5 - trunkPivot.position.z,
    );
    trunkPivot.add(trunkMesh);
  } else {
    trunkMesh.position.set(0, trunkY - 0.08, (trunkMinZ + trunkMaxZ) * 0.5);
    sprung.add(trunkMesh);
  }

  sprung.updateMatrixWorld(true);
  return { sprung, trunkPivot, trunkY, roofY, width, trunkWidth, trunkMinZ, trunkMaxZ };
}

/**
 * Helper: builds a synthetic Hatchback / SUV / Wagon where the roof extends all the way to the rear edge.
 */
function buildSyntheticHatchback(options?: { length?: number; width?: number; roofY?: number }) {
  const length = options?.length ?? 4.28;
  const width = options?.width ?? 1.8;
  const roofY = options?.roofY ?? 1.48;
  const halfL = length * 0.5;

  const sprung = new THREE.Group();
  const lower = new THREE.Mesh(
    new THREE.BoxGeometry(width, 0.86, length),
    new THREE.MeshStandardMaterial({ name: 'body_paint' }),
  );
  lower.position.set(0, 0.58, 0);
  sprung.add(lower);

  // Roof extends to within 8% of rear bumper!
  const roofRearZ = -halfL + 0.18;
  const roofFrontZ = halfL * 0.35;
  const roofLen = roofFrontZ - roofRearZ;
  const roofW = width * 0.82;
  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(roofW, roofY - 0.86, roofLen),
    new THREE.MeshStandardMaterial({ name: 'body_roof' }),
  );
  roof.position.set(0, 0.86 + (roofY - 0.86) * 0.5, (roofRearZ + roofFrontZ) * 0.5);
  sprung.add(roof);

  sprung.updateMatrixWorld(true);
  return { sprung, roofY, width, roofW, roofRearZ };
}

describe('Dynamic Millimeter-Accurate Spoiler Placement & Bodykit Cleanup', () => {
  it('seats all 3 spoiler profiles flush onto sedan trunk surface (|spoilerBottomY - surfaceY| <= 0.01m), centered at x=0, within 78%..86% rear width', () => {
    const sedan = buildSyntheticSedan({ length: 4.86, width: 1.84, trunkY: 1.03, withTrunkPivot: true });
    const placement = computeDynamicSpoilerPlacement(sedan.sprung, sedan.trunkPivot);

    expect(placement.mountType).toBe('trunk');
    expect(placement.attachToTrunkPivot).toBe(true);
    expect(placement.sprungAnchor.x).toBe(0);
    expect(Math.abs(placement.surfaceY - sedan.trunkY)).toBeLessThan(0.01);

    // Width must stay cleanly within 78%..86% of measured rear width and NEVER exceed body width
    expect(placement.spoilerWidth).toBeLessThanOrEqual(placement.rearBodyWidth);
    expect(placement.spoilerWidth / placement.rearBodyWidth).toBeGreaterThanOrEqual(SPOILER_MIN_WIDTH_RATIO - 1e-4);
    expect(placement.spoilerWidth / placement.rearBodyWidth).toBeLessThanOrEqual(SPOILER_MAX_WIDTH_RATIO + 1e-4);

    // Mount Z must sit solidly on the trunk deck (forward of the trunk trailing edge, NOT hanging over bumper!)
    expect(placement.sprungAnchor.z).toBeGreaterThan(sedan.trunkMinZ);
    expect(placement.sprungAnchor.z).toBeLessThan(sedan.trunkMaxZ);

    // Verify all 3 sculpted spoiler geometries seat tightly onto the trunk surface with zero detachment
    for (const kind of ['lip', 'ducktail', 'gt_wing'] as const) {
      const bundle = buildSpoilerGeometryBundle(kind, placement);
      const worldBottomY = placement.sprungAnchor.y + bundle.localOffsetY + bundle.bounds.min.y;
      expect(Math.abs(worldBottomY - sedan.trunkY)).toBeLessThanOrEqual(0.01);
      // Confirm slight flush seating below surfaceY (approx -5 mm) so zero air gap occurs
      expect(worldBottomY).toBeLessThanOrEqual(sedan.trunkY + 0.002);
      expect(worldBottomY).toBeGreaterThanOrEqual(sedan.trunkY - SPOILER_SEAT_EMBED_M - 0.006);

      // Confirm total horizontal span never exceeds rear body width and is centered at X=0
      const spanX = bundle.bounds.max.x - bundle.bounds.min.x;
      expect(spanX).toBeLessThanOrEqual(placement.rearBodyWidth);
      expect(Math.abs((bundle.bounds.min.x + bundle.bounds.max.x) * 0.5)).toBeLessThan(0.005);

      bundle.dispose();
    }
  });

  it('parents spoiler to trunkPivot so opening the trunk lifts the spoiler cleanly with the trunk lid', () => {
    const sedan = buildSyntheticSedan({ trunkY: 0.98, withTrunkPivot: true });
    const placement = computeDynamicSpoilerPlacement(sedan.sprung, sedan.trunkPivot);
    expect(placement.attachToTrunkPivot).toBe(true);
    expect(sedan.trunkPivot).not.toBeNull();

    const mountPivot = new THREE.Group();
    mountPivot.position.set(
      placement.localAnchor.x,
      placement.localAnchor.y,
      placement.localAnchor.z,
    );
    sedan.trunkPivot!.add(mountPivot);

    // At rest (closed trunk), world position of mountPivot matches sprungAnchor exactly
    sedan.sprung.updateMatrixWorld(true);
    const closedWorld = new THREE.Vector3();
    mountPivot.getWorldPosition(closedWorld);
    expect(Math.abs(closedWorld.x - placement.sprungAnchor.x)).toBeLessThan(1e-4);
    expect(Math.abs(closedWorld.y - placement.sprungAnchor.y)).toBeLessThan(1e-4);
    expect(Math.abs(closedWorld.z - placement.sprungAnchor.z)).toBeLessThan(1e-4);

    // Opening trunkPivot (+0.9 rad around X) lifts spoiler mount significantly upward!
    sedan.trunkPivot!.rotation.x = 0.9;
    sedan.sprung.updateMatrixWorld(true);
    const openWorld = new THREE.Vector3();
    mountPivot.getWorldPosition(openWorld);
    expect(openWorld.y).toBeGreaterThan(closedWorld.y + 0.45);
  });

  it('auto-detects roof mounting on hatchback/SUV/wagon silhouettes and honors spoilerAnchor overrides', () => {
    const hatch = buildSyntheticHatchback({ length: 4.28, width: 1.8, roofY: 1.48 });
    const autoPlacement = computeDynamicSpoilerPlacement(hatch.sprung, null);

    expect(autoPlacement.mountType).toBe('roof');
    expect(autoPlacement.attachToTrunkPivot).toBe(false);
    expect(Math.abs(autoPlacement.surfaceY - hatch.roofY)).toBeLessThan(0.015);
    expect(autoPlacement.spoilerWidth).toBeLessThanOrEqual(autoPlacement.rearBodyWidth);
    expect(autoPlacement.spoilerWidth).toBeLessThanOrEqual(hatch.width);

    // Test fine-tuning spoilerAnchor override (offsetY, offsetZ, widthRatio, pitchDeg)
    const tuned = computeDynamicSpoilerPlacement(hatch.sprung, null, {
      override: { mountType: 'roof', offsetY: 0.012, offsetZ: -0.03, widthRatio: 0.85, pitchDeg: 4.5 },
    });
    expect(tuned.surfaceY).toBeCloseTo(autoPlacement.surfaceY + 0.012, 3);
    expect(tuned.sprungAnchor.z).toBeCloseTo(autoPlacement.sprungAnchor.z - 0.03, 3);
    expect(tuned.spoilerWidth / tuned.rearBodyWidth).toBeCloseTo(0.85, 3);
    expect(tuned.pitchOverrideRad).toBeCloseTo((4.5 * Math.PI) / 180, 4);

    // Confirm known fleet roof-mounted vehicles carry explicit roof spoilerAnchor metadata
    for (const id of ['rs6-c7', 'rs6-c8', 'g63-amg', 'vw-t5', 'vw-golf7', 'clio-13tce'] as const) {
      expect(getCarById(id).spoilerAnchor?.mountType).toBe('roof');
    }
    expect(BMW_FLEET.length).toBeGreaterThanOrEqual(50);
  });

  it('orients aerodynamic spoiler profiles strictly forward (+Z leading edge lower, -Z trailing lip higher)', () => {
    const sedan = buildSyntheticSedan({ trunkY: 1.0, withTrunkPivot: false });
    const placement = computeDynamicSpoilerPlacement(sedan.sprung, null);

    for (const kind of ['lip', 'ducktail', 'gt_wing'] as const) {
      const bundle = buildSpoilerGeometryBundle(kind, placement);
      const pos = bundle.primaryGeo.getAttribute('position');
      let maxYFront = -Infinity;
      let maxYRear = -Infinity;
      const midZ = (bundle.bounds.min.z + bundle.bounds.max.z) * 0.5;
      for (let i = 0; i < pos.count; i++) {
        const z = pos.getZ(i);
        const y = pos.getY(i);
        if (z > midZ) {
          if (y > maxYFront) maxYFront = y;
        } else {
          if (y > maxYRear) maxYRear = y;
        }
      }
      // Trailing edge (-Z) MUST rise higher than leading edge (+Z) for positive downforce orientation!
      expect(maxYRear).toBeGreaterThan(maxYFront);
      bundle.dispose();
    }
  });

  it('completely removes all bodykit state/options from store & tuningConfig while exposing the 4 clean spoiler choices', () => {
    // 1. tuningConfig must NOT export BODYKIT_OPTIONS
    expect('BODYKIT_OPTIONS' in tuningConfig).toBe(false);

    // 2. tuningConfig must expose exactly the 4 clean spoiler choices
    expect(tuningConfig.SPOILER_OPTIONS.map((o) => o.id)).toEqual([
      'none',
      'lip',
      'ducktail',
      'gt_wing',
    ]);

    // 3. Zustand store must NOT contain bodykit state or setBodykit action
    const storeState = useConfiguratorStore.getState() as unknown as Record<string, unknown>;
    expect('bodykit' in storeState).toBe(false);
    expect('setBodykit' in storeState).toBe(false);

    // 4. Store setSpoiler transitions cleanly across all 4 options
    useConfiguratorStore.getState().setSpoiler('ducktail');
    expect(useConfiguratorStore.getState().spoiler).toBe('ducktail');
    useConfiguratorStore.getState().setSpoiler('gt_wing');
    expect(useConfiguratorStore.getState().spoiler).toBe('gt_wing');
    useConfiguratorStore.getState().setSpoiler('none');
    expect(useConfiguratorStore.getState().spoiler).toBe('none');
  });
});
