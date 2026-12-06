import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { getCarById, getCarPaintById } from '../config/bmwFleet';
import { getWheelById } from '../config/e60Config';
import { useConfiguratorStore } from '../store/useConfiguratorStore';
import { stepEngineRpm, v10Audio } from '../audio/v10EngineAudio';
import { evaluateAngelEyesEffect } from './angelEyesEffects';
import { BmwEngineBay } from './components/BmwEngineBay';
import {
  carveEngineBayBlocker,
  mergeSplitGeometries,
  splitGeometryByComponents,
  type DoorSlot,
  type OpticPartKind,
} from './e60LciOptics';
import {
  classifyBmwDoorComponent,
  classifyBmwOpticComponent,
  classifyG80Attachment,
  classifyG80OpticPath,
  createF10LciHeadlightGeometries,
  createF80CoronaRingGeometry,
  createF90IconHexDrlGeometries,
  isG80SplitDoorMesh,
  isSplittableDoorMesh,
  isSplittableOpticMesh,
  partitionGeometryByTriangleCentroid,
} from './bmwCadProfiles';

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

const EXACT_PAINT_MAT_RE =
  /^(body|body_2|paint|car_?paint|carpaint|body_paint|exterior_paint|chassis_paint|paint_main|m3phong5SG1|mat_237_41)$/i;
const XENON_MAT_RE = /(head_?light|projector|xenon)/i;
const TAIL_MAT_RE =
  /(tail_?light|detail_glass_red|brake_?light|lights_brakes|reartail|rearred|rearligh)/i;
const AMBER_REFLECTOR_RE = /(detail_glass_amber)/i;
const WHEEL_MAT_RE =
  /(outer_rim|inner_rim|m_rim_main|rim_blurred_0|rim|alloy|spoke|felge|jant|m3phong8SG1|mat_237_71)/i;
const GAUGE_MAT_RE = /(gauge_emissive|digital_gauge|dash_light)/i;
const GLASS_MAT_RE =
  /(glass|window|windshield|windscreen|lens|transparent|m3phong4SG1|m3phong6SG1|m3phong14SG1)/i;
const TIRE_MAT_RE = /(tire|tyre|rubber|tread|lastik|m3phong11SG1)/i;

const HOOD_NODE_RE = /(hooda|detach_hood|hood|bonnet|kaput)/i;
// Attach BOTH trunk lid AND the M lip/DTM wing spoiler (winga) together!
const TRUNK_NODE_RE = /(trunk|winga|detach_trunk|boot|bagaj|tailgate)/i;
const UNSPRUNG_NODE_RE =
  /^(?!.*steering_wheel).*(wheel_wheel|lod0_wheel_rim|wheel(FL|FR|BL|BR)_pivot|caliper|rotor)/i;

const F90_SOUP_WHEEL_RE =
  /^(?!.*INT_TOPLEATHER).*(EXT_Tyre|M_Rim_Main_Max|M_Rim_Secondary|M_RimBadge|M_Rim_NoTint|rimsiulver|Rim_Blurred_0|Brake_Disk|Brake_Caliper)/i;

const FL_ATTACH_RE = /(glassLF|mirrorL|door_?fl|door_?lf|front_?left_?door)/i;
const FR_ATTACH_RE = /(glassRF|mirrorR|door_?fr|door_?rf|front_?right_?door)/i;
const RL_ATTACH_RE = /(glassLM|door_?rl|door_?lr|rear_?left_?door)/i;
const RR_ATTACH_RE = /(glassRM|door_?rr|rear_?right_?door)/i;

export function classifyMeshRole(meshName: string, materialName: string): MeshRole {
  const mat = materialName.trim();
  const mesh = meshName.trim();

  if (AMBER_REFLECTOR_RE.test(mat)) return 'reflector_amber';
  if (TAIL_MAT_RE.test(mat) || /lights_brakes/i.test(mesh)) return 'taillight';
  if (XENON_MAT_RE.test(mat)) return 'xenon';
  if (GAUGE_MAT_RE.test(mat)) return 'gauge';
  // Prevent F90 interior dashboard leather (which shares Rim_Blurred material) from being classified as wheel!
  if (WHEEL_MAT_RE.test(mat) && !/int_|leather|dashboard/i.test(mesh)) return 'wheel';
  if (TIRE_MAT_RE.test(mat)) return 'tire';
  if (GLASS_MAT_RE.test(mat)) return 'glass';
  if (EXACT_PAINT_MAT_RE.test(mat)) return 'paint';

  if (!mat || /^material(_\d+)?$/i.test(mat)) {
    if (TAIL_MAT_RE.test(mesh)) return 'taillight';
    if (XENON_MAT_RE.test(mesh)) return 'xenon';
    if (WHEEL_MAT_RE.test(mesh) && !/int_|leather/i.test(mesh)) return 'wheel';
  }

  return 'other';
}

function getAncestorPath(obj: THREE.Object3D): string {
  const parts: string[] = [];
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur.name) parts.unshift(cur.name);
    cur = cur.parent;
  }
  return parts.join('/');
}

function TrunkCompartment({ trunkOpen, scale = 1 }: { trunkOpen: boolean; scale?: number }) {
  if (!trunkOpen) return null;
  return (
    <group position={[0, 0.66 * scale, -1.94 * scale]} scale={scale}>
      {/* Recessed Matte Charcoal Carpeted Trunk Floor (Zero protrusion outside curved rear) */}
      <mesh position={[0, -0.04, 0.03]}>
        <boxGeometry args={[0.88, 0.025, 0.42]} />
        <meshStandardMaterial color="#101318" roughness={0.98} metalness={0.02} />
      </mesh>
      {/* Trunk Floor Carpet Lift Handle */}
      <mesh position={[0, -0.024, -0.04]}>
        <boxGeometry args={[0.13, 0.008, 0.036]} />
        <meshStandardMaterial color="#252b35" roughness={0.7} metalness={0.2} />
      </mesh>
      {/* Subtle Warm Trunk Courtesy Lamp */}
      <pointLight position={[0, 0.24, 0.02]} intensity={0.42} distance={1.5} color="#ffe8cc" />
    </group>
  );
}

interface GlbE60ModelProps {
  url: string;
  fileName: string;
}

export function GlbE60Model({ url, fileName }: GlbE60ModelProps) {
  const gltf = useGLTF(url);

  const activeCarId = useConfiguratorStore((s) => s.activeCarId);
  const paintId = useConfiguratorStore((s) => s.paintId);
  const wheelId = useConfiguratorStore((s) => s.wheelId);
  const nightMode = useConfiguratorStore((s) => s.nightMode);
  const rideHeightMm = useConfiguratorStore((s) => s.rideHeightMm);
  const angelEyesOn = useConfiguratorStore((s) => s.angelEyesOn);
  const angelEyesColor = useConfiguratorStore((s) => s.angelEyesColor);
  const angelEyesEffect = useConfiguratorStore((s) => s.angelEyesEffect);
  const angelEyesEffectNonce = useConfiguratorStore((s) => s.angelEyesEffectNonce);
  const headlightsOn = useConfiguratorStore((s) => s.headlightsOn);
  const signalMode = useConfiguratorStore((s) => s.signalMode);
  const hoodOpen = useConfiguratorStore((s) => s.hoodOpen);
  const trunkOpen = useConfiguratorStore((s) => s.trunkOpen);
  const doors = useConfiguratorStore((s) => s.doors);
  const engineRunning = useConfiguratorStore((s) => s.engineRunning);
  const revving = useConfiguratorStore((s) => s.revving);
  const setGlbReport = useConfiguratorStore((s) => s.setGlbReport);

  const car = getCarById(activeCarId);
  const paint = getCarPaintById(car, paintId);
  const wheel = getWheelById(wheelId);

  const sprungRef = useRef<THREE.Group>(null);
  const rpmRef = useRef(0);
  const rpmSyncTimer = useRef(0);
  const signalClockRef = useRef(0);
  const signalWasActiveRef = useRef(false);
  const effectClockRef = useRef(0);
  const effectBaseColorRef = useRef(new THREE.Color('#e8f4ff'));
  const effectOutColorRef = useRef(new THREE.Color('#e8f4ff'));

  const opticMaterials = useMemo(() => {
    const angelRing = new THREE.MeshStandardMaterial({
      color: '#e8f4ff',
      emissive: '#e8f4ff',
      emissiveIntensity: 4.5,
      roughness: 0.12,
      metalness: 0.1,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    const eyebrow = new THREE.MeshStandardMaterial({
      color: '#ff8a18',
      emissive: '#ff7300',
      emissiveIntensity: 2.2,
      roughness: 0.2,
      metalness: 0.1,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    const leftSignal = new THREE.MeshStandardMaterial({
      color: '#2c1e12',
      emissive: '#ff7b00',
      emissiveIntensity: 0,
      roughness: 0.18,
      metalness: 0.15,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    const rightSignal = new THREE.MeshStandardMaterial({
      color: '#2c1e12',
      emissive: '#ff7b00',
      emissiveIntensity: 0,
      roughness: 0.18,
      metalness: 0.15,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    const whiteEyebrow = new THREE.MeshStandardMaterial({
      color: '#eef6ff',
      emissive: '#e6f2ff',
      emissiveIntensity: 3.0,
      roughness: 0.16,
      metalness: 0.1,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    return { angelRing, eyebrow, leftSignal, rightSignal, whiteEyebrow };
  }, []);

  useEffect(() => {
    return () => {
      opticMaterials.angelRing.dispose();
      opticMaterials.eyebrow.dispose();
      opticMaterials.leftSignal.dispose();
      opticMaterials.rightSignal.dispose();
      opticMaterials.whiteEyebrow.dispose();
    };
  }, [opticMaterials]);

  const rigged = useMemo(() => {
    const sprungWrapper = new THREE.Group();
    const unsprungWrapper = new THREE.Group();
    const clone = gltf.scene.clone(true);
    sprungWrapper.add(clone);

    // Strip corrupted zero-width stray outlier meshes BEFORE measuring chassis bounding box
    // (e.g. F90's gauge_emissive_001 has a stray vertex at z=-8.34m that shrinks & shifts the car!)
    if (car.id === 'f90-m5') {
      const outliers: THREE.Object3D[] = [];
      clone.traverse((obj) => {
        if (obj instanceof THREE.Mesh && /gauge_emissive_001/i.test(obj.name)) {
          outliers.push(obj);
        }
      });
      for (const outlier of outliers) {
        outlier.parent?.remove(outlier);
      }
    }

    // 1. Scale car to true active BMW chassis length (e.g. 4.35m E30 .. 4.96m F90)
    const initialBox = new THREE.Box3().setFromObject(clone);
    const initialSize = new THREE.Vector3();
    initialBox.getSize(initialSize);

    const maxHorizontal = Math.max(initialSize.x, initialSize.z, 0.001);
    const scale = car.lengthMeters / maxHorizontal;
    clone.scale.setScalar(scale);

    if (initialSize.x > initialSize.z * 1.15) {
      clone.rotation.y = Math.PI / 2;
    }

    sprungWrapper.updateMatrixWorld(true);

    // Ensure front (hood / headlights) is ALWAYS +Z
    const frontProbeBox = new THREE.Box3();
    const rearProbeBox = new THREE.Box3();
    clone.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const probeKey = car.id === 'g80-m3' ? getAncestorPath(obj) : obj.name;
        if (HOOD_NODE_RE.test(probeKey) || /(headlight|LightEmissiveA|blinkerfront|bumper_front|M4_2024_LED)/i.test(probeKey)) {
          frontProbeBox.expandByObject(obj);
        }
        if (TRUNK_NODE_RE.test(probeKey) || /(taillight|reartail|rearred|bumper_back|REARLIGHTS)/i.test(probeKey)) {
          rearProbeBox.expandByObject(obj);
        }
      }
    });
    if (!frontProbeBox.isEmpty() && !rearProbeBox.isEmpty()) {
      const frontC = new THREE.Vector3();
      const rearC = new THREE.Vector3();
      frontProbeBox.getCenter(frontC);
      rearProbeBox.getCenter(rearC);
      if (frontC.z < rearC.z) {
        clone.rotation.y += Math.PI;
        sprungWrapper.updateMatrixWorld(true);
      }
    }

    // Center X/Z at 0 and ground tires flush at Y=0
    const normBox = new THREE.Box3().setFromObject(clone);
    const normCenter = new THREE.Vector3();
    normBox.getCenter(normCenter);
    clone.position.x -= normCenter.x;
    clone.position.z -= normCenter.z;
    clone.position.y -= normBox.min.y;
    sprungWrapper.updateMatrixWorld(true);

    // 2. Snapshot all initial meshes before splitting
    const allMeshes: THREE.Mesh[] = [];
    clone.traverse((obj) => {
      if (obj instanceof THREE.Mesh) allMeshes.push(obj);
    });

    const paintMats: THREE.MeshPhysicalMaterial[] = [];
    const xenonMats: THREE.MeshStandardMaterial[] = [];
    const texturedAngelMats: THREE.MeshStandardMaterial[] = [];
    const tailMats: THREE.MeshStandardMaterial[] = [];
    const wheelMats: THREE.MeshStandardMaterial[] = [];
    const gaugeMats: THREE.MeshStandardMaterial[] = [];

    const hoodMeshes: THREE.Mesh[] = [];
    const trunkMeshes: THREE.Mesh[] = [];
    const unsprungMeshes: THREE.Mesh[] = [];

    const doorMeshes: Record<Exclude<DoorSlot, null>, THREE.Mesh[]> = {
      fl: [],
      fr: [],
      rl: [],
      rr: [],
    };
    // Track exterior painted door skin separately so wing mirrors never distort door hinge axes
    const doorSkinMeshes: Record<Exclude<DoorSlot, null>, THREE.Mesh[]> = {
      fl: [],
      fr: [],
      rl: [],
      rr: [],
    };

    const clonedMaterials = new Set<THREE.Material>();
    const splitGeometries: THREE.BufferGeometry[] = [];
    let angelPartsCount = 0;
    let signalPartsCount = 0;

    const upgradeMaterial = (
      meshName: string,
      origMat: THREE.Material,
      forceDoubleSide = false,
    ): THREE.Material => {
      if (!(origMat instanceof THREE.MeshStandardMaterial)) return origMat;
      const role = classifyMeshRole(meshName, origMat.name || '');

      if (role === 'paint') {
        const physMat = new THREE.MeshPhysicalMaterial({
          color: origMat.color,
          // F90's Carpaint carries a dark baked baseColorTexture that multiplies paint to black
          map: car.id === 'f90-m5' ? null : origMat.map,
          normalMap: origMat.normalMap,
          aoMap: origMat.aoMap,
          metalness: 0.85,
          roughness: 0.16,
          clearcoat: 1.0,
          clearcoatRoughness: 0.05,
          envMapIntensity: 1.45,
          side: forceDoubleSide ? THREE.DoubleSide : origMat.side,
        });
        clonedMaterials.add(physMat);
        paintMats.push(physMat);
        return physMat;
      }

      const mat = origMat.clone();
      if (forceDoubleSide) mat.side = THREE.DoubleSide;
      clonedMaterials.add(mat);

      if (role === 'reflector_amber') {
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
    };

    for (const obj of allMeshes) {
      const name = obj.name || '';
      const ancestorPath = car.id === 'g80-m3' ? getAncestorPath(obj) : name;
      const isExteriorShadowCaster =
        car.id === 'g80-m3'
          ? /(paint_|carbon|WHEEL_|g_Tyre|bumper|wing_a)/i.test(ancestorPath)
          : !/(cockpit_interior|glass|headlight|taillight|gauge)/i.test(name);
      obj.castShadow = isExteriorShadowCaster;
      obj.receiveShadow = isExteriorShadowCaster;

      // Special Case G80: 2025 BMW M3 G80 LCI (Assetto Corsa CAD with full built-in S58 engine,
      // 4 factory doors, carbon M3 mirrors, LCI vertical arrow DRLs, sequential mirror & rear signals)
      if (car.id === 'g80-m3') {
        const g80SplitKind = isG80SplitDoorMesh(ancestorPath);
        if (g80SplitKind && obj.parent && !Array.isArray(obj.material)) {
          const mat = upgradeMaterial(name, obj.material, true);
          if (g80SplitKind === 'front_glass' || g80SplitKind === 'rear_glass') {
            if (mat instanceof THREE.MeshStandardMaterial) {
              mat.transparent = true;
              mat.opacity = 0.34;
              mat.roughness = 0.08;
              mat.metalness = 0.15;
              mat.depthWrite = false;
            }
          }
          const parts = partitionGeometryByTriangleCentroid(obj.geometry, (cx, _cy, cz) => {
            if (g80SplitKind === 'front_glass') return cx >= 0 ? 'fl' : 'fr';
            if (g80SplitKind === 'rear_glass') {
              // Preserve center rear windshield (|x| < 0.60, z < -1.15) on static chassis
              return Math.abs(cx) >= 0.6 && cz >= -1.36 ? (cx >= 0 ? 'rl' : 'rr') : 'static';
            }
            // Door handles & interior door cards (native +Z front, +X left)
            if (cz >= -0.25) return cx >= 0 ? 'fl' : 'fr';
            return cx >= 0 ? 'rl' : 'rr';
          });
          for (const [slotKey, pGeo] of parts.entries()) {
            splitGeometries.push(pGeo);
            const sub = new THREE.Mesh(pGeo, mat);
            sub.position.copy(obj.position);
            sub.rotation.copy(obj.rotation);
            sub.scale.copy(obj.scale);
            sub.castShadow = false;
            sub.receiveShadow = false;
            sub.name = `${name}_g80_${slotKey}`;
            obj.parent.add(sub);
            if (slotKey === 'fl' || slotKey === 'fr' || slotKey === 'rl' || slotKey === 'rr') {
              doorMeshes[slotKey].push(sub);
            }
          }
          obj.visible = false;
          continue;
        }

        // Upgrade G80 optics (keep going to attachment bucketing so mirror & trunk signals move!)
        const opticRole = classifyG80OpticPath(ancestorPath);
        if (opticRole === 'angel_ring') {
          obj.material = opticMaterials.angelRing;
          obj.castShadow = false;
          angelPartsCount++;
        } else if (opticRole === 'signal_left') {
          obj.material = opticMaterials.leftSignal;
          obj.castShadow = false;
          signalPartsCount++;
        } else if (opticRole === 'signal_right') {
          obj.material = opticMaterials.rightSignal;
          obj.castShadow = false;
          signalPartsCount++;
        } else if (opticRole === 'xenon' && !Array.isArray(obj.material) && obj.material instanceof THREE.MeshStandardMaterial) {
          const mat = obj.material.clone();
          mat.toneMapped = false;
          clonedMaterials.add(mat);
          xenonMats.push(mat);
          obj.material = mat;
        } else if (opticRole === 'taillight' && !Array.isArray(obj.material) && obj.material instanceof THREE.MeshStandardMaterial) {
          const mat = obj.material.clone();
          mat.color.set('#3a060a');
          mat.toneMapped = false;
          clonedMaterials.add(mat);
          tailMats.push(mat);
          obj.material = mat;
        } else {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          const nextMats = mats.map((m) => {
            const up = upgradeMaterial(name, m, true);
            if (up instanceof THREE.MeshStandardMaterial) {
              // Polish Assetto Corsa headlight outer lens so LCI DRLs shine crystal-clear through glass
              if (/glass_hl/i.test(ancestorPath)) {
                up.color.set('#d8e6f5');
                up.map = null;
                up.transparent = true;
                up.opacity = 0.2;
                up.roughness = 0.05;
                up.metalness = 0.1;
                up.depthWrite = false;
              } else if (/(glass_windn|glassin_wind)/i.test(ancestorPath)) {
                up.transparent = true;
                up.opacity = 0.3;
                up.roughness = 0.06;
                up.metalness = 0.15;
                up.depthWrite = false;
              } else if (/(carbonroof|ext_carbon)/i.test(ancestorPath)) {
                up.roughness = 0.22;
                up.metalness = 0.35;
              } else if (/(MetalBlackEngineBay|PlasticEngineS58)/i.test(ancestorPath)) {
                // Restore OEM BMW satin-charcoal engine bay plastics & firewall contrast
                up.color.set('#343a44');
                up.roughness = 0.58;
                up.metalness = 0.12;
              } else if (/ChromeEngineS58/i.test(ancestorPath)) {
                // Brushed aluminum S58 V-strut tower brace & hardware
                up.color.set('#cfd6e0');
                up.roughness = 0.28;
                up.metalness = 0.78;
              }
            }
            return up;
          });
          obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0];
        }

        const attach = classifyG80Attachment(ancestorPath);
        if (attach === 'unsprung') {
          unsprungMeshes.push(obj);
        } else if (attach === 'hood') {
          hoodMeshes.push(obj);
        } else if (attach === 'trunk') {
          trunkMeshes.push(obj);
        } else if (attach === 'fl' || attach === 'fr' || attach === 'rl' || attach === 'rr') {
          doorMeshes[attach].push(obj);
          if (/paint_doors(fdriver|fpass|rdriverrear|r_)/i.test(ancestorPath)) {
            doorSkinMeshes[attach].push(obj);
          }
        }
        continue;
      }

      // Carve out Forza engine-bay sealing plate with generation-calibrated depth
      if (/lod0_body_(frame|black)__/i.test(name)) {
        const carveBounds =
          car.id === 'e30-m3' || car.id === 'e36-m3' || car.id === 'e46-m3' || car.id === 'e39-m5'
            ? { maxAbsX: 0.66, minY: 0.34, minZ: -2.25, maxZ: -0.96 }
            : car.id === 'e92-m3' || car.id === 'f10-m5'
              ? { maxAbsX: 0.7, minY: 0.44, minZ: -2.25, maxZ: -0.98 }
              : undefined;
        const carved = carveEngineBayBlocker(obj.geometry, carveBounds);
        if (carved.removedTriangles > 0) {
          splitGeometries.push(carved.geometry);
          obj.geometry = carved.geometry;
        }
      }

      // Special Case A: F90 non-indexed wheel soup -> split cleanly into 4 wheel corners for Air Suspension!
      if (car.id === 'f90-m5' && F90_SOUP_WHEEL_RE.test(name) && obj.parent && !Array.isArray(obj.material)) {
        const mat = upgradeMaterial(name, obj.material, false);
        const parts = partitionGeometryByTriangleCentroid(obj.geometry, (cx, _cy, cz) => {
          return `${cz >= 0 ? 'f' : 'r'}${cx >= 0 ? 'l' : 'r'}`;
        });
        for (const [qKey, qGeo] of parts.entries()) {
          splitGeometries.push(qGeo);
          const sub = new THREE.Mesh(qGeo, mat);
          sub.position.copy(obj.position);
          sub.rotation.copy(obj.rotation);
          sub.scale.copy(obj.scale);
          sub.castShadow = true;
          sub.receiveShadow = true;
          sub.name = `${name}_wheel_${qKey}`;
          obj.parent.add(sub);
          unsprungMeshes.push(sub);
        }
        obj.visible = false;
        continue;
      }

      // Special Case B: F90 M5 Icon Adaptive LED Hexagonal DRLs ("Double-Hex + Grille Tail") + White Upper Eyebrow!
      // Works in EVERY color (Yellow, White, Red, Blue, Green, RGB) & all 8 Angel Eyes effects!
      if (car.id === 'f90-m5' && /LightEmissiveA/i.test(name) && !Array.isArray(obj.material)) {
        const smokedHousing = new THREE.MeshStandardMaterial({
          color: '#10141c',
          roughness: 0.28,
          metalness: 0.45,
        });
        clonedMaterials.add(smokedHousing);
        obj.material = smokedHousing;
        obj.castShadow = false;

        for (const sideSign of [1, -1] as const) {
          const hex = createF90IconHexDrlGeometries(sideSign);
          splitGeometries.push(hex.innerHex, hex.outerHex, hex.whiteEyebrow);
          const tag = sideSign > 0 ? 'L' : 'R';

          const innerMesh = new THREE.Mesh(hex.innerHex, opticMaterials.angelRing);
          innerMesh.name = `f90_icon_innerHex_${tag}`;
          innerMesh.castShadow = false;
          obj.add(innerMesh);

          const outerMesh = new THREE.Mesh(hex.outerHex, opticMaterials.angelRing);
          outerMesh.name = `f90_icon_outerHex_${tag}`;
          outerMesh.castShadow = false;
          obj.add(outerMesh);

          const browMesh = new THREE.Mesh(hex.whiteEyebrow, opticMaterials.whiteEyebrow);
          browMesh.name = `f90_icon_eyebrow_${tag}`;
          browMesh.castShadow = false;
          obj.add(browMesh);

          angelPartsCount += 2;
        }
        continue;
      }
      // Keep F90 front headlight lens crystal-clear (removing muddy baked pre-LCI texture tint on tex:15)
      if (car.id === 'f90-m5' && /EXt_GLASS/i.test(name) && obj.parent && !Array.isArray(obj.material)) {
        const bodyGlassMat = upgradeMaterial(name, obj.material, false);
        const clearLensMat = new THREE.MeshStandardMaterial({
          color: '#dce8f5',
          transparent: true,
          opacity: 0.16,
          roughness: 0.04,
          metalness: 0.12,
          depthWrite: false,
        });
        clonedMaterials.add(clearLensMat);

        const parts = partitionGeometryByTriangleCentroid(obj.geometry, (cx, cy, cz) =>
          cz > 1.85 && cy > 0.56 && cy < 0.82 && Math.abs(cx + 0.0325) > 0.36
            ? 'headlight_cover'
            : 'body_glass',
        );
        for (const [key, g] of parts.entries()) {
          splitGeometries.push(g);
          const sub = new THREE.Mesh(g, key === 'headlight_cover' ? clearLensMat : bodyGlassMat);
          sub.position.copy(obj.position);
          sub.rotation.copy(obj.rotation);
          sub.scale.copy(obj.scale);
          sub.castShadow = false;
          sub.receiveShadow = false;
          sub.name = `${name}_${key}`;
          obj.parent.add(sub);
        }
        obj.visible = false;
        continue;
      }
      if (car.id === 'f90-m5' && /blinkerfront/i.test(name) && obj.parent) {
        const parts = partitionGeometryByTriangleCentroid(obj.geometry, (cx) =>
          cx >= 0 ? 'signal_left' : 'signal_right',
        );
        for (const [sideKey, sGeo] of parts.entries()) {
          splitGeometries.push(sGeo);
          const sub = new THREE.Mesh(
            sGeo,
            sideKey === 'signal_left' ? opticMaterials.leftSignal : opticMaterials.rightSignal,
          );
          sub.position.copy(obj.position);
          sub.rotation.copy(obj.rotation);
          sub.scale.copy(obj.scale);
          sub.castShadow = false;
          sub.name = `${name}_${sideKey}`;
          obj.parent.add(sub);
          signalPartsCount++;
        }
        obj.visible = false;
        continue;
      }

      // Special Case C: F80 Position Lights -> keep ONLY rear red taillights (cz < 0);
      // discard the blurry 31cm front glow quads so real hollow Corona rings in chassis_details shine crisply!
      if (car.id === 'f80-m3' && /lights_position/i.test(name) && obj.parent && !Array.isArray(obj.material)) {
        const tailMat = upgradeMaterial(name, obj.material, false);
        if (tailMat instanceof THREE.MeshStandardMaterial) {
          tailMat.toneMapped = false;
          tailMats.push(tailMat);
        }
        const parts = partitionGeometryByTriangleCentroid(obj.geometry, (_cx, _cy, cz) =>
          cz < 0 ? 'rear_tail' : 'drop_front_blob',
        );
        const rearGeo = parts.get('rear_tail');
        if (rearGeo) {
          splitGeometries.push(rearGeo);
          const sub = new THREE.Mesh(rearGeo, tailMat);
          sub.position.copy(obj.position);
          sub.rotation.copy(obj.rotation);
          sub.scale.copy(obj.scale);
          sub.castShadow = false;
          sub.name = `${name}_rear_tail`;
          obj.parent.add(sub);
        }
        const dropped = parts.get('drop_front_blob');
        if (dropped) dropped.dispose();
        obj.visible = false;
        continue;
      }

      // Fit 4 iconic BMW F80 M3 flat-bottom Corona LED rings cleanly behind F80's crystal-clear headlight lens!
      if (car.id === 'f80-m3' && /glasses_chassis_glassglasses_m3:?phong14SG1/i.test(name) && !Array.isArray(obj.material)) {
        const outerGeo = createF80CoronaRingGeometry(0.055, 0.046, 0.0036);
        const innerGeo = createF80CoronaRingGeometry(0.048, 0.041, 0.0034);
        splitGeometries.push(outerGeo, innerGeo);

        const f80Specs: {
          geo: THREE.BufferGeometry;
          pos: [number, number, number];
          yaw: number;
          tag: string;
        }[] = [
          { geo: outerGeo, pos: [0.685, 0.635, 1.89], yaw: -0.092, tag: 'LO' },
          { geo: innerGeo, pos: [0.559, 0.619, 1.971], yaw: -0.022, tag: 'LI' },
          { geo: outerGeo, pos: [-0.685, 0.635, 1.89], yaw: 0.092, tag: 'RO' },
          { geo: innerGeo, pos: [-0.559, 0.619, 1.971], yaw: 0.022, tag: 'RI' },
        ];
        for (const spec of f80Specs) {
          const ringMesh = new THREE.Mesh(spec.geo, opticMaterials.angelRing);
          ringMesh.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
          ringMesh.rotation.y = spec.yaw;
          ringMesh.castShadow = false;
          ringMesh.receiveShadow = false;
          ringMesh.name = `f80_corona_ring_${spec.tag}`;
          obj.add(ringMesh);
          angelPartsCount++;
        }

        const glassMat = upgradeMaterial(name, obj.material, false);
        if (glassMat instanceof THREE.MeshStandardMaterial) {
          glassMat.color.set('#dce8f4');
          glassMat.transparent = true;
          glassMat.opacity = 0.16;
          glassMat.roughness = 0.05;
          glassMat.depthWrite = false;
        }
        obj.material = glassMat;
        continue;
      }

      // E36 M3 (1997): Forza E36 models solid round halogen glass lenses (zero factory rings);
      // fit 4 millimeter-calibrated recessed hollow 3D Angel Eyes rings right inside E36's clear glass covers!
      if (car.id === 'e36-m3' && /lod0_glass(L|R)HL_glass__glass_0/i.test(name) && obj.parent) {
        const isLeft = /glassLHL/i.test(name);
        const sideSign = isLeft ? -1 : 1;
        const ringGeo = new THREE.TorusGeometry(0.052, 0.0044, 14, 48);
        splitGeometries.push(ringGeo);

        // Exact native E36 projector centers recessed between projector glass dome & outer glassLHL cover
        const ringSpecs: [number, number, number][] = [
          [sideSign * 0.576, 0.406, -1.997], // Outer low-beam halo
          [sideSign * 0.413, 0.406, -2.033], // Inner high-beam halo
        ];
        for (let ri = 0; ri < ringSpecs.length; ri++) {
          const [rx, ry, rz] = ringSpecs[ri];
          const ringMesh = new THREE.Mesh(ringGeo, opticMaterials.angelRing);
          ringMesh.position.set(rx, ry, rz);
          // Match exact E36 swept front nose angle (~12 deg)
          ringMesh.rotation.y = sideSign * -0.21;
          ringMesh.castShadow = false;
          ringMesh.receiveShadow = false;
          ringMesh.name = `e36_angel_ring_${isLeft ? 'L' : 'R'}_${ri}`;
          // Attach directly to the glassLHL/glassRHL mesh so it inherits exact native node transform!
          obj.add(ringMesh);
          angelPartsCount++;
        }

        // Keep E36 outer headlight glass cover crisp & transparent so the 4 recessed rings pop cleanly
        if (!Array.isArray(obj.material)) {
          const lensMat = upgradeMaterial(name, obj.material, false);
          if (lensMat instanceof THREE.MeshStandardMaterial) {
            lensMat.transparent = true;
            lensMat.opacity = 0.2;
            lensMat.roughness = 0.05;
            lensMat.depthWrite = false;
          }
          obj.material = lensMat;
          continue;
        }
      }

      // F10 M5 LCI (2014–2016) Adaptive LED Headlights:
      // Fit 4 squared flat-bottom/flat-top F10 LCI Corona LED halos + horizontal side wing + sleek thin upper LCI blade!
      if (car.id === 'f10-m5' && /lod0_glass(L|R)HL_glass__glass_0/i.test(name)) {
        const isLeft = /glassLHL/i.test(name);
        const sideSign: -1 | 1 = isLeft ? -1 : 1;
        const f10Lci = createF10LciHeadlightGeometries(sideSign);
        const tag = isLeft ? 'L' : 'R';

        f10Lci.rings.forEach((r, idx) => {
          splitGeometries.push(r.geo);
          const ringMesh = new THREE.Mesh(r.geo, opticMaterials.angelRing);
          ringMesh.position.set(r.pos[0], r.pos[1], r.pos[2]);
          ringMesh.rotation.y = r.yaw;
          ringMesh.castShadow = false;
          ringMesh.receiveShadow = false;
          ringMesh.name = `f10_lci_corona_${tag}_${idx}`;
          obj.add(ringMesh);
          angelPartsCount++;
        });

        splitGeometries.push(f10Lci.eyebrowBlade, f10Lci.sideWing);
        const browMesh = new THREE.Mesh(f10Lci.eyebrowBlade, opticMaterials.angelRing);
        browMesh.name = `f10_lci_brow_${tag}`;
        browMesh.castShadow = false;
        obj.add(browMesh);

        const wingMesh = new THREE.Mesh(f10Lci.sideWing, opticMaterials.angelRing);
        wingMesh.name = `f10_lci_wing_${tag}`;
        wingMesh.castShadow = false;
        obj.add(wingMesh);

        if (!Array.isArray(obj.material)) {
          const lensMat = upgradeMaterial(name, obj.material, false);
          if (lensMat instanceof THREE.MeshStandardMaterial) {
            lensMat.transparent = true;
            lensMat.opacity = 0.16;
            lensMat.roughness = 0.04;
            lensMat.depthWrite = false;
          }
          obj.material = lensMat;
          continue;
        }
      }
      // Smoke F10 inner headlight plastic2 bezel to sleek M Shadowline dark metallic so LCI rings pop cleanly
      if (car.id === 'f10-m5' && /headlight(L|R)_plastic2/i.test(name) && !Array.isArray(obj.material)) {
        const bezelMat = upgradeMaterial(name, obj.material, false);
        if (bezelMat instanceof THREE.MeshStandardMaterial) {
          bezelMat.color.set('#181d26');
          bezelMat.roughness = 0.34;
          bezelMat.metalness = 0.45;
        }
        obj.material = bezelMat;
        continue;
      }

      // Special Case D: E46 Coupe welded door skins -> cleanly slice door panels along factory seam!
      if (car.id === 'e46-m3' && /lod0_body_body__/i.test(name) && obj.parent && !Array.isArray(obj.material)) {
        const mainMat = upgradeMaterial(name, obj.material, false);
        const doorMat = upgradeMaterial(name, obj.material, true);
        const parts = partitionGeometryByTriangleCentroid(obj.geometry, (cx, cy, cz) => {
          // Calibrated to exact Forza door-jamb bounds (y above 0.11 rocker skirt, z in [-0.798, 0.498])
          if (Math.abs(cx) >= 0.74 && cy >= 0.11 && cy <= 0.695 && cz >= -0.798 && cz <= 0.498) {
            return cx < 0 ? 'fl' : 'fr';
          }
          return 'static';
        });
        for (const [slotKey, pGeo] of parts.entries()) {
          splitGeometries.push(pGeo);
          const isDoor = slotKey === 'fl' || slotKey === 'fr';
          const sub = new THREE.Mesh(pGeo, isDoor ? doorMat : mainMat);
          sub.castShadow = true;
          sub.receiveShadow = true;
          sub.position.copy(obj.position);
          sub.rotation.copy(obj.rotation);
          sub.scale.copy(obj.scale);
          sub.name = isDoor ? `${name}_door_${slotKey}` : `${name}_static`;
          obj.parent.add(sub);
          if (slotKey === 'fl' || slotKey === 'fr') {
            doorMeshes[slotKey].push(sub);
            doorSkinMeshes[slotKey].push(sub);
          }
        }
        obj.visible = false;
        continue;
      }

      // Split CAD BMW headlight/taillight/fender optics and MERGE by optic role
      if (isSplittableOpticMesh(car.id, name) && obj.parent && !Array.isArray(obj.material)) {
        const components = splitGeometryByComponents(obj.geometry);
        if (components.length > 0) {
          const parent = obj.parent;
          const origMat = obj.material;
          const buckets = new Map<OpticPartKind, THREE.BufferGeometry[]>();
          let replacedAny = false;

          for (const comp of components) {
            const kind = classifyBmwOpticComponent(
              car.id,
              name,
              comp.min,
              comp.max,
              comp.size,
              comp.center,
            );
            if (kind === 'angel_ring') {
              angelPartsCount++;
              replacedAny = true;
            } else if (kind === 'eyebrow') {
              replacedAny = true;
            } else if (kind === 'signal_left' || kind === 'signal_right') {
              signalPartsCount++;
              replacedAny = true;
            }

            let list = buckets.get(kind);
            if (!list) {
              list = [];
              buckets.set(kind, list);
            }
            list.push(comp.geometry);
          }

          if (replacedAny) {
            for (const [kind, geoList] of buckets.entries()) {
              const merged = mergeSplitGeometries(geoList);
              if (geoList.length > 1) {
                for (const g of geoList) g.dispose();
              }
              if (!merged) continue;
              splitGeometries.push(merged);

              let mat: THREE.Material = origMat;
              if (kind === 'angel_ring') mat = opticMaterials.angelRing;
              else if (kind === 'eyebrow') mat = opticMaterials.eyebrow;
              else if (kind === 'signal_left') mat = opticMaterials.leftSignal;
              else if (kind === 'signal_right') mat = opticMaterials.rightSignal;

              const subMesh = new THREE.Mesh(merged, mat);
              subMesh.position.copy(obj.position);
              subMesh.rotation.copy(obj.rotation);
              subMesh.scale.copy(obj.scale);
              subMesh.castShadow = false;
              subMesh.receiveShadow = false;
              subMesh.name = `${name}_${kind}`;
              parent.add(subMesh);
            }

            obj.visible = false;
            continue;
          } else {
            for (const comp of components) comp.geometry.dispose();
          }
        }
      }

      // Split REAL CAD DOORS (2 Coupe doors or 4 Sedan doors) and MERGE by slot ('static', 'fl', 'fr', 'rl', 'rr')
      if (isSplittableDoorMesh(car.id, name) && obj.parent && !Array.isArray(obj.material)) {
        const components = splitGeometryByComponents(obj.geometry);
        if (components.length > 1) {
          const parent = obj.parent;
          const isBodySkin = /(lod0_body_(body|body_2)__|chassischassis_carpaint_m3:?phong5SG1)/i.test(
            name,
          );
          const buckets = new Map<'static' | Exclude<DoorSlot, null>, THREE.BufferGeometry[]>();
          let extractedAnyDoor = false;

          for (const comp of components) {
            const slot = classifyBmwDoorComponent(car.id, name, comp.min, comp.max, comp.center);
            const bucketKey = slot ?? 'static';
            if (slot) extractedAnyDoor = true;

            let list = buckets.get(bucketKey);
            if (!list) {
              list = [];
              buckets.set(bucketKey, list);
            }
            list.push(comp.geometry);
          }

          if (extractedAnyDoor) {
            const sharedMainMat = upgradeMaterial(name, obj.material, false);
            const sharedDoorMat = upgradeMaterial(name, obj.material, true);

            for (const [bucketKey, geoList] of buckets.entries()) {
              const merged = mergeSplitGeometries(geoList);
              if (geoList.length > 1) {
                for (const g of geoList) g.dispose();
              }
              if (!merged) continue;
              splitGeometries.push(merged);

              const isDoorSlot = bucketKey !== 'static';
              const subMesh = new THREE.Mesh(
                merged,
                isDoorSlot ? sharedDoorMat : sharedMainMat,
              );
              subMesh.castShadow = isBodySkin;
              subMesh.receiveShadow = isBodySkin;
              subMesh.position.copy(obj.position);
              subMesh.rotation.copy(obj.rotation);
              subMesh.scale.copy(obj.scale);
              subMesh.name = isDoorSlot ? `${name}_door_${bucketKey}` : `${name}_static`;
              parent.add(subMesh);

              if (isDoorSlot) {
                doorMeshes[bucketKey].push(subMesh);
                if (isBodySkin) {
                  doorSkinMeshes[bucketKey].push(subMesh);
                }
              }
            }

            obj.visible = false;
            continue;
          } else {
            for (const comp of components) comp.geometry.dispose();
          }
        }
      }

      // Upgrade remaining mesh materials (double-side trunk/hood frames so lifted undersides are solid!)
      const isTrunkOrHood = HOOD_NODE_RE.test(name) || TRUNK_NODE_RE.test(name);
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const nextMats = mats.map((m) => upgradeMaterial(name, m, isTrunkOrHood));
      obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0];

      // Bucket articulated & unsprung assemblies
      if (UNSPRUNG_NODE_RE.test(name)) {
        unsprungMeshes.push(obj);
      } else if (HOOD_NODE_RE.test(name)) {
        hoodMeshes.push(obj);
      } else if (TRUNK_NODE_RE.test(name)) {
        trunkMeshes.push(obj);
      } else if (FL_ATTACH_RE.test(name)) {
        doorMeshes.fl.push(obj);
      } else if (FR_ATTACH_RE.test(name)) {
        doorMeshes.fr.push(obj);
      } else if (RL_ATTACH_RE.test(name)) {
        doorMeshes.rl.push(obj);
      } else if (RR_ATTACH_RE.test(name)) {
        doorMeshes.rr.push(obj);
      }
    }

    // 3. Move all 4 Wheel + Rotor + Caliper assemblies into UNSPRUNG group (planted at y=0 for Air Ride!)
    sprungWrapper.updateMatrixWorld(true);
    unsprungWrapper.updateMatrixWorld(true);

    interface WheelCornerPivot {
      pivot: THREE.Group;
      side: 1 | -1; // +1 left, -1 right
    }
    const wheelCornerPivots: WheelCornerPivot[] = [];
    const cornerBuckets: Record<string, THREE.Mesh[]> = {
      fl: [],
      fr: [],
      rl: [],
      rr: [],
    };
    const tmpBox = new THREE.Box3();
    const tmpCenter = new THREE.Vector3();

    for (const m of unsprungMeshes) {
      tmpBox.setFromObject(m);
      tmpBox.getCenter(tmpCenter);
      const key = `${tmpCenter.z >= 0 ? 'f' : 'r'}${tmpCenter.x >= 0 ? 'l' : 'r'}`;
      cornerBuckets[key].push(m);
    }

    for (const [key, meshes] of Object.entries(cornerBuckets)) {
      if (meshes.length === 0) continue;
      const box = new THREE.Box3();
      for (const m of meshes) box.expandByObject(m);
      const c = new THREE.Vector3();
      box.getCenter(c);

      // Pivot at tire contact patch center so negative camber tilts wheel naturally without lifting tire off ground!
      const wheelPivot = new THREE.Group();
      wheelPivot.position.set(c.x, box.min.y, c.z);
      unsprungWrapper.add(wheelPivot);
      unsprungWrapper.updateMatrixWorld(true);

      for (const m of meshes) {
        wheelPivot.attach(m);
      }
      wheelCornerPivots.push({
        pivot: wheelPivot,
        side: key.endsWith('l') ? 1 : -1,
      });
    }

    // 4. Build true hinge pivots for Hood, Trunk (+M5 Spoiler), and all 4 Doors inside sprungWrapper
    const buildPivot = (
      attachMeshes: THREE.Mesh[],
      measureMeshes: THREE.Mesh[],
      hingeFn: (box: THREE.Box3, center: THREE.Vector3) => THREE.Vector3,
    ): THREE.Group | null => {
      if (attachMeshes.length === 0) return null;
      const refList = measureMeshes.length > 0 ? measureMeshes : attachMeshes;
      const box = new THREE.Box3();
      for (const m of refList) box.expandByObject(m);
      const center = new THREE.Vector3();
      box.getCenter(center);

      const pivot = new THREE.Group();
      pivot.position.copy(hingeFn(box, center));
      sprungWrapper.add(pivot);
      sprungWrapper.updateMatrixWorld(true);

      for (const m of attachMeshes) {
        pivot.attach(m);
      }
      return pivot;
    };

    const hoodPivot = buildPivot(
      hoodMeshes,
      hoodMeshes,
      (box, center) => new THREE.Vector3(center.x, box.max.y - 0.02, box.min.z),
    );

    // Trunk goose-neck hinge sits right at the front lip under the rear window (carries trunk + M5 spoiler!)
    const trunkPivot = buildPivot(
      trunkMeshes,
      trunkMeshes,
      (box, center) => new THREE.Vector3(center.x, box.max.y - 0.015, box.max.z - 0.02),
    );

    // 4 Door front-pillar hinge pivots measured from clean compacted door skins (ignoring protruding mirrors!)
    const buildDoorPivot = (
      attachMeshes: THREE.Mesh[],
      skinMeshes: THREE.Mesh[],
      isLeft: boolean,
    ): THREE.Group | null => {
      if (attachMeshes.length === 0) return null;
      const refList = skinMeshes.length > 0 ? skinMeshes : attachMeshes;
      const box = new THREE.Box3();
      for (const m of refList) box.expandByObject(m);
      const center = new THREE.Vector3();
      box.getCenter(center);

      // Exact A-pillar (front doors) / B-pillar (rear doors) hinge axis flush at front seam of door skin
      const hingeX = isLeft ? box.max.x - 0.035 : box.min.x + 0.035;
      const hingeZ = box.max.z - 0.025;

      const pivot = new THREE.Group();
      pivot.position.set(hingeX, center.y, hingeZ);
      sprungWrapper.add(pivot);
      sprungWrapper.updateMatrixWorld(true);

      for (const m of attachMeshes) {
        pivot.attach(m);
      }

      return pivot;
    };

    const flPivot = buildDoorPivot(doorMeshes.fl, doorSkinMeshes.fl, true);
    const frPivot = buildDoorPivot(doorMeshes.fr, doorSkinMeshes.fr, false);
    const rlPivot = buildDoorPivot(doorMeshes.rl, doorSkinMeshes.rl, true);
    const rrPivot = buildDoorPivot(doorMeshes.rr, doorSkinMeshes.rr, false);

    const movableParts: string[] = [];
    if (hoodPivot) movableParts.push('Kaput');
    if (flPivot || frPivot || rlPivot || rrPivot) {
      movableParts.push(car.bodyStyle === 'coupe' ? '2 Kapı' : '4 Kapı');
    }
    if (trunkPivot) movableParts.push('Bagaj');

    return {
      sprungWrapper,
      unsprungWrapper,
      wheelCornerPivots,
      paintMats,
      xenonMats,
      texturedAngelMats,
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
  }, [gltf.scene, fileName, opticMaterials, car.id, car.lengthMeters, car.bodyStyle]);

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

  // Reset Angel Eyes effect clock whenever effect changes or user re-triggers Welcome Fade
  useEffect(() => {
    effectClockRef.current = 0;
  }, [angelEyesEffect, angelEyesEffectNonce, car.id]);

  // Live Authentic Angel Eyes + Eyebrow + Xenon + Rear Celis LEDs + Interior Gauges
  useEffect(() => {
    effectBaseColorRef.current.set(angelEyesColor);
    const ringInt = angelEyesOn ? (nightMode ? 5.2 : 3.0) : 0;
    opticMaterials.angelRing.color.set(angelEyesOn ? angelEyesColor : '#252a32');
    opticMaterials.angelRing.emissive.set(angelEyesColor);
    opticMaterials.angelRing.emissiveIntensity = ringInt;

    for (const mat of rigged.texturedAngelMats) {
      mat.emissive.set(angelEyesColor);
      mat.emissiveIntensity = angelEyesOn ? (nightMode ? 4.4 : 2.5) : 0;
      mat.needsUpdate = true;
    }

    const browOn = angelEyesOn || headlightsOn;
    opticMaterials.eyebrow.color.set(browOn ? '#ff9824' : '#322b24');
    opticMaterials.eyebrow.emissiveIntensity = browOn ? (nightMode ? 2.6 : 1.4) : 0;

    opticMaterials.whiteEyebrow.color.set(browOn ? '#eef6ff' : '#2a303a');
    opticMaterials.whiteEyebrow.emissiveIntensity = browOn ? (nightMode ? 3.2 : 1.8) : 0;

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
    rigged.texturedAngelMats,
    rigged.tailMats,
    rigged.gaugeMats,
  ]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const lerpSpeed = 1 - Math.exp(-7.2 * dt);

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
        trunkOpen ? 0.9 : 0,
        lerpSpeed,
      );
    }
    // All 4 real E60 doors swing smoothly OUTWARD at realistic showroom angles (~47 deg front, ~41 deg rear)!
    if (flPivot) {
      flPivot.rotation.y = THREE.MathUtils.lerp(
        flPivot.rotation.y,
        doors.frontLeft ? -0.82 : 0,
        lerpSpeed,
      );
    }
    if (frPivot) {
      frPivot.rotation.y = THREE.MathUtils.lerp(
        frPivot.rotation.y,
        doors.frontRight ? 0.82 : 0,
        lerpSpeed,
      );
    }
    if (rlPivot) {
      rlPivot.rotation.y = THREE.MathUtils.lerp(
        rlPivot.rotation.y,
        doors.rearLeft ? -0.72 : 0,
        lerpSpeed,
      );
    }
    if (rrPivot) {
      rrPivot.rotation.y = THREE.MathUtils.lerp(
        rrPivot.rotation.y,
        doors.rearRight ? 0.72 : 0,
        lerpSpeed,
      );
    }

    // RPM & Multi-Engine Audio synced to active car redline
    const nextRpm = stepEngineRpm(rpmRef.current, engineRunning, revving, dt, car.redlineRpm);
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

    // Smooth Air Suspension Lowering (sprung chassis drops cleanly relative to grounded wheels!)
    const targetDropY = rideHeightMm / 1000;
    if (sprungRef.current) {
      let vibY = 0;
      if (engineRunning) {
        const t = state.clock.elapsedTime;
        const intensity = 0.001 + (nextRpm / 8250) * 0.0022;
        vibY = Math.sin(t * 58) * intensity;
      }
      sprungRef.current.position.y = THREE.MathUtils.lerp(
        sprungRef.current.position.y,
        targetDropY + vibY,
        lerpSpeed,
      );
    }

    // Subtle realistic suspension compression negative camber when slammed below -30mm
    const dropFactor = Math.max(0, (-rideHeightMm - 25) / 55); // 0..1
    const targetCamberRad = dropFactor * 0.055; // up to ~3.1 deg tuck
    for (const corner of rigged.wheelCornerPivots) {
      // Negative camber tilts top of tire INWARD toward chassis
      const targetZ = corner.side > 0 ? targetCamberRad : -targetCamberRad;
      corner.pivot.rotation.z = THREE.MathUtils.lerp(corner.pivot.rotation.z, targetZ, lerpSpeed);
    }

    // Live 120-FPS Zero-Allocation Angel Eyes RGBW Effects (Welcome, Breathing, Rainbow, M Tri-Color, Strobe, Police, RPM Sync)
    if (angelEyesOn && angelEyesEffect !== 'static') {
      effectClockRef.current += dt;
      const baseInt = nightMode ? 5.2 : 3.0;
      const rpmRatio = engineRunning ? nextRpm / Math.max(car.redlineRpm, 1) : 0;
      const nextInt = evaluateAngelEyesEffect(
        angelEyesEffect,
        effectClockRef.current,
        effectBaseColorRef.current,
        baseInt,
        rpmRatio,
        effectOutColorRef.current,
      );
      opticMaterials.angelRing.color.copy(effectOutColorRef.current);
      opticMaterials.angelRing.emissive.copy(effectOutColorRef.current);
      opticMaterials.angelRing.emissiveIntensity = nextInt;

      if (rigged.texturedAngelMats.length > 0) {
        const texScale = (nightMode ? 4.4 : 2.5) / baseInt;
        for (const mat of rigged.texturedAngelMats) {
          mat.emissive.copy(effectOutColorRef.current);
          mat.emissiveIntensity = nextInt * texScale;
        }
      }
    }

    // Silent E60 LCI Turn Signals (avoid per-frame material color writes when off)
    if (signalMode !== 'off') {
      signalWasActiveRef.current = true;
      signalClockRef.current += dt;
      const blinkOn = Math.floor(signalClockRef.current * 2.6) % 2 === 0;

      const leftActive = (signalMode === 'left' || signalMode === 'hazard') && blinkOn;
      const rightActive = (signalMode === 'right' || signalMode === 'hazard') && blinkOn;

      opticMaterials.leftSignal.color.set(leftActive ? '#ff9d1a' : '#2c2218');
      opticMaterials.leftSignal.emissiveIntensity = leftActive ? 8.5 : 0;

      opticMaterials.rightSignal.color.set(rightActive ? '#ff9d1a' : '#2c2218');
      opticMaterials.rightSignal.emissiveIntensity = rightActive ? 8.5 : 0;
    } else if (signalWasActiveRef.current) {
      signalWasActiveRef.current = false;
      signalClockRef.current = 0;
      opticMaterials.leftSignal.color.set('#2c2218');
      opticMaterials.leftSignal.emissiveIntensity = 0;
      opticMaterials.rightSignal.color.set('#2c2218');
      opticMaterials.rightSignal.emissiveIntensity = 0;
    }
  });

  return (
    <group>
      {/* UNSPRUNG: All 4 Wheels, Tires, Rotors & Calipers Stay Grounded at Y=0 */}
      <primitive object={rigged.unsprungWrapper} />

      {/* SPRUNG CHASSIS: Lowers Smoothly with Air Suspension */}
      <group ref={sprungRef}>
        <primitive object={rigged.sprungWrapper} />

        {/* Authentic Multi-Architecture BMW M Engine Bay Beneath Open Hood
            (G80 2025 GLB carries its own built-in 80K-tri 3D CAD S58 Twin-Turbo engine bay!) */}
        {hoodOpen && rigged.pivots.hoodPivot && car.id !== 'g80-m3' && (
          <BmwEngineBay
            car={car}
            hoodOpen={hoodOpen}
            engineRunning={engineRunning}
            bayScale={car.lengthMeters / 4.85}
          />
        )}
        {hoodOpen && rigged.pivots.hoodPivot && car.id === 'g80-m3' && (
          <pointLight position={[0, 1.35, 1.55]} intensity={0.55} distance={2.6} color="#eef6ff" />
        )}

        {/* Carpeted BMW Trunk Compartment Beneath Open Trunk
            (G80 2025 GLB already includes built-in Alcantara trunk interior!) */}
        {car.id !== 'g80-m3' ? (
          <TrunkCompartment
            trunkOpen={trunkOpen && Boolean(rigged.pivots.trunkPivot)}
            scale={car.lengthMeters / 4.85}
          />
        ) : (
          trunkOpen &&
          rigged.pivots.trunkPivot && (
            <pointLight position={[0, 0.92, -1.85]} intensity={0.65} distance={1.8} color="#ffe8cc" />
          )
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
    </group>
  );
}
