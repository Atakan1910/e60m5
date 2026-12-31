import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  liveDriveMotion,
  useConfiguratorStore,
  type TimeOfDay,
  type WeatherMode,
} from '../../store/useConfiguratorStore';
import { HighwayTraffic3D } from './HighwayTraffic3D';
import { TOP_SPEED_DISTANCE_MARKERS_M } from './topSpeedTrackMath';
import { getPbrProps } from '../pbrTextures';

interface TopSpeedVenueProps {
  weatherMode: WeatherMode;
  nightMode: boolean;
  timeOfDay?: TimeOfDay;
  active: boolean;
}

const RUNWAY_HALF_WIDTH = 12.0; // 24 m ultra-wide airport/Autobahn test strip
const BARRIER_X = 12.15;
const LAMP_SPACING_M = 50; // Crisp speed reference every 50 m!
const LAMP_PAIR_SLOTS = 9; // 9 pairs = 18 instanced poles spanning 450 m around vehicle
const REFLECTOR_SPACING_M = 20;
const REFLECTOR_PAIR_SLOTS = 20; // 40 instanced barrier reflectors
const ROAD_WINDOW_BACK_M = 110;
const ROAD_WINDOW_AHEAD_M = 290;

const _dummy = new THREE.Object3D();
const _zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);

const topSpeedTexCache = new Map<string, THREE.CanvasTexture | null>();
function cachedTopSpeedTex(
  key: string,
  builder: () => THREE.CanvasTexture | null,
): THREE.CanvasTexture | null {
  if (topSpeedTexCache.has(key)) return topSpeedTexCache.get(key) ?? null;
  const tex = builder();
  topSpeedTexCache.set(key, tex);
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

function buildRunwayAsphaltTexture(): THREE.CanvasTexture | null {
  const w = 512;
  const h = 512;
  const pair = makeCanvas(w, h);
  if (!pair) return null;
  const [canvas, ctx] = pair;

  const img = ctx.createImageData(w, h);
  const data = img.data;
  let seed = 42091;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const n = ((seed >>> 24) & 23) - 11;
      const u = x / w;
      const groove =
        Math.exp(-Math.pow((u - 0.32) / 0.04, 2)) * 8 +
        Math.exp(-Math.pow((u - 0.50) / 0.04, 2)) * 10 +
        Math.exp(-Math.pow((u - 0.68) / 0.04, 2)) * 8;
      const v = Math.max(26, Math.min(82, Math.round(52 - groove + n * 0.55)));
      const i = (y * w + x) * 4;
      data[i] = v;
      data[i + 1] = v + 2;
      data[i + 2] = v + 5;
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Outer runway white edge markings & red/white FIA test-track shoulder ticks
  ctx.fillStyle = '#e5ebf4';
  ctx.fillRect(28, 0, 8, h);
  ctx.fillRect(w - 36, 0, 8, h);

  // 3 wide test-highway lane dividers matching HIGHWAY_LANE_XS (+4.6, 0, -4.6) inside 24 m runway!
  // x = +6.9 -> u = 0.2125, x = +2.3 -> u = 0.404, x = -2.3 -> u = 0.596, x = -6.9 -> u = 0.7875
  const dividerUs = [0.212, 0.404, 0.596, 0.788];
  ctx.fillStyle = '#dfe7f2';
  for (let idx = 0; idx < dividerUs.length; idx++) {
    const px = Math.round(w * dividerUs[idx]);
    const isOuterLane = idx === 0 || idx === dividerUs.length - 1;
    if (isOuterLane) {
      ctx.fillStyle = 'rgba(235, 240, 248, 0.75)';
      ctx.fillRect(px - 2, 0, 5, h);
    } else {
      ctx.fillStyle = 'rgba(235, 240, 248, 0.85)';
      for (let y = 16; y < h; y += 128) {
        ctx.fillRect(px - 2, y, 5, 64);
      }
    }
  }

  // Subtle drag strip center-line guide ticks
  ctx.fillStyle = 'rgba(255, 206, 74, 0.48)';
  for (let y = 0; y < h; y += 64) {
    ctx.fillRect(Math.round(w * 0.5) - 2, y + 18, 4, 24);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function buildRunwayRoughnessTexture(): THREE.CanvasTexture | null {
  const w = 256;
  const h = 256;
  const pair = makeCanvas(w, h);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  const img = ctx.createImageData(w, h);
  const data = img.data;
  let seed = 77112;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const n = ((seed >>> 24) & 27) - 13;
      const u = x / w;
      const rubber = Math.exp(-Math.pow((u - 0.5) / 0.12, 2)) * 38;
      const c = Math.max(85, Math.min(242, Math.round(198 - rubber + n * 0.7)));
      const i = (y * w + x) * 4;
      data[i] = c;
      data[i + 1] = c;
      data[i + 2] = c;
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function buildRunwayBumpTexture(): THREE.CanvasTexture | null {
  const size = 256;
  const pair = makeCanvas(size, size);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  let seed = 77213;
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
  tex.repeat.set(1, 24);
  tex.anisotropy = 4;
  return tex;
}

function buildDistanceBoardTexture(meters: number): THREE.CanvasTexture | null {
  const pair = makeCanvas(512, 256);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  const isQuarterMile = meters === 400;
  const isKm = meters >= 1000;

  ctx.fillStyle = '#0d131d';
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = isQuarterMile ? '#ffae2b' : isKm ? '#38bdf8' : '#e2e8f0';
  ctx.lineWidth = 12;
  ctx.strokeRect(10, 10, 492, 236);

  ctx.fillStyle = isQuarterMile ? '#ffcf5c' : '#ffffff';
  ctx.font = '900 102px "Space Grotesk", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const label = meters >= 1000 ? `${meters}m` : `${meters}m`;
  ctx.fillText(label, 256, 106);

  ctx.fillStyle = isQuarterMile ? '#ff9f1c' : '#94a3b8';
  ctx.font = '700 32px "Space Grotesk", Arial, sans-serif';
  const sub = isQuarterMile
    ? '1/4 MİL DRAG BİTİŞİ'
    : meters >= 1000
      ? `${meters / 1000} KM · TOP SPEED`
      : 'HIZLANMA BÖLGESİ';
  ctx.fillText(sub, 256, 198);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function buildStartBannerTexture(): THREE.CanvasTexture | null {
  const pair = makeCanvas(512, 128);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  ctx.scale(0.5, 0.5);

  ctx.fillStyle = '#0c121c';
  ctx.fillRect(0, 0, 1024, 256);
  // Checkered left & right racing accents
  const sq = 32;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 3; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f8fafc' : '#0f141e';
      ctx.fillRect(c * sq, r * sq, sq, sq);
      ctx.fillRect(1024 - (c + 1) * sq, r * sq, sq, sq);
    }
  }
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 8;
  ctx.strokeRect(108, 16, 808, 224);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 66px "Space Grotesk", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('TOP SPEED · DRAG PİSTİ', 512, 102);

  ctx.fillStyle = '#38e8ff';
  ctx.font = '700 30px "Space Grotesk", Arial, sans-serif';
  ctx.fillText('10+ KM SAF DÜZLÜK · 0-100 · 100-200 · 0-400m · VMAX', 512, 180);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildCheckeredStartLineTexture(): THREE.CanvasTexture | null {
  const pair = makeCanvas(512, 64);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  const cols = 16;
  const rows = 2;
  const cw = 512 / cols;
  const ch = 64 / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f8fafc' : '#141821';
      ctx.fillRect(c * cw, r * ch, cw, ch);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Pure Dead-Straight "Hız Pisti / Düz Otoban (Top Speed)" Venue:
 * - Strictly curvature = 0, grade = 0, bank = 0 for infinite seamless 400+ km/h pulls
 * - ZERO extra light sources (uses persistent VenueLightRig -> ZERO WebGL shader recompilation!)
 * - InstancedMesh 50 m light masts & 20 m barrier reflectors for crisp high-speed motion parallax
 * - Concrete Start Line & Arch + 3D roadside distance signboards at 100m, 200m, 400m, 1000m, 2000m, 3000m, 5000m
 * - Optional toggleable straight-line high-speed traffic (OFF by default)
 */
export const TopSpeedVenue = memo(function TopSpeedVenue({
  weatherMode,
  nightMode,
  timeOfDay = 'noon',
  active,
}: TopSpeedVenueProps) {
  const isWet = weatherMode === 'rain';
  const isSunset = timeOfDay === 'sunset' && !nightMode;

  const roadTex = useMemo(() => cachedTopSpeedTex('ts_asphalt', buildRunwayAsphaltTexture), []);
  const roadRoughTex = useMemo(() => cachedTopSpeedTex('ts_rough', buildRunwayRoughnessTexture), []);
  const roadBumpTex = useMemo(() => cachedTopSpeedTex('ts_bump', buildRunwayBumpTexture), []);
  const startBannerTex = useMemo(() => cachedTopSpeedTex('ts_start_banner', buildStartBannerTexture), []);
  const startLineTex = useMemo(() => cachedTopSpeedTex('ts_start_line', buildCheckeredStartLineTexture), []);
  const markerTextures = useMemo(
    () =>
      TOP_SPEED_DISTANCE_MARKERS_M.map((m) =>
        cachedTopSpeedTex(`ts_dist_${m}`, () => buildDistanceBoardTexture(m)),
      ),
    [],
  );

  const deckGroupRef = useRef<THREE.Group>(null);
  const lampPolesRef = useRef<THREE.InstancedMesh>(null);
  const lampArmsRef = useRef<THREE.InstancedMesh>(null);
  const lampHeadsRef = useRef<THREE.InstancedMesh>(null);
  const reflectorsRef = useRef<THREE.InstancedMesh>(null);

  const assets = useMemo(() => {
    const poleGeo = new THREE.CylinderGeometry(0.08, 0.13, 8.2, 8);
    poleGeo.translate(0, 4.1, 0);
    const armGeo = new THREE.BoxGeometry(2.6, 0.11, 0.14);
    const headGeo = new THREE.BoxGeometry(0.76, 0.09, 0.34);
    const reflGeo = new THREE.BoxGeometry(0.08, 0.24, 0.45);

    const poleMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('metal'),
      color: '#465061',
      metalness: 0.85,
      roughness: 0.25,
    });
    const headMat = new THREE.MeshStandardMaterial({
      color: '#f2f7ff',
      emissive: '#cce4ff',
      emissiveIntensity: 3.2,
      toneMapped: false,
    });
    const reflMat = new THREE.MeshStandardMaterial({
      color: '#ffd25a',
      emissive: '#ffaa22',
      emissiveIntensity: 2.2,
      toneMapped: false,
    });
    const barrierMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('concrete'),
      color: '#4e5562',
      roughness: 0.9,
      metalness: 0.0,
    });
    const darkSteelMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('metal'),
      color: '#2d3442',
      roughness: 0.28,
      metalness: 0.85,
    });

    return {
      poleGeo,
      armGeo,
      headGeo,
      reflGeo,
      poleMat,
      headMat,
      reflMat,
      barrierMat,
      darkSteelMat,
    };
  }, []);

  useEffect(() => {
    assets.headMat.emissive.set(nightMode ? '#d4e8ff' : isSunset ? '#ffcb8a' : '#e8f2ff');
    assets.headMat.emissiveIntensity = nightMode ? 4.2 : isSunset ? 2.4 : 0.65;
    assets.reflMat.emissiveIntensity = nightMode ? 2.6 : 1.1;
  }, [assets, nightMode, isSunset]);

  useEffect(() => {
    return () => {
      assets.poleGeo.dispose();
      assets.armGeo.dispose();
      assets.headGeo.dispose();
      assets.reflGeo.dispose();
      assets.poleMat.dispose();
      assets.headMat.dispose();
      assets.reflMat.dispose();
      assets.barrierMat.dispose();
      assets.darkSteelMat.dispose();
    };
  }, [assets]);

  const lastLampStartSlotRef = useRef<number>(Number.NaN);
  const lastReflStartSlotRef = useRef<number>(Number.NaN);
  const lastTsResetNonceRef = useRef<number>(-1);

  useFrame(() => {
    if (!active) return;
    const resetNonce = useConfiguratorStore.getState().highwayResetNonce;
    if (resetNonce !== lastTsResetNonceRef.current) {
      lastTsResetNonceRef.current = resetNonce;
      lastLampStartSlotRef.current = Number.NaN;
      lastReflStartSlotRef.current = Number.NaN;
    }
    const carZ = liveDriveMotion.z;
    const facingForward = Math.cos(liveDriveMotion.heading) >= 0;
    const winMinZ = carZ - (facingForward ? ROAD_WINDOW_BACK_M : ROAD_WINDOW_AHEAD_M);
    const winMaxZ = carZ + (facingForward ? ROAD_WINDOW_AHEAD_M : ROAD_WINDOW_BACK_M);

    // 1. Slide runway deck, barriers & flat airfield apron smoothly centered on carZ (UV-locked to world Z!)
    const deckCenterZ = (winMinZ + winMaxZ) * 0.5;
    if (deckGroupRef.current) {
      deckGroupRef.current.position.set(0, 0, deckCenterZ);
    }
    if (roadTex) {
      const repeatPerRunway = (ROAD_WINDOW_BACK_M + ROAD_WINDOW_AHEAD_M) / 14;
      roadTex.repeat.set(1, repeatPerRunway);
      // Lock texture stripe motion 1:1 to fixed world Z coordinates (never drifts on 180° turns!)
      roadTex.offset.y = -(deckCenterZ / 14) % 1;
      if (roadRoughTex) {
        roadRoughTex.repeat.set(1, repeatPerRunway);
        roadRoughTex.offset.y = roadTex.offset.y;
      }
    }

    // 2. InstancedMesh Runway Light Masts every 50 m — upload ONLY when the 50m grid slot changes!
    const poleMesh = lampPolesRef.current;
    const armMesh = lampArmsRef.current;
    const headMesh = lampHeadsRef.current;
    const startSlot = Math.floor(winMinZ / LAMP_SPACING_M);
    if (poleMesh && armMesh && headMesh && startSlot !== lastLampStartSlotRef.current) {
      lastLampStartSlotRef.current = startSlot;
      let idx = 0;
      for (let i = 0; i < LAMP_PAIR_SLOTS; i++) {
        const z = (startSlot + i) * LAMP_SPACING_M;
        for (let side = -1; side <= 1; side += 2) {
          const xPole = side * (BARRIER_X + 0.65);
          _dummy.position.set(xPole, 0, z);
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          poleMesh.setMatrixAt(idx, _dummy.matrix);

          _dummy.position.set(xPole - side * 1.25, 8.05, z);
          _dummy.updateMatrix();
          armMesh.setMatrixAt(idx, _dummy.matrix);

          _dummy.position.set(xPole - side * 2.35, 7.95, z);
          _dummy.updateMatrix();
          headMesh.setMatrixAt(idx, _dummy.matrix);
          idx++;
        }
      }
      poleMesh.instanceMatrix.needsUpdate = true;
      armMesh.instanceMatrix.needsUpdate = true;
      headMesh.instanceMatrix.needsUpdate = true;
    }

    // 3. InstancedMesh Barrier Reflectors every 20 m — upload ONLY when the 20m grid slot changes!
    const reflMesh = reflectorsRef.current;
    const startR = Math.floor(winMinZ / REFLECTOR_SPACING_M);
    if (reflMesh && startR !== lastReflStartSlotRef.current) {
      lastReflStartSlotRef.current = startR;
      let rIdx = 0;
      for (let i = 0; i < REFLECTOR_PAIR_SLOTS; i++) {
        const z = (startR + i) * REFLECTOR_SPACING_M;
        for (let side = -1; side <= 1; side += 2) {
          if (rIdx >= REFLECTOR_PAIR_SLOTS * 2) break;
          _dummy.position.set(side * (BARRIER_X - 0.14), 0.78, z);
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          reflMesh.setMatrixAt(rIdx++, _dummy.matrix);
        }
      }
      for (let k = rIdx; k < REFLECTOR_PAIR_SLOTS * 2; k++) {
        reflMesh.setMatrixAt(k, _zeroMatrix);
      }
      reflMesh.instanceMatrix.needsUpdate = true;
    }
  }, -3);

  const deckLen = ROAD_WINDOW_BACK_M + ROAD_WINDOW_AHEAD_M;
  const apronColor = nightMode ? '#0b1018' : isSunset ? '#49423e' : '#505c4a';

  return (
    <group name="venue_top_speed_strip" visible={active}>
      {/* Sliding Runway Deck, Concrete Side Barriers & Flat Airfield Apron (Infinite Straight Corridor!) */}
      <group ref={deckGroupRef}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
          <planeGeometry args={[RUNWAY_HALF_WIDTH * 2, deckLen]} />
          <meshStandardMaterial
            map={roadTex ?? undefined}
            roughnessMap={roadRoughTex ?? undefined}
            bumpMap={roadBumpTex ?? undefined}
            bumpScale={0.015}
            color={isWet ? '#5f6b7a' : '#8a929e'}
            roughness={isWet ? 0.16 : 0.82}
            metalness={isWet ? 0.34 : 0.06}
            envMapIntensity={isWet ? 1.75 : 0.95}
            polygonOffset={true}
            polygonOffsetFactor={1}
            polygonOffsetUnits={1}
          />
        </mesh>

        {/* Flat Airfield / Desert Proving Ground Apron outside barriers (ZERO triangles under asphalt!) */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[BARRIER_X + 90, -0.04, 0]}>
          <planeGeometry args={[180, deckLen + 140]} />
          <meshStandardMaterial {...getPbrProps('earth', { useBumpInsteadOfNormal: true })} color={apronColor} roughness={0.94} metalness={0.0} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-(BARRIER_X + 90), -0.04, 0]}>
          <planeGeometry args={[180, deckLen + 140]} />
          <meshStandardMaterial {...getPbrProps('earth', { useBumpInsteadOfNormal: true })} color={apronColor} roughness={0.94} metalness={0.0} />
        </mesh>

        {/* Left & Right Low Concrete Test-Track Safety Barriers */}
        <mesh position={[BARRIER_X + 0.32, 0.52, 0]} material={assets.barrierMat}>
          <boxGeometry args={[0.65, 1.04, deckLen]} />
        </mesh>
        <mesh position={[-(BARRIER_X + 0.32), 0.52, 0]} material={assets.barrierMat}>
          <boxGeometry args={[0.65, 1.04, deckLen]} />
        </mesh>
      </group>

      {/* InstancedMesh 50 m High-Mast Light Poles & 20 m Barrier Reflectors (ZERO extra lights!) */}
      <instancedMesh
        ref={lampPolesRef}
        args={[assets.poleGeo, assets.poleMat, LAMP_PAIR_SLOTS * 2]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={lampArmsRef}
        args={[assets.armGeo, assets.poleMat, LAMP_PAIR_SLOTS * 2]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={lampHeadsRef}
        args={[assets.headGeo, assets.headMat, LAMP_PAIR_SLOTS * 2]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={reflectorsRef}
        args={[assets.reflGeo, assets.reflMat, REFLECTOR_PAIR_SLOTS * 2]}
        frustumCulled={false}
      />

      {/* Concrete 3D START LINE & Overhead Timing Gantry Arch at world Z = 0 */}
      <group position={[0, 0, 0]}>
        {/* Checkered Start Strip lifted +0.022 m above runway */}
        <mesh position={[0, 0.022, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[RUNWAY_HALF_WIDTH * 1.92, 1.6]} />
          <meshStandardMaterial map={startLineTex ?? undefined} roughness={0.62} />
        </mesh>
        {[-12.6, 12.6].map((tx, idx) => (
          <mesh key={idx} position={[tx, 4.1, 2.2]} material={assets.darkSteelMat}>
            <boxGeometry args={[0.6, 8.2, 0.6]} />
          </mesh>
        ))}
        <mesh position={[0, 7.9, 2.2]} material={assets.darkSteelMat}>
          <boxGeometry args={[25.8, 0.65, 0.7]} />
        </mesh>
        <mesh position={[0, 7.6, 1.82]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[14.2, 3.2]} />
          <meshStandardMaterial
            map={startBannerTex ?? undefined}
            emissive="#12304a"
            emissiveIntensity={nightMode ? 0.85 : 0.25}
            roughness={0.38}
          />
        </mesh>
      </group>

      {/* Fixed World-Space Distance Signboards at 100m, 200m, 400m, 1000m, 2000m, 3000m, 5000m (Both Sides!) */}
      {TOP_SPEED_DISTANCE_MARKERS_M.map((meters, idx) => {
        const tex = markerTextures[idx] ?? null;
        const isDragFinish = meters === 400;
        return (
          <group key={meters} position={[0, 0, meters]}>
            {/* Quarter-Mile (400 m) Finish Line Strip across runway */}
            {isDragFinish && (
              <mesh position={[0, 0.022, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <planeGeometry args={[RUNWAY_HALF_WIDTH * 1.92, 1.4]} />
                <meshStandardMaterial map={startLineTex ?? undefined} roughness={0.58} />
              </mesh>
            )}
            {[-13.4, 13.4].map((sx, sideIdx) => (
              <group key={sideIdx} position={[sx, 0, 0]}>
                <mesh position={[0, 1.7, 0]} material={assets.darkSteelMat}>
                  <cylinderGeometry args={[0.075, 0.085, 3.4, 8]} />
                </mesh>
                <mesh position={[0, 2.85, -0.08]} rotation={[0, Math.PI, 0]}>
                  <planeGeometry args={[3.4, 1.7]} />
                  <meshStandardMaterial
                    map={tex ?? undefined}
                    emissive={isDragFinish ? '#54380c' : '#122238'}
                    emissiveIntensity={nightMode ? 1.15 : 0.35}
                    roughness={0.34}
                  />
                </mesh>
              </group>
            ))}
          </group>
        );
      })}

      {/* Optional Straight-Line High-Speed Traffic (OFF by default; toggleable via 1-click HUD button!) */}
      <HighwayTraffic3D active={active} mode="topspeed" />
    </group>
  );
});
