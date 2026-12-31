import { describe, expect, it } from 'vitest';
import { BMW_FLEET } from './bmwFleet';
import {
  CAR_DRIVETRAINS,
  getCarDrivetrain,
  getDrivetrainHandlingProfile,
} from './carDrivetrains';
import { stepDrivingPhysics } from '../audio/v10EngineAudio';

describe('Car Drivetrains — Authentic Transmissions, Gear Ratios & Top Speeds (48 Cars)', () => {
  it('defines valid factory gear curves, top speeds, and 0-100 benchmarks for every single car in BMW_FLEET', () => {
    expect(Object.keys(CAR_DRIVETRAINS)).toHaveLength(BMW_FLEET.length);

    for (const car of BMW_FLEET) {
      const dt = getCarDrivetrain(car.id);
      expect(dt.transmissionLabel.length).toBeGreaterThan(3);
      expect(['RWD', 'AWD', 'FWD']).toContain(dt.driveLayout);
      expect(dt.gearTopSpeeds.length).toBeGreaterThanOrEqual(4);
      expect(dt.gearTopSpeeds.length).toBeLessThanOrEqual(9);
      expect(dt.topSpeedKmh).toBeGreaterThanOrEqual(160);
      expect(dt.topSpeedKmh).toBeLessThanOrEqual(car.id === 'bugatti-chiron' ? 1500 : 450);
      expect(dt.zeroToHundredSec).toBeGreaterThanOrEqual(2.2);
      expect(dt.zeroToHundredSec).toBeLessThanOrEqual(13.5);

      // Every gear's top speed must strictly increase
      for (let i = 1; i < dt.gearTopSpeeds.length; i++) {
        expect(dt.gearTopSpeeds[i]).toBeGreaterThan(dt.gearTopSpeeds[i - 1]);
      }
      // Highest gear gearing must cover authentic top speed
      expect(dt.gearTopSpeeds[dt.gearTopSpeeds.length - 1]).toBeGreaterThanOrEqual(dt.topSpeedKmh);
    }
  });

  it('respects authentic gear counts & Vmax differences across cars (W124 4-spd vs E60 7-spd vs W213 9-spd vs G63 240 km/h)', () => {
    const runFullPull = (carId: (typeof BMW_FLEET)[number]['id']) => {
      const car = BMW_FLEET.find((c) => c.id === carId)!;
      const dt = getCarDrivetrain(carId);
      let state = { rpm: 1200, speedKmh: 10, gear: 1, flameTrigger: 0 };
      let maxGearSeen = 1;
      for (let i = 0; i < 900; i++) {
        state = stepDrivingPhysics(state, 'highway', true, 0.05, car.redlineRpm, car.horsepower, true, false, dt);
        if (state.gear > maxGearSeen) maxGearSeen = state.gear;
      }
      return { maxGearSeen, finalSpeed: Math.round(state.speedKmh), expectedTop: dt.topSpeedKmh };
    };

    const w124 = runFullPull('w124-500e');
    expect(w124.maxGearSeen).toBe(4);
    expect(w124.finalSpeed).toBe(258);

    const g63 = runFullPull('g63-amg');
    expect(g63.maxGearSeen).toBeGreaterThanOrEqual(8);
    expect(g63.finalSpeed).toBe(240);

    const e60 = runFullPull('e60-m5');
    expect(e60.maxGearSeen).toBe(7);
    expect(e60.finalSpeed).toBe(330);

    const r35 = runFullPull('gtr-r35');
    expect(r35.maxGearSeen).toBe(6);
    expect(r35.finalSpeed).toBe(320);

    const e30 = runFullPull('e30-m3');
    expect(e30.maxGearSeen).toBe(5);
    expect(e30.finalSpeed).toBe(235);

    const tofas = runFullPull('tofas-sahin');
    expect(tofas.maxGearSeen).toBe(5);
    expect(tofas.finalSpeed).toBe(165);

    const t5 = runFullPull('vw-t5');
    expect(t5.maxGearSeen).toBe(6);
    expect(t5.finalSpeed).toBe(191);

    const clio = runFullPull('clio-13tce');
    expect(clio.maxGearSeen).toBeGreaterThanOrEqual(6);
    expect(clio.finalSpeed).toBe(200);

    const svj = runFullPull('lambo-svj');
    expect(svj.maxGearSeen).toBe(7);
    expect(svj.finalSpeed).toBe(350);

    const chiron = runFullPull('bugatti-chiron');
    expect(chiron.maxGearSeen).toBe(7);
    expect(chiron.finalSpeed).toBe(1500);

    // Verify authentic RWD / AWD / FWD drivetrain characters
    expect(getCarDrivetrain('e60-m5').driveLayout).toBe('RWD');
    expect(getCarDrivetrain('rs6-c8').driveLayout).toBe('AWD');
    expect(getCarDrivetrain('civic-fl5').driveLayout).toBe('FWD');
    expect(getDrivetrainHandlingProfile('AWD').launchTractionMult).toBeGreaterThan(
      getDrivetrainHandlingProfile('FWD').launchTractionMult,
    );
    expect(getDrivetrainHandlingProfile('RWD').throttleOversteerGain).toBeGreaterThan(
      getDrivetrainHandlingProfile('FWD').throttleOversteerGain,
    );
  });
});
