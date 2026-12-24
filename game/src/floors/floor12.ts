// 12F 開放辦公區：序章（燈亮）→ 停電 → 第 1 層（關卡文件 §3–§6）→ 頭目陳組長 → 樓梯間
import * as THREE from 'three';
import { Game, type GameCallbacks, type Checkpoint, type PickupKind, type Interactable, wait } from '../game';
import { Level12, REGION, H_ROOM, A_ELEVATORS } from '../levels/level12';
import type { ElevatorCar } from '../elevatorCar';
import type { Enemy, EnemyDef } from '../enemy';
import { ChenBoss } from '../boss';
import { ChairSpider } from '../horrors';
import { isTouch, type Input } from '../input';
import type { UI } from '../ui';
import { sfx } from '../audio';
import { settings } from '../settings';
import { tex } from '../textures';
import { type SaveData, profile, saveProfile } from '../save';
import { SHOP_12F } from '../upgrades';

/** G 區 6 個有人的座位（x, z, 面向） */
const G_SEATS: Array<[number, number, 1 | -1]> = [
  [5.5, -9.5, -1],
  [13.5, -12.5, 1],
  [21.5, -9.5, -1],
  [6.5, -5.5, 1],
  [14.5, -2.5, -1],
  [22.5, -5.5, 1],
];

const ENEMY_DEFS: EnemyDef[] = [
  // 鄰座同事：劇情強制戰鬥（關卡文件 §4 B/C）
  { id: 'l1_neighbor', seatX: 11.5, seatZ: 10.5, dir: -1, outfit: 0, aggro: 0, leash: false },
  // 可繞過的永久員工
  { id: 'l1_clerk_a', seatX: 4.5, seatZ: 2.5, dir: 1, outfit: 1, aggro: 3, leash: true },
  { id: 'l1_clerk_b', seatX: 16.5, seatZ: 5.5, dir: -1, outfit: 2, aggro: 3, leash: true },
  { id: 'l1_clerk_c', seatX: 3.5, seatZ: 10.5, dir: -1, outfit: 3, aggro: 3, leash: true },
  // 影印機後方：驚嚇 #1（關卡文件 §4 E）
  { id: 'l1_ambusher', seatX: 36.5, seatZ: -7.2, dir: 1, outfit: 4, aggro: 0, leash: false },
  // G 開放辦公區‧東：「全員起立」前都坐著打字（關卡文件 §4 G）
  ...G_SEATS.map(([x, z, dir], i): EnemyDef => ({ id: `l1_g${i + 1}`, seatX: x, seatZ: z, dir, outfit: i % 5, aggro: 0, leash: false })),
  // F 小會議室：10 秒後的增援（觸發前看不到）
  { id: 'l1_f1', seatX: 30.5, seatZ: -13.5, dir: 1, outfit: 2, aggro: 0, leash: false },
  { id: 'l1_f2', seatX: 31.5, seatZ: -11.4, dir: 1, outfit: 0, aggro: 0, leash: false },
];
const G_IDS = ['l1_g1', 'l1_g2', 'l1_g3', 'l1_g4', 'l1_g5', 'l1_g6'];
const F_IDS = ['l1_f1', 'l1_f2'];
/** 全員起立後，增援多久從小會議室出來 */
const REINFORCE_DELAY = 10;

/** 「本月績效」海報：練習射擊用（影印室北牆） */
const POSTER_X = [30.5, 31.7, 32.9, 34.1];
const POSTER_Z = -8.99;
const POSTER_Y = 1.55;

/** 只在序章出現的同事（停電後位子空了） */
const PROLOGUE_ONLY: EnemyDef[] = [
  { id: 'p_mate_1', seatX: 17.5, seatZ: 10.5, dir: -1, outfit: 4, aggro: 0, leash: false },
  { id: 'p_mate_2', seatX: 22.5, seatZ: 2.5, dir: 1, outfit: 1, aggro: 0, leash: false },
  { id: 'p_mate_3', seatX: 5.5, seatZ: 7.5, dir: 1, outfit: 2, aggro: 0, leash: false },
  { id: 'p_mate_4', seatX: 21.5, seatZ: 10.5, dir: -1, outfit: 3, aggro: 0, leash: false },
];

const BYE_LINES = ['掰掰，保重喔。', '下次見。', '我們會想你的。', '……', '路上小心。', '小穎，你真的要走喔？'];

const CHECKPOINTS: Record<string, Checkpoint> = {
  l1_start: { x: 9.5, z: 21.6, yaw: 0 },
  l1_clock_1: { x: 36.5, z: 2.4, yaw: Math.PI },
  l1_clock_2: { x: 11.5, z: -14.2, yaw: Math.PI },
  // 打贏陳組長後自動存檔（面向西邊的樓梯間門）
  l1_boss: { x: 12.5, z: -21, yaw: Math.PI / 2 },
};

/** 頭目戰：叫人開會時的召喚點 */
const ADD_SPOTS: Array<[number, number]> = [
  [9.5, -18.5],
  [19.5, -18.5],
];

interface Poster {
  x: number;
  mesh: THREE.Mesh;
  down: boolean;
  fall: number;
}

export class Floor12 extends Game {
  readonly floor = 1;
  readonly floorName = '12F 開放辦公區';
  readonly signatureName = '陳組長（直屬主管）';
  protected readonly checkpoints = CHECKPOINTS;
  protected readonly noteIds = ['01', '02', '03'];
  protected readonly startCheckpoint = 'l1_start';
  protected override shopItems = SHOP_12F;
  readonly lv: Level12;
  readonly boss: ChenBoss;

  private posters: Poster[] = [];
  private pagesProp: THREE.Mesh | null = null;
  private memoProp: THREE.Mesh | null = null;
  private copierLight = new THREE.PointLight(0x9fd8ff, 0, 4.5, 1.2);
  private projLight = new THREE.PointLight(0xbfd8ff, 0, 5, 1.4);
  private bossLight = new THREE.PointLight(0xffe6b0, 0, 9, 1.3);
  private exitLights: THREE.PointLight[] = [];
  private clockLight = new THREE.PointLight(0xffd9a0, 0, 5, 1.4);
  private riseQueue: Array<{ e: Enemy; t: number }> = [];
  /** G 區有人座位的螢幕光（照出坐著打字的人；全員起立時熄滅） */
  private gScreens: THREE.PointLight[] = [];
  private reinforceT = -1;
  private gFlash = 0;
  private printerFlash = 0;
  private flickTimer = 0;
  private byeSaid = new Set<string>();
  private addSeq = 0;
  private bossTries = 0;
  private bossAdds: Enemy[] = [];

  constructor(ui: UI, input: Input, cb: GameCallbacks) {
    super(ui, input, cb, new Level12());
    // 突然倒塌：停電後往茶水間的路上，天花板塌在前面
    this.collapses.add({ id: 'aisle', kind: 'rubble', regions: [[21, 11, 22, 12]], zones: [[15, 1, 18, 14]], line: '……天花板在響？' });
    this.lv = this.level as Level12;
    this.mode = 'prologue';
    this.checkpoint = 'l1_start';
    this.scene.add(this.clockLight);
    this.clockLight.position.set(36.5, 2.1, 1.8);
    for (const [x, z] of [[7, 16.6], [27.4, 11], [14, -14.4]]) {
      const l = new THREE.PointLight(0x4dff88, 0, 7, 1.5);
      l.position.set(x, 2.5, z);
      this.exitLights.push(l);
      this.scene.add(l);
    }
    for (const d of [...ENEMY_DEFS, ...PROLOGUE_ONLY]) this.addEnemy(d);
    // 茶水間的椅子（天黑之後就不是椅子了）
    this.addCustomEnemy(new ChairSpider({ id: 'l1_chair0', seatX: 31.5, seatZ: 4.5, aggro: 4.5, dir: 1 }));
    this.addCustomEnemy(new ChairSpider({ id: 'l1_chair1', seatX: 36.5, seatZ: 12.5, aggro: 4.5, dir: -1 }));
    // 陳組長：坐在自己的辦公桌前
    this.addStash('l1_stash', this.level.stashNotes[0], '比你早一步離職的人', '前研發一部工程師',
      '我交了離職單的那天晚上，陳組長說：「交接完再走。」<br>' +
      '交接文件寫了 300 頁。他說不夠。<br>' +
      '後來我發現，大家都不會彎腰。桌子底下、通風管裡、塌掉的天花板下面——他們都進不來。<br><br>' +
      '<b>蹲下（C）就鑽得進去。祝你好運，小穎。你的位子我幫你擦過了。</b>',
      [['armor', 23.6, -19.6], ['medkit', 27.4, -18.5]]);
    this.boss = this.addCustomEnemy(new ChenBoss(14.5, -24.4));
    this.scene.add(this.boss.fx);
    this.boss.onEvent = (ev) => this.onBossEvent(ev);
    this.bossLight.position.set(15, 2.6, -21.5);
    this.scene.add(this.bossLight);

    this.addPickup('l1_med_d', 'medkit', 37.3, 10.2, true);
    // 影印室：進大戰前資源給足（關卡文件 §4 E、§7.2）
    this.addPickup('l1_ammo_e1', 'ammo', 37.6, -2.4, true);
    this.addPickup('l1_ammo_e2', 'ammo', 30.6, -2.2, true);
    this.addPickup('l1_ammo_practice', 'ammo', 31.5, -8.3, true);
    // F 小會議室：電池、識別證套（關卡文件 §4 F、§7.2）
    this.addPickup('l1_battery_f', 'battery', 37.2, -14.4, true);
    this.addPickup('l1_armor_f', 'armor', 29.8, -14.4, true);
    // 陳組長辦公室角落：開打前的補給
    this.addPickup('l1_ammo_h', 'ammo', 20.4, -17.6, true);
    this.addPickup('l1_med_h', 'medkit', 8.7, -25.4, true);
    // 便利貼（筆記①）與歡送卡的模型
    this.addProp(tex.note, 11.8, 0.77, 9.7, 0.18);
    this.addProp(tex.card, 10.1, 0.77, 9.6, 0.22);
    this.copierLight.position.set(36, 1.4, -4.6);
    this.scene.add(this.copierLight);
    for (const x of POSTER_X) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.75), new THREE.MeshLambertMaterial({ map: tex.poster, side: THREE.DoubleSide }));
      m.position.set(x, POSTER_Y, POSTER_Z);
      this.scene.add(m);
      this.posters.push({ x, mesh: m, down: false, fall: 0 });
    }
    // 門：撿起訂書機前 G 鎖著；增援時小會議室才開；晨會結束前組長辦公室鎖著；樓梯間要簽名
    this.level.setDoorLocked('toG', true);
    this.level.setDoorLocked('toF', true);
    this.level.setDoorLocked('toH', true);
    this.level.setDoorLocked('toI', true);
    for (const id of F_IDS) this.enemyById(id).mesh.visible = false;
    this.projLight.position.set(37.6, 1.6, -13);
    this.scene.add(this.projLight);
    this.enemyById('l1_ambusher').mesh.visible = false;
    for (const [x, z, dir] of G_SEATS) {
      const l = new THREE.PointLight(0x8fb4ff, 0, 4.2, 1.4);
      l.position.set(x, 1.15, z + dir * 0.5);
      this.gScreens.push(l);
      this.scene.add(l);
    }
    this.buildInteractables();
  }

  // ───────────────────── 開始方式 ─────────────────────
  startPrologue(): void {
    this.setMode('prologue');
    this.level.setDoorLocked('pantry', true);
    this.player.x = 10.5;
    this.player.z = 11.7;
    this.player.yaw = 0;
    this.player.pitch = -0.15;
    this.ui.objective('收拾座位：打開抽屜');
    this.ui.hint('WASD／搖桿 移動　滑鼠／右半螢幕 轉動視角', 6);
    this.triggers.add('p_start');
  }

  protected override onLoaded(d: SaveData): void {
    for (const id of d.world.enemiesKilled) {
      if (id === 'l1_neighbor' && this.triggers.has('l1_seat_shift')) {
        const e = this.enemyById(id);
        e.reseat();
        e.glowEyes = true;
      }
    }
    const nb = this.enemyById('l1_neighbor');
    if (this.triggers.has('l1_neighbor_fight') && nb.state === 'seated' && !this.triggers.has('l1_seat_shift')) nb.def.aggro = 3;
    if (this.triggers.has('l1_chuang_2')) this.setPlayerScreenPopup(true);
    if (this.triggers.has('l1_printer')) this.showPages();
    if (this.triggers.has('l1_door_g')) this.level.setDoorLocked('toG', false);
    const amb = this.enemyById('l1_ambusher');
    if (this.triggers.has('l1_copier_scare') && amb.alive) {
      amb.mesh.visible = true;
      amb.def.aggro = 3;
    }
    if (this.triggers.has('l1_f_open')) {
      this.level.setDoorLocked('toF', false);
      for (const id of F_IDS) {
        const e = this.enemyById(id);
        if (e.alive) e.ambush();
      }
    }
    if (this.triggers.has('l1_g_clear')) this.level.setDoorLocked('toH', false);
    if (this.triggers.has('l1_boss_down')) this.afterBoss(true);
    this.bossTries = Object.keys(this.flags).filter((k) => k.startsWith('l1_boss_try_')).length;
  }

  /** 測試捷徑（網址 ?at=g／?at=h） */
  warpTo(where: string): void {
    this.setMode('dark');
    for (const t of ['p_pickup', 'l1_return', 'l1_hr_msg', 'l1_neighbor_fight', 'l1_clock_1', 'l1_seat_shift', 'l1_stapler', 'l1_printer', 'l1_door_g', 'l1_copier_scare'])
      this.triggers.add(t);
    for (const id of ['l1_neighbor', 'l1_ambusher']) this.enemyById(id).remove();
    const p = this.player;
    p.hasFlashlight = true;
    p.weapons = ['cutter', 'stapler'];
    p.ammo.stapler.clip = p.clipSizeOf('stapler');
    p.ammo.stapler.reserve = 72;
    this.switchWeapon('stapler', true);
    this.showPages();
    this.level.setDoorLocked('toG', false);
    if (where === 'h') {
      for (const t of ['l1_g_enter', 'l1_all_rise', 'l1_f_open', 'l1_g_clear', 'l1_clock_2']) this.triggers.add(t);
      for (const id of [...G_IDS, ...F_IDS]) this.enemyById(id).remove();
      this.level.setDoorLocked('toF', false);
      this.level.setDoorLocked('toH', false);
      this.placePlayer({ x: 14, z: -14.2, yaw: 0 });
      this.saveCheckpoint('l1_clock_2', true);
      this.ui.hint('測試捷徑：陳組長辦公室門口', 4);
    } else {
      this.placePlayer({ x: 30, z: -4, yaw: Math.PI / 2 });
      this.saveCheckpoint('l1_clock_1', true);
      this.ui.hint('測試捷徑：G 開放辦公區‧東（存檔點在茶水間）', 4);
    }
    this.updateObjective();
  }

  // ───────────────────── 照明 ─────────────────────
  protected override setMode(mode: 'prologue' | 'dark'): void {
    if (mode === 'prologue') {
      this.mode = 'prologue';
      this.scene.background = new THREE.Color(0xbfc3ba);
      this.scene.fog = new THREE.Fog(0xbfc3ba, 14, 50);
      this.hemi.intensity = 1.1;
      this.level.ceilingLightMat.emissiveIntensity = 1;
      this.level.exitSignMat.emissiveIntensity = 0.5;
      this.exitLights.forEach((l) => (l.intensity = 0));
      this.clockLight.intensity = 0;
      this.enemies.forEach((e) => (e.glowEyes = false));
      this.applyBrightness();
      return;
    }
    super.setMode('dark');
    this.exitLights.forEach((l) => (l.intensity = 2.2));
    this.clockLight.intensity = 1.8;
    this.copierLight.intensity = 0.9;
    this.projLight.intensity = 1.2;
    this.level.setDoorLocked('pantry', false);
    for (const e of this.enemies) if (e.def.id.startsWith('p_')) e.remove();
  }

  // ───────────────────── 物件 ─────────────────────
  private showPages(): void {
    if (this.pagesProp) return;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.3), new THREE.MeshLambertMaterial({ map: tex.pages }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(36.2, 1.21, -5.3);
    this.scene.add(m);
    this.pagesProp = m;
  }

  private setPlayerScreenPopup(on: boolean): void {
    const m = this.lv.playerScreen.material as THREE.MeshLambertMaterial;
    m.map = on ? tex.screenPopup : tex.screen;
    m.emissiveMap = m.map;
    m.needsUpdate = true;
  }

  private buildInteractables(): void {
    const add = (i: Interactable) => this.add(i);
    const isPro = () => this.mode === 'prologue';
    add({
      id: 'drawer', x: 10.5, z: 10.0, r: 2.0,
      label: () => (isPro() && !this.triggers.has('p_pickup') ? '打開抽屜' : null),
      act: () => this.pickupDrawer(),
    });
    add({
      id: 'card', x: 10.1, z: 9.9, r: 1.3,
      label: () => (isPro() ? '閱讀 歡送卡' : null),
      act: () => this.openNote('歡送卡', '12F 全體同仁',
        '小穎：<br>謝謝你這三年的付出！<br>我們會想你的。<br><b>永遠。</b><br><br><i>（每個人的簽名，筆跡都一模一樣。）</i>'),
    });
    A_ELEVATORS.forEach((ex, i) => {
      const car = this.lv.aCars[i];
      const at = car ? car.frame.toWorld(0, 0.8) : { x: ex, z: 22.2 };
      add({
        id: `elevator_${i}`, ...at, r: 1.4,
        label: () => (this.trip ? null : isPro() ? '搭電梯（1F）' : '電梯'),
        act: () => {
          if (!isPro()) return this.ui.subtitle('電梯維護中。', '面板');
          if (!this.triggers.has('p_pickup')) return this.ui.subtitle('（抽屜還沒收拾。）');
          if (car) this.prologueLift(car);
          else void this.blackout();
        },
      });
    });
    add({
      id: 'pantry_door', x: 27.6, z: 11, r: 1.4,
      label: () => (this.level.lockedDoors.has('pantry') ? '茶水間' : null),
      act: () => this.ui.subtitle('茶水間清潔中，請稍候。', '門牌'),
    });
    add({
      id: 'note_01', x: 11.8, z: 9.9, r: 1.3,
      label: () => (!isPro() && !this.flags.note_found_01 ? '閱讀 便利貼' : null),
      act: () => this.collectNote('note_01', '便利貼', '不明', '不要跟他們對到眼。<br>他們只是想要你幫忙加班。'),
    });
    add({
      id: 'note_03', x: 29.5, z: 2.1, r: 1.5,
      label: () => (!isPro() && !this.flags.note_found_03 ? '閱讀 茶水間公告' : isPro() ? null : '冰箱'),
      act: () => {
        if (this.flags.note_found_03) return this.ui.subtitle('請在離職前清空您的食物。您不會離職。', '冰箱上的便條');
        this.collectNote('note_03', '茶水間公告', '總務',
          '打卡鐘附近請保持安靜。<br>它在休息。<br><br><i>（冰箱門上還有一張：「請在離職前清空您的食物。您不會離職。」）</i>');
      },
    });
    add({ id: 'clock', x: 36.5, z: 1.9, r: 1.5, label: () => (isPro() ? null : '打卡'), act: () => this.clockIn('l1_clock_1') });
    add({ id: 'vending', x: 37.7, z: 3.5, r: 2.5, label: () => (isPro() ? null : '員工福利販賣機'), act: () => this.openShop() });
    // 近戰武器：G 區入口的地上（全員起立前撿得到）
    this.placeWeapon('keyboard', 25.5, -7.5);
    // ── E 影印室 ──
    add({
      id: 'stapler_drawer', x: 34.5, z: -4.6, r: 1.6,
      label: () => (!isPro() && !this.triggers.has('l1_stapler') ? '打開抽屜' : null),
      act: () => this.takeStapler(),
    });
    add({
      id: 'pages', x: 36.2, z: -4.6, r: 1.5,
      label: () => (this.triggers.has('l1_printer') ? '閱讀 印出來的文件' : null),
      act: () => this.openNote('交接文件', '小穎（？）',
        '交接文件　第 1 頁／共 ∞ 頁<br><br>交接人：小穎<br>接手人：小穎<br>交接期限：永遠<br><br><i>（影印機還在一張一張印，每一張都一樣。）</i>'),
    });
    add({
      id: 'door_g', x: 29.4, z: -4, r: 1.6,
      label: () => (!isPro() && this.level.lockedDoors.has('toG') ? '門' : null),
      act: () => this.ui.subtitle('「權限不足」', '門禁面板'),
    });
    // ── G 開放辦公區‧東 ──
    add({ id: 'clock_2', x: 11.5, z: -14.4, r: 1.5, label: () => (isPro() ? null : '打卡'), act: () => this.clockIn('l1_clock_2') });
    add({
      id: 'door_h', x: 14, z: -15, r: 1.6,
      label: () => (!isPro() && this.level.lockedDoors.has('toH') ? '陳組長辦公室' : null),
      act: () => {
        if (!this.triggers.has('l1_g_clear')) return this.ui.subtitle('「晨會進行中，請勿打擾。」', '門牌');
        this.ui.subtitle('（門鎖上了。裡面有人在講電話……「嗯，她馬上就會進來。」）', '', 4);
      },
    });
    add({
      id: 'door_f', x: 27.4, z: -12, r: 1.5,
      label: () => (!isPro() && this.level.lockedDoors.has('toF') ? '小會議室' : null),
      act: () => this.ui.subtitle('「會議進行中」', '門牌'),
    });
    // ── F 小會議室 ──
    add({
      id: 'note_02', x: 32, z: -14.3, r: 1.6,
      label: () => (this.flags.note_found_02 ? '白板' : '閱讀 白板上的文件'),
      act: () => {
        if (this.flags.note_found_02) return this.ui.subtitle('（第 1 版到第 46 版，全部被紅筆劃掉。）', '小穎');
        this.collectNote('note_02', '交接文件　第 47 版', '行政 小美',
          '主管意見（第 46 次）：格式再調整一下。<br>主管意見（第 45 次）：內容再豐富一點。<br>主管意見（第 44 次）：太長了，精簡。<br>……<br><br>最後一頁，用原子筆寫的：<br><b>我走不了。</b>');
      },
    });
    add({
      id: 'projection', x: 37.6, z: -13, r: 1.8,
      label: () => '看 投影片',
      act: () => this.ui.subtitle('留才策略 Q4：讓每一位同仁，都找不到離開的理由。', '投影片', 5),
    });
    add({
      id: 'board', x: 20, z: 16.8, r: 1.6,
      label: () => '查看 逃生平面圖',
      act: () => {
        this.closeNote = this.ui.showMap(this.onModalClosed);
      },
    });
    // ── H 陳組長辦公室 ──
    add({
      id: 'boss_memo', x: 14.5, z: -24.6, r: 1.6,
      label: () => (this.triggers.has('l1_boss_down') ? '閱讀 桌上的便條' : null),
      act: () => this.openNote('便條', '陳組長',
        '交接文件我上週就寄了。三次。<br><br>小穎的交接，我也會一直退件。<br>不是因為寫不好。<br><br><i>（字跡越寫越小，最後一行看不清楚。）</i>'),
    });
    add({
      id: 'door_i', x: 8, z: -21.5, r: 1.6,
      label: () => (this.level.lockedDoors.has('toI') ? '電梯廳' : null),
      act: () => this.ui.subtitle('「需要直屬主管簽核」', '門禁面板'),
    });
    add({
      id: 'stairs', x: 3.5, z: -24.9, r: 2.0,
      label: () => (this.triggers.has('l1_boss_down') ? '搭電梯（9F）' : null),
      act: () => this.clearFloor(),
    });
  }

  // ───────────────────── 劇情事件 ─────────────────────
  private pickupDrawer(): void {
    const p = this.player;
    p.weapons = ['cutter'];
    p.hasFlashlight = true;
    this.triggers.add('p_pickup');
    sfx.pickup();
    this.ui.setViewmodel('cutter');
    this.ui.hint('取得：美工刀、手電筒（地震包）', 3);
    this.ui.objective('搭電梯下樓（1F）');
    setTimeout(() => {
      if (this.mode !== 'prologue') return;
      this.setPlayerScreenPopup(true);
      sfx.notify();
      this.ui.subtitle('您好！您的離職申請狀態：審核中。祝您有美好的一天！', '小創', 5);
      this.triggers.add('p_chuang_1');
    }, 1500);
  }

  /** 序章結束：電梯門打開、走進去、門關上，廣播、停電，門再打開——還是 12 樓（不轉場） */
  private prologueLift(car: ElevatorCar): void {
    if (this.cutscene || this.trip) return;
    this.startTrip(
      car,
      { from: 1, next: 1, rideT: 6 },
      () => void this.liftBlackout(car),
      () => this.ui.subtitle('本電梯由小創 AI 智慧調度，為您選擇最適合的樓層。', '電梯廣播', 4),
    );
  }

  private async liftBlackout(car: ElevatorCar): Promise<void> {
    // 還在電梯裡、門關著：停電
    this.ui.hint('18:00', 2.2);
    sfx.blackout();
    this.setPlayerScreenPopup(false);
    car.display.set('--', 0);
    await wait(1600);
    this.setMode('dark');
    this.triggers.add('l1_return');
    this.floorBase = { ...this.stats, time: this.playTime };
    this.saveCheckpoint('l1_start', true);
    profile.floorsVisited = Array.from(new Set([...profile.floorsVisited, 12]));
    saveProfile();
    await wait(900);
    this.endTrip();
    car.display.set('12', 0);
    this.arriveByElevator('stay', 'car', car);
    await wait(900);
    this.ui.subtitle('……門打開了。還是 12 樓。', '小穎', 4);
    this.ui.hint(isTouch ? '按手電筒鈕開關手電筒' : 'F 鍵開關手電筒', 6);
    this.updateObjective();
    setTimeout(() => {
      if (this.triggers.has('l1_hr_msg')) return;
      this.triggers.add('l1_hr_msg');
      this.ui.toast('人資部', '我們注意到您想離開。請留在原地，我們馬上過去。', 6);
    }, 3500);
  }

  /** 地圖上沒有電梯車廂時的舊做法（黑畫面） */
  private async blackout(): Promise<void> {
    if (this.cutscene) return;
    this.cutscene = true;
    this.player.frozen = true;
    this.input.clear();
    sfx.elevatorDing();
    await this.ui.fade(true, 900);
    this.ui.subtitle('本電梯由小創 AI 智慧調度，為您選擇最適合的樓層。', '電梯廣播', 4);
    await wait(2600);
    this.ui.hint('18:00', 2.2);
    sfx.blackout();
    this.setPlayerScreenPopup(false);
    await wait(2400);
    this.setMode('dark');
    this.placePlayer(CHECKPOINTS.l1_start);
    this.triggers.add('l1_return');
    this.floorBase = { ...this.stats, time: this.playTime };
    this.saveCheckpoint('l1_start', true);
    profile.floorsVisited = Array.from(new Set([...profile.floorsVisited, 12]));
    saveProfile();
    await this.ui.fade(false, 1400);
    this.player.frozen = false;
    this.cutscene = false;
    this.ui.subtitle('……門打開了。還是 12 樓。', '小穎', 4);
    this.ui.hint(isTouch ? '按手電筒鈕開關手電筒' : 'F 鍵開關手電筒', 6);
    this.updateObjective();
    setTimeout(() => {
      if (this.triggers.has('l1_hr_msg')) return;
      this.triggers.add('l1_hr_msg');
      this.ui.toast('人資部', '我們注意到您想離開。請留在原地，我們馬上過去。', 6);
    }, 3500);
  }

  protected updateObjective(): void {
    if (this.mode === 'prologue') return;
    const t = this.triggers;
    if (!t.has('l1_clock_1')) this.ui.objective('穿過辦公區，找到茶水間的打卡鐘');
    else if (!t.has('l1_stapler')) this.ui.objective('茶水間北側：影印室');
    else if (!t.has('l1_g_enter')) this.ui.objective('從影印室西側的門離開');
    else if (!t.has('l1_all_rise')) this.ui.objective('穿過開放辦公區‧東');
    else if (!t.has('l1_g_clear')) {
      const left = [...G_IDS, ...F_IDS].filter((id) => this.enemyById(id).alive).length;
      this.ui.objective(`晨會：撐過去（還剩 ${left} 人）`);
    } else if (!t.has('l1_clock_2')) this.ui.objective('到陳組長辦公室門口打卡');
    else if (!t.has('l1_boss_intro')) this.ui.objective('進入陳組長辦公室');
    else if (!t.has('l1_boss_down')) this.ui.objective('拿到陳組長的簽名');
    else if (!REGION.stairs(this.player.x, this.player.z)) this.ui.objective('到西側的電梯廳，搭電梯下樓');
    else this.ui.objective('搭電梯（9F）');
  }

  protected objectiveTarget(): { x: number; y: number; z: number } | null {
    const t = this.triggers;
    if (this.mode === 'prologue') {
      if (!t.has('p_pickup')) return { x: 10.5, y: 1.5, z: 9.6 };
      return { x: 11, y: 2.3, z: 22.4 };
    }
    if (!t.has('l1_clock_1')) return { x: 36.5, y: 2.1, z: 1.4 };
    if (!t.has('l1_stapler')) return { x: 34.5, y: 1.6, z: -5.5 };
    if (!t.has('l1_g_enter')) return { x: 28.5, y: 2.2, z: -4 };
    if (!t.has('l1_all_rise')) return null;
    if (!t.has('l1_g_clear')) return null;
    if (!t.has('l1_clock_2')) return { x: 11.5, y: 2.1, z: -14.8 };
    if (!t.has('l1_boss_intro')) return { x: 14, y: 2.4, z: -15.6 };
    if (!t.has('l1_boss_down')) return null;
    if (this.level.lockedDoors.has('toI')) return null;
    if (!REGION.stairs(this.player.x, this.player.z)) return { x: 7.5, y: 2.2, z: -21.5 };
    return { x: 3.5, y: 1.6, z: -22 };
  }

  protected override clockMinutes(id: string): number {
    return id === 'l1_clock_2' ? 37 : 2;
  }

  protected override countsAsKilled(e: Enemy): boolean {
    return e.def.id === 'l1_neighbor' && this.triggers.has('l1_seat_shift');
  }

  protected override forcedDrop(e: Enemy): PickupKind | null {
    if (e.def.id === 'l1_neighbor' && !this.flags.neighbor_drop) {
      this.flags.neighbor_drop = true;
      return 'health'; // 教學：第一次處決必掉血量
    }
    return null;
  }

  // ───────────────────── E 影印室 ─────────────────────
  private takeStapler(): void {
    this.giveWeapon('stapler', 24, isTouch ? '取得：訂書手槍　攻擊鈕射擊，對準敵人會自動開火' : '取得：訂書手槍　左鍵射擊　Q／1、2 切換武器');
    this.triggers.add('l1_stapler');
    this.updateObjective();
    setTimeout(() => {
      if (this.triggers.has('l1_printer')) return;
      this.triggers.add('l1_printer');
      sfx.printer();
      this.printerFlash = 2;
      this.showPages();
      this.ui.subtitle('……影印機自己啟動了。', '小穎', 3);
    }, 900);
    // 驚嚇：玩家還看著影印機時，後面的人站起來（看不到的話，等走到門口再觸發）
    setTimeout(() => {
      const p = this.player;
      if (this.triggers.has('l1_copier_scare') || !REGION.copier(p.x, p.z)) return;
      const dx = 36.5 - p.x;
      const dz = -7.2 - p.z;
      const dot = (-Math.sin(p.yaw) * dx - Math.cos(p.yaw) * dz) / Math.hypot(dx, dz);
      if (dot > 0.55) this.triggerAmbush();
    }, 2100);
    setTimeout(() => {
      if (this.triggers.has('l1_door_g')) return;
      this.triggers.add('l1_door_g');
      this.level.setDoorLocked('toG', false);
      sfx.doorUnlock();
      this.ui.subtitle('（西側的門「喀」一聲開了。牆上的海報可以試射。）', '', 4);
    }, 3200);
  }

  private triggerAmbush(): void {
    this.triggers.add('l1_copier_scare');
    const e = this.enemyById('l1_ambusher');
    if (!e.alive) return;
    e.ambush();
    sfx.scare();
    this.player.shake = 1;
  }

  protected override onShotMiss(o: THREE.Vector3, d: THREE.Vector3, wallT: number): boolean {
    if (d.z >= -1e-3) return false;
    const t = (POSTER_Z - o.z) / d.z;
    if (t <= 0 || t > wallT + 0.1) return false;
    const hx = o.x + d.x * t;
    const hy = o.y + d.y * t;
    const ps = this.posters.find((q) => !q.down && Math.abs(hx - q.x) < 0.3 && Math.abs(hy - POSTER_Y) < 0.4);
    if (!ps) return false;
    ps.down = true;
    sfx.paper();
    return true;
  }

  protected override updateFloorEffects(dt: number): void {
    for (const ps of this.posters) {
      if (!ps.down || ps.fall >= 1) continue;
      ps.fall = Math.min(1, ps.fall + dt * 2.5);
      ps.mesh.rotation.x = -ps.fall * (Math.PI / 2);
      ps.mesh.position.set(ps.x, POSTER_Y - ps.fall * (POSTER_Y - 0.02), POSTER_Z + ps.fall * 0.4);
    }
    if (this.gFlash > 0) {
      this.gFlash -= dt;
      const on = this.gFlash > 0 && (settings.reduceFlicker ? true : Math.floor(this.gFlash * 10) % 3 === 0);
      this.level.ceilingLightMat.emissiveIntensity = on ? 0.8 : 0;
      this.ambient.intensity += on ? 0.6 : 0;
    }
    if (this.printerFlash > 0) {
      this.printerFlash -= dt;
      const on = settings.reduceFlicker || Math.floor(this.printerFlash * 12) % 2 === 0;
      this.copierLight.intensity = on ? 2.2 : 0.2;
      if (this.printerFlash <= 0) this.copierLight.intensity = 0.9;
    }
    // G 區：還沒起立前，有人座位的螢幕亮著
    if (this.mode === 'dark' && !this.triggers.has('l1_all_rise')) for (const l of this.gScreens) l.intensity = 2.6;
    // 陳組長辦公室：日光燈一閃一閃
    if (this.triggers.has('l1_boss_intro')) {
      const flick = settings.reduceFlicker ? 1 : Math.random() < 0.06 ? 0.2 : 1;
      const k = this.triggers.has('l1_boss_down') ? 0.6 : 1;
      this.bossLight.intensity = 1.6 * flick * k;
      this.lv.bossLampMat.emissiveIntensity = 0.9 * flick * k;
    }
    // 頭目血條
    if (this.boss.active && this.boss.alive) this.ui.bossBar(this.boss.title, this.boss.frac);
  }

  // ───────────────────── G 晨會 ─────────────────────
  private triggerAllRise(): void {
    this.triggers.add('l1_all_rise');
    sfx.chime();
    setTimeout(() => this.ui.subtitle('全員起立！現在開始晨會。', '小創（廣播）', 4), 900);
    const order = G_IDS.map((id) => this.enemyById(id)).filter((e) => e.alive && e.state === 'seated')
      .sort((a, b) => a.distTo(this.player) - b.distTo(this.player));
    order.forEach((e, i) => this.riseQueue.push({ e, t: 1.4 + i * 0.35 }));
    // 螢幕一台一台熄掉
    this.gScreens.forEach((l, i) => setTimeout(() => (l.intensity = 0), 600 + i * 180));
    this.reinforceT = REINFORCE_DELAY;
    this.updateObjective();
  }

  private openMeetingRoom(): void {
    this.triggers.add('l1_f_open');
    this.level.setDoorLocked('toF', false);
    sfx.doorUnlock();
    this.summon(this.enemyById('l1_f1'), 26.4, -12.6, 0);
    this.summon(this.enemyById('l1_f2'), 25.2, -10.9, 0.5);
    this.ui.subtitle('（小會議室的門開了……地上亮起綠光。）', '', 3);
  }

  private clearOffice(): void {
    this.triggers.add('l1_g_clear');
    this.gFlash = settings.reduceFlicker ? 0.25 : 0.7;
    sfx.blackout();
    this.level.setDoorLocked('toH', false);
    setTimeout(() => this.ui.subtitle('……安靜下來了。', '小穎', 3), 900);
    setTimeout(() => this.ui.hint('小會議室的門開著，可以進去看看（支線）', 4), 2600);
    setTimeout(() => {
      sfx.doorUnlock();
      this.ui.subtitle('（北邊，陳組長辦公室的門開了。）', '', 3);
    }, 4600);
    this.updateObjective();
  }

  private updateGFight(dt: number): void {
    const p = this.player;
    const t = this.triggers;
    if (!t.has('l1_g_enter') && REGION.officeEast(p.x, p.z)) {
      t.add('l1_g_enter');
      this.updateObjective();
    }
    if (!t.has('l1_all_rise') && t.has('l1_g_enter')) {
      const provoked = G_IDS.some((id) => this.enemyById(id).state !== 'seated');
      if ((REGION.officeEast(p.x, p.z) && p.x < 21) || provoked) this.triggerAllRise();
    }
    for (const q of this.riseQueue) {
      q.t -= dt;
      if (q.t <= 0) q.e.rise();
    }
    this.riseQueue = this.riseQueue.filter((q) => q.t > 0);
    if (this.reinforceT > 0) {
      this.reinforceT -= dt;
      if (this.reinforceT <= 0 && !t.has('l1_f_open')) this.openMeetingRoom();
    }
    if (t.has('l1_f_open') && !t.has('l1_g_clear') && [...G_IDS, ...F_IDS].every((id) => !this.enemyById(id).alive)) {
      this.clearOffice();
    }
  }

  // ───────────────────── H 陳組長 ─────────────────────
  private async startBossFight(): Promise<void> {
    this.triggers.add('l1_boss_intro');
    this.bossTries = this.bumpAttempt('l1_boss_try');
    this.level.setDoorLocked('toH', true);
    sfx.doorUnlock();
    sfx.scare();
    this.cutscene = true;
    this.updateObjective();
    await this.bossEntrance(this.boss, '研發一部　直屬主管');
    if (this.dead) return;
    // 鏡頭轉向陳組長
    const p = this.player;
    p.frozen = true;
    const dx = this.boss.x - p.x;
    const dz = this.boss.z - p.z;
    p.yaw = Math.atan2(-dx, -dz);
    p.pitch = 0.05;
    this.ui.subtitle('（門在身後關上了。）', '', 2);
    await wait(1400);
    this.ui.subtitle('小穎，這個 case 交接完了嗎？', '陳組長', 3);
    await wait(2600);
    this.ui.subtitle('你走了，誰來做？', '陳組長', 3);
    await wait(2200);
    if (this.dead) return;
    p.frozen = false;
    this.cutscene = false;
    this.boss.active = true;
    this.boss.hostile = true;
    this.ui.bossBar(this.boss.title, 1);
    if (this.bossTries > 1) this.ui.hint('引誘他撞上桌子或柱子，他會暈眩（受到傷害 ×1.5）', 5);
  }

  private onBossEvent(ev: string): void {
    if (ev === 'telegraph' && !this.flags.l1_charge_tut) {
      // 第一次衝撞：慢動作教學
      this.flags.l1_charge_tut = true;
      this.slowmo = 1.4;
      this.ui.hint(isTouch ? '紅線＝衝撞路線！按「閃避」躲開，讓他撞上桌子或柱子' : '紅線＝衝撞路線！按 Shift 閃避，讓他撞上桌子或柱子', 5);
    } else if (ev === 'daze') {
      this.ui.subtitle('……', '陳組長', 1.2);
      if (!this.flags.l1_daze_tut) {
        this.flags.l1_daze_tut = true;
        this.ui.hint('暈眩中！趁現在攻擊（傷害 ×1.5）', 3);
      }
    } else if (ev === 'phase2') {
      this.ui.subtitle('開會了！所有人進來！', '陳組長', 3);
      this.callAdds();
    } else if (ev === 'call') {
      this.ui.subtitle('開會了！', '陳組長', 2);
      this.callAdds();
    } else if (ev === 'phase3') {
      this.ui.subtitle('這是我最後一次跟你說——', '陳組長', 3);
      this.player.shake = 0.6;
    } else if (ev === 'hitPlayer') {
      this.player.shake = Math.max(this.player.shake, 0.8);
    }
  }

  /** 第 2 階段：叫 2 個人進來（被慰留 2 次以上只叫 1 個） */
  private callAdds(): void {
    const alive = this.bossAdds.filter((e) => e.alive).length;
    const n = (this.bossTries >= 3 ? 1 : 2) - alive;
    for (let i = 0; i < n; i++) {
      const [x, z] = ADD_SPOTS[(this.addSeq + i) % ADD_SPOTS.length];
      const e = this.summonNew(`l1_badd_${this.addSeq++}`, x, z, i * 0.4, this.addSeq % 5);
      this.bossAdds.push(e);
    }
  }

  protected override onEnemyDown(e: Enemy): void {
    if (e === this.boss) void this.bossDefeated();
  }

  private async bossDefeated(): Promise<void> {
    this.triggers.add('l1_boss_down');
    this.ui.bossBar(null);
    sfx.execute();
    this.player.shake = 1;
    this.slowmo = 1.2;
    for (const a of this.bossAdds) if (a.alive) a.kill();
    // 掉落：2 盒彈藥＋急救箱
    this.addPickup('l1_boss_ammo1', 'ammo', this.boss.x + 0.6, this.boss.z, false);
    this.addPickup('l1_boss_ammo2', 'ammo', this.boss.x - 0.6, this.boss.z, false);
    this.addPickup('l1_boss_med', 'medkit', this.boss.x, this.boss.z + 0.6, false);
    await wait(1200);
    this.signatures = Math.max(this.signatures, 1);
    sfx.beep();
    this.ui.stampFx('離職單：簽名 1／5');
    await wait(1600);
    sfx.notify();
    this.ui.subtitle('偵測到交接已完成！不過，您真的要走嗎？', '小創', 5);
    this.afterBoss(false);
    this.saveCheckpoint('l1_boss', true);
    this.updateObjective();
  }

  /** 打贏後的狀態（讀檔時也會呼叫） */
  private afterBoss(loading: boolean): void {
    this.boss.active = false;
    if (loading) {
      this.boss.remove();
      this.signatures = Math.max(this.signatures, 1);
      this.triggers.add('l1_boss_intro');
    }
    this.level.setDoorLocked('toH', false);
    this.level.setDoorLocked('toI', false);
    if (!loading) {
      sfx.doorUnlock();
      setTimeout(() => this.ui.hint('西側的電梯廳解鎖了', 3), 2000);
    }
    if (!this.memoProp) this.memoProp = this.addProp(tex.note, 14.5, 0.79, -25.4, 0.2);
  }

  // ───────────────────── 每幀 ─────────────────────
  protected override updatePrologue(): void {
    for (const e of this.enemies) {
      if (e.isBoss || this.byeSaid.has(e.def.id) || e.distTo(this.player) > 2.2) continue;
      this.byeSaid.add(e.def.id);
      const line = e.def.id === 'l1_neighbor' ? BYE_LINES[5] : BYE_LINES[this.byeSaid.size % 5];
      this.ui.subtitle(line, '同事', 2.5);
    }
  }

  protected override updateFloor(dt: number): void {
    const p = this.player;
    const t = this.triggers;
    const inOffice = REGION.officeWest(p.x, p.z);
    const neighbor = this.enemyById('l1_neighbor');

    if (!t.has('l1_neighbor_fight') && inOffice && p.z < 13.5) {
      t.add('l1_neighbor_fight');
      neighbor.rise();
      this.ui.subtitle('好的！我很樂意協助您加班。', '鄰座同事', 4);
      this.ui.hint('左鍵（手機：攻擊鈕）揮動美工刀', 5);
    }
    if (!t.has('l1_chuang_2') && !neighbor.alive && Math.hypot(p.x - 10.5, p.z - 10.5) < 2.2) {
      t.add('l1_chuang_2');
      this.setPlayerScreenPopup(true);
      sfx.notify();
      this.ui.subtitle('您好！偵測到您有離職意圖，需要我幫您取消嗎？', '小創', 5);
    }
    if (!t.has('l1_phone') && inOffice && p.x > 17) {
      t.add('l1_phone');
      sfx.phoneRing();
    }
    if (!t.has('l1_seat_shift') && t.has('l1_clock_1') && inOffice && neighbor.state === 'dead') {
      t.add('l1_seat_shift');
      neighbor.reseat();
      neighbor.glowEyes = true;
    }
    if (!t.has('l1_copier_scare') && t.has('l1_stapler') && REGION.copier(p.x, p.z) && p.x < 32) this.triggerAmbush();
    this.updateGFight(dt);
    if (!t.has('l1_shop_hint') && t.has('l1_clock_1') && p.overtimePay > 0 && REGION.pantry(p.x, p.z)) {
      t.add('l1_shop_hint');
      this.ui.hint('茶水間的「員工福利販賣機」可以用加班費買升級', 4);
    }
    // 走進陳組長辦公室（過了門口一格）→ 門關上、開打
    if (!t.has('l1_boss_intro') && t.has('l1_g_clear') && p.z < -17.2 && p.x > H_ROOM.x0 && p.x < H_ROOM.x1 + 1) void this.startBossFight();
    // 走到電梯門口：搭電梯（結算在電梯裡的螢幕）
    if (t.has('l1_boss_down') && !t.has('l1_stairs') && Math.hypot(p.x - 3.5, p.z + 25.3) < 1.1) {
      t.add('l1_stairs');
      this.clearFloor();
    }
    if (t.has('l1_boss_down') && REGION.stairs(p.x, p.z) && !t.has('l1_stairs_obj')) {
      t.add('l1_stairs_obj');
      this.updateObjective();
    }
  }

  protected override updateAmbience(dt: number): void {
    super.updateAmbience(dt);
    if (this.mode === 'dark') {
      this.flickTimer -= dt;
      if (this.flickTimer <= 0) {
        this.flickTimer = 0.05 + Math.random() * 1.5;
        const dip = !settings.reduceFlicker && Math.random() < 0.25;
        this.exitLights[0].intensity = dip ? 0.4 : 2.2;
      }
    }
  }
}
