import { describe, expect, it } from 'vitest';
import {
  computeGaugeNeedleAngle,
  computeSteeringColumnPitchRad,
  getCockpitClusterTheme,
} from './CockpitClusterCanvas';

describe('CockpitClusterCanvas gauge math & steering column PCA alignment', () => {
  it('maps 0..max gauge values cleanly across a 240-degree dial sweep', () => {
    const a0 = computeGaugeNeedleAngle(0, 300);
    const aHalf = computeGaugeNeedleAngle(150, 300);
    const aMax = computeGaugeNeedleAngle(300, 300);
    const aOver = computeGaugeNeedleAngle(420, 300);

    expect(aHalf - a0).toBeCloseTo((120 * Math.PI) / 180, 5);
    expect(aMax - a0).toBeCloseTo((240 * Math.PI) / 180, 5);
    expect(aOver).toBeCloseTo(aMax, 5);
  });

  it('extracts exact steering column tilt angle from YZ vertex covariance', () => {
    // Pure circular wheel tilted 22 deg upward in YZ plane:
    // Ring tangent along (cos 22°, -sin 22°), column normal along (sin 22°, cos 22°)
    const truePitch = (22 * Math.PI) / 180;
    const ny = Math.sin(truePitch);
    const nz = Math.cos(truePitch);
    const ty = nz;
    const tz = -ny;
    // Covariance = major * t*t^T + minor * n*n^T (major=1.0, minor=0.05)
    const covYY = 1.0 * ty * ty + 0.05 * ny * ny;
    const covZZ = 1.0 * tz * tz + 0.05 * nz * nz;
    const covYZ = 1.0 * ty * tz + 0.05 * ny * nz;

    const extracted = computeSteeringColumnPitchRad(covYY, covZZ, covYZ);
    expect(extracted).toBeCloseTo(truePitch, 3);
  });

  it('provides distinct authentic cluster themes with bezel and LCD colors for Ferrari, BMW and Porsche', () => {
    expect(getCockpitClusterTheme('ferrari').tachoBg).toBe('#eab308');
    expect(getCockpitClusterTheme('bmw').tickColor).toBe('#ff7a24');
    expect(getCockpitClusterTheme('bmw').lcdColor).toBe('#ff7b24');
    expect(getCockpitClusterTheme('porsche').needleColor).toBe('#ff2e2e');
    expect(getCockpitClusterTheme('mercedes').bezelOuter).toMatch(/^#/);
  });
});
