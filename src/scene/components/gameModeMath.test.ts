import { describe, expect, it } from 'vitest';
import {
  createInitialDriftState,
  createInitialTimeAttackState,
  finalizeDriftScore,
  formatDeltaSeconds,
  formatStageTime,
  getSectorBoundaries,
  stepDriftChallenge,
  stepTimeAttack,
} from './gameModeMath';

describe('FAZ 3 Game Modes: Time Attack Sectors & Drift Challenge Scoring', () => {
  it('runs 3-2-1 countdown, launches stopwatch, and records all 3 proportional sector splits accurately', () => {
    const finishS = 6400;
    const [b1, b2, b3] = getSectorBoundaries(finishS);
    expect(b1).toBeCloseTo(2133.33, 1);
    expect(b2).toBeCloseTo(4266.67, 1);
    expect(b3).toBe(6400);

    const ta = createInitialTimeAttackState(true);
    expect(ta.countdownSec).toBe(3.0);
    expect(ta.running).toBe(false);

    // Tick through 3-2-1 countdown (60 steps of 0.05s = 3.0s)
    let launched = false;
    for (let i = 0; i < 65; i++) {
      const r = stepTimeAttack(ta, 0.05, 0, finishS, [50, 50, 50]);
      if (r.launchedThisFrame) launched = true;
    }
    expect(launched).toBe(true);
    expect(ta.running).toBe(true);
    expect(ta.countdownSec).toBe(0);

    // Drive steadily at 50 m/s through S1, S2, S3
    let worldS = 0;
    let sawS0 = false;
    let sawS1 = false;
    let sawFinish = false;
    for (let i = 0; i < 2700 && !ta.finished; i++) {
      worldS += 50 * 0.05;
      const r = stepTimeAttack(ta, 0.05, worldS, finishS, [45, 45, 45]);
      if (r.crossedSector === 0) sawS0 = true;
      if (r.crossedSector === 1) sawS1 = true;
      if (r.finishedThisFrame) sawFinish = true;
    }

    expect(sawS0).toBe(true);
    expect(sawS1).toBe(true);
    expect(sawFinish).toBe(true);
    expect(ta.finished).toBe(true);
    expect(ta.sectorSplits[0]!).toBeCloseTo(42.7, 0);
    expect(ta.sectorSplits[1]!).toBeCloseTo(42.7, 0);
    expect(ta.sectorSplits[2]!).toBeCloseTo(42.7, 0);
    expect(ta.lastSectorDeltaSec!).toBeLessThan(0); // Faster than 45s benchmark!
    expect(formatStageTime(128.042)).toBe('02:08.042');
    expect(formatDeltaSeconds(-0.42)).toBe('-0.42s');
    expect(formatDeltaSeconds(1.15)).toBe('+1.15s');
  });

  it('scores Drift Challenge by angle × speed × duration, escalates 1x–5x combo, banks cleanly, and burns combo on barrier impact', () => {
    const drift = createInitialDriftState();

    // Sustain a 26° drift at 95 km/h for 5.0 seconds -> should reach 3x combo and accumulate substantial active points
    for (let i = 0; i < 100; i++) {
      stepDriftChallenge(drift, 0.05, 95, 0.45, 0.72, 0, 0);
    }
    expect(drift.isDrifting).toBe(true);
    expect(drift.comboMultiplier).toBe(3);
    expect(drift.activeChainPoints).toBeGreaterThan(1000);

    // Straighten out cleanly for 1.6s -> active chain banks into totalScore with 3x multiplier!
    let banked = 0;
    for (let i = 0; i < 34; i++) {
      const r = stepDriftChallenge(drift, 0.05, 90, 0, 0, 0, 0);
      banked += r.bankedPoints;
    }
    expect(banked).toBeGreaterThan(3000);
    expect(drift.totalScore).toBe(banked);
    expect(drift.activeChainPoints).toBe(0);
    expect(drift.comboMultiplier).toBe(1);

    // Start a second drift chain up to 5x combo (11s continuous) then hit a barrier -> active chain BURNS while banked score stays intact!
    for (let i = 0; i < 220; i++) {
      stepDriftChallenge(drift, 0.05, 110, 0.5, 0.85, 0, 0);
    }
    expect(drift.comboMultiplier).toBe(5);
    expect(drift.activeChainPoints).toBeGreaterThan(2000);

    const hit = stepDriftChallenge(drift, 0.05, 100, 0.4, 0.7, 0.5, 3.2);
    expect(hit.comboBroken).toBe(true);
    expect(drift.activeChainPoints).toBe(0);
    expect(drift.comboMultiplier).toBe(1);
    expect(drift.comboBrokenTimerSec).toBeGreaterThan(1.0);
    // Previously banked totalScore is preserved
    expect(drift.totalScore).toBe(banked);

    // Finalizing with an active drift chain banks it at the finish line
    stepDriftChallenge(drift, 0.05, 85, 0.4, 0.6, 0, 0);
    const finalTotal = finalizeDriftScore(drift);
    expect(finalTotal).toBeGreaterThan(banked);
  });
});
