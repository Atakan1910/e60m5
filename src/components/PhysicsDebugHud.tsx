import { memo, useEffect, useRef } from 'react';
import { liveDriveMotion, useConfiguratorStore } from '../store/useConfiguratorStore';

const RAD_TO_DEG = 180 / Math.PI;

/**
 * Zero-re-render F3 Physics Verification Debug HUD.
 * Reads live rigid-body 120 Hz vehicle physics directly from mutable `liveDriveMotion`
 * inside requestAnimationFrame -> zero React reconciliation overhead at 60 FPS!
 */
export const PhysicsDebugHud = memo(function PhysicsDebugHud() {
  const visible = useConfiguratorStore((s) => s.physicsDebugVisible);

  const posRef = useRef<HTMLSpanElement>(null);
  const roadRef = useRef<HTMLSpanElement>(null);
  const velRef = useRef<HTMLSpanElement>(null);
  const yawRef = useRef<HTMLSpanElement>(null);
  const steerRef = useRef<HTMLSpanElement>(null);
  const slipRef = useRef<HTMLSpanElement>(null);
  const loadRef = useRef<HTMLSpanElement>(null);
  const powerRef = useRef<HTMLSpanElement>(null);
  const flagsRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!visible) return;
    let rafId = 0;

    const tick = () => {
      const m = liveDriveMotion;
      if (posRef.current) {
        posRef.current.textContent = `${m.x.toFixed(1)}, ${m.y.toFixed(1)}, ${m.z.toFixed(1)} m`;
      }
      if (roadRef.current) {
        roadRef.current.textContent = `S ${m.routeProgressMeters.toFixed(1)} m · lat ${m.laneX >= 0 ? '+' : ''}${m.laneX.toFixed(2)} m`;
      }
      if (velRef.current) {
        velRef.current.textContent = `vLong ${m.vLong.toFixed(2)} · vLat ${m.vLat >= 0 ? '+' : ''}${m.vLat.toFixed(2)} m/s`;
      }
      if (yawRef.current) {
        const hDeg = m.heading * RAD_TO_DEG;
        yawRef.current.textContent = `hdg ${hDeg.toFixed(1)}° · ω ${m.yawRate >= 0 ? '+' : ''}${m.yawRate.toFixed(2)} r/s`;
      }
      if (steerRef.current) {
        const stDeg = m.frontWheelSteerRad * RAD_TO_DEG;
        const csDeg = m.counterSteerBias * RAD_TO_DEG;
        const dirTag = stDeg < -0.2 ? 'R' : stDeg > 0.2 ? 'L' : 'C';
        steerRef.current.textContent = `${stDeg >= 0 ? '+' : ''}${stDeg.toFixed(1)}° (${dirTag}) · CS ${csDeg >= 0 ? '+' : ''}${csDeg.toFixed(1)}°`;
      }
      if (slipRef.current) {
        const aF = m.alphaFront * RAD_TO_DEG;
        const aR = m.alphaRear * RAD_TO_DEG;
        slipRef.current.textContent = `αF ${aF >= 0 ? '+' : ''}${aF.toFixed(1)}° · αR ${aR >= 0 ? '+' : ''}${aR.toFixed(1)}°`;
      }
      if (loadRef.current) {
        const tot = Math.max(1, m.fzFront + m.fzRear);
        const fPct = Math.round((m.fzFront / tot) * 100);
        const rPct = 100 - fPct;
        loadRef.current.textContent = `F ${Math.round(m.fzFront)}N (${fPct}%) / R ${Math.round(m.fzRear)}N (${rPct}%)`;
      }
      if (powerRef.current) {
        const gLabel = m.gearLive < 0 ? 'R' : m.gearLive === 0 ? 'N' : `G${m.gearLive}`;
        powerRef.current.textContent = `${gLabel} · ${Math.round(m.rpmLive)} RPM · ${Math.round(m.speedKmh)} km/h`;
      }
      if (flagsRef.current) {
        const st = useConfiguratorStore.getState();
        const modeTag = st.steeringMode === 'drift' ? 'DRIFT' : 'NORMAL';
        const absTag = m.absActive ? 'ABS*' : st.absEnabled ? 'ABS' : 'abs-off';
        const tcsTag = st.tcsEnabled ? 'TCS' : 'tcs-off';
        const hbTag = m.rearWheelsLocked ? 'HB-LOCK' : 'HB-off';
        flagsRef.current.textContent = `${modeTag} · ${m.surfaceType.toUpperCase()} · ${absTag} · ${tcsTag} · ${hbTag}`;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [visible]);

  if (!visible) return null;

  return (
    <aside className="physics-debug-hud" aria-label="120 Hz Fizik Doğrulama Paneli">
      <header className="physics-debug-header">
        <span>RIGID-BODY 120 Hz</span>
        <kbd>F3</kbd>
      </header>
      <div className="physics-debug-grid">
        <div className="physics-debug-row">
          <span className="pdebug-k">POS</span>
          <span className="pdebug-v" ref={posRef}>0.0, 0.0, 0.0 m</span>
        </div>
        <div className="physics-debug-row">
          <span className="pdebug-k">PROJ</span>
          <span className="pdebug-v" ref={roadRef}>S 0.0 m · lat 0.00 m</span>
        </div>
        <div className="physics-debug-row">
          <span className="pdebug-k">VEL</span>
          <span className="pdebug-v" ref={velRef}>vLong 0.00 · vLat 0.00 m/s</span>
        </div>
        <div className="physics-debug-row">
          <span className="pdebug-k">YAW</span>
          <span className="pdebug-v" ref={yawRef}>hdg 0.0° · ω 0.00 r/s</span>
        </div>
        <div className="physics-debug-row">
          <span className="pdebug-k">STEER</span>
          <span className="pdebug-v" ref={steerRef}>0.0° (C)</span>
        </div>
        <div className="physics-debug-row">
          <span className="pdebug-k">SLIP</span>
          <span className="pdebug-v" ref={slipRef}>αF 0.0° · αR 0.0°</span>
        </div>
        <div className="physics-debug-row">
          <span className="pdebug-k">LOAD</span>
          <span className="pdebug-v" ref={loadRef}>F 0N / R 0N</span>
        </div>
        <div className="physics-debug-row">
          <span className="pdebug-k">DRIVE</span>
          <span className="pdebug-v" ref={powerRef}>N · 850 RPM · 0 km/h</span>
        </div>
        <div className="physics-debug-row">
          <span className="pdebug-k">STATE</span>
          <span className="pdebug-v" ref={flagsRef}>ASPHALT · ABS · TCS</span>
        </div>
      </div>
    </aside>
  );
});
