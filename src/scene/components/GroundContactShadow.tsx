import { memo, useMemo } from 'react';
import * as THREE from 'three';
import { getCarById, type BmwCarId } from '../../config/bmwFleet';
import { useConfiguratorStore } from '../../store/useConfiguratorStore';

let cachedShadowTex: THREE.CanvasTexture | null = null;

function getSoftVehicleShadowTexture(): THREE.CanvasTexture | null {
  if (cachedShadowTex) return cachedShadowTex;
  if (typeof document === 'undefined') return null;

  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, w, h);

  // 1. Wide soft ambient occlusion penumbra around entire vehicle footprint
  ctx.save();
  ctx.translate(w * 0.5, h * 0.5);
  ctx.scale(0.88, 0.95);
  const outer = ctx.createRadialGradient(0, 0, 20, 0, 0, 128);
  outer.addColorStop(0.0, 'rgba(0, 0, 0, 0.82)');
  outer.addColorStop(0.42, 'rgba(0, 0, 0, 0.56)');
  outer.addColorStop(0.74, 'rgba(0, 0, 0, 0.18)');
  outer.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = outer;
  ctx.fillRect(-140, -260, 280, 520);
  ctx.restore();

  // 2. Deeper crisp underbody chassis core shadow (anchors car firmly to asphalt)
  ctx.save();
  ctx.translate(w * 0.5, h * 0.5);
  ctx.scale(0.66, 0.84);
  const core = ctx.createRadialGradient(0, 0, 8, 0, 0, 118);
  core.addColorStop(0.0, 'rgba(0, 0, 0, 0.92)');
  core.addColorStop(0.55, 'rgba(0, 0, 0, 0.62)');
  core.addColorStop(0.85, 'rgba(0, 0, 0, 0.16)');
  core.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = core;
  ctx.fillRect(-130, -240, 260, 480);
  ctx.restore();

  // 3. Four deep tire contact-patch AO pools (front & rear wheel contact grounding)
  const wheels: [number, number][] = [
    [w * 0.25, h * 0.24],
    [w * 0.75, h * 0.24],
    [w * 0.25, h * 0.76],
    [w * 0.75, h * 0.76],
  ];
  for (const [wx, wy] of wheels) {
    ctx.save();
    ctx.translate(wx, wy);
    ctx.scale(0.76, 1.38);
    const wg = ctx.createRadialGradient(0, 0, 2, 0, 0, 36);
    wg.addColorStop(0.0, 'rgba(0, 0, 0, 0.94)');
    wg.addColorStop(0.45, 'rgba(0, 0, 0, 0.52)');
    wg.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = wg;
    ctx.beginPath();
    ctx.arc(0, 0, 36, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  cachedShadowTex = tex;
  return tex;
}

interface GroundContactShadowProps {
  carKey?: string;
  opacity?: number;
  y?: number;
}

/**
 * Zero-FBO, zero-shader-recompile procedural ambient-occlusion contact shadow decal.
 * Subscribes directly to activeCarId so parent venues NEVER re-render on car switches!
 */
export const GroundContactShadow = memo(function GroundContactShadow({
  carKey,
  opacity = 0.78,
  y = 0.002,
}: GroundContactShadowProps) {
  const storeCarId = useConfiguratorStore((s) => s.activeCarId);
  const shadowTex = useMemo(() => getSoftVehicleShadowTexture(), []);
  const car = getCarById((carKey ?? storeCarId) as BmwCarId);
  const lengthScale = Math.max(4.4, car.lengthMeters * 1.18);
  const widthScale = car.lengthMeters >= 4.9 ? 2.82 : 2.62;

  if (!shadowTex) return null;

  return (
    <mesh
      name="ground_contact_shadow"
      position={[0, y, 0]}
      rotation={[-Math.PI / 2, 0, 0]}
      scale={[widthScale, lengthScale, 1]}
      renderOrder={1}
    >
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial
        map={shadowTex}
        transparent
        opacity={opacity}
        depthWrite={false}
        polygonOffset
        polygonOffsetFactor={-1}
      />
    </mesh>
  );
});
