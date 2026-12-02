import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  DoorOpen,
  Flame,
  Gauge,
  Moon,
  Power,
  RotateCw,
  SlidersHorizontal,
  Sun,
  TriangleAlert,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import {
  ANGEL_EYE_PRESETS,
  CAMERA_PRESETS,
  PAINT_OPTIONS,
  WHEEL_OPTIONS,
  getPaintById,
} from '../config/e60Config';
import { areAnyDoorsOpen, useConfiguratorStore } from '../store/useConfiguratorStore';
import { v10Audio } from '../audio/v10EngineAudio';

export function StudioOverlay() {
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false);

  const paintId = useConfiguratorStore((s) => s.paintId);
  const wheelId = useConfiguratorStore((s) => s.wheelId);
  const nightMode = useConfiguratorStore((s) => s.nightMode);
  const angelEyesOn = useConfiguratorStore((s) => s.angelEyesOn);
  const angelEyesColor = useConfiguratorStore((s) => s.angelEyesColor);
  const headlightsOn = useConfiguratorStore((s) => s.headlightsOn);
  const signalMode = useConfiguratorStore((s) => s.signalMode);
  const hoodOpen = useConfiguratorStore((s) => s.hoodOpen);
  const trunkOpen = useConfiguratorStore((s) => s.trunkOpen);
  const doors = useConfiguratorStore((s) => s.doors);
  const cameraView = useConfiguratorStore((s) => s.cameraView);
  const showroomTour = useConfiguratorStore((s) => s.showroomTour);
  const engineRunning = useConfiguratorStore((s) => s.engineRunning);
  const revving = useConfiguratorStore((s) => s.revving);
  const rpm = useConfiguratorStore((s) => s.rpm);
  const volume = useConfiguratorStore((s) => s.volume);
  const customAudioName = useConfiguratorStore((s) => s.customAudioName);
  const glbName = useConfiguratorStore((s) => s.glbName);
  const glbReport = useConfiguratorStore((s) => s.glbReport);
  const glbError = useConfiguratorStore((s) => s.glbError);

  const setPaintId = useConfiguratorStore((s) => s.setPaintId);
  const setWheelId = useConfiguratorStore((s) => s.setWheelId);
  const toggleNightMode = useConfiguratorStore((s) => s.toggleNightMode);
  const setAngelEyesOn = useConfiguratorStore((s) => s.setAngelEyesOn);
  const setAngelEyesColor = useConfiguratorStore((s) => s.setAngelEyesColor);
  const toggleHeadlights = useConfiguratorStore((s) => s.toggleHeadlights);
  const setSignalMode = useConfiguratorStore((s) => s.setSignalMode);
  const toggleHood = useConfiguratorStore((s) => s.toggleHood);
  const toggleTrunk = useConfiguratorStore((s) => s.toggleTrunk);
  const toggleDoor = useConfiguratorStore((s) => s.toggleDoor);
  const toggleAllDoors = useConfiguratorStore((s) => s.toggleAllDoors);
  const setCameraView = useConfiguratorStore((s) => s.setCameraView);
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

  const activePaint = getPaintById(paintId);
  const anyDoorOpen = areAnyDoorsOpen(doors);
  const rpmPercent = Math.min(100, (rpm / 8250) * 100);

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
      {/* Top-Left Brand Header */}
      <header className="studio-header">
        <div className="studio-brand">
          <span className="m-stripes" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
          <span>E60 M5</span>
          <span className="studio-brand-divider">/</span>
          <span className="studio-brand-sub">STUDIO</span>
        </div>
        <div className="studio-spec-line">
          S85 5.0L V10 · 507 HP · {activePaint.oemName}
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
        aria-label="E60 M5 Konfigürasyon Paneli"
      >
        {/* 1. Paint Selection (Bordo, Lacivert, Beyaz, Siyah) */}
        <section className="panel-section">
          <div className="section-header">
            <span className="section-title">Boya Rengi</span>
            <span className="section-meta">{activePaint.name}</span>
          </div>
          <div className="paint-grid" role="radiogroup" aria-label="Araç boya rengi">
            {PAINT_OPTIONS.map((p) => {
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
              {angelEyesColor.toUpperCase()}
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
              Sol Ön Kapı
            </button>
            <button
              type="button"
              className={`studio-chip ${doors.frontRight ? 'active' : ''}`}
              onClick={() => toggleDoor('frontRight')}
            >
              Sağ Ön Kapı
            </button>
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
          </div>
        </section>

        {/* 5. Wheels */}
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

        {/* 6. S85 V10 Sound Synthesizer */}
        <section className="panel-section">
          <div className="section-header">
            <span className="section-title">S85 V10 Motor Sesi</span>
            <span className="section-meta">
              <Gauge size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
              {engineRunning ? 'Çalışıyor' : 'Kapalı'}
            </span>
          </div>

          <div className="engine-card">
            <div className="rpm-readout">
              <span className="rpm-value">{rpm.toLocaleString('tr-TR')} RPM</span>
              <span className="rpm-max">MAX 8.250</span>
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
                <span>{engineRunning ? 'Stop' : 'Start V10'}</span>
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

        {/* 7. Real E60 GLB Model & Real V10 Audio Loader */}
        <section className="panel-section">
          <div className="section-header">
            <span className="section-title">Gerçek E60 Model &amp; Ses</span>
            <span className="section-meta">{glbName ? 'GLB Aktif' : 'Prosedürel'}</span>
          </div>

          <div className="chip-grid-2">
            <label className="studio-chip" style={{ cursor: 'pointer' }}>
              <Upload size={13} />
              <span>E60 .GLB Yükle</span>
              <input
                type="file"
                accept=".glb,.gltf"
                style={{ display: 'none' }}
                onChange={(e) => handleGlbFile(e.target.files?.[0])}
              />
            </label>
            <label className="studio-chip" style={{ cursor: 'pointer' }}>
              <Volume2 size={13} />
              <span>V10 .MP3 Yükle</span>
              <input
                type="file"
                accept=".mp3,.wav,.ogg,audio/*"
                style={{ display: 'none' }}
                onChange={(e) => void handleAudioFile(e.target.files?.[0])}
              />
            </label>
          </div>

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

        {/* 8. Environment Mode */}
        <section className="panel-section">
          <div className="toggle-row">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
              {nightMode ? <Moon size={15} /> : <Sun size={15} />}
              {nightMode ? 'Gece Garajı' : 'Gündüz Stüdyo'}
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
        </section>
      </aside>

      {/* Bottom Camera Presets & Showroom Tour Bar */}
      <nav className="studio-bottom-bar" aria-label="Kamera açıları ve showroom turu">
        {CAMERA_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className={`bottom-pill-btn ${cameraView === preset.id && !showroomTour ? 'active' : ''}`}
            onClick={() => setCameraView(preset.id)}
          >
            {preset.label}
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
        Döndürmek için sürükle · Kaput / kapı / bagaja tıkla · Gaz için Space
      </div>
    </>
  );
}
