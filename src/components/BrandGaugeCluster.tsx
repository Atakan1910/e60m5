import { getCarBrand, getCarById, type BmwCarSpec, type BrandId } from '../config/bmwFleet';
import { useConfiguratorStore } from '../store/useConfiguratorStore';

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number): [number, number] {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

function describeArc(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number,
): string {
  const [sx, sy] = polarToCartesian(cx, cy, r, startDeg);
  const [ex, ey] = polarToCartesian(cx, cy, r, endDeg);
  const largeArc = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
  return `M ${sx.toFixed(1)} ${sy.toFixed(1)} A ${r} ${r} 0 ${largeArc} 1 ${ex.toFixed(1)} ${ey.toFixed(1)}`;
}

interface DialProps {
  car: BmwCarSpec;
  rpm: number;
  speedKmh: number;
  gear: number;
  revving: boolean;
  drivingMode: string;
}

function BmwMGauge({ car, rpm, speedKmh, gear, revving }: DialProps) {
  const maxScale = Math.ceil(car.redlineRpm / 1000) * 1000;
  const ratio = Math.min(1, Math.max(0, rpm / maxScale));
  const startDeg = -132;
  const sweepDeg = 264;
  const needleDeg = startDeg + ratio * sweepDeg;
  const redlineDeg = startDeg + ((car.redlineRpm - 500) / maxScale) * sweepDeg;
  const endDeg = startDeg + sweepDeg;
  const shiftActive = rpm > car.redlineRpm * 0.72;
  const shiftCount = Math.round(Math.max(0, (rpm - car.redlineRpm * 0.68) / (car.redlineRpm * 0.3)) * 10);
  const ticks = Math.ceil(maxScale / 1000);

  return (
    <div className="gauge-card gauge-bmw" aria-label="BMW M Devir Göstergesi">
      <svg viewBox="0 0 220 170" className="gauge-svg" role="img" aria-hidden="true">
        <defs>
          <radialGradient id="bmwFace" cx="50%" cy="50%" r="55%">
            <stop offset="0%" stopColor="#171b24" />
            <stop offset="100%" stopColor="#090c12" />
          </radialGradient>
        </defs>
        {/* Outer Satin Aluminum Ring */}
        <circle cx="110" cy="96" r="72" fill="url(#bmwFace)" stroke="rgba(210,224,244,0.34)" strokeWidth="2.4" />
        {/* BMW M Variable Redline Arc */}
        <path d={describeArc(110, 96, 61, redlineDeg, endDeg)} fill="none" stroke="#e32636" strokeWidth="5.5" strokeLinecap="round" />
        {/* Active RPM Sweep Glow */}
        {ratio > 0.01 && (
          <path
            d={describeArc(110, 96, 61, startDeg, needleDeg)}
            fill="none"
            stroke={rpm > car.redlineRpm * 0.88 ? '#ff3344' : '#ff8c24'}
            strokeWidth="3.2"
            strokeOpacity="0.85"
          />
        )}
        {/* Top BMW M Tri-Color Shift Lights */}
        {Array.from({ length: 10 }).map((_, i) => {
          const deg = -48 + i * 10.6;
          const [lx, ly] = polarToCartesian(110, 96, 80, deg);
          const lit = i < shiftCount;
          const color = i < 4 ? '#38a3ff' : i < 7 ? '#ffaa1d' : '#ff2233';
          return (
            <circle
              key={i}
              cx={lx}
              cy={ly}
              r={lit ? 3.2 : 2.3}
              fill={lit ? color : 'rgba(255,255,255,0.12)'}
            />
          );
        })}
        {/* Numerals */}
        {Array.from({ length: ticks + 1 }).map((_, n) => {
          const deg = startDeg + (n / ticks) * sweepDeg;
          const [tx, ty] = polarToCartesian(110, 96, 48, deg);
          const [x1, y1] = polarToCartesian(110, 96, 65, deg);
          const [x2, y2] = polarToCartesian(110, 96, 58, deg);
          const isRed = n * 1000 >= car.redlineRpm - 500;
          return (
            <g key={n}>
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={isRed ? '#ff3344' : '#d8e3f2'} strokeWidth="1.8" />
              <text
                x={tx}
                y={ty + 3.5}
                textAnchor="middle"
                fontSize="10.5"
                fontWeight="700"
                fill={isRed ? '#ff4252' : '#eef4fc'}
                fontFamily="var(--font-mono)"
              >
                {n}
              </text>
            </g>
          );
        })}
        {/* M Stripes */}
        <g transform="translate(97, 56) skewX(-18)">
          <rect x="0" y="0" width="6" height="8" fill="#38a3ff" />
          <rect x="8" y="0" width="6" height="8" fill="#1d4ed8" />
          <rect x="16" y="0" width="6" height="8" fill="#e32636" />
        </g>
        {/* Fiery Translucent BMW M Needle */}
        <g transform={`rotate(${needleDeg} 110 96)`}>
          <line x1="110" y1="106" x2="110" y2="34" stroke="#ff2e3a" strokeWidth="3" strokeLinecap="round" />
          <circle cx="110" cy="96" r="6.5" fill="#1e2430" stroke="#e5edf7" strokeWidth="1.6" />
        </g>
        {/* Center Gear & Speed Digital Window */}
        <rect x="78" y="118" width="64" height="32" rx="5" fill="#06080d" stroke="rgba(255,140,36,0.35)" strokeWidth="1" />
        <text x="95" y="139" textAnchor="middle" fontSize="14" fontWeight="800" fill={shiftActive ? '#ff3846' : '#ff9824'} fontFamily="var(--font-mono)">
          {gear > 0 ? `M${gear}` : 'N'}
        </text>
        <text x="125" y="138" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="#eef4fc" fontFamily="var(--font-mono)">
          {speedKmh}
        </text>
        <text x="125" y="147" textAnchor="middle" fontSize="6.5" fill="rgba(220,232,248,0.62)" fontFamily="var(--font-mono)">
          KM/H
        </text>
      </svg>
      <div className="gauge-footer">
        <span className="gauge-brand-tag">BMW M</span>
        <span className="gauge-rpm-readout">
          {rpm.toLocaleString('tr-TR')} <small>RPM</small>
        </span>
        <span className={`gauge-pill ${revving ? 'hot' : ''}`}>{car.engineCode}</span>
      </div>
    </div>
  );
}

function MercedesAmgGauge({ car, rpm, speedKmh, gear, revving }: DialProps) {
  const maxScale = Math.ceil(car.redlineRpm / 1000) * 1000;
  const ratio = Math.min(1, Math.max(0, rpm / maxScale));
  const startDeg = -135;
  const sweepDeg = 270;
  const needleDeg = startDeg + ratio * sweepDeg;
  const ticks = Math.ceil(maxScale / 1000);
  const upShift = rpm > car.redlineRpm * 0.85;

  return (
    <div className="gauge-card gauge-mercedes" aria-label="Mercedes-AMG Devir Göstergesi">
      <svg viewBox="0 0 220 170" className="gauge-svg" role="img" aria-hidden="true">
        <defs>
          <radialGradient id="amgFace" cx="50%" cy="45%" r="58%">
            <stop offset="0%" stopColor="#1e222b" />
            <stop offset="100%" stopColor="#090b10" />
          </radialGradient>
        </defs>
        {/* Brushed AMG Bezel */}
        <circle cx="110" cy="96" r="72" fill="url(#amgFace)" stroke="#a8b4c4" strokeWidth="3" />
        <circle cx="110" cy="96" r="66" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="1" />
        {/* Supersport AMG Glowing Arc */}
        {ratio > 0.01 && (
          <path
            d={describeArc(110, 96, 60, startDeg, needleDeg)}
            fill="none"
            stroke={upShift ? '#ff242e' : '#ffbb18'}
            strokeWidth="5"
          />
        )}
        <path
          d={describeArc(110, 96, 60, startDeg + ((car.redlineRpm - 600) / maxScale) * sweepDeg, startDeg + sweepDeg)}
          fill="none"
          stroke="#e61c28"
          strokeWidth="5"
        />
        {Array.from({ length: ticks + 1 }).map((_, n) => {
          const deg = startDeg + (n / ticks) * sweepDeg;
          const [tx, ty] = polarToCartesian(110, 96, 46, deg);
          return (
            <text
              key={n}
              x={tx}
              y={ty + 3.5}
              textAnchor="middle"
              fontSize="10.5"
              fontWeight="800"
              fontStyle="italic"
              fill={n * 1000 >= car.redlineRpm - 500 ? '#ff303c' : '#f2f6fc'}
              fontFamily="var(--font-display)"
            >
              {n}
            </text>
          );
        })}
        {/* Top AMG UP Shift Banner */}
        <rect x="74" y="8" width="72" height="15" rx="3" fill={upShift ? '#e61c28' : 'rgba(255,255,255,0.08)'} />
        <text x="110" y="19" textAnchor="middle" fontSize="9" fontWeight="800" fill={upShift ? '#ffffff' : 'rgba(255,255,255,0.55)'} fontFamily="var(--font-display)" letterSpacing="1.8">
          {upShift ? '▲ UP ▲' : 'AMG RACE'}
        </text>
        {/* AMG Wordmark */}
        <text x="110" y="68" textAnchor="middle" fontSize="9.5" fontWeight="800" fontStyle="italic" fill="#d8e0ec" letterSpacing="2">
          ///AMG
        </text>
        {/* Heavy Counterweighted AMG Red Needle */}
        <g transform={`rotate(${needleDeg} 110 96)`}>
          <polygon points="107,104 113,104 111.2,34 108.8,34" fill="#ff2430" />
          <circle cx="110" cy="96" r="8" fill="#181c24" stroke="#cfd8e6" strokeWidth="2" />
        </g>
        {/* Center Speed / Gear Box */}
        <text x="110" y="131" textAnchor="middle" fontSize="18" fontWeight="800" fill="#ffffff" fontFamily="var(--font-mono)">
          {speedKmh}
        </text>
        <text x="110" y="143" textAnchor="middle" fontSize="7.5" fill="#ffbb18" fontWeight="700" fontFamily="var(--font-mono)">
          {gear > 0 ? `S+ · VİTES ${gear}` : 'KM/H · N'}
        </text>
      </svg>
      <div className="gauge-footer">
        <span className="gauge-brand-tag">MERCEDES-AMG</span>
        <span className="gauge-rpm-readout">
          {rpm.toLocaleString('tr-TR')} <small>RPM</small>
        </span>
        <span className={`gauge-pill ${revving ? 'hot' : ''}`}>RACE</span>
      </div>
    </div>
  );
}

function AudiRsVirtualCockpit({ car, rpm, speedKmh, gear, revving }: DialProps) {
  const ratio = Math.min(1, Math.max(0, rpm / car.redlineRpm));
  const totalSegs = 22;
  const litSegs = Math.round(ratio * totalSegs);
  const boostBar = Math.max(0, (ratio * 1.95 + (revving ? 0.35 : 0) - 0.15)).toFixed(1);

  return (
    <div className="gauge-card gauge-audi" aria-label="Audi RS Virtual Cockpit Göstergesi">
      <svg viewBox="0 0 240 156" className="gauge-svg" role="img" aria-hidden="true">
        {/* Audi RS Virtual Cockpit Sharp Angled Hockey-Stick RPM Graph */}
        <rect x="6" y="6" width="228" height="144" rx="10" fill="#090c12" stroke="rgba(220,234,255,0.22)" strokeWidth="1.4" />
        {/* RS Rhombus Crest */}
        <polygon points="18,18 28,18 23,30 13,30" fill="#e01a28" />
        <text x="34" y="28" fontSize="11" fontWeight="800" fill="#ffffff" fontFamily="var(--font-display)" letterSpacing="1.4">
          RS PERFORMANCE
        </text>
        <text x="224" y="28" textAnchor="end" fontSize="8.5" fill="rgba(220,235,255,0.65)" fontFamily="var(--font-mono)">
          quattro
        </text>

        {/* Hockey-Stick Segmented Bar (Left Vertical Rise -> Top Horizontal Sweep!) */}
        {Array.from({ length: totalSegs }).map((_, i) => {
          const lit = i < litSegs;
          const pct = i / (totalSegs - 1);
          const color = pct < 0.62 ? '#eef6ff' : pct < 0.8 ? '#42e668' : pct < 0.9 ? '#ffbe18' : '#ff2432';
          if (i < 6) {
            const y = 114 - i * 11;
            return (
              <rect
                key={i}
                x={20 + i * 2}
                y={y}
                width="16"
                height="8"
                rx="1.5"
                fill={lit ? color : 'rgba(255,255,255,0.09)'}
              />
            );
          }
          const idx = i - 6;
          const x = 36 + idx * 11.8;
          return (
            <polygon
              key={i}
              points={`${x},46 ${x + 9},46 ${x + 5},62 ${x - 4},62`}
              fill={lit ? color : 'rgba(255,255,255,0.09)'}
            />
          );
        })}

        {/* Giant Central Gear & Ice-White Digital Speed */}
        <text x="92" y="114" textAnchor="middle" fontSize="34" fontWeight="800" fill={ratio > 0.88 ? '#ff2c38' : '#ffffff'} fontFamily="var(--font-mono)">
          {gear > 0 ? `M${gear}` : 'N'}
        </text>
        <text x="176" y="106" textAnchor="middle" fontSize="28" fontWeight="800" fill="#eef6ff" fontFamily="var(--font-mono)">
          {speedKmh}
        </text>
        <text x="176" y="120" textAnchor="middle" fontSize="8" fill="rgba(210,226,248,0.65)" fontFamily="var(--font-mono)">
          KM/H
        </text>

        {/* Turbo Boost Bar */}
        <text x="20" y="139" fontSize="8" fill="rgba(210,226,248,0.68)" fontFamily="var(--font-mono)">
          BOOST {boostBar} BAR
        </text>
        <rect x="112" y="132" width="110" height="7" rx="3" fill="rgba(255,255,255,0.1)" />
        <rect x="112" y="132" width={Math.min(110, Math.round(ratio * 110))} height="7" rx="3" fill="#e01a28" />
      </svg>
      <div className="gauge-footer">
        <span className="gauge-brand-tag">AUDI RS</span>
        <span className="gauge-rpm-readout">
          {rpm.toLocaleString('tr-TR')} <small>RPM</small>
        </span>
        <span className={`gauge-pill ${revving ? 'hot' : ''}`}>{car.chassisCode}</span>
      </div>
    </div>
  );
}

function PorscheGtGauge({ car, rpm, speedKmh, gear, revving }: DialProps) {
  const maxScale = Math.ceil(car.redlineRpm / 1000) * 1000;
  const ratio = Math.min(1, Math.max(0, rpm / maxScale));
  const startDeg = -132;
  const sweepDeg = 264;
  const needleDeg = startDeg + ratio * sweepDeg;
  const ticks = Math.ceil(maxScale / 1000);
  const redStart = startDeg + ((car.redlineRpm - 500) / maxScale) * sweepDeg;

  return (
    <div className="gauge-card gauge-porsche" aria-label="Porsche 911 Merkezi Devir Göstergesi">
      <svg viewBox="0 0 220 170" className="gauge-svg" role="img" aria-hidden="true">
        <defs>
          <radialGradient id="porscheYellow" cx="50%" cy="42%" r="58%">
            <stop offset="0%" stopColor="#f5cf28" />
            <stop offset="85%" stopColor="#d8a80c" />
            <stop offset="100%" stopColor="#9e7606" />
          </radialGradient>
        </defs>
        {/* Classic Porsche Matte-Chrome Bezel + Iconic Racing Yellow Central Tachometer */}
        <circle cx="110" cy="94" r="74" fill="#14171e" stroke="#aeb8c6" strokeWidth="3" />
        <circle cx="110" cy="94" r="67" fill="url(#porscheYellow)" />
        {/* Redline Band */}
        <path
          d={describeArc(110, 94, 60, redStart, startDeg + sweepDeg)}
          fill="none"
          stroke="#c8101c"
          strokeWidth="6.5"
        />
        {Array.from({ length: ticks + 1 }).map((_, n) => {
          const deg = startDeg + (n / ticks) * sweepDeg;
          const [tx, ty] = polarToCartesian(110, 94, 46, deg);
          const [x1, y1] = polarToCartesian(110, 94, 64, deg);
          const [x2, y2] = polarToCartesian(110, 94, 56, deg);
          return (
            <g key={n}>
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#111318" strokeWidth="2" />
              <text
                x={tx}
                y={ty + 4}
                textAnchor="middle"
                fontSize="11"
                fontWeight="800"
                fill="#111318"
                fontFamily="var(--font-display)"
              >
                {n}
              </text>
            </g>
          );
        })}
        <text x="110" y="75" textAnchor="middle" fontSize="7.0" fontWeight="800" fill="#14171e" letterSpacing="0.9">
          {car.shortLabel.toUpperCase()}
        </text>
        {/* Contrasting Black/Red Porsche GT Needle */}
        <g transform={`rotate(${needleDeg} 110 94)`}>
          <line x1="110" y1="106" x2="110" y2="32" stroke="#c8101c" strokeWidth="3.2" strokeLinecap="round" />
          <circle cx="110" cy="94" r="7" fill="#12141a" stroke="#eef2f8" strokeWidth="1.2" />
        </g>
        {/* Bottom Digital Porsche Gear + Speed Readout Window */}
        <rect x="74" y="122" width="72" height="26" rx="4" fill="#0d1016" stroke="#181c24" strokeWidth="1.5" />
        <text x="90" y="139" textAnchor="middle" fontSize="13" fontWeight="800" fill="#f5cf28" fontFamily="var(--font-mono)">
          {gear > 0 ? gear : 'N'}
        </text>
        <text x="124" y="139" textAnchor="middle" fontSize="12" fontWeight="700" fill="#ffffff" fontFamily="var(--font-mono)">
          {speedKmh} <tspan fontSize="7" fill="#9ea8b8">km/h</tspan>
        </text>
      </svg>
      <div className="gauge-footer">
        <span className="gauge-brand-tag">PORSCHE 911</span>
        <span className="gauge-rpm-readout">
          {rpm.toLocaleString('tr-TR')} <small>RPM</small>
        </span>
        <span className={`gauge-pill ${revving ? 'hot' : ''}`}>{car.redlineRpm / 1000}K</span>
      </div>
    </div>
  );
}

function JdmTurboGauge({ car, rpm, speedKmh, gear, revving }: DialProps) {
  const maxScale = Math.max(9000, Math.ceil(car.redlineRpm / 1000) * 1000);
  const ratio = Math.min(1, Math.max(0, rpm / maxScale));
  const startDeg = -132;
  const sweepDeg = 264;
  const needleDeg = startDeg + ratio * sweepDeg;
  const ticks = Math.ceil(maxScale / 1000);
  const shiftFlash = rpm > car.redlineRpm * 0.87;
  const boostRatio = Math.min(1, Math.max(0.08, ratio * 0.85 + (revving ? 0.25 : -0.1)));
  const boostNeedleDeg = -120 + boostRatio * 240;
  const boostBar = (-0.6 + boostRatio * 2.4).toFixed(1);

  return (
    <div className="gauge-card gauge-jdm" aria-label="JDM Nismo / TRD Devir ve Turbo Göstergesi">
      <svg viewBox="0 0 250 166" className="gauge-svg" role="img" aria-hidden="true">
        {/* Main 10K High-Rev JDM Analog Tachometer */}
        <circle cx="92" cy="92" r="68" fill="#0d1016" stroke="rgba(255,148,38,0.48)" strokeWidth="2.4" />
        <path
          d={describeArc(92, 92, 58, startDeg + ((car.redlineRpm - 500) / maxScale) * sweepDeg, startDeg + sweepDeg)}
          fill="none"
          stroke="#ff2230"
          strokeWidth="5.5"
        />
        {Array.from({ length: ticks + 1 }).map((_, n) => {
          const deg = startDeg + (n / ticks) * sweepDeg;
          const [tx, ty] = polarToCartesian(92, 92, 44, deg);
          const isRed = n * 1000 >= car.redlineRpm - 400;
          return (
            <text
              key={n}
              x={tx}
              y={ty + 3.5}
              textAnchor="middle"
              fontSize="9.8"
              fontWeight="800"
              fill={isRed ? '#ff3442' : '#ffad42'}
              fontFamily="var(--font-mono)"
            >
              {n}
            </text>
          );
        })}
        <text x="92" y="74" textAnchor="middle" fontSize="6.6" fontWeight="700" fill="#ff9e2c" letterSpacing="0.8">
          {car.engineCode}
        </text>
        <g transform={`rotate(${needleDeg} 92 92)`}>
          <line x1="92" y1="102" x2="92" y2="34" stroke="#ff3c28" strokeWidth="3" strokeLinecap="round" />
          <circle cx="92" cy="92" r="6" fill="#181c24" stroke="#ffad42" strokeWidth="1.5" />
        </g>
        <text x="92" y="135" textAnchor="middle" fontSize="13.5" fontWeight="800" fill="#ffffff" fontFamily="var(--font-mono)">
          {speedKmh} <tspan fontSize="7.5" fill="#ffad42">KM/H</tspan>
        </text>

        {/* Secondary Dedicated JDM Turbo Boost Pod (-1.0 to +2.0 BAR) */}
        <circle cx="200" cy="108" r="38" fill="#0d1016" stroke="rgba(255,255,255,0.28)" strokeWidth="2" />
        <path d={describeArc(200, 108, 30, -120, boostNeedleDeg)} fill="none" stroke="#ff5e14" strokeWidth="3.5" />
        <text x="200" y="96" textAnchor="middle" fontSize="7" fontWeight="700" fill="#9fb0c6" letterSpacing="1">
          TURBO
        </text>
        <g transform={`rotate(${boostNeedleDeg} 200 108)`}>
          <line x1="200" y1="112" x2="200" y2="78" stroke="#ff5e14" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="200" cy="108" r="4" fill="#202632" />
        </g>
        <text x="200" y="133" textAnchor="middle" fontSize="9.5" fontWeight="800" fill="#ffad42" fontFamily="var(--font-mono)">
          {boostBar} BAR
        </text>

        {/* External JDM Shift-Light Lamp Pod */}
        <circle cx="200" cy="40" r="14" fill="#141822" stroke="rgba(255,255,255,0.25)" strokeWidth="2" />
        <circle
          cx="200"
          cy="40"
          r="9"
          fill={shiftFlash ? '#ff2028' : '#3a1418'}
        />
        <text x="200" y="64" textAnchor="middle" fontSize="7.5" fontWeight="700" fill={shiftFlash ? '#ff444c' : 'rgba(255,255,255,0.45)'} fontFamily="var(--font-mono)">
          {gear > 0 ? `VİTES ${gear}` : 'SHIFT'}
        </text>
      </svg>
      <div className="gauge-footer">
        <span className="gauge-brand-tag">JDM SPEC</span>
        <span className="gauge-rpm-readout">
          {rpm.toLocaleString('tr-TR')} <small>RPM</small>
        </span>
        <span className={`gauge-pill ${revving ? 'hot' : ''}`}>{car.chassisCode}</span>
      </div>
    </div>
  );
}

/**
 * Brand-Authentic Live Telemetry & Tachometer HUD Cluster.
 * Automatically adapts to BMW M, Mercedes-AMG, Audi RS Virtual Cockpit, Porsche GT3 Yellow Dial, & JDM Boost Pod!
 */
export function BrandGaugeCluster() {
  const activeCarId = useConfiguratorStore((s) => s.activeCarId);
  const showGaugeCluster = useConfiguratorStore((s) => s.showGaugeCluster);
  const rpm = useConfiguratorStore((s) => s.rpm);
  const speedKmh = useConfiguratorStore((s) => s.speedKmh);
  const gear = useConfiguratorStore((s) => s.gear);
  const revving = useConfiguratorStore((s) => s.revving);
  const drivingMode = useConfiguratorStore((s) => s.drivingMode);

  if (!showGaugeCluster) return null;

  const car = getCarById(activeCarId);
  const brand: BrandId = getCarBrand(car);
  const props: DialProps = { car, rpm, speedKmh, gear, revving, drivingMode };

  return (
    <section className="brand-gauge-dock" aria-label="Canlı Devir ve Hız Göstergesi">
      {brand === 'bmw' && <BmwMGauge {...props} />}
      {brand === 'mercedes' && <MercedesAmgGauge {...props} />}
      {brand === 'audi' && <AudiRsVirtualCockpit {...props} />}
      {brand === 'porsche' && <PorscheGtGauge {...props} />}
      {brand === 'jdm' && <JdmTurboGauge {...props} />}
    </section>
  );
}
