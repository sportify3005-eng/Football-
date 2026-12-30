/** Unified keyboard / gamepad / touch input. */
export type Button = 'pass' | 'through' | 'lob' | 'shoot' | 'skill' | 'switch' | 'super' | 'pause' | 'sprint' | 'finesse';

const KEYS: Record<string, Button> = {
  KeyJ: 'pass', KeyK: 'shoot', KeyL: 'through', KeyI: 'lob', KeyU: 'skill', KeyO: 'finesse',
  KeyQ: 'switch', Space: 'super', Escape: 'pause', KeyP: 'pause', ShiftLeft: 'sprint', ShiftRight: 'sprint',
};
const PAD: Record<number, Button> = { 0: 'pass', 1: 'shoot', 2: 'lob', 3: 'through', 4: 'switch', 5: 'finesse', 6: 'skill', 7: 'sprint', 9: 'pause', 10: 'super', 11: 'super', 8: 'super' };

export class Input {
  private keys = new Set<string>();
  private touch = new Set<Button>();
  private pad = new Set<Button>();
  private down = new Set<Button>();
  private pressedQ = new Set<Button>();
  private releasedQ = new Map<Button, number>();
  private since = new Map<Button, number>();
  touchStick = { x: 0, y: 0 };
  private padStick = { x: 0, y: 0 };
  lastDevice: 'keys' | 'pad' | 'touch' = 'keys';

  private kd = (e: KeyboardEvent) => {
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    if (e.repeat) return;
    this.lastDevice = 'keys';
    this.keys.add(e.code);
    const b = KEYS[e.code];
    if (b) this.press(b);
  };
  private ku = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
    const b = KEYS[e.code];
    if (b) this.release(b);
  };
  private blur = () => {
    this.keys.clear();
    this.down.clear();
    this.touch.clear();
    this.pad.clear();
    this.releasedQ.clear();
    this.touchStick = { x: 0, y: 0 };
  };

  constructor() {
    window.addEventListener('keydown', this.kd);
    window.addEventListener('keyup', this.ku);
    window.addEventListener('blur', this.blur);
  }
  dispose() {
    window.removeEventListener('keydown', this.kd);
    window.removeEventListener('keyup', this.ku);
    window.removeEventListener('blur', this.blur);
  }

  private press(b: Button) {
    this.down.add(b);
    this.pressedQ.add(b);
    this.since.set(b, performance.now());
  }
  private release(b: Button) {
    if (!this.down.delete(b)) return;
    this.releasedQ.set(b, (performance.now() - (this.since.get(b) ?? 0)) / 1000);
  }
  touchButton(b: Button, on: boolean) {
    this.lastDevice = 'touch';
    if (on && !this.touch.has(b)) {
      this.touch.add(b);
      this.press(b);
    } else if (!on && this.touch.delete(b)) this.release(b);
  }

  /** the on-screen controls can unmount mid-press (pause, goal, rotate): never leave a button stuck */
  releaseTouch() {
    for (const b of this.touch) this.down.delete(b);
    this.touch.clear();
    this.touchStick = { x: 0, y: 0 };
  }

  poll() {
    const gp = navigator.getGamepads ? Array.from(navigator.getGamepads()).find((g) => g) : null;
    this.padStick.x = this.padStick.y = 0;
    if (!gp) return;
    const [x, y] = gp.axes;
    if (Math.hypot(x, y) > 0.18) {
      this.padStick.x = x;
      this.padStick.y = y;
      this.lastDevice = 'pad';
    }
    for (const [i, b] of Object.entries(PAD)) {
      const on = !!gp.buttons[+i]?.pressed;
      if (on && !this.pad.has(b)) { this.pad.add(b); this.press(b); this.lastDevice = 'pad'; }
      else if (!on && this.pad.has(b)) { this.pad.delete(b); this.release(b); }
    }
  }

  /** x: screen right, y: screen down */
  stick() {
    const k = this.keys;
    let x = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    let y = (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0);
    x += this.padStick.x + this.touchStick.x;
    y += this.padStick.y + this.touchStick.y;
    const l = Math.hypot(x, y);
    return l > 1 ? { x: x / l, y: y / l } : { x, y };
  }
  held(b: Button) {
    return this.down.has(b);
  }
  heldFor(b: Button) {
    return this.down.has(b) ? (performance.now() - (this.since.get(b) ?? 0)) / 1000 : 0;
  }
  pressed(b: Button) {
    return this.pressedQ.has(b);
  }
  released(b: Button) {
    return this.releasedQ.get(b);
  }
  anyPressed() {
    return this.pressedQ.size > 0;
  }
  endFrame() {
    this.pressedQ.clear();
    this.releasedQ.clear();
  }
}
