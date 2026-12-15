import { memo, startTransition, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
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
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CloudRain,
  Disc,
  DoorOpen,
  Download,
  Flame,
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
  type BmwCarId,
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
  liveDriveMotion,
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
import {
  BrandEmblemSvg,
  CarSilhouetteSvg,
  SHOWROOM_BRAND_GROUPS,
  getBrandCountryTheme,
  getShowroomBrandKey,
  type ShowroomBrandKey,
} from './BrandEmblems';
import { ShowroomTelemetryCard } from './ShowroomTelemetryCard';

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

/** Isolated 10-Hz Highway Curve Signpost & Lateral G-Force Readout (zero store re-render churn!) */
const HighwayCurveHud = memo(function HighwayCurveHud() {
  const [cue, setCue] = useState<{
    dir: -1 | 0 | 1;
    severity: 0 | 1 | 2 | 3;
    chicane: boolean;
    gText: string;
    gSigned: number;
    scrape: boolean;
  }>({
    dir: 0,
    severity: 0,
    chicane: false,
    gText: '0.0G',
    gSigned: 0,
    scrape: false,
  });

  useEffect(() => {
    const poll = () => {
      const dir = liveDriveMotion.upcomingCurveDir;
      const severity = liveDriveMotion.upcomingCurveSeverity;
      const chicane = liveDriveMotion.upcomingCurveChicane;
      const rawG = liveDriveMotion.lateralG;
      const absG = Math.abs(rawG);
      const gText = `${absG.toFixed(1)}G`;
      const gSigned = Math.round(rawG * 10) / 10;
      const scrape = liveDriveMotion.barrierScrape > 0.14;
      setCue((prev) =>
        prev.dir === dir &&
        prev.severity === severity &&
        prev.chicane === chicane &&
        prev.gText === gText &&
        prev.gSigned === gSigned &&
        prev.scrape === scrape
          ? prev
          : { dir, severity, chicane, gText, gSigned, scrape },
      );
    };
    poll();
    const id = window.setInterval(poll, 100);
    return () => window.clearInterval(id);
  }, []);

  const label = cue.scrape
    ? 'BARİYER TEMASI'
    : cue.chicane
      ? 'S-VİRAJ'
      : cue.dir > 0
        ? cue.severity >= 3
          ? 'KESKİN SOL'
          : 'SOL VİRAJ'
        : cue.dir < 0
          ? cue.severity >= 3
            ? 'KESKİN SAĞ'
            : 'SAĞ VİRAJ'
          : 'DÜZ OTOYOL';

  const arrow = cue.scrape
    ? '!'
    : cue.chicane
      ? '⇄'
      : cue.dir > 0
        ? '↶'
        : cue.dir < 0
          ? '↷'
          : '↑';

  const sevClass = cue.scrape
    ? 'scrape'
    : cue.severity >= 3
      ? 'sev-3'
      : cue.severity === 2
        ? 'sev-2'
        : cue.severity === 1
          ? 'sev-1'
          : 'sev-0';

  const gPct = Math.min(100, (Math.abs(cue.gSigned) / 1.35) * 100);

  return (
    <div className={`highway-curve-pill ${sevClass}`} aria-label="Yaklaşan viraj ve yanal G-kuvveti">
      <span className="highway-curve-arrow" aria-hidden="true">
        {arrow}
      </span>
      <span className="highway-curve-label">{label}</span>
      <span className="highway-curve-bars" aria-hidden="true">
        {[1, 2, 3].map((lvl) => (
          <i key={lvl} className={cue.severity >= lvl ? 'lit' : ''} />
        ))}
      </span>
      <span className="highway-g-sep" aria-hidden="true" />
      <span className="highway-g-readout">
        <span className="highway-g-val">{cue.gText}</span>
        <span className="highway-g-meter" aria-hidden="true">
          <span
            className="highway-g-fill"
            style={{
              width: `${Math.round(gPct * 0.5)}%`,
              left: cue.gSigned >= 0 ? '50%' : `${50 - Math.round(gPct * 0.5)}%`,
            }}
          />
        </span>
      </span>
    </div>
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
  const radarTicketCount = useConfiguratorStore((s) => s.radarTicketCount);
  const totalFineTl = useConfiguratorStore((s) => s.totalFineTl);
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
        {radarTicketCount > 0 && (
          <div className="makas-stat radar-fine-stat" title="Toplam EDS Radar Cezası">
            <span className="makas-stat-label">RADAR CEZA ({radarTicketCount})</span>
            <span className="makas-stat-val fine">{TR_INT_FMT.format(totalFineTl)} TL</span>
          </div>
        )}
      </div>

      <HighwayCurveHud />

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

/** Isolated EDS Roadside Speed Radar Ticket ("Ceza Makbuzu") + Strobe Flash Overlay */
const RadarTicketOverlay = memo(function RadarTicketOverlay() {
  const drivingMode = useConfiguratorStore((s) => s.drivingMode);
  const photoMode = useConfiguratorStore((s) => s.photoMode);
  const activeRadarTicket = useConfiguratorStore((s) => s.activeRadarTicket);
  const radarFlashNonce = useConfiguratorStore((s) => s.radarFlashNonce);
  const dismissRadarTicket = useConfiguratorStore((s) => s.dismissRadarTicket);
  const [flashVisible, setFlashVisible] = useState(false);

  useEffect(() => {
    if (radarFlashNonce === 0) return;
    setFlashVisible(true);
    const t = window.setTimeout(() => setFlashVisible(false), 320);
    return () => window.clearTimeout(t);
  }, [radarFlashNonce]);

  useEffect(() => {
    if (!activeRadarTicket) return;
    const t = window.setTimeout(() => dismissRadarTicket(), 5000);
    return () => window.clearTimeout(t);
  }, [activeRadarTicket, dismissRadarTicket]);

  if (drivingMode !== 'highway' || photoMode) return null;

  return (
    <>
      {flashVisible && <div key={radarFlashNonce} className="radar-camera-flash" aria-hidden="true" />}
      {activeRadarTicket && (
        <aside
          key={activeRadarTicket.id}
          className="radar-ticket-card"
          role="status"
          aria-live="assertive"
          aria-label="EDS Radar Hız Cezası Makbuzu"
        >
          <div className="radar-ticket-head">
            <span className="radar-ticket-badge">EDS RADAR CEZASI</span>
            <span className="radar-ticket-code">{activeRadarTicket.ticketCode}</span>
            <button
              type="button"
              className="radar-ticket-close"
              onClick={dismissRadarTicket}
              aria-label="Ceza makbuzunu kapat"
            >
              <X size={13} />
            </button>
          </div>
          <div className="radar-ticket-meta">
            <strong>{activeRadarTicket.carName}</strong>
            <span>TEM OTOYOLU · {activeRadarTicket.kmMark}</span>
          </div>
          <div className="radar-ticket-speed-row">
            <div className="radar-speed-box measured">
              <span className="radar-speed-lbl">ÖLÇÜLEN</span>
              <span className="radar-speed-num">{activeRadarTicket.speedKmh} KM/H</span>
            </div>
            <div className="radar-speed-box limit">
              <span className="radar-speed-lbl">LİMİT</span>
              <span className="radar-speed-num">{activeRadarTicket.limitKmh}</span>
            </div>
            <div className="radar-speed-box excess">
              <span className="radar-speed-lbl">AŞIM</span>
              <span className="radar-speed-num">+{activeRadarTicket.excessKmh}</span>
            </div>
          </div>
          <div className="radar-ticket-footer">
            <span className="radar-ticket-tier">{activeRadarTicket.tierLabel}</span>
            <span className="radar-ticket-fine">
              {TR_INT_FMT.format(activeRadarTicket.fineTl)} TL
            </span>
          </div>
          <div className="radar-ticket-timer" aria-hidden="true" />
        </aside>
      )}
    </>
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

const VENUE_OPTIONS: { id: VenueId; label: string }[] = [
  { id: 'borusan', label: 'Borusan' },
  { id: 'parking', label: 'Otopark' },
  { id: 'highway', label: 'Otoyol' },
  { id: 'dyno', label: 'Dyno' },
  { id: 'studio', label: 'Stüdyo' },
];

type ShowroomTabId = 'garage' | 'modify' | 'parts' | 'seats' | 'venue' | 'camera' | 'settings';
type ModifySubTabId = 'motor' | 'exterior';

interface GarageDockSectionProps {
  activeCarId: BmwCarId;
  activeCarFullName: string;
  brandTab: ShowroomBrandKey;
  onSelectBrand: (brand: ShowroomBrandKey) => void;
  onSelectCar: (id: BmwCarId) => void;
  onPreloadUrl: (url: string | undefined) => void;
}

/** Memoized Garage brand strip + car carousel so paint/engine/door/light state changes never re-reconcile 26+ SVGs! */
const GarageDockSection = memo(function GarageDockSection({
  activeCarId,
  activeCarFullName,
  brandTab,
  onSelectBrand,
  onSelectCar,
  onPreloadUrl,
}: GarageDockSectionProps) {
  const carouselRef = useRef<HTMLDivElement>(null);
  const activeBrandGroup = useMemo(
    () => SHOWROOM_BRAND_GROUPS.find((g) => g.id === brandTab) ?? SHOWROOM_BRAND_GROUPS[0],
    [brandTab],
  );

  // Smoothly center the currently selected car card inside the horizontal garage carousel
  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      const activeEl = carouselRef.current?.querySelector<HTMLElement>('.carousel-car-card.active');
      activeEl?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [activeCarId, brandTab]);

  // Proactively pre-fetch immediate ±1 neighboring cars in the visible brand after user settles (never blocks active clicks!)
  useEffect(() => {
    const cars = activeBrandGroup.cars;
    if (cars.length === 0) return;
    const activeIdx = Math.max(
      0,
      cars.findIndex((c) => c.id === activeCarId),
    );
    const neighborOffsets = [1, -1];
    const urls: string[] = [];
    for (const off of neighborOffsets) {
      const idx = activeIdx + off;
      if (idx >= 0 && idx < cars.length) {
        const u = cars[idx].modelCandidates[0]?.url;
        if (u) urls.push(u);
      }
    }
    if (urls.length === 0) return;

    let cancelled = false;
    let idx = 0;
    let timerId = 0;
    let idleId = 0;

    const scheduleIdle =
      typeof window !== 'undefined' && 'requestIdleCallback' in window
        ? (cb: () => void) =>
            (
              window as Window & {
                requestIdleCallback: (fn: () => void, opts?: { timeout: number }) => number;
              }
            ).requestIdleCallback(cb, { timeout: 3000 })
        : (cb: () => void) => window.setTimeout(cb, 300);

    const cancelIdle =
      typeof window !== 'undefined' && 'cancelIdleCallback' in window
        ? (id: number) =>
            (window as Window & { cancelIdleCallback: (handle: number) => void }).cancelIdleCallback(
              id,
            )
        : (id: number) => window.clearTimeout(id);

    const pump = () => {
      if (cancelled || idx >= urls.length) return;
      const nextUrl = urls[idx++];
      idleId = scheduleIdle(() => {
        if (cancelled) return;
        onPreloadUrl(nextUrl);
        if (idx < urls.length) {
          timerId = window.setTimeout(pump, 900);
        }
      });
    };

    timerId = window.setTimeout(pump, 2200);
    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      cancelIdle(idleId);
    };
  }, [activeBrandGroup, activeCarId, onPreloadUrl]);

  const scrollCarousel = (dir: -1 | 1) => {
    carouselRef.current?.scrollBy({ left: dir * 380, behavior: 'smooth' });
  };

  return (
    <div key="dock-garage" className="dock-tab-pane dock-garage-pane">
      <div className="dock-section-heading">
        <span>MARKALAR / BRANDS</span>
        <span className="dock-heading-meta">
          {BMW_FLEET.length} MODEL · AKTİF: {activeCarFullName}
        </span>
      </div>

      <div className="brand-logo-strip" role="tablist" aria-label="Marka seçimi">
        {SHOWROOM_BRAND_GROUPS.map((group) => {
          const active = brandTab === group.id;
          const [c1, c2, c3] = group.country.stripes;
          return (
            <button
              key={group.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`brand-tile-btn ${active ? 'active' : ''}`}
              onPointerEnter={() => onPreloadUrl(group.cars[0]?.modelCandidates[0]?.url)}
              onClick={() => onSelectBrand(group.id)}
              title={`${group.label} · ${group.country.countryLabel}`}
            >
              <span className="brand-tile-logo">
                <BrandEmblemSvg brand={group.id} size={26} />
              </span>
              <span className="brand-tile-name">{group.label}</span>
              <span className="brand-tile-count">{group.cars.length}</span>
              <span className="brand-tile-country-bar" aria-hidden="true">
                <i style={{ background: c1 }} />
                <i style={{ background: c2 }} />
                <i style={{ background: c3 }} />
              </span>
            </button>
          );
        })}
      </div>

      <div className="dock-section-heading" style={{ marginTop: 8 }}>
        <span className="dock-brand-country-heading">
          <span>
            {activeBrandGroup.label} MODELLERİ / {activeBrandGroup.division}
          </span>
          <span className="country-flag-pill">
            <span className="m-tri-stripes country-mini-stripes" aria-hidden="true">
              <i style={{ background: activeBrandGroup.country.stripes[0] }} />
              <i style={{ background: activeBrandGroup.country.stripes[1] }} />
              <i style={{ background: activeBrandGroup.country.stripes[2] }} />
            </span>
            <span>{activeBrandGroup.country.countryLabel}</span>
          </span>
        </span>
        <span className="dock-heading-meta">{activeBrandGroup.cars.length} ARAÇ</span>
      </div>

      <div className="car-carousel-wrap">
        <button
          type="button"
          className="carousel-arrow-btn"
          onClick={() => scrollCarousel(-1)}
          aria-label="Sola kaydır"
        >
          <ChevronLeft size={18} />
        </button>
        <div
          ref={carouselRef}
          className="car-carousel-track"
          role="listbox"
          aria-label={`${activeBrandGroup.label} araç modelleri`}
        >
          {activeBrandGroup.cars.map((car) => {
            const selected = car.id === activeCarId;
            const primaryPaint = car.paints[0]?.hex ?? '#2563eb';
            const carCountry = getBrandCountryTheme(getShowroomBrandKey(car));
            const cardThemeVars = {
              '--country-border': carCountry.border,
              '--country-glow': carCountry.glow,
              '--country-bg': carCountry.cardBg,
              '--country-ribbon': carCountry.ribbonBg,
              '--country-tag': carCountry.tagColor,
            } as CSSProperties;
            return (
              <button
                key={car.id}
                type="button"
                role="option"
                aria-selected={selected}
                data-country={carCountry.countryCode}
                className={`carousel-car-card ${selected ? 'active' : ''}`}
                style={cardThemeVars}
                onPointerEnter={() => onPreloadUrl(car.modelCandidates[0]?.url)}
                onFocus={() => onPreloadUrl(car.modelCandidates[0]?.url)}
                onClick={() => onSelectCar(car.id)}
                title={`${car.year} ${car.fullName} — ${carCountry.countryLabel} · ${car.engineLabel} (${car.horsepower} HP)`}
              >
                {selected && <span className="carousel-m-glow" aria-hidden="true" />}
                <div className="carousel-card-top">
                  <span className="carousel-hp-tag">{car.horsepower} HP</span>
                  <span className="carousel-code-tag">{car.chassisCode}</span>
                </div>
                <div className="carousel-svg-wrap">
                  <CarSilhouetteSvg
                    car={car}
                    paintHex={primaryPaint}
                    active={selected}
                    floorGlow={carCountry.floorGlow}
                  />
                </div>
                <div className="carousel-card-foot">
                  {selected && <span className="carousel-selected-tag">[SEÇİLEN]</span>}
                  <span className="carousel-car-name">
                    {car.shortLabel} ({car.year})
                  </span>
                </div>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          className="carousel-arrow-btn"
          onClick={() => scrollCarousel(1)}
          aria-label="Sağa kaydır"
        >
          <ChevronRight size={18} />
        </button>
      </div>
    </div>
  );
});

const SHOWROOM_TABS: Array<{ id: ShowroomTabId; label: string; headerTitle: string; breadcrumb: string }> = [
  { id: 'garage', label: 'GARAJ', headerTitle: 'ARAÇ SEÇİMİ', breadcrumb: 'GARAJ > ARAÇ SHOWROOM > MARKA & MODELLER' },
  { id: 'modify', label: 'MODİFİYE', headerTitle: 'MODİFİYE (CUSTOMIZE)', breadcrumb: 'GARAJ > ARAÇ SHOWROOM > MODİFİYE' },
  { id: 'parts', label: 'AÇILIR PARÇALAR', headerTitle: 'KAPUT, KAPILAR & BAGAJ', breadcrumb: 'GARAJ > GÖVDE > AÇILIR PARÇALAR' },
  { id: 'seats', label: 'KOLTUKLAR', headerTitle: 'İÇ KABİN & KOLTUKLAR', breadcrumb: 'GARAJ > İÇ MEKAN > KOLTUĞA OTUR' },
  { id: 'venue', label: 'MEKAN & SÜRÜŞ', headerTitle: 'MEKAN & OTOYOL', breadcrumb: 'GARAJ > SAHNE > SÜRÜŞ & HAVA' },
  { id: 'camera', label: 'KAMERA', headerTitle: 'KAMERA AÇILARI', breadcrumb: 'GARAJ > GÖRÜNÜM > KAMERA & TUR' },
  { id: 'settings', label: 'AYARLAR', headerTitle: 'SİSTEM & MEDYA', breadcrumb: 'GARAJ > STÜDYO > GRAFİK & DOSYA' },
];

export function StudioOverlay() {
  const [showroomTab, setShowroomTab] = useState<ShowroomTabId>('garage');
  const [modifySubTab, setModifySubTab] = useState<ModifySubTabId>('motor');
  const [dockCollapsed, setDockCollapsed] = useState(false);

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
  const venueId = useConfiguratorStore((s) => s.venueId);
  const weatherMode = useConfiguratorStore((s) => s.weatherMode);
  const drivingMode = useConfiguratorStore((s) => s.drivingMode);
  const crashed = useConfiguratorStore((s) => s.crashed);
  const crashInfo = useConfiguratorStore((s) => s.crashInfo);
  const bestMakasScore = useConfiguratorStore((s) => s.bestMakasScore);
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
      setGlbError('Lütfen .glb veya .gltf formatında bir 3D model seçin.');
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
      setGlbError('Ses dosyası çözümlenemedi. MP3, WAV veya OPUS dosyası deneyin.');
    }
  };

  const activeCar = getCarById(activeCarId);
  const activeDrivetrain = getCarDrivetrain(activeCar.id);
  const tunedPerf = useMemo(
    () => computeTunedPerformance(activeCar, activeDrivetrain, tuningStage),
    [activeCar, activeDrivetrain, tuningStage],
  );
  const activeBrand = getCarBrand(activeCar);
  const activeBrandKey = getShowroomBrandKey(activeCar);
  const activeCountry = getBrandCountryTheme(activeBrandKey);
  const [brandTab, setBrandTab] = useState<ShowroomBrandKey>(activeBrandKey);
  const activePaint = getCarPaintById(activeCar, paintId);
  const anyDoorOpen = areAnyDoorsOpen(doors);
  const isCoupe = activeCar.bodyStyle === 'coupe';

  const preloadByUrl = useCallback((url: string | undefined) => {
    if (url) requestGlbPreload(url, (u) => useGLTF.preload(u));
  }, []);

  // Do NOT wrap selectCar in startTransition: ActiveCarStage already uses useDeferredValue so the
  // UI card & telemetry highlight in 1 frame while the previous 3D car stays at 60 FPS during GLB load!
  const handleSelectCar = useCallback(
    (id: BmwCarId) => {
      selectCar(id);
    },
    [selectCar],
  );

  const handleSelectBrand = useCallback((brand: ShowroomBrandKey) => {
    startTransition(() => {
      setBrandTab(brand);
    });
  }, []);

  // Keep brand tab aligned when cycling cars
  useEffect(() => {
    setBrandTab(activeBrandKey);
  }, [activeBrandKey]);

  // Auto-collapse big bottom dock when actively driving on Highway so road stays 100% clear!
  useEffect(() => {
    if (drivingMode === 'highway') {
      setDockCollapsed(true);
    } else if (drivingMode === 'static' && seatedSeat === 'none') {
      setDockCollapsed(false);
    }
  }, [drivingMode, seatedSeat]);

  const handleCycleCar = (dir: -1 | 1) => {
    const idx = BMW_FLEET.findIndex((c) => c.id === activeCarId);
    const nextIdx = (idx + dir + BMW_FLEET.length) % BMW_FLEET.length;
    handleSelectCar(BMW_FLEET[nextIdx].id);
  };

  const handleCycleTab = (dir: -1 | 1) => {
    startTransition(() => {
      setShowroomTab((cur) => {
        const idx = SHOWROOM_TABS.findIndex((t) => t.id === cur);
        const next = SHOWROOM_TABS[(idx + dir + SHOWROOM_TABS.length) % SHOWROOM_TABS.length];
        return next.id;
      });
      setDockCollapsed(false);
    });
  };

  // Sync document theme attribute
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', nightMode ? 'dark' : 'light');
  }, [nightMode]);

  // Multi-key keyboard driving + showroom navigation controls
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

      // LB/RB-style Tab Cycle (Q / E) & Dock Toggle (M) + VAREX (V) + Selektör (F) + Horn (H)
      if (!e.repeat) {
        if (e.code === 'KeyQ') {
          e.preventDefault();
          startTransition(() => {
            setShowroomTab((cur) => {
              const idx = SHOWROOM_TABS.findIndex((t) => t.id === cur);
              return SHOWROOM_TABS[(idx - 1 + SHOWROOM_TABS.length) % SHOWROOM_TABS.length].id;
            });
            setDockCollapsed(false);
          });
          return;
        }
        if (e.code === 'KeyE') {
          e.preventDefault();
          startTransition(() => {
            setShowroomTab((cur) => {
              const idx = SHOWROOM_TABS.findIndex((t) => t.id === cur);
              return SHOWROOM_TABS[(idx + 1) % SHOWROOM_TABS.length].id;
            });
            setDockCollapsed(false);
          });
          return;
        }
        if (e.code === 'KeyM') {
          e.preventDefault();
          setDockCollapsed((c) => !c);
          return;
        }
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
    startTransition(() => {
      setVenueId(id);
    });
    if (id === 'dyno' || id === 'highway') {
      // Defer WebAudio graph start by 1 animation frame so the venue swap paints with zero main-thread audio stall
      window.requestAnimationFrame(() => {
        v10Audio.setVolume(volume);
        v10Audio.start();
      });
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

  const activeTabMeta =
    SHOWROOM_TABS.find((t) => t.id === showroomTab) ?? SHOWROOM_TABS[0];

  const renderVenueIcon = (id: VenueId) => {
    switch (id) {
      case 'borusan':
        return <Building2 size={13} />;
      case 'parking':
        return <Warehouse size={13} />;
      case 'highway':
        return <Route size={13} />;
      case 'dyno':
        return <Activity size={13} />;
      case 'studio':
        return <Camera size={13} />;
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

  const showSpecCard = !dockCollapsed && drivingMode !== 'highway' && seatedSeat === 'none';

  return (
    <div className={`showroom-hud-shell ${dockCollapsed ? 'dock-collapsed' : 'dock-open'}`}>
      {/* TOP AAA SHOWROOM HEADER BAR */}
      <header className="showroom-topbar">
        <div className="topbar-left">
          <div className="topbar-emblem-wrap">
            <BrandEmblemSvg brand={activeBrandKey} size={34} />
            {activeBrandKey === 'bmw' && (
              <span className="topbar-m-mark" aria-hidden="true">
                <i className="s1" />
                <i className="s2" />
                <i className="s3" />
                <b>M</b>
              </span>
            )}
          </div>
          <div className="topbar-divider" aria-hidden="true" />
          <div className="topbar-titles">
            <div className="topbar-title-row">
              <h1 className="topbar-main-title">
                {activeCar.fullName.toUpperCase()} <span className="topbar-pipe">|</span>{' '}
                <span className="topbar-section-accent">{activeTabMeta.headerTitle}</span>
              </h1>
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
            <div className="topbar-breadcrumb">
              <span>{activeTabMeta.breadcrumb}</span>
              <LiveDriveStatusPill />
              {varexOpen && <span className="status-mini-pill varex-pill">VAREX AÇIK</span>}
            </div>
          </div>
        </div>

        {/* Top-Right Profile / Live Telemetry Box (RACER / CR / REP style!) */}
        <div className="topbar-right">
          <div className="topbar-profile-box">
            <div className="profile-stat">
              <span className="profile-stat-label">GÜÇ / STAGE</span>
              <span className="profile-stat-val accent-gold">
                {tunedPerf.horsepower} HP {tuningStage !== 'stock' ? `· ${tunedPerf.stageTag}` : ''}
              </span>
            </div>
            <div className="profile-stat-sep" />
            <div className="profile-stat">
              <span className="profile-stat-label">MAKAS REKOR</span>
              <span className="profile-stat-val">{bestMakasScore.toLocaleString('tr-TR')}</span>
            </div>
            <div className="profile-stat-sep" />
            <div className="profile-stat">
              <span className="profile-stat-label">MEKAN</span>
              <span className="profile-stat-val accent-cyan">{venueLabel.toUpperCase()}</span>
            </div>
          </div>

          <button
            type="button"
            className="topbar-icon-btn"
            onClick={togglePhotoMode}
            title="Fotoğraf Modu (P)"
          >
            <Camera size={14} />
            <span>Fotoğraf</span>
          </button>
          <button
            type="button"
            className={`topbar-icon-btn ${dockCollapsed ? 'accent' : ''}`}
            onClick={() => setDockCollapsed((c) => !c)}
            title="Alt menüyü gizle / göster (M)"
            aria-expanded={!dockCollapsed}
          >
            {dockCollapsed ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            <span>{dockCollapsed ? 'Menüyü Aç' : 'Gizle'}</span>
          </button>
        </div>
      </header>

      {/* HORIZONTAL AAA NAVIGATION BAR (LB/Q — TABS — RB/E) */}
      <nav className="showroom-nav-bar" role="tablist" aria-label="Showroom ana navigasyon">
        <button
          type="button"
          className="nav-bumper-btn"
          onClick={() => handleCycleTab(-1)}
          title="Önceki sekme (Q)"
          aria-label="Önceki sekme"
        >
          Q
        </button>
        <div className="showroom-nav-tabs">
          {SHOWROOM_TABS.map((tab) => {
            const active = showroomTab === tab.id && !dockCollapsed;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={`showroom-nav-tab ${active ? 'active' : ''}`}
                onClick={() => {
                  startTransition(() => {
                    setShowroomTab(tab.id);
                    setDockCollapsed(false);
                  });
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          className="nav-bumper-btn"
          onClick={() => handleCycleTab(1)}
          title="Sonraki sekme (E)"
          aria-label="Sonraki sekme"
        >
          E
        </button>
      </nav>

      {/* FLOATING LEFT TELEMETRY & PENTAGON RADAR CARD (Exact Forza/GT Mockup Style!) */}
      {showSpecCard && (
        <ShowroomTelemetryCard
          car={activeCar}
          stockDrivetrain={activeDrivetrain}
          tunedPerf={tunedPerf}
          stage={tuningStage}
        />
      )}

      {/* Highway MAKAS Near-Miss Score, Record & Combo Toast */}
      <MakasHudOverlay />

      {/* Highway EDS Roadside Speed Radar Ticket & Camera Strobe Flash */}
      <RadarTicketOverlay />

      {/* Seated Quick Exit Pill (always visible when seated inside cabin) */}
      {seatedSeat !== 'none' && dockCollapsed && (
        <div className="seated-quick-bar">
          <button
            type="button"
            className="bottom-pill-btn exit-seat-btn"
            onClick={() => setSeatedSeat('none')}
          >
            <LogOut size={14} />
            <span>Dışarı Çık</span>
          </button>
          {drivingMode === 'highway' && (
            <button
              type="button"
              className="bottom-pill-btn"
              onClick={() => startTransition(() => handleVenueSelect('borusan'))}
            >
              <Building2 size={14} />
              <span>Borusan Showroom</span>
            </button>
          )}
        </div>
      )}

      {/* FULL-WIDTH BOTTOM CINEMATIC DOCK (Matches all 3 Mockups!) */}
      {!dockCollapsed && (
        <section className="showroom-bottom-dock" aria-label="Showroom alt kontrol güvertesi">
          {/* ============ TAB 1: GARAJ (MARKALAR + ARAÇ KARUSELİ) ============ */}
          {showroomTab === 'garage' && (
            <GarageDockSection
              activeCarId={activeCarId}
              activeCarFullName={activeCar.fullName}
              brandTab={brandTab}
              onSelectBrand={handleSelectBrand}
              onSelectCar={handleSelectCar}
              onPreloadUrl={preloadByUrl}
            />
          )}

          {/* ============ TAB 2: MODİFİYE (EXACT MOCKUP 1: MOTOR / DIŞ GÖRÜNÜM + 4-COL DECK) ============ */}
          {showroomTab === 'modify' && (
            <div key="dock-modify" className="dock-tab-pane dock-modify-pane">
              {/* Centered Twin Sub-Mode Cards (MOTOR vs DIŞ GÖRÜNÜM) */}
              <div className="modify-subtabs" role="tablist" aria-label="Modifiye alt kategorisi">
                <button
                  type="button"
                  role="tab"
                  aria-selected={modifySubTab === 'motor'}
                  className={`modify-subtab-card ${modifySubTab === 'motor' ? 'active' : ''}`}
                  onClick={() => startTransition(() => setModifySubTab('motor'))}
                >
                  <span className="modify-subtab-icon">
                    <span className="m-tri-stripes" aria-hidden="true">
                      <i style={{ background: activeCountry.stripes[0] }} />
                      <i style={{ background: activeCountry.stripes[1] }} />
                      <i style={{ background: activeCountry.stripes[2] }} />
                    </span>
                    <Zap size={17} />
                  </span>
                  <span className="modify-subtab-copy">
                    <strong>MOTOR</strong>
                    <small>(MEKANİK &amp; GÜÇ)</small>
                  </span>
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={modifySubTab === 'exterior'}
                  className={`modify-subtab-card ${modifySubTab === 'exterior' ? 'active' : ''}`}
                  onClick={() => startTransition(() => setModifySubTab('exterior'))}
                >
                  <span className="modify-subtab-icon">
                    <Sparkles size={17} />
                  </span>
                  <span className="modify-subtab-copy">
                    <strong>DIŞ GÖRÜNÜM</strong>
                    <small>(TASARIM &amp; DIŞ AKSAM)</small>
                  </span>
                </button>
              </div>

              {/* SUBTAB A: MOTOR (CLEAN 3-COLUMN MECHANICAL & AUDIO DECK) */}
              {modifySubTab === 'motor' && (
                <div className="mod-deck-grid mod-deck-3">
                  {/* Col 1: STAGE YAZILIM & VAREX */}
                  <div className="mod-deck-col">
                    <div className="section-header">
                      <span className="section-title">
                        <Zap size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                        STAGE YAZILIM &amp; VAREX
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
                      {tunedPerf.hasTurboBov && <span className="bov-badge">BOV</span>}
                    </div>
                    <button
                      type="button"
                      className={`varex-toggle-btn ${varexOpen ? 'open' : ''}`}
                      onClick={handleVarexToggle}
                      aria-pressed={varexOpen}
                      title="VAREX Vanalı Egzoz (V tuşu)"
                    >
                      <Wind size={14} />
                      <span>{varexOpen ? 'VAREX Egzoz Açık (Düz Boru)' : 'VAREX Egzoz Kapalı (V)'}</span>
                      <kbd>V</kbd>
                    </button>
                  </div>

                  {/* Col 2: EGZOZ, ALEV & HIZLI AKSİYON */}
                  <div className="mod-deck-col">
                    <div className="section-header">
                      <span className="section-title">
                        <Flame size={12} style={{ verticalAlign: 'middle', marginRight: 5, color: '#ff6a1a' }} />
                        EGZOZ &amp; ALEV SİSTEMİ
                      </span>
                      <span className="section-meta">{exhaustFlamesOn ? 'Alev Aktif' : 'Kapalı'}</span>
                    </div>
                    <div className="toggle-row compact-toggle-row">
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <Flame size={12} color="#ff6a1a" /> Alev Egzozu (Backfire)
                      </span>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <button
                          type="button"
                          className="flame-pop-btn"
                          onClick={handleExhaustPopBurst}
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
                    <div className="chip-grid-2">
                      <button
                        type="button"
                        className="studio-chip"
                        onClick={triggerSelektorFlash}
                        title="Selektör çak (F)"
                      >
                        <Sparkles size={13} />
                        <span>Selektör (F)</span>
                      </button>
                      <button
                        type="button"
                        className="studio-chip"
                        onClick={handleHornPress}
                        title="Korna çal (H)"
                      >
                        <Bell size={13} />
                        <span>Korna (H)</span>
                      </button>
                    </div>
                  </div>

                  {/* Col 3: MOTOR SESİ & KONTROL */}
                  <div className="mod-deck-col">
                    <div className="section-header">
                      <span className="section-title">
                        <Volume2 size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                        {activeCar.engineLabel} SESİ
                      </span>
                      <span className="section-meta">
                        {engineRunning ? 'Çalışıyor' : 'Kapalı'}
                      </span>
                    </div>
                    <EngineRpmBar redlineRpm={activeCar.redlineRpm} />
                    <EnginePedalControls
                      engineCode={activeCar.engineCode}
                      onEngineToggle={handleEngineToggle}
                    />
                  </div>
                </div>
              )}

              {/* SUBTAB B: DIŞ GÖRÜNÜM (4-COLUMN EXTERIOR DECK) */}
              {modifySubTab === 'exterior' && (
                <div className="mod-deck-grid">
                  {/* Col 1: BOYA & KAPLAMA */}
                  <div className="mod-deck-col">
                    <div className="section-header">
                      <span className="section-title">BOYA &amp; KAPLAMA</span>
                      <span className="section-meta">
                        {customPaintHex ? customPaintHex.toUpperCase() : activePaint.name}
                      </span>
                    </div>
                    <div className="paint-grid compact-paint-grid" role="radiogroup" aria-label="Araç boya rengi">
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
                      <div className="chip-grid-4" style={{ flex: 1 }}>
                        {PAINT_FINISH_OPTIONS.map((fin) => (
                          <button
                            key={fin.id}
                            type="button"
                            className={`studio-chip ${paintFinish === fin.id ? 'active' : ''}`}
                            onClick={() => setPaintFinish(fin.id)}
                          >
                            {fin.label}
                          </button>
                        ))}
                      </div>
                      <label className="paint-color-pill" title="Serbest özel boya rengi seç">
                        <input
                          type="color"
                          value={customPaintHex ?? activePaint.hex}
                          aria-label="Serbest araç boya rengi seç"
                          onChange={(e) => setCustomPaintHex(e.target.value)}
                        />
                        <span>Özel</span>
                      </label>
                    </div>
                  </div>

                  {/* Col 2: ANGEL EYES & FARLAR */}
                  <div className="mod-deck-col">
                    <div className="section-header">
                      <span className="section-title">ANGEL EYES &amp; FARLAR</span>
                      <span className="section-meta" style={{ fontFamily: 'var(--font-mono)' }}>
                        {angelEyesEffect === 'static'
                          ? angelEyesColor.toUpperCase()
                          : getAngelEyesEffectLabel(angelEyesEffect)}
                      </span>
                    </div>
                    <div className="toggle-pair-row">
                      <div className="toggle-row compact-toggle-row">
                        <span>Angel Eyes</span>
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
                      <div className="toggle-row compact-toggle-row">
                        <span>Xenon Far</span>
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
                    <div className="angel-effect-grid compact-effect-grid">
                      {ANGEL_EYES_EFFECTS.map((ef) => {
                        const active = angelEyesOn && angelEyesEffect === ef.id;
                        return (
                          <button
                            key={ef.id}
                            type="button"
                            className={`angel-effect-btn ${active ? 'active' : ''} effect-${ef.id}`}
                            aria-pressed={active}
                            onClick={() => setAngelEyesEffect(ef.id)}
                          >
                            {ef.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Col 3: JANT & SÜSPANSİYON */}
                  <div className="mod-deck-col">
                    <div className="section-header">
                      <span className="section-title">
                        <ArrowDownToLine size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                        JANT &amp; SÜSPANSİYON
                      </span>
                      <span className="section-meta" style={{ fontFamily: 'var(--font-mono)' }}>
                        {rideHeightMm === 0 ? 'Stok' : `${rideHeightMm} mm`}
                      </span>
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
                  </div>

                  {/* Col 4: CAM FİLMİ & SİNYAL */}
                  <div className="mod-deck-col">
                    <div className="section-header">
                      <span className="section-title">CAM FİLMİ &amp; SİNYAL</span>
                      <span className="section-meta">
                        {signalMode === 'off'
                          ? 'Sinyal Kapalı'
                          : signalMode === 'hazard'
                            ? 'Dörtlü Aktif'
                            : signalMode === 'left'
                              ? 'Sol Sinyal'
                              : 'Sağ Sinyal'}
                      </span>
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
                    <div className="chip-grid-3">
                      <button
                        type="button"
                        className={`studio-chip ${signalMode === 'left' ? 'signal-active' : ''}`}
                        onClick={() => setSignalMode('left')}
                        aria-pressed={signalMode === 'left'}
                      >
                        <ArrowLeft size={13} />
                        <span>Sol</span>
                      </button>
                      <button
                        type="button"
                        className={`studio-chip ${signalMode === 'hazard' ? 'signal-active' : ''}`}
                        onClick={() => setSignalMode('hazard')}
                        aria-pressed={signalMode === 'hazard'}
                      >
                        <TriangleAlert size={13} />
                        <span>Dörtlü</span>
                      </button>
                      <button
                        type="button"
                        className={`studio-chip ${signalMode === 'right' ? 'signal-active' : ''}`}
                        onClick={() => setSignalMode('right')}
                        aria-pressed={signalMode === 'right'}
                      >
                        <span>Sağ</span>
                        <ArrowRight size={13} />
                      </button>
                    </div>
                    <div className="toggle-row compact-toggle-row">
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <Flame size={12} color="#ff6a1a" /> Alev Egzozu
                      </span>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <button
                          type="button"
                          className="flame-pop-btn"
                          onClick={handleExhaustPopBurst}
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
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ============ TAB 3: AÇILIR PARÇALAR (AYRI MENÜ) ============ */}
          {showroomTab === 'parts' && (
            <div key="dock-parts" className="dock-tab-pane">
              <div className="mod-deck-grid mod-deck-2">
                <div className="mod-deck-col">
                  <div className="section-header">
                    <span className="section-title">
                      <DoorOpen size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                      KAPUT, BAGAJ &amp; TOPLU KONTROL
                    </span>
                    <span className="section-meta">3D model üzerinden de tıklanabilir</span>
                  </div>
                  <div className="chip-grid-3">
                    <button
                      type="button"
                      className={`studio-chip ${hoodOpen ? 'active' : ''}`}
                      onClick={toggleHood}
                      aria-pressed={hoodOpen}
                    >
                      Kaput ({hoodOpen ? 'Açık' : 'Kapalı'})
                    </button>
                    <button
                      type="button"
                      className={`studio-chip ${trunkOpen ? 'active' : ''}`}
                      onClick={toggleTrunk}
                      aria-pressed={trunkOpen}
                    >
                      Bagaj ({trunkOpen ? 'Açık' : 'Kapalı'})
                    </button>
                    <button
                      type="button"
                      className={`studio-chip ${anyDoorOpen ? 'active' : ''}`}
                      onClick={toggleAllDoors}
                      aria-pressed={anyDoorOpen}
                    >
                      <DoorOpen size={13} />
                      <span>{anyDoorOpen ? 'Kapıları Kapat' : 'Tüm Kapıları Aç'}</span>
                    </button>
                  </div>
                  <div className="chip-grid-2">
                    <button
                      type="button"
                      className="studio-chip"
                      onClick={() => {
                        if (!hoodOpen) toggleHood();
                        if (!trunkOpen) toggleTrunk();
                        if (!anyDoorOpen) toggleAllDoors();
                      }}
                    >
                      Tüm Parçaları Aç
                    </button>
                    <button
                      type="button"
                      className="studio-chip"
                      onClick={() => {
                        if (hoodOpen) toggleHood();
                        if (trunkOpen) toggleTrunk();
                        if (anyDoorOpen) toggleAllDoors();
                      }}
                    >
                      Tüm Parçaları Kapat
                    </button>
                  </div>
                </div>

                <div className="mod-deck-col">
                  <div className="section-header">
                    <span className="section-title">
                      <DoorOpen size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                      KAPI KONTROLLERİ
                    </span>
                    <span className="section-meta">{isCoupe ? '2 Kapılı Coupe' : '4 Kapılı Gövde'}</span>
                  </div>
                  <div className="chip-grid-2">
                    <button
                      type="button"
                      className={`studio-chip ${doors.frontLeft ? 'active' : ''}`}
                      onClick={() => toggleDoor('frontLeft')}
                      aria-pressed={doors.frontLeft}
                    >
                      {isCoupe ? 'Sol Kapı' : 'Sol Ön Kapı'}
                    </button>
                    <button
                      type="button"
                      className={`studio-chip ${doors.frontRight ? 'active' : ''}`}
                      onClick={() => toggleDoor('frontRight')}
                      aria-pressed={doors.frontRight}
                    >
                      {isCoupe ? 'Sağ Kapı' : 'Sağ Ön Kapı'}
                    </button>
                    {!isCoupe && (
                      <>
                        <button
                          type="button"
                          className={`studio-chip ${doors.rearLeft ? 'active' : ''}`}
                          onClick={() => toggleDoor('rearLeft')}
                          aria-pressed={doors.rearLeft}
                        >
                          Sol Arka Kapı
                        </button>
                        <button
                          type="button"
                          className={`studio-chip ${doors.rearRight ? 'active' : ''}`}
                          onClick={() => toggleDoor('rearRight')}
                          aria-pressed={doors.rearRight}
                        >
                          Sağ Arka Kapı
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ============ TAB 4: KOLTUKLAR / İÇ KABİN (AYRI MENÜ) ============ */}
          {showroomTab === 'seats' && (
            <div key="dock-seats" className="dock-tab-pane">
              <div className="mod-deck-grid mod-deck-2">
                <div className="mod-deck-col">
                  <div className="section-header">
                    <span className="section-title">
                      <Armchair size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                      KOLTUĞA OTUR (İÇ KAMERA)
                    </span>
                    <span className="section-meta">
                      {seatedSeat === 'none' ? 'Dış Görünüm' : getSeatPreset(seatedSeat).shortLabel}
                    </span>
                  </div>
                  <div className="chip-grid-4">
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
                  {seatedSeat !== 'none' && (
                    <button
                      type="button"
                      className="studio-chip exit-seat-inline"
                      onClick={() => setSeatedSeat('none')}
                    >
                      <LogOut size={13} />
                      <span>Araçtan Çık (Dış Kamera)</span>
                    </button>
                  )}
                </div>

                <div className="mod-deck-col">
                  <div className="section-header">
                    <span className="section-title">
                      <Zap size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                      KOKPİT HIZLI KONTROLLER
                    </span>
                    <span className="section-meta">{engineRunning ? 'Kontak Açık' : 'Kontak Kapalı'}</span>
                  </div>
                  <div className="chip-grid-4">
                    <button
                      type="button"
                      className={`studio-chip ${engineRunning ? 'active' : ''}`}
                      onClick={handleEngineToggle}
                      aria-pressed={engineRunning}
                    >
                      <Volume2 size={13} />
                      <span>{engineRunning ? 'Stop' : 'Çalıştır'}</span>
                    </button>
                    <button
                      type="button"
                      className={`studio-chip ${headlightsOn ? 'active' : ''}`}
                      onClick={toggleHeadlights}
                      aria-pressed={headlightsOn}
                    >
                      <Sparkles size={13} />
                      <span>Farlar</span>
                    </button>
                    <button
                      type="button"
                      className="studio-chip"
                      onClick={triggerSelektorFlash}
                    >
                      <span>Selektör (F)</span>
                    </button>
                    <button
                      type="button"
                      className="studio-chip"
                      onClick={handleHornPress}
                    >
                      <Bell size={13} />
                      <span>Korna (H)</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ============ TAB 5: MEKAN & SÜRÜŞ ============ */}
          {showroomTab === 'venue' && (
            <div key="dock-venue" className="dock-tab-pane">
              <div className="mod-deck-grid mod-deck-3">
                <div className="mod-deck-col">
                  <div className="section-header">
                    <span className="section-title">
                      <MapPin size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                      MEKAN SEÇİMİ
                    </span>
                    <span className="section-meta">{venueLabel}</span>
                  </div>
                  <div className="venue-grid-flat" role="group" aria-label="Mekan seçimi">
                    {VENUE_OPTIONS.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        className={`studio-chip venue-chip ${venueId === v.id ? 'active' : ''}`}
                        onClick={() => startTransition(() => handleVenueSelect(v.id))}
                        aria-pressed={venueId === v.id}
                      >
                        {renderVenueIcon(v.id)}
                        <span>{v.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mod-deck-col">
                  <div className="section-header">
                    <span className="section-title">
                      <Route size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                      SÜRÜŞ &amp; DYNO MODU
                    </span>
                    <span className="section-meta">
                      {drivingMode === 'static' ? 'Statik' : drivingMode === 'dyno' ? '4WD Dyno' : 'Gece Otoyolu'}
                    </span>
                  </div>
                  <div className="chip-grid-3" role="group" aria-label="Dinamik sürüş ve dyno modu">
                    <button
                      type="button"
                      className={`studio-chip ${drivingMode === 'static' ? 'active' : ''}`}
                      onClick={() => startTransition(() => handleDrivingModeSelect('static'))}
                      aria-pressed={drivingMode === 'static'}
                    >
                      Statik
                    </button>
                    <button
                      type="button"
                      className={`studio-chip ${drivingMode === 'dyno' ? 'drive-active' : ''}`}
                      onClick={() => startTransition(() => handleDrivingModeSelect('dyno'))}
                      aria-pressed={drivingMode === 'dyno'}
                    >
                      <Activity size={13} />
                      <span>Dyno</span>
                    </button>
                    <button
                      type="button"
                      className={`studio-chip ${drivingMode === 'highway' ? 'drive-active' : ''}`}
                      onClick={() => startTransition(() => handleDrivingModeSelect('highway'))}
                      aria-pressed={drivingMode === 'highway'}
                    >
                      <Route size={13} />
                      <span>Gece Otoyolu</span>
                    </button>
                  </div>
                </div>

                <div className="mod-deck-col">
                  <div className="section-header">
                    <span className="section-title">HAVA &amp; AYDINLATMA</span>
                    <span className="section-meta">
                      {weatherMode === 'clear' ? 'Açık' : weatherMode === 'rain' ? 'Yağmur' : 'Kar'}
                    </span>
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
                  <div className="toggle-row compact-toggle-row">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      {nightMode ? <Moon size={13} /> : <Sun size={13} />}
                      {nightMode ? 'Gece Modu' : 'Gündüz Modu'}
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
                </div>
              </div>
            </div>
          )}

          {/* ============ TAB 6: KAMERA ============ */}
          {showroomTab === 'camera' && (
            <div key="dock-camera" className="dock-tab-pane">
              <div className="mod-deck-grid mod-deck-1">
                <div className="mod-deck-col">
                  <div className="section-header">
                    <span className="section-title">
                      <Camera size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                      KAMERA AÇILARI &amp; SHOWROOM TURU
                    </span>
                    <span className="section-meta">{showroomTour ? 'Tur Aktif' : 'Serbest Orbit'}</span>
                  </div>
                  <div className="camera-chips-row">
                    {CAMERA_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        className={`studio-chip ${
                          seatedSeat === 'none' && cameraView === preset.id && !showroomTour ? 'active' : ''
                        }`}
                        onClick={() => setCameraView(preset.id)}
                      >
                        {preset.id === 'engine' ? `${activeCar.engineCode} Motor` : preset.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      className={`studio-chip ${showroomTour ? 'active' : ''}`}
                      onClick={toggleShowroomTour}
                      aria-pressed={showroomTour}
                    >
                      <RotateCw size={13} />
                      <span>Showroom Turu</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ============ TAB 5: AYARLAR ============ */}
          {showroomTab === 'settings' && (
            <div key="dock-settings" className="dock-tab-pane">
              <div className="mod-deck-grid mod-deck-3">
                <div className="mod-deck-col">
                  <div className="section-header">
                    <span className="section-title">
                      <SlidersHorizontal size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                      GRAFİK &amp; GÖSTERGE
                    </span>
                    <span className="section-meta">
                      {qualityMode === 'balanced' ? 'Akıcı (60 FPS)' : 'Ultra'}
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
                  <div className="toggle-row compact-toggle-row">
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
                </div>

                <div className="mod-deck-col">
                  <div className="section-header">
                    <span className="section-title">
                      <Volume2 size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                      SES SEVİYESİ &amp; ÖZEL SES
                    </span>
                    <span className="section-meta" style={{ fontFamily: 'var(--font-mono)' }}>
                      {Math.round(volume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={volume}
                    aria-label="Motor ses seviyesi"
                    onChange={(e) => handleVolumeChange(Number(e.target.value))}
                    style={{ width: '100%', accentColor: 'var(--accent-primary)' }}
                  />
                  <div className="chip-grid-2">
                    <label className="studio-chip" style={{ cursor: 'pointer' }}>
                      <Volume2 size={13} />
                      <span>Özel Ses Yükle</span>
                      <input
                        type="file"
                        accept=".mp3,.wav,.ogg,.opus,audio/*"
                        style={{ display: 'none' }}
                        onChange={(e) => void handleAudioFile(e.target.files?.[0])}
                      />
                    </label>
                    {customAudioName ? (
                      <button
                        type="button"
                        className="studio-chip"
                        onClick={() => {
                          v10Audio.clearCustomAudio();
                          setCustomAudioName(null);
                        }}
                      >
                        Varsayılana Dön
                      </button>
                    ) : (
                      <span className="section-meta" style={{ alignSelf: 'center', textAlign: 'center' }}>
                        {activeCar.id === 'e60-m5' ? 'Gerçek E60 S85 Aktif' : `${activeCar.engineCode} Sentez`}
                      </span>
                    )}
                  </div>
                </div>

                <div className="mod-deck-col">
                  <div className="section-header">
                    <span className="section-title">
                      <Upload size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                      GERÇEK 3D .GLB MODEL
                    </span>
                    <span className="section-meta">{glbName ? 'CAD .GLB Aktif' : 'Stüdyo 3D'}</span>
                  </div>
                  <div className="chip-grid-2">
                    <label className="studio-chip" style={{ cursor: 'pointer' }}>
                      <Upload size={13} />
                      <span>{activeCar.chassisCode} .GLB Yükle</span>
                      <input
                        type="file"
                        accept=".glb,.gltf"
                        style={{ display: 'none' }}
                        onChange={(e) => handleGlbFile(e.target.files?.[0])}
                      />
                    </label>
                    {glbReport && (
                      <button type="button" className="studio-chip" onClick={handleClearGlb}>
                        Kaldır
                      </button>
                    )}
                  </div>
                  {glbReport && (
                    <div className="rig-status-box">
                      <span className="section-meta">
                        <strong>{glbReport.fileName}</strong> · Boya: {glbReport.paintMeshes} · Far: {glbReport.lightMeshes}
                      </span>
                    </div>
                  )}
                  {glbError && (
                    <div className="rig-error-box" role="alert">
                      {glbError}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* BOTTOM INTERACTIVE SHORTCUT LEGEND BAR (EXACT MOCKUP 1, 2, 3 FOOTER!) */}
          <footer className="showroom-footer-bar" aria-label="Kısayol çubuğu">
            <button type="button" className="footer-hint-btn" onClick={() => handleCycleTab(1)}>
              <span className="hint-key green">Q/E</span>
              <span>SEKME DEĞİŞTİR</span>
            </button>
            <button type="button" className="footer-hint-btn" onClick={() => setShowroomTab('modify')}>
              <span className="hint-key blue">X</span>
              <span>MODİFİYE &amp; BOYA</span>
            </button>
            <button type="button" className="footer-hint-btn" onClick={handleEngineToggle}>
              <span className="hint-key amber">Y</span>
              <span>{engineRunning ? 'MOTORU DURDUR' : 'MOTORU ÇALIŞTIR'}</span>
            </button>
            <button type="button" className="footer-hint-btn" onClick={handleVarexToggle}>
              <span className="hint-key">V</span>
              <span>VAREX {varexOpen ? 'AÇIK' : 'KAPALI'}</span>
            </button>
            <button type="button" className="footer-hint-btn" onClick={togglePhotoMode}>
              <span className="hint-key">P</span>
              <span>FOTOĞRAF MODU</span>
            </button>
            <button
              type="button"
              className="footer-hint-btn"
              onClick={() => setDockCollapsed(true)}
            >
              <span className="hint-key red">M</span>
              <span>MENÜYÜ GİZLE</span>
            </button>
          </footer>
        </section>
      )}

      {/* Live Highway & Dyno Driving Controls Bar (isolated memo leaf -> 0 StudioOverlay re-renders on W/A/S/D!) */}
      <HighwayDriveDock
        onSelektor={triggerSelektorFlash}
        onHorn={handleHornPress}
      />

      {/* Brand-Authentic Live RPM / Speed / Gear / Boost HUD Gauge Cluster */}
      {(dockCollapsed || drivingMode !== 'static') && <BrandGaugeCluster />}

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
                onClick={() => startTransition(() => handleDrivingModeSelect('static'))}
              >
                Showroom&apos;a Dön
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
