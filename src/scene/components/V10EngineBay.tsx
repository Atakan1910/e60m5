interface V10EngineBayProps {
  hoodOpen: boolean;
  engineRunning: boolean;
}

export function V10EngineBay({ hoodOpen, engineRunning }: V10EngineBayProps) {
  return (
    <group position={[0, 0.68, 1.38]}>
      {/* Engine Bay Tub / Inner Fenders */}
      <mesh position={[0, -0.1, 0]} receiveShadow>
        <boxGeometry args={[1.38, 0.22, 1.18]} />
        <meshStandardMaterial color="#0e1116" roughness={0.85} metalness={0.2} />
      </mesh>

      {/* Main V10 Block Core */}
      <mesh position={[0, 0.06, -0.02]} castShadow>
        <boxGeometry args={[0.72, 0.28, 0.86]} />
        <meshStandardMaterial color="#232832" metalness={0.78} roughness={0.34} />
      </mesh>

      {/* Left & Right Matte Black Carbon Intake Plenums (S85 Signature Twin Plenum) */}
      {[-0.25, 0.25].map((x, idx) => (
        <group key={idx} position={[x, 0.21, -0.04]} rotation={[0, 0, x < 0 ? 0.16 : -0.16]}>
          <mesh castShadow>
            <boxGeometry args={[0.28, 0.11, 0.78]} />
            <meshStandardMaterial color="#171a20" metalness={0.35} roughness={0.42} />
          </mesh>
          {/* 5 Velocity-Stack Ribs per Bank (Total 10 Cylinders) */}
          {[-0.28, -0.14, 0, 0.14, 0.28].map((z, ribIdx) => (
            <mesh key={ribIdx} position={[0, 0.055, z]}>
              <boxGeometry args={[0.24, 0.025, 0.06]} />
              <meshStandardMaterial color="#3c4452" metalness={0.85} roughness={0.22} />
            </mesh>
          ))}
        </group>
      ))}

      {/* Central V10 Silver Accent Bridge */}
      <mesh position={[0, 0.245, -0.04]}>
        <boxGeometry args={[0.14, 0.035, 0.72]} />
        <meshStandardMaterial color="#b4bcc8" metalness={0.92} roughness={0.18} />
      </mesh>

      {/* Brushed Aluminum Strut Tower Brace */}
      <mesh position={[0, 0.295, -0.22]} rotation={[0, 0, 0]}>
        <boxGeometry args={[1.34, 0.03, 0.055]} />
        <meshStandardMaterial color="#cfd6e0" metalness={0.92} roughness={0.16} />
      </mesh>
      {[-0.62, 0.62].map((x, idx) => (
        <mesh key={idx} position={[x, 0.24, -0.22]}>
          <cylinderGeometry args={[0.09, 0.1, 0.09, 20]} />
          <meshStandardMaterial color="#2c323d" metalness={0.75} roughness={0.3} />
        </mesh>
      ))}

      {/* Dual Cold-Air Intake Ducts */}
      {[-0.25, 0.25].map((x, idx) => (
        <mesh key={idx} position={[x, 0.18, 0.44]} rotation={[0.22, 0, 0]}>
          <cylinderGeometry args={[0.065, 0.075, 0.26, 16]} />
          <meshStandardMaterial color="#16191f" roughness={0.55} metalness={0.25} />
        </mesh>
      ))}

      {/* Front Radiator & Cooling Fan Shroud */}
      <mesh position={[0, 0.04, 0.56]}>
        <boxGeometry args={[1.1, 0.34, 0.06]} />
        <meshStandardMaterial color="#2e3540" metalness={0.8} roughness={0.35} />
      </mesh>

      {/* Subtle Warm Engine Bay Work Light when Hood is Open */}
      {hoodOpen && (
        <pointLight
          position={[0, 0.65, 0.1]}
          intensity={engineRunning ? 2.4 : 1.5}
          distance={2.6}
          color={engineRunning ? '#ffe7c2' : '#d7e6ff'}
        />
      )}
    </group>
  );
}
