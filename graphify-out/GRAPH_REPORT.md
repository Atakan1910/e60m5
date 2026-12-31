# Graph Report - 3de60  (2026-12-31)

## Corpus Check
- 102 files · ~223,402 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 58 file(s) not represented in the graph (top: .glb 55, (none) 2, .opus 1)
- WARNING: 58 of 179 files seen (32%) have no supported extractor and are missing from this graph entirely. It may look complete while representing only part of the codebase.

## Summary
- 1255 nodes · 3023 edges · 50 communities (46 shown, 4 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 44 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `b1198dd4`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- v10EngineAudio.ts
- vehiclePhysicsMath.ts
- react
- StudioOverlay.tsx
- GlbE60Model.tsx
- HighwayTraffic3D.tsx
- StudioScene.tsx
- StudioVenues.tsx
- BorusanSignage3D.tsx
- mountainRouteMath.ts
- ghostRecorderMath.ts
- MountainTrailVenue.tsx
- deploy.yml
- bmwFleet.ts
- useConfiguratorStore.ts
- BorusanShowroom.tsx
- DrivingVfx3D.tsx
- HighwayCourse
- spoilerRigMath.ts
- bmwCadProfiles.ts
- mountainTerrainMath.ts
- package.json
- auto-git-push.md
- BrandGaugeCluster.tsx
- ShowroomCharacter.tsx
- getPbrProps
- getCarById
- gameModeMath.ts
- compilerOptions
- pbrTextures.ts
- MountainRouteCourse
- compilerOptions
- splitGeometryByComponents
- angelEyesEffects.ts
- StudioOverlay
- tuningConfig.ts
- LruCarCache
- StudioWorld
- createF90IconHexDrlGeometries
- CameraRig
- signatureFrontOptics.ts
- gamepadInput.ts
- HomeGarageVenue.tsx
- MechanicShopVenue.tsx
- E60 M5 / Multi-Brand 3D WebGL Studio & Highway Simulator
- useConfiguratorStore
- tsconfig.json
- vercel.json
- isRoadDrivingMode

## God Nodes (most connected - your core abstractions)
1. `GlbE60Model` - 74 edges
2. `useConfiguratorStore` - 74 edges
3. `V10EngineAudio` - 45 edges
4. `MountainTrailVenue` - 44 edges
5. `three` - 37 edges
6. `getCarById()` - 35 edges
7. `react` - 35 edges
8. `getPbrProps()` - 34 edges
9. `vitest` - 30 edges
10. `StudioOverlay` - 28 edges

## Surprising Connections (you probably didn't know these)
- `WeatherEffects3DProps` --references--> `WeatherMode`  [EXTRACTED]
  src/scene/components/WeatherEffects3D.tsx → src/store/useConfiguratorStore.ts
- `RiggedCarAsset` --references--> `DynamicSpoilerPlacement`  [EXTRACTED]
  src/scene/GlbE60Model.tsx → src/scene/spoilerRigMath.ts
- `disposeRiggedCarAsset()` --calls--> `forgetPreloadedUrl()`  [EXTRACTED]
  src/scene/GlbE60Model.tsx → src/scene/carResourceCache.ts
- `GlbE60ModelProps` --references--> `BmwCarId`  [EXTRACTED]
  src/scene/GlbE60Model.tsx → src/config/bmwFleet.ts
- `DynamicSpoilerAttachment` --calls--> `buildSpoilerGeometryBundle()`  [EXTRACTED]
  src/scene/GlbE60Model.tsx → src/scene/spoilerRigMath.ts

## Import Cycles
- None detected.

## Communities (50 total, 4 thin omitted)

### Community 0 - "v10EngineAudio.ts"
Cohesion: 0.06
Nodes (28): computeE60BusGain(), computeEngineFiringFrequency(), computeRoadAudioMix(), computeSampleBandMix(), computeV10FiringFrequency(), createSaturationCurve(), DEFAULT_DRIVETRAIN, DrivingPhysicsOptions (+20 more)

### Community 1 - "vehiclePhysicsMath.ts"
Cohesion: 0.06
Nodes (46): CarDrivetrainSpec, TunedPerformanceSpec, activeHighwayCourse, RoadCurveSample, WorldRoadQuery, RoadSurfaceType, activeTopSpeedCourse, createEmptyDragyBest() (+38 more)

### Community 2 - "react"
Cohesion: 0.10
Nodes (36): react, @react-three/fiber, stepEngineRpm(), ShowroomBrandGroup, StaticDialProps, BmwCarSpec, getCarPaintById(), getPaintById() (+28 more)

### Community 3 - "StudioOverlay.tsx"
Cohesion: 0.08
Nodes (36): CarSilhouetteSvg, WatermarkIcon, WatermarkIconName, WatermarkIconProps, CONTROL_SHORTCUTS, DrawerId, DrivableMapId, DRIVE_MAP_OPTIONS (+28 more)

### Community 4 - "GlbE60Model.tsx"
Cohesion: 0.09
Nodes (41): getSuspensionStiffnessMult(), getWheelSizeScale(), evaluateAngelEyesEffect(), computeAckermannWheelSteerY(), isBrakeRotorMaterialOrMesh(), isSplittableOpticMesh(), CockpitClusterController, evaluateBrakeRotorGlow() (+33 more)

### Community 5 - "HighwayTraffic3D.tsx"
Cohesion: 0.11
Nodes (29): BuiltTrafficTemplate, getOrBuildTrafficTemplate(), getTrafficAncestorPath(), HighwayTraffic3D, SharedTrafficGeos, TrafficGlbErrorBoundary, TrafficGlbVisual(), trafficTemplateCache (+21 more)

### Community 6 - "StudioScene.tsx"
Cohesion: 0.04
Nodes (53): cachedDriveMapPreviews, CANVAS_CAMERA_CONFIG, CANVAS_DPR, CANVAS_GL_CONFIG, CANVAS_STYLE, _chaseLookScratch, _chasePosScratch, DriveMapPreviewId (+45 more)

### Community 7 - "StudioVenues.tsx"
Cohesion: 0.06
Nodes (61): MountainTrailVenueProps, buildConcreteBumpTexture(), buildConcreteRoughnessTexture(), buildConcreteTexture(), buildCurveChevronTexture(), buildExitCountdownTexture(), buildHazardStripeTexture(), buildHighwayGantryTexture() (+53 more)

### Community 8 - "BorusanSignage3D.tsx"
Cohesion: 0.12
Nodes (13): ARCHITECTURAL_GLYPHS, BmwDealershipPylon3DProps, BmwRoundel3DProps, BorusanFasciaSign3DProps, brushedMetalTexCache, buildChannelTextGeometries(), BuiltChannelText, ChannelLetterText3D() (+5 more)

### Community 9 - "mountainRouteMath.ts"
Cohesion: 0.10
Nodes (28): BranchSide, createMulberry32(), getMountainZoneAtS(), getOutsideCurveSide(), HANDCRAFTED_MOUNTAIN_BLUEPRINT, isInsideMountainTunnel(), isSharpMountainCurve(), lowerBoundByS() (+20 more)

### Community 10 - "ghostRecorderMath.ts"
Cohesion: 0.11
Nodes (26): GhostCarStage, activeGhostPlayback, activeGhostRecorder, base64ToBytes(), bytesToBase64(), clampI16(), CompactGhostPayload, computeGhostDistanceFade() (+18 more)

### Community 11 - "MountainTrailVenue.tsx"
Cohesion: 0.05
Nodes (62): applyFoliageWindRimShader(), applySlopeTerrainShader(), BIOME_TINTS_LEFT, BIOME_TINTS_RIGHT, buildAlpineChevronTexture(), buildAlpinePeakGeometry(), buildCenterDashTexture(), buildCheckeredFlagTexture() (+54 more)

### Community 12 - "deploy.yml"
Cohesion: 0.07
Nodes (31): runs-on, steps, concurrency, cancel-in-progress, group, environment, needs, runs-on (+23 more)

### Community 13 - "bmwFleet.ts"
Cohesion: 0.05
Nodes (60): vitest, BRAND_COUNTRY_THEMES, BRAND_ORDER, BrandCountryTheme, FRANCE_THEME, GERMANY_THEME, getBrandCountryTheme(), getShowroomBrandKey() (+52 more)

### Community 14 - "useConfiguratorStore.ts"
Cohesion: 0.07
Nodes (41): BmwCarId, ANGEL_EYE_PRESETS, AngelEyePreset, CAMERA_PRESETS, CameraPreset, CameraViewId, PAINT_OPTIONS, PaintId (+33 more)

### Community 15 - "BorusanShowroom.tsx"
Cohesion: 0.22
Nodes (17): borusanAsphaltCache, _borusanDummy, BorusanShowroom, BorusanShowroomProps, buildAsphaltBumpTexture(), buildAsphaltRoughnessTexture(), buildAsphaltTexture(), buildBannerTexture() (+9 more)

### Community 16 - "DrivingVfx3D.tsx"
Cohesion: 0.10
Nodes (14): DrivingVfx3D, _dummy, getExhaustTipXs(), getSkidMarkTexture(), getSmokePuffTexture(), _smokeColorScratch, _zeroMatrix, BrakeRotorGlow (+6 more)

### Community 17 - "HighwayCourse"
Cohesion: 0.10
Nodes (17): AUTOBAHN_CURVE_KINDS, AUTOBAHN_MAX_CURVATURE, AUTOBAHN_MAX_GRADE, cornerEnvelope(), CourseProfile, createMulberry32(), evaluateSegmentCurvature(), evaluateSegmentGrade() (+9 more)

### Community 18 - "spoilerRigMath.ts"
Cohesion: 0.13
Nodes (23): SpoilerAnchorOverride, SpoilerMountType, SpoilerId, buildCenterProfile(), buildSpoilerGeometryBundle(), makeEndplate(), clamp(), collectMeshes() (+15 more)

### Community 19 - "bmwCadProfiles.ts"
Cohesion: 0.14
Nodes (19): classifyBmwDoorComponent(), classifyBmwOpticComponent(), classifyG80Attachment(), classifyG80OpticPath(), createF10LciHeadlightGeometries(), createF80CoronaRingGeometry(), G80AttachmentRole, G80OpticRole (+11 more)

### Community 20 - "mountainTerrainMath.ts"
Cohesion: 0.11
Nodes (23): MOUNTAIN_ROUTE_LENGTH_M, BIOME_CLIFF_RISE_M, BIOME_VALLEY_DROP_M, BiomeBlendResult, _blendScratch, evaluateBankedRoadEdgeY(), evaluateMountainShoulderSlopeDelta(), getMountainBiomeBlend() (+15 more)

### Community 21 - "package.json"
Cohesion: 0.05
Nodes (48): dependencies, postprocessing@^6.37.4, react@^19.1.0, @react-three/drei@^10.0.8, @react-three/fiber@^9.1.2, @react-three/postprocessing@^3.0.4, three@^0.176.0, zustand@^5.0.5 (+40 more)

### Community 23 - "BrandGaugeCluster.tsx"
Cohesion: 0.33
Nodes (19): AudiRsVirtualCockpitStatic, BmwMGaugeStatic, BrandGaugeCluster, BUGATTI_TICKS, BugattiGaugeStatic, describeArc(), FerrariGaugeStatic, JdmTurboGaugeStatic (+11 more)

### Community 24 - "ShowroomCharacter.tsx"
Cohesion: 0.22
Nodes (10): three, getSeatPreset(), DriverErrorBoundary, DriverModelMesh(), ShowroomCharacter, trimGeometryBelowY(), batchRigidGroupByMaterial(), visit() (+2 more)

### Community 25 - "getPbrProps"
Cohesion: 0.40
Nodes (5): TrafficVehicleVisual(), InteriorCabin(), InteriorCabinProps, getPbrNormalScale(), getPbrProps()

### Community 26 - "getCarById"
Cohesion: 0.13
Nodes (7): react-dom@^19.1.0, react-dom, App(), v10Audio, Props, State, WebGLErrorBoundary

### Community 27 - "gameModeMath.ts"
Cohesion: 0.18
Nodes (15): createInitialDriftState(), createInitialTimeAttackState(), DriftChallengeState, _driftStepResult, finalizeDriftScore(), GAME_MODE_META, getSectorBoundaries(), readBestDriftScore() (+7 more)

### Community 28 - "compilerOptions"
Cohesion: 0.10
Nodes (19): compilerOptions, allowImportingTsExtensions, jsx, lib, module, moduleDetection, moduleResolution, noEmit (+11 more)

### Community 29 - "pbrTextures.ts"
Cohesion: 0.15
Nodes (19): buildTextureSet(), buildTileableNoiseGrid(), clampByte(), classifySurfaceKind(), computeHeightField(), createCanvasPair(), createSeededRng(), getPbrTextureSet() (+11 more)

### Community 30 - "MountainRouteCourse"
Cohesion: 0.23
Nodes (5): quinticSmooth(), RoadWorldProjection, UpcomingCurveAlert, cornerEnvelope(), MountainRouteCourse

### Community 31 - "compilerOptions"
Cohesion: 0.11
Nodes (17): compilerOptions, allowImportingTsExtensions, lib, module, moduleDetection, moduleResolution, noEmit, noFallthroughCasesInSwitch (+9 more)

### Community 32 - "splitGeometryByComponents"
Cohesion: 1.00
Nodes (3): splitGeometryByComponents(), find(), union()

### Community 33 - "angelEyesEffects.ts"
Cohesion: 0.18
Nodes (11): ANGEL_EYES_EFFECTS, AngelEyesEffectId, AngelEyesEffectSpec, getAngelEyesEffectLabel(), M_DEEP_BLUE, M_LIGHT_BLUE, M_RED, POLICE_BLUE (+3 more)

### Community 34 - "StudioOverlay"
Cohesion: 0.14
Nodes (21): lucide-react@^0.511.0, lucide-react, BrandEmblemSvg, PhysicsDebugHud, DriveMapPickerModal, DrivePauseMenu, getCarCategoryTag(), HighwayTopPill (+13 more)

### Community 37 - "tuningConfig.ts"
Cohesion: 0.15
Nodes (13): computeTunedPerformance(), GEAR_RATIO_OPTIONS, isFactoryTurboLayout(), PAINT_FINISH_OPTIONS, SPOILER_OPTIONS, SUSPENSION_STIFFNESS_OPTIONS, TUNING_STAGES, TuningModifierOptions (+5 more)

### Community 38 - "LruCarCache"
Cohesion: 0.20
Nodes (4): forgetPreloadedUrl(), LruCarCache, preloadedUrls, requestGlbPreload()

### Community 39 - "StudioWorld"
Cohesion: 0.18
Nodes (11): AtmosphericSkyDome, PerfStatsBridge, PhotoCaptureBridge, RendererQualityBridge, SceneAtmosphere, StudioEnvironment, StudioPostProcessing, StudioScene (+3 more)

### Community 40 - "createF90IconHexDrlGeometries"
Cohesion: 1.00
Nodes (3): createF90IconHexDrlGeometries(), pt(), zLens()

### Community 41 - "CameraRig"
Cohesion: 0.32
Nodes (8): getCameraPreset(), CameraRig, computeSeatedLookOffset(), computeSeatedWorldEye(), computeVehiclePointWorld(), getMenuCameraPose(), lerpAngle(), shortestAngleDiff()

### Community 42 - "signatureFrontOptics.ts"
Cohesion: 0.29
Nodes (6): buildSignatureFrontOptics(), getFallbackLampBounds(), LampBoxBounds, needsSignatureFrontOptics(), SIGNATURE_DRL_CARS, SignatureFrontOpticsResult

### Community 43 - "gamepadInput.ts"
Cohesion: 0.40
Nodes (4): applyAnalogDeadzone(), GamepadDrivePoller, GamepadDriveSnapshot, sharedGamepadPoller

### Community 44 - "HomeGarageVenue.tsx"
Cohesion: 0.26
Nodes (12): buildHomeGarageBumpTexture(), buildHomeGarageFloorTexture(), buildHomeGarageRoughnessTexture(), buildHomeGarageWallTexture(), buildPegboardTexture(), buildSectionalDoorTexture(), cachedGarageTex(), _dummy (+4 more)

### Community 45 - "MechanicShopVenue.tsx"
Cohesion: 0.26
Nodes (12): buildRollupShutterTexture(), buildShopFloorBumpTexture(), buildShopFloorRoughnessTexture(), buildShopFloorTexture(), buildShopSignTexture(), buildShopWallTexture(), cachedShopTex(), _dummy (+4 more)

### Community 46 - "E60 M5 / Multi-Brand 3D WebGL Studio & Highway Simulator"
Cohesion: 0.40
Nodes (4): E60 M5 / Multi-Brand 3D WebGL Studio & Highway Simulator, Kurulum ve Doğrulama, Teknoloji Yığını, Öne Çıkan Özellikler

### Community 47 - "useConfiguratorStore"
Cohesion: 0.14
Nodes (17): DragyHud, formatSec(), PerfMonitorHud, TR_INT, ShowroomTopActions, getSoftVehicleShadowTexture(), GroundContactShadow, GroundContactShadowProps (+9 more)

### Community 55 - "isRoadDrivingMode"
Cohesion: 0.48
Nodes (6): buildSeeds(), DropSeed, RainSystem(), SnowSystem(), WeatherEffects3D, WeatherEffects3DProps

## Knowledge Gaps
- **4 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `three` connect `ShowroomCharacter.tsx` to `react`, `GlbE60Model.tsx`, `HighwayTraffic3D.tsx`, `StudioScene.tsx`, `StudioVenues.tsx`, `BorusanSignage3D.tsx`, `ghostRecorderMath.ts`, `MountainTrailVenue.tsx`, `bmwFleet.ts`, `BorusanShowroom.tsx`, `DrivingVfx3D.tsx`, `spoilerRigMath.ts`, `bmwCadProfiles.ts`, `mountainTerrainMath.ts`, `package.json`, `pbrTextures.ts`, `angelEyesEffects.ts`, `signatureFrontOptics.ts`, `HomeGarageVenue.tsx`, `MechanicShopVenue.tsx`, `useConfiguratorStore`, `isRoadDrivingMode`?**
  _High betweenness centrality (0.082) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `GlbE60Model` (e.g. with `.get()` and `.set()`) actually correct?**
  _`GlbE60Model` has 2 INFERRED edges - model-reasoned connections that need verification._
- **Should `v10EngineAudio.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.06317907444668008 - nodes in this community are weakly interconnected._
- **Why does `react` connect `react` to `StudioOverlay.tsx`, `GlbE60Model.tsx`, `HighwayTraffic3D.tsx`, `StudioScene.tsx`, `StudioVenues.tsx`, `BorusanSignage3D.tsx`, `ghostRecorderMath.ts`, `MountainTrailVenue.tsx`, `bmwFleet.ts`, `BorusanShowroom.tsx`, `DrivingVfx3D.tsx`, `package.json`, `BrandGaugeCluster.tsx`, `ShowroomCharacter.tsx`, `getCarById`, `StudioOverlay`, `HomeGarageVenue.tsx`, `MechanicShopVenue.tsx`, `useConfiguratorStore`, `isRoadDrivingMode`?**
  _High betweenness centrality (0.064) - this node is a cross-community bridge._
- **Are the 14 inferred relationships involving `MountainTrailVenue` (e.g. with `buildAlpineChevronTexture()` and `buildCenterDashTexture()`) actually correct?**
  _`MountainTrailVenue` has 14 INFERRED edges - model-reasoned connections that need verification._
- **Should `vehiclePhysicsMath.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.0576271186440678 - nodes in this community are weakly interconnected._
- **Why does `useConfiguratorStore` connect `useConfiguratorStore` to `react`, `StudioOverlay.tsx`, `GlbE60Model.tsx`, `HighwayTraffic3D.tsx`, `StudioScene.tsx`, `StudioVenues.tsx`, `ghostRecorderMath.ts`, `MountainTrailVenue.tsx`, `bmwFleet.ts`, `useConfiguratorStore.ts`, `DrivingVfx3D.tsx`, `spoilerRigMath.ts`, `BrandGaugeCluster.tsx`, `ShowroomCharacter.tsx`, `getCarById`, `gameModeMath.ts`, `StudioOverlay`, `StudioWorld`, `CameraRig`, `isRoadDrivingMode`?**
  _High betweenness centrality (0.056) - this node is a cross-community bridge._