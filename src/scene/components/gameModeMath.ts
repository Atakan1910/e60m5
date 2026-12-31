/**
 * Headless pure-math engine for FAZ 3 Game Modes:
 * 1. Time Attack (Zirve Etabı): 3-2-1 countdown, 3 proportional sector splits, best-time comparison
 * 2. Drift Challenge (Drift Mücadelesi): angle × speed × duration scoring, 1x–5x combo multiplier,
 *    barrier impact cancels unbanked active drift chain, persistent high score
 * 3. Free Roam (Serbest Sürüş): open driving with toggleable traffic, weather & time-of-day
 */

export type GameMode = 'time_attack' | 'drift_challenge' | 'free_roam';

export const GAME_MODE_META: Readonly<
  Record<GameMode, { label: string; shortLabel: string; description: string }>
> = {
  time_attack: {
    label: 'Zirve Etabı (Time Attack)',
    shortLabel: 'Time Attack',
    description: 'Trafiksiz temiz yol, 3-2-1 start, 3 ara sektör ve hayalet araç yarışı.',
  },
  drift_challenge: {
    label: 'Drift Mücadelesi',
    shortLabel: 'Drift',
    description: 'Drift açısı × hız × süre puanlaması, 1x–5x kombo, bariyer temasında kombo yanar.',
  },
  free_roam: {
    label: 'Serbest Sürüş (Free Roam)',
    shortLabel: 'Serbest',
    description: 'Canlı trafik, hava durumu ve gün saati özgürce değiştirilebilir.',
  },
};

export interface TimeAttackState {
  countdownSec: number;
  running: boolean;
  finished: boolean;
  elapsedSec: number;
  /** Individual split durations for Sector 1, Sector 2, Sector 3 (null until crossed) */
  sectorSplits: [number | null, number | null, number | null];
  /** Cumulative stage clock at each sector crossing */
  sectorCrossTimes: [number | null, number | null, number | null];
  lastCompletedSectorIdx: -1 | 0 | 1 | 2;
  /** Most recent sector delta vs best ghost (negative = faster / green) */
  lastSectorDeltaSec: number | null;
}

export function createInitialTimeAttackState(withCountdown = true): TimeAttackState {
  return {
    countdownSec: withCountdown ? 3.0 : 0,
    running: !withCountdown,
    finished: false,
    elapsedSec: 0,
    sectorSplits: [null, null, null],
    sectorCrossTimes: [null, null, null],
    lastCompletedSectorIdx: -1,
    lastSectorDeltaSec: null,
  };
}

/** Returns the 3 equal sector boundary arc-lengths [S1, S2, S3 = finishS] */
export function getSectorBoundaries(finishS: number): [number, number, number] {
  return [finishS / 3, (finishS * 2) / 3, finishS];
}

const _taStepResult: {
  launchedThisFrame: boolean;
  crossedSector: -1 | 0 | 1 | 2;
  finishedThisFrame: boolean;
} = {
  launchedThisFrame: false,
  crossedSector: -1,
  finishedThisFrame: false,
};

/**
 * Steps Time Attack countdown (3-2-1), elapsed stopwatch, and 3 sector splits cleanly.
 * Mutates `state` and returns a pre-allocated scratch result for zero-GC 60 FPS useFrame execution!
 */
export function stepTimeAttack(
  state: TimeAttackState,
  dt: number,
  worldS: number,
  finishS: number,
  bestSectorSplits?: readonly [number, number, number] | null,
): { launchedThisFrame: boolean; crossedSector: -1 | 0 | 1 | 2; finishedThisFrame: boolean } {
  const safeDt = Math.max(0, Math.min(0.05, dt));
  _taStepResult.launchedThisFrame = false;
  _taStepResult.crossedSector = -1;
  _taStepResult.finishedThisFrame = false;

  if (state.finished) {
    return _taStepResult;
  }

  if (state.countdownSec > 0) {
    state.countdownSec = Math.max(0, state.countdownSec - safeDt);
    if (state.countdownSec === 0) {
      state.running = true;
      _taStepResult.launchedThisFrame = true;
    }
    return _taStepResult;
  }

  if (!state.running) return _taStepResult;

  state.elapsedSec += safeDt;
  const b1 = finishS / 3;
  const b2 = (finishS * 2) / 3;
  const b3 = finishS;

  // Sector 1
  if (state.sectorSplits[0] === null && worldS >= b1) {
    state.sectorCrossTimes[0] = state.elapsedSec;
    state.sectorSplits[0] = state.elapsedSec;
    state.lastCompletedSectorIdx = 0;
    state.lastSectorDeltaSec = bestSectorSplits ? state.sectorSplits[0] - bestSectorSplits[0] : null;
    _taStepResult.crossedSector = 0;
  }

  // Sector 2
  if (state.sectorSplits[1] === null && worldS >= b2) {
    const prevT = state.sectorCrossTimes[0] ?? 0;
    state.sectorCrossTimes[1] = state.elapsedSec;
    state.sectorSplits[1] = Math.max(0.01, state.elapsedSec - prevT);
    state.lastCompletedSectorIdx = 1;
    state.lastSectorDeltaSec = bestSectorSplits ? state.sectorSplits[1] - bestSectorSplits[1] : null;
    _taStepResult.crossedSector = 1;
  }

  // Sector 3 (Finish)
  if (state.sectorSplits[2] === null && worldS >= b3) {
    if (state.sectorSplits[0] === null) {
      state.sectorCrossTimes[0] = state.elapsedSec * 0.33;
      state.sectorSplits[0] = state.elapsedSec * 0.33;
    }
    if (state.sectorSplits[1] === null) {
      state.sectorCrossTimes[1] = state.elapsedSec * 0.66;
      state.sectorSplits[1] = state.elapsedSec * 0.33;
    }
    const prevT = state.sectorCrossTimes[1] ?? 0;
    state.sectorCrossTimes[2] = state.elapsedSec;
    state.sectorSplits[2] = Math.max(0.01, state.elapsedSec - prevT);
    state.lastCompletedSectorIdx = 2;
    state.lastSectorDeltaSec = bestSectorSplits ? state.sectorSplits[2] - bestSectorSplits[2] : null;
    state.finished = true;
    state.running = false;
    _taStepResult.crossedSector = 2;
    _taStepResult.finishedThisFrame = true;
  }

  return _taStepResult;
}

// ==================== DRIFT CHALLENGE SCORING ====================

export interface DriftChallengeState {
  /** Safely banked cumulative drift score */
  totalScore: number;
  /** Unbanked points in the current active drift chain (multiplied on bank!) */
  activeChainPoints: number;
  /** Active combo multiplier in [1..5] */
  comboMultiplier: number;
  /** Continuous duration of current drift chain (seconds) */
  chainDurationSec: number;
  /** Grace window before banking active chain when straightening out */
  graceTimerSec: number;
  /** True when car is actively sliding above scoring threshold */
  isDrifting: boolean;
  /** Flash timer > 0 right after a barrier hit cancels the active combo */
  comboBrokenTimerSec: number;
  /** Last cancelled unbanked points for UI feedback */
  lastBrokenPoints: number;
  /** Highest banked single chain */
  bestChainScore: number;
}

export function createInitialDriftState(): DriftChallengeState {
  return {
    totalScore: 0,
    activeChainPoints: 0,
    comboMultiplier: 1,
    chainDurationSec: 0,
    graceTimerSec: 0,
    isDrifting: false,
    comboBrokenTimerSec: 0,
    lastBrokenPoints: 0,
    bestChainScore: 0,
  };
}

const _driftStepResult = { bankedPoints: 0, comboBroken: false };

/**
 * Steps Drift Challenge scoring in-place (strictly zero allocations!):
 * - Scores proportional to `|driftAngleDeg| × speedKmh × dt` when sliding (>7° or driftIntensity > 0.16) at >22 km/h
 * - Combo escalates smoothly from 1x up to 5x as sustained chain duration grows (every ~2.4s)
 * - Barrier impact (`barrierImpactVelMps >= 1.2` or `barrierScrape > 0.28`) immediately cancels unbanked chain!
 * - Straightening cleanly for >1.45s banks `activeChainPoints * comboMultiplier` into `totalScore`!
 */
export function stepDriftChallenge(
  state: DriftChallengeState,
  dt: number,
  speedKmh: number,
  driftAngleRad: number,
  driftIntensity: number,
  barrierScrape: number,
  barrierImpactVelMps: number,
): { bankedPoints: number; comboBroken: boolean } {
  const safeDt = Math.max(0, Math.min(0.05, dt));
  _driftStepResult.bankedPoints = 0;
  _driftStepResult.comboBroken = false;

  if (state.comboBrokenTimerSec > 0) {
    state.comboBrokenTimerSec = Math.max(0, state.comboBrokenTimerSec - safeDt);
  }

  // Barrier impact or heavy scraping immediately BURNS the active unbanked combo!
  if ((barrierImpactVelMps >= 1.2 || barrierScrape > 0.28) && state.activeChainPoints > 0) {
    state.lastBrokenPoints = Math.round(state.activeChainPoints * state.comboMultiplier);
    state.activeChainPoints = 0;
    state.comboMultiplier = 1;
    state.chainDurationSec = 0;
    state.graceTimerSec = 0;
    state.isDrifting = false;
    state.comboBrokenTimerSec = 1.8;
    _driftStepResult.comboBroken = true;
    return _driftStepResult;
  }

  const absSpeed = Math.abs(speedKmh);
  const absAngleDeg = Math.abs((driftAngleRad * 180) / Math.PI);
  const effectiveAngleDeg = Math.max(absAngleDeg, driftIntensity * 34);
  const activelySliding = absSpeed >= 22 && (effectiveAngleDeg >= 7.0 || driftIntensity >= 0.16);

  if (activelySliding) {
    state.isDrifting = true;
    state.graceTimerSec = 1.45;
    state.chainDurationSec += safeDt;

    // 1x -> 2x (2.2s) -> 3x (4.6s) -> 4x (7.4s) -> 5x (10.6s)
    const nextCombo =
      state.chainDurationSec >= 10.6
        ? 5
        : state.chainDurationSec >= 7.4
          ? 4
          : state.chainDurationSec >= 4.6
            ? 3
            : state.chainDurationSec >= 2.2
              ? 2
              : 1;
    state.comboMultiplier = nextCombo;

    // Angle (capped at 55° so spinning out doesn't exploit infinite points) × Speed × Duration
    const cappedAngle = Math.min(55, effectiveAngleDeg);
    const speedMult = Math.min(2.6, absSpeed / 75);
    const ptsPerSec = cappedAngle * 9.5 * speedMult;
    state.activeChainPoints += ptsPerSec * safeDt;
  } else {
    state.isDrifting = false;
    if (state.activeChainPoints > 0) {
      state.graceTimerSec -= safeDt;
      if (state.graceTimerSec <= 0) {
        const bankedPoints = Math.round(state.activeChainPoints * state.comboMultiplier);
        _driftStepResult.bankedPoints = bankedPoints;
        state.totalScore += bankedPoints;
        if (bankedPoints > state.bestChainScore) {
          state.bestChainScore = bankedPoints;
        }
        state.activeChainPoints = 0;
        state.comboMultiplier = 1;
        state.chainDurationSec = 0;
        state.graceTimerSec = 0;
      }
    }
  }

  return _driftStepResult;
}

/** Banks any remaining active drift chain cleanly when crossing the stage finish line. */
export function finalizeDriftScore(state: DriftChallengeState): number {
  if (state.activeChainPoints > 0) {
    const banked = Math.round(state.activeChainPoints * state.comboMultiplier);
    state.totalScore += banked;
    if (banked > state.bestChainScore) {
      state.bestChainScore = banked;
    }
    state.activeChainPoints = 0;
    state.comboMultiplier = 1;
    state.chainDurationSec = 0;
    state.isDrifting = false;
  }
  return Math.round(state.totalScore);
}

// ==================== PERSISTENT RECORDS (localStorage) ====================

const BEST_DRIFT_KEY = 'studio_best_drift_score_v1';
const BEST_TIME_PREFIX = 'studio_best_ta_time_v1_';

export function readBestDriftScore(): number {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 0;
    const raw = window.localStorage.getItem(BEST_DRIFT_KEY);
    const n = raw ? Number(raw) : 0;
    return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
  } catch {
    return 0;
  }
}

export function saveBestDriftScoreIfHigher(score: number): { isNewRecord: boolean; best: number } {
  const clean = Math.max(0, Math.round(score));
  const prev = readBestDriftScore();
  if (clean > prev) {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(BEST_DRIFT_KEY, String(clean));
      }
    } catch {
      // ignore storage restrictions
    }
    return { isNewRecord: true, best: clean };
  }
  return { isNewRecord: false, best: prev };
}

export function readBestTimeAttackSec(routeId: string): number | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(`${BEST_TIME_PREFIX}${routeId}`);
    const n = raw ? Number(raw) : 0;
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

export function saveBestTimeAttackSecIfFaster(
  routeId: string,
  elapsedSec: number,
): { isNewRecord: boolean; bestSec: number } {
  const prev = readBestTimeAttackSec(routeId);
  if (elapsedSec > 0.1 && (prev === null || elapsedSec < prev)) {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(`${BEST_TIME_PREFIX}${routeId}`, elapsedSec.toFixed(3));
      }
    } catch {
      // ignore storage restrictions
    }
    return { isNewRecord: true, bestSec: elapsedSec };
  }
  return { isNewRecord: false, bestSec: prev ?? elapsedSec };
}

/** Formats seconds into motorsport MM:SS.mmm (e.g., 02:41.382) */
export function formatStageTime(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return '--:--.---';
  }
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const ms = Math.floor((seconds - Math.floor(seconds)) * 1000);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

/** Formats signed delta seconds (e.g., -0.42s or +1.18s) */
export function formatDeltaSeconds(deltaSec: number | null | undefined): string {
  if (deltaSec === null || deltaSec === undefined || !Number.isFinite(deltaSec)) {
    return '±0.00s';
  }
  const sign = deltaSec <= -0.005 ? '-' : '+';
  return `${sign}${Math.abs(deltaSec).toFixed(2)}s`;
}
