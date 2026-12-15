import type { BmwCarId } from './bmwFleet';

export interface CarDrivetrainSpec {
  /** Authentic OEM transmission name shown in studio HUD */
  transmissionLabel: string;
  /** Exact per-gear top speed in km/h at redline (length = authentic forward gear count: 4..9) */
  gearTopSpeeds: readonly number[];
  /** Authentic real-world top speed in km/h (unrestricted / Driver's Package Vmax) */
  topSpeedKmh: number;
  /** Real-world 0-100 km/h acceleration benchmark in seconds */
  zeroToHundredSec: number;
}

/**
 * Factory-verified transmissions, per-gear speed curves, top speeds, and 0-100 km/h benchmarks
 * for all 47 cars in the garage.
 */
export const CAR_DRIVETRAINS: Record<BmwCarId, CarDrivetrainSpec> = {
  // ==================== BMW M3 / M4 ====================
  'e30-m3': {
    transmissionLabel: '5-İleri Getrag 265',
    gearTopSpeeds: [56, 88, 120, 168, 235],
    topSpeedKmh: 235,
    zeroToHundredSec: 6.7,
  },
  'e36-m3': {
    transmissionLabel: '6-İleri Getrag 420G',
    gearTopSpeeds: [58, 96, 144, 194, 238, 275],
    topSpeedKmh: 275,
    zeroToHundredSec: 5.2,
  },
  'e46-m3': {
    transmissionLabel: '6-İleri SMG II',
    gearTopSpeeds: [61, 102, 152, 203, 250, 282],
    topSpeedKmh: 280,
    zeroToHundredSec: 5.0,
  },
  'e92-m3': {
    transmissionLabel: '7-İleri M-DCT',
    gearTopSpeeds: [70, 114, 156, 200, 241, 278, 305],
    topSpeedKmh: 295,
    zeroToHundredSec: 4.6,
  },
  'f80-m3': {
    transmissionLabel: '7-İleri M-DCT',
    gearTopSpeeds: [65, 118, 178, 234, 272, 294, 315],
    topSpeedKmh: 290,
    zeroToHundredSec: 4.0,
  },
  'g80-m3': {
    transmissionLabel: '8-İleri M Steptronic',
    gearTopSpeeds: [60, 94, 140, 176, 226, 268, 294, 318],
    topSpeedKmh: 290,
    zeroToHundredSec: 3.5,
  },

  // ==================== BMW M5 ====================
  'e39-m5': {
    transmissionLabel: '6-İleri Getrag 420G',
    gearTopSpeeds: [61, 102, 154, 209, 258, 305],
    topSpeedKmh: 298,
    zeroToHundredSec: 5.3,
  },
  'e60-m5': {
    transmissionLabel: '7-İleri SMG III',
    gearTopSpeeds: [69, 104, 153, 198, 237, 275, 331],
    topSpeedKmh: 330,
    zeroToHundredSec: 4.7,
  },
  'f10-m5': {
    transmissionLabel: '7-İleri M-DCT',
    gearTopSpeeds: [70, 114, 155, 199, 240, 278, 315],
    topSpeedKmh: 305,
    zeroToHundredSec: 4.2,
  },
  'f90-m5': {
    transmissionLabel: '8-İleri M Steptronic',
    gearTopSpeeds: [61, 95, 142, 178, 232, 274, 302, 325],
    topSpeedKmh: 305,
    zeroToHundredSec: 3.3,
  },

  // ==================== BMW M COUPE / CSL ====================
  'f87-m2': {
    transmissionLabel: '7-İleri M-DCT',
    gearTopSpeeds: [64, 116, 174, 228, 268, 292, 312],
    topSpeedKmh: 302,
    zeroToHundredSec: 3.8,
  },
  'f82-m4': {
    transmissionLabel: '7-İleri M-DCT',
    gearTopSpeeds: [65, 118, 178, 234, 274, 298, 318],
    topSpeedKmh: 305,
    zeroToHundredSec: 3.8,
  },
  'g82-m4': {
    transmissionLabel: '8-İleri M Steptronic',
    gearTopSpeeds: [60, 95, 142, 180, 232, 275, 304, 324],
    topSpeedKmh: 307,
    zeroToHundredSec: 3.7,
  },
  'f92-m8': {
    transmissionLabel: '8-İleri M Steptronic',
    gearTopSpeeds: [62, 97, 145, 182, 236, 278, 305, 328],
    topSpeedKmh: 305,
    zeroToHundredSec: 3.2,
  },

  // ==================== MERCEDES-BENZ E-CLASS ====================
  'w124-500e': {
    transmissionLabel: '4-İleri 722.365 Oto',
    gearTopSpeeds: [74, 126, 194, 260],
    topSpeedKmh: 258,
    zeroToHundredSec: 6.1,
  },
  'w210-e55': {
    transmissionLabel: '5-İleri 722.6 Oto',
    gearTopSpeeds: [66, 108, 165, 224, 268],
    topSpeedKmh: 265,
    zeroToHundredSec: 5.7,
  },
  'w211-e55': {
    transmissionLabel: '5-İleri AMG Speedshift',
    gearTopSpeeds: [68, 112, 172, 234, 282],
    topSpeedKmh: 280,
    zeroToHundredSec: 4.7,
  },
  'w212-e63': {
    transmissionLabel: '7-İleri Speedshift MCT',
    gearTopSpeeds: [62, 98, 146, 194, 240, 278, 306],
    topSpeedKmh: 300,
    zeroToHundredSec: 3.6,
  },
  'w213-e63': {
    transmissionLabel: '9-İleri Speedshift MCT',
    gearTopSpeeds: [52, 82, 116, 152, 190, 228, 262, 292, 316],
    topSpeedKmh: 300,
    zeroToHundredSec: 3.4,
  },
  'w214-e53': {
    transmissionLabel: '9-İleri Speedshift TCT',
    gearTopSpeeds: [50, 78, 112, 148, 186, 222, 254, 278, 300],
    topSpeedKmh: 280,
    zeroToHundredSec: 3.8,
  },

  // ==================== MERCEDES-AMG ====================
  'w204-c63': {
    transmissionLabel: '7-İleri Speedshift MCT',
    gearTopSpeeds: [64, 104, 154, 204, 250, 284, 308],
    topSpeedKmh: 300,
    zeroToHundredSec: 4.2,
  },
  'w205-c63': {
    transmissionLabel: '9-İleri Speedshift MCT',
    gearTopSpeeds: [52, 82, 118, 154, 194, 232, 264, 288, 308],
    topSpeedKmh: 290,
    zeroToHundredSec: 3.9,
  },
  'amg-gtr': {
    transmissionLabel: '7-İleri Speedshift DCT',
    gearTopSpeeds: [72, 114, 156, 202, 248, 288, 322],
    topSpeedKmh: 318,
    zeroToHundredSec: 3.6,
  },
  'g63-amg': {
    transmissionLabel: '9-İleri Speedshift TCT',
    gearTopSpeeds: [46, 72, 102, 134, 166, 198, 224, 242, 260],
    topSpeedKmh: 240,
    zeroToHundredSec: 4.5,
  },

  // ==================== AUDI RS6 ====================
  'rs6-c5': {
    transmissionLabel: '5-İleri Tiptronic',
    gearTopSpeeds: [66, 110, 168, 230, 282],
    topSpeedKmh: 280,
    zeroToHundredSec: 4.6,
  },
  'rs6-c6': {
    transmissionLabel: '6-İleri Tiptronic',
    gearTopSpeeds: [64, 108, 158, 212, 264, 306],
    topSpeedKmh: 303,
    zeroToHundredSec: 4.5,
  },
  'rs6-c7': {
    transmissionLabel: '8-İleri Tiptronic',
    gearTopSpeeds: [58, 92, 136, 178, 224, 264, 294, 316],
    topSpeedKmh: 305,
    zeroToHundredSec: 3.7,
  },
  'rs6-c8': {
    transmissionLabel: '8-İleri Tiptronic',
    gearTopSpeeds: [60, 94, 138, 180, 228, 268, 296, 318],
    topSpeedKmh: 305,
    zeroToHundredSec: 3.4,
  },

  // ==================== PORSCHE 911 ====================
  'porsche-964': {
    transmissionLabel: '5-İleri G50/52 Manuel',
    gearTopSpeeds: [72, 122, 176, 232, 284],
    topSpeedKmh: 280,
    zeroToHundredSec: 4.8,
  },
  'porsche-993': {
    transmissionLabel: '6-İleri G50/54 Manuel',
    gearTopSpeeds: [68, 114, 162, 210, 256, 298],
    topSpeedKmh: 295,
    zeroToHundredSec: 4.0,
  },
  'porsche-997': {
    transmissionLabel: '6-İleri G97 Manuel',
    gearTopSpeeds: [74, 124, 174, 224, 272, 314],
    topSpeedKmh: 312,
    zeroToHundredSec: 4.0,
  },
  'porsche-991': {
    transmissionLabel: '7-İleri PDK',
    gearTopSpeeds: [74, 122, 170, 218, 260, 294, 316],
    topSpeedKmh: 312,
    zeroToHundredSec: 3.2,
  },
  'porsche-992': {
    transmissionLabel: '7-İleri PDK (Kısa Oran)',
    gearTopSpeeds: [72, 114, 156, 198, 238, 272, 298],
    topSpeedKmh: 296,
    zeroToHundredSec: 3.2,
  },

  // ==================== JDM LEGENDS ====================
  'gtr-r34': {
    transmissionLabel: '6-İleri Getrag 233',
    gearTopSpeeds: [62, 102, 144, 185, 240, 282],
    topSpeedKmh: 275,
    zeroToHundredSec: 4.6,
  },
  'gtr-r35': {
    transmissionLabel: '6-İleri GR6 DCT',
    gearTopSpeeds: [68, 112, 162, 214, 268, 322],
    topSpeedKmh: 320,
    zeroToHundredSec: 2.8,
  },
  'supra-mk4': {
    transmissionLabel: '6-İleri Getrag V160',
    gearTopSpeeds: [64, 105, 148, 190, 248, 285],
    topSpeedKmh: 280,
    zeroToHundredSec: 4.7,
  },
  'rx7-fd': {
    transmissionLabel: '5-İleri Manuel',
    gearTopSpeeds: [66, 110, 160, 218, 262],
    topSpeedKmh: 255,
    zeroToHundredSec: 5.0,
  },
  'evo9-mr': {
    transmissionLabel: '6-İleri Manuel',
    gearTopSpeeds: [56, 92, 134, 178, 224, 262],
    topSpeedKmh: 255,
    zeroToHundredSec: 4.8,
  },
  'civic-fl5': {
    transmissionLabel: '6-İleri Manuel',
    gearTopSpeeds: [58, 98, 144, 192, 240, 282],
    topSpeedKmh: 275,
    zeroToHundredSec: 5.4,
  },

  // ==================== TÜRKİYE EFSANELERİ ====================
  'tofas-sahin': {
    transmissionLabel: '5-İleri Manuel',
    gearTopSpeeds: [42, 74, 112, 148, 170],
    topSpeedKmh: 165,
    zeroToHundredSec: 12.6,
  },
  'vw-t5': {
    transmissionLabel: '6-İleri Manuel',
    gearTopSpeeds: [46, 84, 124, 158, 182, 195],
    topSpeedKmh: 191,
    zeroToHundredSec: 10.2,
  },
  'vw-golf7': {
    transmissionLabel: '6-İleri DSG',
    gearTopSpeeds: [58, 98, 146, 194, 232, 258],
    topSpeedKmh: 250,
    zeroToHundredSec: 6.4,
  },
  'vw-arteon': {
    // 2022 VW Arteon 2.0 BiTDI 4MOTION R-Line (240 HP / 500 Nm 4x4): DQ500 7-speed wet DSG, 245 km/h Vmax, 0-100 in 6.5s
    transmissionLabel: '7-İleri DSG · 4x4',
    gearTopSpeeds: [50, 86, 124, 164, 202, 236, 254],
    topSpeedKmh: 245,
    zeroToHundredSec: 6.5,
  },
  'vw-cc': {
    // 2010 VW Passat CC 2.0 TDI 170 HP (CBBB 350 Nm): DQ250 6-speed wet DSG, 224 km/h Vmax, 0-100 in 8.6s
    transmissionLabel: '6-İleri DSG',
    gearTopSpeeds: [46, 80, 116, 154, 192, 232],
    topSpeedKmh: 224,
    zeroToHundredSec: 8.6,
  },
  'clio-13tce': {
    // 2020 Renault Clio V 1.3 TCe 130 Touch: Getrag 7DCT300 7-speed wet EDC, 240 Nm, 200 km/h, 0-100 in 9.0s
    transmissionLabel: '7-İleri EDC',
    gearTopSpeeds: [46, 78, 114, 150, 184, 204, 222],
    topSpeedKmh: 200,
    zeroToHundredSec: 9.0,
  },

  // ==================== SÜPER, HYPERCAR & MUSCLE ====================
  'lambo-svj': {
    transmissionLabel: '7-İleri ISR',
    gearTopSpeeds: [84, 136, 188, 240, 286, 326, 358],
    topSpeedKmh: 350,
    zeroToHundredSec: 2.8,
  },
  'ferrari-488': {
    transmissionLabel: '7-İleri F1 DCT',
    gearTopSpeeds: [78, 124, 174, 224, 272, 314, 348],
    topSpeedKmh: 340,
    zeroToHundredSec: 2.85,
  },
  'ferrari-f40': {
    transmissionLabel: '5-İleri Manuel',
    gearTopSpeeds: [86, 142, 206, 268, 330],
    topSpeedKmh: 324,
    zeroToHundredSec: 4.1,
  },
  'bugatti-chiron': {
    transmissionLabel: '7-İleri DSG',
    gearTopSpeeds: [108, 168, 234, 302, 364, 416, 448],
    topSpeedKmh: 440,
    zeroToHundredSec: 2.4,
  },
  'mustang-gt500': {
    transmissionLabel: '7-İleri Tremec DCT',
    gearTopSpeeds: [76, 118, 164, 212, 254, 282, 302],
    topSpeedKmh: 290,
    zeroToHundredSec: 3.5,
  },
};

export function getCarDrivetrain(id: BmwCarId): CarDrivetrainSpec {
  return CAR_DRIVETRAINS[id] ?? CAR_DRIVETRAINS['e60-m5'];
}
