// 過關：搭這一層地圖上的電梯（不換場景）
//   「叮」門打開 → 走進車廂（站一下就自動關門，或按門旁的按鈕）→ 一路往下
//   （螢幕：這層的績效考核表 → 下一層介紹；途中可能鋼索斷掉往下掉一段；
//     往 1F 的那一趟，左側牆低處的維修面板裡可以按 B1）
//   → 到站「叮」、站到門前面向門 → 換成下一層：玩家在下一層的電梯裡、同一個位置同一個角度，門在那邊打開
import type * as THREE from 'three';
import type { ElevatorCar, CarPose } from '../elevatorCar';
import { CAR_IN, CAR_STAND } from '../elevatorCar';
import type { FloorClearInfo, Interactable } from '../game';
import type { Player } from '../player';
import type { UI } from '../ui';
import { sfx } from '../audio';
import { settings } from '../settings';
import { jolt } from '../postfx';
import { LABEL, NAME, INTRO } from './floorInfo';

export interface TripHost {
  readonly player: Player;
  readonly camera: THREE.PerspectiveCamera;
  readonly ui: UI;
  add(i: Interactable): void;
  showScreen(body: string): void;
  closeModal(): void;
  /** 門關好了（過關：存成「下一層的入口」） */
  sealed?(dest: number): void;
  /** 到站：換成下一層 */
  arrive(dest: number, pose: CarPose): void;
  /** 在背景先蓋好要去的那一層 */
  prepare?(dest: number): void;
}

type Phase = 'opening' | 'board' | 'closing' | 'jammed' | 'slam' | 'ride' | 'arrive' | 'done';
const DOOR_T = 1.1;
const ARRIVE_T = 0.9;

export interface TripOpts {
  /** 從哪一層出發、預定到哪一層（1＝12F … 7＝B1） */
  from: number;
  next: number;
  /** 過關才有：這層的結算（螢幕先放績效考核表） */
  info?: FloorClearInfo;
  /** 搭多久（秒） */
  rideT?: number;
  noteMax?: number;
  /**
   * 演出：門關到一半卡住（4F 人資長衝過來）。
   * start：卡住的那一刻；ready：可以「砰」地關上了；closed：門關好了
   */
  jam?: TripJam;
}

export interface TripJam {
  start(): void;
  ready(): boolean;
  closed?(): void;
  /** 最多卡幾秒（保險） */
  maxT?: number;
}

const JAM_AT = 0.45;
const SLAM_T = 0.2;

export class ElevatorTrip {
  phase: Phase = 'opening';
  private t = 0;
  private inside = 0;
  dest: number;
  private serviceOpen = false;
  private b1Flash = 0;
  private whisperAt = -1;
  private shown = '';
  private dropAt = -1;
  private dropT = -1;
  private braked = false;
  private dropSaid = false;
  private pose0: { x: number; z: number; yaw: number; pitch: number } | null = null;
  private jammed = false;
  private jamPress = 0;
  private shudderT = 0;
  private twitchT = 0;
  private jamOpt: TripJam | undefined;
  /** 這一幀要加在鏡頭高度上的晃動 */
  camDy = 0;

  private info: FloorClearInfo | null;
  private next: number;
  private from: number;
  private noteMax: number;
  private rideT: number;

  constructor(
    private host: TripHost,
    readonly car: ElevatorCar,
    opts: TripOpts,
  ) {
    this.info = opts.info ?? null;
    this.from = opts.from;
    this.next = opts.next;
    this.noteMax = opts.noteMax ?? 3;
    this.rideT = opts.rideT ?? 15;
    this.dest = opts.next;
    this.jamOpt = opts.jam;
    car.display.set(LABEL[this.from - 1], 0);
    sfx.elevatorDing();
    this.drawPanel();
    this.drawService();
    this.drawScreen();
    this.buildInteractables();
    this.updateObjective();
  }

  /** 門關上之後：世界暫停、只跑電梯 */
  get isSealed(): boolean {
    return this.phase === 'ride' || this.phase === 'arrive' || this.phase === 'done';
  }

  private at(lx: number, lz: number): { x: number; z: number } {
    return this.car.frame.toWorld(lx, lz);
  }

  private buildInteractables(): void {
    const h = this.host;
    h.add({
      id: 'car_btn', ...this.at(CAR_IN.half - 0.3, CAR_IN.front - 0.44), r: 1.1,
      label: () => (this.phase === 'board' && this.inCar() ? `按下「${LABEL[this.dest - 1]}」關門` : this.phase === 'jammed' ? '狂按關門鈕' : null),
      act: () => (this.phase === 'jammed' ? this.pressJammed() : this.close()),
    });
    h.add({
      id: 'car_b1', ...this.at(-CAR_IN.half + 0.3, CAR_IN.front - 0.55), r: 1.0,
      label: () => {
        if (!this.info || !this.inCar() || this.phase === 'arrive' || this.phase === 'done' || this.dest === 7) return null;
        return this.serviceOpen ? '按下「B1」' : '撬開維修面板';
      },
      act: () => this.pressB1(),
    });
    h.add({
      id: 'car_screen', ...this.at(0, CAR_IN.back + 0.3), r: 1.5,
      label: () => (this.inCar() && (this.phase === 'ride' || this.phase === 'closing' || this.phase === 'board') ? '看螢幕' : null),
      act: () => this.readScreen(),
    });
  }

  private inCar(): boolean {
    return this.car.inside(this.host.player.x, this.host.player.z);
  }

  private close(): void {
    if (this.phase !== 'board') return;
    this.phase = 'closing';
    this.t = 0;
    sfx.elevatorDoor();
    this.car.display.set(LABEL[this.from - 1], this.dir());
    this.drawPanel();
    this.updateObjective();
  }

  /** 卡住時按關門鈕：沒反應 */
  private pressJammed(): void {
    sfx.empty();
    this.jamPress++;
    const lines = ['按了沒反應。', '……快啊。', '快關起來——'];
    this.host.ui.subtitle(lines[Math.min(lines.length - 1, this.jamPress - 1)], '小穎', 1.6);
    this.car.display.set('--', this.dir());
  }

  /** 人站在門口：推進車廂裡（關門、卡住、砰的時候） */
  private pushIn(): void {
    const p = this.host.player;
    const l = this.car.frame.toLocal(p.x, p.z);
    const lim = CAR_IN.front - 0.32;
    if (l.lz > lim) {
      const w = this.car.frame.toWorld(Math.max(-0.4, Math.min(0.4, l.lx)), lim);
      p.x = w.x;
      p.z = w.z;
    }
  }

  private pressB1(): void {
    if (!this.serviceOpen) {
      this.serviceOpen = true;
      sfx.ventOpen();
      this.drawService();
      this.host.ui.subtitle('面板後面……有一顆沒有標在樓層表上的按鈕。「B1」。', '小穎', 3.5);
      return;
    }
    if (this.next !== 6) {
      sfx.empty();
      this.b1Flash = 1.2;
      this.host.ui.subtitle('按了沒反應。旁邊的貼紙寫著：「B1　僅限 1F 轉乘」。', '小穎', 3.5);
      return;
    }
    this.dest = 7;
    if (this.isSealed) this.host.prepare?.(7);
    sfx.blackout();
    this.host.ui.subtitle('「B1」亮了。燈閃了一下。', '小穎', 3);
    this.drawPanel();
    this.drawService();
    this.updateObjective();
    if (this.phase === 'board') this.close();
  }

  /** 往上（B1 → 1F）還是往下 */
  private dir(): -1 | 1 {
    const num = (n: number) => (n === 7 ? -1 : Number(LABEL[n - 1]));
    return num(this.dest) > num(this.from) ? 1 : -1;
  }

  private readScreen(): void {
    const f = this.info;
    const star = (on: boolean) => (on ? '★' : '☆');
    const n = this.dest;
    const intro = INTRO[n];
    this.host.showScreen(
      (f
        ? `<b>績效考核表　${f.name}</b><br>` +
          `${star(f.stars[0])} 完成本樓層<br>` +
          `${star(f.stars[1])} 前離職者筆記 ${f.notes}／${this.noteMax}<br>` +
          `${star(f.stars[2])} 未被慰留（被慰留 ${f.deaths} 次）<br>` +
          `用時 ${f.time}　擊倒 ${f.kills}　處決 ${f.executions}<br>` +
          (f.signature ? `取得簽名：${f.signature}<br>` : '') +
          '<br>'
        : '') +
        `<b>下一站　${NAME[n - 1]}</b><br>` +
        (intro ? `${intro.lines[0]}<br>${intro.lines[1]}<br>注意：${intro.warn}` : ''),
    );
  }

  updateObjective(): void {
    const ui = this.host.ui;
    if (this.phase === 'opening' || this.phase === 'board') ui.objective(this.inCar() ? '電梯會自動關門（也可以按門旁的按鈕）' : '走進電梯');
    else if (this.phase === 'arrive' || this.phase === 'done') ui.objective(`到了：${NAME[this.dest - 1]}`);
    else ui.objective(`前往 ${NAME[this.dest - 1]}`);
  }

  /** 目標箭頭：還沒進電梯時指著車廂 */
  target(): { x: number; y: number; z: number } | null {
    if ((this.phase === 'opening' || this.phase === 'board') && !this.inCar()) {
      const w = this.at(0, -1);
      return { x: w.x, y: 1.2, z: w.z };
    }
    return null;
  }

  update(dt: number): void {
    this.t += dt;
    this.camDy = 0;
    this.b1Flash = Math.max(0, this.b1Flash - dt);
    if (this.b1Flash > 0) this.drawService();
    const car = this.car;
    const p = this.host.player;
    switch (this.phase) {
      case 'opening': {
        const u = Math.min(1, Math.max(0, (this.t - 0.4) / DOOR_T));
        if (this.t >= 0.4 && this.t - dt < 0.4) sfx.elevatorDoor();
        car.setDoors(u);
        if (u >= 1) {
          this.phase = 'board';
          this.t = 0;
        }
        this.drawScreen();
        break;
      }
      case 'board': {
        const was = this.inside > 0;
        this.inside = this.inCar() ? this.inside + dt : 0;
        if (was !== this.inside > 0) this.updateObjective();
        if (this.inside > 2.2) this.close();
        this.drawScreen();
        break;
      }
      case 'closing': {
        const u = Math.min(1, this.t / DOOR_T);
        // 人還站在門口：先推進來
        this.pushIn();
        // 演出：關到一半卡住
        if (this.jamOpt && !this.jammed && u >= JAM_AT) {
          this.jammed = true;
          this.phase = 'jammed';
          this.t = 0;
          this.shudderT = 0.9;
          sfx.elevatorJam();
          this.jamOpt.start();
          break;
        }
        car.setDoors(Math.min(car.open, 1 - u));
        this.drawScreen();
        if (u >= 1) {
          this.phase = 'ride';
          this.t = 0;
          // 這棟樓撐不住了：去 4F、B1 一定會、其他三成機率，途中突然往下掉一段再緊急煞車
          this.dropAt = this.dest === 4 || this.dest === 7 || Math.random() < 0.3 ? 0.3 + Math.random() * 0.25 : -1;
          this.host.sealed?.(this.dest);
          this.host.prepare?.(this.dest);
          this.updateObjective();
          sfx.liftStart();
          // 三成機率：搭到一半，車廂裡好像有人在你背後講悄悄話
          this.whisperAt = Math.random() < 0.35 ? 0.25 + Math.random() * 0.5 : -1;
        }
        break;
      }
      case 'jammed': {
        // 門卡在一半：剛卡住時彈回來一點，之後偶爾抖一下、想關又關不上
        this.pushIn();
        const open0 = 1 - JAM_AT;
        const bounce = this.t < 0.35 ? Math.sin((this.t / 0.35) * Math.PI) * 0.08 : 0;
        this.shudderT -= dt;
        if (this.shudderT <= 0) {
          this.shudderT = 0.7 + Math.random() * 0.8;
          this.twitchT = 0.14;
          sfx.elevatorShudder();
        }
        this.twitchT = Math.max(0, this.twitchT - dt);
        const twitch = this.twitchT > 0 ? -0.035 * Math.sin((this.twitchT / 0.14) * Math.PI) : 0;
        car.setDoors(open0 + bounce + twitch);
        this.drawScreen();
        const jam = this.jamOpt!;
        if (jam.ready() || this.t > (jam.maxT ?? 9)) {
          this.phase = 'slam';
          this.t = 0;
        }
        break;
      }
      case 'slam': {
        // 最後一刻：「砰」地關上
        this.pushIn();
        const u = Math.min(1, this.t / SLAM_T);
        car.setDoors((1 - JAM_AT) * (1 - u * u));
        if (u >= 1) {
          sfx.elevatorSlam();
          car.display.set(LABEL[this.from - 1], this.dir());
          this.jamOpt?.closed?.();
          // 接回原本的流程：關好門 → 開始往下
          this.phase = 'closing';
          this.t = DOOR_T;
        }
        break;
      }
      case 'ride': {
        const u = Math.min(1, this.t / this.rideT);
        if (this.dropAt >= 0 && this.dropT < 0 && u >= this.dropAt) this.startDrop();
        if (this.dropT >= 0 && this.dropT < 2.4) {
          this.updateDrop(dt);
          break;
        }
        const seq = this.floorSequence(this.from, this.dest);
        const k = Math.min(seq.length - 1, Math.floor(u * seq.length));
        car.display.set(seq[k], u < 1 ? this.dir() : 0);
        if (this.whisperAt >= 0 && u >= this.whisperAt) {
          this.whisperAt = -1;
          // 從背後（鏡頭的反方向）傳來
          sfx.whisperVoice(0.7, (Math.random() < 0.5 ? -1 : 1) * (0.4 + Math.random() * 0.4), false);
        }
        const sh = u < 0.08 ? (0.08 - u) * 0.25 : u > 0.92 ? (u - 0.92) * 0.25 : 0.003;
        this.camDy = (Math.random() - 0.5) * sh;
        this.drawScreen();
        if (u >= 1) {
          this.phase = 'arrive';
          this.t = 0;
          sfx.liftStop();
          sfx.elevatorDing();
          this.host.closeModal();
          p.frozen = true;
          this.pose0 = { x: p.x, z: p.z, yaw: p.yaw, pitch: p.pitch };
          this.updateObjective();
        }
        break;
      }
      case 'arrive': {
        // 站到門前、面向門（門到了下一層才開）
        const a = this.pose0!;
        const k = Math.min(1, this.t / ARRIVE_T);
        const e = k * k * (3 - 2 * k);
        const goal = car.frame.toWorld(CAR_STAND.lx, CAR_STAND.lz);
        p.x = a.x + (goal.x - a.x) * e;
        p.z = a.z + (goal.z - a.z) * e;
        let dy = (car.frame.yawOut - a.yaw) % (Math.PI * 2);
        if (dy > Math.PI) dy -= Math.PI * 2;
        if (dy < -Math.PI) dy += Math.PI * 2;
        p.yaw = a.yaw + dy * e;
        p.pitch = a.pitch * (1 - e);
        if (this.t > ARRIVE_T + 0.15) {
          this.phase = 'done';
          const l = car.frame.toLocal(p.x, p.z);
          this.host.arrive(this.dest, { lx: l.lx, lz: l.lz, yawRel: p.yaw - car.frame.yawOut, pitch: p.pitch });
        }
        break;
      }
      default:
        break;
    }
  }

  private startDrop(): void {
    this.dropT = 0;
    sfx.cableSnap();
    jolt(1);
    this.host.player.shake = 1;
    this.host.ui.subtitle('……！', '小穎', 1.2);
  }

  private updateDrop(dt: number): void {
    const t = (this.dropT += dt);
    const calm = settings.reduceFlicker ? 0.3 : 1;
    // 往下掉：風聲一下子變大，煞車之後慢慢回來
    sfx.liftRush(t < 0.95 ? Math.min(1, t / 0.2) : Math.max(0, 1 - (t - 0.95) / 0.8));
    if (t < 0.95) {
      this.camDy = (0.07 * Math.min(1, t / 0.15) + (Math.random() - 0.5) * 0.03) * calm * 3;
      if (Math.random() < 0.3) this.car.display.set(String(1 + Math.floor(Math.random() * 12)), this.dir());
      return;
    }
    if (!this.braked) {
      this.braked = true;
      sfx.brakeScreech();
      this.host.player.shake = 1;
      jolt(0.8);
    }
    const k = Math.max(0, 1 - (t - 0.95) / 1.2);
    this.camDy = (-0.12 * k + (Math.random() - 0.5) * 0.04 * k) * calm;
    if (t > 1.8 && !this.dropSaid) {
      this.dropSaid = true;
      this.host.ui.subtitle('……這棟樓，真的快撐不住了。', '小穎', 3);
    }
  }

  /** 途經的樓層（顯示用）：12 → 11 → 10 → 9、B1 → 1 */
  private floorSequence(from: number, to: number): string[] {
    const num = (n: number) => (n === 7 ? -1 : Number(LABEL[n - 1]));
    const a = num(from);
    const b = num(to);
    const st = b >= a ? 1 : -1;
    const out: string[] = [];
    for (let f = a; st > 0 ? f <= b : f >= b; f += st) if (f !== 0) out.push(f < 0 ? `B${-f}` : String(f));
    return out.length ? out : [LABEL[to - 1]];
  }

  // ───────────────────── 畫面 ─────────────────────
  private drawPanel(): void {
    drawCarPanel(this.car, LABEL[this.dest - 1]);
  }

  private drawService(): void {
    const { g, tex } = this.car.service;
    g.fillStyle = '#5a5e64';
    g.fillRect(0, 0, 48, 48);
    if (!this.serviceOpen) {
      g.fillStyle = '#6e737a';
      g.fillRect(2, 2, 44, 44);
      g.fillStyle = '#3a3d42';
      for (const [x, y] of [[5, 5], [41, 5], [5, 41], [41, 41]]) g.fillRect(x, y, 3, 3);
      g.fillStyle = '#2a2c30';
      g.font = 'bold 8px monospace';
      g.textBaseline = 'top';
      g.fillText('維修用', 12, 20);
    } else {
      g.fillStyle = '#121316';
      g.fillRect(3, 3, 42, 42);
      const lit = this.dest === 7;
      const flash = this.b1Flash > 0 && Math.floor(this.b1Flash * 8) % 2 === 0;
      g.fillStyle = lit ? '#7aff9a' : flash ? '#ff3b2f' : '#4a1a16';
      g.beginPath();
      g.arc(24, 22, 11, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = lit ? '#0a2a10' : '#e8d8d0';
      g.font = 'bold 10px monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('B1', 24, 23);
      g.textAlign = 'left';
      g.fillStyle = '#c8a050';
      g.font = '6px monospace';
      g.textBaseline = 'top';
      g.fillText('僅限1F轉乘', 8, 37);
    }
    tex.needsUpdate = true;
  }

  /** 螢幕：先放這層的績效考核表，再放下一層的介紹 */
  private drawScreen(): void {
    const u = this.phase === 'ride' ? this.t / this.rideT : 0;
    const slide = !this.info || (this.phase === 'ride' && u > 0.5) ? 'next' : 'review';
    const blink = Math.floor(this.t * 2) % 2;
    const key = `${slide}|${this.dest}|${blink}|${Math.floor(u * 40)}|${this.phase}`;
    if (key === this.shown) return;
    this.shown = key;
    const { g, tex } = this.car.screen;
    const W = 384;
    const H = 216;
    const B1 = this.dest === 7 && slide === 'next';
    g.fillStyle = B1 ? '#06140a' : '#0a1220';
    g.fillRect(0, 0, W, H);
    g.fillStyle = B1 ? '#103a1a' : '#16305a';
    g.fillRect(0, 0, W, 30);
    g.textBaseline = 'middle';
    g.font = 'bold 16px sans-serif';
    g.fillStyle = '#e8f4ff';
    const f = this.info!;
    if (slide === 'review') {
      g.fillText(`績效考核表　${f.name}`, 12, 16);
      const rows: Array<[boolean, string]> = [
        [f.stars[0], '完成本樓層'],
        [f.stars[1], `前離職者筆記　${f.notes}／${this.noteMax}`],
        [f.stars[2], `未被慰留　（被慰留 ${f.deaths} 次）`],
      ];
      g.font = 'bold 17px sans-serif';
      rows.forEach(([on, txt], i) => {
        const y = 52 + i * 30;
        g.fillStyle = on ? '#ffd040' : '#4a5468';
        g.fillText('★', 16, y);
        g.fillStyle = on ? '#e8f0ff' : '#8a94a8';
        g.fillText(txt, 42, y);
      });
      g.font = '15px sans-serif';
      g.fillStyle = '#9fd8ff';
      g.fillText(`用時 ${f.time}　擊倒 ${f.kills}　處決 ${f.executions}`, 16, 146);
      if (f.signature) {
        g.fillStyle = '#ffcf6a';
        g.fillText(`取得簽名：${f.signature}`, 16, 172);
      }
      const n = f.stars.filter(Boolean).length;
      g.save();
      g.translate(318, 150);
      g.rotate(-0.2);
      g.strokeStyle = '#ff4a3a';
      g.lineWidth = 3;
      g.strokeRect(-46, -16, 92, 32);
      g.fillStyle = '#ff4a3a';
      g.font = 'bold 16px sans-serif';
      g.textAlign = 'center';
      g.fillText(n === 3 ? '超出預期' : n === 2 ? '符合預期' : '待改進', 0, 1);
      g.restore();
      g.textAlign = 'left';
    } else {
      const n = this.dest;
      const intro = INTRO[n];
      g.fillText(B1 ? '下一站　??' : this.dir() > 0 ? '上樓　下一站' : '下一站', 12, 16);
      const [head, ...rest] = NAME[n - 1].split(' ');
      g.font = 'bold 34px sans-serif';
      g.fillStyle = B1 ? '#7aff9a' : '#ffffff';
      g.fillText(head, 16, 62);
      g.font = 'bold 18px sans-serif';
      g.fillStyle = B1 ? '#a8ffc0' : '#cfe4ff';
      g.fillText(rest.join(' '), 16 + head.length * 21, 66);
      if (intro) {
        g.font = '16px sans-serif';
        g.fillStyle = '#d8e4f4';
        g.fillText(intro.lines[0], 16, 106);
        g.fillText(intro.lines[1], 16, 132);
        g.fillStyle = blink ? '#ff6a4a' : '#ff9a7a';
        g.font = 'bold 15px sans-serif';
        g.fillText(`⚠ 注意：${intro.warn}`, 16, 168);
      }
    }
    g.fillStyle = '#1a2436';
    g.fillRect(12, 196, W - 24, 8);
    g.fillStyle = B1 ? '#7aff9a' : '#5fe0ff';
    g.fillRect(12, 196, (W - 24) * u, 8);
    g.font = '11px sans-serif';
    g.fillStyle = '#6a7a90';
    g.fillText(this.phase === 'opening' || this.phase === 'board' ? '請進入電梯' : !this.info ? '' : slide === 'review' ? '1／2' : '2／2', W - 40, 186);
    tex.needsUpdate = true;
  }
}

/**
 * 車廂裡的按鈕面板：12F 到 1F 每一層都有一顆（兩排、由上往下），最下面是開門／關門。
 * lit＝亮起來的那一層（要去的地方）；B1 不在這裡（藏在維修面板裡）
 */
export function drawCarPanel(car: ElevatorCar, lit: string | null): void {
  const { g, tex } = car.panel;
  const W = 96;
  const H = 192;
  g.fillStyle = '#2a2d33';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#1a1c20';
  g.fillRect(6, 6, W - 12, H - 12);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let f = 12; f >= 1; f--) {
    const i = 12 - f;
    const x = i % 2 === 0 ? 31 : 65;
    const y = 24 + Math.floor(i / 2) * 26;
    const on = lit === String(f);
    g.fillStyle = on ? '#ffcf6a' : '#5a5e66';
    g.beginPath();
    g.arc(x, y, 11, 0, Math.PI * 2);
    g.fill();
    if (on) {
      g.strokeStyle = '#fff0b0';
      g.lineWidth = 1.5;
      g.stroke();
    }
    g.fillStyle = on ? '#3a2400' : '#d8dce2';
    g.font = 'bold 12px monospace';
    g.fillText(String(f), x, y + 1);
  }
  g.fillStyle = '#4a4e56';
  g.fillRect(16, 170, 30, 14);
  g.fillRect(50, 170, 30, 14);
  g.fillStyle = '#d8dce2';
  g.font = 'bold 10px monospace';
  g.fillText('◀▶', 31, 177);
  g.fillText('▶◀', 65, 177);
  g.textAlign = 'left';
  tex.needsUpdate = true;
}

/** 還沒搭過的電梯：螢幕顯示待機畫面（到站的車廂顯示「這一層」） */
export function idleScreen(car: ElevatorCar, floor: number, arrived: boolean, setDisplay = true): void {
  const { g, tex } = car.screen;
  const W = 384;
  g.fillStyle = '#0a1220';
  g.fillRect(0, 0, W, 216);
  g.fillStyle = '#16305a';
  g.fillRect(0, 0, W, 30);
  g.textBaseline = 'middle';
  g.font = 'bold 16px sans-serif';
  g.fillStyle = '#e8f4ff';
  g.fillText('創AI 樓層導覽系統', 12, 16);
  const [head, ...rest] = (NAME[floor - 1] ?? '').split(' ');
  g.font = 'bold 34px sans-serif';
  g.fillStyle = '#ffffff';
  g.fillText(head ?? '', 16, 80);
  g.font = 'bold 18px sans-serif';
  g.fillStyle = '#cfe4ff';
  g.fillText(rest.join(' '), 16 + (head?.length ?? 0) * 21, 84);
  g.font = '15px sans-serif';
  g.fillStyle = '#9fd8ff';
  g.fillText(arrived ? '到了。祝您工作愉快。' : '本層電梯目前停用中（需主管簽核）', 16, 140);
  tex.needsUpdate = true;
  if (setDisplay) car.display.set(LABEL[floor - 1] ?? '', 0);
  drawCarPanel(car, null);
}
