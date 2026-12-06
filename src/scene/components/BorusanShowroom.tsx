import { useEffect, useMemo } from 'react';
import { ContactShadows, MeshReflectorMaterial } from '@react-three/drei';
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
  modelReady: boolean;
  carKey: string;
  wetFloor?: boolean;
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

function buildAsphaltTexture(nightMode: boolean): THREE.CanvasTexture | null {
  const pair = makeCanvas(1024, 1024);
  if (!pair) return null;
  const [canvas, ctx] = pair;

  // Fine-grain architectural dealership forecourt asphalt
  ctx.fillStyle = nightMode ? '#14171e' : '#3a404a';
  ctx.fillRect(0, 0, 1024, 1024);

  // Asphalt aggregate speckle texture
  for (let i = 0; i < 42000; i++) {
    const x = Math.random() * 1024;
    const y = Math.random() * 1024;
    const base = nightMode ? 14 : 46;
    const v = base + Math.floor(Math.random() * (nightMode ? 24 : 36));
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Subtle paving expansion joints
  ctx.strokeStyle = nightMode ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 2;
  for (let p = 256; p < 1024; p += 256) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, 1024);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(1024, p);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.anisotropy = 8;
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

function buildSkyGradientTexture(nightMode: boolean): THREE.CanvasTexture | null {
  const pair = makeCanvas(64, 512);
  if (!pair) return null;
  const [canvas, ctx] = pair;

  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  if (nightMode) {
    // Deep Istanbul clear twilight night sky
    grad.addColorStop(0.0, '#04070f');
    grad.addColorStop(0.42, '#0a1326');
    grad.addColorStop(0.55, '#13223d');
    grad.addColorStop(0.68, '#0c1320');
    grad.addColorStop(1.0, '#070a10');
  } else {
    // Crisp bright Istanbul afternoon sky
    grad.addColorStop(0.0, '#3b82c4');
    grad.addColorStop(0.35, '#7cb4e2');
    grad.addColorStop(0.52, '#cde2f5');
    grad.addColorStop(0.62, '#e8eef5');
    grad.addColorStop(1.0, '#d8dfe8');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function BorusanShowroom({
  nightMode,
  qualityMode,
  modelReady,
  carKey,
  wetFloor = false,
}: BorusanShowroomProps) {
  const isUltra = qualityMode === 'ultra';
  const textures = useMemo(() => {
    const asphalt = buildAsphaltTexture(nightMode);
    const flagRoundel = buildBmwRoundelFaceTexture(true);
    const banner = buildBannerTexture(
      flagRoundel?.image instanceof HTMLCanvasElement ? flagRoundel.image : null,
    );
    flagRoundel?.dispose();
    const sky = buildSkyGradientTexture(nightMode);
    return { asphalt, banner, sky };
  }, [nightMode]);

  useEffect(() => {
    return () => {
      textures.asphalt?.dispose();
      textures.banner?.dispose();
      textures.sky?.dispose();
    };
  }, [textures]);

  const mullionColor = nightMode ? '#1e2633' : '#334155';
  const concreteCurbColor = nightMode ? '#4a5260' : '#c6cdd6';
  const parkingLineColor = nightMode ? '#d2dae6' : '#f1f5f9';

  return (
    <group>
      {/* ==================== 1. OPEN-AIR SKY DOME ==================== */}
      <mesh>
        <sphereGeometry args={[58, 32, 24]} />
        <meshBasicMaterial map={textures.sky} side={THREE.BackSide} fog={false} />
      </mesh>

      {/* ==================== 2. OPEN DEALERSHIP PARKING LOT ASPHALT ==================== */}
      {(nightMode && isUltra) || wetFloor ? (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.005, 0]} receiveShadow>
          <planeGeometry args={[90, 90]} />
          <MeshReflectorMaterial
            map={textures.asphalt}
            blur={[wetFloor ? 120 : 180, wetFloor ? 50 : 70]}
            resolution={isUltra ? 384 : 256}
            mixBlur={wetFloor ? 0.8 : 0.92}
            mixStrength={wetFloor ? 26 : 14}
            roughness={wetFloor ? 0.14 : 0.46}
            depthScale={0.5}
            minDepthThreshold={0.4}
            maxDepthThreshold={1.4}
            color={wetFloor ? '#111620' : '#151922'}
            metalness={wetFloor ? 0.48 : 0.26}
            mirror={wetFloor ? 0.58 : 0.3}
          />
        </mesh>
      ) : (
        <group>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.005, 0]} receiveShadow={isUltra}>
            <planeGeometry args={[90, 90]} />
            <meshStandardMaterial
              map={textures.asphalt}
              color={nightMode ? '#222834' : '#7a828f'}
              roughness={nightMode ? 0.38 : 0.86}
              metalness={nightMode ? 0.24 : 0.04}
              envMapIntensity={nightMode ? 0.9 : 0.5}
            />
          </mesh>
          {/* Baked ContactShadows (frames={2} -> renders ONCE when car/model/theme settles, 0ms per frame after!) */}
          <ContactShadows
            key={`cs-${carKey}-${nightMode ? 'n' : 'd'}-${modelReady ? 'glb' : 'proc'}-${qualityMode}`}
            frames={2}
            resolution={isUltra ? 512 : 256}
            position={[0, 0.003, 0]}
            opacity={nightMode ? 0.68 : 0.54}
            scale={10.5}
            blur={1.85}
            far={3.0}
          />
        </group>
      )}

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
      {/* Concrete Wheel-Stop Parking Curbs in each bay */}
      {[-5.8, -3.02, 0, 3.02, 5.8].map((x, idx) => (
        <mesh key={idx} position={[x, 0.055, -2.72]} castShadow receiveShadow>
          <boxGeometry args={[1.65, 0.11, 0.18]} />
          <meshStandardMaterial color={concreteCurbColor} roughness={0.85} />
        </mesh>
      ))}

      {/* ==================== 4. RAISED GRANITE SIDEWALK PROMENADE ALONG DEALERSHIP ==================== */}
      <mesh position={[0, 0.08, -7.8]} receiveShadow castShadow>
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
        <mesh position={[0, 2.8, -2.6]} receiveShadow castShadow>
          <boxGeometry args={[28, 5.6, 4.6]} />
          <meshStandardMaterial color={nightMode ? '#141a24' : '#dce3ec'} roughness={0.75} />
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
          <mesh key={idx} position={[mx, 2.6, 0.06]} castShadow>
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
            <mesh castShadow receiveShadow>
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
          <mesh castShadow receiveShadow>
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
          <mesh position={[0, 2.65, 0]} castShadow>
            <cylinderGeometry args={[0.052, 0.082, 5.3, 14]} />
            <meshStandardMaterial color="#1f2633" metalness={0.72} roughness={0.36} />
          </mesh>
          {/* Cantilevered Modern LED Luminaire Arm Pointing Over Parking Lot */}
          <mesh position={[0, 5.26, 0.42]} castShadow>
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
          <mesh position={[0, 0.42, 0]} castShadow>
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
          <mesh position={[0, 3.2, 0]} castShadow>
            <cylinderGeometry args={[0.032, 0.055, 6.4, 12]} />
            <meshStandardMaterial color="#c4cdd9" metalness={0.88} roughness={0.22} />
          </mesh>
          <mesh position={[0.42, 4.95, 0]} rotation={[0, -0.18, 0]} castShadow>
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
          <mesh position={[0, 0.28, 0]} castShadow receiveShadow>
            <boxGeometry args={[1.45, 0.56, 0.85]} />
            <meshStandardMaterial color={nightMode ? '#222936' : '#64748b'} roughness={0.72} />
          </mesh>
          <mesh position={[0, 0.72, 0]} castShadow>
            <boxGeometry args={[1.32, 0.42, 0.72]} />
            <meshStandardMaterial color={nightMode ? '#1b3524' : '#2f5d3f'} roughness={0.88} />
          </mesh>
          {(idx === 0 || idx === 3) && (
            <group position={[0, 0.9, 0]}>
              <mesh position={[0, 0.45, 0]} castShadow>
                <cylinderGeometry args={[0.04, 0.06, 0.9, 8]} />
                <meshStandardMaterial color="#3b2f26" roughness={0.9} />
              </mesh>
              <mesh position={[0, 1.05, 0]} castShadow>
                <dodecahedronGeometry args={[0.48, 1]} />
                <meshStandardMaterial color={nightMode ? '#183222' : '#2b593c'} roughness={0.88} />
              </mesh>
              <mesh position={[0.24, 1.32, 0.12]} castShadow>
                <dodecahedronGeometry args={[0.32, 1]} />
                <meshStandardMaterial color={nightMode ? '#1e3d29' : '#356c49'} roughness={0.88} />
              </mesh>
            </group>
          )}
        </group>
      ))}

      {/* ==================== 9. FORECOURT ARCHITECTURAL PERIMETER WALL & DISTANT HORIZON SILHOUETTE ==================== */}
      {/* Low Precast Concrete & Manicured Boxwood Hedge Framing the Left & Far Dealership Boundary */}
      <group position={[-15.2, 0, -2.5]}>
        <mesh position={[0, 0.42, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.42, 0.84, 24]} />
          <meshStandardMaterial color={nightMode ? '#222936' : '#a8b2bf'} roughness={0.84} />
        </mesh>
        <mesh position={[0, 0.96, 0]}>
          <boxGeometry args={[0.48, 0.12, 24]} />
          <meshStandardMaterial color={nightMode ? '#394352' : '#cfd7e0'} roughness={0.7} />
        </mesh>
        <mesh position={[0.55, 0.52, 0]} castShadow>
          <boxGeometry args={[0.68, 1.04, 23.2]} />
          <meshStandardMaterial color={nightMode ? '#14281b' : '#2c583b'} roughness={0.92} />
        </mesh>
      </group>

      {/* Distant Architectural Glass Office & Cypress Treeline Horizon (Realistic Depth Day & Night) */}
      <group position={[-24, 0, -24]}>
        {/* Neighboring Modern Glass Plaza Wing with Recessed Ribbon Windows */}
        <mesh position={[0, 3.6, 0]}>
          <boxGeometry args={[16, 7.2, 6]} />
          <meshStandardMaterial color={nightMode ? '#0f1624' : '#cbd5e1'} roughness={0.78} />
        </mesh>
        {[1.8, 3.8, 5.6].map((wy, wIdx) => (
          <mesh key={wIdx} position={[0, wy, 3.04]}>
            <planeGeometry args={[14.8, 1.05]} />
            <meshStandardMaterial
              color={nightMode ? '#14233a' : '#7b99b8'}
              metalness={0.35}
              roughness={0.25}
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
            <meshStandardMaterial color={nightMode ? '#0e2017' : '#264d36'} roughness={0.92} />
          </mesh>
          <mesh position={[0.22, 1.4, 0.45]}>
            <coneGeometry args={[0.58, 2.6, 8]} />
            <meshStandardMaterial color={nightMode ? '#12291c' : '#2e5d41'} roughness={0.92} />
          </mesh>
        </group>
      ))}

      {/* ==================== 10. BALANCED ARCHITECTURAL NIGHT LIGHTING ==================== */}
      {/* Positioned wide and soft to illuminate forecourt without circular specular orbs on glass or pylon */}
      {nightMode && (
        <>
          <pointLight position={[-10.4, 5.1, -4.4]} intensity={4.8} distance={18} color="#ffe3bd" />
          <pointLight position={[5.6, 5.1, -4.4]} intensity={4.4} distance={18} color="#ffe3bd" />
          <pointLight position={[-6.4, 0.65, -4.75]} intensity={2.2} distance={8} color="#dcebff" />
        </>
      )}
    </group>
  );
}
