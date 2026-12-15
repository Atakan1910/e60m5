import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getCarById, getCarPaintById, type BmwCarSpec } from '../config/bmwFleet';
import { getWheelById } from '../config/e60Config';
import { useConfiguratorStore } from '../store/useConfiguratorStore';
import { stepEngineRpm, v10Audio } from '../audio/v10EngineAudio';
import { WheelAssembly } from './components/WheelAssembly';
import { BmwEngineBay } from './components/BmwEngineBay';
import { InteriorCabin } from './components/InteriorCabin';
import { BmwRoundel3D } from './components/BorusanSignage3D';

function createHoodShape(): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-0.74, 0);
  s.lineTo(0.74, 0);
  s.lineTo(0.68, 1.42);
  s.quadraticCurveTo(0, 1.54, -0.68, 1.42);
  s.closePath();
  return s;
}

interface HeadlightModuleProps {
  car: BmwCarSpec;
  side: 1 | -1;
  angelEyesOn: boolean;
  angelEyesColor: string;
  headlightsOn: boolean;
  nightMode: boolean;
  signalMaterial: THREE.MeshStandardMaterial;
}

function GenerationHeadlights({
  car,
  side,
  angelEyesOn,
  angelEyesColor,
  headlightsOn,
  nightMode,
  signalMaterial,
}: HeadlightModuleProps) {
  const ringIntensity = angelEyesOn ? (nightMode ? 3.8 : 2.2) : 0;
  const xenonIntensity = headlightsOn ? (nightMode ? 4.4 : 2.1) : 0;
  const xBase = side * 0.62;

  if (car.headlightStyle === 'quad_round') {
    // Iconic E30 M3 Quad Round Sealed-Beam Lamps + Outer Amber Corner Signal
    return (
      <group position={[xBase, 0.72, 2.28]}>
        <mesh position={[0, 0, -0.02]}>
          <boxGeometry args={[0.52, 0.21, 0.08]} />
          <meshStandardMaterial color="#0b0d12" roughness={0.65} />
        </mesh>
        {[-0.125, 0.125].map((dx, i) => (
          <group key={i} position={[dx, 0, 0.025]}>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.088, 0.088, 0.03, 20]} />
              <meshStandardMaterial color="#9aa4b2" metalness={0.88} roughness={0.22} />
            </mesh>
            <mesh position={[0, 0, 0.018]}>
              <circleGeometry args={[0.076, 20]} />
              <meshStandardMaterial
                color="#fff3da"
                emissive="#ffe2b0"
                emissiveIntensity={xenonIntensity * 0.85 + (angelEyesOn ? 0.6 : 0)}
                toneMapped={false}
              />
            </mesh>
            <mesh position={[0, 0, 0.022]}>
              <torusGeometry args={[0.078, 0.008, 10, 24]} />
              <meshStandardMaterial
                color={angelEyesOn ? angelEyesColor : '#2c3038'}
                emissive={angelEyesColor}
                emissiveIntensity={ringIntensity * 0.75}
                toneMapped={false}
              />
            </mesh>
          </group>
        ))}
        {/* E30 Bumper Turn Signal Lamp */}
        <mesh position={[side * 0.16, -0.2, 0.04]} material={signalMaterial}>
          <boxGeometry args={[0.16, 0.042, 0.03]} />
        </mesh>
      </group>
    );
  }

  if (car.headlightStyle === 'l_drl') {
    // Modern G20 M340i / F90 M5 Sharp Twin Angular L-Shape Laserlight DRLs
    return (
      <group position={[xBase, 0.72, 2.27]}>
        <mesh position={[0, 0, -0.02]} rotation={[0, side * 0.12, 0]}>
          <boxGeometry args={[0.52, 0.18, 0.12]} />
          <meshStandardMaterial color="#0b0e14" roughness={0.3} metalness={0.4} />
        </mesh>
        {[-0.11, 0.11].map((dx, i) => (
          <group key={i} position={[dx, 0, 0.048]} rotation={[0, side * 0.12, 0]}>
            {/* Bottom horizontal L-bar */}
            <mesh position={[0, -0.048, 0]}>
              <boxGeometry args={[0.145, 0.018, 0.016]} />
              <meshStandardMaterial
                color={angelEyesOn ? angelEyesColor : '#222830'}
                emissive={angelEyesColor}
                emissiveIntensity={ringIntensity}
                toneMapped={false}
              />
            </mesh>
            {/* Outer vertical wing of L-DRL */}
            <mesh position={[side * 0.064, -0.004, 0]} rotation={[0, 0, side * -0.18]}>
              <boxGeometry args={[0.018, 0.095, 0.016]} />
              <meshStandardMaterial
                color={angelEyesOn ? angelEyesColor : '#222830'}
                emissive={angelEyesColor}
                emissiveIntensity={ringIntensity}
                toneMapped={false}
              />
            </mesh>
            {/* Laserlight LED Projector Core */}
            <mesh position={[0, 0.008, -0.01]}>
              <boxGeometry args={[0.075, 0.048, 0.014]} />
              <meshStandardMaterial
                color="#dbeeff"
                emissive="#e4f2ff"
                emissiveIntensity={xenonIntensity}
                toneMapped={false}
              />
            </mesh>
          </group>
        ))}
        {/* Sharp Upper LED Turn Signal Strip */}
        <mesh position={[side * 0.05, 0.065, 0.052]} rotation={[0, side * 0.12, 0]} material={signalMaterial}>
          <boxGeometry args={[0.38, 0.022, 0.016]} />
        </mesh>
      </group>
    );
  }

  if (car.headlightStyle === 'hex_drl') {
    // Iconic F82 M4 / F10 M5 Flat-Bottom Hexagonal Corona DRLs
    return (
      <group position={[xBase, 0.72, 2.27]}>
        <mesh position={[0, 0, -0.02]} rotation={[0, side * 0.1, 0]}>
          <boxGeometry args={[0.52, 0.2, 0.12]} />
          <meshStandardMaterial color="#0b0e14" roughness={0.32} metalness={0.38} />
        </mesh>
        {[-0.115, 0.115].map((dx, i) => (
          <group key={i} position={[dx, 0, 0.048]} rotation={[0, side * 0.1, 0]}>
            {/* Hexagonal 6-segment Corona Ring */}
            <mesh rotation={[0, 0, Math.PI / 6]}>
              <torusGeometry args={[0.068, 0.011, 8, 6]} />
              <meshStandardMaterial
                color={angelEyesOn ? angelEyesColor : '#252a32'}
                emissive={angelEyesColor}
                emissiveIntensity={ringIntensity}
                toneMapped={false}
              />
            </mesh>
            <mesh position={[0, 0, -0.008]}>
              <circleGeometry args={[0.042, 16]} />
              <meshStandardMaterial
                color="#dceeff"
                emissive="#e6f3ff"
                emissiveIntensity={xenonIntensity}
                toneMapped={false}
              />
            </mesh>
          </group>
        ))}
        <mesh position={[side * 0.08, 0.072, 0.052]} rotation={[0, side * 0.1, 0]} material={signalMaterial}>
          <boxGeometry args={[0.36, 0.024, 0.016]} />
        </mesh>
      </group>
    );
  }

  // E36 Box / E46 Round Angel Eyes / E39 OG Celis / E90-E92-E60 LCI Corona Rings
  const hasEyebrow = car.headlightStyle === 'angel_lci';
  const isE36 = car.headlightStyle === 'e36_box';
  return (
    <group position={[xBase, 0.72, 2.27]}>
      <mesh position={[0, 0, -0.02]} rotation={[0, side * 0.08, 0]}>
        <boxGeometry args={[0.52, 0.21, 0.12]} />
        <meshStandardMaterial color="#0c0f16" roughness={0.3} metalness={0.38} />
      </mesh>
      {[-0.11, 0.11].map((dx, i) => (
        <group key={i} position={[dx, -0.005, 0.048]} rotation={[0, side * 0.08, 0]}>
          <mesh>
            <torusGeometry args={[0.068, 0.01, 10, 24]} />
            <meshStandardMaterial
              color={angelEyesOn ? angelEyesColor : '#252a32'}
              emissive={angelEyesColor}
              emissiveIntensity={isE36 ? ringIntensity * 0.75 : ringIntensity}
              toneMapped={false}
            />
          </mesh>
          <mesh position={[0, 0, -0.008]}>
            <circleGeometry args={[0.044, 16]} />
            <meshStandardMaterial
              color="#dceeff"
              emissive="#e4f2ff"
              emissiveIntensity={xenonIntensity}
              toneMapped={false}
            />
          </mesh>
        </group>
      ))}
      {hasEyebrow && (
        <mesh position={[side * 0.03, 0.078, 0.05]} rotation={[0, side * 0.08, side * 0.06]}>
          <boxGeometry args={[0.42, 0.016, 0.014]} />
          <meshStandardMaterial
            color={angelEyesOn ? '#ff9924' : '#352a1e'}
            emissive="#ff8000"
            emissiveIntensity={angelEyesOn ? (nightMode ? 2.4 : 1.2) : 0}
            toneMapped={false}
          />
        </mesh>
      )}
      {/* Outer Corner Turn Signal Lens */}
      <mesh position={[side * 0.24, 0, 0.025]} rotation={[0, side * 0.35, 0]} material={signalMaterial}>
        <boxGeometry args={[0.085, 0.15, 0.04]} />
      </mesh>
    </group>
  );
}

export function ProceduralBmwModel() {
  const activeCarId = useConfiguratorStore((s) => s.activeCarId);
  const paintId = useConfiguratorStore((s) => s.paintId);
  const wheelId = useConfiguratorStore((s) => s.wheelId);
  const nightMode = useConfiguratorStore((s) => s.nightMode);
  const rideHeightMm = useConfiguratorStore((s) => s.rideHeightMm);
  const angelEyesOn = useConfiguratorStore((s) => s.angelEyesOn);
  const angelEyesColor = useConfiguratorStore((s) => s.angelEyesColor);
  const headlightsOn = useConfiguratorStore((s) => s.headlightsOn);
  const signalMode = useConfiguratorStore((s) => s.signalMode);
  const hoodOpen = useConfiguratorStore((s) => s.hoodOpen);
  const trunkOpen = useConfiguratorStore((s) => s.trunkOpen);
  const doors = useConfiguratorStore((s) => s.doors);
  const engineRunning = useConfiguratorStore((s) => s.engineRunning);
  const toggleHood = useConfiguratorStore((s) => s.toggleHood);
  const toggleTrunk = useConfiguratorStore((s) => s.toggleTrunk);
  const toggleDoor = useConfiguratorStore((s) => s.toggleDoor);

  const car = getCarById(activeCarId);
  const paint = getCarPaintById(car, paintId);
  const wheel = getWheelById(wheelId);
  const isCoupe = car.bodyStyle === 'coupe';

  const sprungRef = useRef<THREE.Group>(null);
  const hoodPivotRef = useRef<THREE.Group>(null);
  const trunkPivotRef = useRef<THREE.Group>(null);
  const flDoorRef = useRef<THREE.Group>(null);
  const frDoorRef = useRef<THREE.Group>(null);
  const rlDoorRef = useRef<THREE.Group>(null);
  const rrDoorRef = useRef<THREE.Group>(null);
  const wheelRefs = useRef<Array<THREE.Group | null>>([null, null, null, null]);

  const rpmRef = useRef(0);
  const rpmSyncTimer = useRef(0);
  const signalClockRef = useRef(0);
  const signalWasActiveRef = useRef(false);

  // Sync Web Audio Engine Profile whenever active car changes
  useEffect(() => {
    v10Audio.setEngineProfile(car.engineLayout, car.redlineRpm, car.id);
  }, [car.engineLayout, car.redlineRpm, car.id]);

  const signalMaterials = useMemo(() => {
    const left = new THREE.MeshStandardMaterial({
      color: '#462c12',
      emissive: '#ff8200',
      emissiveIntensity: 0,
      roughness: 0.22,
      toneMapped: false,
    });
    const right = new THREE.MeshStandardMaterial({
      color: '#462c12',
      emissive: '#ff8200',
      emissiveIntensity: 0,
      roughness: 0.22,
      toneMapped: false,
    });
    return { left, right };
  }, []);

  useEffect(() => {
    return () => {
      signalMaterials.left.dispose();
      signalMaterials.right.dispose();
    };
  }, [signalMaterials]);

  const hoodGeo = useMemo(() => {
    const geo = new THREE.ExtrudeGeometry(createHoodShape(), {
      depth: 0.044,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.02,
      bevelSegments: 2,
    });
    geo.rotateX(Math.PI / 2);
    return geo;
  }, []);

  useEffect(() => {
    return () => {
      hoodGeo.dispose();
    };
  }, [hoodGeo]);

  // Hero Metallic Clearcoat Automotive Paint
  const paintMaterial = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: paint.hex,
        metalness: paint.metalness,
        roughness: paint.roughness,
        clearcoat: paint.clearcoat,
        clearcoatRoughness: paint.clearcoatRoughness,
        envMapIntensity: 1.45,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useEffect(() => {
    paintMaterial.color.set(paint.hex);
    paintMaterial.metalness = paint.metalness;
    paintMaterial.roughness = paint.roughness;
    paintMaterial.clearcoat = paint.clearcoat;
    paintMaterial.clearcoatRoughness = paint.clearcoatRoughness;
    paintMaterial.needsUpdate = true;
  }, [paint, paintMaterial]);

  useEffect(() => {
    return () => {
      paintMaterial.dispose();
    };
  }, [paintMaterial]);

  // Fast Glossy Automotive Tinted Window Glass (120+ FPS friendly)
  const glassMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#0e1726',
        metalness: 0.42,
        roughness: 0.06,
        transparent: true,
        opacity: 0.72,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      glassMaterial.dispose();
    };
  }, [glassMaterial]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const lerpSpeed = 1 - Math.exp(-7.5 * dt);

    if (hoodPivotRef.current) {
      hoodPivotRef.current.rotation.x = THREE.MathUtils.lerp(
        hoodPivotRef.current.rotation.x,
        hoodOpen ? -0.72 : 0,
        lerpSpeed,
      );
    }
    if (trunkPivotRef.current) {
      trunkPivotRef.current.rotation.x = THREE.MathUtils.lerp(
        trunkPivotRef.current.rotation.x,
        trunkOpen ? 0.88 : 0,
        lerpSpeed,
      );
    }
    if (flDoorRef.current) {
      flDoorRef.current.rotation.y = THREE.MathUtils.lerp(
        flDoorRef.current.rotation.y,
        doors.frontLeft ? -0.84 : 0,
        lerpSpeed,
      );
    }
    if (frDoorRef.current) {
      frDoorRef.current.rotation.y = THREE.MathUtils.lerp(
        frDoorRef.current.rotation.y,
        doors.frontRight ? 0.84 : 0,
        lerpSpeed,
      );
    }
    if (rlDoorRef.current) {
      rlDoorRef.current.rotation.y = THREE.MathUtils.lerp(
        rlDoorRef.current.rotation.y,
        !isCoupe && doors.rearLeft ? -0.74 : 0,
        lerpSpeed,
      );
    }
    if (rrDoorRef.current) {
      rrDoorRef.current.rotation.y = THREE.MathUtils.lerp(
        rrDoorRef.current.rotation.y,
        !isCoupe && doors.rearRight ? 0.74 : 0,
        lerpSpeed,
      );
    }

    // RPM & Engine Audio with car-specific redline!
    const isRevving = useConfiguratorStore.getState().revving;
    const nextRpm = stepEngineRpm(rpmRef.current, engineRunning, isRevving, dt, car.redlineRpm);
    rpmRef.current = nextRpm;
    if (engineRunning) {
      v10Audio.update(nextRpm, isRevving);
    }

    rpmSyncTimer.current += dt;
    if (rpmSyncTimer.current >= 0.05) {
      rpmSyncTimer.current = 0;
      const storeRpm = useConfiguratorStore.getState().rpm;
      if (Math.abs(storeRpm - nextRpm) > 12) {
        useConfiguratorStore.getState().setRpm(nextRpm);
      }
    }

    // Air Suspension Lowering + subtle V8/I6/V10 idle vibration
    const targetDropY = rideHeightMm / 1000;
    if (sprungRef.current) {
      let vibY = 0;
      if (engineRunning) {
        vibY = Math.sin(state.clock.elapsedTime * 56) * (0.001 + (nextRpm / car.redlineRpm) * 0.002);
      }
      sprungRef.current.position.y = THREE.MathUtils.lerp(
        sprungRef.current.position.y,
        targetDropY + vibY,
        lerpSpeed,
      );
    }

    // Realistic negative camber tuck on slammed settings
    const dropFactor = Math.max(0, (-rideHeightMm - 25) / 55);
    const targetCamber = dropFactor * 0.055;
    wheelRefs.current.forEach((w, idx) => {
      if (!w) return;
      const isLeft = idx === 0 || idx === 2;
      const targetZ = isLeft ? targetCamber : -targetCamber;
      w.rotation.z = THREE.MathUtils.lerp(w.rotation.z, targetZ, lerpSpeed);
    });

    // Silent Turn Signals
    if (signalMode !== 'off') {
      signalWasActiveRef.current = true;
      signalClockRef.current += dt;
      const blinkOn = Math.floor(signalClockRef.current * 2.6) % 2 === 0;
      const leftOn = (signalMode === 'left' || signalMode === 'hazard') && blinkOn;
      const rightOn = (signalMode === 'right' || signalMode === 'hazard') && blinkOn;

      signalMaterials.left.color.set(leftOn ? '#ff9d1a' : '#462c12');
      signalMaterials.left.emissiveIntensity = leftOn ? 7.5 : 0;
      signalMaterials.right.color.set(rightOn ? '#ff9d1a' : '#462c12');
      signalMaterials.right.emissiveIntensity = rightOn ? 7.5 : 0;
    } else if (signalWasActiveRef.current) {
      signalWasActiveRef.current = false;
      signalClockRef.current = 0;
      signalMaterials.left.color.set('#462c12');
      signalMaterials.left.emissiveIntensity = 0;
      signalMaterials.right.color.set('#462c12');
      signalMaterials.right.emissiveIntensity = 0;
    }
  }, -5);

  const { scaleX, scaleY, scaleZ } = car.proportions;
  const flare = car.fenderFlareBoost;
  const tailGlow = angelEyesOn || headlightsOn ? (nightMode ? 2.8 : 1.3) : 0.15;

  // Grille dimensions tailored per BMW generation (including iconic tall vertical frameless G80 M3 grille!)
  const isG80Grille = car.grilleStyle === 'g80_vertical';
  const grilleW =
    car.grilleStyle === 'classic_narrow'
      ? 0.15
      : isG80Grille
        ? 0.24
        : car.grilleStyle === 'modern_wide'
          ? 0.28
          : 0.24;
  const grilleH =
    car.grilleStyle === 'classic_narrow' ? 0.22 : isG80Grille ? 0.44 : 0.175;
  const grilleY = isG80Grille ? 0.56 : 0.72;
  const grilleGap =
    car.grilleStyle === 'classic_narrow' ? 0.1 : isG80Grille ? 0.135 : 0.17;
  const grilleFrameColor =
    car.grilleStyle === 'modern_wide' || isG80Grille ? '#161b24' : '#d4dce6';

  return (
    <group scale={[scaleX, scaleY, scaleZ]}>
      {/* ==================== UNSPRUNG: 4 GROUNDED WHEELS AT Y=0 ==================== */}
      {(
        [
          { pos: [0.88 + flare * 0.4, 0.365, 1.46] as [number, number, number], side: 'left' as const },
          { pos: [-(0.88 + flare * 0.4), 0.365, 1.46] as [number, number, number], side: 'right' as const },
          { pos: [0.89 + flare * 0.5, 0.365, -1.42] as [number, number, number], side: 'left' as const },
          { pos: [-(0.89 + flare * 0.5), 0.365, -1.42] as [number, number, number], side: 'right' as const },
        ]
      ).map((w, idx) => (
        <group
          key={idx}
          ref={(el) => {
            wheelRefs.current[idx] = el;
          }}
          position={[w.pos[0], 0, w.pos[2]]}
        >
          <WheelAssembly position={[0, w.pos[1], 0]} side={w.side} wheel={wheel} />
        </group>
      ))}

      {/* ==================== SPRUNG CHASSIS (Lowers with Air Suspension!) ==================== */}
      <group ref={sprungRef}>
        {/* Underbody Floor Pan & Rocker Side Skirts */}
        <mesh position={[0, 0.27, 0]}>
          <boxGeometry args={[1.64, 0.14, 4.32]} />
          <meshStandardMaterial color="#0d1016" roughness={0.85} />
        </mesh>
        {[-1, 1].map((side) => (
          <mesh key={side} position={[side * (0.87 + flare * 0.4), 0.3, 0.02]} material={paintMaterial}>
            <boxGeometry args={[0.14, 0.16, 2.25]} />
          </mesh>
        ))}

        {/* Front Muscular Fender Haunches + Authentic BMW M Side Gills */}
        {[-1, 1].map((side) => (
          <group key={side}>
            <mesh position={[side * (0.82 + flare * 0.5), 0.62, 1.54]} material={paintMaterial}>
              <boxGeometry args={[0.26 + flare, 0.52, 1.44]} />
            </mesh>
            {/* M Side Fender Gill Vent & Turn Repeater */}
            <mesh position={[side * (0.955 + flare), 0.66, 1.06]}>
              <boxGeometry args={[0.02, 0.07, 0.2]} />
              <meshStandardMaterial color="#141820" metalness={0.75} roughness={0.3} />
            </mesh>
            <mesh
              position={[side * (0.962 + flare), 0.66, 1.06]}
              material={side > 0 ? signalMaterials.left : signalMaterials.right}
            >
              <boxGeometry args={[0.012, 0.022, 0.12]} />
            </mesh>

            {/* Rear Muscular Quarter Panel Flares (extra-wide E30/E46/F82 box arches!) */}
            <mesh position={[side * (0.83 + flare * 0.6), 0.66, -1.46]} material={paintMaterial}>
              <boxGeometry args={[0.28 + flare * 1.15, 0.56, 1.48]} />
            </mesh>
          </group>
        ))}

        {/* Front M Bumper, Lower Splitter & Honeycombed Air Intakes */}
        <mesh position={[0, 0.46, 2.18]} material={paintMaterial}>
          <boxGeometry args={[1.78 + flare, 0.44, 0.42]} />
        </mesh>
        <mesh position={[0, 0.24, 2.26]}>
          <boxGeometry args={[1.76 + flare, 0.045, 0.26]} />
          <meshStandardMaterial color="#12161f" roughness={0.45} metalness={0.3} />
        </mesh>
        {/* Center & Side Bumper Cooling Intakes */}
        <mesh position={[0, 0.37, 2.395]}>
          <boxGeometry args={[0.78, 0.17, 0.03]} />
          <meshStandardMaterial color="#090b10" roughness={0.85} />
        </mesh>
        {[-0.62, 0.62].map((ix, i) => (
          <mesh key={i} position={[ix, 0.37, 2.385]}>
            <boxGeometry args={[0.32, 0.16, 0.03]} />
            <meshStandardMaterial color="#0b0e14" roughness={0.85} />
          </mesh>
        ))}

        {/* Front Upper Nose Header Panel + Authentic Generation BMW Kidney Grilles */}
        <mesh position={[0, 0.72, 2.22]} material={paintMaterial}>
          <boxGeometry args={[1.76 + flare * 0.6, 0.24, 0.22]} />
        </mesh>
        {[-grilleGap, grilleGap].map((gx, gIdx) => (
          <group key={gIdx} position={[gx, grilleY, isG80Grille ? 2.39 : 2.34]}>
            <mesh>
              <boxGeometry args={[grilleW + 0.032, grilleH + 0.032, 0.03]} />
              <meshStandardMaterial color={grilleFrameColor} metalness={0.86} roughness={0.22} />
            </mesh>
            <mesh position={[0, 0, 0.012]}>
              <boxGeometry args={[grilleW, grilleH, 0.025]} />
              <meshStandardMaterial color="#0a0c11" roughness={0.78} />
            </mesh>
            {isG80Grille
              ? [-0.36, -0.18, 0, 0.18, 0.36].map((sf, sIdx) => (
                  <mesh key={sIdx} position={[0, sf * grilleH, 0.026]}>
                    <boxGeometry args={[grilleW - 0.02, 0.015, 0.014]} />
                    <meshStandardMaterial color="#1f2532" metalness={0.74} roughness={0.28} />
                  </mesh>
                ))
              : [-0.32, -0.1, 0.1, 0.32].map((sf, sIdx) => (
                  <mesh key={sIdx} position={[sf * grilleW, 0, 0.026]}>
                    <boxGeometry args={[0.014, grilleH - 0.02, 0.012]} />
                    <meshStandardMaterial color="#1e2430" metalness={0.7} roughness={0.32} />
                  </mesh>
                ))}
          </group>
        ))}

        {/* Front BMW Roundel Nose Emblem */}
        <BmwRoundel3D
          radius={0.042}
          depth={0.008}
          includeLetters
          nightMode={nightMode}
          position={[0, 0.865, 2.24]}
        />

        {/* Generation-Specific Headlights & Angel Eyes / DRLs */}
        <GenerationHeadlights
          car={car}
          side={1}
          angelEyesOn={angelEyesOn}
          angelEyesColor={angelEyesColor}
          headlightsOn={headlightsOn}
          nightMode={nightMode}
          signalMaterial={signalMaterials.left}
        />
        <GenerationHeadlights
          car={car}
          side={-1}
          angelEyesOn={angelEyesOn}
          angelEyesColor={angelEyesColor}
          headlightsOn={headlightsOn}
          nightMode={nightMode}
          signalMaterial={signalMaterials.right}
        />

        {/* ==================== ARTICULATED HOOD (Clickable + Optional M Powerdome!) ==================== */}
        <group
          ref={hoodPivotRef}
          position={[0, 0.91, 0.78]}
          onClick={(e) => {
            e.stopPropagation();
            toggleHood();
          }}
        >
          <mesh geometry={hoodGeo} material={paintMaterial} />
          {car.hoodPowerdome && (
            <mesh position={[0, 0.028, 0.66]} material={paintMaterial}>
              <boxGeometry args={[0.56, 0.052, 0.88]} />
            </mesh>
          )}
          {/* Hood Vent Grilles on E90/E92/F82 */}
          {car.hoodPowerdome &&
            [-0.36, 0.36].map((vx, i) => (
              <mesh key={i} position={[vx, 0.015, 0.52]}>
                <boxGeometry args={[0.12, 0.016, 0.2]} />
                <meshStandardMaterial color="#141820" roughness={0.6} />
              </mesh>
            ))}
        </group>

        {/* Engine Bay Beneath Open Hood (Matched to Car's Engine Layout!) */}
        {hoodOpen && <BmwEngineBay car={car} hoodOpen={hoodOpen} engineRunning={engineRunning} />}

        {/* ==================== GREENHOUSE, ROOF (Optional Carbon Fiber!) & PILLARS ==================== */}
        {/* Roof Panel */}
        <mesh position={[0, 1.38, -0.22]} material={car.carbonRoof ? undefined : paintMaterial}>
          <boxGeometry args={[1.38, 0.055, isCoupe ? 1.48 : 1.68]} />
          {car.carbonRoof && (
            <meshStandardMaterial color="#161a22" metalness={0.55} roughness={0.22} />
          )}
        </mesh>
        {/* Front Windshield */}
        <mesh position={[0, 1.15, 0.76]} rotation={[-0.95, 0, 0]} material={glassMaterial}>
          <boxGeometry args={[1.38, 0.74, 0.03]} />
        </mesh>
        {/* Rear Backglass (Faster slope on Coupes!) */}
        <mesh
          position={[0, 1.16, isCoupe ? -1.18 : -1.24]}
          rotation={[isCoupe ? 1.08 : 0.98, 0, 0]}
          material={glassMaterial}
        >
          <boxGeometry args={[1.36, isCoupe ? 0.78 : 0.68, 0.03]} />
        </mesh>
        {/* A-Pillars & C-Pillars */}
        {[-1, 1].map((side) => (
          <group key={side}>
            <mesh position={[side * 0.69, 1.14, 0.72]} rotation={[-0.95, 0, side * 0.14]} material={paintMaterial}>
              <boxGeometry args={[0.075, 0.74, 0.08]} />
            </mesh>
            <mesh
              position={[side * 0.69, 1.15, isCoupe ? -1.12 : -1.2]}
              rotation={[isCoupe ? 1.06 : 0.96, 0, side * -0.14]}
              material={paintMaterial}
            >
              <boxGeometry args={[0.1, isCoupe ? 0.76 : 0.68, 0.12]} />
            </mesh>
            {/* Fixed Rear Quarter Window on 2-Door Coupes */}
            {isCoupe && (
              <mesh position={[side * 0.77, 1.12, -0.78]} rotation={[0, 0, side * -0.16]} material={glassMaterial}>
                <boxGeometry args={[0.025, 0.42, 0.68]} />
              </mesh>
            )}
          </group>
        ))}

        {/* ==================== ARTICULATED DOORS (2 Wide Coupe Doors OR 4 Sedan Doors!) ==================== */}
        {/* Front Left Door */}
        <group
          ref={flDoorRef}
          position={[0.88 + flare * 0.3, 0.66, 0.86]}
          onClick={(e) => {
            e.stopPropagation();
            toggleDoor('frontLeft');
          }}
        >
          <mesh position={[0, 0, isCoupe ? -0.62 : -0.49]} material={paintMaterial}>
            <boxGeometry args={[0.09, 0.56, isCoupe ? 1.24 : 0.98]} />
          </mesh>
          <mesh position={[-0.08, 0.44, isCoupe ? -0.62 : -0.49]} rotation={[0, 0, -0.18]} material={glassMaterial}>
            <boxGeometry args={[0.024, 0.44, isCoupe ? 1.16 : 0.92]} />
          </mesh>
          {/* Door Handle & Aerodynamic M Wing Mirror */}
          <mesh position={[0.052, 0.14, isCoupe ? -0.96 : -0.76]} material={paintMaterial}>
            <boxGeometry args={[0.03, 0.036, 0.15]} />
          </mesh>
          <mesh position={[0.14, 0.29, -0.14]} material={paintMaterial}>
            <boxGeometry args={[0.18, 0.1, 0.12]} />
          </mesh>
        </group>

        {/* Front Right Door */}
        <group
          ref={frDoorRef}
          position={[-(0.88 + flare * 0.3), 0.66, 0.86]}
          onClick={(e) => {
            e.stopPropagation();
            toggleDoor('frontRight');
          }}
        >
          <mesh position={[0, 0, isCoupe ? -0.62 : -0.49]} material={paintMaterial}>
            <boxGeometry args={[0.09, 0.56, isCoupe ? 1.24 : 0.98]} />
          </mesh>
          <mesh position={[0.08, 0.44, isCoupe ? -0.62 : -0.49]} rotation={[0, 0, 0.18]} material={glassMaterial}>
            <boxGeometry args={[0.024, 0.44, isCoupe ? 1.16 : 0.92]} />
          </mesh>
          <mesh position={[-0.052, 0.14, isCoupe ? -0.96 : -0.76]} material={paintMaterial}>
            <boxGeometry args={[0.03, 0.036, 0.15]} />
          </mesh>
          <mesh position={[-0.14, 0.29, -0.14]} material={paintMaterial}>
            <boxGeometry args={[0.18, 0.1, 0.12]} />
          </mesh>
        </group>

        {/* Rear Doors (Sedans ONLY: E90, G20, E39, E60, F10, F90) */}
        {!isCoupe && (
          <>
            <group
              ref={rlDoorRef}
              position={[0.88 + flare * 0.3, 0.66, -0.14]}
              onClick={(e) => {
                e.stopPropagation();
                toggleDoor('rearLeft');
              }}
            >
              <mesh position={[0, 0, -0.46]} material={paintMaterial}>
                <boxGeometry args={[0.09, 0.56, 0.92]} />
              </mesh>
              <mesh position={[-0.08, 0.44, -0.44]} rotation={[0, 0, -0.18]} material={glassMaterial}>
                <boxGeometry args={[0.024, 0.44, 0.84]} />
              </mesh>
              <mesh position={[0.052, 0.14, -0.72]} material={paintMaterial}>
                <boxGeometry args={[0.03, 0.036, 0.15]} />
              </mesh>
            </group>
            <group
              ref={rrDoorRef}
              position={[-(0.88 + flare * 0.3), 0.66, -0.14]}
              onClick={(e) => {
                e.stopPropagation();
                toggleDoor('rearRight');
              }}
            >
              <mesh position={[0, 0, -0.46]} material={paintMaterial}>
                <boxGeometry args={[0.09, 0.56, 0.92]} />
              </mesh>
              <mesh position={[0.08, 0.44, -0.44]} rotation={[0, 0, 0.18]} material={glassMaterial}>
                <boxGeometry args={[0.024, 0.44, 0.84]} />
              </mesh>
              <mesh position={[-0.052, 0.14, -0.72]} material={paintMaterial}>
                <boxGeometry args={[0.03, 0.036, 0.15]} />
              </mesh>
            </group>
          </>
        )}

        {/* ==================== ARTICULATED TRUNK + MODEL-SPECIFIC REAR WING ==================== */}
        <group
          ref={trunkPivotRef}
          position={[0, 0.95, -1.48]}
          onClick={(e) => {
            e.stopPropagation();
            toggleTrunk();
          }}
        >
          <mesh position={[0, -0.02, -0.38]} material={paintMaterial}>
            <boxGeometry args={[1.46, 0.075, 0.78]} />
          </mesh>
          {/* Rear Trunk Lip / DTM Tall Wing / GT Wing / Ducktail */}
          {car.rearWingStyle === 'dtm_tall' && (
            <group position={[0, 0.16, -0.7]}>
              <mesh position={[0, 0.09, 0]} material={paintMaterial}>
                <boxGeometry args={[1.52, 0.045, 0.24]} />
              </mesh>
              {[-0.64, 0.64].map((wx, i) => (
                <mesh key={i} position={[wx, -0.04, 0]} material={paintMaterial}>
                  <boxGeometry args={[0.06, 0.24, 0.22]} />
                </mesh>
              ))}
            </group>
          )}
          {car.rearWingStyle === 'gt_mid' && (
            <group position={[0, 0.11, -0.7]}>
              <mesh position={[0, 0.05, 0]} material={paintMaterial}>
                <boxGeometry args={[1.44, 0.04, 0.2]} />
              </mesh>
              {[-0.56, 0.56].map((wx, i) => (
                <mesh key={i} position={[wx, -0.02, 0]} material={paintMaterial}>
                  <boxGeometry args={[0.055, 0.15, 0.18]} />
                </mesh>
              ))}
            </group>
          )}
          {car.rearWingStyle === 'ducktail' && (
            <mesh position={[0, 0.05, -0.74]} rotation={[0.38, 0, 0]}>
              <boxGeometry args={[1.38, 0.055, 0.11]} />
              <meshStandardMaterial color="#181c24" metalness={0.55} roughness={0.25} />
            </mesh>
          )}
          {car.rearWingStyle === 'lip' && (
            <mesh position={[0, 0.032, -0.75]} material={paintMaterial}>
              <boxGeometry args={[1.34, 0.034, 0.075]} />
            </mesh>
          )}
        </group>

        {/* Recessed Carpeted Trunk Cavity */}
        {trunkOpen && (
          <mesh position={[0, 0.62, -1.86]}>
            <boxGeometry args={[1.0, 0.04, 0.58]} />
            <meshStandardMaterial color="#11141a" roughness={0.96} />
          </mesh>
        )}

        {/* ==================== REAR BUMPER, TAILLIGHTS, DIFFUSER & M EXHAUSTS ==================== */}
        <mesh position={[0, 0.52, -2.18]} material={paintMaterial}>
          <boxGeometry args={[1.78 + flare, 0.54, 0.36]} />
        </mesh>
        {/* Rear Diffuser */}
        <mesh position={[0, 0.3, -2.35]}>
          <boxGeometry args={[1.44, 0.14, 0.08]} />
          <meshStandardMaterial color="#141820" roughness={0.62} metalness={0.28} />
        </mesh>
        {/* Tail Lights (Red LED Bars + Rear Turn Signals) */}
        {[-1, 1].map((side) => (
          <group key={side} position={[side * 0.62, 0.78, -2.355]}>
            <mesh>
              <boxGeometry args={[0.48, 0.17, 0.04]} />
              <meshStandardMaterial
                color="#7c0a16"
                emissive="#ff1424"
                emissiveIntensity={tailGlow}
                toneMapped={false}
              />
            </mesh>
            <mesh
              position={[side * 0.08, 0.055, -0.012]}
              material={side > 0 ? signalMaterials.left : signalMaterials.right}
            >
              <boxGeometry args={[0.26, 0.032, 0.03]} />
            </mesh>
          </group>
        ))}

        {/* Exhaust Tips: Twin-Left on E30/E36 M3 vs Signature Quad M Pipes on E46-F90 */}
        {(car.exhaustStyle === 'twin_left' ? [0.42, 0.52] : [-0.52, -0.4, 0.4, 0.52]).map((ex, i) => (
          <mesh key={i} position={[ex, 0.29, -2.39]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.04, 0.04, 0.12, 14]} />
            <meshStandardMaterial color="#cfd7e3" metalness={0.92} roughness={0.18} />
          </mesh>
        ))}

        {/* Cabin Interior (4 Seats, Dashboard, Gauges & Console) */}
        <InteriorCabin nightMode={nightMode} engineRunning={engineRunning} />

        {/* Real Xenon Headlight Spotlights When Low Beams Are ON */}
        {headlightsOn && (
          <>
            <spotLight
              position={[0.64, 0.72, 2.28]}
              angle={0.48}
              penumbra={0.5}
              intensity={13}
              distance={16}
              color="#e8f3ff"
            />
            <spotLight
              position={[-0.64, 0.72, 2.28]}
              angle={0.48}
              penumbra={0.5}
              intensity={13}
              distance={16}
              color="#e8f3ff"
            />
          </>
        )}
      </group>
    </group>
  );
}
