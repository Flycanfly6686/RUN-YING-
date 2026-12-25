// v1.25 新的永久員工：移動方式、攻擊方式都不一樣
//   印表機頭（扇形噴紙、近身噴碳粉）、接線生（尖叫：變慢＋吵醒附近的人＋人資長聽得到；叫完就瞬移）、
//   辦公椅蜘蛛（成群繞圈、突然撲咬）、今日之星（立牌：只在你沒看它的時候動）、天花板上的爬行者（爬到你頭上掉下來）
import * as THREE from 'three';
import { Enemy, ENEMY, PXM, type EnemyDef, type EnemyHost } from './enemy';
import { CHAR, getGaitFrames } from './sprites';
import { chairFrames, mannequinFrames, ceilingFrames, type MonsterFrames } from './monsters';
import { DECK_T, type Level } from './level';
import { sfx } from './audio';
import { jolt } from './postfx';

type Spawn = { id: string; seatX: number; seatZ: number; aggro: number; dir?: 1 | -1 };

function hashId(s: string): number {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

/** 移動（有樓中樓時跟著地板高度走） */
function moveEnemy(e: Enemy, level: Level, dx: number, dz: number, r = 0.3): void {
  const pos = { x: e.x, z: e.z };
  level.move(pos, dx, dz, r, level.hasDecks ? e.y : undefined);
  e.x = pos.x;
  e.z = pos.z;
  if (level.hasDecks) e.y = level.enemyGround(e.x, e.z, e.y);
}

/** 自訂外型的怪物：自己的圖、命中範圍、倒地的樣子 */
export abstract class Horror extends Enemy {
  protected hf: MonsterFrames;
  protected hgeo: THREE.PlaneGeometry;
  protected frame = 0;
  /** 圖往鏡頭仰／俯（天花板上的東西從底下看才看得到） */
  protected tilt = false;
  /** 用攻擊的圖 */
  protected attackPose = false;

  constructor(def: EnemyDef, frames: MonsterFrames) {
    super(def);
    this.canGait = false;
    this.types = false;
    this.hf = frames;
    this.hgeo = new THREE.PlaneGeometry(frames.w * PXM, frames.h * PXM);
    this.applyFrames(frames);
    if (frames.corpse) {
      this.corpse.geometry.dispose();
      this.corpse.geometry = new THREE.PlaneGeometry(frames.h * PXM, frames.w * PXM);
      (this.corpse.material as THREE.MeshLambertMaterial).map = frames.corpse;
    }
  }

  protected applyFrames(f: MonsterFrames): void {
    if (f !== this.hf) {
      this.hf = f;
      this.hgeo.dispose();
      this.hgeo = new THREE.PlaneGeometry(f.w * PXM, f.h * PXM);
    }
    this.height = (f.h - f.topPx) * PXM;
    this.frame = Math.min(this.frame, f.front.length - 1);
  }

  protected headIdx(): number {
    return Math.min(this.frame, this.hf.head.length - 1);
  }

  override headRange(): [number, number] {
    const f = this.hf;
    const [y0, y1] = f.head[this.headIdx()];
    return [(f.h - y1 - 1) * PXM, (f.h - y0) * PXM];
  }

  override headSide(): [number, number] | null {
    const f = this.hf;
    const [, , x0, x1] = f.head[this.headIdx()];
    return [((x0 + x1 + 1) / 2 - f.w / 2) * PXM, ((x1 - x0 + 1) / 2) * PXM];
  }

  /** 被吵醒（接線生的尖叫） */
  override wakeUp(): void {
    if (this.state === 'seated' && this.def.aggro > 0) this.state = 'chase';
  }

  /** 沒有「當機」、沒有擊退：打到沒血就倒 */
  protected simpleDamage(n: number): boolean {
    if (!this.alive) return false;
    this.flash = 0.15;
    this.hp -= n;
    if (this.hp <= 0) {
      this.kill();
      return true;
    }
    return false;
  }

  override sync(cam: THREE.Camera): void {
    if (!this.alive) return;
    const f = this.hf;
    const cx = cam.position.x - this.x;
    const cz = cam.position.z - this.z;
    const front = cx * this.faceX + cz * this.faceZ > 0;
    if (this.mesh.geometry !== this.hgeo) this.mesh.geometry = this.hgeo;
    const h = f.h * PXM;
    const cy = this.y + this.liftY + h / 2;
    let jx = 0;
    const i = Math.min(this.frame, f.front.length - 1);
    let map: THREE.Texture;
    let glow: THREE.Texture | null = null;
    if (this.state === 'seated' && f.idle) map = f.idle;
    else if (this.state === 'stunned') {
      if (f.glitch) map = f.glitch[Math.floor(this.anim * 14) % f.glitch.length];
      else {
        map = Math.floor(this.anim * 14) % 2 ? f.attack : f.front[i];
        jx = (Math.random() - 0.5) * 0.08;
      }
    } else if (this.state === 'windup' || this.attackPose) {
      map = f.attack;
      glow = f.attackGlow;
    } else {
      map = front ? f.front[i] : f.back[i];
      if (front) glow = f.frontGlow[i];
    }
    this.mesh.position.set(this.x + jx, cy, this.z);
    const pitch = this.tilt ? Math.max(-1.2, Math.min(1.2, Math.atan2(cy - cam.position.y, Math.hypot(cx, cz)))) : 0;
    this.mesh.rotation.set(pitch, Math.atan2(cx, cz), 0, 'YXZ');
    this.applyMap(map, glow);
  }

  override dispose(): void {
    this.hgeo.dispose();
    super.dispose();
  }
}

// ───────────────────── 印表機頭 ─────────────────────
/** 頭是一台雷射印表機。遠距離扇形噴紙（5 張），近身「卡紙」噴碳粉（一團黑霧），貼身就揮手 */
export class Printer extends Enemy {
  private volleyCd = 1.5;
  private jamCd = 2;
  private mode: 'volley' | 'jam' | 'melee' = 'melee';
  private feedT = 0;

  constructor(def: Spawn) {
    super({ ...def, dir: def.dir ?? 1, outfit: CHAR.printer, leash: false });
    this.maxHp = 70;
    this.hp = 70;
    this.speed = 1.9;
    this.attackDamage = 12;
    this.canGait = false;
    this.types = false;
    this.standIdle = true;
    this.deathCause = '被印表機頭「影印」成一張紙';
  }

  override wakeUp(): void {
    if (this.state !== 'seated' || this.def.aggro <= 0) return;
    this.state = 'rising';
    this.timer = 0.7;
    this.glowEyes = true;
    sfx.at(this.x, this.z, () => sfx.printerWake());
  }

  override update(dt: number, host: EnemyHost): void {
    if (!this.alive) return;
    this.anim += dt;
    this.flash = Math.max(0, this.flash - dt);
    const p = host.playerPos;
    const lv = host.level;
    const dist = this.distTo(p);
    const los = Math.abs((p.y ?? 0) - this.y) < 2 && lv.lineOfSight(this.x, this.z, p.x, p.z);
    if (this.state !== 'seated') {
      this.volleyCd -= dt;
      this.jamCd -= dt;
    }
    switch (this.state) {
      case 'seated':
        if (host.hostile && this.def.aggro > 0 && dist < this.def.aggro && los) this.wakeUp();
        return;
      case 'rising':
        this.timer -= dt;
        this.turnToward(p.x, p.z);
        if (this.timer <= 0) this.state = 'chase';
        return;
      case 'stunned':
      case 'recover':
        this.timer -= dt;
        if (this.timer <= 0) this.state = 'chase';
        return;
      case 'windup': {
        this.turnToward(p.x, p.z);
        this.timer -= dt;
        if (this.mode === 'volley') {
          this.feedT -= dt;
          if (this.feedT <= 0) {
            this.feedT = 0.12;
            sfx.at(this.x, this.z, () => sfx.printerFeed(1 - Math.min(1, dist / 14)));
          }
        }
        if (this.timer > 0) return;
        if (this.mode === 'volley') {
          const base = Math.atan2(p.x - this.x, p.z - this.z);
          for (let k = -2; k <= 2; k++) host.shootDir?.(this.x, this.y + 1.45, this.z, base + k * 0.16, 6, 8.5, this.deathCause, 'paper');
          sfx.at(this.x, this.z, () => sfx.paperBurst(1 - Math.min(1, dist / 16)));
          this.volleyCd = 3.2 + Math.random();
        } else if (this.mode === 'jam') {
          sfx.at(this.x, this.z, () => sfx.tonerPuff());
          if (dist < 3.2) {
            host.blindPlayer?.(p.x, p.z);
            host.damagePlayer(5, this);
          }
          this.jamCd = 9;
        } else if (dist < ENEMY.attackRange + 0.45) host.damagePlayer(this.attackDamage, this);
        this.state = 'recover';
        this.timer = this.mode === 'volley' ? 0.5 : 0.8;
        return;
      }
      default: {
        if (dist < 2.6 && this.jamCd <= 0 && los) {
          this.mode = 'jam';
          this.state = 'windup';
          this.timer = 0.5;
          sfx.at(this.x, this.z, () => sfx.printerJam());
          return;
        }
        if (dist < ENEMY.attackRange) {
          this.mode = 'melee';
          this.state = 'windup';
          this.timer = 0.55;
          return;
        }
        if (los && dist > 3 && dist < 11 && this.volleyCd <= 0) {
          this.mode = 'volley';
          this.state = 'windup';
          this.timer = 0.7;
          this.feedT = 0;
          return;
        }
        this.stepToward(dt, this.speed, lv, host.playerField, p);
      }
    }
  }
}

// ───────────────────── 接線生 ─────────────────────
/** 背對著你、對著牆小聲講電話。看到你就轉頭：保持距離繞著你走，吸一口氣之後尖叫
 *  （看得到她的話：扣血、變慢、畫面撕裂；附近坐著的人全部醒來；人資長聽得到）。叫完、被打痛就消失，出現在你背後 */
export class Operator extends Enemy {
  private screamCd = 1.5;
  private hurtAcc = 0;
  blinkT = 0;
  private strafe = 1;
  private strafeT = 0;
  private whisperT = 1;

  constructor(def: Spawn) {
    super({ ...def, dir: def.dir ?? -1, outfit: CHAR.operator, leash: false });
    this.maxHp = 50;
    this.hp = 50;
    this.speed = 2.7;
    this.attackDamage = 10;
    this.canGait = false;
    this.types = false;
    this.standIdle = true;
    this.deathCause = '被接線生的尖叫「轉接」走了';
  }

  override wakeUp(): void {
    if (this.state !== 'seated' || this.def.aggro <= 0) return;
    this.state = 'rising';
    this.timer = 0.6;
    this.glowEyes = true;
    this.jerkT = 0.1;
    sfx.at(this.x, this.z, () => sfx.boneCrack(1));
  }

  override damage(n: number, from: { x: number; z: number }): boolean {
    if (this.blinkT > 0) return false;
    const dead = super.damage(n, from);
    if (!dead && this.alive && this.state !== 'stunned') {
      if (this.state === 'seated' || this.state === 'rising') this.state = 'chase';
      this.hurtAcc += n;
      if (this.hurtAcc >= 18) {
        this.hurtAcc = 0;
        this.blink();
      }
    }
    return dead;
  }

  /** 消失（雜訊一閃） */
  private blink(): void {
    this.blinkT = 0.9 + Math.random() * 0.6;
    this.mesh.visible = false;
    this.hittable = false;
    if (this.state === 'windup') this.state = 'chase';
    sfx.glitch();
  }

  /** 重新出現：玩家看不到的地方，離 5.5–10 公尺 */
  private reappear(host: EnemyHost): void {
    const lv = host.level;
    const p = host.playerPos;
    const f = host.playerField;
    for (let tries = 0; tries < 48; tries++) {
      const a = Math.random() * Math.PI * 2;
      const r = 5.5 + Math.random() * 4.5;
      const cx = Math.floor(p.x + Math.sin(a) * r);
      const cz = Math.floor(p.z + Math.cos(a) * r);
      if (!lv.inside(cx, cz) || lv.isBlockedCell(cx, cz) || lv.isDoorCell(cx, cz)) continue;
      if (f[lv.idx(cx, cz)] < 0) continue;
      if (host.onScreen?.(cx + 0.5, 1.2, cz + 0.5)) continue;
      this.x = cx + 0.5;
      this.z = cz + 0.5;
      this.y = 0;
      break;
    }
    this.mesh.visible = true;
    this.hittable = true;
    this.state = 'chase';
    this.screamCd = Math.max(this.screamCd, 1.2);
    sfx.glitch();
  }

  override update(dt: number, host: EnemyHost): void {
    if (!this.alive) return;
    this.anim += dt;
    this.flash = Math.max(0, this.flash - dt);
    this.jerkT = Math.max(0, this.jerkT - dt);
    const p = host.playerPos;
    const lv = host.level;
    if (this.blinkT > 0) {
      this.blinkT -= dt;
      if (this.blinkT <= 0) this.reappear(host);
      return;
    }
    const dist = this.distTo(p);
    const los = Math.abs((p.y ?? 0) - this.y) < 2 && lv.lineOfSight(this.x, this.z, p.x, p.z);
    switch (this.state) {
      case 'seated':
        this.whisperT -= dt;
        if (this.whisperT <= 0 && dist < 9) {
          this.whisperT = 1.6 + Math.random() * 1.5;
          sfx.at(this.x, this.z, () => sfx.whisper(1 - dist / 9));
        }
        if (host.hostile && this.def.aggro > 0 && dist < this.def.aggro && los) this.wakeUp();
        return;
      case 'rising':
        this.timer -= dt;
        this.turnToward(p.x, p.z);
        if (this.timer <= 0) this.state = 'chase';
        return;
      case 'stunned':
      case 'recover':
        this.timer -= dt;
        if (this.timer <= 0) this.state = 'chase';
        return;
      case 'windup':
        this.turnToward(p.x, p.z);
        this.timer -= dt;
        if (this.timer > 0) return;
        host.scream?.(this);
        this.screamCd = 6 + Math.random() * 2;
        this.blink();
        return;
      default: {
        this.screamCd -= dt;
        if (los && dist < 10 && this.screamCd <= 0) {
          this.state = 'windup';
          this.timer = 0.9;
          sfx.at(this.x, this.z, () => sfx.screamInhale());
          return;
        }
        if (dist < ENEMY.attackRange) {
          // 貼太近：抓一下就消失
          host.damagePlayer(this.attackDamage, this);
          this.blink();
          return;
        }
        if (!los || dist > 9) {
          this.stepToward(dt, this.speed, lv, host.playerField, p);
          return;
        }
        this.turnToward(p.x, p.z);
        const dx = (this.x - p.x) / (dist || 1);
        const dz = (this.z - p.z) / (dist || 1);
        let mx: number;
        let mz: number;
        if (dist < 5) {
          mx = dx;
          mz = dz;
        } else {
          this.strafeT -= dt;
          if (this.strafeT <= 0) {
            this.strafeT = 1 + Math.random() * 1.5;
            this.strafe = -this.strafe;
          }
          mx = -dz * this.strafe * 0.6;
          mz = dx * this.strafe * 0.6;
        }
        moveEnemy(this, lv, mx * this.speed * dt, mz * this.speed * dt);
      }
    }
  }
}

// ───────────────────── 辦公椅蜘蛛 ─────────────────────
/** 平常就是一張普通的辦公椅。靠近就醒：椅背擠出一張臉、輪子變成手。成群繞著你轉，找機會撲上來咬一口再退開 */
export class ChairSpider extends Horror {
  private lungeT = 0;
  private lungeCd = 1.2;
  private ldx = 0;
  private ldz = 0;
  private bit = false;
  private orbit: 1 | -1;
  private orbitT = 1;
  private retreatT = 0;
  private soundT = 0;

  constructor(def: Spawn) {
    super({ ...def, dir: def.dir ?? 1, outfit: 0, leash: false }, chairFrames());
    this.maxHp = 22;
    this.hp = 22;
    this.speed = 4.2;
    this.attackDamage = 7;
    this.radius = 0.42;
    // 命中判定用真正的高度（不是「坐著的人」的 1.25 公尺）
    this.standIdle = true;
    this.deathCause = '被辦公椅「請坐」了';
    this.orbit = hashId(def.id) % 2 ? 1 : -1;
  }

  override wakeUp(): void {
    if (this.state !== 'seated') return;
    this.state = 'rising';
    this.timer = 0.45;
    this.glowEyes = true;
    sfx.at(this.x, this.z, () => sfx.chairWake());
  }

  override damage(n: number, _from: { x: number; z: number }): boolean {
    const dead = this.simpleDamage(n);
    if (!dead) {
      if (this.state === 'seated') this.wakeUp();
      else if (this.lungeT <= 0) this.retreatT = 0.35;
    }
    return dead;
  }

  /** 被重擊：撲到一半被打斷，退開 */
  override stagger(): void {
    if (!this.alive || this.state === 'seated') return;
    this.lungeT = 0;
    this.attackPose = false;
    this.retreatT = 0.6;
    this.lungeCd = Math.max(this.lungeCd, 1.2);
    if (this.state === 'windup') this.state = 'chase';
  }

  override update(dt: number, host: EnemyHost): void {
    if (!this.alive) return;
    this.anim += dt;
    this.flash = Math.max(0, this.flash - dt);
    const p = host.playerPos;
    const lv = host.level;
    const dist = this.distTo(p);
    const los = lv.lineOfSight(this.x, this.z, p.x, p.z);
    if (this.state === 'seated') {
      if (host.hostile && this.def.aggro > 0 && dist < this.def.aggro && los) this.wakeUp();
      return;
    }
    if (this.state === 'rising') {
      this.timer -= dt;
      this.frame = Math.floor(this.anim * 20) % 2;
      this.turnToward(p.x, p.z);
      if (this.timer <= 0) this.state = 'chase';
      return;
    }
    if (this.state === 'windup') {
      this.turnToward(p.x, p.z);
      this.timer -= dt;
      if (this.timer <= 0) {
        const d = Math.hypot(p.x - this.x, p.z - this.z) || 1;
        this.ldx = (p.x - this.x) / d;
        this.ldz = (p.z - this.z) / d;
        this.lungeT = 0.34;
        this.bit = false;
        this.state = 'chase';
        this.attackPose = true;
        sfx.at(this.x, this.z, () => sfx.chairLunge());
      }
      return;
    }
    this.frame = Math.floor(this.anim * 12) % 2;
    this.soundT -= dt;
    if (this.soundT <= 0 && dist < 10) {
      this.soundT = 0.2 + Math.random() * 0.15;
      sfx.at(this.x, this.z, () => sfx.skitter((1 - dist / 10) * 0.8));
      if (Math.random() < 0.15) sfx.at(this.x, this.z, () => sfx.chairCreak(1 - dist / 10));
    }
    if (this.lungeT > 0) {
      this.lungeT -= dt;
      moveEnemy(this, lv, this.ldx * 9 * dt, this.ldz * 9 * dt);
      if (!this.bit && this.distTo(p) < 0.85) {
        this.bit = true;
        host.damagePlayer(this.attackDamage, this);
      }
      if (this.lungeT <= 0) {
        this.attackPose = false;
        this.retreatT = 0.5;
        this.lungeCd = 1.3 + Math.random() * 1.1;
      }
      return;
    }
    this.lungeCd -= dt;
    if (dist > 4.5 || !los) {
      this.stepToward(dt, this.speed, lv, host.playerField, p);
      return;
    }
    const dx = (this.x - p.x) / (dist || 1);
    const dz = (this.z - p.z) / (dist || 1);
    this.turnToward(p.x, p.z);
    if (this.retreatT > 0) {
      this.retreatT -= dt;
      moveEnemy(this, lv, dx * this.speed * 0.8 * dt, dz * this.speed * 0.8 * dt);
      return;
    }
    // 繞著你轉（太遠往內、太近往外）
    this.orbitT -= dt;
    if (this.orbitT <= 0) {
      this.orbitT = 0.7 + Math.random() * 1.3;
      if (Math.random() < 0.4) this.orbit = this.orbit === 1 ? -1 : 1;
    }
    const radial = Math.max(-1, Math.min(1, (dist - 2.4) * 0.9));
    const mx = -dz * this.orbit - dx * radial;
    const mz = dx * this.orbit - dz * radial;
    const ml = Math.hypot(mx, mz) || 1;
    moveEnemy(this, lv, (mx / ml) * this.speed * dt, (mz / ml) * this.speed * dt);
    if (this.lungeCd <= 0 && dist < 3.4) {
      this.state = 'windup';
      this.timer = 0.3;
      sfx.at(this.x, this.z, () => sfx.chairCreak(1));
    }
  }
}

// ───────────────────── 今日之星（立牌） ─────────────────────
/** 人資部做的真人大小紙板立牌。你看著它，它就只是一張立牌；你一轉頭，它就換個姿勢、很快地靠過來。
 *  貼到你身邊、你又沒在看它：抱上來（重擊）。不會當機、不會被擊退 */
export class Mannequin extends Horror {
  private pose: number;
  private seen = true;
  private hitCd = 0;
  private scrapeT = 0;

  constructor(def: Spawn) {
    super({ ...def, dir: def.dir ?? 1, outfit: 0, leash: false }, mannequinFrames());
    this.maxHp = 80;
    this.hp = 80;
    this.speed = 5.4;
    this.attackDamage = 22;
    this.radius = 0.32;
    this.standIdle = true;
    this.deathCause = '被「今日之星」抱住，再也沒有放開';
    this.pose = hashId(def.id) % 3;
    this.frame = this.pose;
  }

  override damage(n: number, _from: { x: number; z: number }): boolean {
    const dead = this.simpleDamage(n);
    if (!dead && this.state === 'seated') this.state = 'chase';
    return dead;
  }

  /** 紙板立牌不會踉蹌 */
  override stagger(): void {}

  /** 玩家的畫面裡有沒有它（頭、身體、腳任何一點） */
  private seenBy(host: EnemyHost): boolean {
    if (host.onScreen) return host.onScreen(this.x, this.y + 1.55, this.z) || host.onScreen(this.x, this.y + 0.9, this.z) || host.onScreen(this.x, this.y + 0.2, this.z);
    return !!host.playerSees?.(this.x, this.z);
  }

  override update(dt: number, host: EnemyHost): void {
    if (!this.alive) return;
    this.flash = Math.max(0, this.flash - dt);
    this.hitCd = Math.max(0, this.hitCd - dt);
    const p = host.playerPos;
    const lv = host.level;
    const dist = this.distTo(p);
    const seen = this.seenBy(host);
    if (this.state === 'seated') {
      // 第一次被看到（夠近）之後才開始
      if (host.hostile && this.def.aggro > 0 && dist < this.def.aggro && seen) this.state = 'chase';
      return;
    }
    if (seen || host.playerHidden?.()) {
      this.seen = true;
      return;
    }
    if (this.seen) {
      // 你一轉頭：換一個姿勢
      this.seen = false;
      this.pose = (this.pose + 1 + Math.floor(Math.random() * 2)) % 3;
      this.frame = this.pose;
    }
    this.turnToward(p.x, p.z);
    if (dist < 1.05) {
      this.frame = 3;
      if (this.hitCd <= 0) {
        this.hitCd = 1.4;
        host.damagePlayer(this.attackDamage, this);
        sfx.at(this.x, this.z, () => sfx.mannequinHit());
        jolt(1);
      }
      return;
    }
    this.stepToward(dt, this.speed, lv, host.playerField, p);
    this.scrapeT -= dt;
    if (this.scrapeT <= 0 && dist < 14) {
      this.scrapeT = 0.22 + Math.random() * 0.12;
      sfx.at(this.x, this.z, () => sfx.scrape(1 - dist / 14));
    }
  }
}

// ───────────────────── 天花板上的爬行者 ─────────────────────
/** 肚子朝下趴在天花板上，跟著你爬；爬到你頭上就尖叫、掉下來壓住你（定身＋重擊），之後在地上倒爬追你。
 *  在天花板上被打到也會掉下來 */
export class CeilingCrawler extends Horror {
  onCeiling = true;
  private falling = false;
  private vy = 0;
  /** 往下撲的目標（尖叫那一刻你站的位置）；被打下來的沒有目標 */
  private aimX = NaN;
  private aimZ = NaN;
  private soundT = 0;
  private readonly outfitN: number;

  constructor(def: Spawn & { outfit?: number }) {
    const o = def.outfit ?? 1;
    super({ id: def.id, seatX: def.seatX, seatZ: def.seatZ, aggro: def.aggro, dir: def.dir ?? 1, outfit: o, leash: false }, ceilingFrames(o));
    this.outfitN = o;
    this.maxHp = 45;
    this.hp = 45;
    this.speed = 3.3;
    this.attackDamage = 11;
    this.radius = 0.45;
    this.tilt = true;
    this.floating = true;
    this.standIdle = true;
    this.deathCause = '被天花板上的東西壓住，拖進了天花板';
    this.y = 3 - this.hf.h * PXM;
  }

  /** 這一格的天花板（樓中樓底下就是樓板的底面） */
  private ceilTop(lv: Level): number {
    const cx = Math.floor(this.x);
    const cz = Math.floor(this.z);
    if (!lv.inside(cx, cz)) return 3;
    const i = lv.idx(cx, cz);
    const dk = lv.deck[i];
    return dk > 0 ? Math.min(lv.ceil[i], dk - DECK_T) : lv.ceil[i];
  }

  override wakeUp(): void {
    if (this.state === 'seated' && this.def.aggro > 0) {
      this.state = 'chase';
      this.glowEyes = true;
    }
  }

  override damage(n: number, from: { x: number; z: number }): boolean {
    const wasUp = this.onCeiling && !this.falling;
    const dead = super.damage(n, from);
    if (!dead && this.alive && wasUp) this.startFall();
    return dead;
  }

  override kill(): void {
    this.falling = false;
    this.onCeiling = false;
    this.floating = false;
    this.y = 0;
    super.kill();
  }

  private startFall(aimX = NaN, aimZ = NaN): void {
    this.aimX = aimX;
    this.aimZ = aimZ;
    this.onCeiling = false;
    this.falling = true;
    this.vy = 0;
    this.tilt = false;
    this.glowEyes = true;
    const g = getGaitFrames(this.outfitN, 'crawl');
    this.applyFrames(g);
    this.radius = 0.5;
  }

  private land(host: EnemyHost): void {
    this.floating = false;
    const p = host.playerPos;
    const d = Math.hypot(p.x - this.x, p.z - this.z);
    sfx.at(this.x, this.z, () => sfx.bodyDrop(1 - Math.min(1, d / 14)));
    if (this.state === 'stunned') return;
    if (d < 1.1 && Math.abs((p.y ?? 0) - this.y) < 1) {
      host.damagePlayer(14, this);
      host.rootPlayer?.(1.0);
      jolt(1);
    }
    this.state = 'recover';
    this.timer = 0.55;
    this.attackPose = false;
  }

  override update(dt: number, host: EnemyHost): void {
    if (!this.alive) return;
    this.anim += dt;
    this.flash = Math.max(0, this.flash - dt);
    const p = host.playerPos;
    const lv = host.level;
    if (this.falling) {
      this.vy -= 18 * dt;
      this.y += this.vy * dt;
      if (!Number.isNaN(this.aimX)) {
        const ax = this.aimX - this.x;
        const az = this.aimZ - this.z;
        const al = Math.hypot(ax, az);
        if (al > 0.05) {
          const step = Math.min(al, 4.5 * dt);
          const pos = { x: this.x, z: this.z };
          lv.move(pos, (ax / al) * step, (az / al) * step, 0.3);
          this.x = pos.x;
          this.z = pos.z;
        }
      }
      const floor = lv.hasDecks ? lv.enemyGround(this.x, this.z, 0) : 0;
      if (this.y <= floor) {
        this.y = floor;
        this.falling = false;
        this.land(host);
      }
      return;
    }
    if (this.onCeiling) {
      const target = this.ceilTop(lv) - this.hf.h * PXM;
      this.y += (target - this.y) * Math.min(1, dt * 6);
      const d2 = Math.hypot(p.x - this.x, p.z - this.z);
      const py = p.y ?? 0;
      const los = lv.lineOfSight(this.x, this.z, p.x, p.z);
      if (this.state === 'seated') {
        // 一動也不動地貼在天花板上，偶爾抽一下
        this.frame = Math.floor(this.anim * 0.7) % 2;
        if (host.hostile && this.def.aggro > 0 && d2 < this.def.aggro && los && py < 1.5) {
          this.state = 'chase';
          this.glowEyes = true;
          sfx.at(this.x, this.z, () => sfx.skitter(1));
        }
        return;
      }
      if (this.state === 'windup') {
        this.timer -= dt;
        if (this.timer <= 0) this.startFall(this.aimX, this.aimZ);
        return;
      }
      if (this.state !== 'chase') this.state = 'chase';
      if (d2 < 1.5 && los && py < 1.2) {
        // 尖叫：鎖定你現在站的位置（0.3 秒內走開就躲得掉）
        this.state = 'windup';
        this.timer = 0.3;
        this.attackPose = true;
        this.aimX = p.x;
        this.aimZ = p.z;
        sfx.at(this.x, this.z, () => sfx.ceilingShriek());
        return;
      }
      this.frame = Math.floor(this.anim * 9) % 2;
      // 尋路用地面那一層
      const y0 = this.y;
      this.y = 0;
      this.stepToward(dt, this.speed, lv, host.playerField, { x: p.x, z: p.z, y: 0 });
      this.y = y0;
      this.soundT -= dt;
      if (this.soundT <= 0 && d2 < 10) {
        this.soundT = 0.16 + Math.random() * 0.12;
        sfx.at(this.x, this.z, () => sfx.skitter(1 - d2 / 10));
      }
      return;
    }
    // 掉到地上之後：倒爬追擊
    const dist = this.distTo(p);
    switch (this.state) {
      case 'recover':
      case 'stunned':
      case 'rising':
        this.timer -= dt;
        if (this.timer <= 0) {
          this.state = 'chase';
          this.attackPose = false;
        }
        return;
      case 'windup':
        this.turnToward(p.x, p.z);
        this.timer -= dt;
        if (this.timer <= 0) {
          if (dist < ENEMY.attackRange + 0.45) host.damagePlayer(this.attackDamage, this);
          this.state = 'recover';
          this.timer = 0.8;
          this.attackPose = false;
        }
        return;
      default:
        if (dist < ENEMY.attackRange) {
          this.state = 'windup';
          this.timer = 0.4;
          this.attackPose = true;
          return;
        }
        this.frame = Math.floor(this.anim * 11) % 2;
        this.stepToward(dt, this.speed * 1.25, lv, host.playerField, p);
        this.soundT -= dt;
        if (this.soundT <= 0 && dist < 9) {
          this.soundT = 0.18 + Math.random() * 0.15;
          sfx.at(this.x, this.z, () => sfx.skitter(1 - dist / 9));
        }
    }
  }
}
