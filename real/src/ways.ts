// 地牢的岔路：每條路一種玩法。菁姐那條是槍戰（在 f3.ts），曲立立那條是追逐（在 meet.ts），其他三條在這裡
import * as THREE from 'three';
import { Rig, P, mix, type Pose } from './rig';
import { obb, push, route, sees, type Level, type Obb } from './level';
import { END, WAY, type Dir } from './dun';
import { ang, type Grip, type Host } from './f9';
import type { Kind, Mob } from './mob';

const V = THREE.Vector3, rnd = (a: number, b: number) => a + Math.random() * (b - a), clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp, pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
const A = '阿昱', HR = '廣播';
export interface WayHost {
  h: Host; lv: Level; root: THREE.Group; src: Record<string, THREE.Object3D>; free(k: Kind): Mob | null; left(): number;
  /** 畫面上看不看得到 */ on(x: number, z: number): boolean; seen(o: THREE.Object3D): boolean; /** 演出用的一盞燈 */ key(p: THREE.Vector3 | null, v: number): void;
  /** 從天花板跳下來 */ drop(k: Kind, w: number, u: number, v: number): Mob | null;
  voice(id: string, who: string, t: string, at: THREE.Vector3, gap?: number): number;
  /** 子鐘走到六點，可以拉拉桿了 */ six(k: number): void; /** 已經打完了（不用再拉一次） */ finish(k: number): void; dial(k: number, v: number): void; /** 拉桿的紅球在哪裡 */ ball(k: number): THREE.Vector3; pull(k: number, v: number): void;
}
/** 每條路平常的亮度倍率 */
export const BASE = [1.25, 2.1, 1.25, 0.95, 1.3];
export abstract class Way {
  readonly d: Dir; readonly E: number; /** 走進去過了 */ protected on = false; /** 卡插進去，鐘在走 */ run = false; protected t = 0;
  constructor(readonly k: number, protected o: WayHost) { this.d = WAY[k]; this.E = END[k]; }
  /** 讀檔、重來；u：玩家現在在多裡面 */
  reset(_done: boolean, _u: number): void { this.on = this.run = false; this.t = 0; }
  /** 走進岔路：把東西擺好 */
  place(): void {}
  abstract tick(dt: number, u: number, v: number): void;
  leave(): void { this.dark(1); this.o.h.lamp(1); }
  /** null＝可以插卡，不然就是原因 */
  ready(): string | null { return null; }
  abstract insert(): void;
  targets(): THREE.Vector3[] | null { return null; }
  hp(): number | null { return null; }
  /** 打完卡 */
  end(): void { this.run = false; this.dark(1); this.o.h.lamp(1); }
  debug(): unknown { return this; }
  /** 延伸區的亮度（1＝平常） */
  protected dark(v: number): void { const { lv } = this.o; lv.dir.value.set(this.d.c, -this.d.s); lv.dark.value = v * BASE[this.k]; }
  /** 從圓形場地看過去的亮度 */
  idle(): number { return 1; }
  protected say(id: string, who: string, t: string, u: number, gap = 0.3): number { return this.o.voice(id, who, t, this.d.w(u, 0, 1.6), gap); }
}

// ───────── 阿昱：斷電的機房。跟著打字聲找三個開關 ─────────
/** 牆上的影子：t＝背著包包站著的阿昱，f＝很多隻手的東西 */
let shade: { t: THREE.Texture; f: THREE.Texture } | null = null;
const shades = () => { if (!shade) { const q = (n: string) => { const t = new THREE.TextureLoader().load(`./m/${n}.webp`); t.colorSpace = THREE.SRGBColorSpace; return t; }; shade = { t: q('yushade'), f: q('armshade') }; } return shade; };
interface Brk { g: THREE.Group; arm: THREE.Object3D; led: THREE.MeshBasicMaterial; at: THREE.Vector3; u: number; s: number; on: boolean; k: number; /** 剛推錯，正在彈回來 */ bad: number; sh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>; real: boolean; op: number; /** 影子走出來了，暫時不在牆上 */ out: number }
/** 阿昱打字：每幾秒敲一下；別人是連著敲 */
const BEAT = 0.72, FAST = Array.from({ length: 29 }, (_, i) => i * 0.083 + (i % 3) * 0.006).filter((_, i) => i % 14 !== 13);
export class Dark extends Way {
  private t0 = 0;
  private B: Brk[] = []; private slow: { stop(t?: number): void } | null = null; private fast: { stop(t?: number): void } | null = null; private fastAt: Brk | null = null; private src = { x: 0, y: 1.1, z: 0 }; private src2 = { x: 0, y: 1.1, z: 0 }; private dk = 0.02; private cut = 0; private wait = 0; private spawn = 0; private real = 0; private order: number[] = []; private trip = 0; private told = 0; private T = 0; n = 0;
  constructor(k: number, o: WayHost) {
    super(k, o); const iron = new THREE.MeshStandardMaterial({ color: 0x3d4244, roughness: 0.55, metalness: 0.4, envMapIntensity: 0.4 }), red = new THREE.MeshStandardMaterial({ color: 0x9c1c12, roughness: 0.4, envMapIntensity: 0.4 }), dkm = new THREE.MeshStandardMaterial({ color: 0x121416, roughness: 0.6, envMapIntensity: 0.3 }), yl = new THREE.MeshStandardMaterial({ color: 0xc79a1c, roughness: 0.7, envMapIntensity: 0.3 });
    const box = (g: THREE.Object3D, w: number, hh: number, d: number, x: number, y: number, z: number, m: THREE.Material) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), m); q.position.set(x, y, z); q.castShadow = q.receiveShadow = true; g.add(q); }, tx = shades();
    [36.3, 39.7, 43.1].forEach((u) => [-1, 1].forEach((s) => {
      const g = new THREE.Group(), arm = new THREE.Group(), led = new THREE.MeshBasicMaterial({ color: 0x000000 }), at = new V(); box(g, 0.44, 0.62, 0.12, 0, 0, 0, iron); box(g, 0.36, 0.05, 0.006, 0, 0.24, 0.063, yl); box(g, 0.10, 0.34, 0.02, 0, -0.03, 0.065, dkm); box(g, 0.05, 1.3, 0.05, 0, 0.95, -0.02, dkm); arm.position.set(0, -0.03, 0.07); box(arm, 0.03, 0.03, 0.16, 0, 0, 0.08, dkm); box(arm, 0.20, 0.05, 0.05, 0, 0, 0.17, red); g.add(arm);
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.030, 14, 10), led); l.position.set(0.15, 0.17, 0.065); g.add(l); at.copy(this.d.w(u, s * 6.3, 1.35)); g.position.copy(this.d.w(u, s * 6.43, 1.35)); g.rotation.y = Math.atan2(s * this.d.s, s * this.d.c); o.root.add(g);
      // 影子站在開關旁邊的牆上，面向開關
      const sh = new THREE.Mesh(new THREE.PlaneGeometry(1.375, 2.0), new THREE.MeshBasicMaterial({ map: tx.f, color: 0x000000, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, fog: false })); sh.position.set(-0.86, 1.0 - 1.35 - 0.02, -0.052); sh.renderOrder = 5; sh.visible = false; g.add(sh);
      const i = this.B.length; this.B.push({ g, arm, led, at, u, s, on: false, k: 0, bad: 0, sh, real: false, op: 0, out: 0 }); o.h.use({ id: 'brk' + i, at, r: 1.9, label: () => (this.live && !this.B[i].on && this.B[i].bad <= 0 && this.trip <= 0 ? '把開關推上去' : null), go: () => this.flip(i) });
    }));
  }
  private live = false; idle(): number { return this.n < 3 ? this.dk : 1; }
  reset(done: boolean, u: number): void {
    super.reset(done, u); this.quiet(); this.n = done ? 3 : 0; this.order = []; this.dk = done ? 1 : 0.05; this.live = false; this.wait = this.spawn = this.trip = this.told = 0; for (const b of this.B) { b.on = done; b.k = done ? 1 : 0; b.bad = b.out = b.op = 0; b.sh.visible = false; b.sh.material.opacity = 0; } this.pickReal(-1); for (const b of this.B) this.face(b); this.draw(0);
  }
  private quiet(): void { this.slow?.stop(0.3); this.fast?.stop(0.3); this.slow = this.fast = null; this.fastAt = null; }
  /** 換一個開關當真的：離剛才那個遠一點 */
  private pickReal(from: number): void { const c = this.B.map((_, i) => i).filter((i) => !this.B[i].on && i !== from), f = from < 0 ? c : c.filter((i) => Math.abs(this.B[i].u - this.B[from].u) > 2 || this.B[i].s !== this.B[from].s), L = f.length ? f : c; this.real = L.length ? L[Math.floor(Math.random() * L.length)] : -1; }
  private face(b: Brk): void { b.real = this.B[this.real] === b; b.sh.material.map = b.real ? shades().t : shades().f; }
  /** 慢的打字聲在真的開關旁邊；快的在離你最近的假開關旁邊 */
  private type(): void {
    const { h } = this.o, p = h.player.p, r = this.B[this.real]; if (!r) { this.quiet(); return; } h.au.keys('tslow', [0, 1, 2, 3].map((i) => i * BEAT), BEAT * 4, 0.72); h.au.keys('tfast', FAST, 2.41, 1.3);
    if (!this.slow || this.src.x !== r.at.x || this.src.z !== r.at.z) { this.slow?.stop(0.3); this.src = { x: r.at.x, y: 1.1, z: r.at.z }; this.slow = h.au.play('tslow', { at: this.src, loop: true, v: 2.2, ref: 2.8, wet: 0.4 }); this.t0 = h.au.ctx.currentTime; }
    let f: Brk | null = null, bd = 6.5; for (const b of this.B) if (!b.on && b !== r && b.out <= 0) { const d = Math.hypot(b.at.x - p.x, b.at.z - p.z); if (d < bd) { bd = d; f = b; } }
    if (bd > Math.hypot(r.at.x - p.x, r.at.z - p.z) * (this.fastAt ? 1.05 : 0.85)) f = null;   // 離阿昱比較近的時候，快的不出聲，才聽得清楚慢的
    if (f !== this.fastAt) { this.fast?.stop(0.25); this.fast = null; this.fastAt = f; if (f) { this.src2 = { x: f.at.x, y: 1.1, z: f.at.z }; this.fast = h.au.play('tfast', { at: this.src2, loop: true, v: 1.0, ref: 1.7, wet: 0.2 }); } }
  }
  private goal(): void { this.o.h.goal(`找出阿昱的開關（${this.n}／3）`, false); }
  private flip(i: number): void {
    const { h } = this.o, b = this.B[i], at = { x: b.at.x, y: 1.35, z: b.at.z }; h.au.play('lever', { at, v: 1.6, r: 0.7 }); h.shake = 0.15; if (i !== this.real) { this.wrong(b, at); return; }
    b.on = true; this.order.push(i); this.n++; this.wait = 0; h.au.play('spark', { at, v: 0.8 }).stop(0.5); h.au.play('gen', { at, v: 0.7, r: 0.7 + this.n * 0.15 }).stop(2.5);
    if (this.n < 3) { this.pickReal(i); this.goal(); this.say(this.n === 1 ? 'r24' : 'r25', A, this.n === 1 ? '對，就是這裡。還有兩個。' : '快到了，再一個。', 40); }
    else { this.real = -1; this.quiet(); h.au.play('gen', { v: 0.8, r: 1.1 }).stop(3); this.say('r26', A, '電回來了！快去打卡！', 40); h.goal('把阿昱的卡插進去', false); }
  }
  /** 推錯：跳電，少一格，牆上那個影子不見了；一下子之後從遠處跑來 */
  private wrong(b: Brk, at: { x: number; y: number; z: number }): void {
    const { h } = this.o; b.bad = 1.1; b.out = 9; this.trip = 2.6; h.au.play('wrong', { at, v: 1.2, r: 0.6 }); h.au.play('spark', { at, v: 1.4 }).stop(0.7); h.au.play('pdown', { v: 1.2, r: 0.8 }); h.shake = 0.5; h.flash(0.10, 0.6);
    const l = this.order.pop(); if (l !== undefined) { this.B[l].on = false; this.n--; } this.pickReal(this.real); this.goal(); h.say('', this.told & 1 ? '跳電了。' : '跳電了。推錯會少一格。', 2.2); this.told |= 1;
    this.spawn = 1.3; this.said = 1.5;
  }
  private said = 0;
  /** 從遠處、看不到的地方跑過來；場上最多三隻 */
  private send(n: number): void {
    const { h } = this.o, p = h.player.p, L: { x: number; z: number; d: number; r: number }[] = [];
    for (const u of [20, 22.5, 25, 27.5, 31, 33.6, 45.6, 47]) for (const v of [-5.2, -1.2, 0.2, 1.4, 5.2]) { const q = this.d.w(u, v), a = { x: q.x, z: q.z }; push(a, 0.42); if (Math.hypot(a.x - q.x, a.z - q.z) > 0.12) continue; const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < 9 || sees({ x: q.x, y: 1.4, z: q.z }, h.cam.position) || !route(q, p)) continue; L.push({ x: q.x, z: q.z, d, r: Math.random() * 4 + Math.abs(d - 12) }); }
    L.sort((a, b) => a.r - b.r); const S: typeof L = []; for (const q of L) if (S.length < n && S.every((o) => Math.hypot(o.x - q.x, o.z - q.z) > 1.3)) S.push(q);
    S.forEach((q, i) => { const m = this.o.free('arms'); if (!m) return; m.stand(q.x, q.z, Math.atan2(p.x - q.x, p.z - q.z)); m.rush = 1.45; m.wake(0.2 + i * 0.7); }); if (S[0]) h.au.play('groan1', { at: { x: S[0].x, y: 1.5, z: S[0].z }, v: 1.5, r: 0.75, ref: 5 });
  }
  tick(dt: number, u: number): void {
    const { h } = this.o; this.T += dt; if (!this.on && u > 28.5) { this.on = this.live = true; h.au.play('pdown', { v: 1.0, r: 0.6 }); this.goal(); this.say('r23', A, '停電了。跟著我打字的聲音走。慢的那個，是我。快的，不是。', 40); this.told |= 2; this.said = 8.5; }
    if (this.on && this.n < 3) { this.type(); this.wait += dt; } if (this.spawn > 0 && (this.spawn -= dt) <= 0) this.send(3 - this.o.left());
    if (this.said > 0 && (this.said -= dt) <= 0 && this.n < 3) { if (this.told & 2) { this.told &= ~2; this.say('r42', A, '用手電筒，照牆上的影子。站著的，才是我。', 40); } else if (!(this.told & 4)) { this.told |= 4; this.say('r41', A, '不是那個！聽慢的，那個才是我。', 40); } }
    const want = this.trip > 0 ? 0.01 : [0.05, 0.14, 0.32, 1][this.n]; this.dk = lerp(this.dk, want, 1 - Math.exp(-dt * (this.trip > 0 ? 14 : 2.4))); const f = this.n === 3 && this.dk < 0.9 && Math.random() < 0.3 ? 0.4 : 1; this.dark(this.dk * f * (this.n && this.n < 3 && Math.random() < 0.04 ? 0.3 : 1));
    // 手電筒也不太靈光；跳電的時候整個熄掉
    if (this.trip > 0) { this.trip -= dt; h.lamp(this.trip > 0.5 ? 0.02 : Math.random() < 0.5 ? 0.6 : 0.05); if (this.trip <= 0) h.au.play('torch', { v: 0.6 }); } else if (this.on && this.n < 3) { if ((this.cut -= dt) < -rnd(2.5, 7)) { this.cut = rnd(0.08, 0.38); h.au.play('latch', { v: 0.3, r: 1.8 }); } h.lamp(this.cut > 0 ? 0.06 : 0.8); } else h.lamp(1);
    if (this.run) { this.t += dt; this.o.dial(this.k, Math.min(0.97, this.t / 6)); if (this.t > 6) { this.run = false; this.o.six(this.k); } } this.draw(dt);
  }
  private draw(dt: number): void {
    const T = this.T; this.B.forEach((b, i) => {
      b.bad = Math.max(0, b.bad - dt); b.out = Math.max(0, b.out - dt); b.k = lerp(b.k, b.on || b.bad > 0.55 ? 1 : 0, 1 - Math.exp(-dt * 12)); b.arm.rotation.x = lerp(0.75, -0.75, b.k); const real = this.B[this.real] === b;
      // 小燈跟著打字的節奏閃：慢的是阿昱
      const q = real ? (this.slow ? this.o.h.au.ctx.currentTime - this.t0 : T) / BEAT : T * 6.5 + i * 1.7, z = real ? q % 1 < 0.34 : Math.sin(q * 3.1) + Math.sin(q * 5.3 + 1) > 0.1; if (b.on) b.led.color.setRGB(0.04, 1.1, 0.24); else if (this.trip > 0) b.led.color.setRGB(0, 0, 0); else if (z) b.led.color.setRGB(real ? 1.9 : 1.1, 0.03, 0.015); else b.led.color.setRGB(0.07, 0.004, 0.002);
      // 影子：身分變了就先淡掉再換一個淡進來
      const show = this.live && this.n < 3 && !b.on && b.out <= 0 ? 0.84 : 0, same = b.real === real; b.op = lerp(b.op, same ? show : 0, 1 - Math.exp(-dt * (same ? 2.6 : 7))); if (!same && b.op < 0.03) this.face(b); const m = b.sh; m.visible = b.op > 0.01; m.material.opacity = b.op; if (!m.visible) return;
      if (b.real) { m.scale.set(1, 1 + Math.sin(T * 1.3) * 0.004, 1); m.position.x = -0.86 + Math.sin(T * 0.7) * 0.006; } else { const j = Math.sin(T * 23 + i) > 0.86 ? 0.05 : 0; m.scale.set(1 + Math.sin(T * 7 + i) * 0.025 + j, 1.02 + Math.sin(T * 5 + i * 2) * 0.012, 1); m.position.x = -0.86 + Math.sin(T * 9 + i) * 0.012 + j; }
    });
  }
  ready(): string | null { return this.n < 3 ? '子鐘沒有電' : null; }
  insert(): void { this.run = true; this.t = 0; this.o.h.goal('等子鐘走到六點', false); this.send(2); }
  /** 找太久才給標記 */
  targets(): THREE.Vector3[] | null { return this.n < 3 ? (this.wait > 60 && this.B[this.real] ? [this.B[this.real].at.clone().setY(2.1)] : []) : null; }
  hp(): number | null { return this.run ? 1 - this.t / 6 : null; }
  leave(): void { super.leave(); this.quiet(); }
  end(): void { super.end(); this.quiet(); }
}

// ───────── 人資長：慰留面談。答對才開門 ─────────
const ASK: [string, string, boolean][] = [['h17', '薪水加一成。留下來，好嗎？', false], ['h18', '你不想下班，對嗎？', false], ['h19', '確認一下。你今天，要離職。', true], ['h20', '要不要，再想一想？', false], ['h21', '你還是想走，是嗎？', true], ['h22', '你不同意離職，對吧？', false], ['h25', '你要下班了，沒錯吧？', true]];
const ROOM: [number, number][] = [[31.4, 36.2], [36.5, 41.3], [41.6, 46.4], [46.7, 53.2]], GU = [36.35, 41.45, 46.55];
const SITH = P({ hip: [0, -0.43, 0.02], torso: [0.06, 0, 0], head: [0.05, 0, 0], thigh: [1.5, 1.46], open: [0.12, 0.12], knee: [1.45, 1.5], handL: [0.10, 0.82, 0.40], handR: [-0.08, 0.84, 0.42], tip: 0, curl: 0.5 }), STH = P({ torso: [0.02, 0, 0], handL: [0.07, 0.92, 0.17], handR: [-0.06, 0.94, 0.18], curl: 0.5 });
export class Ask extends Way {
  private G: { g: THREE.Group; o: Obb; x: number; k: number; open: boolean }[] = []; private hr: Rig; private cur: Pose = SITH; private seat = -1; i = 0; q: (typeof ASK)[number] | null = null; private last = ''; private tl = 0; private mx = 7; private gap = 1; private need = 0; private ok = 0; private blink = 0; private stall = 0; private deck: (typeof ASK)[number][] = [];
  constructor(k: number, o: WayHost) {
    super(k, o); const iron = new THREE.MeshStandardMaterial({ color: 0x1b1a1a, roughness: 0.55, metalness: 0.5, envMapIntensity: 0.4 }), bar = new THREE.CylinderGeometry(0.013, 0.013, 2.2, 8), rail = new THREE.BoxGeometry(1.68, 0.05, 0.04);
    for (const u of GU) { const g = new THREE.Group(); for (let i = 0; i < 12; i++) { const m = new THREE.Mesh(bar, iron); m.position.set(-0.80 + i * 0.1455, 1.1, 0); m.castShadow = true; g.add(m); } for (const y of [0.06, 1.1, 2.16]) { const m = new THREE.Mesh(rail, iron); m.position.y = y; m.castShadow = true; g.add(m); } const p = this.d.w(u, 0); g.position.copy(p); g.rotation.y = this.d.f; g.visible = false; o.root.add(g); this.G.push({ g, o: obb(p.x, p.z, 0.12, 1.7, 3, this.d.a, 1), x: p.x, k: 0, open: false }); }
    this.hr = new Rig(o.src.hr0); this.hr.root.visible = false; o.root.add(this.hr.root);
  }
  /** 碰撞盒要放進 gates 裡 */
  walls(): Obb[] { return this.G.map((q) => q.o); }
  private swing(j: number, open: boolean): void { const q = this.G[j]; q.open = open; q.o.x = open ? 9999 : q.x; }
  reset(done: boolean, u: number): void { super.reset(done, u); this.i = done ? 3 : clamp(GU.filter((g) => u > g).length, 0, 3); this.G.forEach((q, j) => { this.swing(j, j < this.i); q.k = q.open ? 1 : 0; q.g.visible = true; q.g.position.y = q.k * 2.2; }); this.q = null; this.gap = 1.2; this.need = this.ok = 0; this.blink = 0; this.seat = -1; this.deck = []; this.hr.root.visible = false; this.o.h.ask(null, 0); if (!done) this.sit(this.i); }
  /** 坐在第 j 間的桌子後面；最後一間站在鐘旁邊 */
  private sit(j: number): void { this.seat = j; this.hr.root.visible = true; if (j < 3) { const [a, b] = ROOM[j], p = this.d.w((a + b) / 2 + 0.1, 2.62); this.hr.root.position.set(p.x, 0, p.z); this.hr.root.rotation.y = Math.atan2(this.d.s, this.d.c); this.cur = SITH; } else { const p = this.d.w(this.E - 1.0, 1.75); this.hr.root.position.set(p.x, 0, p.z); this.hr.root.rotation.y = this.d.f + 0.5; this.cur = STH; } }
  private next(): void {
    const { h } = this.o; if (!this.deck.length) this.deck = [...ASK].sort(() => Math.random() - 0.5); let q = this.deck.pop()!; if (q[0] === this.last && this.deck.length) q = this.deck.pop()!; this.last = q[0]; this.q = q; this.stall = 0; this.mx = this.tl = this.need ? 5.5 : [8, 7, 6][this.i] ?? 6; this.o.voice(q[0], '', '', this.d.w(this.need ? this.E - 0.6 : GU[this.i] - 0.2, 0, 2.6)); h.say('', '', 0.01); h.au.play('ding', { v: 0.4, r: 0.8 });
  }
  private answer(a: 'Y' | 'N' | null): void {
    const { h } = this.o, good = a !== null && (a === 'Y') === this.q![2]; this.q = null; h.ask(null, 0); const sp = this.d.w(this.need ? this.E - 0.6 : (GU[this.i] ?? this.E) - 0.2, 0, 2.6);
    if (good) { h.au.play('ding', { v: 0.7, r: 1.3 }); if (this.need) { this.ok++; this.gap = 1.1; this.o.dial(this.k, Math.min(0.97, this.ok / 3)); if (this.ok >= 3) { this.need = 0; this.run = false; this.vanish(-1); this.o.six(this.k); } return; } this.o.voice('h24', HR, '好的。請進。', sp); this.swing(this.i, true); h.au.play('slide', { at: this.d.w(GU[this.i], 0, 1.5), v: 1.4, r: 0.8 }); this.i++; this.gap = 1.0; this.vanish(this.i); if (this.i === 3) h.goal('把人資長的卡插進去', false); else h.goal(`回答問題，離開面談室（${this.i}／3）`, false); return; }
    // 答錯、太慢
    h.au.play('wrong', { v: 0.9 }); h.shake = 0.25; h.flash(0.12, 0.8); this.o.voice('h23', HR, '很高興，你願意留下來。', sp); const [r0, r1] = ROOM[Math.min(3, this.i)], n = this.need ? 3 : 2 + Math.min(1, this.i); for (let j = 0; j < n; j++) this.o.drop(pick<Kind>(['tv', 'tv', 'arms']), this.k, rnd(r0 + 0.7, r1 - 0.7), rnd(-1.6, 0.8)); this.gap = 3.2;
  }
  /** 燈暗一下，他就不在那裡了 */
  private vanish(j: number): void { this.blink = 0.32; this.o.h.au.play('pdown', { v: 0.5, r: 1.5 }); this.seat = -2 - j; }
  tick(dt: number, u: number): void {
    const { h } = this.o; if (!this.on && u > 30.5) { this.on = true; this.say('r27', A, '不要讓它，替你回答。', 28); if (this.i < 3) h.goal(`回答問題，離開面談室（${this.i}／3）`, false); this.gap = 2.4; }
    this.G.forEach((q) => { q.k = lerp(q.k, q.open ? 1 : 0, 1 - Math.exp(-dt * 3.5)); q.g.position.y = q.k * 2.2; });
    if (this.blink > 0) { this.dark(0.03); h.lamp(0.1); if ((this.blink -= dt) <= 0) { const j = -2 - this.seat; if (j < 0) { this.hr.root.visible = false; this.seat = -1; } else this.sit(j); } } else { this.dark(1); h.lamp(1); }
    const inside = this.need ? true : this.i < 3 && u > ROOM[this.i][0] + 0.5;
    if (this.q) { if (!inside || h.gone) { this.q = null; h.ask(null, 0); this.gap = 1; } else { this.tl -= dt; if (this.tl < 2.5 && Math.floor(this.tl * 2) !== Math.floor((this.tl + dt) * 2)) h.au.play('tick', { v: 0.9, r: 1.2 }); h.ask(this.q[1], this.tl / this.mx); const a = h.yn(); if (a || this.tl <= 0) this.answer(a); } }
    else if (inside && !h.busy && !h.gone) { if (this.o.left() && (this.stall += dt) < 14) this.gap = Math.max(this.gap, 0.8); if ((this.gap -= dt) < 0) this.next(); }
    // 他一直看著你
    if (this.hr.root.visible) { const p = h.player.p, r = this.hr.root, a = clamp(ang(Math.atan2(p.x - r.position.x, p.z - r.position.z) - r.rotation.y), -1.3, 1.3), base = this.seat === 3 ? STH : SITH; this.cur = mix(this.cur, { ...base, torso: [base.torso[0], a * 0.25, 0], head: [0.02, a * 0.7, this.q ? 0.22 : 0.05] }, 1 - Math.exp(-dt * 2.2)); this.hr.apply(this.cur); }
  }
  insert(): void { this.run = true; this.need = 3; this.ok = 0; this.gap = 2.6; this.o.h.goal('回答最後三題', false); this.o.voice('h26', HR, '打卡之前，還有三題。', this.d.w(this.E - 0.6, 0, 2.6)); }
  targets(): THREE.Vector3[] | null { return this.i < 3 ? [this.d.w(GU[this.i], 0, 2.5)] : null; }
  hp(): number | null { return this.need ? 1 - this.ok / 3 : null; }
  leave(): void { super.leave(); this.q = null; this.o.h.ask(null, 0); }
  end(): void { super.end(); this.o.h.ask(null, 0); this.hr.root.visible = false; }
}

// ───────── 執行長：拉桿卡住了。按著慢慢拉，邊拉邊回頭打 ─────────
/** 拉桿分幾格：每拉過一格就卡住，放手也不會再退回去 */
const PULLT = 18, STEPS = 6, MIX: Kind[][] = [['tv', 'tv', 'arms'], ['tv', 'arms', 'mini', 'arms', 'tv'], ['arms', 'tv', 'tv', 'mini']];
export class Pull extends Way {
  p = 0; private boss: Mob | null = null; private nt = 0; private gap = 0; private cool = 0; private big = 0; private snd: { stop(t?: number): void } | null = null; private G: Grip = { r: new V(), rf: new V(), rn: new V(), rc: 1.2, l: new V(), lf: new V(), ln: new V(), lc: 0.25, lean: 0.12 }; pulling = false; private wasE = false; private slack = 0;
  reset(done: boolean, u: number): void { super.reset(done, u); this.p = done ? 1 : 0; this.nt = 0; this.big = 0; this.boss = null; this.stop(); }
  private stop(): void { this.snd?.stop(0.15); this.snd = null; if (this.pulling) this.o.h.grip = null; this.pulling = false; }
  place(): void { for (const [k, u, v] of [['tv', 35.4, 0.8], ['tv', 38.6, -1.0], ['arms', 42.2, 0.6]] as [Kind, number, number][]) { const p = this.d.w(u, v); this.o.free(k)?.stand(p.x, p.z, this.d.f + Math.PI + rnd(-0.2, 0.2)); } }
  private wave(n: number, s: number): void { const p = this.o.h.player.p; for (let i = 0; i < n; i++) { let b: [number, number] = [35, 0], bd = -1; for (let j = 0; j < 6; j++) { const c: [number, number] = [rnd(32.6, 43), rnd(-2.6, 2.6) + (Math.random() < 0.5 ? 0 : pick([-3, 3]) * 0.95)], q = this.d.w(c[0], c[1]), d = Math.min(8, Math.hypot(q.x - p.x, q.z - p.z)); if (d > bd) { bd = d; b = c; } } this.o.drop(pick(MIX[s]), this.k, b[0], b[1]); } }
  tick(dt: number, u: number): void {
    const { h } = this.o; this.dark(1); if (!this.on && u > 30) { this.on = true; h.goal('把執行長老吳的卡插進去', false); h.au.play('v_e1', { at: this.d.w(46, 0, 1.4), v: 1.3, r: 0.85, ref: 2 }); } if (!this.run) return; this.t += dt; this.cool -= dt;
    // 拉：要看著拉桿、按住 E
    const want = h.eHeld && !h.gone && !h.busy && (h.aim === 'clk' + this.k || (this.pulling && h.aim === null)); if (want && !this.pulling) { this.pulling = true; this.snd = h.au.play('creak3', { at: this.d.w(this.E - 0.7, -0.37, 1.4), v: 1.3, r: 0.45, loop: true }); } else if (!want && this.pulling) { this.stop(); h.au.play('creak2', { v: 0.8, r: 1.3 }); }
    if (this.pulling) {
      this.p += dt / PULLT; h.shake = Math.max(h.shake, 0.05); this.pose(dt); const s = Math.floor(this.p * STEPS + 1e-6);
      if (s > this.nt && s < STEPS) { this.nt = s; h.au.play('latch', { v: 1.6, r: 0.6 }); h.au.play('metal', { v: 1.0, r: 0.6 }); h.shake = 0.4; h.goal(`按住 {use} 拉下拉桿（${s}／${STEPS}）`, false); if (s === 2) this.wave(3, 1); if (s === 4) this.wave(1, 0); h.rapid = Math.min(400, (h.rapid ?? 0) + 20); h.say('', '卡住了，不會再退回去。釘子 ＋20', 1.6); if (s === 4 && !this.big) { this.big = 1; this.boss = this.o.drop('blob', this.k, 35.5, 0); } this.gap = 4; }
      // 背後有人
      const p = h.player.p, f = new V(0, 0, -1).applyQuaternion(h.cam.quaternion); if (this.cool < 0 && this.near(p, f)) { this.cool = 8; this.o.voice('r29', A, '後面！小心！', new V(p.x - f.x * 2, 1.5, p.z - f.z * 2)); }
    } else this.p = Math.max(this.nt / STEPS, this.p - dt * 0.035);
    this.o.pull(this.k, Math.min(1, this.p)); this.o.dial(this.k, Math.min(0.97, this.p)); if (this.p >= 1) { this.stop(); this.run = false; this.o.finish(this.k); return; }
    if (this.boss?.alive) this.gap = Math.max(this.gap, 2.5);   // 大隻的還在，先不放小的
    const st = this.nt >> 1; if ((this.gap -= dt) < 0 && this.o.left() < (st > 1 ? 3 : 4)) { this.gap = rnd(2.8, 4.0) - st * 0.3; this.wave(1, st); }
  }
  near: (p: THREE.Vector3, f: THREE.Vector3) => boolean = () => false;
  /** 右手握著拉桿，左手撐在鐘上 */
  private pose(dt: number): void {
    const { h } = this.o, me = h.player.p, D = this.d, to = D.w(this.E - 1.16, -0.16), k = 1 - Math.exp(-dt * 9), fw = new V(D.c, 0, -D.s), lf = new V(-D.s, 0, -D.c), up = new V(0, 1, 0), a = this.p * 1.25 * 0.5, G = this.G, j = Math.sin(this.t * 37) * 0.004; me.x = lerp(me.x, to.x, k); me.z = lerp(me.z, to.z, k); h.player.v.set(0, 0, 0);
    G.r.copy(this.o.ball(this.k)).addScaledVector(up, j); G.rf.copy(fw).multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a) * 0.6).normalize(); G.rn.copy(lf).addScaledVector(up, -0.3 * this.p).normalize(); G.l.copy(D.w(this.E - 0.62, 0.30, 1.22)); G.lf.copy(up).addScaledVector(lf, -0.25).addScaledVector(fw, 0.2).normalize(); G.ln.copy(fw); G.lean = 0.10 - this.p * 0.18; h.grip = G;
  }
  insert(): void { this.run = true; this.p = 0; this.nt = 0; this.gap = 5; this.t = 0; this.o.h.goal('按住 {use} 拉下拉桿（0／6）', false); this.say('r28', A, '拉桿卡住了。按著，不要放！', this.E - 3); this.wave(3, 0); }
  hp(): number | null { return this.run ? 1 - this.p : null; }
  leave(): void { super.leave(); this.stop(); }
  end(): void { super.end(); this.stop(); }
}
