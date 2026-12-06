import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  classifyBmwDoorComponent,
  classifyBmwOpticComponent,
  classifyG80Attachment,
  classifyG80OpticPath,
  createF10LciHeadlightGeometries,
  createF80CoronaRingGeometry,
  createF90IconHexDrlGeometries,
  isG80SplitDoorMesh,
  isSplittableDoorMesh,
  partitionGeometryByTriangleCentroid,
} from './bmwCadProfiles';

describe('Multi-Model BMW CAD Profiles (E30..F90)', () => {
  it('detects authentic CAD Angel Eyes / Corona rings and turn signals across E30, E36, E39, E46, E92, and F10', () => {
    // E30 quad round lamp ring
    expect(
      classifyBmwOpticComponent(
        'e30-m3',
        'bmw_m3e30_91_lod0_headlightL_chrome__chrome_0',
        new THREE.Vector3(-0.67, 0.363, -2.001),
        new THREE.Vector3(-0.511, 0.523, -1.981),
        new THREE.Vector3(0.159, 0.16, 0.02),
        new THREE.Vector3(-0.59, 0.443, -1.991),
      ),
    ).toBe('angel_ring');

    // E36 solid projector glass domes stay clear ('keep') — recessed 3D hollow rings handle E36 Angel Eyes
    expect(
      classifyBmwOpticComponent(
        'e36-m3',
        'bmw_e36m3_97_lod0_body_detail_glass_clear__detail_glass_clear_0',
        new THREE.Vector3(-0.648, 0.346, -1.998),
        new THREE.Vector3(-0.504, 0.467, -1.959),
        new THREE.Vector3(0.144, 0.121, 0.038),
        new THREE.Vector3(-0.576, 0.406, -1.978),
      ),
    ).toBe('keep');

    // E39 OG Celis Angel Eyes ring
    expect(
      classifyBmwOpticComponent(
        'e39-m5',
        'bmw_m5e39_03_lod0_headlightL_detail_glass_clear__detail_glass_clear_0',
        new THREE.Vector3(-0.658, 0.372, -2.167),
        new THREE.Vector3(-0.532, 0.488, -2.16),
        new THREE.Vector3(0.125, 0.116, 0.007),
        new THREE.Vector3(-0.595, 0.43, -2.163),
      ),
    ).toBe('angel_ring');

    // E92 circular corona ring & M3 fender repeater
    expect(
      classifyBmwOpticComponent(
        'e92-m3',
        'bmw_m3e92_08_lod0_headlightL_chrome__chrome_0',
        new THREE.Vector3(-0.705, 0.446, -2.003),
        new THREE.Vector3(-0.581, 0.571, -1.989),
        new THREE.Vector3(0.124, 0.124, 0.014),
        new THREE.Vector3(-0.643, 0.508, -1.996),
      ),
    ).toBe('angel_ring');

    // F10 LCI Adaptive LED squared Corona rings + eyebrow + side wing & F90 Icon Hex DRL builders
    const f10Lci = createF10LciHeadlightGeometries(-1);
    expect(f10Lci.rings).toHaveLength(2);
    expect(f10Lci.eyebrowBlade.getAttribute('position').count).toBeGreaterThan(100);
    expect(f10Lci.sideWing.getAttribute('position').count).toBeGreaterThan(50);
    for (const r of f10Lci.rings) r.geo.dispose();
    f10Lci.eyebrowBlade.dispose();
    f10Lci.sideWing.dispose();

    const f90Hex = createF90IconHexDrlGeometries(1);
    expect(f90Hex.innerHex.getAttribute('position').count).toBeGreaterThan(150);
    expect(f90Hex.outerHex.getAttribute('position').count).toBeGreaterThan(150);
    expect(f90Hex.whiteEyebrow.getAttribute('position').count).toBeGreaterThan(100);
    f90Hex.innerHex.dispose();
    f90Hex.outerHex.dispose();
    f90Hex.whiteEyebrow.dispose();

    // F80 front corner signal inside sanitized chassis_details + flat-bottom F80 Corona LED ring builder
    expect(
      classifyBmwOpticComponent(
        'f80-m3',
        'm3car_bmw_m3chassis_detailschassis_m3phong1SG1_0',
        new THREE.Vector3(0.73, 0.58, 1.72),
        new THREE.Vector3(0.81, 0.7, 1.84),
        new THREE.Vector3(0.08, 0.12, 0.12),
        new THREE.Vector3(0.77, 0.64, 1.78),
      ),
    ).toBe('signal_left');
    const f80Ring = createF80CoronaRingGeometry(0.055, 0.046);
    f80Ring.computeBoundingBox();
    expect(f80Ring.getAttribute('position').count).toBeGreaterThan(200);
    expect(f80Ring.boundingBox!.max.x - f80Ring.boundingBox!.min.x).toBeGreaterThan(0.1);
    f80Ring.dispose();
  });

  it('classifies exact Coupe (E30, E36, E92) and Sedan (E39, F10, F80) door panels', () => {
    // E30 Left Coupe Door
    expect(
      classifyBmwDoorComponent(
        'e30-m3',
        'bmw_m3e30_91_lod0_body_body__body_0',
        new THREE.Vector3(-0.793, 0.101, -0.837),
        new THREE.Vector3(-0.705, 0.674, 0.39),
        new THREE.Vector3(-0.749, 0.388, -0.223),
      ),
    ).toBe('fl');

    // E39 Rear Right Door inside body_2
    expect(
      classifyBmwDoorComponent(
        'e39-m5',
        'bmw_m5e39_03_lod0_body_body_2__body_2_0',
        new THREE.Vector3(0.777, 0.359, 0.172),
        new THREE.Vector3(0.898, 0.785, 1.266),
        new THREE.Vector3(0.837, 0.572, 0.719),
      ),
    ).toBe('rr');

    // F10 Front Left Door
    expect(
      classifyBmwDoorComponent(
        'f10-m5',
        'bmw_m5_12_lod0_body_body__body_0',
        new THREE.Vector3(-0.927, 0.116, -0.82),
        new THREE.Vector3(-0.818, 0.83, 0.347),
        new THREE.Vector3(-0.872, 0.473, -0.236),
      ),
    ).toBe('fl');

    // F80 Front Left Door & Side Mirror with Three.js colon-stripped sanitized node names
    expect(
      isSplittableDoorMesh('f80-m3', 'm3car_bmw_m3chassischassis_carpaint_m3phong5SG1_0'),
    ).toBe(true);
    expect(
      isSplittableDoorMesh('f80-m3', 'm3car_bmw_m3chassischassis_carpaint_m3phong2SG1_0'),
    ).toBe(true);
    expect(
      isSplittableDoorMesh('f80-m3', 'm3car_bmw_m3glasses_chassis_glassglasses_m3phong4SG1_0'),
    ).toBe(true);
    expect(
      classifyBmwDoorComponent(
        'f80-m3',
        'm3car_bmw_m3chassischassis_carpaint_m3phong5SG1_0',
        new THREE.Vector3(0.782, 0.285, -0.354),
        new THREE.Vector3(0.896, 0.946, 0.772),
        new THREE.Vector3(0.839, 0.615, 0.209),
      ),
    ).toBe('fl');
    expect(
      classifyBmwDoorComponent(
        'f80-m3',
        'm3car_bmw_m3chassischassis_carpaint_m3phong2SG1_0',
        new THREE.Vector3(0.724, 0.935, 0.297),
        new THREE.Vector3(1.004, 1.069, 0.477),
        new THREE.Vector3(0.864, 1.002, 0.387),
      ),
    ).toBe('fl');
  });

  it('partitions non-indexed wheel soup into 4 exact wheel corners', () => {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array([
      // FL (+X, +Z)
      0.8, 0.3, 1.5, 0.85, 0.4, 1.5, 0.8, 0.3, 1.6,
      // FR (-X, +Z)
      -0.8, 0.3, 1.5, -0.85, 0.4, 1.5, -0.8, 0.3, 1.6,
      // RL (+X, -Z)
      0.8, 0.3, -1.5, 0.85, 0.4, -1.5, 0.8, 0.3, -1.6,
      // RR (-X, -Z)
      -0.8, 0.3, -1.5, -0.85, 0.4, -1.5, -0.8, 0.3, -1.6,
    ]);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));

    const parts = partitionGeometryByTriangleCentroid(
      geo,
      (cx, _cy, cz) => `${cz >= 0 ? 'f' : 'r'}${cx >= 0 ? 'l' : 'r'}`,
    );
    expect([...parts.keys()].sort()).toEqual(['fl', 'fr', 'rl', 'rr']);
    for (const g of parts.values()) {
      expect(g.getIndex()?.count).toBe(3);
      g.dispose();
    }
    geo.dispose();
  });

  it('classifies 2025 BMW M3 G80 LCI doors, mirrors, hood, trunk+lip, wheels, DRL arrows, and signals', () => {
    expect(classifyG80Attachment('RootNode_2/DriverDoor_252/paint_doorsfdriver_269/Object_118')).toBe('fl');
    expect(classifyG80Attachment('RootNode_2/melkatpidr_819/CarbonMirror_Driver_820/Object_364')).toBe('fl');
    expect(classifyG80Attachment('RootNode_2/PassDoor_470/paint_doorsfpass_471/Object_207')).toBe('fr');
    expect(classifyG80Attachment('RootNode_2/pidtik2_874/CarbonMirror_Pass_875/Object_387')).toBe('fr');
    expect(classifyG80Attachment('RootNode_2/DriverRearDoor_271/paint_doorsrdriverrear_272/Object_119')).toBe('rl');
    expect(classifyG80Attachment('RootNode_2/PassRearDoor_490/paint_doorsr_491/Object_216')).toBe('rr');
    // Static full-chassis door sill rubber inside PassRearDoor_001 must NOT swing with RR door
    expect(classifyG80Attachment('RootNode_2/PassRearDoor_001_493/PlasticDoorSillPassDoorRear_506/Object_223')).toBeNull();
    expect(classifyG80Attachment('RootNode_2/hood_774/paint_hood_787/Object_350')).toBe('hood');
    expect(classifyG80Attachment('RootNode_2/trunk_927/paint_trunk_1013/Object_448')).toBe('trunk');
    // Rear carbon lip swings with trunk, while static diffuser/skirts (wing_a_1019) stay fixed
    expect(classifyG80Attachment('RootNode_2/wing_a_002_1039/wing_a_003_1040/Object_460')).toBe('trunk');
    expect(classifyG80Attachment('RootNode_2/wing_a_1019/blackplastic_diff_1022/Object_452')).toBeNull();
    expect(classifyG80Attachment('RootNode_2/WHEEL_LF_570/g80_rim_lf_575/Object_257')).toBe('unsprung');
    expect(classifyG80Attachment('RootNode_2/SUSP_RF_546/EtrierFataStanga001_549/Object_243')).toBe('unsprung');

    expect(classifyG80OpticPath('Group001_315/M4_2024_headlight_L_316/M4_2024_LED_L_white_317/Object_140')).toBe('angel_ring');
    expect(classifyG80OpticPath('Group001_315/M4_2024_headlight_L_316/M4_2024_headlight_L_SUB004_324/Object_143')).toBe('signal_left');
    expect(classifyG80OpticPath('RootNode_2/pidtik2_874/light_tsrm_885/Object_392')).toBe('signal_right');
    expect(classifyG80OpticPath('RootNode_2/trunk_927/Light_Geo_lodA_032_949/Object_421')).toBe('signal_left');
    expect(classifyG80OpticPath('RootNode_2/trunk_927/Light_Geo_lodA_032_r_952/Object_422')).toBe('signal_right');
    expect(classifyG80OpticPath('RootNode_2/Light_Geo_lodA_005_382/Light_Geo_lodA_005_001_REARLIGHTS_0_384')).toBe('taillight');

    expect(isG80SplitDoorMesh('RootNode_2/doorhandlelf_a_731/doorhandlelf_a_paint_0_732')).toBe('handles_or_cards');
    expect(isG80SplitDoorMesh('RootNode_2/glass_windn_757/glass_f_001_001_f_glass1_0_762')).toBe('front_glass');
    expect(isG80SplitDoorMesh('RootNode_2/glass_windn_757/glass_rear_r_glass_0_764')).toBe('rear_glass');
  });
});
