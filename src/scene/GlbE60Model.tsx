import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { getPaintById, getWheelById } from '../config/e60Config';
import { useConfiguratorStore } from '../store/useConfiguratorStore';
import { stepEngineRpm, v10Audio } from '../audio/v10EngineAudio';
import { V10EngineBay } from './components/V10EngineBay';
import {
  classifyE60OpticComponent,
  splitGeometryByComponents,
} from './e60LciOptics';

export type MeshRole =
  | 'paint'
  | 'xenon'
  | 'taillight'
  | 'reflector_amber'
  | 'wheel'
  | 'gauge'
  | 'glass'
  | 'tire'
  | 'other';

const EXACT_PAINT_MAT_RE = /^(body|paint|car_?paint|body_paint|exterior_paint|chassis_paint|paint_main)$/i;
const XENON_MAT_RE = /(head_?light|projector|xenon)/i;
const TAIL_MAT_RE = /(tail_?light|detail_glass_red|brake_?light)/i;
const AMBER_REFLECTOR_RE = /(detail_glass_amber)/i;
const WHEEL_MAT_RE = /(outer_rim|inner_rim|rim|alloy|spoke|felge|jant)/i;
const GAUGE_MAT_RE = /(gauge_emissive|digital_gauge|dash_light)/i;
const GLASS_MAT_RE = /(glass|window|windshield|windscreen|lens|transparent)/i;
const TIRE_MAT_RE = /(tire|tyre|rubber|tread|lastik)/i;

const HOOD_NODE_RE = /(hooda|hood|bonnet|kaput)/i;
const TRUNK_NODE_RE = /(trunk|boot|bagaj|tailgate)/i;
const DOOR_FL_NODE_RE = /(door.*(fl|front_?l|left_?f|driver)|fl_?door)/i;
const DOOR_FR_NODE_RE = /(door.*(fr|front_?r|right_?f|pass)|fr_?door)/i;
const DOOR_RL_NODE_RE = /(door.*(rl|rear_?l|left_?r|back_?l)|rl_?door)/i;
const DOOR_RR_NODE_RE = /(door.*(rr|rear_?r|right_?r|back_?r)|rr_?door)/i;

const SPLITTABLE_OPTIC_MESH_RE =
  /(headlight(L|R)_(textured_reflector|detail_glass_clear)|body_(detail_glass_clear|textured_reflector)|taillight(L|R)_(detail_glass_clear|textured_reflector))/i;

export function classifyMeshRole(meshName: string, materialName: string): MeshRole {
  const mat = materialName.trim();
  const mesh = meshName.trim();

  if (AMBER_REFLECTOR_RE.test(mat)) return 'reflector_amber';
  if (TAIL_MAT_RE.test(mat)) return 'taillight';
  if (XENON_MAT_RE.test(mat)) return 'xenon';
  if (GAUGE_MAT_RE.test(mat)) return 'gauge';
  if (WHEEL_MAT_RE.test(mat)) return 'wheel';
  if (TIRE_MAT_RE.test(mat)) return 'tire';
  if (GLASS_MAT_RE.test(mat)) return 'glass';
  if (EXACT_PAINT_MAT_RE.test(mat)) return 'paint';

  if (!mat || /^material(_\d+)?$/i.test(mat)) {
    if (TAIL_MAT_RE.test(mesh)) return 'taillight';
    if (XENON_MAT_RE.test(mesh)) return 'xenon';
    if (WHEEL_MAT_RE.test(mesh)) return 'wheel';
  }

  return 'other';
}

interface GlbE60ModelProps {
  url: string;
  fileName: string;
}

export function GlbE60Model({ url, fileName }: GlbE60ModelProps) {
  const gltf = useGLTF(url);

  const paintId = useConfiguratorStore((s) => s.paintId);
  const wheelId = useConfiguratorStore((s) => s.wheelId);
  const nightMode = useConfiguratorStore((s) => s.nightMode);
  const angelEyesOn = useConfiguratorStore((s) => s.angelEyesOn);
  const angelEyesColor = useConfiguratorStore((s) => s.angelEyesColor);
  const headlightsOn = useConfiguratorStore((s) => s.headlightsOn);
  const signalMode = useConfiguratorStore((s) => s.signalMode);
  const hoodOpen = useConfiguratorStore((s) => s.hoodOpen);
  const trunkOpen = useConfiguratorStore((s) => s.trunkOpen);
  const doors = useConfiguratorStore((s) => s.doors);
  const engineRunning = useConfiguratorStore((s) => s.engineRunning);
  const revving = useConfiguratorStore((s) => s.revving);
  const setGlbReport = useConfiguratorStore((s) => s.setGlbReport);

  const paint = getPaintById(paintId);
  const wheel = getWheelById(wheelId);

  const rootRef = useRef<THREE.Group>(null);
  const rpmRef = useRef(0);
  const rpmSyncTimer = useRef(0);
  const signalClockRef = useRef(0);

  // Authentic E60 LCI emissive materials bound DIRECTLY to the real CAD-modeled headlight/taillight optics
  const opticMaterials = useMemo(() => {
    const angelRing = new THREE.MeshStandardMaterial({
      color: '#e8f4ff',
      emissive: '#e8f4ff',
      emissiveIntensity: 4.5,
      roughness: 0.12,
      metalness: 0.1,
      toneMapped: false,
    });
    const eyebrow = new THREE.MeshStandardMaterial({
      color: '#ff8a18',
      emissive: '#ff7300',
      emissiveIntensity: 2.2,
      roughness: 0.2,
      metalness: 0.1,
      toneMapped: false,
    });
    const leftSignal = new THREE.MeshStandardMaterial({
      color: '#2c1e12',
      emissive: '#ff7b00',
      emissiveIntensity: 0,
      roughness: 0.18,
      metalness: 0.15,
      toneMapped: false,
    });
    const rightSignal = new THREE.MeshStandardMaterial({
      color: '#2c1e12',
      emissive: '#ff7b00',
      emissiveIntensity: 0,
      roughness: 0.18,
      metalness: 0.15,
      toneMapped: false,
    });
    return { angelRing, eyebrow, leftSignal, rightSignal };
  }, []);

  useEffect(() => {
    return () => {
      opticMaterials.angelRing.dispose();
      opticMaterials.eyebrow.dispose();
      opticMaterials.leftSignal.dispose();
      opticMaterials.rightSignal.dispose();
    };
  }, [opticMaterials]);

  const rigged = useMemo(() => {
    const wrapper = new THREE.Group();
    const clone = gltf.scene.clone(true);
    wrapper.add(clone);

    // 1. Scale car to true E60 M5 length (~4.85m)
    const initialBox = new THREE.Box3().setFromObject(clone);
    const initialSize = new THREE.Vector3();
    initialBox.getSize(initialSize);

    const maxHorizontal = Math.max(initialSize.x, initialSize.z, 0.001);
    const scale = 4.85 / maxHorizontal;
    clone.scale.setScalar(scale);

    if (initialSize.x > initialSize.z * 1.15) {
      clone.rotation.y = Math.PI / 2;
    }

    wrapper.updateMatrixWorld(true);

    // Flip 180 deg if hood is at -Z so front is ALWAYS +Z
    const hoodProbeBox = new THREE.Box3();
    const trunkProbeBox = new THREE.Box3();
    clone.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (HOOD_NODE_RE.test(obj.name)) hoodProbeBox.expandByObject(obj);
        if (TRUNK_NODE_RE.test(obj.name)) trunkProbeBox.expandByObject(obj);
      }
    });
    if (!hoodProbeBox.isEmpty() && !trunkProbeBox.isEmpty()) {
      const hoodC = new THREE.Vector3();
      const trunkC = new THREE.Vector3();
      hoodProbeBox.getCenter(hoodC);
      trunkProbeBox.getCenter(trunkC);
      if (hoodC.z < trunkC.z) {
        clone.rotation.y += Math.PI;
        wrapper.updateMatrixWorld(true);
      }
    }

    // Center X/Z at 0 and rest tires flush on Y=0
    const normBox = new THREE.Box3().setFromObject(clone);
    const normCenter = new THREE.Vector3();
    normBox.getCenter(normCenter);
    clone.position.x -= normCenter.x;
    clone.position.z -= normCenter.z;
    clone.position.y -= normBox.min.y;
    wrapper.updateMatrixWorld(true);

    // 2. Collect meshes first (so splitting optics never mutates during traversal)
    const allMeshes: THREE.Mesh[] = [];
    clone.traverse((obj) => {
      if (obj instanceof THREE.Mesh) allMeshes.push(obj);
    });

    const paintMats: THREE.MeshPhysicalMaterial[] = [];
    const xenonMats: THREE.MeshStandardMaterial[] = [];
    const tailMats: THREE.MeshStandardMaterial[] = [];
    const wheelMats: THREE.MeshStandardMaterial[] = [];
    const gaugeMats: THREE.MeshStandardMaterial[] = [];

    const hoodMeshes: THREE.Mesh[] = [];
    const trunkMeshes: THREE.Mesh[] = [];
    const flDoorMeshes: THREE.Mesh[] = [];
    const frDoorMeshes: THREE.Mesh[] = [];
    const rlDoorMeshes: THREE.Mesh[] = [];
    const rrDoorMeshes: THREE.Mesh[] = [];

    const clonedMaterials = new Set<THREE.Material>();
    const splitGeometries: THREE.BufferGeometry[] = [];
    let angelPartsCount = 0;
    let signalPartsCount = 0;

    for (const obj of allMeshes) {
      obj.castShadow = true;
      obj.receiveShadow = true;

      const name = obj.name || '';
      if (HOOD_NODE_RE.test(name)) hoodMeshes.push(obj);
      else if (TRUNK_NODE_RE.test(name)) trunkMeshes.push(obj);
      else if (DOOR_FL_NODE_RE.test(name)) flDoorMeshes.push(obj);
      else if (DOOR_FR_NODE_RE.test(name)) frDoorMeshes.push(obj);
      else if (DOOR_RL_NODE_RE.test(name)) rlDoorMeshes.push(obj);
      else if (DOOR_RR_NODE_RE.test(name)) rrDoorMeshes.push(obj);

      // Split exact CAD-modeled E60 LCI headlight/taillight/fender meshes into true optical zones!
      if (SPLITTABLE_OPTIC_MESH_RE.test(name) && obj.parent && !Array.isArray(obj.material)) {
        const components = splitGeometryByComponents(obj.geometry);
        if (components.length > 0) {
          const parent = obj.parent;
          const origMat = obj.material;
          let replacedAny = false;

          for (const comp of components) {
            const kind = classifyE60OpticComponent(
              name,
              comp.min,
              comp.max,
              comp.size,
              comp.center,
            );
            splitGeometries.push(comp.geometry);

            let mat: THREE.Material = origMat;
            if (kind === 'angel_ring') {
              mat = opticMaterials.angelRing;
              angelPartsCount++;
              replacedAny = true;
            } else if (kind === 'eyebrow') {
              mat = opticMaterials.eyebrow;
              replacedAny = true;
            } else if (kind === 'signal_left') {
              mat = opticMaterials.leftSignal;
              signalPartsCount++;
              replacedAny = true;
            } else if (kind === 'signal_right') {
              mat = opticMaterials.rightSignal;
              signalPartsCount++;
              replacedAny = true;
            }

            const subMesh = new THREE.Mesh(comp.geometry, mat);
            subMesh.position.copy(obj.position);
            subMesh.rotation.copy(obj.rotation);
            subMesh.scale.copy(obj.scale);
            subMesh.name = `${name}_${kind}`;
            parent.add(subMesh);
          }

          if (replacedAny) {
            obj.visible = false;
            continue;
          }
        }
      }

      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const nextMats = mats.map((origMat) => {
        if (!(origMat instanceof THREE.MeshStandardMaterial)) return origMat;
        const role = classifyMeshRole(name, origMat.name || '');

        if (role === 'paint') {
          const physMat = new THREE.MeshPhysicalMaterial({
            color: origMat.color,
            map: origMat.map,
            normalMap: origMat.normalMap,
            aoMap: origMat.aoMap,
            metalness: 0.85,
            roughness: 0.16,
            clearcoat: 1.0,
            clearcoatRoughness: 0.05,
            envMapIntensity: 1.45,
          });
          clonedMaterials.add(physMat);
          paintMats.push(physMat);
          return physMat;
        }

        const mat = origMat.clone();
        clonedMaterials.add(mat);

        if (role === 'reflector_amber') {
          // Clean dark smoked Euro-spec bumper reflector (never blinks as a turn signal!)
          mat.color.set('#2b1706');
          mat.emissive.set('#000000');
          mat.emissiveIntensity = 0;
          mat.roughness = 0.28;
        } else if (role === 'xenon') {
          mat.toneMapped = false;
          xenonMats.push(mat);
        } else if (role === 'taillight') {
          mat.toneMapped = false;
          tailMats.push(mat);
        } else if (role === 'wheel') {
          wheelMats.push(mat);
        } else if (role === 'gauge') {
          mat.toneMapped = false;
          gaugeMats.push(mat);
        }
        return mat;
      });

      obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0];
    }

    // 3. True hinge pivots for Hood, Trunk, and Doors
    const buildPivot = (
      meshes: THREE.Mesh[],
      hingeFn: (box: THREE.Box3, center: THREE.Vector3) => THREE.Vector3,
    ): THREE.Group | null => {
      if (meshes.length === 0) return null;
      const box = new THREE.Box3();
      for (const m of meshes) box.expandByObject(m);
      const center = new THREE.Vector3();
      box.getCenter(center);

      const pivot = new THREE.Group();
      pivot.position.copy(hingeFn(box, center));
      wrapper.add(pivot);
      wrapper.updateMatrixWorld(true);

      for (const m of meshes) {
        pivot.attach(m);
      }
      return pivot;
    };

    const hoodPivot = buildPivot(
      hoodMeshes,
      (box, center) => new THREE.Vector3(center.x, box.max.y - 0.02, box.min.z),
    );
    const trunkPivot = buildPivot(
      trunkMeshes,
      (box, center) => new THREE.Vector3(center.x, box.max.y - 0.02, box.max.z),
    );
    const flPivot = buildPivot(
      flDoorMeshes,
      (box, center) => new THREE.Vector3(box.max.x, center.y, box.max.z),
    );
    const frPivot = buildPivot(
      frDoorMeshes,
      (box, center) => new THREE.Vector3(box.min.x, center.y, box.max.z),
    );
    const rlPivot = buildPivot(
      rlDoorMeshes,
      (box, center) => new THREE.Vector3(box.max.x, center.y, box.max.z),
    );
    const rrPivot = buildPivot(
      rrDoorMeshes,
      (box, center) => new THREE.Vector3(box.min.x, center.y, box.max.z),
    );

    const movableParts: string[] = [];
    if (hoodPivot) movableParts.push('Kaput');
    if (trunkPivot) movableParts.push('Bagaj');
    if (flPivot || frPivot || rlPivot || rrPivot) movableParts.push('Kapılar');

    return {
      wrapper,
      paintMats,
      xenonMats,
      tailMats,
      wheelMats,
      gaugeMats,
      pivots: { hoodPivot, trunkPivot, flPivot, frPivot, rlPivot, rrPivot },
      clonedMaterials,
      splitGeometries,
      report: {
        fileName,
        paintMeshes: paintMats.length,
        lightMeshes: angelPartsCount,
        signalMeshes: signalPartsCount,
        wheelMeshes: wheelMats.length,
        movableParts,
      },
    };
  }, [gltf.scene, fileName, opticMaterials]);

  useEffect(() => {
    setGlbReport(rigged.report);
    return () => {
      rigged.clonedMaterials.forEach((m) => m.dispose());
      rigged.splitGeometries.forEach((g) => g.dispose());
    };
  }, [rigged, setGlbReport]);

  // Live Clearcoat Paint Updates
  useEffect(() => {
    for (const mat of rigged.paintMats) {
      mat.color.set(paint.hex);
      mat.metalness = paint.metalness;
      mat.roughness = paint.roughness;
      mat.clearcoat = paint.clearcoat;
      mat.clearcoatRoughness = paint.clearcoatRoughness;
      mat.needsUpdate = true;
    }
  }, [paint, rigged.paintMats]);

  // Live Wheel Finish Updates
  useEffect(() => {
    for (const mat of rigged.wheelMats) {
      mat.color.set(wheel.color);
      mat.metalness = wheel.metalness;
      mat.roughness = wheel.roughness;
      mat.needsUpdate = true;
    }
  }, [wheel, rigged.wheelMats]);

  // Live Authentic E60 LCI Angel Eyes + Eyebrow + Xenon Low-Beam + Rear Celis LEDs + Interior Gauges
  useEffect(() => {
    const ringInt = angelEyesOn ? (nightMode ? 5.2 : 3.0) : 0;
    opticMaterials.angelRing.color.set(angelEyesOn ? angelEyesColor : '#252a32');
    opticMaterials.angelRing.emissive.set(angelEyesColor);
    opticMaterials.angelRing.emissiveIntensity = ringInt;

    // Iconic E60 LCI warm amber eyebrow glows cleanly inside the headlight upper light-guide
    const browOn = angelEyesOn || headlightsOn;
    opticMaterials.eyebrow.color.set(browOn ? '#ff9824' : '#322b24');
    opticMaterials.eyebrow.emissiveIntensity = browOn ? (nightMode ? 2.6 : 1.4) : 0;

    // Bi-Xenon projector low beam stays pure ice white when toggled ON
    const xenonInt = headlightsOn ? (nightMode ? 5.0 : 2.5) : 0;
    for (const mat of rigged.xenonMats) {
      mat.emissive.set('#e2f0ff');
      mat.emissiveIntensity = xenonInt;
      mat.needsUpdate = true;
    }

    const tailInt = browOn ? (nightMode ? 2.8 : 1.3) : 0.1;
    for (const mat of rigged.tailMats) {
      mat.emissive.set('#ff1224');
      mat.emissiveIntensity = tailInt;
      mat.needsUpdate = true;
    }

    const gaugeInt = nightMode || engineRunning ? 1.8 : 0.15;
    for (const mat of rigged.gaugeMats) {
      mat.emissive.set('#ff8800');
      mat.emissiveIntensity = gaugeInt;
      mat.needsUpdate = true;
    }
  }, [
    angelEyesOn,
    angelEyesColor,
    headlightsOn,
    nightMode,
    engineRunning,
    opticMaterials,
    rigged.xenonMats,
    rigged.tailMats,
    rigged.gaugeMats,
  ]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const lerpSpeed = 1 - Math.exp(-7.5 * dt);

    const { hoodPivot, trunkPivot, flPivot, frPivot, rlPivot, rrPivot } = rigged.pivots;
    if (hoodPivot) {
      hoodPivot.rotation.x = THREE.MathUtils.lerp(
        hoodPivot.rotation.x,
        hoodOpen ? -0.68 : 0,
        lerpSpeed,
      );
    }
    if (trunkPivot) {
      trunkPivot.rotation.x = THREE.MathUtils.lerp(
        trunkPivot.rotation.x,
        trunkOpen ? 0.82 : 0,
        lerpSpeed,
      );
    }
    if (flPivot) {
      flPivot.rotation.y = THREE.MathUtils.lerp(
        flPivot.rotation.y,
        doors.frontLeft ? -0.95 : 0,
        lerpSpeed,
      );
    }
    if (frPivot) {
      frPivot.rotation.y = THREE.MathUtils.lerp(
        frPivot.rotation.y,
        doors.frontRight ? 0.95 : 0,
        lerpSpeed,
      );
    }
    if (rlPivot) {
      rlPivot.rotation.y = THREE.MathUtils.lerp(
        rlPivot.rotation.y,
        doors.rearLeft ? -0.85 : 0,
        lerpSpeed,
      );
    }
    if (rrPivot) {
      rrPivot.rotation.y = THREE.MathUtils.lerp(
        rrPivot.rotation.y,
        doors.rearRight ? 0.85 : 0,
        lerpSpeed,
      );
    }

    // RPM & V10 Audio
    const nextRpm = stepEngineRpm(rpmRef.current, engineRunning, revving, dt);
    rpmRef.current = nextRpm;
    if (engineRunning) {
      v10Audio.update(nextRpm, revving);
    }

    rpmSyncTimer.current += dt;
    if (rpmSyncTimer.current >= 0.05) {
      rpmSyncTimer.current = 0;
      const storeRpm = useConfiguratorStore.getState().rpm;
      if (Math.abs(storeRpm - nextRpm) > 12) {
        useConfiguratorStore.getState().setRpm(nextRpm);
      }
    }

    if (rootRef.current) {
      if (engineRunning) {
        const t = state.clock.elapsedTime;
        const intensity = 0.001 + (nextRpm / 8250) * 0.0022;
        rootRef.current.position.y = Math.sin(t * 58) * intensity;
      } else {
        rootRef.current.position.y = THREE.MathUtils.lerp(rootRef.current.position.y, 0, lerpSpeed);
      }
    }

    // Silent E60 LCI Left / Right / Hazard Turn Signals (relay click audio disabled)
    if (signalMode !== 'off') {
      signalClockRef.current += dt;
      const blinkOn = Math.floor(signalClockRef.current * 2.6) % 2 === 0;

      const leftActive = (signalMode === 'left' || signalMode === 'hazard') && blinkOn;
      const rightActive = (signalMode === 'right' || signalMode === 'hazard') && blinkOn;

      opticMaterials.leftSignal.color.set(leftActive ? '#ff9d1a' : '#2c2218');
      opticMaterials.leftSignal.emissiveIntensity = leftActive ? 8.5 : 0;

      opticMaterials.rightSignal.color.set(rightActive ? '#ff9d1a' : '#2c2218');
      opticMaterials.rightSignal.emissiveIntensity = rightActive ? 8.5 : 0;
    } else {
      signalClockRef.current = 0;
      opticMaterials.leftSignal.color.set('#2c2218');
      opticMaterials.leftSignal.emissiveIntensity = 0;
      opticMaterials.rightSignal.color.set('#2c2218');
      opticMaterials.rightSignal.emissiveIntensity = 0;
    }
  });

  return (
    <group ref={rootRef}>
      <primitive object={rigged.wrapper} />

      {/* S85 V10 Engine Detail Beneath Open Hood */}
      {hoodOpen && rigged.pivots.hoodPivot && (
        <group scale={[0.84, 0.84, 0.84]} position={[0, -0.05, 0.08]}>
          <V10EngineBay hoodOpen={hoodOpen} engineRunning={engineRunning} />
        </group>
      )}

      {/* Real Xenon Headlight Spotlights When Low Beams Are ON */}
      {headlightsOn && (
        <>
          <spotLight
            position={[0.66, 0.72, 2.25]}
            angle={0.48}
            penumbra={0.5}
            intensity={14}
            distance={16}
            color="#e8f3ff"
          />
          <spotLight
            position={[-0.66, 0.72, 2.25]}
            angle={0.48}
            penumbra={0.5}
            intensity={14}
            distance={16}
            color="#e8f3ff"
          />
        </>
      )}
    </group>
  );
}
