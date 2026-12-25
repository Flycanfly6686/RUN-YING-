// 玩家：移動、閃避、手電筒、美工刀（GDD §4、§5、§5.1）
import * as THREE from 'three';
import { BODY_H, type Level } from './level';
import type { Input } from './input';
import { settings } from './settings';
import { sfx, type Surface } from './audio';
import { WEAPONS, WEAPON_ORDER, isMelee, type WeaponId } from './weapons';
import { isTouch } from './input';

export const MAX_MELEE = 1;
export const MAX_RANGED = 2;

export type { WeaponId } from './weapons';

export const PLAYER = {
  radius: 0.3,
  eye: 1.6,
  /** 蹲下時的眼睛高度、移動速度倍率 */
  crouchEye: 0.8,
  crouchSpeed: 0.5,
  speed: 4.2,
  maxHp: 100,
  maxArmor: 50,
  dodgeDist: 3,
  dodgeTime: 0.18,
  dodgeCooldown: 1.5,
  dodgeInvuln: 0.2,
  // 跳躍：最高約 1.05 公尺（跳得上桌子、紙箱）、滯空約 0.75 秒
  jumpSpeed: 5.6,
  gravity: 15,
  // 手電筒：滿電 90 秒；關燈每秒回充 1%
  batteryDrain: 1 / 90,
  batteryRecharge: 0.01,
  // 美工刀
  meleeDamage: 25,
  meleeRange: 1.9,
  meleeCooldown: 0.45,
};

export class Player {
  current: WeaponId = 'cutter';
  /** 每把武器的彈匣與備彈 */
  readonly ammo = Object.fromEntries(WEAPON_ORDER.map((w) => [w, { clip: 0, reserve: 0 }])) as Record<WeaponId, { clip: number; reserve: number }>;
  /** 上一次拿的近戰武器（按 1 先切回它） */
  lastMelee: WeaponId = 'cutter';
  /** 雨傘撐開中 */
  blocking = false;
  /** 高爾夫球桿蓄力 0..1 */
  charge = 0;
  get clip(): number {
    return this.ammo[this.current].clip;
  }
  set clip(v: number) {
    this.ammo[this.current].clip = v;
  }
  get reserve(): number {
    return this.ammo[this.current].reserve;
  }
  set reserve(v: number) {
    this.ammo[this.current].reserve = v;
  }
  reloadT = 0;
  /** 瞄準中（拿槍＋右鍵／觸控瞄準鈕；換彈會中斷） */
  aiming = false;
  /** 0..1：瞄準的過渡（鏡頭拉近、散布、移動速度都跟著它） */
  aimT = 0;
  /** 後座力：鏡頭上抬／左右偏（停手 0.1 秒後回正）；子彈方向跟著鏡頭走 */
  recoil = 0;
  recoilYaw = 0;
  /** 連射累積的散布（弧度），會慢慢收回 */
  bloom = 0;
  /** 距離上一發多久 */
  sinceShot = 9;
  /** 販賣機買到的升級 */
  readonly upgrades = new Set<string>();
  overtimePay = 0;

  clipSizeOf(w: WeaponId): number {
    if (w === 'stapler' && this.upgrades.has('raise')) return 16;
    if (w === 'shredder' && this.upgrades.has('warranty')) return 6;
    return WEAPONS[w].clip;
  }
  get clipSize(): number {
    return this.clipSizeOf(this.current);
  }
  get reloadTime(): number {
    const base = WEAPONS[this.current].reloadTime;
    if (!this.upgrades.has('tools')) return base;
    return this.current === 'stapler' ? 0.75 : base * 0.7;
  }
  /** 加彈藥（上限依武器）；回傳實際加了多少 */
  addAmmo(w: WeaponId, n: number): number {
    const a = this.ammo[w];
    const before = a.reserve;
    a.reserve = Math.min(WEAPONS[w].maxReserve, a.reserve + n);
    return a.reserve - before;
  }
  get maxHp(): number {
    return this.upgrades.has('health') ? 120 : PLAYER.maxHp;
  }
  get dodgeCooldown(): number {
    return this.upgrades.has('flex') ? 1.0 : PLAYER.dodgeCooldown;
  }
  get batteryDrain(): number {
    return this.upgrades.has('energy') ? 1 / 120 : PLAYER.batteryDrain;
  }
  x = 0;
  z = 0;
  yaw = 0;
  pitch = 0;
  hp = PLAYER.maxHp;
  armor = 0;
  battery = 1;
  flashlightOn = false;
  hasFlashlight = false;
  weapons: string[] = [];
  /** 放在背包裡、沒帶在身上的武器（身上最多：近戰 1、遠程 2） */
  bag: string[] = [];

  /** 帶在身上的武器 */
  get carried(): WeaponId[] {
    return (this.weapons as WeaponId[]).filter((w) => !this.bag.includes(w));
  }

  /**
   * 整理背包：身上近戰只留 1 把、遠程只留 2 把，多的放進背包。
   * prefer：優先留在身上的武器（剛撿到的）。回傳這次被放進背包的武器。
   */
  fixLoadout(prefer?: WeaponId): WeaponId[] {
    this.bag = this.bag.filter((w) => this.weapons.includes(w));
    const benched: WeaponId[] = [];
    const rank = (w: WeaponId) => (w === prefer ? 0 : w === this.current ? 1 : w === this.lastMelee ? 2 : 3 + WEAPON_ORDER.indexOf(w));
    for (const [melee, max] of [[true, MAX_MELEE], [false, MAX_RANGED]] as const) {
      const on = this.carried.filter((w) => isMelee(w) === melee).sort((a, b) => rank(a) - rank(b));
      for (const w of on.slice(max)) {
        this.bag.push(w);
        benched.push(w);
      }
      if (melee && on.length === 0) {
        // 一定要有一把近戰
        const back = (this.weapons as WeaponId[]).filter(isMelee).sort((a, b) => rank(a) - rank(b))[0];
        if (back) this.bag = this.bag.filter((w) => w !== back);
      }
    }
    if (this.weapons.length && !this.carried.includes(this.current)) {
      this.current = this.carried.find(isMelee) ?? this.carried[0] ?? 'cutter';
    }
    if (isMelee(this.current)) this.lastMelee = this.current;
    else if (!this.carried.includes(this.lastMelee)) this.lastMelee = this.carried.find(isMelee) ?? 'cutter';
    return benched;
  }
  /** 鎖住操作（過場、處決） */
  frozen = false;
  /** 被定身（可以轉頭，不能移動）：歸檔者、躲在櫃子裡 */
  rootT = 0;
  /** 變慢（接線生的尖叫）：剩幾秒、速度乘多少 */
  slowT = 0;
  slowK = 1;
  /** 躲在置物櫃裡 */
  hiding = false;
  invuln = 0;
  private dodgeT = 0;
  private dodgeCd = 0;
  private dodgeDX = 0;
  private dodgeDZ = 0;
  attackCd = 0;
  private bob = 0;
  /** 腳的高度（站在地板＝0、桌上＝0.75）與垂直速度 */
  y = 0;
  private vy = 0;
  private grounded = true;
  /** 腳下的材質（遊戲設定）；腳步聲用 */
  surface: (() => Surface) | null = null;
  private stepPh = 0;
  /** 落地時鏡頭往下沉一下 */
  private landDip = 0;
  get airborne(): boolean {
    return !this.grounded;
  }
  /** 蹲著（按住 C／觸控的蹲下鈕；頭頂太低時站不起來） */
  crouching = false;
  /** 0..1：蹲下的過渡（鏡頭高度跟著它） */
  private crouchT = 0;
  get bodyH(): number {
    return this.crouching ? BODY_H.crouch : BODY_H.stand;
  }
  /** 眼睛的高度（世界座標） */
  get eyeY(): number {
    return this.y + PLAYER.eye + (PLAYER.crouchEye - PLAYER.eye) * this.crouchT;
  }
  /** 傳送後回到地面（重生、讀檔） */
  resetHeight(): void {
    this.y = 0;
    this.vy = 0;
    this.grounded = true;
  }
  shake = 0;
  readonly camera: THREE.PerspectiveCamera;
  readonly light: THREE.SpotLight;

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera;
    // 衰減係數偏低：近距離不過曝、遠處仍照得到
    this.light = new THREE.SpotLight(0xfff1d6, 0, 22, 0.42, 0.55, 0.8);
    this.light.position.set(0.15, -0.15, 0);
    this.light.target.position.set(0, -0.1, -1);
    camera.add(this.light);
    camera.add(this.light.target);
  }

  get moving(): boolean {
    return this.lastMove > 0.1;
  }
  private lastMove = 0;

  forward(): { x: number; z: number } {
    return { x: -Math.sin(this.yaw), z: -Math.cos(this.yaw) };
  }

  update(dt: number, input: Input, level: Level): void {
    this.invuln = Math.max(0, this.invuln - dt);
    this.rootT = Math.max(0, this.rootT - dt);
    this.slowT = Math.max(0, this.slowT - dt);
    this.dodgeCd = Math.max(0, this.dodgeCd - dt);
    this.attackCd = Math.max(0, this.attackCd - dt);
    this.shake = Math.max(0, this.shake - dt * 3);

    this.aiming = !this.frozen && !this.hiding && this.reloadT <= 0 && this.weapons.includes(this.current) && !isMelee(this.current) &&
      (isTouch ? input.aimToggle : input.altHeld);
    this.aimT += ((this.aiming ? 1 : 0) - this.aimT) * Math.min(1, dt * 14);
    if (!this.frozen) {
      const lookK = 1 - 0.35 * this.aimT;
      this.yaw -= input.lookX * lookK;
      this.pitch -= input.lookY * lookK;
      this.pitch = Math.max(-1.3, Math.min(1.3, this.pitch));

      const m = input.moveAxis();
      const f = this.forward();
      const rx = -f.z;
      const rz = f.x;
      const stuck = this.rootT > 0 || this.hiding;
      // 蹲下／站起來：頭頂太低就站不起來
      const wantCrouch = input.crouchHeld && !this.hiding;
      if (wantCrouch) this.crouching = true;
      else if (this.crouching && !level.playerCollides(this.x, this.z, PLAYER.radius, this.y, BODY_H.stand)) this.crouching = false;
      const spd = stuck ? 0 : PLAYER.speed * (1 - 0.4 * this.aimT) * (this.crouching ? PLAYER.crouchSpeed : 1) * (this.slowT > 0 ? this.slowK : 1);
      let mx = (f.x * m.z + rx * m.x) * spd * dt;
      let mz = (f.z * m.z + rz * m.x) * spd * dt;

      if (input.consume('dodge') && this.dodgeCd <= 0 && !stuck) {
        let dx = f.x * m.z + rx * m.x;
        let dz = f.z * m.z + rz * m.x;
        const len = Math.hypot(dx, dz);
        if (len < 0.1) {
          // 沒有方向時往後閃
          dx = -f.x;
          dz = -f.z;
        } else {
          dx /= len;
          dz /= len;
        }
        this.dodgeDX = dx;
        this.dodgeDZ = dz;
        this.dodgeT = PLAYER.dodgeTime;
        this.dodgeCd = this.dodgeCooldown;
        this.invuln = Math.max(this.invuln, PLAYER.dodgeInvuln);
        sfx.dodge();
      }
      if (this.dodgeT > 0) {
        const sp = PLAYER.dodgeDist / PLAYER.dodgeTime;
        mx = this.dodgeDX * sp * dt;
        mz = this.dodgeDZ * sp * dt;
        this.dodgeT -= dt;
      }
      const pos = { x: this.x, z: this.z };
      level.movePlayer(pos, mx, mz, PLAYER.radius, this.y, this.bodyH);
      this.lastMove = Math.hypot(pos.x - this.x, pos.z - this.z) / Math.max(dt, 1e-4);
      this.x = pos.x;
      this.z = pos.z;

      if (input.consume('jump') && this.grounded && !stuck) {
        this.vy = PLAYER.jumpSpeed;
        this.grounded = false;
        sfx.jump();
      }

      if (this.hasFlashlight && input.consume('flashlight')) {
        {
          this.flashlightOn = !this.flashlightOn;
          sfx.menuMove();
        }
      }
    } else {
      input.consume('dodge');
      input.consume('jump');
      input.consume('flashlight');
      this.lastMove = 0;
    }

    // 手電筒不再耗電（v1.21）
    this.battery = 1;
    this.updateLight(dt);

    // 跳躍、站上傢俱、走下桌子（凍結時也讓人落地）
    const ground = level.groundAt(this.x, this.z, PLAYER.radius, this.y);
    if (this.grounded) {
      if (ground > this.y) this.y = ground; // 踩上矮的東西
      else if (ground < this.y - 0.02) {
        // 下樓梯：小小的落差直接貼著地面走，不要一頓一頓的
        if (ground >= this.y - 0.14) this.y = ground;
        else {
          this.grounded = false; // 走出桌子邊緣
          this.vy = 0;
        }
      }
    }
    if (!this.grounded) {
      this.vy -= PLAYER.gravity * dt;
      this.y += this.vy * dt;
      // 撞到頭
      const ceil = level.ceilingAt(this.x, this.z, PLAYER.radius, this.y);
      if (this.y + this.bodyH > ceil && this.vy > 0) {
        this.y = Math.max(ground, ceil - this.bodyH);
        this.vy = 0;
      }
      const g2 = level.groundAt(this.x, this.z, PLAYER.radius, this.y);
      if (this.y <= g2) {
        this.y = g2;
        if (this.vy < -2) {
          this.landDip = 0.08;
          sfx.land(this.surface?.() ?? 'carpet');
        }
        this.vy = 0;
        this.grounded = true;
      }
    }
    this.landDip = Math.max(0, this.landDip - dt * 0.5);
    this.crouchT += ((this.crouching ? 1 : 0) - this.crouchT) * Math.min(1, dt * 12);

    // 鏡頭（空中不晃）
    const grounded = !this.airborne;
    this.bob += dt * (this.moving && grounded ? 9 : 0);
    // 腳步聲：鏡頭晃到最低點（腳踩下去）的時候一步
    const ph = Math.floor((this.bob + Math.PI / 2) / Math.PI);
    if (ph !== this.stepPh) {
      this.stepPh = ph;
      if (this.moving && grounded && !this.frozen) sfx.step(this.surface?.() ?? 'carpet', this.crouching ? 0.4 : 1);
    }
    const bobY = this.moving && grounded ? Math.sin(this.bob) * 0.035 : 0;
    const sh = settings.reduceFlicker ? 0 : this.shake;
    this.camera.position.set(
      this.x + (Math.random() - 0.5) * sh * 0.15,
      this.eyeY - this.landDip + bobY * (1 - 0.5 * this.crouchT) + (Math.random() - 0.5) * sh * 0.15,
      this.z,
    );
    this.sinceShot += dt;
    if (this.sinceShot > 0.1) {
      const k = Math.exp(-dt * 7);
      this.recoil *= k;
      this.recoilYaw *= k;
    }
    this.bloom *= Math.exp(-dt * 5);
    this.camera.rotation.set(this.pitch + this.recoil, this.yaw + this.recoilYaw, 0, 'YXZ');
    // 瞄準：鏡頭拉近
    const fov = 68 - 20 * this.aimT;
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }

  private flick = 0;
  private updateLight(dt: number): void {
    if (!this.flashlightOn) {
      this.light.intensity = 0;
      return;
    }
    let intensity = 1.9;
    let angle = 0.42;
    if (this.battery < 0.2) {
      // 電量不足：範圍縮小；未開啟「減少閃爍」時會閃
      const k = this.battery / 0.2;
      angle = 0.26 + 0.16 * k;
      intensity = 1.1 + 0.8 * k;
      if (!settings.reduceFlicker) {
        this.flick -= dt;
        if (this.flick <= 0) {
          this.flick = 0.05 + Math.random() * 0.4;
          if (Math.random() < 0.35) intensity *= 0.15;
        }
      }
    }
    this.light.intensity = intensity;
    this.light.angle = angle;
  }

  /** 手電筒是否照到某點（用在敵人變慢） */
  lightHits(x: number, z: number, level: Level): boolean {
    if (!this.flashlightOn) return false;
    const dx = x - this.x;
    const dz = z - this.z;
    const d = Math.hypot(dx, dz);
    if (d > 14 || d < 0.01) return false;
    const f = this.forward();
    const cos = (dx * f.x + dz * f.z) / d;
    if (cos < Math.cos(this.light.angle)) return false;
    return level.lineOfSight(this.x, this.z, x, z);
  }

  /** 回傳實際受到的血量傷害 */
  takeDamage(n: number): number {
    if (this.invuln > 0) return 0;
    const absorbed = Math.min(this.armor, n * 0.6);
    this.armor -= absorbed;
    const dmg = n - absorbed;
    this.hp = Math.max(0, this.hp - dmg);
    this.shake = 1;
    this.invuln = 0.35;
    return dmg;
  }
}
