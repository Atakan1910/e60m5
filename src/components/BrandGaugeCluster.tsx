import { memo } from 'react';
import { getCarBrand, getCarById, type BmwCarSpec, type BrandId } from '../config/bmwFleet';
import { useConfiguratorStore } from '../store/useConfiguratorStore';

// Cached Turkish integer formatter & static tick/segment index arrays (zero GC churn at 20 Hz!)
const TR_INT_FMT = new Intl.NumberFormat('tr-TR');
const SEQ_CACHE: Record<number, readonly number[]> = {};
function seq(count: number): readonly number[] {
  let cached = SEQ_CACHE[count];
  if (!cached) {
    cached = Array.from({ length: count }, (_, i) => i);
    SEQ_CACHE[count] = cached;
  }
  return cached;
}
const BUGATTI_TICKS = [0, 100, 200, 300, 400, 500] as const;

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
        {seq(10).map((i) => {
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
        {seq(ticks + 1).map((n) => {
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
          {TR_INT_FMT.format(rpm)} <small>RPM</small>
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
        {seq(ticks + 1).map((n) => {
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
          {TR_INT_FMT.format(rpm)} <small>RPM</small>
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
        {seq(totalSegs).map((i) => {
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
          {TR_INT_FMT.format(rpm)} <small>RPM</small>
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
        {seq(ticks + 1).map((n) => {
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
          {TR_INT_FMT.format(rpm)} <small>RPM</small>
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
        {seq(ticks + 1).map((n) => {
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
          {TR_INT_FMT.format(rpm)} <small>RPM</small>
        </span>
        <span className={`gauge-pill ${revving ? 'hot' : ''}`}>{car.chassisCode}</span>
      </div>
    </div>
  );
}

function TofasSlxGauge({ car, rpm, speedKmh, gear, revving }: DialProps) {
  const maxScale = 7000;
  const ratio = Math.min(1, Math.max(0, rpm / maxScale));
  const startDeg = -132;
  const sweepDeg = 264;
  const needleDeg = startDeg + ratio * sweepDeg;
  const redlineDeg = startDeg + (5800 / maxScale) * sweepDeg;
  const ticks = 7;

  return (
    <div className="gauge-card gauge-tofas" aria-label="Tofaş Doğan SLX Veglia Devir Göstergesi">
      <svg viewBox="0 0 220 170" className="gauge-svg" role="img" aria-hidden="true">
        <defs>
          <radialGradient id="tofasFace" cx="50%" cy="48%" r="58%">
            <stop offset="0%" stopColor="#161d18" />
            <stop offset="100%" stopColor="#080b09" />
          </radialGradient>
        </defs>
        {/* Classic Veglia Borletti Matte Bezel */}
        <circle cx="110" cy="94" r="72" fill="url(#tofasFace)" stroke="#6c746e" strokeWidth="3.2" />
        <circle cx="110" cy="94" r="65" fill="none" stroke="rgba(126,232,148,0.16)" strokeWidth="1" />
        {/* Vintage Redline Zone (5800-7000 RPM) */}
        <path d={describeArc(110, 94, 59, redlineDeg, startDeg + sweepDeg)} fill="none" stroke="#e62828" strokeWidth="5" />
        {/* Classic Green-Amber Backlit Ticks */}
        {seq(ticks + 1).map((n) => {
          const deg = startDeg + (n / ticks) * sweepDeg;
          const [tx, ty] = polarToCartesian(110, 94, 46, deg);
          const [x1, y1] = polarToCartesian(110, 94, 63, deg);
          const [x2, y2] = polarToCartesian(110, 94, 56, deg);
          const isRed = n >= 6;
          return (
            <g key={n}>
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={isRed ? '#ff3a3a' : '#8ef09a'} strokeWidth="2" />
              <text
                x={tx}
                y={ty + 3.5}
                textAnchor="middle"
                fontSize="11"
                fontWeight="700"
                fill={isRed ? '#ff4444' : '#9cf5a4'}
                fontFamily="var(--font-mono)"
              >
                {n}
              </text>
            </g>
          );
        })}
        <text x="110" y="64" textAnchor="middle" fontSize="8" fontWeight="800" fill="#d4e6d8" letterSpacing="1.4">
          TOFAŞ SLX
        </text>
        <text x="110" y="75" textAnchor="middle" fontSize="6.5" fontWeight="600" fill="#88d892" letterSpacing="0.8">
          x1000 d/dak
        </text>
        {/* Classic Bright Orange-Red Veglia Needle */}
        <g transform={`rotate(${needleDeg} 110 94)`}>
          <line x1="110" y1="104" x2="110" y2="33" stroke="#ff5c1a" strokeWidth="3.2" strokeLinecap="round" />
          <circle cx="110" cy="94" r="7" fill="#181c19" stroke="#9ea8a0" strokeWidth="1.6" />
        </g>
        {/* Mechanical Retro Odometer & Gear Window */}
        <rect x="74" y="118" width="72" height="28" rx="4" fill="#070a08" stroke="rgba(142,240,154,0.34)" strokeWidth="1.2" />
        <text x="93" y="136" textAnchor="middle" fontSize="12.5" fontWeight="800" fill="#ffb84d" fontFamily="var(--font-mono)">
          {gear > 0 ? `V${gear}` : 'N'}
        </text>
        <text x="125" y="135" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="#b4ffbc" fontFamily="var(--font-mono)">
          {speedKmh}
        </text>
        <text x="125" y="143" textAnchor="middle" fontSize="6" fill="rgba(180,255,188,0.65)" fontFamily="var(--font-mono)">
          KM/H
        </text>
      </svg>
      <div className="gauge-footer">
        <span className="gauge-brand-tag">TOFAŞ 1.6 i.e.</span>
        <span className="gauge-rpm-readout">
          {TR_INT_FMT.format(rpm)} <small>RPM</small>
        </span>
        <span className={`gauge-pill ${revving ? 'hot' : ''}`}>{car.chassisCode}</span>
      </div>
    </div>
  );
}

function VwTransporterGauge({ car, rpm, speedKmh, gear, revving }: DialProps) {
  const isGti = car.id === 'vw-golf7';
  const maxScale = isGti ? 8000 : 6000;
  const ratio = Math.min(1, Math.max(0, rpm / maxScale));
  const startDeg = -134;
  const sweepDeg = 268;
  const needleDeg = startDeg + ratio * sweepDeg;
  const redlineDeg = startDeg + ((isGti ? 6500 : 4600) / maxScale) * sweepDeg;
  const ticks = isGti ? 8 : 6;
  const accentHex = isGti ? '#e61c28' : '#2f82ff';

  return (
    <div className="gauge-card gauge-vw" aria-label={`Volkswagen ${car.shortLabel} Devir Göstergesi`}>
      <svg viewBox="0 0 220 170" className="gauge-svg" role="img" aria-hidden="true">
        <defs>
          <radialGradient id="vwFace" cx="50%" cy="46%" r="58%">
            <stop offset="0%" stopColor={isGti ? '#1b141a' : '#121c30'} />
            <stop offset="100%" stopColor="#070b14" />
          </radialGradient>
        </defs>
        {/* Brushed Satin Chrome VW Sport Bezel */}
        <circle cx="110" cy="95" r="72" fill="url(#vwFace)" stroke={isGti ? '#d6323e' : '#b6c4d8'} strokeWidth="2.8" />
        {/* VW Accent Ring */}
        {ratio > 0.01 && (
          <path
            d={describeArc(110, 95, 62, startDeg, needleDeg)}
            fill="none"
            stroke={rpm > (isGti ? 6300 : 4500) ? '#ff2a3c' : accentHex}
            strokeWidth="4.2"
          />
        )}
        {/* Redline Zone */}
        <path d={describeArc(110, 95, 62, redlineDeg, startDeg + sweepDeg)} fill="none" stroke="#e31c2e" strokeWidth="5" />
        {seq(ticks + 1).map((n) => {
          const deg = startDeg + (n / ticks) * sweepDeg;
          const [tx, ty] = polarToCartesian(110, 95, 47, deg);
          const [x1, y1] = polarToCartesian(110, 95, 65, deg);
          const [x2, y2] = polarToCartesian(110, 95, 58, deg);
          const isRed = isGti ? n >= 7 : n >= 5;
          return (
            <g key={n}>
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={isRed ? '#ff3344' : '#e8f1ff'} strokeWidth="2" />
              <text
                x={tx}
                y={ty + 3.5}
                textAnchor="middle"
                fontSize="11"
                fontWeight="700"
                fill={isRed ? '#ff4454' : '#f0f6ff'}
                fontFamily="var(--font-mono)"
              >
                {n}
              </text>
            </g>
          );
        })}
        <text x="110" y="74" textAnchor="middle" fontSize="7.4" fontWeight="800" fill={isGti ? '#ff4c58' : '#6cb4ff'} letterSpacing="1.3">
          {isGti
            ? 'GTI · 2.0 TSI'
            : car.id === 'vw-arteon'
              ? 'BiTDI · 4MOTION'
              : car.id === 'vw-cc'
                ? 'CC · 2.0 TDI'
                : 'VW BiTDI'}
        </text>
        {/* Iconic VW Glowing Crimson Needle */}
        <g transform={`rotate(${needleDeg} 110 95)`}>
          <line x1="110" y1="105" x2="110" y2="33" stroke="#ff2436" strokeWidth="3" strokeLinecap="round" />
          <circle cx="110" cy="95" r="7" fill="#141c2c" stroke="#d4e2f4" strokeWidth="1.6" />
        </g>
        {/* VW MFA+ High-Contrast Digital Trip Computer Display */}
        <rect x="74" y="118" width="72" height="30" rx="5" fill="#05080f" stroke={isGti ? 'rgba(230,28,40,0.52)' : 'rgba(47,130,255,0.48)'} strokeWidth="1.2" />
        <text x="93" y="137" textAnchor="middle" fontSize="13.5" fontWeight="800" fill={isGti ? '#ff4c58' : '#4fa3ff'} fontFamily="var(--font-mono)">
          {gear > 0 ? `D${gear}` : 'N'}
        </text>
        <text x="126" y="136" textAnchor="middle" fontSize="12" fontWeight="800" fill="#ffffff" fontFamily="var(--font-mono)">
          {speedKmh}
        </text>
        <text x="126" y="145" textAnchor="middle" fontSize="6" fill="rgba(180,210,255,0.7)" fontFamily="var(--font-mono)">
          KM/H
        </text>
      </svg>
      <div className="gauge-footer">
        <span className="gauge-brand-tag">{isGti ? 'VW GOLF GTI' : 'VOLKSWAGEN'}</span>
        <span className="gauge-rpm-readout">
          {TR_INT_FMT.format(rpm)} <small>RPM</small>
        </span>
        <span className={`gauge-pill ${revving ? 'hot' : ''}`}>
          {isGti ? 'Mk7 DSG' : `${car.chassisCode} BiTDI`}
        </span>
      </div>
    </div>
  );
}

function LamboGauge({ car, rpm, speedKmh, gear, revving }: DialProps) {
  const maxScale = 9000;
  const ratio = Math.min(1, Math.max(0, rpm / maxScale));
  const totalSegs = 20;
  const litSegs = Math.round(ratio * totalSegs);

  return (
    <div className="gauge-card gauge-lambo" aria-label="Lamborghini Aventador SVJ Corsa Göstergesi">
      <svg viewBox="0 0 240 162" className="gauge-svg" role="img" aria-hidden="true">
        {/* Stealth Fighter Hexagonal TFT Frame */}
        <polygon
          points="26,8 214,8 234,81 214,154 26,154 6,81"
          fill="#0a090d"
          stroke="#ff7a00"
          strokeWidth="2.2"
        />
        <text x="120" y="26" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#ff9d28" letterSpacing="2.2" fontFamily="var(--font-display)">
          CORSA · V12 LP770-4
        </text>
        {/* Angular Lamborghini Horizontal RPM Tapered Bars */}
        {seq(totalSegs).map((i) => {
          const lit = i < litSegs;
          const pct = i / (totalSegs - 1);
          const x = 24 + i * 9.6;
          const h = 14 + Math.round(pct * 20);
          const y = 68 - h;
          const col = pct < 0.65 ? '#ffaa18' : pct < 0.85 ? '#ff5e00' : '#ff1c2c';
          return (
            <polygon
              key={i}
              points={`${x},${y + h} ${x + 6.5},${y + h} ${x + 8.5},${y} ${x + 2},${y}`}
              fill={lit ? col : 'rgba(255,140,32,0.12)'}
            />
          );
        })}
        {/* Central Hexagonal Gear Display */}
        <polygon points="94,76 146,76 156,106 146,136 94,136 84,106" fill="#141118" stroke="#ff7a00" strokeWidth="1.6" />
        <text x="120" y="118" textAnchor="middle" fontSize="34" fontWeight="800" fill={ratio > 0.88 ? '#ff2436' : '#ffffff'} fontFamily="var(--font-mono)">
          {gear > 0 ? gear : 'N'}
        </text>
        {/* Side Speed & RPM Numeric Wings */}
        <text x="48" y="106" textAnchor="middle" fontSize="18" fontWeight="800" fill="#fff4e0" fontFamily="var(--font-mono)">
          {speedKmh}
        </text>
        <text x="48" y="120" textAnchor="middle" fontSize="7" fill="#ff9e2c" fontFamily="var(--font-mono)">
          KM/H
        </text>
        <text x="192" y="106" textAnchor="middle" fontSize="13.5" fontWeight="800" fill="#ffbb38" fontFamily="var(--font-mono)">
          {(rpm / 1000).toFixed(1)}K
        </text>
        <text x="192" y="120" textAnchor="middle" fontSize="7" fill="rgba(255,210,160,0.68)" fontFamily="var(--font-mono)">
          RPM
        </text>
      </svg>
      <div className="gauge-footer">
        <span className="gauge-brand-tag">LAMBORGHINI</span>
        <span className="gauge-rpm-readout">
          {TR_INT_FMT.format(rpm)} <small>RPM</small>
        </span>
        <span className={`gauge-pill ${revving ? 'hot' : ''}`}>{car.chassisCode}</span>
      </div>
    </div>
  );
}

function FerrariGauge({ car, rpm, speedKmh, gear, revving }: DialProps) {
  const maxScale = Math.max(9000, Math.ceil(car.redlineRpm / 1000) * 1000);
  const ratio = Math.min(1, Math.max(0, rpm / maxScale));
  const startDeg = -132;
  const sweepDeg = 264;
  const needleDeg = startDeg + ratio * sweepDeg;
  const ticks = Math.ceil(maxScale / 1000);
  const redStart = startDeg + ((car.redlineRpm - 500) / maxScale) * sweepDeg;

  return (
    <div className="gauge-card gauge-ferrari" aria-label="Ferrari Giallo Modena Devir Göstergesi">
      <svg viewBox="0 0 220 170" className="gauge-svg" role="img" aria-hidden="true">
        <defs>
          <radialGradient id="ferrariYellow" cx="50%" cy="42%" r="58%">
            <stop offset="0%" stopColor="#ffe135" />
            <stop offset="82%" stopColor="#e6b800" />
            <stop offset="100%" stopColor="#a87c00" />
          </radialGradient>
        </defs>
        <circle cx="110" cy="94" r="74" fill="#181214" stroke="#d82028" strokeWidth="3" />
        <circle cx="110" cy="94" r="67" fill="url(#ferrariYellow)" />
        <path d={describeArc(110, 94, 60, redStart, startDeg + sweepDeg)} fill="none" stroke="#c80e18" strokeWidth="6.5" />
        {seq(ticks + 1).map((n) => {
          const deg = startDeg + (n / ticks) * sweepDeg;
          const [tx, ty] = polarToCartesian(110, 94, 46, deg);
          const [x1, y1] = polarToCartesian(110, 94, 64, deg);
          const [x2, y2] = polarToCartesian(110, 94, 56, deg);
          return (
            <g key={n}>
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#141010" strokeWidth="2" />
              <text x={tx} y={ty + 4} textAnchor="middle" fontSize="11" fontWeight="800" fill="#141010" fontFamily="var(--font-display)">
                {n}
              </text>
            </g>
          );
        })}
        <text x="110" y="74" textAnchor="middle" fontSize="8" fontWeight="800" fill="#a80c14" letterSpacing="1.6">
          FERRARI
        </text>
        <g transform={`rotate(${needleDeg} 110 94)`}>
          <line x1="110" y1="106" x2="110" y2="30" stroke="#c80c16" strokeWidth="3.4" strokeLinecap="round" />
          <circle cx="110" cy="94" r="7" fill="#181414" stroke="#ffe135" strokeWidth="1.4" />
        </g>
        <rect x="74" y="122" width="72" height="26" rx="4" fill="#0d0a0c" stroke="#c80e18" strokeWidth="1.4" />
        <text x="90" y="139" textAnchor="middle" fontSize="13.5" fontWeight="800" fill="#ffe135" fontFamily="var(--font-mono)">
          {gear > 0 ? gear : 'N'}
        </text>
        <text x="124" y="139" textAnchor="middle" fontSize="12" fontWeight="800" fill="#ffffff" fontFamily="var(--font-mono)">
          {speedKmh} <tspan fontSize="7" fill="#d0b898">km/h</tspan>
        </text>
      </svg>
      <div className="gauge-footer">
        <span className="gauge-brand-tag">SCUDERIA FERRARI</span>
        <span className="gauge-rpm-readout">
          {TR_INT_FMT.format(rpm)} <small>RPM</small>
        </span>
        <span className={`gauge-pill ${revving ? 'hot' : ''}`}>{car.chassisCode}</span>
      </div>
    </div>
  );
}

function BugattiGauge({ car, rpm, speedKmh, gear, revving }: DialProps) {
  const maxSpeedDial = 500;
  const speedRatio = Math.min(1, Math.max(0, speedKmh / maxSpeedDial));
  const rpmRatio = Math.min(1, Math.max(0, rpm / car.redlineRpm));
  const startDeg = -135;
  const sweepDeg = 270;
  const needleDeg = startDeg + speedRatio * sweepDeg;
  const ticks = BUGATTI_TICKS;

  return (
    <div className="gauge-card gauge-bugatti" aria-label="Bugatti Chiron 500 km/h Göstergesi">
      <svg viewBox="0 0 220 170" className="gauge-svg" role="img" aria-hidden="true">
        <defs>
          <radialGradient id="chironFace" cx="50%" cy="46%" r="58%">
            <stop offset="0%" stopColor="#121e36" />
            <stop offset="100%" stopColor="#060a14" />
          </radialGradient>
        </defs>
        <circle cx="110" cy="94" r="74" fill="url(#chironFace)" stroke="#3d8bff" strokeWidth="3" />
        <circle cx="110" cy="94" r="66" fill="none" stroke="rgba(140,196,255,0.22)" strokeWidth="1" />
        {speedRatio > 0.01 && (
          <path d={describeArc(110, 94, 60, startDeg, needleDeg)} fill="none" stroke="#2f88ff" strokeWidth="5" />
        )}
        {ticks.map((spd, idx) => {
          const deg = startDeg + (idx / (ticks.length - 1)) * sweepDeg;
          const [tx, ty] = polarToCartesian(110, 94, 46, deg);
          const [x1, y1] = polarToCartesian(110, 94, 64, deg);
          const [x2, y2] = polarToCartesian(110, 94, 57, deg);
          return (
            <g key={spd}>
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={spd >= 400 ? '#52a8ff' : '#dceaff'} strokeWidth="2" />
              <text x={tx} y={ty + 3.5} textAnchor="middle" fontSize="9.5" fontWeight="800" fill="#eef6ff" fontFamily="var(--font-mono)">
                {spd}
              </text>
            </g>
          );
        })}
        <text x="110" y="66" textAnchor="middle" fontSize="8" fontWeight="800" fill="#60afff" letterSpacing="2">
          BUGATTI W16
        </text>
        <g transform={`rotate(${needleDeg} 110 94)`}>
          <line x1="110" y1="104" x2="110" y2="30" stroke="#ff2a3c" strokeWidth="3" strokeLinecap="round" />
          <circle cx="110" cy="94" r="7" fill="#0d182c" stroke="#7cbdff" strokeWidth="1.6" />
        </g>
        <rect x="70" y="118" width="80" height="30" rx="5" fill="#040812" stroke="rgba(61,139,255,0.52)" strokeWidth="1.2" />
        <text x="90" y="137" textAnchor="middle" fontSize="13.5" fontWeight="800" fill="#5eb0ff" fontFamily="var(--font-mono)">
          {gear > 0 ? `G${gear}` : 'N'}
        </text>
        <text x="128" y="136" textAnchor="middle" fontSize="12.5" fontWeight="800" fill="#ffffff" fontFamily="var(--font-mono)">
          {Math.round(rpmRatio * 1600)}
        </text>
        <text x="128" y="145" textAnchor="middle" fontSize="6" fill="#6cb4ff" fontFamily="var(--font-mono)">
          LIVE HP
        </text>
      </svg>
      <div className="gauge-footer">
        <span className="gauge-brand-tag">CHIRON SS</span>
        <span className="gauge-rpm-readout">
          {speedKmh} <small>KM/H</small>
        </span>
        <span className={`gauge-pill ${revving ? 'hot' : ''}`}>W16</span>
      </div>
    </div>
  );
}

function MuscleGauge({ car, rpm, speedKmh, gear, revving }: DialProps) {
  const maxScale = 8000;
  const ratio = Math.min(1, Math.max(0, rpm / maxScale));
  const startDeg = -132;
  const sweepDeg = 264;
  const needleDeg = startDeg + ratio * sweepDeg;
  const ticks = 8;
  const psi = Math.max(0, ratio * 12.4 + (revving ? 1.8 : 0) - 0.6).toFixed(1);

  return (
    <div className="gauge-card gauge-muscle" aria-label="Shelby GT500 Süperşarjlı V8 Göstergesi">
      <svg viewBox="0 0 220 170" className="gauge-svg" role="img" aria-hidden="true">
        <defs>
          <radialGradient id="cobraFace" cx="50%" cy="46%" r="58%">
            <stop offset="0%" stopColor="#141e32" />
            <stop offset="100%" stopColor="#080b12" />
          </radialGradient>
        </defs>
        <circle cx="110" cy="95" r="72" fill="url(#cobraFace)" stroke="#4c9bff" strokeWidth="2.8" />
        {ratio > 0.01 && (
          <path d={describeArc(110, 95, 61, startDeg, needleDeg)} fill="none" stroke={rpm > 7000 ? '#ff2436' : '#2f82ff'} strokeWidth="4.6" />
        )}
        <path d={describeArc(110, 95, 61, startDeg + (7000 / maxScale) * sweepDeg, startDeg + sweepDeg)} fill="none" stroke="#e61c28" strokeWidth="5.4" />
        {seq(ticks + 1).map((n) => {
          const deg = startDeg + (n / ticks) * sweepDeg;
          const [tx, ty] = polarToCartesian(110, 95, 46, deg);
          return (
            <text key={n} x={tx} y={ty + 3.5} textAnchor="middle" fontSize="11" fontWeight="800" fill={n >= 7 ? '#ff3a48' : '#eef5ff'} fontFamily="var(--font-display)">
              {n}
            </text>
          );
        })}
        <text x="110" y="74" textAnchor="middle" fontSize="7.2" fontWeight="800" fill="#6cb4ff" letterSpacing="1.3">
          SHELBY GT500
        </text>
        <text x="110" y="84" textAnchor="middle" fontSize="6.6" fontWeight="700" fill="#ff9e2c" fontFamily="var(--font-mono)">
          SC +{psi} PSI
        </text>
        <g transform={`rotate(${needleDeg} 110 95)`}>
          <line x1="110" y1="105" x2="110" y2="33" stroke="#ff2a3c" strokeWidth="3.2" strokeLinecap="round" />
          <circle cx="110" cy="95" r="7" fill="#121824" stroke="#6cb4ff" strokeWidth="1.6" />
        </g>
        <rect x="74" y="118" width="72" height="29" rx="4" fill="#060a12" stroke="rgba(76,155,255,0.45)" strokeWidth="1.2" />
        <text x="93" y="137" textAnchor="middle" fontSize="13.5" fontWeight="800" fill="#6cb4ff" fontFamily="var(--font-mono)">
          {gear > 0 ? `M${gear}` : 'N'}
        </text>
        <text x="125" y="136" textAnchor="middle" fontSize="12" fontWeight="800" fill="#ffffff" fontFamily="var(--font-mono)">
          {speedKmh}
        </text>
        <text x="125" y="144" textAnchor="middle" fontSize="6" fill="#9fb6d8" fontFamily="var(--font-mono)">
          KM/H
        </text>
      </svg>
      <div className="gauge-footer">
        <span className="gauge-brand-tag">COBRA V8</span>
        <span className="gauge-rpm-readout">
          {TR_INT_FMT.format(rpm)} <small>RPM</small>
        </span>
        <span className={`gauge-pill ${revving ? 'hot' : ''}`}>{car.chassisCode}</span>
      </div>
    </div>
  );
}

function RenaultClioGauge({ car, rpm, speedKmh, gear, revving }: DialProps) {
  const maxScale = 7000;
  const ratio = Math.min(1, Math.max(0, rpm / maxScale));
  const startDeg = -132;
  const sweepDeg = 264;
  const needleDeg = startDeg + ratio * sweepDeg;
  const redlineDeg = startDeg + (5800 / maxScale) * sweepDeg;
  const ticks = 7;
  const boostBar = Math.max(0, ratio * 1.45 + (revving ? 0.25 : 0) - 0.15).toFixed(1);

  return (
    <div className="gauge-card gauge-renault" aria-label="Renault Clio V 1.3 TCe Multi-Sense Dijital Gösterge">
      <svg viewBox="0 0 220 170" className="gauge-svg" role="img" aria-hidden="true">
        <defs>
          <radialGradient id="clioFace" cx="50%" cy="46%" r="58%">
            <stop offset="0%" stopColor="#0f1b38" />
            <stop offset="100%" stopColor="#060a14" />
          </radialGradient>
        </defs>
        {/* Renault Clio V 7" TFT Multi-Sense Ring */}
        <circle cx="110" cy="94" r="72" fill="url(#clioFace)" stroke="#2474ff" strokeWidth="2.6" />
        <circle cx="110" cy="94" r="65" fill="none" stroke="rgba(56,148,255,0.22)" strokeWidth="1" />
        {ratio > 0.01 && (
          <path
            d={describeArc(110, 94, 60, startDeg, needleDeg)}
            fill="none"
            stroke={rpm > 5600 ? '#ff2a3c' : '#2888ff'}
            strokeWidth="5.4"
            strokeLinecap="round"
          />
        )}
        <path d={describeArc(110, 94, 60, redlineDeg, startDeg + sweepDeg)} fill="none" stroke="#e61c2c" strokeWidth="5.4" />
        {seq(ticks + 1).map((n) => {
          const deg = startDeg + (n / ticks) * sweepDeg;
          const [tx, ty] = polarToCartesian(110, 94, 46, deg);
          const [x1, y1] = polarToCartesian(110, 94, 64, deg);
          const [x2, y2] = polarToCartesian(110, 94, 57, deg);
          const isRed = n >= 6;
          return (
            <g key={n}>
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={isRed ? '#ff3a48' : '#d8e8ff'} strokeWidth="1.9" />
              <text x={tx} y={ty + 3.5} textAnchor="middle" fontSize="10.5" fontWeight="700" fill={isRed ? '#ff4654' : '#eef5ff'} fontFamily="var(--font-mono)">
                {n}
              </text>
            </g>
          );
        })}
        <text x="110" y="75" textAnchor="middle" fontSize="6.4" fontWeight="800" fill="#5eb0ff" letterSpacing="1.1">
          1.3 TCe
        </text>
        {/* Central Renault Digital Speedometer + EDC Gear */}
        <text x="110" y="106" textAnchor="middle" fontSize="30" fontWeight="800" fill="#ffffff" fontFamily="var(--font-mono)">
          {speedKmh}
        </text>
        <text x="110" y="118" textAnchor="middle" fontSize="7.2" fill="#7cb8ff" fontWeight="700" fontFamily="var(--font-mono)">
          KM/H
        </text>
        <rect x="76" y="126" width="68" height="22" rx="4" fill="#050914" stroke="rgba(40,136,255,0.45)" strokeWidth="1.1" />
        <text x="94" y="140" textAnchor="middle" fontSize="11" fontWeight="800" fill="#4fa8ff" fontFamily="var(--font-mono)">
          {gear > 0 ? `D${gear}` : 'N'}
        </text>
        <text x="125" y="140" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#dcecff" fontFamily="var(--font-mono)">
          {boostBar}B
        </text>
      </svg>
      <div className="gauge-footer">
        <span className="gauge-brand-tag">RENAULT</span>
        <span className="gauge-rpm-readout">
          {TR_INT_FMT.format(rpm)} <small>RPM</small>
        </span>
        <span className={`gauge-pill ${revving ? 'hot' : ''}`}>{car.chassisCode}</span>
      </div>
    </div>
  );
}

/**
 * Brand-Authentic Live Telemetry & Tachometer HUD Cluster.
 * Automatically adapts across all 12 brands: BMW M, Mercedes-AMG, Audi RS, Porsche 911,
 * JDM Boost Pod, Tofaş SLX, VW GTI/T5, Renault Clio V, Lamborghini Corsa, Ferrari Giallo, Bugatti W16 & Shelby Cobra!
 */
export const BrandGaugeCluster = memo(function BrandGaugeCluster() {
  const activeCarId = useConfiguratorStore((s) => s.activeCarId);
  const showGaugeCluster = useConfiguratorStore((s) => s.showGaugeCluster);
  const photoMode = useConfiguratorStore((s) => s.photoMode);
  const rpm = useConfiguratorStore((s) => s.rpm);
  const speedKmh = useConfiguratorStore((s) => s.speedKmh);
  const gear = useConfiguratorStore((s) => s.gear);
  const revving = useConfiguratorStore((s) => s.revving);
  const drivingMode = useConfiguratorStore((s) => s.drivingMode);

  if (!showGaugeCluster || photoMode) return null;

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
      {brand === 'tofas' && <TofasSlxGauge {...props} />}
      {brand === 'vw' && <VwTransporterGauge {...props} />}
      {brand === 'renault' && <RenaultClioGauge {...props} />}
      {brand === 'lambo' && <LamboGauge {...props} />}
      {brand === 'ferrari' && <FerrariGauge {...props} />}
      {brand === 'bugatti' && <BugattiGauge {...props} />}
      {brand === 'muscle' && <MuscleGauge {...props} />}
    </section>
  );
});
