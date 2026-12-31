import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { getPbrProps } from '../pbrTextures';

const brushedMetalTexCache = new Map<string, THREE.CanvasTexture | null>();
const _signDummy = new THREE.Object3D();

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  return [c, ctx];
}

/**
 * Generates an ultra-crisp 1:1 square texture for the physical 3D BMW Roundel medallion.
 * When `includeLetters` is false (used on the exterior totem per user request), the
 * gloss black ring remains pure obsidian enamel without "BMW" text.
 */
export function buildBmwRoundelFaceTexture(includeLetters: boolean): THREE.CanvasTexture | null {
  const pair = makeCanvas(512, 512);
  if (!pair) return null;
  const [canvas, ctx] = pair;
  ctx.scale(0.5, 0.5);

  const cx = 512;
  const cy = 512;
  const r = 496;

  ctx.clearRect(0, 0, 1024, 1024);

  // Subtle metallic outer collar (overlapped by 3D chrome bevel torus)
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#090b0f';
  ctx.fill();

  // Deep obsidian enamel ring with slight subtle radial sheen
  const ringGrad = ctx.createRadialGradient(cx - 140, cy - 160, 40, cx, cy, r);
  ringGrad.addColorStop(0, '#1e2430');
  ringGrad.addColorStop(0.55, '#0b0d12');
  ringGrad.addColorStop(1, '#050608');
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.96, 0, Math.PI * 2);
  ctx.fillStyle = ringGrad;
  ctx.fill();

  // Optional radial B - M - W brushed silver lettering (building fascia only)
  if (includeLetters) {
    ctx.fillStyle = '#edf3fa';
    ctx.font = '700 124px "Space Grotesk", "Helvetica Neue", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const textR = r * 0.79;
    const letters: Array<[string, number]> = [
      ['B', -Math.PI * 0.77],
      ['M', -Math.PI * 0.5],
      ['W', -Math.PI * 0.23],
    ];
    for (const [ch, angle] of letters) {
      ctx.save();
      ctx.translate(cx + Math.cos(angle) * textR, cy + Math.sin(angle) * textR);
      ctx.rotate(angle + Math.PI / 2);
      ctx.fillText(ch, 0, 0);
      ctx.restore();
    }
  }

  // Precision inner chrome divider ring around Bavarian quadrants
  const innerChromeR = r * 0.625;
  const chromeGrad = ctx.createLinearGradient(
    cx - innerChromeR,
    cy - innerChromeR,
    cx + innerChromeR,
    cy + innerChromeR,
  );
  chromeGrad.addColorStop(0, '#f4f8fc');
  chromeGrad.addColorStop(0.5, '#9ea9b8');
  chromeGrad.addColorStop(1, '#e6edf5');
  ctx.beginPath();
  ctx.arc(cx, cy, innerChromeR, 0, Math.PI * 2);
  ctx.fillStyle = chromeGrad;
  ctx.fill();

  // 4 Authentic Bavarian Blue (#0066B1) & Pure White (#F8FAFC) Enamel Quadrants
  const quadR = r * 0.58;
  const quadrants: Array<[number, number, string, string]> = [
    [Math.PI, Math.PI * 1.5, '#0072c6', '#005598'], // Top-Left: BMW Blue
    [Math.PI * 1.5, Math.PI * 2, '#ffffff', '#e4ebf3'], // Top-Right: White
    [0, Math.PI * 0.5, '#0072c6', '#005598'], // Bottom-Right: BMW Blue
    [Math.PI * 0.5, Math.PI, '#ffffff', '#e4ebf3'], // Bottom-Left: White
  ];
  for (const [start, end, cLight, cDark] of quadrants) {
    const qGrad = ctx.createRadialGradient(
      cx - quadR * 0.2,
      cy - quadR * 0.25,
      10,
      cx,
      cy,
      quadR,
    );
    qGrad.addColorStop(0, cLight);
    qGrad.addColorStop(1, cDark);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, quadR, start, end);
    ctx.closePath();
    ctx.fillStyle = qGrad;
    ctx.fill();
  }

  // Crisp metallic crosshairs dividing the 4 quadrants
  ctx.strokeStyle = '#d3dce8';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.moveTo(cx - quadR, cy);
  ctx.lineTo(cx + quadR, cy);
  ctx.moveTo(cx, cy - quadR);
  ctx.lineTo(cx, cy + quadR);
  ctx.stroke();

  // Subtle internal lens vignette for realistic depth under the 3D domed glass
  const vignette = ctx.createRadialGradient(cx, cy, quadR * 0.55, cx, cy, r * 0.96);
  vignette.addColorStop(0, 'rgba(255,255,255,0)');
  vignette.addColorStop(0.82, 'rgba(0,0,0,0.08)');
  vignette.addColorStop(1, 'rgba(0,0,0,0.28)');
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.96, 0, Math.PI * 2);
  ctx.fillStyle = vignette;
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates subtle brushed anodized-aluminum architectural composite panel texture
 * with realistic horizontal Alucobond cassette joints & micro-grain (cached at module level!).
 */
function buildBrushedMetalTexture(baseHex: string, grainContrast: number): THREE.CanvasTexture | null {
  const key = `${baseHex}|${grainContrast}`;
  if (brushedMetalTexCache.has(key)) return brushedMetalTexCache.get(key) ?? null;

  const pair = makeCanvas(256, 256);
  if (!pair) return null;
  const [canvas, ctx] = pair;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  // Fine horizontal architectural brushed-aluminum hairlines
  for (let y = 0; y < 256; y += 2) {
    const delta = (Math.random() - 0.5) * grainContrast;
    ctx.fillStyle =
      delta > 0
        ? `rgba(255,255,255,${delta.toFixed(3)})`
        : `rgba(0,0,0,${Math.abs(delta).toFixed(3)})`;
    ctx.fillRect(0, y, 256, 1.5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = 4;
  brushedMetalTexCache.set(key, tex);
  return tex;
}

/* ============================================================================
 * 3D PROCEDURAL ARCHITECTURAL SANS-SERIF VECTOR GLYPH ENGINE (KUTU HARF)
 * Produces true extruded 3D channel letters (height = 1.0 unit) offline with
 * zero CDN font dependencies and zero aspect-ratio distortion.
 * ============================================================================ */

interface GlyphSpec {
  width: number;
  build: () => THREE.Shape[];
}

function buildRibbonShape(points: Array<[number, number]>, halfWidth: number): THREE.Shape {
  const leftRail: Array<[number, number]> = [];
  const rightRail: Array<[number, number]> = [];

  for (let i = 0; i < points.length; i++) {
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    let dx = next[0] - prev[0];
    let dy = next[1] - prev[1];
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;
    // Left-hand normal
    const nx = -dy;
    const ny = dx;
    leftRail.push([points[i][0] + nx * halfWidth, points[i][1] + ny * halfWidth]);
    rightRail.push([points[i][0] - nx * halfWidth, points[i][1] - ny * halfWidth]);
  }

  const shape = new THREE.Shape();
  shape.moveTo(leftRail[0][0], leftRail[0][1]);
  for (let i = 1; i < leftRail.length; i++) {
    shape.lineTo(leftRail[i][0], leftRail[i][1]);
  }
  for (let i = rightRail.length - 1; i >= 0; i--) {
    shape.lineTo(rightRail[i][0], rightRail[i][1]);
  }
  shape.closePath();
  return shape;
}

function buildStadiumShape(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  segments = 36,
): THREE.Shape {
  const shape = new THREE.Shape();
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    // Superellipse (n = 2.45) matches modern German neo-grotesque typography (BMW Type / Helvetica)
    const x = cx + Math.sign(cos) * Math.pow(Math.abs(cos), 0.82) * rx;
    const y = cy + Math.sign(sin) * Math.pow(Math.abs(sin), 0.82) * ry;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

function buildStadiumPath(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  segments = 32,
): THREE.Path {
  const path = new THREE.Path();
  for (let i = 0; i < segments; i++) {
    // Reverse angle order for hole
    const a = -(i / segments) * Math.PI * 2;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const x = cx + Math.sign(cos) * Math.pow(Math.abs(cos), 0.82) * rx;
    const y = cy + Math.sign(sin) * Math.pow(Math.abs(sin), 0.82) * ry;
    if (i === 0) path.moveTo(x, y);
    else path.lineTo(x, y);
  }
  path.closePath();
  return path;
}

function sampleArc(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  startAngle: number,
  endAngle: number,
  steps: number,
): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = startAngle + (endAngle - startAngle) * t;
    pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return pts;
}

const STROKE = 0.165;

const ARCHITECTURAL_GLYPHS: Record<string, GlyphSpec> = {
  B: {
    width: 0.66,
    build: () => {
      const s = new THREE.Shape();
      s.moveTo(0, 0);
      s.lineTo(0.4, 0);
      for (const [x, y] of sampleArc(0.4, 0.275, 0.26, 0.275, -Math.PI / 2, Math.PI * 0.38, 16)) {
        s.lineTo(x, y);
      }
      // Subtle waist indentation between lower and upper bowls (monotonic, zero self-intersection)
      s.lineTo(0.48, 0.532);
      for (const [x, y] of sampleArc(0.39, 0.755, 0.24, 0.245, -Math.PI * 0.34, Math.PI / 2, 16)) {
        s.lineTo(x, y);
      }
      s.lineTo(0, 1.0);
      s.closePath();

      // Lower bowl counter
      const h1 = new THREE.Path();
      h1.moveTo(STROKE, 0.145);
      h1.lineTo(0.38, 0.145);
      for (const [x, y] of sampleArc(0.38, 0.28, 0.125, 0.135, -Math.PI / 2, Math.PI / 2, 12)) {
        h1.lineTo(x, y);
      }
      h1.lineTo(STROKE, 0.415);
      h1.closePath();
      s.holes.push(h1);

      // Upper bowl counter
      const h2 = new THREE.Path();
      h2.moveTo(STROKE, 0.575);
      h2.lineTo(0.365, 0.575);
      for (const [x, y] of sampleArc(0.365, 0.715, 0.105, 0.14, -Math.PI / 2, Math.PI / 2, 12)) {
        h2.lineTo(x, y);
      }
      h2.lineTo(STROKE, 0.855);
      h2.closePath();
      s.holes.push(h2);

      return [s];
    },
  },
  O: {
    width: 0.72,
    build: () => {
      const s = buildStadiumShape(0.36, 0.5, 0.36, 0.5, 40);
      s.holes.push(buildStadiumPath(0.36, 0.5, 0.36 - STROKE, 0.5 - STROKE * 0.94, 34));
      return [s];
    },
  },
  R: {
    width: 0.68,
    build: () => {
      const s = new THREE.Shape();
      s.moveTo(0, 0);
      s.lineTo(STROKE, 0);
      s.lineTo(STROKE, 0.415);
      s.lineTo(0.34, 0.415);
      s.lineTo(0.505, 0);
      s.lineTo(0.685, 0);
      s.lineTo(0.495, 0.445);
      // Curve smoothly into upper bowl right side
      for (const [x, y] of sampleArc(0.39, 0.715, 0.255, 0.285, -Math.PI * 0.32, Math.PI / 2, 18)) {
        s.lineTo(x, y);
      }
      s.lineTo(0, 1.0);
      s.closePath();

      // Upper counter hole
      const h = new THREE.Path();
      h.moveTo(STROKE, 0.56);
      h.lineTo(0.37, 0.56);
      for (const [x, y] of sampleArc(0.37, 0.705, 0.115, 0.145, -Math.PI / 2, Math.PI / 2, 14)) {
        h.lineTo(x, y);
      }
      h.lineTo(STROKE, 0.85);
      h.closePath();
      s.holes.push(h);

      return [s];
    },
  },
  U: {
    width: 0.68,
    build: () => {
      const s = new THREE.Shape();
      const rOuter = 0.34;
      const rInner = 0.34 - STROKE;
      const cy = 0.34;

      s.moveTo(0, 1.0);
      s.lineTo(0, cy);
      for (const [x, y] of sampleArc(0.34, cy, rOuter, rOuter, Math.PI, Math.PI * 2, 22)) {
        s.lineTo(x, y);
      }
      s.lineTo(0.68, 1.0);
      s.lineTo(0.68 - STROKE, 1.0);
      s.lineTo(0.68 - STROKE, cy);
      for (const [x, y] of sampleArc(0.34, cy, rInner, rInner, Math.PI * 2, Math.PI, 18)) {
        s.lineTo(x, y);
      }
      s.lineTo(STROKE, 1.0);
      s.closePath();
      return [s];
    },
  },
  S: {
    width: 0.64,
    build: () => {
      // Smooth parametric S-curve centerline sampled cleanly to avoid any foldovers
      const spine: Array<[number, number]> = [];
      const topArc = sampleArc(0.32, 0.745, 0.23, 0.175, Math.PI * 0.14, Math.PI * 1.18, 18);
      const midCurve: Array<[number, number]> = [];
      // Cubic Hermite-style smooth bridge from upper-left to lower-right
      const p0 = topArc[topArc.length - 1];
      const botArc = sampleArc(0.32, 0.255, 0.24, 0.175, Math.PI * 0.36, -Math.PI * 0.88, 20);
      const p3 = botArc[0];
      const p1: [number, number] = [0.2, 0.55];
      const p2: [number, number] = [0.33, 0.46];
      for (let i = 1; i < 10; i++) {
        const t = i / 10;
        const mt = 1 - t;
        const x = mt * mt * mt * p0[0] + 3 * mt * mt * t * p1[0] + 3 * mt * t * t * p2[0] + t * t * t * p3[0];
        const y = mt * mt * mt * p0[1] + 3 * mt * mt * t * p1[1] + 3 * mt * t * t * p2[1] + t * t * t * p3[1];
        midCurve.push([x, y]);
      }
      spine.push(...topArc, ...midCurve, ...botArc);
      return [buildRibbonShape(spine, STROKE * 0.49)];
    },
  },
  A: {
    width: 0.72,
    build: () => {
      const s = new THREE.Shape();
      s.moveTo(0, 0);
      s.lineTo(0.275, 1.0);
      s.lineTo(0.445, 1.0);
      s.lineTo(0.72, 0);
      s.lineTo(0.545, 0);
      s.lineTo(0.48, 0.24);
      s.lineTo(0.24, 0.24);
      s.lineTo(0.175, 0);
      s.closePath();

      // Inner triangle counter
      const h = new THREE.Path();
      h.moveTo(0.28, 0.385);
      h.lineTo(0.44, 0.385);
      h.lineTo(0.36, 0.76);
      h.closePath();
      s.holes.push(h);

      return [s];
    },
  },
  N: {
    width: 0.7,
    build: () => {
      const s = new THREE.Shape();
      s.moveTo(0, 0);
      s.lineTo(0, 1.0);
      s.lineTo(0.175, 1.0);
      s.lineTo(0.535, 0.26);
      s.lineTo(0.535, 1.0);
      s.lineTo(0.7, 1.0);
      s.lineTo(0.7, 0);
      s.lineTo(0.525, 0);
      s.lineTo(0.165, 0.74);
      s.lineTo(0.165, 0);
      s.closePath();
      return [s];
    },
  },
  T: {
    width: 0.64,
    build: () => {
      const s = new THREE.Shape();
      const halfStem = STROKE * 0.5;
      s.moveTo(0.32 - halfStem, 0);
      s.lineTo(0.32 - halfStem, 1.0 - STROKE * 0.94);
      s.lineTo(0, 1.0 - STROKE * 0.94);
      s.lineTo(0, 1.0);
      s.lineTo(0.64, 1.0);
      s.lineTo(0.64, 1.0 - STROKE * 0.94);
      s.lineTo(0.32 + halfStem, 1.0 - STROKE * 0.94);
      s.lineTo(0.32 + halfStem, 0);
      s.closePath();
      return [s];
    },
  },
  M: {
    width: 0.84,
    build: () => {
      const s = new THREE.Shape();
      s.moveTo(0, 0);
      s.lineTo(0, 1.0);
      s.lineTo(0.205, 1.0);
      s.lineTo(0.42, 0.32);
      s.lineTo(0.635, 1.0);
      s.lineTo(0.84, 1.0);
      s.lineTo(0.84, 0);
      s.lineTo(0.68, 0);
      s.lineTo(0.68, 0.71);
      s.lineTo(0.485, 0.1);
      s.lineTo(0.355, 0.1);
      s.lineTo(0.16, 0.71);
      s.lineTo(0.16, 0);
      s.closePath();
      return [s];
    },
  },
  İ: {
    width: 0.22,
    build: () => {
      const stem = new THREE.Shape();
      stem.moveTo(0.025, 0);
      stem.lineTo(0.025, 0.96);
      stem.lineTo(0.195, 0.96);
      stem.lineTo(0.195, 0);
      stem.closePath();

      const dot = new THREE.Shape();
      dot.moveTo(0.025, 1.07);
      dot.lineTo(0.025, 1.22);
      dot.lineTo(0.195, 1.22);
      dot.lineTo(0.195, 1.07);
      dot.closePath();

      return [stem, dot];
    },
  },
  I: {
    width: 0.22,
    build: () => {
      const stem = new THREE.Shape();
      stem.moveTo(0.025, 0);
      stem.lineTo(0.025, 1.0);
      stem.lineTo(0.195, 1.0);
      stem.lineTo(0.195, 0);
      stem.closePath();
      return [stem];
    },
  },
  V: {
    width: 0.7,
    build: () => {
      const s = new THREE.Shape();
      s.moveTo(0, 1.0);
      s.lineTo(0.175, 1.0);
      s.lineTo(0.35, 0.24);
      s.lineTo(0.525, 1.0);
      s.lineTo(0.7, 1.0);
      s.lineTo(0.435, 0);
      s.lineTo(0.265, 0);
      s.closePath();
      return [s];
    },
  },
};

export interface BuiltChannelText {
  geometries: Array<{ geometry: THREE.ExtrudeGeometry; x: number }>;
  totalWidth: number;
}

/**
 * Builds true 3D extruded channel-letter geometries ("kutu harf") for any string
 * composed of our architectural uppercase glyph set.
 */
export function buildChannelTextGeometries(
  text: string,
  letterHeight: number,
  depth: number,
  tracking = 0.14,
  spaceWidth = 0.42,
): BuiltChannelText {
  const chars = Array.from(text);
  const rawItems: Array<{ spec: GlyphSpec; x: number }> = [];
  let cursor = 0;

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch === ' ') {
      cursor += spaceWidth;
      continue;
    }
    const spec = ARCHITECTURAL_GLYPHS[ch];
    if (!spec) continue;
    rawItems.push({ spec, x: cursor });
    cursor += spec.width;
    if (i < chars.length - 1 && chars[i + 1] !== ' ') {
      cursor += tracking;
    }
  }

  const totalWidth = cursor * letterHeight;
  const extrudeSettings: THREE.ExtrudeGeometryOptions = {
    depth: depth / letterHeight,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.01,
    bevelSegments: 1,
    curveSegments: 10,
  };

  const geometries = rawItems.map(({ spec, x }) => {
    const shapes = spec.build();
    const geom = new THREE.ExtrudeGeometry(shapes, extrudeSettings);
    geom.scale(letterHeight, letterHeight, letterHeight);
    geom.computeVertexNormals();
    return { geometry: geom, x: x * letterHeight };
  });

  return { geometries, totalWidth };
}

/* ============================================================================
 * 1. PHYSICAL 3D SCULPTED BMW ROUNDEL MEDALLION
 * ============================================================================ */

interface BmwRoundel3DProps {
  radius: number;
  depth?: number;
  includeLetters: boolean;
  nightMode: boolean;
  position?: [number, number, number];
}

export function BmwRoundel3D({
  radius,
  depth = 0.055,
  includeLetters,
  nightMode,
  position = [0, 0, 0],
}: BmwRoundel3DProps) {
  const faceTexture = useMemo(() => buildBmwRoundelFaceTexture(includeLetters), [includeLetters]);

  useEffect(() => {
    return () => {
      faceTexture?.dispose();
    };
  }, [faceTexture]);

  return (
    <group position={position}>
      {/* Soft architectural LED halo spill on the white brand cube surface behind the medallion */}
      {nightMode && (
        <mesh position={[0, 0, 0.002]}>
          <ringGeometry args={[radius * 0.94, radius * 1.14, 48]} />
          <meshStandardMaterial
            color="#d8ecff"
            emissive="#cde4ff"
            emissiveIntensity={1.2}
            transparent
            opacity={0.28}
            depthWrite={false}
            roughness={0.4}
            metalness={0.0}
          />
        </mesh>
      )}

      {/* Brushed Stainless-Steel Cylindrical Emblem Housing */}
      <mesh position={[0, 0, depth * 0.5]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[radius * 1.02, radius * 1.04, depth, 48]} />
        <meshStandardMaterial {...getPbrProps('metal')} color="#cfd7e2" metalness={0.88} roughness={0.22} />
      </mesh>

      {/* Sculpted 3D Outer Chrome Bevel Rim */}
      <mesh position={[0, 0, depth]}>
        <torusGeometry args={[radius * 0.99, radius * 0.042, 16, 56]} />
        <meshStandardMaterial {...getPbrProps('chrome')} color="#e8eef6" metalness={0.94} roughness={0.14} />
      </mesh>

      {/* Sculpted 3D Inner Chrome Separator Ring around Bavarian Blue/White Core */}
      <mesh position={[0, 0, depth + 0.006]}>
        <torusGeometry args={[radius * 0.605, radius * 0.018, 12, 48]} />
        <meshStandardMaterial {...getPbrProps('chrome')} color="#dde5f0" metalness={0.92} roughness={0.16} />
      </mesh>

      {/* Exact 1:1 Circular Enamel Roundel Disc (Internally Backlit Acrylic at Night) */}
      <mesh position={[0, 0, depth + 0.003]}>
        <circleGeometry args={[radius * 0.96, 56]} />
        <meshStandardMaterial
          map={faceTexture}
          roughness={0.24}
          metalness={0.08}
          emissive={nightMode ? '#e8f2ff' : '#ffffff'}
          emissiveMap={faceTexture}
          emissiveIntensity={nightMode ? 0.56 : 0.05}
        />
      </mesh>

      {/* Thin Domed Glossy Clearcoat Glass Lens Catching Studio Specular Reflections */}
      <mesh position={[0, 0, depth + 0.004]} scale={[1, 1, 0.14]}>
        <sphereGeometry args={[radius * 0.965, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial
          color="#ffffff"
          transparent
          opacity={0.14}
          roughness={0.06}
          metalness={0.18}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}

/* ============================================================================
 * 2. TRUE 3D EXTRUDED ARCHITECTURAL KUTU HARF CHANNEL LETTERING
 * ============================================================================ */

interface ChannelLetterText3DProps {
  text: string;
  letterHeight: number;
  depth: number;
  tracking?: number;
  align?: 'left' | 'center';
  faceColor: string;
  faceEmissive?: string;
  faceEmissiveIntensity?: number;
  sideColor: string;
  position?: [number, number, number];
}

function mergeExtrudedGlyphs(
  items: Array<{ geometry: THREE.ExtrudeGeometry; x: number }>,
  offsetX: number,
  offsetY: number,
): THREE.BufferGeometry | null {
  if (items.length === 0) return null;

  // Separate face triangles (materialIndex 0) and side wall triangles (materialIndex 1)
  // so the merged geometry emits only 2 draw groups instead of 30 separate meshes!
  const buckets: [number[], number[]] = [[], []];
  const normalsBuckets: [number[], number[]] = [[], []];

  for (const item of items) {
    const g = item.geometry;
    const pos = g.getAttribute('position');
    const norm = g.getAttribute('normal');
    if (!pos || !norm) continue;
    const dx = offsetX + item.x;
    const dy = offsetY;

    const groups = g.groups.length > 0 ? g.groups : [{ start: 0, count: pos.count, materialIndex: 0 }];
    for (const grp of groups) {
      const mIdx = grp.materialIndex === 1 ? 1 : 0;
      const pOut = buckets[mIdx];
      const nOut = normalsBuckets[mIdx];
      const end = Math.min(pos.count, grp.start + grp.count);
      for (let i = grp.start; i < end; i++) {
        pOut.push(pos.getX(i) + dx, pos.getY(i) + dy, pos.getZ(i));
        nOut.push(norm.getX(i), norm.getY(i), norm.getZ(i));
      }
    }
  }

  const faceVerts = buckets[0].length / 3;
  const sideVerts = buckets[1].length / 3;
  const totalVerts = faceVerts + sideVerts;
  if (totalVerts === 0) return null;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  positions.set(buckets[0], 0);
  positions.set(buckets[1], faceVerts * 3);
  normals.set(normalsBuckets[0], 0);
  normals.set(normalsBuckets[1], faceVerts * 3);

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  if (faceVerts > 0) merged.addGroup(0, faceVerts, 0);
  if (sideVerts > 0) merged.addGroup(faceVerts, sideVerts, 1);
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

const channelTextGeoCache = new Map<string, THREE.BufferGeometry>();

function ChannelLetterText3D({
  text,
  letterHeight,
  depth,
  tracking = 0.14,
  align = 'left',
  faceColor,
  faceEmissive = '#000000',
  faceEmissiveIntensity = 0,
  sideColor,
  position = [0, 0, 0],
}: ChannelLetterText3DProps) {
  const mergedGeo = useMemo(() => {
    const cacheKey = `${text}|${letterHeight}|${depth}|${tracking}|${align}`;
    const cached = channelTextGeoCache.get(cacheKey);
    if (cached) return cached;

    const built = buildChannelTextGeometries(text, letterHeight, depth, tracking);
    const offsetX = align === 'center' ? -built.totalWidth / 2 : 0;
    const merged = mergeExtrudedGlyphs(built.geometries, offsetX, -letterHeight * 0.5);
    for (const item of built.geometries) {
      item.geometry.dispose();
    }
    if (merged) {
      channelTextGeoCache.set(cacheKey, merged);
    }
    return merged;
  }, [text, letterHeight, depth, tracking, align]);

  const materials = useMemo(() => {
    const faceMat = new THREE.MeshStandardMaterial({
      color: '#f6f9fc',
      roughness: 0.34,
      metalness: 0.45,
      emissive: '#000000',
      emissiveIntensity: 0,
    });
    const sideMat = new THREE.MeshStandardMaterial({
      color: '#252e3d',
      metalness: 0.82,
      roughness: 0.28,
    });
    return [faceMat, sideMat];
  }, []);

  useEffect(() => {
    const [faceMat, sideMat] = materials;
    faceMat.color.set(faceColor);
    faceMat.roughness = faceEmissiveIntensity > 0 ? 0.28 : 0.34;
    faceMat.metalness = faceEmissiveIntensity > 0 ? 0.05 : 0.45;
    faceMat.emissive.set(faceEmissive);
    faceMat.emissiveIntensity = faceEmissiveIntensity;
    sideMat.color.set(sideColor);
  }, [materials, faceColor, faceEmissive, faceEmissiveIntensity, sideColor]);

  useEffect(() => {
    return () => {
      for (const mat of materials) {
        mat.dispose();
      }
    };
  }, [materials]);

  if (!mergedGeo) return null;

  return <mesh position={position} geometry={mergedGeo} material={materials} />;
}

/* ============================================================================
 * 3. REALISTIC BMW CI / BORUSAN OTOMOTİV ROOFTOP FASCIA SIGNAGE
 * Modular dark-graphite Alucobond composite cladding + protruding illuminated
 * BMW White Brand Cube (3D Roundel) + 3D backlit BORUSAN OTOMOTİV Kutu Harf.
 * ============================================================================ */

interface BorusanFasciaSign3DProps {
  nightMode: boolean;
}

export function BorusanFasciaSign3D({ nightMode }: BorusanFasciaSign3DProps) {
  const fasciaMetalTex = useMemo(
    () => buildBrushedMetalTexture(nightMode ? '#1b222e' : '#2a3342', 0.04),
    [nightMode],
  );
  const seamsRef = useRef<THREE.InstancedMesh>(null);
  const seamAssets = useMemo(() => {
    const geo = new THREE.BoxGeometry(0.025, 1.52, 0.015);
    const mat = new THREE.MeshStandardMaterial({ color: '#0b0e14', roughness: 0.85 });
    return { geo, mat, args: [geo, mat, 13] as [THREE.BufferGeometry, THREE.Material, number] };
  }, []);

  useEffect(() => {
    return () => {
      seamAssets.geo.dispose();
      seamAssets.mat.dispose();
    };
  }, [seamAssets]);

  useEffect(() => {
    const mesh = seamsRef.current;
    if (!mesh) return;
    const panelSeams = [-12, -10, -8, -6, -4, -2, 0, 2, 4, 6, 8, 10, 12];
    for (let i = 0; i < panelSeams.length; i++) {
      _signDummy.position.set(panelSeams[i], 0, 0.295);
      _signDummy.rotation.set(0, 0, 0);
      _signDummy.scale.set(1, 1, 1);
      _signDummy.updateMatrix();
      mesh.setMatrixAt(i, _signDummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [seamAssets]);

  return (
    <group position={[0, 5.92, 0.14]}>
      {/* Main Continuous Brushed Dark-Anthracite Alucobond Composite Parapet Fascia */}
      <mesh receiveShadow>
        <boxGeometry args={[28.4, 1.54, 0.58]} />
        <meshStandardMaterial
          map={fasciaMetalTex}
          color={nightMode ? '#1c2330' : '#2c3647'}
          metalness={0.58}
          roughness={0.38}
        />
      </mesh>

      {/* Recessed Vertical Alucobond Composite Panel Joint Grooves (13 seams -> 1 draw call!) */}
      <instancedMesh ref={seamsRef} args={seamAssets.args} frustumCulled={false} />

      {/* Precision Anodized Silver-Aluminum Top Parapet Coping Trim */}
      <mesh position={[0, 0.79, 0.02]}>
        <boxGeometry args={[28.5, 0.075, 0.66]} />
        <meshStandardMaterial
          color={nightMode ? '#9aa6b8' : '#d2dae4'}
          metalness={0.82}
          roughness={0.28}
        />
      </mesh>

      {/* Precision Lower Metallic Soffit Overhang Trim Lip */}
      <mesh position={[0, -0.79, 0.05]}>
        <boxGeometry args={[28.5, 0.07, 0.7]} />
        <meshStandardMaterial
          color={nightMode ? '#7e8a9c' : '#bfc8d4'}
          metalness={0.82}
          roughness={0.3}
        />
      </mesh>

      {/* Subtle Integrated Architectural Downwash Linear LED Grazing Glass Below */}
      <mesh position={[0, -0.83, 0.28]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[19.2, 0.05]} />
        <meshStandardMaterial
          color="#f2f7ff"
          emissive="#dceaff"
          emissiveIntensity={nightMode ? 1.8 : 0.1}
          toneMapped={false}
        />
      </mesh>

      {/* ===== BMW CI PROTRUDING ILLUMINATED WHITE BRAND CUBE (Authentic White Protective Space) ===== */}
      <group position={[-7.65, 0, 0.29]}>
        {/* Outer Anodized Brushed Silver-Aluminum Perimeter Casing */}
        <mesh position={[0, 0, 0.1]}>
          <boxGeometry args={[1.56, 1.5, 0.22]} />
          <meshStandardMaterial
            color={nightMode ? '#b6c0ce' : '#dde4ec'}
            metalness={0.86}
            roughness={0.24}
          />
        </mesh>
        {/* Pure Satin-White Opal Acrylic Illuminated Front Panel */}
        <mesh position={[0, 0, 0.214]}>
          <planeGeometry args={[1.46, 1.4]} />
          <meshStandardMaterial
            color="#f5f8fc"
            roughness={0.26}
            metalness={0.04}
            emissive="#e8f1ff"
            emissiveIntensity={nightMode ? 0.36 : 0.04}
          />
        </mesh>
        {/* Physical 3D Protruding BMW Roundel Medallion (with OEM B-M-W letters on fascia) */}
        <BmwRoundel3D
          radius={0.46}
          depth={0.058}
          includeLetters
          nightMode={nightMode}
          position={[0, 0, 0.216]}
        />
      </group>

      {/* ===== REAL 3D EXTRUDED KUTU HARF CHANNEL LETTERS: BORUSAN OTOMOTİV ONLY ===== */}
      {/* Slim Dark Architectural Carrier Standoff Rails Behind the 3D Letters */}
      <mesh position={[-3.88, 0.14, 0.305]}>
        <boxGeometry args={[5.48, 0.028, 0.03]} />
        <meshStandardMaterial {...getPbrProps('metal')} color="#121720" metalness={0.85} roughness={0.28} />
      </mesh>
      <mesh position={[-3.88, -0.14, 0.305]}>
        <boxGeometry args={[5.48, 0.028, 0.03]} />
        <meshStandardMaterial {...getPbrProps('metal')} color="#121720" metalness={0.85} roughness={0.28} />
      </mesh>

      {/* Soft Architectural Halo-Backlight Wall Wash Behind Channel Letters at Night */}
      {nightMode && (
        <mesh position={[-3.88, 0, 0.296]}>
          <planeGeometry args={[5.72, 0.68]} />
          <meshStandardMaterial
            color="#cde4ff"
            emissive="#cde4ff"
            emissiveIntensity={1.1}
            transparent
            opacity={0.09}
            depthWrite={false}
            roughness={0.4}
            metalness={0.0}
          />
        </mesh>
      )}

      {/* True 3D Extruded "BORUSAN OTOMOTİV" Channel Letters (zero subtitle, 100% framed!) */}
      <ChannelLetterText3D
        text="BORUSAN OTOMOTİV"
        letterHeight={0.43}
        depth={0.105}
        tracking={0.145}
        align="left"
        faceColor="#f6f9fc"
        faceEmissive={nightMode ? '#e6f0ff' : '#000000'}
        faceEmissiveIntensity={nightMode ? 0.88 : 0}
        sideColor="#252e3d"
        position={[-6.52, -0.02, 0.32]}
      />
    </group>
  );
}

/* ============================================================================
 * 4. REALISTIC BMW CI EXCLUSIVE EXTERIOR MONOLITH PYLON (TOTEM)
 * Authentic slender anodized silver-aluminum monolith with rounded side cheeks,
 * flush illuminated White Brand Cube + 3D BMW Roundel (NO "BMW" text on totem!),
 * modular silver cassette panels with dark horizontal shadow reveals,
 * 3D architectural BORUSAN OTOMOTİV lettering, and precast plinth + uplights.
 * ============================================================================ */

interface BmwDealershipPylon3DProps {
  nightMode: boolean;
  concreteCurbColor: string;
  position: [number, number, number];
  rotation?: [number, number, number];
}

export function BmwDealershipPylon3D({
  nightMode,
  concreteCurbColor,
  position,
  rotation = [0, 0.38, 0],
}: BmwDealershipPylon3DProps) {
  const silverAluminumTex = useMemo(
    () => buildBrushedMetalTexture(nightMode ? '#aeb8c6' : '#d5dce5', 0.05),
    [nightMode],
  );

  const pylonWidth = 1.24;
  const pylonDepth = 0.34;
  const sideCheekRadius = pylonDepth * 0.5;
  const shaftHeight = 5.25;
  const shaftBaseY = 0.38;

  const boltsRef = useRef<THREE.InstancedMesh>(null);
  const jointsRef = useRef<THREE.InstancedMesh>(null);
  const pylonInstAssets = useMemo(() => {
    const boltGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.03, 8);
    const boltMat = new THREE.MeshStandardMaterial({ color: '#cfd7e2', metalness: 0.9, roughness: 0.22 });
    const jointGeo = new THREE.BoxGeometry(pylonWidth - 0.02, 0.026, 0.014);
    const jointMat = new THREE.MeshStandardMaterial({ color: '#0d121a', roughness: 0.85 });
    return {
      boltGeo,
      boltMat,
      jointGeo,
      jointMat,
      boltArgs: [boltGeo, boltMat, 4] as [THREE.BufferGeometry, THREE.Material, number],
      jointArgs: [jointGeo, jointMat, 4] as [THREE.BufferGeometry, THREE.Material, number],
    };
  }, []);

  useEffect(() => {
    return () => {
      pylonInstAssets.boltGeo.dispose();
      pylonInstAssets.boltMat.dispose();
      pylonInstAssets.jointGeo.dispose();
      pylonInstAssets.jointMat.dispose();
    };
  }, [pylonInstAssets]);

  useEffect(() => {
    if (boltsRef.current) {
      const boltPos: [number, number, number][] = [
        [-0.76, 0.19, 0.26],
        [0.76, 0.19, 0.26],
        [-0.76, 0.19, -0.26],
        [0.76, 0.19, -0.26],
      ];
      for (let i = 0; i < boltPos.length; i++) {
        _signDummy.position.set(boltPos[i][0], boltPos[i][1], boltPos[i][2]);
        _signDummy.rotation.set(0, 0, 0);
        _signDummy.scale.set(1, 1, 1);
        _signDummy.updateMatrix();
        boltsRef.current.setMatrixAt(i, _signDummy.matrix);
      }
      boltsRef.current.instanceMatrix.needsUpdate = true;
    }
    if (jointsRef.current) {
      const cassetteJointYs = [1.45, 2.55, 3.5, 4.38];
      for (let i = 0; i < cassetteJointYs.length; i++) {
        _signDummy.position.set(0, cassetteJointYs[i], pylonDepth * 0.5 + 0.004);
        _signDummy.rotation.set(0, 0, 0);
        _signDummy.scale.set(1, 1, 1);
        _signDummy.updateMatrix();
        jointsRef.current.setMatrixAt(i, _signDummy.matrix);
      }
      jointsRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [pylonInstAssets]);

  return (
    <group position={position} rotation={rotation}>
      {/* Chamfered Precast Concrete Foundation Pad */}
      <mesh position={[0, 0.09, 0]} receiveShadow>
        <boxGeometry args={[1.76, 0.18, 0.78]} />
        <meshStandardMaterial color={concreteCurbColor} roughness={0.86} />
      </mesh>
      {/* Recessed Anthracite Steel Anchor Collar */}
      <mesh position={[0, 0.28, 0]} receiveShadow>
        <boxGeometry args={[1.38, 0.2, 0.44]} />
        <meshStandardMaterial color="#181f2a" metalness={0.78} roughness={0.34} />
      </mesh>
      {/* Stainless Anchor Flange Bolts (4 bolts -> 1 draw call!) */}
      <instancedMesh ref={boltsRef} args={pylonInstAssets.boltArgs} frustumCulled={false} />

      {/* ===== MAIN MONOLITH STRUCTURAL CORE (Brushed Anodized Silver-Aluminum) ===== */}
      <mesh position={[0, shaftBaseY + shaftHeight * 0.5, 0]} receiveShadow>
        <boxGeometry args={[pylonWidth, shaftHeight, pylonDepth]} />
        <meshStandardMaterial
          map={silverAluminumTex}
          color={nightMode ? '#9aa5b4' : '#d2dae4'}
          metalness={0.68}
          roughness={0.44}
        />
      </mesh>

      {/* Rounded Vertical Brushed-Aluminum Architectural Side Cheeks (Left & Right) */}
      {[-pylonWidth * 0.5, pylonWidth * 0.5].map((sx, idx) => (
        <group key={idx} position={[sx, shaftBaseY + shaftHeight * 0.5, 0]}>
          <mesh>
            <cylinderGeometry args={[sideCheekRadius, sideCheekRadius, shaftHeight, 20]} />
            <meshStandardMaterial
              color={nightMode ? '#adb7c6' : '#dde4ed'}
              metalness={0.86}
              roughness={0.24}
            />
          </mesh>
          {/* Crisp Dark Vertical Shadow-Reveal Groove Between Side Cheek & Face Panels */}
          <mesh position={[idx === 0 ? 0.02 : -0.02, 0, pylonDepth * 0.5 + 0.002]}>
            <boxGeometry args={[0.024, shaftHeight, 0.012]} />
            <meshStandardMaterial color="#0e131b" roughness={0.8} />
          </mesh>
          {/* Ultra-Subtle Architectural Recessed Edge LED Strip at Night */}
          {nightMode && (
            <mesh position={[idx === 0 ? -sideCheekRadius - 0.002 : sideCheekRadius + 0.002, 0, 0]}>
              <boxGeometry args={[0.012, shaftHeight - 0.16, 0.024]} />
              <meshStandardMaterial
                color="#eef6ff"
                emissive="#cce4ff"
                emissiveIntensity={1.35}
                toneMapped={false}
              />
            </mesh>
          )}
        </group>
      ))}

      {/* Top Brushed-Aluminum Crown Cap */}
      <mesh position={[0, shaftBaseY + shaftHeight + 0.03, 0]}>
        <boxGeometry args={[pylonWidth + pylonDepth * 0.92, 0.06, pylonDepth + 0.02]} />
        <meshStandardMaterial
          color={nightMode ? '#bcc6d4' : '#e2e8f0'}
          metalness={0.86}
          roughness={0.22}
        />
      </mesh>

      {/* Dark Recessed Horizontal Modular Cassette Shadow-Reveal Seams (4 joints -> 1 draw call!) */}
      <instancedMesh ref={jointsRef} args={pylonInstAssets.jointArgs} frustumCulled={false} />

      {/* ===== TOP BMW CI ILLUMINATED WHITE BRAND CUBE (y = 4.40 .. 5.60) ===== */}
      {/* Flush edge-to-edge pure white satin acrylic lightbox module (zero black sticker margin!) */}
      <mesh position={[0, 5.0, pylonDepth * 0.5 + 0.012]}>
        <boxGeometry args={[pylonWidth - 0.04, 1.18, 0.032]} />
        <meshStandardMaterial
          color="#f7fafe"
          roughness={0.22}
          metalness={0.04}
          emissive="#eaf2ff"
          emissiveIntensity={nightMode ? 0.42 : 0.05}
        />
      </mesh>
      {/* Back Face White Acrylic Panel for realistic 360-degree orbit viewing */}
      <mesh position={[0, 5.0, -(pylonDepth * 0.5 + 0.012)]}>
        <boxGeometry args={[pylonWidth - 0.04, 1.18, 0.032]} />
        <meshStandardMaterial
          color="#f7fafe"
          roughness={0.22}
          metalness={0.04}
          emissive="#eaf2ff"
          emissiveIntensity={nightMode ? 0.35 : 0.05}
        />
      </mesh>

      {/* PHYSICAL 3D BMW ROUNDEL MEDALLION ON TOTEM (includeLetters={false} — NO "BMW" TEXT ON TOTEM!) */}
      <BmwRoundel3D
        radius={0.39}
        depth={0.048}
        includeLetters={false}
        nightMode={nightMode}
        position={[0, 5.0, pylonDepth * 0.5 + 0.028]}
      />

      {/* ===== CASSETTE 1: BORUSAN OTOMOTİV 3D ARCHITECTURAL CHANNEL LETTERS (y = 3.52 .. 4.36) ===== */}
      {/* Sleek Anthracite Dealer Name Cassette Insert (matches real Borusan Oto BMW totems) */}
      <mesh position={[0, 3.94, pylonDepth * 0.5 + 0.006]}>
        <boxGeometry args={[pylonWidth - 0.04, 0.82, 0.018]} />
        <meshStandardMaterial
          color={nightMode ? '#1b222f' : '#242d3c'}
          metalness={0.55}
          roughness={0.36}
        />
      </mesh>
      <ChannelLetterText3D
        text="BORUSAN"
        letterHeight={0.165}
        depth={0.032}
        tracking={0.14}
        align="center"
        faceColor="#f4f8fc"
        faceEmissive={nightMode ? '#e4effe' : '#000000'}
        faceEmissiveIntensity={nightMode ? 0.85 : 0}
        sideColor="#273142"
        position={[0, 4.07, pylonDepth * 0.5 + 0.016]}
      />
      <ChannelLetterText3D
        text="OTOMOTİV"
        letterHeight={0.118}
        depth={0.026}
        tracking={0.18}
        align="center"
        faceColor="#dbe5f2"
        faceEmissive={nightMode ? '#cfe2fa' : '#000000'}
        faceEmissiveIntensity={nightMode ? 0.65 : 0}
        sideColor="#273142"
        position={[0, 3.81, pylonDepth * 0.5 + 0.016]}
      />

      {/* ===== CASSETTE 2: SUBTLE ARCHITECTURAL M-CERTIFIED TRI-COLOR STRIPE ACCENT (No text!) ===== */}
      <group position={[0, 3.03, pylonDepth * 0.5 + 0.01]}>
        {[
          { x: -0.074, color: '#008ac9', emissive: '#008ac9' },
          { x: 0.0, color: '#1d378f', emissive: '#2245b8' },
          { x: 0.074, color: '#e11c2a', emissive: '#e11c2a' },
        ].map((stripe, sIdx) => (
          <mesh key={sIdx} position={[stripe.x, 0, 0]} rotation={[0, 0, -0.32]}>
            <boxGeometry args={[0.068, 0.34, 0.014]} />
            <meshStandardMaterial
              color={stripe.color}
              roughness={0.32}
              metalness={0.2}
              emissive={nightMode ? stripe.emissive : '#000000'}
              emissiveIntensity={nightMode ? 0.42 : 0}
            />
          </mesh>
        ))}
      </group>

      {/* ===== ARCHITECTURAL GROUND UPLIGHT FIXTURES ILLUMINATING THE SILVER PYLON ===== */}
      {[-0.42, 0.42].map((ux, idx) => (
        <group key={idx} position={[ux, 0.21, 0.34]}>
          <mesh rotation={[-0.45, 0, 0]}>
            <cylinderGeometry args={[0.045, 0.055, 0.09, 12]} />
            <meshStandardMaterial color="#181e28" metalness={0.8} roughness={0.35} />
          </mesh>
          <mesh position={[0, 0.042, -0.02]} rotation={[-Math.PI / 2 - 0.45, 0, 0]}>
            <circleGeometry args={[0.036, 12]} />
            <meshStandardMaterial
              color="#f2f7ff"
              emissive="#dceaff"
              emissiveIntensity={nightMode ? 2.2 : 0.05}
              toneMapped={false}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
}
