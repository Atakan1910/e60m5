import { describe, expect, it } from 'vitest';
import { BMW_FLEET, getCarById } from './bmwFleet';
import { computeEngineFiringFrequency } from '../audio/v10EngineAudio';
import { useConfiguratorStore } from '../store/useConfiguratorStore';

describe('BMW M 10-Car Garage Registry & Multi-Engine Math', () => {
  it('contains all 10 requested BMW M chassis (E30..G80 M3 & E39..F90 M5)', () => {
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
    ]);
    for (const car of BMW_FLEET) {
      expect(car.paints).toHaveLength(4);
      expect(car.modelCandidates.length).toBeGreaterThanOrEqual(2);
      expect(car.redlineRpm).toBeGreaterThanOrEqual(7000);
      expect(car.lengthMeters).toBeGreaterThan(4.2);
    }
  });

  it('computes distinct 4-stroke firing frequencies across I4, I6, V8, and V10 engines', () => {
    expect(computeEngineFiringFrequency(6000, 'i4', 7250)).toBeCloseTo(200, 1);
    expect(computeEngineFiringFrequency(6000, 'i6', 8000)).toBeCloseTo(300, 1);
    expect(computeEngineFiringFrequency(6000, 'v8_na', 8400)).toBeCloseTo(400, 1);
    expect(computeEngineFiringFrequency(6000, 'v10', 8250)).toBeCloseTo(500, 1);
  });

  it('switches cars cleanly via store.selectCar, resetting panels and applying car DRL defaults', () => {
    const store = useConfiguratorStore.getState();
    store.toggleHood();
    store.toggleDoor('frontLeft');
    store.setSeatedSeat('driver');

    store.selectCar('e30-m3');
    const state = useConfiguratorStore.getState();
    expect(state.activeCarId).toBe('e30-m3');
    expect(state.hoodOpen).toBe(false);
    expect(state.doors.frontLeft).toBe(false);
    expect(state.seatedSeat).toBe('none');
    expect(state.angelEyesColor).toBe(getCarById('e30-m3').defaultDrlHex);

    store.selectCar('e60-m5');
    expect(useConfiguratorStore.getState().activeCarId).toBe('e60-m5');
  });
});
