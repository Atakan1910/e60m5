import * as THREE from 'three';

export type OpticPartKind =
  | 'angel_ring'
  | 'eyebrow'
  | 'signal_left'
  | 'signal_right'
  | 'xenon_lens'
  | 'keep';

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
  for (const indices of compTris.values()) {
    // Share vertex attribute buffers from original geometry; only assign subset index buffer
    const subGeo = new THREE.BufferGeometry();
    for (const [attrName, attr] of Object.entries(geometry.attributes)) {
      subGeo.setAttribute(attrName, attr);
    }
    subGeo.setIndex(indices);

    const min = new THREE.Vector3(Infinity, Infinity, Infinity);
    const max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
    const seen = new Set<number>();
    const v = new THREE.Vector3();

    for (let i = 0; i < indices.length; i++) {
      const vi = indices[i];
      if (seen.has(vi)) continue;
      seen.add(vi);
      v.fromBufferAttribute(posAttr, vi);
      min.min(v);
      max.max(v);
    }

    const size = new THREE.Vector3().subVectors(max, min);
    const center = new THREE.Vector3().addVectors(min, max).multiplyScalar(0.5);

    results.push({
      geometry: subGeo,
      min,
      max,
      size,
      center,
      vertexCount: seen.size,
    });
  }

  return results;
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
