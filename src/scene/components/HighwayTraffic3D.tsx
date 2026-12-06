import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getCarById } from '../../config/bmwFleet';
import { v10Audio } from '../../audio/v10EngineAudio';
import { liveDriveMotion, useConfiguratorStore } from '../../store/useConfiguratorStore';
import {
  TRAFFIC_ARCHETYPES,
  createInitialTrafficPool,
  stepHighwayTraffic,
  type TrafficArchetype,
  type TrafficCarState,
} from './highwayTrafficMath';

interface TrafficVehicleMeshProps {
  arch: TrafficArchetype;
  wheelRefs: (THREE.Mesh | null)[];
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

function TrafficVehicleVisual({ arch, wheelRefs, sharedMats }: TrafficVehicleMeshProps) {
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
      {/* 4 Spinning Tires + Alloy Hubs */}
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
          material={sharedMats.tire}
        >
          <cylinderGeometry args={[wheelR, wheelR, wheelW, 14]} />
          <mesh material={sharedMats.rim} position={[0, wx > 0 ? wheelW * 0.46 : -wheelW * 0.46, 0]}>
            <cylinderGeometry args={[wheelR * 0.6, wheelR * 0.6, 0.03, 12]} />
          </mesh>
        </mesh>
      ))}

      {isTruck ? (
        <>
          {/* Commercial Box Truck Cab (front +Z) */}
          <mesh position={[0, wheelR * 0.72 + 0.85, l * 0.33]}>
            <boxGeometry args={[w * 0.92, 1.62, l * 0.29]} />
            <meshStandardMaterial color={arch.bodyColor} roughness={0.36} metalness={0.22} />
          </mesh>
          {/* Cab Windshield */}
          <mesh position={[0, wheelR * 0.72 + 1.18, l * 0.476]} material={sharedMats.glass}>
            <planeGeometry args={[w * 0.82, 0.68]} />
          </mesh>
          {/* Tall Cargo Box (rear -Z) */}
          <mesh position={[0, wheelR * 0.8 + bh * 0.5, -l * 0.14]}>
            <boxGeometry args={[w, bh, l * 0.68]} />
            <meshStandardMaterial color="#edf1f7" roughness={0.48} metalness={0.14} />
          </mesh>
          {/* Logistics Side Stripe */}
          {[-w * 0.504, w * 0.504].map((sx, sIdx) => (
            <mesh
              key={sIdx}
              position={[sx, wheelR * 0.8 + bh * 0.48, -l * 0.14]}
              rotation={[0, sx > 0 ? Math.PI / 2 : -Math.PI / 2, 0]}
            >
              <planeGeometry args={[l * 0.62, 0.24]} />
              <meshStandardMaterial color={arch.accentColor} roughness={0.4} />
            </mesh>
          ))}
          {/* Upper Amber Clearance Roof LEDs (rear & front) */}
          {[-w * 0.42, 0, w * 0.42].map((cx, cIdx) => (
            <mesh
              key={cIdx}
              position={[cx, wheelR * 0.8 + bh - 0.1, -l * 0.484]}
              material={sharedMats.amber}
            >
              <boxGeometry args={[0.14, 0.06, 0.04]} />
            </mesh>
          ))}
          {/* Rear Under-Run Bumper Bar */}
          <mesh position={[0, 0.46, -l * 0.485]} material={sharedMats.trim}>
            <boxGeometry args={[w * 0.94, 0.16, 0.12]} />
          </mesh>
        </>
      ) : (
        <>
          {/* Sculpted Lower Car Body */}
          <mesh position={[0, chassisY, 0]}>
            <boxGeometry args={[w, bh, l]} />
            <meshStandardMaterial
              color={arch.bodyColor}
              metalness={isVan ? 0.24 : 0.68}
              roughness={isVan ? 0.36 : 0.22}
            />
          </mesh>
          {/* Front & Rear Lower Valances / Diffuser */}
          <mesh position={[0, wheelR * 0.68, -l * 0.502]} material={sharedMats.trim}>
            <boxGeometry args={[w * 0.92, 0.18, 0.06]} />
          </mesh>
          <mesh position={[0, wheelR * 0.86, l * 0.502]} material={sharedMats.trim}>
            <boxGeometry args={[w * 0.62, 0.22, 0.05]} />
          </mesh>
          {/* Upper Greenhouse Cabin */}
          <mesh
            position={[
              0,
              chassisY + bh * 0.5 + ch * 0.45,
              isVan ? -l * 0.06 : isSuv ? -l * 0.08 : -l * 0.05,
            ]}
          >
            <boxGeometry
              args={[
                w * (isVan ? 0.94 : 0.84),
                ch,
                l * (isVan ? 0.72 : isSuv ? 0.6 : isCoupe ? 0.44 : 0.5),
              ]}
            />
            <meshStandardMaterial
              color={arch.bodyColor}
              metalness={isVan ? 0.22 : 0.64}
              roughness={0.26}
            />
          </mesh>
          {/* Tinted Wrap-Around Cabin Glass Band */}
          <mesh
            position={[
              0,
              chassisY + bh * 0.5 + ch * 0.42,
              isVan ? -l * 0.06 : isSuv ? -l * 0.08 : -l * 0.05,
            ]}
            material={sharedMats.glass}
          >
            <boxGeometry
              args={[
                w * (isVan ? 0.955 : 0.858),
                ch * 0.7,
                l * (isVan ? 0.735 : isSuv ? 0.615 : isCoupe ? 0.455 : 0.515),
              ]}
            />
          </mesh>
          {/* Side Mirrors */}
          {[-w * 0.53, w * 0.53].map((mx, mIdx) => (
            <mesh key={mIdx} position={[mx, chassisY + bh * 0.46, l * 0.14]} material={sharedMats.trim}>
              <boxGeometry args={[0.14, 0.09, 0.14]} />
            </mesh>
          ))}
          {/* Taxi Illuminated Roof Sign */}
          {kind === 'taxi' && (
            <mesh
              position={[0, chassisY + bh * 0.5 + ch + 0.09, 0.06]}
              material={sharedMats.taxiSign}
            >
              <boxGeometry args={[0.46, 0.14, 0.18]} />
            </mesh>
          )}
          {/* Subtle Sport Coupe Rear Lip Spoiler */}
          {isCoupe && (
            <mesh position={[0, chassisY + bh * 0.5 + 0.06, -l * 0.46]} material={sharedMats.trim}>
              <boxGeometry args={[w * 0.84, 0.06, 0.16]} />
            </mesh>
          )}
        </>
      )}

      {/* Dual Bright Xenon Headlights (Front +Z) */}
      {[-w * 0.33, w * 0.33].map((hx, idx) => (
        <mesh
          key={`hl-${idx}`}
          position={[hx, isTruck ? wheelR * 0.72 + 0.36 : chassisY + 0.06, l * 0.505]}
          material={sharedMats.headlight}
        >
          <boxGeometry args={[0.34, 0.13, 0.04]} />
        </mesh>
      ))}

      {/* Glowing Crimson LED Taillights (Rear -Z) — super crisp night highway visibility! */}
      {[-w * 0.34, w * 0.34].map((tx, idx) => (
        <mesh
          key={`tl-${idx}`}
          position={[tx, isTruck ? 0.62 : chassisY + 0.08, -l * 0.505]}
          material={sharedMats.taillight}
        >
          <boxGeometry args={[isTruck ? 0.28 : 0.42, isTruck ? 0.16 : 0.13, 0.05]} />
        </mesh>
      ))}
      {/* Center High-Mount 3rd LED Brake Strip */}
      {!isTruck && (
        <mesh
          position={[0, chassisY + bh * 0.5 + ch * 0.76, -l * (isSuv || isVan ? 0.39 : 0.31)]}
          material={sharedMats.taillight}
        >
          <boxGeometry args={[0.36, 0.04, 0.04]} />
        </mesh>
      )}
    </group>
  );
}

/**
 * Real-Time 3-Lane Night Highway AI Traffic with Fair Overtaking Gaps & Exact AABB Collision Detection.
 */
export function HighwayTraffic3D() {
  const highwayResetNonce = useConfiguratorStore((s) => s.highwayResetNonce);
  const poolRef = useRef<TrafficCarState[]>(createInitialTrafficPool());
  const carGroupRefs = useRef<(THREE.Group | null)[]>([]);
  const wheelMatrixRefs = useRef<(THREE.Mesh | null)[][]>(
    TRAFFIC_ARCHETYPES.map(() => [null, null, null, null]),
  );

  const sharedMats = useMemo(() => {
    const glass = new THREE.MeshStandardMaterial({
      color: '#0c131d',
      metalness: 0.75,
      roughness: 0.12,
    });
    const tire = new THREE.MeshStandardMaterial({
      color: '#14171c',
      roughness: 0.88,
      metalness: 0.06,
    });
    const rim = new THREE.MeshStandardMaterial({
      color: '#b4becb',
      metalness: 0.85,
      roughness: 0.22,
    });
    const trim = new THREE.MeshStandardMaterial({
      color: '#181c22',
      roughness: 0.65,
      metalness: 0.25,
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
    };
  }, [sharedMats]);

  // Reset traffic cleanly ahead on Highway entry or "Yeniden Başlat"
  useEffect(() => {
    const fresh = createInitialTrafficPool();
    poolRef.current = fresh;
    for (let i = 0; i < fresh.length; i++) {
      const grp = carGroupRefs.current[i];
      if (grp) {
        grp.position.set(fresh[i].x, 0, fresh[i].z);
      }
    }
  }, [highwayResetNonce]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const store = useConfiguratorStore.getState();
    if (store.drivingMode !== 'highway' || store.crashed) {
      return;
    }

    const activeCar = getCarById(store.activeCarId);
    const pool = poolRef.current;
    const hit = stepHighwayTraffic(
      pool,
      liveDriveMotion.laneX,
      store.speedKmh,
      activeCar.lengthMeters,
      dt,
    );

    for (let i = 0; i < pool.length; i++) {
      const tc = pool[i];
      const grp = carGroupRefs.current[i];
      if (grp) {
        grp.position.set(tc.x, 0, tc.z);
      }
      const wheels = wheelMatrixRefs.current[i];
      if (wheels) {
        for (let wi = 0; wi < 4; wi++) {
          const wMesh = wheels[wi];
          if (wMesh) wMesh.rotation.x = tc.wheelAngle;
        }
      }
    }

    if (hit) {
      liveDriveMotion.crashShake = 1.0;
      v10Audio.playCrashImpact();
      v10Audio.stop();
      store.triggerCrash({
        impactSpeedKmh: Math.max(10, Math.round(store.speedKmh)),
        vehicleLabel: hit.label,
        maxSpeedKmh: Math.max(Math.round(store.speedKmh), Math.round(liveDriveMotion.maxSpeedKmh)),
        distanceKm: Number((liveDriveMotion.distanceMeters / 1000).toFixed(2)),
      });
    }
  });

  return (
    <group name="highway_ai_traffic">
      {TRAFFIC_ARCHETYPES.map((arch, idx) => (
        <group
          key={idx}
          ref={(el) => {
            carGroupRefs.current[idx] = el;
          }}
          position={[poolRef.current[idx]?.x ?? 0, 0, poolRef.current[idx]?.z ?? 50]}
        >
          <TrafficVehicleVisual
            arch={arch}
            wheelRefs={wheelMatrixRefs.current[idx]}
            sharedMats={sharedMats}
          />
        </group>
      ))}
    </group>
  );
}
