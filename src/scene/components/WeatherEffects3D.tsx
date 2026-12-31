import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  isRoadDrivingMode,
  liveDriveMotion,
  useConfiguratorStore,
  type WeatherMode,
} from '../../store/useConfiguratorStore';

interface WeatherEffects3DProps {
  weatherMode: WeatherMode;
  nightMode: boolean;
}

const RAIN_COUNT = 640;
const SPLASH_COUNT = 36;
const SNOW_COUNT = 680;

interface DropSeed {
  x: number;
  y: number;
  z: number;
  speed: number;
  phase: number;
  scale: number;
}

function buildSeeds(count: number, spreadX: number, spreadY: number, spreadZ: number): DropSeed[] {
  const arr: DropSeed[] = [];
  for (let i = 0; i < count; i++) {
    arr.push({
      x: (Math.random() - 0.5) * spreadX,
      y: Math.random() * spreadY,
      z: (Math.random() - 0.5) * spreadZ,
      speed: 0.75 + Math.random() * 0.55,
      phase: Math.random() * Math.PI * 2,
      scale: 0.7 + Math.random() * 0.75,
    });
  }
  return arr;
}

/**
 * Permanently mounted GPU-instanced Rain system (visible={active}).
 * Zero shader compile / mount hitch on toggle, zero Object3D.updateMatrix() allocations!
 */
function RainSystem({ active, nightMode }: { active: boolean; nightMode: boolean }) {
  const rainRef = useRef<THREE.InstancedMesh>(null);
  const splashRef = useRef<THREE.InstancedMesh>(null);

  const rainSeeds = useMemo(() => buildSeeds(RAIN_COUNT, 22, 11.5, 24), []);
  const splashSeeds = useMemo(() => buildSeeds(SPLASH_COUNT, 14, 1, 14), []);

  const assets = useMemo(() => {
    const rainGeo = new THREE.BoxGeometry(0.005, 0.36, 0.005);
    const rainMat = new THREE.MeshBasicMaterial({
      color: '#a8ccff',
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const splashGeo = new THREE.RingGeometry(0.02, 0.055, 12);
    splashGeo.rotateX(-Math.PI / 2);
    const splashMat = new THREE.MeshBasicMaterial({
      color: '#9ec4ff',
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    return { rainGeo, rainMat, splashGeo, splashMat };
  }, []);

  // Pure uniform updates on Day/Night switch -> zero geometry/material recreation!
  useEffect(() => {
    assets.rainMat.color.set(nightMode ? '#a8ccff' : '#d6e6f8');
    assets.rainMat.opacity = nightMode ? 0.32 : 0.26;
    assets.splashMat.color.set(nightMode ? '#9ec4ff' : '#e4eef8');
  }, [assets, nightMode]);

  useEffect(() => {
    return () => {
      assets.rainGeo.dispose();
      assets.rainMat.dispose();
      assets.splashGeo.dispose();
      assets.splashMat.dispose();
    };
  }, [assets]);

  useFrame((state, delta) => {
    if (!active) return;

    const dt = Math.min(delta, 0.05);
    const store = useConfiguratorStore.getState();
    const isRoad = isRoadDrivingMode(store.drivingMode);
    const cx = isRoad ? liveDriveMotion.x : 0;
    const cy = isRoad ? liveDriveMotion.y : 0;
    const cz = isRoad ? liveDriveMotion.z : 0;
    const highwaySpeed = isRoad ? Math.hypot(liveDriveMotion.vx, liveDriveMotion.vz) : 0;
    const tiltX = Math.min(0.85, highwaySpeed * 0.015);
    const ax = 0.08 + tiltX;
    const cxRot = Math.cos(ax);
    const sxRot = Math.sin(ax);
    const czRot = 0.9982;
    const szRot = 0.05996;
    const camX = state.camera.position.x;
    const camY = state.camera.position.y;
    const camZ = state.camera.position.z;

    const rainMesh = rainRef.current;
    if (rainMesh) {
      const arr = rainMesh.instanceMatrix.array as Float32Array;
      const lenBoost = 1 + tiltX * 0.8;
      for (let i = 0; i < RAIN_COUNT; i++) {
        const s = rainSeeds[i];
        s.y -= 16.5 * s.speed * dt;
        if (s.y < 0.05) {
          s.y = 10.5 + Math.random() * 2.0;
        }
        // Keep rain volume seamlessly centered around car in true 3D world space!
        const wx = cx + (((s.x - cx) % 22) + 33) % 22 - 11;
        const wy = cy + s.y;
        const wz = cz + (((s.z - cz) % 24) + 36) % 24 - 12;

        const cdx = wx - camX;
        const cdy = wy - camY;
        const cdz = wz - camZ;
        const nearCam = cdx * cdx + cdy * cdy + cdz * cdz < 2.8;
        const sy = nearCam ? 0 : s.scale * lenBoost;

        const o = i << 4;
        arr[o] = czRot;
        arr[o + 1] = szRot;
        arr[o + 2] = 0;
        arr[o + 3] = 0;
        arr[o + 4] = -szRot * cxRot * sy;
        arr[o + 5] = czRot * cxRot * sy;
        arr[o + 6] = sxRot * sy;
        arr[o + 7] = 0;
        arr[o + 8] = szRot * sxRot;
        arr[o + 9] = -czRot * sxRot;
        arr[o + 10] = cxRot;
        arr[o + 11] = 0;
        arr[o + 12] = wx;
        arr[o + 13] = nearCam ? cy - 10 : wy;
        arr[o + 14] = wz;
        arr[o + 15] = 1;
      }
      rainMesh.instanceMatrix.needsUpdate = true;
    }

    const splashMesh = splashRef.current;
    if (splashMesh) {
      const arr = splashMesh.instanceMatrix.array as Float32Array;
      const t = state.clock.elapsedTime;
      for (let i = 0; i < SPLASH_COUNT; i++) {
        const sp = splashSeeds[i];
        const cycle = (t * 2.6 * sp.speed + sp.phase) % 1;
        let sxOff = sp.x;
        const szOff = sp.z;
        if (Math.abs(sxOff) < 1.15 && Math.abs(szOff) < 2.6) {
          sxOff += sxOff >= 0 ? 1.5 : -1.5;
        }
        const radius = 0.25 + cycle * 2.2;
        const o = i << 4;
        arr[o] = radius;
        arr[o + 1] = 0;
        arr[o + 2] = 0;
        arr[o + 3] = 0;
        arr[o + 4] = 0;
        arr[o + 5] = 1;
        arr[o + 6] = 0;
        arr[o + 7] = 0;
        arr[o + 8] = 0;
        arr[o + 9] = 0;
        arr[o + 10] = radius;
        arr[o + 11] = 0;
        arr[o + 12] = cx + sxOff;
        arr[o + 13] = cy + 0.014;
        arr[o + 14] = cz + szOff;
        arr[o + 15] = 1;
      }
      splashMesh.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group name="weather_rain_3d" visible={active}>
      <instancedMesh
        ref={rainRef}
        args={[assets.rainGeo, assets.rainMat, RAIN_COUNT]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={splashRef}
        args={[assets.splashGeo, assets.splashMat, SPLASH_COUNT]}
        frustumCulled={false}
      />
    </group>
  );
}

/**
 * Permanently mounted GPU-instanced Snow system (visible={active}).
 * Zero shader compile / mount hitch, direct Float32Array matrix updates!
 */
function SnowSystem({ active, nightMode }: { active: boolean; nightMode: boolean }) {
  const snowRef = useRef<THREE.InstancedMesh>(null);
  const seeds = useMemo(() => buildSeeds(SNOW_COUNT, 24, 11.5, 26), []);

  const assets = useMemo(() => {
    const geo = new THREE.OctahedronGeometry(0.025, 0);
    const mat = new THREE.MeshBasicMaterial({
      color: '#dcecff',
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
    });
    return { geo, mat };
  }, []);

  useEffect(() => {
    assets.mat.color.set(nightMode ? '#dcecff' : '#ffffff');
    assets.mat.opacity = nightMode ? 0.82 : 0.9;
  }, [assets, nightMode]);

  useEffect(() => {
    return () => {
      assets.geo.dispose();
      assets.mat.dispose();
    };
  }, [assets]);

  useFrame((state, delta) => {
    if (!active) return;

    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const store = useConfiguratorStore.getState();
    const isRoad = isRoadDrivingMode(store.drivingMode);
    const cx = isRoad ? liveDriveMotion.x : 0;
    const cy = isRoad ? liveDriveMotion.y : 0;
    const cz = isRoad ? liveDriveMotion.z : 0;

    const mesh = snowRef.current;
    if (!mesh) return;
    const arr = mesh.instanceMatrix.array as Float32Array;
    for (let i = 0; i < SNOW_COUNT; i++) {
      const s = seeds[i];
      s.y -= 1.35 * s.speed * dt;
      s.x += Math.sin(t * 0.9 + s.phase) * 0.55 * dt;
      s.z -= Math.cos(t * 0.7 + s.phase) * 0.35 * dt;

      if (s.y < 0.04) {
        s.y = 11.5;
      }

      const wx = cx + (((s.x - cx) % 24) + 36) % 24 - 12;
      const wy = cy + s.y;
      const wz = cz + (((s.z - cz) % 26) + 39) % 26 - 13;

      const a = t * 0.8 + s.phase;
      const ca = Math.cos(a) * s.scale;
      const sa = Math.sin(a) * s.scale;
      const o = i << 4;
      arr[o] = ca;
      arr[o + 1] = 0;
      arr[o + 2] = -sa;
      arr[o + 3] = 0;
      arr[o + 4] = 0;
      arr[o + 5] = s.scale;
      arr[o + 6] = 0;
      arr[o + 7] = 0;
      arr[o + 8] = sa;
      arr[o + 9] = 0;
      arr[o + 10] = ca;
      arr[o + 11] = 0;
      arr[o + 12] = wx;
      arr[o + 13] = wy;
      arr[o + 14] = wz;
      arr[o + 15] = 1;
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={snowRef}
      name="weather_snow_3d"
      args={[assets.geo, assets.mat, SNOW_COUNT]}
      frustumCulled={false}
      visible={active}
    />
  );
}

/**
 * Real-time GPU-instanced Rain & Snow weather effects.
 * Permanently mounted with visibility toggling -> ZERO frame hitch when clicking Yağmur/Kar!
 */
export const WeatherEffects3D = memo(function WeatherEffects3D({ weatherMode, nightMode }: WeatherEffects3DProps) {
  return (
    <>
      <RainSystem active={weatherMode === 'rain'} nightMode={nightMode} />
      <SnowSystem active={weatherMode === 'snow'} nightMode={nightMode} />
    </>
  );
});
