import { memo, useEffect, useRef } from 'react';
import { livePerfStats, useConfiguratorStore } from '../store/useConfiguratorStore';

const TR_INT = new Intl.NumberFormat('tr-TR');

/**
 * Ultra-lightweight Zero-React-Re-Render F4 Live Bottleneck Diagnostic Monitor.
 * Samples `livePerfStats` directly into DOM textContent refs at 4 Hz (250 ms) while visible
 * (0 overhead when hidden!). Displays: FPS | Frame ms (Avg / Max) | Draw Calls | Triangles | Textures | Geometries.
 */
export const PerfMonitorHud = memo(function PerfMonitorHud() {
  const visible = useConfiguratorStore((s) => s.perfMonitorVisible);

  const fpsRef = useRef<HTMLSpanElement>(null);
  const frameMsRef = useRef<HTMLSpanElement>(null);
  const callsRef = useRef<HTMLSpanElement>(null);
  const trisRef = useRef<HTMLSpanElement>(null);
  const texRef = useRef<HTMLSpanElement>(null);
  const geoRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!visible) return;
    let rafId = 0;
    let lastPaintMs = 0;

    const tick = (nowMs: number) => {
      if (nowMs - lastPaintMs >= 250) {
        lastPaintMs = nowMs;
        const p = livePerfStats;
        if (fpsRef.current) {
          fpsRef.current.textContent = `${Math.round(p.fps)} FPS`;
          fpsRef.current.dataset.warn = p.fps < 52 ? 'true' : 'false';
        }
        if (frameMsRef.current) {
          frameMsRef.current.textContent = `${p.avgFrameMs.toFixed(1)} / ${p.maxFrameMs3s.toFixed(1)} ms`;
          frameMsRef.current.dataset.hitch = p.maxFrameMs3s > 20 ? 'true' : 'false';
        }
        if (callsRef.current) {
          callsRef.current.textContent = `${p.drawCalls}`;
          callsRef.current.dataset.warn = p.drawCalls > 150 ? 'true' : 'false';
        }
        if (trisRef.current) {
          trisRef.current.textContent = TR_INT.format(p.triangles);
        }
        if (texRef.current) {
          texRef.current.textContent = `${p.textures}`;
        }
        if (geoRef.current) {
          geoRef.current.textContent = `${p.geometries}`;
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [visible]);

  if (!visible) return null;

  return (
    <aside className="perf-monitor-hud" aria-label="F4 Canlı Darboğaz Teşhis Monitörü">
      <header className="perf-monitor-head">
        <span>F4 PERF TEŞHİS</span>
        <kbd>F4</kbd>
      </header>
      <div className="perf-monitor-grid">
        <div className="perf-row">
          <span className="perf-k">FPS</span>
          <span className="perf-v" ref={fpsRef}>60 FPS</span>
        </div>
        <div className="perf-row">
          <span className="perf-k">FRAME (AVG/MAX)</span>
          <span className="perf-v perf-max-ms" ref={frameMsRef}>16.6 / 16.6 ms</span>
        </div>
        <div className="perf-row">
          <span className="perf-k">DRAW CALLS</span>
          <span className="perf-v" ref={callsRef}>0</span>
        </div>
        <div className="perf-row">
          <span className="perf-k">TRIANGLES</span>
          <span className="perf-v" ref={trisRef}>0</span>
        </div>
        <div className="perf-row">
          <span className="perf-k">TEXTURES</span>
          <span className="perf-v" ref={texRef}>0</span>
        </div>
        <div className="perf-row">
          <span className="perf-k">GEOMETRIES</span>
          <span className="perf-v" ref={geoRef}>0</span>
        </div>
      </div>
    </aside>
  );
});
