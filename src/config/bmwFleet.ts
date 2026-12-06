import { PAINT_OPTIONS, type PaintId, type PaintOption } from './e60Config';

export type BmwCarId =
  | 'e30-m3'
  | 'e36-m3'
  | 'e46-m3'
  | 'e92-m3'
  | 'f80-m3'
  | 'g80-m3'
  | 'e39-m5'
  | 'e60-m5'
  | 'f10-m5'
  | 'f90-m5';

export type BmwSeriesGroup = '3_4' | '5';
export type BodyStyle = 'coupe' | 'sedan';
export type EngineLayout = 'i4' | 'i6' | 'i6_tt' | 'v8_na' | 'v8_tt' | 'v10';
export type HeadlightStyle =
  | 'quad_round'
  | 'e36_box'
  | 'angel_round'
  | 'angel_lci'
  | 'hex_drl'
  | 'l_drl';
export type GrilleStyle = 'classic_narrow' | 'classic_wide' | 'modern_wide' | 'g80_vertical';
export type RearWingStyle = 'dtm_tall' | 'gt_mid' | 'lip' | 'ducktail';
export type ExhaustStyle = 'twin_left' | 'quad_m';

export interface BmwCarSpec {
  id: BmwCarId;
  seriesGroup: BmwSeriesGroup;
  chassisCode: string;
  shortLabel: string;
  fullName: string;
  year: number;
  bodyStyle: BodyStyle;
  engineCode: string;
  engineLabel: string;
  engineLayout: EngineLayout;
  horsepower: number;
  redlineRpm: number;
  lengthMeters: number;
  proportions: {
    scaleX: number;
    scaleY: number;
    scaleZ: number;
  };
  headlightStyle: HeadlightStyle;
  grilleStyle: GrilleStyle;
  rearWingStyle: RearWingStyle;
  exhaustStyle: ExhaustStyle;
  hoodPowerdome: boolean;
  carbonRoof: boolean;
  fenderFlareBoost: number;
  /** Candidate GLB filenames inside public/models/ auto-loaded when present */
  modelCandidates: readonly { url: string; name: string }[];
  /** Custom 4-color OEM factory palette mapped to the 4 paint slots */
  paints: readonly PaintOption[];
  /** Suggested default Angel Eyes / DRL tint */
  defaultDrlHex: string;
}

function makePalette(
  siyah: { oemName: string; hex: string },
  bordo: { name?: string; oemName: string; hex: string },
  lacivert: { name?: string; oemName: string; hex: string },
  beyaz: { oemName: string; hex: string },
): readonly PaintOption[] {
  return [
    {
      id: 'siyah',
      name: 'Siyah',
      oemName: siyah.oemName,
      hex: siyah.hex,
      metalness: 0.86,
      roughness: 0.16,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      swatchBorder: 'rgba(255, 255, 255, 0.28)',
    },
    {
      id: 'bordo',
      name: bordo.name ?? 'Kırmızı',
      oemName: bordo.oemName,
      hex: bordo.hex,
      metalness: 0.72,
      roughness: 0.2,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      swatchBorder: 'rgba(255, 160, 175, 0.38)',
    },
    {
      id: 'lacivert',
      name: lacivert.name ?? 'Mavi',
      oemName: lacivert.oemName,
      hex: lacivert.hex,
      metalness: 0.8,
      roughness: 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      swatchBorder: 'rgba(130, 175, 255, 0.38)',
    },
    {
      id: 'beyaz',
      name: 'Beyaz',
      oemName: beyaz.oemName,
      hex: beyaz.hex,
      metalness: 0.16,
      roughness: 0.24,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      swatchBorder: 'rgba(15, 23, 42, 0.25)',
    },
  ];
}

export const BMW_FLEET: readonly BmwCarSpec[] = [
  // ==================== 3 / 4 SERİSİ M EFSANELERİ ====================
  {
    id: 'e30-m3',
    seriesGroup: '3_4',
    chassisCode: 'E30',
    shortLabel: 'E30 M3',
    fullName: 'BMW E30 M3',
    year: 1988,
    bodyStyle: 'coupe',
    engineCode: 'S14B23',
    engineLabel: 'S14 2.3L I4',
    engineLayout: 'i4',
    horsepower: 200,
    redlineRpm: 7250,
    lengthMeters: 4.35,
    proportions: { scaleX: 0.92, scaleY: 0.96, scaleZ: 0.9 },
    headlightStyle: 'quad_round',
    grilleStyle: 'classic_narrow',
    rearWingStyle: 'dtm_tall',
    exhaustStyle: 'twin_left',
    hoodPowerdome: false,
    carbonRoof: false,
    fenderFlareBoost: 0.055,
    modelCandidates: [
      { url: './models/1991_bmw_m3_e30.glb', name: '1991_bmw_m3_e30.glb' },
      { url: './models/e30_m3.glb', name: 'e30_m3.glb' },
    ],
    paints: makePalette(
      { oemName: 'Diamantschwarz Metallic', hex: '#101218' },
      { name: 'Kırmızı', oemName: 'Hennarot', hex: '#b31f1b' },
      { name: 'Lacivert', oemName: 'Macao Blue Metallic', hex: '#13244a' },
      { oemName: 'Alpinweiss II', hex: '#eceff3' },
    ),
    defaultDrlHex: '#ffcf86',
  },
  {
    id: 'e36-m3',
    seriesGroup: '3_4',
    chassisCode: 'E36',
    shortLabel: 'E36 M3',
    fullName: 'BMW E36 M3',
    year: 1996,
    bodyStyle: 'coupe',
    engineCode: 'S50B32',
    engineLabel: 'S50 3.2L I6',
    engineLayout: 'i6',
    horsepower: 321,
    redlineRpm: 7600,
    lengthMeters: 4.43,
    proportions: { scaleX: 0.93, scaleY: 0.94, scaleZ: 0.92 },
    headlightStyle: 'e36_box',
    grilleStyle: 'classic_narrow',
    rearWingStyle: 'gt_mid',
    exhaustStyle: 'twin_left',
    hoodPowerdome: false,
    carbonRoof: false,
    fenderFlareBoost: 0.025,
    modelCandidates: [
      { url: './models/1997_bmw_m3_e36.glb', name: '1997_bmw_m3_e36.glb' },
      { url: './models/e36_m3.glb', name: 'e36_m3.glb' },
    ],
    paints: makePalette(
      { oemName: 'Cosmos Black Metallic', hex: '#0f1219' },
      { name: 'Bordo', oemName: 'Calypso Red Metallic', hex: '#6e1624' },
      { name: 'Mavi', oemName: 'Estoril Blue Metallic', hex: '#1a5cb8' },
      { oemName: 'Alpine White III', hex: '#eef1f6' },
    ),
    defaultDrlHex: '#ffdfaa',
  },
  {
    id: 'e46-m3',
    seriesGroup: '3_4',
    chassisCode: 'E46',
    shortLabel: 'E46 M3',
    fullName: 'BMW E46 M3',
    year: 2004,
    bodyStyle: 'coupe',
    engineCode: 'S54B32',
    engineLabel: 'S54 3.2L I6',
    engineLayout: 'i6',
    horsepower: 343,
    redlineRpm: 8000,
    lengthMeters: 4.49,
    proportions: { scaleX: 0.96, scaleY: 0.94, scaleZ: 0.93 },
    headlightStyle: 'angel_round',
    grilleStyle: 'classic_wide',
    rearWingStyle: 'lip',
    exhaustStyle: 'quad_m',
    hoodPowerdome: true,
    carbonRoof: false,
    fenderFlareBoost: 0.045,
    modelCandidates: [
      { url: './models/2005_bmw_m3_e46_coupe.glb', name: '2005_bmw_m3_e46_coupe.glb' },
      { url: './models/e46_m3.glb', name: 'e46_m3.glb' },
    ],
    paints: makePalette(
      { oemName: 'Carbon Black Metallic', hex: '#0d1220' },
      { name: 'Kırmızı', oemName: 'Imola Red II', hex: '#9e131e' },
      { name: 'Mavi', oemName: 'Laguna Seca Blue', hex: '#1477a8' },
      { oemName: 'Alpine White', hex: '#edf0f5' },
    ),
    defaultDrlHex: '#ff9a24',
  },
  {
    id: 'e92-m3',
    seriesGroup: '3_4',
    chassisCode: 'E92',
    shortLabel: 'E92 M3',
    fullName: 'BMW E92 M3',
    year: 2011,
    bodyStyle: 'coupe',
    engineCode: 'S65B40',
    engineLabel: 'S65 4.0L V8',
    engineLayout: 'v8_na',
    horsepower: 420,
    redlineRpm: 8400,
    lengthMeters: 4.61,
    proportions: { scaleX: 0.97, scaleY: 0.94, scaleZ: 0.95 },
    headlightStyle: 'angel_lci',
    grilleStyle: 'classic_wide',
    rearWingStyle: 'lip',
    exhaustStyle: 'quad_m',
    hoodPowerdome: true,
    carbonRoof: true,
    fenderFlareBoost: 0.045,
    modelCandidates: [
      { url: './models/2008_bmw_m3_e92.glb', name: '2008_bmw_m3_e92.glb' },
      { url: './models/e92_m3.glb', name: 'e92_m3.glb' },
    ],
    paints: makePalette(
      { oemName: 'Jerez Black Metallic', hex: '#0d1018' },
      { name: 'Kırmızı', oemName: 'Melbourne Red Metallic', hex: '#96121d' },
      { name: 'Mavi', oemName: 'Le Mans Blue Metallic', hex: '#103c85' },
      { oemName: 'Mineral White Metallic', hex: '#eef2f7' },
    ),
    defaultDrlHex: '#e8f4ff',
  },
  {
    id: 'f80-m3',
    seriesGroup: '3_4',
    chassisCode: 'F80',
    shortLabel: 'F80 M3',
    fullName: 'BMW F80 M3 Competition',
    year: 2016,
    bodyStyle: 'sedan',
    engineCode: 'S55B30',
    engineLabel: 'S55 3.0L TT I6',
    engineLayout: 'i6_tt',
    horsepower: 450,
    redlineRpm: 7600,
    lengthMeters: 4.67,
    proportions: { scaleX: 1.0, scaleY: 0.96, scaleZ: 0.97 },
    headlightStyle: 'hex_drl',
    grilleStyle: 'modern_wide',
    rearWingStyle: 'lip',
    exhaustStyle: 'quad_m',
    hoodPowerdome: true,
    carbonRoof: true,
    fenderFlareBoost: 0.052,
    modelCandidates: [
      { url: './models/2015_bmw_m3_f80.glb', name: '2015_bmw_m3_f80.glb' },
      { url: './models/f80_m3.glb', name: 'f80_m3.glb' },
    ],
    paints: makePalette(
      { oemName: 'Black Sapphire Metallic', hex: '#0d0f14' },
      { name: 'Turuncu', oemName: 'Sakhir Orange Metallic', hex: '#a62614' },
      { name: 'Mavi', oemName: 'Yas Marina Blue', hex: '#2889cc' },
      { oemName: 'Alpine White', hex: '#eff2f7' },
    ),
    defaultDrlHex: '#f0f7ff',
  },
  {
    id: 'g80-m3',
    seriesGroup: '3_4',
    chassisCode: 'G80',
    shortLabel: 'G80 M3',
    fullName: 'BMW G80 M3 Competition LCI',
    year: 2025,
    bodyStyle: 'sedan',
    engineCode: 'S58B30',
    engineLabel: 'S58 3.0L TT I6',
    engineLayout: 'i6_tt',
    horsepower: 530,
    redlineRpm: 7200,
    lengthMeters: 4.8,
    proportions: { scaleX: 1.01, scaleY: 0.98, scaleZ: 0.99 },
    headlightStyle: 'l_drl',
    grilleStyle: 'g80_vertical',
    rearWingStyle: 'ducktail',
    exhaustStyle: 'quad_m',
    hoodPowerdome: false,
    carbonRoof: true,
    fenderFlareBoost: 0.052,
    modelCandidates: [
      { url: './models/bmw_m3_g80_2025.glb', name: 'bmw_m3_g80_2025.glb' },
      { url: './models/g80_m3.glb', name: 'g80_m3.glb' },
    ],
    paints: makePalette(
      { oemName: 'Black Sapphire Metallic', hex: '#0d0f14' },
      { name: 'Kırmızı', oemName: 'Toronto Red Metallic', hex: '#a6141e' },
      { name: 'Yeşil', oemName: 'Isle of Man Green Metallic', hex: '#0d543e' },
      { oemName: 'Alpine White', hex: '#eff3f8' },
    ),
    defaultDrlHex: '#eef6ff',
  },

  // ==================== 5 SERİSİ M EFSANELERİ ====================
  {
    id: 'e39-m5',
    seriesGroup: '5',
    chassisCode: 'E39',
    shortLabel: 'E39 M5',
    fullName: 'BMW E39 M5',
    year: 2001,
    bodyStyle: 'sedan',
    engineCode: 'S62B50',
    engineLabel: 'S62 4.9L V8',
    engineLayout: 'v8_na',
    horsepower: 400,
    redlineRpm: 7000,
    lengthMeters: 4.78,
    proportions: { scaleX: 0.99, scaleY: 0.99, scaleZ: 0.98 },
    headlightStyle: 'angel_round',
    grilleStyle: 'classic_wide',
    rearWingStyle: 'lip',
    exhaustStyle: 'quad_m',
    hoodPowerdome: false,
    carbonRoof: false,
    fenderFlareBoost: 0.02,
    modelCandidates: [
      { url: './models/2003_bmw_m5_e39.glb', name: '2003_bmw_m5_e39.glb' },
      { url: './models/e39_m5.glb', name: 'e39_m5.glb' },
    ],
    paints: makePalette(
      { oemName: 'Carbon Black Metallic', hex: '#0c111f' },
      { name: 'Kırmızı', oemName: 'Imola Red II', hex: '#94111c' },
      { name: 'Mavi', oemName: 'Le Mans Blue Metallic', hex: '#123a82' },
      { oemName: 'Alpine White', hex: '#edf0f5' },
    ),
    defaultDrlHex: '#ff9a24',
  },
  {
    id: 'e60-m5',
    seriesGroup: '5',
    chassisCode: 'E60',
    shortLabel: 'E60 M5',
    fullName: 'BMW E60 M5',
    year: 2009,
    bodyStyle: 'sedan',
    engineCode: 'S85B50',
    engineLabel: 'S85 5.0L V10',
    engineLayout: 'v10',
    horsepower: 507,
    redlineRpm: 8250,
    lengthMeters: 4.85,
    proportions: { scaleX: 1.0, scaleY: 1.0, scaleZ: 1.0 },
    headlightStyle: 'angel_lci',
    grilleStyle: 'classic_wide',
    rearWingStyle: 'lip',
    exhaustStyle: 'quad_m',
    hoodPowerdome: false,
    carbonRoof: false,
    fenderFlareBoost: 0.03,
    modelCandidates: [
      { url: './models/2009_bmw_m5_e60.glb', name: '2009_bmw_m5_e60.glb' },
      { url: './models/e60_m5.glb', name: 'e60_m5.glb' },
      { url: './models/e60.glb', name: 'e60.glb' },
    ],
    paints: PAINT_OPTIONS,
    defaultDrlHex: '#e8f4ff',
  },
  {
    id: 'f10-m5',
    seriesGroup: '5',
    chassisCode: 'F10',
    shortLabel: 'F10 M5',
    fullName: 'BMW F10 M5',
    year: 2014,
    bodyStyle: 'sedan',
    engineCode: 'S63B44',
    engineLabel: 'S63 4.4L TT V8',
    engineLayout: 'v8_tt',
    horsepower: 560,
    redlineRpm: 7200,
    lengthMeters: 4.91,
    proportions: { scaleX: 1.02, scaleY: 1.01, scaleZ: 1.01 },
    headlightStyle: 'hex_drl',
    grilleStyle: 'modern_wide',
    rearWingStyle: 'lip',
    exhaustStyle: 'quad_m',
    hoodPowerdome: false,
    carbonRoof: false,
    fenderFlareBoost: 0.035,
    modelCandidates: [
      { url: './models/2012_bmw_m5_f10.glb', name: '2012_bmw_m5_f10.glb' },
      { url: './models/f10_m5.glb', name: 'f10_m5.glb' },
    ],
    paints: makePalette(
      { oemName: 'Black Sapphire Metallic', hex: '#0d0f14' },
      { name: 'Turuncu', oemName: 'Sakhir Orange Metallic', hex: '#9e2112' },
      { name: 'Mavi', oemName: 'Monte Carlo Blue Metallic', hex: '#0d479c' },
      { oemName: 'Alpine White', hex: '#eff2f7' },
    ),
    defaultDrlHex: '#edf5ff',
  },
  {
    id: 'f90-m5',
    seriesGroup: '5',
    chassisCode: 'F90',
    shortLabel: 'F90 M5',
    fullName: 'BMW F90 M5 Competition',
    year: 2020,
    bodyStyle: 'sedan',
    engineCode: 'S63B44T4',
    engineLabel: 'S63 4.4L TT V8',
    engineLayout: 'v8_tt',
    horsepower: 625,
    redlineRpm: 7200,
    lengthMeters: 4.96,
    proportions: { scaleX: 1.03, scaleY: 1.01, scaleZ: 1.02 },
    headlightStyle: 'l_drl',
    grilleStyle: 'modern_wide',
    rearWingStyle: 'ducktail',
    exhaustStyle: 'quad_m',
    hoodPowerdome: false,
    carbonRoof: true,
    fenderFlareBoost: 0.04,
    modelCandidates: [
      { url: './models/bmw_f90_m5_competiton.glb', name: 'bmw_f90_m5_competiton.glb' },
      { url: './models/f90_m5.glb', name: 'f90_m5.glb' },
    ],
    paints: makePalette(
      { oemName: 'Black Sapphire Metallic', hex: '#0d0f14' },
      { name: 'Bordo', oemName: 'Motegi Red Metallic', hex: '#7c111c' },
      { name: 'Mavi', oemName: 'Marina Bay Blue Metallic', hex: '#0f4db0' },
      { oemName: 'Alpine White', hex: '#f0f3f8' },
    ),
    defaultDrlHex: '#eef6ff',
  },
] as const;

export function getCarById(id: BmwCarId): BmwCarSpec {
  return BMW_FLEET.find((c) => c.id === id) ?? BMW_FLEET.find((c) => c.id === 'e60-m5')!;
}

export function getCarPaintById(car: BmwCarSpec, paintId: PaintId): PaintOption {
  return car.paints.find((p) => p.id === paintId) ?? car.paints[0];
}
