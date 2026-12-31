import { memo, useEffect, useRef } from 'react';
import { liveDriveMotion, useConfiguratorStore } from '../store/useConfiguratorStore';

function formatSec(val: number | null): string {
  return val !== null && Number.isFinite(val) ? `${val.toFixed(2)}s` : '--.--s';
}

/**
 * Zero-React-Re-Render Dragy Performance Meter HUD for Top Speed / Drag Strip:
 * Directly mutates DOM text nodes via requestAnimationFrame from `liveDriveMotion` at 60 FPS!
 * Displays live 0–100 km/h, 100–200 km/h, 0–400 m (Drag) + Trap Speed, Vmax, and per-car Personal Best (PB).
 */
export const DragyHud = memo(function DragyHud() {
  const drivingMode = useConfiguratorStore((s) => s.drivingMode);
  const photoMode = useConfiguratorStore((s) => s.photoMode);

  const badgeRef = useRef<HTMLSpanElement>(null);
  const t0100Ref = useRef<HTMLSpanElement>(null);
  const pb0100Ref = useRef<HTMLSpanElement>(null);
  const t100200Ref = useRef<HTMLSpanElement>(null);
  const pb100200Ref = useRef<HTMLSpanElement>(null);
  const t400Ref = useRef<HTMLSpanElement>(null);
  const trap400Ref = useRef<HTMLSpanElement>(null);
  const pb400Ref = useRef<HTMLSpanElement>(null);
  const vmaxRef = useRef<HTMLSpanElement>(null);
  const pbVmaxRef = useRef<HTMLSpanElement>(null);
  const distRef = useRef<HTMLSpanElement>(null);

  const visible = drivingMode === 'topspeed' && !photoMode;

  useEffect(() => {
    if (!visible) return;
    let rafId = 0;

    const tick = () => {
      const d = liveDriveMotion.dragy;
      const b = liveDriveMotion.dragyBest;

      if (badgeRef.current) {
        if (d.phase === 'running') {
          badgeRef.current.textContent = `ÖLÇÜLÜYOR · ${d.elapsedSec.toFixed(1)}s`;
          badgeRef.current.className = 'dragy-phase-badge running';
        } else {
          badgeRef.current.textContent = 'KALKIŞA HAZIR (0 KM/H)';
          badgeRef.current.className = 'dragy-phase-badge armed';
        }
      }

      if (t0100Ref.current) t0100Ref.current.textContent = formatSec(d.zeroTo100Sec);
      if (pb0100Ref.current) {
        pb0100Ref.current.textContent = b.zeroTo100Sec !== null ? `PB ${b.zeroTo100Sec.toFixed(2)}s` : 'PB --';
      }

      if (t100200Ref.current) t100200Ref.current.textContent = formatSec(d.hundredTo200Sec);
      if (pb100200Ref.current) {
        pb100200Ref.current.textContent =
          b.hundredTo200Sec !== null ? `PB ${b.hundredTo200Sec.toFixed(2)}s` : 'PB --';
      }

      if (t400Ref.current) t400Ref.current.textContent = formatSec(d.quarterMileSec);
      if (trap400Ref.current) {
        trap400Ref.current.textContent =
          d.quarterMileTrapKmh !== null ? `@ ${Math.round(d.quarterMileTrapKmh)} km/h` : '';
      }
      if (pb400Ref.current) {
        pb400Ref.current.textContent =
          b.quarterMileSec !== null
            ? `PB ${b.quarterMileSec.toFixed(2)}s`
            : 'PB --';
      }

      if (vmaxRef.current) {
        vmaxRef.current.textContent = `${Math.round(d.vmaxKmh)} km/h`;
      }
      if (pbVmaxRef.current) {
        pbVmaxRef.current.textContent = b.vmaxKmh > 0 ? `PB ${Math.round(b.vmaxKmh)}` : 'PB --';
      }

      if (distRef.current) {
        const km = d.distanceM / 1000;
        distRef.current.textContent = d.distanceM >= 1000 ? `${km.toFixed(2)} km` : `${Math.round(d.distanceM)} m`;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [visible]);

  if (!visible) return null;

  return (
    <section className="dragy-hud-card" aria-label="Dragy Hız ve Drag Performans Ölçer">
      <header className="dragy-hud-header">
        <span className="dragy-brand">DRAGY · GPS</span>
        <span ref={badgeRef} className="dragy-phase-badge armed">
          KALKIŞA HAZIR (0 KM/H)
        </span>
      </header>

      <div className="dragy-rows">
        <div className="dragy-row">
          <span className="dragy-label">0–100 km/h</span>
          <span className="dragy-val" ref={t0100Ref}>--.--s</span>
          <span className="dragy-pb" ref={pb0100Ref}>PB --</span>
        </div>
        <div className="dragy-row">
          <span className="dragy-label">100–200 km/h</span>
          <span className="dragy-val" ref={t100200Ref}>--.--s</span>
          <span className="dragy-pb" ref={pb100200Ref}>PB --</span>
        </div>
        <div className="dragy-row">
          <span className="dragy-label">0–400 m</span>
          <span className="dragy-val-group">
            <span className="dragy-val" ref={t400Ref}>--.--s</span>
            <span className="dragy-trap" ref={trap400Ref} />
          </span>
          <span className="dragy-pb" ref={pb400Ref}>PB --</span>
        </div>
        <div className="dragy-row highlight">
          <span className="dragy-label">VMAX</span>
          <span className="dragy-val vmax" ref={vmaxRef}>0 km/h</span>
          <span className="dragy-pb" ref={pbVmaxRef}>PB --</span>
        </div>
      </div>

      <footer className="dragy-footer">
        <span>KOŞU MESAFESİ</span>
        <span ref={distRef}>0 m</span>
      </footer>
    </section>
  );
});
