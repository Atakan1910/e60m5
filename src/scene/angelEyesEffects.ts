import * as THREE from 'three';

export type AngelEyesEffectId =
  | 'static'
  | 'welcome'
  | 'breathing'
  | 'rainbow'
  | 'm_tricolor'
  | 'strobe'
  | 'police'
  | 'rpm_sync';

export interface AngelEyesEffectSpec {
  id: AngelEyesEffectId;
  label: string;
  description: string;
}

export const ANGEL_EYES_EFFECTS: readonly AngelEyesEffectSpec[] = [
  { id: 'static', label: 'Sabit', description: 'Seçili renkte sabit OEM / RGBW yanma' },
  { id: 'welcome', label: 'Karşılama', description: 'OEM BMW Welcome Light yumuşak açılış animasyonu' },
  { id: 'breathing', label: 'Nefes', description: 'Yumuşak showroom nefes alma (pulse) efekti' },
  { id: 'rainbow', label: 'RGB Akış', description: '360° kesintisiz RGBW gökkuşağı geçişi' },
  { id: 'm_tricolor', label: 'M Renk', description: 'BMW M Açık Mavi · Koyu Mavi · Kırmızı geçişi' },
  { id: 'strobe', label: 'Çakar', description: 'Motorsport çift çakar (pace-car strobe) efekti' },
  { id: 'police', label: 'Polis', description: 'Kırmızı / Mavi hızlı dönüşümlü gösteri çakarı' },
  { id: 'rpm_sync', label: 'Devir', description: 'Motor devrine göre kızaran shift-light tepkisi' },
] as const;

export function getAngelEyesEffectLabel(id: AngelEyesEffectId): string {
  return ANGEL_EYES_EFFECTS.find((e) => e.id === id)?.label ?? 'Sabit';
}

// Reusable scratch colors to keep 120 FPS render loops 100% allocation-free
const M_LIGHT_BLUE = new THREE.Color('#00a6ff');
const M_DEEP_BLUE = new THREE.Color('#1a38d4');
const M_RED = new THREE.Color('#ff1a2c');
const POLICE_RED = new THREE.Color('#ff1424');
const POLICE_BLUE = new THREE.Color('#007bff');
const RPM_AMBER = new THREE.Color('#ff8c00');
const RPM_REDLINE = new THREE.Color('#ff1424');

/**
 * Evaluates a BMW RGBW Angel Eyes effect at `elapsedSec` without heap allocations.
 * Writes the resulting RGB color into `outColor` and returns the target emissiveIntensity.
 */
export function evaluateAngelEyesEffect(
  effect: AngelEyesEffectId,
  elapsedSec: number,
  baseColor: THREE.Color,
  baseIntensity: number,
  rpmRatio: number,
  outColor: THREE.Color,
): number {
  const t = Math.max(0, elapsedSec);

  switch (effect) {
    case 'static': {
      outColor.copy(baseColor);
      return baseIntensity;
    }

    case 'welcome': {
      // OEM BMW Welcome Light: smooth cubic ease-out ramp over 1.6s -> brief 1.18x flare -> settle 1.0x
      outColor.copy(baseColor);
      if (t < 1.6) {
        const u = t / 1.6;
        const eased = 1 - Math.pow(1 - u, 3);
        return baseIntensity * (0.04 + eased * 1.14);
      }
      if (t < 2.2) {
        const u = (t - 1.6) / 0.6;
        return baseIntensity * (1.18 - u * 0.18);
      }
      return baseIntensity;
    }

    case 'breathing': {
      // Smooth organic showroom breathing wave (0.24x .. 1.24x)
      outColor.copy(baseColor);
      const wave = 0.5 - 0.5 * Math.cos(t * 2.1);
      return baseIntensity * (0.24 + wave * 1.0);
    }

    case 'rainbow': {
      // Silky 360-degree RGBW spectrum flow
      const hue = (t * 0.16) % 1;
      outColor.setHSL(hue, 0.96, 0.56);
      return baseIntensity * 1.06;
    }

    case 'm_tricolor': {
      // Smooth 3-stage BMW M Motorsport cycle: Light Blue -> Deep Blue -> M Red
      const phase = (t * 0.65) % 3;
      if (phase < 1) {
        outColor.copy(M_LIGHT_BLUE).lerp(M_DEEP_BLUE, phase);
      } else if (phase < 2) {
        outColor.copy(M_DEEP_BLUE).lerp(M_RED, phase - 1);
      } else {
        outColor.copy(M_RED).lerp(M_LIGHT_BLUE, phase - 2);
      }
      const pulse = 0.88 + 0.24 * Math.sin(t * 4.2);
      return baseIntensity * pulse;
    }

    case 'strobe': {
      // Pace-car crisp double-flash strobe (1.0s cycle: two 90ms bursts then dark pause)
      outColor.copy(baseColor);
      const cycle = t % 0.95;
      const flashOn =
        (cycle >= 0 && cycle < 0.085) || (cycle >= 0.16 && cycle < 0.245);
      return flashOn ? baseIntensity * 1.55 : baseIntensity * 0.05;
    }

    case 'police': {
      // Car-meet alternating Red x3 <-> Electric Blue x3 strobe (0.96s cycle)
      const cycle = t % 0.96;
      const isRedHalf = cycle < 0.48;
      const sub = (cycle % 0.48) / 0.16; // 3 flashes per half
      const flashOn = sub - Math.floor(sub) < 0.48;
      outColor.copy(isRedHalf ? POLICE_RED : POLICE_BLUE);
      return flashOn ? baseIntensity * 1.6 : baseIntensity * 0.04;
    }

    case 'rpm_sync': {
      // Live engine-RPM shift-light sync: idle subtle pulse -> mid-RPM amber -> redline flash!
      const r = Math.max(0, Math.min(1, rpmRatio));
      if (r < 0.2) {
        outColor.copy(baseColor);
        return baseIntensity * (0.78 + 0.16 * Math.sin(t * 3.0));
      }
      if (r < 0.72) {
        const u = (r - 0.2) / 0.52;
        outColor.copy(baseColor).lerp(RPM_AMBER, u * 0.85);
        return baseIntensity * (0.95 + u * 0.35);
      }
      if (r < 0.88) {
        const u = (r - 0.72) / 0.16;
        outColor.copy(RPM_AMBER).lerp(RPM_REDLINE, u);
        return baseIntensity * (1.3 + u * 0.25);
      }
      // Shift-light rapid flash near redline!
      outColor.copy(RPM_REDLINE);
      const shiftFlash = Math.floor(t * 14) % 2 === 0;
      return shiftFlash ? baseIntensity * 1.75 : baseIntensity * 0.25;
    }
  }
}
