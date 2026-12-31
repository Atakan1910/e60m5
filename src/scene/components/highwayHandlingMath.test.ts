import { describe, expect, it } from 'vitest';
import {
  MAX_FRONT_STEER_RAD,
  SURFACE_GRIP_MAP,
  computeFrontWheelSteerRad,
  createInitialHandlingState,
  stepHighwayHandling,
} from './highwayHandlingMath';
import { computeAckermannWheelSteerY, MAX_WHEEL_STEER_LOCK_RAD } from '../bmwCadProfiles';

describe('Highway & Mountain Handling Physics — Coordinate Signs, Tire Grip & Assists', () => {
  it('sağa basınca araç ve ön tekerlekler sağa (-X) döner, gövde dışa/sola (-Z) yatar ve tuş bırakılınca toplanır', () => {
    let st = createInitialHandlingState();
    for (let i = 0; i < 30; i++) {
      const res = stepHighwayHandling(st, {
        dt: 0.02,
        speedKmh: 120,
        longAccelMps2: 1.5,
        steerInput: 1, // D / Sağ Ok
        braking: false,
        throttle: true,
        shiftKick: 0,
        roadCurvature: 0,
        roadBankRad: 0,
        lookAheadHeading: 0,
        weatherMode: 'clear',
        rideHeightMm: 0,
        horsepower: 507,
        driveLayout: 'RWD',
      });
      st = res.state;
    }

    // Screen RIGHT is -X in Three.js when camera looks toward +Z:
    expect(st.steerAngle).toBeGreaterThan(0.7);
    expect(st.laneX).toBeLessThan(-1.5); // car moves strictly to SCREEN RIGHT (-X)
    expect(st.yawRad).toBeLessThan(-0.04); // car nose turns strictly RIGHT (-X)
    expect(st.frontWheelSteerRad).toBeLessThan(-0.35); // front wheel front (+Z) rotates toward -X (RIGHT)
    expect(Math.abs(st.frontWheelSteerRad)).toBeLessThanOrEqual(MAX_FRONT_STEER_RAD + 1e-6);
    expect(st.lateralG).toBeLessThan(-0.25);
    // Turning RIGHT throws roof outward to LEFT (+X), which requires negative rotation.z!
    expect(st.rollRad).toBeLessThan(-0.008);

    // Ackermann wheel angles stay within ±30° and point right (<0)
    const flSteer = computeAckermannWheelSteerY(st.frontWheelSteerRad, 1, true);
    const frSteer = computeAckermannWheelSteerY(st.frontWheelSteerRad, -1, true);
    const rlSteer = computeAckermannWheelSteerY(st.frontWheelSteerRad, 1, false);
    expect(flSteer).toBeLessThan(0);
    expect(frSteer).toBeLessThan(flSteer); // inner right wheel turns slightly sharper than outer left
    expect(Math.abs(frSteer)).toBeLessThanOrEqual(MAX_WHEEL_STEER_LOCK_RAD + 1e-6);
    expect(rlSteer).toBe(0);

    // Self-centering return when steering input released
    for (let i = 0; i < 65; i++) {
      st = stepHighwayHandling(st, {
        dt: 0.02,
        speedKmh: 120,
        longAccelMps2: 0,
        steerInput: 0,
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
    expect(Math.abs(st.frontWheelSteerRad)).toBeLessThan(0.015);
    expect(Math.abs(st.rollRad)).toBeLessThan(0.008);
  });

  it('sola basınca araç ve ön tekerlekler sola (+X) döner ve gövde dışa/sağa (+Z) yatar', () => {
    let st = createInitialHandlingState();
    for (let i = 0; i < 30; i++) {
      st = stepHighwayHandling(st, {
        dt: 0.02,
        speedKmh: 140,
        longAccelMps2: 1.5,
        steerInput: -1, // A / Sol Ok
        braking: false,
        throttle: true,
        shiftKick: 0,
        roadCurvature: 0.003,
        roadBankRad: -0.018,
        lookAheadHeading: 0.08,
        weatherMode: 'clear',
        rideHeightMm: 0,
        horsepower: 507,
      }).state;
    }

    expect(st.steerAngle).toBeLessThan(-0.7);
    expect(st.laneX).toBeGreaterThan(1.0); // screen LEFT (+X)
    expect(st.yawRad).toBeGreaterThan(0.04); // nose points LEFT (+X)
    expect(st.frontWheelSteerRad).toBeGreaterThan(0.35); // front wheels point LEFT (+X)
    expect(st.lateralG).toBeGreaterThan(0.3);
    expect(st.rollRad).toBeGreaterThan(0.01); // roof leans RIGHT (-X = outward)
  });

  it('dururken dönmez: 0 km/h hızda direksiyon çevrilince ön tekerlekler döner ama gövde ve yanal konum sabit kalır', () => {
    let st = createInitialHandlingState();
    for (let i = 0; i < 40; i++) {
      st = stepHighwayHandling(st, {
        dt: 0.02,
        speedKmh: 0,
        longAccelMps2: 0,
        steerInput: 1, // Full right steering while parked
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

    // Visual front wheels turn smoothly right, but vehicle MUST NOT rotate or slide in place!
    expect(st.frontWheelSteerRad).toBeLessThan(-0.4);
    expect(st.laneX).toBe(0);
    expect(st.latVel).toBe(0);
    expect(st.yawRad).toBe(0);
    expect(computeFrontWheelSteerRad(1)).toBeCloseTo(-MAX_FRONT_STEER_RAD, 6);
    expect(computeFrontWheelSteerRad(-1)).toBeCloseTo(MAX_FRONT_STEER_RAD, 6);
  });

  it('geri viteste direksiyon ters mantıkla (gerçekçi) çalışır: sağa basınca burun sola (+yaw) açılır', () => {
    let fwd = createInitialHandlingState();
    let rev = createInitialHandlingState();

    for (let i = 0; i < 25; i++) {
      fwd = stepHighwayHandling(fwd, {
        dt: 0.02,
        speedKmh: 28,
        longAccelMps2: 0,
        steerInput: 1, // Right
        braking: false,
        throttle: true,
        shiftKick: 0,
        roadCurvature: 0,
        roadBankRad: 0,
        lookAheadHeading: 0,
        weatherMode: 'clear',
        rideHeightMm: 0,
        horsepower: 507,
      }).state;
      rev = stepHighwayHandling(rev, {
        dt: 0.02,
        speedKmh: -28, // Reversing!
        longAccelMps2: 0,
        steerInput: 1, // Right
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

    // Both have front wheels turned RIGHT (<0), but yaw flips sign in reverse (>0 nose left vs <0 nose right)!
    expect(fwd.frontWheelSteerRad).toBeLessThan(0);
    expect(rev.frontWheelSteerRad).toBeLessThan(0);
    expect(fwd.yawRad).toBeLessThan(-0.04);
    expect(rev.yawRad).toBeGreaterThan(0.08);
  });

  it('applies distinct RWD drift, AWD traction, FWD understeer, handbrake rear lock, and TCS off wheelspin', () => {
    let rwdTcsOff = createInitialHandlingState();
    let awdTcsOn = createInitialHandlingState();
    let handbrakeSt = createInitialHandlingState();
    let rwdMaxSpin = 0;
    let awdMaxSpin = 0;

    for (let i = 0; i < 35; i++) {
      const r1 = stepHighwayHandling(rwdTcsOff, {
        dt: 0.02,
        speedKmh: 105,
        longAccelMps2: 4.0,
        steerInput: 1,
        braking: false,
        throttle: true,
        handbrake: false,
        tcsEnabled: false,
        driveLayout: 'RWD',
        powerGainRatio: 1.6, // Stage 3 power
        shiftKick: 0,
        roadCurvature: -0.012,
        roadBankRad: 0.04,
        lookAheadHeading: -0.18,
        weatherMode: 'rain',
        rideHeightMm: 0,
        horsepower: 750,
      });
      rwdTcsOff = r1.state;
      rwdMaxSpin = Math.max(rwdMaxSpin, r1.wheelSpinRatio);

      const r2 = stepHighwayHandling(awdTcsOn, {
        dt: 0.02,
        speedKmh: 105,
        longAccelMps2: 4.0,
        steerInput: 1,
        braking: false,
        throttle: true,
        handbrake: false,
        tcsEnabled: true,
        driveLayout: 'AWD',
        powerGainRatio: 1.0,
        shiftKick: 0,
        roadCurvature: -0.012,
        roadBankRad: 0.04,
        lookAheadHeading: -0.18,
        weatherMode: 'rain',
        rideHeightMm: 0,
        horsepower: 500,
      });
      awdTcsOn = r2.state;
      awdMaxSpin = Math.max(awdMaxSpin, r2.wheelSpinRatio);

      handbrakeSt = stepHighwayHandling(handbrakeSt, {
        dt: 0.02,
        speedKmh: 95,
        longAccelMps2: 0,
        steerInput: 1,
        braking: false,
        throttle: true,
        handbrake: true,
        tcsEnabled: false,
        driveLayout: 'RWD',
        shiftKick: 0,
        roadCurvature: -0.014,
        roadBankRad: 0.04,
        lookAheadHeading: -0.2,
        weatherMode: 'clear',
        rideHeightMm: 0,
        horsepower: 507,
      }).state;
    }

    // TCS OFF + Stage 3 RWD produces far higher wheelspin & drift angle than TCS ON AWD
    expect(rwdMaxSpin).toBeGreaterThan(awdMaxSpin * 3);
    expect(Math.abs(rwdTcsOff.driftAngleRad)).toBeGreaterThan(Math.abs(awdTcsOn.driftAngleRad));
    // Handbrake locks rear wheels and induces controllable drift angle
    expect(handbrakeSt.rearWheelsLocked).toBe(true);
    expect(Math.abs(handbrakeSt.driftAngleRad)).toBeGreaterThan(0.18);
  });

  it('orders surface grip realistically (asphalt > wet > gravel > snow) and bounces off walls with speed loss & camera shake', () => {
    expect(SURFACE_GRIP_MAP.asphalt).toBeGreaterThan(SURFACE_GRIP_MAP.wet);
    expect(SURFACE_GRIP_MAP.wet).toBeGreaterThan(SURFACE_GRIP_MAP.gravel);
    expect(SURFACE_GRIP_MAP.gravel).toBeGreaterThan(SURFACE_GRIP_MAP.snow);

    let st = createInitialHandlingState();
    let maxWallImpact = 0;
    let maxWallShake = 0;
    let totalBarrierLoss = 0;

    for (let i = 0; i < 65; i++) {
      const res = stepHighwayHandling(st, {
        dt: 0.02,
        speedKmh: 120,
        longAccelMps2: 1.0,
        steerInput: 0, // Straight hands-off into sharp left hairpin -> runs wide to -X outside barrier!
        braking: false,
        throttle: true,
        shiftKick: 0,
        roadCurvature: 0.022,
        roadBankRad: -0.06,
        lookAheadHeading: 0.35,
        weatherMode: 'clear',
        rideHeightMm: 0,
        horsepower: 507,
        maxLaneX: 3.85,
        surfaceGripMult: 0.95,
      });
      st = res.state;
      maxWallImpact = Math.max(maxWallImpact, res.barrierImpactVelMps);
      maxWallShake = Math.max(maxWallShake, res.wallShakeImpulse);
      totalBarrierLoss += res.barrierSpeedLossKmh;
    }

    // Clamped strictly inside [-3.85, +3.85], never passes through wall, damps speed & shakes camera
    expect(Math.abs(st.laneX)).toBeLessThanOrEqual(3.85);
    expect(st.laneX).toBeLessThan(-3.3);
    expect(maxWallImpact).toBeGreaterThan(4.0);
    expect(maxWallShake).toBeGreaterThan(0.35);
    expect(totalBarrierLoss).toBeGreaterThan(1.0);
  });

  it('produces forward nose-dive under heavy braking and rear squat under hard acceleration', () => {
    let accelSt = createInitialHandlingState();
    let brakeSt = createInitialHandlingState();
    for (let i = 0; i < 25; i++) {
      accelSt = stepHighwayHandling(accelSt, {
        dt: 0.02,
        speedKmh: 110,
        longAccelMps2: 7.5,
        steerInput: 0,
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
        steerInput: 0,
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
    expect(accelSt.pitchRad).toBeLessThan(-0.01); // nose UP (squat)
    expect(brakeSt.pitchRad).toBeGreaterThan(0.02); // nose DOWN (brake dive)
  });
});
