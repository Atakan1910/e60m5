import * as THREE from 'three';

/**
 * Physically differentiated procedural PBR surface presets.
 * Every preset generates deterministic HTML5 Canvas textures:
 * - `map` (sRGB albedo with subtle high-key micro-variation so vertex/material color tints cleanly)
 * - `roughnessMap` (linear grayscale micro-variation calibrated to the preset's roughness scalar)
 * - `bumpMap` (linear heightfield micro-relief)
 * - `normalMap` (tangent-space Sobel normal map derived from the heightfield)
 */
export type PbrSurfaceKind =
  | 'metal'
  | 'chrome'
  | 'painted_metal'
  | 'cast_metal'
  | 'stone'
  | 'earth'
  | 'concrete'
  | 'wood'
  | 'bark'
  | 'foliage'
  | 'plastic'
  | 'rubber'
  | 'leather'
  | 'fabric'
  | 'studio_plaster'
  | 'water';

export interface PbrMaterialSpec {
  readonly metalness: number;
  readonly roughness: number;
  readonly bumpScale: number;
  readonly normalScale: number;
  readonly envMapIntensity: number;
  readonly defaultRepeat: readonly [number, number];
}

export interface PbrTextureSet {
  readonly map: THREE.CanvasTexture;
  readonly roughnessMap: THREE.CanvasTexture;
  readonly bumpMap: THREE.CanvasTexture;
  readonly normalMap: THREE.CanvasTexture;
}

export interface PbrMaterialProps {
  map?: THREE.CanvasTexture;
  roughnessMap?: THREE.CanvasTexture;
  bumpMap?: THREE.CanvasTexture;
  normalMap?: THREE.CanvasTexture;
  bumpScale?: number;
  normalScale?: THREE.Vector2;
  metalness: number;
  roughness: number;
  envMapIntensity: number;
}

/**
 * Physically calibrated PBR scalar parameters per surface family:
 * - Metals: high metalness (0.78–0.95), low roughness (0.14–0.34)
 * - Stone / earth / concrete / bark / fabric: dielectric (metalness 0.0), high roughness (0.86–0.94)
 * - Wood: dielectric (metalness 0.0), satin-matte roughness (0.76)
 * - Plastic / leather: near-zero metalness (0.0–0.02), medium roughness (0.52–0.58)
 * - Rubber: dielectric (metalness 0.0), high matte roughness (0.86)
 */
export const PBR_SURFACE_SPECS: Readonly<Record<PbrSurfaceKind, PbrMaterialSpec>> = {
  metal: {
    metalness: 0.85,
    roughness: 0.25,
    bumpScale: 0.012,
    normalScale: 0.35,
    envMapIntensity: 1.25,
    defaultRepeat: [2, 2],
  },
  chrome: {
    metalness: 0.94,
    roughness: 0.14,
    bumpScale: 0.005,
    normalScale: 0.16,
    envMapIntensity: 1.45,
    defaultRepeat: [2, 2],
  },
  painted_metal: {
    metalness: 0.72,
    roughness: 0.28,
    bumpScale: 0.008,
    normalScale: 0.22,
    envMapIntensity: 1.15,
    defaultRepeat: [2, 2],
  },
  cast_metal: {
    metalness: 0.84,
    roughness: 0.34,
    bumpScale: 0.022,
    normalScale: 0.55,
    envMapIntensity: 1.1,
    defaultRepeat: [3, 3],
  },
  stone: {
    metalness: 0.0,
    roughness: 0.92,
    bumpScale: 0.045,
    normalScale: 0.85,
    envMapIntensity: 0.55,
    defaultRepeat: [2, 2],
  },
  earth: {
    metalness: 0.0,
    roughness: 0.94,
    bumpScale: 0.04,
    normalScale: 0.75,
    envMapIntensity: 0.45,
    defaultRepeat: [4, 4],
  },
  concrete: {
    metalness: 0.0,
    roughness: 0.88,
    bumpScale: 0.028,
    normalScale: 0.62,
    envMapIntensity: 0.65,
    defaultRepeat: [3, 3],
  },
  wood: {
    metalness: 0.0,
    roughness: 0.76,
    bumpScale: 0.022,
    normalScale: 0.52,
    envMapIntensity: 0.65,
    defaultRepeat: [2, 2],
  },
  bark: {
    metalness: 0.0,
    roughness: 0.92,
    bumpScale: 0.05,
    normalScale: 0.95,
    envMapIntensity: 0.45,
    defaultRepeat: [2, 3],
  },
  foliage: {
    metalness: 0.0,
    roughness: 0.86,
    bumpScale: 0.032,
    normalScale: 0.65,
    envMapIntensity: 0.55,
    defaultRepeat: [2, 2],
  },
  plastic: {
    metalness: 0.02,
    roughness: 0.56,
    bumpScale: 0.012,
    normalScale: 0.28,
    envMapIntensity: 0.8,
    defaultRepeat: [3, 3],
  },
  rubber: {
    metalness: 0.0,
    roughness: 0.86,
    bumpScale: 0.026,
    normalScale: 0.55,
    envMapIntensity: 0.55,
    defaultRepeat: [4, 4],
  },
  leather: {
    metalness: 0.0,
    roughness: 0.56,
    bumpScale: 0.018,
    normalScale: 0.44,
    envMapIntensity: 0.75,
    defaultRepeat: [4, 4],
  },
  fabric: {
    metalness: 0.0,
    roughness: 0.92,
    bumpScale: 0.024,
    normalScale: 0.52,
    envMapIntensity: 0.5,
    defaultRepeat: [4, 4],
  },
  studio_plaster: {
    metalness: 0.0,
    roughness: 0.86,
    bumpScale: 0.008,
    normalScale: 0.18,
    envMapIntensity: 0.65,
    defaultRepeat: [3, 3],
  },
  water: {
    metalness: 0.18,
    roughness: 0.14,
    bumpScale: 0.03,
    normalScale: 0.55,
    envMapIntensity: 1.45,
    defaultRepeat: [6, 6],
  },
};

const TEXTURE_SIZE = 256;
const textureCache = new Map<PbrSurfaceKind, PbrTextureSet>();
const normalScaleCache = new Map<PbrSurfaceKind, THREE.Vector2>();

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function hashKind(kind: string): number {
  let h = 2166136261;
  for (let i = 0; i < kind.length; i++) {
    h ^= kind.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createCanvasPair(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  return [canvas, ctx];
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

/**
 * Generates deterministic tileable 2D value noise (periodic over `period`).
 */
function buildTileableNoiseGrid(period: number, rng: () => number): Float32Array {
  const grid = new Float32Array(period * period);
  for (let i = 0; i < grid.length; i++) {
    grid[i] = rng();
  }
  return grid;
}

function sampleTileableNoise(grid: Float32Array, period: number, u: number, v: number): number {
  const fx = ((u % 1) + 1) % 1 * period;
  const fy = ((v % 1) + 1) % 1 * period;
  const x0 = Math.floor(fx) % period;
  const y0 = Math.floor(fy) % period;
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;
  const tx = fx - Math.floor(fx);
  const ty = fy - Math.floor(fy);
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const n00 = grid[y0 * period + x0];
  const n10 = grid[y0 * period + x1];
  const n01 = grid[y1 * period + x0];
  const n11 = grid[y1 * period + x1];
  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function computeHeightField(kind: PbrSurfaceKind, size: number): Float32Array {
  const rng = createSeededRng(hashKind(kind));
  const gLow = buildTileableNoiseGrid(8, rng);
  const gMid = buildTileableNoiseGrid(16, rng);
  const gHigh = buildTileableNoiseGrid(32, rng);
  const gFine = buildTileableNoiseGrid(64, rng);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const nLow = sampleTileableNoise(gLow, 8, u, v);
      const nMid = sampleTileableNoise(gMid, 16, u, v);
      const nHigh = sampleTileableNoise(gHigh, 32, u, v);
      const nFine = sampleTileableNoise(gFine, 64, u, v);
      let h = 0.5;

      switch (kind) {
        case 'metal': {
          // Fine anisotropic horizontal brushed grain
          const streak = sampleTileableNoise(gFine, 64, u * 0.25, v * 2.0);
          const streak2 = sampleTileableNoise(gHigh, 32, u * 0.125, v * 3.0);
          h = 0.25 + streak * 0.45 + streak2 * 0.22 + nFine * 0.08;
          break;
        }
        case 'chrome': {
          const polish = sampleTileableNoise(gMid, 16, u * 0.5, v * 1.5);
          h = 0.42 + polish * 0.12 + nFine * 0.06;
          break;
        }
        case 'painted_metal': {
          // Subtle metallic flake + clearcoat orange-peel micro-texture
          const flake = nFine > 0.78 ? 0.12 : 0;
          h = 0.4 + nMid * 0.16 + nHigh * 0.14 + nFine * 0.18 + flake;
          break;
        }
        case 'cast_metal': {
          // Sand-cast pitted aluminum micro-grain
          const pit = nFine < 0.22 ? -0.25 : 0;
          h = 0.42 + nMid * 0.22 + nHigh * 0.24 + nFine * 0.22 + pit;
          break;
        }
        case 'stone': {
          // Layered rocky strata + fractured crevices
          const strata = Math.sin((v * 5 + nLow * 1.45) * Math.PI * 2) * 0.5 + 0.5;
          const crack = Math.abs(nMid * 2 - 1);
          const ridge = 1 - crack;
          h = strata * 0.34 + ridge * 0.3 + nHigh * 0.22 + nFine * 0.14;
          break;
        }
        case 'earth': {
          // Organic soil + pebbles + clods
          const pebble = nHigh > 0.72 ? 0.22 : 0;
          h = nLow * 0.35 + nMid * 0.3 + nHigh * 0.2 + nFine * 0.15 + pebble;
          break;
        }
        case 'concrete': {
          // Troweled concrete + subtle formwork seams + aggregate grit
          const seamX = Math.abs(((u * 2) % 1) - 0.5) > 0.488 ? -0.24 : 0;
          const seamY = Math.abs(((v * 2) % 1) - 0.5) > 0.488 ? -0.24 : 0;
          h = 0.32 + nLow * 0.26 + nMid * 0.22 + nHigh * 0.14 + nFine * 0.14 + seamX + seamY;
          break;
        }
        case 'wood': {
          // Organic timber rings + longitudinal wood fibers
          const warp = nLow * 0.32 + nMid * 0.14;
          const ring = Math.sin((u * 9 + warp * 4.5) * Math.PI * 2) * 0.5 + 0.5;
          const fiber = sampleTileableNoise(gFine, 64, u * 1.5, v * 0.25);
          const plankSeam = Math.abs(((u * 3) % 1) - 0.5) > 0.485 ? -0.35 : 0;
          h = 0.2 + ring * 0.42 + fiber * 0.28 + nFine * 0.1 + plankSeam;
          break;
        }
        case 'bark': {
          // Deep vertical tree-bark furrows
          const ridge = Math.sin((u * 11 + nMid * 2.1) * Math.PI * 2) * 0.5 + 0.5;
          const vert = sampleTileableNoise(gHigh, 32, u * 2.0, v * 0.35);
          h = ridge * 0.48 + vert * 0.32 + nFine * 0.2;
          break;
        }
        case 'foliage': {
          // Clustered needles / botanical leaf noise
          const cluster = sampleTileableNoise(gHigh, 32, u * 1.5, v * 1.5);
          const needles = Math.sin((u * 18 + v * 12 + nMid * 3.0) * Math.PI * 2) * 0.5 + 0.5;
          h = 0.18 + cluster * 0.42 + needles * 0.24 + nFine * 0.16;
          break;
        }
        case 'plastic': {
          // Fine OEM stippled thermoplastic grain
          h = 0.38 + nHigh * 0.22 + nFine * 0.36;
          break;
        }
        case 'rubber': {
          // Vulcanized rubber compound + fine micro-tread ribbing
          const rib = Math.sin((v * 16 + Math.sin(u * Math.PI * 4) * 0.35) * Math.PI * 2) * 0.5 + 0.5;
          h = 0.25 + rib * 0.34 + nHigh * 0.2 + nFine * 0.21;
          break;
        }
        case 'leather': {
          // Cellular pebble leather grain
          const cell = Math.abs(Math.sin(u * Math.PI * 14 + nMid * 2.4) * Math.cos(v * Math.PI * 14 + nHigh * 2.1));
          h = 0.25 + Math.pow(cell, 0.55) * 0.55 + nFine * 0.2;
          break;
        }
        case 'fabric': {
          // Cross-woven textile warp & weft grid
          const warp = Math.sin(u * Math.PI * 32) * 0.5 + 0.5;
          const weft = Math.sin(v * Math.PI * 32) * 0.5 + 0.5;
          const weave = (warp * 0.5 + weft * 0.5) * 0.65 + (warp * weft) * 0.35;
          h = 0.2 + weave * 0.58 + nMid * 0.14 + nFine * 0.08;
          break;
        }
        case 'studio_plaster': {
          // Subtle matte plaster / seamless photo paper grain
          h = 0.44 + nLow * 0.14 + nMid * 0.14 + nFine * 0.14;
          break;
        }
        case 'water': {
          // Multi-directional wave ripples
          const w1 = Math.sin((u * 4 + v * 2 + nLow * 0.8) * Math.PI * 2) * 0.5 + 0.5;
          const w2 = Math.sin((u * 7 - v * 5 + nMid * 0.7) * Math.PI * 2) * 0.5 + 0.5;
          h = w1 * 0.45 + w2 * 0.35 + nHigh * 0.2;
          break;
        }
      }
      height[y * size + x] = Math.max(0, Math.min(1, h));
    }
  }
  return height;
}

/**
 * Generates high-key tint-preserving albedo, calibrated roughnessMap, bumpMap, and Sobel normalMap.
 */
function buildTextureSet(kind: PbrSurfaceKind): PbrTextureSet | null {
  const size = TEXTURE_SIZE;
  const albedoPair = createCanvasPair(size);
  const roughPair = createCanvasPair(size);
  const bumpPair = createCanvasPair(size);
  const normalPair = createCanvasPair(size);
  if (!albedoPair || !roughPair || !bumpPair || !normalPair) return null;

  const [albedoCanvas, albedoCtx] = albedoPair;
  const [roughCanvas, roughCtx] = roughPair;
  const [bumpCanvas, bumpCtx] = bumpPair;
  const [normalCanvas, normalCtx] = normalPair;

  const height = computeHeightField(kind, size);
  const spec = PBR_SURFACE_SPECS[kind];

  const albedoImg = albedoCtx.createImageData(size, size);
  const roughImg = roughCtx.createImageData(size, size);
  const bumpImg = bumpCtx.createImageData(size, size);
  const normalImg = normalCtx.createImageData(size, size);

  // Subtle chromatic character per surface while remaining high-key (mean ~0.88-0.96)
  // so material.color / InstancedMesh.instanceColor multiplies cleanly with zero darkening!
  let warmShiftR = 0;
  let warmShiftG = 0;
  let warmShiftB = 0;
  let albedoContrast = 42;
  let roughMin = 205;
  let roughMax = 255;
  let normalStrength = 2.6;

  switch (kind) {
    case 'metal':
      albedoContrast = 38;
      roughMin = 185;
      roughMax = 255;
      normalStrength = 2.2;
      break;
    case 'chrome':
      albedoContrast = 18;
      roughMin = 210;
      roughMax = 255;
      normalStrength = 1.2;
      break;
    case 'painted_metal':
      albedoContrast = 24;
      roughMin = 200;
      roughMax = 255;
      normalStrength = 1.6;
      break;
    case 'cast_metal':
      albedoContrast = 46;
      roughMin = 195;
      roughMax = 255;
      normalStrength = 3.2;
      break;
    case 'stone':
      warmShiftR = 6;
      warmShiftG = 3;
      warmShiftB = -4;
      albedoContrast = 68;
      roughMin = 218;
      roughMax = 255;
      normalStrength = 4.2;
      break;
    case 'earth':
      warmShiftR = 8;
      warmShiftG = 4;
      warmShiftB = -6;
      albedoContrast = 64;
      roughMin = 224;
      roughMax = 255;
      normalStrength = 3.8;
      break;
    case 'concrete':
      warmShiftR = 2;
      warmShiftG = 2;
      warmShiftB = 0;
      albedoContrast = 50;
      roughMin = 215;
      roughMax = 255;
      normalStrength = 3.2;
      break;
    case 'wood':
      warmShiftR = 12;
      warmShiftG = 4;
      warmShiftB = -10;
      albedoContrast = 58;
      roughMin = 198;
      roughMax = 255;
      normalStrength = 3.0;
      break;
    case 'bark':
      warmShiftR = 10;
      warmShiftG = 2;
      warmShiftB = -8;
      albedoContrast = 74;
      roughMin = 222;
      roughMax = 255;
      normalStrength = 4.8;
      break;
    case 'foliage':
      warmShiftR = -4;
      warmShiftG = 8;
      warmShiftB = -4;
      albedoContrast = 60;
      roughMin = 212;
      roughMax = 255;
      normalStrength = 3.2;
      break;
    case 'plastic':
      albedoContrast = 24;
      roughMin = 206;
      roughMax = 255;
      normalStrength = 1.8;
      break;
    case 'rubber':
      albedoContrast = 36;
      roughMin = 214;
      roughMax = 255;
      normalStrength = 2.8;
      break;
    case 'leather':
      warmShiftR = 4;
      warmShiftG = 2;
      warmShiftB = -2;
      albedoContrast = 36;
      roughMin = 196;
      roughMax = 255;
      normalStrength = 2.6;
      break;
    case 'fabric':
      albedoContrast = 48;
      roughMin = 222;
      roughMax = 255;
      normalStrength = 3.0;
      break;
    case 'studio_plaster':
      albedoContrast = 14;
      roughMin = 226;
      roughMax = 255;
      normalStrength = 1.1;
      break;
    case 'water':
      warmShiftR = -4;
      warmShiftG = 2;
      warmShiftB = 8;
      albedoContrast = 30;
      roughMin = 175;
      roughMax = 255;
      normalStrength = 3.4;
      break;
  }

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const idx = y * size + x;
      const px = idx * 4;
      const h = height[idx];

      // 1. High-key tint-preserving albedo (average ~228..242 so colored meshes keep accurate luminance)
      const baseLum = 236 - albedoContrast * 0.5 + h * albedoContrast;
      albedoImg.data[px] = clampByte(baseLum + warmShiftR);
      albedoImg.data[px + 1] = clampByte(baseLum + warmShiftG);
      albedoImg.data[px + 2] = clampByte(baseLum + warmShiftB);
      albedoImg.data[px + 3] = 255;

      // 2. Roughness map: crevices (low height) are rougher (closer to roughMax), raised peaks smoother
      const rVal = clampByte(roughMax - h * (roughMax - roughMin));
      roughImg.data[px] = rVal;
      roughImg.data[px + 1] = rVal;
      roughImg.data[px + 2] = rVal;
      roughImg.data[px + 3] = 255;

      // 3. Bump heightfield map
      const bVal = clampByte(h * 255);
      bumpImg.data[px] = bVal;
      bumpImg.data[px + 1] = bVal;
      bumpImg.data[px + 2] = bVal;
      bumpImg.data[px + 3] = 255;

      // 4. Sobel tangent-space Normal map from tileable heightfield
      const tl = height[ym * size + xm];
      const tc = height[ym * size + x];
      const tr = height[ym * size + xp];
      const ml = height[y * size + xm];
      const mr = height[y * size + xp];
      const bl = height[yp * size + xm];
      const bc = height[yp * size + x];
      const br = height[yp * size + xp];

      const dX = (tr + 2 * mr + br) - (tl + 2 * ml + bl);
      const dY = (bl + 2 * bc + br) - (tl + 2 * tc + tr);
      const nx = -dX * normalStrength;
      const ny = -dY * normalStrength;
      const nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);

      normalImg.data[px] = clampByte((nx * invLen * 0.5 + 0.5) * 255);
      normalImg.data[px + 1] = clampByte((ny * invLen * 0.5 + 0.5) * 255);
      normalImg.data[px + 2] = clampByte((nz * invLen * 0.5 + 0.5) * 255);
      normalImg.data[px + 3] = 255;
    }
  }

  albedoCtx.putImageData(albedoImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);
  bumpCtx.putImageData(bumpImg, 0, 0);
  normalCtx.putImageData(normalImg, 0, 0);

  const configureTex = (canvas: HTMLCanvasElement, isColor: boolean): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(spec.defaultRepeat[0], spec.defaultRepeat[1]);
    tex.anisotropy = 4;
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    map: configureTex(albedoCanvas, true),
    roughnessMap: configureTex(roughCanvas, false),
    bumpMap: configureTex(bumpCanvas, false),
    normalMap: configureTex(normalCanvas, false),
  };
}

/**
 * Returns the lazily cached procedural PBR texture triplet (+ normalMap) for a surface kind.
 * Safely returns `null` in headless Node/Vitest environments where `document` does not exist.
 */
export function getPbrTextureSet(kind: PbrSurfaceKind): PbrTextureSet | null {
  const cached = textureCache.get(kind);
  if (cached) return cached;
  const built = buildTextureSet(kind);
  if (built) {
    textureCache.set(kind, built);
  }
  return built;
}

export function getPbrNormalScale(kind: PbrSurfaceKind): THREE.Vector2 {
  let vec = normalScaleCache.get(kind);
  if (!vec) {
    const s = PBR_SURFACE_SPECS[kind].normalScale;
    vec = new THREE.Vector2(s, s);
    normalScaleCache.set(kind, vec);
  }
  return vec;
}

/**
 * Builds ready-to-spread PBR props for `<meshStandardMaterial {...getPbrProps('metal')} />`
 * or `new THREE.MeshStandardMaterial({ ...getPbrProps('stone'), color: '#...' })`.
 * Pass `includeAlbedo: false` when the material already binds its own custom albedo `map`.
 */
export function getPbrProps(
  kind: PbrSurfaceKind,
  options?: {
    includeAlbedo?: boolean;
    useBumpInsteadOfNormal?: boolean;
    metalness?: number;
    roughness?: number;
    envMapIntensity?: number;
  },
): PbrMaterialProps {
  const spec = PBR_SURFACE_SPECS[kind];
  const set = getPbrTextureSet(kind);
  const includeAlbedo = options?.includeAlbedo ?? true;
  const useBump = options?.useBumpInsteadOfNormal ?? false;

  const props: PbrMaterialProps = {
    metalness: options?.metalness ?? spec.metalness,
    roughness: options?.roughness ?? spec.roughness,
    envMapIntensity: options?.envMapIntensity ?? spec.envMapIntensity,
  };

  if (set) {
    if (includeAlbedo) {
      props.map = set.map;
    }
    props.roughnessMap = set.roughnessMap;
    if (useBump) {
      props.bumpMap = set.bumpMap;
      props.bumpScale = spec.bumpScale;
    } else {
      props.normalMap = set.normalMap;
      props.normalScale = getPbrNormalScale(kind);
    }
  }

  return props;
}

/**
 * Classifies an untextured material into the most physically accurate `PbrSurfaceKind`
 * using its name, mesh name, metalness, roughness, and luminance heuristics.
 */
export function classifySurfaceKind(
  materialName: string,
  meshName: string,
  metalness: number,
  roughness: number,
  color?: THREE.Color,
): PbrSurfaceKind {
  const label = `${materialName} ${meshName}`.toLowerCase();

  if (/(chrome|mirror|badge|emblem|exhaust_tip|bezel)/.test(label)) return 'chrome';
  if (/(rotor|caliper|block|manifold|engine|casting|cylinder_head)/.test(label)) return 'cast_metal';
  if (/(tire|tyre|rubber|hose|seal|gasket|mudflap|pad)/.test(label)) return 'rubber';
  if (/(leather|seat|steering|bolster)/.test(label)) return 'leather';
  if (/(carpet|alcantara|fabric|cloth|headliner|strap|flag|curtain)/.test(label)) return 'fabric';
  if (/(wood|plank|timber|bench|oak|walnut)/.test(label)) return 'wood';
  if (/(bark|trunk)/.test(label)) return 'bark';
  if (/(leaf|foliage|needle|pine|bush|shrub|hedge|grass|tree)/.test(label)) return 'foliage';
  if (/(rock|stone|cliff|boulder|mountain|peak|granite|curb)/.test(label)) return 'stone';
  if (/(soil|dirt|earth|gravel|mud|terrain|ground|sand)/.test(label)) return 'earth';
  if (/(concrete|asphalt|wall|ceiling|pillar|floor|plinth|barrier|tunnel|bridge)/.test(label)) {
    return 'concrete';
  }
  if (/(water|sea|ocean|lake|puddle)/.test(label)) return 'water';
  if (/(plastic|trim|grille|bumper|dash|console|housing|bin|jug|diffuser|vent|mirror_cap)/.test(label)) {
    return 'plastic';
  }
  if (/(metal|steel|alu|alloy|rim|wheel|strut|truss|pole|rail|lift|drum|cabinet|rack|exhaust)/.test(label)) {
    return metalness >= 0.8 ? 'metal' : 'painted_metal';
  }

  // Pure numeric fallback for unnamed procedural meshes
  if (metalness >= 0.88 && roughness <= 0.18) return 'chrome';
  if (metalness >= 0.65) return 'metal';
  if (metalness >= 0.35 && roughness <= 0.45) return 'painted_metal';
  if (roughness >= 0.86) {
    if (color) {
      const lum = color.r * 0.299 + color.g * 0.587 + color.b * 0.114;
      if (lum < 0.08) return 'rubber';
    }
    return 'concrete';
  }
  if (roughness >= 0.68) return 'wood';
  return 'plastic';
}

const PBR_SKIP_USERDATA_KEY = 'pbrSkipUpgrade';
const PBR_DONE_USERDATA_KEY = 'pbrUpgraded';

function isEmissiveLightOrVfx(mat: THREE.Material): boolean {
  if (mat.userData?.[PBR_SKIP_USERDATA_KEY]) return true;
  if (mat.blending === THREE.AdditiveBlending) return true;
  if (!mat.depthWrite && mat.transparent) return true;
  if (mat instanceof THREE.MeshStandardMaterial) {
    const emissiveLum = mat.emissive.r + mat.emissive.g + mat.emissive.b;
    if (emissiveLum > 0.15 && mat.emissiveIntensity >= 0.8) return true;
  }
  return false;
}

/**
 * Idempotent scene-graph PBR upgrade pass:
 * - Converts opaque flat `MeshBasicMaterial` surfaces (excluding VFX/decals/sprites) into `MeshStandardMaterial`
 * - Attaches cached procedural `map`, `roughnessMap`, and `bumpMap` to any untextured `MeshStandardMaterial`
 *   (and attaches `roughnessMap` + `bumpMap` to albedo-only materials) without overwriting GLB textures,
 *   clearcoat car paint (`MeshPhysicalMaterial`), custom `ShaderMaterial`, or already-upgraded materials.
 */
export function upgradeFlatSceneMaterials(root: THREE.Object3D): number {
  let upgradedCount = 0;

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) && !(obj instanceof THREE.InstancedMesh)) return;
    const geom = obj.geometry;
    if (!geom || !geom.attributes?.uv) return;

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    let replacedAny = false;
    const nextMats: THREE.Material[] = mats.map((mat) => {
      if (!mat) return mat;
      if (mat.userData?.[PBR_DONE_USERDATA_KEY] || isEmissiveLightOrVfx(mat)) {
        return mat;
      }

      // Skip custom GLSL ShaderMaterials, Points, Lines, and MeshPhysicalMaterial (car clearcoat / glass)
      if (mat instanceof THREE.ShaderMaterial || mat instanceof THREE.MeshPhysicalMaterial) {
        mat.userData[PBR_DONE_USERDATA_KEY] = true;
        return mat;
      }

      // 1. Convert opaque flat MeshBasicMaterial -> procedural PBR MeshStandardMaterial
      if (mat instanceof THREE.MeshBasicMaterial) {
        if (mat.transparent || mat.alphaMap || mat.toneMapped === false) {
          mat.userData[PBR_DONE_USERDATA_KEY] = true;
          return mat;
        }
        const kind = classifySurfaceKind(mat.name, obj.name, 0.0, 0.86, mat.color);
        const pbr = getPbrProps(kind, {
          includeAlbedo: !mat.map,
          useBumpInsteadOfNormal: true,
        });
        const converted = new THREE.MeshStandardMaterial({
          name: mat.name ? `${mat.name}_pbr` : 'converted_pbr',
          color: mat.color.clone(),
          map: mat.map ?? pbr.map ?? null,
          roughnessMap: pbr.roughnessMap ?? null,
          bumpMap: pbr.bumpMap ?? null,
          bumpScale: pbr.bumpScale ?? 0.015,
          metalness: pbr.metalness,
          roughness: pbr.roughness,
          envMapIntensity: pbr.envMapIntensity,
          side: mat.side,
          fog: mat.fog,
          vertexColors: mat.vertexColors,
        });
        converted.userData[PBR_DONE_USERDATA_KEY] = true;
        mat.dispose();
        replacedAny = true;
        upgradedCount++;
        return converted;
      }

      // 2. Upgrade untextured or map-only MeshStandardMaterial with cached procedural PBR maps
      if (mat instanceof THREE.MeshStandardMaterial) {
        // Leave transparent glass/lens materials clean (they rely on smooth specular reflection)
        if (mat.transparent && mat.opacity < 0.85) {
          mat.userData[PBR_DONE_USERDATA_KEY] = true;
          return mat;
        }
        // Leave custom onBeforeCompile materials (like MountainTrail triplanar terrain) untouched
        if (mat.customProgramCacheKey && mat.customProgramCacheKey() === 'mt_slope_triplanar_v1') {
          mat.userData[PBR_DONE_USERDATA_KEY] = true;
          return mat;
        }

        const hasAllMaps = Boolean(mat.map && mat.roughnessMap && (mat.normalMap || mat.bumpMap));
        if (hasAllMaps) {
          mat.userData[PBR_DONE_USERDATA_KEY] = true;
          return mat;
        }

        const kind = classifySurfaceKind(mat.name, obj.name, mat.metalness, mat.roughness, mat.color);
        const set = getPbrTextureSet(kind);
        const spec = PBR_SURFACE_SPECS[kind];
        if (set) {
          if (!mat.map) {
            mat.map = set.map;
          }
          if (!mat.roughnessMap) {
            mat.roughnessMap = set.roughnessMap;
          }
          if (!mat.normalMap && !mat.bumpMap) {
            mat.bumpMap = set.bumpMap;
            mat.bumpScale = spec.bumpScale;
          }
          // Calibrate dielectric / metal separation if material had unrealistic flat defaults
          if (kind === 'stone' || kind === 'earth' || kind === 'concrete' || kind === 'bark' || kind === 'wood' || kind === 'foliage' || kind === 'rubber' || kind === 'fabric') {
            if (mat.metalness > 0.15) mat.metalness = spec.metalness;
            if (mat.roughness < 0.65) mat.roughness = spec.roughness;
          } else if (kind === 'metal' || kind === 'chrome' || kind === 'cast_metal') {
            if (mat.metalness < 0.7) mat.metalness = spec.metalness;
            if (mat.roughness > 0.45) mat.roughness = spec.roughness;
          }
          if (mat.envMapIntensity === 1) {
            mat.envMapIntensity = spec.envMapIntensity;
          }
          mat.needsUpdate = true;
          upgradedCount++;
        }
        mat.userData[PBR_DONE_USERDATA_KEY] = true;
      }

      return mat;
    });

    if (replacedAny) {
      obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0];
    }
  });

  return upgradedCount;
}
