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
    color: '#c9cfd8',
    metalness: 0.9,
    roughness: 0.18,
    spokes: 10,
  },
  {
    id: 'style167',
    name: 'Style 167',
    finish: 'Füme Metalik',
    color: '#5a6270',
    metalness: 0.88,
    roughness: 0.22,
    spokes: 5,
  },
  {
    id: 'forged',
    name: 'M Forged',
    finish: 'Mat Siyah',
    color: '#1b1e24',
    metalness: 0.65,
    roughness: 0.36,
    spokes: 7,
  },
] as const;

export type SignalMode = 'off' | 'left' | 'right' | 'hazard';

export type CameraViewId = 'hero' | 'front' | 'engine' | 'rear' | 'interior';

export interface CameraPreset {
  id: CameraViewId;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
}

export const CAMERA_PRESETS: readonly CameraPreset[] = [
  {
    id: 'hero',
    label: 'Stüdyo',
    position: [4.6, 1.85, 4.8],
    target: [0, 0.7, 0.1],
  },
  {
    id: 'front',
    label: 'Farlar',
    position: [0.48, 0.94, 5.55],
    target: [0.42, 0.66, 1.8],
  },
  {
    id: 'engine',
    label: 'V10 Motor',
    position: [1.85, 2.35, 3.35],
    target: [0, 0.88, 1.35],
  },
  {
    id: 'rear',
    label: 'Egzoz',
    position: [-3.9, 1.5, -4.6],
    target: [0, 0.68, -0.3],
  },
  {
    id: 'interior',
    label: 'Kabin',
    position: [2.7, 1.75, 0.45],
    target: [0, 0.9, -0.15],
  },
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
