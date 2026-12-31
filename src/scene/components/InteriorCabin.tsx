import { getPbrProps } from '../pbrTextures';

interface InteriorCabinProps {
  nightMode: boolean;
  engineRunning: boolean;
}

export function InteriorCabin({ nightMode, engineRunning }: InteriorCabinProps) {
  const gaugeGlow = nightMode || engineRunning;

  return (
    <group position={[0, 0.52, -0.1]}>
      {/* Floor Carpet */}
      <mesh position={[0, -0.04, 0]} receiveShadow>
        <boxGeometry args={[1.52, 0.06, 2.02]} />
        <meshStandardMaterial {...getPbrProps('fabric')} color="#111318" roughness={0.92} metalness={0.0} />
      </mesh>

      {/* Center Transmission Tunnel & Console */}
      <mesh position={[0, 0.14, 0.15]}>
        <boxGeometry args={[0.28, 0.3, 1.55]} />
        <meshStandardMaterial {...getPbrProps('leather')} color="#191c22" roughness={0.58} metalness={0.0} />
      </mesh>

      {/* Brushed Aluminum Console Trim + SMG Shifter */}
      <mesh position={[0, 0.295, 0.32]}>
        <boxGeometry args={[0.2, 0.02, 0.55]} />
        <meshStandardMaterial {...getPbrProps('metal')} color="#7a828f" metalness={0.86} roughness={0.24} />
      </mesh>
      <mesh position={[0, 0.38, 0.36]} rotation={[-0.15, 0, 0]}>
        <cylinderGeometry args={[0.026, 0.018, 0.15, 16]} />
        <meshStandardMaterial {...getPbrProps('chrome')} color="#cfd5df" metalness={0.92} roughness={0.18} />
      </mesh>

      {/* E60 Double-Binnacle Dashboard */}
      <mesh position={[0, 0.42, 0.78]}>
        <boxGeometry args={[1.52, 0.28, 0.46]} />
        <meshStandardMaterial {...getPbrProps('plastic')} color="#15181e" roughness={0.62} metalness={0.02} />
      </mesh>
      {/* iDrive Screen Hood */}
      <mesh position={[0, 0.58, 0.74]}>
        <boxGeometry args={[0.32, 0.12, 0.24]} />
        <meshStandardMaterial {...getPbrProps('plastic')} color="#12151b" roughness={0.62} metalness={0.02} />
      </mesh>
      {/* iDrive Screen Display */}
      <mesh position={[0, 0.57, 0.618]}>
        <planeGeometry args={[0.24, 0.085]} />
        <meshStandardMaterial
          color="#101826"
          emissive={engineRunning ? '#ff8b1f' : '#1b283d'}
          emissiveIntensity={engineRunning ? 0.85 : 0.2}
        />
      </mesh>

      {/* Instrument Cluster Binnacle (Driver Left) */}
      <mesh position={[0.42, 0.57, 0.74]}>
        <boxGeometry args={[0.4, 0.14, 0.24]} />
        <meshStandardMaterial {...getPbrProps('plastic')} color="#12151b" roughness={0.62} metalness={0.02} />
      </mesh>
      {/* Glowing Amber E60 Gauges */}
      {[-0.08, 0.08].map((dx, idx) => (
        <mesh key={idx} position={[0.42 + dx, 0.56, 0.618]}>
          <ringGeometry args={[0.032, 0.046, 24]} />
          <meshStandardMaterial
            color="#ff9922"
            emissive="#ff8800"
            emissiveIntensity={gaugeGlow ? 2.1 : 0.15}
            toneMapped={false}
          />
        </mesh>
      ))}

      {/* M Sport Steering Wheel */}
      <group position={[0.42, 0.52, 0.48]} rotation={[0.32, 0, 0]}>
        <mesh>
          <torusGeometry args={[0.16, 0.022, 14, 32]} />
          <meshStandardMaterial {...getPbrProps('leather')} color="#14171c" roughness={0.54} metalness={0.0} />
        </mesh>
        <mesh>
          <cylinderGeometry args={[0.055, 0.055, 0.04, 20]} />
          <meshStandardMaterial {...getPbrProps('plastic')} color="#232830" roughness={0.52} metalness={0.04} />
        </mesh>
      </group>

      {/* Front M Sport Seats (Left & Right) */}
      {[-0.42, 0.42].map((x, idx) => (
        <group key={idx} position={[x, 0.14, 0.08]}>
          {/* Cushion */}
          <mesh>
            <boxGeometry args={[0.48, 0.13, 0.52]} />
            <meshStandardMaterial {...getPbrProps('leather')} color="#1c2026" roughness={0.56} metalness={0.0} />
          </mesh>
          {/* Backrest */}
          <mesh position={[0, 0.34, -0.22]} rotation={[-0.18, 0, 0]}>
            <boxGeometry args={[0.46, 0.58, 0.12]} />
            <meshStandardMaterial {...getPbrProps('leather')} color="#1c2026" roughness={0.56} metalness={0.0} />
          </mesh>
          {/* Headrest */}
          <mesh position={[0, 0.68, -0.29]} rotation={[-0.12, 0, 0]}>
            <boxGeometry args={[0.24, 0.16, 0.1]} />
            <meshStandardMaterial {...getPbrProps('leather')} color="#222730" roughness={0.56} metalness={0.0} />
          </mesh>
        </group>
      ))}

      {/* Rear Bench Seat */}
      <group position={[0, 0.15, -0.72]}>
        <mesh>
          <boxGeometry args={[1.4, 0.15, 0.48]} />
          <meshStandardMaterial {...getPbrProps('leather')} color="#1b1f26" roughness={0.58} metalness={0.0} />
        </mesh>
        <mesh position={[0, 0.32, -0.22]} rotation={[-0.16, 0, 0]}>
          <boxGeometry args={[1.4, 0.54, 0.13]} />
          <meshStandardMaterial {...getPbrProps('leather')} color="#1b1f26" roughness={0.58} metalness={0.0} />
        </mesh>
      </group>
    </group>
  );
}
