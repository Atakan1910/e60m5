import { Suspense, useDeferredValue, useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import {
  Environment,
  Lightformer,
  OrbitControls,
} from '@react-three/drei';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { getCarById } from '../config/bmwFleet';
import { getCameraPreset, getSeatPreset } from '../config/e60Config';
import { liveDriveMotion, useConfiguratorStore } from '../store/useConfiguratorStore';
import { ProceduralBmwModel } from './ProceduralBmwModel';
import { GlbE60Model } from './GlbE60Model';
import { StudioVenues } from './components/StudioVenues';
import { WeatherEffects3D } from './components/WeatherEffects3D';
import { ExhaustFlames3D } from './components/ExhaustFlames3D';
import { CabinAmbientLight3D } from './components/CabinAmbientLight3D';

const CANVAS_CAMERA_CONFIG = {
  position: [4.65, 1.62, 5.85] as [number, number, number],
  fov: 40,
  near: 0.04,
  far: 220,
};

const CANVAS_GL_CONFIG = {
  antialias: true,
  powerPreference: 'high-performance' as const,
  toneMapping: THREE.ACESFilmicToneMapping,
  toneMappingExposure: 1.04,
};

const CANVAS_STYLE = { width: '100%', height: '100%' } as const;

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

    // Smoothly widen FOV inside cabin and gently during high-speed highway pulls
    if (camera instanceof THREE.PerspectiveCamera) {
      const stSpeed = useConfiguratorStore.getState().speedKmh;
      const speedKick = drivingMode === 'highway' ? Math.min(4.5, Math.max(0, (stSpeed - 140) / 48)) : 0;
      const desiredFov = isSeated ? 64 : 38 + speedKick;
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

/**
 * Permanently mounted vehicle light & flame rig living OUTSIDE the car <Suspense> boundary.
 * Keeps NUM_POINT_LIGHTS & NUM_SPOT_LIGHTS 100% constant across all 39 cars, braking,
 * headlights, hood/trunk toggles, and car switches -> ZERO WebGL shader recompilations!
 */
function VehicleLightRig() {
  const activeCarId = useConfiguratorStore((s) => s.activeCarId);
  const rideHeightMm = useConfiguratorStore((s) => s.rideHeightMm);
  const headlightsOn = useConfiguratorStore((s) => s.headlightsOn);
  const hoodOpen = useConfiguratorStore((s) => s.hoodOpen);
  const trunkOpen = useConfiguratorStore((s) => s.trunkOpen);
  const engineRunning = useConfiguratorStore((s) => s.engineRunning);

  const car = getCarById(activeCarId);
  const rootRef = useRef<THREE.Group>(null);
  const brakeLightRef = useRef<THREE.PointLight>(null);
  const hoodLightRef = useRef<THREE.PointLight>(null);
  const trunkLightRef = useRef<THREE.PointLight>(null);
  const leftHeadlightRef = useRef<THREE.SpotLight>(null);
  const rightHeadlightRef = useRef<THREE.SpotLight>(null);

  const headlightTargets = useMemo(() => {
    const left = new THREE.Object3D();
    left.position.set(0.66, 0.05, 11.5);
    const right = new THREE.Object3D();
    right.position.set(-0.66, 0.05, 11.5);
    return { left, right };
  }, []);

  useFrame(() => {
    if (rootRef.current) {
      rootRef.current.position.set(liveDriveMotion.laneX, rideHeightMm / 1000, 0);
      rootRef.current.rotation.y = liveDriveMotion.yawRad;
    }
    if (brakeLightRef.current) {
      brakeLightRef.current.intensity = useConfiguratorStore.getState().braking ? 2.4 : 0;
    }
    if (hoodLightRef.current) {
      hoodLightRef.current.intensity =
        hoodOpen && liveDriveMotion.hasHoodPivot ? (engineRunning ? 0.85 : 0.7) : 0;
    }
    if (trunkLightRef.current) {
      trunkLightRef.current.intensity = trunkOpen && liveDriveMotion.hasTrunkPivot ? 0.55 : 0;
    }
    // Selektör (F key) double high-beam flash beam spike!
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const flashRem = liveDriveMotion.highBeamFlashUntil - nowMs;
    const flashPulse = flashRem > 300 || (flashRem > 40 && flashRem < 200);
    const spotInt = flashPulse ? 38 : headlightsOn ? 14 : 0;
    if (leftHeadlightRef.current) leftHeadlightRef.current.intensity = spotInt;
    if (rightHeadlightRef.current) rightHeadlightRef.current.intensity = spotInt;
  });

  const isUltraLowSupercar =
    car.id === 'lambo-svj' ||
    car.id === 'ferrari-488' ||
    car.id === 'ferrari-f40' ||
    car.id === 'bugatti-chiron';
  const ambientHeightScale = isUltraLowSupercar
    ? 0.64
    : car.bodyStyle === 'coupe' && (car.seriesGroup === 'porsche_911' || car.id === 'amg-gtr' || car.id === 'rx7-fd')
      ? 0.84
      : 1.0;

  return (
    <group ref={rootRef}>
      <ExhaustFlames3D car={car} />
      <CabinAmbientLight3D lengthScale={car.lengthMeters / 4.85} heightScale={ambientHeightScale} />
      <pointLight
        ref={brakeLightRef}
        position={[0, 0.42, -(car.lengthMeters * 0.5) - 0.85]}
        intensity={0}
        distance={6.2}
        color="#ff1020"
      />
      <pointLight
        ref={hoodLightRef}
        position={[0, 1.35, 1.55]}
        intensity={0}
        distance={2.8}
        color="#eef6ff"
      />
      <pointLight
        ref={trunkLightRef}
        position={[0, 0.92, -1.78]}
        intensity={0}
        distance={1.9}
        color="#ffe8cc"
      />
      <primitive object={headlightTargets.left} />
      <primitive object={headlightTargets.right} />
      <spotLight
        ref={leftHeadlightRef}
        position={[0.64, 0.68, car.lengthMeters * 0.46]}
        target={headlightTargets.left}
        angle={0.46}
        penumbra={0.55}
        intensity={headlightsOn ? 14 : 0}
        distance={26}
        color="#e8f3ff"
      />
      <spotLight
        ref={rightHeadlightRef}
        position={[-0.64, 0.68, car.lengthMeters * 0.46]}
        target={headlightTargets.right}
        angle={0.46}
        penumbra={0.55}
        intensity={headlightsOn ? 14 : 0}
        distance={26}
        color="#e8f3ff"
      />
    </group>
  );
}

/**
 * Registers an on-demand crisp WebGL PNG screenshot bridge without enabling preserveDrawingBuffer
 * (keeps 100+ FPS zero-copy swapchain while allowing instant Photo Mode downloads!).
 */
function PhotoCaptureBridge() {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    const win = window as unknown as { __captureStudioPng?: () => string };
    win.__captureStudioPng = () => {
      gl.render(scene, camera);
      return gl.domElement.toDataURL('image/png');
    };
    return () => {
      delete win.__captureStudioPng;
    };
  }, [gl, scene, camera]);
  return null;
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

  const activeCar = getCarById(activeCarId);
  const resolvedTarget = useMemo(() => {
    const primary = activeCar.modelCandidates[0];
    return {
      carId: activeCarId,
      url: glbUrl ?? primary?.url ?? null,
      fileName: glbName ?? primary?.name ?? 'bmw.glb',
    };
  }, [activeCarId, activeCar, glbUrl, glbName]);

  // Keep the currently visible car rendered at 60 FPS while the newly selected GLB loads in background!
  const deferredModel = useDeferredValue(resolvedTarget);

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
      dpr={isUltra ? [1, 1.75] : [1, 1.25]}
      camera={CANVAS_CAMERA_CONFIG}
      gl={CANVAS_GL_CONFIG}
      style={CANVAS_STYLE}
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

      {/* Warm Soft Cabin Dome Light — Permanently mounted (intensity=0 outside cabin -> zero shader stall!) */}
      <pointLight
        position={[0, 1.32, -0.25]}
        intensity={seatedSeat !== 'none' ? (nightMode ? 1.65 : 0.85) : 0}
        distance={3.0}
        color="#ffe9ce"
      />

      {/* Procedural HDRI Outdoor Sky & Dealership Soft Reflections (stable props -> baked ONCE!) */}
      <Environment resolution={isUltra ? 256 : 128} frames={1}>
        <Lightformer
          form="rect"
          intensity={1.55}
          position={[0, 7.5, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={[16, 7, 1]}
          color="#edf4ff"
        />
        <Lightformer
          form="rect"
          intensity={1.3}
          position={[7, 3.2, 2.5]}
          rotation={[0, -Math.PI / 2, 0]}
          scale={[10, 2.4, 1]}
          color="#dcecff"
        />
        <Lightformer
          form="rect"
          intensity={1.12}
          position={[-7, 3.2, -2.5]}
          rotation={[0, Math.PI / 2, 0]}
          scale={[10, 2.4, 1]}
          color="#fff1e2"
        />
      </Environment>

      {/* Venues, Weather & Permanent Vehicle Lights live OUTSIDE car Suspense -> ZERO blank flash & ZERO shader recompile on car switch! */}
      <StudioVenues
        venueId={venueId}
        weatherMode={weatherMode}
        nightMode={effectiveNight}
        qualityMode={qualityMode}
        modelReady={Boolean(glbReport) || !deferredModel.url}
        carKey={deferredModel.carId}
      />
      <WeatherEffects3D weatherMode={weatherMode} nightMode={effectiveNight} />
      <VehicleLightRig />

      {/* Isolated car Suspense paired with useDeferredValue keeps previous car live until next GLB is ready */}
      <Suspense fallback={null}>
        {deferredModel.url ? (
          <GlbE60Model
            key={`${deferredModel.carId}|${deferredModel.url}`}
            carId={deferredModel.carId}
            url={deferredModel.url}
            fileName={deferredModel.fileName}
          />
        ) : (
          <ProceduralBmwModel key={deferredModel.carId} />
        )}
      </Suspense>

      <CameraRig />
      <PhotoCaptureBridge />

      {/* Lightweight Selective Bloom for Angel Eyes, Eyebrows & LED Tail Lights (0x MSAA FBO overhead!) */}
      <EffectComposer multisampling={0}>
        <Bloom
          luminanceThreshold={1.85}
          mipmapBlur
          levels={isUltra ? 5 : 3}
          resolutionScale={isUltra ? 0.75 : 0.4}
          intensity={nightMode ? 0.82 : 0.34}
          radius={0.58}
        />
      </EffectComposer>
    </Canvas>
  );
}
