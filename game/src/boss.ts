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
    this.canGait = false;
    this.maxHp = hp;
    this.hp = hp;
    this.types = false;
    this.hostile = false;
    this.glowEyes = true;
    this.radius = 0.5;
    this.height = 1.65 * size;
    this.state = 'chase';
    this.introHidden = true;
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

type LinMode = 'move' | 'warm' | 'sweep' | 'throw';

/** 林經理：投影機頭。投影光束掃射整個會議室，只有會議桌擋得住；中間丟投影片 */
export class LinBoss extends Boss {
  readonly title = '林經理';
  mode: LinMode = 'move';
  private t = 2;
  private targetX: number;
  private a0 = -1.1;
  private a1 = 1.1;
  private angle = 0;
  private beamTick = 0;
  private callT = 25;
  private beams: THREE.Mesh[] = [];
  private beamMat = new THREE.MeshBasicMaterial({ color: 0xfff3c0, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  /** 在哪條線上左右移動（講台） */
  constructor(x: number, z: number, private xMin: number, private xMax: number, private facing: 1 | -1 = 1) {
    super('l2_boss', x, z, CHAR.lin, 600, 1.25);
    this.targetX = x;
    this.speed = 2;
    this.deathCause = '被林經理的簡報「照」到下班';
    for (let i = 0; i < 2; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 1), this.beamMat);
      b.visible = false;
      this.fx.add(b);
      this.beams.push(b);
    }
  }

  override update(dt: number, host: EnemyHost): void {
    if (!this.alive) return;
    this.anim += dt;
    this.flash = Math.max(0, this.flash - dt);
    const p = host.playerPos;
    if (!this.active) {
      this.turnToward(p.x, p.z);
      return;
    }
    if (this.phase >= 2) {
      this.callT -= dt;
      if (this.callT <= 0) {
        this.callT = 25;
        this.emit('call');
      }
    }
    this.t -= dt;
    const base = this.facing === 1 ? 0 : Math.PI;
    switch (this.mode) {
      case 'move': {
        this.state = 'chase';
        const dx = this.targetX - this.x;
        if (Math.abs(dx) > 0.2) {
          const pos = { x: this.x, z: this.z };
          host.level.move(pos, Math.sign(dx) * this.speed * dt, 0, 0.45);
          this.x = pos.x;
          this.faceX = Math.sign(dx);
          this.faceZ = 0;
        } else this.turnToward(p.x, p.z);
        if (this.t <= 0) {
          this.mode = 'warm';
          this.state = 'windup';
          this.t = this.phase === 1 ? 1 : 0.75;
          // 從玩家的另一側開始掃
          const pa = Math.atan2(p.x - this.x, p.z - this.z) - base;
          const dir = pa > 0 ? -1 : 1;
          this.a0 = base + dir * 1.15;
          this.a1 = base - dir * 1.15;
          this.angle = this.a0;
          sfx.beep();
          this.emit('telegraph');
        }
        break;
      }
      case 'warm':
        this.faceTo(this.a0);
        this.beamMat.opacity = 0.15 + 0.1 * Math.sin(this.anim * 30);
        this.drawBeams(host, this.a0);
        if (this.t <= 0) {
          this.mode = 'sweep';
          this.t = this.phase === 1 ? 2.6 : 1.9;
          this.beamMat.opacity = 0.75;
          sfx.glitch();
        }
        break;
      case 'sweep': {
        const total = this.phase === 1 ? 2.6 : 1.9;
        const k = 1 - Math.max(0, this.t) / total;
        this.angle = this.a0 + (this.a1 - this.a0) * k;
        this.faceTo(this.angle);
        const hit = this.drawBeams(host, this.angle);
        this.beamTick -= dt;
        if (hit && this.beamTick <= 0) {
          this.beamTick = 0.2;
          host.damagePlayer(7, this);
        }
        if (this.t <= 0) {
          this.beams.forEach((b) => (b.visible = false));
          this.mode = 'throw';
          this.state = 'windup';
          this.t = 0.5;
        }
        break;
      }
      case 'throw':
        this.turnToward(p.x, p.z);
        if (this.t <= 0) {
          const n = this.phase === 1 ? 3 : 5;
          const a = Math.atan2(p.x - this.x, p.z - this.z);
          for (let i = 0; i < n; i++) host.shootDir?.(this.x, 1.4, this.z, a + (i - (n - 1) / 2) * 0.22, 9, 8.5, this.deathCause, 'slide');
          sfx.swing();
          this.mode = 'move';
          this.state = 'chase';
          this.t = 1.6 + Math.random();
          this.targetX = this.xMin + Math.random() * (this.xMax - this.xMin);
        }
        break;
    }
  }

  private faceTo(a: number): void {
    this.faceX = Math.sin(a);
    this.faceZ = Math.cos(a);
  }

  /** 畫光束，回傳是否照到玩家 */
  private drawBeams(host: EnemyHost, a: number): boolean {
    const base = this.facing === 1 ? 0 : Math.PI;
    const angles = this.phase >= 3 ? [a, 2 * base - a] : [a];
    let hit = false;
    const p = host.playerPos;
    this.beams.forEach((b, i) => {
      const ang = angles[i];
      if (ang === undefined) {
        b.visible = false;
        return;
      }
      const dx = Math.sin(ang);
      const dz = Math.cos(ang);
      // 光束在 1 公尺高：桌子（傢俱）擋得住
      let len = 0.5;
      for (; len < 22; len += 0.1) {
        const cx = Math.floor(this.x + dx * len);
        const cz = Math.floor(this.z + dz * len);
        if (!host.level.inside(cx, cz) || host.level.cells[host.level.idx(cx, cz)] !== 0) break;
      }
      b.visible = true;
      b.scale.set(1, 1, len);
      b.position.set(this.x + (dx * len) / 2, 1.0, this.z + (dz * len) / 2);
      b.rotation.set(0, Math.atan2(dx, dz), 0);
      // 玩家到光束的距離
      const px = p.x - this.x;
      const pz = p.z - this.z;
      const along = px * dx + pz * dz;
      const perp = Math.abs(px * dz - pz * dx);
      if (along > 0 && along < len && perp < 0.55) hit = true;
    });
    return hit;
  }

  override kill(): void {
    super.kill();
    this.beams.forEach((b) => (b.visible = false));
  }
}

type CeoMode = 'walk' | 'throw' | 'telegraph' | 'dash' | 'recover' | 'swing';

/** 執行長：三階段。本體 → AI 分身（護盾，清掉分身才打得到）→ 人資長加入 */
export class CeoBoss extends Boss {
  readonly title = '執行長';
  mode: CeoMode = 'walk';
  shielded = false;
  private t = 2;
  private throwCd = 2.5;
  private dashCd = 6;
  private dirX = 0;
  private dirZ = 1;
  private travelled = 0;
  private hitThisDash = false;
  private line: THREE.Mesh;
  private shieldMesh: THREE.Mesh;

  constructor(x: number, z: number) {
    super('l5_boss', x, z, CHAR.ceo, 1200, 1.4);
    this.speed = 2;
    this.attackDamage = 20;
    this.deathCause = '被執行長「留任」';
    this.line = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: 0.55, depthWrite: false, fog: false }));
    this.line.visible = false;
    this.fx.add(this.line);
    this.shieldMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1.3, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0x5fd8ff, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
    );
    this.shieldMesh.visible = false;
    this.fx.add(this.shieldMesh);
  }

  override damage(n: number, from: { x: number; z: number }): boolean {
    if (this.shielded) {
      this.flash = 0.05;
      return false;
    }
    // 進入第 2 階段時血量停在 66%
    const before = this.phase;
    const r = super.damage(n, from);
    if (before === 1 && this.phase >= 2) {
      this.hp = Math.max(this.hp, this.maxHp * 0.65);
      this.phase = 2;
      this.shielded = true;
    }
    return r;
  }

  dropShield(): void {
    this.shielded = false;
  }

  override update(dt: number, host: EnemyHost): void {
    if (!this.alive) return;
    this.anim += dt;
    this.flash = Math.max(0, this.flash - dt);
    this.shieldMesh.visible = this.shielded;
    this.shieldMesh.position.set(this.x, 1.2, this.z);
    (this.shieldMesh.material as THREE.MeshBasicMaterial).opacity = 0.2 + 0.08 * Math.sin(this.anim * 5);
    const p = host.playerPos;
    if (!this.active) {
      this.turnToward(p.x, p.z);
      return;
    }
    const dist = this.distTo(p);
    const fast = this.phase === 3 ? 0.75 : 1;
    this.t -= dt;
    switch (this.mode) {
      case 'walk': {
        this.state = 'chase';
        this.throwCd -= dt;
        this.dashCd -= dt;
        if (dist < 1.7) {
          this.mode = 'swing';
          this.state = 'windup';
          this.t = 0.55;
          break;
        }
        const los = host.level.lineOfSight(this.x, this.z, p.x, p.z);
        if (this.throwCd <= 0 && los) {
          this.mode = 'throw';
          this.state = 'windup';
          this.t = 0.45;
          break;
        }
        if (this.dashCd <= 0 && los && dist > 3 && !this.shielded) {
          this.mode = 'telegraph';
          this.state = 'windup';
          this.t = 0.75 * fast;
          this.aim(p.x, p.z);
          this.line.visible = true;
          sfx.beep();
          break;
        }
        if (!this.shielded) this.stepToward(dt, this.speed * (this.phase === 3 ? 1.2 : 1), host.level, host.playerField, p);
        else this.turnToward(p.x, p.z);
        break;
      }
      case 'swing':
        this.turnToward(p.x, p.z);
        if (this.t <= 0) {
          if (dist < 2.1) host.damagePlayer(this.attackDamage, this);
          this.mode = 'recover';
          this.state = 'recover';
          this.t = 0.7;
        }
        break;
      case 'throw':
        this.turnToward(p.x, p.z);
        if (this.t <= 0) {
          const n = this.shielded ? 3 : 5;
          const a = Math.atan2(p.x - this.x, p.z - this.z);
          for (let i = 0; i < n; i++) host.shootDir?.(this.x, 1.5, this.z, a + (i - (n - 1) / 2) * 0.2, 10, 9, this.deathCause, 'contract');
          sfx.paper();
          this.mode = 'walk';
          this.throwCd = (this.shielded ? 3.2 : 2.4) * fast;
        }
        break;
      case 'telegraph':
        if (this.t > 0.2) this.aim(p.x, p.z);
        this.drawLine(host);
        if (this.t <= 0) {
          this.mode = 'dash';
          this.state = 'chase';
          this.travelled = 0;
          this.hitThisDash = false;
          this.line.visible = false;
          sfx.dodge();
        }
        break;
      case 'dash': {
        const step = 12 * dt;
        const pos = { x: this.x, z: this.z };
        host.level.move(pos, this.dirX * step, this.dirZ * step, 0.5);
        const moved = Math.hypot(pos.x - this.x, pos.z - this.z);
        this.x = pos.x;
        this.z = pos.z;
        this.travelled += moved;
        if (!this.hitThisDash && this.distTo(p) < 1.1) {
          this.hitThisDash = true;
          host.damagePlayer(22, this);
          this.emit('hitPlayer');
        }
        if (moved < step * 0.5 || this.travelled > 10) {
          this.mode = 'recover';
          this.state = 'recover';
          this.t = 1.1 * fast;
          this.dashCd = (6 + Math.random() * 2) * fast;
        }
        break;
      }
      case 'recover':
        if (this.t <= 0) this.mode = 'walk';
        break;
    }
  }

  private aim(x: number, z: number): void {
    const dx = x - this.x;
    const dz = z - this.z;
    const l = Math.hypot(dx, dz) || 1;
    this.dirX = dx / l;
    this.dirZ = dz / l;
    this.faceX = this.dirX;
    this.faceZ = this.dirZ;
  }

  private drawLine(host: EnemyHost): void {
    const len = Math.max(1, Math.min(10, host.level.rayDistance(this.x, 0.5, this.z, this.dirX, 0, this.dirZ, 10)));
    this.line.scale.set(1.1, len, 1);
    this.line.position.set(this.x + (this.dirX * len) / 2, 0.04, this.z + (this.dirZ * len) / 2);
    this.line.rotation.set(-Math.PI / 2, 0, Math.atan2(this.dirX, this.dirZ) + Math.PI);
  }

  override kill(): void {
    super.kill();
    this.line.visible = false;
    this.shieldMesh.visible = false;
  }
}

type MatronMode = 'walk' | 'swing' | 'throw' | 'bell' | 'vanish' | 'recover';

/**
 * 宿舍管理員（B1）：揮鑰匙圈、丟鑰匙、搖鈴叫醒床上的人（'call'）；
 * 第 2 階段熄燈後會消失，從玩家背後出現
 */
export class MatronBoss extends Boss {
  readonly title = '宿舍管理員';
  mode: MatronMode = 'walk';
  private t = 2;
  private throwCd = 3;
  private bellCd = 9;
  private vanishCd = 7;

  constructor(x: number, z: number) {
    super('l7_boss', x, z, CHAR.matron, 1000, 1.3);
    this.speed = 1.9;
    this.attackDamage = 18;
    this.deathCause = '被宿舍管理員「安排入住」';
  }

  override update(dt: number, host: EnemyHost): void {
    if (!this.alive) return;
    this.anim += dt;
    this.flash = Math.max(0, this.flash - dt);
    const p = host.playerPos;
    if (!this.active) {
      this.turnToward(p.x, p.z);
      return;
    }
    const dist = this.distTo(p);
    const fast = this.phase === 3 ? 0.7 : 1;
    this.t -= dt;
    switch (this.mode) {
      case 'walk': {
        this.state = 'chase';
        this.mesh.visible = true;
        this.throwCd -= dt;
        this.bellCd -= dt;
        this.vanishCd -= dt;
        if (dist < 1.7) {
          this.mode = 'swing';
          this.state = 'windup';
          this.t = 0.5;
          break;
        }
        const los = host.level.lineOfSight(this.x, this.z, p.x, p.z);
        if (this.bellCd <= 0) {
          this.mode = 'bell';
          this.state = 'windup';
          this.t = 1.1;
          sfx.handbell();
          break;
        }
        if (this.phase >= 2 && this.vanishCd <= 0 && dist > 3) {
          this.mode = 'vanish';
          this.t = 0.9;
          this.mesh.visible = false;
          sfx.glitch();
          break;
        }
        if (this.throwCd <= 0 && los && dist > 2.5) {
          this.mode = 'throw';
          this.state = 'windup';
          this.t = 0.45;
          break;
        }
        this.stepToward(dt, this.speed * (this.phase === 3 ? 1.25 : 1), host.level, host.playerField, p);
        break;
      }
      case 'swing':
        this.turnToward(p.x, p.z);
        if (this.t <= 0) {
          if (dist < 2.1) {
            host.damagePlayer(this.attackDamage, this);
            this.emit('hitPlayer');
          }
          this.mode = 'recover';
          this.state = 'recover';
          this.t = 0.75;
        }
        break;
      case 'throw':
        this.turnToward(p.x, p.z);
        if (this.t <= 0) {
          const a = Math.atan2(p.x - this.x, p.z - this.z);
          for (let i = 0; i < 3; i++) host.shootDir?.(this.x, 1.5, this.z, a + (i - 1) * 0.16, 9, 10, this.deathCause, 'card');
          sfx.key(0.8);
          this.mode = 'walk';
          this.throwCd = 3.2 * fast;
        }
        break;
      case 'bell':
        this.turnToward(p.x, p.z);
        if (this.t <= 0) {
          this.emit('call');
          this.mode = 'recover';
          this.state = 'recover';
          this.t = 0.6;
          this.bellCd = (this.phase === 3 ? 9 : 13) + Math.random() * 3;
        }
        break;
      case 'vanish':
        if (this.t <= 0) {
          // 從玩家背後（離開原本位置的另一邊）出現
          const dx = p.x - this.x;
          const dz = p.z - this.z;
          const l = Math.hypot(dx, dz) || 1;
          let placed = false;
          for (const k of [2.2, 1.8, 1.4]) {
            const nx = p.x + (dx / l) * k;
            const nz = p.z + (dz / l) * k;
            if (!host.level.collides(nx, nz, 0.45)) {
              this.x = nx;
              this.z = nz;
              placed = true;
              break;
            }
          }
          if (!placed) this.turnToward(p.x, p.z);
          this.mesh.visible = true;
          this.turnToward(p.x, p.z);
          sfx.scare();
          this.mode = 'swing';
          this.state = 'windup';
          this.t = 0.6;
          this.vanishCd = (8 + Math.random() * 3) * fast;
        }
        break;
      case 'recover':
        if (this.t <= 0) this.mode = 'walk';
        break;
    }
  }
}
