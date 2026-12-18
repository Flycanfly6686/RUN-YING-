// 12F 的遊戲流程：序章（燈亮）→ 停電 → 第 1 層（關卡文件 §3、§4）
import * as THREE from 'three';
import { Level, REGION, CELLS } from './level';
import { Player, PLAYER, STAPLER, type WeaponId } from './player';
import { Enemy, type EnemyDef, type EnemyHost } from './enemy';
import { type Input, isTouch } from './input';
import type { UI } from './ui';
import { sfx } from './audio';
import { settings } from './settings';
import { tex } from './textures';
import { type SaveData, SAVE_VERSION, writeSave, profile, saveProfile } from './save';
import { PAY, SHOP_12F } from './upgrades';

type ShopState = 'buy' | 'owned' | 'poor' | 'soldout';

const ENEMY_DEFS: EnemyDef[] = [
  // 鄰座同事：劇情強制戰鬥（關卡文件 §4 B/C）
  { id: 'l1_neighbor', seatX: 11.5, seatZ: 10.5, dir: -1, outfit: 0, aggro: 0, leash: false },
  // 可繞過的永久員工
  { id: 'l1_clerk_a', seatX: 4.5, seatZ: 2.5, dir: 1, outfit: 1, aggro: 3, leash: true },
  { id: 'l1_clerk_b', seatX: 16.5, seatZ: 5.5, dir: -1, outfit: 2, aggro: 3, leash: true },
  { id: 'l1_clerk_c', seatX: 3.5, seatZ: 10.5, dir: -1, outfit: 3, aggro: 3, leash: true },
  // 影印機後方：驚嚇 #1（關卡文件 §4 E）
  { id: 'l1_ambusher', seatX: 36.5, seatZ: -7.2, dir: 1, outfit: 4, aggro: 0, leash: false },
];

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

const CHECKPOINTS: Record<string, { x: number; z: number; yaw: number }> = {
  l1_start: { x: 9, z: 21.6, yaw: 0 },
  l1_clock_1: { x: 36.5, z: 2.4, yaw: Math.PI },
};

type PickupKind = 'medkit' | 'health' | 'battery' | 'ammo';

interface Poster {
  x: number;
  mesh: THREE.Mesh;
  down: boolean;
  fall: number;
}

interface Impact {
  mesh: THREE.Mesh;
  t: number;
}

interface Pickup {
  id: string;
  kind: PickupKind;
  x: number;
  z: number;
  mesh: THREE.Mesh;
  taken: boolean;
  saved: boolean;
}

interface Interactable {
  id: string;
  x: number;
  z: number;
  r: number;
  label: () => string | null;
  act: () => void;
}

export interface GameCallbacks {
  onDeath: (info: { cause: string; time: string }) => void;
  onEnd: (stats: { time: string; kills: number; executions: number; deaths: number; notes: number }) => void;
}

export function fmtTime(sec: number): string {
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export class Game {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(68, 16 / 9, 0.05, 60);
  readonly level = new Level();
  readonly player: Player;
  readonly enemies: Enemy[] = [];
  private pickups: Pickup[] = [];
  private interactables: Interactable[] = [];
  mode: 'prologue' | 'dark' = 'prologue';
  readonly triggers = new Set<string>();
  flags: Record<string, boolean> = {};
  stats = { kills: 0, executions: 0, deaths: 0 };
  playTime = 0;
  private lifeTime = 0;
  signatures = 0;
  checkpoint = 'l1_start';
  private clockCount = 0;
  private field = new Int16Array(CELLS);
  private posters: Poster[] = [];
  private impacts: Impact[] = [];
  private impactGeo = new THREE.PlaneGeometry(0.08, 0.08);
  private impactMat = new THREE.MeshBasicMaterial({ color: 0xfff2b0, side: THREE.DoubleSide });
  private pagesProp: THREE.Mesh | null = null;
  private copierLight = new THREE.PointLight(0x9fd8ff, 0, 4.5, 1.2);
  private printerFlash = 0;
  private reloadHintShown = false;
  private emptyHintShown = false;
  private fieldTimer = 0;
  private ambient = new THREE.AmbientLight(0xffffff, 1);
  private hemi = new THREE.HemisphereLight(0xffffff, 0x55606a, 1);
  private exitLights: THREE.PointLight[] = [];
  private clockLight = new THREE.PointLight(0xffd9a0, 0, 5, 1.4);
  private cutscene = false;
  private closeNote: (() => void) | null = null;
  /** 用空白鍵關掉筆記時，同一下按鍵不要變成跳躍 */
  private readonly onModalClosed = (): void => {
    this.closeNote = null;
    this.input.consume('jump');
  };
  private exec: { enemy: Enemy; t: number; done: boolean } | null = null;
  private dead = false;
  private deathCause = '';
  private keyTimer = 0;
  private heartTimer = 0;
  private flickTimer = 0;
  private dropSeq = 0;
  private byeSaid = new Set<string>();
  private stunHintShown = false;
  private currentPrompt: Interactable | null = null;

  constructor(private ui: UI, private input: Input, private cb: GameCallbacks) {
    this.scene.add(this.level.group);
    this.scene.add(this.camera);
    this.scene.add(this.ambient, this.hemi, this.clockLight);
    this.clockLight.position.set(36.5, 2.1, 1.8);
    for (const [x, z] of [[7, 16.6], [27.4, 11]]) {
      const l = new THREE.PointLight(0x4dff88, 0, 7, 1.5);
      l.position.set(x, 2.5, z);
      this.exitLights.push(l);
      this.scene.add(l);
    }
    this.player = new Player(this.camera);
    for (const d of [...ENEMY_DEFS, ...PROLOGUE_ONLY]) {
      const e = new Enemy({ ...d });
      this.enemies.push(e);
      this.scene.add(e.mesh, e.corpse);
    }
    this.addPickup('l1_med_d', 'medkit', 37.3, 10.2, true);
    // 影印室：進大戰前資源給足（關卡文件 §4 E、§7.2）
    this.addPickup('l1_ammo_e1', 'ammo', 37.6, -2.4, true);
    this.addPickup('l1_ammo_e2', 'ammo', 30.6, -2.2, true);
    this.addPickup('l1_ammo_practice', 'ammo', 31.5, -8.3, true);
    // 便利貼（筆記①）與歡送卡的模型
    this.addProp(tex.note, 11.8, 0.77, 9.7, 0.18);
    this.addProp(tex.card, 10.1, 0.77, 9.6, 0.22);
    // 影印機面板的冷光
    this.copierLight.position.set(36, 1.4, -4.6);
    this.scene.add(this.copierLight);
    // 練習用海報
    for (const x of POSTER_X) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(0.55, 0.75),
        new THREE.MeshLambertMaterial({ map: tex.poster, side: THREE.DoubleSide }),
      );
      m.position.set(x, POSTER_Y, POSTER_Z);
      this.scene.add(m);
      this.posters.push({ x, mesh: m, down: false, fall: 0 });
    }
    // 往 G 區的門：撿起訂書機前鎖著
    this.level.setDoorLocked('toG', true);
    // 影印機後方的永久員工：觸發前看不到
    this.enemyById('l1_ambusher').mesh.visible = false;
    this.buildInteractables();
  }

  private enemyById(id: string): Enemy {
    return this.enemies.find((e) => e.def.id === id)!;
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

  loadFrom(d: SaveData): void {
    this.setMode('dark');
    d.world.triggersFired.forEach((t) => this.triggers.add(t));
    this.flags = { ...d.flags };
    this.stats = { ...d.stats };
    this.playTime = d.playTimeSec;
    this.checkpoint = d.checkpoint;
    this.signatures = d.player.signatures;
    this.clockCount = this.triggers.has('l1_clock_1') ? 1 : 0;
    const p = this.player;
    p.hp = d.player.hp;
    p.armor = d.player.armor;
    p.battery = d.player.flashlightBattery;
    p.weapons = [...d.player.weapons];
    p.hasFlashlight = true;
    p.reserve = d.player.ammo?.stapler ?? 0;
    p.clip = d.player.clip?.stapler ?? 0;
    p.current = (d.player.current as WeaponId) ?? 'cutter';
    if (!p.weapons.includes(p.current)) p.current = 'cutter';
    p.overtimePay = d.player.overtimePay ?? 0;
    (d.player.upgrades ?? []).forEach((u) => p.upgrades.add(u));
    const cp = CHECKPOINTS[d.checkpoint] ?? CHECKPOINTS.l1_start;
    p.x = cp.x;
    p.z = cp.z;
    p.yaw = cp.yaw;
    for (const id of d.world.enemiesKilled) {
      const e = this.enemies.find((en) => en.def.id === id);
      if (!e) continue;
      e.kill();
      if (id === 'l1_neighbor' && this.triggers.has('l1_seat_shift')) {
        e.reseat();
        e.glowEyes = true;
      }
    }
    // 讀檔時鄰座同事還活著：之後當一般永久員工處理
    const nb = this.enemies.find((e) => e.def.id === 'l1_neighbor')!;
    if (this.triggers.has('l1_neighbor_fight') && nb.state === 'seated' && !this.triggers.has('l1_seat_shift')) nb.def.aggro = 3;
    for (const id of d.world.pickupsTaken) {
      const pk = this.pickups.find((x) => x.id === id);
      if (pk) this.takePickup(pk, true);
    }
    if (this.triggers.has('l1_chuang_2')) this.setPlayerScreenPopup(true);
    // 影印室的狀態
    if (this.triggers.has('l1_printer')) this.showPages();
    if (this.triggers.has('l1_door_g')) this.level.setDoorLocked('toG', false);
    const amb = this.enemyById('l1_ambusher');
    if (this.triggers.has('l1_copier_scare') && amb.alive) {
      amb.mesh.visible = true;
      amb.def.aggro = 3;
    }
    this.ui.setViewmodel(p.weapons.length ? p.current : null);
    this.updateObjective();
  }

  // ───────────────────── 模式切換 ─────────────────────
  private setMode(mode: 'prologue' | 'dark'): void {
    this.mode = mode;
    if (mode === 'prologue') {
      this.scene.background = new THREE.Color(0xbfc3ba);
      this.scene.fog = new THREE.Fog(0xbfc3ba, 14, 50);
      this.hemi.intensity = 1.1;
      this.level.ceilingLightMat.emissiveIntensity = 1;
      this.level.exitSignMat.emissiveIntensity = 0.5;
      this.exitLights.forEach((l) => (l.intensity = 0));
      this.clockLight.intensity = 0;
      this.enemies.forEach((e) => (e.glowEyes = false));
    } else {
      this.scene.background = new THREE.Color(0x000000);
      this.scene.fog = new THREE.Fog(0x000000, 2, 16);
      this.hemi.intensity = 0;
      this.ambient.color.setHex(0x40504a);
      this.level.ceilingLightMat.emissiveIntensity = 0;
      this.level.exitSignMat.emissiveIntensity = 1;
      this.exitLights.forEach((l) => (l.intensity = 2.2));
      this.clockLight.intensity = 1.8;
      this.copierLight.intensity = 0.9;
      this.level.setDoorLocked('pantry', false);
      for (const e of this.enemies) {
        if (e.def.id.startsWith('p_')) e.remove();
        else e.glowEyes = true;
      }
      sfx.startHum();
    }
    this.applyBrightness();
  }

  private applyBrightness(): void {
    if (this.mode === 'prologue') {
      this.ambient.color.setHex(0xffffff);
      this.ambient.intensity = 0.55 + (settings.brightness / 100) * 0.3;
    } else {
      // 亮度設定：恐怖遊戲太暗時可調（UI 文件 §8.4）
      this.ambient.intensity = 0.3 + (settings.brightness / 100) * 1.1;
    }
  }

  // ───────────────────── 物件 ─────────────────────
  private addProp(t: THREE.Texture, x: number, y: number, z: number, size: number): void {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size * 0.75), new THREE.MeshLambertMaterial({ map: t }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    this.scene.add(m);
  }

  private addPickup(id: string, kind: PickupKind, x: number, z: number, saved: boolean): void {
    const t = kind === 'battery' ? tex.battery : kind === 'ammo' ? tex.ammo : tex.medkit;
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.4, 0.4),
      new THREE.MeshLambertMaterial({ map: t, alphaTest: 0.5, side: THREE.DoubleSide, emissive: 0x222222 }),
    );
    mesh.position.set(x, 0.3, z);
    this.scene.add(mesh);
    this.pickups.push({ id, kind, x, z, mesh, taken: false, saved });
  }

  private takePickup(pk: Pickup, silent = false): void {
    pk.taken = true;
    pk.mesh.visible = false;
    if (silent) return;
    const p = this.player;
    if (pk.kind === 'medkit') p.hp = Math.min(PLAYER.maxHp, p.hp + 25);
    if (pk.kind === 'health') p.hp = Math.min(PLAYER.maxHp, p.hp + 15);
    if (pk.kind === 'battery') p.battery = Math.min(1, p.battery + (pk.saved ? 0.4 : 0.2));
    const ammoAmount = pk.saved ? STAPLER.boxAmmo : 12;
    if (pk.kind === 'ammo') p.reserve = Math.min(STAPLER.maxReserve, p.reserve + ammoAmount);
    sfx.pickup();
    const names: Record<PickupKind, string> = {
      medkit: '急救箱 +25',
      health: '血量 +15',
      battery: '電池',
      ammo: `訂書針 +${ammoAmount}`,
    };
    this.ui.hint(names[pk.kind], 1.5);
  }

  private showPages(): void {
    if (this.pagesProp) return;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.3), new THREE.MeshLambertMaterial({ map: tex.pages }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(36.2, 1.21, -5.3);
    this.scene.add(m);
    this.pagesProp = m;
  }

  private setPlayerScreenPopup(on: boolean): void {
    const m = this.level.playerScreen.material as THREE.MeshLambertMaterial;
    m.map = on ? tex.screenPopup : tex.screen;
    m.emissiveMap = m.map;
    m.needsUpdate = true;
  }

  private buildInteractables(): void {
    const add = (i: Interactable) => this.interactables.push(i);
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
    for (const ex of [9, 13]) {
      add({
        id: `elevator_${ex}`, x: ex, z: 22.2, r: 1.4,
        label: () => (isPro() ? '搭電梯（1F）' : '電梯'),
        act: () => {
          if (!isPro()) return this.ui.subtitle('電梯維護中。', '面板');
          if (!this.triggers.has('p_pickup')) return this.ui.subtitle('（抽屜還沒收拾。）');
          void this.blackout();
        },
      });
    }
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
    add({
      id: 'clock', x: 36.5, z: 1.9, r: 1.5,
      label: () => (isPro() ? null : '打卡'),
      act: () => this.clockIn(),
    });
    add({
      id: 'vending', x: 37.7, z: 3.5, r: 1.6,
      label: () => (isPro() ? null : '員工福利販賣機'),
      act: () => this.openShop(),
    });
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
      label: () => (isPro() ? null : this.level.lockedDoors.has('toG') ? '門' : '前往 開放辦公區‧東'),
      act: () => {
        if (this.level.lockedDoors.has('toG')) return this.ui.subtitle('「權限不足」', '門禁面板');
        this.input.clear();
        this.cb.onEnd({
          time: fmtTime(this.playTime),
          kills: this.stats.kills,
          executions: this.stats.executions,
          deaths: this.stats.deaths,
          notes: ['note_found_01', 'note_found_03'].filter((k) => this.flags[k]).length,
        });
      },
    });
    add({
      id: 'board', x: 20, z: 16.8, r: 1.6,
      label: () => '查看 逃生平面圖',
      act: () => {
        this.closeNote = this.ui.showMap(this.onModalClosed);
      },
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
    const cp = CHECKPOINTS.l1_start;
    this.player.x = cp.x;
    this.player.z = cp.z;
    this.player.yaw = cp.yaw;
    this.player.pitch = 0;
    this.triggers.add('l1_return');
    this.saveCheckpoint('l1_start', true);
    profile.floorsVisited = Array.from(new Set([...profile.floorsVisited, 12]));
    saveProfile();
    await this.ui.fade(false, 1400);
    this.player.frozen = false;
    this.cutscene = false;
    this.ui.subtitle('……門打開了。還是 12 樓。', '小穎', 4);
    this.ui.hint('右鍵（手機：手電筒鈕）開關手電筒', 6);
    this.updateObjective();
    setTimeout(() => {
      if (this.triggers.has('l1_hr_msg')) return;
      this.triggers.add('l1_hr_msg');
      this.ui.toast('人資部', '我們注意到您想離開。請留在原地，我們馬上過去。', 6);
    }, 3500);
  }

  private updateObjective(): void {
    if (this.mode === 'prologue') return;
    if (!this.triggers.has('l1_clock_1')) this.ui.objective('穿過辦公區，找到茶水間的打卡鐘');
    else if (!this.triggers.has('l1_stapler')) this.ui.objective('茶水間北側：影印室');
    else this.ui.objective('從影印室西側的門離開');
  }

  // ───────────────────── E 影印室 ─────────────────────
  /** 撿起訂書機 → 影印機自己啟動 → 往 G 區的門解鎖（關卡文件 §4 E） */
  private takeStapler(): void {
    const p = this.player;
    if (!p.weapons.includes('stapler')) p.weapons.push('stapler');
    p.clip = p.clipSize;
    p.reserve = Math.min(STAPLER.maxReserve, p.reserve + 24);
    this.switchWeapon('stapler', true);
    this.triggers.add('l1_stapler');
    sfx.pickup();
    this.ui.hint(isTouch ? '取得：訂書機　攻擊鈕射擊，對準敵人會自動開火' : '取得：訂書機　左鍵射擊　Q／1、2 切換武器', 5);
    this.updateObjective();
    setTimeout(() => {
      if (this.triggers.has('l1_printer')) return;
      this.triggers.add('l1_printer');
      sfx.printer();
      this.printerFlash = 2;
      this.showPages();
      this.ui.subtitle('……影印機自己啟動了。', '小穎', 3);
    }, 900);
    setTimeout(() => {
      if (this.triggers.has('l1_door_g')) return;
      this.triggers.add('l1_door_g');
      this.level.setDoorLocked('toG', false);
      sfx.doorUnlock();
      this.ui.subtitle('（西側的門「喀」一聲開了。牆上的海報可以試射。）', '', 4);
    }, 3200);
  }

  /** 驚嚇 #1：走向門口時，影印機後方的永久員工撲出來 */
  private triggerAmbush(): void {
    this.triggers.add('l1_copier_scare');
    const e = this.enemyById('l1_ambusher');
    if (!e.alive) return;
    e.mesh.visible = true;
    e.glowEyes = true;
    e.ambush();
    sfx.scare();
    this.player.shake = 1;
  }

  // ───────────────────── 武器 ─────────────────────
  private switchWeapon(w: WeaponId, silent = false): void {
    const p = this.player;
    if (!p.weapons.includes(w) || (p.current === w && !silent)) return;
    p.current = w;
    p.reloadT = 0;
    p.attackCd = Math.max(p.attackCd, 0.25);
    this.ui.setViewmodel(w);
    if (!silent) sfx.menuMove();
  }

  private handleWeaponKeys(): void {
    const p = this.player;
    if (this.input.consume('w1')) this.switchWeapon('cutter');
    if (this.input.consume('w2')) this.switchWeapon('stapler');
    if (this.input.consume('switch') && p.weapons.length > 1) {
      const i = p.weapons.indexOf(p.current);
      this.switchWeapon(p.weapons[(i + 1) % p.weapons.length] as WeaponId);
    }
    if (this.input.consume('reload')) this.startReload();
  }

  private startReload(): void {
    const p = this.player;
    if (p.current !== 'stapler' || p.reloadT > 0 || p.clip >= p.clipSize || p.reserve <= 0) return;
    p.reloadT = p.reloadTime;
    sfx.reload();
    this.ui.reloadAnim(p.reloadTime);
  }

  private updateReload(dt: number): void {
    const p = this.player;
    if (p.reloadT <= 0) return;
    p.reloadT -= dt;
    if (p.reloadT <= 0) {
      p.reloadT = 0;
      const n = Math.min(p.clipSize - p.clip, p.reserve);
      p.clip += n;
      p.reserve -= n;
    }
  }

  /** 從鏡頭射出的子彈：回傳打到的敵人（與距離） */
  private traceShot(assist: number): { enemy: Enemy | null; t: number; poster: Poster | null } {
    const o = this.camera.position;
    const d = new THREE.Vector3();
    this.camera.getWorldDirection(d);
    const wallT = this.level.rayDistance(o.x, o.y, o.z, d.x, d.y, d.z, STAPLER.range);
    let best: Enemy | null = null;
    let bestT = wallT;
    for (const e of this.enemies) {
      if (!e.alive || !e.mesh.visible) continue;
      // 敵人當成直立圓柱：半徑 0.35，高度依姿勢
      const top = e.state === 'seated' ? 1.25 : 1.65;
      const ox = o.x - e.x;
      const oz = o.z - e.z;
      const a = d.x * d.x + d.z * d.z;
      const b = 2 * (ox * d.x + oz * d.z);
      const c = ox * ox + oz * oz - 0.35 * 0.35;
      const disc = b * b - 4 * a * c;
      if (disc < 0 || a < 1e-6) continue;
      const t = (-b - Math.sqrt(disc)) / (2 * a);
      if (t <= 0 || t >= bestT) continue;
      const y = o.y + d.y * t;
      if (y < 0 || y > top) continue;
      best = e;
      bestT = t;
    }
    // 手機：輔助瞄準（準星附近的敵人會吸附）
    if (!best && assist > 0) {
      const cos = Math.cos(assist);
      let bestDot = cos;
      for (const e of this.enemies) {
        if (!e.alive || !e.mesh.visible || e.state === 'seated') continue;
        const v = new THREE.Vector3(e.x - o.x, 1.1 - o.y, e.z - o.z);
        const dist = v.length();
        if (dist > 15) continue;
        const dot = v.normalize().dot(d);
        if (dot < bestDot || !this.level.lineOfSight(o.x, o.z, e.x, e.z)) continue;
        bestDot = dot;
        best = e;
        bestT = dist;
      }
    }
    // 海報（北牆）
    let poster: Poster | null = null;
    if (!best && d.z < -1e-3) {
      const t = (POSTER_Z - o.z) / d.z;
      if (t > 0 && t <= wallT + 0.1) {
        const hx = o.x + d.x * t;
        const hy = o.y + d.y * t;
        poster = this.posters.find((ps) => !ps.down && Math.abs(hx - ps.x) < 0.3 && Math.abs(hy - POSTER_Y) < 0.4) ?? null;
      }
    }
    return { enemy: best, t: best ? bestT : wallT, poster };
  }

  private fireStapler(): void {
    const p = this.player;
    if (p.reloadT > 0 || p.attackCd > 0) return;
    if (p.clip <= 0) {
      if (p.reserve > 0) this.startReload();
      else {
        sfx.empty();
        p.attackCd = 0.3;
        if (!this.emptyHintShown) {
          this.emptyHintShown = true;
          this.ui.hint('沒有訂書針了：撿彈藥盒，或改用美工刀（1／Q）', 4);
        }
      }
      return;
    }
    p.clip--;
    p.attackCd = STAPLER.cooldown;
    p.recoil = Math.min(0.08, p.recoil + 0.025);
    sfx.staple();
    this.ui.fire();
    const hit = this.traceShot(isTouch ? 0.12 : 0);
    const o = this.camera.position;
    const d = new THREE.Vector3();
    this.camera.getWorldDirection(d);
    if (hit.enemy) {
      setTimeout(() => sfx.hit(), 40);
      if (hit.enemy.damage(STAPLER.damage, p)) this.onKill(hit.enemy);
    } else if (hit.poster) {
      hit.poster.down = true;
      sfx.paper();
    } else {
      this.spawnImpact(o.x + d.x * (hit.t - 0.02), o.y + d.y * (hit.t - 0.02), o.z + d.z * (hit.t - 0.02));
    }
    if (p.clip === 0 && p.reserve > 0) {
      if (!this.reloadHintShown) {
        this.reloadHintShown = true;
        this.ui.hint(isTouch ? '彈匣空了，自動換彈（也可以按「換彈」）' : '彈匣空了，自動換彈（也可以按 R）', 4);
      }
      setTimeout(() => this.startReload(), 250);
    }
  }

  private spawnImpact(x: number, y: number, z: number): void {
    const m = new THREE.Mesh(this.impactGeo, this.impactMat);
    m.position.set(x, y, z);
    m.lookAt(this.camera.position);
    this.scene.add(m);
    this.impacts.push({ mesh: m, t: 0.12 });
  }

  private updateEffects(dt: number): void {
    for (const im of this.impacts) {
      im.t -= dt;
      if (im.t <= 0) this.scene.remove(im.mesh);
    }
    this.impacts = this.impacts.filter((im) => im.t > 0);
    for (const ps of this.posters) {
      if (!ps.down || ps.fall >= 1) continue;
      // 海報被打下來：往前倒並掉到地上
      ps.fall = Math.min(1, ps.fall + dt * 2.5);
      ps.mesh.rotation.x = -ps.fall * (Math.PI / 2);
      ps.mesh.position.set(ps.x, POSTER_Y - ps.fall * (POSTER_Y - 0.02), POSTER_Z + ps.fall * 0.4);
    }
    // 影印機啟動：面板燈閃爍
    if (this.printerFlash > 0) {
      this.printerFlash -= dt;
      const on = settings.reduceFlicker || Math.floor(this.printerFlash * 12) % 2 === 0;
      this.copierLight.intensity = on ? 2.2 : 0.2;
      if (this.printerFlash <= 0) this.copierLight.intensity = 0.9;
    }
  }

  /** 擊倒：統計＋加班費 */
  private onKill(_e: Enemy): void {
    this.stats.kills++;
    this.addPay(PAY.kill);
  }

  private addPay(n: number): void {
    this.player.overtimePay += n;
    this.ui.payPopup(n);
  }

  // ───────────────────── 販賣機 ─────────────────────
  private openShop(sel = 0): void {
    if (sel === 0) sfx.menuMove();
    this.input.clear();
    const p = this.player;
    const items = SHOP_12F.map((u) => ({
      id: u.id,
      name: u.name,
      desc: u.desc,
      price: u.price,
      state: (u.soldOut ? 'soldout' : p.upgrades.has(u.id) ? 'owned' : p.overtimePay < u.price ? 'poor' : 'buy') as ShopState,
    }));
    this.closeNote = this.ui.showShop(items, p.overtimePay, sel, (id, idx) => this.buy(id, idx), this.onModalClosed);
  }

  private buy(id: string, idx: number): void {
    const p = this.player;
    const u = SHOP_12F.find((x) => x.id === id);
    if (!u) return;
    if (u.soldOut) {
      sfx.empty();
      this.ui.subtitle('「員工旅遊：本年度取消。感謝您的體諒。」', '販賣機');
    } else if (p.upgrades.has(id)) {
      sfx.empty();
    } else if (p.overtimePay < u.price) {
      sfx.empty();
      this.ui.subtitle('加班費不足。處決可以拿到比較多。', '販賣機');
    } else {
      p.overtimePay -= u.price;
      p.upgrades.add(id);
      sfx.beep();
      this.ui.subtitle(`已購買：${u.name}（${u.desc}）`, '販賣機', 3);
      this.flags[`upg_${id}`] = true;
    }
    // 重新整理畫面，游標留在原處（升級彈匣時順便補滿）
    if (id === 'raise' && p.upgrades.has('raise') && p.weapons.includes('stapler')) {
      const n = Math.min(p.clipSize - p.clip, p.reserve);
      p.clip += n;
      p.reserve -= n;
    }
    this.openShop(idx);
  }

  /** 暫停時把筆記／販賣機關掉，避免回來時卡住 */
  closeModal(): void {
    if (this.closeNote) {
      const c = this.closeNote;
      this.closeNote = null;
      c();
    }
  }

  private openNote(title: string, author: string, body: string): void {
    sfx.paper();
    this.input.clear();
    this.closeNote = this.ui.showNote(title, author, body, this.onModalClosed);
  }

  private collectNote(id: string, title: string, author: string, body: string): void {
    this.flags[`note_found_${id.slice(-2)}`] = true;
    if (!profile.notesCollected.includes(id)) {
      profile.notesCollected.push(id);
      saveProfile();
    }
    this.openNote(title, author, body);
    const n = ['note_found_01', 'note_found_03'].filter((k) => this.flags[k]).length;
    setTimeout(() => this.ui.hint(`前離職者筆記 ${n}／15`, 2.5), 300);
  }

  private clockIn(): void {
    const busy = this.enemies.some((e) => e.alive && (e.state === 'chase' || e.state === 'windup') && e.distTo(this.player) < 12);
    if (busy) {
      this.ui.subtitle('系統忙碌中。', '打卡鐘');
      return;
    }
    this.clockCount++;
    const minutes = 2 + (this.clockCount - 1) * 35;
    sfx.beep();
    this.player.battery = 1;
    const first = !this.triggers.has('l1_clock_1');
    this.triggers.add('l1_clock_1');
    const ok = this.saveCheckpoint('l1_clock_1');
    this.ui.stampFx(ok ? '✓ 已打卡' : '！檔案寫入失敗');
    this.ui.subtitle(`打卡成功。您今天已工作 10 小時 ${minutes} 分。`, '打卡鐘', 4);
    if (first) setTimeout(() => this.ui.hint('打卡＝存檔。手電筒也充滿了。', 4), 800);
    this.updateObjective();
  }

  saveCheckpoint(checkpoint: string, silent = false): boolean {
    this.checkpoint = checkpoint;
    const p = this.player;
    const data: SaveData = {
      version: SAVE_VERSION,
      slot: 1,
      savedAt: new Date().toISOString(),
      playTimeSec: Math.floor(this.playTime),
      difficulty: 'normal',
      level: 1,
      checkpoint,
      player: {
        hp: p.hp,
        armor: p.armor,
        weapons: [...p.weapons],
        signatures: this.signatures,
        flashlightBattery: p.battery,
        items: [],
        ammo: { stapler: p.reserve },
        clip: { stapler: p.clip },
        current: p.current,
        overtimePay: p.overtimePay,
        upgrades: [...p.upgrades],
      },
      world: {
        enemiesKilled: this.enemies.filter((e) => !e.def.id.startsWith('p_') && (!e.alive || this.triggers.has('l1_seat_shift') && e.def.id === 'l1_neighbor')).map((e) => e.def.id),
        pickupsTaken: this.pickups.filter((x) => x.taken && x.saved).map((x) => x.id),
        triggersFired: [...this.triggers],
      },
      flags: { ...this.flags },
      stats: { ...this.stats },
    };
    const ok = writeSave(data);
    if (!ok && !silent) this.ui.toast('系統', '檔案寫入失敗，進度可能無法保存。');
    return ok;
  }

  // ───────────────────── 主迴圈 ─────────────────────
  update(dt: number): void {
    if (this.closeNote) {
      // 筆記開著時遊戲暫停；左鍵／互動鍵也能關閉（販賣機的 E 是「購買」，由介面處理）
      const shop = this.ui.shopOpen;
      const click = this.input.consume('attack');
      const use = this.input.consume('interact');
      this.input.consume('jump');
      if (click || (use && !shop)) this.closeNote?.();
      return;
    }
    if (this.dead) return;
    this.playTime += dt;
    this.lifeTime += dt;
    const p = this.player;
    this.applyBrightness();

    if (this.exec) this.updateExecution(dt);
    p.update(dt, this.input, this.level);

    // 敵人尋路用的距離場
    this.fieldTimer -= dt;
    if (this.fieldTimer <= 0) {
      this.fieldTimer = 0.25;
      this.level.distanceField(p.x, p.z, this.field);
    }
    const host: EnemyHost = {
      level: this.level,
      playerPos: p,
      playerField: this.field,
      hostile: this.mode === 'dark',
      flashlightHits: (x, z) => p.lightHits(x, z, this.level),
      damagePlayer: (n) => this.hurtPlayer(n),
    };
    for (const e of this.enemies) e.update(dt, host);
    this.separateEnemies();

    this.updateReload(dt);
    if (!p.frozen && !this.cutscene) {
      this.handleWeaponKeys();
      this.handleAttack();
      this.handleExecute();
      this.handleInteract();
    } else {
      for (const a of ['attack', 'interact', 'execute', 'reload', 'switch', 'w1', 'w2'] as const) this.input.consume(a);
    }
    this.updateEffects(dt);
    this.updatePickups(dt);
    this.updateTriggers();
    this.updateAmbience(dt);
    this.sync();
  }

  /** 暫停或開著畫面時也要讓畫面正常顯示 */
  sync(): void {
    for (const e of this.enemies) e.sync(this.camera);
    for (const pk of this.pickups) {
      if (pk.taken) continue;
      pk.mesh.rotation.y = Math.atan2(this.camera.position.x - pk.x, this.camera.position.z - pk.z);
    }
    const p = this.player;
    const stunnedNear = this.findExecutable() !== null;
    if (stunnedNear && !this.stunHintShown) {
      this.stunHintShown = true;
      this.ui.hint('敵人「當機」了！靠近按 F 處決，處決必定掉落補給', 5);
    }
    this.ui.updateHud(
      {
        hp: p.hp,
        armor: p.armor,
        battery: p.battery,
        flashlightOn: p.flashlightOn,
        hasFlashlight: p.hasFlashlight,
        signatures: this.signatures,
        prompt: this.currentPrompt?.label() ?? null,
        executeHint: stunnedNear,
        hasWeapon: p.weapons.length > 0,
        weapon: p.weapons.length ? p.current : null,
        clip: p.clip,
        reserve: p.reserve,
        reloading: p.reloadT > 0,
        pay: p.overtimePay,
      },
      1 / 60,
    );
  }

  private separateEnemies(): void {
    const act = this.enemies.filter((e) => e.alive && e.state !== 'seated');
    for (let i = 0; i < act.length; i++)
      for (let j = i + 1; j < act.length; j++) {
        const a = act[i];
        const b = act[j];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.01 && d < 0.6) {
          const push = (0.6 - d) / 2;
          const pa = { x: a.x, z: a.z };
          const pb = { x: b.x, z: b.z };
          this.level.move(pa, (-dx / d) * push, (-dz / d) * push, 0.3);
          this.level.move(pb, (dx / d) * push, (dz / d) * push, 0.3);
          a.x = pa.x; a.z = pa.z; b.x = pb.x; b.z = pb.z;
        }
      }
  }

  private handleAttack(): void {
    const p = this.player;
    if (p.current === 'stapler' && p.weapons.includes('stapler')) {
      // 半自動：每次按下射一發。手機：準星對到敵人時自動開火
      let want = this.input.consume('attack');
      if (!want && isTouch && this.mode === 'dark') {
        const t = this.traceShot(0.12);
        want = !!t.enemy && !(t.enemy.state === 'seated' && t.enemy.def.aggro === 0);
      }
      if (want && this.mode === 'dark') this.fireStapler();
      return;
    }
    const want = this.input.consume('attack') || this.input.attackHeld;
    if (!want || p.attackCd > 0 || !p.weapons.includes('cutter')) return;
    p.attackCd = PLAYER.meleeCooldown;
    this.ui.swing();
    sfx.swing();
    const f = p.forward();
    let best: Enemy | null = null;
    let bestD = Infinity;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const dx = e.x - p.x;
      const dz = e.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > PLAYER.meleeRange || d < 0.01) continue;
      if ((dx * f.x + dz * f.z) / d < 0.55) continue;
      if (!this.level.lineOfSight(p.x, p.z, e.x, e.z)) continue;
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    if (!best) return;
    // 序章中不能攻擊同事
    if (this.mode === 'prologue') {
      this.ui.subtitle('（……你在做什麼？）', '小穎');
      return;
    }
    setTimeout(() => sfx.hit(), 60);
    p.shake = Math.max(p.shake, 0.25);
    if (best.damage(PLAYER.meleeDamage, p)) this.onKill(best);
  }

  private findExecutable(): Enemy | null {
    const p = this.player;
    const f = p.forward();
    for (const e of this.enemies) {
      if (!e.stunned) continue;
      const dx = e.x - p.x;
      const dz = e.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > 2.1) continue;
      if (d > 0.5 && (dx * f.x + dz * f.z) / d < 0.2) continue;
      if (!this.level.lineOfSight(p.x, p.z, e.x, e.z)) continue;
      return e;
    }
    return null;
  }

  private handleExecute(): void {
    if (!this.input.consume('execute') || this.exec) return;
    const e = this.findExecutable();
    if (!e) return;
    this.exec = { enemy: e, t: 0, done: false };
    this.player.frozen = true;
    this.player.invuln = 1.3;
    this.ui.swing();
  }

  /** 處決演出約 1 秒，期間無敵（GDD §6.2） */
  private updateExecution(dt: number): void {
    const ex = this.exec!;
    const p = this.player;
    const e = ex.enemy;
    ex.t += dt;
    const dx = e.x - p.x;
    const dz = e.z - p.z;
    const d = Math.hypot(dx, dz);
    // 鏡頭轉向並靠近敵人
    const targetYaw = Math.atan2(-dx, -dz);
    let dy = targetYaw - p.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    p.yaw += dy * Math.min(1, dt * 12);
    p.pitch += (-0.2 - p.pitch) * Math.min(1, dt * 10);
    if (d > 0.9 && !ex.done) {
      const pos = { x: p.x, z: p.z };
      this.level.move(pos, (dx / d) * 5 * dt, (dz / d) * 5 * dt, PLAYER.radius);
      p.x = pos.x;
      p.z = pos.z;
    }
    if (ex.t > 0.25 && ex.t < 0.3) this.ui.swing();
    if (!ex.done && ex.t >= 0.55) {
      ex.done = true;
      sfx.execute();
      p.shake = 0.6;
      e.kill();
      this.stats.kills++;
      this.stats.executions++;
      this.addPay(PAY.execution);
      this.dropFromExecution(e);
    }
    if (ex.t >= 1.0) {
      this.exec = null;
      p.frozen = false;
    }
  }

  private dropFromExecution(e: Enemy): void {
    const p = this.player;
    let kind: PickupKind;
    if (e.def.id === 'l1_neighbor' && !this.flags.neighbor_drop) {
      this.flags.neighbor_drop = true;
      kind = 'health'; // 教學：第一次處決必掉血量
    } else {
      // GDD §6.2：彈藥 50%／血量 30%／電池 20%；血量低於 30 時血量 60%
      const r = Math.random();
      const healthChance = p.hp < 30 ? 0.6 : 0.3;
      if (r < healthChance) kind = 'health';
      else if (!p.weapons.includes('stapler')) kind = 'battery';
      else kind = r < healthChance + (1 - healthChance) * (5 / 7) ? 'ammo' : 'battery';
    }
    this.addPickup(`drop_${this.dropSeq++}`, kind, e.x, e.z, false);
  }

  private handleInteract(): void {
    const p = this.player;
    const f = p.forward();
    let best: Interactable | null = null;
    let bestScore = Infinity;
    for (const it of this.interactables) {
      if (!it.label()) continue;
      const dx = it.x - p.x;
      const dz = it.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > it.r) continue;
      const facing = d < 0.3 ? 1 : (dx * f.x + dz * f.z) / d;
      if (facing < 0.25) continue;
      const score = d - facing;
      if (score < bestScore) {
        bestScore = score;
        best = it;
      }
    }
    this.currentPrompt = best;
    if (best && this.input.consume('interact')) best.act();
    else this.input.consume('interact');
  }

  private updatePickups(dt: number): void {
    const p = this.player;
    for (const pk of this.pickups) {
      if (pk.taken) continue;
      pk.mesh.position.y = 0.3 + Math.sin(this.playTime * 3 + pk.x) * 0.05;
      if (Math.hypot(pk.x - p.x, pk.z - p.z) < 0.8) {
        if ((pk.kind === 'health' || pk.kind === 'medkit') && p.hp >= PLAYER.maxHp) continue;
        if (pk.kind === 'ammo' && (!p.weapons.includes('stapler') || p.reserve >= STAPLER.maxReserve)) continue;
        this.takePickup(pk);
      }
    }
    void dt;
  }

  private hurtPlayer(n: number): void {
    if (this.dead || this.exec) return;
    const dmg = this.player.takeDamage(n);
    if (dmg <= 0) return;
    sfx.hurt();
    this.ui.damageFlash();
    this.deathCause = '被永久員工「協助加班」';
    if (this.player.hp <= 0) this.die();
  }

  private die(): void {
    this.dead = true;
    this.player.flashlightOn = false;
    this.cb.onDeath({ cause: this.deathCause || '過勞', time: fmtTime(this.lifeTime) });
  }

  private updateTriggers(): void {
    if (this.mode !== 'dark') {
      // 序章：同事道別（都沒有轉頭）
      for (const e of this.enemies) {
        if (this.byeSaid.has(e.def.id) || e.distTo(this.player) > 2.2) continue;
        this.byeSaid.add(e.def.id);
        const line = e.def.id === 'l1_neighbor' ? BYE_LINES[5] : BYE_LINES[this.byeSaid.size % 5];
        this.ui.subtitle(line, '同事', 2.5);
      }
      return;
    }
    const p = this.player;
    const inOffice = REGION.officeWest(p.x, p.z);
    const neighbor = this.enemies.find((e) => e.def.id === 'l1_neighbor')!;

    if (!this.triggers.has('l1_neighbor_fight') && inOffice && p.z < 13.5) {
      this.triggers.add('l1_neighbor_fight');
      neighbor.rise();
      this.ui.subtitle('好的！我很樂意協助您加班。', '鄰座同事', 4);
      this.ui.hint('左鍵（手機：攻擊鈕）揮動美工刀', 5);
    }
    if (!this.triggers.has('l1_chuang_2') && !neighbor.alive && Math.hypot(p.x - 10.5, p.z - 10.5) < 2.2) {
      this.triggers.add('l1_chuang_2');
      this.setPlayerScreenPopup(true);
      sfx.notify();
      this.ui.subtitle('您好！偵測到您有離職意圖，需要我幫您取消嗎？', '小創', 5);
    }
    if (!this.triggers.has('l1_phone') && inOffice && p.x > 17) {
      this.triggers.add('l1_phone');
      sfx.phoneRing();
    }
    if (!this.triggers.has('l1_seat_shift') && this.triggers.has('l1_clock_1') && inOffice && neighbor.state === 'dead') {
      // 回頭看：鄰座同事又坐回位子上打字
      this.triggers.add('l1_seat_shift');
      neighbor.reseat();
      neighbor.glowEyes = true;
    }
    if (!this.triggers.has('l1_copier_scare') && this.triggers.has('l1_stapler') && REGION.copier(p.x, p.z) && p.x < 32) {
      this.triggerAmbush();
    }
    if (!this.triggers.has('l1_shop_hint') && this.triggers.has('l1_clock_1') && p.overtimePay > 0 && REGION.pantry(p.x, p.z)) {
      this.triggers.add('l1_shop_hint');
      this.ui.hint('茶水間的「員工福利販賣機」可以用加班費買升級', 4);
    }
  }

  private updateAmbience(dt: number): void {
    const p = this.player;
    // 鍵盤聲：附近還在打字的同事
    this.keyTimer -= dt;
    if (this.keyTimer <= 0) {
      this.keyTimer = 0.06 + Math.random() * 0.25;
      let near = Infinity;
      for (const e of this.enemies) if (e.state === 'seated' && e.mesh.visible) near = Math.min(near, e.distTo(p));
      if (near < 8) sfx.key(0.12 * (1 - near / 8));
    }
    // 低血量心跳
    if (p.hp < 30) {
      this.heartTimer -= dt;
      if (this.heartTimer <= 0) {
        this.heartTimer = 1.1;
        sfx.heartbeat();
      }
    }
    // 緊急照明閃爍
    if (this.mode === 'dark') {
      this.flickTimer -= dt;
      if (this.flickTimer <= 0) {
        this.flickTimer = 0.05 + Math.random() * 1.5;
        const dip = !settings.reduceFlicker && Math.random() < 0.25;
        this.exitLights[0].intensity = dip ? 0.4 : 2.2;
      }
    }
  }

  dispose(): void {
    sfx.stopHum();
    this.level.dispose();
    this.enemies.forEach((e) => e.dispose());
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
      }
    });
  }
}

function wait(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
