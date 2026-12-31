import { describe, expect, it } from 'vitest';
import { getCarDrivetrain, type CarDrivetrainSpec } from '../../config/carDrivetrains';
import {
  activeHighwayCourse,
  type RoadCurveSample,
  type RoadWorldProjection,
} from './highwayCurveMath';
import { activeMountainRoute } from './mountainRouteMath';
import { activeTopSpeedCourse } from './topSpeedTrackMath';
import {
  DRIFT_MAX_STEER_ANGLE_RAD,
  FIXED_PHYSICS_DT,
  MAX_STEER_ANGLE_RAD,
  PHYSICS_MODE_SETUP,
  createInitialVehiclePhysicsState,
  evaluateEngineTorqueCurve,
  getMaxSteerAngleRad,
  pacejkaLateralForce,
  pacejkaMagicFormula,
  stepVehiclePhysicsFixed,
  type VehiclePhysicsInput,
  type VehiclePhysicsState,
} from './vehiclePhysicsMath';

const RWD_SPEC = getCarDrivetrain('e60-m5');
const AWD_SPEC = getCarDrivetrain('rs6-c7');

function makeSample(): RoadCurveSample {
  return { x: 0, y: 0, z: 0, heading: 0, curvature: 0, bank: 0, grade: 0 };
}

function makeProj(): RoadWorldProjection {
  return {
    worldS: 0,
    signedDist: 0,
    centerX: 0,
    centerY: 0,
    centerZ: 0,
    surfaceY: 0,
    roadHeading: 0,
    roadBank: 0,
    roadGrade: 0,
    curvature: 0,
    leftX: 1,
    leftZ: 0,
    normalX: 0,
    normalY: 1,
    normalZ: 0,
  };
}

function makeInput(overrides: Partial<VehiclePhysicsInput> = {}): VehiclePhysicsInput {
  return {
    dt: 1 / 60,
    throttle: 0,
    brake: 0,
    steerInput: 0,
    handbrake: false,
    engineRunning: true,
    transmissionMode: 'auto',
    manualShiftCommand: 0,
    steeringMode: 'normal',
    absEnabled: true,
    tcsEnabled: true,
    horsepower: 507,
    redlineRpm: 8250,
    drivetrain: RWD_SPEC,
    throttleResponseMult: 1.0,
    popMultiplier: 1.0,
    suspensionStiffnessMult: 1.0,
    weatherMode: 'clear',
    roadQuery: null,
    asphaltHalfWidth: 4.95,
    barrierHalfWidth: 5.55,
    ...overrides,
  };
}

function runSeconds(
  state: VehiclePhysicsState,
  seconds: number,
  inputOverrides: Partial<VehiclePhysicsInput>,
): void {
  const frames = Math.round(seconds * 60);
  const input = makeInput(inputOverrides);
  for (let i = 0; i < frames; i++) {
    stepVehiclePhysicsFixed(state, input);
  }
}

describe('120 Hz Realistic 4-Wheel Rigid-Body Vehicle Physics Engine (Normal & Drift Modes)', () => {
  it('exposes strictly 2 physics modes (normal default ±30° vs drift ±50° angle kit)', () => {
    expect(Object.keys(PHYSICS_MODE_SETUP).sort()).toEqual(['drift', 'normal']);
    expect(getMaxSteerAngleRad('normal')).toBeCloseTo(MAX_STEER_ANGLE_RAD, 5);
    expect(getMaxSteerAngleRad('drift')).toBeCloseTo(DRIFT_MAX_STEER_ANGLE_RAD, 5);
    expect(DRIFT_MAX_STEER_ANGLE_RAD * (180 / Math.PI)).toBeGreaterThanOrEqual(48);
    expect(DRIFT_MAX_STEER_ANGLE_RAD * (180 / Math.PI)).toBeLessThanOrEqual(52);
  });

  it('turns front wheels while stationary WITHOUT rotating or drifting the vehicle body', () => {
    const state = createInitialVehiclePhysicsState(0, 0, 0, 0);
    runSeconds(state, 0.8, { steerInput: 1, throttle: 0, brake: 0 });

    expect(state.steerAngle).toBeLessThan(-0.42);
    expect(Math.abs(state.steerAngle)).toBeLessThanOrEqual(MAX_STEER_ANGLE_RAD + 1e-4);
    expect(Math.abs(state.yawRate)).toBeLessThan(1e-4);
    expect(Math.abs(state.heading)).toBeLessThan(1e-4);
    expect(Math.hypot(state.x, state.z)).toBeLessThan(0.01);
  });

  it('steers RIGHT (+1) strictly to screen right (-X, negative heading) and LEFT (-1) to screen left (+X, positive heading)', () => {
    const rightState = createInitialVehiclePhysicsState(0, 0, 0, 0, 18);
    rightState.gear = 2;
    runSeconds(rightState, 1.0, { steerInput: 1, throttle: 0.2 });

    expect(rightState.steerAngle).toBeLessThan(-0.2);
    expect(rightState.yawRate).toBeLessThan(-0.15);
    expect(rightState.heading).toBeLessThan(-0.15);
    expect(rightState.x).toBeLessThan(-1.5);
    // Turning RIGHT loads outside LEFT wheels (FL > FR, RL > RR) and leans roof outward LEFT (bodyRoll < 0)
    expect(rightState.wheelFz[0]).toBeGreaterThan(rightState.wheelFz[1] + 200);
    expect(rightState.wheelFz[2]).toBeGreaterThan(rightState.wheelFz[3] + 200);
    expect(rightState.bodyRoll).toBeLessThan(-0.008);

    const leftState = createInitialVehiclePhysicsState(0, 0, 0, 0, 18);
    leftState.gear = 2;
    runSeconds(leftState, 1.0, { steerInput: -1, throttle: 0.2 });

    expect(leftState.steerAngle).toBeGreaterThan(0.2);
    expect(leftState.yawRate).toBeGreaterThan(0.15);
    expect(leftState.heading).toBeGreaterThan(0.15);
    expect(leftState.x).toBeGreaterThan(1.5);
    expect(leftState.wheelFz[1]).toBeGreaterThan(leftState.wheelFz[0] + 200);
    expect(leftState.bodyRoll).toBeGreaterThan(0.008);
  });

  it('reverses steering yaw direction realistically when driving in reverse gear', () => {
    const state = createInitialVehiclePhysicsState(0, 0, 0, 0);
    state.vz = -6.0;
    state.vLong = -6.0;
    state.gear = -1;
    runSeconds(state, 0.8, { steerInput: 1, brake: 0.45 });

    expect(state.steerAngle).toBeLessThan(-0.3);
    expect(state.vLong).toBeLessThan(-1.0);
    expect(state.yawRate).toBeGreaterThan(0.15);
    expect(state.heading).toBeGreaterThan(0.1);
  });

  it('computes independent 4-wheel vertical load transfer (braking dive, acceleration squat) and speed-squared aero downforce', () => {
    const brakeState = createInitialVehiclePhysicsState(0, 0, 0, 0, 32);
    brakeState.gear = 3;
    runSeconds(brakeState, 0.35, { brake: 1.0, throttle: 0 });

    expect(brakeState.fzFront).toBeGreaterThan(brakeState.fzRear + 1200);
    expect(brakeState.wheelFz[0] + brakeState.wheelFz[1]).toBeCloseTo(brakeState.fzFront, 1);
    expect(brakeState.wheelFz[2] + brakeState.wheelFz[3]).toBeCloseTo(brakeState.fzRear, 1);
    expect(brakeState.bodyPitch).toBeGreaterThan(0.008); // Nose dives down

    const accelState = createInitialVehiclePhysicsState(0, 0, 0, 0, 8);
    accelState.gear = 1;
    runSeconds(accelState, 0.45, {
      throttle: 1.0,
      brake: 0,
      horsepower: 750,
      drivetrain: AWD_SPEC,
    });

    expect(accelState.fzRear).toBeGreaterThan(accelState.fzFront + 500);
    expect(accelState.bodyPitch).toBeLessThan(-0.005); // Nose lifts / squats back

    // High-speed downforce increases total vertical load significantly above static weight
    const fastState = createInitialVehiclePhysicsState(0, 0, 0, 0, 70); // 252 km/h
    fastState.gear = 6;
    runSeconds(fastState, 0.25, { throttle: 0.5 });
    expect(fastState.downforceN).toBeGreaterThan(1800);
    expect(fastState.fzFront + fastState.fzRear).toBeGreaterThan(1660 * 9.81 + 1500);
  });

  it('maintains rock-solid straight-line stability at 120 km/h and 200 km/h with zero jitter and smooth render interpolation', () => {
    for (const targetKmh of [120, 200]) {
      const targetMps = targetKmh / 3.6;
      const state = createInitialVehiclePhysicsState(0, 0, 0, 0, targetMps);
      state.gear = targetKmh >= 180 ? 5 : 3;

      let maxAbsVLat = 0;
      let maxAbsYawRate = 0;
      let maxAbsRoll = 0;
      let maxAbsY = 0;
      let prevRenderZ = state.renderZ;

      for (let frame = 0; frame < 300; frame++) {
        const jitterDt = frame % 2 === 0 ? 0.0158 : 0.0175;
        const speedErr = targetMps - state.vLong;
        const cruiseThrottle = Math.max(0, Math.min(1, 0.18 + speedErr * 0.12));
        stepVehiclePhysicsFixed(
          state,
          makeInput({
            dt: jitterDt,
            throttle: cruiseThrottle,
            steerInput: 0,
            steeringMode: 'normal',
            roadQuery: activeTopSpeedCourse,
            asphaltHalfWidth: 10.5,
            barrierHalfWidth: 11.4,
          }),
        );

        maxAbsVLat = Math.max(maxAbsVLat, Math.abs(state.vLat));
        maxAbsYawRate = Math.max(maxAbsYawRate, Math.abs(state.yawRate));
        maxAbsRoll = Math.max(maxAbsRoll, Math.abs(state.bodyRoll));
        maxAbsY = Math.max(maxAbsY, Math.abs(state.y), Math.abs(state.renderY));

        expect(state.renderZ).toBeGreaterThan(prevRenderZ);
        prevRenderZ = state.renderZ;
      }

      expect(maxAbsVLat).toBeLessThan(0.01);
      expect(maxAbsYawRate).toBeLessThan(0.005);
      expect(maxAbsRoll).toBeLessThan(0.005);
      expect(maxAbsY).toBeLessThan(1e-4);
    }
  });

  it('evaluates Pacejka Magic Formula, ABS-off front lockup understeer, TCS-off wheelspin, and RPM torque curve', () => {
    // Pacejka Magic Formula oddness and saturation
    const fSmall = pacejkaMagicFormula(4500, 0.05, 1.14);
    const fPeak = pacejkaMagicFormula(4500, 0.18, 1.14);
    expect(fSmall).toBeGreaterThan(0);
    expect(fPeak).toBeGreaterThan(fSmall);
    expect(pacejkaLateralForce(4500, -0.1, 1.14)).toBeCloseTo(
      -pacejkaLateralForce(4500, 0.1, 1.14),
      4,
    );

    // Realistic bell-shaped RPM torque curve
    expect(evaluateEngineTorqueCurve(0.0)).toBeLessThan(evaluateEngineTorqueCurve(0.65));
    expect(evaluateEngineTorqueCurve(0.65)).toBeGreaterThan(0.95);
    expect(evaluateEngineTorqueCurve(1.0)).toBeLessThan(evaluateEngineTorqueCurve(0.65));

    // ABS-off hard braking locks front tires -> reduced cornering authority (understeer)
    const absOn = createInitialVehiclePhysicsState(0, 0, 0, 0, 30);
    absOn.gear = 3;
    runSeconds(absOn, 0.65, { brake: 1.0, steerInput: 1.0, absEnabled: true });

    const absOff = createInitialVehiclePhysicsState(0, 0, 0, 0, 30);
    absOff.gear = 3;
    runSeconds(absOff, 0.65, { brake: 1.0, steerInput: 1.0, absEnabled: false });

    expect(Math.abs(absOff.heading)).toBeLessThan(Math.abs(absOn.heading) * 0.72);

    // TCS-off full throttle from low speed produces real wheelspin; TCS-on limits it
    const tcsOff = createInitialVehiclePhysicsState(0, 0, 0, 0, 3);
    tcsOff.gear = 1;
    runSeconds(tcsOff, 0.6, { throttle: 1.0, tcsEnabled: false, horsepower: 700, drivetrain: RWD_SPEC });

    const tcsOn = createInitialVehiclePhysicsState(0, 0, 0, 0, 3);
    tcsOn.gear = 1;
    runSeconds(tcsOn, 0.6, { throttle: 1.0, tcsEnabled: true, horsepower: 700, drivetrain: RWD_SPEC });

    expect(tcsOff.wheelSpinRatio).toBeGreaterThan(0.15);
    expect(tcsOn.wheelSpinRatio).toBeLessThan(tcsOff.wheelSpinRatio);
  });

  it('activates ±50° angle kit, welded/100% locked rear diff, and rear-biased drift character in Drift Modu', () => {
    // 1. Stationary full-lock steering angle reaches > 45° in drift mode vs <= 30° in normal mode
    const normalSteerSt = createInitialVehiclePhysicsState(0, 0, 0, 0);
    const driftSteerSt = createInitialVehiclePhysicsState(0, 0, 0, 0);
    runSeconds(normalSteerSt, 0.8, { steerInput: 1.0, steeringMode: 'normal' });
    runSeconds(driftSteerSt, 0.8, { steerInput: 1.0, steeringMode: 'drift' });

    expect(Math.abs(normalSteerSt.steerAngle)).toBeLessThanOrEqual(MAX_STEER_ANGLE_RAD + 1e-4);
    expect(Math.abs(driftSteerSt.steerAngle)).toBeGreaterThan(45 * (Math.PI / 180));
    expect(Math.abs(driftSteerSt.steerAngle)).toBeLessThanOrEqual(DRIFT_MAX_STEER_ANGLE_RAD + 1e-4);
    expect(normalSteerSt.rearDiffLocked).toBe(false);
    expect(driftSteerSt.rearDiffLocked).toBe(true);
    expect(driftSteerSt.activeMaxSteerRad).toBeCloseTo(DRIFT_MAX_STEER_ANGLE_RAD, 5);

    // 2. Even on an AWD car, Drift Modu switches to rear-biased torque + softer rear breakaway
    //    producing stronger rear slip angle under throttle cornering than Normal Sürüş
    const normalAwd = createInitialVehiclePhysicsState(0, 0, 0, 0, 22);
    const driftAwd = createInitialVehiclePhysicsState(0, 0, 0, 0, 22);
    normalAwd.gear = 2;
    driftAwd.gear = 2;

    let normalPeakRearSlip = 0;
    let driftPeakRearSlip = 0;
    for (let i = 0; i < 60; i++) {
      stepVehiclePhysicsFixed(
        normalAwd,
        makeInput({
          throttle: 1.0,
          steerInput: 1.0,
          tcsEnabled: false,
          steeringMode: 'normal',
          horsepower: 680,
          drivetrain: AWD_SPEC,
        }),
      );
      stepVehiclePhysicsFixed(
        driftAwd,
        makeInput({
          throttle: 1.0,
          steerInput: 1.0,
          tcsEnabled: false,
          steeringMode: 'drift',
          horsepower: 680,
          drivetrain: AWD_SPEC,
        }),
      );
      normalPeakRearSlip = Math.max(normalPeakRearSlip, Math.abs(normalAwd.alphaRear));
      driftPeakRearSlip = Math.max(driftPeakRearSlip, Math.abs(driftAwd.alphaRear));
    }

    expect(driftPeakRearSlip).toBeGreaterThan(normalPeakRearSlip);
    expect(driftAwd.rearDiffLocked).toBe(true);
  });

  it('reflects Stage horsepower scaling, barrier impacts without wall tunneling, and 4-wheel ground alignment', () => {
    const stock = createInitialVehiclePhysicsState(0, 0, 0, 0);
    const stage3 = createInitialVehiclePhysicsState(0, 0, 0, 0);
    runSeconds(stock, 4.0, { throttle: 1.0, horsepower: 260, drivetrain: AWD_SPEC });
    runSeconds(stage3, 4.0, { throttle: 1.0, horsepower: 820, drivetrain: AWD_SPEC });
    expect(stage3.vLong).toBeGreaterThan(stock.vLong + 8);
    expect(FIXED_PHYSICS_DT).toBeCloseTo(1 / 120, 6);

    // Barrier impact without wall tunneling
    const start = activeMountainRoute.sampleAtWorldS(60, makeSample());
    const wallState = createInitialVehiclePhysicsState(start.x, start.y, start.z, start.heading + 0.55, 24);
    wallState.worldS = 60;
    wallState.gear = 3;
    let maxImpact = 0;
    const input = makeInput({
      throttle: 0.2,
      roadQuery: activeMountainRoute,
      asphaltHalfWidth: 4.95,
      barrierHalfWidth: 5.55,
    });
    for (let i = 0; i < 120; i++) {
      stepVehiclePhysicsFixed(wallState, input);
      if (wallState.barrierImpactVelMps > maxImpact) maxImpact = wallState.barrierImpactVelMps;
    }
    expect(maxImpact).toBeGreaterThan(2.0);
    expect(Math.abs(wallState.signedDist)).toBeLessThanOrEqual(5.62);

    // Road projection accuracy
    const sampleHw = activeHighwayCourse.sampleAtWorldS(640, makeSample());
    const hwProj = activeHighwayCourse.projectWorldPoint(sampleHw.x, sampleHw.z, 635, makeProj());
    expect(hwProj.worldS).toBeCloseTo(640, 0);
    expect(Math.abs(hwProj.signedDist)).toBeLessThan(0.15);
  });

  it('performs a 120 km/h lane change in normal mode without spinning and stabilizes within 1s after release', () => {
    const state = createInitialVehiclePhysicsState(0, 0, 0, 0, 120 / 3.6);
    state.gear = 3;

    let maxAbsDriftDeg = 0;
    let maxAbsYawRate = 0;

    // Hold 'A' (left, steerInput = -1) for 0.8s at 120 km/h
    for (let i = 0; i < 48; i++) {
      stepVehiclePhysicsFixed(
        state,
        makeInput({
          steerInput: -1,
          throttle: 0.35,
          steeringMode: 'normal',
          tcsEnabled: true,
        }),
      );
      maxAbsDriftDeg = Math.max(maxAbsDriftDeg, Math.abs(state.driftAngleRad) * (180 / Math.PI));
      maxAbsYawRate = Math.max(maxAbsYawRate, Math.abs(state.yawRate));
    }

    expect(maxAbsDriftDeg).toBeLessThan(12);
    expect(maxAbsYawRate).toBeLessThan(1.2);
    expect(state.x).toBeGreaterThan(1.5); // Actually changed lane to the left

    // Release steering and coast/cruise for 1.0s — must settle cleanly without oscillating
    runSeconds(state, 1.0, {
      steerInput: 0,
      throttle: 0.25,
      steeringMode: 'normal',
      tcsEnabled: true,
    });

    expect(Math.abs(state.yawRate)).toBeLessThan(0.12);
    expect(Math.abs(state.driftAngleRad) * (180 / Math.PI)).toBeLessThan(2.0);
  });

  it('produces realistic tire slip angle (3°–12°) and chassis body roll at 180 km/h full lock (not on rails)', () => {
    const state = createInitialVehiclePhysicsState(0, 0, 0, 0, 180 / 3.6);
    state.gear = 5;

    let peakFrontSlipDeg = 0;
    let peakBodyRoll = 0;

    for (let i = 0; i < 60; i++) {
      stepVehiclePhysicsFixed(
        state,
        makeInput({
          steerInput: 1,
          throttle: 1.0,
          steeringMode: 'normal',
          tcsEnabled: true,
        }),
      );
      peakFrontSlipDeg = Math.max(peakFrontSlipDeg, Math.abs(state.alphaFront) * (180 / Math.PI));
      peakBodyRoll = Math.max(peakBodyRoll, Math.abs(state.bodyRoll));
    }

    expect(peakFrontSlipDeg).toBeGreaterThanOrEqual(3);
    expect(peakFrontSlipDeg).toBeLessThanOrEqual(12);
    expect(peakBodyRoll).toBeGreaterThan(0.015);
    expect(Math.abs(state.driftAngleRad) * (180 / Math.PI)).toBeLessThan(14);
  });

  it('allows deep controllable drift slip angles (20°–45°) in drift mode', () => {
    const state = createInitialVehiclePhysicsState(0, 0, 0, 0, 26); // ~94 km/h
    state.gear = 2;

    let peakDriftDeg = 0;

    // Initiate with brief handbrake + turn-in, then catch & sustain with counter-steer + throttle in drift mode
    for (let i = 0; i < 16; i++) {
      stepVehiclePhysicsFixed(
        state,
        makeInput({
          steerInput: -1,
          throttle: 0.6,
          handbrake: true,
          steeringMode: 'drift',
          tcsEnabled: false,
          horsepower: 620,
          drivetrain: RWD_SPEC,
        }),
      );
      peakDriftDeg = Math.max(peakDriftDeg, Math.abs(state.driftAngleRad) * (180 / Math.PI));
    }
    for (let i = 0; i < 36; i++) {
      stepVehiclePhysicsFixed(
        state,
        makeInput({
          steerInput: 0.55,
          throttle: 0.9,
          handbrake: false,
          steeringMode: 'drift',
          tcsEnabled: false,
          horsepower: 620,
          drivetrain: RWD_SPEC,
        }),
      );
      peakDriftDeg = Math.max(peakDriftDeg, Math.abs(state.driftAngleRad) * (180 / Math.PI));
    }

    expect(peakDriftDeg).toBeGreaterThanOrEqual(20);
    expect(peakDriftDeg).toBeLessThanOrEqual(45);
  });

  it('remains finite and shimmy-free on NaN dt spikes and high-speed straight-line cruising', () => {
    const state = createInitialVehiclePhysicsState(0, 0, 0, 0, 50); // 180 km/h
    state.gear = 4;

    // Inject malformed NaN dt frame — state must remain 100% finite
    stepVehiclePhysicsFixed(state, makeInput({ dt: Number.NaN, throttle: 0.5 }));
    expect(Number.isFinite(state.x)).toBe(true);
    expect(Number.isFinite(state.z)).toBe(true);
    expect(Number.isFinite(state.heading)).toBe(true);
    expect(Number.isFinite(state.renderX)).toBe(true);

    // 1.5 seconds of straight-line 180+ km/h cruising must produce zero lateral shimmy or roll wobble
    runSeconds(state, 1.5, { throttle: 0.55, steerInput: 0, steeringMode: 'normal' });
    expect(Math.abs(state.vLat)).toBeLessThan(0.02);
    expect(Math.abs(state.yawRate)).toBeLessThan(0.005);
    expect(Math.abs(state.bodyRoll)).toBeLessThan(0.005);
  });

  it('1600 HP straight-line full-throttle launch (normal): zero spin, zero yaw drift from 0 km/h for 4 seconds', () => {
    const HYPER_1600_SPEC: CarDrivetrainSpec = {
      transmissionLabel: '7-İleri DSG',
      driveLayout: 'AWD',
      topSpeedKmh: 440,
      gearTopSpeeds: [95, 150, 210, 275, 340, 400, 440],
      zeroToHundredSec: 2.3,
    };
    const state = createInitialVehiclePhysicsState(0, 0, 0, 0, 0);
    runSeconds(state, 4.0, {
      throttle: 1.0,
      steerInput: 0,
      steeringMode: 'normal',
      tcsEnabled: false, // Even with TCS off, normal-mode friction ellipse reserve & symmetric diff must never spin!
      horsepower: 1600,
      redlineRpm: 6750, // ~2231 Nm peak torque
      drivetrain: HYPER_1600_SPEC,
    });

    const driftDeg = Math.abs(state.driftAngleRad) * (180 / Math.PI);
    expect(state.vLong * 3.6).toBeGreaterThan(150);
    expect(Math.abs(state.yawRate)).toBeLessThan(0.01);
    expect(Math.abs(state.vLat)).toBeLessThan(0.05);
    expect(driftDeg).toBeLessThan(1.0);
  });

  it('1600 HP full-throttle cornering at 100 km/h (normal): never spins (|driftAngle| < 15°, |yawRate| < 1.5) and straightens within 1s', () => {
    const HYPER_1600_SPEC: CarDrivetrainSpec = {
      transmissionLabel: '7-İleri DSG',
      driveLayout: 'RWD',
      topSpeedKmh: 440,
      gearTopSpeeds: [95, 150, 210, 275, 340, 400, 440],
      zeroToHundredSec: 2.3,
    };
    const state = createInitialVehiclePhysicsState(0, 0, 0, 0, 100 / 3.6);
    state.gear = 2;

    let maxDriftDeg = 0;
    let maxYawRate = 0;
    // 1.5s full throttle + full left steer (-1)
    for (let i = 0; i < 90; i++) {
      stepVehiclePhysicsFixed(
        state,
        makeInput({
          throttle: 1.0,
          steerInput: -1.0,
          steeringMode: 'normal',
          tcsEnabled: true,
          horsepower: 1600,
          redlineRpm: 6750,
          drivetrain: HYPER_1600_SPEC,
        }),
      );
      maxDriftDeg = Math.max(maxDriftDeg, Math.abs(state.driftAngleRad) * (180 / Math.PI));
      maxYawRate = Math.max(maxYawRate, Math.abs(state.yawRate));
    }

    expect(maxDriftDeg).toBeLessThan(15.0);
    expect(maxYawRate).toBeLessThan(1.5);

    // Release all inputs for 1.0s -> vehicle must straighten cleanly!
    runSeconds(state, 1.0, {
      throttle: 0,
      steerInput: 0,
      steeringMode: 'normal',
      horsepower: 1600,
      redlineRpm: 6750,
      drivetrain: HYPER_1600_SPEC,
    });
    expect(Math.abs(state.driftAngleRad) * (180 / Math.PI)).toBeLessThan(2.5);
    expect(Math.abs(state.yawRate)).toBeLessThan(0.15);
  });

  it('produces natural front-limited understeer (no automatic rear drift/spin) at 160 km/h full steering in normal mode', () => {
    const state = createInitialVehiclePhysicsState(0, 0, 0, 0, 160 / 3.6);
    state.gear = 4;

    let maxAbsDriftDeg = 0;
    let peakFrontSlip = 0;
    let peakRearSlip = 0;

    // 1.2s of full steering at 160 km/h with moderate/full throttle in normal mode
    for (let i = 0; i < 72; i++) {
      stepVehiclePhysicsFixed(
        state,
        makeInput({
          steerInput: 1.0,
          throttle: 0.75,
          steeringMode: 'normal',
          tcsEnabled: true,
          horsepower: 507,
          drivetrain: RWD_SPEC,
        }),
      );
      maxAbsDriftDeg = Math.max(maxAbsDriftDeg, Math.abs(state.driftAngleRad) * (180 / Math.PI));
      peakFrontSlip = Math.max(peakFrontSlip, Math.abs(state.alphaFront));
      peakRearSlip = Math.max(peakRearSlip, Math.abs(state.alphaRear));
    }

    // Rear stays planted (|driftAngle| < 6°), front axle saturates before rear (|alpha_front| >= |alpha_rear|)
    expect(maxAbsDriftDeg).toBeLessThan(6.0);
    expect(peakFrontSlip).toBeGreaterThanOrEqual(peakRearSlip);
    expect(Math.abs(state.alphaFront)).toBeGreaterThanOrEqual(Math.abs(state.alphaRear));
  });

  it('maintains crisp steering and trail-braking stability during full braking + steering at 120 km/h with ABS ON', () => {
    const startSpeedMps = 120 / 3.6;
    const state = createInitialVehiclePhysicsState(0, 0, 0, 0, startSpeedMps);
    state.gear = 3;

    let maxAbsYawRate = 0;
    let maxAbsDriftDeg = 0;

    // 1.0s of full brake + full left steer with ABS ON in normal mode
    for (let i = 0; i < 60; i++) {
      stepVehiclePhysicsFixed(
        state,
        makeInput({
          brake: 1.0,
          throttle: 0,
          steerInput: -1.0,
          absEnabled: true,
          tcsEnabled: true,
          steeringMode: 'normal',
          horsepower: 507,
          drivetrain: RWD_SPEC,
        }),
      );
      maxAbsYawRate = Math.max(maxAbsYawRate, Math.abs(state.yawRate));
      maxAbsDriftDeg = Math.max(maxAbsDriftDeg, Math.abs(state.driftAngleRad) * (180 / Math.PI));
    }

    const headingChangeDeg = Math.abs(state.heading) * (180 / Math.PI);
    // Significant deceleration from 120 km/h
    expect(state.vLong).toBeLessThan(startSpeedMps - 6.0);
    // Car keeps turning decisively instead of locking up and plowing straight
    expect(maxAbsYawRate).toBeGreaterThan(0.35);
    expect(headingChangeDeg).toBeGreaterThanOrEqual(15);
    // Trail-braking front load transfer stays controlled without spinning
    expect(maxAbsDriftDeg).toBeLessThan(12);
    expect(state.fzFront).toBeGreaterThan(state.fzRear);
  });

  it('reads LUT road ground height with smooth linear interpolation across 2m LUT nodes (zero step discontinuities)', () => {
    const sStart = 200;
    const sample = makeSample();
    let prevY: number | null = null;
    let maxStepJump = 0;

    // Sample every 0.25m across 10m of graded mountain pass (spanning 5 LUT cells)
    for (let s = sStart; s <= sStart + 10; s += 0.25) {
      activeMountainRoute.sampleAtWorldS(s, sample);
      const y = activeMountainRoute.sampleGroundHeight(sample.x, sample.z, s);
      expect(Number.isFinite(y)).toBe(true);
      if (prevY !== null) {
        maxStepJump = Math.max(maxStepJump, Math.abs(y - prevY));
      }
      prevY = y;
    }

    // Over 0.25m steps on <=10% grade, linear interpolation delta must stay < 0.04m (no 2m stair-stepping!)
    expect(maxStepJump).toBeLessThan(0.04);
  });
});
