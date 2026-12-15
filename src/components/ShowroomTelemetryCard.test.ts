import { describe, expect, it } from 'vitest';
import { BMW_FLEET, getCarById } from '../config/bmwFleet';
import { getCarDrivetrain } from '../config/carDrivetrains';
import { computeTunedPerformance } from '../config/tuningConfig';
import { SHOWROOM_BRAND_GROUPS } from './BrandEmblems';
import { computeVehicleTelemetryRatings } from './ShowroomTelemetryCard';

describe('AAA Showroom Brand Catalog & Telemetry Ratings', () => {
  it('assigns every single car in the 48-car fleet to a valid brand group with zero duplicates or omissions', () => {
    const groupedIds = SHOWROOM_BRAND_GROUPS.flatMap((g) => g.cars.map((c) => c.id));
    expect(groupedIds.length).toBe(BMW_FLEET.length);
    expect(new Set(groupedIds).size).toBe(BMW_FLEET.length);
  });

  it('computes bounded PI ratings, dual-segment Stage deltas, and 5-axis radar vectors', () => {
    const e60 = getCarById('e60-m5');
    const drivetrain = getCarDrivetrain(e60.id);
    const stockPerf = computeTunedPerformance(e60, drivetrain, 'stock');
    const stage3Perf = computeTunedPerformance(e60, drivetrain, 'stage3');

    const stockRating = computeVehicleTelemetryRatings(e60, drivetrain, stockPerf, 'stock');
    const stage3Rating = computeVehicleTelemetryRatings(e60, drivetrain, stage3Perf, 'stage3');

    expect(stockRating.piRating).toBeGreaterThanOrEqual(380);
    expect(stockRating.piRating).toBeLessThanOrEqual(999);
    expect(stage3Rating.piRating).toBeGreaterThan(stockRating.piRating);
    expect(stage3Rating.bars.power.tunedPct).toBeGreaterThan(stage3Rating.bars.power.stockPct);
    expect(stage3Rating.bars.topSpeed.tunedPct).toBeGreaterThan(stage3Rating.bars.topSpeed.stockPct);
    expect(stage3Rating.radarTuned).toHaveLength(5);
  });
});
