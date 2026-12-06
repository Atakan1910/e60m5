import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  ANGEL_EYES_EFFECTS,
  evaluateAngelEyesEffect,
  getAngelEyesEffectLabel,
} from './angelEyesEffects';

describe('BMW Angel Eyes RGBW Effect Engine', () => {
  it('exposes all 8 enthusiast modes with Turkish labels', () => {
    expect(ANGEL_EYES_EFFECTS).toHaveLength(8);
    expect(getAngelEyesEffectLabel('welcome')).toBe('Karşılama');
    expect(getAngelEyesEffectLabel('m_tricolor')).toBe('M Renk');
    expect(getAngelEyesEffectLabel('police')).toBe('Polis');
  });

  it('produces smooth Welcome Fade ramp and settles at base intensity', () => {
    const base = new THREE.Color('#e8f4ff');
    const out = new THREE.Color();

    const t0 = evaluateAngelEyesEffect('welcome', 0, base, 5.0, 0, out);
    const tMid = evaluateAngelEyesEffect('welcome', 0.8, base, 5.0, 0, out);
    const tEnd = evaluateAngelEyesEffect('welcome', 3.0, base, 5.0, 0, out);

    expect(t0).toBeLessThan(1.0);
    expect(tMid).toBeGreaterThan(t0);
    expect(tEnd).toBeCloseTo(5.0, 2);
  });

  it('cycles RGB rainbow, M tri-color, Police red/blue, Strobe, and RPM redline without NaN', () => {
    const base = new THREE.Color('#e8f4ff');
    const out = new THREE.Color();

    // Police alternates red in first half and blue in second half
    const pRed = evaluateAngelEyesEffect('police', 0.02, base, 5.0, 0, out);
    expect(pRed).toBeGreaterThan(5.0);
    expect(out.r).toBeGreaterThan(out.b);

    const pBlue = evaluateAngelEyesEffect('police', 0.5, base, 5.0, 0, out);
    expect(pBlue).toBeGreaterThan(5.0);
    expect(out.b).toBeGreaterThan(out.r);

    // Rainbow shifts hue cleanly over time
    evaluateAngelEyesEffect('rainbow', 0.1, base, 5.0, 0, out);
    const c1 = out.getHex();
    evaluateAngelEyesEffect('rainbow', 2.0, base, 5.0, 0, out);
    expect(out.getHex()).not.toBe(c1);

    // RPM sync turns redline crimson above 0.90 ratio
    const rpmInt = evaluateAngelEyesEffect('rpm_sync', 0.01, base, 5.0, 0.95, out);
    expect(rpmInt).toBeGreaterThan(6.0);
    expect(out.r).toBeGreaterThan(0.8);

    // Strobe drops dark during pause window
    const strobePause = evaluateAngelEyesEffect('strobe', 0.6, base, 5.0, 0, out);
    expect(strobePause).toBeLessThan(0.5);
  });
});
