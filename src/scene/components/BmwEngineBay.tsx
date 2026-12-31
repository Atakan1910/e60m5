import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { BmwCarSpec } from '../../config/bmwFleet';
import { getCarBrand, getCarPaintById } from '../../config/bmwFleet';
import { liveDriveMotion, useConfiguratorStore } from '../../store/useConfiguratorStore';
import { V10EngineBay } from './V10EngineBay';
import { getPbrProps } from '../pbrTextures';

interface BmwEngineBayProps {
  car: BmwCarSpec;
  hoodOpen: boolean;
  engineRunning: boolean;
  bayScale?: number;
}

function buildValveCoverTexture(title: string, subtitle: string, darkCarbon: boolean): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.scale(0.5, 0.5);

  ctx.fillStyle = darkCarbon ? '#151920' : '#1b2028';
  ctx.fillRect(0, 0, 512, 1024);

  // Brushed metallic ribs
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  for (let x = 28; x < 484; x += 36) {
    ctx.fillRect(x, 40, 6, 944);
  }

  // Iconic BMW M Tri-color diagonal motorsport stripes
  const stripeColors = ['#38a3ff', '#1e3a8a', '#e11d48'];
  stripeColors.forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    const y0 = 130 + i * 34;
    ctx.moveTo(64, y0);
    ctx.lineTo(448, y0 - 24);
    ctx.lineTo(448, y0 - 2);
    ctx.lineTo(64, y0 + 22);
    ctx.closePath();
    ctx.fill();
  });

  // Vertical stamped engine lettering
  ctx.save();
  ctx.translate(256, 590);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#e8eef6';
  ctx.font = '700 62px "Space Grotesk", Arial, sans-serif';
  ctx.fillText(title, 0, -24);
  ctx.fillStyle = '#9aa8bc';
  ctx.font = '600 32px "JetBrains Mono", monospace';
  ctx.fillText(subtitle, 0, 34);
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Multi-architecture BMW M Engine Bay:
 * - E60 M5 (S85 V10) -> renders the dedicated high-detail V10EngineBay
 * - E30 M3 (S14 I4) -> classic 4-ITB inline-4 + M Power striped valve cover
 * - E36/E46 M3 (S50/S54 I6) -> long inline-6 M Power cover + 6 individual throttle runners
 * - F82 M4 / G20 M340i (S55/B58 Turbo I6) -> boomerang carbon strut brace + top chargecooler
 * - E39 M5 / E90 / E92 M3 (S62/S65 NA V8) -> wide 8-ITB sculpted V8 intake plenum
 * - F10 M5 / F90 M5 (S63 Twin-Turbo V8) -> twin top-mounted air-to-water intercoolers + hot-V cover
 */
export function BmwEngineBay({ car, hoodOpen, engineRunning, bayScale = 1 }: BmwEngineBayProps) {
  const paintId = useConfiguratorStore((s) => s.paintId);
  const customPaintHex = useConfiguratorStore((s) => s.customPaintHex);
  const paint = getCarPaintById(car, paintId);
  const strutHex = customPaintHex ?? paint.hex;
  const blockRef = useRef<THREE.Group>(null);

  const plaqueTex = useMemo(() => {
    if (car.engineLayout === 'v10') return null;
    const isDark =
      car.engineLayout === 'i6_tt' ||
      car.engineLayout === 'v8_tt' ||
      car.engineLayout === 'v6_tt' ||
      car.engineLayout === 'rotary';
    const brand = getCarBrand(car);
    const brandTitle =
      brand === 'mercedes'
        ? 'MERCEDES-AMG'
        : brand === 'audi'
          ? 'AUDI SPORT'
          : brand === 'porsche'
            ? 'PORSCHE GT'
            : brand === 'jdm'
              ? 'JDM TURBO'
              : 'BMW M POWER';
    return buildValveCoverTexture(
      brandTitle,
      `${car.engineCode} · ${car.horsepower} HP`,
      isDark,
    );
  }, [car]);

  useEffect(() => {
    return () => {
      plaqueTex?.dispose();
    };
  }, [plaqueTex]);

  useFrame((state, delta) => {
    if (!hoodOpen || !blockRef.current) return;
    const dt = Math.min(delta, 0.05);
    if (engineRunning) {
      const rpm = liveDriveMotion.rpmLive;
      const vib = 0.001 + (rpm / Math.max(1000, car.redlineRpm)) * 0.0022;
      blockRef.current.rotation.z = Math.sin(state.clock.elapsedTime * 68) * vib;
    } else if (Math.abs(blockRef.current.rotation.z) > 1e-4) {
      blockRef.current.rotation.z *= Math.exp(-10 * dt);
    } else if (blockRef.current.rotation.z !== 0) {
      blockRef.current.rotation.z = 0;
    }
  });

  if (car.engineLayout === 'v10') {
    return <V10EngineBay hoodOpen={hoodOpen} engineRunning={engineRunning} />;
  }

  const isInline = car.engineLayout === 'i4' || car.engineLayout === 'i6' || car.engineLayout === 'i6_tt';
  const isTurbo = car.engineLayout === 'i6_tt' || car.engineLayout === 'v8_tt';
  const cylinderCount = car.engineLayout === 'i4' ? 4 : car.engineLayout === 'i6' || car.engineLayout === 'i6_tt' ? 6 : 8;

  return (
    <group position={[0, 0.62 * bayScale, 1.44 * bayScale]} scale={bayScale}>
      {/* Deep Matte Engine Bay Floor & Firewall */}
      <mesh position={[0, -0.2, 0]}>
        <boxGeometry args={[1.22, 0.05, 1.04]} />
        <meshStandardMaterial {...getPbrProps('plastic')} color="#0a0c10" roughness={0.86} metalness={0.02} />
      </mesh>
      <mesh position={[0, 0, -0.51]}>
        <boxGeometry args={[1.24, 0.42, 0.05]} />
        <meshStandardMaterial {...getPbrProps('plastic')} color="#13161d" roughness={0.82} metalness={0.02} />
      </mesh>

      {/* Painted Strut Towers */}
      {[-0.52, 0.52].map((x, idx) => (
        <group key={idx} position={[x, 0.03, -0.04]}>
          <mesh>
            <cylinderGeometry args={[0.1, 0.12, 0.2, 18]} />
            <meshStandardMaterial {...getPbrProps('painted_metal')} color={strutHex} metalness={paint.metalness} roughness={0.3} />
          </mesh>
          <mesh position={[0, 0.105, 0]}>
            <cylinderGeometry args={[0.085, 0.088, 0.016, 18]} />
            <meshStandardMaterial {...getPbrProps('cast_metal')} color="#9aa4b2" metalness={0.85} roughness={0.3} />
          </mesh>
        </group>
      ))}

      {/* Front Radiator Core Slam Panel */}
      <mesh position={[0, 0.02, 0.49]}>
        <boxGeometry args={[0.9, 0.05, 0.09]} />
        <meshStandardMaterial {...getPbrProps('plastic')} color="#141820" roughness={0.62} metalness={0.02} />
      </mesh>

      {/* Strut Tower Brace (Carbon Boomerang on F80/S55, Forged Aluminum Bar on Classics) */}
      {car.id === 'f80-m3' ? (
        <group position={[0, 0.17, -0.05]}>
          <mesh position={[0.25, 0, -0.14]} rotation={[0, -0.45, 0]}>
            <boxGeometry args={[0.56, 0.022, 0.055]} />
            <meshStandardMaterial {...getPbrProps('painted_metal')} color="#1d222b" metalness={0.55} roughness={0.26} />
          </mesh>
          <mesh position={[-0.25, 0, -0.14]} rotation={[0, 0.45, 0]}>
            <boxGeometry args={[0.56, 0.022, 0.055]} />
            <meshStandardMaterial {...getPbrProps('painted_metal')} color="#1d222b" metalness={0.55} roughness={0.26} />
          </mesh>
          <mesh position={[0, 0.004, 0.04]}>
            <boxGeometry args={[0.98, 0.02, 0.04]} />
            <meshStandardMaterial {...getPbrProps('metal')} color="#232833" metalness={0.85} roughness={0.25} />
          </mesh>
        </group>
      ) : (
        <mesh position={[0, 0.16, -0.05]}>
          <boxGeometry args={[1.04, 0.018, 0.04]} />
          <meshStandardMaterial {...getPbrProps('metal')} color="#adb7c6" metalness={0.86} roughness={0.24} />
        </mesh>
      )}

      {/* ==================== ENGINE ARCHITECTURE CORE ==================== */}
      <group ref={blockRef} position={[0, 0, -0.02]}>
        {isInline ? (
          <>
            {/* Slanted BMW Inline-4 / Inline-6 Block (iconic 30° BMW slant!) */}
            <mesh position={[0.04, -0.06, 0]} rotation={[0, 0, -0.22]}>
              <boxGeometry args={[0.3, 0.24, car.engineLayout === 'i4' ? 0.5 : 0.72]} />
              <meshStandardMaterial {...getPbrProps('cast_metal')} color="#6e7785" metalness={0.84} roughness={0.34} />
            </mesh>
            {/* Stamped M Power Valve Cover */}
            <mesh position={[0.09, 0.09, 0]} rotation={[0, 0, -0.22]}>
              <boxGeometry args={[0.24, 0.065, car.engineLayout === 'i4' ? 0.48 : 0.7]} />
              <meshStandardMaterial {...getPbrProps('cast_metal')} color="#1b2028" roughness={0.44} metalness={0.72} />
            </mesh>
            <mesh position={[0.1, 0.125, 0]} rotation={[-Math.PI / 2, 0, -0.02]}>
              <planeGeometry args={[0.22, car.engineLayout === 'i4' ? 0.44 : 0.64]} />
              <meshStandardMaterial
                {...getPbrProps('metal', { includeAlbedo: false, useBumpInsteadOfNormal: true })}
                map={plaqueTex}
                roughness={0.35}
                metalness={0.65}
              />
            </mesh>

            {/* Individual Throttle Body Runners (4 on S14, 6 on S50/S54) or Top Chargecooler on S55/B58 */}
            {isTurbo ? (
              <>
                <mesh position={[-0.14, 0.105, 0.02]}>
                  <boxGeometry args={[0.24, 0.09, 0.44]} />
                  <meshStandardMaterial {...getPbrProps('cast_metal')} color="#272e3a" metalness={0.82} roughness={0.34} />
                </mesh>
                {/* Charge Pipes */}
                {[-0.08, 0.14].map((px, i) => (
                  <mesh key={i} position={[px, 0.06, 0.34]} rotation={[Math.PI / 2, 0, 0]}>
                    <cylinderGeometry args={[0.028, 0.028, 0.28, 12]} />
                    <meshStandardMaterial {...getPbrProps('rubber')} color="#181c24" roughness={0.82} metalness={0.0} />
                  </mesh>
                ))}
              </>
            ) : (
              <>
                <mesh position={[-0.22, 0.07, 0]}>
                  <boxGeometry args={[0.16, 0.11, car.engineLayout === 'i4' ? 0.44 : 0.64]} />
                  <meshStandardMaterial {...getPbrProps('plastic')} color="#191d24" roughness={0.56} metalness={0.02} />
                </mesh>
                {Array.from({ length: cylinderCount }).map((_, idx) => {
                  const span = car.engineLayout === 'i4' ? 0.34 : 0.56;
                  const z = -span / 2 + (idx / Math.max(1, cylinderCount - 1)) * span;
                  return (
                    <mesh key={idx} position={[-0.08, 0.075, z]} rotation={[0, 0, Math.PI / 2]}>
                      <cylinderGeometry args={[0.022, 0.024, 0.18, 12]} />
                      <meshStandardMaterial {...getPbrProps('metal')} color="#9aa4b4" metalness={0.86} roughness={0.26} />
                    </mesh>
                  );
                })}
              </>
            )}
          </>
        ) : (
          <>
            {/* 90° V8 Engine Core (S62 / S65 NA V8 or S63 Twin-Turbo V8) */}
            <mesh position={[0, -0.09, 0]}>
              <boxGeometry args={[0.52, 0.22, 0.64]} />
              <meshStandardMaterial {...getPbrProps('cast_metal')} color="#6b7482" metalness={0.84} roughness={0.34} />
            </mesh>
            {[-1, 1].map((side) => (
              <mesh
                key={side}
                position={[side * 0.27, 0.01, 0]}
                rotation={[0, 0, side * -0.54]}
              >
                <boxGeometry args={[0.18, 0.11, 0.58]} />
                <meshStandardMaterial color="#232833" metalness={0.48} roughness={0.48} />
              </mesh>
            ))}

            {isTurbo ? (
              <>
                {/* S63 Twin-Turbo V8 Central Cover + Dual Air-to-Water Chargecoolers */}
                <mesh position={[0, 0.11, -0.02]}>
                  <boxGeometry args={[0.36, 0.075, 0.56]} />
                  <meshStandardMaterial color="#1a1f28" roughness={0.44} metalness={0.35} />
                </mesh>
                <mesh position={[0, 0.15, -0.02]} rotation={[-Math.PI / 2, 0, 0]}>
                  <planeGeometry args={[0.28, 0.5]} />
                  <meshStandardMaterial map={plaqueTex} roughness={0.42} metalness={0.28} />
                </mesh>
                {[-0.27, 0.27].map((cx, i) => (
                  <mesh key={i} position={[cx, 0.095, 0.08]}>
                    <boxGeometry args={[0.15, 0.085, 0.34]} />
                    <meshStandardMaterial color="#8792a3" metalness={0.76} roughness={0.34} />
                  </mesh>
                ))}
              </>
            ) : (
              <>
                {/* Iconic S62 / S65 8-ITB Wide Sculpted Composite V8 Intake Plenum */}
                <mesh position={[0, 0.105, -0.02]}>
                  <boxGeometry args={[0.46, 0.105, 0.58]} />
                  <meshStandardMaterial color="#171b22" roughness={0.58} metalness={0.24} />
                </mesh>
                <mesh position={[0, 0.16, -0.02]} rotation={[-Math.PI / 2, 0, 0]}>
                  <planeGeometry args={[0.34, 0.5]} />
                  <meshStandardMaterial map={plaqueTex} roughness={0.46} metalness={0.26} />
                </mesh>
                {/* 8 ITB Intake Runners */}
                {[-0.2, -0.07, 0.07, 0.2].map((z, idx) => (
                  <group key={idx}>
                    <mesh position={[-0.22, 0.04, z]} rotation={[0, 0, 0.45]}>
                      <cylinderGeometry args={[0.021, 0.023, 0.12, 10]} />
                      <meshStandardMaterial color="#2a313d" metalness={0.45} roughness={0.45} />
                    </mesh>
                    <mesh position={[0.22, 0.04, z]} rotation={[0, 0, -0.45]}>
                      <cylinderGeometry args={[0.021, 0.023, 0.12, 10]} />
                      <meshStandardMaterial color="#2a313d" metalness={0.45} roughness={0.45} />
                    </mesh>
                  </group>
                ))}
              </>
            )}
          </>
        )}
      </group>

      {/* Coolant Tank & Red (+) Terminal Peripherals */}
      <mesh position={[0.44, 0.01, -0.18]}>
        <cylinderGeometry args={[0.07, 0.065, 0.15, 16]} />
        <meshStandardMaterial color="#181c23" roughness={0.58} />
      </mesh>
      <mesh position={[-0.45, 0.09, -0.2]}>
        <boxGeometry args={[0.05, 0.03, 0.07]} />
        <meshStandardMaterial color="#cf1d2a" roughness={0.42} />
      </mesh>
    </group>
  );
}
