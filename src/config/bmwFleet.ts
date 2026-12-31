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
  | 'f90-m5'
  | 'f87-m2'
  | 'f82-m4'
  | 'g82-m4'
  | 'f92-m8'
  | 'w124-500e'
  | 'w210-e55'
  | 'w211-e55'
  | 'w212-e63'
  | 'w213-e63'
  | 'w214-e53'
  | 'w204-c63'
  | 'w205-c63'
  | 'amg-gtr'
  | 'g63-amg'
  | 'rs6-c5'
  | 'rs6-c6'
  | 'rs6-c7'
  | 'rs6-c8'
  | 'porsche-964'
  | 'porsche-993'
  | 'porsche-997'
  | 'porsche-991'
  | 'porsche-992'
  | 'gtr-r34'
  | 'gtr-r35'
  | 'supra-mk4'
  | 'rx7-fd'
  | 'evo9-mr'
  | 'civic-fl5'
  | 'tofas-sahin'
  | 'vw-t5'
  | 'vw-golf7'
  | 'vw-arteon'
  | 'vw-cc'
  | 'clio-13tce'
  | 'lambo-svj'
  | 'ferrari-488'
  | 'ferrari-f40'
  | 'bugatti-chiron'
  | 'mustang-gt500';

export type BrandId =
  | 'bmw'
  | 'mercedes'
  | 'audi'
  | 'porsche'
  | 'jdm'
  | 'tofas'
  | 'vw'
  | 'renault'
  | 'lambo'
  | 'ferrari'
  | 'bugatti'
  | 'muscle';
export type BmwSeriesGroup =
  | '3_4'
  | '5'
  | 'bmw_csl'
  | 'mb_e'
  | 'mb_amg'
  | 'audi_rs6'
  | 'porsche_911'
  | 'jdm'
  | 'tr_icons'
  | 'super_hyper';
export type BodyStyle = 'coupe' | 'sedan';
export type EngineLayout =
  | 'i4'
  | 'i4_t'
  | 'i6'
  | 'i6_tt'
  | 'v6_tt'
  | 'flat6'
  | 'rotary'
  | 'v8_na'
  | 'v8_tt'
  | 'v10'
  | 'v12'
  | 'w16';
export type HeadlightStyle =
  | 'quad_round'
  | 'e36_box'
  | 'angel_round'
  | 'angel_lci'
  | 'hex_drl'
  | 'l_drl';
export type GrilleStyle = 'classic_narrow' | 'classic_wide' | 'modern_wide' | 'g80_vertical';
export type RearWingStyle = 'dtm_tall' | 'gt_mid' | 'lip' | 'ducktail';
export type ExhaustStyle =
  | 'twin_left'
  | 'twin_right'
  | 'quad_m'
  | 'dual_oval'
  | 'center_dual'
  | 'center_gtr'
  | 'side_dual'
  | 'jdm_dual'
  | 'jdm_single';

export type SpoilerMountType = 'trunk' | 'roof';

export interface SpoilerAnchorOverride {
  mountType?: SpoilerMountType;
  offsetY?: number;
  offsetZ?: number;
  widthRatio?: number;
  pitchDeg?: number;
}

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
  /** Optional fine-tuning override on top of automatic dynamic surface-scanned spoiler placement */
  spoilerAnchor?: SpoilerAnchorOverride;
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
      { url: './models/2018_bmw_m5_f90.glb', name: '2018_bmw_m5_f90.glb' },
      { url: './models/f90_m5.glb', name: 'f90_m5.glb' },
      { url: './models/bmw_f90_m5_competiton.glb', name: 'bmw_f90_m5_competiton.glb' },
    ],
    paints: makePalette(
      { oemName: 'Black Sapphire Metallic', hex: '#0d0f14' },
      { name: 'Bordo', oemName: 'Motegi Red Metallic', hex: '#7c111c' },
      { name: 'Mavi', oemName: 'Marina Bay Blue Metallic', hex: '#0f4db0' },
      { oemName: 'Alpine White', hex: '#f0f3f8' },
    ),
    defaultDrlHex: '#eef6ff',
  },

  // ==================== MERCEDES-BENZ E-SERİSİ (W124 – W214) ====================
  {
    id: 'w124-500e',
    seriesGroup: 'mb_e',
    chassisCode: 'W124',
    shortLabel: 'W124 500E',
    fullName: 'Mercedes-Benz 500E (W124)',
    year: 1994,
    bodyStyle: 'sedan',
    engineCode: 'M119E50',
    engineLabel: 'M119 5.0L V8',
    engineLayout: 'v8_na',
    horsepower: 326,
    redlineRpm: 6200,
    lengthMeters: 4.75,
    proportions: { scaleX: 0.96, scaleY: 0.99, scaleZ: 0.98 },
    headlightStyle: 'e36_box',
    grilleStyle: 'classic_wide',
    rearWingStyle: 'lip',
    exhaustStyle: 'twin_left',
    hoodPowerdome: false,
    carbonRoof: false,
    fenderFlareBoost: 0.032,
    modelCandidates: [
      { url: './models/w124_500e.glb', name: 'w124_500e.glb' },
      { url: './models/w124.glb', name: 'w124.glb' },
    ],
    paints: makePalette(
      { oemName: 'Blue-Black Metallic (199)', hex: '#14171d' },
      { name: 'Bordo', oemName: 'Almandine Red Metallic', hex: '#6c131d' },
      { name: 'Gümüş', oemName: 'Brilliant Silver Metallic', hex: '#adb5c0' },
      { oemName: 'Arctic White', hex: '#eceff4' },
    ),
    defaultDrlHex: '#ffdfa8',
  },
  {
    id: 'w210-e55',
    seriesGroup: 'mb_e',
    chassisCode: 'W210',
    shortLabel: 'W210 E55',
    fullName: 'Mercedes-Benz E55 AMG (W210)',
    year: 2000,
    bodyStyle: 'sedan',
    engineCode: 'M113E55',
    engineLabel: 'M113 5.4L V8',
    engineLayout: 'v8_na',
    horsepower: 354,
    redlineRpm: 6200,
    lengthMeters: 4.82,
    proportions: { scaleX: 0.98, scaleY: 0.99, scaleZ: 0.99 },
    headlightStyle: 'angel_round',
    grilleStyle: 'classic_wide',
    rearWingStyle: 'lip',
    exhaustStyle: 'twin_left',
    hoodPowerdome: false,
    carbonRoof: false,
    fenderFlareBoost: 0.025,
    modelCandidates: [
      { url: './models/w210_e55.glb', name: 'w210_e55.glb' },
      { url: './models/w210.glb', name: 'w210.glb' },
    ],
    paints: makePalette(
      { oemName: 'Obsidian Black Metallic', hex: '#0d1016' },
      { name: 'Bordo', oemName: 'Titanite Red Metallic', hex: '#6a121c' },
      { name: 'Gümüş', oemName: 'Brilliant Silver Metallic', hex: '#b6bec9' },
      { oemName: 'Alabaster White', hex: '#eff2f7' },
    ),
    defaultDrlHex: '#ffebc2',
  },
  {
    id: 'w211-e55',
    seriesGroup: 'mb_e',
    chassisCode: 'W211',
    shortLabel: 'W211 E55',
    fullName: 'Mercedes-Benz E55 AMG (W211)',
    year: 2005,
    bodyStyle: 'sedan',
    engineCode: 'M113K',
    engineLabel: 'M113K 5.4L SC V8',
    engineLayout: 'v8_tt',
    horsepower: 476,
    redlineRpm: 6500,
    lengthMeters: 4.85,
    proportions: { scaleX: 0.99, scaleY: 0.99, scaleZ: 1.0 },
    headlightStyle: 'angel_round',
    grilleStyle: 'classic_wide',
    rearWingStyle: 'lip',
    exhaustStyle: 'quad_m',
    hoodPowerdome: false,
    carbonRoof: false,
    fenderFlareBoost: 0.03,
    modelCandidates: [
      { url: './models/w211_e55.glb', name: 'w211_e55.glb' },
      { url: './models/w211.glb', name: 'w211.glb' },
    ],
    paints: makePalette(
      { oemName: 'Obsidian Black Metallic', hex: '#0c0f14' },
      { name: 'Gri', oemName: 'Flint Grey Metallic', hex: '#3e4552' },
      { name: 'Gümüş', oemName: 'Iridium Silver Metallic', hex: '#b7c0cc' },
      { oemName: 'Calcite White', hex: '#f0f3f7' },
    ),
    defaultDrlHex: '#e8f4ff',
  },
  {
    id: 'w212-e63',
    seriesGroup: 'mb_e',
    chassisCode: 'W212',
    shortLabel: 'W212 E63',
    fullName: 'Mercedes-Benz E63 AMG S (W212)',
    year: 2014,
    bodyStyle: 'sedan',
    engineCode: 'M157',
    engineLabel: 'M157 5.5L TT V8',
    engineLayout: 'v8_tt',
    horsepower: 585,
    redlineRpm: 6500,
    lengthMeters: 4.89,
    proportions: { scaleX: 1.01, scaleY: 0.99, scaleZ: 1.01 },
    headlightStyle: 'hex_drl',
    grilleStyle: 'modern_wide',
    rearWingStyle: 'lip',
    exhaustStyle: 'quad_m',
    hoodPowerdome: true,
    carbonRoof: false,
    fenderFlareBoost: 0.036,
    modelCandidates: [
      { url: './models/w212_e63.glb', name: 'w212_e63.glb' },
      { url: './models/w212.glb', name: 'w212.glb' },
    ],
    paints: makePalette(
      { oemName: 'Obsidian Black Metallic', hex: '#0c0f15' },
      { name: 'Gri', oemName: 'Tenorite Grey Metallic', hex: '#383f4c' },
      { name: 'Mavi', oemName: 'Cavansite Blue Metallic', hex: '#142d59' },
      { oemName: 'Designo Diamond White', hex: '#f2f5fa' },
    ),
    defaultDrlHex: '#edf6ff',
  },
  {
    id: 'w213-e63',
    seriesGroup: 'mb_e',
    chassisCode: 'W213',
    shortLabel: 'W213 E63 S',
    fullName: 'Mercedes-AMG E63 S 4MATIC+ (W213)',
    year: 2021,
    bodyStyle: 'sedan',
    engineCode: 'M177',
    engineLabel: 'M177 4.0L TT V8',
    engineLayout: 'v8_tt',
    horsepower: 612,
    redlineRpm: 7000,
    lengthMeters: 4.99,
    proportions: { scaleX: 1.03, scaleY: 1.0, scaleZ: 1.03 },
    headlightStyle: 'l_drl',
    grilleStyle: 'modern_wide',
    rearWingStyle: 'ducktail',
    exhaustStyle: 'quad_m',
    hoodPowerdome: true,
    carbonRoof: false,
    fenderFlareBoost: 0.044,
    modelCandidates: [
      { url: './models/w213_e63.glb', name: 'w213_e63.glb' },
      { url: './models/w213.glb', name: 'w213.glb' },
    ],
    paints: makePalette(
      { oemName: 'Obsidian Black Metallic', hex: '#0b0e14' },
      { name: 'Gri', oemName: 'Selenite Grey Magno', hex: '#434b57' },
      { name: 'Kırmızı', oemName: 'Designo Hyacinth Red', hex: '#8e1420' },
      { oemName: 'Polar White', hex: '#f1f4f8' },
    ),
    defaultDrlHex: '#eef7ff',
  },
  {
    id: 'w214-e53',
    seriesGroup: 'mb_e',
    chassisCode: 'W214',
    shortLabel: 'W214 E53',
    fullName: 'Mercedes-AMG E53 Hybrid (W214)',
    year: 2024,
    bodyStyle: 'sedan',
    engineCode: 'M256M',
    engineLabel: 'M256 3.0L TT I6 Hybrid',
    engineLayout: 'i6_tt',
    horsepower: 585,
    redlineRpm: 7000,
    lengthMeters: 4.96,
    proportions: { scaleX: 1.03, scaleY: 1.01, scaleZ: 1.02 },
    headlightStyle: 'l_drl',
    grilleStyle: 'modern_wide',
    rearWingStyle: 'lip',
    exhaustStyle: 'quad_m',
    hoodPowerdome: false,
    carbonRoof: false,
    fenderFlareBoost: 0.036,
    modelCandidates: [
      { url: './models/w214_e53.glb', name: 'w214_e53.glb' },
      { url: './models/w214.glb', name: 'w214.glb' },
    ],
    paints: makePalette(
      { oemName: 'Obsidian Black Metallic', hex: '#0c0f15' },
      { name: 'Gri', oemName: 'Alpine Grey MANUFAKTUR', hex: '#7b828d' },
      { name: 'Mavi', oemName: 'Nautic Blue Metallic', hex: '#12294d' },
      { oemName: 'Opalite White Bright', hex: '#f2f5fa' },
    ),
    defaultDrlHex: '#f0f8ff',
  },

  // ==================== AUDI RS6 AVANT (C5 – C8) ====================
  {
    id: 'rs6-c5',
    seriesGroup: 'audi_rs6',
    chassisCode: 'C5',
    shortLabel: 'RS6 C5',
    fullName: 'Audi RS6 (C5)',
    year: 2003,
    bodyStyle: 'sedan',
    engineCode: 'BCY',
    engineLabel: '4.2L Biturbo V8',
    engineLayout: 'v8_tt',
    horsepower: 450,
    redlineRpm: 7000,
    lengthMeters: 4.86,
    proportions: { scaleX: 1.0, scaleY: 0.99, scaleZ: 1.0 },
    headlightStyle: 'angel_round',
    grilleStyle: 'classic_wide',
    rearWingStyle: 'lip',
    exhaustStyle: 'twin_left',
    hoodPowerdome: false,
    carbonRoof: false,
    fenderFlareBoost: 0.038,
    modelCandidates: [
      { url: './models/2003_audi_rs6.glb', name: '2003_audi_rs6.glb' },
      { url: './models/rs6_c5.glb', name: 'rs6_c5.glb' },
    ],
    paints: makePalette(
      { oemName: 'Ebony Black Pearl', hex: '#0d0f14' },
      { name: 'Gri', oemName: 'Daytona Grey Pearl', hex: '#3d434e' },
      { name: 'Mavi', oemName: 'Mugello Blue Pearl', hex: '#132a5c' },
      { oemName: 'Avus Silver Pearl', hex: '#b6bec9' },
    ),
    defaultDrlHex: '#eef5ff',
  },
  {
    id: 'rs6-c6',
    seriesGroup: 'audi_rs6',
    chassisCode: 'C6',
    shortLabel: 'RS6 C6',
    fullName: 'Audi RS6 Avant (C6)',
    year: 2009,
    bodyStyle: 'sedan',
    engineCode: 'BUH',
    engineLabel: '5.0L TFSI Biturbo V10',
    engineLayout: 'v10',
    horsepower: 580,
    redlineRpm: 7000,
    lengthMeters: 4.93,
    proportions: { scaleX: 1.02, scaleY: 1.0, scaleZ: 1.02 },
    headlightStyle: 'angel_lci',
    grilleStyle: 'modern_wide',
    rearWingStyle: 'lip',
    exhaustStyle: 'quad_m',
    hoodPowerdome: false,
    carbonRoof: false,
    fenderFlareBoost: 0.048,
    modelCandidates: [
      { url: './models/2009_audi_rs6.glb', name: '2009_audi_rs6.glb' },
      { url: './models/rs6_c6.glb', name: 'rs6_c6.glb' },
    ],
    paints: makePalette(
      { oemName: 'Phantom Black Pearl', hex: '#0c0f15' },
      { name: 'Kırmızı', oemName: 'Misano Red Pearl', hex: '#a1141e' },
      { name: 'Mavi', oemName: 'Sepang Blue Pearl', hex: '#144fa8' },
      { oemName: 'Ibis White', hex: '#eff3f8' },
    ),
    defaultDrlHex: '#eef6ff',
  },
  {
    id: 'rs6-c7',
    seriesGroup: 'audi_rs6',
    chassisCode: 'C7',
    shortLabel: 'RS6 C7',
    fullName: 'Audi RS6 Avant Performance (C7)',
    year: 2016,
    bodyStyle: 'sedan',
    engineCode: 'CWUC',
    engineLabel: '4.0L TFSI Biturbo V8',
    engineLayout: 'v8_tt',
    horsepower: 605,
    redlineRpm: 7000,
    lengthMeters: 4.98,
    proportions: { scaleX: 1.04, scaleY: 0.99, scaleZ: 1.03 },
    headlightStyle: 'hex_drl',
    grilleStyle: 'modern_wide',
    rearWingStyle: 'lip',
    exhaustStyle: 'quad_m',
    hoodPowerdome: false,
    carbonRoof: false,
    fenderFlareBoost: 0.052,
    modelCandidates: [
      { url: './models/2015_audi_rs6.glb', name: '2015_audi_rs6.glb' },
      { url: './models/rs6_c7.glb', name: 'rs6_c7.glb' },
    ],
    spoilerAnchor: { mountType: 'roof', widthRatio: 0.82 },
    paints: makePalette(
      { oemName: 'Mythos Black Metallic', hex: '#0c0e14' },
      { name: 'Nardo', oemName: 'Nardo Grey', hex: '#6c737d' },
      { name: 'Mavi', oemName: 'Ascari Blue Metallic', hex: '#13479a' },
      { oemName: 'Glacier White Metallic', hex: '#eff3f8' },
    ),
    defaultDrlHex: '#f0f7ff',
  },
  {
    id: 'rs6-c8',
    seriesGroup: 'audi_rs6',
    chassisCode: 'C8',
    shortLabel: 'RS6 C8',
    fullName: 'Audi RS6 Avant Performance (C8)',
    year: 2024,
    bodyStyle: 'sedan',
    engineCode: 'DJPB',
    engineLabel: '4.0L TFSI Biturbo V8',
    engineLayout: 'v8_tt',
    horsepower: 630,
    redlineRpm: 7000,
    lengthMeters: 4.99,
    proportions: { scaleX: 1.05, scaleY: 0.99, scaleZ: 1.04 },
    headlightStyle: 'l_drl',
    grilleStyle: 'modern_wide',
    rearWingStyle: 'ducktail',
    exhaustStyle: 'quad_m',
    hoodPowerdome: true,
    carbonRoof: false,
    fenderFlareBoost: 0.06,
    modelCandidates: [
      { url: './models/2024_audi_rs6.glb', name: '2024_audi_rs6.glb' },
      { url: './models/rs6_c8.glb', name: 'rs6_c8.glb' },
    ],
    spoilerAnchor: { mountType: 'roof', widthRatio: 0.82 },
    paints: makePalette(
      { oemName: 'Mythos Black Metallic', hex: '#0c0e14' },
      { name: 'Nardo', oemName: 'Nardo Grey', hex: '#6d747e' },
      { name: 'Kırmızı', oemName: 'Tango Red Metallic', hex: '#a6141e' },
      { oemName: 'Glacier White Metallic', hex: '#f0f4f9' },
    ),
    defaultDrlHex: '#f2f8ff',
  },
  // ==================== BMW M COUPE / CSL SERİSİ (4) ====================
  {
    id: 'f87-m2',
    seriesGroup: 'bmw_csl',
    chassisCode: 'F87',
    shortLabel: 'F87 M2',
    fullName: 'BMW M2 Competition / CS (F87)',
    year: 2020,
    bodyStyle: 'coupe',
    engineCode: 'S55B30',
    engineLabel: 'S55 3.0L TT I6',
    engineLayout: 'i6_tt',
    horsepower: 450,
    redlineRpm: 7600,
    lengthMeters: 4.46,
    proportions: { scaleX: 1.0, scaleY: 0.99, scaleZ: 0.94 },
    headlightStyle: 'hex_drl',
    grilleStyle: 'modern_wide',
    rearWingStyle: 'lip',
    exhaustStyle: 'quad_m',
    hoodPowerdome: true,
    carbonRoof: true,
    fenderFlareBoost: 0.055,
    modelCandidates: [{ url: './models/f87_m2.glb', name: 'f87_m2.glb' }],
    paints: makePalette(
      { oemName: 'Black Sapphire Metallic', hex: '#0c1018' },
      { name: 'Mavi', oemName: 'Misano Blue Metallic', hex: '#1458c4' },
      { name: 'Turuncu', oemName: 'Sunset Orange Metallic', hex: '#c84814' },
      { oemName: 'Hockenheim Silver', hex: '#d8dee6' },
    ),
    defaultDrlHex: '#eef6ff',
  },
  {
    id: 'f82-m4',
    seriesGroup: 'bmw_csl',
    chassisCode: 'F82',
    shortLabel: 'F82 M4',
    fullName: 'BMW M4 LCI / GTS Coupe (F82)',
    year: 2018,
    bodyStyle: 'coupe',
    engineCode: 'S55B30',
    engineLabel: 'S55 3.0L TT I6',
    engineLayout: 'i6_tt',
    horsepower: 500,
    redlineRpm: 7600,
    lengthMeters: 4.67,
    proportions: { scaleX: 1.01, scaleY: 0.98, scaleZ: 0.98 },
    headlightStyle: 'hex_drl',
    grilleStyle: 'modern_wide',
    rearWingStyle: 'gt_mid',
    exhaustStyle: 'quad_m',
    hoodPowerdome: true,
    carbonRoof: true,
    fenderFlareBoost: 0.055,
    modelCandidates: [{ url: './models/f82_m4.glb', name: 'f82_m4.glb' }],
    paints: makePalette(
      { oemName: 'Black Sapphire Metallic', hex: '#0b0e14' },
      { name: 'Sarı', oemName: 'Austin Yellow Metallic', hex: '#c7a418' },
      { name: 'Mavi', oemName: 'Yas Marina Blue', hex: '#2886cf' },
      { oemName: 'Mineral White Metallic', hex: '#eef3f8' },
    ),
    defaultDrlHex: '#eef6ff',
  },
  {
    id: 'g82-m4',
    seriesGroup: 'bmw_csl',
    chassisCode: 'G82',
    shortLabel: 'G82 M4 CSL',
    fullName: 'BMW M4 CSL Coupe (G82)',
    year: 2023,
    bodyStyle: 'coupe',
    engineCode: 'S58B30T0',
    engineLabel: 'S58 3.0L TT I6',
    engineLayout: 'i6_tt',
    horsepower: 550,
    redlineRpm: 7200,
    lengthMeters: 4.79,
    proportions: { scaleX: 1.03, scaleY: 0.98, scaleZ: 1.0 },
    headlightStyle: 'l_drl',
    grilleStyle: 'g80_vertical',
    rearWingStyle: 'ducktail',
    exhaustStyle: 'quad_m',
    hoodPowerdome: true,
    carbonRoof: true,
    fenderFlareBoost: 0.065,
    modelCandidates: [{ url: './models/g82_m4_csl.glb', name: 'g82_m4_csl.glb' }],
    paints: makePalette(
      { oemName: 'Black Sapphire Metallic', hex: '#0c0f16' },
      { name: 'Gri', oemName: 'Frozen Brooklyn Grey', hex: '#727b86' },
      { name: 'Yeşil', oemName: 'Isle of Man Green', hex: '#0d4e38' },
      { oemName: 'Alpine White', hex: '#f0f4f8' },
    ),
    defaultDrlHex: '#ffd000',
  },
  {
    id: 'f92-m8',
    seriesGroup: 'bmw_csl',
    chassisCode: 'F92',
    shortLabel: 'F92 M8',
    fullName: 'BMW M8 Competition Coupe (F92)',
    year: 2022,
    bodyStyle: 'coupe',
    engineCode: 'S63B44T4',
    engineLabel: 'S63 4.4L TT V8',
    engineLayout: 'v8_tt',
    horsepower: 625,
    redlineRpm: 7200,
    lengthMeters: 4.87,
    proportions: { scaleX: 1.04, scaleY: 0.96, scaleZ: 1.02 },
    headlightStyle: 'hex_drl',
    grilleStyle: 'modern_wide',
    rearWingStyle: 'lip',
    exhaustStyle: 'quad_m',
    hoodPowerdome: true,
    carbonRoof: true,
    fenderFlareBoost: 0.055,
    modelCandidates: [{ url: './models/f92_m8.glb', name: 'f92_m8.glb' }],
    paints: makePalette(
      { oemName: 'Black Sapphire Metallic', hex: '#0b0e14' },
      { name: 'Kırmızı', oemName: 'Motegi Red Metallic', hex: '#9e121e' },
      { name: 'Mavi', oemName: 'Marina Bay Blue Metallic', hex: '#144aa8' },
      { oemName: 'Frozen Brilliant White', hex: '#eef3f8' },
    ),
    defaultDrlHex: '#ffd000',
  },
  // ==================== MERCEDES-AMG İKONLARI (4) ====================
  {
    id: 'w204-c63',
    seriesGroup: 'mb_amg',
    chassisCode: 'W204',
    shortLabel: 'W204 C63 BS',
    fullName: 'Mercedes-Benz C63 AMG Black Series (W204)',
    year: 2012,
    bodyStyle: 'coupe',
    engineCode: 'M156',
    engineLabel: 'M156 6.2L NA V8',
    engineLayout: 'v8_na',
    horsepower: 517,
    redlineRpm: 7200,
    lengthMeters: 4.71,
    proportions: { scaleX: 1.03, scaleY: 0.98, scaleZ: 0.98 },
    headlightStyle: 'hex_drl',
    grilleStyle: 'modern_wide',
    rearWingStyle: 'gt_mid',
    exhaustStyle: 'quad_m',
    hoodPowerdome: true,
    carbonRoof: false,
    fenderFlareBoost: 0.065,
    modelCandidates: [{ url: './models/w204_c63_bs.glb', name: 'w204_c63_bs.glb' }],
    paints: makePalette(
      { oemName: 'Obsidian Black Metallic', hex: '#0c0f15' },
      { name: 'Kırmızı', oemName: 'Mars Red (Fire Opal)', hex: '#b3121c' },
      { name: 'Sarı', oemName: 'AMG Solarbeam Yellow', hex: '#d4a614' },
      { oemName: 'Designo Diamond White', hex: '#eef2f7' },
    ),
    defaultDrlHex: '#eef6ff',
  },
  {
    id: 'w205-c63',
    seriesGroup: 'mb_amg',
    chassisCode: 'W205',
    shortLabel: 'W205 C63 S',
    fullName: 'Mercedes-AMG C63 S Coupe (W205)',
    year: 2019,
    bodyStyle: 'coupe',
    engineCode: 'M177',
    engineLabel: 'M177 4.0L Bi-Turbo V8',
    engineLayout: 'v8_tt',
    horsepower: 510,
    redlineRpm: 7000,
    lengthMeters: 4.75,
    proportions: { scaleX: 1.02, scaleY: 0.98, scaleZ: 0.99 },
    headlightStyle: 'l_drl',
    grilleStyle: 'modern_wide',
    rearWingStyle: 'lip',
    exhaustStyle: 'quad_m',
    hoodPowerdome: true,
    carbonRoof: false,
    fenderFlareBoost: 0.05,
    modelCandidates: [{ url: './models/w205_c63s.glb', name: 'w205_c63s.glb' }],
    paints: makePalette(
      { oemName: 'Obsidian Black Metallic', hex: '#0b0e14' },
      { name: 'Gri', oemName: 'Selenite Grey Magno', hex: '#545c68' },
      { name: 'Mavi', oemName: 'Brilliant Blue Metallic', hex: '#144ca6' },
      { oemName: 'Polar White', hex: '#eff3f8' },
    ),
    defaultDrlHex: '#f0f7ff',
  },
  {
    id: 'amg-gtr',
    seriesGroup: 'mb_amg',
    chassisCode: 'C190',
    shortLabel: 'AMG GT R',
    fullName: 'Mercedes-AMG GT R (C190)',
    year: 2018,
    bodyStyle: 'coupe',
    engineCode: 'M178',
    engineLabel: 'M178 4.0L Bi-Turbo V8',
    engineLayout: 'v8_tt',
    horsepower: 585,
    redlineRpm: 7000,
    lengthMeters: 4.55,
    proportions: { scaleX: 1.08, scaleY: 0.92, scaleZ: 0.96 },
    headlightStyle: 'l_drl',
    grilleStyle: 'modern_wide',
    rearWingStyle: 'gt_mid',
    exhaustStyle: 'center_gtr',
    hoodPowerdome: true,
    carbonRoof: true,
    fenderFlareBoost: 0.07,
    modelCandidates: [{ url: './models/amg_gtr.glb', name: 'amg_gtr.glb' }],
    paints: makePalette(
      { oemName: 'Obsidian Black Metallic', hex: '#0c0e14' },
      { name: 'Yeşil', oemName: 'AMG Green Hell Magno', hex: '#1d7a2f' },
      { name: 'Gri', oemName: 'Selenite Grey Magno', hex: '#58606c' },
      { oemName: 'Designo Diamond White', hex: '#eef3f8' },
    ),
    defaultDrlHex: '#eef6ff',
  },
  {
    id: 'g63-amg',
    seriesGroup: 'mb_amg',
    chassisCode: 'W463A',
    shortLabel: 'G63 AMG',
    fullName: 'Mercedes-AMG G63 (W463A)',
    year: 2020,
    bodyStyle: 'sedan',
    engineCode: 'M177',
    engineLabel: 'M177 4.0L Bi-Turbo V8',
    engineLayout: 'v8_tt',
    horsepower: 585,
    redlineRpm: 7000,
    lengthMeters: 4.87,
    proportions: { scaleX: 1.06, scaleY: 1.32, scaleZ: 1.0 },
    headlightStyle: 'angel_round',
    grilleStyle: 'modern_wide',
    rearWingStyle: 'lip',
    exhaustStyle: 'side_dual',
    hoodPowerdome: true,
    carbonRoof: false,
    fenderFlareBoost: 0.06,
    modelCandidates: [{ url: './models/g63_amg.glb', name: 'g63_amg.glb' }],
    spoilerAnchor: { mountType: 'roof', widthRatio: 0.80 },
    paints: makePalette(
      { oemName: 'G Manufaktur Night Black Magno', hex: '#0b0d12' },
      { name: 'Zeytin', oemName: 'Olive Metallic', hex: '#3e4a35' },
      { name: 'Gri', oemName: 'Monza Grey Magno', hex: '#5e6670' },
      { oemName: 'Polar White', hex: '#eff3f8' },
    ),
    defaultDrlHex: '#eef6ff',
  },
  // ==================== PORSCHE 911 SERİSİ (5) ====================
  {
    id: 'porsche-964',
    seriesGroup: 'porsche_911',
    chassisCode: '964',
    shortLabel: '964 Turbo',
    fullName: 'Porsche 911 Turbo S 3.6 (964)',
    year: 1992,
    bodyStyle: 'coupe',
    engineCode: 'M64/50',
    engineLabel: '3.6L Air-Cooled Turbo Flat-6',
    engineLayout: 'flat6',
    horsepower: 381,
    redlineRpm: 6800,
    lengthMeters: 4.25,
    proportions: { scaleX: 0.98, scaleY: 0.92, scaleZ: 0.9 },
    headlightStyle: 'quad_round',
    grilleStyle: 'classic_narrow',
    rearWingStyle: 'gt_mid',
    exhaustStyle: 'dual_oval',
    hoodPowerdome: false,
    carbonRoof: false,
    fenderFlareBoost: 0.06,
    modelCandidates: [{ url: './models/porsche_964_turbo.glb', name: 'porsche_964_turbo.glb' }],
    paints: makePalette(
      { oemName: 'Black (Schwarz)', hex: '#0c0e13' },
      { name: 'Kırmızı', oemName: 'Guards Red', hex: '#ba161c' },
      { name: 'Sarı', oemName: 'Speed Yellow', hex: '#d8aa10' },
      { oemName: 'Grand Prix White', hex: '#eff2f6' },
    ),
    defaultDrlHex: '#ffe3a8',
  },
  {
    id: 'porsche-993',
    seriesGroup: 'porsche_911',
    chassisCode: '993',
    shortLabel: '993 GT2',
    fullName: 'Porsche 911 GT2 (993)',
    year: 1995,
    bodyStyle: 'coupe',
    engineCode: 'M64/60R',
    engineLabel: '3.6L Twin-Turbo Flat-6',
    engineLayout: 'flat6',
    horsepower: 450,
    redlineRpm: 7000,
    lengthMeters: 4.25,
    proportions: { scaleX: 1.02, scaleY: 0.91, scaleZ: 0.9 },
    headlightStyle: 'quad_round',
    grilleStyle: 'classic_narrow',
    rearWingStyle: 'dtm_tall',
    exhaustStyle: 'dual_oval',
    hoodPowerdome: false,
    carbonRoof: false,
    fenderFlareBoost: 0.075,
    modelCandidates: [{ url: './models/porsche_993_gt2.glb', name: 'porsche_993_gt2.glb' }],
    paints: makePalette(
      { oemName: 'Basalt Black', hex: '#0c0f15' },
      { name: 'Kırmızı', oemName: 'Arena Red Metallic', hex: '#7c1420' },
      { name: 'Mavi', oemName: 'Riviera Blue', hex: '#1e88c9' },
      { oemName: 'Polar Silver Metallic', hex: '#cfd6df' },
    ),
    defaultDrlHex: '#ffe6b0',
  },
  {
    id: 'porsche-997',
    seriesGroup: 'porsche_911',
    chassisCode: '997',
    shortLabel: '997 GT3 RS',
    fullName: 'Porsche 911 GT3 RS (997.2)',
    year: 2010,
    bodyStyle: 'coupe',
    engineCode: 'M97/77',
    engineLabel: '3.8L Mezger NA Flat-6',
    engineLayout: 'flat6',
    horsepower: 450,
    redlineRpm: 8500,
    lengthMeters: 4.46,
    proportions: { scaleX: 1.02, scaleY: 0.92, scaleZ: 0.93 },
    headlightStyle: 'angel_round',
    grilleStyle: 'classic_wide',
    rearWingStyle: 'dtm_tall',
    exhaustStyle: 'center_dual',
    hoodPowerdome: false,
    carbonRoof: false,
    fenderFlareBoost: 0.06,
    modelCandidates: [{ url: './models/porsche_997_gt3.glb', name: 'porsche_997_gt3.glb' }],
    paints: makePalette(
      { oemName: 'Jet Black Metallic', hex: '#0c0e14' },
      { name: 'Turuncu', oemName: 'RS Orange', hex: '#d85510' },
      { name: 'Gri', oemName: 'Grey Black', hex: '#525862' },
      { oemName: 'Carrara White', hex: '#f0f3f8' },
    ),
    defaultDrlHex: '#eef6ff',
  },
  {
    id: 'porsche-991',
    seriesGroup: 'porsche_911',
    chassisCode: '991.2',
    shortLabel: '991.2 GT3 RS',
    fullName: 'Porsche 911 GT3 RS (991.2)',
    year: 2019,
    bodyStyle: 'coupe',
    engineCode: 'MA1.76',
    engineLabel: '4.0L NA Flat-6 (9000 RPM)',
    engineLayout: 'flat6',
    horsepower: 520,
    redlineRpm: 9000,
    lengthMeters: 4.56,
    proportions: { scaleX: 1.05, scaleY: 0.92, scaleZ: 0.95 },
    headlightStyle: 'hex_drl',
    grilleStyle: 'modern_wide',
    rearWingStyle: 'dtm_tall',
    exhaustStyle: 'center_dual',
    hoodPowerdome: false,
    carbonRoof: true,
    fenderFlareBoost: 0.065,
    modelCandidates: [{ url: './models/porsche_991_gt3rs.glb', name: 'porsche_991_gt3rs.glb' }],
    paints: makePalette(
      { oemName: 'Jet Black Metallic', hex: '#0c0e14' },
      { name: 'Yeşil', oemName: 'Lizard Green', hex: '#3ab528' },
      { name: 'Mavi', oemName: 'Miami Blue', hex: '#14a2c8' },
      { oemName: 'Chalk / Crayon', hex: '#d8dce0' },
    ),
    defaultDrlHex: '#f2f8ff',
  },
  {
    id: 'porsche-992',
    seriesGroup: 'porsche_911',
    chassisCode: '992',
    shortLabel: '992 GT3 RS',
    fullName: 'Porsche 911 GT3 RS (992)',
    year: 2023,
    bodyStyle: 'coupe',
    engineCode: 'MA2.75',
    engineLabel: '4.0L NA Flat-6 (9000 RPM)',
    engineLayout: 'flat6',
    horsepower: 525,
    redlineRpm: 9000,
    lengthMeters: 4.57,
    proportions: { scaleX: 1.06, scaleY: 0.92, scaleZ: 0.96 },
    headlightStyle: 'l_drl',
    grilleStyle: 'modern_wide',
    rearWingStyle: 'dtm_tall',
    exhaustStyle: 'center_dual',
    hoodPowerdome: false,
    carbonRoof: true,
    fenderFlareBoost: 0.075,
    modelCandidates: [{ url: './models/porsche_992_gt3rs.glb', name: 'porsche_992_gt3rs.glb' }],
    paints: makePalette(
      { oemName: 'Jet Black Metallic', hex: '#0c0e14' },
      { name: 'Kırmızı', oemName: 'Guards Red', hex: '#c2181e' },
      { name: 'Sarı', oemName: 'Racing Yellow', hex: '#deb412' },
      { oemName: 'Ice Grey Metallic', hex: '#e4e8ee' },
    ),
    defaultDrlHex: '#f2f8ff',
  },
  // ==================== JDM EFSANELERİ (4) ====================
  {
    id: 'gtr-r34',
    seriesGroup: 'jdm',
    chassisCode: 'R34',
    shortLabel: 'Skyline R34',
    fullName: 'Nissan Skyline GT-R V-Spec (BNR34)',
    year: 1999,
    bodyStyle: 'coupe',
    engineCode: 'RB26DETT',
    engineLabel: 'RB26 2.6L TT I6',
    engineLayout: 'i6_tt',
    horsepower: 330,
    redlineRpm: 8000,
    lengthMeters: 4.6,
    proportions: { scaleX: 1.0, scaleY: 0.96, scaleZ: 0.96 },
    headlightStyle: 'e36_box',
    grilleStyle: 'classic_wide',
    rearWingStyle: 'gt_mid',
    exhaustStyle: 'jdm_single',
    hoodPowerdome: false,
    carbonRoof: false,
    fenderFlareBoost: 0.05,
    modelCandidates: [{ url: './models/nissan_gtr_r34.glb', name: 'nissan_gtr_r34.glb' }],
    paints: makePalette(
      { oemName: 'Black Pearl (GV1)', hex: '#0c0f16' },
      { name: 'Mavi', oemName: 'Bayside Blue (TV2)', hex: '#144ec4' },
      { name: 'Mor', oemName: 'Midnight Purple II', hex: '#381a5c' },
      { oemName: 'White Pearl (QM1)', hex: '#eef2f7' },
    ),
    defaultDrlHex: '#eef6ff',
  },
  {
    id: 'gtr-r35',
    seriesGroup: 'jdm',
    chassisCode: 'R35',
    shortLabel: 'GT-R R35',
    fullName: 'Nissan GT-R R35 Nismo N-Attack',
    year: 2017,
    bodyStyle: 'coupe',
    engineCode: 'VR38DETT',
    engineLabel: 'VR38 3.8L TT V6',
    engineLayout: 'v6_tt',
    horsepower: 600,
    redlineRpm: 7100,
    lengthMeters: 4.69,
    proportions: { scaleX: 1.04, scaleY: 0.97, scaleZ: 0.98 },
    headlightStyle: 'l_drl',
    grilleStyle: 'modern_wide',
    rearWingStyle: 'gt_mid',
    exhaustStyle: 'quad_m',
    hoodPowerdome: true,
    carbonRoof: true,
    fenderFlareBoost: 0.055,
    modelCandidates: [{ url: './models/nissan_gtr_r35.glb', name: 'nissan_gtr_r35.glb' }],
    paints: makePalette(
      { oemName: 'Jet Black Pearl', hex: '#0b0e14' },
      { name: 'Kırmızı', oemName: 'Vibrant Red', hex: '#b6141e' },
      { name: 'Gri', oemName: 'Nismo Stealth Grey', hex: '#5c6470' },
      { oemName: 'Brilliant White Pearl', hex: '#f0f4f8' },
    ),
    defaultDrlHex: '#f2f8ff',
  },
  {
    id: 'supra-mk4',
    seriesGroup: 'jdm',
    chassisCode: 'MK4',
    shortLabel: 'Supra MK4',
    fullName: 'Toyota Supra RZ Turbo (A80)',
    year: 1998,
    bodyStyle: 'coupe',
    engineCode: '2JZ-GTE',
    engineLabel: '2JZ-GTE 3.0L TT I6',
    engineLayout: 'i6_tt',
    horsepower: 325,
    redlineRpm: 7200,
    lengthMeters: 4.52,
    proportions: { scaleX: 1.01, scaleY: 0.92, scaleZ: 0.95 },
    headlightStyle: 'angel_round',
    grilleStyle: 'classic_wide',
    rearWingStyle: 'gt_mid',
    exhaustStyle: 'jdm_single',
    hoodPowerdome: false,
    carbonRoof: false,
    fenderFlareBoost: 0.05,
    modelCandidates: [{ url: './models/toyota_supra_mk4.glb', name: 'toyota_supra_mk4.glb' }],
    paints: makePalette(
      { oemName: 'Black (202)', hex: '#0a0d12' },
      { name: 'Kırmızı', oemName: 'Renaissance Red (3L2)', hex: '#b2141c' },
      { name: 'Turuncu', oemName: 'Supra Pearl Orange', hex: '#d85c12' },
      { oemName: 'Super White II (040)', hex: '#f0f3f7' },
    ),
    defaultDrlHex: '#fff0cc',
  },
  {
    id: 'rx7-fd',
    seriesGroup: 'jdm',
    chassisCode: 'FD3S',
    shortLabel: 'RX-7 FD',
    fullName: 'Mazda RX-7 Spirit R Type A (FD3S)',
    year: 2002,
    bodyStyle: 'coupe',
    engineCode: '13B-REW',
    engineLabel: '13B-REW 1.3L TT Rotary',
    engineLayout: 'rotary',
    horsepower: 280,
    redlineRpm: 8500,
    lengthMeters: 4.29,
    proportions: { scaleX: 0.98, scaleY: 0.89, scaleZ: 0.9 },
    headlightStyle: 'quad_round',
    grilleStyle: 'classic_narrow',
    rearWingStyle: 'gt_mid',
    exhaustStyle: 'twin_right',
    hoodPowerdome: false,
    carbonRoof: false,
    fenderFlareBoost: 0.045,
    modelCandidates: [{ url: './models/mazda_rx7_fd.glb', name: 'mazda_rx7_fd.glb' }],
    paints: makePalette(
      { oemName: 'Brilliant Black', hex: '#0b0e14' },
      { name: 'Kırmızı', oemName: 'Vintage Red', hex: '#aa1420' },
      { name: 'Sarı', oemName: 'Sunburst Yellow', hex: '#d4ac14' },
      { oemName: 'Titanium Grey Metallic', hex: '#7c848e' },
    ),
    defaultDrlHex: '#ffe6b0',
  },
  {
    id: 'evo9-mr',
    seriesGroup: 'jdm',
    chassisCode: 'EVO IX',
    shortLabel: 'Lancer Evo IX',
    fullName: 'Mitsubishi Lancer Evolution IX MR',
    year: 2006,
    bodyStyle: 'sedan',
    engineCode: '4G63T',
    engineLabel: '4G63T 2.0L Turbo I4',
    engineLayout: 'i4_t',
    horsepower: 286,
    redlineRpm: 7500,
    lengthMeters: 4.49,
    proportions: { scaleX: 0.94, scaleY: 0.97, scaleZ: 0.92 },
    headlightStyle: 'e36_box',
    grilleStyle: 'classic_wide',
    rearWingStyle: 'dtm_tall',
    exhaustStyle: 'jdm_single',
    hoodPowerdome: true,
    carbonRoof: false,
    fenderFlareBoost: 0.035,
    modelCandidates: [{ url: './models/mitsubishi_evo9_mr.glb', name: 'mitsubishi_evo9_mr.glb' }],
    paints: makePalette(
      { oemName: 'Graphite Gray Pearl', hex: '#2a303a' },
      { name: 'Kırmızı', oemName: 'Rally Red', hex: '#b61620' },
      { name: 'Sarı', oemName: 'Lightning Yellow', hex: '#d8ad14' },
      { oemName: 'Wicked White', hex: '#eff3f8' },
    ),
    defaultDrlHex: '#eef6ff',
  },
  {
    id: 'civic-fl5',
    seriesGroup: 'jdm',
    chassisCode: 'FL5',
    shortLabel: 'Civic Type R',
    fullName: 'Honda Civic Type R (FL5)',
    year: 2023,
    bodyStyle: 'sedan',
    engineCode: 'K20C1',
    engineLabel: 'K20C1 2.0L VTEC Turbo I4',
    engineLayout: 'i4_t',
    horsepower: 329,
    redlineRpm: 7000,
    lengthMeters: 4.59,
    proportions: { scaleX: 0.96, scaleY: 0.94, scaleZ: 0.94 },
    headlightStyle: 'l_drl',
    grilleStyle: 'modern_wide',
    rearWingStyle: 'gt_mid',
    exhaustStyle: 'center_dual',
    hoodPowerdome: true,
    carbonRoof: false,
    fenderFlareBoost: 0.04,
    modelCandidates: [
      { url: './models/honda_civic_type_r_fl5.glb', name: 'honda_civic_type_r_fl5.glb' },
    ],
    paints: makePalette(
      { oemName: 'Crystal Black Pearl', hex: '#0d1016' },
      { name: 'Kırmızı', oemName: 'Rallye Red', hex: '#ba141e' },
      { name: 'Mavi', oemName: 'Boost Blue Pearl', hex: '#146ec8' },
      { oemName: 'Championship White', hex: '#f2f1e8' },
    ),
    defaultDrlHex: '#f0f7ff',
  },

  // ==================== TÜRKİYE EFSANELERİ (TOFAŞ, TRANSPORTER T5 & GOLF GTI) ====================
  {
    id: 'tofas-sahin',
    seriesGroup: 'tr_icons',
    chassisCode: 'SLX',
    shortLabel: 'Tofaş Doğan SLX',
    fullName: 'Tofaş Doğan SLX 1.6 i.e.',
    year: 1998,
    bodyStyle: 'sedan',
    engineCode: '1581 OHC',
    engineLabel: '1.6L i.e. 8V I4',
    engineLayout: 'i4',
    horsepower: 83,
    redlineRpm: 6200,
    lengthMeters: 4.32,
    proportions: { scaleX: 0.9, scaleY: 0.98, scaleZ: 0.9 },
    headlightStyle: 'e36_box',
    grilleStyle: 'classic_narrow',
    rearWingStyle: 'lip',
    exhaustStyle: 'jdm_single',
    hoodPowerdome: false,
    carbonRoof: false,
    fenderFlareBoost: 0.015,
    modelCandidates: [{ url: './models/tofas_dogan_slx.glb', name: 'tofas_dogan_slx.glb' }],
    paints: makePalette(
      { oemName: 'Onyx Siyah', hex: '#0d1016' },
      { name: 'Bordo', oemName: 'Şarap Bordo (Tofaş)', hex: '#6c1020' },
      { name: 'Lacivert', oemName: 'Gece Laciverti', hex: '#102858' },
      { oemName: 'Tofaş Beyazı', hex: '#f0f3f7' },
    ),
    defaultDrlHex: '#ffd89a',
  },
  {
    id: 'vw-t5',
    seriesGroup: 'tr_icons',
    chassisCode: 'T5.1',
    shortLabel: 'Transporter T5',
    fullName: 'Volkswagen Transporter T5 2.0 BiTDI',
    year: 2012,
    bodyStyle: 'sedan',
    engineCode: 'CFCA 2.0 BiTDI',
    engineLabel: '2.0L BiTDI Turbo I4',
    engineLayout: 'i4_t',
    horsepower: 180,
    redlineRpm: 5000,
    lengthMeters: 4.89,
    proportions: { scaleX: 1.04, scaleY: 1.28, scaleZ: 1.0 },
    headlightStyle: 'e36_box',
    grilleStyle: 'classic_wide',
    rearWingStyle: 'lip',
    exhaustStyle: 'twin_left',
    hoodPowerdome: false,
    carbonRoof: false,
    fenderFlareBoost: 0.02,
    modelCandidates: [{ url: './models/vw_transporter_t5.glb', name: 'vw_transporter_t5.glb' }],
    spoilerAnchor: { mountType: 'roof', widthRatio: 0.80 },
    paints: makePalette(
      { oemName: 'Deep Black Pearl', hex: '#0d1016' },
      { name: 'Kırmızı', oemName: 'Tornado Red', hex: '#a8151d' },
      { name: 'Gümüş', oemName: 'Reflex Silver Metallic', hex: '#949eab' },
      { oemName: 'Candy White', hex: '#f1f4f8' },
    ),
    defaultDrlHex: '#eef6ff',
  },
  {
    id: 'vw-golf7',
    seriesGroup: 'tr_icons',
    chassisCode: 'MK7',
    shortLabel: 'Golf GTI Mk7',
    fullName: 'Volkswagen Golf GTI Mk7 Performance',
    year: 2015,
    bodyStyle: 'coupe',
    engineCode: 'EA888 Gen3',
    engineLabel: 'EA888 2.0L TSI Turbo I4',
    engineLayout: 'i4_t',
    horsepower: 230,
    redlineRpm: 6800,
    lengthMeters: 4.27,
    proportions: { scaleX: 0.94, scaleY: 0.98, scaleZ: 0.88 },
    headlightStyle: 'l_drl',
    grilleStyle: 'modern_wide',
    rearWingStyle: 'lip',
    exhaustStyle: 'dual_oval',
    hoodPowerdome: false,
    carbonRoof: false,
    fenderFlareBoost: 0.02,
    modelCandidates: [{ url: './models/vw_golf7_gti.glb', name: 'vw_golf7_gti.glb' }],
    spoilerAnchor: { mountType: 'roof', widthRatio: 0.82 },
    paints: makePalette(
      { oemName: 'Deep Black Pearl', hex: '#0d1016' },
      { name: 'Kırmızı', oemName: 'Tornado Red', hex: '#b6151e' },
      { name: 'Mavi', oemName: 'Night Blue Metallic', hex: '#143266' },
      { oemName: 'Pure White', hex: '#f1f4f8' },
    ),
    defaultDrlHex: '#eef6ff',
  },
  {
    id: 'vw-arteon',
    seriesGroup: 'tr_icons',
    chassisCode: '3H',
    shortLabel: 'Arteon 2.0 BiTDI',
    fullName: 'Volkswagen Arteon 2.0 BiTDI 4MOTION',
    year: 2022,
    bodyStyle: 'sedan',
    engineCode: 'CUAA 2.0 BiTDI',
    engineLabel: '2.0L BiTDI 4x4 Dizel I4',
    engineLayout: 'i4_t',
    horsepower: 240,
    redlineRpm: 5000,
    lengthMeters: 4.86,
    proportions: { scaleX: 1.0, scaleY: 0.93, scaleZ: 1.0 },
    headlightStyle: 'l_drl',
    grilleStyle: 'modern_wide',
    rearWingStyle: 'lip',
    exhaustStyle: 'dual_oval',
    hoodPowerdome: false,
    carbonRoof: false,
    fenderFlareBoost: 0.02,
    modelCandidates: [{ url: './models/vw_arteon_2022.glb', name: 'vw_arteon_2022.glb' }],
    paints: makePalette(
      { oemName: 'Deep Black Pearl', hex: '#0d1016' },
      { name: 'Kırmızı', oemName: 'Kings Red Metallic', hex: '#b8181d' },
      { name: 'Mavi', oemName: 'Lapiz Blue Metallic', hex: '#1544a4' },
      { oemName: 'Oryx White Pearl', hex: '#eff3f8' },
    ),
    defaultDrlHex: '#eef6ff',
  },
  {
    id: 'vw-cc',
    seriesGroup: 'tr_icons',
    chassisCode: '357',
    shortLabel: 'Passat CC 2.0 TDI',
    fullName: 'Volkswagen Passat CC 2.0 TDI',
    year: 2010,
    bodyStyle: 'sedan',
    engineCode: 'CBBB 2.0 TDI',
    engineLabel: '2.0L TDI 170 HP Dizel I4',
    engineLayout: 'i4_t',
    horsepower: 170,
    redlineRpm: 5000,
    lengthMeters: 4.8,
    proportions: { scaleX: 0.99, scaleY: 0.94, scaleZ: 0.99 },
    headlightStyle: 'l_drl',
    grilleStyle: 'modern_wide',
    rearWingStyle: 'lip',
    exhaustStyle: 'twin_left',
    hoodPowerdome: false,
    carbonRoof: false,
    fenderFlareBoost: 0.02,
    modelCandidates: [{ url: './models/vw_passat_cc.glb', name: 'vw_passat_cc.glb' }],
    paints: makePalette(
      { oemName: 'Deep Black Pearl', hex: '#0d1016' },
      { name: 'Kırmızı', oemName: 'Tornado Red', hex: '#a8151d' },
      { name: 'Lacivert', oemName: 'Night Blue Metallic', hex: '#142e5c' },
      { oemName: 'Candy White', hex: '#f0f4f8' },
    ),
    defaultDrlHex: '#eef6ff',
  },
  {
    id: 'clio-13tce',
    seriesGroup: 'tr_icons',
    chassisCode: 'CLIO 5',
    shortLabel: 'Clio 1.3 TCe',
    fullName: 'Renault Clio V 1.3 TCe Touch',
    year: 2020,
    bodyStyle: 'sedan',
    engineCode: 'H5Ht 1.3 TCe',
    engineLabel: '1.3L TCe Turbo I4',
    engineLayout: 'i4_t',
    horsepower: 130,
    redlineRpm: 6200,
    lengthMeters: 4.05,
    proportions: { scaleX: 0.92, scaleY: 0.98, scaleZ: 0.84 },
    headlightStyle: 'l_drl',
    grilleStyle: 'modern_wide',
    rearWingStyle: 'lip',
    exhaustStyle: 'jdm_single',
    hoodPowerdome: false,
    carbonRoof: false,
    fenderFlareBoost: 0.02,
    modelCandidates: [{ url: './models/renault_clio5_13tce.glb', name: 'renault_clio5_13tce.glb' }],
    spoilerAnchor: { mountType: 'roof', widthRatio: 0.82 },
    paints: makePalette(
      { oemName: 'Yıldız Siyahı', hex: '#0c0f15' },
      { name: 'Kırmızı', oemName: 'Alev Kırmızısı (NNP)', hex: '#b81422' },
      { name: 'Mavi', oemName: 'Demir Mavi (Iron Blue RQH)', hex: '#0d42c4' },
      { oemName: 'Buzul Beyazı (369)', hex: '#f1f4f8' },
    ),
    defaultDrlHex: '#eef7ff',
  },

  // ==================== SÜPER, HYPERCAR & MUSCLE EFSANELERİ ====================
  {
    id: 'lambo-svj',
    seriesGroup: 'super_hyper',
    chassisCode: 'SVJ',
    shortLabel: 'Aventador SVJ',
    fullName: 'Lamborghini Aventador SVJ LP770-4',
    year: 2019,
    bodyStyle: 'coupe',
    engineCode: 'L539 V12',
    engineLabel: '6.5L NA V12',
    engineLayout: 'v12',
    horsepower: 770,
    redlineRpm: 8500,
    lengthMeters: 4.94,
    proportions: { scaleX: 1.08, scaleY: 0.78, scaleZ: 1.02 },
    headlightStyle: 'hex_drl',
    grilleStyle: 'modern_wide',
    rearWingStyle: 'gt_mid',
    exhaustStyle: 'center_dual',
    hoodPowerdome: false,
    carbonRoof: true,
    fenderFlareBoost: 0.06,
    modelCandidates: [
      { url: './models/lambo_aventador_svj.glb', name: 'lambo_aventador_svj.glb' },
    ],
    paints: makePalette(
      { oemName: 'Nero Nemesis', hex: '#0c0f15' },
      { name: 'Yeşil', oemName: 'Verde Alceo', hex: '#28a428' },
      { name: 'Mavi', oemName: 'Blu Cepheus', hex: '#1246a8' },
      { oemName: 'Bianco Isis', hex: '#f0f3f7' },
    ),
    defaultDrlHex: '#f2f8ff',
  },
  {
    id: 'ferrari-488',
    seriesGroup: 'super_hyper',
    chassisCode: '488',
    shortLabel: 'Ferrari 488 Pista',
    fullName: 'Ferrari 488 Pista',
    year: 2019,
    bodyStyle: 'coupe',
    engineCode: 'F154CD',
    engineLabel: '3.9L Twin-Turbo V8',
    engineLayout: 'v8_tt',
    horsepower: 720,
    redlineRpm: 8000,
    lengthMeters: 4.61,
    proportions: { scaleX: 1.04, scaleY: 0.82, scaleZ: 0.95 },
    headlightStyle: 'l_drl',
    grilleStyle: 'modern_wide',
    rearWingStyle: 'lip',
    exhaustStyle: 'dual_oval',
    hoodPowerdome: false,
    carbonRoof: false,
    fenderFlareBoost: 0.04,
    modelCandidates: [{ url: './models/ferrari_488_pista.glb', name: 'ferrari_488_pista.glb' }],
    paints: makePalette(
      { oemName: 'Nero Daytona', hex: '#0d1016' },
      { name: 'Kırmızı', oemName: 'Rosso Corsa', hex: '#c8101c' },
      { name: 'Sarı', oemName: 'Giallo Modena', hex: '#e2b810' },
      { oemName: 'Bianco Avus', hex: '#f1f4f7' },
    ),
    defaultDrlHex: '#f4f9ff',
  },
  {
    id: 'ferrari-f40',
    seriesGroup: 'super_hyper',
    chassisCode: 'F40',
    shortLabel: 'Ferrari F40',
    fullName: 'Ferrari F40',
    year: 1987,
    bodyStyle: 'coupe',
    engineCode: 'F120A',
    engineLabel: '2.9L Twin-Turbo V8',
    engineLayout: 'v8_tt',
    horsepower: 478,
    redlineRpm: 7750,
    lengthMeters: 4.36,
    proportions: { scaleX: 1.04, scaleY: 0.78, scaleZ: 0.9 },
    headlightStyle: 'quad_round',
    grilleStyle: 'classic_wide',
    rearWingStyle: 'dtm_tall',
    exhaustStyle: 'center_dual',
    hoodPowerdome: false,
    carbonRoof: false,
    fenderFlareBoost: 0.05,
    modelCandidates: [{ url: './models/ferrari_f40.glb', name: 'ferrari_f40.glb' }],
    paints: makePalette(
      { oemName: 'Nero Stellato', hex: '#0d1016' },
      { name: 'Kırmızı', oemName: 'Rosso Corsa (1987)', hex: '#cc1018' },
      { name: 'Sarı', oemName: 'Giallo Fly', hex: '#e4b814' },
      { oemName: 'Bianco Fuji', hex: '#f0f3f7' },
    ),
    defaultDrlHex: '#ffe2a6',
  },
  {
    id: 'bugatti-chiron',
    seriesGroup: 'super_hyper',
    chassisCode: 'W16',
    shortLabel: 'Chiron Super Sport',
    fullName: 'Bugatti Chiron Super Sport',
    year: 2022,
    bodyStyle: 'coupe',
    engineCode: '8.0 W16',
    engineLabel: '8.0L Quad-Turbo W16',
    engineLayout: 'w16',
    horsepower: 1600,
    redlineRpm: 7100,
    lengthMeters: 4.8,
    proportions: { scaleX: 1.08, scaleY: 0.84, scaleZ: 0.99 },
    headlightStyle: 'hex_drl',
    grilleStyle: 'modern_wide',
    rearWingStyle: 'lip',
    exhaustStyle: 'quad_m',
    hoodPowerdome: false,
    carbonRoof: true,
    fenderFlareBoost: 0.06,
    modelCandidates: [{ url: './models/bugatti_chiron_ss.glb', name: 'bugatti_chiron_ss.glb' }],
    paints: makePalette(
      { oemName: 'Nocturne Black', hex: '#0b0e14' },
      { name: 'Kırmızı', oemName: 'Italian Red Carbon', hex: '#a8121c' },
      { name: 'Mavi', oemName: 'French Racing Blue', hex: '#1452c4' },
      { oemName: 'Glacier White Pearl', hex: '#f1f4f9' },
    ),
    defaultDrlHex: '#f0f8ff',
  },
  {
    id: 'mustang-gt500',
    seriesGroup: 'super_hyper',
    chassisCode: 'GT500',
    shortLabel: 'Shelby GT500',
    fullName: 'Ford Mustang Shelby GT500',
    year: 2020,
    bodyStyle: 'coupe',
    engineCode: 'Predator 5.2',
    engineLabel: '5.2L Supercharged V8',
    engineLayout: 'v8_tt',
    horsepower: 760,
    redlineRpm: 7500,
    lengthMeters: 4.81,
    proportions: { scaleX: 1.0, scaleY: 0.92, scaleZ: 0.99 },
    headlightStyle: 'l_drl',
    grilleStyle: 'modern_wide',
    rearWingStyle: 'gt_mid',
    exhaustStyle: 'quad_m',
    hoodPowerdome: true,
    carbonRoof: false,
    fenderFlareBoost: 0.05,
    modelCandidates: [
      { url: './models/mustang_shelby_gt500.glb', name: 'mustang_shelby_gt500.glb' },
    ],
    paints: makePalette(
      { oemName: 'Shadow Black', hex: '#0c0f15' },
      { name: 'Kırmızı', oemName: 'Rapid Red Metallic', hex: '#a81220' },
      { name: 'Mavi', oemName: 'Ford Performance Blue', hex: '#1246a6' },
      { oemName: 'Oxford White', hex: '#f0f3f7' },
    ),
    defaultDrlHex: '#eef6ff',
  },
] as const;

export function getCarBrand(car: BmwCarSpec): BrandId {
  if (car.id === 'tofas-sahin') return 'tofas';
  if (car.id.startsWith('vw-')) return 'vw';
  if (car.id === 'clio-13tce') return 'renault';
  if (car.id === 'lambo-svj') return 'lambo';
  if (car.id === 'ferrari-488' || car.id === 'ferrari-f40') return 'ferrari';
  if (car.id === 'bugatti-chiron') return 'bugatti';
  if (car.id === 'mustang-gt500') return 'muscle';
  if (car.seriesGroup === 'mb_e' || car.seriesGroup === 'mb_amg') return 'mercedes';
  if (car.seriesGroup === 'audi_rs6') return 'audi';
  if (car.seriesGroup === 'porsche_911') return 'porsche';
  if (car.seriesGroup === 'jdm') return 'jdm';
  return 'bmw';
}

export interface ExhaustTipSpec {
  position: [number, number, number];
  direction: [number, number, number];
  scale: number;
}

/**
 * Returns real-photo-calibrated exhaust outlet coordinates in normalized car space
 * (front = +Z, rear = -Z, ground = Y=0) seated directly inside each muffler opening!
 */
export function getCarExhaustTips(car: BmwCarSpec): ExhaustTipSpec[] {
  const halfLen = car.lengthMeters * 0.5;
  // Seat flame base directly inside the actual lower diffuser pipe openings (zero detached gap!)
  const rearZ = -halfLen + 0.13;
  const lowY = car.id === 'g63-amg' ? 0.34 : 0.28;

  switch (car.exhaustStyle) {
    case 'center_dual': {
      const cy = car.id === 'lambo-svj' ? 0.56 : car.id === 'ferrari-f40' ? 0.34 : 0.28;
      const sx = car.id === 'lambo-svj' ? 0.145 : 0.082;
      return [
        { position: [-sx, cy, -halfLen + 0.08], direction: [0, 0, -1], scale: 1.08 },
        { position: [sx, cy, -halfLen + 0.08], direction: [0, 0, -1], scale: 1.08 },
      ];
    }
    case 'center_gtr':
      return [
        { position: [0, 0.28, -halfLen + 0.12], direction: [0, 0, -1], scale: 1.32 },
      ];
    case 'side_dual':
      // Mercedes-AMG G63 signature dual side-exit pipes under both rear doors!
      return [
        { position: [0.94, lowY, -0.56], direction: [1, 0, -0.25], scale: 0.92 },
        { position: [0.94, lowY, -0.72], direction: [1, 0, -0.25], scale: 0.92 },
        { position: [-0.94, lowY, -0.56], direction: [-1, 0, -0.25], scale: 0.92 },
        { position: [-0.94, lowY, -0.72], direction: [-1, 0, -0.25], scale: 0.92 },
      ];
    case 'dual_oval':
      return [
        { position: [-0.55, 0.27, rearZ], direction: [0, 0, -1], scale: 1.12 },
        { position: [0.55, 0.27, rearZ], direction: [0, 0, -1], scale: 1.12 },
      ];
    case 'jdm_single':
      // 1998 Stock Toyota Supra RZ, Skyline R34 GT-R, & Tofaş Doğan SLX authentic single rear exhaust exit!
      if (car.id === 'supra-mk4') {
        return [
          { position: [0.53, 0.29, -halfLen + 0.1], direction: [0.06, 0.02, -1], scale: 1.22 },
        ];
      }
      if (car.id === 'tofas-sahin') {
        return [
          { position: [-0.46, 0.24, -halfLen + 0.1], direction: [0, 0, -1], scale: 0.96 },
        ];
      }
      if (car.id === 'clio-13tce') {
        return [
          { position: [-0.44, 0.24, -halfLen + 0.1], direction: [0, 0, -1], scale: 0.95 },
        ];
      }
      return [
        { position: [0.53, 0.25, rearZ], direction: [0.1, 0.04, -1], scale: 1.3 },
      ];
    case 'twin_right':
      // Mazda RX-7 Spirit R FD3S authentic right-rear twin-tip muffler!
      return [
        { position: [-0.45, 0.25, rearZ], direction: [0, 0, -1], scale: 0.92 },
        { position: [-0.55, 0.25, rearZ], direction: [0, 0, -1], scale: 0.92 },
      ];
    case 'jdm_dual':
      return [
        { position: [-0.5, 0.26, rearZ], direction: [0, 0, -1], scale: 1.12 },
        { position: [0.5, 0.26, rearZ], direction: [0, 0, -1], scale: 1.12 },
      ];
    case 'twin_left':
      return [
        { position: [0.44, 0.26, rearZ], direction: [0, 0, -1], scale: 0.92 },
        { position: [0.56, 0.26, rearZ], direction: [0, 0, -1], scale: 0.92 },
      ];
    case 'quad_m':
    default:
      return [
        { position: [-0.6, 0.27, rearZ], direction: [0, 0, -1], scale: 0.88 },
        { position: [-0.46, 0.27, rearZ], direction: [0, 0, -1], scale: 0.88 },
        { position: [0.46, 0.27, rearZ], direction: [0, 0, -1], scale: 0.88 },
        { position: [0.6, 0.27, rearZ], direction: [0, 0, -1], scale: 0.88 },
      ];
  }
}

export function getCarById(id: BmwCarId): BmwCarSpec {
  return BMW_FLEET.find((c) => c.id === id) ?? BMW_FLEET.find((c) => c.id === 'e60-m5')!;
}

export function getCarPaintById(car: BmwCarSpec, paintId: PaintId): PaintOption {
  return car.paints.find((p) => p.id === paintId) ?? car.paints[0];
}
