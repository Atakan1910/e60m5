import * as THREE from 'three';

export type OpticPartKind =
  | 'angel_ring'
  | 'eyebrow'
  | 'signal_left'
  | 'signal_right'
  | 'xenon_lens'
  | 'keep';

export type DoorSlot = 'fl' | 'fr' | 'rl' | 'rr' | null;

export interface SplitComponent {
  geometry: THREE.BufferGeometry;
  min: THREE.Vector3;
  max: THREE.Vector3;
  size: THREE.Vector3;
  center: THREE.Vector3;
  vertexCount: number;
}

/**
 * Splits an indexed BufferGeometry into connected triangle components
 * so individual CAD-modeled light optics (Angel Eyes rings, LCI eyebrow,
 * corner LED turn-signal louvers, fender repeaters, rear LED cells)
 * can each receive their own dedicated emissive material without any
 * floating/fake overlay geometry.
 */
export function splitGeometryByComponents(geometry: THREE.BufferGeometry): SplitComponent[] {
  const posAttr = geometry.getAttribute('position');
  const indexAttr = geometry.getIndex();
  if (!posAttr || !indexAttr) return [];

  const vertCount = posAttr.count;
  const idxArr = indexAttr.array;
  const triCount = Math.floor(idxArr.length / 3);

  // Union-Find over vertices for O(V + T) component extraction
  const parent = new Int32Array(vertCount);
  for (let i = 0; i < vertCount; i++) parent[i] = i;

  const find = (x: number): number => {
    let r = x;
    while (parent[r] !== r) r = parent[r];
    let curr = x;
    while (parent[curr] !== r) {
      const next = parent[curr];
      parent[curr] = r;
      curr = next;
    }
    return r;
  };

  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };

  for (let t = 0; t < triCount; t++) {
    const a = idxArr[t * 3];
    const b = idxArr[t * 3 + 1];
    const c = idxArr[t * 3 + 2];
    union(a, b);
    union(b, c);
  }

  // Group triangles by component root
  const compTris = new Map<number, number[]>();
  for (let t = 0; t < triCount; t++) {
    const a = idxArr[t * 3];
    const root = find(a);
    let list = compTris.get(root);
    if (!list) {
      list = [];
      compTris.set(root, list);
    }
    list.push(a, idxArr[t * 3 + 1], idxArr[t * 3 + 2]);
  }

  const results: SplitComponent[] = [];
  const attrEntries = Object.entries(geometry.attributes);

  for (const indices of compTris.values()) {
    // Remap ONLY vertices used by this component into compact attribute buffers
    // so Three.js Box3.expandByObject() & raycasting compute exact per-part bounds!
    const remap = new Map<number, number>();
    const compactVerts: number[] = [];
    const newIndices = new Array<number>(indices.length);

    for (let i = 0; i < indices.length; i++) {
      const oldIdx = indices[i];
      let newIdx = remap.get(oldIdx);
      if (newIdx === undefined) {
        newIdx = compactVerts.length;
        remap.set(oldIdx, newIdx);
        compactVerts.push(oldIdx);
      }
      newIndices[i] = newIdx;
    }

    const subGeo = new THREE.BufferGeometry();
    for (const [attrName, attr] of attrEntries) {
      const itemSize = attr.itemSize;
      const out = new Float32Array(compactVerts.length * itemSize);
      for (let i = 0; i < compactVerts.length; i++) {
        const oldIdx = compactVerts[i];
        const base = i * itemSize;
        if (itemSize >= 1) out[base] = attr.getX(oldIdx);
        if (itemSize >= 2) out[base + 1] = attr.getY(oldIdx);
        if (itemSize >= 3) out[base + 2] = attr.getZ(oldIdx);
        if (itemSize >= 4) out[base + 3] = attr.getW(oldIdx);
      }
      subGeo.setAttribute(attrName, new THREE.BufferAttribute(out, itemSize, attr.normalized));
    }
    subGeo.setIndex(newIndices);
    subGeo.computeBoundingBox();
    subGeo.computeBoundingSphere();

    const min = subGeo.boundingBox?.min.clone() ?? new THREE.Vector3();
    const max = subGeo.boundingBox?.max.clone() ?? new THREE.Vector3();
    const size = new THREE.Vector3().subVectors(max, min);
    const center = new THREE.Vector3().addVectors(min, max).multiplyScalar(0.5);

    results.push({
      geometry: subGeo,
      min,
      max,
      size,
      center,
      vertexCount: compactVerts.length,
    });
  }

  return results;
}

/**
 * Merges multiple indexed BufferGeometries (from the same split source mesh)
 * into a single compacted BufferGeometry so hundreds of CAD sub-islands become
 * ONE GPU draw call instead of hundreds.
 */
export function mergeSplitGeometries(geometries: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (geometries.length === 0) return null;
  if (geometries.length === 1) return geometries[0];

  const first = geometries[0];
  const attrNames = Object.keys(first.attributes);
  const attrMeta = attrNames.map((name) => {
    const a = first.getAttribute(name);
    return { name, itemSize: a.itemSize, normalized: a.normalized };
  });

  let totalVerts = 0;
  let totalIndices = 0;
  for (const g of geometries) {
    const pos = g.getAttribute('position');
    const idx = g.getIndex();
    if (!pos || !idx) continue;
    totalVerts += pos.count;
    totalIndices += idx.count;
  }
  if (totalVerts === 0 || totalIndices === 0) return null;

  const merged = new THREE.BufferGeometry();
  const arrays = new Map<string, Float32Array>();
  for (const meta of attrMeta) {
    arrays.set(meta.name, new Float32Array(totalVerts * meta.itemSize));
  }
  const mergedIndices =
    totalVerts > 65535 ? new Uint32Array(totalIndices) : new Uint16Array(totalIndices);

  let vertOffset = 0;
  let indexOffset = 0;

  for (const g of geometries) {
    const pos = g.getAttribute('position');
    const idx = g.getIndex();
    if (!pos || !idx) continue;
    const count = pos.count;

    for (const meta of attrMeta) {
      const src = g.getAttribute(meta.name);
      const dst = arrays.get(meta.name);
      if (!src || !dst) continue;
      const itemSize = meta.itemSize;
      const baseVert = vertOffset * itemSize;
      if (src.array instanceof Float32Array && src.array.length === count * itemSize) {
        dst.set(src.array, baseVert);
      } else {
        for (let i = 0; i < count; i++) {
          const dstIdx = baseVert + i * itemSize;
          if (itemSize >= 1) dst[dstIdx] = src.getX(i);
          if (itemSize >= 2) dst[dstIdx + 1] = src.getY(i);
          if (itemSize >= 3) dst[dstIdx + 2] = src.getZ(i);
          if (itemSize >= 4) dst[dstIdx + 3] = src.getW(i);
        }
      }
    }

    const srcIdx = idx.array;
    for (let i = 0; i < idx.count; i++) {
      mergedIndices[indexOffset + i] = srcIdx[i] + vertOffset;
    }

    vertOffset += count;
    indexOffset += idx.count;
  }

  for (const meta of attrMeta) {
    const arr = arrays.get(meta.name);
    if (arr) {
      merged.setAttribute(meta.name, new THREE.BufferAttribute(arr, meta.itemSize, meta.normalized));
    }
  }
  merged.setIndex(new THREE.BufferAttribute(mergedIndices, 1));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();

  return merged;
}

/**
 * Classifies a native-space CAD sub-component of the 2009 BMW M5 E60 LCI
 * headlights, taillights, and fender side repeaters.
 */
export function classifyE60OpticComponent(
  meshName: string,
  min: THREE.Vector3,
  max: THREE.Vector3,
  size: THREE.Vector3,
  center: THREE.Vector3,
): OpticPartKind {
  // 1. Front Headlight Reflector Optics (Angel Eyes rings + LCI eyebrow + outer turn signal reflector)
  if (/headlight(L|R)_textured_reflector/i.test(meshName)) {
    const isLeft = /headlightL/i.test(meshName);
    const signalKind: OpticPartKind = isLeft ? 'signal_left' : 'signal_right';

    // Exact CAD Outer & Inner Angel Eyes Corona Rings (circular ~12.9cm and ~10.0cm thin rings)
    const isCircular = Math.abs(size.x - size.y) < 0.015;
    const isThinZ = size.z < 0.02;
    if (isCircular && isThinZ && size.x >= 0.088 && size.x <= 0.145) {
      return 'angel_ring';
    }

    // Exact CAD Swept Upper E60 LCI Amber LED Eyebrow (y_max > 0.60, spans ~0.23m x 0.27m along top)
    if (max.y > 0.6 && size.z > 0.18) {
      return 'eyebrow';
    }

    // Exact CAD Outer Corner Turn Signal Bulb & Reflector (|x| > 0.72)
    if (Math.abs(center.x) > 0.72 && max.y <= 0.605) {
      return signalKind;
    }

    return 'keep';
  }

  // 2. Front Headlight Clear Glass Details (Outer stacked LED turn signal louvers + inner lenses)
  if (/headlight(L|R)_detail_glass_clear/i.test(meshName)) {
    const isLeft = /headlightL/i.test(meshName);
    const signalKind: OpticPartKind = isLeft ? 'signal_left' : 'signal_right';

    // Outer stacked E60 LCI LED turn-signal louvers sit cleanly at |x| > 0.715
    if (Math.abs(center.x) > 0.715) {
      return signalKind;
    }

    return 'keep';
  }

  // 3. M5 Front Fender Side Turn Signal Repeaters (body_detail_glass_clear & body_textured_reflector)
  if (/body_(detail_glass_clear|textured_reflector)/i.test(meshName)) {
    if (Math.abs(center.x) > 0.85 && center.y > 0.43 && center.y < 0.52 && center.z < -0.95) {
      return center.x < 0 ? 'signal_left' : 'signal_right';
    }
    return 'keep';
  }

  // 4. Rear E60 LCI Tail Light Upper Clear/Amber LED Turn Signal Strip
  if (/taillight(L|R)_detail_glass_clear/i.test(meshName)) {
    return /taillightL/i.test(meshName) ? 'signal_left' : 'signal_right';
  }

  // 5. Rear E60 LCI Tail Light Individual 2-Row LED Turn Signal Reflector Cells (y > 0.72)
  if (/taillight(L|R)_textured_reflector/i.test(meshName)) {
    if (min.y >= 0.72 && max.y <= 0.82 && Math.abs(center.x) > 0.49) {
      return /taillightL/i.test(meshName) ? 'signal_left' : 'signal_right';
    }
    return 'keep';
  }

  return 'keep';
}

export interface EngineBayCarveBounds {
  maxAbsX?: number;
  minY?: number;
  minZ?: number;
  maxZ?: number;
}

/**
 * Removes ONLY the flat Forza horizontal blocker triangles inside the
 * front engine bay cavity on body_frame and body_black so the true deep
 * engine bay opens beneath the hood across E30..F10 models.
 */
export function carveEngineBayBlocker(
  geometry: THREE.BufferGeometry,
  bounds?: EngineBayCarveBounds,
): {
  geometry: THREE.BufferGeometry;
  removedTriangles: number;
} {
  const posAttr = geometry.getAttribute('position');
  const indexAttr = geometry.getIndex();
  if (!posAttr || !indexAttr) {
    return { geometry, removedTriangles: 0 };
  }

  const maxAbsX = bounds?.maxAbsX ?? 0.72;
  const minY = bounds?.minY ?? 0.45;
  const minZ = bounds?.minZ ?? -2.25;
  const maxZ = bounds?.maxZ ?? -1.15;

  const idxArr = indexAttr.array;
  const triCount = Math.floor(idxArr.length / 3);
  const kept: number[] = [];
  let removedTriangles = 0;

  for (let t = 0; t < triCount; t++) {
    const i0 = idxArr[t * 3];
    const i1 = idxArr[t * 3 + 1];
    const i2 = idxArr[t * 3 + 2];

    const cx = (posAttr.getX(i0) + posAttr.getX(i1) + posAttr.getX(i2)) / 3;
    const cy = (posAttr.getY(i0) + posAttr.getY(i1) + posAttr.getY(i2)) / 3;
    const cz = (posAttr.getZ(i0) + posAttr.getZ(i1) + posAttr.getZ(i2)) / 3;

    const isEngineBaySeal =
      Math.abs(cx) < maxAbsX && cz < maxZ && cz > minZ && cy > minY;

    if (isEngineBaySeal) {
      removedTriangles++;
    } else {
      kept.push(i0, i1, i2);
    }
  }

  if (removedTriangles === 0) {
    return { geometry, removedTriangles: 0 };
  }

  const carved = new THREE.BufferGeometry();
  for (const [attrName, attr] of Object.entries(geometry.attributes)) {
    carved.setAttribute(attrName, attr);
  }
  carved.setIndex(kept);
  return { geometry: carved, removedTriangles };
}

/**
 * Classifies connected CAD sub-components of the 2009 BMW M5 E60 body & interior
 * meshes into the 4 real factory doors (Front-Left, Front-Right, Rear-Left, Rear-Right).
 * Native coordinates: -X = Left (Driver), +X = Right (Passenger), -Z = Front, +Z = Rear.
 */
export function classifyE60DoorComponent(
  meshName: string,
  min: THREE.Vector3,
  max: THREE.Vector3,
  center: THREE.Vector3,
): DoorSlot {
  const absMinX = Math.min(Math.abs(min.x), Math.abs(max.x));
  const absMaxX = Math.max(Math.abs(min.x), Math.abs(max.x));
  const isLeft = center.x < 0;

  // 1. Exterior Painted Door Skins & Painted Door Handles (lod0_body_body)
  if (/lod0_body_body__/i.test(meshName)) {
    // Front door main skin: |x| in [0.72, 0.93], y in [0.12, 1.00], z in [-0.98, 0.22]
    if (absMinX >= 0.71 && min.z >= -0.99 && max.z <= 0.23 && max.y <= 1.02) {
      return isLeft ? 'fl' : 'fr';
    }
    // Rear door main skin & handle: |x| in [0.76, 0.93], y in [0.12, 0.92], z in [0.09, 1.20]
    if (absMinX >= 0.75 && min.z >= 0.08 && max.z <= 1.2 && max.y <= 0.93) {
      return isLeft ? 'rl' : 'rr';
    }
    return null;
  }

  // 2. Door Outer Seam Black Trim (lod0_body_black)
  if (/lod0_body_black__/i.test(meshName)) {
    // Front door inner jamb/seam: |x| >= 0.73, z in [-0.98, 0.18]
    if (absMinX >= 0.73 && min.z >= -0.98 && max.z <= 0.18 && max.y <= 0.9) {
      return isLeft ? 'fl' : 'fr';
    }
    // Rear door inner jamb/seam: |x| >= 0.73, z in [0.09, 1.20]
    if (absMinX >= 0.73 && min.z >= 0.09 && max.z <= 1.2 && max.y <= 0.9) {
      return isLeft ? 'rl' : 'rr';
    }
    return null;
  }

  // 3. Upper Window Frame Shadowline Rubber Trim (lod0_body_rubber_trim)
  if (/lod0_body_rubber_trim__/i.test(meshName)) {
    // Front window frame: |x| >= 0.60, y in [0.80, 1.26], z in [-0.66, 0.32]
    if (absMinX >= 0.6 && min.y >= 0.8 && min.z >= -0.66 && max.z <= 0.32) {
      return isLeft ? 'fl' : 'fr';
    }
    // Rear window frame: |x| >= 0.60, y in [0.80, 1.26], z in [0.23, 0.94]
    if (absMinX >= 0.6 && min.y >= 0.8 && min.z >= 0.23 && max.z <= 0.94) {
      return isLeft ? 'rl' : 'rr';
    }
    return null;
  }

  // 4. Gloss-Black Shadowline Door Window Frames, Beltline Trim & B-Pillar Appliques (lod0_body_plastic2)
  if (/lod0_body_plastic2__/i.test(meshName)) {
    if (absMinX >= 0.59 && min.y >= 0.78 && max.y <= 1.26) {
      // Front door upper frame + beltline + front B-pillar trim (z in [-0.86, 0.29])
      if (min.z >= -0.87 && max.z <= 0.29) {
        return isLeft ? 'fl' : 'fr';
      }
      // Rear door upper frame + beltline + quarter divider + rear B-pillar trim (z in [0.17, 1.24])
      if (min.z >= 0.17 && max.z <= 1.24) {
        return isLeft ? 'rl' : 'rr';
      }
    }
    return null;
  }

  // 5. Interior Leather / Plastic / Trim Door Cards (cockpit_interior_*)
  if (/cockpit_interior_/i.test(meshName)) {
    // Strictly inside outer door-card slab: |x| >= 0.67, y in [0.16, 0.88]
    // Preserves seats (|x| < 0.67), dashboard, center console, and headliner
    if (absMinX >= 0.67 && absMaxX <= 0.88 && min.y >= 0.15 && max.y <= 0.89) {
      if (min.z >= -0.92 && max.z <= 0.22) {
        return isLeft ? 'fl' : 'fr';
      }
      if (min.z >= 0.14 && max.z <= 1.2) {
        return isLeft ? 'rl' : 'rr';
      }
    }
    return null;
  }

  return null;
}
