import { memo, Suspense, useDeferredValue, useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Bloom, EffectComposer, ToneMapping } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { getCarById } from '../config/bmwFleet';
import { getCameraPreset, getSeatPreset, type SeatId } from '../config/e60Config';
import {
  isRoadDrivingMode,
  liveDriveMotion,
  livePerfStats,
  useConfiguratorStore,
  type ActiveMenuTab,
  type ActiveTuningSubTab,
  type TimeOfDay,
} from '../store/useConfiguratorStore';
import { ProceduralBmwModel } from './ProceduralBmwModel';
import { GlbE60Model } from './GlbE60Model';
import { StudioVenues, type SceneVenueId } from './components/StudioVenues';
import { WeatherEffects3D } from './components/WeatherEffects3D';
import { DrivingVfx3D } from './components/DrivingVfx3D';
import { GhostCarStage } from './components/GhostCarStage';
import { ShowroomCharacter } from './components/ShowroomCharacter';
import { upgradeFlatSceneMaterials } from './pbrTextures';

const CANVAS_DPR: [number, number] = [1, 1.25];

const CANVAS_CAMERA_CONFIG = {
  position: [5.05, 1.68, 6.25] as [number, number, number],
  fov: 40,
  near: 0.04,
  far: 420,
};

const CANVAS_GL_CONFIG = {
  antialias: true,
  powerPreference: 'high-performance' as const,
  stencil: false,
  depth: true,
  toneMapping: THREE.ACESFilmicToneMapping,
  toneMappingExposure: 1.1,
  outputColorSpace: THREE.SRGBColorSpace,
};

const CANVAS_STYLE = { width: '100%', height: '100%' } as const;

const _sprungEulerScratch = new THREE.Euler(0, 0, 0, 'XYZ');
const _rootEulerScratch = new THREE.Euler(0, 0, 0, 'YXZ');
const _seatLookOffsetScratch = new THREE.Vector3();
const _hoodLookScratch = new THREE.Vector3();
const _chasePosScratch = new THREE.Vector3();
const _chaseLookScratch = new THREE.Vector3();
const _worldYAxis = new THREE.Vector3(0, 1, 0);

function shortestAngleDiff(from: number, to: number): number {
  let diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function lerpAngle(from: number, to: number, t: number): number {
  return from + shortestAngleDiff(from, to) * t;
}

/**
 * Transforms a vehicle-local point into exact 3D world space matching GlbE60Model's
 * two-level hierarchy (`sprungRef` XYZ Euler + sprungY inside `vehicleRootRef` YXZ Euler + world x/y/z).
 */
function computeVehiclePointWorld(
  lx: number,
  ly: number,
  lz: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  out.set(lx, ly, lz);
  _sprungEulerScratch.set(liveDriveMotion.pitchRad, 0, liveDriveMotion.rollRad, 'XYZ');
  out.applyEuler(_sprungEulerScratch);
  out.y += liveDriveMotion.sprungY;
  _rootEulerScratch.set(
    liveDriveMotion.rootRotX,
    liveDriveMotion.heading,
    liveDriveMotion.rootRotZ,
    'YXZ',
  );
  out.applyEuler(_rootEulerScratch);
  out.x += liveDriveMotion.x;
  out.y += liveDriveMotion.y;
  out.z += liveDriveMotion.z;
  return out;
}

/**
 * Computes exact world-space seat eye position matching GlbE60Model's two-level hierarchy.
 */
function computeSeatedWorldEye(
  seatId: Exclude<SeatId, 'none'>,
  out: THREE.Vector3,
): THREE.Vector3 {
  const seat = getSeatPreset(seatId);
  return computeVehiclePointWorld(
    seat.eyePosition[0],
    seat.eyePosition[1],
    seat.eyePosition[2],
    out,
  );
}

/** Rotates local seat look offset by the car's current yaw so driver always faces straight over the steering wheel */
function computeSeatedLookOffset(
  seatId: Exclude<SeatId, 'none'>,
  out: THREE.Vector3,
  reverseLook = false,
): THREE.Vector3 {
  const seat = getSeatPreset(seatId);
  out.set(
    seat.lookDirection[0] - seat.eyePosition[0],
    seat.lookDirection[1] - seat.eyePosition[1],
    seat.lookDirection[2] - seat.eyePosition[2],
  );
  if (reverseLook) {
    out.z = -Math.abs(out.z || 0.22);
    out.x = -out.x;
    out.y = Math.max(0.015, out.y + 0.02);
  }
  out.applyAxisAngle(_worldYAxis, liveDriveMotion.heading);
  return out;
}

interface MenuCameraPose {
  pos: [number, number, number];
  target: [number, number, number];
}

function getMenuCameraPose(tab: ActiveMenuTab, sub: ActiveTuningSubTab): MenuCameraPose {
  if (tab === 'garage') {
    // Ev Garajı (13.6m x 11m x 3.6m, Z: ±5.5): ön duvar içinde 0.65m güvenli payla geniş 3/4 açı — araç ortada, kapı, lastikler & raflar kadrajda
    return { pos: [-2.25, 1.25, 4.85], target: [0.25, 0.78, -0.25] };
  }
  if (tab === 'tuning') {
    switch (sub) {
      case 'motor':
        return { pos: [2.2, 1.55, 3.4], target: [0, 0.85, 1.3] };
      case 'wheels':
        return { pos: [-2.8, 0.75, 1.6], target: [-0.8, 0.45, 1.35] };
      case 'spoiler':
      case 'exhaust':
        return { pos: [3.6, 1.25, -4.8], target: [0, 0.75, -1.2] };
      case 'optics':
        // Far & Optik: doğrudan aracın önünden farlara bakan açı
        return { pos: [0.0, 1.05, 5.1], target: [0, 0.72, 1.4] };
      case 'paint':
        // 1. görsel (Tamirci / Boya): geniş 3/4 ön-sağ açı — tüm araç kadrajda, solda Boya Kabini, üst ortada CUSTOMS tabelası & iki lift direği
        return { pos: [-3.55, 2.17, 6.57], target: [-0.25, 0.75, -0.35] };
      case 'inspect':
        return { pos: [4.2, 1.65, 4.4], target: [0, 0.78, 0.1] };
    }
  }
  if (tab === 'map') {
    return { pos: [6.8, 3.4, 6.2], target: [0, 0.6, 0] };
  }
  if (tab === 'settings') {
    return { pos: [5.0, 1.85, 5.2], target: [0, 0.7, 0] };
  }
  // Ana Ekran ('none'): geniş 3/4 ön-sağ kahraman açısı
  return { pos: [5.4, 2.0, 5.8], target: [0, 0.7, 0] };
}

const CameraRig = memo(function CameraRig({ effectiveVenue }: { effectiveVenue: SceneVenueId }) {
  const cameraView = useConfiguratorStore((s) => s.cameraView);
  const cameraFocusNonce = useConfiguratorStore((s) => s.cameraFocusNonce);
  const activeMenuTab = useConfiguratorStore((s) => s.activeMenuTab);
  const activeTuningSubTab = useConfiguratorStore((s) => s.activeTuningSubTab);
  const driveCameraMode = useConfiguratorStore((s) => s.driveCameraMode);
  const seatedSeat = useConfiguratorStore((s) => s.seatedSeat);
  const showroomTour = useConfiguratorStore((s) => s.showroomTour);
  const drivingMode = useConfiguratorStore((s) => s.drivingMode);
  const highwayResetNonce = useConfiguratorStore((s) => s.highwayResetNonce);
  const cameraSensitivity = useConfiguratorStore((s) => s.cameraSensitivity);

  const controlsRef = useRef<OrbitControlsImpl>(null);
  const isTransitioningRef = useRef(false);
  const isUserDraggingRef = useRef(false);
  const lastManualCamNonceRef = useRef(cameraFocusNonce);
  const targetPos = useRef(new THREE.Vector3(5.4, 2.0, 5.8));
  const targetLook = useRef(new THREE.Vector3(0, 0.7, 0));
  const prevCarPosRef = useRef(new THREE.Vector3());
  const chaseHeadingRef = useRef(0);
  const chaseGradeRef = useRef(0);
  const dynDistOffsetRef = useRef(0);
  const dynFovOffsetRef = useRef(0);
  const driftCamSwingRef = useRef(0);
  const prevSeatWorldRef = useRef(new THREE.Vector3());
  const prevSeatYawRef = useRef(0);
  const prevSeatApexYawRef = useRef(0);
  const prevLookBackRef = useRef(false);
  const savedCockpitLookDirRef = useRef(new THREE.Vector3(0, -0.02, 0.22));
  const seatVecScratchRef = useRef(new THREE.Vector3());
  const prevShakeXRef = useRef(0);
  const prevShakeYRef = useRef(0);
  const { camera } = useThree();

  const isRoad = isRoadDrivingMode(drivingMode);
  const isSeated = seatedSeat !== 'none';
  const isHood = !isSeated && driveCameraMode === 'hood';
  const isChase =
    !isSeated && isRoad && (driveCameraMode === 'chase_near' || driveCameraMode === 'chase_far');
  const isOrbit = !isSeated && !isHood && !isChase;

  useEffect(() => {
    const cx = liveDriveMotion.x;
    const cy = liveDriveMotion.y;
    const cz = liveDriveMotion.z;
    const heading = liveDriveMotion.heading;
    prevSeatApexYawRef.current = 0;
    prevShakeXRef.current = 0;
    prevShakeYRef.current = 0;
    prevCarPosRef.current.set(cx, cy, cz);
    chaseHeadingRef.current = heading;
    chaseGradeRef.current = -liveDriveMotion.rootRotX;
    dynDistOffsetRef.current = 0;
    dynFovOffsetRef.current = 0;
    driftCamSwingRef.current = 0;

    if (seatedSeat !== 'none') {
      const eyeW = computeSeatedWorldEye(seatedSeat, seatVecScratchRef.current);
      const lookOff = computeSeatedLookOffset(seatedSeat, _seatLookOffsetScratch);
      prevSeatWorldRef.current.copy(eyeW);
      prevSeatYawRef.current = heading;
      savedCockpitLookDirRef.current.copy(lookOff);
      targetPos.current.copy(eyeW);
      targetLook.current.copy(eyeW).add(lookOff);
      // Instant snap inside road driving so cycling C -> Cockpit never clips through windshield glass
      if (isRoad) {
        camera.position.copy(eyeW);
        if (controlsRef.current) {
          controlsRef.current.target.copy(targetLook.current);
        }
        camera.lookAt(targetLook.current);
        isTransitioningRef.current = false;
      } else {
        isTransitioningRef.current = true;
      }
      return;
    }

    if (driveCameraMode === 'hood') {
      const eyeW = computeVehiclePointWorld(0, 1.16, 0.44, seatVecScratchRef.current);
      _hoodLookScratch.set(0, -0.055, 12.0).applyAxisAngle(_worldYAxis, heading);
      targetPos.current.copy(eyeW);
      targetLook.current.copy(eyeW).add(_hoodLookScratch);
      camera.position.copy(eyeW);
      if (controlsRef.current) {
        controlsRef.current.target.copy(targetLook.current);
      }
      camera.lookAt(targetLook.current);
      isTransitioningRef.current = false;
      return;
    }

    if (isRoad && (driveCameraMode === 'chase_near' || driveCameraMode === 'chase_far')) {
      const far = driveCameraMode === 'chase_far';
      const dist = far ? 7.4 : 5.35;
      const height = far ? 2.38 : 1.82;
      const lookAhead = far ? 3.2 : 2.5;
      const lookY = far ? 0.88 : 0.8;
      const sinH = Math.sin(heading);
      const cosH = Math.cos(heading);
      targetPos.current.set(cx - sinH * dist, cy + height, cz - cosH * dist);
      targetLook.current.set(cx + sinH * lookAhead, cy + lookY, cz + cosH * lookAhead);
      camera.position.copy(targetPos.current);
      if (controlsRef.current) {
        controlsRef.current.target.copy(targetLook.current);
      }
      camera.lookAt(targetLook.current);
      isTransitioningRef.current = false;
      return;
    }

    if (isRoad && driveCameraMode === 'orbit') {
      const sinH = Math.sin(heading);
      const cosH = Math.cos(heading);
      const ox = 3.85 * cosH + 4.45 * sinH;
      const oz = -3.85 * sinH + 4.45 * cosH;
      targetPos.current.set(cx + ox, cy + 1.72, cz + oz);
      targetLook.current.set(cx, cy + 0.72, cz);
      isTransitioningRef.current = true;
      return;
    }

    // Manual camera cycle button (setCameraView) overrides menu pose when explicitly triggered
    if (cameraFocusNonce !== lastManualCamNonceRef.current) {
      lastManualCamNonceRef.current = cameraFocusNonce;
      const preset = getCameraPreset(cameraView);
      targetPos.current.set(preset.position[0] + cx, preset.position[1] + cy, preset.position[2] + cz);
      targetLook.current.set(preset.target[0] + cx, preset.target[1] + cy, preset.target[2] + cz);
      isTransitioningRef.current = true;
      return;
    }

    // Dramatic per-tab / per-tuning-subtab camera choreography!
    const pose = getMenuCameraPose(activeMenuTab, activeTuningSubTab);
    targetPos.current.set(pose.pos[0] + cx, pose.pos[1] + cy, pose.pos[2] + cz);
    targetLook.current.set(pose.target[0] + cx, pose.target[1] + cy, pose.target[2] + cz);
    isTransitioningRef.current = true;
  }, [
    camera,
    cameraView,
    cameraFocusNonce,
    activeMenuTab,
    activeTuningSubTab,
    seatedSeat,
    driveCameraMode,
    drivingMode,
    highwayResetNonce,
    isRoad,
  ]);

  useFrame((state, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;
    const dt = Math.min(delta, 0.05);
    const alpha = 1 - Math.exp(-6.0 * dt);
    let dirtyControls = false;

    const st = useConfiguratorStore.getState();
    const isRoadActive = isRoadDrivingMode(drivingMode);
    const stSpeed = Math.abs(isRoadActive ? liveDriveMotion.speedKmh : st.speedKmh);
    const lookBack = liveDriveMotion.lookBackActive;
    const nowT = state.clock.elapsedTime;
    const cx = liveDriveMotion.x;
    const cy = liveDriveMotion.y;
    const cz = liveDriveMotion.z;
    const heading = liveDriveMotion.heading;

    // Decay impact shake monotonically inside camera frame
    if (liveDriveMotion.crashShake > 0.01) {
      liveDriveMotion.crashShake = Math.max(0, liveDriveMotion.crashShake - dt * 2.4);
    }

    // 1. COCKPIT / SEATED CAMERA (driver eye level, live Cluster, subtle yaw-rate look-to-apex, B look-back)
    if (seatedSeat !== 'none') {
      const curEye = computeSeatedWorldEye(seatedSeat, seatVecScratchRef.current);
      const dYaw = shortestAngleDiff(prevSeatYawRef.current, heading);

      const apexSpeedScale = Math.min(1, stSpeed / 110);
      const desiredApexYaw =
        isRoadActive && !st.crashed && !isTransitioningRef.current && !lookBack
          ? THREE.MathUtils.clamp(liveDriveMotion.yawRate * 0.095 * apexSpeedScale, -0.065, 0.065)
          : 0;
      const apexAlpha = 1 - Math.exp(-5.2 * dt);
      const nextApexYaw = THREE.MathUtils.lerp(prevSeatApexYawRef.current, desiredApexYaw, apexAlpha);
      const dApexYaw = nextApexYaw - prevSeatApexYawRef.current;
      prevSeatApexYawRef.current = nextApexYaw;

      if (lookBack) {
        if (!prevLookBackRef.current) {
          savedCockpitLookDirRef.current.copy(controls.target).sub(camera.position);
          if (savedCockpitLookDirRef.current.lengthSq() < 1e-6) {
            computeSeatedLookOffset(seatedSeat, savedCockpitLookDirRef.current, false);
          }
        }
        computeSeatedLookOffset(seatedSeat, _seatLookOffsetScratch, true);
        _seatLookOffsetScratch.normalize().multiplyScalar(0.22);
        camera.position.copy(curEye);
        controls.target.copy(curEye).add(_seatLookOffsetScratch);
        camera.lookAt(controls.target);
        isTransitioningRef.current = false;
      } else if (isTransitioningRef.current) {
        const dx = curEye.x - prevSeatWorldRef.current.x;
        const dy = curEye.y - prevSeatWorldRef.current.y;
        const dz = curEye.z - prevSeatWorldRef.current.z;
        targetPos.current.copy(curEye);
        targetLook.current.x += dx;
        targetLook.current.y += dy;
        targetLook.current.z += dz;
        if (Math.abs(dYaw) > 1e-6) {
          _seatLookOffsetScratch
            .copy(targetLook.current)
            .sub(targetPos.current)
            .applyAxisAngle(_worldYAxis, dYaw);
          targetLook.current.copy(targetPos.current).add(_seatLookOffsetScratch);
        }
      } else {
        if (prevLookBackRef.current) {
          _seatLookOffsetScratch.copy(savedCockpitLookDirRef.current);
        } else {
          _seatLookOffsetScratch.copy(controls.target).sub(camera.position);
        }
        if (_seatLookOffsetScratch.lengthSq() < 1e-6) {
          computeSeatedLookOffset(seatedSeat, _seatLookOffsetScratch, false);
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
      prevSeatYawRef.current = heading;
      prevCarPosRef.current.set(cx, cy, cz);
    } else if (isHood) {
      // 2. HOOD CAMERA (world-space vehicle-locked, hood reflections, high-speed sensation)
      const eyeLocalY = lookBack ? 1.38 : 1.16;
      const eyeLocalZ = lookBack ? -0.35 : 0.44;
      const curEye = computeVehiclePointWorld(0, eyeLocalY, eyeLocalZ, seatVecScratchRef.current);
      // Zero continuous low/mid-speed camera shake; imperceptible <=1.2 mm micro-buzz only above 240 km/h, full shake on barrier impact!
      const speedVib =
        isRoadActive && !st.crashed
          ? Math.min(0.0012, Math.max(0, (stSpeed - 240) / 160) * 0.0012) +
            liveDriveMotion.barrierScrape * 0.008
          : 0;
      const impactVib = liveDriveMotion.crashShake * 0.048;
      const totalVib = speedVib + impactVib;
      const vibX = totalVib > 1e-4 ? Math.sin(nowT * 46) * totalVib : 0;
      const vibY = totalVib > 1e-4 ? Math.cos(nowT * 58) * totalVib * 0.6 : 0;

      const aimYaw = lookBack
        ? heading + Math.PI
        : heading + THREE.MathUtils.clamp(liveDriveMotion.yawRate * 0.06, -0.075, 0.075);
      // Match longitudinal road slope pitch so uphill climbs rise cleanly across the hood!
      const hoodGradeY = Math.sin(-liveDriveMotion.rootRotX) * (lookBack ? -12.0 : 12.0);
      _hoodLookScratch
        .set(0, (lookBack ? -0.04 : -0.055) + hoodGradeY, 12.0)
        .applyAxisAngle(_worldYAxis, aimYaw);

      camera.position.set(curEye.x + vibX, curEye.y + vibY, curEye.z);
      controls.target.copy(camera.position).add(_hoodLookScratch);
      camera.lookAt(controls.target);
      prevCarPosRef.current.set(cx, cy, cz);
    } else if (isChase) {
      // 3. ICONIC FORZA HORIZON 5 CHASE CAMERA (70% velocity vector + 30% heading, accel/brake spring offset & drift side profile!)
      const isFar = driveCameraMode === 'chase_far';
      const baseDist = isFar ? 7.4 : 5.35;
      const height = isFar ? 2.38 : 1.82;
      const lookAhead = isFar ? 3.2 : 2.5;
      const lookY = isFar ? 0.88 : 0.8;

      const planarSpeed = Math.hypot(liveDriveMotion.vx, liveDriveMotion.vz);
      const isMovingForward = planarSpeed > 2.2 && liveDriveMotion.vLong > 1.0;

      const driftIntensity = liveDriveMotion.driftIntensity;
      const driftAngle = isMovingForward ? liveDriveMotion.driftAngleRad : 0;

      // Exact FH5 blend: 70% velocity vector + 30% vehicle heading smoothly ramped above walking speed
      let targetChaseH = heading;
      let fwdBlend = 0;
      if (isMovingForward) {
        const velHeading = Math.atan2(liveDriveMotion.vx, liveDriveMotion.vz);
        const speedT = THREE.MathUtils.clamp((planarSpeed - 2.2) / 6.8, 0, 1);
        fwdBlend = speedT * speedT * (3 - 2 * speedT);
        targetChaseH = lerpAngle(heading, velHeading, 0.7 * fwdBlend);
      }

      // Spring-damper (1 - exp(-k * dt)): silky smooth follow that opens slightly during drifts & centers jitter-free on exit
      const headingStiffness = isMovingForward
        ? THREE.MathUtils.lerp(5.8, 3.6, Math.min(1, driftIntensity + Math.abs(driftAngle) * 1.2))
        : 3.6;
      chaseHeadingRef.current = lerpAngle(
        chaseHeadingRef.current,
        targetChaseH,
        1 - Math.exp(-headingStiffness * dt),
      );

      // Dynamic acceleration lean-back / braking lean-in distance & FOV offsets (zero allocation!)
      const clampedLongG = THREE.MathUtils.clamp(liveDriveMotion.longG, -1.6, 1.6);
      const targetDynDist =
        clampedLongG >= 0
          ? Math.min(0.56, clampedLongG * 0.42)
          : Math.max(-0.42, clampedLongG * 0.30);
      const targetDynFov =
        clampedLongG >= 0
          ? Math.min(4.2, clampedLongG * 3.1)
          : Math.max(-2.0, clampedLongG * 1.6);
      const dynSpringAlpha = 1 - Math.exp(-5.4 * dt);
      dynDistOffsetRef.current += (targetDynDist - dynDistOffsetRef.current) * dynSpringAlpha;
      dynFovOffsetRef.current += (targetDynFov - dynFovOffsetRef.current) * dynSpringAlpha;

      // Subtle FH5 outward lateral drift swing showcasing side profile, opposite-lock front wheels & rear tire smoke!
      const targetDriftSwing =
        THREE.MathUtils.clamp(Math.sin(driftAngle) * 1.12, -0.76, 0.76) * fwdBlend;
      driftCamSwingRef.current +=
        (targetDriftSwing - driftCamSwingRef.current) * (1 - Math.exp(-4.8 * dt));

      // Smoothly adapt chase camera pitch to longitudinal road grade (-rootRotX > 0 = uphill in travel direction!)
      const targetTravelGrade = THREE.MathUtils.clamp(-liveDriveMotion.rootRotX, -0.14, 0.14);
      chaseGradeRef.current = THREE.MathUtils.lerp(
        chaseGradeRef.current,
        targetTravelGrade,
        1 - Math.exp(-4.5 * dt),
      );
      const sinGrade = Math.sin(chaseGradeRef.current);

      if (lookBack) {
        const sinH = Math.sin(heading);
        const cosH = Math.cos(heading);
        camera.position.set(
          cx + sinH * baseDist * 0.94,
          cy + height * 0.94 + sinGrade * baseDist * 0.55,
          cz + cosH * baseDist * 0.94,
        );
        controls.target.set(
          cx - sinH * 2.5,
          cy + lookY - sinGrade * 2.5 * 0.85,
          cz - cosH * 2.5,
        );
        camera.lookAt(controls.target);
      } else {
        const camH = chaseHeadingRef.current;
        const sinC = Math.sin(camH);
        const cosC = Math.cos(camH);
        const sinCar = Math.sin(heading);
        const cosCar = Math.cos(heading);

        // Zero continuous wobble below 240 km/h; at 240+ km/h cap imperceptibly at <=1.5 mm; real shake only on barrier impact!
        const highSpeedVib = !st.crashed
          ? Math.min(0.0015, Math.max(0, (stSpeed - 240) / 160) * 0.0015) +
            liveDriveMotion.barrierScrape * 0.014
          : 0;
        const crashVib = liveDriveMotion.crashShake * 0.14;
        const totalVib = highSpeedVib + crashVib;
        const vibLat = totalVib > 1e-4 ? Math.sin(nowT * 44) * totalVib : 0;
        const vibY = totalVib > 1e-4 ? Math.cos(nowT * 56) * totalVib * 0.65 : 0;
        const vibX = vibLat * cosC;
        const vibZ = -vibLat * sinC;

        const speedPullback = Math.min(0.65, Math.max(0, (stSpeed - 170) / 220));
        const driftPullback = driftIntensity * 0.42;
        const effDist = Math.max(
          3.8,
          baseDist + speedPullback + driftPullback + dynDistOffsetRef.current,
        );

        // Lateral swing vector perpendicular to camH (+left = (cosC, -sinC))
        const swingX = driftCamSwingRef.current * cosC;
        const swingZ = -driftCamSwingRef.current * sinC;

        // Uphill (+sinGrade): rear camera drops gently along ascending road plane & look target climbs with the road
        const camGradeOffsetY = -sinGrade * effDist * 0.68;
        const lookGradeOffsetY = sinGrade * lookAhead * 1.12;

        _chasePosScratch.set(
          cx - sinC * effDist + swingX + vibX,
          cy + Math.max(1.05, height + camGradeOffsetY) + vibY,
          cz - cosC * effDist + swingZ + vibZ,
        );
        _chaseLookScratch.set(
          cx + sinCar * lookAhead + swingX * 0.22 + vibX * 0.45,
          cy + lookY + lookGradeOffsetY + vibY * 0.45,
          cz + cosCar * lookAhead + swingZ * 0.22 + vibZ * 0.45,
        );

        const distSq = camera.position.distanceToSquared(_chasePosScratch);
        const snapNow = prevLookBackRef.current || distSq > 900;
        const posAlpha = snapNow ? 1 : 1 - Math.exp(-11.8 * dt);
        const lookAlpha = snapNow ? 1 : 1 - Math.exp(-14.5 * dt);
        camera.position.lerp(_chasePosScratch, posAlpha);
        controls.target.lerp(_chaseLookScratch, lookAlpha);
        camera.lookAt(controls.target);
      }

      prevCarPosRef.current.set(cx, cy, cz);
    } else {
      // 4. FREE / PHOTO ORBIT MODE & STATIC SHOWROOM (tracks moving vehicle anywhere in 3D world)
      const dx = cx - prevCarPosRef.current.x;
      const dy = cy - prevCarPosRef.current.y;
      const dz = cz - prevCarPosRef.current.z;
      if (Math.abs(dx) > 1e-5 || Math.abs(dy) > 1e-5 || Math.abs(dz) > 1e-5) {
        camera.position.x += dx;
        camera.position.y += dy;
        camera.position.z += dz;
        controls.target.x += dx;
        controls.target.y += dy;
        controls.target.z += dz;
        targetPos.current.x += dx;
        targetPos.current.y += dy;
        targetPos.current.z += dz;
        targetLook.current.x += dx;
        targetLook.current.y += dy;
        targetLook.current.z += dz;
        prevCarPosRef.current.set(cx, cy, cz);
        dirtyControls = true;
      }

      const crashVib = liveDriveMotion.crashShake > 0.01 ? liveDriveMotion.crashShake * 0.14 : 0;
      const nextShakeX = crashVib > 1e-4 ? Math.sin(nowT * 42) * crashVib : 0;
      const nextShakeY = crashVib > 1e-4 ? Math.cos(nowT * 54) * crashVib * 0.65 : 0;
      const dShakeX = nextShakeX - prevShakeXRef.current;
      const dShakeY = nextShakeY - prevShakeYRef.current;
      if (Math.abs(dShakeX) > 1e-5 || Math.abs(dShakeY) > 1e-5) {
        camera.position.x += dShakeX;
        camera.position.y += dShakeY;
        controls.target.x += dShakeX;
        controls.target.y += dShakeY;
        prevShakeXRef.current = nextShakeX;
        prevShakeYRef.current = nextShakeY;
        dirtyControls = true;
      }

      if (dirtyControls && !isUserDraggingRef.current) {
        controls.update();
      }
    }

    prevLookBackRef.current = lookBack;

    // Speed-sensitive FOV with subtle 180+ km/h widening
    if (camera instanceof THREE.PerspectiveCamera) {
      const baseSpeedKick = isRoadActive ? Math.min(5.5, Math.max(0, (stSpeed - 65) / 36)) : 0;
      const highSpeedKick = isRoadActive ? Math.min(4.8, Math.max(0, (stSpeed - 180) / 36)) : 0;
      let desiredFov = 38 + (isRoadActive ? baseSpeedKick * 0.5 : 0);
      if (isSeated) {
        desiredFov = 64 + highSpeedKick * 0.45;
      } else if (isHood) {
        desiredFov = 52 + baseSpeedKick * 0.85 + highSpeedKick;
      } else if (isChase) {
        desiredFov =
          (driveCameraMode === 'chase_far' ? 42 : 39) +
          baseSpeedKick +
          highSpeedKick +
          dynFovOffsetRef.current;
      }
      if (Math.abs(camera.fov - desiredFov) > 0.08) {
        camera.fov = THREE.MathUtils.lerp(camera.fov, desiredFov, alpha);
        camera.updateProjectionMatrix();
      }
    }

    const wantAutoRotate =
      isOrbit && (showroomTour || (!isRoadActive && activeMenuTab === 'none'));

    if (isTransitioningRef.current && (isSeated || isOrbit)) {
      // Disable OrbitControls autoRotate during lerp so it NEVER fights the camera transition!
      controls.autoRotate = false;
      camera.position.lerp(targetPos.current, alpha);
      controls.target.lerp(targetLook.current, alpha);
      if (isSeated) {
        camera.lookAt(controls.target);
      } else {
        controls.update();
      }

      if (
        camera.position.distanceTo(targetPos.current) < 0.015 &&
        controls.target.distanceTo(targetLook.current) < 0.015
      ) {
        camera.position.copy(targetPos.current);
        controls.target.copy(targetLook.current);
        if (isSeated) {
          camera.lookAt(controls.target);
        } else {
          controls.update();
        }
        isTransitioningRef.current = false;
      }
    } else if (isOrbit) {
      controls.autoRotate = wantAutoRotate;
      controls.autoRotateSpeed = showroomTour ? 0.95 : 0.48;
    }

    // Prevent camera from ever clipping through indoor walls, ceiling, shelves, or lift posts!
    if (!isRoadActive && !isSeated) {
      if (effectiveVenue === 'home_garage') {
        camera.position.x = THREE.MathUtils.clamp(camera.position.x, -6.1, 6.1);
        camera.position.y = THREE.MathUtils.clamp(camera.position.y, 0.35, 3.25);
        camera.position.z = THREE.MathUtils.clamp(camera.position.z, -4.9, 4.95);
      } else if (effectiveVenue === 'mechanic_shop') {
        camera.position.x = THREE.MathUtils.clamp(camera.position.x, -7.5, 7.5);
        camera.position.y = THREE.MathUtils.clamp(camera.position.y, 0.35, 4.65);
        camera.position.z = THREE.MathUtils.clamp(camera.position.z, -6.8, 6.8);
        // Keep orbit camera clear of the two 2-post lift columns at (±2.25, z=-0.35)
        if (camera.position.y < 4.15) {
          for (let side = -1; side <= 1; side += 2) {
            const postX = side * 2.25;
            const postZ = -0.35;
            const dx = camera.position.x - postX;
            const dz = camera.position.z - postZ;
            const dSq = dx * dx + dz * dz;
            const minR = 0.56;
            if (dSq < minR * minR) {
              const d = Math.sqrt(dSq) || 0.001;
              camera.position.x = postX + (dx / d) * minR;
              camera.position.z = postZ + (dz / d) * minR;
            }
          }
        }
      }
    }
  });

  const orbitMaxDistance =
    effectiveVenue === 'home_garage'
      ? 6.0
      : effectiveVenue === 'mechanic_shop'
        ? 8.0
        : 11.5;

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enabled={isOrbit || isSeated}
      enableDamping={isOrbit}
      dampingFactor={0.07}
      enablePan={false}
      enableZoom={isOrbit}
      autoRotate={isOrbit && (showroomTour || (!isRoad && activeMenuTab === 'none'))}
      autoRotateSpeed={showroomTour ? 0.95 : 0.48}
      rotateSpeed={(isSeated ? -0.45 : 0.75) * cameraSensitivity}
      minDistance={isSeated ? 0.05 : 2.4}
      maxDistance={isSeated ? 0.28 : orbitMaxDistance}
      minPolarAngle={isSeated ? 0.45 : 0.18}
      maxPolarAngle={isSeated ? Math.PI - 0.45 : Math.PI / 2 - 0.03}
      onStart={() => {
        isTransitioningRef.current = false;
        isUserDraggingRef.current = true;
      }}
      onEnd={() => {
        isUserDraggingRef.current = false;
      }}
    />
  );
});

/**
 * Permanently mounted vehicle light rig living OUTSIDE the car <Suspense> boundary.
 * Consolidates brake, hood, trunk & cabin dome illumination into a SINGLE utility pointLight
 * plus twin Xenon headlight spotLights -> minimizes per-pixel fragment shader light loops
 * while keeping light counts 100% constant across all cars (ZERO WebGL shader recompiles!).
 */
const VehicleLightRig = memo(function VehicleLightRig() {
  const activeCarId = useConfiguratorStore((s) => s.activeCarId);

  const car = getCarById(activeCarId);
  const rootRef = useRef<THREE.Group>(null);
  const utilLightRef = useRef<THREE.PointLight>(null);
  const leftHeadlightRef = useRef<THREE.SpotLight>(null);
  const rightHeadlightRef = useRef<THREE.SpotLight>(null);
  const lastPoseRef = useRef<[number, number, number, number, number, number]>([
    Number.NaN,
    Number.NaN,
    Number.NaN,
    Number.NaN,
    Number.NaN,
    Number.NaN,
  ]);
  const lastSteerAimRef = useRef(Number.NaN);

  const headlightTargets = useMemo(() => {
    const left = new THREE.Object3D();
    left.position.set(0.66, 0.02, 22);
    const right = new THREE.Object3D();
    right.position.set(-0.66, 0.02, 22);
    return { left, right };
  }, []);

  useFrame(() => {
    const st = useConfiguratorStore.getState();
    const px = liveDriveMotion.x;
    const py = liveDriveMotion.y + st.rideHeightMm / 1000;
    const pz = liveDriveMotion.z;
    const rx = liveDriveMotion.rootRotX;
    const ry = liveDriveMotion.heading;
    const rz = liveDriveMotion.rootRotZ;
    const lp = lastPoseRef.current;

    if (
      rootRef.current &&
      (lp[0] !== px || lp[1] !== py || lp[2] !== pz || lp[3] !== rx || lp[4] !== ry || lp[5] !== rz)
    ) {
      lp[0] = px;
      lp[1] = py;
      lp[2] = pz;
      lp[3] = rx;
      lp[4] = ry;
      lp[5] = rz;
      rootRef.current.rotation.order = 'YXZ';
      rootRef.current.position.set(px, py, pz);
      rootRef.current.rotation.set(rx, ry, rz);
    }

    // Adaptive steering-coupled Xenon beams swivel cleanly with physical steerAngle!
    const steerAimX = THREE.MathUtils.clamp(liveDriveMotion.steerAngle * 14.5, -7.5, 7.5);
    if (steerAimX !== lastSteerAimRef.current) {
      lastSteerAimRef.current = steerAimX;
      headlightTargets.left.position.x = 0.66 + steerAimX;
      headlightTargets.right.position.x = -0.66 + steerAimX;
    }

    // Single multiplexed utility pointLight: prioritizes Brake -> Cabin Dome -> Hood -> Trunk
    const uLight = utilLightRef.current;
    if (uLight) {
      if (st.braking || liveDriveMotion.brakingActive) {
        uLight.position.set(0, 0.42, -(car.lengthMeters * 0.5) - 0.85);
        uLight.color.set('#ff0c00');
        uLight.distance = 6.8;
        uLight.intensity = 3.2;
      } else if (st.seatedSeat !== 'none') {
        uLight.position.set(0, 1.32, -0.25);
        uLight.color.set('#ffe9ce');
        uLight.distance = 3.0;
        uLight.intensity = st.nightMode ? 1.65 : 0.85;
      } else if (st.hoodOpen && liveDriveMotion.hasHoodPivot) {
        uLight.position.set(0, 1.35, 1.55);
        uLight.color.set('#eef6ff');
        uLight.distance = 2.8;
        uLight.intensity = st.engineRunning ? 1.25 : 1.05;
      } else if (st.trunkOpen && liveDriveMotion.hasTrunkPivot) {
        uLight.position.set(0, 0.92, -1.78);
        uLight.color.set('#ffe8cc');
        uLight.distance = 1.9;
        uLight.intensity = 0.55;
      } else {
        uLight.intensity = 0;
      }
    }

    // Selektör (F key) double high-beam flash beam spike!
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const flashRem = liveDriveMotion.highBeamFlashUntil - nowMs;
    const flashPulse = flashRem > 300 || (flashRem > 40 && flashRem < 200);
    const isRoadNow = isRoadDrivingMode(st.drivingMode);
    const spotInt = flashPulse ? 145 : st.headlightsOn ? (isRoadNow ? 64 : 24) : 0;
    if (leftHeadlightRef.current) leftHeadlightRef.current.intensity = spotInt;
    if (rightHeadlightRef.current) rightHeadlightRef.current.intensity = spotInt;
  }, -3);

  return (
    <group ref={rootRef}>
      <pointLight
        ref={utilLightRef}
        position={[0, 0.42, -(car.lengthMeters * 0.5) - 0.85]}
        intensity={0}
        distance={6.2}
        color="#ff1020"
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
        intensity={0}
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
        intensity={0}
        distance={68}
        color="#e8f3ff"
      />
    </group>
  );
});

const FRAME_HIST_CAP = 240;

/**
 * Lightweight zero-allocation WebGL frame-time & renderer.info sampler for the F4 Hitch Monitor,
 * plus initial idle async shader pre-warm (`gl.compileAsync`).
 * Uses negative priority (-10) so it NEVER disables R3F's auto-render when Bloom is off,
 * and disables `gl.info.autoReset` while visible so `drawCalls` captures ALL render passes
 * (shadow + main scene + post-processing) accurately instead of just the last quad!
 */
const PerfStatsBridge = memo(function PerfStatsBridge() {
  const { gl, scene, camera } = useThree();
  const perfMonitorVisible = useConfiguratorStore((s) => s.perfMonitorVisible);
  const lastNowRef = useRef(0);
  const histMsRef = useRef(new Float32Array(FRAME_HIST_CAP));
  const histTimeRef = useRef(new Float64Array(FRAME_HIST_CAP));
  const histIdxRef = useRef(0);
  const histCountRef = useRef(0);
  const smoothFpsRef = useRef(60);

  // Toggle manual gl.info reset ONLY while F4 monitor is visible (0 overhead when hidden)
  useEffect(() => {
    if (perfMonitorVisible) {
      gl.info.autoReset = false;
      gl.info.reset();
    } else {
      gl.info.autoReset = true;
    }
    return () => {
      gl.info.autoReset = true;
    };
  }, [gl, perfMonitorVisible]);

  // Initial idle shader pre-warm so initial scene & car materials compile once off-critical-path
  useEffect(() => {
    if (typeof gl.compileAsync !== 'function') return;
    let cancelled = false;
    const run = () => {
      if (cancelled) return;
      void gl.compileAsync(scene, camera).catch(() => {});
    };
    const hasIdle = typeof window.requestIdleCallback === 'function';
    const handle = hasIdle
      ? window.requestIdleCallback(run, { timeout: 1200 })
      : window.setTimeout(run, 180);
    return () => {
      cancelled = true;
      if (hasIdle && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(handle);
      } else {
        window.clearTimeout(handle);
      }
    };
  }, [gl, scene, camera]);

  useFrame(() => {
    if (!useConfiguratorStore.getState().perfMonitorVisible) {
      lastNowRef.current = 0;
      return;
    }
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (lastNowRef.current > 0) {
      const frameMs = Math.max(0.5, now - lastNowRef.current);
      const instFps = Math.min(240, 1000 / frameMs);
      smoothFpsRef.current += (instFps - smoothFpsRef.current) * 0.14;

      const idx = histIdxRef.current;
      histMsRef.current[idx] = frameMs;
      histTimeRef.current[idx] = now;
      histIdxRef.current = (idx + 1) % FRAME_HIST_CAP;
      if (histCountRef.current < FRAME_HIST_CAP) histCountRef.current++;

      if (frameMs > 20) {
        livePerfStats.hitchCount += 1;
      }

      const cutoff = now - 3000;
      let max3s = frameMs;
      let sum3s = 0;
      let cnt3s = 0;
      const count = histCountRef.current;
      const msArr = histMsRef.current;
      const tArr = histTimeRef.current;
      for (let i = 0; i < count; i++) {
        if (tArr[i] >= cutoff) {
          const v = msArr[i];
          sum3s += v;
          cnt3s++;
          if (v > max3s) max3s = v;
        }
      }

      livePerfStats.fps = smoothFpsRef.current;
      livePerfStats.frameMs = frameMs;
      livePerfStats.avgFrameMs = cnt3s > 0 ? sum3s / cnt3s : frameMs;
      livePerfStats.maxFrameMs3s = max3s;
    }
    lastNowRef.current = now;

    // Read complete previous frame's accumulated render stats, then reset for the upcoming frame
    const info = gl.info;
    livePerfStats.drawCalls = info.render.calls;
    livePerfStats.triangles = info.render.triangles;
    livePerfStats.programs = info.programs ? info.programs.length : 0;
    livePerfStats.geometries = info.memory.geometries;
    livePerfStats.textures = info.memory.textures;
    info.reset();
  }, -10);

  return null;
});

/**
 * Registers an on-demand crisp WebGL PNG screenshot bridge without enabling preserveDrawingBuffer
 * (keeps 100+ FPS zero-copy swapchain while allowing instant Photo Mode downloads!).
 */
type DriveMapPreviewId = 'mountain' | 'highway' | 'topspeed' | 'dyno';

const MAP_PREVIEW_SPECS: Record<
  DriveMapPreviewId,
  { pos: [number, number, number]; look: [number, number, number] }
> = {
  mountain: { pos: [0.8, 3.6, -10.5], look: [0, 1.8, 38] },
  highway: { pos: [0.6, 3.8, -12.0], look: [0, 1.5, 42] },
  topspeed: { pos: [0.5, 3.2, -11.5], look: [0, 1.4, 48] },
  dyno: { pos: [4.4, 2.1, 4.9], look: [0, 0.85, 0] },
};

const cachedDriveMapPreviews: Partial<Record<DriveMapPreviewId, string>> = {};

function waitFrames(count: number): Promise<void> {
  return new Promise((resolve) => {
    let rem = count;
    const step = () => {
      rem -= 1;
      if (rem <= 0) resolve();
      else window.requestAnimationFrame(step);
    };
    window.requestAnimationFrame(step);
  });
}

const PhotoCaptureBridge = memo(function PhotoCaptureBridge() {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    const win = window as unknown as {
      __captureStudioPng?: () => string;
      __captureDriveMapPreviews?: (
        onEach?: (id: DriveMapPreviewId, dataUrl: string) => void,
      ) => Promise<Partial<Record<DriveMapPreviewId, string>>>;
    };
    win.__captureStudioPng = () => {
      gl.render(scene, camera);
      return gl.domElement.toDataURL('image/png');
    };
    win.__captureDriveMapPreviews = async (onEach) => {
      const ids: DriveMapPreviewId[] = ['mountain', 'highway', 'topspeed', 'dyno'];
      const missing = ids.filter((id) => !cachedDriveMapPreviews[id]);
      if (missing.length === 0) {
        return { ...cachedDriveMapPreviews };
      }

      const prevState = useConfiguratorStore.getState();
      const snap = {
        venueId: prevState.venueId,
        drivingMode: prevState.drivingMode,
        nightMode: prevState.nightMode,
        timeOfDay: prevState.timeOfDay,
        weatherMode: prevState.weatherMode,
        headlightsOn: prevState.headlightsOn,
        engineRunning: prevState.engineRunning,
        speedKmh: prevState.speedKmh,
        gear: prevState.gear,
        rpm: prevState.rpm,
      };
      const prevCamPos = camera.position.clone();
      const prevCamQuat = camera.quaternion.clone();

      // Downscale capture canvas for crisp, fast thumbnails (480x270)
      const thumbCanvas = document.createElement('canvas');
      thumbCanvas.width = 480;
      thumbCanvas.height = 270;
      const thumbCtx = thumbCanvas.getContext('2d');

      try {
        for (const id of missing) {
          useConfiguratorStore.setState({
            venueId: id,
            nightMode: id === 'highway',
            timeOfDay: id === 'highway' ? 'night' : 'noon',
            weatherMode: 'clear',
          });
          await waitFrames(3);
          const spec = MAP_PREVIEW_SPECS[id];
          camera.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
          camera.lookAt(spec.look[0], spec.look[1], spec.look[2]);
          camera.updateMatrixWorld();
          gl.render(scene, camera);

          let dataUrl: string;
          if (thumbCtx) {
            thumbCtx.drawImage(gl.domElement, 0, 0, thumbCanvas.width, thumbCanvas.height);
            dataUrl = thumbCanvas.toDataURL('image/jpeg', 0.84);
          } else {
            dataUrl = gl.domElement.toDataURL('image/jpeg', 0.78);
          }
          cachedDriveMapPreviews[id] = dataUrl;
          onEach?.(id, dataUrl);
        }
      } finally {
        useConfiguratorStore.setState(snap);
        camera.position.copy(prevCamPos);
        camera.quaternion.copy(prevCamQuat);
        camera.updateMatrixWorld();
      }
      return { ...cachedDriveMapPreviews };
    };
    return () => {
      delete win.__captureStudioPng;
      delete win.__captureDriveMapPreviews;
    };
  }, [gl, scene, camera]);
  return null;
});

/**
 * Mutates Three.js Scene background & exponential atmospheric depth fog (FogExp2) in-place.
 * Allocated ONCE for ZERO shader recompilations across venue, weather, and time-of-day switches!
 * Also smoothly deepens alpine summit mist in Mountain Biome 5 (Sisli Zirve).
 */
const SceneAtmosphere = memo(function SceneAtmosphere({
  bgHex,
  fogDensity,
  envIntensity,
  isMountain,
}: {
  bgHex: string;
  fogDensity: number;
  envIntensity: number;
  isMountain: boolean;
}) {
  const { scene } = useThree();
  const bgRef = useRef<THREE.Color | null>(null);
  const fogRef = useRef<THREE.FogExp2 | null>(null);
  const baseDensityRef = useRef(fogDensity);

  useEffect(() => {
    baseDensityRef.current = fogDensity;
    if (!bgRef.current) {
      bgRef.current = new THREE.Color(bgHex);
      scene.background = bgRef.current;
    } else {
      bgRef.current.set(bgHex);
    }
    if (!fogRef.current) {
      fogRef.current = new THREE.FogExp2(bgHex, fogDensity);
      scene.fog = fogRef.current;
    } else {
      fogRef.current.color.set(bgHex);
      fogRef.current.density = fogDensity;
    }
    if ('environmentIntensity' in scene) {
      scene.environmentIntensity = envIntensity;
    }
  }, [scene, bgHex, fogDensity, envIntensity]);

  useFrame((_, delta) => {
    const fog = fogRef.current;
    if (!fog || !isMountain) return;
    // Biome 5 (Sisli Zirve: 5200m..6400m) smoothly thickens alpine mist; tunnel keeps clean contrast
    const summitBlend = THREE.MathUtils.clamp((liveDriveMotion.routeProgressMeters - 5050) / 850, 0, 1);
    const targetDensity = liveDriveMotion.inTunnel
      ? baseDensityRef.current * 0.75
      : baseDensityRef.current * (1 + summitBlend * 0.55);
    fog.density = THREE.MathUtils.lerp(fog.density, targetDensity, 1 - Math.exp(-3.5 * Math.min(delta, 0.05)));
  }, -3);

  return null;
});

const SHADOW_MAP_SIZE_PERF: [number, number] = [1024, 1024];
const SHADOW_MAP_SIZE_ULTRA: [number, number] = [2048, 2048];
const SHADOW_FRUSTUM_HALF = 28;
const _sunDirScratch = new THREE.Vector3();
const _sunRightScratch = new THREE.Vector3();
const _sunUpScratch = new THREE.Vector3();
// Overhead automotive softbox light strips (3 parallel studio/sky highlight bands)
const LF_TOP_CENTER_POS: [number, number, number] = [0, 7.6, 0];
const LF_TOP_CENTER_ROT: [number, number, number] = [Math.PI / 2, 0, 0];
const LF_TOP_CENTER_SCALE: [number, number, number] = [20, 2.4, 1];
const LF_TOP_LEFT_POS: [number, number, number] = [-4.6, 6.8, 0.5];
const LF_TOP_LEFT_ROT: [number, number, number] = [Math.PI / 2, 0.24, 0];
const LF_TOP_LEFT_SCALE: [number, number, number] = [18, 1.6, 1];
const LF_TOP_RIGHT_POS: [number, number, number] = [4.6, 6.8, -0.5];
const LF_TOP_RIGHT_ROT: [number, number, number] = [Math.PI / 2, -0.24, 0];
const LF_TOP_RIGHT_SCALE: [number, number, number] = [18, 1.6, 1];
// High-contrast golden sun horizon key strip + opposite cool sky dome fill (prevents dark/black cars from flattening!)
const LF_SUN_HORIZON_POS: [number, number, number] = [-12.5, 2.6, 9.5];
const LF_SUN_HORIZON_ROT: [number, number, number] = [0, Math.PI * 0.34, 0];
const LF_SUN_HORIZON_SCALE: [number, number, number] = [18, 2.6, 1];
const LF_SUN_SIDE_POS: [number, number, number] = [11.5, 2.2, 7.5];
const LF_SUN_SIDE_ROT: [number, number, number] = [0, -Math.PI * 0.62, 0];
const LF_SUN_SIDE_SCALE: [number, number, number] = [16, 2.0, 1];
const LF_COOL_FILL_POS: [number, number, number] = [12.0, 3.8, -8.5];
const LF_COOL_FILL_ROT: [number, number, number] = [0, -Math.PI * 0.32, 0];
const LF_COOL_FILL_SCALE: [number, number, number] = [20, 4.2, 1];
const LF_SKY_DOME_RING_POS: [number, number, number] = [0, 9.5, 0];
const LF_SKY_DOME_RING_ROT: [number, number, number] = [Math.PI / 2, 0, 0];
const LF_SKY_DOME_RING_SCALE: [number, number, number] = [22, 22, 1];
const LF_FRONT_HORIZON_POS: [number, number, number] = [0, 1.5, 12.5];
const LF_FRONT_HORIZON_ROT: [number, number, number] = [0, Math.PI, 0];
const LF_FRONT_HORIZON_SCALE: [number, number, number] = [24, 1.6, 1];
// Lower hemisphere dark asphalt bounce (grounds lower body panels & prevents fake bottom glow)
const LF_GROUND_POS: [number, number, number] = [0, -5.5, 0];
const LF_GROUND_ROT: [number, number, number] = [-Math.PI / 2, 0, 0];
const LF_GROUND_SCALE: [number, number, number] = [36, 36, 1];

const SKY_DOME_VERT = /* glsl */ `
varying vec3 vLocalDir;
void main() {
  vLocalDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKY_DOME_FRAG = /* glsl */ `
uniform vec3 uZenithColor;
uniform vec3 uMidColor;
uniform vec3 uHorizonColor;
uniform vec3 uGroundColor;
uniform vec3 uSunDir;
uniform vec3 uSunGlowColor;
uniform float uSunGlowStrength;
varying vec3 vLocalDir;
void main() {
  vec3 dir = normalize(vLocalDir);
  float h = dir.y;
  vec3 col;
  if (h >= 0.0) {
    float t1 = smoothstep(0.0, 0.24, h);
    float t2 = smoothstep(0.18, 0.85, h);
    col = mix(uHorizonColor, uMidColor, t1);
    col = mix(col, uZenithColor, t2);
  } else {
    float tg = smoothstep(0.0, -0.25, h);
    col = mix(uHorizonColor, uGroundColor, tg);
  }
  float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
  float haze = pow(sunAmt, 6.0) * 0.35 + pow(sunAmt, 42.0) * 0.65;
  col += uSunGlowColor * haze * uSunGlowStrength * smoothstep(-0.08, 0.14, h);
  gl_FragColor = vec4(col, 1.0);
}
`;

/**
 * Lightweight 1-draw-call procedural Sky Gradient Dome for open-air venues (Borusan, Highway, TopSpeed).
 * Horizon color matches SceneAtmosphere FogExp2 seamlessly so distant trees & buildings dissolve into haze.
 */
const AtmosphericSkyDome = memo(function AtmosphericSkyDome({
  active,
  zenithHex,
  midHex,
  horizonHex,
  groundHex,
  sunDir,
  sunGlowHex,
  sunGlowStrength,
}: {
  active: boolean;
  zenithHex: string;
  midHex: string;
  horizonHex: string;
  groundHex: string;
  sunDir: [number, number, number];
  sunGlowHex: string;
  sunGlowStrength: number;
}) {
  const meshRef = useRef<THREE.Mesh>(null);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: SKY_DOME_VERT,
        fragmentShader: SKY_DOME_FRAG,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          uZenithColor: { value: new THREE.Color('#030712') },
          uMidColor: { value: new THREE.Color('#09142a') },
          uHorizonColor: { value: new THREE.Color('#070b14') },
          uGroundColor: { value: new THREE.Color('#050810') },
          uSunDir: { value: new THREE.Vector3(0, 1, 0) },
          uSunGlowColor: { value: new THREE.Color('#4a72b8') },
          uSunGlowStrength: { value: 0 },
        },
      }),
    [],
  );

  useEffect(() => {
    material.uniforms.uZenithColor.value.set(zenithHex);
    material.uniforms.uMidColor.value.set(midHex);
    material.uniforms.uHorizonColor.value.set(horizonHex);
    material.uniforms.uGroundColor.value.set(groundHex);
    material.uniforms.uSunDir.value.set(sunDir[0], sunDir[1], sunDir[2]).normalize();
    material.uniforms.uSunGlowColor.value.set(sunGlowHex);
    material.uniforms.uSunGlowStrength.value = sunGlowStrength;
  }, [material, zenithHex, midHex, horizonHex, groundHex, sunDir, sunGlowHex, sunGlowStrength]);

  useEffect(() => () => material.dispose(), [material]);

  useFrame(() => {
    if (!active || !meshRef.current) return;
    meshRef.current.position.set(liveDriveMotion.x, liveDriveMotion.y, liveDriveMotion.z);
  }, -3);

  return (
    <mesh ref={meshRef} visible={active} frustumCulled={false} renderOrder={-10} material={material}>
      <sphereGeometry args={[320, 24, 16]} />
    </mesh>
  );
});

/**
 * Single sun/key directionalLight with texel-snapped ±28m vehicle-following PCFSoft shadow frustum.
 * Eliminates shadow edge crawl/shimmer while keeping car, guardrail & pine shadows razor-sharp at 60 FPS!
 */
const SunKeyLight = memo(function SunKeyLight({
  offset,
  intensity,
  color,
  isUltra,
  shadowsEnabled,
}: {
  offset: [number, number, number];
  intensity: number;
  color: string;
  isUltra: boolean;
  shadowsEnabled: boolean;
}) {
  const lightRef = useRef<THREE.DirectionalLight>(null);
  const targetObj = useMemo(() => new THREE.Object3D(), []);
  const lastSnapRef = useRef<[number, number, number, number, number, number]>([
    Number.NaN,
    Number.NaN,
    Number.NaN,
    Number.NaN,
    Number.NaN,
    Number.NaN,
  ]);

  useFrame(() => {
    const cx = liveDriveMotion.x;
    const cy = liveDriveMotion.y + 0.4;
    const cz = liveDriveMotion.z;

    // Build orthonormal light-space basis & snap shadow frustum center to exact shadow-map texel grid!
    _sunDirScratch.set(offset[0], offset[1], offset[2]);
    const rawLen = _sunDirScratch.length() || 1;
    _sunDirScratch.divideScalar(rawLen);
    _sunRightScratch.crossVectors(_worldYAxis, _sunDirScratch);
    if (_sunRightScratch.lengthSq() < 1e-6) {
      _sunRightScratch.set(1, 0, 0);
    } else {
      _sunRightScratch.normalize();
    }
    _sunUpScratch.crossVectors(_sunDirScratch, _sunRightScratch).normalize();

    const mapRes = isUltra ? SHADOW_MAP_SIZE_ULTRA[0] : SHADOW_MAP_SIZE_PERF[0];
    const texelSize = (SHADOW_FRUSTUM_HALF * 2) / mapRes;
    const dotR = cx * _sunRightScratch.x + cy * _sunRightScratch.y + cz * _sunRightScratch.z;
    const dotU = cx * _sunUpScratch.x + cy * _sunUpScratch.y + cz * _sunUpScratch.z;
    const dotL = cx * _sunDirScratch.x + cy * _sunDirScratch.y + cz * _sunDirScratch.z;
    const snapR = Math.round(dotR / texelSize) * texelSize;
    const snapU = Math.round(dotU / texelSize) * texelSize;

    const tx = _sunRightScratch.x * snapR + _sunUpScratch.x * snapU + _sunDirScratch.x * dotL;
    const ty = _sunRightScratch.y * snapR + _sunUpScratch.y * snapU + _sunDirScratch.y * dotL;
    const tz = _sunRightScratch.z * snapR + _sunUpScratch.z * snapU + _sunDirScratch.z * dotL;

    // Keep shadow camera at least 48m from snapped car target so ±28m frustum never clips tall roadside trees
    const lightDist = Math.max(48, rawLen);
    const lx = tx + _sunDirScratch.x * lightDist;
    const ly = ty + _sunDirScratch.y * lightDist;
    const lz = tz + _sunDirScratch.z * lightDist;

    const last = lastSnapRef.current;
    if (
      last[0] === tx &&
      last[1] === ty &&
      last[2] === tz &&
      last[3] === lx &&
      last[4] === ly &&
      last[5] === lz
    ) {
      return;
    }
    last[0] = tx;
    last[1] = ty;
    last[2] = tz;
    last[3] = lx;
    last[4] = ly;
    last[5] = lz;

    targetObj.position.set(tx, ty, tz);
    targetObj.updateMatrixWorld();
    if (lightRef.current) {
      lightRef.current.position.set(lx, ly, lz);
    }
  }, -3);

  return (
    <>
      <primitive object={targetObj} />
      <directionalLight
        ref={lightRef}
        target={targetObj}
        position={offset}
        intensity={intensity}
        color={color}
        castShadow={shadowsEnabled}
        shadow-mapSize={isUltra ? SHADOW_MAP_SIZE_ULTRA : SHADOW_MAP_SIZE_PERF}
        shadow-camera-left={-SHADOW_FRUSTUM_HALF}
        shadow-camera-right={SHADOW_FRUSTUM_HALF}
        shadow-camera-top={SHADOW_FRUSTUM_HALF}
        shadow-camera-bottom={-SHADOW_FRUSTUM_HALF}
        shadow-camera-near={1}
        shadow-camera-far={110}
        shadow-bias={-0.0004}
        shadow-normalBias={0.025}
      />
    </>
  );
});

/**
 * RoomEnvironment + PMREMGenerator IBL environment map baked ONCE into `scene.environment`.
 * Augmented with automotive overhead softboxes, alpine sky ring & warm/cool horizon fill
 * so metallic, chrome, and clearcoat surfaces reflect rich 360° studio surroundings with ZERO re-bakes!
 */
const StudioEnvironment = memo(function StudioEnvironment() {
  const { gl, scene } = useThree();

  useEffect(() => {
    const pmremGenerator = new THREE.PMREMGenerator(gl);
    pmremGenerator.compileEquirectangularShader();

    const roomEnv = new RoomEnvironment();
    const rectGeo = new THREE.PlaneGeometry(1, 1);
    const ringGeo = new THREE.RingGeometry(0.32, 0.5, 48);

    const addPanel = (
      geo: THREE.BufferGeometry,
      hex: string,
      intensity: number,
      pos: [number, number, number],
      rot: [number, number, number],
      scale: [number, number, number],
    ) => {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(hex).multiplyScalar(intensity),
        side: THREE.DoubleSide,
      });
      const panel = new THREE.Mesh(geo, mat);
      panel.position.set(pos[0], pos[1], pos[2]);
      panel.rotation.set(rot[0], rot[1], rot[2]);
      panel.scale.set(scale[0], scale[1], scale[2]);
      roomEnv.add(panel);
    };

    // Cool alpine upper sky dome ring + 3 overhead automotive softboxes + warm/cool horizon strips
    addPanel(ringGeo, '#79a8e0', 2.0, LF_SKY_DOME_RING_POS, LF_SKY_DOME_RING_ROT, LF_SKY_DOME_RING_SCALE);
    addPanel(rectGeo, '#f7fbff', 2.8, LF_TOP_CENTER_POS, LF_TOP_CENTER_ROT, LF_TOP_CENTER_SCALE);
    addPanel(rectGeo, '#fff1d8', 2.1, LF_TOP_LEFT_POS, LF_TOP_LEFT_ROT, LF_TOP_LEFT_SCALE);
    addPanel(rectGeo, '#d4e8ff', 1.95, LF_TOP_RIGHT_POS, LF_TOP_RIGHT_ROT, LF_TOP_RIGHT_SCALE);
    addPanel(rectGeo, '#ffd9a0', 3.6, LF_SUN_HORIZON_POS, LF_SUN_HORIZON_ROT, LF_SUN_HORIZON_SCALE);
    addPanel(rectGeo, '#ffe6c0', 2.1, LF_SUN_SIDE_POS, LF_SUN_SIDE_ROT, LF_SUN_SIDE_SCALE);
    addPanel(rectGeo, '#7eb4f0', 1.55, LF_COOL_FILL_POS, LF_COOL_FILL_ROT, LF_COOL_FILL_SCALE);
    addPanel(rectGeo, '#f8efe2', 1.3, LF_FRONT_HORIZON_POS, LF_FRONT_HORIZON_ROT, LF_FRONT_HORIZON_SCALE);
    addPanel(rectGeo, '#10141c', 0.22, LF_GROUND_POS, LF_GROUND_ROT, LF_GROUND_SCALE);

    const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;

    roomEnv.dispose();
    pmremGenerator.dispose();

    return () => {
      if (scene.environment === envRT.texture) {
        scene.environment = null;
      }
      envRT.dispose();
    };
  }, [gl, scene]);

  return null;
});

/**
 * Event-driven PBR upgrade safety net: ensures newly mounted venues or loaded GLB sub-meshes
 * never retain flat opaque MeshBasicMaterial or untextured MeshStandardMaterial surfaces.
 */
const ScenePbrAuditBridge = memo(function ScenePbrAuditBridge({
  venueId,
}: {
  venueId: SceneVenueId;
}) {
  const { scene } = useThree();
  const activeCarId = useConfiguratorStore((s) => s.activeCarId);
  const glbReport = useConfiguratorStore((s) => s.glbReport);

  useEffect(() => {
    const rafId = requestAnimationFrame(() => {
      upgradeFlatSceneMaterials(scene);
    });
    return () => cancelAnimationFrame(rafId);
  }, [scene, venueId, activeCarId, glbReport]);

  return null;
});

/** Isolated selective Bloom + ACESFilmic ToneMapping pass (threshold 1.15: only emissive lights & glints!) */
const StudioPostProcessing = memo(function StudioPostProcessing({
  isUltra,
  nightMode,
  bloomEnabled,
}: {
  isUltra: boolean;
  nightMode: boolean;
  bloomEnabled: boolean;
}) {
  if (!bloomEnabled) return null;
  return (
    <EffectComposer multisampling={0}>
      <Bloom
        luminanceThreshold={1.15}
        luminanceSmoothing={0.2}
        mipmapBlur
        levels={isUltra ? 4 : 3}
        resolutionScale={0.4}
        intensity={nightMode ? 0.56 : 0.45}
        radius={0.52}
      />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    </EffectComposer>
  );
});

/**
 * Freezes shadow-map re-rendering in static showroom once the car & doors settle
 * (eliminates the entire shadow depth pass on idle showroom frames!), while keeping
 * real-time shadow updates active during driving or panel/suspension animations.
 * Also applies quality-matched DPR (1x in Balanced, up to 1.25x in Ultra) and guarantees
 * ACESFilmicToneMapping + sRGB output color space on the WebGLRenderer.
 */
const RendererQualityBridge = memo(function RendererQualityBridge({
  isUltra,
  isStaticShowroom,
  shadowsEnabled,
}: {
  isUltra: boolean;
  isStaticShowroom: boolean;
  shadowsEnabled: boolean;
}) {
  const { gl } = useThree();
  const dirtyUntilRef = useRef(0);

  useEffect(() => {
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = CANVAS_GL_CONFIG.toneMappingExposure;
    gl.outputColorSpace = THREE.SRGBColorSpace;
    const nativeDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    gl.setPixelRatio(Math.min(nativeDpr, isUltra ? 1.25 : 1));
  }, [gl, isUltra]);

  useEffect(() => {
    if (!shadowsEnabled) {
      gl.shadowMap.autoUpdate = false;
      gl.shadowMap.needsUpdate = true;
      return;
    }
    if (!isStaticShowroom) {
      gl.shadowMap.autoUpdate = true;
      return;
    }
    gl.shadowMap.autoUpdate = false;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    dirtyUntilRef.current = now + 950;
    gl.shadowMap.needsUpdate = true;

    const unsub = useConfiguratorStore.subscribe((st, prev) => {
      if (
        st.activeCarId !== prev.activeCarId ||
        st.glbUrl !== prev.glbUrl ||
        st.glbReport !== prev.glbReport ||
        st.hoodOpen !== prev.hoodOpen ||
        st.trunkOpen !== prev.trunkOpen ||
        st.doors !== prev.doors ||
        st.rideHeightMm !== prev.rideHeightMm ||
        st.spoiler !== prev.spoiler ||
        st.wheelSizeInch !== prev.wheelSizeInch ||
        st.venueId !== prev.venueId ||
        st.timeOfDay !== prev.timeOfDay ||
        st.activeMenuTab !== prev.activeMenuTab
      ) {
        const t = typeof performance !== 'undefined' ? performance.now() : Date.now();
        dirtyUntilRef.current = t + 950;
        gl.shadowMap.needsUpdate = true;
      }
    });
    return () => {
      unsub();
    };
  }, [gl, isStaticShowroom, shadowsEnabled]);

  useFrame(() => {
    if (!isStaticShowroom || !shadowsEnabled) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now <= dirtyUntilRef.current) {
      gl.shadowMap.needsUpdate = true;
    }
  }, -4);

  return null;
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

const KEY_POS_NOON: [number, number, number] = [9, 13.5, 9];
const KEY_POS_SUNSET: [number, number, number] = [14.5, 4.4, 10.5];
const KEY_POS_MOUNTAIN_GOLDEN: [number, number, number] = [-19.2, 5.2, 14.8];
const KEY_POS_NIGHT: [number, number, number] = [7, 11, 8];
const FILL_POS_DEFAULT: [number, number, number] = [-8, 5.8, -7];
const FILL_POS_MOUNTAIN_GOLDEN: [number, number, number] = [11.5, 7.5, -9.5];

/**
 * Dynamic lighting, atmosphere, weather, venue routing & camera controller inside <Canvas>.
 * Keeping these subscriptions INSIDE <Canvas> ensures menu/tab/venue changes NEVER re-render
 * <Canvas>, <StudioEnvironment>, <ActiveCarStage>, <DrivingVfx3D>, or <ShowroomCharacter>!
 */
const StudioWorld = memo(function StudioWorld() {
  const timeOfDay = useConfiguratorStore((s) => s.timeOfDay);
  const qualityMode = useConfiguratorStore((s) => s.qualityMode);
  const shadowsEnabled = useConfiguratorStore((s) => s.shadowsEnabled);
  const bloomEnabled = useConfiguratorStore((s) => s.bloomEnabled);
  const venueId = useConfiguratorStore((s) => s.venueId);
  const drivingMode = useConfiguratorStore((s) => s.drivingMode);
  const activeMenuTab = useConfiguratorStore((s) => s.activeMenuTab);
  const activeTuningSubTab = useConfiguratorStore((s) => s.activeTuningSubTab);
  const weatherMode = useConfiguratorStore((s) => s.weatherMode);

  // Instant (<1ms visible toggle) venue routing while in Showroom:
  // Garaj -> Detached Home Garage | Modifiye -> Los Santos Customs Mechanic Shop | Ana Ekran & Harita -> Selected venue
  const effectiveVenue: SceneVenueId =
    drivingMode === 'static'
      ? activeMenuTab === 'garage'
        ? 'home_garage'
        : activeMenuTab === 'tuning'
          ? 'mechanic_shop'
          : venueId
      : venueId;

  const isHomeGarage = effectiveVenue === 'home_garage';
  const isMechanicShop = effectiveVenue === 'mechanic_shop';
  const isPaintBoothMode = isMechanicShop && activeTuningSubTab === 'paint';

  const isUltra = qualityMode === 'ultra';
  const isWhiteStudio = effectiveVenue === 'studio';
  const isMountain = effectiveVenue === 'mountain';
  const isIndoorDark =
    effectiveVenue === 'parking' ||
    effectiveVenue === 'dyno' ||
    isHomeGarage ||
    isMechanicShop;
  const effectiveTod: TimeOfDay =
    isWhiteStudio || isPaintBoothMode
      ? 'noon'
      : isIndoorDark
        ? 'night'
        : timeOfDay;
  const effectiveNight = effectiveTod === 'night';
  const isSunset = effectiveTod === 'sunset';

  const bgHex = isWhiteStudio
    ? '#e2e7ef'
    : isHomeGarage
      ? '#1a1714'
      : isMechanicShop
        ? isPaintBoothMode
          ? '#1e2430'
          : '#12151c'
        : effectiveVenue === 'parking'
          ? '#0d1118'
          : effectiveVenue === 'dyno'
            ? '#121620'
        : isMountain
          ? effectiveNight
            ? '#0a1426'
            : weatherMode === 'fog'
              ? '#c5b8aa'
              : weatherMode === 'rain'
                ? '#969ba2'
                : weatherMode === 'snow'
                  ? '#cfd6de'
                  : '#D8C5B0'
          : effectiveVenue === 'highway'
            ? effectiveNight
              ? '#050810'
              : isSunset
                ? '#7e5252'
                : weatherMode === 'fog'
                  ? '#8c9aa8'
                  : weatherMode === 'rain'
                    ? '#6c7f94'
                    : '#9abde0'
            : effectiveVenue === 'topspeed'
              ? effectiveNight
                ? '#070b15'
                : isSunset
                  ? '#b87654'
                  : weatherMode === 'fog'
                    ? '#9aa9b8'
                    : weatherMode === 'rain'
                      ? '#74889d'
                      : weatherMode === 'snow'
                        ? '#b4c6da'
                        : '#8ec2ec'
              : effectiveNight
              ? '#070b14'
              : isSunset
                ? '#b37052'
                : weatherMode === 'fog'
                  ? '#9aa8b6'
                  : weatherMode === 'rain'
                    ? '#7c8ea4'
                    : weatherMode === 'snow'
                      ? '#a8bdd4'
                      : '#b8d4ee';

  // Exponential atmospheric depth fog matched cleanly to horizon & weather (including dedicated Fog weather!)
  const fogDensity = isWhiteStudio
    ? 0.0085
    : weatherMode === 'fog'
      ? isMountain
        ? 0.0175
        : 0.024
      : isMountain
        ? weatherMode === 'clear'
          ? effectiveNight
            ? 0.0052
            : 0.0035
          : 0.0072
        : effectiveVenue === 'highway'
          ? weatherMode === 'clear'
            ? 0.0072
            : 0.0128
          : weatherMode === 'clear'
            ? 0.0135
            : 0.022;

  const hemiSkyColor = isWhiteStudio
    ? '#ffffff'
    : isHomeGarage
      ? '#fff0dc'
      : isMechanicShop
        ? isPaintBoothMode
          ? '#ffffff'
          : '#dcebff'
        : effectiveNight
          ? '#304e84'
          : isMountain
            ? '#7B9AB8'
            : isSunset
              ? '#738ec9'
              : '#c4e0ff';

  const hemiGroundColor = isWhiteStudio
    ? '#d4dae4'
    : isHomeGarage
      ? '#4a433c'
      : isMechanicShop
        ? isPaintBoothMode
          ? '#4b5563'
          : '#252a34'
        : effectiveNight
          ? '#111722'
          : isMountain
            ? '#5C4B3E'
            : isSunset
              ? '#45352c'
              : '#56616e';

  const hemiIntensity = isWhiteStudio
    ? 1.12
    : isHomeGarage
      ? 0.92
      : isMechanicShop
        ? isPaintBoothMode
          ? 1.18
          : 0.84
        : effectiveNight
          ? 0.56
          : isMountain
            ? 1.0
            : isSunset
              ? 0.84
              : 0.86;

  const keyOffset =
    isMountain && !effectiveNight
      ? KEY_POS_MOUNTAIN_GOLDEN
      : isSunset
        ? KEY_POS_SUNSET
        : effectiveNight
          ? KEY_POS_NIGHT
          : KEY_POS_NOON;
  const keyColor = isWhiteStudio
    ? '#ffffff'
    : isHomeGarage
      ? '#ffecd2'
      : isMechanicShop
        ? isPaintBoothMode
          ? '#ffffff'
          : '#eaf4ff'
        : effectiveNight
          ? '#a8c8ff'
          : isMountain
            ? '#FFE3B8'
            : isSunset
              ? '#ff9d4f'
              : '#fff5df';
  const keyIntensity = isWhiteStudio
    ? 1.9
    : isHomeGarage
      ? 1.65
      : isMechanicShop
        ? isPaintBoothMode
          ? 2.25
          : 1.85
        : effectiveNight
          ? 1.15
          : isMountain
            ? 2.8
            : isSunset
              ? 2.85
              : 2.38;

  const fillColor = isWhiteStudio
    ? '#f4f8ff'
    : isHomeGarage
      ? '#d8ebff'
      : isMechanicShop
        ? isPaintBoothMode
          ? '#f0f7ff'
          : '#ffcf94'
        : effectiveNight
          ? '#ffc990'
          : isMountain
            ? '#8ca7c6'
            : isSunset
              ? '#7d9ee6'
              : '#bcdbff';
  const fillIntensity = isWhiteStudio
    ? 1.05
    : isHomeGarage
      ? 0.72
      : isMechanicShop
        ? isPaintBoothMode
          ? 1.1
          : 0.82
        : effectiveNight
          ? 0.6
          : isMountain
            ? 0.52
            : isSunset
              ? 0.78
              : 0.82;

  const fillPosition =
    isMountain && !effectiveNight ? FILL_POS_MOUNTAIN_GOLDEN : FILL_POS_DEFAULT;

  // Modulate static PMREM cube map intensity per venue & time-of-day (ZERO PMREM re-bakes!)
  const envIntensity = isWhiteStudio
    ? 0.94
    : isHomeGarage
      ? 0.88
      : isMechanicShop
        ? isPaintBoothMode
          ? 1.12
          : 0.92
        : effectiveNight
          ? 0.52
          : isMountain
            ? 1.08
            : isSunset
              ? 0.96
              : 1.05;

  // Open-air Sky Gradient Dome (Mountain uses its own 360° alpine sky dome; indoor venues skip it)
  const useAtmosphericSky =
    !isWhiteStudio && !isIndoorDark && !isMountain;
  const skyZenithHex = effectiveNight
    ? '#030712'
    : isSunset
      ? '#1d2d52'
      : weatherMode === 'rain' || weatherMode === 'fog'
        ? '#4c5e72'
        : '#1f5ea8';
  const skyMidHex = effectiveNight
    ? '#09142a'
    : isSunset
      ? '#6b4d6e'
      : weatherMode === 'rain' || weatherMode === 'fog'
        ? '#6f8094'
        : '#659fd6';
  const skyGroundHex = effectiveNight
    ? '#050810'
    : isSunset
      ? '#2b2220'
      : '#3c434d';
  const skySunGlowHex = effectiveNight
    ? '#4a72b8'
    : isSunset
      ? '#ff8c42'
      : '#fff1d4';
  const skySunGlowStrength = effectiveNight
    ? 0.16
    : weatherMode === 'rain' || weatherMode === 'fog'
      ? 0.14
      : isSunset
        ? 0.72
        : 0.42;

  return (
    <>
      <SceneAtmosphere
        bgHex={bgHex}
        fogDensity={fogDensity}
        envIntensity={envIntensity}
        isMountain={isMountain}
      />
      <AtmosphericSkyDome
        active={useAtmosphericSky}
        zenithHex={skyZenithHex}
        midHex={skyMidHex}
        horizonHex={bgHex}
        groundHex={skyGroundHex}
        sunDir={keyOffset}
        sunGlowHex={skySunGlowHex}
        sunGlowStrength={skySunGlowStrength}
      />

      {/* Fixed minimal light rig (1 hemi + 2 directional + 1 utility point + 2 spot + 1 venue point) -> fast shaders & ZERO recompile! */}
      <hemisphereLight
        color={hemiSkyColor}
        groundColor={hemiGroundColor}
        intensity={hemiIntensity}
      />
      <SunKeyLight
        offset={keyOffset}
        intensity={keyIntensity}
        color={keyColor}
        isUltra={isUltra}
        shadowsEnabled={shadowsEnabled}
      />
      <directionalLight
        position={fillPosition}
        intensity={fillIntensity}
        color={fillColor}
      />

      <RendererQualityBridge
        isUltra={isUltra}
        isStaticShowroom={drivingMode === 'static'}
        shadowsEnabled={shadowsEnabled}
      />
      <ScenePbrAuditBridge venueId={effectiveVenue} />

      <StudioVenues
        venueId={effectiveVenue}
        weatherMode={weatherMode}
        nightMode={effectiveNight}
        timeOfDay={effectiveTod}
        qualityMode={qualityMode}
        isPaintBoothMode={isPaintBoothMode}
      />
      <WeatherEffects3D weatherMode={weatherMode} nightMode={effectiveNight} />
      <CameraRig effectiveVenue={effectiveVenue} />
      <StudioPostProcessing
        isUltra={isUltra}
        nightMode={effectiveNight}
        bloomEnabled={bloomEnabled}
      />
    </>
  );
});

/**
 * Top-level Canvas host with ZERO Zustand subscriptions:
 * Menu tab clicks, tuning changes, weather/time-of-day toggles & driving transitions
 * NEVER re-render <Canvas>, <StudioEnvironment>, or <ActiveCarStage>!
 */
export const StudioScene = memo(function StudioScene() {
  return (
    <Canvas
      shadows="soft"
      dpr={CANVAS_DPR}
      camera={CANVAS_CAMERA_CONFIG}
      gl={CANVAS_GL_CONFIG}
      style={CANVAS_STYLE}
    >
      <StudioEnvironment />
      <StudioWorld />
      <VehicleLightRig />
      <DrivingVfx3D />
      <GhostCarStage />
      <ActiveCarStage />
      <ShowroomCharacter />
      <PhotoCaptureBridge />
      <PerfStatsBridge />
    </Canvas>
  );
});
