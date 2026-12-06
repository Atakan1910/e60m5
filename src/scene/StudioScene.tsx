import { Suspense, useEffect, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import {
  Environment,
  Lightformer,
  OrbitControls,
} from '@react-three/drei';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { getCameraPreset, getSeatPreset } from '../config/e60Config';
import { liveDriveMotion, useConfiguratorStore } from '../store/useConfiguratorStore';
import { ProceduralBmwModel } from './ProceduralBmwModel';
import { GlbE60Model } from './GlbE60Model';
import { StudioVenues } from './components/StudioVenues';
import { WeatherEffects3D } from './components/WeatherEffects3D';

function CameraRig() {
  const cameraView = useConfiguratorStore((s) => s.cameraView);
  const seatedSeat = useConfiguratorStore((s) => s.seatedSeat);
  const showroomTour = useConfiguratorStore((s) => s.showroomTour);
  const rideHeightMm = useConfiguratorStore((s) => s.rideHeightMm);
  const drivingMode = useConfiguratorStore((s) => s.drivingMode);
  const highwayResetNonce = useConfiguratorStore((s) => s.highwayResetNonce);

  const controlsRef = useRef<OrbitControlsImpl>(null);
  const isTransitioningRef = useRef(false);
  const targetPos = useRef(new THREE.Vector3(4.6, 1.85, 4.8));
  const targetLook = useRef(new THREE.Vector3(0, 0.7, 0.1));
  const prevSeatRef = useRef(seatedSeat);
  const prevLaneXRef = useRef(0);
  const { camera } = useThree();

  const isSeated = seatedSeat !== 'none';

  useEffect(() => {
    const dropY = useConfiguratorStore.getState().rideHeightMm / 1000;
    const laneX = liveDriveMotion.laneX;
    if (seatedSeat !== 'none') {
      const seat = getSeatPreset(seatedSeat);
      targetPos.current.set(
        seat.eyePosition[0] + laneX,
        seat.eyePosition[1] + dropY,
        seat.eyePosition[2],
      );
      targetLook.current.set(
        seat.lookDirection[0] + laneX,
        seat.lookDirection[1] + dropY,
        seat.lookDirection[2],
      );
      isTransitioningRef.current = true;
    } else {
      const preset = getCameraPreset(cameraView);
      targetPos.current.set(preset.position[0] + laneX, preset.position[1], preset.position[2]);
      targetLook.current.set(preset.target[0] + laneX, preset.target[1], preset.target[2]);
      isTransitioningRef.current = true;
    }
    prevSeatRef.current = seatedSeat;
  }, [cameraView, seatedSeat]);

  // Smoothly align into rear dynamic chase camera when entering/restarting Night Highway (so A=Left, D=Right!)
  useEffect(() => {
    if (seatedSeat !== 'none') return;
    if (drivingMode === 'highway') {
      const laneX = liveDriveMotion.laneX;
      prevLaneXRef.current = laneX;
      targetPos.current.set(laneX, 1.92, -5.95);
      targetLook.current.set(laneX, 0.78, 2.2);
      isTransitioningRef.current = true;
    } else {
      prevLaneXRef.current = 0;
      const preset = getCameraPreset(useConfiguratorStore.getState().cameraView);
      targetPos.current.set(...preset.position);
      targetLook.current.set(...preset.target);
      isTransitioningRef.current = true;
    }
  }, [drivingMode, seatedSeat, highwayResetNonce]);

  // If suspension height changes while seated inside the cabin, shift eye Y smoothly with the car!
  useEffect(() => {
    if (seatedSeat !== 'none') {
      const seat = getSeatPreset(seatedSeat);
      const dropY = rideHeightMm / 1000;
      const laneX = liveDriveMotion.laneX;
      targetPos.current.set(
        seat.eyePosition[0] + laneX,
        seat.eyePosition[1] + dropY,
        seat.eyePosition[2],
      );
      targetLook.current.set(
        seat.lookDirection[0] + laneX,
        seat.lookDirection[1] + dropY,
        seat.lookDirection[2],
      );
      isTransitioningRef.current = true;
    }
  }, [rideHeightMm, seatedSeat]);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;
    const dt = Math.min(delta, 0.05);
    const alpha = 1 - Math.exp(-5.8 * dt);

    // Frame-locked lateral highway lane tracking (preserves free 360° mouse orbit!)
    const curLaneX = liveDriveMotion.laneX;
    const laneDeltaX = curLaneX - prevLaneXRef.current;
    if (Math.abs(laneDeltaX) > 1e-5) {
      camera.position.x += laneDeltaX;
      controls.target.x += laneDeltaX;
      targetPos.current.x += laneDeltaX;
      targetLook.current.x += laneDeltaX;
      prevLaneXRef.current = curLaneX;
      controls.update();
    }

    // Crisp damped impact camera shake on highway collision
    if (liveDriveMotion.crashShake > 0.01) {
      const s = liveDriveMotion.crashShake;
      const jitterX = (Math.sin(performance.now() * 0.09) * 0.16) * s;
      const jitterY = (Math.cos(performance.now() * 0.11) * 0.12) * s;
      camera.position.x += jitterX * dt * 16;
      camera.position.y = Math.max(0.45, camera.position.y + jitterY * dt * 16);
      liveDriveMotion.crashShake = Math.max(0, s - dt * 2.4);
      controls.update();
    }

    // Smoothly widen FOV when seated inside the leather cabin for natural human perspective
    if (camera instanceof THREE.PerspectiveCamera) {
      const desiredFov = isSeated ? 64 : 38;
      if (Math.abs(camera.fov - desiredFov) > 0.1) {
        camera.fov = THREE.MathUtils.lerp(camera.fov, desiredFov, alpha);
        camera.updateProjectionMatrix();
      }
    }

    if (isTransitioningRef.current && !showroomTour) {
      camera.position.lerp(targetPos.current, alpha);
      controls.target.lerp(targetLook.current, alpha);
      controls.update();

      if (
        camera.position.distanceTo(targetPos.current) < 0.015 &&
        controls.target.distanceTo(targetLook.current) < 0.015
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
      dampingFactor={0.07}
      enablePan={false}
      enableZoom={!isSeated}
      autoRotate={showroomTour && !isSeated}
      autoRotateSpeed={0.95}
      rotateSpeed={isSeated ? -0.45 : 0.75}
      minDistance={isSeated ? 0.05 : 2.4}
      maxDistance={isSeated ? 0.28 : 11.5}
      minPolarAngle={isSeated ? 0.45 : 0.18}
      maxPolarAngle={isSeated ? Math.PI - 0.45 : Math.PI / 2 - 0.03}
      onStart={() => {
        isTransitioningRef.current = false;
      }}
    />
  );
}

export function StudioScene() {
  const activeCarId = useConfiguratorStore((s) => s.activeCarId);
  const nightMode = useConfiguratorStore((s) => s.nightMode);
  const qualityMode = useConfiguratorStore((s) => s.qualityMode);
  const seatedSeat = useConfiguratorStore((s) => s.seatedSeat);
  const venueId = useConfiguratorStore((s) => s.venueId);
  const weatherMode = useConfiguratorStore((s) => s.weatherMode);
  const glbUrl = useConfiguratorStore((s) => s.glbUrl);
  const glbName = useConfiguratorStore((s) => s.glbName);
  const glbReport = useConfiguratorStore((s) => s.glbReport);

  const isUltra = qualityMode === 'ultra';
  const isWhiteStudio = venueId === 'studio';
  const effectiveNight = isWhiteStudio ? false : venueId === 'highway' ? true : nightMode;
  const bgHex = isWhiteStudio
    ? '#e2e7ef'
    : venueId === 'parking'
      ? '#11151d'
      : venueId === 'dyno'
        ? '#121620'
        : venueId === 'highway'
          ? '#050810'
          : effectiveNight
            ? '#070b14'
            : weatherMode === 'rain'
              ? '#7c8ea4'
              : weatherMode === 'snow'
                ? '#a8bdd4'
                : '#b8d4ee';
  const fogNear =
    venueId === 'highway'
      ? weatherMode === 'clear'
        ? 48
        : 28
      : weatherMode === 'clear'
        ? 22
        : 12;
  const fogFar =
    venueId === 'highway'
      ? weatherMode === 'clear'
        ? 148
        : 95
      : weatherMode === 'clear'
        ? 62
        : 42;

  return (
    <Canvas
      shadows={isUltra}
      dpr={isUltra ? [1, 2] : [1, 1.25]}
      camera={{ position: [4.65, 1.62, 5.85], fov: 40, near: 0.04, far: 220 }}
      gl={{
        antialias: true,
        powerPreference: 'high-performance',
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: nightMode ? 1.05 : 1.02,
      }}
      style={{ width: '100%', height: '100%' }}
    >
      <color attach="background" args={[bgHex]} />
      <fog attach="fog" args={[bgHex, fogNear, fogFar]} />

      {/* Open-Air Outdoor Forecourt Lighting (Moonlight + Street Lamps at Night / Crisp Sun at Day) */}
      <hemisphereLight
        args={[
          isWhiteStudio ? '#ffffff' : effectiveNight ? '#3b5c94' : '#cbe4ff',
          isWhiteStudio ? '#d4dae4' : effectiveNight ? '#141923' : '#5e6875',
          isWhiteStudio ? 1.15 : effectiveNight ? 0.58 : 0.85,
        ]}
      />
      <directionalLight
        position={[7, 11, 8]}
        intensity={isWhiteStudio ? 1.85 : effectiveNight ? 1.18 : 2.35}
        castShadow={isUltra}
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0004}
        color={isWhiteStudio ? '#ffffff' : effectiveNight ? '#b9d4ff' : '#fff8ec'}
      />
      <directionalLight
        position={[-7, 5, -6]}
        intensity={isWhiteStudio ? 1.1 : effectiveNight ? 0.65 : 0.7}
        color={isWhiteStudio ? '#f4f8ff' : effectiveNight ? '#ffcf96' : '#d6e8ff'}
      />

      {/* Warm Soft Cabin Dome Light When Seated Inside the Car */}
      {seatedSeat !== 'none' && (
        <pointLight
          position={[0, 1.32, -0.25]}
          intensity={nightMode ? 1.65 : 0.85}
          distance={3.0}
          color="#ffe9ce"
        />
      )}

      {/* Procedural HDRI Outdoor Sky & Dealership Soft Reflections */}
      <Environment resolution={isUltra ? 256 : 128} frames={1}>
        <Lightformer
          form="rect"
          intensity={nightMode ? 1.65 : 1.45}
          position={[0, 7.5, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={[16, 7, 1]}
          color={nightMode ? '#d8e8ff' : '#ffffff'}
        />
        <Lightformer
          form="rect"
          intensity={nightMode ? 1.35 : 1.25}
          position={[7, 3.2, 2.5]}
          rotation={[0, -Math.PI / 2, 0]}
          scale={[10, 2.4, 1]}
          color={nightMode ? '#a4c8ff' : '#f4f7fb'}
        />
        <Lightformer
          form="rect"
          intensity={nightMode ? 1.15 : 1.1}
          position={[-7, 3.2, -2.5]}
          rotation={[0, Math.PI / 2, 0]}
          scale={[10, 2.4, 1]}
          color={nightMode ? '#ffdfbd' : '#ffffff'}
        />
      </Environment>

      <Suspense fallback={null}>
        {glbUrl ? (
          <GlbE60Model key={glbUrl} url={glbUrl} fileName={glbName ?? 'bmw.glb'} />
        ) : (
          <ProceduralBmwModel key={activeCarId} />
        )}
        <StudioVenues
          venueId={venueId}
          weatherMode={weatherMode}
          nightMode={effectiveNight}
          qualityMode={qualityMode}
          modelReady={Boolean(glbReport) || !glbUrl}
          carKey={activeCarId}
        />
        <WeatherEffects3D weatherMode={weatherMode} nightMode={effectiveNight} />
      </Suspense>

      <CameraRig />

      {/* Lightweight Selective Bloom for Angel Eyes, Eyebrows & LED Tail Lights (0x MSAA FBO overhead!) */}
      <EffectComposer multisampling={0}>
        <Bloom
          luminanceThreshold={1.15}
          mipmapBlur
          levels={isUltra ? 6 : 4}
          resolutionScale={isUltra ? 1 : 0.5}
          intensity={nightMode ? 0.82 : 0.36}
          radius={0.6}
        />
      </EffectComposer>
    </Canvas>
  );
}
