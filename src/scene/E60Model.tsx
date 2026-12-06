import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getPaintById, getWheelById } from '../config/e60Config';
import { useConfiguratorStore } from '../store/useConfiguratorStore';
import { stepEngineRpm, v10Audio } from '../audio/v10EngineAudio';
import { WheelAssembly } from './components/WheelAssembly';
import { V10EngineBay } from './components/V10EngineBay';
import { InteriorCabin } from './components/InteriorCabin';

function createHoodShape(): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-0.74, 0);
  s.lineTo(0.74, 0);
  s.lineTo(0.68, 1.44);
  s.quadraticCurveTo(0, 1.56, -0.68, 1.44);
  s.closePath();
  return s;
}

export function E60Model() {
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
  const revving = useConfiguratorStore((s) => s.revving);
  const toggleHood = useConfiguratorStore((s) => s.toggleHood);
  const toggleTrunk = useConfiguratorStore((s) => s.toggleTrunk);
  const toggleDoor = useConfiguratorStore((s) => s.toggleDoor);

  const paint = getPaintById(paintId);
  const wheel = getWheelById(wheelId);

  const chassisRef = useRef<THREE.Group>(null);
  const hoodPivotRef = useRef<THREE.Group>(null);
  const trunkPivotRef = useRef<THREE.Group>(null);
  const flDoorRef = useRef<THREE.Group>(null);
  const frDoorRef = useRef<THREE.Group>(null);
  const rlDoorRef = useRef<THREE.Group>(null);
  const rrDoorRef = useRef<THREE.Group>(null);

  const rpmRef = useRef(0);
  const rpmSyncTimer = useRef(0);
  const signalClockRef = useRef(0);
  const lastSignalPhaseRef = useRef(false);

  // Shared hardware-synced turn signal materials (front eyebrows + side gills + rear stoplights)
  const signalMaterials = useMemo(() => {
    const left = new THREE.MeshStandardMaterial({
      color: '#ff9922',
      emissive: '#ff8800',
      emissiveIntensity: 0.75,
      toneMapped: false,
    });
    const right = new THREE.MeshStandardMaterial({
      color: '#ff9922',
      emissive: '#ff8800',
      emissiveIntensity: 0.75,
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
      depth: 0.048,
      bevelEnabled: true,
      bevelThickness: 0.024,
      bevelSize: 0.024,
      bevelSegments: 3,
    });
    geo.rotateX(Math.PI / 2);
    return geo;
  }, []);

  useEffect(() => {
    return () => {
      hoodGeo.dispose();
    };
  }, [hoodGeo]);

  // Clearcoat Metallic Automotive Paint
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

  const glassMaterial = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#0c121b',
        metalness: 0.1,
        roughness: 0.05,
        transmission: 0.58,
        transparent: true,
        opacity: 0.78,
        ior: 1.5,
        clearcoat: 1,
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

    // 1. Articulated Hood, Trunk, and 4 Outward-Swinging Doors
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
        trunkOpen ? 0.92 : 0,
        lerpSpeed,
      );
    }

    // Left doors (+X side) swing outward with NEGATIVE Y rotation
    if (flDoorRef.current) {
      flDoorRef.current.rotation.y = THREE.MathUtils.lerp(
        flDoorRef.current.rotation.y,
        doors.frontLeft ? -1.05 : 0,
        lerpSpeed,
      );
    }
    if (rlDoorRef.current) {
      rlDoorRef.current.rotation.y = THREE.MathUtils.lerp(
        rlDoorRef.current.rotation.y,
        doors.rearLeft ? -0.95 : 0,
        lerpSpeed,
      );
    }
    // Right doors (-X side) swing outward with POSITIVE Y rotation
    if (frDoorRef.current) {
      frDoorRef.current.rotation.y = THREE.MathUtils.lerp(
        frDoorRef.current.rotation.y,
        doors.frontRight ? 1.05 : 0,
        lerpSpeed,
      );
    }
    if (rrDoorRef.current) {
      rrDoorRef.current.rotation.y = THREE.MathUtils.lerp(
        rrDoorRef.current.rotation.y,
        doors.rearRight ? 0.95 : 0,
        lerpSpeed,
      );
    }

    // 2. Engine RPM physics, audio synthesis & subtle chassis vibration
    const nextRpm = stepEngineRpm(rpmRef.current, engineRunning, revving, dt);
    rpmRef.current = nextRpm;
    if (engineRunning) {
      v10Audio.update(nextRpm, revving);
    }

    rpmSyncTimer.current += dt;
    if (rpmSyncTimer.current >= 0.05) {
      rpmSyncTimer.current = 0;
      const storeRpm = useConfiguratorStore.getState().rpm;
      if (Math.abs(storeRpm - nextRpm) > 12) {
        useConfiguratorStore.getState().setRpm(nextRpm);
      }
    }

    if (chassisRef.current) {
      const targetDropY = rideHeightMm / 1000;
      if (engineRunning) {
        const t = state.clock.elapsedTime;
        const intensity = 0.0012 + (nextRpm / 8250) * 0.0024;
        chassisRef.current.position.y = THREE.MathUtils.lerp(
          chassisRef.current.position.y,
          targetDropY + Math.sin(t * 58) * intensity,
          lerpSpeed,
        );
        chassisRef.current.rotation.z = Math.sin(t * 36) * intensity * 0.8;
      } else {
        chassisRef.current.position.y = THREE.MathUtils.lerp(
          chassisRef.current.position.y,
          targetDropY,
          lerpSpeed,
        );
        chassisRef.current.rotation.z = THREE.MathUtils.lerp(chassisRef.current.rotation.z, 0, lerpSpeed);
      }
    }

    // 3. Synchronized Turn Signals (1.3 Hz, silent)
    if (signalMode !== 'off') {
      signalClockRef.current += dt;
      const blinkOn = Math.floor(signalClockRef.current * 2.6) % 2 === 0;
      lastSignalPhaseRef.current = blinkOn;

      const leftActive = (signalMode === 'left' || signalMode === 'hazard') && blinkOn;
      const rightActive = (signalMode === 'right' || signalMode === 'hazard') && blinkOn;

      signalMaterials.left.emissiveIntensity = leftActive ? 5.2 : angelEyesOn ? 0.65 : 0.05;
      signalMaterials.right.emissiveIntensity = rightActive ? 5.2 : angelEyesOn ? 0.65 : 0.05;
    } else {
      signalClockRef.current = 0;
      lastSignalPhaseRef.current = false;
      const eyebrowRest = angelEyesOn ? 0.75 : 0.05;
      signalMaterials.left.emissiveIntensity = eyebrowRest;
      signalMaterials.right.emissiveIntensity = eyebrowRest;
    }
  });

  const angelIntensity = angelEyesOn ? (nightMode ? 4.4 : 2.6) : 0;
  const tailIntensity = angelEyesOn || headlightsOn ? (nightMode ? 3.2 : 1.6) : 0.25;

  return (
    <group>
      {/* Sprung Chassis Group */}
      <group ref={chassisRef}>
        {/* ==================== STRUCTURAL CHASSIS WITH OPEN BAYS ==================== */}
        {/* Underbody Floor Pan */}
        <mesh position={[0, 0.27, 0]} receiveShadow>
          <boxGeometry args={[1.76, 0.09, 4.62]} />
          <meshStandardMaterial color="#0b0d11" roughness={0.85} metalness={0.2} />
        </mesh>

        {/* Left & Right Rocker Panels (Side Skirts below doors) */}
        {[1, -1].map((dir) => (
          <mesh
            key={dir}
            position={[dir * 0.89, 0.34, -0.14]}
            material={paintMaterial}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[0.12, 0.14, 1.98]} />
          </mesh>
        ))}

        {/* Front Left & Right Fenders (Framing the OPEN V10 Engine Bay!) */}
        {[1, -1].map((dir) => (
          <group key={dir}>
            {/* Upper Fender Arch Shoulder */}
            <mesh
              position={[dir * 0.83, 0.78, 1.56]}
              material={paintMaterial}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[0.24, 0.34, 1.52]} />
            </mesh>
            {/* Front Corner Nose Extension */}
            <mesh
              position={[dir * 0.82, 0.52, 2.08]}
              material={paintMaterial}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[0.24, 0.36, 0.52]} />
            </mesh>
            {/* Rear Side of Front Wheel Arch */}
            <mesh
              position={[dir * 0.83, 0.52, 0.94]}
              material={paintMaterial}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[0.24, 0.36, 0.36]} />
            </mesh>
          </group>
        ))}

        {/* Front Bumper Fascia (Below Headlights & Kidney Grilles) */}
        <mesh position={[0, 0.48, 2.34]} material={paintMaterial} castShadow receiveShadow>
          <boxGeometry args={[1.84, 0.36, 0.26]} />
        </mesh>
        {/* Front Upper Nose Bridge (Between Headlights) */}
        <mesh position={[0, 0.74, 2.36]} material={paintMaterial} castShadow receiveShadow>
          <boxGeometry args={[0.92, 0.22, 0.2]} />
        </mesh>

        {/* Firewall / Cowl Base (Separates V10 Engine Bay from Cabin) */}
        <mesh position={[0, 0.68, 0.78]} material={paintMaterial} castShadow>
          <boxGeometry args={[1.72, 0.64, 0.14]} />
        </mesh>

        {/* Rear Quarter Panels (Framing the OPEN Trunk Bay!) */}
        {[1, -1].map((dir) => (
          <group key={dir}>
            <mesh
              position={[dir * 0.83, 0.76, -1.72]}
              material={paintMaterial}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[0.24, 0.44, 1.24]} />
            </mesh>
            <mesh
              position={[dir * 0.83, 0.46, -2.08]}
              material={paintMaterial}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[0.24, 0.32, 0.52]} />
            </mesh>
          </group>
        ))}

        {/* Rear Bumper & Rear Valance */}
        <mesh position={[0, 0.56, -2.32]} material={paintMaterial} castShadow receiveShadow>
          <boxGeometry args={[1.84, 0.46, 0.24]} />
        </mesh>

        {/* Rear Bulkhead Behind Back Seat */}
        <mesh position={[0, 0.74, -1.44]}>
          <boxGeometry args={[1.54, 0.58, 0.12]} />
          <meshStandardMaterial color="#14171d" roughness={0.85} />
        </mesh>

        {/* ==================== GREENHOUSE: ROOF & PILLARS (OPEN FOR DOORS) ==================== */}
        {/* Roof Panel */}
        <mesh position={[0, 1.44, -0.3]} material={paintMaterial} castShadow receiveShadow>
          <boxGeometry args={[1.38, 0.065, 1.42]} />
        </mesh>
        {/* Roof Side Rails */}
        {[1, -1].map((dir) => (
          <mesh
            key={dir}
            position={[dir * 0.7, 1.42, -0.3]}
            material={paintMaterial}
            castShadow
          >
            <boxGeometry args={[0.08, 0.07, 1.44]} />
          </mesh>
        ))}

        {/* A-Pillars (Front Windshield Posts) */}
        {[1, -1].map((dir) => (
          <mesh
            key={dir}
            position={[dir * 0.73, 1.21, 0.58]}
            rotation={[-0.78, 0, dir * -0.15]}
            material={paintMaterial}
            castShadow
          >
            <boxGeometry args={[0.075, 0.64, 0.085]} />
          </mesh>
        ))}

        {/* B-Pillars (Center Gloss-Black Dividers between Front & Rear Doors) */}
        {[1, -1].map((dir) => (
          <mesh key={dir} position={[dir * 0.82, 1.02, -0.22]} rotation={[0, 0, dir * -0.14]}>
            <boxGeometry args={[0.065, 0.84, 0.08]} />
            <meshStandardMaterial color="#101319" metalness={0.5} roughness={0.22} />
          </mesh>
        ))}

        {/* C-Pillars (Hofmeister Kink Rear Pillars) */}
        {[1, -1].map((dir) => (
          <mesh
            key={dir}
            position={[dir * 0.75, 1.21, -1.2]}
            rotation={[0.76, 0, dir * -0.14]}
            material={paintMaterial}
            castShadow
          >
            <boxGeometry args={[0.095, 0.62, 0.22]} />
          </mesh>
        ))}

        {/* Windshield (Front) */}
        <mesh position={[0, 1.22, 0.6]} rotation={[-0.86, 0, 0]} material={glassMaterial}>
          <planeGeometry args={[1.36, 0.68]} />
        </mesh>

        {/* Rear Window */}
        <mesh position={[0, 1.22, -1.2]} rotation={[0.84, 0, 0]} material={glassMaterial}>
          <planeGeometry args={[1.34, 0.66]} />
        </mesh>

        {/* Shark-Fin Roof Antenna */}
        <mesh position={[0, 1.51, -0.82]} rotation={[0.25, 0, 0]} material={paintMaterial} castShadow>
          <coneGeometry args={[0.045, 0.14, 4]} />
        </mesh>

        {/* Wheel Arch Cutout Wells */}
        {[
          [0.82, 0.39, 1.44],
          [-0.82, 0.39, 1.44],
          [0.82, 0.39, -1.45],
          [-0.82, 0.39, -1.45],
        ].map((pos, idx) => (
          <mesh key={idx} position={pos as [number, number, number]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.415, 0.415, 0.3, 28]} />
            <meshStandardMaterial color="#090b0e" roughness={0.92} />
          </mesh>
        ))}

        {/* M5 Front Fender Side Gills + Integrated Side Turn Signal */}
        {[1, -1].map((dir) => (
          <group key={dir} position={[dir * 0.955, 0.74, 0.96]}>
            <mesh>
              <boxGeometry args={[0.025, 0.075, 0.24]} />
              <meshStandardMaterial color="#12151a" metalness={0.4} roughness={0.6} />
            </mesh>
            <mesh position={[dir * 0.012, 0.005, 0]}>
              <boxGeometry args={[0.014, 0.014, 0.23]} />
              <meshStandardMaterial color="#cfd5df" metalness={0.95} roughness={0.14} />
            </mesh>
            {/* Side Signal Indicator */}
            <mesh
              position={[dir * 0.014, -0.02, -0.06]}
              material={dir > 0 ? signalMaterials.left : signalMaterials.right}
            >
              <boxGeometry args={[0.012, 0.018, 0.065]} />
            </mesh>
          </group>
        ))}

        {/* ==================== FRONT END (E60 M5) ==================== */}
        <group position={[0, 0, 2.45]}>
          {/* Twin Iconic Kidney Grilles (Chrome Surround + Black Vertical Slats) */}
          {[-0.22, 0.22].map((x, idx) => (
            <group key={idx} position={[x, 0.72, 0.015]}>
              <mesh>
                <boxGeometry args={[0.36, 0.2, 0.04]} />
                <meshStandardMaterial color="#d4dbe5" metalness={0.95} roughness={0.14} />
              </mesh>
              <mesh position={[0, 0, 0.008]}>
                <boxGeometry args={[0.31, 0.155, 0.035]} />
                <meshStandardMaterial color="#0b0d11" roughness={0.75} />
              </mesh>
              {[-0.11, -0.066, -0.022, 0.022, 0.066, 0.11].map((sx, sIdx) => (
                <mesh key={sIdx} position={[sx, 0, 0.02]}>
                  <boxGeometry args={[0.012, 0.15, 0.016]} />
                  <meshStandardMaterial color="#1f242d" metalness={0.75} roughness={0.25} />
                </mesh>
              ))}
            </group>
          ))}

          {/* Aggressive M5 Lower Air Dam & Side Brake Ducts */}
          <mesh position={[0, 0.43, 0.01]}>
            <boxGeometry args={[1.05, 0.21, 0.06]} />
            <meshStandardMaterial color="#0d1015" roughness={0.8} metalness={0.2} />
          </mesh>
          {[-0.68, 0.68].map((x, idx) => (
            <mesh key={idx} position={[x, 0.44, -0.01]} rotation={[0, x > 0 ? 0.25 : -0.25, 0]}>
              <boxGeometry args={[0.34, 0.19, 0.06]} />
              <meshStandardMaterial color="#0c0e13" roughness={0.82} />
            </mesh>
          ))}

          {/* Swept-back E60 Eagle-Eye Headlights + Angel Eyes + LED Eyebrow */}
          {[1, -1].map((dir) => (
            <group
              key={dir}
              position={[dir * 0.66, 0.74, -0.06]}
              rotation={[0, dir * 0.22, dir * -0.04]}
            >
              <mesh>
                <boxGeometry args={[0.42, 0.17, 0.18]} />
                <meshStandardMaterial color="#0b0d12" roughness={0.35} metalness={0.6} />
              </mesh>

              {/* Outer & Inner Angel Eyes Halo Rings (4 rings total) */}
              {[-0.085, 0.085].map((rx, rIdx) => (
                <group key={rIdx} position={[rx, -0.01, 0.095]}>
                  <mesh>
                    <torusGeometry args={[0.056, 0.0085, 14, 36]} />
                    <meshStandardMaterial
                      color={angelEyesOn ? angelEyesColor : '#3a414c'}
                      emissive={angelEyesColor}
                      emissiveIntensity={angelIntensity}
                      toneMapped={false}
                    />
                  </mesh>
                  <mesh position={[0, 0, -0.012]}>
                    <circleGeometry args={[0.036, 20]} />
                    <meshStandardMaterial
                      color={headlightsOn ? '#f2f8ff' : '#1b2230'}
                      emissive="#dceeff"
                      emissiveIntensity={headlightsOn ? 4.5 : 0.05}
                      toneMapped={false}
                    />
                  </mesh>
                </group>
              ))}

              {/* Signature E60 Amber LED Eyebrow (Flashes with Turn Signals!) */}
              <mesh
                position={[dir * 0.04, 0.066, 0.092]}
                rotation={[0, 0, dir * 0.08]}
                material={dir > 0 ? signalMaterials.left : signalMaterials.right}
              >
                <boxGeometry args={[0.33, 0.02, 0.016]} />
              </mesh>

              {/* Clear Polycarbonate Headlight Lens Cover */}
              <mesh position={[0, 0, 0.102]}>
                <boxGeometry args={[0.43, 0.175, 0.012]} />
                <meshPhysicalMaterial
                  color="#eef5ff"
                  transmission={0.92}
                  transparent
                  opacity={0.35}
                  roughness={0.05}
                  ior={1.45}
                />
              </mesh>
            </group>
          ))}

          {/* Headlight Real Spotlights when High/Low Beams On */}
          {headlightsOn && (
            <>
              <spotLight
                position={[0.64, 0.72, 0.08]}
                angle={0.48}
                penumbra={0.5}
                intensity={14}
                distance={16}
                color="#e8f3ff"
              />
              <spotLight
                position={[-0.64, 0.72, 0.08]}
                angle={0.48}
                penumbra={0.5}
                intensity={14}
                distance={16}
                color="#e8f3ff"
              />
            </>
          )}
        </group>

        {/* ==================== REAR END (E60 M5) ==================== */}
        <group position={[0, 0, -2.44]}>
          {/* Wide E60 LED Tail Lights */}
          {[1, -1].map((dir) => (
            <group key={dir} position={[dir * 0.64, 0.81, 0.03]} rotation={[0, dir * -0.18, 0]}>
              <mesh>
                <boxGeometry args={[0.46, 0.17, 0.08]} />
                <meshStandardMaterial color="#3b080e" roughness={0.25} metalness={0.3} />
              </mesh>
              {[-0.035, 0.0, 0.035].map((ly, lIdx) => (
                <mesh key={lIdx} position={[0, ly, -0.044]}>
                  <boxGeometry args={[0.4, 0.014, 0.01]} />
                  <meshStandardMaterial
                    color="#ff1a2c"
                    emissive="#ff1122"
                    emissiveIntensity={tailIntensity}
                    toneMapped={false}
                  />
                </mesh>
              ))}
              {/* Outer Rear Turn Signal Strip */}
              <mesh
                position={[dir * 0.17, 0.055, -0.045]}
                material={dir > 0 ? signalMaterials.left : signalMaterials.right}
              >
                <boxGeometry args={[0.1, 0.036, 0.012]} />
              </mesh>
            </group>
          ))}

          {/* Rear M5 Diffuser */}
          <mesh position={[0, 0.34, 0.02]}>
            <boxGeometry args={[1.38, 0.18, 0.1]} />
            <meshStandardMaterial color="#12151b" roughness={0.58} metalness={0.3} />
          </mesh>

          {/* Quad Chrome M5 Exhaust Tips (2 Left, 2 Right) */}
          {[-0.52, -0.39, 0.39, 0.52].map((x, idx) => (
            <group key={idx} position={[x, 0.33, -0.05]}>
              <mesh rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.046, 0.046, 0.16, 20, 1, true]} />
                <meshStandardMaterial color="#dde3ec" metalness={0.96} roughness={0.12} side={THREE.DoubleSide} />
              </mesh>
              <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.02]}>
                <cylinderGeometry args={[0.039, 0.039, 0.12, 16]} />
                <meshStandardMaterial color="#0b0c0f" roughness={0.9} />
              </mesh>
            </group>
          ))}

          {/* Rear Plate Recess */}
          <mesh position={[0, 0.72, -0.015]}>
            <boxGeometry args={[0.52, 0.12, 0.02]} />
            <meshStandardMaterial color="#0e1116" roughness={0.4} />
          </mesh>
        </group>

        {/* ==================== ARTICULATED HOOD (OPENING) ==================== */}
        <group ref={hoodPivotRef} position={[0, 0.99, 0.84]}>
          <mesh
            geometry={hoodGeo}
            material={paintMaterial}
            position={[0, 0.02, 0]}
            rotation={[0.095, 0, 0]}
            castShadow
            receiveShadow
            onClick={(e) => {
              e.stopPropagation();
              toggleHood();
            }}
            onPointerOver={() => {
              document.body.style.cursor = 'pointer';
            }}
            onPointerOut={() => {
              document.body.style.cursor = 'auto';
            }}
          />
          {[-0.36, 0.36].map((x, idx) => (
            <mesh key={idx} position={[x, -0.015, 0.68]} rotation={[0.095, 0, 0]} material={paintMaterial}>
              <boxGeometry args={[0.06, 0.022, 1.24]} />
            </mesh>
          ))}
        </group>

        {/* ==================== ARTICULATED TRUNK (OPENING) ==================== */}
        <group ref={trunkPivotRef} position={[0, 1.02, -1.52]}>
          <mesh
            position={[0, -0.01, -0.4]}
            rotation={[-0.06, 0, 0]}
            material={paintMaterial}
            castShadow
            receiveShadow
            onClick={(e) => {
              e.stopPropagation();
              toggleTrunk();
            }}
            onPointerOver={() => {
              document.body.style.cursor = 'pointer';
            }}
            onPointerOut={() => {
              document.body.style.cursor = 'auto';
            }}
          >
            <boxGeometry args={[1.44, 0.065, 0.82]} />
          </mesh>
          {/* Subtle M5 Trunk Lip Spoiler */}
          <mesh position={[0, 0.018, -0.78]} material={paintMaterial} castShadow>
            <boxGeometry args={[1.4, 0.036, 0.075]} />
          </mesh>
        </group>

        {/* Open Trunk Interior Compartment */}
        <group position={[0, 0.62, -1.9]}>
          <mesh position={[0, -0.14, 0]} receiveShadow>
            <boxGeometry args={[1.38, 0.06, 0.72]} />
            <meshStandardMaterial color="#151820" roughness={0.92} />
          </mesh>
          <mesh position={[0, 0.02, 0.34]}>
            <boxGeometry args={[1.38, 0.32, 0.05]} />
            <meshStandardMaterial color="#11141a" roughness={0.9} />
          </mesh>
        </group>

        {/* ==================== ARTICULATED 4 DOORS (SWING OUTWARD!) ==================== */}
        {/* Front Left Door (Driver) */}
        <group ref={flDoorRef} position={[0.91, 0.68, 0.74]}>
          <group
            position={[0, 0, -0.46]}
            onClick={(e) => {
              e.stopPropagation();
              toggleDoor('frontLeft');
            }}
            onPointerOver={() => {
              document.body.style.cursor = 'pointer';
            }}
            onPointerOut={() => {
              document.body.style.cursor = 'auto';
            }}
          >
            <mesh material={paintMaterial} castShadow receiveShadow>
              <boxGeometry args={[0.075, 0.56, 0.94]} />
            </mesh>
            {/* Dark Interior Door Card */}
            <mesh position={[-0.04, 0, 0]}>
              <boxGeometry args={[0.02, 0.52, 0.9]} />
              <meshStandardMaterial color="#191d24" roughness={0.75} />
            </mesh>
            {/* Door Window Glass */}
            <mesh position={[-0.045, 0.45, -0.02]} rotation={[0, 0, 0.2]} material={glassMaterial}>
              <boxGeometry args={[0.024, 0.36, 0.84]} />
            </mesh>
            {/* Door Handle */}
            <mesh position={[0.045, 0.14, -0.32]} material={paintMaterial}>
              <boxGeometry args={[0.024, 0.032, 0.14]} />
            </mesh>
            {/* M5 Aerodynamic Side Mirror */}
            <mesh position={[0.11, 0.3, 0.32]} material={paintMaterial} castShadow>
              <boxGeometry args={[0.15, 0.085, 0.11]} />
            </mesh>
          </group>
        </group>

        {/* Front Right Door (Passenger) */}
        <group ref={frDoorRef} position={[-0.91, 0.68, 0.74]}>
          <group
            position={[0, 0, -0.46]}
            onClick={(e) => {
              e.stopPropagation();
              toggleDoor('frontRight');
            }}
            onPointerOver={() => {
              document.body.style.cursor = 'pointer';
            }}
            onPointerOut={() => {
              document.body.style.cursor = 'auto';
            }}
          >
            <mesh material={paintMaterial} castShadow receiveShadow>
              <boxGeometry args={[0.075, 0.56, 0.94]} />
            </mesh>
            <mesh position={[0.04, 0, 0]}>
              <boxGeometry args={[0.02, 0.52, 0.9]} />
              <meshStandardMaterial color="#191d24" roughness={0.75} />
            </mesh>
            <mesh position={[0.045, 0.45, -0.02]} rotation={[0, 0, -0.2]} material={glassMaterial}>
              <boxGeometry args={[0.024, 0.36, 0.84]} />
            </mesh>
            <mesh position={[-0.045, 0.14, -0.32]} material={paintMaterial}>
              <boxGeometry args={[0.024, 0.032, 0.14]} />
            </mesh>
            <mesh position={[-0.11, 0.3, 0.32]} material={paintMaterial} castShadow>
              <boxGeometry args={[0.15, 0.085, 0.11]} />
            </mesh>
          </group>
        </group>

        {/* Rear Left Door */}
        <group ref={rlDoorRef} position={[0.91, 0.68, -0.22]}>
          <group
            position={[0, 0, -0.42]}
            onClick={(e) => {
              e.stopPropagation();
              toggleDoor('rearLeft');
            }}
            onPointerOver={() => {
              document.body.style.cursor = 'pointer';
            }}
            onPointerOut={() => {
              document.body.style.cursor = 'auto';
            }}
          >
            <mesh material={paintMaterial} castShadow receiveShadow>
              <boxGeometry args={[0.075, 0.56, 0.84]} />
            </mesh>
            <mesh position={[-0.04, 0, 0]}>
              <boxGeometry args={[0.02, 0.52, 0.8]} />
              <meshStandardMaterial color="#191d24" roughness={0.75} />
            </mesh>
            <mesh position={[-0.045, 0.45, 0.04]} rotation={[0, 0, 0.2]} material={glassMaterial}>
              <boxGeometry args={[0.024, 0.35, 0.72]} />
            </mesh>
            <mesh position={[0.045, 0.14, -0.28]} material={paintMaterial}>
              <boxGeometry args={[0.024, 0.032, 0.14]} />
            </mesh>
          </group>
        </group>

        {/* Rear Right Door */}
        <group ref={rrDoorRef} position={[-0.91, 0.68, -0.22]}>
          <group
            position={[0, 0, -0.42]}
            onClick={(e) => {
              e.stopPropagation();
              toggleDoor('rearRight');
            }}
            onPointerOver={() => {
              document.body.style.cursor = 'pointer';
            }}
            onPointerOut={() => {
              document.body.style.cursor = 'auto';
            }}
          >
            <mesh material={paintMaterial} castShadow receiveShadow>
              <boxGeometry args={[0.075, 0.56, 0.84]} />
            </mesh>
            <mesh position={[0.04, 0, 0]}>
              <boxGeometry args={[0.02, 0.52, 0.8]} />
              <meshStandardMaterial color="#191d24" roughness={0.75} />
            </mesh>
            <mesh position={[0.045, 0.45, 0.04]} rotation={[0, 0, -0.2]} material={glassMaterial}>
              <boxGeometry args={[0.024, 0.35, 0.72]} />
            </mesh>
            <mesh position={[-0.045, 0.14, -0.28]} material={paintMaterial}>
              <boxGeometry args={[0.024, 0.032, 0.14]} />
            </mesh>
          </group>
        </group>

        {/* S85 5.0L V10 Engine Bay (Fully Exposed When Hood Opens!) */}
        <V10EngineBay hoodOpen={hoodOpen} engineRunning={engineRunning} />

        {/* M5 Interior Cabin (Fully Exposed When Doors Open!) */}
        <InteriorCabin nightMode={nightMode} engineRunning={engineRunning} />
      </group>

      {/* Unsprung 4-Corner Wheel Assemblies */}
      <WheelAssembly position={[0.84, 0.365, 1.44]} side="left" wheel={wheel} />
      <WheelAssembly position={[-0.84, 0.365, 1.44]} side="right" wheel={wheel} />
      <WheelAssembly position={[0.84, 0.365, -1.45]} side="left" wheel={wheel} />
      <WheelAssembly position={[-0.84, 0.365, -1.45]} side="right" wheel={wheel} />
    </group>
  );
}
