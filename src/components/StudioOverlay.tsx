import { memo, startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useGLTF } from '@react-three/drei';
import {
  Activity,
  Armchair,
  ArrowLeft,
  ArrowRight,
  Camera,
  Car,
  ChevronLeft,
  ChevronRight,
  CloudFog,
  CloudRain,
  Compass,
  Disc,
  DoorOpen,
  Download,
  Eye,
  Flame,
  Lightbulb,
  LogOut,
  Map as MapIcon,
  Menu,
  Moon,
  Play,
  Power,
  RotateCw,
  Settings,
  Shield,
  Snowflake,
  Sparkles,
  Sun,
  TriangleAlert,
  Trophy,
  Upload,
  Volume2,
  VolumeX,
  Wind,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import {
  BMW_FLEET,
  getCarBrand,
  getCarById,
  getCarPaintById,
  type BmwCarSpec,
} from '../config/bmwFleet';
import { getCarDrivetrain } from '../config/carDrivetrains';
import {
  GEAR_RATIO_OPTIONS,
  PAINT_FINISH_OPTIONS,
  SPOILER_OPTIONS,
  SUSPENSION_STIFFNESS_OPTIONS,
  TUNING_STAGES,
  TURBO_INTAKE_OPTIONS,
  WHEEL_SIZE_OPTIONS,
  WINDOW_TINT_OPTIONS,
  computeTunedPerformance,
} from '../config/tuningConfig';
import {
  ANGEL_EYE_PRESETS,
  SEAT_PRESETS,
  SUSPENSION_PRESETS,
  WHEEL_OPTIONS,
  getSeatPreset,
  type CameraViewId,
} from '../config/e60Config';
import {
  DRIVE_CAMERA_ORDER,
  areAnyDoorsOpen,
  getDriveCameraLabel,
  isRoadDrivingMode,
  liveDriveMotion,
  useConfiguratorStore,
  type ActiveMenuTab,
  type ActiveTuningSubTab,
  type DrivingMode,
  type TimeOfDay,
  type VenueId,
  type VfxDensity,
  type WeatherMode,
} from '../store/useConfiguratorStore';
import {
  GAME_MODE_META,
  formatDeltaSeconds,
  formatStageTime,
  type GameMode,
} from '../scene/components/gameModeMath';
import { ANGEL_EYES_EFFECTS, getAngelEyesEffectLabel } from '../scene/angelEyesEffects';
import { v10Audio } from '../audio/v10EngineAudio';
import { requestGlbPreload } from '../scene/carResourceCache';
import { BrandGaugeCluster } from './BrandGaugeCluster';
import {
  BrandEmblemSvg,
  CarSilhouetteSvg,
  SHOWROOM_BRAND_GROUPS,
  getBrandCountryTheme,
  getShowroomBrandKey,
  type ShowroomBrandKey,
} from './BrandEmblems';
import { computeVehicleTelemetryRatings } from './ShowroomTelemetryCard';
import { WatermarkIcon, type WatermarkIconName } from './MenuIcons';
import { VenuePreviewSvg } from './VenuePreviewSvg';
import { TelemetryHud } from './TelemetryHud';
import { DragyHud } from './DragyHud';
import { PhysicsDebugHud } from './PhysicsDebugHud';
import { PerfMonitorHud } from './PerfMonitorHud';
import '../styles/ui-v2.css';

type DrawerId = Exclude<ActiveMenuTab, 'none'>;
type ModifyMajor = 'motor' | 'exterior' | 'inspect';
type MotorSubTab = 'stage' | 'turbo' | 'exhaust' | 'suspension' | 'transmission';
type ExteriorSubTab = 'paint' | 'wheels' | 'spoiler' | 'optics' | 'tint';
type MapTab = 'venue' | 'atmosphere' | 'rules';
type SettingsTab = 'driving' | 'graphics_audio' | 'controls';

function resolveTuningCameraSub(
  major: ModifyMajor,
  motorSub: MotorSubTab,
  exteriorSub: ExteriorSubTab,
): ActiveTuningSubTab {
  if (major === 'inspect') return 'inspect';
  if (major === 'motor') {
    if (motorSub === 'exhaust') return 'exhaust';
    if (motorSub === 'suspension') return 'wheels';
    return 'motor';
  }
  if (exteriorSub === 'wheels') return 'wheels';
  if (exteriorSub === 'spoiler') return 'spoiler';
  if (exteriorSub === 'optics') return 'optics';
  return 'paint';
}

const TR_INT = new Intl.NumberFormat('tr-TR');
const SHOWROOM_CAM_CYCLE: readonly CameraViewId[] = ['hero', 'front', 'side', 'rear', 'engine'];
const SEG_12 = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const;
const SEG_10 = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

/** Pre-computed static metadata for all 54 garage cards — zero per-render recalculation! */
interface GarageCardMeta {
  classLabel: string;
  piRating: number;
  driveLayout: string;
  floorGlow: string;
  primaryPaint: string;
  litSegs: number;
}

const GARAGE_CARD_META = new Map<string, GarageCardMeta>();
for (const car of BMW_FLEET) {
  const dt = getCarDrivetrain(car.id);
  const stockPerf = computeTunedPerformance(car, dt, 'stock');
  const rating = computeVehicleTelemetryRatings(car, dt, stockPerf, 'stock');
  const country = getBrandCountryTheme(getShowroomBrandKey(car));
  GARAGE_CARD_META.set(car.id, {
    classLabel: rating.classLabel,
    piRating: rating.piRating,
    driveLayout: dt.driveLayout,
    floorGlow: country.floorGlow,
    primaryPaint: car.paints[0]?.hex ?? '#38bdf8',
    litSegs: Math.max(2, Math.min(10, Math.round((rating.piRating - 320) / 68))),
  });
}

/** GPU-composited sliding tab underline indicator (transform: translate3d + scaleX, zero width/left animation) */
function useSlidingIndicator(containerRef: React.RefObject<HTMLDivElement | null>, activeKey: string) {
  const indicatorRef = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const container = containerRef.current;
    const indicator = indicatorRef.current;
    if (!container || !indicator) return;
    const activeEl = container.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!activeEl) {
      indicator.style.opacity = '0';
      return;
    }
    const pad = 10;
    const x = activeEl.offsetLeft + pad;
    const w = Math.max(12, activeEl.offsetWidth - pad * 2);
    indicator.style.opacity = '1';
    indicator.style.transform = `translate3d(${x}px, 0, 0) scaleX(${w})`;
  }, [containerRef, activeKey]);

  return indicatorRef;
}

const MOTOR_SUBTABS: readonly {
  id: MotorSubTab;
  label: string;
  camera: CameraViewId;
  wm: WatermarkIconName;
}[] = [
  { id: 'stage', label: 'Stage 1–3', camera: 'engine', wm: 'ecu' },
  { id: 'turbo', label: 'Turbo / Emme', camera: 'engine', wm: 'turbo' },
  { id: 'exhaust', label: 'Egzoz & VAREX', camera: 'rear', wm: 'exhaust' },
  { id: 'suspension', label: 'Fren & Süspansiyon', camera: 'wheel', wm: 'suspension' },
  { id: 'transmission', label: 'Şanzıman', camera: 'hero', wm: 'gearbox' },
];

const EXTERIOR_SUBTABS: readonly {
  id: ExteriorSubTab;
  label: string;
  camera: CameraViewId;
  wm: WatermarkIconName;
}[] = [
  { id: 'paint', label: 'Boya', camera: 'hero', wm: 'paint' },
  { id: 'wheels', label: 'Jant & Çap', camera: 'wheel', wm: 'wheel' },
  { id: 'spoiler', label: 'Spoiler', camera: 'spoiler', wm: 'spoiler' },
  { id: 'optics', label: 'Far & Optik', camera: 'front', wm: 'headlight' },
  { id: 'tint', label: 'Cam Filmi', camera: 'side', wm: 'tint' },
];

const VENUE_CARDS: readonly {
  id: VenueId;
  label: string;
  sub: string;
  isDrive: boolean;
}[] = [
  { id: 'mountain', label: 'Dağ Patikası', sub: '6.4 KM • ZİRVE', isDrive: true },
  { id: 'highway', label: 'Autobahn', sub: 'VMAX • OTOYOL', isDrive: true },
  { id: 'topspeed', label: 'Hız Pisti', sub: '0–400M • DRAGY', isDrive: true },
  { id: 'dyno', label: '4WD Dyno', sub: 'GÜÇ • TELEMETRİ', isDrive: true },
  { id: 'parking', label: 'Otopark', sub: 'YERALTI GARAJ', isDrive: false },
  { id: 'borusan', label: 'Showroom', sub: 'GALERİ', isDrive: false },
  { id: 'studio', label: 'Stüdyo', sub: 'FOTOĞRAF', isDrive: false },
];

type DrivableMapId = 'mountain' | 'highway' | 'topspeed' | 'dyno';

const DRIVE_MAP_OPTIONS: readonly {
  id: DrivableMapId;
  label: string;
  tag: string;
  desc: string;
  accent: 'cyan' | 'amber';
}[] = [
  {
    id: 'mountain',
    label: 'Dağ Patikası',
    tag: '6.4 KM',
    desc: 'Virajlı tırmanma etabı • 3 sektör & zirve',
    accent: 'cyan',
  },
  {
    id: 'highway',
    label: 'Autobahn',
    tag: 'VMAX',
    desc: 'Gece otoyolu • Canlı trafik, makas & EDS',
    accent: 'amber',
  },
  {
    id: 'topspeed',
    label: 'Hız Pisti',
    tag: '0–400M',
    desc: 'Düz hızlanma pisti • 0–100 / 100–200 Dragy',
    accent: 'cyan',
  },
  {
    id: 'dyno',
    label: '4WD Dyno',
    tag: 'DYNO',
    desc: 'Dinamometre test odası • Güç, tork & RPM',
    accent: 'amber',
  },
];

const CONTROL_SHORTCUTS: readonly { key: string; label: string }[] = [
  { key: 'W / S', label: 'Gaz / Fren' },
  { key: 'A / D', label: 'Direksiyon' },
  { key: 'Space', label: 'El Freni / Drift' },
  { key: 'C', label: 'Kamera Değiştir' },
  { key: 'G', label: 'Otomatik / Manuel' },
  { key: 'E / Q', label: 'Manuel Vites +/-' },
  { key: 'X', label: 'ABS / TCS Aç-Kapa' },
  { key: 'L', label: 'Farlar Aç-Kapa' },
  { key: 'R', label: 'Yola Sıfırla' },
  { key: 'T', label: 'Telemetri Paneli' },
  { key: 'V', label: 'VAREX Egzoz' },
  { key: 'P', label: 'Fotoğraf Modu' },
  { key: 'F / H', label: 'Selektör / Korna' },
  { key: 'B / U', label: 'Geri Bak / 180° Dön' },
  { key: 'F3', label: 'Fizik Debug HUD' },
  { key: 'F4', label: 'Performans Monitörü' },
  { key: 'ESC', label: 'Duraklat / Kapat' },
];

function getCarCategoryTag(car: BmwCarSpec, pi: number): string {
  if (pi >= 950) return 'HYPER';
  if (car.seriesGroup === 'super_hyper' || pi >= 880) return 'SUPER';
  if (car.seriesGroup === 'porsche_911' || pi >= 760) return 'GT SPORT';
  if (car.seriesGroup === 'jdm') return 'JDM';
  if (car.seriesGroup === 'tr_icons') return 'STREET';
  return 'SPORT';
}

function GearboxSvg({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <line x1="6" y1="5" x2="6" y2="19" />
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="18" y1="5" x2="18" y2="13" />
      <line x1="6" y1="12" x2="18" y2="12" />
    </svg>
  );
}

function HeadlightSvg({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M13 6c3.8 0 7 2.7 7 6s-3.2 6-7 6c-1.1 0-2-.9-2-2V8c0-1.1.9-2 2-2Z" />
      <line x1="3" y1="8" x2="8" y2="9" />
      <line x1="3" y1="12" x2="8" y2="12" />
      <line x1="3" y1="16" x2="8" y2="15" />
    </svg>
  );
}

function PillToggle({
  label,
  checked,
  onToggle,
}: {
  label: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className={`pill-toggle-row ${checked ? 'on' : ''}`}
      onClick={onToggle}
    >
      <span>{label}</span>
      <span className="pill-switch" aria-hidden="true" />
    </button>
  );
}

/* ==================== ISOLATED ENGINE RPM & PEDAL TEST LEAVES ==================== */
const EngineRpmBar = memo(function EngineRpmBar({ redlineRpm }: { redlineRpm: number }) {
  const textRef = useRef<HTMLElement>(null);
  const fillRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let rafId = 0;
    let lastRpm = -1;
    const invMax = 1 / Math.max(redlineRpm, 1);
    const tick = () => {
      const qRpm = Math.round(Math.max(0, liveDriveMotion.rpmLive));
      if (qRpm !== lastRpm) {
        lastRpm = qRpm;
        if (textRef.current) textRef.current.textContent = `${TR_INT.format(qRpm)} RPM`;
        if (fillRef.current) {
          fillRef.current.style.transform = `scaleX(${Math.min(1, qRpm * invMax).toFixed(4)})`;
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [redlineRpm]);

  return (
    <div className="ui-rpm-mini">
      <div className="ui-rpm-mini-head">
        <strong ref={textRef}>0 RPM</strong>
        <span>MAX {TR_INT.format(redlineRpm)}</span>
      </div>
      <div className="ui-rpm-track" aria-hidden="true">
        <div ref={fillRef} className="ui-rpm-fill" />
      </div>
    </div>
  );
});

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
    <div className="ui-btn-grid-3">
      <button
        type="button"
        className={`ui-chip ${engineRunning ? 'active' : ''}`}
        onClick={onEngineToggle}
      >
        <WatermarkIcon name="ecu" size={28} />
        <Power size={13} />
        <span>{engineRunning ? 'Stop' : `Start ${engineCode}`}</span>
      </button>
      <button
        type="button"
        className={`ui-chip ${revving ? 'active' : ''}`}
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
      >
        <WatermarkIcon name="exhaust" size={28} />
        <Flame size={13} />
        <span>Gaz Ver</span>
      </button>
      <button
        type="button"
        className={`ui-chip ${braking ? 'active' : ''}`}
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
      >
        <WatermarkIcon name="brake" size={28} />
        <Disc size={13} />
        <span>Fren</span>
      </button>
    </div>
  );
});

/* ==================== 1. TOP-LEFT VEHICLE TELEMETRY HEADER ==================== */
const ShowroomHeader = memo(function ShowroomHeader() {
  const activeCarId = useConfiguratorStore((s) => s.activeCarId);
  const tuningStage = useConfiguratorStore((s) => s.tuningStage);
  const turboIntake = useConfiguratorStore((s) => s.turboIntake);
  const gearRatioPreset = useConfiguratorStore((s) => s.gearRatioPreset);

  const car = getCarById(activeCarId);
  const brandKey = getShowroomBrandKey(car);
  const drivetrain = getCarDrivetrain(car.id);
  const tuned = useMemo(
    () =>
      computeTunedPerformance(car, drivetrain, tuningStage, {
        turboIntake,
        gearRatioPreset,
      }),
    [car, drivetrain, tuningStage, turboIntake, gearRatioPreset],
  );
  const ratings = useMemo(
    () => computeVehicleTelemetryRatings(car, drivetrain, tuned, tuningStage),
    [car, drivetrain, tuned, tuningStage],
  );
  const category = getCarCategoryTag(car, ratings.piRating);
  const tierClass =
    ratings.classLabel === 'X' ? 'tier-x' : ratings.classLabel === 'S2' ? 'tier-s2' : '';

  const segRows = [
    { label: 'HIZ', stock: ratings.radarStock[0], tuned: ratings.radarTuned[0] },
    { label: 'HIZLANMA', stock: ratings.radarStock[1], tuned: ratings.radarTuned[1] },
    { label: 'TUTUŞ', stock: ratings.radarStock[2], tuned: ratings.radarTuned[2] },
    { label: 'FREN', stock: ratings.radarStock[3], tuned: ratings.radarTuned[3] },
  ];

  return (
    <header className="sr-telemetry-header" aria-label="Araç telemetri başlığı">
      <div className="sr-header-logo">
        <BrandEmblemSvg brand={brandKey} size={30} />
      </div>
      <div className="sr-header-content">
        <div className="pi-badge-pair">
          <span className={`pi-badge-cat ${tierClass}`}>{category}</span>
          <span className="pi-badge-score">
            {ratings.classLabel} {ratings.piRating}
          </span>
        </div>

        <h1 className="sr-car-title">{car.fullName}</h1>
        <div className="sr-car-summary">
          {tuned.horsepower} HP • {tuned.torqueNm} Nm • {drivetrain.driveLayout}
        </div>

        <div className="sr-seg-bars" aria-label="Performans barları">
          {segRows.map((row) => {
            const stockLit = Math.round(row.stock * 12);
            const tunedLit = Math.round(row.tuned * 12);
            return (
              <div key={row.label} className="sr-seg-row">
                <span className="sr-seg-label">{row.label}</span>
                <div className="sr-seg-track" aria-hidden="true">
                  {SEG_12.map((idx) => {
                    const isGain = idx >= stockLit && idx < tunedLit;
                    const isLit = idx < stockLit;
                    return (
                      <span
                        key={idx}
                        className={`sr-seg-cell ${isGain ? 'gain' : isLit ? 'lit' : ''}`}
                      />
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </header>
  );
});

/* ==================== 2. TOP-RIGHT QUICK TOOLS & START CTA ==================== */
const ShowroomTopActions = memo(function ShowroomTopActions({
  onStartDrive,
}: {
  onStartDrive: () => void;
}) {
  const volume = useConfiguratorStore((s) => s.volume);
  const headlightsOn = useConfiguratorStore((s) => s.headlightsOn);
  const doors = useConfiguratorStore((s) => s.doors);
  const cameraView = useConfiguratorStore((s) => s.cameraView);
  const setVolume = useConfiguratorStore((s) => s.setVolume);
  const toggleHeadlights = useConfiguratorStore((s) => s.toggleHeadlights);
  const toggleAllDoors = useConfiguratorStore((s) => s.toggleAllDoors);
  const setCameraView = useConfiguratorStore((s) => s.setCameraView);
  const togglePhotoMode = useConfiguratorStore((s) => s.togglePhotoMode);
  const lastVolRef = useRef(0.1);

  const isMuted = volume <= 0.001;
  const anyDoorOpen = areAnyDoorsOpen(doors);

  const handleToggleMute = () => {
    if (isMuted) {
      const next = lastVolRef.current > 0.05 ? lastVolRef.current : 0.1;
      setVolume(next);
      v10Audio.setVolume(next);
    } else {
      lastVolRef.current = volume;
      setVolume(0);
      v10Audio.setVolume(0);
    }
  };

  const handleCycleCam = () => {
    const idx = SHOWROOM_CAM_CYCLE.indexOf(cameraView);
    const next = SHOWROOM_CAM_CYCLE[(idx + 1) % SHOWROOM_CAM_CYCLE.length];
    setCameraView(next);
  };

  return (
    <div className="sr-top-actions">
      <div className="sr-quick-capsule" role="toolbar" aria-label="Showroom hızlı araçlar">
        <button
          type="button"
          className={`sr-quick-btn ${headlightsOn ? 'active' : ''}`}
          onClick={toggleHeadlights}
          aria-label="Farları aç/kapa"
          title="Farlar (L)"
        >
          <Lightbulb size={16} />
        </button>
        <button
          type="button"
          className={`sr-quick-btn ${anyDoorOpen ? 'active' : ''}`}
          onClick={toggleAllDoors}
          aria-label="Kapıları aç/kapa"
          title="Kapılar"
        >
          <DoorOpen size={16} />
        </button>
        <button
          type="button"
          className="sr-quick-btn"
          onClick={handleCycleCam}
          aria-label="Kamera açısını değiştir"
          title="Kamera Açısı"
        >
          <Camera size={16} />
        </button>
        <button
          type="button"
          className="sr-quick-btn"
          onClick={togglePhotoMode}
          aria-label="Fotoğraf Modu"
          title="Fotoğraf Modu (P)"
        >
          <Sparkles size={16} />
        </button>
        <button
          type="button"
          className={`sr-quick-btn ${isMuted ? 'muted' : ''}`}
          onClick={handleToggleMute}
          aria-label={isMuted ? 'Sesi aç' : 'Sesi kapat'}
          title={isMuted ? 'Sesi aç' : 'Sesi kapat'}
        >
          {isMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
        </button>
      </div>

      <button type="button" className="sr-start-btn" onClick={onStartDrive}>
        <span className="sr-start-btn-inner">
          <Play size={16} fill="currentColor" />
          <span>SÜRÜŞE BAŞLA</span>
        </span>
      </button>
    </div>
  );
});

/* ==================== DRAWER 1: GARAJ (PI BADGE + SILHOUETTE + SEGMENTED BAR) ==================== */
const GarageCarCard = memo(function GarageCarCard({
  car,
  active,
  staggerIdx,
  onSelect,
  onPreload,
}: {
  car: BmwCarSpec;
  active: boolean;
  staggerIdx: number;
  onSelect: (id: BmwCarSpec['id']) => void;
  onPreload: (url: string | undefined) => void;
}) {
  const meta = GARAGE_CARD_META.get(car.id)!;
  return (
    <button
      type="button"
      role="option"
      aria-selected={active}
      className={`gr-car-card sr-stagger-card ${active ? 'active' : ''}`}
      style={{ '--stagger-i': staggerIdx } as CSSProperties}
      onPointerEnter={() => onPreload(car.modelCandidates[0]?.url)}
      onClick={() => {
        v10Audio.playUiTick('click');
        onSelect(car.id);
      }}
    >
      <div className="gr-card-head">
        <span className="gr-pi-mini">
          {meta.classLabel} {meta.piRating}
        </span>
        <span className="gr-drive-badge">{meta.driveLayout}</span>
      </div>

      <div className="gr-card-silhouette" aria-hidden="true">
        <CarSilhouetteSvg
          car={car}
          paintHex={meta.primaryPaint}
          active={active}
          floorGlow={meta.floorGlow}
        />
      </div>

      <div className="gr-car-name-row">
        <span className="gr-car-name">{car.shortLabel}</span>
        <span className="gr-car-hp">{car.horsepower} HP</span>
      </div>

      <div className="gr-mini-seg" aria-hidden="true">
        {SEG_10.map((i) => (
          <i key={i} className={i < meta.litSegs ? 'lit' : ''} />
        ))}
      </div>
    </button>
  );
});

const GarageDrawerContent = memo(function GarageDrawerContent({
  brandFilter,
}: {
  brandFilter: 'all' | ShowroomBrandKey;
}) {
  const activeCarId = useConfiguratorStore((s) => s.activeCarId);
  const selectCar = useConfiguratorStore((s) => s.selectCar);
  const rowRef = useRef<HTMLDivElement>(null);

  const cars = useMemo(() => {
    if (brandFilter === 'all') return BMW_FLEET;
    return SHOWROOM_BRAND_GROUPS.find((g) => g.id === brandFilter)?.cars ?? BMW_FLEET;
  }, [brandFilter]);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      const el = rowRef.current?.querySelector<HTMLElement>('.gr-car-card.active');
      el?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [activeCarId, brandFilter]);

  const preload = useCallback((url: string | undefined) => {
    if (url) requestGlbPreload(url, (u) => useGLTF.preload(u), (u) => useGLTF.clear(u));
  }, []);

  const handleSelect = useCallback(
    (id: BmwCarSpec['id']) => {
      startTransition(() => {
        selectCar(id);
      });
    },
    [selectCar],
  );

  return (
    <div ref={rowRef} className="gr-car-row" role="listbox" aria-label="Araç kartları">
      {cars.map((car, idx) => (
        <GarageCarCard
          key={car.id}
          car={car}
          active={car.id === activeCarId}
          staggerIdx={Math.min(idx, 8)}
          onSelect={handleSelect}
          onPreload={preload}
        />
      ))}
    </div>
  );
});

/* ==================== DRAWER 2: MODİFİYE (MOTOR | DIŞ GÖRÜNÜM | İNCELEME) ==================== */
const ModifyDrawerContent = memo(function ModifyDrawerContent({
  major,
  motorSub,
  exteriorSub,
  onEngineToggle,
}: {
  major: ModifyMajor;
  motorSub: MotorSubTab;
  exteriorSub: ExteriorSubTab;
  onEngineToggle: () => void;
}) {
  const activeCarId = useConfiguratorStore((s) => s.activeCarId);
  const paintId = useConfiguratorStore((s) => s.paintId);
  const paintFinish = useConfiguratorStore((s) => s.paintFinish);
  const customPaintHex = useConfiguratorStore((s) => s.customPaintHex);
  const wheelId = useConfiguratorStore((s) => s.wheelId);
  const wheelSizeInch = useConfiguratorStore((s) => s.wheelSizeInch);
  const windowTint = useConfiguratorStore((s) => s.windowTint);
  const spoiler = useConfiguratorStore((s) => s.spoiler);
  const tuningStage = useConfiguratorStore((s) => s.tuningStage);
  const turboIntake = useConfiguratorStore((s) => s.turboIntake);
  const suspensionStiffness = useConfiguratorStore((s) => s.suspensionStiffness);
  const gearRatioPreset = useConfiguratorStore((s) => s.gearRatioPreset);
  const varexOpen = useConfiguratorStore((s) => s.varexOpen);
  const rideHeightMm = useConfiguratorStore((s) => s.rideHeightMm);
  const transmissionMode = useConfiguratorStore((s) => s.transmissionMode);
  const absEnabled = useConfiguratorStore((s) => s.absEnabled);
  const hoodOpen = useConfiguratorStore((s) => s.hoodOpen);
  const trunkOpen = useConfiguratorStore((s) => s.trunkOpen);
  const doors = useConfiguratorStore((s) => s.doors);
  const seatedSeat = useConfiguratorStore((s) => s.seatedSeat);
  const headlightsOn = useConfiguratorStore((s) => s.headlightsOn);
  const angelEyesOn = useConfiguratorStore((s) => s.angelEyesOn);
  const angelEyesColor = useConfiguratorStore((s) => s.angelEyesColor);
  const angelEyesEffect = useConfiguratorStore((s) => s.angelEyesEffect);
  const signalMode = useConfiguratorStore((s) => s.signalMode);

  const setPaintId = useConfiguratorStore((s) => s.setPaintId);
  const setPaintFinish = useConfiguratorStore((s) => s.setPaintFinish);
  const setCustomPaintHex = useConfiguratorStore((s) => s.setCustomPaintHex);
  const setWheelId = useConfiguratorStore((s) => s.setWheelId);
  const setWheelSizeInch = useConfiguratorStore((s) => s.setWheelSizeInch);
  const setWindowTint = useConfiguratorStore((s) => s.setWindowTint);
  const setSpoiler = useConfiguratorStore((s) => s.setSpoiler);
  const setTuningStage = useConfiguratorStore((s) => s.setTuningStage);
  const setTurboIntake = useConfiguratorStore((s) => s.setTurboIntake);
  const setSuspensionStiffness = useConfiguratorStore((s) => s.setSuspensionStiffness);
  const setGearRatioPreset = useConfiguratorStore((s) => s.setGearRatioPreset);
  const toggleVarex = useConfiguratorStore((s) => s.toggleVarex);
  const setRideHeightMm = useConfiguratorStore((s) => s.setRideHeightMm);
  const setTransmissionMode = useConfiguratorStore((s) => s.setTransmissionMode);
  const toggleAbs = useConfiguratorStore((s) => s.toggleAbs);
  const toggleHood = useConfiguratorStore((s) => s.toggleHood);
  const toggleTrunk = useConfiguratorStore((s) => s.toggleTrunk);
  const toggleDoor = useConfiguratorStore((s) => s.toggleDoor);
  const toggleAllDoors = useConfiguratorStore((s) => s.toggleAllDoors);
  const setSeatedSeat = useConfiguratorStore((s) => s.setSeatedSeat);
  const toggleHeadlights = useConfiguratorStore((s) => s.toggleHeadlights);
  const setAngelEyesOn = useConfiguratorStore((s) => s.setAngelEyesOn);
  const setAngelEyesColor = useConfiguratorStore((s) => s.setAngelEyesColor);
  const setAngelEyesEffect = useConfiguratorStore((s) => s.setAngelEyesEffect);
  const setSignalMode = useConfiguratorStore((s) => s.setSignalMode);

  const car = getCarById(activeCarId);
  const drivetrain = getCarDrivetrain(car.id);
  const tuned = useMemo(
    () =>
      computeTunedPerformance(car, drivetrain, tuningStage, {
        turboIntake,
        gearRatioPreset,
      }),
    [car, drivetrain, tuningStage, turboIntake, gearRatioPreset],
  );
  const activePaint = getCarPaintById(car, paintId);
  const anyDoorOpen = areAnyDoorsOpen(doors);
  const isCoupe = car.bodyStyle === 'coupe';

  /* ---------- MOTOR ---------- */
  if (major === 'motor' && motorSub === 'stage') {
    return (
      <div className="ui-row-grid ui-cols-2">
        <div className="ui-group">
          <div className="ui-group-head">
            <span className="ui-group-label">STAGE 1–3 ECU YAZILIM</span>
            <span className="ui-group-val">{tuned.stageTag}</span>
          </div>
          <div className="ui-btn-grid-4">
            {TUNING_STAGES.map((stg) => (
              <button
                key={stg.id}
                type="button"
                className={`ui-chip ${tuningStage === stg.id ? 'active' : ''}`}
                onClick={() => setTuningStage(stg.id)}
                title={stg.description}
              >
                <WatermarkIcon name="ecu" size={28} />
                <span>{stg.shortLabel}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="ui-group">
          <div className="ui-group-head">
            <span className="ui-group-label">CANLI PERFORMANS KAZANCI</span>
            <span className="ui-group-val">{tuned.drivetrain.topSpeedKmh} km/h Vmax</span>
          </div>
          <div className="ui-stat-strip">
            <span>
              <strong>{tuned.horsepower}</strong> HP
              {tuned.horsepower > car.horsepower && (
                <em className="ui-stat-delta">+{tuned.horsepower - car.horsepower}</em>
              )}
            </span>
            <span>
              <strong>{tuned.torqueNm}</strong> Nm
            </span>
            <span>
              0–100: <strong>{tuned.drivetrain.zeroToHundredSec}s</strong>
            </span>
            <span>
              Çekiş: <strong>{tuned.drivetrain.driveLayout}</strong>
            </span>
            {tuned.hasTurboBov && <span className="ui-bov-tag">BOV</span>}
          </div>
        </div>
      </div>
    );
  }

  if (major === 'motor' && motorSub === 'turbo') {
    return (
      <div className="ui-row-grid ui-cols-2">
        <div className="ui-group">
          <div className="ui-group-head">
            <span className="ui-group-label">TURBO &amp; HAVA EMME KİTİ</span>
            <span className="ui-group-val">{tuned.hasTurboBov ? 'BOV Aktif' : 'Atmosferik'}</span>
          </div>
          <div className="ui-btn-grid-2">
            {TURBO_INTAKE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`ui-theme-card ${opt.id === 'big_turbo' ? 'theme-topspeed' : 'theme-dyno'} ${turboIntake === opt.id ? 'active' : ''}`}
                onClick={() => setTurboIntake(opt.id)}
              >
                <WatermarkIcon name={opt.id === 'cold_air' ? 'intake' : 'turbo'} size={42} />
                <span className="ui-theme-copy">
                  <strong>{opt.label}</strong>
                  <small>{opt.description}</small>
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="ui-group">
          <div className="ui-group-head">
            <span className="ui-group-label">GAZ TEPKİSİ &amp; BOV SES TESTİ</span>
            <span className="ui-group-val">Tepki x{tuned.throttleResponseMult}</span>
          </div>
          <EnginePedalControls engineCode={car.engineCode} onEngineToggle={onEngineToggle} />
          <EngineRpmBar redlineRpm={car.redlineRpm} />
        </div>
      </div>
    );
  }

  if (major === 'motor' && motorSub === 'exhaust') {
    return (
      <div className="ui-row-grid ui-cols-2">
        <div className="ui-group">
          <div className="ui-group-head">
            <span className="ui-group-label">EGZOZ &amp; VAREX VALF SİSTEMİ</span>
            <span className="ui-group-val">{varexOpen ? 'Düz Boru (Açık)' : 'Valf Kapalı'}</span>
          </div>
          <button
            type="button"
            className={`ui-theme-card theme-topspeed ${varexOpen ? 'active' : ''}`}
            onClick={() => {
              const next = !varexOpen;
              toggleVarex();
              v10Audio.setVarexOpen(next, true);
            }}
            aria-pressed={varexOpen}
          >
            <WatermarkIcon name="exhaust" size={44} />
            <span className="ui-theme-icon">
              <Wind size={16} />
            </span>
            <span className="ui-theme-copy">
              <strong>{varexOpen ? 'VAREX AÇIK — POPS & BANGS + ALEV' : 'VAREX KAPALI (AÇMAK İÇİN TIKLA · V)'}</strong>
              <small>VANALI EGZOZ SİSTEMİ · KISAYOL: V</small>
            </span>
          </button>
          <EngineRpmBar redlineRpm={car.redlineRpm} />
        </div>

        <div className="ui-group">
          <div className="ui-group-head">
            <span className="ui-group-label">{car.engineLabel} SES TESTİ</span>
            <span className="ui-group-val">{car.engineCode}</span>
          </div>
          <EnginePedalControls engineCode={car.engineCode} onEngineToggle={onEngineToggle} />
        </div>
      </div>
    );
  }

  if (major === 'motor' && motorSub === 'suspension') {
    return (
      <div className="ui-row-grid ui-cols-2">
        <div className="ui-group">
          <div className="ui-group-head">
            <span className="ui-group-label">AIR RIDE ALÇALTMA</span>
            <span className="ui-group-val">{rideHeightMm === 0 ? 'Stok' : `${rideHeightMm} mm`}</span>
          </div>
          <div className="ui-btn-grid-4">
            {SUSPENSION_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`ui-chip ${rideHeightMm === p.mm ? 'active' : ''}`}
                onClick={() => setRideHeightMm(p.mm)}
              >
                <WatermarkIcon name="suspension" size={26} />
                <span>{p.label}</span>
              </button>
            ))}
          </div>
          <div className="ui-slider-row">
            <span>Seviye</span>
            <input
              type="range"
              min={-80}
              max={0}
              step={5}
              value={rideHeightMm}
              aria-label="Süspansiyon alçaltma"
              onChange={(e) => setRideHeightMm(Number(e.target.value))}
            />
            <strong>{rideHeightMm}</strong>
          </div>
        </div>

        <div className="ui-group">
          <div className="ui-group-head">
            <span className="ui-group-label">SÜSPANSİYON SERTLİĞİ &amp; FREN SİSTEMİ</span>
            <span className="ui-group-val">ABS {absEnabled ? 'Açık' : 'Kapalı'}</span>
          </div>
          <div className="ui-btn-grid-3">
            {SUSPENSION_STIFFNESS_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`ui-chip ${suspensionStiffness === opt.id ? 'active' : ''}`}
                onClick={() => setSuspensionStiffness(opt.id)}
              >
                <WatermarkIcon name="suspension" size={26} />
                <span>{opt.label}</span>
              </button>
            ))}
          </div>
          <PillToggle label="ABS Fren Desteği" checked={absEnabled} onToggle={toggleAbs} />
        </div>
      </div>
    );
  }

  if (major === 'motor' && motorSub === 'transmission') {
    return (
      <div className="ui-row-grid ui-cols-2">
        <div className="ui-group">
          <div className="ui-group-head">
            <span className="ui-group-label">ŞANZIMAN MODU</span>
            <span className="ui-group-val">{drivetrain.transmissionLabel}</span>
          </div>
          <div className="ui-btn-grid-2">
            <button
              type="button"
              className={`ui-chip ${transmissionMode === 'auto' ? 'active' : ''}`}
              onClick={() => setTransmissionMode('auto')}
            >
              <WatermarkIcon name="gearbox" size={28} />
              <span>Otomatik (AT)</span>
            </button>
            <button
              type="button"
              className={`ui-chip ${transmissionMode === 'manual' ? 'active' : ''}`}
              onClick={() => setTransmissionMode('manual')}
            >
              <WatermarkIcon name="gearbox" size={28} />
              <span>Manuel (MT · E/Q)</span>
            </button>
          </div>
        </div>

        <div className="ui-group">
          <div className="ui-group-head">
            <span className="ui-group-label">SON DİŞLİ / VİTES ORANI</span>
            <span className="ui-group-val">{tuned.drivetrain.topSpeedKmh} km/h</span>
          </div>
          <div className="ui-btn-grid-3">
            {GEAR_RATIO_OPTIONS.map((gr) => (
              <button
                key={gr.id}
                type="button"
                className={`ui-chip ${gearRatioPreset === gr.id ? 'active' : ''}`}
                onClick={() => setGearRatioPreset(gr.id)}
              >
                <WatermarkIcon name="gearbox" size={26} />
                <span>{gr.label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  /* ---------- DIŞ GÖRÜNÜM ---------- */
  if (major === 'exterior' && exteriorSub === 'paint') {
    return (
      <div className="ui-row-grid ui-cols-2">
        <div className="ui-group">
          <div className="ui-group-head">
            <span className="ui-group-label">OEM BOYA NUMUNELERİ</span>
            <span className="ui-group-val">
              {customPaintHex ? customPaintHex.toUpperCase() : activePaint.oemName}
            </span>
          </div>
          <div className="ui-paint-row">
            {car.paints.map((p) => {
              const selected = !customPaintHex && p.id === paintId;
              return (
                <button
                  key={p.id}
                  type="button"
                  className={`ui-paint-swatch ${selected ? 'active' : ''}`}
                  onClick={() => setPaintId(p.id)}
                  title={p.oemName}
                >
                  <span className="ui-paint-sample" style={{ background: p.hex }} />
                  <span>{p.name}</span>
                </button>
              );
            })}
            <label className="ui-color-circle-picker" title="Özel renk seç">
              <input
                type="color"
                value={customPaintHex ?? activePaint.hex}
                onChange={(e) => setCustomPaintHex(e.target.value)}
              />
              <span>Özel</span>
            </label>
          </div>
        </div>

        <div className="ui-group">
          <div className="ui-group-head">
            <span className="ui-group-label">KAPLAMA (PARLAK / SATEN / MAT / KROM)</span>
            <span className="ui-group-val">{paintFinish.toUpperCase()}</span>
          </div>
          <div className="ui-btn-grid-4">
            {PAINT_FINISH_OPTIONS.map((fin) => (
              <button
                key={fin.id}
                type="button"
                className={`ui-chip ${paintFinish === fin.id ? 'active' : ''}`}
                onClick={() => setPaintFinish(fin.id)}
              >
                <WatermarkIcon name="finish" size={26} />
                <span>{fin.label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (major === 'exterior' && exteriorSub === 'wheels') {
    return (
      <div className="ui-row-grid ui-cols-2">
        <div className="ui-group">
          <div className="ui-group-head">
            <span className="ui-group-label">JANT MODELİ &amp; YÜZEYİ</span>
            <span className="ui-group-val">{WHEEL_OPTIONS.find((w) => w.id === wheelId)?.finish}</span>
          </div>
          <div className="ui-btn-grid-3">
            {WHEEL_OPTIONS.map((w) => (
              <button
                key={w.id}
                type="button"
                className={`ui-chip ${wheelId === w.id ? 'active' : ''}`}
                onClick={() => setWheelId(w.id)}
              >
                <WatermarkIcon name="wheel" size={28} />
                <span>{w.name}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="ui-group">
          <div className="ui-group-head">
            <span className="ui-group-label">JANT ÇAPI (İNÇ)</span>
            <span className="ui-group-val">{wheelSizeInch}&quot;</span>
          </div>
          <div className="ui-btn-grid-4">
            {WHEEL_SIZE_OPTIONS.map((sz) => (
              <button
                key={sz.inch}
                type="button"
                className={`ui-chip ${wheelSizeInch === sz.inch ? 'active' : ''}`}
                onClick={() => setWheelSizeInch(sz.inch)}
              >
                <WatermarkIcon name="wheel" size={26} />
                <span>{sz.label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (major === 'exterior' && exteriorSub === 'spoiler') {
    return (
      <div className="ui-group">
        <div className="ui-group-head">
          <span className="ui-group-label">ARKA SPOİLER &amp; AERO KANAT</span>
          <span className="ui-group-val">{SPOILER_OPTIONS.find((s) => s.id === spoiler)?.description}</span>
        </div>
        <div className="ui-btn-grid-4">
          {SPOILER_OPTIONS.map((sp) => (
            <button
              key={sp.id}
              type="button"
              className={`ui-theme-card theme-studio ${spoiler === sp.id ? 'active' : ''}`}
              onClick={() => setSpoiler(sp.id)}
            >
              <WatermarkIcon name="spoiler" size={40} />
              <span className="ui-theme-copy">
                <strong>{sp.label}</strong>
                <small>{sp.description}</small>
              </span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (major === 'exterior' && exteriorSub === 'optics') {
    return (
      <div className="ui-row-grid ui-cols-2">
        <div className="ui-group">
          <div className="ui-group-head">
            <span className="ui-group-label">FARLAR &amp; ANGEL EYES RENGİ</span>
            <span className="ui-group-val">
              {angelEyesEffect === 'static' ? angelEyesColor.toUpperCase() : getAngelEyesEffectLabel(angelEyesEffect)}
            </span>
          </div>
          <div className="ui-btn-grid-2">
            <PillToggle label="Angel Eyes" checked={angelEyesOn} onToggle={() => setAngelEyesOn(!angelEyesOn)} />
            <PillToggle label="Xenon Far" checked={headlightsOn} onToggle={toggleHeadlights} />
          </div>
          <div className="ui-angel-dots">
            {ANGEL_EYE_PRESETS.map((preset) => {
              const active = angelEyesColor.toLowerCase() === preset.hex.toLowerCase();
              return (
                <button
                  key={preset.id}
                  type="button"
                  className={`ui-angel-dot ${active ? 'active' : ''}`}
                  style={{ background: preset.hex }}
                  title={preset.name}
                  aria-label={`Angel Eyes rengi: ${preset.name}`}
                  onClick={() => setAngelEyesColor(preset.hex)}
                />
              );
            })}
            <label className="ui-angel-picker" title="Özel Angel Eyes rengi">
              <input
                type="color"
                value={angelEyesColor}
                aria-label="Özel Angel Eyes rengi"
                onChange={(e) => setAngelEyesColor(e.target.value)}
              />
            </label>
          </div>
        </div>

        <div className="ui-group">
          <div className="ui-group-head">
            <span className="ui-group-label">RGBW EFEKTLER &amp; SİNYALLER</span>
            <span className="ui-group-val">{signalMode === 'off' ? 'Kapalı' : signalMode.toUpperCase()}</span>
          </div>
          <div className="ui-btn-grid-4">
            {ANGEL_EYES_EFFECTS.map((ef) => {
              const active = angelEyesOn && angelEyesEffect === ef.id;
              return (
                <button
                  key={ef.id}
                  type="button"
                  className={`ui-chip ${active ? 'active' : ''}`}
                  onClick={() => setAngelEyesEffect(ef.id)}
                >
                  {ef.label}
                </button>
              );
            })}
          </div>
          <div className="ui-btn-grid-3">
            <button type="button" className={`ui-chip ${signalMode === 'left' ? 'active' : ''}`} onClick={() => setSignalMode('left')}>
              <ArrowLeft size={13} />
              <span>Sol</span>
            </button>
            <button type="button" className={`ui-chip ${signalMode === 'hazard' ? 'active' : ''}`} onClick={() => setSignalMode('hazard')}>
              <TriangleAlert size={13} />
              <span>Dörtlü</span>
            </button>
            <button type="button" className={`ui-chip ${signalMode === 'right' ? 'active' : ''}`} onClick={() => setSignalMode('right')}>
              <span>Sağ</span>
              <ArrowRight size={13} />
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (major === 'exterior' && exteriorSub === 'tint') {
    return (
      <div className="ui-group">
        <div className="ui-group-head">
          <span className="ui-group-label">CAM FİLMİ KOYULUĞU</span>
          <span className="ui-group-val">{WINDOW_TINT_OPTIONS.find((t) => t.id === windowTint)?.label}</span>
        </div>
        <div className="ui-btn-grid-4">
          {WINDOW_TINT_OPTIONS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`ui-chip ${windowTint === t.id ? 'active' : ''}`}
              onClick={() => setWindowTint(t.id)}
            >
              <WatermarkIcon name="tint" size={28} />
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  /* ---------- İNCELEME ---------- */
  return (
    <div className="ui-row-grid ui-cols-2">
      <div className="ui-group">
        <div className="ui-group-head">
          <span className="ui-group-label">KAPI / KAPUT / BAGAJ</span>
          <span className="ui-group-val">{isCoupe ? '2 Kapı' : '4 Kapı'}</span>
        </div>
        <div className="ui-btn-grid-3">
          <button type="button" className={`ui-chip ${hoodOpen ? 'active' : ''}`} onClick={toggleHood}>
            <WatermarkIcon name="door" size={26} />
            <span>Kaput</span>
          </button>
          <button type="button" className={`ui-chip ${trunkOpen ? 'active' : ''}`} onClick={toggleTrunk}>
            <WatermarkIcon name="door" size={26} />
            <span>Bagaj</span>
          </button>
          <button type="button" className={`ui-chip ${anyDoorOpen ? 'active' : ''}`} onClick={toggleAllDoors}>
            <WatermarkIcon name="door" size={26} />
            <span>{anyDoorOpen ? 'Kapat' : 'Tüm Kapılar'}</span>
          </button>
        </div>
        <div className="ui-btn-grid-4">
          <button type="button" className={`ui-chip ${doors.frontLeft ? 'active' : ''}`} onClick={() => toggleDoor('frontLeft')}>
            Sol Ön
          </button>
          <button type="button" className={`ui-chip ${doors.frontRight ? 'active' : ''}`} onClick={() => toggleDoor('frontRight')}>
            Sağ Ön
          </button>
          {!isCoupe && (
            <>
              <button type="button" className={`ui-chip ${doors.rearLeft ? 'active' : ''}`} onClick={() => toggleDoor('rearLeft')}>
                Sol Arka
              </button>
              <button type="button" className={`ui-chip ${doors.rearRight ? 'active' : ''}`} onClick={() => toggleDoor('rearRight')}>
                Sağ Arka
              </button>
            </>
          )}
        </div>
      </div>

      <div className="ui-group">
        <div className="ui-group-head">
          <span className="ui-group-label">
            <Armchair size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />
            İÇ KABİN KOLTUK ÖNİZLEMESİ
          </span>
          <span className="ui-group-val">
            {seatedSeat === 'none' ? 'Dış Görünüm' : getSeatPreset(seatedSeat).shortLabel}
          </span>
        </div>
        <div className="ui-btn-grid-4">
          {SEAT_PRESETS.map((seat) => (
            <button
              key={seat.id}
              type="button"
              className={`ui-chip ${seatedSeat === seat.id ? 'active' : ''}`}
              onClick={() => setSeatedSeat(seat.id)}
            >
              <WatermarkIcon name="seat" size={26} />
              <span>{seat.shortLabel}</span>
            </button>
          ))}
        </div>
        {seatedSeat !== 'none' && (
          <button type="button" className="ui-chip active" onClick={() => setSeatedSeat('none')}>
            <LogOut size={13} />
            <span>Araçtan Çık</span>
          </button>
        )}
      </div>
    </div>
  );
});

/* ==================== DRAWER 3: HARİTA & MOD (LANDSCAPE PREVIEW CARDS + PILL TOGGLES) ==================== */
const MapDrawerContent = memo(function MapDrawerContent({
  tab,
  preferredDriveVenue,
  onSelectVenue,
  onSelectGameMode,
}: {
  tab: MapTab;
  preferredDriveVenue: 'mountain' | 'highway' | 'topspeed' | 'dyno';
  onSelectVenue: (id: VenueId) => void;
  onSelectGameMode: (mode: GameMode) => void;
}) {
  const venueId = useConfiguratorStore((s) => s.venueId);
  const gameMode = useConfiguratorStore((s) => s.gameMode);
  const trafficEnabled = useConfiguratorStore((s) => s.trafficEnabled);
  const ghostEnabled = useConfiguratorStore((s) => s.ghostEnabled);
  const steeringMode = useConfiguratorStore((s) => s.steeringMode);
  const absEnabled = useConfiguratorStore((s) => s.absEnabled);
  const tcsEnabled = useConfiguratorStore((s) => s.tcsEnabled);
  const bestTimeAttackSec = useConfiguratorStore((s) => s.bestTimeAttackSec);
  const bestDriftScore = useConfiguratorStore((s) => s.bestDriftScore);
  const timeOfDay = useConfiguratorStore((s) => s.timeOfDay);
  const weatherMode = useConfiguratorStore((s) => s.weatherMode);

  const toggleTraffic = useConfiguratorStore((s) => s.toggleTraffic);
  const toggleGhostEnabled = useConfiguratorStore((s) => s.toggleGhostEnabled);
  const setSteeringMode = useConfiguratorStore((s) => s.setSteeringMode);
  const toggleAbs = useConfiguratorStore((s) => s.toggleAbs);
  const toggleTcs = useConfiguratorStore((s) => s.toggleTcs);
  const setTimeOfDay = useConfiguratorStore((s) => s.setTimeOfDay);
  const setWeatherMode = useConfiguratorStore((s) => s.setWeatherMode);

  if (tab === 'venue') {
    return (
      <div className="map-layout-grid">
        <div className="ui-group">
          <div className="ui-group-head">
            <span className="ui-group-label">MEKAN SEÇİMİ</span>
            <span className="ui-group-val">
              Sürüş: {VENUE_CARDS.find((v) => v.id === preferredDriveVenue)?.label}
            </span>
          </div>
          <div className="venue-visual-strip">
            {VENUE_CARDS.map((v) => {
              const active = venueId === v.id || (v.isDrive && preferredDriveVenue === v.id);
              return (
                <button
                  key={v.id}
                  type="button"
                  className={`venue-visual-card ${active ? 'active' : ''}`}
                  onClick={() => onSelectVenue(v.id)}
                >
                  <VenuePreviewSvg venue={v.id} />
                  <span className="venue-card-scrim" aria-hidden="true" />
                  <span className="venue-card-copy">
                    <strong>{v.label}</strong>
                    <small>{v.sub}</small>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="ui-group">
          <div className="ui-group-head">
            <span className="ui-group-label">OYUN MODU &amp; ANAHTARLAR</span>
          </div>
          <div className="ui-btn-grid-3">
            {(
              [
                { id: 'free_roam', label: 'Serbest', sub: 'AÇIK YOL', wm: 'steering' as WatermarkIconName },
                {
                  id: 'time_attack',
                  label: 'Time Attack',
                  sub: bestTimeAttackSec ? formatStageTime(bestTimeAttackSec) : '3 SEKTÖR',
                  wm: 'stopwatch' as WatermarkIconName,
                },
                {
                  id: 'drift_challenge',
                  label: 'Drift',
                  sub: bestDriftScore > 0 ? TR_INT.format(bestDriftScore) : 'KOMBO',
                  wm: 'drift' as WatermarkIconName,
                },
              ] as const
            ).map((gm) => (
              <button
                key={gm.id}
                type="button"
                className={`mode-diag-card ${gameMode === gm.id ? 'active' : ''}`}
                onClick={() => onSelectGameMode(gm.id)}
              >
                <WatermarkIcon name={gm.wm} size={38} />
                <span className="ui-theme-copy">
                  <strong>{gm.label}</strong>
                  <small>{gm.sub}</small>
                </span>
              </button>
            ))}
          </div>
          <div className="ui-btn-grid-2">
            <PillToggle label="Trafik Akışı" checked={trafficEnabled} onToggle={toggleTraffic} />
            <PillToggle label="Hayalet Araç" checked={ghostEnabled} onToggle={toggleGhostEnabled} />
          </div>
        </div>
      </div>
    );
  }

  if (tab === 'atmosphere') {
    return (
      <div className="ui-row-grid ui-cols-2">
        <div className="ui-group">
          <div className="ui-group-head">
            <span className="ui-group-label">GÜN SAATİ</span>
          </div>
          <div className="ui-btn-grid-3">
            {(
              [
                { id: 'noon', label: 'Gündüz', sub: 'AÇIK GÜNEŞ', theme: 'theme-noon', wm: 'sun' as WatermarkIconName, icon: <Sun size={16} /> },
                { id: 'sunset', label: 'Gün Batımı', sub: 'ALTIN IŞIK', theme: 'theme-sunset', wm: 'sunset' as WatermarkIconName, icon: <Sparkles size={16} /> },
                { id: 'night', label: 'Gece', sub: 'FAR & NEON', theme: 'theme-night', wm: 'moon' as WatermarkIconName, icon: <Moon size={16} /> },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                className={`ui-theme-card ${t.theme} ${timeOfDay === t.id ? 'active' : ''}`}
                onClick={() => setTimeOfDay(t.id as TimeOfDay)}
              >
                <WatermarkIcon name={t.wm} size={42} />
                <span className="ui-theme-icon">{t.icon}</span>
                <span className="ui-theme-copy">
                  <strong>{t.label}</strong>
                  <small>{t.sub}</small>
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="ui-group">
          <div className="ui-group-head">
            <span className="ui-group-label">HAVA DURUMU</span>
          </div>
          <div className="ui-btn-grid-4">
            {(
              [
                { id: 'clear', label: 'Güneşli', sub: 'KURU ASFALT', theme: 'theme-noon', wm: 'sun' as WatermarkIconName, icon: <Sun size={16} /> },
                { id: 'rain', label: 'Yağmurlu', sub: 'ISLAK ZEMİN', theme: 'theme-rain', wm: 'rain' as WatermarkIconName, icon: <CloudRain size={16} /> },
                { id: 'fog', label: 'Sisli', sub: 'DÜŞÜK GÖRÜŞ', theme: 'theme-fog', wm: 'fog' as WatermarkIconName, icon: <CloudFog size={16} /> },
                { id: 'snow', label: 'Karlı', sub: 'KAYGAN YOL', theme: 'theme-snow', wm: 'snow' as WatermarkIconName, icon: <Snowflake size={16} /> },
              ] as const
            ).map((w) => (
              <button
                key={w.id}
                type="button"
                className={`ui-theme-card ${w.theme} ${weatherMode === w.id ? 'active' : ''}`}
                onClick={() => setWeatherMode(w.id as WeatherMode)}
              >
                <WatermarkIcon name={w.wm} size={40} />
                <span className="ui-theme-icon">{w.icon}</span>
                <span className="ui-theme-copy">
                  <strong>{w.label}</strong>
                  <small>{w.sub}</small>
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  /* TRAFİK & KURALLAR */
  return (
    <div className="ui-row-grid ui-cols-2">
      <div className="ui-group">
        <div className="ui-group-head">
          <span className="ui-group-label">YOL &amp; YARIŞ KURALLARI</span>
        </div>
        <div className="ui-btn-grid-2">
          <PillToggle label="Canlı Trafik" checked={trafficEnabled} onToggle={toggleTraffic} />
          <PillToggle label="Hayalet Araç" checked={ghostEnabled} onToggle={toggleGhostEnabled} />
        </div>
      </div>

      <div className="ui-group">
        <div className="ui-group-head">
          <span className="ui-group-label">SÜRÜŞ YARDIMLARI &amp; FİZİK</span>
        </div>
        <div className="ui-btn-grid-3">
          <PillToggle
            label={steeringMode === 'normal' ? 'Normal Sürüş' : 'Drift Modu'}
            checked={steeringMode === 'drift'}
            onToggle={() => setSteeringMode(steeringMode === 'normal' ? 'drift' : 'normal')}
          />
          <PillToggle label="ABS" checked={absEnabled} onToggle={toggleAbs} />
          <PillToggle label="TCS" checked={tcsEnabled} onToggle={toggleTcs} />
        </div>
      </div>
    </div>
  );
});

/* ==================== DRAWER 4: AYARLAR (PILL TOGGLES + CYAN SLIDERS) ==================== */
const SettingsDrawerContent = memo(function SettingsDrawerContent({ tab }: { tab: SettingsTab }) {
  const steeringMode = useConfiguratorStore((s) => s.steeringMode);
  const absEnabled = useConfiguratorStore((s) => s.absEnabled);
  const tcsEnabled = useConfiguratorStore((s) => s.tcsEnabled);
  const transmissionMode = useConfiguratorStore((s) => s.transmissionMode);
  const ghostEnabled = useConfiguratorStore((s) => s.ghostEnabled);
  const telemetryVisible = useConfiguratorStore((s) => s.telemetryVisible);
  const showGaugeCluster = useConfiguratorStore((s) => s.showGaugeCluster);
  const showroomTour = useConfiguratorStore((s) => s.showroomTour);
  const cameraSensitivity = useConfiguratorStore((s) => s.cameraSensitivity);
  const driveCameraMode = useConfiguratorStore((s) => s.driveCameraMode);
  const qualityMode = useConfiguratorStore((s) => s.qualityMode);
  const shadowsEnabled = useConfiguratorStore((s) => s.shadowsEnabled);
  const bloomEnabled = useConfiguratorStore((s) => s.bloomEnabled);
  const vfxDensity = useConfiguratorStore((s) => s.vfxDensity);
  const volume = useConfiguratorStore((s) => s.volume);
  const audioMix = useConfiguratorStore((s) => s.audioMix);
  const glbReport = useConfiguratorStore((s) => s.glbReport);
  const glbError = useConfiguratorStore((s) => s.glbError);
  const customAudioName = useConfiguratorStore((s) => s.customAudioName);

  const setSteeringMode = useConfiguratorStore((s) => s.setSteeringMode);
  const toggleAbs = useConfiguratorStore((s) => s.toggleAbs);
  const toggleTcs = useConfiguratorStore((s) => s.toggleTcs);
  const toggleTransmissionMode = useConfiguratorStore((s) => s.toggleTransmissionMode);
  const toggleGhostEnabled = useConfiguratorStore((s) => s.toggleGhostEnabled);
  const toggleTelemetryVisible = useConfiguratorStore((s) => s.toggleTelemetryVisible);
  const toggleGaugeCluster = useConfiguratorStore((s) => s.toggleGaugeCluster);
  const toggleShowroomTour = useConfiguratorStore((s) => s.toggleShowroomTour);
  const setCameraSensitivity = useConfiguratorStore((s) => s.setCameraSensitivity);
  const setDriveCameraMode = useConfiguratorStore((s) => s.setDriveCameraMode);
  const setQualityMode = useConfiguratorStore((s) => s.setQualityMode);
  const setShadowsEnabled = useConfiguratorStore((s) => s.setShadowsEnabled);
  const setBloomEnabled = useConfiguratorStore((s) => s.setBloomEnabled);
  const setVfxDensity = useConfiguratorStore((s) => s.setVfxDensity);
  const setVolume = useConfiguratorStore((s) => s.setVolume);
  const setAudioMix = useConfiguratorStore((s) => s.setAudioMix);
  const setGlbModel = useConfiguratorStore((s) => s.setGlbModel);
  const setGlbReport = useConfiguratorStore((s) => s.setGlbReport);
  const setGlbError = useConfiguratorStore((s) => s.setGlbError);
  const setCustomAudioName = useConfiguratorStore((s) => s.setCustomAudioName);
  const togglePhotoMode = useConfiguratorStore((s) => s.togglePhotoMode);

  const handleGlbFile = (file: File | undefined) => {
    if (!file) return;
    if (!/\.(glb|gltf)$/i.test(file.name)) {
      setGlbError('Lütfen .glb veya .gltf formatında 3D model seçin.');
      return;
    }
    const prevUrl = useConfiguratorStore.getState().glbUrl;
    if (prevUrl && prevUrl.startsWith('blob:')) URL.revokeObjectURL(prevUrl);
    setGlbModel(URL.createObjectURL(file), file.name);
  };

  const handleAudioFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      await v10Audio.loadCustomAudioFile(file);
      setCustomAudioName(file.name);
      setGlbError(null);
    } catch {
      setGlbError('Ses dosyası çözümlenemedi. MP3 veya WAV deneyin.');
    }
  };

  if (tab === 'driving') {
    return (
      <div className="ui-row-grid ui-cols-2">
        <div className="ui-group">
          <div className="ui-group-head">
            <span className="ui-group-label">DİREKSİYON &amp; YARDIMLAR</span>
          </div>
          <div className="ui-btn-grid-2">
            <button
              type="button"
              className={`ui-chip ${steeringMode === 'normal' ? 'active' : ''}`}
              onClick={() => setSteeringMode('normal')}
            >
              <WatermarkIcon name="steering" size={26} />
              <span>Normal Sürüş</span>
            </button>
            <button
              type="button"
              className={`ui-chip ${steeringMode === 'drift' ? 'active' : ''}`}
              onClick={() => setSteeringMode('drift')}
            >
              <WatermarkIcon name="steering" size={26} />
              <span>Drift Modu</span>
            </button>
          </div>
          <div className="ui-btn-grid-2">
            <PillToggle label="ABS Fren" checked={absEnabled} onToggle={toggleAbs} />
            <PillToggle label="TCS Çekiş" checked={tcsEnabled} onToggle={toggleTcs} />
            <PillToggle label="Manuel Vites" checked={transmissionMode === 'manual'} onToggle={toggleTransmissionMode} />
            <PillToggle label="Hayalet Araç" checked={ghostEnabled} onToggle={toggleGhostEnabled} />
          </div>
        </div>

        <div className="ui-group">
          <div className="ui-group-head">
            <span className="ui-group-label">KAMERA, KADRAN &amp; TELEMETRİ</span>
            <span className="ui-group-val">{cameraSensitivity.toFixed(1)}x</span>
          </div>
          <div className="ui-slider-row">
            <span>Hassasiyet</span>
            <input
              type="range"
              min={0.4}
              max={1.8}
              step={0.1}
              value={cameraSensitivity}
              aria-label="Kamera hassasiyeti"
              onChange={(e) => setCameraSensitivity(Number(e.target.value))}
            />
            <strong>{cameraSensitivity.toFixed(1)}x</strong>
          </div>
          <div className="ui-btn-grid-3">
            {DRIVE_CAMERA_ORDER.slice(0, 3).map((m) => (
              <button
                key={m}
                type="button"
                className={`ui-chip ${driveCameraMode === m ? 'active' : ''}`}
                onClick={() => setDriveCameraMode(m)}
              >
                {getDriveCameraLabel(m).split(' ')[0]}
              </button>
            ))}
          </div>
          <div className="ui-btn-grid-3">
            <PillToggle label="Telemetri" checked={telemetryVisible} onToggle={toggleTelemetryVisible} />
            <PillToggle label="Kadran" checked={showGaugeCluster} onToggle={toggleGaugeCluster} />
            <PillToggle label="360° Tur" checked={showroomTour} onToggle={toggleShowroomTour} />
          </div>
        </div>
      </div>
    );
  }

  if (tab === 'graphics_audio') {
    return (
      <div className="ui-row-grid ui-cols-3">
        <div className="ui-group">
          <div className="ui-group-head">
            <span className="ui-group-label">GRAFİK &amp; VFX</span>
            <span className="ui-group-val">{qualityMode === 'balanced' ? 'Akıcı 60 FPS' : 'Ultra'}</span>
          </div>
          <div className="ui-btn-grid-2">
            <button type="button" className={`ui-chip ${qualityMode === 'balanced' ? 'active' : ''}`} onClick={() => setQualityMode('balanced')}>
              <WatermarkIcon name="graphics" size={26} />
              <span>Akıcı (60 FPS)</span>
            </button>
            <button type="button" className={`ui-chip ${qualityMode === 'ultra' ? 'active' : ''}`} onClick={() => setQualityMode('ultra')}>
              <WatermarkIcon name="graphics" size={26} />
              <span>Ultra</span>
            </button>
          </div>
          <div className="ui-btn-grid-2">
            <PillToggle label="Gölgeler" checked={shadowsEnabled} onToggle={() => setShadowsEnabled(!shadowsEnabled)} />
            <PillToggle label="Bloom" checked={bloomEnabled} onToggle={() => setBloomEnabled(!bloomEnabled)} />
          </div>
          <div className="ui-btn-grid-3">
            {(
              [
                { id: 'low', label: 'VFX Düşük' },
                { id: 'medium', label: 'VFX Orta' },
                { id: 'high', label: 'VFX Yüksek' },
              ] as { id: VfxDensity; label: string }[]
            ).map((v) => (
              <button
                key={v.id}
                type="button"
                className={`ui-chip ${vfxDensity === v.id ? 'active' : ''}`}
                onClick={() => setVfxDensity(v.id)}
              >
                {v.label}
              </button>
            ))}
          </div>
        </div>

        <div className="ui-group">
          <div className="ui-group-head">
            <span className="ui-group-label">4 KANALLI SES MİKSERİ</span>
          </div>
          <div className="ui-slider-row">
            <span>Ana</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={volume}
              aria-label="Ana ses"
              onChange={(e) => {
                const v = Number(e.target.value);
                setVolume(v);
                v10Audio.setVolume(v);
              }}
            />
            <strong>{Math.round(volume * 100)}%</strong>
          </div>
          <div className="ui-slider-row">
            <span>Motor</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={audioMix.engine}
              aria-label="Motor sesi"
              onChange={(e) => {
                const v = Number(e.target.value);
                setAudioMix({ engine: v });
                v10Audio.setAudioMix({ engine: v });
              }}
            />
            <strong>{Math.round(audioMix.engine * 100)}%</strong>
          </div>
          <div className="ui-slider-row">
            <span>Egzoz</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={audioMix.exhaust}
              aria-label="Egzoz sesi"
              onChange={(e) => {
                const v = Number(e.target.value);
                setAudioMix({ exhaust: v });
                v10Audio.setAudioMix({ exhaust: v });
              }}
            />
            <strong>{Math.round(audioMix.exhaust * 100)}%</strong>
          </div>
          <div className="ui-slider-row">
            <span>Efekt</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={audioMix.effects}
              aria-label="Efekt sesi"
              onChange={(e) => {
                const v = Number(e.target.value);
                setAudioMix({ effects: v });
                v10Audio.setAudioMix({ effects: v });
              }}
            />
            <strong>{Math.round(audioMix.effects * 100)}%</strong>
          </div>
        </div>

        <div className="ui-group">
          <div className="ui-group-head">
            <span className="ui-group-label">ÖZEL MODEL, SES &amp; FOTOĞRAF</span>
          </div>
          <div className="ui-btn-grid-2">
            <label className="ui-chip" style={{ cursor: 'pointer' }}>
              <Upload size={12} />
              <span>.GLB Yükle</span>
              <input
                type="file"
                accept=".glb,.gltf"
                style={{ display: 'none' }}
                onChange={(e) => handleGlbFile(e.target.files?.[0])}
              />
            </label>
            <label className="ui-chip" style={{ cursor: 'pointer' }}>
              <Volume2 size={12} />
              <span>Özel Ses</span>
              <input
                type="file"
                accept=".mp3,.wav,.ogg,.opus,audio/*"
                style={{ display: 'none' }}
                onChange={(e) => void handleAudioFile(e.target.files?.[0])}
              />
            </label>
          </div>
          <div className="ui-btn-grid-2">
            <button type="button" className="ui-chip" onClick={togglePhotoMode}>
              <Camera size={12} />
              <span>Fotoğraf (P)</span>
            </button>
            {customAudioName ? (
              <button
                type="button"
                className="ui-chip active"
                onClick={() => {
                  v10Audio.clearCustomAudio();
                  setCustomAudioName(null);
                }}
              >
                Sesi Sıfırla
              </button>
            ) : glbReport ? (
              <button
                type="button"
                className="ui-chip active"
                onClick={() => {
                  const prevUrl = useConfiguratorStore.getState().glbUrl;
                  if (prevUrl && prevUrl.startsWith('blob:')) URL.revokeObjectURL(prevUrl);
                  setGlbModel(null, null);
                  setGlbReport(null);
                }}
              >
                .GLB Kaldır
              </button>
            ) : null}
          </div>
          {glbError && <div className="ui-group-val" style={{ color: '#f87171' }}>{glbError}</div>}
        </div>
      </div>
    );
  }

  return (
    <div className="ui-keys-grid" aria-label="Kontrol kısayolları">
      {CONTROL_SHORTCUTS.map((item) => (
        <div key={item.key} className="ui-key-item">
          <kbd>{item.key}</kbd>
          <span>{item.label}</span>
        </div>
      ))}
    </div>
  );
});

/* ==================== DRIVE MODE: LEFT SINGLE-COLUMN ICON + KEY RAIL ==================== */
const DriveLeftRail = memo(function DriveLeftRail({
  onOpenPause,
  onResetRoad,
}: {
  onOpenPause: () => void;
  onResetRoad: () => void;
}) {
  const telemetryVisible = useConfiguratorStore((s) => s.telemetryVisible);
  const transmissionMode = useConfiguratorStore((s) => s.transmissionMode);
  const driveCameraMode = useConfiguratorStore((s) => s.driveCameraMode);
  const absEnabled = useConfiguratorStore((s) => s.absEnabled);
  const tcsEnabled = useConfiguratorStore((s) => s.tcsEnabled);
  const headlightsOn = useConfiguratorStore((s) => s.headlightsOn);

  const toggleTelemetryVisible = useConfiguratorStore((s) => s.toggleTelemetryVisible);
  const toggleTransmissionMode = useConfiguratorStore((s) => s.toggleTransmissionMode);
  const cycleDriveCameraMode = useConfiguratorStore((s) => s.cycleDriveCameraMode);
  const toggleAbs = useConfiguratorStore((s) => s.toggleAbs);
  const toggleTcs = useConfiguratorStore((s) => s.toggleTcs);
  const toggleHeadlights = useConfiguratorStore((s) => s.toggleHeadlights);

  const assistsOn = absEnabled || tcsEnabled;

  const handleToggleAssists = () => {
    if (assistsOn) {
      if (absEnabled) toggleAbs();
      if (tcsEnabled) toggleTcs();
    } else {
      if (!absEnabled) toggleAbs();
      if (!tcsEnabled) toggleTcs();
    }
  };

  return (
    <aside className="drv-left-rail" aria-label="Sürüş kısayol şeridi">
      <button
        type="button"
        className={`drv-rail-pill ${telemetryVisible ? 'active' : ''}`}
        onClick={toggleTelemetryVisible}
        title="Telemetri Aç / Kapa (T)"
        aria-label="Telemetri Aç/Kapa"
        aria-pressed={telemetryVisible}
      >
        <kbd>T</kbd>
        <span className="drv-rail-icon">
          <Activity size={16} />
        </span>
      </button>

      <button
        type="button"
        className={`drv-rail-pill ${transmissionMode === 'manual' ? 'active' : ''}`}
        onClick={toggleTransmissionMode}
        title={`Vites: ${transmissionMode === 'manual' ? 'Manuel (M)' : 'Otomatik (A)'} (G)`}
        aria-label="Vites Modu"
      >
        <kbd>G</kbd>
        <span className="drv-rail-icon">
          <GearboxSvg size={16} />
          <span className="drv-rail-badge-letter">
            {transmissionMode === 'manual' ? 'M' : 'A'}
          </span>
        </span>
      </button>

      <button
        type="button"
        className="drv-rail-pill"
        onClick={cycleDriveCameraMode}
        title={`Kamera: ${getDriveCameraLabel(driveCameraMode)} (C)`}
        aria-label="Kamera Değiştir"
      >
        <kbd>C</kbd>
        <span className="drv-rail-icon">
          <Camera size={16} />
        </span>
      </button>

      <button
        type="button"
        className={`drv-rail-pill ${assistsOn ? 'active' : 'off-warn'}`}
        onClick={handleToggleAssists}
        title={`ABS / TCS: ${assistsOn ? 'Açık' : 'Kapalı'} (X)`}
        aria-label="ABS ve TCS Sürüş Yardımları"
        aria-pressed={assistsOn}
      >
        <kbd>X</kbd>
        <span className="drv-rail-icon">
          <Shield size={16} />
        </span>
      </button>

      <button
        type="button"
        className={`drv-rail-pill ${headlightsOn ? 'active-lights' : ''}`}
        onClick={toggleHeadlights}
        title={`Farlar: ${headlightsOn ? 'Açık' : 'Kapalı'} (L)`}
        aria-label="Farlar"
        aria-pressed={headlightsOn}
      >
        <kbd>L</kbd>
        <span className="drv-rail-icon">
          <HeadlightSvg size={16} />
        </span>
      </button>

      <button
        type="button"
        className="drv-rail-pill"
        onClick={onResetRoad}
        title="Yola Sıfırla (R)"
        aria-label="Yola Sıfırla"
      >
        <kbd>R</kbd>
        <span className="drv-rail-icon">
          <RotateCw size={15} />
        </span>
      </button>

      <button
        type="button"
        className="drv-rail-pill"
        onClick={onOpenPause}
        title="Duraklat / Menü (ESC)"
        aria-label="Duraklat / Menü"
      >
        <kbd>ESC</kbd>
        <span className="drv-rail-icon">
          <Menu size={16} />
        </span>
      </button>
    </aside>
  );
});

/* ==================== DRIVE MODE: HIGHWAY / TOPSPEED SLIM TOP PILL ==================== */
const HighwayTopPill = memo(function HighwayTopPill() {
  const drivingMode = useConfiguratorStore((s) => s.drivingMode);
  const crashed = useConfiguratorStore((s) => s.crashed);
  const makasScore = useConfiguratorStore((s) => s.makasScore);
  const distRef = useRef<HTMLSpanElement>(null);
  const curveBoxRef = useRef<HTMLSpanElement>(null);
  const curveArrowRef = useRef<HTMLSpanElement>(null);
  const curveLabelRef = useRef<HTMLElement>(null);

  const visible = (drivingMode === 'highway' || drivingMode === 'topspeed') && !crashed;

  useEffect(() => {
    if (!visible) return;
    let rafId = 0;
    let lastDistStr = '';
    let lastCurveKey = '';
    const tick = () => {
      if (distRef.current) {
        const nextDist = `${(liveDriveMotion.distanceMeters / 1000).toFixed(2)} km`;
        if (nextDist !== lastDistStr) {
          lastDistStr = nextDist;
          distRef.current.textContent = nextDist;
        }
      }
      if (curveBoxRef.current && curveArrowRef.current && curveLabelRef.current) {
        const dir = liveDriveMotion.upcomingCurveDir;
        const sev = liveDriveMotion.upcomingCurveSeverity;
        const show = drivingMode === 'highway' && dir !== 0 && sev > 0;
        const curveKey = show ? `${dir}` : 'none';
        if (curveKey !== lastCurveKey) {
          lastCurveKey = curveKey;
          if (show) {
            curveBoxRef.current.style.display = 'inline-flex';
            curveArrowRef.current.textContent = dir > 0 ? '↶' : '↷';
            curveLabelRef.current.textContent = dir > 0 ? 'SOL' : 'SAĞ';
          } else {
            curveBoxRef.current.style.display = 'none';
          }
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [visible, drivingMode]);

  if (!visible) return null;

  return (
    <div className="stage-pill-hud" aria-label="Yol sürüş özeti">
      <div className="stage-pill-row">
        <span className="stage-pill-dist">
          <strong ref={distRef}>0.00 km</strong>
        </span>
        {drivingMode === 'highway' && (
          <span className="stage-pill-time">MAKAS {TR_INT.format(makasScore)}</span>
        )}
        {drivingMode === 'topspeed' && <span className="stage-pill-time">HIZ PİSTİ</span>}
        <span ref={curveBoxRef} className="stage-pill-curve" style={{ display: 'none' }}>
          <span ref={curveArrowRef} className="stage-pill-curve-arrow" aria-hidden="true">
            ↶
          </span>
          <strong ref={curveLabelRef}>SOL</strong>
        </span>
      </div>
    </div>
  );
});

/* ==================== DRIVE MODE: ESC PAUSE MENU ==================== */
const DrivePauseMenu = memo(function DrivePauseMenu({
  closing,
  onResume,
  onResetRoad,
  onReturnGarage,
}: {
  closing?: boolean;
  onResume: () => void;
  onResetRoad: () => void;
  onReturnGarage: () => void;
}) {
  const [quickOpen, setQuickOpen] = useState(false);
  const activeCarId = useConfiguratorStore((s) => s.activeCarId);
  const paintId = useConfiguratorStore((s) => s.paintId);
  const customPaintHex = useConfiguratorStore((s) => s.customPaintHex);
  const absEnabled = useConfiguratorStore((s) => s.absEnabled);
  const tcsEnabled = useConfiguratorStore((s) => s.tcsEnabled);
  const transmissionMode = useConfiguratorStore((s) => s.transmissionMode);
  const setPaintId = useConfiguratorStore((s) => s.setPaintId);
  const toggleAbs = useConfiguratorStore((s) => s.toggleAbs);
  const toggleTcs = useConfiguratorStore((s) => s.toggleTcs);
  const toggleTransmissionMode = useConfiguratorStore((s) => s.toggleTransmissionMode);

  const car = getCarById(activeCarId);

  return (
    <div className={`pause-overlay ${closing ? 'closing' : ''}`} role="dialog" aria-modal="true" aria-labelledby="pause-title">
      <div className="pause-card">
        <div className="pause-head">
          <h2 id="pause-title" className="pause-title">
            DURAKLATILDI
          </h2>
          <span className="pause-sub">{car.shortLabel}</span>
        </div>

        <div className="pause-actions">
          <button type="button" className="pause-btn primary" onClick={onResume}>
            <span>Devam Et</span>
            <kbd>ESC</kbd>
          </button>
          <button type="button" className="pause-btn" onClick={onResetRoad}>
            <span>Yola Sıfırla</span>
            <kbd>R</kbd>
          </button>
          <button
            type="button"
            className="pause-btn"
            onClick={() => setQuickOpen((o) => !o)}
          >
            <span>Hızlı Boya / Ayar</span>
            <span>{quickOpen ? '−' : '+'}</span>
          </button>

          {quickOpen && (
            <div className="pause-quick-box">
              <div className="pause-swatch-row">
                {car.paints.map((p) => {
                  const selected = !customPaintHex && p.id === paintId;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className={`ui-paint-swatch ${selected ? 'active' : ''}`}
                      onClick={() => setPaintId(p.id)}
                    >
                      <span className="ui-paint-sample" style={{ background: p.hex }} />
                      <span>{p.name}</span>
                    </button>
                  );
                })}
              </div>
              <div className="ui-btn-grid-3">
                <button type="button" className={`ui-chip ${absEnabled ? 'active' : ''}`} onClick={toggleAbs}>
                  ABS
                </button>
                <button type="button" className={`ui-chip ${tcsEnabled ? 'active' : ''}`} onClick={toggleTcs}>
                  TCS
                </button>
                <button
                  type="button"
                  className={`ui-chip ${transmissionMode === 'manual' ? 'active' : ''}`}
                  onClick={toggleTransmissionMode}
                >
                  {transmissionMode === 'manual' ? 'MT' : 'AT'}
                </button>
              </div>
            </div>
          )}

          <button type="button" className="pause-btn danger" onClick={onReturnGarage}>
            <span>Garaja Dön</span>
          </button>
        </div>
      </div>
    </div>
  );
});

/* ==================== SHOWROOM: DRIVE MAP PICKER OVERLAY ==================== */
const DriveMapPickerModal = memo(function DriveMapPickerModal({
  closing,
  preferredDriveVenue,
  onSelectMapAndStart,
  onCancel,
}: {
  closing?: boolean;
  preferredDriveVenue: DrivableMapId;
  onSelectMapAndStart: (mapId: DrivableMapId) => void;
  onCancel: () => void;
}) {
  const gameMode = useConfiguratorStore((s) => s.gameMode);
  const setGameMode = useConfiguratorStore((s) => s.setGameMode);
  const bestTimeAttackSec = useConfiguratorStore((s) => s.bestTimeAttackSec);
  const bestDriftScore = useConfiguratorStore((s) => s.bestDriftScore);
  const activeCarId = useConfiguratorStore((s) => s.activeCarId);
  const car = getCarById(activeCarId);

  return (
    <div
      className={`map-picker-overlay ${closing ? 'closing' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="map-picker-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="map-picker-panel">
        <div className="map-picker-head">
          <div className="map-picker-title-wrap">
            <span className="map-picker-eyebrow">SÜRÜŞ BAŞLAT • {car.shortLabel}</span>
            <h2 id="map-picker-title" className="map-picker-title">
              HARİTA SEÇ
            </h2>
          </div>

          <button
            type="button"
            className="map-picker-cancel-btn"
            onClick={onCancel}
            aria-label="İptal ve Geri Dön (ESC)"
          >
            <ArrowLeft size={14} />
            <span>İptal / Geri</span>
            <kbd>ESC</kbd>
          </button>
        </div>

        <div className="map-picker-grid" role="list" aria-label="Sürülebilir haritalar">
          {DRIVE_MAP_OPTIONS.map((item, idx) => {
            const isPreferred = item.id === preferredDriveVenue;
            return (
              <button
                key={item.id}
                type="button"
                role="listitem"
                className={`map-picker-card sr-stagger-card ${isPreferred ? 'preferred' : ''}`}
                style={{ '--stagger-i': idx } as CSSProperties}
                onClick={() => onSelectMapAndStart(item.id)}
              >
                <VenuePreviewSvg venue={item.id} />
                <span className="map-picker-card-scrim" aria-hidden="true" />
                <span className="map-picker-card-top">
                  <span className={`map-picker-tag ${item.accent}`}>{item.tag}</span>
                  <span className="map-picker-launch-pill">
                    <Play size={11} fill="currentColor" />
                    <span>BAŞLAT</span>
                  </span>
                </span>
                <span className="map-picker-card-copy">
                  <strong>{item.label}</strong>
                  <small>{item.desc}</small>
                </span>
              </button>
            );
          })}
        </div>

        <div className="map-picker-footer">
          <span className="map-picker-mode-label">OYUN MODU</span>
          <div className="map-picker-mode-row" role="radiogroup" aria-label="Oyun modu seçimi">
            {(
              [
                { id: 'free_roam', label: 'Serbest Sürüş', sub: 'Açık Yol' },
                {
                  id: 'time_attack',
                  label: 'Time Attack',
                  sub: bestTimeAttackSec ? formatStageTime(bestTimeAttackSec) : '3 Sektör',
                },
                {
                  id: 'drift_challenge',
                  label: 'Drift',
                  sub: bestDriftScore > 0 ? TR_INT.format(bestDriftScore) : 'Kombo',
                },
              ] as const
            ).map((gm) => {
              const active = gameMode === gm.id;
              return (
                <button
                  key={gm.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  className={`map-picker-mode-pill ${active ? 'active' : ''}`}
                  onClick={() => {
                    v10Audio.playUiTick('tab');
                    setGameMode(gm.id);
                  }}
                >
                  <strong>{gm.label}</strong>
                  <small>{gm.sub}</small>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
});

/* ==================== MAIN OVERLAY ROOT ==================== */
export const StudioOverlay = memo(function StudioOverlay() {
  const activeMenuTab = useConfiguratorStore((s) => s.activeMenuTab);
  const setActiveMenuTab = useConfiguratorStore((s) => s.setActiveMenuTab);
  const setActiveTuningSubTab = useConfiguratorStore((s) => s.setActiveTuningSubTab);
  const activeDrawer: DrawerId | null = activeMenuTab === 'none' ? null : activeMenuTab;

  const [brandFilter, setBrandFilter] = useState<'all' | ShowroomBrandKey>('all');
  const [modifyMajor, setModifyMajor] = useState<ModifyMajor>('motor');
  const [motorSub, setMotorSub] = useState<MotorSubTab>('stage');
  const [exteriorSub, setExteriorSub] = useState<ExteriorSubTab>('paint');
  const [mapTab, setMapTab] = useState<MapTab>('venue');
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('driving');
  const [pauseOpen, setPauseOpen] = useState(false);
  const [pauseClosing, setPauseClosing] = useState(false);
  const [mapPickerOpen, setMapPickerOpen] = useState(false);
  const [mapPickerClosing, setMapPickerClosing] = useState(false);
  const [showroomExiting, setShowroomExiting] = useState(false);
  const [driveExiting, setDriveExiting] = useState(false);
  const [driveCurtainOn, setDriveCurtainOn] = useState(false);
  const curtainTimerRef = useRef<number | null>(null);
  const curtainRaf1Ref = useRef<number | null>(null);
  const curtainRaf2Ref = useRef<number | null>(null);
  const audioStartRafRef = useRef<number | null>(null);
  const [preferredDriveVenue, setPreferredDriveVenue] = useState<DrivableMapId>('mountain');
  const pauseTimerRef = useRef<number | null>(null);
  const mapPickerTimerRef = useRef<number | null>(null);
  const mapPickerOpenRef = useRef(false);

  useEffect(() => {
    mapPickerOpenRef.current = mapPickerOpen;
  }, [mapPickerOpen]);

  useEffect(() => {
    return () => {
      if (pauseTimerRef.current !== null) window.clearTimeout(pauseTimerRef.current);
      if (mapPickerTimerRef.current !== null) window.clearTimeout(mapPickerTimerRef.current);
      if (curtainTimerRef.current !== null) window.clearTimeout(curtainTimerRef.current);
      if (curtainRaf1Ref.current !== null) window.cancelAnimationFrame(curtainRaf1Ref.current);
      if (curtainRaf2Ref.current !== null) window.cancelAnimationFrame(curtainRaf2Ref.current);
      if (audioStartRafRef.current !== null) window.cancelAnimationFrame(audioStartRafRef.current);
    };
  }, []);

  const openMapPickerSmooth = useCallback(() => {
    if (mapPickerTimerRef.current !== null) {
      window.clearTimeout(mapPickerTimerRef.current);
      mapPickerTimerRef.current = null;
    }
    v10Audio.playUiTick('tab');
    setActiveMenuTab('none');
    setMapPickerClosing(false);
    setMapPickerOpen(true);
  }, [setActiveMenuTab]);

  const closeMapPickerSmooth = useCallback(() => {
    setMapPickerOpen((isOpen) => {
      if (!isOpen) return false;
      v10Audio.playUiTick('click');
      setMapPickerClosing(true);
      if (mapPickerTimerRef.current !== null) window.clearTimeout(mapPickerTimerRef.current);
      mapPickerTimerRef.current = window.setTimeout(() => {
        mapPickerTimerRef.current = null;
        setMapPickerClosing(false);
        setMapPickerOpen(false);
      }, 175);
      return true;
    });
  }, []);

  const closePauseSmooth = useCallback(() => {
    setPauseOpen((isOpen) => {
      if (!isOpen) return false;
      v10Audio.playUiTick('click');
      setPauseClosing(true);
      if (pauseTimerRef.current !== null) window.clearTimeout(pauseTimerRef.current);
      pauseTimerRef.current = window.setTimeout(() => {
        pauseTimerRef.current = null;
        setPauseClosing(false);
        setPauseOpen(false);
      }, 175);
      return true;
    });
  }, []);

  const openPauseSmooth = useCallback(() => {
    if (pauseTimerRef.current !== null) {
      window.clearTimeout(pauseTimerRef.current);
      pauseTimerRef.current = null;
    }
    v10Audio.playUiTick('tab');
    setPauseClosing(false);
    setPauseOpen(true);
  }, []);

  // Minimal atomic subscriptions at root (ZERO high-frequency RPM/speed/input subscriptions!)
  const drivingMode = useConfiguratorStore((s) => s.drivingMode);
  const nightMode = useConfiguratorStore((s) => s.nightMode);
  const photoMode = useConfiguratorStore((s) => s.photoMode);
  const crashed = useConfiguratorStore((s) => s.crashed);
  const crashInfo = useConfiguratorStore((s) => s.crashInfo);
  const mountainFinished = useConfiguratorStore((s) => s.mountainFinished);
  const stageFinishSummary = useConfiguratorStore((s) => s.stageFinishSummary);
  const gameMode = useConfiguratorStore((s) => s.gameMode);
  const bestTimeAttackSec = useConfiguratorStore((s) => s.bestTimeAttackSec);
  const activeCarId = useConfiguratorStore((s) => s.activeCarId);
  const tuningStage = useConfiguratorStore((s) => s.tuningStage);

  const isDriveMode = drivingMode !== 'static';
  const activeCar = getCarById(activeCarId);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', nightMode ? 'dark' : 'light');
  }, [nightMode]);

  useEffect(() => {
    v10Audio.setVolume(useConfiguratorStore.getState().volume);
  }, []);

  useEffect(() => {
    if (isDriveMode) {
      setActiveMenuTab('none');
      setPauseOpen(false);
      setMapPickerOpen(false);
      setMapPickerClosing(false);
    } else {
      setPauseOpen(false);
    }
  }, [isDriveMode, setActiveMenuTab]);

  const heldKeysRef = useRef<Set<string>>(new Set());
  const brandStripRef = useRef<HTMLDivElement>(null);
  const modifySubTabsRef = useRef<HTMLDivElement>(null);
  const mapTabsRef = useRef<HTMLDivElement>(null);
  const settingsTabsRef = useRef<HTMLDivElement>(null);

  const brandIndicatorRef = useSlidingIndicator(brandStripRef, `${activeDrawer}-${brandFilter}`);
  const modifyIndicatorRef = useSlidingIndicator(
    modifySubTabsRef,
    `${activeDrawer}-${modifyMajor}-${motorSub}-${exteriorSub}`,
  );
  const mapIndicatorRef = useSlidingIndicator(mapTabsRef, `${activeDrawer}-${mapTab}`);
  const settingsIndicatorRef = useSlidingIndicator(
    settingsTabsRef,
    `${activeDrawer}-${settingsTab}`,
  );

  const scrollBrandStrip = useCallback((dir: -1 | 1) => {
    brandStripRef.current?.scrollBy({ left: dir * 260, behavior: 'smooth' });
  }, []);

  /**
   * 150ms opaque glass curtain: heavy one-time work (map activation, HUD mount, showroom unmount)
   * runs ONLY while the screen is fully covered, then waits 2 clean frames before revealing.
   */
  const runBehindCurtain = useCallback((work: () => void) => {
    if (curtainTimerRef.current !== null) window.clearTimeout(curtainTimerRef.current);
    if (curtainRaf1Ref.current !== null) window.cancelAnimationFrame(curtainRaf1Ref.current);
    if (curtainRaf2Ref.current !== null) window.cancelAnimationFrame(curtainRaf2Ref.current);
    setDriveCurtainOn(true);
    curtainTimerRef.current = window.setTimeout(() => {
      curtainTimerRef.current = null;
      work();
      curtainRaf1Ref.current = window.requestAnimationFrame(() => {
        curtainRaf1Ref.current = null;
        curtainRaf2Ref.current = window.requestAnimationFrame(() => {
          curtainRaf2Ref.current = null;
          setDriveCurtainOn(false);
        });
      });
    }, 155);
  }, []);

  const startDriveSession = useCallback(
    (target?: 'mountain' | 'highway' | 'topspeed' | 'dyno', modeOverride?: GameMode) => {
      const dest = target ?? preferredDriveVenue;
      const st = useConfiguratorStore.getState();
      v10Audio.playUiTick('click');
      v10Audio.warmUp();
      heldKeysRef.current.clear();
      setActiveMenuTab('none');
      setPauseOpen(false);
      setPauseClosing(false);

      const commitDrive = () => {
        setShowroomExiting(false);
        setMapPickerOpen(false);
        setMapPickerClosing(false);
        startTransition(() => {
          if (dest === 'mountain') {
            st.startMountainGameMode(modeOverride ?? st.gameMode);
          } else {
            st.setDrivingMode(dest as DrivingMode);
          }
        });
        if (audioStartRafRef.current !== null) {
          window.cancelAnimationFrame(audioStartRafRef.current);
        }
        audioStartRafRef.current = window.requestAnimationFrame(() => {
          audioStartRafRef.current = null;
          v10Audio.setVolume(st.volume);
          v10Audio.start();
        });
      };

      if (st.drivingMode === 'static') {
        setShowroomExiting(true);
      }
      runBehindCurtain(commitDrive);
    },
    [preferredDriveVenue, setActiveMenuTab, runBehindCurtain],
  );

  const handleSelectMapAndStart = useCallback(
    (mapId: DrivableMapId) => {
      if (mapPickerTimerRef.current !== null) {
        window.clearTimeout(mapPickerTimerRef.current);
        mapPickerTimerRef.current = null;
      }
      setPreferredDriveVenue(mapId);
      setMapPickerClosing(true);
      startDriveSession(mapId);
    },
    [startDriveSession],
  );

  const handleSelectVenue = useCallback((id: VenueId) => {
    const st = useConfiguratorStore.getState();
    if (id === 'mountain' || id === 'highway' || id === 'topspeed' || id === 'dyno') {
      setPreferredDriveVenue(id);
      return;
    }
    startTransition(() => {
      st.setVenueId(id);
    });
  }, []);

  const handleSelectGameMode = useCallback((mode: GameMode) => {
    useConfiguratorStore.getState().setGameMode(mode);
  }, []);

  const handleEngineToggle = useCallback(() => {
    const st = useConfiguratorStore.getState();
    if (st.engineRunning) {
      v10Audio.stop();
      st.setEngineRunning(false);
    } else {
      v10Audio.setVolume(st.volume);
      v10Audio.start();
      st.setEngineRunning(true);
    }
  }, []);

  const handleReturnGarage = useCallback(() => {
    v10Audio.playUiTick('click');
    heldKeysRef.current.clear();
    setPauseOpen(false);
    setPauseClosing(false);
    setDriveExiting(true);
    runBehindCurtain(() => {
      setDriveExiting(false);
      startTransition(() => {
        useConfiguratorStore.getState().setDrivingMode('static');
      });
    });
  }, [runBehindCurtain]);

  const handleResetRoad = useCallback(() => {
    heldKeysRef.current.clear();
    setPauseOpen(false);
    useConfiguratorStore.getState().resetVehicleToRoad();
  }, []);

  const handleTogglePrimary = useCallback(
    (id: DrawerId) => {
      v10Audio.playUiTick('tab');
      const cur = useConfiguratorStore.getState().activeMenuTab;
      const next: ActiveMenuTab = cur === id ? 'none' : id;
      startTransition(() => {
        if (next === 'tuning') {
          setActiveTuningSubTab(resolveTuningCameraSub(modifyMajor, motorSub, exteriorSub));
        } else {
          setActiveMenuTab(next);
        }
      });
    },
    [modifyMajor, motorSub, exteriorSub, setActiveMenuTab, setActiveTuningSubTab],
  );

  const handlePhotoDownload = useCallback(() => {
    const capture = (window as unknown as { __captureStudioPng?: () => string }).__captureStudioPng;
    if (!capture) return;
    const dataUrl = capture();
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `performans-garaji-${activeCar.id}-${tuningStage}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }, [activeCar.id, tuningStage]);

  // Unified keyboard handler
  useEffect(() => {
    const syncKeysToStore = () => {
      const keys = heldKeysRef.current;
      const st = useConfiguratorStore.getState();
      const onRoad = isRoadDrivingMode(st.drivingMode);

      const gasHeld = keys.has('KeyW') || keys.has('ArrowUp') || (!onRoad && keys.has('Space'));
      const brakeHeld = keys.has('KeyS') || keys.has('ArrowDown');
      const handbrakeHeld = onRoad && keys.has('Space');
      const leftHeld = keys.has('KeyA') || keys.has('ArrowLeft');
      const rightHeld = keys.has('KeyD') || keys.has('ArrowRight');

      if (st.engineRunning) st.setRevving(gasHeld);
      st.setBraking(brakeHeld);
      st.setHandbrake(handbrakeHeld);
      if (onRoad) {
        st.setSteerDir(rightHeld && !leftHeld ? 1 : leftHeld && !rightHeld ? -1 : 0);
      } else {
        st.setSteerDir(0);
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

      if (e.code === 'KeyP' && !e.repeat) {
        e.preventDefault();
        st.togglePhotoMode();
        return;
      }

      if (e.code === 'Escape' && !e.repeat) {
        e.preventDefault();
        if (st.photoMode) {
          st.setPhotoMode(false);
          return;
        }
        if (st.drivingMode === 'static') {
          if (mapPickerOpenRef.current) {
            closeMapPickerSmooth();
          } else {
            st.setActiveMenuTab('none');
          }
        } else if (!st.crashed && st.mountainFinished === null) {
          heldKeysRef.current.clear();
          st.setRevving(false);
          st.setBraking(false);
          st.setHandbrake(false);
          st.setSteerDir(0);
          setPauseOpen((isOpen) => {
            if (isOpen) {
              v10Audio.playUiTick('click');
              setPauseClosing(true);
              if (pauseTimerRef.current !== null) window.clearTimeout(pauseTimerRef.current);
              pauseTimerRef.current = window.setTimeout(() => {
                pauseTimerRef.current = null;
                setPauseClosing(false);
                setPauseOpen(false);
              }, 175);
              return true;
            }
            v10Audio.playUiTick('tab');
            setPauseClosing(false);
            return true;
          });
        }
        return;
      }

      if (st.crashed && isRoadDrivingMode(st.drivingMode)) {
        if (e.code === 'KeyR' || e.code === 'Enter') {
          e.preventDefault();
          heldKeysRef.current.clear();
          if (st.drivingMode === 'mountain') st.restartMountain();
          else st.restartHighway();
          v10Audio.setVolume(st.volume);
          v10Audio.start();
        }
        return;
      }

      if (!e.repeat) {
        const drivingActive = st.drivingMode !== 'static';

        if (e.code === 'KeyR' && isRoadDrivingMode(st.drivingMode)) {
          e.preventDefault();
          heldKeysRef.current.clear();
          setPauseOpen(false);
          st.resetVehicleToRoad();
          return;
        }
        if (e.code === 'KeyG' && drivingActive) {
          e.preventDefault();
          st.toggleTransmissionMode();
          return;
        }
        if (e.code === 'KeyX' && drivingActive) {
          e.preventDefault();
          const on = st.absEnabled || st.tcsEnabled;
          if (on) {
            if (st.absEnabled) st.toggleAbs();
            if (st.tcsEnabled) st.toggleTcs();
          } else {
            if (!st.absEnabled) st.toggleAbs();
            if (!st.tcsEnabled) st.toggleTcs();
          }
          return;
        }
        if (e.code === 'KeyL') {
          e.preventDefault();
          st.toggleHeadlights();
          return;
        }
        if (drivingActive && st.transmissionMode === 'manual') {
          if (e.code === 'KeyE' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
            e.preventDefault();
            st.queueManualShift(1);
            return;
          }
          if (e.code === 'KeyQ' || e.code === 'ControlLeft' || e.code === 'ControlRight') {
            e.preventDefault();
            st.queueManualShift(-1);
            return;
          }
        }
        if (e.code === 'KeyC') {
          e.preventDefault();
          st.cycleDriveCameraMode();
          return;
        }
        if (e.code === 'KeyT') {
          e.preventDefault();
          st.toggleTelemetryVisible();
          return;
        }
        if (e.code === 'KeyV') {
          e.preventDefault();
          const next = !st.varexOpen;
          st.toggleVarex();
          v10Audio.setVarexOpen(next, true);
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
        if (e.code === 'KeyU' && st.drivingMode === 'mountain') {
          e.preventDefault();
          heldKeysRef.current.clear();
          st.turnAroundMountain();
          return;
        }
        if (e.code === 'F3') {
          e.preventDefault();
          st.togglePhysicsDebug();
          return;
        }
        if (e.code === 'F4') {
          e.preventDefault();
          st.togglePerfMonitor();
          return;
        }
      }

      if (e.code === 'KeyB') {
        e.preventDefault();
        liveDriveMotion.lookBackActive = true;
        return;
      }

      if (!isDrivingKey(e.code)) return;

      const shouldCapture =
        e.code === 'KeyS' ||
        e.code === 'ArrowDown' ||
        ((e.code === 'Space' || e.code === 'KeyW' || e.code === 'ArrowUp') && st.engineRunning) ||
        isRoadDrivingMode(st.drivingMode);
      if (!shouldCapture) return;

      e.preventDefault();
      if (!heldKeysRef.current.has(e.code)) {
        heldKeysRef.current.add(e.code);
        syncKeysToStore();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT') return;
      if (e.code === 'KeyB') {
        e.preventDefault();
        liveDriveMotion.lookBackActive = false;
        return;
      }
      if (!isDrivingKey(e.code)) return;
      if (heldKeysRef.current.has(e.code)) {
        e.preventDefault();
        heldKeysRef.current.delete(e.code);
        syncKeysToStore();
      }
    };

    const onBlur = () => {
      heldKeysRef.current.clear();
      liveDriveMotion.lookBackActive = false;
      const st = useConfiguratorStore.getState();
      st.setRevving(false);
      st.setBraking(false);
      st.setHandbrake(false);
      st.setSteerDir(0);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [closeMapPickerSmooth]);

  if (photoMode) {
    return (
      <div className="photo-mode-toolbar" role="toolbar" aria-label="Fotoğraf Modu Kontrolleri">
        <span className="photo-mode-badge">
          <Camera size={14} />
          <span>{activeCar.shortLabel}</span>
        </span>
        <button type="button" className="photo-action-btn primary" onClick={handlePhotoDownload}>
          <Download size={14} />
          <span>PNG İndir</span>
        </button>
        <button
          type="button"
          className="photo-action-btn"
          onClick={() => useConfiguratorStore.getState().setPhotoMode(false)}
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
      <div className="ui-vignette" aria-hidden="true" />
      <div className={`drive-curtain ${driveCurtainOn ? 'is-on' : ''}`} aria-hidden="true" />
      <div className={`ui-root ${showroomExiting ? 'sr-exiting' : ''} ${driveExiting ? 'drv-exiting' : ''}`}>
        {/* ==================== SHOWROOM / GARAJ MODU ==================== */}
        {!isDriveMode && (
          <>
            {/* 1. SOL ÜST — ARAÇ TELEMETRİ BAŞLIĞI */}
            <ShowroomHeader />

            {/* 2. SAĞ ÜST — HIZLI ARAÇLAR & BAŞLATMA BUTONU */}
            <ShowroomTopActions onStartDrive={openMapPickerSmooth} />

            {/* HARİTA SEÇİM OVERLAY'İ ("SÜRÜŞE BAŞLA" TIKLANINCA AÇILIR) */}
            {mapPickerOpen && (
              <DriveMapPickerModal
                closing={mapPickerClosing}
                preferredDriveVenue={preferredDriveVenue}
                onSelectMapAndStart={handleSelectMapAndStart}
                onCancel={closeMapPickerSmooth}
              />
            )}

            {/* 3. SAĞ KENAR — DİKEY ANA NAVİGASYON RAYI */}
            <nav className="sr-right-rail" aria-label="Ana menü">
              <button
                type="button"
                className={`sr-rail-btn ${activeDrawer === 'garage' ? 'active' : ''}`}
                onClick={() => handleTogglePrimary('garage')}
                aria-pressed={activeDrawer === 'garage'}
              >
                <WatermarkIcon name="garage" size={38} />
                <Car size={20} />
                <span>GARAJ</span>
              </button>
              <button
                type="button"
                className={`sr-rail-btn ${activeDrawer === 'tuning' ? 'active' : ''}`}
                onClick={() => handleTogglePrimary('tuning')}
                aria-pressed={activeDrawer === 'tuning'}
              >
                <WatermarkIcon name="turbo" size={38} />
                <Wrench size={20} />
                <span>MODİFİYE</span>
              </button>
              <button
                type="button"
                className={`sr-rail-btn ${activeDrawer === 'map' ? 'active' : ''}`}
                onClick={() => handleTogglePrimary('map')}
                aria-pressed={activeDrawer === 'map'}
              >
                <WatermarkIcon name="mountain" size={38} />
                <MapIcon size={20} />
                <span>HARİTA</span>
              </button>
              <button
                type="button"
                className={`sr-rail-btn ${activeDrawer === 'settings' ? 'active' : ''}`}
                onClick={() => handleTogglePrimary('settings')}
                aria-pressed={activeDrawer === 'settings'}
              >
                <WatermarkIcon name="steering" size={38} />
                <Settings size={20} />
                <span>AYARLAR</span>
              </button>
            </nav>

            {/* 4. ALT KENAR — GENİŞ BAĞLAMSAL SEÇİCİ DOCK */}
            <section
              className={`sr-drawer ${activeDrawer ? '' : 'closed'}`}
              aria-label="Bağlamsal alt menü"
              aria-hidden={!activeDrawer}
            >
              {activeDrawer && (
                <>
                  <div className="sr-tier2-bar">
                    {activeDrawer === 'garage' && (
                      <div className="sr-tier2-scroll-wrap">
                        <button
                          type="button"
                          className="sr-tier2-arrow"
                          onClick={() => scrollBrandStrip(-1)}
                          aria-label="Markaları sola kaydır"
                          title="Sola kaydır"
                        >
                          <ChevronLeft size={15} />
                        </button>
                        <div
                          ref={brandStripRef}
                          className="sr-tier2-tabs"
                          role="tablist"
                          aria-label="Marka filtresi"
                        >
                          <button
                            type="button"
                            role="tab"
                            aria-selected={brandFilter === 'all'}
                            className={`sr-tier2-btn ${brandFilter === 'all' ? 'active' : ''}`}
                            onClick={() => {
                              v10Audio.playUiTick('tab');
                              startTransition(() => setBrandFilter('all'));
                            }}
                          >
                            <span>Tümü</span>
                            <span className="sr-tier2-count">{BMW_FLEET.length}</span>
                          </button>
                          {SHOWROOM_BRAND_GROUPS.map((group) => (
                            <button
                              key={group.id}
                              type="button"
                              role="tab"
                              aria-selected={brandFilter === group.id}
                              className={`sr-tier2-btn ${brandFilter === group.id ? 'active' : ''}`}
                              onClick={() => {
                                v10Audio.playUiTick('tab');
                                startTransition(() => setBrandFilter(group.id));
                              }}
                            >
                              <BrandEmblemSvg brand={group.id} size={16} />
                              <span>{group.label}</span>
                              <span className="sr-tier2-count">{group.cars.length}</span>
                            </button>
                          ))}
                          <span ref={brandIndicatorRef} className="sr-tab-indicator" aria-hidden="true" />
                        </div>
                        <button
                          type="button"
                          className="sr-tier2-arrow"
                          onClick={() => scrollBrandStrip(1)}
                          aria-label="Markaları sağa kaydır"
                          title="Sağa kaydır"
                        >
                          <ChevronRight size={15} />
                        </button>
                      </div>
                    )}

                    {activeDrawer === 'tuning' && (
                      <div className="mod-tier2-group">
                        <div className="mod-major-switch" role="tablist" aria-label="Modifiye ana kategori">
                          <button
                            type="button"
                            role="tab"
                            aria-selected={modifyMajor === 'motor'}
                            className={`mod-major-btn ${modifyMajor === 'motor' ? 'active' : ''}`}
                            onClick={() => {
                              v10Audio.playUiTick('tab');
                              startTransition(() => setModifyMajor('motor'));
                              setActiveTuningSubTab(resolveTuningCameraSub('motor', motorSub, exteriorSub));
                            }}
                          >
                            <WatermarkIcon name="turbo" size={30} />
                            <Zap size={14} />
                            <span>MOTOR</span>
                          </button>
                          <button
                            type="button"
                            role="tab"
                            aria-selected={modifyMajor === 'exterior'}
                            className={`mod-major-btn ${modifyMajor === 'exterior' ? 'active' : ''}`}
                            onClick={() => {
                              v10Audio.playUiTick('tab');
                              startTransition(() => setModifyMajor('exterior'));
                              setActiveTuningSubTab(resolveTuningCameraSub('exterior', motorSub, exteriorSub));
                            }}
                          >
                            <WatermarkIcon name="paint" size={30} />
                            <Sparkles size={14} />
                            <span>DIŞ GÖRÜNÜM</span>
                          </button>
                          <button
                            type="button"
                            role="tab"
                            aria-selected={modifyMajor === 'inspect'}
                            className={`mod-major-btn ${modifyMajor === 'inspect' ? 'active' : ''}`}
                            onClick={() => {
                              v10Audio.playUiTick('tab');
                              startTransition(() => setModifyMajor('inspect'));
                              setActiveTuningSubTab('inspect');
                            }}
                          >
                            <WatermarkIcon name="door" size={30} />
                            <Eye size={14} />
                            <span>İNCELEME</span>
                          </button>
                        </div>

                        {modifyMajor !== 'inspect' && (
                          <>
                            <span className="mod-tier2-sep" aria-hidden="true" />
                            <div
                              ref={modifySubTabsRef}
                              className="sr-tier2-tabs"
                              role="tablist"
                              aria-label="Modifiye alt sekmeleri"
                            >
                              {modifyMajor === 'motor'
                                ? MOTOR_SUBTABS.map((t) => (
                                    <button
                                      key={t.id}
                                      type="button"
                                      role="tab"
                                      aria-selected={motorSub === t.id}
                                      className={`sr-tier2-btn ${motorSub === t.id ? 'active' : ''}`}
                                      onClick={() => {
                                        v10Audio.playUiTick('tab');
                                        startTransition(() => setMotorSub(t.id));
                                        setActiveTuningSubTab(resolveTuningCameraSub('motor', t.id, exteriorSub));
                                      }}
                                    >
                                      <WatermarkIcon name={t.wm} size={28} />
                                      <span>{t.label}</span>
                                    </button>
                                  ))
                                : EXTERIOR_SUBTABS.map((t) => (
                                    <button
                                      key={t.id}
                                      type="button"
                                      role="tab"
                                      aria-selected={exteriorSub === t.id}
                                      className={`sr-tier2-btn ${exteriorSub === t.id ? 'active' : ''}`}
                                      onClick={() => {
                                        v10Audio.playUiTick('tab');
                                        startTransition(() => setExteriorSub(t.id));
                                        setActiveTuningSubTab(resolveTuningCameraSub('exterior', motorSub, t.id));
                                      }}
                                    >
                                      <WatermarkIcon name={t.wm} size={28} />
                                      <span>{t.label}</span>
                                    </button>
                                  ))}
                              <span ref={modifyIndicatorRef} className="sr-tab-indicator" aria-hidden="true" />
                            </div>
                          </>
                        )}
                      </div>
                    )}

                    {activeDrawer === 'map' && (
                      <div
                        ref={mapTabsRef}
                        className="sr-tier2-tabs"
                        role="tablist"
                        aria-label="Harita ve mod sekmeleri"
                      >
                        {(
                          [
                            { id: 'venue', label: 'MEKAN & MOD', wm: 'mountain' as WatermarkIconName },
                            { id: 'atmosphere', label: 'ATMOSFER', wm: 'sun' as WatermarkIconName },
                            { id: 'rules', label: 'TRAFİK & KURALLAR', wm: 'traffic' as WatermarkIconName },
                          ] as const
                        ).map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            role="tab"
                            aria-selected={mapTab === t.id}
                            className={`sr-tier2-btn ${mapTab === t.id ? 'active' : ''}`}
                            onClick={() => {
                              v10Audio.playUiTick('tab');
                              startTransition(() => setMapTab(t.id));
                            }}
                          >
                            <WatermarkIcon name={t.wm} size={28} />
                            <span>{t.label}</span>
                          </button>
                        ))}
                        <span ref={mapIndicatorRef} className="sr-tab-indicator" aria-hidden="true" />
                      </div>
                    )}

                    {activeDrawer === 'settings' && (
                      <div
                        ref={settingsTabsRef}
                        className="sr-tier2-tabs"
                        role="tablist"
                        aria-label="Ayarlar sekmeleri"
                      >
                        {(
                          [
                            { id: 'driving', label: 'SÜRÜŞ', wm: 'steering' as WatermarkIconName },
                            { id: 'graphics_audio', label: 'GRAFİK & SES', wm: 'audio' as WatermarkIconName },
                            { id: 'controls', label: 'KONTROLLER', wm: 'controls' as WatermarkIconName },
                          ] as const
                        ).map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            role="tab"
                            aria-selected={settingsTab === t.id}
                            className={`sr-tier2-btn ${settingsTab === t.id ? 'active' : ''}`}
                            onClick={() => {
                              v10Audio.playUiTick('tab');
                              startTransition(() => setSettingsTab(t.id));
                            }}
                          >
                            <WatermarkIcon name={t.wm} size={28} />
                            <span>{t.label}</span>
                          </button>
                        ))}
                        <span ref={settingsIndicatorRef} className="sr-tab-indicator" aria-hidden="true" />
                      </div>
                    )}

                    <button
                      type="button"
                      className="sr-drawer-close"
                      onClick={() => {
                        v10Audio.playUiTick('click');
                        setActiveMenuTab('none');
                      }}
                      aria-label="Kapat (ESC)"
                      title="Kapat (ESC)"
                    >
                      <X size={15} />
                    </button>
                  </div>

                  <div className="sr-drawer-body">
                    <div
                      key={
                        activeDrawer === 'garage'
                          ? `g-${brandFilter}`
                          : activeDrawer === 'tuning'
                            ? `m-${modifyMajor}-${motorSub}-${exteriorSub}`
                            : activeDrawer === 'map'
                              ? `map-${mapTab}`
                              : `set-${settingsTab}`
                      }
                      className="sr-panel-enter"
                    >
                      {activeDrawer === 'garage' && <GarageDrawerContent brandFilter={brandFilter} />}
                      {activeDrawer === 'tuning' && (
                        <ModifyDrawerContent
                          major={modifyMajor}
                          motorSub={motorSub}
                          exteriorSub={exteriorSub}
                          onEngineToggle={handleEngineToggle}
                        />
                      )}
                      {activeDrawer === 'map' && (
                        <MapDrawerContent
                          tab={mapTab}
                          preferredDriveVenue={preferredDriveVenue}
                          onSelectVenue={handleSelectVenue}
                          onSelectGameMode={handleSelectGameMode}
                        />
                      )}
                      {activeDrawer === 'settings' && <SettingsDrawerContent tab={settingsTab} />}
                    </div>
                  </div>
                </>
              )}
            </section>
          </>
        )}

        {/* ==================== SÜRÜŞ (DRIVE) MODU ==================== */}
        {isDriveMode && (
          <>
            <DriveLeftRail onOpenPause={openPauseSmooth} onResetRoad={handleResetRoad} />
            <TelemetryHud />
            <HighwayTopPill />
            <DragyHud />
            <BrandGaugeCluster />

            {pauseOpen && !crashed && mountainFinished === null && (
              <DrivePauseMenu
                closing={pauseClosing}
                onResume={closePauseSmooth}
                onResetRoad={handleResetRoad}
                onReturnGarage={handleReturnGarage}
              />
            )}
          </>
        )}

        <PhysicsDebugHud />
        <PerfMonitorHud />

        {/* Etap Tamamlama Modalı */}
        {drivingMode === 'mountain' && mountainFinished !== null && (
          <div className="pause-overlay" role="dialog" aria-modal="true" aria-labelledby="finish-title">
            <div className="pause-card">
              <div className="pause-head">
                <h2 id="finish-title" className="pause-title">
                  <Trophy size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                  {mountainFinished === 'summit' ? 'ZİRVEYE ULAŞTIN' : 'ETAP TAMAMLANDI'}
                </h2>
                <span className="pause-sub">
                  {GAME_MODE_META[stageFinishSummary?.gameMode ?? gameMode].shortLabel}
                </span>
              </div>

              <div className="ui-btn-grid-2">
                <div className="ui-key-item">
                  <span>Süre:</span>
                  <strong>
                    {formatStageTime(stageFinishSummary?.totalTimeSec ?? liveDriveMotion.raceElapsedSec)}
                  </strong>
                </div>
                <div className="ui-key-item">
                  <span>Vmax:</span>
                  <strong>
                    {stageFinishSummary?.maxSpeedKmh ?? Math.round(liveDriveMotion.maxSpeedKmh)} km/h
                  </strong>
                </div>
                <div className="ui-key-item">
                  <span>Drift:</span>
                  <strong>
                    {TR_INT.format(stageFinishSummary?.driftScore ?? liveDriveMotion.driftTotalScore)}
                  </strong>
                </div>
                <div className="ui-key-item">
                  <span>En İyi:</span>
                  <strong>{formatStageTime(stageFinishSummary?.bestTimeSec ?? bestTimeAttackSec)}</strong>
                </div>
              </div>

              <div className="ui-btn-grid-3">
                {[0, 1, 2].map((idx) => {
                  const split = stageFinishSummary?.sectorTimes[idx] ?? liveDriveMotion.sectorSplits[idx];
                  const best = stageFinishSummary?.bestSectorTimes?.[idx] ?? null;
                  const delta = split !== null && best !== null ? split - best : null;
                  return (
                    <div key={idx} className="ui-key-item">
                      <span>S{idx + 1}</span>
                      <strong>{formatStageTime(split)}</strong>
                      {delta !== null && <small>{formatDeltaSeconds(delta)}</small>}
                    </div>
                  );
                })}
              </div>

              <div className="pause-actions">
                <button
                  type="button"
                  className="pause-btn primary"
                  onClick={() => startDriveSession('mountain', stageFinishSummary?.gameMode ?? gameMode)}
                >
                  <span>Tekrar Sür</span>
                  <RotateCw size={14} />
                </button>
                <button type="button" className="pause-btn" onClick={handleReturnGarage}>
                  <span>Garaja Dön</span>
                  <Compass size={14} />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Kaza Modalı */}
        {crashed && crashInfo && isRoadDrivingMode(drivingMode) && (
          <div className="pause-overlay" role="alertdialog" aria-modal="true" aria-labelledby="crash-title">
            <div className="pause-card">
              <div className="pause-head">
                <h2 id="crash-title" className="pause-title">
                  <TriangleAlert size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                  ÇARPTIN
                </h2>
                <span className="pause-sub">{activeCar.shortLabel}</span>
              </div>
              <div className="ui-btn-grid-3">
                <div className="ui-key-item">
                  <span>Çarpma</span>
                  <strong>{crashInfo.impactSpeedKmh} km/h</strong>
                </div>
                <div className="ui-key-item">
                  <span>Vmax</span>
                  <strong>{crashInfo.maxSpeedKmh} km/h</strong>
                </div>
                <div className="ui-key-item">
                  <span>Mesafe</span>
                  <strong>{crashInfo.distanceKm.toFixed(2)} km</strong>
                </div>
              </div>
              <div className="pause-actions">
                <button
                  type="button"
                  className="pause-btn primary"
                  onClick={() => {
                    heldKeysRef.current.clear();
                    const st = useConfiguratorStore.getState();
                    if (drivingMode === 'mountain') st.restartMountain();
                    else st.restartHighway();
                    v10Audio.setVolume(st.volume);
                    v10Audio.start();
                  }}
                >
                  <span>Yeniden Başlat</span>
                  <kbd>R</kbd>
                </button>
                <button type="button" className="pause-btn" onClick={handleReturnGarage}>
                  <span>Garaja Dön</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
});
