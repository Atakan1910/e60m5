import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useConfiguratorStore } from '../../store/useConfiguratorStore';

/**
 * Interior Cabin Ambient Lighting (Dashboard strip, door-card strips, & footwells).
 * Strictly inside the passenger cabin — NO underglow ("alt ışık") per user instruction.
 */
export function CabinAmbientLight3D({ lengthScale = 1 }: { lengthScale?: number }) {
  const ambientLightOn = useConfiguratorStore((s) => s.ambientLightOn);
  const ambientLightColor = useConfiguratorStore((s) => s.ambientLightColor);
  const nightMode = useConfiguratorStore((s) => s.nightMode);

  const stripMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#ff8a1e',
        emissive: '#ff8a1e',
        emissiveIntensity: 2.8,
        roughness: 0.2,
        toneMapped: false,
      }),
    [],
  );

  useEffect(() => {
    stripMat.color.set(ambientLightColor);
    stripMat.emissive.set(ambientLightColor);
    stripMat.emissiveIntensity = nightMode ? 3.2 : 1.5;
    stripMat.needsUpdate = true;
  }, [ambientLightColor, nightMode, stripMat]);

  useEffect(() => {
    return () => {
      stripMat.dispose();
    };
  }, [stripMat]);

  if (!ambientLightOn) return null;

  const s = Math.max(0.85, Math.min(1.12, lengthScale));

  return (
    <group name="cabin_ambient_light_3d" scale={[s, 1, s]}>
      {/* Dashboard Horizontal Ambient Light Blade */}
      <mesh position={[0, 0.84, 0.56]} material={stripMat}>
        <boxGeometry args={[1.18, 0.011, 0.016]} />
      </mesh>
      {/* Left & Right Door-Card Interior Ambient Piping */}
      <mesh position={[0.64, 0.78, 0.08]} material={stripMat}>
        <boxGeometry args={[0.012, 0.01, 0.92]} />
      </mesh>
      <mesh position={[-0.64, 0.78, 0.08]} material={stripMat}>
        <boxGeometry args={[0.012, 0.01, 0.92]} />
      </mesh>
      {/* Center Console Twin Ambient Rails */}
      <mesh position={[0.13, 0.56, 0.14]} material={stripMat}>
        <boxGeometry args={[0.01, 0.008, 0.72]} />
      </mesh>
      <mesh position={[-0.13, 0.56, 0.14]} material={stripMat}>
        <boxGeometry args={[0.01, 0.008, 0.72]} />
      </mesh>
      {/* Soft Cabin Interior Illumination (Visible through cabin windows & Seat POVs, zero floor spill) */}
      <pointLight
        position={[0, 0.82, 0.15]}
        color={ambientLightColor}
        intensity={nightMode ? 1.55 : 0.6}
        distance={1.65}
        decay={2}
      />
      <pointLight
        position={[0, 0.42, 0.42]}
        color={ambientLightColor}
        intensity={nightMode ? 0.95 : 0.35}
        distance={1.15}
        decay={2}
      />
    </group>
  );
}
