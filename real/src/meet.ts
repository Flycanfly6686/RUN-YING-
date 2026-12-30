// 曲立立那條路：開不完的會。要打卡的時候鐘往後退，拉出一條走道；整間會議室的人站起來狂笑，在後面追
import * as THREE from 'three';
import { Rig, P, mix, type Pose } from './rig';
import { obb, type Obb } from './level';
import { ang } from './f9';
import { Way, type WayHost } from './ways';

const V = THREE.Vector3, rnd = (a: number, b: number) => a + Math.random() * (b - a), clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp, ease = (k: number) => k * k * (3 - 2 * k), pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
/** 會議廳的底牆、走道轉彎的那一格、右邊盡頭（和 build3.py 一樣） */
const WALL = 50.4, UC = 87, UM = 85.7, VE = -9.3, CLK = 0.38;
/** 過了這裡（走道盡頭），他們繼續追，但轉彎的那一兩秒不會直接抓到 */
const LAST = 81;
const WHO3 = ['suit', 'woman', 'worker'] as const;
const SITC = P({ hip: [0, -0.36, 0.03], torso: [0.01, 0, 0], head: [0.02, 0, 0], thigh: [1.5, 1.46], open: [0.14, 0.14], knee: [1.45, 1.5], handL: [0.14, 0.72, 0.32], handR: [-0.14, 0.72, 0.32], curl: 0.35 });
const TURN = (a: number, k = 1): Pose => ({ ...SITC, torso: [0.01, a * 0.28 * k, 0], head: [0.02, a * 0.6 * k, 0] });
const STARE = P({ torso: [0.03, 0, 0], head: [0.05, 0, 0], handL: [0.24, 0.80, 0.04], handR: [-0.24, 0.80, 0.04], curl: 0.3 });
/** 狂笑：一下仰頭、一下彎腰，肩膀一直抖；有的人指著你 */
const LAUGH = (t: number, s: number, point: boolean): Pose => { const b = Math.sin(t * 1.9 + s), j = Math.sin(t * 27 + s * 3) * 0.03; return P({ hip: [0, -0.02 - Math.max(0, b) * 0.05, -0.03 * b], torso: [-0.06 + 0.40 * b + j * 1.8, 0.16 * Math.sin(t * 0.8 + s), 0.08 * Math.sin(t * 1.3 + s)], head: [-0.16 - 0.34 * b + j * 1.4, 0, 0.26 * Math.sin(t * 0.9 + s * 2)], knee: [0.12 + Math.max(0, b) * 0.2, 0.10 + Math.max(0, b) * 0.2], thigh: [0.06 + Math.max(0, b) * 0.12, 0.05 + Math.max(0, b) * 0.12], handL: [0.06, 1.03 + j, 0.24 + 0.05 * b], handR: point ? [-0.12, 1.42 + j, 0.56] : [-0.05, 0.99 + j, 0.26 + 0.05 * b], curl: 0.55 }); };
/** 追：手往前伸，頭歪一邊，還在笑 */
const CHASE = (ph: number, t: number, s: number): Pose => { const q = Math.sin(ph), c = Math.cos(ph), j = Math.sin(t * 27 + s * 3) * 0.02; return P({ hip: [0, -0.05 + Math.abs(c) * 0.03, 0], torso: [0.32 + j, -q * 0.16, 0], head: [-0.26 + j, 0, 0.34 * Math.sin(s * 5) + 0.10 * Math.sin(t * 2.2 + s)], thigh: [0.25 + q * 0.88, 0.25 - q * 0.88], knee: [0.35 + Math.max(0, c) * 1.3, 0.35 + Math.max(0, -c) * 1.3], handL: [0.17, 1.36 + j * 2, 0.50 - q * 0.16], handR: [-0.17, 1.33 - j * 2, 0.50 + q * 0.16], curl: 0.14 }); };
/** 每個人嘴巴張多開 */
const HA = (t: number, s: number) => 0.62 + 0.38 * Math.abs(Math.sin(t * 9.5 + s * 2)) * (0.7 + 0.3 * Math.sin(t * 2.1 + s));

/** 跟原本的人同一張臉，多一個狂笑的變形；材質直接用原本的 */
function cast(src: Record<string, THREE.Object3D>, pre: string): Record<string, THREE.Object3D> {
  const o: Record<string, THREE.Object3D> = {}; for (const w of WHO3) { const m = new Map<string, THREE.Material>(); src[w].traverse((q) => { const x = (q as THREE.Mesh).material as THREE.Material | undefined; if (x) m.set(x.name, x); }); const c = src[pre + w]; c.traverse((q) => { const x = q as THREE.Mesh; if (x.isMesh) x.material = m.get((x.material as THREE.Material).name) ?? x.material; }); o[w] = c; } return o;
}
const morphs = (r: Rig): THREE.Mesh[] => { const L: THREE.Mesh[] = []; r.model.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.morphTargetInfluences?.length) L.push(m); }); return L; };
/** 把擺好姿勢的人變成不會動的網格，才能一次畫很多個 */
function freeze(r: Rig, laugh: number): { g: THREE.BufferGeometry; m: THREE.Material }[] {
  r.root.position.set(0, 0, 0); r.root.rotation.set(0, 0, 0); r.root.updateMatrixWorld(true); const out: { g: THREE.BufferGeometry; m: THREE.Material }[] = [], M = new THREE.Matrix4(), S = new Float32Array(16);
  r.model.traverse((o) => { const s = o as THREE.SkinnedMesh; if (!s.isSkinnedMesh) return; s.skeleton.update(); const ge = s.geometry, A = ge.attributes, p = A.position, n = A.normal, si = A.skinIndex, sw = A.skinWeight, mp = laugh ? ge.morphAttributes.position?.[0] : undefined, N = p.count, P3 = new Float32Array(N * 3), N3 = new Float32Array(N * 3), B = s.skeleton.boneMatrices!, b = s.bindMatrix, v = new V(), w = new V();
    for (let i = 0; i < N; i++) { v.fromBufferAttribute(p, i); if (mp) v.addScaledVector(w.fromBufferAttribute(mp, i), laugh); S.fill(0); for (let k = 0; k < 4; k++) { const q = sw.getComponent(i, k); if (!q) continue; const j = si.getComponent(i, k) * 16; for (let e = 0; e < 16; e++) S[e] += B[j + e] * q; } M.fromArray(S).multiply(b); v.applyMatrix4(M); P3.set([v.x, v.y, v.z], i * 3); v.fromBufferAttribute(n, i).transformDirection(M); N3.set([v.x, v.y, v.z], i * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P3, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N3, 3)); if (A.uv) g.setAttribute('uv', A.uv); g.setIndex(ge.index); out.push({ g, m: (s.material as THREE.Material).clone() }); });
  return out;
}
type Look = 'sit' | 'left' | 'right' | 'la' | 'lb' | 'st' | 'ra' | 'rb';
/** 後面幾排的人：一種姿勢畫一次 */
class Extras {
  readonly g = new THREE.Group(); private sets = new Map<string, { a: THREE.InstancedBufferAttribute; m: THREE.InstancedMesh[] }>();
  constructor(rigs: Record<string, Rig>, n: number) {
    const K: [Look, Pose, number][] = [['sit', SITC, 0], ['left', TURN(1.55), 0], ['right', TURN(-1.55), 0], ['st', STARE, 0], ['la', LAUGH(0, 1.5, false), 1.1], ['lb', LAUGH(0, -1.4, false), 0.8], ['ra', CHASE(1.2, 0, 0.3), 1.1], ['rb', CHASE(1.2 + Math.PI, 0, -0.3), 0.9]];
    for (const w of WHO3) for (const [k, p, l] of K) { const r = rigs[w]; r.apply(p); const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 16), 16); a.setUsage(THREE.DynamicDrawUsage); const m = freeze(r, l).map((q) => { const i = new THREE.InstancedMesh(q.g, q.m, 1); i.instanceMatrix = a; i.count = 0; i.frustumCulled = false; i.receiveShadow = true; this.g.add(i); return i; }); this.sets.set(w + k, { a, m }); }
  }
  begin(): void { for (const s of this.sets.values()) for (const m of s.m) m.count = 0; }
  add(w: string, k: Look, M: THREE.Matrix4): void { const s = this.sets.get(w + k)!, i = s.m[0].count; M.toArray(s.a.array as Float32Array, i * 16); for (const m of s.m) m.count = i + 1; }
  end(): void { for (const s of this.sets.values()) { for (const m of s.m) m.visible = m.count > 0; if (s.m[0].count) s.a.needsUpdate = true; } }
}
interface Man { w: string; u: number; v: number; s: number; k: Look; sc: number; /** 站起來後的位置 */ x: number; z: number; f: number }
interface Actor { w: string; rig: Rig; mo: THREE.Mesh[]; u: number; v: number; s: number; look: number; cur: Pose; ph: number; lane: number; off: number; pu: number; pv: number; f: number; sp: number; point: boolean; sh: THREE.Object3D[] }
type Gen = Generator<number>;
type St = 'sit' | 'scene' | 'run' | 'dead' | 'quiet' | 'done';
/** 燈一亮，前面八個人已經站到走道上 */
const CROWD: [number, number][] = [[46.1, 0.62], [46.25, -0.58], [45.5, 1.42], [45.6, -1.40], [45.25, 0.02], [44.5, -0.80], [44.4, 0.86], [43.8, 0.05]];
const FRONT = [45.6, 43.4, 41.2, 39.0], ROWS = [34.6, 36.8, 39.0, 41.2, 43.4, 45.6], COLS = [-3.9, -2.8, -1.7, 1.7, 2.8, 3.9], EMPTY = new Set(['34.6,-3.9', '39,3.9', '41.2,-3.9', '45.6,3.9']);
type Snd = { stop(t?: number): void; gain: GainNode; rate?: AudioParam };

export class Meet extends Way {
  /** 看過一次回頭那段，之後重來就不再演 */
  private static seen = false;
  st: St = 'sit'; readonly clock = new THREE.Group(); private wall = new THREE.Group(); private g = new THREE.Group(); private act: Actor[] = []; private men: Man[] = []; private ex: Extras; private q = 0; private bend = 0; private T = 0; private mad = 0; private slow = 0; private wait = 0; private tip = false; private up = false; private lead = 0; private gap = 9; private t1 = 0; private a: Snd | null = null; private b: Snd | null = null; private c: Snd | null = null; private cAt = { x: 0, y: 1.5, z: 0 }; private mur = 3; private fl = 0; private gW: Obb; private gA: Obb; private gB: Obb; private stepT = 0; private endT = 0; private M = new THREE.Matrix4(); private Q = new THREE.Quaternion(); private p3 = new V(); private s3 = new V(); /** 正在跳臉 */ private face = false;
  constructor(k: number, o: WayHost) {
    super(k, o); const { d } = this, src = cast(o.src, 'c_'), low = cast(o.src, 'x_'), rigs: Record<string, Rig> = {}; for (const w of WHO3) rigs[w] = new Rig(low[w]); this.ex = new Extras(rigs, 32); this.g.add(this.ex.g); o.root.add(this.g, this.clock, this.wall);
    this.clock.position.copy(d.w(WALL - CLK, 0)); this.clock.rotation.y = d.f; this.wall.position.copy(d.w(WALL, 0)); this.wall.rotation.y = d.f; this.clock.updateMatrixWorld(true); this.wall.updateMatrixWorld(true); const c = o.lv.root.getObjectByName('clk1'), w = o.lv.root.getObjectByName('plug1'); if (c) this.clock.attach(c); if (w) this.wall.attach(w); this.wall.scale.set(1.012, 1.006, 1);   // 比洞口大一點點，藏在牆後面，才看不到接縫
    { const m = new THREE.MeshStandardMaterial({ color: 0x3a2314, roughness: 0.55, envMapIntensity: 0.4 }); for (const [v, y, w1, h1] of [[1.31, 1.36, 0.07, 2.72], [-1.31, 1.36, 0.07, 2.72], [0, 2.71, 2.69, 0.07]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(w1, h1, 0.035), m); b.position.copy(d.w(WALL - 0.012, v, y)); b.rotation.y = d.f; b.receiveShadow = true; o.root.add(b); } }   // 牆上的木框：遮住接縫
    const X = (u: number, v: number, a: number, b: number) => { const q = d.w(u, v); return obb(q.x, q.z, a, b, 5, d.a); }; this.gW = X(WALL + 0.05, 0, 0.1, 2.6); this.gA = X(WALL - CLK, 0, 0.46, 0.74); this.gB = X(UM, VE + CLK, 0.74, 0.46);
    let i = 0; for (const u of FRONT) for (const v of [1.7, -1.7]) { const w = WHO3[(i * 2 + (v > 0 ? 0 : 1)) % 3], r = new Rig(src[w]), sh: THREE.Object3D[] = []; r.model.traverse((q) => { if ((q as THREE.Mesh).isMesh) sh.push(q); }); this.g.add(r.root); this.act.push({ w, rig: r, mo: morphs(r), u, v, s: rnd(0, 6.28), look: 0, cur: SITC, ph: rnd(0, 6), lane: [0.55, -0.5, 0.15, -0.8, 0.8, -0.2, 0.45, -0.6][i], off: [0, 0.5, 1.15, 1.6, 0.95, 2.3, 2.6, 3.2][i], pu: u, pv: v, f: 0, sp: 0, point: i === 1 || i === 2 || i === 5, sh }); i++; }
    for (const u of ROWS) for (const v of COLS) if (!EMPTY.has(u + ',' + v) && !(Math.abs(v) === 1.7 && FRONT.includes(u))) this.men.push({ w: WHO3[(this.men.length * 5 + (u > 40 ? 1 : 0)) % 3], u, v, s: rnd(0, 6.28), k: 'sit', sc: rnd(0.98, 1.06), x: 0, z: 0, f: 0 });
    this.g.visible = false; this.home();
  }
  /** 現在不能存檔、不能插卡 */
  get hot(): boolean { return this.st !== 'sit' && this.st !== 'done'; }
  get mute(): boolean { return this.hot && this.st !== 'quiet'; }
  get fear(): number { return this.st === 'run' || this.st === 'dead' ? clamp(1.15 - this.gap / 6, 0.45, 1) : this.st === 'scene' ? 0.6 : 0; }
  /** 鐘的前面 out 公尺、高 y 的地方 */
  front(out: number, y = 0, side = 0): THREE.Vector3 { return new V(side, y, out - CLK).applyQuaternion(this.clock.quaternion).add(this.clock.position); }
  walls(): Obb[] { return [this.gW, this.gA, this.gB]; }
  show(on: boolean): void { if (!this.face) this.g.visible = on && this.set_ && !['quiet', 'done'].includes(this.st); }
  /** 鐘和牆退了多遠；bend：在盡頭往右彎 */
  private move(): void {
    const { d } = this, q = this.q, e = ease(clamp(this.bend, 0, 1)), far = q >= UC - WALL - 0.01; this.wall.position.copy(d.w(WALL + 0.004 + q, 0)); this.wall.visible = !far; const u = lerp(WALL - CLK + q, UM, clamp(e * 2.2, 0, 1)), v = lerp(0, VE + CLK, e); this.clock.position.copy(d.w(u, v)); this.clock.rotation.y = d.f + ang(Math.atan2(-d.s, -d.c) - d.f) * clamp(e * 2.6, 0, 1); this.clock.visible = true;
    const w = d.w(WALL + 0.05 + (far ? 200 : q), 0), a = d.w(WALL - CLK + (e > 0 ? 200 : q), 0), b = d.w(UM, e > 0.9 ? VE + CLK : 200); this.gW.x = w.x; this.gW.z = w.z; this.gA.x = a.x; this.gA.z = a.z; this.gB.x = b.x; this.gB.z = b.z;
  }
  /** 把牆關回去：走道的入口不見了 */
  private seal(): void { const { d } = this, w = d.w(WALL + 0.05, 0); this.wall.visible = true; this.wall.position.copy(d.w(WALL + 0.004, 0)); this.gW.x = w.x; this.gW.z = w.z; }
  private home(): void { this.q = this.bend = 0; this.move(); }
  private quiet(t = 0.02): void { this.a?.stop(t); this.b?.stop(t); this.c?.stop(t); this.a = this.b = this.c = null; }
  reset(done: boolean, u: number): void { super.reset(done, u); this.quiet(); this.st = done ? 'done' : 'sit'; this.up = false; this.mad = 0; this.face = false; this.mur = 3; this.fl = 0; this.home(); this.o.h.dash = false; this.g.visible = false; for (const a of this.act) { a.look = 0; a.cur = SITC; a.pu = a.u; a.pv = a.v; a.sp = 0; a.rig.root.visible = true; for (const m of a.mo) m.morphTargetInfluences![0] = 0; } for (const m of this.men) m.k = 'sit'; }
  private set_ = false;
  place(): void { this.set_ = true; if (this.st === 'sit') this.g.visible = true; }
  /** 要插卡了：第一次插不進去 */
  grab(): boolean { if (this.st !== 'sit') return false; const { h } = this.o; h.auto(); h.run(() => this.flee()); return true; }
  insert(): void { this.run = true; this.t = 0; this.o.h.goal('', false); }
  leave(): void { super.leave(); if (this.st !== 'done') { this.quiet(); if (this.st !== 'sit') this.o.h.hum(0.12); this.o.h.dash = false; this.o.h.bare(0); this.st = 'sit'; this.reset(false, 0); } }
  end(): void { super.end(); this.quiet(); this.o.h.hum(0.12); this.st = 'done'; this.o.h.dash = false; this.o.h.bare(0); this.g.visible = false; }
  /** 拖回去之後，鐘回到會議廳（已經打完了） */
  back(): void { this.home(); }
  targets(): THREE.Vector3[] | null { return this.st === 'sit' || this.st === 'quiet' ? [this.front(0.8, 2.28)] : []; }
  hp(): number | null { return null; }

  // ───────── 演出 ─────────
  private *over(s: number, f: (k: number) => void): Gen { for (let t = 0; t < s; t += 0.016) { f(t / s); yield 0.016; } f(1); }
  /** 全部的人站起來（燈黑掉的那一瞬間） */
  private stand(): void { this.up = true; const { d } = this; this.act.forEach((a, i) => { [a.pu, a.pv] = CROWD[i]; a.cur = STARE; a.look = 0; a.sp = 0; }); for (const m of this.men) { const p = d.w(m.u + 0.5, m.v * 0.86); m.x = p.x; m.z = p.z; m.k = 'st'; } }
  /** 貼在耳邊的笑聲：左右各一個 */
  private voices(): void { const { au } = this.o.h; this.quiet(); this.a = au.play('lnear0', { v: 0.001, loop: true, pan: -0.94, wet: 0.06, offset: rnd(0, 5) }); this.b = au.play('lnear1', { v: 0.001, loop: true, pan: 0.94, wet: 0.06, offset: rnd(0, 5) }); this.c = au.play('lcrowd', { v: 0.001, loop: true, at: this.cAt, ref: 3.2, wet: 0.5, offset: rnd(0, 6) }); }
  private vol(s: Snd | null, v: number, t = 0.12): void { if (s) s.gain.gain.setTargetAtTime(v, this.o.h.au.ctx.currentTime, t); }
  private *flee(): Gen {
    const { h } = this.o, { d } = this, p = h.player.p, au = h.au, again = Meet.seen, x0 = p.x, z0 = p.z, y0 = h.cam.rotation.y, p0 = h.cam.rotation.x, yF = y0 + ang(d.f - y0), hold = (y: number, t: number) => { p.x = x0; p.z = z0; h.player.v.set(0, 0, 0); h.look(y, t); }, at = () => { const q = this.front(0, 1.2); return { x: q.x, y: 1.2, z: q.z }; };
    this.st = 'scene'; h.bare(1); h.goal(''); h.player.crouch = false; au.play('paper', { v: 0.8, r: 1.2 }); this.o.dial(1, 0.98); yield* this.over(again ? 0.2 : 0.45, (k) => hold(lerp(y0, yF, ease(k)), lerp(p0, -0.06, ease(k))));
    // 鐘往後退，牆跟著拉長成走道，指針倒著走
    au.play('lever', { at: at(), v: 1.5, r: 0.6 }); au.play('rumble', { v: 1.3, r: 0.55 }); au.play('creak3', { at: at(), v: 1.8, r: 0.4, ref: 3 }); h.shake = 0.35; const far = 8.5, dur = again ? 0.9 : 2.3; if (!again) h.line('z28', '小創', '會議延長。', 0.2);
    yield* this.over(dur, (k) => { const e = again ? 1 - (1 - k) ** 2 : k * k * (1.7 - 0.7 * k); this.q = far * e; this.move(); this.o.dial(1, 0.98 - 1.6 * e); hold(yF, -0.05); h.shake = Math.max(h.shake, 0.10 * (1 - k)); });
    if (!again) {
      Meet.seen = true; au.play('latch', { at: at(), v: 1.2, r: 0.5, ref: 3 }); h.hum(0); this.fl = -1; yield* this.over(0.9, () => hold(yF, -0.05));   // 突然很安靜
      for (let i = 0; i < 6; i++) { const a = pick(this.act), q = d.w(a.u, a.v); au.play('creak' + (1 + (i % 3)), { at: { x: q.x, y: 0.7, z: q.z }, v: 1.3, r: rnd(0.75, 1.0), delay: i * 0.09 + rnd(0, 0.05), ref: 2 }); } yield* this.over(0.95, () => hold(yF, -0.05));
      // 強制回頭：全部的人都站著看你
      this.dark(0.02); h.lamp(0.05); au.play('pdown', { v: 0.7, r: 1.4 }); this.stand(); let lit = false; const eye = [x0, h.player.eye, z0], see = d.w(41, 0), key = d.w(47.6, 0, 2.5), look = (f: number) => { hold(yF + Math.PI, -0.04); h.cine(eye, [see.x, 1.42, see.z], f); };
      yield* this.over(0.52, (k) => { hold(yF + Math.PI * ease(k), -0.05); if (k > 0.72 && !lit) { lit = true; h.lamp(1); this.dark(1); this.o.key(key, 2.2); au.play('latch', { v: 0.6, r: 0.8 }); } }); yield* this.over(1.25, (k) => look(lerp(70, 62, k)));
      this.fl = 1; this.mad = 1; au.play('lburst', { v: 1.7, wet: 0.25 }); this.voices(); this.vol(this.c, 1.5, 0.5); h.shake = 0.7; h.flash(0.12, 0.5); yield* this.over(2.1, (k) => { look(lerp(62, 45, ease(k))); this.o.key(key, Math.random() < 0.2 ? 0.8 : 3.4); h.shake = Math.max(h.shake, 0.18); }); h.cine(null); this.o.key(null, 0);
      yield* this.over(0.36, (k) => hold(yF + Math.PI + Math.PI * ease(k), -0.04));
    } else { this.dark(0.02); this.stand(); this.mad = 1; this.fl = 1; yield* this.over(0.12, () => hold(yF, -0.05)); au.play('lburst', { v: 1.5, wet: 0.25 }); this.voices(); this.vol(this.c, 1.5, 0.3); h.shake = 0.5; h.hum(0); }
    h.banner('跑！', '{run}往前跑'); h.goal('跑！', false); this.st = 'run'; this.t1 = 0; this.gap = 3; this.slow = 0; this.tip = false; this.wait = again ? 0.9 : 1.7; this.lead = Math.max(...this.act.map((a) => a.pu)); h.dash = true;
  }
  /** 右彎：跳到臉上 */
  private *leap(): Gen {
    const { h } = this.o, { d } = this, p = h.player.p, au = h.au, J = this.act[0], b = d.w(0, -1).sub(d.w(0, 0)).setY(0).normalize(), e = new V(p.x, h.player.eye, p.z), f0 = new V(0, 0, -1).applyQuaternion(h.cam.quaternion), fb = Math.atan2(-b.x, -b.z), hd = new V(), t = new V(); this.st = 'scene'; h.dash = false; h.goal(''); this.q = UC - WALL; this.face = true; h.player.v.set(0, 0, 0); this.g.visible = true; for (const a of this.act) a.rig.root.visible = a === J; this.ex.begin(); this.ex.end();
    const x0 = p.x, z0 = p.z, put = (k: number, r: number, T: number) => { p.x = x0; p.z = z0; h.player.v.set(0, 0, 0); const l = lerp(1.55, 0.47, k); J.rig.apply(P({ torso: [0.20 + 0.10 * k, 0, 0.05 * Math.sin(T * 31)], head: [-0.16 - 0.12 * k + Math.sin(T * 40) * 0.05, Math.sin(T * 33) * 0.06, 0.26], thigh: [0.7, -0.1], knee: [0.9, 0.3], handL: [0.19, 1.50, 0.50 + 0.14 * k], handR: [-0.20, 1.46, 0.52 + 0.12 * k], curl: 0.5, hip: [0, -0.02, 0] })); J.rig.root.position.set(e.x + b.x * l, 0, e.z + b.z * l); J.rig.root.rotation.y = fb; for (const m of J.mo) m.morphTargetInfluences![0] = r; J.rig.root.updateMatrixWorld(true); J.rig.bone('Head').getWorldPosition(hd); hd.y += 0.055; };
    au.play('ljump', { v: 2.6, wet: 0.12 }); au.play('scream', { v: 1.1, r: 0.8, wet: 0.2 }); h.shake = 1; const kp = new V(e.x + b.x * 0.06, e.y - 0.34, e.z + b.z * 0.06); this.o.key(kp, 0.42); let T = 0;
    yield* this.over(0.17, (k) => { T += 0.016; put(ease(k) * 0.8, 1.0, T); t.copy(e).addScaledVector(f0, 1).lerp(hd, ease(k)); h.cine([e.x, e.y, e.z], [t.x, t.y, t.z], lerp(72, 62, k)); });
    yield* this.over(0.72, (k) => { T += 0.016; put(0.8 + 0.2 * k, 1.0 + 0.16 * Math.abs(Math.sin(T * 38)), T); h.shake = 0.55; h.cine([e.x, e.y, e.z], [hd.x, hd.y - 0.015, hd.z], lerp(62, 47, k)); this.o.key(kp, Math.random() < 0.22 ? 0.10 : 0.34 - 0.14 * k); });
    // 黑畫面，什麼聲音都沒有
    h.fade(1, 0.01); this.o.key(null, 0); this.quiet(0.01); h.shake = 0; this.g.visible = false; this.face = false; h.cine(null); au.play('thud', { v: 1.5, r: 0.55, wet: 0.1 }); const y = Math.atan2(-b.x, -b.z), c = d.w(UM, -4.3); p.set(c.x, 0, c.z); h.lie = true; h.lamp(0.8); this.dark(1); this.bend = 1; this.move(); this.seal(); yield* this.over(1.15, () => { h.player.v.set(0, 0, 0); p.x = c.x; p.z = c.z; h.player.eye = 0.34; h.look(y, 1.28); });
    // 躺在地上睜開眼睛，爬起來
    const lay = (pt: number, ey: number, yw = 0) => { h.player.v.set(0, 0, 0); p.x = c.x; p.z = c.z; h.player.eye = ey; h.look(y + yw, pt); }; h.fade(0, 1.5); au.play('breath1', { v: 0.8, r: 0.85 }); yield* this.over(1.7, (k) => lay(1.28 - 0.06 * k, 0.34, 0.05 * Math.sin(k * 4))); h.fade(1, 0.10); yield* this.over(0.2, () => lay(1.2, 0.34)); h.lie = false; h.fade(0, 0.35); au.play('cloth', { v: 0.9, r: 0.8 }); au.play('breath2', { v: 0.7 });
    yield* this.over(1.0, (k) => lay(lerp(0.34, 0.16, ease(k)), 0.44, 0.10 * Math.sin(k * 3))); au.play('cloth', { v: 0.8, r: 0.95 }); yield* this.over(1.5, (k) => lay(lerp(0.16, -0.02, ease(k)) - 0.16 * Math.sin(k * Math.PI), lerp(0.44, 1.58, ease(k)), 0.06 * Math.sin(k * 5) * (1 - k))); h.lamp(1); yield 0.5;
    this.st = 'quiet'; this.o.dial(1, 0.98); yield h.line('y52', '小穎', '人呢？', 0.3); h.goal('把曲立立的卡插進去', false);
  }
  private *caught(): Gen {
    const { h } = this.o, p = h.player.p, L = [...this.act].sort((a, b) => b.pu - a.pu), q = this.d.w(L[0].pu, L[0].pv), y0 = h.cam.rotation.y, y1 = y0 + ang(Math.atan2(-(q.x - p.x), -(q.z - p.z)) - y0), x0 = p.x, z0 = p.z; this.st = 'dead'; h.dash = false; this.t1 = 0; h.shake = 0.8; h.au.play('ljump', { v: 1.6, r: 0.85 }); this.o.key(new V(p.x, 1.30, p.z), 0.30);
    yield* this.over(0.26, (k) => { p.x = x0; p.z = z0; h.player.v.set(0, 0, 0); h.look(lerp(y0, y1, ease(k)), 0.02); }); this.a?.stop(1.3); this.b?.stop(1.3); this.c?.stop(1.3); this.a = this.b = this.c = null; h.kill();
  }

  // ───────── 每一格 ─────────
  tick(dt: number, u: number, v: number): void {
    const { h } = this.o, { d } = this, p = h.player.p; this.T += dt; this.t1 += dt;
    if (!this.on && u > 29.5) { this.on = true; h.goal('穿過會議廳，把卡插進去', false); if (!Meet.seen) this.say('r43', '阿昱', '那場會，到現在還沒散。走過去，別出聲。', 26); }
    // 燈：平常、閃、黑
    if (this.st === 'sit') { this.dark(1); this.o.dial(1, 0.95); if ((this.mur -= dt) < 0 && u > 31) { this.mur = rnd(4.5, 8); const m = pick(this.men), q = d.w(m.u, m.v); h.au.play(pick(['v_m1', 'v_m3', 'v_m4', 'v_m5', 'page', 'creak1']), { at: { x: q.x, y: 1.1, z: q.z }, v: 0.7, r: rnd(0.7, 0.85), ref: 1.6 }); } }
    else if (this.st === 'run') this.dark(Math.sin(this.T * 7.3) + Math.sin(this.T * 17.1) > 1.25 ? 0.25 : 1);
    else if (this.st === 'scene' && this.fl > 0) this.dark(Math.random() < 0.18 ? 0.3 : 1);
    if (this.st === 'run') this.chase(dt, u, v);
    if (this.run) { this.t += dt; const k = clamp(this.t / 2.6, 0, 1); this.o.dial(this.k, k); if (Math.floor(this.t * 2) !== Math.floor((this.t - dt) * 2)) h.au.play('tick', { v: 1.0, r: 0.8, wet: 0.8 }); if (k >= 1) { this.run = false; this.o.six(this.k); } }
    if (!this.face && this.g.visible) this.people(dt, u);
  }
  private chase(dt: number, u: number, v: number): void {
    const { h } = this.o, { d } = this, t = this.t1; this.gap = u - this.lead;
    // 鐘一直退：永遠在前面一段；到底了往右彎
    { const end = UC - WALL, g = Math.min(end, u - WALL + 15); if (this.q < g) { this.q = Math.min(g, this.q + dt * clamp((g - this.q) * 2.2 + 2.5, 2.5, 9)); if (this.q >= end) h.au.play('thud', { at: { ...this.front(0, 1) }, v: 2, r: 0.5, ref: 5 }); } if (this.q >= end) this.bend = Math.min(1, this.bend + dt * 0.55); this.move(); this.o.dial(1, 0.98 - this.q * 0.19); if ((this.stepT -= dt) < 0) { this.stepT = 0.42; const q = this.front(0, 1); if (this.bend < 1) h.au.play('creak' + (1 + Math.floor(rnd(0, 3))), { at: { x: q.x, y: 1, z: q.z }, v: 1.3, r: rnd(0.4, 0.55), ref: 4 }); } }
    // 帶頭的：太遠就加速，貼上來就跟著，一直在你背後
    this.endT = u > LAST ? this.endT + dt : 0; const s = this.endT > 0 && this.endT < 2.6 && this.gap < 1.9 ? 0.9 : this.gap > 6 ? 8 : this.gap > 4.5 ? 5.8 : this.gap > 2.9 ? 4.5 : this.gap > 2.1 ? 3.9 : this.gap > 1.5 ? 3.6 : 3.25, k = 0.06 + 0.94 * ease(clamp((t - this.wait) / 1.9, 0, 1)), run = Math.hypot(h.player.v.x, h.player.v.z); this.slow = run < 2 && t > this.wait + 1 ? this.slow + dt : Math.max(0, this.slow - dt * 0.5);
    this.lead += (this.slow > 0 && this.slow < 1 ? Math.min(s, 1.3) : s) * k * dt;   // 剛停下來的那一秒，他們故意慢慢靠近
    if (!this.tip && run < 3.3 && t > 1.6 && this.gap < 2.2) { this.tip = true; h.say('', '{run}，跑快一點！', 1.8); }
    const L = this.act; for (const a of L) { const want = this.lead - a.off, w = clamp((want - a.pu) * 4, 0, 6.2), o = a.pu; a.pu += w * dt; const lane = a.pu > 48 ? a.lane : a.v * 0.5; a.pv += clamp(lane + 0.14 * Math.sin(this.T * 1.7 + a.s) - a.pv, -2.4 * dt, 2.4 * dt); a.sp = lerp(a.sp, (a.pu - o) / Math.max(1e-4, dt), 0.2); const f = a.ph; a.ph += a.sp * dt * 2.55; if (a.sp > 1 && Math.sign(Math.sin(f)) !== Math.sign(Math.sin(a.ph))) { const q = d.w(a.pu, a.pv); h.au.play(pick(['shoe0', 'shoe1', 'shoe2', 'shoe3', 'shoe4', 'step1', 'step3']), { at: { x: q.x, y: 0.1, z: q.z }, v: 0.95, r: rnd(0.85, 1.05), ref: 1.8 }); } }
    // 笑聲在兩耳之間跑；快被抓到時，只剩一邊
    { const n = clamp(1.25 - (this.gap - 0.9) / 3.4, 0.22, 1.2), z = Math.sin(this.T * 1.9), one = this.gap < 1.55 && t > 1.2, sd = Math.sin(this.T * 0.9) > 0 ? 1 : -1; this.vol(this.a, one ? (sd < 0 ? 1.9 : 0.01) : n * (0.75 + 0.55 * z), one ? 0.05 : 0.12); this.vol(this.b, one ? (sd > 0 ? 1.9 : 0.01) : n * (0.75 - 0.55 * z), one ? 0.05 : 0.12); this.a?.rate?.setTargetAtTime(1 + n * 0.07, h.au.ctx.currentTime, 0.2); this.b?.rate?.setTargetAtTime(1 + n * 0.07, h.au.ctx.currentTime, 0.2); const q = d.w(this.lead - 1.5, 0); this.cAt.x = q.x; this.cAt.z = q.z; this.vol(this.c, 1.5, 0.3); }
    if (!h.busy && !h.gone && this.gap < 0.78) { h.run(() => (u > 84 ? this.leap() : this.caught())); return; }   // 已經到盡頭：追上也是跳臉，不算死
    // 右彎：追到最後一刻，轉過去的瞬間才跳臉
    if (u > 84.6 && !h.gone && !h.busy) { const f = new V(0, 0, -1).applyQuaternion(h.cam.quaternion), b = d.w(0, -1).sub(d.w(0, 0)); if (v < -0.45 || (u > 84.95 && f.dot(b) > 0.45)) h.run(() => this.leap()); }
  }
  private people(dt: number, pu: number): void {
    const { h } = this.o, { d } = this, p = h.player.p, T = this.T, run = this.st === 'run' || this.st === 'dead';
    this.ex.begin(); for (const a of this.act) {
      let q = d.w(a.pu, a.pv), tgt: Pose, m = 0, rate = 10; const face = d.f + Math.PI; let f = face; const near = Math.hypot(q.x - p.x, q.z - p.z);
      if (!this.up && near > 6.5) { a.look = 0; a.cur = SITC; a.rig.root.visible = false; if (this.o.on(q.x, q.z)) { this.Q.setFromEuler(new THREE.Euler(0, face, 0)); this.ex.add(a.w, 'sit', this.M.compose(this.p3.set(q.x, 0, q.z), this.Q, this.s3.setScalar(1))); } continue; }   // 遠的跟後排的人一起畫
      if (!this.up) { const w = clamp(ang(Math.atan2(p.x - q.x, p.z - q.z) - face), -2.2, 2.2), on = near < 5.5 && pu < a.u + 3.4, s = this.o.seen(a.rig.root); a.look = clamp(a.look + (on ? (s ? 0.35 : 1.6) : s ? 0 : -1.2) * dt, 0, 1); tgt = TURN(w, a.look); rate = 5; if (on && !a.point && a.look > 0.3 && a.look - 0.35 * dt < 0.3 && Math.random() < 0.5) h.au.play('creak2', { at: { x: q.x, y: 0.8, z: q.z }, v: 0.6, r: 1.2 }); }
      else if (this.st === 'dead') { const i = this.act.indexOf(a), an = Math.atan2(-Math.sin(h.cam.rotation.y), -Math.cos(h.cam.rotation.y)) + [0.02, -0.55, 0.6, -1.0, 1.05, -1.5, 1.6, 0.3][i], R = i === 7 ? 1.5 : 0.62 + 0.10 * (i % 3), wx = p.x + Math.sin(an) * R, wz = p.z + Math.cos(an) * R, e = 1 - Math.exp(-dt * 9), [cu, cv] = d.uv(lerp(q.x, wx, e), lerp(q.z, wz, e)); a.pu = cu; a.pv = clamp(cv, -1.1, 1.1); q = d.w(a.pu, a.pv); f = Math.atan2(p.x - q.x, p.z - q.z); tgt = { ...LAUGH(T * 1.4, a.s, false), torso: [0.26, 0, 0], handL: [0.20, 1.44, 0.40], handR: [-0.20, 1.46, 0.40] }; m = 1.15 * HA(T, a.s); }
      else if (run) { tgt = a.sp > 0.6 ? CHASE(a.ph, T, a.s) : LAUGH(T, a.s, false); m = 1.15 * HA(T, a.s); rate = 14; f = face; }
      else if (this.mad) { tgt = LAUGH(T, a.s, a.point); m = 1.1 * HA(T, a.s); f = Math.atan2(p.x - q.x, p.z - q.z); rate = 12; } else { tgt = STARE; f = Math.atan2(p.x - q.x, p.z - q.z); }
      a.cur = mix(a.cur, tgt, 1 - Math.exp(-dt * rate)); const vis = this.o.on(q.x, q.z); a.rig.root.visible = vis; if (!vis) continue; for (const x of a.mo) x.morphTargetInfluences![0] = lerp(x.morphTargetInfluences![0], m, 0.5); a.rig.apply(a.cur); if (this.mad && a.point && this.st === 'scene') a.rig.curl('Right', 1.25, 0); a.rig.root.position.set(q.x, 0, q.z); a.rig.root.rotation.y = f; const sh = near < 4.5; for (const c of a.sh) c.castShadow = sh;
    }
    let i = 0; for (const m of this.men) {
      let x: number, z: number, f = d.f + Math.PI, y = 0, tl = 0; i++;
      if (!this.up) { const q = d.w(m.u, m.v); x = q.x; z = q.z; if (!this.o.on(x, z) || Math.random() < dt * 0.05) { const w = ang(Math.atan2(p.x - x, p.z - z) - f), n = Math.hypot(p.x - x, p.z - z) < 7 && pu > m.u - 1.2; if (!this.o.on(x, z)) m.k = !n || Math.abs(w) < 0.6 ? 'sit' : w > 0 ? 'left' : 'right'; } }
      else if (run && this.t1 > 0.9) { const n = i - 1, q = d.w(this.lead - 5.2 - Math.floor(n / 3) * 0.72 - (n % 3) * 0.2, [-0.78, 0, 0.78][n % 3] + 0.12 * Math.sin(T * 1.3 + m.s)); x = q.x; z = q.z; const c = Math.sin(T * 8.6 + m.s); m.k = c > 0 ? 'ra' : 'rb'; y = Math.abs(c) * 0.04; tl = 0.05 * Math.sin(T * 4.3 + m.s); if (this.lead < 53 + (n / 3) * 0.72) { const e = clamp((this.t1 - 0.9) / 1.6, 0, 1); x = lerp(m.x, x, e); z = lerp(m.z, z, e); } }
      else { x = m.x; z = m.z; f = Math.atan2(p.x - x, p.z - z); if (this.mad) { m.k = Math.sin(T * 6.1 + m.s) + Math.sin(T * 2.3 + m.s * 2) > 0 ? 'la' : 'lb'; y = Math.abs(Math.sin(T * 13 + m.s)) * 0.02; tl = 0.06 * Math.sin(T * 3.1 + m.s); } }
      if (!this.o.on(x, z)) continue; this.Q.setFromEuler(new THREE.Euler(0, f, tl, 'YXZ')); this.ex.add(m.w, m.k, this.M.compose(this.p3.set(x, y, z), this.Q, this.s3.setScalar(m.sc)));
    } this.ex.end();
  }
  debug(): unknown { return this; }
}
