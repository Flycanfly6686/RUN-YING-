// 過關的電梯：走到電梯前「叮」門打開 → 走進車廂 → 門關上 → 一路往下（螢幕：上一層的績效考核表 → 下一層介紹）
// → 到站「叮」、轉身面向門 → 直接換成下一層（門在下一層才滑開，中間沒有黑畫面）
// 車廂裡可以自由走動；西牆低處的維修面板藏著 B1 的按鈕（只有往 1F 的那一趟按得下去）
import { Game, type GameCallbacks, type Checkpoint, type FloorClearInfo } from '../game';
import { LevelElevator, CAR } from '../levels/levelElevator';
import type { Input } from '../input';
import type { UI } from '../ui';
import { sfx } from '../audio';
import { writeSave, type SaveData } from '../save';
import { settings } from '../settings';
import { jolt } from '../postfx';

/** 樓層表的顯示名稱（1＝12F … 7＝B1） */
const LABEL = ['12', '9', '7', '4', '2', '1', 'B1'];
const NAME = ['12F 開放辦公區', '9F 會議室層', '7F 檔案室', '4F 人資部', '2F 執行長室', '1F 大廳', 'B1 永久員工宿舍'];
/** 下一層介紹：說明兩行＋要小心的東西 */
const INTRO: Record<number, { lines: [string, string]; warn: string }> = {
  2: { lines: ['會議室一間接一間，會議永遠開不完。', '業務部的林經理還在等你上台簡報。'], warn: '林經理・業務・印表機頭・接線生' },
  3: { lines: ['一排排檔案櫃，燈很暗。', '有人在這裡把自己「歸檔」了。'], warn: '歸檔者・天花板上的東西' },
  4: { lines: ['人資部。香氛的味道。', '人資長在巡邏，打不死，碰到就會被慰留。'], warn: '人資長（躲櫃子）・接線生的尖叫' },
  5: { lines: ['執行長室在這一層。', '最後一個簽名在他手上。'], warn: '執行長・他的「團隊」・椅子' },
  6: { lines: ['大門就在眼前。', '人資長在大廳等你。'], warn: '人資長・你自己的決定' },
  7: { lines: ['這層樓不在樓層表上。', '所有人都在睡覺。不要吵醒他們。'], warn: '宿舍管理員・睡著的人・天花板' },
};

const CHECKPOINTS: Record<string, Checkpoint> = {
  hall: { x: 3.5, z: 6.6, yaw: 0 },
};

type Phase = 'opening' | 'board' | 'closing' | 'ride' | 'arrive' | 'done';
/** 開關門要幾秒 */
const DOOR_T = 1.1;
/** 搭多久（秒） */
const RIDE_T = 15;
/** 到站後轉身面向門要幾秒 */
const ARRIVE_T = 0.9;
/** 到站時站的位置：門正前方（離門 ARRIVE_DIST 公尺） */
export const ARRIVE_DIST = 1.15;
const ARRIVE_SPOT = { x: (CAR.x0 + CAR.x1) / 2, z: CAR.z1 + 0.06 - ARRIVE_DIST };

export interface RideInfo {
  /** 剛打完的那層（績效考核表） */
  from: FloorClearInfo;
  noteMax: number;
  /** 預定的下一層 */
  next: number;
  /** 帶到下一層的存檔（checkpoint 'next'） */
  carry: SaveData;
}

export class ElevatorRide extends Game {
  readonly floor = 0;
  readonly floorName = '電梯';
  readonly signatureName = '';
  protected readonly checkpoints = CHECKPOINTS;
  protected readonly noteIds: string[] = [];
  protected readonly startCheckpoint = 'hall';
  protected override darkAmbient = 0x3a3c44;
  protected override fogColor = 0x0a0b0e;
  protected override fogFar = 30;
  readonly lv: LevelElevator;
  private phase: Phase = 'opening';
  private t = 0;
  private inside = 0;
  private dest: number;
  private serviceOpen = false;
  private b1Flash = 0;
  private rumble = 0;
  private shown = '';
  /** 途中突然往下掉（行程的哪裡；-1＝這趟不會掉） */
  private dropAt = -1;
  private dropT = -1;
  private braked = false;
  private dropSaid = false;
  private carColor = 0xffffff;
  private arriveFrom: { x: number; z: number; yaw: number; pitch: number } | null = null;

  constructor(ui: UI, input: Input, cb: GameCallbacks, private ride: RideInfo) {
    super(ui, input, cb, new LevelElevator());
    this.lv = this.level as LevelElevator;
    this.dest = ride.next;
    this.lv.drawHallSign(ride.from.name);
    this.lv.display.set(LABEL[ride.from.floor - 1], 0);
    // 剛從上一層走過來：門還關著，「叮」一聲才打開
    this.lv.setDoors(0);
    this.drawPanel();
    this.drawService();
    this.buildInteractables();
  }

  /** 從上一層的存檔開始（不寫入存檔：存檔已經是下一層的入口） */
  begin(): void {
    const c = this.ride.carry;
    this.applyPlayer(c.player);
    this.flags = { ...c.flags };
    this.stats = { ...c.stats };
    this.stars = { ...(c.stars ?? {}) };
    this.playTime = c.playTimeSec;
    this.floorBase = { ...this.stats, time: this.playTime };
    this.setMode('dark');
    this.placePlayer(CHECKPOINTS.hall);
    this.ui.setViewmodel(this.player.weapons.length ? this.player.current : null);
    this.updateObjective();
    sfx.elevatorDing();
    this.drawScreen();
  }

  // 電梯裡不存檔；暫停選單的手動存檔存的是「下一層的入口」
  override saveCheckpoint(): boolean {
    return true;
  }
  override manualSave(slot: number): boolean {
    const d: SaveData = { ...this.ride.carry, slot, manual: true, savedAt: new Date().toISOString() };
    return writeSave(d);
  }

  private get nextAllowsB1(): boolean {
    return this.ride.next === 6;
  }

  private buildInteractables(): void {
    this.add({
      id: 'btn_next', x: CAR.x1 - 0.5, z: 3.1, r: 1.6,
      label: () => (this.phase === 'board' && this.inCar() ? `按下「${LABEL[this.dest - 1]}」關門` : null),
      act: () => this.close(),
    });
    this.add({
      id: 'btn_b1', x: CAR.x0 + 0.5, z: 3.3, r: 1.4,
      label: () => {
        if (this.phase === 'arrive' || this.phase === 'done' || this.dest === 7) return null;
        return this.serviceOpen ? '按下「B1」' : '撬開維修面板';
      },
      act: () => this.pressB1(),
    });
    this.add({
      id: 'monitor', x: 4, z: CAR.z0 + 0.6, r: 1.6,
      label: () => (this.phase === 'ride' || this.phase === 'closing' || this.phase === 'board' ? '看螢幕' : null),
      act: () => this.readScreen(),
    });
  }

  private inCar(): boolean {
    const p = this.player;
    return p.z < CAR.z1 - 0.25 && p.x > CAR.x0 && p.x < CAR.x1;
  }

  private close(): void {
    if (this.phase !== 'board') return;
    this.phase = 'closing';
    this.t = 0;
    sfx.elevatorDoor();
    this.lv.display.set(LABEL[this.ride.from.floor - 1], -1);
    this.drawPanel();
    this.updateObjective();
  }

  private pressB1(): void {
    if (!this.serviceOpen) {
      this.serviceOpen = true;
      sfx.ventOpen();
      this.drawService();
      this.ui.subtitle('面板後面……有一顆沒有標在樓層表上的按鈕。「B1」。', '小穎', 3.5);
      return;
    }
    if (!this.nextAllowsB1) {
      sfx.empty();
      this.b1Flash = 1.2;
      this.ui.subtitle('按了沒反應。旁邊的貼紙寫著：「B1　僅限 1F 轉乘」。', '小穎', 3.5);
      return;
    }
    this.dest = 7;
    sfx.blackout();
    this.ui.subtitle('「B1」亮了。燈閃了一下。', '小穎', 3);
    this.drawPanel();
    this.drawService();
    this.updateObjective();
    if (this.phase === 'board') this.close();
  }

  /** 把螢幕現在的內容放大來看（手機看得比較清楚） */
  private readScreen(): void {
    const f = this.ride.from;
    const star = (on: boolean) => (on ? '★' : '☆');
    const n = this.dest;
    const intro = INTRO[n];
    const body =
      `<b>績效考核表　${f.name}</b><br>` +
      `${star(f.stars[0])} 完成本樓層<br>` +
      `${star(f.stars[1])} 前離職者筆記 ${f.notes}／${this.ride.noteMax}<br>` +
      `${star(f.stars[2])} 未被慰留（被慰留 ${f.deaths} 次）<br>` +
      `用時 ${f.time}　擊倒 ${f.kills}　處決 ${f.executions}<br>` +
      (f.signature ? `取得簽名：${f.signature}<br>` : '') +
      `<br><b>下一站　${NAME[n - 1]}</b><br>` +
      (intro ? `${intro.lines[0]}<br>${intro.lines[1]}<br>注意：${intro.warn}` : '');
    this.closeNote = this.ui.showNote('電梯螢幕', '創AI 樓層導覽系統', body, this.onModalClosed);
  }

  protected updateObjective(): void {
    if (this.phase === 'board' || this.phase === 'opening') this.ui.objective(this.inCar() ? '電梯會自動關門（也可以按門旁的按鈕）' : '走進電梯');
    else if (this.phase === 'arrive' || this.phase === 'done') this.ui.objective(`到了：${NAME[this.dest - 1]}`);
    else this.ui.objective(`前往 ${NAME[this.dest - 1]}`);
  }

  protected objectiveTarget(): { x: number; y: number; z: number } | null {
    return (this.phase === 'board' || this.phase === 'opening') && !this.inCar() ? { x: 4, y: 1.2, z: 2.5 } : null;
  }

  protected override updateFloor(dt: number): void {
    this.t += dt;
    this.b1Flash = Math.max(0, this.b1Flash - dt);
    if (this.b1Flash > 0) this.drawService();
    const L = this.lv;
    switch (this.phase) {
      case 'opening': {
        const u = Math.min(1, Math.max(0, (this.t - 0.4) / DOOR_T));
        if (this.t >= 0.4 && this.t - dt < 0.4) sfx.elevatorDoor();
        L.setDoors(u);
        if (u >= 1) {
          this.phase = 'board';
          this.t = 0;
          this.updateObjective();
        }
        break;
      }
      case 'board': {
        const was = this.inside > 0;
        this.inside = this.inCar() ? this.inside + dt : 0;
        if (was !== this.inside > 0) this.updateObjective();
        // 進到車廂裡站一下就自動關門
        if (this.inside > 2.6) this.close();
        break;
      }
      case 'closing': {
        const u = Math.min(1, this.t / DOOR_T);
        L.setDoors(1 - u);
        // 人還卡在門口：先把他推進來
        if (this.player.z > CAR.z1 - 0.3) this.player.z = CAR.z1 - 0.3;
        if (u >= 1) {
          this.phase = 'ride';
          this.t = 0;
          // 這棟樓撐不住了：去 4F、B1 一定會、其他三成機率，途中突然往下掉一段再緊急煞車
          this.dropAt = this.dest === 4 || this.dest === 7 || Math.random() < 0.3 ? 0.3 + Math.random() * 0.25 : -1;
          this.updateObjective();
        }
        break;
      }
      case 'ride': {
        const u = Math.min(1, this.t / RIDE_T);
        if (this.dropAt >= 0 && this.dropT < 0 && u >= this.dropAt) this.startDrop();
        if (this.dropT >= 0 && this.dropT < 2.4) {
          this.updateDrop(dt);
          break;
        }
        // 樓層顯示一格一格往下數
        const from = this.ride.from.floor;
        const seq = this.floorSequence(from, this.dest);
        const k = Math.min(seq.length - 1, Math.floor(u * seq.length));
        L.display.set(seq[k], u < 1 ? -1 : 0);
        // 輕微晃動＋低沉的運轉聲
        this.rumble -= dt;
        if (this.rumble <= 0) {
          sfx.elevatorHum();
          this.rumble = 2.2;
        }
        const sh = u < 0.08 ? (0.08 - u) * 0.25 : u > 0.92 ? (u - 0.92) * 0.25 : 0.003;
        this.camera.position.y += (Math.random() - 0.5) * sh;
        // B1：燈閃
        L.carLight.intensity = this.dest === 7 && Math.random() < 0.04 ? 0.2 : 1.4;
        this.drawScreen();
        if (u >= 1) {
          this.phase = 'arrive';
          this.t = 0;
          sfx.elevatorDing();
          if (this.dropT >= 0) L.carLight.color.setHex(this.carColor);
          L.drawHallSign(NAME[this.dest - 1]);
          if (this.dest === 7) L.hallLight.color.setHex(0x7aff9a);
          this.updateObjective();
          // 到站：站到門前、面向門（門不在這裡開，到了下一層才開）
          this.player.frozen = true;
          this.closeModal();
          this.arriveFrom = { x: this.player.x, z: this.player.z, yaw: this.player.yaw, pitch: this.player.pitch };
        }
        break;
      }
      case 'arrive': {
        const a = this.arriveFrom!;
        const k = Math.min(1, this.t / ARRIVE_T);
        const e = k * k * (3 - 2 * k);
        const p = this.player;
        p.x = a.x + (ARRIVE_SPOT.x - a.x) * e;
        p.z = a.z + (ARRIVE_SPOT.z - a.z) * e;
        let dy = (Math.PI - a.yaw) % (Math.PI * 2);
        if (dy > Math.PI) dy -= Math.PI * 2;
        if (dy < -Math.PI) dy += Math.PI * 2;
        p.yaw = a.yaw + dy * e;
        p.pitch = a.pitch * (1 - e);
        if (this.t > ARRIVE_T + 0.15) {
          this.phase = 'done';
          this.finish();
        }
        break;
      }
      default:
        break;
    }
  }

  /** 鋼索斷了一下：燈全滅、整台往下掉 */
  private startDrop(): void {
    this.dropT = 0;
    this.carColor = this.lv.carLight.color.getHex();
    sfx.cableSnap();
    jolt(1);
    this.player.shake = 1;
    this.ui.subtitle('……！', '小穎', 1.2);
  }

  private updateDrop(dt: number): void {
    const L = this.lv;
    const t = (this.dropT += dt);
    const calm = settings.reduceFlicker ? 0.3 : 1;
    if (t < 0.95) {
      // 自由落體：人有點飄起來，燈一閃一閃，樓層亂跳
      this.camera.position.y += (0.07 * Math.min(1, t / 0.15) + (Math.random() - 0.5) * 0.03) * calm;
      L.carLight.intensity = settings.reduceFlicker ? 0.15 : Math.random() < 0.25 ? 0.6 : 0;
      if (Math.random() < 0.3) L.display.set(String(1 + Math.floor(Math.random() * 12)), -1);
      return;
    }
    if (!this.braked) {
      // 緊急煞車：刺耳的摩擦聲，整台重重一頓
      this.braked = true;
      sfx.brakeScreech();
      this.player.shake = 1;
      jolt(0.8);
    }
    const k = Math.max(0, 1 - (t - 0.95) / 1.2);
    this.camera.position.y += (-0.12 * k + (Math.random() - 0.5) * 0.04 * k) * calm;
    L.carLight.color.setHex(0xff3322);
    L.carLight.intensity = 0.9;
    if (t > 1.8 && !this.dropSaid) {
      this.dropSaid = true;
      this.ui.subtitle('……這棟樓，真的快撐不住了。', '小穎', 3);
    }
  }

  /** 途經的樓層（顯示用）：12 → 11 → 10 → 9 */
  private floorSequence(from: number, to: number): string[] {
    const num = (n: number) => (n === 7 ? -1 : Number(LABEL[n - 1]));
    const a = num(from);
    const b = num(to);
    const out: string[] = [];
    for (let f = a; f >= b; f--) if (f !== 0) out.push(f < 0 ? `B${-f}` : String(f));
    return out.length ? out : [LABEL[to - 1]];
  }

  private finish(): void {
    const carry: SaveData = JSON.parse(JSON.stringify(this.ride.carry));
    carry.player = this.buildSave('next').player;
    carry.level = this.dest;
    carry.checkpoint = 'next';
    if (this.dest === 7) {
      // 去 B1：回來時從 1F 開頭開始
      const back: SaveData = JSON.parse(JSON.stringify(carry));
      back.level = 6;
      carry.returnTo = back;
    }
    this.cb.onRideEnd?.(this.dest, carry);
  }

  // ───────────────────── 畫面 ─────────────────────
  private drawPanel(): void {
    const { g, tex } = this.lv.panel;
    g.fillStyle = '#2a2d33';
    g.fillRect(0, 0, 64, 128);
    g.fillStyle = '#1a1c20';
    g.fillRect(4, 4, 56, 120);
    const floors = [1, 2, 3, 4, 5, 6];
    floors.forEach((f, i) => {
      const x = i % 2 === 0 ? 10 : 34;
      const y = 10 + Math.floor(i / 2) * 26;
      const lit = f === this.dest || (this.phase !== 'board' && f === this.dest);
      g.fillStyle = lit ? '#ffcf6a' : '#5a5e66';
      g.beginPath();
      g.arc(x + 10, y + 10, 10, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = lit ? '#3a2400' : '#d8dce2';
      g.font = 'bold 11px monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(LABEL[f - 1], x + 10, y + 11);
    });
    // 開／關
    g.fillStyle = '#4a4e56';
    g.fillRect(10, 92, 20, 16);
    g.fillRect(34, 92, 20, 16);
    g.fillStyle = '#d8dce2';
    g.fillText('◀▶', 20, 100);
    g.fillText('▶◀', 44, 100);
    g.textAlign = 'left';
    tex.needsUpdate = true;
  }

  private drawService(): void {
    const { g, tex } = this.lv.service;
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

  /** 螢幕：先放上一層的績效考核表，再放下一層的介紹 */
  private drawScreen(): void {
    const u = this.phase === 'ride' ? this.t / RIDE_T : 0;
    const slide = this.phase === 'ride' && u > 0.5 ? 'next' : 'review';
    const blink = Math.floor(this.t * 2) % 2;
    const key = `${slide}|${this.dest}|${blink}|${Math.floor(u * 40)}`;
    if (key === this.shown) return;
    this.shown = key;
    const { g, tex } = this.lv.screen;
    const W = 384;
    const H = 216;
    const B1 = this.dest === 7 && slide === 'next';
    g.fillStyle = B1 ? '#06140a' : '#0a1220';
    g.fillRect(0, 0, W, H);
    // 標題列
    g.fillStyle = B1 ? '#103a1a' : '#16305a';
    g.fillRect(0, 0, W, 30);
    g.textBaseline = 'middle';
    g.font = 'bold 16px sans-serif';
    g.fillStyle = '#e8f4ff';
    const f = this.ride.from;
    if (slide === 'review') {
      g.fillText(`績效考核表　${f.name}`, 12, 16);
      const rows: Array<[boolean, string]> = [
        [f.stars[0], '完成本樓層'],
        [f.stars[1], `前離職者筆記　${f.notes}／${this.ride.noteMax}`],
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
      // 評等章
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
      g.fillText(B1 ? '下一站　??' : '下一站', 12, 16);
      g.font = 'bold 34px sans-serif';
      g.fillStyle = B1 ? '#7aff9a' : '#ffffff';
      g.fillText(NAME[n - 1].split(' ')[0], 16, 62);
      g.font = 'bold 18px sans-serif';
      g.fillStyle = B1 ? '#a8ffc0' : '#cfe4ff';
      g.fillText(NAME[n - 1].split(' ').slice(1).join(' '), 16 + (NAME[n - 1].split(' ')[0].length * 21), 66);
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
    // 底下的進度條（往下一層的路程）
    g.fillStyle = '#1a2436';
    g.fillRect(12, 196, W - 24, 8);
    g.fillStyle = B1 ? '#7aff9a' : '#5fe0ff';
    g.fillRect(12, 196, (W - 24) * u, 8);
    g.font = '11px sans-serif';
    g.fillStyle = '#6a7a90';
    g.fillText(this.phase === 'board' ? '請進入電梯' : slide === 'review' ? '1／2' : '2／2', W - 40, 186);
    tex.needsUpdate = true;
  }

  protected override updateFloorEffects(_dt: number): void {
    if (this.phase === 'opening' || this.phase === 'board' || this.phase === 'closing') this.drawScreen();
  }
}
