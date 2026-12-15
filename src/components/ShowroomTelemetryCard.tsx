import { memo, useMemo } from 'react';
import type { BmwCarSpec } from '../config/bmwFleet';
import type { CarDrivetrainSpec } from '../config/carDrivetrains';
import type { TunedPerformanceSpec, TuningStageId } from '../config/tuningConfig';
import { getBrandCountryTheme, getShowroomBrandKey } from './BrandEmblems';

export interface VehicleTelemetryRatings {
  classLabel: 'C' | 'B' | 'A' | 'S1' | 'S2' | 'X';
  classColor: string;
  piRating: number;
  bars: {
    topSpeed: { stockPct: number; tunedPct: number; valueText: string };
    accel: { stockPct: number; tunedPct: number; valueText: string };
    power: { stockPct: number; tunedPct: number; valueText: string };
    torque: { stockPct: number; tunedPct: number; valueText: string };
    redline: { stockPct: number; tunedPct: number; valueText: string };
  };
  radarStock: [number, number, number, number, number];
  radarTuned: [number, number, number, number, number];
}

function clamp01(v: number): number {
  return Math.max(0.08, Math.min(1, v));
}

/**
 * Pure Forza/GT-style Performance Index (PI), dual-segment stat bars,
 * and 5-axis radar polygon computation (speed, accel, handling, braking, launch).
 */
export function computeVehicleTelemetryRatings(
  car: BmwCarSpec,
  stockDrivetrain: CarDrivetrainSpec,
  tunedPerf: TunedPerformanceSpec,
  stage: TuningStageId,
): VehicleTelemetryRatings {
  const stockHp = car.horsepower;
  const tunedHp = tunedPerf.horsepower;
  const stockTop = stockDrivetrain.topSpeedKmh;
  const tunedTop = tunedPerf.drivetrain.topSpeedKmh;
  const stockZero = stockDrivetrain.zeroToHundredSec;
  const tunedZero = tunedPerf.drivetrain.zeroToHundredSec;
  const stockTorque = Math.round(stockHp * 1.12);
  const tunedTorque = tunedPerf.torqueNm;

  // Performance Index (PI) 380..999
  const speedScore = Math.min(1, (tunedTop - 150) / 290);
  const accelScore = Math.min(1, Math.max(0, (11.5 - tunedZero) / 9.2));
  const powerScore = Math.min(1, (tunedHp - 80) / 1450);
  const rawPi = Math.round(380 + (speedScore * 0.34 + accelScore * 0.4 + powerScore * 0.26) * 619);
  const piRating = Math.max(380, Math.min(999, rawPi));

  let classLabel: VehicleTelemetryRatings['classLabel'] = 'C';
  let classColor = '#eab308';
  if (piRating >= 960) {
    classLabel = 'X';
    classColor = '#38bdf8';
  } else if (piRating >= 880) {
    classLabel = 'S2';
    classColor = '#a855f7';
  } else if (piRating >= 800) {
    classLabel = 'S1';
    classColor = '#c084fc';
  } else if (piRating >= 700) {
    classLabel = 'A';
    classColor = '#f97316';
  } else if (piRating >= 580) {
    classLabel = 'B';
    classColor = '#22c55e';
  }

  const speedPct = (v: number) => clamp01((v - 130) / 310);
  const accelPct = (v: number) => clamp01((12.0 - v) / 9.8);
  const powerPct = (v: number) => clamp01(Math.sqrt(v / 1600));
  const torquePct = (v: number) => clamp01(Math.sqrt(v / 1700));
  const redlinePct = clamp01((car.redlineRpm - 4500) / 5000);

  const stageBonus = stage === 'stage3' ? 0.14 : stage === 'stage2' ? 0.09 : stage === 'stage1' ? 0.045 : 0;
  const isSuper = car.seriesGroup === 'super_hyper' || car.seriesGroup === 'porsche_911';
  const baseHandling = isSuper ? 0.84 : car.bodyStyle === 'coupe' ? 0.76 : 0.68;
  const baseBraking = isSuper ? 0.86 : 0.72;

  const radarStock: [number, number, number, number, number] = [
    speedPct(stockTop),
    accelPct(stockZero),
    clamp01(baseHandling),
    clamp01(baseBraking),
    clamp01(accelPct(stockZero) * 0.94 + 0.05),
  ];
  const radarTuned: [number, number, number, number, number] = [
    speedPct(tunedTop),
    accelPct(tunedZero),
    clamp01(baseHandling + stageBonus * 0.5),
    clamp01(baseBraking + stageBonus * 0.45),
    clamp01(accelPct(tunedZero) * 0.96 + 0.06),
  ];

  return {
    classLabel,
    classColor,
    piRating,
    bars: {
      topSpeed: {
        stockPct: speedPct(stockTop),
        tunedPct: speedPct(tunedTop),
        valueText: `${tunedTop} KM/H`,
      },
      accel: {
        stockPct: accelPct(stockZero),
        tunedPct: accelPct(tunedZero),
        valueText: `${tunedZero.toFixed(1)} SN`,
      },
      power: {
        stockPct: powerPct(stockHp),
        tunedPct: powerPct(tunedHp),
        valueText: `${tunedHp} HP`,
      },
      torque: {
        stockPct: torquePct(stockTorque),
        tunedPct: torquePct(tunedTorque),
        valueText: `${tunedTorque} NM`,
      },
      redline: {
        stockPct: redlinePct,
        tunedPct: redlinePct,
        valueText: `${car.redlineRpm.toLocaleString('tr-TR')} RPM`,
      },
    },
    radarStock,
    radarTuned,
  };
}

function buildPentagonPoints(values: [number, number, number, number, number], cx: number, cy: number, r: number): string {
  return values
    .map((v, i) => {
      const angle = -Math.PI / 2 + (i * Math.PI * 2) / 5;
      const px = cx + Math.cos(angle) * r * v;
      const py = cy + Math.sin(angle) * r * v;
      return `${px.toFixed(1)},${py.toFixed(1)}`;
    })
    .join(' ');
}

const RADAR_LABELS = ['HIZ', 'İVME', 'TUTUŞ', 'FREN', 'KALKIŞ'] as const;

export const ShowroomTelemetryCard = memo(function ShowroomTelemetryCard({
  car,
  stockDrivetrain,
  tunedPerf,
  stage,
}: {
  car: BmwCarSpec;
  stockDrivetrain: CarDrivetrainSpec;
  tunedPerf: TunedPerformanceSpec;
  stage: TuningStageId;
}) {
  const ratings = useMemo(
    () => computeVehicleTelemetryRatings(car, stockDrivetrain, tunedPerf, stage),
    [car, stockDrivetrain, tunedPerf, stage],
  );
  const brandKey = getShowroomBrandKey(car);
  const countryTheme = getBrandCountryTheme(brandKey);
  const hasStageBoost = stage !== 'stock';

  const statRows = [
    { label: 'SON HIZ:', ...ratings.bars.topSpeed },
    { label: '0-100 KM/H:', ...ratings.bars.accel },
    { label: 'GÜÇ:', ...ratings.bars.power },
    { label: 'TORK:', ...ratings.bars.torque },
    { label: 'KESİCİ:', ...ratings.bars.redline },
  ];

  const cx = 74;
  const cy = 54;
  const radius = 34;

  return (
    <aside className="showroom-spec-card" aria-label="Araç performans telemetri kartı">
      <div className="spec-card-head">
        <div className="spec-card-title-col">
          <h2 className="spec-card-name">{car.shortLabel}</h2>
          <span className="spec-card-year">({car.year}) · {car.engineLabel}</span>
        </div>
        <div className="spec-card-badge" title={`${countryTheme.countryLabel} (${countryTheme.countryCode})`}>
          <span className="m-tri-stripes" aria-hidden="true">
            <i style={{ background: countryTheme.stripes[0] }} />
            <i style={{ background: countryTheme.stripes[1] }} />
            <i style={{ background: countryTheme.stripes[2] }} />
          </span>
          <span>{car.chassisCode}</span>
        </div>
      </div>

      <div className="spec-card-class-bar">
        <span>
          SINIF: <strong style={{ color: ratings.classColor }}>{ratings.classLabel}</strong>
          <span className="spec-card-pipe">|</span>
          PUAN: <strong>{ratings.piRating}</strong>
        </span>
        {hasStageBoost && <span className="spec-stage-chip">{tunedPerf.stageTag}</span>}
      </div>

      <div className="spec-bars-list">
        {statRows.map((row) => {
          const baseW = Math.min(100, Math.round(row.stockPct * 100));
          const deltaW = Math.max(0, Math.min(100 - baseW, Math.round((row.tunedPct - row.stockPct) * 100)));
          return (
            <div key={row.label} className="spec-bar-row">
              <div className="spec-bar-meta">
                <span className="spec-bar-label">{row.label}</span>
                <span className="spec-bar-val">{row.valueText}</span>
              </div>
              <div className="spec-bar-track">
                <div className="spec-bar-fill-stock" style={{ width: `${baseW}%` }} />
                {deltaW > 0 && (
                  <div
                    className="spec-bar-fill-boost"
                    style={{ left: `${baseW}%`, width: `${deltaW}%` }}
                  />
                )}
              </div>
            </div>
          );
        })}
        <div className="spec-drivetrain-row">
          <span className="spec-bar-label">ŞANZIMAN:</span>
          <span className="spec-bar-val">{tunedPerf.drivetrain.transmissionLabel}</span>
        </div>
      </div>

      {/* 5-Axis Pentagon Spider Telemetry Radar */}
      <div className="spec-radar-wrap" aria-hidden="true">
        <svg viewBox="0 0 148 108" className="spec-radar-svg">
          {[0.35, 0.68, 1].map((ring) => (
            <polygon
              key={ring}
              points={buildPentagonPoints([ring, ring, ring, ring, ring], cx, cy, radius)}
              fill="none"
              stroke="rgba(255,255,255,0.12)"
              strokeWidth="0.9"
            />
          ))}
          {[0, 1, 2, 3, 4].map((idx) => {
            const a = -Math.PI / 2 + (idx * Math.PI * 2) / 5;
            return (
              <line
                key={idx}
                x1={cx}
                y1={cy}
                x2={(cx + Math.cos(a) * radius).toFixed(1)}
                y2={(cy + Math.sin(a) * radius).toFixed(1)}
                stroke="rgba(255,255,255,0.1)"
                strokeWidth="0.8"
              />
            );
          })}
          {hasStageBoost && (
            <polygon
              points={buildPentagonPoints(ratings.radarTuned, cx, cy, radius)}
              fill="rgba(230, 57, 70, 0.24)"
              stroke="#e63946"
              strokeWidth="1.4"
            />
          )}
          <polygon
            points={buildPentagonPoints(ratings.radarStock, cx, cy, radius)}
            fill="rgba(46, 196, 241, 0.26)"
            stroke="#2ec4f1"
            strokeWidth="1.4"
          />
          {RADAR_LABELS.map((lbl, idx) => {
            const a = -Math.PI / 2 + (idx * Math.PI * 2) / 5;
            const lx = cx + Math.cos(a) * (radius + 14);
            const ly = cy + Math.sin(a) * (radius + 11) + 2.5;
            return (
              <text
                key={lbl}
                x={lx.toFixed(1)}
                y={ly.toFixed(1)}
                textAnchor="middle"
                fill="rgba(182, 194, 214, 0.85)"
                fontSize="6.8"
                fontWeight="600"
                fontFamily="var(--font-display)"
                letterSpacing="0.06em"
              >
                {lbl}
              </text>
            );
          })}
        </svg>
      </div>
    </aside>
  );
});
