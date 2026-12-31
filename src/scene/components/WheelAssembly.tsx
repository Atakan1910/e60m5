import { useMemo } from 'react';
import type { WheelOption } from '../../config/e60Config';
import { getPbrProps } from '../pbrTextures';

interface WheelAssemblyProps {
  position: [number, number, number];
  side: 'left' | 'right';
  wheel: WheelOption;
}

export function WheelAssembly({ position, side, wheel }: WheelAssemblyProps) {
  const spokeAngles = useMemo(() => {
    const arr: number[] = [];
    for (let i = 0; i < wheel.spokes; i++) {
      arr.push((i / wheel.spokes) * Math.PI * 2);
    }
    return arr;
  }, [wheel.spokes]);

  const flip = side === 'left' ? 1 : -1;

  return (
    <group position={position}>
      {/* Tire Tread (Hollow Outer Cylinder so Rim & Spokes are fully exposed) */}
      <mesh rotation={[0, 0, Math.PI / 2]} castShadow receiveShadow>
        <cylinderGeometry args={[0.365, 0.365, 0.27, 40, 1, true]} />
        <meshStandardMaterial {...getPbrProps('rubber')} color="#14161a" roughness={0.86} metalness={0.0} />
      </mesh>

      {/* Outer & Inner Tire Sidewalls (Torus) */}
      <mesh rotation={[0, Math.PI / 2, 0]} position={[flip * 0.11, 0, 0]}>
        <torusGeometry args={[0.31, 0.055, 16, 36]} />
        <meshStandardMaterial {...getPbrProps('rubber')} color="#17191e" roughness={0.84} metalness={0.0} />
      </mesh>
      <mesh rotation={[0, Math.PI / 2, 0]} position={[-flip * 0.11, 0, 0]}>
        <torusGeometry args={[0.31, 0.055, 16, 36]} />
        <meshStandardMaterial {...getPbrProps('rubber')} color="#14161a" roughness={0.86} metalness={0.0} />
      </mesh>

      {/* Deep-Dish Inner Rim Barrel */}
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.258, 0.258, 0.26, 32, 1, true]} />
        <meshStandardMaterial {...getPbrProps('metal')} color="#1c2026" metalness={0.85} roughness={0.28} />
      </mesh>

      {/* Outer Alloy Rim Lip */}
      <mesh rotation={[0, Math.PI / 2, 0]} position={[flip * 0.135, 0, 0]}>
        <torusGeometry args={[0.258, 0.018, 14, 36]} />
        <meshStandardMaterial
          {...getPbrProps('chrome')}
          color={wheel.color}
          metalness={wheel.metalness}
          roughness={wheel.roughness}
        />
      </mesh>

      {/* Ventilated Brake Disc Rotor (Recessed behind spokes) */}
      <mesh rotation={[0, 0, Math.PI / 2]} position={[flip * 0.04, 0, 0]}>
        <cylinderGeometry args={[0.205, 0.205, 0.022, 32]} />
        <meshStandardMaterial {...getPbrProps('cast_metal')} color="#9aa3b0" metalness={0.88} roughness={0.28} />
      </mesh>

      {/* M Performance Blue Brake Caliper */}
      <mesh position={[flip * 0.075, 0.07, -0.13]} rotation={[0.38, 0, 0]}>
        <boxGeometry args={[0.068, 0.145, 0.08]} />
        <meshStandardMaterial {...getPbrProps('painted_metal')} color="#1d5bd6" metalness={0.72} roughness={0.24} />
      </mesh>

      {/* Exposed Sculpted Wheel Spokes */}
      <group position={[flip * 0.125, 0, 0]}>
        {spokeAngles.map((angle, idx) => (
          <group key={idx} rotation={[angle, 0, 0]}>
            <mesh position={[0, 0.138, 0]}>
              <boxGeometry
                args={[
                  0.026,
                  0.235,
                  wheel.id === 'style167' ? 0.048 : wheel.id === 'forged' ? 0.032 : 0.022,
                ]}
              />
              <meshStandardMaterial
                {...getPbrProps('metal')}
                color={wheel.color}
                metalness={wheel.metalness}
                roughness={wheel.roughness}
              />
            </mesh>
          </group>
        ))}

        {/* Center Hub & Lug Ring (Debadged clean machined aluminum) */}
        <mesh rotation={[0, 0, Math.PI / 2]} position={[flip * 0.012, 0, 0]}>
          <cylinderGeometry args={[0.062, 0.068, 0.032, 24]} />
          <meshStandardMaterial {...getPbrProps('metal')} color="#2a303a" metalness={0.85} roughness={0.24} />
        </mesh>
        <mesh rotation={[0, 0, Math.PI / 2]} position={[flip * 0.029, 0, 0]}>
          <cylinderGeometry args={[0.038, 0.038, 0.01, 24]} />
          <meshStandardMaterial {...getPbrProps('chrome')} color={wheel.color} metalness={0.94} roughness={0.14} />
        </mesh>
      </group>
    </group>
  );
}
