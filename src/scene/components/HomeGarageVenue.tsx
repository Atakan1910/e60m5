import { memo, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { getPbrProps } from '../pbrTextures';

interface HomeGarageVenueProps {
  active: boolean;
}

const homeGarageTexCache = new Map<string, THREE.CanvasTexture | null>();

function cachedGarageTex(
  key: string,
  builder: () => THREE.CanvasTexture | null,
): THREE.CanvasTexture | null {
  if (homeGarageTexCache.has(key)) return homeGarageTexCache.get(key) ?? null;
  const tex = builder();
  homeGarageTexCache.set(key, tex);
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

/** Clean light-gray residential epoxy/concrete garage floor with subtle expansion joints & speckles */
function buildHomeGarageFloorTexture(): THREE.CanvasTexture | null {
  const pair = makeCanvas(512, 512);
  if (!pair) return null;
  const [canvas, ctx] = pair;

  ctx.fillStyle = '#5e646d';
  ctx.fillRect(0, 0, 512, 512);

  let seed = 4219;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed >>> 16) / 65536;
  };

  // Subtle concrete troweling clouds
  for (let i = 0; i < 180; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 18 + rand() * 44;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.028)' : 'rgba(20,24,30,0.035)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine epoxy flake speckles
  for (let i = 0; i < 900; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const pick = rand();
    ctx.fillStyle =
      pick < 0.45
        ? 'rgba(235, 240, 248, 0.24)'
        : pick < 0.8
          ? 'rgba(42, 48, 56, 0.3)'
          : 'rgba(148, 163, 184, 0.22)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Clean residential concrete expansion joints
  ctx.strokeStyle = 'rgba(30, 34, 42, 0.45)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 256);
  ctx.lineTo(512, 256);
  ctx.moveTo(256, 0);
  ctx.lineTo(256, 512);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 3.5);
  tex.anisotropy = 4;
  return tex;
}

/** Cached procedural epoxy-concrete roughness map with subtle tire-track polish & micro-grain */
function buildHomeGarageRoughnessTexture(): THREE.CanvasTexture | null {
  const size = 256;
  const pair = makeCanvas(size, size);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  let seed = 6311;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const grain = ((seed >>> 24) & 31) - 15;
      const cloud = Math.sin(x * 0.045 + y * 0.032) * 18 + Math.cos(x * 0.028 - y * 0.05) * 12;
      const v = Math.max(92, Math.min(238, Math.round(162 + cloud + grain)));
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
  tex.repeat.set(4, 3.5);
  tex.anisotropy = 4;
  return tex;
}

/** Cached procedural concrete micro-aggregate bump map */
function buildHomeGarageBumpTexture(): THREE.CanvasTexture | null {
  const size = 256;
  const pair = makeCanvas(size, size);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  let seed = 9941;
  for (let i = 0; i < data.length; i += 4) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const g = ((seed >>> 24) & 47) - 24;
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
  tex.repeat.set(4, 3.5);
  tex.anisotropy = 4;
  return tex;
}

/** Warm painted residential plaster & lower wainscot brick wall texture */
function buildHomeGarageWallTexture(): THREE.CanvasTexture | null {
  const pair = makeCanvas(512, 512);
  if (!pair) return null;
  const [canvas, ctx] = pair;

  // Upper warm off-white plaster
  ctx.fillStyle = '#cfc9be';
  ctx.fillRect(0, 0, 512, 340);

  // Subtle plaster grain
  let seed = 8813;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed >>> 16) / 65536;
  };
  for (let i = 0; i < 420; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,250,242,0.06)' : 'rgba(90,82,72,0.05)';
    ctx.fillRect(rand() * 512, rand() * 340, 12 + rand() * 24, 6 + rand() * 14);
  }

  // Accent horizontal trim stripe
  ctx.fillStyle = '#6c7480';
  ctx.fillRect(0, 336, 512, 12);

  // Lower warm brick/cinderblock wainscoting
  ctx.fillStyle = '#8b8378';
  ctx.fillRect(0, 348, 512, 164);
  const bh = 24;
  const bw = 64;
  for (let row = 0; row < 7; row++) {
    const y = 350 + row * bh;
    const offset = (row % 2) * (bw * 0.5);
    for (let x = -bw; x < 512 + bw; x += bw) {
      const shade = Math.round(126 + (rand() - 0.5) * 22);
      ctx.fillStyle = `rgb(${shade + 8}, ${shade}, ${shade - 8})`;
      ctx.fillRect(x + offset + 2, y + 2, bw - 4, bh - 4);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(3, 1);
  return tex;
}

/** Sectional residential white/wood-trimmed garage door texture */
function buildSectionalDoorTexture(): THREE.CanvasTexture | null {
  const pair = makeCanvas(512, 512);
  if (!pair) return null;
  const [canvas, ctx] = pair;

  ctx.fillStyle = '#d8d5ce';
  ctx.fillRect(0, 0, 512, 512);

  // 4 horizontal sectional panels with recessed carriage rectangles
  const rows = 4;
  const rowH = 512 / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    ctx.strokeStyle = '#9aa0a8';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();

    // Recessed panel moldings (4 columns)
    for (let c = 0; c < 4; c++) {
      const x = 18 + c * 122;
      ctx.fillStyle = r === 0 ? '#a8c2d6' : '#cfc9bf';
      ctx.fillRect(x, y + 18, 104, rowH - 36);
      ctx.strokeStyle = r === 0 ? '#788492' : '#b2aba0';
      ctx.lineWidth = 3;
      ctx.strokeRect(x, y + 18, 104, rowH - 36);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Pegboard tool wall texture with subtle perforations & hung wrench/screwdriver silhouettes */
function buildPegboardTexture(): THREE.CanvasTexture | null {
  const pair = makeCanvas(512, 256);
  if (!pair) return null;
  const [canvas, ctx] = pair;

  ctx.fillStyle = '#7e5a3b';
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = '#4e3521';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 504, 248);

  // Perforation grid
  ctx.fillStyle = 'rgba(34, 22, 12, 0.55)';
  for (let y = 18; y < 242; y += 16) {
    for (let x = 18; x < 498; x += 16) {
      ctx.beginPath();
      ctx.arc(x, y, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Wrench silhouettes (chrome)
  ctx.fillStyle = '#cbd5e1';
  for (let i = 0; i < 6; i++) {
    const x = 44 + i * 26;
    const h = 74 + i * 8;
    ctx.fillRect(x, 42, 8, h);
    ctx.beginPath();
    ctx.arc(x + 4, 40, 8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Screwdrivers (amber/red handles)
  for (let i = 0; i < 5; i++) {
    const x = 232 + i * 24;
    ctx.fillStyle = i % 2 === 0 ? '#dc2626' : '#f59e0b';
    ctx.fillRect(x, 46, 10, 32);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(x + 3, 78, 4, 54);
  }

  // Hammer + level
  ctx.fillStyle = '#b45309';
  ctx.fillRect(390, 62, 10, 86);
  ctx.fillStyle = '#334155';
  ctx.fillRect(374, 48, 42, 18);
  ctx.fillStyle = '#eab308';
  ctx.fillRect(48, 188, 220, 18);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const _dummy = new THREE.Object3D();

/**
 * Cozy, realistic 2-car detached residential Home Garage (`13.6m x 11m x 3.6m`).
 * Room dimensions keep all CameraRig angles (`[-5.8, 1.35, 3.6]` etc.) completely clear of walls!
 * Uses InstancedMesh for repeating tires, storage bins, oil jugs, shelf planks & ceiling LEDs.
 * ZERO dynamic pointLights inside -> preserves constant global light count & zero shader recompiles.
 */
export const HomeGarageVenue = memo(function HomeGarageVenue({ active }: HomeGarageVenueProps) {
  const floorTex = useMemo(() => cachedGarageTex('hg_floor', buildHomeGarageFloorTexture), []);
  const floorRoughTex = useMemo(() => cachedGarageTex('hg_floor_rough', buildHomeGarageRoughnessTexture), []);
  const floorBumpTex = useMemo(() => cachedGarageTex('hg_floor_bump', buildHomeGarageBumpTexture), []);
  const wallTex = useMemo(() => cachedGarageTex('hg_wall', buildHomeGarageWallTexture), []);
  const doorTex = useMemo(() => cachedGarageTex('hg_door', buildSectionalDoorTexture), []);
  const pegTex = useMemo(() => cachedGarageTex('hg_peg', buildPegboardTexture), []);

  const binsRef = useRef<THREE.InstancedMesh>(null);
  const jugsRef = useRef<THREE.InstancedMesh>(null);
  const tiresRef = useRef<THREE.InstancedMesh>(null);
  const lightsRef = useRef<THREE.InstancedMesh>(null);
  const shelfPlanksRef = useRef<THREE.InstancedMesh>(null);
  const wallsRef = useRef<THREE.InstancedMesh>(null);
  const metalBarsRef = useRef<THREE.InstancedMesh>(null);

  const assets = useMemo(() => {
    const binGeo = new THREE.BoxGeometry(0.54, 0.34, 0.42);
    const binMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('plastic'),
      roughness: 0.54,
      metalness: 0.02,
    });

    const jugGeo = new THREE.BoxGeometry(0.14, 0.28, 0.1);
    const jugMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('plastic'),
      roughness: 0.42,
      metalness: 0.02,
    });

    const tireGeo = new THREE.TorusGeometry(0.32, 0.115, 12, 24);
    const tireMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('rubber'),
      color: '#1b1e24',
      roughness: 0.86,
      metalness: 0.0,
    });

    const lightGeo = new THREE.BoxGeometry(1.55, 0.05, 0.16);
    const lightMat = new THREE.MeshStandardMaterial({
      color: '#fff6e8',
      emissive: '#ffebd0',
      emissiveIntensity: 2.1,
      toneMapped: false,
    });

    const plankGeo = new THREE.BoxGeometry(1.85, 0.04, 0.52);
    const plankMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('wood'),
      color: '#8f6b47',
      roughness: 0.76,
      metalness: 0.0,
    });

    const wallGeo = new THREE.PlaneGeometry(1, 1);
    const wallMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('concrete', { includeAlbedo: false, useBumpInsteadOfNormal: true }),
      map: wallTex ?? undefined,
      roughness: 0.88,
      metalness: 0.0,
    });

    const metalBarGeo = new THREE.BoxGeometry(1, 1, 1);
    const metalBarMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('metal'),
      metalness: 0.85,
      roughness: 0.26,
    });

    return {
      binGeo,
      binMat,
      jugGeo,
      jugMat,
      tireGeo,
      tireMat,
      lightGeo,
      lightMat,
      plankGeo,
      plankMat,
      wallGeo,
      wallMat,
      metalBarGeo,
      metalBarMat,
      plankArgs: [plankGeo, plankMat, 8] as [THREE.BufferGeometry, THREE.Material, number],
      binArgs: [binGeo, binMat, 8] as [THREE.BufferGeometry, THREE.Material, number],
      jugArgs: [jugGeo, jugMat, 10] as [THREE.BufferGeometry, THREE.Material, number],
      tireArgs: [tireGeo, tireMat, 3] as [THREE.BufferGeometry, THREE.Material, number],
      lightArgs: [lightGeo, lightMat, 4] as [THREE.BufferGeometry, THREE.Material, number],
      wallArgs: [wallGeo, wallMat, 4] as [THREE.BufferGeometry, THREE.Material, number],
      metalBarArgs: [metalBarGeo, metalBarMat, 24] as [THREE.BufferGeometry, THREE.Material, number],
    };
  }, [wallTex]);

  useEffect(() => {
    return () => {
      assets.binGeo.dispose();
      assets.binMat.dispose();
      assets.jugGeo.dispose();
      assets.jugMat.dispose();
      assets.tireGeo.dispose();
      assets.tireMat.dispose();
      assets.lightGeo.dispose();
      assets.lightMat.dispose();
      assets.plankGeo.dispose();
      assets.plankMat.dispose();
      assets.wallGeo.dispose();
      assets.wallMat.dispose();
      assets.metalBarGeo.dispose();
      assets.metalBarMat.dispose();
    };
  }, [assets]);

  // Populate all static InstancedMesh props ONCE on mount -> zero per-frame overhead!
  useEffect(() => {
    const colorScratch = new THREE.Color();

    // 0. Perimeter walls (4 walls -> 1 draw call)
    if (wallsRef.current) {
      const walls: [number, number, number, number, number, number][] = [
        [0, 1.8, -5.5, 0, 13.8, 3.6],
        [-6.8, 1.8, 0, Math.PI / 2, 11.2, 3.6],
        [6.8, 1.8, 0, -Math.PI / 2, 11.2, 3.6],
        [0, 1.8, 5.5, Math.PI, 13.8, 3.6],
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

    // 0b. Consolidated static metal hardware (shelf posts, workbench legs, door tracks, opener bar, ladder & tire bar -> 1 draw call!)
    if (metalBarsRef.current) {
      let mIdx = 0;
      const pushBar = (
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
        metalBarsRef.current!.setMatrixAt(mIdx, _dummy.matrix);
        metalBarsRef.current!.setColorAt(mIdx, colorScratch.set(hex));
        mIdx++;
      };
      // 8 Storage Shelf Upright Posts
      [
        [-5.25, -5.22],
        [-3.45, -5.22],
        [-5.25, -4.74],
        [-3.45, -4.74],
        [6.14, -3.15],
        [6.14, -1.35],
        [6.62, -3.15],
        [6.62, -1.35],
      ].forEach(([px, pz]) => pushBar(px, 1.25, pz, 0.045, 2.5, 0.045, '#4b5563'));
      // 4 Steel Workbench Legs (group offset [6.28, 0, 1.65])
      [
        [-0.34, -1.18],
        [0.34, -1.18],
        [-0.34, 1.18],
        [0.34, 1.18],
      ].forEach(([lx, lz]) => pushBar(6.28 + lx, 0.45, 1.65 + lz, 0.06, 0.88, 0.06, '#374151'));
      // 2 Overhead door rails + 1 opener bar + 1 opener motor box
      pushBar(-2.72, 2.95, 3.3, 0.06, 0.06, 4.3, '#8c96a4');
      pushBar(2.72, 2.95, 3.3, 0.06, 0.06, 4.3, '#8c96a4');
      pushBar(0, 3.18, 2.5, 0.08, 0.06, 4.8, '#7a8492');
      pushBar(0, 3.12, 0.2, 0.42, 0.22, 0.56, '#3c4450');
      // Wall tire rack bar
      pushBar(3.38, 1.78, -5.42, 2.3, 0.07, 0.08, '#334155');
      // Aluminum stepladder (2 rails + 5 rungs, tilted in back-right corner)
      const ladEuler = new THREE.Euler(0.16, -0.2, 0);
      const ladBase = new THREE.Vector3(5.6, 1.05, -5.12);
      const ladLocal = new THREE.Vector3();
      const pushLadderPart = (lx: number, ly: number, sx: number, sy: number, sz: number, hex: string) => {
        ladLocal.set(lx, ly, 0).applyEuler(ladEuler).add(ladBase);
        pushBar(ladLocal.x, ladLocal.y, ladLocal.z, sx, sy, sz, hex, 0.16, -0.2, 0);
      };
      pushLadderPart(-0.22, 0, 0.04, 2.15, 0.06, '#cbd5e1');
      pushLadderPart(0.22, 0, 0.04, 2.15, 0.06, '#cbd5e1');
      [-0.75, -0.38, 0, 0.38, 0.75].forEach((ry) =>
        pushLadderPart(0, ry, 0.42, 0.03, 0.05, '#94a3b8'),
      );
      metalBarsRef.current.instanceMatrix.needsUpdate = true;
      if (metalBarsRef.current.instanceColor) metalBarsRef.current.instanceColor.needsUpdate = true;
    }

    // 1. Storage bins on back-left & right-wall shelving units (8 bins)
    if (binsRef.current) {
      const binPlacements: [number, number, number, string][] = [
        [-4.9, 0.78, -4.95, '#3b5998'],
        [-4.2, 0.78, -4.95, '#d97706'],
        [-4.85, 1.38, -4.95, '#475569'],
        [-4.15, 1.38, -4.95, '#3b5998'],
        [-4.55, 1.98, -4.95, '#64748b'],
        [6.35, 0.78, -2.55, '#475569'],
        [6.35, 1.38, -2.55, '#d97706'],
        [6.35, 1.98, -2.55, '#3b5998'],
      ];
      binPlacements.forEach(([x, y, z, hex], idx) => {
        _dummy.position.set(x, y, z);
        _dummy.rotation.set(0, x > 5 ? Math.PI / 2 : 0, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        binsRef.current!.setMatrixAt(idx, _dummy.matrix);
        binsRef.current!.setColorAt(idx, colorScratch.set(hex));
      });
      binsRef.current.instanceMatrix.needsUpdate = true;
      if (binsRef.current.instanceColor) binsRef.current.instanceColor.needsUpdate = true;
    }

    // 2. Motor oil jugs & detailing sprays on workbench & shelves (10 items)
    if (jugsRef.current) {
      const jugPlacements: [number, number, number, string][] = [
        [6.22, 1.07, 1.45, '#eab308'],
        [6.22, 1.07, 1.65, '#dc2626'],
        [6.22, 1.07, 1.85, '#2563eb'],
        [6.22, 1.07, 2.02, '#16a34a'],
        [6.32, 0.74, -1.9, '#eab308'],
        [6.32, 0.74, -1.7, '#2563eb'],
        [6.32, 1.34, -1.8, '#dc2626'],
        [-3.65, 0.74, -4.95, '#eab308'],
        [-3.45, 0.74, -4.95, '#2563eb'],
        [-3.25, 0.74, -4.95, '#ef4444'],
      ];
      jugPlacements.forEach(([x, y, z, hex], idx) => {
        _dummy.position.set(x, y, z);
        _dummy.rotation.set(0, idx * 0.25, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        jugsRef.current!.setMatrixAt(idx, _dummy.matrix);
        jugsRef.current!.setColorAt(idx, colorScratch.set(hex));
      });
      jugsRef.current.instanceMatrix.needsUpdate = true;
      if (jugsRef.current.instanceColor) jugsRef.current.instanceColor.needsUpdate = true;
    }

    // 3. Wall-mounted spare tires on back wall (3 tires)
    if (tiresRef.current) {
      const tireXs = [2.6, 3.38, 4.16];
      tireXs.forEach((x, idx) => {
        _dummy.position.set(x, 1.78, -5.22);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        tiresRef.current!.setMatrixAt(idx, _dummy.matrix);
      });
      tiresRef.current.instanceMatrix.needsUpdate = true;
    }

    // 4. Warm residential ceiling LED/fluorescent fixtures (4 fixtures)
    if (lightsRef.current) {
      const lightPos: [number, number, number][] = [
        [-2.4, 3.54, -1.6],
        [2.4, 3.54, -1.6],
        [-2.4, 3.54, 1.9],
        [2.4, 3.54, 1.9],
      ];
      lightPos.forEach(([x, y, z], idx) => {
        _dummy.position.set(x, y, z);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        lightsRef.current!.setMatrixAt(idx, _dummy.matrix);
      });
      lightsRef.current.instanceMatrix.needsUpdate = true;
    }

    // 5. Storage rack shelf planks (2 shelving units x 4 tiers = 8 planks)
    if (shelfPlanksRef.current) {
      const ys = [0.58, 1.18, 1.78, 2.38];
      let idx = 0;
      ys.forEach((y) => {
        // Back-left rack
        _dummy.position.set(-4.35, y, -4.98);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        shelfPlanksRef.current!.setMatrixAt(idx++, _dummy.matrix);
        // Right-wall rack
        _dummy.position.set(6.38, y, -2.25);
        _dummy.rotation.set(0, Math.PI / 2, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        shelfPlanksRef.current!.setMatrixAt(idx++, _dummy.matrix);
      });
      shelfPlanksRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [assets]);

  return (
    <group name="venue_home_garage" visible={active}>
      {/* Clean Epoxy-Flaked Concrete Residential Garage Floor (Albedo + Roughness + Bump micro-grain) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.005, 0]} receiveShadow>
        <planeGeometry args={[13.8, 11.2]} />
        <meshStandardMaterial
          map={floorTex ?? undefined}
          roughnessMap={floorRoughTex ?? undefined}
          bumpMap={floorBumpTex ?? undefined}
          bumpScale={0.015}
          roughness={0.56}
          metalness={0.08}
          envMapIntensity={0.85}
        />
      </mesh>

      {/* Ceiling Slab */}
      <mesh position={[0, 3.6, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[13.8, 11.2]} />
        <meshStandardMaterial {...getPbrProps('studio_plaster')} color="#d4d0c7" roughness={0.9} metalness={0.0} />
      </mesh>

      {/* Sectional Residential Garage Door on Front Wall (+Z = +5.46) */}
      <mesh position={[0, 1.35, 5.45]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[5.4, 2.7]} />
        <meshStandardMaterial
          {...getPbrProps('painted_metal', { includeAlbedo: false, useBumpInsteadOfNormal: true })}
          map={doorTex ?? undefined}
          roughness={0.48}
          metalness={0.35}
        />
      </mesh>

      {/* Wooden Interior Door Leading Into House (Back Wall, center-left) */}
      <group position={[-1.0, 1.08, -5.44]}>
        <mesh>
          <boxGeometry args={[1.04, 2.16, 0.08]} />
          <meshStandardMaterial {...getPbrProps('wood')} color="#e5e0d5" roughness={0.76} metalness={0.0} />
        </mesh>
        <mesh position={[0, 0, 0.03]}>
          <boxGeometry args={[0.9, 2.04, 0.05]} />
          <meshStandardMaterial {...getPbrProps('wood')} color="#8a5a36" roughness={0.72} metalness={0.0} />
        </mesh>
        <mesh position={[0.34, -0.05, 0.08]}>
          <sphereGeometry args={[0.04, 10, 10]} />
          <meshStandardMaterial {...getPbrProps('chrome')} color="#d4af37" metalness={0.92} roughness={0.18} />
        </mesh>
      </group>

      {/* Frosted Residential Window Letting Soft Daylight In (Left Wall) */}
      <group position={[-6.74, 2.05, -1.2]} rotation={[0, Math.PI / 2, 0]}>
        <mesh>
          <boxGeometry args={[2.3, 1.15, 0.08]} />
          <meshStandardMaterial {...getPbrProps('plastic')} color="#e8e4dc" roughness={0.58} metalness={0.02} />
        </mesh>
        <mesh position={[0, 0, 0.05]}>
          <planeGeometry args={[2.08, 0.94]} />
          <meshStandardMaterial
            color="#d8ecff"
            emissive="#cfe6ff"
            emissiveIntensity={1.15}
            roughness={0.22}
          />
        </mesh>
        <mesh position={[0, 0, 0.06]}>
          <boxGeometry args={[0.05, 0.96, 0.03]} />
          <meshStandardMaterial {...getPbrProps('plastic')} color="#e8e4dc" roughness={0.58} metalness={0.02} />
        </mesh>
      </group>

      {/* Wooden Workbench + Pegboard Tool Wall (Right Wall, +X = +6.3) */}
      <group position={[6.28, 0, 1.65]}>
        <mesh position={[0, 0.9, 0]}>
          <boxGeometry args={[0.82, 0.07, 2.6]} />
          <meshStandardMaterial {...getPbrProps('wood')} color="#a67546" roughness={0.72} metalness={0.0} />
        </mesh>
        <mesh position={[0, 0.28, 0]}>
          <boxGeometry args={[0.74, 0.04, 2.45]} />
          <meshStandardMaterial {...getPbrProps('wood')} color="#7d5836" roughness={0.78} metalness={0.0} />
        </mesh>
        <mesh position={[0.46, 1.72, 0]} rotation={[0, -Math.PI / 2, 0]}>
          <planeGeometry args={[2.35, 1.12]} />
          <meshStandardMaterial
            {...getPbrProps('wood', { includeAlbedo: false, useBumpInsteadOfNormal: true })}
            map={pegTex ?? undefined}
            roughness={0.78}
            metalness={0.0}
          />
        </mesh>
      </group>

      {/* Instanced Repeating Props & Structures (4 walls + 24 metal bars + planks/bins/jugs/tires/lights!) */}
      <instancedMesh ref={wallsRef} args={assets.wallArgs} frustumCulled={false} />
      <instancedMesh ref={metalBarsRef} args={assets.metalBarArgs} frustumCulled={false} />
      <instancedMesh ref={shelfPlanksRef} args={assets.plankArgs} frustumCulled={false} />
      <instancedMesh ref={binsRef} args={assets.binArgs} frustumCulled={false} />
      <instancedMesh ref={jugsRef} args={assets.jugArgs} frustumCulled={false} />
      <instancedMesh ref={tiresRef} args={assets.tireArgs} frustumCulled={false} />
      <instancedMesh ref={lightsRef} args={assets.lightArgs} frustumCulled={false} />
    </group>
  );
});
