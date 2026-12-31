import * as THREE from 'three';
import type { BrandId } from '../../config/bmwFleet';

export interface CockpitClusterTheme {
  tickColor: string;
  needleColor: string;
  accentColor: string;
  tachoBg: string;
  tachoText: string;
  bezelOuter: string;
  bezelInner: string;
  lcdColor: string;
}

export function getCockpitClusterTheme(brand: BrandId): CockpitClusterTheme {
  switch (brand) {
    case 'ferrari':
      return {
        tickColor: '#e2e8f0',
        needleColor: '#ff2436',
        accentColor: '#facc15',
        tachoBg: '#eab308',
        tachoText: '#111318',
        bezelOuter: '#d4dce8',
        bezelInner: '#475569',
        lcdColor: '#facc15',
      };
    case 'bmw':
      return {
        tickColor: '#ff7a24',
        needleColor: '#ff3b1f',
        accentColor: '#ff8a30',
        tachoBg: '#07090e',
        tachoText: '#f4f7fc',
        bezelOuter: '#cfd8e6',
        bezelInner: '#4a5568',
        lcdColor: '#ff7b24',
      };
    case 'mercedes':
      return {
        tickColor: '#dbeafe',
        needleColor: '#ff2b3d',
        accentColor: '#38bdf8',
        tachoBg: '#070a12',
        tachoText: '#f1f5f9',
        bezelOuter: '#e2e8f0',
        bezelInner: '#64748b',
        lcdColor: '#e0f2fe',
      };
    case 'audi':
      return {
        tickColor: '#f1f5f9',
        needleColor: '#ef4444',
        accentColor: '#f43f5e',
        tachoBg: '#080a0f',
        tachoText: '#f8fafc',
        bezelOuter: '#d1d5db',
        bezelInner: '#52525b',
        lcdColor: '#f87171',
      };
    case 'porsche':
      return {
        tickColor: '#f8fafc',
        needleColor: '#ff2e2e',
        accentColor: '#f59e0b',
        tachoBg: '#090c12',
        tachoText: '#ffffff',
        bezelOuter: '#d6dde8',
        bezelInner: '#475569',
        lcdColor: '#fbbf24',
      };
    case 'lambo':
      return {
        tickColor: '#fde047',
        needleColor: '#ff5514',
        accentColor: '#facc15',
        tachoBg: '#0a0b0f',
        tachoText: '#fef08a',
        bezelOuter: '#a1a1aa',
        bezelInner: '#3f3f46',
        lcdColor: '#fde047',
      };
    default:
      return {
        tickColor: '#e2e8f0',
        needleColor: '#ff3b30',
        accentColor: '#38a3ff',
        tachoBg: '#070a10',
        tachoText: '#f1f5f9',
        bezelOuter: '#cbd5e1',
        bezelInner: '#475569',
        lcdColor: '#93c5fd',
      };
  }
}

/** Computes dial sweep angle (radians) along a 240° automotive gauge arc (150° to 390°) */
export function computeGaugeNeedleAngle(value: number, maxValue: number): number {
  const startAngle = (150 * Math.PI) / 180;
  const sweep = (240 * Math.PI) / 180;
  const frac = Math.max(0, Math.min(1, value / Math.max(1, maxValue)));
  return startAngle + frac * sweep;
}

/**
 * Pure 2×2 YZ-plane PCA normal extractor for steering wheel vertices:
 * returns the steering column tilt angle (radians above +Z) so rotating around local Z
 * spins any GLB steering wheel strictly in its own circular plane with zero wobble!
 */
export function computeSteeringColumnPitchRad(
  covYY: number,
  covZZ: number,
  covYZ: number,
): number {
  const trace = covYY + covZZ;
  const diff = covYY - covZZ;
  const disc = Math.sqrt(diff * diff + 4 * covYZ * covYZ);
  const lambdaMin = 0.5 * (trace - disc);

  let ny = 0;
  let nz = 1;
  if (Math.abs(covYZ) > 1e-8) {
    ny = lambdaMin - covZZ;
    nz = covYZ;
  } else if (covYY < covZZ) {
    ny = 1;
    nz = 0;
  } else {
    ny = 0;
    nz = 1;
  }

  if (nz < 0) {
    ny = -ny;
    nz = -nz;
  }
  const rawPitch = Math.atan2(ny, Math.max(1e-6, nz));
  return Math.max(0.14, Math.min(0.58, Math.abs(rawPitch)));
}

export interface CockpitClusterController {
  texture: THREE.CanvasTexture;
  update: (
    rpm: number,
    speedKmh: number,
    gear: number,
    engineRunning: boolean,
    lightsOn: boolean,
  ) => void;
  dispose: () => void;
}

/**
 * Creates a transparent, frameless 1024×384 Retina OEM Instrument Cluster CanvasTexture
 * that integrates directly over the car's own recessed dashboard dials (NO floating rectangular box!).
 * Renders twin brushed-chrome circular gauge rings, subtle recessed glass sheen,
 * tapered illuminated automotive needles, brand-authentic center LCD gear/speed readout,
 * and progressive BMW M / motorsport shift LEDs.
 */
export function createCockpitClusterController(
  brand: BrandId,
  redlineRpm: number,
  topSpeedKmh: number,
): CockpitClusterController | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  // 768x288 physical backing scaled to 1024x384 logical space cuts GPU texture upload bytes by 44% while staying razor sharp on 24cm 3D dials
  canvas.width = 768;
  canvas.height = 288;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.scale(0.75, 0.75);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;

  const theme = getCockpitClusterTheme(brand);
  const rawSpeedMax = Math.max(220, topSpeedKmh);
  const speedStep = rawSpeedMax >= 900 ? 250 : rawSpeedMax >= 300 ? 40 : 20;
  const dialMaxSpeed = Math.ceil(rawSpeedMax / speedStep) * speedStep;
  const dialMaxRpm = Math.ceil(Math.max(6000, redlineRpm + 500) / 1000) * 1000;

  let lastRpm = -1;
  let lastSpeed = -1;
  let lastGear = -1;
  let lastRunning = false;
  let lastLights = false;

  const drawDial = (
    cx: number,
    cy: number,
    r: number,
    value: number,
    maxVal: number,
    stepMajor: number,
    unitLabel: string,
    isTacho: boolean,
    dimmed: boolean,
  ) => {
    const startA = (150 * Math.PI) / 180;
    const sweep = (240 * Math.PI) / 180;

    // 1. Deep recessed circular gauge well (fits right over the car's native circular dial!)
    const faceGrad = ctx.createRadialGradient(cx, cy - r * 0.18, r * 0.08, cx, cy, r);
    if (isTacho && !dimmed && brand === 'ferrari') {
      faceGrad.addColorStop(0, '#facc15');
      faceGrad.addColorStop(0.84, '#eab308');
      faceGrad.addColorStop(1, '#a16207');
    } else {
      faceGrad.addColorStop(0, dimmed ? '#0a0d13' : '#121822');
      faceGrad.addColorStop(0.75, dimmed ? '#06080c' : theme.tachoBg);
      faceGrad.addColorStop(1, '#030508');
    }
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = faceGrad;
    ctx.fill();

    // 2. Brushed-aluminum / satin-chrome OEM dual bezel rings (gives physical 3D depth without any box!)
    const rimGrad = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    rimGrad.addColorStop(0, dimmed ? '#3c4556' : theme.bezelOuter);
    rimGrad.addColorStop(0.45, dimmed ? '#1d2430' : theme.bezelInner);
    rimGrad.addColorStop(0.78, dimmed ? '#353e4e' : theme.bezelOuter);
    rimGrad.addColorStop(1, '#121720');
    ctx.lineWidth = 10;
    ctx.strokeStyle = rimGrad;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, r - 7, 0, Math.PI * 2);
    ctx.lineWidth = 2;
    ctx.strokeStyle = dimmed ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.22)';
    ctx.stroke();

    // 3. Progressive BMW M / Motorsport warm-up & redline perimeter arc on Tachometer
    if (isTacho && !dimmed) {
      const warnStart = startA + Math.min(0.92, (redlineRpm * 0.82) / maxVal) * sweep;
      const redStart = startA + Math.min(0.95, (redlineRpm * 0.9) / maxVal) * sweep;
      const redEnd = startA + sweep;
      ctx.beginPath();
      ctx.arc(cx, cy, r - 18, warnStart, redStart);
      ctx.lineWidth = 10;
      ctx.strokeStyle = '#f59e0b';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, r - 18, redStart, redEnd);
      ctx.lineWidth = 12;
      ctx.strokeStyle = '#ff1f34';
      ctx.stroke();
    }

    // 4. Fine minor + major OEM graduation ticks & crisp typography
    const majorCount = Math.round(maxVal / stepMajor);
    const subDivs = isTacho ? 4 : 2;
    const totalTicks = majorCount * subDivs;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let i = 0; i <= totalTicks; i++) {
      const frac = i / totalTicks;
      const val = frac * maxVal;
      const a = startA + frac * sweep;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      const isMajor = i % subDivs === 0;
      const isRed = isTacho && val >= redlineRpm * 0.9;

      const innerLen = isMajor ? r - 30 : r - 20;
      const outerLen = r - 11;
      ctx.beginPath();
      ctx.moveTo(cx + cos * innerLen, cy + sin * innerLen);
      ctx.lineTo(cx + cos * outerLen, cy + sin * outerLen);
      ctx.lineWidth = isMajor ? 4.2 : 2.0;
      ctx.strokeStyle = dimmed
        ? '#2c3648'
        : isRed
          ? '#ff293c'
          : isTacho && brand === 'ferrari'
            ? theme.tachoText
            : isMajor
              ? theme.tachoText
              : theme.tickColor;
      ctx.stroke();

      if (isMajor) {
        const majorIdx = Math.round(i / subDivs);
        const labelStep = !isTacho && majorCount > 9 ? 2 : 1;
        if (majorIdx % labelStep === 0) {
          ctx.font = '700 24px "Segoe UI", Arial, sans-serif';
          ctx.fillStyle = dimmed
            ? '#3c475c'
            : isRed
              ? '#ff384a'
              : isTacho
                ? theme.tachoText
                : theme.tickColor;
          const label = isTacho ? String(Math.round(val / 1000)) : String(Math.round(val));
          ctx.fillText(label, cx + cos * (r - 52), cy + sin * (r - 52));
        }
      }
    }

    // Subtle inner concentric ring & unit caption
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.34, 0, Math.PI * 2);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = dimmed ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.14)';
    ctx.stroke();

    ctx.font = '700 17px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = dimmed ? '#3a465c' : isTacho && brand === 'ferrari' ? '#111318' : '#94a3b8';
    ctx.fillText(unitLabel, cx, cy + r * 0.52);

    // 5. Tapered illuminated automotive needle (realistic pointer silhouette with subtle glow!)
    const needleA = computeGaugeNeedleAngle(value, maxVal);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(needleA);
    if (!dimmed) {
      ctx.shadowColor = theme.needleColor;
      ctx.shadowBlur = 12;
    }
    ctx.beginPath();
    ctx.moveTo(-26, -5.5);
    ctx.lineTo(r - 18, -1.6);
    ctx.lineTo(r - 18, 1.6);
    ctx.lineTo(-26, 5.5);
    ctx.closePath();
    ctx.fillStyle = dimmed ? '#4c5568' : theme.needleColor;
    ctx.fill();
    ctx.restore();

    // 6. Machined metallic needle hub cap
    const hubGrad = ctx.createRadialGradient(cx - 4, cy - 4, 2, cx, cy, 18);
    hubGrad.addColorStop(0, '#5a657a');
    hubGrad.addColorStop(0.55, '#1d2432');
    hubGrad.addColorStop(1, '#090c12');
    ctx.beginPath();
    ctx.arc(cx, cy, 18, 0, Math.PI * 2);
    ctx.fillStyle = hubGrad;
    ctx.fill();
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = dimmed ? '#2a3345' : '#94a3b8';
    ctx.stroke();

    // 7. Subtle curved glass reflection arc on upper dial face
    const glassGrad = ctx.createLinearGradient(cx, cy - r, cx, cy);
    glassGrad.addColorStop(0, 'rgba(255, 255, 255, 0.11)');
    glassGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.02)');
    glassGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.beginPath();
    ctx.arc(cx, cy, r - 9, Math.PI * 1.1, Math.PI * 1.9);
    ctx.fillStyle = glassGrad;
    ctx.fill();
  };

  const render = (
    rpm: number,
    speedKmh: number,
    gear: number,
    engineRunning: boolean,
    lightsOn: boolean,
  ) => {
    const qRpm = Math.round(rpm / 20) * 20;
    const qSpeed = Math.round(speedKmh);
    if (
      qRpm === lastRpm &&
      qSpeed === lastSpeed &&
      gear === lastGear &&
      engineRunning === lastRunning &&
      lightsOn === lastLights
    ) {
      return;
    }
    lastRpm = qRpm;
    lastSpeed = qSpeed;
    lastGear = gear;
    lastRunning = engineRunning;
    lastLights = lightsOn;

    const dimmed = !engineRunning && !lightsOn;
    // Fully transparent outside the sculpted OEM gauges (NO rectangular tablet/box edges!)
    ctx.clearRect(0, 0, 1024, 384);

    // Subtle contoured dark bridge ONLY connecting the two circular dials (recessed OEM cluster mask)
    ctx.beginPath();
    ctx.roundRect(216, 44, 592, 296, 148);
    ctx.fillStyle = 'rgba(5, 7, 11, 0.88)';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = dimmed ? 'rgba(60, 72, 92, 0.45)' : 'rgba(148, 163, 184, 0.28)';
    ctx.stroke();

    // Left: Recessed Speedometer dial | Right: Recessed Tachometer dial
    const displaySpeed = Math.abs(speedKmh);
    drawDial(244, 192, 164, engineRunning ? displaySpeed : 0, dialMaxSpeed, speedStep, 'KM/H', false, dimmed);
    drawDial(780, 192, 164, engineRunning ? rpm : 0, dialMaxRpm, 1000, 'x1000 RPM', true, dimmed);

    // Center OEM Multi-Function Info Display (between the two dials — BMW amber / brand-matched!)
    ctx.beginPath();
    ctx.roundRect(436, 78, 152, 228, 14);
    ctx.fillStyle = 'rgba(4, 6, 10, 0.94)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = dimmed ? 'rgba(40, 50, 68, 0.5)' : 'rgba(255, 255, 255, 0.14)';
    ctx.stroke();

    // Progressive top shift-light LEDs inside center display
    const rpmFrac = engineRunning ? Math.min(1, rpm / Math.max(1000, redlineRpm)) : 0;
    const ledCount = 7;
    for (let i = 0; i < ledCount; i++) {
      const thresh = 0.62 + (i / (ledCount - 1)) * 0.34;
      const lit = engineRunning && rpmFrac >= thresh;
      const ledColor = i < 3 ? '#22c55e' : i < 5 ? '#f59e0b' : '#ff1f34';
      ctx.fillStyle = lit ? ledColor : 'rgba(30, 41, 59, 0.72)';
      ctx.beginPath();
      ctx.roundRect(450 + i * 18, 92, 13, 10, 3);
      ctx.fill();
    }

    // Center Gear Readout (SMG / DCT / Manual / Reverse)
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const gearText = !engineRunning ? 'P' : gear < 0 ? 'R' : gear === 0 ? 'N' : String(gear);
    ctx.font = '800 76px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = dimmed ? '#2c374b' : theme.lcdColor;
    ctx.fillText(gearText, 512, 156);

    // Hairline divider
    ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.fillRect(456, 202, 112, 2);

    // Digital Speed Readout
    ctx.font = '700 40px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = dimmed ? '#354156' : '#f8fafc';
    ctx.fillText(String(engineRunning ? Math.abs(qSpeed) : 0), 512, 238);

    ctx.font = '700 13px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = dimmed ? '#2a3446' : '#94a3b8';
    ctx.fillText('KM/H', 512, 268);

    // Live RPM telemetry footer
    ctx.font = '700 15px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = dimmed ? '#293345' : theme.tickColor;
    ctx.fillText(`${engineRunning ? qRpm : 0} RPM`, 512, 290);

    texture.needsUpdate = true;
  };

  render(0, 0, 0, false, false);

  return {
    texture,
    update: render,
    dispose: () => {
      texture.dispose();
    },
  };
}
