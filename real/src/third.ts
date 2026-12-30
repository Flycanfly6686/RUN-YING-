// 四樓到二樓的路上，電梯自己停在三樓：沒裝潢的空樓層，站滿背對你的人。電梯說超載，門不關；所有人一起慢慢把頭轉過來
import * as THREE from 'three';
import { Rig, P, type Pose } from './rig';
import { ang, type Host } from './f9';

const V = THREE.Vector3, rnd = (a: number, b: number) => a + Math.random() * (b - a), clamp = THREE.MathUtils.clamp, ease = (k: number) => k * k * (3 - 2 * k);
type Gen = Generator<number>;
/** 大家都面向裡面（-x）；電梯門在 x＝19.97，中心 z＝-3.2 */
const FACE = -Math.PI / 2, ZC = -3.2, ROWS = [5, 6, 6, 7, 7], DOOR = { x: 19.9, y: 1.2, z: ZC };
interface Man { r: Rig; x: number; z: number; s: number; d: number; o: number; row: number; mid: number }

function concrete(): THREE.CanvasTexture {
  const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = c.height = 512; g.fillStyle = '#6d6b66'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 2600; i++) { const v = Math.floor(rnd(70, 140)); g.fillStyle = `rgba(${v},${v - 2},${v - 6},${rnd(0.04, 0.16)})`; const r = rnd(1, 26); g.beginPath(); g.arc(rnd(0, 512), rnd(0, 512), r, 0, 7); g.fill(); }
  g.strokeStyle = 'rgba(30,30,28,.55)'; for (let i = 0; i < 7; i++) { g.lineWidth = rnd(0.6, 1.8); g.beginPath(); let x = rnd(0, 512), y = rnd(0, 512); g.moveTo(x, y); for (let k = 0; k < 14; k++) { x += rnd(-26, 26); y += rnd(-10, 34); g.lineTo(x, y); } g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export class Third {
  on = false; /** 可以按關門（沒有用） */ ask = false; private readonly g = new THREE.Group(); private men: Man[] = []; private k = 0; private turning = false; private T = 0; private pushed = 0; private made = false;
  constructor(private h: Host, private src: Record<string, THREE.Object3D>) {
    this.g.visible = false; h.scene.add(this.g); h.use({ id: 'close3', at: new V(20.2, 1.2, -2.36), r: 2.2, label: () => (this.ask ? '按關門' : null), go: () => { this.pushed++; h.au.play('key', { v: 0.8 }).stop(0.15); h.au.play('wrong', { v: 0.5, r: 0.8 }); if (this.pushed % 3 === 1) h.say('電梯', '超載。', 1.2); } });
  }
  private build(): void {
    if (this.made) return; this.made = true; const t = concrete(), m = (r: number, u: number, v: number, c = 0xffffff) => { const q = t.clone(); q.repeat.set(u, v); q.needsUpdate = true; return new THREE.MeshStandardMaterial({ map: q, color: c, roughness: r, envMapIntensity: 0.4 }); };
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.receiveShadow = true; this.g.add(o); return o; };
    add(new THREE.PlaneGeometry(24, 20).rotateX(-Math.PI / 2), m(0.85, 8, 7), 8.06, 0, ZC); add(new THREE.PlaneGeometry(24, 20).rotateX(Math.PI / 2), m(0.95, 6, 5, 0x8a8a88), 8.06, 3.05, ZC);
    const col = m(0.9, 1, 3), beam = m(0.95, 5, 1, 0x9a9a96); for (const [x, z] of [[16.4, -0.9], [16.4, -5.9], [11.2, -0.9], [11.2, -5.9]]) add(new THREE.BoxGeometry(0.55, 3.05, 0.55), col, x, 1.52, z).castShadow = true; for (const x of [16.4, 11.2]) add(new THREE.BoxGeometry(0.4, 0.35, 20), beam, x, 2.88, ZC);
    const pipe = new THREE.MeshStandardMaterial({ color: 0x4a3a30, roughness: 0.7 }); for (const z of [-2.3, -4.35]) add(new THREE.CylinderGeometry(0.05, 0.05, 20, 12).rotateZ(Math.PI / 2), pipe, 9.8, 2.62, z);
  }
  /** 一格生兩個人，電梯還在動的時候就做好 */
  private *crowd(): Gen {
    this.build(); const W = ['worker', 'suit', 'woman', 'worker', 'suit']; let n = 0; for (let r = 0; r < ROWS.length; r++) for (let c = 0; c < ROWS[r]; c++) {
      const q = new Rig(this.src[W[(n * 7 + r) % 5]]), u = c - (ROWS[r] - 1) / 2, x = 18.35 - r * 0.92 + rnd(-0.10, 0.10), z = ZC + u * 0.72 + rnd(-0.07, 0.07); q.root.scale.setScalar(rnd(0.95, 1.04)); q.root.rotation.y = FACE + rnd(-0.05, 0.05); if (r > 1) q.root.traverse((o) => { o.castShadow = false; }); this.g.add(q.root); this.men.push({ r: q, x, z, s: 1, d: rnd(0, 0.05), o: rnd(0, 9), row: r, mid: Math.abs(u) }); if (++n % 2 === 0) yield 0.04;
    } this.pose(0);
  }
  /** 收乾淨；讀檔、換樓層也會叫到 */
  end(): void { if (!this.on && !this.men.length) return; this.on = this.ask = this.turning = false; this.g.visible = false; for (const m of this.men) { m.r.root.removeFromParent(); m.r.root.traverse((o) => { const s = o as THREE.SkinnedMesh; if (s.isSkinnedMesh) s.skeleton.dispose(); }); } this.men = []; this.h.car(1); this.h.lamp(1); }
  near(x: number, y: number, z: number): boolean { return this.on && y < 1.8 && this.men.some((m) => m.row < 2 && Math.hypot(m.x - x, m.z - z) < 0.3); }
  /** 全黑一下，同時往前一步 */
  private *step(d: number, sec: number): Gen {
    const { h } = this; h.car(0); h.lamp(0); h.au.play('spark', { at: { x: 21, y: 2.3, z: ZC }, v: 0.6 }).stop(0.12); yield sec * 0.4; for (let i = 0; i < 5; i++) h.au.play('shoe' + i, { at: { x: 18.6, y: 0.1, z: ZC + (i - 2) * 0.8 }, v: 1.7, r: 0.72, ref: 3 }); for (const m of this.men) { m.x += d * (m.row ? 1 : 1.05); if (m.row === 0 && m.mid < 1) m.z = ZC + (m.z - ZC) * 0.72; } yield sec * 0.6; h.car(1); h.lamp(1);
  }
  *play(): Gen {
    const { h } = this, au = h.au; this.k = 0; this.turning = false; this.pushed = 0; const r = au.play('rumble', { v: 0.5, r: 1.3, loop: true }); yield* this.crowd(); yield 1.0; r.stop(0.25); au.play('thud', { v: 1.1, r: 0.6 }); h.shake = 0.3; yield 0.8;
    this.on = true; this.g.visible = true; h.hum(0); au.play('ding', { v: 0.7, r: 0.94 }); yield h.line('k13', '電梯', '三樓。', 0.45); h.doorGoal = 1; au.play('slide', { at: DOOR, v: 1.1, r: 0.62 }); const p = h.player.p; for (const m of this.men) m.s = Math.sign(ang(Math.atan2(p.x - m.x, p.z - m.z) - FACE)) || 1; yield 3.0;
    au.play('wrong', { v: 0.45, r: 0.8 }); yield 0.5; this.ask = true; h.goal('把門關上'); yield h.line('k14', '電梯', '超載。請離開電梯。', 1.0); au.play('wrong', { v: 0.45, r: 0.8 }); yield 1.1;
    // 一起，慢慢把頭轉過來
    this.turning = true; au.play('groan2', { at: { x: 16.5, y: 1.6, z: ZC }, v: 0.35, r: 0.5 }); for (let i = 0; i < 9; i++) { au.play('creak' + (1 + (i % 3)), { at: { x: 18.3 - (i % 4) * 0.8, y: 1.5, z: ZC + rnd(-1.6, 1.6) }, v: rnd(0.35, 0.6), r: rnd(1.5, 2.1), ref: 2 }).stop(rnd(0.3, 0.6)); yield 0.45; } while (this.k < 1) yield 0.05; yield 1.5;
    yield* this.step(0.55, 0.55); yield 1.15; yield* this.step(0.42, 0.45); this.ask = false; h.goal(''); yield 0.35;
    // 門終於關了；關到一半又暗一下，最前面那個已經貼在門縫
    au.play('slide', { at: DOOR, v: 1.2, r: 0.6 }); h.doorGoal = 0; yield 0.45; { const f = this.men.filter((m) => m.row === 0).sort((a, b) => a.mid - b.mid)[0]; h.car(0); h.lamp(0); yield 0.16; f.x = 19.60; f.z = ZC; h.car(1); h.lamp(1); h.shake = 0.12; } yield 1.25; au.play('thud', { at: DOOR, v: 1.7, r: 0.75 }); h.shake = 0.3; yield 0.9; this.end(); h.hum(0.2); yield h.line('y54', '小穎', '三樓……不是沒有人嗎？', 0.7);
  }
  private pose(dt: number): void {
    const p = this.h.player.p; if (this.turning) this.k = Math.min(1, this.k + dt / 4.4); for (const m of this.men) {
      const a = ang(Math.atan2(p.x - m.x, p.z - m.z) - FACE), w = a * m.s < 0 ? Math.PI : Math.abs(a), e = ease(clamp(this.k * 1.05 - m.d, 0, 1)), t = Math.min(w, 3.02) * m.s * e, b = Math.sin(this.T * 0.9 + m.o) * 0.010, up = (this.h.cam.position.y - 1.60 * m.r.root.scale.y) / Math.max(0.6, Math.hypot(p.x - m.x, p.z - m.z)); const q: Pose = P({ pelvis: [0, t * 0.12, 0], torso: [0.05 * (1 - e) + b, t * 0.36, 0], head: [0.12 * (1 - e) + (0.17 - up * 0.8) * e, t * 0.52, 0.04 * m.s * e], handL: [0.24, 0.80, 0.03], handR: [-0.24, 0.80, 0.03], curl: 0.3 }); m.r.apply(q, this.T + m.o); m.r.root.position.set(m.x, 0, m.z);
    }
  }
  /** 回傳 true＝現在外面是三樓，四樓的燈光和人都先不要動 */
  tick(dt: number): boolean { if (!this.on) return false; const { h } = this; this.T += dt; h.env(0.035); h.hemi(0.006); for (let i = 0; i < 5; i++) h.pl(i, 0); this.pose(dt); return true; }
}
