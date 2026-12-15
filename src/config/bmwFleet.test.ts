import { describe, expect, it } from 'vitest';
import { BMW_FLEET, getCarBrand, getCarById, getCarExhaustTips } from './bmwFleet';
import { computeEngineFiringFrequency } from '../audio/v10EngineAudio';
import { useConfiguratorStore } from '../store/useConfiguratorStore';

describe('50-Car Multi-Brand Performance Garage Registry & Multi-Engine Math', () => {
  it('contains all 50 cars across 10 series (BMW, Mercedes, Audi, Porsche, JDM, TR Icons, Super & Muscle)', () => {
    expect(BMW_FLEET).toHaveLength(50);
    const ids = BMW_FLEET.map((c) => c.id);
    expect(ids).toEqual([
      'e30-m3',
      'e36-m3',
      'e46-m3',
      'e92-m3',
      'f80-m3',
      'g80-m3',
      'e39-m5',
      'e60-m5',
      'f10-m5',
      'f90-m5',
      'w124-500e',
      'w210-e55',
      'w211-e55',
      'w212-e63',
      'w213-e63',
      'w214-e53',
      'rs6-c5',
      'rs6-c6',
      'rs6-c7',
      'rs6-c8',
      'f87-m2',
      'f82-m4',
      'g82-m4',
      'f92-m8',
      'w204-c63',
      'w205-c63',
      'amg-gtr',
      'g63-amg',
      'porsche-964',
      'porsche-993',
      'porsche-997',
      'porsche-991',
      'porsche-992',
      'gtr-r34',
      'gtr-r35',
      'supra-mk4',
      'rx7-fd',
      'evo9-mr',
      'civic-fl5',
      'tofas-sahin',
      'vw-t5',
      'vw-golf7',
      'vw-arteon',
      'vw-cc',
      'clio-13tce',
      'lambo-svj',
      'ferrari-488',
      'ferrari-f40',
      'bugatti-chiron',
      'mustang-gt500',
    ]);
    for (const car of BMW_FLEET) {
      expect(car.paints).toHaveLength(4);
      expect(car.modelCandidates.length).toBeGreaterThanOrEqual(1);
      expect(car.modelCandidates[0].url).toMatch(/^\.\/models\/.+\.glb$/);
      expect(car.redlineRpm).toBeGreaterThanOrEqual(5000);
      expect(car.lengthMeters).toBeGreaterThan(4.0);
      expect(getCarExhaustTips(car).length).toBeGreaterThanOrEqual(1);
    }
  });

  it('resolves authentic brand identities and specialized exhaust tip layouts', () => {
    expect(getCarBrand(getCarById('g82-m4'))).toBe('bmw');
    expect(getCarBrand(getCarById('g63-amg'))).toBe('mercedes');
    expect(getCarBrand(getCarById('rs6-c8'))).toBe('audi');
    expect(getCarBrand(getCarById('porsche-992'))).toBe('porsche');
    expect(getCarBrand(getCarById('rx7-fd'))).toBe('jdm');
    expect(getCarBrand(getCarById('tofas-sahin'))).toBe('tofas');
    expect(getCarBrand(getCarById('vw-t5'))).toBe('vw');
    expect(getCarBrand(getCarById('vw-golf7'))).toBe('vw');
    expect(getCarBrand(getCarById('vw-arteon'))).toBe('vw');
    expect(getCarBrand(getCarById('vw-cc'))).toBe('vw');
    expect(getCarById('vw-arteon').horsepower).toBe(240);
    expect(getCarById('vw-arteon').redlineRpm).toBe(5000);
    expect(getCarById('vw-cc').horsepower).toBe(170);
    expect(getCarById('vw-cc').redlineRpm).toBe(5000);
    expect(getCarBrand(getCarById('clio-13tce'))).toBe('renault');
    expect(getCarBrand(getCarById('lambo-svj'))).toBe('lambo');
    expect(getCarBrand(getCarById('ferrari-488'))).toBe('ferrari');
    expect(getCarBrand(getCarById('ferrari-f40'))).toBe('ferrari');
    expect(getCarBrand(getCarById('bugatti-chiron'))).toBe('bugatti');
    expect(getCarBrand(getCarById('mustang-gt500'))).toBe('muscle');

    // G63 has side-exit dual exhausts on both flanks
    const g63Tips = getCarExhaustTips(getCarById('g63-amg'));
    expect(g63Tips).toHaveLength(4);
    expect(Math.abs(g63Tips[0].direction[0])).toBeGreaterThan(0.8);

    // Porsche 992 GT3 RS has twin center exhausts
    const gt3Tips = getCarExhaustTips(getCarById('porsche-992'));
    expect(gt3Tips).toHaveLength(2);
    expect(Math.abs(gt3Tips[0].position[0])).toBeLessThan(0.2);
  });

  it('computes distinct firing frequencies across I4, I4T, I6, Flat-6, V6 TT, V8, V10, V12, W16, and Rotary engines', () => {
    expect(computeEngineFiringFrequency(6000, 'i4', 7250)).toBeCloseTo(200, 1);
    expect(computeEngineFiringFrequency(6000, 'i4_t', 7000)).toBeCloseTo(200, 1);
    expect(computeEngineFiringFrequency(6000, 'i6', 8000)).toBeCloseTo(300, 1);
    expect(computeEngineFiringFrequency(6000, 'flat6', 9000)).toBeCloseTo(300, 1);
    expect(computeEngineFiringFrequency(6000, 'v6_tt', 7100)).toBeCloseTo(300, 1);
    expect(computeEngineFiringFrequency(6000, 'v8_na', 8400)).toBeCloseTo(400, 1);
    expect(computeEngineFiringFrequency(6000, 'v10', 8250)).toBeCloseTo(500, 1);
    expect(computeEngineFiringFrequency(6000, 'v12', 8500)).toBeCloseTo(600, 1);
    expect(computeEngineFiringFrequency(6000, 'w16', 7100)).toBeCloseTo(800, 1);
    expect(computeEngineFiringFrequency(6000, 'rotary', 8500)).toBeCloseTo(200, 1);
  });

  it('switches cars cleanly via store.selectCar, resetting panels and applying car DRL defaults', () => {
    const store = useConfiguratorStore.getState();
    store.toggleHood();
    store.toggleDoor('frontLeft');
    store.setSeatedSeat('driver');

    store.selectCar('porsche-992');
    const state = useConfiguratorStore.getState();
    expect(state.activeCarId).toBe('porsche-992');
    expect(state.hoodOpen).toBe(false);
    expect(state.doors.frontLeft).toBe(false);
    expect(state.seatedSeat).toBe('none');
    expect(state.angelEyesColor).toBe(getCarById('porsche-992').defaultDrlHex);

    store.selectCar('e60-m5');
    expect(useConfiguratorStore.getState().activeCarId).toBe('e60-m5');
  });
});
