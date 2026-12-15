import type { WeatherMode } from '../../store/useConfiguratorStore';

export interface HighwayHandlingState {
  laneX: number;
  latVel: number;
  steerAngle: number;
  slipAngleRad: number;
  yawRad: number;
  rollRad: number;
  rollVel: number;
  pitchRad: number;
  pitchVel: number;
  lateralG: number;
  barrierScrape: number;
}

export interface HighwayHandlingInput {
  dt: number;
  speedKmh: number;
  longAccelMps2: number;
  steerDir: -1 | 0 | 1;
  braking: boolean;
  throttle: boolean;
  shiftKick: number;
  roadCurvature: number;
  roadBankRad: number;
  lookAheadHeading: number;
  weatherMode: WeatherMode;
  rideHeightMm: number;
  horsepower: number;
}

export interface HighwayHandlingResult {
  state: HighwayHandlingState;
  barrierSpeedLossKmh: number;
  tireSlipRatio: number;
}

export function createInitialHandlingState(): HighwayHandlingState {
  return {
    laneX: 0,
    latVel: 0,
    steerAngle: 0,
    slipAngleRad: 0,
    yawRad: 0,
    rollRad: 0,
    rollVel: 0,
    pitchRad: 0,
    pitchVel: 0,
    lateralG: 0,
    barrierScrape: 0,
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Game-grade progressive cornering physics inspired by Assetto Corsa, Forza Horizon & GT7:
 * - Non-linear speed-adaptive steering with automatic counter-steer boost when catching slides
 * - Pacejka-inspired lateral tire grip saturation (tanh curve) with weather & braking friction-circle coupling
 * - Realistic rear slip-angle yaw + 2nd-order spring-damper suspension roll & pitch weight transfer
 */
export function stepHighwayHandling(
  prev: HighwayHandlingState,
  input: HighwayHandlingInput,
): HighwayHandlingResult {
  const dt = clamp(input.dt, 0.001, 0.05);
  const speedMps = Math.max(0, input.speedKmh) / 3.6;

  // 1. Progressive Speed-Adaptive Steering + Forza-style Counter-Steer Boost
  const isCounterSteering =
    input.steerDir !== 0 && Math.sign(input.steerDir) !== Math.sign(prev.latVel) && Math.abs(prev.latVel) > 1.2;
  const speedRateScale = 1 / (1 + Math.max(0, input.speedKmh - 120) / 320);
  const turnInRate =
    input.steerDir === 0
      ? 11.5 // crisp castor self-centering return
      : (isCounterSteering ? 12.8 : 7.8) * speedRateScale;
  const steerAlpha = 1 - Math.exp(-turnInRate * dt);
  const steerAngle = prev.steerAngle + (input.steerDir - prev.steerAngle) * steerAlpha;

  // 2. Peak Lateral Tire Grip (Dry Sport / Supercar / Rain / Snow + Friction-Circle Braking Coupling)
  const weatherGrip = input.weatherMode === 'snow' ? 0.48 : input.weatherMode === 'rain' ? 0.72 : 1.0;
  const chassisGripBonus = input.horsepower >= 650 ? 1.1 : 1.0;
  // Heavy braking uses ~18% of the friction circle; light trail-braking stays sharp
  const brakeGripFactor = input.braking && input.speedKmh > 30 ? 0.82 : 1.0;
  const peakGripMps2 = 11.4 * weatherGrip * chassisGripBonus * brakeGripFactor;

  // 3. Centripetal Cornering Demand vs Banked Superelevation Support
  const rawCentAccel = speedMps * speedMps * input.roadCurvature;
  const bankSupport = 9.81 * Math.sin(input.roadBankRad); // opposes curvature sign -> eases corner load
  const netCornerLoad = clamp((rawCentAccel + bankSupport * 0.52) * 0.42, -12.5, 12.5);
  const outwardPush = -netCornerLoad;

  // 4. Pacejka-Inspired Lateral Tire Force Curve (linear grip inside envelope, smooth progressive saturation above limit)
  const steerAuthority = input.speedKmh > 0.6 ? Math.min(1, 0.36 + input.speedKmh / 140) : 0;
  const highSpeedRatio = 1 / (1 + Math.max(0, input.speedKmh - 140) / 290);
  const desiredLatVel = steerAngle * (3.2 + 6.8 * steerAuthority) * highSpeedRatio * (0.78 + 0.22 * weatherGrip);

  const corneringStiffness = (5.9 + (input.braking && input.speedKmh > 40 ? 0.6 : 0)) * weatherGrip;
  const rawTireDemand = (desiredLatVel - prev.latVel) * corneringStiffness;
  // Smooth Pacejka saturation: crisp bite below limit, realistic progressive slip/understeer above peakGrip
  const tireLatAccel = peakGripMps2 * Math.tanh(rawTireDemand / Math.max(2.0, peakGripMps2));
  const tireSlipRatio = clamp(Math.abs(rawTireDemand) / Math.max(2.0, peakGripMps2), 0, 1.8);

  let nextLatVel = clamp(prev.latVel + (tireLatAccel + outwardPush) * dt, -11.5, 11.5);

  // 5. Lane Integration & Right/Left Concrete Barrier Contact
  const maxLaneX = 6.0;
  const rawNextX = prev.laneX + nextLatVel * dt;
  let nextLaneX = rawNextX;
  let scrapeNow = 0;
  let barrierSpeedLossKmh = 0;

  if (rawNextX > maxLaneX || rawNextX < -maxLaneX) {
    nextLaneX = clamp(rawNextX, -maxLaneX, maxLaneX);
    const wallImpactVel =
      rawNextX > maxLaneX ? Math.max(0, nextLatVel) : Math.max(0, -nextLatVel);
    // Smoothly slide along the guardrail instead of micro-bouncing every 2 frames
    nextLatVel = 0;
    scrapeNow = Math.min(1, (0.28 + wallImpactVel * 0.14) * Math.min(1, input.speedKmh / 55));
    barrierSpeedLossKmh = (18 + scrapeNow * 24) * dt;
  }

  // 6. Authentic Slip-Angle Yaw + Controlled Power-Oversteer Drift Attitude
  const velocitySlip = Math.atan2(nextLatVel, Math.max(13, speedMps));
  const oversteerBias =
    input.throttle && tireSlipRatio > 0.72 && input.speedKmh > 65
      ? Math.sign(steerAngle || input.roadCurvature) * Math.min(0.085, (tireSlipRatio - 0.72) * 0.11)
      : 0;
  const targetSlip = clamp(velocitySlip * 0.78 + oversteerBias, -0.22, 0.22);
  const slipAngleRad = prev.slipAngleRad + (targetSlip - prev.slipAngleRad) * (1 - Math.exp(-9.5 * dt));

  const curveAlignYaw = clamp(input.lookAheadHeading * 0.22, -0.13, 0.13);
  const targetYaw = clamp(slipAngleRad + steerAngle * 0.048 + curveAlignYaw, -0.25, 0.25);
  const yawRad = prev.yawRad + (targetYaw - prev.yawRad) * (1 - Math.exp(-10.5 * dt));

  // 7. Live Lateral G-Force (+ = left turn / body thrown right)
  const cornerG = (speedMps * speedMps * input.roadCurvature) / 9.81;
  const laneChangeG = tireLatAccel / 9.81;
  const rawLatG = clamp(cornerG * 0.76 + laneChangeG * 0.52, -1.65, 1.65);
  const lateralG = prev.lateralG + (rawLatG - prev.lateralG) * (1 - Math.exp(-8.5 * dt));

  // 8. Critically Damped 2nd-Order Spring-Damper Chassis Roll & Pitch Weight Transfer (zeta ~ 1.01 -> zero cornering oscillation!)
  const stiffFactor = 1 + Math.min(0.42, Math.max(0, -input.rideHeightMm / 190));
  const rollSpringK = 56 * stiffFactor;
  const rollDampC = 15.2 * Math.sqrt(stiffFactor);
  const targetRoll = clamp((lateralG * 0.046) / stiffFactor, -0.072, 0.072);
  const rollAcc = (targetRoll - prev.rollRad) * rollSpringK - prev.rollVel * rollDampC;
  const rollVel = clamp(prev.rollVel + rollAcc * dt, -1.2, 1.2);
  const rollRad = clamp(prev.rollRad + rollVel * dt, -0.085, 0.085);

  const pitchSpringK = 52 * stiffFactor;
  const pitchDampC = 14.6 * Math.sqrt(stiffFactor);
  const accelPitch = clamp(-input.longAccelMps2 * 0.0028, -0.024, 0.036);
  const brakeExtra = input.braking && input.speedKmh > 4 ? 0.015 : 0;
  const shiftPitch = -input.shiftKick * 0.013;
  const targetPitch = clamp((accelPitch + brakeExtra + shiftPitch) / Math.sqrt(stiffFactor), -0.04, 0.05);
  const pitchAcc = (targetPitch - prev.pitchRad) * pitchSpringK - prev.pitchVel * pitchDampC;
  const pitchVel = clamp(prev.pitchVel + pitchAcc * dt, -1.2, 1.2);
  const pitchRad = clamp(prev.pitchRad + pitchVel * dt, -0.055, 0.065);

  const barrierScrape = prev.barrierScrape + (scrapeNow - prev.barrierScrape) * (1 - Math.exp(-14 * dt));

  return {
    state: {
      laneX: nextLaneX,
      latVel: nextLatVel,
      steerAngle,
      slipAngleRad,
      yawRad,
      rollRad,
      rollVel,
      pitchRad,
      pitchVel,
      lateralG,
      barrierScrape,
    },
    barrierSpeedLossKmh,
    tireSlipRatio,
  };
}
