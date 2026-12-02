import { Suspense, useEffect, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import {
  ContactShadows,
  Environment,
  Lightformer,
  MeshReflectorMaterial,
  OrbitControls,
} from '@react-three/drei';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { getCameraPreset } from '../config/e60Config';
import { useConfiguratorStore } from '../store/useConfiguratorStore';
import { E60Model } from './E60Model';
import { GlbE60Model } from './GlbE60Model';

function CameraRig() {
  const cameraView = useConfiguratorStore((s) => s.cameraView);
  const showroomTour = useConfiguratorStore((s) => s.showroomTour);
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const isTransitioningRef = useRef(false);
  const targetPos = useRef(new THREE.Vector3(4.6, 1.85, 4.8));
  const targetLook = useRef(new THREE.Vector3(0, 0.7, 0.1));
  const { camera } = useThree();

  useEffect(() => {
    const preset = getCameraPreset(cameraView);
    targetPos.current.set(...preset.position);
    targetLook.current.set(...preset.target);
    isTransitioningRef.current = true;
  }, [cameraView]);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;

    if (isTransitioningRef.current && !showroomTour) {
      const alpha = 1 - Math.exp(-5.2 * Math.min(delta, 0.05));
      camera.position.lerp(targetPos.current, alpha);
      controls.target.lerp(targetLook.current, alpha);
      controls.update();

      if (
        camera.position.distanceTo(targetPos.current) < 0.03 &&
        controls.target.distanceTo(targetLook.current) < 0.03
      ) {
        isTransitioningRef.current = false;
      }
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.06}
      autoRotate={showroomTour}
      autoRotateSpeed={0.95}
      minDistance={2.5}
      maxDistance={9.5}
      minPolarAngle={0.22}
      maxPolarAngle={Math.PI / 2 - 0.03}
      onStart={() => {
        isTransitioningRef.current = false;
      }}
    />
  );
}

function StudioFloor({ nightMode }: { nightMode: boolean }) {
  if (nightMode) {
    return (
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[48, 48]} />
        <MeshReflectorMaterial
          blur={[320, 90]}
          resolution={512}
          mixBlur={0.92}
          mixStrength={32}
          roughness={0.32}
          depthScale={0.8}
          minDepthThreshold={0.4}
          maxDepthThreshold={1.4}
          color="#0a0d12"
          metalness={0.55}
          mirror={0.5}
        />
      </mesh>
    );
  }

  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[52, 52]} />
        <meshStandardMaterial color="#e8ecf2" roughness={0.62} metalness={0.05} />
      </mesh>
      <ContactShadows
        position={[0, 0.004, 0]}
        opacity={0.45}
        scale={12}
        blur={2.1}
        far={3.5}
      />
    </group>
  );
}

function GarageArchitecture({ nightMode }: { nightMode: boolean }) {
  if (!nightMode) return null;
  return (
    <group>
      {/* Subtle Dark Architectural Concrete Back Wall */}
      <mesh position={[0, 3.5, -8.5]} receiveShadow>
        <planeGeometry args={[28, 8]} />
        <meshStandardMaterial color="#0b0f16" roughness={0.88} metalness={0.12} />
      </mesh>
      {/* Overhead Linear Garage LED Strip Visuals */}
      {[-2.4, 2.4].map((x, idx) => (
        <mesh key={idx} position={[x, 4.4, 0]}>
          <boxGeometry args={[0.1, 0.04, 6.2]} />
          <meshStandardMaterial
            color="#e2eeff"
            emissive="#cce0ff"
            emissiveIntensity={2.2}
            toneMapped={false}
          />
        </mesh>
      ))}
    </group>
  );
}

export function StudioScene() {
  const nightMode = useConfiguratorStore((s) => s.nightMode);
  const glbUrl = useConfiguratorStore((s) => s.glbUrl);
  const glbName = useConfiguratorStore((s) => s.glbName);

  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ position: [4.6, 1.85, 4.8], fov: 38, near: 0.1, far: 80 }}
      gl={{
        antialias: true,
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: nightMode ? 1.05 : 1.0,
      }}
      style={{ width: '100%', height: '100%' }}
    >
      <color attach="background" args={[nightMode ? '#07090d' : '#eef1f5']} />
      <fog attach="fog" args={[nightMode ? '#07090d' : '#eef1f5', 11, 28]} />

      {/* Studio Lighting Rig */}
      <ambientLight intensity={nightMode ? 0.22 : 0.72} />
      <directionalLight
        position={[5.5, 8, 6]}
        intensity={nightMode ? 1.3 : 2.1}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0004}
        color={nightMode ? '#cfe0ff' : '#fffcf5'}
      />
      <directionalLight
        position={[-6, 4.5, -5]}
        intensity={nightMode ? 0.75 : 0.9}
        color={nightMode ? '#6ba4ff' : '#e3eeff'}
      />

      {/* Procedural HDRI Studio Reflections (Zero external HDR network dependency!) */}
      <Environment resolution={256} frames={1}>
        <Lightformer
          form="rect"
          intensity={nightMode ? 2.6 : 2.2}
          position={[0, 6, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={[10, 4, 1]}
          color={nightMode ? '#d8e8ff' : '#ffffff'}
        />
        <Lightformer
          form="rect"
          intensity={nightMode ? 1.8 : 1.5}
          position={[6, 2.5, 2]}
          rotation={[0, -Math.PI / 2, 0]}
          scale={[8, 1.8, 1]}
          color={nightMode ? '#8bb8ff' : '#f4f7fb'}
        />
        <Lightformer
          form="rect"
          intensity={nightMode ? 1.4 : 1.3}
          position={[-6, 2.5, -2]}
          rotation={[0, Math.PI / 2, 0]}
          scale={[8, 1.8, 1]}
          color={nightMode ? '#a8c6ff' : '#ffffff'}
        />
      </Environment>

      <Suspense fallback={null}>
        {glbUrl ? <GlbE60Model url={glbUrl} fileName={glbName ?? 'e60.glb'} /> : <E60Model />}
        <StudioFloor nightMode={nightMode} />
        <GarageArchitecture nightMode={nightMode} />
      </Suspense>

      <CameraRig />

      {/* Selective Bloom for Angel Eyes, Eyebrow Signals & LED Tail Lights */}
      <EffectComposer multisampling={4}>
        <Bloom
          luminanceThreshold={1.15}
          mipmapBlur
          intensity={nightMode ? 0.85 : 0.38}
          radius={0.62}
        />
      </EffectComposer>
    </Canvas>
  );
}
