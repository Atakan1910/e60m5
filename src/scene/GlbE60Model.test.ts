import { describe, expect, it } from 'vitest';
import { classifyMeshRole, isStationaryWheelCaliper } from './GlbE60Model';

describe('GLB E60 Auto-Rig Mesh Classifier', () => {
  it('detects exact body paint material without painting black trims under body nodes', () => {
    expect(classifyMeshRole('bmw_m5_09_lod0_body_body__body_0', 'body')).toBe('paint');
    expect(classifyMeshRole('bmw_m5_09_lod0_body_black__black_0', 'black')).toBe('other');
    expect(classifyMeshRole('bmw_m5_09_lod0_body_chrome__chrome_0', 'chrome')).toBe('other');
  });

  it('classifies xenon, tail lights, passive US bumper amber reflector, wheels, gauges, glass, and tires', () => {
    expect(classifyMeshRole('bmw_m5_09_lod0_headlightL', 'head_light')).toBe('xenon');
    expect(classifyMeshRole('bmw_m5_09_lod0_taillightL', 'tail_light_lod0')).toBe('taillight');
    expect(classifyMeshRole('bmw_m5_09_lod0_bumperFa', 'detail_glass_amber')).toBe('reflector_amber');
    expect(classifyMeshRole('bmw_m5_09_wheel', 'outer_rim')).toBe('wheel');
    expect(classifyMeshRole('bmw_m5_09_interior', 'gauge_emissive')).toBe('gauge');
    expect(classifyMeshRole('bmw_m5_09_cockpit_glassF', 'window')).toBe('glass');
    expect(classifyMeshRole('bmw_m5_09_wheel', 'tire')).toBe('tire');
  });

  it('does not misclassify body trims, wiper rubber, or engine-bay holes as wheels or tires', () => {
    expect(classifyMeshRole('Object_40', 'M_2022_Mercedes_Benz_E_Class_AMG_Line_BlackTrims1')).toBe('other');
    expect(classifyMeshRole('Object_41', 'M_2022_Mercedes_Benz_E_Class_AMG_Line_ChromeTrims1')).toBe('other');
    expect(classifyMeshRole('rubbertrim_rubbertrim_0', 'rubbertrim')).toBe('other');
    expect(classifyMeshRole('wiper_rubber_rubbertrim_0', 'rubber_trim')).toBe('other');
    expect(classifyMeshRole('enginebay_black_hole_rim_holes_0', 'rim_holes')).toBe('other');
    expect(classifyMeshRole('mer_c63amg_12_wheel_inner_rim_.000_rim_0', 'material')).toBe('wheel');
    // Center-cap emblems & recessed lug-nut/NoTint materials must NOT be overwritten by wheel finish swatches
    expect(classifyMeshRole('mazdaWheelFL6_M_RimBadge_Max', 'mazdaM_RimBadge_Max1')).toBe('other');
    expect(classifyMeshRole('Object_52', 'rimlogo')).toBe('other');
    expect(classifyMeshRole('mazdaWheelFL6_NoTint', 'mazdaM_Rim_NoTint_Max1')).toBe('other');
    // Brake caliper/hub materials containing "Tire" prefix stay out of matte rubber tire role
    expect(classifyMeshRole('c63SM_Brake_FL', 'c63MAT_Tire_Brake1')).toBe('other');
    expect(classifyMeshRole('polySurface33', 'wheels_TNRRims_92A18NbTireBlur_Material1')).toBe('tire');
  });
});

describe('Wheel Rotating vs Stationary Caliper Classifier', () => {
  it('spins RX-7 FD tires, rims, and rotors even when nested under Calliper Front L_02 while keeping calipers stationary', () => {
    const rx7Path = 'RootNode/Wheel1A_Alpha_00/Calliper18Na(Clone)_01/Calliper Front L_02';
    expect(
      isStationaryWheelCaliper(
        'polySurface12_wheels_TNRRims_92A18NbTireBlur_Material1_0',
        'wheels_TNRRims_92A18NbTireBlur_Material1',
        rx7Path,
      ),
    ).toBe(false);
    expect(
      isStationaryWheelCaliper(
        'polySurface13_mazdaM_Rim_Main_Max1_0',
        'mazdaM_Rim_Main_Max1',
        rx7Path,
      ),
    ).toBe(false);
    expect(
      isStationaryWheelCaliper(
        'polySurface14_wheels_TNRRims_92A18NbBrakeDisc_ForgedDrilled_Material1_0',
        'wheels_TNRRims_92A18NbBrakeDisc_ForgedDrilled_Material1',
        rx7Path,
      ),
    ).toBe(false);
    // Caliper materials (even when prefixed with "wheelsMazda...") MUST stay stationary!
    expect(
      isStationaryWheelCaliper(
        'polySurface10_Calip_Col_0',
        'Calip_Col',
        rx7Path,
      ),
    ).toBe(true);
    expect(
      isStationaryWheelCaliper(
        'polySurface11_CalliperGloss_0',
        'wheelsMazda_RX7TNR0_1993_CallipersCalliperGloss_Material1',
        rx7Path,
      ),
    ).toBe(true);
  });

  it('spins F90 M5 and F87 M2 tires, wheels, and rotors under LOD_A_BRAKE_CALIPER while keeping calipers stationary', () => {
    const mmPath = 'GLTF_SceneRootNode/LOD_A_BRAKE_CALIPER_FRONT_LEFT_mm_misc.003_0';
    expect(isStationaryWheelCaliper('Object_2', 'Vehicle_Exterior_mm_tyre', mmPath)).toBe(false);
    expect(isStationaryWheelCaliper('Object_3', 'Vehicle_Exterior_mm_wheel', mmPath)).toBe(false);
    expect(isStationaryWheelCaliper('Object_1', 'Vehicle_Exterior_mm_rotor', mmPath)).toBe(false);
    expect(isStationaryWheelCaliper('Object_0', 'Vehicle_Exterior_mm_misc', mmPath)).toBe(true);
  });

  it('keeps CSR2, Brembo, W210, G80, and RS6 C7 brake calipers stationary while spinning wheels', () => {
    expect(
      isStationaryWheelCaliper(
        'polySurface579_phong3_0',
        'phong3',
        'RootNode/Common/Calliper Front L/CalliperBody Front L',
      ),
    ).toBe(true);
    expect(
      isStationaryWheelCaliper(
        'Object_11',
        'M_0134_DimGray.001',
        'GLTF_SceneRootNode/Mesh452 Group10 Brembo4 E_Class_2010_1 Model.001_11',
      ),
    ).toBe(true);
    expect(isStationaryWheelCaliper('rs6c7_wheel_fl_caliper', 'caliper', 'rs6c7_wheel_fl')).toBe(true);
    expect(
      isStationaryWheelCaliper('e50:SK_Brake_101_001', 'e50MI_Change_Brake1', 'RootNode/e50:SK_Brake_101_001'),
    ).toBe(true);
    expect(isStationaryWheelCaliper('Object_13_wheel_fl', 'Material.010', 'r34.obj')).toBe(false);
    expect(isStationaryWheelCaliper('Object_14_wheel_fl', 'Material.012', 'r34.obj')).toBe(false);
    // Shelby GT500 batched wheels & carbon wheel barrels spin even under Calliper Front L_01 while CalliperBody stays stationary!
    expect(
      isStationaryWheelCaliper(
        'Calliper Front L_01_batched',
        'fFord_MustangShelbyGT500RewardRecycled_2019_Wheel1A_3D_3_d9d615f1',
        'RootNode/Common_00/Calliper Front L_01',
      ),
    ).toBe(false);
    expect(
      isStationaryWheelCaliper(
        'Calliper Front L_01_batched',
        'fFord_MustangShelbyGT500RewardRecycled_2019Carbon1_Material1',
        'RootNode/Common_00/Calliper Front L_01',
      ),
    ).toBe(false);
    expect(
      isStationaryWheelCaliper(
        'CalliperBody Front R_batched',
        'cCalliperBody_Front_LSG1',
        'RootNode/Common_00/Calliper Front R_02/CalliperBody Front R',
      ),
    ).toBe(true);
    // Runtime corner-split caliper brackets (_wheel_fl suffix on F82 M4) & RS6 C8 rear caliper brackets/logos MUST stay stationary!
    expect(
      isStationaryWheelCaliper(
        'Calliper1_Anodised_A(Clone)_01_caliper_S_1_wheel_fl',
        'phong8',
        'RootNode/Calliper1_Anodised_A(Clone)_01',
      ),
    ).toBe(true);
    expect(
      isStationaryWheelCaliper(
        'Object_92',
        'Base',
        'GLTF_SceneRootNode/Desirefx.me_metalDark_brakecaliper_r_001_44',
      ),
    ).toBe(true);
    expect(
      isStationaryWheelCaliper('Object_952', 'brakelogop', 'GLTF_SceneRootNode/Plane005_474'),
    ).toBe(true);
  });

  it('correctly classifies and rigs VW Arteon 2.0 TDI and VW Passat CC 2.0 TDI materials and wheels', () => {
    // VW Arteon: rims, tires, front rotors & rear "Rotators" spin; calipers stay stationary
    expect(classifyMeshRole('Ext_Body#Car_Paint_CarPaint_0', 'CarPaint')).toBe('paint');
    expect(classifyMeshRole('Ext_Taillight#Glow_Red_glow_Red_0', 'glow_Red')).toBe('taillight');
    expect(classifyMeshRole('Cockpit#IP_Screen_1_diaply_0', 'diaply')).toBe('gauge');
    expect(
      isStationaryWheelCaliper(
        'Rim Montevideo 20 FL#Material Atlas_Atlas_0',
        'Atlas',
        'RootNode/WHEELS/MONTEVIDEO 20/MONTEVIDEO 20 FL',
      ),
    ).toBe(false);
    expect(
      isStationaryWheelCaliper(
        'Ext_Brake_Rear_Rotators#Material_Atlas_Atlas_0_wheel_rl',
        'Atlas',
        'RootNode/EXTERIOR/BRAKES/BRAKE_REAR',
      ),
    ).toBe(false);
    expect(
      isStationaryWheelCaliper(
        'Ext_Brake_FL_Caliper#Material_Atlas_Atlas_0',
        'Atlas',
        'RootNode/EXTERIOR/BRAKES/BRAKE_FL',
      ),
    ).toBe(true);
    expect(
      isStationaryWheelCaliper(
        'Ext_Brake_Rear_Calipers#Material_Atlas_Atlas_0_wheel_rl',
        'Atlas',
        'RootNode/EXTERIOR/BRAKES/BRAKE_REAR',
      ),
    ).toBe(true);

    // VW Passat CC: paint, rims, tires, taillights, glass & spinning brake disks
    expect(classifyMeshRole('Object_4', 'carpaint.068')).toBe('paint');
    expect(classifyMeshRole('Object_15', 'rim.063')).toBe('wheel');
    expect(classifyMeshRole('Object_17', 'tire.068')).toBe('tire');
    expect(classifyMeshRole('Object_9', 'redglass.067')).toBe('taillight');
    expect(classifyMeshRole('Object_6', 'windowglass.064')).toBe('glass');
    expect(
      isStationaryWheelCaliper('Object_14_wheel_fl', 'brakedisk.045', 'Volkswagen_Passat_CC_2009_0'),
    ).toBe(false);
    expect(
      isStationaryWheelCaliper('Object_15_wheel_fl', 'rim.063', 'Volkswagen_Passat_CC_2009_0'),
    ).toBe(false);
  });
});
