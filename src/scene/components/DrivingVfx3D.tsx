import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { getCarById } from '../../config/bmwFleet';
import {
  isRoadDrivingMode,
  liveDriveMotion,
  useConfiguratorStore,
} from '../../store/useConfiguratorStore';
import {
  SKID_POOL_SIZE,
  SMOKE_POOL_SIZE,
  SPARK_POOL_SIZE,
  SkidMarkPool,
  SmokeParticlePool,
  SparkParticlePool,
} from './drivingVfxMath';
import { getPbrProps } from '../pbrTextures';

let cachedSmokeTex: THREE.CanvasTexture | null = null;
let cachedSkidTex: THREE.CanvasTexture | null = null;

function getSmokePuffTexture(): THREE.CanvasTexture | null {
  if (cachedSmokeTex) return cachedSmokeTex;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  g.addColorStop(0.0, 'rgba(235, 238, 242, 0.75)');
  g.addColorStop(0.42, 'rgba(218, 224, 230, 0.42)');
  g.addColorStop(0.78, 'rgba(200, 206, 214, 0.14)');
  g.addColorStop(1.0, 'rgba(200, 206, 214, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedSmokeTex = tex;
  return tex;
}

function getSkidMarkTexture(): THREE.CanvasTexture | null {
  if (cachedSkidTex) return cachedSkidTex;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.clearRect(0, 0, 64, 128);
  // Dual-rib dark rubber tread strip with softly feathered edges
  const grad = ctx.createLinearGradient(0, 0, 64, 0);
  grad.addColorStop(0.0, 'rgba(10, 11, 14, 0.0)');
  grad.addColorStop(0.18, 'rgba(10, 11, 14, 0.62)');
  grad.addColorStop(0.44, 'rgba(14, 15, 18, 0.45)');
  grad.addColorStop(0.5, 'rgba(10, 11, 14, 0.16)');
  grad.addColorStop(0.56, 'rgba(14, 15, 18, 0.45)');
  grad.addColorStop(0.82, 'rgba(10, 11, 14, 0.62)');
  grad.addColorStop(1.0, 'rgba(10, 11, 14, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedSkidTex = tex;
  return tex;
}

const _dummy = new THREE.Object3D();
const _zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
const _smokeColorScratch = new THREE.Color();

/** Returns exhaust tip X offsets relative to centerline for each exhaustStyle */
function getExhaustTipXs(exhaustStyle: string): readonly number[] {
  switch (exhaustStyle) {
    case 'center_dual':
    case 'center_gtr':
      return [-0.14, 0.14];
    case 'twin_left':
      return [0.48, 0.62];
    case 'twin_right':
      return [-0.62, -0.48];
    case 'jdm_single':
      return [-0.52];
    case 'quad_m':
      return [-0.62, -0.46, 0.46, 0.62];
    case 'dual_oval':
    case 'jdm_dual':
    case 'side_dual':
    default:
      return [-0.54, 0.54];
  }
}

/**
 * Zero-GC, Object-Pooled Real-Time Driving VFX System:
 * - Tire smoke puffs (InstancedMesh, 96 pooled puffs)
 * - Road-conforming asphalt skid marks (InstancedMesh, 144 pooled quads)
 * - Barrier scrape metallic sparks (InstancedMesh, 56 pooled glowing streaks)
 * - Synchronized Exhaust Backfire Flames (blue-white core + orange-amber outer tongues)
 *
 * Permanently mounted OUTSIDE vehicle Suspense with ZERO extra lights -> ZERO shader recompilation!
 */
export const DrivingVfx3D = memo(function DrivingVfx3D() {
  const { gl } = useThree();
  const activeCarId = useConfiguratorStore((s) => s.activeCarId);
  const highwayResetNonce = useConfiguratorStore((s) => s.highwayResetNonce);
  const car = getCarById(activeCarId);

  const smokeMeshRef = useRef<THREE.InstancedMesh>(null);
  const skidMeshRef = useRef<THREE.InstancedMesh>(null);
  const sparkMeshRef = useRef<THREE.InstancedMesh>(null);
  const flameRootRef = useRef<THREE.Group>(null);
  const outerFlameRefs = useRef<(THREE.Mesh | null)[]>([]);
  const innerFlameRefs = useRef<(THREE.Mesh | null)[]>([]);

  const smokePoolRef = useRef(new SmokeParticlePool(SMOKE_POOL_SIZE));
  const skidPoolRef = useRef(new SkidMarkPool(SKID_POOL_SIZE));
  const sparkPoolRef = useRef(new SparkParticlePool(SPARK_POOL_SIZE));

  const smokeAccumRef = useRef(0);
  const skidAccumRef = useRef(0);
  const sparkAccumRef = useRef(0);

  const tipXs = useMemo(() => getExhaustTipXs(car.exhaustStyle), [car.exhaustStyle]);

  const assets = useMemo(() => {
    const smokeTex = getSmokePuffTexture();
    const skidTex = getSkidMarkTexture();

    const smokeGeo = new THREE.PlaneGeometry(1, 1);
    const smokeMat = new THREE.MeshBasicMaterial({
      map: smokeTex ?? undefined,
      color: '#dce2e8',
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const skidGeo = new THREE.PlaneGeometry(1, 1);
    skidGeo.rotateX(-Math.PI / 2);
    const skidMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('rubber', { includeAlbedo: false, useBumpInsteadOfNormal: true }),
      map: skidTex ?? undefined,
      color: '#101216',
      roughness: 0.88,
      metalness: 0.0,
      transparent: true,
      opacity: 0.54,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });

    const sparkGeo = new THREE.BoxGeometry(0.022, 0.022, 0.28);
    const sparkMat = new THREE.MeshBasicMaterial({
      color: '#ffb438',
      toneMapped: false,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    // Tapered exhaust flame cones pointing cleanly backward (-Z)
    const outerFlameGeo = new THREE.ConeGeometry(0.075, 0.62, 10, 1, true);
    outerFlameGeo.rotateX(-Math.PI / 2);
    outerFlameGeo.translate(0, 0, -0.31);
    const outerFlameMat = new THREE.MeshBasicMaterial({
      color: '#ff6a12',
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });

    const innerFlameGeo = new THREE.ConeGeometry(0.042, 0.36, 8, 1, true);
    innerFlameGeo.rotateX(-Math.PI / 2);
    innerFlameGeo.translate(0, 0, -0.18);
    const innerFlameMat = new THREE.MeshBasicMaterial({
      color: '#9ce4ff',
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });

    return {
      smokeGeo,
      smokeMat,
      skidGeo,
      skidMat,
      sparkGeo,
      sparkMat,
      outerFlameGeo,
      outerFlameMat,
      innerFlameGeo,
      innerFlameMat,
    };
  }, []);

  // Pre-upload tire smoke & skid mark procedural CanvasTextures to GPU on mount (0ms stall on first drift!)
  useEffect(() => {
    const smokeTex = assets.smokeMat.map;
    const skidTex = assets.skidMat.map;
    try {
      if (smokeTex) gl.initTexture(smokeTex);
      if (skidTex) gl.initTexture(skidTex);
    } catch {
      // ignore in headless test environments
    }
  }, [gl, assets]);

  useEffect(() => {
    smokePoolRef.current.clear();
    skidPoolRef.current.clear();
    sparkPoolRef.current.clear();
  }, [highwayResetNonce, activeCarId]);

  useEffect(() => {
    return () => {
      assets.smokeGeo.dispose();
      assets.smokeMat.dispose();
      assets.skidGeo.dispose();
      assets.skidMat.dispose();
      assets.sparkGeo.dispose();
      assets.sparkMat.dispose();
      assets.outerFlameGeo.dispose();
      assets.outerFlameMat.dispose();
      assets.innerFlameGeo.dispose();
      assets.innerFlameMat.dispose();
    };
  }, [assets]);

  useFrame((state, delta) => {
    const store = useConfiguratorStore.getState();
    const isRoad = isRoadDrivingMode(store.drivingMode);

    // Zero CPU/GPU work when in showroom/dyno and all VFX pools are already hidden
    if (
      !isRoad &&
      !smokeMeshRef.current?.visible &&
      !skidMeshRef.current?.visible &&
      !sparkMeshRef.current?.visible
    ) {
      return;
    }

    const dt = Math.min(delta, 0.05);
    const planarSpeedMps = isRoad ? Math.hypot(liveDriveMotion.vx, liveDriveMotion.vz) : 0;
    const absSpeedKmh = Math.max(Math.abs(liveDriveMotion.speedKmh), planarSpeedMps * 3.6);

    const halfTrackX = 0.82;
    const rearAxleZ = -car.lengthMeters * 0.3;
    const frontAxleZ = car.lengthMeters * 0.3;
    const carX = liveDriveMotion.x;
    const carY = liveDriveMotion.y;
    const carZ = liveDriveMotion.z;
    const heading = liveDriveMotion.heading;
    const cosH = Math.cos(heading);
    const sinH = Math.sin(heading);

    // 1. Spawn World-Space Tire Smoke & Permanent-Asphalt Skid Marks (360° donuts leave true circular rings!)
    const slipActive =
      isRoad &&
      !store.crashed &&
      (liveDriveMotion.wheelSpinRatio > 0.22 ||
        (absSpeedKmh > 10 &&
          (liveDriveMotion.driftIntensity > 0.14 ||
            liveDriveMotion.rearWheelsLocked ||
            (liveDriveMotion.brakingActive && !store.absEnabled && absSpeedKmh > 38) ||
            liveDriveMotion.tireSlipRatio > 0.82)));

    const surface = liveDriveMotion.surfaceType;
    if (surface === 'gravel') {
      _smokeColorScratch.set('#b8a484');
    } else if (surface === 'wet' || surface === 'snow') {
      _smokeColorScratch.set('#dce8f4');
    } else {
      _smokeColorScratch.set('#d8dde4');
    }
    assets.smokeMat.color.copy(_smokeColorScratch);

    const smokePool = smokePoolRef.current;
    const skidPool = skidPoolRef.current;
    const sparkPool = sparkPoolRef.current;
    const vfxMult = store.vfxDensity === 'low' ? 0.35 : store.vfxDensity === 'medium' ? 0.65 : 1.0;

    if (slipActive || (isRoad && surface === 'gravel' && absSpeedKmh > 30)) {
      const intensity = Math.max(
        liveDriveMotion.driftIntensity,
        liveDriveMotion.wheelSpinRatio,
        liveDriveMotion.rearWheelsLocked ? 0.88 : 0,
        surface === 'gravel' ? 0.42 : 0,
      );
      smokeAccumRef.current += dt * (22 + intensity * 38) * vfxMult;
      while (smokeAccumRef.current >= 1) {
        smokeAccumRef.current -= 1;
        for (let side = -1; side <= 1; side += 2) {
          const lx = side * halfTrackX;
          const wx = carX + lx * cosH + rearAxleZ * sinH;
          const wz = carZ - lx * sinH + rearAxleZ * cosH;
          smokePool.spawn(
            wx + (Math.random() - 0.5) * 0.18,
            carY + 0.14,
            wz + (Math.random() - 0.5) * 0.18,
            liveDriveMotion.vx * 0.14 + (Math.random() - 0.5) * 0.9,
            0.55 + Math.random() * 0.55,
            liveDriveMotion.vz * 0.14 + (Math.random() - 0.5) * 0.9,
            0.75 + Math.random() * 0.55,
            0.26 + intensity * 0.18,
            1.25 + intensity * 0.9,
            Math.random() * Math.PI * 2,
          );
        }
      }

      // Stamp world-space skid marks directly on the asphalt surface!
      if (slipActive && surface !== 'snow') {
        skidAccumRef.current += dt * Math.max(14, planarSpeedMps * 1.55);
        while (skidAccumRef.current >= 1) {
          skidAccumRef.current -= 1;
          const stripLen = Math.max(0.5, Math.min(2.2, planarSpeedMps * 0.068));
          const travelHeading =
            planarSpeedMps > 1.5 ? Math.atan2(liveDriveMotion.vx, liveDriveMotion.vz) : heading;
          for (let side = -1; side <= 1; side += 2) {
            const lx = side * halfTrackX;
            const wx = carX + lx * cosH + rearAxleZ * sinH;
            const wz = carZ - lx * sinH + rearAxleZ * cosH;
            skidPool.stampWorld(
              wx,
              carY + 0.02,
              wz,
              travelHeading,
              liveDriveMotion.rootRotX,
              liveDriveMotion.rootRotZ,
              0.27,
              stripLen,
              7.5,
            );

            if (liveDriveMotion.brakingActive && !store.absEnabled) {
              const fwx = carX + lx * cosH + frontAxleZ * sinH;
              const fwz = carZ - lx * sinH + frontAxleZ * cosH;
              skidPool.stampWorld(
                fwx,
                carY + 0.02,
                fwz,
                travelHeading,
                liveDriveMotion.rootRotX,
                liveDriveMotion.rootRotZ,
                0.25,
                stripLen,
                7.0,
              );
            }
          }
        }
      }
    } else {
      smokeAccumRef.current = 0;
      skidAccumRef.current = 0;
    }

    // 2. Spawn World-Space Barrier Scrape Sparks whenever scraping cliff wall or guardrail
    if (isRoad && liveDriveMotion.barrierScrape > 0.12 && absSpeedKmh > 14) {
      sparkAccumRef.current += dt * (28 + liveDriveMotion.barrierScrape * 65) * vfxMult;
      const wallSign = liveDriveMotion.barrierSide !== 0 ? liveDriveMotion.barrierSide : 1;
      while (sparkAccumRef.current >= 1) {
        sparkAccumRef.current -= 1;
        const localSideX = wallSign * 0.96;
        const localZ = (Math.random() - 0.35) * (car.lengthMeters * 0.55);
        const sx = carX + localSideX * cosH + localZ * sinH;
        const sy = carY + 0.36 + Math.random() * 0.32;
        const sz = carZ - localSideX * sinH + localZ * cosH;
        const kickLat = -wallSign * (1.8 + Math.random() * 3.5);
        const kickBack = -(1.5 + Math.random() * 3.5);
        sparkPool.spawn(
          sx,
          sy,
          sz,
          liveDriveMotion.vx * 0.35 + kickLat * cosH + kickBack * sinH,
          1.4 + Math.random() * 3.2,
          liveDriveMotion.vz * 0.35 - kickLat * sinH + kickBack * cosH,
          0.22 + Math.random() * 0.28,
        );
      }
    } else {
      sparkAccumRef.current = 0;
    }

    // 3. Step all 3 zero-GC pools in pure 3D world space (skip empty pools & GPU uploads when idle!)
    smokePool.step(dt, 0);
    skidPool.step(dt);
    sparkPool.step(dt, 0, carY);

    const smokeMesh = smokeMeshRef.current;
    if (smokeMesh) {
      let anySmoke = false;
      const camQuat = state.camera.quaternion;
      for (let i = 0; i < SMOKE_POOL_SIZE; i++) {
        if (smokePool.active[i] === 0) {
          if (smokeMesh.visible) smokeMesh.setMatrixAt(i, _zeroMatrix);
          continue;
        }
        anySmoke = true;
        const frac = smokePool.age[i] / smokePool.maxAge[i];
        const fadeOut = frac > 0.7 ? (1 - frac) / 0.3 : 1;
        const sc =
          (smokePool.startScale[i] + (smokePool.endScale[i] - smokePool.startScale[i]) * frac) *
          Math.max(0.01, fadeOut);
        _dummy.position.set(smokePool.x[i], smokePool.y[i], smokePool.z[i]);
        _dummy.quaternion.copy(camQuat);
        _dummy.rotateZ(smokePool.rot[i]);
        _dummy.scale.set(sc, sc, sc);
        _dummy.updateMatrix();
        smokeMesh.setMatrixAt(i, _dummy.matrix);
      }
      if (anySmoke || smokeMesh.visible) {
        smokeMesh.visible = anySmoke;
        smokeMesh.instanceMatrix.needsUpdate = true;
      }
    }

    const skidMesh = skidMeshRef.current;
    if (skidMesh) {
      let anySkid = false;
      if (isRoad) {
        for (let i = 0; i < SKID_POOL_SIZE; i++) {
          if (skidPool.active[i] === 0) {
            if (skidMesh.visible) skidMesh.setMatrixAt(i, _zeroMatrix);
            continue;
          }
          anySkid = true;
          _dummy.position.set(skidPool.x[i], skidPool.y[i], skidPool.z[i]);
          _dummy.rotation.order = 'YXZ';
          _dummy.rotation.set(skidPool.pitch[i], skidPool.heading[i], skidPool.roll[i]);
          _dummy.scale.set(skidPool.width[i], 1, skidPool.length[i]);
          _dummy.updateMatrix();
          skidMesh.setMatrixAt(i, _dummy.matrix);
        }
      }
      if (anySkid || skidMesh.visible) {
        skidMesh.visible = anySkid;
        skidMesh.instanceMatrix.needsUpdate = true;
      }
    }

    const sparkMesh = sparkMeshRef.current;
    if (sparkMesh) {
      let anySpark = false;
      for (let i = 0; i < SPARK_POOL_SIZE; i++) {
        if (sparkPool.active[i] === 0) {
          if (sparkMesh.visible) sparkMesh.setMatrixAt(i, _zeroMatrix);
          continue;
        }
        anySpark = true;
        const frac = sparkPool.age[i] / sparkPool.maxAge[i];
        const sc = Math.max(0.05, 1 - frac);
        _dummy.position.set(sparkPool.x[i], sparkPool.y[i], sparkPool.z[i]);
        _dummy.rotation.set(
          sparkPool.vy[i] * 0.08,
          Math.atan2(sparkPool.vx[i], sparkPool.vz[i] || 0.01),
          0,
        );
        _dummy.scale.set(sc, sc, sc * (1 + Math.min(2.2, planarSpeedMps * 0.05)));
        _dummy.updateMatrix();
        sparkMesh.setMatrixAt(i, _dummy.matrix);
      }
      if (anySpark || sparkMesh.visible) {
        sparkMesh.visible = anySpark;
        sparkMesh.instanceMatrix.needsUpdate = true;
      }
    }

    // 4. Exhaust flame visual mesh disabled (exhaust pops remain audio-only on gear shifts)
    if (flameRootRef.current && flameRootRef.current.visible) {
      flameRootRef.current.visible = false;
    }
  }, -3);

  const exhaustZ = -(car.lengthMeters * 0.5) - 0.02;
  const exhaustY = 0.25;

  return (
    <group name="driving_vfx_3d">
      <instancedMesh
        ref={smokeMeshRef}
        args={[assets.smokeGeo, assets.smokeMat, SMOKE_POOL_SIZE]}
        frustumCulled={false}
        renderOrder={4}
      />
      <instancedMesh
        ref={skidMeshRef}
        args={[assets.skidGeo, assets.skidMat, SKID_POOL_SIZE]}
        frustumCulled={false}
        renderOrder={2}
      />
      <instancedMesh
        ref={sparkMeshRef}
        args={[assets.sparkGeo, assets.sparkMat, SPARK_POOL_SIZE]}
        frustumCulled={false}
        renderOrder={5}
      />

      {/* Synchronized Exhaust Backfire Flames (no extra pointLights -> 0 shader recompilations!) */}
      <group ref={flameRootRef} visible={false}>
        {tipXs.map((tx, idx) => (
          <group key={idx} position={[tx, exhaustY, exhaustZ]}>
            <mesh
              ref={(el) => {
                outerFlameRefs.current[idx] = el;
              }}
              geometry={assets.outerFlameGeo}
              material={assets.outerFlameMat}
            />
            <mesh
              ref={(el) => {
                innerFlameRefs.current[idx] = el;
              }}
              geometry={assets.innerFlameGeo}
              material={assets.innerFlameMat}
            />
          </group>
        ))}
      </group>
    </group>
  );
});
