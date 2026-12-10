import type { BmwCarSpec } from './bmwFleet';
import type { CarDrivetrainSpec } from './carDrivetrains';
import type { PaintOption } from './e60Config';

export type TuningStageId = 'stock' | 'stage1' | 'stage2' | 'stage3';
export type PaintFinishId = 'gloss' | 'satin' | 'matte' | 'chrome';
export type WindowTintId = 'clear' | 'medium' | 'dark' | 'limo';

export interface TuningStageMeta {
  id: TuningStageId;
  label: string;
  shortLabel: string;
  description: string;
  popMultiplier: number;
}

export const TUNING_STAGES: readonly TuningStageMeta[] = [
  {
    id: 'stock',
    label: 'Stok',
    shortLabel: 'STOK',
    description: 'Fabrika yazılımı ve orijinal basınç',
    popMultiplier: 1.0,
  },
  {
    id: 'stage1',
    label: 'Stage 1',
    shortLabel: 'STG 1',
    description: 'ECU Chip Tuning · +14–18% güç & keskin gaz tepkisi',
    popMultiplier: 1.3,
  },
  {
    id: 'stage2',
    label: 'Stage 2',
    shortLabel: 'STG 2',
    description: 'Downpipe + Intercooler + Pops & Bangs haritası',
    popMultiplier: 1.75,
  },
  {
    id: 'stage3',
    label: 'Stage 3',
    shortLabel: 'STG 3',
    description: 'Big Turbo / Built Motor · Maksimum basınç, mavi alev & BOV',
    popMultiplier: 2.35,
  },
];

export const PAINT_FINISH_OPTIONS: readonly { id: PaintFinishId; label: string }[] = [
  { id: 'gloss', label: 'Parlak' },
  { id: 'satin', label: 'Saten' },
  { id: 'matte', label: 'Mat' },
  { id: 'chrome', label: 'Krom' },
];

export const WINDOW_TINT_OPTIONS: readonly {
  id: WindowTintId;
  label: string;
  opacity: number;
  color: string;
}[] = [
  { id: 'clear', label: 'Açık', opacity: 0.24, color: '#142030' },
  { id: 'medium', label: 'Orta', opacity: 0.44, color: '#0d141e' },
  { id: 'dark', label: 'Koyu', opacity: 0.68, color: '#080c12' },
  { id: 'limo', label: 'Zifiri', opacity: 0.9, color: '#040609' },
];

export interface TunedPerformanceSpec {
  stage: TuningStageId;
  horsepower: number;
  torqueNm: number;
  drivetrain: CarDrivetrainSpec;
  hasTurboBov: boolean;
  popMultiplier: number;
  stageTag: string;
}

export function isFactoryTurboLayout(layout: BmwCarSpec['engineLayout']): boolean {
  return (
    layout === 'i4_t' ||
    layout === 'i6_tt' ||
    layout === 'v6_tt' ||
    layout === 'v8_tt' ||
    layout === 'rotary' ||
    layout === 'w16'
  );
}

/**
 * Computes realistic factory-grounded tuned HP, Torque, Top Speed, Gear Ratios & 0-100 km/h
 * across Stock / Stage 1 / Stage 2 / Stage 3 for all 47 cars (including Tofaş Turbo Swap!).
 */
export function computeTunedPerformance(
  car: BmwCarSpec,
  base: CarDrivetrainSpec,
  stage: TuningStageId,
): TunedPerformanceSpec {
  const factoryTurbo = isFactoryTurboLayout(car.engineLayout);
  const baseTorqueNm =
    car.id === 'clio-13tce'
      ? 240
      : Math.round((car.horsepower * 7127) / Math.max(4200, car.redlineRpm * 0.72));

  if (stage === 'stock') {
    return {
      stage,
      horsepower: car.horsepower,
      torqueNm: baseTorqueNm,
      drivetrain: base,
      hasTurboBov: factoryTurbo,
      popMultiplier: 1.0,
      stageTag: 'STOK',
    };
  }

  // Dedicated custom build curves: Clio V 1.3 TCe (130 -> 180 -> 220 -> 300 HP!) & Tofaş Doğan SLX 1.6 Turbo Swap!
  const isClio = car.id === 'clio-13tce';
  const isTofas = car.id === 'tofas-sahin';
  let hpMult: number;
  let vmaxBonus: number;
  let accelScale: number;
  let explicitHp: number | null = null;
  let explicitTorque: number | null = null;

  if (isClio) {
    explicitHp = stage === 'stage1' ? 180 : stage === 'stage2' ? 220 : 300;
    explicitTorque = stage === 'stage1' ? 305 : stage === 'stage2' ? 360 : 435;
    hpMult = explicitHp / car.horsepower;
    vmaxBonus = stage === 'stage1' ? 24 : stage === 'stage2' ? 44 : 74; // 200 -> 224 -> 244 -> 274 km/h!
    accelScale = stage === 'stage1' ? 0.81 : stage === 'stage2' ? 0.69 : 0.54; // 9.0s -> 7.3s -> 6.2s -> 4.9s!
  } else if (isTofas) {
    hpMult = stage === 'stage1' ? 1.24 : stage === 'stage2' ? 1.95 : 3.2; // 83 -> 103 -> 162 -> 266 HP Turbo!
    vmaxBonus = stage === 'stage1' ? 15 : stage === 'stage2' ? 40 : 75; // 165 -> 180 -> 205 -> 240 km/h!
    accelScale = stage === 'stage1' ? 0.86 : stage === 'stage2' ? 0.64 : 0.45;
  } else if (factoryTurbo) {
    hpMult = stage === 'stage1' ? 1.18 : stage === 'stage2' ? 1.36 : 1.68;
    vmaxBonus = stage === 'stage1' ? 16 : stage === 'stage2' ? 30 : 48;
    accelScale = stage === 'stage1' ? 0.91 : stage === 'stage2' ? 0.82 : 0.72;
  } else {
    // Naturally Aspirated (V10, V12, Flat-6, NA V8, NA I6) — Stage 3 adds Supercharger / Twin-Turbo kit!
    hpMult = stage === 'stage1' ? 1.08 : stage === 'stage2' ? 1.18 : 1.42;
    vmaxBonus = stage === 'stage1' ? 10 : stage === 'stage2' ? 20 : 38;
    accelScale = stage === 'stage1' ? 0.94 : stage === 'stage2' ? 0.87 : 0.77;
  }

  const horsepower = explicitHp ?? Math.round(car.horsepower * hpMult);
  const torqueNm = explicitTorque ?? Math.round(baseTorqueNm * (1 + (hpMult - 1) * 1.08));
  const topSpeedKmh = Math.min(495, Math.round(base.topSpeedKmh + vmaxBonus));
  const speedRatio = topSpeedKmh / Math.max(120, base.topSpeedKmh);
  const gearTopSpeeds = base.gearTopSpeeds.map((spd, idx) => {
    // Stretch upper gears progressively so top gear reaches the new Stage Vmax smoothly
    const frac = (idx + 1) / base.gearTopSpeeds.length;
    const stretch = 1 + (speedRatio - 1) * (0.45 + 0.62 * frac);
    return Math.round(spd * stretch);
  });
  // Guarantee top gear covers tuned topSpeedKmh
  if (gearTopSpeeds[gearTopSpeeds.length - 1] < topSpeedKmh + 4) {
    gearTopSpeeds[gearTopSpeeds.length - 1] = topSpeedKmh + 6;
  }

  const zeroToHundredSec = Number(Math.max(1.8, base.zeroToHundredSec * accelScale).toFixed(1));
  const meta = TUNING_STAGES.find((s) => s.id === stage) ?? TUNING_STAGES[0];

  return {
    stage,
    horsepower,
    torqueNm,
    drivetrain: {
      transmissionLabel: base.transmissionLabel,
      gearTopSpeeds,
      topSpeedKmh,
      zeroToHundredSec,
    },
    // Stage 2+ adds audible blow-off valve / forced-induction flutter even on NA builds!
    hasTurboBov: factoryTurbo || stage === 'stage2' || stage === 'stage3',
    popMultiplier: meta.popMultiplier,
    stageTag: meta.shortLabel,
  };
}

/**
 * Applies Paint Finish (Parlak / Saten / Mat / Krom) & optional free-pick hex color
 * on top of a car's OEM paint option.
 */
export function resolvePaintMaterialParams(
  base: PaintOption,
  finish: PaintFinishId,
  customHex: string | null,
): {
  hex: string;
  metalness: number;
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
} {
  const hex = customHex || base.hex;
  switch (finish) {
    case 'matte':
      return { hex, metalness: 0.28, roughness: 0.64, clearcoat: 0.06, clearcoatRoughness: 0.72 };
    case 'satin':
      return { hex, metalness: 0.62, roughness: 0.36, clearcoat: 0.35, clearcoatRoughness: 0.38 };
    case 'chrome':
      return { hex, metalness: 0.98, roughness: 0.05, clearcoat: 1.0, clearcoatRoughness: 0.03 };
    case 'gloss':
    default:
      return {
        hex,
        metalness: customHex ? 0.8 : base.metalness,
        roughness: customHex ? 0.16 : base.roughness,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
      };
  }
}

export function getWindowTintSpec(tint: WindowTintId) {
  return WINDOW_TINT_OPTIONS.find((t) => t.id === tint) ?? WINDOW_TINT_OPTIONS[1];
}
