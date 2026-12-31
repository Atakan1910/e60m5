import * as THREE from 'three';

/**
 * Local Poly Haven CC0 1K HDRI & scanned 1K PBR asset manifest.
 * Served directly from `public/assets/` for offline reliability and zero CORS errors.
 */
export const HDRI_PATHS = {
  /** Poly Haven `kloofendal_48d_partly_cloudy_puresky` (1K .hdr) — outdoor sunlit golden-hour sky */
  outdoor: '/assets/hdri/mountain_golden_1k.hdr',
  /** Poly Haven `autoshop_01` (1K .hdr) — realistic automotive workshop / showroom garage IBL */
  autoshop: '/assets/hdri/studio_autoshop_1k.hdr',
  /** Poly Haven `studio_small_09` (1K .hdr) — crisp photo studio / paint booth softbox IBL */
  studio: '/assets/hdri/studio_clean_1k.hdr',
} as const;

export type HdriPresetKey = keyof typeof HDRI_PATHS;

export const REAL_PBR_PATHS = {
  asphalt: {
    diff: '/assets/pbr/asphalt/diff.jpg',
    nor: '/assets/pbr/asphalt/nor_gl.jpg',
    rough: '/assets/pbr/asphalt/rough.jpg',
  },
  rock: {
    diff: '/assets/pbr/rock/diff.jpg',
    nor: '/assets/pbr/rock/nor_gl.jpg',
    rough: '/assets/pbr/rock/rough.jpg',
  },
  ground: {
    diff: '/assets/pbr/ground/diff.jpg',
    nor: '/assets/pbr/ground/nor_gl.jpg',
    rough: '/assets/pbr/ground/rough.jpg',
  },
  concrete: {
    diff: '/assets/pbr/concrete/diff.jpg',
    nor: '/assets/pbr/concrete/nor_gl.jpg',
    rough: '/assets/pbr/concrete/rough.jpg',
  },
  bark: {
    diff: '/assets/pbr/bark/diff.jpg',
    nor: '/assets/pbr/bark/nor_gl.jpg',
    rough: '/assets/pbr/bark/rough.jpg',
  },
  pineCard: {
    diff: '/assets/pbr/foliage/pine_card_diff.jpg',
    alpha: '/assets/pbr/foliage/pine_card_alpha.png',
    nor: '/assets/pbr/foliage/pine_card_nor_gl.jpg',
    rough: '/assets/pbr/foliage/pine_card_rough.jpg',
  },
  fern: {
    diff: '/assets/pbr/foliage/fern_diff.jpg',
    alpha: '/assets/pbr/foliage/fern_alpha.png',
  },
} as const;

export type RealPbrSurfaceKey = 'asphalt' | 'rock' | 'ground' | 'concrete' | 'bark';

export interface ScannedPbrTriple {
  readonly map: THREE.Texture;
  readonly normalMap: THREE.Texture;
  readonly roughnessMap: THREE.Texture;
}

export interface ScannedFoliageCardSet {
  readonly map: THREE.Texture;
  readonly alphaMap: THREE.Texture;
  readonly normalMap: THREE.Texture;
  readonly roughnessMap: THREE.Texture;
}

export interface ScannedFernCardSet {
  readonly map: THREE.Texture;
  readonly alphaMap: THREE.Texture;
}

let sharedLoader: THREE.TextureLoader | null = null;
const baseTexCache = new Map<string, THREE.Texture>();
const baseTexVariants = new Map<string, THREE.Texture[]>();
const repeatTripleCache = new Map<string, ScannedPbrTriple>();
let pineCardCache: ScannedFoliageCardSet | null = null;
let fernCardCache: ScannedFernCardSet | null = null;

function getLoader(): THREE.TextureLoader | null {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;
  if (!sharedLoader) {
    sharedLoader = new THREE.TextureLoader();
  }
  return sharedLoader;
}

function loadCachedTexture(
  url: string,
  options: {
    srgb: boolean;
    repeat?: boolean;
    anisotropy?: number;
  },
): THREE.Texture | null {
  const cached = baseTexCache.get(url);
  if (cached) return cached;

  const loader = getLoader();
  if (!loader) return null;

  const tex = loader.load(url, () => {
    const clones = baseTexVariants.get(url);
    if (clones) {
      for (let i = 0; i < clones.length; i++) {
        clones[i].source = tex.source;
        clones[i].needsUpdate = true;
      }
    }
  });
  tex.colorSpace = options.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (options.repeat !== false) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  } else {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  }
  tex.anisotropy = options.anisotropy ?? 8;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  baseTexCache.set(url, tex);
  return tex;
}

/**
 * Returns a cached real 1K Poly Haven CC0 PBR texture triplet (`map`, `normalMap`, `roughnessMap`)
 * with exact UV repeat factors (cloning only the lightweight Texture wrapper, sharing the underlying Image source).
 */
export function getScannedPbrSet(
  key: RealPbrSurfaceKey,
  repeatX = 1,
  repeatY = 1,
  anisotropy = 8,
): ScannedPbrTriple | null {
  const cacheKey = `${key}|${repeatX}|${repeatY}|${anisotropy}`;
  const existing = repeatTripleCache.get(cacheKey);
  if (existing) return existing;

  const paths = REAL_PBR_PATHS[key];
  const baseDiff = loadCachedTexture(paths.diff, { srgb: true, repeat: true, anisotropy });
  const baseNor = loadCachedTexture(paths.nor, { srgb: false, repeat: true, anisotropy });
  const baseRough = loadCachedTexture(paths.rough, { srgb: false, repeat: true, anisotropy });
  if (!baseDiff || !baseNor || !baseRough) return null;

  const configureVariant = (url: string, base: THREE.Texture, isSrgb: boolean): THREE.Texture => {
    if (repeatX === 1 && repeatY === 1) return base;
    const clone = base.clone();
    clone.source = base.source;
    clone.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    clone.wrapS = THREE.RepeatWrapping;
    clone.wrapT = THREE.RepeatWrapping;
    clone.repeat.set(repeatX, repeatY);
    clone.anisotropy = anisotropy;
    clone.needsUpdate = true;
    const list = baseTexVariants.get(url) ?? [];
    list.push(clone);
    baseTexVariants.set(url, list);
    return clone;
  };

  const set: ScannedPbrTriple = {
    map: configureVariant(paths.diff, baseDiff, true),
    normalMap: configureVariant(paths.nor, baseNor, false),
    roughnessMap: configureVariant(paths.rough, baseRough, false),
  };
  repeatTripleCache.set(cacheKey, set);
  return set;
}

/**
 * Returns the cached photo-scanned CC0 alpine pine bough alpha-card set
 * (`map`, `alphaMap`, `normalMap`, `roughnessMap`) for InstancedMesh conifer canopies.
 */
export function getScannedPineCardSet(): ScannedFoliageCardSet | null {
  if (pineCardCache) return pineCardCache;
  const p = REAL_PBR_PATHS.pineCard;
  const map = loadCachedTexture(p.diff, { srgb: true, repeat: false, anisotropy: 4 });
  const alphaMap = loadCachedTexture(p.alpha, { srgb: false, repeat: false, anisotropy: 4 });
  const normalMap = loadCachedTexture(p.nor, { srgb: false, repeat: false, anisotropy: 4 });
  const roughnessMap = loadCachedTexture(p.rough, { srgb: false, repeat: false, anisotropy: 4 });
  if (!map || !alphaMap || !normalMap || !roughnessMap) return null;

  pineCardCache = { map, alphaMap, normalMap, roughnessMap };
  return pineCardCache;
}

/**
 * Returns the cached photo-scanned CC0 mountain fern frond alpha-card set (`map`, `alphaMap`).
 */
export function getScannedFernCardSet(): ScannedFernCardSet | null {
  if (fernCardCache) return fernCardCache;
  const p = REAL_PBR_PATHS.fern;
  const map = loadCachedTexture(p.diff, { srgb: true, repeat: false, anisotropy: 4 });
  const alphaMap = loadCachedTexture(p.alpha, { srgb: false, repeat: false, anisotropy: 4 });
  if (!map || !alphaMap) return null;

  fernCardCache = { map, alphaMap };
  return fernCardCache;
}
