import { stick as stickTo } from './audio';
// 桓組長：三段對戰。
// 1 坐椅子：直線衝，撞上柱子會卡住才打得到；同一根柱子第二次就會煞車
// 2 站起來：躲在柱子、隔板後面，丟資料夾和釘書機；被瞄準會閃，舉手要丟的時候不會閃；你裝釘子他就衝過來
// 3 對決：站在走道另一頭看錶，錶停了就全速衝過來，要在他撞到你之前打中他
import * as THREE from 'three';
import { Rig, P, mix, type Pose } from './rig';
import { push, sees, route, trace } from './level';
import { slide } from './shot';
import type { Sound } from './audio';

const V = THREE.Vector3, rnd = (a: number, b: number) => a + Math.random() * (b - a), clamp = THREE.MathUtils.clamp, ang = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const PILLARS = [[9.45, -6.45], [8.95, -2.45]];
// ── 坐在椅子上 ──
const REST = P({ hip: [0, -0.35, -0.03], torso: [0.34, 0, 0.05], head: [0.72, 0, 0.10], thigh: [1.35, 1.28], open: [0.16, 0.2], knee: [0.95, 1.1], foot: [0.35, 0.3], handL: [0.33, 0.66, 0.06], handR: [-0.33, 0.62, 0.02], curl: 0.45 });
const DRAG = P({ ...REST, thigh: [1.1, 1.2], knee: [1.5, 1.35], foot: [0.9, 0.8], handL: [0.38, 0.52, -0.22], handR: [-0.38, 0.50, -0.24] });
const AIM = P({ ...REST, torso: [0.12, 0, 0], head: [-0.18, 0, 0.12], handL: [0.30, 0.74, 0.16], handR: [-0.30, 0.74, 0.16], curl: 0.9 });
const RUSH = P({ ...REST, torso: [0.62, 0, 0], head: [-0.62, 0, 0.2], thigh: [0.7, 0.8], knee: [1.5, 1.6], foot: [1, 1], handL: [0.20, 1.05, 0.74], handR: [-0.20, 1.02, 0.76], curl: 0.6 });
const BRAKE = P({ ...REST, torso: [-0.16, 0, 0], head: [0.10, 0, 0], thigh: [1.0, 0.95], knee: [0.55, 0.6], foot: [-0.25, -0.2], handL: [0.36, 0.66, 0.02], handR: [-0.36, 0.66, 0.02], curl: 1 });
const DAZE = P({ ...REST, torso: [0.55, 0.12, 0.18], head: [0.55, 0.1, 0.35], handL: [0.40, 0.42, 0.12], handR: [-0.38, 0.40, 0.18] });
/** 撞上去的那一下：整個人往後仰 */
const BOUNCE = P({ ...REST, torso: [-0.22, 0, 0.04], head: [-0.34, 0.06, 0.10], thigh: [1.15, 1.05], knee: [0.75, 0.8], handL: [0.42, 0.92, 0.10], handR: [-0.42, 0.88, 0.14] });
/** 卡住：癱在椅背上，頭歪到一邊，露在外面 */
const SLUMP = P({ ...REST, hip: [0, -0.35, 0.02], torso: [-0.06, 0.06, 0.08], head: [0.26, 0.10, 0.34], thigh: [1.22, 1.12], knee: [0.85, 0.95], handL: [0.40, 0.44, 0.06], handR: [-0.40, 0.42, 0.08], curl: 0.3 });
const TYPE = P({ ...REST, torso: [0.26, 0, 0], head: [0.55, 0, 0], thigh: [1.5, 1.46], knee: [1.45, 1.5], foot: [0, 0], handL: [0.12, 0.80, 0.36], handR: [-0.12, 0.80, 0.36], tip: 1 });
// ── 站著 ──
const PUSHUP = P({ hip: [0, -0.24, -0.02], torso: [0.72, 0, 0], head: [-0.15, 0, 0], thigh: [0.95, 0.90], knee: [1.05, 1.1], foot: [0.2, 0.2], open: [0.14, 0.14], handL: [0.24, 0.62, 0.30], handR: [-0.24, 0.62, 0.30], curl: 0.3 });
const STAND = P({ torso: [0.02, 0, 0], head: [0.04, 0, 0], open: [0.10, 0.10], thigh: [0.04, -0.04], knee: [0.06, 0.06], handL: [0.27, 0.80, 0.06], handR: [-0.27, 0.80, 0.06], curl: 0.8 });
const STANCE = P({ hip: [0, -0.05, 0], torso: [0.14, -0.12, 0], head: [-0.06, 0.10, 0], open: [0.13, 0.13], thigh: [0.32, -0.12], knee: [0.42, 0.34], handL: [0.24, 1.02, 0.30], handR: [-0.26, 0.98, 0.22], curl: 1.0 });
const CROUCH = P({ hip: [0, -0.40, -0.06], torso: [0.40, 0, 0], head: [-0.26, 0, 0], open: [0.16, 0.16], thigh: [1.45, 0.85], knee: [1.95, 2.1], foot: [0.25, 0.75], handL: [0.20, 0.72, 0.36], handR: [-0.24, 0.62, 0.28], curl: 0.8 });
const WIND = P({ hip: [0, -0.05, -0.05], torso: [-0.06, -0.62, -0.05], head: [0.02, 0.50, 0], open: [0.14, 0.14], thigh: [0.42, -0.26], knee: [0.40, 0.30], handL: [0.12, 1.28, 0.44], handR: [-0.40, 1.56, -0.20], curl: 0.9 });
const TOSS = P({ hip: [0, -0.10, 0.10], torso: [0.42, 0.55, 0.05], head: [-0.32, -0.40, 0], open: [0.12, 0.12], thigh: [0.52, -0.42], knee: [0.60, 0.45], handL: [0.36, 0.92, -0.10], handR: [0.02, 1.14, 0.60], curl: 0.2 });
const SHOVE = P({ hip: [0, -0.10, 0.08], torso: [0.40, 0, 0], head: [-0.30, 0, 0], thigh: [0.55, -0.35], knee: [0.6, 0.4], handL: [0.17, 1.30, 0.62], handR: [-0.17, 1.28, 0.62], curl: 0.1 });
const COCK = P({ hip: [0, -0.06, -0.05], torso: [0.06, 0, 0], head: [-0.05, 0, 0], thigh: [0.35, -0.2], knee: [0.45, 0.35], handL: [0.24, 1.22, 0.14], handR: [-0.24, 1.22, 0.14], curl: 0.3 });
const HURT = P({ hip: [0, -0.12, -0.06], torso: [0.46, 0.15, 0.10], head: [0.30, 0, 0.10], open: [0.14, 0.14], thigh: [0.25, -0.15], knee: [0.55, 0.40], handL: [0.10, 1.02, 0.24], handR: [-0.08, 0.98, 0.26], curl: 0.7 });
const WATCH = P({ torso: [0.05, 0.10, 0], head: [0.40, 0.16, 0], open: [0.12, 0.12], thigh: [0.05, -0.05], knee: [0.06, 0.06], handL: [0.02, 1.22, 0.34], handR: [-0.28, 0.80, 0.04], pole: 0.25, curl: 0.95 });
const SET = P({ hip: [0, -0.20, 0.02], torso: [0.62, 0.20, 0], head: [-0.55, -0.12, 0], open: [0.10, 0.10], thigh: [0.92, -0.10], knee: [1.05, 0.62], foot: [0.1, 0.55], handL: [0.24, 0.72, 0.06], handR: [-0.22, 0.82, 0.42], curl: 1.0 });
const KNEEL = P({ hip: [0, -0.40, 0], torso: [0.62, 0, 0.06], head: [0.40, 0, 0], open: [0.14, 0.14], thigh: [1.50, 0.05], knee: [1.55, 1.62], foot: [0.05, 1.1], handL: [0.20, 0.70, 0.40], handR: [-0.30, 0.42, 0.24], curl: 0.4 });
const FLOOR = P({ hip: [0, -0.66, -0.02], torso: [0.46, 0, 0.05], head: [0.50, 0.05, 0.10], open: [0.20, 0.22], thigh: [1.36, 1.32], knee: [2.55, 2.5], foot: [1.15, 1.15], handL: [0.24, 0.42, 0.26], handR: [-0.24, 0.41, 0.24], curl: 0.35 });
const WALK = (ph: number): Pose => { const s = Math.sin(ph), c = Math.cos(ph); return P({ hip: [s * 0.02, -0.01, 0], pelvis: [0, s * 0.08, 0], torso: [0.10, -s * 0.10, 0], head: [0.02, 0, 0], open: [0.09, 0.09], thigh: [s * 0.42, -s * 0.42], knee: [0.08 + Math.max(0, c) * 0.55, 0.08 + Math.max(0, -c) * 0.55], handL: [0.29, 0.84, 0.05 - s * 0.15], handR: [-0.29, 0.84, 0.05 + s * 0.15], curl: 0.9 }); };
const RUN = (ph: number, lean = 0.30): Pose => { const s = Math.sin(ph), c = Math.cos(ph); return P({ hip: [s * 0.02, -0.06 + Math.abs(c) * 0.03, 0], pelvis: [0, s * 0.16, 0], torso: [lean, -s * 0.26, 0], head: [-lean * 0.75, 0, 0], open: [0.08, 0.08], thigh: [0.12 + s * 0.78, 0.12 - s * 0.78], knee: [0.35 + Math.max(0, c) * 1.05, 0.35 + Math.max(0, -c) * 1.05], foot: [0.1, 0.1], handL: [0.24, 1.06 - s * 0.10, 0.16 - s * 0.26], handR: [-0.24, 1.06 + s * 0.10, 0.16 + s * 0.26], curl: 1.1 }); };
const LEAN = (q: number): Pose => P({ hip: [-q * 0.06, -0.20, 0], torso: [0.26, 0, q * 0.46], head: [-0.10, 0, -q * 0.22], open: q > 0 ? [0.50, 0.06] : [0.06, 0.50], thigh: [0.34, 0.34], knee: [0.72, 0.72], handL: [0.36, 0.98, 0.20], handR: [-0.36, 0.98, 0.20], curl: 0.8 });

/** 對決時兩個人站的位置：走道兩頭 */
export const HOME = { x: 2.4, z: -4.5 }, MARK = { x: 9.3, z: -4.5 };
export type CM = 'off' | 'prowl' | 'turn' | 'roll' | 'aim' | 'charge' | 'brake' | 'stuck' | 'rise' | 'move' | 'hide' | 'peek' | 'wind' | 'toss' | 'dodge' | 'rush' | 'shove' | 'hit' | 'drop' | 'post' | 'watch' | 'dash' | 'miss' | 'fall' | 'out' | 'done';
/** 玩家現在的樣子，每一格由 main.ts 更新 */
export interface Foe { eye: THREE.Vector3; dir: THREE.Vector3; v: THREE.Vector3; /** 在裝釘子 */ load: boolean; /** 開過幾槍 */ shots: number }
/** 每一段的血量、佔血條多少 */
const HP = [8, 13, 1], BAR = [0.34, 0.50, 0.16];
type Kind = 'folder' | 'staple';
interface Item { m: THREE.Object3D; k: Kind; v: THREE.Vector3; st: 'off' | 'hand' | 'fly' | 'drop' | 'lie'; w: THREE.Vector3; t: number }
interface Sheet { m: THREE.Mesh; v: THREE.Vector3; w: number; t: number }
interface Spot { x: number; z: number; px: number; pz: number; low: boolean }

export class Chief {
  readonly g = new THREE.Group(); readonly rig: Rig; mode: CM = 'off'; t = 0; x = 0; z = 0; face = 0; stage = 1; hp = HP[0]; sp = 0; stuckT = 0; tilt = 0;
  private body = new THREE.Group(); private chair = new THREE.Group(); private cx = 0; private cz = 0; private cf = 0; private cv = new V(); private cw = 0; private hitWall = 0; private free = false;
  private cur: Pose = REST; private dir = new V(); private goal = new V(); private navT = 0; private next = 3; private snd: { stop(t?: number): void; gain: GainNode; rate: AudioParam } | null = null; private at = { x: 0, y: 0.2, z: 0 }; private lastHit = 0; private leg = 0;
  /** 上一次撞的是哪根柱子（-1 沒有） */ last = -1; private took = 0; private ph = 0; private aimT = 0; private dcd = 0; private rcd = 0; private scd = 0; private seenShot = 0; private spot: Spot | null = null; private peeks = 0; private combo = 0; private q = 1; private wait = 1; private told = 0; private lane = 0; private noLane = 0; private laneT = 0; private tickT = 0; private fails = 0; private weave = 0; /** 你躲起來：先跑過來找你，看得到直路才全速衝 */ private seek = false; private hold: Item | null = null; private lost = 0; private lit: THREE.MeshStandardMaterial | null = null; private halo: THREE.Sprite | null = null;
  readonly items: Item[] = []; private sheets: Sheet[] = []; private si = 0; private grid: [number, number][] = [];
  foe: Foe = { eye: new V(0, 1.58, 0), dir: new V(0, 0, -1), v: new V(), load: false, shots: 0 };
  onHit: (heavy: boolean, at: THREE.Vector3Like) => void = () => {}; onBlocked: (pillar: boolean) => void = () => {}; onOut: () => void = () => {}; say: (id: string, t: string) => void = () => {}; tip: (t: string) => void = () => {}; onStage: (n: number) => void = () => {}; onLast: () => void = () => {}; dust: (x: number, y: number, z: number, n: number) => void = () => {};
  constructor(src: THREE.Object3D, chair: THREE.Object3D, private au: Sound) {
    this.rig = new Rig(src); this.chair.add(chair); chair.traverse((o) => { o.castShadow = o.receiveShadow = true; }); this.body.add(this.rig.root); this.g.add(this.body, this.chair); this.g.visible = false;
    const std = (c: number, r = 0.7, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, envMapIntensity: 0.5 }), box = (p: THREE.Object3D, w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; p.add(o); return o; };
    const wh = std(0xe6e2d6, 0.95), dk = std(0x17181b, 0.45), st = std(0xa9adb0, 0.3, 0.9), red = std(0x8c1d16, 0.4);
    for (let i = 0; i < 6; i++) { const m = new THREE.Group(), c = std([0x23406b, 0x7a2a1e, 0xa9812c, 0x2c5a43, 0x23406b, 0x7a2a1e][i]); box(m, 0.245, 0.004, 0.33, 0, 0.011, 0, c); box(m, 0.245, 0.004, 0.33, 0, -0.011, 0, c); box(m, 0.006, 0.026, 0.33, -0.122, 0, 0, c); box(m, 0.222, 0.018, 0.30, 0.006, 0, 0, wh); box(m, 0.07, 0.0015, 0.13, 0.02, 0.0140, 0.04, wh); this.add('folder', m); }
    for (let i = 0; i < 3; i++) { const m = new THREE.Group(); box(m, 0.040, 0.010, 0.155, 0, -0.022, 0, dk); box(m, 0.034, 0.016, 0.140, 0, 0.002, -0.004, st); const t = box(m, 0.042, 0.030, 0.150, 0, 0.026, -0.002, i % 2 ? dk : red); t.rotation.x = -0.10; m.scale.setScalar(1.15); this.add('staple', m); }
    const pg = new THREE.PlaneGeometry(0.21, 0.297).rotateX(-Math.PI / 2), pm = new THREE.MeshStandardMaterial({ color: 0xd8d2c0, roughness: 0.95, side: THREE.DoubleSide, envMapIntensity: 0.3 }); for (let i = 0; i < 28; i++) { const m = new THREE.Mesh(pg, pm); m.visible = false; m.receiveShadow = true; this.g.add(m); this.sheets.push({ m, v: new V(), w: 0, t: 0 }); }
  }
  private add(k: Kind, m: THREE.Object3D): void { m.visible = false; this.g.add(m); this.items.push({ m, k, v: new V(), st: 'off', w: new V(), t: 0 }); }
  head(): THREE.Vector3 { return this.rig.bone('Head').getWorldPosition(new V()); }
  /** 血條：三段接在一起 */
  get frac(): number { let f = 0; for (let i = this.stage; i < 3; i++) f += BAR[i]; return clamp(f + BAR[this.stage - 1] * Math.max(0, this.hp / HP[this.stage - 1]), 0, 1); }
  get fighting(): boolean { return !['off', 'prowl', 'fall', 'out', 'done'].includes(this.mode); }
  set(m: CM): void { this.mode = m; this.t = 0; if (m === 'post' && this.stage === 3 && this.tuned !== this.fails + 1) { this.tuned = this.fails + 1; this.tune = this.au.play(this.fails ? 'dbell' : 'dtune', { v: this.fails ? 0.5 : 0.62, wet: 0.35 }); } if (m === 'watch') { this.au.play('dbell', { v: 0.6, wet: 0.4 }); this.trem?.stop(0.05); this.trem = this.au.play('dtrem', { v: 0.75, wet: 0.25 }); } if (['off', 'out', 'done', 'fall', 'prowl'].includes(m)) this.score(true); if (m === 'off') { this.snd?.stop(0.2); this.snd = null; this.g.visible = false; this.clear(); } if (m === 'done') { this.free = false; this.clear(); } }
  /** 決鬥的聲音：風一直吹；他看錶時吉他越彈越急，跟滴答聲一起停，剩下一片安靜 */
  private gust: { stop(t?: number): void } | null = null; private trem: { stop(t?: number): void } | null = null; private tune: { stop(t?: number): void } | null = null; private tuned = 0; /** 第一回合：兩個人先面對面站一下 */ private stare = 0;
  private score(end = false): void { if (end) { this.gust?.stop(1.2); this.trem?.stop(0.04); this.tune?.stop(0.04); this.gust = this.trem = this.tune = null; return; } if (this.stage !== 3 || !this.fighting) return; this.gust ??= this.au.play('dwind', { v: 0.5, loop: true }); if (this.trem && (this.mode !== 'watch' || this.t >= this.wait)) { this.trem.stop(0.03); this.trem = null; this.tune?.stop(0.03); this.tune = null; } }
  /** 從哪一段開始 */
  place(x: number, z: number, f: number, m: CM, stage = 1): void {
    this.x = x; this.z = z; this.face = f; this.stage = stage; this.hp = HP[stage - 1]; this.sp = 0; this.tilt = 0; this.free = stage > 1 || m === 'out'; this.cur = m === 'out' ? FLOOR : this.free ? STAND : REST; this.rig.clean(); this.clear(); this.g.visible = true; this.home = false; this.set(m); this.snd ??= this.au.roll(this.at); this.goal.set(x, 0, z); this.next = 2.4; this.last = -1; this.took = this.aimT = this.dcd = this.scd = this.fails = this.peeks = this.lane = this.noLane = this.lost = this.tuned = this.stare = 0; this.rcd = 3; this.spot = null; this.seenShot = this.foe.shots;
    if (this.free) { const c = { x: m === 'out' ? x + Math.cos(f) * 0.9 : 8.2, z: m === 'out' ? z - Math.sin(f) * 0.9 : -5.3 }; push(c, 0.3); this.cx = c.x; this.cz = c.z; this.cf = f + 2; this.cv.set(0, 0, 0); this.cw = 0; }
  }
  /** 對決就位：站到走道這一頭，椅子挪開；之後每次倒數都回到這裡 */ private home = false;
  mark(x: number, z: number, f: number): void { this.x = x; this.z = z; this.face = f; this.sp = 0; this.home = true; this.spot = null; this.stare = this.noLane = 0; this.goal.set(x, 0, z); const c = { x: 1.4, z: -7.6 }; push(c, 0.3); this.cx = c.x; this.cz = c.z; this.cv.set(0, 0, 0); this.cw = 0; for (const o of this.items) if (o.st !== 'hand') { o.st = 'off'; o.m.visible = false; } }
  /** 說完話，開打 */
  begin(): void { if (this.stage === 1) this.set('turn'); else if (this.stage === 2) { this.spot = null; this.set('move'); } else this.set('post'); }
  private clear(): void { for (const i of this.items) { i.st = 'off'; i.m.visible = false; } for (const s of this.sheets) s.m.visible = false; this.hold = null; }
  private first(bit: number): boolean { if (this.told & bit) return false; this.told |= bit; return true; }
  private play(n: string, v: number, r = 1, y = 1): void { this.au.play(n, { at: { x: this.x, y, z: this.z }, v, r }); }
  /** 回傳 true＝有效傷害 */
  hurt(part: number): boolean {
    const m = this.mode; if (!this.fighting) return false; const a = { x: this.x, y: 1, z: this.z };
    if (this.stage === 1) {
      const ok = m === 'stuck', k = Math.min(part, 4 - this.took); if (m === 'rise') return false; this.hp -= ok ? k : 0.10; if (ok) this.took += k; this.lastHit = 0.25; this.au.play(ok ? 'soft' + Math.floor(rnd(0, 3)) : 'hit', { at: a, v: 1 }); if (ok) this.play('groan' + (3 + Math.floor(rnd(0, 3))), 0.8, 0.6);
      if (this.hp <= 0) { this.set('rise'); this.play('metal', 0.7, 0.5); this.onStage(2); } else if (ok && this.took >= 3.95) { this.play('metal', 0.9, 0.75); this.set('roll'); this.reT = 0; this.next = 1.4; } return ok;
    }
    if (m === 'rise' || m === 'drop' || m === 'post' || m === 'watch' || m === 'miss') return false;   // 演出、看錶的時候打不到
    if (this.stage === 3) { this.hp = 0; this.play('soft' + Math.floor(rnd(0, 3)), 1.2); this.score(true); this.set('fall'); this.onLast(); this.onOut(); return true; }   // 決鬥：一槍定勝負，剩下的血一次打完
    this.hp -= part; this.lost += part; this.play('soft' + Math.floor(rnd(0, 3)), 1.1); this.play('groan' + (3 + Math.floor(rnd(0, 3))), 0.9, 0.64);
    if (this.hp <= 0) { this.hp = 0; this.release(); this.set('drop'); this.onStage(3); return true; }
    if ((m === 'wind' && this.lost >= 1.9) || m === 'rush' || m === 'shove' || part >= 2) { this.release(); this.set('hit'); } this.dcd = Math.min(this.dcd, this.lost >= 3 ? 0 : 0.5); return true;
  }
  private turnTo(a: number, k: number): number { const e = ang(a - this.face), s = clamp(e, -k, k); this.face += s; return Math.abs(e); }
  // ───────── 躲在哪裡 ─────────
  private spots(): [number, number][] { if (!this.grid.length) for (let x = 0.7; x < 10.7; x += 0.34) for (let z = -8.7; z < -0.3; z += 0.34) { const p = { x, z }; push(p, 0.27); if (Math.hypot(p.x - x, p.z - z) < 0.02) this.grid.push([x, z]); } return this.grid; }
  private clear2(x: number, z: number): boolean { const p = { x, z }; push(p, 0.26); return Math.hypot(p.x - x, p.z - z) < 0.03; }
  /** 找一個你看不到、但站起來或踏出一步就看得到你的地方 */
  private cover(p: THREE.Vector3, close: boolean): Spot | null {
    const e = this.foe.eye; let b: Spot | null = null, bs = 1e9;
    for (const [x, z] of this.spots()) {
      const d = Math.hypot(x - p.x, z - p.z); if (d < 2.4 || d > 8) continue; const me = Math.hypot(x - this.x, z - this.z); let s = me * 0.6 + Math.abs(d - (close ? 3.2 : 4.3)) * 1.2 + rnd(0, 2.2); if (this.spot && Math.hypot(x - this.spot.x, z - this.spot.z) < 1.2) s += 2.5; if (s >= bs) continue;
      const q = { x, y: 1.05, z }; if (sees(q, e)) continue; q.y = 0.55; if (sees(q, e)) continue; q.y = 1.5;
      if (sees(q, e)) { bs = s; b = { x, z, px: x, pz: z, low: true }; continue; }
      const ux = -(z - p.z) / d, uz = (x - p.x) / d; for (const k of [0.62, -0.62, 0.9, -0.9]) { const px = x + ux * k, pz = z + uz * k; if (!this.clear2(px, pz) || !sees({ x: px, y: 1.45, z: pz }, e)) continue; bs = s; b = { x, z, px, pz, low: false }; break; }
    } return b;
  }
  /** 從 a 直直跑到 b，路上沒有東西擋 */
  private open(ax: number, az: number, bx: number, bz: number, r = 0.27, skip = 0): boolean { const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 0.22); for (let i = 1; i < n; i++) { const t = i / n; if ((1 - t) * d < skip) break; const p = { x: ax + (bx - ax) * t, z: az + (bz - az) * t }, x = p.x, z = p.z; push(p, r); if (Math.hypot(p.x - x, p.z - z) > 0.03) return false; } return true; }
  /** 對決要站的地方：跟你之間有一條直直的路 */
  private station(p: THREE.Vector3, near: number): Spot | null { const L = this.spots().map(([x, z]) => { const d = Math.hypot(x - p.x, z - p.z); return { x, z, s: d < near || d > 9.8 || !sees({ x, y: 0.5, z }, { x: p.x, y: 0.5, z: p.z }) ? 1e9 : Math.hypot(x - this.x, z - this.z) * 0.6 + Math.abs(d - 6.6) * 1.1 }; }).filter((q) => q.s < 1e9).sort((a, b) => a.s - b.s); for (const q of L.slice(0, 40)) if (this.open(q.x, q.z, p.x, p.z, 0.16, 0.5)) return { x: q.x, z: q.z, px: q.x, pz: q.z, low: false }; return null; }
  // ───────── 丟東西 ─────────
  private grab(k: Kind): void { const i = this.items.filter((q) => q.k === k && q !== this.hold).sort((a, b) => (a.st === 'off' ? -1 : a.t) - (b.st === 'off' ? -1 : b.t)).reverse()[0]; const o = this.items.find((q) => q.k === k && q.st === 'off') ?? i; o.st = 'hand'; o.t = 0; o.m.visible = true; this.hold = o; }
  private release(): void { const o = this.hold; if (!o) return; this.hold = null; if (o.st === 'hand') { o.st = 'drop'; o.t = 0; o.v.set(rnd(-0.4, 0.4), 0.3, rnd(-0.4, 0.4)); o.w.set(rnd(-4, 4), rnd(-4, 4), rnd(-4, 4)); } }
  private hand(): THREE.Vector3 { this.body.updateMatrixWorld(true); return this.rig.bone('RightHandMiddle1').getWorldPosition(new V()); }
  private throwAt(o: Item, p: THREE.Vector3, off: number, lead: number): void {
    const f = this.foe, a = this.hand(); { const c = new V(this.x, a.y, this.z), v = a.clone().sub(c), l = v.length(); if (l > 0.01 && trace(c, v.normalize(), l + 0.1)) a.copy(c); }   /* 手伸進牆裡的話，從身體中間丟出去 */ const s = o.k === 'folder' ? 7.6 : 9.6, to = new V(p.x, f.eye.y - (o.k === 'folder' ? 0.20 : 0.26), p.z), T = a.distanceTo(to) / s; to.x += f.v.x * T * lead; to.z += f.v.z * T * lead; const g = o.k === 'folder' ? 0.9 : 2.6, d = to.sub(a), h = Math.hypot(d.x, d.z) || 1, w = Math.atan2(d.x, d.z) + off;
    o.v.set(Math.sin(w) * (h / T), d.y / T + 0.5 * g * T, Math.cos(w) * (h / T)); o.st = 'fly'; o.t = 0; o.m.visible = true; o.m.position.copy(a); o.m.rotation.set(0, w, 0); o.w.set(o.k === 'folder' ? 0 : -15, o.k === 'folder' ? 17 : 1.5, 0); if (this.hold === o) this.hold = null;
  }
  private burst(x: number, y: number, z: number, n: number): void { for (let i = 0; i < n; i++) { const s = this.sheets[this.si = (this.si + 1) % this.sheets.length]; s.t = 0.01; s.m.visible = true; s.m.position.set(x, y, z); s.m.rotation.set(rnd(-1, 1), rnd(0, 6), rnd(-1, 1)); s.v.set(rnd(-1.3, 1.3), rnd(0.4, 1.8), rnd(-1.3, 1.3)); s.w = rnd(2, 6); } }
  private fly(dt: number, p: THREE.Vector3): void {
    if (dt <= 0) return;
    for (const o of this.items) {
      if (o.st === 'off') continue; o.t += dt; const m = o.m;
      if (o.st === 'hand') { const h = this.hand(), q = this.rig.bone('RightHand').getWorldQuaternion(new THREE.Quaternion()); m.position.copy(h); m.quaternion.copy(q); m.position.y += o.k === 'folder' ? 0.03 : 0.01; if (o.k === 'folder') m.rotateX(1.2); continue; }
      if (o.st === 'lie') continue;
      const g = o.st === 'drop' ? 9 : o.k === 'folder' ? 0.9 : 2.6, a = m.position.clone(); o.v.y -= g * dt; const b = a.clone().addScaledVector(o.v, dt); m.rotation.x += o.w.x * dt; m.rotation.y += o.w.y * dt; m.rotation.z += o.w.z * dt;
      if (o.st === 'fly') {
        const dx = b.x - a.x, dz = b.z - a.z, L = dx * dx + dz * dz || 1e-9, k = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / L, 0, 1), r = Math.hypot(a.x + dx * k - p.x, a.z + dz * k - p.z), y = a.y + (b.y - a.y) * k;
        const land = () => { o.st = 'drop'; o.v.multiplyScalar(-0.16); o.v.y = 0.6; o.w.set(rnd(-6, 6), rnd(-6, 6), rnd(-6, 6)); if (o.k === 'folder') { this.burst(b.x, b.y, b.z, 5); this.au.play('page', { at: b, v: 1.2 }); this.au.play('paper', { at: b, v: 0.8 }); } this.au.play(o.k === 'folder' ? 'thud' : 'metal', { at: b, v: 0.8, r: o.k === 'folder' ? 1.7 : 1.5 }); };
        if (r < (o.k === 'folder' ? 0.33 : 0.27) && y < this.foe.eye.y + 0.10) { land(); const l = Math.hypot(dx, dz) || 1; this.onHit(false, { x: p.x - (dx / l) * 0.6, y: 1, z: p.z - (dz / l) * 0.6 }); continue; }
        const w = trace(a, b.clone().sub(a).normalize(), a.distanceTo(b)); if (w) { b.copy(w.point).addScaledVector(b.clone().sub(a).normalize(), -0.04); land(); m.position.copy(b); continue; } if (o.t > 4) { o.st = 'drop'; }
      } else if (b.y < 0.02) { b.y = 0.016; o.v.set(0, 0, 0); m.rotation.set(0, m.rotation.y, o.k === 'folder' ? 0 : Math.PI / 2); if (o.k === 'staple') b.y = 0.026; this.au.play(o.k === 'folder' ? 'page' : 'metal', { at: b, v: 0.5, r: 1.4 }); o.st = 'lie'; o.t = 0; }
      else { const q = { x: b.x, z: b.z }; push(q, 0.05); b.x = q.x; b.z = q.z; }
      m.position.copy(b);
    }
    for (const s of this.sheets) { if (!s.t) continue; s.t += dt; const m = s.m; s.v.multiplyScalar(Math.exp(-dt * 2.6)); s.v.y -= dt * 2.6; m.position.x += (s.v.x + Math.sin(s.t * s.w) * 0.35) * dt; m.position.z += (s.v.z + Math.cos(s.t * s.w * 0.8) * 0.35) * dt; m.position.y += Math.max(-0.75, s.v.y) * dt; m.rotation.x = Math.sin(s.t * s.w) * 0.6; m.rotation.z = Math.cos(s.t * s.w * 0.9) * 0.5; if (m.position.y < 0.012) { m.position.y = 0.008 + Math.random() * 0.006; m.rotation.set(0, m.rotation.y, 0); s.t = 0; } }
  }
  // ───────── 每一格 ─────────
  update(dt: number, p: THREE.Vector3): void {
    if (this.mode === 'off') return; this.t += dt; this.lastHit -= dt; this.dcd -= dt; this.rcd -= dt; this.scd -= dt; this.lost = Math.max(0, this.lost - dt * 1.4); const dx = p.x - this.x, dz = p.z - this.z, d = Math.hypot(dx, dz), fp = Math.atan2(dx, dz), F = this.foe; let want = 0, tgt: Pose = DRAG, k = 7;
    const e = F.eye, vis = sees({ x: this.x, y: this.free ? 1.45 : 1.25, z: this.z }, this.free ? e : { x: p.x, y: 1.1, z: p.z }), low = this.mode === 'hide' && !!this.spot?.low;
    // 被瞄準多久了
    { const vx = this.x - e.x, vy = (low ? 0.8 : 1.15) - e.y, vz = this.z - e.z, L = Math.hypot(vx, vy, vz) || 1, h = Math.hypot(vx, vz) || 1, c = Math.hypot(F.dir.x, F.dir.z) || 1, off = Math.abs(ang(Math.atan2(vx / h, vz / h) - Math.atan2(F.dir.x / c, F.dir.z / c))); this.aimT = vis && off < Math.atan2(0.36, L) + 0.015 ? this.aimT + dt : Math.max(0, this.aimT - dt * 3); }
    const go = (gx: number, gz: number, sp: number) => { if ((this.navT -= dt) < 0) { this.navT = 0.2; const e2 = Math.hypot(gx - this.x, gz - this.z), r = this.free && e2 < 1.2 && this.open(this.x, this.z, gx, gz) ? new V(gx - this.x, 0, gz - this.z).normalize() : route(this, { x: gx, z: gz }); if (r) this.goal.copy(r); } this.dir.lerp(this.goal, 1 - Math.exp(-dt * (this.free ? 11 : 5))); want = sp; };
    if (this.mode === 'prowl') { const tx = this.leg % 2 ? 2.2 : 9.4; go(tx, -4.5, this.free ? 1.3 : 1.7); if (this.free) { this.turnTo(Math.atan2(this.dir.x, this.dir.z), 4 * dt); tgt = WALK(this.ph); } else this.turnTo(Math.atan2(this.dir.x, this.dir.z) + Math.PI, 1.6 * dt); if (Math.abs(this.x - tx) < 0.5) this.leg++; }
    if (this.mode === 'turn') { tgt = this.t > 1.1 ? AIM : REST; if (this.t > 0.7) this.turnTo(fp, 2.4 * dt); if (this.t > 2.6) { this.set('roll'); this.next = 1.2; } }
    if (!this.free || this.mode === 'rise') want = this.seated(dt, p, d, fp, vis, go) || want, tgt = this.pose1 ?? tgt; else if (!['prowl', 'out', 'done', 'fall'].includes(this.mode)) { const r = this.stage === 2 ? this.brawl(dt, p, d, fp, vis, go) : this.duel(dt, p, d, fp, vis, go); if (r) { tgt = r; } want = this.want; k = this.rate; }
    this.pose1 = null;
    if (this.mode === 'fall') { /* 兩個人都站著不動，過一下他才跪下、倒地 */ const T = this.t, at = (s: number) => T >= s && T - dt < s; tgt = T < 1.05 ? HURT : T < 1.95 ? KNEEL : FLOOR; k = T < 1.05 ? 9 : 6; if (T > 1.05) this.turnTo(fp, 1.5 * dt); this.sp = Math.max(0, this.sp - dt * 13); want = this.sp; if (at(1.2)) { this.play('soft0', 1.4, 0.7, 0.2); this.play('breath3', 1.5, 0.6); } if (at(2.15)) this.play('thud', 1.4, 0.75, 0.1); if (at(2.35)) this.au.play('dend', { v: 0.85, wet: 0.3 }); if (T > 3.4) this.set('out'); }
    if (this.mode === 'out') { tgt = { ...FLOOR, head: [FLOOR.head[0] - 0.35 * clamp((2.6 - d) / 1.2, 0, 1), FLOOR.head[1], FLOOR.head[2]], torso: [FLOOR.torso[0] + Math.sin(this.t * 1.7) * 0.025, 0, 0.05] }; k = 4; if (d < 3) this.turnTo(fp, 1.2 * dt); }
    if (this.mode === 'done') { tgt = TYPE; this.cur = TYPE; }
    // 移動
    const acc = this.mode === 'charge' ? 5 : this.mode === 'dash' ? 3.6 : this.mode === 'dodge' ? 16 : this.free ? 9 : 3.5; if (this.mode !== 'fall') this.sp += (want - this.sp) * (1 - Math.exp(-dt * acc)); if (['stuck', 'out', 'done', 'rise', 'drop'].includes(this.mode)) this.sp = 0;
    const n = Math.max(1, Math.ceil((this.sp * dt) / 0.06)); for (let i = 0; i < n && this.sp > 0.02; i++) { const s = (this.sp * dt) / n, ox = this.x + this.dir.x * s, oz = this.z + this.dir.z * s; this.x = ox; this.z = oz; push(this as { x: number; z: number }, 0.27); const off = Math.hypot(this.x - ox, this.z - oz);
      const wall = this.mode === 'charge' ? trace(new V(this.x, 1.0, this.z), this.dir, 0.62) : null;   // 他往前趴著衝：頭碰到就算撞上，不會整個埋進去
      if (this.mode === 'charge' && (wall || off > s * 0.72)) { const hx = wall ? wall.point.x : this.x + this.dir.x * 0.3, hz = wall ? wall.point.z : this.z + this.dir.z * 0.3, pi = PILLARS.findIndex(([a, b]) => Math.max(Math.abs(hx - a), Math.abs(hz - b)) < 0.36), pil = pi >= 0; if (pil) this.last = pi; this.took = 0; this.stuckT = pil ? 3.6 : 1.5; this.set('stuck'); this.sp = 0; this.au.play('thud', { at: this.at, v: 1.5, r: 0.7 }); this.au.play('metal', { at: this.at, v: pil ? 1 : 0.5, r: 0.8 }); if (pil) this.dust(hx, 1.0, hz, 26); this.onBlocked(pil); break; }
      if (this.mode === 'dash' && !this.seek && off > s * 0.75) { this.play('thud', 1.5, 0.7); this.dust(this.x + this.dir.x * 0.35, 1.1, this.z + this.dir.z * 0.35, 18); this.onBlocked(true); this.wait = 1.3; this.set('hit'); this.sp = 0; break; } }
    if (this.free && this.mode !== 'done') slide(this, this.rig, dt, 0.27);
    if (this.free && this.fighting && d < 0.46 && this.mode !== 'dash') { this.x -= (dx / (d || 1)) * (0.46 - d); this.z -= (dz / (d || 1)) * (0.46 - d); push(this as { x: number; z: number }, 0.27); }
    // 腳步
    if (this.free && this.sp > 0.25 && this.mode !== 'fall') { const o = this.ph, fast = this.sp > 2.2; this.ph += this.sp * dt * (fast ? 2.35 : 3.0); if (Math.sign(Math.sin(o)) !== Math.sign(Math.sin(this.ph))) this.au.play('step' + Math.floor(rnd(0, 5)), { ref: 3.4, at: stickTo(this, 0.1), v: this.mode === 'dash' ? 1.7 : fast ? 1.2 : 0.8, r: 0.74 }), this.stage === 3 && this.fighting && this.play('dspur', this.mode === 'dash' ? 0.75 : 0.5, rnd(0.94, 1.08), 0.1); }
    this.roll(dt); this.score();
    this.tilt += ((this.mode === 'stuck' ? (this.t < 0.3 ? -0.16 : -0.05) : this.mode === 'charge' ? -0.06 : this.mode === 'brake' ? 0.10 : 0) - this.tilt) * (1 - Math.exp(-dt * 9)); const shake = this.lastHit > 0 ? Math.sin(this.lastHit * 90) * 0.05 : 0;
    this.cur = mix(this.cur, tgt, 1 - Math.exp(-dt * (this.mode === 'charge' ? 14 : k))); this.rig.apply(this.cur, this.mode === 'done' ? this.t * 2.2 : 0);
    this.body.position.set(this.x, 0, this.z); this.body.rotation.set(0, this.face + shake + (this.free ? 0 : Math.sin(this.t * 7) * 0.02 * Math.min(1, this.sp)), 0); if (!this.free) this.body.rotateX(this.tilt);
    if (this.free) { this.chair.position.set(this.cx, 0, this.cz); this.chair.rotation.set(0, this.cf, 0); } else { this.chair.position.copy(this.body.position); this.chair.rotation.copy(this.body.rotation); this.cx = this.x; this.cz = this.z; this.cf = this.face; }
    this.fly(dt, p); this.glow(dt);
  }
  /** 沒有人坐的椅子：被踢開、滑出去、撞到東西轉一圈 */
  private roll(dt: number): void {
    const s = this.free ? this.cv.length() : this.sp; if (this.free) { this.at.x = this.cx; this.at.z = this.cz; } else { this.at.x = this.x; this.at.z = this.z; }
    if (this.snd) { this.snd.gain.gain.value = Math.min(1.5, s * 0.42); this.snd.rate.value = 0.55 + s * 0.17; } if (!this.free) return; this.hitWall -= dt; if (s < 0.03) { this.cv.set(0, 0, 0); this.cw *= Math.exp(-dt * 3); this.cf += this.cw * dt; return; }
    const n = Math.ceil((s * dt) / 0.06) || 1; for (let i = 0; i < n; i++) { const q = { x: this.cx + (this.cv.x * dt) / n, z: this.cz + (this.cv.z * dt) / n }, ox = q.x, oz = q.z; push(q, 0.29); const ex = q.x - ox, ez = q.z - oz, l = Math.hypot(ex, ez); this.cx = q.x; this.cz = q.z; if (l > 0.004) { const nx = ex / l, nz = ez / l, v = this.cv.x * nx + this.cv.z * nz; if (v < 0) { this.cv.x -= 1.45 * v * nx; this.cv.z -= 1.45 * v * nz; this.cw += rnd(-4, 4); if (this.hitWall <= 0 && v < -0.5) { this.hitWall = 0.25; this.au.play('metal', { at: this.at, v: Math.min(1, -v * 0.3), r: 0.8 }); this.au.play('thud', { at: this.at, v: Math.min(1.2, -v * 0.35), r: 1.1 }); } } } }
    this.cv.multiplyScalar(Math.exp(-dt * 1.3)); this.cw *= Math.exp(-dt * 1.4); this.cf += this.cw * dt;
  }
  /** 錶面：看錶的時候會亮 */
  private glow(dt: number): void { if (!this.lit) { const w = this.rig.bone('LeftForeArm').children.find((o) => !(o as THREE.Bone).isBone && o.children.length >= 3); const m = w && ((w.children[2] as THREE.Mesh).material as THREE.MeshStandardMaterial); if (!m?.emissive) return; this.lit = m; m.emissive.setHex(0x9fdcff); const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = c.height = 64; const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(190,230,255,1)'); r.addColorStop(0.25, 'rgba(120,190,255,.35)'); r.addColorStop(1, 'rgba(80,150,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); this.halo.scale.setScalar(0.36); this.halo.position.copy(w!.children[2].position); w!.add(this.halo); } const on = this.mode === 'watch' && this.t < this.wait; this.lit.emissiveIntensity += ((on ? 2.6 + Math.sin(this.t * 40) * 0.2 : 0) - this.lit.emissiveIntensity) * (1 - Math.exp(-dt * 10)); if (this.halo) (this.halo.material as THREE.SpriteMaterial).opacity = this.lit.emissiveIntensity * 0.23; }
  // ───────── 第一段：坐在椅子上 ─────────
  private pose1: Pose | null = null; private goal2 = new V(); private reT = 0;
  private seated(dt: number, p: THREE.Vector3, d: number, fp: number, vis: boolean, go: (x: number, z: number, s: number) => void): number {
    const m = this.mode; let want = 0, sw = false;
    if (m === 'roll') {
      if (Math.hypot(this.goal2.x - this.x, this.goal2.z - this.z) < 0.6 || this.t > this.reT) { this.reT = this.t + rnd(1.2, 2); const a = rnd(0, 6.28), r = rnd(3.4, 5.5); this.goal2.set(clamp(p.x + Math.cos(a) * r, 1, 10.6), 0, clamp(p.z + Math.sin(a) * r, -8.4, -0.6)); }
      go(this.goal2.x, this.goal2.z, 2.5); want = 2.5; this.turnTo(fp, 2.6 * dt); this.next -= dt; if (this.next < (vis ? 0 : -1.6) && d > 1.8 && d < (vis ? 9 : 5)) { this.set('aim'); this.au.play('creak2', { at: this.at, v: 1.3, r: 0.7 }); if (Math.random() < 0.6) { if (Math.random() < 0.5) this.say('c2', '誰來做……誰來做……'); else this.say('c3', '再談談。'); } }
    }
    if (m === 'aim') { this.pose1 = AIM; if (this.t < 0.75) { this.turnTo(fp, 5 * dt); this.dir.set(Math.sin(this.face), 0, Math.cos(this.face)); } if (this.t > 1.05) { this.set('charge'); this.au.play('thud', { at: this.at, v: 0.7, r: 1.4 }); } }
    if (m === 'charge') {
      this.pose1 = RUSH; want = 8; this.sp = Math.max(this.sp, 3.5); const q = this.last >= 0 ? PILLARS[this.last] : null;
      if (d < 0.72) { this.onHit(true, this.at); this.set('roll'); this.reT = 0; this.next = rnd(3, 4.2); this.sp *= 0.3; }
      else if (q && this.t > 0.12 && Math.hypot(q[0] - this.x, q[1] - this.z) < 0.75 + this.sp * 0.13 && [0.2, 0.45, 0.7, 0.95, 1.2, 1.45].some((k) => Math.max(Math.abs(this.x + this.dir.x * k - q[0]), Math.abs(this.z + this.dir.z * k - q[1])) < 0.50)) { this.set('brake'); this.sp *= 0.35; this.au.play('slide', { at: this.at, v: 1.2, r: 1.5 }); this.au.play('creak2', { at: this.at, v: 1.4, r: 1.3 }); this.dust(this.x + this.dir.x * 0.3, 0.1, this.z + this.dir.z * 0.3, 12); sw = true; }
      else if (this.t > 1.7) { this.set('roll'); this.reT = 0; this.next = rnd(1.6, 2.6); }
    }
    if (m === 'brake' || sw) { this.pose1 = BRAKE; want = 0; this.sp *= Math.exp(-dt * 12); if (sw) { if (this.first(1)) { this.say('c7', '同一招，我看過了。'); this.tip('他記住那根柱子了。讓他撞另一根。'); } else if (Math.random() < 0.4) this.say('c7', '同一招，我看過了。'); } if (this.t > 0.85) { this.set('roll'); this.reT = 0; this.next = 0.7; } }
    if (m === 'stuck') { this.pose1 = this.t < 0.32 ? BOUNCE : SLUMP; if (this.t < 0.30) { const b = 1.5 * (1 - this.t / 0.30) * dt; this.x -= this.dir.x * b; this.z -= this.dir.z * b; push(this as { x: number; z: number }, 0.27); } if (this.t > this.stuckT) { this.set('roll'); this.reT = 0; this.next = rnd(1.4, 2.4); } }
    if (m === 'rise') {   // 坐著垂著頭 → 撐起來 → 把椅子踢開
      const t = this.t; this.pose1 = t < 1.2 ? SLUMP : t < 2.0 ? PUSHUP : t < 3.2 ? { ...STAND, head: [0.05, 0, Math.sin((t - 2.0) * 5.2) * 0.42] } : STANCE; if (t > 0.4) this.turnTo(fp, 1.6 * dt);
      if (t > 1.15 && this.first(2)) { this.play('creak1', 1.4, 0.6); this.play('groan2', 0.9, 0.6); }
      if (t > 1.7 && !this.free) { this.free = true; this.cx = this.x; this.cz = this.z; this.cf = this.face; this.cv.set(-Math.sin(this.face) * 4.6 + rnd(-1, 1), 0, -Math.cos(this.face) * 4.6 + rnd(-1, 1)); this.cw = rnd(5, 8) * (Math.random() < 0.5 ? -1 : 1); this.play('thud', 1.3, 0.9, 0.3); this.play('metal', 0.8, 0.7, 0.3); }
      if (t > 1.9 && this.first(4)) this.say('c8', '坐著談不攏，那就站著談。');
      if (t > 4.6) { this.stage = 2; this.hp = HP[1]; this.told &= ~6; this.dcd = 0.5; this.rcd = 5; this.spot = null; this.set('move'); }
    }
    return want;
  }
  // ───────── 第二段：站起來 ─────────
  private want = 0; private rate = 9;
  private strafe(p: THREE.Vector3, fp: number, vis: boolean): boolean {
    if (this.dcd > 0 || !vis || this.aimT < (this.hp < HP[1] * 0.5 ? 0.20 : 0.30)) return false; const sx = Math.cos(fp), sz = -Math.sin(fp), ok = (q: number) => this.clear2(this.x + sx * q * 0.65, this.z + sz * q * 0.65) && this.clear2(this.x + sx * q * 1.2, this.z + sz * q * 1.2), a = Math.random() < 0.5 ? 1 : -1, q = ok(a) ? a : ok(-a) ? -a : 0; if (!q) return false; void p;
    this.q = q; this.dir.set(sx * q, 0, sz * q); this.sp = 4.4; this.release(); this.set('dodge'); this.dcd = rnd(1.9, 2.7); this.seenShot = this.foe.shots; this.play('shoe' + Math.floor(rnd(0, 5)), 1.5, 1.3, 0.1); this.play('cloth', 1.1, 0.9); return true;
  }
  private wind(): void { this.set('wind'); const s = Math.random() < (this.hp < HP[1] * 0.6 ? 0.5 : 0.3); this.grab(s ? 'staple' : 'folder'); this.play('breath1', 1.1, 0.7, 1.5); const f = this.first(s ? 16 : 8); if (f || Math.random() < 0.35) { if (s) this.say('c11', '釘好再交。'); else if (f || Math.random() < 0.5) this.say('c9', '這份，重做。'); else this.say('c10', '還有這份。'); } }
  private brawl(dt: number, p: THREE.Vector3, d: number, fp: number, vis: boolean, go: (x: number, z: number, s: number) => void): Pose | null {
    const F = this.foe, m = this.mode, m0 = this.mode; let r: Pose | null = STANCE; this.want = 0; this.rate = 9; const weak = this.hp < HP[1] * 0.5;
    // 你在裝釘子：衝過來
    if (['move', 'hide', 'peek'].includes(m) && F.load && this.rcd <= 0 && vis && d < 7.5 && d > 1.2) { this.rcd = 8; this.set('rush'); this.say('c12', '你分心了。'); return COCK; }
    if (['move', 'hide', 'peek'].includes(m) && vis && d < 1.25 && this.scd <= 0) { this.scd = 2.6; this.set('shove'); this.play('groan5', 1.1, 0.7); return COCK; }
    if (['move', 'peek'].includes(m) || (m === 'hide' && !this.spot?.low)) if (this.strafe(p, fp, vis)) return LEAN(this.q);
    if (m === 'move') {
      if (!this.spot) { this.spot = this.cover(p, this.peeks > 1) ?? { x: clamp(p.x + rnd(-4, 4), 1, 10.4), z: clamp(p.z + rnd(-4, 4), -8.6, -0.5), px: 0, pz: 0, low: false }; if (!this.spot.px) { this.spot.px = this.spot.x; this.spot.pz = this.spot.z; } this.navT = 0; }
      const s = this.spot, e = Math.hypot(s.x - this.x, s.z - this.z); go(s.x, s.z, vis ? 3.4 : 2.7); this.want = vis ? 3.4 : 2.7; const fw = Math.atan2(this.dir.x, this.dir.z); this.turnTo(fw, 9 * dt); r = this.sp > 2.2 ? RUN(this.ph) : WALK(this.ph); this.rate = 12;
      if (e < 0.22) { this.wait = weak ? rnd(0.5, 1.0) : rnd(0.9, 1.7); this.set('hide'); } else if (this.t > 5.5) { if (vis) this.wind(); else { this.spot = null; this.peeks++; this.t = 0; } } else if (vis && this.t > 1.5 && d < 6 && Math.random() < dt * 0.5) this.wind();
    }
    if (m === 'hide') {
      const s = this.spot!, out = sees({ x: this.x, y: s.low ? 1.05 : 1.45, z: this.z }, F.eye); r = s.low ? CROUCH : { ...STANCE, torso: [0.05, -0.1, 0], handL: [0.20, 1.12, 0.24], handR: [-0.20, 1.10, 0.22] }; this.turnTo(fp, 6 * dt);
      if (out && this.t > 0.25) { this.spot = null; if (d < 7 && Math.random() < 0.5) this.wind(); else this.set('move'); } else if (this.t > this.wait) this.set('peek');
    }
    if (m === 'peek') {
      const s = this.spot!; this.turnTo(fp, 7 * dt); r = STANCE;
      if (s.low) { if (this.t > 0.30) { if (vis) this.wind(); else if (this.t > 0.8) { this.peeks++; this.spot = null; this.set('move'); } } }
      else { const e = Math.hypot(s.px - this.x, s.pz - this.z); if (e > 0.08) { this.dir.set((s.px - this.x) / e, 0, (s.pz - this.z) / e); this.want = 2.0; r = { ...WALK(this.ph), handL: STANCE.handL, handR: STANCE.handR }; } if (vis && this.t > 0.15) this.wind(); else if (this.t > 1.2) { this.peeks++; this.spot = null; this.set('move'); } }
    }
    if (m === 'wind') { const T = this.hold?.k === 'staple' ? 0.78 : 0.66; r = WIND; this.rate = 11; if (this.t < T - 0.12) this.turnTo(fp, 7 * dt); if (this.t > T) { this.set('toss'); this.combo = this.hold?.k === 'folder' && weak ? 3 : 1; } }
    if (m === 'toss') {
      r = TOSS; this.rate = 20; if (this.t > 0.07 && this.hold) { const o = this.hold, a = o.k === 'folder'; this.play('swing', 1.2, a ? 1.1 : 1.4, 1.4); this.throwAt(o, p, 0, a ? 0.25 : 0.55); if (this.combo === 3) for (const w of [-0.20, 0.20]) { this.grab('folder'); this.throwAt(this.hold!, p, w, 0.25); } this.peeks = 0; }
      if (this.t > 0.62) { this.spot = null; if (this.hp < HP[1] * 0.75 && vis && this.scd <= 0 && Math.random() < 0.3) { this.scd = 3; this.wind(); } else this.set('move'); }
    }
    if (m === 'dodge') { r = LEAN(this.q); this.rate = 18; this.want = this.t < 0.30 ? 4.4 : 0; this.turnTo(fp, 6 * dt); if (this.t > 0.62) { if (F.shots > this.seenShot && (this.first(32) || Math.random() < 0.35)) this.say('c13', '太慢。'); this.seenShot = F.shots; if (vis && Math.random() < 0.55) this.wind(); else { this.spot = null; this.set('move'); } } }
    if (m === 'rush') { r = this.t < 0.28 ? COCK : { ...RUN(this.ph, 0.42), handL: [0.22, 1.24, 0.42], handR: [-0.22, 1.22, 0.42] }; this.rate = 12; if (this.t < 0.28) this.turnTo(fp, 8 * dt); else { if (vis) this.dir.lerp(new V(Math.sin(fp), 0, Math.cos(fp)), 1 - Math.exp(-dt * 7)); else go(p.x, p.z, 4.6); this.turnTo(Math.atan2(this.dir.x, this.dir.z), 9 * dt); this.want = 4.6; } if (d < 1.05) { this.scd = 2.6; this.set('shove'); this.t = 0.16; } else if (this.t > 2.1) { this.spot = null; this.set('move'); } }
    if (m === 'shove') { r = this.t < 0.30 ? COCK : SHOVE; this.rate = this.t < 0.30 ? 14 : 22; this.turnTo(fp, 8 * dt); this.want = this.t > 0.26 && this.t < 0.42 ? 2.4 : 0; this.dir.set(Math.sin(this.face), 0, Math.cos(this.face)); if (this.t >= 0.32 && this.t - dt < 0.32 && d < 1.25 && vis) this.onHit(true, { x: this.x, y: 1, z: this.z }); if (this.t > 0.9) { this.spot = null; this.set('move'); } }
    if (m === 'hit') { r = HURT; this.rate = 14; if (this.t > 0.55) { this.spot = null; this.set('move'); this.dcd = Math.min(this.dcd, 0.3); } }
    if (m === 'drop') return this.fold(fp, dt);
    return this.mode !== m0 && this.mode === 'off' ? null : r;
  }
  /** 第二段打完：單膝跪下，喘幾口，再站起來 */
  private fold(fp: number, dt: number): Pose { this.want = 0; this.rate = 6; const t = this.t; if (t > 1.8) this.turnTo(fp, 2 * dt); if (t > 0.35 && this.first(64)) { this.play('soft0', 1.3, 0.7, 0.2); this.play('breath3', 1.5, 0.6); } if (t > 3.4) { this.told &= ~64; this.stage = 3; this.hp = HP[2]; this.spot = null; this.laneT = this.noLane = 0; this.set('post'); } return t < 0.4 ? HURT : t < 2.4 ? { ...KNEEL, torso: [0.62 + Math.sin(t * 5) * 0.05, 0, 0.06] } : STAND; }
  // ───────── 第三段：對決 ─────────
  /** 開始看錶倒數。一開始就一定數完，數完才會衝、才打得到；第一次要長到把話講完 */
  private count(): void { this.set('watch'); const a = this.fails === 0 && this.first(512); this.wait = a ? rnd(3.3, 4.2) : rnd(2.1, 3.7); this.tickT = 0; this.noLane = 0; this.seenShot = this.foe.shots; if (a) this.say('c14', '六點……一直都是六點。'); }
  private duel(dt: number, p: THREE.Vector3, d: number, fp: number, vis: boolean, go: (x: number, z: number, s: number) => void): Pose | null {
    const F = this.foe, m = this.mode; let r: Pose | null = STAND; this.want = 0; this.rate = 8;
    if ((this.laneT -= dt) < 0) { this.laneT = 0.15; this.lane = this.open(this.x, this.z, p.x, p.z, 0.16, 0.5) ? 1 : 0; }
    if (m === 'post') {   // 走到對面去，站在一條直路的另一頭
      this.stare += dt; if (!(this.lane && this.fails === 0 && this.stare < 5.5)) this.noLane += dt; if (!this.spot || (this.t > 0.7 && !this.open(this.spot.x, this.spot.z, p.x, p.z, 0.16, 0.5))) { this.t = 0; const s: Spot | null = this.home ? { x: HOME.x, z: HOME.z, px: HOME.x, pz: HOME.z, low: false } : this.station(p, this.noLane > 6 ? 3.0 : 5.0); const f = p.x > 5.5 ? 1.3 : 10.2; this.spot = s ?? { x: f, z: -4.5, px: f, pz: -4.5, low: false }; this.navT = 0; }
      const s = this.spot, e = Math.hypot(s.x - this.x, s.z - this.z); if (e > 0.25) { go(s.x, s.z, 2.9); this.want = 2.9; this.turnTo(Math.atan2(this.dir.x, this.dir.z), 7 * dt); r = this.sp > 2.2 ? RUN(this.ph, 0.22) : WALK(this.ph); this.rate = 11; } else { this.turnTo(fp, 5 * dt); if (!this.lane && this.noLane > 5 && this.first(128)) this.tip('他在走道上等你。走過去，面對他。'); }
      if (this.lane && vis && (e <= 0.25 || (d > 6 && this.t > 0.5)) && d > 3.0 && Math.abs(ang(fp - this.face)) < 0.5 && (this.fails > 0 || this.stare > 5.4)) this.count();
      if (m === this.mode && this.noLane > 9) this.count();   // 你一直躲著：他就站在原地倒數，數完過來找你
    }
    if (m === 'watch') {   // 看錶。滴答聲停了，就衝過來
      const T = this.wait; this.turnTo(fp, 4 * dt); r = this.t < T - 0.35 ? WATCH : SET; this.rate = this.t < T - 0.35 ? 7 : 13; if (this.t < T && (this.tickT -= dt) <= 0) { this.tickT = clamp(0.62 - this.t * 0.11, 0.24, 0.62); this.au.play('tick', { at: stickTo(this, 1.2), v: 2.4, r: 1.25 }); }
      if (F.shots > this.seenShot) { this.seenShot = F.shots; if (this.aimT > 0.02 && this.t < T) { const sx = Math.cos(fp), sz = -Math.sin(fp), q = this.clear2(this.x + sx * 0.5, this.z + sz * 0.5) ? 1 : -1; this.rig.push.set(sx * q * 3.2, 0, sz * q * 3.2); this.q = q; this.lost = 1; this.play('shoe1', 1.4, 1.3, 0.1); if (this.first(256)) { this.say('c13', '太慢。'); this.tip('他還沒動。等滴答聲停，他衝過來再開槍。'); } } }
      if (this.lost > 0.55 && this.t < T - 0.35) { r = LEAN(this.q); this.rate = 18; }
      if (this.t > T + 0.30) { this.weave = rnd(0, 6.28); this.dir.set(Math.sin(fp), 0, Math.cos(fp)); this.set('dash'); this.play('thud', 1.4, 0.9, 0.2); this.play('groan1', 1.5, 0.72, 1.5); }
    }
    if (m === 'dash') {
      const seek = !this.lane && d > 1.2, v = seek ? 4.4 : 6.6 * 0.93 ** Math.min(3, this.fails), a = fp; this.seek = seek; if (!seek) { const w = d > 2.4 ? Math.sin(this.weave + this.t * 7.5) * 0.34 : 0, h = Math.atan2(this.dir.x, this.dir.z), c = h + clamp(ang(a + w - h), -3.2 * dt, 3.2 * dt); this.dir.set(Math.sin(c), 0, Math.cos(c)); } else go(p.x, p.z, v);
      this.want = v; this.turnTo(Math.atan2(this.dir.x, this.dir.z), 9 * dt); r = { ...RUN(this.ph, 0.44), handL: d < 2.2 ? [0.18, 1.22, 0.50] : [0.24, 1.06 - Math.sin(this.ph) * 0.10, 0.16 - Math.sin(this.ph) * 0.26] }; this.rate = 14;
      if (d < 0.76) { this.onHit(true, { x: this.x, y: 1, z: this.z }); this.fails++; this.set('miss'); } else if (this.t > (seek ? 10 : 11)) { this.spot = null; this.set('post'); }
    }
    if (m === 'miss') { r = this.t < 0.5 ? SHOVE : STAND; this.want = this.t < 0.28 ? 3 : 0; if (this.t > 0.7) this.turnTo(fp, 5 * dt); if (this.t > 1.1 && this.t - dt <= 1.1) this.say('c15', '再談一次。'); if (this.t > 1.9) { this.spot = null; this.noLane = 0; this.set('post'); } }
    if (m === 'hit') { r = HURT; this.rate = 12; if (this.t > this.wait) { this.wait = 1; this.spot = null; this.set('post'); } }
    if (m === 'drop') return this.fold(fp, dt);
    return r;
  }
}
