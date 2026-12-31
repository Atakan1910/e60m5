import { useEffect, useState, type DragEvent } from 'react';
import { useGLTF } from '@react-three/drei';
import { StudioScene } from './scene/StudioScene';
import { StudioOverlay } from './components/StudioOverlay';
import { WebGLErrorBoundary } from './components/WebGLErrorBoundary';
import { BMW_FLEET, getCarById } from './config/bmwFleet';
import { useConfiguratorStore } from './store/useConfiguratorStore';
import { v10Audio } from './audio/v10EngineAudio';
import { requestGlbPreload } from './scene/carResourceCache';
import './styles/tokens.css';
import './styles/studio.css';

export function App() {
  const [draggingFile, setDraggingFile] = useState(false);
  const activeCarId = useConfiguratorStore((s) => s.activeCarId);
  const activeCar = getCarById(activeCarId);

  // Silently unlock & pre-warm AudioContext + pooled audio buffers on the very first user gesture
  useEffect(() => {
    let done = false;
    const unlockOnce = () => {
      if (done) return;
      done = true;
      v10Audio.warmUp();
      window.removeEventListener('pointerdown', unlockOnce, true);
      window.removeEventListener('keydown', unlockOnce, true);
    };
    window.addEventListener('pointerdown', unlockOnce, { capture: true, passive: true });
    window.addEventListener('keydown', unlockOnce, { capture: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockOnce, true);
      window.removeEventListener('keydown', unlockOnce, true);
    };
  }, []);

  // Sync audio synthesizer profile immediately & gently preload the next neighbor car during idle time
  useEffect(() => {
    const car = getCarById(activeCarId);
    v10Audio.setEngineProfile(car.engineLayout, car.redlineRpm, car.id);

    // Idle lookahead preload of the next car in the same series so Next/Prev & rapid browsing feel instant
    const seriesCars = BMW_FLEET.filter((c) => c.seriesGroup === car.seriesGroup);
    const sIdx = seriesCars.findIndex((c) => c.id === car.id);
    const nextCar = seriesCars.length > 1 ? seriesCars[(sIdx + 1) % seriesCars.length] : null;
    if (!nextCar?.modelCandidates[0]?.url) return;

    const timer = window.setTimeout(() => {
      requestGlbPreload(nextCar.modelCandidates[0].url, (u) => useGLTF.preload(u));
    }, 900);
    return () => window.clearTimeout(timer);
  }, [activeCarId]);

  const handleDragOver = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    if (!draggingFile) setDraggingFile(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLElement>) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setDraggingFile(false);
  };

  const handleDrop = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    setDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;

    if (/\.(glb|gltf)$/i.test(file.name)) {
      const prevUrl = useConfiguratorStore.getState().glbUrl;
      if (prevUrl && prevUrl.startsWith('blob:')) {
        URL.revokeObjectURL(prevUrl);
      }
      useConfiguratorStore.getState().setGlbModel(URL.createObjectURL(file), file.name);
      return;
    }

    if (/\.(mp3|wav|ogg)$/i.test(file.name)) {
      void v10Audio
        .loadCustomAudioFile(file)
        .then(() => {
          useConfiguratorStore.getState().setCustomAudioName(file.name);
          useConfiguratorStore.getState().setGlbError(null);
        })
        .catch(() => {
          useConfiguratorStore
            .getState()
            .setGlbError('Ses dosyası okunamadı. MP3 veya WAV dosyası deneyin.');
        });
      return;
    }

    useConfiguratorStore
      .getState()
      .setGlbError('Desteklenen formatlar: 3D model için .glb/.gltf, V10 sesi için .mp3/.wav');
  };

  return (
    <main
      className="studio-root"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div className="studio-canvas-wrap">
        <WebGLErrorBoundary>
          <StudioScene />
        </WebGLErrorBoundary>
      </div>
      <StudioOverlay />
      {draggingFile && (
        <div className="drop-overlay" aria-live="polite">
          <div className="drop-overlay-card">
            <strong>
              Gerçek {activeCar.fullName} (.glb) veya {activeCar.engineLabel} Sesi (.mp3 / .wav) Bırakın
            </strong>
            <span>Otomatik ölçeklenir, boya, farlar ve açılır parçalar anında bağlanır.</span>
          </div>
        </div>
      )}
    </main>
  );
}

export default App;
