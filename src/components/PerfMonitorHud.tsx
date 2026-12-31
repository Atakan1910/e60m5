import { memo, useEffect, useRef } from 'react';
import { livePerfStats, useConfiguratorStore } from '../store/useConfiguratorStore';

/**
 * Ultra-lightweight Zero-React-Re-Render F4 Frame-Time / Hitch Diagnostic Monitor.
 * Samples `livePerfStats` directly into DOM textContent refs at ~10 Hz while visible
 * (0 overhead when hidden!). Highlights `maxFrameMs3s > 20 ms` in red to expose hitches immediately.
 */
export const PerfMonitorHud = memo(function PerfMonitorHud() {
  const visible = useConfiguratorStore((s) => s.perfMonitorVisible);

  const fpsRef = useRef<HTMLSpanElement>(null);
  const maxMsRef = useRef<HTMLSpanElement>(null);
  const callsRef = useRef<HTMLSpanElement>(null);
  const programsRef = useRef<HTMLSpanElement>(null);
  const memRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!visible) return;
    let rafId = 0;
    let lastPaintMs = 0;

    const tick = (nowMs: number) => {
      if (nowMs - lastPaintMs >= 100) {
        lastPaintMs = nowMs;
        const p = livePerfStats;
        if (fpsRef.current) {
          fpsRef.current.textContent = `${Math.round(p.fps)} FPS (${p.frameMs.toFixed(1)} ms)`;
          fpsRef.current.dataset.warn = p.fps < 52 ? 'true' : 'false';
        }
        if (maxMsRef.current) {
          maxMsRef.current.textContent = `${p.maxFrameMs3s.toFixed(1)} ms`;
          maxMsRef.current.dataset.hitch = p.maxFrameMs3s > 20 ? 'true' : 'false';
        }
        if (callsRef.current) {
          callsRef.current.textContent = `${p.drawCalls}`;
        }
        if (programsRef.current) {
          programsRef.current.textContent = `${p.programs}`;
        }
        if (memRef.current) {
          memRef.current.textContent = `${p.geometries}G · ${p.textures}T`;
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [visible]);

  if (!visible) return null;

  return (
    <aside className="perf-monitor-hud" aria-label="F4 Kare Süresi ve Takılma Monitörü">
      <header className="perf-monitor-head">
        <span>ZERO-HITCH PERF</span>
        <kbd>F4</kbd>
      </header>
      <div className="perf-monitor-grid">
        <div className="perf-row">
          <span className="perf-k">FPS</span>
          <span className="perf-v" ref={fpsRef}>60 FPS (16.6 ms)</span>
        </div>
        <div className="perf-row">
          <span className="perf-k">MAX FRAME</span>
          <span className="perf-v perf-max-ms" ref={maxMsRef}>16.6 ms</span>
        </div>
        <div className="perf-row">
          <span className="perf-k">DRAW CALLS</span>
          <span className="perf-v" ref={callsRef}>0</span>
        </div>
        <div className="perf-row">
          <span className="perf-k">SHADERS</span>
          <span className="perf-v" ref={programsRef}>0</span>
        </div>
        <div className="perf-row">
          <span className="perf-k">GEO / TEX</span>
          <span className="perf-v" ref={memRef}>0G · 0T</span>
        </div>
      </div>
    </aside>
  );
});
