import { describe, expect, it } from 'vitest';
import { getCarById } from './bmwFleet';
import { getCarDrivetrain } from './carDrivetrains';
import { computeTunedPerformance, resolvePaintMaterialParams } from './tuningConfig';

describe('Stage 1 / 2 / 3 Tuning & Paint Finish Engine', () => {
  it('scales HP, Torque, Vmax, and 0-100 progressively from Stock to Stage 3', () => {
    const e60 = getCarById('e60-m5');
    const base = getCarDrivetrain('e60-m5');
    const st0 = computeTunedPerformance(e60, base, 'stock');
    const st1 = computeTunedPerformance(e60, base, 'stage1');
    const st2 = computeTunedPerformance(e60, base, 'stage2');
    const st3 = computeTunedPerformance(e60, base, 'stage3');

    expect(st0.horsepower).toBe(e60.horsepower);
    expect(st1.horsepower).toBeGreaterThan(st0.horsepower);
    expect(st2.horsepower).toBeGreaterThan(st1.horsepower);
    expect(st3.horsepower).toBeGreaterThan(st2.horsepower);
    expect(st3.drivetrain.topSpeedKmh).toBeGreaterThan(st0.drivetrain.topSpeedKmh);
    expect(st3.drivetrain.zeroToHundredSec).toBeLessThan(st0.drivetrain.zeroToHundredSec);
    expect(st3.hasTurboBov).toBe(true);
    expect(st3.drivetrain.gearTopSpeeds.at(-1)!).toBeGreaterThanOrEqual(st3.drivetrain.topSpeedKmh);
  });

  it('gives Tofaş Doğan SLX a dramatic Turbo Swap build on Stage 3 (>250 HP)', () => {
    const tofas = getCarById('tofas-sahin');
    const base = getCarDrivetrain('tofas-sahin');
    const st3 = computeTunedPerformance(tofas, base, 'stage3');
    expect(st3.horsepower).toBeGreaterThanOrEqual(250);
    expect(st3.drivetrain.topSpeedKmh).toBeGreaterThanOrEqual(235);
    expect(st3.hasTurboBov).toBe(true);
  });

  it('matches exact user-specified Renault Clio 1.3 TCe progression: Stock 130 -> Stg1 180 -> Stg2 220 -> Stg3 300 HP', () => {
    const clio = getCarById('clio-13tce');
    const base = getCarDrivetrain('clio-13tce');
    expect(computeTunedPerformance(clio, base, 'stock').horsepower).toBe(130);
    expect(computeTunedPerformance(clio, base, 'stage1').horsepower).toBe(180);
    expect(computeTunedPerformance(clio, base, 'stage2').horsepower).toBe(220);
    const st3 = computeTunedPerformance(clio, base, 'stage3');
    expect(st3.horsepower).toBe(300);
    expect(st3.drivetrain.topSpeedKmh).toBe(274);
    expect(st3.hasTurboBov).toBe(true);
  });

  it('transforms paint roughness/metalness cleanly for Gloss, Satin, Matte, and Chrome finishes', () => {
    const paint = getCarById('e60-m5').paints[0];
    const matte = resolvePaintMaterialParams(paint, 'matte', '#ff1144');
    const chrome = resolvePaintMaterialParams(paint, 'chrome', null);
    expect(matte.hex).toBe('#ff1144');
    expect(matte.roughness).toBeGreaterThan(0.55);
    expect(matte.clearcoat).toBeLessThan(0.15);
    expect(chrome.metalness).toBeGreaterThan(0.95);
    expect(chrome.roughness).toBeLessThan(0.1);
  });
});
