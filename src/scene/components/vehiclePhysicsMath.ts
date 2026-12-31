/**
 * FULL REALISTIC 120 HZ 4-WHEEL RIGID-BODY VEHICLE PHYSICS ENGINE
 * (Headless Pure-Math, Zero-GC, Pacejka Magic Formula + Combined-Slip Friction Ellipse).
 *
 * Architectural guarantees:
 * - Fixed 120 Hz substepping (dt = 1 / 120) + alpha render interpolation (zero micro-stutter, zero GC)
 * - Strictly 2 physics modes:
 *     1. 'normal' (Normal Sürüş — default): Full realistic 4-wheel rigid-body vehicle dynamics
 *     2. 'drift'  (Drift Modu): Same 4-wheel physics with real pro drift mechanical setup
 *        (±50° angle kit, welded/100% locked rear diff, rear-biased torque, high-grip fronts,
 *         progressive-breakaway rear tires, stiffer rear ARB, fast hydraulic handbrake)
 * - Independent 4-wheel vertical load transfer (FL, FR, RL, RR): static + longitudinal + lateral + aero downforce
 * - Authentic Pacejka Magic Formula + per-wheel combined-slip friction ellipse
 * - Realistic RPM torque curve, gearRatio * finalDrive transmission, RWD/AWD/FWD & LSD, 65/35 brake bias, ABS/TCS
 * - Natural keyboard steering rate + physical caster self-aligning torque + Ackermann front geometry
 * - Critically damped 4-wheel suspension roll/dive/squat & < 2 m/s kinematic shimmy-free blend
 *
 * Coordinate & Sign Convention (Three.js right-handed):
 * - At heading = 0: car nose points +Z, car LEFT is +X, car RIGHT is -X, up is +Y
 * - Forward unit vector:  fwd  = (sin(heading), 0, cos(heading))
 * - Left unit vector:     left = (cos(heading), 0, -sin(heading))
 * - Driver input steerInput in [-1, +1]: +1 = RIGHT (D / ArrowRight), -1 = LEFT (A / ArrowLeft)
 * - Physical front wheel steerAngle:
 *     * RIGHT (+1) => steerAngle < 0 (Three.js rotation.y negative points tire +Z toward -X = SCREEN RIGHT)
 *     * LEFT  (-1) => steerAngle > 0 (points tire +Z toward +X = SCREEN LEFT)
 * - Heading & yawRate:
 *     * Turning RIGHT moving forward => yawRate < 0, heading decreases
 *     * Turning LEFT  moving forward => yawRate > 0, heading increases
 *     * Turning RIGHT moving REVERSE => yawRate > 0 (nose swings left, realistic reverse)
 */

import {
  getDrivetrainHandlingProfile,
  type CarDrivetrainSpec,
} from '../../config/carDrivetrains';
import type { SteeringMode, WeatherMode } from '../../store/useConfiguratorStore';
import type { RoadSurfaceType } from './highwayHandlingMath';
import type { RoadWorldProjection, WorldRoadQuery } from './highwayCurveMath';

export const FIXED_PHYSICS_HZ = 120;
export const FIXED_PHYSICS_DT = 1 / FIXED_PHYSICS_HZ;

const DEG2RAD = Math.PI / 180;

/** Normal street/sport maximum front-wheel kingpin steering lock: ±30° */
export const MAX_STEER_ANGLE_RAD = Math.PI / 6;
/** Pro Drift Angle Kit maximum front-wheel steering lock: ±50° */
export const DRIFT_MAX_STEER_ANGLE_RAD = 50 * DEG2RAD;

const GRAVITY = 9.81;
const AIR_DENSITY = 1.225;
const DRAG_COEFF = 0.31;
const DOWNFORCE_CL = 0.38;
const FRONTAL_AREA = 2.25;
const ROLLING_RESISTANCE_COEFF = 0.015;

// Vehicle rigid-body physical parameters (sport sedan / GT baseline)
const MASS_KG = 1660;
const YAW_INERTIA_IZ = 3350; // Realistic sport sedan/GT yaw inertia (prevents top-like instant spin)
const WHEELBASE_LF = 1.37; // CG to front axle (m) -> ~52% static front weight bias
const WHEELBASE_LR = 1.48; // CG to rear axle (m)
const WHEELBASE_L = WHEELBASE_LF + WHEELBASE_LR; // 2.85 m
const TRACK_WIDTH = 1.64; // Left-to-right wheel track (m)
const HALF_TRACK = TRACK_WIDTH * 0.5;
const CG_HEIGHT = 0.48; // Realistic sport-car center of gravity height (0.45–0.52m)
const WHEEL_RADIUS = 0.34; // Tire radius (m)
const IDLE_RPM = 850;
const BRAKE_BIAS_FRONT = 0.65;
const BRAKE_BIAS_REAR = 0.35;

export const SURFACE_MU_MAP: Readonly<Record<RoadSurfaceType, number>> = {
  asphalt: 1.14,
  wet: 0.76,
  gravel: 0.62,
  snow: 0.44,
};

/**
 * Mechanical setup parameters differentiating Normal Sürüş ('normal') and Drift Modu ('drift').
 * Zero arcade rails or fake drift locks — purely real chassis/tire/diff/steering geometry.
 */
export const PHYSICS_MODE_SETUP = {
  normal: {
    maxSteerRad: MAX_STEER_ANGLE_RAD, // ±30°
    frontTireMuMult: 0.96,
    rearTireMuMult: 1.18, // +23% rear lateral grip => natural road-car understeer (front saturates before rear)
    pacejkaFrontB: 10.2,
    pacejkaFrontC: 1.54,
    pacejkaFrontE: 0.58, // Distinct post-peak front drop-off => natural wide understeer push at cornering limit
    pacejkaRearB: 13.0, // ~25% higher rear cornering stiffness => planted rear axle in normal driving
    pacejkaRearC: 1.35,
    pacejkaRearE: -0.25, // Broad progressive rear plateau (zero sudden snap breakaway)
    /** Front share of lateral roll stiffness (higher front ARB => natural limit understeer) */
    arbFrontFrac: 0.62,
    /** Torque-sensing LSD lock ratio (0 = open, 1 = welded) */
    lsdLockRatio: 0.45,
    /** Handbrake hydraulic engage time (s) */
    handbrakeEngageTime: 0.11,
    handbrakeReleaseTime: 0.16,
    /** Natural caster self-aligning gain (pneumatic trail) */
    casterSelfAlignGain: 0.22,
  },
  drift: {
    maxSteerRad: DRIFT_MAX_STEER_ANGLE_RAD, // ±50° angle kit
    frontTireMuMult: 1.18, // Sticky front tires for crisp nose control
    rearTireMuMult: 0.90, // Higher-pressure rear tires for smooth progressive breakaway
    pacejkaFrontB: 11.8,
    pacejkaFrontC: 1.42,
    pacejkaFrontE: 0.35,
    pacejkaRearB: 8.6,
    pacejkaRearC: 1.28,
    pacejkaRearE: -0.35, // Negative E => softer, broader progressive post-peak breakaway curve
    /** Stiffer rear anti-roll bar => greater rear lateral load transfer => easier rear rotation */
    arbFrontFrac: 0.42,
    /** 100% Welded / Locked rear differential */
    lsdLockRatio: 1.0,
    /** Fast-acting hydraulic drift handbrake */
    handbrakeEngageTime: 0.055,
    handbrakeReleaseTime: 0.12,
    /** High-caster drift knuckle self-aligning trail */
    casterSelfAlignGain: 0.34,
  },
} as const;

export function getMaxSteerAngleRad(steeringMode: SteeringMode = 'normal'): number {
  return steeringMode === 'drift'
    ? PHYSICS_MODE_SETUP.drift.maxSteerRad
    : PHYSICS_MODE_SETUP.normal.maxSteerRad;
}

/**
 * Authentic bell-shaped engine torque curve normalized to [0..1] across RPM ratio (0 = idle, 1 = redline).
 * Produces realistic low-end torque build, broad mid-to-high powerband peak, and slight top-end taper.
 */
export function evaluateEngineTorqueCurve(rpmRatio: number): number {
  const r = clamp(rpmRatio, 0, 1);
  if (r < 0.55) {
    // Smooth rise from 64% torque at idle to 100% at 55% redline
    const u = r / 0.55;
    return 0.64 + 0.36 * (u * (2 - u));
  }
  if (r <= 0.84) {
    // Broad peak torque plateau (98%–100%)
    return 1.0 - 0.02 * ((r - 0.55) / 0.29);
  }
  // Natural volumetric-efficiency taper toward redline (98% -> 88%)
  const u = (r - 0.84) / 0.16;
  return 0.98 - 0.10 * u * u;
}

/**
 * Full Pacejka Magic Formula (unsigned magnitude for positive slip x >= 0):
 *   y(x) = D * sin(C * atan(B * x - E * (B * x - atan(B * x))))
 * where D = Fz * mu.
 */
export function pacejkaMagicFormula(
  fz: number,
  slip: number,
  mu: number,
  B = 11.2,
  C = 1.45,
  E = 0.42,
): number {
  if (fz <= 0 || slip === 0 || mu <= 0) return 0;
  const x = Math.abs(slip);
  const bx = B * x;
  const mag = fz * mu * Math.sin(C * Math.atan(bx - E * (bx - Math.atan(bx))));
  return Math.sign(slip) * mag;
}

/**
 * Odd lateral tire force opposing lateral slip angle `alphaRad` (positive alpha => negative Fy).
 */
export function pacejkaLateralForce(
  fz: number,
  alphaRad: number,
  mu: number,
  stiffnessB = 11.2,
  shapeC = 1.45,
  curvatureE = 0.42,
): number {
  if (alphaRad === 0 || fz <= 0) return 0;
  return -pacejkaMagicFormula(fz, alphaRad, mu, stiffnessB, shapeC, curvatureE);
}

export interface VehiclePhysicsState {
  // 1. World-space Rigid Body Pose & Velocity (latest 120 Hz substep)
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  yawRate: number;

  // 1b. Previous Substep Pose Snapshot & Alpha-Interpolated Render Pose (ZERO micro-stutter)
  prevX: number;
  prevY: number;
  prevZ: number;
  prevHeading: number;
  prevGroundPitch: number;
  prevGroundRoll: number;
  prevBodyPitch: number;
  prevBodyRoll: number;
  renderX: number;
  renderY: number;
  renderZ: number;
  renderHeading: number;
  renderGroundPitch: number;
  renderGroundRoll: number;
  renderBodyPitch: number;
  renderBodyRoll: number;
  interpAlpha: number;

  // 2. Steering, Caster Self-Align, 4-Wheel Spin & Suspension [FL, FR, RL, RR]
  steerAngle: number;
  /** Physical caster self-aligning bias (rad) */
  counterSteerBias: number;
  /** Physical & visual front-wheel center steering angle (rad) */
  visualSteerAngle: number;
  /** Active maximum front-wheel lock angle for current mode (30° normal / 50° drift) */
  activeMaxSteerRad: number;
  wheelSpin: [number, number, number, number];
  susp: [number, number, number, number];
  /** Smooth 0..1 hydraulic handbrake pressure envelope */
  handbrakeGripBlend: number;
  /** Smooth 0..1 hydraulic service-brake pedal pressure (~0.11s keyboard ramp) */
  brakePressure: number;

  // 3. Drivetrain & Engine State
  rpm: number;
  gear: number; // -1 = R, 0 = N, 1..N
  shiftCutTimer: number;
  shiftJolt: number;
  upshiftEvent: boolean;
  downshiftEvent: boolean;
  reverseHoldTimer: number;
  revLimiterActive: boolean;
  flameTrigger: number;
  /** True when rear differential is 100% locked (welded diff in Drift Mode) */
  rearDiffLocked: boolean;

  // 4. Ground Alignment (4-wheel terrain heights) & Critically Damped Body Roll/Pitch
  groundPitch: number;
  groundRoll: number;
  bodyRoll: number;
  bodyRollVel: number;
  bodyPitch: number;
  bodyPitchVel: number;

  // 5. Live 4-Wheel Physics & Debug Telemetry
  vLong: number;
  vLat: number;
  aLong: number;
  aLat: number;
  lateralG: number;
  longG: number;
  alphaFront: number;
  alphaRear: number;
  fzFront: number;
  fzRear: number;
  /** Independent 4-wheel vertical loads in Newtons: [FL, FR, RL, RR] */
  wheelFz: [number, number, number, number];
  /** Independent 4-wheel slip angles in radians: [FL, FR, RL, RR] */
  wheelSlipAngle: [number, number, number, number];
  /** Independent 4-wheel longitudinal slip ratios: [FL, FR, RL, RR] */
  wheelSlipRatio: [number, number, number, number];
  /** Total aerodynamic downforce in Newtons (0.5 * rho * Cl * A * v^2) */
  downforceN: number;
  tireSlipRatio: number;
  driftAngleRad: number;
  driftIntensity: number;
  wheelSpinRatio: number;
  rearWheelsLocked: boolean;
  absActive: boolean;
  tcsActive: boolean;
  surfaceType: RoadSurfaceType;

  // 6. Road Projection Metadata (query-only — NEVER drives the car)
  worldS: number;
  signedDist: number;
  roadHeading: number;
  roadBank: number;
  roadGrade: number;
  roadCurvature: number;

  // 7. Barrier Contact State
  barrierScrape: number;
  barrierImpactVelMps: number;
  barrierSide: -1 | 0 | 1;
  wallShakeImpulse: number;

  // 8. Fixed 120 Hz Substep Accumulator
  substepAccumulator: number;
}

export interface VehiclePhysicsInput {
  dt: number;
  /** Throttle pedal 0..1 */
  throttle: number;
  /** Brake pedal 0..1 */
  brake: number;
  /** Driver steer command [-1..+1]: +1 = RIGHT (D / ArrowRight), -1 = LEFT (A / ArrowLeft) */
  steerInput: number;
  handbrake: boolean;
  engineRunning: boolean;
  transmissionMode: 'auto' | 'manual';
  manualShiftCommand: -1 | 0 | 1;
  /** Physics driving mode: 'normal' (Normal Sürüş — default) vs 'drift' (Drift Modu) */
  steeringMode?: SteeringMode;
  absEnabled: boolean;
  tcsEnabled: boolean;
  horsepower: number;
  redlineRpm: number;
  drivetrain: CarDrivetrainSpec;
  throttleResponseMult: number;
  popMultiplier: number;
  suspensionStiffnessMult: number;
  weatherMode: WeatherMode;
  /** Optional world road/terrain query (ground heights, surface type, barrier bounds) */
  roadQuery: WorldRoadQuery | null;
  asphaltHalfWidth: number;
  barrierHalfWidth: number;
  /** If true (e.g., Time Attack 3-2-1 launch control), holds brakes locked while letting engine rev freely */
  launchHold?: boolean;
  /** Optional hard velocity clamp for gentle finish plaza stop */
  forceStopBrake?: boolean;
}

const _projScratch: RoadWorldProjection = {
  worldS: 0,
  signedDist: 0,
  centerX: 0,
  centerY: 0,
  centerZ: 0,
  roadHeading: 0,
  roadBank: 0,
  roadGrade: 0,
  curvature: 0,
  surfaceY: 0,
  normalX: 0,
  normalY: 1,
  normalZ: 0,
  leftX: 1,
  leftZ: 0,
};

function clamp(v: number, lo: number, hi: number): number {
  if (!Number.isFinite(v)) return lo;
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(edge1 - edge0, 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
}

function lerpAngleShort(from: number, to: number, t: number): number {
  let diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return from + diff * t;
}

export function createInitialVehiclePhysicsState(
  x = 0,
  y = 0,
  z = 0,
  heading = 0,
  initialSpeedMps = 0,
): VehiclePhysicsState {
  const fzFront = MASS_KG * GRAVITY * (WHEELBASE_LR / WHEELBASE_L);
  const fzRear = MASS_KG * GRAVITY * (WHEELBASE_LF / WHEELBASE_L);
  return {
    x,
    y,
    z,
    vx: Math.sin(heading) * initialSpeedMps,
    vz: Math.cos(heading) * initialSpeedMps,
    heading,
    yawRate: 0,
    prevX: x,
    prevY: y,
    prevZ: z,
    prevHeading: heading,
    prevGroundPitch: 0,
    prevGroundRoll: 0,
    prevBodyPitch: 0,
    prevBodyRoll: 0,
    renderX: x,
    renderY: y,
    renderZ: z,
    renderHeading: heading,
    renderGroundPitch: 0,
    renderGroundRoll: 0,
    renderBodyPitch: 0,
    renderBodyRoll: 0,
    interpAlpha: 1,
    steerAngle: 0,
    counterSteerBias: 0,
    visualSteerAngle: 0,
    activeMaxSteerRad: MAX_STEER_ANGLE_RAD,
    wheelSpin: [0, 0, 0, 0],
    susp: [0, 0, 0, 0],
    handbrakeGripBlend: 0,
    brakePressure: 0,
    rpm: IDLE_RPM,
    gear: initialSpeedMps > 0.5 ? 1 : 0,
    shiftCutTimer: 0,
    shiftJolt: 0,
    upshiftEvent: false,
    downshiftEvent: false,
    reverseHoldTimer: 0,
    revLimiterActive: false,
    flameTrigger: 0,
    rearDiffLocked: false,
    groundPitch: 0,
    groundRoll: 0,
    bodyRoll: 0,
    bodyRollVel: 0,
    bodyPitch: 0,
    bodyPitchVel: 0,
    vLong: initialSpeedMps,
    vLat: 0,
    aLong: 0,
    aLat: 0,
    lateralG: 0,
    longG: 0,
    alphaFront: 0,
    alphaRear: 0,
    fzFront,
    fzRear,
    wheelFz: [fzFront * 0.5, fzFront * 0.5, fzRear * 0.5, fzRear * 0.5],
    wheelSlipAngle: [0, 0, 0, 0],
    wheelSlipRatio: [0, 0, 0, 0],
    downforceN: 0,
    tireSlipRatio: 0,
    driftAngleRad: 0,
    driftIntensity: 0,
    wheelSpinRatio: 0,
    rearWheelsLocked: false,
    absActive: false,
    tcsActive: false,
    surfaceType: 'asphalt',
    worldS: 0,
    signedDist: 0,
    roadHeading: heading,
    roadBank: 0,
    roadGrade: 0,
    roadCurvature: 0,
    barrierScrape: 0,
    barrierImpactVelMps: 0,
    barrierSide: 0,
    wallShakeImpulse: 0,
    substepAccumulator: 0,
  };
}

/**
 * Integrates a single exact 120 Hz 4-wheel rigid-body physics substep (`dt = 1 / 120`) in place (ZERO GC).
 */
export function stepVehiclePhysicsSubstep(
  s: VehiclePhysicsState,
  input: VehiclePhysicsInput,
  dt: number,
  manualShiftThisStep: -1 | 0 | 1,
): void {
  const { drivetrain, redlineRpm, horsepower, throttleResponseMult, suspensionStiffnessMult } = input;
  const drivetrainProfile = getDrivetrainHandlingProfile(drivetrain.driveLayout);
  const steeringMode: SteeringMode = input.steeringMode === 'drift' ? 'drift' : 'normal';
  const isDriftMode = steeringMode === 'drift';
  const setup = isDriftMode ? PHYSICS_MODE_SETUP.drift : PHYSICS_MODE_SETUP.normal;
  const maxSteerRad = setup.maxSteerRad;
  s.activeMaxSteerRad = maxSteerRad;
  s.rearDiffLocked = isDriftMode;

  const maxGear = drivetrain.gearTopSpeeds.length;
  const gearTopMps = (g: number) =>
    drivetrain.gearTopSpeeds[clamp(g, 1, maxGear) - 1] / 3.6;

  // 1. Decompose world velocity (vx, vz) into vehicle-local forward (vLong) and left (vLat)
  const sinH = Math.sin(s.heading);
  const cosH = Math.cos(s.heading);
  const vLong = s.vx * sinH + s.vz * cosH;
  const vLat = s.vx * cosH - s.vz * sinH;
  const speedMps = Math.hypot(vLong, vLat);
  const absVLong = Math.abs(vLong);

  const driftAnglePre =
    speedMps > 2.0 && vLong > 0.5 ? Math.atan2(vLat, Math.max(vLong, 1.0)) : 0;

  // 2. Speed-Sensitive Realistic Steering Angle & Natural Input Ramp (GT7 / AC Keyboard Filter)
  // Sign convention: steerInput +1 (RIGHT) => steerAngle NEGATIVE
  const steerCmd = clamp(input.steerInput, -1, 1);
  // Realistic speed-dependent front-wheel lock curve in normal mode:
  // 0-40 km/h: 28°-30° | 80 km/h: ~11.5° | 120 km/h: ~6.8° | 200+ km/h: ~2.5°-3.2°
  const speedEff = Math.max(0, speedMps - 10.5);
  const speedSteerFalloff = 0.105;
  const minSteerRad = 2.5 * DEG2RAD;
  const effectiveMaxSteerRad = isDriftMode
    ? maxSteerRad
    : clamp(
        maxSteerRad / (1 + speedEff * speedSteerFalloff + speedEff * speedEff * 0.0018),
        minSteerRad,
        maxSteerRad,
      );
  const targetSteerAngle = clamp(
    -steerCmd * effectiveMaxSteerRad,
    -effectiveMaxSteerRad,
    effectiveMaxSteerRad,
  );
  // Natural human steering-wheel turn-in speed (calmer at high speed) & crisp caster self-centering
  const steerInRate = isDriftMode
    ? 9.5
    : clamp(6.6 / (1 + speedMps * 0.025), 3.4, 6.6);
  const steerReturnRate = 9.5 + clamp(speedMps * 0.16, 0, 7.0);
  const steerRate = Math.abs(steerCmd) > 0.03 ? steerInRate : steerReturnRate;
  s.steerAngle += (targetSteerAngle - s.steerAngle) * (1 - Math.exp(-steerRate * dt));
  s.steerAngle = clamp(s.steerAngle, -effectiveMaxSteerRad, effectiveMaxSteerRad);

  // Physical pneumatic-trail caster self-aligning torque when driver releases steering wheel during a slide
  const handsOffFrac = clamp(1 - Math.abs(steerCmd) / 0.15, 0, 1);
  const fwdCasterGate = smoothstep(2.0, 8.0, vLong);
  const casterBias = clamp(
    driftAnglePre * setup.casterSelfAlignGain * handsOffFrac * fwdCasterGate,
    -effectiveMaxSteerRad * 0.55,
    effectiveMaxSteerRad * 0.55,
  );
  s.counterSteerBias = casterBias;

  const centerSteerAngle = clamp(s.steerAngle + casterBias, -maxSteerRad, maxSteerRad);
  s.visualSteerAngle += (centerSteerAngle - s.visualSteerAngle) * (1 - Math.exp(-26 * dt));

  // 3. Query road/terrain under vehicle center (read-only surface/elevation/bounds)
  let normalX = 0;
  let normalZ = 0;
  let hasRoad = false;
  if (input.roadQuery) {
    hasRoad = true;
    input.roadQuery.projectWorldPoint(s.x, s.z, s.worldS, _projScratch);
    s.worldS = _projScratch.worldS;
    s.signedDist = _projScratch.signedDist;
    s.roadHeading = _projScratch.roadHeading;
    s.roadBank = _projScratch.roadBank;
    s.roadGrade = _projScratch.roadGrade;
    s.roadCurvature = _projScratch.curvature;
    normalX = _projScratch.normalX;
    normalZ = _projScratch.normalZ;
  }

  const onGravelShoulder = hasRoad && Math.abs(s.signedDist) > input.asphaltHalfWidth;
  s.surfaceType = onGravelShoulder
    ? 'gravel'
    : input.weatherMode === 'snow'
      ? 'snow'
      : input.weatherMode === 'rain'
        ? 'wet'
        : 'asphalt';
  const mu = SURFACE_MU_MAP[s.surfaceType];

  // 4. Launch Hold (Time Attack 3-2-1 countdown)
  if (input.launchHold) {
    s.vx = 0;
    s.vz = 0;
    s.yawRate = 0;
    s.vLong = 0;
    s.vLat = 0;
    s.aLong = 0;
    s.aLat = 0;
    s.gear = 1;
    const targetRpm = input.engineRunning
      ? IDLE_RPM + clamp(input.throttle, 0, 1) * (redlineRpm * 0.72 - IDLE_RPM)
      : 0;
    s.rpm += (targetRpm - s.rpm) * (1 - Math.exp(-10 * dt));
    s.alphaFront = 0;
    s.alphaRear = 0;
    return;
  }

  // 5. Transmission & Realistic RPM Torque Curve Engine Model
  const throttleIn = input.forceStopBrake ? 0 : clamp(input.throttle, 0, 1);
  const brakeIn = input.forceStopBrake ? 0.85 : clamp(input.brake, 0, 1);
  const handbrake = !input.forceStopBrake && input.handbrake;

  if (s.shiftCutTimer > 0) s.shiftCutTimer = Math.max(0, s.shiftCutTimer - dt);
  if (s.shiftJolt > 0) s.shiftJolt = Math.max(0, s.shiftJolt - dt * 5.5);

  if (input.transmissionMode === 'manual' && manualShiftThisStep !== 0) {
    const prevG = s.gear;
    const nextG = clamp(s.gear + manualShiftThisStep, -1, maxGear);
    if (nextG !== prevG) {
      s.gear = nextG;
      if (nextG > 0 && prevG > 0) {
        if (manualShiftThisStep < 0 && absVLong > 4.5) {
          const lowerWheelRpm = (Math.max(0, vLong) / Math.max(gearTopMps(nextG), 4)) * redlineRpm;
          s.rpm = clamp(Math.max(s.rpm + 980, lowerWheelRpm + 520), IDLE_RPM + 600, redlineRpm - 140);
          s.bodyPitchVel += 0.16;
          s.downshiftEvent = true;
          s.flameTrigger = Math.max(s.flameTrigger, 0.95);
        } else if (manualShiftThisStep > 0) {
          s.shiftCutTimer = 0.105;
          const nextWheelRpm = (Math.max(0, vLong) / Math.max(gearTopMps(nextG), 4)) * redlineRpm;
          s.rpm = clamp(s.rpm * 0.28 + nextWheelRpm * 0.72, IDLE_RPM, redlineRpm - 180);
          s.bodyPitchVel += 0.36;
          s.shiftJolt = 1.0;
          s.upshiftEvent = true;
          if (s.rpm > redlineRpm * 0.52) {
            s.flameTrigger = Math.max(s.flameTrigger, 0.9);
          }
        }
      }
    }
  }

  let drivingThrottle = throttleIn;
  let serviceBrake = brakeIn;

  if (input.transmissionMode === 'auto') {
    if (s.gear === -1) {
      if (throttleIn > 0.05) {
        if (vLong < -0.6) {
          drivingThrottle = 0;
          serviceBrake = throttleIn;
        } else {
          s.gear = 1;
          s.reverseHoldTimer = 0;
        }
      } else if (brakeIn > 0.05) {
        drivingThrottle = brakeIn;
        serviceBrake = 0;
      } else {
        drivingThrottle = 0;
        serviceBrake = 0;
      }
    } else {
      if (brakeIn > 0.05 && vLong <= 0.35) {
        s.reverseHoldTimer += dt;
        if (s.reverseHoldTimer >= 0.22 && !input.forceStopBrake) {
          s.gear = -1;
          drivingThrottle = brakeIn;
          serviceBrake = 0;
        }
      } else {
        s.reverseHoldTimer = 0;
        if (throttleIn > 0.04 && s.gear < 1) {
          s.gear = 1;
        }
        if (s.gear >= 1) {
          const curTop = gearTopMps(s.gear);
          const ratioRpm = (Math.max(0, vLong) / Math.max(curTop, 4)) * redlineRpm;
          if (ratioRpm >= redlineRpm * 0.96 && s.gear < maxGear && throttleIn > 0.1) {
            s.gear += 1;
            s.shiftCutTimer = 0.082;
            const nextWheelRpm = (Math.max(0, vLong) / Math.max(gearTopMps(s.gear), 4)) * redlineRpm;
            s.rpm = clamp(s.rpm * 0.26 + nextWheelRpm * 0.74, IDLE_RPM, redlineRpm - 180);
            s.bodyPitchVel += 0.34;
            s.shiftJolt = 1.0;
            s.upshiftEvent = true;
            s.flameTrigger = Math.max(s.flameTrigger, 1.0);
          } else if (s.gear > 1 && ratioRpm < redlineRpm * 0.36) {
            s.gear -= 1;
            if (vLong > 5.5) {
              const lowerWheelRpm = (Math.max(0, vLong) / Math.max(gearTopMps(s.gear), 4)) * redlineRpm;
              s.rpm = clamp(Math.max(s.rpm + 920, lowerWheelRpm + 480), IDLE_RPM + 600, redlineRpm - 140);
              s.bodyPitchVel += 0.14;
              s.downshiftEvent = true;
              s.flameTrigger = Math.max(s.flameTrigger, 0.88);
            }
          }
          if (absVLong < 0.25 && throttleIn < 0.02 && brakeIn < 0.02) {
            s.gear = 0;
          }
        }
      }
    }
  } else if (s.gear === -1) {
    drivingThrottle = throttleIn;
    serviceBrake = brakeIn;
  }

  const maxSpeedMps = drivetrain.topSpeedKmh / 3.6;
  const hyperRatio = drivetrain.topSpeedKmh > 500 ? drivetrain.topSpeedKmh / 440 : 1.0;
  const effectiveGearTop = s.gear === -1 ? 16.5 : s.gear >= 1 ? gearTopMps(s.gear) : 14;
  const wheelRpm =
    s.gear === -1
      ? (Math.max(0, -vLong) / effectiveGearTop) * (redlineRpm * 0.85)
      : s.gear >= 1
        ? (Math.max(0, vLong) / Math.max(effectiveGearTop, 4)) * redlineRpm
        : IDLE_RPM;

  s.revLimiterActive = false;
  let driveForceTotal = 0;

  if (input.engineRunning && s.gear !== 0) {
    const torqueCut = s.shiftCutTimer > 0 ? 0.15 : 1.0;
    const revSign = s.gear === -1 ? -1 : 1;
    const atGearTop =
      (s.gear === -1 && -vLong >= 16.0) ||
      (s.gear >= 1 && (vLong >= maxSpeedMps || (input.transmissionMode === 'manual' && vLong >= effectiveGearTop)));

    if (atGearTop && drivingThrottle > 0.1) {
      s.revLimiterActive = true;
      driveForceTotal = 0;
      s.flameTrigger = Math.max(s.flameTrigger, 0.78);
    } else if (drivingThrottle > 0.02) {
      // Authentic RPM torque curve + exact overall gear ratio (gearRatio * finalDrive)
      const rpmRatio = clamp((s.rpm - IDLE_RPM) / Math.max(redlineRpm - IDLE_RPM, 1000), 0, 1);
      const torqueCurveMult = evaluateEngineTorqueCurve(rpmRatio);
      const redlineRadPerSec = (redlineRpm * Math.PI * 2) / 60;
      // Peak engine torque derived from HP & redline, boosted by Stage/Turbo throttleResponseMult
      const peakPowerWatts = horsepower * 745.7 * throttleResponseMult * (hyperRatio * hyperRatio);
      const peakTorqueNm = peakPowerWatts / (redlineRadPerSec * 0.76);
      const engineTorqueNm = peakTorqueNm * torqueCurveMult * drivingThrottle * torqueCut;
      // Overall gear ratio = (redline wheel omega) / (gear top speed / wheel radius)
      const overallGearRatio = (redlineRadPerSec * WHEEL_RADIUS) / Math.max(effectiveGearTop, 6.0);
      const drivetrainEff = 0.87;
      driveForceTotal = revSign * ((engineTorqueNm * overallGearRatio * drivetrainEff) / WHEEL_RADIUS);
    }

    // Engine braking off-throttle
    if (drivingThrottle < 0.04 && absVLong > 1.2) {
      driveForceTotal -= Math.sign(vLong) * (420 + (s.rpm / Math.max(4000, redlineRpm)) * 680);
    }

    const clutchFloor =
      drivingThrottle > 0.05 && absVLong < 5.5
        ? IDLE_RPM + drivingThrottle * 2400
        : IDLE_RPM;
    const spinFlare = s.wheelSpinRatio * 1450;
    let targetRpm = Math.max(clutchFloor, wheelRpm + spinFlare);
    if (s.revLimiterActive) targetRpm = redlineRpm - 140;
    targetRpm = clamp(targetRpm, IDLE_RPM, redlineRpm - 30);
    s.rpm += (targetRpm - s.rpm) * (1 - Math.exp(-(targetRpm < s.rpm ? 16 : 11) * dt));
  } else if (input.engineRunning) {
    const targetRpm = IDLE_RPM + throttleIn * (redlineRpm - 160 - IDLE_RPM);
    s.rpm += (targetRpm - s.rpm) * (1 - Math.exp(-9 * dt));
  } else {
    s.rpm = Math.max(0, s.rpm - 3200 * dt);
  }

  // 6. Independent 4-Wheel Dynamic Vertical Load Transfer + Speed-Squared Aerodynamic Downforce
  const fzFrontStatic = MASS_KG * GRAVITY * (WHEELBASE_LR / WHEELBASE_L);
  const fzRearStatic = MASS_KG * GRAVITY * (WHEELBASE_LF / WHEELBASE_L);
  const hyperDownforceScale = hyperRatio > 1 ? 1 + (hyperRatio - 1) * 1.4 : 1.0;
  const downforceN =
    0.5 * AIR_DENSITY * DOWNFORCE_CL * FRONTAL_AREA * vLong * vLong * hyperDownforceScale;
  s.downforceN = downforceN;

  const dFzLong = MASS_KG * s.aLong * (CG_HEIGHT / WHEELBASE_L);
  const fzFrontAxle = clamp(
    fzFrontStatic + downforceN * 0.38 - dFzLong,
    MASS_KG * GRAVITY * 0.16,
    (MASS_KG * GRAVITY + downforceN) * 0.84,
  );
  const fzRearAxle = clamp(
    fzRearStatic + downforceN * 0.62 + dFzLong,
    MASS_KG * GRAVITY * 0.16,
    (MASS_KG * GRAVITY + downforceN) * 0.84,
  );

  // Lateral load transfer: turning RIGHT (aLat < 0) loads outside LEFT wheels (+dFzLat) and unloads RIGHT wheels (-dFzLat)
  const dFzLatTotal = MASS_KG * -s.aLat * (CG_HEIGHT / TRACK_WIDTH);
  const dFzLatFront = dFzLatTotal * setup.arbFrontFrac;
  const dFzLatRear = dFzLatTotal * (1 - setup.arbFrontFrac);

  const minWheelFz = MASS_KG * GRAVITY * 0.08;
  const maxWheelFz = (MASS_KG * GRAVITY + downforceN) * 0.65;
  const fzFL = clamp(fzFrontAxle * 0.5 + dFzLatFront, minWheelFz, maxWheelFz);
  const fzFR = clamp(fzFrontAxle * 0.5 - dFzLatFront, minWheelFz, maxWheelFz);
  const fzRL = clamp(fzRearAxle * 0.5 + dFzLatRear, minWheelFz, maxWheelFz);
  const fzRR = clamp(fzRearAxle * 0.5 - dFzLatRear, minWheelFz, maxWheelFz);

  s.wheelFz[0] = fzFL;
  s.wheelFz[1] = fzFR;
  s.wheelFz[2] = fzRL;
  s.wheelFz[3] = fzRR;
  s.fzFront = fzFL + fzFR;
  s.fzRear = fzRL + fzRR;

  // 7. Drivetrain Torque Split (RWD/AWD/FWD + Drift Mode 100% Rear-Biased Welded Diff) & 65/35 Brake Bias
  const frontDriveFrac = isDriftMode ? 0.0 : drivetrainProfile.frontTorqueSplit;
  const rearDriveFrac = isDriftMode ? 1.0 : drivetrainProfile.rearTorqueSplit;

  // Hydraulic handbrake envelope
  const hbEngageRate = 1 / Math.max(0.03, setup.handbrakeEngageTime);
  const hbReleaseRate = 1 / Math.max(0.05, setup.handbrakeReleaseTime);
  if (handbrake && speedMps > 0.2) {
    s.handbrakeGripBlend = Math.min(1, s.handbrakeGripBlend + dt * hbEngageRate);
  } else {
    s.handbrakeGripBlend = Math.max(0, s.handbrakeGripBlend - dt * hbReleaseRate);
  }
  s.rearWheelsLocked = handbrake && speedMps > 0.2;

  // Differential left/right torque split:
  // In Normal mode, symmetric 50/50 split eliminates positive-feedback LSD yaw-torque spin on 1600 HP cars
  // and guarantees exact yawTorque === 0 during straight-line full-throttle launches!
  // In Drift mode, welded/locked rear diff biases torque toward the loaded rear tire.
  const effectiveDiffBias = isDriftMode ? setup.lsdLockRatio : 0.0;
  const frontLeftShare = 0.5 + effectiveDiffBias * ((fzFL / Math.max(s.fzFront, 1)) - 0.5);
  const frontRightShare = 1 - frontLeftShare;
  const rearLeftShare = 0.5 + effectiveDiffBias * ((fzRL / Math.max(s.fzRear, 1)) - 0.5);
  const rearRightShare = 1 - rearLeftShare;

  // Realistic ESP / Stability Control (active in Normal mode, completely OFF in Drift mode)
  // Intervenes smoothly from 10° to 14° body slip angle (or high yaw rate) to cut excess torque & prevent spin
  const absBodySlip = Math.abs(driftAnglePre);
  const espSlipFactor =
    !isDriftMode && !handbrake && speedMps > 4.0
      ? smoothstep(9.5 * DEG2RAD, 14.0 * DEG2RAD, absBodySlip)
      : 0;
  const espYawFactor =
    !isDriftMode && !handbrake && speedMps > 6.0
      ? smoothstep(1.15, 1.45, Math.abs(s.yawRate))
      : 0;
  const espActiveFactor = Math.max(espSlipFactor, espYawFactor);
  const espTorqueMult = 1 - espActiveFactor * 0.82;

  const frontDriveTotal = driveForceTotal * frontDriveFrac * espTorqueMult;
  const rearDriveTotal = driveForceTotal * rearDriveFrac * espTorqueMult;

  // 7b. Hydraulic Service-Brake Pressure Ramp (~0.11s engage, ~0.08s release)
  // Prevents binary keyboard 'S' taps from slamming 0->1 in a single frame and choking front tires mid-corner
  if (input.forceStopBrake) {
    s.brakePressure = serviceBrake;
  } else if (serviceBrake > s.brakePressure) {
    s.brakePressure = Math.min(serviceBrake, s.brakePressure + dt / 0.11);
  } else {
    s.brakePressure = Math.max(serviceBrake, s.brakePressure - dt / 0.08);
  }
  const effectiveServiceBrake = s.brakePressure;

  const maxBrakeForce = MASS_KG * GRAVITY * 1.48;
  const brakeSign = absVLong > 0.08 ? -Math.sign(vLong) : 0;
  const totalBrake = effectiveServiceBrake > 0.02 ? maxBrakeForce * effectiveServiceBrake : 0;
  const brakeFrontEach = brakeSign * totalBrake * BRAKE_BIAS_FRONT * 0.5;
  const brakeRearEach = brakeSign * totalBrake * BRAKE_BIAS_REAR * 0.5;

  // Handbrake rear braking force
  const hbForceRL =
    handbrake && absVLong > 0.1
      ? -Math.sign(vLong) * fzRL * mu * (drivingThrottle > 0.2 ? 0.22 : 0.68) * s.handbrakeGripBlend
      : 0;
  const hbForceRR =
    handbrake && absVLong > 0.1
      ? -Math.sign(vLong) * fzRR * mu * (drivingThrottle > 0.2 ? 0.22 : 0.68) * s.handbrakeGripBlend
      : 0;

  // 8. Per-Wheel 4-Corner Pacejka Magic Formula + Combined-Slip Friction Ellipse (ZERO GC!)
  // Ackermann front steering angles (inner wheel turns ~6% tighter than outer wheel)
  const turningRight = centerSteerAngle < 0;
  const deltaFL = clamp(centerSteerAngle * (turningRight ? 0.94 : 1.06), -maxSteerRad, maxSteerRad);
  const deltaFR = clamp(centerSteerAngle * (turningRight ? 1.06 : 0.94), -maxSteerRad, maxSteerRad);

  const frontMu = mu * setup.frontTireMuMult * drivetrainProfile.cornerGripMult;
  const rearMu = mu * setup.rearTireMuMult * drivetrainProfile.cornerGripMult;

  let fLongLocalSum = 0;
  let fLatLocalSum = 0;
  let yawTorqueSum = 0;
  let absActive = false;
  let tcsActive = false;
  let maxWheelSpinRatio = 0;
  let frontLockedAny = false;

  // Unrolled loop over 4 wheels: 0 = FL, 1 = FR, 2 = RL, 3 = RR
  for (let i = 0; i < 4; i++) {
    const isFront = i < 2;
    const isLeft = i === 0 || i === 2;
    const wx = isFront ? WHEELBASE_LF : -WHEELBASE_LR;
    const wy = isLeft ? HALF_TRACK : -HALF_TRACK;
    const fz = s.wheelFz[i];
    const delta = i === 0 ? deltaFL : i === 1 ? deltaFR : 0;
    const tireMu = isFront ? frontMu : rearMu;

    // Exact rigid-body wheel hub velocity: v_hub = v_cg + omega x r
    const vHubLong = vLong - s.yawRate * wy;
    const vHubLat = vLat + s.yawRate * wx;

    const cosD = isFront ? Math.cos(delta) : 1;
    const sinD = isFront ? Math.sin(delta) : 0;
    const vTireLong = vHubLong * cosD + vHubLat * sinD;
    const vTireLat = -vHubLong * sinD + vHubLat * cosD;

    const alpha =
      speedMps > 0.15 ? Math.atan2(vTireLat, Math.max(Math.abs(vTireLong), 0.5)) : 0;
    s.wheelSlipAngle[i] = alpha;

    // Requested longitudinal force at this wheel
    const fxDriveReq = isFront
      ? frontDriveTotal * (isLeft ? frontLeftShare : frontRightShare)
      : rearDriveTotal * (isLeft ? rearLeftShare : rearRightShare);
    const fxBrakeReq = isFront ? brakeFrontEach : brakeRearEach + (isLeft ? hbForceRL : hbForceRR);
    let fxReq = fxDriveReq + fxBrakeReq;

    const fMax = fz * tireMu;
    const fxMax = fMax * 1.06;
    let wheelLocked = false;
    let slipRatio = 0;

    // TCS check on driven wheels:
    // In Normal mode, drive force is capped and cornering traction management reserves rear lateral grip
    // so heavy mid-corner throttle produces natural front-limited understeer rather than automatic rear drift.
    if (fxDriveReq !== 0) {
      const normalDriveCap = fxMax * 0.9;
      const cornerReserve =
        !isDriftMode && !isFront && !handbrake && speedMps > 8.0
          ? clamp(Math.abs(alpha) / 0.12, 0, 1) * 0.34
          : 0;
      const tcsLimit =
        input.tcsEnabled && !handbrake
          ? fxMax * clamp(0.88 - cornerReserve, 0.52, 0.88)
          : normalDriveCap;
      if (Math.abs(fxDriveReq) > tcsLimit) {
        if (input.tcsEnabled && !handbrake) {
          fxReq = Math.sign(fxDriveReq) * tcsLimit + fxBrakeReq;
          tcsActive = true;
          slipRatio = 0.08 * Math.sign(fxDriveReq);
        } else if (!isDriftMode && !handbrake) {
          const excessSpin = clamp((Math.abs(fxDriveReq) - normalDriveCap) / Math.max(fxMax, 1), 0, 1.2);
          maxWheelSpinRatio = Math.max(maxWheelSpinRatio, excessSpin * 0.65);
          fxReq = Math.sign(fxDriveReq) * normalDriveCap + fxBrakeReq;
          slipRatio = clamp(0.12 + excessSpin * 0.45, 0, 0.75) * Math.sign(fxDriveReq);
        } else if (Math.abs(fxDriveReq) > fxMax) {
          const excessSpin = clamp((Math.abs(fxDriveReq) - fxMax) / Math.max(fxMax, 1), 0, 1.5);
          maxWheelSpinRatio = Math.max(maxWheelSpinRatio, excessSpin);
          slipRatio = clamp(0.14 + excessSpin * 0.8, 0, 1.2) * Math.sign(fxDriveReq);
        }
      } else {
        slipRatio = (fxDriveReq / Math.max(fxMax, 1)) * 0.12;
      }
    }

    // ABS modulation on service braking:
    // - ABS ON: caps longitudinal braking at 0.78 * Fmax (mu * Fz) to preserve crisp steering authority & trail braking
    // - ABS OFF: allows authentic tire lock-up and straight-line sliding understeer
    const absBrakeCap = fMax * 0.78;
    const lockThreshold = fMax * (isFront ? 0.86 : 0.90);
    if (effectiveServiceBrake > 0.05 && !(handbrake && !isFront)) {
      if (input.absEnabled && Math.abs(fxBrakeReq) > absBrakeCap) {
        fxReq = Math.sign(fxReq) * absBrakeCap;
        absActive = true;
        slipRatio = -0.12;
      } else if (!input.absEnabled && effectiveServiceBrake > 0.25 && Math.abs(fxBrakeReq) > lockThreshold) {
        wheelLocked = true;
        if (isFront) frontLockedAny = true;
        fxReq = Math.sign(fxReq) * fMax * 0.94;
        slipRatio = -1.0;
      }
    }

    if (!isFront && s.rearWheelsLocked) {
      wheelLocked = true;
      slipRatio = -1.0;
    }

    s.wheelSlipRatio[i] = slipRatio;
    const fxClampLim =
      !isDriftMode && !handbrake && effectiveServiceBrake < 0.05
        ? fxMax * 0.9
        : input.absEnabled && effectiveServiceBrake > 0.05 && !(handbrake && !isFront)
          ? absBrakeCap
          : fxMax;
    const fxTire = clamp(fxReq, -fxClampLim, fxClampLim);

    // Pure lateral force via Pacejka Magic Formula (uses dynamic trail-braking Fz directly)
    const B = isFront ? setup.pacejkaFrontB : setup.pacejkaRearB;
    const C = isFront ? setup.pacejkaFrontC : setup.pacejkaRearC;
    const E = isFront ? setup.pacejkaFrontE : setup.pacejkaRearE;
    const fyPure = pacejkaLateralForce(fz, alpha, tireMu, B, C, E);

    // Combined-Slip Friction Ellipse:
    // - Normal mode rear (handbrake off): keeps >= 0.88 lateral reserve so rear axle stays planted
    // - ABS ON front braking: guarantees >= 0.65 (>= 0.60 floor) lateral reserve so S + A/D turns crisply with trail braking
    // - ABS OFF braking / Drift mode / Handbrake: full friction-circle saturation & lock-up behavior
    const fxFrac = clamp(Math.abs(fxTire) / Math.max(fMax, 1), 0, 0.995);
    const normalRearPlanted = !isDriftMode && !isFront && !handbrake && s.handbrakeGripBlend < 0.05;
    const absFrontBraking = isFront && input.absEnabled && effectiveServiceBrake > 0.05;
    const ellipseCouple = normalRearPlanted ? 0.35 : absFrontBraking ? 0.42 : 1.0;
    const spinGripDrop = normalRearPlanted
      ? 1 / (1 + Math.max(0, Math.abs(slipRatio) - 0.18) * 0.5)
      : absFrontBraking
        ? 1.0
        : 1 / (1 + Math.max(0, Math.abs(slipRatio) - 0.15) * 1.4);
    const hbLatDrop = !isFront ? 1 - s.handbrakeGripBlend * 0.56 : 1.0;
    const rawLatBudget =
      Math.sqrt(Math.max(0.08, 1 - ellipseCouple * fxFrac * fxFrac)) * spinGripDrop * hbLatDrop;
    const minLatBudget = normalRearPlanted
      ? 0.88
      : absFrontBraking
        ? 0.72
        : !isDriftMode && !handbrake && effectiveServiceBrake <= 0.05
          ? 0.7
          : 0.08;
    const latBudget = clamp(rawLatBudget, minLatBudget, 1.0);
    const fyTire = fyPure * latBudget;

    // Resolve tire force into vehicle frame (locked front wheels produce isotropic sliding friction!)
    let fxCar: number;
    let fyCar: number;
    if (isFront && wheelLocked) {
      const vHubMag = Math.max(0.2, Math.hypot(vHubLong, vHubLat));
      const slideMag = fz * tireMu * 0.86;
      fxCar = -slideMag * (vHubLong / vHubMag);
      fyCar = -slideMag * (vHubLat / vHubMag);
    } else {
      fxCar = fxTire * cosD - fyTire * sinD;
      fyCar = fxTire * sinD + fyTire * cosD;
    }

    fLongLocalSum += fxCar;
    fLatLocalSum += fyCar;
    // Exact 2D rigid-body yaw moment around CG: tau_y = x * Fy - y * Fx
    yawTorqueSum += wx * fyCar - wy * fxCar;
  }

  s.alphaFront = (s.wheelSlipAngle[0] + s.wheelSlipAngle[1]) * 0.5;
  s.alphaRear = (s.wheelSlipAngle[2] + s.wheelSlipAngle[3]) * 0.5;
  s.absActive = absActive;
  s.tcsActive = tcsActive || espActiveFactor > 0.05;
  s.wheelSpinRatio = maxWheelSpinRatio;

  // 9. Aerodynamic Drag, Rolling Resistance & Gravity Slope Force
  const fDragLong =
    (0.5 * AIR_DENSITY * DRAG_COEFF * FRONTAL_AREA * vLong * absVLong) / (hyperRatio * hyperRatio);
  const fRollLong = absVLong > 0.05 ? Math.sign(vLong) * ROLLING_RESISTANCE_COEFF * MASS_KG * GRAVITY : 0;

  const gravWorldX = -MASS_KG * GRAVITY * normalX;
  const gravWorldZ = -MASS_KG * GRAVITY * normalZ;

  const fLongLocal = fLongLocalSum - fDragLong - fRollLong;
  const fLatLocal = fLatLocalSum;

  const fWorldX = fLongLocal * sinH + fLatLocal * cosH + gravWorldX;
  const fWorldZ = fLongLocal * cosH - fLatLocal * sinH + gravWorldZ;

  // Natural aerodynamic/chassis rotational damping + Normal-mode ESP stabilizing counter-yaw brake torque
  // Stronger high-speed yaw damping in normal mode (handbrake off) stabilizes rear axle and settles cleanly on steer release;
  // under active ABS trail braking, relax artificial damping slightly so front load transfer rotates the nose smoothly into the apex.
  const baseNormalYawDamp = 580 + speedMps * 75;
  const trailBrakeDampScale =
    !isDriftMode && !handbrake && input.absEnabled && effectiveServiceBrake > 0.05
      ? 1 - effectiveServiceBrake * 0.52
      : 1.0;
  const naturalYawDamp =
    isDriftMode || handbrake ? 240 + speedMps * 22 : baseNormalYawDamp * trailBrakeDampScale;
  const espYawTorque =
    espActiveFactor > 0
      ? (-s.yawRate * 14500 + driftAnglePre * 28000) * espActiveFactor
      : 0;
  const yawTorque = yawTorqueSum - s.yawRate * naturalYawDamp + espYawTorque;

  // 10. Rigid-Body Integration + Low-Speed (< 2 m/s) Shimmy-Free Kinematic Blend
  const rawNextVxDyn = s.vx + (fWorldX / MASS_KG) * dt;
  const rawNextVzDyn = s.vz + (fWorldZ / MASS_KG) * dt;
  let nextYawRateDyn = s.yawRate + (yawTorque / YAW_INERTIA_IZ) * dt;

  // Anti-shimmy numerical zero-crossing clamp ONLY when steering is dead straight (zero float jitter at 120–200 km/h!)
  const nextVLongW = rawNextVxDyn * sinH + rawNextVzDyn * cosH;
  let nextVLatW = rawNextVxDyn * cosH - rawNextVzDyn * sinH;
  if (Math.abs(s.steerAngle) < 0.012 && Math.abs(casterBias) < 0.012) {
    if (Math.abs(vLat) > 1e-6 && vLat * nextVLatW < 0) {
      nextVLatW = vLat * 0.12;
    }
    if (Math.abs(s.yawRate) > 1e-6 && s.yawRate * nextYawRateDyn < 0) {
      nextYawRateDyn = s.yawRate * 0.12;
    }
    if (
      Math.abs(nextVLatW) < 0.002 &&
      Math.abs(nextYawRateDyn) < 0.001 &&
      Math.abs(gravWorldX * cosH - gravWorldZ * sinH) < 50
    ) {
      nextVLatW *= 0.5;
      nextYawRateDyn *= 0.5;
    }
  }
  const nextVxDyn = nextVLongW * sinH + nextVLatW * cosH;
  const nextVzDyn = nextVLongW * cosH - nextVLatW * sinH;

  // Low-speed kinematic bicycle model (< 2.0 m/s): exact standstill stability & authentic parking/reverse
  const aLongSimple =
    (fLongLocalSum - fDragLong - fRollLong + gravWorldX * sinH + gravWorldZ * cosH) / MASS_KG;
  let vLongKin = vLong + aLongSimple * dt;
  if (
    Math.abs(vLongKin) < 0.08 &&
    drivingThrottle < 0.03 &&
    (serviceBrake > 0.02 || handbrake || Math.abs(gravWorldX * sinH + gravWorldZ * cosH) < 550)
  ) {
    vLongKin = 0;
  }
  if (serviceBrake > 0.05 && vLong !== 0 && Math.sign(vLongKin) !== Math.sign(vLong)) {
    vLongKin = 0;
  }
  const yawRateKin = (vLongKin / WHEELBASE_L) * Math.tan(centerSteerAngle);
  const vLatKin = vLat * Math.exp(-16 * dt);
  const nextVxKin = vLongKin * sinH + vLatKin * cosH;
  const nextVzKin = vLongKin * cosH - vLatKin * sinH;

  const dynBlend = smoothstep(0.6, 2.2, speedMps);
  const useBurnoutDyn = maxWheelSpinRatio > 0.2 && drivingThrottle > 0.55 && !input.tcsEnabled;
  const b = useBurnoutDyn ? Math.max(dynBlend, 0.8) : dynBlend;
  s.vx = nextVxKin + (nextVxDyn - nextVxKin) * b;
  s.vz = nextVzKin + (nextVzDyn - nextVzKin) * b;
  s.yawRate = clamp(yawRateKin + (nextYawRateDyn - yawRateKin) * b, -4.5, 4.5);

  const postVLong = s.vx * sinH + s.vz * cosH;
  if (
    serviceBrake > 0.1 &&
    Math.abs(vLong) > 0.02 &&
    Math.sign(postVLong) !== Math.sign(vLong) &&
    Math.abs(vLong) < 2.5
  ) {
    s.vx = 0;
    s.vz = 0;
    s.yawRate = 0;
  }

  // Integrate world pose
  s.x += s.vx * dt;
  s.z += s.vz * dt;
  s.heading += s.yawRate * dt;
  while (s.heading > Math.PI) s.heading -= Math.PI * 2;
  while (s.heading < -Math.PI) s.heading += Math.PI * 2;

  // 11. Barrier / Cliff Wall Collision Response (normal bounce + scrape friction + yaw impulse)
  s.barrierImpactVelMps = 0;
  s.wallShakeImpulse = 0;
  if (hasRoad && input.roadQuery) {
    input.roadQuery.projectWorldPoint(s.x, s.z, s.worldS, _projScratch);
    s.worldS = _projScratch.worldS;
    s.signedDist = _projScratch.signedDist;
    s.roadHeading = _projScratch.roadHeading;
    s.roadBank = _projScratch.roadBank;
    s.roadGrade = _projScratch.roadGrade;
    s.roadCurvature = _projScratch.curvature;

    const absDist = Math.abs(s.signedDist);
    const limit = input.barrierHalfWidth;
    if (absDist > limit) {
      const sideSign: 1 | -1 = s.signedDist >= 0 ? 1 : -1;
      const pen = absDist - limit;
      const inNx = -sideSign * _projScratch.leftX;
      const inNz = -sideSign * _projScratch.leftZ;

      s.x += inNx * pen;
      s.z += inNz * pen;
      s.signedDist = sideSign * limit;

      const vNormal = s.vx * inNx + s.vz * inNz;
      const tangX = Math.sin(_projScratch.roadHeading);
      const tangZ = Math.cos(_projScratch.roadHeading);
      const vTang = s.vx * tangX + s.vz * tangZ;

      if (vNormal < 0) {
        const impactVel = -vNormal;
        s.barrierImpactVelMps = impactVel;
        const bouncedVn = impactVel * 0.28;
        const frictionDrop = Math.min(Math.abs(vTang), impactVel * 0.34);
        const nextVt = vTang - Math.sign(vTang) * frictionDrop;

        s.vx = inNx * bouncedVn + tangX * nextVt;
        s.vz = inNz * bouncedVn + tangZ * nextVt;

        const noseDotIn = Math.sin(s.heading) * inNx + Math.cos(s.heading) * inNz;
        s.yawRate += clamp((noseDotIn < 0 ? -sideSign : sideSign) * impactVel * 0.14, -1.6, 1.6);
        s.wallShakeImpulse = clamp(impactVel / 9.0, 0.12, 0.95);
      } else {
        const scrapeDrag = Math.exp(-1.1 * dt);
        s.vx *= scrapeDrag;
        s.vz *= scrapeDrag;
      }

      s.barrierSide = sideSign;
      s.barrierScrape = clamp(Math.max(s.barrierScrape, Math.min(1, Math.hypot(s.vx, s.vz) / 22)), 0, 1);
    } else {
      s.barrierScrape = Math.max(0, s.barrierScrape - dt * 6.0);
      if (s.barrierScrape <= 0.01) s.barrierSide = 0;
    }
  }

  // 12. 4-Wheel World Ground Contact Plane (y, groundPitch, groundRoll & corner suspension compression)
  const nSinH = Math.sin(s.heading);
  const nCosH = Math.cos(s.heading);
  if (hasRoad && input.roadQuery) {
    const flX = s.x + nSinH * WHEELBASE_LF + nCosH * HALF_TRACK;
    const flZ = s.z + nCosH * WHEELBASE_LF - nSinH * HALF_TRACK;
    const frX = s.x + nSinH * WHEELBASE_LF - nCosH * HALF_TRACK;
    const frZ = s.z + nCosH * WHEELBASE_LF + nSinH * HALF_TRACK;
    const rlX = s.x - nSinH * WHEELBASE_LR + nCosH * HALF_TRACK;
    const rlZ = s.z - nCosH * WHEELBASE_LR - nSinH * HALF_TRACK;
    const rrX = s.x - nSinH * WHEELBASE_LR - nCosH * HALF_TRACK;
    const rrZ = s.z - nCosH * WHEELBASE_LR + nSinH * HALF_TRACK;

    const yFL = input.roadQuery.sampleGroundHeight(flX, flZ, s.worldS);
    const yFR = input.roadQuery.sampleGroundHeight(frX, frZ, s.worldS);
    const yRL = input.roadQuery.sampleGroundHeight(rlX, rlZ, s.worldS);
    const yRR = input.roadQuery.sampleGroundHeight(rrX, rrZ, s.worldS);

    const avgY = (yFL + yFR + yRL + yRR) * 0.25;
    const frontAvgY = (yFL + yFR) * 0.5;
    const rearAvgY = (yRL + yRR) * 0.5;
    const leftAvgY = (yFL + yRL) * 0.5;
    const rightAvgY = (yFR + yRR) * 0.5;

    const targetGroundPitch = -Math.atan2(frontAvgY - rearAvgY, WHEELBASE_L);
    const targetGroundRoll = Math.atan2(leftAvgY - rightAvgY, TRACK_WIDTH);

    const groundAlpha = 1 - Math.exp(-25 * dt);
    s.y += (avgY - s.y) * groundAlpha;
    s.groundPitch += (targetGroundPitch - s.groundPitch) * groundAlpha;
    s.groundRoll += (targetGroundRoll - s.groundRoll) * groundAlpha;

    s.susp[0] += (clamp(yFL - avgY, -0.12, 0.12) - s.susp[0]) * groundAlpha;
    s.susp[1] += (clamp(yFR - avgY, -0.12, 0.12) - s.susp[1]) * groundAlpha;
    s.susp[2] += (clamp(yRL - avgY, -0.12, 0.12) - s.susp[2]) * groundAlpha;
    s.susp[3] += (clamp(yRR - avgY, -0.12, 0.12) - s.susp[3]) * groundAlpha;
  } else {
    s.y = 0;
    s.groundPitch = 0;
    s.groundRoll = 0;
    s.susp[0] = 0;
    s.susp[1] = 0;
    s.susp[2] = 0;
    s.susp[3] = 0;
  }

  // 13. Post-Step Local Velocities, Low-Pass Accelerations & Load-Derived Critically-Damped Roll/Pitch
  const nextVLong = s.vx * nSinH + s.vz * nCosH;
  const nextVLat = s.vx * nCosH - s.vz * nSinH;
  const rawALong = (nextVLong - vLong) / dt;
  const rawALat = (nextVLat - vLat) / dt + nextVLong * s.yawRate;

  const accelSmooth = 1 - Math.exp(-10 * dt);
  s.aLong += (clamp(rawALong, -24, 24) - s.aLong) * accelSmooth;
  s.aLat += (clamp(rawALat, -24, 24) - s.aLat) * accelSmooth;
  s.vLong = nextVLong;
  s.vLat = nextVLat;
  s.lateralG = s.aLat / GRAVITY;
  s.longG = s.aLong / GRAVITY;

  // Derive target roll & pitch directly from 4-wheel vertical load transfers!
  const stiff = Math.max(0.6, suspensionStiffnessMult);
  const totalWeight = MASS_KG * GRAVITY;
  const latLoadImbalance = ((fzFL + fzRL) - (fzFR + fzRR)) / totalWeight; // >0 when left wheels loaded (right turn)
  const targetRoll = clamp((-latLoadImbalance * 0.072) / stiff, -0.09, 0.09);

  const staticDiff = fzFrontStatic - fzRearStatic;
  const longLoadImbalance = ((fzFL + fzFR) - (fzRL + fzRR) - staticDiff) / totalWeight; // >0 on braking dive
  const targetPitch = clamp((longLoadImbalance * 0.095) / stiff, -0.068, 0.072);

  const omegaR = 11.2 * Math.sqrt(stiff);
  const zetaR = 0.98;
  const rollAcc = omegaR * omegaR * (targetRoll - s.bodyRoll) - 2 * zetaR * omegaR * s.bodyRollVel;
  s.bodyRollVel += rollAcc * dt;
  s.bodyRoll = clamp(s.bodyRoll + s.bodyRollVel * dt, -0.098, 0.098);

  const omegaP = 11.6 * Math.sqrt(stiff);
  const pitchAcc = omegaP * omegaP * (targetPitch - s.bodyPitch) - 2 * zetaR * omegaP * s.bodyPitchVel;
  s.bodyPitchVel += pitchAcc * dt;
  s.bodyPitch = clamp(s.bodyPitch + s.bodyPitchVel * dt, -0.078, 0.078);

  // 14. 4-Wheel Spin Integration [FL, FR, RL, RR]
  const baseOmega = nextVLong / WHEEL_RADIUS;
  const frontSpinOmega = frontLockedAny
    ? 0
    : baseOmega + (frontDriveFrac > 0 ? maxWheelSpinRatio * 34 : 0);
  const rearSpinOmega = s.rearWheelsLocked
    ? 0
    : baseOmega + (rearDriveFrac > 0 ? maxWheelSpinRatio * 42 : 0);
  s.wheelSpin[0] += frontSpinOmega * dt;
  s.wheelSpin[1] += frontSpinOmega * dt;
  s.wheelSpin[2] += rearSpinOmega * dt;
  s.wheelSpin[3] += rearSpinOmega * dt;

  // 15. Continuous Telemetry for VFX, Tire Audio & HUD
  const slipAngleBody =
    speedMps > 2.0 ? Math.atan2(nextVLat, Math.max(Math.abs(nextVLong), 1.0)) : 0;
  s.driftAngleRad = slipAngleBody;

  const peakSlipRad = Math.max(Math.abs(s.alphaFront), Math.abs(s.alphaRear), Math.abs(slipAngleBody));
  s.tireSlipRatio = clamp(
    peakSlipRad / 0.34 + maxWheelSpinRatio * 0.55 + (frontLockedAny ? 0.65 : 0),
    0,
    1.4,
  );
  s.driftIntensity =
    speedMps > 5.0
      ? clamp((Math.abs(slipAngleBody) - 0.09) / 0.48 + (s.rearWheelsLocked ? 0.32 : 0), 0, 1.0)
      : 0;
}

/**
 * Fixed 120 Hz substepping driver called once per render frame (`useFrame`).
 * Zero GC allocations, exact `prevState -> currState` render interpolation.
 * Spiral-of-Death guard: clamps frame dt <= 0.05s and substeps <= MAX_PHYSICS_SUBSTEPS (4).
 */
export const MAX_PHYSICS_SUBSTEPS = 4;
const _fixedStepOut = { substepsRun: 0 };

export function stepVehiclePhysicsFixed(
  s: VehiclePhysicsState,
  input: VehiclePhysicsInput,
): { substepsRun: number } {
  const frameDt = clamp(input.dt, 0, 0.05);
  s.substepAccumulator += frameDt;
  s.flameTrigger = 0;
  s.upshiftEvent = false;
  s.downshiftEvent = false;

  let substepsRun = 0;
  let peakImpactVel = 0;
  let peakWallShake = 0;
  let pendingShift: -1 | 0 | 1 = input.manualShiftCommand;

  while (s.substepAccumulator >= FIXED_PHYSICS_DT && substepsRun < MAX_PHYSICS_SUBSTEPS) {
    s.prevX = s.x;
    s.prevY = s.y;
    s.prevZ = s.z;
    s.prevHeading = s.heading;
    s.prevGroundPitch = s.groundPitch;
    s.prevGroundRoll = s.groundRoll;
    s.prevBodyPitch = s.bodyPitch;
    s.prevBodyRoll = s.bodyRoll;

    stepVehiclePhysicsSubstep(s, input, FIXED_PHYSICS_DT, pendingShift);
    pendingShift = 0;
    if (s.barrierImpactVelMps > peakImpactVel) peakImpactVel = s.barrierImpactVelMps;
    if (s.wallShakeImpulse > peakWallShake) peakWallShake = s.wallShakeImpulse;
    s.substepAccumulator -= FIXED_PHYSICS_DT;
    substepsRun++;
  }

  if (s.substepAccumulator > FIXED_PHYSICS_DT * 2) {
    s.substepAccumulator = 0;
  }

  const alpha = clamp(s.substepAccumulator / FIXED_PHYSICS_DT, 0, 1);
  s.interpAlpha = alpha;
  s.renderX = s.prevX + (s.x - s.prevX) * alpha;
  s.renderY = s.prevY + (s.y - s.prevY) * alpha;
  s.renderZ = s.prevZ + (s.z - s.prevZ) * alpha;
  s.renderHeading = lerpAngleShort(s.prevHeading, s.heading, alpha);
  s.renderGroundPitch = s.prevGroundPitch + (s.groundPitch - s.prevGroundPitch) * alpha;
  s.renderGroundRoll = s.prevGroundRoll + (s.groundRoll - s.prevGroundRoll) * alpha;
  s.renderBodyPitch = s.prevBodyPitch + (s.bodyPitch - s.prevBodyPitch) * alpha;
  s.renderBodyRoll = s.prevBodyRoll + (s.bodyRoll - s.prevBodyRoll) * alpha;

  s.barrierImpactVelMps = peakImpactVel;
  s.wallShakeImpulse = peakWallShake;
  _fixedStepOut.substepsRun = substepsRun;
  return _fixedStepOut;
}
