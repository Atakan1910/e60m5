import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useGLTF } from '@react-three/drei';
import {
  Activity,
  Armchair,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  Bell,
  Building2,
  Camera,
  CarFront,
  ChevronLeft,
  ChevronRight,
  CloudRain,
  Disc,
  DoorOpen,
  Download,
  Flame,
  Gauge,
  Lamp,
  LogOut,
  MapPin,
  Moon,
  Power,
  Route,
  RotateCw,
  SlidersHorizontal,
  Snowflake,
  Sparkles,
  Sun,
  TriangleAlert,
  Trophy,
  Upload,
  Volume2,
  Warehouse,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import {
  BMW_FLEET,
  getCarBrand,
  getCarById,
  getCarPaintById,
  type BmwSeriesGroup,
} from '../config/bmwFleet';
import { getCarDrivetrain } from '../config/carDrivetrains';
import {
  PAINT_FINISH_OPTIONS,
  TUNING_STAGES,
  WINDOW_TINT_OPTIONS,
  computeTunedPerformance,
} from '../config/tuningConfig';
import {
  ANGEL_EYE_PRESETS,
  CAMERA_PRESETS,
  SEAT_PRESETS,
  SUSPENSION_PRESETS,
  WHEEL_OPTIONS,
  getSeatPreset,
} from '../config/e60Config';
import {
  areAnyDoorsOpen,
  useConfiguratorStore,
  type DrivingMode,
  type VenueId,
  type WeatherMode,
} from '../store/useConfiguratorStore';
import {
  ANGEL_EYES_EFFECTS,
  getAngelEyesEffectLabel,
} from '../scene/angelEyesEffects';
import { v10Audio } from '../audio/v10EngineAudio';
import { requestGlbPreload } from '../scene/carResourceCache';
import { BrandGaugeCluster } from './BrandGaugeCluster';

/** Isolated 20-Hz telemetry badge so StudioOverlay (1,500+ lines) NEVER re-renders on RPM/speed ticks! */
const LiveDriveStatusPill = memo(function LiveDriveStatusPill() {
  const drivingMode = useConfiguratorStore((s) => s.drivingMode);
  const speedKmh = useConfiguratorStore((s) => s.speedKmh);
  const gear = useConfiguratorStore((s) => s.gear);
  if (drivingMode === 'static') return null;
  return (
    <span className="status-mini-pill live-drive">
      {drivingMode === 'dyno' ? 'DYNO' : 'OTOYOL'} · {speedKmh} KM/H · {gear > 0 ? `V${gear}` : 'N'}
    </span>
  );
});

/** Isolated Highway MAKAS Combo Score, Record & Floating Near-Miss Toast */
const MakasHudOverlay = memo(function MakasHudOverlay() {
  const drivingMode = useConfiguratorStore((s) => s.drivingMode);
  const crashed = useConfiguratorStore((s) => s.crashed);
  const photoMode = useConfiguratorStore((s) => s.photoMode);
  const makasScore = useConfiguratorStore((s) => s.makasScore);
  const makasCombo = useConfiguratorStore((s) => s.makasCombo);
  const bestMakasScore = useConfiguratorStore((s) => s.bestMakasScore);
  const makasToast = useConfiguratorStore((s) => s.makasToast);
  const [visibleToastId, setVisibleToastId] = useState<number | null>(null);

  useEffect(() => {
    if (!makasToast) return;
    setVisibleToastId(makasToast.id);
    const timer = window.setTimeout(() => {
      setVisibleToastId((cur) => (cur === makasToast.id ? null : cur));
    }, 1750);
    return () => window.clearTimeout(timer);
  }, [makasToast]);

  if (drivingMode !== 'highway' || crashed || photoMode) return null;

  return (
    <div className="makas-hud-dock" aria-live="polite">
      <div className="makas-score-bar">
        <div className="makas-stat">
          <span className="makas-stat-label">MAKAS SKOR</span>
          <span className="makas-stat-val">{TR_INT_FMT.format(makasScore)}</span>
        </div>
        {makasCombo > 0 && (
          <span className="makas-combo-pill">x{makasCombo} KOMBO</span>
        )}
        <div className="makas-stat">
          <span className="makas-stat-label">
            <Trophy size={10} style={{ marginRight: 3, verticalAlign: 'middle' }} />
            REKOR
          </span>
          <span className="makas-stat-val record">{TR_INT_FMT.format(bestMakasScore)}</span>
        </div>
      </div>

      {makasToast && visibleToastId === makasToast.id && (
        <div key={makasToast.id} className="makas-toast">
          <span className="makas-toast-title">MAKAS x{makasToast.combo}!</span>
          <span className="makas-toast-pts">+{makasToast.points}</span>
          <span className="makas-toast-sub">{makasToast.label}</span>
        </div>
      )}
    </div>
  );
});

const TR_INT_FMT = new Intl.NumberFormat('tr-TR');

/** Isolated 20-Hz RPM readout & progress bar inside the engine audio card */
const EngineRpmBar = memo(function EngineRpmBar({ redlineRpm }: { redlineRpm: number }) {
  const rpm = useConfiguratorStore((s) => s.rpm);
  const rpmPercent = Math.min(100, (rpm / Math.max(redlineRpm, 1)) * 100);
  return (
    <>
      <div className="rpm-readout">
        <span className="rpm-value">{TR_INT_FMT.format(rpm)} RPM</span>
        <span className="rpm-max">MAX {TR_INT_FMT.format(redlineRpm)}</span>
      </div>
      <div className="rpm-bar-track" aria-hidden="true">
        <div className="rpm-bar-fill" style={{ width: `${rpmPercent}%` }} />
      </div>
    </>
  );
});

/** Isolated engine Start / Gas / Brake buttons so pressing W or S never re-renders the entire panel! */
const EnginePedalControls = memo(function EnginePedalControls({
  engineCode,
  onEngineToggle,
}: {
  engineCode: string;
  onEngineToggle: () => void;
}) {
  const engineRunning = useConfiguratorStore((s) => s.engineRunning);
  const revving = useConfiguratorStore((s) => s.revving);
  const braking = useConfiguratorStore((s) => s.braking);
  const setRevving = useConfiguratorStore((s) => s.setRevving);
  const setBraking = useConfiguratorStore((s) => s.setBraking);

  return (
    <>
      <div className="engine-btn-row">
        <button
          type="button"
          className={`btn-start ${engineRunning ? 'running' : ''}`}
          onClick={onEngineToggle}
        >
          <Power size={15} />
          <span>{engineRunning ? 'Stop' : `Start ${engineCode}`}</span>
        </button>
        <button
          type="button"
          className={`btn-rev ${revving ? 'revving' : ''}`}
          disabled={!engineRunning}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture?.(e.pointerId);
            setRevving(true);
          }}
          onPointerUp={(e) => {
            if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
            setRevving(false);
          }}
          onLostPointerCapture={() => setRevving(false)}
          onPointerCancel={() => setRevving(false)}
          title="Basılı tut veya W / Space tuşuna bas"
        >
          <Flame size={15} />
          <span>Gaz Ver</span>
        </button>
      </div>

      <button
        type="button"
        className={`btn-brake ${braking ? 'braking' : ''}`}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture?.(e.pointerId);
          setBraking(true);
        }}
        onPointerUp={(e) => {
          if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
          setBraking(false);
        }}
        onLostPointerCapture={() => setBraking(false)}
        onPointerCancel={() => setBraking(false)}
        title="Basılı tut veya S / Aşağı Ok tuşuna bas (tüm araçlarda fren & stop lambaları)"
      >
        <Disc size={15} />
        <span>Fren (S)</span>
      </button>
    </>
  );
});

/** Isolated Highway & Dyno floating controls dock so rapid A/D/W/S inputs never re-render StudioOverlay! */
const HighwayDriveDock = memo(function HighwayDriveDock({
  onSelektor,
  onHorn,
}: {
  onSelektor: () => void;
  onHorn: () => void;
}) {
  const drivingMode = useConfiguratorStore((s) => s.drivingMode);
  const crashed = useConfiguratorStore((s) => s.crashed);
  const engineRunning = useConfiguratorStore((s) => s.engineRunning);
  const revving = useConfiguratorStore((s) => s.revving);
  const braking = useConfiguratorStore((s) => s.braking);
  const steerDir = useConfiguratorStore((s) => s.steerDir);
  const setRevving = useConfiguratorStore((s) => s.setRevving);
  const setBraking = useConfiguratorStore((s) => s.setBraking);
  const setSteerDir = useConfiguratorStore((s) => s.setSteerDir);

  if (drivingMode === 'static' || crashed) return null;

  return (
    <div
      className="drive-controls-dock"
      role="group"
      aria-label="Sürüş kontrolleri: direksiyon, fren ve gaz"
    >
      {drivingMode === 'highway' && (
        <button
          type="button"
          className={`drive-ctrl-btn ${steerDir === 1 ? 'active' : ''}`}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture?.(e.pointerId);
            setSteerDir(1);
          }}
          onPointerUp={(e) => {
            if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
            setSteerDir(0);
          }}
          onLostPointerCapture={() => setSteerDir(0)}
          onPointerCancel={() => setSteerDir(0)}
          title="Sola Dön (A veya Sol Ok)"
        >
          <ArrowLeft size={15} />
          <span>Sol</span>
          <kbd>A</kbd>
        </button>
      )}
      <button
        type="button"
        className={`drive-ctrl-btn drive-brake-btn ${braking ? 'active' : ''}`}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture?.(e.pointerId);
          setBraking(true);
        }}
        onPointerUp={(e) => {
          if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
          setBraking(false);
        }}
        onLostPointerCapture={() => setBraking(false)}
        onPointerCancel={() => setBraking(false)}
        title="Fren (S veya Aşağı Ok)"
      >
        <Disc size={15} />
        <span>Fren</span>
        <kbd>S</kbd>
      </button>
      <button
        type="button"
        className={`drive-ctrl-btn drive-gas-btn ${revving && !braking ? 'active' : ''}`}
        disabled={!engineRunning}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture?.(e.pointerId);
          setRevving(true);
        }}
        onPointerUp={(e) => {
          if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
          setRevving(false);
        }}
        onLostPointerCapture={() => setRevving(false)}
        onPointerCancel={() => setRevving(false)}
        title="Gaz Ver (W, Yukarı Ok veya Space)"
      >
        <Flame size={15} />
        <span>Gaz</span>
        <kbd>W</kbd>
      </button>
      {drivingMode === 'highway' && (
        <>
          <button
            type="button"
            className="drive-ctrl-btn drive-selektor-btn"
            onClick={onSelektor}
            title="Selektör Çak (F) — Öndeki araca yol verdir!"
          >
            <Sparkles size={14} />
            <span>Selektör</span>
            <kbd>F</kbd>
          </button>
          <button
            type="button"
            className="drive-ctrl-btn"
            onClick={onHorn}
            title="Korna Çal (H)"
          >
            <Bell size={14} />
            <kbd>H</kbd>
          </button>
          <button
            type="button"
            className={`drive-ctrl-btn ${steerDir === -1 ? 'active' : ''}`}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture?.(e.pointerId);
              setSteerDir(-1);
            }}
            onPointerUp={(e) => {
              if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
              setSteerDir(0);
            }}
            onLostPointerCapture={() => setSteerDir(0)}
            onPointerCancel={() => setSteerDir(0)}
            title="Sağa Dön (D veya Sağ Ok)"
          >
            <span>Sağ</span>
            <kbd>D</kbd>
            <ArrowRight size={15} />
          </button>
        </>
      )}
    </div>
  );
});

const SERIES_TABS: { id: BmwSeriesGroup; label: string; wide?: boolean }[] = [
  { id: '3_4', label: 'M3 (6)' },
  { id: '5', label: 'M5 (4)' },
  { id: 'bmw_csl', label: 'M Coupe (4)' },
  { id: 'mb_e', label: 'E-Serisi (6)' },
  { id: 'mb_amg', label: 'AMG (4)' },
  { id: 'audi_rs6', label: 'RS6 (4)' },
  { id: 'porsche_911', label: '911 (5)' },
  { id: 'jdm', label: 'JDM (6)' },
  { id: 'tr_icons', label: 'TR Efsane (4)' },
  { id: 'super_hyper', label: 'Süper & Muscle (5)', wide: true },
];

const VENUE_OPTIONS: { id: VenueId; label: string }[] = [
  { id: 'borusan', label: 'Borusan' },
  { id: 'parking', label: 'Otopark' },
  { id: 'highway', label: 'Otoyol' },
  { id: 'dyno', label: 'Dyno' },
  { id: 'studio', label: 'Stüdyo' },
];

const AMBIENT_PRESETS = [
  { id: 'ice', name: 'Buz Mavisi', hex: '#38a3ff' },
  { id: 'red', name: 'Kırmızı', hex: '#ff243c' },
  { id: 'amber', name: 'Amber', hex: '#ff8c1a' },
  { id: 'emerald', name: 'Zümrüt', hex: '#10b981' },
  { id: 'violet', name: 'Mor', hex: '#a855f7' },
  { id: 'warm', name: 'Sıcak Beyaz', hex: '#ffe2b0' },
];

export function StudioOverlay() {
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false);

  const activeCarId = useConfiguratorStore((s) => s.activeCarId);
  const paintId = useConfiguratorStore((s) => s.paintId);
  const paintFinish = useConfiguratorStore((s) => s.paintFinish);
  const customPaintHex = useConfiguratorStore((s) => s.customPaintHex);
  const windowTint = useConfiguratorStore((s) => s.windowTint);
  const wheelId = useConfiguratorStore((s) => s.wheelId);
  const tuningStage = useConfiguratorStore((s) => s.tuningStage);
  const varexOpen = useConfiguratorStore((s) => s.varexOpen);
  const photoMode = useConfiguratorStore((s) => s.photoMode);
  const nightMode = useConfiguratorStore((s) => s.nightMode);
  const qualityMode = useConfiguratorStore((s) => s.qualityMode);
  const rideHeightMm = useConfiguratorStore((s) => s.rideHeightMm);
  const angelEyesOn = useConfiguratorStore((s) => s.angelEyesOn);
  const angelEyesColor = useConfiguratorStore((s) => s.angelEyesColor);
  const angelEyesEffect = useConfiguratorStore((s) => s.angelEyesEffect);
  const headlightsOn = useConfiguratorStore((s) => s.headlightsOn);
  const signalMode = useConfiguratorStore((s) => s.signalMode);
  const ambientLightOn = useConfiguratorStore((s) => s.ambientLightOn);
  const ambientLightColor = useConfiguratorStore((s) => s.ambientLightColor);
  const venueId = useConfiguratorStore((s) => s.venueId);
  const weatherMode = useConfiguratorStore((s) => s.weatherMode);
  const drivingMode = useConfiguratorStore((s) => s.drivingMode);
  const crashed = useConfiguratorStore((s) => s.crashed);
  const crashInfo = useConfiguratorStore((s) => s.crashInfo);
  const exhaustFlamesOn = useConfiguratorStore((s) => s.exhaustFlamesOn);
  const showGaugeCluster = useConfiguratorStore((s) => s.showGaugeCluster);
  const hoodOpen = useConfiguratorStore((s) => s.hoodOpen);
  const trunkOpen = useConfiguratorStore((s) => s.trunkOpen);
  const doors = useConfiguratorStore((s) => s.doors);
  const cameraView = useConfiguratorStore((s) => s.cameraView);
  const seatedSeat = useConfiguratorStore((s) => s.seatedSeat);
  const showroomTour = useConfiguratorStore((s) => s.showroomTour);
  const engineRunning = useConfiguratorStore((s) => s.engineRunning);
  const volume = useConfiguratorStore((s) => s.volume);
  const customAudioName = useConfiguratorStore((s) => s.customAudioName);
  const glbName = useConfiguratorStore((s) => s.glbName);
  const glbReport = useConfiguratorStore((s) => s.glbReport);
  const glbError = useConfiguratorStore((s) => s.glbError);

  const selectCar = useConfiguratorStore((s) => s.selectCar);
  const setPaintId = useConfiguratorStore((s) => s.setPaintId);
  const setPaintFinish = useConfiguratorStore((s) => s.setPaintFinish);
  const setCustomPaintHex = useConfiguratorStore((s) => s.setCustomPaintHex);
  const setWindowTint = useConfiguratorStore((s) => s.setWindowTint);
  const setWheelId = useConfiguratorStore((s) => s.setWheelId);
  const setTuningStage = useConfiguratorStore((s) => s.setTuningStage);
  const toggleVarex = useConfiguratorStore((s) => s.toggleVarex);
  const triggerSelektorFlash = useConfiguratorStore((s) => s.triggerSelektorFlash);
  const togglePhotoMode = useConfiguratorStore((s) => s.togglePhotoMode);
  const setPhotoMode = useConfiguratorStore((s) => s.setPhotoMode);
  const toggleNightMode = useConfiguratorStore((s) => s.toggleNightMode);
  const setQualityMode = useConfiguratorStore((s) => s.setQualityMode);
  const setRideHeightMm = useConfiguratorStore((s) => s.setRideHeightMm);
  const setAngelEyesOn = useConfiguratorStore((s) => s.setAngelEyesOn);
  const setAngelEyesColor = useConfiguratorStore((s) => s.setAngelEyesColor);
  const setAngelEyesEffect = useConfiguratorStore((s) => s.setAngelEyesEffect);
  const toggleHeadlights = useConfiguratorStore((s) => s.toggleHeadlights);
  const setSignalMode = useConfiguratorStore((s) => s.setSignalMode);
  const setAmbientLightOn = useConfiguratorStore((s) => s.setAmbientLightOn);
  const setAmbientLightColor = useConfiguratorStore((s) => s.setAmbientLightColor);
  const setVenueId = useConfiguratorStore((s) => s.setVenueId);
  const setWeatherMode = useConfiguratorStore((s) => s.setWeatherMode);
  const setDrivingMode = useConfiguratorStore((s) => s.setDrivingMode);
  const restartHighway = useConfiguratorStore((s) => s.restartHighway);
  const toggleExhaustFlames = useConfiguratorStore((s) => s.toggleExhaustFlames);
  const toggleGaugeCluster = useConfiguratorStore((s) => s.toggleGaugeCluster);
  const toggleHood = useConfiguratorStore((s) => s.toggleHood);
  const toggleTrunk = useConfiguratorStore((s) => s.toggleTrunk);
  const toggleDoor = useConfiguratorStore((s) => s.toggleDoor);
  const toggleAllDoors = useConfiguratorStore((s) => s.toggleAllDoors);
  const setCameraView = useConfiguratorStore((s) => s.setCameraView);
  const setSeatedSeat = useConfiguratorStore((s) => s.setSeatedSeat);
  const toggleShowroomTour = useConfiguratorStore((s) => s.toggleShowroomTour);
  const setEngineRunning = useConfiguratorStore((s) => s.setEngineRunning);
  const setRevving = useConfiguratorStore((s) => s.setRevving);
  const setBraking = useConfiguratorStore((s) => s.setBraking);
  const setSteerDir = useConfiguratorStore((s) => s.setSteerDir);
  const setVolume = useConfiguratorStore((s) => s.setVolume);
  const setCustomAudioName = useConfiguratorStore((s) => s.setCustomAudioName);
  const setGlbModel = useConfiguratorStore((s) => s.setGlbModel);
  const setGlbReport = useConfiguratorStore((s) => s.setGlbReport);
  const setGlbError = useConfiguratorStore((s) => s.setGlbError);

  const handleGlbFile = (file: File | undefined) => {
    if (!file) return;
    if (!/\.(glb|gltf)$/i.test(file.name)) {
      setGlbError('Lütfen .glb veya .gltf formatında bir 3D E60 modeli seçin.');
      return;
    }
    const prevUrl = useConfiguratorStore.getState().glbUrl;
    if (prevUrl && prevUrl.startsWith('blob:')) {
      URL.revokeObjectURL(prevUrl);
    }
    const objectUrl = URL.createObjectURL(file);
    setGlbModel(objectUrl, file.name);
  };

  const handleClearGlb = () => {
    const prevUrl = useConfiguratorStore.getState().glbUrl;
    if (prevUrl && prevUrl.startsWith('blob:')) {
      URL.revokeObjectURL(prevUrl);
    }
    setGlbModel(null, null);
    setGlbReport(null);
  };

  const handleAudioFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      await v10Audio.loadCustomAudioFile(file);
      setCustomAudioName(file.name);
      setGlbError(null);
    } catch {
      setGlbError('Ses dosyası çözümlenemedi. MP3 veya WAV dosyası deneyin.');
    }
  };

  const activeCar = getCarById(activeCarId);
  const activeDrivetrain = getCarDrivetrain(activeCar.id);
  const tunedPerf = useMemo(
    () => computeTunedPerformance(activeCar, activeDrivetrain, tuningStage),
    [activeCar, activeDrivetrain, tuningStage],
  );
  const activeBrand = getCarBrand(activeCar);
  const [seriesTab, setSeriesTab] = useState<BmwSeriesGroup>(activeCar.seriesGroup);
  const activePaint = getCarPaintById(activeCar, paintId);
  const anyDoorOpen = areAnyDoorsOpen(doors);
  const isCoupe = activeCar.bodyStyle === 'coupe';
  const fleetInSeries = BMW_FLEET.filter((c) => c.seriesGroup === seriesTab);

  const preloadByUrl = (url: string | undefined) => {
    if (url) requestGlbPreload(url, (u) => useGLTF.preload(u));
  };

  // Keep series tab aligned when cycling cars via arrows
  useEffect(() => {
    setSeriesTab(activeCar.seriesGroup);
  }, [activeCar.seriesGroup]);

  const handleCycleCar = (dir: -1 | 1) => {
    const idx = BMW_FLEET.findIndex((c) => c.id === activeCarId);
    const nextIdx = (idx + dir + BMW_FLEET.length) % BMW_FLEET.length;
    selectCar(BMW_FLEET[nextIdx].id);
  };

  // Sync document theme attribute
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', nightMode ? 'dark' : 'light');
  }, [nightMode]);

  // Multi-key keyboard driving controls:
  // Space / W / ArrowUp = Gas | S / ArrowDown = Brake (all cars!) | A/ArrowLeft & D/ArrowRight = Steer (Highway)
  const heldKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const syncKeysToStore = () => {
      const keys = heldKeysRef.current;
      const st = useConfiguratorStore.getState();

      const gasHeld = keys.has('Space') || keys.has('KeyW') || keys.has('ArrowUp');
      const brakeHeld = keys.has('KeyS') || keys.has('ArrowDown');
      const leftHeld = keys.has('KeyA') || keys.has('ArrowLeft');
      const rightHeld = keys.has('KeyD') || keys.has('ArrowRight');

      if (st.engineRunning) {
        setRevving(gasHeld);
      }
      setBraking(brakeHeld);
      if (st.drivingMode === 'highway') {
        const nextSteer = leftHeld && !rightHeld ? 1 : rightHeld && !leftHeld ? -1 : 0;
        setSteerDir(nextSteer);
      } else {
        setSteerDir(0);
      }
    };

    const isDrivingKey = (code: string) =>
      code === 'Space' ||
      code === 'KeyW' ||
      code === 'KeyS' ||
      code === 'KeyA' ||
      code === 'KeyD' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight';

    const onKeyDown = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT') return;
      const st = useConfiguratorStore.getState();

      // Photo Mode (P to toggle, Escape to exit)
      if (e.code === 'KeyP' && !e.repeat) {
        e.preventDefault();
        st.togglePhotoMode();
        return;
      }
      if (e.code === 'Escape' && st.photoMode) {
        e.preventDefault();
        st.setPhotoMode(false);
        return;
      }

      // Quick restart shortcut (R or Enter) on highway crash screen
      if (st.crashed && st.drivingMode === 'highway') {
        if (e.code === 'KeyR' || e.code === 'Enter') {
          e.preventDefault();
          heldKeysRef.current.clear();
          st.restartHighway();
          v10Audio.setVolume(st.volume);
          v10Audio.start();
        }
        return;
      }

      // VAREX Exhaust Valve Toggle (V), Selektör High-Beam Flash (F), Car Horn (H)
      if (!e.repeat) {
        if (e.code === 'KeyV') {
          e.preventDefault();
          const nextVarex = !st.varexOpen;
          st.toggleVarex();
          v10Audio.setVarexOpen(nextVarex, true);
          return;
        }
        if (e.code === 'KeyF') {
          e.preventDefault();
          st.triggerSelektorFlash();
          return;
        }
        if (e.code === 'KeyH') {
          e.preventDefault();
          v10Audio.setVolume(st.volume);
          v10Audio.playHorn(getCarBrand(getCarById(st.activeCarId)));
          return;
        }
      }

      if (!isDrivingKey(e.code)) return;

      const shouldCapture =
        e.code === 'KeyS' ||
        e.code === 'ArrowDown' ||
        ((e.code === 'Space' || e.code === 'KeyW' || e.code === 'ArrowUp') && st.engineRunning) ||
        st.drivingMode === 'highway';
      if (!shouldCapture) return;

      e.preventDefault();
      if (!heldKeysRef.current.has(e.code)) {
        heldKeysRef.current.add(e.code);
        syncKeysToStore();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT') return;
      if (!isDrivingKey(e.code)) return;

      if (heldKeysRef.current.has(e.code)) {
        e.preventDefault();
        heldKeysRef.current.delete(e.code);
        syncKeysToStore();
      } else if (e.code === 'Space' && useConfiguratorStore.getState().engineRunning) {
        e.preventDefault();
        setRevving(false);
      }
    };

    const onWindowBlur = () => {
      heldKeysRef.current.clear();
      setRevving(false);
      setBraking(false);
      setSteerDir(0);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [setRevving, setBraking, setSteerDir]);

  const handleEngineToggle = () => {
    if (engineRunning) {
      v10Audio.stop();
      setEngineRunning(false);
    } else {
      v10Audio.setVolume(volume);
      v10Audio.start();
      setEngineRunning(true);
    }
  };

  const handleVolumeChange = (nextVol: number) => {
    setVolume(nextVol);
    v10Audio.setVolume(nextVol);
  };

  const handleDrivingModeSelect = (mode: DrivingMode) => {
    setDrivingMode(mode);
    if (mode !== 'static') {
      v10Audio.setVolume(volume);
      v10Audio.start();
    }
  };

  const handleVenueSelect = (id: VenueId) => {
    setVenueId(id);
    if (id === 'dyno' || id === 'highway') {
      v10Audio.setVolume(volume);
      v10Audio.start();
    }
  };

  const handleRestartHighway = () => {
    heldKeysRef.current.clear();
    restartHighway();
    v10Audio.setVolume(volume);
    v10Audio.start();
  };

  const handleVarexToggle = () => {
    const next = !varexOpen;
    toggleVarex();
    v10Audio.setVarexOpen(next, true);
  };

  const handleHornPress = () => {
    v10Audio.setVolume(volume);
    v10Audio.playHorn(activeBrand);
  };

  const handlePhotoDownload = () => {
    const capture = (window as unknown as { __captureStudioPng?: () => string }).__captureStudioPng;
    if (!capture) return;
    const dataUrl = capture();
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `performans-garaji-${activeCar.id}-${tuningStage}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleExhaustPopBurst = () => {
    if (!exhaustFlamesOn) {
      toggleExhaustFlames();
    }
    if (!engineRunning) {
      v10Audio.setVolume(volume);
      v10Audio.start();
      setEngineRunning(true);
    }
    v10Audio.triggerBackfire(varexOpen ? 1.35 : 1.0);
    setRevving(true);
    window.setTimeout(() => {
      setRevving(false);
      v10Audio.triggerBackfire(varexOpen ? 1.3 : 0.95);
      if (tunedPerf.hasTurboBov) {
        v10Audio.triggerTurboFlutter(tuningStage === 'stage3' ? 1.3 : 1.0);
      }
    }, 340);
  };

  const venueLabel =
    VENUE_OPTIONS.find((v) => v.id === venueId)?.label ?? 'Borusan';

  const renderVenueIcon = (id: VenueId) => {
    switch (id) {
      case 'borusan':
        return <Building2 size={12} />;
      case 'parking':
        return <Warehouse size={12} />;
      case 'highway':
        return <Route size={12} />;
      case 'dyno':
        return <Activity size={12} />;
      case 'studio':
        return <Camera size={12} />;
    }
  };

  if (photoMode) {
    return (
      <div className="photo-mode-toolbar" role="toolbar" aria-label="Fotoğraf Modu Kontrolleri">
        <span className="photo-mode-badge">
          <Camera size={14} />
          <span>{activeCar.shortLabel}</span>
          {tuningStage !== 'stock' && <strong className="photo-stage-tag">{tunedPerf.stageTag}</strong>}
        </span>
        <button
          type="button"
          className="photo-action-btn primary"
          onClick={handlePhotoDownload}
          title="3D sahneyi yüksek çözünürlüklü PNG olarak indir"
        >
          <Download size={14} />
          <span>PNG İndir</span>
        </button>
        <button
          type="button"
          className="photo-action-btn"
          onClick={() => setPhotoMode(false)}
          title="Fotoğraf modundan çık (P veya ESC)"
        >
          <X size={14} />
          <span>Çık</span>
          <kbd>P</kbd>
        </button>
      </div>
    );
  }

  return (
    <>
      {/* Top-Left Brand Header + Instant Prev/Next Car Switcher */}
      <header className="studio-header">
        <div className="studio-brand-row">
          <div className="studio-brand">
            <span className={`brand-emblem brand-${activeBrand}`} aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
            <span>{activeCar.shortLabel}</span>
            <span className="studio-brand-divider">/</span>
            <span className="studio-brand-sub">STUDIO</span>
          </div>
          <div className="car-cycle-group" role="group" aria-label="Hızlı araç değiştir">
            <button
              type="button"
              className="car-cycle-btn"
              onClick={() => handleCycleCar(-1)}
              aria-label="Önceki araç"
              title="Önceki araç"
            >
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              className="car-cycle-btn"
              onClick={() => handleCycleCar(1)}
              aria-label="Sonraki araç"
              title="Sonraki araç"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
        <div className="studio-spec-line">
          {activeCar.year} · {activeCar.engineLabel} · {tunedPerf.horsepower} HP ({tunedPerf.torqueNm} Nm) ·{' '}
          {tunedPerf.drivetrain.transmissionLabel} · {tunedPerf.drivetrain.topSpeedKmh} km/h
        </div>
        <div className="studio-status-pills">
          <span className="status-mini-pill">{venueLabel}</span>
          {tuningStage !== 'stock' && (
            <span className="status-mini-pill stage-pill">{tunedPerf.stageTag}</span>
          )}
          {varexOpen && <span className="status-mini-pill varex-pill">VAREX AÇIK</span>}
          <LiveDriveStatusPill />
          <button
            type="button"
            className="status-mini-pill photo-pill-btn"
            onClick={togglePhotoMode}
            title="Fotoğraf Modu (P) — Arayüzü gizle ve PNG indir"
          >
            <Camera size={11} style={{ marginRight: 4 }} />
            <span>Fotoğraf (P)</span>
          </button>
        </div>
      </header>

      {/* Highway MAKAS Near-Miss Score, Record & Combo Toast */}
      <MakasHudOverlay />

      {/* Mobile Panel Toggle */}
      <button
        type="button"
        className="mobile-panel-toggle"
        onClick={() => setMobilePanelOpen((o) => !o)}
        aria-expanded={mobilePanelOpen}
        aria-label="Konfigüratör panelini aç veya kapat"
      >
        {mobilePanelOpen ? <X size={16} /> : <SlidersHorizontal size={16} />}
        <span>{mobilePanelOpen ? 'Kapat' : 'Ayarlar'}</span>
      </button>

      {/* Right Configurator Control Panel */}
      <aside
        className={`studio-panel ${mobilePanelOpen ? 'mobile-open' : ''}`}
        aria-label="BMW M Konfigürasyon Paneli"
      >
        {/* 0. Multi-Brand 37-Car Performance Garage Selector */}
        <section className="panel-section">
          <div className="section-header">
            <span className="section-title">
              <CarFront size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />
              Performans Garajı ({BMW_FLEET.length})
            </span>
            <span className="section-meta">{activeCar.fullName}</span>
          </div>
          <div className="series-tab-grid" role="tablist" aria-label="Araç serisi grubu">
            {SERIES_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={seriesTab === tab.id}
                className={`studio-chip series-tab-btn ${tab.wide ? 'series-tab-wide' : ''} ${
                  seriesTab === tab.id ? 'active' : ''
                }`}
                onClick={() => setSeriesTab(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <div className="garage-car-grid" role="listbox" aria-label="Performans araç seçimi">
            {fleetInSeries.map((car) => {
              const selected = car.id === activeCarId;
              return (
                <button
                  key={car.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  className={`garage-car-btn ${selected ? 'active' : ''}`}
                  onPointerEnter={() => preloadByUrl(car.modelCandidates[0]?.url)}
                  onFocus={() => preloadByUrl(car.modelCandidates[0]?.url)}
                  onClick={() => selectCar(car.id)}
                  title={`${car.year} ${car.fullName} — ${car.engineLabel} (${car.horsepower} HP)`}
                >
                  <span className="garage-car-code">{car.chassisCode}</span>
                  <span className="garage-car-sub">
                    {car.shortLabel.replace(`${car.chassisCode} `, '')}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* 0B. Venues, Dynamic Driving (Dyno / Night Highway) & Weather */}
        <section className="panel-section">
          <div className="section-header">
            <span className="section-title">
              <MapPin size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />
              Mekan, Sürüş &amp; Hava
            </span>
            <span className="section-meta">
              {venueLabel} · {weatherMode === 'clear' ? 'Açık' : weatherMode === 'rain' ? 'Yağmur' : 'Kar'}
            </span>
          </div>
          <div className="venue-grid" role="group" aria-label="Mekan seçimi">
            {VENUE_OPTIONS.map((v) => (
              <button
                key={v.id}
                type="button"
                className={`studio-chip venue-chip ${venueId === v.id ? 'active' : ''}`}
                onClick={() => handleVenueSelect(v.id)}
                aria-pressed={venueId === v.id}
              >
                {renderVenueIcon(v.id)}
                <span>{v.label}</span>
              </button>
            ))}
          </div>
          <div className="chip-grid-3" role="group" aria-label="Dinamik sürüş ve dyno modu">
            <button
              type="button"
              className={`studio-chip ${drivingMode === 'static' ? 'active' : ''}`}
              onClick={() => handleDrivingModeSelect('static')}
              aria-pressed={drivingMode === 'static'}
            >
              Statik
            </button>
            <button
              type="button"
              className={`studio-chip ${drivingMode === 'dyno' ? 'drive-active' : ''}`}
              onClick={() => handleDrivingModeSelect('dyno')}
              aria-pressed={drivingMode === 'dyno'}
            >
              <Activity size={13} />
              <span>Dyno</span>
            </button>
            <button
              type="button"
              className={`studio-chip ${drivingMode === 'highway' ? 'drive-active' : ''}`}
              onClick={() => handleDrivingModeSelect('highway')}
              aria-pressed={drivingMode === 'highway'}
            >
              <Route size={13} />
              <span>Gece Otoyolu</span>
            </button>
          </div>
          <div className="chip-grid-3" role="group" aria-label="Hava durumu">
            {(
              [
                { id: 'clear', label: 'Açık', icon: <Sun size={13} /> },
                { id: 'rain', label: 'Yağmur', icon: <CloudRain size={13} /> },
                { id: 'snow', label: 'Kar', icon: <Snowflake size={13} /> },
              ] as { id: WeatherMode; label: string; icon: ReactNode }[]
            ).map((w) => (
              <button
                key={w.id}
                type="button"
                className={`studio-chip ${weatherMode === w.id ? 'active' : ''}`}
                onClick={() => setWeatherMode(w.id)}
                aria-pressed={weatherMode === w.id}
              >
                {w.icon}
                <span>{w.label}</span>
              </button>
            ))}
          </div>
        </section>

        {/* 0C. Stage 1/2/3 Chip Tuning & VAREX Valved Exhaust */}
        <section className="panel-section">
          <div className="section-header">
            <span className="section-title">
              <Zap size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />
              Stage Yazılım &amp; VAREX
            </span>
            <span className="section-meta" style={{ fontFamily: 'var(--font-mono)' }}>
              {tunedPerf.horsepower} HP · {tunedPerf.drivetrain.topSpeedKmh} km/h
            </span>
          </div>
          <div className="chip-grid-4" role="radiogroup" aria-label="Motor Stage Tuning Yazılımı">
            {TUNING_STAGES.map((stg) => (
              <button
                key={stg.id}
                type="button"
                role="radio"
                aria-checked={tuningStage === stg.id}
                className={`studio-chip stage-chip ${tuningStage === stg.id ? 'active' : ''} stage-${stg.id}`}
                onClick={() => setTuningStage(stg.id)}
                title={stg.description}
              >
                {stg.shortLabel}
              </button>
            ))}
          </div>
          <div className="tuning-stats-strip">
            <span>
              <strong>{tunedPerf.horsepower}</strong> HP
              {tunedPerf.horsepower > activeCar.horsepower && (
                <em className="tuning-delta">+{tunedPerf.horsepower - activeCar.horsepower}</em>
              )}
            </span>
            <span>
              <strong>{tunedPerf.torqueNm}</strong> Nm
            </span>
            <span>
              0-100: <strong>{tunedPerf.drivetrain.zeroToHundredSec}s</strong>
            </span>
            {tunedPerf.hasTurboBov && <span className="bov-badge">BOV ÇUF</span>}
          </div>
          <button
            type="button"
            className={`varex-toggle-btn ${varexOpen ? 'open' : ''}`}
            onClick={handleVarexToggle}
            aria-pressed={varexOpen}
            title="VAREX Vanalı Egzoz (V tuşu) — Açıkken düz boru sesi ve sert alev patlamaları!"
          >
            <Wind size={15} />
            <span>{varexOpen ? 'VAREX EGZOZ AÇIK (DÜZ BORU)' : 'VAREX Egzoz Kapalı (V)'}</span>
            <kbd>V</kbd>
          </button>
        </section>

        {/* 1. Paint Selection (OEM Palette + Finish + Custom Color Picker + Window Tint) */}
        <section className="panel-section">
          <div className="section-header">
            <span className="section-title">Boya, Kaplama &amp; Cam Filmi</span>
            <span className="section-meta">
              {customPaintHex ? customPaintHex.toUpperCase() : activePaint.name}
            </span>
          </div>
          <div className="paint-grid" role="radiogroup" aria-label="Araç boya rengi">
            {activeCar.paints.map((p) => {
              const isSelected = !customPaintHex && p.id === paintId;
              return (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  className={`paint-swatch-btn ${isSelected ? 'active' : ''}`}
                  onClick={() => setPaintId(p.id)}
                  title={`${p.name} — ${p.oemName}`}
                >
                  <span
                    className="paint-dot"
                    style={{ background: p.hex, borderColor: p.swatchBorder }}
                  />
                  <span className="paint-label">{p.name}</span>
                </button>
              );
            })}
          </div>
          <div className="paint-custom-row">
            <span className="paint-sub-label">Boya Kaplama</span>
            <label className="paint-color-pill" title="Serbest özel boya rengi seç">
              <input
                type="color"
                value={customPaintHex ?? activePaint.hex}
                aria-label="Serbest araç boya rengi seç"
                onChange={(e) => setCustomPaintHex(e.target.value)}
              />
              <span>Özel Renk</span>
            </label>
          </div>
          <div className="chip-grid-4" role="radiogroup" aria-label="Boya yüzey kaplaması">
            {PAINT_FINISH_OPTIONS.map((fin) => (
              <button
                key={fin.id}
                type="button"
                role="radio"
                aria-checked={paintFinish === fin.id}
                className={`studio-chip ${paintFinish === fin.id ? 'active' : ''}`}
                onClick={() => setPaintFinish(fin.id)}
              >
                {fin.label}
              </button>
            ))}
          </div>
          <div className="paint-custom-row" style={{ marginTop: 4 }}>
            <span className="paint-sub-label">Cam Filmi</span>
          </div>
          <div className="chip-grid-4" role="radiogroup" aria-label="Cam filmi koyuluğu">
            {WINDOW_TINT_OPTIONS.map((tint) => (
              <button
                key={tint.id}
                type="button"
                role="radio"
                aria-checked={windowTint === tint.id}
                className={`studio-chip ${windowTint === tint.id ? 'active' : ''}`}
                onClick={() => setWindowTint(tint.id)}
              >
                {tint.label}
              </button>
            ))}
          </div>
        </section>

        {/* 2. Angel Eyes & Headlights */}
        <section className="panel-section">
          <div className="section-header">
            <span className="section-title">Angel Eyes Farlar</span>
            <span className="section-meta" style={{ fontFamily: 'var(--font-mono)' }}>
              {angelEyesEffect === 'static'
                ? angelEyesColor.toUpperCase()
                : getAngelEyesEffectLabel(angelEyesEffect)}
            </span>
          </div>

          <div className="toggle-row">
            <span>Angel Eyes Halka</span>
            <button
              type="button"
              role="switch"
              aria-checked={angelEyesOn}
              className={`toggle-switch ${angelEyesOn ? 'on' : ''}`}
              onClick={() => setAngelEyesOn(!angelEyesOn)}
            >
              <span className="toggle-thumb" />
            </button>
          </div>

          <div className="angel-row" role="group" aria-label="Angel Eyes renk seçenekleri">
            {ANGEL_EYE_PRESETS.map((preset) => {
              const active = angelEyesColor.toLowerCase() === preset.hex.toLowerCase();
              return (
                <button
                  key={preset.id}
                  type="button"
                  className={`angel-dot-btn ${active ? 'active' : ''}`}
                  style={{
                    background: preset.hex,
                    boxShadow: active ? `0 0 12px ${preset.hex}` : 'none',
                  }}
                  title={preset.name}
                  aria-label={`Angel Eyes rengi: ${preset.name}`}
                  onClick={() => setAngelEyesColor(preset.hex)}
                />
              );
            })}
            <label className="angel-custom-picker" title="Özel renk seç">
              <input
                type="color"
                value={angelEyesColor}
                aria-label="Özel Angel Eyes rengi seç"
                onChange={(e) => setAngelEyesColor(e.target.value)}
              />
            </label>
          </div>

          <div className="angel-effect-header">
            <Sparkles size={11} />
            <span>Angel Efekti</span>
          </div>
          <div className="angel-effect-grid" role="group" aria-label="Angel Eyes efekt modları">
            {ANGEL_EYES_EFFECTS.map((ef) => {
              const active = angelEyesOn && angelEyesEffect === ef.id;
              return (
                <button
                  key={ef.id}
                  type="button"
                  className={`angel-effect-btn ${active ? 'active' : ''} effect-${ef.id}`}
                  aria-pressed={active}
                  title={ef.description}
                  onClick={() => setAngelEyesEffect(ef.id)}
                >
                  {ef.label}
                </button>
              );
            })}
          </div>

          <div className="toggle-row">
            <span>Kısa Xenon Farlar</span>
            <button
              type="button"
              role="switch"
              aria-checked={headlightsOn}
              className={`toggle-switch ${headlightsOn ? 'on' : ''}`}
              onClick={toggleHeadlights}
            >
              <span className="toggle-thumb" />
            </button>
          </div>

          {/* Cabin Interior Ambient Lighting ONLY — strictly NO underglow! */}
          <div className="toggle-row" style={{ marginTop: 4 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Lamp size={13} /> İç Ambiyans Işığı
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={ambientLightOn}
              className={`toggle-switch ${ambientLightOn ? 'on' : ''}`}
              onClick={() => setAmbientLightOn(!ambientLightOn)}
            >
              <span className="toggle-thumb" />
            </button>
          </div>
          {ambientLightOn && (
            <div className="angel-row" role="group" aria-label="Kabin içi ambiyans ışık rengi">
              {AMBIENT_PRESETS.map((preset) => {
                const active = ambientLightColor.toLowerCase() === preset.hex.toLowerCase();
                return (
                  <button
                    key={preset.id}
                    type="button"
                    className={`angel-dot-btn ${active ? 'active' : ''}`}
                    style={{
                      background: preset.hex,
                      boxShadow: active ? `0 0 10px ${preset.hex}` : 'none',
                    }}
                    title={`Kabin Ambiyans: ${preset.name}`}
                    aria-label={`Kabin ambiyans rengi: ${preset.name}`}
                    onClick={() => setAmbientLightColor(preset.hex)}
                  />
                );
              })}
              <label className="angel-custom-picker" title="Özel kabin ambiyans rengi">
                <input
                  type="color"
                  value={ambientLightColor}
                  aria-label="Özel kabin ambiyans rengi"
                  onChange={(e) => setAmbientLightColor(e.target.value)}
                />
              </label>
            </div>
          )}
        </section>

        {/* 2B. Brand Gauge Cluster Toggle */}
        <section className="panel-section">
          <div className="toggle-row">
            <span>Marka Devir Göstergesi</span>
            <button
              type="button"
              role="switch"
              aria-checked={showGaugeCluster}
              className={`toggle-switch ${showGaugeCluster ? 'on' : ''}`}
              onClick={toggleGaugeCluster}
            >
              <span className="toggle-thumb" />
            </button>
          </div>
        </section>

        {/* 3. Turn Signals (Sol / Dörtlü / Sağ) */}
        <section className="panel-section">
          <div className="section-header">
            <span className="section-title">Sinyal &amp; Flaşör</span>
            <span className="section-meta">
              {signalMode === 'off'
                ? 'Kapalı'
                : signalMode === 'hazard'
                  ? 'Dörtlü Aktif'
                  : signalMode === 'left'
                    ? 'Sol Sinyal'
                    : 'Sağ Sinyal'}
            </span>
          </div>
          <div className="chip-grid-3">
            <button
              type="button"
              className={`studio-chip ${signalMode === 'left' ? 'signal-active' : ''}`}
              onClick={() => setSignalMode('left')}
              aria-pressed={signalMode === 'left'}
            >
              <ArrowLeft size={14} />
              <span>Sol</span>
            </button>
            <button
              type="button"
              className={`studio-chip ${signalMode === 'hazard' ? 'signal-active' : ''}`}
              onClick={() => setSignalMode('hazard')}
              aria-pressed={signalMode === 'hazard'}
            >
              <TriangleAlert size={14} />
              <span>Dörtlü</span>
            </button>
            <button
              type="button"
              className={`studio-chip ${signalMode === 'right' ? 'signal-active' : ''}`}
              onClick={() => setSignalMode('right')}
              aria-pressed={signalMode === 'right'}
            >
              <span>Sağ</span>
              <ArrowRight size={14} />
            </button>
          </div>
        </section>

        {/* 4. Articulated Body Panels (Kaput, Bagaj, 4 Kapı) */}
        <section className="panel-section">
          <div className="section-header">
            <span className="section-title">Açılır Parçalar</span>
            <span className="section-meta">3D tıklanabilir</span>
          </div>
          <div className="chip-grid-3">
            <button
              type="button"
              className={`studio-chip ${hoodOpen ? 'active' : ''}`}
              onClick={toggleHood}
              aria-pressed={hoodOpen}
            >
              Kaput
            </button>
            <button
              type="button"
              className={`studio-chip ${anyDoorOpen ? 'active' : ''}`}
              onClick={toggleAllDoors}
              aria-pressed={anyDoorOpen}
            >
              <DoorOpen size={14} />
              <span>Kapılar</span>
            </button>
            <button
              type="button"
              className={`studio-chip ${trunkOpen ? 'active' : ''}`}
              onClick={toggleTrunk}
              aria-pressed={trunkOpen}
            >
              Bagaj
            </button>
          </div>
          <div className="chip-grid-2">
            <button
              type="button"
              className={`studio-chip ${doors.frontLeft ? 'active' : ''}`}
              onClick={() => toggleDoor('frontLeft')}
            >
              {isCoupe ? 'Sol Kapı' : 'Sol Ön Kapı'}
            </button>
            <button
              type="button"
              className={`studio-chip ${doors.frontRight ? 'active' : ''}`}
              onClick={() => toggleDoor('frontRight')}
            >
              {isCoupe ? 'Sağ Kapı' : 'Sağ Ön Kapı'}
            </button>
            {!isCoupe && (
              <>
                <button
                  type="button"
                  className={`studio-chip ${doors.rearLeft ? 'active' : ''}`}
                  onClick={() => toggleDoor('rearLeft')}
                >
                  Sol Arka Kapı
                </button>
                <button
                  type="button"
                  className={`studio-chip ${doors.rearRight ? 'active' : ''}`}
                  onClick={() => toggleDoor('rearRight')}
                >
                  Sağ Arka Kapı
                </button>
              </>
            )}
          </div>
        </section>

        {/* 5. Air Suspension / Lowering (Arabayı Basma) */}
        <section className="panel-section">
          <div className="section-header">
            <span className="section-title">
              <ArrowDownToLine size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />
              Süspansiyon / Basıklık
            </span>
            <span className="section-meta" style={{ fontFamily: 'var(--font-mono)' }}>
              {rideHeightMm === 0 ? 'Stok (0 mm)' : `${rideHeightMm} mm`}
            </span>
          </div>
          <div className="chip-grid-4">
            {SUSPENSION_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`studio-chip ${rideHeightMm === preset.mm ? 'active' : ''}`}
                onClick={() => setRideHeightMm(preset.mm)}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <input
            type="range"
            min={-80}
            max={0}
            step={5}
            value={rideHeightMm}
            aria-label="Araç süspansiyon basıklık ayarı (mm)"
            onChange={(e) => setRideHeightMm(Number(e.target.value))}
            style={{ width: '100%', accentColor: 'var(--accent-primary)' }}
          />
        </section>

        {/* 6. Sit Inside Cabin (4 Koltuğa Otur) */}
        <section className="panel-section">
          <div className="section-header">
            <span className="section-title">
              <Armchair size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />
              Koltuklara Otur
            </span>
            <span className="section-meta">
              {seatedSeat === 'none' ? 'Dış Görünüm' : getSeatPreset(seatedSeat).shortLabel}
            </span>
          </div>
          <div className="chip-grid-2">
            {SEAT_PRESETS.map((seat) => (
              <button
                key={seat.id}
                type="button"
                className={`studio-chip ${seatedSeat === seat.id ? 'active' : ''}`}
                onClick={() => setSeatedSeat(seat.id)}
                aria-pressed={seatedSeat === seat.id}
              >
                <Armchair size={13} />
                <span>{seat.shortLabel}</span>
              </button>
            ))}
          </div>
        </section>

        {/* 7. Wheels */}
        <section className="panel-section">
          <div className="section-header">
            <span className="section-title">Jant Seçimi</span>
          </div>
          <div className="chip-grid-3">
            {WHEEL_OPTIONS.map((w) => (
              <button
                key={w.id}
                type="button"
                className={`studio-chip ${wheelId === w.id ? 'active' : ''}`}
                onClick={() => setWheelId(w.id)}
                title={`${w.name} — ${w.finish}`}
              >
                {w.name}
              </button>
            ))}
          </div>
        </section>

        {/* 6. Dynamic BMW M Engine Sound Synthesizer */}
        <section className="panel-section">
          <div className="section-header">
            <span className="section-title">{activeCar.engineLabel} Sesi</span>
            <span className="section-meta">
              <Gauge size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
              {engineRunning ? 'Çalışıyor' : 'Kapalı'}
            </span>
          </div>

          <div className="engine-card">
            <EngineRpmBar redlineRpm={activeCar.redlineRpm} />

            <EnginePedalControls
              engineCode={activeCar.engineCode}
              onEngineToggle={handleEngineToggle}
            />

            <div className="chip-grid-2">
              <button
                type="button"
                className="studio-chip"
                onClick={triggerSelektorFlash}
                title="Selektör çak (F tuşu — otoyolda öndeki araç yol verir!)"
              >
                <Sparkles size={13} />
                <span>Selektör (F)</span>
              </button>
              <button
                type="button"
                className="studio-chip"
                onClick={handleHornPress}
                title="Korna çal (H tuşu)"
              >
                <Bell size={13} />
                <span>Korna (H)</span>
              </button>
            </div>

            <div className="toggle-row" style={{ fontSize: '0.76rem' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Flame size={13} color="#ff6a1a" /> Alev Egzozu (Pops &amp; Bangs)
              </span>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <button
                  type="button"
                  className="flame-pop-btn"
                  onClick={handleExhaustPopBurst}
                  title="Egzozdan anlık alev patlat"
                >
                  Patlat
                </button>
                <button
                  type="button"
                  role="switch"
                  aria-checked={exhaustFlamesOn}
                  className={`toggle-switch ${exhaustFlamesOn ? 'on' : ''}`}
                  onClick={toggleExhaustFlames}
                >
                  <span className="toggle-thumb" />
                </button>
              </div>
            </div>

            <label className="toggle-row" style={{ fontSize: '0.74rem' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Volume2 size={14} /> Ses Seviyesi
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={volume}
                aria-label="Motor ses seviyesi"
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
                style={{ width: 112, accentColor: 'var(--accent-primary)' }}
              />
            </label>
          </div>
        </section>

        {/* 7. Real Car GLB Model & Custom Audio Loader */}
        <section className="panel-section">
          <div className="section-header">
            <span className="section-title">Gerçek 3D .GLB &amp; Ses</span>
            <span className="section-meta">{glbName ? 'CAD .GLB Aktif' : 'Stüdyo 3D'}</span>
          </div>

          <div className="chip-grid-2">
            <label className="studio-chip" style={{ cursor: 'pointer' }}>
              <Upload size={13} />
              <span>{activeCar.chassisCode} .GLB</span>
              <input
                type="file"
                accept=".glb,.gltf"
                style={{ display: 'none' }}
                onChange={(e) => handleGlbFile(e.target.files?.[0])}
              />
            </label>
            <label className="studio-chip" style={{ cursor: 'pointer' }}>
              <Volume2 size={13} />
              <span>Motor .MP3</span>
              <input
                type="file"
                accept=".mp3,.wav,.ogg,audio/*"
                style={{ display: 'none' }}
                onChange={(e) => void handleAudioFile(e.target.files?.[0])}
              />
            </label>
          </div>

          {!glbName && !glbReport && (
            <div className="rig-status-box">
              <span className="section-meta">
                Otomatik yükleme için <strong>public/models/{activeCar.modelCandidates[0].name}</strong> ekle
                veya ekrana sürükle-bırak.
              </span>
            </div>
          )}

          {glbReport && (
            <div className="rig-status-box">
              <div className="rig-status-row">
                <strong>{glbReport.fileName}</strong>
                <button type="button" className="rig-clear-btn" onClick={handleClearGlb}>
                  Kaldır
                </button>
              </div>
              <span className="section-meta">
                Boya: {glbReport.paintMeshes} · Far: {glbReport.lightMeshes} · Sinyal:{' '}
                {glbReport.signalMeshes}
                {glbReport.movableParts.length > 0
                  ? ` · Hareketli: ${glbReport.movableParts.join(', ')}`
                  : ''}
              </span>
            </div>
          )}

          {customAudioName && (
            <div className="rig-status-box">
              <div className="rig-status-row">
                <span>Gerçek Ses: {customAudioName}</span>
                <button
                  type="button"
                  className="rig-clear-btn"
                  onClick={() => {
                    v10Audio.clearCustomAudio();
                    setCustomAudioName(null);
                  }}
                >
                  Senteze Dön
                </button>
              </div>
            </div>
          )}

          {glbError && (
            <div className="rig-error-box" role="alert">
              {glbError}
            </div>
          )}
        </section>

        {/* 8. Environment & Graphics Quality */}
        <section className="panel-section">
          <div className="toggle-row">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
              {nightMode ? <Moon size={15} /> : <Sun size={15} />}
              {nightMode ? `Gece (${venueLabel})` : `Gündüz (${venueLabel})`}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={nightMode}
              className={`toggle-switch ${nightMode ? 'on' : ''}`}
              onClick={toggleNightMode}
            >
              <span className="toggle-thumb" />
            </button>
          </div>
          <div className="section-header" style={{ marginTop: 10 }}>
            <span className="section-title">Grafik / FPS Modu</span>
            <span className="section-meta">
              {qualityMode === 'balanced' ? 'Akıcı (60 FPS)' : 'Ultra Yansıma'}
            </span>
          </div>
          <div className="chip-grid-2">
            <button
              type="button"
              className={`studio-chip ${qualityMode === 'balanced' ? 'active' : ''}`}
              onClick={() => setQualityMode('balanced')}
              aria-pressed={qualityMode === 'balanced'}
            >
              Akıcı (Yüksek FPS)
            </button>
            <button
              type="button"
              className={`studio-chip ${qualityMode === 'ultra' ? 'active' : ''}`}
              onClick={() => setQualityMode('ultra')}
              aria-pressed={qualityMode === 'ultra'}
            >
              Ultra Kalite
            </button>
          </div>
        </section>
      </aside>

      {/* Live Highway & Dyno Driving Controls Bar (isolated memo leaf -> 0 StudioOverlay re-renders on W/A/S/D!) */}
      <HighwayDriveDock
        onSelektor={triggerSelektorFlash}
        onHorn={handleHornPress}
      />

      {/* Bottom Camera Presets & Showroom Tour Bar */}
      <nav className="studio-bottom-bar" aria-label="Kamera açıları ve showroom turu">
        {seatedSeat !== 'none' && (
          <button
            type="button"
            className="bottom-pill-btn exit-seat-btn"
            onClick={() => setSeatedSeat('none')}
          >
            <LogOut size={14} />
            <span>Dışarı Çık</span>
          </button>
        )}
        {CAMERA_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className={`bottom-pill-btn ${
              seatedSeat === 'none' && cameraView === preset.id && !showroomTour ? 'active' : ''
            }`}
            onClick={() => setCameraView(preset.id)}
          >
            {preset.id === 'engine' ? `${activeCar.engineCode} Motor` : preset.label}
          </button>
        ))}
        <button
          type="button"
          className={`bottom-pill-btn ${showroomTour ? 'active' : ''}`}
          onClick={toggleShowroomTour}
          aria-pressed={showroomTour}
        >
          <RotateCw size={14} />
          <span>Showroom Turu</span>
        </button>
      </nav>

      {/* Brand-Authentic Live RPM / Speed / Gear / Boost HUD Gauge Cluster */}
      <BrandGaugeCluster />

      {/* Highway Crash Screen ("ÇARPTIN!") with Impact Telemetry & Instant Restart */}
      {crashed && crashInfo && drivingMode === 'highway' && (
        <div
          className="crash-overlay"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="crash-modal-title"
        >
          <div className="crash-card">
            <div className="crash-badge">
              <TriangleAlert size={30} />
            </div>
            <h2 id="crash-modal-title" className="crash-title">
              ÇARPTIN!
            </h2>
            <p className="crash-subtitle">
              <strong>{activeCar.shortLabel}</strong> ile{' '}
              <strong>{crashInfo.impactSpeedKmh} km/h</strong> hızda{' '}
              <strong>{crashInfo.vehicleLabel}</strong> aracına çarptın.
            </p>
            <div className="crash-stats-grid">
              <div className="crash-stat-box">
                <span className="crash-stat-label">Çarpma Hızı</span>
                <span className="crash-stat-value">{crashInfo.impactSpeedKmh} km/h</span>
              </div>
              <div className="crash-stat-box">
                <span className="crash-stat-label">En Yüksek Hız</span>
                <span className="crash-stat-value">{crashInfo.maxSpeedKmh} km/h</span>
              </div>
              <div className="crash-stat-box">
                <span className="crash-stat-label">Kat Edilen</span>
                <span className="crash-stat-value">{crashInfo.distanceKm.toFixed(2)} km</span>
              </div>
            </div>
            {(crashInfo.makasScore ?? 0) > 0 && (
              <div className="crash-makas-banner">
                <Trophy size={14} />
                <span>
                  Makas Skoru: <strong>{(crashInfo.makasScore ?? 0).toLocaleString('tr-TR')}</strong>
                  {(crashInfo.bestCombo ?? 0) > 1 ? ` · En İyi Kombo x${crashInfo.bestCombo}` : ''}
                </span>
              </div>
            )}
            <div className="crash-actions">
              <button
                type="button"
                className="crash-restart-btn"
                onClick={handleRestartHighway}
              >
                <RotateCw size={16} />
                <span>Yeniden Başlat</span>
                <kbd>R</kbd>
              </button>
              <button
                type="button"
                className="crash-exit-btn"
                onClick={() => handleDrivingModeSelect('static')}
              >
                Showroom&apos;a Dön
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Subtle Interaction Hint (only shown when gauge cluster is hidden) */}
      {!showGaugeCluster && (
        <div className="studio-hint">
          {seatedSeat !== 'none'
            ? 'İçeride etrafa bakmak için sürükle · Gaz için Space'
            : 'Döndürmek için sürükle · Kaput / kapı / bagaj aç · Gaz için Space'}
        </div>
      )}
    </>
  );
}
