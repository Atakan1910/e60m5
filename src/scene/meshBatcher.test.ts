import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { batchRigidGroupByMaterial } from './meshBatcher';

describe('batchRigidGroupByMaterial — Draw-Call Reduction & Winding Safety', () => {
  it('merges many same-material child meshes into 1 draw call while respecting excluded subtrees', () => {
    const root = new THREE.Group();
    const doorPivot = new THREE.Group();
    doorPivot.position.set(1, 0, 0);
    root.add(doorPivot);

    const sharedMat = new THREE.MeshStandardMaterial({ name: 'rim_shared', color: '#cccccc' });
    const otherMat = new THREE.MeshStandardMaterial({ name: 'caliper', color: '#cc0000' });

    // 50 static meshes sharing sharedMat
    for (let i = 0; i < 50; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), sharedMat);
      m.position.set(i * 0.2, 0.5, 0);
      m.castShadow = true;
      root.add(m);
    }
    // 1 singleton mesh with otherMat
    const cal = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), otherMat);
    cal.castShadow = true;
    root.add(cal);

    // 2 meshes inside excluded doorPivot sharing sharedMat — MUST NOT be merged into root!
    for (let i = 0; i < 2; i++) {
      const dm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), sharedMat);
      dm.position.set(0, i * 0.3, 0);
      dm.castShadow = true;
      doorPivot.add(dm);
    }

    const stats = batchRigidGroupByMaterial(root, new Set([doorPivot]));
    expect(stats.beforeMeshes).toBe(51);
    expect(stats.afterMeshes).toBe(2); // 1 merged mesh (50 boxes) + 1 singleton caliper
    expect(stats.mergedGeometries).toHaveLength(1);
    expect(doorPivot.children).toHaveLength(2); // untouched!

    // Verify bounding box spans full 50-box range [ -0.05 .. 9.85 ]
    const mergedGeo = stats.mergedGeometries[0];
    expect(mergedGeo.boundingBox!.max.x).toBeGreaterThan(9.8);
    expect(mergedGeo.boundingBox!.min.x).toBeLessThan(0);

    // Cleanup
    stats.mergedGeometries.forEach((g) => g.dispose());
    sharedMat.dispose();
    otherMat.dispose();
  });

  it('flips triangle winding cleanly for negatively scaled mirrored meshes so normals stay outward', () => {
    const root = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ name: 'wheel_mat' });

    const leftWheel = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.5, 0.5), mat);
    leftWheel.position.set(0.8, 0.3, 0);

    const rightWheel = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.5, 0.5), mat);
    rightWheel.position.set(-0.8, 0.3, 0);
    rightWheel.scale.set(-1, 1, 1); // mirrored across X!

    root.add(leftWheel, rightWheel);
    const stats = batchRigidGroupByMaterial(root);

    expect(stats.beforeMeshes).toBe(2);
    expect(stats.afterMeshes).toBe(1);
    expect(stats.mergedGeometries).toHaveLength(1);

    // Every triangle's geometric winding normal should agree with its stored vertex normals
    const geo = stats.mergedGeometries[0];
    const pos = geo.getAttribute('position');
    const norm = geo.getAttribute('normal');
    const idx = geo.getIndex()!;
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const ab = new THREE.Vector3();
    const ac = new THREE.Vector3();
    const faceN = new THREE.Vector3();
    const vertN = new THREE.Vector3();

    let outwardTris = 0;
    const totalTris = idx.count / 3;
    for (let t = 0; t < totalTris; t++) {
      const i0 = idx.getX(t * 3);
      const i1 = idx.getX(t * 3 + 1);
      const i2 = idx.getX(t * 3 + 2);
      a.fromBufferAttribute(pos, i0);
      b.fromBufferAttribute(pos, i1);
      c.fromBufferAttribute(pos, i2);
      ab.subVectors(b, a);
      ac.subVectors(c, a);
      faceN.crossVectors(ab, ac).normalize();
      vertN.fromBufferAttribute(norm, i0);
      if (faceN.dot(vertN) > 0.5) outwardTris++;
    }
    expect(outwardTris).toBe(totalTris);

    stats.mergedGeometries.forEach((g) => g.dispose());
    mat.dispose();
  });
});
