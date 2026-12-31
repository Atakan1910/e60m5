import * as THREE from 'three';
import type { BmwCarId } from '../config/bmwFleet';
import {
  classifyE60DoorComponent,
  classifyE60OpticComponent,
  type DoorSlot,
  type OpticPartKind,
} from './e60LciOptics';

/** Maximum realistic front-wheel kingpin steering lock: ±30 degrees (±π/6 rad) */
export const MAX_WHEEL_STEER_LOCK_RAD = Math.PI / 6;

const BRAKE_ROTOR_RE =
  /(rotor|rotator|brake_?dis[ck]|brakedisk|brakes1|geo_disc|sm_disk|ani_disc|^disk_(rf|lf|lr|rr))/i;
const BRAKE_NON_ROTOR_RE = /(caliper|calliper|brembo|etrier|tire|tyre|gum|rim)/i;

/**
 * Identifies brake disc / rotor meshes or materials so GlbE60Model can apply realistic
 * dynamic cherry-orange thermal glow during sustained or hard braking without touching calipers or rims.
 */
export function isBrakeRotorMaterialOrMesh(meshName: string, materialName: string): boolean {
  const combined = `${meshName} ${materialName}`;
  if (BRAKE_NON_ROTOR_RE.test(combined)) return false;
  return BRAKE_ROTOR_RE.test(meshName) || BRAKE_ROTOR_RE.test(materialName);
}

/**
 * Computes Ackermann-adjusted Y-axis steering angle for a front wheel steering pivot
 * (clamped strictly within ±30° = ±π/6 rad so inner tires never clip wheel wells).
 * Convention: `centerSteerY < 0` turns wheel front (+Z) toward SCREEN RIGHT (-X);
 * `side = +1` is left wheel (+X), `side = -1` is right wheel (-X).
 */
export function computeAckermannWheelSteerY(
  centerSteerY: number,
  side: 1 | -1,
  isFront: boolean,
  maxLockRad: number = MAX_WHEEL_STEER_LOCK_RAD,
): number {
  if (!isFront || Math.abs(centerSteerY) < 1e-5) return 0;
  // Inner wheel turns ~6% tighter than outer wheel for authentic Ackermann geometry
  const turningRight = centerSteerY < 0;
  const isInner = (turningRight && side === -1) || (!turningRight && side === 1);
  const raw = centerSteerY * (isInner ? 1.06 : 0.94);
  return Math.max(-maxLockRad, Math.min(maxLockRad, raw));
}

/**
 * Determines whether a mesh inside a given BMW GLB should undergo connected-component
 * optic splitting for real CAD Angel Eyes / Corona Rings / Eyebrows / Turn Signals.
 */
export function isSplittableOpticMesh(carId: BmwCarId, meshName: string): boolean {
  if (carId === 'e60-m5') {
    return /(headlight(L|R)_(textured_reflector|detail_glass_clear)|body_(detail_glass_clear|textured_reflector)|taillight(L|R)_(detail_glass_clear|textured_reflector))/i.test(
      meshName,
    );
  }
  if (carId === 'e30-m3') {
    return /(headlight(L|R)_chrome|bumperFa_reflector|taillight(L|R)_textured_reflector)/i.test(
      meshName,
    );
  }
  if (carId === 'e36-m3') {
    return /(lod0_body_detail_glass_clear|glass(L|R)HL_lights_glass)/i.test(meshName);
  }
  if (carId === 'e39-m5') {
    return /(headlight(L|R)_(detail_glass_clear|reflector)|taillight(L|R)_lights_glass)/i.test(
      meshName,
    );
  }
  if (carId === 'e46-m3') {
    return /(headlight(L|R)_(chrome|textured_reflector)|glass(L|R)HL_detail_glass_clear|glass(L|R)TL_detail_glass_clear)/i.test(
      meshName,
    );
  }
  if (carId === 'e92-m3') {
    return /(headlight(L|R)_(chrome|reflector)|lod0_body_textured_reflector|taillight(L|R)_reflector)/i.test(
      meshName,
    );
  }
  if (carId === 'f10-m5') {
    // Keep F10 real CAD turn signals (headlight corner reflectors, M5 fender repeaters, rear clear LED strips);
    // F10 LCI Adaptive LED flat-bottomed Corona rings & slim top light blade are fitted cleanly in GlbE60Model!
    return /(headlight(L|R)_reflector|lod0_body_textured_reflector|taillight(L|R)_detail_glass_clear)/i.test(
      meshName,
    );
  }
  if (carId === 'f80-m3') {
    // Three.js GLTFLoader sanitizes colons (':') out of node names
    return /chassis_detailschassis_m3:?phong1SG1/i.test(meshName);
  }
  if (carId === 'rs6-c5') {
    return /(headlight(L|R)_detail_glass_clear|glass(L|R)TL_detail_glass_amber|taillight(L|R)_textured_reflector)/i.test(
      meshName,
    );
  }
  if (carId === 'rs6-c6') {
    return /(headlight(L|R)_detail_glass_clear|mirror(L|R)_(reflector|textured_reflector)|glass(L|R)TL_glass)/i.test(
      meshName,
    );
  }
  if (carId === 'w204-c63') {
    return /(headlight(L|R)_(detail_glass_clear|reflector)|mirror(L|R)_reflector|taillight(L|R)_detail_glass_clear)/i.test(
      meshName,
    );
  }
  return false;
}

/**
 * Classifies a native-space CAD optic component into Angel Eyes, Eyebrow, or Left/Right Turn Signal
 * calibrated individually from exact bounding boxes of each uploaded BMW model.
 */
export function classifyBmwOpticComponent(
  carId: BmwCarId,
  meshName: string,
  min: THREE.Vector3,
  max: THREE.Vector3,
  size: THREE.Vector3,
  center: THREE.Vector3,
): OpticPartKind {
  if (carId === 'e60-m5') {
    return classifyE60OpticComponent(meshName, min, max, size, center);
  }

  // ==================== 1991 BMW M3 (E30) ====================
  if (carId === 'e30-m3') {
    if (/headlight(L|R)_chrome/i.test(meshName)) {
      // Exact 16cm circular outer & inner quad round lamp rings (thin Z <= 0.03)
      if (Math.abs(size.x - size.y) < 0.015 && size.x >= 0.14 && size.z <= 0.03) {
        return 'angel_ring';
      }
      return 'keep';
    }
    if (/bumperFa_reflector/i.test(meshName)) {
      // Authentic E30 front bumper amber turn signals
      if (Math.abs(center.x) > 0.35 && center.y > 0.2 && center.y < 0.29) {
        return center.x < 0 ? 'signal_left' : 'signal_right';
      }
      return 'keep';
    }
    if (/taillight(L|R)_textured_reflector/i.test(meshName)) {
      // Outer amber E30 taillight turn signal section
      if (Math.abs(center.x) > 0.58) {
        return /taillightL/i.test(meshName) ? 'signal_left' : 'signal_right';
      }
      return 'keep';
    }
    return 'keep';
  }

  // ==================== 1997 BMW M3 (E36) ====================
  if (carId === 'e36-m3') {
    if (/lod0_body_detail_glass_clear/i.test(meshName)) {
      // Note: Forza E36 front lenses are solid filled domes (hollow=0.03), so E36 uses 4 recessed
      // millimeter-fitted hollow 3D Angel Eyes rings in GlbE60Model instead of solid glowing ovals!
      // Rear upper clear/amber turn signal blocks (z > 1.90, y > 0.59)
      if (min.z > 1.9 && min.y > 0.59 && Math.abs(center.x) > 0.45) {
        return center.x < 0 ? 'signal_left' : 'signal_right';
      }
      return 'keep';
    }
    if (/glass(L|R)HL_lights_glass/i.test(meshName)) {
      // Iconic E36 outer front corner turn signal housings (|x| > 0.65)
      if (Math.abs(center.x) > 0.65) {
        return /glassLHL/i.test(meshName) ? 'signal_left' : 'signal_right';
      }
      return 'keep';
    }
    return 'keep';
  }

  // ==================== 2003 BMW M5 (E39) ====================
  if (carId === 'e39-m5') {
    if (/headlight(L|R)_detail_glass_clear/i.test(meshName)) {
      // Iconic OG E39 Celis Angel Eyes twin corona rings (12.5cm & 13.3cm thin discs)
      if (size.x >= 0.11 && size.x <= 0.145 && size.y >= 0.1 && size.z <= 0.02) {
        return 'angel_ring';
      }
      // Outer corner round turn signal bulb lens (|x| > 0.67)
      if (Math.abs(center.x) > 0.67) {
        return /headlightL/i.test(meshName) ? 'signal_left' : 'signal_right';
      }
      return 'keep';
    }
    if (/headlight(L|R)_reflector/i.test(meshName)) {
      if (Math.abs(center.x) > 0.67) {
        return /headlightL/i.test(meshName) ? 'signal_left' : 'signal_right';
      }
      return 'keep';
    }
    if (/taillight(L|R)_lights_glass/i.test(meshName)) {
      // Upper E39 Celis clear/amber turn signal horizontal louver bars (y > 0.66)
      if (min.y >= 0.66) {
        return /taillightL/i.test(meshName) ? 'signal_left' : 'signal_right';
      }
      return 'keep';
    }
    return 'keep';
  }

  // ==================== 2005 BMW M3 (E46 COUPE) ====================
  if (carId === 'e46-m3') {
    if (/headlight(L|R)_chrome/i.test(meshName)) {
      // Exact E46 circular projector bezel/Angel Eyes rings (7.8cm..13.5cm, thin Z)
      if (Math.abs(size.x - size.y) < 0.015 && size.x >= 0.075 && size.x <= 0.14 && size.z <= 0.032) {
        return 'angel_ring';
      }
      return 'keep';
    }
    if (/glass(L|R)HL_detail_glass_clear/i.test(meshName)) {
      return /glassLHL/i.test(meshName) ? 'signal_left' : 'signal_right';
    }
    if (/headlight(L|R)_textured_reflector/i.test(meshName)) {
      if (Math.abs(center.x) > 0.65) {
        return /headlightL/i.test(meshName) ? 'signal_left' : 'signal_right';
      }
      return 'keep';
    }
    if (/glass(L|R)TL_detail_glass_clear/i.test(meshName)) {
      return /glassLTL/i.test(meshName) ? 'signal_left' : 'signal_right';
    }
    return 'keep';
  }

  // ==================== 2008 BMW M3 (E92) ====================
  if (carId === 'e92-m3') {
    if (/headlight(L|R)_chrome/i.test(meshName)) {
      // Exact twin E92 circular corona rings (12.4cm & 10.9cm, thin Z <= 0.018)
      if (Math.abs(size.x - size.y) < 0.012 && size.x >= 0.095 && size.x <= 0.132 && size.z <= 0.018) {
        return 'angel_ring';
      }
      return 'keep';
    }
    if (/headlight(L|R)_reflector/i.test(meshName)) {
      if (Math.abs(center.x) > 0.67) {
        return /headlightL/i.test(meshName) ? 'signal_left' : 'signal_right';
      }
      return 'keep';
    }
    if (/lod0_body_textured_reflector/i.test(meshName)) {
      // E92 M3 front fender side turn signal repeaters
      if (Math.abs(center.x) > 0.84 && center.z < -0.85 && center.z > -1.08) {
        return center.x < 0 ? 'signal_left' : 'signal_right';
      }
      return 'keep';
    }
    if (/taillight(L|R)_reflector/i.test(meshName)) {
      if (Math.abs(center.x) > 0.68 && center.y > 0.68) {
        return /taillightL/i.test(meshName) ? 'signal_left' : 'signal_right';
      }
      return 'keep';
    }
    return 'keep';
  }

  // ==================== 2012-2016 BMW M5 (F10 LCI) ====================
  if (carId === 'f10-m5') {
    if (/headlight(L|R)_reflector/i.test(meshName)) {
      if (Math.abs(center.x) > 0.74) {
        return /headlightL/i.test(meshName) ? 'signal_left' : 'signal_right';
      }
      return 'keep';
    }
    if (/lod0_body_textured_reflector/i.test(meshName)) {
      // F10 M5 front fender side repeaters
      if (Math.abs(center.x) > 0.89 && center.z < -0.9 && center.z > -1.12) {
        return center.x < 0 ? 'signal_left' : 'signal_right';
      }
      return 'keep';
    }
    if (/taillight(L|R)_detail_glass_clear/i.test(meshName)) {
      return /taillightL/i.test(meshName) ? 'signal_left' : 'signal_right';
    }
    return 'keep';
  }

  // ==================== 2015 BMW M3 (F80 — native +Z front, +X left!) ====================
  if (carId === 'f80-m3') {
    if (/chassis_detailschassis_m3:?phong1SG1/i.test(meshName)) {
      // Front outer corner turn signals & rear upper turn signals
      // (F80's thick chrome shrouds stay dark so 4 millimeter-fitted F80 flat-bottom Corona LED rings shine crisply!)
      const isFrontCorner = center.z > 1.7 && Math.abs(center.x) > 0.72 && center.y > 0.54 && center.y < 0.73;
      const isRearUpper = center.z < -2.0 && Math.abs(center.x) > 0.55 && center.y > 0.86 && center.y < 0.96;
      if (isFrontCorner || isRearUpper) {
        return center.x > 0 ? 'signal_left' : 'signal_right';
      }
      return 'keep';
    }
    return 'keep';
  }

  // ==================== 2003 Audi RS6 (C5) & 2009 Audi RS6 (C6) — Forza OUTPISTON ====================
  if (carId === 'rs6-c5') {
    if (/headlight(L|R)_detail_glass_clear/i.test(meshName)) {
      // Only wire outer corner turn indicator; crisp twin projector halos are fitted inside glassLHL/glassRHL!
      if (Math.abs(center.x) > 0.72) {
        return /headlightL/i.test(meshName) ? 'signal_left' : 'signal_right';
      }
      return 'keep';
    }
    if (/glass(L|R)TL_detail_glass_amber|taillight(L|R)_textured_reflector/i.test(meshName)) {
      return /(glassLTL|taillightL)/i.test(meshName) ? 'signal_left' : 'signal_right';
    }
    return 'keep';
  }
  if (carId === 'rs6-c6') {
    if (/headlight(L|R)_detail_glass_clear/i.test(meshName)) {
      // Only wire outer corner turn indicator; iconic C6 10-LED lower DRL strip is fitted inside glassLHL/glassRHL!
      if (Math.abs(center.x) > 0.73 && size.z > 0.1) {
        return /headlightL/i.test(meshName) ? 'signal_left' : 'signal_right';
      }
      return 'keep';
    }
    if (/mirror(L|R)_(reflector|textured_reflector)/i.test(meshName)) {
      return /mirrorL/i.test(meshName) ? 'signal_left' : 'signal_right';
    }
    if (/glass(L|R)TL_glass/i.test(meshName)) {
      return /glassLTL/i.test(meshName) ? 'signal_left' : 'signal_right';
    }
    return 'keep';
  }
  if (carId === 'w204-c63') {
    if (/headlight(L|R)_(detail_glass_clear|reflector)/i.test(meshName)) {
      if (Math.abs(center.x) > 0.72) {
        return /headlightL/i.test(meshName) ? 'signal_left' : 'signal_right';
      }
      return 'keep';
    }
    if (/mirror(L|R)_reflector/i.test(meshName)) {
      return /mirrorL/i.test(meshName) ? 'signal_left' : 'signal_right';
    }
    if (/taillight(L|R)_detail_glass_clear/i.test(meshName)) {
      return /taillightL/i.test(meshName) ? 'signal_left' : 'signal_right';
    }
    return 'keep';
  }

  return 'keep';
}

/**
 * Determines whether a mesh should be split into articulated door vs static components.
 */
export function isSplittableDoorMesh(carId: BmwCarId, meshName: string): boolean {
  if (carId === 'f80-m3') {
    // Note: Three.js GLTFLoader sanitizes colons (':') out of node names, so use ':?'
    return /(chassischassis_carpaint_m3:?phong(5|2|7)SG1|glasses_chassis_glassglasses_m3:?phong4SG1)/i.test(
      meshName,
    );
  }
  if (
    carId === 'f90-m5' ||
    carId === 'g80-m3' ||
    carId === 'w124-500e' ||
    carId === 'w210-e55' ||
    carId === 'w211-e55' ||
    carId === 'w212-e63' ||
    carId === 'w213-e63' ||
    carId === 'w214-e53' ||
    carId === 'w205-c63' ||
    carId === 'amg-gtr' ||
    carId === 'g63-amg' ||
    carId === 'rs6-c5' ||
    carId === 'rs6-c7' ||
    carId === 'rs6-c8' ||
    carId === 'f87-m2' ||
    carId === 'f82-m4' ||
    carId === 'g82-m4' ||
    carId === 'f92-m8' ||
    carId.startsWith('porsche-') ||
    carId === 'gtr-r34' ||
    carId === 'gtr-r35' ||
    carId === 'supra-mk4' ||
    carId === 'rx7-fd'
  ) {
    return false;
  }
  // All Forza CAD models (E30, E36, E39, E46, E92, E60, F10, RS6 C5, RS6 C6)
  return /(lod0_body_(body|body_2|black|rubber_trim|plastic2|weatherstrip|misc)__|cockpit_interior_(leather|plastic|chrome|cloth|metal|bump_leather|bump_leather2|bump_plastic|bump_plastic2|solid)__)/i.test(
    meshName,
  );
}

/**
 * Classifies connected CAD sub-components into the 2 Coupe doors ('fl', 'fr') or
 * 4 Sedan doors ('fl', 'fr', 'rl', 'rr') with millimeter-calibrated bounds per model.
 */
export function classifyBmwDoorComponent(
  carId: BmwCarId,
  meshName: string,
  min: THREE.Vector3,
  max: THREE.Vector3,
  center: THREE.Vector3,
): DoorSlot {
  if (carId === 'e60-m5') {
    return classifyE60DoorComponent(meshName, min, max, center);
  }

  const absMinX = Math.min(Math.abs(min.x), Math.abs(max.x));
  const absMaxX = Math.max(Math.abs(min.x), Math.abs(max.x));
  const isBody = /lod0_body_(body|body_2)__/i.test(meshName);
  const isTrim = /lod0_body_(black|rubber_trim|plastic2|weatherstrip|misc)__/i.test(meshName);
  const isInterior = /cockpit_interior_/i.test(meshName);

  // ==================== 1991 BMW M3 (E30 — 2-Door Coupe, native -Z front, -X left) ====================
  if (carId === 'e30-m3') {
    const isLeft = center.x < 0;
    if (isBody) {
      if (absMinX >= 0.68 && min.z >= -0.88 && max.z <= 0.44 && max.y <= 0.72) {
        return isLeft ? 'fl' : 'fr';
      }
      return null;
    }
    if (isTrim) {
      if (absMinX >= 0.54 && min.y >= 0.1 && min.z >= -0.86 && max.z <= 0.44 && max.y <= 1.15) {
        return isLeft ? 'fl' : 'fr';
      }
      return null;
    }
    if (isInterior) {
      if (absMinX >= 0.56 && absMaxX <= 0.8 && min.y >= 0.12 && max.y <= 0.72 && min.z >= -0.82 && max.z <= 0.42) {
        return isLeft ? 'fl' : 'fr';
      }
    }
    return null;
  }

  // ==================== 1997 BMW M3 (E36 — 2-Door Coupe, native -Z front, -X left) ====================
  if (carId === 'e36-m3') {
    const isLeft = center.x < 0;
    if (isBody) {
      if (absMinX >= 0.7 && min.z >= -0.82 && max.z <= 0.53 && max.y <= 0.76) {
        return isLeft ? 'fl' : 'fr';
      }
      return null;
    }
    if (isTrim) {
      if (absMinX >= 0.55 && min.y >= 0.18 && min.z >= -0.8 && max.z <= 0.54 && max.y <= 1.12) {
        return isLeft ? 'fl' : 'fr';
      }
      return null;
    }
    if (isInterior) {
      if (absMinX >= 0.6 && absMaxX <= 0.84 && min.y >= 0.15 && max.y <= 0.74 && min.z >= -0.78 && max.z <= 0.5) {
        return isLeft ? 'fl' : 'fr';
      }
    }
    return null;
  }

  // ==================== 2003 BMW M5 (E39 — 4-Door Sedan, main body in body_2!) ====================
  if (carId === 'e39-m5') {
    const isLeft = center.x < 0;
    if (isBody) {
      if (absMinX >= 0.74 && min.z >= -0.96 && max.z <= 0.26 && max.y <= 0.82) {
        return isLeft ? 'fl' : 'fr';
      }
      if (absMinX >= 0.74 && min.z >= 0.14 && max.z <= 1.3 && max.y <= 0.84) {
        return isLeft ? 'rl' : 'rr';
      }
      return null;
    }
    if (isTrim) {
      if (absMinX >= 0.58 && min.y >= 0.12 && max.y <= 1.24) {
        if (min.z >= -0.94 && max.z <= 0.29) return isLeft ? 'fl' : 'fr';
        if (min.z >= 0.16 && max.z <= 1.28) return isLeft ? 'rl' : 'rr';
      }
      return null;
    }
    if (isInterior) {
      if (absMinX >= 0.65 && absMaxX <= 0.89 && min.y >= 0.14 && max.y <= 0.84) {
        if (min.z >= -0.9 && max.z <= 0.24) return isLeft ? 'fl' : 'fr';
        if (min.z >= 0.16 && max.z <= 1.22) return isLeft ? 'rl' : 'rr';
      }
    }
    return null;
  }

  // ==================== 2005 BMW M3 (E46 — 2-Door Coupe) ====================
  if (carId === 'e46-m3') {
    const isLeft = center.x < 0;
    if (isBody) {
      // Handles & door trim components (main welded door skin is sliced cleanly by sliceE46CoupeDoorSkin!)
      if (absMinX >= 0.74 && min.z >= -0.82 && max.z <= 0.54 && max.y <= 0.76) {
        return isLeft ? 'fl' : 'fr';
      }
      return null;
    }
    if (isTrim) {
      if (absMinX >= 0.56 && min.y >= 0.14 && min.z >= -0.82 && max.z <= 0.56 && max.y <= 1.12) {
        return isLeft ? 'fl' : 'fr';
      }
      return null;
    }
    if (isInterior) {
      if (absMinX >= 0.62 && absMaxX <= 0.86 && min.y >= 0.12 && max.y <= 0.76 && min.z >= -0.8 && max.z <= 0.52) {
        return isLeft ? 'fl' : 'fr';
      }
    }
    return null;
  }

  // ==================== 2008 BMW M3 (E92 — 2-Door Coupe) ====================
  if (carId === 'e92-m3') {
    const isLeft = center.x < 0;
    if (isBody) {
      if (absMinX >= 0.73 && min.z >= -0.91 && max.z <= 0.54 && max.y <= 0.86) {
        return isLeft ? 'fl' : 'fr';
      }
      return null;
    }
    if (isTrim) {
      if (absMinX >= 0.57 && min.y >= 0.14 && min.z >= -0.89 && max.z <= 0.56 && max.y <= 1.22) {
        return isLeft ? 'fl' : 'fr';
      }
      return null;
    }
    if (isInterior) {
      if (absMinX >= 0.64 && absMaxX <= 0.89 && min.y >= 0.14 && max.y <= 0.85 && min.z >= -0.86 && max.z <= 0.52) {
        return isLeft ? 'fl' : 'fr';
      }
    }
    return null;
  }

  // ==================== 2012 BMW M5 (F10 — 4-Door Sedan) ====================
  if (carId === 'f10-m5') {
    const isLeft = center.x < 0;
    if (isBody) {
      if (absMinX >= 0.76 && min.z >= -0.86 && max.z <= 0.38 && max.y <= 0.88) {
        return isLeft ? 'fl' : 'fr';
      }
      if (absMinX >= 0.75 && min.z >= 0.25 && max.z <= 1.44 && max.y <= 0.9) {
        return isLeft ? 'rl' : 'rr';
      }
      return null;
    }
    if (isTrim) {
      if (absMinX >= 0.6 && min.y >= 0.14 && max.y <= 1.28) {
        if (min.z >= -0.84 && max.z <= 0.39) return isLeft ? 'fl' : 'fr';
        if (min.z >= 0.26 && max.z <= 1.42) return isLeft ? 'rl' : 'rr';
      }
      return null;
    }
    if (isInterior) {
      if (absMinX >= 0.66 && absMaxX <= 0.91 && min.y >= 0.14 && max.y <= 0.88) {
        if (min.z >= -0.82 && max.z <= 0.36) return isLeft ? 'fl' : 'fr';
        if (min.z >= 0.28 && max.z <= 1.38) return isLeft ? 'rl' : 'rr';
      }
    }
    return null;
  }

  // ==================== 2015 BMW M3 (F80 — 4-Door Sedan, native +Z front, +X left!) ====================
  if (carId === 'f80-m3') {
    const isLeft = center.x > 0;
    if (/phong5SG1/i.test(meshName)) {
      if (absMinX >= 0.74 && min.z >= -0.38 && max.z <= 0.8 && max.y <= 0.98) {
        return isLeft ? 'fl' : 'fr';
      }
      if (absMinX >= 0.73 && min.z >= -1.4 && max.z <= -0.25 && max.y <= 1.0) {
        return isLeft ? 'rl' : 'rr';
      }
      return null;
    }
    if (/phong2SG1/i.test(meshName)) {
      // M3 aerodynamic side mirror housings & bezels only (excludes continuous roof window trim)
      if (absMinX >= 0.71 && min.y >= 0.92 && max.y <= 1.09 && min.z >= 0.25 && max.z <= 0.5) {
        return isLeft ? 'fl' : 'fr';
      }
      return null;
    }
    if (/phong7SG1/i.test(meshName)) {
      // M3 side mirror reflective glass
      if (absMinX >= 0.78) {
        return isLeft ? 'fl' : 'fr';
      }
      return null;
    }
    if (/glass/i.test(meshName)) {
      if (absMinX >= 0.58 && min.z >= -0.43 && max.z <= 0.66) {
        return isLeft ? 'fl' : 'fr';
      }
      if (absMinX >= 0.58 && min.z >= -1.43 && max.z <= -0.39) {
        return isLeft ? 'rl' : 'rr';
      }
    }
    return null;
  }

  // ==================== 2003 Audi RS6 (C5) & 2009 Audi RS6 (C6) — 4-Door Forza Sedan ====================
  if (carId === 'rs6-c5' || carId === 'rs6-c6') {
    const isLeft = center.x < 0;
    if (isBody) {
      if (absMinX >= 0.72 && min.z >= -0.96 && max.z <= 0.34 && max.y <= 0.88) {
        return isLeft ? 'fl' : 'fr';
      }
      if (absMinX >= 0.72 && min.z >= 0.16 && max.z <= 1.38 && max.y <= 0.9) {
        return isLeft ? 'rl' : 'rr';
      }
      return null;
    }
    if (isTrim) {
      if (absMinX >= 0.58 && min.y >= 0.12 && max.y <= 1.24) {
        if (min.z >= -0.94 && max.z <= 0.36) return isLeft ? 'fl' : 'fr';
        if (min.z >= 0.18 && max.z <= 1.36) return isLeft ? 'rl' : 'rr';
      }
      return null;
    }
    if (isInterior) {
      if (absMinX >= 0.65 && absMaxX <= 0.92 && min.y >= 0.14 && max.y <= 0.88) {
        if (min.z >= -0.9 && max.z <= 0.32) return isLeft ? 'fl' : 'fr';
        if (min.z >= 0.18 && max.z <= 1.32) return isLeft ? 'rl' : 'rr';
      }
    }
    return null;
  }

  // ==================== 2012 Mercedes-Benz C63 AMG Black Series (W204 Coupe — Forza) ====================
  if (carId === 'w204-c63') {
    const isLeft = center.x < 0;
    if (isBody) {
      if (absMinX >= 0.74 && min.z >= -0.82 && max.z <= 0.52 && max.y <= 0.84) {
        return isLeft ? 'fl' : 'fr';
      }
      return null;
    }
    if (isTrim) {
      if (absMinX >= 0.56 && min.y >= 0.14 && min.z >= -0.82 && max.z <= 0.54 && max.y <= 1.18) {
        return isLeft ? 'fl' : 'fr';
      }
      return null;
    }
    if (isInterior) {
      if (absMinX >= 0.62 && absMaxX <= 0.9 && min.y >= 0.14 && max.y <= 0.84 && min.z >= -0.8 && max.z <= 0.5) {
        return isLeft ? 'fl' : 'fr';
      }
    }
    return null;
  }

  return null;
}

/**
 * Slices a BufferGeometry's triangles by predicate into compact indexed sub-geometries.
 * Used for:
 *  - Cleanly separating welded E46 Coupe door panels along the factory seam,
 *  - Splitting non-indexed F90 wheel soup into 4 exact wheel corners for Air Suspension,
 *  - Splitting F90 front turn signals cleanly into Left & Right channels!
 */
export function partitionGeometryByTriangleCentroid<K extends string>(
  geometry: THREE.BufferGeometry,
  classify: (cx: number, cy: number, cz: number) => K,
): Map<K, THREE.BufferGeometry> {
  const posAttr = geometry.getAttribute('position');
  const out = new Map<K, THREE.BufferGeometry>();
  if (!posAttr) return out;

  const idxAttr = geometry.getIndex();
  const triCount = idxAttr ? Math.floor(idxAttr.count / 3) : Math.floor(posAttr.count / 3);
  const buckets = new Map<K, number[]>();

  for (let t = 0; t < triCount; t++) {
    const i0 = idxAttr ? idxAttr.getX(t * 3) : t * 3;
    const i1 = idxAttr ? idxAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = idxAttr ? idxAttr.getX(t * 3 + 2) : t * 3 + 2;

    const cx = (posAttr.getX(i0) + posAttr.getX(i1) + posAttr.getX(i2)) / 3;
    const cy = (posAttr.getY(i0) + posAttr.getY(i1) + posAttr.getY(i2)) / 3;
    const cz = (posAttr.getZ(i0) + posAttr.getZ(i1) + posAttr.getZ(i2)) / 3;

    const key = classify(cx, cy, cz);
    let list = buckets.get(key);
    if (!list) {
      list = [];
      buckets.set(key, list);
    }
    list.push(i0, i1, i2);
  }

  const attrEntries = Object.entries(geometry.attributes);
  for (const [key, indices] of buckets.entries()) {
    const remap = new Map<number, number>();
    const compactVerts: number[] = [];
    const newIndices = new Uint32Array(indices.length);

    for (let i = 0; i < indices.length; i++) {
      const oldIdx = indices[i];
      let nextIdx = remap.get(oldIdx);
      if (nextIdx === undefined) {
        nextIdx = compactVerts.length;
        remap.set(oldIdx, nextIdx);
        compactVerts.push(oldIdx);
      }
      newIndices[i] = nextIdx;
    }

    const sub = new THREE.BufferGeometry();
    for (const [attrName, attr] of attrEntries) {
      const itemSize = attr.itemSize;
      const arr = new Float32Array(compactVerts.length * itemSize);
      for (let i = 0; i < compactVerts.length; i++) {
        const oldIdx = compactVerts[i];
        const base = i * itemSize;
        if (itemSize >= 1) arr[base] = attr.getX(oldIdx);
        if (itemSize >= 2) arr[base + 1] = attr.getY(oldIdx);
        if (itemSize >= 3) arr[base + 2] = attr.getZ(oldIdx);
        if (itemSize >= 4) arr[base + 3] = attr.getW(oldIdx);
      }
      sub.setAttribute(attrName, new THREE.BufferAttribute(arr, itemSize, attr.normalized));
    }
    sub.setIndex(new THREE.BufferAttribute(newIndices, 1));
    sub.computeBoundingBox();
    sub.computeBoundingSphere();
    out.set(key, sub);
  }

  return out;
}

export type G80AttachmentRole =
  | 'unsprung'
  | 'hood'
  | 'trunk'
  | 'fl'
  | 'fr'
  | 'rl'
  | 'rr'
  | null;

export type G80OpticRole =
  | 'angel_ring'
  | 'xenon'
  | 'taillight'
  | 'signal_left'
  | 'signal_right'
  | null;

/**
 * Classifies an ancestor hierarchy path from `bmw_m3_g80_2025.glb` into its
 * mechanical articulation assembly (unsprung wheels/brakes, hood, trunk + carbon lip,
 * or 4 Sedan doors + carbon M3 mirrors).
 */
export function classifyG80Attachment(ancestorPath: string): G80AttachmentRole {
  // 4 Wheels + Brake Discs + M Calipers
  if (/(WHEEL_(LF|LR|RF|RR)|SUSP_(LF|LR|RF|RR))/i.test(ancestorPath)) {
    return 'unsprung';
  }
  // Opening Hood assembly
  if (/(^|\/)hood_\d+/i.test(ancestorPath)) {
    return 'hood';
  }
  // Opening Trunk lid + Carbon Rear Lip Spoiler (excludes static wing_a_1019 diffuser/skirts)
  if (/(^|\/)(trunk_\d+|wing_a_002_\d+)/i.test(ancestorPath)) {
    return 'trunk';
  }
  // Exclude full-chassis static door-sill rubber & dual-sided tiny logos from single-door groups
  if (/(PlasticDoorSillPassDoorRear|HarmanKardonLogoDriverDoor)/i.test(ancestorPath)) {
    return null;
  }
  // 4 Separate Factory Sedan Doors + Left/Right Carbon M3 Side Mirrors
  if (/(^|\/)(DriverDoor_\d+|melkatpidr_\d+)/i.test(ancestorPath)) {
    return 'fl';
  }
  if (/(^|\/)(PassDoor(_001)?_\d+|pidtik2_\d+)/i.test(ancestorPath)) {
    return 'fr';
  }
  if (/(^|\/)DriverRearDoor(_001)?_\d+/i.test(ancestorPath)) {
    return 'rl';
  }
  if (/(^|\/)PassRearDoor(_001)?_\d+/i.test(ancestorPath)) {
    return 'rr';
  }
  return null;
}

/**
 * Classifies 2025 BMW M3 G80 LCI headlight DRL arrows, low/high beam projectors,
 * front/mirror/rear/trunk turn signals, and rear LCI Laser taillights by ancestor path.
 */
export function classifyG80OpticPath(ancestorPath: string): G80OpticRole {
  // 2025 G80 LCI Vertical Twin-Arrow LED DRLs
  if (/M4_2024_LED_(L|R)_white/i.test(ancestorPath)) {
    return 'angel_ring';
  }
  // Low/High Beam LED Projectors
  if (/M4_2024_lowhighbeam/i.test(ancestorPath)) {
    return 'xenon';
  }
  // Front Headlight Inner Turn Signal Arrow Strips (SUB004 / SUB009)
  if (/M4_2024_headlight_L_SUB0(04|09)/i.test(ancestorPath)) {
    return 'signal_left';
  }
  if (/M4_2024_headlight_R_SUB0(04|09)/i.test(ancestorPath)) {
    return 'signal_right';
  }
  // Carbon M3 Side Mirror Sequential Turn Signals
  if (/(light_tslm|glassbump_tslm)/i.test(ancestorPath)) {
    return 'signal_left';
  }
  if (/(light_tsrm|glassbump_tsrm)/i.test(ancestorPath)) {
    return 'signal_right';
  }
  // Rear Outer & Rear Trunk-Lid Inner Turn Signals (povorotnik_ref / vnutrianka)
  if (/Light_Geo_lodA_(056|065|032|066)_r_/i.test(ancestorPath)) {
    return 'signal_right';
  }
  if (/Light_Geo_lodA_(056|065|032|066)_\d+/i.test(ancestorPath)) {
    return 'signal_left';
  }
  // Rear LCI Red 3D LED Taillights
  if (/(REARLIGHTS_0|Light_Geo_lodA_017|pizdastop_stop_glass)/i.test(ancestorPath)) {
    return 'taillight';
  }
  return null;
}

/**
 * Identifies symmetric G80 meshes (4 exterior door handles, front/rear side windows,
 * interior leather/chrome/plastic door cards) that should be split cleanly per door slot.
 */
export function isG80SplitDoorMesh(ancestorPath: string): 'handles_or_cards' | 'front_glass' | 'rear_glass' | null {
  if (/(doorhandlelf_a_paint|LeatherThirdDriverDoor|PlasticPassDoor|ChromeDriverDoor)/i.test(ancestorPath)) {
    return 'handles_or_cards';
  }
  if (/(glass_f_001_001_f_glass1|glassin_f_glassin)/i.test(ancestorPath)) {
    return 'front_glass';
  }
  if (/(glass_rear_r_glass|glassin_rear_glassin)/i.test(ancestorPath)) {
    return 'rear_glass';
  }
  return null;
}

/**
 * Builds the iconic BMW F80 M3 flat-bottomed, eyelid-cropped Corona LED halo tube
 * so F80 headlights display crisp hollow F80 Angel Eyes instead of thick blurred bezels.
 */
export function createF80CoronaRingGeometry(
  rx: number,
  ry: number,
  tubeRadius = 0.0036,
): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector3(-0.52 * rx, 0.86 * ry, 0),
    new THREE.Vector3(-0.84 * rx, 0.58 * ry, 0),
    new THREE.Vector3(-1.0 * rx, 0.08 * ry, 0),
    new THREE.Vector3(-0.92 * rx, -0.52 * ry, 0),
    new THREE.Vector3(-0.62 * rx, -0.84 * ry, 0),
    new THREE.Vector3(0, -0.86 * ry, 0),
    new THREE.Vector3(0.62 * rx, -0.84 * ry, 0),
    new THREE.Vector3(0.92 * rx, -0.52 * ry, 0),
    new THREE.Vector3(1.0 * rx, 0.08 * ry, 0),
    new THREE.Vector3(0.84 * rx, 0.58 * ry, 0),
    new THREE.Vector3(0.52 * rx, 0.86 * ry, 0),
  ];
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.45);
  return new THREE.TubeGeometry(curve, 52, tubeRadius, 10, false);
}

/**
 * Builds the 2014–2016 BMW F10 M5 LCI Adaptive LED headlight optic set (in native F10 space, -Z front):
 *  - Squared flat-bottom & flat-top twin Corona LED rings (inner + outer),
 *  - Signature F10 LCI horizontal outer light-bar wing,
 *  - Razor-thin upper LCI frosted LED eyebrow light blade (replacing the clunky 2012 orange brick!).
 */
export function createF10LciHeadlightGeometries(sideSign: -1 | 1): {
  rings: { geo: THREE.BufferGeometry; pos: [number, number, number]; yaw: number }[];
  eyebrowBlade: THREE.BufferGeometry;
  sideWing: THREE.BufferGeometry;
} {
  // Squared flat-bottom & flat-top F10 LCI Corona halo profile
  const makeF10Ring = (rx: number, ry: number, tube: number) => {
    const pts = [
      new THREE.Vector3(-0.62 * rx, 0.84 * ry, 0),
      new THREE.Vector3(-0.92 * rx, 0.56 * ry, 0),
      new THREE.Vector3(-1.0 * rx, 0.0, 0),
      new THREE.Vector3(-0.92 * rx, -0.58 * ry, 0),
      new THREE.Vector3(-0.64 * rx, -0.86 * ry, 0),
      new THREE.Vector3(0, -0.88 * ry, 0),
      new THREE.Vector3(0.64 * rx, -0.86 * ry, 0),
      new THREE.Vector3(0.92 * rx, -0.58 * ry, 0),
      new THREE.Vector3(1.0 * rx, 0.0, 0),
      new THREE.Vector3(0.92 * rx, 0.56 * ry, 0),
      new THREE.Vector3(0.62 * rx, 0.84 * ry, 0),
    ];
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.35);
    return new THREE.TubeGeometry(curve, 52, tube, 10, false);
  };

  // F10 native front glass contour Z(absX) recessed cleanly inside glassLHL/glassRHL
  const zInner = (ax: number) => -2.14 + (ax - 0.5) * 0.48 + Math.max(0, ax - 0.72) * 0.7;

  // Razor-thin sleek upper F10 LCI LED eyebrow blade sweeping smoothly across the top edge
  const browPts = [0.51, 0.58, 0.66, 0.74, 0.81].map((ax, i) => {
    const yVals = [0.558, 0.574, 0.586, 0.594, 0.584];
    return new THREE.Vector3(sideSign * ax, yVals[i], zInner(ax) + 0.015);
  });
  const eyebrowBlade = new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(browPts, false, 'centripetal', 0.5),
    36,
    0.0028,
    8,
    false,
  );

  // Iconic F10 LCI Adaptive LED horizontal side accent wing extending outward from the outer Corona ring
  const wingPts = [0.745, 0.78, 0.818].map((ax, i) => {
    const yVals = [0.534, 0.538, 0.544];
    return new THREE.Vector3(sideSign * ax, yVals[i], zInner(ax) + 0.045);
  });
  const sideWing = new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(wingPts, false, 'centripetal', 0.5),
    18,
    0.0032,
    8,
    false,
  );

  return {
    rings: [
      {
        geo: makeF10Ring(0.052, 0.045, 0.0042),
        pos: [sideSign * 0.556, 0.515, -2.09],
        yaw: -sideSign * 0.26,
      },
      {
        geo: makeF10Ring(0.059, 0.049, 0.0044),
        pos: [sideSign * 0.683, 0.528, -2.032],
        yaw: -sideSign * 0.34,
      },
    ],
    eyebrowBlade,
    sideWing,
  };
}

/**
 * Builds the iconic 2018–2020 BMW F90 M5 Icon Adaptive LED hexagonal DRLs ("Double-Hex + Grille Tail")
 * and sleek white upper LED eyebrow bar in native F90 coordinates (+Z front, +X left, xCenter = -0.0325m).
 * Supports every Angel Eyes color (Yellow CS, Ice White, Red, Blue, RGB) and all 8 RGBW effects.
 */
export function createF90IconHexDrlGeometries(
  sideSign: 1 | -1,
  xCenter = -0.0325,
): {
  innerHex: THREE.BufferGeometry;
  outerHex: THREE.BufferGeometry;
  whiteEyebrow: THREE.BufferGeometry;
} {
  // Exact aerodynamic contour of F90 EXt_GLASS seated cleanly ahead of the inner yellow bezel
  const zLens = (dx: number) =>
    2.326 - (dx - 0.45) * 0.49 - Math.max(0, dx - 0.76) * 0.68 - 0.005;
  const pt = (dx: number, y: number, zOffset = 0) =>
    new THREE.Vector3(xCenter + sideSign * dx, y, zLens(dx) + zOffset);

  // 1. Inner hexagonal corona + iconic horizontal inner tail reaching the kidney grille
  const innerCurve = new THREE.CatmullRomCurve3(
    [
      pt(0.432, 0.654), // Inner horizontal tail touching kidney grille
      pt(0.484, 0.652), // Start of downward hex bevel
      pt(0.516, 0.622), // Lower-inner hex corner
      pt(0.588, 0.62), // Flat lower hex bottom
      pt(0.624, 0.656), // Lower-outer hex corner
      pt(0.631, 0.718), // Rising center wall up to eyebrow
    ],
    false,
    'centripetal',
    0.16,
  );
  const innerHex = new THREE.TubeGeometry(innerCurve, 52, 0.0065, 10, false);

  // 2. Outer hexagonal corona loop wrapping cleanly around the outer projector
  const outerCurve = new THREE.CatmullRomCurve3(
    [
      pt(0.646, 0.724), // Top-inner corner under eyebrow
      pt(0.654, 0.658), // Center divider downward leg
      pt(0.682, 0.626), // Lower-inner outer-hex corner
      pt(0.758, 0.632), // Flat angled lower hex bottom
      pt(0.808, 0.668), // Outer-lower sharp hex bevel
      pt(0.832, 0.734), // Swept outer vertical rise up to eyebrow corner
    ],
    false,
    'centripetal',
    0.16,
  );
  const outerHex = new THREE.TubeGeometry(outerCurve, 52, 0.0066, 10, false);

  // 3. Crisp bright-white frosted upper F90 eyebrow bar across the top edge of the lamp
  const browCurve = new THREE.CatmullRomCurve3(
    [
      pt(0.442, 0.722, -0.004),
      pt(0.555, 0.746, -0.004),
      pt(0.695, 0.764, -0.004),
      pt(0.834, 0.77, -0.004),
    ],
    false,
    'centripetal',
    0.45,
  );
  const whiteEyebrow = new THREE.TubeGeometry(browCurve, 36, 0.0042, 8, false);

  return { innerHex, outerHex, whiteEyebrow };
}

export {
  SPOILER_DEFAULT_WIDTH_RATIO,
  SPOILER_MAX_WIDTH_RATIO,
  SPOILER_MIN_WIDTH_RATIO,
  SPOILER_SEAT_EMBED_M,
  buildSpoilerGeometryBundle,
  computeDynamicSpoilerPlacement,
  getSharedCarbonFiberTextures,
  type DynamicSpoilerPlacement,
  type SpoilerGeometryBundle,
} from './spoilerRigMath';
