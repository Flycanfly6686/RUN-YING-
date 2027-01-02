// 9F 會議室：玻璃走廊 → 消防斧 → 走不出去的會議室（聽秒針）→ 蘇經理的投影機
import { NOOK } from './beams';
import { cardFlat } from './cards';
import { aim, slide } from './shot';
import * as THREE from 'three';
import { Rig, P, mix, type Pose } from './rig';
import { Lead, thru } from './lead';
import { push, sees, route, doors9, SEATS9, type Level, under, ammo, riding } from './level';
import { Hall, REST, TIRED } from './hall';
import type { Sound } from './audio';
import { stick } from './audio';
import { show, FORM, CARD2 } from './docs';
import type { Extra } from './save';

const V = THREE.Vector3, rnd = (a: number, b: number) => a + Math.random() * (b - a), clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
type Gen = Generator<number>;
/** main.ts 給的東西 */
export interface Grip { r: THREE.Vector3; rf: THREE.Vector3; rn: THREE.Vector3; rc: number; l: THREE.Vector3; lf: THREE.Vector3; ln: THREE.Vector3; lc: number; lean: number }
export interface Host {
  scene: THREE.Scene; cam: THREE.PerspectiveCamera; au: Sound; beam: THREE.SpotLight;
  player: { p: THREE.Vector3; v: THREE.Vector3; eye: number; crouch: boolean };
  phase: number; nails: number; cards: number; /** 試玩網址，不留紀錄 */ readonly trial: boolean; shake: number; doorGoal: number; readonly gone: boolean; readonly answered: boolean; readonly busy: boolean; readonly gunUp: boolean;
  /** 跟 line 一樣排隊，可以指定從哪裡傳來 */ speak(id: string, who: string, t: string, o: { v?: number; at?: { x: number; y: number; z: number }; delay?: number; ref?: number; wet?: number }, gap?: number): number;
  line(id: string, who: string, t: string, gap?: number): number; /** 一次只有一個人講話 */ mono<T extends { stop(t?: number): void }>(v: T): T; say(who: string, t: string, d?: number): void; ring(): void; hang(): void; goal(t: string, done?: boolean): void; banner(t: string, sub: string): void; run(g: () => Gen): void; auto(): void; flash(d: number, k: number): void;
  readonly noise: number; unring(): void; hemi(v: number): void; lockTorch(b: boolean): void; plAt(i: number, x: number, y: number, z: number): void; hide(o: Hide | null): void; readonly hidden: boolean; cine(p: number[] | null, t?: number[], fov?: number): void; ground(y: number): void; sun(v: number): void; fade(v: number, sec: number, white?: boolean): void; stage12(on: boolean): void; bare(n: number): void; missing(): number[]; desk(on: boolean): void;
  /** 連發釘槍剩幾發（只有地牢有） */ rapid: number | null; warp(n: number, ph: number, x: number, z: number, yaw: number): Gen; /** 換過去之後那一層的開場 */ readonly floorArrive: () => Gen; /** 按了幾次 E（連按用） */ readonly taps: number; /** 兩隻手放在世界裡的某個東西上（r、l 是手掌握住的點，f 是手指方向，n 是掌心朝向） */ grip: Grip | null; /** E 現在有沒有按著 */ readonly eHeld: boolean; /** 準星對著哪個可以互動的東西 */ readonly aim: string | null; /** 畫面中間的問題（t＝null 收起來；k＝剩下的時間比例） */ ask(t: string | null, k: number): void; /** 這一格按了 Y 還是 N */ yn(): 'Y' | 'N' | null; /** 拚命跑：手擺起來，跑得比較快 */ dash: boolean; /** 在桌子底下 */ readonly under: boolean; /** 只玩一關的測試網址 */ readonly solo: string | null; /** 自己的手慢慢變成光（0～1） */ soul(k: number): void; /** 右手拿著自己的紙卡 */ mine: boolean; readonly mineAt: THREE.Object3D; /** 躺在地上（身體跟著鏡頭往後仰） */ lie: boolean; /** 手電筒亮度倍率 */ lamp(k: number): void; /** 電梯車廂的燈（1＝亮） */ car(k: number): void; look(yaw: number, pitch: number): void; heavy: number | null; readonly torch: THREE.SpotLight; readonly torchOn: boolean; pl(i: number, v: number, c?: number): void; env(v: number): void; force(): void; go(n: number): Gen;
  hurt(x: number, z: number): void; /** 直接死 */ kill(): void; gateShut(b: boolean): void; hum(v: number): void; /** more＝多一個「後來的事」 */ finish(html: string, more?: boolean): void; /** 1：手機在口袋震動，等玩家按 E 拿出來看對話；2：「已讀」跳出來 */ mail(k: 1 | 2): void; readonly mailUp: boolean; use(u: { id: string; at: THREE.Vector3; r: number; label: () => string | null; go: () => void }): void;
}
/** 躲在櫃子裡：人固定在裡面，只能轉一點點頭 */
export interface Hide { x: number; z: number; yaw: number; out: () => void }
/** 每一層都要有的東西，main.ts 只認這個 */
export interface Floor { readonly root: THREE.Group; live: boolean; burn: number; fear: number; readonly hold: THREE.Object3D | null; readonly busy: boolean; readonly pl: number[][]; set(ph: number, e?: Extra): void; off(): void; arrive(): Gen; targets(): THREE.Vector3[]; hp(): number | null; shot(o: THREE.Vector3, d: THREE.Vector3, wd: number, pow: number): boolean; near(x: number, y: number, z: number): boolean; extra(): Extra; /** 現在可以打的敵人（輔助瞄準用） */ foes?(): (Rig | THREE.Vector3)[]; /** 自動開槍可以打的：現在開槍真的有用的才算（沒寫就跟 foes 一樣） */ autos?(): (Rig | THREE.Vector3)[]; tick(dt: number): void; noSave(): string; spot(): [number, number, number] | null; debug(): unknown }
const A = '阿昱', Y = '小穎', M = '蘇經理';
const SIT = P({ hip: [0, -0.36, -0.03], torso: [0.20, 0, 0], head: [0.05, 0, 0], thigh: [1.5, 1.46], open: [0.13, 0.13], knee: [1.42, 1.5], handL: [0.15, 0.80, 0.36], handR: [-0.15, 0.80, 0.36], tip: 1, curl: 0.35 });
export const FALL = P({ hip: [0, -0.86, -0.12], pelvis: [1.35, 0, 0.1], torso: [0.15, 0.2, 0.05], head: [-0.15, 0.7, 0.2], thigh: [-1.35, -1.15], knee: [0.1, 0.5], handL: [0.34, 0.07, 0.88], handR: [-0.30, 0.07, 0.62], curl: 0.6 });
/** 往後倒：仰躺 */
export const FALLB = P({ hip: [0, -0.80, 0.05], pelvis: [-1.42, 0.05, 0.06], torso: [-0.10, 0.12, 0], head: [0.12, 0.5, 0.1], thigh: [1.30, 1.52], open: [0.16, 0.24], knee: [0.55, 0.05], foot: [-1.0, -1.15], handL: [0.52, 0.08, -0.38], handR: [-0.46, 0.08, -0.10], curl: 0.3 });
export const ang = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const step = (ph: number, r: number): Pose => { const s = Math.sin(ph), c = Math.cos(ph); return P({ hip: [0, -0.03, 0], pelvis: [0, s * 0.1, 0], torso: [0.10 + r * 0.2, -s * 0.1, 0], head: [-0.05 - r * 0.15, 0, 0.12 * r], thigh: [s * 0.5, -s * 0.5], knee: [0.1 + Math.max(0, c) * 0.7, 0.1 + Math.max(0, -c) * 0.7], handL: [0.27 - r * 0.1, 0.82 + r * 0.55, 0.05 - s * 0.14 + r * 0.5], handR: [-0.27 + r * 0.1, 0.82 + r * 0.5, 0.05 + s * 0.14 + r * 0.52], curl: 0.35 + r * 0.3 }); };

/** 與會者：你看著，他就不動；移開視線，他就靠近 */
class Guest {
  rig: Rig; x = 0; z = 0; face = 0; mode: 'off' | 'sit' | 'stalk' | 'dead' = 'off'; hp = 3; ph = Math.random() * 6; cool = 0; look = 0; seen = true; stare = false; private cur: Pose = SIT; private dir = new V(); private nav = 0; private t = 0;
  constructor(src: THREE.Object3D, private h: Host) { this.rig = new Rig(src); this.rig.root.visible = false; h.scene.add(this.rig.root); }
  sit(s: { x: number; y: number; rz: number }, stare = false): void { this.rig.clean(); this.x = s.x; this.z = -s.y; this.face = Math.PI + s.rz; this.mode = 'sit'; this.cur = SIT; this.look = stare ? 1 : 0; this.stare = stare; this.hp = 3; this.t = Math.random() * 9; this.draw(); }
  stand(x: number, z: number, f: number): void { this.x = x; this.z = z; this.face = f; this.mode = 'stalk'; this.hp = 3; this.cool = 1; this.seen = false; this.cur = step(this.ph, 0); this.draw(); }
  /** 坐著的人站起來：退到椅子後面 */
  rise(): void { if (this.mode !== 'sit') return; const x = this.x - Math.sin(this.face) * 0.55, z = this.z - Math.cos(this.face) * 0.55, o = { x, z }; for (let i = 0; i < 6; i++) { push(o, 0.22); for (const q of this.peers()) { const ex = o.x - q.x, ez = o.z - q.z, l = Math.hypot(ex, ez) || 1; if (l < 0.68) { o.x += (ex / l) * (0.7 - l); o.z += (ez / l) * (0.7 - l); } } } push(o, 0.22); this.stand(o.x, o.z, this.face); this.h.au.play('creak1', { at: { x, y: 0.8, z }, v: 1.1 }); }
  off(): void { this.mode = 'off'; this.rig.root.visible = false; }
  hurt(k: number): void { this.hp -= k; const at = stick(this, 1.2); this.h.au.play('soft' + Math.floor(rnd(0, 3)), { at }); if (this.hp <= 0) { this.mode = 'dead'; this.h.au.play('soft0', { at, v: 1.2, r: 0.7, delay: 0.5 }); this.h.au.play('groan4', { at, v: 0.6, r: 0.7 }); } }
  /** 附近還有誰（其他與會者、蘇經理） */
  peers: () => { x: number; z: number }[] = () => [];
  /** 不跟別人疊在一起：保持距離，往旁邊繞；繞不過去就先停著 */
  private apart(px: number, pz: number, k: number): void {
    const R = 0.68, near = (x: number, z: number) => this.peers().reduce((m, q) => Math.min(m, Math.hypot(x - q.x, z - q.z)), 99), was = near(px, pz);
    for (const q of this.peers()) { let ex = this.x - q.x, ez = this.z - q.z, l = Math.hypot(ex, ez); if (l >= R) continue; if (l < 1e-3) { ex = Math.sin(this.id); ez = Math.cos(this.id); l = 1; } const m = Math.min(R - l, k * 1.5), sd = this.id % 2 ? 1 : -1; this.x += (ex / l) * m - (ez / l) * sd * k * 0.8; this.z += (ez / l) * m + (ex / l) * sd * k * 0.8; }
    push(this as { x: number; z: number }, 0.21); const now = near(this.x, this.z); if (now < R - 0.08 && now < was) { this.x = px; this.z = pz; }
  }
  private static n = 0; private id = ++Guest.n;
  private draw(typ = 0): void { this.rig.root.visible = true; this.rig.apply(this.cur, typ * 2.2); this.rig.root.position.set(this.x, 0, this.z); this.rig.root.rotation.y = this.face; }
  update(dt: number, fru: THREE.Frustum): void {
    if (this.mode === 'off') return; this.t += dt; const p = this.h.player.p, dx = p.x - this.x, dz = p.z - this.z, d = Math.hypot(dx, dz), on = fru.intersectsSphere(sph.set(tmp.set(this.x, 0.95, this.z), 1.0)); this.rig.root.visible = on;
    if (this.mode === 'dead') { slide(this, this.rig, dt); this.cur = mix(this.cur, this.rig.back ? FALLB : FALL, 1 - Math.exp(-dt * 5)); this.draw(this.t += dt); return; }
    if (this.mode === 'sit') { if (!on && !this.stare) return; if (this.stare) { const a = clamp(ang(Math.atan2(dx, dz) - this.face), -2.3, 2.3), q = P({ ...SIT }); q.torso = [0.12, a * 0.34, 0]; q.head = [0, a * 0.62, 0]; this.cur = q; } this.draw(); return; }
    this.seen = fru.intersectsSphere(sph.set(tmp.set(this.x, 1.1, this.z), 0.32)) && (sees({ x: this.x, y: 1.55, z: this.z }, this.h.cam.position) || sees({ x: this.x, y: 1.0, z: this.z }, this.h.cam.position));
    this.cool -= dt; if (this.rig.push.lengthSq() > 0) slide(this, this.rig, dt, 0.21); if (this.seen || this.h.gone || this.h.busy) { if (this.rig.rocking) this.draw(); return; }
    if (this.cool > 0) return; if (d < 0.8) { this.cool = 5; this.h.hurt(this.x, this.z); return; }
    if ((this.nav -= dt) < 0) { this.nav = 0.2; const r = d < 1.6 && sees({ x: this.x, y: 1, z: this.z }, { x: p.x, y: 1, z: p.z }) ? new V(dx, 0, dz).normalize() : route(this, p); if (r) this.dir.copy(r); }
    const sp = d < 3 ? 1.8 : 2.43, o = this.ph, px = this.x, pz = this.z; this.x += this.dir.x * sp * dt; this.z += this.dir.z * sp * dt; push(this as { x: number; z: number }, 0.21); this.apart(px, pz, sp * dt); this.face += clamp(ang(Math.atan2(this.dir.x, this.dir.z) - this.face), -9 * dt, 9 * dt); this.ph += sp * dt * 2.6;
    if (Math.sign(Math.sin(o)) !== Math.sign(Math.sin(this.ph))) this.h.au.play('step' + Math.floor(rnd(0, 5)), { ref: 3.2, at: stick(this, 0.1), v: 1.0, r: 0.85 });
    this.cur = step(this.ph, clamp(1.6 - d * 0.35, 0, 1)); this.rig.apply(this.cur); this.rig.root.position.set(this.x, 0, this.z); this.rig.root.rotation.y = this.face;
  }
}
const sph = new THREE.Sphere(), tmp = new V();

/** 門：會轉開的門片，關著的時候擋人也擋視線 */
export class Door {
  g = new THREE.Group(); open = false; k = 0; box: number[];
  constructor(h: Host, readonly x: number, readonly z: number, ax: 'x' | 'z', private dir: number, private au: Sound, private max = 1.75) {   // ax：牆沿哪個方向；dir：往哪邊開
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.93, 2.08, 0.045), wood), n = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.17), brass), n2 = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.022, 0.022), brass), n3 = n2.clone(); w.position.set(0.465, 1.05, 0); n.position.set(0.85, 1.02, 0); n2.position.set(0.80, 1.02, 0.085); n3.position.set(0.80, 1.02, -0.085); this.g.add(w, n, n2, n3); this.g.traverse((o) => { o.castShadow = o.receiveShadow = true; });
    this.base = ax === 'x' ? 0 : Math.PI / 2; this.g.position.set(ax === 'x' ? x - 0.465 : x, 0, ax === 'x' ? z : z + 0.465); this.g.rotation.y = this.base; h.scene.add(this.g); this.box = ax === 'x' ? [x - 0.48, z - 0.05, x + 0.48, z + 0.05, 3, 0] : [x - 0.05, z - 0.48, x + 0.05, z + 0.48, 3, 0];
  }
  private base: number;
  set(o: boolean, quiet = false): void { if (o === this.open) return; this.open = o; if (!quiet) this.au.play(o ? 'dopen' : 'dclose', { at: stick(this, 1.1), v: 0.9, r: o ? 0.8 : 0.9 }); }
  snap(o: boolean): void { this.open = o; this.k = o ? 1 : 0; }
  update(dt: number): void { this.k = clamp(this.k + (this.open ? dt / 0.75 : -dt / 0.28), 0, 1); const e = this.k * this.k * (3 - 2 * this.k); this.g.rotation.y = this.base + e * this.max * this.dir; }
  get shut(): boolean { return this.k < 0.02; }
}
const wood = new THREE.MeshStandardMaterial({ color: 0x4a3020, roughness: 0.55, envMapIntensity: 0.25 }), brass = new THREE.MeshStandardMaterial({ color: 0x8a7446, roughness: 0.35, metalness: 0.7 }), plankM = new THREE.MeshStandardMaterial({ color: 0x8a6a42, roughness: 0.9, envMapIntensity: 0.2 });

const VX = [1.2, 3.7, 6.2];

export class Floor9 implements Floor {
  readonly pl = [[18.3, 2.4, -4.5, 1.1], [7.4, 2.3, -4.5, 0.45], [11.6, 1.6, -1.6, 0.7], [3.7, 2.3, -11.1, 0.9], [29.4, 1.7, -15.9, 1.3], [0, -9, 0, 0, 2.5], [0, -9, 0, 0, 2.1]];
  get hold(): THREE.Object3D | null { return this.axe.visible ? this.axe : null; } get busy(): boolean { return this.axeT > 0; }
  noSave(): string { const p = this.h.phase; return p === 104 || this.fear > 0.05 ? '危險的時候不能存檔。會從最近的自動存檔重來。' : p === 107 ? '等這段演完才能存檔。' : p === 103 && this.h.player.p.z < -7 ? '走出這裡才能存檔。' : ''; }
  spot(): [number, number, number] | null { return this.h.phase === 104 ? [10.4, -8.2, 0] : null; }
  readonly root = new THREE.Group(); readonly axe = new THREE.Group(); axeT = 0; fear = 0; burn = 0; round = 0;
  private hasAxe = false; private gotCard = false; private side = false; private guests: Guest[]; private lin: Rig; private hr: Rig; private hall: Hall;
  private H = { on: false, x: 15.4, ph: 0, gone: false, v: 0, wave: false }; private D: Record<string, Door>; private V3: Door[]; private planks: Record<'w' | 's', { m: THREE.Mesh; v: THREE.Vector3 | null; t: number }[]> = { w: [], s: [] };
  private clocks: { g: THREE.Group; hand: THREE.Mesh; live: boolean }[] = []; private right = 0; private tickT = 0; private T = 0; private moving = false; private called = false; private fru = new THREE.Frustum(); private pm = new THREE.Matrix4(); private tables = 0;
  private boxes: { m: THREE.Group; n: number; on: boolean; fall: number; boss: boolean; y: number }[] = []; private dropT = 12; private cards: THREE.Group; private cardM: THREE.Mesh; private tried = false; private tag = new V();
  constructor(private h: Host, private lv: Level, src: Record<string, THREE.Object3D>) {
    const { scene, au } = h; scene.add(this.root); this.root.add(lv.root); lv.root.traverse((o) => { o.renderOrder = o.parent?.name === 'shell' || o.name === 'shell' ? 2 : 1; });
    const held = (f: () => void) => { const n = scene.children.length; f(); for (const o of scene.children.slice(n)) this.root.add(o); };   // 這層的東西全部掛在 root 底下，換樓層一次藏起來
    this.guests = []; let lin!: Rig, hr!: Rig, D!: Record<string, Door>, V3!: Door[];
    held(() => { for (const w of ['suit', 'woman', 'woman', 'worker', 'worker', 'suit']) this.guests.push(new Guest(src[w], h)); lin = new Rig(src.lin); hr = new Rig(src.hr); scene.add(lin.root, hr.root);
      const d = (x: number, z: number, ax: 'x' | 'z', s: number, flat = false) => new Door(h, x, z, ax, s, au, flat ? 2.96 : 1.75);   /* flat：開到底貼著牆，不擋視線 */ D = { w: d(4, -4.5, 'z', 1), s: d(9.75, -3.5, 'x', -1, true), a: d(3.15, -7.14, 'x', 1), b: d(3.15, -9.26, 'x', 1, true), c: d(10.4, -7.14, 'x', 1), d: d(10.4, -9.26, 'x', 1, true), e: d(17.65, -9.26, 'x', -1), f: d(17.65, -7.5, 'x', -1, true) }; V3 = VX.map((x) => d(x, -13.06, 'x', 1)); });
    for (const g of this.guests) g.peers = () => { const o: { x: number; z: number }[] = this.guests.filter((q) => q !== g && (q.mode === 'stalk' || q.mode === 'sit')); return o; };
    this.lin = lin; this.hr = hr; this.D = D; this.V3 = V3; hr.root.scale.setScalar(1.05); lin.root.visible = hr.root.visible = false;
    const add = (m: THREE.Object3D) => { m.traverse((o) => { o.castShadow = o.receiveShadow = true; }); this.root.add(m); return m; };
    // 釘死的門：木板
    for (const [k, x, z, ax] of [['w', 4.09, -4.5, 'z'], ['s', 9.75, -3.59, 'x']] as const) for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(ax === 'x' ? 1.25 : 0.03, 0.15, ax === 'x' ? 0.03 : 1.25), plankM); m.position.set(x + (ax === 'z' ? i * 0.012 : 0), 0.62 + i * 0.52, z - (ax === 'x' ? i * 0.012 : 0)); if (ax === 'x') m.rotation.z = [0.12, -0.2, 0.08][i]; else m.rotation.x = [0.12, -0.2, 0.08][i]; m.userData.home = m.position.clone(); m.userData.rot = m.rotation.clone(); add(m); this.planks[k].push({ m, v: null, t: 0 }); }
    // 時鐘：都停在六點，只有一個秒針會走
    const cv = document.createElement('canvas'); cv.width = cv.height = 256; const g = cv.getContext('2d')!; g.fillStyle = '#d9d8cf'; g.beginPath(); g.arc(128, 128, 126, 0, 7); g.fill(); g.fillStyle = '#1c1d20'; g.font = '600 30px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; for (let i = 1; i < 13; i++) g.fillText(String(i), 128 + Math.sin(i * Math.PI / 6) * 98, 130 - Math.cos(i * Math.PI / 6) * 98); const ct = new THREE.CanvasTexture(cv); ct.colorSpace = THREE.SRGBColorSpace;
    for (const x of VX) { const c = new THREE.Group(), blk = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.4 }); const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.165, 0.035, 36).rotateX(Math.PI / 2), blk), face = new THREE.Mesh(new THREE.CircleGeometry(0.15, 36), new THREE.MeshStandardMaterial({ map: ct, roughness: 0.6, emissive: 0xffffff, emissiveMap: ct, emissiveIntensity: 0.05 })); face.position.z = 0.0185; const hd = (l: number, w: number, a: number, m: THREE.Material, zz: number) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, l, 0.003).translate(0, l / 2 - 0.015, 0), m); q.position.z = zz; q.rotation.z = -a; c.add(q); return q; }; c.add(rim, face); hd(0.075, 0.011, Math.PI, blk, 0.021); hd(0.12, 0.007, 0, blk, 0.023); const hand = hd(0.13, 0.0035, 0, new THREE.MeshBasicMaterial({ color: 0x7a0b06 }), 0.026); c.position.set(x, 2.43, -12.975); add(c); this.clocks.push({ g: c, hand, live: false }); }
    // 小玄關天花板的小燈
    { const g = new THREE.CircleGeometry(0.075, 20).rotateX(Math.PI / 2), m = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.86, 0.62) }); for (const [x, z] of NOOK) { const o = new THREE.Mesh(g, m); o.position.set(x, 2.63, z - 1); this.root.add(o); } }
    // 消防斧
    { const hm = new THREE.MeshStandardMaterial({ color: 0xa27c48, roughness: 0.7, envMapIntensity: 0.6, emissive: 0x3a2a14, emissiveIntensity: 0.07 }), rm = new THREE.MeshStandardMaterial({ color: 0xa81a12, roughness: 0.5, metalness: 0.1, emissive: 0x2a0503, emissiveIntensity: 0.12 }), sm = new THREE.MeshStandardMaterial({ color: 0xb8bcc0, roughness: 0.25, metalness: 0.9 }); const st = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.017, 0.72, 12).translate(0, 0.12, 0), hm), sh = new THREE.Shape([new THREE.Vector2(-0.05, 0.028), new THREE.Vector2(0.03, 0.034), new THREE.Vector2(0.14, 0.085), new THREE.Vector2(0.14, -0.10), new THREE.Vector2(0.03, -0.034), new THREE.Vector2(-0.05, -0.028), new THREE.Vector2(-0.14, -0.006), new THREE.Vector2(-0.14, 0.006)]), ex = (s: THREE.Shape, d: number, m: THREE.Material) => new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.004, bevelSegments: 2 }).translate(0, 0, -d / 2).rotateY(Math.PI / 2), m), hd = ex(sh, 0.024, rm), ed = ex(new THREE.Shape([new THREE.Vector2(0.132, 0.084), new THREE.Vector2(0.158, 0.095), new THREE.Vector2(0.158, -0.112), new THREE.Vector2(0.132, -0.098)]), 0.008, sm); hd.position.y = ed.position.y = 0.44; this.axe.add(st, hd, ed); this.axe.traverse((o) => { o.frustumCulled = false; }); const wall = this.axe.clone(); wall.position.set(15.82, 1.02, -1.0); wall.rotation.set(0, 0, 0.0); wall.scale.setScalar(0.92); this.wallAxe = add(wall); this.axe.visible = false; h.cam.add(this.axe); }
    this.hall = new Hall(h, lin, src, this.root, lv); this.hall.done = () => { h.phase = 105; h.goal('把離職單拿給蘇經理簽'); h.auto(); };
    // 人資長胸前那一大串識別證
    this.cards = new THREE.Group(); for (let i = 0; i < 9; i++) { const c = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.078, 0.002), new THREE.MeshStandardMaterial({ color: i % 3 ? 0xe4e3dc : 0xc8d4da, roughness: 0.35 })); c.position.set(-0.10 + (i % 5) * 0.045, -0.02 - Math.floor(i / 5) * 0.05 - (i % 2) * 0.02, i * 0.0025); c.rotation.z = rnd(-0.4, 0.4); this.cards.add(c); } this.cards.visible = false; this.root.add(this.cards);
    this.cardM = add(cardFlat(0.13, 0.24)) as THREE.Mesh; this.cardM.position.set(7.35, 0.758, -1.98); this.cardM.rotation.y = 0.3;
    for (const [x, z, n, y, boss] of [[2.75, -6.7, 6, 0, 0], [8.3, -1.5, 6, 0.755, 0], [11.7, -11.76, 6, 0.757, 1], [19.6, -12.64, 6, 0.757, 1], [19.6, -16.24, 6, 0.757, 1], [13.2, -18.96, 6, 0.757, 1], [25.3, -18.96, 6, 0.757, 1], [25.8, -12.64, 6, 0.757, 1], [16.4, -12.2, 4, 0, 1], [28.9, -18.6, 4, 0, 1], [16.4, -19.0, 4, 0, 1], [22.7, -19.4, 4, 0, 1]]) { const b = new THREE.Group(), c1 = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.07, 0.1), new THREE.MeshStandardMaterial({ color: 0xb5481c, roughness: 0.8, envMapIntensity: 0.3 })), c2 = new THREE.Mesh(new THREE.BoxGeometry(0.152, 0.028, 0.102), new THREE.MeshStandardMaterial({ color: 0xd8d2c0, roughness: 0.9, envMapIntensity: 0.3 })); b.add(c1, c2); b.position.set(x, y + 0.035, z); b.rotation.y = x * 3; add(b); if (boss) { b.scale.setScalar(1.3); b.position.y += 0.01; for (const [c, k] of [[c1, 0.10], [c2, 0.16]] as const) { c.material.emissive.copy(c.material.color); c.material.emissiveIntensity = k; } } const bx = { m: b, n, on: true, fall: 0, boss: !!boss, y: b.position.y }; this.boxes.push(bx); h.use({ id: 'box9', at: b.position, r: 1.9, label: () => (this.live && bx.on && (!bx.boss || h.phase === 104) ? `拿釘子（${n} 發）` : null), go: () => { bx.on = false; h.nails += n; au.play('latch', { v: 0.7, r: 1.2 }); au.play('cloth', { v: 0.4 }); } }); }
    this.uses(); this.root.visible = false;
  }
  private wallAxe: THREE.Object3D; live = false;
  private uses(): void {
    const { h } = this, { au } = h;
    h.use({ id: 'axe', at: new V(15.8, 1.2, -1.0), r: 1.9, label: () => (this.live && !this.hasAxe && (this.heard || !this.tried) ? '拿消防斧' : null), go: () => { if (!this.heard) { h.run(() => this.nailed(false)); return; }   /* 先和阿昱講完電話才拿得到 */ this.hasAxe = true; this.wallAxe.visible = false; au.play('metal', { v: 0.7, r: 1.2 }); au.play('glass1', { v: 0.6, r: 1.3 }); h.run(() => this.took()); } });
    const chop = (k: 'w' | 's', done: () => void) => () => { if (this.axeT > 0) return; if (!this.hasAxe) { au.play('latch', { v: 0.6 }); au.play('plank', { v: 0.5 }); if (!this.tried) h.run(() => this.nailed()); return; }
      this.axeT = 0.62; au.play('swing', { v: 0.7 }); const n = this.planks[k].filter((p) => !p.v).length; this.blow = { t: 0.33, f: () => { if (!this.live) return; const pl = this.planks[k].find((p) => !p.v); if (!pl) return; pl.v = new V(rnd(-0.6, 0.6), 1.6, rnd(-0.6, 0.6)); if (k === 'w') pl.v.x = 1.4; else pl.v.z = -1.4; const at = { x: pl.m.position.x, y: 1, z: pl.m.position.z }; au.play('chop' + (n % 2), { at, v: 1.3 }); au.play('plank', { at, v: 1, r: 0.8 }); h.shake = 0.35; if (n === 1) done(); } }; };
    h.use({ id: 'west', at: new V(4.1, 1.1, -4.5), r: 1.7, label: () => (this.live && h.phase <= 102 && this.planks.w.some((p) => !p.v) ? (this.hasAxe ? '劈開' : '開門') : null), go: chop('w', () => { h.phase = 103; this.D.w.set(true); h.goal('找到蘇經理'); h.auto(); }) });
    h.use({ id: 'side', at: new V(9.75, 1.1, -3.6), r: 1.6, label: () => (this.live && h.phase !== 104 && h.phase <= 106 && !this.side ? (this.hasAxe ? '劈開' : '開門') : null), go: chop('s', () => { this.side = true; this.D.s.set(true); }) });
    h.use({ id: 'card2', at: this.cardM.position, r: 1.7, label: () => (this.live && this.side && !this.gotCard ? '撿起紙卡' : null), go: () => { this.gotCard = true; this.cardM.visible = false; h.cards++; au.play('paper', { v: 0.7 }); show(CARD2(h.cards)); } });
    h.use({ id: 'lobby', at: new V(3.15, 1.1, -7.1), r: 1.6, label: () => (this.live && h.phase === 103 && !this.D.a.open && h.player.p.z > -7.1 && !this.moving ? '開門' : null), go: () => { this.D.a.set(true); this.D.b.snap(false); } });
    VX.forEach((x, i) => h.use({ id: 'v' + i, at: new V(x, 1.1, -13.0), r: 1.5, label: () => (this.live && h.phase === 103 && !this.V3[i].open && !this.moving && h.player.p.z < -9.3 && h.player.p.z > -13 ? '開門' : null), go: () => { this.V3[i].set(true); } }));
    h.use({ id: 'sign9', at: this.tag, r: 1.9, label: () => (this.live && h.phase === 105 && !this.inking && this.hall.L.t > 2.0 ? '遞出離職單' : null), go: () => h.run(() => this.signed()) });
    h.use({ id: 'pass', at: new V(17.65, 1.1, -7.56), r: 1.6, label: () => (this.live && h.phase >= 101 && h.phase < 105 && h.player.p.z > -7.5 ? '開門' : null), go: () => { au.play('latch', { v: 0.6 }); h.say('', '門鎖著。上面寫著：會議中，請勿離席。', 2.6); } });
    h.use({ id: 'lift9', at: new V(19.9, 1.15, -4.5), r: 1.6, label: () => (this.live && h.phase < 106 ? '按電梯' : null), go: () => { au.play('latch', { v: 0.5, r: 1.3 }); au.play('wrong', { v: 0.35 }); h.say('電梯', '離職手續未完成。缺少「主管核准」簽名。', 3); } });
  }
  // ───────── 劇本 ─────────
  /** 電梯門開 */
  *arrive(): Gen { const { h } = this; h.phase = 101; yield 0.6; yield h.line('k5', '電梯', '九樓。會議中，請保持安靜。', 0.2); h.au.play('ding', { v: 0.7 }); h.au.play('slide', { v: 1, r: 0.7 }); h.doorGoal = 1; yield 0.9; h.gateShut(false); h.goal('穿過走廊，找蘇經理簽名'); h.auto(); while (h.player.p.x > 16.2) yield 0.1; h.line('y8', Y, '會議室……怎麼還坐滿了人。'); yield 1; }
  /** 門被釘死（或是先走到斧頭前面）：阿昱打來，講完才能拿斧頭 */
  private heard = false; private *nailed(door = true): Gen { const { h } = this; this.tried = true; yield 0.4; if (door) { yield h.line('y11', Y, '門被釘死了。要找東西劈開。', 0.5); } h.goal('接電話', false); yield door ? 0.5 : 0; h.ring(); while (!h.answered) yield 0.1; yield 0.7; yield h.line('a13', A, '他們喜歡被看著。眼睛，不要離開他們。', 0.4); h.hang(); this.heard = true; h.goal('找東西劈開門', false); }
  private *took(): Gen { const { h } = this; h.phase = 102; h.goal('回走廊，劈開盡頭的門'); h.auto(); yield 0.9; h.flash(0.16, 0.8); h.au.play('interf', { v: 0.35, r: 0.6 }); for (const g of this.guests) g.stare = true; this.fear = 0.6; yield 1.0; const s = this.guests.filter((g) => g.mode === 'sit' && g.x > 10.6); s[0]?.rise(); s[2]?.rise(); h.line('y12', Y, '……別動。'); yield 1; }
  /** 每一輪會議室的樣子 */
  private room(): void {
    const seats = SEATS9.filter((s) => s.seat >= 200); this.right = Math.floor(Math.random() * 3); const n = [4, 6, 6][this.round] ?? 6, st = this.round > 0;
    this.guests.forEach((g, i) => { if (i < n) g.sit(seats[i], st); else g.off(); }); const up = Math.min(2, (this.round > 0 ? 1 : 0) + (this.miss > 0 ? 1 : 0)); if (up) { const o = [5, 2, 4]; for (let i = 0; i < up; i++) if (this.guests[o[i]].mode === 'sit') this.guests[o[i]].rise(); }
    this.clocks.forEach((c, i) => { c.live = i === this.right; c.hand.rotation.z = 0; }); for (const d of this.V3) d.snap(false);
  }
  private miss = 0; private blow: { t: number; f: () => void } | null = null;
  /** 從小玄關接到另一個一模一樣的小玄關 */
  private *pass(i: number): Gen {
    const { h } = this, p = h.player.p, ok = i === this.right; this.moving = true; this.V3[i].set(false); while (!this.V3[i].shut) yield 0.03;
    if (ok) this.round++; else this.miss++; const to = this.round >= 3 ? 10.4 : 3.15; p.x += to - VX[i]; p.z += 5.92; h.au.play('rumble', { v: 0.12, r: 1.6 });
    if (this.round >= 3) { yield* this.hall_(true); return; }
    this.D.a.snap(false); this.D.b.snap(false); this.room(); if (ok) h.auto(); yield 0.6; if (!this.called) { this.called = true; h.line('y10', Y, '又是這間……？'); yield 1.3; h.ring(); while (!h.answered) yield 0.1; yield 0.7; yield h.line('a14', A, '每扇門都一樣，對吧。聽秒針。還在走的那個，才是真的。', 0.4); h.hang(); h.goal('聽秒針，找到真的那扇門', false); yield 0.5; } else if (!ok) h.say('', '還是同一間。', 1.8);
    this.D.b.set(true); this.moving = false;
  }
  /** 進大會議廳前的小玄關 */
  private *hall_(call: boolean, mask = 0): Gen {
    const { h } = this; this.moving = true; h.phase = 104; this.setBoss(mask); h.goal(''); h.auto(); yield 0.8; if (call) { h.ring(); while (!h.answered) yield 0.1; yield 0.7; yield h.line('a34', A, '他的眼睛，被光照壞了。只看得到，被光照到的東西。', 0.4); yield h.line('a35', A, '躲在暗的地方。把投影機，全部打壞。', 0.4); h.hang(); } yield 0.6; h.goal('走進大會議廳'); this.D.d.set(true); this.moving = false; while (h.player.p.z > -9.7) yield 0.05; this.hall.grace = 4.5;
    h.goal(this.hall.goal); h.banner('打壞六台投影機', '別被光照到。{crouch}，可以鑽進桌子底下'); yield h.line('m1', M, '還沒有結論。', 1.0); while (h.player.p.z > -10.25) yield 0.05; this.D.d.set(false); h.au.play('thud', { at: { x: 10.4, y: 1, z: -9.3 }, v: 1.0, r: 0.9 }); yield 1.2; yield h.line('m2', M, '誰都……不准走。', 0.5);
  }
  private low = false;
  private setBoss(mask = 0): void { this.low = false; for (const g of this.guests) g.off(); this.hall.start(mask); this.boxes.forEach((b, i) => { if (b.boss) b.on = i < 8; b.fall = 0; }); this.dropT = 12; }
  private *signed(): Gen {
    const { h } = this, { L } = this.hall; this.inking = true; h.goal(''); h.au.play('paper', { v: 0.8 }); yield 0.9; for (let i = 0; i < 3; i++) { h.au.play('pen', { v: 0.9, r: 0.8 + i * 0.05, at: { x: L.x, y: 0.7, z: L.z } }); yield 0.55; } yield h.line('m4', M, '那……今天先這樣？', 0.6); h.phase = 106; show(FORM(2), '', () => { this.inking = false; h.goal('側門開了，回到電梯'); this.hall.sign(true); h.au.play('latch', { at: { x: 17.65, y: 2.3, z: -9.4 }, v: 1.1, r: 0.8 }); this.D.e.set(true); this.D.f.set(true); h.auto(); }); h.au.play('page', { v: 0.7 });
  }
  /** 電梯門關上前，人資長站在走廊那頭揮手 */
  private *leave(): Gen {
    const { h } = this; h.phase = 107; for (const g of this.guests) g.off(); h.gateShut(true); h.goal(''); yield 1.0; const H = this.H; H.on = true; H.wave = true; H.x = 14.6; this.hr.root.visible = true; h.flash(0.12, 0.6); h.au.play('metal', { v: 0.4, r: 0.5, at: { x: 14.6, y: 1.5, z: -4.5 } }); yield 2.6; h.doorGoal = 0; h.au.play('slide', { v: 0.9, r: 0.7 }); yield 2.2; H.on = false; this.hr.root.visible = this.cards.visible = false; h.au.play('rumble', { v: 0.5, r: 1.2 }); yield 1.5; h.ring(); while (!h.answered) yield 0.1; yield 0.9; yield h.line('a16', A, '兩個簽名了。下一層，七樓。', 0.7); yield h.line('a17', A, '走右邊。別進機房。', 1.2); h.hang(); yield* h.go(7);
  }
  // ───────── 存檔 ─────────
  extra(): Extra { return { round: this.round, axe: this.hasAxe, card: this.gotCard, side: this.side, boxes: this.boxes.map((b) => b.on), boss: this.h.phase === 104 ? this.hall.mask : undefined }; }
  /** 讀檔或剛到：把整層擺成某個階段 */
  set(ph: number, e?: Extra): void {
    const { h } = this; this.inking = false; this.live = true; this.root.visible = true; this.hasAxe = e?.axe ?? false; this.gotCard = e?.card ?? false; this.side = e?.side ?? false; this.boxes.forEach((b, i) => { b.on = e?.boxes[i] ?? true; b.fall = 0; b.m.position.y = b.y; }); this.wallAxe.visible = !this.hasAxe; this.cardM.visible = !this.gotCard; this.axeT = 0; this.axe.visible = false; this.round = clamp(e?.round ?? 0, 0, 2); this.miss = 0; this.moving = false; this.called = this.round > 0; this.blow = null; this.tried = this.heard = ph > 101; this.burn = this.fear = 0; this.H.on = this.H.wave = false; this.H.gone = ph >= 102; this.H.x = 15.4; this.hr.root.visible = this.cards.visible = false; this.hall.stop(); this.hall.sign(ph >= 106); this.lin.root.visible = false;
    for (const k of ['w', 's'] as const) { const br = k === 'w' ? ph >= 103 : this.side; for (const p of this.planks[k]) { p.v = br ? new V() : null; p.t = br ? 9 : 0; p.m.visible = !br; p.m.position.copy(p.m.userData.home); p.m.rotation.copy(p.m.userData.rot); } } for (const d of [...Object.values(this.D), ...this.V3]) d.snap(false); this.D.w.snap(ph >= 103); this.D.s.snap(this.side); for (const g of this.guests) g.off(); for (const c of this.clocks) c.live = false; this.lv.room.value = ph < 105 ? 1 : 0.08;
    if (ph <= 102) SEATS9.filter((s) => s.seat < 110).forEach((s, i) => this.guests[i].sit(s, ph === 102)); if (ph === 102) { this.guests[0].rise(); this.guests[2].rise(); }
    if (ph === 103 && h.player.p.z < -7.14) { this.moving = true; h.run(() => this.enter()); }
    if (ph === 104) h.run(() => this.hall_(false, e?.boss ?? 0)); if (ph >= 105) { const { L } = this.hall; this.hall.after(); L.mode = 'out'; L.t = 5; L.x = REST.x; L.z = REST.z; L.face = REST.face; L.cur = TIRED; this.lin.root.visible = true; if (ph === 106) { this.D.e.snap(true); this.D.f.snap(true); } }
    this.sync();
  }
  off(): void { this.hall.stop(); this.live = false; this.root.visible = false; doors9.length = 0; this.axe.visible = false; this.burn = this.fear = 0; }
  private sync(): void { doors9.length = 0; for (const d of [...Object.values(this.D), ...this.V3]) { d.update(0); if (d.k < 0.55) doors9.push(d.box); } }
  /** 打完之後的引導：蘇經理頭上的箭頭（隔著白板也看得到）；簽完名沿路指回電梯 */
  private way = new Lead(); private inking = false; private boss(y: number): THREE.Vector3 { const v = this.tag.clone().setY(y); return thru(v, !sees(this.h.cam.position, v)); }
  targets(): THREE.Vector3[] {
    const { h } = this, o: THREE.Vector3[] = [], p = h.phase; if (p <= 102 && (this.hasAxe || !this.tried)) o.push(new V(4.15, 2.0, -4.5)); if (p === 101 && this.heard && !this.hasAxe) o.push(new V(15.75, 1.95, -1.0)); if (p === 103 && h.player.p.z > -7.1) o.push(new V(3.15, 1.95, -7.0)); if (p === 104 && !this.moving) o.push(...(this.hall.left ? this.hall.targets(h.player.p) : [this.boss(2.05)])); if (p === 105 && !this.inking) o.push(this.boss(1.25)); if (p === 106) o.push(this.way.pick('106', h.cam.position, this.T, [new V(17.65, 2.0, -9.4), new V(17.65, 1.95, -7.4), new V(19.75, 2.02, -3.2)]));
    const dist = (b: { m: THREE.Group }) => b.m.position.distanceTo(h.player.p); if (p === 104) { if (!this.moving && h.nails < 7) o.push(...this.boxes.filter((b) => b.boss && b.on).sort((a, b) => dist(a) - dist(b)).slice(0, 2).map((b) => ammo(b.m.position))); return o; }
    for (const b of this.boxes) if (b.on && !b.boss && h.nails < 9 && dist(b) < 5) o.push(ammo(b.m.position)); return o;
  }
  hp(): number | null { return this.h.phase !== 104 || !this.live || this.moving || !this.hall.left ? null : this.hall.ratio; }
  /** 子彈有沒有打到東西 */
  foes(): (Rig | THREE.Vector3)[] { return this.h.phase === 104 ? this.hall.foes() : this.guests.filter((g) => g.mode === 'stalk').map((g) => g.rig); }
  shot(o: THREE.Vector3, d: THREE.Vector3, wd: number, pow = 1): boolean {
    const A = aim(o, d, wd, pow > 1), body = (r: Rig): number => { const b = A.body(r); if (b.k) b.hit(); return b.k * pow; };
    if (this.h.phase === 104) return this.hall.shot(A);
    for (const g of this.guests) if (g.mode === 'stalk' || g.mode === 'sit') { const k = body(g.rig); if (k) { g.hurt(k); return true; } } return false;
  }
  // ───────── 每一格 ─────────
  tick(dt: number): void {
    const { h } = this, p = h.player.p; this.T += dt; this.fru.setFromProjectionMatrix(this.pm.multiplyMatrices(h.cam.projectionMatrix, this.pm2.copy(h.cam.matrixWorld).invert()));
    for (const d of [...Object.values(this.D), ...this.V3]) d.update(dt); doors9.length = 0; for (const d of [...Object.values(this.D), ...this.V3]) if (d.k < 0.55) doors9.push(d.box);
    for (const g of this.guests) g.update(dt, this.fru);
    for (const k of ['w', 's'] as const) for (const q of this.planks[k]) if (q.v && q.t < 3) { q.t += dt; q.v.y -= 9.8 * dt; q.m.position.addScaledVector(q.v, dt); q.m.rotation.x += dt * 4; q.m.rotation.y += dt * 2; if (q.m.position.y < 0.03) { q.m.position.y = 0.03; q.v.set(0, 0, 0); q.m.rotation.set(0, q.m.rotation.y, k === 'w' ? Math.PI / 2 : 0); if (q.t < 2.9) { this.h.au.play('plank', { at: q.m.position, v: 0.5 }); q.t = 9; } } }
    // 斧頭
    if (this.blow && (this.blow.t -= dt) <= 0) { const f = this.blow.f; this.blow = null; f(); }
    if (this.axeT > 0) { this.axeT -= dt; const u = 1 - clamp(this.axeT / 0.62, 0, 1), a = u < 0.35 ? u / 0.35 : u < 0.52 ? 1 - ((u - 0.35) / 0.17) * 2.1 : -1.1 + (u - 0.52) / 0.48 * 0.7; this.axe.visible = true; this.axe.position.set(0.16 - 0.06 * (1 - a), -0.20 + 0.10 * a, -0.42 - 0.12 * (1 - a)); this.axe.rotation.set(0.25 + a * 0.75, 0.55, 0.28 * a - 0.1); if (this.axeT <= 0) this.axe.visible = false; }
    // 時鐘
    if (h.phase === 103 && p.z < -9) { this.tickT -= dt; if (this.tickT < 0) { this.tickT += 1; const c = this.clocks[this.right]; if (c.live) { c.hand.rotation.z -= Math.PI / 30; h.au.play('tick', { at: { x: c.g.position.x, y: 2.4, z: -12.9 }, v: 2.4, wet: 0.25 }); } } }
    // 小玄關
    if (h.phase === 103 && !this.moving && !h.gone) { for (let i = 0; i < 3; i++) if (this.V3[i].open && p.z < -13.62 && Math.abs(p.x - VX[i]) < 0.6) { h.run(() => this.pass(i)); break; } if (this.D.a.open && !this.D.b.open && p.z < -7.75 && Math.abs(p.x - 3.15) < 0.7) { this.moving = true; h.run(() => this.enter()); } }
    if (h.phase === 106 && h.doorGoal === 0 && p.x > 16.3 && p.z > -7.3) { h.doorGoal = 1; h.gateShut(false); h.au.play('ding', { at: { x: 19.8, y: 2.2, z: -3.2 }, v: 1.1 }); h.au.play('slide', { at: { x: 19.9, y: 1.2, z: -3.2 }, v: 1.1, r: 0.7, delay: 0.4 }); } if (h.phase === 106 && riding(p) && !h.gone) h.run(() => this.leave());
    if (h.phase === 101 && h.doorGoal === 1 && p.x < 18.6) { h.doorGoal = 0; h.gateShut(true); h.au.play('slide', { at: { x: 19.9, y: 1.2, z: -3.2 }, v: 1, r: 0.65 }); }
    this.walker(dt); this.hall.tick(dt, this.fru); this.burn = this.hall.burn; this.tag.set(this.hall.L.x, 0.75, this.hall.L.z); this.supply(dt); let f = this.hall.fear; for (const g of this.guests) if (g.mode === 'stalk' && !g.seen) f = Math.max(f, clamp(1 - Math.hypot(g.x - p.x, g.z - p.z) / 7, 0.1, 0.8)); this.fear = Math.max(f, this.fear - dt * 0.4);
  }
  private pm2 = new THREE.Matrix4();
  private *enter(): Gen { this.D.a.set(false); while (!this.D.a.shut) yield 0.03; this.room(); yield 0.4; this.D.b.set(true); this.moving = false; }
  /** 人資長在玻璃另一側，跟著你走 */
  private walker(dt: number): void {
    const { h } = this, H = this.H, p = h.player.p; if (!H.on && !H.gone && h.phase === 101 && p.x < 13.6 && p.z < -3.55 && p.z > -5.45) { H.on = true; H.x = 15.3; this.hr.root.visible = true; h.au.play('rumble', { v: 0.35, r: 0.8 }); }
    if (!H.on) return; let z = -6.25, v = 0, f = -Math.PI / 2;
    if (H.wave) { z = -4.5; f = Math.PI / 2; } else { const tx = p.x < 7.2 ? 4.5 : p.x + 0.15; v = clamp((H.x - tx) * 3, 0, 2.5); H.x -= v * dt; if (H.x < 5.9) { H.on = false; H.gone = true; this.hr.root.visible = this.cards.visible = false; h.au.play('groan2', { v: 0.3, r: 0.5, at: { x: 5.5, y: 1.6, z: -6.2 } }); if (h.phase === 101 && !h.busy) h.line('y9', Y, '剛剛……誰在旁邊走？'); return; } }
    H.v = lerp(H.v, v, 1 - Math.exp(-dt * 8)); H.ph += H.v * dt * 2.7; const w = clamp(H.v / 1.2, 0, 1), s = Math.sin(H.ph) * w, c = Math.cos(H.ph), a = clamp(ang(Math.atan2(p.x - H.x, p.z - z) - f), -1.5, 1.5); if (w > 0.4 && Math.sign(Math.sin(H.ph)) !== Math.sign(Math.sin(H.ph - H.v * dt * 2.7))) h.au.play('step' + Math.floor(rnd(0, 5)), { ref: 3.2, at: { x: H.x, y: 0.1, z }, v: 1.3, r: 0.7 });
    this.hr.apply(P({ hip: [0, -0.015 * w, 0], pelvis: [0, s * 0.08, 0], torso: [0, a * 0.25, 0], head: [0.02, a * 0.7, 0.05], thigh: [s * 0.42, -s * 0.42], knee: [0.05 + Math.max(0, c) * 0.5 * w, 0.05 + Math.max(0, -c) * 0.5 * w], handL: [0.25, 0.86, 0.04 - s * 0.1], handR: H.wave ? [-0.34 + Math.sin(this.T * 5) * 0.06, 1.62, 0.22] : [-0.25, 0.86, 0.04 + s * 0.1], curl: H.wave ? 0.05 : 0.35 })); const o = this.hr.root; o.position.set(H.x, 0, z); o.rotation.y = f; o.updateMatrixWorld(true);
    const ch = this.hr.bone('Spine2').getWorldPosition(new V()), q = f + a * 0.2; this.cards.visible = true; this.cards.position.set(ch.x + Math.sin(q) * 0.165, ch.y - 0.10, ch.z + Math.cos(q) * 0.165); this.cards.rotation.y = q; this.cards.rotation.z = s * 0.06;
  }
  private supply(dt: number): void {
    const { h } = this, p = h.player.p; for (const b of this.boxes) { b.m.visible = b.on && (!b.boss || h.phase === 104); if (b.fall > 0) { b.fall = Math.max(0, b.fall - dt * (1.5 + (2.5 - b.fall) * 3)); b.m.position.y = b.y + b.fall; if (b.fall === 0) h.au.play('thud', { v: 0.7, r: 1.7, at: b.m.position }); } }
    if (h.phase !== 104 || this.moving || h.gone) return; if (h.nails < 5 && !this.low) { this.low = true; if (this.boxes.some((b) => b.boss && b.on)) h.say('', '桌上有釘子，跟著橘色箭頭找。', 3.5); } const on = this.boxes.filter((b) => b.boss && b.on).length; this.dropT -= dt * (h.nails === 0 && !on ? 4 : h.nails < 4 ? 1.8 : 1); if (this.dropT < 0) { this.dropT = 12; const f = this.boxes.filter((b) => b.boss && !b.on && under(b.m.position.x, b.m.position.z) < 0 && Math.hypot(b.m.position.x - p.x, b.m.position.z - p.z) > 2); if (on < 3 && f.length) { const b = f[Math.floor(rnd(0, f.length))]; b.on = true; b.fall = 2.5; h.au.play('metal', { v: 0.35, r: 1.3, at: b.m.position }); } }
  }
  /** 手電筒的近距離收光：前面有沒有人 */
  near(x: number, y: number, z: number): boolean { return (y < 1.75 && this.guests.some((g) => g.mode !== 'off' && Math.hypot(x - g.x, z - g.z) < 0.35) ) || this.hall.near(x, y, z); }
  debug(): unknown { return { nav: route, sees, hall: this.hall, L: this.hall.L, guests: this.guests, pj: this.hall.pj, H: this.H, right: this.right, round: this.round, moving: this.moving, D: this.D, V3: this.V3, boxes: this.boxes, ex: this.extra() }; }
}
