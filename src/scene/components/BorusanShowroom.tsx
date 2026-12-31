import { memo, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { QualityMode } from '../../store/useConfiguratorStore';
import {
  BmwDealershipPylon3D,
  BorusanFasciaSign3D,
  buildBmwRoundelFaceTexture,
} from './BorusanSignage3D';
import { getPbrProps } from '../pbrTextures';

const _borusanDummy = new THREE.Object3D();

interface BorusanShowroomProps {
  nightMode: boolean;
  qualityMode: QualityMode;
  wetFloor?: boolean;
  active?: boolean;
}

const borusanAsphaltCache = new Map<string, THREE.CanvasTexture>();
let borusanRoughCache: THREE.CanvasTexture | null = null;
let borusanBumpCache: THREE.CanvasTexture | null = null;
let borusanBannerCache: THREE.CanvasTexture | null = null;

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  return [c, ctx];
}

function buildAsphaltTexture(nightMode: boolean): THREE.CanvasTexture | null {
  const key = nightMode ? 'night' : 'day';
  const cached = borusanAsphaltCache.get(key);
  if (cached) return cached;

  const size = 512;
  const pair = makeCanvas(size, size);
  if (!pair) return null;
  const [canvas, ctx] = pair;

  // Fine-grain architectural dealership forecourt asphalt via single ImageData write (zero stutter!)
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const baseR = nightMode ? 18 : 54;
  const baseG = nightMode ? 21 : 60;
  const baseB = nightMode ? 27 : 70;
  const spread = nightMode ? 22 : 34;
  let seed = nightMode ? 1337 : 7331;
  for (let i = 0; i < data.length; i += 4) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const jitter = ((seed >>> 24) / 255 - 0.5) * spread;
    data[i] = Math.max(0, Math.min(255, baseR + jitter));
    data[i + 1] = Math.max(0, Math.min(255, baseG + jitter));
    data[i + 2] = Math.max(0, Math.min(255, baseB + jitter));
    data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);

  // Subtle paving expansion joints
  ctx.strokeStyle = nightMode ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 1.5;
  for (let p = 128; p < size; p += 128) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.anisotropy = 4;
  borusanAsphaltCache.set(key, tex);
  return tex;
}

function buildAsphaltRoughnessTexture(): THREE.CanvasTexture | null {
  if (borusanRoughCache) return borusanRoughCache;
  const size = 512;
  const pair = makeCanvas(size, size);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  let seed = 41927;
  for (let y = 0; y < size; y++) {
    const tireBand =
      Math.exp(-Math.pow(((y / size) - 0.32) / 0.11, 2)) +
      Math.exp(-Math.pow(((y / size) - 0.68) / 0.11, 2));
    for (let x = 0; x < size; x++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const grain = ((seed >>> 24) & 31) - 15;
      const patch = Math.sin(x * 0.025 + y * 0.018) * 14 + Math.cos(x * 0.014 - y * 0.031) * 10;
      const v = Math.max(105, Math.min(246, Math.round(208 - tireBand * 26 + patch + grain)));
      const i = (y * size + x) * 4;
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.anisotropy = 4;
  borusanRoughCache = tex;
  return tex;
}

function buildAsphaltBumpTexture(): THREE.CanvasTexture | null {
  if (borusanBumpCache) return borusanBumpCache;
  const size = 512;
  const pair = makeCanvas(size, size);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  let seed = 91813;
  for (let i = 0; i < data.length; i += 4) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const g = ((seed >>> 24) & 63) - 32;
    const v = Math.max(0, Math.min(255, 128 + g));
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.anisotropy = 4;
  borusanBumpCache = tex;
  return tex;
}

function getBannerTexture(): THREE.CanvasTexture | null {
  if (borusanBannerCache) return borusanBannerCache;
  const flagRoundel = buildBmwRoundelFaceTexture(true);
  const roundelCanvas =
    flagRoundel?.image instanceof HTMLCanvasElement ? flagRoundel.image : null;
  const tex = buildBannerTexture(roundelCanvas);
  flagRoundel?.dispose();
  if (tex) borusanBannerCache = tex;
  return tex;
}

function buildBannerTexture(roundelCanvas: HTMLCanvasElement | null): THREE.CanvasTexture | null {
  const pair = makeCanvas(256, 512);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  ctx.scale(1, 512 / 768);

  // Sleek white-and-anthracite BMW CI vertical forecourt flag
  ctx.fillStyle = '#f2f5f9';
  ctx.fillRect(0, 0, 256, 260);
  ctx.fillStyle = '#151c28';
  ctx.fillRect(0, 260, 256, 508);

  if (roundelCanvas) {
    // Draw exact 1:1 circular BMW roundel centered inside top white flag block
    ctx.drawImage(roundelCanvas, 44, 46, 168, 168);
  }

  ctx.save();
  ctx.translate(128, 520);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#e8eef6';
  ctx.font = '600 34px "Space Grotesk", Arial, sans-serif';
  ctx.fillText('BORUSAN', 0, 0);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export const BorusanShowroom = memo(function BorusanShowroom({
  nightMode,
  wetFloor = false,
  active = true,
}: BorusanShowroomProps) {
  const textures = useMemo(() => {
    const asphalt = buildAsphaltTexture(nightMode);
    const rough = buildAsphaltRoughnessTexture();
    const bump = buildAsphaltBumpTexture();
    const banner = getBannerTexture();
    return { asphalt, rough, bump, banner };
  }, [nightMode]);

  const mullionColor = nightMode ? '#1e2633' : '#334155';
  const concreteCurbColor = nightMode ? '#4a5260' : '#b2bac4';
  const parkingLineColor = nightMode ? '#cbd4e0' : '#e2e8f0';
  const floorColor = wetFloor
    ? nightMode
      ? '#161c26'
      : '#3e4856'
    : nightMode
      ? '#242a36'
      : '#6e7682';
  const floorRoughness = wetFloor ? 0.16 : nightMode ? 0.42 : 0.86;
  const floorMetalness = wetFloor ? 0.42 : nightMode ? 0.2 : 0.04;
  const floorEnvIntensity = wetFloor ? 1.65 : nightMode ? 1.15 : 0.65;

  // InstancedMesh refs collapsing ~85 static architectural/landscaping meshes into 6 GPU draw calls!
  const matteBoxesRef = useRef<THREE.InstancedMesh>(null);
  const metalBoxesRef = useRef<THREE.InstancedMesh>(null);
  const cylsRef = useRef<THREE.InstancedMesh>(null);
  const glowBoxesRef = useRef<THREE.InstancedMesh>(null);
  const cypressRef = useRef<THREE.InstancedMesh>(null);
  const ornamentRef = useRef<THREE.InstancedMesh>(null);

  const instAssets = useMemo(() => {
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const unitCyl = new THREE.CylinderGeometry(1, 1, 1, 12);
    const unitCone = new THREE.ConeGeometry(1, 1, 8);
    const unitDodec = new THREE.DodecahedronGeometry(1, 1);

    const matteMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('concrete'),
      roughness: 0.88,
      metalness: 0.0,
    });
    const metalMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('metal'),
      roughness: 0.25,
      metalness: 0.85,
    });
    const cylMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('metal'),
      roughness: 0.26,
      metalness: 0.85,
    });
    const glowMat = new THREE.MeshStandardMaterial({
      color: '#fff6e8',
      emissive: '#ffe2ba',
      emissiveIntensity: 1.8,
      toneMapped: false,
    });
    const foliageMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('foliage', { useBumpInsteadOfNormal: true }),
      roughness: 0.88,
      metalness: 0.0,
    });

    return {
      unitBox,
      unitCyl,
      unitCone,
      unitDodec,
      matteMat,
      metalMat,
      cylMat,
      glowMat,
      foliageMat,
      matteArgs: [unitBox, matteMat, 28] as [THREE.BufferGeometry, THREE.Material, number],
      metalArgs: [unitBox, metalMat, 24] as [THREE.BufferGeometry, THREE.Material, number],
      cylArgs: [unitCyl, cylMat, 20] as [THREE.BufferGeometry, THREE.Material, number],
      glowArgs: [unitBox, glowMat, 19] as [THREE.BufferGeometry, THREE.Material, number],
      cypressArgs: [unitCone, foliageMat, 10] as [THREE.BufferGeometry, THREE.Material, number],
      ornamentArgs: [unitDodec, foliageMat, 4] as [THREE.BufferGeometry, THREE.Material, number],
    };
  }, []);

  useEffect(() => {
    return () => {
      instAssets.unitBox.dispose();
      instAssets.unitCyl.dispose();
      instAssets.unitCone.dispose();
      instAssets.unitDodec.dispose();
      instAssets.matteMat.dispose();
      instAssets.metalMat.dispose();
      instAssets.cylMat.dispose();
      instAssets.glowMat.dispose();
      instAssets.foliageMat.dispose();
    };
  }, [instAssets]);

  useEffect(() => {
    const col = new THREE.Color();
    instAssets.glowMat.emissiveIntensity = nightMode ? 2.2 : 0.45;

    // 1. Matte architectural boxes (28 instances)
    if (matteBoxesRef.current) {
      let i = 0;
      const pushMatte = (x: number, y: number, z: number, sx: number, sy: number, sz: number, hex: string) => {
        _borusanDummy.position.set(x, y, z);
        _borusanDummy.rotation.set(0, 0, 0);
        _borusanDummy.scale.set(sx, sy, sz);
        _borusanDummy.updateMatrix();
        matteBoxesRef.current!.setMatrixAt(i, _borusanDummy.matrix);
        matteBoxesRef.current!.setColorAt(i, col.set(hex));
        i++;
      };
      [-7.2, -4.4, -1.65, 1.65, 4.4, 7.2].forEach((x) =>
        pushMatte(x, 0.004, -0.15, 0.11, 0.006, 5.4, parkingLineColor),
      );
      pushMatte(0, 0.004, 2.55, 14.5, 0.006, 0.11, parkingLineColor);
      [-5.8, -3.02, 0, 3.02, 5.8].forEach((x) =>
        pushMatte(x, 0.055, -2.72, 1.65, 0.11, 0.18, concreteCurbColor),
      );
      pushMatte(0, 0.08, -7.8, 36, 0.16, 6.2, nightMode ? '#2b323e' : '#cfd6e0');
      pushMatte(0, 0.085, -4.68, 36, 0.17, 0.18, concreteCurbColor);
      pushMatte(0, 2.96, -13.4, 28, 5.6, 4.6, nightMode ? '#141a24' : '#c6cdd6');
      pushMatte(0, 2.76, -11.12, 18.6, 0.22, 1.2, nightMode ? '#1c2330' : '#cfd7e2');
      const planterCol = nightMode ? '#222936' : '#586270';
      const hedgeCol = nightMode ? '#192b1f' : '#2d4b37';
      [
        [-10.5, -5.9],
        [-4.5, -6.1],
        [5.2, -6.1],
        [12.2, -5.9],
      ].forEach(([px, pz]) => {
        pushMatte(px, 0.44, pz, 1.45, 0.56, 0.85, planterCol);
        pushMatte(px, 0.88, pz, 1.32, 0.42, 0.72, hedgeCol);
      });
      pushMatte(-15.2, 0.42, -2.5, 0.42, 0.84, 24, nightMode ? '#222936' : '#96a0ac');
      pushMatte(-15.2, 0.96, -2.5, 0.48, 0.12, 24, nightMode ? '#394352' : '#b8c1cc');
      pushMatte(-14.65, 0.52, -2.5, 0.68, 1.04, 23.2, nightMode ? '#142419' : '#2a4834');
      pushMatte(-24, 3.6, -24, 16, 7.2, 6, nightMode ? '#0f1624' : '#aeb8c4');
      matteBoxesRef.current.instanceMatrix.needsUpdate = true;
      if (matteBoxesRef.current.instanceColor) matteBoxesRef.current.instanceColor.needsUpdate = true;
    }

    // 2. Metallic architectural boxes (24 instances)
    if (metalBoxesRef.current) {
      let i = 0;
      const pushMetal = (x: number, y: number, z: number, sx: number, sy: number, sz: number, hex: string) => {
        _borusanDummy.position.set(x, y, z);
        _borusanDummy.rotation.set(0, 0, 0);
        _borusanDummy.scale.set(sx, sy, sz);
        _borusanDummy.updateMatrix();
        metalBoxesRef.current!.setMatrixAt(i, _borusanDummy.matrix);
        metalBoxesRef.current!.setColorAt(i, col.set(hex));
        i++;
      };
      [-9.6, -7.2, -4.8, -2.4, 0, 2.4, 4.8, 7.2, 9.6].forEach((mx) =>
        pushMetal(mx, 2.76, -10.74, 0.13, 5.2, 0.18, mullionColor),
      );
      [0.26, 2.78, 5.31].forEach((my) =>
        pushMetal(0, my, -10.74, 19.4, 0.14, 0.2, mullionColor),
      );
      const wingCol = nightMode ? '#9aa6b6' : '#e6ebf2';
      [-11.8, 11.8].forEach((wx) => {
        pushMetal(wx, 2.86, -10.85, 4.4, 5.4, 0.5, wingCol);
        [-1.35, 0, 1.35].forEach((sy) =>
          pushMetal(wx, 2.86 + sy, -10.595, 4.38, 0.025, 0.01, '#161c26'),
        );
      });
      pushMetal(0, 2.71, -9.55, 6.2, 0.2, 2.5, '#1c2432');
      [-10.4, 5.2, 10.6].forEach((lx) =>
        pushMetal(lx, 5.42, -4.73, 0.24, 0.08, 0.92, '#1a202c'),
      );
      metalBoxesRef.current.instanceMatrix.needsUpdate = true;
      if (metalBoxesRef.current.instanceColor) metalBoxesRef.current.instanceColor.needsUpdate = true;
    }

    // 3. Cylinders (20 instances)
    if (cylsRef.current) {
      let i = 0;
      const pushCyl = (x: number, y: number, z: number, r: number, h: number, hex: string) => {
        _borusanDummy.position.set(x, y, z);
        _borusanDummy.rotation.set(0, 0, 0);
        _borusanDummy.scale.set(r, h, r);
        _borusanDummy.updateMatrix();
        cylsRef.current!.setMatrixAt(i, _borusanDummy.matrix);
        cylsRef.current!.setColorAt(i, col.set(hex));
        i++;
      };
      const colHex = nightMode ? '#273040' : '#d6dde6';
      [-6.2, -2.1, 2.1, 6.2].forEach((cx) => pushCyl(cx, 2.76, -11.2, 0.16, 5.0, colHex));
      [-10.4, 5.2, 10.6].forEach((lx) => pushCyl(lx, 2.81, -5.15, 0.068, 5.3, '#1f2633'));
      [-8.4, -3.5, 2.8, 8.0].forEach((bx) => {
        pushCyl(bx, 0.58, -4.95, 0.07, 0.84, '#1e2532');
        pushCyl(bx, 1.0, -4.95, 0.072, 0.06, '#181e28');
      });
      [7.6, 9.2, 10.8].forEach((fx) => pushCyl(fx, 3.36, -5.4, 0.044, 6.4, '#c4cdd9'));
      [
        [-10.5, -5.9],
        [12.2, -5.9],
      ].forEach(([px, pz]) => pushCyl(px, 1.51, pz, 0.05, 0.9, '#3b2f26'));
      cylsRef.current.instanceMatrix.needsUpdate = true;
      if (cylsRef.current.instanceColor) cylsRef.current.instanceColor.needsUpdate = true;
    }

    // 4. Emissive architectural lights (19 instances)
    if (glowBoxesRef.current) {
      let i = 0;
      const pushGlow = (x: number, y: number, z: number, sx: number, sy: number, sz: number, hex: string) => {
        _borusanDummy.position.set(x, y, z);
        _borusanDummy.rotation.set(0, 0, 0);
        _borusanDummy.scale.set(sx, sy, sz);
        _borusanDummy.updateMatrix();
        glowBoxesRef.current!.setMatrixAt(i, _borusanDummy.matrix);
        glowBoxesRef.current!.setColorAt(i, col.set(hex));
        i++;
      };
      [-6, -2, 2, 6].forEach((lx) => {
        pushGlow(lx, 2.44, -11.15, 2.6, 0.055, 0.16, '#fff6e8');
        pushGlow(lx, 4.98, -11.15, 2.6, 0.055, 0.16, '#f4f8ff');
      });
      pushGlow(0, 2.71, -8.29, 6.15, 0.045, 0.03, '#eef6ff');
      [-2.0, 0, 2.0].forEach((dx) => pushGlow(dx, 2.605, -9.35, 0.22, 0.015, 0.22, '#fff4e0'));
      [-10.4, 5.2, 10.6].forEach((lx) => pushGlow(lx, 5.37, -4.59, 0.18, 0.02, 0.54, '#fff6e8'));
      [-8.4, -3.5, 2.8, 8.0].forEach((bx) => pushGlow(bx, 0.92, -4.95, 0.142, 0.08, 0.142, '#fff4e2'));
      glowBoxesRef.current.instanceMatrix.needsUpdate = true;
      if (glowBoxesRef.current.instanceColor) glowBoxesRef.current.instanceColor.needsUpdate = true;
    }

    // 5. Distant cypress treeline cones (10 instances)
    if (cypressRef.current) {
      let i = 0;
      const c1 = nightMode ? '#0e1d15' : '#244130';
      const c2 = nightMode ? '#112419' : '#2b4c38';
      [
        [-16.4, -12.5, 1.35],
        [-16.8, -8.8, 1.15],
        [-16.6, -5.2, 1.25],
        [-16.5, -1.6, 1.1],
        [-16.7, 2.2, 1.3],
      ].forEach(([tx, tz, sc]) => {
        _borusanDummy.position.set(tx, 1.85 * sc, tz);
        _borusanDummy.rotation.set(0, 0, 0);
        _borusanDummy.scale.set(0.72 * sc, 3.4 * sc, 0.72 * sc);
        _borusanDummy.updateMatrix();
        cypressRef.current!.setMatrixAt(i, _borusanDummy.matrix);
        cypressRef.current!.setColorAt(i, col.set(c1));
        i++;

        _borusanDummy.position.set(tx + 0.22 * sc, 1.4 * sc, tz + 0.45 * sc);
        _borusanDummy.scale.set(0.58 * sc, 2.6 * sc, 0.58 * sc);
        _borusanDummy.updateMatrix();
        cypressRef.current!.setMatrixAt(i, _borusanDummy.matrix);
        cypressRef.current!.setColorAt(i, col.set(c2));
        i++;
      });
      cypressRef.current.instanceMatrix.needsUpdate = true;
      if (cypressRef.current.instanceColor) cypressRef.current.instanceColor.needsUpdate = true;
    }

    // 6. Ornamental tree crowns (4 instances)
    if (ornamentRef.current) {
      let i = 0;
      const o1 = nightMode ? '#16281c' : '#294834';
      const o2 = nightMode ? '#1c3323' : '#31543d';
      [
        [-10.5, -5.9],
        [12.2, -5.9],
      ].forEach(([px, pz]) => {
        _borusanDummy.position.set(px, 2.11, pz);
        _borusanDummy.rotation.set(0, 0, 0);
        _borusanDummy.scale.setScalar(0.48);
        _borusanDummy.updateMatrix();
        ornamentRef.current!.setMatrixAt(i, _borusanDummy.matrix);
        ornamentRef.current!.setColorAt(i, col.set(o1));
        i++;

        _borusanDummy.position.set(px + 0.24, 2.38, pz + 0.12);
        _borusanDummy.scale.setScalar(0.32);
        _borusanDummy.updateMatrix();
        ornamentRef.current!.setMatrixAt(i, _borusanDummy.matrix);
        ornamentRef.current!.setColorAt(i, col.set(o2));
        i++;
      });
      ornamentRef.current.instanceMatrix.needsUpdate = true;
      if (ornamentRef.current.instanceColor) ornamentRef.current.instanceColor.needsUpdate = true;
    }
  }, [instAssets, nightMode, mullionColor, concreteCurbColor, parkingLineColor]);

  return (
    <group visible={active}>
      {/* ==================== 1. OPEN DEALERSHIP PARKING LOT ASPHALT ==================== */}
      {/* Single permanently mounted PBR asphalt (Albedo + Roughness + Bump micro-aggregate) -> 0ms stall! */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.005, 0]} receiveShadow>
        <planeGeometry args={[90, 90]} />
        <meshStandardMaterial
          map={textures.asphalt}
          roughnessMap={textures.rough ?? undefined}
          bumpMap={textures.bump ?? undefined}
          bumpScale={0.015}
          color={floorColor}
          roughness={floorRoughness}
          metalness={floorMetalness}
          envMapIntensity={floorEnvIntensity}
        />
      </mesh>

      {/* ==================== 2. INSTANCED ARCHITECTURAL SHELL, PARKING BAY, LAMPS & TREES (6 DRAW CALLS!) ==================== */}
      <instancedMesh ref={matteBoxesRef} args={instAssets.matteArgs} frustumCulled={false} />
      <instancedMesh ref={metalBoxesRef} args={instAssets.metalArgs} frustumCulled={false} />
      <instancedMesh ref={cylsRef} args={instAssets.cylArgs} frustumCulled={false} />
      <instancedMesh ref={glowBoxesRef} args={instAssets.glowArgs} frustumCulled={false} />
      <instancedMesh ref={cypressRef} args={instAssets.cypressArgs} frustumCulled={false} />
      <instancedMesh ref={ornamentRef} args={instAssets.ornamentArgs} frustumCulled={false} />

      {/* ==================== 3. DEALERSHIP INTERIOR GALLERY, GLASS FACADE & SIGNAGE ==================== */}
      <group position={[0, 0.16, -10.8]}>
        {/* Warm Illuminated Interior Showroom Gallery Behind the Glass Facade */}
        <mesh position={[0, 2.65, -0.5]}>
          <planeGeometry args={[18.8, 5.0]} />
          <meshStandardMaterial
            {...getPbrProps('studio_plaster', { useBumpInsteadOfNormal: true })}
            color={nightMode ? '#2a241f' : '#eef2f7'}
            emissive={nightMode ? '#ffcf96' : '#dce6f2'}
            emissiveIntensity={nightMode ? 0.36 : 0.16}
            roughness={0.86}
          />
        </mesh>

        {/* 2-Story Floor-to-Ceiling Structural Glass Curtain Wall */}
        <mesh position={[0, 2.6, 0]}>
          <planeGeometry args={[19.2, 5.2]} />
          <meshStandardMaterial
            color={nightMode ? '#0e1a2c' : '#9cc2e6'}
            roughness={0.07}
            metalness={0.34}
            transparent
            opacity={nightMode ? 0.54 : 0.44}
          />
        </mesh>

        {/* Authentic 3D BMW CI Rooftop Fascia + Protruding White Brand Cube + 3D BORUSAN OTOMOTİV Kutu Harf */}
        <BorusanFasciaSign3D nightMode={nightMode} />
      </group>

      {/* ==================== 4. REALISTIC BMW CI ANODIZED SILVER EXTERIOR PYLON (TOTEM) ==================== */}
      <BmwDealershipPylon3D
        nightMode={nightMode}
        concreteCurbColor={concreteCurbColor}
        position={[-6.45, 0.16, -5.45]}
        rotation={[0, 0.36, 0]}
      />

      {/* ==================== 5. FORECOURT FLAG BANNERS (3 TEXTURED BANNERS) ==================== */}
      {[7.6, 9.2, 10.8].map((fx, idx) => (
        <mesh key={idx} position={[fx + 0.42, 5.11, -5.4]} rotation={[0, -0.18, 0]}>
          <boxGeometry args={[0.78, 2.25, 0.025]} />
          <meshStandardMaterial
            {...getPbrProps('fabric', { includeAlbedo: false })}
            map={textures.banner}
            roughness={0.86}
            metalness={0.0}
            emissive={nightMode ? '#1b263b' : '#000000'}
            emissiveIntensity={nightMode ? 0.3 : 0}
          />
        </mesh>
      ))}

      {/* Distant Neighboring Glass Plaza Ribbon Windows */}
      <mesh position={[-24, 3.7, -20.96]}>
        <planeGeometry args={[14.8, 4.6]} />
        <meshStandardMaterial
          {...getPbrProps('metal', { useBumpInsteadOfNormal: true })}
          color={nightMode ? '#14233a' : '#6b849e'}
          metalness={0.65}
          roughness={0.18}
          emissive={nightMode ? '#1a2e4d' : '#000000'}
          emissiveIntensity={nightMode ? 0.35 : 0}
        />
      </mesh>
    </group>
  );
});
