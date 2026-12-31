import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getCarById } from '../../config/bmwFleet';
import { getCarDrivetrain } from '../../config/carDrivetrains';
import { computeTunedPerformance } from '../../config/tuningConfig';
import {
  HIGHWAY_SPEED_LIMIT_KMH,
  liveDriveMotion,
  useConfiguratorStore,
  type QualityMode,
  type TimeOfDay,
  type VenueId,
  type WeatherMode,
} from '../../store/useConfiguratorStore';
import { v10Audio } from '../../audio/v10EngineAudio';
import { BorusanShowroom } from './BorusanShowroom';
import { HighwayTraffic3D } from './HighwayTraffic3D';
import { HomeGarageVenue } from './HomeGarageVenue';
import { MechanicShopVenue } from './MechanicShopVenue';
import { MountainTrailVenue } from './MountainTrailVenue';
import { TopSpeedVenue } from './TopSpeedVenue';
import {
  HIGHWAY_ROAD_MAX_REL_S,
  HIGHWAY_ROAD_MIN_REL_S,
  activeHighwayCourse,
  type RoadCurveSample,
} from './highwayCurveMath';
import { getPbrProps } from '../pbrTextures';

const _hwLampDummy = new THREE.Object3D();

export type SceneVenueId = VenueId | 'home_garage' | 'mechanic_shop';

interface StudioVenuesProps {
  venueId: SceneVenueId;
  weatherMode: WeatherMode;
  nightMode: boolean;
  timeOfDay?: TimeOfDay;
  qualityMode: QualityMode;
  isPaintBoothMode?: boolean;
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

// ==================== 1. UNDERGROUND CONCRETE PARKING DECK (DAIKOKU / ZORLU STYLE) ====================
// Module-level venue texture caches so switching venues never rebuilds procedural canvases!
const venueTexCache = new Map<string, THREE.CanvasTexture | null>();
function cachedTex(key: string, builder: () => THREE.CanvasTexture | null): THREE.CanvasTexture | null {
  if (venueTexCache.has(key)) return venueTexCache.get(key) ?? null;
  const tex = builder();
  venueTexCache.set(key, tex);
  return tex;
}

function buildHazardStripeTexture(): THREE.CanvasTexture | null {
  const pair = makeCanvas(256, 256);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  ctx.fillStyle = '#e5b217';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#14171d';
  for (let i = -256; i < 512; i += 48) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 24, 0);
    ctx.lineTo(i - 104, 256);
    ctx.lineTo(i - 128, 256);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function buildConcreteTexture(): THREE.CanvasTexture | null {
  const size = 512;
  const pair = makeCanvas(size, size);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  // Single ImageData pixel buffer (~1.5ms vs 120ms for 22,000 fillRect calls!)
  const img = ctx.createImageData(size, size);
  const data = img.data;
  let seed = 424242;
  for (let i = 0; i < data.length; i += 4) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const v = 30 + ((seed >>> 24) & 31);
    data[i] = v;
    data[i + 1] = v + 2;
    data[i + 2] = v + 6;
    data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  // Expansion concrete grid seams
  ctx.strokeStyle = 'rgba(0,0,0,0.28)';
  ctx.lineWidth = 3;
  ctx.strokeRect(1, 1, 510, 510);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 10);
  tex.anisotropy = 4;
  return tex;
}

function buildConcreteRoughnessTexture(): THREE.CanvasTexture | null {
  const size = 256;
  const pair = makeCanvas(size, size);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  let seed = 51341;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const grain = ((seed >>> 24) & 31) - 15;
      const wear = Math.sin(x * 0.042 + y * 0.03) * 20 + Math.cos(x * 0.024 - y * 0.048) * 14;
      const v = Math.max(84, Math.min(240, Math.round(156 + wear + grain)));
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
  tex.repeat.set(10, 10);
  tex.anisotropy = 4;
  return tex;
}

function buildConcreteBumpTexture(): THREE.CanvasTexture | null {
  const size = 256;
  const pair = makeCanvas(size, size);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  let seed = 67429;
  for (let i = 0; i < data.length; i += 4) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const g = ((seed >>> 24) & 51) - 26;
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
  tex.repeat.set(10, 10);
  tex.anisotropy = 4;
  return tex;
}

function buildParkingSignTexture(code: string): THREE.CanvasTexture | null {
  const pair = makeCanvas(256, 128);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  ctx.fillStyle = '#18212f';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#e5b217';
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 244, 116);
  ctx.fillStyle = '#f2f5fa';
  ctx.font = '700 54px "Space Grotesk", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(code, 128, 66);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const _parkingDummy = new THREE.Object3D();

const UndergroundParkingVenue = memo(function UndergroundParkingVenue({
  weatherMode,
  qualityMode,
  active,
}: {
  weatherMode: WeatherMode;
  qualityMode: QualityMode;
  active: boolean;
}) {
  const isWet = weatherMode === 'rain';
  const isUltra = qualityMode === 'ultra';

  const textures = useMemo(() => {
    return {
      concrete: cachedTex('parking_concrete', buildConcreteTexture),
      concreteRough: cachedTex('parking_concrete_rough', buildConcreteRoughnessTexture),
      concreteBump: cachedTex('parking_concrete_bump', buildConcreteBumpTexture),
      hazard: cachedTex('hazard', buildHazardStripeTexture),
      signA: cachedTex('parking_sign_p06', () => buildParkingSignTexture('P-06')),
      signB: cachedTex('parking_sign_vip', () => buildParkingSignTexture('VIP')),
    };
  }, []);

  const dividersRef = useRef<THREE.InstancedMesh>(null);
  const concreteBoxesRef = useRef<THREE.InstancedMesh>(null);
  const hazardBandsRef = useRef<THREE.InstancedMesh>(null);
  const ledTubesRef = useRef<THREE.InstancedMesh>(null);

  const instAssets = useMemo(() => {
    const divGeo = new THREE.PlaneGeometry(0.12, 5.8);
    divGeo.rotateX(-Math.PI / 2);
    const divMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('concrete', { useBumpInsteadOfNormal: true }),
      color: '#d8a71e',
      roughness: 0.72,
      metalness: 0.0,
    });

    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    const boxMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('concrete'),
      roughness: 0.9,
      metalness: 0.0,
    });

    const hazGeo = new THREE.BoxGeometry(0.7, 0.72, 0.7);
    const hazMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('concrete', { includeAlbedo: false, useBumpInsteadOfNormal: true }),
      map: textures.hazard ?? undefined,
      roughness: 0.78,
      metalness: 0.0,
    });

    const ledGeo = new THREE.BoxGeometry(0.09, 0.03, 3.45);
    const ledMat = new THREE.MeshStandardMaterial({
      color: '#eef6ff',
      emissive: '#dcecff',
      emissiveIntensity: 2.8,
      toneMapped: false,
    });

    return {
      divGeo,
      divMat,
      boxGeo,
      boxMat,
      hazGeo,
      hazMat,
      ledGeo,
      ledMat,
      divArgs: [divGeo, divMat, 4] as [THREE.BufferGeometry, THREE.Material, number],
      boxArgs: [boxGeo, boxMat, 25] as [THREE.BufferGeometry, THREE.Material, number],
      hazArgs: [hazGeo, hazMat, 8] as [THREE.BufferGeometry, THREE.Material, number],
      ledArgs: [ledGeo, ledMat, 9] as [THREE.BufferGeometry, THREE.Material, number],
    };
  }, [textures.hazard]);

  useEffect(() => {
    return () => {
      instAssets.divGeo.dispose();
      instAssets.divMat.dispose();
      instAssets.boxGeo.dispose();
      instAssets.boxMat.dispose();
      instAssets.hazGeo.dispose();
      instAssets.hazMat.dispose();
      instAssets.ledGeo.dispose();
      instAssets.ledMat.dispose();
    };
  }, [instAssets]);

  const pillarCoords = useMemo<[number, number][]>(
    () => [
      [-4.6, -4.6],
      [4.6, -4.6],
      [-4.6, 4.6],
      [4.6, 4.6],
      [-4.6, -12.5],
      [4.6, -12.5],
      [-12.0, -4.6],
      [12.0, -4.6],
    ],
    [],
  );

  useEffect(() => {
    const col = new THREE.Color();
    if (dividersRef.current) {
      [-1.75, 1.75, -5.2, 5.2].forEach((x, idx) => {
        _parkingDummy.position.set(x, 0.004, 0);
        _parkingDummy.rotation.set(0, 0, 0);
        _parkingDummy.scale.set(1, 1, 1);
        _parkingDummy.updateMatrix();
        dividersRef.current!.setMatrixAt(idx, _parkingDummy.matrix);
      });
      dividersRef.current.instanceMatrix.needsUpdate = true;
    }

    if (concreteBoxesRef.current) {
      let idx = 0;
      const pushBox = (x: number, y: number, z: number, sx: number, sy: number, sz: number, hex: string) => {
        _parkingDummy.position.set(x, y, z);
        _parkingDummy.rotation.set(0, 0, 0);
        _parkingDummy.scale.set(sx, sy, sz);
        _parkingDummy.updateMatrix();
        concreteBoxesRef.current!.setMatrixAt(idx, _parkingDummy.matrix);
        concreteBoxesRef.current!.setColorAt(idx, col.set(hex));
        idx++;
      };
      // 6 ceiling beams
      [-12, -8, -4, 0, 4, 8].forEach((z) => pushBox(0, 3.82, z, 36, 0.42, 0.48, '#232832'));
      // 2 overhead ventilation ducts
      [-3.2, 3.2].forEach((x) => pushBox(x, 3.55, -3, 0.48, 0.28, 30, '#4c5564'));
      // 9 LED housings
      [-5.2, 0, 5.2].forEach((x) =>
        [-9.5, -3.5, 2.5].forEach((z) => pushBox(x, 3.58, z, 0.16, 0.08, 3.6, '#1a1f28')),
      );
      // 8 structural pillars
      pillarCoords.forEach(([px, pz]) => pushBox(px, 2.0, pz, 0.68, 4.0, 0.68, '#2a303a'));
      concreteBoxesRef.current.instanceMatrix.needsUpdate = true;
      if (concreteBoxesRef.current.instanceColor) concreteBoxesRef.current.instanceColor.needsUpdate = true;
    }

    if (hazardBandsRef.current) {
      pillarCoords.forEach(([px, pz], idx) => {
        _parkingDummy.position.set(px, 0.65, pz);
        _parkingDummy.rotation.set(0, 0, 0);
        _parkingDummy.scale.set(1, 1, 1);
        _parkingDummy.updateMatrix();
        hazardBandsRef.current!.setMatrixAt(idx, _parkingDummy.matrix);
      });
      hazardBandsRef.current.instanceMatrix.needsUpdate = true;
    }

    if (ledTubesRef.current) {
      let idx = 0;
      [-5.2, 0, 5.2].forEach((x) =>
        [-9.5, -3.5, 2.5].forEach((z) => {
          _parkingDummy.position.set(x, 3.53, z);
          _parkingDummy.rotation.set(0, 0, 0);
          _parkingDummy.scale.set(1, 1, 1);
          _parkingDummy.updateMatrix();
          ledTubesRef.current!.setMatrixAt(idx++, _parkingDummy.matrix);
        }),
      );
      ledTubesRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [instAssets, pillarCoords]);

  return (
    <group name="venue_underground_parking" visible={active}>
      {/* Single permanently mounted Epoxy-Sealed Concrete Floor (Albedo + Roughness + Bump) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.005, 0]} receiveShadow={isUltra}>
        <planeGeometry args={[52, 52]} />
        <meshStandardMaterial
          map={textures.concrete}
          roughnessMap={textures.concreteRough ?? undefined}
          bumpMap={textures.concreteBump ?? undefined}
          bumpScale={0.015}
          color={isWet ? '#181e28' : '#262c36'}
          roughness={isWet ? 0.16 : 0.38}
          metalness={isWet ? 0.44 : 0.22}
          envMapIntensity={isWet ? 1.65 : 1.15}
        />
      </mesh>

      <mesh position={[0, 0.055, -2.85]}>
        <boxGeometry args={[1.8, 0.11, 0.18]} />
        <meshStandardMaterial
          {...getPbrProps('concrete', { includeAlbedo: false, useBumpInsteadOfNormal: true })}
          map={textures.hazard}
          roughness={0.82}
          metalness={0.0}
        />
      </mesh>

      {/* Ribbed Brutalist Concrete Ceiling Slab */}
      <mesh position={[0, 4.15, -3]}>
        <boxGeometry args={[38, 0.3, 38]} />
        <meshStandardMaterial {...getPbrProps('concrete')} color="#1d2129" roughness={0.92} metalness={0.0} />
      </mesh>

      {/* Concrete Perimeter Back & Side Walls */}
      <mesh position={[0, 2.0, -16]}>
        <boxGeometry args={[38, 4.2, 0.4]} />
        <meshStandardMaterial {...getPbrProps('concrete')} color="#1c2028" roughness={0.9} metalness={0.0} />
      </mesh>
      <mesh position={[-16, 2.0, -2]}>
        <boxGeometry args={[0.4, 4.2, 34]} />
        <meshStandardMaterial {...getPbrProps('concrete')} color="#1b1f27" roughness={0.9} metalness={0.0} />
      </mesh>
      <mesh position={[16, 2.0, -2]}>
        <boxGeometry args={[0.4, 4.2, 34]} />
        <meshStandardMaterial {...getPbrProps('concrete')} color="#1b1f27" roughness={0.9} metalness={0.0} />
      </mesh>

      {/* Bay Number Signs on Pillars */}
      {pillarCoords.map(([px, pz], idx) => (
        <mesh key={idx} position={[px, 2.35, pz + 0.35]}>
          <planeGeometry args={[0.52, 0.26]} />
          <meshStandardMaterial map={idx % 2 === 0 ? textures.signA : textures.signB} />
        </mesh>
      ))}

      {/* Subtle Warm Amber Emergency Wall Wash Accent in Back */}
      <mesh position={[0, 3.2, -15.75]}>
        <boxGeometry args={[1.1, 0.28, 0.08]} />
        <meshStandardMaterial color="#ff4422" emissive="#ff3814" emissiveIntensity={2.2} toneMapped={false} />
      </mesh>

      {/* Instanced Parking Dividers, Beams, Ducts, LED Fixtures, Pillars & Hazard Bands */}
      <instancedMesh ref={dividersRef} args={instAssets.divArgs} frustumCulled={false} />
      <instancedMesh ref={concreteBoxesRef} args={instAssets.boxArgs} frustumCulled={false} />
      <instancedMesh ref={hazardBandsRef} args={instAssets.hazArgs} frustumCulled={false} />
      <instancedMesh ref={ledTubesRef} args={instAssets.ledArgs} frustumCulled={false} />
    </group>
  );
});

// ==================== 2. GECE OTOYOLU (KUZEY MARMARA / WANGAN C1 NIGHT HIGHWAY) ====================
function buildHighwayRoadTexture(): THREE.CanvasTexture | null {
  const size = 512;
  const pair = makeCanvas(size, size);
  if (!pair) return null;
  const [canvas, ctx] = pair;

  // Blazing-fast ImageData motorway asphalt (~2ms vs 150ms for 36k fillRect calls!)
  const img = ctx.createImageData(size, size);
  const data = img.data;
  for (let i = 0; i < data.length; i += 4) {
    const v = 16 + ((Math.random() * 18) | 0);
    data[i] = v;
    data[i + 1] = v + 2;
    data[i + 2] = v + 6;
    data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);

  // Spacious 20 m Autobahn carriageway: 3 wide 4.6 m lanes (+4.6, 0, -4.6) + 3.6 m right emergency shoulder!
  // x=+9.2 -> u=0.0, x=-10.8 -> u=1.0
  // Left edge continuous white line (x=+7.1 -> u=0.105)
  ctx.fillStyle = '#d9e2ee';
  ctx.fillRect(Math.round(size * 0.105), 0, 6, size);
  // Right emergency shoulder divider (x=-6.9 -> u=0.805) — thick continuous motorway shoulder stripe
  ctx.fillRect(Math.round(size * 0.805), 0, 8, size);
  // Outer right shoulder boundary tick (x=-10.3 -> u=0.975)
  ctx.fillStyle = 'rgba(220, 228, 240, 0.45)';
  ctx.fillRect(Math.round(size * 0.975), 0, 4, size);

  // Dashed Autobahn lane dividers (x=+2.3 -> u=0.345, x=-2.3 -> u=0.575)
  ctx.fillStyle = '#e5edf7';
  const laneXs = [Math.round(size * 0.345), Math.round(size * 0.575)];
  for (const lx of laneXs) {
    for (let y = 20; y < size; y += 128) {
      ctx.fillRect(lx, y, 6, 61);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(lx + 1, y + 92, 4, 6);
      ctx.fillStyle = '#e5edf7';
    }
  }
  // Reflective amber cat's-eyes along left guardrail & right emergency shoulder line
  ctx.fillStyle = '#ffbb33';
  for (let y = 64; y < size; y += 128) {
    ctx.fillRect(Math.round(size * 0.125), y, 4, 5);
    ctx.fillRect(Math.round(size * 0.825), y, 4, 5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 1);
  tex.anisotropy = 4;
  return tex;
}

function buildHighwayRoadRoughnessTexture(): THREE.CanvasTexture | null {
  const size = 512;
  const pair = makeCanvas(size, size);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  let seed = 55103;
  // 3 lanes: centers ~ 0.19, 0.50, 0.81 -> smooth wheel wear tracks inside each lane
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const noise = ((seed >>> 24) & 31) - 15;
      const u = x / size;
      const track =
        Math.exp(-Math.pow((u - 0.14) / 0.045, 2)) +
        Math.exp(-Math.pow((u - 0.25) / 0.045, 2)) +
        Math.exp(-Math.pow((u - 0.44) / 0.045, 2)) +
        Math.exp(-Math.pow((u - 0.56) / 0.045, 2)) +
        Math.exp(-Math.pow((u - 0.75) / 0.045, 2)) +
        Math.exp(-Math.pow((u - 0.86) / 0.045, 2));
      const puddle = Math.sin(y * 0.036 + u * 11) * 14;
      const v = Math.max(76, Math.min(244, Math.round(196 - track * 42 + puddle + noise * 0.8)));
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
  tex.anisotropy = 4;
  return tex;
}

function buildHighwayRoadBumpTexture(): THREE.CanvasTexture | null {
  const size = 512;
  const pair = makeCanvas(size, size);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  let seed = 88129;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const grain = ((seed >>> 24) & 63) - 32;
      const v = Math.max(0, Math.min(255, Math.round(128 + grain * 0.85)));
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
  tex.anisotropy = 4;
  return tex;
}

function buildCurveChevronTexture(): THREE.CanvasTexture | null {
  const pair = makeCanvas(192, 192);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  // High-contrast Turkish KGM Motorway black & luminous yellow-amber curve direction chevron ("<<<")
  ctx.fillStyle = '#12151b';
  ctx.fillRect(0, 0, 192, 192);
  ctx.strokeStyle = '#ffbe18';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 184, 184);

  // Bold left-pointing chevron arrow (flipped horizontally via scale.x = -1 for right curves!)
  ctx.fillStyle = '#ffcc22';
  ctx.beginPath();
  ctx.moveTo(148, 28);
  ctx.lineTo(106, 28);
  ctx.lineTo(42, 96);
  ctx.lineTo(106, 164);
  ctx.lineTo(148, 164);
  ctx.lineTo(84, 96);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface GantrySpec {
  shield: string;
  shieldBg: string;
  title: string;
  subtitle: string;
  extraShield?: { code: string; bg: string };
}

const GANTRY_SPECS: readonly GantrySpec[] = [
  {
    shield: 'O-7',
    shieldBg: '#e86812',
    title: 'ANKARA  06',
    subtitle: 'KUZEY MARMARA OTOYOLU   ·   İSTANBUL',
  },
  {
    shield: 'O-4',
    shieldBg: '#e86812',
    title: 'TEM OTOYOLU',
    subtitle: 'İZMİT   ·   SAKARYA   ·   BOLU',
    extraShield: { code: 'E-80', bg: '#007a3d' },
  },
  {
    shield: 'HGS',
    shieldBg: '#1d5ec4',
    title: 'YAVUZ SULTAN SELİM',
    subtitle: 'GEÇİŞ SERBEST   ·   HIZ LİMİTİ 130',
    extraShield: { code: 'OGS', bg: '#0e7c66' },
  },
];

function buildHighwayGantryTexture(spec: GantrySpec): THREE.CanvasTexture | null {
  const pair = makeCanvas(512, 128);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  ctx.scale(0.5, 0.5);

  // Official Turkish KGM Motorway Green Retroreflective Sign
  ctx.fillStyle = '#006837';
  ctx.fillRect(0, 0, 1024, 256);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 1004, 236);

  // Primary Highway Shield
  ctx.fillStyle = spec.shieldBg;
  ctx.fillRect(46, 36, 118, 64);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  ctx.strokeRect(46, 36, 118, 64);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 36px "Space Grotesk", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(spec.shield, 105, 70);

  // Optional Secondary International / Toll Shield
  if (spec.extraShield) {
    ctx.fillStyle = spec.extraShield.bg;
    ctx.fillRect(852, 36, 122, 60);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.strokeRect(852, 36, 122, 60);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 32px "Space Grotesk", Arial, sans-serif';
    ctx.fillText(spec.extraShield.code, 913, 68);
  }

  // Destinations
  ctx.textAlign = 'left';
  ctx.font = '800 52px "Space Grotesk", Arial, sans-serif';
  ctx.fillText(spec.title, 194, 76);
  ctx.font = '700 34px "Space Grotesk", Arial, sans-serif';
  ctx.fillStyle = '#d9f2e4';
  ctx.fillText(spec.subtitle, 194, 144);

  // 3 Downward White Lane Arrows aligned to the 3 lanes
  ctx.fillStyle = '#ffffff';
  for (const ax of [240, 512, 784]) {
    ctx.beginPath();
    ctx.moveTo(ax - 18, 190);
    ctx.lineTo(ax + 18, 190);
    ctx.lineTo(ax + 18, 210);
    ctx.lineTo(ax + 34, 210);
    ctx.lineTo(ax, 236);
    ctx.lineTo(ax - 34, 210);
    ctx.lineTo(ax - 18, 210);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function buildSpeedLimitRadarTexture(): THREE.CanvasTexture | null {
  const pair = makeCanvas(256, 384);
  if (!pair) return null;
  const [canvas, ctx] = pair;

  // White reflective backing
  ctx.fillStyle = '#f2f5f9';
  ctx.fillRect(0, 0, 256, 384);
  ctx.strokeStyle = '#141820';
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 244, 372);

  // Official Turkish Red-Ring 130 Speed Limit Sign
  ctx.beginPath();
  ctx.arc(128, 126, 94, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 22;
  ctx.strokeStyle = '#d81b28';
  ctx.stroke();

  ctx.fillStyle = '#10141c';
  ctx.font = '900 76px "Space Grotesk", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('130', 128, 130);

  // Bottom RADAR KONTROL warning plate
  ctx.fillStyle = '#121822';
  ctx.fillRect(20, 248, 216, 112);
  ctx.fillStyle = '#ffd024';
  ctx.font = '800 36px "Space Grotesk", Arial, sans-serif';
  ctx.fillText('RADAR', 128, 286);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 26px "Space Grotesk", Arial, sans-serif';
  ctx.fillText('HIZ KONTROL', 128, 330);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildExitCountdownTexture(bars: 1 | 2 | 3): THREE.CanvasTexture | null {
  const pair = makeCanvas(160, 320);
  if (!pair) return null;
  const [canvas, ctx] = pair;

  // Turkish KGM Motorway Green Exit Countdown Chevron Board (300m / 200m / 100m)
  ctx.fillStyle = '#006837';
  ctx.fillRect(0, 0, 160, 320);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, 150, 310);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 32px "Space Grotesk", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${bars * 100}m`, 80, 44);

  // Diagonal white reflective countdown bars
  for (let i = 0; i < bars; i++) {
    const y = 92 + i * 72;
    ctx.beginPath();
    ctx.moveTo(22, y + 36);
    ctx.lineTo(138, y);
    ctx.lineTo(138, y + 32);
    ctx.lineTo(22, y + 68);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** InstancedMesh Autobahn light masts spaced cleanly every 55 m for crisp 300+ km/h speed reference! */
const LAMP_SLOTS = 8;
const LAMP_SPACING = 55;
const GANTRY_SPACING = 180;
const ROADSIDE_SIGN_SLOTS = 6;
const ROADSIDE_SIGN_SPACING = 85;
const CURVE_CHEVRON_SLOTS = 12;
const CURVE_CHEVRON_SPACING = 14;
const ONCOMING_CAR_SLOTS = 6;
const RADAR_CAMERA_SLOTS = 1;
export const RADAR_CAMERA_SPACING_METERS = 4000;
const RADAR_CAMERA_SPACING = RADAR_CAMERA_SPACING_METERS;
const RADAR_FIRST_WORLD_S = 1200;
const RADAR_WARNING_LEAD_METERS = 160;

// Periodic Curved Motorway Tunnel (at 1 km) & Realistic Suspension Bridge (1 km after tunnel exit!)
const TUNNEL_FIRST_S = 1000;
const TUNNEL_LENGTH = 180;
const TUNNEL_RIBBON_SLICES = 40;
const BRIDGE_FIRST_S = TUNNEL_FIRST_S + TUNNEL_LENGTH + 1000; // 2180m (exact 1 km after tunnel exit!)
const BRIDGE_PYLON_SPAN = 180;
const LANDMARK_INTERVAL = 2400;

function buildPoliceSideTexture(): THREE.CanvasTexture | null {
  const pair = makeCanvas(512, 128);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  ctx.fillStyle = '#f2f5fa';
  ctx.fillRect(0, 0, 512, 128);
  // Iconic Turkish Traffic Police blue diagonal & horizontal livery band
  ctx.fillStyle = '#0042a6';
  ctx.fillRect(0, 54, 512, 46);
  ctx.fillStyle = '#ffbe0b';
  ctx.fillRect(0, 100, 512, 10);
  // Crisp white POLİS 112 lettering
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 34px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('TRAFİK POLİSİ   112', 256, 77);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const ROAD_RIBBON_SLICES = 96;
const GROUND_RIBBON_SLICES = 44;

interface RibbonProfilePt {
  x: number;
  y: number;
  u: number;
  nx: number;
  ny: number;
}

function createCurvedRibbonGeometry(slices: number, profile: readonly RibbonProfilePt[], uvMetersPerRepeat: number): THREE.BufferGeometry {
  const k = profile.length;
  const vertCount = (slices + 1) * k;
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);

  const minS = HIGHWAY_ROAD_MIN_REL_S;
  const spanS = HIGHWAY_ROAD_MAX_REL_S - HIGHWAY_ROAD_MIN_REL_S;

  for (let i = 0; i <= slices; i++) {
    const relS = minS + (i / slices) * spanS;
    const vCoord = relS / uvMetersPerRepeat;
    for (let j = 0; j < k; j++) {
      const vi = i * k + j;
      uvs[vi * 2] = profile[j].u;
      uvs[vi * 2 + 1] = vCoord;
      normals[vi * 3] = profile[j].nx;
      normals[vi * 3 + 1] = profile[j].ny;
      normals[vi * 3 + 2] = 0;
    }
  }

  const quadCount = slices * (k - 1);
  const indices = new Uint16Array(quadCount * 6);
  let ptr = 0;
  for (let i = 0; i < slices; i++) {
    for (let j = 0; j < k - 1; j++) {
      const v00 = i * k + j;
      const v01 = i * k + (j + 1);
      const v10 = (i + 1) * k + j;
      const v11 = (i + 1) * k + (j + 1);
      indices[ptr++] = v00;
      indices[ptr++] = v01;
      indices[ptr++] = v10;
      indices[ptr++] = v01;
      indices[ptr++] = v11;
      indices[ptr++] = v10;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  return geo;
}

function updateCurvedRibbonGeometry(
  geo: THREE.BufferGeometry,
  slices: number,
  profile: readonly RibbonProfilePt[],
  scratch: RoadCurveSample,
  winMinS: number,
  winMaxS: number,
  uvMetersPerRepeat = 10.5,
): void {
  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = geo.getAttribute('normal') as THREE.BufferAttribute;
  const uvAttr = geo.getAttribute('uv') as THREE.BufferAttribute;
  const pos = posAttr.array as Float32Array;
  const norm = normAttr.array as Float32Array;
  const uvs = uvAttr.array as Float32Array;
  const k = profile.length;
  const spanS = winMaxS - winMinS;

  for (let i = 0; i <= slices; i++) {
    const worldS = winMinS + (i / slices) * spanS;
    activeHighwayCourse.sampleAtWorldS(worldS, scratch);
    const cosH = Math.cos(scratch.heading);
    const sinH = Math.sin(scratch.heading);
    const cosB = Math.cos(scratch.bank);
    const sinB = Math.sin(scratch.bank);
    const vCoord = worldS / uvMetersPerRepeat;

    for (let j = 0; j < k; j++) {
      const pt = profile[j];
      // Banked cross-section coordinates in road tangent frame
      const bx = pt.x * cosB - pt.y * sinB;
      const by = pt.x * sinB + pt.y * cosB;
      const o3 = (i * k + j) * 3;
      const o2 = (i * k + j) * 2;
      pos[o3] = scratch.x + cosH * bx;
      pos[o3 + 1] = scratch.y + by;
      pos[o3 + 2] = scratch.z - sinH * bx;

      uvs[o2] = pt.u;
      uvs[o2 + 1] = vCoord;

      const bnx = pt.nx * cosB - pt.ny * sinB;
      const bny = pt.nx * sinB + pt.ny * cosB;
      norm[o3] = cosH * bnx;
      norm[o3 + 1] = bny;
      norm[o3 + 2] = -sinH * bnx;
    }
  }
  posAttr.needsUpdate = true;
  normAttr.needsUpdate = true;
  uvAttr.needsUpdate = true;
}

const ROAD_SURFACE_PROFILE: readonly RibbonProfilePt[] = [
  { x: 9.2, y: -0.005, u: 0, nx: 0, ny: 1 },
  { x: -10.8, y: -0.005, u: 1, nx: 0, ny: 1 },
];

const EMBANKMENT_PROFILE: readonly RibbonProfilePt[] = [
  { x: 86, y: -0.14, u: 0, nx: 0, ny: 1 },
  { x: -86, y: -0.14, u: 1, nx: 0, ny: 1 },
];

// Opposite carriageway dark asphalt deck across the left central barrier (+11.8m .. +24.2m)
const OPPOSITE_ROAD_PROFILE: readonly RibbonProfilePt[] = [
  { x: 24.2, y: -0.02, u: 0, nx: 0, ny: 1 },
  { x: 11.8, y: -0.02, u: 1, nx: 0, ny: 1 },
];

const LEFT_BARRIER_PROFILE: readonly RibbonProfilePt[] = [
  { x: 9.8, y: 0.88, u: 0, nx: 0, ny: 1 },
  { x: 9.22, y: 0.88, u: 0.35, nx: -0.7, ny: 0.7 },
  { x: 9.22, y: 0.0, u: 1, nx: -1, ny: 0 },
];

const RIGHT_BARRIER_PROFILE: readonly RibbonProfilePt[] = [
  { x: -10.82, y: 0.0, u: 0, nx: 1, ny: 0 },
  { x: -10.82, y: 0.88, u: 0.65, nx: 0.7, ny: 0.7 },
  { x: -11.4, y: 0.88, u: 1, nx: 0, ny: 1 },
];

const LEFT_REFLECTOR_PROFILE: readonly RibbonProfilePt[] = [
  { x: 9.16, y: 0.66, u: 0, nx: -1, ny: 0 },
  { x: 9.16, y: 0.59, u: 1, nx: -1, ny: 0 },
];

const RIGHT_REFLECTOR_PROFILE: readonly RibbonProfilePt[] = [
  { x: -10.76, y: 0.59, u: 0, nx: 1, ny: 0 },
  { x: -10.76, y: 0.66, u: 1, nx: 1, ny: 0 },
];

// Arched motorway tunnel concrete vault profile (clears full 20 m 3-lane + emergency shoulder Autobahn!)
const TUNNEL_VAULT_PROFILE: readonly RibbonProfilePt[] = [
  { x: -11.4, y: 0.0, u: 0.0, nx: 1, ny: 0 },
  { x: -11.4, y: 4.1, u: 0.18, nx: 0.96, ny: -0.26 },
  { x: -9.2, y: 6.2, u: 0.34, nx: 0.62, ny: -0.78 },
  { x: -4.2, y: 7.2, u: 0.44, nx: 0.22, ny: -0.97 },
  { x: 0.0, y: 7.45, u: 0.5, nx: 0, ny: -1 },
  { x: 4.2, y: 7.2, u: 0.56, nx: -0.22, ny: -0.97 },
  { x: 9.0, y: 6.2, u: 0.66, nx: -0.62, ny: -0.78 },
  { x: 10.2, y: 4.1, u: 0.82, nx: -0.96, ny: -0.26 },
  { x: 10.2, y: 0.0, u: 1.0, nx: -1, ny: 0 },
];

// Continuous overhead warm-LED tunnel ceiling strip
const TUNNEL_LIGHT_PROFILE: readonly RibbonProfilePt[] = [
  { x: -1.1, y: 7.02, u: 0, nx: 0, ny: -1 },
  { x: 1.1, y: 7.02, u: 1, nx: 0, ny: -1 },
];

function updateCurvedRibbonSpan(
  geo: THREE.BufferGeometry,
  slices: number,
  profile: readonly RibbonProfilePt[],
  minWorldS: number,
  maxWorldS: number,
  scratch: RoadCurveSample,
): void {
  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = geo.getAttribute('normal') as THREE.BufferAttribute;
  const pos = posAttr.array as Float32Array;
  const norm = normAttr.array as Float32Array;
  const k = profile.length;
  const spanS = maxWorldS - minWorldS;

  for (let i = 0; i <= slices; i++) {
    const worldS = minWorldS + (i / slices) * spanS;
    activeHighwayCourse.sampleAtWorldS(worldS, scratch);
    const cosH = Math.cos(scratch.heading);
    const sinH = Math.sin(scratch.heading);
    const cosB = Math.cos(scratch.bank);
    const sinB = Math.sin(scratch.bank);

    for (let j = 0; j < k; j++) {
      const pt = profile[j];
      const bx = pt.x * cosB - pt.y * sinB;
      const by = pt.x * sinB + pt.y * cosB;
      const o3 = (i * k + j) * 3;
      pos[o3] = scratch.x + cosH * bx;
      pos[o3 + 1] = scratch.y + by;
      pos[o3 + 2] = scratch.z - sinH * bx;

      const bnx = pt.nx * cosB - pt.ny * sinB;
      const bny = pt.nx * sinB + pt.ny * cosB;
      norm[o3] = cosH * bnx;
      norm[o3 + 1] = bny;
      norm[o3 + 2] = -sinH * bnx;
    }
  }
  posAttr.needsUpdate = true;
  normAttr.needsUpdate = true;
}

const NightHighwayVenue = memo(function NightHighwayVenue({
  weatherMode,
  active,
}: {
  weatherMode: WeatherMode;
  active: boolean;
}) {
  const isWet = weatherMode === 'rain';
  const roadTex = useMemo(() => cachedTex('hw_autobahn_road', buildHighwayRoadTexture), []);
  const roadRoughTex = useMemo(() => cachedTex('hw_road_rough', buildHighwayRoadRoughnessTexture), []);
  const roadBumpTex = useMemo(() => cachedTex('hw_road_bump', buildHighwayRoadBumpTexture), []);
  const gantryTextures = useMemo(
    () => GANTRY_SPECS.map((spec, idx) => cachedTex(`hw_gantry_${idx}`, () => buildHighwayGantryTexture(spec))),
    [],
  );
  const radarTex = useMemo(() => cachedTex('hw_radar', buildSpeedLimitRadarTexture), []);
  const exitTex3 = useMemo(() => cachedTex('hw_exit3', () => buildExitCountdownTexture(3)), []);
  const exitTex2 = useMemo(() => cachedTex('hw_exit2', () => buildExitCountdownTexture(2)), []);
  const exitTex1 = useMemo(() => cachedTex('hw_exit1', () => buildExitCountdownTexture(1)), []);
  const chevronTex = useMemo(() => cachedTex('hw_chevron', buildCurveChevronTexture), []);
  const policeSideTex = useMemo(() => cachedTex('hw_police_side', buildPoliceSideTexture), []);

  const lampPolesInstRef = useRef<THREE.InstancedMesh>(null);
  const lampArmsInstRef = useRef<THREE.InstancedMesh>(null);
  const lampHeadsInstRef = useRef<THREE.InstancedMesh>(null);
  const gantriesRef = useRef<(THREE.Group | null)[]>([]);
  const signsRef = useRef<(THREE.Group | null)[]>([]);
  const chevronsRef = useRef<(THREE.Group | null)[]>([]);
  const oncomingRef = useRef<(THREE.Group | null)[]>([]);
  const oncomingSRef = useRef<number[]>([26, 62, 104, 138, 174, 210]);
  const radarUnitsRef = useRef<(THREE.Group | null)[]>([]);
  const radarWarningRef = useRef<THREE.Group | null>(null);
  const tunnelGroupRef = useRef<THREE.Group | null>(null);
  const tunnelEntranceRef = useRef<THREE.Group | null>(null);
  const tunnelExitRef = useRef<THREE.Group | null>(null);
  const bridgePylonsRef = useRef<(THREE.Group | null)[]>([]);
  const radarFlashIntensityRef = useRef(0);
  const lastTicketedRadarIdxRef = useRef(-1);
  const scratchRef = useRef<RoadCurveSample>({
    x: 0,
    y: 0,
    z: 0,
    heading: 0,
    curvature: 0,
    bank: 0,
    grade: 0,
  });

  // Persistent zero-allocation curved motorway ribbon geometries
  const curvedGeos = useMemo(() => {
    const road = createCurvedRibbonGeometry(ROAD_RIBBON_SLICES, ROAD_SURFACE_PROFILE, 10.5);
    const ground = createCurvedRibbonGeometry(GROUND_RIBBON_SLICES, EMBANKMENT_PROFILE, 40);
    const oppositeRoad = createCurvedRibbonGeometry(GROUND_RIBBON_SLICES, OPPOSITE_ROAD_PROFILE, 12);
    const leftBarrier = createCurvedRibbonGeometry(ROAD_RIBBON_SLICES, LEFT_BARRIER_PROFILE, 12);
    const rightBarrier = createCurvedRibbonGeometry(ROAD_RIBBON_SLICES, RIGHT_BARRIER_PROFILE, 12);
    const leftReflector = createCurvedRibbonGeometry(ROAD_RIBBON_SLICES, LEFT_REFLECTOR_PROFILE, 12);
    const rightReflector = createCurvedRibbonGeometry(ROAD_RIBBON_SLICES, RIGHT_REFLECTOR_PROFILE, 12);
    const tunnelVault = createCurvedRibbonGeometry(TUNNEL_RIBBON_SLICES, TUNNEL_VAULT_PROFILE, 14);
    const tunnelLight = createCurvedRibbonGeometry(TUNNEL_RIBBON_SLICES, TUNNEL_LIGHT_PROFILE, 14);
    // Initialize immediately at s = 0 in world coordinates so initial paint is never degenerate
    const s = { x: 0, y: 0, z: 0, heading: 0, curvature: 0, bank: 0, grade: 0 };
    updateCurvedRibbonGeometry(road, ROAD_RIBBON_SLICES, ROAD_SURFACE_PROFILE, s, -90, 225, 10.5);
    updateCurvedRibbonGeometry(ground, GROUND_RIBBON_SLICES, EMBANKMENT_PROFILE, s, -90, 225, 40);
    updateCurvedRibbonGeometry(oppositeRoad, GROUND_RIBBON_SLICES, OPPOSITE_ROAD_PROFILE, s, -90, 225, 12);
    updateCurvedRibbonGeometry(leftBarrier, ROAD_RIBBON_SLICES, LEFT_BARRIER_PROFILE, s, -90, 225, 12);
    updateCurvedRibbonGeometry(rightBarrier, ROAD_RIBBON_SLICES, RIGHT_BARRIER_PROFILE, s, -90, 225, 12);
    updateCurvedRibbonGeometry(leftReflector, ROAD_RIBBON_SLICES, LEFT_REFLECTOR_PROFILE, s, -90, 225, 12);
    updateCurvedRibbonGeometry(rightReflector, ROAD_RIBBON_SLICES, RIGHT_REFLECTOR_PROFILE, s, -90, 225, 12);
    return {
      road,
      ground,
      oppositeRoad,
      leftBarrier,
      rightBarrier,
      leftReflector,
      rightReflector,
      tunnelVault,
      tunnelLight,
    };
  }, []);

  // Share geometries & materials across street lamps, curve chevrons & oncoming headlights
  const lampAssets = useMemo(() => {
    const poleGeo = new THREE.CylinderGeometry(0.08, 0.12, 7.6, 8);
    const armGeo = new THREE.BoxGeometry(2.5, 0.1, 0.12);
    const headGeo = new THREE.BoxGeometry(0.68, 0.08, 0.28);
    const chevronPostGeo = new THREE.CylinderGeometry(0.04, 0.045, 1.35, 6);
    const chevronBoardGeo = new THREE.PlaneGeometry(0.95, 0.95);
    const oncomingBulbGeo = new THREE.BoxGeometry(0.32, 0.11, 0.08);
    const oncomingBodyGeo = new THREE.BoxGeometry(1.82, 0.56, 4.35);
    const oncomingCabinGeo = new THREE.BoxGeometry(1.48, 0.44, 2.05);
    const poleMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('metal'),
      color: '#3c4554',
      metalness: 0.85,
      roughness: 0.26,
    });
    const headMat = new THREE.MeshStandardMaterial({
      color: '#fff0d4',
      emissive: '#ffba58',
      emissiveIntensity: 3.6,
      toneMapped: false,
    });
    const chevronMat = new THREE.MeshStandardMaterial({
      map: chevronTex,
      emissive: '#ffaa18',
      emissiveMap: chevronTex,
      emissiveIntensity: 1.85,
      roughness: 0.3,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    const oncomingHeadMat = new THREE.MeshStandardMaterial({
      color: '#f4f8ff',
      emissive: '#dbeeff',
      emissiveIntensity: 4.5,
      toneMapped: false,
      fog: false,
    });
    const oncomingBodyMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('painted_metal'),
      color: '#090c12',
      roughness: 0.32,
      metalness: 0.68,
    });
    const radarHousingMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('painted_metal'),
      color: '#d8dee8',
      roughness: 0.3,
      metalness: 0.65,
    });
    const radarStripeMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('plastic'),
      color: '#f5b800',
      emissive: '#d89000',
      emissiveIntensity: 0.35,
      roughness: 0.42,
      metalness: 0.02,
    });
    const radarLensMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('chrome'),
      color: '#080b12',
      roughness: 0.1,
      metalness: 0.9,
    });
    const radarLedMat = new THREE.MeshStandardMaterial({
      color: '#ff2436',
      emissive: '#ff1e30',
      emissiveIntensity: 3.4,
      toneMapped: false,
    });
    const radarFlashMat = new THREE.MeshStandardMaterial({
      color: '#f2f8ff',
      emissive: '#bfe0ff',
      emissiveIntensity: 0.3,
      toneMapped: false,
    });
    const policeWhiteMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('painted_metal'),
      color: '#eef2f8',
      roughness: 0.24,
      metalness: 0.62,
    });
    const policeBlueMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('painted_metal'),
      color: '#0042a6',
      roughness: 0.26,
      metalness: 0.65,
    });
    const policeSideMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('painted_metal', { includeAlbedo: false, useBumpInsteadOfNormal: true }),
      map: policeSideTex,
      roughness: 0.28,
      metalness: 0.45,
    });
    const policeGlassMat = new THREE.MeshStandardMaterial({
      color: '#0c1320',
      roughness: 0.08,
      metalness: 0.82,
    });
    const policeTireMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('rubber'),
      color: '#11141a',
      roughness: 0.86,
      metalness: 0.0,
    });
    const policeRedBarMat = new THREE.MeshStandardMaterial({
      color: '#ff2030',
      emissive: '#ff1224',
      emissiveIntensity: 5.5,
      toneMapped: false,
    });
    const policeBlueBarMat = new THREE.MeshStandardMaterial({
      color: '#1e88ff',
      emissive: '#1474ff',
      emissiveIntensity: 5.5,
      toneMapped: false,
    });
    const policeTailMat = new THREE.MeshStandardMaterial({
      color: '#880a14',
      emissive: '#ff1a2c',
      emissiveIntensity: 2.2,
      toneMapped: false,
    });
    const policeHazardMat = new THREE.MeshStandardMaterial({
      color: '#ff9a14',
      emissive: '#ff8c00',
      emissiveIntensity: 2.4,
      toneMapped: false,
    });
    const radarBayMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('concrete'),
      color: '#181c24',
      roughness: 0.88,
      metalness: 0.0,
    });
    const tunnelConcreteMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('concrete'),
      color: '#252b36',
      roughness: 0.9,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    const tunnelLedMat = new THREE.MeshStandardMaterial({
      color: '#fff4de',
      emissive: '#ffcf78',
      emissiveIntensity: 2.9,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    const bridgeTowerMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('concrete'),
      color: '#cfd8e6',
      roughness: 0.84,
      metalness: 0.0,
    });
    const bridgeSteelMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('metal'),
      color: '#344156',
      roughness: 0.28,
      metalness: 0.85,
    });
    const bridgeCableMat = new THREE.MeshStandardMaterial({
      color: '#b8d4f8',
      emissive: '#3e84ee',
      emissiveIntensity: 1.6,
      toneMapped: false,
    });
    const bridgeDeckLedMat = new THREE.MeshStandardMaterial({
      color: '#ffd68a',
      emissive: '#ffaa32',
      emissiveIntensity: 2.2,
      toneMapped: false,
    });
    const bridgeSeaMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('water'),
      color: '#061830',
      roughness: 0.14,
      metalness: 0.22,
    });
    const bridgeBeaconMat = new THREE.MeshStandardMaterial({
      color: '#ff2436',
      emissive: '#ff1224',
      emissiveIntensity: 5.5,
      toneMapped: false,
    });
    return {
      poleGeo,
      armGeo,
      headGeo,
      chevronPostGeo,
      chevronBoardGeo,
      oncomingBulbGeo,
      oncomingBodyGeo,
      oncomingCabinGeo,
      poleMat,
      headMat,
      chevronMat,
      oncomingHeadMat,
      oncomingBodyMat,
      radarHousingMat,
      radarStripeMat,
      radarLensMat,
      radarLedMat,
      radarFlashMat,
      policeWhiteMat,
      policeBlueMat,
      policeSideMat,
      policeGlassMat,
      policeTireMat,
      policeRedBarMat,
      policeBlueBarMat,
      policeTailMat,
      policeHazardMat,
      radarBayMat,
      tunnelConcreteMat,
      tunnelLedMat,
      bridgeTowerMat,
      bridgeSteelMat,
      bridgeCableMat,
      bridgeDeckLedMat,
      bridgeSeaMat,
      bridgeBeaconMat,
    };
  }, [chevronTex, policeSideTex]);

  useEffect(() => {
    return () => {
      Object.values(curvedGeos).forEach((g) => g.dispose());
      lampAssets.poleGeo.dispose();
      lampAssets.armGeo.dispose();
      lampAssets.headGeo.dispose();
      lampAssets.chevronPostGeo.dispose();
      lampAssets.chevronBoardGeo.dispose();
      lampAssets.oncomingBulbGeo.dispose();
      lampAssets.oncomingBodyGeo.dispose();
      lampAssets.oncomingCabinGeo.dispose();
      lampAssets.poleMat.dispose();
      lampAssets.headMat.dispose();
      lampAssets.chevronMat.dispose();
      lampAssets.oncomingHeadMat.dispose();
      lampAssets.oncomingBodyMat.dispose();
      lampAssets.radarHousingMat.dispose();
      lampAssets.radarStripeMat.dispose();
      lampAssets.radarLensMat.dispose();
      lampAssets.radarLedMat.dispose();
      lampAssets.radarFlashMat.dispose();
      lampAssets.policeWhiteMat.dispose();
      lampAssets.policeBlueMat.dispose();
      lampAssets.policeSideMat.dispose();
      lampAssets.policeGlassMat.dispose();
      lampAssets.policeTireMat.dispose();
      lampAssets.policeRedBarMat.dispose();
      lampAssets.policeBlueBarMat.dispose();
      lampAssets.policeTailMat.dispose();
      lampAssets.policeHazardMat.dispose();
      lampAssets.radarBayMat.dispose();
      lampAssets.tunnelConcreteMat.dispose();
      lampAssets.tunnelLedMat.dispose();
      lampAssets.bridgeTowerMat.dispose();
      lampAssets.bridgeSteelMat.dispose();
      lampAssets.bridgeCableMat.dispose();
      lampAssets.bridgeDeckLedMat.dispose();
      lampAssets.bridgeSeaMat.dispose();
      lampAssets.bridgeBeaconMat.dispose();
    };
  }, [curvedGeos, lampAssets]);

  const lastHwSRef = useRef<number>(Number.NaN);
  const lastHwFacingRef = useRef<boolean>(true);
  const lastHwResetNonceRef = useRef<number>(-1);

  useFrame((state, delta) => {
    if (!active) return;
    const dt = Math.min(delta, 0.05);
    const store = useConfiguratorStore.getState();
    const carS = liveDriveMotion.routeProgressMeters;
    const s = scratchRef.current;

    // Orient 320 m world-space window toward actual car heading so 180° U-turns still show 220 m road ahead!
    activeHighwayCourse.sampleAtWorldS(carS, s);
    const facingForward =
      Math.sin(liveDriveMotion.heading) * Math.sin(s.heading) +
        Math.cos(liveDriveMotion.heading) * Math.cos(s.heading) >=
      0;
    const winMinS = Math.max(-100, carS - (facingForward ? 95 : 220));
    const winMaxS = carS + (facingForward ? 225 : 95);

    const hwDirty =
      !Number.isFinite(lastHwSRef.current) ||
      store.highwayResetNonce !== lastHwResetNonceRef.current ||
      Math.abs(carS - lastHwSRef.current) >= 6.0 ||
      facingForward !== lastHwFacingRef.current;
    if (hwDirty) {
      lastHwSRef.current = carS;
      lastHwFacingRef.current = facingForward;
      lastHwResetNonceRef.current = store.highwayResetNonce;

      // 1. Update all motorway ribbons directly in fixed 3D WORLD coordinates (zero allocations!)
      updateCurvedRibbonGeometry(curvedGeos.road, ROAD_RIBBON_SLICES, ROAD_SURFACE_PROFILE, s, winMinS, winMaxS, 10.5);
      updateCurvedRibbonGeometry(curvedGeos.ground, GROUND_RIBBON_SLICES, EMBANKMENT_PROFILE, s, winMinS, winMaxS, 40);
      updateCurvedRibbonGeometry(curvedGeos.oppositeRoad, GROUND_RIBBON_SLICES, OPPOSITE_ROAD_PROFILE, s, winMinS, winMaxS, 12);
      updateCurvedRibbonGeometry(curvedGeos.leftBarrier, ROAD_RIBBON_SLICES, LEFT_BARRIER_PROFILE, s, winMinS, winMaxS, 12);
      updateCurvedRibbonGeometry(curvedGeos.rightBarrier, ROAD_RIBBON_SLICES, RIGHT_BARRIER_PROFILE, s, winMinS, winMaxS, 12);
      updateCurvedRibbonGeometry(curvedGeos.leftReflector, ROAD_RIBBON_SLICES, LEFT_REFLECTOR_PROFILE, s, winMinS, winMaxS, 12);
      updateCurvedRibbonGeometry(curvedGeos.rightReflector, ROAD_RIBBON_SLICES, RIGHT_REFLECTOR_PROFILE, s, winMinS, winMaxS, 12);

      // 2. InstancedMesh Autobahn LED light masts every 55 m on left (+9.7 m) & right (-11.3 m) barriers!
      const poleMesh = lampPolesInstRef.current;
      const armMesh = lampArmsInstRef.current;
      const headMesh = lampHeadsInstRef.current;
      if (poleMesh && armMesh && headMesh) {
        const baseLampIdx = Math.floor(winMinS / LAMP_SPACING);
        let inst = 0;
        for (let i = 0; i < LAMP_SLOTS; i++) {
          const targetS = (baseLampIdx + i) * LAMP_SPACING;
          activeHighwayCourse.sampleAtWorldS(targetS, s);
          const cosH = Math.cos(s.heading);
          const sinH = Math.sin(s.heading);
          const cosB = Math.cos(s.bank);
          const sinB = Math.sin(s.bank);
          for (let side = 0; side < 2; side++) {
            const isLeft = side === 0;
            const xBase = isLeft ? 9.7 : -11.3;
            const armOffX = isLeft ? -1.2 : 1.2;
            const headOffX = isLeft ? -2.25 : 2.25;

            _hwLampDummy.rotation.order = 'YXZ';
            _hwLampDummy.rotation.set(-s.grade, s.heading, s.bank);
            _hwLampDummy.scale.set(1, 1, 1);

            _hwLampDummy.position.set(
              s.x + cosH * xBase * cosB,
              s.y + xBase * sinB + 3.8,
              s.z - sinH * xBase * cosB,
            );
            _hwLampDummy.updateMatrix();
            poleMesh.setMatrixAt(inst, _hwLampDummy.matrix);

            const xArm = xBase + armOffX;
            _hwLampDummy.position.set(
              s.x + cosH * xArm * cosB,
              s.y + xArm * sinB + 7.45,
              s.z - sinH * xArm * cosB,
            );
            _hwLampDummy.updateMatrix();
            armMesh.setMatrixAt(inst, _hwLampDummy.matrix);

            const xHead = xBase + headOffX;
            _hwLampDummy.position.set(
              s.x + cosH * xHead * cosB,
              s.y + xHead * sinB + 7.36,
              s.z - sinH * xHead * cosB,
            );
            _hwLampDummy.updateMatrix();
            headMesh.setMatrixAt(inst, _hwLampDummy.matrix);
            inst++;
          }
        }
        poleMesh.instanceMatrix.needsUpdate = true;
        armMesh.instanceMatrix.needsUpdate = true;
        headMesh.instanceMatrix.needsUpdate = true;
      }

      // 3. Align Turkish KGM overhead gantry bridges on fixed world-S grid
      const baseGantryIdx = Math.max(0, Math.floor((winMinS - 26) / GANTRY_SPACING));
      for (let i = 0; i < GANTRY_SPECS.length; i++) {
        const g = gantriesRef.current[i];
        if (!g) continue;
        const targetS = (baseGantryIdx + i) * GANTRY_SPACING + 26;
        if (targetS < winMinS - 10 || targetS > winMaxS + 10) {
          g.visible = false;
          continue;
        }
        g.visible = true;
        activeHighwayCourse.sampleAtWorldS(targetS, s);
        g.position.set(s.x, s.y, s.z);
        g.rotation.order = 'YXZ';
        g.rotation.set(0, s.heading, s.bank);
      }

      // 4. Align roadside 130 Radar, Exit Countdown & SOS boxes on fixed world-S grid
      const baseSignIdx = Math.max(0, Math.floor((winMinS - 16) / ROADSIDE_SIGN_SPACING));
      for (let i = 0; i < ROADSIDE_SIGN_SLOTS; i++) {
        const sg = signsRef.current[i];
        if (!sg) continue;
        const targetS = (baseSignIdx + i) * ROADSIDE_SIGN_SPACING + 16;
        if (targetS < winMinS - 8 || targetS > winMaxS + 8) {
          sg.visible = false;
          continue;
        }
        sg.visible = true;
        activeHighwayCourse.sampleAtWorldS(targetS, s);
        sg.position.set(s.x, s.y, s.z);
        sg.rotation.order = 'YXZ';
        sg.rotation.set(0, s.heading, s.bank);
      }

      // 5. Dynamically illuminate Turkish yellow/black curve chevron signs along OUTSIDE barrier of bends!
      const baseChevS = Math.max(0, Math.floor(winMinS / CURVE_CHEVRON_SPACING) * CURVE_CHEVRON_SPACING);
      let chevUsed = 0;
      for (
        let targetWorldS = baseChevS;
        targetWorldS <= winMaxS - 8 && chevUsed < CURVE_CHEVRON_SLOTS;
        targetWorldS += CURVE_CHEVRON_SPACING
      ) {
        activeHighwayCourse.sampleAtWorldS(targetWorldS, s);
        const absK = Math.abs(s.curvature);
        if (absK < 0.0032) continue;
        const ch = chevronsRef.current[chevUsed++];
        if (!ch) continue;
        ch.visible = true;
        const isLeftTurn = s.curvature > 0;
        const sideX = isLeftTurn ? -9.5 : 9.5;
        const cosH = Math.cos(s.heading);
        const sinH = Math.sin(s.heading);
        const cosB = Math.cos(s.bank);
        const sinB = Math.sin(s.bank);
        ch.position.set(
          s.x + cosH * sideX * cosB,
          s.y + sideX * sinB + 0.08,
          s.z - sinH * sideX * cosB,
        );
        ch.rotation.order = 'YXZ';
        ch.rotation.set(0, s.heading + (isLeftTurn ? 0.16 : -0.16), 0);
        ch.scale.set(isLeftTurn ? 1 : -1, 1, 1);
      }
      for (let i = chevUsed; i < CURVE_CHEVRON_SLOTS; i++) {
        const ch = chevronsRef.current[i];
        if (ch) ch.visible = false;
      }
    }

    if (roadTex) {
      roadTex.offset.y = 0;
      if (roadRoughTex) roadRoughTex.offset.y = 0;
      if (roadBumpTex) roadBumpTex.offset.y = 0;
    }

    // 6. Distant oncoming traffic headlight stream on separated opposite motorway carriageway (world-S!)
    const oncomingArr = oncomingSRef.current;
    for (let i = 0; i < ONCOMING_CAR_SLOTS; i++) {
      const og = oncomingRef.current[i];
      const oppSpeedMps = 26 + (i % 3) * 6;
      oncomingArr[i] -= oppSpeedMps * dt;
      if (oncomingArr[i] < winMinS - 18 || oncomingArr[i] > winMaxS + 45) {
        oncomingArr[i] = winMaxS - 6 - (i * 34) % 210;
      }
      if (!og) continue;
      const targetS = oncomingArr[i];
      if (targetS < winMinS || targetS > winMaxS - 4) {
        og.visible = false;
        continue;
      }
      og.visible = true;
      activeHighwayCourse.sampleAtWorldS(targetS, s);
      const laneOff = i % 2 === 0 ? 14.5 : 19.2;
      const cosH = Math.cos(s.heading);
      const sinH = Math.sin(s.heading);
      og.position.set(s.x + cosH * laneOff, s.y, s.z - sinH * laneOff);
      og.rotation.order = 'YXZ';
      og.rotation.set(s.grade, s.heading + Math.PI, -s.bank);
    }

    // 7. Roadside EDS Speed Radar Cameras on right shoulder (4 km spacing!)
    if (carS < 4) {
      lastTicketedRadarIdxRef.current = -1;
    }
    const baseRadarIdx = Math.max(
      0,
      Math.floor((carS - RADAR_FIRST_WORLD_S + 26) / RADAR_CAMERA_SPACING),
    );
    const nextRadarWorldS = RADAR_FIRST_WORLD_S + baseRadarIdx * RADAR_CAMERA_SPACING;
    if (radarWarningRef.current) {
      const warnWorldS = nextRadarWorldS - RADAR_WARNING_LEAD_METERS;
      if (warnWorldS < winMinS || warnWorldS > winMaxS - 6) {
        radarWarningRef.current.visible = false;
      } else {
        radarWarningRef.current.visible = true;
        activeHighwayCourse.sampleAtWorldS(warnWorldS, s);
        radarWarningRef.current.position.set(s.x, s.y, s.z);
        radarWarningRef.current.rotation.order = 'YXZ';
        radarWarningRef.current.rotation.set(0, s.heading, s.bank);
      }
    }
    for (let ri = 0; ri < RADAR_CAMERA_SLOTS; ri++) {
      const unit = radarUnitsRef.current[ri];
      if (!unit) continue;
      const radarIdx = baseRadarIdx + ri;
      const radarWorldS = RADAR_FIRST_WORLD_S + radarIdx * RADAR_CAMERA_SPACING;
      if (radarWorldS < winMinS || radarWorldS > winMaxS - 6) {
        unit.visible = false;
        continue;
      }
      unit.visible = true;
      activeHighwayCourse.sampleAtWorldS(radarWorldS, s);
      const shoulderX = -7.85;
      const cosH = Math.cos(s.heading);
      const sinH = Math.sin(s.heading);
      const cosB = Math.cos(s.bank);
      const sinB = Math.sin(s.bank);
      unit.position.set(
        s.x + cosH * shoulderX * cosB,
        s.y + shoulderX * sinB,
        s.z - sinH * shoulderX * cosB,
      );
      unit.rotation.order = 'YXZ';
      unit.rotation.set(0, s.heading, s.bank);

      const relToRadar = radarWorldS - carS;
      const absSpdKmh = Math.abs(liveDriveMotion.speedKmh);
      if (
        store.drivingMode === 'highway' &&
        !store.crashed &&
        relToRadar <= 3.5 &&
        relToRadar >= -6.5 &&
        absSpdKmh > HIGHWAY_SPEED_LIMIT_KMH &&
        lastTicketedRadarIdxRef.current !== radarIdx
      ) {
        lastTicketedRadarIdxRef.current = radarIdx;
        radarFlashIntensityRef.current = 1.0;
        const activeCarName = getCarById(store.activeCarId).fullName;
        store.issueRadarTicket(Math.round(absSpdKmh), activeCarName, carS);
        v10Audio.playRadarFlash();
      }
    }

    // Smooth camera strobe flash decay on the 3D radar unit
    if (radarFlashIntensityRef.current > 0.001) {
      radarFlashIntensityRef.current = Math.max(0, radarFlashIntensityRef.current - dt * 3.4);
      lampAssets.radarFlashMat.emissiveIntensity = 0.3 + radarFlashIntensityRef.current * 24;
    } else if (lampAssets.radarFlashMat.emissiveIntensity !== 0.3) {
      lampAssets.radarFlashMat.emissiveIntensity = 0.3;
    }

    // Authentic alternating Turkish Police roof lightbar (Çakar: Red/Blue double-strobe) + shoulder hazards
    const t = state.clock.elapsedTime;
    const strobeRate = radarFlashIntensityRef.current > 0.05 ? 14 : 7.5;
    const phase = (t * strobeRate) % 2;
    const redOn = phase < 0.35 || (phase > 0.5 && phase < 0.85);
    const blueOn = (phase > 1.0 && phase < 1.35) || (phase > 1.5 && phase < 1.85);
    lampAssets.policeRedBarMat.emissiveIntensity = redOn ? 7.8 : 0.25;
    lampAssets.policeBlueBarMat.emissiveIntensity = blueOn ? 7.8 : 0.25;
    lampAssets.policeHazardMat.emissiveIntensity = Math.sin(t * 7.2) > 0 ? 3.2 : 0.15;

    // 8. Curved Illuminated Motorway Tunnel ("Bolu / Avrasya Tüneli") + Live Exhaust Reverb Echo!
    const tunIdx = Math.max(0, Math.floor((carS - TUNNEL_FIRST_S + 80) / LANDMARK_INTERVAL));
    const tunStartS = TUNNEL_FIRST_S + tunIdx * LANDMARK_INTERVAL;
    const tunEndS = tunStartS + TUNNEL_LENGTH;
    const tunVisible = tunEndS > winMinS && tunStartS < winMaxS;
    if (tunnelGroupRef.current) {
      tunnelGroupRef.current.visible = tunVisible;
    }
    if (tunVisible) {
      const clampedStart = Math.max(winMinS, tunStartS);
      const clampedEnd = Math.min(winMaxS, tunEndS);
      if (clampedEnd - clampedStart > 4) {
        updateCurvedRibbonSpan(
          curvedGeos.tunnelVault,
          TUNNEL_RIBBON_SLICES,
          TUNNEL_VAULT_PROFILE,
          clampedStart,
          clampedEnd,
          s,
        );
        updateCurvedRibbonSpan(
          curvedGeos.tunnelLight,
          TUNNEL_RIBBON_SLICES,
          TUNNEL_LIGHT_PROFILE,
          clampedStart,
          clampedEnd,
          s,
        );
      }
      if (tunnelEntranceRef.current) {
        const showEnt = tunStartS >= winMinS && tunStartS <= winMaxS;
        tunnelEntranceRef.current.visible = showEnt;
        if (showEnt) {
          activeHighwayCourse.sampleAtWorldS(tunStartS, s);
          tunnelEntranceRef.current.position.set(s.x, s.y, s.z);
          tunnelEntranceRef.current.rotation.order = 'YXZ';
          tunnelEntranceRef.current.rotation.set(0, s.heading, s.bank);
        }
      }
      if (tunnelExitRef.current) {
        const showExit = tunEndS >= winMinS && tunEndS <= winMaxS;
        tunnelExitRef.current.visible = showExit;
        if (showExit) {
          activeHighwayCourse.sampleAtWorldS(tunEndS, s);
          tunnelExitRef.current.position.set(s.x, s.y, s.z);
          tunnelExitRef.current.rotation.order = 'YXZ';
          tunnelExitRef.current.rotation.set(0, s.heading, s.bank);
        }
      }
    }
    const insideTunnel =
      store.drivingMode === 'highway' && !store.crashed && carS >= tunStartS - 6 && carS <= tunEndS + 4;
    liveDriveMotion.inTunnel = insideTunnel;
    v10Audio.setTunnelEcho(insideTunnel ? 1 : 0);

    // 9. Towering Illuminated Cable-Stayed Suspension Bridge ("Yavuz Sultan Selim / Osmangazi Köprüsü")
    const brIdx = Math.max(0, Math.floor((carS - BRIDGE_FIRST_S + 160) / LANDMARK_INTERVAL));
    const brBaseS = BRIDGE_FIRST_S + brIdx * LANDMARK_INTERVAL;
    for (let pi = 0; pi < 2; pi++) {
      const pylon = bridgePylonsRef.current[pi];
      if (!pylon) continue;
      const pylonWorldS = brBaseS + pi * BRIDGE_PYLON_SPAN;
      if (pylonWorldS < winMinS - 10 || pylonWorldS > winMaxS + 10) {
        pylon.visible = false;
        continue;
      }
      pylon.visible = true;
      activeHighwayCourse.sampleAtWorldS(pylonWorldS, s);
      pylon.position.set(s.x, s.y, s.z);
      pylon.rotation.order = 'YXZ';
      pylon.rotation.set(0, s.heading, s.bank);
    }
    lampAssets.bridgeBeaconMat.emissiveIntensity = Math.sin(t * 3.8) > 0.25 ? 7.2 : 0.8;
  }, -3);

  return (
    <group name="venue_night_highway" visible={active}>
      {/* Dynamic Curved 3-Lane Night Motorway Asphalt Ribbon (Albedo + Roughness + Bump PBR) */}
      <mesh geometry={curvedGeos.road} receiveShadow frustumCulled={false}>
        <meshStandardMaterial
          map={roadTex}
          roughnessMap={roadRoughTex ?? undefined}
          bumpMap={roadBumpTex ?? undefined}
          bumpScale={0.015}
          color={isWet ? '#18202c' : '#262b35'}
          roughness={isWet ? 0.16 : 0.78}
          metalness={isWet ? 0.42 : 0.08}
          envMapIntensity={isWet ? 1.8 : 0.95}
        />
      </mesh>
      {/* Separated Opposite Carriageway Deck */}
      <mesh geometry={curvedGeos.oppositeRoad} frustumCulled={false}>
        <meshStandardMaterial {...getPbrProps('concrete', { useBumpInsteadOfNormal: true })} color="#141820" roughness={0.82} metalness={0.0} />
      </mesh>
      {/* Dark Embankment Valley Ground Following Curves & Viaduct Elevation */}
      <mesh geometry={curvedGeos.ground} frustumCulled={false}>
        <meshStandardMaterial {...getPbrProps('earth', { useBumpInsteadOfNormal: true })} color="#0c1218" roughness={0.94} metalness={0.0} />
      </mesh>

      {/* Dynamic Curved Concrete Jersey Barriers + Glowing Amber Reflective Strips */}
      <mesh geometry={curvedGeos.leftBarrier} frustumCulled={false}>
        <meshStandardMaterial {...getPbrProps('concrete', { useBumpInsteadOfNormal: true })} color="#2c3340" roughness={0.9} metalness={0.0} />
      </mesh>
      <mesh geometry={curvedGeos.rightBarrier} frustumCulled={false}>
        <meshStandardMaterial {...getPbrProps('concrete', { useBumpInsteadOfNormal: true })} color="#2c3340" roughness={0.9} metalness={0.0} />
      </mesh>
      <mesh geometry={curvedGeos.leftReflector} frustumCulled={false}>
        <meshStandardMaterial
          color="#ffd268"
          emissive="#ffaa22"
          emissiveIntensity={1.65}
          toneMapped={false}
        />
      </mesh>
      <mesh geometry={curvedGeos.rightReflector} frustumCulled={false}>
        <meshStandardMaterial
          color="#ffd268"
          emissive="#ffaa22"
          emissiveIntensity={1.65}
          toneMapped={false}
        />
      </mesh>

      {/* Dynamic Outside-Barrier Luminous Curve Direction Chevrons (<<< / >>>) */}
      {Array.from({ length: CURVE_CHEVRON_SLOTS }).map((_, ci) => (
        <group
          key={`chev-${ci}`}
          ref={(el) => {
            chevronsRef.current[ci] = el;
          }}
          visible={false}
        >
          <mesh position={[0, 0.7, 0]} geometry={lampAssets.chevronPostGeo} material={lampAssets.poleMat} />
          <mesh
            position={[0, 1.38, -0.05]}
            rotation={[0, Math.PI, 0]}
            geometry={lampAssets.chevronBoardGeo}
            material={lampAssets.chevronMat}
          />
        </group>
      ))}

      {/* Distant Oncoming Motorway Headlights Streaming Past Across Central Divider */}
      {Array.from({ length: ONCOMING_CAR_SLOTS }).map((_, oi) => (
        <group
          key={`opp-${oi}`}
          ref={(el) => {
            oncomingRef.current[oi] = el;
          }}
        >
          <mesh position={[0, 0.52, 0]} geometry={lampAssets.oncomingBodyGeo} material={lampAssets.oncomingBodyMat} />
          <mesh position={[0, 0.98, -0.18]} geometry={lampAssets.oncomingCabinGeo} material={lampAssets.oncomingBodyMat} />
          <mesh position={[-0.64, 0.56, 2.19]} geometry={lampAssets.oncomingBulbGeo} material={lampAssets.oncomingHeadMat} />
          <mesh position={[0.64, 0.56, 2.19]} geometry={lampAssets.oncomingBulbGeo} material={lampAssets.oncomingHeadMat} />
        </group>
      ))}

      {/* Curved Illuminated Motorway Tunnel Vault + LED Ceiling Strip + Entrance/Exit Portals */}
      <group ref={tunnelGroupRef} visible={false}>
        <mesh geometry={curvedGeos.tunnelVault} material={lampAssets.tunnelConcreteMat} frustumCulled={false} />
        <mesh geometry={curvedGeos.tunnelLight} material={lampAssets.tunnelLedMat} frustumCulled={false} />
        <group ref={tunnelEntranceRef} visible={false}>
          <mesh position={[0, 7.6, 0]} material={lampAssets.tunnelConcreteMat}>
            <boxGeometry args={[20.8, 1.4, 1.4]} />
          </mesh>
          <mesh position={[-10.0, 3.8, 0]} material={lampAssets.tunnelConcreteMat}>
            <boxGeometry args={[1.1, 7.6, 1.4]} />
          </mesh>
          <mesh position={[10.0, 3.8, 0]} material={lampAssets.tunnelConcreteMat}>
            <boxGeometry args={[1.1, 7.6, 1.4]} />
          </mesh>
          <mesh position={[0, 7.45, -0.74]} material={lampAssets.tunnelLedMat}>
            <boxGeometry args={[9.4, 0.32, 0.08]} />
          </mesh>
        </group>
        <group ref={tunnelExitRef} visible={false}>
          <mesh position={[0, 7.6, 0]} material={lampAssets.tunnelConcreteMat}>
            <boxGeometry args={[20.8, 1.4, 1.4]} />
          </mesh>
        </group>
      </group>

      {/* Realistic Turkish Suspension & Cable-Stayed Bridge ("Yavuz Sultan Selim / Osmangazi Köprüsü") */}
      {[0, 1].map((pi) => (
        <group
          key={`bridge-pylon-${pi}`}
          ref={(el) => {
            bridgePylonsRef.current[pi] = el;
          }}
          visible={false}
        >
          {/* Deep Bosphorus / Sea Dark Water Surface Below Bridge Deck */}
          <mesh position={[0, -14, 0]} rotation={[-Math.PI / 2, 0, 0]} material={lampAssets.bridgeSeaMat}>
            <planeGeometry args={[180, 210]} />
          </mesh>

          {/* Tapered Architectural A-Frame Concrete Towers (46m high + deep sea piers) */}
          {[-1, 1].map((sideSign, tidx) => {
            const baseX = sideSign * 11.4;
            return (
              <group key={tidx} position={[baseX, 0, 0]}>
                {/* Submerged & Lower Concrete Foundation Pier */}
                <mesh position={[0, -7.0, 0]} material={lampAssets.bridgeTowerMat}>
                  <boxGeometry args={[3.0, 14.5, 4.2]} />
                </mesh>
                {/* Lower Tapered Tower Shaft (0m .. 24m) */}
                <mesh
                  position={[-sideSign * 0.45, 12.0, 0]}
                  rotation={[0, 0, sideSign * 0.036]}
                  material={lampAssets.bridgeTowerMat}
                >
                  <boxGeometry args={[2.1, 24.5, 3.0]} />
                </mesh>
                {/* Upper Tapered A-Frame Tower Spire (24m .. 46m) */}
                <mesh
                  position={[-sideSign * 1.45, 34.5, 0]}
                  rotation={[0, 0, sideSign * 0.052]}
                  material={lampAssets.bridgeTowerMat}
                >
                  <boxGeometry args={[1.55, 22.5, 2.3]} />
                </mesh>
                {/* Architectural Illuminated Tower Edge Uplight Strip */}
                <mesh
                  position={[-sideSign * 1.1, 23.0, -1.35]}
                  rotation={[0, 0, sideSign * 0.044]}
                  material={lampAssets.bridgeDeckLedMat}
                >
                  <boxGeometry args={[0.16, 42, 0.08]} />
                </mesh>
                {/* Cable Saddle Cap + Pulsing Red Aviation Beacon */}
                <mesh position={[-sideSign * 2.05, 46.0, 0]} material={lampAssets.bridgeSteelMat}>
                  <boxGeometry args={[1.9, 1.1, 2.6]} />
                </mesh>
                <mesh position={[-sideSign * 2.05, 47.0, 0]} material={lampAssets.bridgeBeaconMat}>
                  <sphereGeometry args={[0.45, 10, 10]} />
                </mesh>

                {/* 16 Illuminated Steel Stay Cables Fanning Forward & Backward to Deck Edge */}
                {[-1, 1].map((dirZ) =>
                  [1, 2, 3, 4, 5, 6, 7, 8].map((ci) => {
                    const deckZ = dirZ * ci * 11.2;
                    const topY = 44.5 - ci * 2.25;
                    const topX = -sideSign * (1.85 - ci * 0.14);
                    const deckX = -sideSign * 1.65;
                    const dx = deckX - topX;
                    const dy = 1.15 - topY;
                    const dz = deckZ;
                    const len = Math.hypot(dx, dy, dz);
                    const pitch = Math.atan2(dz, -dy);
                    return (
                      <mesh
                        key={`${dirZ}-${ci}`}
                        position={[(topX + deckX) * 0.5, (topY + 1.15) * 0.5, deckZ * 0.5]}
                        rotation={[pitch, 0, 0]}
                        material={lampAssets.bridgeCableMat}
                      >
                        <cylinderGeometry args={[0.065, 0.065, len, 6]} />
                      </mesh>
                    );
                  }),
                )}

                {/* Steel Side Bridge Truss Railings & Continuous Warm LED Deck Illumination */}
                <mesh position={[-sideSign * 1.75, 1.55, 0]} material={lampAssets.bridgeSteelMat}>
                  <boxGeometry args={[0.26, 1.1, 182]} />
                </mesh>
                <mesh position={[-sideSign * 1.62, 1.98, 0]} material={lampAssets.bridgeDeckLedMat}>
                  <boxGeometry args={[0.1, 0.1, 182]} />
                </mesh>
              </group>
            );
          })}

          {/* 3 Architectural Horizontal Cross-Bracing Struts (16m, 29m, 42m) */}
          <mesh position={[0, 16.5, 0]} material={lampAssets.bridgeTowerMat}>
            <boxGeometry args={[21.8, 1.65, 2.1]} />
          </mesh>
          <mesh position={[0, 29.5, 0]} material={lampAssets.bridgeTowerMat}>
            <boxGeometry args={[20.2, 1.55, 1.95]} />
          </mesh>
          <mesh position={[0, 42.5, 0]} material={lampAssets.bridgeTowerMat}>
            <boxGeometry args={[18.8, 1.85, 2.2]} />
          </mesh>
          {/* Illuminated Architectural Bridge Arch Accent Bars */}
          <mesh position={[0, 42.5, -1.14]} material={lampAssets.bridgeCableMat}>
            <boxGeometry args={[16.8, 0.32, 0.08]} />
          </mesh>
          <mesh position={[0, 29.5, -1.02]} material={lampAssets.bridgeDeckLedMat}>
            <boxGeometry args={[18.2, 0.22, 0.08]} />
          </mesh>
        </group>
      ))}

      {/* Roadside Single-Camera Speed Radar + Turkish Traffic Police Patrol Car (Right Shoulder) */}
      {Array.from({ length: RADAR_CAMERA_SLOTS }).map((_, ri) => (
        <group
          key={`radar-${ri}`}
          ref={(el) => {
            radarUnitsRef.current[ri] = el;
          }}
          visible={false}
        >
          {/* 1 Single-Camera Roadside Speed Radar Tripod Unit right in front of Police Car */}
          <group position={[0.72, 0, -1.6]}>
            <mesh position={[0, 1.05, 0]} material={lampAssets.poleMat}>
              <cylinderGeometry args={[0.045, 0.06, 2.1, 8]} />
            </mesh>
            <mesh position={[0, 0.78, 0]} material={lampAssets.radarStripeMat}>
              <cylinderGeometry args={[0.064, 0.064, 0.28, 8]} />
            </mesh>
            <group position={[0.12, 2.08, 0]} rotation={[0, -0.26, 0]}>
              <mesh material={lampAssets.radarHousingMat}>
                <boxGeometry args={[0.46, 0.44, 0.5]} />
              </mesh>
              {/* Single Prominent Optical Radar Camera Lens + Flash Ring */}
              <mesh position={[0, 0, -0.26]} rotation={[Math.PI / 2, 0, 0]} material={lampAssets.radarFlashMat}>
                <cylinderGeometry args={[0.165, 0.165, 0.04, 20]} />
              </mesh>
              <mesh position={[0, 0, -0.28]} rotation={[Math.PI / 2, 0, 0]} material={lampAssets.radarLensMat}>
                <cylinderGeometry args={[0.115, 0.115, 0.05, 18]} />
              </mesh>
              <mesh position={[0.16, 0.14, -0.26]} material={lampAssets.radarLedMat}>
                <sphereGeometry args={[0.028, 8, 8]} />
              </mesh>
            </group>
          </group>

          {/* Parked Turkish Traffic Police Patrol Car ("TRAFİK POLİSİ · 112") on Right Emergency Shoulder */}
          <group position={[0, 0, 2.6]} rotation={[0, 0.08, 0]}>
            {/* Lower Sedan Body + Blue Front/Rear Bumper Trim */}
            <mesh position={[0, 0.52, 0]} material={lampAssets.policeWhiteMat}>
              <boxGeometry args={[1.82, 0.54, 4.46]} />
            </mesh>
            <mesh position={[0, 0.36, 0]} material={lampAssets.policeBlueMat}>
              <boxGeometry args={[1.84, 0.18, 4.48]} />
            </mesh>
            {/* Side Door "TRAFİK POLİSİ 112" Livery Panels */}
            <mesh position={[0.925, 0.54, 0]} rotation={[0, Math.PI / 2, 0]} material={lampAssets.policeSideMat}>
              <planeGeometry args={[2.9, 0.48]} />
            </mesh>
            <mesh position={[-0.925, 0.54, 0]} rotation={[0, -Math.PI / 2, 0]} material={lampAssets.policeSideMat}>
              <planeGeometry args={[2.9, 0.48]} />
            </mesh>
            {/* Cabin Greenhouse & Tinted Glass */}
            <mesh position={[0, 1.02, -0.18]} material={lampAssets.policeWhiteMat}>
              <boxGeometry args={[1.48, 0.44, 2.08]} />
            </mesh>
            <mesh position={[0, 1.0, -0.18]} material={lampAssets.policeGlassMat}>
              <boxGeometry args={[1.5, 0.32, 1.98]} />
            </mesh>
            {/* Roof-Mounted Alternating Red / Blue Police Lightbar (Çakar) */}
            <group position={[0, 1.32, -0.12]}>
              <mesh material={lampAssets.poleMat}>
                <boxGeometry args={[1.18, 0.08, 0.24]} />
              </mesh>
              <mesh position={[0.34, 0.07, 0]} material={lampAssets.policeRedBarMat}>
                <boxGeometry args={[0.44, 0.12, 0.22]} />
              </mesh>
              <mesh position={[-0.34, 0.07, 0]} material={lampAssets.policeBlueBarMat}>
                <boxGeometry args={[0.44, 0.12, 0.22]} />
              </mesh>
            </group>
            {/* Front Headlights (facing oncoming traffic -Z) + Rear Taillights & Shoulder Hazards */}
            <mesh position={[0.62, 0.54, -2.24]} material={lampAssets.oncomingHeadMat}>
              <boxGeometry args={[0.34, 0.12, 0.04]} />
            </mesh>
            <mesh position={[-0.62, 0.54, -2.24]} material={lampAssets.oncomingHeadMat}>
              <boxGeometry args={[0.34, 0.12, 0.04]} />
            </mesh>
            <mesh position={[0.64, 0.56, 2.24]} material={lampAssets.policeTailMat}>
              <boxGeometry args={[0.36, 0.12, 0.04]} />
            </mesh>
            <mesh position={[-0.64, 0.56, 2.24]} material={lampAssets.policeTailMat}>
              <boxGeometry args={[0.36, 0.12, 0.04]} />
            </mesh>
            <mesh position={[0.84, 0.54, -2.24]} material={lampAssets.policeHazardMat}>
              <boxGeometry args={[0.1, 0.1, 0.05]} />
            </mesh>
            <mesh position={[-0.84, 0.54, -2.24]} material={lampAssets.policeHazardMat}>
              <boxGeometry args={[0.1, 0.1, 0.05]} />
            </mesh>
            {/* 4 Wheels */}
            {[
              [0.88, 0.31, 1.34],
              [-0.88, 0.31, 1.34],
              [0.88, 0.31, -1.34],
              [-0.88, 0.31, -1.34],
            ].map(([wx, wy, wz], wi) => (
              <mesh key={wi} position={[wx, wy, wz]} rotation={[0, 0, Math.PI / 2]} material={lampAssets.policeTireMat}>
                <cylinderGeometry args={[0.31, 0.31, 0.24, 14]} />
              </mesh>
            ))}
          </group>
        </group>
      ))}

      {/* InstancedMesh High-Mast Autobahn LED Street Lamps every 55 m (3 draw calls, ZERO extra lights!) */}
      <instancedMesh
        ref={lampPolesInstRef}
        args={[lampAssets.poleGeo, lampAssets.poleMat, LAMP_SLOTS * 2]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={lampArmsInstRef}
        args={[lampAssets.armGeo, lampAssets.poleMat, LAMP_SLOTS * 2]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={lampHeadsInstRef}
        args={[lampAssets.headGeo, lampAssets.headMat, LAMP_SLOTS * 2]}
        frustumCulled={false}
      />

      {/* 3 Distinct Authentic Turkish KGM Overhead Highway Gantry Bridges (spans full 20 m Autobahn!) */}
      {GANTRY_SPECS.map((_, gi) => {
        const tex = gantryTextures[gi] ?? null;
        return (
          <group
            key={gi}
            ref={(el) => {
              gantriesRef.current[gi] = el;
            }}
            position={[0, 0, gi * GANTRY_SPACING + 26]}
          >
            {/* Steel Lattice Gantry Towers */}
            {[-11.4, 10.0].map((tx, tidx) => (
              <mesh key={tidx} position={[tx, 3.8, 0]}>
                <boxGeometry args={[0.42, 7.6, 0.42]} />
                <meshStandardMaterial {...getPbrProps('metal')} color="#4e5868" metalness={0.85} roughness={0.28} />
              </mesh>
            ))}
            {/* Overhead Truss Span */}
            <mesh position={[-0.7, 7.3, 0]}>
              <boxGeometry args={[22.0, 0.55, 0.42]} />
              <meshStandardMaterial {...getPbrProps('metal')} color="#4e5868" metalness={0.85} roughness={0.28} />
            </mesh>
            {/* Illuminated KGM Green Destination Signboard */}
            <mesh position={[0, 6.9, -0.26]} rotation={[0, Math.PI, 0]}>
              <planeGeometry args={[11.6, 2.85]} />
              <meshStandardMaterial
                map={tex}
                emissive="#1e6b40"
                emissiveMap={tex}
                emissiveIntensity={0.95}
                roughness={0.32}
              />
            </mesh>
            <mesh position={[0, 6.9, 0.26]}>
              <planeGeometry args={[11.6, 2.85]} />
              <meshStandardMaterial
                map={tex}
                emissive="#1e6b40"
                emissiveMap={tex}
                emissiveIntensity={0.95}
                roughness={0.32}
              />
            </mesh>
          </group>
        );
      })}

      {/* Dedicated 130 RADAR KONTROL Warning Signs (160m ahead of each 4 km Radar Unit!) */}
      <group ref={radarWarningRef} visible={false}>
        <group position={[-9.85, 0, 0]}>
          <mesh position={[0, 1.45, 0]}>
            <cylinderGeometry args={[0.055, 0.06, 2.9, 8]} />
            <meshStandardMaterial {...getPbrProps('metal')} color="#7d8796" metalness={0.85} roughness={0.26} />
          </mesh>
          <mesh position={[0, 2.35, -0.06]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[1.22, 1.82]} />
            <meshStandardMaterial
              map={radarTex}
              emissive="#ffffff"
              emissiveMap={radarTex}
              emissiveIntensity={0.78}
              roughness={0.35}
            />
          </mesh>
        </group>
        <group position={[9.85, 0, 0]}>
          <mesh position={[0, 1.45, 0]}>
            <cylinderGeometry args={[0.055, 0.06, 2.9, 8]} />
            <meshStandardMaterial {...getPbrProps('metal')} color="#7d8796" metalness={0.85} roughness={0.26} />
          </mesh>
          <mesh position={[0, 2.35, -0.06]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[1.22, 1.82]} />
            <meshStandardMaterial
              map={radarTex}
              emissive="#ffffff"
              emissiveMap={radarTex}
              emissiveIntensity={0.78}
              roughness={0.35}
            />
          </mesh>
        </group>
      </group>

      {/* Roadside Turkish Highway Signs: Exit Countdowns (300/200/100m), SOS Boxes & Delineators */}
      {Array.from({ length: ROADSIDE_SIGN_SLOTS }).map((_, si) => {
        const exitTex = si % 3 === 0 ? exitTex3 : si % 3 === 1 ? exitTex2 : exitTex1;
        return (
          <group
            key={si}
            ref={(el) => {
              signsRef.current[si] = el;
            }}
            position={[0, 0, si * ROADSIDE_SIGN_SPACING + 16]}
          >
            {/* Right Shoulder (-X) Sign Post: Exit Countdown Chevron */}
            <group position={[-9.85, 0, 0]}>
              <mesh position={[0, 1.45, 0]}>
                <cylinderGeometry args={[0.055, 0.06, 2.9, 8]} />
                <meshStandardMaterial {...getPbrProps('metal')} color="#7d8796" metalness={0.85} roughness={0.26} />
              </mesh>
              <mesh position={[0, 2.35, -0.06]} rotation={[0, Math.PI, 0]}>
                <planeGeometry args={[0.85, 1.68]} />
                <meshStandardMaterial
                  map={exitTex}
                  emissive="#ffffff"
                  emissiveMap={exitTex}
                  emissiveIntensity={0.72}
                  roughness={0.35}
                />
              </mesh>
            </group>

            {/* Left Shoulder (+X) Sign: Orange Emergency SOS Callbox */}
            <group position={[9.85, 0, 0]}>
              {/* Orange Turkish Motorway SOS Emergency Callbox */}
              <mesh position={[0, 1.05, 0]}>
                <boxGeometry args={[0.42, 2.1, 0.36]} />
                <meshStandardMaterial {...getPbrProps('plastic')} color="#e85d12" roughness={0.48} metalness={0.02} />
              </mesh>
              <mesh position={[0, 2.18, 0]}>
                <boxGeometry args={[0.32, 0.14, 0.28]} />
                <meshStandardMaterial
                  color="#ffd028"
                  emissive="#ff9c14"
                  emissiveIntensity={2.8}
                  toneMapped={false}
                />
              </mesh>
            </group>

            {/* Reflective Guardrail Delineator Posts */}
            {[-8.85, 8.85].map((dx, di) => (
              <group key={di} position={[dx, 0.92, 6]}>
                <mesh>
                  <boxGeometry args={[0.08, 0.32, 0.04]} />
                  <meshStandardMaterial {...getPbrProps('plastic')} color="#e8eef6" roughness={0.48} metalness={0.02} />
                </mesh>
                <mesh position={[0, 0.06, -0.025]}>
                  <boxGeometry args={[0.06, 0.1, 0.01]} />
                  <meshStandardMaterial
                    color={dx < 0 ? '#ff3038' : '#ffffff'}
                    emissive={dx < 0 ? '#ff242c' : '#e6f2ff'}
                    emissiveIntensity={2.2}
                    toneMapped={false}
                  />
                </mesh>
              </group>
            ))}
          </group>
        );
      })}

      {/* Realistic 3-Lane Night Highway AI Traffic (mounted once, toggled via active -> 0ms re-entry!) */}
      <HighwayTraffic3D active={active} mode="highway" />
    </group>
  );
});

// ==================== 3. 4WD CHASSIS DYNAMOMETER (DYNO BAY) ====================
function buildKnurledRollerTexture(): THREE.CanvasTexture | null {
  const pair = makeCanvas(256, 256);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  ctx.fillStyle = '#4c5460';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#252a32';
  ctx.lineWidth = 3;
  for (let i = -256; i < 512; i += 14) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 256, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i, 256);
    ctx.lineTo(i + 256, 0);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 2);
  return tex;
}

function paintDynoScreenCanvas(
  ctx: CanvasRenderingContext2D,
  carLabel: string,
  hp: number,
  torqueNm: number,
  redline: number,
  stageTag: string,
  topSpeedKmh: number,
  varexOpen: boolean,
): void {
  ctx.fillStyle = '#090d16';
  ctx.fillRect(0, 0, 1024, 512);

  // Subtle cyan technical grid
  ctx.strokeStyle = 'rgba(56, 163, 255, 0.16)';
  ctx.lineWidth = 1;
  for (let x = 80; x <= 960; x += 80) {
    ctx.beginPath(); ctx.moveTo(x, 86); ctx.lineTo(x, 440); ctx.stroke();
  }
  for (let y = 96; y <= 440; y += 58) {
    ctx.beginPath(); ctx.moveTo(80, y); ctx.lineTo(960, y); ctx.stroke();
  }

  // Header + Tuning Stage Badge
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 30px "Space Grotesk", Arial, sans-serif';
  ctx.fillText(`4WD MAHA / DYNOJET  ·  ${carLabel}`, 44, 52);

  const isTuned = stageTag !== 'STOK';
  ctx.fillStyle = isTuned ? '#ff5a1f' : '#253144';
  ctx.fillRect(790, 18, 190, 44);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 24px "JetBrains Mono", monospace';
  ctx.fillText(stageTag, 834, 48);

  // Horsepower Curve (Red-Orange, rises noticeably higher with Stage 1/2/3!)
  const stageLift = stageTag === 'STG 3' ? 1.12 : stageTag === 'STG 2' ? 1.07 : stageTag === 'STG 1' ? 1.03 : 0.94;
  ctx.strokeStyle = '#ff3838';
  ctx.lineWidth = 6;
  ctx.beginPath();
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    const x = 80 + t * 860;
    const curve = Math.pow(t, 0.78) * (1 - 0.08 * Math.pow(Math.max(0, t - 0.85) / 0.15, 2));
    const y = 435 - Math.min(340, curve * 305 * stageLift);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // Torque Curve (Electric Blue)
  ctx.strokeStyle = '#38a3ff';
  ctx.lineWidth = 5;
  ctx.beginPath();
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    const x = 80 + t * 860;
    const torque = Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.72) * 0.82 + 0.14;
    const y = 435 - Math.min(300, torque * 265 * stageLift);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // Live Peak Readouts
  ctx.fillStyle = '#ff5454';
  ctx.font = '800 52px "JetBrains Mono", monospace';
  ctx.fillText(`${hp} HP`, 104, 152);
  ctx.fillStyle = '#52b4ff';
  ctx.font = '700 32px "JetBrains Mono", monospace';
  ctx.fillText(`${torqueNm} Nm  ·  ${redline} RPM  ·  ${topSpeedKmh} KM/H`, 104, 202);
  if (varexOpen) {
    ctx.fillStyle = '#ffb024';
    ctx.font = '800 24px "JetBrains Mono", monospace';
    ctx.fillText('VAREX EGZOZ AÇIK  ·  POPS & BANGS AKTİF', 104, 244);
  }
}

const DynoBayVenue = memo(function DynoBayVenue({ active }: { active: boolean }) {
  // Selectors freeze to defaults while Dyno is hidden so car/tuning changes never re-render inactive Dyno!
  const activeCarId = useConfiguratorStore((s) => (active ? s.activeCarId : 'e60-m5'));
  const tuningStage = useConfiguratorStore((s) => (active ? s.tuningStage : 'stock'));
  const varexOpen = useConfiguratorStore((s) => (active ? s.varexOpen : false));
  const car = getCarById(activeCarId);
  const tuned = useMemo(
    () => computeTunedPerformance(car, getCarDrivetrain(car.id), tuningStage),
    [car, tuningStage],
  );
  const rollerRefs = useRef<(THREE.Mesh | null)[]>([]);
  const fanBladeRef = useRef<THREE.Group>(null);

  const rollerTex = useMemo(() => cachedTex('dyno_roller', buildKnurledRollerTexture), []);
  const hazardTex = useMemo(() => cachedTex('hazard', buildHazardStripeTexture), []);

  // Reuse ONE persistent 512x256 canvas (scaled from 1024x512 logical space -> 4x less VRAM!); redraw ONLY when Dyno is active!
  const screenBundle = useMemo(() => {
    const pair = makeCanvas(512, 256);
    if (!pair) return null;
    const [canvas, ctx] = pair;
    ctx.scale(0.5, 0.5);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return { ctx, tex };
  }, []);

  useEffect(() => {
    if (!active || !screenBundle) return;
    paintDynoScreenCanvas(
      screenBundle.ctx,
      car.fullName,
      tuned.horsepower,
      tuned.torqueNm,
      car.redlineRpm,
      tuned.stageTag,
      tuned.drivetrain.topSpeedKmh,
      varexOpen,
    );
    screenBundle.tex.needsUpdate = true;
  }, [
    active,
    screenBundle,
    car.fullName,
    tuned.horsepower,
    tuned.torqueNm,
    car.redlineRpm,
    tuned.stageTag,
    tuned.drivetrain.topSpeedKmh,
    varexOpen,
  ]);

  useEffect(() => {
    return () => {
      screenBundle?.tex.dispose();
    };
  }, [screenBundle]);

  const textures = useMemo(
    () => ({ roller: rollerTex, screen: screenBundle?.tex ?? null, hazard: hazardTex }),
    [rollerTex, screenBundle, hazardTex],
  );

  useFrame((_, delta) => {
    if (!active) return;
    const dt = Math.min(delta, 0.05);
    const store = useConfiguratorStore.getState();
    const speedMps = store.drivingMode === 'dyno' ? Math.abs(liveDriveMotion.speedKmh) / 3.6 : 0;
    const rollerAngVel = speedMps / 0.24; // 48cm dyno roller diameter
    for (let i = 0; i < rollerRefs.current.length; i++) {
      const r = rollerRefs.current[i];
      if (r) r.rotation.x -= rollerAngVel * dt;
    }
    if (fanBladeRef.current) {
      fanBladeRef.current.rotation.z += (store.engineRunning ? 18 + speedMps * 0.45 : 1.5) * dt;
    }
  });

  const axleZ = car.lengthMeters * 0.29;

  return (
    <group name="venue_dyno_bay" visible={active}>
      {/* Dark Epoxy Dyno Cell Floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.008, 0]}>
        <planeGeometry args={[28, 28]} />
        <meshStandardMaterial {...getPbrProps('concrete')} color="#1a1f28" roughness={0.42} metalness={0.08} />
      </mesh>

      {/* Flush Steel 4WD Dynamometer Pit Deck Plate */}
      <mesh position={[0, -0.002, 0]}>
        <boxGeometry args={[3.4, 0.014, car.lengthMeters + 1.1]} />
        <meshStandardMaterial {...getPbrProps('metal')} color="#252c36" metalness={0.85} roughness={0.28} />
      </mesh>
      {/* High-Vis Hazard Safety Perimeter Border around Dyno Pit */}
      {[-1.78, 1.78].map((x, idx) => (
        <mesh key={idx} position={[x, 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.16, car.lengthMeters + 1.3]} />
          <meshStandardMaterial
            {...getPbrProps('concrete', { includeAlbedo: false, useBumpInsteadOfNormal: true })}
            map={textures.hazard}
            roughness={0.68}
            metalness={0.0}
          />
        </mesh>
      ))}

      {/* Recessed Dark Steel Roller Troughs & 4 Knurled 4WD Dyno Rollers Under Front & Rear Tires */}
      {[axleZ, -axleZ].map((az, idx) => (
        <mesh key={`pit-${idx}`} position={[0, 0.002, az]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[2.52, 0.56]} />
          <meshStandardMaterial {...getPbrProps('cast_metal')} color="#0b0e14" roughness={0.42} metalness={0.8} />
        </mesh>
      ))}
      {[axleZ - 0.16, axleZ + 0.16, -axleZ - 0.16, -axleZ + 0.16].map((rz, idx) => (
        <mesh
          key={idx}
          ref={(el) => {
            rollerRefs.current[idx] = el;
          }}
          position={[0, -0.195, rz]}
          rotation={[0, 0, Math.PI / 2]}
        >
          <cylinderGeometry args={[0.21, 0.21, 2.35, 24]} />
          <meshStandardMaterial
            {...getPbrProps('cast_metal', { includeAlbedo: false })}
            map={textures.roller}
            metalness={0.84}
            roughness={0.32}
          />
        </mesh>
      ))}

      {/* 4-Point Heavy-Duty Orange Ratchet Tie-Down Safety Straps */}
      {[
        [1.15, axleZ + 0.85, 0.65, axleZ + 0.25],
        [-1.15, axleZ + 0.85, -0.65, axleZ + 0.25],
        [1.15, -axleZ - 0.85, 0.65, -axleZ - 0.25],
        [-1.15, -axleZ - 0.85, -0.65, -axleZ - 0.25],
      ].map(([ax, az, bx, bz], idx) => {
        const dx = bx - ax;
        const dz = bz - az;
        const len = Math.hypot(dx, 0.22, dz);
        return (
          <mesh
            key={idx}
            position={[(ax + bx) / 2, 0.11, (az + bz) / 2]}
            rotation={[0, Math.atan2(dx, dz), 0]}
          >
            <boxGeometry args={[0.045, 0.012, len]} />
            <meshStandardMaterial {...getPbrProps('fabric')} color="#ff6a00" roughness={0.9} metalness={0.0} />
          </mesh>
        );
      })}

      {/* High-Volume Front Wind-Tunnel Cooling Blower Fan */}
      <group position={[0, 0.62, car.lengthMeters * 0.5 + 1.55]}>
        {/* Industrial Yellow/Black Fan Shroud */}
        <mesh>
          <cylinderGeometry args={[0.62, 0.62, 0.52, 24, 1, true]} />
          <meshStandardMaterial
            {...getPbrProps('painted_metal')}
            color="#d89c14"
            metalness={0.72}
            roughness={0.28}
            side={THREE.DoubleSide}
          />
        </mesh>
        {/* Support Stand */}
        <mesh position={[0, -0.48, 0]}>
          <boxGeometry args={[1.1, 0.24, 0.6]} />
          <meshStandardMaterial {...getPbrProps('metal')} color="#1d222b" metalness={0.85} roughness={0.28} />
        </mesh>
        {/* Spinning Multi-Blade Fan Rotor */}
        <group ref={fanBladeRef} rotation={[0, 0, 0]}>
          {[0, 1, 2, 3, 4, 5].map((bi) => (
            <mesh key={bi} rotation={[0, 0, (bi * Math.PI) / 3]}>
              <boxGeometry args={[0.14, 1.06, 0.04]} />
              <meshStandardMaterial {...getPbrProps('metal')} color="#2a313c" metalness={0.85} roughness={0.25} />
            </mesh>
          ))}
        </group>
      </group>

      {/* Acoustic Dyno Cell Back & Side Walls + Live Giant HP/Nm Telemetry Display */}
      <mesh position={[0, 2.5, -7.2]}>
        <boxGeometry args={[18, 5.2, 0.3]} />
        <meshStandardMaterial {...getPbrProps('fabric')} color="#181d26" roughness={0.92} metalness={0.0} />
      </mesh>
      <mesh position={[-7.5, 2.5, 0]}>
        <boxGeometry args={[0.3, 5.2, 16]} />
        <meshStandardMaterial {...getPbrProps('fabric')} color="#161b24" roughness={0.92} metalness={0.0} />
      </mesh>
      <mesh position={[7.5, 2.5, 0]}>
        <boxGeometry args={[0.3, 5.2, 16]} />
        <meshStandardMaterial {...getPbrProps('fabric')} color="#161b24" roughness={0.92} metalness={0.0} />
      </mesh>
      {/* Ceiling Light Grid */}
      <mesh position={[0, 4.9, 0]}>
        <boxGeometry args={[16, 0.25, 16]} />
        <meshStandardMaterial {...getPbrProps('concrete')} color="#141820" roughness={0.9} metalness={0.0} />
      </mesh>
      {[-2.4, 2.4].map((lx, idx) => (
        <mesh key={idx} position={[lx, 4.72, 0]}>
          <boxGeometry args={[0.35, 0.06, 8.2]} />
          <meshStandardMaterial
            color="#f0f6ff"
            emissive="#dcecff"
            emissiveIntensity={3.0}
            toneMapped={false}
          />
        </mesh>
      ))}

      {/* Wall-Mounted Live Dyno HP/Torque Screen */}
      <group position={[0, 2.55, -7.02]}>
        <mesh>
          <boxGeometry args={[5.4, 2.75, 0.08]} />
          <meshStandardMaterial {...getPbrProps('plastic')} color="#0e1218" metalness={0.04} roughness={0.48} />
        </mesh>
        <mesh position={[0, 0, 0.05]}>
          <planeGeometry args={[5.15, 2.55]} />
          <meshStandardMaterial
            map={textures.screen}
            emissive="#ffffff"
            emissiveMap={textures.screen}
            emissiveIntensity={0.82}
            roughness={0.2}
          />
        </mesh>
      </group>

      {/* Red Performance Workshop Tool Cabinets */}
      {[-5.2, 5.2].map((tx, idx) => (
        <mesh key={idx} position={[tx, 0.55, -6.5]}>
          <boxGeometry args={[1.65, 1.1, 0.65]} />
          <meshStandardMaterial {...getPbrProps('painted_metal')} color="#b41822" metalness={0.72} roughness={0.26} />
        </mesh>
      ))}
    </group>
  );
});

// ==================== 4. MINIMALIST WHITE CYC-WALL PHOTO STUDIO ====================
const WhitePhotoStudioVenue = memo(function WhitePhotoStudioVenue({ active }: { active: boolean }) {
  return (
    <group name="venue_white_studio" visible={active}>
      {/* Seamless Matte Pearl Infinity Floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.005, 0]} receiveShadow>
        <planeGeometry args={[90, 90]} />
        <meshStandardMaterial {...getPbrProps('studio_plaster')} color="#edf1f6" roughness={0.82} metalness={0.0} />
      </mesh>
      {/* Seamless Infinity Cyclorama Backdrop Dome (PBR studio plaster with gentle bounce) */}
      <mesh>
        <sphereGeometry args={[42, 32, 24]} />
        <meshStandardMaterial
          {...getPbrProps('studio_plaster', { useBumpInsteadOfNormal: true })}
          color="#edf1f6"
          emissive="#dfe6ef"
          emissiveIntensity={0.55}
          roughness={0.9}
          metalness={0.0}
          side={THREE.BackSide}
        />
      </mesh>
      {/* Crisp Architectural Overhead Softbox Light Bank Frame (non-blooming pure diffuser) */}
      <group position={[0, 5.4, 0]}>
        <mesh>
          <boxGeometry args={[4.4, 0.12, 7.2]} />
          <meshStandardMaterial {...getPbrProps('metal')} color="#232830" roughness={0.28} metalness={0.85} />
        </mesh>
        <mesh position={[0, -0.07, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <planeGeometry args={[4.1, 6.9]} />
          <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={0.85} />
        </mesh>
      </group>
    </group>
  );
});

/**
 * Persistent 3-Light Venue Lighting Rig: keeps scene NUM_POINT_LIGHTS 100% constant across all 5 venues
 * and Day/Night transitions -> ZERO WebGL shader recompilations or frame freezes when switching scenes!
 */
const VenueLightRig = memo(function VenueLightRig({
  venueId,
  nightMode,
  timeOfDay = 'noon',
  isPaintBoothMode = false,
}: {
  venueId: SceneVenueId;
  nightMode: boolean;
  timeOfDay?: TimeOfDay;
  isPaintBoothMode?: boolean;
}) {
  const isSunset = timeOfDay === 'sunset' && !nightMode;
  let l1: { pos: [number, number, number]; int: number; dist: number; col: string } = {
    pos: [-10.4, 5.1, -4.4],
    int: 0,
    dist: 18,
    col: '#ffe3bd',
  };
  let l2: { pos: [number, number, number]; int: number; dist: number; col: string } = {
    pos: [5.6, 5.1, -4.4],
    int: 0,
    dist: 18,
    col: '#ffe3bd',
  };
  let l3: { pos: [number, number, number]; int: number; dist: number; col: string } = {
    pos: [-6.4, 0.65, -4.75],
    int: 0,
    dist: 8,
    col: '#dcebff',
  };

  if (venueId === 'borusan' && nightMode) {
    l1 = { pos: [-10.4, 5.1, -4.4], int: 4.8, dist: 18, col: '#ffe3bd' };
    l2 = { pos: [5.6, 5.1, -4.4], int: 4.4, dist: 18, col: '#ffe3bd' };
    l3 = { pos: [-6.4, 0.65, -4.75], int: 2.2, dist: 8, col: '#dcebff' };
  } else if (venueId === 'home_garage') {
    // Cozy warm residential garage overhead LED + soft frosted-window daylight + warm workbench bounce
    l1 = { pos: [0.6, 3.25, 1.8], int: 3.2, dist: 15, col: '#ffebd2' };
    l2 = { pos: [-4.2, 2.25, -1.2], int: 1.7, dist: 13, col: '#dceeff' };
    l3 = { pos: [4.0, 2.1, 1.6], int: 1.6, dist: 12, col: '#ffd9ad' };
  } else if (venueId === 'mechanic_shop') {
    if (isPaintBoothMode) {
      // High-contrast neutral-white Paint Booth lighting for accurate paint & clearcoat reflections
      l1 = { pos: [0, 4.4, 1.2], int: 4.5, dist: 18, col: '#ffffff' };
      l2 = { pos: [4.8, 2.6, 0.5], int: 2.8, dist: 16, col: '#f2f8ff' };
      l3 = { pos: [-4.8, 2.6, -0.5], int: 2.4, dist: 16, col: '#f8fbff' };
    } else {
      // Los Santos Customs industrial workshop: crisp cool-white shop overhead + warm amber accent
      l1 = { pos: [0, 4.5, 1.5], int: 3.8, dist: 18, col: '#edf6ff' };
      l2 = { pos: [-4.6, 2.8, -3.5], int: 2.0, dist: 16, col: '#b8dcff' };
      l3 = { pos: [4.5, 2.4, -3.8], int: 2.2, dist: 15, col: '#ffc278' };
    }
  } else if (venueId === 'parking') {
    // Dramatic warm overhead garage spot + cool cyan-blue rim + low warm accent (constant 3 lights -> 0 shader recompile!)
    l1 = { pos: [1.6, 3.65, 2.4], int: 3.4, dist: 16, col: '#ffe4c4' };
    l2 = { pos: [-4.4, 2.75, -4.6], int: 2.0, dist: 14, col: '#8ec8ff' };
    l3 = { pos: [4.2, 1.45, -2.4], int: 1.5, dist: 12, col: '#ffc98c' };
  } else if (venueId === 'highway') {
    l1 = { pos: [0, 5.5, 4], int: isSunset ? 2.1 : 1.8, dist: 20, col: isSunset ? '#ffad66' : '#ffd6a0' };
    l2 = { pos: [0, 4.5, -5], int: 1.1, dist: 16, col: isSunset ? '#8ca8e8' : '#a4c8ff' };
  } else if (venueId === 'topspeed') {
    l1 = {
      pos: [-5, 6.2, 5],
      int: nightMode ? 1.7 : isSunset ? 1.9 : 1.2,
      dist: 24,
      col: nightMode ? '#d8eaff' : isSunset ? '#ffad66' : '#fff5e0',
    };
    l2 = {
      pos: [5, 4.4, -5],
      int: nightMode ? 1.1 : 0.7,
      dist: 18,
      col: nightMode ? '#9ec2ff' : '#c0e0ff',
    };
  } else if (venueId === 'mountain') {
    l1 = {
      pos: [-6, 6.5, 5],
      int: nightMode ? 0.9 : isSunset ? 1.85 : 1.35,
      dist: 24,
      col: isSunset ? '#ffa65c' : '#fff2d4',
    };
    l2 = {
      pos: [6, 3.8, -4],
      int: nightMode ? 0.45 : isSunset ? 0.85 : 0.75,
      dist: 18,
      col: isSunset ? '#8aa6e0' : '#b8e0ff',
    };
  } else if (venueId === 'dyno') {
    l1 = { pos: [0, 4.2, 1], int: 2.2, dist: 16, col: '#edf5ff' };
  }

  const groupRef = useRef<THREE.Group>(null);
  const isRoadVenue = venueId === 'highway' || venueId === 'topspeed' || venueId === 'mountain';
  const lastPosRef = useRef<[number, number, number]>([Number.NaN, Number.NaN, Number.NaN]);

  useFrame(() => {
    if (!groupRef.current) return;
    const tx = isRoadVenue ? liveDriveMotion.x : 0;
    const ty = isRoadVenue ? liveDriveMotion.y : 0;
    const tz = isRoadVenue ? liveDriveMotion.z : 0;
    const lp = lastPosRef.current;
    if (lp[0] !== tx || lp[1] !== ty || lp[2] !== tz) {
      lp[0] = tx;
      lp[1] = ty;
      lp[2] = tz;
      groupRef.current.position.set(tx, ty, tz);
    }
  }, -3);

  // Single focused venue accent pointLight (cuts 2 extra per-pixel pointLight shader loops across the entire scene!)
  const combinedInt = l1.int + l2.int * 0.25 + l3.int * 0.15;

  return (
    <group ref={groupRef} name="persistent_venue_light_rig">
      <pointLight position={l1.pos} intensity={combinedInt} distance={l1.dist} color={l1.col} />
    </group>
  );
});

/**
 * Zero-Hitch Venue Router:
 * - Pre-mounts the 3 interactive Showroom/Menu venues (Borusan Showroom, Home Garage, Mechanic Shop)
 *   so tab switching between Ana Ekran <-> Garaj <-> Modifiye is a pure <0.2ms `visible` flip (0 geometry/shader rebuild!).
 * - Lazily mounts drive/auxiliary venues on first visit and keeps them alive behind `visible={active}`
 *   with immediate early-return in `useFrame` so repeated switches are also <0.2ms and hidden venues spend 0 CPU & 0 draw calls!
 */
export const StudioVenues = memo(function StudioVenues({
  venueId,
  weatherMode,
  nightMode,
  timeOfDay = 'noon',
  qualityMode,
  isPaintBoothMode = false,
}: StudioVenuesProps) {
  const [visitedVenues, setVisitedVenues] = useState<ReadonlySet<SceneVenueId>>(
    () => new Set<SceneVenueId>(['borusan', 'home_garage', 'mechanic_shop']),
  );

  useEffect(() => {
    setVisitedVenues((prev) => {
      if (prev.has(venueId)) return prev;
      const next = new Set(prev);
      next.add(venueId);
      return next;
    });
  }, [venueId]);

  const has = (id: SceneVenueId) => venueId === id || visitedVenues.has(id);

  return (
    <>
      <VenueLightRig
        venueId={venueId}
        nightMode={nightMode}
        timeOfDay={timeOfDay}
        isPaintBoothMode={isPaintBoothMode}
      />
      <group name="all_venues_root">
        <HomeGarageVenue active={venueId === 'home_garage'} />
        <MechanicShopVenue active={venueId === 'mechanic_shop'} />
        <BorusanShowroom
          nightMode={nightMode}
          qualityMode={qualityMode}
          wetFloor={weatherMode === 'rain'}
          active={venueId === 'borusan'}
        />
        {has('parking') && (
          <UndergroundParkingVenue
            weatherMode={weatherMode}
            qualityMode={qualityMode}
            active={venueId === 'parking'}
          />
        )}
        {has('highway') && (
          <NightHighwayVenue weatherMode={weatherMode} active={venueId === 'highway'} />
        )}
        {has('topspeed') && (
          <TopSpeedVenue
            weatherMode={weatherMode}
            nightMode={nightMode}
            timeOfDay={timeOfDay}
            active={venueId === 'topspeed'}
          />
        )}
        {has('mountain') && (
          <group name="venue_mountain_bundle" visible={venueId === 'mountain'}>
            <MountainTrailVenue
              weatherMode={weatherMode}
              nightMode={nightMode}
              timeOfDay={timeOfDay}
              active={venueId === 'mountain'}
            />
            <HighwayTraffic3D active={venueId === 'mountain'} mode="mountain" />
          </group>
        )}
        {has('dyno') && <DynoBayVenue active={venueId === 'dyno'} />}
        {has('studio') && <WhitePhotoStudioVenue active={venueId === 'studio'} />}
      </group>
    </>
  );
});
