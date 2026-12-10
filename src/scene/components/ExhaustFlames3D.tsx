import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getCarExhaustTips, type BmwCarSpec } from '../../config/bmwFleet';
import { v10Audio } from '../../audio/v10EngineAudio';
import { useConfiguratorStore } from '../../store/useConfiguratorStore';

interface ExhaustFlames3DProps {
  car: BmwCarSpec;
}

/**
 * Multi-layered 3D Exhaust Backfire / Pops & Bangs Flame System.
 * Syncs with live overrun pops, high-RPM rev limiter bursts, Dyno pulls & Night Highway shifts.
 * Zero per-frame allocations.
 */
export function ExhaustFlames3D({ car }: ExhaustFlames3DProps) {
  const exhaustFlamesOn = useConfiguratorStore((s) => s.exhaustFlamesOn);
  const tips = useMemo(() => getCarExhaustTips(car), [car]);

  const groupRefs = useRef<(THREE.Group | null)[]>([]);
  const outerRefs = useRef<(THREE.Mesh | null)[]>([]);
  const innerRefs = useRef<(THREE.Mesh | null)[]>([]);
  const coreRefs = useRef<(THREE.Mesh | null)[]>([]);
  const lightRef = useRef<THREE.PointLight>(null);

  const prevRevRef = useRef(false);
  const manualBurstRef = useRef(0);
  const smoothedIntensityRef = useRef(0);

  const resources = useMemo(() => {
    // Tip-aligned flame cones pointing along +Z locally, rotated onto each exhaust tip vector
    const outerGeo = new THREE.ConeGeometry(0.056, 0.44, 14, 1, true);
    outerGeo.translate(0, 0.22, 0);
    outerGeo.rotateX(Math.PI / 2);

    const innerGeo = new THREE.ConeGeometry(0.036, 0.29, 12, 1, true);
    innerGeo.translate(0, 0.145, 0);
    innerGeo.rotateX(Math.PI / 2);

    const coreGeo = new THREE.ConeGeometry(0.024, 0.16, 10, 1, true);
    coreGeo.translate(0, 0.08, 0);
    coreGeo.rotateX(Math.PI / 2);

    const outerMat = new THREE.MeshBasicMaterial({
      color: '#ff6408',
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const innerMat = new THREE.MeshBasicMaterial({
      color: '#fff2b0',
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const coreMat = new THREE.MeshBasicMaterial({
      color: '#46b8ff',
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });

    return { outerGeo, innerGeo, coreGeo, outerMat, innerMat, coreMat };
  }, []);

  useEffect(() => {
    return () => {
      resources.outerGeo.dispose();
      resources.innerGeo.dispose();
      resources.coreGeo.dispose();
      resources.outerMat.dispose();
      resources.innerMat.dispose();
      resources.coreMat.dispose();
    };
  }, [resources]);

  // Precompute quaternions orienting +Z onto each tip's real direction vector
  const tipTransforms = useMemo(() => {
    const zAxis = new THREE.Vector3(0, 0, 1);
    return tips.map((t) => {
      const dir = new THREE.Vector3(...t.direction).normalize();
      const quat = new THREE.Quaternion().setFromUnitVectors(zAxis, dir);
      const euler = new THREE.Euler().setFromQuaternion(quat);
      return {
        position: t.position,
        rotation: [euler.x, euler.y, euler.z] as [number, number, number],
        scale: t.scale,
      };
    });
  }, [tips]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const store = useConfiguratorStore.getState();

    if (!store.exhaustFlamesOn || !store.engineRunning) {
      smoothedIntensityRef.current = 0;
      for (let i = 0; i < tips.length; i++) {
        const g = groupRefs.current[i];
        if (g) g.visible = false;
      }
      if (lightRef.current) lightRef.current.intensity = 0;
      prevRevRef.current = store.revving;
      return;
    }

    const stageScale =
      store.tuningStage === 'stage3'
        ? 1.52
        : store.tuningStage === 'stage2'
          ? 1.32
          : store.tuningStage === 'stage1'
            ? 1.14
            : 1.0;
    const varexScale = store.varexOpen ? 1.34 : 1.0;
    const flameBoost = stageScale * varexScale;

    // Trigger juicy multi-pop overrun burst when lifting off throttle at high RPM (hotter on VAREX & Stage 2/3!)
    const liftThreshold = store.varexOpen || store.tuningStage !== 'stock' ? 0.34 : 0.48;
    if (prevRevRef.current && !store.revving && store.rpm > car.redlineRpm * liftThreshold) {
      manualBurstRef.current = Math.min(1.35, 1.0 * Math.sqrt(flameBoost));
      v10Audio.triggerBackfire(1.1 * Math.sqrt(flameBoost));
    }
    prevRevRef.current = store.revving;

    // Also fire crackling bursts near rev limiter while holding Gaz Ver
    const rpmRatio = store.rpm / Math.max(car.redlineRpm, 1);
    if (store.revving && rpmRatio > (store.varexOpen ? 0.8 : 0.87)) {
      const limFlicker = Math.sin(state.clock.elapsedTime * 54) * 0.5 + 0.5;
      if (limFlicker > 0.58) {
        manualBurstRef.current = Math.max(manualBurstRef.current, 0.96 * Math.sqrt(flameBoost));
      }
    }

    manualBurstRef.current = Math.max(0, manualBurstRef.current - dt * 3.6);
    const audioFlame = v10Audio.getFlameIntensity() * Math.sqrt(flameBoost);
    const targetFlame = Math.min(1.45, Math.max(audioFlame, manualBurstRef.current));
    smoothedIntensityRef.current = THREE.MathUtils.lerp(
      smoothedIntensityRef.current,
      targetFlame,
      1 - Math.exp(-26 * dt),
    );

    const flame = smoothedIntensityRef.current;
    const t = state.clock.elapsedTime;
    const visible = flame > 0.04;

    resources.outerMat.opacity = Math.min(0.95, flame * 0.88);
    resources.innerMat.opacity = Math.min(0.98, flame * 1.02);
    resources.coreMat.opacity = Math.min(1.0, flame * 1.1);

    for (let i = 0; i < tipTransforms.length; i++) {
      const g = groupRefs.current[i];
      if (!g) continue;
      g.visible = visible;
      if (!visible) continue;

      const phase = t * 48 + i * 2.13;
      const flutter = 0.78 + 0.34 * Math.sin(phase) + 0.14 * Math.cos(phase * 1.7);
      const lenScale =
        (0.45 + flame * 1.12) *
        flutter *
        tipTransforms[i].scale *
        Math.min(1.45, Math.sqrt(flameBoost));
      const radScale = (0.65 + flame * 0.5) * tipTransforms[i].scale;

      const outer = outerRefs.current[i];
      const inner = innerRefs.current[i];
      const core = coreRefs.current[i];
      if (outer) {
        outer.scale.set(radScale, radScale, lenScale);
        outer.rotation.z = phase * 0.4;
      }
      if (inner) {
        inner.scale.set(radScale * 0.9, radScale * 0.9, lenScale * 0.85);
        inner.rotation.z = -phase * 0.55;
      }
      if (core) {
        core.scale.set(radScale * 0.95, radScale * 0.95, lenScale * 0.72);
      }
    }

    if (lightRef.current) {
      lightRef.current.intensity = visible ? flame * 5.2 * (0.82 + 0.25 * Math.sin(t * 60)) : 0;
    }
  });

  const isSideExit = car.exhaustStyle === 'side_dual';
  const lightPos: [number, number, number] = isSideExit
    ? [0, 0.34, -0.64]
    : [0, 0.32, -(car.lengthMeters * 0.5) - 0.35];

  return (
    <group name="exhaust_flames_3d" visible={exhaustFlamesOn}>
      {tipTransforms.map((tip, idx) => (
        <group
          key={idx}
          ref={(el) => {
            groupRefs.current[idx] = el;
          }}
          position={tip.position}
          rotation={tip.rotation}
          visible={false}
        >
          <mesh
            ref={(el) => {
              outerRefs.current[idx] = el;
            }}
            geometry={resources.outerGeo}
            material={resources.outerMat}
          />
          <mesh
            ref={(el) => {
              innerRefs.current[idx] = el;
            }}
            geometry={resources.innerGeo}
            material={resources.innerMat}
          />
          <mesh
            ref={(el) => {
              coreRefs.current[idx] = el;
            }}
            geometry={resources.coreGeo}
            material={resources.coreMat}
          />
        </group>
      ))}
      <pointLight
        ref={lightRef}
        position={lightPos}
        color="#ff7a18"
        intensity={0}
        distance={3.6}
        decay={2}
      />
    </group>
  );
}
