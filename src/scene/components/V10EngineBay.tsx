import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { liveDriveMotion, useConfiguratorStore } from '../../store/useConfiguratorStore';
import { getPaintById } from '../../config/e60Config';
import { createS85Textures } from './s85Textures';

interface V10EngineBayProps {
  hoodOpen: boolean;
  engineRunning: boolean;
}

function createSculptedPlenumProfile(): THREE.Shape {
  // Authentic sculpted E60 M5 S85B50 composite airbox profile:
  // wider tapered bottom sitting over 5 ITBs, chamfered metallic shoulder, subtle flat-crowned top
  const s = new THREE.Shape();
  s.moveTo(-0.142, 0);
  s.lineTo(0.142, 0);
  s.lineTo(0.152, 0.052);
  s.quadraticCurveTo(0.148, 0.102, 0.104, 0.124);
  s.lineTo(-0.104, 0.124);
  s.quadraticCurveTo(-0.148, 0.102, -0.152, 0.052);
  s.closePath();
  return s;
}

function createInnerApronShape(): THREE.Shape {
  // Sloped inner fender wall matching the E60 hood slope with zero headlight clipping
  const s = new THREE.Shape();
  s.moveTo(-0.52, -0.2);
  s.lineTo(0.36, -0.2);
  s.lineTo(0.36, 0.03);
  s.lineTo(-0.52, 0.155);
  s.closePath();
  return s;
}

export function V10EngineBay({ hoodOpen, engineRunning }: V10EngineBayProps) {
  const paintId = useConfiguratorStore((s) => s.paintId);
  const paint = getPaintById(paintId);

  const crankPulleyRef = useRef<THREE.Mesh>(null);
  const altPulleyRef = useRef<THREE.Mesh>(null);
  const engineBlockRef = useRef<THREE.Group>(null);

  const textures = useMemo(() => createS85Textures(), []);

  const geometries = useMemo(() => {
    const plenum = new THREE.ExtrudeGeometry(createSculptedPlenumProfile(), {
      depth: 0.62,
      bevelEnabled: true,
      bevelThickness: 0.026,
      bevelSize: 0.016,
      bevelSegments: 4,
    });
    plenum.center();

    const innerApron = new THREE.ExtrudeGeometry(createInnerApronShape(), {
      depth: 0.035,
      bevelEnabled: false,
    });
    innerApron.rotateY(-Math.PI / 2);

    // Authentic S85 Twin Forward Intake Snorkels curving slightly outward to twin OEM airboxes
    const leftSnorkel = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.205, 0.1, 0.28),
        new THREE.Vector3(0.25, 0.085, 0.37),
        new THREE.Vector3(0.33, 0.02, 0.45),
      ]),
      26,
      0.039,
      16,
      false,
    );
    const rightSnorkel = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.205, 0.1, 0.28),
        new THREE.Vector3(-0.25, 0.085, 0.37),
        new THREE.Vector3(-0.33, 0.02, 0.45),
      ]),
      26,
      0.039,
      16,
      false,
    );

    // Authentic S85 Braided Stainless High-Pressure VANOS Oil Lines curving across front of heads
    const vanosLineL = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.21, 0.04, 0.33),
        new THREE.Vector3(0.14, 0.065, 0.38),
        new THREE.Vector3(0.05, 0.015, 0.36),
      ]),
      18,
      0.007,
      10,
      false,
    );
    const vanosLineR = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.21, 0.04, 0.33),
        new THREE.Vector3(-0.14, 0.065, 0.38),
        new THREE.Vector3(-0.05, 0.015, 0.36),
      ]),
      18,
      0.007,
      10,
      false,
    );

    // Coolant Upper Radiator Hose (Driver/Left Side Expansion Tank -> Front Radiator)
    const coolantHose = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.47, 0.05, -0.14),
        new THREE.Vector3(0.49, 0.03, 0.14),
        new THREE.Vector3(0.44, 0.01, 0.42),
        new THREE.Vector3(0.24, -0.02, 0.48),
      ]),
      26,
      0.015,
      10,
      false,
    );

    // Exhaust Header Primaries peeking along lower outer banks (Stainless Steel 5-into-1 tubular headers!)
    const headerL = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.39, -0.08, 0.2),
        new THREE.Vector3(0.44, -0.14, 0.02),
        new THREE.Vector3(0.41, -0.18, -0.25),
      ]),
      20,
      0.022,
      10,
      false,
    );
    const headerR = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.39, -0.08, 0.2),
        new THREE.Vector3(-0.44, -0.14, 0.02),
        new THREE.Vector3(-0.41, -0.18, -0.25),
      ]),
      20,
      0.022,
      10,
      false,
    );

    return {
      plenum,
      innerApron,
      leftSnorkel,
      rightSnorkel,
      vanosLineL,
      vanosLineR,
      coolantHose,
      headerL,
      headerR,
    };
  }, []);

  useEffect(() => {
    return () => {
      textures.dispose();
      geometries.plenum.dispose();
      geometries.innerApron.dispose();
      geometries.leftSnorkel.dispose();
      geometries.rightSnorkel.dispose();
      geometries.vanosLineL.dispose();
      geometries.vanosLineR.dispose();
      geometries.coolantHose.dispose();
      geometries.headerL.dispose();
      geometries.headerR.dispose();
    };
  }, [textures, geometries]);

  useFrame((state, delta) => {
    if (!hoodOpen) return;
    const rpm = liveDriveMotion.rpmLive;
    if (engineRunning && rpm > 100) {
      const spin = (rpm / 60) * 0.12 * Math.min(delta, 0.05);
      if (crankPulleyRef.current) crankPulleyRef.current.rotation.z += spin;
      if (altPulleyRef.current) altPulleyRef.current.rotation.z += spin * 1.6;
      if (engineBlockRef.current) {
        const t = state.clock.elapsedTime;
        const vib = 0.0009 + (rpm / 8250) * 0.002;
        engineBlockRef.current.rotation.z = Math.sin(t * 72) * vib;
      }
    } else if (engineBlockRef.current) {
      engineBlockRef.current.rotation.z = THREE.MathUtils.lerp(
        engineBlockRef.current.rotation.z,
        0,
        0.15,
      );
    }
  });

  return (
    <group position={[0, 0.63, 1.48]}>
      {/* ==================== ENGINE BAY STRUCTURAL SHELL ==================== */}
      {/* Deep Satin-Black Engine Bay Floor / Aluminum Subframe */}
      <mesh position={[0, -0.21, 0]} receiveShadow>
        <boxGeometry args={[1.28, 0.05, 1.08]} />
        <meshStandardMaterial color="#090b0f" roughness={0.92} metalness={0.18} />
      </mesh>

      {/* Rear Heat-Shielded Firewall & Embossed Aluminum Foil */}
      <mesh position={[0, 0, -0.53]} receiveShadow>
        <boxGeometry args={[1.32, 0.44, 0.06]} />
        <meshStandardMaterial color="#12151b" roughness={0.86} metalness={0.2} />
      </mesh>
      <mesh position={[0, -0.05, -0.495]}>
        <boxGeometry args={[0.74, 0.24, 0.012]} />
        <meshStandardMaterial
          color="#7c8594"
          metalness={0.74}
          roughness={0.46}
          bumpMap={textures.crinkleBump}
          bumpScale={0.006}
        />
      </mesh>

      {/* Body-Colored Sloped Inner Fender Aprons */}
      <mesh geometry={geometries.innerApron} position={[0.64, 0, 0]} receiveShadow>
        <meshPhysicalMaterial
          color={paint.hex}
          metalness={paint.metalness}
          roughness={paint.roughness + 0.14}
          clearcoat={0.72}
        />
      </mesh>
      <mesh geometry={geometries.innerApron} position={[-0.6, 0, 0]} receiveShadow>
        <meshPhysicalMaterial
          color={paint.hex}
          metalness={paint.metalness}
          roughness={paint.roughness + 0.14}
          clearcoat={0.72}
        />
      </mesh>

      {/* Twin Painted E60 Strut Towers + Forged Aluminum Top Reinforcement Rings & 3 Studs */}
      {[-0.55, 0.55].map((x, idx) => (
        <group key={idx} position={[x, 0.03, -0.04]}>
          <mesh castShadow receiveShadow>
            <cylinderGeometry args={[0.105, 0.125, 0.21, 24]} />
            <meshPhysicalMaterial
              color={paint.hex}
              metalness={paint.metalness}
              roughness={paint.roughness + 0.14}
              clearcoat={0.72}
            />
          </mesh>
          <mesh position={[0, 0.11, 0]}>
            <cylinderGeometry args={[0.09, 0.094, 0.018, 24]} />
            <meshStandardMaterial color="#9aa3b0" metalness={0.72} roughness={0.44} />
          </mesh>
          <mesh position={[0, 0.122, 0]}>
            <cylinderGeometry args={[0.03, 0.034, 0.016, 16]} />
            <meshStandardMaterial color="#181b21" roughness={0.65} />
          </mesh>
          {[0, 2.094, 4.188].map((a, bIdx) => (
            <mesh key={bIdx} position={[Math.cos(a) * 0.062, 0.124, Math.sin(a) * 0.062]}>
              <cylinderGeometry args={[0.0085, 0.0085, 0.016, 6]} />
              <meshStandardMaterial color="#b4bcc8" metalness={0.78} roughness={0.38} />
            </mesh>
          ))}
        </group>
      ))}

      {/* AUTHENTIC E60 M5 V-SHAPED TWIN FLAT-FORGED ALUMINUM STRUT TOWER BRACES */}
      {/* Left Diagonal Flat Strut Brace (Center Cowl -> Left Strut Tower) */}
      <mesh position={[0.275, 0.165, -0.22]} rotation={[0.08, -0.56, -0.05]} castShadow>
        <boxGeometry args={[0.65, 0.016, 0.038]} />
        <meshStandardMaterial color="#adb6c4" metalness={0.78} roughness={0.38} />
      </mesh>
      {/* Right Diagonal Flat Strut Brace (Center Cowl -> Right Strut Tower) */}
      <mesh position={[-0.275, 0.165, -0.22]} rotation={[0.08, 0.56, 0.05]} castShadow>
        <boxGeometry args={[0.65, 0.016, 0.038]} />
        <meshStandardMaterial color="#adb6c4" metalness={0.78} roughness={0.38} />
      </mesh>
      {/* Center Firewall Cast-Aluminum Strut Brace Junction Block */}
      <mesh position={[0, 0.188, -0.39]} castShadow>
        <boxGeometry args={[0.15, 0.03, 0.075]} />
        <meshStandardMaterial color="#8f98a6" metalness={0.76} roughness={0.42} />
      </mesh>

      {/* Left & Right E60 Cabin Microfilter Housings + Silver Quarter-Turn Latches */}
      {[-0.43, 0.43].map((x, idx) => (
        <group key={idx} position={[x, 0.155, -0.44]} rotation={[0.08, x < 0 ? 0.12 : -0.12, 0]}>
          <mesh castShadow>
            <boxGeometry args={[0.34, 0.095, 0.16]} />
            <meshStandardMaterial
              color="#15181e"
              roughness={0.78}
              metalness={0.14}
              bumpMap={textures.crinkleBump}
              bumpScale={0.003}
            />
          </mesh>
          {[-0.1, 0.1].map((lx, lIdx) => (
            <mesh key={lIdx} position={[lx, 0.05, 0.04]}>
              <boxGeometry args={[0.022, 0.008, 0.014]} />
              <meshStandardMaterial color="#9ea8b6" metalness={0.8} roughness={0.36} />
            </mesh>
          ))}
        </group>
      ))}

      {/* Front Radiator Core Support Slam Panel with Authentic Yellow Warning & Firing Order Decals */}
      <mesh position={[0, 0.025, 0.51]} castShadow>
        <boxGeometry args={[0.92, 0.05, 0.098]} />
        <meshStandardMaterial color="#14171d" roughness={0.68} metalness={0.2} />
      </mesh>
      <mesh position={[0, 0.051, 0.51]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.88, 0.092]} />
        <meshStandardMaterial map={textures.slamPanelDecal} roughness={0.55} metalness={0.15} />
      </mesh>
      <mesh position={[0, -0.1, 0.5]}>
        <boxGeometry args={[0.88, 0.22, 0.05]} />
        <meshStandardMaterial color="#252c36" metalness={0.75} roughness={0.44} />
      </mesh>

      {/* Twin Black Hydraulic Hood Gas Strut Pistons Connecting Fender Rail to Open Hood */}
      {hoodOpen &&
        [-0.59, 0.59].map((x, idx) => (
          <group key={idx} position={[x, 0.34, -0.14]} rotation={[-0.28, 0, 0]}>
            {/* Lower Black Cylinder Tube */}
            <mesh position={[0, -0.13, 0]}>
              <cylinderGeometry args={[0.01, 0.01, 0.3, 12]} />
              <meshStandardMaterial color="#16191f" roughness={0.48} metalness={0.42} />
            </mesh>
            {/* Upper Satin Steel Piston Rod Seated Against Hood Underside */}
            <mesh position={[0, 0.14, 0]}>
              <cylinderGeometry args={[0.0055, 0.0055, 0.28, 12]} />
              <meshStandardMaterial color="#9aa4b3" metalness={0.78} roughness={0.36} />
            </mesh>
          </group>
        ))}

      {/* ==================== BMW S85B50 5.0L V10 ENGINE ASSEMBLY ==================== */}
      <group ref={engineBlockRef} position={[0, 0, -0.03]}>
        {/* 90° Cast-Aluminum V10 Engine Block Core */}
        <mesh position={[0, -0.1, -0.02]} castShadow>
          <boxGeometry args={[0.5, 0.22, 0.7]} />
          <meshStandardMaterial
            color="#6b7482"
            metalness={0.78}
            roughness={0.44}
            bumpMap={textures.crinkleBump}
            bumpScale={0.004}
          />
        </mesh>

        {/* Stainless Tubular 5-into-1 Exhaust Headers Peeking Down Outer Banks */}
        <mesh geometry={geometries.headerL}>
          <meshStandardMaterial color="#8f7f72" metalness={0.85} roughness={0.34} />
        </mesh>
        <mesh geometry={geometries.headerR}>
          <meshStandardMaterial color="#8f7f72" metalness={0.85} roughness={0.34} />
        </mesh>

        {/* Left & Right 45°-Banked Cylinder Heads, Magnesium Valve Covers, 10 Coils & Wiring Conduit */}
        {[-1, 1].map((side) => (
          <group
            key={side}
            position={[side * 0.285, -0.01, -0.02]}
            rotation={[0, 0, side * -0.58]}
          >
            <mesh castShadow>
              <boxGeometry args={[0.19, 0.125, 0.66]} />
              <meshStandardMaterial
                color="#7d8694"
                metalness={0.78}
                roughness={0.42}
                bumpMap={textures.crinkleBump}
                bumpScale={0.004}
              />
            </mesh>
            <mesh position={[0, 0.07, 0]} castShadow>
              <boxGeometry args={[0.175, 0.042, 0.63]} />
              <meshStandardMaterial
                color="#232831"
                metalness={0.5}
                roughness={0.52}
                bumpMap={textures.crinkleBump}
                bumpScale={0.004}
              />
            </mesh>
            {/* 5 Individual Ignition Coil Packs per Bank + Corrugated Harness Rail (10 Cylinders) */}
            {[-0.23, -0.115, 0, 0.115, 0.23].map((z, cIdx) => (
              <mesh key={cIdx} position={[side * 0.03, 0.098, z]}>
                <boxGeometry args={[0.042, 0.028, 0.052]} />
                <meshStandardMaterial color="#12151a" roughness={0.58} metalness={0.22} />
              </mesh>
            ))}
            {/* Black Corrugated Ignition Wiring Harness Loom */}
            <mesh position={[side * 0.072, 0.095, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.013, 0.013, 0.62, 10]} />
              <meshStandardMaterial color="#14171d" roughness={0.75} />
            </mesh>
            {/* Satin Fuel Rail */}
            <mesh position={[-side * 0.055, 0.076, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.011, 0.011, 0.62, 12]} />
              <meshStandardMaterial color="#a6b0bf" metalness={0.8} roughness={0.38} />
            </mesh>
          </group>
        ))}

        {/* ICONIC S85B50 TWIN SCULPTED CRINKLE-BLACK COMPOSITE AIR PLENUMS */}
        {[1, -1].map((side) => (
          <group
            key={side}
            position={[side * 0.205, 0.105, -0.02]}
            rotation={[0, 0, side * -0.12]}
          >
            {/* Sculpted Rounded Composite Plenum Body with Real OEM Crinkle Bump Map */}
            <mesh geometry={geometries.plenum} castShadow receiveShadow>
              <meshStandardMaterial
                color="#191d23"
                roughness={0.62}
                metalness={0.22}
                bumpMap={textures.crinkleBump}
                bumpScale={0.005}
              />
            </mesh>

            {/* Flush Crown Plaque: Left = M POWER (S85B50), Right = V10 (10 ITB · 8250 RPM) */}
            <mesh position={[0, 0.082, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[0.205, 0.57]} />
              <meshStandardMaterial
                map={side > 0 ? textures.leftPlenumColor : textures.rightPlenumColor}
                bumpMap={textures.crinkleBump}
                bumpScale={0.003}
                roughness={0.5}
                metalness={0.26}
              />
            </mesh>

            {/* 5 Sculpted Curved Velocity-Stack Intake Runners + Silver ITB Clamps per Bank */}
            {[-0.22, -0.11, 0, 0.11, 0.22].map((z, rIdx) => (
              <group key={rIdx}>
                <mesh
                  position={[-side * 0.13, -0.022, z]}
                  rotation={[0, 0, side * 0.52]}
                  castShadow
                >
                  <cylinderGeometry args={[0.025, 0.027, 0.145, 14]} />
                  <meshStandardMaterial color="#232933" roughness={0.52} metalness={0.35} />
                </mesh>
                <mesh position={[-side * 0.155, -0.036, z]} rotation={[0, 0, side * 0.52]}>
                  <cylinderGeometry args={[0.029, 0.029, 0.014, 14]} />
                  <meshStandardMaterial color="#9aa4b3" metalness={0.8} roughness={0.38} />
                </mesh>
              </group>
            ))}
          </group>
        ))}

        {/* Central V-Valley Dual-Bank Throttle Actuator Bridge + Sculpted Crossover Rib */}
        <mesh position={[0, 0.088, -0.02]} castShadow>
          <boxGeometry args={[0.108, 0.052, 0.6]} />
          <meshStandardMaterial color="#242a34" metalness={0.62} roughness={0.44} />
        </mesh>
        <mesh position={[0, 0.116, -0.02]}>
          <boxGeometry args={[0.056, 0.01, 0.54]} />
          <meshStandardMaterial color="#8f98a6" metalness={0.72} roughness={0.44} />
        </mesh>

        {/* ICONIC FRONT-CENTER RIBBED S85 OIL FILTER HOUSING CANISTER ("10W-60 / 25 Nm") */}
        <group position={[0.05, 0.035, 0.34]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.044, 0.046, 0.115, 16]} />
            <meshStandardMaterial color="#181b21" roughness={0.52} metalness={0.22} />
          </mesh>
          <mesh position={[0, 0.059, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.042, 16]} />
            <meshStandardMaterial map={textures.oilCapTexture} roughness={0.45} />
          </mesh>
        </group>

        {/* Dual Front VANOS High-Pressure Camshaft Units + Braided Stainless Oil Lines */}
        {[-0.21, 0.21].map((x, idx) => (
          <group key={idx} position={[x, 0.01, 0.32]}>
            <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
              <cylinderGeometry args={[0.058, 0.064, 0.085, 20]} />
              <meshStandardMaterial
                color="#808a99"
                metalness={0.8}
                roughness={0.38}
                bumpMap={textures.crinkleBump}
                bumpScale={0.003}
              />
            </mesh>
            <mesh position={[0, 0.032, 0.038]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.02, 0.02, 0.04, 14]} />
              <meshStandardMaterial color="#343b46" metalness={0.7} roughness={0.38} />
            </mesh>
          </group>
        ))}
        <mesh geometry={geometries.vanosLineL}>
          <meshStandardMaterial color="#b8c1cf" metalness={0.88} roughness={0.28} />
        </mesh>
        <mesh geometry={geometries.vanosLineR}>
          <meshStandardMaterial color="#b8c1cf" metalness={0.88} roughness={0.28} />
        </mesh>

        {/* Front Serpentine Belt Drive Pulleys (Spin live with Engine RPM!) */}
        <mesh ref={crankPulleyRef} position={[0, -0.09, 0.35]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.064, 0.064, 0.026, 24]} />
          <meshStandardMaterial color="#20252e" metalness={0.78} roughness={0.38} />
        </mesh>
        <mesh ref={altPulleyRef} position={[0.14, -0.04, 0.35]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.04, 0.04, 0.024, 20]} />
          <meshStandardMaterial color="#8f99a8" metalness={0.78} roughness={0.38} />
        </mesh>

        {/* Twin Curved Cold-Air Intake Snorkels + Double Worm Clamps + MAF Sensor Blocks + Twin Airboxes */}
        <mesh geometry={geometries.leftSnorkel} castShadow>
          <meshStandardMaterial
            color="#181b21"
            roughness={0.58}
            metalness={0.2}
            bumpMap={textures.crinkleBump}
            bumpScale={0.004}
          />
        </mesh>
        <mesh geometry={geometries.rightSnorkel} castShadow>
          <meshStandardMaterial
            color="#181b21"
            roughness={0.58}
            metalness={0.2}
            bumpMap={textures.crinkleBump}
            bumpScale={0.004}
          />
        </mesh>
        {[-0.22, 0.22].map((x, idx) => (
          <group key={idx}>
            {/* Double Stainless Hose Clamps */}
            <mesh position={[x, 0.095, 0.31]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[0.043, 0.0048, 10, 24]} />
              <meshStandardMaterial color="#b2bccb" metalness={0.84} roughness={0.32} />
            </mesh>
            {/* MAF Sensor Housing Block */}
            <mesh position={[x * 1.18, 0.105, 0.37]} rotation={[0, x < 0 ? -0.3 : 0.3, 0]}>
              <boxGeometry args={[0.042, 0.036, 0.048]} />
              <meshStandardMaterial color="#12151a" roughness={0.5} />
            </mesh>
          </group>
        ))}
        {/* Twin Trapezoidal M5 Front Airboxes */}
        {[-0.33, 0.33].map((x, idx) => (
          <mesh key={idx} position={[x, -0.015, 0.44]} rotation={[0, x < 0 ? -0.2 : 0.2, 0]} castShadow>
            <boxGeometry args={[0.21, 0.115, 0.16]} />
            <meshStandardMaterial
              color="#171a20"
              roughness={0.66}
              metalness={0.18}
              bumpMap={textures.crinkleBump}
              bumpScale={0.004}
            />
          </mesh>
        ))}

        {/* Oil Filler Cap (Rear-Right Passenger Valve Cover — Authentic S85B50 Position!) */}
        <group position={[-0.35, 0.095, -0.22]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.031, 0.033, 0.025, 16]} />
            <meshStandardMaterial color="#13161b" roughness={0.46} metalness={0.22} />
          </mesh>
          <mesh position={[0, 0.014, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.029, 16]} />
            <meshStandardMaterial map={textures.oilCapTexture} roughness={0.45} />
          </mesh>
        </group>
      </group>

      {/* ==================== AUTHENTIC E60 M5 ENGINE BAY PERIPHERALS ==================== */}
      {/* Driver/Left Side (+X): Coolant Expansion Tank & Hose (Authentic E60 Position!) */}
      <group position={[0.47, 0.02, -0.2]}>
        <mesh castShadow>
          <cylinderGeometry args={[0.076, 0.07, 0.165, 20]} />
          <meshStandardMaterial color="#181b21" roughness={0.6} metalness={0.15} />
        </mesh>
        <mesh position={[0, 0.09, 0]}>
          <cylinderGeometry args={[0.034, 0.036, 0.024, 16]} />
          <meshStandardMaterial color="#101318" roughness={0.48} />
        </mesh>
      </group>
      <mesh geometry={geometries.coolantHose}>
        <meshStandardMaterial color="#15181e" roughness={0.74} />
      </mesh>

      {/* Passenger/Right Side (-X): Red (+) Jump-Start Terminal + CHF 11S Power Steering + Blue Washer Cap */}
      <mesh position={[-0.49, 0.115, -0.22]} castShadow>
        <boxGeometry args={[0.052, 0.032, 0.072]} />
        <meshStandardMaterial color="#cf1d2a" roughness={0.42} metalness={0.12} />
      </mesh>
      <group position={[-0.46, 0.01, 0.21]}>
        <mesh castShadow>
          <cylinderGeometry args={[0.054, 0.054, 0.145, 18]} />
          <meshStandardMaterial color="#1b1f26" roughness={0.58} />
        </mesh>
        {/* Green CHF 11S Power Steering Cap Ring */}
        <mesh position={[0, 0.076, 0]}>
          <cylinderGeometry args={[0.026, 0.026, 0.012, 16]} />
          <meshStandardMaterial color="#198744" roughness={0.42} />
        </mesh>
      </group>
      <group position={[-0.49, 0.015, 0.36]}>
        <mesh>
          <cylinderGeometry args={[0.022, 0.026, 0.075, 14]} />
          <meshStandardMaterial color="#b4becb" roughness={0.55} />
        </mesh>
        <mesh position={[0, 0.042, 0]}>
          <cylinderGeometry args={[0.024, 0.024, 0.012, 16]} />
          <meshStandardMaterial color="#1d6de0" roughness={0.4} />
        </mesh>
      </group>

      {/* Balanced Soft Studio Engine Bay Lighting */}
      {hoodOpen && (
        <>
          <pointLight
            position={[0, 0.56, 0.14]}
            intensity={engineRunning ? 1.55 : 1.3}
            distance={2.8}
            color="#eef4ff"
          />
          <pointLight
            position={[0.32, 0.44, -0.22]}
            intensity={0.62}
            distance={2.2}
            color="#ffe8cc"
          />
        </>
      )}
    </group>
  );
}
