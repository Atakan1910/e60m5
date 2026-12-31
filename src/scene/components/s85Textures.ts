import * as THREE from 'three';

export interface S85TextureBundle {
  leftPlenumColor: THREE.CanvasTexture | null;
  rightPlenumColor: THREE.CanvasTexture | null;
  crinkleBump: THREE.CanvasTexture | null;
  slamPanelDecal: THREE.CanvasTexture | null;
  oilCapTexture: THREE.CanvasTexture | null;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  return [c, ctx];
}

function buildCrinkleBumpTexture(): THREE.CanvasTexture | null {
  const pair = makeCanvas(512, 512);
  if (!pair) return null;
  const [canvas, ctx] = pair;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 512, 512);

  // Fine BMW OEM glass-filled polyamide crinkle grain
  for (let i = 0; i < 24000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 90 + Math.floor(Math.random() * 90);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 5);
  return tex;
}

function buildPlenumCrownTexture(variant: 'mpower' | 'v10'): THREE.CanvasTexture | null {
  const pair = makeCanvas(256, 512);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  ctx.scale(0.5, 0.5);

  // Deep OEM graphite-black thermoplastic composite base
  const baseGrad = ctx.createLinearGradient(0, 0, 512, 0);
  baseGrad.addColorStop(0, '#14171c');
  baseGrad.addColorStop(0.5, '#1d2128');
  baseGrad.addColorStop(1, '#14171c');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, 512, 1024);

  // Subtle composite grain
  for (let i = 0; i < 8000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 1024;
    const s = 18 + Math.floor(Math.random() * 22);
    ctx.fillStyle = `rgb(${s},${s + 2},${s + 5})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // 5 Sculpted OEM Runner Ribs across the plenum chamber
  for (let r = 0; r < 5; r++) {
    const y = 135 + r * 185;
    const ribGrad = ctx.createLinearGradient(0, y - 16, 0, y + 16);
    ribGrad.addColorStop(0, 'rgba(0,0,0,0.45)');
    ribGrad.addColorStop(0.45, 'rgba(255,255,255,0.08)');
    ribGrad.addColorStop(1, 'rgba(0,0,0,0.4)');
    ctx.fillStyle = ribGrad;
    ctx.fillRect(36, y - 14, 440, 28);
  }

  // Iconic S85 Brushed Silver Longitudinal Mold Stripes
  const stripeGrad = ctx.createLinearGradient(0, 0, 0, 1024);
  stripeGrad.addColorStop(0, '#788291');
  stripeGrad.addColorStop(0.5, '#c8d1de');
  stripeGrad.addColorStop(1, '#6f7887');
  ctx.fillStyle = stripeGrad;
  ctx.fillRect(28, 52, 10, 920);
  ctx.fillRect(48, 52, 5, 920);
  ctx.fillRect(474, 52, 10, 920);
  ctx.fillRect(459, 52, 5, 920);

  // Center raised metallic plaque recess
  ctx.fillStyle = '#12151a';
  ctx.fillRect(118, 170, 276, 680);
  ctx.strokeStyle = '#6f7887';
  ctx.lineWidth = 4;
  ctx.strokeRect(118, 170, 276, 680);

  // Authentic M-Power Tri-Color Skewed Stripes inside the plaque
  ctx.save();
  ctx.translate(256, 760);
  ctx.fillStyle = '#2d9bf0';
  ctx.fillRect(-72, -18, 42, 62);
  ctx.fillStyle = '#1c44b8';
  ctx.fillRect(-21, -18, 42, 62);
  ctx.fillStyle = '#d92131';
  ctx.fillRect(30, -18, 42, 62);
  ctx.restore();

  // Embossed Brushed-Aluminum Lettering
  ctx.save();
  ctx.translate(256, 445);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (variant === 'mpower') {
    ctx.fillStyle = '#d2dae6';
    ctx.font = '700 84px "Space Grotesk", Arial, sans-serif';
    ctx.fillText('M POWER', 0, -24);
    ctx.fillStyle = '#8b96a8';
    ctx.font = '600 30px "JetBrains Mono", monospace';
    ctx.fillText('S85B50 · 4999 CC', 0, 40);
  } else {
    ctx.fillStyle = '#d2dae6';
    ctx.font = '700 112px "Space Grotesk", Arial, sans-serif';
    ctx.fillText('V10', 0, -18);
    ctx.fillStyle = '#8b96a8';
    ctx.font = '600 28px "JetBrains Mono", monospace';
    ctx.fillText('10 ITB · 8250 RPM', 0, 52);
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function buildSlamPanelDecalTexture(): THREE.CanvasTexture | null {
  const pair = makeCanvas(512, 80);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  ctx.scale(0.5, 0.5);

  ctx.fillStyle = '#14171d';
  ctx.fillRect(0, 0, 1024, 160);

  // Subtle ribbed radiator core cover finish
  ctx.fillStyle = '#191d24';
  for (let x = 0; x < 1024; x += 24) {
    ctx.fillRect(x, 0, 10, 160);
  }

  // Authentic Yellow High-Voltage / Cooling Fan Warning Sticker (Left)
  ctx.fillStyle = '#d8a91c';
  ctx.fillRect(110, 34, 185, 92);
  ctx.fillStyle = '#14161a';
  ctx.fillRect(116, 40, 173, 24);
  ctx.fillStyle = '#f2c83d';
  ctx.font = '700 16px Arial, sans-serif';
  ctx.fillText('! CAUTION / ACHTUNG', 124, 57);
  ctx.fillStyle = '#14161a';
  ctx.font = '700 14px "JetBrains Mono", monospace';
  ctx.fillText('HIGH VOLTAGE', 124, 86);
  ctx.fillText('COOLING FAN AUTO', 124, 108);

  // Center Black & Silver S85B50 Technical Spec & Firing Order Plate
  ctx.fillStyle = '#101318';
  ctx.fillRect(365, 28, 294, 104);
  ctx.strokeStyle = '#7c8696';
  ctx.lineWidth = 3;
  ctx.strokeRect(365, 28, 294, 104);
  ctx.fillStyle = '#d4dce6';
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.fillText('S85B50 · 5.0L V10', 392, 60);
  ctx.fillStyle = '#9aa4b4';
  ctx.font = '600 15px "JetBrains Mono", monospace';
  ctx.fillText('FIRING: 1-6-5-10-2-7-3-8-4-9', 382, 88);
  ctx.fillText('OIL: 10W-60 SYNTHETIC', 382, 114);

  // Authentic Green/White A/C R134a Spec Sticker (Right)
  ctx.fillStyle = '#dde3eb';
  ctx.fillRect(735, 36, 175, 88);
  ctx.fillStyle = '#1a7a44';
  ctx.fillRect(735, 36, 175, 26);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 15px Arial, sans-serif';
  ctx.fillText('R134a · A/C SYSTEM', 748, 54);
  ctx.fillStyle = '#181c22';
  ctx.font = '600 14px "JetBrains Mono", monospace';
  ctx.fillText('CHARGE: 810g ±10g', 748, 86);
  ctx.fillText('SAE J639 · PAG', 748, 108);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function buildOilCapTexture(): THREE.CanvasTexture | null {
  const pair = makeCanvas(256, 256);
  if (!pair) return null;
  const [canvas, ctx] = pair;

  ctx.fillStyle = '#16191f';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = '#6c7584';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(128, 128, 108, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#d4dce7';
  ctx.textAlign = 'center';
  ctx.font = '700 32px "JetBrains Mono", monospace';
  ctx.fillText('10W-60', 128, 118);
  ctx.fillStyle = '#e5a922';
  ctx.font = '700 22px Arial, sans-serif';
  ctx.fillText('25 Nm', 128, 156);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createS85Textures(): S85TextureBundle {
  const leftPlenumColor = buildPlenumCrownTexture('mpower');
  const rightPlenumColor = buildPlenumCrownTexture('v10');
  const crinkleBump = buildCrinkleBumpTexture();
  const slamPanelDecal = buildSlamPanelDecalTexture();
  const oilCapTexture = buildOilCapTexture();

  return {
    leftPlenumColor,
    rightPlenumColor,
    crinkleBump,
    slamPanelDecal,
    oilCapTexture,
    dispose: () => {
      leftPlenumColor?.dispose();
      rightPlenumColor?.dispose();
      crinkleBump?.dispose();
      slamPanelDecal?.dispose();
      oilCapTexture?.dispose();
    },
  };
}
