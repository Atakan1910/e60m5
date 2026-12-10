import * as THREE from 'three';

export interface BatchStats {
  beforeMeshes: number;
  afterMeshes: number;
  mergedGeometries: THREE.BufferGeometry[];
}

interface BucketEntry {
  material: THREE.Material;
  hasUv: boolean;
  colorSize: 0 | 3 | 4;
  castShadow: boolean;
  receiveShadow: boolean;
  meshes: THREE.Mesh[];
}

/**
 * Merges static/co-moving meshes that share the exact same THREE.Material instance
 * inside a rigid group (e.g. a single wheel spinPivot, caliper group, door pivot, or static chassis)
 * into ONE indexed BufferGeometry draw call per material.
 *
 * - Never mutates source GLTF geometries (safe with useGLTF caching).
 * - Preserves mirrored sub-mesh triangle winding when relMatrix determinant < 0.
 * - Stops traversal at any subtree in `excludeRoots` so articulated pivots remain independent.
 */
export function batchRigidGroupByMaterial(
  root: THREE.Object3D,
  excludeRoots?: ReadonlySet<THREE.Object3D>,
): BatchStats {
  root.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();

  const buckets = new Map<string, BucketEntry>();
  let beforeMeshes = 0;

  const visit = (obj: THREE.Object3D) => {
    if (obj !== root && excludeRoots?.has(obj)) return;
    if (!obj.visible) return;

    if (
      obj instanceof THREE.Mesh &&
      !(obj instanceof THREE.SkinnedMesh) &&
      !(obj instanceof THREE.InstancedMesh)
    ) {
      beforeMeshes++;
      const mat = obj.material;
      const geo = obj.geometry;
      const pos = geo?.getAttribute('position');
      if (
        !Array.isArray(mat) &&
        mat &&
        geo &&
        pos &&
        pos.count > 0 &&
        !obj.morphTargetInfluences
      ) {
        const uvAttr = geo.getAttribute('uv');
        const hasUv = Boolean(uvAttr && uvAttr.itemSize === 2);
        const colAttr = geo.getAttribute('color');
        const colorSize: 0 | 3 | 4 =
          colAttr && (colAttr.itemSize === 3 || colAttr.itemSize === 4)
            ? (colAttr.itemSize as 3 | 4)
            : 0;
        const key = `${mat.uuid}|${hasUv ? 1 : 0}|${colorSize}|${obj.castShadow ? 1 : 0}|${obj.receiveShadow ? 1 : 0}`;
        let bucket = buckets.get(key);
        if (!bucket) {
          bucket = {
            material: mat,
            hasUv,
            colorSize,
            castShadow: obj.castShadow,
            receiveShadow: obj.receiveShadow,
            meshes: [],
          };
          buckets.set(key, bucket);
        }
        bucket.meshes.push(obj);
      }
    }

    // Snapshot children in case anything changes
    const children = obj.children;
    for (let i = 0; i < children.length; i++) {
      visit(children[i]);
    }
  };

  visit(root);

  const mergedGeometries: THREE.BufferGeometry[] = [];
  let savedDrawCalls = 0;

  const relMat = new THREE.Matrix4();
  const normalMat = new THREE.Matrix3();
  const tmpPos = new THREE.Vector3();
  const tmpNorm = new THREE.Vector3();
  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();
  const tmpC = new THREE.Vector3();
  const tmpAB = new THREE.Vector3();
  const tmpAC = new THREE.Vector3();

  for (const bucket of buckets.values()) {
    if (bucket.meshes.length < 2) continue;

    // 1. Measure total vertices & indices across all meshes in this bucket
    let totalVerts = 0;
    let totalIndices = 0;
    for (const m of bucket.meshes) {
      const g = m.geometry;
      const pos = g.getAttribute('position');
      const idx = g.getIndex();
      totalVerts += pos.count;
      totalIndices += idx ? idx.count : pos.count;
    }
    if (totalVerts === 0 || totalIndices === 0) continue;

    const outPos = new Float32Array(totalVerts * 3);
    const outNorm = new Float32Array(totalVerts * 3);
    const outUv = bucket.hasUv ? new Float32Array(totalVerts * 2) : null;
    const outCol = bucket.colorSize > 0 ? new Float32Array(totalVerts * bucket.colorSize) : null;
    const outIdx =
      totalVerts > 65535 ? new Uint32Array(totalIndices) : new Uint16Array(totalIndices);

    let vCursor = 0;
    let iCursor = 0;

    for (const m of bucket.meshes) {
      const g = m.geometry;
      const posAttr = g.getAttribute('position');
      const normAttr = g.getAttribute('normal');
      const uvAttr = bucket.hasUv ? g.getAttribute('uv') : null;
      const colAttr = bucket.colorSize > 0 ? g.getAttribute('color') : null;
      const idxAttr = g.getIndex();

      relMat.multiplyMatrices(rootInv, m.matrixWorld);
      const flipWinding = relMat.determinant() < 0;
      normalMat.getNormalMatrix(relMat);

      const vCount = posAttr.count;
      const baseV = vCursor;

      for (let v = 0; v < vCount; v++) {
        tmpPos.fromBufferAttribute(posAttr, v).applyMatrix4(relMat);
        const o3 = (baseV + v) * 3;
        outPos[o3] = tmpPos.x;
        outPos[o3 + 1] = tmpPos.y;
        outPos[o3 + 2] = tmpPos.z;

        if (normAttr) {
          tmpNorm.fromBufferAttribute(normAttr, v).applyMatrix3(normalMat);
          const len = tmpNorm.length();
          if (len > 1e-6) tmpNorm.divideScalar(len);
          else tmpNorm.set(0, 1, 0);
          outNorm[o3] = tmpNorm.x;
          outNorm[o3 + 1] = tmpNorm.y;
          outNorm[o3 + 2] = tmpNorm.z;
        }

        if (outUv && uvAttr) {
          const o2 = (baseV + v) * 2;
          outUv[o2] = uvAttr.getX(v);
          outUv[o2 + 1] = uvAttr.getY(v);
        }

        if (outCol && colAttr) {
          const oc = (baseV + v) * bucket.colorSize;
          outCol[oc] = colAttr.getX(v);
          outCol[oc + 1] = colAttr.getY(v);
          outCol[oc + 2] = colAttr.getZ(v);
          if (bucket.colorSize === 4) {
            outCol[oc + 3] = colAttr.getW(v);
          }
        }
      }

      if (idxAttr) {
        const iCount = idxAttr.count;
        for (let t = 0; t + 2 < iCount; t += 3) {
          const a = baseV + idxAttr.getX(t);
          const b = baseV + idxAttr.getX(t + 1);
          const c = baseV + idxAttr.getX(t + 2);
          outIdx[iCursor] = a;
          outIdx[iCursor + 1] = flipWinding ? c : b;
          outIdx[iCursor + 2] = flipWinding ? b : c;
          if (!normAttr) {
            tmpA.set(outPos[a * 3], outPos[a * 3 + 1], outPos[a * 3 + 2]);
            const bIdx = flipWinding ? c : b;
            const cIdx = flipWinding ? b : c;
            tmpB.set(outPos[bIdx * 3], outPos[bIdx * 3 + 1], outPos[bIdx * 3 + 2]);
            tmpC.set(outPos[cIdx * 3], outPos[cIdx * 3 + 1], outPos[cIdx * 3 + 2]);
            tmpAB.subVectors(tmpB, tmpA);
            tmpAC.subVectors(tmpC, tmpA);
            tmpNorm.crossVectors(tmpAB, tmpAC).normalize();
            for (const vi of [a, bIdx, cIdx]) {
              outNorm[vi * 3] += tmpNorm.x;
              outNorm[vi * 3 + 1] += tmpNorm.y;
              outNorm[vi * 3 + 2] += tmpNorm.z;
            }
          }
          iCursor += 3;
        }
        // Copy any trailing indices if non-multiple of 3
        for (let t = Math.floor(iCount / 3) * 3; t < iCount; t++) {
          outIdx[iCursor++] = baseV + idxAttr.getX(t);
        }
      } else {
        for (let t = 0; t + 2 < vCount; t += 3) {
          const a = baseV + t;
          const b = baseV + t + 1;
          const c = baseV + t + 2;
          outIdx[iCursor] = a;
          outIdx[iCursor + 1] = flipWinding ? c : b;
          outIdx[iCursor + 2] = flipWinding ? b : c;
          if (!normAttr) {
            tmpA.set(outPos[a * 3], outPos[a * 3 + 1], outPos[a * 3 + 2]);
            const bIdx = flipWinding ? c : b;
            const cIdx = flipWinding ? b : c;
            tmpB.set(outPos[bIdx * 3], outPos[bIdx * 3 + 1], outPos[bIdx * 3 + 2]);
            tmpC.set(outPos[cIdx * 3], outPos[cIdx * 3 + 1], outPos[cIdx * 3 + 2]);
            tmpAB.subVectors(tmpB, tmpA);
            tmpAC.subVectors(tmpC, tmpA);
            tmpNorm.crossVectors(tmpAB, tmpAC).normalize();
            for (const vi of [a, bIdx, cIdx]) {
              outNorm[vi * 3] = tmpNorm.x;
              outNorm[vi * 3 + 1] = tmpNorm.y;
              outNorm[vi * 3 + 2] = tmpNorm.z;
            }
          }
          iCursor += 3;
        }
        for (let t = Math.floor(vCount / 3) * 3; t < vCount; t++) {
          outIdx[iCursor++] = baseV + t;
        }
      }

      if (!normAttr) {
        // Normalize accumulated vertex normals for this mesh slice
        for (let v = 0; v < vCount; v++) {
          const o3 = (baseV + v) * 3;
          const nx = outNorm[o3];
          const ny = outNorm[o3 + 1];
          const nz = outNorm[o3 + 2];
          const len = Math.hypot(nx, ny, nz);
          if (len > 1e-6) {
            outNorm[o3] = nx / len;
            outNorm[o3 + 1] = ny / len;
            outNorm[o3 + 2] = nz / len;
          } else {
            outNorm[o3 + 1] = 1;
          }
        }
      }

      vCursor += vCount;
    }

    const mergedGeo = new THREE.BufferGeometry();
    mergedGeo.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
    mergedGeo.setAttribute('normal', new THREE.BufferAttribute(outNorm, 3));
    if (outUv) {
      mergedGeo.setAttribute('uv', new THREE.BufferAttribute(outUv, 2));
    }
    if (outCol) {
      mergedGeo.setAttribute('color', new THREE.BufferAttribute(outCol, bucket.colorSize));
    }
    mergedGeo.setIndex(new THREE.BufferAttribute(outIdx, 1));
    mergedGeo.computeBoundingBox();
    mergedGeo.computeBoundingSphere();

    const mergedMesh = new THREE.Mesh(mergedGeo, bucket.material);
    mergedMesh.name = `batched_${bucket.material.name || 'mat'}_${bucket.meshes.length}`;
    mergedMesh.castShadow = bucket.castShadow;
    mergedMesh.receiveShadow = bucket.receiveShadow;
    mergedMesh.frustumCulled = true;
    root.add(mergedMesh);
    mergedGeometries.push(mergedGeo);

    // Detach merged source meshes (never dispose their geometry since useGLTF owns it!)
    for (const m of bucket.meshes) {
      m.parent?.remove(m);
    }
    savedDrawCalls += bucket.meshes.length - 1;
  }

  return {
    beforeMeshes,
    afterMeshes: Math.max(0, beforeMeshes - savedDrawCalls),
    mergedGeometries,
  };
}
