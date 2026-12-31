import {
  getDrivetrainHandlingProfile,
  type DriveLayout,
} from '../../config/carDrivetrains';
import type { WeatherMode } from '../../store/useConfiguratorStore';

/**
 * END-TO-END COORDINATE & SIGN CONVENTION (Three.js Right-Handed Frame):
 * - Car nose (front) = +Z, rear = -Z, up = +Y
 * - Chase camera sits behind car (-Z) looking toward +Z:
 *     * SCREEN RIGHT = -X (car's right side)
 *     * SCREEN LEFT  = +X (car's left side)
 * - Driver steering input (`steerInput` in [-1, +1]):
 *     * +1 = RIGHT (D / ArrowRight / Gamepad right)
 *     * -1 = LEFT  (A / ArrowLeft  / Gamepad left)
 *     *  0 = CENTER
 * - Resulting signs when pressing RIGHT (`steerInput = +1`) moving FORWARD (`speedKmh > 0`):
 *     * `steerAngle > 0`          (normalized right lock, +1 = full right)
 *     * `frontWheelSteerRad < 0`  (rotation.y negative rotates +Z tire front toward -X = SCREEN RIGHT, ±30° max)
 *     * `laneX < 0`, `latVel < 0` (car moves toward -X = SCREEN RIGHT)
 *     * `yawRad < 0`              (rotation.y negative points car nose toward -X = SCREEN RIGHT)
 *     * `lateralG < 0`            (centripetal accel toward -X = SCREEN RIGHT)
 *     * `rollRad < 0`             (rotation.z negative leans roof toward +X = SCREEN LEFT / OUTWARD)
 * - Stationary (`|speedKmh| < 0.25`):
 *     * Front wheels turn visually, body NEVER rotates or drifts laterally in place.
 * - Reverse (`speedKmh < -0.25`) + RIGHT (`steerInput = +1`):
 *     * Front wheels point RIGHT (`frontWheelSteerRad < 0`), nose swings LEFT (`yawRad > 0`, inverted!),
 *       rear follows the right-hand turn circle (`laneX < 0`).
 */

export type RoadSurfaceType = 'asphalt' | 'wet' | 'snow' | 'gravel';

/** Maximum physical front-wheel steering angle: exactly ±30 degrees (±π/6 rad) */
export const MAX_FRONT_STEER_RAD = Math.PI / 6;

export const SURFACE_GRIP_MAP: Readonly<Record<RoadSurfaceType, number>> = {
  asphalt: 1.0,
  wet: 0.74,
  gravel: 0.62,
  snow: 0.46,
};

export interface HighwayHandlingState {
  /** World X lateral offset from road centerline (+X = screen left, -X = screen right) */
  laneX: number;
  /** World X lateral velocity in m/s (+X = left, -X = right) */
  latVel: number;
  /** Smoothed driver steering angle in [-1, +1] (+1 = full RIGHT, -1 = full LEFT) */
  steerAngle: number;
  /** Front wheel Y-axis steering angle in radians ([-π/6, +π/6]; negative = points RIGHT -X) */
  frontWheelSteerRad: number;
  /** Rear slip / drift angle in radians */
  slipAngleRad: number;
  /** Sustained handbrake/power drift angle in radians */
  driftAngleRad: number;
  /** Vehicle root Y-axis yaw in radians (negative = nose points RIGHT -X, positive = LEFT +X) */
  yawRad: number;
  /** Chassis Z-axis body roll in radians (negative = roof leans LEFT +X during right turn) */
  rollRad: number;
  rollVel: number;
  /** Chassis X-axis pitch in radians (negative = nose UP squat, positive = nose DOWN brake dive) */
  pitchRad: number;
  pitchVel: number;
  /** Lateral G-force (+ = turning left, - = turning right) */
  lateralG: number;
  /** Continuous barrier scrape intensity 0..1 */
  barrierScrape: number;
  /** Active road surface under the tires */
  surfaceType: RoadSurfaceType;
  /** True when rear wheels are locked by handbrake */
  rearWheelsLocked: boolean;
}

export interface HighwayHandlingInput {
  dt: number;
  /** Signed vehicle speed in km/h (>0 forward, 0 stopped, <0 reverse) */
  speedKmh: number;
  longAccelMps2: number;
  /**
   * Normalized driver steering command in [-1, +1]:
   * +1 = RIGHT (D / ArrowRight), -1 = LEFT (A / ArrowLeft), 0 = straight.
   */
  steerInput: number;
  braking: boolean;
  /** Optional analog brake intensity 0..1 (defaults to braking ? 1 : 0) */
  brakeAmount?: number;
  throttle: boolean;
  /** Optional analog throttle intensity 0..1 (defaults to throttle ? 1 : 0) */
  throttleAmount?: number;
  /** Handbrake / Drift trigger (Space) */
  handbrake?: boolean;
  /** Anti-lock Braking System assist (default true) */
  absEnabled?: boolean;
  /** Traction Control System assist (default true) */
  tcsEnabled?: boolean;
  /** Authentic drivetrain layout (default 'RWD') */
  driveLayout?: DriveLayout;
  /** Tuning stage power gain ratio (>= 1.0, e.g. Stage 3 = 1.42..3.2) */
  powerGainRatio?: number;
  shiftKick: number;
  /** Road centerline curvature in rad/m (+ = left bend toward +X, - = right bend toward -X) */
  roadCurvature: number;
  /** Road banking superelevation in rad (opposes curvature sign so outside edge rises) */
  roadBankRad: number;
  lookAheadHeading: number;
  weatherMode: WeatherMode;
  rideHeightMm: number;
  horsepower: number;
  /** Half-width drivable lane boundary in meters (default 6.0m motorway; ~3.85m mountain pass trail) */
  maxLaneX?: number;
  /** Paved asphalt half-width before entering gravel/dirt shoulder (defaults to maxLaneX - 0.65) */
  asphaltHalfWidth?: number;
  /** Explicit surface override (otherwise inferred from weather + dirt shoulder position) */
  surfaceType?: RoadSurfaceType;
  /** Additional venue surface grip multiplier (1.0 motorway, 0.95 mountain pass) */
  surfaceGripMult?: number;
}

export interface HighwayHandlingResult {
  state: HighwayHandlingState;
  barrierSpeedLossKmh: number;
  /** Outward lateral impact velocity (m/s) when slamming into a barrier/cliff wall */
  barrierImpactVelMps: number;
  /** Camera shake impulse 0..1 produced by wall/rock contact */
  wallShakeImpulse: number;
  /** Extra longitudinal speed loss (km/h) from handbrake sliding & gravel shoulder drag */
  extraSpeedLossKmh: number;
  tireSlipRatio: number;
  /** Driven wheelspin ratio 0..1 (elevated when TCS is OFF + high throttle/Stage 2-3) */
  wheelSpinRatio: number;
  /** Active drift intensity 0..1 */
  driftIntensity: number;
}

export function createInitialHandlingState(): HighwayHandlingState {
  return {
    laneX: 0,
    latVel: 0,
    steerAngle: 0,
    frontWheelSteerRad: 0,
    slipAngleRad: 0,
    driftAngleRad: 0,
    yawRad: 0,
    rollRad: 0,
    rollVel: 0,
    pitchRad: 0,
    pitchVel: 0,
    lateralG: 0,
    barrierScrape: 0,
    surfaceType: 'asphalt',
    rearWheelsLocked: false,
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(edge1 - edge0, 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * FH5 wide-plateau lateral saturation curve (0°–8° crisp grip, 8°–42° 74%–81% rubbery plateau).
 * Shared helper for legacy lane-space handling callers to eliminate ice-like snap drop-offs.
 */
export function evaluateFh5WidePlateauGain(absSlipRatio: number): number {
  if (absSlipRatio <= 1e-6) return 0;
  if (absSlipRatio <= 1.0) {
    return Math.sin((Math.atan(1.65 * absSlipRatio) / Math.atan(1.65)) * Math.PI * 0.5);
  }
  const tKnee = smoothstep(1.0, 1.75, absSlipRatio);
  const tWide = smoothstep(1.75, 5.25, absSlipRatio);
  const kneeVal = 1.0 + (0.81 - 1.0) * tKnee;
  return kneeVal + (0.74 - 0.81) * tWide;
}

/**
 * Pure single-source-of-truth front wheel steering angle calculation:
 * `steerAngle` (+1 = RIGHT, -1 = LEFT) -> Three.js Y rotation in radians (±30° max).
 * Pressing RIGHT (+1) produces NEGATIVE rotation.y so the tire front (+Z) turns strictly toward -X (SCREEN RIGHT).
 */
export function computeFrontWheelSteerRad(steerAngle: number): number {
  return -clamp(steerAngle, -1, 1) * MAX_FRONT_STEER_RAD;
}

/**
 * Resolves the active tire surface from weather and whether the vehicle is on the dirt/gravel shoulder.
 */
export function resolveRoadSurface(
  laneX: number,
  asphaltHalfWidth: number,
  weatherMode: WeatherMode,
  explicitSurface?: RoadSurfaceType,
): RoadSurfaceType {
  if (explicitSurface) return explicitSurface;
  if (Math.abs(laneX) > asphaltHalfWidth) return 'gravel';
  if (weatherMode === 'snow') return 'snow';
  if (weatherMode === 'rain') return 'wet';
  return 'asphalt';
}

/**
 * Game-grade progressive vehicle handling physics (Assetto Corsa / Forza Horizon inspired):
 * - Guaranteed screen-consistent steering (D / +1 = RIGHT = -X; A / -1 = LEFT = +X)
 * - Zero turning in place when stationary; speed-proportional turn authority; realistic inverted yaw in reverse
 * - Smooth steering ramp, castor self-centering, high-speed sensitivity taper & counter-steer boost
 * - Pacejka-inspired lateral grip saturation with RWD / AWD / FWD character & Stage 1-3 power scaling
 * - Controllable handbrake (Space) & counter-steer drift dynamics + ABS / TCS assists
 * - 4 surfaces (asphalt, wet, gravel shoulder, snow) + damped barrier deflection bounce & camera shake
 * - 2nd-order critically damped spring-damper body roll (outward), acceleration squat & brake dive
 */
export function stepHighwayHandling(
  prev: HighwayHandlingState,
  input: HighwayHandlingInput,
): HighwayHandlingResult {
  const dt = clamp(input.dt, 0.001, 0.05);
  const signedSpeedKmh = Number.isFinite(input.speedKmh) ? input.speedKmh : 0;
  const absSpeedKmh = Math.abs(signedSpeedKmh);
  const absSpeedMps = absSpeedKmh / 3.6;
  const isStopped = absSpeedKmh < 0.25;
  const isReversing = signedSpeedKmh <= -0.25;

  const steerCmd = clamp(Number.isFinite(input.steerInput) ? input.steerInput : 0, -1, 1);
  const throttleAmt = clamp(
    input.throttleAmount !== undefined ? input.throttleAmount : input.throttle ? 1 : 0,
    0,
    1,
  );
  const brakeAmt = clamp(
    input.brakeAmount !== undefined ? input.brakeAmount : input.braking ? 1 : 0,
    0,
    1,
  );
  const handbrake = Boolean(input.handbrake);
  const absEnabled = input.absEnabled ?? true;
  const tcsEnabled = input.tcsEnabled ?? true;
  const driveLayout: DriveLayout = input.driveLayout ?? 'RWD';
  const drivetrainProfile = getDrivetrainHandlingProfile(driveLayout);
  const powerGain = clamp(input.powerGainRatio ?? 1.0, 1.0, 3.2);

  const maxLaneX = input.maxLaneX ?? 6.0;
  const asphaltHalfWidth = input.asphaltHalfWidth ?? Math.max(2.2, maxLaneX - 0.65);
  const surfaceType = resolveRoadSurface(
    prev.laneX,
    asphaltHalfWidth,
    input.weatherMode,
    input.surfaceType,
  );

  // 1. Progressive Steering Ramp + Self-Centering Castor Return + High-Speed Sensitivity Reduction
  // World-space steering direction: steerCmd > 0 wants RIGHT (-X), so counter-steering is steering OPPOSITE
  // to current drift/lateral slip direction!
  const desiredWorldSign = -Math.sign(steerCmd); // -1 for RIGHT (-X), +1 for LEFT (+X)
  const isCounterSteering =
    Math.abs(steerCmd) > 0.08 &&
    !isReversing &&
    ((Math.abs(prev.driftAngleRad) > 0.06 &&
      Math.sign(steerCmd) === Math.sign(prev.driftAngleRad)) ||
      (Math.abs(prev.latVel) > 1.2 && desiredWorldSign !== Math.sign(prev.latVel)));

  const highSpeedSteerRateScale = 1 / (1 + Math.max(0, absSpeedKmh - 95) / 230);
  const castorReturnRate = 9.2 + Math.min(5.5, absSpeedKmh / 35);
  const turnInRate =
    Math.abs(steerCmd) < 0.04
      ? castorReturnRate
      : (isCounterSteering ? 13.5 : 8.2) * highSpeedSteerRateScale;
  const steerAlpha = 1 - Math.exp(-turnInRate * dt);
  const steerAngle = clamp(prev.steerAngle + (steerCmd - prev.steerAngle) * steerAlpha, -1, 1);

  // Front wheels ALWAYS turn smoothly (±30° max) even at 0 km/h (visual dry-steering without moving chassis!)
  const frontWheelSteerRad = computeFrontWheelSteerRad(steerAngle);

  // 2. Stationary Lockout: vehicle NEVER rotates or slides sideways while stopped (0 km/h)!
  if (isStopped) {
    const damp = Math.exp(-16 * dt);
    const nextLatVel = Math.abs(prev.latVel) < 0.01 ? 0 : prev.latVel * damp;
    const nextSlip = prev.slipAngleRad * damp;
    const nextDrift = prev.driftAngleRad * damp;
    const nextYaw = prev.yawRad * Math.exp(-12 * dt);
    const nextLatG = prev.lateralG * damp;

    const stiffFactor = 1 + Math.min(0.42, Math.max(0, -input.rideHeightMm / 190));
    const rollAcc = (0 - prev.rollRad) * (56 * stiffFactor) - prev.rollVel * (15.2 * Math.sqrt(stiffFactor));
    const rollVel = clamp(prev.rollVel + rollAcc * dt, -1.2, 1.2);
    const rollRad = clamp(prev.rollRad + rollVel * dt, -0.085, 0.085);

    const pitchAcc = (0 - prev.pitchRad) * (52 * stiffFactor) - prev.pitchVel * (14.6 * Math.sqrt(stiffFactor));
    const pitchVel = clamp(prev.pitchVel + pitchAcc * dt, -1.2, 1.2);
    const pitchRad = clamp(prev.pitchRad + pitchVel * dt, -0.055, 0.065);

    return {
      state: {
        laneX: prev.laneX,
        latVel: nextLatVel,
        steerAngle,
        frontWheelSteerRad,
        slipAngleRad: Math.abs(nextSlip) < 1e-4 ? 0 : nextSlip,
        driftAngleRad: Math.abs(nextDrift) < 1e-4 ? 0 : nextDrift,
        yawRad: Math.abs(nextYaw) < 1e-4 ? 0 : nextYaw,
        rollRad,
        rollVel,
        pitchRad,
        pitchVel,
        lateralG: Math.abs(nextLatG) < 1e-4 ? 0 : nextLatG,
        barrierScrape: prev.barrierScrape * damp,
        surfaceType,
        rearWheelsLocked: handbrake,
      },
      barrierSpeedLossKmh: 0,
      barrierImpactVelMps: 0,
      wallShakeImpulse: 0,
      extraSpeedLossKmh: 0,
      tireSlipRatio: 0,
      wheelSpinRatio: 0,
      driftIntensity: 0,
    };
  }

  // 3. Surface, Weather, Drivetrain (RWD/AWD/FWD) & ABS/TCS Tire Grip Coupling
  const baseSurfaceGrip = SURFACE_GRIP_MAP[surfaceType];
  const weatherAssist =
    surfaceType === 'wet' || surfaceType === 'snow' ? drivetrainProfile.weatherStabilityBonus : 1.0;
  const chassisGripBonus = input.horsepower >= 650 ? 1.1 : 1.0;
  const venueSurfaceMult = clamp(input.surfaceGripMult ?? 1.0, 0.5, 1.2);

  // ABS ON keeps crisp steering during hard braking; ABS OFF locks tires under heavy brake -> sharp understeer!
  const brakeLockupPenalty =
    brakeAmt > 0.55 && absSpeedKmh > 28
      ? absEnabled
        ? 0.86
        : 0.44
      : 1.0 - brakeAmt * 0.08;

  // FWD power-understeer when hammering throttle mid-corner (front tires share traction circle!)
  const fwdUndersteerPenalty =
    driveLayout === 'FWD' && throttleAmt > 0.35 && Math.abs(steerAngle) > 0.12 && !isReversing
      ? 1.0 - drivetrainProfile.throttleUndersteerGain * throttleAmt * Math.min(1, powerGain * 0.45) * 0.34
      : 1.0;

  const peakGripMps2 =
    14.4 *
    baseSurfaceGrip *
    weatherAssist *
    drivetrainProfile.cornerGripMult *
    chassisGripBonus *
    brakeLockupPenalty *
    fwdUndersteerPenalty *
    venueSurfaceMult;

  // 4. Centripetal Road Curvature Load vs Banked Superelevation (zero hidden auto-steer!)
  const effectiveCurvature = isReversing ? -input.roadCurvature : input.roadCurvature;
  const rawCentAccel = absSpeedMps * absSpeedMps * effectiveCurvature;
  const bankSupport = 9.81 * Math.sin(input.roadBankRad);
  const netCornerLoad = clamp((rawCentAccel + bankSupport * 0.65) * 0.82, -26.0, 26.0);
  const outwardPush = -netCornerLoad;

  // 5. Speed-Proportional Steering Authority + High-Speed Sensitivity Taper + Pacejka Lateral Force
  // Strictly scales from 0 at 0 km/h -> full authority around 32 km/h so slow movement turns proportionally!
  const lowSpeedAuthority = clamp(absSpeedMps / 9.2, 0.02, 1.0);
  const highSpeedSens = 1 / (1 + Math.max(0, absSpeedKmh - 125) / 260);

  // World-space steering direction:
  // Pressing RIGHT (steerAngle > 0) ALWAYS targets -X (SCREEN RIGHT) in forward AND follows the right ICR arc in reverse!
  const worldSteerDir = -steerAngle;
  const revLatScale = isReversing ? 0.58 : 1.0;
  const desiredLatVel =
    worldSteerDir *
    (12.8 * lowSpeedAuthority) *
    highSpeedSens *
    revLatScale *
    (0.76 + 0.24 * baseSurfaceGrip);

  const steerActiveMag = Math.min(1, Math.abs(steerAngle) * 3.2);
  // Handbrake drops rear lateral resistance so car slides smoothly into drift!
  const handbrakeGripFactor = handbrake && absSpeedKmh > 16 && !isReversing ? 0.54 : 1.0;
  const corneringStiffness =
    (1.3 + steerActiveMag * 5.3 + (brakeAmt > 0.3 && absSpeedKmh > 35 && absEnabled ? 0.4 : 0)) *
    baseSurfaceGrip *
    handbrakeGripFactor;

  const rawTireDemand = (desiredLatVel - prev.latVel) * corneringStiffness;
  const activeGripCap = peakGripMps2 * (0.28 + 0.72 * steerActiveMag) * handbrakeGripFactor;
  const demandRatio = Math.abs(rawTireDemand) / Math.max(1.8, activeGripCap);
  const tireLatAccel =
    Math.sign(rawTireDemand) * activeGripCap * evaluateFh5WidePlateauGain(demandRatio);
  const tireSlipRatio = clamp(Math.abs(rawTireDemand) / Math.max(2.0, peakGripMps2), 0, 2.0);

  // 6. Driven Wheelspin & TCS / Stage 1-3 Power-Oversteer
  const rawTorqueLoad =
    throttleAmt *
    (input.horsepower / 420) *
    powerGain *
    (1 / Math.max(0.42, baseSurfaceGrip)) *
    (1 / Math.max(0.7, drivetrainProfile.launchTractionMult));
  const speedTractionRelief = 1 / (1 + absSpeedKmh / 140);
  const rawWheelSpin = clamp((rawTorqueLoad * speedTractionRelief - 0.55) * 0.9, 0, 1);
  const wheelSpinRatio = tcsEnabled ? rawWheelSpin * 0.16 : rawWheelSpin;

  let nextLatVel = clamp(prev.latVel + (tireLatAccel + outwardPush) * dt, -17.5, 17.5);

  // 7. Lane Integration & Barrier/Rock Deflection Bounce (NEVER clips through wall, NEVER sticks!)
  const rawNextX = prev.laneX + nextLatVel * dt;
  let nextLaneX = rawNextX;
  let scrapeNow = 0;
  let barrierSpeedLossKmh = 0;
  let barrierImpactVelMps = 0;
  let wallShakeImpulse = 0;

  if (rawNextX > maxLaneX || rawNextX < -maxLaneX) {
    const wallSign = rawNextX > maxLaneX ? 1 : -1;
    nextLaneX = clamp(rawNextX, -maxLaneX, maxLaneX);
    const wallImpactVel =
      wallSign > 0 ? Math.max(0, nextLatVel) : Math.max(0, -nextLatVel);
    barrierImpactVelMps = wallImpactVel;
    // Gentle springy deflection back into the road so the car NEVER embeds or sticks to a rock/guardrail!
    const bounceSpeed = clamp(wallImpactVel * 0.28 + 0.55, 0.45, 3.6);
    nextLatVel = -wallSign * bounceSpeed;
    scrapeNow = clamp((0.36 + wallImpactVel * 0.18) * Math.min(1, absSpeedKmh / 35), 0, 1);
    barrierSpeedLossKmh = (28 + wallImpactVel * 7.5 + scrapeNow * 42) * dt;
    wallShakeImpulse = clamp(0.18 + wallImpactVel * 0.11, 0, 0.85);
  }

  // 8. Handbrake & Power-Oversteer Drift Attitude + Realistic Reverse Yaw Inversion
  let targetDrift = 0;
  if (!isReversing && absSpeedKmh > 18) {
    const turnSignWorld =
      Math.abs(steerAngle) > 0.08
        ? -Math.sign(steerAngle) // -1 for RIGHT turn (-X), +1 for LEFT turn (+X)
        : Math.sign(nextLatVel || effectiveCurvature);

    // Handbrake breaks rear traction cleanly -> nose pitches into corner (same sign as turnSignWorld)
    const handbrakeDrift =
      handbrake && Math.abs(turnSignWorld) > 0
        ? turnSignWorld * clamp(0.24 + (absSpeedKmh / 160) * 0.2, 0.16, 0.42)
        : 0;

    // RWD / Stage 2-3 / TCS OFF throttle power-oversteer
    const tcsDriftMult = tcsEnabled ? 0.35 : 1.38;
    const slipOverThreshold = Math.max(0, tireSlipRatio - (tcsEnabled ? 0.72 : 0.46));
    const powerOversteer =
      throttleAmt > 0.25 && (slipOverThreshold > 0 || wheelSpinRatio > 0.15)
        ? turnSignWorld *
          drivetrainProfile.throttleOversteerGain *
          tcsDriftMult *
          clamp(slipOverThreshold * 0.19 + wheelSpinRatio * 0.22, 0, 0.34)
        : 0;

    // Counter-steering into an active drift stabilizes and smoothly holds the slide!
    const holdingDrift =
      isCounterSteering && Math.abs(prev.driftAngleRad) > 0.07 && throttleAmt > 0.25
        ? prev.driftAngleRad * (tcsEnabled ? 0.65 : 0.88)
        : 0;

    targetDrift = clamp(handbrakeDrift + powerOversteer + holdingDrift * 0.45, -0.46, 0.46);
  }
  const driftRate = handbrake ? 6.5 : isCounterSteering ? 4.2 : 5.8;
  const driftAngleRad =
    prev.driftAngleRad + (targetDrift - prev.driftAngleRad) * (1 - Math.exp(-driftRate * dt));
  const driftIntensity = clamp(Math.abs(driftAngleRad) / 0.36, 0, 1);

  let targetSlip: number;
  let targetYaw: number;
  if (isReversing) {
    // REALISTIC REVERSE STEERING:
    // Turning RIGHT (steerAngle > 0, front wheels pointed -X) while reversing swings the NOSE LEFT (+X -> yawRad > 0)!
    targetSlip = 0;
    const revYawMag = steerAngle * 0.22 * clamp(absSpeedMps / 7.0, 0.05, 1.0);
    targetYaw = clamp(revYawMag, -0.26, 0.26);
  } else {
    const velocitySlip = Math.atan2(nextLatVel, Math.max(12, absSpeedMps));
    targetSlip = clamp(velocitySlip * 0.76 + driftAngleRad * 0.68, -0.46, 0.46);
    const curveAlignYaw = clamp(input.lookAheadHeading * 0.2 * lowSpeedAuthority, -0.13, 0.13);
    const steerYawTerm = -steerAngle * 0.052 * lowSpeedAuthority;
    targetYaw = clamp(targetSlip + steerYawTerm + curveAlignYaw, -0.48, 0.48);
  }

  const slipAngleRad =
    prev.slipAngleRad + (targetSlip - prev.slipAngleRad) * (1 - Math.exp(-9.5 * dt));
  const yawRad = prev.yawRad + (targetYaw - prev.yawRad) * (1 - Math.exp(-10.5 * dt));

  // 9. Lateral G-Force (+ = turning left / body thrown right -X; - = turning right / body thrown left +X)
  const cornerG = (absSpeedMps * absSpeedMps * effectiveCurvature) / 9.81;
  const laneChangeG = tireLatAccel / 9.81;
  const rawLatG = clamp(cornerG * 0.76 + laneChangeG * 0.54, -1.75, 1.75);
  const lateralG = prev.lateralG + (rawLatG - prev.lateralG) * (1 - Math.exp(-8.5 * dt));

  // 10. Critically Damped 2nd-Order Spring-Damper Chassis Roll (Outward) & Pitch (Squat / Brake Dive)
  // Turning RIGHT (lateralG < 0) -> rollRad < 0 -> roof leans LEFT (+X = outward!)
  // Accelerating (longAccelMps2 > 0) -> pitchRad < 0 -> nose lifts UP (squat!)
  // Braking (longAccelMps2 < 0) -> pitchRad > 0 -> nose dips DOWN (dive!)
  const stiffFactor = 1 + Math.min(0.42, Math.max(0, -input.rideHeightMm / 190));
  const rollSpringK = 56 * stiffFactor;
  const rollDampC = 15.2 * Math.sqrt(stiffFactor);
  const targetRoll = clamp((lateralG * 0.048) / stiffFactor, -0.078, 0.078);
  const rollAcc = (targetRoll - prev.rollRad) * rollSpringK - prev.rollVel * rollDampC;
  const rollVel = clamp(prev.rollVel + rollAcc * dt, -1.2, 1.2);
  const rollRad = clamp(prev.rollRad + rollVel * dt, -0.088, 0.088);

  const pitchSpringK = 52 * stiffFactor;
  const pitchDampC = 14.6 * Math.sqrt(stiffFactor);
  const accelPitch = clamp(-input.longAccelMps2 * 0.0031, -0.028, 0.04);
  const brakeExtra = brakeAmt > 0.05 && absSpeedKmh > 4 && !isReversing ? 0.016 * brakeAmt : 0;
  const shiftPitch = -input.shiftKick * 0.014;
  const targetPitch = clamp(
    (accelPitch + brakeExtra + shiftPitch) / Math.sqrt(stiffFactor),
    -0.044,
    0.054,
  );
  const pitchAcc = (targetPitch - prev.pitchRad) * pitchSpringK - prev.pitchVel * pitchDampC;
  const pitchVel = clamp(prev.pitchVel + pitchAcc * dt, -1.2, 1.2);
  const pitchRad = clamp(prev.pitchRad + pitchVel * dt, -0.058, 0.068);

  const barrierScrape =
    prev.barrierScrape + (scrapeNow - prev.barrierScrape) * (1 - Math.exp(-14 * dt));

  // Extra speed drag from handbrake rear lockup & off-road gravel shoulder scrub
  const handbrakeDragKmh = handbrake && !isReversing ? (24 + absSpeedKmh * 0.14) * dt : 0;
  const gravelDragKmh = surfaceType === 'gravel' ? (10 + absSpeedKmh * 0.09) * dt : 0;
  const driftScrubKmh = driftIntensity * 14 * dt;
  const extraSpeedLossKmh = handbrakeDragKmh + gravelDragKmh + driftScrubKmh;

  return {
    state: {
      laneX: nextLaneX,
      latVel: nextLatVel,
      steerAngle,
      frontWheelSteerRad,
      slipAngleRad,
      driftAngleRad,
      yawRad,
      rollRad,
      rollVel,
      pitchRad,
      pitchVel,
      lateralG,
      barrierScrape,
      surfaceType,
      rearWheelsLocked: handbrake,
    },
    barrierSpeedLossKmh,
    barrierImpactVelMps,
    wallShakeImpulse,
    extraSpeedLossKmh,
    tireSlipRatio,
    wheelSpinRatio,
    driftIntensity,
  };
}
