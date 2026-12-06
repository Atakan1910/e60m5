import { useEffect, useState } from 'react';
import {
  Armchair,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  CarFront,
  ChevronLeft,
  ChevronRight,
  DoorOpen,
  Flame,
  Gauge,
  LogOut,
  Moon,
  Power,
  RotateCw,
  SlidersHorizontal,
  Sparkles,
  Sun,
  TriangleAlert,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import {
  BMW_FLEET,
  getCarById,
  getCarPaintById,
  type BmwSeriesGroup,
} from '../config/bmwFleet';
import {
  ANGEL_EYE_PRESETS,
  CAMERA_PRESETS,
  SEAT_PRESETS,
  SUSPENSION_PRESETS,
  WHEEL_OPTIONS,
  getSeatPreset,
} from '../config/e60Config';
import { areAnyDoorsOpen, useConfiguratorStore } from '../store/useConfiguratorStore';
import {
  ANGEL_EYES_EFFECTS,
  getAngelEyesEffectLabel,
} from '../scene/angelEyesEffects';
import { v10Audio } from '../audio/v10EngineAudio';

export function StudioOverlay() {
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false);

  const activeCarId = useConfiguratorStore((s) => s.activeCarId);
  const paintId = useConfiguratorStore((s) => s.paintId);
  const wheelId = useConfiguratorStore((s) => s.wheelId);
  const nightMode = useConfiguratorStore((s) => s.nightMode);
  const qualityMode = useConfiguratorStore((s) => s.qualityMode);
  const rideHeightMm = useConfiguratorStore((s) => s.rideHeightMm);
  const angelEyesOn = useConfiguratorStore((s) => s.angelEyesOn);
  const angelEyesColor = useConfiguratorStore((s) => s.angelEyesColor);
  const angelEyesEffect = useConfiguratorStore((s) => s.angelEyesEffect);
  const headlightsOn = useConfiguratorStore((s) => s.headlightsOn);
  const signalMode = useConfiguratorStore((s) => s.signalMode);
  const hoodOpen = useConfiguratorStore((s) => s.hoodOpen);
  const trunkOpen = useConfiguratorStore((s) => s.trunkOpen);
  const doors = useConfiguratorStore((s) => s.doors);
  const cameraView = useConfiguratorStore((s) => s.cameraView);
  const seatedSeat = useConfiguratorStore((s) => s.seatedSeat);
  const showroomTour = useConfiguratorStore((s) => s.showroomTour);
  const engineRunning = useConfiguratorStore((s) => s.engineRunning);
  const revving = useConfiguratorStore((s) => s.revving);
  const rpm = useConfiguratorStore((s) => s.rpm);
  const volume = useConfiguratorStore((s) => s.volume);
  const customAudioName = useConfiguratorStore((s) => s.customAudioName);
  const glbName = useConfiguratorStore((s) => s.glbName);
  const glbReport = useConfiguratorStore((s) => s.glbReport);
  const glbError = useConfiguratorStore((s) => s.glbError);

  const selectCar = useConfiguratorStore((s) => s.selectCar);
  const setPaintId = useConfiguratorStore((s) => s.setPaintId);
  const setWheelId = useConfiguratorStore((s) => s.setWheelId);
  const toggleNightMode = useConfiguratorStore((s) => s.toggleNightMode);
  const setQualityMode = useConfiguratorStore((s) => s.setQualityMode);
  const setRideHeightMm = useConfiguratorStore((s) => s.setRideHeightMm);
  const setAngelEyesOn = useConfiguratorStore((s) => s.setAngelEyesOn);
  const setAngelEyesColor = useConfiguratorStore((s) => s.setAngelEyesColor);
  const setAngelEyesEffect = useConfiguratorStore((s) => s.setAngelEyesEffect);
  const toggleHeadlights = useConfiguratorStore((s) => s.toggleHeadlights);
  const setSignalMode = useConfiguratorStore((s) => s.setSignalMode);
  const toggleHood = useConfiguratorStore((s) => s.toggleHood);
  const toggleTrunk = useConfiguratorStore((s) => s.toggleTrunk);
  const toggleDoor = useConfiguratorStore((s) => s.toggleDoor);
  const toggleAllDoors = useConfiguratorStore((s) => s.toggleAllDoors);
  const setCameraView = useConfiguratorStore((s) => s.setCameraView);
  const setSeatedSeat = useConfiguratorStore((s) => s.setSeatedSeat);
  const toggleShowroomTour = useConfiguratorStore((s) => s.toggleShowroomTour);
  const setEngineRunning = useConfiguratorStore((s) => s.setEngineRunning);
  const setRevving = useConfiguratorStore((s) => s.setRevving);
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
  const [seriesTab, setSeriesTab] = useState<BmwSeriesGroup>(activeCar.seriesGroup);
  const activePaint = getCarPaintById(activeCar, paintId);
  const anyDoorOpen = areAnyDoorsOpen(doors);
  const rpmPercent = Math.min(100, (rpm / activeCar.redlineRpm) * 100);
  const isCoupe = activeCar.bodyStyle === 'coupe';
  const fleetInSeries = BMW_FLEET.filter((c) => c.seriesGroup === seriesTab);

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

  // Keyboard shortcut: hold Space to rev V10 when engine is running
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat && document.activeElement?.tagName !== 'INPUT') {
        if (useConfiguratorStore.getState().engineRunning) {
          e.preventDefault();
          setRevving(true);
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setRevving(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [setRevving]);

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

  return (
    <>
      {/* Top-Left Brand Header + Instant Prev/Next Car Switcher */}
      <header className="studio-header">
        <div className="studio-brand-row">
          <div className="studio-brand">
            <span className="m-stripes" aria-hidden="true">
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
              aria-label="Önceki BMW M aracı"
              title="Önceki araç"
            >
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              className="car-cycle-btn"
              onClick={() => handleCycleCar(1)}
              aria-label="Sonraki BMW M aracı"
              title="Sonraki araç"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
        <div className="studio-spec-line">
          {activeCar.year} · {activeCar.engineLabel} · {activeCar.horsepower} HP · {activePaint.oemName}
        </div>
      </header>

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
        {/* 0. BMW M Garage Car Selector (11 Iconic M Series Models) */}
        <section className="panel-section">
          <div className="section-header">
            <span className="section-title">
              <CarFront size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />
              BMW M Garaj
            </span>
            <span className="section-meta">{activeCar.fullName}</span>
          </div>
          <div className="chip-grid-2" role="tablist" aria-label="BMW M serisi grubu">
            <button
              type="button"
              role="tab"
              aria-selected={seriesTab === '3_4'}
              className={`studio-chip ${seriesTab === '3_4' ? 'active' : ''}`}
              onClick={() => setSeriesTab('3_4')}
            >
              M3 Serisi (6)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={seriesTab === '5'}
              className={`studio-chip ${seriesTab === '5' ? 'active' : ''}`}
              onClick={() => setSeriesTab('5')}
            >
              M5 Serisi (4)
            </button>
          </div>
          <div className="garage-car-grid" role="listbox" aria-label="BMW M araç seçimi">
            {fleetInSeries.map((car) => {
              const selected = car.id === activeCarId;
              return (
                <button
                  key={car.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  className={`garage-car-btn ${selected ? 'active' : ''}`}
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

        {/* 1. Paint Selection (Car-Specific OEM Factory Palette) */}
        <section className="panel-section">
          <div className="section-header">
            <span className="section-title">Boya Rengi</span>
            <span className="section-meta">{activePaint.name}</span>
          </div>
          <div className="paint-grid" role="radiogroup" aria-label="Araç boya rengi">
            {activeCar.paints.map((p) => {
              const isSelected = p.id === paintId;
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
            <div className="rpm-readout">
              <span className="rpm-value">{rpm.toLocaleString('tr-TR')} RPM</span>
              <span className="rpm-max">MAX {activeCar.redlineRpm.toLocaleString('tr-TR')}</span>
            </div>
            <div className="rpm-bar-track" aria-hidden="true">
              <div className="rpm-bar-fill" style={{ width: `${rpmPercent}%` }} />
            </div>

            <div className="engine-btn-row">
              <button
                type="button"
                className={`btn-start ${engineRunning ? 'running' : ''}`}
                onClick={handleEngineToggle}
              >
                <Power size={15} />
                <span>{engineRunning ? 'Stop' : `Start ${activeCar.engineCode}`}</span>
              </button>
              <button
                type="button"
                className={`btn-rev ${revving ? 'revving' : ''}`}
                disabled={!engineRunning}
                onPointerDown={() => setRevving(true)}
                onPointerUp={() => setRevving(false)}
                onPointerLeave={() => setRevving(false)}
                onPointerCancel={() => setRevving(false)}
                title="Basılı tut veya Boşluk (Space) tuşuna bas"
              >
                <Flame size={15} />
                <span>Gaz Ver</span>
              </button>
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

          {!glbName && (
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
              {nightMode ? 'Gece (Açık Otopark)' : 'Gündüz (Açık Otopark)'}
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

      {/* Subtle Interaction Hint */}
      <div className="studio-hint">
        {seatedSeat !== 'none'
          ? 'İçeride etrafa bakmak için sürükle · Gaz için Space'
          : 'Döndürmek için sürükle · Kaput / kapı / bagaj aç · Gaz için Space'}
      </div>
    </>
  );
}
