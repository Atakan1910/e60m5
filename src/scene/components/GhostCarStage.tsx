import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getCarById } from '../../config/bmwFleet';
import { liveDriveMotion, useConfiguratorStore } from '../../store/useConfiguratorStore';
import { type RoadCurveSample } from './highwayCurveMath';
import { activeMountainRoute } from './mountainRouteMath';
import {
  activeGhostPlayback,
  computeGhostDistanceFade,
  loadBestGhost,
  sampleGhostAtTime,
  type GhostSample,
} from './ghostRecorderMath';

const GHOST_VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormalView;
  varying vec3 vViewPos;
  varying float vLocalY;

  void main() {
    vLocalY = position.y;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    vNormalView = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const GHOST_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uCoreColor;
  uniform vec3 uRimColor;
  uniform float uOpacity;
  uniform float uTime;

  varying vec3 vNormalView;
  varying vec3 vViewPos;
  varying float vLocalY;

  void main() {
    vec3 n = normalize(vNormalView);
    vec3 v = normalize(vViewPos);
    float fresnel = pow(1.0 - clamp(abs(dot(n, v)), 0.0, 1.0), 2.35);
    float scanline = 0.88 + 0.12 * sin(vLocalY * 36.0 - uTime * 5.2);
    vec3 col = mix(uCoreColor, uRimColor, fresnel) * (0.65 + fresnel * 1.45) * scanline;
    float alpha = (0.14 + fresnel * 0.72) * uOpacity;
    gl_FragColor = vec4(col, alpha);
  }
`;

/**
 * 3D Holographic Fresnel Ghost Car Stage (ZERO extra light sources -> zero shader recompilation!).
 * Races simultaneously along the active mountain stage during Time Attack using 20 Hz Float32Array
 * interpolation and smooth distance-based opacity fade so it never obstructs player visibility!
 */
export const GhostCarStage = memo(function GhostCarStage() {
  const activeCarId = useConfiguratorStore((s) => s.activeCarId);
  const drivingMode = useConfiguratorStore((s) => s.drivingMode);
  const gameMode = useConfiguratorStore((s) => s.gameMode);
  const highwayResetNonce = useConfiguratorStore((s) => s.highwayResetNonce);

  const car = getCarById(activeCarId);
  const rootRef = useRef<THREE.Group>(null);
  const sprungRef = useRef<THREE.Group>(null);

  const ghostSampleRef = useRef<GhostSample>({
    timeSec: 0,
    worldS: 0,
    lateralOffset: 0,
    yaw: 0,
    pitch: 0,
    roll: 0,
    steerAngle: 0,
    speedKmh: 0,
  });
  const roadScratchRef = useRef<RoadCurveSample>({
    x: 0,
    y: 0,
    z: 0,
    heading: 0,
    curvature: 0,
    bank: 0,
    grade: 0,
  });

  // Load best saved ghost into zero-re-render singleton whenever car / mode / run resets
  useEffect(() => {
    const key = `mountain_6400__${activeCarId}`;
    if (drivingMode === 'mountain') {
      activeGhostPlayback.recording = loadBestGhost('mountain_6400', activeCarId);
      activeGhostPlayback.loadedKey = key;
    }
  }, [activeCarId, drivingMode, gameMode, highwayResetNonce]);

  const assets = useMemo(() => {
    const holoMat = new THREE.ShaderMaterial({
      vertexShader: GHOST_VERTEX_SHADER,
      fragmentShader: GHOST_FRAGMENT_SHADER,
      uniforms: {
        uCoreColor: { value: new THREE.Color('#0c4a6e') },
        uRimColor: { value: new THREE.Color('#38e8ff') },
        uOpacity: { value: 0.78 },
        uTime: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    });

    const tailGlowMat = new THREE.MeshBasicMaterial({
      color: '#ff3b5c',
      transparent: true,
      opacity: 0.68,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });

    const headGlowMat = new THREE.MeshBasicMaterial({
      color: '#9cecff',
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });

    const wheelGeo = new THREE.CylinderGeometry(0.33, 0.33, 0.24, 16);
    wheelGeo.rotateZ(Math.PI / 2);

    return { holoMat, tailGlowMat, headGlowMat, wheelGeo };
  }, []);

  useEffect(() => {
    return () => {
      assets.holoMat.dispose();
      assets.tailGlowMat.dispose();
      assets.headGlowMat.dispose();
      assets.wheelGeo.dispose();
    };
  }, [assets]);

  const lenScale = car.lengthMeters / 4.82;
  const halfTrack = 0.86;
  const frontAxleZ = 1.44 * lenScale;
  const rearAxleZ = -1.42 * lenScale;

  useFrame((state) => {
    const root = rootRef.current;
    if (!root) return;

    const st = useConfiguratorStore.getState();
    const rec = activeGhostPlayback.recording;
    const shouldShow =
      st.drivingMode === 'mountain' &&
      st.gameMode === 'time_attack' &&
      st.ghostEnabled &&
      st.mountainRouteDirection === 1 &&
      !st.crashed &&
      rec !== null &&
      rec.sampleCount >= 2;

    if (!shouldShow || !rec) {
      root.visible = false;
      return;
    }

    const tSec = liveDriveMotion.raceElapsedSec;
    const ok = sampleGhostAtTime(rec, tSec, ghostSampleRef.current);
    if (!ok) {
      root.visible = false;
      return;
    }

    const gs = ghostSampleRef.current;
    const relS = gs.worldS - liveDriveMotion.routeProgressMeters;
    if (relS < -110 || relS > 215) {
      root.visible = false;
      return;
    }

    activeMountainRoute.sampleAtWorldS(gs.worldS, roadScratchRef.current);
    const rs = roadScratchRef.current;
    const cosH = Math.cos(rs.heading);
    const sinH = Math.sin(rs.heading);
    const cosB = Math.cos(rs.bank);
    const sinB = Math.sin(rs.bank);
    const lx = gs.lateralOffset;

    const wx = rs.x + cosH * lx * cosB;
    const wy = rs.y + lx * sinB;
    const wz = rs.z - sinH * lx * cosB;

    root.visible = true;
    root.rotation.order = 'YXZ';
    root.position.set(wx, wy, wz);
    root.rotation.set(-rs.grade, gs.yaw, rs.bank);

    if (sprungRef.current) {
      sprungRef.current.rotation.order = 'XYZ';
      sprungRef.current.rotation.set(gs.pitch, 0, gs.roll);
    }

    // True 3D world distance fade so overlapping ghost never obscures player vision!
    const dist = Math.hypot(wx - liveDriveMotion.x, wz - liveDriveMotion.z);
    const fade = computeGhostDistanceFade(dist);
    assets.holoMat.uniforms.uOpacity.value = fade * 0.88;
    assets.holoMat.uniforms.uTime.value = state.clock.elapsedTime;
    assets.tailGlowMat.opacity = fade * 0.65;
    assets.headGlowMat.opacity = fade * 0.6;
  }, -3);

  return (
    <group ref={rootRef} name="holographic_ghost_car" visible={false}>
      <group ref={sprungRef}>
        {/* Sleek sculpted lower body chassis */}
        <mesh position={[0, 0.56, 0]} scale={[1.88, 0.52, 4.72 * lenScale]} material={assets.holoMat}>
          <boxGeometry args={[1, 1, 1]} />
        </mesh>
        {/* Tapered front hood nose */}
        <mesh
          position={[0, 0.66, 1.48 * lenScale]}
          rotation={[0.08, 0, 0]}
          scale={[1.78, 0.3, 1.56 * lenScale]}
          material={assets.holoMat}
        >
          <boxGeometry args={[1, 1, 1]} />
        </mesh>
        {/* Fastback greenhouse / cabin canopy */}
        <mesh
          position={[0, 1.06, -0.18 * lenScale]}
          scale={[1.52, 0.52, 2.25 * lenScale]}
          material={assets.holoMat}
        >
          <boxGeometry args={[1, 1, 1]} />
        </mesh>
        {/* Rear decklid / aero lip */}
        <mesh
          position={[0, 0.86, -1.92 * lenScale]}
          scale={[1.74, 0.14, 0.68 * lenScale]}
          material={assets.holoMat}
        >
          <boxGeometry args={[1, 1, 1]} />
        </mesh>
        {/* Holographic front headlight & rear taillight light-bars */}
        <mesh position={[0, 0.66, 2.38 * lenScale]} material={assets.headGlowMat}>
          <boxGeometry args={[1.64, 0.08, 0.04]} />
        </mesh>
        <mesh position={[0, 0.72, -2.38 * lenScale]} material={assets.tailGlowMat}>
          <boxGeometry args={[1.68, 0.09, 0.04]} />
        </mesh>
      </group>

      {/* 4 Holographic wheels */}
      <mesh position={[halfTrack, 0.34, frontAxleZ]} geometry={assets.wheelGeo} material={assets.holoMat} />
      <mesh position={[-halfTrack, 0.34, frontAxleZ]} geometry={assets.wheelGeo} material={assets.holoMat} />
      <mesh position={[halfTrack, 0.34, rearAxleZ]} geometry={assets.wheelGeo} material={assets.holoMat} />
      <mesh position={[-halfTrack, 0.34, rearAxleZ]} geometry={assets.wheelGeo} material={assets.holoMat} />
    </group>
  );
});
