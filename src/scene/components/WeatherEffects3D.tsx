import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { WeatherMode } from '../../store/useConfiguratorStore';
import { useConfiguratorStore } from '../../store/useConfiguratorStore';

interface WeatherEffects3DProps {
  weatherMode: WeatherMode;
  nightMode: boolean;
}

const RAIN_COUNT = 1200;
const SPLASH_COUNT = 72;
const SNOW_COUNT = 1400;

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

function RainSystem({ nightMode }: { nightMode: boolean }) {
  const rainRef = useRef<THREE.InstancedMesh>(null);
  const splashRef = useRef<THREE.InstancedMesh>(null);

  const rainSeeds = useMemo(() => buildSeeds(RAIN_COUNT, 24, 12, 26), []);
  const splashSeeds = useMemo(() => buildSeeds(SPLASH_COUNT, 14, 1, 14), []);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  const assets = useMemo(() => {
    const rainGeo = new THREE.BoxGeometry(0.0042, 0.34, 0.0042);
    const rainMat = new THREE.MeshBasicMaterial({
      color: nightMode ? '#a8ccff' : '#d6e6f8',
      transparent: true,
      opacity: nightMode ? 0.3 : 0.24,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const splashGeo = new THREE.RingGeometry(0.02, 0.055, 16);
    splashGeo.rotateX(-Math.PI / 2);
    const splashMat = new THREE.MeshBasicMaterial({
      color: nightMode ? '#9ec4ff' : '#e4eef8',
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    return { rainGeo, rainMat, splashGeo, splashMat };
  }, [nightMode]);

  useEffect(() => {
    return () => {
      assets.rainGeo.dispose();
      assets.rainMat.dispose();
      assets.splashGeo.dispose();
      assets.splashMat.dispose();
    };
  }, [assets]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const store = useConfiguratorStore.getState();
    const highwaySpeed = store.drivingMode === 'highway' ? store.speedKmh / 3.6 : 0;
    const tiltX = Math.min(0.85, highwaySpeed * 0.015);

    const rainMesh = rainRef.current;
    if (rainMesh) {
      for (let i = 0; i < RAIN_COUNT; i++) {
        const s = rainSeeds[i];
        s.y -= (16.5 * s.speed) * dt;
        s.z -= (highwaySpeed * 0.65 + 1.4) * dt;
        if (s.y < 0.05) {
          s.y = 10.5 + Math.random() * 2.0;
          s.x = (Math.random() - 0.5) * 24;
          s.z = (Math.random() - 0.5) * 26;
        }
        if (s.z < -13) s.z += 26;

        // Avoid giant streaks passing centimeters from the camera lens
        const cdx = s.x - state.camera.position.x;
        const cdy = s.y - state.camera.position.y;
        const cdz = s.z - state.camera.position.z;
        const nearCam = cdx * cdx + cdy * cdy + cdz * cdz < 2.8;

        dummy.position.set(s.x, nearCam ? -10 : s.y, s.z);
        dummy.rotation.set(0.08 + tiltX, 0, 0.06);
        dummy.scale.set(1, nearCam ? 0 : s.scale * (1 + tiltX * 0.8), 1);
        dummy.updateMatrix();
        rainMesh.setMatrixAt(i, dummy.matrix);
      }
      rainMesh.instanceMatrix.needsUpdate = true;
    }

    const splashMesh = splashRef.current;
    if (splashMesh) {
      const t = state.clock.elapsedTime;
      for (let i = 0; i < SPLASH_COUNT; i++) {
        const sp = splashSeeds[i];
        const cycle = (t * 2.6 * sp.speed + sp.phase) % 1;
        // Keep splashes outside car footprint for clean floor realism
        let sx = sp.x;
        const sz = sp.z;
        if (Math.abs(sx) < 1.15 && Math.abs(sz) < 2.6) {
          sx += sx >= 0 ? 1.5 : -1.5;
        }
        const radius = 0.25 + cycle * 2.2;
        dummy.position.set(sx, 0.008, sz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(radius, 1, radius);
        dummy.updateMatrix();
        splashMesh.setMatrixAt(i, dummy.matrix);
      }
      splashMesh.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group name="weather_rain_3d">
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

function SnowSystem({ nightMode }: { nightMode: boolean }) {
  const snowRef = useRef<THREE.InstancedMesh>(null);
  const seeds = useMemo(() => buildSeeds(SNOW_COUNT, 26, 12, 28), []);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  const assets = useMemo(() => {
    const geo = new THREE.OctahedronGeometry(0.022, 0);
    const mat = new THREE.MeshBasicMaterial({
      color: nightMode ? '#dcecff' : '#ffffff',
      transparent: true,
      opacity: nightMode ? 0.82 : 0.9,
      depthWrite: false,
    });
    return { geo, mat };
  }, [nightMode]);

  useEffect(() => {
    return () => {
      assets.geo.dispose();
      assets.mat.dispose();
    };
  }, [assets]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const store = useConfiguratorStore.getState();
    const highwaySpeed = store.drivingMode === 'highway' ? store.speedKmh / 3.6 : 0;

    const mesh = snowRef.current;
    if (!mesh) return;
    for (let i = 0; i < SNOW_COUNT; i++) {
      const s = seeds[i];
      s.y -= (1.35 * s.speed) * dt;
      s.x += Math.sin(t * 0.9 + s.phase) * 0.55 * dt;
      s.z -= (highwaySpeed * 0.55 + Math.cos(t * 0.7 + s.phase) * 0.35) * dt;

      if (s.y < 0.04) {
        s.y = 11.5;
        s.x = (Math.random() - 0.5) * 26;
        s.z = (Math.random() - 0.5) * 28;
      }
      if (s.z < -14) s.z += 28;
      if (s.z > 14) s.z -= 28;

      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(t * 0.8 + s.phase, t * 0.6, s.phase);
      dummy.scale.setScalar(s.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={snowRef}
      name="weather_snow_3d"
      args={[assets.geo, assets.mat, SNOW_COUNT]}
      frustumCulled={false}
    />
  );
}

/**
 * Real-time GPU-instanced Rain & Snow weather effects.
 * Automatically reacts to Night Highway vehicle speed!
 */
export function WeatherEffects3D({ weatherMode, nightMode }: WeatherEffects3DProps) {
  if (weatherMode === 'rain') return <RainSystem nightMode={nightMode} />;
  if (weatherMode === 'snow') return <SnowSystem nightMode={nightMode} />;
  return null;
}
