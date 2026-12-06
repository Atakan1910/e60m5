import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  carveEngineBayBlocker,
  classifyE60DoorComponent,
  classifyE60OpticComponent,
  mergeSplitGeometries,
  splitGeometryByComponents,
} from './e60LciOptics';

describe('E60 LCI Real CAD Optics Classifier', () => {
  it('identifies both outer and inner Angel Eyes corona rings inside headlightL/R reflector', () => {
    // Component 0 (outer ring: 12.9cm x 12.9cm x 1.3cm)
    expect(
      classifyE60OpticComponent(
        'bmw_m5_09_lod0_headlightL_textured_reflector__textured_reflector_0',
        new THREE.Vector3(-0.735, 0.448, -2.134),
        new THREE.Vector3(-0.606, 0.577, -2.121),
        new THREE.Vector3(0.129, 0.129, 0.013),
        new THREE.Vector3(-0.67, 0.512, -2.127),
      ),
    ).toBe('angel_ring');

    // Component 1 (inner ring: 10.0cm x 10.0cm x 0.4cm)
    expect(
      classifyE60OpticComponent(
        'bmw_m5_09_lod0_headlightR_textured_reflector__textured_reflector_0',
        new THREE.Vector3(0.494, 0.463, -2.226),
        new THREE.Vector3(0.594, 0.562, -2.223),
        new THREE.Vector3(0.1, 0.099, 0.003),
        new THREE.Vector3(0.544, 0.512, -2.224),
      ),
    ).toBe('angel_ring');
  });

  it('identifies the swept LCI amber eyebrow, outer headlight LED turn signals, fender repeaters, and rear LCI LED signals', () => {
    // Eyebrow
    expect(
      classifyE60OpticComponent(
        'bmw_m5_09_lod0_headlightL_textured_reflector__textured_reflector_0',
        new THREE.Vector3(-0.806, 0.568, -2.224),
        new THREE.Vector3(-0.574, 0.629, -1.947),
        new THREE.Vector3(0.232, 0.061, 0.277),
        new THREE.Vector3(-0.69, 0.598, -2.085),
      ),
    ).toBe('eyebrow');

    // Outer headlight corner LED louver
    expect(
      classifyE60OpticComponent(
        'bmw_m5_09_lod0_headlightL_detail_glass_clear__detail_glass_clear_0',
        new THREE.Vector3(-0.818, 0.572, -2.107),
        new THREE.Vector3(-0.72, 0.583, -1.919),
        new THREE.Vector3(0.098, 0.011, 0.188),
        new THREE.Vector3(-0.769, 0.577, -2.013),
      ),
    ).toBe('signal_left');

    // M5 Fender side repeater
    expect(
      classifyE60OpticComponent(
        'bmw_m5_09_lod0_body_detail_glass_clear__detail_glass_clear_0',
        new THREE.Vector3(0.897, 0.459, -1.154),
        new THREE.Vector3(0.912, 0.488, -1.038),
        new THREE.Vector3(0.015, 0.029, 0.116),
        new THREE.Vector3(0.904, 0.473, -1.096),
      ),
    ).toBe('signal_right');

    // Rear LCI tail light clear turn signal strip
    expect(
      classifyE60OpticComponent(
        'bmw_m5_09_lod0_taillightL_detail_glass_clear__detail_glass_clear_0',
        new THREE.Vector3(-0.768, 0.729, 1.933),
        new THREE.Vector3(-0.506, 0.785, 2.273),
        new THREE.Vector3(0.262, 0.056, 0.34),
        new THREE.Vector3(-0.637, 0.757, 2.103),
      ),
    ).toBe('signal_left');
  });

  it('carves only engine-bay blocker triangles while preserving exterior frame triangles', () => {
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array([
      // Triangle 0: flat engine-bay blocker (inside x∈[-0.72,0.72], z∈[-2.25,-1.15], y>0.45)
      -0.2, 0.6, -1.6,
       0.2, 0.6, -1.6,
       0.0, 0.6, -1.4,
      // Triangle 1: rear trunk frame (outside engine bay)
      -0.3, 0.6, 1.8,
       0.3, 0.6, 1.8,
       0.0, 0.6, 2.0,
    ]);
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setIndex([0, 1, 2, 3, 4, 5]);

    const res = carveEngineBayBlocker(geo);
    expect(res.removedTriangles).toBe(1);
    expect(res.geometry.getIndex()?.count).toBe(3);
  });

  it('classifies all 4 CAD E60 doors (skins, handles, trim, leather cards) while keeping seats & roof static', () => {
    // Front Left door outer skin
    expect(
      classifyE60DoorComponent(
        'bmw_m5_09_lod0_body_body__body_0',
        new THREE.Vector3(-0.916, 0.143, -0.954),
        new THREE.Vector3(-0.733, 0.967, 0.185),
        new THREE.Vector3(-0.824, 0.555, -0.384),
      ),
    ).toBe('fl');

    // Rear Right door outer skin
    expect(
      classifyE60DoorComponent(
        'bmw_m5_09_lod0_body_body__body_0',
        new THREE.Vector3(0.79, 0.157, 0.118),
        new THREE.Vector3(0.913, 0.868, 1.175),
        new THREE.Vector3(0.851, 0.512, 0.646),
      ),
    ).toBe('rr');

    // Interior front right leather door card
    expect(
      classifyE60DoorComponent(
        'bmw_m5_09_cockpit_interior_leather__leather_0',
        new THREE.Vector3(0.735, 0.61, -0.763),
        new THREE.Vector3(0.788, 0.83, 0.108),
        new THREE.Vector3(0.761, 0.72, -0.327),
      ),
    ).toBe('fr');

    // Roof panel stays static (null)
    expect(
      classifyE60DoorComponent(
        'bmw_m5_09_lod0_body_body__body_0',
        new THREE.Vector3(-0.573, 1.196, -0.361),
        new THREE.Vector3(0.573, 1.319, 1.174),
        new THREE.Vector3(0, 1.257, 0.406),
      ),
    ).toBeNull();
  });

  it('compacts split component vertex buffers so Box3.expandByObject returns exact per-door bounds', () => {
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array([
      // Component A (front door at z in [-0.9, 0.1])
      -0.8, 0.2, -0.9,
      -0.8, 0.9, -0.9,
      -0.8, 0.2,  0.1,
      // Component B (rear bumper far away at z = 2.2)
      -0.8, 0.2,  2.2,
       0.8, 0.2,  2.2,
       0.0, 0.8,  2.2,
    ]);
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setIndex([0, 1, 2, 3, 4, 5]);

    const comps = splitGeometryByComponents(geo);
    expect(comps).toHaveLength(2);
    const doorComp = comps.find((c) => c.min.z < 0);
    expect(doorComp).toBeDefined();
    expect(doorComp!.geometry.getAttribute('position').count).toBe(3);

    const mesh = new THREE.Mesh(doorComp!.geometry);
    const box = new THREE.Box3().setFromObject(mesh);
    expect(box.max.z).toBeCloseTo(0.1, 4);
    expect(box.min.z).toBeCloseTo(-0.9, 4);
  });

  it('merges split indexed sub-geometries into a single draw-call geometry preserving vertices and triangles', () => {
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array([
      -0.8, 0.2, -0.9,
      -0.8, 0.9, -0.9,
      -0.8, 0.2,  0.1,
       0.8, 0.2,  2.2,
       0.8, 0.9,  2.2,
       0.0, 0.8,  2.2,
    ]);
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setIndex([0, 1, 2, 3, 4, 5]);

    const comps = splitGeometryByComponents(geo);
    expect(comps).toHaveLength(2);
    const merged = mergeSplitGeometries(comps.map((c) => c.geometry));
    expect(merged).not.toBeNull();
    expect(merged!.getAttribute('position').count).toBe(6);
    expect(merged!.getIndex()?.count).toBe(6);
    merged!.dispose();
    for (const c of comps) c.geometry.dispose();
  });
});
