// 永久員工（GDD §6.1）：坐著打字 → 起身 → 追擊 → 攻擊；血量低於 25% 進入「當機」可處決
import * as THREE from 'three';
import { getFrames, SPR_H, SPR_W } from './sprites';
import type { Level } from './level';
import { sfx } from './audio';

export type ProjKind = 'card' | 'slide' | 'contract';

export type EnemyState =
  | 'seated'
  | 'rising'
  | 'chase'
  | 'windup'
  | 'recover'
  | 'stunned'
  | 'returning'
  | 'dead'
  | 'gone';

export interface EnemyDef {
  id: string;
  seatX: number;
  seatZ: number;
  /** 座位面向：+1 南、-1 北 */
  dir: 1 | -1;
  outfit: number;
  /** 靠近多少公尺會起身；0 表示只由劇情觸發 */
  aggro: number;
  leash: boolean;
}

export const ENEMY = {
  hp: 40,
  speed: 2.6,
  stunRatio: 0.25,
  stunTime: 3,
  attackRange: 1.15,
  windup: 0.5,
  damage: 12,
  recover: 0.9,
  leashDist: 8,
  riseTime: 0.8,
};

const PLANE_W = 0.95;
const PLANE_H = (PLANE_W * SPR_H) / SPR_W;

export interface EnemyHost {
  level: Level;
  playerPos: { x: number; z: number };
  playerField: Int16Array;
  flashlightHits(x: number, z: number): boolean;
  damagePlayer(n: number, from: Enemy): void;
  hostile: boolean;
  flashlightOn?: boolean;
  /** 丟東西（業務的名片等） */
  shoot?(x: number, y: number, z: number, dmg: number, speed: number, cause: string, kind?: ProjKind): void;
  /** 往某個水平角度丟（扇形攻擊） */
  shootDir?(x: number, y: number, z: number, angle: number, dmg: number, speed: number, cause: string, kind?: ProjKind): void;
  /** 玩家躲起來或在煙裡（人資長看不到） */
  playerHidden?(): boolean;
  /** 人資長抓到玩家 */
  catchPlayer?(): void;
  /** 定身玩家（歸檔者） */
  rootPlayer?(sec: number): void;
  /** 玩家在發光（手電筒開著） */
  playerLit?: boolean;
  /** 頭目叫人等額外能力 */
  [k: string]: unknown;
}

export class Enemy {
  readonly def: EnemyDef;
  state: EnemyState = 'seated';
  hp = ENEMY.hp;
  everStunned = false;
  x: number;
  z: number;
  /** 面向角度（用來判斷顯示正面或背面） */
  faceX = 0;
  faceZ = 1;
  timer = 0;
  protected anim = 0;
  protected flash = 0;
  readonly mesh: THREE.Mesh;
  readonly corpse: THREE.Mesh;
  protected mat: THREE.MeshLambertMaterial;
  protected frames: ReturnType<typeof getFrames>;
  protected seatField: Int16Array | null = null;
  /** 劇情用：停電後的永久員工眼睛會發光 */
  glowEyes = false;
  /** 碰撞與命中用的圓柱 */
  radius = 0.35;
  height = 1.65;
  /** false＝子彈穿過（人資長） */
  hittable = true;
  /** 打卡鐘「系統忙碌中」要不要算它 */
  hostile = true;
  isBoss = false;
  /** 坐著時會發出打字聲 */
  types = true;
  /** 待機時站著（業務、人資長）：用站姿 */
  standIdle = false;
  /** 玩家被它打死時的死因 */
  deathCause = '被永久員工「協助加班」';

  protected planeH: number;
  maxHp = ENEMY.hp;
  speed = ENEMY.speed;
  attackDamage = ENEMY.damage;

  constructor(def: EnemyDef, size = 1) {
    this.planeH = PLANE_H * size;
    this.def = def;
    this.x = def.seatX;
    this.z = def.seatZ;
    this.faceZ = def.dir;
    this.frames = getFrames(def.outfit);
    this.mat = new THREE.MeshLambertMaterial({
      map: this.frames.back.sit0,
      alphaTest: 0.5,
      side: THREE.DoubleSide,
      emissive: 0x000000,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(PLANE_W * size, PLANE_H * size), this.mat);
    this.mesh.position.set(this.x, this.planeH / 2, this.z);
    this.corpse = new THREE.Mesh(
      new THREE.PlaneGeometry(PLANE_H * size, PLANE_W * size),
      new THREE.MeshLambertMaterial({ map: this.frames.corpse, alphaTest: 0.5 }),
    );
    this.corpse.rotation.x = -Math.PI / 2;
    this.corpse.visible = false;
  }

  get alive(): boolean {
    return this.state !== 'dead' && this.state !== 'gone';
  }

  get stunned(): boolean {
    return this.state === 'stunned';
  }

  distTo(p: { x: number; z: number }): number {
    return Math.hypot(p.x - this.x, p.z - this.z);
  }

  rise(): void {
    if (this.state !== 'seated') return;
    this.state = 'rising';
    this.timer = ENEMY.riseTime;
    sfx.rise();
  }

  /** 驚嚇用：不經過起身動畫，直接撲出來追 */
  ambush(): void {
    if (!this.alive) return;
    this.mesh.visible = true;
    this.glowEyes = true;
    this.state = 'chase';
    this.timer = 0;
  }

  /** 頭部的高度範圍（打頭判定；坐著時整個人比較低） */
  headRange(): [number, number] {
    const px = this.planeH / SPR_H;
    const top = this.state === 'seated' && !this.standIdle ? 10 : 2;
    return [this.planeH - (top + 10) * px, this.planeH - (top - 0.5) * px];
  }

  /** 回傳 true 表示這一擊打死了 */
  damage(n: number, from: { x: number; z: number }): boolean {
    if (!this.alive) return false;
    this.flash = 0.15;
    if (this.state === 'seated') this.rise();
    const stunAt = this.maxHp * ENEMY.stunRatio;
    // 一擊就打死、而且這一下至少半條血（貼臉霰彈、補刀爆頭）：直接倒，不進「當機」
    const bigKill = this.hp - n <= 0 && n >= this.maxHp * 0.5;
    this.hp -= n;
    if (!this.everStunned && this.hp <= stunAt && !bigKill) {
      // 第一次掉到 25% 以下一定先「當機」，讓玩家有機會處決
      this.hp = Math.max(1, this.hp);
      this.everStunned = true;
      this.state = 'stunned';
      this.timer = ENEMY.stunTime;
      sfx.glitch();
      return false;
    }
    if (this.hp <= 0) {
      this.kill();
      return true;
    }
    // 擊退
    const dx = this.x - from.x;
    const dz = this.z - from.z;
    const len = Math.hypot(dx, dz) || 1;
    this.x += (dx / len) * 0.25;
    this.z += (dz / len) * 0.25;
    if (this.state === 'windup') {
      this.state = 'recover';
      this.timer = 0.4;
    }
    return false;
  }

  /** 被重擊打到踉蹌：停下來幾秒（打斷蓄力） */
  stagger(sec: number): void {
    if (!this.alive || this.isBoss) return;
    if (this.state === 'chase' || this.state === 'windup' || this.state === 'recover') {
      this.state = 'recover';
      this.timer = Math.max(this.timer, sec);
    }
  }

  kill(): void {
    this.state = 'dead';
    this.hp = 0;
    this.mesh.visible = false;
    this.corpse.visible = true;
    this.corpse.position.set(this.x, 0.02, this.z);
  }

  /** 讀檔或劇情：直接移除 */
  remove(): void {
    this.state = 'gone';
    this.mesh.visible = false;
    this.corpse.visible = false;
  }

  /** 劇情「同事坐回位子」：回到座位繼續打字，不再攻擊 */
  reseat(): void {
    this.state = 'seated';
    this.hp = this.maxHp;
    this.x = this.def.seatX;
    this.z = this.def.seatZ;
    this.faceX = 0;
    this.faceZ = this.def.dir;
    this.mesh.visible = true;
    this.corpse.visible = false;
    this.def.aggro = 0;
  }

  update(dt: number, host: EnemyHost): void {
    if (!this.alive) return;
    this.anim += dt;
    this.flash = Math.max(0, this.flash - dt);
    const p = host.playerPos;
    const dist = this.distTo(p);
    switch (this.state) {
      case 'seated':
        if (host.hostile && this.def.aggro > 0 && dist < this.def.aggro) {
          if (this.standIdle && host.level.lineOfSight(this.x, this.z, p.x, p.z)) {
            this.state = 'chase';
            sfx.rise();
          } else if (!this.standIdle) this.rise();
        }
        break;
      case 'rising':
        this.timer -= dt;
        this.turnToward(p.x, p.z);
        if (this.timer <= 0) this.state = 'chase';
        break;
      case 'chase': {
        if (this.def.leash && Math.hypot(this.x - this.def.seatX, this.z - this.def.seatZ) > ENEMY.leashDist && dist > 3) {
          this.state = 'returning';
          break;
        }
        if (dist < ENEMY.attackRange) {
          this.state = 'windup';
          this.timer = ENEMY.windup;
          break;
        }
        const slow = host.flashlightHits(this.x, this.z) ? 0.6 : 1;
        this.stepToward(dt, this.speed * slow, host.level, host.playerField, p);
        break;
      }
      case 'windup':
        this.turnToward(p.x, p.z);
        this.timer -= dt;
        if (this.timer <= 0) {
          if (dist < ENEMY.attackRange + 0.45) host.damagePlayer(this.attackDamage, this);
          this.state = 'recover';
          this.timer = ENEMY.recover;
        }
        break;
      case 'recover':
        this.timer -= dt;
        if (this.timer <= 0) this.state = 'chase';
        break;
      case 'stunned':
        this.timer -= dt;
        if (this.timer <= 0) this.state = 'chase';
        break;
      case 'returning': {
        if (!this.seatField) this.seatField = host.level.distanceField(this.def.seatX, this.def.seatZ);
        const seat = { x: this.def.seatX, z: this.def.seatZ };
        if (this.distTo(seat) < 0.3) {
          this.x = seat.x;
          this.z = seat.z;
          this.faceX = 0;
          this.faceZ = this.def.dir;
          this.state = 'seated';
          break;
        }
        this.stepToward(dt, this.speed * 0.8, host.level, this.seatField, seat);
        if (dist < this.def.aggro) this.state = 'chase';
        break;
      }
    }
  }

  protected turnToward(tx: number, tz: number): void {
    const dx = tx - this.x;
    const dz = tz - this.z;
    const len = Math.hypot(dx, dz) || 1;
    this.faceX = dx / len;
    this.faceZ = dz / len;
  }

  protected stepToward(dt: number, speed: number, level: Level, field: Int16Array, target: { x: number; z: number }): void {
    let tx = target.x;
    let tz = target.z;
    const cx = Math.floor(this.x);
    const cz = Math.floor(this.z);
    const direct = Math.hypot(tx - this.x, tz - this.z) < 2 && level.lineOfSight(this.x, this.z, tx, tz);
    if (!direct) {
      // 往距離場數值較小的鄰格走
      let best = field[level.idx(cx, cz)];
      if (best < 0) best = 9999;
      for (const [nx, nz] of [[cx + 1, cz], [cx - 1, cz], [cx, cz + 1], [cx, cz - 1]]) {
        if (level.isBlockedCell(nx, nz)) continue;
        const v = field[level.idx(nx, nz)];
        if (v >= 0 && v < best) {
          best = v;
          tx = nx + 0.5;
          tz = nz + 0.5;
        }
      }
    }
    const dx = tx - this.x;
    const dz = tz - this.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.001) return;
    this.faceX = dx / len;
    this.faceZ = dz / len;
    const pos = { x: this.x, z: this.z };
    level.move(pos, (dx / len) * speed * dt, (dz / len) * speed * dt, 0.3);
    this.x = pos.x;
    this.z = pos.z;
  }

  /** 每幀更新圖片與朝向（Y 軸看板） */
  sync(cam: THREE.Camera): void {
    if (!this.alive) return;
    this.mesh.position.set(this.x, this.planeH / 2, this.z);
    const cx = cam.position.x - this.x;
    const cz = cam.position.z - this.z;
    this.mesh.rotation.y = Math.atan2(cx, cz);
    const front = cx * this.faceX + cz * this.faceZ > 0;
    const f = this.frames;
    let map: THREE.Texture;
    let glow: THREE.Texture | null = null;
    const step = Math.floor(this.anim * 6) % 2 === 0;
    switch (this.state) {
      case 'seated':
        if (this.standIdle) {
          map = front ? f.front.stand0 : f.back.stand0;
          if (front) glow = f.frontGlow.stand0;
          break;
        }
        map = front ? f.front[step ? 'sit0' : 'sit1'] : f.back[Math.floor(this.anim * 9) % 2 ? 'sit0' : 'sit1'];
        if (front) glow = f.frontGlow.sit0;
        break;
      case 'stunned':
        map = f.glitch[Math.floor(this.anim * 14) % f.glitch.length];
        break;
      case 'windup':
        map = f.front.attack;
        glow = f.frontGlow.attack;
        break;
      case 'rising':
        map = front ? f.front.stand0 : f.back.stand0;
        if (front) glow = f.frontGlow.stand0;
        break;
      default: {
        const moving = this.state === 'chase' || this.state === 'returning';
        const pose = moving && step ? 'stand1' : 'stand0';
        map = front ? f.front[pose] : f.back[pose];
        if (front) glow = f.frontGlow[pose];
      }
    }
    this.mat.map = map;
    const useGlow = this.glowEyes && glow;
    this.mat.emissiveMap = useGlow ? glow : null;
    this.mat.emissive.setHex(this.flash > 0 ? 0x993322 : useGlow ? 0xffffff : 0x000000);
    if (this.flash > 0) this.mat.emissiveMap = null;
    this.mat.needsUpdate = this.lastGlow !== !!this.mat.emissiveMap;
    this.lastGlow = !!this.mat.emissiveMap;
  }
  protected lastGlow = false;

  dispose(): void {
    this.mesh.geometry.dispose();
    this.corpse.geometry.dispose();
    this.mat.dispose();
  }
}
