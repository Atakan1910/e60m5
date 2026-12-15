import { memo, Suspense, useDeferredValue, useEffect, useMemo, useRef } from 'react';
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
import { getCameraPreset, getSeatPreset, type SeatId } from '../config/e60Config';
import { liveDriveMotion, useConfiguratorStore } from '../store/useConfiguratorStore';
import { ProceduralBmwModel } from './ProceduralBmwModel';
import { GlbE60Model } from './GlbE60Model';
import { StudioVenues } from './components/StudioVenues';
import { WeatherEffects3D } from './components/WeatherEffects3D';
import { ExhaustFlames3D } from './components/ExhaustFlames3D';

const CANVAS_CAMERA_CONFIG = {
  position: [5.05, 1.68, 6.25] as [number, number, number],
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

const _sprungEulerScratch = new THREE.Euler(0, 0, 0, 'XYZ');
const _rootEulerScratch = new THREE.Euler(0, 0, 0, 'YXZ');
const _seatLookOffsetScratch = new THREE.Vector3();
const _worldYAxis = new THREE.Vector3(0, 1, 0);

/**
 * Computes exact world-space seat eye position matching GlbE60Model's two-level hierarchy
 * (`sprungRef` XYZ Euler + sprungY inside `vehicleRootRef` YXZ Euler + laneX/laneY).
 */
function computeSeatedWorldEye(
  seatId: Exclude<SeatId, 'none'>,
  out: THREE.Vector3,
): THREE.Vector3 {
  const seat = getSeatPreset(seatId);
  out.set(seat.eyePosition[0], seat.eyePosition[1], seat.eyePosition[2]);
  _sprungEulerScratch.set(liveDriveMotion.pitchRad, 0, liveDriveMotion.rollRad, 'XYZ');
  out.applyEuler(_sprungEulerScratch);
  out.y += liveDriveMotion.sprungY;
  _rootEulerScratch.set(
    liveDriveMotion.rootRotX,
    liveDriveMotion.yawRad,
    liveDriveMotion.rootRotZ,
    'YXZ',
  );
  out.applyEuler(_rootEulerScratch);
  out.x += liveDriveMotion.laneX;
  out.y += liveDriveMotion.laneY;
  return out;
}

/** Rotates local seat look offset by the car's current yaw so driver always faces straight over the steering wheel */
function computeSeatedLookOffset(
  seatId: Exclude<SeatId, 'none'>,
  out: THREE.Vector3,
): THREE.Vector3 {
  const seat = getSeatPreset(seatId);
  out.set(
    seat.lookDirection[0] - seat.eyePosition[0],
    seat.lookDirection[1] - seat.eyePosition[1],
    seat.lookDirection[2] - seat.eyePosition[2],
  );
  out.applyAxisAngle(_worldYAxis, liveDriveMotion.yawRad);
  return out;
}

function CameraRig() {
  const cameraView = useConfiguratorStore((s) => s.cameraView);
  const seatedSeat = useConfiguratorStore((s) => s.seatedSeat);
  const showroomTour = useConfiguratorStore((s) => s.showroomTour);
  const drivingMode = useConfiguratorStore((s) => s.drivingMode);
  const highwayResetNonce = useConfiguratorStore((s) => s.highwayResetNonce);

  const controlsRef = useRef<OrbitControlsImpl>(null);
  const isTransitioningRef = useRef(false);
  const targetPos = useRef(new THREE.Vector3(4.6, 1.85, 4.8));
  const targetLook = useRef(new THREE.Vector3(0, 0.7, 0.1));
  const prevSeatRef = useRef(seatedSeat);
  const prevLaneXRef = useRef(0);
  const prevLaneYRef = useRef(0);
  const prevSeatWorldRef = useRef(new THREE.Vector3());
  const prevSeatYawRef = useRef(0);
  const prevSeatApexYawRef = useRef(0);
  const seatVecScratchRef = useRef(new THREE.Vector3());
  const prevCurveAimXRef = useRef(0);
  const prevCurveCamLagXRef = useRef(0);
  const prevShakeXRef = useRef(0);
  const prevShakeYRef = useRef(0);
  const { camera } = useThree();

  const isSeated = seatedSeat !== 'none';

  useEffect(() => {
    const laneX = liveDriveMotion.laneX;
    if (seatedSeat !== 'none') {
      const eyeW = computeSeatedWorldEye(seatedSeat, seatVecScratchRef.current);
      const lookOff = computeSeatedLookOffset(seatedSeat, _seatLookOffsetScratch);
      prevSeatWorldRef.current.copy(eyeW);
      prevSeatYawRef.current = liveDriveMotion.yawRad;
      prevSeatApexYawRef.current = 0;
      targetPos.current.copy(eyeW);
      targetLook.current.copy(eyeW).add(lookOff);
      isTransitioningRef.current = true;
    } else {
      const preset = getCameraPreset(cameraView);
      targetPos.current.set(preset.position[0] + laneX, preset.position[1], preset.position[2]);
      targetLook.current.set(preset.target[0] + laneX, preset.target[1], preset.target[2]);
      isTransitioningRef.current = true;
    }
    prevSeatRef.current = seatedSeat;
  }, [cameraView, seatedSeat]);

  // Smoothly align camera when entering/exiting/restarting Night Highway (handles BOTH exterior & seated cabin cleanly!)
  useEffect(() => {
    prevCurveAimXRef.current = 0;
    prevCurveCamLagXRef.current = 0;
    prevSeatApexYawRef.current = 0;
    prevShakeXRef.current = 0;
    prevShakeYRef.current = 0;
    const laneX = liveDriveMotion.laneX;
    prevLaneXRef.current = laneX;
    prevLaneYRef.current = liveDriveMotion.laneY;

    if (seatedSeat !== 'none') {
      const eyeW = computeSeatedWorldEye(seatedSeat, seatVecScratchRef.current);
      const lookOff = computeSeatedLookOffset(seatedSeat, _seatLookOffsetScratch);
      prevSeatWorldRef.current.copy(eyeW);
      prevSeatYawRef.current = liveDriveMotion.yawRad;
      prevSeatApexYawRef.current = 0;
      targetPos.current.copy(eyeW);
      targetLook.current.copy(eyeW).add(lookOff);
      isTransitioningRef.current = true;
      return;
    }
    if (drivingMode === 'highway') {
      targetPos.current.set(laneX, 1.92, -5.95);
      targetLook.current.set(laneX, 0.78, 2.2);
      isTransitioningRef.current = true;
    } else {
      const preset = getCameraPreset(useConfiguratorStore.getState().cameraView);
      targetPos.current.set(...preset.position);
      targetLook.current.set(...preset.target);
      isTransitioningRef.current = true;
    }
  }, [drivingMode, seatedSeat, highwayResetNonce]);

  useFrame((state, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;
    const dt = Math.min(delta, 0.05);
    const alpha = 1 - Math.exp(-5.8 * dt);
    let dirtyControls = false;

    const st = useConfiguratorStore.getState();
    const stSpeed = st.speedKmh;

    // Zero-lag frame-locked tracking (runs at priority 0 AFTER GlbE60Model(-5), Road(-3) & OrbitControls(-1)!):
    // - Inside cabin (isSeated): HARD-LOCK camera.position directly to THIS FRAME's exact 3D seat eye
    //   and call camera.lookAt(controls.target) directly (NEVER controls.update()) so OrbitControls never
    //   swings the eye around the 22cm target pivot during hard 1.6G turns!
    //   Also blends a subtle ±3° (±0.052 rad) zero-drift apex look-into-corner head turn on Highway curves.
    // - Exterior chase cam: track laneX & banked road elevation while preserving free 360° orbit!
    if (seatedSeat !== 'none') {
      const curEye = computeSeatedWorldEye(seatedSeat, seatVecScratchRef.current);
      const dYaw = liveDriveMotion.yawRad - prevSeatYawRef.current;

      // Subtle zero-drift ±3° driver head look into upcoming highway corner apexes
      const apexSpeedScale = Math.min(1, stSpeed / 120);
      const desiredApexYaw =
        drivingMode === 'highway' && !st.crashed && !isTransitioningRef.current
          ? THREE.MathUtils.clamp(
              (liveDriveMotion.lookAheadHeading * 0.28 + liveDriveMotion.lateralG * 0.022) *
                apexSpeedScale,
              -0.052,
              0.052,
            )
          : 0;
      const apexAlpha = 1 - Math.exp(-4.5 * dt);
      const nextApexYaw = THREE.MathUtils.lerp(prevSeatApexYawRef.current, desiredApexYaw, apexAlpha);
      const dApexYaw = nextApexYaw - prevSeatApexYawRef.current;
      prevSeatApexYawRef.current = nextApexYaw;

      if (isTransitioningRef.current) {
        // Keep moving seat target locked to the live car while smoothly flying into the cabin
        const dx = curEye.x - prevSeatWorldRef.current.x;
        const dy = curEye.y - prevSeatWorldRef.current.y;
        const dz = curEye.z - prevSeatWorldRef.current.z;
        targetPos.current.copy(curEye);
        targetLook.current.x += dx;
        targetLook.current.y += dy;
        targetLook.current.z += dz;
        if (Math.abs(dYaw) > 1e-6) {
          _seatLookOffsetScratch.copy(targetLook.current).sub(targetPos.current).applyAxisAngle(_worldYAxis, dYaw);
          targetLook.current.copy(targetPos.current).add(_seatLookOffsetScratch);
        }
      } else {
        // Preserve manual mouse head-look direction from OrbitControls (-1), rotate cleanly by exact frame
        // dYaw + zero-drift dApexYaw, normalize to fixed 0.22m lever arm, and HARD-LOCK camera eye!
        _seatLookOffsetScratch.copy(controls.target).sub(camera.position);
        const lenSq = _seatLookOffsetScratch.lengthSq();
        if (lenSq < 1e-6) {
          computeSeatedLookOffset(seatedSeat, _seatLookOffsetScratch);
        }
        _seatLookOffsetScratch.normalize().multiplyScalar(0.22);
        const totalSeatYaw = dYaw + dApexYaw;
        if (Math.abs(totalSeatYaw) > 1e-6) {
          _seatLookOffsetScratch.applyAxisAngle(_worldYAxis, totalSeatYaw);
        }
        camera.position.copy(curEye);
        controls.target.copy(curEye).add(_seatLookOffsetScratch);
        targetPos.current.copy(curEye);
        targetLook.current.copy(controls.target);
        camera.lookAt(controls.target);
      }

      prevSeatWorldRef.current.copy(curEye);
      prevSeatYawRef.current = liveDriveMotion.yawRad;
      prevLaneXRef.current = liveDriveMotion.laneX;
      prevLaneYRef.current = liveDriveMotion.laneY;
    } else {
      const curLaneX = liveDriveMotion.laneX;
      const curLaneY = liveDriveMotion.laneY;
      const laneDeltaX = curLaneX - prevLaneXRef.current;
      const laneDeltaY = curLaneY - prevLaneYRef.current;
      if (Math.abs(laneDeltaX) > 1e-5 || Math.abs(laneDeltaY) > 1e-5) {
        camera.position.x += laneDeltaX;
        camera.position.y = Math.max(0.42, camera.position.y + laneDeltaY);
        controls.target.x += laneDeltaX;
        controls.target.y += laneDeltaY;
        targetPos.current.x += laneDeltaX;
        targetPos.current.y += laneDeltaY;
        targetLook.current.x += laneDeltaX;
        targetLook.current.y += laneDeltaY;
        prevLaneXRef.current = curLaneX;
        prevLaneYRef.current = curLaneY;
        dirtyControls = true;
      }
    }

    // Dynamic chase apex look-ahead + subtle outward corner swing in Night Highway
    const speedFactor = Math.min(1, stSpeed / 140);
    const desiredAimX =
      drivingMode === 'highway' && !isSeated && !st.crashed
        ? THREE.MathUtils.clamp(liveDriveMotion.lookAheadHeading * 5.0 * speedFactor, -3.2, 3.2)
        : 0;
    const desiredCamLagX =
      drivingMode === 'highway' && !isSeated && !st.crashed
        ? THREE.MathUtils.clamp(-liveDriveMotion.lateralG * 0.42, -0.58, 0.58)
        : 0;
    const aimAlpha = 1 - Math.exp(-4.2 * dt);
    const nextAimX = THREE.MathUtils.lerp(prevCurveAimXRef.current, desiredAimX, aimAlpha);
    const nextCamLagX = THREE.MathUtils.lerp(prevCurveCamLagXRef.current, desiredCamLagX, aimAlpha);
    const aimDeltaX = nextAimX - prevCurveAimXRef.current;
    const camLagDeltaX = nextCamLagX - prevCurveCamLagXRef.current;
    if (Math.abs(aimDeltaX) > 1e-5 || Math.abs(camLagDeltaX) > 1e-5) {
      controls.target.x += aimDeltaX;
      targetLook.current.x += aimDeltaX;
      camera.position.x += camLagDeltaX;
      targetPos.current.x += camLagDeltaX;
      prevCurveAimXRef.current = nextAimX;
      prevCurveCamLagXRef.current = nextCamLagX;
      dirtyControls = true;
    }

    // Zero-drift damped micro-rumble strictly OUTSIDE cabin (cockpit camera stays 100% rock-steady at 330 km/h!)
    const nowT = state.clock.elapsedTime;
    const highSpeedVib =
      drivingMode === 'highway' && !isSeated && !st.crashed
        ? Math.max(0, (stSpeed - 185) / 160) * 0.0085 + liveDriveMotion.barrierScrape * 0.022
        : 0;
    const crashVib =
      liveDriveMotion.crashShake > 0.01
        ? liveDriveMotion.crashShake * (isSeated ? 0.045 : 0.16)
        : 0;
    if (liveDriveMotion.crashShake > 0.01) {
      liveDriveMotion.crashShake = Math.max(0, liveDriveMotion.crashShake - dt * 2.4);
    }
    const totalVib = highSpeedVib + crashVib;
    const nextShakeX = totalVib > 1e-4 ? Math.sin(nowT * 42) * totalVib : 0;
    const nextShakeY = totalVib > 1e-4 ? Math.cos(nowT * 54) * totalVib * 0.65 : 0;
    const dShakeX = nextShakeX - prevShakeXRef.current;
    const dShakeY = nextShakeY - prevShakeYRef.current;
    if (Math.abs(dShakeX) > 1e-5 || Math.abs(dShakeY) > 1e-5) {
      // Translate BOTH camera & target together so viewing angle NEVER whips violently around short cabin pivots!
      camera.position.x += dShakeX;
      camera.position.y = Math.max(0.45, camera.position.y + dShakeY);
      controls.target.x += dShakeX;
      controls.target.y += dShakeY;
      prevShakeXRef.current = nextShakeX;
      prevShakeYRef.current = nextShakeY;
      if (isSeated) {
        camera.lookAt(controls.target);
      } else {
        dirtyControls = true;
      }
    }

    if (dirtyControls && !isSeated) {
      controls.update();
    }

    // Smoothly widen FOV inside cabin and progressively during high-speed highway runs (38° -> 46.5°)
    if (camera instanceof THREE.PerspectiveCamera) {
      const speedKick =
        drivingMode === 'highway' ? Math.min(8.5, Math.max(0, (stSpeed - 80) / 28)) : 0;
      const desiredFov = isSeated ? 64 : 38 + speedKick;
      if (Math.abs(camera.fov - desiredFov) > 0.1) {
        camera.fov = THREE.MathUtils.lerp(camera.fov, desiredFov, alpha);
        camera.updateProjectionMatrix();
      }
    }

    if (isTransitioningRef.current && !showroomTour) {
      camera.position.lerp(targetPos.current, alpha);
      controls.target.lerp(targetLook.current, alpha);
      if (isSeated) {
        camera.lookAt(controls.target);
      } else {
        controls.update();
      }

      if (
        camera.position.distanceTo(targetPos.current) < 0.012 &&
        controls.target.distanceTo(targetLook.current) < 0.012
      ) {
        if (isSeated) {
          camera.position.copy(targetPos.current);
          controls.target.copy(targetLook.current);
          camera.lookAt(controls.target);
        }
        isTransitioningRef.current = false;
      }
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping={!isSeated}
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
    left.position.set(0.66, 0.02, 22);
    const right = new THREE.Object3D();
    right.position.set(-0.66, 0.02, 22);
    return { left, right };
  }, []);

  useFrame(() => {
    if (rootRef.current) {
      const bank = liveDriveMotion.roadBankRad;
      rootRef.current.rotation.order = 'YXZ';
      rootRef.current.position.set(
        liveDriveMotion.laneX,
        liveDriveMotion.laneX * Math.sin(bank) + rideHeightMm / 1000,
        0,
      );
      rootRef.current.rotation.set(
        -liveDriveMotion.roadGradeRad,
        liveDriveMotion.yawRad,
        bank,
      );
    }
    // Adaptive curve-aiming Xenon beams illuminate upcoming highway bend apexes
    const curveAimX = THREE.MathUtils.clamp(liveDriveMotion.lookAheadHeading * 17.5, -9.5, 9.5);
    headlightTargets.left.position.x = 0.66 + curveAimX;
    headlightTargets.right.position.x = -0.66 + curveAimX;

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
    const isHighwayNow = useConfiguratorStore.getState().drivingMode === 'highway';
    const spotInt = flashPulse ? 145 : headlightsOn ? (isHighwayNow ? 64 : 24) : 0;
    if (leftHeadlightRef.current) leftHeadlightRef.current.intensity = spotInt;
    if (rightHeadlightRef.current) rightHeadlightRef.current.intensity = spotInt;
  }, -3);

  return (
    <group ref={rootRef}>
      <ExhaustFlames3D car={car} />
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
        angle={0.44}
        penumbra={0.62}
        decay={1.45}
        intensity={headlightsOn ? 24 : 0}
        distance={68}
        color="#e8f3ff"
      />
      <spotLight
        ref={rightHeadlightRef}
        position={[-0.64, 0.68, car.lengthMeters * 0.46]}
        target={headlightTargets.right}
        angle={0.44}
        penumbra={0.62}
        decay={1.45}
        intensity={headlightsOn ? 24 : 0}
        distance={68}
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

/**
 * Mutates Three.js Scene background & Fog in-place (ZERO destroy/recreate -> zero shader stall on venue switches!)
 */
function SceneAtmosphere({
  bgHex,
  fogNear,
  fogFar,
}: {
  bgHex: string;
  fogNear: number;
  fogFar: number;
}) {
  const { scene } = useThree();
  const bgRef = useRef<THREE.Color | null>(null);
  const fogRef = useRef<THREE.Fog | null>(null);

  useEffect(() => {
    if (!bgRef.current) {
      bgRef.current = new THREE.Color(bgHex);
      scene.background = bgRef.current;
    } else {
      bgRef.current.set(bgHex);
    }
    if (!fogRef.current) {
      fogRef.current = new THREE.Fog(bgHex, fogNear, fogFar);
      scene.fog = fogRef.current;
    } else {
      fogRef.current.color.set(bgHex);
      fogRef.current.near = fogNear;
      fogRef.current.far = fogFar;
    }
  }, [scene, bgHex, fogNear, fogFar]);

  return null;
}

const DIR_KEY_POS: [number, number, number] = [7, 11, 8];
const DIR_FILL_POS: [number, number, number] = [-7, 5, -6];
const SHADOW_MAP_SIZE: [number, number] = [1024, 1024];
const CABIN_DOME_POS: [number, number, number] = [0, 1.32, -0.25];
const LF_TOP_POS: [number, number, number] = [0, 7.5, 0];
const LF_TOP_ROT: [number, number, number] = [Math.PI / 2, 0, 0];
const LF_TOP_SCALE: [number, number, number] = [16, 7, 1];
const LF_RIGHT_POS: [number, number, number] = [7, 3.2, 2.5];
const LF_RIGHT_ROT: [number, number, number] = [0, -Math.PI / 2, 0];
const LF_RIGHT_SCALE: [number, number, number] = [10, 2.4, 1];
const LF_LEFT_POS: [number, number, number] = [-7, 3.2, -2.5];
const LF_LEFT_ROT: [number, number, number] = [0, Math.PI / 2, 0];
const LF_LEFT_SCALE: [number, number, number] = [10, 2.4, 1];

/** Baked ONCE per qualityMode — completely isolated from car, venue, seat, and menu changes! */
const StudioEnvironment = memo(function StudioEnvironment({ isUltra }: { isUltra: boolean }) {
  return (
    <Environment resolution={isUltra ? 256 : 128} frames={1}>
      <Lightformer
        form="rect"
        intensity={1.55}
        position={LF_TOP_POS}
        rotation={LF_TOP_ROT}
        scale={LF_TOP_SCALE}
        color="#edf4ff"
      />
      <Lightformer
        form="rect"
        intensity={1.3}
        position={LF_RIGHT_POS}
        rotation={LF_RIGHT_ROT}
        scale={LF_RIGHT_SCALE}
        color="#dcecff"
      />
      <Lightformer
        form="rect"
        intensity={1.12}
        position={LF_LEFT_POS}
        rotation={LF_LEFT_ROT}
        scale={LF_LEFT_SCALE}
        color="#fff1e2"
      />
    </Environment>
  );
});

/** Isolated Bloom post-processing pass — NEVER reconciles on car, venue, or menu switches! */
const StudioPostProcessing = memo(function StudioPostProcessing({
  isUltra,
  nightMode,
}: {
  isUltra: boolean;
  nightMode: boolean;
}) {
  return (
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
  );
});

/** Isolated cabin dome light — subscribing to seatedSeat here prevents full-scene re-renders when sitting! */
const CabinDomeLight = memo(function CabinDomeLight({ nightMode }: { nightMode: boolean }) {
  const seatedSeat = useConfiguratorStore((s) => s.seatedSeat);
  return (
    <pointLight
      position={CABIN_DOME_POS}
      intensity={seatedSeat !== 'none' ? (nightMode ? 1.65 : 0.85) : 0}
      distance={3.0}
      color="#ffe9ce"
    />
  );
});

/**
 * Isolated active vehicle stage — car switches ONLY re-render this leaf, leaving lights,
 * environment HDRI, postprocessing, camera rig, weather, and all 5 venues 100% untouched!
 */
const ActiveCarStage = memo(function ActiveCarStage() {
  const activeCarId = useConfiguratorStore((s) => s.activeCarId);
  const glbUrl = useConfiguratorStore((s) => s.glbUrl);
  const glbName = useConfiguratorStore((s) => s.glbName);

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

  return (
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
  );
});

export function StudioScene() {
  const nightMode = useConfiguratorStore((s) => s.nightMode);
  const qualityMode = useConfiguratorStore((s) => s.qualityMode);
  const venueId = useConfiguratorStore((s) => s.venueId);
  const weatherMode = useConfiguratorStore((s) => s.weatherMode);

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
      <SceneAtmosphere bgHex={bgHex} fogNear={fogNear} fogFar={fogFar} />

      {/* Use direct props (NEVER inline args=[]) so Three.js mutates lights in-place with ZERO dispose/recreate! */}
      <hemisphereLight
        color={isWhiteStudio ? '#ffffff' : effectiveNight ? '#3b5c94' : '#cbe4ff'}
        groundColor={isWhiteStudio ? '#d4dae4' : effectiveNight ? '#141923' : '#5e6875'}
        intensity={isWhiteStudio ? 1.15 : effectiveNight ? 0.58 : 0.85}
      />
      <directionalLight
        position={DIR_KEY_POS}
        intensity={isWhiteStudio ? 1.85 : effectiveNight ? 1.18 : 2.35}
        castShadow={isUltra}
        shadow-mapSize={SHADOW_MAP_SIZE}
        shadow-bias={-0.0004}
        color={isWhiteStudio ? '#ffffff' : effectiveNight ? '#b9d4ff' : '#fff8ec'}
      />
      <directionalLight
        position={DIR_FILL_POS}
        intensity={isWhiteStudio ? 1.1 : effectiveNight ? 0.65 : 0.7}
        color={isWhiteStudio ? '#f4f8ff' : effectiveNight ? '#ffcf96' : '#d6e8ff'}
      />

      <CabinDomeLight nightMode={nightMode} />
      <StudioEnvironment isUltra={isUltra} />

      {/* Venues, Weather & Permanent Vehicle Lights live OUTSIDE car Suspense -> ZERO blank flash & ZERO shader recompile! */}
      <StudioVenues
        venueId={venueId}
        weatherMode={weatherMode}
        nightMode={effectiveNight}
        qualityMode={qualityMode}
      />
      <WeatherEffects3D weatherMode={weatherMode} nightMode={effectiveNight} />
      <VehicleLightRig />

      <ActiveCarStage />

      <CameraRig />
      <PhotoCaptureBridge />

      <StudioPostProcessing isUltra={isUltra} nightMode={nightMode} />
    </Canvas>
  );
}
