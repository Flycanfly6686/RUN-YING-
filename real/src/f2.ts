import { stick } from './audio';
// 2F 執行長室：四面螢幕、三波、打斷他身上的三條線、全黑、「現在幾點了？」
import { cardMesh } from './cards';
import { aim, slide } from './shot';
import * as THREE from 'three';
import { Rig, P, mix, type Pose } from './rig';
import { push, sees, route, doors9, ammo, type Level, riding } from './level';
import { show, FORM, CARD5 } from './docs';
import { FALL, ang, type Floor, type Host } from './f9';
import { Filer } from './f7';
import type { Extra } from './save';
import data from './level2.json';
import { wallMat } from './face';

const V = THREE.Vector3, rnd = (a: number, b: number) => a + Math.random() * (b - a), clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
type Gen = Generator<number>;
const A = '阿昱', Y = '小穎', E = '執行長', Q = '小創';
const sph = new THREE.Sphere(), tmp = new V();
const SEAT = { x: 1.70, z: -6.3 }, START = { x: 4.1, z: -6.3 };
const SLEEP = P({ hip: [0, -0.35, 0], torso: [0.26, 0, 0.05], head: [0.66, 0.05, 0.16], thigh: [1.52, 1.48], open: [0.12, 0.12], knee: [1.45, 1.5], handL: [0.26, 0.70, 0.22], handR: [-0.26, 0.70, 0.22], curl: 0.35 });
const AWAKE = P({ ...SLEEP, torso: [0.12, 0, 0], head: [-0.02, 0, 0.03] });
const SIGN = P({ ...SLEEP, torso: [0.30, 0, 0], head: [0.42, 0, 0], handR: [-0.10, 0.84, 0.50], curl: 0.7 });
/** 被線拉著走：身體往後吊，頭垂著，腳在拖 */
const hang = (ph: number, w: number, t: number): Pose => { const s = Math.sin(ph) * w, c = Math.cos(ph); return P({ hip: [0, 0.01, -0.02], pelvis: [0, s * 0.12, Math.sin(ph) * 0.05 * w], torso: [-0.10 + Math.sin(t * 1.7) * 0.03, -s * 0.10, 0.05], head: [0.72, Math.sin(t * 0.9) * 0.18, 0.24], thigh: [s * 0.34 + 0.05, -s * 0.34 + 0.05], knee: [0.12 + Math.max(0, c) * 0.35 * w, 0.12 + Math.max(0, -c) * 0.35 * w], foot: [0.45, 0.45], handL: [0.34, 0.80, -0.06 - s * 0.07], handR: [-0.34, 0.80, -0.06 + s * 0.07], curl: 0.3 }); };
const RAISE = P({ hip: [0, 0.03, -0.04], torso: [-0.30, 0, 0], head: [-0.42, 0, 0.12], thigh: [0.1, -0.05], knee: [0.15, 0.2], handL: [0.52, 1.52, 0.18], handR: [-0.52, 1.52, 0.18], curl: 0.15 });
const JOLT = P({ hip: [0, -0.42, 0], torso: [0.62, 0.15, 0], head: [0.7, 0, 0.2], thigh: [0.25, 0.1], knee: [1.6, 1.45], foot: [1, 1], handL: [0.22, 0.30, 0.42], handR: [-0.24, 0.34, 0.36] });

const CELLS = 4, FEED = 13, IDC = 14, LOBBY = 15;
/** 螢幕牆：四面各一個網格，換畫面只改 UV */
class Screens {
  /** 小創的大臉：跟螢幕同一個網格，每台各顯示一小塊 */ readonly f: THREE.ShaderMaterial[] = []; private fm: THREE.Mesh[] = []; private st: number[][] = [[], [], [], []]; private ord: number[][] = [[], [], [], []]; private want = [0, 0, 0, 0]; private n = [0, 0, 0, 0]; private rate = 20; private ctr: { c: THREE.Vector3; r: THREE.Vector3 }[] = []; /** 眼睛看哪裡；null＝看玩家 */ look: THREE.Vector3 | null = null; talk = 0; smile = 1; six = 0; eye = 1; dmg = 0; skew = 0; only = 0; /** 人形被拉開：演了幾秒、中間那個被拉多少 */ cut = 0; tug = 0; private blink = 3;
  readonly on = [1, 1, 1, 1]; private lv = [1, 1, 1, 1]; private m: THREE.Mesh[] = []; private cell: number[][] = [[], [], [], []]; private t: number[][] = [[], [], [], []]; mode = -1; private T = 0; jit = 0;
  private staff = 0;
  constructor(root: THREE.Object3D, tex: THREE.Texture) {
    const scr = data.scr as number[][]; for (let b = 0; b < 4; b++) {
      const L = scr.filter((s) => s[0] === b), g = new THREE.BufferGeometry(), p: number[] = [], ix: number[] = [], w = 0.632, h = 0.352;
      L.forEach(([, x, y, z, nx, ny], i) => { const rx = -ny * w, rz = -(nx * w), n = i * 4, X = x + nx * 0.004, Z = -(y + ny * 0.004); p.push(X - rx, z - h, Z - rz, X + rx, z - h, Z + rz, X + rx, z + h, Z + rz, X - rx, z + h, Z - rz); ix.push(n, n + 1, n + 2, n, n + 2, n + 3); this.cell[b].push(0); this.t[b].push(rnd(0, 6)); });
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(L.length * 8), 2)); g.setIndex(ix); const o = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })); o.name = 'scr' + b; o.renderOrder = 1; root.add(o); this.m.push(o); L.forEach((_, i) => this.put(b, i, Math.floor(rnd(0, FEED))));
      { const [, x0, , , nx, ny] = L[0], r = new V(-ny, 0, -nx), c = new V(); void x0; const A = L.map(([, x, y, z]) => new V(x, z, -y)), ks = A.map((a) => a.dot(r)), mid = (Math.min(...ks) + Math.max(...ks)) / 2; c.copy(A[0]).addScaledVector(r, mid - ks[0]).setY(1.99); const G = g.clone(), fp = new Float32Array(L.length * 8), st = new Float32Array(L.length * 8), uv = new Float32Array(L.length * 8), P0 = G.attributes.position as THREE.BufferAttribute, q = new V(); for (let i = 0; i < L.length * 4; i++) { q.fromBufferAttribute(P0, i); fp[i * 2] = q.clone().sub(c).dot(r); fp[i * 2 + 1] = q.y - 1.99; P0.setXYZ(i, q.x + nx * 0.003, q.y, q.z - ny * 0.003); st[i * 2 + 1] = Math.floor(i / 4) + b * 40; const e = i % 4; uv[i * 2] = e === 1 || e === 2 ? 1 : 0; uv[i * 2 + 1] = e > 1 ? 1 : 0; }
        G.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); G.setAttribute('fp', new THREE.BufferAttribute(fp, 2)); G.setAttribute('st', new THREE.BufferAttribute(st, 2)); { const pn = new Float32Array(L.length * 4); L.forEach((_, i) => { const u = fp[i * 8] + 0.632, me = b === 2 && Math.abs(u) < 0.8, n = me ? 0 : ++this.staff <= 101 ? this.staff : -1; pn.fill(n, i * 4, i * 4 + 4); }); G.setAttribute('pn', new THREE.BufferAttribute(pn, 1)); } const M = wallMat(), fm = new THREE.Mesh(G, M); fm.renderOrder = 1.5; fm.visible = false; root.add(fm); this.f.push(M); this.fm.push(fm); this.ctr.push({ c, r }); this.st[b] = L.map(() => 0); this.ord[b] = L.map((_, i) => i).sort((a, d) => Math.abs(fp[a * 8] + 0.63) - Math.abs(fp[d * 8] + 0.63) + rnd(-1.4, 1.4)); }
    }
  }
  private put(b: number, i: number, c: number): void { const u = this.m[b].geometry.attributes.uv as THREE.BufferAttribute, e = 0.0012, x0 = (c % CELLS) / CELLS + e, x1 = x0 + 1 / CELLS - 2 * e, y1 = 1 - Math.floor(c / CELLS) / CELLS - e, y0 = y1 - 1 / CELLS + 2 * e; this.cell[b][i] = c; u.setXY(i * 4, x0, y0); u.setXY(i * 4 + 1, x1, y0); u.setXY(i * 4 + 2, x1, y1); u.setXY(i * 4 + 3, x0, y1); u.needsUpdate = true; }
  /** -1：各播各的；其他：全部同一張 */
  all(c: number, now = false): void { this.mode = c; for (let b = 0; b < 4; b++) for (let i = 0; i < this.cell[b].length; i++) { if (c >= 0 || now) this.put(b, i, c >= 0 ? c : Math.floor(rnd(0, FEED))); this.t[b][i] = rnd(0.2, 5); } }
  level(b: number): number { return this.lv[b]; }
  isFace(b: number): boolean { return this.fm[b].visible; }
  /** 一格一格翻成臉（或翻回去）；rate＝每秒幾台 */
  face(b: number, on: boolean, rate = 999): void { this.flip(b, on ? 1 : 0, rate); }
  /** 每台一個員工，全部被拉成兩個 */
  split(rate = 26): void { this.cut = 0; this.tug = 0; for (let b = 0; b < 4; b++) this.flip(b, 2, rate); }
  get torn(): boolean { return this.want[2] === 2; }
  private flip(b: number, v: number, rate: number): void { this.want[b] = v; this.rate = rate; this.n[b] = 0; if (rate >= 999) { this.st[b].fill(this.want[b]); this.sync(b); } }
  faceAll(on: boolean, now = true): void { for (let b = 0; b < 4; b++) this.face(b, on, now ? 999 : 26); }
  calm(): void { this.look = null; this.talk = 0; this.smile = 1; this.six = 0; this.eye = 1; this.dmg = 0; this.skew = 0; this.only = 0; this.tug = 0; }
  private sync(b: number): void { const a = this.fm[b].geometry.attributes.st as THREE.BufferAttribute; let any = false; this.st[b].forEach((v, i) => { if (v) any = true; for (let k = 0; k < 4; k++) a.setX(i * 4 + k, v); }); a.needsUpdate = true; this.fm[b].visible = any; this.m[b].visible = !this.st[b].every((v) => v > 0); }
  /** 每一格：眼睛轉向目標、眨眼、翻面 */
  faces(dt: number, eye: THREE.Vector3, flip: (b: number) => void): void {
    this.cut += dt; this.blink -= dt; if (this.blink < -0.13) this.blink = rnd(2.2, 5.5); const bl = this.blink < 0 ? Math.abs(this.blink + 0.065) / 0.065 : 1; for (let b = 0; b < 4; b++) {
      const L = this.ord[b], S = this.st[b]; if (this.n[b] < L.length && this.rate < 999 && S.some((v) => v !== this.want[b])) { const was = Math.floor(this.n[b]); this.n[b] = Math.min(L.length, this.n[b] + dt * this.rate); const now = Math.floor(this.n[b]); if (now > was) { for (let i = was; i < now; i++) S[L[i]] = this.want[b]; this.sync(b); flip(b); } }
      if (!this.fm[b].visible) continue; const u = this.f[b].uniforms, { c, r } = this.ctr[b], t = this.look ?? eye, dx = tmp.copy(t).sub(c).dot(r), k = 1 - Math.exp(-dt * (this.look ? 7 : 3.2)), g = u.gaze.value as THREE.Vector2; g.x += (clamp(dx / 4.2, -1, 1) - g.x) * k; g.y += (clamp((t.y - 1.99) / 1.2, -1, 1) - g.y) * k; const f = this.jit > 0 ? (Math.random() < 0.5 ? 0.15 : 1.25) : 1;
      u.lv.value = this.lv[b] * f; u.T.value = this.T; u.cut.value = this.cut; u.tug.value += (this.tug - u.tug.value) * (1 - Math.exp(-dt * 5)); u.eye.value = Math.min(this.eye, bl); for (const [n, v] of [['smile', this.smile], ['six', this.six], ['dmg', this.dmg], ['skew', this.skew], ['only', this.only]] as const) u[n].value += (v - u[n].value) * (1 - Math.exp(-dt * 7)); u.talk.value = this.talk > 0 ? 0.5 + 0.5 * Math.sin(this.T * 17) * Math.sin(this.T * 6.1) : 0;
    } if (this.talk > 0) this.talk -= dt;
  }
  update(dt: number): void {
    this.T += dt; this.jit = Math.max(0, this.jit - dt); for (let b = 0; b < 4; b++) {
      this.lv[b] = lerp(this.lv[b], this.on[b], 1 - Math.exp(-dt * (this.on[b] < this.lv[b] ? 26 : 5))); const f = this.jit > 0 ? (Math.random() < 0.5 ? 0.15 : 1.25) : 1 + Math.sin(this.T * 13 + b * 2) * 0.02; (this.m[b].material as THREE.MeshBasicMaterial).color.setScalar(0.004 + this.lv[b] * 0.50 * f); if (this.lv[b] < 0.03) continue;
      for (let i = 0; i < this.cell[b].length; i++) if (this.mode < 0 && (this.t[b][i] -= dt) < 0) { this.t[b][i] = rnd(2.5, 8); this.put(b, i, Math.floor(rnd(0, FEED))); }
    }
  }
}

const N = 26, R = 7;
/** 一條線：從他背上掉到地板，沿著地板拖到柱子，再爬上接頭 */
class Cable {
  readonly m: THREE.Mesh; private g = new THREE.BufferGeometry(); cut = 0; private end = new V(); private pts = Array.from({ length: N + 1 }, () => new V());
  constructor(root: THREE.Object3D, readonly b: THREE.Vector3, private side: number) {
    this.g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((N + 1) * R * 3), 3)); this.g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array((N + 1) * R * 3), 3)); const ix: number[] = []; for (let i = 0; i < N; i++) for (let k = 0; k < R; k++) { const a = i * R + k, c = i * R + ((k + 1) % R); ix.push(a, c, a + R, c, c + R, a + R); } this.g.setIndex(ix);
    this.m = new THREE.Mesh(this.g, new THREE.MeshStandardMaterial({ color: 0x17181b, roughness: 0.42, emissive: 0x3aa0ff, emissiveIntensity: 0 })); this.m.frustumCulled = false; this.m.castShadow = true; root.add(this.m);
  }
  update(a: THREE.Vector3, dt: number, T: number, power: number): void {
    const { b, end } = this; if (this.cut > 0) { this.cut = Math.min(1, this.cut + dt * 1.6); end.set(lerp(b.x, a.x, 0.35 * this.cut), b.y * (1 - this.cut) ** 2 + 0.02, lerp(b.z, a.z, 0.35 * this.cut)); } else end.copy(b);
    const dx = end.x - a.x, dz = end.z - a.z, l = Math.hypot(dx, dz) || 1, sx = -dz / l, sz = dx / l; for (let i = 0; i <= N; i++) { const t = i / N, w = Math.sin(t * Math.PI) * Math.min(1.1, l * 0.16) * this.side + Math.sin(t * 9 + T * 0.6) * 0.05 * Math.sin(t * Math.PI), d = Math.min(0.32, 0.75 / l), u = Math.max(0, 1 - t / d), r = this.cut > 0 ? 0 : Math.max(0, 1 - (1 - t) / Math.min(0.12, 0.34 / l)); this.pts[i].set(a.x + dx * t + sx * w, 0.022 + (a.y - 0.022) * u * u + (end.y - 0.022) * r * r * (3 - 2 * r), a.z + dz * t + sz * w); }
    const P0 = this.g.attributes.position as THREE.BufferAttribute, N0 = this.g.attributes.normal as THREE.BufferAttribute, tn = new V(), u = new V(), v = new V(), up = new V(0, 1, 0.01); for (let i = 0; i <= N; i++) { tn.copy(this.pts[Math.min(N, i + 1)]).sub(this.pts[Math.max(0, i - 1)]).normalize(); u.crossVectors(tn, Math.abs(tn.y) > 0.95 ? tmp.set(1, 0, 0) : up).normalize(); v.crossVectors(u, tn); for (let k = 0; k < R; k++) { const q = (k / R) * Math.PI * 2, c = Math.cos(q), s = Math.sin(q), nx = u.x * c + v.x * s, ny = u.y * c + v.y * s, nz = u.z * c + v.z * s, p = this.pts[i]; P0.setXYZ(i * R + k, p.x + nx * 0.021, p.y + ny * 0.021, p.z + nz * 0.021); N0.setXYZ(i * R + k, nx, ny, nz); } } P0.needsUpdate = N0.needsUpdate = true;
    (this.m.material as THREE.MeshStandardMaterial).emissiveIntensity = this.cut > 0 ? 0 : power * (0.05 + 0.05 * Math.sin(T * 6 + this.side * 2));
  }
}
type CM = 'sleep' | 'walk' | 'zap' | 'jolt' | 'fall' | 'awake' | 'sign';
const BC = [new V(8.2, 1.9, -0.5), new V(8.2, 1.9, -12.1), new V(0.7, 1.9, -6.3), new V(15.7, 1.9, -8.8)];

export class Floor2 implements Floor {
  readonly root = new THREE.Group(); live = false; burn = 0; fear = 0; readonly hold = null; readonly busy = false; readonly pl = [[8.2, 2.2, -1.6, 1, 9], [8.2, 2.2, -11.0, 1, 9], [2.4, 2.2, -6.3, 1, 9], [14.6, 2.2, -8.6, 1, 9], [18, 2.3, -4.5, 0.6, 5]];
  private scr: Screens; private ceo: Rig; private C = { mode: 'sleep' as CM, x: SEAT.x, z: SEAT.z, face: Math.PI / 2, t: 0, ph: 0, v: 0, cool: 0, zap: 5, hits: 0, dir: new V(), nav: 0, cur: SLEEP as Pose }; private gasp = 4; private foes_: Filer[]; private conn: { p: THREE.Vector3; n: number; hp: number; g: THREE.Group; ring: THREE.MeshStandardMaterial; cable: Cable }[] = []; private bolt: THREE.Mesh; private boltT!: THREE.Texture; private ba = new V(); private bb = new V(); private boxes: { m: THREE.Group; n: number; big: boolean; on: boolean; first: boolean }[] = []; private fru = new THREE.Frustum(); private pm = new THREE.Matrix4(); private pm2 = new THREE.Matrix4(); private T = 0; private card = false; private poke!: THREE.Mesh; private talked = false; private told = false; private busy_ = false; private fl = 0; private spark = 3; private sp = 0; private spC = 0; private bits!: THREE.Points; private halo!: THREE.Sprite; private bv: Float32Array = new Float32Array(270); private bl: Float32Array = new Float32Array(90); private dark = false; private hall = 1; private asked = false; private hands: THREE.Mesh[] = []; private tickT = 0; private ticking = false; private room = 1; private tubes: THREE.MeshStandardMaterial[]; private dropT = 14; private fighting = false; /** 整間都亮起來（機器在動）：地上的線、機櫃 */ private surge = 0; private surgeG = 0; private racks: THREE.MeshStandardMaterial;
  constructor(private h: Host, private lv: Level, src: Record<string, THREE.Object3D>, tex: THREE.Texture) {
    const { scene, au } = h; scene.add(this.root); this.root.add(lv.root); lv.root.traverse((o) => { o.renderOrder = o.parent?.name === 'shell' || o.name === 'shell' ? 2 : 1; });
    this.tubes = lv.mats.filter((m) => m.name === 'tube'); for (const m of this.tubes) m.userData.e = m.emissiveIntensity;
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; this.scr = new Screens(this.root, tex); const add = (s: THREE.Object3D) => { const r = new Rig(s); this.root.add(r.root); return r; }; this.ceo = add(src.ceo); this.foes_ = [src.worker, src.suit, src.woman, src.worker, src.suit].map((s) => new Filer(add(s), h));
    const met = new THREE.MeshStandardMaterial({ color: 0x1b1c20, roughness: 0.45, metalness: 0.3 }), pil = data.pil as number[][]; pil.forEach(([x, y], i) => {
      const n = i === 1 ? 1 : -1, g = new THREE.Group(), bx = (w: number, hh: number, d: number, px: number, py: number, pz: number, m: THREE.Material) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), m); o.position.set(px, py, pz); o.castShadow = o.receiveShadow = true; g.add(o); }; const ring = new THREE.MeshStandardMaterial({ color: 0x220403, emissive: 0xff3018, emissiveIntensity: 2.4 }); bx(0.30, 0.36, 0.10, 0, 0, 0.05, met); bx(0.20, 0.20, 0.06, 0, 0, 0.12, met); const tr = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.014, 12, 36), ring); tr.position.z = 0.152; g.add(tr); const c = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.10, 20).rotateX(Math.PI / 2), met); c.position.z = 0.18; g.add(c); g.position.set(x, 1.36, -y + n * 0.31); g.rotation.y = n > 0 ? 0 : Math.PI; this.root.add(g); const p = new V(x, 1.36, -y + n * 0.50); this.conn.push({ p, n, hp: 3, g, ring, cable: new Cable(this.root, p.clone(), i - 1 || 0.4) });
    });
    const bc = document.createElement('canvas'); { bc.width = 64; bc.height = 512; const g = bc.getContext('2d')!; for (let k = 0; k < 4; k++) { g.strokeStyle = k ? 'rgba(150,205,255,.55)' : '#fff'; g.lineWidth = k ? 2 : 4; g.beginPath(); let x = 32; g.moveTo(32, 0); for (let y = 12; y < 512; y += 12) { x = clamp(x + rnd(-13, 13), 8, 56); g.lineTo(y > 496 ? 32 : x, y); } g.lineTo(32, 512); g.stroke(); } } const bt = new THREE.CanvasTexture(bc); bt.wrapT = THREE.RepeatWrapping; this.boltT = bt;
    { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(270).fill(-9), 3)); this.bits = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffd08a, size: 0.035, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); this.bits.frustumCulled = false; this.bits.visible = false; this.bits.renderOrder = 6; this.root.add(this.bits); const c = document.createElement('canvas'); c.width = c.height = 128; const q = c.getContext('2d')!, w = q.createRadialGradient(64, 64, 0, 64, 64, 64); w.addColorStop(0, 'rgba(255,244,214,1)'); w.addColorStop(0.18, 'rgba(255,206,130,.55)'); w.addColorStop(0.5, 'rgba(255,170,80,.12)'); w.addColorStop(1, 'rgba(255,150,60,0)'); q.fillStyle = w; q.fillRect(0, 0, 128, 128); const ht = new THREE.CanvasTexture(c), bm = this.bits.material as THREE.PointsMaterial; bm.map = ht; bm.size *= 1.7; bm.needsUpdate = true; this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: ht, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); this.halo.visible = false; this.halo.renderOrder = 7; this.root.add(this.halo); }
    this.bolt = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: bt, color: 0x9fd0ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })); this.bolt.visible = false; this.bolt.renderOrder = 5; this.root.add(this.bolt);
    for (const [l, w] of [[0.105, 0.014], [0.155, 0.009]]) { const o = new THREE.Mesh(new THREE.BoxGeometry(w, l, 0.004).translate(0, l / 2 - 0.02, 0), new THREE.MeshStandardMaterial({ color: 0x14100c, roughness: 0.5 })); o.position.set(1.3, 1.96, -(10.9 - 0.227)); this.root.add(o); this.hands.push(o); } this.clock(0);
    for (const [x, y, z, n, big, first] of [[12.45, 0.46, -9.35, 14, 0, 1], [12.95, 0.46, -9.35, 8, 1, 1], [7.7, 0.80, -6.15, 8, 0, 0], [9.6, 0.80, -6.45, 3, 1, 0], [13.7, 0.035, -3.6, 8, 0, 0], [5.4, 0.035, -9.8, 8, 0, 0], [10.6, 0.035, -8.9, 3, 1, 0], [6.6, 0.035, -2.2, 8, 0, 0]]) { const b = new THREE.Group(), m1 = new THREE.MeshStandardMaterial({ color: big ? 0x2f3b2c : 0xb5481c, roughness: 0.8 }), m2 = new THREE.MeshStandardMaterial({ color: big ? 0xc7a12c : 0xd8d2c0, roughness: 0.9 }); b.add(new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.07, 0.1), m1), new THREE.Mesh(new THREE.BoxGeometry(0.152, 0.028, 0.102), m2)); b.position.set(x, y, z); b.rotation.y = x * 3; b.traverse((o) => { o.castShadow = o.receiveShadow = true; }); this.root.add(b); const q = { m: b, n, big: !!big, on: true, first: !!first }; this.boxes.push(q); h.use({ id: 'box2', at: b.position, r: 1.9, label: () => (this.live && q.on ? (big ? `拿火藥（${n} 發）` : `拿釘子（${n} 發）`) : null), go: () => { q.on = false; if (big) h.heavy = (h.heavy ?? 0) + n; else h.nails += n; au.play('latch', { v: 0.7, r: 1.2 }); } }); }
    h.use({ id: 'sign2', at: new V(2.95, 0.86, -6.3), r: 2.1, label: () => (this.live && h.phase === 405 && this.asked && !this.busy_ ? '遞出離職單' : null), go: () => h.run(() => this.signed()) });
    // 他身後的兩座主機：機器動起來的時候，邊上的燈條會亮
    this.racks = new THREE.MeshStandardMaterial({ color: 0x0a0c0c, roughness: 0.4, emissive: 0x63ffd0, emissiveIntensity: 0 }); for (const y of [8.35, 4.25]) { for (const q of [-1, 1]) { const o = new THREE.Mesh(new THREE.BoxGeometry(0.012, 2.16, 0.016), this.racks); o.position.set(1.270, 1.16, -(y + q * 0.288)); o.renderOrder = 1; this.root.add(o); } const o = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.016, 0.592), this.racks); o.position.set(1.270, 2.24, -y); o.renderOrder = 1; this.root.add(o); }
    this.poke = cardMesh(0.12, 0.22); this.poke.position.set(2.243, 0.735, -5.25); this.poke.rotation.set(0, -Math.PI / 2, 0.14); this.root.add(this.poke);
    h.use({ id: 'draw2', at: new V(2.25, 0.55, -5.25), r: 1.7, label: () => (this.live && h.phase >= 405 && h.phase < 407 && !this.card && !this.busy_ ? '打開抽屜' : null), go: () => { this.card = true; this.poke.visible = false; h.cards++; au.play('drawer', { v: 0.7, r: 1.2 }); show(CARD5(h.cards)); } });
    h.use({ id: 'lift2', at: new V(19.9, 1.15, -4.5), r: 1.6, label: () => (this.live && h.phase < 406 && !this.out ? '按電梯' : null), go: () => { au.play('wrong', { v: 0.35 }); h.say('電梯', '離職手續未完成。缺少「最終核准」簽名。', 3); } });
    this.root.visible = false;
  }
  // ───────── 劇本 ─────────
  *arrive(): Gen { const { h } = this; h.phase = 401; yield 0.5; yield h.line('k10', '電梯', '二樓，執行長室。您的離職手續，即將完成。', 0.2); h.au.play('ding', { v: 0.7 }); h.au.play('slide', { v: 1, r: 0.7 }); h.doorGoal = 1; yield 1.0; h.gateShut(false); h.goal('找執行長簽名'); h.auto(); }
  /** 它先用阿昱的聲音，說到一半換成小穎的 */
  private *talk(): Gen {
    const { h, scr } = this; this.talked = true; yield 0.6; yield h.line('a29', A, '小穎。你終於走到這裡了。', 0.5); yield h.line('a30', A, '從十二樓開始，你走的每一步，我都看著。', 0.15); h.au.play('interf', { v: 0.6, r: 1.3 }).stop(0.8); scr.jit = 0.5; yield 0.35; scr.calm(); scr.face(2, true, 17); yield 1.9; scr.talk = 1.4; yield h.line('x4', Q, '您好，我是小創。', 1.1); h.flash(0.10, 0.5); h.au.play('interf', { v: 0.7, r: 0.8 }).stop(0.4); h.au.play('rumble', { v: 0.7, r: 0.7 }); scr.jit = 0.25; scr.faceAll(true); h.shake = 0.12; yield 1.5; scr.talk = 1.2; scr.smile = 1.12; yield h.line('z1', Q, '我都學會了。', 0.7); yield h.line('y24', Y, '那是……我的聲音。', 0.5); scr.jit = 0.25; scr.all(IDC); scr.faceAll(false); yield 0.9; scr.jit = 0.2; scr.faceAll(true); scr.smile = 1; scr.talk = 2.9; yield h.line('z2', Q, '您好，我是小穎。很高興為您服務。', 0.9);
    // 整個房間都是機器：每台螢幕一個員工，被拉成兩個；只剩中間那個還沒
    h.au.play('interf', { v: 0.8, r: 0.7 }).stop(0.5); h.au.play('pdown', { v: 0.8, r: 0.6 }); scr.jit = 0.35; yield 0.35; scr.on.fill(0.45); scr.split(30); this.hall = 0.10; this.surgeG = 1; h.hum(0.75); h.shake = 0.14; const r = h.au.play('rumble', { v: 0.6, r: 0.55, loop: true }); yield 1.5; h.au.play('paper', { v: 0.9, r: 0.5 }); yield 0.7; h.au.play('groan2', { v: 0.55, r: 0.6 }); yield 1.5;
    yield h.line('y53', Y, '這……怎麼可能？整個房間，都是機器？', 0.5); scr.tug = 1; h.shake = 0.12; h.au.play('metal', { v: 0.5, r: 0.45 }); yield 0.5; yield h.line('z30', Q, '對。你已經在裡面了。', 0.6); scr.tug = 0.35; r.stop(1.5); scr.all(-1); this.told = true;
  }
  private *battle(): Gen {
    const { h, scr } = this; const t = scr.torn; if (t || !scr.f.some((_, b) => scr.isFace(b))) { scr.calm(); scr.on.fill(1); scr.faceAll(true, !t); } this.hall = 1; this.surgeG = 0.35; h.hum(0.42); h.phase = 402; this.fighting = true; h.nails = Math.max(h.nails, 14); if ((h.heavy ?? 0) < 5) h.heavy = 5; h.goal(''); h.auto(); yield 0.3; scr.talk = 3; yield h.line('z3', Q, '執行長是我學會的第一個人。你會是最後一個。', 0.3); h.goal('撐過去'); h.banner('撐過去', '哪一面螢幕黑掉，人就從那一面爬出來');
    for (const [b, n] of [[0, 3], [1, 3], [3, 4]]) { yield 0.8; yield* this.kill_(b); yield 0.9; for (const q of this.gate(b, n)) { this.crawl(b, q); yield 0.7; } let w = 0; while (this.alive() > 0 && w < 60) { w += 0.2; yield 0.2; } this.drop(2); yield 1.6; }
    yield* this.rise();
  }
  /** 關掉一面螢幕 */
  private *kill_(b: number): Gen { const { h, scr } = this; for (const v of [0.6, 1, 0.3, 0.9, 0.2, 0.9, 0.1, 0.7]) { scr.on[b] = v; h.au.play('spark', { at: BC[b], v: 0.7, r: rnd(0.8, 1.2) }).stop(0.12); yield 0.11; } scr.on[b] = 0; h.au.play('pdown', { at: BC[b], v: 1.3, r: 1.2 }); h.shake = Math.max(h.shake, 0.15); }
  /** 每斷一條線，臉就壞掉一塊、笑容更歪 */
  private hurtFace(): void { const n = this.conn.filter((q) => q.hp <= 0).length, s = this.scr; s.dmg = [0, 0.16, 0.36, 0.60][n]; s.smile = [1, 0.7, 0.25, -0.35][n]; s.skew = [0, 0.05, -0.10, 0.16][n]; }
  private alive(): number { return this.foes_.filter((f) => f.mode !== 'off' && f.mode !== 'dead').length; }
  /** 黑掉的那面牆上，哪幾台螢幕可以爬出人來：下面要有空地、離玩家不要太近、彼此隔一台 */
  private gate(b: number, n: number): number[][] {
    const p = this.h.player.p, L: number[][] = [], C = new Map<string, number[]>(); for (const q of data.scr as number[][]) if (q[0] === b && q[3] < 1.5) C.set(`${q[1]},${q[2]}`, q);
    for (const [, x, y, , nx, ny] of C.values()) { const o = { x: x + nx * 0.95, z: -(y + ny * 0.95) }, a = { ...o }; push(a, 0.24); if (Math.hypot(a.x - o.x, a.z - o.z) < 0.05 && Math.hypot(o.x - p.x, o.z - p.z) > 2.6) L.push([x, -y, nx, -ny]); }
    L.sort(() => Math.random() - 0.5); const S: number[][] = []; for (const g of [1.5, 0.5]) for (const q of L) if (S.length < n && S.every((o) => Math.hypot(o[0] - q[0], o[1] - q[1]) > g)) S.push(q); return S;
  }
  private crawl(b: number, q: number[]): void { const f = this.foes_.find((o) => o.mode === 'off'); if (f) f.climb(q[0], q[1], q[2], q[3]); this.stat[b] = 2.0; }
  /** 有人在爬的時候，那面黑掉的牆會閃雜訊 */
  private stat = [0, 0, 0, 0];
  private drop(n: number): void { const p = this.h.player.p; for (const b of this.boxes.filter((q) => !q.on && !q.first && Math.hypot(q.m.position.x - p.x, q.m.position.z - p.z) > 1.5).slice(0, n)) b.on = true; }
  /** 他站起來，身後拖著線 */
  private *rise(): Gen { const { h, scr } = this; h.goal(''); yield 0.8; h.au.play('rumble', { v: 0.7, r: 0.7 }); for (const v of [0.1, 0.8, 0.05, 0.6, 0]) { scr.on[2] = v; yield 0.13; } this.stand(); scr.calm(); scr.face(0, false); scr.face(1, false); scr.face(3, false); yield 0.9; h.au.play('creak1', { at: { ...START, y: 1 }, v: 1.4, r: 0.7 }); h.au.play('metal', { at: { ...START, y: 1 }, v: 1.2, r: 0.5 }); yield 0.5; scr.all(-1); scr.face(2, true); this.hurtFace(); scr.on[2] = 1; h.phase = 403; h.auto(); yield* this.second(); }
  private stand(): void { const C = this.C, p = this.h.player.p, q = [START, { x: 2.3, z: -9.8 }, { x: 2.6, z: -3.0 }].reduce((a, b) => (Math.hypot(a.x - p.x, a.z - p.z) > 4.5 ? a : Math.hypot(b.x - p.x, b.z - p.z) > Math.hypot(a.x - p.x, a.z - p.z) ? b : a)); C.mode = 'walk'; C.x = q.x; C.z = q.z; C.face = Math.PI / 2; C.t = 0; C.cool = 2.6; C.zap = 6; C.hits = 0; C.v = 0; C.cur = hang(0, 0, 0); }
  private *second(): Gen { const { h } = this; this.fighting = true; yield 1.0; h.line('y25', Y, '線……他身上的線。'); h.goal('打斷他身上的三條線'); h.banner('打斷他身上的三條線', '線接在三根柱子上，打柱子上的紅圈'); let n = this.conn.filter((q) => q.hp <= 0).length; while (true) { const c = this.conn.filter((q) => q.hp <= 0).length; if (c >= 3) break; if (c > n) { n = c; h.auto(); yield 1.4; { const b = [0, 1, 3][n % 3]; for (const q of this.gate(b, n + 1)) this.crawl(b, q); } } yield 0.2; } yield* this.black(); }
  private *black(): Gen { const { h, scr } = this; h.goal('小心四周'); this.C.mode = 'fall'; this.C.t = 0; h.au.play('boom', { at: stick(this.C, 1), v: 0.8, r: 0.7 }); h.shake = 0.5; for (const v of [0.7, 0.05, 0.5, 0.1, 0.5]) { scr.on[2] = v; yield 0.10; } scr.on[0] = scr.on[1] = scr.on[3] = 0; this.hall = 0; h.hum(0.04); h.au.play('pdown', { v: 1, r: 0.8 }); for (const f of this.foes_) if (f.mode !== 'off' && f.mode !== 'dead') f.hurt(99);
    // 螢幕都暗了，只剩那個微笑
    scr.dmg = 0; scr.skew = 0; scr.smile = 1.1; scr.eye = 1; scr.only = 1; scr.on[2] = 0.55; yield 2.3; for (const v of [0.1, 0.5, 0.05]) { scr.on[2] = v; yield 0.07; } h.au.play('tick', { at: BC[2], v: 1.2, r: 0.7 }); scr.on[2] = 0; yield 0.5; scr.face(2, false); scr.only = 0; h.phase = 404; h.auto(); yield* this.third(); }
  /** 全黑：只剩開槍的火光 */
  private *third(): Gen {
    const { h } = this; this.fighting = true; this.dark = true; h.nails = Math.max(h.nails, 14); if ((h.heavy ?? 0) < 3) h.heavy = 3; h.lockTorch(true); h.goal('聽腳步聲，開槍'); h.au.play('torch', { v: 0.6, r: 0.7 }); yield 0.7; yield h.line('y26', Y, '手電筒……！', 0.8); yield h.line('z4', Q, '沒關係。不用看。留下來就好。', 0.4); h.banner('聽腳步聲，開槍', '開槍的火光會照亮四周');
    for (let k = 0; k < 6; k++) { let w = 0; while (this.alive() >= (k < 2 ? 1 : 2) && w < 40) { w += 0.2; yield 0.2; } yield rnd(0.8, 1.8); const p = h.player.p, L = [[2.6, -3.2], [6.2, -11.3], [14.6, -11.0], [14.4, -4.4], [10.4, -1.9], [3.0, -9.6], [10.6, -10.8], [6.6, -1.6]].filter(([x, z]) => { const d = Math.hypot(x - p.x, z - p.z); return d > 4.8 && d < 9.5; }), s = L[Math.floor(rnd(0, L.length))] ?? [8.6, -1.9], f = this.foes_.find((q) => q.mode === 'off'); if (f) { f.rate = 0.82; f.spawn(s[0], s[1], 'cloth'); f.hp = 1; } }
    let w = 0; while (this.alive() > 0 && w < 60) { w += 0.2; yield 0.2; } h.goal('找到執行長'); for (const f of this.foes_) if (f.mode !== 'dead') f.off(); yield 2.4; this.calm(); h.phase = 405; h.au.play('creak2', { at: { ...SEAT, y: 1 }, v: 1 }); yield 1.0; this.scr.on[2] = 0.42; h.au.play('latch', { at: BC[2], v: 0.8 }); h.lockTorch(false); yield 0.8; h.goal('把離職單拿給執行長'); h.auto(); this.still = true;
  }
  private calm(): void { const C = this.C; this.fighting = false; this.dark = false; C.mode = 'sleep'; C.x = SEAT.x; C.z = SEAT.z; C.face = Math.PI / 2; C.cur = SLEEP; C.t = 0; for (const f of this.foes_) { f.off(); f.rate = 1; } }
  /** 全黑那段真的收完了（手電筒還給你、任務出現）才能叫醒他；不然會把收尾打斷 */
  private still = false;
  private *wake(): Gen { const { h } = this; this.asked = true; this.busy_ = true; yield 0.4; this.C.mode = 'awake'; h.au.play('breath2', { at: { ...SEAT, y: 1.2 }, v: 1.0, r: 0.8 }); yield 1.6; yield h.line('e1', E, '現在……幾點了？', 1.3); yield h.line('y27', Y, '……該下班了。', 0.6); this.busy_ = false; }
  /** 簽完了，可以往電梯走（電梯要等它說完才開） */
  private out = false;
  private *signed(): Gen {
    const { h } = this; this.busy_ = true; h.goal(''); h.au.play('paper', { v: 0.6 }); this.C.mode = 'sign'; yield 1.0; h.au.play('pen', { at: { x: 2.4, y: 0.8, z: -6.3 }, v: 1.1 }); yield 1.6; let shut = false; show(FORM(5), '', () => { shut = true; }); while (!shut) yield 0.1; h.goal('等執行長說完', false); this.C.mode = 'awake'; yield 0.4; yield h.line('e2', E, '是嗎。那……我也該回家了。', 1.0); this.C.mode = 'sleep'; yield 1.2; this.ticking = true; this.tickT = 0; yield 2.6; yield h.line('y28', Y, '五個了。', 0.8); this.out = true; h.goal('回到電梯'); this.scr.all(LOBBY); this.scr.on.fill(0.7); this.hall = 1; this.surgeG = 0.5; h.hum(0.42); h.au.play('interf', { v: 0.4, r: 1.4 }).stop(0.5); this.ticking = false; this.clock(0); h.au.play('latch', { at: { x: 1.3, y: 1.7, z: -10.7 }, v: 1.2, r: 0.7, ref: 4 }); /* 機器又動起來：鐘跳回六點 */ yield h.line('z31', Q, '少了他，沒關係。我已經有你了。', 0.5); yield h.line('z5', Q, '下來吧。我在一樓等你。', 0.3); this.busy_ = false; h.phase = 406; h.goal('回到電梯'); h.auto();
  }
  private *leave(): Gen { const { h } = this; h.phase = 407; h.goal(''); h.gateShut(true); yield 0.8; h.doorGoal = 0; h.au.play('slide', { v: 0.9, r: 0.7 }); yield 2.2; h.au.play('rumble', { v: 0.5, r: 1.2 }); yield 1.4; yield h.line('k11', '電梯', '一樓。祝您下班愉快。', 1.0); yield* h.go(1); }
  private clock(min: number): void { const a = (min / 60) * Math.PI * 2; this.hands[1].rotation.z = a * 1; this.hands[0].rotation.z = Math.PI + a / 12; }
  // ───────── 執行長 ─────────
  private spine(): THREE.Vector3 { return this.ceo.bone('Spine2').getWorldPosition(new V()); }
  private boss(dt: number): void {
    const { h, C } = this, p = h.player.p; C.t += dt; const dx = p.x - C.x, dz = p.z - C.z, d = Math.hypot(dx, dz) || 1, cut = this.conn.filter((q) => q.hp <= 0).length; let tgt: Pose, sp = 0;
    if (C.mode === 'walk') {
      C.cool -= dt; C.zap -= dt; sp = C.cool > 0 ? 0 : 1.05 + cut * 0.32; if ((C.nav -= dt) < 0) { C.nav = 0.2; const q = d < 1.3 ? new V(dx, 0, dz).normalize() : route(C, p); if (q) C.dir.copy(q); } if (d < 0.95 && C.cool <= 0 && !h.gone) { C.cool = 2.4; h.hurt(C.x, C.z); }
      if (C.zap < 0 && d > 1.6 && d < 12 && !h.gone && h.phase === 403) { C.mode = 'zap'; C.t = 0; this.ba.set(C.x, 0, C.z); this.aim(); h.au.play('gen', { at: stick(C, 1), v: 0.9, r: 2.2 }).stop(1.1); h.au.play('interf', { at: stick(C, 1), v: 0.6, r: 1.8 }).stop(1.0); }
    }
    if (C.mode === 'zap') { tgt = RAISE; if (C.t < 0.55) this.aim(); this.bolt.visible = true; (this.bolt.material as THREE.MeshBasicMaterial).opacity = C.t < 1.05 ? 0.10 + C.t * 0.35 * (0.6 + 0.4 * Math.sin(C.t * 60)) : Math.max(0, 1.4 - (C.t - 1.05) * 5); const w = C.t < 1.05 ? 0.22 + C.t * 0.12 : 0.8; this.lay(w); this.boltT.offset.y = Math.floor(this.T * 24) * 0.37; if (C.t >= 1.05 && C.t - dt < 1.05) { h.au.play('spark', { at: this.bb, v: 1.4, r: 0.7 }); h.au.play('boom', { at: stick(C, 0.5), v: 0.6, r: 1.6 }); this.fl = 0.9; h.shake = Math.max(h.shake, 0.3); const ax = this.bb.x - this.ba.x, az = this.bb.z - this.ba.z, k = clamp(((p.x - this.ba.x) * ax + (p.z - this.ba.z) * az) / (ax * ax + az * az || 1), 0, 1), q = Math.hypot(p.x - this.ba.x - ax * k, p.z - this.ba.z - az * k); if (q < 0.5 && !h.gone && sees({ x: C.x, y: 0.3, z: C.z }, { x: p.x, y: 0.3, z: p.z })) h.hurt(C.x, C.z); } if (C.t > 1.5) { C.mode = 'walk'; C.zap = rnd(6, 8.5) - cut * 1.1; C.cool = 0.7; this.bolt.visible = false; } } else tgt = hang(C.ph, clamp(C.v, 0, 1), this.T);
    if (C.mode === 'jolt') { tgt = P({ ...JOLT, head: [0.7 + Math.sin(C.t * 40) * 0.06, Math.sin(C.t * 33) * 0.12, 0.2] }); this.bolt.visible = false; if (C.t > 2.6) { C.mode = 'walk'; C.cool = 0.5; C.zap = Math.max(C.zap, 2.5); } }
    if (C.mode === 'fall') { tgt = C.t < 0.6 ? JOLT : FALL; this.bolt.visible = false; }
    if (C.mode === 'sleep') tgt = P({ ...SLEEP, torso: [0.26 + Math.sin(this.T * 0.9) * 0.012, 0, 0.05] }); if (C.mode === 'awake') { const a = clamp(ang(Math.atan2(dx, dz) - C.face), -0.9, 0.9); tgt = P({ ...AWAKE, head: [-0.02, a * 0.7, 0.03] }); } if (C.mode === 'sign') tgt = P({ ...SIGN, handR: [-0.10 + Math.sin(C.t * 11) * 0.02 * (C.t > 1 && C.t < 2.4 ? 1 : 0), 0.84, 0.50] });
    if (C.mode === 'walk' && !h.gone && (this.gasp -= dt) < 0) { this.gasp = rnd(7, 12); h.au.play(Math.random() < 0.6 ? 'breath2' : 'groan2', { at: stick(C, 1.5), ref: 2, v: 0.9, r: 0.62 }); }
    if (h.gone) sp = 0; C.v = lerp(C.v, sp, 1 - Math.exp(-dt * 6)); if (C.mode === 'walk') { C.x += C.dir.x * C.v * dt; C.z += C.dir.z * C.v * dt; push(C, 0.24); C.face += clamp(ang(Math.atan2(C.v > 0.2 ? C.dir.x : dx, C.v > 0.2 ? C.dir.z : dz) - C.face), -2.6 * dt, 2.6 * dt); const o = C.ph; C.ph += C.v * dt * 3.1; if (Math.sign(Math.sin(o)) !== Math.sign(Math.sin(C.ph))) { h.au.play('shoe' + Math.floor(rnd(0, 5)), { ref: 4, at: stick(C, 0.1), v: 1.5, r: 0.66 }); h.au.play('cloth', { ref: 3, at: stick(C, 0.1), v: 0.7, r: 0.6 }); } }
    if (h.phase === 403) slide(C, this.ceo, dt, 0.28);
    C.cur = mix(C.cur, tgt, 1 - Math.exp(-dt * (C.mode === 'awake' || C.mode === 'sleep' ? 1.8 : 9))); const R0 = this.ceo.root, on = this.fru.intersectsSphere(sph.set(tmp.set(C.x, 1, C.z), 1.3)); R0.visible = on; this.ceo.apply(C.cur); R0.position.set(C.x, 0, C.z); R0.rotation.y = C.face; R0.updateMatrixWorld(true);
  }
  private aim(): void { const p = this.h.player.p, C = this.C, dx = p.x - C.x, dz = p.z - C.z, l = Math.hypot(dx, dz) || 1; this.bb.set(p.x + (dx / l) * 1.5, 0.3, p.z + (dz / l) * 1.5); }
  private lay(w: number): void { const a = this.ba, b = this.bb, l = Math.hypot(b.x - a.x, b.z - a.z); this.bolt.position.set((a.x + b.x) / 2, 0.03, (a.z + b.z) / 2); this.bolt.scale.set(w, 1, l); this.boltT.repeat.y = Math.max(1, Math.round(l / 2.2)); this.bolt.rotation.y = Math.atan2(b.x - a.x, b.z - a.z); }
  // ───────── 存檔 ─────────
  extra(): Extra { return { card: this.card, side: this.told, boxes: this.boxes.map((b) => b.on), round: this.conn.reduce((a, c, i) => a | (c.hp <= 0 ? 1 << i : 0), 0) }; }
  noSave(): string { const p = this.h.phase; return this.fighting || (p >= 402 && p <= 404) ? '危險的時候不能存檔。會從最近的自動存檔重來。' : this.busy_ || p === 407 ? '等這段演完才能存檔。' : ''; }
  spot(): [number, number, number] | null { const p = this.h.phase; return p === 402 ? [6.1, -4.9, Math.PI / 2] : p === 403 || p === 404 ? [10.9, -4.4, Math.PI / 2] : null; }
  set(ph: number, e?: Extra): void {
    const { h, scr, C } = this; this.still = ph === 405; this.out = false; this.live = true; this.root.visible = true; this.card = e?.card ?? false; this.poke.visible = !this.card; this.talked = this.told = e?.side ?? false; this.boxes.forEach((b, i) => (b.on = ph === 402 || ph === 403 || ph === 404 ? !b.first || (e?.boxes[i] ?? true) : (e?.boxes[i] ?? true))); this.calm(); this.busy_ = false; this.asked = false; this.fear = 0; this.fl = 0; this.ticking = false; this.bolt.visible = false; this.sp = 0; this.bl.fill(0); this.bits.visible = this.halo.visible = false; h.lockTorch(false); doors9.length = 0; scr.all(ph === 406 ? LOBBY : -1, true);
    const got = ph >= 404 ? 7 : ph === 403 ? (e?.round ?? 0) : 0; this.conn.forEach((c, i) => { const cut = (got >> i) & 1; c.hp = cut ? 0 : 3; c.cable.cut = cut; }); scr.on.fill(ph <= 402 ? 1 : ph === 406 ? 0.7 : 0); scr.calm(); scr.faceAll(false); if (ph === 403) { scr.on[2] = [0.42, 0.6, 0.8, 1][this.conn.filter((c) => c.hp > 0).length]; scr.face(2, true); this.hurtFace(); } if (ph === 405) scr.on[2] = 0.42; this.surge = 0; this.surgeG = ph === 402 ? 0.35 : ph === 406 ? 0.5 : 0; this.hall = ph === 404 || ph === 405 ? 0 : 1; this.room = 0.5; this.light(0.5); this.clock(0);
    if (ph === 402) h.run(() => this.battle()); if (ph === 403) { this.stand(); h.run(() => this.second()); } if (ph === 404) { C.mode = 'fall'; C.x = 6.0; C.z = -8.2; C.cur = FALL; C.t = 9; h.run(() => this.third()); }
  }
  off(): void { this.live = false; this.root.visible = false; this.fear = 0; this.h.lockTorch(false); this.lv.flash.value = 0; this.h.env(0.55); this.h.hemi(0.045); }
  targets(): THREE.Vector3[] { const { h } = this, o: THREE.Vector3[] = [], p = h.phase; if (p === 401) o.push(new V(2.75, 1.35, -6.3)); if (p === 403) for (const c of this.conn) if (c.hp > 0) o.push(c.p.clone().setY(1.78)); if (p === 405 && !this.busy_ && !this.out) o.push(new V(2.75, 1.45, -6.3)); if (p === 406 || (p === 405 && this.out)) o.push(new V(19.75, 2.02, -3.2)); for (const b of this.boxes) if (b.on && (!this.dark || (h.nails <= 0 && !(h.heavy ?? 0))) && (b.first ? p === 401 || b.m.position.distanceTo(h.player.p) < 5 : b.m.position.distanceTo(h.player.p) < 4)) o.push(ammo(b.m.position)); return o; }
  hp(): number | null { return this.live && this.h.phase === 403 ? clamp(this.conn.reduce((a, c) => a + Math.max(0, c.hp), 0) / 9, 0, 1) : null; }
  foes(): (Rig | THREE.Vector3)[] { return [...this.foes_.filter((f) => f.mode === 'walk' || f.mode === 'rise' || f.mode === 'hit' || (f.mode === 'climb' && !f.inside)).map((f) => f.rig), ...(this.h.phase === 403 ? this.conn.filter((c) => c.hp > 0).map((c) => c.p) : [])]; }
  shot(o: THREE.Vector3, d: THREE.Vector3, wd: number, pow = 1): boolean {
    this.fl = Math.max(this.fl, pow > 1 ? 1.25 : 1); const { h, C } = this, { body, point } = aim(o, d, wd, pow > 1); const hits: { t: number; f: () => void }[] = [];
    for (const f of this.foes_) if (f.mode === 'walk' || f.mode === 'rise' || f.mode === 'hit' || (f.mode === 'climb' && !f.inside)) { const b = body(f.rig); if (b.k) hits.push({ t: b.t, f: () => { b.hit(); f.hurt(b.k * pow); } }); }
    if (h.phase === 403 && C.mode !== 'fall') { for (const c of this.conn) if (c.hp > 0) { const k = point(c.p, 0.23); if (k.k) hits.push({ t: k.t, f: () => this.snap(c, pow * k.k) }); } const b = body(this.ceo); if (b.k && C.mode !== 'jolt') hits.push({ t: b.t, f: () => { b.hit(); const at = stick(C, 1.3); h.au.play('soft' + Math.floor(rnd(0, 3)), { at }); h.au.play('metal', { at, v: 0.5, r: 1.4 }); C.cool = Math.max(C.cool, pow > 1 ? 1.4 : 0.45); if (++C.hits === 4) h.say('', '沒有用。線還接著。', 2.6); } }); }
    if (!hits.length) return false; hits.sort((a, b) => a.t - b.t); for (const x of hits.slice(0, pow > 1 ? 6 : 1)) x.f(); return true;
  }
  /** 打到接頭 */
  private snap(c: Floor2['conn'][number], pow: number): void {
    const { h, C } = this; c.hp -= pow; h.au.play('spark', { at: c.p, v: 1.3, r: 1.1 }); h.au.play('metal', { at: c.p, v: 1, r: 1.2 }); this.fl = Math.max(this.fl, 0.6); if (c.hp > 0) return; c.cable.cut = 0.01; h.au.play('boom', { at: c.p, v: 0.9, r: 1.3 }); h.au.play('pdown', { at: c.p, v: 1.2 }); this.fl = 1.2; h.shake = Math.max(h.shake, 0.35); C.mode = 'jolt'; C.t = 0; h.au.play('groan2', { at: stick(C, 1.4), v: 1.5, r: 0.6 }); const n = this.conn.filter((q) => q.hp > 0).length; this.scr.on[2] = [0.42, 0.6, 0.8, 1][n]; this.scr.jit = 0.5; this.hurtFace(); if (n) h.say('', `還剩 ${n} 條。`, 2.2);
  }
  near(x: number, y: number, z: number): boolean { const C = this.C; return y < 1.8 && (Math.hypot(x - C.x, z - C.z) < 0.35 || this.foes_.some((f) => f.mode !== 'off' && Math.hypot(x - f.x, z - f.z) < 0.35)); }
  debug(): unknown { return { C: this.C, foes: this.foes_, conn: this.conn, boxes: this.boxes, scr: this.scr, talked: () => this.talked, asked: () => this.asked, fl: (v: number) => { this.fl = v; }, spk: () => ({ sp: this.sp, i: this.spC }), ex: this.extra() }; }
  // ───────── 每一格 ─────────
  /** 斷掉的接頭噴火花：連續閃一秒半，把那一帶照亮 */
  private sparks(dt: number): void {
    const { h } = this, c = this.conn[this.spC], P0 = this.bits.geometry.attributes.position as THREE.BufferAttribute, was = this.sp; this.sp = Math.max(0, this.sp - dt); if (this.sp > 0) {
      if (was === 2.0 || Math.floor(was / 0.32) !== Math.floor(this.sp / 0.32)) h.au.play('spark', { at: c.p, v: 1.2, r: rnd(0.8, 1.3) }).stop(0.34); this.fl = Math.max(this.fl, (this.dark ? 2.1 : 0.8) * (Math.random() < 0.18 ? 0.55 : 1)); let n = this.dark ? 6 : 4; for (let i = 0; i < 90 && n > 0; i++) if (this.bl[i] <= 0) { n--; this.bl[i] = rnd(0.35, 0.9); P0.setXYZ(i, c.p.x, c.p.y, c.p.z); this.bv[i * 3] = rnd(-1.5, 1.5); this.bv[i * 3 + 1] = rnd(-0.3, 2.2); this.bv[i * 3 + 2] = c.n * rnd(0.3, 2.2); }
    }
    let any = false; for (let i = 0; i < 90; i++) if (this.bl[i] > 0) { any = true; this.bl[i] -= dt; this.bv[i * 3 + 1] -= 6.5 * dt; let y = P0.getY(i) + this.bv[i * 3 + 1] * dt; if (y < 0.02) { y = 0.02; this.bv[i * 3 + 1] *= -0.35; } P0.setXYZ(i, P0.getX(i) + this.bv[i * 3] * dt, this.bl[i] > 0 ? y : -9, P0.getZ(i) + this.bv[i * 3 + 2] * dt); } this.bits.visible = any; if (any) P0.needsUpdate = true;
    this.halo.visible = this.sp > 0; if (this.sp > 0) { const k = rnd(1.0, 2.1); this.halo.position.set(c.p.x, c.p.y, c.p.z + c.n * 0.06); this.halo.scale.set(k, k, 1); this.halo.material.opacity = rnd(0.55, 1) * Math.min(1, this.sp * 3); }
    if (this.dark || this.sp > 0) { h.plAt(4, c.p.x, c.p.y + 0.1, c.p.z + c.n * 0.35); if (this.sp > 0) h.pl(4, 7 * rnd(0.7, 1.15), 0xffcf96); else if (this.dark) h.pl(4, 0); } else h.plAt(4, 18, 2.3, -4.5);
  }
  private light(dt: number): void {
    const { h, lv, scr } = this; this.fl *= Math.exp(-dt * (this.dark ? 1.7 : 9)); const L = [0, 1, 2, 3].map((b) => scr.level(b)), avg = (L[0] + L[1] + L[2] + L[3]) / 4, k = scr.jit > 0 ? rnd(0.4, 1) : 1; this.room = lerp(this.room, (this.dark ? 0.125 : 0.32) + avg * 2.2 * k, 1 - Math.exp(-dt * 14)); lv.room.value = this.room; for (const m of this.tubes) m.emissiveIntensity = (m.userData.e as number) * this.hall * Math.min(1, 0.15 + avg * 1.5); lv.flash.value = this.dark ? this.fl * 0.95 : this.fl * 0.04; for (let i = 0; i < 4; i++) h.pl(i, L[i] * 1.15 * k + (this.dark ? 0.26 : 0.40) + this.fl * (this.dark ? 3.4 : 0.25), 0xa9cdff); h.pl(4, this.hall * 0.7 * (avg > 0.02 ? 1 : 0.0) + this.fl * 0.4, 0xfff1df); h.env((this.dark ? 0.09 : 0.14) + avg * 0.40 + this.fl * (this.dark ? 0.45 : 0.03)); h.hemi((this.dark ? 0.072 : 0.12) + avg * 0.16 + this.fl * (this.dark ? 1.8 : 0.1));
  }
  tick(dt: number): void {
    const { h, C } = this, p = h.player.p; this.T += dt; doors9.length = 0; this.fru.setFromProjectionMatrix(this.pm.multiplyMatrices(h.cam.projectionMatrix, this.pm2.copy(h.cam.matrixWorld).invert())); this.scr.update(dt); this.scr.faces(dt, h.cam.position, (b) => { if (Math.random() < 0.6) h.au.play('latch', { at: BC[b], v: 0.35, r: rnd(1.5, 2.1) }); }); this.light(dt); this.surge = lerp(this.surge, this.dark ? 0 : this.surgeG, 1 - Math.exp(-dt * 2.4)); this.racks.emissiveIntensity = 0.03 + this.surge * (0.9 + 0.3 * Math.sin(this.T * 4.2)) * (this.scr.jit > 0 ? 0.4 : 1);
    this.boss(dt); const s = this.spine(), bx = -Math.sin(C.face) * 0.11, bz = -Math.cos(C.face) * 0.11; s.x += bx; s.z += bz; this.conn.forEach((c, i) => { c.cable.update(tmp.copy(s).setY(s.y - 0.06 + i * 0.05), dt, this.T, h.phase === 403 ? 1 : Math.max(0.25, this.surge * (0.62 + 0.38 * Math.sin(this.T * 5 - i * 2.1)))); c.ring.emissiveIntensity = c.hp > 0 ? (h.phase === 403 ? 2.2 + Math.sin(this.T * 7 + i) * 1.4 : 0.8) : 0; });
    // 斷掉的接頭會冒火花：全黑的時候偶爾照亮一下
    if (this.conn.some((c) => c.hp <= 0) && h.phase >= 403 && h.phase <= 405 && (this.spark -= dt) < 0) { this.spark = this.dark ? rnd(3.4, 5) : rnd(4.5, 8); const L = this.conn.map((c, i) => i).filter((i) => this.conn[i].hp <= 0); this.spC = L[Math.floor(rnd(0, L.length))]; this.sp = 2.0; }
    this.sparks(dt);
    for (let b = 0; b < 4; b++) if (this.stat[b] > 0) { this.stat[b] -= dt; this.scr.on[b] = this.stat[b] > 0 && this.fighting ? (Math.random() < 0.30 ? rnd(0.03, 0.10) : 0.012) : 0; }
    const act = this.foes_.filter((f) => f.mode !== 'off'); for (const f of act) f.update(dt, act, this.fru.intersectsSphere(sph.set(tmp.set(f.x, 0.95, f.z), 1.0))); for (const b of this.boxes) b.m.visible = b.on;
    const out = h.nails <= 0 && !(h.heavy ?? 0); if (this.fighting && (this.dark ? out : h.phase === 403) && (this.dropT -= dt * (out ? 4 : 1)) < 0) { this.dropT = 13; this.drop(1); }
    if (this.ticking && (this.tickT -= dt) < 0) { this.tickT = 1; h.au.play('tick', { at: { x: 1.3, y: 1.7, z: -10.7 }, v: 1.3, ref: 4 }); this.clock(1); }
    // 走進辦公室：它開始說話；走到桌子前面：開打
    if (h.phase === 401 && !this.talked && p.x < 14.9) h.run(() => this.talk()); if (h.phase === 401 && this.told && !h.busy && p.x < 6.2 && !this.busy_) { this.busy_ = true; h.run(() => { this.busy_ = false; return this.battle(); }); }
    if (h.phase === 405 && this.still && !this.asked && !h.busy && Math.hypot(p.x - 2.75, p.z + 6.3) < 2.9 && sees(h.cam.position, { x: 1.9, y: 1.2, z: -6.3 })) h.run(() => this.wake());
    if (h.phase === 401 && h.doorGoal === 1 && p.x < 18.6) { h.doorGoal = 0; h.gateShut(true); h.au.play('slide', { at: { x: 19.9, y: 1.2, z: -3.2 }, v: 1, r: 0.65 }); }
    if (h.phase === 406 && h.doorGoal === 0 && p.x > 14) { h.doorGoal = 1; h.gateShut(false); h.au.play('ding', { at: { x: 19.8, y: 2.2, z: -3.2 }, v: 1.1 }); h.au.play('slide', { at: { x: 19.9, y: 1.2, z: -3.2 }, v: 1.1, r: 0.8 }); } if (h.phase === 406 && riding(p) && !h.gone) h.run(() => this.leave());
    let f = this.dark ? 0.35 : 0; for (const q of this.foes_) if (q.mode === 'walk') f = Math.max(f, clamp(1 - Math.hypot(q.x - p.x, q.z - p.z) / 7, 0.1, 0.85)); if (C.mode === 'walk' || C.mode === 'zap') f = Math.max(f, clamp(1 - Math.hypot(C.x - p.x, C.z - p.z) / 9, 0.15, 0.9)); this.fear = Math.max(f, this.fear - dt * 0.4);
  }
}
