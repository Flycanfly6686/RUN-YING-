// 輸入：鍵盤滑鼠（Pointer Lock）＋手機觸控（UI 文件 §8.3、§15、§16）
import { lookSpeed, lookSpeedY, settings, saveSettings } from './settings';

export type Action =
  | 'attack'
  | 'interact'
  | 'execute'
  | 'dodge'
  | 'jump'
  | 'flashlight'
  | 'bag'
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
  /** 手機切換自動攻擊時（顯示提示用） */
  onAutoToggle?: (on: boolean) => void;

  constructor(private canvas: HTMLCanvasElement) {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      if (!this.enabled) return;
      const map: Record<string, Action> = {
        KeyE: 'interact',
        KeyF: 'flashlight',
        KeyB: 'bag',
        KeyI: 'bag',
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
    // 剛鎖定滑鼠的第一筆移動常常是游標跳回中心的距離：丟掉
    document.addEventListener('pointerlockchange', () => {
      this.skipMove = 2;
      this.lastMove = 0;
    });
    document.addEventListener('mousemove', (e) => {
      if (!this.enabled || !this.locked) return;
      const dx = e.movementX;
      const dy = e.movementY;
      if (this.skipMove > 0) {
        this.skipMove--;
        return;
      }
      // Chrome 鎖定滑鼠時偶爾會送一筆超大的位移（視角突然一跳）：
      // 跟上一筆比起來大得離譜、或本身就大到不可能的，直接丟掉
      const m = Math.max(Math.abs(dx), Math.abs(dy));
      const spike = m > 400 || (m > 120 && m > this.lastMove * 6 + 40);
      this.lastMove = spike ? this.lastMove : m;
      if (spike) return;
      this.lookX += dx * lookSpeed();
      this.lookY += dy * lookSpeedY();
    });
  }

  get locked(): boolean {
    return document.pointerLockElement === this.canvas;
  }

  /** 防亂跳：剛鎖定後要丟掉幾筆、上一筆正常移動的大小 */
  private skipMove = 0;
  private lastMove = 0;

  async requestLock(): Promise<boolean> {
    if (isTouch) return true;
    if (this.locked) return true;
    // 優先要「原始滑鼠輸入」（不經過系統加速，Chrome 也比較不會送出亂跳的位移）；不支援就退回一般鎖定
    try {
      await (this.canvas.requestPointerLock as (o?: { unadjustedMovement?: boolean }) => Promise<void>)({ unadjustedMovement: true });
      return true;
    } catch {
      try {
        await this.canvas.requestPointerLock();
        return true;
      } catch {
        return false;
      }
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
    // 圖示按鈕（參考手遊：攻擊最大，其他小顆圍著它；互動、處決只在能用時出現；點武器面板換武器）
    const ic = (d: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
    const ICON = {
      attack: ic('<circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>'),
      jump: ic('<path d="M12 19V6M6 11l6-6 6 6"/><path d="M5 21h14"/>'),
      crouch: ic('<path d="M12 4v11M6 10l6 6 6-6"/><path d="M5 20h14"/>'),
      dodge: ic('<path d="M4 7l5 5-5 5M11 7l5 5-5 5"/><path d="M18 6v12"/>'),
      aim: ic('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 1v4M12 19v4M1 12h4M19 12h4"/>'),
      auto: ic('<circle cx="12" cy="12" r="9"/><path d="M8.5 16.5L12 7l3.5 9.5M9.8 13.2h4.4"/>'),
      reload: ic('<path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v5h-5"/>'),
      light: ic('<path d="M8 3h8l-1 6H9z"/><path d="M9 9v11h6V9"/><path d="M12 13v3"/>'),
      hand: ic('<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11"/><path d="M11 10V4.5a1.5 1.5 0 0 1 3 0V11"/><path d="M14 10.5V6a1.5 1.5 0 0 1 3 0v8a7 7 0 0 1-7 7 6 6 0 0 1-5.2-3L3 14.6a1.5 1.5 0 0 1 2.5-1.6L8 15"/>'),
      exec: ic('<path d="M12 3c-4.4 0-8 3.2-8 7.5 0 2.6 1.3 4.3 3 5.3V20h10v-4.2c1.7-1 3-2.7 3-5.3C20 6.2 16.4 3 12 3z"/><circle cx="9" cy="11" r="1.6" fill="currentColor"/><circle cx="15" cy="11" r="1.6" fill="currentColor"/><path d="M10 20v-2M14 20v-2"/>'),
      bag: ic('<path d="M6 8h12l-1 13H7z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/><path d="M9 13h6"/>'),
    };
    wrap.innerHTML = `
      <div class="move-zone"><div class="stick"><div class="knob"></div></div></div>
      <div class="look"></div>
      <button class="tbtn t-attack" data-a="attack">${ICON.attack}</button>
      <button class="tbtn t-jump" data-a="jump">${ICON.jump}</button>
      <button class="tbtn t-dodge" data-a="dodge">${ICON.dodge}</button>
      <button class="tbtn t-crouch" data-a="crouch">${ICON.crouch}</button>
      <button class="tbtn t-aim t-auto" data-a="auto">${ICON.auto}</button>
      <button class="tbtn t-reload" data-a="reload">${ICON.reload}</button>
      <button class="tbtn t-light" data-a="flashlight">${ICON.light}</button>
      <button class="tbtn t-bag" data-a="bag">${ICON.bag}</button>
      <button class="tbtn pill t-interact" data-a="interact">${ICON.hand}</button>
      <button class="tbtn pill t-execute" data-a="execute">${ICON.exec}</button>
      <button class="tbtn t-pause" data-a="pause">❚❚</button>`;
    root.appendChild(wrap);

    // 不鎖定式搖桿：左半邊任何地方按下去，搖桿就出現在手指下面；放開回到左下角（淡淡的）
    const stick = wrap.querySelector<HTMLElement>('.stick')!;
    const knob = wrap.querySelector<HTMLElement>('.knob')!;
    const zone = wrap.querySelector<HTMLElement>('.move-zone')!;
    let stickId: number | null = null;
    let cx = 0;
    let cy = 0;
    const R = 50;
    zone.addEventListener('touchstart', (e) => {
      if (stickId !== null) return;
      const t = e.changedTouches[0];
      stickId = t.identifier;
      cx = t.clientX;
      cy = t.clientY;
      const z = zone.getBoundingClientRect();
      const half = stick.offsetWidth / 2;
      stick.style.left = `${cx - z.left - half}px`;
      stick.style.top = `${cy - z.top - half}px`;
      stick.style.bottom = 'auto';
      stick.classList.add('active');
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
        stick.style.left = '';
        stick.style.top = '';
        stick.style.bottom = '';
        stick.classList.remove('active');
      }
    };
    zone.addEventListener('touchmove', moveStick, { passive: false });
    zone.addEventListener('touchend', endStick);
    zone.addEventListener('touchcancel', endStick);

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
      if (b.dataset.a === 'auto') {
        // 自動攻擊開關（存在設定裡）
        b.classList.toggle('on', settings.autoAttack);
        b.addEventListener('touchstart', (e) => {
          settings.autoAttack = !settings.autoAttack;
          saveSettings();
          b.classList.toggle('on', settings.autoAttack);
          this.onAutoToggle?.(settings.autoAttack);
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
    // 點右上角的武器面板＝換武器
    document.addEventListener('touchstart', (e) => {
      if ((e.target as HTMLElement | null)?.closest?.('.ammo')) {
        this.press('switch');
        e.preventDefault();
      }
    }, { passive: false });
    return wrap;
  }
}
