import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { BmwCarSpec } from '../../config/bmwFleet';

interface LicensePlate3DProps {
  plateText: string;
  car: BmwCarSpec;
}

function buildTurkishPlateTexture(plateText: string): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 224;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Brushed reflective white aluminum plate base
  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  grad.addColorStop(0, '#f7f9fc');
  grad.addColorStop(0.5, '#eef2f6');
  grad.addColorStop(1, '#dde3ec');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle horizontal brushed aluminum micro-lines
  ctx.fillStyle = 'rgba(0, 0, 0, 0.018)';
  for (let y = 0; y < canvas.height; y += 4) {
    ctx.fillRect(0, y, canvas.width, 1);
  }

  // Official TR Cobalt Blue left euro-band
  ctx.fillStyle = '#003594';
  ctx.fillRect(10, 10, 108, canvas.height - 20);

  // Crisp white "TR" lettering inside blue band
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 56px "Space Grotesk", "Arial Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('TR', 64, canvas.height - 62);

  // Small subtle crescent-star / hologram security mark at top of blue strip
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(64, 58, 18, 0, Math.PI * 2);
  ctx.stroke();

  // Official embossed black outer rim
  ctx.strokeStyle = '#10141a';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, canvas.width - 10, canvas.height - 10);

  // Embossed plate registration text (DIN 1451 / Turkish license plate style)
  const cleanText = (plateText.trim() || '06 AA 1107').toUpperCase();
  ctx.font = '800 132px "JetBrains Mono", "Arial Narrow", "Impact", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Subtle metallic bevel highlight + drop shadow for real stamped look
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.fillText(cleanText, 566, 114, 840);
  ctx.fillStyle = '#0e1117';
  ctx.fillText(cleanText, 566, 118, 840);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function getPlateMountOffsets(car: BmwCarSpec): {
  frontPos: [number, number, number];
  frontTiltX: number;
  rearPos: [number, number, number];
  rearTiltX: number;
  scale: number;
} {
  const halfLen = car.lengthMeters * 0.5;
  const isSuv = car.id === 'g63-amg';
  const isPorsche = car.seriesGroup === 'porsche_911';
  const isLowSports = isPorsche || car.id === 'amg-gtr' || car.id === 'rx7-fd' || car.id === 'supra-mk4';

  // G63 W463A has a rear spare wheel sticking past the bumper; seat rear plate flush in the lower bumper recess!
  if (isSuv) {
    return {
      frontPos: [0, 0.54, halfLen + 0.02],
      frontTiltX: -0.02,
      rearPos: [0, 0.44, -halfLen + 0.22],
      rearTiltX: -0.02,
      scale: 0.96,
    };
  }

  const frontY = car.id === 'rx7-fd' ? 0.28 : isLowSports ? 0.34 : 0.44;
  const rearY =
    car.id === 'supra-mk4'
      ? 0.54
      : car.id === 'g82-m4' || car.id === 'f82-m4'
        ? 0.68
        : car.id === 'porsche-992'
          ? 0.52
          : isLowSports
            ? 0.48
            : 0.66;
  const frontZ = halfLen + 0.015;
  const rearZ = -halfLen - 0.01;

  return {
    frontPos: [0, frontY, frontZ],
    frontTiltX: isLowSports ? -0.08 : -0.03,
    rearPos: [0, rearY, rearZ],
    rearTiltX: -0.05,
    scale: 0.96,
  };
}

function PlateAssembly({
  texture,
  position,
  rotation,
  scale,
}: {
  texture: THREE.CanvasTexture | null;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: number;
}) {
  return (
    <group position={position} rotation={rotation} scale={scale}>
      {/* Matte Black Slim Dealership License Plate Frame */}
      <mesh castShadow>
        <boxGeometry args={[0.538, 0.128, 0.012]} />
        <meshStandardMaterial color="#101318" roughness={0.55} metalness={0.18} />
      </mesh>
      {/* Embossed Aluminum TR Plate Face */}
      <mesh position={[0, 0.003, 0.007]}>
        <planeGeometry args={[0.52, 0.112]} />
        <meshStandardMaterial
          map={texture}
          color="#ffffff"
          roughness={0.3}
          metalness={0.22}
          envMapIntensity={1.0}
        />
      </mesh>
    </group>
  );
}

/**
 * Authentic Front & Rear 3D Turkish Embossed License Plates (default: 06 AA 1107)
 * Mounted directly on the sprung chassis so they move seamlessly with Air Ride.
 */
export function LicensePlate3D({ plateText, car }: LicensePlate3DProps) {
  const texture = useMemo(() => buildTurkishPlateTexture(plateText), [plateText]);

  useEffect(() => {
    return () => {
      texture?.dispose();
    };
  }, [texture]);

  const mount = useMemo(() => getPlateMountOffsets(car), [car]);

  return (
    <group name="license_plate_3d_group">
      {/* Front License Plate (+Z facing forward) */}
      <PlateAssembly
        texture={texture}
        position={mount.frontPos}
        rotation={[mount.frontTiltX, 0, 0]}
        scale={mount.scale}
      />
      {/* Rear License Plate (-Z facing rearward) */}
      <PlateAssembly
        texture={texture}
        position={mount.rearPos}
        rotation={[mount.rearTiltX, Math.PI, 0]}
        scale={mount.scale}
      />
    </group>
  );
}
