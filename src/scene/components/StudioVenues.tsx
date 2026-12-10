import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getCarById } from '../../config/bmwFleet';
import { getCarDrivetrain } from '../../config/carDrivetrains';
import { computeTunedPerformance } from '../../config/tuningConfig';
import {
  useConfiguratorStore,
  type QualityMode,
  type VenueId,
  type WeatherMode,
} from '../../store/useConfiguratorStore';
import { BorusanShowroom } from './BorusanShowroom';
import { GroundContactShadow } from './GroundContactShadow';
import { HighwayTraffic3D } from './HighwayTraffic3D';

interface StudioVenuesProps {
  venueId: VenueId;
  weatherMode: WeatherMode;
  nightMode: boolean;
  qualityMode: QualityMode;
  modelReady: boolean;
  carKey: string;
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
  tex.anisotropy = 8;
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

function UndergroundParkingVenue({
  weatherMode,
  qualityMode,
  carKey,
  active,
}: {
  weatherMode: WeatherMode;
  qualityMode: QualityMode;
  carKey: string;
  active: boolean;
}) {
  const isWet = weatherMode === 'rain';
  const isUltra = qualityMode === 'ultra';

  const textures = useMemo(() => {
    return {
      concrete: cachedTex('parking_concrete', buildConcreteTexture),
      hazard: cachedTex('hazard', buildHazardStripeTexture),
      signA: cachedTex('parking_sign_p06', () => buildParkingSignTexture('P-06')),
      signB: cachedTex('parking_sign_vip', () => buildParkingSignTexture('VIP')),
    };
  }, []);

  const pillarCoords: [number, number][] = [
    [-4.6, -4.6],
    [4.6, -4.6],
    [-4.6, 4.6],
    [4.6, 4.6],
    [-4.6, -12.5],
    [4.6, -12.5],
    [-12.0, -4.6],
    [12.0, -4.6],
  ];

  return (
    <group name="venue_underground_parking" visible={active}>
      {/* Single permanently mounted Epoxy-Sealed Concrete Floor + zero-FBO shadow decal */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.005, 0]} receiveShadow={isUltra}>
        <planeGeometry args={[52, 52]} />
        <meshStandardMaterial
          map={textures.concrete}
          color={isWet ? '#181e28' : '#262c36'}
          roughness={isWet ? 0.14 : 0.3}
          metalness={isWet ? 0.45 : 0.24}
          envMapIntensity={isWet ? 1.65 : 1.15}
        />
      </mesh>
      <GroundContactShadow carKey={carKey} opacity={0.86} />

      {/* Yellow Painted Parking Bay Dividers */}
      {[-1.75, 1.75, -5.2, 5.2].map((x, idx) => (
        <mesh key={idx} position={[x, 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.12, 5.8]} />
          <meshStandardMaterial color="#d8a71e" roughness={0.62} />
        </mesh>
      ))}
      <mesh position={[0, 0.055, -2.85]}>
        <boxGeometry args={[1.8, 0.11, 0.18]} />
        <meshStandardMaterial map={textures.hazard} roughness={0.7} />
      </mesh>

      {/* Ribbed Brutalist Concrete Ceiling Slab + Transverse Structural Beams */}
      <mesh position={[0, 4.15, -3]}>
        <boxGeometry args={[38, 0.3, 38]} />
        <meshStandardMaterial color="#1d2129" roughness={0.92} />
      </mesh>
      {[-12, -8, -4, 0, 4, 8].map((z, idx) => (
        <mesh key={idx} position={[0, 3.82, z]}>
          <boxGeometry args={[36, 0.42, 0.48]} />
          <meshStandardMaterial color="#232832" roughness={0.88} />
        </mesh>
      ))}
      {/* Galvanized Overhead Ventilation Ducts */}
      {[-3.2, 3.2].map((x, idx) => (
        <mesh key={idx} position={[x, 3.55, -3]}>
          <boxGeometry args={[0.48, 0.28, 30]} />
          <meshStandardMaterial color="#4c5564" metalness={0.65} roughness={0.38} />
        </mesh>
      ))}

      {/* Overhead Industrial Fluorescent LED Light Tubes (Creates crisp longitudinal clearcoat reflections!) */}
      {[-5.2, 0, 5.2].map((x) =>
        [-9.5, -3.5, 2.5].map((z) => (
          <group key={`${x}-${z}`} position={[x, 3.58, z]}>
            <mesh>
              <boxGeometry args={[0.16, 0.08, 3.6]} />
              <meshStandardMaterial color="#1a1f28" roughness={0.6} />
            </mesh>
            <mesh position={[0, -0.05, 0]}>
              <boxGeometry args={[0.09, 0.03, 3.45]} />
              <meshStandardMaterial
                color="#eef6ff"
                emissive="#dcecff"
                emissiveIntensity={2.8}
                toneMapped={false}
              />
            </mesh>
          </group>
        )),
      )}

      {/* Concrete Perimeter Back & Side Walls */}
      <mesh position={[0, 2.0, -16]}>
        <boxGeometry args={[38, 4.2, 0.4]} />
        <meshStandardMaterial color="#1c2028" roughness={0.9} />
      </mesh>
      <mesh position={[-16, 2.0, -2]}>
        <boxGeometry args={[0.4, 4.2, 34]} />
        <meshStandardMaterial color="#1b1f27" roughness={0.9} />
      </mesh>
      <mesh position={[16, 2.0, -2]}>
        <boxGeometry args={[0.4, 4.2, 34]} />
        <meshStandardMaterial color="#1b1f27" roughness={0.9} />
      </mesh>

      {/* Structural Columns with Yellow/Black Hazard Chevrons & Bay Signs */}
      {pillarCoords.map(([px, pz], idx) => (
        <group key={idx} position={[px, 0, pz]}>
          <mesh position={[0, 2.0, 0]}>
            <boxGeometry args={[0.68, 4.0, 0.68]} />
            <meshStandardMaterial color="#2a303a" roughness={0.88} />
          </mesh>
          {/* Yellow/Black Hazard Lower Bumper Band */}
          <mesh position={[0, 0.65, 0]}>
            <boxGeometry args={[0.7, 0.72, 0.7]} />
            <meshStandardMaterial map={textures.hazard} roughness={0.65} />
          </mesh>
          {/* Bay Number Sign */}
          <mesh position={[0, 2.35, 0.35]}>
            <planeGeometry args={[0.52, 0.26]} />
            <meshStandardMaterial map={idx % 2 === 0 ? textures.signA : textures.signB} />
          </mesh>
        </group>
      ))}

      {/* Subtle Warm Amber Emergency Wall Wash Accent in Back */}
      <mesh position={[0, 3.2, -15.75]}>
        <boxGeometry args={[1.1, 0.28, 0.08]} />
        <meshStandardMaterial color="#ff4422" emissive="#ff3814" emissiveIntensity={2.2} toneMapped={false} />
      </mesh>
    </group>
  );
}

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

  // Continuous white outer shoulder lines
  ctx.fillStyle = '#d9e2ee';
  ctx.fillRect(29, 0, 7, size);
  ctx.fillRect(476, 0, 7, size);

  // Dashed highway lane dividers (3 wide Turkish Motorway lanes: Left +4.6, Center 0, Right -4.6)
  ctx.fillStyle = '#e5edf7';
  const laneXs = [176, 330];
  for (const lx of laneXs) {
    for (let y = 20; y < size; y += 128) {
      ctx.fillRect(lx, y, 6, 61);
      // Reflective white cat's-eye road stud ("kedi gözü") between dashes
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(lx + 1, y + 92, 4, 6);
      ctx.fillStyle = '#e5edf7';
    }
  }
  // Subtle amber shoulder cat's-eyes along left/right emergency lines
  ctx.fillStyle = '#ffbb33';
  for (let y = 64; y < size; y += 128) {
    ctx.fillRect(39, y, 4, 5);
    ctx.fillRect(469, y, 4, 5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 22);
  tex.anisotropy = 4;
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
  const pair = makeCanvas(1024, 256);
  if (!pair) return null;
  const [canvas, ctx] = pair;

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
  tex.anisotropy = 8;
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

const LAMP_SLOTS = 14;
const LAMP_SPACING = 16;
const GANTRY_SPACING = 58;
const ROADSIDE_SIGN_SLOTS = 6;
const ROADSIDE_SIGN_SPACING = 28;

function NightHighwayVenue({ weatherMode, active }: { weatherMode: WeatherMode; active: boolean }) {
  const isWet = weatherMode === 'rain';
  const roadTex = useMemo(() => cachedTex('hw_road', buildHighwayRoadTexture), []);
  const gantryTextures = useMemo(
    () => GANTRY_SPECS.map((spec, idx) => cachedTex(`hw_gantry_${idx}`, () => buildHighwayGantryTexture(spec))),
    [],
  );
  const radarTex = useMemo(() => cachedTex('hw_radar', buildSpeedLimitRadarTexture), []);
  const exitTex3 = useMemo(() => cachedTex('hw_exit3', () => buildExitCountdownTexture(3)), []);
  const exitTex2 = useMemo(() => cachedTex('hw_exit2', () => buildExitCountdownTexture(2)), []);
  const exitTex1 = useMemo(() => cachedTex('hw_exit1', () => buildExitCountdownTexture(1)), []);
  const polesRef = useRef<(THREE.Group | null)[]>([]);
  const gantriesRef = useRef<(THREE.Group | null)[]>([]);
  const signsRef = useRef<(THREE.Group | null)[]>([]);
  const scrollOffsetRef = useRef(0);

  // Share 3 geometries + 2 materials across all 28 highway street lamps (instead of 84 separate allocations)
  const lampAssets = useMemo(() => {
    const poleGeo = new THREE.CylinderGeometry(0.08, 0.12, 7.6, 8);
    const armGeo = new THREE.BoxGeometry(2.5, 0.1, 0.12);
    const headGeo = new THREE.BoxGeometry(0.68, 0.08, 0.28);
    const poleMat = new THREE.MeshStandardMaterial({ color: '#3c4554', metalness: 0.7, roughness: 0.35 });
    const headMat = new THREE.MeshStandardMaterial({
      color: '#fff0d4',
      emissive: '#ffba58',
      emissiveIntensity: 3.6,
      toneMapped: false,
    });
    return { poleGeo, armGeo, headGeo, poleMat, headMat };
  }, []);

  useEffect(() => {
    return () => {
      lampAssets.poleGeo.dispose();
      lampAssets.armGeo.dispose();
      lampAssets.headGeo.dispose();
      lampAssets.poleMat.dispose();
      lampAssets.headMat.dispose();
    };
  }, [lampAssets]);

  useFrame((_, delta) => {
    if (!active) return;
    const dt = Math.min(delta, 0.05);
    const store = useConfiguratorStore.getState();
    const speedMps = store.drivingMode === 'highway' && !store.crashed ? Math.max(0, store.speedKmh / 3.6) : 0;
    scrollOffsetRef.current += speedMps * dt;

    if (roadTex) {
      // Smooth continuous asphalt & lane stripe motion toward -Z (car drives toward +Z!)
      roadTex.offset.y = -(scrollOffsetRef.current / 10.5) % 1;
    }

    const totalLen = LAMP_SLOTS * LAMP_SPACING;
    for (let i = 0; i < LAMP_SLOTS; i++) {
      const grp = polesRef.current[i];
      if (!grp) continue;
      let z = (i * LAMP_SPACING - (scrollOffsetRef.current % totalLen));
      while (z < -42) z += totalLen;
      while (z > totalLen - 42) z -= totalLen;
      grp.position.z = z;
    }

    const totalG = GANTRY_SPECS.length * GANTRY_SPACING;
    for (let i = 0; i < GANTRY_SPECS.length; i++) {
      const g = gantriesRef.current[i];
      if (!g) continue;
      let z = i * GANTRY_SPACING + 26 - (scrollOffsetRef.current % totalG);
      while (z < -34) z += totalG;
      while (z > totalG - 34) z -= totalG;
      g.position.z = z;
    }

    const totalS = ROADSIDE_SIGN_SLOTS * ROADSIDE_SIGN_SPACING;
    for (let i = 0; i < ROADSIDE_SIGN_SLOTS; i++) {
      const sg = signsRef.current[i];
      if (!sg) continue;
      let z = i * ROADSIDE_SIGN_SPACING + 16 - (scrollOffsetRef.current % totalS);
      while (z < -32) z += totalS;
      while (z > totalS - 32) z -= totalS;
      sg.position.z = z;
    }
  });

  return (
    <group name="venue_night_highway" visible={active}>
      {/* Multi-Lane Night Motorway Asphalt */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.005, 65]}>
        <planeGeometry args={[18, 240]} />
        <meshStandardMaterial
          map={roadTex}
          color={isWet ? '#18202c' : '#262b35'}
          roughness={isWet ? 0.16 : 0.44}
          metalness={isWet ? 0.42 : 0.15}
          envMapIntensity={isWet ? 1.5 : 0.9}
        />
      </mesh>
      {/* Dark Embankment Shoulders Beyond Barriers */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 65]}>
        <planeGeometry args={[140, 250]} />
        <meshStandardMaterial color="#070a10" roughness={0.95} />
      </mesh>

      {/* Left & Right Concrete Jersey Barriers + Steel W-Beam Guardrails */}
      {[-9.2, 9.2].map((bx, idx) => (
        <group key={idx} position={[bx, 0, 65]}>
          <mesh position={[0, 0.44, 0]}>
            <boxGeometry args={[0.55, 0.88, 240]} />
            <meshStandardMaterial color="#2a303a" roughness={0.85} />
          </mesh>
          {/* Steel Guardrail Beam */}
          <mesh position={[bx > 0 ? -0.32 : 0.32, 0.56, 0]}>
            <boxGeometry args={[0.08, 0.24, 240]} />
            <meshStandardMaterial color="#687382" metalness={0.75} roughness={0.35} />
          </mesh>
          {/* Retroreflective Side Barrier Strip */}
          <mesh position={[bx > 0 ? -0.37 : 0.37, 0.62, 0]}>
            <boxGeometry args={[0.02, 0.04, 240]} />
            <meshStandardMaterial
              color="#ffd268"
              emissive="#ffaa22"
              emissiveIntensity={1.6}
              toneMapped={false}
            />
          </mesh>
        </group>
      ))}

      {/* Repeating High-Mast Highway LED Street Lamps Streaming Past */}
      {Array.from({ length: LAMP_SLOTS }).map((_, i) => (
        <group
          key={i}
          ref={(el) => {
            polesRef.current[i] = el;
          }}
          position={[0, 0, i * LAMP_SPACING - 30]}
        >
          {[-9.4, 9.4].map((x, sideIdx) => (
            <group key={sideIdx} position={[x, 0, 0]}>
              <mesh position={[0, 3.8, 0]} geometry={lampAssets.poleGeo} material={lampAssets.poleMat} />
              <mesh position={[x > 0 ? -1.2 : 1.2, 7.45, 0]} geometry={lampAssets.armGeo} material={lampAssets.poleMat} />
              {/* Glowing LED Highway Luminaire */}
              <mesh position={[x > 0 ? -2.25 : 2.25, 7.36, 0]} geometry={lampAssets.headGeo} material={lampAssets.headMat} />
            </group>
          ))}
        </group>
      ))}

      {/* 3 Distinct Authentic Turkish KGM Overhead Highway Gantry Bridges */}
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
            {[-9.6, 9.6].map((tx, tidx) => (
              <mesh key={tidx} position={[tx, 3.8, 0]}>
                <boxGeometry args={[0.42, 7.6, 0.42]} />
                <meshStandardMaterial color="#4e5868" metalness={0.72} roughness={0.38} />
              </mesh>
            ))}
            {/* Overhead Truss Span */}
            <mesh position={[0, 7.3, 0]}>
              <boxGeometry args={[19.8, 0.55, 0.42]} />
              <meshStandardMaterial color="#4e5868" metalness={0.72} roughness={0.38} />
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

      {/* Roadside Turkish Highway Signs: 130 Speed Limit / Radar, Exit Countdowns (300/200/100m), SOS Boxes & Delineators */}
      {Array.from({ length: ROADSIDE_SIGN_SLOTS }).map((_, si) => {
        const isRadar = si % 3 === 0;
        const exitTex = si % 3 === 1 ? exitTex3 : si % 6 === 2 ? exitTex2 : exitTex1;
        return (
          <group
            key={si}
            ref={(el) => {
              signsRef.current[si] = el;
            }}
            position={[0, 0, si * ROADSIDE_SIGN_SPACING + 16]}
          >
            {/* Right Shoulder (-X) Sign Post: alternating 130 RADAR KONTROL & Exit Countdown Chevron */}
            <group position={[-9.85, 0, 0]}>
              <mesh position={[0, 1.45, 0]}>
                <cylinderGeometry args={[0.055, 0.06, 2.9, 8]} />
                <meshStandardMaterial color="#7d8796" metalness={0.76} roughness={0.34} />
              </mesh>
              <mesh position={[0, 2.35, -0.06]} rotation={[0, Math.PI, 0]}>
                <planeGeometry args={isRadar ? [1.22, 1.82] : [0.85, 1.68]} />
                <meshStandardMaterial
                  map={isRadar ? radarTex : exitTex}
                  emissive="#ffffff"
                  emissiveMap={isRadar ? radarTex : exitTex}
                  emissiveIntensity={0.72}
                  roughness={0.35}
                />
              </mesh>
            </group>

            {/* Left Shoulder (+X) Sign: Speed Limit mirror on Radar slots OR Orange Emergency SOS Callbox */}
            <group position={[9.85, 0, 0]}>
              {isRadar ? (
                <>
                  <mesh position={[0, 1.45, 0]}>
                    <cylinderGeometry args={[0.055, 0.06, 2.9, 8]} />
                    <meshStandardMaterial color="#7d8796" metalness={0.76} roughness={0.34} />
                  </mesh>
                  <mesh position={[0, 2.35, -0.06]} rotation={[0, Math.PI, 0]}>
                    <planeGeometry args={[1.22, 1.82]} />
                    <meshStandardMaterial
                      map={radarTex}
                      emissive="#ffffff"
                      emissiveMap={radarTex}
                      emissiveIntensity={0.72}
                      roughness={0.35}
                    />
                  </mesh>
                </>
              ) : (
                <>
                  {/* Orange Turkish Motorway SOS Emergency Callbox */}
                  <mesh position={[0, 1.05, 0]}>
                    <boxGeometry args={[0.42, 2.1, 0.36]} />
                    <meshStandardMaterial color="#e85d12" roughness={0.42} metalness={0.25} />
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
                </>
              )}
            </group>

            {/* Reflective Guardrail Delineator Posts */}
            {[-8.85, 8.85].map((dx, di) => (
              <group key={di} position={[dx, 0.92, 6]}>
                <mesh>
                  <boxGeometry args={[0.08, 0.32, 0.04]} />
                  <meshStandardMaterial color="#e8eef6" roughness={0.4} />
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

      {/* Realistic 3-Lane Night Highway AI Traffic & Real-Time Collision System */}
      <HighwayTraffic3D />
    </group>
  );
}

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

function DynoBayVenue({ carKey, active }: { carKey: string; active: boolean }) {
  const tuningStage = useConfiguratorStore((s) => s.tuningStage);
  const varexOpen = useConfiguratorStore((s) => s.varexOpen);
  const car = getCarById(carKey as Parameters<typeof getCarById>[0]);
  const tuned = useMemo(
    () => computeTunedPerformance(car, getCarDrivetrain(car.id), tuningStage),
    [car, tuningStage],
  );
  const rollerRefs = useRef<(THREE.Mesh | null)[]>([]);
  const fanBladeRef = useRef<THREE.Group>(null);

  const rollerTex = useMemo(() => cachedTex('dyno_roller', buildKnurledRollerTexture), []);
  const hazardTex = useMemo(() => cachedTex('hazard', buildHazardStripeTexture), []);

  // Reuse ONE persistent 1024x512 canvas + CanvasTexture; redraw ONLY when Dyno is active!
  const screenBundle = useMemo(() => {
    const pair = makeCanvas(1024, 512);
    if (!pair) return null;
    const [canvas, ctx] = pair;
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

  const textures = { roller: rollerTex, screen: screenBundle?.tex ?? null, hazard: hazardTex };

  useFrame((_, delta) => {
    if (!active) return;
    const dt = Math.min(delta, 0.05);
    const store = useConfiguratorStore.getState();
    const speedMps = store.drivingMode === 'dyno' ? store.speedKmh / 3.6 : 0;
    const rollerAngVel = speedMps / 0.24; // 48cm dyno roller diameter
    for (const r of rollerRefs.current) {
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
        <meshStandardMaterial color="#1a1f28" roughness={0.38} metalness={0.25} />
      </mesh>

      {/* Flush Steel 4WD Dynamometer Pit Deck Plate */}
      <mesh position={[0, -0.002, 0]}>
        <boxGeometry args={[3.4, 0.014, car.lengthMeters + 1.1]} />
        <meshStandardMaterial color="#252c36" metalness={0.68} roughness={0.42} />
      </mesh>
      {/* High-Vis Hazard Safety Perimeter Border around Dyno Pit */}
      {[-1.78, 1.78].map((x, idx) => (
        <mesh key={idx} position={[x, 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.16, car.lengthMeters + 1.3]} />
          <meshStandardMaterial map={textures.hazard} roughness={0.55} />
        </mesh>
      ))}

      {/* Recessed Dark Steel Roller Troughs & 4 Knurled 4WD Dyno Rollers Under Front & Rear Tires */}
      {[axleZ, -axleZ].map((az, idx) => (
        <mesh key={`pit-${idx}`} position={[0, 0.002, az]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[2.52, 0.56]} />
          <meshStandardMaterial color="#0b0e14" roughness={0.9} metalness={0.2} />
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
          <meshStandardMaterial map={textures.roller} metalness={0.56} roughness={0.48} />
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
            <meshStandardMaterial color="#ff6a00" roughness={0.65} />
          </mesh>
        );
      })}

      {/* High-Volume Front Wind-Tunnel Cooling Blower Fan */}
      <group position={[0, 0.62, car.lengthMeters * 0.5 + 1.55]}>
        {/* Industrial Yellow/Black Fan Shroud */}
        <mesh>
          <cylinderGeometry args={[0.62, 0.62, 0.52, 24, 1, true]} />
          <meshStandardMaterial color="#d89c14" metalness={0.45} roughness={0.4} side={THREE.DoubleSide} />
        </mesh>
        {/* Support Stand */}
        <mesh position={[0, -0.48, 0]}>
          <boxGeometry args={[1.1, 0.24, 0.6]} />
          <meshStandardMaterial color="#1d222b" metalness={0.6} roughness={0.45} />
        </mesh>
        {/* Spinning Multi-Blade Fan Rotor */}
        <group ref={fanBladeRef} rotation={[0, 0, 0]}>
          {[0, 1, 2, 3, 4, 5].map((bi) => (
            <mesh key={bi} rotation={[0, 0, (bi * Math.PI) / 3]}>
              <boxGeometry args={[0.14, 1.06, 0.04]} />
              <meshStandardMaterial color="#2a313c" metalness={0.75} roughness={0.3} />
            </mesh>
          ))}
        </group>
      </group>

      {/* Acoustic Dyno Cell Back & Side Walls + Live Giant HP/Nm Telemetry Display */}
      <mesh position={[0, 2.5, -7.2]}>
        <boxGeometry args={[18, 5.2, 0.3]} />
        <meshStandardMaterial color="#181d26" roughness={0.88} />
      </mesh>
      <mesh position={[-7.5, 2.5, 0]}>
        <boxGeometry args={[0.3, 5.2, 16]} />
        <meshStandardMaterial color="#161b24" roughness={0.88} />
      </mesh>
      <mesh position={[7.5, 2.5, 0]}>
        <boxGeometry args={[0.3, 5.2, 16]} />
        <meshStandardMaterial color="#161b24" roughness={0.88} />
      </mesh>
      {/* Ceiling Light Grid */}
      <mesh position={[0, 4.9, 0]}>
        <boxGeometry args={[16, 0.25, 16]} />
        <meshStandardMaterial color="#141820" roughness={0.9} />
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
          <meshStandardMaterial color="#0e1218" metalness={0.5} roughness={0.3} />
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
          <meshStandardMaterial color="#b41822" metalness={0.48} roughness={0.34} />
        </mesh>
      ))}
    </group>
  );
}

// ==================== 4. MINIMALIST WHITE CYC-WALL PHOTO STUDIO ====================
function WhitePhotoStudioVenue({ carKey, active }: { carKey: string; active: boolean }) {
  return (
    <group name="venue_white_studio" visible={active}>
      {/* Seamless Matte Pearl Infinity Floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.005, 0]} receiveShadow>
        <planeGeometry args={[90, 90]} />
        <meshStandardMaterial color="#edf1f6" roughness={0.62} metalness={0.02} />
      </mesh>
      <GroundContactShadow carKey={carKey} opacity={0.58} />
      {/* Seamless Infinity Cyclorama Backdrop Dome */}
      <mesh>
        <sphereGeometry args={[42, 32, 24]} />
        <meshBasicMaterial color="#edf1f6" side={THREE.BackSide} />
      </mesh>
      {/* Crisp Architectural Overhead Softbox Light Bank Frame (non-blooming pure diffuser) */}
      <group position={[0, 5.4, 0]}>
        <mesh>
          <boxGeometry args={[4.4, 0.12, 7.2]} />
          <meshStandardMaterial color="#232830" roughness={0.5} metalness={0.5} />
        </mesh>
        <mesh position={[0, -0.07, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <planeGeometry args={[4.1, 6.9]} />
          <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={0.85} />
        </mesh>
      </group>
    </group>
  );
}

/**
 * Persistent 3-Light Venue Lighting Rig: keeps scene NUM_POINT_LIGHTS 100% constant across all 5 venues
 * and Day/Night transitions -> ZERO WebGL shader recompilations or frame freezes when switching scenes!
 */
function VenueLightRig({ venueId, nightMode }: { venueId: VenueId; nightMode: boolean }) {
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
  } else if (venueId === 'parking') {
    l1 = { pos: [0, 3.25, 0], int: 1.8, dist: 14, col: '#e6f2ff' };
    l2 = { pos: [-4.5, 2.8, -6], int: 0.9, dist: 10, col: '#ffd09a' };
  } else if (venueId === 'highway') {
    l1 = { pos: [0, 5.5, 4], int: 1.8, dist: 20, col: '#ffd6a0' };
    l2 = { pos: [0, 4.5, -5], int: 1.1, dist: 16, col: '#a4c8ff' };
  } else if (venueId === 'dyno') {
    l1 = { pos: [0, 4.2, 1], int: 2.2, dist: 16, col: '#edf5ff' };
  }

  return (
    <group name="persistent_venue_light_rig">
      <pointLight position={l1.pos} intensity={l1.int} distance={l1.dist} color={l1.col} />
      <pointLight position={l2.pos} intensity={l2.int} distance={l2.dist} color={l2.col} />
      <pointLight position={l3.pos} intensity={l3.int} distance={l3.dist} color={l3.col} />
    </group>
  );
}

export function StudioVenues({
  venueId,
  weatherMode,
  nightMode,
  qualityMode,
  modelReady,
  carKey,
}: StudioVenuesProps) {
  // Lazy-mount each venue ONCE on first visit, then toggle visibility -> instant (<1ms) venue switches!
  const [mounted, setMounted] = useState<Record<VenueId, boolean>>({
    borusan: venueId === 'borusan',
    parking: venueId === 'parking',
    highway: venueId === 'highway',
    dyno: venueId === 'dyno',
    studio: venueId === 'studio',
  });

  useEffect(() => {
    setMounted((prev) => (prev[venueId] ? prev : { ...prev, [venueId]: true }));
  }, [venueId]);

  return (
    <>
      <VenueLightRig venueId={venueId} nightMode={nightMode} />
      {mounted.borusan && (
        <BorusanShowroom
          nightMode={nightMode}
          qualityMode={qualityMode}
          modelReady={modelReady}
          carKey={carKey}
          wetFloor={weatherMode === 'rain'}
          active={venueId === 'borusan'}
        />
      )}
      {mounted.parking && (
        <UndergroundParkingVenue
          weatherMode={weatherMode}
          qualityMode={qualityMode}
          carKey={carKey}
          active={venueId === 'parking'}
        />
      )}
      {mounted.highway && (
        <NightHighwayVenue weatherMode={weatherMode} active={venueId === 'highway'} />
      )}
      {mounted.dyno && <DynoBayVenue carKey={carKey} active={venueId === 'dyno'} />}
      {mounted.studio && <WhitePhotoStudioVenue carKey={carKey} active={venueId === 'studio'} />}
    </>
  );
}
