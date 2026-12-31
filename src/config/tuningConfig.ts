import type { BmwCarSpec } from './bmwFleet';
import type { CarDrivetrainSpec } from './carDrivetrains';
import type { PaintOption } from './e60Config';

export type TuningStageId = 'stock' | 'stage1' | 'stage2' | 'stage3';
export type PaintFinishId = 'gloss' | 'satin' | 'matte' | 'chrome';
export type WindowTintId = 'clear' | 'medium' | 'dark' | 'limo';
export type TurboIntakeId = 'stock' | 'cold_air' | 'twin_scroll' | 'big_turbo';
export type SuspensionStiffnessId = 'comfort' | 'sport' | 'track';
export type GearRatioPresetId = 'short' | 'balanced' | 'tall';
export type SpoilerId = 'none' | 'lip' | 'ducktail' | 'gt_wing';
export type WheelSizeInch = 18 | 19 | 20 | 21;

export const TURBO_INTAKE_OPTIONS: readonly {
  id: TurboIntakeId;
  label: string;
  hpBonusMult: number;
  responseBonus: number;
  addsBov: boolean;
  description: string;
}[] = [
  { id: 'stock', label: 'Stok Emme', hpBonusMult: 1.0, responseBonus: 0, addsBov: false, description: 'Fabrika hava filtresi & turbo' },
  { id: 'cold_air', label: 'Karbon CAI', hpBonusMult: 1.04, responseBonus: 0.05, addsBov: false, description: 'Soğuk hava emiş (+%4 güç & keskin ses)' },
  { id: 'twin_scroll', label: 'Twin-Scroll', hpBonusMult: 1.1, responseBonus: 0.1, addsBov: true, description: 'Hızlı spool + belirgin BOV çuff sesi' },
  { id: 'big_turbo', label: 'Hybrid Big Turbo', hpBonusMult: 1.18, responseBonus: 0.15, addsBov: true, description: 'Üst devir yüksek basınç (+%18 güç)' },
];

export const SUSPENSION_STIFFNESS_OPTIONS: readonly {
  id: SuspensionStiffnessId;
  label: string;
  stiffnessMult: number;
}[] = [
  { id: 'comfort', label: 'Konfor', stiffnessMult: 0.82 },
  { id: 'sport', label: 'Spor', stiffnessMult: 1.08 },
  { id: 'track', label: 'Pist (Sert)', stiffnessMult: 1.42 },
];

export const GEAR_RATIO_OPTIONS: readonly {
  id: GearRatioPresetId;
  label: string;
  ratioScale: number;
  accelScale: number;
}[] = [
  { id: 'short', label: 'Kısa (Tırmanış)', ratioScale: 0.9, accelScale: 1.12 },
  { id: 'balanced', label: 'Dengeli', ratioScale: 1.0, accelScale: 1.0 },
  { id: 'tall', label: 'Uzun (Otoyol)', ratioScale: 1.1, accelScale: 0.92 },
];

export const SPOILER_OPTIONS: readonly {
  id: SpoilerId;
  label: string;
  description: string;
}[] = [
  { id: 'none', label: 'Yok (Stok)', description: 'Fabrika orijinal arka gövde' },
  { id: 'lip', label: 'İnce Lip Spoiler', description: 'Bagaj kenarına yapışık karbon M-Performance lip' },
  { id: 'ducktail', label: 'Ducktail Spoiler', description: 'Yukarı kıvrımlı gövde rengi bütünleşik tasarım' },
  { id: 'gt_wing', label: 'Karbon GT Kanat', description: 'Çift CNC ayaklı aerodinamik karbon kanat & yan kanatçıklar' },
];

export const WHEEL_SIZE_OPTIONS: readonly { inch: WheelSizeInch; label: string; scale: number }[] = [
  { inch: 18, label: '18"', scale: 0.96 },
  { inch: 19, label: '19"', scale: 1.0 },
  { inch: 20, label: '20"', scale: 1.045 },
  { inch: 21, label: '21"', scale: 1.085 },
];

export function getSuspensionStiffnessMult(id: SuspensionStiffnessId): number {
  return SUSPENSION_STIFFNESS_OPTIONS.find((s) => s.id === id)?.stiffnessMult ?? 1.0;
}

export function getWheelSizeScale(inch: WheelSizeInch): number {
  return WHEEL_SIZE_OPTIONS.find((w) => w.inch === inch)?.scale ?? 1.0;
}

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
    description: 'Big Turbo / Built Motor · Maksimum basınç & BOV',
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
  /** Multiplier relative to factory stock horsepower (1.0 stock .. 1.42–3.2 stage 3) */
  powerGainRatio: number;
  /** Throttle response & mid-range torque punch multiplier felt directly in driving physics */
  throttleResponseMult: number;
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

export interface TuningModifierOptions {
  turboIntake?: TurboIntakeId;
  gearRatioPreset?: GearRatioPresetId;
}

/**
 * Computes realistic factory-grounded tuned HP, Torque, Top Speed, Gear Ratios & 0-100 km/h
 * across Stock / Stage 1 / Stage 2 / Stage 3 + Turbo/Intake + Final Drive Ratio presets.
 */
export function computeTunedPerformance(
  car: BmwCarSpec,
  base: CarDrivetrainSpec,
  stage: TuningStageId,
  opts?: TuningModifierOptions,
): TunedPerformanceSpec {
  const factoryTurbo = isFactoryTurboLayout(car.engineLayout);
  const intakeSpec =
    TURBO_INTAKE_OPTIONS.find((o) => o.id === (opts?.turboIntake ?? 'stock')) ??
    TURBO_INTAKE_OPTIONS[0];
  const gearSpec =
    GEAR_RATIO_OPTIONS.find((o) => o.id === (opts?.gearRatioPreset ?? 'balanced')) ??
    GEAR_RATIO_OPTIONS[1];
  const baseTorqueNm =
    car.id === 'clio-13tce'
      ? 240
      : Math.round((car.horsepower * 7127) / Math.max(4200, car.redlineRpm * 0.72));

  if (stage === 'stock' && intakeSpec.id === 'stock' && gearSpec.id === 'balanced') {
    return {
      stage,
      horsepower: car.horsepower,
      torqueNm: baseTorqueNm,
      powerGainRatio: 1.0,
      throttleResponseMult: 1.0,
      drivetrain: base,
      hasTurboBov: factoryTurbo,
      popMultiplier: 1.0,
      stageTag: 'STOK',
    };
  }

  // Dedicated custom build curves: Clio V 1.3 TCe (130 -> 180 -> 220 -> 300 HP!) & Tofaş Doğan SLX 1.6 Turbo Swap!
  const isClio = car.id === 'clio-13tce';
  const isTofas = car.id === 'tofas-sahin';
  let hpMult = 1.0;
  let vmaxBonus = 0;
  let accelScale = 1.0;
  let explicitHp: number | null = null;
  let explicitTorque: number | null = null;

  if (stage !== 'stock') {
    if (isClio) {
      explicitHp = stage === 'stage1' ? 180 : stage === 'stage2' ? 220 : 300;
      explicitTorque = stage === 'stage1' ? 305 : stage === 'stage2' ? 360 : 435;
      hpMult = explicitHp / car.horsepower;
      vmaxBonus = stage === 'stage1' ? 24 : stage === 'stage2' ? 44 : 74;
      accelScale = stage === 'stage1' ? 0.81 : stage === 'stage2' ? 0.69 : 0.54;
    } else if (isTofas) {
      hpMult = stage === 'stage1' ? 1.24 : stage === 'stage2' ? 1.95 : 3.2;
      vmaxBonus = stage === 'stage1' ? 15 : stage === 'stage2' ? 40 : 75;
      accelScale = stage === 'stage1' ? 0.86 : stage === 'stage2' ? 0.64 : 0.45;
    } else if (factoryTurbo) {
      hpMult = stage === 'stage1' ? 1.18 : stage === 'stage2' ? 1.36 : 1.68;
      vmaxBonus = stage === 'stage1' ? 16 : stage === 'stage2' ? 30 : 48;
      accelScale = stage === 'stage1' ? 0.91 : stage === 'stage2' ? 0.82 : 0.72;
    } else {
      hpMult = stage === 'stage1' ? 1.08 : stage === 'stage2' ? 1.18 : 1.42;
      vmaxBonus = stage === 'stage1' ? 10 : stage === 'stage2' ? 20 : 38;
      accelScale = stage === 'stage1' ? 0.94 : stage === 'stage2' ? 0.87 : 0.77;
    }
  }

  const horsepower = Math.round((explicitHp ?? car.horsepower * hpMult) * intakeSpec.hpBonusMult);
  const totalHpRatio = horsepower / Math.max(1, car.horsepower);
  const torqueNm = Math.round(
    (explicitTorque ?? baseTorqueNm * (1 + (hpMult - 1) * 1.08)) *
      (1 + (intakeSpec.hpBonusMult - 1) * 0.95),
  );
  const vmaxCap = Math.max(495, Math.round(base.topSpeedKmh * 1.25));
  const topSpeedKmh = Math.min(
    vmaxCap,
    Math.round((base.topSpeedKmh + vmaxBonus + (intakeSpec.hpBonusMult - 1) * 55) * gearSpec.ratioScale),
  );
  const speedRatio = topSpeedKmh / Math.max(120, base.topSpeedKmh);
  const gearTopSpeeds = base.gearTopSpeeds.map((spd, idx) => {
    const frac = (idx + 1) / base.gearTopSpeeds.length;
    const stretch = 1 + (speedRatio - 1) * (0.45 + 0.62 * frac);
    return Math.max(38, Math.round(spd * stretch));
  });
  if (gearTopSpeeds[gearTopSpeeds.length - 1] < topSpeedKmh + 4) {
    gearTopSpeeds[gearTopSpeeds.length - 1] = topSpeedKmh + 6;
  }

  const zeroToHundredSec = Number(
    Math.max(
      1.7,
      (base.zeroToHundredSec * accelScale) /
        (Math.pow(intakeSpec.hpBonusMult, 0.55) * Math.pow(gearSpec.accelScale, 0.7)),
    ).toFixed(1),
  );
  const meta = TUNING_STAGES.find((s) => s.id === stage) ?? TUNING_STAGES[0];
  const powerGainRatio = Number(totalHpRatio.toFixed(3));
  const stageResp = stage === 'stage3' ? 1.24 : stage === 'stage2' ? 1.14 : stage === 'stage1' ? 1.07 : 1.0;
  const throttleResponseMult = Number(
    ((stageResp + intakeSpec.responseBonus) * gearSpec.accelScale).toFixed(3),
  );

  return {
    stage,
    horsepower,
    torqueNm,
    powerGainRatio,
    throttleResponseMult,
    drivetrain: {
      transmissionLabel: base.transmissionLabel,
      driveLayout: base.driveLayout,
      gearTopSpeeds,
      topSpeedKmh,
      zeroToHundredSec,
    },
    hasTurboBov: factoryTurbo || stage === 'stage2' || stage === 'stage3' || intakeSpec.addsBov,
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
      // Keep clearcoat >= 0.01 so Three.js NEVER drops #define USE_CLEARCOAT & recompiles shaders mid-drive!
      return { hex, metalness: 0.18, roughness: 0.82, clearcoat: 0.02, clearcoatRoughness: 0.95 };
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
