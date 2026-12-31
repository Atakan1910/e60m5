import { Component, memo, Suspense, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getSeatPreset } from '../../config/e60Config';
import { liveDriveMotion, useConfiguratorStore } from '../../store/useConfiguratorStore';
import { batchRigidGroupByMaterial } from '../meshBatcher';

const DRIVER_URL = './models/redhairgirl.glb';
const STANDING_HEIGHT_M = 1.52;
const HEAD_TOP_OFFSET_Y = 0.09; // Top of head sits ~9cm above calibrated eyePosition (~1.24m world Y)
const SEAT_RECLINE_RAD = -0.14; // Subtle natural driver backrest recline
const LEG_CUT_RATIO_FROM_BOTTOM = 0.44; // Trim lower legs below seat cushion so static mesh never pokes through car floor

class DriverErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

/**
 * Returns a cloned BufferGeometry with triangles strictly below `minWorldY` (in geometry local Y) removed,
 * keeping a static unrigged character cleanly seated on the driver cushion without poking through the floor pan.
 */
function trimGeometryBelowY(src: THREE.BufferGeometry, minLocalY: number): THREE.BufferGeometry {
  const pos = src.getAttribute('position') as THREE.BufferAttribute | undefined;
  if (!pos) return src.clone();

  const cloned = src.clone();
  const idx = cloned.getIndex();
  if (idx) {
    const arr = idx.array;
    const kept: number[] = [];
    for (let i = 0; i < arr.length; i += 3) {
      const a = arr[i];
      const b = arr[i + 1];
      const c = arr[i + 2];
      if (pos.getY(a) >= minLocalY || pos.getY(b) >= minLocalY || pos.getY(c) >= minLocalY) {
        kept.push(a, b, c);
      }
    }
    cloned.setIndex(kept);
    return cloned;
  }

  // Non-indexed geometry fallback: collapse below-seat triangles to degenerate points
  const newPos = (cloned.getAttribute('position') as THREE.BufferAttribute).array as Float32Array;
  for (let i = 0; i < pos.count; i += 3) {
    if (pos.getY(i) < minLocalY && pos.getY(i + 1) < minLocalY && pos.getY(i + 2) < minLocalY) {
      const o = i * 3;
      newPos[o + 3] = newPos[o];
      newPos[o + 4] = minLocalY;
      newPos[o + 5] = newPos[o + 2];
      newPos[o + 6] = newPos[o];
      newPos[o + 7] = minLocalY;
      newPos[o + 8] = newPos[o + 2];
    }
  }
  cloned.getAttribute('position').needsUpdate = true;
  return cloned;
}

function DriverModelMesh() {
  const { scene } = useGLTF(DRIVER_URL);

  const { root, ownedGeometries } = useMemo(() => {
    const clone = scene.clone(true);
    clone.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(clone);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const scale = STANDING_HEIGHT_M / Math.max(size.y, 0.001);
    const cutLocalY = box.min.y + size.y * LEG_CUT_RATIO_FROM_BOTTOM;
    const trimmedGeos: THREE.BufferGeometry[] = [];

    clone.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const trimmed = trimGeometryBelowY(obj.geometry, cutLocalY);
        obj.geometry = trimmed;
        trimmedGeos.push(trimmed);
        // Driver sits inside the roofed cabin: disabling shadow casting on this 23MB GLB saves huge shadow-pass GPU cost!
        obj.castShadow = false;
        obj.receiveShadow = false;
      }
    });

    // Anchor top of head at local y = 0 so parent group places head right at driver seat eyeY + HEAD_TOP_OFFSET_Y
    clone.scale.setScalar(scale);
    clone.position.set(
      -center.x * scale,
      -box.max.y * scale,
      -center.z * scale,
    );
    clone.updateMatrixWorld(true);

    // Collapse multi-mesh character sub-parts by shared material to cut GPU draw calls
    const batched = batchRigidGroupByMaterial(clone);
    trimmedGeos.push(...batched.mergedGeometries);

    return { root: clone, ownedGeometries: trimmedGeos };
  }, [scene]);

  useEffect(() => {
    return () => {
      ownedGeometries.forEach((g) => g.dispose());
    };
  }, [ownedGeometries]);

  return <primitive object={root} />;
}

/**
 * Driver figure seated inside the vehicle's driver seat, frame-locked at 60 FPS to liveDriveMotion
 * (matches GlbE60Model's two-level vehicleRoot + sprung chassis hierarchy, Air Ride & corner lean!).
 * Automatically hidden when the user sits in first-person driver view so the camera is unobstructed.
 */
export const ShowroomCharacter = memo(function ShowroomCharacter() {
  const seatedSeat = useConfiguratorStore((s) => s.seatedSeat);
  const driveCameraMode = useConfiguratorStore((s) => s.driveCameraMode);
  const rootRef = useRef<THREE.Group>(null);
  const sprungRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const lastPoseRef = useRef<[number, number, number, number, number, number, number, number, number]>([
    Number.NaN,
    Number.NaN,
    Number.NaN,
    Number.NaN,
    Number.NaN,
    Number.NaN,
    Number.NaN,
    Number.NaN,
    Number.NaN,
  ]);

  const driverSeat = getSeatPreset('driver');
  const visible = seatedSeat !== 'driver' && driveCameraMode !== 'cockpit';

  useFrame((_, delta) => {
    if (!visible) return;
    const lp = lastPoseRef.current;
    const x = liveDriveMotion.x;
    const y = liveDriveMotion.y;
    const z = liveDriveMotion.z;
    const rx = liveDriveMotion.rootRotX;
    const ry = liveDriveMotion.heading;
    const rz = liveDriveMotion.rootRotZ;
    const sy = liveDriveMotion.sprungY;
    const pr = liveDriveMotion.pitchRad;
    const rr = liveDriveMotion.rollRad;

    if (
      rootRef.current &&
      (lp[0] !== x || lp[1] !== y || lp[2] !== z || lp[3] !== rx || lp[4] !== ry || lp[5] !== rz)
    ) {
      lp[0] = x;
      lp[1] = y;
      lp[2] = z;
      lp[3] = rx;
      lp[4] = ry;
      lp[5] = rz;
      rootRef.current.rotation.order = 'YXZ';
      rootRef.current.position.set(x, y, z);
      rootRef.current.rotation.set(rx, ry, rz);
    }
    if (sprungRef.current && (lp[6] !== sy || lp[7] !== pr || lp[8] !== rr)) {
      lp[6] = sy;
      lp[7] = pr;
      lp[8] = rr;
      sprungRef.current.rotation.order = 'XYZ';
      sprungRef.current.position.y = sy;
      sprungRef.current.rotation.set(pr, 0, rr);
    }
    if (bodyRef.current) {
      // Subtle organic driver body lean against lateral cornering G-force
      const targetLeanZ = THREE.MathUtils.clamp(-liveDriveMotion.lateralG * 0.045, -0.075, 0.075);
      if (Math.abs(bodyRef.current.rotation.z - targetLeanZ) > 1e-4) {
        bodyRef.current.rotation.z = THREE.MathUtils.lerp(
          bodyRef.current.rotation.z,
          targetLeanZ,
          1 - Math.exp(-8 * Math.min(delta, 0.05)),
        );
      }
    }
  }, -2);

  return (
    <group ref={rootRef} name="vehicle_driver_redhairgirl" visible={visible}>
      <group ref={sprungRef}>
        <group
          ref={bodyRef}
          position={[
            driverSeat.eyePosition[0],
            driverSeat.eyePosition[1] + HEAD_TOP_OFFSET_Y,
            driverSeat.eyePosition[2] - 0.08,
          ]}
          rotation={[SEAT_RECLINE_RAD, 0, 0]}
        >
          <DriverErrorBoundary>
            <Suspense fallback={null}>
              <DriverModelMesh />
            </Suspense>
          </DriverErrorBoundary>
        </group>
      </group>
    </group>
  );
});
