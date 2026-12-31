export type PaintId = 'siyah' | 'bordo' | 'lacivert' | 'beyaz';

export interface PaintOption {
  id: PaintId;
  name: string;
  oemName: string;
  hex: string;
  metalness: number;
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  swatchBorder: string;
}

export const PAINT_OPTIONS: readonly PaintOption[] = [
  {
    id: 'siyah',
    name: 'Siyah',
    oemName: 'Black Sapphire Metallic',
    hex: '#0d0f14',
    metalness: 0.86,
    roughness: 0.16,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    swatchBorder: 'rgba(255, 255, 255, 0.28)',
  },
  {
    id: 'bordo',
    name: 'Bordo',
    oemName: 'Barbera Red Metallic',
    hex: '#5e1020',
    metalness: 0.78,
    roughness: 0.2,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    swatchBorder: 'rgba(255, 160, 175, 0.35)',
  },
  {
    id: 'lacivert',
    name: 'Lacivert',
    oemName: 'Monaco Blue Metallic',
    hex: '#0b1e47',
    metalness: 0.82,
    roughness: 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    swatchBorder: 'rgba(130, 175, 255, 0.35)',
  },
  {
    id: 'beyaz',
    name: 'Beyaz',
    oemName: 'Alpine White',
    hex: '#edf0f5',
    metalness: 0.16,
    roughness: 0.24,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    swatchBorder: 'rgba(15, 23, 42, 0.25)',
  },
] as const;

export interface AngelEyePreset {
  id: string;
  name: string;
  hex: string;
}

export const ANGEL_EYE_PRESETS: readonly AngelEyePreset[] = [
  { id: 'xenon', name: 'Xenon Beyaz', hex: '#e8f4ff' },
  { id: 'amber', name: 'OEM Kehribar', hex: '#ff9a24' },
  { id: 'yellow', name: 'Motorsport Sarı', hex: '#ffd000' },
  { id: 'red', name: 'Kızıl', hex: '#ff1e3c' },
  { id: 'blue', name: 'Elektrik Mavi', hex: '#1e90ff' },
  { id: 'emerald', name: 'Zümrüt', hex: '#00e676' },
] as const;

export type WheelId = 'style166' | 'style167' | 'forged';

export interface WheelOption {
  id: WheelId;
  name: string;
  finish: string;
  color: string;
  metalness: number;
  roughness: number;
  spokes: number;
}

export const WHEEL_OPTIONS: readonly WheelOption[] = [
  {
    id: 'style166',
    name: 'Style 166',
    finish: 'Parlak Gümüş',
    color: '#c4cbd6',
    metalness: 0.84,
    roughness: 0.25,
    spokes: 10,
  },
  {
    id: 'style167',
    name: 'Style 167',
    finish: 'Füme Metalik',
    color: '#5a6270',
    metalness: 0.82,
    roughness: 0.27,
    spokes: 5,
  },
  {
    id: 'forged',
    name: 'M Forged',
    finish: 'Mat Siyah',
    color: '#1b1e24',
    metalness: 0.58,
    roughness: 0.38,
    spokes: 7,
  },
] as const;

export type SignalMode = 'off' | 'left' | 'right' | 'hazard';

export type CameraViewId =
  | 'hero'
  | 'front'
  | 'engine'
  | 'rear'
  | 'interior'
  | 'wheel'
  | 'side'
  | 'spoiler';

export interface CameraPreset {
  id: CameraViewId;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
}

export const CAMERA_PRESETS: readonly CameraPreset[] = [
  {
    id: 'hero',
    label: 'Bayi Önü',
    position: [5.05, 1.68, 6.25],
    target: [-0.45, 0.42, -0.2],
  },
  {
    id: 'front',
    label: 'Farlar',
    position: [0.48, 0.94, 5.55],
    target: [0.42, 0.66, 1.8],
  },
  {
    id: 'engine',
    label: 'Motor',
    position: [1.55, 2.25, 3.15],
    target: [0.22, 0.72, 1.52],
  },
  {
    id: 'wheel',
    label: 'Jant & Fren',
    position: [3.15, 0.72, 1.65],
    target: [0.78, 0.38, 1.38],
  },
  {
    id: 'side',
    label: 'Yan Profil',
    position: [4.85, 1.05, 1.85],
    target: [0.1, 0.48, 0.1],
  },
  {
    id: 'spoiler',
    label: 'Spoiler / Arka',
    position: [-2.65, 1.48, -4.65],
    target: [0, 0.78, -1.65],
  },
  {
    id: 'rear',
    label: 'Egzoz / Bagaj',
    position: [-2.85, 1.68, -4.35],
    target: [-0.28, 0.82, -1.2],
  },
  {
    id: 'interior',
    label: 'Kabin',
    position: [2.7, 1.65, 0.35],
    target: [0, 0.9, -0.15],
  },
] as const;

export type SeatId = 'none' | 'driver' | 'passenger' | 'rearLeft' | 'rearRight';

export interface SeatPreset {
  id: Exclude<SeatId, 'none'>;
  label: string;
  shortLabel: string;
  eyePosition: [number, number, number];
  lookDirection: [number, number, number];
}

/**
 * Calibrated eye positions inside the 2009 BMW M5 E60 cabin
 * (world coordinates at stock rideHeightMm = 0; dynamically shifts with suspension lowering).
 */
export const SEAT_PRESETS: readonly SeatPreset[] = [
  {
    id: 'driver',
    label: 'Sürücü Koltuğu',
    shortLabel: 'Sürücü',
    eyePosition: [0.39, 1.15, -0.02],
    lookDirection: [0.39, 1.08, 0.18],
  },
  {
    id: 'passenger',
    label: 'Ön Yolcu Koltuğu',
    shortLabel: 'Ön Yolcu',
    eyePosition: [-0.4, 1.15, -0.02],
    lookDirection: [-0.36, 1.09, 0.18],
  },
  {
    id: 'rearLeft',
    label: 'Sol Arka Koltuk',
    shortLabel: 'Sol Arka',
    eyePosition: [0.38, 1.19, -0.78],
    lookDirection: [0.3, 1.12, -0.58],
  },
  {
    id: 'rearRight',
    label: 'Sağ Arka Koltuk',
    shortLabel: 'Sağ Arka',
    eyePosition: [-0.38, 1.19, -0.78],
    lookDirection: [-0.3, 1.12, -0.58],
  },
] as const;

export interface SuspensionPreset {
  id: string;
  label: string;
  mm: number;
}

export const SUSPENSION_PRESETS: readonly SuspensionPreset[] = [
  { id: 'stock', label: 'Stok', mm: 0 },
  { id: 'sport', label: 'Spor', mm: -30 },
  { id: 'low', label: 'Basık', mm: -55 },
  { id: 'slammed', label: 'Dip Basık', mm: -80 },
] as const;

export function getPaintById(id: PaintId): PaintOption {
  return PAINT_OPTIONS.find((p) => p.id === id) ?? PAINT_OPTIONS[0];
}

export function getWheelById(id: WheelId): WheelOption {
  return WHEEL_OPTIONS.find((w) => w.id === id) ?? WHEEL_OPTIONS[0];
}

export function getCameraPreset(id: CameraViewId): CameraPreset {
  return CAMERA_PRESETS.find((c) => c.id === id) ?? CAMERA_PRESETS[0];
}

export function getSeatPreset(id: Exclude<SeatId, 'none'>): SeatPreset {
  return SEAT_PRESETS.find((s) => s.id === id) ?? SEAT_PRESETS[0];
}
