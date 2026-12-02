import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { classifyE60OpticComponent } from './e60LciOptics';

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
});
