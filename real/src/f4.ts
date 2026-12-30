import { stick as stickTo } from './audio';
// 4F 人資部：人資長打不死；手機會出賣你的位置，要把它留在別的房間引開他
import { cardMesh } from './cards';
import { aim, slide } from './shot';
import * as THREE from 'three';
import { Lead } from './lead';
import { Rig, P, mix, type Pose } from './rig';
import { push, sees, route, doors9, ammo, type Level, riding } from './level';
import { doc, show, FORM, CARD4, HRFORM, IDLAST, SPLIT } from './docs';
import { FALL, FALLB, ang, type Floor, type Host } from './f9';
import type { Extra } from './save';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Third } from './third';
import data from './level4.json';

const V = THREE.Vector3, rnd = (a: number, b: number) => a + Math.random() * (b - a), clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
type Gen = Generator<number>;
const A = '阿昱', Y = '小穎', H = '人資長';
const sph = new THREE.Sphere(), tmp = new V();
const HOME = { x: 9.95, z: -16.25 };
/** 上半身幾乎不動，只有腳在走：越快越怪 */
const stroll = (ph: number, w: number, head: number, fast = 0): Pose => { const s = Math.sin(ph) * w, c = Math.cos(ph); return P({ hip: [0, -0.015 * w - fast * 0.03, 0], pelvis: [0, s * 0.08, 0], torso: [fast * 0.14, head * 0.22, 0], head: [0.02 - fast * 0.12, head * 0.72, 0.05], thigh: [s * (0.42 + fast * 0.35), -s * (0.42 + fast * 0.35)], knee: [0.05 + Math.max(0, c) * (0.5 + fast * 0.5) * w, 0.05 + Math.max(0, -c) * (0.5 + fast * 0.5) * w], handL: [0.25, 0.86, 0.04 - s * 0.09], handR: [-0.25, 0.86, 0.04 + s * 0.09], curl: 0.35 }); };
/** 中了五發：整個人僵住 */
const STIFF = P({ hip: [0, -0.05, -0.05], pelvis: [-0.10, 0.1, 0], torso: [-0.16, 0.22, 0.10], head: [-0.30, 0.30, 0.34], thigh: [0.28, -0.12], knee: [0.30, 0.22], handL: [0.40, 1.06, 0.20], handR: [-0.36, 0.96, -0.10], curl: 0.05 });
const HOLD = P({ torso: [0.06, 0, 0], head: [0.42, 0.05, 0.03], handL: [0.24, 0.86, 0.05], handR: [-0.10, 1.18, 0.34], curl: 0.6 });
const GIVE = P({ torso: [0.10, 0.12, 0], head: [-0.02, 0, 0.10], handL: [0.24, 0.86, 0.05], handR: [-0.05, 1.06, 0.72], curl: 0.55 });
type HM = 'off' | 'home' | 'go' | 'look' | 'back' | 'phone' | 'chase' | 'smile' | 'patrol' | 'peek' | 'down' | 'dash' | 'give' | 'search';

/** 接待員：聽到腳步聲會尖叫，把人資長引過來。蹲著走就沒事 */
class Guide {
  sus = 0; cool = 0; scream = 0; dead = false; look = 0; t = Math.random() * 9; private cur = P({}) as Pose;
  constructor(readonly rig: Rig, readonly x: number, readonly z: number, readonly face: number) { rig.root.position.set(x, 0, z); rig.root.rotation.y = face; }
  reset(): void { this.rig.clean(); this.sus = this.cool = this.scream = this.look = 0; this.dead = false; this.cur = this.pose(); }
  private pose(): Pose { return P({ torso: [0.02 + Math.sin(this.t * 1.1) * 0.008, 0, 0], head: [0.03, 0, 0.02], handL: [0.045, 0.97, 0.19], handR: [-0.055, 0.98, 0.20], curl: 0.5, thigh: [0.02, 0.02], open: [0.01, 0.01] }); }
  update(dt: number, h: Host, on: boolean, loud: (g: Guide) => void): void {
    this.t += dt; this.cool -= dt; const p = h.player.p, a = clamp(ang(Math.atan2(p.x - this.x, p.z - this.z) - this.face), -1.45, 1.45), d = Math.hypot(p.x - this.x, p.z - this.z), sp = Math.hypot(h.player.v.x, h.player.v.z); let q: Pose;
    if (this.dead) q = this.rig.back ? FALLB : FALL; else {
      if (this.scream <= 0) { const run = sp > 2.4, k = h.gone || h.player.crouch ? (d < 0.62 && sp > 0.3 ? 0.7 : 0) : sp > 0.4 ? (run ? (d < 6 ? 1.5 : 0) : d < 3.3 ? 0.62 : 0) : 0; this.sus = clamp(this.sus + (k > 0 && sees({ x: this.x, y: 1.5, z: this.z }, { x: p.x, y: 1.3, z: p.z }) ? k : -0.3) * dt, 0, 1); if (this.sus >= 1 && this.cool < 0) { this.scream = 2.4; this.cool = 9; this.sus = 0; loud(this); } } else this.scream -= dt;
      this.look = lerp(this.look, this.sus > 0.25 || this.scream > 0 ? 1 : 0, 1 - Math.exp(-dt * 3)); q = this.pose(); q.head[1] = a * 0.85 * this.look; q.torso[1] = a * 0.15 * this.look; if (this.scream > 0) { const s = Math.sin(this.t * 38) * 0.015; q = P({ ...q, torso: [-0.12, a * 0.2, 0], head: [-0.32 + s, a * 0.8, s], handL: [0.13, 1.46 + s, 0.17], handR: [-0.13, 1.46 - s, 0.17], curl: 0.1 }); }
    }
    this.cur = mix(this.cur, q, 1 - Math.exp(-dt * (this.scream > 0 ? 14 : 5))); this.rig.root.visible = on; if (on) this.rig.apply(this.cur);
  }
}
const SPOTS = [{ x: 5.02, y: 0.745, z: -6.78, n: '面談室 1' }, { x: 8.62, y: 0.745, z: -6.78, n: '面談室 2' }, { x: 8.6, y: 0.755, z: -9.3, n: '茶水間' }, { x: 6.1, y: 0.745, z: -1.28, n: '辦公區' }, { x: 5.4, y: 0.745, z: -20.55, n: '訓練教室' }, { x: 13.5, y: 0.445, z: -21.2, n: '休息室' }, { x: 18.8, y: 0.757, z: -9.35, n: '會議室' }, { x: 19.0, y: 0.405, z: -15.2, n: '面試等候區' }];
/** 巡邏會經過的地方 */
const BEAT = [[2.4, -9], [6.2, -4.5], [14.9, -9.6], [18.6, -12.1], [18.0, -15.9], [13.0, -18.1], [5.4, -18.1], [2.4, -14.6], [9.2, -20.2], [12.6, -20.2], [17.8, -10.6], [5.0, -10.4]];
const LAMP = [[18, -4.5], [13.4, -4.6], [8.8, -4.5], [4.4, -4.5], [2.4, -8.6], [4.6, -12.1], [8.5, -12.3], [12.6, -12.1], [15.1, -9.4], [5.2, -6.9], [8.8, -6.9], [6.2, -9.8], [11, -9.8], [4, -1.9], [8, -1.9], [6.6, -15.2], [9.4, -15.2], [12.4, -15.2], [2.4, -15.4], [15.1, -14.6], [4.6, -18.1], [8.6, -18.1], [12.6, -18.1], [4.6, -21.1], [9.3, -21.1], [13.6, -21], [18.6, -12.1], [18.8, -9.3], [18.8, -15.4]];
interface Locker { x: number; z: number; nx: number; nz: number; door: THREE.Group; k: number; open: number }

export class Floor4 implements Floor {
  readonly root = new THREE.Group(); live = false; burn = 0; fear = 0; readonly hold = null; readonly busy = false; readonly pl = [[18, 2.3, -4.5, 0.7, 7], [13.4, 2.3, -4.6, 0.8, 7], [5, 2.3, -4.5, 0.8, 8], [8.5, 2.3, -12.6, 0.9, 9], [15, 2.3, -9.6, 0.7, 8]];
  private hr: Rig; private B = { mode: 'off' as HM, x: 0, z: 0, face: 0, t: 0, ph: 0, v: 0, hp: 8, look: 0, spot: 0, lost: 0, nav: 0, dir: new V(), to: new V(), cur: P({}) as Pose, said: 0 }; private guides: Guide[]; private lockers: Locker[] = []; private inn: Locker | null = null; private saw = 0; private beat: number[][] = []; private wait_ = 16; private hits = 0; private flinch = 0; private told = false; private pk = 0; private badge: THREE.Group; private ph: THREE.Group; private at = -1; private ringT = 0; private ringer: { stop(t?: number): void } | null = null; private carryT = 0; private rang = 0; private card = false; private poke!: THREE.Mesh; private busy_ = false; private boxes: { m: THREE.Group; n: number; big: boolean; on: boolean }[] = []; private fru = new THREE.Frustum(); private pm = new THREE.Matrix4(); private pm2 = new THREE.Matrix4(); private T = 0; private inHand = false; private n = 0; private seenForm = false; private slip = false;
  /** 往二樓的路上停一下三樓 */ readonly third: Third;
  constructor(private h: Host, private lv: Level, src: Record<string, THREE.Object3D>) {
    const { scene, au } = h; scene.add(this.root); this.third = new Third(h, src); this.root.add(lv.root); lv.root.traverse((o) => { o.renderOrder = o.parent?.name === 'shell' || o.name === 'shell' ? 2 : 1; });
    const add = (s: THREE.Object3D) => { const r = new Rig(s); this.root.add(r.root); return r; }; this.hr = add(src.hr); this.hr.root.scale.setScalar(1.05); this.hr.root.visible = false;
    this.guides = ([[7.0, -5.12, 0], [3.02, -8.4, -Math.PI / 2], [11.1, -11.52, Math.PI], [15.72, -15.2, -Math.PI / 2], [10.6, -18.72, 0]] as const).map(([x, z, f]) => new Guide(add(src.guide), x, z, f));
    this.badge = new THREE.Group(); for (let i = 0; i < 9; i++) { const c = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.078, 0.002), new THREE.MeshStandardMaterial({ color: i % 3 ? 0xe4e3dc : 0xc8d4da, roughness: 0.35 })); c.position.set(-0.10 + (i % 5) * 0.045, -0.02 - Math.floor(i / 5) * 0.05 - (i % 2) * 0.02, i * 0.0025); c.rotation.z = rnd(-0.4, 0.4); this.badge.add(c); } this.badge.visible = false; this.root.add(this.badge);
    { this.ph = new THREE.Group(); const b = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.009, 0.152), new THREE.MeshStandardMaterial({ color: 0x0b0c0f, metalness: 0.5, roughness: 0.3 })), c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = 128; c.height = 268; g.fillStyle = '#1a242b'; g.fillRect(0, 0, 128, 268); g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '600 30px "Microsoft JhengHei","Noto Sans TC",sans-serif'; g.fillText('阿昱', 64, 118); g.font = '14px "Microsoft JhengHei","Noto Sans TC",sans-serif'; g.fillText('來電中', 64, 144); g.fillStyle = '#2fae52'; g.beginPath(); g.arc(92, 224, 15, 0, 7); g.fill(); g.fillStyle = '#d5392f'; g.beginPath(); g.arc(36, 224, 15, 0, 7); g.fill(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Mesh(new THREE.PlaneGeometry(0.068, 0.142).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, color: 0x333333 })); s.position.y = 0.0052; s.name = 'scr'; this.ph.add(b, s); this.ph.visible = false; this.root.add(this.ph); }
    for (const [x, z, n, big] of [[10.3, -2.75, 6, 0], [13.5, -9.6, 6, 0], [2.0, -2.9, 2, 1], [4.55, -14.0, 6, 0], [21.3, -12.4, 6, 0], [12.6, -22.1, 2, 1]]) { const b = new THREE.Group(), m1 = new THREE.MeshStandardMaterial({ color: big ? 0x2f3b2c : 0xb5481c, roughness: 0.8 }), m2 = new THREE.MeshStandardMaterial({ color: big ? 0xc7a12c : 0xd8d2c0, roughness: 0.9 }); b.add(new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.07, 0.1), m1), new THREE.Mesh(new THREE.BoxGeometry(0.152, 0.028, 0.102), m2)); b.position.set(x, 0.035, z); b.rotation.y = x * 3; b.traverse((o) => { o.castShadow = o.receiveShadow = true; }); this.root.add(b); const q = { m: b, n, big: !!big, on: true }; this.boxes.push(q); h.use({ id: 'box4', at: b.position, r: 1.9, label: () => (this.live && q.on ? (big ? `拿火藥（${n} 發）` : `拿釘子（${n} 發）`) : null), go: () => { q.on = false; if (big) h.heavy = (h.heavy ?? 0) + n; else h.nails += n; au.play('latch', { v: 0.7, r: 1.2 }); } }); }
    { // 置物櫃的門：上半截是百葉，躲在裡面看得到外面
      const L: THREE.BufferGeometry[] = [], bx = (w: number, hh: number, d: number, x: number, y: number, z: number, rx = 0) => { const g = new THREE.BoxGeometry(w, hh, d); g.rotateX(rx); g.translate(x, y, z); L.push(g); }; bx(0.565, 1.10, 0.018, 0.2825, 0.67, 0); bx(0.565, 0.07, 0.018, 0.2825, 1.885, 0); for (const x of [0.035, 0.53]) bx(0.07, 0.65, 0.018, x, 1.54, 0); for (let i = 0; i < 9; i++) bx(0.43, 0.040, 0.005, 0.2825, 1.262 + i * 0.070, 0, -0.75); bx(0.022, 0.12, 0.022, 0.50, 1.02, 0.018); const g = mergeGeometries(L), m = new THREE.MeshStandardMaterial({ color: 0xb9b19c, roughness: 0.5, metalness: 0.15 });
      for (const [x, y, n] of (data as unknown as { hide: [number, number, string][] }).hide) { const nx = n === '+x' ? 1 : n === '-x' ? -1 : 0, nz = n === '+y' ? -1 : n === '-y' ? 1 : 0, d = new THREE.Group(), o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; d.add(o); const tx = nz, tz = -nx; d.position.set(x + nx * 0.262 - tx * 0.2825, 0.03, -y + nz * 0.262 - tz * 0.2825); d.rotation.y = Math.atan2(nx, nz); this.root.add(d); const k: Locker = { x, z: -y, nx, nz, door: d, k: 0, open: 0 }; this.lockers.push(k); h.use({ id: 'locker', at: new V(x + nx * 0.28, 1.35, -y + nz * 0.28), r: 1.55, label: () => (this.live && h.phase >= 301 && h.phase < 305 ? '躲進櫃子' : null), go: () => this.enter(k) }); }
    }
    SPOTS.forEach((s, i) => h.use({ id: 'put' + i, at: new V(s.x, s.y + 0.05, s.z), r: 1.9, label: () => (!this.live || h.phase < 302 || h.phase > 303 || this.T < this.putT ? null : this.at < 0 ? '放下手機' : this.at === i && this.B.mode !== 'phone' ? '拿起手機' : null), go: () => { this.putT = this.T + 1.6; if (this.at < 0) this.drop(i); else { this.at = -1; this.ph.visible = false; this.ringer?.stop(); this.ringer = null; h.phase = 302; h.goal('把手機留在別的房間', false); this.carryT = rnd(16, 24); } } }));
    h.use({ id: 'stamp', at: new V(9.15, 0.82, -15.5), r: 1.9, label: () => (this.live && h.phase === 303 && !this.busy_ ? '蓋章' : null), go: () => h.run(() => this.stamped()) });
    h.use({ id: 'wall', at: new V(11.5, 0.98, -17.0), r: 2.3, label: () => (this.live && h.phase >= 302 && h.phase < 305 ? '看最後一張' : null), go: () => { au.play('paper', { v: 0.5 }); show(IDLAST); } });
    this.poke = cardMesh(0.13, 0.24); this.poke.position.set(12.87, 1.045, -16.395); this.poke.rotation.set(0.10, 0, -0.14); this.root.add(this.poke);
    h.use({ id: 'cab', at: new V(12.84, 0.95, -16.40), r: 2.0, label: () => (this.live && h.phase >= 302 && h.phase < 305 && !this.card ? '打開檔案櫃' : null), go: () => { this.card = true; this.poke.visible = false; h.cards++; au.play('drawer', { v: 0.7, r: 1.2 }); show(HRFORM, '', () => { au.play('page', { v: 0.6 }); show(CARD4(h.cards)); }); if (!this.seenForm) { this.seenForm = true; h.line('y21', Y, '八年前，第一張離職單……是他自己的。'); } } });
    h.use({ id: 'lift4', at: new V(19.9, 1.15, -4.5), r: 1.6, label: () => (this.live && h.phase < 304 ? '按電梯' : null), go: () => { au.play('wrong', { v: 0.35 }); h.say('電梯', '離職手續未完成。缺少「人資審核」印章。', 3); } });
    this.root.visible = false;
  }
  // ───────── 劇本 ─────────
  *arrive(): Gen { const { h } = this; h.phase = 301; yield 0.5; yield h.line('k8', '電梯', '四樓，人資部。祝您有美好的一天。', 0.2); h.au.play('ding', { v: 0.7 }); h.au.play('slide', { v: 1, r: 0.7 }); h.doorGoal = 1; yield 1.0; h.gateShut(false); h.line('y23', Y, '好亮……好安靜。'); h.goal('找到人資長室，蓋章'); h.auto(); yield* this.first(); }
  /** 第一次：手機一響，他就往這裡走 */
  private *first(): Gen {
    const { h } = this, B = this.B; while (h.player.p.x > 14.8) yield 0.1; yield 0.2; h.ring(); let w = 0; while (!h.answered && w < 8) { w += 0.1; yield 0.1; } if (!h.answered) h.force(); h.goal('躲起來，別讓他看到'); yield 1.8; this.lure(h.player.p); yield h.line('a27', A, '小穎。你在哪裡？', 0.4); h.hang(); yield h.line('y19', Y, '它在告訴他，我在哪裡。', 0.4);
    w = 0; while ((B.mode !== 'home' && w < 70) || w < 6) { w += 0.2; yield 0.2; } yield h.line('y20', Y, '把手機留在別的房間，他就會過去。', 0.3); h.phase = 302; this.carryT = rnd(18, 26); h.goal('把手機留在別的房間'); h.auto();
  }
  /** 剛放下（拿起）手機：等一下才能再按；那句話隔一陣子才會再講 */
  private putT = 0; private mewT = 0;
  private drop(i: number): void { const { h } = this, s = SPOTS[i]; this.at = i; this.ph.position.set(s.x, s.y + 0.006, s.z); this.ph.rotation.set(0, rnd(-0.6, 0.6), 0); this.ph.visible = true; this.ringT = 6; h.au.play('latch', { v: 0.4, r: 1.6 }); if (this.T > this.mewT) { this.mewT = this.T + 25; h.speak('a28', A, '不要……把我丟在這裡。', { at: { x: s.x, y: s.y, z: s.z }, v: 1.2, delay: 1.0 }); } h.phase = 303; h.goal('趁他離開，去人資長室蓋章'); h.auto(); }
  private *stamped(): Gen {
    const { h } = this; this.busy_ = true; h.goal(''); if (!this.slip) { let rd = false; h.au.play('page', { v: 0.7 }); show(SPLIT, 'split', () => { rd = true; }); while (!rd) yield 0.1; this.slip = true; h.line('y47', Y, '把一個人……撕成兩半？', 0.2); yield 1.3; } h.au.play('paper', { v: 0.6 }); yield 0.5; h.au.play('thud', { v: 1.2, r: 1.5 }); h.au.play('plank', { v: 0.7, r: 1.4 }); h.shake = 0.12; yield 0.9; let shut = false; show(FORM(4), '', () => { shut = true; }); while (!shut) yield 0.1; this.busy_ = false; h.phase = 304; this.ringer?.stop(); this.ringer = null; h.auto(); yield* this.hunt();
  }
  /** 蓋完章，他追上來 */
  private *hunt(): Gen { const { h } = this, B = this.B; this.ph.visible = false; this.inHand = true; yield 0.4; const p = h.player.p; if (Math.hypot(B.x - p.x, B.z - p.z) < 5 || Math.hypot(B.x - p.x, B.z - p.z) > 11 || B.mode === 'home' || B.mode === 'off') { B.x = 2.4; B.z = -12.1; } B.hp = 8; this.to('chase'); this.hr.root.visible = true; h.goal('回電梯，快跑'); h.au.play('rumble', { v: 0.5, r: 0.8 }); h.line('h1', H, '小穎。我們再談談。'); yield 2.5; }
  private *jam(): Gen {
    const { h } = this, B = this.B; h.phase = 305; h.goal(''); h.gateShut(true); B.x = Math.min(B.x, 11.6); if (B.x < 9) { B.x = 11.4; B.z = -4.5; } this.to('home'); this.hr.root.visible = false; yield 0.35; h.doorGoal = 0.46; h.au.play('slide', { v: 1, r: 0.8 }); yield 0.95; h.au.play('thud', { v: 1, r: 0.9 }); h.au.play('wrong', { v: 0.4 }); h.line('y22', Y, '門卡住了！'); for (const g of [0.62, 0.42, 0.60, 0.44]) { h.doorGoal = g; h.au.play('metal', { v: 0.5, r: 0.8 }); yield 0.32; } yield h.line('k9', '電梯', '電梯門，請勿阻擋。', 0.1);
    B.x = 11.4; B.z = -4.5; B.face = Math.PI / 2; this.to('dash'); this.hr.root.visible = true; h.au.play('rumble', { v: 0.6, r: 0.9 }); let w = 0; while (B.x < 19.12 && w++ < 160) { h.doorGoal = 0.42 + (Math.floor(w / 9) % 2) * 0.16; if (w % 9 === 0) h.au.play('metal', { v: 0.45, r: 0.85 }); yield 0.03; } h.doorGoal = 0.42; this.to('give'); h.au.play('thud', { v: 1.1, r: 0.8 }); yield 1.3; this.ph.visible = true; yield h.line('h2', H, '你的手機忘了。', 0.9); this.inHand = false; this.ph.position.set(20.45, 0.012, -3.2); this.ph.rotation.set(0, 0.5, 0); h.au.play('latch', { v: 0.8, r: 1.3 }); yield 0.7; this.to('home'); B.x = 19.1; this.hr.root.visible = true; yield 0.25; h.doorGoal = 0; h.au.play('slide', { v: 0.9, r: 0.7 }); yield 1.6; this.to('off'); this.hr.root.visible = this.badge.visible = false; h.au.play('rumble', { v: 0.5, r: 1.2 }); yield 2.2; h.au.play('vibe', { v: 0.9, at: { x: 20.45, y: 0.1, z: -3.2 } }); h.say('手機', '阿昱：我在二樓等你。', 4); yield 4.4; this.root.visible = false; this.fear = 0.5; yield* this.third.play(); this.fear = 0; yield* h.go(2);
  }
  // ───────── 置物櫃 ─────────
  private enter(k: Locker): void { const { h } = this; k.open = 1; this.inn = k; this.saw = this.unseen < 0.3 ? 1 : 0; if (this.saw && !['down', 'smile', 'dash', 'give'].includes(this.B.mode)) { this.B.lost = 0; this.to('chase'); } /* 只有在他視野內躲進去，才會被拖出來 */ h.au.play('dopen', { at: stickTo(k, 1.2), v: 0.6, r: 1.5 }); h.au.play('cloth', { v: 0.6 }); h.hide({ x: k.x - k.nx * 0.07, z: k.z - k.nz * 0.07, yaw: Math.atan2(-k.nx, -k.nz), out: () => this.leave_() }); this.shutT = 0.45; if (!this.told) { this.told = true; h.say('', '只要他沒看到你躲進來，就不會開門。', 3); } }
  private leave_(): void { const { h } = this, k = this.inn; if (!k) return; this.inn = null; h.hide(null); k.open = 1; this.shutT = 0.7; h.player.p.set(k.x + k.nx * 0.62, 0, k.z + k.nz * 0.62); this.saw = 0; if (h.phase === 304 && ['search', 'back', 'home', 'look', 'go', 'peek'].includes(this.B.mode)) this.to('chase'); h.au.play('dopen', { at: stickTo(k, 1.2), v: 0.6, r: 1.4 }); }
  private shutT = 0;
  private doors(dt: number): void { if (this.shutT > 0 && (this.shutT -= dt) <= 0) for (const k of this.lockers) if (k.open) { k.open = 0; this.h.au.play('dclose', { at: stickTo(k, 1.2), v: 0.5, r: 1.5 }); } for (const k of this.lockers) if (k.k !== k.open) { k.k = k.open > k.k ? Math.min(1, k.k + dt * 4.5) : Math.max(0, k.k - dt * 4); k.door.rotation.y = Math.atan2(k.nx, k.nz) - k.k * k.k * (3 - 2 * k.k) * 1.75; } }
  /** 被他從櫃子裡拖出來 */
  private yank(): void { const { h } = this, k = this.inn; if (!k) return; this.leave_(); h.shake = 0.5; h.au.play('metal', { at: stickTo(k, 1.2), v: 1.3, r: 0.7 }); h.au.play('door', { at: stickTo(k, 1.2), v: 1 }); h.hurt(this.B.x, this.B.z); this.to('smile'); if (!h.gone) h.line('h5', H, '找到你了。'); }
  // ───────── 人資長 ─────────
  private to(m: HM): void { this.B.mode = m; this.B.t = 0; this.B.nav = 0; }
  /** 幾秒沒看到人了、最後看到的地方、接下來要找的地方 */
  private unseen = 99; private last = new V(); private seek: number[][] = []; private hint = false;
  /** 失去視野：先去最後看到你的地方，再到附近繞幾個點。不知道你現在在哪裡 */
  private hunt4(): void {
    const l = this.last, L = [...BEAT, ...this.lockers.map((k) => [k.x + k.nx * 1.0, k.z + k.nz * 1.0])].map(([x, z]) => ({ x, z, d: Math.hypot(x - l.x, z - l.z) })).filter((q) => q.d > 1.5 && q.d < 8.5).sort((a, b) => a.d - b.d + rnd(-3, 3)), o = [[l.x, l.z]]; for (const q of L) if (o.length < 5 && o.every(([x, z]) => Math.hypot(x - q.x, z - q.z) > 2)) o.push([q.x, q.z]);
    this.seek = o; this.B.spot = Math.min(this.B.spot, 0.3); this.to('search'); if (!this.hint) { this.hint = true; this.h.say('', '他看不到你了，正在找你。別出聲，或躲進櫃子。', 3); }
  }
  /** 聽到聲音，過去看 */
  private lure(p: { x: number; z: number }): void { const B = this.B; if (['chase', 'down', 'smile', 'dash', 'give', 'phone', 'off', 'peek'].includes(B.mode)) return; B.to.set(p.x, 0, p.z); if (B.mode !== 'go') this.to('go'); }
  private chief(dt: number): void {
    const { h } = this, B = this.B, p = h.player.p; if (B.mode === 'off') { this.badge.visible = false; return; } B.t += dt; const dx = p.x - B.x, dz = p.z - B.z, d = Math.hypot(dx, dz) || 1, eye = { x: B.x, y: 1.72, z: B.z }, a = ang(Math.atan2(dx, dz) - B.face), av = ang(a - (B.cur.head[1] + B.cur.torso[1])), free = !['dash', 'give', 'smile', 'down'].includes(B.mode);
    const sd = 0.16, see = (q: number) => sees(eye, { x: p.x + (dz / d) * q, y: h.player.eye - 0.05, z: p.z - (dx / d) * q }), vis = free && !h.hidden && d < 11 && Math.abs(av) < (d < 1.3 ? 0.95 : 0.58) && see(0) && (see(sd) || see(-sd)); let sp = 0, tgt: Pose | null = null, face: number | null = null, fast = 0; if (vis) { this.unseen = 0; this.last.copy(p); } else this.unseen += dt;
    if (free && !h.gone && B.mode !== 'chase') { B.spot = clamp(B.spot + (vis ? (d < 4 ? 4 : (h.player.crouch ? 1.1 : 2.4) * (h.phase === 301 ? 0.55 : 1)) : -0.7) * dt, 0, 1); if (B.spot >= 1) { this.to('chase'); B.lost = 0; if (this.T - B.said > 7) { B.said = this.T; h.line('h5', H, '找到你了。'); } h.au.play('rumble', { v: 0.5, r: 1 }); } }
    this.flinch -= dt; if (free && h.noise > 6 && d < (h.noise > 9 ? 40 : 8.5)) this.lure(p);
    const walk = (x: number, z: number, v: number): boolean => { const e = Math.hypot(x - B.x, z - B.z); if (e < 0.45) return true; if ((B.nav -= dt) < 0) { B.nav = 0.18; const r = e < 1.2 && sees({ x: B.x, y: 0.4, z: B.z }, { x, y: 0.4, z }) ? new V(x - B.x, 0, z - B.z).normalize() : route(B, { x, z }); if (r) B.dir.copy(r); } sp = v; return false; };
    if (B.mode === 'home') { if (Math.hypot(B.x - HOME.x, B.z - HOME.z) < 1.2) face = 0; else if (h.phase < 304) this.to('back'); if ((h.phase === 302 || h.phase === 303) && !this.ringer && (this.wait_ -= dt) < 0) { this.wait_ = rnd(14, 22); const L = [...BEAT].sort(() => Math.random() - 0.5).slice(0, 3); this.beat = L; this.to('patrol'); } }
    if (B.mode === 'patrol') { const w = this.beat[0]; if (!w) this.to('back'); else if (B.t < 0) tgt = stroll(0, 0, Math.sin(-B.t * 1.6) * 1.3); else if (walk(w[0], w[1], 1.35) || B.t > 30) { this.beat.shift(); B.t = -3.2; } }
    if (B.mode === 'peek') { const k = this.inn; if (!k) this.to('look'); else if (Math.hypot(B.x - k.x - k.nx * 0.95, B.z - k.z - k.nz * 0.95) > 0.5 && this.pk <= 0) walk(k.x + k.nx * 0.95, k.z + k.nz * 0.95, 1.0); else { if (this.pk <= 0) h.au.play('breath1', { at: stickTo(B, 1.6), v: 1.1, r: 0.8 }); this.pk += dt; face = Math.atan2(-k.nx, -k.nz); if (this.pk > 3.2) { this.to('back'); } } if (B.t > 12) this.to('back'); }
    // 看到你躲進去，或手機在櫃子裡響：直接拉開門
    if (this.inn && free && B.mode !== 'peek') { const k = this.inn, near = Math.hypot(B.x - k.x - k.nx * 0.6, B.z - k.z - k.nz * 0.6); if (near < 1.15 && this.saw) { this.yank(); return; } if (((B.mode === 'look' && near < 3.6) || (B.mode === 'search' && B.t < 0 && near < 2.2)) && !this.pkd) { this.pkd = true; this.pk = 0; this.to('peek'); } } if (!this.inn) this.pkd = false;
    if (B.mode === 'search') { const w = this.seek[0]; if (!w) this.to('back'); else if (B.t < 0) tgt = stroll(0, 0, Math.sin(-B.t * 2.0) * 1.4); else if (walk(w[0], w[1], 1.7) || B.t > 9) { this.seek.shift(); B.t = -2.4; } }
    if (B.mode === 'back') { if (walk(HOME.x, HOME.z, 1.25)) this.to('home'); }
    if (B.mode === 'go') { if (walk(B.to.x, B.to.z, h.phase === 301 ? 1.3 : 2.15) || B.t > 24) { if (this.at >= 0 && Math.hypot(B.x - SPOTS[this.at].x, B.z - SPOTS[this.at].z) < 1.9 && this.ringer) { this.ringer.stop(); this.ringer = null; this.to('phone'); h.au.play('latch', { at: stickTo(B, 1), v: 0.6, r: 1.4 }); } else this.to('look'); } }
    if (B.mode === 'phone') { tgt = HOLD; if (B.t < 0.1) { this.inHand = true; this.ph.visible = true; } if (B.t > 11 && B.t - dt <= 11 && d < 14) h.line('h4', H, '外面，有比這裡更好嗎？'); if (B.t > 32) { this.inHand = false; const s = SPOTS[this.at]; if (s) this.ph.position.set(s.x, s.y + 0.006, s.z); this.ph.rotation.set(0, 0.3, 0); this.ringT = 30; this.to('back'); } }
    if (B.mode === 'look') { tgt = stroll(0, 0, Math.sin(B.t * 1.1) * 1.5); if (B.t > 5.5) this.to('back'); }
    if (B.mode === 'chase') { const always = h.phase === 304 && !(this.inn && !this.saw); if (always || (this.inn && this.saw)) { B.lost = 0; B.to.copy(p); } else if (vis || this.unseen < 0.35 || (h.noise > 9 && !h.hidden)) { B.lost = 0; B.to.copy(p); this.last.copy(p); } else B.lost += dt;   /* 轉過彎後他只知道最後看到的地方；開槍會被聽到 */ fast = 1; const there = walk(B.to.x, B.to.z, always ? 3.0 : 2.75); if (!always && !(this.inn && this.saw) && (B.lost > 6 || (there && B.lost > 0.6))) this.hunt4(); if (d < 0.82 && !h.gone && !h.hidden && sees({ x: B.x, y: 1.0, z: B.z }, { x: p.x, y: 1.0, z: p.z })) { h.hurt(B.x, B.z); this.to('smile'); if (!h.gone) h.line('h3', H, '別緊張。先坐。'); } }
    if (B.mode === 'smile') { face = Math.atan2(dx, dz); if (B.t > 2.6) { if (h.phase === 304 && !this.inn) { B.lost = 0; this.to('chase'); } else { this.last.set(B.x, 0, B.z); B.spot = 0.3; this.hunt4(); } } }
    if (B.mode === 'down') { const q = Math.sin(B.t * 47) * 0.02; tgt = P({ ...STIFF, torso: [STIFF.torso[0] + q, STIFF.torso[1] - q, STIFF.torso[2]], head: [STIFF.head[0], STIFF.head[1] + q * 2, STIFF.head[2] + q] }); if (B.t > 3) { this.hits = 0; if (h.phase === 304 && !this.inn) { B.lost = 0; this.to('chase'); } else { B.spot = 0; this.hunt4(); } } }
    if (B.mode === 'dash') { fast = 1; if (B.x < 19.12) { B.dir.set(1, 0, B.x > 16.2 ? clamp((-3.2 - B.z) * 2, -1, 1) : clamp((-4.5 - B.z) * 2, -0.3, 0.3)).normalize(); sp = 5.0; } else face = Math.PI / 2; }
    if (B.mode === 'give') { face = Math.PI / 2; B.z = lerp(B.z, -3.22, 1 - Math.exp(-dt * 8)); tgt = B.t > 0.5 ? GIVE : null; }
    if (this.flinch > 0) sp *= 0.35; if (h.gone) sp = 0; B.v = lerp(B.v, sp, 1 - Math.exp(-dt * 9)); const n = Math.max(1, Math.ceil((B.v * dt) / 0.06)); if (sp) for (let i = 0; i < n; i++) { B.x += (B.dir.x * B.v * dt) / n; B.z += (B.dir.z * B.v * dt) / n; if (B.mode !== 'dash') push(B, 0.30); }
    const f = face ?? (sp ? Math.atan2(B.dir.x, B.dir.z) : B.face); B.face += clamp(ang(f - B.face), -6.5 * dt, 6.5 * dt); const o = B.ph; B.ph += B.v * dt * (2.7 - fast * 0.5); if (Math.sign(Math.sin(o)) !== Math.sign(Math.sin(B.ph))) h.au.play('shoe' + Math.floor(rnd(0, 5)), { ref: 4, at: stickTo(B, 0.1), v: fast ? 2.0 : 1.5, r: 0.82 });
    B.look = lerp(B.look, vis || B.mode === 'smile' || B.mode === 'give' ? clamp(a, -1.4, 1.4) : B.mode === 'go' || (B.mode === 'patrol' && B.t > 0) ? Math.sin(this.T * 0.9) * 0.45 : 0, 1 - Math.exp(-dt * 5)); const q = tgt ? P({ ...tgt }) : stroll(B.ph, clamp(B.v / 1.1, 0, 1), B.look, fast); if (tgt && B.mode === 'give') q.head = [q.head[0], B.look * 0.7, q.head[2]]; B.cur = mix(B.cur, q, 1 - Math.exp(-dt * 11));
    if (!['dash', 'give', 'smile'].includes(B.mode)) slide(B, this.hr, dt, 0.30);
    const on = this.hr.root.visible = this.fru.intersectsSphere(sph.set(tmp.set(B.x, 1, B.z), 1.15)) && !(h.phase === 305 && B.mode === 'home' && B.x < 15); this.badge.visible = on; if (!on && !this.inHand) return; this.hr.apply(B.cur); const R = this.hr.root; R.position.set(B.x, 0, B.z); R.rotation.y = B.face; R.updateMatrixWorld(true);
    const ch = this.hr.bone('Spine2').getWorldPosition(new V()), qf = B.face + B.cur.torso[1]; this.badge.position.set(ch.x + Math.sin(qf) * 0.165, ch.y - 0.10, ch.z + Math.cos(qf) * 0.165); this.badge.rotation.set(0, qf, Math.sin(B.ph) * 0.06);
    if (this.inHand && this.ph.visible) { const hd = this.hr.bone('RightHandMiddle1').getWorldPosition(new V()); this.ph.position.copy(hd).add(new V(Math.sin(B.face) * 0.03, 0.03, Math.cos(B.face) * 0.03)); this.ph.rotation.set(1.05, B.face + Math.PI, 0, 'YXZ'); }
  }
  // ───────── 存檔 ─────────
  extra(): Extra { return { card: this.card, boxes: this.boxes.map((b) => b.on), round: this.at }; }
  noSave(): string { const p = this.h.phase, m = this.B.mode; return this.inn ? '先從櫃子裡出來，才能存檔。' : p >= 304 || this.fear > 0.05 || !['home', 'back', 'phone', 'off', 'patrol'].includes(m) ? (p === 305 ? '等這段演完才能存檔。' : '危險的時候不能存檔。會從最近的自動存檔重來。') : this.busy_ || p === 301 && this.rang > 0 ? '等這段演完才能存檔。' : ''; }
  spot(): [number, number, number] | null { return this.h.phase === 304 ? [8.5, -13.65, Math.PI] : null; }
  set(ph: number, e?: Extra): void {
    this.third.end(); const { h } = this, B = this.B; this.live = true; this.root.visible = true; this.slip = false; this.card = this.seenForm = e?.card ?? false; this.poke.visible = !this.card; this.boxes.forEach((b, i) => (b.on = e?.boxes[i] ?? true)); for (const g of this.guides) g.reset(); B.x = HOME.x; B.z = HOME.z; B.face = 0; B.v = 0; B.hp = 8; B.spot = B.lost = B.look = 0; this.to('home'); this.busy_ = false; this.fear = 0; this.inn = null; this.saw = 0; this.hits = 0; this.unseen = 99; this.seek = []; this.wait_ = rnd(14, 20); h.hide(null); for (const k of this.lockers) { k.open = k.k = 0; k.door.rotation.y = Math.atan2(k.nx, k.nz); } this.inHand = false; this.ringer?.stop(); this.ringer = null; this.at = -1; this.ph.visible = false; this.rang = 0; this.carryT = rnd(18, 26); this.lv.room.value = 0.86; doors9.length = 0;
    if (ph === 303) { this.at = clamp(e?.round ?? 0, 0, SPOTS.length - 1); const s = SPOTS[this.at]; this.ph.position.set(s.x, s.y + 0.006, s.z); this.ph.visible = true; this.ringT = 6; } h.env(0.5); h.hemi(0.30); for (let i = 0; i < 5; i++) h.pl(i, this.pl[i][3], 0xfff1df); if (ph === 301 && (h.player.p.x < 19 || h.doorGoal === 1)) h.run(() => this.first()); if (ph === 304) h.run(() => this.hunt());
  }
  off(): void { this.third.end(); this.h.hide(null); this.live = false; this.root.visible = false; this.fear = 0; this.ringer?.stop(); this.ringer = null; this.h.env(0.55); this.h.hemi(0.045); }
  private way = new Lead();
  targets(): THREE.Vector3[] { const { h } = this, o: THREE.Vector3[] = []; if (this.third.ask) return [new V(20.2, 1.55, -2.36)]; if (h.phase === 302) for (const s of [...SPOTS].sort((a, b) => Math.hypot(a.x - h.player.p.x, a.z - h.player.p.z) - Math.hypot(b.x - h.player.p.x, b.z - h.player.p.z)).slice(0, 3)) o.push(new V(s.x, s.y + 0.42, s.z)); if (h.phase === 303) o.push(this.h.player.p.z < -13.1 ? new V(9.15, 1.15, -15.5) : new V(8.5, 1.95, -12.95)); if (h.phase === 304) o.push(this.way.pick('304', h.cam.position, this.T, [new V(8.5, 1.95, -12.95), new V(14.9, 1.95, -11.9), new V(14.9, 1.95, -4.6), new V(19.75, 2.02, -3.2)])); for (const b of this.boxes) if (b.on && b.m.position.distanceTo(h.player.p) < 4) o.push(ammo(b.m.position)); return o; }
  hp(): number | null { return null; }
  /** 他還沒發現你的時候開槍，等於告訴他你在哪裡：追過來了才自動開槍 */
  autos(): (Rig | THREE.Vector3)[] { return this.foes().filter((f) => f !== this.hr || this.B.mode === 'chase'); }
  foes(): (Rig | THREE.Vector3)[] { return [...(['off', 'down', 'dash', 'give'].includes(this.B.mode) ? [] : [this.hr]), ...this.guides.filter((g) => !g.dead).map((g) => g.rig)]; }
  shot(o: THREE.Vector3, d: THREE.Vector3, wd: number, pow = 1): boolean {
    const A = aim(o, d, wd, pow > 1), body = (r: Rig): number => { const b = A.body(r); if (b.k) b.hit(); return b.k; };
    const { h } = this, B = this.B; if (!['off', 'down', 'dash', 'give'].includes(B.mode)) { const k = body(this.hr); if (k) { const at = stickTo(B, 1.3); h.au.play('soft' + Math.floor(rnd(0, 3)), { at }); this.hits += pow > 1 ? (k >= 0.6 ? 3 : 2) : 1; this.flinch = 0.3; if (this.hits >= 5) { this.hits = 0; this.saw = 0; this.last.copy(h.player.p); this.to('down'); h.au.play('groan2', { at, v: 1.2, r: 0.7 }); h.au.play('creak1', { at, v: 1, r: 1.3 }); h.say('', '他僵住了。快走。', 2.4); } else { this.last.copy(h.player.p); B.to.copy(h.player.p); B.lost = 0; if (B.mode !== 'chase') this.to('chase'); } return true; } }
    let any = false; for (const g of this.guides) if (!g.dead && body(g.rig)) { g.dead = true; h.au.play('soft0', { at: { x: g.x, y: 1, z: g.z }, v: 1.2, r: 0.8, delay: 0.4 }); any = true; if (pow <= 1) break; } return any;
  }
  near(x: number, y: number, z: number): boolean { return this.third.near(x, y, z) || y < 1.8 && ((this.B.mode !== 'off' && Math.hypot(x - this.B.x, z - this.B.z) < 0.35) || this.guides.some((g) => !g.dead && Math.hypot(x - g.x, z - g.z) < 0.35)); }
  debug(): unknown { return { B: this.B, lockers: this.lockers, inn: this.inn, guides: this.guides, at: this.at, ringing: !!this.ringer, boxes: this.boxes, ph: this.ph, ex: this.extra(), ringT: this.ringT }; }
  // ───────── 每一格 ─────────
  tick(dt: number): void {
    if (this.third.tick(dt)) { doors9.length = 0; return; }
    const { h } = this, p = h.player.p; this.T += dt; doors9.length = 0; this.fru.setFromProjectionMatrix(this.pm.multiplyMatrices(h.cam.projectionMatrix, this.pm2.copy(h.cam.matrixWorld).invert())); for (const b of this.boxes) b.m.visible = b.on;
    { const L = LAMP.map(([x, z]) => [x, z, Math.hypot(x - p.x, z - p.z)]).sort((a, b) => a[2] - b[2]); for (let i = 0; i < 5; i++) { h.plAt(i, L[i][0], 2.3, L[i][1]); h.pl(i, 0.8 * clamp((10 - L[i][2]) / 3, 0.15, 1)); } }
    for (const g of this.guides) g.update(dt, h, this.fru.intersectsSphere(sph.set(tmp.set(g.x, 0.9, g.z), 1.1)), (q) => { const at = { x: q.x, y: 1.6, z: q.z }; h.au.play('scream', { at, v: 1.4, r: 1.05, ref: 4 }); h.au.play('interf', { at, v: 0.35, r: 1.9 }).stop(1.6); this.fear = 0.7; this.lure(q); });
    // 手機在身上：過一陣子就響，他會往這裡走
    if (h.phase === 302 && this.at < 0 && !h.gone && !this.busy_) { if (this.rang <= 0) { this.carryT -= dt; if (this.carryT < 0 && !h.busy) { h.ring(); this.rang = 9; this.n++; } } else { this.rang -= dt; if (h.answered) { this.rang = 0; this.carryT = rnd(22, 32); const k = this.n % 2; h.run(function* (this: Floor4): Gen { yield 0.6; yield h.line(k ? 'a26' : 'a27', A, k ? '你躲得很好。這個，我也學會了。' : '小穎。你在哪裡？', 0.3); h.hang(); }.bind(this)); } else { this.lure(p); if (this.rang <= 0) { h.unring(); this.carryT = rnd(22, 32); } } } }
    // 手機留在別的房間：響到他過去為止
    if (this.at >= 0 && h.phase <= 303 && !this.inHand) { const s = SPOTS[this.at]; if (!this.ringer) { this.ringT -= dt; if (this.ringT < 0 && ['home', 'back', 'look', 'patrol', 'search'].includes(this.B.mode)) { this.ringer = h.au.play('ring', { at: { x: s.x, y: s.y, z: s.z }, v: 1.3, loop: true, ref: 4 }); this.nag = 0; } } else if ((this.nag -= dt) < 0) { this.nag = 1.5; this.lure(s); } } const sc = this.ph.getObjectByName('scr') as THREE.Mesh; (sc.material as THREE.MeshBasicMaterial).color.setScalar(this.ringer ? 0.30 + 0.2 * Math.sin(this.T * 9) : this.inHand ? 0.28 : 0.03);
    this.doors(dt); if (!doc.open) this.chief(dt);   // 看文件時他不會動，才不會讀到一半被抓
    if (h.phase === 301 && h.doorGoal === 1 && p.x < 18.6) { h.doorGoal = 0; h.gateShut(true); h.au.play('slide', { at: { x: 19.9, y: 1.2, z: -3.2 }, v: 1, r: 0.65 }); }
    if (h.phase === 304 && h.doorGoal === 0 && p.x > 14.5 && p.z > -7.2) { h.doorGoal = 1; h.gateShut(false); h.au.play('ding', { at: { x: 19.8, y: 2.2, z: -3.2 }, v: 1.1 }); h.au.play('slide', { at: { x: 19.9, y: 1.2, z: -3.2 }, v: 1.1, r: 0.8 }); } if (h.phase === 304 && riding(p) && !h.gone) h.run(() => this.jam());
    const B = this.B, away = !['off', 'home', 'phone'].includes(B.mode); if (this.inn && h.phase === 305) this.leave_(); let f = 0; if (away) f = clamp(1 - Math.hypot(B.x - p.x, B.z - p.z) / (B.mode === 'chase' ? 11 : 8), 0, 0.9); if (B.mode === 'dash' || B.mode === 'give') f = 0.9; for (const g of this.guides) f = Math.max(f, g.sus * 0.5); this.fear = Math.max(f, this.fear - dt * 0.4);
  }
  private nag = 0; private pkd = false;
}
