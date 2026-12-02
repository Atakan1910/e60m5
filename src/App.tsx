import { useEffect, useState, type DragEvent } from 'react';
import { StudioScene } from './scene/StudioScene';
import { StudioOverlay } from './components/StudioOverlay';
import { WebGLErrorBoundary } from './components/WebGLErrorBoundary';
import { useConfiguratorStore } from './store/useConfiguratorStore';
import { v10Audio } from './audio/v10EngineAudio';
import './styles/tokens.css';
import './styles/studio.css';

export function App() {
  const [draggingFile, setDraggingFile] = useState(false);

  // Auto-load real E60 GLB from public/models/ (supports 2009_bmw_m5_e60.glb or e60.glb)
  useEffect(() => {
    let active = true;
    const candidates = [
      { url: './models/2009_bmw_m5_e60.glb', name: '2009_bmw_m5_e60.glb' },
      { url: './models/e60.glb', name: 'e60.glb' },
    ];
    const checkLocalModel = async () => {
      for (const item of candidates) {
        try {
          const res = await fetch(item.url, { method: 'HEAD' });
          const contentType = res.headers.get('content-type') ?? '';
          if (active && res.ok && !contentType.includes('text/html')) {
            useConfiguratorStore.getState().setGlbModel(item.url, item.name);
            return;
          }
        } catch {
          // Try next candidate
        }
      }
    };
    void checkLocalModel();
    return () => {
      active = false;
    };
  }, []);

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
            <strong>Gerçek BMW E60 M5 (.glb) veya V10 Sesi (.mp3 / .wav) Bırakın</strong>
            <span>Otomatik ölçeklenir, boya ve farlar anında bağlanır.</span>
          </div>
        </div>
      )}
    </main>
  );
}

export default App;
