// B1 永久員工宿舍（隱藏樓層）：潛行——別吵醒睡著的人；小頭目宿舍管理員；主機（結局 D 的條件）
import * as THREE from 'three';
import { Game, type GameCallbacks, type Checkpoint, wait } from '../game';
import { LevelB1, type Bed } from '../levels/levelB1';
import type { Enemy } from '../enemy';
import { MatronBoss } from '../boss';
import { CeilingCrawler } from '../horrors';
import { CHAR } from '../sprites';
import type { Input } from '../input';
import type { UI } from '../ui';
import { sfx } from '../audio';
import { settings } from '../settings';
import { SHOP_2F } from '../upgrades';
import type { SaveData } from '../save';

const CHECKPOINTS: Record<string, Checkpoint> = {
  l7_start: { x: 3.5, z: 4.5, yaw: -Math.PI / 2 },
  l7_clock_1: { x: 30.5, z: 2.4, yaw: Math.PI },
  l7_clock_2: { x: 3.4, z: 22.5, yaw: -Math.PI / 2 },
  l7_boss: { x: 9.5, z: 23.5, yaw: -Math.PI / 2 },
};

/** 走多近會吵醒（公尺，量到床的中心） */
const WAKE_NEAR = 1.7;
/** 手電筒照臉多久會醒（秒） */
const WAKE_LIT = 1.3;
/** 槍聲吵醒的範圍 */
const WAKE_GUN = 8;

interface Sleeper {
  bed: Bed;
  e: Enemy;
  body: THREE.Group;
  head: THREE.Mesh;
  eyes: THREE.Mesh;
  lit: number;
  /** 還在睡 */
  asleep: boolean;
  /** 倒數幾秒後醒來（-1＝沒有要醒） */
  wakeIn: number;
  /** 管理員室裡的床（只會被搖鈴叫醒） */
  boss: boolean;
}

export class FloorB1 extends Game {
  readonly floor = 7;
  readonly floorName = 'B1 永久員工宿舍';
  readonly signatureName = '';
  protected readonly checkpoints = CHECKPOINTS;
  protected readonly noteIds: string[] = [];
  protected readonly startCheckpoint = 'l7_start';
  protected override shopItems = SHOP_2F;
  protected override darkAmbient = 0x1c241e;
  protected override fogColor = 0x030504;
  protected override fogFar = 20;
  readonly lv: LevelB1;
  readonly boss: MatronBoss;
  readonly sleepers: Sleeper[] = [];
  private lamps: Array<{ l: THREE.PointLight; base: number; flicker: boolean; boss: boolean }> = [];
  private coreLight = new THREE.PointLight(0x4dff88, 0.8, 7, 1.3);
  private litHintShown = false;
  private flick = 0;

  constructor(ui: UI, input: Input, cb: GameCallbacks) {
    super(ui, input, cb, new LevelB1());
    // 突然倒塌：西側走廊（留一半能過）
    this.collapses.add({ id: 'corridor', kind: 'rubble', regions: [[4, 19, 5, 20]], zones: [[2, 15, 5, 16]], line: '……別、別吵醒他們……' });
    const lv = (this.lv = this.level as LevelB1);
    for (const [x, z, c, i, flicker, boss] of [
      [3, 3.5, 0xb8ffd0, 0.9, false, false],
      [10, 5, 0x9fd8b0, 0.7, false, false],
      [17, 5, 0x9fd8b0, 0.7, true, false],
      [24, 5, 0x9fd8b0, 0.7, false, false],
      [31, 4.5, 0xd0e8ff, 1.0, false, false],
      [12, 14.5, 0x9fd8b0, 0.55, true, false],
      [20, 14.5, 0x9fd8b0, 0.55, false, false],
      [28, 14.5, 0x9fd8b0, 0.55, true, false],
      [3.5, 16, 0xd0c8a0, 0.6, false, false],
      [3.5, 23, 0xd0c8a0, 0.7, false, false],
      [12, 23.5, 0xc8a080, 0.9, false, true],
      [20, 23.5, 0xc8a080, 0.9, false, true],
      [28, 23.5, 0xc8a080, 0.9, false, true],
    ] as Array<[number, number, number, number, boolean, boolean]>) {
      const l = new THREE.PointLight(c, i, 8, 1.4);
      l.position.set(x, 2.5, z);
      this.scene.add(l);
      this.lamps.push({ l, base: i, flicker, boss });
    }
    this.coreLight.position.set(33, 1.5, 23.5);
    this.scene.add(this.coreLight);
    lv.clockAt(...lv.mark('k'));
    lv.clockAt(...lv.mark('l'));
    this.addLockers(lv.lockers);

    // 床上睡著的人
    let i = 0;
    for (const bed of lv.beds) {
      if (bed.kind !== 'D' && bed.kind !== 'W') continue;
      this.addSleeper(bed, i++);
    }
    // 第二間宿舍裡站著夢遊的人
    lv.marks.h.forEach(([x, z], k) => {
      const e = this.addEnemy({ id: `l7_h${k}`, seatX: x, seatZ: z, dir: 1, outfit: CHAR.clone, aggro: 3.2, leash: false });
      e.standIdle = true;
      e.types = false;
      e.glowEyes = true;
    });
    // 天花板上：舍監養的東西
    this.addCustomEnemy(new CeilingCrawler({ id: 'l7_cc0', seatX: 12.5, seatZ: 4.5, aggro: 7, outfit: CHAR.clone }));
    this.addCustomEnemy(new CeilingCrawler({ id: 'l7_cc1', seatX: 18.5, seatZ: 14.5, aggro: 7, outfit: CHAR.clone }));

    const [bx, bz] = lv.mark('b');
    this.boss = this.addCustomEnemy(new MatronBoss(bx, bz));
    this.scene.add(this.boss.fx);
    this.boss.onEvent = (ev) => void this.onBossEvent(ev);

    this.addPickup('l7_ammo_1', 'ammo', ...lv.mark('a'), true);
    this.addPickup('l7_med_1', 'medkit', ...lv.mark('n'), true);
    this.addPickup('l7_nails_1', 'nails', ...lv.mark('g'), true);
    this.addPickup('l7_bat_1', 'battery', 4.5, 2.5, true);
    this.addPickup('l7_paper_1', 'paper', 4.5, 25.5, true);
    this.addPickup('l7_med_2', 'medkit', 2.5, 25.5, true);
    this.addPickup('l7_armor_1', 'armor', 33.5, 16.5, true);
    this.level.setDoorLocked('dorm', true);
    this.buildInteractables();
  }

  // ───────────────────── 睡著的人 ─────────────────────
  private addSleeper(bed: Bed, i: number): void {
    const boss = bed.kind === 'W';
    // 醒來時從床尾爬下來，站在走道上
    const sx = bed.x;
    const sz = bed.z - bed.head * 1.5;
    const outfit = boss ? CHAR.clone : i % 7;
    const e = this.addEnemy({ id: `l7_z${i}`, seatX: sx, seatZ: sz, dir: (bed.head === -1 ? -1 : 1) as 1 | -1, outfit, aggro: 0, leash: false });
    e.mesh.visible = false;
    e.types = false;
    e.glowEyes = true;
    // 被子下面的身體＋露出來的頭
    const body = new THREE.Group();
    const blanket = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.2, 1.35), new THREE.MeshLambertMaterial({ color: boss ? 0x5a3a3a : 0x4a5a6a }));
    blanket.position.set(bed.x, 0.52, bed.z - bed.head * 0.15);
    const skin = boss ? 0x9fd8ff : 0xc8b8a0;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 0.24), new THREE.MeshLambertMaterial({ color: skin }));
    head.position.set(bed.x, 0.6, bed.z + bed.head * 0.68);
    const eyes = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.03, 0.02),
      new THREE.MeshBasicMaterial({ color: 0xf4fff8 }),
    );
    eyes.position.set(0, 0.03, 0);
    eyes.visible = false;
    head.add(eyes);
    // 眼睛朝天花板：放在頭的上面
    eyes.position.set(0, 0.105, 0);
    eyes.rotation.x = Math.PI / 2;
    // 頭髮（朝床頭那一側）
    const hair = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.1, 0.14), new THREE.MeshLambertMaterial({ color: boss ? 0x5fb8df : [0x1a1410, 0x2a1a10, 0x3a2a1a, 0x8a8a8a][i % 4] }));
    hair.position.set(0, 0.06, bed.head * 0.07);
    head.add(hair);
    body.add(blanket, head);
    this.scene.add(body);
    this.sleepers.push({ bed, e, body, head, eyes, lit: 0, asleep: true, wakeIn: -1, boss });
  }

  /** delay 秒後醒來（旁邊的人被吵醒時會連鎖） */
  private wake(s: Sleeper, delay = 0): void {
    if (!s.asleep || s.wakeIn >= 0 || !s.e.alive) return;
    s.wakeIn = delay;
  }

  private doWake(s: Sleeper): void {
    s.asleep = false;
    s.wakeIn = -1;
    s.head.visible = false;
    const b = s.body.children[0] as THREE.Mesh;
    b.scale.y = 0.35;
    b.position.y = 0.46;
    const e = s.e;
    e.mesh.visible = true;
    e.def.aggro = 99;
    e.rise();
    sfx.groan(1);
    // 吵醒旁邊的人（一半機率）
    if (!s.boss)
      for (const o of this.sleepers) {
        if (o === s || !o.asleep || o.boss) continue;
        const d = Math.hypot(o.bed.x - s.bed.x, o.bed.z - s.bed.z);
        if (d < 2.6 && Math.random() < 0.5) this.wake(o, 0.5 + Math.random() * 0.6);
      }
  }

  private updateSleepers(dt: number): void {
    const p = this.player;
    for (const s of this.sleepers) {
      if (!s.e.alive) continue;
      if (s.wakeIn >= 0) {
        s.wakeIn -= dt;
        // 快醒了：頭在動
        s.head.rotation.z = Math.sin(this.playTime * 30) * 0.2;
        if (s.wakeIn <= 0) this.doWake(s);
        continue;
      }
      if (!s.asleep || s.boss) continue;
      const d = Math.hypot(p.x - s.bed.x, p.z - s.bed.z);
      // 蹲著走比較安靜：要更靠近才會吵醒
      if (d < (p.crouching ? WAKE_NEAR * 0.6 : WAKE_NEAR) && !p.hiding) {
        this.wake(s, 0.35);
        continue;
      }
      const lit = d < 9 && p.lightHits(s.bed.x, s.bed.z + s.bed.head * 0.68, this.level);
      if (lit) {
        s.lit += dt;
        if (!this.litHintShown && s.lit > 0.4) {
          this.litHintShown = true;
          this.ui.hint('它的眼皮在動。別用手電筒照它們的臉', 4);
        }
      } else s.lit = Math.max(0, s.lit - dt * 0.6);
      s.eyes.visible = s.lit > WAKE_LIT * 0.5;
      s.head.rotation.z = s.lit > 0.2 ? Math.sin(this.playTime * 12) * 0.08 * s.lit : 0;
      if (s.lit > WAKE_LIT) this.wake(s, 0);
    }
  }

  protected override onGunFired(): void {
    const p = this.player;
    let woke = 0;
    for (const s of this.sleepers) {
      if (!s.asleep || s.boss) continue;
      if (Math.hypot(p.x - s.bed.x, p.z - s.bed.z) < WAKE_GUN) {
        this.wake(s, 0.3 + Math.random() * 0.8);
        woke++;
      }
    }
    if (woke && !this.flags.b1_gun_hint) {
      this.flags.b1_gun_hint = true;
      this.ui.hint('槍聲吵醒了附近的人', 3);
    }
  }

  // ───────────────────── 互動 ─────────────────────
  private at(c: string): { x: number; z: number } {
    const [x, z] = this.lv.mark(c);
    return { x, z };
  }

  private buildInteractables(): void {
    const t = this.triggers;
    this.add({ id: 'clock1', ...this.at('k'), r: 1.5, label: () => '打卡', act: () => this.clockIn('l7_clock_1') });
    this.add({ id: 'clock2', ...this.at('l'), r: 1.5, label: () => '打卡', act: () => this.clockIn('l7_clock_2') });
    this.add({ id: 'vending', ...this.at('m'), r: 2.5, label: () => '員工福利販賣機', act: () => this.openShop() });
    this.add({
      id: 'elevator_in', x: 3.5, z: 1.8, r: 1.4,
      label: () => '電梯',
      act: () => this.ui.subtitle('（按鈕沒有反應。往上的按鈕被拔掉了。）', '小穎', 3),
    });
    this.add({
      id: 'note_laundry', ...this.at('o'), r: 1.5,
      label: () => '洗衣籃上的公告',
      act: () => this.openNote('洗衣間公告', '宿舍管理員',
        '各位住戶：<br>制服請於每晚 23:00 前放入洗衣籃。<br>名牌請勿拆下，以便管理員點名。<br><br>如果你的制服上沒有名字，<br><b>請回到床上，等管理員幫你想一個。</b>'),
    });
    this.add({
      id: 'note_roll', ...this.at('q'), r: 1.5,
      label: () => '牆上的點名表',
      act: () => this.openNote('夜班點名表', 'B1 宿舍',
        '王＿＿：有<br>陳＿＿：有<br>林＿＿：有<br>（十四個名字，每一天都是「有」）<br><br>最下面一格是新加上去的，字跡還很新：<br><b>小穎：　</b>'),
    });
    this.add({
      id: 'note_bed', ...this.at('r'), r: 1.5,
      label: () => '地上的紙條',
      act: () => this.openNote('揉爛的紙條', '不知道是誰',
        '我試過了。<br>電梯只會往下。<br>樓梯間的門後面還是樓梯間。<br><br>最裡面那台機器，<br>每天晚上都在念我們的名字。<br><b>如果有人能把它關掉——</b>'),
    });
    this.add({
      id: 'door_dorm', x: 6.5, z: 24, r: 1.6,
      label: () => (this.level.lockedDoors.has('dorm') ? '管理員室' : null),
      act: () => {
        if (!t.has('l7_clock_2')) return this.ui.subtitle('（門旁的打卡鐘亮著。先打卡吧。）', '小穎', 3);
        this.level.setDoorLocked('dorm', false);
        sfx.doorUnlock();
        this.ui.subtitle('「……誰？這麼晚了。」', '門後的聲音', 2.5);
        this.updateObjective();
      },
    });
    this.add({
      id: 'core', ...this.at('c'), r: 1.8,
      label: () => (t.has('l7_boss_down') && !t.has('l7_core') ? '主機：員工意識備份' : null),
      act: () => this.openCore(),
    });
    this.add({
      id: 'freight', x: 31.5, z: 26.2, r: 1.6,
      label: () => (this.trip ? null : t.has('l7_boss_down') ? '搭貨梯回 1F' : '貨梯'),
      act: () => {
        if (!t.has('l7_boss_down')) return this.ui.subtitle('（需要管理員的鑰匙。）', '小穎', 2.5);
        this.callFreight();
      },
    });
  }

  private openCore(): void {
    this.cb.setCursor?.(true);
    this.cursorFree = true;
    this.closeNote = this.ui.showChoice(
      '員工意識備份',
      '主機',
      '螢幕上排著十四個名字，每一個旁邊都寫著「同步完成」。<br>最下面一行是你：<b>小穎　同步中 99%</b><br><br>機器的側面有一個很大的紅色開關。<br>上面貼著：「總電源・請勿關閉」',
      [
        { label: '拔掉總電源', action: () => void this.unplug() },
        { label: '不要碰', action: () => undefined },
      ],
      this.onModalClosed,
    );
  }

  private async unplug(): Promise<void> {
    const t = this.triggers;
    t.add('l7_core');
    this.flags.b1_unplugged = true;
    sfx.blackout();
    this.player.shake = 0.6;
    this.coreLight.intensity = 0;
    for (const lp of this.lamps) lp.base *= 0.25;
    // 還醒著的人倒下；睡著的人不會再醒來
    for (const s of this.sleepers) {
      if (s.e.alive && !s.asleep) s.e.kill();
      s.asleep = false;
      s.eyes.visible = false;
    }
    for (const e of this.enemies) if (e.alive && e !== this.boss) e.kill();
    this.ui.subtitle('……主機停了。', '小穎', 3);
    await wait(3000);
    this.ui.subtitle('整層樓，好像一起鬆了一口氣。', '小穎', 3.5);
    this.saveCheckpoint('l7_boss', true);
    this.updateObjective();
  }

  /** 回 1F：貨梯的門打開，走進去搭上去（不轉場），出來是大廳左邊那台電梯 */
  private callFreight(): void {
    const car = this.lv.liftCar;
    if (!car) return void this.goBack();
    if (this.trip) return;
    this.startTrip(car, { from: 7, next: 6, rideT: 8 }, (_dest, pose) => this.cb.onSwitchFloor?.(6, this.backSave(), pose));
  }

  /** 回 1F（地圖上沒有貨梯車廂時的舊做法） */
  private async goBack(): Promise<void> {
    if (this.cutscene) return;
    this.cutscene = true;
    this.player.frozen = true;
    sfx.elevatorDing();
    this.ui.subtitle('貨梯的門關上了。', '', 2);
    await wait(1400);
    this.cb.onSwitchFloor?.(6, this.backSave());
  }

  /** 回 1F 的存檔：還原 1F 的存檔，換上現在的血量、彈藥、旗標 */
  private backSave(): SaveData {
    const me = this.buildSave('next');
    let back: SaveData;
    if (this.returnTo) {
      back = JSON.parse(JSON.stringify(this.returnTo)) as SaveData;
      back.player = me.player;
      back.flags = me.flags;
      back.stats = me.stats;
      back.stars = me.stars;
      back.playTimeSec = me.playTimeSec;
      back.checkpoint = 'l6_elevator';
      delete back.pos;
      delete back.manual;
      back.world.triggersFired = Array.from(new Set([...back.world.triggersFired, 'l6_elev', 'l6_b1']));
    } else {
      // 測試捷徑（?floor=7）直接進來的：從 1F 開頭開始
      back = me;
    }
    delete back.returnTo;
    back.level = 6;
    return back;
  }

  protected override onFloorStart(): void {
    this.ui.floorCard('B1', '永久員工宿舍');
    setTimeout(() => this.ui.subtitle('……這裡是宿舍。所有人都在睡覺。', '小穎', 4), 1500);
    setTimeout(() => this.ui.hint('別吵醒他們：不要太靠近床、不要用手電筒照臉、不要開槍', 6), 5200);
  }

  protected updateObjective(): void {
    const t = this.triggers;
    if (!t.has('l7_clock_1')) this.ui.objective('穿過宿舍，到洗衣間打卡（別吵醒他們）');
    else if (!t.has('l7_clock_2')) this.ui.objective('穿過第二間宿舍，到走廊盡頭打卡');
    else if (!t.has('l7_boss_intro')) this.ui.objective('進入管理員室');
    else if (!t.has('l7_boss_down')) this.ui.objective('打倒宿舍管理員');
    else if (!t.has('l7_core')) this.ui.objective('查看最裡面的主機（或者，搭貨梯回 1F）');
    else this.ui.objective('搭貨梯回 1F');
  }

  protected objectiveTarget(): { x: number; y: number; z: number } | null {
    const t = this.triggers;
    const m = (c: string, y = 2.1) => {
      const [x, z] = this.lv.mark(c);
      return { x, y, z };
    };
    if (!t.has('l7_clock_1')) return m('k');
    if (!t.has('l7_clock_2')) return m('l');
    if (!t.has('l7_boss_intro')) return { x: 6.5, y: 2.4, z: 24 };
    if (!t.has('l7_boss_down')) return null;
    if (!t.has('l7_core')) return m('c', 1.8);
    return m('f', 1.8);
  }

  protected override clockMinutes(id: string): number {
    return id === 'l7_clock_2' ? 1441 : 1440;
  }

  protected override onLoaded(_d: SaveData): void {
    const t = this.triggers;
    if (t.has('l7_clock_2')) this.level.setDoorLocked('dorm', false);
    // 已經倒下的人：被子是平的
    for (const s of this.sleepers)
      if (!s.e.alive) {
        s.asleep = false;
        s.head.visible = false;
      }
    if (t.has('l7_boss_down')) {
      this.boss.remove();
      for (const s of this.sleepers) if (s.boss && s.e.alive) s.e.remove();
    }
    if (t.has('l7_core')) {
      this.coreLight.intensity = 0;
      for (const lp of this.lamps) lp.base *= 0.25;
      for (const s of this.sleepers) {
        s.asleep = false;
        if (s.e.alive) s.e.remove();
      }
    }
  }

  // ───────────────────── 頭目 ─────────────────────
  private async startBoss(): Promise<void> {
    this.triggers.add('l7_boss_intro');
    this.bumpAttempt('l7_boss_try');
    this.level.setDoorLocked('dorm', true);
    this.cutscene = true;
    const p = this.player;
    p.frozen = true;
    p.yaw = Math.atan2(-(this.boss.x - p.x), -(this.boss.z - p.z));
    p.pitch = 0.05;
    sfx.handbell();
    this.updateObjective();
    await this.bossEntrance(this.boss, 'B1 永久員工宿舍　舍監');
    if (this.dead) return;
    const lines: Array<[string, number]> = [
      ['……又一個晚歸的。', 2400],
      ['熄燈時間過了喔，小穎。', 2600],
      ['妳的床位在最裡面。名牌我已經幫妳寫好了。', 3200],
    ];
    for (const [l, ms] of lines) {
      this.ui.subtitle(l, '宿舍管理員', ms / 1000);
      await wait(ms);
    }
    if (this.dead) return;
    p.frozen = false;
    this.cutscene = false;
    this.boss.active = true;
    this.boss.hostile = true;
    this.ui.bossBar(this.boss.title, 1);
    this.ui.hint('她搖鈴的時候，床上的人會醒來', 4);
  }

  /** 叫醒管理員室裡離她最近的 n 個人 */
  private rollCall(n: number): void {
    const list = this.sleepers
      .filter((s) => s.boss && s.asleep && s.wakeIn < 0 && s.e.alive)
      .sort((a, b) => Math.hypot(a.bed.x - this.boss.x, a.bed.z - this.boss.z) - Math.hypot(b.bed.x - this.boss.x, b.bed.z - this.boss.z));
    list.slice(0, n).forEach((s, i) => this.wake(s, 0.3 + i * 0.4));
  }

  private async onBossEvent(ev: string): Promise<void> {
    if (ev === 'call') {
      this.ui.subtitle('點名——', '宿舍管理員', 1.8);
      this.rollCall(this.boss.phase >= 3 ? 3 : 2);
    } else if (ev === 'phase2') {
      this.ui.subtitle('熄燈。', '宿舍管理員', 2.5);
      sfx.blackout();
      for (const lp of this.lamps) if (lp.boss) lp.base = 0.12;
      this.ui.hint('熄燈了：她會消失，從你背後出現', 4);
    } else if (ev === 'phase3') {
      this.ui.subtitle('大家，起床了。', '宿舍管理員', 3);
      this.rollCall(3);
    } else if (ev === 'hitPlayer') this.player.shake = Math.max(this.player.shake, 0.7);
  }

  protected override onEnemyDown(e: Enemy): void {
    if (e === this.boss) void this.bossDefeated();
    this.updateObjective();
  }

  private async bossDefeated(): Promise<void> {
    this.triggers.add('l7_boss_down');
    this.ui.bossBar(null);
    sfx.execute();
    this.slowmo = 1.5;
    this.player.shake = 1;
    for (const s of this.sleepers) if (s.boss && s.e.alive && !s.asleep) s.e.kill();
    for (const lp of this.lamps) if (lp.boss) lp.base = 0.5;
    this.ui.subtitle('……沒有人……可以退宿……', '宿舍管理員', 4);
    this.addPickup('l7_boss_med', 'medkit', this.boss.x, this.boss.z + 0.8, false);
    await wait(3000);
    sfx.key(1);
    this.ui.hint('拿到了管理員的鑰匙：貨梯可以用了', 4);
    this.level.setDoorLocked('dorm', false);
    this.saveCheckpoint('l7_boss', true);
    this.updateObjective();
  }

  // ───────────────────── 每幀 ─────────────────────
  protected override updateFloorEffects(dt: number): void {
    this.updateSleepers(dt);
    // 燈：有幾盞會閃
    this.flick -= dt;
    const blink = this.flick < 0.08 && !settings.reduceFlicker;
    if (this.flick <= 0) this.flick = 0.6 + Math.random() * 2.5;
    for (const lp of this.lamps) lp.l.intensity = lp.base * (lp.flicker && blink ? 0.15 : 1);
    if (this.coreLight.intensity > 0) this.coreLight.intensity = 0.7 + 0.2 * Math.sin(this.playTime * 3);
  }

  protected override updateFloor(): void {
    const p = this.player;
    const t = this.triggers;
    if (!t.has('l7_boss_intro') && t.has('l7_clock_2') && p.x > 7.3 && p.z > 19.5) void this.startBoss();
    if (this.boss.active && this.boss.alive) this.ui.bossBar(this.boss.title, this.boss.frac);
  }
}
