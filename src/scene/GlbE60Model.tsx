import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { getCarBrand, getCarById, getCarPaintById, type BmwCarId } from '../config/bmwFleet';
import { getCarDrivetrain } from '../config/carDrivetrains';
import { getWheelById } from '../config/e60Config';
import {
  computeTunedPerformance,
  getWindowTintSpec,
  resolvePaintMaterialParams,
} from '../config/tuningConfig';
import {
  liveDriveMotion,
  useConfiguratorStore,
  type GlbRigReport,
} from '../store/useConfiguratorStore';
import { stepDrivingPhysics, stepEngineRpm, v10Audio } from '../audio/v10EngineAudio';
import { evaluateAngelEyesEffect } from './angelEyesEffects';
import { BmwEngineBay } from './components/BmwEngineBay';
import {
  computeSteeringColumnPitchRad,
  createCockpitClusterController,
  type CockpitClusterController,
} from './components/CockpitClusterCanvas';
import { activeHighwayCourse, type RoadCurveSample } from './components/highwayCurveMath';
import {
  createInitialHandlingState,
  stepHighwayHandling,
  type HighwayHandlingState,
} from './components/highwayHandlingMath';
import { batchRigidGroupByMaterial } from './meshBatcher';
import { forgetPreloadedUrl, LruCarCache } from './carResourceCache';
import {
  buildSignatureFrontOptics,
  needsSignatureFrontOptics,
} from './signatureFrontOptics';
import {
  carveEngineBayBlocker,
  mergeSplitGeometries,
  splitGeometryByComponents,
  type DoorSlot,
  type OpticPartKind,
} from './e60LciOptics';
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
  isSplittableOpticMesh,
  partitionGeometryByTriangleCentroid,
} from './bmwCadProfiles';

export type MeshRole =
  | 'paint'
  | 'xenon'
  | 'taillight'
  | 'reflector_amber'
  | 'wheel'
  | 'gauge'
  | 'glass'
  | 'tire'
  | 'other';

const EXACT_PAINT_MAT_RE =
  /^(body|body_2|body2|body3|body_color|paint|paint2|car_?paint|carpaint|carpaint\.068|body_paint|exterior_paint|chassis_paint|paint_main|primary|wigeon|m3phong5SG1|mat_237_41|Vehicle_Exterior_mm_ext|e50MI_1241010001_002|M_2022_Mercedes_Benz_E_Class_AMG_Line_Diamond_White_Metallic|tMAT_Porsche_964_Turbo_Base1|PPorsche_911GT2_1993Paint_Material1|991_2phong2SG1|Porsche_911GT3RS992Tribute_2023Paint_Material|NNissan_GTRNismoNRewardRecycled_2017Paint_Material1|mazdaM_CarPaint_Max_018|mazdaM_CarPaintNormal_Max1|c63MAT_AMG_C63_Base_004|untitledMercedesAMG_GTRRewardHalloween_2017Paint_Material1|MMercedesAMG_G63SUVRewardRecycled_2020Paint_Material1|bM_CarPaint_Max1|BMW_M4CSLRewardRecycled_2022Paint_Material|m8f92_CarPaint|m8f92_CarPaint2|RED_PAINT|Ferrari_488Pista_2019_Modified__CSB_Paint1|FFerrari_F40RewardRecycled_1987Paint_Material1|csBugatti_ChironSuperSport_2022Paint_Material1|fFord_MustangShelbyGT500RewardRecycled_2019Paint_Material1|GTIVolkswagen_GolfGTI_2014Paint_Material1|mM_CarPaint_Max_002|mM_CarPaintNormal_Max1|Honda_CivicTypeRRewardRecycled_2023Paint_Material)$/i;
const XENON_MAT_RE = /(head_?light|projector|xenon|m8f92_(low|high)beam)/i;
const TAIL_MAT_RE =
  /(tail_?light|detail_glass_red|brake_?light|lights_brakes|reartail|rearred|rearligh|REAR_TAIL_LIGHT|BrakeLightsMain|svetzad|REARLIGHT|rearled2|rear22|Red_glass|GlassRed|GlassRedMtl|red_glas|RED_GLASS|PRed_glass|redglass\.067|glow_Red|M_LightGlassNormal_Red|M_LGlass_OuterRed|M_LightGlass_Red|m8f92_glass_red|m8f92_taillight|991_2phong12SG1|M_0021_DarkRed|_Red[12]$|^r_lights$|^r_glass$|^d_red$)/i;
const AMBER_REFLECTOR_RE = /(detail_glass_amber)/i;
const WHEEL_MAT_RE =
  /(outer_rim|inner_rim|m_rim_main|rim_blurred_0|(?<![a-z])rim(?!_holes|badge|logo|_notint)|alloy|spoke|felge|jant|m3phong8SG1|mat_237_71|Vehicle_Exterior_mm_wheel|amg63rim|e50MI_ChangeA_Rim1|RIM_MAT|M_0131_Silver|RIM\.00[13]|rim\.063|(?<![a-z])Rims[12]|(?<![a-z])rim2|rimsiulver|991_2phong21SG1|m8f92_Rim2A|mazdaM_Rim_Main|bM_Rim_Main|mM_Rim_Main|Wheel1A|Wheel2A|DISK1|tMAT_Hub1|3DWheel[12][ABG]_Material|^wheel\.1$)/i;
const GAUGE_MAT_RE = /(gauge_emissive|digital_gauge|dash_light|DASHLED|^diaply$|ip_screen_1)/i;
const GLASS_MAT_RE =
  /(glass|window|windshield|windscreen|lens|transparent|lighhglass|Translucent_Glass_Gray|blackGlass|navglass|glass_blue|m3phong4SG1|m3phong6SG1|m3phong14SG1|Vehicle_Exterior_mm_windows|GlassMtl|wigeon_glass|991_2phong13SG1|991_2phong18SG1|m8f92_glass|WindowDark|M_LGlass_OuterClear|M_LightGlassNormal_Clear|^D_glass$|windowglass\.064|darkglass\.007)/i;
const TIRE_MAT_RE =
  /(tire(?!_?(brake|hub|disk))|tyre|(?<!engine_)rubber(?!_?trim)|tread|lastik|m3phong11SG1|Vehicle_Exterior_mm_tyre|TIREEES|Material_152|^gum(\.\d+)?$|Gar_gum1|m8f92_Tire1A|TireBlur|^wheel\.0$)/i;
const CLEAR_HEADLIGHT_GLASS_RE =
  /(glass_hl|glass_lights|glass_ridges|glass_squares|glass_lens|lighhglass|Glass_Thin_wall|glass_clear|HeadLightsGlass|Taillight_Glass|BrakeLightsGlass|MI_Glass_Light|glass_blue|light_glass|Light_glass|clearglass\.068|M_LGlass_OuterClear|M_LightGlassNormal_Clear|991_2phong13SG1|^d_glass$)/i;
const DARK_TRIM_MAT_RE =
  /(black|plasticblack|extblack|grille|grills|carbon|undercar|charcoal|carpet|leather|alcantara|int_alc|puzo|sery|salon|torpeda|reflectDark|interiorbase|hoodliner|wiper|rubbertrim|frame_ext|plastic_smooth|plastic_gloss|Base$)/i;

const HOOD_NODE_RE =
  /^(?!.*stiv_r34_hood_Toyota_Supra_Badge).*(hooda|detach_hood|LOD_A_HOOD|SK_Hood|SM_Hood_|Hood(Paint|Carbon|Coloured|Grille)|Hood6_|m8f92_hood|stiv_r34_hood|bonnet_ok1|etk800_hood|(^|\/)HOOD(\/|$)|hood|bonnet|kaput)/i;
// Attach trunk lid + spoiler while excluding static interior trunk liners, hydraulic struts & stray RS6 C8 Trunk_Badge outlier
const TRUNK_NODE_RE =
  /^(?!.*(trunk_seat|Trunk_Badge|AlcantaraMainRearTrunk|MetalBodyRearTrunk|PlasticRearTrunkInt|GrillsNetsTrunk|LeatherThirdTrunk|int_carpet_trunk|INT_BACK_SHELF|Int_Trunk#|Sealing_-_Body_Trunk|Ext_Trunk_Lid_Hyd_)).*(trunk|winga|detach_trunk|LOD_A_BOOT|SK_Trunk|boot_ok1|Boot6_|Boot_Glass4_|etk800_tailgate|stiv_r34_tailgate|stiv_r34_hood_Toyota_Supra_Badge|Trunk_Paint|Trunk_Coloured|TRUNK_C|TRUNK_CARBON|TrunkGlass|TrunkLight|TrunkDuckTail|m8f92_trunk|lokiu_01_292|lights_016_283|Object1134_317|Object1459_385|Object18269_457|Object18270_458|boot|bagaj|tailgate)/i;
const UNSPRUNG_NODE_RE =
  /^(?!.*steering_wheel).*(wheel_wheel|(^|\/)wheel\.?(00[1-3])?(\/|$)|lod0_wheel_rim|mer_c63amg_12_wheel_inner_rim_|wheel(FL|FR|BL|BR)_pivot|LOD_A_BRAKE_CALIPER|LOD_A_TYRE_|TYRE_(LF|LR|RF|RR)|RIM_(LF|LR|RF|RR)|Ani_Wheel_|Ani_Disc_|SK_Brake_101|(^|\/)wheel[1-4](\/|$)|Wheel[1-4]|3DWheel|Calliper|SM_Disk_|SM_Hub_|SM_Brake_|WHEEL_(FL|FR|RL|RR|LF|LR|RF|RR)|CALIPER_(FL|FR|RL|RR)|Etrier(Fata|Spate)|Wheel(FL|FR|RL|RR)|m8f92_Wheel_|M_Rim_Main_SetRS|M_RimBadge_SetRS|Brembo[1-4]|KPZ_inx|KLZ_inx|(^|\/)gum\.?\d+|competition_wheel|rs6c7_wheel_|g_Tyre_|Desirefx\.?me_|geo_disc_|GEO_DISC_|g_wheel_hub_|Circle0(06|10|11|12)|Plane00[5-8]|(^|\/)Object(1126|18296|18298|18300)_|MONTEVIDEO[\s_]+20|(Rim|Tire)[\s_]+Montevideo|Ext_Brake_|caliper|rotor|rotator|brake_?dis[ck])/i;

const F90_SOUP_WHEEL_RE =
  /^(?!.*INT_TOPLEATHER).*(EXT_Tyre|M_Rim_Main_Max|M_Rim_Secondary|M_RimBadge|M_Rim_NoTint|rimsiulver|Rim_Blurred_0|Brake_Disk|Brake_Caliper)/i;

const FL_ATTACH_RE =
  /(glassLF|mirrorL|SM_SideMirror_L|LOD_A_GLASS_LEFT_mm_windows|LOD_A_MIRROR_(GLASS_)?LEFT|door_?fl|door_?lf|DOOR_LF|SK_Door_FL|ANC_Door_L|stiv_r34_door_L|stiv_r34_doorglass_L|DoorL(Base|Carbon|Coloured|Glass|Grille|Interior|Paint|4_|6_|_Glass)|m8f92_doorpanel_L|m8f92_doortrim_L|m8f92_mirror_L|LOD_A_DOOR_LEFT(?!_REAR)|Front_Door1|front_?left_?door)/i;
const FR_ATTACH_RE =
  /(glassRF|mirrorR|SM_SideMirror_R|LOD_A_GLASS_RIGHT_mm_windows|LOD_A_MIRROR_(GLASS_)?RIGHT|door_?fr|door_?rf|DOOR_RF|SK_Door_FR|ANC_Door_R|stiv_r34_door_R|stiv_r34_doorglass_R|DoorR(Base|Carbon|Coloured|Glass|Grille|Interior|Paint|4_|6_|_Glass)|m8f92_doorpanel_R|m8f92_doortrim_R|m8f92_mirror_R|LOD_A_DOOR_RIGHT(?!_REAR)|Front_Door2|front_?right_?door)/i;
const RL_ATTACH_RE =
  /(glassLM|door_?rl|door_?lr|DOOR_LR|SK_Door_BL|Rear_Door1|rear_?left_?door)/i;
const RR_ATTACH_RE =
  /(glassRM|door_?rr|DOOR_RR|SK_Door_BR|Rear_Door2|rear_?right_?door)/i;

export function classifyMeshRole(meshName: string, materialName: string): MeshRole {
  const mat = materialName.trim();
  const mesh = meshName.trim();

  if (AMBER_REFLECTOR_RE.test(mat)) return 'reflector_amber';
  if (TAIL_MAT_RE.test(mat) || /lights_brakes/i.test(mesh)) return 'taillight';
  if (XENON_MAT_RE.test(mat)) return 'xenon';
  if (GAUGE_MAT_RE.test(mat)) return 'gauge';
  // Check exact car paint BEFORE wheel regex so 'primary' doesn't match 'rim'!
  if (EXACT_PAINT_MAT_RE.test(mat)) return 'paint';
  // Prevent F90 interior dashboard leather (which shares Rim_Blurred material) from being classified as wheel!
  if (WHEEL_MAT_RE.test(mat) && !/int_|leather|dashboard/i.test(mesh)) return 'wheel';
  if (TIRE_MAT_RE.test(mat)) return 'tire';
  if (GLASS_MAT_RE.test(mat)) return 'glass';

  if (!mat || /^material(_\d+)?$/i.test(mat)) {
    if (TAIL_MAT_RE.test(mesh)) return 'taillight';
    if (XENON_MAT_RE.test(mesh)) return 'xenon';
    if (WHEEL_MAT_RE.test(mesh) && !/int_|leather/i.test(mesh)) return 'wheel';
  }

  return 'other';
}

const STATIONARY_CALIPER_OWN_RE =
  /(caliper|calliper|calip_|brakelogop|Vehicle_Exterior_mm_misc|MAT_Tire_Brake|SK_Brake_101|KPZ_inx|KLZ_inx|Plane00[5-8]|brembo|Etrier)/i;
const ROTATING_WHEEL_OWN_RE =
  /(tire|tyre|(?<![a-z])rim|wheel|rotor|rotator|disc|disk|gum|hub|spoke|alu|pne|kryshka|puzo|Vehicle_Exterior_mm_(tyre|wheel|rotor)|M_Rim|3DWheel|TNRRims|991_2phong2[01]SG1|^wheel\.|Material\.01[02]|carbon_disk_brake|BrakeRotors|brakedisk)/i;
const STATIONARY_CALIPER_NODE_RE =
  /(^|\/)(Calliper(Exotic\d*|Body|Zone)?\s+(Front|Rear)|Caliper\d|caliper(lf|lr|rf|rr)|CALIPER_(FL|FR|RL|RR)|SM_Brake_(FL|FR|RL|RR)|bone_caliper_|Etrier(Fata|Spate)|[^/]*Brembo[1-4]|[^/]*brakecaliper|Plane00[5-8])/i;

export function isStationaryWheelCaliper(
  meshName: string,
  materialName: string,
  ancestorPath: string,
): boolean {
  // Strip runtime corner-splitter suffix (_wheel_fl/fr/rl/rr) before testing meshName so split calipers never spin!
  const cleanMeshName = meshName.replace(/_wheel_(fl|fr|rl|rr)$/i, '');
  // 1. Explicit caliper MATERIAL always stays stationary even if prefixed with "wheels..." (RX-7)
  if (STATIONARY_CALIPER_OWN_RE.test(materialName)) return true;
  // 2. Explicit rotating tire/rim/rotor MATERIAL ALWAYS spins even under "Calliper Front L_01_batched" (GT500 / RX-7 / F90 / F87)
  if (ROTATING_WHEEL_OWN_RE.test(materialName)) return false;
  // 2b. Shelby GT500 Carbon Track Pack wheel spokes/barrel live directly under Calliper Front/Rear (outside CalliperBody/Parking/Badge)
  if (
    /Ford_MustangShelbyGT500.*Carbon1_Material1/i.test(materialName) &&
    !/Calliper(Body|Parking|Badge)/i.test(`${ancestorPath}/${cleanMeshName}`)
  ) {
    return false;
  }
  // 3. Explicit caliper identity on mesh name stays stationary unless mesh explicitly names wheel/tire/rim
  if (STATIONARY_CALIPER_OWN_RE.test(cleanMeshName) && !ROTATING_WHEEL_OWN_RE.test(cleanMeshName)) {
    return true;
  }
  if (ROTATING_WHEEL_OWN_RE.test(cleanMeshName)) return false;
  // 4. Generic hardware (phong3/phong5/METAL/Base) inside explicit caliper container nodes stays stationary
  return STATIONARY_CALIPER_NODE_RE.test(`${ancestorPath}/${cleanMeshName}`);
}

function getAncestorPath(obj: THREE.Object3D): string {
  const parts: string[] = [];
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur.name) parts.unshift(cur.name);
    cur = cur.parent;
  }
  return parts.join('/');
}

function TrunkCompartment({ trunkOpen, scale = 1 }: { trunkOpen: boolean; scale?: number }) {
  if (!trunkOpen) return null;
  return (
    <group position={[0, 0.66 * scale, -1.94 * scale]} scale={scale}>
      {/* Recessed Matte Charcoal Carpeted Trunk Floor (Zero protrusion outside curved rear) */}
      <mesh position={[0, -0.04, 0.03]}>
        <boxGeometry args={[0.88, 0.025, 0.42]} />
        <meshStandardMaterial color="#101318" roughness={0.98} metalness={0.02} />
      </mesh>
      {/* Trunk Floor Carpet Lift Handle */}
      <mesh position={[0, -0.024, -0.04]}>
        <boxGeometry args={[0.13, 0.008, 0.036]} />
        <meshStandardMaterial color="#252b35" roughness={0.7} metalness={0.2} />
      </mesh>
    </group>
  );
}

interface OpticMaterialsBundle {
  angelRing: THREE.MeshStandardMaterial;
  eyebrow: THREE.MeshStandardMaterial;
  leftSignal: THREE.MeshStandardMaterial;
  rightSignal: THREE.MeshStandardMaterial;
  whiteEyebrow: THREE.MeshStandardMaterial;
}

interface WheelCornerPivot {
  pivot: THREE.Group;
  spinPivot: THREE.Group;
  side: 1 | -1;
  isFront: boolean;
  baseY: number;
  halfWidth: number;
  radius: number;
}

interface RiggedCarAsset {
  url: string;
  sprungWrapper: THREE.Group;
  unsprungWrapper: THREE.Group;
  wheelCornerPivots: WheelCornerPivot[];
  paintMats: THREE.MeshPhysicalMaterial[];
  glassMats: THREE.MeshStandardMaterial[];
  xenonMats: THREE.MeshStandardMaterial[];
  texturedAngelMats: THREE.MeshStandardMaterial[];
  tailMats: THREE.MeshStandardMaterial[];
  wheelMats: THREE.MeshStandardMaterial[];
  gaugeMats: THREE.MeshStandardMaterial[];
  opticMaterials: OpticMaterialsBundle;
  pivots: {
    hoodPivot: THREE.Group | null;
    trunkPivot: THREE.Group | null;
    flPivot: THREE.Group | null;
    frPivot: THREE.Group | null;
    rlPivot: THREE.Group | null;
    rrPivot: THREE.Group | null;
    steeringSpinPivot: THREE.Group | null;
  };
  clusterAnchor: { x: number; y: number; z: number; width: number; height: number } | null;
  cockpitCluster?: CockpitClusterController | null;
  cockpitTopSpeedKmh?: number;
  clonedMaterials: Set<THREE.Material>;
  splitGeometries: THREE.BufferGeometry[];
  report: GlbRigReport;
}

function disposeRiggedCarAsset(entry: RiggedCarAsset, clearGltf: boolean): void {
  entry.clonedMaterials.forEach((m) => m.dispose());
  entry.splitGeometries.forEach((g) => g.dispose());
  entry.opticMaterials.angelRing.dispose();
  entry.opticMaterials.eyebrow.dispose();
  entry.opticMaterials.leftSignal.dispose();
  entry.opticMaterials.rightSignal.dispose();
  entry.opticMaterials.whiteEyebrow.dispose();
  entry.cockpitCluster?.dispose();
  entry.cockpitCluster = null;
  if (clearGltf && !entry.url.startsWith('blob:')) {
    forgetPreloadedUrl(entry.url);
    useGLTF.clear(entry.url);
  }
}

// Keep 18 most recently visited rigged cars GPU-ready for <5ms revisits while bounding VRAM across the 48-car fleet!
const riggedCarCache = new LruCarCache<RiggedCarAsset>(18, (_key, evicted) => {
  disposeRiggedCarAsset(evicted, true);
});

function createOpticMaterials(): OpticMaterialsBundle {
  const angelRing = new THREE.MeshStandardMaterial({
    color: '#e8f4ff',
    emissive: '#e8f4ff',
    emissiveIntensity: 4.5,
    roughness: 0.12,
    metalness: 0.1,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  const eyebrow = new THREE.MeshStandardMaterial({
    color: '#ff8a18',
    emissive: '#ff7300',
    emissiveIntensity: 2.2,
    roughness: 0.2,
    metalness: 0.1,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  const leftSignal = new THREE.MeshStandardMaterial({
    color: '#2c1e12',
    emissive: '#ff7b00',
    emissiveIntensity: 0,
    roughness: 0.18,
    metalness: 0.15,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  const rightSignal = new THREE.MeshStandardMaterial({
    color: '#2c1e12',
    emissive: '#ff7b00',
    emissiveIntensity: 0,
    roughness: 0.18,
    metalness: 0.15,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  const whiteEyebrow = new THREE.MeshStandardMaterial({
    color: '#eef6ff',
    emissive: '#e6f2ff',
    emissiveIntensity: 3.0,
    roughness: 0.16,
    metalness: 0.1,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  return { angelRing, eyebrow, leftSignal, rightSignal, whiteEyebrow };
}

interface GlbE60ModelProps {
  carId: BmwCarId;
  url: string;
  fileName: string;
}

export const GlbE60Model = memo(function GlbE60Model({ carId, url, fileName }: GlbE60ModelProps) {
  const gltf = useGLTF(url);

  const paintId = useConfiguratorStore((s) => s.paintId);
  const paintFinish = useConfiguratorStore((s) => s.paintFinish);
  const customPaintHex = useConfiguratorStore((s) => s.customPaintHex);
  const windowTint = useConfiguratorStore((s) => s.windowTint);
  const wheelId = useConfiguratorStore((s) => s.wheelId);
  const tuningStage = useConfiguratorStore((s) => s.tuningStage);
  const varexOpen = useConfiguratorStore((s) => s.varexOpen);
  const nightMode = useConfiguratorStore((s) => s.nightMode);
  const rideHeightMm = useConfiguratorStore((s) => s.rideHeightMm);
  const angelEyesOn = useConfiguratorStore((s) => s.angelEyesOn);
  const angelEyesColor = useConfiguratorStore((s) => s.angelEyesColor);
  const angelEyesEffect = useConfiguratorStore((s) => s.angelEyesEffect);
  const angelEyesEffectNonce = useConfiguratorStore((s) => s.angelEyesEffectNonce);
  const headlightsOn = useConfiguratorStore((s) => s.headlightsOn);
  const signalMode = useConfiguratorStore((s) => s.signalMode);
  const hoodOpen = useConfiguratorStore((s) => s.hoodOpen);
  const trunkOpen = useConfiguratorStore((s) => s.trunkOpen);
  const doors = useConfiguratorStore((s) => s.doors);
  const engineRunning = useConfiguratorStore((s) => s.engineRunning);
  const drivingMode = useConfiguratorStore((s) => s.drivingMode);
  const crashed = useConfiguratorStore((s) => s.crashed);
  const highwayResetNonce = useConfiguratorStore((s) => s.highwayResetNonce);
  const setGlbReport = useConfiguratorStore((s) => s.setGlbReport);

  const car = getCarById(carId);
  const baseDrivetrain = getCarDrivetrain(car.id);
  const tunedPerf = useMemo(
    () => computeTunedPerformance(car, baseDrivetrain, tuningStage),
    [car, baseDrivetrain, tuningStage],
  );
  const paint = getCarPaintById(car, paintId);
  const wheel = getWheelById(wheelId);

  const vehicleRootRef = useRef<THREE.Group>(null);
  const sprungRef = useRef<THREE.Group>(null);
  const rpmRef = useRef(0);
  const speedRef = useRef(0);
  const gearRef = useRef(0);
  const laneXRef = useRef(0);
  const latVelRef = useRef(0);
  const steerAngleRef = useRef(0);
  const handlingRef = useRef<HighwayHandlingState>(createInitialHandlingState());
  const prevSpeedRef = useRef(0);
  const prevGearRef = useRef(0);
  const shiftKickRef = useRef(0);
  const curveAlertTimerRef = useRef(0);
  const roadSampleRef = useRef<RoadCurveSample>({
    x: 0,
    y: 0,
    z: 0,
    heading: 0,
    curvature: 0,
    bank: 0,
    grade: 0,
  });
  const aheadSampleRef = useRef<RoadCurveSample>({
    x: 0,
    y: 0,
    z: 0,
    heading: 0,
    curvature: 0,
    bank: 0,
    grade: 0,
  });
  const rpmSyncTimer = useRef(0);
  const signalClockRef = useRef(0);
  const signalWasActiveRef = useRef(false);
  const prevThrottleRef = useRef(false);
  const prevBrakingRef = useRef(false);
  const flashWasActiveRef = useRef(false);
  const effectClockRef = useRef(0);
  const effectBaseColorRef = useRef(new THREE.Color('#e8f4ff'));
  const effectOutColorRef = useRef(new THREE.Color('#e8f4ff'));

  const rigged = useMemo<RiggedCarAsset>(() => {
    const cacheKey = `${car.id}|${url}`;
    if (!url.startsWith('blob:')) {
      const cached = riggedCarCache.get(cacheKey);
      if (cached) {
        // Reset articulated pivot angles cleanly when revisiting a cached car
        if (cached.pivots.hoodPivot) cached.pivots.hoodPivot.rotation.x = 0;
        if (cached.pivots.trunkPivot) cached.pivots.trunkPivot.rotation.x = 0;
        if (cached.pivots.flPivot) cached.pivots.flPivot.rotation.y = 0;
        if (cached.pivots.frPivot) cached.pivots.frPivot.rotation.y = 0;
        if (cached.pivots.rlPivot) cached.pivots.rlPivot.rotation.y = 0;
        if (cached.pivots.rrPivot) cached.pivots.rrPivot.rotation.y = 0;
        return cached;
      }
    }

    const opticMaterials = createOpticMaterials();
    const sprungWrapper = new THREE.Group();
    const unsprungWrapper = new THREE.Group();
    const clone = gltf.scene.clone(true);
    sprungWrapper.add(clone);

    // Strip corrupted zero-width stray outlier meshes, motion-blur rim plates, exact duplicate rear wheels,
    // & BeamNG/GTA collision boxes BEFORE measuring chassis bounding box
    let rs6C7WheelTemplate: THREE.Object3D | null = null;
    if (
      car.id === 'f90-m5' ||
      car.id === 'rs6-c7' ||
      car.id === 'rs6-c8' ||
      car.id === 'w212-e63' ||
      car.id === 'w214-e53' ||
      car.id === 'tofas-sahin'
    ) {
      const outliers: THREE.Object3D[] = [];
      clone.traverse((obj) => {
        if (car.id === 'f90-m5' && obj instanceof THREE.Mesh && /gauge_emissive_001/i.test(obj.name)) {
          outliers.push(obj);
        }
        if (car.id === 'rs6-c7' && /(sentinel_col|ColMesh|ShadowMesh)/i.test(obj.name)) {
          outliers.push(obj);
        }
        if (car.id === 'rs6-c7' && /^competition_wheel$/i.test(obj.name)) {
          rs6C7WheelTemplate = obj;
        }
        if (car.id === 'rs6-c8' && /^g_Rim_Blurred_/i.test(obj.name)) {
          // Strip Assetto Corsa flat motion-blur rim plates so real 5-V-spoke RS6 C8 alloys render cleanly!
          outliers.push(obj);
        }
        if (
          car.id === 'w212-e63' &&
          obj instanceof THREE.Mesh &&
          /^Object_(118|130|158|162|219|268|280|421|456|549|555|575|653|657|741|778|803|819|869|881|905|931|962|964|966|968)$/i.test(
            obj.name,
          )
        ) {
          // Strip exact overlapping 2nd copy of W212 rear wheels & Brembo rotors (eliminates 46,886-tri Z-fighting!)
          outliers.push(obj);
        }
        if (car.id === 'w214-e53' && obj instanceof THREE.Mesh && /^Object_67$/i.test(obj.name)) {
          outliers.push(obj);
        }
        if (
          car.id === 'tofas-sahin' &&
          /(^(onplaka|arkplaka|Text001|__Kokpit_wrap_|STEER_LR)$|RIM_BLUR_|Jant_Blur_|__lr$)/i.test(obj.name)
        ) {
          outliers.push(obj);
        }
      });
      for (const outlier of outliers) {
        outlier.parent?.remove(outlier);
      }
      // Temporarily detach single unmounted competition_wheel at origin so chassis bounds & grounding stay exact
      if (rs6C7WheelTemplate) {
        (rs6C7WheelTemplate as THREE.Object3D).parent?.remove(rs6C7WheelTemplate);
      }
    }

    // 1. Scale car to true active BMW chassis length (e.g. 4.35m E30 .. 4.96m F90)
    const initialBox = new THREE.Box3().setFromObject(clone);
    const initialSize = new THREE.Vector3();
    initialBox.getSize(initialSize);

    const maxHorizontal = Math.max(initialSize.x, initialSize.z, 0.001);
    const scale = car.lengthMeters / maxHorizontal;
    clone.scale.setScalar(scale);

    if (initialSize.x > initialSize.z * 1.15) {
      clone.rotation.y = Math.PI / 2;
    }

    sprungWrapper.updateMatrixWorld(true);

    // Ensure front (hood / headlights) is ALWAYS +Z across all 20 BMW / Mercedes / Audi models
    const frontProbeBox = new THREE.Box3();
    const rearProbeBox = new THREE.Box3();
    clone.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const matName = !Array.isArray(obj.material) ? obj.material?.name || '' : '';
        const probeKey = `${getAncestorPath(obj)}/${matName}`;
        if (car.id === 'lambo-svj') {
          // SVJ FBX export swaps 3DWheel Front/Rear labels; use physical RED_GLASS taillights vs Body_lodA center!
          if (/^RED_GLASS$/i.test(matName)) {
            rearProbeBox.expandByObject(obj);
          } else if (/Body_lodA/i.test(probeKey)) {
            frontProbeBox.expandByObject(obj);
          }
          return;
        }
        if (
          HOOD_NODE_RE.test(probeKey) ||
          /(headlight|LightEmissiveA|blinkerfront|bumper_?f|bump_front|frontbumper|FrontKit|M4_2024_LED|FRONT_DRL_LIGHTS|_DRLs|SM_Light_F|_____1\/Mesh3|3DWheel Front|WheelFL|WHEEL_FL|WHEEL_LF|faric|farcamlar)/i.test(
            probeKey,
          ) ||
          (car.id === 'vw-t5' && /Object_23/i.test(probeKey))
        ) {
          frontProbeBox.expandByObject(obj);
        }
        if (
          TRUNK_NODE_RE.test(probeKey) ||
          /(taillight|reartail|rearred|bumper_?r|bump_rear|bumper_back|RearKit|REARLIGHTS|REAR_TAIL_LIGHT|BrakeLightsMain|SM_Light_B|zad_fari|svetzad|REARLIGHT|RED_GLASS|red_glass|PRed_glass|3DWheel Rear|WheelRL|WHEEL_RL|WHEEL_LR|stopcam|stopfar)/i.test(
            probeKey,
          ) ||
          (car.id === 'vw-t5' && /Object_21/i.test(probeKey))
        ) {
          rearProbeBox.expandByObject(obj);
        }
      }
    });
    if (!frontProbeBox.isEmpty() && !rearProbeBox.isEmpty()) {
      const frontC = new THREE.Vector3();
      const rearC = new THREE.Vector3();
      frontProbeBox.getCenter(frontC);
      rearProbeBox.getCenter(rearC);
      if (frontC.z < rearC.z) {
        clone.rotation.y += Math.PI;
        sprungWrapper.updateMatrixWorld(true);
      }
    }

    // Center X/Z at 0 and ground tires flush at Y=0
    const normBox = new THREE.Box3().setFromObject(clone);
    const normCenter = new THREE.Vector3();
    normBox.getCenter(normCenter);
    clone.position.x -= normCenter.x;
    clone.position.z -= normCenter.z;
    // For RS6 C7 (wheels detached above), lift body so mounted 0.68m wheels sit flush at Y=0!
    clone.position.y -= normBox.min.y - (car.id === 'rs6-c7' && rs6C7WheelTemplate ? 0.14 : 0);
    sprungWrapper.updateMatrixWorld(true);

    // Mount 4 real Audi RS6 C7 Competition wheels + low-profile Michelin rubber tires + RS brake rotors/calipers!
    const rs6C7ExtraGeos: THREE.BufferGeometry[] = [];
    const rs6C7ExtraMats: THREE.Material[] = [];
    if (car.id === 'rs6-c7' && rs6C7WheelTemplate) {
      const wheelTemplate = rs6C7WheelTemplate as THREE.Object3D;
      wheelTemplate.position.set(0, 0, 0);
      wheelTemplate.rotation.set(0, 0, 0);
      wheelTemplate.scale.set(1, 1, 1);
      wheelTemplate.updateMatrixWorld(true);
      const rawWBox = new THREE.Box3().setFromObject(wheelTemplate);
      const rawWSize = new THREE.Vector3();
      const rawWCenter = new THREE.Vector3();
      rawWBox.getSize(rawWSize);
      rawWBox.getCenter(rawWCenter);
      const rawDiam = Math.max(rawWSize.y, rawWSize.z, 0.01);
      // Scale bare 21" alloy rim to 0.54m so low-profile 0.695m radial Michelin tire hugs it flush!
      const rimDiam = 0.54;
      const wScale = rimDiam / rawDiam;
      const tireRadiusOuter = 0.348;

      const tireGeo = new THREE.TorusGeometry(0.286, 0.062, 18, 48);
      const barrelGeo = new THREE.CylinderGeometry(0.242, 0.242, 0.24, 36, 1, true);
      const rotorGeo = new THREE.CylinderGeometry(0.185, 0.185, 0.026, 32);
      const caliperGeo = new THREE.BoxGeometry(0.056, 0.125, 0.075);
      rs6C7ExtraGeos.push(tireGeo, barrelGeo, rotorGeo, caliperGeo);

      const tireMat = new THREE.MeshStandardMaterial({
        name: 'rs6c7_michelin_tire',
        color: '#14161a',
        roughness: 0.88,
        metalness: 0.04,
      });
      const barrelMat = new THREE.MeshStandardMaterial({
        name: 'rs6c7_inner_barrel',
        color: '#181c22',
        roughness: 0.5,
        metalness: 0.55,
        side: THREE.DoubleSide,
      });
      const rotorMat = new THREE.MeshStandardMaterial({
        name: 'rs6c7_brake_rotor',
        color: '#8892a0',
        roughness: 0.32,
        metalness: 0.85,
      });
      const caliperMat = new THREE.MeshStandardMaterial({
        name: 'rs6c7_rs_caliper',
        color: '#b8101c',
        roughness: 0.28,
        metalness: 0.45,
      });
      rs6C7ExtraMats.push(tireMat, barrelMat, rotorMat, caliperMat);

      // RS6 C7 Avant 4.98m wheelbase: front axle +1.47m, rear axle -1.43m, half-track ±0.83m
      const wheelSpecs: { name: string; x: number; z: number; rotY: number }[] = [
        { name: 'rs6c7_wheel_fl', x: 0.83, z: 1.47, rotY: 0 },
        { name: 'rs6c7_wheel_fr', x: -0.83, z: 1.47, rotY: Math.PI },
        { name: 'rs6c7_wheel_rl', x: 0.83, z: -1.43, rotY: 0 },
        { name: 'rs6c7_wheel_rr', x: -0.83, z: -1.43, rotY: Math.PI },
      ];
      for (const ws of wheelSpecs) {
        const holder = new THREE.Group();
        holder.name = ws.name;

        const wClone = wheelTemplate.clone(true);
        wClone.scale.setScalar(wScale);
        wClone.position.set(
          -rawWCenter.x * wScale + 0.03,
          -rawWCenter.y * wScale,
          -rawWCenter.z * wScale,
        );
        holder.add(wClone);

        const tireMesh = new THREE.Mesh(tireGeo, tireMat);
        tireMesh.name = `${ws.name}_tire`;
        tireMesh.rotation.y = Math.PI / 2;
        tireMesh.scale.set(1, 1, 2.05);
        holder.add(tireMesh);

        const barrelMesh = new THREE.Mesh(barrelGeo, barrelMat);
        barrelMesh.name = `${ws.name}_barrel`;
        barrelMesh.rotation.z = Math.PI / 2;
        barrelMesh.position.x = -0.02;
        holder.add(barrelMesh);

        const rotorMesh = new THREE.Mesh(rotorGeo, rotorMat);
        rotorMesh.name = `${ws.name}_rotor`;
        rotorMesh.rotation.z = Math.PI / 2;
        rotorMesh.position.x = -0.015;
        holder.add(rotorMesh);

        const caliperMesh = new THREE.Mesh(caliperGeo, caliperMat);
        caliperMesh.name = `${ws.name}_caliper`;
        caliperMesh.position.set(-0.01, 0.035, -0.145);
        holder.add(caliperMesh);

        holder.position.set(ws.x, tireRadiusOuter, ws.z);
        holder.rotation.y = ws.rotY;
        sprungWrapper.add(holder);
      }
      sprungWrapper.updateMatrixWorld(true);
    }

    // 2. Snapshot all initial meshes before splitting (traverse sprungWrapper to include mounted RS6 C7 wheels!)
    const allMeshes: THREE.Mesh[] = [];
    sprungWrapper.traverse((obj) => {
      if (obj instanceof THREE.Mesh) allMeshes.push(obj);
    });

    const paintMats: THREE.MeshPhysicalMaterial[] = [];
    const glassMats: THREE.MeshStandardMaterial[] = [];
    const xenonMats: THREE.MeshStandardMaterial[] = [];
    const texturedAngelMats: THREE.MeshStandardMaterial[] = [];
    const tailMats: THREE.MeshStandardMaterial[] = [];
    const wheelMats: THREE.MeshStandardMaterial[] = [];
    const gaugeMats: THREE.MeshStandardMaterial[] = [];

    const hoodMeshes: THREE.Mesh[] = [];
    const trunkMeshes: THREE.Mesh[] = [];
    const unsprungMeshes: THREE.Mesh[] = [];

    const doorMeshes: Record<Exclude<DoorSlot, null>, THREE.Mesh[]> = {
      fl: [],
      fr: [],
      rl: [],
      rr: [],
    };
    // Track exterior painted door skin separately so wing mirrors never distort door hinge axes
    const doorSkinMeshes: Record<Exclude<DoorSlot, null>, THREE.Mesh[]> = {
      fl: [],
      fr: [],
      rl: [],
      rr: [],
    };

    const clonedMaterials = new Set<THREE.Material>(rs6C7ExtraMats);
    const splitGeometries: THREE.BufferGeometry[] = [...rs6C7ExtraGeos];
    let angelPartsCount = 0;
    let signalPartsCount = 0;
    const trunkSkinMeshes: THREE.Mesh[] = [];
    const frontLeftLampBox = new THREE.Box3();
    const tmpVert = new THREE.Vector3();

    const materialUpgradeCache = new Map<string, THREE.Material>();

    const upgradeMaterial = (
      meshName: string,
      origMat: THREE.Material,
      forceDoubleSide = false,
    ): THREE.Material => {
      if (!(origMat instanceof THREE.MeshStandardMaterial)) return origMat;
      const role = classifyMeshRole(meshName, origMat.name || '');
      const isHeadlightLensGlass =
        role === 'glass' &&
        !origMat.map &&
        !origMat.transparent &&
        (CLEAR_HEADLIGHT_GLASS_RE.test(origMat.name || '') || CLEAR_HEADLIGHT_GLASS_RE.test(meshName));
      const cacheKey = `${origMat.uuid}|${role}|${forceDoubleSide ? 1 : 0}|${isHeadlightLensGlass ? 1 : 0}`;
      const existing = materialUpgradeCache.get(cacheKey);
      if (existing) return existing;

      if (role === 'paint') {
        const stripDarkPaintMap =
          car.id === 'f90-m5' || car.id === 'porsche-997' || car.id === 'f87-m2';
        const physMat = new THREE.MeshPhysicalMaterial({
          color: origMat.color,
          // Motorsport Manager / F90 / 997 / F87 Carpaint carries a dark baked baseColorTexture that multiplies paint to black
          map: stripDarkPaintMap ? null : origMat.map,
          normalMap: origMat.normalMap,
          aoMap: origMat.aoMap,
          metalness: 0.85,
          roughness: 0.16,
          clearcoat: 1.0,
          clearcoatRoughness: 0.05,
          envMapIntensity: 1.45,
          side: forceDoubleSide ? THREE.DoubleSide : origMat.side,
        });
        clonedMaterials.add(physMat);
        paintMats.push(physMat);
        materialUpgradeCache.set(cacheKey, physMat);
        return physMat;
      }

      const mat = origMat.clone();
      if (forceDoubleSide) mat.side = THREE.DoubleSide;
      if (mat.map) mat.map.anisotropy = Math.min(mat.map.anisotropy || 1, 4);
      clonedMaterials.add(mat);
      materialUpgradeCache.set(cacheKey, mat);

      if (car.id === 'clio-13tce') {
        const mNm = (origMat.name || '').toLowerCase();
        if (mNm === 'chrome') {
          mat.color.set('#eef4fc');
          mat.metalness = 0.94;
          mat.roughness = 0.12;
        } else if (mNm === 'black_shiny') {
          mat.color.set('#10131a');
          mat.metalness = 0.38;
          mat.roughness = 0.15;
        } else if (mNm === 'black_matt' || mNm === 'black') {
          mat.color.set('#181c24');
          mat.metalness = 0.08;
          mat.roughness = 0.78;
        } else if (mNm === 'interior') {
          mat.color.set('#1c2028');
          mat.metalness = 0.05;
          mat.roughness = 0.86;
        } else if (mNm === 'brakes1') {
          mat.color.set('#8f99a8');
          mat.metalness = 0.86;
          mat.roughness = 0.28;
        } else if (mNm === 'silver_d') {
          mat.color.set('#9ea8b6');
          mat.metalness = 0.72;
          mat.roughness = 0.34;
        } else if (mNm === 'clio_bbs_chr_wheel_mat') {
          // Keep custom Hyper Silver + Red/Gold BBS center cap + Goodyear rubber texture 100% authentic!
          mat.color.set('#ffffff');
          mat.metalness = 0.76;
          mat.roughness = 0.72;
          mat.envMapIntensity = 1.35;
        }
      }

      // VW Passat CC (357): repair legacy 3DS exporter alpha=0.25/BLEND opacity bug across ALL solid materials!
      if (car.id === 'vw-cc') {
        const mNm = (origMat.name || '').toLowerCase();
        if (
          mNm !== 'windowglass.064' &&
          mNm !== 'darkglass.007' &&
          mNm !== 'clearglass.068' &&
          mNm !== 'orangeglass.058'
        ) {
          mat.transparent = false;
          mat.opacity = 1;
          mat.depthWrite = true;
        }
        if (mNm === 'black.068') {
          mat.color.set('#14171d');
          mat.metalness = 0.2;
          mat.roughness = 0.42;
        } else if (mNm === 'chrome.068') {
          mat.color.set('#dce4ee');
          mat.metalness = 0.94;
          mat.roughness = 0.12;
        } else if (mNm === 'mattemetal.019') {
          mat.color.set('#747e8c');
          mat.metalness = 0.74;
          mat.roughness = 0.34;
        } else if (mNm === 'mirror.061') {
          mat.color.set('#dce8f2');
          mat.metalness = 0.98;
          mat.roughness = 0.04;
        } else if (mNm === 'interior.064') {
          mat.color.set('#1a1e26');
          mat.metalness = 0.06;
          mat.roughness = 0.82;
        } else if (mNm === 'brakedisk.045') {
          mat.color.set('#8f99a8');
          mat.metalness = 0.86;
          mat.roughness = 0.26;
        } else if (mNm === 'rim.063') {
          mat.color.set('#c4ccd8');
          mat.metalness = 0.86;
          mat.roughness = 0.2;
        } else if (mNm === 'tire.068') {
          mat.color.set('#16181d');
          mat.metalness = 0.04;
          mat.roughness = 0.86;
        } else if (mNm.startsWith('material__')) {
          // Clean solid gloss-black EU show plate (eliminates raw HUMSTER3D watermark text!)
          mat.color.set('#11151d');
          mat.metalness = 0.32;
          mat.roughness = 0.24;
        }
      }

      if (role === 'reflector_amber') {
        mat.color.set('#2b1706');
        mat.emissive.set('#000000');
        mat.emissiveIntensity = 0;
        mat.roughness = 0.28;
      } else if (role === 'xenon') {
        mat.toneMapped = false;
        xenonMats.push(mat);
      } else if (role === 'taillight') {
        mat.toneMapped = false;
        // CSR2 RED_GLASS / PRed_glass / red_glass often export with opacity 0.25 over chrome backing;
        // make untextured taillight lenses rich crimson so Porsche 992 full-width bar & M4 CSL laser tails blaze vividly!
        if (!mat.map) {
          mat.transparent = false;
          mat.opacity = 1;
          mat.color.set('#64060d');
          mat.roughness = 0.16;
          mat.metalness = 0.12;
        }
        tailMats.push(mat);
      } else if (role === 'wheel') {
        // Strip dark/green baked wheel textures on MM/F90/997/F87/964 so Silver / Gunmetal / M Forged finishes apply cleanly
        if (
          car.id === 'f90-m5' ||
          car.id === 'w210-e55' ||
          car.id === 'porsche-997' ||
          car.id === 'f87-m2' ||
          car.id === 'porsche-964'
        ) {
          mat.map = null;
        }
        if (!mat.map && mat.color.r > 0.7 && mat.color.g > 0.7 && mat.color.b > 0.7) {
          mat.color.set('#b8c0cc');
          mat.metalness = 0.82;
          mat.roughness = 0.25;
        }
        mat.envMapIntensity = 0.82;
        wheelMats.push(mat);
      } else if (role === 'tire') {
        // Enforce realistic matte rubber across ALL textured & untextured tires (fixes shiny metallic RX-7, F80, W204, W210, W211, E30-F10 tires!)
        if (!mat.map) {
          mat.color.set('#14161a');
        }
        mat.metalness = Math.min(mat.metalness, 0.05);
        mat.roughness = Math.max(mat.roughness, 0.86);
        mat.envMapIntensity = 0.45;
      } else if (role === 'glass') {
        const isHeadlightLens =
          CLEAR_HEADLIGHT_GLASS_RE.test(origMat.name || '') || CLEAR_HEADLIGHT_GLASS_RE.test(meshName);
        // Ensure CSR2 rear/side windows render cleanly from both angles (fixes G82 M4 CSL rear window backface culling!)
        if (/Window_Material/i.test(origMat.name || '')) {
          mat.side = THREE.DoubleSide;
        }
        // Clear dark smoked light_glass on W205 C63 so crimson LED taillights shine crisply!
        if (car.id === 'w205-c63' && /^light_glass$/i.test(origMat.name || '')) {
          mat.color.set('#dce8f5');
          mat.transparent = true;
          mat.opacity = 0.16;
          mat.roughness = 0.04;
          mat.depthWrite = false;
        } else if (!mat.map && !mat.transparent) {
          // Untextured opaque white/grey glass exports -> crisp transparent headlight cover or tinted cabin glass
          if (isHeadlightLens) {
            mat.color.set('#dce8f5');
            mat.transparent = true;
            mat.opacity = 0.18;
            mat.roughness = 0.04;
            mat.metalness = 0.12;
            mat.depthWrite = false;
          } else {
            mat.color.set('#0e1520');
            mat.transparent = true;
            mat.opacity = 0.44;
            mat.roughness = 0.06;
            mat.metalness = 0.22;
            mat.depthWrite = false;
          }
        }
        // Track cabin windows (excluding clear headlight/taillight covers) for live Window Tint customization!
        if (!isHeadlightLens && !/light_glass/i.test(origMat.name || '')) {
          mat.transparent = true;
          mat.depthWrite = false;
          glassMats.push(mat);
        }
      } else if (role === 'gauge') {
        mat.toneMapped = false;
        gaugeMats.push(mat);
      } else if (!mat.map && DARK_TRIM_MAT_RE.test(origMat.name || '')) {
        // Restore dark satin automotive grilles, rubber trims, & interior plastics on untextured GLBs (W124, W212, RS6 C7/C8)
        const lum = 0.2126 * mat.color.r + 0.7152 * mat.color.g + 0.0722 * mat.color.b;
        if (lum > 0.35) {
          mat.color.set('#181c22');
          mat.roughness = 0.52;
          mat.metalness = 0.14;
        }
      }
      return mat;
    };

    for (const obj of allMeshes) {
      const name = obj.name || '';
      const ancestorPath = getAncestorPath(obj);
      const origMatName = !Array.isArray(obj.material) ? obj.material?.name || '' : '';

      // Hide baked factory license plate meshes across all 48 models (zero plates per user preference!)
      if (
        /(ManufacturerPlate|ManufacturerP_|License_?Plate)/i.test(`${ancestorPath}/${origMatName}`) ||
        (car.id === 'supra-mk4' && (/^LICENSE/i.test(name) || /^License$/i.test(origMatName))) ||
        (car.id === 'rx7-fd' && /BumperF6_Mesh_014_M_Badge_Max_00[13]/i.test(ancestorPath))
      ) {
        obj.visible = false;
        continue;
      }

      // 2020 Renault Clio V Pure Vision C-Shape White LED DRLs!
      if (car.id === 'clio-13tce' && /^lights$/i.test(origMatName)) {
        obj.material = opticMaterials.angelRing;
        obj.castShadow = false;
        angelPartsCount++;
        continue;
      }

      // W205 C63 S: light up rear crimson LED taillights cleanly on c63MAT_Lights1 rear half (z < -1.2)
      if (car.id === 'w205-c63' && /^c63MAT_Lights1$/i.test(origMatName) && obj.parent && !Array.isArray(obj.material)) {
        // Measure front-left headlight bounds first for signature AMG eyebrow DRL!
        const posAttr = obj.geometry.getAttribute('position');
        if (posAttr) {
          obj.updateMatrixWorld(true);
          const stride = Math.max(1, Math.floor(posAttr.count / 240));
          for (let vi = 0; vi < posAttr.count; vi += stride) {
            tmpVert.fromBufferAttribute(posAttr, vi).applyMatrix4(obj.matrixWorld);
            if (tmpVert.z > car.lengthMeters * 0.26 && tmpVert.x > 0.35 && tmpVert.y > 0.49 && tmpVert.y < 1.25) {
              frontLeftLampBox.expandByPoint(tmpVert);
            }
          }
        }
        obj.updateMatrixWorld(true);
        const parts = partitionGeometryByTriangleCentroid(obj.geometry, (cx, cy, cz) => {
          tmpVert.set(cx, cy, cz).applyMatrix4(obj.matrixWorld);
          return tmpVert.z < -car.lengthMeters * 0.25 ? 'rear_tail' : 'front_other';
        });
        const frontMat = upgradeMaterial(name, obj.material, false);
        const tailMat = new THREE.MeshStandardMaterial({
          color: '#6b080e',
          emissive: '#ff1224',
          emissiveIntensity: 2.6,
          roughness: 0.18,
          toneMapped: false,
        });
        clonedMaterials.add(tailMat);
        tailMats.push(tailMat);
        for (const [k, sGeo] of parts.entries()) {
          splitGeometries.push(sGeo);
          const sub = new THREE.Mesh(sGeo, k === 'rear_tail' ? tailMat : frontMat);
          sub.position.copy(obj.position);
          sub.rotation.copy(obj.rotation);
          sub.scale.copy(obj.scale);
          sub.castShadow = false;
          sub.name = `${name}_w205_${k}`;
          obj.parent.add(sub);
        }
        obj.visible = false;
        continue;
      }
      const isExteriorShadowCaster =
        car.id === 'g80-m3'
          ? /(paint_|carbon|WHEEL_|g_Tyre|bumper|wing_a)/i.test(ancestorPath)
          : !/(cockpit_interior|glass|headlight|taillight|gauge|COCKPIT|Interior|Cabin|salon|torpeda)/i.test(
              `${ancestorPath}/${origMatName}`,
            );
      obj.castShadow = isExteriorShadowCaster;
      obj.receiveShadow = isExteriorShadowCaster;

      // Special Case G80: 2025 BMW M3 G80 LCI (Assetto Corsa CAD with full built-in S58 engine,
      // 4 factory doors, carbon M3 mirrors, LCI vertical arrow DRLs, sequential mirror & rear signals)
      if (car.id === 'g80-m3') {
        const g80SplitKind = isG80SplitDoorMesh(ancestorPath);
        if (g80SplitKind && obj.parent && !Array.isArray(obj.material)) {
          let mat: THREE.Material;
          if (g80SplitKind === 'front_glass' || g80SplitKind === 'rear_glass') {
            const gMat = new THREE.MeshStandardMaterial({
              color: '#142030',
              transparent: true,
              opacity: 0.28,
              roughness: 0.06,
              metalness: 0.16,
              depthWrite: false,
              side: THREE.DoubleSide,
            });
            clonedMaterials.add(gMat);
            glassMats.push(gMat);
            mat = gMat;
          } else {
            mat = upgradeMaterial(name, obj.material, true);
          }
          const parts = partitionGeometryByTriangleCentroid(obj.geometry, (cx, _cy, cz) => {
            if (g80SplitKind === 'front_glass') return cx >= 0 ? 'fl' : 'fr';
            if (g80SplitKind === 'rear_glass') {
              // Preserve center rear windshield (|x| < 0.60, z < -1.15) on static chassis
              return Math.abs(cx) >= 0.6 && cz >= -1.36 ? (cx >= 0 ? 'rl' : 'rr') : 'static';
            }
            // Door handles & interior door cards (native +Z front, +X left)
            if (cz >= -0.25) return cx >= 0 ? 'fl' : 'fr';
            return cx >= 0 ? 'rl' : 'rr';
          });
          for (const [slotKey, pGeo] of parts.entries()) {
            splitGeometries.push(pGeo);
            const sub = new THREE.Mesh(pGeo, mat);
            sub.position.copy(obj.position);
            sub.rotation.copy(obj.rotation);
            sub.scale.copy(obj.scale);
            sub.castShadow = false;
            sub.receiveShadow = false;
            sub.name = `${name}_g80_${slotKey}`;
            obj.parent.add(sub);
            if (slotKey === 'fl' || slotKey === 'fr' || slotKey === 'rl' || slotKey === 'rr') {
              doorMeshes[slotKey].push(sub);
            }
          }
          obj.visible = false;
          continue;
        }

        // Upgrade G80 optics (keep going to attachment bucketing so mirror & trunk signals move!)
        const opticRole = classifyG80OpticPath(ancestorPath);
        if (opticRole === 'angel_ring') {
          obj.material = opticMaterials.angelRing;
          obj.castShadow = false;
          angelPartsCount++;
        } else if (opticRole === 'signal_left') {
          obj.material = opticMaterials.leftSignal;
          obj.castShadow = false;
          signalPartsCount++;
        } else if (opticRole === 'signal_right') {
          obj.material = opticMaterials.rightSignal;
          obj.castShadow = false;
          signalPartsCount++;
        } else if (opticRole === 'xenon' && !Array.isArray(obj.material) && obj.material instanceof THREE.MeshStandardMaterial) {
          const mat = obj.material.clone();
          mat.toneMapped = false;
          clonedMaterials.add(mat);
          xenonMats.push(mat);
          obj.material = mat;
        } else if (opticRole === 'taillight' && !Array.isArray(obj.material) && obj.material instanceof THREE.MeshStandardMaterial) {
          const mat = obj.material.clone();
          mat.color.set('#3a060a');
          mat.toneMapped = false;
          clonedMaterials.add(mat);
          tailMats.push(mat);
          obj.material = mat;
        } else {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          const nextMats = mats.map((m) => {
            const up = upgradeMaterial(name, m, true);
            if (up instanceof THREE.MeshStandardMaterial) {
              // Polish Assetto Corsa headlight outer lens so LCI DRLs shine crystal-clear through glass
              if (/glass_hl/i.test(ancestorPath)) {
                up.color.set('#d8e6f5');
                up.map = null;
                up.transparent = true;
                up.opacity = 0.2;
                up.roughness = 0.05;
                up.metalness = 0.1;
                up.depthWrite = false;
              } else if (/(glass_windn|glassin_wind)/i.test(ancestorPath)) {
                const windMat = new THREE.MeshStandardMaterial({
                  color: '#142030',
                  transparent: true,
                  opacity: 0.28,
                  roughness: 0.06,
                  metalness: 0.16,
                  depthWrite: false,
                  side: THREE.DoubleSide,
                });
                clonedMaterials.add(windMat);
                glassMats.push(windMat);
                return windMat;
              } else if (/(carbonroof|ext_carbon)/i.test(ancestorPath)) {
                up.roughness = 0.22;
                up.metalness = 0.35;
              } else if (/(MetalBlackEngineBay|PlasticEngineS58)/i.test(ancestorPath)) {
                // Restore OEM BMW satin-charcoal engine bay plastics & firewall contrast
                up.color.set('#343a44');
                up.roughness = 0.58;
                up.metalness = 0.12;
              } else if (/ChromeEngineS58/i.test(ancestorPath)) {
                // Brushed aluminum S58 V-strut tower brace & hardware
                up.color.set('#cfd6e0');
                up.roughness = 0.28;
                up.metalness = 0.78;
              }
            }
            return up;
          });
          obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0];
        }

        const attach = classifyG80Attachment(ancestorPath);
        if (attach === 'unsprung') {
          unsprungMeshes.push(obj);
        } else if (attach === 'hood') {
          hoodMeshes.push(obj);
        } else if (attach === 'trunk') {
          trunkMeshes.push(obj);
        } else if (attach === 'fl' || attach === 'fr' || attach === 'rl' || attach === 'rr') {
          doorMeshes[attach].push(obj);
          if (/paint_doors(fdriver|fpass|rdriverrear|r_)/i.test(ancestorPath)) {
            doorSkinMeshes[attach].push(obj);
          }
        }
        continue;
      }

      // Carve out Forza engine-bay sealing plate with generation-calibrated depth
      if (/lod0_body_(frame|black)__/i.test(name)) {
        const carveBounds =
          car.id === 'e30-m3' || car.id === 'e36-m3' || car.id === 'e46-m3' || car.id === 'e39-m5'
            ? { maxAbsX: 0.66, minY: 0.34, minZ: -2.25, maxZ: -0.96 }
            : car.id === 'e92-m3' || car.id === 'f10-m5'
              ? { maxAbsX: 0.7, minY: 0.44, minZ: -2.25, maxZ: -0.98 }
              : undefined;
        const carved = carveEngineBayBlocker(obj.geometry, carveBounds);
        if (carved.removedTriangles > 0) {
          splitGeometries.push(carved.geometry);
          obj.geometry = carved.geometry;
        }
      }

      // Special Case A: F90 non-indexed wheel soup -> split cleanly into 4 wheel corners for Air Suspension!
      if (car.id === 'f90-m5' && F90_SOUP_WHEEL_RE.test(name) && obj.parent && !Array.isArray(obj.material)) {
        const mat = upgradeMaterial(name, obj.material, false);
        const parts = partitionGeometryByTriangleCentroid(obj.geometry, (cx, _cy, cz) => {
          return `${cz >= 0 ? 'f' : 'r'}${cx >= 0 ? 'l' : 'r'}`;
        });
        for (const [qKey, qGeo] of parts.entries()) {
          splitGeometries.push(qGeo);
          const sub = new THREE.Mesh(qGeo, mat);
          sub.position.copy(obj.position);
          sub.rotation.copy(obj.rotation);
          sub.scale.copy(obj.scale);
          sub.castShadow = true;
          sub.receiveShadow = true;
          sub.name = `${name}_wheel_${qKey}`;
          obj.parent.add(sub);
          unsprungMeshes.push(sub);
        }
        obj.visible = false;
        continue;
      }

      // Special Case B: F90 M5 Icon Adaptive LED Hexagonal DRLs ("Double-Hex + Grille Tail") + White Upper Eyebrow!
      // Works in EVERY color (Yellow, White, Red, Blue, Green, RGB) & all 8 Angel Eyes effects!
      if (car.id === 'f90-m5' && /LightEmissiveA/i.test(name) && !Array.isArray(obj.material)) {
        const smokedHousing = new THREE.MeshStandardMaterial({
          color: '#10141c',
          roughness: 0.28,
          metalness: 0.45,
        });
        clonedMaterials.add(smokedHousing);
        obj.material = smokedHousing;
        obj.castShadow = false;

        for (const sideSign of [1, -1] as const) {
          const hex = createF90IconHexDrlGeometries(sideSign);
          splitGeometries.push(hex.innerHex, hex.outerHex, hex.whiteEyebrow);
          const tag = sideSign > 0 ? 'L' : 'R';

          const innerMesh = new THREE.Mesh(hex.innerHex, opticMaterials.angelRing);
          innerMesh.name = `f90_icon_innerHex_${tag}`;
          innerMesh.castShadow = false;
          obj.add(innerMesh);

          const outerMesh = new THREE.Mesh(hex.outerHex, opticMaterials.angelRing);
          outerMesh.name = `f90_icon_outerHex_${tag}`;
          outerMesh.castShadow = false;
          obj.add(outerMesh);

          const browMesh = new THREE.Mesh(hex.whiteEyebrow, opticMaterials.whiteEyebrow);
          browMesh.name = `f90_icon_eyebrow_${tag}`;
          browMesh.castShadow = false;
          obj.add(browMesh);

          angelPartsCount += 2;
        }
        continue;
      }
      // Keep F90 front headlight lens crystal-clear (removing muddy baked pre-LCI texture tint on tex:15)
      if (car.id === 'f90-m5' && /EXt_GLASS/i.test(name) && obj.parent && !Array.isArray(obj.material)) {
        const bodyGlassMat = upgradeMaterial(name, obj.material, false);
        const clearLensMat = new THREE.MeshStandardMaterial({
          color: '#dce8f5',
          transparent: true,
          opacity: 0.16,
          roughness: 0.04,
          metalness: 0.12,
          depthWrite: false,
        });
        clonedMaterials.add(clearLensMat);

        const parts = partitionGeometryByTriangleCentroid(obj.geometry, (cx, cy, cz) =>
          cz > 1.85 && cy > 0.56 && cy < 0.82 && Math.abs(cx + 0.0325) > 0.36
            ? 'headlight_cover'
            : 'body_glass',
        );
        for (const [key, g] of parts.entries()) {
          splitGeometries.push(g);
          const sub = new THREE.Mesh(g, key === 'headlight_cover' ? clearLensMat : bodyGlassMat);
          sub.position.copy(obj.position);
          sub.rotation.copy(obj.rotation);
          sub.scale.copy(obj.scale);
          sub.castShadow = false;
          sub.receiveShadow = false;
          sub.name = `${name}_${key}`;
          obj.parent.add(sub);
        }
        obj.visible = false;
        continue;
      }
      if (car.id === 'f90-m5' && /blinkerfront/i.test(name) && obj.parent) {
        const parts = partitionGeometryByTriangleCentroid(obj.geometry, (cx) =>
          cx >= 0 ? 'signal_left' : 'signal_right',
        );
        for (const [sideKey, sGeo] of parts.entries()) {
          splitGeometries.push(sGeo);
          const sub = new THREE.Mesh(
            sGeo,
            sideKey === 'signal_left' ? opticMaterials.leftSignal : opticMaterials.rightSignal,
          );
          sub.position.copy(obj.position);
          sub.rotation.copy(obj.rotation);
          sub.scale.copy(obj.scale);
          sub.castShadow = false;
          sub.name = `${name}_${sideKey}`;
          obj.parent.add(sub);
          signalPartsCount++;
        }
        obj.visible = false;
        continue;
      }

      // Special Case C: F80 Position Lights -> keep ONLY rear red taillights (cz < 0);
      // discard the blurry 31cm front glow quads so real hollow Corona rings in chassis_details shine crisply!
      if (car.id === 'f80-m3' && /lights_position/i.test(name) && obj.parent && !Array.isArray(obj.material)) {
        const tailMat = upgradeMaterial(name, obj.material, false);
        if (tailMat instanceof THREE.MeshStandardMaterial) {
          tailMat.toneMapped = false;
          tailMats.push(tailMat);
        }
        const parts = partitionGeometryByTriangleCentroid(obj.geometry, (_cx, _cy, cz) =>
          cz < 0 ? 'rear_tail' : 'drop_front_blob',
        );
        const rearGeo = parts.get('rear_tail');
        if (rearGeo) {
          splitGeometries.push(rearGeo);
          const sub = new THREE.Mesh(rearGeo, tailMat);
          sub.position.copy(obj.position);
          sub.rotation.copy(obj.rotation);
          sub.scale.copy(obj.scale);
          sub.castShadow = false;
          sub.name = `${name}_rear_tail`;
          obj.parent.add(sub);
        }
        const dropped = parts.get('drop_front_blob');
        if (dropped) dropped.dispose();
        obj.visible = false;
        continue;
      }

      // Fit 4 iconic BMW F80 M3 flat-bottom Corona LED rings cleanly behind F80's crystal-clear headlight lens!
      if (car.id === 'f80-m3' && /glasses_chassis_glassglasses_m3:?phong14SG1/i.test(name) && !Array.isArray(obj.material)) {
        const outerGeo = createF80CoronaRingGeometry(0.055, 0.046, 0.0036);
        const innerGeo = createF80CoronaRingGeometry(0.048, 0.041, 0.0034);
        splitGeometries.push(outerGeo, innerGeo);

        const f80Specs: {
          geo: THREE.BufferGeometry;
          pos: [number, number, number];
          yaw: number;
          tag: string;
        }[] = [
          { geo: outerGeo, pos: [0.685, 0.635, 1.89], yaw: -0.092, tag: 'LO' },
          { geo: innerGeo, pos: [0.559, 0.619, 1.971], yaw: -0.022, tag: 'LI' },
          { geo: outerGeo, pos: [-0.685, 0.635, 1.89], yaw: 0.092, tag: 'RO' },
          { geo: innerGeo, pos: [-0.559, 0.619, 1.971], yaw: 0.022, tag: 'RI' },
        ];
        for (const spec of f80Specs) {
          const ringMesh = new THREE.Mesh(spec.geo, opticMaterials.angelRing);
          ringMesh.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
          ringMesh.rotation.y = spec.yaw;
          ringMesh.castShadow = false;
          ringMesh.receiveShadow = false;
          ringMesh.name = `f80_corona_ring_${spec.tag}`;
          obj.add(ringMesh);
          angelPartsCount++;
        }

        const glassMat = upgradeMaterial(name, obj.material, false);
        if (glassMat instanceof THREE.MeshStandardMaterial) {
          glassMat.color.set('#dce8f4');
          glassMat.transparent = true;
          glassMat.opacity = 0.16;
          glassMat.roughness = 0.05;
          glassMat.depthWrite = false;
        }
        obj.material = glassMat;
        continue;
      }

      // E36 M3 (1997): Forza E36 models solid round halogen glass lenses (zero factory rings);
      // fit 4 millimeter-calibrated recessed hollow 3D Angel Eyes rings right inside E36's clear glass covers!
      if (car.id === 'e36-m3' && /lod0_glass(L|R)HL_glass__glass_0/i.test(name) && obj.parent) {
        const isLeft = /glassLHL/i.test(name);
        const sideSign = isLeft ? -1 : 1;
        const ringGeo = new THREE.TorusGeometry(0.052, 0.0044, 14, 48);
        splitGeometries.push(ringGeo);

        // Exact native E36 projector centers recessed between projector glass dome & outer glassLHL cover
        const ringSpecs: [number, number, number][] = [
          [sideSign * 0.576, 0.406, -1.997], // Outer low-beam halo
          [sideSign * 0.413, 0.406, -2.033], // Inner high-beam halo
        ];
        for (let ri = 0; ri < ringSpecs.length; ri++) {
          const [rx, ry, rz] = ringSpecs[ri];
          const ringMesh = new THREE.Mesh(ringGeo, opticMaterials.angelRing);
          ringMesh.position.set(rx, ry, rz);
          // Match exact E36 swept front nose angle (~12 deg)
          ringMesh.rotation.y = sideSign * -0.21;
          ringMesh.castShadow = false;
          ringMesh.receiveShadow = false;
          ringMesh.name = `e36_angel_ring_${isLeft ? 'L' : 'R'}_${ri}`;
          // Attach directly to the glassLHL/glassRHL mesh so it inherits exact native node transform!
          obj.add(ringMesh);
          angelPartsCount++;
        }

        // Keep E36 outer headlight glass cover crisp & transparent so the 4 recessed rings pop cleanly
        if (!Array.isArray(obj.material)) {
          const lensMat = upgradeMaterial(name, obj.material, false);
          if (lensMat instanceof THREE.MeshStandardMaterial) {
            lensMat.transparent = true;
            lensMat.opacity = 0.2;
            lensMat.roughness = 0.05;
            lensMat.depthWrite = false;
          }
          obj.material = lensMat;
          continue;
        }
      }

      // F10 M5 LCI (2014–2016) Adaptive LED Headlights:
      // Fit 4 squared flat-bottom/flat-top F10 LCI Corona LED halos + horizontal side wing + sleek thin upper LCI blade!
      if (car.id === 'f10-m5' && /lod0_glass(L|R)HL_glass__glass_0/i.test(name)) {
        const isLeft = /glassLHL/i.test(name);
        const sideSign: -1 | 1 = isLeft ? -1 : 1;
        const f10Lci = createF10LciHeadlightGeometries(sideSign);
        const tag = isLeft ? 'L' : 'R';

        f10Lci.rings.forEach((r, idx) => {
          splitGeometries.push(r.geo);
          const ringMesh = new THREE.Mesh(r.geo, opticMaterials.angelRing);
          ringMesh.position.set(r.pos[0], r.pos[1], r.pos[2]);
          ringMesh.rotation.y = r.yaw;
          ringMesh.castShadow = false;
          ringMesh.receiveShadow = false;
          ringMesh.name = `f10_lci_corona_${tag}_${idx}`;
          obj.add(ringMesh);
          angelPartsCount++;
        });

        splitGeometries.push(f10Lci.eyebrowBlade, f10Lci.sideWing);
        const browMesh = new THREE.Mesh(f10Lci.eyebrowBlade, opticMaterials.angelRing);
        browMesh.name = `f10_lci_brow_${tag}`;
        browMesh.castShadow = false;
        obj.add(browMesh);

        const wingMesh = new THREE.Mesh(f10Lci.sideWing, opticMaterials.angelRing);
        wingMesh.name = `f10_lci_wing_${tag}`;
        wingMesh.castShadow = false;
        obj.add(wingMesh);

        if (!Array.isArray(obj.material)) {
          const lensMat = upgradeMaterial(name, obj.material, false);
          if (lensMat instanceof THREE.MeshStandardMaterial) {
            lensMat.transparent = true;
            lensMat.opacity = 0.16;
            lensMat.roughness = 0.04;
            lensMat.depthWrite = false;
          }
          obj.material = lensMat;
          continue;
        }
      }
      // Smoke F10 inner headlight plastic2 bezel to sleek M Shadowline dark metallic so LCI rings pop cleanly
      if (car.id === 'f10-m5' && /headlight(L|R)_plastic2/i.test(name) && !Array.isArray(obj.material)) {
        const bezelMat = upgradeMaterial(name, obj.material, false);
        if (bezelMat instanceof THREE.MeshStandardMaterial) {
          bezelMat.color.set('#181d26');
          bezelMat.roughness = 0.34;
          bezelMat.metalness = 0.45;
        }
        obj.material = bezelMat;
        continue;
      }

      // Special Case D: E46 Coupe welded door skins -> cleanly slice door panels along factory seam!
      if (car.id === 'e46-m3' && /lod0_body_body__/i.test(name) && obj.parent && !Array.isArray(obj.material)) {
        const mainMat = upgradeMaterial(name, obj.material, false);
        const doorMat = upgradeMaterial(name, obj.material, true);
        const parts = partitionGeometryByTriangleCentroid(obj.geometry, (cx, cy, cz) => {
          // Calibrated to exact Forza door-jamb bounds (y above 0.11 rocker skirt, z in [-0.798, 0.498])
          if (Math.abs(cx) >= 0.74 && cy >= 0.11 && cy <= 0.695 && cz >= -0.798 && cz <= 0.498) {
            return cx < 0 ? 'fl' : 'fr';
          }
          return 'static';
        });
        for (const [slotKey, pGeo] of parts.entries()) {
          splitGeometries.push(pGeo);
          const isDoor = slotKey === 'fl' || slotKey === 'fr';
          const sub = new THREE.Mesh(pGeo, isDoor ? doorMat : mainMat);
          sub.castShadow = true;
          sub.receiveShadow = true;
          sub.position.copy(obj.position);
          sub.rotation.copy(obj.rotation);
          sub.scale.copy(obj.scale);
          sub.name = isDoor ? `${name}_door_${slotKey}` : `${name}_static`;
          obj.parent.add(sub);
          if (slotKey === 'fl' || slotKey === 'fr') {
            doorMeshes[slotKey].push(sub);
            doorSkinMeshes[slotKey].push(sub);
          }
        }
        obj.visible = false;
        continue;
      }

      // Audi RS6 C5 (2003): cleanly slice welded 4 sedan doors along factory seams + fit recessed twin Bi-Xenon halos!
      if (car.id === 'rs6-c5' && /lod0_body_body__/i.test(name) && obj.parent && !Array.isArray(obj.material)) {
        const mainMat = upgradeMaterial(name, obj.material, false);
        const doorMat = upgradeMaterial(name, obj.material, true);
        const parts = partitionGeometryByTriangleCentroid(obj.geometry, (cx, cy, cz) => {
          if (Math.abs(cx) >= 0.74 && cy >= 0.12 && cy <= 0.77) {
            if (cz >= -0.84 && cz <= 0.19) return cx < 0 ? 'fl' : 'fr';
            if (cz > 0.19 && cz <= 1.07) return cx < 0 ? 'rl' : 'rr';
          }
          return 'static';
        });
        for (const [slotKey, pGeo] of parts.entries()) {
          splitGeometries.push(pGeo);
          const isDoor = slotKey === 'fl' || slotKey === 'fr' || slotKey === 'rl' || slotKey === 'rr';
          const sub = new THREE.Mesh(pGeo, isDoor ? doorMat : mainMat);
          sub.castShadow = true;
          sub.receiveShadow = true;
          sub.position.copy(obj.position);
          sub.rotation.copy(obj.rotation);
          sub.scale.copy(obj.scale);
          sub.name = isDoor ? `${name}_door_${slotKey}` : `${name}_static`;
          obj.parent.add(sub);
          if (isDoor) {
            doorMeshes[slotKey].push(sub);
            doorSkinMeshes[slotKey].push(sub);
          }
        }
        obj.visible = false;
        continue;
      }
      if (car.id === 'rs6-c5' && /lod0_glass(L|R)HL_glass__glass_0/i.test(name) && !Array.isArray(obj.material)) {
        const isLeft = /glassLHL/i.test(name);
        const sideSign = isLeft ? -1 : 1;
        const outerGeo = new THREE.TorusGeometry(0.039, 0.0042, 12, 40);
        const innerGeo = new THREE.TorusGeometry(0.034, 0.0038, 12, 40);
        splitGeometries.push(outerGeo, innerGeo);

        const specs: { geo: THREE.BufferGeometry; pos: [number, number, number]; tag: string }[] = [
          { geo: outerGeo, pos: [sideSign * 0.618, 0.466, -2.115], tag: 'O' },
          { geo: innerGeo, pos: [sideSign * 0.492, 0.462, -2.178], tag: 'I' },
        ];
        for (const sp of specs) {
          const ring = new THREE.Mesh(sp.geo, opticMaterials.angelRing);
          ring.position.set(sp.pos[0], sp.pos[1], sp.pos[2]);
          ring.rotation.y = sideSign * -0.24;
          ring.castShadow = false;
          ring.name = `rs6c5_halo_${isLeft ? 'L' : 'R'}_${sp.tag}`;
          obj.add(ring);
          angelPartsCount++;
        }
        const lensMat = upgradeMaterial(name, obj.material, false);
        if (lensMat instanceof THREE.MeshStandardMaterial) {
          lensMat.transparent = true;
          lensMat.opacity = 0.16;
          lensMat.roughness = 0.04;
          lensMat.depthWrite = false;
        }
        obj.material = lensMat;
        continue;
      }

      // Audi RS6 C6 (2009): iconic 10-LED lower headlight DRL signature strip + projector halo inside glassLHL/glassRHL!
      if (car.id === 'rs6-c6' && /lod0_glass(L|R)HL_glass__glass_0/i.test(name) && !Array.isArray(obj.material)) {
        const isLeft = /glassLHL/i.test(name);
        const sideSign = isLeft ? -1 : 1;
        const ledGeo = new THREE.BoxGeometry(0.024, 0.015, 0.014);
        const haloGeo = new THREE.TorusGeometry(0.038, 0.0042, 12, 40);
        splitGeometries.push(ledGeo, haloGeo);

        // 10 crisp Audi RS6 C6 lower horizontal DRL LEDs positioned cleanly in front of inner reflector bezel
        for (let i = 0; i < 10; i++) {
          const t = i / 9;
          const x = sideSign * THREE.MathUtils.lerp(0.47, 0.778, t);
          const y = THREE.MathUtils.lerp(0.427, 0.44, t);
          const z = THREE.MathUtils.lerp(-2.295, -2.005, t);
          const led = new THREE.Mesh(ledGeo, opticMaterials.angelRing);
          led.position.set(x, y, z);
          led.rotation.y = sideSign * -0.45;
          led.castShadow = false;
          led.name = `rs6c6_drl_${isLeft ? 'L' : 'R'}_${i}`;
          obj.add(led);
        }
        const halo = new THREE.Mesh(haloGeo, opticMaterials.angelRing);
        halo.position.set(sideSign * 0.645, 0.486, -2.105);
        halo.rotation.y = sideSign * -0.26;
        halo.castShadow = false;
        halo.name = `rs6c6_halo_${isLeft ? 'L' : 'R'}`;
        obj.add(halo);
        angelPartsCount += 4;

        const lensMat = upgradeMaterial(name, obj.material, false);
        if (lensMat instanceof THREE.MeshStandardMaterial) {
          lensMat.transparent = true;
          lensMat.opacity = 0.16;
          lensMat.roughness = 0.04;
          lensMat.depthWrite = false;
        }
        obj.material = lensMat;
        continue;
      }

      // Split CAD BMW headlight/taillight/fender optics and MERGE by optic role
      if (isSplittableOpticMesh(car.id, name) && obj.parent && !Array.isArray(obj.material)) {
        const components = splitGeometryByComponents(obj.geometry);
        if (components.length > 0) {
          const parent = obj.parent;
          const origMat = obj.material;
          const buckets = new Map<OpticPartKind, THREE.BufferGeometry[]>();
          let replacedAny = false;

          for (const comp of components) {
            const kind = classifyBmwOpticComponent(
              car.id,
              name,
              comp.min,
              comp.max,
              comp.size,
              comp.center,
            );
            if (kind === 'angel_ring') {
              angelPartsCount++;
              replacedAny = true;
            } else if (kind === 'eyebrow') {
              replacedAny = true;
            } else if (kind === 'signal_left' || kind === 'signal_right') {
              signalPartsCount++;
              replacedAny = true;
            }

            let list = buckets.get(kind);
            if (!list) {
              list = [];
              buckets.set(kind, list);
            }
            list.push(comp.geometry);
          }

          if (replacedAny) {
            for (const [kind, geoList] of buckets.entries()) {
              const merged = mergeSplitGeometries(geoList);
              if (geoList.length > 1) {
                for (const g of geoList) g.dispose();
              }
              if (!merged) continue;
              splitGeometries.push(merged);

              let mat: THREE.Material = origMat;
              if (kind === 'angel_ring') mat = opticMaterials.angelRing;
              else if (kind === 'eyebrow') mat = opticMaterials.eyebrow;
              else if (kind === 'signal_left') mat = opticMaterials.leftSignal;
              else if (kind === 'signal_right') mat = opticMaterials.rightSignal;

              const subMesh = new THREE.Mesh(merged, mat);
              subMesh.position.copy(obj.position);
              subMesh.rotation.copy(obj.rotation);
              subMesh.scale.copy(obj.scale);
              subMesh.castShadow = false;
              subMesh.receiveShadow = false;
              subMesh.name = `${name}_${kind}`;
              parent.add(subMesh);
              if (FL_ATTACH_RE.test(name)) doorMeshes.fl.push(subMesh);
              else if (FR_ATTACH_RE.test(name)) doorMeshes.fr.push(subMesh);
            }

            obj.visible = false;
            continue;
          } else {
            for (const comp of components) comp.geometry.dispose();
          }
        }
      }

      // Split REAL CAD DOORS (2 Coupe doors or 4 Sedan doors) and MERGE by slot ('static', 'fl', 'fr', 'rl', 'rr')
      if (isSplittableDoorMesh(car.id, name) && obj.parent && !Array.isArray(obj.material)) {
        const components = splitGeometryByComponents(obj.geometry);
        if (components.length > 1) {
          const parent = obj.parent;
          const isBodySkin = /(lod0_body_(body|body_2)__|chassischassis_carpaint_m3:?phong5SG1)/i.test(
            name,
          );
          const buckets = new Map<'static' | Exclude<DoorSlot, null>, THREE.BufferGeometry[]>();
          let extractedAnyDoor = false;

          for (const comp of components) {
            const slot = classifyBmwDoorComponent(car.id, name, comp.min, comp.max, comp.center);
            const bucketKey = slot ?? 'static';
            if (slot) extractedAnyDoor = true;

            let list = buckets.get(bucketKey);
            if (!list) {
              list = [];
              buckets.set(bucketKey, list);
            }
            list.push(comp.geometry);
          }

          if (extractedAnyDoor) {
            const sharedMainMat = upgradeMaterial(name, obj.material, false);
            const sharedDoorMat = upgradeMaterial(name, obj.material, true);

            for (const [bucketKey, geoList] of buckets.entries()) {
              const merged = mergeSplitGeometries(geoList);
              if (geoList.length > 1) {
                for (const g of geoList) g.dispose();
              }
              if (!merged) continue;
              splitGeometries.push(merged);

              const isDoorSlot = bucketKey !== 'static';
              const subMesh = new THREE.Mesh(
                merged,
                isDoorSlot ? sharedDoorMat : sharedMainMat,
              );
              subMesh.castShadow = isBodySkin;
              subMesh.receiveShadow = isBodySkin;
              subMesh.position.copy(obj.position);
              subMesh.rotation.copy(obj.rotation);
              subMesh.scale.copy(obj.scale);
              subMesh.name = isDoorSlot ? `${name}_door_${bucketKey}` : `${name}_static`;
              parent.add(subMesh);

              if (isDoorSlot) {
                doorMeshes[bucketKey].push(subMesh);
                if (isBodySkin) {
                  doorSkinMeshes[bucketKey].push(subMesh);
                }
              }
            }

            obj.visible = false;
            continue;
          } else {
            for (const comp of components) comp.geometry.dispose();
          }
        }
      }

      // Upgrade remaining mesh materials (double-side trunk/hood frames so lifted undersides are solid!)
      const isTrunkOrHood = HOOD_NODE_RE.test(name) || TRUNK_NODE_RE.test(name);
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const nextMats = mats.map((m) => upgradeMaterial(name, m, isTrunkOrHood));
      obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0];

      // Multi-Brand Universal DRL / Signals / Taillights / Glass / 4-Corner Soup Wheels for F90, 997, F87, Mercedes, Audi, Porsche & JDM
      const isMmFamily =
        (car.id === 'f90-m5' && /2018_bmw_m5_f90/i.test(fileName)) ||
        car.id === 'porsche-997' ||
        car.id === 'f87-m2';
      if (isMmFamily) {
        // Hide blurry flat brown hood-bay blocker plate so 3D engine bay shines cleanly!
        if (/LOD_A_CHASSIS_mm_misc/i.test(ancestorPath) && car.id !== 'porsche-997') {
          obj.visible = false;
          continue;
        }
        if (car.id === 'porsche-997' && /LOD_A_CHASSIS_mm_lights/i.test(ancestorPath)) {
          // Keep 997 headlight glass crystal-clear dark smoked lens & sample bounds for crisp Porsche PDLS projector optics!
          const posAttr = obj.geometry.getAttribute('position');
          if (posAttr) {
            obj.updateMatrixWorld(true);
            for (let vi = 0; vi < posAttr.count; vi += Math.max(1, Math.floor(posAttr.count / 120))) {
              tmpVert.fromBufferAttribute(posAttr, vi).applyMatrix4(obj.matrixWorld);
              if (tmpVert.z > car.lengthMeters * 0.25 && tmpVert.x > 0.35 && tmpVert.y > 0.56) {
                frontLeftLampBox.expandByPoint(tmpVert);
              }
            }
          }
          const clearLens = new THREE.MeshStandardMaterial({
            color: '#1b222e',
            transparent: true,
            opacity: 0.24,
            roughness: 0.06,
            metalness: 0.22,
            depthWrite: false,
          });
          clonedMaterials.add(clearLens);
          obj.material = clearLens;
          obj.castShadow = false;
          continue;
        }
        if (car.id === 'porsche-997' && /LOD_A_BODY_mm_lights/i.test(ancestorPath) && obj.parent) {
          // Split front smoked headlamp base vs rear glowing taillights on 997
          obj.updateMatrixWorld(true);
          const parts = partitionGeometryByTriangleCentroid(obj.geometry, (cx, cy, cz) => {
            tmpVert.set(cx, cy, cz).applyMatrix4(obj.matrixWorld);
            return tmpVert.z >= 0 ? 'front' : 'rear';
          });
          const darkFront = new THREE.MeshStandardMaterial({ color: '#141922', roughness: 0.25, metalness: 0.55 });
          const tailMat = new THREE.MeshStandardMaterial({
            color: '#6b0a10',
            emissive: '#ff1224',
            emissiveIntensity: 2.0,
            roughness: 0.2,
            toneMapped: false,
          });
          clonedMaterials.add(darkFront);
          clonedMaterials.add(tailMat);
          tailMats.push(tailMat);
          for (const [k, sGeo] of parts.entries()) {
            splitGeometries.push(sGeo);
            const sub = new THREE.Mesh(sGeo, k === 'front' ? darkFront : tailMat);
            sub.position.copy(obj.position);
            sub.rotation.copy(obj.rotation);
            sub.scale.copy(obj.scale);
            sub.castShadow = false;
            sub.name = `${name}_997_${k}`;
            obj.parent.add(sub);
          }
          obj.visible = false;
          continue;
        }
        if (/LOD_A_HEADLIGHT_LENS_(LEFT|RIGHT)_mm_lights/i.test(ancestorPath)) {
          obj.material = opticMaterials.angelRing;
          obj.castShadow = false;
          angelPartsCount += 2;
          continue;
        }
        if (/LOD_A_MIRROR_(LEFT|RIGHT)_mm_lights/i.test(ancestorPath)) {
          const isLeft = /_LEFT_/i.test(ancestorPath);
          obj.material = isLeft ? opticMaterials.leftSignal : opticMaterials.rightSignal;
          obj.castShadow = false;
          signalPartsCount++;
          doorMeshes[isLeft ? 'fl' : 'fr'].push(obj);
          continue;
        }
        if (/LOD_A_(BOOT|REARBUMPER|BRAKES|TAILLIGHT_LENS).*_mm_lights/i.test(ancestorPath) && !Array.isArray(obj.material)) {
          const tm = new THREE.MeshStandardMaterial({
            color: '#6e0810',
            emissive: '#ff1224',
            emissiveIntensity: 2.4,
            roughness: 0.18,
            metalness: 0.12,
            toneMapped: false,
          });
          clonedMaterials.add(tm);
          tailMats.push(tm);
          obj.material = tm;
          if (/LOD_A_(BOOT|BRAKES_BOOT)/i.test(ancestorPath)) trunkMeshes.push(obj);
          continue;
        }
      }

      // BMW M8 Competition Coupe (F92): real BMW Laserlight running lights, L/R turn signals & OLED taillights!
      if (car.id === 'f92-m8') {
        if (/m8f92_headlight_(L|R)/i.test(ancestorPath) && /m8f92_runninglight/i.test(origMatName)) {
          obj.material = opticMaterials.angelRing;
          obj.castShadow = false;
          angelPartsCount += 2;
          continue;
        }
        if (/m8f92_signal_L/i.test(origMatName)) {
          obj.material = opticMaterials.leftSignal;
          obj.castShadow = false;
          signalPartsCount++;
          if (/m8f92_mirror_L/i.test(ancestorPath)) doorMeshes.fl.push(obj);
          else if (/m8f92_trunk/i.test(ancestorPath)) trunkMeshes.push(obj);
          continue;
        }
        if (/m8f92_signal_R/i.test(origMatName)) {
          obj.material = opticMaterials.rightSignal;
          obj.castShadow = false;
          signalPartsCount++;
          if (/m8f92_mirror_R/i.test(ancestorPath)) doorMeshes.fr.push(obj);
          else if (/m8f92_trunk/i.test(ancestorPath)) trunkMeshes.push(obj);
          continue;
        }
        if (/m8f92_(taillight|trunklight)/i.test(ancestorPath) && /m8f92_runninglight/i.test(origMatName)) {
          const tm = new THREE.MeshStandardMaterial({
            color: '#6a0a10',
            emissive: '#ff1224',
            emissiveIntensity: 2.0,
            roughness: 0.2,
            toneMapped: false,
          });
          clonedMaterials.add(tm);
          tailMats.push(tm);
          obj.material = tm;
          if (/m8f92_trunk/i.test(ancestorPath)) trunkMeshes.push(obj);
          continue;
        }
      }

      // Nissan Skyline R34 GT-R (generic Material.001..015 slots): exact paint, clear headlights, textured intercooler/grille, quad round taillights, tinted cabin glass!
      if (car.id === 'gtr-r34' && !Array.isArray(obj.material)) {
        if (/^Material\.001$/i.test(origMatName)) {
          const physMat = new THREE.MeshPhysicalMaterial({
            color: '#144ec4',
            metalness: 0.85,
            roughness: 0.16,
            clearcoat: 1.0,
            clearcoatRoughness: 0.05,
            envMapIntensity: 1.45,
          });
          clonedMaterials.add(physMat);
          paintMats.push(physMat);
          obj.material = physMat;
          continue;
        }
        if (/^Material$/i.test(origMatName)) {
          // Material (Object_3) is the crystal-clear front headlight outer lens — sample bounds for signature R34 twin halos!
          const posAttr = obj.geometry.getAttribute('position');
          if (posAttr) {
            obj.updateMatrixWorld(true);
            for (let vi = 0; vi < posAttr.count; vi += Math.max(1, Math.floor(posAttr.count / 120))) {
              tmpVert.fromBufferAttribute(posAttr, vi).applyMatrix4(obj.matrixWorld);
              if (tmpVert.z > car.lengthMeters * 0.25 && tmpVert.x > 0.35 && tmpVert.y > 0.45 && tmpVert.y < 1.05) {
                frontLeftLampBox.expandByPoint(tmpVert);
              }
            }
          }
          const lensMat = new THREE.MeshStandardMaterial({
            color: '#dce8f6',
            transparent: true,
            opacity: 0.24,
            roughness: 0.05,
            metalness: 0.22,
            depthWrite: false,
            side: THREE.DoubleSide,
          });
          clonedMaterials.add(lensMat);
          obj.material = lensMat;
          obj.castShadow = false;
          continue;
        }
        if (/^Material\.008$/i.test(origMatName)) {
          // Material.008 (Object_5) is the front bumper honeycomb grille & intercooler texture!
          const grilleMat =
            obj.material instanceof THREE.MeshStandardMaterial
              ? obj.material.clone()
              : new THREE.MeshStandardMaterial({ color: '#9aa4b2' });
          grilleMat.roughness = 0.42;
          grilleMat.metalness = 0.52;
          grilleMat.alphaTest = 0.45;
          grilleMat.side = THREE.DoubleSide;
          clonedMaterials.add(grilleMat);
          obj.material = grilleMat;
          continue;
        }
        if (/^Material\.009$/i.test(origMatName)) {
          // Material.009 (Object_4) is the iconic quad round Skyline R34 stove-burner rear taillights!
          const tm =
            obj.material instanceof THREE.MeshStandardMaterial
              ? obj.material.clone()
              : new THREE.MeshStandardMaterial({ color: '#6b0a10' });
          tm.emissive.set('#ff1224');
          if (tm.map) tm.emissiveMap = tm.map;
          tm.emissiveIntensity = 2.6;
          tm.roughness = 0.16;
          tm.side = THREE.FrontSide;
          tm.toneMapped = false;
          clonedMaterials.add(tm);
          tailMats.push(tm);
          obj.material = tm;
          obj.castShadow = false;
          continue;
        }
        if (/^Material\.015$/i.test(origMatName)) {
          // Material.015 (Object_16) is the metallic crimson GT-R front & rear emblem badge
          const badgeMat = new THREE.MeshStandardMaterial({
            color: '#c8101c',
            metalness: 0.85,
            roughness: 0.18,
          });
          clonedMaterials.add(badgeMat);
          obj.material = badgeMat;
          continue;
        }
        if (/^Material\.006$/i.test(origMatName)) {
          const gm = new THREE.MeshStandardMaterial({
            color: '#0e1520',
            transparent: true,
            opacity: 0.36,
            roughness: 0.06,
            metalness: 0.22,
            depthWrite: false,
            side: THREE.DoubleSide,
          });
          clonedMaterials.add(gm);
          glassMats.push(gm);
          obj.material = gm;
          obj.castShadow = false;
          continue;
        }
      }

      // Stock 1998 Toyota Supra RZ (JZA80): crystal headlamp covers, bumper amber turn signals, & glowing crimson quad taillights!
      if (car.id === 'supra-mk4' && !Array.isArray(obj.material)) {
        if (/stiv_r34_headlightglass_L/i.test(ancestorPath)) {
          const clearLens = new THREE.MeshStandardMaterial({
            color: '#dce8f5',
            transparent: true,
            opacity: 0.14,
            roughness: 0.04,
            metalness: 0.12,
            depthWrite: false,
          });
          clonedMaterials.add(clearLens);
          obj.material = clearLens;
          obj.castShadow = false;
          continue;
        }
        if (/stiv_r34_headlightframe_L/i.test(ancestorPath) && /Toyota_Supra_Light_2/i.test(origMatName)) {
          const posAttr = obj.geometry.getAttribute('position');
          if (posAttr) {
            obj.updateMatrixWorld(true);
            for (let vi = 0; vi < posAttr.count; vi += Math.max(1, Math.floor(posAttr.count / 160))) {
              tmpVert.fromBufferAttribute(posAttr, vi).applyMatrix4(obj.matrixWorld);
              if (tmpVert.z > car.lengthMeters * 0.25 && tmpVert.x > 0.35 && tmpVert.y > 0.45) {
                frontLeftLampBox.expandByPoint(tmpVert);
              }
            }
          }
          const refMat = upgradeMaterial(name, obj.material, false);
          if (refMat instanceof THREE.MeshStandardMaterial) {
            refMat.toneMapped = false;
            xenonMats.push(refMat);
          }
          obj.material = refMat;
          obj.castShadow = false;
          continue;
        }
        if (/stiv_r34_airdam/i.test(ancestorPath) && /Toyota_Supra_Light_2/i.test(origMatName) && obj.parent) {
          obj.updateMatrixWorld(true);
          const parts = partitionGeometryByTriangleCentroid(obj.geometry, (cx, cy, cz) => {
            tmpVert.set(cx, cy, cz).applyMatrix4(obj.matrixWorld);
            return tmpVert.x >= 0 ? 'signal_left' : 'signal_right';
          });
          for (const [sideKey, sGeo] of parts.entries()) {
            splitGeometries.push(sGeo);
            const sub = new THREE.Mesh(
              sGeo,
              sideKey === 'signal_left' ? opticMaterials.leftSignal : opticMaterials.rightSignal,
            );
            sub.position.copy(obj.position);
            sub.rotation.copy(obj.rotation);
            sub.scale.copy(obj.scale);
            sub.castShadow = false;
            sub.name = `${name}_supra_${sideKey}`;
            obj.parent.add(sub);
            signalPartsCount++;
          }
          obj.visible = false;
          continue;
        }
        if (
          /(stiv_r34_taillightframe_R|stiv_r34_tailgate|stiv_r34_body_4w)/i.test(ancestorPath) &&
          /Toyota_Supra_Light_2/i.test(origMatName)
        ) {
          const tm = new THREE.MeshStandardMaterial({
            color: '#6b0810',
            emissive: '#ff1224',
            emissiveIntensity: 2.6,
            roughness: 0.16,
            toneMapped: false,
          });
          clonedMaterials.add(tm);
          tailMats.push(tm);
          obj.material = tm;
          obj.castShadow = false;
          if (/stiv_r34_tailgate/i.test(ancestorPath)) trunkMeshes.push(obj);
          continue;
        }
      }

      // Tofaş Doğan SLX 1.6 i.e. (1998): factory clearcoat paint, diamond-cut SLX rims, crystal rectangular headlamps + corner signals, crimson taillights, satin bumpers, & 4 independent wheels!
      if (car.id === 'tofas-sahin' && !Array.isArray(obj.material)) {
        // Match headlights (faric) & rear brake lamps (stopcam/stopfar) by BOTH node name & mat name BEFORE dedup'd trim/alpha filters!
        if ((/(^|_)faric/i.test(name) || /^faric$/i.test(origMatName)) && obj.parent) {
          obj.updateMatrixWorld(true);
          const parts = partitionGeometryByTriangleCentroid(obj.geometry, (cx, cy, cz) => {
            tmpVert.set(cx, cy, cz).applyMatrix4(obj.matrixWorld);
            if (Math.abs(tmpVert.x) >= 0.56) return tmpVert.x >= 0 ? 'signal_left' : 'signal_right';
            return 'drl';
          });
          for (const [k, pGeo] of parts.entries()) {
            splitGeometries.push(pGeo);
            const mat =
              k === 'signal_left'
                ? opticMaterials.leftSignal
                : k === 'signal_right'
                  ? opticMaterials.rightSignal
                  : opticMaterials.angelRing;
            const sub = new THREE.Mesh(pGeo, mat);
            sub.position.copy(obj.position);
            sub.rotation.copy(obj.rotation);
            sub.scale.copy(obj.scale);
            sub.castShadow = false;
            sub.name = `${name}_tofas_${k}`;
            obj.parent.add(sub);
            if (k === 'drl') angelPartsCount += 2;
            else signalPartsCount++;
          }
          obj.visible = false;
          continue;
        }
        if (/(stopcam|stopfar)/i.test(name) || /^(stopcam|stopfar)$/i.test(origMatName)) {
          const tm = new THREE.MeshStandardMaterial({
            color: '#6e0a12',
            emissive: '#ff1224',
            emissiveIntensity: 2.3,
            roughness: 0.15,
            metalness: 0.12,
            toneMapped: false,
          });
          clonedMaterials.add(tm);
          tailMats.push(tm);
          obj.material = tm;
          obj.castShadow = false;
          continue;
        }
        if (
          /^(plaka|imzam|XR_FARALPHA_M_a)$/i.test(origMatName) ||
          /RIM_BLUR_|Jant_Blur_|onplaka|arkplaka/i.test(ancestorPath)
        ) {
          obj.visible = false;
          continue;
        }
        if (/Jant_Logo_Plastik_/i.test(ancestorPath)) {
          const capMat = new THREE.MeshStandardMaterial({ color: '#1b1f27', roughness: 0.44, metalness: 0.22 });
          clonedMaterials.add(capMat);
          obj.material = capMat;
          unsprungMeshes.push(obj);
          continue;
        }
        if (/Jant_(RF|LF|LR|RR)|Jant_Logo_(RF|LF|LR|RR)/i.test(ancestorPath)) {
          const rimMat = new THREE.MeshStandardMaterial({
            color: '#ccd3de',
            metalness: 0.88,
            roughness: 0.19,
          });
          clonedMaterials.add(rimMat);
          wheelMats.push(rimMat);
          obj.material = rimMat;
          unsprungMeshes.push(obj);
          continue;
        }
        if (/Disk_(RF|LF|LR|RR)/i.test(ancestorPath)) {
          const discMat = new THREE.MeshStandardMaterial({
            color: '#707988',
            metalness: 0.84,
            roughness: 0.32,
          });
          clonedMaterials.add(discMat);
          obj.material = discMat;
          unsprungMeshes.push(obj);
          continue;
        }
        if (/Teker_(RF|LF|LR|RR)/i.test(ancestorPath) || /^Lastik$/i.test(origMatName)) {
          const tireMat = new THREE.MeshStandardMaterial({
            color: '#14171c',
            roughness: 0.88,
            metalness: 0.04,
          });
          clonedMaterials.add(tireMat);
          obj.material = tireMat;
          unsprungMeshes.push(obj);
          continue;
        }
        if (/^farcamlar$/i.test(origMatName)) {
          const clearLens = new THREE.MeshStandardMaterial({
            color: '#dce8f5',
            transparent: true,
            opacity: 0.16,
            roughness: 0.04,
            metalness: 0.12,
            depthWrite: false,
          });
          clonedMaterials.add(clearLens);
          obj.material = clearLens;
          obj.castShadow = false;
          continue;
        }
        if (/^(XR_ONLOGO_0_a|XR_ARKLOGO_0_a|XR_EGZOZUC_0_a|XR_C_0_a|beyazkro|Mirror|MRROR_PLACEMENT)$/i.test(origMatName)) {
          const chromeMat = new THREE.MeshStandardMaterial({
            color: '#dde5f0',
            metalness: 0.94,
            roughness: 0.12,
          });
          clonedMaterials.add(chromeMat);
          obj.material = chromeMat;
          continue;
        }
        if (/^(slxgri__spec|slxkumas__spec|kapidseme|tavand)$/i.test(origMatName)) {
          const velourMat = new THREE.MeshStandardMaterial({
            color: '#484f5b',
            roughness: 0.92,
            metalness: 0.02,
          });
          clonedMaterials.add(velourMat);
          obj.material = velourMat;
          continue;
        }
        if (/^Interior_Dials_diff$/i.test(origMatName)) {
          const dialMat = new THREE.MeshStandardMaterial({
            color: '#1b2820',
            emissive: '#76e88a',
            emissiveIntensity: 1.4,
            roughness: 0.35,
            toneMapped: false,
          });
          clonedMaterials.add(dialMat);
          gaugeMats.push(dialMat);
          obj.material = dialMat;
          continue;
        }
        if (
          /^(XR_SIYAH_0_a|XR_EGZOZKAT_0_a|XR_DENGE_0_a|aoluk1|karlik|AE_TFSPASPAS|Salon_Plastik|Salon_Alt_Taban|Leather|leather|jdm_juoda__spec|21__spec|aoluk2porno|Kart_Okuyucu|Ekran)$/i.test(
            origMatName,
          )
        ) {
          const trimMat = new THREE.MeshStandardMaterial({
            color: /^Ekran$/i.test(origMatName) ? '#142030' : '#161a20',
            roughness: /^karlik|XR_SIYAH_0_a$/i.test(origMatName) ? 0.52 : 0.68,
            metalness: 0.1,
          });
          clonedMaterials.add(trimMat);
          obj.material = trimMat;
          continue;
        }
      }

      // Volkswagen Transporter T5.1 (2012): clearcoat body paint, chrome VW badge, tinted van glass, textured glowing taillights, halogen DRLs/signals, & 4-corner split wheels!
      if (car.id === 'vw-t5' && !Array.isArray(obj.material)) {
        if (/^Object_(27|32)$/i.test(name)) {
          const physMat = new THREE.MeshPhysicalMaterial({
            color: '#f1f4f8',
            metalness: 0.72,
            roughness: 0.18,
            clearcoat: 1.0,
            clearcoatRoughness: 0.06,
            envMapIntensity: 1.4,
          });
          clonedMaterials.add(physMat);
          paintMats.push(physMat);
          obj.material = physMat;
          continue;
        }
        if (/^Object_4$/i.test(name)) {
          const chromeBadge = new THREE.MeshStandardMaterial({
            color: '#e8eef6',
            metalness: 0.96,
            roughness: 0.1,
          });
          clonedMaterials.add(chromeBadge);
          obj.material = chromeBadge;
          continue;
        }
        if (/^Object_(5|28|33)$/i.test(name)) {
          const grilleMat = new THREE.MeshStandardMaterial({
            color: '#141820',
            roughness: 0.46,
            metalness: 0.16,
          });
          clonedMaterials.add(grilleMat);
          obj.material = grilleMat;
          continue;
        }
        if (/^Object_19$/i.test(name)) {
          const glassMat = new THREE.MeshStandardMaterial({
            color: '#0e1622',
            transparent: true,
            opacity: 0.38,
            roughness: 0.05,
            metalness: 0.24,
            depthWrite: false,
            side: THREE.DoubleSide,
          });
          clonedMaterials.add(glassMat);
          glassMats.push(glassMat);
          obj.material = glassMat;
          obj.castShadow = false;
          continue;
        }
        if (/^Object_30$/i.test(name)) {
          const mirrorMat = new THREE.MeshStandardMaterial({
            color: '#dce6f2',
            metalness: 0.95,
            roughness: 0.06,
          });
          clonedMaterials.add(mirrorMat);
          obj.material = mirrorMat;
          continue;
        }
        if (/^Object_23$/i.test(name) && obj.parent) {
          obj.updateMatrixWorld(true);
          const parts = partitionGeometryByTriangleCentroid(obj.geometry, (cx, cy, cz) => {
            tmpVert.set(cx, cy, cz).applyMatrix4(obj.matrixWorld);
            if (Math.abs(tmpVert.x) >= 0.72 && tmpVert.y >= 0.74) {
              return tmpVert.x >= 0 ? 'signal_left' : 'signal_right';
            }
            return 'drl';
          });
          for (const [k, pGeo] of parts.entries()) {
            splitGeometries.push(pGeo);
            const mat =
              k === 'signal_left'
                ? opticMaterials.leftSignal
                : k === 'signal_right'
                  ? opticMaterials.rightSignal
                  : opticMaterials.angelRing;
            const sub = new THREE.Mesh(pGeo, mat);
            sub.position.copy(obj.position);
            sub.rotation.copy(obj.rotation);
            sub.scale.copy(obj.scale);
            sub.castShadow = false;
            sub.name = `${name}_vwt5_${k}`;
            obj.parent.add(sub);
            if (k === 'drl') angelPartsCount += 2;
            else signalPartsCount++;
          }
          obj.visible = false;
          continue;
        }
        if (/^Object_21$/i.test(name) && obj.material instanceof THREE.MeshStandardMaterial) {
          const tm = obj.material.clone();
          tm.emissive.set('#ff1c28');
          if (tm.map) tm.emissiveMap = tm.map;
          tm.emissiveIntensity = 1.6;
          tm.roughness = 0.16;
          tm.toneMapped = false;
          clonedMaterials.add(tm);
          tailMats.push(tm);
          obj.material = tm;
          obj.castShadow = false;
          continue;
        }
        if (/^Object_35$/i.test(name)) {
          const wheelTexMat =
            obj.material instanceof THREE.MeshStandardMaterial
              ? obj.material.clone()
              : new THREE.MeshStandardMaterial({ color: '#1b1f26' });
          wheelTexMat.roughness = 0.68;
          wheelTexMat.metalness = 0.16;
          clonedMaterials.add(wheelTexMat);
          wheelMats.push(wheelTexMat);
          obj.material = wheelTexMat;
          unsprungMeshes.push(obj);
          continue;
        }
        if (/^Object_(7|9|11|13|15|17)$/i.test(name)) {
          const cabinMat = new THREE.MeshStandardMaterial({
            color: /^Object_13$/i.test(name) ? '#151920' : '#262d38',
            roughness: 0.78,
            metalness: 0.08,
          });
          clonedMaterials.add(cabinMat);
          obj.material = cabinMat;
          continue;
        }
      }

      // Porsche 991.2 GT3 RS: zero out blown-out white interior emissive on 991_2phong9SG1
      if (car.id === 'porsche-991' && /^991_2phong9SG1$/i.test(origMatName) && obj.material instanceof THREE.MeshStandardMaterial) {
        obj.material.emissive.set('#000000');
        obj.material.emissiveIntensity = 0;
      }

      // Measure front-left headlight bounds on CSR2 / NFS / Supra / RX-7 / W204 models so signature 3D DRLs snap pixel-exact!
      // Filter out low bumper fog/turn lights (yMin) so they never drag the DRL downward/forward!
      if (
        needsSignatureFrontOptics(car.id) &&
        /(LightA_Material|LightD|tMAT_Light1|c63MAT_Lights1|M_LightBucket|M_LBucket|HeadLightL|headlightL)/i.test(
          `${ancestorPath}/${origMatName}`,
        )
      ) {
        const posAttr = obj.geometry.getAttribute('position');
        if (posAttr) {
          obj.updateMatrixWorld(true);
          const yMin = car.id.startsWith('porsche-') ? 0.58 : car.id === 'rx7-fd' ? 0.34 : 0.49;
          const yMax = car.id === 'rx7-fd' ? 0.52 : 1.25;
          const stride = Math.max(1, Math.floor(posAttr.count / 280));
          for (let vi = 0; vi < posAttr.count; vi += stride) {
            tmpVert.fromBufferAttribute(posAttr, vi).applyMatrix4(obj.matrixWorld);
            if (tmpVert.z > car.lengthMeters * 0.26 && tmpVert.x > 0.35 && tmpVert.y > yMin && tmpVert.y < yMax) {
              frontLeftLampBox.expandByPoint(tmpVert);
            }
          }
        }
      }

      // Wire dedicated amber turn-signal glass (orange_glass / POrange_glass / GlassAmber / M_LightGlassNormal_Orange) by world X!
      if (
        /(^|[^a-z])(orange_glass|POrange_glass|GlassAmber|M_LightGlassNormal_Orange)/i.test(origMatName) &&
        obj.parent
      ) {
        obj.updateMatrixWorld(true);
        const parts = partitionGeometryByTriangleCentroid(obj.geometry, (cx, cy, cz) => {
          tmpVert.set(cx, cy, cz).applyMatrix4(obj.matrixWorld);
          return tmpVert.x >= 0 ? 'signal_left' : 'signal_right';
        });
        for (const [sideKey, sGeo] of parts.entries()) {
          splitGeometries.push(sGeo);
          const sub = new THREE.Mesh(
            sGeo,
            sideKey === 'signal_left' ? opticMaterials.leftSignal : opticMaterials.rightSignal,
          );
          sub.position.copy(obj.position);
          sub.rotation.copy(obj.rotation);
          sub.scale.copy(obj.scale);
          sub.castShadow = false;
          sub.name = `${name}_${sideKey}`;
          obj.parent.add(sub);
          signalPartsCount++;
        }
        obj.visible = false;
        continue;
      }

      // W124 500E: separate front Bosch headlights (DRL/Angel), red rear taillights, & 4 real corner turn signals!
      if (car.id === 'w124-500e') {
        if (/EXTERIOR\/(HL|HB|FOG_F)\//i.test(ancestorPath)) {
          obj.material = opticMaterials.angelRing;
          obj.castShadow = false;
          angelPartsCount += 2;
          continue;
        }
        if (/EXTERIOR\/TURN_L(F|R)\//i.test(ancestorPath) || /EXTERIOR\/glass_l(f|r)\//i.test(ancestorPath)) {
          obj.material = opticMaterials.leftSignal;
          obj.castShadow = false;
          signalPartsCount++;
          continue;
        }
        if (/EXTERIOR\/TURN_R(F|R)\//i.test(ancestorPath) || /EXTERIOR\/glass_r(f|r)\//i.test(ancestorPath)) {
          obj.material = opticMaterials.rightSignal;
          obj.castShadow = false;
          signalPartsCount++;
          continue;
        }
        if (/EXTERIOR\/(BRAKE|BRAKE_TOP|TL|FOG_R|LIGHTS_CHROME)\//i.test(ancestorPath)) {
          const tm = new THREE.MeshStandardMaterial({
            color: '#6b0a10',
            emissive: '#ff1224',
            emissiveIntensity: 1.4,
            roughness: 0.22,
            metalness: 0.2,
            toneMapped: false,
          });
          clonedMaterials.add(tm);
          tailMats.push(tm);
          obj.material = tm;
          obj.castShadow = false;
          continue;
        }
        if (/EXTERIOR\/glass_(r1|r2|fog_r|topbrake)\//i.test(ancestorPath)) {
          const redLens = new THREE.MeshStandardMaterial({
            color: '#9e0c16',
            transparent: true,
            opacity: 0.46,
            roughness: 0.1,
            metalness: 0.12,
            depthWrite: false,
          });
          clonedMaterials.add(redLens);
          obj.material = redLens;
          obj.castShadow = false;
          continue;
        }
      }

      // W210 E55: front fender turn signals + red rear taillights (with rear turn signal band)
      if (car.id === 'w210-e55') {
        if (/SM_Fender_F_101_.*MI_Light_002/i.test(ancestorPath) && obj.parent) {
          const parts = partitionGeometryByTriangleCentroid(obj.geometry, (cx) =>
            cx >= 0 ? 'signal_left' : 'signal_right',
          );
          for (const [sideKey, sGeo] of parts.entries()) {
            splitGeometries.push(sGeo);
            const sub = new THREE.Mesh(
              sGeo,
              sideKey === 'signal_left' ? opticMaterials.leftSignal : opticMaterials.rightSignal,
            );
            sub.position.copy(obj.position);
            sub.rotation.copy(obj.rotation);
            sub.scale.copy(obj.scale);
            sub.castShadow = false;
            sub.name = `${name}_${sideKey}`;
            obj.parent.add(sub);
            signalPartsCount++;
          }
          obj.visible = false;
          continue;
        }
        if (/SM_Light_B_101.*MI_Glass_Light_004/i.test(ancestorPath) && obj.parent && !Array.isArray(obj.material)) {
          const tailMat = obj.material instanceof THREE.MeshStandardMaterial ? obj.material.clone() : new THREE.MeshStandardMaterial({ color: '#6b0a10' });
          tailMat.toneMapped = false;
          clonedMaterials.add(tailMat);
          tailMats.push(tailMat);
          const parts = partitionGeometryByTriangleCentroid(obj.geometry, (cx, cy) => {
            if (cy >= 0.77 && Math.abs(cx) >= 0.54) return cx >= 0 ? 'signal_left' : 'signal_right';
            return 'tail';
          });
          for (const [k, pGeo] of parts.entries()) {
            splitGeometries.push(pGeo);
            const m = k === 'signal_left' ? opticMaterials.leftSignal : k === 'signal_right' ? opticMaterials.rightSignal : tailMat;
            const sub = new THREE.Mesh(pGeo, m);
            sub.position.copy(obj.position);
            sub.rotation.copy(obj.rotation);
            sub.scale.copy(obj.scale);
            sub.castShadow = false;
            sub.name = `${name}_${k}`;
            obj.parent.add(sub);
            if (k !== 'tail') signalPartsCount++;
          }
          obj.visible = false;
          continue;
        }
        if (/SK_Trunk_101.*MI_Glass_Light4/i.test(ancestorPath)) {
          const tm = obj.material instanceof THREE.MeshStandardMaterial ? obj.material.clone() : new THREE.MeshStandardMaterial({ color: '#6b0a10' });
          tm.toneMapped = false;
          clonedMaterials.add(tm);
          tailMats.push(tm);
          obj.material = tm;
          trunkMeshes.push(obj);
          continue;
        }
      }

      // W211 E55: glowing 4 oval headlights (Mesh3_Light_Chrome_0 ONLY, never roof!), mirror & rear signals, clear lenses & Air Ride Group10/13/16/19!
      if (car.id === 'w211-e55') {
        if (/Group(10|13|16|19)\//i.test(ancestorPath)) {
          unsprungMeshes.push(obj);
          continue;
        }
        if (/_____1\/Mesh3\//i.test(ancestorPath) && /^Light_Chrome$/i.test(origMatName)) {
          obj.material = opticMaterials.angelRing;
          obj.castShadow = false;
          angelPartsCount += 4;
          continue;
        }
        if (/Group(7|8|9)\/Mesh(8|9|10)/i.test(ancestorPath) || /^inner_glass$/i.test(origMatName)) {
          const clearLens = new THREE.MeshStandardMaterial({
            color: '#dce8f5',
            transparent: true,
            opacity: 0.16,
            roughness: 0.04,
            metalness: 0.12,
            depthWrite: false,
          });
          clonedMaterials.add(clearLens);
          obj.material = clearLens;
          obj.castShadow = false;
          continue;
        }
        if (/door_lf_ok1\/Mesh19/i.test(ancestorPath) && /^Light_Chrome$/i.test(origMatName)) {
          obj.material = opticMaterials.leftSignal;
          obj.castShadow = false;
          signalPartsCount++;
          doorMeshes.fl.push(obj);
          continue;
        }
        if (/door_rf_ok1\/Mesh23/i.test(ancestorPath) && /^Light_Chrome$/i.test(origMatName)) {
          obj.material = opticMaterials.rightSignal;
          obj.castShadow = false;
          signalPartsCount++;
          doorMeshes.fr.push(obj);
          continue;
        }
        if (/Group(3|5)\/Mesh(4|6)/i.test(ancestorPath)) {
          const isLeft = /Group5/i.test(ancestorPath);
          obj.material = isLeft ? opticMaterials.leftSignal : opticMaterials.rightSignal;
          obj.castShadow = false;
          signalPartsCount++;
          continue;
        }
        if (/(zad_fari_1_2\/Mesh30|boot_ok1\/Mesh13)/i.test(ancestorPath) && /^Light_Chrome$/i.test(origMatName)) {
          const tm = new THREE.MeshStandardMaterial({
            color: '#6b0a10',
            emissive: '#ff1224',
            emissiveIntensity: 1.4,
            roughness: 0.22,
            toneMapped: false,
          });
          clonedMaterials.add(tm);
          tailMats.push(tm);
          obj.material = tm;
          if (/boot_ok1/i.test(ancestorPath)) trunkMeshes.push(obj);
          continue;
        }
      }

      // W212 E63: crystal-clear quad headlight covers + quad projectors + AMG lower bumper LED DRLs + rear signals!
      if (car.id === 'w212-e63') {
        if (/^Material\.00[2-5]$/i.test(origMatName)) {
          const clearLens = new THREE.MeshStandardMaterial({
            color: '#dce8f5',
            transparent: true,
            opacity: 0.14,
            roughness: 0.04,
            metalness: 0.12,
            depthWrite: false,
          });
          clonedMaterials.add(clearLens);
          obj.material = clearLens;
          obj.castShadow = false;
          continue;
        }
        if (/^Material(\.0(01|15|16))?$/i.test(origMatName) && /Kar_akl1/i.test(ancestorPath)) {
          const wBox = new THREE.Box3().setFromObject(obj);
          const wC = new THREE.Vector3();
          wBox.getCenter(wC);
          obj.material = wC.x >= 0 ? opticMaterials.leftSignal : opticMaterials.rightSignal;
          obj.castShadow = false;
          signalPartsCount++;
          continue;
        }
      }

      // W214 E53: crystal-clear headlight lenses (remove dark 53% smoked tint!) + separate side-mirror turn signals (Object_56)!
      if (car.id === 'w214-e53') {
        if (/_HeadLightsGlass$/i.test(origMatName)) {
          const clearLens = new THREE.MeshStandardMaterial({
            color: '#dce8f5',
            transparent: true,
            opacity: 0.16,
            roughness: 0.04,
            metalness: 0.12,
            depthWrite: false,
          });
          clonedMaterials.add(clearLens);
          obj.material = clearLens;
          obj.castShadow = false;
          continue;
        }
        if (/_DRLs$/i.test(origMatName) && /Object_56/i.test(ancestorPath) && obj.parent) {
          // Object_56 is the left & right side-mirror turn signal strip (raw X centered around 165)
          const parts = partitionGeometryByTriangleCentroid(obj.geometry, (cx) =>
            cx >= 165 ? 'signal_right' : 'signal_left',
          );
          for (const [sideKey, sGeo] of parts.entries()) {
            splitGeometries.push(sGeo);
            const sub = new THREE.Mesh(
              sGeo,
              sideKey === 'signal_left' ? opticMaterials.leftSignal : opticMaterials.rightSignal,
            );
            sub.position.copy(obj.position);
            sub.rotation.copy(obj.rotation);
            sub.scale.copy(obj.scale);
            sub.castShadow = false;
            sub.name = `${name}_${sideKey}`;
            obj.parent.add(sub);
            signalPartsCount++;
          }
          obj.visible = false;
          continue;
        }
      }

      // Audi RS6 C7: register competition_wheel kryshka rim in wheelMats so Wheel Finish swatches recolor all 4 wheels!
      if (car.id === 'rs6-c7' && /rs6c7_wheel_/i.test(ancestorPath) && /^kryshka$/i.test(origMatName)) {
        const rimMat = new THREE.MeshStandardMaterial({
          color: '#c9cfd8',
          metalness: 0.88,
          roughness: 0.2,
        });
        clonedMaterials.add(rimMat);
        wheelMats.push(rimMat);
        obj.material = rimMat;
        unsprungMeshes.push(obj);
        continue;
      }

      // G63 AMG & Aventador SVJ: untextured single-material 3DWheel meshes combine tire + alloy rim;
      // radially split outer rubber sidewall/tread from inner alloy spokes so tires stay matte Michelin/Pirelli rubber!
      if (
        (car.id === 'g63-amg' || car.id === 'lambo-svj') &&
        /(3DWheel|Wheel[12]A)/i.test(origMatName) &&
        obj.parent &&
        obj.material instanceof THREE.MeshStandardMaterial &&
        !obj.material.map
      ) {
        obj.geometry.computeBoundingBox();
        const lb = obj.geometry.boundingBox;
        if (lb && !lb.isEmpty()) {
          const lc = new THREE.Vector3();
          const ls = new THREE.Vector3();
          lb.getCenter(lc);
          lb.getSize(ls);
          // Narrowest local axis is the axle width; the other two axes form the circular wheel plane
          const axleAxis = ls.x <= ls.y && ls.x <= ls.z ? 'x' : ls.y <= ls.z ? 'y' : 'z';
          const maxR =
            axleAxis === 'x'
              ? Math.max(ls.y, ls.z) * 0.5
              : axleAxis === 'y'
                ? Math.max(ls.x, ls.z) * 0.5
                : Math.max(ls.x, ls.y) * 0.5;
          const rimRatio = car.id === 'g63-amg' ? 0.765 : 0.795;
          const rimCut = Math.max(maxR * rimRatio, 0.01);

          const parts = partitionGeometryByTriangleCentroid(obj.geometry, (cx, cy, cz) => {
            const r =
              axleAxis === 'x'
                ? Math.hypot(cy - lc.y, cz - lc.z)
                : axleAxis === 'y'
                  ? Math.hypot(cx - lc.x, cz - lc.z)
                  : Math.hypot(cx - lc.x, cy - lc.y);
            return r > rimCut ? 'tire' : 'rim';
          });

          const tireMatKey = `${car.id}|radial_tire`;
          const rimMatKey = `${car.id}|radial_rim|${obj.material.uuid}`;
          let tireMat = materialUpgradeCache.get(tireMatKey) as THREE.MeshStandardMaterial | undefined;
          if (!tireMat) {
            tireMat = new THREE.MeshStandardMaterial({
              name: `${car.id}_radial_tire`,
              color: '#14161a',
              roughness: 0.88,
              metalness: 0.04,
              envMapIntensity: 0.45,
              normalMap: obj.material.normalMap,
            });
            clonedMaterials.add(tireMat);
            materialUpgradeCache.set(tireMatKey, tireMat);
          }
          let rimMat = materialUpgradeCache.get(rimMatKey) as THREE.MeshStandardMaterial | undefined;
          if (!rimMat) {
            rimMat = new THREE.MeshStandardMaterial({
              name: `${car.id}_radial_rim`,
              color: '#c4cbd6',
              roughness: 0.25,
              metalness: 0.84,
              envMapIntensity: 0.82,
              normalMap: obj.material.normalMap,
            });
            clonedMaterials.add(rimMat);
            wheelMats.push(rimMat);
            materialUpgradeCache.set(rimMatKey, rimMat);
          }

          for (const [partKey, pGeo] of parts.entries()) {
            splitGeometries.push(pGeo);
            const sub = new THREE.Mesh(pGeo, partKey === 'tire' ? tireMat : rimMat);
            sub.position.copy(obj.position);
            sub.rotation.copy(obj.rotation);
            sub.scale.copy(obj.scale);
            sub.castShadow = true;
            sub.receiveShadow = true;
            sub.name = `${name}_${partKey}`;
            obj.parent.add(sub);
            unsprungMeshes.push(sub);
          }
          obj.visible = false;
          continue;
        }
      }

      // RX-7 FD: give recessed lug-nut / valve-stem hardware satin gunmetal finish so it stays crisp behind Spirit R BBS spokes
      if (
        car.id === 'rx7-fd' &&
        /^mazdaM_Rim_NoTint_Max1$/i.test(origMatName) &&
        obj.material instanceof THREE.MeshStandardMaterial
      ) {
        const lugMat = upgradeMaterial(name, obj.material, false);
        if (lugMat instanceof THREE.MeshStandardMaterial) {
          lugMat.color.set('#2c323c');
          lugMat.metalness = 0.72;
          lugMat.roughness = 0.34;
          lugMat.envMapIntensity = 0.75;
        }
        obj.material = lugMat;
        unsprungMeshes.push(obj);
        continue;
      }

      // Audi RS6 C8: real front Matrix LED DRLs (lig_00..11 + lights_029), crystal headlight lens, & full front/mirror/rear sequential turn signals!
      if (car.id === 'rs6-c8') {
        if (/^(19_-_Glass_Thin_wall|lighhglass|glass_blue)$/i.test(origMatName)) {
          const clearLens = new THREE.MeshStandardMaterial({
            color: /^glass_blue$/i.test(origMatName) ? '#88c8ff' : '#dce8f5',
            transparent: true,
            opacity: /^glass_blue$/i.test(origMatName) ? 0.32 : 0.14,
            roughness: 0.04,
            metalness: 0.12,
            depthWrite: false,
          });
          clonedMaterials.add(clearLens);
          obj.material = clearLens;
          obj.castShadow = false;
          continue;
        }
        if (/Desirefx\.?me_rimBright/i.test(ancestorPath)) {
          const rimMat = new THREE.MeshStandardMaterial({
            color: '#c9cfd8',
            metalness: 0.9,
            roughness: 0.18,
          });
          clonedMaterials.add(rimMat);
          wheelMats.push(rimMat);
          obj.material = rimMat;
          unsprungMeshes.push(obj);
          continue;
        }
        if (/(^|\/)(left_f_turn_|turn_rear_left_|DoorLF_Light_)/i.test(ancestorPath)) {
          obj.material = opticMaterials.leftSignal;
          obj.castShadow = false;
          // Separate front dynamic amber signal blades cleanly below Matrix LED DRL blades (native +Z is down, +Y is front)
          if (/(^|\/)left_f_turn_/i.test(ancestorPath)) {
            obj.position.z += 0.032;
            obj.position.y += 0.012;
          }
          signalPartsCount++;
          if (/DoorLF_Light_/i.test(ancestorPath)) doorMeshes.fl.push(obj);
          continue;
        }
        if (/(^|\/)(r_f_turn_|turn_rear_r_|DoorRF_Light_)/i.test(ancestorPath)) {
          obj.material = opticMaterials.rightSignal;
          obj.castShadow = false;
          if (/(^|\/)r_f_turn_/i.test(ancestorPath)) {
            obj.position.z += 0.032;
            obj.position.y += 0.012;
          }
          signalPartsCount++;
          if (/DoorRF_Light_/i.test(ancestorPath)) doorMeshes.fr.push(obj);
          continue;
        }
        if (/(^|\/)Object(1126|18296|18298|18300)_/i.test(ancestorPath)) {
          unsprungMeshes.push(obj);
          continue;
        }
      }

      // Direct DRL materials on Mercedes W210–W214 & Audi RS6 C7, C8
      const isDirectDrl =
        (car.id === 'w213-e63' && /FRONT_DRL_LIGHTS/i.test(origMatName)) ||
        (car.id === 'w214-e53' && /_DRLs$/i.test(origMatName)) ||
        (car.id === 'w212-e63' &&
          (/^Projector_Lights$/i.test(origMatName) ||
            /^Material\.00[67]$/i.test(origMatName) ||
            /Mesh(75|76|274|276)\s/i.test(ancestorPath))) ||
        (car.id === 'w210-e55' && /SM_Light_F/i.test(ancestorPath) && /MI_Light1/i.test(origMatName)) ||
        (car.id === 'w211-e55' && /LIGHT_SMAL/i.test(origMatName)) ||
        (car.id === 'rs6-c7' && /etk800_headlight_(L|R)/i.test(ancestorPath) && /^(lightper2|svet)$/i.test(origMatName)) ||
        (car.id === 'rs6-c8' &&
          (/^led21$/i.test(origMatName) ||
            /(^|\/)(lig2?_\d+_|lights_029_|Object(1503|1560)_)/i.test(ancestorPath)));
      if (isDirectDrl) {
        obj.material = opticMaterials.angelRing;
        obj.castShadow = false;
        // Shift RS6 C8 segmented Matrix LED DRLs slightly forward inside crystal lens so dark inner bezel never occludes them
        if (car.id === 'rs6-c8') {
          obj.position.y += 0.014;
        }
        angelPartsCount += 4;
        continue;
      }
      // Split left/right CAD turn signals on W212, W213 & RS6 C7 (and preserve door attachment on RS6 C7 mirrors!)
      const isSplitMultiSignal =
        (car.id === 'w212-e63' && /^Turn_Signal_Reflector$/i.test(origMatName)) ||
        (car.id === 'w213-e63' && /^(Material\.001|reverse_lgiht)$/i.test(origMatName)) ||
        (car.id === 'rs6-c7' && /^signal$/i.test(origMatName));
      if (isSplitMultiSignal && obj.parent) {
        const isDoorFl = FL_ATTACH_RE.test(ancestorPath);
        const isDoorFr = FR_ATTACH_RE.test(ancestorPath);
        const isTailgate = TRUNK_NODE_RE.test(ancestorPath);
        const parts = partitionGeometryByTriangleCentroid(obj.geometry, (cx) =>
          cx >= 0 ? 'signal_left' : 'signal_right',
        );
        for (const [sideKey, sGeo] of parts.entries()) {
          splitGeometries.push(sGeo);
          const sub = new THREE.Mesh(
            sGeo,
            sideKey === 'signal_left' ? opticMaterials.leftSignal : opticMaterials.rightSignal,
          );
          sub.position.copy(obj.position);
          sub.rotation.copy(obj.rotation);
          sub.scale.copy(obj.scale);
          sub.castShadow = false;
          sub.name = `${name}_${sideKey}`;
          obj.parent.add(sub);
          signalPartsCount++;
          if (isDoorFl) doorMeshes.fl.push(sub);
          else if (isDoorFr) doorMeshes.fr.push(sub);
          else if (isTailgate) trunkMeshes.push(sub);
        }
        obj.visible = false;
        continue;
      }

      // VW Arteon 2.0 TDI R-Line: authentic wrap-around LED DRLs, world-space L/R amber signals, isolated 20" Montevideo rim materials & crisp clear lamp lenses!
      if (car.id === 'vw-arteon' && !Array.isArray(obj.material)) {
        if (/Ext_Headlight#Glow_DRL/i.test(ancestorPath)) {
          obj.material = opticMaterials.angelRing;
          obj.castShadow = false;
          angelPartsCount += 4;
          continue;
        }
        if (/Ext_Headlight#Reflector_Orange/i.test(ancestorPath) && obj.parent) {
          obj.updateMatrixWorld(true);
          const worldMat = obj.matrixWorld;
          const parts = partitionGeometryByTriangleCentroid(obj.geometry, (cx, cy, cz) => {
            tmpVert.set(cx, cy, cz).applyMatrix4(worldMat);
            return tmpVert.x >= 0 ? 'signal_left' : 'signal_right';
          });
          for (const [sideKey, sGeo] of parts.entries()) {
            splitGeometries.push(sGeo);
            const sub = new THREE.Mesh(
              sGeo,
              sideKey === 'signal_left' ? opticMaterials.leftSignal : opticMaterials.rightSignal,
            );
            sub.position.copy(obj.position);
            sub.rotation.copy(obj.rotation);
            sub.scale.copy(obj.scale);
            sub.castShadow = false;
            sub.name = `${name}_${sideKey}`;
            obj.parent.add(sub);
            signalPartsCount++;
          }
          obj.visible = false;
          continue;
        }
        if (/Rim[\s_]+Montevideo[\s_]+20/i.test(ancestorPath) && obj.material instanceof THREE.MeshStandardMaterial) {
          // Clone Atlas material exclusively for the 20" Montevideo rims so wheel finishes never tint body trim!
          const rimMat = obj.material.clone();
          rimMat.metalness = 0.84;
          rimMat.roughness = 0.22;
          rimMat.envMapIntensity = 1.05;
          clonedMaterials.add(rimMat);
          wheelMats.push(rimMat);
          obj.material = rimMat;
          unsprungMeshes.push(obj);
          continue;
        }
        if (/Tire[\s_]+Montevideo[\s_]+20/i.test(ancestorPath)) {
          unsprungMeshes.push(obj);
          continue;
        }
        if (/^Light_glass$/i.test(origMatName)) {
          const clearLens = new THREE.MeshStandardMaterial({
            color: '#dce8f6',
            transparent: true,
            opacity: 0.2,
            roughness: 0.05,
            metalness: 0.14,
            depthWrite: false,
          });
          clonedMaterials.add(clearLens);
          obj.material = clearLens;
          obj.castShadow = false;
          if (TRUNK_NODE_RE.test(`${ancestorPath}/${name}`)) trunkMeshes.push(obj);
          else if (FL_ATTACH_RE.test(`${ancestorPath}/${name}`)) doorMeshes.fl.push(obj);
          else if (FR_ATTACH_RE.test(`${ancestorPath}/${name}`)) doorMeshes.fr.push(obj);
          continue;
        }
      }

      // VW Passat CC 2.0 TDI (357): sample front-left headlamp lens bounds for Bi-Xenon/DRL optics,
      // split world-space L/R amber turn signals, & enforce privacy-tinted luxury glass!
      if (car.id === 'vw-cc' && !Array.isArray(obj.material)) {
        if (/^clearglass\.068$/i.test(origMatName)) {
          const posAttr = obj.geometry.getAttribute('position');
          if (posAttr) {
            obj.updateMatrixWorld(true);
            for (let vi = 0; vi < posAttr.count; vi += Math.max(1, Math.floor(posAttr.count / 240))) {
              tmpVert.fromBufferAttribute(posAttr, vi).applyMatrix4(obj.matrixWorld);
              if (tmpVert.z > car.lengthMeters * 0.28 && tmpVert.x > 0.36 && tmpVert.y > 0.48) {
                frontLeftLampBox.expandByPoint(tmpVert);
              }
            }
          }
          const clearLens = new THREE.MeshStandardMaterial({
            color: '#dce8f6',
            transparent: true,
            opacity: 0.24,
            roughness: 0.05,
            metalness: 0.16,
            depthWrite: false,
          });
          clonedMaterials.add(clearLens);
          obj.material = clearLens;
          obj.castShadow = false;
          continue;
        }
        if (/^orangeglass\.058$/i.test(origMatName) && obj.parent) {
          obj.updateMatrixWorld(true);
          const worldMat = obj.matrixWorld;
          const parts = partitionGeometryByTriangleCentroid(obj.geometry, (cx, cy, cz) => {
            tmpVert.set(cx, cy, cz).applyMatrix4(worldMat);
            return tmpVert.x >= 0 ? 'signal_left' : 'signal_right';
          });
          for (const [sideKey, sGeo] of parts.entries()) {
            splitGeometries.push(sGeo);
            const sub = new THREE.Mesh(
              sGeo,
              sideKey === 'signal_left' ? opticMaterials.leftSignal : opticMaterials.rightSignal,
            );
            sub.position.copy(obj.position);
            sub.rotation.copy(obj.rotation);
            sub.scale.copy(obj.scale);
            sub.castShadow = false;
            sub.name = `${name}_${sideKey}`;
            obj.parent.add(sub);
            signalPartsCount++;
          }
          obj.visible = false;
          continue;
        }
        if (/^(windowglass\.064|darkglass\.007)$/i.test(origMatName)) {
          const ccGlass = new THREE.MeshStandardMaterial({
            color: '#080c14',
            transparent: true,
            opacity: 0.88,
            roughness: 0.06,
            metalness: 0.22,
            envMapIntensity: 1.45,
          });
          clonedMaterials.add(ccGlass);
          glassMats.push(ccGlass);
          obj.material = ccGlass;
          obj.castShadow = false;
          continue;
        }
      }

      // Multi-Brand 4-Corner Soup Wheel Material Upgrade (W213, W214, RS6 C8, R34 GT-R, VW Passat CC)
      // Actual per-corner splitting happens cleanly below in normalized world space (covers 2-wheel axle pairs & 4-wheel meshes!)
      const isMultiBrandSoupWheel =
        ((car.id === 'w213-e63' && /^(tire|TIREEES|RIM\.00[13]|carbon_disk_brake)$/i.test(origMatName)) ||
          (car.id === 'w214-e53' && /_(Tires|Rims[12]|Calipers|BrakeRotors)/i.test(origMatName)) ||
          (car.id === 'rs6-c8' && /^(Tyre|Brake_Disk|Brake_Caliper)$/i.test(origMatName)) ||
          (car.id === 'gtr-r34' && /^Material\.01[02]$/i.test(origMatName)) ||
          (car.id === 'vw-cc' && /^(brakedisk\.045|rim\.063|tire\.068)$/i.test(origMatName))) &&
        obj.parent &&
        !Array.isArray(obj.material);
      if (isMultiBrandSoupWheel && !Array.isArray(obj.material)) {
        const mat = upgradeMaterial(name, obj.material, false);
        if (car.id === 'gtr-r34' && /^Material\.012$/i.test(origMatName) && mat instanceof THREE.MeshStandardMaterial) {
          mat.color.set('#b8c0cc');
          mat.metalness = 0.86;
          mat.roughness = 0.2;
          wheelMats.push(mat);
        }
        obj.material = mat;
        unsprungMeshes.push(obj);
        continue;
      }

      // Bucket articulated & unsprung assemblies (match against full ancestorPath + material for CSR2/NFS polySurface wheel trees!)
      const matchKey = `${ancestorPath}/${name}`;
      const isWheelByMat =
        /(Wheel1A_3D|Wheel2A_3D|Wheel1A|Wheel2A|3DWheel|(?<![a-z])Rims[12]|Calliper|PaintCaliper|Calip_Col|m8f92_Tire1A|m8f92_Rim2A|TNRRims|BrakeDisc|991_2phong2[01]SG1|CaliperGloss|DISK[12])/i.test(
          origMatName,
        );
      if (UNSPRUNG_NODE_RE.test(matchKey) || isWheelByMat) {
        unsprungMeshes.push(obj);
      } else if (HOOD_NODE_RE.test(matchKey)) {
        hoodMeshes.push(obj);
      } else if (TRUNK_NODE_RE.test(matchKey)) {
        trunkMeshes.push(obj);
        if (/(Trunk_Paint_656|Ext_Trunk_Lid#Car_Paint)/i.test(matchKey)) {
          trunkSkinMeshes.push(obj);
        }
      } else if (FL_ATTACH_RE.test(matchKey)) {
        doorMeshes.fl.push(obj);
        if (/(LOD_A_DOOR_LEFT_mm_ext|SK_Door_FL|DoorLF_Paint|door_lf_ok1\/Mesh19_CarPaint|etk800_door_FL\/primary|body_lf_body|Ext_Door_FL#Car_Paint)/i.test(matchKey)) {
          doorSkinMeshes.fl.push(obj);
        }
      } else if (FR_ATTACH_RE.test(matchKey)) {
        doorMeshes.fr.push(obj);
        if (/(LOD_A_DOOR_RIGHT_mm_ext|SK_Door_FR|DoorRF_Paint|door_rf_ok1\/Mesh23_CarPaint|etk800_door_FR\/primary|body_rf_body|Ext_Door_FR#Car_Paint)/i.test(matchKey)) {
          doorSkinMeshes.fr.push(obj);
        }
      } else if (RL_ATTACH_RE.test(matchKey)) {
        doorMeshes.rl.push(obj);
        if (/(SK_Door_BL|DoorLR_Paint|door_lr_ok1\/Mesh17_CarPaint|etk800_door_RL\/primary|body_lr_body|Ext_Door_RL#Car_Paint)/i.test(matchKey)) {
          doorSkinMeshes.rl.push(obj);
        }
      } else if (RR_ATTACH_RE.test(matchKey)) {
        doorMeshes.rr.push(obj);
        if (/(SK_Door_BR|DoorRR_Paint|door_rr_ok1\/Mesh18_CarPaint|etk800_door_RR\/primary|body_rr_body|Ext_Door_RR#Car_Paint)/i.test(matchKey)) {
          doorSkinMeshes.rr.push(obj);
        }
      }
    }

    // 2b. Attach photo-accurate brand-signature 3D DRLs & front signals for CSR2/NFS/Porsche/JDM/AMG/BMW CSL models
    if (needsSignatureFrontOptics(car.id)) {
      const sigOptics = buildSignatureFrontOptics(
        car.id,
        car.lengthMeters,
        frontLeftLampBox.isEmpty() ? null : frontLeftLampBox,
        opticMaterials.angelRing,
        opticMaterials.leftSignal,
        opticMaterials.rightSignal,
      );
      sprungWrapper.add(sigOptics.group);
      splitGeometries.push(...sigOptics.geometries);
      angelPartsCount += sigOptics.angelPartsAdded;
      signalPartsCount += sigOptics.signalPartsAdded;
    }

    // 3. Move all 4 Wheel + Rotor + Caliper assemblies into UNSPRUNG group (planted at y=0 for Air Ride + Axle Spin for Dyno/Highway!)
    sprungWrapper.updateMatrixWorld(true);
    unsprungWrapper.updateMatrixWorld(true);

    const wheelCornerPivots: WheelCornerPivot[] = [];
    const cornerBuckets: Record<string, THREE.Mesh[]> = {
      fl: [],
      fr: [],
      rl: [],
      rr: [],
    };
    const tmpBox = new THREE.Box3();
    const tmpCenter = new THREE.Vector3();
    const tmpSize = new THREE.Vector3();
    const tmpQuadPt = new THREE.Vector3();

    for (const m of unsprungMeshes) {
      m.updateMatrixWorld(true);
      tmpBox.setFromObject(m);
      if (tmpBox.isEmpty()) continue;
      // Sanity guard: skip stray high-Y non-wheel parts (e.g. roof/window trims) so body parts never spin!
      if (tmpBox.max.y > 1.08) continue;

      tmpBox.getCenter(tmpCenter);
      tmpBox.getSize(tmpSize);

      // Auto-split any welded multi-wheel mesh (2-wheel left+right axle pair OR 4-wheel soup!) into exact fl/fr/rl/rr corners!
      if ((tmpSize.x > 0.85 || tmpSize.z > 1.15) && m.parent && !Array.isArray(m.material)) {
        const worldMat = m.matrixWorld;
        const parts = partitionGeometryByTriangleCentroid(m.geometry, (cx, cy, cz) => {
          tmpQuadPt.set(cx, cy, cz).applyMatrix4(worldMat);
          return `${tmpQuadPt.z >= 0 ? 'f' : 'r'}${tmpQuadPt.x >= 0 ? 'l' : 'r'}`;
        });
        for (const [qKey, qGeo] of parts.entries()) {
          splitGeometries.push(qGeo);
          const sub = new THREE.Mesh(qGeo, m.material);
          sub.position.copy(m.position);
          sub.rotation.copy(m.rotation);
          sub.scale.copy(m.scale);
          sub.castShadow = true;
          sub.receiveShadow = true;
          sub.name = `${m.name}_wheel_${qKey}`;
          m.parent.add(sub);
          sub.updateMatrixWorld(true);
          if (cornerBuckets[qKey]) {
            cornerBuckets[qKey].push(sub);
          }
        }
        m.visible = false;
        continue;
      }

      const key = `${tmpCenter.z >= 0 ? 'f' : 'r'}${tmpCenter.x >= 0 ? 'l' : 'r'}`;
      cornerBuckets[key].push(m);
    }

    // 3b. Universal Geometric Wheel-Envelope Rescue:
    // Catches any missed rim/spoke/center-cap/lugnut/brake-rotor mesh left in sprungWrapper
    // (e.g. generic-material rims like Ferrari 488 Rims/ColouredMtl) strictly enclosed inside a wheel arch!
    const wheelMeshSet = new Set<THREE.Mesh>();
    for (const arr of Object.values(cornerBuckets)) {
      for (const m of arr) wheelMeshSet.add(m);
    }
    const articulatedSet = new Set<THREE.Mesh>([
      ...hoodMeshes,
      ...trunkMeshes,
      ...doorMeshes.fl,
      ...doorMeshes.fr,
      ...doorMeshes.rl,
      ...doorMeshes.rr,
    ]);
    const cornerSeeds: Array<{ key: string; cx: number; cy: number; cz: number; radius: number }> = [];
    for (const [k, arr] of Object.entries(cornerBuckets)) {
      if (arr.length === 0) continue;
      const b = new THREE.Box3();
      for (const m of arr) b.expandByObject(m);
      if (b.isEmpty()) continue;
      const c = new THREE.Vector3();
      const s = new THREE.Vector3();
      b.getCenter(c);
      b.getSize(s);
      cornerSeeds.push({
        key: k,
        cx: c.x,
        cy: c.y,
        cz: c.z,
        radius: Math.max(0.28, Math.min(0.45, Math.max(s.y, s.z) * 0.5)),
      });
    }
    const NON_WHEEL_BODY_RE =
      /(body|paint(?!caliper)|fender|bumper|door|hood|bonnet|trunk|boot|mirror|glass|window|windshield|headlight|taillight|lamp|xenon|angel|signal|exhaust|muffler|seat|dash|steer|interior|grille|diffuser|skirt|wing|spoiler|chassis|frame|undercarriage|arch|well|liner|number|plate)/i;
    if (cornerSeeds.length === 4) {
      const rescueCandidates: Array<{ mesh: THREE.Mesh; key: string }> = [];
      sprungWrapper.traverse((node) => {
        if (!(node instanceof THREE.Mesh) || !node.visible) return;
        if (wheelMeshSet.has(node) || articulatedSet.has(node)) return;
        const mMat = !Array.isArray(node.material) ? node.material?.name || '' : '';
        const aPath = getAncestorPath(node);
        if (NON_WHEEL_BODY_RE.test(`${node.name} ${mMat} ${aPath}`)) return;
        tmpBox.setFromObject(node);
        if (tmpBox.isEmpty() || tmpBox.max.y > 0.92) return;
        tmpBox.getCenter(tmpCenter);
        tmpBox.getSize(tmpSize);
        if (tmpSize.x > 0.44 || tmpSize.y > 0.9 || tmpSize.z > 0.9) return;
        for (const seed of cornerSeeds) {
          const dx = Math.abs(tmpCenter.x - seed.cx);
          const dz = Math.abs(tmpCenter.z - seed.cz);
          if (
            dx <= 0.24 &&
            dz <= seed.radius * 0.48 &&
            tmpBox.min.y >= -0.05 &&
            tmpBox.max.y <= seed.cy + seed.radius + 0.045
          ) {
            rescueCandidates.push({ mesh: node, key: seed.key });
            break;
          }
        }
      });
      for (const rc of rescueCandidates) {
        cornerBuckets[rc.key].push(rc.mesh);
        wheelMeshSet.add(rc.mesh);
      }
    }

    // Helper: compute exact world-space vertex bounds (zero rotated-AABB inflation -> sub-mm hub accuracy!)
    const tmpV = new THREE.Vector3();
    const computeExactVertexBounds = (mesh: THREE.Mesh) => {
      mesh.updateMatrixWorld(true);
      const posAttr = mesh.geometry?.getAttribute('position');
      if (!posAttr || posAttr.count === 0) {
        const fb = new THREE.Box3().setFromObject(mesh);
        const fc = new THREE.Vector3();
        const fs = new THREE.Vector3();
        fb.getCenter(fc);
        fb.getSize(fs);
        return {
          minX: fb.min.x,
          maxX: fb.max.x,
          minY: fb.min.y,
          maxY: fb.max.y,
          minZ: fb.min.z,
          maxZ: fb.max.z,
          cx: fc.x,
          cy: fc.y,
          cz: fc.z,
          sx: fs.x,
          sy: fs.y,
          sz: fs.z,
        };
      }
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      const matW = mesh.matrixWorld;
      const stride = posAttr.count > 8000 ? 2 : 1;
      for (let i = 0; i < posAttr.count; i += stride) {
        tmpV.fromBufferAttribute(posAttr, i).applyMatrix4(matW);
        if (tmpV.x < minX) minX = tmpV.x;
        if (tmpV.x > maxX) maxX = tmpV.x;
        if (tmpV.y < minY) minY = tmpV.y;
        if (tmpV.y > maxY) maxY = tmpV.y;
        if (tmpV.z < minZ) minZ = tmpV.z;
        if (tmpV.z > maxZ) maxZ = tmpV.z;
      }
      return {
        minX,
        maxX,
        minY,
        maxY,
        minZ,
        maxZ,
        cx: (minX + maxX) * 0.5,
        cy: (minY + maxY) * 0.5,
        cz: (minZ + maxZ) * 0.5,
        sx: maxX - minX,
        sy: maxY - minY,
        sz: maxZ - minZ,
      };
    };

    for (const [key, meshes] of Object.entries(cornerBuckets)) {
      if (meshes.length === 0) continue;

      const rotatingMeshes: THREE.Mesh[] = [];
      const caliperMeshes: THREE.Mesh[] = [];
      for (const m of meshes) {
        const mPath = getAncestorPath(m);
        const mMat = !Array.isArray(m.material) ? m.material?.name || '' : '';
        if (isStationaryWheelCaliper(m.name, mMat, mPath)) {
          caliperMeshes.push(m);
        } else {
          rotatingMeshes.push(m);
        }
      }

      // Compute exact vertex bounds for every rotating candidate to find true circular tire/rim axle hub!
      const measureList = rotatingMeshes.length > 0 ? rotatingMeshes : meshes;
      const boundsList = measureList.map((m) => ({ mesh: m, b: computeExactVertexBounds(m) }));

      // Pick the largest circular (|sy - sz| / max <= 9%) tire/rim mesh as the exact hub center reference!
      // For chunked 65k-vertex wheel soups (VW Passat CC), compute the EXACT union of all tire chunks in this corner
      // so the complete 360° tire circle defines the axle hub to 0.0001m accuracy (ZERO wobble!).
      let refBound = boundsList[0].b;
      let bestDiam = -1;
      if (car.id === 'vw-cc') {
        const tireChunks = boundsList.filter(({ mesh }) => {
          const mn = !Array.isArray(mesh.material) ? mesh.material?.name || '' : '';
          return /^tire\.068$/i.test(mn);
        });
        const unionSrc = tireChunks.length > 0 ? tireChunks : boundsList;
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (const { b } of unionSrc) {
          if (b.minX < minX) minX = b.minX;
          if (b.maxX > maxX) maxX = b.maxX;
          if (b.minY < minY) minY = b.minY;
          if (b.maxY > maxY) maxY = b.maxY;
          if (b.minZ < minZ) minZ = b.minZ;
          if (b.maxZ > maxZ) maxZ = b.maxZ;
        }
        refBound = {
          minX, maxX, minY, maxY, minZ, maxZ,
          cx: (minX + maxX) * 0.5,
          cy: (minY + maxY) * 0.5,
          cz: (minZ + maxZ) * 0.5,
          sx: maxX - minX,
          sy: maxY - minY,
          sz: maxZ - minZ,
        };
        bestDiam = Math.max(refBound.sy, refBound.sz);
      } else {
        for (const { b } of boundsList) {
          const diam = Math.max(b.sy, b.sz);
          const roundness = diam > 1e-4 ? Math.abs(b.sy - b.sz) / diam : 1;
          if (diam >= 0.34 && roundness <= 0.09 && diam > bestDiam) {
            bestDiam = diam;
            refBound = b;
          }
        }
      }
      if (bestDiam < 0) {
        // Fallback: widest circular-ish mesh (<= 16%) or full union
        for (const { b } of boundsList) {
          const diam = Math.max(b.sy, b.sz);
          const roundness = diam > 1e-4 ? Math.abs(b.sy - b.sz) / diam : 1;
          if (diam >= 0.25 && roundness <= 0.16 && diam > bestDiam) {
            bestDiam = diam;
            refBound = b;
          }
        }
      }
      if (bestDiam < 0) {
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (const { b } of boundsList) {
          if (b.minX < minX) minX = b.minX;
          if (b.maxX > maxX) maxX = b.maxX;
          if (b.minY < minY) minY = b.minY;
          if (b.maxY > maxY) maxY = b.maxY;
          if (b.minZ < minZ) minZ = b.minZ;
          if (b.maxZ > maxZ) maxZ = b.maxZ;
        }
        refBound = {
          minX, maxX, minY, maxY, minZ, maxZ,
          cx: (minX + maxX) * 0.5,
          cy: (minY + maxY) * 0.5,
          cz: (minZ + maxZ) * 0.5,
          sx: maxX - minX,
          sy: maxY - minY,
          sz: maxZ - minZ,
        };
      }

      const hubX = refBound.cx;
      const hubY = refBound.cy;
      const hubZ = refBound.cz;
      const tireDiam = Math.max(refBound.sy, refBound.sz);
      let groundMinY = refBound.minY;
      let maxHalfW = refBound.sx * 0.5;

      // Geometric Eccentric-Caliper Guard: any smaller mesh significantly off-center from (hubY, hubZ)
      // is a stationary brake caliper/bracket -> keep on wheelPivot so it NEVER orbits with the tire!
      const finalRotating: THREE.Mesh[] = [];
      for (const { mesh, b } of boundsList) {
        const distYZ = Math.hypot(b.cy - hubY, b.cz - hubZ);
        const meshSpan = Math.max(b.sy, b.sz);
        if (
          car.id !== 'vw-cc' &&
          rotatingMeshes.includes(mesh) &&
          boundsList.length > 1 &&
          distYZ > 0.055 &&
          meshSpan < tireDiam * 0.68
        ) {
          caliperMeshes.push(mesh);
        } else if (rotatingMeshes.includes(mesh)) {
          finalRotating.push(mesh);
          if (b.minY < groundMinY) groundMinY = b.minY;
          if (b.sx * 0.5 > maxHalfW) maxHalfW = b.sx * 0.5;
        }
      }
      if (finalRotating.length === 0) {
        finalRotating.push(...rotatingMeshes);
      }

      // Outer camber/steering pivot at exact tire contact patch; inner spinPivot at EXACT sub-mm axle hub!
      const wheelPivot = new THREE.Group();
      wheelPivot.rotation.order = 'YXZ';
      wheelPivot.position.set(hubX, groundMinY, hubZ);
      unsprungWrapper.add(wheelPivot);

      const hubHeight = Math.max(0.18, hubY - groundMinY);
      const spinPivot = new THREE.Group();
      spinPivot.position.set(0, hubHeight, 0);
      wheelPivot.add(spinPivot);
      unsprungWrapper.updateMatrixWorld(true);

      for (const m of caliperMeshes) {
        wheelPivot.attach(m);
      }
      for (const m of finalRotating) {
        spinPivot.attach(m);
      }
      // Seat minor positive model-export axle rake gaps (e.g. G80 M3 +2.6cm, W124 +1.9cm) flush onto Y=0 ground!
      const groundedY = groundMinY > 0.002 && groundMinY <= 0.035 ? 0 : groundMinY;
      if (groundedY !== groundMinY) {
        wheelPivot.position.y = groundedY;
        wheelPivot.updateMatrixWorld(true);
      }
      wheelCornerPivots.push({
        pivot: wheelPivot,
        spinPivot,
        side: key.endsWith('l') ? 1 : -1,
        isFront: key.startsWith('f'),
        baseY: groundedY,
        halfWidth: Math.min(maxHalfW, 0.22),
        radius: Math.max(0.26, Math.min(0.45, tireDiam * 0.5)),
      });
    }

    // 4. Build true hinge pivots for Hood, Trunk (+M5 Spoiler), and all 4 Doors inside sprungWrapper
    const buildPivot = (
      attachMeshes: THREE.Mesh[],
      measureMeshes: THREE.Mesh[],
      hingeFn: (box: THREE.Box3, center: THREE.Vector3) => THREE.Vector3,
    ): THREE.Group | null => {
      if (attachMeshes.length === 0) return null;
      const refList = measureMeshes.length > 0 ? measureMeshes : attachMeshes;
      const box = new THREE.Box3();
      for (const m of refList) box.expandByObject(m);
      const center = new THREE.Vector3();
      box.getCenter(center);

      const pivot = new THREE.Group();
      pivot.position.copy(hingeFn(box, center));
      sprungWrapper.add(pivot);
      sprungWrapper.updateMatrixWorld(true);

      for (const m of attachMeshes) {
        pivot.attach(m);
      }
      return pivot;
    };

    const hoodPivot = buildPivot(
      hoodMeshes,
      hoodMeshes,
      (box, center) => new THREE.Vector3(center.x, box.max.y - 0.02, box.min.z),
    );

    // Trunk goose-neck hinge sits right at the front lip under the rear window (carries trunk + M5 spoiler!)
    const trunkPivot = buildPivot(
      trunkMeshes,
      trunkSkinMeshes,
      (box, center) => new THREE.Vector3(center.x, box.max.y - 0.015, box.max.z - 0.02),
    );

    // 4 Door front-pillar hinge pivots measured from clean compacted door skins (ignoring protruding mirrors!)
    const buildDoorPivot = (
      attachMeshes: THREE.Mesh[],
      skinMeshes: THREE.Mesh[],
      isLeft: boolean,
    ): THREE.Group | null => {
      if (attachMeshes.length === 0) return null;
      const refList = skinMeshes.length > 0 ? skinMeshes : attachMeshes;
      const box = new THREE.Box3();
      for (const m of refList) box.expandByObject(m);
      const center = new THREE.Vector3();
      box.getCenter(center);

      // Exact A-pillar (front doors) / B-pillar (rear doors) hinge axis flush at front seam of door skin
      const hingeX = isLeft ? box.max.x - 0.035 : box.min.x + 0.035;
      const hingeZ = box.max.z - 0.025;

      const pivot = new THREE.Group();
      pivot.position.set(hingeX, center.y, hingeZ);
      sprungWrapper.add(pivot);
      sprungWrapper.updateMatrixWorld(true);

      for (const m of attachMeshes) {
        pivot.attach(m);
      }

      return pivot;
    };

    const flPivot = buildDoorPivot(doorMeshes.fl, doorSkinMeshes.fl, true);
    const frPivot = buildDoorPivot(doorMeshes.fr, doorSkinMeshes.fr, false);
    const rlPivot = buildDoorPivot(doorMeshes.rl, doorSkinMeshes.rl, true);
    const rrPivot = buildDoorPivot(doorMeshes.rr, doorSkinMeshes.rr, false);

    // 4b. Cockpit Steering Wheel Pivot (PCA-aligned steering column axis + interior detection across all 48 cars!)
    const STEERING_WHEEL_RE =
      /(steer(ing)?[_-]?wheel|steeringwheel|cockpit_steering|cockpit_-_sw|lod_a_steering|anc_steeringwheel|steer_hr|direksiyon|steer_embossed|batvolan|geo_steer|steerleather|m8f92_steer|etk800_steer|volan|swheel|steer_rim)/i;
    const STEERING_EXCLUDE_RE = /(steeringbox|steering_rack|bone_wheel)/i;
    const INTERIOR_DETECT_RE =
      /(interior|cockpit|dash|cabin|seat|koltuk|torpido|gauge|speedo|tacho|cluster|dial|instrument)/i;

    const steeringMeshes: THREE.Mesh[] = [];
    let interiorMeshCount = 0;
    sprungWrapper.traverse((node) => {
      if (!(node instanceof THREE.Mesh) || !node.visible) return;
      if (wheelMeshSet.has(node) || articulatedSet.has(node)) return;
      const mMat = !Array.isArray(node.material) ? node.material?.name || '' : '';
      const aPath = getAncestorPath(node);
      const fullKey = `${node.name} ${mMat} ${aPath}`;
      if (INTERIOR_DETECT_RE.test(fullKey)) {
        interiorMeshCount++;
      }
      if (!STEERING_WHEEL_RE.test(fullKey) || STEERING_EXCLUDE_RE.test(fullKey)) return;
      tmpBox.setFromObject(node);
      if (tmpBox.isEmpty()) return;
      tmpBox.getCenter(tmpCenter);
      tmpBox.getSize(tmpSize);
      // Strict cabin envelope guard so exterior wheels/body never match
      if (
        tmpCenter.y >= 0.48 &&
        tmpCenter.y <= 1.42 &&
        Math.abs(tmpCenter.x) <= 0.68 &&
        Math.max(tmpSize.x, tmpSize.y, tmpSize.z) <= 0.65
      ) {
        steeringMeshes.push(node);
      }
    });

    let steeringMountPivot: THREE.Group | null = null;
    let steeringSpinPivot: THREE.Group | null = null;
    let steeringCenter: THREE.Vector3 | null = null;
    if (steeringMeshes.length > 0) {
      // Exact vertex-level center + YZ covariance PCA for true steering column tilt axis!
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const m of steeringMeshes) {
        const b = computeExactVertexBounds(m);
        if (b.minX < minX) minX = b.minX;
        if (b.maxX > maxX) maxX = b.maxX;
        if (b.minY < minY) minY = b.minY;
        if (b.maxY > maxY) maxY = b.maxY;
        if (b.minZ < minZ) minZ = b.minZ;
        if (b.maxZ > maxZ) maxZ = b.maxZ;
      }
      const scx = (minX + maxX) * 0.5;
      const scy = (minY + maxY) * 0.5;
      const scz = (minZ + maxZ) * 0.5;
      steeringCenter = new THREE.Vector3(scx, scy, scz);

      let covYY = 0;
      let covZZ = 0;
      let covYZ = 0;
      for (const m of steeringMeshes) {
        m.updateMatrixWorld(true);
        const pa = m.geometry?.getAttribute('position');
        if (!pa || pa.count === 0) continue;
        const stride = pa.count > 2000 ? 4 : 1;
        for (let i = 0; i < pa.count; i += stride) {
          tmpV.fromBufferAttribute(pa, i).applyMatrix4(m.matrixWorld);
          const dy = tmpV.y - scy;
          const dz = tmpV.z - scz;
          covYY += dy * dy;
          covZZ += dz * dz;
          covYZ += dy * dz;
        }
      }
      const colPitch = computeSteeringColumnPitchRad(covYY, covZZ, covYZ);

      steeringMountPivot = new THREE.Group();
      steeringMountPivot.position.set(scx, scy, scz);
      // Rotating around +X by +colPitch tilts local +Z forward-and-down along the real steering column axis!
      steeringMountPivot.rotation.set(colPitch, 0, 0);
      sprungWrapper.add(steeringMountPivot);

      steeringSpinPivot = new THREE.Group();
      steeringMountPivot.add(steeringSpinPivot);
      sprungWrapper.updateMatrixWorld(true);
      for (const m of steeringMeshes) {
        steeringSpinPivot.attach(m);
      }
    }

    // Mount frameless, recessed live 3D OEM cluster directly OVER the car's own native dashboard dials!
    // Never creates a floating extra box — snaps straight onto native gauge meshes when present!
    const hasDetailedInterior = steeringMeshes.length > 0 || interiorMeshCount >= 4;
    const lenScale = car.lengthMeters / 4.85;
    const nativeGaugeBox = new THREE.Box3();
    let hasNativeGauge = false;
    if (hasDetailedInterior && gaugeMats.length > 0) {
      sprungWrapper.updateMatrixWorld(true);
      const gaugeMatSet = new Set<THREE.Material>(gaugeMats);
      const tmpBox = new THREE.Box3();
      const tmpCtr = new THREE.Vector3();
      const refX = steeringCenter ? steeringCenter.x : 0.36 * lenScale;
      const refZ = steeringCenter ? steeringCenter.z : 0.2 * lenScale;
      sprungWrapper.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        const isGaugeObj =
          mats.some((m) => m && gaugeMatSet.has(m)) ||
          /gauge_emissive|digital_gauge|gauge_needle|interior_dials|ip_screen_1/i.test(obj.name);
        if (!isGaugeObj) return;
        tmpBox.setFromObject(obj);
        if (tmpBox.isEmpty()) return;
        tmpBox.getCenter(tmpCtr);
        // Only lock onto driver-side instrument cluster meshes in front of steering wheel (ignore center nav/AC!)
        if (Math.abs(tmpCtr.x - refX) < 0.24 && tmpCtr.z > refZ + 0.04 && tmpCtr.z < refZ + 0.55) {
          nativeGaugeBox.union(tmpBox);
          hasNativeGauge = true;
        }
      });
    }

    const clusterAnchor = hasDetailedInterior
      ? hasNativeGauge
        ? (() => {
            const c = new THREE.Vector3();
            const sz = new THREE.Vector3();
            nativeGaugeBox.getCenter(c);
            nativeGaugeBox.getSize(sz);
            return {
              x: c.x,
              y: c.y,
              // Sit flush 5.5mm in front of the native dial face toward the driver (-Z) so zero static digits bleed through!
              z: nativeGaugeBox.min.z - 0.0055,
              width: Math.max(0.21, Math.min(0.285, sz.x * 1.08)),
              height: Math.max(0.082, Math.min(0.114, sz.y * 1.12)),
            };
          })()
        : steeringCenter
          ? {
              x: steeringCenter.x,
              y: steeringCenter.y + 0.056,
              z: steeringCenter.z + 0.245,
              width: 0.235,
              height: 0.088,
            }
          : {
              x: 0.36 * lenScale,
              y: 0.83,
              z: 0.44 * lenScale,
              width: 0.235,
              height: 0.088,
            }
      : null;

    const movableParts: string[] = [];
    if (hoodPivot) movableParts.push('Kaput');
    if (flPivot || frPivot || rlPivot || rrPivot) {
      movableParts.push(rlPivot || rrPivot ? '4 Kapı' : '2 Kapı');
    }
    if (trunkPivot) movableParts.push('Bagaj');

    // 5. Smart Shadow Culling + Universal Rigid-Group Material Batching
    // Collapses 2,660-mesh cars (Porsche 992, G82 M4 CSL, G63 AMG, GT-R R35, RS6 C8, etc.) down to ~25-45 draw calls!
    const trimShadowCast = (root: THREE.Object3D) => {
      root.traverse((o) => {
        if (o instanceof THREE.Mesh && !Array.isArray(o.material)) {
          const m = o.material;
          if (m.transparent || m.toneMapped === false) {
            o.castShadow = false;
          }
        }
      });
    };
    trimShadowCast(sprungWrapper);
    trimShadowCast(unsprungWrapper);

    // Batch each wheel's rotating assembly and stationary caliper assembly independently
    for (const corner of wheelCornerPivots) {
      const spinBatch = batchRigidGroupByMaterial(corner.spinPivot);
      splitGeometries.push(...spinBatch.mergedGeometries);
      const calBatch = batchRigidGroupByMaterial(corner.pivot, new Set([corner.spinPivot]));
      splitGeometries.push(...calBatch.mergedGeometries);
    }

    // Batch each articulated panel pivot independently, then batch the remaining static chassis
    const articulatedPivots = [
      hoodPivot,
      trunkPivot,
      flPivot,
      frPivot,
      rlPivot,
      rrPivot,
      steeringMountPivot,
    ].filter((p): p is THREE.Group => p !== null);
    for (const p of articulatedPivots) {
      const panelBatch = batchRigidGroupByMaterial(p);
      splitGeometries.push(...panelBatch.mergedGeometries);
    }
    const staticBatch = batchRigidGroupByMaterial(sprungWrapper, new Set(articulatedPivots));
    splitGeometries.push(...staticBatch.mergedGeometries);

    const asset: RiggedCarAsset = {
      url,
      sprungWrapper,
      unsprungWrapper,
      wheelCornerPivots,
      paintMats,
      glassMats,
      xenonMats,
      texturedAngelMats,
      tailMats,
      wheelMats,
      gaugeMats,
      opticMaterials,
      pivots: { hoodPivot, trunkPivot, flPivot, frPivot, rlPivot, rrPivot, steeringSpinPivot },
      clusterAnchor,
      clonedMaterials,
      splitGeometries,
      report: {
        fileName,
        paintMeshes: paintMats.length,
        lightMeshes: angelPartsCount,
        signalMeshes: signalPartsCount,
        wheelMeshes: wheelMats.length,
        movableParts,
      },
    };

    if (!url.startsWith('blob:')) {
      riggedCarCache.set(cacheKey, asset);
    }
    return asset;
  }, [gltf.scene, fileName, car.id, car.lengthMeters, url]);

  const opticMaterials = rigged.opticMaterials;

  // Live 3D Cockpit Instrument Cluster (cached on RiggedCarAsset so warm car switches do 0 canvas rebuilds / 0 GPU uploads!)
  const cockpitCluster = useMemo(() => {
    if (!rigged.clusterAnchor) return null;
    const topSpeed = tunedPerf.drivetrain.topSpeedKmh;
    if (rigged.cockpitCluster && rigged.cockpitTopSpeedKmh === topSpeed) {
      return rigged.cockpitCluster;
    }
    rigged.cockpitCluster?.dispose();
    const ctrl = createCockpitClusterController(getCarBrand(car), car.redlineRpm, topSpeed);
    rigged.cockpitCluster = ctrl;
    rigged.cockpitTopSpeedKmh = topSpeed;
    return ctrl;
  }, [rigged, car, tunedPerf.drivetrain.topSpeedKmh]);

  useEffect(() => {
    setGlbReport(rigged.report);
    liveDriveMotion.hasHoodPivot = Boolean(rigged.pivots.hoodPivot);
    liveDriveMotion.hasTrunkPivot = Boolean(rigged.pivots.trunkPivot);
    // Expose lightweight read-only wheel rig diagnostics for automated 48-car verification
    const win = window as unknown as {
      __studioWheelAudit?: () => {
        carId: string;
        cornerCount: number;
        corners: Array<{
          side: 1 | -1;
          isFront: boolean;
          pivotX: number;
          pivotY: number;
          pivotZ: number;
          radius: number;
          spinRotX: number;
          steerRotY: number;
          eccentricity: number;
          spinMeshCount: number;
        }>;
      };
    };
    win.__studioWheelAudit = () => {
      const tmpV = new THREE.Vector3();
      const tmpHubWorld = new THREE.Vector3();
      return {
        carId: car.id,
        cornerCount: rigged.wheelCornerPivots.length,
        corners: rigged.wheelCornerPivots.map((corner) => {
          corner.spinPivot.updateMatrixWorld(true);
          tmpHubWorld.setFromMatrixPosition(corner.spinPivot.matrixWorld);
          let spinMeshCount = 0;
          let minY = Infinity;
          let maxY = -Infinity;
          let minZ = Infinity;
          let maxZ = -Infinity;
          corner.spinPivot.traverse((o) => {
            if (o instanceof THREE.Mesh && o.visible) {
              spinMeshCount++;
              const pa = o.geometry?.getAttribute('position');
              if (pa && pa.count > 0) {
                const stride = pa.count > 4000 ? 4 : 1;
                for (let i = 0; i < pa.count; i += stride) {
                  tmpV.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld);
                  if (tmpV.y < minY) minY = tmpV.y;
                  if (tmpV.y > maxY) maxY = tmpV.y;
                  if (tmpV.z < minZ) minZ = tmpV.z;
                  if (tmpV.z > maxZ) maxZ = tmpV.z;
                }
              }
            }
          });
          let eccentricity = 0;
          if (Number.isFinite(minY)) {
            const cy = (minY + maxY) * 0.5;
            const cz = (minZ + maxZ) * 0.5;
            eccentricity = Math.hypot(cy - tmpHubWorld.y, cz - tmpHubWorld.z);
          }
          return {
            side: corner.side,
            isFront: corner.isFront,
            pivotX: Number(corner.pivot.position.x.toFixed(3)),
            pivotY: Number(corner.pivot.position.y.toFixed(3)),
            pivotZ: Number(corner.pivot.position.z.toFixed(3)),
            radius: Number(corner.radius.toFixed(3)),
            spinRotX: Number(corner.spinPivot.rotation.x.toFixed(4)),
            steerRotY: Number(corner.pivot.rotation.y.toFixed(4)),
            eccentricity: Number(eccentricity.toFixed(4)),
            spinMeshCount,
          };
        }),
      };
    };
    return () => {
      // Only dispose non-cached custom dropped blob GLBs on unmount; fleet cars live in 10-car LRU cache!
      if (rigged.url.startsWith('blob:')) {
        disposeRiggedCarAsset(rigged, false);
      }
    };
  }, [rigged, setGlbReport, car.id]);

  // Live Clearcoat Paint + Finish (Parlak/Saten/Mat/Krom) + Free Color Picker (pure uniform writes!)
  useEffect(() => {
    const resolved = resolvePaintMaterialParams(paint, paintFinish, customPaintHex);
    for (const mat of rigged.paintMats) {
      mat.color.set(resolved.hex);
      mat.metalness = resolved.metalness;
      mat.roughness = resolved.roughness;
      mat.clearcoat = resolved.clearcoat;
      mat.clearcoatRoughness = resolved.clearcoatRoughness;
    }
  }, [paint, paintFinish, customPaintHex, rigged.paintMats]);

  // Live Cabin Window Tint Updates (Açık / Orta / Koyu / Zifiri — pure uniform writes!)
  useEffect(() => {
    const tint = getWindowTintSpec(windowTint);
    for (const mat of rigged.glassMats) {
      mat.color.set(tint.color);
      mat.opacity = tint.opacity;
    }
  }, [windowTint, rigged.glassMats]);

  // Sync exact car engine layout, redline & real E60 M5 S85 sample bank with audio engine!
  useEffect(() => {
    v10Audio.setEngineProfile(car.engineLayout, car.redlineRpm, car.id);
  }, [car.engineLayout, car.redlineRpm, car.id]);

  // Keep VAREX Valved Exhaust & Stage Tuning acoustic profile synced with engine synth
  useEffect(() => {
    v10Audio.setVarexOpen(varexOpen, false);
  }, [varexOpen]);

  useEffect(() => {
    v10Audio.setTuningConfig(tuningStage, tunedPerf.hasTurboBov);
  }, [tuningStage, tunedPerf.hasTurboBov]);

  // Live Wheel Finish Updates (pure uniform writes — preserves rubber roughness maps on combined CSR2 3DWheel textures!)
  useEffect(() => {
    for (const mat of rigged.wheelMats) {
      mat.color.set(wheel.color);
      const isCombinedWheelTireTex =
        Boolean(mat.map) && /(3DWheel|Wheel[12]A)/i.test(mat.name || '');
      if (isCombinedWheelTireTex) {
        mat.metalness = mat.metalnessMap ? Math.min(wheel.metalness, 0.78) : 0.16;
        mat.roughness = mat.roughnessMap ? 1.0 : 0.64;
      } else {
        mat.metalness = wheel.metalness;
        mat.roughness = wheel.roughness;
      }
      mat.envMapIntensity = 0.82;
    }
  }, [wheel, rigged.wheelMats]);

  // Reset Angel Eyes effect clock whenever effect changes or user re-triggers Welcome Fade
  useEffect(() => {
    effectClockRef.current = 0;
  }, [angelEyesEffect, angelEyesEffectNonce, car.id]);

  // Live Authentic Angel Eyes + Eyebrow + Xenon + Rear Celis LEDs + Interior Gauges (pure uniform writes!)
  useEffect(() => {
    effectBaseColorRef.current.set(angelEyesColor);
    const ringInt = angelEyesOn ? (nightMode ? 5.2 : 3.0) : 0;
    opticMaterials.angelRing.color.set(angelEyesOn ? angelEyesColor : '#252a32');
    opticMaterials.angelRing.emissive.set(angelEyesColor);
    opticMaterials.angelRing.emissiveIntensity = ringInt;

    for (const mat of rigged.texturedAngelMats) {
      mat.emissive.set(angelEyesColor);
      mat.emissiveIntensity = angelEyesOn ? (nightMode ? 4.4 : 2.5) : 0;
    }

    const browOn = angelEyesOn || headlightsOn;
    opticMaterials.eyebrow.color.set(browOn ? '#ff9824' : '#322b24');
    opticMaterials.eyebrow.emissiveIntensity = browOn ? (nightMode ? 2.6 : 1.4) : 0;

    opticMaterials.whiteEyebrow.color.set(browOn ? '#eef6ff' : '#2a303a');
    opticMaterials.whiteEyebrow.emissiveIntensity = browOn ? (nightMode ? 3.2 : 1.8) : 0;

    const xenonInt = headlightsOn ? (nightMode ? 5.0 : 2.5) : 0;
    for (const mat of rigged.xenonMats) {
      mat.emissive.set('#e2f0ff');
      mat.emissiveIntensity = xenonInt;
    }

    const isBraking = useConfiguratorStore.getState().braking;
    prevBrakingRef.current = isBraking;
    const tailInt = isBraking ? 7.4 : browOn ? (nightMode ? 2.8 : 1.3) : 0.1;
    for (const mat of rigged.tailMats) {
      mat.emissive.set(isBraking ? '#ff0816' : '#ff1224');
      mat.emissiveIntensity = tailInt;
    }

    // When our live frameless OEM 3D dial overlay sits directly on top of native gauges, keep the underlying
    // static gauge texture dimmed so old static numbers never double-render behind the live moving needles!
    const gaugeInt = cockpitCluster ? 0.04 : nightMode || engineRunning ? 0.65 : 0.12;
    for (const mat of rigged.gaugeMats) {
      mat.emissive.set('#ff8800');
      mat.emissiveIntensity = gaugeInt;
    }
  }, [
    angelEyesOn,
    angelEyesColor,
    headlightsOn,
    nightMode,
    engineRunning,
    opticMaterials,
    rigged.xenonMats,
    rigged.texturedAngelMats,
    rigged.tailMats,
    rigged.gaugeMats,
    cockpitCluster,
  ]);

  useEffect(() => {
    const st = useConfiguratorStore.getState();
    rpmRef.current = st.rpm;
    speedRef.current = st.speedKmh;
    gearRef.current = st.gear;
    laneXRef.current = 0;
    latVelRef.current = 0;
    steerAngleRef.current = 0;
    handlingRef.current = createInitialHandlingState();
    prevSpeedRef.current = st.speedKmh;
    prevGearRef.current = st.gear;
    shiftKickRef.current = 0;
    curveAlertTimerRef.current = 0;
    liveDriveMotion.laneX = 0;
    liveDriveMotion.latVel = 0;
    liveDriveMotion.yawRad = 0;
    liveDriveMotion.rollRad = 0;
    liveDriveMotion.pitchRad = 0;
    liveDriveMotion.lateralG = 0;
    liveDriveMotion.barrierScrape = 0;
    v10Audio.updateRoadDynamics(0, 0, false, 0);
    v10Audio.setTunnelEcho(0);
    if (vehicleRootRef.current) {
      vehicleRootRef.current.position.set(0, 0, 0);
      vehicleRootRef.current.rotation.set(0, 0, 0);
    }
  }, [drivingMode, car.id, highwayResetNonce]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const lerpSpeed = 1 - Math.exp(-7.2 * dt);

    const { hoodPivot, trunkPivot, flPivot, frPivot, rlPivot, rrPivot } = rigged.pivots;
    if (hoodPivot) {
      hoodPivot.rotation.x = THREE.MathUtils.lerp(
        hoodPivot.rotation.x,
        hoodOpen ? -0.68 : 0,
        lerpSpeed,
      );
    }
    if (trunkPivot) {
      trunkPivot.rotation.x = THREE.MathUtils.lerp(
        trunkPivot.rotation.x,
        trunkOpen ? 0.9 : 0,
        lerpSpeed,
      );
    }
    // All 4 real E60 doors swing smoothly OUTWARD at realistic showroom angles (~47 deg front, ~41 deg rear)!
    if (flPivot) {
      flPivot.rotation.y = THREE.MathUtils.lerp(
        flPivot.rotation.y,
        doors.frontLeft ? -0.82 : 0,
        lerpSpeed,
      );
    }
    if (frPivot) {
      frPivot.rotation.y = THREE.MathUtils.lerp(
        frPivot.rotation.y,
        doors.frontRight ? 0.82 : 0,
        lerpSpeed,
      );
    }
    if (rlPivot) {
      rlPivot.rotation.y = THREE.MathUtils.lerp(
        rlPivot.rotation.y,
        doors.rearLeft ? -0.72 : 0,
        lerpSpeed,
      );
    }
    if (rrPivot) {
      rrPivot.rotation.y = THREE.MathUtils.lerp(
        rrPivot.rotation.y,
        doors.rearRight ? 0.72 : 0,
        lerpSpeed,
      );
    }

    // RPM, Speed, Gear, Stage Tuning, Turbo BOV & Multi-Engine Audio!
    // Read hot driving inputs directly from store -> ZERO React re-renders on W/A/S/D!
    const liveInput = useConfiguratorStore.getState();
    const revving = liveInput.revving;
    const braking = liveInput.braking;
    const steerDir = liveInput.steerDir;
    const weatherMode = liveInput.weatherMode;

    if (braking !== prevBrakingRef.current) {
      prevBrakingRef.current = braking;
      const browOn = angelEyesOn || headlightsOn;
      const tailInt = braking ? 7.4 : browOn ? (nightMode ? 2.8 : 1.3) : 0.1;
      for (const mat of rigged.tailMats) {
        mat.emissive.set(braking ? '#ff0816' : '#ff1224');
        mat.emissiveIntensity = tailInt;
      }
    }

    let nextRpm: number;
    let nextSpeed = 0;
    let nextGear = 0;

    const effectiveThrottle = revving && !braking;
    const totalPopMult = tunedPerf.popMultiplier * (varexOpen ? 1.65 : 1.0);

    // Trigger authentic Turbo Blow-Off Valve flutter ("SU-TU-TU-TU") when lifting off throttle at boost RPM!
    if (
      prevThrottleRef.current &&
      !effectiveThrottle &&
      engineRunning &&
      !crashed &&
      tunedPerf.hasTurboBov &&
      rpmRef.current > car.redlineRpm * 0.42
    ) {
      v10Audio.triggerTurboFlutter(tuningStage === 'stage3' ? 1.35 : 1.0);
    }
    prevThrottleRef.current = effectiveThrottle;

    if (crashed && drivingMode === 'highway') {
      // Freeze car immediately at impact point with hazards flashing until user clicks "Yeniden Başlat"
      nextRpm = 0;
      nextSpeed = 0;
      nextGear = 0;
    } else if (drivingMode === 'dyno' || drivingMode === 'highway') {
      const phys = stepDrivingPhysics(
        {
          rpm: rpmRef.current,
          speedKmh: speedRef.current,
          gear: gearRef.current,
          flameTrigger: 0,
        },
        drivingMode,
        revving,
        dt,
        car.redlineRpm,
        tunedPerf.horsepower,
        engineRunning,
        braking,
        tunedPerf.drivetrain,
        totalPopMult,
      );
      nextRpm = phys.rpm;
      nextSpeed = phys.speedKmh;
      nextGear = phys.gear;
      if (engineRunning && phys.flameTrigger > 0.2) {
        v10Audio.triggerBackfire(phys.flameTrigger * (varexOpen ? 1.3 : 1.0));
      }
      if (drivingMode === 'highway') {
        if (nextSpeed > liveDriveMotion.maxSpeedKmh) {
          liveDriveMotion.maxSpeedKmh = nextSpeed;
        }
        liveDriveMotion.distanceMeters += (nextSpeed / 3.6) * dt;
      }
    } else {
      nextRpm = stepEngineRpm(rpmRef.current, engineRunning, revving && !braking, dt, car.redlineRpm);
      nextSpeed = 0;
      nextGear = 0;
    }

    rpmRef.current = nextRpm;
    speedRef.current = nextSpeed;
    gearRef.current = nextGear;

    const longAccelMps2 = (nextSpeed - prevSpeedRef.current) / (3.6 * Math.max(dt, 0.005));
    if (drivingMode === 'highway' && !crashed && nextGear > prevGearRef.current && nextSpeed > 35) {
      shiftKickRef.current = 1.0;
    }
    prevSpeedRef.current = nextSpeed;
    prevGearRef.current = nextGear;
    shiftKickRef.current = Math.max(0, shiftKickRef.current - dt * 5.2);

    if (engineRunning && !crashed) {
      v10Audio.update(nextRpm, effectiveThrottle);
    }

    // Forza/AC-Grade Cornering Physics: Pacejka lateral tire grip saturation, progressive speed-adaptive
    // steering + counter-steer assist, rear slip-angle yaw & 2nd-order spring-damper weight transfer!
    const steerLerp = 1 - Math.exp(-9.5 * dt);

    let effectiveYaw = 0;
    let targetRoadBank = 0;
    let targetRoadGrade = 0;
    let targetRoadY = 0;

    if (drivingMode === 'highway') {
      const worldS = liveDriveMotion.distanceMeters;
      activeHighwayCourse.buildFrame(worldS);
      const roadNow = activeHighwayCourse.sampleAtRelS(0, roadSampleRef.current);
      const roadAhead = activeHighwayCourse.sampleAtRelS(32, aheadSampleRef.current);

      targetRoadBank = roadNow.bank;
      targetRoadGrade = roadNow.grade;
      liveDriveMotion.roadCurvature = roadNow.curvature;
      liveDriveMotion.roadBankRad = roadNow.bank;
      liveDriveMotion.roadGradeRad = roadNow.grade;
      liveDriveMotion.lookAheadHeading = roadAhead.heading;

      if (!crashed) {
        // Subtle gravity load on viaduct climbs / descents
        if (nextSpeed > 15 && Math.abs(roadNow.grade) > 0.002) {
          const gradeDeltaKmh = -9.81 * Math.sin(roadNow.grade) * 3.6 * 0.45 * dt;
          nextSpeed = THREE.MathUtils.clamp(nextSpeed + gradeDeltaKmh, 10, tunedPerf.drivetrain.topSpeedKmh);
          speedRef.current = nextSpeed;
        }

        const handled = stepHighwayHandling(handlingRef.current, {
          dt,
          speedKmh: nextSpeed,
          longAccelMps2,
          steerDir,
          braking,
          throttle: effectiveThrottle,
          shiftKick: shiftKickRef.current,
          roadCurvature: roadNow.curvature,
          roadBankRad: roadNow.bank,
          lookAheadHeading: roadAhead.heading,
          weatherMode,
          rideHeightMm,
          horsepower: tunedPerf.horsepower,
        });
        handlingRef.current = handled.state;
        if (handled.barrierSpeedLossKmh > 0) {
          nextSpeed = Math.max(0, nextSpeed - handled.barrierSpeedLossKmh);
          speedRef.current = nextSpeed;
        }

        laneXRef.current = handled.state.laneX;
        latVelRef.current = handled.state.latVel;
        steerAngleRef.current = handled.state.steerAngle;
        effectiveYaw = handled.state.yawRad;
        liveDriveMotion.latVel = handled.state.latVel;
        liveDriveMotion.lateralG = handled.state.lateralG;
        liveDriveMotion.barrierScrape = handled.state.barrierScrape;
      } else {
        latVelRef.current = 0;
        steerAngleRef.current = THREE.MathUtils.lerp(steerAngleRef.current, 0, steerLerp);
        liveDriveMotion.latVel = 0;
        liveDriveMotion.lateralG = 0;
        liveDriveMotion.barrierScrape = 0;
      }

      targetRoadY = laneXRef.current * Math.sin(roadNow.bank);

      // Update upcoming curve HUD telemetry at ~10 Hz (zero allocations on steady frames)
      curveAlertTimerRef.current += dt;
      if (curveAlertTimerRef.current >= 0.1) {
        curveAlertTimerRef.current = 0;
        const alert = activeHighwayCourse.getUpcomingCurveAlert(worldS);
        liveDriveMotion.upcomingCurveDir = alert.direction;
        liveDriveMotion.upcomingCurveSeverity = alert.severity;
        liveDriveMotion.upcomingCurveChicane = alert.isChicane;
      }

      v10Audio.updateRoadDynamics(
        crashed ? 0 : nextSpeed,
        crashed ? 0 : liveDriveMotion.lateralG,
        weatherMode === 'rain',
        liveDriveMotion.barrierScrape,
      );
    } else {
      laneXRef.current = THREE.MathUtils.lerp(laneXRef.current, 0, lerpSpeed);
      steerAngleRef.current = THREE.MathUtils.lerp(steerAngleRef.current, 0, steerLerp);
      latVelRef.current = 0;
      handlingRef.current = createInitialHandlingState();
      liveDriveMotion.latVel = 0;
      liveDriveMotion.lateralG = 0;
      liveDriveMotion.roadCurvature = 0;
      liveDriveMotion.roadBankRad = 0;
      liveDriveMotion.roadGradeRad = 0;
      liveDriveMotion.lookAheadHeading = 0;
      liveDriveMotion.upcomingCurveDir = 0;
      liveDriveMotion.upcomingCurveSeverity = 0;
      liveDriveMotion.upcomingCurveChicane = false;
      liveDriveMotion.barrierScrape = 0;
      v10Audio.updateRoadDynamics(0, 0, false, 0);
      v10Audio.setTunnelEcho(0);
    }

    if (vehicleRootRef.current) {
      vehicleRootRef.current.rotation.order = 'YXZ';
      vehicleRootRef.current.position.x = laneXRef.current;
      vehicleRootRef.current.position.y = THREE.MathUtils.lerp(
        vehicleRootRef.current.position.y,
        targetRoadY,
        1 - Math.exp(-14 * dt),
      );
      vehicleRootRef.current.rotation.x = THREE.MathUtils.lerp(
        vehicleRootRef.current.rotation.x,
        -targetRoadGrade,
        lerpSpeed,
      );
      // handlingRef.current.yawRad is already smoothly filtered inside stepHighwayHandling;
      // apply directly in highway mode to eliminate double-lerp phase lag between yaw & laneX!
      vehicleRootRef.current.rotation.y =
        drivingMode === 'highway'
          ? effectiveYaw
          : THREE.MathUtils.lerp(vehicleRootRef.current.rotation.y, effectiveYaw, steerLerp);
      vehicleRootRef.current.rotation.z = THREE.MathUtils.lerp(
        vehicleRootRef.current.rotation.z,
        targetRoadBank,
        lerpSpeed,
      );
      liveDriveMotion.laneX = vehicleRootRef.current.position.x;
      liveDriveMotion.laneY = vehicleRootRef.current.position.y;
      liveDriveMotion.rootRotX = vehicleRootRef.current.rotation.x;
      liveDriveMotion.yawRad = vehicleRootRef.current.rotation.y;
      liveDriveMotion.rootRotZ = vehicleRootRef.current.rotation.z;
    }

    rpmSyncTimer.current += dt;
    if (rpmSyncTimer.current >= 0.05) {
      rpmSyncTimer.current = 0;
      const st = useConfiguratorStore.getState();
      // Update live 3D in-car instrument cluster (speedo + tacho + gear + shift lights) at ~20 Hz!
      cockpitCluster?.update(
        nextRpm,
        nextSpeed,
        nextGear,
        engineRunning && !crashed,
        angelEyesOn || headlightsOn || nightMode,
      );
      const roundedRpm = Math.round(nextRpm);
      const roundedSpeed = Math.round(nextSpeed);
      if (
        Math.abs(st.rpm - roundedRpm) > 4 ||
        (roundedRpm <= 855 && st.rpm !== roundedRpm) ||
        st.speedKmh !== roundedSpeed ||
        st.gear !== nextGear
      ) {
        st.setTelemetry(roundedRpm, roundedSpeed, nextGear);
      }
    }

    // Smooth Air Suspension Lowering + subtle realistic highway road heave / engine idle vibration!
    const targetDropY = rideHeightMm / 1000;
    if (sprungRef.current) {
      let vibY = 0;
      const t = state.clock.elapsedTime;
      if (drivingMode === 'highway') {
        const speedNorm = Math.min(1, nextSpeed / 260);
        const isInCabin = liveInput.seatedSeat !== 'none';
        // Keep interior cockpit 100% jitter-free at 200-330 km/h while preserving organic exterior road heave!
        const vibScale = isInCabin ? 0 : 1.0;
        const scrapeBuzz = Math.sin(t * 78) * 0.0065 * liveDriveMotion.barrierScrape * vibScale;
        vibY =
          (Math.sin(t * 14) * 0.0042 +
            Math.sin(t * 29) * 0.0022 +
            Math.sin(t * 53) * 0.0014 * speedNorm) *
            speedNorm *
            vibScale +
          scrapeBuzz;
        // True 2nd-order spring-damper roll & pitch weight transfer from highwayHandlingMath!
        sprungRef.current.rotation.x = handlingRef.current.pitchRad;
        sprungRef.current.rotation.z = handlingRef.current.rollRad;
      } else if (drivingMode === 'dyno') {
        // Subtle torque squat during full-throttle dyno pull & forward nose-dive under braking!
        const squat = braking && nextSpeed > 3 ? 0.018 : revving && !braking ? -0.016 : -0.002;
        sprungRef.current.rotation.x = THREE.MathUtils.lerp(sprungRef.current.rotation.x, squat, lerpSpeed);
        sprungRef.current.rotation.z = THREE.MathUtils.lerp(sprungRef.current.rotation.z, 0, lerpSpeed);
        vibY =
          liveInput.seatedSeat === 'none'
            ? Math.sin(t * 62) * (0.0014 + (nextRpm / car.redlineRpm) * 0.0025)
            : 0;
      } else {
        sprungRef.current.rotation.x = THREE.MathUtils.lerp(sprungRef.current.rotation.x, 0, lerpSpeed);
        sprungRef.current.rotation.z = THREE.MathUtils.lerp(sprungRef.current.rotation.z, 0, lerpSpeed);
        if (engineRunning && liveInput.seatedSeat === 'none') {
          const intensity = 0.001 + (nextRpm / 8250) * 0.0022;
          vibY = Math.sin(t * 58) * intensity;
        }
      }
      sprungRef.current.position.y = THREE.MathUtils.lerp(
        sprungRef.current.position.y,
        targetDropY + vibY,
        lerpSpeed,
      );
      liveDriveMotion.sprungY = sprungRef.current.position.y;
      liveDriveMotion.pitchRad = sprungRef.current.rotation.x;
      liveDriveMotion.rollRad = sprungRef.current.rotation.z;
    }

    // Live Cockpit Steering Wheel Animation (negative Z = authentic LEFT turn on A, positive Z = RIGHT turn on D!)
    const { steeringSpinPivot } = rigged.pivots;
    if (steeringSpinPivot) {
      const curveTurnHint =
        drivingMode === 'highway' && !crashed
          ? THREE.MathUtils.clamp(liveDriveMotion.roadCurvature * 48, -0.45, 0.45)
          : 0;
      const targetWheelZ = -THREE.MathUtils.clamp(
        steerAngleRef.current * 1.45 + curveTurnHint,
        -1.65,
        1.65,
      );
      steeringSpinPivot.rotation.z = THREE.MathUtils.lerp(
        steeringSpinPivot.rotation.z,
        targetWheelZ,
        steerLerp,
      );
    }

    // Subtle realistic suspension compression negative camber + LIVE SPINNING WHEELS in Dyno & Night Highway!
    const dropFactor = Math.max(0, (-rideHeightMm - 25) / 55); // 0..1
    const targetCamberRad = dropFactor * 0.052; // up to ~3.0 deg tuck
    const wheelSpeedMps = drivingMode !== 'static' ? nextSpeed / 3.6 : 0;
    for (const corner of rigged.wheelCornerPivots) {
      // Front wheels steer smoothly left (+Y) / right (-Y) + subtle curve turn-in in Night Highway!
      const curveSteerHint =
        drivingMode === 'highway' && !crashed
          ? THREE.MathUtils.clamp(liveDriveMotion.roadCurvature * 24, -0.18, 0.18)
          : 0;
      const targetSteerY = corner.isFront
        ? THREE.MathUtils.clamp(steerAngleRef.current * 0.34 + curveSteerHint, -0.44, 0.44)
        : 0;
      corner.pivot.rotation.y = THREE.MathUtils.lerp(corner.pivot.rotation.y, targetSteerY, steerLerp);
      // Negative camber tilts top of tire INWARD toward chassis; lift by halfWidth*sin(|angle|) so inner tread stays >= Y=0!
      const targetZ = corner.side > 0 ? targetCamberRad : -targetCamberRad;
      corner.pivot.rotation.z = THREE.MathUtils.lerp(corner.pivot.rotation.z, targetZ, lerpSpeed);
      const camberLift = corner.halfWidth * Math.sin(Math.abs(corner.pivot.rotation.z));
      corner.pivot.position.y = corner.baseY + camberLift;
      if (wheelSpeedMps > 0.1) {
        // Forward rolling toward +Z rotates wheel around +X axis!
        corner.spinPivot.rotation.x += (wheelSpeedMps / corner.radius) * dt;
      }
    }

    // Live 120-FPS Zero-Allocation Angel Eyes RGBW Effects (Welcome, Breathing, Rainbow, M Tri-Color, Strobe, Police, RPM Sync)
    if (angelEyesOn && angelEyesEffect !== 'static') {
      effectClockRef.current += dt;
      const baseInt = nightMode ? 5.2 : 3.0;
      const rpmRatio = engineRunning ? nextRpm / Math.max(car.redlineRpm, 1) : 0;
      const nextInt = evaluateAngelEyesEffect(
        angelEyesEffect,
        effectClockRef.current,
        effectBaseColorRef.current,
        baseInt,
        rpmRatio,
        effectOutColorRef.current,
      );
      opticMaterials.angelRing.color.copy(effectOutColorRef.current);
      opticMaterials.angelRing.emissive.copy(effectOutColorRef.current);
      opticMaterials.angelRing.emissiveIntensity = nextInt;

      if (rigged.texturedAngelMats.length > 0) {
        const texScale = (nightMode ? 4.4 : 2.5) / baseInt;
        for (const mat of rigged.texturedAngelMats) {
          mat.emissive.copy(effectOutColorRef.current);
          mat.emissiveIntensity = nextInt * texScale;
        }
      }
    }

    // Selektör (F key) High-Beam Double-Flash pulse on front Xenon projectors
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const flashRemaining = liveDriveMotion.highBeamFlashUntil - nowMs;
    if (flashRemaining > 0) {
      flashWasActiveRef.current = true;
      // Crisp realistic double-flash pulse (2 rapid blinks inside 480ms window)
      const pulseOn = flashRemaining > 300 || (flashRemaining > 40 && flashRemaining < 200);
      const targetXenon = pulseOn ? 11.5 : headlightsOn ? (nightMode ? 5.0 : 2.5) : 0;
      for (const mat of rigged.xenonMats) {
        mat.emissive.set('#f0f8ff');
        mat.emissiveIntensity = targetXenon;
      }
    } else if (flashWasActiveRef.current) {
      flashWasActiveRef.current = false;
      const baseXenon = headlightsOn ? (nightMode ? 5.0 : 2.5) : 0;
      for (const mat of rigged.xenonMats) {
        mat.emissive.set('#e2f0ff');
        mat.emissiveIntensity = baseXenon;
      }
    }

    // Silent E60 LCI Turn Signals (avoid per-frame material color writes when off)
    if (signalMode !== 'off') {
      signalWasActiveRef.current = true;
      signalClockRef.current += dt;
      const blinkOn = Math.floor(signalClockRef.current * 2.6) % 2 === 0;

      const leftActive = (signalMode === 'left' || signalMode === 'hazard') && blinkOn;
      const rightActive = (signalMode === 'right' || signalMode === 'hazard') && blinkOn;

      opticMaterials.leftSignal.color.set(leftActive ? '#ff9d1a' : '#2c2218');
      opticMaterials.leftSignal.emissiveIntensity = leftActive ? 8.5 : 0;

      opticMaterials.rightSignal.color.set(rightActive ? '#ff9d1a' : '#2c2218');
      opticMaterials.rightSignal.emissiveIntensity = rightActive ? 8.5 : 0;
    } else if (signalWasActiveRef.current) {
      signalWasActiveRef.current = false;
      signalClockRef.current = 0;
      opticMaterials.leftSignal.color.set('#2c2218');
      opticMaterials.leftSignal.emissiveIntensity = 0;
      opticMaterials.rightSignal.color.set('#2c2218');
      opticMaterials.rightSignal.emissiveIntensity = 0;
    }
  }, -5);

  return (
    <group ref={vehicleRootRef}>
      {/* UNSPRUNG: All 4 Wheels, Tires, Rotors & Calipers Stay Grounded at Y=0 */}
      <primitive object={rigged.unsprungWrapper} />

      {/* SPRUNG CHASSIS: Lowers Smoothly with Air Suspension (Lights & Flames live in persistent VehicleLightRig!) */}
      <group ref={sprungRef}>
        <primitive object={rigged.sprungWrapper} />

        {/* Frameless Recessed OEM Instrument Dial Overlay (sits flush over the car's own gauges — NO extra box!) */}
        {rigged.clusterAnchor && cockpitCluster && (
          <group
            position={[rigged.clusterAnchor.x, rigged.clusterAnchor.y, rigged.clusterAnchor.z]}
            rotation={[0.12, Math.PI, 0]}
          >
            <mesh>
              <planeGeometry args={[rigged.clusterAnchor.width, rigged.clusterAnchor.height]} />
              <meshStandardMaterial
                map={cockpitCluster.texture}
                emissive="#ffffff"
                emissiveMap={cockpitCluster.texture}
                emissiveIntensity={engineRunning || angelEyesOn || headlightsOn ? 1.05 : 0.22}
                transparent
                alphaTest={0.03}
                polygonOffset
                polygonOffsetFactor={-2}
                roughness={0.28}
                metalness={0.12}
                toneMapped={false}
              />
            </mesh>
          </group>
        )}

        {/* Authentic Multi-Architecture Engine Bay Beneath Open Hood
            (Skip procedural overlay on GLBs that ship their own built-in 3D CAD engine bay!) */}
        {hoodOpen &&
          rigged.pivots.hoodPivot &&
          car.id !== 'g80-m3' &&
          car.id !== 'w124-500e' &&
          car.id !== 'w210-e55' &&
          car.id !== 'w211-e55' &&
          car.id !== 'rs6-c7' &&
          car.id !== 'supra-mk4' && (
            <BmwEngineBay
              car={car}
              hoodOpen={hoodOpen}
              engineRunning={engineRunning}
              bayScale={car.lengthMeters / 4.85}
            />
          )}

        {/* Carpeted BMW Trunk Compartment Beneath Open Trunk
            (G80 2025 & 1998 Supra RZ GLBs already include built-in trunk/hatch interiors!) */}
        {car.id !== 'g80-m3' && car.id !== 'supra-mk4' && (
          <TrunkCompartment
            trunkOpen={trunkOpen && Boolean(rigged.pivots.trunkPivot)}
            scale={car.lengthMeters / 4.85}
          />
        )}
      </group>
    </group>
  );
});
