import { Component, memo, startTransition, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { getCarById } from '../../config/bmwFleet';
import { v10Audio } from '../../audio/v10EngineAudio';
import { liveDriveMotion, useConfiguratorStore } from '../../store/useConfiguratorStore';
import { batchRigidGroupByMaterial } from '../meshBatcher';
import {
  TRAFFIC_ARCHETYPES,
  createInitialTrafficPool,
  getLaneXsForMode,
  stepHighwayTraffic,
  yieldTrafficAhead,
  type TrafficArchetype,
  type TrafficCarState,
  type TrafficRoadMode,
} from './highwayTrafficMath';
import { activeHighwayCourse, type RoadCurveSample } from './highwayCurveMath';
import { getPbrProps } from '../pbrTextures';
import {
  MOUNTAIN_FINISH_S,
  activeMountainRoute,
  isInsideMountainTunnel,
} from './mountainRouteMath';
import { activeTopSpeedCourse } from './topSpeedTrackMath';

interface SharedTrafficGeos {
  box: THREE.BoxGeometry;
  plane: THREE.PlaneGeometry;
  tire: THREE.CylinderGeometry;
  rim: THREE.CylinderGeometry;
}

interface TrafficVehicleMeshProps {
  arch: TrafficArchetype;
  wheelRefs: (THREE.Mesh | null)[];
  sharedGeos: SharedTrafficGeos;
  sharedMats: {
    glass: THREE.MeshStandardMaterial;
    tire: THREE.MeshStandardMaterial;
    rim: THREE.MeshStandardMaterial;
    trim: THREE.MeshStandardMaterial;
    headlight: THREE.MeshStandardMaterial;
    taillight: THREE.MeshStandardMaterial;
    amber: THREE.MeshStandardMaterial;
    taxiSign: THREE.MeshStandardMaterial;
  };
}

function TrafficVehicleVisual({ arch, wheelRefs, sharedGeos, sharedMats }: TrafficVehicleMeshProps) {
  const { width: w, length: l, bodyHeight: bh, cabinHeight: ch, kind } = arch;
  const wheelR = kind === 'truck' ? 0.42 : kind === 'suv' || kind === 'van' ? 0.37 : 0.33;
  const wheelW = kind === 'truck' ? 0.28 : 0.23;
  const axleZ = l * 0.31;
  const trackX = w * 0.48;
  const chassisY = wheelR * 0.62 + bh * 0.5;

  const isTruck = kind === 'truck';
  const isVan = kind === 'van';
  const isSuv = kind === 'suv';
  const isCoupe = kind === 'coupe';

  return (
    <group>
      {/* 4 Spinning Tires + Alloy Hubs (all share 2 unit cylinder geometries!) */}
      {[
        [trackX, wheelR, axleZ],
        [-trackX, wheelR, axleZ],
        [trackX, wheelR, -axleZ],
        [-trackX, wheelR, -axleZ],
      ].map(([wx, wy, wz], idx) => (
        <mesh
          key={idx}
          ref={(el) => {
            wheelRefs[idx] = el;
          }}
          position={[wx, wy, wz]}
          rotation={[0, 0, Math.PI / 2]}
          scale={[wheelR, wheelW, wheelR]}
          geometry={sharedGeos.tire}
          material={sharedMats.tire}
        >
          <mesh
            geometry={sharedGeos.rim}
            material={sharedMats.rim}
            position={[0, wx > 0 ? 0.46 : -0.46, 0]}
            scale={[0.6, 0.03 / wheelW, 0.6]}
          />
        </mesh>
      ))}

      {isTruck ? (
        <>
          <mesh position={[0, wheelR * 0.72 + 0.85, l * 0.33]} scale={[w * 0.92, 1.62, l * 0.29]} geometry={sharedGeos.box}>
            <meshStandardMaterial {...getPbrProps('painted_metal')} color={arch.bodyColor} roughness={0.3} metalness={0.62} />
          </mesh>
          <mesh position={[0, wheelR * 0.72 + 1.18, l * 0.476]} scale={[w * 0.82, 0.68, 1]} geometry={sharedGeos.plane} material={sharedMats.glass} />
          <mesh position={[0, wheelR * 0.8 + bh * 0.5, -l * 0.14]} scale={[w, bh, l * 0.68]} geometry={sharedGeos.box}>
            <meshStandardMaterial {...getPbrProps('painted_metal')} color="#edf1f7" roughness={0.38} metalness={0.5} />
          </mesh>
          {[-w * 0.504, w * 0.504].map((sx, sIdx) => (
            <mesh
              key={sIdx}
              position={[sx, wheelR * 0.8 + bh * 0.48, -l * 0.14]}
              rotation={[0, sx > 0 ? Math.PI / 2 : -Math.PI / 2, 0]}
              scale={[l * 0.62, 0.24, 1]}
              geometry={sharedGeos.plane}
            >
              <meshStandardMaterial {...getPbrProps('plastic')} color={arch.accentColor} roughness={0.42} metalness={0.02} />
            </mesh>
          ))}
          {[-w * 0.42, 0, w * 0.42].map((cx, cIdx) => (
            <mesh
              key={cIdx}
              position={[cx, wheelR * 0.8 + bh - 0.1, -l * 0.484]}
              scale={[0.14, 0.06, 0.04]}
              geometry={sharedGeos.box}
              material={sharedMats.amber}
            />
          ))}
          <mesh position={[0, 0.46, -l * 0.485]} scale={[w * 0.94, 0.16, 0.12]} geometry={sharedGeos.box} material={sharedMats.trim} />
        </>
      ) : (
        <>
          <mesh position={[0, chassisY, 0]} scale={[w, bh, l]} geometry={sharedGeos.box}>
            <meshStandardMaterial
              {...getPbrProps('painted_metal')}
              color={arch.bodyColor}
              metalness={isVan ? 0.58 : 0.78}
              roughness={isVan ? 0.32 : 0.22}
            />
          </mesh>
          <mesh position={[0, wheelR * 0.68, -l * 0.502]} scale={[w * 0.92, 0.18, 0.06]} geometry={sharedGeos.box} material={sharedMats.trim} />
          <mesh position={[0, wheelR * 0.86, l * 0.502]} scale={[w * 0.62, 0.22, 0.05]} geometry={sharedGeos.box} material={sharedMats.trim} />
          <mesh
            position={[
              0,
              chassisY + bh * 0.5 + ch * 0.45,
              isVan ? -l * 0.06 : isSuv ? -l * 0.08 : -l * 0.05,
            ]}
            scale={[
              w * (isVan ? 0.94 : 0.84),
              ch,
              l * (isVan ? 0.72 : isSuv ? 0.6 : isCoupe ? 0.44 : 0.5),
            ]}
            geometry={sharedGeos.box}
          >
            <meshStandardMaterial
              {...getPbrProps('painted_metal')}
              color={arch.bodyColor}
              metalness={isVan ? 0.58 : 0.76}
              roughness={0.24}
            />
          </mesh>
          <mesh
            position={[
              0,
              chassisY + bh * 0.5 + ch * 0.42,
              isVan ? -l * 0.06 : isSuv ? -l * 0.08 : -l * 0.05,
            ]}
            scale={[
              w * (isVan ? 0.955 : 0.858),
              ch * 0.7,
              l * (isVan ? 0.735 : isSuv ? 0.615 : isCoupe ? 0.455 : 0.515),
            ]}
            geometry={sharedGeos.box}
            material={sharedMats.glass}
          />
          {[-w * 0.53, w * 0.53].map((mx, mIdx) => (
            <mesh
              key={mIdx}
              position={[mx, chassisY + bh * 0.46, l * 0.14]}
              scale={[0.14, 0.09, 0.14]}
              geometry={sharedGeos.box}
              material={sharedMats.trim}
            />
          ))}
          {kind === 'taxi' && (
            <mesh
              position={[0, chassisY + bh * 0.5 + ch + 0.09, 0.06]}
              scale={[0.46, 0.14, 0.18]}
              geometry={sharedGeos.box}
              material={sharedMats.taxiSign}
            />
          )}
          {isCoupe && (
            <mesh
              position={[0, chassisY + bh * 0.5 + 0.06, -l * 0.46]}
              scale={[w * 0.84, 0.06, 0.16]}
              geometry={sharedGeos.box}
              material={sharedMats.trim}
            />
          )}
        </>
      )}

      {/* Dual Bright Xenon Headlights (Front +Z) */}
      {[-w * 0.33, w * 0.33].map((hx, idx) => (
        <mesh
          key={`hl-${idx}`}
          position={[hx, isTruck ? wheelR * 0.72 + 0.36 : chassisY + 0.06, l * 0.505]}
          scale={[0.34, 0.13, 0.04]}
          geometry={sharedGeos.box}
          material={sharedMats.headlight}
        />
      ))}

      {/* Glowing Crimson LED Taillights (Rear -Z) */}
      {[-w * 0.34, w * 0.34].map((tx, idx) => (
        <mesh
          key={`tl-${idx}`}
          position={[tx, isTruck ? 0.62 : chassisY + 0.08, -l * 0.505]}
          scale={[isTruck ? 0.28 : 0.42, isTruck ? 0.16 : 0.13, 0.05]}
          geometry={sharedGeos.box}
          material={sharedMats.taillight}
        />
      ))}
      {!isTruck && (
        <mesh
          position={[0, chassisY + bh * 0.5 + ch * 0.76, -l * (isSuv || isVan ? 0.39 : 0.31)]}
          scale={[0.36, 0.04, 0.04]}
          geometry={sharedGeos.box}
          material={sharedMats.taillight}
        />
      )}
    </group>
  );
}

const TRAFFIC_FRONT_PROBE_RE =
  /(hood|bonnet|kaput|headlight|LightEmissiveA|blinkerfront|bumper_?f|bump_front|frontbumper|FrontKit|FRONT_DRL_LIGHTS|_DRLs|SM_Light_F|3DWheel Front|WheelFL|WHEEL_FL|WHEEL_LF|faric|farcamlar)/i;
const TRAFFIC_REAR_PROBE_RE =
  /(trunk|boot|bagaj|tailgate|taillight|reartail|rearred|bumper_?r|bump_rear|bumper_back|RearKit|REARLIGHTS|REAR_TAIL_LIGHT|BrakeLightsMain|SM_Light_B|zad_fari|svetzad|REARLIGHT|RED_GLASS|red_glass|3DWheel Rear|WheelRL|WHEEL_RL|WHEEL_LR|stopcam|stopfar)/i;

function getTrafficAncestorPath(obj: THREE.Object3D): string {
  const parts: string[] = [];
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur.name) parts.unshift(cur.name);
    cur = cur.parent;
  }
  return parts.join('/');
}

const TRAFFIC_TAIL_OPTIC_RE =
  /(taillight|reartail|rearred|rearlight|red_glass|glassred|brakelight|stopfar|stopcam|tail_light|lights_position|LightEmissiveA|SM_Light_B|zad_fari|svetzad|mm_lights|tail_glass|rear_lamp|stoplamp)/i;
const TRAFFIC_HEAD_OPTIC_RE =
  /(headlight|front_light|frontlight|xenon|drl|angel|LightEmissiveA|SM_Light_F|mm_lights|faric|farcamlar|front_lamp|headlamp)/i;

interface BuiltTrafficTemplate {
  scene: THREE.Group;
  w: number;
  h: number;
  l: number;
  hasNativeTail: boolean;
  hasNativeHead: boolean;
}

const trafficTemplateCache = new Map<string, BuiltTrafficTemplate>();

function getOrBuildTrafficTemplate(
  url: string,
  gltfScene: THREE.Object3D,
  targetLength: number,
  modelId?: string,
): BuiltTrafficTemplate {
  const cacheKey = `${url}|${targetLength}`;
  const cached = trafficTemplateCache.get(cacheKey);
  if (cached) return cached;

  const root = new THREE.Group();
  const clone = gltfScene.clone(true);
  root.add(clone);

  const initialBox = new THREE.Box3().setFromObject(clone);
  const initialSize = new THREE.Vector3();
  initialBox.getSize(initialSize);
  const maxHoriz = Math.max(initialSize.x, initialSize.z, 0.001);
  clone.scale.setScalar(targetLength / maxHoriz);
  if (initialSize.x > initialSize.z * 1.15) {
    clone.rotation.y = Math.PI / 2;
  }
  root.updateMatrixWorld(true);

  // Ensure every real GLB traffic car faces strictly +Z (forward down the motorway!)
  const frontBox = new THREE.Box3();
  const rearBox = new THREE.Box3();
  clone.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = false;
      obj.receiveShadow = false;
      const matName = !Array.isArray(obj.material) ? obj.material?.name || '' : '';
      const probeKey = `${getTrafficAncestorPath(obj)}/${matName}`;
      if (
        TRAFFIC_FRONT_PROBE_RE.test(probeKey) ||
        (modelId === 'vw-t5' && /Object_23/i.test(probeKey))
      ) {
        frontBox.expandByObject(obj);
      }
      if (
        TRAFFIC_REAR_PROBE_RE.test(probeKey) ||
        (modelId === 'vw-t5' && /Object_21/i.test(probeKey))
      ) {
        rearBox.expandByObject(obj);
      }
    }
  });
  if (!frontBox.isEmpty() && !rearBox.isEmpty()) {
    const fc = new THREE.Vector3();
    const rc = new THREE.Vector3();
    frontBox.getCenter(fc);
    rearBox.getCenter(rc);
    if (fc.z < rc.z) {
      clone.rotation.y += Math.PI;
      root.updateMatrixWorld(true);
    }
  }

  const normBox = new THREE.Box3().setFromObject(clone);
  const normCenter = new THREE.Vector3();
  const normSize = new THREE.Vector3();
  normBox.getCenter(normCenter);
  normBox.getSize(normSize);
  clone.position.x -= normCenter.x;
  clone.position.z -= normCenter.z;
  clone.position.y -= normBox.min.y;
  root.updateMatrixWorld(true);

  // Illuminate each car's OWN real 3D factory taillights & headlights (zero floating external boxes!)
  const tailMat = new THREE.MeshStandardMaterial({
    color: '#a80c18',
    emissive: '#ff1224',
    emissiveIntensity: 3.4,
    roughness: 0.18,
    toneMapped: false,
  });
  const headMat = new THREE.MeshStandardMaterial({
    color: '#f0f6ff',
    emissive: '#dcecff',
    emissiveIntensity: 3.2,
    roughness: 0.14,
    toneMapped: false,
  });

  const tmpBox = new THREE.Box3();
  const tmpC = new THREE.Vector3();
  const tmpS = new THREE.Vector3();
  let hasNativeTail = false;
  let hasNativeHead = false;

  clone.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || Array.isArray(obj.material)) return;
    const matName = obj.material?.name || '';
    const fullKey = `${getTrafficAncestorPath(obj)}/${matName}`;
    const isTailCandidate =
      TRAFFIC_TAIL_OPTIC_RE.test(fullKey) ||
      (modelId === 'vw-t5' && /Object_21/i.test(fullKey));
    const isHeadCandidate =
      TRAFFIC_HEAD_OPTIC_RE.test(fullKey) ||
      (modelId === 'vw-t5' && /Object_23/i.test(fullKey));
    if (!isTailCandidate && !isHeadCandidate) return;

    tmpBox.setFromObject(obj);
    if (tmpBox.isEmpty()) return;
    tmpBox.getCenter(tmpC);
    tmpBox.getSize(tmpS);
    // Skip combined full-length light meshes spanning both front & rear so body/glass never glows
    if (tmpS.z > normSize.z * 0.55) return;

    if (isTailCandidate && tmpC.z < -normSize.z * 0.28) {
      obj.material = tailMat;
      hasNativeTail = true;
    } else if (isHeadCandidate && tmpC.z > normSize.z * 0.28) {
      obj.material = headMat;
      hasNativeHead = true;
    }
  });

  // Collapse into minimal GPU draw calls (10-18 draw calls per traffic car!)
  batchRigidGroupByMaterial(root);

  const built: BuiltTrafficTemplate = {
    scene: root,
    w: Math.max(1.5, Math.min(2.2, normSize.x)),
    h: Math.max(1.1, Math.min(2.2, normSize.y)),
    l: Math.max(3.8, Math.min(5.4, normSize.z)),
    hasNativeTail,
    hasNativeHead,
  };
  trafficTemplateCache.set(cacheKey, built);
  return built;
}

/**
 * Lightweight, cached & draw-call-batched real GLB traffic car renderer:
 * illuminates the car's own factory 3D taillights/headlights with zero floating boxes -> 120+ FPS!
 */
function TrafficGlbVisual({
  arch,
  sharedGeos,
  sharedMats,
}: {
  arch: TrafficArchetype;
  sharedGeos: SharedTrafficGeos;
  sharedMats: TrafficVehicleMeshProps['sharedMats'];
}) {
  const url = arch.modelUrl!;
  const gltf = useGLTF(url);

  const built = useMemo(() => {
    const tpl = getOrBuildTrafficTemplate(url, gltf.scene, arch.length, arch.modelId);
    const instance = tpl.scene.clone(true);
    return {
      root: instance,
      w: tpl.w,
      h: tpl.h,
      l: tpl.l,
      hasNativeTail: tpl.hasNativeTail,
      hasNativeHead: tpl.hasNativeHead,
    };
  }, [url, gltf.scene, arch.length, arch.modelId]);

  // Only render subtle recessed fallback optics if a GLB lacked named front/rear lamp meshes
  return (
    <group>
      <primitive object={built.root} />
      {!built.hasNativeHead &&
        [-built.w * 0.31, built.w * 0.31].map((hx, idx) => (
          <mesh
            key={`ghl-${idx}`}
            position={[hx, built.h * 0.44, built.l * 0.465]}
            scale={[0.24, 0.08, 0.03]}
            geometry={sharedGeos.box}
            material={sharedMats.headlight}
          />
        ))}
      {!built.hasNativeTail &&
        [-built.w * 0.32, built.w * 0.32].map((tx, idx) => (
          <mesh
            key={`gtl-${idx}`}
            position={[tx, built.h * 0.51, -built.l * 0.465]}
            scale={[0.3, 0.075, 0.03]}
            geometry={sharedGeos.box}
            material={sharedMats.taillight}
          />
        ))}
    </group>
  );
}

/**
 * Real-Time 3-Lane Night Highway AI Traffic with Fair Overtaking Gaps & Exact AABB Collision Detection.
 */
/** Isolates traffic GLB load failures so a missing/offline traffic model gracefully stays procedural instead of crashing the 3D canvas! */
class TrafficGlbErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { failed: boolean }
> {
  public state = { failed: false };

  public static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  public render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export const HighwayTraffic3D = memo(function HighwayTraffic3D({
  active = true,
  mode = 'highway',
}: {
  active?: boolean;
  mode?: TrafficRoadMode;
}) {
  const highwayResetNonce = useConfiguratorStore((s) => s.highwayResetNonce);
  const trafficEnabled = useConfiguratorStore((s) => s.trafficEnabled);
  const effectiveActive = active && trafficEnabled;

  // Start at 0 hydrated GLBs so entering Otoyol/Mountain renders crisp procedural traffic in <30ms with ZERO
  // first-frame GLB texture upload freeze, then smoothly upgrade to real GLBs 1 car at a time!
  const [hydratedSlots, setHydratedSlots] = useState(0);
  const initialPool = useMemo(() => createInitialTrafficPool(mode), [mode]);

  useEffect(() => {
    if (!effectiveActive) return;
    let intervalId = 0;
    const startDelay = window.setTimeout(() => {
      intervalId = window.setInterval(() => {
        startTransition(() => {
          setHydratedSlots((cur) => {
            if (cur >= initialPool.length) {
              window.clearInterval(intervalId);
              return cur;
            }
            return cur + 1;
          });
        });
      }, 320);
    }, 450);
    return () => {
      window.clearTimeout(startDelay);
      window.clearInterval(intervalId);
    };
  }, [effectiveActive, initialPool.length]);

  const poolRef = useRef<TrafficCarState[]>(initialPool);
  const carGroupRefs = useRef<(THREE.Group | null)[]>([]);
  const lastSelektorNonceRef = useRef(liveDriveMotion.selektorNonce);
  const comboDecayTimerRef = useRef(0);
  const sampleScratchRef = useRef<RoadCurveSample>({
    x: 0,
    y: 0,
    z: 0,
    heading: 0,
    curvature: 0,
    bank: 0,
    grade: 0,
  });
  const curvScratchRef = useRef<RoadCurveSample>({
    x: 0,
    y: 0,
    z: 0,
    heading: 0,
    curvature: 0,
    bank: 0,
    grade: 0,
  });
  const laneYawOffsetsRef = useRef<number[]>(initialPool.map(() => 0));
  const wheelMatrixRefs = useRef<(THREE.Mesh | null)[][]>(
    initialPool.map(() => [null, null, null, null]),
  );

  const sharedGeos = useMemo<SharedTrafficGeos>(
    () => ({
      box: new THREE.BoxGeometry(1, 1, 1),
      plane: new THREE.PlaneGeometry(1, 1),
      tire: new THREE.CylinderGeometry(1, 1, 1, 12),
      rim: new THREE.CylinderGeometry(1, 1, 1, 10),
    }),
    [],
  );

  const sharedMats = useMemo(() => {
    const glass = new THREE.MeshStandardMaterial({
      color: '#0c131d',
      metalness: 0.75,
      roughness: 0.12,
    });
    const tire = new THREE.MeshStandardMaterial({
      ...getPbrProps('rubber'),
      color: '#14171c',
      roughness: 0.86,
      metalness: 0.0,
    });
    const rim = new THREE.MeshStandardMaterial({
      ...getPbrProps('metal'),
      color: '#b4becb',
      metalness: 0.86,
      roughness: 0.22,
    });
    const trim = new THREE.MeshStandardMaterial({
      ...getPbrProps('plastic'),
      color: '#181c22',
      roughness: 0.58,
      metalness: 0.02,
    });
    const headlight = new THREE.MeshStandardMaterial({
      color: '#f2f8ff',
      emissive: '#e6f2ff',
      emissiveIntensity: 4.2,
      toneMapped: false,
      fog: false,
    });
    const taillight = new THREE.MeshStandardMaterial({
      color: '#880c14',
      emissive: '#ff1224',
      emissiveIntensity: 4.8,
      toneMapped: false,
      fog: false,
    });
    const amber = new THREE.MeshStandardMaterial({
      color: '#ff9a18',
      emissive: '#ff8208',
      emissiveIntensity: 2.6,
      toneMapped: false,
    });
    const taxiSign = new THREE.MeshStandardMaterial({
      color: '#fff4a8',
      emissive: '#ffd024',
      emissiveIntensity: 2.6,
      toneMapped: false,
    });
    return { glass, tire, rim, trim, headlight, taillight, amber, taxiSign };
  }, []);

  useEffect(() => {
    return () => {
      Object.values(sharedMats).forEach((m) => m.dispose());
      Object.values(sharedGeos).forEach((g) => g.dispose());
    };
  }, [sharedMats, sharedGeos]);

  // Reset traffic cleanly ahead on Highway/Mountain entry or "Yeniden Başlat"
  useEffect(() => {
    const fresh = createInitialTrafficPool(mode);
    poolRef.current = fresh;
    const s = sampleScratchRef.current;
    const baseS = liveDriveMotion.routeProgressMeters;
    for (let i = 0; i < fresh.length; i++) {
      laneYawOffsetsRef.current[i] = 0;
      const grp = carGroupRefs.current[i];
      if (grp) {
        const carWorldS = baseS + fresh[i].z;
        if (mode === 'mountain') {
          activeMountainRoute.sampleAtWorldS(carWorldS, s);
        } else if (mode === 'topspeed') {
          activeTopSpeedCourse.sampleAtWorldS(carWorldS, s);
        } else {
          activeHighwayCourse.sampleAtWorldS(carWorldS, s);
        }
        const cosH = Math.cos(s.heading);
        const sinH = Math.sin(s.heading);
        const cosB = Math.cos(s.bank);
        const sinB = Math.sin(s.bank);
        grp.position.set(
          s.x + cosH * fresh[i].x * cosB,
          s.y + fresh[i].x * sinB,
          s.z - sinH * fresh[i].x * cosB,
        );
        grp.rotation.order = 'YXZ';
        grp.rotation.set(-s.grade, s.heading, s.bank);
      }
    }
  }, [highwayResetNonce, mode]);

  // Pre-allocated zero-GC closures & options object for 60 FPS useFrame traffic stepping!
  const baseProgressSRef = useRef(0);
  const trafficStepCtx = useMemo(() => {
    const sampleCurvature = (relS: number): number => {
      if (mode === 'mountain') {
        return activeMountainRoute.sampleAtWorldS(baseProgressSRef.current + relS, curvScratchRef.current).curvature;
      }
      if (mode === 'topspeed') {
        return 0;
      }
      return activeHighwayCourse.sampleAtWorldS(baseProgressSRef.current + relS, curvScratchRef.current).curvature;
    };
    const isRestrictedRelS =
      mode === 'mountain'
        ? (relS: number) => {
            const worldS = baseProgressSRef.current + relS;
            return worldS >= MOUNTAIN_FINISH_S - 110 || worldS <= 30;
          }
        : undefined;
    const onNearMiss =
      mode === 'highway'
        ? (arch: { label: string }, gapMeters: number) => {
            comboDecayTimerRef.current = 0;
            const speedBonus = Math.max(1, Math.abs(liveDriveMotion.speedKmh) / 115);
            const tightnessBonus = gapMeters < 0.7 ? 220 : 140;
            const basePts = Math.round(tightnessBonus * speedBonus);
            const st = useConfiguratorStore.getState();
            st.awardMakas(basePts, arch.label);
            v10Audio.playNearMissChime(useConfiguratorStore.getState().makasCombo);
          }
        : undefined;
    return {
      onNearMiss,
      options: {
        mode,
        sampleCurvature,
        isRestrictedRelS,
      },
    };
  }, [mode]);

  useFrame((_, delta) => {
    if (!effectiveActive) return;
    const dt = Math.min(delta, 0.05);
    const store = useConfiguratorStore.getState();
    const expectedDrivingMode =
      mode === 'mountain' ? 'mountain' : mode === 'topspeed' ? 'topspeed' : 'highway';
    if (
      store.drivingMode !== expectedDrivingMode ||
      store.crashed ||
      !store.trafficEnabled ||
      (mode === 'mountain' && store.mountainFinished !== null)
    ) {
      return;
    }

    const activeCar = getCarById(store.activeCarId);
    const pool = poolRef.current;
    const laneXs = getLaneXsForMode(mode);
    const baseProgressS =
      mode === 'topspeed' ? liveDriveMotion.z : liveDriveMotion.routeProgressMeters;

    // Project player's true 3D velocity vector onto road spine tangent so AI traffic flows realistically even during U-turns!
    const s = sampleScratchRef.current;
    if (mode === 'mountain') {
      activeMountainRoute.sampleAtWorldS(baseProgressS, s);
    } else if (mode === 'topspeed') {
      activeTopSpeedCourse.sampleAtWorldS(baseProgressS, s);
    } else {
      activeHighwayCourse.sampleAtWorldS(baseProgressS, s);
    }
    const playerRoadSpeedKmh =
      (liveDriveMotion.vx * Math.sin(s.heading) + liveDriveMotion.vz * Math.cos(s.heading)) * 3.6;

    // Selektör (F key) prompts traffic car directly ahead in player's lane to politely yield!
    if (liveDriveMotion.selektorNonce !== lastSelektorNonceRef.current) {
      lastSelektorNonceRef.current = liveDriveMotion.selektorNonce;
      yieldTrafficAhead(pool, liveDriveMotion.laneX, mode);
    }

    // Decay Makas combo cleanly if 6.5s pass without weaving past another vehicle
    if (mode === 'highway' && store.makasCombo > 0) {
      comboDecayTimerRef.current += dt;
      if (comboDecayTimerRef.current >= 6.5) {
        comboDecayTimerRef.current = 0;
        store.resetMakasCombo();
      }
    }

    baseProgressSRef.current = baseProgressS;
    const hit = stepHighwayTraffic(
      pool,
      liveDriveMotion.laneX,
      playerRoadSpeedKmh,
      activeCar.lengthMeters,
      dt,
      Math.random,
      trafficStepCtx.onNearMiss,
      trafficStepCtx.options,
    );

    let anyBraking = false;
    let anyInTunnel = liveDriveMotion.inTunnel;

    for (let i = 0; i < pool.length; i++) {
      const tc = pool[i];
      if (tc.braking) anyBraking = true;
      const carWorldS = baseProgressS + tc.z;
      if (mode === 'mountain' && isInsideMountainTunnel(carWorldS)) {
        anyInTunnel = true;
      }

      const grp = carGroupRefs.current[i];
      if (grp) {
        // Hide mountain traffic neatly if it reaches the Summit Finish Plaza or behind Start Gate
        const outOfMountainPlay =
          mode === 'mountain' && (carWorldS >= MOUNTAIN_FINISH_S - 35 || carWorldS <= 8);
        grp.visible = !outOfMountainPlay;
        if (!outOfMountainPlay) {
          if (mode === 'mountain') {
            activeMountainRoute.sampleAtWorldS(carWorldS, s);
          } else if (mode === 'topspeed') {
            activeTopSpeedCourse.sampleAtWorldS(carWorldS, s);
          } else {
            activeHighwayCourse.sampleAtWorldS(carWorldS, s);
          }
          const cosH = Math.cos(s.heading);
          const sinH = Math.sin(s.heading);
          const cosB = Math.cos(s.bank);
          const sinB = Math.sin(s.bank);
          grp.position.set(
            s.x + cosH * tc.x * cosB,
            s.y + tc.x * sinB,
            s.z - sinH * tc.x * cosB,
          );
          const dxLane = (laneXs[tc.targetLaneIndex] ?? 0) - tc.x;
          const desiredLaneYaw = Math.abs(dxLane) > 0.08 ? Math.sign(dxLane) * 0.11 : 0;
          const nextLaneYaw = THREE.MathUtils.lerp(
            laneYawOffsetsRef.current[i] ?? 0,
            desiredLaneYaw,
            Math.min(1, dt * 8),
          );
          laneYawOffsetsRef.current[i] = nextLaneYaw;
          grp.rotation.order = 'YXZ';
          grp.rotation.set(-s.grade, s.heading + nextLaneYaw, s.bank);
        }
      }
      const wheels = wheelMatrixRefs.current[i];
      if (wheels) {
        for (let wi = 0; wi < 4; wi++) {
          const wMesh = wheels[wi];
          if (wMesh) wMesh.rotation.x = tc.wheelAngle;
        }
      }
    }

    // Illuminate traffic headlights & taillights dynamically at night, inside tunnels, or when braking!
    const lightsOn = mode === 'highway' || store.nightMode || anyInTunnel;
    const targetHeadInt = lightsOn ? 4.4 : 0.35;
    const targetTailInt = anyBraking ? 7.2 : lightsOn ? 4.6 : 0.55;
    if (sharedMats.headlight.emissiveIntensity !== targetHeadInt) {
      sharedMats.headlight.emissiveIntensity = targetHeadInt;
    }
    if (sharedMats.taillight.emissiveIntensity !== targetTailInt) {
      sharedMats.taillight.emissiveIntensity = targetTailInt;
    }

    if (hit) {
      const liveSpd = Math.round(Math.abs(liveDriveMotion.speedKmh));
      liveDriveMotion.crashShake = 1.0;
      v10Audio.playCrashImpact();
      v10Audio.stop();
      store.triggerCrash({
        impactSpeedKmh: Math.max(10, liveSpd),
        vehicleLabel: hit.label,
        maxSpeedKmh: Math.max(
          liveSpd,
          Math.round(liveDriveMotion.maxSpeedKmh),
        ),
        distanceKm: Number((liveDriveMotion.distanceMeters / 1000).toFixed(2)),
      });
    }
  }, -3);

  return (
    <group name={`${mode}_ai_traffic`} visible={effectiveActive}>
      {initialPool.map((tc, idx) => {
        const arch = TRAFFIC_ARCHETYPES[tc.archetypeIndex];
        return (
          <group
            key={`${mode}-${idx}`}
            ref={(el) => {
              carGroupRefs.current[idx] = el;
            }}
            position={[tc.x, 0, tc.z]}
          >
            {arch.modelUrl && idx < hydratedSlots ? (
              <TrafficGlbErrorBoundary
                fallback={
                  <TrafficVehicleVisual
                    arch={arch}
                    wheelRefs={wheelMatrixRefs.current[idx]}
                    sharedGeos={sharedGeos}
                    sharedMats={sharedMats}
                  />
                }
              >
                <Suspense
                  fallback={
                    <TrafficVehicleVisual
                      arch={arch}
                      wheelRefs={wheelMatrixRefs.current[idx]}
                      sharedGeos={sharedGeos}
                      sharedMats={sharedMats}
                    />
                  }
                >
                  <TrafficGlbVisual arch={arch} sharedGeos={sharedGeos} sharedMats={sharedMats} />
                </Suspense>
              </TrafficGlbErrorBoundary>
            ) : (
              <TrafficVehicleVisual
                arch={arch}
                wheelRefs={wheelMatrixRefs.current[idx]}
                sharedGeos={sharedGeos}
                sharedMats={sharedMats}
              />
            )}
          </group>
        );
      })}
    </group>
  );
});
