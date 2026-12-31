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
import { getPbrProps } from '../pbrTextures';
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
const MAX_VISIBLE_GRASS = 190;
const MAX_VISIBLE_GRAVEL = 160;
const MAX_VISIBLE_BOLLARDS = 84;
/** Guardrail beams & posts are instanced ONLY on the outside of sharp curves (|curvature| > threshold) */
const MAX_SHARP_RAIL_SLOTS = 72;
const SHARP_RAIL_STEP_M = 4.2;
const BOLLARD_SPACING_M = 16.0;
const CHEVRON_SLOTS = 14;
const CHEVRON_SPACING = 16;
const MOTES_COUNT = 56;
const INIT_MIN_S = -100;
const INIT_MAX_S = 220;

/** Normalized low-angle golden hour sun direction matching StudioScene KEY_POS_MOUNTAIN_GOLDEN */
const GOLDEN_SUN_DIR = new THREE.Vector3(-19.2, 5.2, 14.8).normalize();
const DRY_ROAD_NORMAL_SCALE = new THREE.Vector2(0.54, 0.54);
const WET_ROAD_NORMAL_SCALE = new THREE.Vector2(0.24, 0.24);

// ==================== PROCEDURAL GOLDEN HOUR SKY & PBR SHADERS ====================
const MOUNTAIN_SKY_VERT = /* glsl */ `
varying vec3 vSkyDir;
void main() {
  vSkyDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const MOUNTAIN_SKY_FRAG = /* glsl */ `
uniform vec3 uZenithColor;
uniform vec3 uMidSkyColor;
uniform vec3 uHorizonColor;
uniform vec3 uGroundFogColor;
uniform vec3 uSunGlowWarm;
uniform vec3 uSunGlowDeep;
uniform vec3 uSunDir;
uniform float uTime;
uniform float uSunStrength;
uniform float uCloudOpacity;
varying vec3 vSkyDir;

float skyHash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float skyNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = skyHash(i);
  float b = skyHash(i + vec2(1.0, 0.0));
  float c = skyHash(i + vec2(0.0, 1.0));
  float d = skyHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float skyFbm(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * skyNoise(p);
    p = rot * p * 2.03 + vec2(13.7, 7.3);
    a *= 0.48;
  }
  return v;
}

void main() {
  vec3 dir = normalize(vSkyDir);
  float h = dir.y;

  // Base vertical atmospheric gradient: horizon warm cream (#E6CEB5) -> mid bridge -> afternoon zenith (#4A6B94)
  vec3 col;
  if (h >= 0.0) {
    float tMid = smoothstep(0.0, 0.22, h);
    float tZen = smoothstep(0.14, 0.78, h);
    col = mix(uHorizonColor, uMidSkyColor, tMid);
    col = mix(col, uZenithColor, tZen);
  } else {
    // Seamless blend into FogExp2 (#D8C5B0) below horizon
    float tDown = smoothstep(0.0, -0.18, h);
    col = mix(uHorizonColor, uGroundFogColor, tDown);
  }

  // Low-angle directional golden-amber solar scattering (#FFD59A -> #FFA05E)
  vec3 sunDir = normalize(uSunDir);
  float sunCos = max(dot(dir, sunDir), 0.0);
  float horizBand = smoothstep(-0.08, 0.14, h) * (1.0 - smoothstep(0.18, 0.72, h));
  float broadAmber = pow(sunCos, 3.2) * 0.52 * horizBand;
  float warmHalo = pow(sunCos, 18.0) * 0.62 * smoothstep(-0.05, 0.08, h);
  float coreGlow = pow(sunCos, 140.0) * 0.95 * smoothstep(-0.02, 0.04, h);
  float sunDisc = smoothstep(0.9978, 0.9994, sunCos) * smoothstep(-0.01, 0.02, h);

  col = mix(col, uSunGlowDeep, clamp(broadAmber * uSunStrength, 0.0, 0.75));
  col += uSunGlowWarm * (warmHalo + coreGlow) * uSunStrength;
  col += vec3(1.0, 0.95, 0.84) * sunDisc * 1.15 * uSunStrength;

  // Integrated translucent horizon-layered sky clouds (zero sphere/disk cloud meshes!)
  if (h > 0.005 && uCloudOpacity > 0.01) {
    vec2 projUV = dir.xz / (h + 0.16);
    vec2 wind = vec2(uTime * 0.0075, uTime * 0.0032);
    float n1 = skyFbm(projUV * 0.52 + wind);
    float n2 = skyFbm(projUV * 1.18 - wind * 0.55 + vec2(4.2, -2.7));
    float cloudShape = smoothstep(0.42, 0.78, n1 * 0.68 + n2 * 0.36);

    // Stratify clouds gently above horizon & fade out toward zenith and horizon haze
    float cloudBand = smoothstep(0.015, 0.15, h) * (1.0 - smoothstep(0.42, 0.84, h));
    float cloudAlpha = cloudShape * cloudBand * uCloudOpacity;

    // Warm golden sunlit rim on clouds near sun azimuth, soft muted mauve-slate undersides
    vec3 cloudShadow = mix(uMidSkyColor * 0.82, uHorizonColor * 0.88, 0.45);
    vec3 cloudLit = mix(vec3(0.98, 0.93, 0.86), uSunGlowWarm, 0.55);
    vec3 cloudRim = mix(cloudLit, uSunGlowDeep, 0.35);
    float sunSilver = pow(sunCos, 5.0) * 0.65 + smoothstep(0.42, 0.72, n2) * 0.35;
    vec3 cloudCol = mix(cloudShadow, cloudRim, clamp(sunSilver * (0.45 + 0.55 * uSunStrength), 0.0, 1.0));
    col = mix(col, cloudCol, clamp(cloudAlpha, 0.0, 0.78));
  }

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

interface FoliageShaderUniforms {
  uTime: { value: number };
  uSunDir: { value: THREE.Vector3 };
  uRimStrength: { value: number };
  uWindAmp: { value: number };
}

/**
 * Injects zero-CPU GPU wind sway + golden-hour subsurface/rim sun translucency into
 * InstancedMesh foliage MeshStandardMaterials (pines, alpine shrubs & dry roadside grass).
 */
function applyFoliageWindRimShader(
  mat: THREE.MeshStandardMaterial,
  uniforms: FoliageShaderUniforms,
  swayScale: number,
  heightNorm: number,
  cacheKey: string,
): void {
  mat.customProgramCacheKey = () => cacheKey;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uSunDir = uniforms.uSunDir;
    shader.uniforms.uRimStrength = uniforms.uRimStrength;
    shader.uniforms.uWindAmp = uniforms.uWindAmp;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uTime;
uniform float uWindAmp;
varying vec3 vFolWorldPos;
varying vec3 vFolWorldNormal;
varying float vFolHeightT;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
float folHt = clamp(position.y / ${heightNorm.toFixed(2)}, 0.0, 1.0);
vFolHeightT = folHt;
vec3 instOrigin = vec3(0.0);
#ifdef USE_INSTANCING
  instOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
#endif
float windPhase = uTime * 1.45 + instOrigin.x * 0.27 + instOrigin.z * 0.23 + position.y * 0.45;
float sway = (sin(windPhase) * 0.72 + sin(windPhase * 2.15 + 1.3) * 0.28) * uWindAmp * ${swayScale.toFixed(3)} * folHt * folHt;
transformed.x += sway;
transformed.z += sway * 0.62;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
vec4 folWp = vec4(transformed, 1.0);
vec3 folWn = objectNormal;
#ifdef USE_INSTANCING
  folWp = instanceMatrix * folWp;
  folWn = mat3(instanceMatrix) * folWn;
#endif
folWp = modelMatrix * folWp;
vFolWorldPos = folWp.xyz;
vFolWorldNormal = normalize(mat3(modelMatrix) * folWn);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 uSunDir;
uniform float uRimStrength;
varying vec3 vFolWorldPos;
varying vec3 vFolWorldNormal;
varying float vFolHeightT;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `vec3 folViewDir = normalize(cameraPosition - vFolWorldPos);
vec3 folN = normalize(vFolWorldNormal);
vec3 folSun = normalize(uSunDir);
float backLight = pow(clamp(dot(folViewDir, -folSun), 0.0, 1.0), 3.0);
float rimFresnel = pow(1.0 - abs(dot(folN, folViewDir)), 2.2);
float sunWrap = clamp(dot(folN, folSun) * 0.55 + 0.45, 0.0, 1.0);
float sssFactor = (backLight * 0.52 + rimFresnel * sunWrap * 0.48) * (0.35 + 0.65 * vFolHeightT) * uRimStrength;
outgoingLight += diffuseColor.rgb * vec3(1.18, 0.92, 0.48) * sssFactor * 0.72;
#include <opaque_fragment>`,
      );
  };
}

interface TerrainSlopeUniforms {
  uRockDetailMap: { value: THREE.Texture | null };
  uSnowMix: { value: number };
}

/**
 * World-space triplanar + slope-based PBR shader for split cliff & valley terrain ribbons.
 * Eliminates stretched vertical UV streaks completely:
 * - Steep slopes: fractured warm brown/grey alpine rock (roughness ~0.92) with geological strata
 * - Flat/gentle slopes: organic alpine soil, sun-dried golden grass & muted conifer green blend
 */
function applySlopeTerrainShader(
  mat: THREE.MeshStandardMaterial,
  uniforms: TerrainSlopeUniforms,
): void {
  mat.customProgramCacheKey = () => 'mt_slope_triplanar_v1';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRockDetailMap = uniforms.uRockDetailMap;
    shader.uniforms.uSnowMix = uniforms.uSnowMix;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vTerWorldPos;
varying vec3 vTerWorldNormal;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
vTerWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vTerWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler2D uRockDetailMap;
uniform float uSnowMix;
varying vec3 vTerWorldPos;
varying vec3 vTerWorldNormal;

float terHash2(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float terNoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(terHash2(i), terHash2(i + vec2(1.0, 0.0)), u.x),
    mix(terHash2(i + vec2(0.0, 1.0)), terHash2(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}`,
      )
      .replace(
        '#include <map_fragment>',
        `vec3 tN = normalize(vTerWorldNormal);
float slope = 1.0 - clamp(tN.y, 0.0, 1.0);

// World-space triplanar sampling eliminates vertical stretching on steep cliff walls
vec3 triW = pow(abs(tN), vec3(4.0));
triW /= max(triW.x + triW.y + triW.z, 0.0001);
vec3 wp = vTerWorldPos;
vec3 rockXY = texture2D(uRockDetailMap, wp.xy * 0.145).rgb;
vec3 rockZY = texture2D(uRockDetailMap, wp.zy * 0.145).rgb;
vec3 rockXZ = texture2D(uRockDetailMap, wp.xz * 0.145).rgb;
vec3 rockSample = rockXY * triW.z + rockZY * triW.x + rockXZ * triW.y;

// Multi-scale world noise for organic meadow, dry grass, soil & geological rock strata
float nMacro = terNoise2(wp.xz * 0.038);
float nMid = terNoise2(wp.xz * 0.14 + vec2(19.4, -7.2));
float nFine = terNoise2(wp.xz * 0.42 + vec2(-5.1, 11.8));
float strata = sin(wp.y * 0.62 + nMacro * 4.5 + rockSample.g * 1.4) * 0.5 + 0.5;

// Steep slope fractured alpine rock palette (physically-based linear RGB: warm brown-grey granite & shale)
vec3 rockCrevice = vec3(0.045, 0.036, 0.030);
vec3 rockWarm = vec3(0.165, 0.128, 0.096);
vec3 rockSlate = vec3(0.135, 0.128, 0.118);
vec3 rockCol = mix(rockWarm, rockSlate, clamp(strata * 0.68 + nMacro * 0.32, 0.0, 1.0));
rockCol = mix(rockCrevice, rockCol * (0.72 + rockSample.r * 0.56), smoothstep(0.18, 0.74, rockSample.r));

// Gentle/flat terrain palette (linear RGB): warm alpine soil, sun-dried golden grass & natural pine moss
vec3 soilCol = vec3(0.145, 0.102, 0.062);
vec3 dryGrassCol = vec3(0.225, 0.182, 0.082);
vec3 pineMossCol = vec3(0.062, 0.098, 0.045);
vec3 flatCol = mix(soilCol, dryGrassCol, smoothstep(0.26, 0.74, nMid * 0.68 + nFine * 0.32));
flatCol = mix(flatCol, pineMossCol, smoothstep(0.34, 0.74, nMacro * 0.70 + (1.0 - nMid) * 0.30));
flatCol *= 0.82 + rockSample.b * 0.36;

// Slope-driven transition with organic rocky outcrop perturbation
float rockMask = smoothstep(0.16, 0.42, slope + (nMid - 0.48) * 0.15);
vec3 terAlbedo = mix(flatCol, rockCol, rockMask);

// Optional winter snow dusting on flatter ledges
if (uSnowMix > 0.01) {
  float snowMask = (1.0 - smoothstep(0.28, 0.58, slope)) * uSnowMix;
  terAlbedo = mix(terAlbedo, vec3(0.68, 0.73, 0.79), clamp(snowMask, 0.0, 0.85));
}

diffuseColor.rgb *= terAlbedo;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
roughnessFactor = clamp(mix(0.95, 0.92, rockMask) + (rockSample.r - 0.5) * 0.05, 0.86, 0.98);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
// View-space Mikkelsen derivative bump for craggy rock strata & soil relief (0 extra textures, zero UV stretch!)
float rockReliefH = (rockSample.r * 0.65 + strata * 0.35) * rockMask * 0.32 + nFine * (1.0 - rockMask) * 0.06;
vec3 dPosX = dFdx(-vViewPosition);
vec3 dPosY = dFdy(-vViewPosition);
vec3 r1 = cross(dPosY, normal);
vec3 r2 = cross(normal, dPosX);
float det = dot(dPosX, r1);
float dHx = dFdx(rockReliefH);
float dHy = dFdy(rockReliefH);
vec3 surfGrad = sign(det) * (dHx * r1 + dHy * r2);
normal = normalize(abs(det) * normal - surfGrad * 0.45);`,
      );
  };
}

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
      const fineNoise = ((seed >>> 24) & 31) - 15;
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const pebble = (seed >>> 24) > 236 ? 16 : (seed >>> 24) < 18 ? -14 : 0;
      const u = x / w;
      const edgeDist = Math.min(u, 1 - u);
      const i = (y * w + x) * 4;

      // Subtle organic wavy edge where asphalt crumbles into dusty alpine gravel shoulder
      const edgeJitter = Math.sin(y * 0.09) * 0.0045 + Math.cos(y * 0.21 + 1.4) * 0.0025;
      const shoulderLimit = 0.125 + edgeJitter;

      if (edgeDist < shoulderLimit) {
        // Warm dusty alpine dirt & crushed gravel banket shoulder
        const t = Math.max(0, Math.min(1, edgeDist / Math.max(0.01, shoulderLimit)));
        const r = Math.round(118 * (1 - t) + 136 * t + fineNoise * 0.9 + pebble * 0.8);
        const g = Math.round(103 * (1 - t) + 118 * t + fineNoise * 0.8 + pebble * 0.72);
        const b = Math.round(84 * (1 - t) + 96 * t + fineNoise * 0.65 + pebble * 0.6);
        data[i] = Math.max(0, Math.min(255, r));
        data[i + 1] = Math.max(0, Math.min(255, g));
        data[i + 2] = Math.max(0, Math.min(255, b));
        data[i + 3] = 255;
      } else {
        // Realistic weathered mountain pass asphalt with subtle aggregate & tire wear tracks
        const trackL = Math.exp(-Math.pow((u - 0.308) / 0.075, 2)) * 11;
        const trackR = Math.exp(-Math.pow((u - 0.692) / 0.075, 2)) * 11;
        const centerDark = Math.exp(-Math.pow((u - 0.5) / 0.045, 2)) * 5;
        const dustEdge = edgeDist < shoulderLimit + 0.04 ? (shoulderLimit + 0.04 - edgeDist) / 0.04 : 0;
        const macroVar = Math.sin(y * 0.049 + u * 6.2) * 3.5 + Math.cos(y * 0.025 - u * 11.0) * 2.5;
        // Subtle longitudinal tar seal micro-seam
        const crackWave = Math.sin(y * 0.073) * 0.012;
        const crackMask = Math.abs(u - (0.52 + crackWave)) < 0.0022 ? -18 : 0;
        const base = 74 - trackL - trackR - centerDark + macroVar + fineNoise * 0.78 + pebble * 0.55 + crackMask;
        data[i] = Math.max(0, Math.min(255, Math.round(base + 5 + dustEdge * 48)));
        data[i + 1] = Math.max(0, Math.min(255, Math.round(base + 4 + dustEdge * 36)));
        data[i + 2] = Math.max(0, Math.min(255, Math.round(base + 5 + dustEdge * 18)));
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

/** Alpha-cutout weathered dashed amber mountain pass center divider texture (lifted +0.022 m along road normal) */
function buildCenterDashTexture(): THREE.CanvasTexture | null {
  const pair = makeCanvas(64, 256);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  ctx.clearRect(0, 0, 64, 256);
  ctx.fillStyle = '#e5c46b';
  // 46% painted dash, 54% transparent gap -> crisp alpine center dashes every 6 m
  ctx.fillRect(6, 12, 52, 118);
  // Subtle asphalt aggregate wear speckles through weathered road paint
  let seed = 3319;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed >>> 16) / 65536;
  };
  for (let i = 0; i < 120; i++) {
    ctx.clearRect(6 + rand() * 50, 12 + rand() * 116, 1.5 + rand() * 2.5, 1.5 + rand() * 3.5);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/** Weathered white alpine road edge line texture with subtle aggregate wear */
function buildEdgeLineTexture(): THREE.CanvasTexture | null {
  const pair = makeCanvas(32, 256);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  ctx.fillStyle = '#e2ddd0';
  ctx.fillRect(0, 0, 32, 256);
  let seed = 8821;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed >>> 16) / 65536;
  };
  for (let i = 0; i < 160; i++) {
    const shade = Math.round(92 + rand() * 55);
    ctx.fillStyle = `rgba(${shade}, ${shade - 4}, ${shade - 10}, ${0.22 + rand() * 0.34})`;
    ctx.fillRect(rand() * 30, rand() * 252, 2 + rand() * 4, 2 + rand() * 6);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/** Procedural golden-hour Sun Glare & subtle horizontal anamorphic lens halo (AdditiveBlending, 0 FPS cost) */
function buildSunGlareTexture(): THREE.CanvasTexture | null {
  const s = 256;
  const pair = makeCanvas(s, s);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  const cx = s * 0.5;
  ctx.clearRect(0, 0, s, s);

  // Soft wide golden atmospheric bloom
  const halo = ctx.createRadialGradient(cx, cx, 2, cx, cx, cx);
  halo.addColorStop(0.0, 'rgba(255, 248, 224, 1.0)');
  halo.addColorStop(0.14, 'rgba(255, 218, 152, 0.85)');
  halo.addColorStop(0.36, 'rgba(255, 172, 98, 0.36)');
  halo.addColorStop(0.68, 'rgba(255, 140, 72, 0.10)');
  halo.addColorStop(1.0, 'rgba(255, 128, 60, 0.0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, s, s);

  // Subtle horizontal anamorphic golden lens flare streak
  ctx.save();
  ctx.translate(cx, cx);
  ctx.scale(1.0, 0.12);
  const streak = ctx.createRadialGradient(0, 0, 2, 0, 0, cx);
  streak.addColorStop(0.0, 'rgba(255, 244, 210, 0.85)');
  streak.addColorStop(0.35, 'rgba(255, 198, 124, 0.34)');
  streak.addColorStop(1.0, 'rgba(255, 160, 88, 0.0)');
  ctx.fillStyle = streak;
  ctx.fillRect(-cx, -cx, s, s);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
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
      const noise = ((seed >>> 24) & 63) - 31;
      const u = x / w;
      const edgeDist = Math.min(u, 1 - u);
      const i = (y * w + x) * 4;
      let val: number;
      if (edgeDist < 0.128) {
        // Matte gravel/earth banket shoulders (roughness ~0.95)
        val = 244 + noise * 0.25;
      } else {
        // Worn tire-track strips glossier (~0.45 -> 115), coarse mid-lane (~0.72 -> 184), dusty edges matte (~0.88 -> 224)!
        const trackMaskL = Math.exp(-Math.pow((u - 0.308) / 0.068, 2));
        const trackMaskR = Math.exp(-Math.pow((u - 0.692) / 0.068, 2));
        const trackMask = Math.min(1, trackMaskL + trackMaskR);
        const edgeDust = edgeDist < 0.22 ? (0.22 - edgeDist) / 0.092 : 0;
        const wearBand = Math.sin(y * 0.049 + u * 8.5) * 9;
        const baseR = 186 + edgeDust * 40 - trackMask * 70;
        val = baseR + wearBand + noise * 0.72;
      }
      const c = Math.max(106, Math.min(254, Math.round(val)));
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
      const isShoulder = edgeDist < 0.128;
      const trackDip =
        Math.exp(-Math.pow((u - 0.308) / 0.072, 2)) * 16 +
        Math.exp(-Math.pow((u - 0.692) / 0.072, 2)) * 16;
      const val = isShoulder ? 132 + grain * 1.6 : 128 - trackDip + grain * 0.95;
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

/** Procedural tangent-space asphalt & gravel micro-aggregate Normal Map for realistic diffused grazing sunlight */
function buildTrailRoadNormalTexture(): THREE.CanvasTexture | null {
  const w = 512;
  const h = 512;
  const pair = makeCanvas(w, h);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  const heightField = new Float32Array(w * h);

  let seed = 71843;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const fine = ((seed >>> 20) & 255) / 255 - 0.5;
      const u = x / w;
      const edgeDist = Math.min(u, 1 - u);
      const isShoulder = edgeDist < 0.128;
      const coarse =
        Math.sin(x * 0.24 + y * 0.19) * 0.18 +
        Math.cos(x * 0.41 - y * 0.33) * 0.14;
      const amp = isShoulder ? 1.55 : 0.88;
      heightField[y * w + x] = (fine + coarse) * amp;
    }
  }

  const img = ctx.createImageData(w, h);
  const data = img.data;
  const strength = 2.15;
  for (let y = 0; y < h; y++) {
    const yPrev = (y - 1 + h) % h;
    const yNext = (y + 1) % h;
    for (let x = 0; x < w; x++) {
      const xPrev = Math.max(0, x - 1);
      const xNext = Math.min(w - 1, x + 1);
      const dx = (heightField[y * w + xNext] - heightField[y * w + xPrev]) * strength;
      const dy = (heightField[yNext * w + x] - heightField[yPrev * w + x]) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);
      const i = (y * w + x) * 4;
      data[i] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      data[i + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      data[i + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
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

/** Tileable world-space fractured rock / strata / micro-grain detail texture sampled triplanarly on terrain slopes */
function buildFracturedRockDetailTexture(): THREE.CanvasTexture | null {
  const s = 256;
  const pair = makeCanvas(s, s);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, s, s);

  let seed = 51923;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed >>> 16) / 65536;
  };

  // Layered horizontal geological strata & fractured shale blocks (wrapped seamlessly across edges)
  for (let i = 0; i < 420; i++) {
    const x = rand() * s;
    const y = rand() * s;
    const rw = 10 + rand() * 44;
    const rh = 3 + rand() * 14;
    const lum = Math.round(78 + rand() * 116);
    const strataG = Math.round(80 + rand() * 110);
    const grainB = Math.round(90 + rand() * 100);
    ctx.fillStyle = `rgba(${lum}, ${strataG}, ${grainB}, 0.42)`;
    for (let ox = -s; ox <= s; ox += s) {
      for (let oy = -s; oy <= s; oy += s) {
        if (x + ox + rw >= 0 && x + ox <= s && y + oy + rh >= 0 && y + oy <= s) {
          ctx.fillRect(x + ox, y + oy, rw, rh);
        }
      }
    }
  }

  // Dark diagonal & horizontal rock fissure fractures
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 95; i++) {
    const x0 = rand() * s;
    const y0 = rand() * s;
    const len = 14 + rand() * 42;
    const ang = (rand() - 0.5) * 0.55;
    ctx.strokeStyle = rand() > 0.35 ? 'rgba(34, 30, 28, 0.55)' : 'rgba(205, 198, 186, 0.32)';
    for (let ox = -s; ox <= s; ox += s) {
      for (let oy = -s; oy <= s; oy += s) {
        ctx.beginPath();
        ctx.moveTo(x0 + ox, y0 + oy);
        ctx.lineTo(x0 + ox + Math.cos(ang) * len, y0 + oy + Math.sin(ang) * len);
        ctx.stroke();
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function buildSpruceBarkTexture(): THREE.CanvasTexture | null {
  const pair = makeCanvas(128, 256);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  ctx.fillStyle = '#5a4433';
  ctx.fillRect(0, 0, 128, 256);
  let seed = 4411;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed >>> 16) / 65536;
  };
  for (let i = 0; i < 260; i++) {
    const x = rand() * 128;
    const y = rand() * 256;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(42, 30, 21, 0.52)' : 'rgba(124, 98, 76, 0.42)';
    ctx.fillRect(x, y, 2 + rand() * 5, 16 + rand() * 44);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** High-value conifer needle detail texture (multiplied cleanly by natural per-tree instanceColor — NEVER crushes to black!) */
function buildPineFoliageTexture(): THREE.CanvasTexture | null {
  const pair = makeCanvas(256, 256);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  ctx.fillStyle = '#8fa086';
  ctx.fillRect(0, 0, 256, 256);
  let seed = 9182;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed >>> 16) / 65536;
  };
  // Subtle dry woody twig ribs beneath pine needles
  for (let i = 0; i < 120; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    ctx.strokeStyle = 'rgba(116, 98, 76, 0.42)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rand() - 0.5) * 26, y + 10 + rand() * 18);
    ctx.stroke();
  }
  for (let i = 0; i < 1100; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const len = 7 + rand() * 16;
    const ang = Math.PI * 0.5 + (rand() - 0.5) * 1.1;
    const pick = rand();
    ctx.strokeStyle =
      pick < 0.34
        ? 'rgba(112, 134, 102, 0.85)'
        : pick < 0.72
          ? 'rgba(164, 182, 146, 0.78)'
          : 'rgba(206, 208, 168, 0.65)';
    ctx.lineWidth = 1.5 + rand() * 1.5;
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

/** Tapered Alpine Pine trunk with irregular exposed dry lower branches */
function buildSpruceTrunkWithDeadBranchesGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const mainTrunk = new THREE.CylinderGeometry(0.07, 0.29, 6.2, 7, 1);
  mainTrunk.translate(0, 3.1, 0);
  parts.push(mainTrunk);

  const stubs = [
    { y: 1.25, ang: 0.4, len: 0.95, tilt: 1.18 },
    { y: 1.65, ang: 2.3, len: 1.12, tilt: 1.24 },
    { y: 1.98, ang: 4.1, len: 0.88, tilt: 1.12 },
    { y: 2.32, ang: 5.5, len: 1.05, tilt: 1.2 },
    { y: 2.68, ang: 1.35, len: 0.82, tilt: 1.15 },
  ];
  for (const st of stubs) {
    const branch = new THREE.CylinderGeometry(0.018, 0.055, st.len, 5);
    branch.translate(0, st.len * 0.5, 0);
    branch.rotateZ(st.tilt);
    branch.rotateY(st.ang);
    branch.translate(0, st.y, 0);
    parts.push(branch);
  }
  return mergeSimpleGeometries(parts);
}

/**
 * 7-tier organic Alpine Spruce / Pine crown built from staggered radiating feathered bough sprays
 * (NO flat geometric cones!). Bakes warm sunlit tip highlights & shaded inner core vertex AO.
 */
function buildRealisticSpruceCrownGeometry(): THREE.BufferGeometry {
  const tiers = [
    { y: 2.35, count: 6, r: 2.35, width: 0.92, droop: 0.55, thick: 0.46, ao: 0.72 },
    { y: 3.25, count: 6, r: 2.08, width: 0.84, droop: 0.48, thick: 0.42, ao: 0.78 },
    { y: 4.15, count: 6, r: 1.78, width: 0.76, droop: 0.40, thick: 0.38, ao: 0.84 },
    { y: 5.02, count: 5, r: 1.44, width: 0.68, droop: 0.32, thick: 0.35, ao: 0.90 },
    { y: 5.84, count: 5, r: 1.12, width: 0.58, droop: 0.24, thick: 0.31, ao: 0.95 },
    { y: 6.56, count: 5, r: 0.78, width: 0.46, droop: 0.16, thick: 0.26, ao: 1.00 },
    { y: 7.18, count: 4, r: 0.46, width: 0.34, droop: 0.08, thick: 0.22, ao: 1.06 },
  ];

  const parts: THREE.BufferGeometry[] = [];
  const goldenAngle = 2.3999632;

  for (let t = 0; t < tiers.length; t++) {
    const tier = tiers[t];
    for (let b = 0; b < tier.count; b++) {
      const ang = (b / tier.count) * Math.PI * 2 + t * goldenAngle;
      const lenVar = 0.86 + ((b * 37 + t * 19) % 10) * 0.032;
      const bLen = tier.r * lenVar;
      const bW = tier.width * lenVar;
      const bH = tier.thick;
      const droop = tier.droop * lenVar;

      // Sculpted organic diamond bough frond (8 verts, 8 tris per bough -> ultra-lean 60 FPS instancing!)
      const bough = new THREE.OctahedronGeometry(1, 0);
      const pos = bough.getAttribute('position') as THREE.BufferAttribute;
      const cols = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        const vz = pos.getZ(i);
        // Stretch outward along +Z (0 near trunk -> bLen at feathered outer tip)
        const outT = (vz + 1) * 0.5;
        const tipCurveY = -droop * outT * outT + Math.max(0, outT - 0.72) * 0.22;
        const px = vx * bW * (0.45 + 0.55 * (1 - outT * 0.45));
        const py = vy * bH * (1.0 - outT * 0.48) + tipCurveY;
        const pz = outT * bLen;
        pos.setXYZ(i, px, py, pz);

        // Shaded core near trunk, warmer sunlit outer needles & upper crown tips
        const tipLight = 0.66 + outT * 0.42 + (vy > 0 ? 0.1 : -0.08);
        const rShade = Math.min(1.18, tier.ao * tipLight * (1.0 + outT * 0.06));
        const gShade = Math.min(1.16, tier.ao * tipLight * (1.0 + outT * 0.04));
        const bShade = Math.min(1.12, tier.ao * tipLight * 0.94);
        cols[i * 3] = rShade;
        cols[i * 3 + 1] = gShade;
        cols[i * 3 + 2] = bShade;
      }
      bough.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      bough.rotateY(ang);
      bough.translate(0, tier.y + ((b % 2) - 0.5) * 0.16, 0);
      bough.computeVertexNormals();
      parts.push(bough);
    }
  }

  // Organic jagged spire leader at apex
  const leader = new THREE.ConeGeometry(0.32, 1.35, 6, 1);
  const lPos = leader.getAttribute('position') as THREE.BufferAttribute;
  const lCols = new Float32Array(lPos.count * 3);
  for (let i = 0; i < lPos.count; i++) {
    const ny = (lPos.getY(i) + 0.675) / 1.35;
    const s = 0.9 + ny * 0.22;
    lCols[i * 3] = s * 1.04;
    lCols[i * 3 + 1] = s * 1.02;
    lCols[i * 3 + 2] = s * 0.92;
  }
  leader.setAttribute('color', new THREE.BufferAttribute(lCols, 3));
  leader.translate(0, 7.95, 0);
  leader.computeVertexNormals();
  parts.push(leader);

  return mergeSimpleGeometries(parts);
}

/** Organic multi-lobed Alpine Bush / Mountain Scrub geometry (InstancedMesh çalılar) */
function buildOrganicBushGeometry(): THREE.BufferGeometry {
  const puffs = [
    { x: 0, y: 0.45, z: 0, rx: 0.78, ry: 0.56, rz: 0.78, shade: 0.98 },
    { x: 0.48, y: 0.34, z: 0.28, rx: 0.54, ry: 0.44, rz: 0.54, shade: 0.88 },
    { x: -0.45, y: 0.36, z: -0.24, rx: 0.52, ry: 0.42, rz: 0.56, shade: 0.90 },
    { x: 0.12, y: 0.68, z: -0.14, rx: 0.48, ry: 0.38, rz: 0.48, shade: 1.08 },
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
      const bump = 1 + Math.sin(vx * 3.5 + p) * 0.14 + Math.cos(vz * 4 - vy * 2) * 0.1;
      pos.setXYZ(i, vx * pf.rx * bump + pf.x, vy * pf.ry * bump + pf.y, vz * pf.rz * bump + pf.z);
      const s = pf.shade * (0.74 + (vy + 1) * 0.18);
      cols[i * 3] = s * 1.03;
      cols[i * 3 + 1] = s;
      cols[i * 3 + 2] = s * 0.92;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    geo.computeVertexNormals();
    parts.push(geo);
  }
  return mergeSimpleGeometries(parts);
}

/** Sun-kissed roadside dry grass / wild alpine sedge tuft (fanned blades, 1 draw call instanced) */
function buildDryGrassTuftGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const blades = 7;
  for (let i = 0; i < blades; i++) {
    const ang = (i / blades) * Math.PI * 2 + (i % 2) * 0.28;
    const h = 0.42 + (i % 3) * 0.16;
    const lean = 0.22 + (i % 4) * 0.1;
    const w = 0.085;
    const blade = new THREE.ConeGeometry(w, h, 3, 1);
    const pos = blade.getAttribute('position') as THREE.BufferAttribute;
    const cols = new Float32Array(pos.count * 3);
    for (let v = 0; v < pos.count; v++) {
      const vy = pos.getY(v);
      const t = (vy + h * 0.5) / h;
      pos.setY(v, vy + h * 0.5);
      pos.setZ(v, pos.getZ(v) + t * t * lean);
      // Shaded roots -> golden dry tips
      const shade = 0.56 + t * 0.54;
      cols[v * 3] = shade * 1.08;
      cols[v * 3 + 1] = shade * 1.0;
      cols[v * 3 + 2] = shade * 0.78;
    }
    blade.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    blade.rotateY(ang);
    blade.translate(Math.cos(ang) * 0.09, 0, Math.sin(ang) * 0.09);
    blade.computeVertexNormals();
    parts.push(blade);
  }
  return mergeSimpleGeometries(parts);
}

/** Angular fractured alpine granite boulder with stratified rock facets & subtle AO */
function buildCraggyBoulderGeometry(): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(0.96, 1);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const cols = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const strata = Math.sin(y * 5.2 + x * 2.4) * 0.11;
    const crag = 1.0 + Math.cos(x * 3.1 - z * 2.8) * 0.16 + strata;
    const flatBottom = y < -0.35 ? -0.35 + (y + 0.35) * 0.45 : y;
    pos.setXYZ(i, x * crag, flatBottom * (0.86 + strata * 0.4), z * crag);
    const ao = 0.68 + Math.max(0, y + 0.5) * 0.28 + strata * 0.4;
    cols[i * 3] = Math.min(1.12, ao * 1.04);
    cols[i * 3 + 1] = Math.min(1.1, ao * 0.99);
    cols[i * 3 + 2] = Math.min(1.06, ao * 0.93);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  return geo;
}

/** Natural multi-stone roadside shoulder gravel / scree rock pile (InstancedMesh along banket) */
function buildGravelClusterGeometry(): THREE.BufferGeometry {
  const stones = [
    { x: 0.0, y: 0.07, z: 0.0, sx: 0.26, sy: 0.14, sz: 0.22, ry: 0.4 },
    { x: 0.28, y: 0.05, z: 0.16, sx: 0.17, sy: 0.11, sz: 0.16, ry: 1.9 },
    { x: -0.24, y: 0.06, z: 0.22, sx: 0.19, sy: 0.12, sz: 0.18, ry: 3.1 },
    { x: 0.12, y: 0.04, z: -0.26, sx: 0.14, sy: 0.09, sz: 0.15, ry: 5.0 },
  ];
  const parts: THREE.BufferGeometry[] = [];
  for (let s = 0; s < stones.length; s++) {
    const st = stones[s];
    const g = new THREE.DodecahedronGeometry(1, 0);
    g.scale(st.sx, st.sy, st.sz);
    g.rotateY(st.ry);
    g.translate(st.x, st.y, st.z);
    const cnt = g.getAttribute('position').count;
    const cols = new Float32Array(cnt * 3);
    const shade = 0.78 + (s % 3) * 0.11;
    for (let i = 0; i < cnt; i++) {
      cols[i * 3] = shade * 1.03;
      cols[i * 3 + 1] = shade * 0.98;
      cols[i * 3 + 2] = shade * 0.91;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    g.computeVertexNormals();
    parts.push(g);
  }
  return mergeSimpleGeometries(parts);
}

/** Profiled galvanized W-beam steel guardrail segment (top/bottom ribs + center groove) */
function buildWBeamGuardrailGeometry(length: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const topRib = new THREE.BoxGeometry(0.11, 0.095, length);
  topRib.translate(0.025, 0.76, 0);
  const centerWeb = new THREE.BoxGeometry(0.065, 0.13, length);
  centerWeb.translate(-0.015, 0.66, 0);
  const botRib = new THREE.BoxGeometry(0.11, 0.095, length);
  botRib.translate(0.025, 0.56, 0);
  parts.push(topRib, centerWeb, botRib);
  return mergeSimpleGeometries(parts);
}

/** European alpine roadside reflective delineator bollard (reflektörlü yol babası) */
function buildReflectiveBollardGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  const body = new THREE.BoxGeometry(0.11, 0.92, 0.055);
  body.translate(0, 0.46, 0);
  const bCnt = body.getAttribute('position').count;
  const bCols = new Float32Array(bCnt * 3);
  for (let i = 0; i < bCnt; i++) {
    bCols[i * 3] = 0.86;
    bCols[i * 3 + 1] = 0.85;
    bCols[i * 3 + 2] = 0.82;
  }
  body.setAttribute('color', new THREE.BufferAttribute(bCols, 3));
  parts.push(body);

  const cap = new THREE.BoxGeometry(0.116, 0.18, 0.06);
  cap.translate(0, 0.86, 0);
  const cCnt = cap.getAttribute('position').count;
  const cCols = new Float32Array(cCnt * 3);
  for (let i = 0; i < cCnt; i++) {
    cCols[i * 3] = 0.14;
    cCols[i * 3 + 1] = 0.15;
    cCols[i * 3 + 2] = 0.17;
  }
  cap.setAttribute('color', new THREE.BufferAttribute(cCols, 3));
  parts.push(cap);

  const reflector = new THREE.BoxGeometry(0.122, 0.12, 0.064);
  reflector.translate(0, 0.72, 0);
  const rCnt = reflector.getAttribute('position').count;
  const rCols = new Float32Array(rCnt * 3);
  for (let i = 0; i < rCnt; i++) {
    rCols[i * 3] = 1.0;
    rCols[i * 3 + 1] = 0.52;
    rCols[i * 3 + 2] = 0.12;
  }
  reflector.setAttribute('color', new THREE.BufferAttribute(rCols, 3));
  parts.push(reflector);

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

// 5 biome vertex color multipliers tuned for world-space slope PBR shading (balanced & warm — zero crushing!)
const BIOME_TINTS_LEFT: readonly [number, number, number][] = [
  [0.95, 0.98, 0.90], // Vadi Ormanı: lush warm moss & alpine stone
  [1.04, 0.97, 0.89], // Kayalık Geçit: sunlit warm brown-grey granite
  [0.88, 0.94, 0.86], // Sık Çam Ormanı: shaded conifer slope
  [1.00, 0.96, 0.92], // Sarp Kayalık: weathered alpine crag
  [1.05, 1.04, 1.02], // Sisli Zirve: golden mist-washed ridge
];
const BIOME_TINTS_RIGHT: readonly [number, number, number][] = [
  [0.92, 0.96, 0.88], // Vadi Ormanı timbered valley
  [1.02, 0.96, 0.88], // Kayalık Geçit rocky ravine
  [0.86, 0.93, 0.84], // Sık Çam Ormanı deep forest ravine
  [0.97, 0.94, 0.90], // Sarp Kayalık sheer cliff abyss
  [1.03, 1.02, 1.00], // Sisli Zirve misty summit drop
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

// ==================== LAYERED ATMOSPHERIC PANORAMA PEAKS ====================
interface PeakSpec {
  angle: number;
  dist: number;
  radius: number;
  height: number;
  baseY: number;
  tier: 0 | 1 | 2;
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
  // Layer 0: Mid-distance timbered foothills fading gently into warm valley haze
  for (let i = 0; i < 18; i++) {
    const angle = (i / 18) * Math.PI * 2 + (rng() - 0.5) * 0.16;
    peaks.push({
      angle,
      dist: 138 + rng() * 34,
      radius: 40 + rng() * 28,
      height: 30 + rng() * 26,
      baseY: -36,
      tier: 0,
    });
  }
  // Layer 1: Far rocky alpine ridges catching golden hour light
  for (let i = 0; i < 20; i++) {
    const angle = (i / 20) * Math.PI * 2 + (rng() - 0.5) * 0.14;
    peaks.push({
      angle,
      dist: 186 + rng() * 44,
      radius: 48 + rng() * 34,
      height: 54 + rng() * 44,
      baseY: -36,
      tier: 1,
    });
  }
  // Layer 2: Ultra-distant hazy sierra peaks dissolving softly into the #D8C5B0 atmospheric fog
  for (let i = 0; i < 18; i++) {
    const angle = (i / 18) * Math.PI * 2 + (rng() - 0.5) * 0.12;
    peaks.push({
      angle,
      dist: 242 + rng() * 46,
      radius: 56 + rng() * 40,
      height: 76 + rng() * 54,
      baseY: -38,
      tier: 2,
    });
  }
  return peaks;
}

function buildAlpinePeakGeometry(tier: 0 | 1 | 2): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(1, 1, 10, 4, true);
  geo.translate(0, 0.5, 0);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (y > 0.04 && y < 0.98) {
      const ang = Math.atan2(z, x);
      const ridge =
        1.0 +
        Math.sin(ang * 3 + y * 4.2 + tier) * 0.18 +
        Math.cos(ang * 5 - y * 3.5) * 0.11;
      pos.setX(i, x * ridge);
      pos.setZ(i, z * ridge);
    }
    // Natural aerial perspective: warm sunlit limestone/olive mid-range -> misty pale ridges in distance (zero black silhouettes!)
    if (tier === 0) {
      if (y > 0.62) tmp.set('#7a7868');
      else if (y > 0.30) tmp.set('#626d58');
      else tmp.set('#556150');
    } else if (tier === 1) {
      if (y > 0.74) tmp.set('#dfd4c3');
      else if (y > 0.44) tmp.set('#968b7d');
      else tmp.set('#787a70');
    } else {
      if (y > 0.68) tmp.set('#e6d9c7');
      else if (y > 0.36) tmp.set('#b8aa9b');
      else tmp.set('#9c968d');
    }
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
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
  const roadTex = useMemo(() => cachedMountainTex('mt4_road', buildTrailRoadTexture), []);
  const centerDashTex = useMemo(() => cachedMountainTex('mt4_center_dash', buildCenterDashTexture), []);
  const edgeLineTex = useMemo(() => cachedMountainTex('mt4_edge_line', buildEdgeLineTexture), []);
  const sunGlareTex = useMemo(() => cachedMountainTex('mt4_sun_glare', buildSunGlareTexture), []);
  const roadRoughTex = useMemo(() => cachedMountainTex('mt5_road_rough', buildTrailRoadRoughnessTexture), []);
  const roadBumpTex = useMemo(() => cachedMountainTex('mt4_road_bump', buildTrailRoadBumpTexture), []);
  const roadNormalTex = useMemo(() => cachedMountainTex('mt4_road_normal', buildTrailRoadNormalTexture), []);
  const rockDetailTex = useMemo(() => cachedMountainTex('mt4_rock_detail', buildFracturedRockDetailTexture), []);
  const spruceBarkTex = useMemo(() => cachedMountainTex('mt4_spruce_bark', buildSpruceBarkTexture), []);
  const pineNeedleTex = useMemo(() => cachedMountainTex('mt4_pine_needle', buildPineFoliageTexture), []);
  const rockTunnelTex = useMemo(() => cachedMountainTex('mt2_rock_tunnel', buildRockTunnelTexture), []);
  const checkeredTex = useMemo(() => cachedMountainTex('mt2_checkered', buildCheckeredFlagTexture), []);
  const parkingTex = useMemo(() => cachedMountainTex('mt2_plaza', buildParkingPlazaTexture), []);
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
  const grassRef = useRef<THREE.InstancedMesh>(null);
  const gravelRef = useRef<THREE.InstancedMesh>(null);
  const bollardsRef = useRef<THREE.InstancedMesh>(null);
  const railBeamsRef = useRef<THREE.InstancedMesh>(null);
  const railPostsRef = useRef<THREE.InstancedMesh>(null);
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
    const spruceTrunkGeo = buildSpruceTrunkWithDeadBranchesGeometry();
    const spruceCrownGeo = buildRealisticSpruceCrownGeometry();
    const bushGeo = buildOrganicBushGeometry();
    const grassGeo = buildDryGrassTuftGeometry();
    const boulderGeo = buildCraggyBoulderGeometry();
    const gravelGeo = buildGravelClusterGeometry();
    const bollardGeo = buildReflectiveBollardGeometry();

    // Sharp-curve outside corrugated galvanized steel W-beam guardrail segment & I-post
    const railBeamGeo = buildWBeamGuardrailGeometry(SHARP_RAIL_STEP_M + 0.16);
    const railPostGeo = new THREE.BoxGeometry(0.11, 0.86, 0.11);
    railPostGeo.translate(0, 0.43, 0);

    const moteGeo = new THREE.OctahedronGeometry(1, 0);
    const peakGeoTier0 = buildAlpinePeakGeometry(0);
    const peakGeoTier1 = buildAlpinePeakGeometry(1);
    const peakGeoTier2 = buildAlpinePeakGeometry(2);
    const chevronPostGeo = new THREE.CylinderGeometry(0.04, 0.045, 1.25, 6);
    const chevronBoardGeo = new THREE.PlaneGeometry(0.86, 0.86);

    // 1-draw-call Procedural Golden Hour Sky Dome with integrated translucent horizon clouds
    const skyMat = new THREE.ShaderMaterial({
      vertexShader: MOUNTAIN_SKY_VERT,
      fragmentShader: MOUNTAIN_SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uZenithColor: { value: new THREE.Color('#4A6B94') },
        uMidSkyColor: { value: new THREE.Color('#8E9FB2') },
        uHorizonColor: { value: new THREE.Color('#E6CEB5') },
        uGroundFogColor: { value: new THREE.Color('#D8C5B0') },
        uSunGlowWarm: { value: new THREE.Color('#FFD59A') },
        uSunGlowDeep: { value: new THREE.Color('#FFA05E') },
        uSunDir: { value: GOLDEN_SUN_DIR.clone() },
        uTime: { value: 0 },
        uSunStrength: { value: 1.0 },
        uCloudOpacity: { value: 0.56 },
      },
    });

    // Shared uniforms for GPU wind sway & golden-hour subsurface/rim foliage lighting
    const foliageUniforms: FoliageShaderUniforms = {
      uTime: { value: 0 },
      uSunDir: { value: GOLDEN_SUN_DIR.clone() },
      uRimStrength: { value: 1.0 },
      uWindAmp: { value: 1.0 },
    };

    // World-space slope-based triplanar terrain PBR material (zero vertical UV stretching!)
    const terrainUniforms: TerrainSlopeUniforms = {
      uRockDetailMap: { value: rockDetailTex },
      uSnowMix: { value: 0 },
    };
    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      color: '#ffffff',
      roughness: 0.92,
      metalness: 0.0,
      side: THREE.FrontSide,
    });
    applySlopeTerrainShader(terrainMat, terrainUniforms);

    const spruceTrunkMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('bark', { includeAlbedo: false }),
      map: spruceBarkTex ?? undefined,
      color: '#cbb8a4',
      roughness: 0.92,
      metalness: 0.0,
    });
    const spruceCrownMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('foliage', { includeAlbedo: false, useBumpInsteadOfNormal: true }),
      map: pineNeedleTex ?? undefined,
      vertexColors: true,
      color: '#ffffff',
      roughness: 0.86,
      metalness: 0.0,
    });
    applyFoliageWindRimShader(spruceCrownMat, foliageUniforms, 0.14, 7.6, 'mt_spruce_wind_rim_v1');

    const bushMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('foliage', { useBumpInsteadOfNormal: true }),
      vertexColors: true,
      color: '#ffffff',
      roughness: 0.88,
      metalness: 0.0,
      flatShading: true,
    });
    applyFoliageWindRimShader(bushMat, foliageUniforms, 0.06, 1.1, 'mt_bush_wind_rim_v1');

    const grassMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('foliage', { useBumpInsteadOfNormal: true }),
      vertexColors: true,
      color: '#ffffff',
      roughness: 0.9,
      metalness: 0.0,
      flatShading: true,
    });
    applyFoliageWindRimShader(grassMat, foliageUniforms, 0.085, 0.65, 'mt_grass_wind_rim_v1');

    const boulderMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('stone', { useBumpInsteadOfNormal: true }),
      vertexColors: true,
      color: '#ffffff',
      roughness: 0.92,
      metalness: 0.0,
      flatShading: true,
    });
    const gravelMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('earth', { useBumpInsteadOfNormal: true }),
      vertexColors: true,
      color: '#9b8d7d',
      roughness: 0.94,
      metalness: 0.0,
      flatShading: true,
    });
    const bollardMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('plastic'),
      vertexColors: true,
      color: '#ffffff',
      roughness: 0.48,
      metalness: 0.02,
    });
    const guardrailMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('metal'),
      color: '#bcc3cc',
      roughness: 0.28,
      metalness: 0.85,
    });
    const darkSteelMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('metal'),
      color: '#3c434d',
      roughness: 0.3,
      metalness: 0.85,
    });
    const stonePillarMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('stone'),
      color: '#756e66',
      roughness: 0.92,
      metalness: 0.0,
    });
    const rockTunnelMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('stone', { includeAlbedo: false }),
      map: rockTunnelTex ?? undefined,
      color: '#726c66',
      roughness: 0.92,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    const tunnelGlowMat = new THREE.MeshStandardMaterial({
      color: '#ffe8bc',
      emissive: '#ffb84d',
      emissiveIntensity: 2.6,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    const moteMat = new THREE.MeshBasicMaterial({
      color: '#ffe8ba',
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const peakMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('stone', { useBumpInsteadOfNormal: true }),
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.0,
      flatShading: true,
      fog: true,
    });
    const chevronMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('painted_metal', { includeAlbedo: false, useBumpInsteadOfNormal: true }),
      map: chevronTex ?? undefined,
      roughness: 0.34,
      metalness: 0.25,
      side: THREE.DoubleSide,
    });
    const checkeredMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('concrete', { includeAlbedo: false, useBumpInsteadOfNormal: true }),
      map: checkeredTex ?? undefined,
      roughness: 0.72,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    const plazaMat = new THREE.MeshStandardMaterial({
      ...getPbrProps('concrete', { includeAlbedo: false, useBumpInsteadOfNormal: true }),
      map: parkingTex ?? undefined,
      roughness: 0.88,
      metalness: 0.0,
    });
    const sunGlareCoreMat = new THREE.SpriteMaterial({
      map: sunGlareTex ?? undefined,
      color: '#ffe0a4',
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    });
    const sunGlareStreakMat = new THREE.SpriteMaterial({
      map: sunGlareTex ?? undefined,
      color: '#ffae66',
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    });

    return {
      spruceTrunkGeo,
      spruceCrownGeo,
      bushGeo,
      grassGeo,
      boulderGeo,
      gravelGeo,
      bollardGeo,
      railBeamGeo,
      railPostGeo,
      moteGeo,
      peakGeoTier0,
      peakGeoTier1,
      peakGeoTier2,
      chevronPostGeo,
      chevronBoardGeo,
      skyMat,
      foliageUniforms,
      terrainUniforms,
      terrainMat,
      spruceTrunkMat,
      spruceCrownMat,
      bushMat,
      grassMat,
      boulderMat,
      gravelMat,
      bollardMat,
      guardrailMat,
      darkSteelMat,
      stonePillarMat,
      rockTunnelMat,
      tunnelGlowMat,
      moteMat,
      peakMat,
      chevronMat,
      checkeredMat,
      plazaMat,
      sunGlareCoreMat,
      sunGlareStreakMat,
    };
  }, [rockDetailTex, spruceBarkTex, pineNeedleTex, rockTunnelTex, chevronTex, checkeredTex, parkingTex, sunGlareTex]);

  // Synchronize sky dome, terrain snow & golden-hour foliage backlighting with weather & time-of-day
  useEffect(() => {
    const u = assets.skyMat.uniforms;
    if (nightMode) {
      u.uZenithColor.value.set('#071022');
      u.uMidSkyColor.value.set('#10203a');
      u.uHorizonColor.value.set('#1a2b46');
      u.uGroundFogColor.value.set('#0a1426');
      u.uSunStrength.value = 0.0;
      u.uCloudOpacity.value = 0.22;
      assets.foliageUniforms.uRimStrength.value = 0.05;
    } else if (weatherMode === 'fog') {
      u.uZenithColor.value.set('#6e8298');
      u.uMidSkyColor.value.set('#9da6af');
      u.uHorizonColor.value.set('#d2c4b4');
      u.uGroundFogColor.value.set('#c5b8aa');
      u.uSunStrength.value = 0.42;
      u.uCloudOpacity.value = 0.72;
      assets.foliageUniforms.uRimStrength.value = 0.45;
    } else if (weatherMode === 'rain') {
      u.uZenithColor.value.set('#46586e');
      u.uMidSkyColor.value.set('#738291');
      u.uHorizonColor.value.set('#a8a7a4');
      u.uGroundFogColor.value.set('#969ba2');
      u.uSunStrength.value = 0.25;
      u.uCloudOpacity.value = 0.80;
      assets.foliageUniforms.uRimStrength.value = 0.25;
    } else if (weatherMode === 'snow') {
      u.uZenithColor.value.set('#567498');
      u.uMidSkyColor.value.set('#9bb0c6');
      u.uHorizonColor.value.set('#e2dad0');
      u.uGroundFogColor.value.set('#cfd6de');
      u.uSunStrength.value = 0.78;
      u.uCloudOpacity.value = 0.64;
      assets.foliageUniforms.uRimStrength.value = 0.75;
    } else {
      // Signature Forza Horizon Golden Hour alpine palette (#FFD59A -> #FFA05E, #E6CEB5, #4A6B94)
      u.uZenithColor.value.set('#4A6B94');
      u.uMidSkyColor.value.set(isSunset ? '#988b98' : '#8D9FB2');
      u.uHorizonColor.value.set('#E6CEB5');
      u.uGroundFogColor.value.set('#D8C5B0');
      u.uSunGlowWarm.value.set('#FFD59A');
      u.uSunGlowDeep.value.set('#FFA05E');
      u.uSunStrength.value = isSunset ? 1.15 : 1.0;
      u.uCloudOpacity.value = 0.56;
      assets.foliageUniforms.uRimStrength.value = isSunset ? 1.2 : 1.0;
    }
    assets.terrainUniforms.uSnowMix.value = weatherMode === 'snow' ? 0.82 : 0.0;
    assets.foliageUniforms.uWindAmp.value = weatherMode === 'rain' ? 1.45 : 1.0;
    const glareMult = nightMode
      ? 0
      : weatherMode === 'rain'
        ? 0.16
        : weatherMode === 'fog'
          ? 0.34
          : weatherMode === 'snow'
            ? 0.65
            : isSunset
              ? 1.15
              : 1.0;
    assets.sunGlareCoreMat.opacity = 0.76 * glareMult;
    assets.sunGlareStreakMat.opacity = 0.42 * glareMult;
  }, [assets, nightMode, weatherMode, isSunset]);

  // Pre-allocated natural alpine color palettes (pines, shrubs, dry grass & warm fractured stone)
  const palettes = useMemo(
    () => ({
      spruce: [
        new THREE.Color('#426140'), // natural deep alpine pine
        new THREE.Color('#537348'), // sunlit conifer green
        new THREE.Color('#667749'), // warm olive mountain spruce
        new THREE.Color('#78734b'), // dry golden-olive pine needles
        new THREE.Color('#3b5949'), // cool alpine blue-spruce
      ],
      bush: [
        new THREE.Color('#4a5f3b'),
        new THREE.Color('#626e41'),
        new THREE.Color('#766c44'),
        new THREE.Color('#54643f'),
      ],
      grass: [
        new THREE.Color('#9a8954'), // sun-dried golden meadow straw
        new THREE.Color('#807a49'), // warm olive dry grass
        new THREE.Color('#ad955c'), // sunlit golden wild sedge
        new THREE.Color('#6b7444'), // sage scrub tuft
      ],
      rock: [
        new THREE.Color('#7a6e62'), // warm alpine brown-grey granite
        new THREE.Color('#69635c'), // weathered slate crag
        new THREE.Color('#8a7d6f'), // sunlit warm limestone
        new THREE.Color('#5e5851'), // shaded fractured shale
      ],
    }),
    [],
  );

  // Seed initial instanced mesh colors so colors exist before first stream pass
  useEffect(() => {
    if (spruceCrownsRef.current) {
      for (let i = 0; i < MAX_VISIBLE_SPRUCE; i++) {
        spruceCrownsRef.current.setColorAt(i, palettes.spruce[i % palettes.spruce.length]);
      }
      if (spruceCrownsRef.current.instanceColor) {
        spruceCrownsRef.current.instanceColor.needsUpdate = true;
      }
    }
    if (bushesRef.current) {
      for (let i = 0; i < MAX_VISIBLE_BUSHES; i++) {
        bushesRef.current.setColorAt(i, palettes.bush[i % palettes.bush.length]);
      }
      if (bushesRef.current.instanceColor) {
        bushesRef.current.instanceColor.needsUpdate = true;
      }
    }
    if (grassRef.current) {
      for (let i = 0; i < MAX_VISIBLE_GRASS; i++) {
        grassRef.current.setColorAt(i, palettes.grass[i % palettes.grass.length]);
      }
      if (grassRef.current.instanceColor) {
        grassRef.current.instanceColor.needsUpdate = true;
      }
    }
    if (bouldersRef.current) {
      for (let i = 0; i < MAX_VISIBLE_BOULDERS; i++) {
        bouldersRef.current.setColorAt(i, palettes.rock[i % palettes.rock.length]);
      }
      if (bouldersRef.current.instanceColor) {
        bouldersRef.current.instanceColor.needsUpdate = true;
      }
    }
    if (gravelRef.current) {
      for (let i = 0; i < MAX_VISIBLE_GRAVEL; i++) {
        gravelRef.current.setColorAt(i, palettes.rock[i % palettes.rock.length]);
      }
      if (gravelRef.current.instanceColor) {
        gravelRef.current.instanceColor.needsUpdate = true;
      }
    }
  }, [palettes]);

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
      assets.grassGeo.dispose();
      assets.boulderGeo.dispose();
      assets.gravelGeo.dispose();
      assets.bollardGeo.dispose();
      assets.railBeamGeo.dispose();
      assets.railPostGeo.dispose();
      assets.moteGeo.dispose();
      assets.peakGeoTier0.dispose();
      assets.peakGeoTier1.dispose();
      assets.peakGeoTier2.dispose();
      assets.chevronPostGeo.dispose();
      assets.chevronBoardGeo.dispose();
      assets.skyMat.dispose();
      assets.terrainMat.dispose();
      assets.spruceTrunkMat.dispose();
      assets.spruceCrownMat.dispose();
      assets.bushMat.dispose();
      assets.grassMat.dispose();
      assets.boulderMat.dispose();
      assets.gravelMat.dispose();
      assets.bollardMat.dispose();
      assets.guardrailMat.dispose();
      assets.darkSteelMat.dispose();
      assets.stonePillarMat.dispose();
      assets.rockTunnelMat.dispose();
      assets.tunnelGlowMat.dispose();
      assets.moteMat.dispose();
      assets.peakMat.dispose();
      assets.chevronMat.dispose();
      assets.checkeredMat.dispose();
      assets.plazaMat.dispose();
      assets.sunGlareCoreMat.dispose();
      assets.sunGlareStreakMat.dispose();
    };
  }, [curvedGeos, assets]);

  const lastRibbonSRef = useRef<number>(Number.NaN);
  const lastRibbonFacingRef = useRef<boolean>(true);
  const lastMtResetNonceRef = useRef<number>(-1);

  useFrame((state, delta) => {
    if (!active) return;
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const carS = liveDriveMotion.routeProgressMeters;
    const resetNonce = useConfiguratorStore.getState().highwayResetNonce;
    const s = scratchRef.current;

    // 1 single float upload per frame drives GPU sky cloud drift & foliage wind sway (0 CPU matrix churn!)
    assets.skyMat.uniforms.uTime.value = t;
    assets.foliageUniforms.uTime.value = t;

    // Orient visible 330 m world-space window toward actual car heading (so 180° U-turns still see 220 m ahead!)
    activeMountainRoute.sampleAtWorldS(carS, s);
    const facingForward =
      Math.sin(liveDriveMotion.heading) * Math.sin(s.heading) +
        Math.cos(liveDriveMotion.heading) * Math.cos(s.heading) >=
      0;
    const winMinS = Math.max(-100, carS - (facingForward ? 110 : 220));
    const winMaxS = Math.min(MOUNTAIN_FINISH_S + 100, carS + (facingForward ? 220 : 110));

    // Skip redundant 104-slice vertex/normal/GPU-buffer & instanced prop uploads until car moves >= 6.0 m!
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

      // 4. Stream unique non-repeating layered Alpine Pine / Spruce trees with varied aspect, lean & natural foliage tones
      const sTrunks = spruceTrunksRef.current;
      const sCrowns = spruceCrownsRef.current;
      if (sTrunks && sCrowns) {
        const trees = activeMountainRoute.trees;
        const spPal = palettes.spruce;
        let sCount = 0;
        const startIdx = lowerBoundByS(trees, winMinS);
        for (let i = startIdx; i < trees.length && sCount < MAX_VISIBLE_SPRUCE; i++) {
          const tr = trees[i];
          if (tr.s > winMaxS) break;
          activeMountainRoute.sampleAtWorldS(tr.s, s);
          const cosH = Math.cos(s.heading);
          const sinH = Math.sin(s.heading);
          const slopeY = sampleMountainSlopeY(tr.xOffset, tr.s, s.bank) - 0.42;
          const widthVar = 0.88 + ((Math.abs(Math.sin(tr.s * 0.73)) * 10) % 1) * 0.28;
          const heightVar = 0.90 + ((Math.abs(Math.cos(tr.s * 0.41)) * 10) % 1) * 0.26;
          _dummy.position.set(s.x + cosH * tr.xOffset, s.y + slopeY, s.z - sinH * tr.xOffset);
          _dummy.rotation.set(tr.tiltX, tr.rotY, tr.tiltZ);
          _dummy.scale.set(tr.scale * widthVar, tr.scale * heightVar, tr.scale * widthVar);
          _dummy.updateMatrix();
          sTrunks.setMatrixAt(sCount, _dummy.matrix);
          sCrowns.setMatrixAt(sCount, _dummy.matrix);
          sCrowns.setColorAt(sCount, spPal[(tr.colorIdx + (i % 2)) % spPal.length]);
          sCount++;
        }
        for (let i = sCount; i < MAX_VISIBLE_SPRUCE; i++) {
          sTrunks.setMatrixAt(i, _zeroMatrix);
          sCrowns.setMatrixAt(i, _zeroMatrix);
        }
        sTrunks.instanceMatrix.needsUpdate = true;
        sCrowns.instanceMatrix.needsUpdate = true;
        if (sCrowns.instanceColor) sCrowns.instanceColor.needsUpdate = true;
      }

      // 5. Stream unique fractured granite boulders & rocky outcrops at fixed 3D WORLD coordinates
      const boulderMesh = bouldersRef.current;
      if (boulderMesh) {
        const boulders = activeMountainRoute.boulders;
        const rkPal = palettes.rock;
        let count = 0;
        const startIdx = lowerBoundByS(boulders, winMinS);
        for (let i = startIdx; i < boulders.length && count < MAX_VISIBLE_BOULDERS; i++) {
          const b = boulders[i];
          if (b.s > winMaxS) break;
          activeMountainRoute.sampleAtWorldS(b.s, s);
          const cosH = Math.cos(s.heading);
          const sinH = Math.sin(s.heading);
          const slopeY = sampleMountainSlopeY(b.xOffset, b.s, s.bank) + b.sy * 0.16;
          _dummy.position.set(s.x + cosH * b.xOffset, s.y + slopeY, s.z - sinH * b.xOffset);
          _dummy.rotation.set(b.rotY * 0.35, b.rotY, b.rotY * 0.2);
          _dummy.scale.set(b.sx, b.sy, b.sz);
          _dummy.updateMatrix();
          boulderMesh.setMatrixAt(count, _dummy.matrix);
          boulderMesh.setColorAt(count, rkPal[b.colorIdx % rkPal.length]);
          count++;
        }
        for (let i = count; i < MAX_VISIBLE_BOULDERS; i++) {
          boulderMesh.setMatrixAt(i, _zeroMatrix);
        }
        boulderMesh.instanceMatrix.needsUpdate = true;
        if (boulderMesh.instanceColor) boulderMesh.instanceColor.needsUpdate = true;
      }

      // 6. Stream organic Alpine Bushes / Çalılar at fixed 3D WORLD coordinates
      const bushMesh = bushesRef.current;
      if (bushMesh) {
        const bushes = activeMountainRoute.bushes;
        const buPal = palettes.bush;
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
          bushMesh.setMatrixAt(count, _dummy.matrix);
          bushMesh.setColorAt(count, buPal[bu.colorIdx % buPal.length]);
          count++;
        }
        for (let i = count; i < MAX_VISIBLE_BUSHES; i++) {
          bushMesh.setMatrixAt(i, _zeroMatrix);
        }
        bushMesh.instanceMatrix.needsUpdate = true;
        if (bushMesh.instanceColor) bushMesh.instanceColor.needsUpdate = true;
      }

      // 6b. Stream roadside sun-dried grass & wild alpine scrub tufts (fixed deterministic world-S grid)
      const grassMesh = grassRef.current;
      if (grassMesh) {
        const grPal = palettes.grass;
        let gCount = 0;
        const stepG = 3.2;
        const startG = Math.max(-40, Math.floor(winMinS / stepG) * stepG);
        const endG = Math.min(MOUNTAIN_FINISH_S - 18, winMaxS - 4);
        for (let gs = startG; gs <= endG && gCount < MAX_VISIBLE_GRASS; gs += stepG) {
          if (Math.abs(gs) < 12) continue;
          if (gs >= MOUNTAIN_TUNNEL_START_S - 8 && gs <= MOUNTAIN_TUNNEL_END_S + 8) continue;
          activeMountainRoute.sampleAtWorldS(gs, s);
          const cosH = Math.cos(s.heading);
          const sinH = Math.sin(s.heading);

          for (let side = -1; side <= 1 && gCount < MAX_VISIBLE_GRASS; side += 2) {
            const h1 = Math.sin(gs * 12.9898 + side * 78.233) * 43758.5453;
            const r1 = h1 - Math.floor(h1);
            if (r1 < 0.24) continue;
            const h2 = Math.sin(gs * 39.346 + side * 11.135) * 24634.6345;
            const r2 = h2 - Math.floor(h2);
            const lat = side * (MOUNTAIN_ROAD_EDGE_X - 0.04 + r2 * r2 * 3.85);
            const slopeY = sampleMountainSlopeY(lat, gs, s.bank) - 0.05;
            const sc = 0.72 + r1 * 0.85;
            _dummy.position.set(s.x + cosH * lat, s.y + slopeY, s.z - sinH * lat);
            _dummy.rotation.set(0, r2 * Math.PI * 2, 0);
            _dummy.scale.set(sc * 1.15, sc * (0.85 + r2 * 0.55), sc * 1.15);
            _dummy.updateMatrix();
            grassMesh.setMatrixAt(gCount, _dummy.matrix);
            grassMesh.setColorAt(gCount, grPal[Math.floor(r2 * grPal.length) % grPal.length]);
            gCount++;
          }
        }
        for (let i = gCount; i < MAX_VISIBLE_GRASS; i++) {
          grassMesh.setMatrixAt(i, _zeroMatrix);
        }
        grassMesh.instanceMatrix.needsUpdate = true;
        if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
      }

      // 6c. Stream roadside shoulder gravel stones & scree rock piles hugging the banket edge
      const gravelMesh = gravelRef.current;
      if (gravelMesh) {
        const rkPal = palettes.rock;
        let rCount = 0;
        const stepR = 3.8;
        const startR = Math.max(-40, Math.floor(winMinS / stepR) * stepR);
        const endR = Math.min(MOUNTAIN_FINISH_S - 14, winMaxS - 4);
        for (let rs = startR; rs <= endR && rCount < MAX_VISIBLE_GRAVEL; rs += stepR) {
          if (Math.abs(rs) < 10) continue;
          if (rs >= MOUNTAIN_TUNNEL_START_S - 6 && rs <= MOUNTAIN_TUNNEL_END_S + 6) continue;
          activeMountainRoute.sampleAtWorldS(rs, s);
          const cosH = Math.cos(s.heading);
          const sinH = Math.sin(s.heading);

          for (let side = -1; side <= 1 && rCount < MAX_VISIBLE_GRAVEL; side += 2) {
            const h1 = Math.sin(rs * 27.141 + side * 53.719) * 31415.9265;
            const r1 = h1 - Math.floor(h1);
            if (r1 < 0.22) continue;
            const h2 = Math.sin(rs * 61.73 + side * 19.47) * 18231.112;
            const r2 = h2 - Math.floor(h2);
            const lat = side * (MOUNTAIN_ROAD_EDGE_X - 0.48 + r2 * 1.45);
            const slopeY = sampleMountainSlopeY(lat, rs, s.bank) - 0.03;
            const sc = 0.78 + r1 * 1.15;
            _dummy.position.set(s.x + cosH * lat, s.y + slopeY, s.z - sinH * lat);
            _dummy.rotation.set(0, r2 * Math.PI * 2, s.bank * 0.6);
            _dummy.scale.set(sc * 1.15, sc * 0.82, sc * 1.1);
            _dummy.updateMatrix();
            gravelMesh.setMatrixAt(rCount, _dummy.matrix);
            gravelMesh.setColorAt(rCount, rkPal[Math.floor(r1 * rkPal.length) % rkPal.length]);
            rCount++;
          }
        }
        for (let i = rCount; i < MAX_VISIBLE_GRAVEL; i++) {
          gravelMesh.setMatrixAt(i, _zeroMatrix);
        }
        gravelMesh.instanceMatrix.needsUpdate = true;
        if (gravelMesh.instanceColor) gravelMesh.instanceColor.needsUpdate = true;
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

      // 9. Corrugated Steel W-Beam Guardrails on OUTSIDE of sharp curves (fixed 3D world grid!)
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
          _dummy.scale.set(outsideSign, 1, 1);
          _dummy.updateMatrix();
          beamMesh.setMatrixAt(railCount, _dummy.matrix);
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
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

      // 9b. Reflective Alpine Road Bollards (Reflektörlü Yol Babaları) along both outer shoulders
      const bollardMesh = bollardsRef.current;
      if (bollardMesh) {
        let bCount = 0;
        const startBolS = Math.max(16, Math.floor(winMinS / BOLLARD_SPACING_M) * BOLLARD_SPACING_M);
        const endBolS = Math.min(MOUNTAIN_FINISH_S - 20, winMaxS - 6);
        for (
          let targetWorldS = startBolS;
          targetWorldS <= endBolS && bCount < MAX_VISIBLE_BOLLARDS;
          targetWorldS += BOLLARD_SPACING_M
        ) {
          if (
            targetWorldS >= MOUNTAIN_TUNNEL_START_S - 8 &&
            targetWorldS <= MOUNTAIN_TUNNEL_END_S + 8
          ) {
            continue;
          }
          activeMountainRoute.sampleAtWorldS(targetWorldS, s);
          const sharp = isSharpMountainCurve(s.curvature);
          const guardSide = sharp ? getOutsideCurveSide(s.curvature) : 0;
          const cosH = Math.cos(s.heading);
          const sinH = Math.sin(s.heading);
          const cosB = Math.cos(s.bank);
          const sinB = Math.sin(s.bank);

          for (let side = -1; side <= 1 && bCount < MAX_VISIBLE_BOLLARDS; side += 2) {
            if (sharp && side === guardSide) continue;
            const bolX = side * (MOUNTAIN_ROAD_EDGE_X - 0.14);
            _dummy.position.set(
              s.x + cosH * bolX * cosB,
              s.y + bolX * sinB - 0.02,
              s.z - sinH * bolX * cosB,
            );
            _dummy.rotation.order = 'YXZ';
            _dummy.rotation.set(0, s.heading, s.bank * 0.4);
            _dummy.scale.set(1, 1, 1);
            _dummy.updateMatrix();
            bollardMesh.setMatrixAt(bCount++, _dummy.matrix);
          }
        }
        for (let i = bCount; i < MAX_VISIBLE_BOLLARDS; i++) {
          bollardMesh.setMatrixAt(i, _zeroMatrix);
        }
        bollardMesh.instanceMatrix.needsUpdate = true;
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

    // 2. Keep 360° Golden Hour Sky Dome & Layered Mountain Panorama anchored at true vehicle eye height
    if (panoramaRef.current) {
      panoramaRef.current.rotation.y = 0;
      panoramaRef.current.position.set(
        liveDriveMotion.x,
        liveDriveMotion.y,
        liveDriveMotion.z,
      );
    }

    // 11. Floating sunlit alpine dust / golden haze motes wrapped cleanly around vehicle world pos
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
      {/* Procedural Golden Hour Sky Dome (with integrated horizon clouds), Additive Sun Glare & 3-Layer Atmospheric Peaks */}
      <group ref={panoramaRef}>
        <mesh material={assets.skyMat} renderOrder={-10} frustumCulled={false}>
          <sphereGeometry args={[320, 32, 20]} />
        </mesh>

        {/* Soft Multi-Layered Additive Sun Glare & Golden Anamorphic Valley Halo (0 FPS cost) */}
        {!nightMode && (
          <group
            position={[
              GOLDEN_SUN_DIR.x * 275,
              GOLDEN_SUN_DIR.y * 275,
              GOLDEN_SUN_DIR.z * 275,
            ]}
          >
            <sprite
              scale={[105, 105, 1]}
              material={assets.sunGlareCoreMat}
              renderOrder={-8}
              frustumCulled={false}
            />
            <sprite
              scale={[250, 96, 1]}
              material={assets.sunGlareStreakMat}
              renderOrder={-9}
              frustumCulled={false}
            />
          </group>
        )}

        {panoramaPeaks.map((pk, idx) => (
          <mesh
            key={`peak-${idx}`}
            geometry={
              pk.tier === 0
                ? assets.peakGeoTier0
                : pk.tier === 1
                  ? assets.peakGeoTier1
                  : assets.peakGeoTier2
            }
            material={assets.peakMat}
            position={[Math.sin(pk.angle) * pk.dist, pk.baseY, Math.cos(pk.angle) * pk.dist]}
            scale={[pk.radius, pk.height, pk.radius]}
            rotation={[0, pk.angle, 0]}
          />
        ))}
      </group>

      {/* Curved Winding 6.4 km Mountain Pass Asphalt & Co-Planar 1.4 m Shoulders (0.45 worn tracks / 0.88 dusty edges + normalMap!) */}
      <mesh geometry={curvedGeos.road} receiveShadow frustumCulled={false}>
        <meshStandardMaterial
          map={roadTex ?? undefined}
          roughnessMap={roadRoughTex ?? undefined}
          normalMap={roadNormalTex ?? undefined}
          normalScale={isWet ? WET_ROAD_NORMAL_SCALE : DRY_ROAD_NORMAL_SCALE}
          bumpMap={roadBumpTex ?? undefined}
          bumpScale={0.018}
          color={isWet ? '#9aa3ae' : '#ffffff'}
          roughness={isWet ? 0.24 : 1.0}
          metalness={isWet ? 0.24 : 0.04}
          envMapIntensity={isWet ? 1.55 : 0.88}
          side={THREE.FrontSide}
          polygonOffset={true}
          polygonOffsetFactor={1}
          polygonOffsetUnits={1}
        />
      </mesh>

      {/* Lifted 3D Road Markings (+0.022 m along local banked surface normal -> ZERO z-fighting!) */}
      <mesh geometry={curvedGeos.roadEdgeLines} receiveShadow frustumCulled={false}>
        <meshStandardMaterial
          map={edgeLineTex ?? undefined}
          color="#e5dfd2"
          roughness={0.78}
          metalness={0.02}
          side={THREE.FrontSide}
        />
      </mesh>
      <mesh geometry={curvedGeos.roadCenterDash} receiveShadow frustumCulled={false}>
        <meshStandardMaterial
          map={centerDashTex ?? undefined}
          color="#ffffff"
          alphaTest={0.45}
          roughness={0.72}
          metalness={0.02}
          side={THREE.FrontSide}
        />
      </mesh>

      {/* Split Independent Left (+X Cliff) & Right (-X Valley) Terrain Strips with Slope-Based Triplanar Rock/Soil/Grass PBR */}
      <mesh
        geometry={curvedGeos.terrainLeft}
        material={assets.terrainMat}
        receiveShadow
        frustumCulled={false}
      />
      <mesh
        geometry={curvedGeos.terrainRight}
        material={assets.terrainMat}
        receiveShadow
        frustumCulled={false}
      />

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

      {/* Organic InstancedMesh Layered Pine / Spruce Trees (cast crisp ±28m shadow frustum shadows!) */}
      <instancedMesh
        ref={spruceTrunksRef}
        args={[assets.spruceTrunkGeo, assets.spruceTrunkMat, MAX_VISIBLE_SPRUCE]}
        castShadow
        frustumCulled={false}
      />
      <instancedMesh
        ref={spruceCrownsRef}
        args={[assets.spruceCrownGeo, assets.spruceCrownMat, MAX_VISIBLE_SPRUCE]}
        castShadow
        frustumCulled={false}
      />

      {/* Organic InstancedMesh Fractured Alpine Boulders */}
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

      {/* Sun-Dried Roadside Grass & Wild Alpine Scrub Tufts (InstancedMesh with GPU wind & rim glow) */}
      <instancedMesh
        ref={grassRef}
        args={[assets.grassGeo, assets.grassMat, MAX_VISIBLE_GRASS]}
        frustumCulled={false}
      />

      {/* Roadside Banket Gravel Stones & Scree Rock Piles (InstancedMesh) */}
      <instancedMesh
        ref={gravelRef}
        args={[assets.gravelGeo, assets.gravelMat, MAX_VISIBLE_GRAVEL]}
        frustumCulled={false}
      />

      {/* Reflective Alpine Road Bollards / Reflektörlü Yol Babaları (InstancedMesh) */}
      <instancedMesh
        ref={bollardsRef}
        args={[assets.bollardGeo, assets.bollardMat, MAX_VISIBLE_BOLLARDS]}
        frustumCulled={false}
      />

      {/* Sharp-Curve-ONLY Outside Corrugated Steel W-Beam Guardrails (cast sharp shadows onto asphalt!) */}
      <instancedMesh
        ref={railBeamsRef}
        args={[assets.railBeamGeo, assets.guardrailMat, MAX_SHARP_RAIL_SLOTS]}
        castShadow
        frustumCulled={false}
      />
      <instancedMesh
        ref={railPostsRef}
        args={[assets.railPostGeo, assets.darkSteelMat, MAX_SHARP_RAIL_SLOTS]}
        castShadow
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
