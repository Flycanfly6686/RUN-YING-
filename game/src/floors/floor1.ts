// 1F 大廳：人資長開條件 → 結局 A 下班／B 被慰留／C 最後一次打卡（15 張筆記）（劇情文件 §5）
import * as THREE from 'three';
import { Game, type GameCallbacks, type Checkpoint, wait } from '../game';
import { Level1, BADGES, BALCONY_Y } from '../levels/level1';
import type { Enemy } from '../enemy';
import { jolt } from '../postfx';
import { animateSignage, signageOff } from '../lobby';
import type { SaveData } from '../save';
import { HRChief } from '../enemies';
import type { Input } from '../input';
import type { UI } from '../ui';
import { sfx } from '../audio';
import { tex } from '../textures';
import { profile, saveProfile } from '../save';

const CHECKPOINTS: Record<string, Checkpoint> = {
  l6_start: { x: 3.5, z: 3.5, yaw: Math.PI },
  l6_clock: { x: 14.5, z: 16.3, yaw: 0 },
  /** 從 B1 搭貨梯回來 */
  l6_elevator: { x: 23.25, z: 9.3, yaw: Math.PI },
};

export class Floor1 extends Game {
  readonly floor = 6;
  readonly floorName = '1F 大廳';
  readonly signatureName = '';
  protected readonly checkpoints = CHECKPOINTS;
  protected readonly noteIds: string[] = [];
  protected readonly startCheckpoint = 'l6_start';
  protected override darkAmbient = 0x5a4a30;
  protected override fogColor = 0x0c0904;
  protected override fogFar = 24;
  readonly lv: Level1;
  readonly hr: HRChief;
  private clockGlow = new THREE.PointLight(0xffe08a, 0, 7, 1.3);
  private outside = new THREE.PointLight(0xfff0d0, 0, 14, 1.1);
  private ended = false;
  /** 門外的雨（線段） */
  private rain: THREE.LineSegments;
  private rainY: Float32Array;
  /** 大廳音樂：音符索引、下一個音的時間 */
  private musicI = 0;
  private musicT = 1.5;
  private elevBusy = false;
  private lamps: THREE.PointLight[] = [];
  /** B1 的主機被關掉了：大廳全黑、人資長不見了（結局 D） */
  private lobbyOff = false;
  /** 二樓走道上的人：一直看著你；你不看的時候會多一個；走上去就全部不見了 */
  private watchers: Enemy[] = [];
  private watchAway = 0;
  private watchFlicker = -1;
  private lampBase: number[] = [];

  constructor(ui: UI, input: Input, cb: GameCallbacks) {
    super(ui, input, cb, new Level1());
    const lv = (this.lv = this.level as Level1);
    for (const [x, z, c, i] of [
      [3, 3, 0x4dff88, 1.2],
      [7, 10, 0xffd890, 1.3],
      [22, 10, 0xffd890, 1.3],
      [7, 18, 0xffd890, 1.3],
      [22, 18, 0xffd890, 1.3],
      [14.5, 9, 0xffe6b0, 1.4],
    ] as Array<[number, number, number, number]>) {
      const l = new THREE.PointLight(c, i, 11, 1.3);
      l.position.set(x, 2.5, z);
      this.scene.add(l);
      this.lamps.push(l);
    }
    this.clockGlow.position.set(14.5, 1.6, 15.6);
    this.scene.add(this.clockGlow);
    this.outside.position.set(14.5, 2, 23);
    this.scene.add(this.outside);
    lv.clockAt(...lv.mark('k'));
    lv.exitAt(14.5, 20.5);
    // 大門：玻璃
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(3, 2.6), lv.glassMat);
    glass.position.set(14.5, 1.3, 21.5);
    this.scene.add(glass);
    const [hx, hz] = lv.mark('h');
    this.hr = this.addCustomEnemy(new HRChief('l6_hr', hx, hz));
    this.hr.hrMode = 'watch';
    this.hr.hostile = false;
    // 二樓走道：一排人站在欄杆邊往下看（一開始 4 個，最多 7 個）
    [9.8, 11.2, 12.6, 14.0, 15.4, 16.8, 18.2].forEach((z, i) => {
      const e = this.addEnemy({ id: `l6_watch${i}`, seatX: 2.5, seatZ: z, dir: 1, outfit: 3 + i, aggro: 0, leash: false });
      e.y = e.homeY = BALCONY_Y;
      e.standIdle = true;
      e.hostile = false;
      e.hittable = false;
      e.glowEyes = true;
      e.mesh.visible = i === 1 || i === 3 || i === 4 || i === 6;
      this.watchers.push(e);
    });
    this.addProp(tex.card, 14.5, 0.78, 9.6, 0.25);
    // 門外的路燈＋雨
    const street = new THREE.PointLight(0x9fb4ff, 0.9, 8, 1.3);
    street.position.set(14.5, 2.6, 23.6);
    this.scene.add(street);
    const N = 160;
    const pos = new Float32Array(N * 6);
    this.rainY = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const x = 10.1 + Math.random() * 8.8;
      const z = 22.05 + Math.random() * 2.9;
      pos.set([x, 0, z, x - 0.02, 0, z], i * 6);
      this.rainY[i] = Math.random() * 3;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rain = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0x9fb4d8, transparent: true, opacity: 0.55 }));
    this.rain.frustumCulled = false;
    this.scene.add(this.rain);
    this.level.setDoorLocked('exit', true);
    this.buildInteractables();
    this.addStash('l6_stash', this.lv.stashNotes[0], '大廳的夜班保全', '保全（識別證掉在睡袋旁邊）',
      '大廳的音樂一直在播。同一首。我數了三千多遍。<br>' +
      '門是開的。我出去過一次。外面的街一直是同一個晚上、同一場雨，走到底又回到這扇門。<br>' +
      '所以我爬進牆裡。至少這裡聽不到音樂。<br><br>' +
      '<b>電梯有時候會自己往下走。不要跟著它下去。</b>',
      [['armor', 8.6, 2.4], ['medkit', 13.5, 4.5]]);
  }

  private allNotes(): boolean {
    return this.notesTotal() >= 15;
  }

  private buildInteractables(): void {
    const t = this.triggers;
    this.add({
      id: 'clock', x: 14.5, z: 15.5, r: 1.6,
      label: () => (this.lobbyOff ? null : t.has('l6_refused') && this.allNotes() ? '最後一次打卡' : '打卡'),
      act: () => {
        if (t.has('l6_refused') && this.allNotes()) return void this.ending('C');
        this.clockIn('l6_clock');
      },
    });
    this.add({
      id: 'patrol_log', x: 1.6, z: 9.9, y: BALCONY_Y, r: 1.5,
      label: () => '閱讀 保全的巡邏紀錄',
      act: () => this.openNote('巡邏紀錄（夜班）', '1F 保全',
        '02:10　大廳無異狀。<br>02:40　二樓走道有人站著，往下看。<br>03:10　二樓走道有人站著，往下看。人數：4。<br>' +
        '03:40　人數：6。<br>04:10　<b>大廳的設計圖上，沒有二樓走道。</b><br>04:40　人數：7。其中一個是我。'),
    });
    this.add({
      id: 'reception', x: 14.5, z: 8.5, r: 1.8,
      label: () => '櫃台',
      act: () => this.openNote('櫃台的訪客登記簿', '1F 櫃台',
        '訪客：（空白）<br>離開時間：（空白）<br><br>這本登記簿從開幕到現在，<b>沒有任何一個人簽過「離開時間」。</b>'),
    });
    this.add({
      id: 'hr', x: 14.5, z: 18.6, r: 2.2,
      label: () => (t.has('l6_offer') ? null : '人資長'),
      act: () => void this.offer(),
    });
    // 右邊那台：故障中
    let brokenPress = 0;
    this.add({
      id: 'elevator_broken', x: 25, z: 7.9, r: 1.2,
      label: () => (this.trip ? null : '電梯（故障中）'),
      act: () => {
        sfx.empty();
        brokenPress++;
        const lines = ['門上貼著「故障中，請改搭左側電梯」。按了也沒反應。', '……還是沒反應。', '門縫裡好像有風吹出來。往下吹。'];
        this.ui.subtitle(lines[Math.min(lines.length - 1, brokenPress - 1)], '小穎', 3);
      },
    });
    const liftAt = this.lv.liftCar ? this.lv.liftCar.frame.toWorld(0, 0.8) : { x: 23.25, z: 8.2 };
    this.add({
      id: 'elevator_b1', ...liftAt, r: 1.6,
      label: () => (t.has('l6_elev') && !this.elevBusy && !t.has('l6_b1') && !this.cutscene && !this.trip ? '按電梯（B1）' : null),
      act: () => this.callLift(),
    });
    this.add({
      id: 'badges', x: BADGES[0], z: BADGES[1], r: 1.4,
      label: () => (this.cutscene ? null : '地上的識別證'),
      act: () => this.openNote('門口的識別證', '1F 大門前',
        '十四張識別證，掉在門口。<br>掛繩都是被扯斷的。<br><br>照片的位置全部是空白的，<br>名字也被磨掉了。<br><br>最上面那一張，還是新的。'),
    });
    this.add({
      id: 'exit', x: 14.5, z: 20.6, r: 1.8,
      label: () => (this.level.lockedDoors.has('exit') ? '大門' : null),
      act: () => this.ui.subtitle('（門鎖著。人資長站在門前。）', '小穎', 3),
    });
  }

  protected override onFloorStart(): void {
    this.ui.floorCard('1F', '大廳');
    setTimeout(() => this.ui.subtitle('……1 樓。大廳的燈是亮的。', '小穎', 4), 1500);
    setTimeout(() => this.ui.subtitle('大門就在前面。門前站著一個人。', '小穎', 4), 5500);
  }

  private async offer(): Promise<void> {
    if (this.cutscene || this.triggers.has('l6_offer')) return;
    this.triggers.add('l6_offer');
    this.cutscene = true;
    const p = this.player;
    p.frozen = true;
    p.yaw = Math.atan2(-(this.hr.x - p.x), -(this.hr.z - p.z));
    p.pitch = 0;
    const lines: Array<[string, number]> = [
      ['辛苦了，小穎。真的。', 2600],
      ['五個簽名都拿到了。我們從來沒遇過像你這麼認真的員工。', 3600],
      ['所以，我想跟你談一個條件。', 2600],
    ];
    for (const [l, ms] of lines) {
      this.ui.subtitle(l, '人資長', ms / 1000);
      await wait(ms);
    }
    this.cutscene = false;
    p.frozen = false;
    this.input.clear();
    this.cb.setCursor?.(true);
    this.cursorFree = true;
    this.closeNote = this.ui.showChoice(
      '人資長的條件',
      '人資長',
      '調薪 30%。彈性工時。<br>員工旅遊——這次不會取消。<br>你的位子，我們一直幫你留著。<br><br><b>你只要在這裡簽名。</b>',
      [
        { label: '接受條件（留任）', action: () => void this.ending('B') },
        { label: '拒絕', action: () => void this.refuse() },
      ],
      this.onModalClosed,
    );
  }

  private async refuse(): Promise<void> {
    this.triggers.add('l6_refused');
    this.cutscene = true;
    this.ui.subtitle('……是嗎。', '人資長', 2.5);
    await wait(2200);
    this.ui.subtitle('那，路上小心。', '人資長', 2.5);
    await wait(1800);
    sfx.glitch();
    this.hr.remove();
    this.level.setDoorLocked('exit', false);
    sfx.doorUnlock();
    this.outside.intensity = 3;
    this.cutscene = false;
    await wait(800);
    sfx.notify();
    this.ui.subtitle('感謝您的服務。祝您有美好的一天。', '小創', 4);
    if (this.allNotes()) {
      await wait(4200);
      this.clockGlow.intensity = 3;
      sfx.chime();
      this.ui.subtitle('（大廳中央的打卡鐘，亮了起來。……十五張筆記在口袋裡發燙。）', '', 5);
    }
    this.updateObjective();
  }

  private async ending(e: 'A' | 'B' | 'C' | 'D'): Promise<void> {
    if (this.ended) return;
    this.ended = true;
    this.cutscene = true;
    this.player.frozen = true;
    this.input.clear();
    if (e === 'C') {
      sfx.beep();
      this.ui.stampFx('最後一次打卡');
      await wait(1500);
    }
    if (e === 'B') sfx.scare();
    await this.ui.fade(true, 1600);
    profile.cleared = true;
    saveProfile();
    this.cb.onEnding?.(e, this.buildSave('end'));
    await this.ui.fade(false, 10);
  }

  protected updateObjective(): void {
    const t = this.triggers;
    if (this.lobbyOff) return this.ui.objective('離開大樓');
    if (!t.has('l6_offer')) this.ui.objective('走向大門');
    else if (!t.has('l6_refused')) this.ui.objective('……');
    else if (this.allNotes()) this.ui.objective('離開大樓（或者，最後一次打卡）');
    else this.ui.objective('離開大樓');
  }

  protected objectiveTarget(): { x: number; y: number; z: number } | null {
    const t = this.triggers;
    if (this.lobbyOff) return { x: 14.5, y: 1.6, z: 23 };
    if (!t.has('l6_offer')) return { x: 14.5, y: 2.4, z: 19.5 };
    if (t.has('l6_refused')) return { x: 14.5, y: 1.6, z: 23 };
    return null;
  }

  protected override onLoaded(_d: SaveData): void {
    if (this.triggers.has('l6_elev')) this.lv.elevator.set('B1', -1);
    if (this.triggers.has('l6_b1')) this.lv.elevator.set('1', 0);
    if (this.flags.b1_unplugged) this.lobbyDead();
    if (this.triggers.has('l6_watchers')) for (const e of this.watchers) e.mesh.visible = false;
  }

  /** 二樓走道上的人：臉一直朝著你；你看別的地方一陣子，再看回來就多一個 */
  private updateWatchers(dt: number): void {
    const p = this.player;
    if (this.watchFlicker >= 0) {
      this.watchFlicker += dt;
      const on = this.watchFlicker > 0.45 || (this.watchFlicker > 0.12 && this.watchFlicker < 0.2);
      this.lamps.forEach((l, i) => (l.intensity = on ? this.lampBase[i] : 0.02));
      if (this.watchFlicker > 0.12) for (const e of this.watchers) e.mesh.visible = false;
      if (this.watchFlicker > 0.45) this.watchFlicker = -1;
      return;
    }
    if (this.triggers.has('l6_watchers') || this.lobbyOff) return;
    for (const e of this.watchers) {
      const dx = p.x - e.x;
      const dz = p.z - e.z;
      const d = Math.hypot(dx, dz) || 1;
      e.faceX = dx / d;
      e.faceZ = dz / d;
    }
    // 走上樓梯：燈一閃，全部不見
    if (p.y > 2.1) {
      this.triggers.add('l6_watchers');
      this.lampBase = this.lamps.map((l) => l.intensity);
      this.watchFlicker = 0;
      sfx.blackout();
      jolt(1);
      setTimeout(() => this.ui.subtitle('……剛剛站在那裡的人呢？', '小穎', 3.5), 900);
      return;
    }
    // 沒在看走道（走道中點不在視線前方）
    const f = p.forward();
    const bx = 2 - p.x;
    const bz = 14.5 - p.z;
    const bd = Math.hypot(bx, bz) || 1;
    const looking = (bx * f.x + bz * f.z) / bd > 0.55;
    if (looking) {
      this.watchAway = 0;
      return;
    }
    // 背對走道 4 秒：趁你沒看的時候多站一個人（轉回去就看得到）
    this.watchAway += dt;
    if (this.watchAway > 4 && this.watchAway - dt <= 4) {
      const next = [0, 5, 2].map((i) => this.watchers[i]).find((e) => !e.mesh.visible);
      if (next) {
        next.mesh.visible = true;
        sfx.glitch();
      }
    }
  }

  protected override clockMinutes(): number {
    return 287;
  }

  // ───────────────────── 大廳的演出 ─────────────────────
  protected override updateFloorEffects(dt: number): void {
    if (!this.lobbyOff) animateSignage(dt);
    this.updateWatchers(dt);
    this.updateRain(dt);
    this.updateMusic(dt);
  }

  private updateRain(dt: number): void {
    const pos = this.rain.geometry.getAttribute('position') as THREE.BufferAttribute;
    const a = pos.array as Float32Array;
    for (let i = 0; i < this.rainY.length; i++) {
      let y = this.rainY[i] - dt * 9;
      if (y < 0) y += 3;
      this.rainY[i] = y;
      a[i * 6 + 1] = y + 0.28;
      a[i * 6 + 4] = y;
    }
    pos.needsUpdate = true;
    const p = this.player;
    const d = Math.hypot(p.x - 14.5, p.z - 22.5);
    sfx.rainLevel(Math.max(0.12, 1 - d / 18), this.level.lockedDoors.has('exit'));
  }

  /** 輕柔的大廳音樂；越靠近人資長越走音，談條件時突然停掉 */
  private static readonly MELODY = [4, 7, 9, 7, 4, 2, 0, 2, 4, 4, 7, 4, 2, 0, -3, 0, 4, 7, 12, 11, 9, 7, 4, 2, 0, 2, 4, 2, 0, -3, -5, -3];
  private static readonly BASS = [0, -3, -7, -5, 0, -3, -5, -8];
  private updateMusic(dt: number): void {
    if (this.triggers.has('l6_offer') || this.ended || this.lobbyOff) return;
    this.musicT -= dt;
    if (this.musicT > 0) return;
    const p = this.player;
    const warp = Math.max(0, Math.min(1, (p.z - 9) / 8));
    this.musicT = 0.42 * (1 + warp * 0.35);
    const i = this.musicI++;
    const m = Floor1.MELODY;
    // 越靠近大門，越常漏掉音
    if (warp > 0.4 && Math.random() < warp * 0.25) return;
    const wob = 1 + warp * 0.05 * Math.sin(this.playTime * 1.7) - warp * 0.03;
    const f = (n: number) => 261.63 * Math.pow(2, n / 12) * wob;
    sfx.musicNote(f(m[i % m.length]), 0.5, 0.035);
    if (i % 4 === 0) sfx.musicNote(f(Floor1.BASS[Math.floor(i / 4) % Floor1.BASS.length] - 24), 1.4, 0.04);
  }

  /** 電梯自己從 12 樓降下來，「叮」，門沒有開，裡面有人在敲 */
  /** 搭電梯下 B1：大廳左邊那台的門打開，走進去搭（跟過關的電梯一樣，不轉場） */
  private callLift(): void {
    const car = this.lv.liftCar;
    if (!car) return void this.goB1();
    this.ui.subtitle('門開了。裡面沒有人。', '小穎', 2.2);
    this.startTrip(car, { from: 6, next: 7, rideT: 8 }, (_dest, pose) => {
      // 帶著 1F 現在的存檔（回來時還原）
      const back = this.buildSave('l6_elevator');
      const carry = this.buildSave('next');
      carry.returnTo = back;
      carry.level = 7;
      this.cb.onSwitchFloor?.(7, carry, pose);
    });
  }

  /** 搭電梯下 B1（地圖上沒有車廂時的舊做法）：帶著 1F 現在的存檔（回來時還原） */
  private async goB1(): Promise<void> {
    if (this.cutscene) return;
    this.cutscene = true;
    this.player.frozen = true;
    sfx.elevatorDing();
    this.ui.subtitle('門開了。裡面沒有人。', '小穎', 2.2);
    await wait(1600);
    const back = this.buildSave('l6_elevator');
    const carry = this.buildSave('next');
    carry.returnTo = back;
    carry.level = 7;
    this.cb.onSwitchFloor?.(7, carry);
  }

  /** B1 的主機關掉之後：燈全熄、人資長不見、大門開著 */
  private lobbyDead(): void {
    this.lobbyOff = true;
    if (this.hr.alive) this.hr.remove();
    for (const e of this.watchers) e.mesh.visible = false;
    this.darkAmbient = 0x16140f;
    this.setMode('dark');
    for (const l of this.lamps) l.intensity = 0.06;
    this.clockGlow.intensity = 0;
    this.outside.intensity = 2;
    signageOff();
    this.level.setDoorLocked('exit', false);
    setTimeout(() => this.ui.subtitle('……大廳的燈，全部熄了。', '小穎', 3.5), 1200);
    setTimeout(() => this.ui.subtitle('人資長不見了。大門開著。', '小穎', 3.5), 5000);
    this.updateObjective();
  }

  private async elevatorEvent(): Promise<void> {
    this.elevBusy = true;
    this.triggers.add('l6_elev');
    const d = this.lv.elevator;
    for (const f of ['12', '9', '7', '4', '2']) {
      d.set(f, -1);
      await wait(850);
    }
    d.set('1', 0);
    sfx.elevatorDing();
    await wait(1800);
    this.ui.subtitle('……門沒有開。', '小穎', 2.5);
    await wait(1400);
    for (let k = 0; k < 3; k++) {
      sfx.cabinetKnock(0.9);
      await wait(380);
    }
    await wait(1600);
    d.set('B1', -1);
    sfx.glitch();
    await wait(1200);
    this.ui.subtitle('……這棟樓，有地下室嗎？', '小穎', 3);
  }

  protected override updateFloor(): void {
    const p = this.player;
    const t = this.triggers;
    if (this.lobbyOff) {
      if (p.z > 21.6) void this.ending('D');
      return;
    }
    if (!this.elevBusy && !t.has('l6_elev') && !this.cutscene && Math.hypot(p.x - 23.25, p.z - 8.5) < 5.5) void this.elevatorEvent();
    if (!t.has('l6_offer') && p.z > 16.5 && Math.abs(p.x - 14.5) < 6) void this.offer();
    if (t.has('l6_refused') && p.z > 21.6) void this.ending('A');
  }
}

