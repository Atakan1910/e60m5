import * as THREE from 'three';
import type { BmwCarId } from '../config/bmwFleet';

export interface SignatureFrontOpticsResult {
  group: THREE.Group;
  geometries: THREE.BufferGeometry[];
  angelPartsAdded: number;
  signalPartsAdded: number;
}

interface LampBoxBounds {
  cx: number;
  cy: number;
  cz: number;
  width: number;
  height: number;
}

const SIGNATURE_DRL_CARS = new Set<BmwCarId>([
  'porsche-964',
  'porsche-993',
  'porsche-997',
  'porsche-991',
  'porsche-992',
  'gtr-r34',
  'gtr-r35',
  'supra-mk4',
  'rx7-fd',
  'w204-c63',
  'w205-c63',
  'amg-gtr',
  'g63-amg',
  'f82-m4',
  'g82-m4',
  'vw-cc',
]);

export function needsSignatureFrontOptics(carId: BmwCarId): boolean {
  return SIGNATURE_DRL_CARS.has(carId);
}

interface LampBoxBounds {
  cx: number;
  cy: number;
  cz: number;
  width: number;
  height: number;
  depth: number;
}

function getFallbackLampBounds(carId: BmwCarId, lengthMeters: number): LampBoxBounds {
  const halfLen = lengthMeters * 0.5;
  if (carId === 'g63-amg') {
    return { cx: 0.65, cy: 0.92, cz: halfLen - 0.18, width: 0.24, height: 0.24, depth: 0.08 };
  }
  if (carId === 'porsche-964') {
    return { cx: 0.64, cy: 0.67, cz: halfLen - 0.48, width: 0.2, height: 0.18, depth: 0.12 };
  }
  if (carId === 'porsche-993') {
    return { cx: 0.65, cy: 0.64, cz: halfLen - 0.45, width: 0.22, height: 0.17, depth: 0.16 };
  }
  if (carId === 'porsche-997') {
    return { cx: 0.66, cy: 0.64, cz: halfLen - 0.46, width: 0.24, height: 0.18, depth: 0.18 };
  }
  if (carId === 'porsche-991' || carId === 'porsche-992') {
    return { cx: 0.67, cy: 0.65, cz: halfLen - 0.55, width: 0.25, height: 0.16, depth: 0.22 };
  }
  if (carId === 'amg-gtr') {
    return { cx: 0.68, cy: 0.61, cz: halfLen - 0.36, width: 0.28, height: 0.14, depth: 0.24 };
  }
  if (carId === 'rx7-fd') {
    return { cx: 0.58, cy: 0.44, cz: halfLen - 0.24, width: 0.22, height: 0.09, depth: 0.12 };
  }
  return { cx: 0.66, cy: 0.65, cz: halfLen - 0.32, width: 0.28, height: 0.15, depth: 0.2 };
}

/**
 * Generates real-photo-referenced brand-signature 3D LED DRLs & Front Turn Signals
 * anchored directly to each car's measured normalized headlight coordinates (+Z front, +X left).
 */
export function buildSignatureFrontOptics(
  carId: BmwCarId,
  lengthMeters: number,
  measuredLeftBox: THREE.Box3 | null,
  angelMat: THREE.Material,
  leftSignalMat: THREE.Material,
  rightSignalMat: THREE.Material,
): SignatureFrontOpticsResult {
  const group = new THREE.Group();
  group.name = `signature_front_optics_${carId}`;
  const geometries: THREE.BufferGeometry[] = [];
  let angelPartsAdded = 0;
  let signalPartsAdded = 0;

  let bounds = getFallbackLampBounds(carId, lengthMeters);
  // Porsche 964/993/991/992 CSR2 LightA meshes bundle bumper fog lamps + turn pods together,
  // so use exact calibrated fender-lamp coordinates unless measured box is tightly scoped to the upper headlight!
  if (measuredLeftBox && !measuredLeftBox.isEmpty()) {
    const c = new THREE.Vector3();
    const sz = new THREE.Vector3();
    measuredLeftBox.getCenter(c);
    measuredLeftBox.getSize(sz);
    const minYGuard = carId.startsWith('porsche-') ? 0.58 : carId === 'rx7-fd' ? 0.34 : 0.48;
    if (
      c.x > 0.36 &&
      c.x < 0.96 &&
      c.y > minYGuard &&
      c.y < 1.22 &&
      sz.x < 0.55 &&
      sz.y < 0.45
    ) {
      // Seat DRL cleanly at the glass mid-contour (NOT max.z, which protrudes past curved outer fenders!)
      const zSeat =
        carId === 'g63-amg'
          ? measuredLeftBox.max.z + 0.004
          : carId.startsWith('porsche-')
            ? c.z + sz.z * 0.22
            : c.z + sz.z * 0.12;
      bounds = {
        cx: c.x,
        cy: c.y,
        cz: zSeat,
        width: Math.max(0.16, Math.min(0.34, sz.x)),
        height: Math.max(0.09, Math.min(0.26, sz.y)),
        depth: Math.max(0.06, Math.min(0.36, sz.z)),
      };
    }
  }

  // Compute natural wrap-around aerodynamic corner sweep angle from each car's measured headlight depth/width
  const sweepYaw =
    carId === 'g63-amg'
      ? 0.04
      : carId === 'porsche-964'
        ? 0.12
        : Math.min(0.46, Math.max(0.26, Math.atan2(bounds.depth * 0.78, Math.max(0.16, bounds.width))));

  // Build symmetrical Left (+1) and Right (-1) headlight DRL & turn signal signatures
  const makeTube = (pts: THREE.Vector3[], radius: number): THREE.BufferGeometry => {
    const curve = new THREE.CatmullRomCurve3(pts);
    const geo = new THREE.TubeGeometry(curve, 24, radius, 8, false);
    geometries.push(geo);
    return geo;
  };

  for (const side of [1, -1] as const) {
    const sigMat = side > 0 ? leftSignalMat : rightSignalMat;
    const lampGroup = new THREE.Group();
    lampGroup.position.set(side * bounds.cx, bounds.cy, bounds.cz);
    lampGroup.rotation.y = side * sweepYaw;
    // Match Porsche sloping fender headlamp inclination
    if (carId === 'porsche-993' || carId === 'porsche-997' || carId === 'porsche-991' || carId === 'porsche-992') {
      lampGroup.rotation.x = -0.36;
    } else if (carId === 'porsche-964') {
      lampGroup.rotation.x = -0.1;
    }
    group.add(lampGroup);

    if (carId === 'porsche-991' || carId === 'porsche-992' || carId === 'porsche-997') {
      // Authentic Porsche 4-Point PDLS Matrix LED Signature (4 crisp tilted pill diodes + projector ring!)
      const dotGeo = new THREE.BoxGeometry(0.022, 0.014, 0.012);
      geometries.push(dotGeo);
      const offsets: [number, number][] = [
        [-0.042, 0.034],
        [0.042, 0.034],
        [-0.042, -0.03],
        [0.042, -0.03],
      ];
      for (const [ox, oy] of offsets) {
        const dot = new THREE.Mesh(dotGeo, angelMat);
        dot.position.set(ox, oy, 0.008);
        dot.castShadow = false;
        lampGroup.add(dot);
      }
      const ringGeo = new THREE.TorusGeometry(carId === 'porsche-997' ? 0.042 : 0.024, 0.0042, 10, 32);
      geometries.push(ringGeo);
      const ring = new THREE.Mesh(ringGeo, angelMat);
      ring.position.set(0, 0.002, 0.005);
      lampGroup.add(ring);
      angelPartsAdded += 2;

      // Slim lower bumper horizontal LED amber turn signal strip tucked inside intake bar
      const sigGeo = new THREE.BoxGeometry(0.13, 0.013, 0.014);
      geometries.push(sigGeo);
      const sig = new THREE.Mesh(sigGeo, sigMat);
      sig.position.set(side * 0.01, -0.15, 0.09);
      lampGroup.add(sig);
      signalPartsAdded++;
    } else if (carId === 'porsche-964' || carId === 'porsche-993' || carId === 'g63-amg') {
      // Iconic Full-Circle Round Headlamp Halo Ring (Classic 964/993 Round & G63 W463A Multibeam LED Ring!)
      const r = carId === 'g63-amg' ? 0.088 : 0.068;
      const tube = carId === 'g63-amg' ? 0.0085 : 0.0062;
      const ringGeo = new THREE.TorusGeometry(r, tube, 14, 48);
      geometries.push(ringGeo);
      const ring = new THREE.Mesh(ringGeo, angelMat);
      ring.position.set(0, 0, 0.008);
      lampGroup.add(ring);
      angelPartsAdded += 2;

      // Authentic corner / fender-top amber turn signal pod
      const sigGeo = new THREE.BoxGeometry(
        carId === 'g63-amg' ? 0.048 : 0.11,
        carId === 'g63-amg' ? 0.026 : 0.024,
        0.024,
      );
      geometries.push(sigGeo);
      const sig = new THREE.Mesh(sigGeo, sigMat);
      if (carId === 'g63-amg') {
        // Signature G-Class fender-top indicator pod!
        sig.position.set(side * 0.04, 0.22, -0.14);
      } else {
        sig.position.set(side * 0.03, -0.16, 0.04);
      }
      lampGroup.add(sig);
      signalPartsAdded++;
    } else if (carId === 'g82-m4' || carId === 'f82-m4') {
      // Iconic BMW M4 CSL / F82 Adaptive Twin Flat-Bottomed Hexagonal / Chevron LED DRLs!
      const innerPts = [
        new THREE.Vector3(-side * 0.095, 0.034, 0.008),
        new THREE.Vector3(-side * 0.08, -0.028, 0.01),
        new THREE.Vector3(-side * 0.015, -0.03, 0.008),
        new THREE.Vector3(side * 0.002, 0.024, 0.005),
      ];
      const outerPts = [
        new THREE.Vector3(side * 0.016, 0.036, 0.005),
        new THREE.Vector3(side * 0.024, -0.028, 0.006),
        new THREE.Vector3(side * 0.095, -0.024, -0.002),
        new THREE.Vector3(side * 0.112, 0.034, -0.008),
      ];
      lampGroup.add(new THREE.Mesh(makeTube(innerPts, 0.0075), angelMat));
      lampGroup.add(new THREE.Mesh(makeTube(outerPts, 0.0075), angelMat));
      angelPartsAdded += 2;

      const sigGeo = new THREE.BoxGeometry(0.055, 0.02, 0.016);
      geometries.push(sigGeo);
      const sig = new THREE.Mesh(sigGeo, sigMat);
      sig.position.set(side * 0.125, 0.028, -0.012);
      lampGroup.add(sig);
      signalPartsAdded++;
    } else if (carId === 'w205-c63' || carId === 'amg-gtr' || carId === 'w204-c63') {
      // Iconic Mercedes-AMG Upper Torch / Eyebrow Sweeping LED DRL Signature (+ W204 bumper boomerang!)
      const browPts = [
        new THREE.Vector3(-side * 0.125, -0.012, 0.014),
        new THREE.Vector3(-side * 0.055, 0.038, 0.012),
        new THREE.Vector3(side * 0.05, 0.044, 0.004),
        new THREE.Vector3(side * 0.128, 0.026, -0.016),
      ];
      lampGroup.add(new THREE.Mesh(makeTube(browPts, 0.0085), angelMat));
      if (carId === 'w204-c63') {
        // Facelift W204 AMG lower bumper boomerang DRL bar recessed cleanly into intake bezel
        const lowerPts = [
          new THREE.Vector3(-side * 0.07, -0.22, 0.012),
          new THREE.Vector3(side * 0.05, -0.22, -0.004),
          new THREE.Vector3(side * 0.095, -0.185, -0.022),
        ];
        lampGroup.add(new THREE.Mesh(makeTube(lowerPts, 0.0082), angelMat));
      }
      angelPartsAdded += 2;

      const sigGeo = new THREE.BoxGeometry(0.08, 0.016, 0.014);
      geometries.push(sigGeo);
      const sig = new THREE.Mesh(sigGeo, sigMat);
      sig.position.set(side * 0.1, -0.01, -0.008);
      lampGroup.add(sig);
      signalPartsAdded++;
    } else if (carId === 'vw-cc') {
      // Iconic VW Passat CC Bi-Xenon Projector Halo + Sweeping Lower Chrome-Bezel DRL Strip!
      const projGeo = new THREE.TorusGeometry(0.036, 0.0055, 12, 32);
      geometries.push(projGeo);
      const outerProj = new THREE.Mesh(projGeo, angelMat);
      outerProj.position.set(side * 0.042, 0.004, 0.004);
      const innerProj = new THREE.Mesh(projGeo, angelMat);
      innerProj.position.set(-side * 0.056, -0.002, 0.01);
      const drlPts = [
        new THREE.Vector3(-side * 0.11, -0.036, 0.014),
        new THREE.Vector3(-side * 0.01, -0.038, 0.008),
        new THREE.Vector3(side * 0.095, -0.022, -0.008),
      ];
      lampGroup.add(outerProj, innerProj, new THREE.Mesh(makeTube(drlPts, 0.0068), angelMat));
      angelPartsAdded += 3;
    } else if (carId === 'gtr-r35') {
      // Iconic Nissan GT-R R35 Nismo Jagged "Lightning Bolt" LED DRL Signature!
      const boltPts = [
        new THREE.Vector3(-side * 0.09, -0.04, 0.014),
        new THREE.Vector3(-side * 0.01, -0.036, 0.008),
        new THREE.Vector3(side * 0.045, 0.01, 0.0),
        new THREE.Vector3(side * 0.11, 0.058, -0.022),
      ];
      lampGroup.add(new THREE.Mesh(makeTube(boltPts, 0.0082), angelMat));
      angelPartsAdded += 2;

      const sigGeo = new THREE.BoxGeometry(0.065, 0.018, 0.014);
      geometries.push(sigGeo);
      const sig = new THREE.Mesh(sigGeo, sigMat);
      sig.position.set(side * 0.11, -0.022, -0.015);
      lampGroup.add(sig);
      signalPartsAdded++;
    } else {
      // Iconic JDM Twin-Projector Halo Rings (Skyline R34 GT-R, Toyota Supra MK4, Mazda RX-7 FD!)
      const r1 = carId === 'rx7-fd' ? 0.034 : 0.038;
      const ringGeo = new THREE.TorusGeometry(r1, 0.0055, 12, 36);
      geometries.push(ringGeo);
      const innerHalo = new THREE.Mesh(ringGeo, angelMat);
      innerHalo.position.set(-side * 0.055, 0, 0.008);
      const outerHalo = new THREE.Mesh(ringGeo, angelMat);
      outerHalo.position.set(side * 0.05, 0.004, 0.002);
      lampGroup.add(innerHalo, outerHalo);
      angelPartsAdded += 2;

      const sigGeo = new THREE.BoxGeometry(0.068, 0.022, 0.018);
      geometries.push(sigGeo);
      const sig = new THREE.Mesh(sigGeo, sigMat);
      sig.position.set(side * 0.115, -0.008, -0.006);
      lampGroup.add(sig);
      signalPartsAdded++;
    }
  }

  return { group, geometries, angelPartsAdded, signalPartsAdded };
}
