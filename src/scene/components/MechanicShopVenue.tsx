import { memo, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { getPbrProps } from '../pbrTextures';

interface MechanicShopVenueProps {
  active: boolean;
}

const shopTexCache = new Map<string, THREE.CanvasTexture | null>();

function cachedShopTex(
  key: string,
  builder: () => THREE.CanvasTexture | null,
): THREE.CanvasTexture | null {
  if (shopTexCache.has(key)) return shopTexCache.get(key) ?? null;
  const tex = builder();
  shopTexCache.set(key, tex);
  return tex;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  return [c, ctx];
}

/** Worn oil-stained industrial workshop concrete floor with painted bay boundary & yellow/black hazard frame */
function buildShopFloorTexture(): THREE.CanvasTexture | null {
  const pair = makeCanvas(512, 512);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  ctx.scale(0.5, 0.5);

  ctx.fillStyle = '#343942';
  ctx.fillRect(0, 0, 1024, 1024);

  let seed = 7731;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed >>> 16) / 65536;
  };

  // Industrial worn concrete patches & oil stains
  for (let i = 0; i < 420; i++) {
    const x = rand() * 1024;
    const y = rand() * 1024;
    const r = 14 + rand() * 52;
    ctx.fillStyle =
      rand() > 0.62 ? 'rgba(14, 17, 22, 0.16)' : 'rgba(195, 204, 218, 0.045)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle concrete grid slabs
  ctx.strokeStyle = 'rgba(16, 20, 26, 0.5)';
  ctx.lineWidth = 3;
  for (let p = 128; p < 1024; p += 128) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, 1024);
    ctx.moveTo(0, p);
    ctx.lineTo(1024, p);
    ctx.stroke();
  }

  // Central work-bay painted yellow/black hazard border around the 2-post lift
  const bx = 326;
  const by = 270;
  const bw = 372;
  const bh = 484;
  ctx.save();
  ctx.strokeStyle = '#eab308';
  ctx.lineWidth = 14;
  ctx.strokeRect(bx, by, bw, bh);
  ctx.strokeStyle = '#111419';
  ctx.lineWidth = 14;
  ctx.setLineDash([22, 22]);
  ctx.strokeRect(bx, by, bw, bh);
  ctx.restore();

  // Subtle dark oil drip smudge right under engine bay
  const oilGrad = ctx.createRadialGradient(512, 470, 12, 512, 470, 92);
  oilGrad.addColorStop(0, 'rgba(8, 10, 14, 0.45)');
  oilGrad.addColorStop(1, 'rgba(8, 10, 14, 0)');
  ctx.fillStyle = oilGrad;
  ctx.fillRect(410, 370, 204, 204);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Cached workshop concrete roughness map (oily/polished work-bay wear vs matte perimeter concrete) */
function buildShopFloorRoughnessTexture(): THREE.CanvasTexture | null {
  const size = 256;
  const pair = makeCanvas(size, size);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  let seed = 88421;
  for (let y = 0; y < size; y++) {
    const dy = (y - size * 0.5) / (size * 0.5);
    for (let x = 0; x < size; x++) {
      const dx = (x - size * 0.5) / (size * 0.5);
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const grain = ((seed >>> 24) & 31) - 15;
      const oilPatch = Math.exp(-(dx * dx * 3.2 + dy * dy * 2.4)) * 52;
      const mottling = Math.sin(x * 0.055 + y * 0.04) * 16 + Math.cos(x * 0.032 - y * 0.06) * 12;
      const v = Math.max(78, Math.min(242, Math.round(188 - oilPatch + mottling + grain)));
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
  tex.anisotropy = 4;
  return tex;
}

/** Cached workshop concrete aggregate bump map */
function buildShopFloorBumpTexture(): THREE.CanvasTexture | null {
  const size = 256;
  const pair = makeCanvas(size, size);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  let seed = 33417;
  for (let i = 0; i < data.length; i += 4) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const g = ((seed >>> 24) & 55) - 28;
    const v = Math.max(0, Math.min(255, 128 + g));
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Gritty industrial cinderblock + dark steel wainscot shop wall */
function buildShopWallTexture(): THREE.CanvasTexture | null {
  const pair = makeCanvas(512, 512);
  if (!pair) return null;
  const [canvas, ctx] = pair;

  // Upper raw concrete block
  ctx.fillStyle = '#474d57';
  ctx.fillRect(0, 0, 512, 330);

  let seed = 5521;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed >>> 16) / 65536;
  };
  const bw = 64;
  const bh = 32;
  for (let row = 0; row < 11; row++) {
    const off = (row % 2) * 32;
    for (let x = -bw; x < 512 + bw; x += bw) {
      const v = Math.round(68 + (rand() - 0.5) * 16);
      ctx.fillStyle = `rgb(${v}, ${v + 4}, ${v + 10})`;
      ctx.fillRect(x + off + 2, row * bh + 2, bw - 4, bh - 4);
    }
  }

  // Yellow & black safety stripe at wainscot line
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, 330, 512, 16);
  ctx.fillStyle = '#111419';
  for (let x = -16; x < 528; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 330);
    ctx.lineTo(x + 14, 330);
    ctx.lineTo(x + 4, 346);
    ctx.lineTo(x - 10, 346);
    ctx.closePath();
    ctx.fill();
  }

  // Lower dark charcoal protective steel wainscoting
  ctx.fillStyle = '#252a33';
  ctx.fillRect(0, 346, 512, 166);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(4, 1);
  return tex;
}

/** Los Santos Customs-style metal workshop banner texture */
function buildShopSignTexture(
  title: string,
  subtitle: string,
  bg: string,
  accent: string,
): THREE.CanvasTexture | null {
  const pair = makeCanvas(512, 144);
  if (!pair) return null;
  const [canvas, ctx] = pair;

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 144);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 128);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 44px "Space Grotesk", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 256, 58);

  ctx.fillStyle = accent;
  ctx.font = '700 20px "Space Grotesk", Arial, sans-serif';
  ctx.fillText(subtitle, 256, 108);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Industrial corrugated roll-up shutter door texture */
function buildRollupShutterTexture(): THREE.CanvasTexture | null {
  const pair = makeCanvas(256, 256);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  for (let y = 0; y < 256; y += 10) {
    ctx.fillStyle = y % 20 === 0 ? '#5c6470' : '#4a525e';
    ctx.fillRect(0, y, 256, 8);
    ctx.fillStyle = '#262b33';
    ctx.fillRect(0, y + 8, 256, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  return tex;
}

const _dummy = new THREE.Object3D();

/**
 * Los Santos Customs-inspired Industrial Mechanic & Tuning Workshop (`16.4m x 14.8m x 5.2m`).
 * - 2-Post Hydraulic Car Lift placed at X = ±2.25, Z = -0.35 (B-pillar) with low swing arms
 *   so front-left wheel camera (`[-2.8, 0.75, 1.6]`) is 100% unobstructed and frames lift arms cleanly!
 * - Dedicated Paint Booth ("BOYA KABİNİ / PAINT BOOTH") facade on back-left wall.
 * - Uses InstancedMesh for roof trusses, ceiling LED bars, oil drums, stacked tires & display rims.
 * - ZERO dynamic lights inside -> constant global light count & zero shader recompiles.
 */
export const MechanicShopVenue = memo(function MechanicShopVenue({ active }: MechanicShopVenueProps) {
  const floorTex = useMemo(() => cachedShopTex('ms_floor', buildShopFloorTexture), []);
  const floorRoughTex = useMemo(() => cachedShopTex('ms_floor_rough', buildShopFloorRoughnessTexture), []);
  const floorBumpTex = useMemo(() => cachedShopTex('ms_floor_bump', buildShopFloorBumpTexture), []);
  const wallTex = useMemo(() => cachedShopTex('ms_wall', buildShopWallTexture), []);
  const shutterTex = useMemo(() => cachedShopTex('ms_shutter', buildRollupShutterTexture), []);
  const customsSignTex = useMemo(
    () =>
      cachedShopTex('ms_customs_sign', () =>
        buildShopSignTexture('CUSTOMS · TUNING', 'PERFORMANCE GARAGE & DYNO', '#131720', '#f59e0b'),
      ),
    [],
  );
  const paintBoothSignTex = useMemo(
    () =>
      cachedShopTex('ms_paint_sign', () =>
        buildShopSignTexture('BOYA KABİNİ', 'PAINT BOOTH · ZERO DUST', '#0f172a', '#38bdf8'),
      ),
    [],
  );

  const trussesRef = useRef<THREE.InstancedMesh>(null);
  const lightsRef = useRef<THREE.InstancedMesh>(null);
  const drumsRef = useRef<THREE.InstancedMesh>(null);
  const tiresRef = useRef<THREE.InstancedMesh>(null);
  const displayRimsRef = useRef<THREE.InstancedMesh>(null);
  const wallsRef = useRef<THREE.InstancedMesh>(null);
  const shopMetalBoxesRef = useRef<THREE.InstancedMesh>(null);
  const shopCylsRef = useRef<THREE.InstancedMesh>(null);
  const boothGlassRef = useRef<THREE.InstancedMesh>(null);

  const assets = useMemo(() => {
    const trussGeo = new THREE.BoxGeometry(16.2, 0.22, 0.16);
    const trussMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('metal'),
      color: '#272d38',
      metalness: 0.85,
      roughness: 0.28,
    });

    const lightGeo = new THREE.BoxGeometry(2.6, 0.06, 0.2);
    const lightMat = new THREE.MeshStandardMaterial({
      color: '#f4f9ff',
      emissive: '#e6f3ff',
      emissiveIntensity: 2.4,
      toneMapped: false,
    });

    const drumGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.9, 16);
    const drumMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('painted_metal'),
      metalness: 0.72,
      roughness: 0.28,
    });

    const tireGeo = new THREE.TorusGeometry(0.33, 0.125, 12, 24);
    const tireMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('rubber'),
      color: '#171a20',
      roughness: 0.86,
      metalness: 0.0,
    });

    const rimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.12, 18);
    rimGeo.rotateZ(Math.PI / 2);
    const rimMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('chrome'),
      color: '#d4dce8',
      metalness: 0.92,
      roughness: 0.18,
    });

    const wallGeo = new THREE.PlaneGeometry(1, 1);
    const wallMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('concrete', { includeAlbedo: false, useBumpInsteadOfNormal: true }),
      map: wallTex ?? undefined,
      roughness: 0.88,
      metalness: 0.0,
    });

    const metalBoxGeo = new THREE.BoxGeometry(1, 1, 1);
    const metalBoxMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('painted_metal'),
      metalness: 0.74,
      roughness: 0.28,
    });

    const cylGeo = new THREE.CylinderGeometry(1, 1, 1, 12);
    const cylMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('painted_metal'),
      metalness: 0.72,
      roughness: 0.3,
    });

    const boothGlassGeo = new THREE.PlaneGeometry(1.04, 1.92);
    const boothGlassMat = new THREE.MeshStandardMaterial({
      color: '#f0f8ff',
      emissive: '#dff0ff',
      emissiveIntensity: 1.25,
      roughness: 0.12,
      metalness: 0.1,
    });

    return {
      trussGeo,
      trussMat,
      lightGeo,
      lightMat,
      drumGeo,
      drumMat,
      tireGeo,
      tireMat,
      rimGeo,
      rimMat,
      wallGeo,
      wallMat,
      metalBoxGeo,
      metalBoxMat,
      cylGeo,
      cylMat,
      boothGlassGeo,
      boothGlassMat,
      trussArgs: [trussGeo, trussMat, 6] as [THREE.BufferGeometry, THREE.Material, number],
      lightArgs: [lightGeo, lightMat, 8] as [THREE.BufferGeometry, THREE.Material, number],
      drumArgs: [drumGeo, drumMat, 7] as [THREE.BufferGeometry, THREE.Material, number],
      tireArgs: [tireGeo, tireMat, 10] as [THREE.BufferGeometry, THREE.Material, number],
      rimArgs: [rimGeo, rimMat, 8] as [THREE.BufferGeometry, THREE.Material, number],
      wallArgs: [wallGeo, wallMat, 4] as [THREE.BufferGeometry, THREE.Material, number],
      metalBoxArgs: [metalBoxGeo, metalBoxMat, 36] as [THREE.BufferGeometry, THREE.Material, number],
      cylArgs: [cylGeo, cylMat, 10] as [THREE.BufferGeometry, THREE.Material, number],
      boothGlassArgs: [boothGlassGeo, boothGlassMat, 4] as [THREE.BufferGeometry, THREE.Material, number],
    };
  }, [wallTex]);

  useEffect(() => {
    return () => {
      assets.trussGeo.dispose();
      assets.trussMat.dispose();
      assets.lightGeo.dispose();
      assets.lightMat.dispose();
      assets.drumGeo.dispose();
      assets.drumMat.dispose();
      assets.tireGeo.dispose();
      assets.tireMat.dispose();
      assets.rimGeo.dispose();
      assets.rimMat.dispose();
      assets.wallGeo.dispose();
      assets.wallMat.dispose();
      assets.metalBoxGeo.dispose();
      assets.metalBoxMat.dispose();
      assets.cylGeo.dispose();
      assets.cylMat.dispose();
      assets.boothGlassGeo.dispose();
      assets.boothGlassMat.dispose();
    };
  }, [assets]);

  useEffect(() => {
    const colorScratch = new THREE.Color();

    // 0. Perimeter walls (4 walls -> 1 draw call)
    if (wallsRef.current) {
      const walls: [number, number, number, number, number, number][] = [
        [0, 2.6, -7.4, 0, 16.6, 5.2],
        [-8.2, 2.6, 0, Math.PI / 2, 15.0, 5.2],
        [8.2, 2.6, 0, -Math.PI / 2, 15.0, 5.2],
        [0, 2.6, 7.4, Math.PI, 16.6, 5.2],
      ];
      walls.forEach(([x, y, z, ry, sx, sy], idx) => {
        _dummy.position.set(x, y, z);
        _dummy.rotation.set(0, ry, 0);
        _dummy.scale.set(sx, sy, 1);
        _dummy.updateMatrix();
        wallsRef.current!.setMatrixAt(idx, _dummy.matrix);
      });
      wallsRef.current.instanceMatrix.needsUpdate = true;
    }

    // 0b. Consolidated static workshop steel/box structures (lift, ducts, tool chests, compressor feet, tire changer, diagnostic cart, floor jack, louvers, rim rack -> 1 draw call!)
    if (shopMetalBoxesRef.current) {
      let bIdx = 0;
      const pushBox = (
        px: number,
        py: number,
        pz: number,
        sx: number,
        sy: number,
        sz: number,
        hex: string,
        rx = 0,
        ry = 0,
        rz = 0,
      ) => {
        _dummy.position.set(px, py, pz);
        _dummy.rotation.set(rx, ry, rz);
        _dummy.scale.set(sx, sy, sz);
        _dummy.updateMatrix();
        shopMetalBoxesRef.current!.setMatrixAt(bIdx, _dummy.matrix);
        shopMetalBoxesRef.current!.setColorAt(bIdx, colorScratch.set(hex));
        bIdx++;
      };
      // 2 Overhead Ventilation Ducts
      pushBox(-5.4, 4.6, 0, 0.75, 0.55, 13.8, '#6b7280');
      pushBox(5.4, 4.6, 0, 0.75, 0.55, 13.8, '#6b7280');
      // 2-Post Hydraulic Car Lift (Z = -0.35)
      [-2.25, 2.25].forEach((lx) => {
        const inward = lx < 0 ? 1 : -1;
        pushBox(lx, 0.03, -0.35, 0.56, 0.06, 0.62, '#1f242e');
        pushBox(lx, 1.98, -0.35, 0.3, 3.9, 0.32, '#c81e2b');
        pushBox(lx + inward * 0.14, 0.55, -0.35, 0.16, 0.72, 0.36, '#1e2430');
        pushBox(lx + inward * 0.52, 0.13, -0.35 + 0.42, 0.92, 0.08, 0.11, '#f59e0b', 0, inward * -0.58, 0);
        pushBox(lx + inward * 0.52, 0.13, -0.35 - 0.42, 0.92, 0.08, 0.11, '#f59e0b', 0, inward * 0.58, 0);
      });
      // Lift power pack & overhead crossbar
      pushBox(2.52, 1.55, -0.2, 0.26, 0.56, 0.3, '#1e293b');
      pushBox(0, 3.88, -0.35, 4.84, 0.22, 0.28, '#c81e2b');
      // Paint booth exhaust louvers (2)
      pushBox(-3.2 - 2.4, 0.46, -7.08 + 0.26, 0.92, 0.52, 0.04, '#475569');
      pushBox(-3.2 + 2.4, 0.46, -7.08 + 0.26, 0.92, 0.52, 0.04, '#475569');
      // 2 Red Rolling Tool Chests + tops + 8 chrome drawer pulls
      [
        [5.2, -5.8, 0],
        [-6.6, 2.6, Math.PI / 2],
      ].forEach(([tx, tz, ry]) => {
        pushBox(tx, 0.56, tz, 1.38, 0.96, 0.62, '#b91c1c', 0, ry, 0);
        pushBox(tx, 1.07, tz, 1.42, 0.06, 0.66, '#1e2430', 0, ry, 0);
        const sinR = Math.sin(ry);
        const cosR = Math.cos(ry);
        [0.28, 0.48, 0.68, 0.88].forEach((dy) => {
          pushBox(tx + sinR * 0.32, dy, tz + cosR * 0.32, 1.12, 0.03, 0.03, '#e2e8f0', 0, ry, 0);
        });
      });
      // Air compressor pump & feet
      pushBox(3.2, 1.05, -6.35, 0.52, 0.36, 0.4, '#1e293b');
      pushBox(3.2 - 0.45, 0.16, -6.35, 0.14, 0.32, 0.42, '#111827');
      pushBox(3.2 + 0.45, 0.16, -6.35, 0.14, 0.32, 0.42, '#111827');
      // Tire changer cabinet & arm
      pushBox(-7.25, 0.45, -2.5, 0.92, 0.9, 0.88, '#2563eb');
      pushBox(-7.55, 1.35, -2.5, 0.14, 0.95, 0.16, '#1e293b');
      // Diagnostic cart body + floor jack chassis + rim rack backing
      pushBox(7.1, 0.52, 1.6, 0.68, 0.96, 0.56, '#1e293b');
      pushBox(3.65, 0.08, 1.4, 0.32, 0.12, 0.74, '#dc2626', 0, -0.4, 0);
      pushBox(8.12, 1.9, -0.65, 0.12, 1.65, 3.4, '#1e2430');
      shopMetalBoxesRef.current.instanceMatrix.needsUpdate = true;
      if (shopMetalBoxesRef.current.instanceColor) shopMetalBoxesRef.current.instanceColor.needsUpdate = true;
    }

    // 0c. Consolidated static cylindrical shop equipment (bollards, lift pads, lift pump, compressor tank, tire table, welding tank, jack handle -> 1 draw call!)
    if (shopCylsRef.current) {
      let cIdx = 0;
      const pushCyl = (
        px: number,
        py: number,
        pz: number,
        r: number,
        h: number,
        hex: string,
        rx = 0,
        ry = 0,
        rz = 0,
      ) => {
        _dummy.position.set(px, py, pz);
        _dummy.rotation.set(rx, ry, rz);
        _dummy.scale.set(r, h, r);
        _dummy.updateMatrix();
        shopCylsRef.current!.setMatrixAt(cIdx, _dummy.matrix);
        shopCylsRef.current!.setColorAt(cIdx, colorScratch.set(hex));
        cIdx++;
      };
      // 2 yellow bollards
      pushCyl(-3.15, 0.52, 6.9, 0.11, 1.04, '#f59e0b');
      pushCyl(3.15, 0.52, 6.9, 0.11, 1.04, '#f59e0b');
      // 4 rubber lift pads
      [-2.25, 2.25].forEach((lx) => {
        const inward = lx < 0 ? 1 : -1;
        pushCyl(lx + inward * 0.88, 0.19, -0.35 + 0.68, 0.075, 0.04, '#111419');
        pushCyl(lx + inward * 0.88, 0.19, -0.35 - 0.68, 0.075, 0.04, '#111419');
      });
      // Lift hydraulic motor + compressor tank + tire changer turntable + welding tank
      pushCyl(2.52, 1.98, -0.2, 0.1, 0.34, '#334155');
      pushCyl(3.2, 0.58, -6.35, 0.36, 1.35, '#1d4ed8', 0, 0, Math.PI / 2);
      pushCyl(-7.25, 0.94, -2.5, 0.38, 0.08, '#374151');
      pushCyl(7.45, 0.72, 2.65, 0.13, 1.44, '#15803d');
      shopCylsRef.current.instanceMatrix.needsUpdate = true;
      if (shopCylsRef.current.instanceColor) shopCylsRef.current.instanceColor.needsUpdate = true;
    }

    // 0d. Paint booth illuminated windows (4 panes -> 1 draw call)
    if (boothGlassRef.current) {
      [-1.95, -0.58, 0.58, 1.95].forEach((wx, idx) => {
        _dummy.position.set(-3.2 + wx, 1.78, -7.08 + 0.26);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        boothGlassRef.current!.setMatrixAt(idx, _dummy.matrix);
      });
      boothGlassRef.current.instanceMatrix.needsUpdate = true;
    }

    // 1. Open steel roof trusses (6 spans)
    if (trussesRef.current) {
      [-5.5, -3.3, -1.1, 1.1, 3.3, 5.5].forEach((z, idx) => {
        _dummy.position.set(0, 4.95, z);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        trussesRef.current!.setMatrixAt(idx, _dummy.matrix);
      });
      trussesRef.current.instanceMatrix.needsUpdate = true;
    }

    // 2. Parallel industrial LED light bars on ceiling (8 bars)
    if (lightsRef.current) {
      const xs = [-3.6, 0, 3.6];
      const zs = [-3.2, 0.2, 3.4];
      let idx = 0;
      for (let zi = 0; zi < zs.length && idx < 8; zi++) {
        for (let xi = 0; xi < xs.length && idx < 8; xi++) {
          if (zi === 1 && xi === 1) continue; // skip exact center where lift crossbar sits
          _dummy.position.set(xs[xi], 4.72, zs[zi]);
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          lightsRef.current!.setMatrixAt(idx++, _dummy.matrix);
        }
      }
      lightsRef.current.instanceMatrix.needsUpdate = true;
    }

    // 3. Oil drums (blue / yellow / charcoal) grouped in rear-right & front-left corners (7 drums)
    if (drumsRef.current) {
      const drums: [number, number, string][] = [
        [6.95, -5.8, '#1d4ed8'],
        [7.55, -5.6, '#eab308'],
        [7.15, -5.1, '#1f2937'],
        [6.45, -6.1, '#1d4ed8'],
        [-7.25, 5.6, '#eab308'],
        [-6.65, 5.9, '#1f2937'],
        [-7.3, 4.9, '#dc2626'],
      ];
      drums.forEach(([x, z, hex], idx) => {
        _dummy.position.set(x, 0.45, z);
        _dummy.rotation.set(0, idx * 0.5, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        drumsRef.current!.setMatrixAt(idx, _dummy.matrix);
        drumsRef.current!.setColorAt(idx, colorScratch.set(hex));
      });
      drumsRef.current.instanceMatrix.needsUpdate = true;
      if (drumsRef.current.instanceColor) drumsRef.current.instanceColor.needsUpdate = true;
    }

    // 4. Stacked performance tires near tire changer (10 tires)
    if (tiresRef.current) {
      let idx = 0;
      const stacks: [number, number, number][] = [
        [-7.2, -0.6, 4],
        [-7.15, 0.2, 3],
        [7.3, 3.6, 3],
      ];
      stacks.forEach(([x, z, count]) => {
        for (let k = 0; k < count; k++) {
          _dummy.position.set(x, 0.13 + k * 0.25, z);
          _dummy.rotation.set(Math.PI / 2, 0, k * 0.4);
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          tiresRef.current!.setMatrixAt(idx++, _dummy.matrix);
        }
      });
      tiresRef.current.instanceMatrix.needsUpdate = true;
    }

    // 5. Wall wheel-rim display rack on right wall (8 alloy rims)
    if (displayRimsRef.current) {
      let idx = 0;
      for (let row = 0; row < 2; row++) {
        for (let col = 0; col < 4; col++) {
          _dummy.position.set(7.92, 1.55 + row * 0.72, -1.8 + col * 0.78);
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          displayRimsRef.current!.setMatrixAt(idx++, _dummy.matrix);
        }
      }
      displayRimsRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [assets]);

  return (
    <group name="venue_mechanic_shop" visible={active}>
      {/* Worn Industrial Concrete Floor with Hazard-Striped Work Bay (Albedo + Roughness + Bump) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.005, 0]} receiveShadow>
        <planeGeometry args={[16.6, 15.0]} />
        <meshStandardMaterial
          map={floorTex ?? undefined}
          roughnessMap={floorRoughTex ?? undefined}
          bumpMap={floorBumpTex ?? undefined}
          bumpScale={0.015}
          roughness={0.66}
          metalness={0.1}
          envMapIntensity={0.95}
        />
      </mesh>

      {/* Dark Industrial Ceiling */}
      <mesh position={[0, 5.2, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[16.6, 15.0]} />
        <meshStandardMaterial {...getPbrProps('concrete')} color="#181c24" roughness={0.9} metalness={0.0} />
      </mesh>

      {/* Large Industrial Roll-Up Garage Shutter on Front Wall (+Z = +7.34) */}
      <mesh position={[0, 2.0, 7.34]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[5.8, 4.0]} />
        <meshStandardMaterial
          {...getPbrProps('metal', { includeAlbedo: false, useBumpInsteadOfNormal: true })}
          map={shutterTex ?? undefined}
          metalness={0.82}
          roughness={0.32}
        />
      </mesh>

      {/* ==================== PAINT BOOTH FACADE ("BOYA KABİNİ / PAINT BOOTH") ==================== */}
      <group position={[-3.2, 0, -7.08]}>
        <mesh position={[0, 1.85, 0]}>
          <boxGeometry args={[6.4, 3.7, 0.48]} />
          <meshStandardMaterial {...getPbrProps('painted_metal')} color="#e6ebf2" roughness={0.32} metalness={0.55} />
        </mesh>
        <mesh position={[0, 3.62, 0.25]}>
          <boxGeometry args={[6.42, 0.16, 0.04]} />
          <meshStandardMaterial {...getPbrProps('painted_metal')} color="#0284c7" roughness={0.32} metalness={0.62} />
        </mesh>
        <mesh position={[0, 3.12, 0.28]}>
          <planeGeometry args={[3.4, 0.82]} />
          <meshStandardMaterial
            map={paintBoothSignTex ?? undefined}
            emissive="#ffffff"
            emissiveMap={paintBoothSignTex ?? undefined}
            emissiveIntensity={0.48}
            roughness={0.25}
          />
        </mesh>
      </group>

      {/* ==================== LOS SANTOS CUSTOMS SIGN & NEON ACCENT ==================== */}
      <group position={[3.2, 3.5, -7.32]}>
        <mesh>
          <planeGeometry args={[4.6, 1.25]} />
          <meshStandardMaterial
            map={customsSignTex ?? undefined}
            emissive="#ffffff"
            emissiveMap={customsSignTex ?? undefined}
            emissiveIntensity={0.42}
            roughness={0.3}
          />
        </mesh>
        <mesh position={[0, -0.76, 0.04]}>
          <boxGeometry args={[4.4, 0.05, 0.05]} />
          <meshStandardMaterial
            color="#ffb84d"
            emissive="#f59e0b"
            emissiveIntensity={2.8}
            toneMapped={false}
          />
        </mesh>
      </group>

      {/* Diagnostic Screen Glow + Floor Jack Handle */}
      <mesh position={[6.9, 1.22, 1.6]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[0.48, 0.32]} />
        <meshStandardMaterial color="#0ea5e9" emissive="#38bdf8" emissiveIntensity={1.1} />
      </mesh>
      <mesh position={[3.42, 0.53, 1.93]} rotation={[0.55, -0.4, 0, 'YXZ']}>
        <cylinderGeometry args={[0.02, 0.02, 1.05, 8]} />
        <meshStandardMaterial {...getPbrProps('chrome')} color="#cbd5e1" metalness={0.92} roughness={0.18} />
      </mesh>

      {/* Instanced Workshop Structures & Equipment (cuts ~65 draw calls -> ~20 draw calls!) */}
      <instancedMesh ref={wallsRef} args={assets.wallArgs} frustumCulled={false} />
      <instancedMesh ref={shopMetalBoxesRef} args={assets.metalBoxArgs} frustumCulled={false} />
      <instancedMesh ref={shopCylsRef} args={assets.cylArgs} frustumCulled={false} />
      <instancedMesh ref={boothGlassRef} args={assets.boothGlassArgs} frustumCulled={false} />
      <instancedMesh ref={trussesRef} args={assets.trussArgs} frustumCulled={false} />
      <instancedMesh ref={lightsRef} args={assets.lightArgs} frustumCulled={false} />
      <instancedMesh ref={drumsRef} args={assets.drumArgs} frustumCulled={false} />
      <instancedMesh ref={tiresRef} args={assets.tireArgs} frustumCulled={false} />
      <instancedMesh ref={displayRimsRef} args={assets.rimArgs} frustumCulled={false} />
    </group>
  );
});
