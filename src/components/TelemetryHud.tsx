import { memo, useEffect, useRef } from 'react';
import { Activity } from 'lucide-react';
import {
  isRoadDrivingMode,
  liveDriveMotion,
  useConfiguratorStore,
} from '../store/useConfiguratorStore';
import {
  MOUNTAIN_FINISH_S,
  activeMountainRoute,
} from '../scene/components/mountainRouteMath';
import {
  formatDeltaSeconds,
  formatStageTime,
} from '../scene/components/gameModeMath';

const TR_INT = new Intl.NumberFormat('tr-TR');
const G_METER_RING_FRACS = [0.33, 0.66, 1.0] as const;

/**
 * Isolated Zero-React-Re-Render Driving Telemetry & Race HUD.
 * Runs a single lightweight requestAnimationFrame loop that writes directly to DOM refs
 * and a Retina <canvas> G-Meter — ZERO setState calls at 60 FPS!
 */
export const TelemetryHud = memo(function TelemetryHud() {
  const drivingMode = useConfiguratorStore((s) => s.drivingMode);
  const gameMode = useConfiguratorStore((s) => s.gameMode);
  const photoMode = useConfiguratorStore((s) => s.photoMode);
  const crashed = useConfiguratorStore((s) => s.crashed);
  const mountainFinished = useConfiguratorStore((s) => s.mountainFinished);
  const telemetryVisible = useConfiguratorStore((s) => s.telemetryVisible);

  // Direct DOM refs for zero-re-render 60 FPS updates
  const countdownBoxRef = useRef<HTMLDivElement>(null);
  const countdownNumRef = useRef<HTMLSpanElement>(null);
  const goFlashUntilRef = useRef(0);
  const prevCountdownRef = useRef(0);

  // Mountain Navigation & Rally Curve Alert refs
  const progressFillRef = useRef<HTMLSpanElement>(null);
  const distRemainRef = useRef<HTMLSpanElement>(null);
  const timerValRef = useRef<HTMLSpanElement>(null);
  const deltaBadgeRef = useRef<HTMLSpanElement>(null);
  const sector0Ref = useRef<HTMLSpanElement>(null);
  const sector1Ref = useRef<HTMLSpanElement>(null);
  const sector2Ref = useRef<HTMLSpanElement>(null);
  const rallyBoxRef = useRef<HTMLDivElement>(null);
  const rallyArrowRef = useRef<HTMLSpanElement>(null);
  const rallyLabelRef = useRef<HTMLSpanElement>(null);
  const rallyDistRef = useRef<HTMLSpanElement>(null);

  // Live Drift Score & Combo refs
  const driftWrapRef = useRef<HTMLDivElement>(null);
  const driftTotalRef = useRef<HTMLSpanElement>(null);
  const driftChainRef = useRef<HTMLSpanElement>(null);
  const driftComboRef = useRef<HTMLSpanElement>(null);
  const driftAngleRef = useRef<HTMLSpanElement>(null);
  const driftBrokenRef = useRef<HTMLDivElement>(null);

  // Toggleable Telemetry Panel (T key) refs
  const gCanvasRef = useRef<HTMLCanvasElement>(null);
  const peakLatRef = useRef<HTMLSpanElement>(null);
  const peakLongRef = useRef<HTMLSpanElement>(null);
  const throttleBarRef = useRef<HTMLSpanElement>(null);
  const throttleValRef = useRef<HTMLSpanElement>(null);
  const brakeBarRef = useRef<HTMLSpanElement>(null);
  const brakeValRef = useRef<HTMLSpanElement>(null);
  const steerDotRef = useRef<HTMLSpanElement>(null);
  const steerValRef = useRef<HTMLSpanElement>(null);
  const slipBarRef = useRef<HTMLSpanElement>(null);
  const slipValRef = useRef<HTMLSpanElement>(null);
  const gripFrontRef = useRef<HTMLSpanElement>(null);
  const gripRearRef = useRef<HTMLSpanElement>(null);
  const gripLabelRef = useRef<HTMLSpanElement>(null);
  const teleGhostDeltaRef = useRef<HTMLSpanElement>(null);
  const teleGhostSpeedRef = useRef<HTMLSpanElement>(null);
  const teleSector0Ref = useRef<HTMLSpanElement>(null);
  const teleSector1Ref = useRef<HTMLSpanElement>(null);
  const teleSector2Ref = useRef<HTMLSpanElement>(null);

  const isRoad = isRoadDrivingMode(drivingMode);
  const isMountain = drivingMode === 'mountain';
  const showHud = isRoad && !photoMode && !crashed && !(isMountain && mountainFinished !== null);

  useEffect(() => {
    if (!showHud) return;

    let rafId = 0;
    let lastCurveLookMs = 0;
    let cachedAlertDir: -1 | 0 | 1 = 0;
    let cachedAlertSev: 0 | 1 | 2 | 3 = 0;
    let cachedAlertChicane = false;

    const tick = (nowMs: number) => {
      const st = useConfiguratorStore.getState();

      // 1. Time Attack 3-2-1-BAŞLA Countdown Overlay
      const cd = liveDriveMotion.countdownSec;
      if (prevCountdownRef.current > 0 && cd === 0) {
        goFlashUntilRef.current = nowMs + 750;
      }
      prevCountdownRef.current = cd;

      if (countdownBoxRef.current && countdownNumRef.current) {
        if (cd > 0) {
          countdownBoxRef.current.style.display = 'flex';
          const n = Math.ceil(cd);
          countdownNumRef.current.textContent = String(n);
          countdownBoxRef.current.dataset.state = n === 1 ? 'ready' : 'wait';
        } else if (nowMs < goFlashUntilRef.current) {
          countdownBoxRef.current.style.display = 'flex';
          countdownNumRef.current.textContent = 'BAŞLA!';
          countdownBoxRef.current.dataset.state = 'go';
        } else {
          countdownBoxRef.current.style.display = 'none';
        }
      }

      // 2. Mountain Navigation Strip + Rally Upcoming Sharp Curve Warning (100-150m lookahead)
      if (isMountain) {
        const progM = Math.max(0, Math.min(MOUNTAIN_FINISH_S, liveDriveMotion.routeProgressMeters));
        const pct = (progM / MOUNTAIN_FINISH_S) * 100;
        const remainM =
          st.mountainRouteDirection === 1 ? Math.max(0, MOUNTAIN_FINISH_S - progM) : progM;

        if (progressFillRef.current) {
          progressFillRef.current.style.transform = `scaleX(${(pct / 100).toFixed(4)})`;
        }
        if (distRemainRef.current) {
          distRemainRef.current.textContent =
            remainM >= 1000 ? `${(remainM / 1000).toFixed(2)} km` : `${Math.round(remainM)} m`;
        }
        if (timerValRef.current) {
          timerValRef.current.textContent = formatStageTime(liveDriveMotion.raceElapsedSec);
        }
        if (deltaBadgeRef.current) {
          if (liveDriveMotion.ghostDeltaValid && st.gameMode === 'time_attack') {
            deltaBadgeRef.current.style.display = 'inline-flex';
            deltaBadgeRef.current.textContent = formatDeltaSeconds(liveDriveMotion.ghostDeltaSec);
            deltaBadgeRef.current.dataset.ahead =
              liveDriveMotion.ghostDeltaSec <= 0 ? 'true' : 'false';
          } else {
            deltaBadgeRef.current.style.display = 'none';
          }
        }
        if (sector0Ref.current) {
          sector0Ref.current.textContent =
            liveDriveMotion.sectorSplits[0] !== null
              ? `S1 ${formatStageTime(liveDriveMotion.sectorSplits[0])}`
              : 'S1 --:--';
        }
        if (sector1Ref.current) {
          sector1Ref.current.textContent =
            liveDriveMotion.sectorSplits[1] !== null
              ? `S2 ${formatStageTime(liveDriveMotion.sectorSplits[1])}`
              : 'S2 --:--';
        }
        if (sector2Ref.current) {
          sector2Ref.current.textContent =
            liveDriveMotion.sectorSplits[2] !== null
              ? `S3 ${formatStageTime(liveDriveMotion.sectorSplits[2])}`
              : 'S3 --:--';
        }

        // Poll upcoming curve 100-150m ahead at ~10 Hz
        if (nowMs - lastCurveLookMs > 100) {
          lastCurveLookMs = nowMs;
          const look = activeMountainRoute.getUpcomingCurveAlert(
            progM + 45 * st.mountainRouteDirection,
            st.mountainRouteDirection,
          );
          cachedAlertDir = look.direction;
          cachedAlertSev = look.severity;
          cachedAlertChicane = look.isChicane;
        }

        if (rallyBoxRef.current && rallyArrowRef.current && rallyLabelRef.current && rallyDistRef.current) {
          const sev = Math.max(liveDriveMotion.upcomingCurveSeverity, cachedAlertSev) as 0 | 1 | 2 | 3;
          const dir = liveDriveMotion.upcomingCurveSeverity >= cachedAlertSev
            ? liveDriveMotion.upcomingCurveDir
            : cachedAlertDir;
          const isChicane = liveDriveMotion.upcomingCurveChicane || cachedAlertChicane;

          if (sev >= 1 && (dir !== 0 || isChicane)) {
            rallyBoxRef.current.style.display = 'flex';
            rallyBoxRef.current.dataset.sev = String(sev);
            rallyArrowRef.current.textContent = isChicane ? '⇄' : dir > 0 ? '↰' : '↱';
            rallyLabelRef.current.textContent = isChicane
              ? 'S-VİRAJ'
              : dir > 0
                ? sev >= 3
                  ? 'KESKİN SOL U'
                  : sev === 2
                    ? 'SERT SOL'
                    : 'SOL VİRAJ'
                : sev >= 3
                  ? 'KESKİN SAĞ U'
                  : sev === 2
                    ? 'SERT SAĞ'
                    : 'SAĞ VİRAJ';
            rallyDistRef.current.textContent = sev >= 3 ? '100m' : '140m';
          } else {
            rallyBoxRef.current.style.display = 'none';
          }
        }
      }

      // 3. Live Drift Score & Combo HUD (shows while drifting OR always in Drift Challenge)
      if (driftWrapRef.current && driftTotalRef.current && driftChainRef.current && driftComboRef.current) {
        const showDrift =
          st.gameMode === 'drift_challenge' ||
          liveDriveMotion.driftIsActive ||
          liveDriveMotion.driftComboBrokenTimer > 0;
        driftWrapRef.current.style.display = showDrift ? 'flex' : 'none';
        if (showDrift) {
          driftTotalRef.current.textContent = TR_INT.format(liveDriveMotion.driftTotalScore);
          const activePts = liveDriveMotion.driftActivePoints;
          driftChainRef.current.textContent =
            activePts > 0 ? `+${TR_INT.format(activePts)}` : 'HAZIR';
          driftComboRef.current.textContent = `x${liveDriveMotion.driftCombo}`;
          driftComboRef.current.dataset.hot = liveDriveMotion.driftCombo >= 3 ? 'true' : 'false';
          if (driftAngleRef.current) {
            const deg = Math.round(Math.abs(liveDriveMotion.driftAngleRad) * (180 / Math.PI));
            driftAngleRef.current.textContent = deg >= 4 ? `${deg}°` : '0°';
          }
          if (driftBrokenRef.current) {
            if (liveDriveMotion.driftComboBrokenTimer > 0) {
              driftBrokenRef.current.style.display = 'block';
              driftBrokenRef.current.textContent = `KOMBO YANDI! (-${TR_INT.format(liveDriveMotion.driftLastBrokenPoints)})`;
            } else {
              driftBrokenRef.current.style.display = 'none';
            }
          }
        }
      }

      // 4. Live Telemetry Panel (T key toggle — G-Meter Canvas + Input/Grip Bars + Ghost Delta)
      if (st.telemetryVisible) {
        const canvas = gCanvasRef.current;
        if (canvas) {
          const ctx = canvas.getContext('2d');
          if (ctx) {
            const w = canvas.width;
            const h = canvas.height;
            const cx = w * 0.5;
            const cy = h * 0.5;
            const maxR = w * 0.43;
            ctx.clearRect(0, 0, w, h);

            // Outer radial telemetry background & G rings (0.5G, 1.0G, 1.5G)
            ctx.fillStyle = 'rgba(8, 11, 16, 0.9)';
            ctx.beginPath();
            ctx.arc(cx, cy, maxR + 4, 0, Math.PI * 2);
            ctx.fill();

            ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
            ctx.lineWidth = 1;
            for (let i = 0; i < G_METER_RING_FRACS.length; i++) {
              ctx.beginPath();
              ctx.arc(cx, cy, maxR * G_METER_RING_FRACS[i], 0, Math.PI * 2);
              ctx.stroke();
            }
            // Crosshair axes
            ctx.beginPath();
            ctx.moveTo(cx - maxR, cy);
            ctx.lineTo(cx + maxR, cy);
            ctx.moveTo(cx, cy - maxR);
            ctx.lineTo(cx, cy + maxR);
            ctx.stroke();

            // G vector dot: X = -lateralG (right turn pushes dot left outward), Y = longG (accel pushes back/down, brake pushes forward/up)
            const normX = Math.max(-1, Math.min(1, -liveDriveMotion.lateralG / 1.5));
            const normY = Math.max(-1, Math.min(1, liveDriveMotion.longG / 1.5));
            const dx = cx + normX * maxR;
            const dy = cy + normY * maxR;

            // Vector line from center
            ctx.strokeStyle = 'rgba(232, 168, 73, 0.65)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.lineTo(dx, dy);
            ctx.stroke();

            // Glowing live G point
            const gMag = Math.hypot(liveDriveMotion.lateralG, liveDriveMotion.longG);
            ctx.fillStyle = gMag > 1.15 ? '#ef4444' : gMag > 0.7 ? '#e8a849' : '#2ec4f1';
            ctx.beginPath();
            ctx.arc(dx, dy, 5.2, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        if (peakLatRef.current) {
          peakLatRef.current.textContent = `${Math.abs(liveDriveMotion.lateralG).toFixed(2)}G (Pik ${liveDriveMotion.peakLatG.toFixed(2)})`;
        }
        if (peakLongRef.current) {
          peakLongRef.current.textContent = `${liveDriveMotion.longG >= 0 ? '+' : ''}${liveDriveMotion.longG.toFixed(2)}G (Pik ${liveDriveMotion.peakLongG.toFixed(2)})`;
        }

        const thPct = Math.round(Math.max(0, Math.min(1, liveDriveMotion.throttleAmount)) * 100);
        const brPct = Math.round(Math.max(0, Math.min(1, liveDriveMotion.brakeAmount)) * 100);
        const slipPct = Math.round(Math.max(0, Math.min(1, liveDriveMotion.tireSlipRatio)) * 100);
        const steerDeg = Math.round(liveDriveMotion.steerAngleNorm * 30);
        const fLoad = Math.round(liveDriveMotion.frontGripLoad * 100);
        const rLoad = 100 - fLoad;

        if (throttleBarRef.current) {
          throttleBarRef.current.style.transform = `scaleX(${(thPct / 100).toFixed(3)})`;
        }
        if (throttleValRef.current) throttleValRef.current.textContent = `${thPct}%`;
        if (brakeBarRef.current) {
          brakeBarRef.current.style.transform = `scaleX(${(brPct / 100).toFixed(3)})`;
        }
        if (brakeValRef.current) brakeValRef.current.textContent = `${brPct}%`;
        if (steerDotRef.current) {
          // Pure GPU-composited transform (zero layout reflow vs style.left; clamped for ±50° drift angle!)
          const clampedSteer = Math.max(-1, Math.min(1, liveDriveMotion.steerAngleNorm));
          steerDotRef.current.style.transform = `translate3d(${(clampedSteer * 44).toFixed(2)}px, -50%, 0)`;
        }
        if (steerValRef.current) {
          steerValRef.current.textContent = `${steerDeg > 0 ? `+${steerDeg}°` : `${steerDeg}°`}`;
        }
        if (slipBarRef.current) {
          slipBarRef.current.style.transform = `scaleX(${(slipPct / 100).toFixed(3)})`;
          slipBarRef.current.dataset.high = slipPct >= 55 ? 'true' : 'false';
        }
        if (slipValRef.current) slipValRef.current.textContent = `${slipPct}%`;
        if (gripFrontRef.current) {
          gripFrontRef.current.style.transform = `scaleX(${(fLoad / 100).toFixed(3)})`;
        }
        if (gripRearRef.current) {
          gripRearRef.current.style.transform = `scaleX(${(rLoad / 100).toFixed(3)})`;
        }
        if (gripLabelRef.current) gripLabelRef.current.textContent = `ÖN ${fLoad}% · ARKA ${rLoad}%`;

        if (teleGhostDeltaRef.current && teleGhostSpeedRef.current) {
          if (liveDriveMotion.ghostDeltaValid) {
            teleGhostDeltaRef.current.textContent = formatDeltaSeconds(liveDriveMotion.ghostDeltaSec);
            teleGhostDeltaRef.current.dataset.ahead =
              liveDriveMotion.ghostDeltaSec <= 0 ? 'true' : 'false';
            const spdD = Math.round(liveDriveMotion.ghostSpeedDeltaKmh);
            teleGhostSpeedRef.current.textContent = `${spdD >= 0 ? `+${spdD}` : spdD} km/h`;
          } else {
            teleGhostDeltaRef.current.textContent = 'KAYIT YOK';
            teleGhostDeltaRef.current.dataset.ahead = 'none';
            teleGhostSpeedRef.current.textContent = '-- km/h';
          }
        }
        if (teleSector0Ref.current) {
          teleSector0Ref.current.textContent = formatStageTime(liveDriveMotion.sectorSplits[0]);
        }
        if (teleSector1Ref.current) {
          teleSector1Ref.current.textContent = formatStageTime(liveDriveMotion.sectorSplits[1]);
        }
        if (teleSector2Ref.current) {
          teleSector2Ref.current.textContent = formatStageTime(liveDriveMotion.sectorSplits[2]);
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [showHud, isMountain]);

  if (!showHud) return null;

  return (
    <>
      {/* 1. Time Attack 3-2-1-BAŞLA Start Countdown */}
      <div
        ref={countdownBoxRef}
        className="ta-countdown-banner"
        style={{ display: 'none' }}
        aria-live="assertive"
      >
        <span ref={countdownNumRef} className="ta-countdown-num">
          3
        </span>
      </div>

      {/* 2. Top-Center Single Slim Pill Bar (Mountain Stage Progress + Timer + Upcoming Curve Icon) */}
      {isMountain && (
        <div className="stage-pill-hud" aria-label="Etap ilerleme, süre ve viraj bilgisi">
          <div className="stage-pill-row">
            <span className="stage-pill-dist">
              <strong ref={distRemainRef}>6.40 km</strong>
            </span>
            <span className="stage-pill-progress" aria-hidden="true">
              <span
                ref={progressFillRef}
                className="stage-pill-progress-fill"
                style={{ width: '100%', transformOrigin: 'left center', transform: 'scaleX(0)' }}
              />
            </span>
            <span ref={timerValRef} className="stage-pill-time">
              00:00.000
            </span>
            <span ref={deltaBadgeRef} className="stage-delta-pill" style={{ display: 'none' }}>
              ±0.00s
            </span>
            <span ref={rallyBoxRef} className="stage-pill-curve" style={{ display: 'none' }}>
              <span ref={rallyArrowRef} className="stage-pill-curve-arrow" aria-hidden="true">
                ↱
              </span>
              <strong ref={rallyLabelRef}>SAĞ</strong>
              <small ref={rallyDistRef}>120m</small>
            </span>
          </div>

          {gameMode === 'time_attack' && (
            <div className="stage-sectors-strip compact">
              <span ref={sector0Ref}>S1 --:--</span>
              <span ref={sector1Ref}>S2 --:--</span>
              <span ref={sector2Ref}>S3 --:--</span>
            </div>
          )}
        </div>
      )}

      {/* 3. Live Drift Score & Combo Multiplier Banner */}
      <div
        ref={driftWrapRef}
        className="drift-live-hud"
        style={{ display: 'none' }}
        aria-live="polite"
      >
        <div className="drift-live-card">
          <div className="drift-live-head">
            <span className="drift-live-tag">DRİFT SKORU</span>
            <span ref={driftTotalRef} className="drift-live-total">
              0
            </span>
          </div>
          <div className="drift-live-chain-row">
            <span ref={driftChainRef} className="drift-live-chain">
              +0
            </span>
            <span ref={driftAngleRef} className="drift-live-tag" aria-label="Canlı drift açısı">
              0°
            </span>
            <span ref={driftComboRef} className="drift-live-combo">
              x1
            </span>
          </div>
          <div ref={driftBrokenRef} className="drift-broken-toast" style={{ display: 'none' }}>
            KOMBO YANDI!
          </div>
        </div>
      </div>

      {/* 4. Compact Corner Live Telemetry Panel (T key toggle — G-Meter + Pedals/Grip + Ghost Delta) */}
      {telemetryVisible && (
        <aside className="telemetry-corner-panel" aria-label="Canlı sürüş telemetrisi">
          <div className="tele-panel-head">
            <span>
              <Activity size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />
              CANLI TELEMETRİ
            </span>
            <kbd>T</kbd>
          </div>

          <div className="tele-gmeter-row">
            <canvas
              ref={gCanvasRef}
              width={116}
              height={116}
              className="tele-gmeter-canvas"
              aria-label="Dairesel G-Kuvveti göstergesi"
            />
            <div className="tele-g-stats">
              <div className="tele-kv">
                <span>YANAL G</span>
                <strong ref={peakLatRef}>0.00G</strong>
              </div>
              <div className="tele-kv">
                <span>BOYLAMSAL G</span>
                <strong ref={peakLongRef}>+0.00G</strong>
              </div>
              <div className="tele-kv">
                <span>HAYALET DELTA</span>
                <strong ref={teleGhostDeltaRef} className="tele-delta-val">
                  KAYIT YOK
                </strong>
              </div>
              <div className="tele-kv">
                <span>HIZ FARKI</span>
                <strong ref={teleGhostSpeedRef}>-- km/h</strong>
              </div>
            </div>
          </div>

          <div className="tele-bars-block">
            <div className="tele-bar-row">
              <span>GAZ</span>
              <div className="tele-bar-track">
                <span
                  ref={throttleBarRef}
                  className="tele-bar-fill gas"
                  style={{ width: '100%', transformOrigin: 'left center', transform: 'scaleX(0)' }}
                />
              </div>
              <strong ref={throttleValRef}>0%</strong>
            </div>
            <div className="tele-bar-row">
              <span>FREN</span>
              <div className="tele-bar-track">
                <span
                  ref={brakeBarRef}
                  className="tele-bar-fill brake"
                  style={{ width: '100%', transformOrigin: 'left center', transform: 'scaleX(0)' }}
                />
              </div>
              <strong ref={brakeValRef}>0%</strong>
            </div>
            <div className="tele-bar-row">
              <span>DİREKSİYON</span>
              <div className="tele-bar-track steer-track">
                <i className="steer-center-mark" />
                <span ref={steerDotRef} className="steer-indicator-dot" style={{ left: '50%' }} />
              </div>
              <strong ref={steerValRef}>0°</strong>
            </div>
            <div className="tele-bar-row">
              <span>KAYMA (SLIP)</span>
              <div className="tele-bar-track">
                <span
                  ref={slipBarRef}
                  className="tele-bar-fill slip"
                  style={{ width: '100%', transformOrigin: 'left center', transform: 'scaleX(0)' }}
                />
              </div>
              <strong ref={slipValRef}>0%</strong>
            </div>
            <div className="tele-grip-split">
              <div className="tele-grip-head">
                <span>TUTUŞ YÜKÜ</span>
                <strong ref={gripLabelRef}>ÖN 50% · ARKA 50%</strong>
              </div>
              <div className="tele-grip-bar" style={{ position: 'relative' }}>
                <span
                  ref={gripFrontRef}
                  className="grip-front"
                  style={{ position: 'absolute', inset: 0, width: '100%', transformOrigin: 'left center', transform: 'scaleX(0.5)' }}
                />
                <span
                  ref={gripRearRef}
                  className="grip-rear"
                  style={{ position: 'absolute', inset: 0, width: '100%', transformOrigin: 'right center', transform: 'scaleX(0.5)' }}
                />
              </div>
            </div>
          </div>

          {isMountain && (
            <div className="tele-sectors-row">
              <div>
                <span>S1</span>
                <strong ref={teleSector0Ref}>--:--.---</strong>
              </div>
              <div>
                <span>S2</span>
                <strong ref={teleSector1Ref}>--:--.---</strong>
              </div>
              <div>
                <span>S3</span>
                <strong ref={teleSector2Ref}>--:--.---</strong>
              </div>
            </div>
          )}
        </aside>
      )}
    </>
  );
});
