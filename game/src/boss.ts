// 頭目共用：血條、階段、不會當機（不能處決）。陳組長＝衝撞型頭目（關卡文件 §5）
import * as THREE from 'three';
import { Enemy, type EnemyHost } from './enemy';
import { CHAR } from './sprites';
import { sfx } from './audio';

export type BossEvent = 'telegraph' | 'charge' | 'daze' | 'wallhit' | 'phase2' | 'phase3' | 'call' | 'hitPlayer';

export abstract class Boss extends Enemy {
  abstract readonly title: string;
  phase = 1;
  /** 頭目用的特效（地上的紅線等），由樓層加進場景 */
  readonly fx = new THREE.Group();
  onEvent: ((ev: BossEvent) => void) | null = null;
  /** 開打了沒（還沒開打時站著不動） */
  active = false;
  protected dazedMul = 1;

  constructor(id: string, x: number, z: number, outfit: number, hp: number, size: number) {
    super({ id, seatX: x, seatZ: z, dir: 1, outfit, aggro: 0, leash: false }, size);
    this.isBoss = true;
    this.maxHp = hp;
    this.hp = hp;
    this.types = false;
    this.hostile = false;
    this.glowEyes = true;
    this.radius = 0.5;
    this.height = 1.65 * size;
    this.state = 'chase';
  }

  get frac(): number {
    return Math.max(0, this.hp / this.maxHp);
  }

  protected emit(ev: BossEvent): void {
    this.onEvent?.(ev);
  }

  override damage(n: number, _from: { x: number; z: number }): boolean {
    if (!this.alive || !this.active) return false;
    this.flash = 0.12;
    this.hp -= n * this.dazedMul;
    const f = this.frac;
    if (this.phase === 1 && f <= 0.66) {
      this.phase = 2;
      this.emit('phase2');
    }
    if (this.phase === 2 && f <= 0.33) {
      this.phase = 3;
      this.emit('phase3');
    }
    if (this.hp <= 0) {
      this.kill();
      return true;
    }
    return false;
  }

  override kill(): void {
    super.kill();
    this.fx.visible = false;
  }
}

type ChenMode = 'walk' | 'swing' | 'telegraph' | 'charge' | 'dazed' | 'recover';

/** 陳組長：坐著辦公椅衝撞。撞到桌子或柱子會暈（受到傷害 ×1.5） */
export class ChenBoss extends Boss {
  readonly title = '陳組長';
  mode: ChenMode = 'walk';
  private t = 0;
  private chargeCd = 3;
  private dirX = 0;
  private dirZ = 1;
  private travelled = 0;
  private chargesLeft = 0;
  private hitThisCharge = false;
  private callT = 20;
  private line: THREE.Mesh;
  private lineMat: THREE.MeshBasicMaterial;
  /** 第一次衝撞（給教學用） */
  firstCharge = true;

  constructor(x: number, z: number) {
    super('l1_boss', x, z, CHAR.chen, 400, 1.3);
    this.speed = 1.5;
    this.attackDamage = 15;
    this.deathCause = '被陳組長「再討論一下」';
    this.lineMat = new THREE.MeshBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: 0.6, depthWrite: false, fog: false });
    this.line = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.lineMat);
    this.line.rotation.x = -Math.PI / 2;
    this.line.visible = false;
    this.fx.add(this.line);
  }

  override update(dt: number, host: EnemyHost): void {
    if (!this.alive) return;
    this.anim += dt;
    this.flash = Math.max(0, this.flash - dt);
    if (!this.active) {
      this.turnToward(host.playerPos.x, host.playerPos.z);
      return;
    }
    const p = host.playerPos;
    const dist = this.distTo(p);
    // 第 2 階段起：每 20 秒叫人開會
    if (this.phase >= 2) {
      this.callT -= dt;
      if (this.callT <= 0) {
        this.callT = 20;
        this.emit('call');
      }
    }
    this.t -= dt;
    switch (this.mode) {
      case 'walk': {
        this.state = 'chase';
        this.chargeCd -= dt;
        if (dist < 1.5) {
          this.mode = 'swing';
          this.state = 'windup';
          this.t = 0.6;
          break;
        }
        if (this.chargeCd <= 0 && dist > 2.5 && host.level.lineOfSight(this.x, this.z, p.x, p.z)) {
          this.chargesLeft = this.phase === 3 ? 3 : 1;
          this.startTelegraph(host);
          break;
        }
        this.stepToward(dt, this.speed, host.level, host.playerField, p);
        break;
      }
      case 'swing':
        this.turnToward(p.x, p.z);
        if (this.t <= 0) {
          if (dist < 2) host.damagePlayer(this.attackDamage, this);
          this.mode = 'recover';
          this.state = 'recover';
          this.t = 0.8;
        }
        break;
      case 'telegraph': {
        // 鎖定方向前一直跟著玩家轉；最後 0.25 秒鎖住
        if (this.t > 0.25) this.aimAt(p.x, p.z);
        this.drawLine(host);
        this.lineMat.opacity = 0.35 + 0.35 * Math.abs(Math.sin(this.anim * 14));
        if (this.t <= 0) {
          this.mode = 'charge';
          this.state = 'chase';
          this.travelled = 0;
          this.hitThisCharge = false;
          this.line.visible = false;
          sfx.dodge();
          this.emit('charge');
        }
        break;
      }
      case 'charge': {
        const sp = 11;
        const step = sp * dt;
        const pos = { x: this.x, z: this.z };
        host.level.move(pos, this.dirX * step, this.dirZ * step, 0.45);
        const moved = Math.hypot(pos.x - this.x, pos.z - this.z);
        this.x = pos.x;
        this.z = pos.z;
        this.travelled += moved;
        if (!this.hitThisCharge && this.distTo(p) < 0.95) {
          this.hitThisCharge = true;
          host.damagePlayer(25, this);
          this.emit('hitPlayer');
        }
        if (moved < step * 0.5 || this.travelled > 16) {
          // 撞到東西：看前方是桌子／柱子還是牆
          const cx = Math.floor(this.x + this.dirX * 0.7);
          const cz = Math.floor(this.z + this.dirZ * 0.7);
          const c = host.level.inside(cx, cz) ? host.level.cells[host.level.idx(cx, cz)] : 1;
          const furniture = c === 2 || this.isPillar(host, cx, cz);
          this.chargesLeft--;
          if (furniture || (this.phase === 3 && this.chargesLeft <= 0)) {
            this.mode = 'dazed';
            this.state = 'stunned';
            this.t = this.phase === 3 && this.chargesLeft <= 0 ? 3 : 2.5;
            this.dazedMul = 1.5;
            sfx.hit();
            sfx.glitch();
            this.emit('daze');
          } else if (this.chargesLeft > 0) {
            this.startTelegraph(host, 0.5);
          } else {
            this.mode = 'recover';
            this.state = 'recover';
            this.t = 1;
            if (moved < step * 0.5) {
              sfx.hit();
              this.emit('wallhit');
            }
          }
        }
        break;
      }
      case 'dazed':
        if (this.t <= 0) {
          this.dazedMul = 1;
          if (this.chargesLeft > 0) this.startTelegraph(host, 0.5);
          else {
            this.mode = 'walk';
            this.chargeCd = this.nextCd();
          }
        }
        break;
      case 'recover':
        if (this.t <= 0) {
          this.mode = 'walk';
          this.chargeCd = this.nextCd();
        }
        break;
    }
  }

  private nextCd(): number {
    return this.phase === 1 ? 3.5 : this.phase === 2 ? 3 : 2.5;
  }

  private isPillar(host: EnemyHost, cx: number, cz: number): boolean {
    // 柱子是房間中間的單格牆
    if (!host.level.inside(cx, cz) || host.level.cells[host.level.idx(cx, cz)] !== 1) return false;
    let open = 0;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (host.level.inside(nx, nz) && host.level.cells[host.level.idx(nx, nz)] !== 1) open++;
    }
    return open >= 3;
  }

  private startTelegraph(host: EnemyHost, time?: number): void {
    this.mode = 'telegraph';
    this.state = 'windup';
    this.t = time ?? (this.phase === 1 ? 1.1 : 0.85);
    this.aimAt(host.playerPos.x, host.playerPos.z);
    this.line.visible = true;
    sfx.beep();
    this.emit('telegraph');
    this.firstCharge = false;
  }

  private aimAt(x: number, z: number): void {
    const dx = x - this.x;
    const dz = z - this.z;
    const l = Math.hypot(dx, dz) || 1;
    this.dirX = dx / l;
    this.dirZ = dz / l;
    this.faceX = this.dirX;
    this.faceZ = this.dirZ;
  }

  private drawLine(host: EnemyHost): void {
    const len = Math.max(1, host.level.rayDistance(this.x, 0.5, this.z, this.dirX, 0, this.dirZ, 16));
    this.line.scale.set(0.9, len, 1);
    this.line.position.set(this.x + (this.dirX * len) / 2, 0.04, this.z + (this.dirZ * len) / 2);
    this.line.rotation.set(-Math.PI / 2, 0, Math.atan2(this.dirX, this.dirZ) + Math.PI);
  }

  override kill(): void {
    super.kill();
    this.line.visible = false;
  }
}
