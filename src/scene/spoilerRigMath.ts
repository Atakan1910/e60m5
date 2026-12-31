import * as THREE from 'three';
import type { SpoilerAnchorOverride, SpoilerMountType } from '../config/bmwFleet';
import type { SpoilerId } from '../config/tuningConfig';

/** 5 mm flush seating embed allowance so spoiler base/feet NEVER float above trunk or roof skin */
export const SPOILER_SEAT_EMBED_M = 0.005;

/** Default spoiler span ratio relative to measured rear body width at mountZ (strictly within 78%..86%) */
export const SPOILER_DEFAULT_WIDTH_RATIO = 0.82;
export const SPOILER_MIN_WIDTH_RATIO = 0.78;
export const SPOILER_MAX_WIDTH_RATIO = 0.86;

/** Excludes interior, wheels, exhaust, antennae, emblems, and stock floating GT wings from body surface scan */
const SPOILER_SCAN_EXCLUDE_RE =
  /(wheel|tire|tyre|rim|caliper|rotor|brake|exhaust|muffler|tailpipe|pipe|interior|cockpit|seat|dash|steer|carpet|liner|undercar|chassis_under|shadow|plane|plate|plaka|badge|logo|emblem|antenna|aerial|mirror|wiper|rear_?wing|gt_?wing|spoiler_?blade|wing_?blade|wing_?upright|wing_?stand|hyd_|strut)/i;

const GRID_NX = 41;
const GRID_NZ = 96;

export interface DynamicSpoilerPlacement {
  mountType: SpoilerMountType;
  /** True when spoiler should be parented to trunkPivot so it swings open with the trunk/tailgate */
  attachToTrunkPivot: boolean;
  /** Exact anchor point in normalized sprungWrapper space (x = 0 always centered!) */
  sprungAnchor: { x: number; y: number; z: number };
  /** Anchor point in the active mount parent's local coordinate space (trunkPivot or sprungWrapper) */
  localAnchor: { x: number; y: number; z: number };
  /** True measured deck/roof surface Y at (x = 0, z = mountZ) BEFORE the 5 mm seating embed */
  surfaceY: number;
  /** True measured rear body/roof width at z = mountZ */
  rearBodyWidth: number;
  /** Computed spoiler span = rearBodyWidth * widthRatio (guaranteed <= rearBodyWidth) */
  spoilerWidth: number;
  /** Deck/roof longitudinal slope at mountZ (rad; >0 means rising toward +Z front) */
  surfacePitchRad: number;
  /** Optional car-specific pitch tweak in radians */
  pitchOverrideRad: number;
  /** Measured lateral deck crown drop from center (x=0) to outer tip (meters, >= 0) */
  lateralCrownDrop: number;
  /** Forward Z offset (meters, >= 0) for dual GT wing struts so bases sit squarely on the deck */
  gtMountDeltaZ: number;
  /** Half-spacing of GT wing twin struts (meters) */
  gtStrutHalfSpan: number;
  /** Surface Y measured right at the GT wing strut feet (±gtStrutHalfSpan, mountZ + gtMountDeltaZ) */
  gtStrutSurfaceY: number;
  /** Flush seating embed allowance applied below surfaceY (0.005 m) */
  seatEmbedM: number;
}

export interface SpoilerGeometryBundle {
  kind: Exclude<SpoilerId, 'none'>;
  /** Primary sculpted carbon or painted body-colored airfoil/lip geometry (min.y === 0 at contact!) */
  primaryGeo: THREE.BufferGeometry;
  /** Optional secondary CNC anodized aluminum strut + base bracket geometry (GT Wing only; min.y === 0!) */
  strutGeo: THREE.BufferGeometry | null;
  /** Optional carbon aero endplates geometry (GT Wing only) */
  endplateGeo: THREE.BufferGeometry | null;
  /** Local vertical offset applied to align feet precisely on crowned decks (0 for lip/ducktail) */
  localOffsetY: number;
  /** Local Z offset relative to mount anchor (0 for lip/ducktail, +gtMountDeltaZ for GT wing) */
  localOffsetZ: number;
  /** Combined local bounding box with bottom contact verified at min.y === 0 */
  bounds: THREE.Box3;
  dispose: () => void;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function collectMeshes(root: THREE.Object3D, excludeSet?: ReadonlySet<THREE.Object3D>): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if (excludeSet?.has(obj)) return;
    if (obj instanceof THREE.Mesh && obj.visible && obj.geometry) {
      const pos = obj.geometry.getAttribute('position');
      if (pos && pos.count >= 3) {
        out.push(obj);
      }
    }
  });
  return out;
}

function getMeshFilterKey(mesh: THREE.Mesh): string {
  const matName = !Array.isArray(mesh.material) ? mesh.material?.name || '' : '';
  const parentName = mesh.parent?.name || '';
  return `${parentName} ${mesh.name} ${matName}`;
}

interface HeightGrid {
  nx: number;
  nz: number;
  xMin: number;
  xMax: number;
  zMin: number;
  zMax: number;
  dx: number;
  dz: number;
  heights: Float32Array;
}

function createHeightGrid(xMin: number, xMax: number, zMin: number, zMax: number): HeightGrid {
  const heights = new Float32Array(GRID_NX * GRID_NZ);
  heights.fill(-Infinity);
  return {
    nx: GRID_NX,
    nz: GRID_NZ,
    xMin,
    xMax,
    zMin,
    zMax,
    dx: (xMax - xMin) / (GRID_NX - 1),
    dz: (zMax - zMin) / (GRID_NZ - 1),
    heights,
  };
}

/**
 * Rasterizes upper-facing triangles of `meshes` into a vertical XZ heightmap in `refRoot` local space
 * via exact 2D barycentric intersection (zero Three.js Raycaster overhead, works on 2-tri & 150k-tri meshes!).
 */
function rasterizeMeshesToGrid(
  meshes: readonly THREE.Mesh[],
  invRefMatrix: THREE.Matrix4,
  grid: HeightGrid,
  minAbsNormalY = 0.2,
): number {
  const toRef = new THREE.Matrix4();
  const v0 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const n = new THREE.Vector3();

  let hitCells = 0;

  for (const mesh of meshes) {
    mesh.updateMatrixWorld(true);
    toRef.multiplyMatrices(invRefMatrix, mesh.matrixWorld);
    const geom = mesh.geometry;
    const pos = geom.getAttribute('position');
    if (!pos) continue;
    const index = geom.getIndex();
    const triCount = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);

    for (let t = 0; t < triCount; t++) {
      const i0 = index ? index.getX(t * 3) : t * 3;
      const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;

      v0.fromBufferAttribute(pos, i0).applyMatrix4(toRef);
      v1.fromBufferAttribute(pos, i1).applyMatrix4(toRef);
      v2.fromBufferAttribute(pos, i2).applyMatrix4(toRef);

      // Fast XZ AABB reject outside rear query volume
      const triMinZ = Math.min(v0.z, v1.z, v2.z);
      const triMaxZ = Math.max(v0.z, v1.z, v2.z);
      if (triMaxZ < grid.zMin || triMinZ > grid.zMax) continue;

      const triMinX = Math.min(v0.x, v1.x, v2.x);
      const triMaxX = Math.max(v0.x, v1.x, v2.x);
      if (triMaxX < grid.xMin || triMinX > grid.xMax) continue;

      // Reject vertical walls / license wells / side panels (keep horizontal & sloped deck/roof faces)
      e1.subVectors(v1, v0);
      e2.subVectors(v2, v0);
      n.crossVectors(e1, e2);
      const nLenSq = n.lengthSq();
      if (nLenSq < 1e-12) continue;
      if (Math.abs(n.y) / Math.sqrt(nLenSq) < minAbsNormalY) continue;

      // 2D barycentric denominator in XZ plane
      const denom = (v1.z - v2.z) * (v0.x - v2.x) + (v2.x - v1.x) * (v0.z - v2.z);
      if (Math.abs(denom) < 1e-10) continue;
      const invDenom = 1 / denom;

      const ix0 = Math.max(0, Math.floor((triMinX - grid.xMin) / grid.dx));
      const ix1 = Math.min(grid.nx - 1, Math.ceil((triMaxX - grid.xMin) / grid.dx));
      const iz0 = Math.max(0, Math.floor((triMinZ - grid.zMin) / grid.dz));
      const iz1 = Math.min(grid.nz - 1, Math.ceil((triMaxZ - grid.zMin) / grid.dz));

      for (let iz = iz0; iz <= iz1; iz++) {
        const gz = grid.zMin + iz * grid.dz;
        const rowBase = iz * grid.nx;
        for (let ix = ix0; ix <= ix1; ix++) {
          const gx = grid.xMin + ix * grid.dx;
          const w0 = ((v1.z - v2.z) * (gx - v2.x) + (v2.x - v1.x) * (gz - v2.z)) * invDenom;
          if (w0 < -1e-4) continue;
          const w1 = ((v2.z - v0.z) * (gx - v2.x) + (v0.x - v2.x) * (gz - v2.z)) * invDenom;
          if (w1 < -1e-4) continue;
          const w2 = 1 - w0 - w1;
          if (w2 < -1e-4) continue;

          const yHit = w0 * v0.y + w1 * v1.y + w2 * v2.y;
          const idx = rowBase + ix;
          if (grid.heights[idx] === -Infinity) hitCells++;
          if (yHit > grid.heights[idx]) {
            grid.heights[idx] = yHit;
          }
        }
      }
    }
  }

  return hitCells;
}

/** Bilinearly samples a valid top-surface height at (x, z), searching nearest neighbors if a cell is empty */
function sampleGridHeight(grid: HeightGrid, x: number, z: number): number {
  const fx = clamp((x - grid.xMin) / grid.dx, 0, grid.nx - 1);
  const fz = clamp((z - grid.zMin) / grid.dz, 0, grid.nz - 1);
  const ix0 = Math.min(grid.nx - 2, Math.floor(fx));
  const iz0 = Math.min(grid.nz - 2, Math.floor(fz));
  const tx = fx - ix0;
  const tz = fz - iz0;

  const h00 = grid.heights[iz0 * grid.nx + ix0];
  const h10 = grid.heights[iz0 * grid.nx + (ix0 + 1)];
  const h01 = grid.heights[(iz0 + 1) * grid.nx + ix0];
  const h11 = grid.heights[(iz0 + 1) * grid.nx + (ix0 + 1)];

  if (h00 > -1e5 && h10 > -1e5 && h01 > -1e5 && h11 > -1e5) {
    const a = h00 + (h10 - h00) * tx;
    const b = h01 + (h11 - h01) * tx;
    return a + (b - a) * tz;
  }

  // Fallback: weighted average of nearby valid cells within radius 2
  const cx = Math.round(fx);
  const cz = Math.round(fz);
  let sumW = 0;
  let sumY = 0;
  for (let dz = -2; dz <= 2; dz++) {
    const iz = cz + dz;
    if (iz < 0 || iz >= grid.nz) continue;
    for (let dx = -2; dx <= 2; dx++) {
      const ix = cx + dx;
      if (ix < 0 || ix >= grid.nx) continue;
      const h = grid.heights[iz * grid.nx + ix];
      if (h > -1e5) {
        const w = 1 / (1 + dx * dx + dz * dz);
        sumW += w;
        sumY += h * w;
      }
    }
  }
  return sumW > 0 ? sumY / sumW : -Infinity;
}

/** Computes a robust upper-band height (65th percentile across |x| <= bandHalfX) for each Z slice */
function buildCenterProfile(grid: HeightGrid, bandHalfX: number): Float32Array {
  const profile = new Float32Array(grid.nz);
  profile.fill(-Infinity);
  const scratch: number[] = [];

  const ixStart = Math.max(0, Math.floor((-bandHalfX - grid.xMin) / grid.dx));
  const ixEnd = Math.min(grid.nx - 1, Math.ceil((bandHalfX - grid.xMin) / grid.dx));

  for (let iz = 0; iz < grid.nz; iz++) {
    scratch.length = 0;
    const rowBase = iz * grid.nx;
    for (let ix = ixStart; ix <= ixEnd; ix++) {
      const h = grid.heights[rowBase + ix];
      if (h > -1e5) scratch.push(h);
    }
    if (scratch.length === 0) continue;
    scratch.sort((a, b) => a - b);
    const pIdx = Math.min(scratch.length - 1, Math.floor(scratch.length * 0.65));
    profile[iz] = scratch[pIdx];
  }

  return profile;
}

/** Measures true lateral exterior width of the body/roof at z = mountZ around height surfaceY */
function measureWidthAtZ(
  grid: HeightGrid,
  mountZ: number,
  surfaceY: number,
  minDeltaBelow: number,
  maxDeltaAbove: number,
  fallbackWidth: number,
): number {
  const izCenter = clamp(Math.round((mountZ - grid.zMin) / grid.dz), 0, grid.nz - 1);
  let maxLeft = 0;
  let maxRight = 0;

  for (let dz = -1; dz <= 2; dz++) {
    const iz = izCenter + dz;
    if (iz < 0 || iz >= grid.nz) continue;
    const rowBase = iz * grid.nx;
    for (let ix = 0; ix < grid.nx; ix++) {
      const h = grid.heights[rowBase + ix];
      if (h < surfaceY - minDeltaBelow || h > surfaceY + maxDeltaAbove) continue;
      const gx = grid.xMin + ix * grid.dx;
      if (gx > maxLeft) maxLeft = gx;
      if (-gx > maxRight) maxRight = -gx;
    }
  }

  const symmetricSpan =
    maxLeft > 0.2 && maxRight > 0.2
      ? Math.min(maxLeft, maxRight) * 2
      : Math.max(maxLeft, maxRight) * 2;
  if (symmetricSpan < 0.6) return fallbackWidth;
  return symmetricSpan;
}

/**
 * Dynamically scans any normalized vehicle (`sprungWrapper`, front = +Z, rear = -Z, ground = Y=0)
 * to compute millimeter-accurate, zero-gap spoiler placement, width, pitch, crown drop,
 * and automatic trunk-lid parenting!
 */
export function computeDynamicSpoilerPlacement(
  sprungWrapper: THREE.Object3D,
  trunkPivot: THREE.Group | null,
  options?: {
    override?: SpoilerAnchorOverride;
    excludeObjects?: ReadonlySet<THREE.Object3D>;
    fallbackLengthMeters?: number;
  },
): DynamicSpoilerPlacement {
  sprungWrapper.updateMatrixWorld(true);
  const invSprung = new THREE.Matrix4().copy(sprungWrapper.matrixWorld).invert();

  const allMeshes = collectMeshes(sprungWrapper, options?.excludeObjects);
  const filteredBodyMeshes = allMeshes.filter((m) => !SPOILER_SCAN_EXCLUDE_RE.test(getMeshFilterKey(m)));
  const scanMeshes = filteredBodyMeshes.length >= 1 ? filteredBodyMeshes : allMeshes;

  // Compute exact normalized body bounding box in sprungWrapper space
  const bodyBox = new THREE.Box3();
  const tmpBox = new THREE.Box3();
  const toRef = new THREE.Matrix4();
  for (const m of scanMeshes) {
    m.updateMatrixWorld(true);
    toRef.multiplyMatrices(invSprung, m.matrixWorld);
    m.geometry.computeBoundingBox();
    if (m.geometry.boundingBox && !m.geometry.boundingBox.isEmpty()) {
      tmpBox.copy(m.geometry.boundingBox).applyMatrix4(toRef);
      bodyBox.union(tmpBox);
    }
  }

  const fallbackLen = options?.fallbackLengthMeters ?? 4.8;
  if (bodyBox.isEmpty()) {
    const rearZ = -fallbackLen * 0.5 + 0.14;
    return {
      mountType: options?.override?.mountType ?? 'trunk',
      attachToTrunkPivot: false,
      sprungAnchor: { x: 0, y: 0.94 - SPOILER_SEAT_EMBED_M, z: rearZ },
      localAnchor: { x: 0, y: 0.94 - SPOILER_SEAT_EMBED_M, z: rearZ },
      surfaceY: 0.94,
      rearBodyWidth: 1.72,
      spoilerWidth: 1.72 * SPOILER_DEFAULT_WIDTH_RATIO,
      surfacePitchRad: 0,
      pitchOverrideRad: ((options?.override?.pitchDeg ?? 0) * Math.PI) / 180,
      lateralCrownDrop: 0.012,
      gtMountDeltaZ: 0.045,
      gtStrutHalfSpan: 1.72 * SPOILER_DEFAULT_WIDTH_RATIO * 0.27,
      gtStrutSurfaceY: 0.94,
      seatEmbedM: SPOILER_SEAT_EMBED_M,
    };
  }

  const bodyMinZ = bodyBox.min.z;
  const bodyMaxZ = bodyBox.max.z;
  const bodyLength = Math.max(2.6, bodyMaxZ - bodyMinZ);
  const bodyWidth = Math.max(1.3, bodyBox.max.x - bodyBox.min.x);
  const rearScanMaxZ = bodyMinZ + bodyLength * 0.62;

  const bodyGrid = createHeightGrid(-bodyWidth * 0.53, bodyWidth * 0.53, bodyMinZ, rearScanMaxZ);
  rasterizeMeshesToGrid(scanMeshes, invSprung, bodyGrid, 0.2);

  // Measure cabin roof height across the mid-rear roof section (immune to tiny shark-fin antennas!)
  const bodyProfile = buildCenterProfile(bodyGrid, bodyWidth * 0.26);
  let roofY = bodyBox.max.y * 0.92;
  let peakProfileY = -Infinity;
  for (let iz = 0; iz < bodyGrid.nz; iz++) {
    if (bodyProfile[iz] > peakProfileY) peakProfileY = bodyProfile[iz];
  }
  if (peakProfileY > 0.5) {
    roofY = peakProfileY;
  }

  // Locate rear-most Z where roofline still holds within 11.5 cm of roofY (requires 2 adjacent slices)
  let roofRearZ = bodyMinZ + bodyLength * 0.35;
  for (let iz = 0; iz < bodyGrid.nz - 1; iz++) {
    if (bodyProfile[iz] >= roofY - 0.115 && bodyProfile[iz + 1] >= roofY - 0.115) {
      roofRearZ = bodyGrid.zMin + iz * bodyGrid.dz;
      break;
    }
  }
  const roofRearOffsetFrac = (roofRearZ - bodyMinZ) / bodyLength;

  // Evaluate trunkPivot bounds if present so we distinguish genuine rear trunks vs front frunks!
  let trunkBox: THREE.Box3 | null = null;
  let trunkGrid: HeightGrid | null = null;
  let trunkProfile: Float32Array | null = null;
  let isValidRearTrunk = false;

  if (trunkPivot) {
    const trunkMeshes = collectMeshes(trunkPivot, options?.excludeObjects);
    const filteredTrunk = trunkMeshes.filter((m) => !SPOILER_SCAN_EXCLUDE_RE.test(getMeshFilterKey(m)));
    const scanTrunk = filteredTrunk.length >= 1 ? filteredTrunk : trunkMeshes;
    if (scanTrunk.length > 0) {
      const tb = new THREE.Box3();
      for (const m of scanTrunk) {
        m.updateMatrixWorld(true);
        toRef.multiplyMatrices(invSprung, m.matrixWorld);
        m.geometry.computeBoundingBox();
        if (m.geometry.boundingBox && !m.geometry.boundingBox.isEmpty()) {
          tmpBox.copy(m.geometry.boundingBox).applyMatrix4(toRef);
          tb.union(tmpBox);
        }
      }
      if (!tb.isEmpty() && tb.min.z < bodyMinZ + bodyLength * 0.3 && tb.max.z < bodyMaxZ - bodyLength * 0.22) {
        trunkBox = tb;
        isValidRearTrunk = true;
        const tg = createHeightGrid(-bodyWidth * 0.53, bodyWidth * 0.53, bodyMinZ, rearScanMaxZ);
        const hits = rasterizeMeshesToGrid(scanTrunk, invSprung, tg, 0.2);
        if (hits >= 8) {
          trunkGrid = tg;
          trunkProfile = buildCenterProfile(tg, bodyWidth * 0.24);
        }
      }
    }
  }

  // Decide mountType: explicit override wins; otherwise auto-detect hatchback/wagon/SUV roof vs trunk deck
  const mountType: SpoilerMountType =
    options?.override?.mountType ?? (roofRearOffsetFrac < 0.22 ? 'roof' : 'trunk');

  const widthRatio = clamp(
    options?.override?.widthRatio ?? SPOILER_DEFAULT_WIDTH_RATIO,
    SPOILER_MIN_WIDTH_RATIO,
    SPOILER_MAX_WIDTH_RATIO,
  );
  const overrideOffsetY = options?.override?.offsetY ?? 0;
  const overrideOffsetZ = options?.override?.offsetZ ?? 0;
  const pitchOverrideRad = ((options?.override?.pitchDeg ?? 0) * Math.PI) / 180;

  let mountZ: number;
  let surfaceY: number;
  let rearBodyWidth: number;
  let attachToTrunkPivot = false;
  let gtMountDeltaZ = 0.045;

  if (mountType === 'roof') {
    // Roof spoiler sits solidly on the rear trailing edge of the roofline!
    mountZ = clamp(roofRearZ + 0.055 + overrideOffsetZ, bodyMinZ + 0.04, bodyMinZ + bodyLength * 0.36);
    const sampledRoofY = sampleGridHeight(bodyGrid, 0, mountZ);
    surfaceY = sampledRoofY > 0.5 ? sampledRoofY : roofY;

    // Measure actual roofline width at mountZ (strictly near roof height so fenders below don't inflate it!)
    rearBodyWidth = clamp(
      measureWidthAtZ(bodyGrid, mountZ, surfaceY, 0.14, 0.06, bodyWidth * 0.78),
      bodyWidth * 0.56,
      bodyWidth * 0.94,
    );
    gtMountDeltaZ = 0.03;

    // Parent to trunkPivot ONLY if the hatchback tailgate itself extends all the way up to the roofline!
    if (isValidRearTrunk && trunkBox && trunkBox.max.y >= roofY - 0.12 && trunkBox.min.z <= mountZ + 0.12) {
      attachToTrunkPivot = true;
    }
  } else {
    // Trunk-deck spoiler: use trunkGrid when available for surgical rear-edge detection, else bodyGrid
    const deckGrid = trunkGrid ?? bodyGrid;
    const deckProfile = trunkProfile ?? bodyProfile;

    // Sample deck plateau height in the solid trunk zone (6%..16% forward of rear bumper)
    const izStart = clamp(Math.round((bodyMinZ + bodyLength * 0.05 - deckGrid.zMin) / deckGrid.dz), 0, deckGrid.nz - 1);
    const izEnd = clamp(Math.round((bodyMinZ + bodyLength * 0.16 - deckGrid.zMin) / deckGrid.dz), izStart, deckGrid.nz - 1);
    const deckSamples: number[] = [];
    for (let iz = izStart; iz <= izEnd; iz++) {
      const h = deckProfile[iz];
      // Exclude rear window points that climb right up into the roof
      if (h > bodyBox.min.y + 0.35 && h < roofY - 0.08) {
        deckSamples.push(h);
      }
    }
    if (deckSamples.length === 0) {
      for (let iz = izStart; iz <= izEnd; iz++) {
        if (deckProfile[iz] > bodyBox.min.y + 0.3) deckSamples.push(deckProfile[iz]);
      }
    }
    deckSamples.sort((a, b) => a - b);
    const deckRefY =
      deckSamples.length > 0
        ? deckSamples[Math.floor(deckSamples.length * 0.55)]
        : bodyBox.min.y + (bodyBox.max.y - bodyBox.min.y) * 0.68;

    // Walk backward from inside the trunk deck toward bodyMinZ to find exact trailing edge before drop-off!
    let deckRearEdgeZ = bodyMinZ + bodyLength * 0.055;
    let foundEdge = false;
    const walkStartIz = clamp(
      Math.round((bodyMinZ + bodyLength * 0.14 - deckGrid.zMin) / deckGrid.dz),
      1,
      deckGrid.nz - 1,
    );
    let prevValidH = deckRefY;
    for (let iz = walkStartIz; iz >= 0; iz--) {
      const h = deckProfile[iz];
      if (h > -1e5 && h >= deckRefY - 0.095 && prevValidH - h < 0.075) {
        deckRearEdgeZ = deckGrid.zMin + iz * deckGrid.dz;
        prevValidH = h;
        foundEdge = true;
      } else if (foundEdge) {
        // Reached vertical rear fascia drop-off — stop at exact trailing edge!
        break;
      }
    }

    // Inset 6.0 cm forward from the crisp trailing edge so full lip/ducktail base sits solidly on the trunk deck
    mountZ = clamp(deckRearEdgeZ + 0.06 + overrideOffsetZ, bodyMinZ + 0.04, bodyMinZ + bodyLength * 0.28);

    const yBody = sampleGridHeight(bodyGrid, 0, mountZ);
    const yTrunk = trunkGrid ? sampleGridHeight(trunkGrid, 0, mountZ) : -Infinity;
    // Prefer the solid exterior skin (max of trunk & body at mountZ when close, preventing sub-skin burial!)
    if (yTrunk > 0.35 && yBody > 0.35) {
      surfaceY = Math.abs(yBody - yTrunk) < 0.08 ? Math.max(yTrunk, yBody) : yTrunk;
    } else if (yTrunk > 0.35) {
      surfaceY = yTrunk;
    } else if (yBody > 0.35) {
      surfaceY = yBody;
    } else {
      surfaceY = deckRefY;
    }

    // Measure actual rear shoulder/deck width at this exact Z slice (excludes side mirrors further forward!)
    rearBodyWidth = clamp(
      measureWidthAtZ(bodyGrid, mountZ, surfaceY, 0.24, 0.12, bodyWidth * 0.9),
      bodyWidth * 0.68,
      bodyWidth * 0.98,
    );
    attachToTrunkPivot = isValidRearTrunk && Boolean(trunkPivot);
  }

  const spoilerWidth = rearBodyWidth * widthRatio;
  const activeGrid = mountType === 'trunk' && trunkGrid ? trunkGrid : bodyGrid;

  // Measure local longitudinal slope (dy/dz) across ±6 cm around mountZ
  const yBack = sampleGridHeight(activeGrid, 0, mountZ - 0.05);
  const yFwd = sampleGridHeight(activeGrid, 0, mountZ + 0.07);
  let surfacePitchRad = 0;
  if (yBack > 0.3 && yFwd > 0.3) {
    // Positive surfacePitchRad => deck rises toward +Z front (typical rear-sloping fastback/trunk)
    surfacePitchRad = clamp(Math.atan2(yFwd - yBack, 0.12), -0.18, 0.22);
  }

  // Measure lateral deck crown curvature so outer tips of Lip/Ducktail hug curved trunks seamlessly!
  const outerSampleX = spoilerWidth * 0.42;
  const yLeftTip = sampleGridHeight(bodyGrid, outerSampleX, mountZ);
  const yRightTip = sampleGridHeight(bodyGrid, -outerSampleX, mountZ);
  let lateralCrownDrop = 0.008;
  if (yLeftTip > 0.3 && yRightTip > 0.3) {
    const outerAvg = (yLeftTip + yRightTip) * 0.5;
    lateralCrownDrop = clamp(surfaceY - outerAvg, 0, 0.045);
  }

  // Measure exact GT wing strut foot surface height at (±gtStrutHalfSpan, mountZ + gtMountDeltaZ)
  const gtStrutHalfSpan = spoilerWidth * 0.265;
  const gtZ = mountZ + gtMountDeltaZ;
  const yStrutL = sampleGridHeight(activeGrid, gtStrutHalfSpan, gtZ);
  const yStrutR = sampleGridHeight(activeGrid, -gtStrutHalfSpan, gtZ);
  const yStrutBodyL = sampleGridHeight(bodyGrid, gtStrutHalfSpan, gtZ);
  const yStrutBodyR = sampleGridHeight(bodyGrid, -gtStrutHalfSpan, gtZ);
  const resolvedL = yStrutL > 0.3 ? yStrutL : yStrutBodyL;
  const resolvedR = yStrutR > 0.3 ? yStrutR : yStrutBodyR;
  let gtStrutSurfaceY = surfaceY;
  if (resolvedL > 0.3 && resolvedR > 0.3) {
    // Seat at the slightly lower of left/right to guarantee zero air gap under either strut foot
    gtStrutSurfaceY = Math.min(resolvedL, resolvedR);
  } else {
    const yGtCenter = sampleGridHeight(activeGrid, 0, gtZ);
    if (yGtCenter > 0.3) gtStrutSurfaceY = yGtCenter;
  }

  // Apply 5 mm flush embed below measured surfaceY + optional car-specific offsetY
  const finalSurfaceY = surfaceY + overrideOffsetY;
  const sprungY = finalSurfaceY - SPOILER_SEAT_EMBED_M;
  const sprungAnchor = { x: 0, y: sprungY, z: mountZ };

  // Convert sprungAnchor into mount parent's local coordinate system (trunkPivot or sprungWrapper)
  let localAnchor = { ...sprungAnchor };
  if (attachToTrunkPivot && trunkPivot) {
    trunkPivot.updateMatrixWorld(true);
    const worldPt = new THREE.Vector3(sprungAnchor.x, sprungAnchor.y, sprungAnchor.z).applyMatrix4(
      sprungWrapper.matrixWorld,
    );
    const invTrunk = new THREE.Matrix4().copy(trunkPivot.matrixWorld).invert();
    worldPt.applyMatrix4(invTrunk);
    localAnchor = { x: worldPt.x, y: worldPt.y, z: worldPt.z };
  }

  return {
    mountType,
    attachToTrunkPivot,
    sprungAnchor,
    localAnchor,
    surfaceY: finalSurfaceY,
    rearBodyWidth,
    spoilerWidth,
    surfacePitchRad,
    pitchOverrideRad,
    lateralCrownDrop,
    gtMountDeltaZ,
    gtStrutHalfSpan,
    gtStrutSurfaceY: gtStrutSurfaceY + overrideOffsetY,
    seatEmbedM: SPOILER_SEAT_EMBED_M,
  };
}

// ============================================================================
// SCULPTED AERODYNAMIC SPOILER GEOMETRY BUILDERS (ZERO BOX GEOMETRIES!)
// ============================================================================

/**
 * Extrudes a 2D YZ cross-section (`shapeX = Z` with +Z front / -Z rear, `shapeY = Y` up)
 * along the car's lateral X axis centered at X = 0, then optionally applies realistic
 * tip taper, subtle planform sweep, and deck-crown vertical conformity.
 */
function extrudeYzProfileAlongX(
  shape: THREE.Shape,
  width: number,
  options: {
    steps: number;
    bevelSize?: number;
    bevelThickness?: number;
    crownDrop?: number;
    tipTaperY?: number;
    planformSweepZ?: number;
    shiftBottomToZero?: boolean;
  },
): THREE.BufferGeometry {
  const bevelSize = options.bevelSize ?? 0.003;
  const bevelThickness = options.bevelThickness ?? 0.008;
  const extrudeDepth = Math.max(0.05, width - bevelThickness * 2);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: extrudeDepth,
    steps: options.steps,
    bevelEnabled: bevelThickness > 0,
    bevelThickness,
    bevelSize,
    bevelSegments: 3,
    curveSegments: 16,
  });

  // Rotate from local (shapeX=Z, shapeY=Y, extrudeZ=depth) -> Three.js car space (X=width, Y=up, Z=front+Z/rear-Z)
  // After rotateY(-PI/2): newX = -oldZ (centered to [-w/2, +w/2]), newY = oldY, newZ = oldX!
  geo.translate(0, 0, -extrudeDepth * 0.5);
  geo.rotateY(-Math.PI * 0.5);

  const pos = geo.getAttribute('position');
  const halfW = Math.max(0.05, width * 0.5);
  const crownDrop = options.crownDrop ?? 0;
  const tipTaperY = options.tipTaperY ?? 0;
  const sweepZ = options.planformSweepZ ?? 0;

  if (crownDrop !== 0 || tipTaperY !== 0 || sweepZ !== 0) {
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);
      const u = clamp(Math.abs(x) / halfW, 0, 1);
      const u2 = u * u;

      // Gently taper height at outer 20% tips for sleek OEM M-Performance sculpted ends
      if (tipTaperY > 0 && u > 0.72) {
        const t = (u - 0.72) / 0.28;
        const smoothT = t * t * (3 - 2 * t);
        y *= 1 - tipTaperY * smoothT;
      }

      // Conform downward slightly toward curved trunk shoulders so tips never float
      if (crownDrop > 0) {
        y -= crownDrop * u2;
      }

      // Subtle aerodynamic forward/backward planform sweep
      if (sweepZ !== 0) {
        z += sweepZ * u2;
      }

      pos.setXYZ(i, x, y, z);
    }
    pos.needsUpdate = true;
  }

  geo.computeBoundingBox();
  if (options.shiftBottomToZero !== false && geo.boundingBox) {
    // Shift so center contact base (at x ≈ 0) sits cleanly at y = 0 (outer crown may dip slightly below 0 to hug curved deck!)
    let centerMinY = Infinity;
    for (let i = 0; i < pos.count; i++) {
      if (Math.abs(pos.getX(i)) <= halfW * 0.16) {
        const y = pos.getY(i);
        if (y < centerMinY) centerMinY = y;
      }
    }
    const shiftY = Number.isFinite(centerMinY) ? -centerMinY : -geo.boundingBox.min.y;
    if (Math.abs(shiftY) > 1e-6) {
      geo.translate(0, shiftY, 0);
    }
  }

  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/** Merges an array of non-indexed/indexed BufferGeometries with matching position/normal/uv attributes cleanly */
function mergeSimpleGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized = geos.map((g) => {
    const ng = g.index ? g.toNonIndexed() : g.clone();
    if (!ng.getAttribute('normal')) ng.computeVertexNormals();
    if (!ng.getAttribute('uv')) {
      const cnt = ng.getAttribute('position').count;
      const uvs = new Float32Array(cnt * 2);
      const p = ng.getAttribute('position');
      for (let i = 0; i < cnt; i++) {
        uvs[i * 2] = p.getX(i) * 3.5;
        uvs[i * 2 + 1] = (p.getZ(i) + p.getY(i)) * 3.5;
      }
      ng.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    }
    return ng;
  });

  let totalVerts = 0;
  for (const ng of normalized) totalVerts += ng.getAttribute('position').count;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);

  let offset = 0;
  for (const ng of normalized) {
    const p = ng.getAttribute('position');
    const n = ng.getAttribute('normal');
    const u = ng.getAttribute('uv');
    for (let i = 0; i < p.count; i++) {
      const idx3 = (offset + i) * 3;
      const idx2 = (offset + i) * 2;
      positions[idx3] = p.getX(i);
      positions[idx3 + 1] = p.getY(i);
      positions[idx3 + 2] = p.getZ(i);
      normals[idx3] = n.getX(i);
      normals[idx3 + 1] = n.getY(i);
      normals[idx3 + 2] = n.getZ(i);
      uvs[idx2] = u.getX(i);
      uvs[idx2 + 1] = u.getY(i);
    }
    offset += p.count;
    ng.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Builds sculpted, millimeter-fitted 3D spoiler geometries for the active vehicle's exact placement:
 * - `'lip'`: Sleek M-Performance low-profile wedge lip (curved to deck crown)
 * - `'ducktail'`: Integrated upward-swept CSL ducktail kick spoiler (body-colored)
 * - `'gt_wing'`: Authentic inverted Clark-Y / NACA airfoil mainplane + swept endplates + twin CNC uprights with flush base brackets
 */
export function buildSpoilerGeometryBundle(
  kind: Exclude<SpoilerId, 'none'>,
  placement: DynamicSpoilerPlacement,
): SpoilerGeometryBundle {
  const width = placement.spoilerWidth;
  const crown = Math.min(0.028, placement.lateralCrownDrop);

  if (kind === 'lip') {
    // YZ profile: +Z front leading blend (z = +0.052, y = 0) -> crisp rear Gurney kick (z = -0.064, y = 0.036)
    const shape = new THREE.Shape();
    shape.moveTo(0.052, 0.0);
    shape.lineTo(-0.054, 0.0);
    shape.quadraticCurveTo(-0.064, 0.018, -0.062, 0.036);
    shape.quadraticCurveTo(-0.026, 0.028, 0.016, 0.014);
    shape.quadraticCurveTo(0.04, 0.006, 0.052, 0.0);

    const primaryGeo = extrudeYzProfileAlongX(shape, width, {
      steps: 24,
      bevelSize: 0.0025,
      bevelThickness: 0.012,
      crownDrop: crown,
      tipTaperY: 0.38,
      planformSweepZ: 0.018, // gently curves forward along outer rear deck corners!
    });

    const bounds = primaryGeo.boundingBox!.clone();
    return {
      kind,
      primaryGeo,
      strutGeo: null,
      endplateGeo: null,
      localOffsetY: 0,
      localOffsetZ: 0,
      bounds,
      dispose: () => primaryGeo.dispose(),
    };
  }

  if (kind === 'ducktail') {
    // Sculpted CSL / Porsche Touring integrated ducktail: flush broad foot + sweeping concave kick!
    const shape = new THREE.Shape();
    shape.moveTo(0.092, 0.0);
    shape.lineTo(-0.056, 0.0);
    shape.bezierCurveTo(-0.072, 0.03, -0.086, 0.066, -0.088, 0.094);
    shape.quadraticCurveTo(-0.082, 0.102, -0.072, 0.095);
    shape.bezierCurveTo(-0.034, 0.056, 0.018, 0.024, 0.092, 0.0);

    const primaryGeo = extrudeYzProfileAlongX(shape, width, {
      steps: 28,
      bevelSize: 0.0035,
      bevelThickness: 0.016,
      crownDrop: crown,
      tipTaperY: 0.34,
      planformSweepZ: 0.022,
    });

    const bounds = primaryGeo.boundingBox!.clone();
    return {
      kind,
      primaryGeo,
      strutGeo: null,
      endplateGeo: null,
      localOffsetY: 0,
      localOffsetZ: 0,
      bounds,
      dispose: () => primaryGeo.dispose(),
    };
  }

  // ==================== KARBON GT KANAT (HIGH-DOWNFORCE AIRFOIL + ENDPLATES + CNC STRUTS) ====================
  const isRoof = placement.mountType === 'roof';
  const bladeHeight = isRoof ? 0.125 : 0.205;
  const chord = isRoof ? 0.21 : 0.245;
  const halfC = chord * 0.5;
  const bladeCenterZ = -0.035; // slight rearward sweep behind strut mounting bolts

  // 1. Authentic inverted Clark-Y / NACA high-downforce airfoil cross-section in YZ:
  //    Rounded thicker leading edge at +Z (front, slightly lower), high-camber Venturi underside,
  //    sharp upward-kicked trailing edge at -Z (rear, higher -> positive downforce AoA!)
  const foil = new THREE.Shape();
  const leZ = bladeCenterZ + halfC;
  const teZ = bladeCenterZ - halfC;
  const leY = bladeHeight - 0.008;
  const teY = bladeHeight + 0.024;

  foil.moveTo(leZ, leY);
  // Gently concave upper pressure surface rising cleanly to sharp trailing edge
  foil.bezierCurveTo(
    bladeCenterZ + halfC * 0.45,
    bladeHeight + 0.009,
    bladeCenterZ - halfC * 0.35,
    bladeHeight + 0.016,
    teZ,
    teY,
  );
  // Crisp 3 mm Gurney trailing lip thickness
  foil.lineTo(teZ + 0.002, teY - 0.004);
  // Cambered Venturi low-pressure underside curving smoothly back into rounded nose
  foil.bezierCurveTo(
    bladeCenterZ - halfC * 0.3,
    bladeHeight - 0.009,
    bladeCenterZ + halfC * 0.5,
    bladeHeight - 0.028,
    leZ,
    leY - 0.006,
  );
  foil.quadraticCurveTo(leZ + 0.006, leY - 0.003, leZ, leY);

  const primaryGeo = extrudeYzProfileAlongX(foil, Math.max(0.4, width - 0.018), {
    steps: 24,
    bevelSize: 0.0015,
    bevelThickness: 0.004,
    crownDrop: 0,
    tipTaperY: 0,
    planformSweepZ: -0.022, // subtle motorsport wingtip sweep toward rear (-Z)
    shiftBottomToZero: false,
  });

  // 2. Contoured Aero Endplates (Left & Right caps — flush within exact ±width/2 envelope!)
  const epShape = new THREE.Shape();
  const epFrontZ = leZ + 0.024;
  const epRearZ = teZ - 0.034;
  const epBotY = bladeHeight - 0.056;
  const epTopY = bladeHeight + 0.068;
  epShape.moveTo(epFrontZ, epBotY + 0.025);
  epShape.quadraticCurveTo(epFrontZ + 0.008, bladeHeight + 0.01, epFrontZ - 0.03, epTopY - 0.012);
  epShape.lineTo(epRearZ + 0.015, epTopY);
  epShape.lineTo(epRearZ, epTopY - 0.025);
  epShape.lineTo(epRearZ + 0.012, epBotY + 0.015);
  epShape.lineTo(epRearZ + 0.045, epBotY);
  epShape.lineTo(epFrontZ - 0.025, epBotY + 0.012);
  epShape.closePath();

  const makeEndplate = (side: 1 | -1) => {
    const g = extrudeYzProfileAlongX(epShape, 0.009, {
      steps: 1,
      bevelSize: 0.0015,
      bevelThickness: 0.002,
      shiftBottomToZero: false,
    });
    g.translate(side * (width * 0.5 - 0.006), 0, -0.02);
    return g;
  };
  const epL = makeEndplate(1);
  const epR = makeEndplate(-1);
  const endplateGeo = mergeSimpleGeometries([epL, epR]);
  epL.dispose();
  epR.dispose();

  // 3. Twin Swept CNC Aluminum Uprights + Contoured Flush Base Mounting Feet (EXACT min.y === 0!)
  const strutShape = new THREE.Shape();
  strutShape.moveTo(0.046, 0.008);
  strutShape.lineTo(-0.042, 0.008);
  strutShape.bezierCurveTo(-0.058, bladeHeight * 0.45, -0.068, bladeHeight * 0.78, -0.054, bladeHeight - 0.006);
  strutShape.lineTo(0.018, bladeHeight - 0.012);
  strutShape.bezierCurveTo(0.014, bladeHeight * 0.56, 0.032, bladeHeight * 0.3, 0.046, 0.008);

  const footShape = new THREE.Shape();
  footShape.moveTo(0.06, 0.0);
  footShape.lineTo(-0.056, 0.0);
  footShape.lineTo(-0.052, 0.012);
  footShape.lineTo(0.054, 0.012);
  footShape.closePath();

  const strutHalfSpan = placement.gtStrutHalfSpan;
  const strutParts: THREE.BufferGeometry[] = [];
  for (const side of [1, -1] as const) {
    const upright = extrudeYzProfileAlongX(strutShape, 0.018, {
      steps: 1,
      bevelSize: 0.002,
      bevelThickness: 0.003,
      shiftBottomToZero: false,
    });
    upright.translate(side * strutHalfSpan, 0, 0);

    const foot = extrudeYzProfileAlongX(footShape, 0.052, {
      steps: 1,
      bevelSize: 0.002,
      bevelThickness: 0.004,
      shiftBottomToZero: false,
    });
    // Guarantee exact foot bottom === 0.0 (no bevel dip below zero)
    foot.computeBoundingBox();
    if (foot.boundingBox) {
      foot.translate(side * strutHalfSpan, -foot.boundingBox.min.y, 0);
    }

    strutParts.push(upright, foot);
  }
  const strutGeo = mergeSimpleGeometries(strutParts);
  for (const g of strutParts) g.dispose();

  // Compute combined bounding box & exact vertical offset to seat struts onto gtStrutSurfaceY!
  const bounds = new THREE.Box3();
  primaryGeo.computeBoundingBox();
  endplateGeo.computeBoundingBox();
  strutGeo.computeBoundingBox();
  if (primaryGeo.boundingBox) bounds.union(primaryGeo.boundingBox);
  if (endplateGeo.boundingBox) bounds.union(endplateGeo.boundingBox);
  if (strutGeo.boundingBox) bounds.union(strutGeo.boundingBox);

  const localOffsetY = clamp(placement.gtStrutSurfaceY - placement.surfaceY, -0.06, 0.04);

  return {
    kind,
    primaryGeo,
    strutGeo,
    endplateGeo,
    localOffsetY,
    localOffsetZ: placement.gtMountDeltaZ,
    bounds,
    dispose: () => {
      primaryGeo.dispose();
      strutGeo.dispose();
      endplateGeo.dispose();
    },
  };
}

// ============================================================================
// PROCEDURAL 2x2 TWILL CARBON FIBER TEXTURE (CACHED SINGLETON — ZERO PER-RENDER ALLOC)
// ============================================================================

let cachedCarbonTextures: {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} | null = null;

/**
 * Generates and caches a crisp seamless 2x2 diagonal twill carbon-fiber weave texture pair
 * (diffuse + bumpMap) for glossy clearcoated spoilers. Safely returns null in headless Node tests.
 */
export function getSharedCarbonFiberTextures(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} | null {
  if (cachedCarbonTextures) return cachedCarbonTextures;
  if (typeof document === 'undefined') return null;

  const size = 128;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');
  if (!cCtx || !bCtx) return null;

  const cell = 8; // 16 cells across 128px => crisp fine 2x2 carbon weave
  for (let row = 0; row < size / cell; row++) {
    for (let col = 0; col < size / cell; col++) {
      // Classic 2x2 twill weave phase shifts by 1 each row
      const phase = (col + row) % 4;
      const isWarp = phase < 2;
      const x = col * cell;
      const y = row * cell;

      const cGrad = isWarp
        ? cCtx.createLinearGradient(x, y, x + cell, y)
        : cCtx.createLinearGradient(x, y, x, y + cell);
      if (isWarp) {
        cGrad.addColorStop(0, '#101319');
        cGrad.addColorStop(0.5, '#2b313d');
        cGrad.addColorStop(1, '#12151c');
      } else {
        cGrad.addColorStop(0, '#0a0c10');
        cGrad.addColorStop(0.5, '#1b2029');
        cGrad.addColorStop(1, '#0c0f14');
      }
      cCtx.fillStyle = cGrad;
      cCtx.fillRect(x, y, cell, cell);

      // Subtle micro-seam between tows
      cCtx.strokeStyle = 'rgba(0, 0, 0, 0.38)';
      cCtx.lineWidth = 0.6;
      cCtx.strokeRect(x + 0.3, y + 0.3, cell - 0.6, cell - 0.6);

      const bGrad = isWarp
        ? bCtx.createLinearGradient(x, y, x + cell, y)
        : bCtx.createLinearGradient(x, y, x, y + cell);
      bGrad.addColorStop(0, '#444444');
      bGrad.addColorStop(0.5, isWarp ? '#e6e6e6' : '#b8b8b8');
      bGrad.addColorStop(1, '#444444');
      bCtx.fillStyle = bGrad;
      bCtx.fillRect(x, y, cell, cell);
    }
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(6, 2);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(6, 2);
  bumpMap.anisotropy = 4;

  cachedCarbonTextures = { map, bumpMap };
  return cachedCarbonTextures;
}
