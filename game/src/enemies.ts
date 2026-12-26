// 其他敵人：業務（遠程）、歸檔者（藏在檔案櫃、定身、怕光）、人資長（不死的追獵者）
import { Enemy, ENEMY, type EnemyDef, type EnemyHost } from './enemy';
import { CHAR } from './sprites';
import { sfx } from './audio';

/** 業務：保持距離丟名片；被逼近會後退（GDD §6.1） */
export class Sales extends Enemy {
  private throwCd = 1.2;
  private strafe = Math.random() < 0.5 ? 1 : -1;
  private strafeT = 0;

  constructor(def: Omit<EnemyDef, 'outfit'>) {
    super({ ...def, outfit: CHAR.sales });
    this.maxHp = 50;
    this.hp = 50;
    this.speed = 2.4;
    this.deathCause = '被業務「推銷」到過勞';
    this.standIdle = true;
    this.types = false;
    this.canGait = false;
  }

  override update(dt: number, host: EnemyHost): void {
    if (!this.alive) return;
    if (this.state !== 'chase' && this.state !== 'windup') {
      super.update(dt, host);
      return;
    }
    this.anim += dt;
    this.flash = Math.max(0, this.flash - dt);
    const p = host.playerPos;
    const dist = this.distTo(p);
    const los = host.level.lineOfSight(this.x, this.z, p.x, p.z);
    if (this.state === 'windup') {
      this.turnToward(p.x, p.z);
      this.timer -= dt;
      if (this.timer <= 0) {
        host.shoot?.(this.x, this.y + 1.35, this.z, 8, 9.5, this.deathCause, 'card');
        sfx.at(this.x, this.z, () => sfx.swing());
        this.state = 'chase';
        this.throwCd = 1.5 + Math.random() * 0.6;
      }
      return;
    }
    this.throwCd -= dt;
    if (!los || dist > 10) {
      this.stepToward(dt, this.speed, host.level, host.playerField, p);
      return;
    }
    this.turnToward(p.x, p.z);
    const dx = (this.x - p.x) / (dist || 1);
    const dz = (this.z - p.z) / (dist || 1);
    let mx = 0;
    let mz = 0;
    if (dist < 4.5) {
      // 後退
      mx = dx;
      mz = dz;
    } else {
      // 橫移
      this.strafeT -= dt;
      if (this.strafeT <= 0) {
        this.strafeT = 1 + Math.random() * 1.5;
        this.strafe = -this.strafe;
      }
      mx = -dz * this.strafe * 0.6;
      mz = dx * this.strafe * 0.6;
    }
    const pos = { x: this.x, z: this.z };
    const lv = host.level;
    lv.move(pos, mx * this.speed * dt, mz * this.speed * dt, 0.3, lv.hasDecks ? this.y : undefined);
    this.x = pos.x;
    this.z = pos.z;
    if (lv.hasDecks) this.y = lv.enemyGround(this.x, this.z, this.y);
    if (this.throwCd <= 0) {
      this.state = 'windup';
      this.timer = 0.35;
    }
  }
}

/** 歸檔者：藏在檔案櫃裡，靠近才跳出來；打到會定身 1 秒；被手電筒照到會變慢、受到的傷害 ×1.5 */
export class Filer extends Enemy {
  lit = false;

  constructor(def: Omit<EnemyDef, 'outfit' | 'dir' | 'leash'>) {
    super({ ...def, outfit: CHAR.filer, dir: 1, leash: false });
    this.maxHp = 60;
    this.hp = 60;
    this.speed = 3.0;
    this.attackDamage = 10;
    this.types = false;
    this.mesh.visible = false;
    this.deathCause = '被歸檔者「歸檔」了';
    this.gaitPool = { crawl: 3, stutter: 1, tall: 1 };
  }

  override damage(n: number, from: { x: number; z: number }): boolean {
    return super.damage(this.lit ? Math.round(n * 1.5) : n, from);
  }

  /** 被尖叫吵醒：從櫃子裡出來 */
  override wakeUp(): void {
    if (this.state !== 'seated' || this.def.aggro <= 0) return;
    this.mesh.visible = true;
    this.glowEyes = true;
    this.state = 'rising';
    this.timer = 0.35;
    sfx.scare();
  }

  override update(dt: number, host: EnemyHost): void {
    if (!this.alive) return;
    this.lit = host.flashlightHits(this.x, this.z);
    const p = host.playerPos;
    const dist = this.distTo(p);
    if (this.state === 'seated') {
      // 藏在櫃子裡
      if (host.hostile && this.def.aggro > 0 && dist < this.def.aggro) {
        this.mesh.visible = true;
        this.glowEyes = true;
        this.state = 'rising';
        this.timer = 0.35;
        sfx.scare();
      }
      return;
    }
    if (this.state === 'chase') {
      this.anim += dt;
      this.flash = Math.max(0, this.flash - dt);
      if (dist < ENEMY.attackRange) {
        this.state = 'windup';
        this.timer = 0.45;
        return;
      }
      this.gaitMove(dt, this.speed * (this.lit ? 0.25 : 1), host);
      return;
    }
    if (this.state === 'windup') {
      this.anim += dt;
      this.turnToward(p.x, p.z);
      this.timer -= dt;
      if (this.timer <= 0) {
        if (dist < ENEMY.attackRange + 0.45) {
          host.damagePlayer(this.attackDamage, this);
          host.rootPlayer?.(1);
        }
        this.state = 'recover';
        this.timer = 1;
      }
      return;
    }
    super.update(dt, host);
  }
}

type HRMode = 'idle' | 'watch' | 'patrol' | 'chase' | 'search' | 'blind' | 'down' | 'rush';

/** 人資長要挨多少傷害才會暈倒（還是殺不死）；暈多久 */
const HR_STAGGER = 160;
const HR_DOWN_T = 14;

/**
 * 人資長：打不死。看到（或聽到）玩家就追，抓到＝被慰留。手電筒會讓他更容易看到你；躲起來或在黑煙裡他就看不到。
 * 打他會累積「暈眩值」，打夠多下會暈倒十幾秒（可以趁機逃走），爬起來之後到你最後的位置找人。不能處決。
 */
export class HRChief extends Enemy {
  hrMode: HRMode = 'idle';
  waypoints: Array<[number, number]> = [];
  private wp = 0;
  private wpFields = new Map<number, Int16Array>();
  private lastSeen: [number, number] | null = null;
  private lostT = 0;
  private searchT = 0;
  private blindT = 0;
  private searchField: Int16Array | null = null;
  /** 搜查時走了多久（走不到就放棄） */
  private searchWalk = 0;
  /** 看到你躲進櫃子，把你拖出來 */
  onDragOut: (() => void) | null = null;
  /** 第一次看到玩家／追丟／抓到 */
  onSpot: (() => void) | null = null;
  onLose: (() => void) | null = null;
  sightRange = 10;
  chaseSpeed = 3.5;
  /** 看到玩家躲進櫃子 */
  private sawHide = false;
  private prevHidden = false;
  /** 搜查時靠近躲著的玩家 */
  onSearchNear: (() => void) | null = null;
  private nearSaid = 0;
  /** 腳步聲：每走一步呼叫一次（running＝在追人） */
  onStep: ((running: boolean) => void) | null = null;
  private lastX = NaN;
  private lastZ = NaN;
  private stepAcc = 0;
  /** 還要挨多少才會暈倒、暈倒剩幾秒 */
  private staggerLeft = HR_STAGGER;
  private downT = 0;
  /** 被打暈、爬起來 */
  onDown: (() => void) | null = null;
  onUp: (() => void) | null = null;
  /** 被打到但還沒暈（剩多少比例） */
  onHurt: ((left: number) => void) | null = null;

  /** 暈倒了也不能處決 */
  override get stunned(): boolean {
    return false;
  }

  get isDown(): boolean {
    return this.hrMode === 'down';
  }

  constructor(id: string, x: number, z: number) {
    super({ id, seatX: x, seatZ: z, dir: 1, outfit: CHAR.hr, aggro: 0, leash: false }, 1.12);
    this.canGait = false;
    this.hittable = true;
    this.types = false;
    this.glowEyes = true;
    this.state = 'recover';
    this.speed = 1.7;
    this.deathCause = '被人資長「慰留」';
    this.standIdle = true;
  }

  private rushTarget: [number, number] | null = null;
  private rushField: Int16Array | null = null;
  private rushDone: (() => void) | null = null;
  rushSpeed = 4.3;

  /**
   * 演出用：直直衝到某一點（不會抓人、不看、不能打暈），到了就停下來看著玩家
   * （4F 最後電梯卡住時，衝到電梯門口）
   */
  rushTo(x: number, z: number, level: { distanceField(x: number, z: number): Int16Array }, onArrive?: () => void): void {
    this.hrMode = 'rush';
    this.rushTarget = [x, z];
    this.rushField = level.distanceField(x, z);
    this.rushDone = onArrive ?? null;
    this.mesh.visible = true;
  }

  /** 聽到聲音（開槍、碳粉匣爆炸） */
  hear(x: number, z: number, range: number): void {
    if (this.hrMode !== 'patrol' && this.hrMode !== 'search' && this.hrMode !== 'idle') return;
    if (Math.hypot(x - this.x, z - this.z) > range) return;
    this.goSearch(x, z, 5);
  }

  /** 碳粉匣的黑煙：看不到 4 秒 */
  blind(sec: number): void {
    this.hrMode = 'blind';
    this.blindT = sec;
  }

  startPatrol(): void {
    this.hrMode = 'patrol';
    this.mesh.visible = true;
  }

  private goSearch(x: number, z: number, t: number): void {
    this.hrMode = 'search';
    this.searchWalk = 0;
    this.lastSeen = [x, z];
    this.searchT = t;
    this.searchField = null;
  }

  private canSee(host: EnemyHost, ignoreHidden = false): boolean {
    const p = host.playerPos;
    if (!ignoreHidden && host.playerHidden?.()) return false;
    const dist = this.distTo(p);
    // 手電筒開著看得更遠；蹲著（沒開燈）只有六成
    const range = host.playerLit ? this.sightRange * 1.6 : host.playerCrouch ? this.sightRange * 0.6 : this.sightRange;
    if (dist > range) return false;
    if (!host.level.lineOfSight(this.x, this.z, p.x, p.z)) return false;
    if (dist < 2.5) return true;
    const dx = (p.x - this.x) / dist;
    const dz = (p.z - this.z) / dist;
    // 視角約 110 度；手電筒開著時從背後也看得到光
    return dx * this.faceX + dz * this.faceZ > 0.55 || !!host.playerLit;
  }

  override damage(n: number): boolean {
    this.flash = 0.1;
    // 還沒出場（在玻璃後面看著你）或已經倒了：打不到
    if (this.hrMode === 'idle' || this.hrMode === 'watch' || this.hrMode === 'down' || this.hrMode === 'rush' || !this.mesh.visible) return false;
    this.staggerLeft -= n;
    if (this.staggerLeft > 0) {
      this.onHurt?.(this.staggerLeft / HR_STAGGER);
      return false;
    }
    this.hrMode = 'down';
    this.downT = HR_DOWN_T;
    this.state = 'stunned';
    sfx.glitch();
    this.onDown?.();
    return false;
  }

  override update(dt: number, host: EnemyHost): void {
    if (!this.alive || !this.mesh.visible) return;
    this.anim += dt;
    this.flash = Math.max(0, this.flash - dt);
    // 腳步：用上一幀走了多遠來算
    if (!Number.isNaN(this.lastX)) {
      const mv = Math.hypot(this.x - this.lastX, this.z - this.lastZ);
      if (mv < 1) this.stepAcc += mv;
      const stride = this.hrMode === 'chase' ? 1.05 : 0.75;
      if (this.stepAcc >= stride) {
        this.stepAcc = 0;
        this.onStep?.(this.hrMode === 'chase');
      }
    }
    this.lastX = this.x;
    this.lastZ = this.z;
    const p = host.playerPos;
    const dist = this.distTo(p);
    const hidden = !!host.playerHidden?.();
    // 躲進櫃子的那一刻：只有真的看著你（視線、視角、距離都對）才算看到
    if (hidden && !this.prevHidden) {
      this.sawHide = (this.hrMode === 'chase' || this.hrMode === 'search' || this.hrMode === 'patrol') && this.canSee(host, true);
      if (this.sawHide) {
        this.hrMode = 'chase';
        this.lostT = 0;
        this.lastSeen = [p.x, p.z];
        this.searchField = null;
      } else if (this.hrMode === 'chase') {
        // 沒看到：到最後看到你的地方找一下，找不到就走
        this.goSearch(this.lastSeen?.[0] ?? p.x, this.lastSeen?.[1] ?? p.z, 3);
        this.onLose?.();
      }
    }
    if (!hidden) this.sawHide = false;
    this.prevHidden = hidden;
    this.nearSaid = Math.max(0, this.nearSaid - dt);
    if (hidden && dist < 3.2 && this.nearSaid <= 0 && (this.hrMode === 'search' || this.hrMode === 'chase')) {
      this.nearSaid = 6;
      this.onSearchNear?.();
    }
    switch (this.hrMode) {
      case 'idle':
        this.state = 'recover';
        return;
      case 'rush': {
        this.state = 'chase';
        const [rx, rz] = this.rushTarget ?? [this.x, this.z];
        if (Math.hypot(rx - this.x, rz - this.z) < 0.35 || !this.rushField) {
          this.hrMode = 'watch';
          const cb = this.rushDone;
          this.rushDone = null;
          cb?.();
          return;
        }
        this.stepToward(dt, this.rushSpeed, host.level, this.rushField, { x: rx, z: rz });
        return;
      }
      case 'watch':
        // 隔著玻璃看著你
        this.state = 'recover';
        this.turnToward(p.x, p.z);
        return;
      case 'blind':
        this.state = 'stunned';
        this.blindT -= dt;
        if (this.blindT <= 0) this.goSearch(p.x, p.z, 3);
        return;
      case 'down':
        // 暈倒：不看、不追。爬起來之後到你現在的位置附近找
        this.state = 'stunned';
        this.downT -= dt;
        if (this.downT <= 0) {
          this.staggerLeft = HR_STAGGER;
          this.goSearch(p.x, p.z, 4);
          this.onUp?.();
        }
        return;
      case 'patrol': {
        this.state = 'chase';
        if (this.canSee(host)) {
          this.hrMode = 'chase';
          this.lostT = 0;
          this.onSpot?.();
          return;
        }
        if (!this.waypoints.length) return;
        const [wx, wz] = this.waypoints[this.wp];
        if (Math.hypot(wx - this.x, wz - this.z) < 0.5) {
          this.wp = (this.wp + 1) % this.waypoints.length;
          return;
        }
        let f = this.wpFields.get(this.wp);
        if (!f) {
          f = host.level.distanceField(wx, wz);
          this.wpFields.set(this.wp, f);
        }
        this.stepToward(dt, this.speed, host.level, f, { x: wx, z: wz });
        return;
      }
      case 'chase': {
        this.state = 'chase';
        const dragOut = hidden && this.sawHide && (dist < 1.75 || (dist < 4 && host.level.lineOfSight(this.x, this.z, p.x, p.z)));
        if ((dist < 0.95 && !hidden) || dragOut) {
          if (hidden && this.onDragOut) this.onDragOut();
          else host.catchPlayer?.();
          this.hrMode = 'idle';
          return;
        }
        if (this.canSee(host)) {
          this.lostT = 0;
          this.lastSeen = [p.x, p.z];
        } else {
          this.lostT += dt;
          if ((this.lostT > 2.5 && !this.sawHide) || this.lostT > 9) {
            this.goSearch(this.lastSeen?.[0] ?? p.x, this.lastSeen?.[1] ?? p.z, 4);
            this.onLose?.();
            return;
          }
        }
        // 看不到時追到最後看到的位置
        // 看到你躲進櫃子：直接走到櫃子前面（玩家的距離場會從櫃子旁邊的空地算起）
        if (this.lostT > 0 && this.lastSeen && !this.sawHide) {
          if (!this.searchField) this.searchField = host.level.distanceField(this.lastSeen[0], this.lastSeen[1]);
          this.stepToward(dt, this.chaseSpeed, host.level, this.searchField, { x: this.lastSeen[0], z: this.lastSeen[1] });
        } else {
          this.searchField = null;
          this.stepToward(dt, this.chaseSpeed, host.level, host.playerField, p);
        }
        return;
      }
      case 'search': {
        this.state = 'chase';
        if (this.canSee(host)) {
          this.hrMode = 'chase';
          this.lostT = 0;
          this.searchField = null;
          return;
        }
        const [sx, sz] = this.lastSeen ?? [this.x, this.z];
        this.searchWalk += dt;
        if (Math.hypot(sx - this.x, sz - this.z) > 1.1 && this.searchWalk < 7) {
          if (!this.searchField) this.searchField = host.level.distanceField(sx, sz);
          this.stepToward(dt, this.speed * 1.4, host.level, this.searchField, { x: sx, z: sz });
        } else {
          // 原地張望
          this.state = 'recover';
          const a = this.anim * 1.3;
          this.faceX = Math.sin(a);
          this.faceZ = Math.cos(a);
          this.searchT -= dt;
          if (this.searchT <= 0) {
            this.searchField = null;
            this.hrMode = 'patrol';
            this.sawHide = false;
            // 回到最近的巡邏點
            let best = 0;
            let bd = Infinity;
            this.waypoints.forEach(([wx, wz], i) => {
              const d = Math.hypot(wx - this.x, wz - this.z);
              if (d < bd) {
                bd = d;
                best = i;
              }
            });
            this.wp = best;
          }
        }
        return;
      }
    }
  }
}
