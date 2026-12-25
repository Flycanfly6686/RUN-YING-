// 永久員工（GDD §6.1）：坐著打字 → 起身 → 追擊 → 攻擊；血量低於 25% 進入「當機」可處決
import * as THREE from 'three';
import { getFrames, getGaitFrames, SPR_H, SPR_W, type Gait, type GaitFrames } from './sprites';
import type { Level } from './level';
import { sfx } from './audio';

export type ProjKind = 'card' | 'slide' | 'contract' | 'paper';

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
/** 一個像素是幾公尺 */
export const PXM = PLANE_W / SPR_W;
/** 用步態的樣子顯示（坐著、起身、當機時還是一般人的樣子） */
const GAIT_STATES = new Set<EnemyState>(['chase', 'windup', 'recover', 'returning']);

export interface EnemyHost {
  level: Level;
  playerPos: { x: number; z: number; y?: number };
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
  /** 玩家正看著這個位置（細長人被看著就不動） */
  playerSees?(x: number, z: number): boolean;
  /** 人資長抓到玩家 */
  catchPlayer?(): void;
  /** 定身玩家（歸檔者） */
  rootPlayer?(sec: number): void;
  /** 玩家蹲著（看得比較不清楚） */
  playerCrouch?: boolean;
  /** 玩家在發光（手電筒開著） */
  playerLit?: boolean;
  /** 這一點在玩家的畫面裡、而且沒被牆擋住（立牌假人被看著就不能動） */
  onScreen?(x: number, y: number, z: number): boolean;
  /** 碳粉噴到玩家臉上：一團黑霧 */
  blindPlayer?(x: number, z: number): void;
  /** 玩家變慢（接線生的尖叫） */
  slowPlayer?(k: number, sec: number): void;
  /** 接線生尖叫：打到看得到的玩家、吵醒附近的人、人資長聽得到 */
  scream?(from: Enemy): void;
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
  /** 在天花板上／正在掉下來：不參與互推、擊退（不會被貼回地面） */
  floating = false;
  /** 頭目還沒登場：藏起來、打不到（登場運鏡時才現身） */
  introHidden = false;
  /** 登場時從上面掉下來：模型往上偏移的高度 */
  liftY = 0;
  /** 腳的高度（樓梯、樓中樓上） */
  y = 0;
  /** 座位的高度（坐在樓中樓上的人） */
  homeY = 0;
  /** 坐著時會發出打字聲 */
  types = true;
  /** 待機時站著（業務、人資長）：用站姿 */
  standIdle = false;
  /** 玩家被它打死時的死因 */
  deathCause = '被永久員工「協助加班」';

  protected planeH: number;
  size: number;
  /** 移動方式；walk＝一般走路 */
  gait: Gait = 'walk';
  /** 可以被分配怪異的移動方式（業務、人資長、頭目不行） */
  canGait = true;
  /** 自訂的步態機率（歸檔者偏好倒爬）；null＝用樓層預設 */
  gaitPool: Partial<Record<Gait, number>> | null = null;
  gaitSet = false;
  protected gf: GaitFrames | null = null;
  protected baseGeo: THREE.BufferGeometry;
  protected gaitGeo: THREE.BufferGeometry | null = null;
  protected baseHeight = 1.65;
  protected baseRadius = 0.35;
  /** 步態動畫用的時間（細長人被看著時會停住） */
  protected gaitAnim = 0;
  protected gaitFrame = 0;
  protected stutT = 0.4;
  protected jerkT = 0;
  protected skitterT = 0;
  /** 被玩家看著（細長人） */
  watched = false;
  maxHp = ENEMY.hp;
  speed = ENEMY.speed;
  attackDamage = ENEMY.damage;

  constructor(def: EnemyDef, size = 1) {
    this.planeH = PLANE_H * size;
    this.size = size;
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
    this.baseGeo = this.mesh.geometry;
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

  /** 距離（上下層差太多就算很遠：樓上的人摸不到樓下） */
  distTo(p: { x: number; z: number; y?: number }): number {
    const dy = (p.y ?? 0) - this.y;
    return dy > -0.6 && dy < 0.6 ? Math.hypot(p.x - this.x, p.z - this.z) : Math.hypot(p.x - this.x, p.z - this.z, Math.abs(dy) * 1.2);
  }

  rise(): void {
    if (this.state !== 'seated') return;
    this.state = 'rising';
    this.timer = ENEMY.riseTime;
    sfx.at(this.x, this.z, () => sfx.rise());
  }

  /** 被吵醒（接線生的尖叫）：只有本來就會起身的人（劇情 NPC 不會） */
  wakeUp(): void {
    if (this.state === 'seated' && this.def.aggro > 0 && this.hostile) this.rise();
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
    if (this.gaitShown()) {
      const gf = this.gf!;
      const [y0, y1] = gf.head[this.gaitFrame];
      const m = PXM * this.size;
      return [(gf.h - y1 - 1) * m, (gf.h - y0) * m];
    }
    const px = this.planeH / SPR_H;
    const top = this.state === 'seated' && !this.standIdle ? 10 : 2;
    return [this.planeH - (top + 10) * px, this.planeH - (top - 0.5) * px];
  }

  /** 頭的左右位置（從鏡頭看過去，往右為正，公尺）與半寬；null＝在正中間（一般判定） */
  headSide(): [number, number] | null {
    if (!this.gaitShown()) return null;
    const gf = this.gf!;
    const [, , x0, x1] = gf.head[this.gaitFrame];
    const m = PXM * this.size;
    return [((x0 + x1 + 1) / 2 - gf.w / 2) * m, ((x1 - x0 + 1) / 2) * m];
  }

  /** 換成某種移動方式（換模型、命中範圍跟著改） */
  setGait(g: Gait): void {
    this.gaitSet = true;
    this.gait = g;
    if (!this.gf) {
      this.baseHeight = this.height;
      this.baseRadius = this.radius;
    }
    this.gaitGeo?.dispose();
    this.gaitGeo = null;
    this.gf = null;
    if (g === 'walk') {
      this.height = this.baseHeight;
      this.radius = this.baseRadius;
      return;
    }
    this.gf = getGaitFrames(this.def.outfit, g);
    this.gaitGeo = new THREE.PlaneGeometry(this.gf.w * PXM * this.size, this.gf.h * PXM * this.size);
  }

  /** 現在是不是用步態的樣子 */
  gaitShown(): boolean {
    return !!this.gf && GAIT_STATES.has(this.state) && this.jerkT <= 0;
  }

  /** 命中圓柱跟著目前的樣子：倒爬矮又寬、細長人很高 */
  protected refreshShape(): void {
    if (!this.gf) return; // 沒有步態的（頭目等）維持自己的大小
    if (this.gaitShown()) {
      const gf = this.gf!;
      this.height = (gf.h - gf.topPx) * PXM * this.size;
      this.radius = this.gait === 'crawl' ? 0.5 : this.gait === 'tall' ? 0.3 : this.baseRadius;
    } else {
      this.height = this.baseHeight;
      this.radius = this.baseRadius;
    }
  }

  /** 追擊時的移動：依步態不同 */
  protected gaitMove(dt: number, speed: number, host: EnemyHost): void {
    const p = host.playerPos;
    const level = host.level;
    const dist = this.distTo(p);
    switch (this.gait) {
      case 'crawl': {
        // 四肢著地，快又碎的步伐
        this.gaitAnim += dt;
        this.gaitFrame = Math.floor(this.gaitAnim * 11) % 2;
        this.stepToward(dt, speed * 1.35, level, host.playerField, p);
        this.skitterT -= dt;
        if (this.skitterT <= 0 && dist < 9) {
          this.skitterT = 0.18 + Math.random() * 0.15;
          sfx.at(this.x, this.z, () => sfx.skitter(1 - dist / 9));
        }
        return;
      }
      case 'twisted': {
        // 倒退著走，一陣快一陣慢
        this.gaitAnim += dt;
        this.gaitFrame = Math.floor(this.gaitAnim * 5) % 2;
        this.stepToward(dt, speed * (0.5 + 0.95 * Math.abs(Math.sin(this.gaitAnim * 2.2))), level, host.playerField, p);
        return;
      }
      case 'stutter': {
        // 停住不動……然後「喀」一下瞬間往前一大段
        this.turnToward(p.x, p.z);
        this.stutT -= dt;
        if (this.stutT > 0) return;
        const wait = 0.45 + Math.random() * 0.55;
        this.stutT = wait;
        const d = Math.min(speed * wait * 1.15, Math.max(0, dist - ENEMY.attackRange * 0.8));
        const n = Math.max(1, Math.ceil(d / 0.15));
        for (let i = 0; i < n; i++) this.stepToward(1, d / n, level, host.playerField, p);
        this.gaitFrame = 1 - this.gaitFrame;
        this.jerkT = 0.07;
        if (dist < 14) sfx.at(this.x, this.z, () => sfx.boneCrack(1 - dist / 14));
        return;
      }
      case 'tall': {
        // 被看著就不動；一轉頭就很快地靠過來
        this.watched = !!host.playerSees?.(this.x, this.z);
        if (this.watched) {
          this.turnToward(p.x, p.z);
          return;
        }
        this.gaitAnim += dt;
        this.gaitFrame = Math.floor(this.gaitAnim * 3) % 2;
        this.stepToward(dt, speed * 1.8, level, host.playerField, p);
        return;
      }
      default:
        this.stepToward(dt, speed, level, host.playerField, p);
    }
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
    this.corpse.position.set(this.x, this.y + 0.02, this.z);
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
    this.y = this.homeY;
    this.faceX = 0;
    this.faceZ = this.def.dir;
    this.mesh.visible = true;
    this.corpse.visible = false;
    this.def.aggro = 0;
  }

  update(dt: number, host: EnemyHost): void {
    if (!this.alive) return;
    this.jerkT = Math.max(0, this.jerkT - dt);
    this.anim += dt;
    this.flash = Math.max(0, this.flash - dt);
    const p = host.playerPos;
    const dist = this.distTo(p);
    switch (this.state) {
      case 'seated':
        if (host.hostile && this.def.aggro > 0 && dist < this.def.aggro) {
          if (this.standIdle && host.level.lineOfSight(this.x, this.z, p.x, p.z)) {
            this.state = 'chase';
            sfx.at(this.x, this.z, () => sfx.rise());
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
        this.gaitMove(dt, this.speed * slow, host);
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
        if (!this.seatField) this.seatField = host.level.distanceField(this.def.seatX, this.def.seatZ, undefined, this.homeY);
        const seat = { x: this.def.seatX, z: this.def.seatZ, y: this.homeY };
        if (this.distTo(seat) < 0.3) {
          this.x = seat.x;
          this.z = seat.z;
          this.y = this.homeY;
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

  protected stepToward(dt: number, speed: number, level: Level, field: Int16Array, target: { x: number; z: number; y?: number }): void {
    let tx = target.x;
    let tz = target.z;
    const cx = Math.floor(this.x);
    const cz = Math.floor(this.z);
    // 有樓中樓：距離場分上下兩層，沿著樓梯上下樓
    const layered = level.hasDecks && field.length >= level.CELLS * 2;
    // 直接走過去：要整個身體都過得去（左右兩條線都看得到），不然會卡在轉角
    const near = Math.hypot(tx - this.x, tz - this.z) < 2 && Math.abs((target.y ?? 0) - this.y) < 0.8;
    const direct = this.unstickT <= 0 && near && this.clearPath(level, tx, tz);
    if (this.unstickT > 0 && this.unstickTo) {
      // 卡住了：先繞到旁邊一格再說
      this.unstickT -= dt;
      tx = this.unstickTo[0];
      tz = this.unstickTo[1];
      if (Math.hypot(tx - this.x, tz - this.z) < 0.15) this.unstickT = 0;
    } else if (!direct && layered) {
      const cur = level.nodeAt(this.x, this.z, this.y);
      let best = cur >= 0 ? field[cur] : -1;
      if (best < 0) best = 9999;
      level.forEachNeighbor(cur >= 0 ? cur : level.idx(cx, cz), (m, nx, nz) => {
        const v = field[m];
        if (v >= 0 && v < best) {
          best = v;
          tx = nx + 0.5;
          tz = nz + 0.5;
        }
      });
    } else if (!direct) {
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
    const want = speed * dt;
    level.move(pos, (dx / len) * want, (dz / len) * want, 0.3, level.hasDecks ? this.y : undefined);
    const got = Math.hypot(pos.x - this.x, pos.z - this.z);
    this.x = pos.x;
    this.z = pos.z;
    if (level.hasDecks) this.y = level.enemyGround(this.x, this.z, this.y);
    // 一直走不動（被傢俱、轉角、其他人卡住）：0.6 秒後改走旁邊一格空的
    if (want > 0.001 && got < want * 0.3) this.stuckT += dt;
    else this.stuckT = Math.max(0, this.stuckT - dt * 2);
    if (this.stuckT > 0.6 && this.unstickT <= 0) {
      this.stuckT = 0;
      this.pickDetour(level, tx, tz);
    }
  }

  /** 卡住時用：往前走不動的時候累積的秒數；繞路剩幾秒、繞到哪 */
  private stuckT = 0;
  private unstickT = 0;
  private unstickTo: [number, number] | null = null;

  /** 身體（半徑 0.3）整個過得去：中線和左右兩條平行線都沒有被擋住 */
  protected clearPath(level: Level, tx: number, tz: number): boolean {
    const dx = tx - this.x;
    const dz = tz - this.z;
    const len = Math.hypot(dx, dz) || 1;
    const px = (-dz / len) * 0.28;
    const pz = (dx / len) * 0.28;
    return (
      level.lineOfSight(this.x, this.z, tx, tz) &&
      level.lineOfSight(this.x + px, this.z + pz, tx + px, tz + pz) &&
      level.lineOfSight(this.x - px, this.z - pz, tx - px, tz - pz)
    );
  }

  /** 挑一格旁邊空的（不要正好是剛剛想去、走不過去的那個方向）繞過去 */
  private pickDetour(level: Level, tx: number, tz: number): void {
    const cx = Math.floor(this.x);
    const cz = Math.floor(this.z);
    const opts: Array<[number, number, number]> = [];
    for (const [nx, nz] of [[cx + 1, cz], [cx - 1, cz], [cx, cz + 1], [cx, cz - 1], [cx + 1, cz + 1], [cx - 1, cz - 1], [cx + 1, cz - 1], [cx - 1, cz + 1]]) {
      if (level.isBlockedCell(nx, nz)) continue;
      // 斜的那格：兩邊都要空，才不會切到牆角
      if (nx !== cx && nz !== cz && (level.isBlockedCell(nx, cz) || level.isBlockedCell(cx, nz))) continue;
      const ax = nx + 0.5;
      const az = nz + 0.5;
      // 離目標近一點的優先，加一點亂數，免得兩隻卡在一起又一起往同一邊
      const score = Math.hypot(tx - ax, tz - az) + Math.random() * 0.8;
      opts.push([ax, az, score]);
    }
    if (!opts.length) {
      // 四周都滿了：先回到這格的正中間
      this.unstickTo = [cx + 0.5, cz + 0.5];
    } else {
      opts.sort((a, b) => a[2] - b[2]);
      const pick = opts[Math.min(opts.length - 1, Math.floor(Math.random() * Math.min(2, opts.length)))];
      this.unstickTo = [pick[0], pick[1]];
    }
    this.unstickT = 0.9;
  }

  /** 每幀更新圖片與朝向（Y 軸看板） */
  sync(cam: THREE.Camera): void {
    if (!this.alive) return;
    this.refreshShape();
    const cx = cam.position.x - this.x;
    const cz = cam.position.z - this.z;
    this.mesh.rotation.y = Math.atan2(cx, cz);
    const front = cx * this.faceX + cz * this.faceZ > 0;
    const f = this.frames;
    let map: THREE.Texture;
    let glow: THREE.Texture | null = null;
    const step = Math.floor(this.anim * 6) % 2 === 0;
    const shown = this.gaitShown();
    const geo = shown ? this.gaitGeo! : this.baseGeo;
    if (this.mesh.geometry !== geo) this.mesh.geometry = geo;
    this.mesh.position.set(this.x, (shown ? (this.gf!.h * PXM * this.size) / 2 : this.planeH / 2) + this.liftY + this.y, this.z);
    if (shown) {
      const gf = this.gf!;
      if (this.state === 'windup') {
        map = gf.attack;
        glow = gf.attackGlow;
      } else {
        map = front ? gf.front[this.gaitFrame] : gf.back[this.gaitFrame];
        if (front) glow = gf.frontGlow[this.gaitFrame];
      }
      this.applyMap(map, glow);
      return;
    }
    if (this.jerkT > 0 && GAIT_STATES.has(this.state)) {
      // 抽搐瞬移的那一瞬間：畫面撕裂
      this.applyMap(f.glitch[Math.floor(Math.random() * f.glitch.length)], null);
      return;
    }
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
    this.applyMap(map, glow);
  }

  protected applyMap(map: THREE.Texture, glow: THREE.Texture | null): void {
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
    this.mesh.geometry = this.baseGeo;
    this.baseGeo.dispose();
    this.gaitGeo?.dispose();
    this.corpse.geometry.dispose();
    this.mat.dispose();
  }
}
