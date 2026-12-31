import { memo, useMemo } from 'react';
import * as THREE from 'three';
import type { QualityMode } from '../../store/useConfiguratorStore';
import {
  BmwDealershipPylon3D,
  BorusanFasciaSign3D,
  buildBmwRoundelFaceTexture,
} from './BorusanSignage3D';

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
  tex.anisotropy = 8;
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
  const pair = makeCanvas(256, 768);
  if (!pair) return null;
  const [canvas, ctx] = pair;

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
  qualityMode,
  wetFloor = false,
  active = true,
}: BorusanShowroomProps) {
  const isUltra = qualityMode === 'ultra';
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

  return (
    <group visible={active}>
      {/* ==================== 1. OPEN DEALERSHIP PARKING LOT ASPHALT ==================== */}
      {/* Single permanently mounted PBR asphalt (Albedo + Roughness + Bump micro-aggregate) -> 0ms stall! */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.005, 0]} receiveShadow={isUltra}>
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

      {/* ==================== 3. PAINTED PARKING BAY LINES & CONCRETE WHEEL STOPS ==================== */}
      {/* Crisp white parking bay dividers (Car sits squarely inside center VIP bay!) */}
      {[-7.2, -4.4, -1.65, 1.65, 4.4, 7.2].map((x, idx) => (
        <mesh key={idx} position={[x, 0.004, -0.15]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[0.11, 5.4]} />
          <meshStandardMaterial color={parkingLineColor} roughness={0.72} />
        </mesh>
      ))}
      {/* Front horizontal parking bay boundary line */}
      <mesh position={[0, 0.004, 2.55]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[14.5, 0.11]} />
        <meshStandardMaterial color={parkingLineColor} roughness={0.72} />
      </mesh>
      {/* Concrete Wheel-Stop Parking Curbs in each bay (no castShadow — only player car casts crisp shadows!) */}
      {[-5.8, -3.02, 0, 3.02, 5.8].map((x, idx) => (
        <mesh key={idx} position={[x, 0.055, -2.72]} receiveShadow>
          <boxGeometry args={[1.65, 0.11, 0.18]} />
          <meshStandardMaterial color={concreteCurbColor} roughness={0.85} />
        </mesh>
      ))}

      {/* ==================== 4. RAISED GRANITE SIDEWALK PROMENADE ALONG DEALERSHIP ==================== */}
      <mesh position={[0, 0.08, -7.8]} receiveShadow>
        <boxGeometry args={[36, 0.16, 6.2]} />
        <meshStandardMaterial
          color={nightMode ? '#2b323e' : '#cfd6e0'}
          roughness={0.78}
          metalness={0.06}
        />
      </mesh>
      {/* Concrete Sidewalk Curb Edge */}
      <mesh position={[0, 0.085, -4.68]} receiveShadow>
        <boxGeometry args={[36, 0.17, 0.18]} />
        <meshStandardMaterial color={concreteCurbColor} roughness={0.82} />
      </mesh>

      {/* ==================== 5. 2-STORY BORUSAN OTOMOTİV FLAGSHIP DEALERSHIP BUILDING ==================== */}
      <group position={[0, 0.16, -10.8]}>
        {/* Main Structural Concrete & Composite Building Core */}
        <mesh position={[0, 2.8, -2.6]} receiveShadow>
          <boxGeometry args={[28, 5.6, 4.6]} />
          <meshStandardMaterial color={nightMode ? '#141a24' : '#c6cdd6'} roughness={0.86} />
        </mesh>

        {/* Warm Illuminated Interior Showroom Gallery Behind the Glass Facade */}
        <mesh position={[0, 2.65, -0.5]}>
          <planeGeometry args={[18.8, 5.0]} />
          <meshStandardMaterial
            color={nightMode ? '#2a241f' : '#eef2f7'}
            emissive={nightMode ? '#ffcf96' : '#dce6f2'}
            emissiveIntensity={nightMode ? 0.36 : 0.16}
            roughness={0.7}
          />
        </mesh>
        {/* Minimalist Interior Showroom Structural Columns & Display Turntable Rings */}
        {[-6.2, -2.1, 2.1, 6.2].map((cx, idx) => (
          <mesh key={idx} position={[cx, 2.6, -0.4]}>
            <cylinderGeometry args={[0.16, 0.16, 5.0, 16]} />
            <meshStandardMaterial color={nightMode ? '#273040' : '#d6dde6'} roughness={0.5} />
          </mesh>
        ))}
        {/* Interior Second-Floor Mezzanine Slab Visible Through the Glass */}
        <mesh position={[0, 2.6, -0.32]}>
          <boxGeometry args={[18.6, 0.22, 1.2]} />
          <meshStandardMaterial color={nightMode ? '#1c2330' : '#cfd7e2'} roughness={0.6} />
        </mesh>
        {/* Glowing Interior Ceiling Light Strips Visible Inside the Dealership */}
        {[-6, -2, 2, 6].map((lx, idx) => (
          <group key={idx}>
            <mesh position={[lx, 2.28, -0.35]}>
              <boxGeometry args={[2.6, 0.055, 0.16]} />
              <meshStandardMaterial
                color="#fff6e8"
                emissive="#ffe2ba"
                emissiveIntensity={nightMode ? 2.1 : 0.65}
                toneMapped={false}
              />
            </mesh>
            <mesh position={[lx, 4.82, -0.35]}>
              <boxGeometry args={[2.6, 0.055, 0.16]} />
              <meshStandardMaterial
                color="#f4f8ff"
                emissive="#dcecff"
                emissiveIntensity={nightMode ? 2.0 : 0.65}
                toneMapped={false}
              />
            </mesh>
          </group>
        ))}

        {/* 2-Story Floor-to-Ceiling Structural Glass Curtain Wall (Fast Glossy Standard Shader) */}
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

        {/* Vertical Aluminum Curtain-Wall Mullions */}
        {[-9.6, -7.2, -4.8, -2.4, 0, 2.4, 4.8, 7.2, 9.6].map((mx, idx) => (
          <mesh key={idx} position={[mx, 2.6, 0.06]}>
            <boxGeometry args={[0.13, 5.2, 0.18]} />
            <meshStandardMaterial color={mullionColor} metalness={0.74} roughness={0.32} />
          </mesh>
        ))}
        {/* Horizontal Curtain-Wall Transoms */}
        {[0.1, 2.62, 5.15].map((my, idx) => (
          <mesh key={idx} position={[0, my, 0.06]}>
            <boxGeometry args={[19.4, 0.14, 0.2]} />
            <meshStandardMaterial color={mullionColor} metalness={0.74} roughness={0.32} />
          </mesh>
        ))}

        {/* Left & Right Architectural Silver-White Alucobond Composite Cladding Wings with Horizontal Seams */}
        {[-11.8, 11.8].map((wx, idx) => (
          <group key={idx} position={[wx, 2.7, -0.05]}>
            <mesh receiveShadow>
              <boxGeometry args={[4.4, 5.4, 0.5]} />
              <meshStandardMaterial
                color={nightMode ? '#9aa6b6' : '#e6ebf2'}
                roughness={0.38}
                metalness={0.42}
              />
            </mesh>
            {[-1.35, 0, 1.35].map((sy, sIdx) => (
              <mesh key={sIdx} position={[0, sy, 0.255]}>
                <boxGeometry args={[4.38, 0.025, 0.01]} />
                <meshStandardMaterial color="#161c26" roughness={0.85} />
              </mesh>
            ))}
          </group>
        ))}

        {/* Iconic Cantilevered Glass Dealership Entrance Canopy + Recessed Warm Downlights */}
        <group position={[0, 2.55, 1.25]}>
          <mesh receiveShadow>
            <boxGeometry args={[6.2, 0.2, 2.5]} />
            <meshStandardMaterial color="#1c2432" metalness={0.72} roughness={0.32} />
          </mesh>
          <mesh position={[0, 0, 1.26]}>
            <boxGeometry args={[6.15, 0.045, 0.03]} />
            <meshStandardMaterial
              color="#eef6ff"
              emissive="#cce4ff"
              emissiveIntensity={nightMode ? 1.85 : 0.4}
              toneMapped={false}
            />
          </mesh>
          {[-2.0, 0, 2.0].map((dx, dIdx) => (
            <mesh key={dIdx} position={[dx, -0.105, 0.2]} rotation={[Math.PI / 2, 0, 0]}>
              <circleGeometry args={[0.13, 16]} />
              <meshStandardMaterial
                color="#fff4e0"
                emissive="#ffdca8"
                emissiveIntensity={nightMode ? 2.6 : 0.3}
                toneMapped={false}
              />
            </mesh>
          ))}
        </group>

        {/* Authentic 3D BMW CI Rooftop Fascia + Protruding White Brand Cube + 3D BORUSAN OTOMOTİV Kutu Harf */}
        <BorusanFasciaSign3D nightMode={nightMode} />
      </group>

      {/* ==================== 6. REALISTIC BMW CI ANODIZED SILVER EXTERIOR PYLON (TOTEM) ==================== */}
      <BmwDealershipPylon3D
        nightMode={nightMode}
        concreteCurbColor={concreteCurbColor}
        position={[-6.45, 0.16, -5.45]}
        rotation={[0, 0.36, 0]}
      />

      {/* ==================== 7. ARCHITECTURAL PARKING LOT LED STREET LAMPS & SIDEWALK BOLLARDS ==================== */}
      {/* Tall lamps positioned cleanly on outer perimeter so no pole blocks the dealership signage */}
      {[-10.4, 5.2, 10.6].map((lx, idx) => (
        <group key={idx} position={[lx, 0.16, -5.15]}>
          {/* Dark Anthracite Tapered Steel Lamp Post */}
          <mesh position={[0, 2.65, 0]}>
            <cylinderGeometry args={[0.052, 0.082, 5.3, 14]} />
            <meshStandardMaterial color="#1f2633" metalness={0.72} roughness={0.36} />
          </mesh>
          {/* Cantilevered Modern LED Luminaire Arm Pointing Over Parking Lot */}
          <mesh position={[0, 5.26, 0.42]}>
            <boxGeometry args={[0.24, 0.08, 0.92]} />
            <meshStandardMaterial color="#1a202c" metalness={0.75} roughness={0.34} />
          </mesh>
          {/* Glowing LED Lamp Head */}
          <mesh position={[0, 5.21, 0.56]} rotation={[Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.18, 0.54]} />
            <meshStandardMaterial
              color="#fff6e8"
              emissive="#ffe3bd"
              emissiveIntensity={nightMode ? 3.2 : 0.2}
              toneMapped={false}
            />
          </mesh>
        </group>
      ))}

      {/* Sleek Low Architectural Dealership Sidewalk LED Bollards (No visual clutter in front of glass!) */}
      {[-8.4, -3.5, 2.8, 8.0].map((bx, idx) => (
        <group key={idx} position={[bx, 0.16, -4.95]}>
          <mesh position={[0, 0.42, 0]}>
            <cylinderGeometry args={[0.068, 0.072, 0.84, 16]} />
            <meshStandardMaterial color="#1e2532" metalness={0.76} roughness={0.32} />
          </mesh>
          <mesh position={[0, 0.76, 0]}>
            <cylinderGeometry args={[0.071, 0.071, 0.08, 16]} />
            <meshStandardMaterial
              color="#fff4e2"
              emissive="#ffdca8"
              emissiveIntensity={nightMode ? 2.4 : 0.1}
              toneMapped={false}
            />
          </mesh>
          <mesh position={[0, 0.84, 0]}>
            <cylinderGeometry args={[0.072, 0.072, 0.06, 16]} />
            <meshStandardMaterial color="#181e28" metalness={0.8} roughness={0.3} />
          </mesh>
        </group>
      ))}

      {/* ==================== 8. DEALERSHIP FORECOURT FLAGPOLES & LANDSCAPING ==================== */}
      {[7.6, 9.2, 10.8].map((fx, idx) => (
        <group key={idx} position={[fx, 0.16, -5.4]}>
          <mesh position={[0, 3.2, 0]}>
            <cylinderGeometry args={[0.032, 0.055, 6.4, 12]} />
            <meshStandardMaterial color="#c4cdd9" metalness={0.88} roughness={0.22} />
          </mesh>
          <mesh position={[0.42, 4.95, 0]} rotation={[0, -0.18, 0]}>
            <boxGeometry args={[0.78, 2.25, 0.025]} />
            <meshStandardMaterial
              map={textures.banner}
              roughness={0.75}
              emissive={nightMode ? '#1b263b' : '#000000'}
              emissiveIntensity={nightMode ? 0.3 : 0}
            />
          </mesh>
        </group>
      ))}

      {/* Manicured Architectural Hedge Planters & Ornamental Trees Flanking the Entrance */}
      {[
        [-10.5, -5.9],
        [-4.5, -6.1],
        [5.2, -6.1],
        [12.2, -5.9],
      ].map(([px, pz], idx) => (
        <group key={idx} position={[px, 0.16, pz]}>
          <mesh position={[0, 0.28, 0]} receiveShadow>
            <boxGeometry args={[1.45, 0.56, 0.85]} />
            <meshStandardMaterial color={nightMode ? '#222936' : '#586270'} roughness={0.86} />
          </mesh>
          <mesh position={[0, 0.72, 0]}>
            <boxGeometry args={[1.32, 0.42, 0.72]} />
            <meshStandardMaterial color={nightMode ? '#192b1f' : '#2d4b37'} roughness={0.92} />
          </mesh>
          {(idx === 0 || idx === 3) && (
            <group position={[0, 0.9, 0]}>
              <mesh position={[0, 0.45, 0]}>
                <cylinderGeometry args={[0.04, 0.06, 0.9, 8]} />
                <meshStandardMaterial color="#3b2f26" roughness={0.94} />
              </mesh>
              <mesh position={[0, 1.05, 0]}>
                <dodecahedronGeometry args={[0.48, 1]} />
                <meshStandardMaterial color={nightMode ? '#16281c' : '#294834'} roughness={0.92} />
              </mesh>
              <mesh position={[0.24, 1.32, 0.12]}>
                <dodecahedronGeometry args={[0.32, 1]} />
                <meshStandardMaterial color={nightMode ? '#1c3323' : '#31543d'} roughness={0.92} />
              </mesh>
            </group>
          )}
        </group>
      ))}

      {/* ==================== 9. FORECOURT ARCHITECTURAL PERIMETER WALL & DISTANT HORIZON SILHOUETTE ==================== */}
      {/* Low Precast Concrete & Manicured Boxwood Hedge Framing the Left & Far Dealership Boundary */}
      <group position={[-15.2, 0, -2.5]}>
        <mesh position={[0, 0.42, 0]} receiveShadow>
          <boxGeometry args={[0.42, 0.84, 24]} />
          <meshStandardMaterial color={nightMode ? '#222936' : '#96a0ac'} roughness={0.88} />
        </mesh>
        <mesh position={[0, 0.96, 0]}>
          <boxGeometry args={[0.48, 0.12, 24]} />
          <meshStandardMaterial color={nightMode ? '#394352' : '#b8c1cc'} roughness={0.86} />
        </mesh>
        <mesh position={[0.55, 0.52, 0]}>
          <boxGeometry args={[0.68, 1.04, 23.2]} />
          <meshStandardMaterial color={nightMode ? '#142419' : '#2a4834'} roughness={0.94} />
        </mesh>
      </group>

      {/* Distant Architectural Glass Office & Cypress Treeline Horizon (Realistic Depth Day & Night) */}
      <group position={[-24, 0, -24]}>
        {/* Neighboring Modern Glass Plaza Wing with Recessed Ribbon Windows */}
        <mesh position={[0, 3.6, 0]}>
          <boxGeometry args={[16, 7.2, 6]} />
          <meshStandardMaterial color={nightMode ? '#0f1624' : '#aeb8c4'} roughness={0.88} />
        </mesh>
        {[1.8, 3.8, 5.6].map((wy, wIdx) => (
          <mesh key={wIdx} position={[0, wy, 3.04]}>
            <planeGeometry args={[14.8, 1.05]} />
            <meshStandardMaterial
              color={nightMode ? '#14233a' : '#6b849e'}
              metalness={0.32}
              roughness={0.28}
              emissive={nightMode ? '#1a2e4d' : '#000000'}
              emissiveIntensity={nightMode ? 0.35 : 0}
            />
          </mesh>
        ))}
      </group>
      {/* Distant Architectural Cypress / Pine Treeline Behind Left Perimeter Wall */}
      {[
        [-16.4, -12.5, 1.35],
        [-16.8, -8.8, 1.15],
        [-16.6, -5.2, 1.25],
        [-16.5, -1.6, 1.1],
        [-16.7, 2.2, 1.3],
      ].map(([tx, tz, sc], tIdx) => (
        <group key={tIdx} position={[tx, 0, tz]} scale={sc}>
          <mesh position={[0, 1.85, 0]}>
            <coneGeometry args={[0.72, 3.4, 8]} />
            <meshStandardMaterial color={nightMode ? '#0e1d15' : '#244130'} roughness={0.94} />
          </mesh>
          <mesh position={[0.22, 1.4, 0.45]}>
            <coneGeometry args={[0.58, 2.6, 8]} />
            <meshStandardMaterial color={nightMode ? '#112419' : '#2b4c38'} roughness={0.94} />
          </mesh>
        </group>
      ))}

      {/* Architectural night point lights live in persistent VenueLightRig (StudioVenues.tsx) so venue switches never recompile WebGL shaders */}
    </group>
  );
});
