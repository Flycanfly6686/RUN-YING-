// 輸入：鍵盤滑鼠（Pointer Lock）＋手機觸控（UI 文件 §8.3、§15、§16）
import { lookSpeed, lookSpeedY } from './settings';

export type Action =
  | 'attack'
  | 'interact'
  | 'execute'
  | 'dodge'
  | 'jump'
  | 'flashlight'
  | 'pause'
  | 'reload'
  | 'switch'
  | 'w1'
  | 'w2'
  | 'w3'
  | 'w4'
  | 'w5';

export const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

export class Input {
  readonly keys = new Set<string>();
  private pressed = new Set<Action>();
  lookX = 0;
  lookY = 0;
  /** 觸控搖桿的移動量（-1..1） */
  stickX = 0;
  stickY = 0;
  attackHeld = false;
  /** 右鍵按住：武器副功能（撐傘／瞄準） */
  altHeld = false;
  /** 觸控的「蹲下」切換鈕 */
  crouchToggle = false;
  private crouchBtn: HTMLButtonElement | null = null;
  /** 蹲下：按住 C，或觸控切換 */
  get crouchHeld(): boolean {
    return this.enabled && (this.keys.has('KeyC') || this.crouchToggle);
  }
  setCrouchToggle(on: boolean): void {
    this.crouchToggle = on;
    this.crouchBtn?.classList.toggle('on', on);
  }
  /** 觸控的「瞄準」切換鈕 */
  aimToggle = false;
  private aimBtn: HTMLButtonElement | null = null;
  /** 觸控瞄準狀態（換武器、暫停時由遊戲關掉） */
  setAimToggle(on: boolean): void {
    this.aimToggle = on;
    this.aimBtn?.classList.toggle('on', on);
  }
  enabled = false;

  constructor(private canvas: HTMLCanvasElement) {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      if (!this.enabled) return;
      const map: Record<string, Action> = {
        KeyE: 'interact',
        KeyF: 'flashlight',
        Space: 'jump',
        ShiftLeft: 'dodge',
        ShiftRight: 'dodge',
        KeyL: 'flashlight',
        KeyR: 'reload',
        KeyQ: 'switch',
        Digit1: 'w1',
        Digit2: 'w2',
        Digit3: 'w3',
        Digit4: 'w4',
        Digit5: 'w5',
      };
      const a = map[e.code];
      if (a) this.pressed.add(a);
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());

    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled || !this.locked) return;
      if (e.button === 0) {
        this.pressed.add('attack');
        this.attackHeld = true;
      }
      if (e.button === 2) this.altHeld = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.attackHeld = false;
      if (e.button === 2) this.altHeld = false;
    });
    // 右鍵是武器副功能，擋掉選單
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('mousemove', (e) => {
      if (!this.enabled || !this.locked) return;
      this.lookX += e.movementX * lookSpeed();
      this.lookY += e.movementY * lookSpeedY();
    });
  }

  get locked(): boolean {
    return document.pointerLockElement === this.canvas;
  }

  async requestLock(): Promise<boolean> {
    if (isTouch) return true;
    try {
      await this.canvas.requestPointerLock();
      return true;
    } catch {
      return false;
    }
  }

  releaseLock(): void {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  press(a: Action): void {
    if (this.enabled) this.pressed.add(a);
  }

  consume(a: Action): boolean {
    if (this.pressed.has(a)) {
      this.pressed.delete(a);
      return true;
    }
    return false;
  }

  /** 移動方向（本地座標）：x 右、z 前 */
  moveAxis(): { x: number; z: number } {
    let x = this.stickX;
    let z = -this.stickY;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) z += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) z -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    const len = Math.hypot(x, z);
    if (len > 1) {
      x /= len;
      z /= len;
    }
    return { x, z };
  }

  endFrame(): void {
    this.lookX = 0;
    this.lookY = 0;
  }

  clear(): void {
    this.pressed.clear();
    this.keys.clear();
    this.attackHeld = false;
    this.altHeld = false;
    this.setAimToggle(false);
    this.setCrouchToggle(false);
    this.stickX = 0;
    this.stickY = 0;
  }

  // ───────────────────── 觸控 ─────────────────────
  buildTouchControls(root: HTMLElement): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'touch';
    wrap.innerHTML = `
      <div class="stick"><div class="knob"></div></div>
      <div class="look"></div>
      <button class="tbtn t-attack" data-a="attack">攻擊</button>
      <button class="tbtn t-dodge" data-a="dodge">閃避</button>
      <button class="tbtn t-jump" data-a="jump">跳躍</button>
      <button class="tbtn t-crouch" data-a="crouch">蹲下</button>
      <button class="tbtn t-light" data-a="flashlight">手電筒</button>
      <button class="tbtn t-interact" data-a="interact">互動</button>
      <button class="tbtn t-execute" data-a="execute">處決</button>
      <button class="tbtn t-reload" data-a="reload">換彈</button>
      <button class="tbtn t-switch" data-a="switch">換武器</button>
      <button class="tbtn t-aim" data-a="aim">瞄準</button>
      <button class="tbtn t-pause" data-a="pause">❚❚</button>`;
    root.appendChild(wrap);

    const stick = wrap.querySelector<HTMLElement>('.stick')!;
    const knob = wrap.querySelector<HTMLElement>('.knob')!;
    let stickId: number | null = null;
    let cx = 0;
    let cy = 0;
    const R = 50;
    stick.addEventListener('touchstart', (e) => {
      const t = e.changedTouches[0];
      stickId = t.identifier;
      const r = stick.getBoundingClientRect();
      cx = r.left + r.width / 2;
      cy = r.top + r.height / 2;
      e.preventDefault();
    }, { passive: false });
    const moveStick = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier !== stickId) continue;
        let dx = t.clientX - cx;
        let dy = t.clientY - cy;
        const len = Math.hypot(dx, dy);
        if (len > R) {
          dx = (dx / len) * R;
          dy = (dy / len) * R;
        }
        this.stickX = dx / R;
        this.stickY = dy / R;
        knob.style.transform = `translate(${dx}px, ${dy}px)`;
      }
      e.preventDefault();
    };
    const endStick = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier !== stickId) continue;
        stickId = null;
        this.stickX = 0;
        this.stickY = 0;
        knob.style.transform = '';
      }
    };
    stick.addEventListener('touchmove', moveStick, { passive: false });
    stick.addEventListener('touchend', endStick);
    stick.addEventListener('touchcancel', endStick);

    // 右半螢幕滑動轉視角
    const look = wrap.querySelector<HTMLElement>('.look')!;
    let lookId: number | null = null;
    let lx = 0;
    let ly = 0;
    look.addEventListener('touchstart', (e) => {
      const t = e.changedTouches[0];
      lookId = t.identifier;
      lx = t.clientX;
      ly = t.clientY;
      e.preventDefault();
    }, { passive: false });
    look.addEventListener('touchmove', (e) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier !== lookId) continue;
        this.lookX += (t.clientX - lx) * lookSpeed() * 1.6;
        this.lookY += (t.clientY - ly) * lookSpeedY() * 1.6;
        lx = t.clientX;
        ly = t.clientY;
      }
      e.preventDefault();
    }, { passive: false });
    look.addEventListener('touchend', () => (lookId = null));

    wrap.querySelectorAll<HTMLButtonElement>('.tbtn').forEach((b) => {
      if (b.dataset.a === 'crouch') {
        this.crouchBtn = b;
        b.addEventListener('touchstart', (e) => {
          this.setCrouchToggle(!this.crouchToggle);
          e.preventDefault();
        }, { passive: false });
        return;
      }
      if (b.dataset.a === 'aim') {
        this.aimBtn = b;
        b.addEventListener('touchstart', (e) => {
          this.setAimToggle(!this.aimToggle);
          e.preventDefault();
        }, { passive: false });
        return;
      }
      b.addEventListener('touchstart', (e) => {
        const a = b.dataset.a as Action;
        this.press(a);
        if (a === 'attack') this.attackHeld = true;
        b.classList.add('down');
        e.preventDefault();
      }, { passive: false });
      b.addEventListener('touchend', () => {
        if (b.dataset.a === 'attack') this.attackHeld = false;
        b.classList.remove('down');
      });
    });
    return wrap;
  }
}
