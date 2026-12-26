// 遊戲核心（每層樓共用）：玩家、武器、敵人、處決、撿東西、互動、販賣機、存讀檔、召喚陣、投射物、煙霧、結算。
// 每層樓繼承 Game（floors/floorXX.ts），只寫該層的劇情、物件與觸發事件。
import * as THREE from 'three';
import { WALL_H, type Level } from './level';
import { Player, PLAYER, MAX_MELEE, MAX_RANGED, type WeaponId } from './player';
import { Enemy, type EnemyDef, type EnemyHost, type ProjKind } from './enemy';
import { type Input, isTouch } from './input';
import type { UI, ShopItem } from './ui';
import { sfx, type Room, type Surface } from './audio';
import { settings } from './settings';
import { tex, animateServerGlow } from './textures';
import { type SaveData, SAVE_VERSION, writeSave, readSave, profile, saveProfile, activeSlot } from './save';
import { PAY, AMMO_SHOP, type Upgrade } from './upgrades';
import { WEAPONS, WEAPON_ORDER, MELEE, MODS, gunStats, isMelee, usesClip, type WeaponSpec } from './weapons';
import { buildWeaponModel, type ViewInfo } from './viewmodel';
import { HRChief, Filer } from './enemies';
import { jolt, type FxState } from './postfx';
import { Collapses } from './collapse';
import type { Gait } from './sprites';
import { CAR_STAND, type CarPose, type ElevatorCar } from './elevatorCar';
import { ElevatorTrip, idleScreen, type TripOpts, type TripJam } from './floors/trip';

type ShopState = 'buy' | 'owned' | 'poor' | 'soldout';

export interface Checkpoint {
  x: number;
  z: number;
  yaw: number;
  /** 腳的高度（存檔時站在樓中樓、樓梯上） */
  y?: number;
}

export type PickupKind = 'medkit' | 'health' | 'battery' | 'ammo' | 'paper' | 'nails' | 'toner' | 'armor';

/** 彈藥道具對應的武器 */
/** 每把槍的雷射顏色 */
const LASER: Partial<Record<WeaponId, number>> = { stapler: 0x5fe0ff, shredder: 0xffa040, nailgun: 0xff4a4a };
const AMMO_OF: Partial<Record<PickupKind, WeaponId>> = { ammo: 'stapler', paper: 'shredder', nails: 'nailgun', toner: 'toner' };
const AMMO_KIND: Partial<Record<WeaponId, PickupKind>> = { stapler: 'ammo', shredder: 'paper', nailgun: 'nails', toner: 'toner' };

/** 召喚陣：地上的綠圈＋光柱，時間到敵人才出現 */
interface Summon {
  e: Enemy;
  delay: number;
  t: number;
  ring: THREE.Mesh;
  column: THREE.Mesh;
  light: THREE.PointLight;
  done: boolean;
}
const SUMMON_TIME = 1.3;
const SUMMON_FADE = 0.8;
const ARRIVAL_FRUSTUM = new THREE.Frustum();
const ARRIVAL_M = new THREE.Matrix4();
const ARRIVAL_BOX = new THREE.Box3();

interface Impact {
  mesh: THREE.Mesh;
  t: number;
}

export interface Pickup {
  id: string;
  kind: PickupKind;
  x: number;
  z: number;
  /** 地板的高度（樓中樓上＝3） */
  y: number;
  mesh: THREE.Mesh;
  taken: boolean;
  saved: boolean;
}

export interface Interactable {
  id: string;
  x: number;
  z: number;
  r: number;
  /** 在樓上的東西（樓中樓）：腳的高度要差不多才碰得到 */
  y?: number;
  label: () => string | null;
  act: () => void;
}

/** 敵人丟出來的東西（名片、文件夾、光束碎片）：碰到玩家扣血 */
interface Projectile {
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  dmg: number;
  life: number;
  cause: string;
  /** 玩家丟的碳粉匣 */
  toner?: boolean;
}

/** 碳粉匣的黑煙：擋住人資長的視線 */
interface Smoke {
  x: number;
  z: number;
  r: number;
  t: number;
  meshes: THREE.Mesh[];
}
const SMOKE_TIME = 7;

export interface FloorClearInfo {
  floor: number;
  name: string;
  signature: string;
  time: string;
  kills: number;
  executions: number;
  deaths: number;
  notes: number;
  stars: [boolean, boolean, boolean];
}

export interface GameCallbacks {
  onDeath: (info: { cause: string; time: string }) => void;
  /** 舊的試玩終點（保留給還沒做完的樓層） */
  onEnd: (stats: { time: string; kills: number; executions: number; deaths: number; notes: number }) => void;
  /** 走到樓梯間：結算本層並前往下一層 */
  onFloorClear?: (info: FloorClearInfo, carry: SaveData) => void;
  /** 結局（1F） */
  onEnding?: (ending: 'A' | 'B' | 'C' | 'D', carry: SaveData) => void;
  /** 過關電梯到站：dest 是要去的樓層（7＝B1） */
  onRideEnd?: (dest: number, carry: SaveData, pose?: CarPose) => void;
  /** 搭電梯換樓層（1F ⇄ B1）：carry.checkpoint 'next' 表示從頭開始，否則讀檔 */
  onSwitchFloor?: (level: number, carry: SaveData, pose?: CarPose) => void;
  /** 電梯門關好了：在背景先蓋好要去的那一層 */
  onPrepare?: (level: number) => void;
  /** 販賣機：放開滑鼠鎖定讓游標可以點（false＝鎖回去） */
  setCursor?: (free: boolean) => void;
}

export function fmtTime(sec: number): string {
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export function wait(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/** 詭異濾鏡：每層「不對勁」的程度（越往下越重；0＝電梯） */
const FX_DEPTH: Record<number, number> = { 0: 0.3, 1: 0.06, 2: 0.2, 3: 0.38, 4: 0.5, 5: 0.64, 6: 0.72, 7: 1 };

/** 全部 15 張筆記的 flag 名稱 */
export const ALL_NOTES = Array.from({ length: 15 }, (_, i) => `note_found_${String(i + 1).padStart(2, '0')}`);

export abstract class Game {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(68, 16 / 9, 0.05, 60);
  readonly player: Player;
  readonly enemies: Enemy[] = [];
  protected pickups: Pickup[] = [];
  protected interactables: Interactable[] = [];
  mode: 'prologue' | 'dark' = 'dark';
  readonly triggers = new Set<string>();
  flags: Record<string, boolean> = {};
  stats = { kills: 0, executions: 0, deaths: 0 };
  /** 進入本層時的累計數字（結算用） */
  floorBase = { kills: 0, executions: 0, deaths: 0, time: 0 };
  stars: Record<string, number> = {};
  playTime = 0;
  protected lifeTime = 0;
  signatures = 0;
  checkpoint = '';
  protected field: Int16Array;
  protected impacts: Impact[] = [];
  protected impactGeo = new THREE.PlaneGeometry(0.08, 0.08);
  protected impactMat = new THREE.MeshBasicMaterial({ color: 0xfff2b0, side: THREE.DoubleSide });
  protected summons: Summon[] = [];
  protected projectiles: Projectile[] = [];
  protected smokes: Smoke[] = [];
  /** 目標箭頭（倒三角，永遠畫在最上層） */
  protected arrow = new THREE.Mesh(
    new THREE.ConeGeometry(0.16, 0.34, 4).rotateX(Math.PI),
    new THREE.MeshBasicMaterial({ color: 0xffc94d, transparent: true, opacity: 0.9, depthTest: false, fog: false }),
  );
  protected clockCounts: Record<string, number> = {};
  protected reloadHintShown = false;
  protected emptyHintShown = false;
  protected fieldTimer = 0;
  protected ambient = new THREE.AmbientLight(0xffffff, 1);
  protected hemi = new THREE.HemisphereLight(0xffffff, 0x55606a, 0);
  /** 停電後的環境光顏色（每層的色調） */
  protected darkAmbient = 0x40504a;
  protected fogColor = 0x000000;
  protected fogFar = 16;
  /** 暗場的補光倍率（7F 沒有燈，調低） */
  protected fillLight = 1;
  protected cutscene = false;
  protected closeNote: (() => void) | null = null;
  /** 用空白鍵關掉筆記時，同一下按鍵不要變成跳躍 */
  /** 突然倒塌的天花板 */
  protected readonly collapses: Collapses;
  /** 關掉筆記的那一下按鍵，不要又觸發互動（不然看得到的告示、電梯螢幕會馬上再打開） */
  private interactLockUntil = 0;
  protected readonly onModalClosed = (): void => {
    this.closeNote = null;
    this.input.consume('jump');
    this.input.consume('interact');
    this.interactLockUntil = performance.now() + 300;
    if (this.cursorFree) {
      this.cursorFree = false;
      this.cb.setCursor?.(false);
    }
  };
  protected cursorFree = false;
  protected exec: { enemy: Enemy; t: number; done: boolean } | null = null;
  protected dead = false;
  protected deathCause = '';
  protected keyTimer = 0;
  protected heartTimer = 0;
  protected dropSeq = 0;
  protected stunHintShown = false;
  protected currentPrompt: Interactable | null = null;
  /** 慢動作（頭目第一次衝撞的教學） */
  protected slowmo = 0;

  // ── 每層樓要提供的資料 ──
  abstract readonly floor: number;
  abstract readonly floorName: string;
  /** 本層簽名（離職單） */
  abstract readonly signatureName: string;
  protected abstract readonly checkpoints: Record<string, Checkpoint>;
  /** 本層的筆記編號（例如 ['01','02','03']） */
  protected abstract readonly noteIds: string[];
  protected abstract readonly startCheckpoint: string;
  protected shopItems: Upgrade[] = [];

  constructor(
    protected ui: UI,
    protected input: Input,
    protected cb: GameCallbacks,
    readonly level: Level,
  ) {
    this.field = new Int16Array(level.fieldSize);
    this.scene.add(level.group);
    this.scene.add(this.camera);
    this.scene.add(this.ambient, this.hemi);
    this.player = new Player(this.camera);
    // 突然倒塌（每層樓在建構時 this.collapses.add(...)）
    this.collapses = new Collapses({
      scene: this.scene,
      camera: this.camera,
      level: this.level,
      enemies: this.enemies,
      player: this.player,
      floor: () => this.floor,
      flags: () => this.flags,
      hurt: (n, cause) => this.hurtPlayer(n, cause),
      crush: (e) => this.damageEnemy(e, 9999),
      say: (text) => this.ui.subtitle(text, '小穎', 2.6),
      hint: (text) => this.ui.hint(text, 5),
      noise: (x, z, r) => this.makeNoise(x, z, r),
      touch: isTouch,
    });
    this.arrow.renderOrder = 999;
    this.arrow.visible = false;
    this.scene.add(this.arrow);
    // 上一局留下來的介面狀態
    ui.alert(null);
    ui.bossBar(null);
    ui.setHiding(false);
  }

  // ───────────────────── 每層樓的掛鉤 ─────────────────────
  /** 任務欄 */
  protected abstract updateObjective(): void;
  /** 目標箭頭的位置；null 不顯示 */
  protected abstract objectiveTarget(): { x: number; y: number; z: number } | null;
  /** 每幀：觸發事件 */
  protected updateFloor(_dt: number): void {}
  /** 讀檔後恢復本層的狀態（門、演出物件） */
  protected onLoaded(_d: SaveData): void {}
  /** 新進入這層樓（從上一層下來） */
  protected onFloorStart(): void {}
  /** 子彈沒打到敵人時（例如海報）；回傳 true 表示打到東西了 */
  protected onShotMiss(_o: THREE.Vector3, _d: THREE.Vector3, _wallT: number): boolean {
    return false;
  }
  protected updateFloorEffects(_dt: number): void {}
  /** 開槍（槍聲會吵醒 B1 睡著的人） */
  protected onGunFired(): void {}
  /** 敵人倒下（擊倒或處決） */
  protected onEnemyDown(_e: Enemy): void {}
  /** 處決必掉的東西（教學用）；null＝照機率 */
  protected forcedDrop(_e: Enemy): PickupKind | null {
    return null;
  }
  /** 存檔時當成已擊倒（例如坐回位子的鄰座同事） */
  protected countsAsKilled(_e: Enemy): boolean {
    return false;
  }
  /** 打卡鐘顯示的「今天已工作」分鐘數 */
  protected clockMinutes(_id: string): number {
    return 2;
  }
  /** 敵人 host 的額外能力 */
  protected hostExtras(): Partial<EnemyHost> {
    return {};
  }
  /** 人資長看不到玩家（例如在煙裡或躲起來） */
  hiddenFromHR(): boolean {
    return this.player.hiding || this.inSmoke(this.player.x, this.player.z) || this.level.inVent(this.player.x, this.player.z);
  }

  // ───────────────────── 建立物件 ─────────────────────
  protected enemyById(id: string): Enemy {
    return this.enemies.find((e) => e.def.id === id)!;
  }

  protected addEnemy(d: EnemyDef, hidden = false): Enemy {
    const e = new Enemy({ ...d });
    this.enemies.push(e);
    this.scene.add(e.mesh, e.corpse);
    if (hidden) e.mesh.visible = false;
    return e;
  }

  /** 加入自訂的敵人（頭目、業務、人資長…） */
  protected addCustomEnemy<T extends Enemy>(e: T): T {
    // 人資長看到你躲進櫃子：打開櫃門把你拖出來
    if (e instanceof HRChief && !e.onDragOut) e.onDragOut = () => this.dragOutOfLocker(e);
    this.enemies.push(e);
    this.scene.add(e.mesh, e.corpse);
    return e;
  }

  protected addProp(t: THREE.Texture, x: number, y: number, z: number, size: number): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size * 0.75), new THREE.MeshLambertMaterial({ map: t }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    this.scene.add(m);
    return m;
  }

  protected addPickup(id: string, kind: PickupKind, x: number, z: number, saved: boolean, y = 0): void {
    // 手電筒不耗電了：舊的電池改成血量
    if (kind === 'battery') kind = 'health';
    const t =
      false ? tex.battery
      : kind === 'ammo' ? tex.ammo
      : kind === 'paper' ? tex.paperBale
      : kind === 'nails' ? tex.nails
      : kind === 'toner' ? tex.tonerPickup
      : kind === 'armor' ? tex.badge
      : tex.medkit;
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.4, 0.4),
      new THREE.MeshLambertMaterial({ map: t, alphaTest: 0.5, side: THREE.DoubleSide, emissive: 0x222222 }),
    );
    mesh.position.set(x, y + 0.3, z);
    this.scene.add(mesh);
    this.pickups.push({ id, kind, x, z, y, mesh, taken: false, saved });
  }

  /** 通風管後面的藏身處：筆電上的日記＋留下來的補給 */
  protected addStash(id: string, at: [number, number], title: string, author: string, body: string, items: Array<[PickupKind, number, number]>): void {
    this.add({ id: `${id}_log`, x: at[0], z: at[1], r: 1.4, label: () => '看 筆電上的文字檔', act: () => this.openNote(title, author, body) });
    items.forEach(([k, x, z], i) => this.addPickup(`${id}_${i}`, k, x, z, true));
  }

  protected add(i: Interactable): void {
    this.interactables.push(i);
  }

  protected takePickup(pk: Pickup, silent = false): void {
    pk.taken = true;
    pk.mesh.visible = false;
    if (silent) return;
    const p = this.player;
    let text = '';
    if (pk.kind === 'medkit') {
      const n = p.upgrades.has('energy') ? 38 : 25;
      p.hp = Math.min(p.maxHp, p.hp + n);
      text = `急救箱 +${n}`;
    } else if (pk.kind === 'health') {
      const n = p.upgrades.has('energy') ? 22 : 15;
      p.hp = Math.min(p.maxHp, p.hp + n);
      text = `血量 +${n}`;
    } else if (pk.kind === 'battery') {
      p.battery = Math.min(1, p.battery + (pk.saved ? 0.4 : 0.2));
      text = '';
    } else if (pk.kind === 'armor') {
      p.armor = Math.min(PLAYER.maxArmor, p.armor + 25);
      text = '識別證套：護甲 +25';
    } else {
      const w = AMMO_OF[pk.kind]!;
      const spec = WEAPONS[w];
      const n = p.addAmmo(w, pk.saved ? spec.boxAmmo : Math.max(1, Math.ceil(spec.boxAmmo / 2)));
      text = `${spec.ammoName} +${n}`;
    }
    sfx.pickup();
    this.ui.hint(text, 1.5);
  }

  // ───────────────────── 開始、讀檔 ─────────────────────
  /** 把玩家狀態寫成存檔的 player 欄位 */
  protected playerSnapshot(): SaveData['player'] {
    const p = this.player;
    const ammo: Record<string, number> = {};
    const clip: Record<string, number> = {};
    for (const w of WEAPON_ORDER) {
      ammo[w] = p.ammo[w].reserve;
      clip[w] = p.ammo[w].clip;
    }
    return {
      hp: p.hp,
      armor: p.armor,
      weapons: [...p.weapons],
      signatures: this.signatures,
      flashlightBattery: p.battery,
      items: [],
      ammo,
      clip,
      current: p.current,
      overtimePay: p.overtimePay,
      upgrades: [...p.upgrades],
      bag: [...p.bag],
    };
  }

  protected applyPlayer(d: SaveData['player']): void {
    const p = this.player;
    p.hp = d.hp;
    p.armor = d.armor;
    p.battery = d.flashlightBattery;
    p.weapons = [...d.weapons];
    p.hasFlashlight = true;
    for (const w of WEAPON_ORDER) {
      p.ammo[w].reserve = d.ammo?.[w] ?? 0;
      p.ammo[w].clip = d.clip?.[w] ?? 0;
    }
    p.current = (d.current as WeaponId) ?? 'cutter';
    if (!p.weapons.includes(p.current)) p.current = (p.weapons[0] as WeaponId) ?? 'cutter';
    p.bag = [...(d.bag ?? [])];
    if (isMelee(p.current)) p.lastMelee = p.current;
    p.fixLoadout();
    p.overtimePay = d.overtimePay ?? 0;
    p.upgrades.clear();
    (d.upgrades ?? []).forEach((u) => p.upgrades.add(u));
    this.ui.setMods(p.upgrades);
    this.signatures = d.signatures;
  }

  /** 從上一層帶著狀態下來（carry 是上一層結算時的存檔） */
  /** 在 B1 時：1F 的存檔（回 1F 時還原） */
  returnTo: SaveData | null = null;

  startFloor(carry: SaveData): void {
    this.returnTo = carry.returnTo ?? null;
    this.applyPlayer(carry.player);
    this.flags = { ...carry.flags };
    this.setupVents();
    this.collapses.restore();
    this.stats = { ...carry.stats };
    this.stars = { ...(carry.stars ?? {}) };
    this.playTime = carry.playTimeSec;
    this.floorBase = { ...this.stats, time: this.playTime };
    this.setMode('dark');
    const cp = this.checkpoints[this.startCheckpoint];
    this.placePlayer(cp);
    this.onFloorStart();
    this.saveCheckpoint(this.startCheckpoint, true);
    profile.floorsVisited = Array.from(new Set([...profile.floorsVisited, this.floor]));
    saveProfile();
    this.ui.setViewmodel(this.player.weapons.length ? this.player.current : null);
    this.updateObjective();
  }

  loadFrom(d: SaveData): void {
    this.returnTo = d.returnTo ?? null;
    this.setMode('dark');
    d.world.triggersFired.forEach((t) => this.triggers.add(t));
    this.flags = { ...d.flags };
    this.setupVents();
    this.collapses.restore();
    this.stats = { ...d.stats };
    this.stars = { ...(d.stars ?? {}) };
    this.floorBase = d.floorBase ?? { ...this.stats, time: d.playTimeSec };
    this.playTime = d.playTimeSec;
    this.checkpoint = d.checkpoint;
    for (const t of this.triggers) if (/clock/.test(t)) this.clockCounts[t] = 1;
    this.applyPlayer(d.player);
    this.placePlayer(d.pos ?? this.checkpoints[d.checkpoint] ?? this.checkpoints[this.startCheckpoint]);
    for (const id of d.world.enemiesKilled) {
      const e = this.enemies.find((en) => en.def.id === id);
      if (e) e.kill();
    }
    for (const id of d.world.pickupsTaken) {
      const pk = this.pickups.find((x) => x.id === id);
      if (pk) this.takePickup(pk, true);
    }
    this.onLoaded(d);
    this.ui.setViewmodel(this.player.weapons.length ? this.player.current : null);
    this.updateObjective();
  }

  protected placePlayer(cp: Checkpoint): void {
    const p = this.player;
    p.x = cp.x;
    p.z = cp.z;
    p.yaw = cp.yaw;
    p.pitch = 0;
    p.resetHeight();
    // 存檔時站在樓中樓、樓梯上：放回那個高度
    const lv = this.level;
    if (cp.y && cp.y > 0.05) {
      const g = lv.groundAt(p.x, p.z, PLAYER.radius, cp.y + 0.05);
      if (!lv.playerCollides(p.x, p.z, PLAYER.radius, g, 1.75)) p.y = g;
    }
    // 存檔時站在桌上／通風管裡：放回上面
    if (lv.playerCollides(p.x, p.z, PLAYER.radius, p.y, 1.75)) p.y = lv.groundAt(p.x, p.z, PLAYER.radius, 1.3);
  }

  /** 第一次走到塌下來的天花板旁邊：提示可以蹲著鑽過去 */
  private crawlHintT = 0;
  private crawlHint(dt: number): void {
    if (this.flags.crawl_hint || this.mode !== 'dark') return;
    this.crawlHintT -= dt;
    if (this.crawlHintT > 0) return;
    this.crawlHintT = 0.4;
    const p = this.player;
    const lv = this.level;
    for (let z = Math.floor(p.z) - 2; z <= Math.floor(p.z) + 2; z++)
      for (let x = Math.floor(p.x) - 2; x <= Math.floor(p.x) + 2; x++) {
        if (!lv.inside(x, z)) continue;
        const i = lv.idx(x, z);
        if (lv.cells[i] === 2 && lv.top[i] === 0 && lv.ceil[i] < WALL_H) {
          this.flags.crawl_hint = true;
          this.ui.subtitle(`……天花板塌下來了。${isTouch ? '按「蹲下」' : '蹲著（C）'}鑽得過去，他們應該跟不進來。`, '小穎', 4);
          return;
        }
      }
  }

  // ───────────────────── 頭目登場運鏡 ─────────────────────
  /** 運鏡：鏡頭從 from 移到 to、看的點從 lookFrom 移到 lookTo；結束後停在 to */
  private cine: {
    from: THREE.Vector3; to: THREE.Vector3; lookFrom: THREE.Vector3; lookTo: THREE.Vector3;
    t: number; dur: number; done: (() => void) | null;
  } | null = null;
  private cineShake = 0;
  private cineLook = new THREE.Vector3();

  private updateCine(dt: number): void {
    // 還沒登場的頭目：藏起來
    for (const e of this.enemies) {
      if (e.introHidden && (e as { active?: boolean }).active) e.introHidden = false; // 開打了（讀檔、重來）就不用再藏
      if (e.introHidden && e.alive) e.mesh.visible = false;
      if (e.liftY > 0) e.liftY = Math.max(0, e.liftY - dt * 11);
    }
    const c = this.cine;
    if (!c) return;
    c.t = Math.min(c.dur, c.t + dt);
    const u = c.t / c.dur;
    const k = u * u * (3 - 2 * u);
    const cam = this.camera;
    cam.position.lerpVectors(c.from, c.to, k);
    this.cineLook.lerpVectors(c.lookFrom, c.lookTo, k);
    this.cineShake = Math.max(0, this.cineShake - dt * 2.5);
    if (this.cineShake > 0 && !settings.reduceFlicker) {
      const a = this.cineShake * 0.06;
      cam.position.x += (Math.random() - 0.5) * a;
      cam.position.y += (Math.random() - 0.5) * a;
    }
    cam.lookAt(this.cineLook);
    if (c.t >= c.dur && c.done) {
      const d = c.done;
      c.done = null;
      d();
    }
  }

  /** 鏡頭移動到 pos、看著 look，花 sec 秒 */
  private camShot(pos: THREE.Vector3, look: THREE.Vector3, sec: number): Promise<void> {
    const from = this.camera.position.clone();
    const lookFrom = this.cine ? this.cineLook.clone() : this.camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(3).add(from);
    return new Promise((res) => {
      this.cine = { from, to: pos.clone(), lookFrom, lookTo: look.clone(), t: 0, dur: sec, done: res };
    });
  }

  /**
   * 頭目登場：鏡頭轉過去、推近空蕩蕩的位子，頭目從天花板掉下來、出現名字，再回到玩家視角。
   * 呼叫的樓層接著播自己的台詞、開打。玩家這段時間不能動。
   */
  /**
   * 推近鏡頭的位置：在頭目和玩家之間、稍微偏一邊。
   * 一個一個試（左偏、右偏、正中、再近一點……），挑鏡頭不在牆／柱子裡、
   * 而且看得到頭目（左右兩條線也沒被擋）的那一個；都不行就用最後一個（最近的）。
   */
  private bossCloseShot(boss: Enemy, dx: number, dz: number, dist: number): THREE.Vector3 {
    const lv = this.level;
    const base = Math.min(1.9 * boss.size, dist * 0.7);
    const clear = (x: number, z: number) => {
      if (lv.collides(x, z, 0.35)) return false;
      const ox = -(z - boss.z);
      const oz = x - boss.x;
      const l = Math.hypot(ox, oz) || 1;
      const px = (ox / l) * 0.3;
      const pz = (oz / l) * 0.3;
      return lv.lineOfSight(x, z, boss.x, boss.z) && lv.lineOfSight(x + px, z + pz, boss.x + px, boss.z + pz) && lv.lineOfSight(x - px, z - pz, boss.x - px, boss.z - pz);
    };
    let pick: [number, number] | null = null;
    search: for (const k of [1, 0.8, 0.6, 0.45])
      for (const side of [0.5, -0.5, 0, 0.9, -0.9]) {
        const near = Math.max(1.1, base * k);
        const x = boss.x + dx * near + dz * side;
        const z = boss.z + dz * near - dx * side;
        if (clear(x, z)) {
          pick = [x, z];
          break search;
        }
      }
    if (!pick) {
      const near = Math.max(1.1, base * 0.45);
      pick = [boss.x + dx * near, boss.z + dz * near];
    }
    return new THREE.Vector3(pick[0], 1.1, pick[1]);
  }

  protected async bossEntrance(boss: Enemy & { title: string }, sub: string): Promise<void> {
    const p = this.player;
    p.frozen = true;
    this.cutscene = true;
    boss.introHidden = true;
    this.ui.setHudVisible(false);
    this.ui.cinematic(true);
    const eye = new THREE.Vector3(p.x, p.eyeY, p.z);
    let dx = p.x - boss.x;
    let dz = p.z - boss.z;
    const dist = Math.hypot(dx, dz) || 1;
    dx /= dist;
    dz /= dist;
    const spot = new THREE.Vector3(boss.x, 1.0 * boss.size, boss.z);
    // 1) 轉頭看那個空位
    await this.camShot(eye, spot, 0.7);
    if (this.dead) return;
    // 2) 推近（站在頭目和玩家之間，稍微低一點往上看）
    const close = this.bossCloseShot(boss, dx, dz, dist);
    const face = new THREE.Vector3(boss.x, 1.3 * boss.size, boss.z);
    await this.camShot(close, face, 1.1);
    if (this.dead) return;
    await wait(250);
    // 3) 從天花板掉下來
    boss.introHidden = false;
    boss.mesh.visible = true;
    boss.liftY = 3;
    sfx.scare();
    await wait(280);
    sfx.heavyHit();
    this.cineShake = 1;
    // 4) 名字
    this.ui.bossTitle(boss.title, sub);
    const push = close.clone().lerp(face, 0.18);
    void this.camShot(push, face, 2.6);
    await wait(2700);
    if (this.dead) return;
    // 5) 回到玩家視角（面向頭目）
    const back = new THREE.Vector3(boss.x, p.eyeY - 0.1, boss.z);
    await this.camShot(eye, back, 0.6);
    this.cine = null;
    p.yaw = Math.atan2(-(boss.x - p.x), -(boss.z - p.z));
    p.pitch = 0.05;
    this.ui.cinematic(false);
    this.ui.setHudVisible(true);
  }

  // ───────────────────── 通風管 ─────────────────────
  private ventsReady = false;
  /** 每個通風口都能拆蓋子；拆過的記在 flags（讀檔後還是開的） */
  private setupVents(): void {
    if (this.ventsReady) return;
    this.ventsReady = true;
    this.level.ventMouths.forEach((m, i) => {
      const key = `vent_${this.floor}_${i}`;
      if (this.flags[key]) this.level.openVent(m);
      this.interactables.push({
        id: key,
        x: m.x,
        z: m.z,
        r: 1.6,
        label: () => (m.grille.visible && m.grille.position.y > 0.1 ? '拆下通風口蓋' : null),
        act: () => {
          this.level.openVent(m);
          this.flags[key] = true;
          sfx.ventOpen();
          if (!this.flags.vent_hint) {
            this.flags.vent_hint = true;
            this.ui.subtitle(`……跳上去，${isTouch ? '按「蹲下」' : '蹲著（C）'}應該爬得進去。`, '小穎', 3.5);
          }
        },
      });
    });
  }

  // ───────────────────── 照明 ─────────────────────
  /** 每層樓可以覆寫（12F 有燈亮的序章） */
  protected setMode(mode: 'prologue' | 'dark'): void {
    this.mode = mode;
    if (mode === 'dark') {
      this.applyDarkLook();
      sfx.startHum();
      sfx.humLevel(1);
    }
    this.applyBrightness();
  }

  /** 停電後的樣子（霧、補光、燈），不含聲音 */
  private applyDarkLook(): void {
    {
      this.scene.background = new THREE.Color(this.fogColor);
      this.scene.fog = new THREE.Fog(this.fogColor, 4, this.fogFar + 8);
      // 上亮下暗的補光：牆面、桌子才看得出形狀
      this.hemi.color.setHex(this.darkAmbient).lerp(new THREE.Color(0xffffff), 0.35);
      this.hemi.groundColor.setHex(0x000000);
      this.ambient.color.setHex(this.darkAmbient);
      this.level.ceilingLightMat.emissiveIntensity = 0;
      this.level.exitSignMat.emissiveIntensity = 1;
      for (const e of this.enemies) e.glowEyes = true;
    }
  }

  /**
   * 搭電梯時在背景先蓋好下一層用：先套上停電後的樣子（霧、燈光會影響材質編譯），
   * 讓到站時不用再編譯。不放聲音、不動介面
   */
  prepareOffscreen(): void {
    if (this.floor !== 1) {
      this.applyDarkLook();
      this.applyBrightness();
    }
    this.summonLightPool();
  }

  protected applyBrightness(): void {
    if (this.mode === 'prologue') {
      this.ambient.color.setHex(0xffffff);
      this.ambient.intensity = 0.55 + (settings.brightness / 100) * 0.3;
    } else {
      // 亮度設定：恐怖遊戲太暗時可調（UI 文件 §8.4）
      const f = this.fillLight;
      this.ambient.intensity = (0.8 + (settings.brightness / 100) * 1.8) * f;
      this.hemi.intensity = (0.4 + (settings.brightness / 100) * 1.0) * f;
    }
  }

  // ───────────────────── 目標箭頭 ─────────────────────
  protected updateArrow(): void {
    const tg = settings.guideArrow && !this.cutscene ? (this.trip ? this.trip.target() : this.objectiveTarget()) : null;
    const p = this.player;
    const d = tg ? Math.hypot(tg.x - p.x, tg.z - p.z) : null;
    this.ui.taskDistance(d);
    if (!tg || d! < 1.4) {
      this.arrow.visible = false;
      return;
    }
    this.arrow.visible = true;
    const bob = Math.sin(this.playTime * 3.2) * 0.08;
    this.arrow.position.set(tg.x, tg.y + bob, tg.z);
    this.arrow.rotation.y += 0.04;
    (this.arrow.material as THREE.MeshBasicMaterial).opacity = this.mode === 'dark' ? 0.7 : 0.9;
  }

  // ───────────────────── 武器 ─────────────────────
  /** 拿到新武器 */
  protected giveWeapon(w: WeaponId, reserve: number, hint?: string): void {
    const p = this.player;
    if (!p.weapons.includes(w)) {
      p.weapons.push(w);
      p.weapons.sort((a, b) => WEAPON_ORDER.indexOf(a as WeaponId) - WEAPON_ORDER.indexOf(b as WeaponId));
    }
    p.bag = p.bag.filter((x) => x !== w);
    const benched = p.fixLoadout(w);
    if (usesClip(w)) p.ammo[w].clip = p.clipSizeOf(w);
    p.addAmmo(w, reserve);
    this.switchWeapon(w, true);
    sfx.pickup();
    if (benched.length) {
      const names = benched.map((b) => WEAPONS[b].name).join('、');
      this.ui.hint(`${hint ? hint + '　' : ''}身上只能帶 1 把近戰、2 把遠程：${names}放進背包了（${isTouch ? '右上角背包' : 'B 鍵'}可以換）`, 6);
    } else if (hint) this.ui.hint(hint, 5);
  }

  protected switchWeapon(w: WeaponId, silent = false): void {
    this.input.setAimToggle(false);
    const p = this.player;
    if (!p.carried.includes(w) || (p.current === w && !silent)) return;
    p.current = w;
    if (isMelee(w)) p.lastMelee = w;
    p.reloadT = 0;
    p.charge = 0;
    this.pendingHit = null;
    p.attackCd = Math.max(p.attackCd, 0.25);
    this.ui.setViewmodel(w);
    if (!silent) sfx.menuMove();
  }

  protected handleWeaponKeys(): void {
    const p = this.player;
    // 1：近戰（有好幾把時輪流切換）；2–5：槍與碳粉匣
    if (this.input.consume('w1')) {
      const own = MELEE.filter((w) => p.carried.includes(w));
      if (own.length) {
        const next = isMelee(p.current) ? own[(own.indexOf(p.current) + 1) % own.length] : own.includes(p.lastMelee) ? p.lastMelee : own[0];
        if (next !== p.current) this.switchWeapon(next);
      }
    }
    const keys = ['w2', 'w3', 'w4', 'w5'] as const;
    keys.forEach((k, i) => {
      if (!this.input.consume(k)) return;
      const w = WEAPON_ORDER.find((id) => WEAPONS[id].slot === i + 2);
      if (w) this.switchWeapon(w);
    });
    const carried = p.carried;
    if (this.input.consume('switch') && carried.length > 1) {
      const i = carried.indexOf(p.current);
      this.switchWeapon(carried[(i + 1) % carried.length]);
    }
    if (this.input.consume('bag') && p.weapons.length) this.openBag();
    if (this.input.consume('reload')) this.startReload();
  }

  protected startReload(): void {
    const p = this.player;
    if (!usesClip(p.current) || p.reloadT > 0 || p.clip >= p.clipSize || p.reserve <= 0) return;
    p.reloadT = p.reloadTime;
    sfx.reload();
    this.ui.reloadAnim(p.reloadTime);
  }

  protected updateReload(dt: number): void {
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

  /** 從鏡頭射出的子彈：回傳打到的敵人與距離 */
  protected traceShot(assist: number, dir?: THREE.Vector3, range = 30): { enemy: Enemy | null; t: number; hitOther: boolean; head?: boolean } {
    const o = this.camera.position;
    const d = dir ?? new THREE.Vector3();
    if (!dir) this.camera.getWorldDirection(d);
    const wallT = this.level.rayDistance(o.x, o.y, o.z, d.x, d.y, d.z, range);
    let best: Enemy | null = null;
    let bestT = wallT;
    let head = false;
    for (const e of this.enemies) {
      if (!e.alive || !e.mesh.visible || !e.hittable) continue;
      // 敵人當成直立圓柱
      const top = e.state === 'seated' && !e.standIdle ? 1.25 : e.height;
      const ox = o.x - e.x;
      const oz = o.z - e.z;
      const a = d.x * d.x + d.z * d.z;
      const b = 2 * (ox * d.x + oz * d.z);
      const c = ox * ox + oz * oz - e.radius * e.radius;
      const disc = b * b - 4 * a * c;
      if (disc < 0 || a < 1e-6) continue;
      const t = (-b - Math.sqrt(disc)) / (2 * a);
      if (t <= 0 || t >= bestT) continue;
      // 敵人站在樓梯、樓中樓上：高度從他的腳算
      const y = o.y + d.y * t - e.y;
      if (y < 0 || y > top) continue;
      best = e;
      bestT = t;
      // 爆頭：打在頭的高度，而且要打在中間（擦過邊緣不算）
      const tc = -b / (2 * a);
      const miss = Math.hypot(ox + d.x * tc, oz + d.z * tc);
      const [h0, h1] = e.headRange();
      const side = e.headSide();
      if (side) {
        // 頭不在正中間（倒爬、歪頭）：看打到的位置在頭的左右範圍內
        const len = Math.hypot(ox, oz) || 1;
        const lateral = ((ox + d.x * tc) * oz - (oz + d.z * tc) * ox) / len;
        head = y >= h0 && y <= h1 && Math.abs(lateral - side[0]) < side[1];
      } else head = y >= h0 && y <= h1 && miss < e.radius * 0.6;
    }
    // 手機：輔助瞄準（準星附近的敵人會吸附）
    if (!best && assist > 0) {
      const cos = Math.cos(assist);
      let bestDot = cos;
      for (const e of this.enemies) {
        if (!e.alive || !e.mesh.visible || !e.hittable || e.state === 'seated') continue;
        const v = new THREE.Vector3(e.x - o.x, e.y + Math.min(1.1, e.height * 0.6) - o.y, e.z - o.z);
        const dist = v.length();
        if (dist > Math.min(15, range)) continue;
        const dot = v.normalize().dot(d);
        if (dot < bestDot || !this.level.lineOfSight(o.x, o.z, e.x, e.z)) continue;
        bestDot = dot;
        best = e;
        bestT = dist;
      }
    }
    let hitOther = false;
    if (!best) hitOther = this.onShotMiss(o, d, wallT);
    return { enemy: best, t: best ? bestT : wallT, hitOther, head };
  }

  /** 槍類開火（訂書機、碎紙機、釘槍） */
  protected fireGun(): void {
    const p = this.player;
    const spec = WEAPONS[p.current];
    if (p.reloadT > 0 || p.attackCd > 0) return;
    if (p.clip <= 0) {
      if (p.reserve > 0) this.startReload();
      else {
        sfx.empty();
        p.attackCd = 0.3;
        if (!this.emptyHintShown) {
          this.emptyHintShown = true;
          this.ui.hint(`沒有${spec.ammoName}了：撿彈藥，或換別的武器（1／Q）`, 4);
        }
      }
      return;
    }
    p.clip--;
    this.onGunFired();
    const gs = gunStats(spec.id, p.upgrades);
    p.attackCd = gs.cooldown;
    // 後座力：手機版減半（沒有滑鼠可以壓槍）
    const rm = isTouch ? 0.5 : 1;
    // 瞄準：後座力 −25%、散布 −55%
    const aimR = 1 - 0.25 * p.aimT;
    p.recoil = Math.min(0.3, p.recoil + gs.recoil * rm * aimR * (0.85 + Math.random() * 0.3));
    p.recoilYaw = Math.max(-0.12, Math.min(0.12, p.recoilYaw + (Math.random() - 0.5) * 2 * gs.recoilH * rm * aimR));
    const spread = (gs.spread + p.bloom + (p.moving ? 0.012 * gs.moveSpread : 0) + (p.airborne ? 0.05 : 0)) * (1 - 0.55 * p.aimT);
    p.bloom = Math.min(gs.bloomMax, p.bloom + gs.bloom);
    p.sinceShot = 0;
    if (spec.id === 'shredder') p.shake = Math.max(p.shake, 0.12);
    if (spec.id === 'shredder') sfx.shredder();
    else if (spec.id === 'nailgun') sfx.nail();
    else sfx.staple();
    this.ui.fire(spec.vmKick);
    const o = this.camera.position;
    const base = new THREE.Vector3();
    this.camera.getWorldDirection(base);
    // 槍口大約在畫面右下方
    const q = this.camera.quaternion;
    const muzzle = o.clone()
      .add(new THREE.Vector3(1, 0, 0).applyQuaternion(q).multiplyScalar(0.2))
      .add(new THREE.Vector3(0, 1, 0).applyQuaternion(q).multiplyScalar(-0.12))
      .addScaledVector(base, 0.9);
    // 每一發（霰彈每一片）各自算：距離衰減、爆頭倍率
    const hits = new Map<Enemy, { dmg: number; head: number; n: number; t: number }>();
    const fo = spec.falloff;
    for (let i = 0; i < spec.pellets; i++) {
      const d = base.clone();
      if (spread > 0) {
        d.x += (Math.random() - 0.5) * 2 * spread;
        d.y += (Math.random() - 0.5) * 2 * spread * 0.6;
        d.z += (Math.random() - 0.5) * 2 * spread;
        d.normalize();
      }
      const hit = this.traceShot(isTouch && i === 0 ? 0.12 : 0, d, spec.range);
      // 雷射光束：從槍口射到命中點
      this.spawnTracer(muzzle, o.x + d.x * hit.t, o.y + d.y * hit.t, o.z + d.z * hit.t, LASER[spec.id] ?? 0x6fe8ff, spec.pellets > 1);
      if (hit.enemy) {
        const fall = fo && hit.t > fo[0] ? Math.max(fo[2], 1 - ((hit.t - fo[0]) / (fo[1] - fo[0])) * (1 - fo[2])) : 1;
        const head = !!hit.head;
        const h = hits.get(hit.enemy) ?? { dmg: 0, head: 0, n: 0, t: hit.t };
        h.dmg += gs.damage * fall * (head ? spec.headMul ?? 1 : 1);
        if (head) h.head++;
        h.n++;
        hits.set(hit.enemy, h);
      }
      else if (!hit.hitOther && hit.t < spec.range - 0.01) this.spawnScorch(o, d, hit.t, spec.pellets > 1 ? 0.32 : spec.id === 'nailgun' ? 0.42 : 0.55);
    }
    this.makeNoise(p.x, p.z, spec.id === 'nailgun' ? 12 : 16);
    let anyHead = false;
    for (const [e, h] of hits) {
      const dmg = Math.max(1, Math.round(h.dmg));
      if (h.head) anyHead = true;
      // 傷害數字飄在敵人頭上
      const [, top] = e.headRange();
      this.ui.damageNumber(this.toScreen(e.x, top + 0.15, e.z), dmg, h.head > 0);
      this.damageEnemy(e, dmg);
    }
    if (anyHead) sfx.headshot();
    else if (hits.size) setTimeout(() => sfx.hit(), 40);
    if (p.clip === 0 && p.reserve > 0) {
      if (!this.reloadHintShown) {
        this.reloadHintShown = true;
        this.ui.hint(isTouch ? '彈匣空了，自動換彈（也可以按「換彈」）' : '彈匣空了，自動換彈（也可以按 R）', 4);
      }
      setTimeout(() => this.startReload(), 250);
    }
  }

  /** 世界座標 → 螢幕座標（CSS 像素；在鏡頭後面時回傳 null） */
  protected toScreen(x: number, y: number, z: number): { x: number; y: number } | null {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    if (v.z > 1) return null;
    return { x: ((v.x + 1) / 2) * window.innerWidth, y: ((1 - v.y) / 2) * window.innerHeight };
  }

  protected damageEnemy(e: Enemy, dmg: number): void {
    if (e.damage(dmg, this.player)) this.onKill(e);
  }

  /** 丟碳粉匣：拋物線，落地爆炸＋黑煙 */
  protected throwToner(): void {
    const p = this.player;
    if (p.attackCd > 0) return;
    if (p.reserve <= 0) {
      sfx.empty();
      p.attackCd = 0.3;
      return;
    }
    p.reserve--;
    p.attackCd = WEAPONS.toner.cooldown;
    this.ui.swing();
    sfx.swing();
    const d = new THREE.Vector3();
    this.camera.getWorldDirection(d);
    const o = this.camera.position;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.12), new THREE.MeshLambertMaterial({ map: tex.tonerPickup }));
    mesh.position.copy(o);
    this.scene.add(mesh);
    const sp = 11;
    this.projectiles.push({ mesh, x: o.x, y: o.y - 0.1, z: o.z, vx: d.x * sp, vy: d.y * sp + 3, vz: d.z * sp, dmg: WEAPONS.toner.damage, life: 2.5, cause: '', toner: true });
    if (p.reserve <= 0 && p.carried.length > 1) setTimeout(() => this.switchWeapon(p.carried.includes(p.lastMelee) ? p.lastMelee : p.carried[0], true), 400);
  }

  protected explodeToner(x: number, z: number): void {
    sfx.explode();
    this.player.shake = Math.max(this.player.shake, 0.5);
    for (const e of this.enemies) {
      if (!e.alive || !e.mesh.visible || !e.hittable) continue;
      const dd = Math.hypot(e.x - x, e.z - z);
      if (dd > 3) continue;
      this.damageEnemy(e, Math.round(WEAPONS.toner.damage * (1 - dd / 4)));
    }
    this.spawnSmoke(x, z);
    // 爆炸聲會把人資長引過去；在煙裡的看不到
    for (const e of this.enemies) if (e instanceof HRChief && Math.hypot(e.x - x, e.z - z) < 3.5) e.blind(5);
    this.makeNoise(x, z, 22);
  }

  /** 聲音：人資長會過來查看 */
  protected makeNoise(x: number, z: number, range: number): void {
    for (const e of this.enemies) if (e instanceof HRChief) e.hear(x, z, range);
  }

  // ───────────────────── 躲藏（置物櫃） ─────────────────────
  protected hideSpot: { x: number; z: number } | null = null;
  private hideLocker: { x: number; z: number; fx: number; fz: number } | null = null;

  protected addLockers(list: Array<{ x: number; z: number; fx: number; fz: number }>): void {
    list.forEach((l, i) =>
      this.add({
        id: `locker_${i}`,
        x: l.x + l.fx * 0.6,
        z: l.z + l.fz * 0.6,
        r: 1.4,
        label: () => (this.player.hiding ? null : '躲進置物櫃'),
        act: () => this.enterHide(l),
      }),
    );
  }

  protected enterHide(l: { x: number; z: number; fx: number; fz: number }): void {
    const p = this.player;
    p.hiding = true;
    this.hideSpot = { x: p.x, z: p.z };
    this.hideLocker = l;
    p.x = l.x + l.fx * 0.55;
    p.z = l.z + l.fz * 0.55;
    p.yaw = Math.atan2(-l.fx, -l.fz) + Math.PI;
    p.flashlightOn = false;
    sfx.doorUnlock();
    this.ui.setHiding(true);
    this.input.clear();
  }

  protected exitHide(): void {
    const p = this.player;
    p.hiding = false;
    // 躲的時候人在櫃子邊上（會跟櫃子重疊）：出來時回到躲進去前站的地方，
    // 那裡被擋住的話就站到櫃門正前方
    const r = PLAYER.radius;
    const spot = this.hideSpot;
    const l = this.hideLocker;
    if (spot && !this.level.collides(spot.x, spot.z, r)) {
      p.x = spot.x;
      p.z = spot.z;
    } else if (l) {
      for (const k of [0.9, 1.1, 1.4]) {
        const x = l.x + l.fx * k;
        const z = l.z + l.fz * k;
        if (!this.level.collides(x, z, r)) {
          p.x = x;
          p.z = z;
          break;
        }
      }
    }
    this.hideLocker = null;
    sfx.doorUnlock();
    this.ui.setHiding(false);
  }

  /** 黑煙（碳粉匣爆炸）。印表機頭噴的碳粉：小一團、很快散，也不會讓人資長看不到你（hideR 0） */
  protected spawnSmoke(x: number, z: number, y = 0, life = SMOKE_TIME, hideR = 2.6, n = 9, size = 2.2, spread = 1): void {
    const meshes: THREE.Mesh[] = [];
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(size, size),
        new THREE.MeshBasicMaterial({ map: tex.smoke, transparent: true, opacity: 0.85, depthWrite: false, color: 0x151515 }),
      );
      const a = (i / n) * Math.PI * 2;
      const r = i === 0 ? 0 : (1 + Math.random() * 0.8) * spread;
      m.position.set(x + Math.cos(a) * r, y + 0.6 + Math.random() * 1.2, z + Math.sin(a) * r);
      this.scene.add(m);
      meshes.push(m);
    }
    this.smokes.push({ x, z, r: hideR, t: life, meshes });
  }

  inSmoke(x: number, z: number): boolean {
    return this.smokes.some((s) => Math.hypot(s.x - x, s.z - z) < s.r);
  }

  /** 敵人丟東西（業務的名片、林經理的光束） */
  shootAt(fromX: number, fromY: number, fromZ: number, dmg: number, speed: number, cause: string, kind: ProjKind = 'card'): void {
    const p = this.player;
    this.shootVec(fromX, fromY, fromZ, p.x - fromX, p.eyeY - 0.3 - fromY, p.z - fromZ, dmg, speed, cause, kind);
  }

  shootDir(fromX: number, fromY: number, fromZ: number, angle: number, dmg: number, speed: number, cause: string, kind: ProjKind = 'card'): void {
    const p = this.player;
    const dist = Math.max(1, Math.hypot(p.x - fromX, p.z - fromZ));
    this.shootVec(fromX, fromY, fromZ, Math.sin(angle) * dist, p.eyeY - 0.3 - fromY, Math.cos(angle) * dist, dmg, speed, cause, kind);
  }

  protected shootVec(fromX: number, fromY: number, fromZ: number, dx: number, dy: number, dz: number, dmg: number, speed: number, cause: string, kind: ProjKind): void {
    const texture = kind === 'slide' ? tex.slide : kind === 'contract' ? tex.contract : kind === 'paper' ? tex.paper : tex.bizcard;
    const len = Math.hypot(dx, dy, dz) || 1;
    const mesh = new THREE.Mesh(
      kind === 'paper' ? new THREE.PlaneGeometry(0.27, 0.33) : new THREE.PlaneGeometry(0.28, 0.2),
      new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide, transparent: true, alphaTest: 0.3 }),
    );
    mesh.position.set(fromX, fromY, fromZ);
    this.scene.add(mesh);
    this.projectiles.push({ mesh, x: fromX, y: fromY, z: fromZ, vx: (dx / len) * speed, vy: (dy / len) * speed, vz: (dz / len) * speed, dmg, life: 4, cause });
  }

  protected updateProjectiles(dt: number): void {
    const p = this.player;
    for (const pr of this.projectiles) {
      if (pr.toner) pr.vy -= 14 * dt;
      const nx = pr.x + pr.vx * dt;
      const ny = pr.y + pr.vy * dt;
      const nz = pr.z + pr.vz * dt;
      const cx = Math.floor(nx);
      const cz = Math.floor(nz);
      const blocked = !this.level.inside(cx, cz) || this.level.solidAt(nx, ny, nz) || (this.level.isBlockedCell(cx, cz) && (this.level.cells[this.level.idx(cx, cz)] === 1 || ny < 0.8 || this.level.isDoorCell(cx, cz)));
      pr.life -= dt;
      if (pr.toner) {
        const hitEnemy = this.enemies.some((e) => e.alive && e.mesh.visible && e.hittable && Math.hypot(e.x - nx, e.z - nz) < 0.6 && ny > e.y - 0.1 && ny < e.y + e.height);
        if (ny <= 0.1 || blocked || hitEnemy || pr.life <= 0) {
          pr.life = -1;
          this.explodeToner(blocked ? pr.x : nx, blocked ? pr.z : nz);
          continue;
        }
      } else {
        if (blocked || ny <= 0) {
          pr.life = -1;
          continue;
        }
        if (p.blocking && Math.hypot(p.x - nx, p.z - nz) < 1.3) {
          // 雨傘撐開：擋下正前方飛來的東西
          const f = p.forward();
          const sp = Math.hypot(pr.vx, pr.vz) || 1;
          if ((-pr.vx * f.x - pr.vz * f.z) / sp > 0.35) {
            pr.life = -1;
            sfx.block();
            p.shake = Math.max(p.shake, 0.1);
            continue;
          }
        }
        if (Math.hypot(p.x - nx, p.z - nz) < 0.45 && ny > p.y - 0.1 && ny < p.y + p.bodyH + 0.1) {
          pr.life = -1;
          this.hurtPlayer(pr.dmg, pr.cause);
          continue;
        }
      }
      pr.x = nx;
      pr.y = ny;
      pr.z = nz;
      pr.mesh.position.set(nx, ny, nz);
      pr.mesh.rotation.y += dt * 14;
    }
    for (const pr of this.projectiles) if (pr.life <= 0) this.scene.remove(pr.mesh);
    this.projectiles = this.projectiles.filter((pr) => pr.life > 0);
    // 黑煙慢慢散掉
    for (const s of this.smokes) {
      s.t -= dt;
      const k = Math.min(1, s.t / 1.5);
      for (const m of s.meshes) {
        (m.material as THREE.MeshBasicMaterial).opacity = 0.85 * k;
        m.lookAt(this.camera.position);
      }
      if (s.t <= 0) s.meshes.forEach((m) => this.scene.remove(m));
    }
    this.smokes = this.smokes.filter((s) => s.t > 0);
    for (const e of this.enemies) if (e instanceof HRChief && e.hrMode === 'chase' && this.inSmoke(e.x, e.z)) e.blind(3);
  }

  // ───────────────────── 雷射與燒焦痕 ─────────────────────
  private tracers: Array<{ meshes: THREE.Mesh[]; t: number; life: number }> = [];
  private scorches: Array<{ mesh: THREE.Mesh; t: number }> = [];
  private static readonly BEAM_GEO = new THREE.BoxGeometry(1, 1, 1);
  private static readonly SCORCH_GEO = new THREE.PlaneGeometry(1, 1);

  protected spawnTracer(from: THREE.Vector3, x: number, y: number, z: number, color: number, thin: boolean): void {
    const to = new THREE.Vector3(x, y, z);
    const len = from.distanceTo(to);
    if (len < 0.05) return;
    const mid = from.clone().lerp(to, 0.5);
    const meshes: THREE.Mesh[] = [];
    // 外層：有顏色的光暈；內層：白色核心
    for (const [w, c, a] of [[thin ? 0.03 : 0.05, color, 0.6], [thin ? 0.01 : 0.016, 0xffffff, 0.95]] as const) {
      const m = new THREE.Mesh(
        Game.BEAM_GEO,
        new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: a, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
      );
      m.scale.set(w, w, len);
      m.position.copy(mid);
      m.lookAt(to);
      this.scene.add(m);
      meshes.push(m);
    }
    const life = thin ? 0.09 : 0.12;
    this.tracers.push({ meshes, t: life, life });
  }

  /** 打到的表面：用射線最後經過的格子判斷是地板、天花板、桌面還是牆面 */
  protected surfaceAt(o: THREE.Vector3, d: THREE.Vector3, t: number): { p: THREE.Vector3; n: THREE.Vector3 } {
    const lv = this.level;
    const p = o.clone().addScaledVector(d, t);
    const prev = o.clone().addScaledVector(d, Math.max(0, t - 0.05));
    if (p.y <= 0.01) return { p: p.setY(0.004), n: new THREE.Vector3(0, 1, 0) };
    if (p.y >= WALL_H - 0.01) return { p: p.setY(WALL_H - 0.004), n: new THREE.Vector3(0, -1, 0) };
    const cx = Math.floor(p.x);
    const cz = Math.floor(p.z);
    const inside = lv.inside(cx, cz);
    const cell = inside ? lv.cells[lv.idx(cx, cz)] : 1;
    if (cell === 2 && prev.y >= 0.78) return { p: p.setY(0.758), n: new THREE.Vector3(0, 1, 0) };
    const px = Math.floor(prev.x);
    const pz = Math.floor(prev.z);
    if (px !== cx) {
      const nx = Math.sign(px - cx);
      return { p: p.setX((nx > 0 ? cx + 1 : cx) + nx * 0.006), n: new THREE.Vector3(nx, 0, 0) };
    }
    if (pz !== cz) {
      const nz = Math.sign(pz - cz);
      return { p: p.setZ((nz > 0 ? cz + 1 : cz) + nz * 0.006), n: new THREE.Vector3(0, 0, nz) };
    }
    return { p: o.clone().addScaledVector(d, t - 0.03), n: d.clone().negate() };
  }

  /** 燒焦痕：一開始燒得發亮，慢慢冷卻變黑，最後淡掉 */
  protected spawnScorch(o: THREE.Vector3, d: THREE.Vector3, t: number, size: number): void {
    const { p, n } = this.surfaceAt(o, d, t);
    const m = new THREE.Mesh(
      Game.SCORCH_GEO,
      new THREE.MeshBasicMaterial({ map: tex.scorch, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, color: 0xffffff }),
    );
    m.scale.setScalar(size * (0.85 + Math.random() * 0.3));
    m.position.copy(p);
    m.lookAt(p.clone().add(n));
    m.rotateZ(Math.random() * Math.PI * 2);
    this.scene.add(m);
    this.scorches.push({ mesh: m, t: 0 });
    // 太多就把最舊的拿掉
    while (this.scorches.length > 90) {
      const old = this.scorches.shift()!;
      this.scene.remove(old.mesh);
      (old.mesh.material as THREE.Material).dispose();
    }
  }

  private updateLasers(dt: number): void {
    for (const tr of this.tracers) {
      tr.t -= dt;
      const k = Math.max(0, tr.t / tr.life);
      tr.meshes.forEach((m, i) => {
        (m.material as THREE.MeshBasicMaterial).opacity = (i === 0 ? 0.55 : 0.95) * k;
        m.scale.x = m.scale.y = m.scale.x * (0.92 + 0.08 * k);
      });
      if (tr.t <= 0)
        for (const m of tr.meshes) {
          this.scene.remove(m);
          (m.material as THREE.Material).dispose();
        }
    }
    this.tracers = this.tracers.filter((tr) => tr.t > 0);
    const HOT = 1.4;
    const LIFE = 9;
    for (const sc of this.scorches) {
      sc.t += dt;
      const mat = sc.mesh.material as THREE.MeshBasicMaterial;
      // 發亮的橘紅 → 冷卻成焦黑
      const c = Math.min(1, sc.t / HOT);
      mat.color.setRGB(2.4 - 2.3 * c, 1.1 - 1.02 * c, 0.5 - 0.42 * c);
      mat.opacity = sc.t < LIFE - 3 ? 1 : Math.max(0, (LIFE - sc.t) / 3);
      if (sc.t >= LIFE) {
        this.scene.remove(sc.mesh);
        mat.dispose();
      }
    }
    this.scorches = this.scorches.filter((sc) => sc.t < LIFE);
  }

  protected spawnImpact(x: number, y: number, z: number): void {
    const m = new THREE.Mesh(this.impactGeo, this.impactMat);
    m.position.set(x, y, z);
    m.lookAt(this.camera.position);
    this.scene.add(m);
    this.impacts.push({ mesh: m, t: 0.12 });
  }

  protected updateEffects(dt: number): void {
    this.updateLasers(dt);
    this.updateWaves(dt);
    for (const im of this.impacts) {
      im.t -= dt;
      if (im.t <= 0) this.scene.remove(im.mesh);
    }
    this.impacts = this.impacts.filter((im) => im.t > 0);
    this.updateFloorEffects(dt);
    this.crawlHint(dt);
    this.setupVents();
    animateServerGlow(dt);
  }

  /** 擊倒：統計＋加班費 */
  protected onKill(e: Enemy): void {
    if (!e.isBoss) {
      this.stats.kills++;
      this.addPay(PAY.kill);
    }
    this.onEnemyDown(e);
    this.updateObjective();
  }

  protected addPay(n: number): void {
    const bonus = this.player.upgrades.has('bonus') && n === PAY.execution ? 1.5 : 1;
    const v = Math.round(n * bonus);
    this.player.overtimePay += v;
    this.ui.payPopup(v);
  }

  // ───────────────────── 背包 ─────────────────────
  /** 背包：選要帶在身上的武器（近戰 1、遠程 2） */
  protected openBag(): void {
    sfx.menuMove();
    this.input.clear();
    if (!this.cursorFree) {
      this.cursorFree = true;
      this.cb.setCursor?.(true);
    }
    const p = this.player;
    this.closeNote = this.ui.showBag(
      p.weapons as WeaponId[],
      () => p.carried,
      (w) => this.toggleCarry(w),
      this.onModalClosed,
    );
  }

  /** 背包裡點一把武器：帶上（同類滿了就換掉同類最後拿的那把）或放回背包 */
  protected toggleCarry(w: WeaponId): void {
    const p = this.player;
    const melee = isMelee(w);
    if (p.carried.includes(w)) {
      // 近戰至少要帶一把：近戰只能用換的
      if (melee) return sfx.empty();
      p.bag.push(w);
    } else {
      const same = p.carried.filter((x) => isMelee(x) === melee);
      const max = melee ? MAX_MELEE : MAX_RANGED;
      if (same.length >= max) {
        // 換掉同類裡不是手上的那把
        const out = same.find((x) => x !== p.current) ?? same[0];
        p.bag.push(out);
      }
      p.bag = p.bag.filter((x) => x !== w);
    }
    p.fixLoadout();
    if (!p.carried.includes(p.current)) this.switchWeapon(p.carried.find(isMelee) ?? p.carried[0], true);
    else this.ui.setViewmodel(p.current);
    sfx.menuMove();
  }

  // ───────────────────── 販賣機 ─────────────────────
  protected openShop(sel = 0): void {
    if (sel === 0) sfx.menuMove();
    this.input.clear();
    const p = this.player;
    const items: ShopItem[] = [];
    // 彈藥補給：身上有的槍才會列出來，可以一直買（備彈滿了就不行）
    for (const a of AMMO_SHOP) {
      if (!p.weapons.includes(a.weapon)) continue;
      const w = WEAPONS[a.weapon];
      const have = p.ammo[a.weapon].reserve;
      items.push({
        id: `ammo_${a.weapon}`,
        name: a.name,
        desc: `+${w.boxAmmo}　（備彈 ${have}／${w.maxReserve}）`,
        price: a.price,
        state: have >= w.maxReserve ? 'full' : p.overtimePay < a.price ? 'poor' : 'buy',
        group: '彈藥補給（可重複購買）',
      });
    }
    for (const it of this.shopItems.map((u) => ({
      id: u.id,
      name: u.name,
      desc: u.desc,
      price: u.price,
      state: (u.soldOut ? 'soldout' : p.upgrades.has(u.id) ? 'owned' : p.overtimePay < u.price ? 'poor' : 'buy') as ShopState,
      group: '員工福利',
    })))
      items.push(it);
    // IT 部設備改裝：身上有的槍才會列出來
    for (const m of MODS) {
      if (!p.weapons.includes(m.weapon)) continue;
      items.push({
        id: m.id,
        name: m.name,
        desc: m.desc,
        price: m.price,
        state: p.upgrades.has(m.id) ? 'owned' : p.overtimePay < m.price ? 'poor' : 'buy',
        group: `IT 部設備改裝：${WEAPONS[m.weapon].name}`,
      });
    }
    if (!this.cursorFree) {
      this.cursorFree = true;
      this.cb.setCursor?.(true);
    }
    this.closeNote = this.ui.showShop(items, p.overtimePay, sel, (id, idx) => this.buy(id, idx), this.onModalClosed);
  }

  protected buy(id: string, idx: number): void {
    const p = this.player;
    const ammo = AMMO_SHOP.find((a) => `ammo_${a.weapon}` === id);
    if (ammo) {
      const w = WEAPONS[ammo.weapon];
      if (p.ammo[ammo.weapon].reserve >= w.maxReserve) {
        sfx.empty();
        this.ui.subtitle(`${w.ammoName}已經帶滿了。`, '販賣機');
      } else if (p.overtimePay < ammo.price) {
        sfx.empty();
        this.ui.subtitle('加班費不足。處決可以拿到比較多。', '販賣機');
      } else {
        p.overtimePay -= ammo.price;
        const n = p.addAmmo(ammo.weapon, w.boxAmmo);
        sfx.pickup();
        this.ui.subtitle(`已購買：${w.ammoName} +${n}`, '販賣機', 2);
      }
      this.openShop(idx);
      return;
    }
    const mod = MODS.find((m) => m.id === id);
    if (mod) {
      if (p.upgrades.has(id)) sfx.empty();
      else if (p.overtimePay < mod.price) {
        sfx.empty();
        this.ui.subtitle('加班費不足。處決可以拿到比較多。', '販賣機');
      } else {
        p.overtimePay -= mod.price;
        p.upgrades.add(id);
        sfx.reload();
        this.ui.subtitle(`IT 部已完成改裝：${WEAPONS[mod.weapon].name}・${mod.name}（${mod.desc}）`, '販賣機', 3);
        this.flags[`upg_${id}`] = true;
        this.ui.setMods(p.upgrades);
      }
      this.openShop(idx);
      return;
    }
    const u = this.shopItems.find((x) => x.id === id);
    if (!u) return;
    if (u.soldOut) {
      sfx.empty();
      this.ui.subtitle(u.soldOutText ?? '「本年度取消。感謝您的體諒。」', '販賣機');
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
      // 彈匣變大時順便補滿；血量上限提高時補血
      if (id === 'raise' || id === 'warranty') {
        const w: WeaponId = id === 'raise' ? 'stapler' : 'shredder';
        if (p.weapons.includes(w)) {
          const a = p.ammo[w];
          const n = Math.min(p.clipSizeOf(w) - a.clip, a.reserve);
          a.clip += n;
          a.reserve -= n;
        }
      }
      if (id === 'health') p.hp = Math.min(p.maxHp, p.hp + 20);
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

  protected openNote(title: string, author: string, body: string): void {
    sfx.paper();
    this.input.clear();
    this.closeNote = this.ui.showNote(title, author, body, this.onModalClosed);
  }

  /** 筆記：id 例如 'note_04' */
  protected collectNote(id: string, title: string, author: string, body: string): void {
    this.flags[`note_found_${id.slice(-2)}`] = true;
    if (!profile.notesCollected.includes(id)) {
      profile.notesCollected.push(id);
      saveProfile();
    }
    this.openNote(title, author, body);
    const n = this.notesTotal();
    setTimeout(() => this.ui.hint(`前離職者筆記 ${n}／15`, 2.5), 300);
  }

  /** 本輪拿到的筆記總數 */
  notesTotal(): number {
    return ALL_NOTES.filter((k) => this.flags[k]).length;
  }

  /** 本層拿到的筆記 */
  protected notesHere(): number {
    return this.noteIds.filter((n) => this.flags[`note_found_${n}`]).length;
  }

  protected clockIn(id: string): void {
    const busy = this.enemies.some((e) => e.alive && e.hostile && e.mesh.visible && (e.state === 'chase' || e.state === 'windup' || e.state === 'rising') && e.distTo(this.player) < 12);
    if (busy) {
      this.ui.subtitle('系統忙碌中。', '打卡鐘');
      return;
    }
    const n = (this.clockCounts[id] = (this.clockCounts[id] ?? 0) + 1);
    const minutes = this.clockMinutes(id) + (n - 1);
    sfx.beep();
    this.player.battery = 1;
    if (this.player.upgrades.has('vest')) this.player.armor = Math.max(this.player.armor, 25);
    const first = !this.flags.clock_hint;
    this.flags.clock_hint = true;
    this.triggers.add(id);
    const ok = this.saveCheckpoint(id);
    this.ui.stampFx(ok ? '✓ 已打卡' : '！檔案寫入失敗');
    const h = 10 + Math.floor(minutes / 60);
    this.ui.subtitle(`打卡成功。您今天已工作 ${h} 小時 ${minutes % 60} 分。`, '打卡鐘', 4);
    if (first) setTimeout(() => this.ui.hint('打卡＝存檔。手電筒也充滿了。', 4), 800);
    this.updateObjective();
  }

  protected buildSave(checkpoint: string): SaveData {
    return {
      version: SAVE_VERSION,
      slot: activeSlot(),
      savedAt: new Date().toISOString(),
      playTimeSec: Math.floor(this.playTime),
      difficulty: 'normal',
      level: this.floor,
      checkpoint,
      player: this.playerSnapshot(),
      world: {
        enemiesKilled: this.enemies.filter((e) => !e.def.id.startsWith('p_') && (!e.alive || this.countsAsKilled(e))).map((e) => e.def.id),
        pickupsTaken: this.pickups.filter((x) => x.taken && x.saved).map((x) => x.id),
        triggersFired: [...this.triggers],
      },
      flags: { ...this.flags },
      stats: { ...this.stats },
      floorBase: { ...this.floorBase },
      stars: { ...this.stars },
      ...(this.returnTo ? { returnTo: this.returnTo } : {}),
    };
  }

  /** 記錄第幾次挑戰（直接寫進目前存檔，被慰留後也記得）；回傳這是第幾次 */
  protected bumpAttempt(key: string): number {
    let n = 1;
    while (this.flags[`${key}_${n}`]) n++;
    this.flags[`${key}_${n}`] = true;
    const r = readSave();
    if (r.ok) {
      r.data.flags[`${key}_${n}`] = true;
      writeSave(r.data);
    }
    return n;
  }

  /** 現在能不能手動存檔；不行的話回傳原因 */
  manualSaveBlocked(): string | null {
    const p = this.player;
    if (this.mode !== 'dark') return '序章進行中，還不能存檔。';
    if (this.cutscene) return '現在不能存檔。';
    if (this.trip) return '電梯裡不能存檔（到下一層會自動存檔）。';
    if (p.hiding) return '躲在置物櫃裡不能存檔。';
    if (this.enemies.some((e) => e.isBoss && e.alive && (e as unknown as { active?: boolean }).active)) return '主管面談中，不能存檔。';
    if (this.enemies.some((e) => (e as unknown as { hrMode?: string }).hrMode === 'chase')) return '人資長正在追你，不能存檔。';
    const busy = this.enemies.some(
      (e) => e.alive && e.hittable && e.hostile && e.mesh.visible && e.state !== 'seated' && e.state !== 'returning' && e.distTo(p) < 20,
    );
    if (busy) return '附近有醒著的同事，不能存檔。';
    return null;
  }

  /** 暫停選單的「儲存遊戲」：存目前的位置到某個欄位 */
  manualSave(slot: number): boolean {
    const d = this.buildSave(this.checkpoint);
    d.slot = slot;
    d.manual = true;
    d.pos = { x: this.player.x, z: this.player.z, yaw: this.player.yaw, y: this.player.y };
    return writeSave(d);
  }

  saveCheckpoint(checkpoint: string, silent = false): boolean {
    this.checkpoint = checkpoint;
    const ok = writeSave(this.buildSave(checkpoint));
    if (!ok && !silent) this.ui.toast('系統', '檔案寫入失敗，進度可能無法保存。');
    return ok;
  }

  /** 走進樓梯間：結算這層（星等：通過、3 張筆記、沒被慰留） */
  protected clearFloor(): void {
    if (this.cutscene || this.trip) return;
    // 地圖上有過關用的電梯：門直接打開，走進去搭（不換場景）
    const car = this.level.exitCar;
    if (car && this.cb.onRideEnd) {
      this.trip = new ElevatorTrip(this.tripHost(), car, { from: this.floor, next: this.floor + 1, info: this.clearInfo(), jam: this.tripJam(car) });
      return;
    }
    this.cutscene = true;
    this.input.clear();
    const info = this.clearInfo();
    const carry = this.buildSave('next');
    if (this.cb.onFloorClear) this.cb.onFloorClear(info, carry);
    else this.cb.onEnd({ time: fmtTime(this.playTime), kills: this.stats.kills, executions: this.stats.executions, deaths: this.stats.deaths, notes: this.notesTotal() });
  }

  /** 過關電梯的演出（門關到一半卡住）：樓層要的話自己覆寫 */
  protected tripJam(_car: ElevatorCar): TripJam | undefined {
    return undefined;
  }

  /** 這層的結算（星等：通過、3 張筆記、沒被慰留） */
  private clearInfo(): FloorClearInfo {
    const deaths = this.stats.deaths - this.floorBase.deaths;
    const notes = this.notesHere();
    const stars: [boolean, boolean, boolean] = [true, notes >= this.noteIds.length, deaths === 0];
    this.stars[String(this.floor)] = Math.max(this.stars[String(this.floor)] ?? 0, stars.filter(Boolean).length);
    const info: FloorClearInfo = {
      floor: this.floor,
      name: this.floorName,
      signature: this.signatureName,
      time: fmtTime(this.playTime - this.floorBase.time),
      kills: this.stats.kills - this.floorBase.kills,
      executions: this.stats.executions - this.floorBase.executions,
      deaths,
      notes,
      stars,
    };
    return info;
  }

  // ───────────────────── 搭地圖上的電梯過關 ─────────────────────
  protected trip: ElevatorTrip | null = null;

  /** 帶到下一層的存檔（從下一層的開頭開始） */
  private tripCarry(dest: number): SaveData {
    const carry = this.buildSave('next');
    carry.level = dest;
    carry.checkpoint = 'next';
    delete carry.pos;
    delete carry.manual;
    if (dest === 7) {
      // 去 B1：回來時從 1F 開頭開始
      const back: SaveData = JSON.parse(JSON.stringify(carry));
      back.level = 6;
      carry.returnTo = back;
    }
    return carry;
  }

  /** 搭其他電梯（1F ⇄ B1）：arrive＝到站時要做的事（換樓層） */
  protected startTrip(car: ElevatorCar, opts: TripOpts, arrive: (dest: number, pose: CarPose) => void, onSealed?: () => void): void {
    if (this.trip) return;
    const h = this.tripHost();
    this.trip = new ElevatorTrip({ ...h, sealed: onSealed ? () => onSealed() : undefined, arrive }, car, opts);
  }

  /** 搭完了、沒有要換樓層（12F 序章）：回到一般的遊戲 */
  protected endTrip(): void {
    this.trip = null;
  }

  private tripHost() {
    return {
      player: this.player,
      camera: this.camera,
      ui: this.ui,
      add: (i: Interactable) => this.add(i),
      showScreen: (body: string) => {
        sfx.paper();
        this.input.clear();
        this.closeNote = this.ui.showNote('電梯螢幕', '創AI 樓層導覽系統', body, this.onModalClosed);
      },
      closeModal: () => this.closeModal(),
      sealed: (dest: number) => {
        sfx.stopHum();
        writeSave(this.tripCarry(dest));
      },
      prepare: (dest: number) => {
        if (dest !== this.floor) this.cb.onPrepare?.(dest);
      },
      arrive: (dest: number, pose: CarPose) => this.cb.onRideEnd?.(dest, this.tripCarry(dest), pose),
    };
  }

  // ───────────────────── 主迴圈 ─────────────────────
  /** 各樓層壁畫的恐怖程度（起點 → 最深處），12F 還很正常，1F 已經完全不對勁 */
  protected muralDread(): [number, number] {
    return ([[0, 1.4], [0.8, 2.2], [1.6, 3], [2.2, 3.4], [3, 4], [3.6, 4], [3.8, 4]] as Array<[number, number]>)[this.floor - 1] ?? [0, 1];
  }
  murals: Array<{ x: number; z: number; dread: number; subject: number }> | null = null;

  // ───────────────────── 搭電梯到站（不轉場） ─────────────────────
  /** 到站時擋在眼前的電梯門＋車廂前牆：門滑開就是這一層，沒有黑畫面 */
  private arrival: { group: THREE.Group; doorL: THREE.Mesh; doorR: THREE.Mesh; t: number; x: number; z: number; fx: number; fz: number; opened: boolean } | null = null;

  /** 到站：從這層地圖上的電梯（arrivalCar）出來 */
  private arriving: { car: ElevatorCar; t: number; away: number; closeT: number; sound: boolean } | null = null;

  /**
   * 剛換好樓層時呼叫：玩家站在還沒開門的電梯裡（pose＝在上一台車廂裡的位置、角度，對齊用）。
   * mode：'any' 有車廂就用車廂、沒有就用擋在眼前的門；'car' 只用車廂；'effect' 只用擋在眼前的門
   */
  arriveByElevator(pose?: CarPose | 'stay', mode: 'any' | 'car' | 'lift' | 'effect' = 'any', which?: ElevatorCar): void {
    const car = which ?? (mode === 'effect' ? null : mode === 'lift' ? this.level.liftCar : this.level.arrivalCar);
    if (car) {
      const p = this.player;
      if (pose !== 'stay') {
        const P = pose ?? CAR_STAND;
        const w = car.frame.toWorld(P.lx, P.lz);
        p.x = w.x;
        p.z = w.z;
        p.yaw = car.frame.yawOut + P.yawRel;
        p.pitch = P.pitch;
      }
      car.setDoors(0);
      idleScreen(car, this.floor, true, car !== this.level.liftCar || this.floor !== 6);
      this.arriving = { car, t: 0, away: 0, closeT: -1, sound: false };
      p.frozen = true;
      return;
    }
    if (mode === 'car') return;
    this.arriveInFront(1.15);
  }

  private updateCarArrival(dt: number): void {
    const a = this.arriving;
    if (!a) return;
    a.t += dt;
    const car = a.car;
    const p = this.player;
    if (a.closeT < 0) {
      const u = Math.min(1, Math.max(0, (a.t - 0.3) / 1.1));
      if (a.t >= 0.3 && !a.sound) {
        a.sound = true;
        sfx.elevatorDoor();
      }
      car.setDoors(u);
      if (u > 0.7 && p.frozen && !this.cutscene) p.frozen = false;
      if (u < 1) return;
      // 走出去一會兒之後門自己關上
      a.away = car.near(p.x, p.z, 1.4) ? 0 : a.away + dt;
      if (a.away > 1.2) {
        a.closeT = 0;
        sfx.elevatorDoor();
      }
      return;
    }
    if (car.near(p.x, p.z, 1.0)) {
      // 又走回來：門再打開
      a.closeT = -1;
      a.away = 0;
      a.t = 0.3 + 1.1 * car.open;
      return;
    }
    a.closeT += dt;
    car.setDoors(Math.max(0, 1 - a.closeT / 1.1));
    if (a.closeT >= 1.1) this.arriving = null;
  }

  /** 沒有車廂的地方（1F 從 B1 回來）：門在 dist 公尺前面 */
  private arriveInFront(dist: number): void {
    this.clearArrival();
    const p = this.player;
    const f = p.forward();
    const g = new THREE.Group();
    g.position.set(p.x + f.x * dist, p.y, p.z + f.z * dist);
    g.rotation.y = p.yaw;
    const doorMat = new THREE.MeshBasicMaterial({ map: tex.elevator, color: 0x7e8186 });
    const wallMat = new THREE.MeshBasicMaterial({ color: 0x2a2d30 });
    const mk = (mat: THREE.Material, w: number, h: number, d: number, x: number, y: number, z = 0): THREE.Mesh => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      g.add(m);
      return m;
    };
    // 門片（左右各一片，跟車廂裡的門一樣大）
    const doorL = mk(doorMat, 1, 2.26, 0.05, -0.5, 1.13);
    const doorR = mk(doorMat, 1, 2.26, 0.05, 0.5, 1.13);
    // 車廂前牆：門的兩側、門的上方（門滑進牆裡）
    mk(wallMat, 1.4, 3, 0.04, -1.7, 1.5, 0.05);
    mk(wallMat, 1.4, 3, 0.04, 1.7, 1.5, 0.05);
    mk(wallMat, 2, 0.74, 0.04, 0, 2.63, 0.05);
    this.scene.add(g);
    this.arrival = { group: g, doorL, doorR, t: 0, x: g.position.x, z: g.position.z, fx: f.x, fz: f.z, opened: false };
    p.frozen = true;
  }

  private clearArrival(): void {
    const a = this.arrival;
    if (!a) return;
    this.scene.remove(a.group);
    a.group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
    this.arrival = null;
  }

  private updateArrival(dt: number): void {
    const a = this.arrival;
    if (!a) return;
    a.t += dt;
    // 停一下 → 門往兩邊滑開（跟電梯車廂的開門一樣 1.1 秒）
    const u = Math.min(1, Math.max(0, (a.t - 0.35) / 1.1));
    if (a.t >= 0.35 && !a.opened) {
      a.opened = true;
      sfx.elevatorDoor();
    }
    a.doorL.position.x = -0.5 - u * 0.96;
    a.doorR.position.x = 0.5 + u * 0.96;
    if (u > 0.7 && this.player.frozen && !this.cutscene) this.player.frozen = false;
    if (u < 1) return;
    // 門開好了：走出門口，或是轉頭不看它的時候，車廂前牆就收掉（看不到它消失）
    const p = this.player;
    const past = (p.x - a.x) * a.fx + (p.z - a.z) * a.fz > -0.05;
    const cam = this.camera;
    cam.updateMatrixWorld();
    ARRIVAL_FRUSTUM.setFromProjectionMatrix(ARRIVAL_M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const seen = ARRIVAL_FRUSTUM.intersectsBox(ARRIVAL_BOX.setFromObject(a.group));
    if (past || !seen) this.clearArrival();
  }

  private carsReady = false;

  /** 腳下的材質：樓梯是木頭、樓中樓／電梯是鐵板，其他看樓層（1F 大廳石材、B1 水泥、其他辦公室地毯） */
  protected surfaceUnder(): Surface {
    const p = this.player;
    const lv = this.level;
    for (const c of lv.cars) if (c.inside(p.x, p.z, -0.3)) return 'metal';
    const cx = Math.floor(p.x);
    const cz = Math.floor(p.z);
    if (lv.inside(cx, cz)) {
      const i = lv.idx(cx, cz);
      if (lv.cells[i] === 4) return 'wood';
      if (lv.deck[i] > 0 && p.y >= lv.deck[i] - 0.35) return this.floor === 6 ? 'wood' : 'metal';
    }
    if (this.floor === 6) return 'tile';
    if (this.floor === 7) return 'concrete';
    return 'carpet';
  }

  /** 某個位置跟玩家之間有沒有牆（怪物的聲音隔牆會變悶） */
  private readonly earBlocked = (x: number, z: number): boolean => !this.level.lineOfSight(this.player.x, this.player.z, x, z);

  /** 聲音的空間：電梯裡很小、1F 大廳很空、B1 是水泥 */
  private updateSoundSpace(): void {
    const p = this.player;
    let room: Room = this.floor === 6 ? 'hall' : this.floor === 7 ? 'concrete' : 'office';
    for (const c of this.level.cars) if (c.inside(p.x, p.z, -0.2)) room = 'small';
    sfx.setRoom(room);
  }

  /** 牆上的壁畫（第一幀才放；換樓層前也可以先放，讓材質先編譯） */
  ensureMurals(): void {
    if (this.murals) return;
    const cp = this.checkpoints[this.startCheckpoint];
    const [lo, hi] = this.muralDread();
    this.murals = this.level.placeMurals(cp.x, cp.z, lo, hi, this.floor * 31 + 7, 10);
  }

  update(rawDt: number): void {
    this.ensureMurals();
    this.updateSoundSpace();
    sfx.setListener(this.player.x, this.player.z, this.player.yaw, this.earBlocked);
    if (!this.carsReady) {
      this.carsReady = true;
      this.summonLightPool();
      // 主角的腳步聲：跟著鏡頭的晃動，一步一聲；腳下是什麼就是什麼聲音
      this.player.surface = () => this.surfaceUnder();
      // 1F 大廳那台的樓層顯示由劇情控制
      for (const c of this.level.cars) if (c !== this.arriving?.car) idleScreen(c, this.floor, false, !(this.floor === 6 && c === this.level.liftCar));
    }
    this.updateArrival(rawDt);
    this.updateCarArrival(rawDt);
    if (this.closeNote) {
      // 筆記開著時遊戲暫停；左鍵／互動鍵也能關閉（販賣機的 E 是「購買」，由介面處理）
      const shop = this.ui.shopOpen || this.ui.bagOpen;
      const click = this.input.consume('attack');
      const use = this.input.consume('interact');
      this.input.consume('jump');
      if (!this.ui.choiceOpen && (click || (use && !shop))) this.closeNote?.();
      return;
    }
    if (this.dead) return;
    // 慢動作：世界變慢，玩家照常
    let dt = rawDt;
    if (this.slowmo > 0) {
      this.slowmo -= rawDt;
      dt = rawDt * 0.25;
    }
    this.playTime += rawDt;
    this.lifeTime += rawDt;
    const p = this.player;
    this.applyBrightness();

    if (this.exec) this.updateExecution(rawDt);
    p.update(rawDt, this.input, this.level);
    this.updateCine(rawDt);
    if (this.trip) {
      this.trip.update(rawDt);
      // 電梯門關上之後：外面的世界先停著，只跑電梯
      if (this.trip.isSealed) {
        this.handleInteract();
        this.updateArrow();
        this.sync();
        this.camera.position.y += this.trip.camDy;
        return;
      }
    }

    // 敵人尋路用的距離場
    this.fieldTimer -= dt;
    if (this.fieldTimer <= 0) {
      this.fieldTimer = 0.25;
      this.level.distanceField(p.x, p.z, this.field, p.y);
    }
    const host: EnemyHost = {
      level: this.level,
      playerPos: p,
      playerField: this.field,
      hostile: this.mode === 'dark',
      flashlightHits: (x, z) => p.lightHits(x, z, this.level),
      // 躲進通風管：敵人摸不到
      damagePlayer: (n, from) => {
        if (!this.level.inVent(p.x, p.z)) this.hurtPlayer(n, from.deathCause);
      },
      playerCrouch: p.crouching,
      flashlightOn: p.flashlightOn,
      shoot: (x, y, z, dmg, speed, cause, kind) => this.shootAt(x, y, z, dmg, speed, cause, kind),
      shootDir: (x, y, z, a, dmg, speed, cause, kind) => this.shootDir(x, y, z, a, dmg, speed, cause, kind),
      playerHidden: () => this.hiddenFromHR(),
      rootPlayer: (sec) => {
        p.rootT = Math.max(p.rootT, sec);
      },
      catchPlayer: () => this.caught(),
      playerSees: (x, z) => this.playerSees(x, z),
      playerLit: p.flashlightOn,
      onScreen: (x, y, z) => this.onScreen(x, y, z),
      blindPlayer: (x, z) => {
        if (this.level.inVent(p.x, p.z)) return;
        this.ui.tonerSplat();
        this.spawnSmoke((x + p.x) / 2, (z + p.z) / 2, p.y, 2.4, 0, 6, 1.4, 0.5);
        p.shake = Math.max(p.shake, 0.2);
      },
      slowPlayer: (k, sec) => {
        p.slowK = k;
        p.slowT = Math.max(p.slowT, sec);
      },
      scream: (from) => this.screamFrom(from),
      ...this.hostExtras(),
    };
    for (const e of this.enemies) {
      if (!e.gaitSet) this.assignGait(e);
      e.update(dt, host);
    }
    this.separateEnemies();

    this.updateReload(rawDt);
    this.frameDt = rawDt;
    const spec = WEAPONS[p.current];
    p.blocking = !!spec.block && p.weapons.includes(p.current) && !p.frozen && this.pendingHit === null && (this.input.altHeld || (isTouch && p.attackCd <= 0));
    this.updateMelee(rawDt);
    this.updateWeaponPickups();
    this.updateTracker(rawDt);
    if (!p.frozen && !this.cutscene) {
      this.handleWeaponKeys();
      this.handleAttack();
      this.handleExecute();
      this.handleInteract();
    } else {
      for (const a of ['attack', 'interact', 'execute', 'reload', 'switch', 'w1', 'w2', 'w3', 'w4', 'w5'] as const) this.input.consume(a);
      p.charge = 0;
    }
    this.updateEffects(dt);
    this.collapses.update(rawDt, this.mode === 'dark' && !this.cutscene && !this.cine && !p.frozen && !this.dead);
    this.updateProjectiles(dt);
    this.updateSummons(dt);
    this.updatePickups();
    if (this.mode === 'dark') this.updateFloor(dt);
    else this.updatePrologue(dt);
    this.updateArrow();
    this.updateAmbience(dt);
    this.updatePresence(dt);
    this.updateFx(rawDt);
    this.sync();
  }

  // ───────────────────── 怪物的存在感 ─────────────────────
  // 附近的怪物會喘氣、偶爾笑：還坐著（沒醒）的是慢而沙啞的呼吸，醒著在找你的是急促的喘。
  // 分左右、隔牆變悶，聽得出房間裡有沒有東西、在哪一邊。同時最多三隻發出聲音。
  private presenceNext = new Map<Enemy, number>();
  private presenceT = 0;
  private updatePresence(dt: number): void {
    if (this.mode !== 'dark' || this.dead) return;
    this.presenceT += dt;
    const p = this.player;
    const near: Array<{ e: Enemy; d: number; awake: boolean; range: number; dx: number; dz: number }> = [];
    for (const e of this.enemies) {
      if (!e.alive || !e.hostile || e.isBoss || e instanceof HRChief || !e.mesh.visible) continue;
      const awake = e.state !== 'seated';
      const range = awake ? 14 : 8;
      const dx = e.x - p.x;
      const dz = e.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > range) continue;
      near.push({ e, d, awake, range, dx, dz });
    }
    near.sort((a, b) => a.d - b.d);
    for (const c of near.slice(0, 3)) {
      const next = this.presenceNext.get(c.e);
      if (next === undefined) {
        // 第一次聽到：錯開，不要全部同時喘
        this.presenceNext.set(c.e, this.presenceT + 0.5 + Math.random() * 2.5);
        continue;
      }
      if (this.presenceT < next) continue;
      const vol = Math.pow(1 - c.d / c.range, 1.3) * (c.awake ? 1 : 0.75);
      const pan = c.d > 0.1 ? ((c.dx * Math.cos(p.yaw) - c.dz * Math.sin(p.yaw)) / c.d) * 0.85 : 0;
      const wall = !this.level.lineOfSight(p.x, p.z, c.e.x, c.e.z);
      const r = Math.random();
      const laugh = r < (c.awake ? 0.22 : 0.08);
      // 坐著還沒醒的，有時候在喃喃自語
      const mutter = !laugh && r < (c.awake ? 0.28 : 0.24);
      if (laugh) sfx.giggle(vol, pan, wall);
      else if (mutter) sfx.whisperVoice(vol, pan, wall);
      else sfx.breath(vol, pan, wall, c.awake);
      this.presenceNext.set(c.e, this.presenceT + (laugh ? 3 : 0) + (c.awake ? 1.6 + Math.random() * 1.2 : 3.8 + Math.random() * 2.5));
    }
  }

  // ───────────────────── 詭異濾鏡 ─────────────────────
  private fxFear = 0;
  private fxHurt = 0;

  /** 給畫面後製：樓層深度、恐懼、受傷 */
  fxState(): FxState {
    return { depth: this.mode === 'prologue' ? 0 : FX_DEPTH[this.floor] ?? 0.4, fear: this.fxFear, hurt: this.fxHurt };
  }

  /** 恐懼：被追、人資長、頭目戰、低血量 */
  private updateFx(dt: number): void {
    const p = this.player;
    let target = 0;
    for (const e of this.enemies) {
      if (!e.alive || !e.mesh.visible) continue;
      const d = e.distTo(p);
      if (e.isBoss) {
        if ((e as { active?: boolean }).active) target = Math.max(target, 0.7);
      } else if (e instanceof HRChief) {
        if (e.hrMode === 'chase') target = Math.max(target, d < 6 ? 1 : 0.8);
        else if (e.hrMode === 'search' && d < 8) target = Math.max(target, 0.4);
      } else if ((e.state === 'chase' || e.state === 'windup') && d < 10) target = Math.max(target, 0.3 + 0.4 * (1 - d / 10));
    }
    if (p.hp < 30) target = Math.max(target, 0.5 + (30 - p.hp) / 60);
    target = Math.min(1, target);
    this.fxFear += (target - this.fxFear) * Math.min(1, dt * (target > this.fxFear ? 2.5 : 0.5));
    this.fxHurt = Math.max(0, this.fxHurt - dt * 1.5);
  }

  /** 序章（只有 12F 有） */
  protected updatePrologue(_dt: number): void {}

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
      this.ui.hint('敵人「當機」了！靠近按 E 處決，處決必定掉落補給', 5);
    }
    this.ui.updateHud(
      {
        hp: p.hp,
        maxHp: p.maxHp,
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
        spread: (() => {
          const sp = p.weapons.length ? WEAPONS[p.current] : null;
          if (!sp || sp.kind !== 'hitscan') return null;
          const gs = gunStats(sp.id, p.upgrades);
          // 準星大小：散布跟著瞄準縮小，但鏡頭拉近後同樣角度在畫面上比較大
          const sp2 = (gs.spread + p.bloom + (p.moving ? 0.012 * gs.moveSpread : 0) + (p.airborne ? 0.05 : 0)) * (1 - 0.55 * p.aimT);
          return sp2 * (Math.tan((68 * Math.PI) / 360) / Math.tan((this.camera.fov * Math.PI) / 360));
        })(),
        pay: p.overtimePay,
        owned: p.carried,
        clipSize: p.clipSize,
        tracker: this.tracker,
      },
      1 / 60,
    );
  }

  protected separateEnemies(): void {
    const act = this.enemies.filter((e) => e.alive && e.state !== 'seated' && e.mesh.visible && !e.isBoss && !e.floating);
    for (let i = 0; i < act.length; i++)
      for (let j = i + 1; j < act.length; j++) {
        const a = act[i];
        const b = act[j];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        // 一個在樓上、一個在樓下：不用互推
        if (d > 0.01 && d < 0.6 && Math.abs(a.y - b.y) < 1) {
          const push = (0.6 - d) / 2;
          const pa = { x: a.x, z: a.z };
          const pb = { x: b.x, z: b.z };
          const lv = this.level;
          lv.move(pa, (-dx / d) * push, (-dz / d) * push, 0.3, lv.hasDecks ? a.y : undefined);
          lv.move(pb, (dx / d) * push, (dz / d) * push, 0.3, lv.hasDecks ? b.y : undefined);
          a.x = pa.x; a.z = pa.z; b.x = pb.x; b.z = pb.z;
          if (lv.hasDecks) {
            a.y = lv.enemyGround(a.x, a.z, a.y);
            b.y = lv.enemyGround(b.x, b.z, b.y);
          }
        }
      }
  }

  protected handleAttack(): void {
    const p = this.player;
    // 躲在櫃子裡：不能開槍、揮刀、丟東西
    if (p.hiding) {
      this.input.consume('attack');
      return;
    }
    const spec = WEAPONS[p.current];
    if (!p.weapons.includes(p.current)) return;
    if (spec.kind === 'hitscan') {
      let want = this.input.consume('attack') || (spec.auto && this.input.attackHeld);
      // 手機：準星對到敵人時自動開火（右下角「自動」鈕可以關掉）
      if (!want && isTouch && settings.autoAttack && this.mode === 'dark') {
        const t = this.traceShot(0.12, undefined, spec.range);
        want = !!t.enemy && t.enemy.hostile && !(t.enemy.state === 'seated' && t.enemy.def.aggro === 0);
      }
      if (want && this.mode === 'dark') this.fireGun();
      return;
    }
    if (spec.kind === 'throw') {
      if (this.input.consume('attack') && this.mode === 'dark') this.throwToner();
      return;
    }
    // 高爾夫球桿：按住蓄力、放開揮
    if (spec.chargeMul) {
      this.input.consume('attack');
      if (this.input.attackHeld && p.attackCd <= 0) {
        p.charge = Math.min(1, p.charge + this.frameDt);
        return;
      }
      if (p.charge > 0) {
        const c = p.charge;
        p.charge = 0;
        this.startSwing(spec, c);
      }
      return;
    }
    let want = this.input.consume('attack') || this.input.attackHeld;
    // 手機自動攻擊：近戰範圍內、準星前面有醒著的敵人就揮
    if (!want && isTouch && settings.autoAttack && this.mode === 'dark' && p.attackCd <= 0) {
      const t = this.traceShot(0.18, undefined, spec.range);
      want = !!t.enemy && t.enemy.hostile && !(t.enemy.state === 'seated' && t.enemy.def.aggro === 0);
    }
    if (!want || p.attackCd > 0) return;
    this.startSwing(spec, 0);
  }

  /** 揮下去之後過一下才打中（重武器比較慢） */
  protected pendingHit: { t: number; spec: WeaponSpec; charge: number } | null = null;
  protected frameDt = 1 / 60;

  protected startSwing(spec: WeaponSpec, charge: number): void {
    const p = this.player;
    p.attackCd = spec.cooldown;
    this.ui.swing();
    if (spec.id === 'cutter') sfx.cutterSwing();
    else sfx.swing();
    this.pendingHit = { t: spec.hitDelay ?? 0, spec, charge };
  }

  protected updateMelee(dt: number): void {
    const h = this.pendingHit;
    if (!h) return;
    h.t -= dt;
    if (h.t > 0) return;
    this.pendingHit = null;
    this.meleeHit(h.spec, h.charge);
  }

  protected meleeHit(spec: WeaponSpec, charge: number): void {
    const p = this.player;
    const f = p.forward();
    const range = spec.range + (spec.chargeMul ? charge * 0.4 : 0);
    const found: Array<{ e: Enemy; d: number }> = [];
    for (const e of this.enemies) {
      if (!e.alive || !e.mesh.visible || !e.hittable) continue;
      // 近戰打不到樓上、樓下的人（頭頂到腳底差太多）
      if (e.y > p.y + 1.5 || e.y + e.height < p.y + 0.3) continue;
      const dx = e.x - p.x;
      const dz = e.z - p.z;
      const d = Math.hypot(dx, dz) - (e.radius - 0.35);
      if (d > range || d < -1) continue;
      const dd = Math.max(0.01, Math.hypot(dx, dz));
      if (dd > 0.6 && (dx * f.x + dz * f.z) / dd < (spec.arc ?? 0.55)) continue;
      if (!this.level.lineOfSight(p.x, p.z, e.x, e.z)) continue;
      found.push({ e, d });
    }
    found.sort((a, b) => a.d - b.d);
    const hits = found.slice(0, spec.targets ?? 1).map((h) => h.e);
    if (spec.id === 'extinguisher' && this.mode === 'dark') this.spawnMist(p.x + f.x * 1.6, p.z + f.z * 1.6);
    if (!hits.length) return;
    // 序章中不能攻擊同事
    if (this.mode === 'prologue') {
      this.ui.subtitle('（……你在做什麼？）', '小穎');
      return;
    }
    setTimeout(() => (spec.id === 'extinguisher' || charge > 0.7 ? sfx.heavyHit() : sfx.hit()), 30);
    const power = spec.chargeMul ? 1 + (spec.chargeMul - 1) * charge * charge : 1;
    p.shake = Math.max(p.shake, spec.id === 'extinguisher' ? 0.45 : 0.2 + 0.25 * charge);
    for (const e of hits) {
      const dmg = Math.round(spec.damage * power * (e.isBoss ? spec.bossMul ?? 1 : 1));
      this.damageEnemy(e, dmg);
      if (!e.alive || e.isBoss) continue;
      const knock = (spec.knock ?? 0) * (spec.chargeMul ? 0.4 + charge : 1);
      if (knock > 0 && !e.floating) {
        const dx = e.x - p.x;
        const dz = e.z - p.z;
        const len = Math.hypot(dx, dz) || 1;
        const pos = { x: e.x, z: e.z };
        const lv = this.level;
        lv.move(pos, (dx / len) * knock, (dz / len) * knock, 0.3, lv.hasDecks ? e.y : undefined);
        e.x = pos.x;
        e.z = pos.z;
        if (lv.hasDecks) e.y = lv.enemyGround(e.x, e.z, e.y);
      }
      if (spec.stagger || (spec.chargeMul && charge > 0.7)) e.stagger(spec.stagger ?? 1);
    }
  }

  /** 滅火器的白霧：一下子就散 */
  protected spawnMist(x: number, z: number): void {
    const meshes: THREE.Mesh[] = [];
    for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(1.4, 1.4),
        new THREE.MeshBasicMaterial({ map: tex.smoke, transparent: true, opacity: 0.7, depthWrite: false, color: 0xe8eef2 }),
      );
      m.position.set(x + (Math.random() - 0.5) * 1.2, 0.8 + Math.random() * 0.8, z + (Math.random() - 0.5) * 1.2);
      this.scene.add(m);
      meshes.push(m);
    }
    this.smokes.push({ x, z, r: 0, t: 1.6, meshes });
  }

  /** 第一人稱武器需要的狀態（main.ts 每幀讀） */
  viewInfo(): ViewInfo {
    const p = this.player;
    const base = this.mode === 'prologue' ? 1 : Math.min(1, 0.25 + settings.brightness / 300);
    return {
      moving: p.moving,
      airborne: p.airborne,
      yaw: p.yaw,
      pitch: p.pitch,
      light: Math.min(1, base + (p.flashlightOn ? 0.35 : 0)),
      blocking: p.blocking,
      charge: p.charge,
      aim: p.aimT,
    };
  }

  // ───────────────────── 動態追蹤器 ─────────────────────
  /** 每個敵人上一幀的位置，以及停下來後還會顯示多久 */
  private trackPrev = new Map<Enemy, { x: number; z: number; show: number }>();
  protected tracker: { blips: Array<{ x: number; y: number; a: number; boss: boolean }>; noise: number } = { blips: [], noise: 0 };
  static readonly TRACKER_RANGE = 25;

  /** 只顯示在移動的敵人（坐著的同事、藏起來的歸檔者不會出現）；人資長是干擾雜訊 */
  protected updateTracker(dt: number): void {
    const p = this.player;
    const R = Game.TRACKER_RANGE;
    const f = p.forward();
    const rx = -f.z;
    const rz = f.x;
    const blips: Array<{ x: number; y: number; a: number; boss: boolean }> = [];
    let noise = 0;
    for (const e of this.enemies) {
      const d = Math.hypot(e.x - p.x, e.z - p.z);
      if (e instanceof HRChief) {
        if (e.alive && e.mesh.visible && d < R) noise = Math.max(noise, 0.35 + 0.65 * (1 - d / R));
        continue;
      }
      let prev = this.trackPrev.get(e);
      if (!prev) {
        prev = { x: e.x, z: e.z, show: 0 };
        this.trackPrev.set(e, prev);
      }
      const speed = dt > 0 ? Math.hypot(e.x - prev.x, e.z - prev.z) / dt : 0;
      prev.x = e.x;
      prev.z = e.z;
      const active = e.alive && e.mesh.visible && e.state !== 'seated';
      if (active && speed > 0.4 && speed < 40) prev.show = 0.6;
      else prev.show = Math.max(0, prev.show - dt);
      if (!active || prev.show <= 0 || d > R) continue;
      const dx = e.x - p.x;
      const dz = e.z - p.z;
      blips.push({ x: (dx * rx + dz * rz) / R, y: -(dx * f.x + dz * f.z) / R, a: Math.min(1, prev.show / 0.3), boss: e.isBoss });
    }
    this.tracker = { blips, noise };
  }

  // ───────────────────── 地上的近戰武器 ─────────────────────
  protected weaponPickups: Array<{ w: WeaponId; mesh: THREE.Group; y: number }> = [];

  /** 放一把可以撿的近戰武器（拿過就不會再出現） */
  protected placeWeapon(w: WeaponId, x: number, z: number, y = 0.45): void {
    const m = buildWeaponModel(w, false).root;
    m.scale.setScalar(1.6);
    m.position.set(x, y, z);
    this.scene.add(m);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.55, 16),
      new THREE.MeshBasicMaterial({ color: 0x6fe8ff, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0, -y / 1.6 + 0.02, 0);
    m.add(ring);
    this.weaponPickups.push({ w, mesh: m, y });
    const spec = WEAPONS[w];
    this.add({
      id: `weapon_${w}`,
      x,
      z,
      r: 1.5,
      label: () => (this.player.weapons.includes(w) ? null : `撿起${spec.name}`),
      act: () => {
        this.giveWeapon(w, 0, `取得：${spec.name}　${spec.desc ?? ''}${isTouch ? '' : '　（數字鍵 1 切換近戰武器）'}`);
      },
    });
  }

  protected updateWeaponPickups(): void {
    for (const wp of this.weaponPickups) {
      const owned = this.player.weapons.includes(wp.w);
      wp.mesh.visible = !owned;
      if (owned) continue;
      wp.mesh.rotation.y = this.playTime * 1.2;
      wp.mesh.position.y = wp.y + Math.sin(this.playTime * 2.4) * 0.05;
    }
  }

  protected findExecutable(): Enemy | null {
    const p = this.player;
    const f = p.forward();
    for (const e of this.enemies) {
      if (!e.stunned || e.isBoss) continue;
      if (Math.abs(e.y - p.y) > 1.2) continue;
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

  protected handleExecute(): void {
    if (this.player.hiding) {
      this.input.consume('execute');
      return;
    }
    if (this.exec) return;
    const e = this.findExecutable();
    // E（互動）也能處決：身邊有當機的敵人時優先處決
    if (!e) {
      this.input.consume('execute');
      return;
    }
    if (!this.input.consume('execute') && !this.input.consume('interact')) return;
    this.exec = { enemy: e, t: 0, done: false };
    this.player.frozen = true;
    this.player.invuln = 1.3;
    this.ui.swing();
  }

  /** 處決演出約 1 秒，期間無敵（GDD §6.2） */
  protected updateExecution(dt: number): void {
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
      this.level.movePlayer(pos, (dx / d) * 5 * dt, (dz / d) * 5 * dt, PLAYER.radius, p.y, p.bodyH);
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
      this.onEnemyDown(e);
      this.updateObjective();
    }
    if (ex.t >= 1.0) {
      this.exec = null;
      p.frozen = false;
    }
  }

  protected dropFromExecution(e: Enemy): void {
    const p = this.player;
    let kind = this.forcedDrop(e);
    if (!kind) {
      // GDD §6.2：彈藥 50%／血量 30%／電池 20%；血量低於 30 時血量 60%
      const r = Math.random();
      const healthChance = p.hp < 30 ? 0.6 : 0.3;
      const guns = p.carried.filter((w) => AMMO_KIND[w]);
      const ammoW = AMMO_KIND[p.current] ? p.current : guns[Math.floor(Math.random() * guns.length)];
      if (r < healthChance) kind = 'health';
      else if (!ammoW) kind = 'health';
      else kind = r < 0.85 ? AMMO_KIND[ammoW]! : 'armor';
    }
    this.addPickup(`drop_${this.dropSeq++}`, kind, e.x, e.z, false, e.y);
  }

  protected handleInteract(): void {
    const p = this.player;
    if (p.hiding) {
      this.currentPrompt = null;
      if (this.input.consume('interact')) this.exitHide();
      return;
    }
    const f = p.forward();
    let best: Interactable | null = null;
    let bestScore = Infinity;
    for (const it of this.interactables) {
      // 電梯已經開了：樓層自己的「搭電梯」提示不用再出現
      if (this.trip && it.id.startsWith('stairs')) continue;
      if (!it.label()) continue;
      if (Math.abs((it.y ?? 0) - p.y) > 1.6) continue;
      const dx = it.x - p.x;
      const dz = it.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > it.r) continue;
      // 貼得很近（例如整個人靠在販賣機前）時，互動點可能在身旁或背後：不看朝向
      const facing = d < 0.75 ? 1 : (dx * f.x + dz * f.z) / d;
      if (facing < 0.25) continue;
      // 範圍比較大的（販賣機）要看得到，不然隔壁房間也會跳提示
      if (it.r > 2 && !this.level.lineOfSight(p.x, p.z, it.x, it.z)) continue;
      const score = d - facing;
      if (score < bestScore) {
        bestScore = score;
        best = it;
      }
    }
    this.currentPrompt = best;
    const locked = performance.now() < this.interactLockUntil;
    if (best && this.input.consume('interact') && !locked) best.act();
    else this.input.consume('interact');
  }

  protected updatePickups(): void {
    const p = this.player;
    for (const pk of this.pickups) {
      if (pk.taken) continue;
      pk.mesh.position.y = pk.y + 0.3 + Math.sin(this.playTime * 3 + pk.x) * 0.05;
      if (Math.hypot(pk.x - p.x, pk.z - p.z) < 0.8 && Math.abs(pk.y - p.y) < 1.1) {
        if ((pk.kind === 'health' || pk.kind === 'medkit') && p.hp >= p.maxHp) continue;
        if (pk.kind === 'armor' && p.armor >= PLAYER.maxArmor) continue;
        const w = AMMO_OF[pk.kind];
        if (w && (!p.weapons.includes(w) && w !== 'toner')) continue;
        if (w && p.ammo[w].reserve >= WEAPONS[w].maxReserve) continue;
        if (w === 'toner' && !p.weapons.includes('toner')) {
          p.weapons.push('toner');
          // 身上滿了就直接放背包
          if (p.carried.filter((x) => !isMelee(x)).length > MAX_RANGED) p.bag.push('toner');
        }
        this.takePickup(pk);
      }
    }
  }

  hurtPlayer(n: number, cause = '被永久員工「協助加班」'): void {
    if (this.dead || this.exec) return;
    const dmg = this.player.takeDamage(n);
    if (dmg <= 0) return;
    this.fxHurt = Math.min(1, 0.45 + dmg / 40);
    if (dmg >= 20) jolt(Math.min(1, dmg / 50));
    sfx.hurt(dmg >= 25);
    this.ui.damageFlash();
    this.deathCause = cause;
    if (this.player.hp <= 0) this.die();
  }

  /** 人資長抓到：直接被慰留 */
  /** 人資長把你從櫃子裡拖出來（然後慰留） */
  protected dragOutOfLocker(hr: Enemy): void {
    if (this.dead || !this.player.hiding) return;
    const p = this.player;
    // 人資長衝到櫃門前
    const l = this.hideLocker;
    if (l) {
      hr.x = l.x + l.fx * 1.6;
      hr.z = l.z + l.fz * 1.6;
    }
    this.exitHide();
    sfx.lockerSlam();
    sfx.scare();
    p.frozen = true;
    p.yaw = Math.atan2(-(hr.x - p.x), -(hr.z - p.z));
    p.pitch = 0.15;
    this.ui.subtitle('我看到你躲進去了喔，小穎。', '人資長', 2);
    setTimeout(() => {
      p.frozen = false;
      this.caught('被人資長從置物櫃裡拖出來「慰留」');
    }, 1100);
  }

  caught(cause = '被人資長「慰留」'): void {
    if (this.dead) return;
    this.deathCause = cause;
    this.player.hp = 0;
    sfx.scare();
    this.die();
  }

  protected die(): void {
    this.dead = true;
    this.player.flashlightOn = false;
    this.cb.onDeath({ cause: this.deathCause || '過勞', time: fmtTime(this.lifeTime) });
  }

  // ───────────────────── 召喚陣 ─────────────────────
  /** 在 (x, z) 畫召喚陣，delay 秒後開始，SUMMON_TIME 秒後敵人出現並開始追擊 */
  summon(e: Enemy, x: number, z: number, delay = 0, y = 0): void {
    if (!e.alive) return;
    e.x = x;
    e.z = z;
    e.y = y;
    e.mesh.visible = false;
    const ring = new THREE.Mesh(
      new THREE.PlaneGeometry(2.4, 2.4),
      new THREE.MeshBasicMaterial({ map: tex.summon, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, y + 0.03, z);
    const column = new THREE.Mesh(
      new THREE.CylinderGeometry(0.75, 0.95, 3, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x4dff88, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }),
    );
    column.position.set(x, y + 1.5, z);
    // 燈從一開始就放在場景裡的那幾盞拿（臨時加燈會讓整個場景的材質重新編譯，畫面會卡一下）
    const light = this.summonLightPool().find((l) => !l.userData.busy) ?? new THREE.PointLight(0x4dff88, 0, 7, 1.3);
    light.userData.busy = true;
    light.position.set(x, y + 0.6, z);
    this.scene.add(ring, column);
    if (!light.parent) this.scene.add(light);
    this.summons.push({ e, delay, t: 0, ring, column, light, done: false });
  }

  /**
   * 召喚用的綠光：開場就放好三盞（亮度 0），燈的數量不會變，就不會重新編譯材質。
   * 順便在地板底下放一組看不到的召喚光圈，讓它們的材質第一幀就先編譯好。
   */
  private summonLights: THREE.PointLight[] | null = null;
  protected summonLightPool(): THREE.PointLight[] {
    if (this.summonLights) return this.summonLights;
    this.summonLights = [0, 1, 2].map(() => {
      const l = new THREE.PointLight(0x4dff88, 0, 7, 1.3);
      l.position.set(0, -20, 0);
      this.scene.add(l);
      return l;
    });
    const warm = [
      new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.1), new THREE.MeshBasicMaterial({ map: tex.summon, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })),
      new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.1, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0x4dff88, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })),
    ];
    for (const m of warm) {
      m.position.set(0, -5, 0);
      m.frustumCulled = false;
      this.scene.add(m);
    }
    return this.summonLights;
  }

  /** 各樓層的怪異移動方式比例（12F 還是以一般走路為主） */
  protected gaitWeights(): Partial<Record<Gait, number>> {
    return this.floor === 1 ? { walk: 5, twisted: 2, stutter: 2, crawl: 1 } : { walk: 2, twisted: 2, stutter: 2, crawl: 2, tall: 1 };
  }

  /** 第一次更新時決定移動方式（用 id 決定，讀檔後還是同一種） */
  protected assignGait(e: Enemy): void {
    e.gaitSet = true;
    if (!e.canGait || !e.hittable || !e.hostile) return;
    const force = new URLSearchParams(location.search).get('gait') as Gait | null;
    if (force) return e.setGait(force);
    const w = Object.entries(e.gaitPool ?? this.gaitWeights()) as Array<[Gait, number]>;
    let h = 2166136261;
    for (const c of `${this.floor}:${e.def.id}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    let r = ((h >>> 0) / 4294967296) * w.reduce((a, [, n]) => a + n, 0);
    for (const [g, n] of w) {
      r -= n;
      if (r < 0) return e.setGait(g);
    }
  }

  /** 這一點出現在玩家的畫面上（畫面範圍內、沒被牆擋住）：今日之星用 */
  private readonly screenV = new THREE.Vector3();
  protected onScreen(x: number, y: number, z: number): boolean {
    const v = this.screenV.set(x, y, z).project(this.camera);
    if (v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05) return false;
    const p = this.player;
    return this.level.lineOfSight(p.x, p.z, x, z);
  }

  /** 接線生的尖叫：看得到她就扣血、變慢、畫面撕裂；附近還坐著的全部醒來；人資長聽得到 */
  protected screamFrom(from: Enemy): void {
    const p = this.player;
    const d = Math.hypot(p.x - from.x, p.z - from.z);
    sfx.scream(Math.max(0.15, 1 - d / 24));
    for (let i = 0; i < 3; i++) this.spawnWave(from.x, from.y + 1.45, from.z, i * 0.14);
    if (d < 11 && Math.abs(p.y - from.y) < 2.5 && this.level.lineOfSight(from.x, from.z, p.x, p.z) && !this.level.inVent(p.x, p.z)) {
      this.hurtPlayer(6, from.deathCause);
      p.slowK = 0.45;
      p.slowT = Math.max(p.slowT, 3);
      p.shake = Math.max(p.shake, 0.3);
      jolt(1.4);
    } else if (d < 16) jolt(0.5);
    for (const e of this.enemies) {
      if (e === from || !e.alive || e.state !== 'seated') continue;
      // 還沒登場、藏起來的不算（歸檔者躲在櫃子裡：會被吵出來）
      if (!e.mesh.visible && !(e instanceof Filer)) continue;
      if (Math.hypot(e.x - from.x, e.z - from.z) < 14) e.wakeUp();
    }
    this.makeNoise(from.x, from.z, 16);
  }

  /** 尖叫的聲波：一圈一圈往外擴 */
  private waves: Array<{ mesh: THREE.Mesh; t: number }> = [];
  private static readonly WAVE_GEO = new THREE.RingGeometry(0.9, 1, 48);
  protected spawnWave(x: number, y: number, z: number, delay = 0): void {
    const mesh = new THREE.Mesh(
      Game.WAVE_GEO,
      new THREE.MeshBasicMaterial({ color: 0xe6dcff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
    );
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(0.3);
    this.scene.add(mesh);
    this.waves.push({ mesh, t: -delay });
  }

  private updateWaves(dt: number): void {
    for (const w of this.waves) {
      w.t += dt;
      const k = Math.max(0, w.t) / 0.9;
      w.mesh.scale.setScalar(0.3 + k * 7);
      w.mesh.lookAt(this.camera.position);
      (w.mesh.material as THREE.MeshBasicMaterial).opacity = w.t < 0 ? 0 : 0.55 * (1 - k);
      if (k >= 1) {
        this.scene.remove(w.mesh);
        (w.mesh.material as THREE.Material).dispose();
      }
    }
    this.waves = this.waves.filter((w) => w.t < 0.9);
  }

  /** 玩家正看著這裡（畫面中間 ±45°、沒被牆擋住） */
  protected playerSees(x: number, z: number): boolean {
    const p = this.player;
    const dx = x - p.x;
    const dz = z - p.z;
    const d = Math.hypot(dx, dz) || 1;
    const dot = (dx * -Math.sin(p.yaw) + dz * -Math.cos(p.yaw)) / d;
    return dot > Math.cos(0.78) && this.level.lineOfSight(p.x, p.z, x, z);
  }

  /** 召喚一隻新的永久員工（頭目叫人用） */
  protected summonNew(id: string, x: number, z: number, delay = 0, outfit = 0): Enemy {
    const e = this.addEnemy({ id, seatX: x, seatZ: z, dir: 1, outfit, aggro: 0, leash: false }, true);
    e.glowEyes = true;
    this.summon(e, x, z, delay);
    return e;
  }

  protected updateSummons(dt: number): void {
    for (const s of this.summons) {
      if (s.delay > 0) {
        s.delay -= dt;
        if (s.delay <= 0) sfx.summon();
        continue;
      }
      if (s.t === 0) sfx.summon();
      s.t += dt;
      const ringMat = s.ring.material as THREE.MeshBasicMaterial;
      const colMat = s.column.material as THREE.MeshBasicMaterial;
      s.ring.rotation.z += dt * 2.2;
      if (s.t < SUMMON_TIME) {
        const k = s.t / SUMMON_TIME;
        const pulse = settings.reduceFlicker ? 1 : 0.8 + 0.2 * Math.sin(s.t * 18);
        s.ring.scale.setScalar(0.25 + 0.75 * Math.min(1, k * 2.5));
        ringMat.opacity = Math.min(1, k * 3) * pulse;
        colMat.opacity = 0.45 * k * pulse;
        s.column.scale.set(1, 0.2 + 0.8 * k, 1);
        s.column.position.y = 1.5 * (0.2 + 0.8 * k);
        s.light.intensity = 3.5 * k * pulse;
      } else {
        if (!s.done) {
          s.done = true;
          s.e.ambush();
          sfx.rise();
          this.player.shake = Math.max(this.player.shake, 0.35);
        }
        const f = Math.max(0, 1 - (s.t - SUMMON_TIME) / SUMMON_FADE);
        ringMat.opacity = f;
        colMat.opacity = 0.45 * f;
        s.light.intensity = 3.5 * f;
      }
    }
    for (const s of this.summons) {
      if (s.t < SUMMON_TIME + SUMMON_FADE) continue;
      this.scene.remove(s.ring, s.column);
      s.light.intensity = 0;
      s.light.userData.busy = false;
      s.ring.geometry.dispose();
      s.column.geometry.dispose();
      (s.ring.material as THREE.Material).dispose();
      (s.column.material as THREE.Material).dispose();
    }
    this.summons = this.summons.filter((s) => s.t < SUMMON_TIME + SUMMON_FADE);
  }

  protected updateAmbience(dt: number): void {
    const p = this.player;
    // 鍵盤聲：附近還在打字的同事
    this.keyTimer -= dt;
    if (this.keyTimer <= 0) {
      this.keyTimer = 0.06 + Math.random() * 0.25;
      let near = Infinity;
      for (const e of this.enemies) if (e.state === 'seated' && e.mesh.visible && e.types) near = Math.min(near, e.distTo(p));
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
  }

  /** audio＝false：背景先蓋好、沒用到的那一層（不要停掉現在正在響的聲音） */
  dispose(audio = true): void {
    this.clearArrival();
    if (audio) {
      sfx.liftStop(true);
      sfx.stopHum();
    }
    this.level.dispose();
    this.enemies.forEach((e) => e.dispose());
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
      }
    });
  }
}
