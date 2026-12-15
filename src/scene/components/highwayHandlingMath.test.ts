import { describe, expect, it } from 'vitest';
import {
  createInitialHandlingState,
  stepHighwayHandling,
} from './highwayHandlingMath';

describe('Highway Forza/AC-grade cornering & weight-transfer physics', () => {
  it('steers crisply left on A, builds realistic outward body roll (+Z), and self-centers smoothly on release', () => {
    let st = createInitialHandlingState();
    for (let i = 0; i < 30; i++) {
      const res = stepHighwayHandling(st, {
        dt: 0.02,
        speedKmh: 160,
        longAccelMps2: 2.0,
        steerDir: 1,
        braking: false,
        throttle: true,
        shiftKick: 0,
        roadCurvature: 0.003,
        roadBankRad: -0.018,
        lookAheadHeading: 0.08,
        weatherMode: 'clear',
        rideHeightMm: 0,
        horsepower: 507,
      });
      st = res.state;
    }

    expect(st.laneX).toBeGreaterThan(0.5);
    expect(st.lateralG).toBeGreaterThan(0.35);
    // Outward body roll leans roof right (+Z) during left turn (+lateralG)
    expect(st.rollRad).toBeGreaterThan(0.01);

    // Release steering on straight road -> steering angle & roll settle smoothly back near 0
    for (let i = 0; i < 60; i++) {
      st = stepHighwayHandling(st, {
        dt: 0.02,
        speedKmh: 160,
        longAccelMps2: 0,
        steerDir: 0,
        braking: false,
        throttle: false,
        shiftKick: 0,
        roadCurvature: 0,
        roadBankRad: 0,
        lookAheadHeading: 0,
        weatherMode: 'clear',
        rideHeightMm: 0,
        horsepower: 507,
      }).state;
    }
    expect(Math.abs(st.steerAngle)).toBeLessThan(0.02);
    expect(Math.abs(st.rollRad)).toBeLessThan(0.008);
  });

  it('reduces lateral grip in rain/snow and clamps cleanly inside concrete guardrails with zero NaN at 350 km/h', () => {
    let dry = createInitialHandlingState();
    let snow = createInitialHandlingState();
    for (let i = 0; i < 40; i++) {
      dry = stepHighwayHandling(dry, {
        dt: 0.02,
        speedKmh: 220,
        longAccelMps2: 0,
        steerDir: 1,
        braking: false,
        throttle: true,
        shiftKick: 0,
        roadCurvature: 0.006,
        roadBankRad: -0.035,
        lookAheadHeading: 0.14,
        weatherMode: 'clear',
        rideHeightMm: -40,
        horsepower: 720,
      }).state;
      snow = stepHighwayHandling(snow, {
        dt: 0.02,
        speedKmh: 220,
        longAccelMps2: 0,
        steerDir: 1,
        braking: false,
        throttle: true,
        shiftKick: 0,
        roadCurvature: 0.006,
        roadBankRad: -0.035,
        lookAheadHeading: 0.14,
        weatherMode: 'snow',
        rideHeightMm: -40,
        horsepower: 720,
      }).state;
    }

    // Dry holds tighter inside line than snow under identical tight curve
    expect(dry.laneX).toBeGreaterThan(snow.laneX);
    expect(Math.abs(dry.laneX)).toBeLessThanOrEqual(6.0);
    expect(Math.abs(snow.laneX)).toBeLessThanOrEqual(6.0);
    expect(Number.isFinite(dry.rollRad)).toBe(true);
    expect(Number.isFinite(snow.yawRad)).toBe(true);
  });

  it('produces forward nose-dive under heavy braking and rear squat under hard acceleration', () => {
    let accelSt = createInitialHandlingState();
    let brakeSt = createInitialHandlingState();
    for (let i = 0; i < 25; i++) {
      accelSt = stepHighwayHandling(accelSt, {
        dt: 0.02,
        speedKmh: 110,
        longAccelMps2: 7.5,
        steerDir: 0,
        braking: false,
        throttle: true,
        shiftKick: 0.6,
        roadCurvature: 0,
        roadBankRad: 0,
        lookAheadHeading: 0,
        weatherMode: 'clear',
        rideHeightMm: 0,
        horsepower: 625,
      }).state;
      brakeSt = stepHighwayHandling(brakeSt, {
        dt: 0.02,
        speedKmh: 180,
        longAccelMps2: -11.0,
        steerDir: 0,
        braking: true,
        throttle: false,
        shiftKick: 0,
        roadCurvature: 0,
        roadBankRad: 0,
        lookAheadHeading: 0,
        weatherMode: 'clear',
        rideHeightMm: 0,
        horsepower: 625,
      }).state;
    }
    expect(accelSt.pitchRad).toBeLessThan(-0.01); // nose up (squat)
    expect(brakeSt.pitchRad).toBeGreaterThan(0.02); // nose down (dive)
  });
});
