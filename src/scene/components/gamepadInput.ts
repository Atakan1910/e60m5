/**
 * Zero-allocation Web Gamepad API poller for analog steering, throttle, brake,
 * handbrake, manual shifting, and reset-to-road inside 60 FPS useFrame loops.
 *
 * Standard Gamepad mapping (Xbox / PlayStation / DualSense / Logitech):
 * - axes[0]: Left Stick X (-1 = LEFT, +1 = RIGHT)
 * - buttons[7]: Right Trigger (RT / R2) -> Analog Throttle (0..1)
 * - buttons[6]: Left Trigger (LT / L2) -> Analog Brake / Reverse (0..1)
 * - buttons[0] / buttons[1]: A / B (Cross / Circle) -> Handbrake / Drift
 * - buttons[5]: Right Bumper (RB / R1) -> Manual Upshift (edge-triggered)
 * - buttons[4]: Left Bumper (LB / L1) -> Manual Downshift (edge-triggered)
 * - buttons[3]: Y / Triangle -> Reset to Road (edge-triggered)
 */

export interface GamepadDriveSnapshot {
  connected: boolean;
  /** Analog steering [-1 = LEFT .. +1 = RIGHT] */
  steerInput: number;
  /** Analog throttle [0..1] */
  throttle: number;
  /** Analog brake [0..1] */
  brake: number;
  handbrake: boolean;
  /** +1 upshift, -1 downshift, 0 none (single-frame rising edge) */
  shiftCommand: -1 | 0 | 1;
  /** True on rising edge of Y / Triangle button */
  resetPressed: boolean;
}

const STEER_DEADZONE = 0.085;
const TRIGGER_DEADZONE = 0.05;

export function applyAnalogDeadzone(raw: number, deadzone = STEER_DEADZONE): number {
  const abs = Math.abs(raw);
  if (abs <= deadzone) return 0;
  const norm = (abs - deadzone) / (1 - deadzone);
  // Subtle nonlinear precision curve around center for smooth high-speed driving
  const curved = norm * (0.68 + 0.32 * norm);
  return Math.sign(raw) * Math.min(1, curved);
}

export class GamepadDrivePoller {
  private prevUpshift = false;
  private prevDownshift = false;
  private prevReset = false;

  /**
   * Mutates `out` in-place with zero heap allocations per frame.
   */
  public poll(out: GamepadDriveSnapshot): GamepadDriveSnapshot {
    out.connected = false;
    out.steerInput = 0;
    out.throttle = 0;
    out.brake = 0;
    out.handbrake = false;
    out.shiftCommand = 0;
    out.resetPressed = false;

    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return out;
    }

    let pads: (Gamepad | null)[];
    try {
      pads = navigator.getGamepads();
    } catch {
      return out;
    }

    let active: Gamepad | null = null;
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      if (p && p.connected) {
        active = p;
        break;
      }
    }
    if (!active) {
      this.prevUpshift = false;
      this.prevDownshift = false;
      this.prevReset = false;
      return out;
    }

    out.connected = true;
    const axisX = active.axes.length > 0 ? active.axes[0] : 0;
    out.steerInput = applyAnalogDeadzone(axisX, STEER_DEADZONE);

    const rt = active.buttons[7]?.value ?? 0;
    const lt = active.buttons[6]?.value ?? 0;
    out.throttle = rt > TRIGGER_DEADZONE ? (rt - TRIGGER_DEADZONE) / (1 - TRIGGER_DEADZONE) : 0;
    out.brake = lt > TRIGGER_DEADZONE ? (lt - TRIGGER_DEADZONE) / (1 - TRIGGER_DEADZONE) : 0;

    out.handbrake = Boolean(active.buttons[0]?.pressed || active.buttons[1]?.pressed);

    const upNow = Boolean(active.buttons[5]?.pressed);
    const downNow = Boolean(active.buttons[4]?.pressed);
    const resetNow = Boolean(active.buttons[3]?.pressed);

    if (upNow && !this.prevUpshift) {
      out.shiftCommand = 1;
    } else if (downNow && !this.prevDownshift) {
      out.shiftCommand = -1;
    }
    out.resetPressed = resetNow && !this.prevReset;

    this.prevUpshift = upNow;
    this.prevDownshift = downNow;
    this.prevReset = resetNow;
    return out;
  }
}

export const sharedGamepadPoller = new GamepadDrivePoller();
