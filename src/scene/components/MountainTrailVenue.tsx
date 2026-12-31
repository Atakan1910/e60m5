import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  liveDriveMotion,
  useConfiguratorStore,
  type TimeOfDay,
  type WeatherMode,
} from '../../store/useConfiguratorStore';
import { type RoadCurveSample } from './highwayCurveMath';
import {
  MOUNTAIN_FINISH_S,
  MOUNTAIN_TUNNEL_END_S,
  MOUNTAIN_TUNNEL_START_S,
  activeMountainRoute,
  getOutsideCurveSide,
  isSharpMountainCurve,
  lowerBoundByS,
} from './mountainRouteMath';
import {
  MOUNTAIN_CLIFF_OFFSETS_M,
  MOUNTAIN_MARKING_LIFT_M,
  MOUNTAIN_ROAD_EDGE_X,
  MOUNTAIN_ROAD_HALF_WIDTH,
  MOUNTAIN_TERRAIN_SKIRT_DEPTH,
  MOUNTAIN_VALLEY_OFFSETS_M,
  evaluateMountainShoulderSlopeDelta,
  getMountainBiomeBlend,
  sampleMountainSurfaceOffsetY,
  type BiomeBlendResult,
} from './mountainTerrainMath';

interface MountainTrailVenueProps {
  weatherMode: WeatherMode;
  nightMode: boolean;
  timeOfDay?: TimeOfDay;
  active: boolean;
}

interface RibbonProfilePt {
  x: number;
  y: number;
  u: number;
  nx: number;
  ny: number;
}

/** Shared longitudinal slice count locking road, markings & split Left/Right terrains to identical ds */
export const TRAIL_SLICE_COUNT = 104;
const TUNNEL_RIBBON_SLICES = 36;
const MAX_VISIBLE_SPRUCE = 220;
const MAX_VISIBLE_BOULDERS = 115;
const MAX_VISIBLE_BUSHES = 145;
/** Guardrail beams & posts are instanced ONLY on the outside of sharp curves (|curvature| > threshold) */
const MAX_SHARP_RAIL_SLOTS = 72;
const SHARP_RAIL_STEP_M = 4.2;
const CHEVRON_SLOTS = 14;
const CHEVRON_SPACING = 16;
const CLOUD_COUNT = 44;
const MOTES_COUNT = 56;
const INIT_MIN_S = -100;
const INIT_MAX_S = 220;

// ==================== PROCEDURAL REALISTIC TEXTURE BUILDERS ====================
const mountainTexCache = new Map<string, THREE.CanvasTexture | null>();

function cachedMountainTex(
  key: string,
  builder: () => THREE.CanvasTexture | null,
): THREE.CanvasTexture | null {
  if (mountainTexCache.has(key)) return mountainTexCache.get(key) ?? null;
  const tex = builder();
  mountainTexCache.set(key, tex);
  return tex;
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

function buildTrailRoadTexture(): THREE.CanvasTexture | null {
  const w = 512;
  const h = 512;
  const pair = makeCanvas(w, h);
  if (!pair) return null;
  const [canvas, ctx] = pair;

  const img = ctx.createImageData(w, h);
  const data = img.data;
  let seed = 88421;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const noise = ((seed >>> 24) & 31) - 15;
      const u = x / w;
      const edgeDist = Math.min(u, 1 - u);
      const i = (y * w + x) * 4;

      // Exact shoulder ratio: 1.4 m flat dirt/gravel shoulder out of 11.2 m total deck = 0.125 on each side
      if (edgeDist < 0.125) {
        // Natural dirt / gravel mountain shoulder (toprak banket)
        const t = edgeDist / 0.125;
        const r = Math.round(108 * (1 - t) + 126 * t + noise * 0.85);
        const g = Math.round(94 * (1 - t) + 106 * t + noise * 0.72);
        const b = Math.round(70 * (1 - t) + 78 * t + noise * 0.55);
        data[i] = Math.max(0, Math.min(255, r));
        data[i + 1] = Math.max(0, Math.min(255, g));
        data[i + 2] = Math.max(0, Math.min(255, b));
        data[i + 3] = 255;
      } else {
        const trackL = Math.exp(-Math.pow((u - 0.308) / 0.072, 2)) * 10;
        const trackR = Math.exp(-Math.pow((u - 0.692) / 0.072, 2)) * 10;
        const gravelBlend = edgeDist < 0.155 ? (0.155 - edgeDist) / 0.03 : 0;
        const base = 68 - trackL - trackR + noise * 0.55;
        data[i] = Math.max(0, Math.min(255, Math.round(base + 5 + gravelBlend * 38)));
        data[i + 1] = Math.max(0, Math.min(255, Math.round(base + 5 + gravelBlend * 26)));
        data[i + 2] = Math.max(0, Math.min(255, Math.round(base + 9 + gravelBlend * 6)));
        data[i + 3] = 255;
      }
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/** Alpha-cutout dashed amber mountain pass center divider texture (lifted +0.022 m along road normal) */
function buildCenterDashTexture(): THREE.CanvasTexture | null {
  const pair = makeCanvas(64, 256);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  ctx.clearRect(0, 0, 64, 256);
  ctx.fillStyle = '#e8c86e';
  // 46% painted dash, 54% transparent gap -> crisp alpine center dashes every 6 m
  ctx.fillRect(6, 12, 52, 118);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function buildTrailRoadRoughnessTexture(): THREE.CanvasTexture | null {
  const w = 512;
  const h = 512;
  const pair = makeCanvas(w, h);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  const img = ctx.createImageData(w, h);
  const data = img.data;
  let seed = 39107;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const noise = ((seed >>> 24) & 31) - 15;
      const u = x / w;
      const edgeDist = Math.min(u, 1 - u);
      const i = (y * w + x) * 4;
      let val: number;
      if (edgeDist < 0.125) {
        // Matte gravel/earth shoulders stay very rough even in rain
        val = 238 + noise * 0.4;
      } else {
        // Polished tire wear grooves reflect more specular light (especially wet!)
        const trackL = Math.exp(-Math.pow((u - 0.308) / 0.072, 2)) * 46;
        const trackR = Math.exp(-Math.pow((u - 0.692) / 0.072, 2)) * 46;
        const puddleBand = Math.sin(y * 0.045 + u * 9) * 12;
        val = 196 - trackL - trackR + puddleBand + noise * 0.8;
      }
      const c = Math.max(70, Math.min(252, Math.round(val)));
      data[i] = c;
      data[i + 1] = c;
      data[i + 2] = c;
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function buildTrailRoadBumpTexture(): THREE.CanvasTexture | null {
  const w = 512;
  const h = 512;
  const pair = makeCanvas(w, h);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  const img = ctx.createImageData(w, h);
  const data = img.data;
  let seed = 64219;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const grain = ((seed >>> 24) & 63) - 32;
      const u = x / w;
      const edgeDist = Math.min(u, 1 - u);
      const i = (y * w + x) * 4;
      const isShoulder = edgeDist < 0.125;
      const trackDip =
        Math.exp(-Math.pow((u - 0.308) / 0.072, 2)) * 18 +
        Math.exp(-Math.pow((u - 0.692) / 0.072, 2)) * 18;
      const val = isShoulder ? 132 + grain * 1.45 : 128 - trackDip + grain * 0.72;
      const c = Math.max(0, Math.min(255, Math.round(val)));
      data[i] = c;
      data[i + 1] = c;
      data[i + 2] = c;
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function buildAlpineTerrainTexture(): THREE.CanvasTexture | null {
  const w = 512;
  const h = 256;
  const pair = makeCanvas(w, h);
  if (!pair) return null;
  const [canvas, ctx] = pair;

  // Authentic muted alpine palette: weathered granite cliff (+X) -> earth/olive -> deep pine valley (-X)
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0.0, '#5a5a55');
  grad.addColorStop(0.24, '#6b6860');
  grad.addColorStop(0.41, '#5d5f52');
  grad.addColorStop(0.47, '#6b614d');
  grad.addColorStop(0.53, '#5d5f47');
  grad.addColorStop(0.66, '#3c5234');
  grad.addColorStop(0.84, '#2d4129');
  grad.addColorStop(1.0, '#223322');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  let seed = 19451;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed >>> 16) / 65536;
  };
  for (let i = 0; i < 520; i++) {
    const x = nextRand() * w;
    const y = nextRand() * h;
    const u = x / w;
    const rx = 8 + nextRand() * 26;
    const ry = 4 + nextRand() * 14;
    if (u < 0.46) {
      ctx.fillStyle =
        nextRand() > 0.42 ? 'rgba(118, 114, 104, 0.28)' : 'rgba(52, 55, 50, 0.3)';
    } else {
      ctx.fillStyle =
        nextRand() > 0.48 ? 'rgba(84, 96, 56, 0.22)' : 'rgba(28, 46, 26, 0.28)';
    }
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, nextRand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function buildSpruceBarkTexture(): THREE.CanvasTexture | null {
  const pair = makeCanvas(128, 256);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  ctx.fillStyle = '#423023';
  ctx.fillRect(0, 0, 128, 256);
  let seed = 4411;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed >>> 16) / 65536;
  };
  for (let i = 0; i < 240; i++) {
    const x = rand() * 128;
    const y = rand() * 256;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(26, 17, 11, 0.55)' : 'rgba(92, 70, 52, 0.36)';
    ctx.fillRect(x, y, 2 + rand() * 5, 16 + rand() * 44);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function buildPineFoliageTexture(): THREE.CanvasTexture | null {
  const pair = makeCanvas(256, 256);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  ctx.fillStyle = '#203824';
  ctx.fillRect(0, 0, 256, 256);
  let seed = 9182;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed >>> 16) / 65536;
  };
  for (let i = 0; i < 950; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const len = 6 + rand() * 14;
    const ang = Math.PI * 0.5 + (rand() - 0.5) * 0.9;
    const pick = rand();
    ctx.strokeStyle =
      pick < 0.4
        ? 'rgba(18, 34, 20, 0.82)'
        : pick < 0.78
          ? 'rgba(42, 66, 38, 0.72)'
          : 'rgba(72, 86, 52, 0.58)';
    ctx.lineWidth = 1.6 + rand() * 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function buildRockTunnelTexture(): THREE.CanvasTexture | null {
  const pair = makeCanvas(256, 256);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  ctx.fillStyle = '#3c3d3b';
  ctx.fillRect(0, 0, 256, 256);
  let seed = 7319;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed >>> 16) / 65536;
  };
  for (let i = 0; i < 380; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const w = 10 + rand() * 34;
    const h = 6 + rand() * 20;
    const v = Math.round(42 + rand() * 52);
    ctx.fillStyle = `rgb(${v + 4}, ${v + 2}, ${v})`;
    ctx.fillRect(x, y, w, h);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 6);
  return tex;
}

function buildCheckeredFlagTexture(): THREE.CanvasTexture | null {
  const pair = makeCanvas(256, 128);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  const cols = 8;
  const rows = 4;
  const cw = 256 / cols;
  const ch = 128 / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f6f8fa' : '#111419';
      ctx.fillRect(c * cw, r * ch, cw, ch);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildSunsetSkyDomeTexture(): THREE.CanvasTexture | null {
  const pair = makeCanvas(512, 256);
  if (!pair) return null;
  const [canvas, ctx] = pair;

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#18244a');
  grad.addColorStop(0.24, '#364674');
  grad.addColorStop(0.41, '#84596a');
  grad.addColorStop(0.50, '#d88254');
  grad.addColorStop(0.56, '#f6b876');
  grad.addColorStop(0.70, '#8a6152');
  grad.addColorStop(1.0, '#2a2224');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildSunnySkyDomeTexture(): THREE.CanvasTexture | null {
  const pair = makeCanvas(512, 256);
  if (!pair) return null;
  const [canvas, ctx] = pair;

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#1655a8');
  grad.addColorStop(0.24, '#2d7cd1');
  grad.addColorStop(0.42, '#69b4ee');
  grad.addColorStop(0.51, '#c7e5f8');
  grad.addColorStop(0.555, '#fff0d2');
  grad.addColorStop(0.64, '#8cb8c8');
  grad.addColorStop(1.0, '#3e6472');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  const sunGrad = ctx.createRadialGradient(340, 108, 6, 340, 108, 92);
  sunGrad.addColorStop(0.0, 'rgba(255, 250, 224, 0.92)');
  sunGrad.addColorStop(0.25, 'rgba(255, 232, 178, 0.45)');
  sunGrad.addColorStop(0.65, 'rgba(255, 218, 152, 0.12)');
  sunGrad.addColorStop(1.0, 'rgba(255, 218, 152, 0)');
  ctx.fillStyle = sunGrad;
  ctx.fillRect(0, 0, 512, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildAlpineChevronTexture(): THREE.CanvasTexture | null {
  const pair = makeCanvas(256, 256);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  ctx.fillStyle = '#f4f6f8';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#cf2428';
  ctx.beginPath();
  ctx.moveTo(186, 26);
  ctx.lineTo(106, 26);
  ctx.lineTo(34, 128);
  ctx.lineTo(106, 230);
  ctx.lineTo(186, 230);
  ctx.lineTo(114, 128);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#cf2428';
  ctx.lineWidth = 10;
  ctx.strokeRect(6, 6, 244, 244);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildGateBannerTexture(
  title: string,
  subtitle: string,
  bgHex: string,
  checkeredBorder = false,
): THREE.CanvasTexture | null {
  const pair = makeCanvas(512, 128);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  ctx.scale(0.5, 0.5);
  ctx.fillStyle = '#1b2028';
  ctx.fillRect(0, 0, 1024, 256);
  ctx.fillStyle = bgHex;
  ctx.fillRect(16, 16, 992, 224);

  if (checkeredBorder) {
    // Checkered racing strips along left & right edges of the ZİRVE / FINISH banner!
    const sq = 32;
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 2; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#ffffff' : '#111419';
        ctx.fillRect(16 + c * sq, 16 + r * sq, sq, sq);
        ctx.fillRect(1008 - (c + 1) * sq, 16 + r * sq, sq, sq);
      }
    }
  }

  ctx.strokeStyle = '#f4e6c4';
  ctx.lineWidth = 7;
  ctx.strokeRect(24, 24, 976, 208);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 58px "Space Grotesk", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 512, 104);

  ctx.fillStyle = '#fde6a6';
  ctx.font = '700 30px "Space Grotesk", Arial, sans-serif';
  ctx.fillText(subtitle, 512, 178);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildParkingPlazaTexture(): THREE.CanvasTexture | null {
  const pair = makeCanvas(512, 512);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  ctx.fillStyle = '#575c62';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle stone paving texture
  let seed = 4812;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed >>> 16) / 65536;
  };
  for (let i = 0; i < 650; i++) {
    const shade = Math.round(74 + rand() * 34);
    ctx.fillStyle = `rgb(${shade}, ${shade + 2}, ${shade + 4})`;
    ctx.fillRect(rand() * 512, rand() * 512, 8 + rand() * 14, 8 + rand() * 14);
  }

  // Painted parking bay stalls & FINISH emblem
  ctx.strokeStyle = 'rgba(245, 248, 252, 0.8)';
  ctx.lineWidth = 5;
  ctx.strokeRect(22, 22, 468, 468);
  for (let x = 96; x <= 416; x += 80) {
    ctx.beginPath();
    ctx.moveTo(x, 30);
    ctx.lineTo(x, 145);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255, 232, 160, 0.9)';
  ctx.font = '800 44px "Space Grotesk", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ZİRVE SEYİR ALANI', 256, 300);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ==================== REALISTIC MERGED BOTANICAL GEOMETRIES ====================
function mergeSimpleGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalVerts = 0;
  const nonIndexed = geos.map((g) => {
    const ni = g.index ? g.toNonIndexed() : g;
    totalVerts += ni.getAttribute('position').count;
    return ni;
  });

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const colors = new Float32Array(totalVerts * 3);

  let offset = 0;
  for (const g of nonIndexed) {
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const norm = g.getAttribute('normal') as THREE.BufferAttribute;
    const uv = g.getAttribute('uv') as THREE.BufferAttribute | undefined;
    const col = g.getAttribute('color') as THREE.BufferAttribute | undefined;
    const count = pos.count;

    positions.set(pos.array as Float32Array, offset * 3);
    normals.set(norm.array as Float32Array, offset * 3);
    if (uv) uvs.set(uv.array as Float32Array, offset * 2);
    if (col) {
      colors.set(col.array as Float32Array, offset * 3);
    } else {
      for (let i = 0; i < count * 3; i++) colors[offset * 3 + i] = 1;
    }
    offset += count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return merged;
}

/** 5-tier Alpine Spruce / Pine crown with scalloped drooping boughs & vertex AO */
function buildRealisticSpruceCrownGeometry(): THREE.BufferGeometry {
  const tiers = [
    { y: 2.35, r: 2.05, h: 2.25, segs: 11, ao: 0.72 },
    { y: 3.65, r: 1.72, h: 2.1, segs: 11, ao: 0.8 },
    { y: 4.85, r: 1.38, h: 1.95, segs: 10, ao: 0.88 },
    { y: 5.95, r: 1.02, h: 1.75, segs: 9, ao: 0.95 },
    { y: 6.95, r: 0.62, h: 1.55, segs: 8, ao: 1.0 },
  ];
  const parts: THREE.BufferGeometry[] = [];
  for (let t = 0; t < tiers.length; t++) {
    const tier = tiers[t];
    const cone = new THREE.ConeGeometry(tier.r, tier.h, tier.segs, 2, false);
    const pos = cone.getAttribute('position') as THREE.BufferAttribute;
    const cols = new Float32Array(pos.count * 3);

    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const normY = (vy + tier.h * 0.5) / tier.h;
      if (normY < 0.85) {
        const ang = Math.atan2(vz, vx);
        const boughWave = 1 + Math.sin(ang * 5 + t * 1.7) * 0.16 + Math.cos(ang * 3 - t) * 0.08;
        const droop = (1 - normY) * Math.sin(ang * 5 + t * 1.7) * 0.18;
        pos.setX(i, vx * boughWave);
        pos.setZ(i, vz * boughWave);
        pos.setY(i, vy - droop);
      }
      const shade = tier.ao * (0.72 + normY * 0.32);
      cols[i * 3] = shade;
      cols[i * 3 + 1] = shade;
      cols[i * 3 + 2] = shade;
    }
    cone.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    cone.translate(0, tier.y, 0);
    cone.computeVertexNormals();
    parts.push(cone);
  }
  return mergeSimpleGeometries(parts);
}

/** Organic multi-lobed Alpine Bush / Mountain Scrub geometry (InstancedMesh çalılar) */
function buildOrganicBushGeometry(): THREE.BufferGeometry {
  const puffs = [
    { x: 0, y: 0.45, z: 0, rx: 0.78, ry: 0.56, rz: 0.78, shade: 0.94 },
    { x: 0.48, y: 0.34, z: 0.28, rx: 0.54, ry: 0.44, rz: 0.54, shade: 0.84 },
    { x: -0.45, y: 0.36, z: -0.24, rx: 0.52, ry: 0.42, rz: 0.56, shade: 0.86 },
    { x: 0.12, y: 0.68, z: -0.14, rx: 0.48, ry: 0.38, rz: 0.48, shade: 1.02 },
  ];
  const parts: THREE.BufferGeometry[] = [];
  for (let p = 0; p < puffs.length; p++) {
    const pf = puffs[p];
    const geo = new THREE.DodecahedronGeometry(1, 0);
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const cols = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const bump = 1 + Math.sin(vx * 3.5 + p) * 0.12 + Math.cos(vz * 4 - vy * 2) * 0.08;
      pos.setXYZ(i, vx * pf.rx * bump + pf.x, vy * pf.ry * bump + pf.y, vz * pf.rz * bump + pf.z);
      const s = pf.shade * (0.72 + (vy + 1) * 0.16);
      cols[i * 3] = s;
      cols[i * 3 + 1] = s;
      cols[i * 3 + 2] = s;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    geo.computeVertexNormals();
    parts.push(geo);
  }
  return mergeSimpleGeometries(parts);
}

// ==================== CURVED RIBBON GEOMETRY HELPERS ====================
function createTrailRibbonGeometry(
  slices: number,
  profile: readonly RibbonProfilePt[],
  uvMetersPerRepeat: number,
): THREE.BufferGeometry {
  const k = profile.length;
  const vertCount = (slices + 1) * k;
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);

  const minS = INIT_MIN_S;
  const spanS = INIT_MAX_S - INIT_MIN_S;

  for (let i = 0; i <= slices; i++) {
    const worldS = minS + (i / slices) * spanS;
    const vCoord = worldS / uvMetersPerRepeat;
    for (let j = 0; j < k; j++) {
      const vi = i * k + j;
      uvs[vi * 2] = profile[j].u;
      uvs[vi * 2 + 1] = vCoord;
      normals[vi * 3] = profile[j].nx;
      normals[vi * 3 + 1] = profile[j].ny;
      normals[vi * 3 + 2] = 0;
    }
  }

  const quadCount = slices * (k - 1);
  const indices = new Uint16Array(quadCount * 6);
  let ptr = 0;
  for (let i = 0; i < slices; i++) {
    for (let j = 0; j < k - 1; j++) {
      const v00 = i * k + j;
      const v01 = i * k + (j + 1);
      const v10 = (i + 1) * k + j;
      const v11 = (i + 1) * k + (j + 1);
      indices[ptr++] = v00;
      indices[ptr++] = v01;
      indices[ptr++] = v10;
      indices[ptr++] = v01;
      indices[ptr++] = v11;
      indices[ptr++] = v10;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  return geo;
}

function createBiomeTerrainRibbonGeometry(
  slices: number,
  stationCount: number,
): THREE.BufferGeometry {
  const vertCount = (slices + 1) * stationCount;
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const colors = new Float32Array(vertCount * 3);
  colors.fill(1);

  for (let i = 0; i < vertCount; i++) {
    normals[i * 3 + 1] = 1;
  }

  const quadCount = slices * (stationCount - 1);
  const indices = new Uint16Array(quadCount * 6);
  let ptr = 0;
  for (let i = 0; i < slices; i++) {
    for (let j = 0; j < stationCount - 1; j++) {
      const v00 = i * stationCount + j;
      const v01 = i * stationCount + (j + 1);
      const v10 = (i + 1) * stationCount + j;
      const v11 = (i + 1) * stationCount + (j + 1);
      // CCW winding when cross-section stations descend from +X (left) toward -X (right) -> FrontSide +Y normals!
      indices[ptr++] = v00;
      indices[ptr++] = v01;
      indices[ptr++] = v10;
      indices[ptr++] = v01;
      indices[ptr++] = v11;
      indices[ptr++] = v10;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  return geo;
}

/**
 * Multi-strip lane-marking geometry (multiple disconnected longitudinal ribbons in 1 draw call).
 * Each strip is lifted +MOUNTAIN_MARKING_LIFT_M along the road's local surface normal!
 */
interface MarkingStripSpec {
  leftX: number;
  rightX: number;
}

function createRoadMarkingsGeometry(
  slices: number,
  strips: readonly MarkingStripSpec[],
): THREE.BufferGeometry {
  const vertsPerStrip = (slices + 1) * 2;
  const totalVerts = vertsPerStrip * strips.length;
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices = new Uint16Array(slices * 6 * strips.length);

  let iPtr = 0;
  for (let st = 0; st < strips.length; st++) {
    const baseV = st * vertsPerStrip;
    for (let i = 0; i <= slices; i++) {
      const vL = baseV + i * 2;
      const vR = vL + 1;
      normals[vL * 3 + 1] = 1;
      normals[vR * 3 + 1] = 1;
      uvs[vL * 2] = 0;
      uvs[vR * 2] = 1;
    }
    for (let i = 0; i < slices; i++) {
      const v00 = baseV + i * 2;
      const v01 = v00 + 1;
      const v10 = baseV + (i + 1) * 2;
      const v11 = v10 + 1;
      indices[iPtr++] = v00;
      indices[iPtr++] = v01;
      indices[iPtr++] = v10;
      indices[iPtr++] = v01;
      indices[iPtr++] = v11;
      indices[iPtr++] = v10;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  return geo;
}

function updateRoadMarkingsGeometry(
  geo: THREE.BufferGeometry,
  slices: number,
  strips: readonly MarkingStripSpec[],
  scratch: RoadCurveSample,
  winMinS: number,
  winMaxS: number,
  uvMetersPerRepeat: number,
): void {
  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = geo.getAttribute('normal') as THREE.BufferAttribute;
  const uvAttr = geo.getAttribute('uv') as THREE.BufferAttribute;
  const pos = posAttr.array as Float32Array;
  const norm = normAttr.array as Float32Array;
  const uvs = uvAttr.array as Float32Array;
  const spanS = winMaxS - winMinS;
  const vertsPerStrip = (slices + 1) * 2;
  const lift = MOUNTAIN_MARKING_LIFT_M;

  for (let i = 0; i <= slices; i++) {
    const worldS = winMinS + (i / slices) * spanS;
    activeMountainRoute.sampleAtWorldS(worldS, scratch);
    const cosH = Math.cos(scratch.heading);
    const sinH = Math.sin(scratch.heading);
    const cosB = Math.cos(scratch.bank);
    const sinB = Math.sin(scratch.bank);
    const vCoord = worldS / uvMetersPerRepeat;
    // Surface normal rotated by bank + heading
    const nx = -cosH * sinB;
    const ny = cosB;
    const nz = sinH * sinB;

    for (let st = 0; st < strips.length; st++) {
      const strip = strips[st];
      const baseV = st * vertsPerStrip + i * 2;

      // Left edge of strip (+lift along local banked surface normal)
      const lxB = strip.leftX * cosB - lift * sinB;
      const lyB = strip.leftX * sinB + lift * cosB;
      const oL3 = baseV * 3;
      pos[oL3] = scratch.x + cosH * lxB;
      pos[oL3 + 1] = scratch.y + lyB;
      pos[oL3 + 2] = scratch.z - sinH * lxB;
      norm[oL3] = nx;
      norm[oL3 + 1] = ny;
      norm[oL3 + 2] = nz;
      uvs[baseV * 2 + 1] = vCoord;

      // Right edge of strip
      const rxB = strip.rightX * cosB - lift * sinB;
      const ryB = strip.rightX * sinB + lift * cosB;
      const oR3 = (baseV + 1) * 3;
      pos[oR3] = scratch.x + cosH * rxB;
      pos[oR3 + 1] = scratch.y + ryB;
      pos[oR3 + 2] = scratch.z - sinH * rxB;
      norm[oR3] = nx;
      norm[oR3 + 1] = ny;
      norm[oR3 + 2] = nz;
      uvs[(baseV + 1) * 2 + 1] = vCoord;
    }
  }

  posAttr.needsUpdate = true;
  normAttr.needsUpdate = true;
  uvAttr.needsUpdate = true;
}

// 5 biome vertex color tints (muted deep pine, olive, earth, slate — zero artificial neon!)
const BIOME_TINTS_LEFT: readonly [number, number, number][] = [
  [0.78, 0.84, 0.74], // Vadi Ormanı: earthy moss & dark stone
  [0.86, 0.82, 0.76], // Kayalık Geçit: weathered warm granite
  [0.72, 0.80, 0.70], // Sık Çam Ormanı: shaded dark conifer slope
  [0.82, 0.83, 0.82], // Sarp Kayalık: cold alpine limestone crag
  [0.98, 1.02, 1.08], // Sisli Zirve: mist-washed ridge
];
const BIOME_TINTS_RIGHT: readonly [number, number, number][] = [
  [0.74, 0.82, 0.70], // Vadi Ormanı timbered valley
  [0.82, 0.79, 0.73], // Kayalık Geçit rocky ravine
  [0.68, 0.77, 0.66], // Sık Çam Ormanı deep forest ravine
  [0.78, 0.80, 0.79], // Sarp Kayalık sheer cliff abyss
  [0.94, 0.99, 1.06], // Sisli Zirve misty summit drop
];

// Left cliff strip has 7 outward stations (far crest -> u=+5.6 m) + 1 downward seam skirt (-0.18 m) = 8 vertices/slice
export const LEFT_TERRAIN_STATION_COUNT = MOUNTAIN_CLIFF_OFFSETS_M.length + 1;
// Right valley strip has 1 downward seam skirt (-0.18 m) + 7 outward stations (u=-5.6 m -> far abyss) = 8 vertices/slice
export const RIGHT_TERRAIN_STATION_COUNT = MOUNTAIN_VALLEY_OFFSETS_M.length + 1;

const LEFT_TERRAIN_UV: readonly number[] = [0.0, 0.14, 0.25, 0.34, 0.41, 0.45, 0.48, 0.485];
const RIGHT_TERRAIN_UV: readonly number[] = [0.515, 0.52, 0.56, 0.63, 0.72, 0.82, 0.91, 1.0];
const _terrainBlendScratch: BiomeBlendResult = { a: 0, b: 0, t: 0 };

/**
 * Allocates the two completely independent terrain strips (Left cliff & Right valley) with ZERO
 * triangles inside |u| < MOUNTAIN_ROAD_EDGE_X (5.6 m). Both share exact TRAIL_SLICE_COUNT with the road!
 */
export function createSplitTerrainGeometries(slices = TRAIL_SLICE_COUNT): {
  terrainLeft: THREE.BufferGeometry;
  terrainRight: THREE.BufferGeometry;
} {
  return {
    terrainLeft: createBiomeTerrainRibbonGeometry(slices, LEFT_TERRAIN_STATION_COUNT),
    terrainRight: createBiomeTerrainRibbonGeometry(slices, RIGHT_TERRAIN_STATION_COUNT),
  };
}

/**
 * Updates both independent Left (+X cliff) and Right (-X valley) terrain strips in-place (ZERO allocations!):
 * - Shares exact longitudinal slices & Frenet + Bank frame with the road deck
 * - Inner seam vertices sit at EXACTLY u = ±5.6 m, y = centerY ± 5.6*sin(bank) (never rising above asphalt!)
 * - Adds a downward-only -0.18 m seam skirt tucking cleanly under the shoulder edge so zero cracks ever show
 * - Recomputes true CCW FrontSide vertex normals via `computeVertexNormals()`
 */
export function updateSplitTerrainGeometries(
  terrainLeft: THREE.BufferGeometry,
  terrainRight: THREE.BufferGeometry,
  slices: number,
  winMinS: number,
  winMaxS: number,
  scratch: RoadCurveSample,
  uvMetersPerRepeat = 6,
): void {
  const lPosAttr = terrainLeft.getAttribute('position') as THREE.BufferAttribute;
  const lUvAttr = terrainLeft.getAttribute('uv') as THREE.BufferAttribute;
  const lColAttr = terrainLeft.getAttribute('color') as THREE.BufferAttribute;
  const lPos = lPosAttr.array as Float32Array;
  const lUv = lUvAttr.array as Float32Array;
  const lCol = lColAttr.array as Float32Array;

  const rPosAttr = terrainRight.getAttribute('position') as THREE.BufferAttribute;
  const rUvAttr = terrainRight.getAttribute('uv') as THREE.BufferAttribute;
  const rColAttr = terrainRight.getAttribute('color') as THREE.BufferAttribute;
  const rPos = rPosAttr.array as Float32Array;
  const rUv = rUvAttr.array as Float32Array;
  const rCol = rColAttr.array as Float32Array;

  const kL = LEFT_TERRAIN_STATION_COUNT;
  const kR = RIGHT_TERRAIN_STATION_COUNT;
  const cliffCount = MOUNTAIN_CLIFF_OFFSETS_M.length;
  const valleyCount = MOUNTAIN_VALLEY_OFFSETS_M.length;
  const spanS = winMaxS - winMinS;
  const edgeX = MOUNTAIN_ROAD_EDGE_X;
  const skirtDepth = MOUNTAIN_TERRAIN_SKIRT_DEPTH;

  for (let i = 0; i <= slices; i++) {
    const worldS = winMinS + (i / slices) * spanS;
    activeMountainRoute.sampleAtWorldS(worldS, scratch);
    const cosH = Math.cos(scratch.heading);
    const sinH = Math.sin(scratch.heading);
    const cosB = Math.cos(scratch.bank);
    const sinB = Math.sin(scratch.bank);
    const vCoord = worldS / uvMetersPerRepeat;

    const blend = getMountainBiomeBlend(worldS, _terrainBlendScratch);
    const bt = blend.t;
    const cLA = BIOME_TINTS_LEFT[blend.a];
    const cLB = BIOME_TINTS_LEFT[blend.b];
    const cRA = BIOME_TINTS_RIGHT[blend.a];
    const cRB = BIOME_TINTS_RIGHT[blend.b];
    const isSummit = blend.a === 4 || (blend.b === 4 && bt > 0.3);

    // Exact banked shoulder outer edges (identical transform to road ribbon!)
    const leftEdgeBx = edgeX * cosB;
    const leftEdgeBy = edgeX * sinB;
    const rightEdgeBx = -edgeX * cosB;
    const rightEdgeBy = -edgeX * sinB;

    // --- LEFT TERRAIN STRIP (+X rocky cliff, descending X: far crest j=0 -> seam j=6 -> skirt j=7) ---
    for (let j = 0; j < cliffCount; j++) {
      // Reverse index so j=0 is farthest (+88 m) and j=6 is inner shoulder seam (+5.6 m) -> CCW FrontSide!
      const dOut = MOUNTAIN_CLIFF_OFFSETS_M[cliffCount - 1 - j];
      const bx = leftEdgeBx + dOut;
      const by = leftEdgeBy + evaluateMountainShoulderSlopeDelta('left', dOut, worldS, true);
      const o3 = (i * kL + j) * 3;
      const o2 = (i * kL + j) * 2;
      lPos[o3] = scratch.x + cosH * bx;
      lPos[o3 + 1] = scratch.y + by;
      lPos[o3 + 2] = scratch.z - sinH * bx;
      lUv[o2] = LEFT_TERRAIN_UV[j];
      lUv[o2 + 1] = vCoord;

      const mist = isSummit ? (dOut > 3.5 ? 0.12 : 0.04) : 0;
      lCol[o3] = cLA[0] + (cLB[0] - cLA[0]) * bt + mist;
      lCol[o3 + 1] = cLA[1] + (cLB[1] - cLA[1]) * bt + mist;
      lCol[o3 + 2] = cLA[2] + (cLB[2] - cLA[2]) * bt + mist * 1.12;
    }
    // Downward-only seam skirt (-0.18 m strictly below left shoulder edge)
    {
      const j = cliffCount;
      const bx = leftEdgeBx - 0.02 * cosB;
      const by = leftEdgeBy - skirtDepth;
      const o3 = (i * kL + j) * 3;
      const o2 = (i * kL + j) * 2;
      lPos[o3] = scratch.x + cosH * bx;
      lPos[o3 + 1] = scratch.y + by;
      lPos[o3 + 2] = scratch.z - sinH * bx;
      lUv[o2] = LEFT_TERRAIN_UV[j];
      lUv[o2 + 1] = vCoord;
      lCol[o3] = (cLA[0] + (cLB[0] - cLA[0]) * bt) * 0.72;
      lCol[o3 + 1] = (cLA[1] + (cLB[1] - cLA[1]) * bt) * 0.72;
      lCol[o3 + 2] = (cLA[2] + (cLB[2] - cLA[2]) * bt) * 0.72;
    }

    // --- RIGHT TERRAIN STRIP (-X deep valley/abyss, descending X: skirt j=0 -> seam j=1 -> far abyss j=7) ---
    // Downward-only seam skirt (-0.18 m strictly below right shoulder edge)
    {
      const j = 0;
      const bx = rightEdgeBx + 0.02 * cosB;
      const by = rightEdgeBy - skirtDepth;
      const o3 = (i * kR + j) * 3;
      const o2 = (i * kR + j) * 2;
      rPos[o3] = scratch.x + cosH * bx;
      rPos[o3 + 1] = scratch.y + by;
      rPos[o3 + 2] = scratch.z - sinH * bx;
      rUv[o2] = RIGHT_TERRAIN_UV[j];
      rUv[o2 + 1] = vCoord;
      rCol[o3] = (cRA[0] + (cRB[0] - cRA[0]) * bt) * 0.72;
      rCol[o3 + 1] = (cRA[1] + (cRB[1] - cRA[1]) * bt) * 0.72;
      rCol[o3 + 2] = (cRA[2] + (cRB[2] - cRA[2]) * bt) * 0.72;
    }
    for (let vIdx = 0; vIdx < valleyCount; vIdx++) {
      const j = vIdx + 1;
      const dOut = MOUNTAIN_VALLEY_OFFSETS_M[vIdx];
      const bx = rightEdgeBx - dOut;
      const by = rightEdgeBy + evaluateMountainShoulderSlopeDelta('right', dOut, worldS, true);
      const o3 = (i * kR + j) * 3;
      const o2 = (i * kR + j) * 2;
      rPos[o3] = scratch.x + cosH * bx;
      rPos[o3 + 1] = scratch.y + by;
      rPos[o3 + 2] = scratch.z - sinH * bx;
      rUv[o2] = RIGHT_TERRAIN_UV[j];
      rUv[o2 + 1] = vCoord;

      const mist = isSummit ? (dOut > 3.5 ? 0.12 : 0.04) : 0;
      rCol[o3] = cRA[0] + (cRB[0] - cRA[0]) * bt + mist;
      rCol[o3 + 1] = cRA[1] + (cRB[1] - cRA[1]) * bt + mist;
      rCol[o3 + 2] = cRA[2] + (cRB[2] - cRA[2]) * bt + mist * 1.12;
    }
  }

  lPosAttr.needsUpdate = true;
  lUvAttr.needsUpdate = true;
  lColAttr.needsUpdate = true;
  terrainLeft.computeVertexNormals();

  rPosAttr.needsUpdate = true;
  rUvAttr.needsUpdate = true;
  rColAttr.needsUpdate = true;
  terrainRight.computeVertexNormals();
}

function updateTrailRibbonGeometry(
  geo: THREE.BufferGeometry,
  slices: number,
  profile: readonly RibbonProfilePt[],
  scratch: RoadCurveSample,
  winMinS: number,
  winMaxS: number,
  uvMetersPerRepeat: number,
  applyBank = true,
): void {
  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = geo.getAttribute('normal') as THREE.BufferAttribute;
  const uvAttr = geo.getAttribute('uv') as THREE.BufferAttribute;
  const pos = posAttr.array as Float32Array;
  const norm = normAttr.array as Float32Array;
  const uvs = uvAttr.array as Float32Array;
  const k = profile.length;
  const spanS = winMaxS - winMinS;

  for (let i = 0; i <= slices; i++) {
    const worldS = winMinS + (i / slices) * spanS;
    activeMountainRoute.sampleAtWorldS(worldS, scratch);
    const cosH = Math.cos(scratch.heading);
    const sinH = Math.sin(scratch.heading);
    const bank = applyBank ? scratch.bank : 0;
    const cosB = Math.cos(bank);
    const sinB = Math.sin(bank);
    const vCoord = worldS / uvMetersPerRepeat;

    for (let j = 0; j < k; j++) {
      const pt = profile[j];
      const bx = pt.x * cosB - pt.y * sinB;
      const by = pt.x * sinB + pt.y * cosB;
      const o3 = (i * k + j) * 3;
      const o2 = (i * k + j) * 2;
      pos[o3] = scratch.x + cosH * bx;
      pos[o3 + 1] = scratch.y + by;
      pos[o3 + 2] = scratch.z - sinH * bx;

      uvs[o2] = pt.u;
      uvs[o2 + 1] = vCoord;

      const bnx = pt.nx * cosB - pt.ny * sinB;
      const bny = pt.nx * sinB + pt.ny * cosB;
      norm[o3] = cosH * bnx;
      norm[o3 + 1] = bny;
      norm[o3 + 2] = -sinH * bnx;
    }
  }
  posAttr.needsUpdate = true;
  normAttr.needsUpdate = true;
  uvAttr.needsUpdate = true;
}

function updateMountainRibbonSpan(
  geo: THREE.BufferGeometry,
  slices: number,
  profile: readonly RibbonProfilePt[],
  minWorldS: number,
  maxWorldS: number,
  scratch: RoadCurveSample,
): void {
  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = geo.getAttribute('normal') as THREE.BufferAttribute;
  const pos = posAttr.array as Float32Array;
  const norm = normAttr.array as Float32Array;
  const k = profile.length;
  const spanS = maxWorldS - minWorldS;

  for (let i = 0; i <= slices; i++) {
    const worldS = minWorldS + (i / slices) * spanS;
    activeMountainRoute.sampleAtWorldS(worldS, scratch);
    const cosH = Math.cos(scratch.heading);
    const sinH = Math.sin(scratch.heading);
    const cosB = Math.cos(scratch.bank);
    const sinB = Math.sin(scratch.bank);

    for (let j = 0; j < k; j++) {
      const pt = profile[j];
      const bx = pt.x * cosB - pt.y * sinB;
      const by = pt.x * sinB + pt.y * cosB;
      const o3 = (i * k + j) * 3;
      pos[o3] = scratch.x + cosH * bx;
      pos[o3 + 1] = scratch.y + by;
      pos[o3 + 2] = scratch.z - sinH * bx;

      const bnx = pt.nx * cosB - pt.ny * sinB;
      const bny = pt.nx * sinB + pt.ny * cosB;
      norm[o3] = cosH * bnx;
      norm[o3 + 1] = bny;
      norm[o3 + 2] = -sinH * bnx;
    }
  }
  posAttr.needsUpdate = true;
  normAttr.needsUpdate = true;
}

// ==================== TRAIL CROSS-SECTION PROFILES (+X Left Shoulder -> -X Right Shoulder) ====================
// Full 11.2 m co-planar banked road deck (8.4 m asphalt + 1.4 m flat dirt/gravel shoulders on both edges)
const TRAIL_ROAD_PROFILE: readonly RibbonProfilePt[] = [
  { x: MOUNTAIN_ROAD_EDGE_X, y: 0, u: 0, nx: 0, ny: 1 },
  { x: MOUNTAIN_ROAD_HALF_WIDTH, y: 0, u: 0.125, nx: 0, ny: 1 },
  { x: 0, y: 0, u: 0.5, nx: 0, ny: 1 },
  { x: -MOUNTAIN_ROAD_HALF_WIDTH, y: 0, u: 0.875, nx: 0, ny: 1 },
  { x: -MOUNTAIN_ROAD_EDGE_X, y: 0, u: 1, nx: 0, ny: 1 },
];

const ROAD_EDGE_LINE_STRIPS: readonly MarkingStripSpec[] = [
  { leftX: MOUNTAIN_ROAD_HALF_WIDTH - 0.1, rightX: MOUNTAIN_ROAD_HALF_WIDTH - 0.24 },
  { leftX: -(MOUNTAIN_ROAD_HALF_WIDTH - 0.24), rightX: -(MOUNTAIN_ROAD_HALF_WIDTH - 0.1) },
];

const ROAD_CENTER_DASH_STRIPS: readonly MarkingStripSpec[] = [
  { leftX: 0.085, rightX: -0.085 },
];

// Carved alpine granite Rock Tunnel vault profile (clears full ±5.6 m road + shoulders cleanly)
const ROCK_TUNNEL_PROFILE: readonly RibbonProfilePt[] = [
  { x: -6.1, y: -0.1, u: 0.0, nx: 1, ny: 0 },
  { x: -6.0, y: 3.1, u: 0.18, nx: 0.95, ny: -0.3 },
  { x: -4.7, y: 5.2, u: 0.34, nx: 0.62, ny: -0.78 },
  { x: -2.2, y: 6.1, u: 0.44, nx: 0.24, ny: -0.97 },
  { x: 0.0, y: 6.35, u: 0.5, nx: 0, ny: -1 },
  { x: 2.2, y: 6.1, u: 0.56, nx: -0.24, ny: -0.97 },
  { x: 4.7, y: 5.2, u: 0.66, nx: -0.62, ny: -0.78 },
  { x: 6.0, y: 3.1, u: 0.82, nx: -0.95, ny: -0.3 },
  { x: 6.1, y: -0.1, u: 1.0, nx: -1, ny: 0 },
];

const ROCK_TUNNEL_LIGHT_PROFILE: readonly RibbonProfilePt[] = [
  { x: -0.55, y: 6.06, u: 0, nx: 0, ny: -1 },
  { x: 0.55, y: 6.06, u: 1, nx: 0, ny: -1 },
];

/** Exact terrain slope height for world lateral offsetX (+X = steep cliff, -X = deep valley/abyss) at optional worldS & bank */
export function sampleMountainSlopeY(offsetX: number, worldS = 0, bankRad = 0): number {
  return sampleMountainSurfaceOffsetY(offsetX, worldS, bankRad, false);
}

// ==================== PANORAMA PEAKS & CLOUDS ====================
interface PeakSpec {
  angle: number;
  dist: number;
  radius: number;
  height: number;
  baseY: number;
  snowCap: boolean;
}

function buildDeterministicRng(seedInit: number): () => number {
  let s = seedInit >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildPanoramaPeaks(): PeakSpec[] {
  const rng = buildDeterministicRng(90210);
  const peaks: PeakSpec[] = [];
  for (let i = 0; i < 18; i++) {
    const angle = (i / 18) * Math.PI * 2 + (rng() - 0.5) * 0.14;
    peaks.push({
      angle,
      dist: 148 + rng() * 36,
      radius: 36 + rng() * 26,
      height: 36 + rng() * 30,
      baseY: -34,
      snowCap: false,
    });
  }
  for (let i = 0; i < 22; i++) {
    const angle = (i / 22) * Math.PI * 2 + (rng() - 0.5) * 0.12;
    peaks.push({
      angle,
      dist: 205 + rng() * 52,
      radius: 44 + rng() * 34,
      height: 68 + rng() * 58,
      baseY: -34,
      snowCap: true,
    });
  }
  return peaks;
}

function buildAlpinePeakGeometry(snowCap: boolean): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(1, 1, 7, 3, true);
  geo.translate(0, 0.5, 0);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (y > 0.05 && y < 0.96) {
      const ang = Math.atan2(z, x);
      const crag = 1 + Math.sin(ang * 3 + y * 5) * 0.12 + Math.cos(ang * 5 - y * 4) * 0.08;
      pos.setX(i, x * crag);
      pos.setZ(i, z * crag);
    }
    if (snowCap) {
      if (y > 0.68) tmp.set('#f4f9ff');
      else if (y > 0.42) tmp.set('#6d7c8e');
      else tmp.set('#386144');
    } else {
      if (y > 0.58) tmp.set('#4c7552');
      else tmp.set('#2e583b');
    }
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

interface CloudSeed {
  angle: number;
  dist: number;
  y: number;
  sx: number;
  sy: number;
  sz: number;
  driftSpeed: number;
}

function buildCloudSeeds(count: number): CloudSeed[] {
  const rng = buildDeterministicRng(777333);
  const out: CloudSeed[] = [];
  for (let i = 0; i < count; i++) {
    const clusterAngle = ((i % 14) / 14) * Math.PI * 2 + (rng() - 0.5) * 0.18;
    out.push({
      angle: clusterAngle + (rng() - 0.5) * 0.08,
      dist: 175 + rng() * 88,
      y: 54 + rng() * 52,
      sx: 12 + rng() * 18,
      sy: 3.4 + rng() * 4.4,
      sz: 8 + rng() * 12,
      driftSpeed: 0.002 + rng() * 0.0025,
    });
  }
  return out;
}

interface MoteSeed {
  x: number;
  y: number;
  z: number;
  phase: number;
  speed: number;
  scale: number;
}

function buildMoteSeeds(count: number): MoteSeed[] {
  const rng = buildDeterministicRng(551122);
  const out: MoteSeed[] = [];
  for (let i = 0; i < count; i++) {
    out.push({
      x: (rng() - 0.5) * 16,
      y: 0.5 + rng() * 5.2,
      z: (rng() - 0.5) * 28,
      phase: rng() * Math.PI * 2,
      speed: 0.5 + rng() * 0.8,
      scale: 0.028 + rng() * 0.032,
    });
  }
  return out;
}

const _dummy = new THREE.Object3D();
const _zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);

export const MountainTrailVenue = memo(function MountainTrailVenue({
  weatherMode,
  nightMode,
  timeOfDay = 'noon',
  active,
}: MountainTrailVenueProps) {
  const isWet = weatherMode === 'rain';
  const isSunset = timeOfDay === 'sunset' && !nightMode;
  const roadTex = useMemo(() => cachedMountainTex('mt3_road', buildTrailRoadTexture), []);
  const centerDashTex = useMemo(() => cachedMountainTex('mt3_center_dash', buildCenterDashTexture), []);
  const roadRoughTex = useMemo(() => cachedMountainTex('mt3_road_rough', buildTrailRoadRoughnessTexture), []);
  const roadBumpTex = useMemo(() => cachedMountainTex('mt3_road_bump', buildTrailRoadBumpTexture), []);
  const terrainTex = useMemo(() => cachedMountainTex('mt2_terrain', buildAlpineTerrainTexture), []);
  const spruceBarkTex = useMemo(() => cachedMountainTex('mt2_spruce_bark', buildSpruceBarkTexture), []);
  const pineNeedleTex = useMemo(() => cachedMountainTex('mt2_pine_needle', buildPineFoliageTexture), []);
  const rockTunnelTex = useMemo(() => cachedMountainTex('mt2_rock_tunnel', buildRockTunnelTexture), []);
  const checkeredTex = useMemo(() => cachedMountainTex('mt2_checkered', buildCheckeredFlagTexture), []);
  const parkingTex = useMemo(() => cachedMountainTex('mt2_plaza', buildParkingPlazaTexture), []);
  const skyTex = useMemo(() => cachedMountainTex('mt2_sky', buildSunnySkyDomeTexture), []);
  const sunsetSkyTex = useMemo(() => cachedMountainTex('mt2_sky_sunset', buildSunsetSkyDomeTexture), []);
  const chevronTex = useMemo(() => cachedMountainTex('mt2_chevron', buildAlpineChevronTexture), []);
  const startGateTex = useMemo(
    () =>
      cachedMountainTex('mt2_gate_start', () =>
        buildGateBannerTexture('START · BAŞLANGIÇ', 'DAĞ ETABI · 6.4 KM ZİRVE TIRMANIŞI · 920 m', '#1d5636', false),
      ),
    [],
  );
  const finishGateTex = useMemo(
    () =>
      cachedMountainTex('mt2_gate_finish', () =>
        buildGateBannerTexture('ZİRVE / FINISH', 'RAKIM 1.960 m · SEYİR VE PARK ALANI', '#17385c', true),
      ),
    [],
  );

  const panoramaRef = useRef<THREE.Group>(null);
  const spruceTrunksRef = useRef<THREE.InstancedMesh>(null);
  const spruceCrownsRef = useRef<THREE.InstancedMesh>(null);
  const bouldersRef = useRef<THREE.InstancedMesh>(null);
  const bushesRef = useRef<THREE.InstancedMesh>(null);
  const railBeamsRef = useRef<THREE.InstancedMesh>(null);
  const railPostsRef = useRef<THREE.InstancedMesh>(null);
  const cloudsRef = useRef<THREE.InstancedMesh>(null);
  const motesRef = useRef<THREE.InstancedMesh>(null);

  const chevronsRef = useRef<(THREE.Group | null)[]>([]);
  const startGateRef = useRef<THREE.Group>(null);
  const finishGateRef = useRef<THREE.Group>(null);
  const rockTunnelGroupRef = useRef<THREE.Group>(null);
  const tunnelEntRef = useRef<THREE.Group>(null);
  const tunnelExitRef = useRef<THREE.Group>(null);

  const scratchRef = useRef<RoadCurveSample>({
    x: 0,
    y: 0,
    z: 0,
    heading: 0,
    curvature: 0,
    bank: 0,
    grade: 0,
  });

  const panoramaPeaks = useMemo(() => buildPanoramaPeaks(), []);
  const cloudSeeds = useMemo(() => buildCloudSeeds(CLOUD_COUNT), []);
  const moteSeeds = useMemo(() => buildMoteSeeds(MOTES_COUNT), []);

  const curvedGeos = useMemo(() => {
    const road = createTrailRibbonGeometry(TRAIL_SLICE_COUNT, TRAIL_ROAD_PROFILE, 2.5);
    const roadEdgeLines = createRoadMarkingsGeometry(TRAIL_SLICE_COUNT, ROAD_EDGE_LINE_STRIPS);
    const roadCenterDash = createRoadMarkingsGeometry(TRAIL_SLICE_COUNT, ROAD_CENTER_DASH_STRIPS);
    const { terrainLeft, terrainRight } = createSplitTerrainGeometries(TRAIL_SLICE_COUNT);
    const rockTunnelVault = createTrailRibbonGeometry(TUNNEL_RIBBON_SLICES, ROCK_TUNNEL_PROFILE, 6);
    const rockTunnelLight = createTrailRibbonGeometry(
      TUNNEL_RIBBON_SLICES,
      ROCK_TUNNEL_LIGHT_PROFILE,
      12,
    );

    const s: RoadCurveSample = { x: 0, y: 0, z: 0, heading: 0, curvature: 0, bank: 0, grade: 0 };
    updateTrailRibbonGeometry(road, TRAIL_SLICE_COUNT, TRAIL_ROAD_PROFILE, s, INIT_MIN_S, INIT_MAX_S, 2.5, true);
    updateRoadMarkingsGeometry(roadEdgeLines, TRAIL_SLICE_COUNT, ROAD_EDGE_LINE_STRIPS, s, INIT_MIN_S, INIT_MAX_S, 4);
    updateRoadMarkingsGeometry(roadCenterDash, TRAIL_SLICE_COUNT, ROAD_CENTER_DASH_STRIPS, s, INIT_MIN_S, INIT_MAX_S, 6);
    updateSplitTerrainGeometries(terrainLeft, terrainRight, TRAIL_SLICE_COUNT, INIT_MIN_S, INIT_MAX_S, s, 6);

    return { road, roadEdgeLines, roadCenterDash, terrainLeft, terrainRight, rockTunnelVault, rockTunnelLight };
  }, []);

  const assets = useMemo(() => {
    const spruceTrunkGeo = new THREE.CylinderGeometry(0.14, 0.3, 2.7, 7);
    spruceTrunkGeo.translate(0, 1.35, 0);
    const spruceCrownGeo = buildRealisticSpruceCrownGeometry();
    const bushGeo = buildOrganicBushGeometry();
    const boulderGeo = new THREE.DodecahedronGeometry(0.95, 1);

    // Sharp-curve outside galvanized steel W-beam guardrail segment & post
    const railBeamGeo = new THREE.BoxGeometry(0.14, 0.28, SHARP_RAIL_STEP_M + 0.16);
    railBeamGeo.translate(0, 0.66, 0);
    const railPostGeo = new THREE.BoxGeometry(0.11, 0.86, 0.11);
    railPostGeo.translate(0, 0.43, 0);

    const cloudGeo = new THREE.SphereGeometry(1, 10, 8);
    const moteGeo = new THREE.OctahedronGeometry(1, 0);
    const snowPeakGeo = buildAlpinePeakGeometry(true);
    const foothillPeakGeo = buildAlpinePeakGeometry(false);
    const chevronPostGeo = new THREE.CylinderGeometry(0.04, 0.045, 1.25, 6);
    const chevronBoardGeo = new THREE.PlaneGeometry(0.86, 0.86);

    const spruceTrunkMat = new THREE.MeshStandardMaterial({
      map: spruceBarkTex ?? undefined,
      color: '#ffffff',
      roughness: 0.96,
      metalness: 0.01,
    });
    const spruceCrownMat = new THREE.MeshStandardMaterial({
      map: pineNeedleTex ?? undefined,
      vertexColors: true,
      color: '#ffffff',
      roughness: 0.94,
      metalness: 0.01,
    });
    const bushMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      color: '#ffffff',
      roughness: 0.95,
      metalness: 0.01,
      flatShading: true,
    });
    const boulderMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.96,
      metalness: 0.03,
      flatShading: true,
    });
    const guardrailMat = new THREE.MeshStandardMaterial({
      color: '#aeb6c2',
      roughness: 0.44,
      metalness: 0.68,
    });
    const darkSteelMat = new THREE.MeshStandardMaterial({
      color: '#343b46',
      roughness: 0.52,
      metalness: 0.62,
    });
    const stonePillarMat = new THREE.MeshStandardMaterial({
      color: '#6e6d68',
      roughness: 0.9,
      metalness: 0.06,
    });
    const rockTunnelMat = new THREE.MeshStandardMaterial({
      map: rockTunnelTex ?? undefined,
      color: '#6c6a66',
      roughness: 0.94,
      metalness: 0.06,
      side: THREE.DoubleSide,
    });
    const tunnelGlowMat = new THREE.MeshStandardMaterial({
      color: '#ffe8bc',
      emissive: '#ffb84d',
      emissiveIntensity: 2.6,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    const cloudMat = new THREE.MeshStandardMaterial({
      color: '#fffdf8',
      emissive: '#f5efe2',
      emissiveIntensity: 0.35,
      roughness: 0.95,
      metalness: 0,
      transparent: true,
      opacity: 0.9,
      fog: false,
    });
    const moteMat = new THREE.MeshBasicMaterial({
      color: '#fff4c8',
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const peakMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.02,
      flatShading: true,
      fog: true,
    });
    const chevronMat = new THREE.MeshStandardMaterial({
      map: chevronTex ?? undefined,
      roughness: 0.35,
      metalness: 0.08,
      side: THREE.DoubleSide,
    });
    const checkeredMat = new THREE.MeshStandardMaterial({
      map: checkeredTex ?? undefined,
      roughness: 0.45,
      metalness: 0.06,
      side: THREE.DoubleSide,
    });
    const plazaMat = new THREE.MeshStandardMaterial({
      map: parkingTex ?? undefined,
      roughness: 0.86,
      metalness: 0.05,
    });

    return {
      spruceTrunkGeo,
      spruceCrownGeo,
      bushGeo,
      boulderGeo,
      railBeamGeo,
      railPostGeo,
      cloudGeo,
      moteGeo,
      snowPeakGeo,
      foothillPeakGeo,
      chevronPostGeo,
      chevronBoardGeo,
      spruceTrunkMat,
      spruceCrownMat,
      bushMat,
      boulderMat,
      guardrailMat,
      darkSteelMat,
      stonePillarMat,
      rockTunnelMat,
      tunnelGlowMat,
      cloudMat,
      moteMat,
      peakMat,
      chevronMat,
      checkeredMat,
      plazaMat,
    };
  }, [spruceBarkTex, pineNeedleTex, rockTunnelTex, chevronTex, checkeredTex, parkingTex]);

  // Seed natural muted conifer, olive, earth & weathered granite palettes (zero artificial neon!)
  useEffect(() => {
    const spruceColors = [
      new THREE.Color('#5a6f54'),
      new THREE.Color('#475c45'),
      new THREE.Color('#667456'),
      new THREE.Color('#3c4e3c'),
    ];
    if (spruceCrownsRef.current) {
      for (let i = 0; i < MAX_VISIBLE_SPRUCE; i++) {
        spruceCrownsRef.current.setColorAt(i, spruceColors[i % spruceColors.length]);
      }
      if (spruceCrownsRef.current.instanceColor) {
        spruceCrownsRef.current.instanceColor.needsUpdate = true;
      }
    }

    const bushColors = [
      new THREE.Color('#3b4c32'),
      new THREE.Color('#4d5935'),
      new THREE.Color('#5d5e39'),
      new THREE.Color('#3d4935'),
    ];
    if (bushesRef.current) {
      for (let i = 0; i < MAX_VISIBLE_BUSHES; i++) {
        bushesRef.current.setColorAt(i, bushColors[i % bushColors.length]);
      }
      if (bushesRef.current.instanceColor) {
        bushesRef.current.instanceColor.needsUpdate = true;
      }
    }

    const rockColors = [
      new THREE.Color('#696b67'),
      new THREE.Color('#78756c'),
      new THREE.Color('#585b56'),
      new THREE.Color('#635e58'),
    ];
    if (bouldersRef.current) {
      for (let i = 0; i < MAX_VISIBLE_BOULDERS; i++) {
        bouldersRef.current.setColorAt(i, rockColors[i % rockColors.length]);
      }
      if (bouldersRef.current.instanceColor) {
        bouldersRef.current.instanceColor.needsUpdate = true;
      }
    }
  }, []);

  useEffect(() => {
    return () => {
      curvedGeos.road.dispose();
      curvedGeos.roadEdgeLines.dispose();
      curvedGeos.roadCenterDash.dispose();
      curvedGeos.terrainLeft.dispose();
      curvedGeos.terrainRight.dispose();
      curvedGeos.rockTunnelVault.dispose();
      curvedGeos.rockTunnelLight.dispose();
      assets.spruceTrunkGeo.dispose();
      assets.spruceCrownGeo.dispose();
      assets.bushGeo.dispose();
      assets.boulderGeo.dispose();
      assets.railBeamGeo.dispose();
      assets.railPostGeo.dispose();
      assets.cloudGeo.dispose();
      assets.moteGeo.dispose();
      assets.snowPeakGeo.dispose();
      assets.foothillPeakGeo.dispose();
      assets.chevronPostGeo.dispose();
      assets.chevronBoardGeo.dispose();
      assets.spruceTrunkMat.dispose();
      assets.spruceCrownMat.dispose();
      assets.bushMat.dispose();
      assets.boulderMat.dispose();
      assets.guardrailMat.dispose();
      assets.darkSteelMat.dispose();
      assets.stonePillarMat.dispose();
      assets.rockTunnelMat.dispose();
      assets.tunnelGlowMat.dispose();
      assets.cloudMat.dispose();
      assets.moteMat.dispose();
      assets.peakMat.dispose();
      assets.chevronMat.dispose();
      assets.checkeredMat.dispose();
      assets.plazaMat.dispose();
    };
  }, [curvedGeos, assets]);

  const lastRibbonSRef = useRef<number>(Number.NaN);
  const lastRibbonFacingRef = useRef<boolean>(true);
  const lastMtResetNonceRef = useRef<number>(-1);
  const lastCloudUpdateRef = useRef<number>(-1);

  useFrame((state, delta) => {
    if (!active) return;
    const dt = Math.min(delta, 0.05);
    const carS = liveDriveMotion.routeProgressMeters;
    const resetNonce = useConfiguratorStore.getState().highwayResetNonce;
    const s = scratchRef.current;

    // Orient visible 330 m world-space window toward actual car heading (so 180° U-turns still see 220 m ahead!)
    activeMountainRoute.sampleAtWorldS(carS, s);
    const facingForward =
      Math.sin(liveDriveMotion.heading) * Math.sin(s.heading) +
        Math.cos(liveDriveMotion.heading) * Math.cos(s.heading) >=
      0;
    const winMinS = Math.max(-100, carS - (facingForward ? 110 : 220));
    const winMaxS = Math.min(MOUNTAIN_FINISH_S + 100, carS + (facingForward ? 220 : 110));

    // Skip redundant 104-slice vertex/normal/GPU-buffer & 550+ instanced prop uploads until car moves >= 6.0 m!
    const ribbonDirty =
      !Number.isFinite(lastRibbonSRef.current) ||
      resetNonce !== lastMtResetNonceRef.current ||
      Math.abs(carS - lastRibbonSRef.current) >= 6.0 ||
      facingForward !== lastRibbonFacingRef.current;
    if (ribbonDirty) {
      lastRibbonSRef.current = carS;
      lastRibbonFacingRef.current = facingForward;
      lastMtResetNonceRef.current = resetNonce;

      // 1. Update road, lifted +0.022 m lane markings & split Left/Right terrains in lockstep (identical ds & Frenet+Bank!)
      updateTrailRibbonGeometry(
        curvedGeos.road,
        TRAIL_SLICE_COUNT,
        TRAIL_ROAD_PROFILE,
        s,
        winMinS,
        winMaxS,
        2.5,
        true,
      );
      updateRoadMarkingsGeometry(
        curvedGeos.roadEdgeLines,
        TRAIL_SLICE_COUNT,
        ROAD_EDGE_LINE_STRIPS,
        s,
        winMinS,
        winMaxS,
        4,
      );
      updateRoadMarkingsGeometry(
        curvedGeos.roadCenterDash,
        TRAIL_SLICE_COUNT,
        ROAD_CENTER_DASH_STRIPS,
        s,
        winMinS,
        winMaxS,
        6,
      );
      updateSplitTerrainGeometries(
        curvedGeos.terrainLeft,
        curvedGeos.terrainRight,
        TRAIL_SLICE_COUNT,
        winMinS,
        winMaxS,
        s,
        6,
      );

      // 4. Stream unique non-repeating Pine / Spruce trees at their fixed 3D WORLD coordinates
      const sTrunks = spruceTrunksRef.current;
      const sCrowns = spruceCrownsRef.current;
      if (sTrunks && sCrowns) {
        const trees = activeMountainRoute.trees;
        let sCount = 0;
        const startIdx = lowerBoundByS(trees, winMinS);
        for (let i = startIdx; i < trees.length && sCount < MAX_VISIBLE_SPRUCE; i++) {
          const tr = trees[i];
          if (tr.s > winMaxS) break;
          activeMountainRoute.sampleAtWorldS(tr.s, s);
          const cosH = Math.cos(s.heading);
          const sinH = Math.sin(s.heading);
          const slopeY = sampleMountainSlopeY(tr.xOffset, tr.s, s.bank) - 0.42;
          _dummy.position.set(s.x + cosH * tr.xOffset, s.y + slopeY, s.z - sinH * tr.xOffset);
          _dummy.rotation.set(tr.tiltX, tr.rotY, tr.tiltZ);
          _dummy.scale.setScalar(tr.scale);
          _dummy.updateMatrix();
          sTrunks.setMatrixAt(sCount, _dummy.matrix);
          sCrowns.setMatrixAt(sCount, _dummy.matrix);
          sCount++;
        }
        for (let i = sCount; i < MAX_VISIBLE_SPRUCE; i++) {
          sTrunks.setMatrixAt(i, _zeroMatrix);
          sCrowns.setMatrixAt(i, _zeroMatrix);
        }
        sTrunks.instanceMatrix.needsUpdate = true;
        sCrowns.instanceMatrix.needsUpdate = true;
      }

      // 5. Stream unique granite boulders & rocky outcrops at fixed 3D WORLD coordinates
      const boulderMesh = bouldersRef.current;
      if (boulderMesh) {
        const boulders = activeMountainRoute.boulders;
        let count = 0;
        const startIdx = lowerBoundByS(boulders, winMinS);
        for (let i = startIdx; i < boulders.length && count < MAX_VISIBLE_BOULDERS; i++) {
          const b = boulders[i];
          if (b.s > winMaxS) break;
          activeMountainRoute.sampleAtWorldS(b.s, s);
          const cosH = Math.cos(s.heading);
          const sinH = Math.sin(s.heading);
          const slopeY = sampleMountainSlopeY(b.xOffset, b.s, s.bank) + b.sy * 0.22;
          _dummy.position.set(s.x + cosH * b.xOffset, s.y + slopeY, s.z - sinH * b.xOffset);
          _dummy.rotation.set(b.rotY * 0.35, b.rotY, b.rotY * 0.2);
          _dummy.scale.set(b.sx, b.sy, b.sz);
          _dummy.updateMatrix();
          boulderMesh.setMatrixAt(count++, _dummy.matrix);
        }
        for (let i = count; i < MAX_VISIBLE_BOULDERS; i++) {
          boulderMesh.setMatrixAt(i, _zeroMatrix);
        }
        boulderMesh.instanceMatrix.needsUpdate = true;
      }

      // 6. Stream organic Alpine Bushes / Çalılar at fixed 3D WORLD coordinates
      const bushMesh = bushesRef.current;
      if (bushMesh) {
        const bushes = activeMountainRoute.bushes;
        let count = 0;
        const startIdx = lowerBoundByS(bushes, winMinS);
        for (let i = startIdx; i < bushes.length && count < MAX_VISIBLE_BUSHES; i++) {
          const bu = bushes[i];
          if (bu.s > winMaxS) break;
          activeMountainRoute.sampleAtWorldS(bu.s, s);
          const cosH = Math.cos(s.heading);
          const sinH = Math.sin(s.heading);
          const slopeY = sampleMountainSlopeY(bu.xOffset, bu.s, s.bank) - 0.14;
          _dummy.position.set(s.x + cosH * bu.xOffset, s.y + slopeY, s.z - sinH * bu.xOffset);
          _dummy.rotation.set(0, bu.rotY, 0);
          _dummy.scale.set(bu.scaleX, bu.scaleY, bu.scaleZ);
          _dummy.updateMatrix();
          bushMesh.setMatrixAt(count++, _dummy.matrix);
        }
        for (let i = count; i < MAX_VISIBLE_BUSHES; i++) {
          bushMesh.setMatrixAt(i, _zeroMatrix);
        }
        bushMesh.instanceMatrix.needsUpdate = true;
      }

      // 7. Carved 3D Rock Passage / Mountain Tunnel (1,680 m .. 1,860 m in Kayalık Geçit)
      if (rockTunnelGroupRef.current) {
        const tunVisible = MOUNTAIN_TUNNEL_END_S > winMinS && MOUNTAIN_TUNNEL_START_S < winMaxS;
        rockTunnelGroupRef.current.visible = tunVisible;
        if (tunVisible) {
          const cLo = Math.max(winMinS, MOUNTAIN_TUNNEL_START_S);
          const cHi = Math.min(winMaxS, MOUNTAIN_TUNNEL_END_S);
          if (cHi - cLo > 4) {
            updateMountainRibbonSpan(
              curvedGeos.rockTunnelVault,
              TUNNEL_RIBBON_SLICES,
              ROCK_TUNNEL_PROFILE,
              cLo,
              cHi,
              s,
            );
            updateMountainRibbonSpan(
              curvedGeos.rockTunnelLight,
              TUNNEL_RIBBON_SLICES,
              ROCK_TUNNEL_LIGHT_PROFILE,
              cLo,
              cHi,
              s,
            );
          }
          if (tunnelEntRef.current) {
            const showEnt = MOUNTAIN_TUNNEL_START_S >= winMinS && MOUNTAIN_TUNNEL_START_S <= winMaxS;
            tunnelEntRef.current.visible = showEnt;
            if (showEnt) {
              activeMountainRoute.sampleAtWorldS(MOUNTAIN_TUNNEL_START_S, s);
              tunnelEntRef.current.position.set(s.x, s.y, s.z);
              tunnelEntRef.current.rotation.order = 'YXZ';
              tunnelEntRef.current.rotation.set(0, s.heading, s.bank);
            }
          }
          if (tunnelExitRef.current) {
            const showExit = MOUNTAIN_TUNNEL_END_S >= winMinS && MOUNTAIN_TUNNEL_END_S <= winMaxS;
            tunnelExitRef.current.visible = showExit;
            if (showExit) {
              activeMountainRoute.sampleAtWorldS(MOUNTAIN_TUNNEL_END_S, s);
              tunnelExitRef.current.position.set(s.x, s.y, s.z);
              tunnelExitRef.current.rotation.order = 'YXZ';
              tunnelExitRef.current.rotation.set(0, s.heading, s.bank);
            }
          }
        }
      }

      // 8. Concrete 3D Start Gate (KM 0.0) & Prominent 3D ZİRVE / FINISH Arch + Plaza (finishS = 6,400 m)
      const startGate = startGateRef.current;
      if (startGate) {
        if (6 < winMinS + 2 || 6 > winMaxS - 2) {
          startGate.visible = false;
        } else {
          startGate.visible = true;
          activeMountainRoute.sampleAtWorldS(6, s);
          startGate.position.set(s.x, s.y, s.z);
          startGate.rotation.order = 'YXZ';
          startGate.rotation.set(0, s.heading, s.bank);
        }
      }
      const finishGate = finishGateRef.current;
      if (finishGate) {
        if (MOUNTAIN_FINISH_S < winMinS + 2 || MOUNTAIN_FINISH_S > winMaxS - 2) {
          finishGate.visible = false;
        } else {
          finishGate.visible = true;
          activeMountainRoute.sampleAtWorldS(MOUNTAIN_FINISH_S, s);
          finishGate.position.set(s.x, s.y, s.z);
          finishGate.rotation.order = 'YXZ';
          finishGate.rotation.set(0, s.heading, s.bank);
        }
      }

      // 9. Guardrails ONLY on the OUTSIDE edge of truly sharp curves (fixed 3D world grid!)
      const beamMesh = railBeamsRef.current;
      const postMesh = railPostsRef.current;
      if (beamMesh && postMesh) {
        let railCount = 0;
        const startRailS = Math.max(14, Math.floor(winMinS / SHARP_RAIL_STEP_M) * SHARP_RAIL_STEP_M);
        const endRailS = Math.min(MOUNTAIN_FINISH_S - 20, winMaxS - 4);
        for (
          let targetWorldS = startRailS;
          targetWorldS <= endRailS && railCount < MAX_SHARP_RAIL_SLOTS;
          targetWorldS += SHARP_RAIL_STEP_M
        ) {
          if (
            targetWorldS >= MOUNTAIN_TUNNEL_START_S - 6 &&
            targetWorldS <= MOUNTAIN_TUNNEL_END_S + 6
          ) {
            continue;
          }
          activeMountainRoute.sampleAtWorldS(targetWorldS, s);
          if (!isSharpMountainCurve(s.curvature)) continue;

          const outsideSign = getOutsideCurveSide(s.curvature);
          const railX = outsideSign * (MOUNTAIN_ROAD_EDGE_X + 0.06);
          const cosH = Math.cos(s.heading);
          const sinH = Math.sin(s.heading);
          const cosB = Math.cos(s.bank);
          const sinB = Math.sin(s.bank);
          _dummy.position.set(
            s.x + cosH * railX * cosB,
            s.y + railX * sinB - 0.04,
            s.z - sinH * railX * cosB,
          );
          _dummy.rotation.order = 'YXZ';
          _dummy.rotation.set(-s.grade, s.heading, s.bank);
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          beamMesh.setMatrixAt(railCount, _dummy.matrix);
          postMesh.setMatrixAt(railCount, _dummy.matrix);
          railCount++;
        }
        for (let i = railCount; i < MAX_SHARP_RAIL_SLOTS; i++) {
          beamMesh.setMatrixAt(i, _zeroMatrix);
          postMesh.setMatrixAt(i, _zeroMatrix);
        }
        beamMesh.instanceMatrix.needsUpdate = true;
        postMesh.instanceMatrix.needsUpdate = true;
      }

      // 10. Sharp-Curve Chevron Arrows ONLY on the OUTSIDE of sharp curves (fixed 3D world grid!)
      const startChevS = Math.max(20, Math.floor(winMinS / CHEVRON_SPACING) * CHEVRON_SPACING);
      let chevUsed = 0;
      for (
        let targetWorldS = startChevS;
        targetWorldS <= Math.min(MOUNTAIN_FINISH_S - 24, winMaxS - 8) && chevUsed < CHEVRON_SLOTS;
        targetWorldS += CHEVRON_SPACING
      ) {
        if (
          targetWorldS >= MOUNTAIN_TUNNEL_START_S - 8 &&
          targetWorldS <= MOUNTAIN_TUNNEL_END_S + 8
        ) {
          continue;
        }
        activeMountainRoute.sampleAtWorldS(targetWorldS, s);
        if (!isSharpMountainCurve(s.curvature)) continue;
        const ch = chevronsRef.current[chevUsed++];
        if (!ch) continue;
        ch.visible = true;
        const isLeftTurn = s.curvature > 0;
        const outsideSign = getOutsideCurveSide(s.curvature);
        const sideX = outsideSign * (MOUNTAIN_ROAD_EDGE_X + 0.52);
        const cosH = Math.cos(s.heading);
        const sinH = Math.sin(s.heading);
        const cosB = Math.cos(s.bank);
        const sinB = Math.sin(s.bank);
        ch.position.set(
          s.x + cosH * sideX * cosB,
          s.y + sideX * sinB + 0.04,
          s.z - sinH * sideX * cosB,
        );
        ch.rotation.order = 'YXZ';
        ch.rotation.set(0, s.heading + (isLeftTurn ? 0.2 : -0.2), 0);
        ch.scale.set(isLeftTurn ? 1 : -1, 1, 1);
      }
      for (let i = chevUsed; i < CHEVRON_SLOTS; i++) {
        const ch = chevronsRef.current[i];
        if (ch) ch.visible = false;
      }
    }

    // 2. Keep 360° snow-capped alpine panorama anchored at true vehicle world eye height (preserves uphill horizon cue!)
    if (panoramaRef.current) {
      panoramaRef.current.rotation.y = 0;
      panoramaRef.current.position.set(
        liveDriveMotion.x,
        liveDriveMotion.y,
        liveDriveMotion.z,
      );
    }

    // 3. Drift sunny/misty alpine clouds lazily across the horizon (throttled to 10 Hz — zero 60 FPS matrix churn!)
    const t = state.clock.elapsedTime;
    const cloudMesh = cloudsRef.current;
    if (cloudMesh && (lastCloudUpdateRef.current < 0 || t - lastCloudUpdateRef.current >= 0.1)) {
      lastCloudUpdateRef.current = t;
      for (let i = 0; i < CLOUD_COUNT; i++) {
        const c = cloudSeeds[i];
        const a = c.angle + t * c.driftSpeed;
        _dummy.position.set(Math.sin(a) * c.dist, c.y, Math.cos(a) * c.dist);
        _dummy.rotation.set(0, a, 0);
        _dummy.scale.set(c.sx, c.sy, c.sz);
        _dummy.updateMatrix();
        cloudMesh.setMatrixAt(i, _dummy.matrix);
      }
      cloudMesh.instanceMatrix.needsUpdate = true;
    }

    // 11. Floating sunlit alpine dust / summit mist motes wrapped cleanly around vehicle world pos
    const motesMesh = motesRef.current;
    if (motesMesh) {
      const showMotes = weatherMode === 'clear' && !nightMode;
      motesMesh.visible = showMotes;
      if (showMotes) {
        const cx = liveDriveMotion.x;
        const cy = liveDriveMotion.y;
        const cz = liveDriveMotion.z;
        for (let i = 0; i < MOTES_COUNT; i++) {
          const m = moteSeeds[i];
          m.z -= 0.45 * dt;
          const relX = ((((m.x - cx) % 24) + 36) % 24) - 12;
          const relZ = ((((m.z - cz) % 28) + 42) % 28) - 14;
          const mx = cx + relX + Math.sin(t * m.speed + m.phase) * 0.55;
          const my = cy + m.y + Math.cos(t * m.speed * 0.8 + m.phase) * 0.25;
          const mz = cz + relZ;
          _dummy.position.set(mx, my, mz);
          _dummy.rotation.set(t + m.phase, t * 0.7, 0);
          _dummy.scale.setScalar(m.scale);
          _dummy.updateMatrix();
          motesMesh.setMatrixAt(i, _dummy.matrix);
        }
        motesMesh.instanceMatrix.needsUpdate = true;
      }
    }
  }, -3);

  return (
    <group name="venue_mountain_trail" visible={active}>
      {/* Rotating 360° Alpine Sky Dome, Sun, Fluffy Clouds & Snow-Capped Peaks */}
      <group ref={panoramaRef}>
        <mesh>
          <sphereGeometry args={[320, 32, 20]} />
          <meshBasicMaterial
            map={(isSunset ? sunsetSkyTex : skyTex) ?? undefined}
            color={
              nightMode
                ? '#162442'
                : isSunset
                  ? weatherMode === 'clear'
                    ? '#ffffff'
                    : '#b59084'
                  : weatherMode === 'fog'
                    ? '#9eb0c0'
                    : weatherMode === 'clear'
                      ? '#ffffff'
                      : '#b2c2d2'
            }
            side={THREE.BackSide}
            fog={false}
          />
        </mesh>

        {!nightMode && weatherMode === 'clear' && (
          <group position={isSunset ? [-165, 36, 225] : [-125, 118, 225]}>
            <mesh>
              <sphereGeometry args={[isSunset ? 15 : 12.5, 18, 14]} />
              <meshBasicMaterial color={isSunset ? '#ffb668' : '#fff8de'} fog={false} toneMapped={false} />
            </mesh>
            <mesh>
              <sphereGeometry args={[isSunset ? 28 : 22, 18, 14]} />
              <meshBasicMaterial
                color={isSunset ? '#ff8b42' : '#ffe4a4'}
                transparent
                opacity={isSunset ? 0.34 : 0.28}
                depthWrite={false}
                fog={false}
              />
            </mesh>
          </group>
        )}

        <instancedMesh
          ref={cloudsRef}
          args={[assets.cloudGeo, assets.cloudMat, CLOUD_COUNT]}
          frustumCulled={false}
        />

        {panoramaPeaks.map((pk, idx) => (
          <mesh
            key={`peak-${idx}`}
            geometry={pk.snowCap ? assets.snowPeakGeo : assets.foothillPeakGeo}
            material={assets.peakMat}
            position={[Math.sin(pk.angle) * pk.dist, pk.baseY, Math.cos(pk.angle) * pk.dist]}
            scale={[pk.radius, pk.height, pk.radius]}
            rotation={[0, pk.angle, 0]}
          />
        ))}
      </group>

      {/* Curved Winding 6.4 km Mountain Pass Asphalt & Co-Planar 1.4 m Shoulders (polygonOffset pushes deck behind markings) */}
      <mesh geometry={curvedGeos.road} receiveShadow frustumCulled={false}>
        <meshStandardMaterial
          map={roadTex ?? undefined}
          roughnessMap={roadRoughTex ?? undefined}
          bumpMap={roadBumpTex ?? undefined}
          bumpScale={0.032}
          color={isWet ? '#9aa3ae' : '#ffffff'}
          roughness={isWet ? 0.18 : 0.86}
          metalness={isWet ? 0.28 : 0.04}
          envMapIntensity={isWet ? 1.75 : 0.9}
          side={THREE.FrontSide}
          polygonOffset={true}
          polygonOffsetFactor={1}
          polygonOffsetUnits={1}
        />
      </mesh>

      {/* Lifted 3D Road Markings (+0.022 m along local banked surface normal -> ZERO z-fighting!) */}
      <mesh geometry={curvedGeos.roadEdgeLines} receiveShadow frustumCulled={false}>
        <meshStandardMaterial
          color="#e4e7df"
          roughness={0.72}
          metalness={0.02}
          side={THREE.FrontSide}
        />
      </mesh>
      <mesh geometry={curvedGeos.roadCenterDash} receiveShadow frustumCulled={false}>
        <meshStandardMaterial
          map={centerDashTex ?? undefined}
          color="#ffffff"
          alphaTest={0.45}
          roughness={0.68}
          metalness={0.02}
          side={THREE.FrontSide}
        />
      </mesh>

      {/* Split Independent Left (+X Cliff) & Right (-X Valley) Terrain Strips — ZERO triangles under asphalt/shoulders! */}
      <mesh geometry={curvedGeos.terrainLeft} receiveShadow frustumCulled={false}>
        <meshStandardMaterial
          map={terrainTex ?? undefined}
          vertexColors
          color={weatherMode === 'snow' ? '#e4ecf2' : '#ffffff'}
          roughness={0.95}
          metalness={0.01}
          side={THREE.FrontSide}
        />
      </mesh>
      <mesh geometry={curvedGeos.terrainRight} receiveShadow frustumCulled={false}>
        <meshStandardMaterial
          map={terrainTex ?? undefined}
          vertexColors
          color={weatherMode === 'snow' ? '#e4ecf2' : '#ffffff'}
          roughness={0.95}
          metalness={0.01}
          side={THREE.FrontSide}
        />
      </mesh>

      {/* Carved 3D Rock Passage / Mountain Tunnel (Biome 2: Kayalık Geçit) */}
      <group ref={rockTunnelGroupRef} visible={false}>
        <mesh
          geometry={curvedGeos.rockTunnelVault}
          material={assets.rockTunnelMat}
          frustumCulled={false}
        />
        <mesh
          geometry={curvedGeos.rockTunnelLight}
          material={assets.tunnelGlowMat}
          frustumCulled={false}
        />
        {/* Granite Tunnel Entrance Portal */}
        <group ref={tunnelEntRef} visible={false}>
          <mesh position={[6.3, 3.2, 0]} material={assets.stonePillarMat}>
            <boxGeometry args={[2.2, 6.8, 1.8]} />
          </mesh>
          <mesh position={[-6.3, 3.2, 0]} material={assets.stonePillarMat}>
            <boxGeometry args={[2.2, 6.8, 1.8]} />
          </mesh>
          <mesh position={[0, 6.55, 0]} material={assets.stonePillarMat}>
            <boxGeometry args={[14.8, 1.9, 2.0]} />
          </mesh>
        </group>
        {/* Granite Tunnel Exit Portal */}
        <group ref={tunnelExitRef} visible={false}>
          <mesh position={[6.3, 3.2, 0]} material={assets.stonePillarMat}>
            <boxGeometry args={[2.2, 6.8, 1.8]} />
          </mesh>
          <mesh position={[-6.3, 3.2, 0]} material={assets.stonePillarMat}>
            <boxGeometry args={[2.2, 6.8, 1.8]} />
          </mesh>
          <mesh position={[0, 6.55, 0]} material={assets.stonePillarMat}>
            <boxGeometry args={[14.8, 1.9, 2.0]} />
          </mesh>
        </group>
      </group>

      {/* Organic InstancedMesh Pine / Spruce Trees */}
      <instancedMesh
        ref={spruceTrunksRef}
        args={[assets.spruceTrunkGeo, assets.spruceTrunkMat, MAX_VISIBLE_SPRUCE]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={spruceCrownsRef}
        args={[assets.spruceCrownGeo, assets.spruceCrownMat, MAX_VISIBLE_SPRUCE]}
        frustumCulled={false}
      />

      {/* Organic InstancedMesh Granite Mountain Boulders */}
      <instancedMesh
        ref={bouldersRef}
        args={[assets.boulderGeo, assets.boulderMat, MAX_VISIBLE_BOULDERS]}
        frustumCulled={false}
      />

      {/* Organic InstancedMesh Alpine Bushes / Çalılar */}
      <instancedMesh
        ref={bushesRef}
        args={[assets.bushGeo, assets.bushMat, MAX_VISIBLE_BUSHES]}
        frustumCulled={false}
      />

      {/* Sharp-Curve-ONLY Outside Steel Guardrails (InstancedMesh) */}
      <instancedMesh
        ref={railBeamsRef}
        args={[assets.railBeamGeo, assets.guardrailMat, MAX_SHARP_RAIL_SLOTS]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={railPostsRef}
        args={[assets.railPostGeo, assets.darkSteelMat, MAX_SHARP_RAIL_SLOTS]}
        frustumCulled={false}
      />

      {/* Sunlit Alpine Dust / Mist Motes */}
      <instancedMesh
        ref={motesRef}
        args={[assets.moteGeo, assets.moteMat, MOTES_COUNT]}
        frustumCulled={false}
      />

      {/* Concrete 3D Start Gate Arch (KM 0.0) */}
      <group ref={startGateRef} visible={false}>
        {[-6.2, 6.2].map((gx, idx) => (
          <group key={idx} position={[gx, 0, 0]}>
            <mesh position={[0, 0.9, 0]} material={assets.stonePillarMat}>
              <boxGeometry args={[1.1, 1.8, 1.1]} />
            </mesh>
            <mesh position={[0, 3.55, 0]} material={assets.darkSteelMat}>
              <boxGeometry args={[0.45, 3.7, 0.45]} />
            </mesh>
          </group>
        ))}
        <mesh position={[0, 5.35, 0]} material={assets.darkSteelMat}>
          <boxGeometry args={[13.6, 0.42, 0.65]} />
        </mesh>
        <mesh position={[0, 5.2, 0]} rotation={[0, Math.PI, 0]}>
          <boxGeometry args={[8.4, 1.95, 0.2]} />
          <meshStandardMaterial map={startGateTex ?? undefined} roughness={0.48} />
        </mesh>
        {/* Painted Start Line Strip */}
        <mesh position={[0, 0.028, 0]} rotation={[-Math.PI / 2, 0, 0]} material={assets.checkeredMat}>
          <planeGeometry args={[8.4, 1.1]} />
        </mesh>
      </group>

      {/* Prominent 3D "ZİRVE / FINISH" Arch + Checkered Flags + Summit Overlook & Parking Plaza (finishS = 6,400 m) */}
      <group ref={finishGateRef} visible={false}>
        {[-6.4, 6.4].map((gx, idx) => (
          <group key={idx} position={[gx, 0, 0]}>
            {/* Stone base & heavy steel finish gantry tower */}
            <mesh position={[0, 1.05, 0]} material={assets.stonePillarMat}>
              <boxGeometry args={[1.3, 2.1, 1.3]} />
            </mesh>
            <mesh position={[0, 3.9, 0]} material={assets.darkSteelMat}>
              <boxGeometry args={[0.52, 4.1, 0.52]} />
            </mesh>
            {/* Angled 3D Checkered Flag (Damalı Bayrak) on each side of the ZİRVE / FINISH arch! */}
            <group position={[gx > 0 ? 0.55 : -0.55, 5.8, 0]} rotation={[0, 0, gx > 0 ? -0.35 : 0.35]}>
              <mesh position={[0, 1.1, 0]} material={assets.guardrailMat}>
                <cylinderGeometry args={[0.04, 0.045, 2.2, 8]} />
              </mesh>
              <mesh position={[gx > 0 ? 0.85 : -0.85, 1.65, 0]} material={assets.checkeredMat}>
                <planeGeometry args={[1.65, 0.92]} />
              </mesh>
            </group>
          </group>
        ))}
        {/* Main Overhead Truss & Illuminated ZİRVE / FINISH Banner */}
        <mesh position={[0, 5.85, 0]} material={assets.darkSteelMat}>
          <boxGeometry args={[14.4, 0.48, 0.78]} />
        </mesh>
        <mesh position={[0, 5.6, 0]} rotation={[0, Math.PI, 0]}>
          <boxGeometry args={[9.2, 2.2, 0.24]} />
          <meshStandardMaterial
            map={finishGateTex ?? undefined}
            emissive="#183654"
            emissiveIntensity={nightMode ? 0.95 : 0.22}
            roughness={0.42}
          />
        </mesh>
        {/* Checkered Finish Line Strip across asphalt */}
        <mesh position={[0, 0.028, 0]} rotation={[-Math.PI / 2, 0, 0]} material={assets.checkeredMat}>
          <planeGeometry args={[8.4, 1.65]} />
        </mesh>

        {/* Summit Scenic Overlook & Paved Parking Plaza (Zirve Seyir / Park Alanı) */}
        <mesh position={[0, 0.012, 17.5]} rotation={[-Math.PI / 2, 0, 0]} material={assets.plazaMat}>
          <planeGeometry args={[20, 30]} />
        </mesh>
        {/* Scenic Overlook Safety Railing facing the deep valley panorama (-X side & back end) */}
        <mesh position={[-9.8, 0.65, 17.5]} material={assets.darkSteelMat}>
          <boxGeometry args={[0.16, 1.15, 29.6]} />
        </mesh>
        <mesh position={[0, 0.65, 32.3]} material={assets.darkSteelMat}>
          <boxGeometry args={[19.8, 1.15, 0.16]} />
        </mesh>
        {/* Stone Summit Altitude Cairn / Monument */}
        <group position={[8.2, 0, 26]}>
          <mesh position={[0, 1.1, 0]} material={assets.stonePillarMat}>
            <boxGeometry args={[1.8, 2.2, 1.8]} />
          </mesh>
          <mesh position={[0, 2.55, 0]} material={assets.darkSteelMat}>
            <coneGeometry args={[1.15, 0.8, 4]} />
          </mesh>
        </group>
      </group>

      {/* Sharp-Curve-ONLY Red/White Alpine Hairpin Chevron Arrows */}
      {Array.from({ length: CHEVRON_SLOTS }).map((_, i) => (
        <group
          key={`mt-chev-${i}`}
          ref={(el) => {
            chevronsRef.current[i] = el;
          }}
          visible={false}
        >
          <mesh position={[0, 0.62, 0]} geometry={assets.chevronPostGeo} material={assets.darkSteelMat} />
          <mesh
            position={[0, 1.08, -0.05]}
            rotation={[0, Math.PI, 0]}
            geometry={assets.chevronBoardGeo}
            material={assets.chevronMat}
          />
        </group>
      ))}
    </group>
  );
});
