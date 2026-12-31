import { memo, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { GroundContactShadow } from './GroundContactShadow';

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
  const pair = makeCanvas(1024, 1024);
  if (!pair) return null;
  const [canvas, ctx] = pair;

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
  tex.anisotropy = 8;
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

  const assets = useMemo(() => {
    const trussGeo = new THREE.BoxGeometry(16.2, 0.22, 0.16);
    const trussMat = new THREE.MeshStandardMaterial({ color: '#272d38', metalness: 0.72, roughness: 0.42 });

    const lightGeo = new THREE.BoxGeometry(2.6, 0.06, 0.2);
    const lightMat = new THREE.MeshStandardMaterial({
      color: '#f4f9ff',
      emissive: '#e6f3ff',
      emissiveIntensity: 2.4,
      toneMapped: false,
    });

    const drumGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.9, 16);
    const drumMat = new THREE.MeshStandardMaterial({ metalness: 0.55, roughness: 0.38 });

    const tireGeo = new THREE.TorusGeometry(0.33, 0.125, 12, 24);
    const tireMat = new THREE.MeshStandardMaterial({ color: '#171a20', roughness: 0.88, metalness: 0.04 });

    const rimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.12, 18);
    rimGeo.rotateZ(Math.PI / 2);
    const rimMat = new THREE.MeshStandardMaterial({ color: '#d4dce8', metalness: 0.88, roughness: 0.22 });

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
      trussArgs: [trussGeo, trussMat, 6] as [THREE.BufferGeometry, THREE.Material, number],
      lightArgs: [lightGeo, lightMat, 8] as [THREE.BufferGeometry, THREE.Material, number],
      drumArgs: [drumGeo, drumMat, 7] as [THREE.BufferGeometry, THREE.Material, number],
      tireArgs: [tireGeo, tireMat, 10] as [THREE.BufferGeometry, THREE.Material, number],
      rimArgs: [rimGeo, rimMat, 8] as [THREE.BufferGeometry, THREE.Material, number],
    };
  }, []);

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
    };
  }, [assets]);

  useEffect(() => {
    const colorScratch = new THREE.Color();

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
  }, []);

  return (
    <group name="venue_mechanic_shop" visible={active}>
      {/* Worn Industrial Concrete Floor with Hazard-Striped Work Bay */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.005, 0]} receiveShadow>
        <planeGeometry args={[16.6, 15.0]} />
        <meshStandardMaterial map={floorTex ?? undefined} roughness={0.58} metalness={0.1} />
      </mesh>
      <GroundContactShadow opacity={0.68} />

      {/* Dark Industrial Ceiling + Ductwork */}
      <mesh position={[0, 5.2, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[16.6, 15.0]} />
        <meshStandardMaterial color="#181c24" roughness={0.92} />
      </mesh>
      {/* Overhead Metal Ventilation Duct */}
      <mesh position={[-5.4, 4.6, 0]}>
        <boxGeometry args={[0.75, 0.55, 13.8]} />
        <meshStandardMaterial color="#6b7280" metalness={0.75} roughness={0.35} />
      </mesh>
      <mesh position={[5.4, 4.6, 0]}>
        <boxGeometry args={[0.75, 0.55, 13.8]} />
        <meshStandardMaterial color="#6b7280" metalness={0.75} roughness={0.35} />
      </mesh>

      {/* Perimeter Walls (16.4m x 14.8m -> X: ±8.2, Z: ±7.4) */}
      <mesh position={[0, 2.6, -7.4]}>
        <planeGeometry args={[16.6, 5.2]} />
        <meshStandardMaterial map={wallTex ?? undefined} roughness={0.85} />
      </mesh>
      <mesh position={[-8.2, 2.6, 0]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[15.0, 5.2]} />
        <meshStandardMaterial map={wallTex ?? undefined} roughness={0.85} />
      </mesh>
      <mesh position={[8.2, 2.6, 0]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[15.0, 5.2]} />
        <meshStandardMaterial map={wallTex ?? undefined} roughness={0.85} />
      </mesh>
      <mesh position={[0, 2.6, 7.4]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[16.6, 5.2]} />
        <meshStandardMaterial map={wallTex ?? undefined} roughness={0.85} />
      </mesh>

      {/* Large Industrial Roll-Up Garage Shutter on Front Wall (+Z = +7.34) */}
      <mesh position={[0, 2.0, 7.34]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[5.8, 4.0]} />
        <meshStandardMaterial map={shutterTex ?? undefined} metalness={0.55} roughness={0.45} />
      </mesh>
      {/* Yellow/Black Bumper Bollards Flanking Shutter */}
      {[-3.15, 3.15].map((bx, i) => (
        <mesh key={i} position={[bx, 0.52, 6.9]}>
          <cylinderGeometry args={[0.11, 0.11, 1.04, 12]} />
          <meshStandardMaterial color="#f59e0b" roughness={0.45} metalness={0.3} />
        </mesh>
      ))}

      {/* ==================== 2-POST HYDRAULIC CAR LIFT (X = ±2.25, Z = -0.35) ==================== */}
      <group position={[0, 0, -0.35]}>
        {[-2.25, 2.25].map((lx, idx) => {
          const inward = lx < 0 ? 1 : -1;
          return (
            <group key={idx} position={[lx, 0, 0]}>
              {/* Heavy Steel Baseplate */}
              <mesh position={[0, 0.03, 0]}>
                <boxGeometry args={[0.56, 0.06, 0.62]} />
                <meshStandardMaterial color="#1f242e" metalness={0.75} roughness={0.4} />
              </mesh>
              {/* Main Hydraulic Lift Column (Red) */}
              <mesh position={[0, 1.98, 0]}>
                <boxGeometry args={[0.3, 3.9, 0.32]} />
                <meshStandardMaterial color="#c81e2b" metalness={0.48} roughness={0.32} />
              </mesh>
              {/* Inner Sliding Carriage */}
              <mesh position={[inward * 0.14, 0.55, 0]}>
                <boxGeometry args={[0.16, 0.72, 0.36]} />
                <meshStandardMaterial color="#1e2430" metalness={0.7} roughness={0.38} />
              </mesh>
              {/* Low Swing Lift Arms Framing Car Cleanly (Visible in Wheel Camera!) */}
              <mesh position={[inward * 0.52, 0.13, 0.42]} rotation={[0, inward * -0.58, 0]}>
                <boxGeometry args={[0.92, 0.08, 0.11]} />
                <meshStandardMaterial color="#f59e0b" metalness={0.5} roughness={0.35} />
              </mesh>
              <mesh position={[inward * 0.52, 0.13, -0.42]} rotation={[0, inward * 0.58, 0]}>
                <boxGeometry args={[0.92, 0.08, 0.11]} />
                <meshStandardMaterial color="#f59e0b" metalness={0.5} roughness={0.35} />
              </mesh>
              {/* Rubber Lift Pads */}
              <mesh position={[inward * 0.88, 0.19, 0.68]}>
                <cylinderGeometry args={[0.075, 0.075, 0.04, 12]} />
                <meshStandardMaterial color="#111419" roughness={0.9} />
              </mesh>
              <mesh position={[inward * 0.88, 0.19, -0.68]}>
                <cylinderGeometry args={[0.075, 0.075, 0.04, 12]} />
                <meshStandardMaterial color="#111419" roughness={0.9} />
              </mesh>
            </group>
          );
        })}
        {/* Hydraulic Power Pack & Control Box on Right Column */}
        <mesh position={[2.52, 1.55, 0.15]}>
          <boxGeometry args={[0.26, 0.56, 0.3]} />
          <meshStandardMaterial color="#1e293b" metalness={0.6} roughness={0.4} />
        </mesh>
        <mesh position={[2.52, 1.98, 0.15]}>
          <cylinderGeometry args={[0.1, 0.1, 0.34, 14]} />
          <meshStandardMaterial color="#334155" metalness={0.75} roughness={0.3} />
        </mesh>
        {/* Overhead Steel Crossbar Connecting Both Lift Posts */}
        <mesh position={[0, 3.88, 0]}>
          <boxGeometry args={[4.84, 0.22, 0.28]} />
          <meshStandardMaterial color="#c81e2b" metalness={0.5} roughness={0.34} />
        </mesh>
      </group>

      {/* ==================== PAINT BOOTH FACADE ("BOYA KABİNİ / PAINT BOOTH") ==================== */}
      <group position={[-3.2, 0, -7.08]}>
        {/* Clean White Insulated Booth Panels */}
        <mesh position={[0, 1.85, 0]}>
          <boxGeometry args={[6.4, 3.7, 0.48]} />
          <meshStandardMaterial color="#e6ebf2" roughness={0.36} metalness={0.14} />
        </mesh>
        {/* Blue Accent Perimeter Trim */}
        <mesh position={[0, 3.62, 0.25]}>
          <boxGeometry args={[6.42, 0.16, 0.04]} />
          <meshStandardMaterial color="#0284c7" roughness={0.4} metalness={0.2} />
        </mesh>
        {/* Glowing Interior Booth Windows (Twin Tall Glass Doors + Side Windows) */}
        {[-1.95, -0.58, 0.58, 1.95].map((wx, i) => (
          <mesh key={i} position={[wx, 1.78, 0.26]}>
            <planeGeometry args={[1.04, 1.92]} />
            <meshStandardMaterial
              color="#f0f8ff"
              emissive="#dff0ff"
              emissiveIntensity={1.25}
              roughness={0.12}
              metalness={0.1}
            />
          </mesh>
        ))}
        {/* Ventilation Exhaust Louver Grilles */}
        {[-2.4, 2.4].map((gx, i) => (
          <mesh key={i} position={[gx, 0.46, 0.26]}>
            <boxGeometry args={[0.92, 0.52, 0.04]} />
            <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.38} />
          </mesh>
        ))}
        {/* Illuminated "BOYA KABİNİ / PAINT BOOTH" Sign */}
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
        {/* Amber Neon Tube Under Banner */}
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

      {/* ==================== WORKSHOP EQUIPMENT ==================== */}
      {/* 1. Red Rolling Tool Chests (2 units) */}
      {[
        [5.2, -5.8, 0],
        [-6.6, 2.6, Math.PI / 2],
      ].map(([tx, tz, ry], idx) => (
        <group key={idx} position={[tx, 0, tz]} rotation={[0, ry, 0]}>
          <mesh position={[0, 0.56, 0]}>
            <boxGeometry args={[1.38, 0.96, 0.62]} />
            <meshStandardMaterial color="#b91c1c" metalness={0.5} roughness={0.32} />
          </mesh>
          <mesh position={[0, 1.07, 0]}>
            <boxGeometry args={[1.42, 0.06, 0.66]} />
            <meshStandardMaterial color="#1e2430" metalness={0.65} roughness={0.35} />
          </mesh>
          {/* Chrome drawer pulls */}
          {[0.28, 0.48, 0.68, 0.88].map((dy, di) => (
            <mesh key={di} position={[0, dy, 0.32]}>
              <boxGeometry args={[1.12, 0.03, 0.03]} />
              <meshStandardMaterial color="#e2e8f0" metalness={0.85} roughness={0.2} />
            </mesh>
          ))}
        </group>
      ))}

      {/* 2. Large Blue Industrial Air Compressor (Back-Right) */}
      <group position={[3.2, 0, -6.35]}>
        <mesh position={[0, 0.58, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.36, 0.36, 1.35, 18]} />
          <meshStandardMaterial color="#1d4ed8" metalness={0.52} roughness={0.32} />
        </mesh>
        <mesh position={[0, 1.05, 0]}>
          <boxGeometry args={[0.52, 0.36, 0.4]} />
          <meshStandardMaterial color="#1e293b" metalness={0.72} roughness={0.38} />
        </mesh>
        <mesh position={[-0.45, 0.16, 0]}>
          <boxGeometry args={[0.14, 0.32, 0.42]} />
          <meshStandardMaterial color="#111827" roughness={0.6} />
        </mesh>
        <mesh position={[0.45, 0.16, 0]}>
          <boxGeometry args={[0.14, 0.32, 0.42]} />
          <meshStandardMaterial color="#111827" roughness={0.6} />
        </mesh>
      </group>

      {/* 3. Tire Changer & Wheel Balancer Machine (Left Wall) */}
      <group position={[-7.25, 0, -2.5]}>
        <mesh position={[0, 0.45, 0]}>
          <boxGeometry args={[0.92, 0.9, 0.88]} />
          <meshStandardMaterial color="#2563eb" metalness={0.45} roughness={0.38} />
        </mesh>
        <mesh position={[0, 0.94, 0]}>
          <cylinderGeometry args={[0.38, 0.38, 0.08, 16]} />
          <meshStandardMaterial color="#374151" metalness={0.8} roughness={0.3} />
        </mesh>
        <mesh position={[-0.3, 1.35, 0]}>
          <boxGeometry args={[0.14, 0.95, 0.16]} />
          <meshStandardMaterial color="#1e293b" metalness={0.7} roughness={0.35} />
        </mesh>
      </group>

      {/* 4. Diagnostic Cart + Welding Gas Tank (Right Side) */}
      <group position={[7.1, 0, 1.6]}>
        <mesh position={[0, 0.52, 0]}>
          <boxGeometry args={[0.68, 0.96, 0.56]} />
          <meshStandardMaterial color="#1e293b" metalness={0.55} roughness={0.4} />
        </mesh>
        <mesh position={[-0.2, 1.22, 0]} rotation={[0, -Math.PI / 2, 0]}>
          <planeGeometry args={[0.48, 0.32]} />
          <meshStandardMaterial
            color="#0ea5e9"
            emissive="#38bdf8"
            emissiveIntensity={1.1}
          />
        </mesh>
      </group>
      {/* Green/Yellow Welding Cylinder */}
      <mesh position={[7.45, 0.72, 2.65]}>
        <cylinderGeometry args={[0.13, 0.13, 1.44, 14]} />
        <meshStandardMaterial color="#15803d" metalness={0.45} roughness={0.35} />
      </mesh>

      {/* 5. Low-Profile Floor Jack Resting Beside Lift */}
      <group position={[3.65, 0.08, 1.4]} rotation={[0, -0.4, 0]}>
        <mesh>
          <boxGeometry args={[0.32, 0.12, 0.74]} />
          <meshStandardMaterial color="#dc2626" metalness={0.55} roughness={0.35} />
        </mesh>
        <mesh position={[0, 0.45, 0.58]} rotation={[0.55, 0, 0]}>
          <cylinderGeometry args={[0.02, 0.02, 1.05, 8]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.22} />
        </mesh>
      </group>

      {/* 6. Right-Wall Rim Display Rack Backing */}
      <mesh position={[8.12, 1.9, -0.65]}>
        <boxGeometry args={[0.12, 1.65, 3.4]} />
        <meshStandardMaterial color="#1e2430" metalness={0.5} roughness={0.45} />
      </mesh>

      {/* Instanced Repeating Workshop Structures & Props (stable args + frustumCulled={false}) */}
      <instancedMesh ref={trussesRef} args={assets.trussArgs} frustumCulled={false} />
      <instancedMesh ref={lightsRef} args={assets.lightArgs} frustumCulled={false} />
      <instancedMesh ref={drumsRef} args={assets.drumArgs} frustumCulled={false} />
      <instancedMesh ref={tiresRef} args={assets.tireArgs} frustumCulled={false} />
      <instancedMesh ref={displayRimsRef} args={assets.rimArgs} frustumCulled={false} />
    </group>
  );
});
