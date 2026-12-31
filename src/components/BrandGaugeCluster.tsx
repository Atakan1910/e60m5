import { memo, useEffect, useRef } from 'react';
import { getCarBrand, getCarById, type BmwCarSpec, type BrandId } from '../config/bmwFleet';
import { liveDriveMotion, useConfiguratorStore } from '../store/useConfiguratorStore';

// Cached Turkish integer formatter & static tick/segment index arrays (zero GC churn!)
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
const BUGATTI_TICKS = [0, 300, 600, 900, 1200, 1500] as const;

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

interface StaticDialProps {
  car: BmwCarSpec;
}

const BmwMGaugeStatic = memo(function BmwMGaugeStatic({ car }: StaticDialProps) {
  const maxScale = Math.ceil(car.redlineRpm / 1000) * 1000;
  const startDeg = -132;
  const sweepDeg = 264;
  const redlineDeg = startDeg + ((car.redlineRpm - 500) / maxScale) * sweepDeg;
  const endDeg = startDeg + sweepDeg;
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
        <circle cx="110" cy="96" r="72" fill="url(#bmwFace)" stroke="rgba(210,224,244,0.34)" strokeWidth="2.4" />
        <path d={describeArc(110, 96, 61, redlineDeg, endDeg)} fill="none" stroke="#e32636" strokeWidth="5.5" strokeLinecap="round" />
        <path data-g="arc" d="" fill="none" stroke="#ff8c24" strokeWidth="3.2" strokeOpacity="0.85" />
        {seq(10).map((i) => {
          const deg = -48 + i * 10.6;
          const [lx, ly] = polarToCartesian(110, 96, 80, deg);
          return (
            <circle
              key={i}
              data-g="shift-dot"
              data-idx={i}
              cx={lx}
              cy={ly}
              r={2.3}
              fill="rgba(255,255,255,0.12)"
            />
          );
        })}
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
        <g transform="translate(97, 56) skewX(-18)">
          <rect x="0" y="0" width="6" height="8" fill="#38a3ff" />
          <rect x="8" y="0" width="6" height="8" fill="#1d4ed8" />
          <rect x="16" y="0" width="6" height="8" fill="#e32636" />
        </g>
        <g data-g="needle" transform={`rotate(${startDeg} 110 96)`}>
          <line x1="110" y1="106" x2="110" y2="34" stroke="#ff2e3a" strokeWidth="3" strokeLinecap="round" />
          <circle cx="110" cy="96" r="6.5" fill="#1e2430" stroke="#e5edf7" strokeWidth="1.6" />
        </g>
        <rect x="78" y="118" width="64" height="32" rx="5" fill="#06080d" stroke="rgba(255,140,36,0.35)" strokeWidth="1" />
        <text data-g="gear" x="95" y="139" textAnchor="middle" fontSize="14" fontWeight="800" fill="#ff9824" fontFamily="var(--font-mono)">
          N
        </text>
        <text data-g="speed" x="125" y="138" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="#eef4fc" fontFamily="var(--font-mono)">
          0
        </text>
        <text x="125" y="147" textAnchor="middle" fontSize="6.5" fill="rgba(220,232,248,0.62)" fontFamily="var(--font-mono)">
          KM/H
        </text>
      </svg>
      <div className="gauge-footer">
        <span className="gauge-brand-tag">BMW M</span>
        <span className="gauge-rpm-readout">
          <span data-g="rpm">0</span> <small>RPM</small>
        </span>
        <span data-g="pill" className="gauge-pill">{car.engineCode}</span>
      </div>
    </div>
  );
});

const MercedesAmgGaugeStatic = memo(function MercedesAmgGaugeStatic({ car }: StaticDialProps) {
  const maxScale = Math.ceil(car.redlineRpm / 1000) * 1000;
  const startDeg = -135;
  const sweepDeg = 270;
  const ticks = Math.ceil(maxScale / 1000);

  return (
    <div className="gauge-card gauge-mercedes" aria-label="Mercedes-AMG Devir Göstergesi">
      <svg viewBox="0 0 220 170" className="gauge-svg" role="img" aria-hidden="true">
        <defs>
          <radialGradient id="amgFace" cx="50%" cy="45%" r="58%">
            <stop offset="0%" stopColor="#1e222b" />
            <stop offset="100%" stopColor="#090b10" />
          </radialGradient>
        </defs>
        <circle cx="110" cy="96" r="72" fill="url(#amgFace)" stroke="#a8b4c4" strokeWidth="3" />
        <circle cx="110" cy="96" r="66" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="1" />
        <path data-g="arc" d="" fill="none" stroke="#ffbb18" strokeWidth="5" />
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
        <rect data-g="up-bg" x="74" y="8" width="72" height="15" rx="3" fill="rgba(255,255,255,0.08)" />
        <text data-g="up-text" x="110" y="19" textAnchor="middle" fontSize="9" fontWeight="800" fill="rgba(255,255,255,0.55)" fontFamily="var(--font-display)" letterSpacing="1.8">
          AMG RACE
        </text>
        <text x="110" y="68" textAnchor="middle" fontSize="9.5" fontWeight="800" fontStyle="italic" fill="#d8e0ec" letterSpacing="2">
          ///AMG
        </text>
        <g data-g="needle" transform={`rotate(${startDeg} 110 96)`}>
          <polygon points="107,104 113,104 111.2,34 108.8,34" fill="#ff2430" />
          <circle cx="110" cy="96" r="8" fill="#181c24" stroke="#cfd8e6" strokeWidth="2" />
        </g>
        <text data-g="speed" x="110" y="131" textAnchor="middle" fontSize="18" fontWeight="800" fill="#ffffff" fontFamily="var(--font-mono)">
          0
        </text>
        <text data-g="gear" x="110" y="143" textAnchor="middle" fontSize="7.5" fill="#ffbb18" fontWeight="700" fontFamily="var(--font-mono)">
          KM/H · N
        </text>
      </svg>
      <div className="gauge-footer">
        <span className="gauge-brand-tag">MERCEDES-AMG</span>
        <span className="gauge-rpm-readout">
          <span data-g="rpm">0</span> <small>RPM</small>
        </span>
        <span data-g="pill" className="gauge-pill">RACE</span>
      </div>
    </div>
  );
});

const AudiRsVirtualCockpitStatic = memo(function AudiRsVirtualCockpitStatic({ car }: StaticDialProps) {
  const totalSegs = 22;

  return (
    <div className="gauge-card gauge-audi" aria-label="Audi RS Virtual Cockpit Göstergesi">
      <svg viewBox="0 0 240 156" className="gauge-svg" role="img" aria-hidden="true">
        <rect x="6" y="6" width="228" height="144" rx="10" fill="#090c12" stroke="rgba(220,234,255,0.22)" strokeWidth="1.4" />
        <polygon points="18,18 28,18 23,30 13,30" fill="#e01a28" />
        <text x="34" y="28" fontSize="11" fontWeight="800" fill="#ffffff" fontFamily="var(--font-display)" letterSpacing="1.4">
          RS PERFORMANCE
        </text>
        <text x="224" y="28" textAnchor="end" fontSize="8.5" fill="rgba(220,235,255,0.65)" fontFamily="var(--font-mono)">
          quattro
        </text>
        {seq(totalSegs).map((i) => {
          if (i < 6) {
            const y = 114 - i * 11;
            return (
              <rect
                key={i}
                data-g="seg"
                data-idx={i}
                x={20 + i * 2}
                y={y}
                width="16"
                height="8"
                rx="1.5"
                fill="rgba(255,255,255,0.09)"
              />
            );
          }
          const idx = i - 6;
          const x = 36 + idx * 11.8;
          return (
            <polygon
              key={i}
              data-g="seg"
              data-idx={i}
              points={`${x},46 ${x + 9},46 ${x + 5},62 ${x - 4},62`}
              fill="rgba(255,255,255,0.09)"
            />
          );
        })}
        <text data-g="gear" x="92" y="114" textAnchor="middle" fontSize="34" fontWeight="800" fill="#ffffff" fontFamily="var(--font-mono)">
          N
        </text>
        <text data-g="speed" x="176" y="106" textAnchor="middle" fontSize="28" fontWeight="800" fill="#eef6ff" fontFamily="var(--font-mono)">
          0
        </text>
        <text x="176" y="120" textAnchor="middle" fontSize="8" fill="rgba(210,226,248,0.65)" fontFamily="var(--font-mono)">
          KM/H
        </text>
        <text data-g="boost" x="20" y="139" fontSize="8" fill="rgba(210,226,248,0.68)" fontFamily="var(--font-mono)">
          BOOST 0.0 BAR
        </text>
        <rect x="112" y="132" width="110" height="7" rx="3" fill="rgba(255,255,255,0.1)" />
        <rect data-g="boost-bar" x="112" y="132" width="0" height="7" rx="3" fill="#e01a28" />
      </svg>
      <div className="gauge-footer">
        <span className="gauge-brand-tag">AUDI RS</span>
        <span className="gauge-rpm-readout">
          <span data-g="rpm">0</span> <small>RPM</small>
        </span>
        <span data-g="pill" className="gauge-pill">{car.chassisCode}</span>
      </div>
    </div>
  );
});

const PorscheGtGaugeStatic = memo(function PorscheGtGaugeStatic({ car }: StaticDialProps) {
  const maxScale = Math.ceil(car.redlineRpm / 1000) * 1000;
  const startDeg = -132;
  const sweepDeg = 264;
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
        <circle cx="110" cy="94" r="74" fill="#14171e" stroke="#aeb8c6" strokeWidth="3" />
        <circle cx="110" cy="94" r="67" fill="url(#porscheYellow)" />
        <path d={describeArc(110, 94, 60, redStart, startDeg + sweepDeg)} fill="none" stroke="#c8101c" strokeWidth="6.5" />
        {seq(ticks + 1).map((n) => {
          const deg = startDeg + (n / ticks) * sweepDeg;
          const [tx, ty] = polarToCartesian(110, 94, 46, deg);
          const [x1, y1] = polarToCartesian(110, 94, 64, deg);
          const [x2, y2] = polarToCartesian(110, 94, 56, deg);
          return (
            <g key={n}>
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#111318" strokeWidth="2" />
              <text x={tx} y={ty + 4} textAnchor="middle" fontSize="11" fontWeight="800" fill="#111318" fontFamily="var(--font-display)">
                {n}
              </text>
            </g>
          );
        })}
        <text x="110" y="75" textAnchor="middle" fontSize="7.0" fontWeight="800" fill="#14171e" letterSpacing="0.9">
          {car.shortLabel.toUpperCase()}
        </text>
        <g data-g="needle" transform={`rotate(${startDeg} 110 94)`}>
          <line x1="110" y1="106" x2="110" y2="32" stroke="#c8101c" strokeWidth="3.2" strokeLinecap="round" />
          <circle cx="110" cy="94" r="7" fill="#12141a" stroke="#eef2f8" strokeWidth="1.2" />
        </g>
        <rect x="74" y="122" width="72" height="26" rx="4" fill="#0d1016" stroke="#181c24" strokeWidth="1.5" />
        <text data-g="gear" x="90" y="139" textAnchor="middle" fontSize="13" fontWeight="800" fill="#f5cf28" fontFamily="var(--font-mono)">
          N
        </text>
        <text x="124" y="139" textAnchor="middle" fontSize="12" fontWeight="700" fill="#ffffff" fontFamily="var(--font-mono)">
          <tspan data-g="speed">0</tspan> <tspan fontSize="7" fill="#9ea8b8">km/h</tspan>
        </text>
      </svg>
      <div className="gauge-footer">
        <span className="gauge-brand-tag">PORSCHE 911</span>
        <span className="gauge-rpm-readout">
          <span data-g="rpm">0</span> <small>RPM</small>
        </span>
        <span data-g="pill" className="gauge-pill">{car.redlineRpm / 1000}K</span>
      </div>
    </div>
  );
});

const JdmTurboGaugeStatic = memo(function JdmTurboGaugeStatic({ car }: StaticDialProps) {
  const maxScale = Math.max(9000, Math.ceil(car.redlineRpm / 1000) * 1000);
  const startDeg = -132;
  const sweepDeg = 264;
  const ticks = Math.ceil(maxScale / 1000);

  return (
    <div className="gauge-card gauge-jdm" aria-label="JDM Nismo / TRD Devir ve Turbo Göstergesi">
      <svg viewBox="0 0 250 166" className="gauge-svg" role="img" aria-hidden="true">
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
        <g data-g="needle" transform={`rotate(${startDeg} 92 92)`}>
          <line x1="92" y1="102" x2="92" y2="34" stroke="#ff3c28" strokeWidth="3" strokeLinecap="round" />
          <circle cx="92" cy="92" r="6" fill="#181c24" stroke="#ffad42" strokeWidth="1.5" />
        </g>
        <text x="92" y="135" textAnchor="middle" fontSize="13.5" fontWeight="800" fill="#ffffff" fontFamily="var(--font-mono)">
          <tspan data-g="speed">0</tspan> <tspan fontSize="7.5" fill="#ffad42">KM/H</tspan>
        </text>
        <circle cx="200" cy="108" r="38" fill="#0d1016" stroke="rgba(255,255,255,0.28)" strokeWidth="2" />
        <path data-g="boost-arc" d="" fill="none" stroke="#ff5e14" strokeWidth="3.5" />
        <text x="200" y="96" textAnchor="middle" fontSize="7" fontWeight="700" fill="#9fb0c6" letterSpacing="1">
          TURBO
        </text>
        <g data-g="boost-needle" transform="rotate(-120 200 108)">
          <line x1="200" y1="112" x2="200" y2="78" stroke="#ff5e14" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="200" cy="108" r="4" fill="#202632" />
        </g>
        <text data-g="boost" x="200" y="133" textAnchor="middle" fontSize="9.5" fontWeight="800" fill="#ffad42" fontFamily="var(--font-mono)">
          -0.4 BAR
        </text>
        <circle cx="200" cy="40" r="14" fill="#141822" stroke="rgba(255,255,255,0.25)" strokeWidth="2" />
        <circle data-g="shift-lamp" cx="200" cy="40" r="9" fill="#3a1418" />
        <text data-g="gear" x="200" y="64" textAnchor="middle" fontSize="7.5" fontWeight="700" fill="rgba(255,255,255,0.45)" fontFamily="var(--font-mono)">
          SHIFT
        </text>
      </svg>
      <div className="gauge-footer">
        <span className="gauge-brand-tag">JDM SPEC</span>
        <span className="gauge-rpm-readout">
          <span data-g="rpm">0</span> <small>RPM</small>
        </span>
        <span data-g="pill" className="gauge-pill">{car.chassisCode}</span>
      </div>
    </div>
  );
});

const TofasSlxGaugeStatic = memo(function TofasSlxGaugeStatic({ car }: StaticDialProps) {
  const maxScale = 7000;
  const startDeg = -132;
  const sweepDeg = 264;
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
        <circle cx="110" cy="94" r="72" fill="url(#tofasFace)" stroke="#6c746e" strokeWidth="3.2" />
        <circle cx="110" cy="94" r="65" fill="none" stroke="rgba(126,232,148,0.16)" strokeWidth="1" />
        <path d={describeArc(110, 94, 59, redlineDeg, startDeg + sweepDeg)} fill="none" stroke="#e62828" strokeWidth="5" />
        {seq(ticks + 1).map((n) => {
          const deg = startDeg + (n / ticks) * sweepDeg;
          const [tx, ty] = polarToCartesian(110, 94, 46, deg);
          const [x1, y1] = polarToCartesian(110, 94, 63, deg);
          const [x2, y2] = polarToCartesian(110, 94, 56, deg);
          const isRed = n >= 6;
          return (
            <g key={n}>
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={isRed ? '#ff3a3a' : '#8ef09a'} strokeWidth="2" />
              <text x={tx} y={ty + 3.5} textAnchor="middle" fontSize="11" fontWeight="700" fill={isRed ? '#ff4444' : '#9cf5a4'} fontFamily="var(--font-mono)">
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
        <g data-g="needle" transform={`rotate(${startDeg} 110 94)`}>
          <line x1="110" y1="104" x2="110" y2="33" stroke="#ff5c1a" strokeWidth="3.2" strokeLinecap="round" />
          <circle cx="110" cy="94" r="7" fill="#181c19" stroke="#9ea8a0" strokeWidth="1.6" />
        </g>
        <rect x="74" y="118" width="72" height="28" rx="4" fill="#070a08" stroke="rgba(142,240,154,0.34)" strokeWidth="1.2" />
        <text data-g="gear" x="93" y="136" textAnchor="middle" fontSize="12.5" fontWeight="800" fill="#ffb84d" fontFamily="var(--font-mono)">
          N
        </text>
        <text data-g="speed" x="125" y="135" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="#b4ffbc" fontFamily="var(--font-mono)">
          0
        </text>
        <text x="125" y="143" textAnchor="middle" fontSize="6" fill="rgba(180,255,188,0.65)" fontFamily="var(--font-mono)">
          KM/H
        </text>
      </svg>
      <div className="gauge-footer">
        <span className="gauge-brand-tag">TOFAŞ 1.6 i.e.</span>
        <span className="gauge-rpm-readout">
          <span data-g="rpm">0</span> <small>RPM</small>
        </span>
        <span data-g="pill" className="gauge-pill">{car.chassisCode}</span>
      </div>
    </div>
  );
});

const VwTransporterGaugeStatic = memo(function VwTransporterGaugeStatic({ car }: StaticDialProps) {
  const isGti = car.id === 'vw-golf7';
  const maxScale = isGti ? 8000 : 6000;
  const startDeg = -134;
  const sweepDeg = 268;
  const redlineDeg = startDeg + ((isGti ? 6500 : 4600) / maxScale) * sweepDeg;
  const ticks = isGti ? 8 : 6;

  return (
    <div className="gauge-card gauge-vw" aria-label={`Volkswagen ${car.shortLabel} Devir Göstergesi`}>
      <svg viewBox="0 0 220 170" className="gauge-svg" role="img" aria-hidden="true">
        <defs>
          <radialGradient id="vwFace" cx="50%" cy="46%" r="58%">
            <stop offset="0%" stopColor={isGti ? '#1b141a' : '#121c30'} />
            <stop offset="100%" stopColor="#070b14" />
          </radialGradient>
        </defs>
        <circle cx="110" cy="95" r="72" fill="url(#vwFace)" stroke={isGti ? '#d6323e' : '#b6c4d8'} strokeWidth="2.8" />
        <path data-g="arc" d="" fill="none" stroke={isGti ? '#e61c28' : '#2f82ff'} strokeWidth="4.2" />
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
              <text x={tx} y={ty + 3.5} textAnchor="middle" fontSize="11" fontWeight="700" fill={isRed ? '#ff4454' : '#f0f6ff'} fontFamily="var(--font-mono)">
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
        <g data-g="needle" transform={`rotate(${startDeg} 110 95)`}>
          <line x1="110" y1="105" x2="110" y2="33" stroke="#ff2436" strokeWidth="3" strokeLinecap="round" />
          <circle cx="110" cy="95" r="7" fill="#141c2c" stroke="#d4e2f4" strokeWidth="1.6" />
        </g>
        <rect x="74" y="118" width="72" height="30" rx="5" fill="#05080f" stroke={isGti ? 'rgba(230,28,40,0.52)' : 'rgba(47,130,255,0.48)'} strokeWidth="1.2" />
        <text data-g="gear" x="93" y="137" textAnchor="middle" fontSize="13.5" fontWeight="800" fill={isGti ? '#ff4c58' : '#4fa3ff'} fontFamily="var(--font-mono)">
          N
        </text>
        <text data-g="speed" x="126" y="136" textAnchor="middle" fontSize="12" fontWeight="800" fill="#ffffff" fontFamily="var(--font-mono)">
          0
        </text>
        <text x="126" y="145" textAnchor="middle" fontSize="6" fill="rgba(180,210,255,0.7)" fontFamily="var(--font-mono)">
          KM/H
        </text>
      </svg>
      <div className="gauge-footer">
        <span className="gauge-brand-tag">{isGti ? 'VW GOLF GTI' : 'VOLKSWAGEN'}</span>
        <span className="gauge-rpm-readout">
          <span data-g="rpm">0</span> <small>RPM</small>
        </span>
        <span data-g="pill" className="gauge-pill">
          {isGti ? 'Mk7 DSG' : `${car.chassisCode} BiTDI`}
        </span>
      </div>
    </div>
  );
});

const LamboGaugeStatic = memo(function LamboGaugeStatic({ car }: StaticDialProps) {
  const totalSegs = 20;

  return (
    <div className="gauge-card gauge-lambo" aria-label="Lamborghini Aventador SVJ Corsa Göstergesi">
      <svg viewBox="0 0 240 162" className="gauge-svg" role="img" aria-hidden="true">
        <polygon points="26,8 214,8 234,81 214,154 26,154 6,81" fill="#0a090d" stroke="#ff7a00" strokeWidth="2.2" />
        <text x="120" y="26" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#ff9d28" letterSpacing="2.2" fontFamily="var(--font-display)">
          CORSA · V12 LP770-4
        </text>
        {seq(totalSegs).map((i) => {
          const pct = i / (totalSegs - 1);
          const x = 24 + i * 9.6;
          const h = 14 + Math.round(pct * 20);
          const y = 68 - h;
          return (
            <polygon
              key={i}
              data-g="seg"
              data-idx={i}
              points={`${x},${y + h} ${x + 6.5},${y + h} ${x + 8.5},${y} ${x + 2},${y}`}
              fill="rgba(255,140,32,0.12)"
            />
          );
        })}
        <polygon points="94,76 146,76 156,106 146,136 94,136 84,106" fill="#141118" stroke="#ff7a00" strokeWidth="1.6" />
        <text data-g="gear" x="120" y="118" textAnchor="middle" fontSize="34" fontWeight="800" fill="#ffffff" fontFamily="var(--font-mono)">
          N
        </text>
        <text data-g="speed" x="48" y="106" textAnchor="middle" fontSize="18" fontWeight="800" fill="#fff4e0" fontFamily="var(--font-mono)">
          0
        </text>
        <text x="48" y="120" textAnchor="middle" fontSize="7" fill="#ff9e2c" fontFamily="var(--font-mono)">
          KM/H
        </text>
        <text data-g="rpm-k" x="192" y="106" textAnchor="middle" fontSize="13.5" fontWeight="800" fill="#ffbb38" fontFamily="var(--font-mono)">
          0.0K
        </text>
        <text x="192" y="120" textAnchor="middle" fontSize="7" fill="rgba(255,210,160,0.68)" fontFamily="var(--font-mono)">
          RPM
        </text>
      </svg>
      <div className="gauge-footer">
        <span className="gauge-brand-tag">LAMBORGHINI</span>
        <span className="gauge-rpm-readout">
          <span data-g="rpm">0</span> <small>RPM</small>
        </span>
        <span data-g="pill" className="gauge-pill">{car.chassisCode}</span>
      </div>
    </div>
  );
});

const FerrariGaugeStatic = memo(function FerrariGaugeStatic({ car }: StaticDialProps) {
  const maxScale = Math.max(9000, Math.ceil(car.redlineRpm / 1000) * 1000);
  const startDeg = -132;
  const sweepDeg = 264;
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
        <g data-g="needle" transform={`rotate(${startDeg} 110 94)`}>
          <line x1="110" y1="106" x2="110" y2="30" stroke="#c80c16" strokeWidth="3.4" strokeLinecap="round" />
          <circle cx="110" cy="94" r="7" fill="#181414" stroke="#ffe135" strokeWidth="1.4" />
        </g>
        <rect x="74" y="122" width="72" height="26" rx="4" fill="#0d0a0c" stroke="#c80e18" strokeWidth="1.4" />
        <text data-g="gear" x="90" y="139" textAnchor="middle" fontSize="13.5" fontWeight="800" fill="#ffe135" fontFamily="var(--font-mono)">
          N
        </text>
        <text x="124" y="139" textAnchor="middle" fontSize="12" fontWeight="800" fill="#ffffff" fontFamily="var(--font-mono)">
          <tspan data-g="speed">0</tspan> <tspan fontSize="7" fill="#d0b898">km/h</tspan>
        </text>
      </svg>
      <div className="gauge-footer">
        <span className="gauge-brand-tag">SCUDERIA FERRARI</span>
        <span className="gauge-rpm-readout">
          <span data-g="rpm">0</span> <small>RPM</small>
        </span>
        <span data-g="pill" className="gauge-pill">{car.chassisCode}</span>
      </div>
    </div>
  );
});

const BugattiGaugeStatic = memo(function BugattiGaugeStatic() {
  const startDeg = -135;
  const sweepDeg = 270;

  return (
    <div className="gauge-card gauge-bugatti" aria-label="Bugatti Chiron 1500 km/h Göstergesi">
      <svg viewBox="0 0 220 170" className="gauge-svg" role="img" aria-hidden="true">
        <defs>
          <radialGradient id="chironFace" cx="50%" cy="46%" r="58%">
            <stop offset="0%" stopColor="#121e36" />
            <stop offset="100%" stopColor="#060a14" />
          </radialGradient>
        </defs>
        <circle cx="110" cy="94" r="74" fill="url(#chironFace)" stroke="#3d8bff" strokeWidth="3" />
        <circle cx="110" cy="94" r="66" fill="none" stroke="rgba(140,196,255,0.22)" strokeWidth="1" />
        <path data-g="arc" d="" fill="none" stroke="#2f88ff" strokeWidth="5" />
        {BUGATTI_TICKS.map((spd, idx) => {
          const deg = startDeg + (idx / (BUGATTI_TICKS.length - 1)) * sweepDeg;
          const [tx, ty] = polarToCartesian(110, 94, 46, deg);
          const [x1, y1] = polarToCartesian(110, 94, 64, deg);
          const [x2, y2] = polarToCartesian(110, 94, 57, deg);
          return (
            <g key={spd}>
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={spd >= 1200 ? '#52a8ff' : '#dceaff'} strokeWidth="2" />
              <text x={tx} y={ty + 3.5} textAnchor="middle" fontSize="9.5" fontWeight="800" fill="#eef6ff" fontFamily="var(--font-mono)">
                {spd}
              </text>
            </g>
          );
        })}
        <text x="110" y="66" textAnchor="middle" fontSize="8" fontWeight="800" fill="#60afff" letterSpacing="2">
          BUGATTI W16
        </text>
        <g data-g="needle" transform={`rotate(${startDeg} 110 94)`}>
          <line x1="110" y1="104" x2="110" y2="30" stroke="#ff2a3c" strokeWidth="3" strokeLinecap="round" />
          <circle cx="110" cy="94" r="7" fill="#0d182c" stroke="#7cbdff" strokeWidth="1.6" />
        </g>
        <rect x="70" y="118" width="80" height="30" rx="5" fill="#040812" stroke="rgba(61,139,255,0.52)" strokeWidth="1.2" />
        <text data-g="gear" x="90" y="137" textAnchor="middle" fontSize="13.5" fontWeight="800" fill="#5eb0ff" fontFamily="var(--font-mono)">
          N
        </text>
        <text data-g="hp" x="128" y="136" textAnchor="middle" fontSize="12.5" fontWeight="800" fill="#ffffff" fontFamily="var(--font-mono)">
          0
        </text>
        <text x="128" y="145" textAnchor="middle" fontSize="6" fill="#6cb4ff" fontFamily="var(--font-mono)">
          LIVE HP
        </text>
      </svg>
      <div className="gauge-footer">
        <span className="gauge-brand-tag">CHIRON SS</span>
        <span className="gauge-rpm-readout">
          <span data-g="speed">0</span> <small>KM/H</small>
        </span>
        <span data-g="pill" className="gauge-pill">W16</span>
      </div>
    </div>
  );
});

const MuscleGaugeStatic = memo(function MuscleGaugeStatic({ car }: StaticDialProps) {
  const maxScale = 8000;
  const startDeg = -132;
  const sweepDeg = 264;
  const ticks = 8;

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
        <path data-g="arc" d="" fill="none" stroke="#2f82ff" strokeWidth="4.6" />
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
        <text data-g="boost" x="110" y="84" textAnchor="middle" fontSize="6.6" fontWeight="700" fill="#ff9e2c" fontFamily="var(--font-mono)">
          SC +0.0 PSI
        </text>
        <g data-g="needle" transform={`rotate(${startDeg} 110 95)`}>
          <line x1="110" y1="105" x2="110" y2="33" stroke="#ff2a3c" strokeWidth="3.2" strokeLinecap="round" />
          <circle cx="110" cy="95" r="7" fill="#121824" stroke="#6cb4ff" strokeWidth="1.6" />
        </g>
        <rect x="74" y="118" width="72" height="29" rx="4" fill="#060a12" stroke="rgba(76,155,255,0.45)" strokeWidth="1.2" />
        <text data-g="gear" x="93" y="137" textAnchor="middle" fontSize="13.5" fontWeight="800" fill="#6cb4ff" fontFamily="var(--font-mono)">
          N
        </text>
        <text data-g="speed" x="125" y="136" textAnchor="middle" fontSize="12" fontWeight="800" fill="#ffffff" fontFamily="var(--font-mono)">
          0
        </text>
        <text x="125" y="144" textAnchor="middle" fontSize="6" fill="#9fb6d8" fontFamily="var(--font-mono)">
          KM/H
        </text>
      </svg>
      <div className="gauge-footer">
        <span className="gauge-brand-tag">COBRA V8</span>
        <span className="gauge-rpm-readout">
          <span data-g="rpm">0</span> <small>RPM</small>
        </span>
        <span data-g="pill" className="gauge-pill">{car.chassisCode}</span>
      </div>
    </div>
  );
});

const RenaultClioGaugeStatic = memo(function RenaultClioGaugeStatic({ car }: StaticDialProps) {
  const maxScale = 7000;
  const startDeg = -132;
  const sweepDeg = 264;
  const redlineDeg = startDeg + (5800 / maxScale) * sweepDeg;
  const ticks = 7;

  return (
    <div className="gauge-card gauge-renault" aria-label="Renault Clio V 1.3 TCe Multi-Sense Dijital Gösterge">
      <svg viewBox="0 0 220 170" className="gauge-svg" role="img" aria-hidden="true">
        <defs>
          <radialGradient id="clioFace" cx="50%" cy="46%" r="58%">
            <stop offset="0%" stopColor="#0f1b38" />
            <stop offset="100%" stopColor="#060a14" />
          </radialGradient>
        </defs>
        <circle cx="110" cy="94" r="72" fill="url(#clioFace)" stroke="#2474ff" strokeWidth="2.6" />
        <circle cx="110" cy="94" r="65" fill="none" stroke="rgba(56,148,255,0.22)" strokeWidth="1" />
        <path data-g="arc" d="" fill="none" stroke="#2888ff" strokeWidth="5.4" strokeLinecap="round" />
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
        <text data-g="speed" x="110" y="106" textAnchor="middle" fontSize="30" fontWeight="800" fill="#ffffff" fontFamily="var(--font-mono)">
          0
        </text>
        <text x="110" y="118" textAnchor="middle" fontSize="7.2" fill="#7cb8ff" fontWeight="700" fontFamily="var(--font-mono)">
          KM/H
        </text>
        <rect x="76" y="126" width="68" height="22" rx="4" fill="#050914" stroke="rgba(40,136,255,0.45)" strokeWidth="1.1" />
        <text data-g="gear" x="94" y="140" textAnchor="middle" fontSize="11" fontWeight="800" fill="#4fa8ff" fontFamily="var(--font-mono)">
          N
        </text>
        <text data-g="boost" x="125" y="140" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#dcecff" fontFamily="var(--font-mono)">
          0.0B
        </text>
      </svg>
      <div className="gauge-footer">
        <span className="gauge-brand-tag">RENAULT</span>
        <span className="gauge-rpm-readout">
          <span data-g="rpm">0</span> <small>RPM</small>
        </span>
        <span data-g="pill" className="gauge-pill">{car.chassisCode}</span>
      </div>
    </div>
  );
});

/**
 * Zero-React-Re-Render Brand-Authentic Live Telemetry & Tachometer HUD Cluster.
 * Renders the static brand SVG ONCE per car switch and drives needles, arcs, shift lights,
 * gear, speed & RPM at 60 FPS strictly via direct DOM/SVG ref mutations from `liveDriveMotion`!
 */
export const BrandGaugeCluster = memo(function BrandGaugeCluster() {
  const activeCarId = useConfiguratorStore((s) => s.activeCarId);
  const showGaugeCluster = useConfiguratorStore((s) => s.showGaugeCluster);
  const photoMode = useConfiguratorStore((s) => s.photoMode);
  const absEnabled = useConfiguratorStore((s) => s.absEnabled);
  const tcsEnabled = useConfiguratorStore((s) => s.tcsEnabled);
  const transmissionMode = useConfiguratorStore((s) => s.transmissionMode);
  const drivingMode = useConfiguratorStore((s) => s.drivingMode);

  const dockRef = useRef<HTMLElement>(null);
  const absLampRef = useRef<HTMLSpanElement>(null);
  const hbLampRef = useRef<HTMLSpanElement>(null);
  const shiftLampRef = useRef<HTMLSpanElement>(null);

  const car = getCarById(activeCarId);
  const brand: BrandId = getCarBrand(car);
  const visible = showGaugeCluster && !photoMode;

  useEffect(() => {
    if (!visible || !dockRef.current) return;
    const root = dockRef.current;

    // Cache live SVG/DOM targets ONCE per car switch -> zero DOM queries inside 60 FPS rAF!
    const needleEl = root.querySelector<SVGElement>('[data-g="needle"]');
    const arcEl = root.querySelector<SVGPathElement>('[data-g="arc"]');
    const gearEl = root.querySelector<Element>('[data-g="gear"]');
    const speedEl = root.querySelector<Element>('[data-g="speed"]');
    const rpmEl = root.querySelector<Element>('[data-g="rpm"]');
    const rpmKEl = root.querySelector<Element>('[data-g="rpm-k"]');
    const hpEl = root.querySelector<Element>('[data-g="hp"]');
    const pillEl = root.querySelector<HTMLElement>('[data-g="pill"]');
    const boostEl = root.querySelector<Element>('[data-g="boost"]');
    const boostBarEl = root.querySelector<SVGRectElement>('[data-g="boost-bar"]');
    const boostArcEl = root.querySelector<SVGPathElement>('[data-g="boost-arc"]');
    const boostNeedleEl = root.querySelector<SVGElement>('[data-g="boost-needle"]');
    const shiftDotEls = Array.from(root.querySelectorAll<SVGCircleElement>('[data-g="shift-dot"]'));
    const segEls = Array.from(root.querySelectorAll<SVGElement>('[data-g="seg"]'));
    const jdmShiftLampEl = root.querySelector<SVGCircleElement>('[data-g="shift-lamp"]');
    const upBgEl = root.querySelector<SVGRectElement>('[data-g="up-bg"]');
    const upTextEl = root.querySelector<SVGTextElement>('[data-g="up-text"]');

    const isGti = car.id === 'vw-golf7';
    const redline = car.redlineRpm;
    let lastRpm = -1;
    let lastSpeed = -1;
    let lastGear = -99;
    let lastRev = false;
    let lastBrake = false;
    let lastHb = false;
    let rafId = 0;

    const tick = () => {
      const st = useConfiguratorStore.getState();
      const rawRpm = Math.max(0, liveDriveMotion.rpmLive);
      const qRpm = Math.round(rawRpm);
      const qSpeed = Math.round(Math.abs(liveDriveMotion.speedKmh));
      const gear = liveDriveMotion.gearLive;
      const revving = st.revving;
      const braking = st.braking;
      const handbrake = st.handbrake;

      if (
        qRpm !== lastRpm ||
        qSpeed !== lastSpeed ||
        gear !== lastGear ||
        revving !== lastRev ||
        braking !== lastBrake ||
        handbrake !== lastHb
      ) {
        lastRpm = qRpm;
        lastSpeed = qSpeed;
        lastGear = gear;
        lastRev = revving;
        lastBrake = braking;
        lastHb = handbrake;

        if (rpmEl) rpmEl.textContent = TR_INT_FMT.format(qRpm);
        if (speedEl) speedEl.textContent = String(qSpeed);
        if (pillEl) pillEl.classList.toggle('hot', revving);

        if (absLampRef.current) {
          absLampRef.current.className = `assist-lamp ${
            st.absEnabled ? (braking ? 'pulse-amber' : 'on') : 'off'
          }`;
        }
        if (hbLampRef.current) {
          hbLampRef.current.className = `assist-lamp ${handbrake ? 'pulse-red' : 'dim'}`;
        }
        if (shiftLampRef.current) {
          shiftLampRef.current.style.display = rawRpm >= redline * 0.86 ? 'inline-flex' : 'none';
        }

        if (brand === 'bmw') {
          const maxScale = Math.ceil(redline / 1000) * 1000;
          const ratio = Math.min(1, rawRpm / maxScale);
          const needleDeg = -132 + ratio * 264;
          if (needleEl) needleEl.setAttribute('transform', `rotate(${needleDeg.toFixed(1)} 110 96)`);
          if (arcEl) {
            arcEl.setAttribute('d', ratio > 0.01 ? describeArc(110, 96, 61, -132, needleDeg) : '');
            arcEl.setAttribute('stroke', rawRpm > redline * 0.88 ? '#ff3344' : '#ff8c24');
          }
          const shiftCount = Math.round(
            Math.max(0, (rawRpm - redline * 0.68) / (redline * 0.3)) * 10,
          );
          for (let i = 0; i < shiftDotEls.length; i++) {
            const lit = i < shiftCount;
            const col = i < 4 ? '#38a3ff' : i < 7 ? '#ffaa1d' : '#ff2233';
            shiftDotEls[i].setAttribute('r', lit ? '3.2' : '2.3');
            shiftDotEls[i].setAttribute('fill', lit ? col : 'rgba(255,255,255,0.12)');
          }
          if (gearEl) {
            gearEl.textContent = gear < 0 ? 'R' : gear > 0 ? `M${gear}` : 'N';
            gearEl.setAttribute('fill', rawRpm > redline * 0.72 ? '#ff3846' : '#ff9824');
          }
        } else if (brand === 'mercedes') {
          const maxScale = Math.ceil(redline / 1000) * 1000;
          const ratio = Math.min(1, rawRpm / maxScale);
          const needleDeg = -135 + ratio * 270;
          const upShift = rawRpm > redline * 0.85;
          if (needleEl) needleEl.setAttribute('transform', `rotate(${needleDeg.toFixed(1)} 110 96)`);
          if (arcEl) {
            arcEl.setAttribute('d', ratio > 0.01 ? describeArc(110, 96, 60, -135, needleDeg) : '');
            arcEl.setAttribute('stroke', upShift ? '#ff242e' : '#ffbb18');
          }
          if (upBgEl) upBgEl.setAttribute('fill', upShift ? '#e61c28' : 'rgba(255,255,255,0.08)');
          if (upTextEl) {
            upTextEl.textContent = upShift ? '▲ UP ▲' : 'AMG RACE';
            upTextEl.setAttribute('fill', upShift ? '#ffffff' : 'rgba(255,255,255,0.55)');
          }
          if (gearEl) {
            gearEl.textContent = gear < 0 ? 'R' : gear > 0 ? `S+ · VİTES ${gear}` : 'KM/H · N';
          }
        } else if (brand === 'audi') {
          const ratio = Math.min(1, rawRpm / redline);
          const litSegs = Math.round(ratio * segEls.length);
          for (let i = 0; i < segEls.length; i++) {
            const pct = i / (segEls.length - 1);
            const col = pct < 0.62 ? '#eef6ff' : pct < 0.8 ? '#42e668' : pct < 0.9 ? '#ffbe18' : '#ff2432';
            segEls[i].setAttribute('fill', i < litSegs ? col : 'rgba(255,255,255,0.09)');
          }
          if (gearEl) {
            gearEl.textContent = gear < 0 ? 'R' : gear > 0 ? `M${gear}` : 'N';
            gearEl.setAttribute('fill', ratio > 0.88 ? '#ff2c38' : '#ffffff');
          }
          const boostBar = Math.max(0, ratio * 1.95 + (revving ? 0.35 : 0) - 0.15).toFixed(1);
          if (boostEl) boostEl.textContent = `BOOST ${boostBar} BAR`;
          if (boostBarEl) boostBarEl.setAttribute('width', String(Math.min(110, Math.round(ratio * 110))));
        } else if (brand === 'porsche' || brand === 'ferrari') {
          const maxScale = brand === 'ferrari'
            ? Math.max(9000, Math.ceil(redline / 1000) * 1000)
            : Math.ceil(redline / 1000) * 1000;
          const ratio = Math.min(1, rawRpm / maxScale);
          const needleDeg = -132 + ratio * 264;
          if (needleEl) needleEl.setAttribute('transform', `rotate(${needleDeg.toFixed(1)} 110 94)`);
          if (gearEl) gearEl.textContent = gear < 0 ? 'R' : gear > 0 ? String(gear) : 'N';
        } else if (brand === 'jdm') {
          const maxScale = Math.max(9000, Math.ceil(redline / 1000) * 1000);
          const ratio = Math.min(1, rawRpm / maxScale);
          const needleDeg = -132 + ratio * 264;
          const shiftFlash = rawRpm > redline * 0.87;
          const boostRatio = Math.min(1, Math.max(0.08, ratio * 0.85 + (revving ? 0.25 : -0.1)));
          const boostNeedleDeg = -120 + boostRatio * 240;
          const boostBar = (-0.6 + boostRatio * 2.4).toFixed(1);
          if (needleEl) needleEl.setAttribute('transform', `rotate(${needleDeg.toFixed(1)} 92 92)`);
          if (boostNeedleEl) boostNeedleEl.setAttribute('transform', `rotate(${boostNeedleDeg.toFixed(1)} 200 108)`);
          if (boostArcEl) boostArcEl.setAttribute('d', describeArc(200, 108, 30, -120, boostNeedleDeg));
          if (boostEl) boostEl.textContent = `${boostBar} BAR`;
          if (jdmShiftLampEl) jdmShiftLampEl.setAttribute('fill', shiftFlash ? '#ff2028' : '#3a1418');
          if (gearEl) {
            gearEl.textContent = gear < 0 ? 'R' : gear > 0 ? `VİTES ${gear}` : 'SHIFT';
            gearEl.setAttribute('fill', shiftFlash ? '#ff444c' : 'rgba(255,255,255,0.45)');
          }
        } else if (brand === 'tofas') {
          const ratio = Math.min(1, rawRpm / 7000);
          const needleDeg = -132 + ratio * 264;
          if (needleEl) needleEl.setAttribute('transform', `rotate(${needleDeg.toFixed(1)} 110 94)`);
          if (gearEl) gearEl.textContent = gear < 0 ? 'R' : gear > 0 ? `V${gear}` : 'N';
        } else if (brand === 'vw') {
          const maxScale = isGti ? 8000 : 6000;
          const ratio = Math.min(1, rawRpm / maxScale);
          const needleDeg = -134 + ratio * 268;
          if (needleEl) needleEl.setAttribute('transform', `rotate(${needleDeg.toFixed(1)} 110 95)`);
          if (arcEl) {
            arcEl.setAttribute('d', ratio > 0.01 ? describeArc(110, 95, 62, -134, needleDeg) : '');
            arcEl.setAttribute('stroke', rawRpm > (isGti ? 6300 : 4500) ? '#ff2a3c' : isGti ? '#e61c28' : '#2f82ff');
          }
          if (gearEl) gearEl.textContent = gear < 0 ? 'R' : gear > 0 ? `D${gear}` : 'N';
        } else if (brand === 'lambo') {
          const ratio = Math.min(1, rawRpm / 9000);
          const litSegs = Math.round(ratio * segEls.length);
          for (let i = 0; i < segEls.length; i++) {
            const pct = i / (segEls.length - 1);
            const col = pct < 0.65 ? '#ffaa18' : pct < 0.85 ? '#ff5e00' : '#ff1c2c';
            segEls[i].setAttribute('fill', i < litSegs ? col : 'rgba(255,140,32,0.12)');
          }
          if (gearEl) {
            gearEl.textContent = gear < 0 ? 'R' : gear > 0 ? String(gear) : 'N';
            gearEl.setAttribute('fill', ratio > 0.88 ? '#ff2436' : '#ffffff');
          }
          if (rpmKEl) rpmKEl.textContent = `${(rawRpm / 1000).toFixed(1)}K`;
        } else if (brand === 'bugatti') {
          const speedRatio = Math.min(1, qSpeed / 1500);
          const rpmRatio = Math.min(1, rawRpm / redline);
          const needleDeg = -135 + speedRatio * 270;
          if (needleEl) needleEl.setAttribute('transform', `rotate(${needleDeg.toFixed(1)} 110 94)`);
          if (arcEl) arcEl.setAttribute('d', speedRatio > 0.01 ? describeArc(110, 94, 60, -135, needleDeg) : '');
          if (gearEl) gearEl.textContent = gear < 0 ? 'R' : gear > 0 ? `G${gear}` : 'N';
          if (hpEl) hpEl.textContent = String(Math.round(rpmRatio * 1600));
        } else if (brand === 'muscle') {
          const ratio = Math.min(1, rawRpm / 8000);
          const needleDeg = -132 + ratio * 264;
          const psi = Math.max(0, ratio * 12.4 + (revving ? 1.8 : 0) - 0.6).toFixed(1);
          if (needleEl) needleEl.setAttribute('transform', `rotate(${needleDeg.toFixed(1)} 110 95)`);
          if (arcEl) {
            arcEl.setAttribute('d', ratio > 0.01 ? describeArc(110, 95, 61, -132, needleDeg) : '');
            arcEl.setAttribute('stroke', rawRpm > 7000 ? '#ff2436' : '#2f82ff');
          }
          if (boostEl) boostEl.textContent = `SC +${psi} PSI`;
          if (gearEl) gearEl.textContent = gear < 0 ? 'R' : gear > 0 ? `M${gear}` : 'N';
        } else if (brand === 'renault') {
          const ratio = Math.min(1, rawRpm / 7000);
          const needleDeg = -132 + ratio * 264;
          const boostBar = Math.max(0, ratio * 1.45 + (revving ? 0.25 : 0) - 0.15).toFixed(1);
          if (arcEl) {
            arcEl.setAttribute('d', ratio > 0.01 ? describeArc(110, 94, 60, -132, needleDeg) : '');
            arcEl.setAttribute('stroke', rawRpm > 5600 ? '#ff2a3c' : '#2888ff');
          }
          if (gearEl) gearEl.textContent = gear < 0 ? 'R' : gear > 0 ? `D${gear}` : 'N';
          if (boostEl) boostEl.textContent = `${boostBar}B`;
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [visible, brand, car.id, car.redlineRpm]);

  if (!visible) return null;

  return (
    <section ref={dockRef} className="brand-gauge-dock drive-gauge-br" aria-label="Canlı Devir ve Hız Göstergesi">
      {brand === 'bmw' && <BmwMGaugeStatic car={car} />}
      {brand === 'mercedes' && <MercedesAmgGaugeStatic car={car} />}
      {brand === 'audi' && <AudiRsVirtualCockpitStatic car={car} />}
      {brand === 'porsche' && <PorscheGtGaugeStatic car={car} />}
      {brand === 'jdm' && <JdmTurboGaugeStatic car={car} />}
      {brand === 'tofas' && <TofasSlxGaugeStatic car={car} />}
      {brand === 'vw' && <VwTransporterGaugeStatic car={car} />}
      {brand === 'renault' && <RenaultClioGaugeStatic car={car} />}
      {brand === 'lambo' && <LamboGaugeStatic car={car} />}
      {brand === 'ferrari' && <FerrariGaugeStatic car={car} />}
      {brand === 'bugatti' && <BugattiGaugeStatic />}
      {brand === 'muscle' && <MuscleGaugeStatic car={car} />}

      {drivingMode !== 'static' && (
        <div className="gauge-assist-strip" aria-label="Sürüş destek göstergeleri">
          <span ref={absLampRef} className={`assist-lamp ${absEnabled ? 'on' : 'off'}`}>
            ABS
          </span>
          <span className={`assist-lamp ${tcsEnabled ? 'on' : 'off'}`}>TCS</span>
          <span ref={hbLampRef} className="assist-lamp dim">P</span>
          <span className="assist-lamp mode">{transmissionMode === 'manual' ? 'MT' : 'AT'}</span>
          <span ref={shiftLampRef} className="assist-lamp pulse-red" style={{ display: 'none' }}>
            SHIFT
          </span>
        </div>
      )}
    </section>
  );
});
