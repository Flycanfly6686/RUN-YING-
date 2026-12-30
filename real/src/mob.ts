// 地牢裡的 AI 員工：螢幕頭、多手員工、影印機人（會噴紙、會印出紙片人）、會議聚合體
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Glow } from './soul';
import { Rig, P, mix, type Pose } from './rig';
import { push, sees, route } from './level';
import { slide, type Aim, type Hit } from './shot';
import { FALL, FALLB, ang, step, type Host } from './f9';

const V = THREE.Vector3, rnd = (a: number, b: number) => a + Math.random() * (b - a), clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
export type Kind = 'tv' | 'arms' | 'copier' | 'mini' | 'blob';
type Mode = 'off' | 'soul' | 'idle' | 'drop' | 'walk' | 'hit' | 'dead' | 'spit' | 'wind' | 'dash' | 'stun';
const HP: Record<Kind, number> = { tv: 3, arms: 3.5, copier: 8, mini: 1, blob: 24 }, SPEED: Record<Kind, number> = { tv: 2.15, arms: 2.9, copier: 1.25, mini: 2.8, blob: 1.5 }, RAD: Record<Kind, number> = { tv: 0.24, arms: 0.27, copier: 0.36, mini: 0.16, blob: 0.72 };

/** 把好幾個零件併成一個（顏色寫在頂點上），少一點繪製次數 */
type Part = [THREE.BufferGeometry, number, [number, number, number], [number, number, number]?];
const fuse = (L: Part[]): THREE.BufferGeometry => mergeGeometries(L.map(([g0, c, p, r]) => { const g = (g0.index ? g0.toNonIndexed() : g0.clone()); g.deleteAttribute('uv'); if (r) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...r))); g.translate(...p); const n = g.attributes.position.count, a = new Float32Array(n * 3), k = new THREE.Color(c); for (let i = 0; i < n; i++) a.set([k.r, k.g, k.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }))!;
const bx = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d), cp = (r: number, l: number) => new THREE.CapsuleGeometry(r, l, 4, 10);
const vmat = (rough = 0.6, metal = 0) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: metal, envMapIntensity: 0.35 });

// ── 螢幕頭的臉：八格，會一直換 ──
let faceSrc: THREE.CanvasTexture | null = null;
const faces = (): THREE.CanvasTexture => {
  if (!faceSrc) {
    const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = 1024; c.height = 512; const S = 256, ink = ['#b8ffe0', '#b8ffe0', '#ffd0c4', '#cfe8ff', '#b8ffe0', '#ffb0a0', '#f3f3e4', '#ff5a48'];
    for (let i = 0; i < 8; i++) {
      const x = (i % 4) * S, y = Math.floor(i / 4) * S; g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, S, S); g.clip(); g.fillStyle = i === 7 ? '#2a0404' : '#07181a'; g.fillRect(0, 0, S, S); g.fillStyle = g.strokeStyle = ink[i]; g.lineWidth = 13; g.lineCap = 'round'; g.textAlign = 'center'; g.textBaseline = 'middle';
      const eye = (r: number) => { for (const q of [78, 178]) { g.beginPath(); g.arc(q, 98, r, 0, 7); g.fill(); } }, F = '"Noto Sans TC","Microsoft JhengHei","PingFang TC",sans-serif';
      if (i === 0) { eye(17); g.beginPath(); g.arc(128, 128, 66, 0.35, Math.PI - 0.35); g.stroke(); } if (i === 1) { eye(30); g.fillStyle = '#07181a'; for (const q of [78, 178]) { g.beginPath(); g.arc(q, 98, 9, 0, 7); g.fill(); } g.beginPath(); g.moveTo(80, 190); g.lineTo(176, 190); g.stroke(); }
      if (i === 2) { eye(15); g.beginPath(); g.arc(128, 214, 46, Math.PI + 0.3, -0.3); g.stroke(); g.fillRect(70, 118, 12, 70); g.fillRect(174, 118, 12, 70); } if (i === 3) for (let k = 0; k < 1500; k++) { const v = Math.random() * 230; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(Math.random() * S, Math.random() * S, 7, 4); }
      if (i === 4) { g.font = `700 74px ${F}`; g.fillText('18:00', 128, 128); } if (i === 5) { g.font = `700 62px ${F}`; g.fillText('加班中', 128, 128); } if (i === 6) { g.font = `700 58px ${F}`; g.fillText('早安！', 128, 128); }
      if (i === 7) { for (const q of [78, 178]) { g.beginPath(); g.moveTo(q - 34, 74 + (q < 100 ? 0 : 30)); g.lineTo(q + 34, 74 + (q < 100 ? 30 : 0)); g.stroke(); g.beginPath(); g.arc(q, 116, 20, 0, 7); g.fill(); } g.beginPath(); for (let k = 0; k <= 8; k++) g.lineTo(56 + k * 18, 186 + (k % 2 ? 22 : 0)); g.stroke(); }
      g.fillStyle = 'rgba(0,0,0,.28)'; for (let k = 0; k < S; k += 6) g.fillRect(0, k, S, 2); g.restore();
    }
    faceSrc = new THREE.CanvasTexture(c); faceSrc.colorSpace = THREE.SRGBColorSpace;
  }
  const t = faceSrc.clone(); t.repeat.set(0.25, 0.5); t.needsUpdate = true; return t;
};
const setFace = (t: THREE.Texture, i: number) => t.offset.set((i % 4) * 0.25, i < 4 ? 0.5 : 0);

let G: Record<string, THREE.BufferGeometry> | null = null, MAT: Record<string, THREE.Material> | null = null;
export const kit = () => {
  if (!G) {
    const sh = 0x23262c, sk = 0xa88b78, cu = 0xc9c9c2, be = 0xa39a84, dk = 0x24221f;
    const fing: Part[] = [0, 1, 2, 3].flatMap((i): Part[] => [[cp(0.008, 0.038), sk, [-0.030 + i * 0.020, -0.365, 0.004], [0.25, 0, 0]], [cp(0.007, 0.034), sk, [-0.030 + i * 0.020, -0.402, 0.022], [0.75, 0, 0]]]);
    G = {
      up: fuse([[cp(0.046, 0.26), sh, [0, -0.15, 0]]]), fore: fuse([[cp(0.036, 0.20), sh, [0, -0.13, 0]], [new THREE.CylinderGeometry(0.034, 0.036, 0.03, 12), cu, [0, -0.252, 0]], [bx(0.078, 0.085, 0.026), sk, [0, -0.312, 0]], ...fing, [cp(0.009, 0.04), sk, [0.050, -0.318, 0.018], [0.5, 0, 0.7]]]),
      // 老式映像管螢幕
      crt: fuse([[bx(0.44, 0.38, 0.10), be, [0, 0, 0.11]], [bx(0.36, 0.31, 0.20), be, [0, -0.01, -0.03]], [bx(0.24, 0.22, 0.10), be, [0, -0.02, -0.16]], [bx(0.36, 0.29, 0.012), dk, [0, 0.015, 0.158]], [bx(0.10, 0.012, 0.012), dk, [0.12, -0.163, 0.162]], [new THREE.CylinderGeometry(0.075, 0.09, 0.09, 16), dk, [0, -0.225, 0.02]], ...[0, 1, 2, 3, 4].map((i): Part => [bx(0.30, 0.008, 0.004), dk, [0, 0.10 - i * 0.03, -0.212]])]),
      // 影印機
      cop: fuse([[bx(0.62, 0.34, 0.50), be, [0, 0, 0]], [bx(0.64, 0.05, 0.52), 0xc9c4b4, [0, 0.19, 0]], [bx(0.52, 0.012, 0.40), 0x101416, [0, 0.219, 0]], [bx(0.50, 0.07, 0.02), dk, [0, -0.04, 0.252]], [bx(0.46, 0.015, 0.16), 0xc9c4b4, [0, -0.085, 0.32], [0.25, 0, 0]], [bx(0.15, 0.05, 0.10), 0x33383c, [0.27, 0.235, 0.18], [0.3, 0, 0]], [bx(0.54, 0.09, 0.012), 0x8d8571, [0, -0.13, 0.252]]]),
      lid: fuse([[bx(0.60, 0.035, 0.50), 0xc9c4b4, [0, 0.0175, 0.25]], [bx(0.54, 0.006, 0.42), 0xeeeeea, [0, -0.003, 0.25]], [bx(0.12, 0.02, 0.03), dk, [0, 0.02, 0.51]]]),
      // 會議桌：四個人從桌面穿出來
      tab: fuse([[new THREE.CylinderGeometry(0.98, 0.98, 0.05, 40), 0x3a2417, [0, 0, 0]], [new THREE.CylinderGeometry(1.0, 1.0, 0.018, 40), 0x15100c, [0, -0.03, 0]], [new THREE.CylinderGeometry(0.13, 0.17, 0.05, 24), dk, [0, 0.05, 0]], ...[0, 1, 2, 3, 4, 5].map((i): Part => [bx(0.21, 0.003, 0.297), 0xcfcabb, [Math.sin(i * 1.05 + 0.4) * 0.76, 0.027 + i * 0.0005, Math.cos(i * 1.05 + 0.4) * 0.76], [0, i * 1.4, 0]]), ...[0, 1, 2].map((i): Part => [new THREE.CylinderGeometry(0.036, 0.032, 0.09, 14), 0xb9b6ae, [Math.sin(i * 2.1) * 0.82, 0.07, Math.cos(i * 2.1) * 0.82]])]),
      scr: new THREE.PlaneGeometry(0.335, 0.265), bar: bx(0.05, 0.004, 0.40),
    };
    MAT = { cloth: vmat(0.85), hard: vmat(0.5), wood: vmat(0.38), paper: new THREE.MeshStandardMaterial({ color: 0xd9d5c8, roughness: 0.95, envMapIntensity: 0.3 }), bar: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.18, 1.5, 0.55) }) };
  }
  return { G: G!, M: MAT! };
};
/** 紙片人的皮：黑白影印的樣子 */
const mono = (o: THREE.Object3D) => o.traverse((q) => { const m = q as THREE.Mesh; if (!m.isMesh) return; const s = m.material as THREE.MeshStandardMaterial, n = s.clone(); n.color.set(0xe9e6da); n.roughness = 0.95; n.normalMap = null; n.onBeforeCompile = (h) => { h.fragmentShader = h.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n{ float l = dot(diffuseColor.rgb, vec3(.3,.59,.11)); l = smoothstep(.02,.32,l); diffuseColor.rgb = vec3(.10 + .72 * l) * vec3(1.,.985,.94); }'); }; n.customProgramCacheKey = () => 'mono'; m.material = n; });

const CRAWL = (ph: number, r: number): Pose => { const s = Math.sin(ph) * r; return P({ hip: [0, -0.40, -0.10], pelvis: [1.22, 0, s * 0.06], torso: [0.16, 0, 0], head: [-1.05, 0, s * 0.1], thigh: [1.25 + s * 0.35, 1.25 - s * 0.35], open: [0.30, 0.30], knee: [1.75 + Math.max(0, Math.cos(ph)) * 0.3 * r, 1.75 + Math.max(0, -Math.cos(ph)) * 0.3 * r], foot: [0.9, 0.9], handL: [0.30, 0.07 + Math.max(0, Math.sin(ph)) * 0.10 * r, 0.52 - s * 0.14], handR: [-0.30, 0.07 + Math.max(0, -Math.sin(ph)) * 0.10 * r, 0.52 + s * 0.14], curl: 0.15, pole: 0.5 }); };
const IDLE = P({ torso: [0.16, 0, 0], head: [0.42, 0, 0.06], handL: [0.24, 0.80, 0.06], handR: [-0.24, 0.80, 0.06], curl: 0.3 }), LAND = P({ hip: [0, -0.52, 0], torso: [0.75, 0, 0], head: [0.2, 0, 0], thigh: [1.5, 1.2], open: [0.25, 0.25], knee: [2.1, 1.9], foot: [0.3, 0.5], handL: [0.30, 0.10, 0.42], handR: [-0.28, 0.36, 0.30], curl: 0.2 });
const HITP = P({ torso: [-0.05, 0, 0], head: [-0.1, 0, 0.1], thigh: [-0.1, 0.3], knee: [0.3, 0.4], hip: [0, -0.06, -0.04] });

/** 浮起來：手微微張開，臉朝上 */
export const FLOAT = (t: number): Pose => P({ hip: [0, 0.02, 0], torso: [-0.14, 0, Math.sin(t * 0.7) * 0.04], head: [-0.42, 0, 0], thigh: [0.10 + Math.sin(t) * 0.04, -0.06 + Math.sin(t + 1) * 0.04], knee: [0.30, 0.42], foot: [0.9, 0.9], handL: [0.44, 0.96 + Math.sin(t * 0.9) * 0.03, 0.10], handR: [-0.44, 0.98 + Math.sin(t * 0.9 + 1) * 0.03, 0.12], curl: 0.12 });
export interface MobHost { h: Host; paper(x: number, y: number, z: number, vx: number, vy: number, vz: number): void; print(x: number, z: number, f: number): void; on(x: number, z: number): boolean; }
export class Mob {
  mode: Mode = 'off'; x = 0; z = 0; y = 0; vy = 0; face = 0; hp = 1; t = 0; ph = rnd(0, 6); cool = 0; stuck = 0; private sx = 0; private sz = 0; readonly root = new THREE.Group(); readonly rigs: Rig[] = [];
  private cur: Pose = IDLE; private dir = new V(); private nav = 0; private snd = rnd(0, 2); private faceT = 0; private tex: THREE.Texture | null = null; private scr: THREE.MeshBasicMaterial | null = null; private arms: { a: THREE.Group; e: THREE.Group; s: number; k: number }[] = []; private lid: THREE.Object3D | null = null; private bar: THREE.Object3D | null = null; private open = 0; private printT = 6; private spin = 0; private strafe = 1; private dead = 0; private broke = false; private look = 0; private cast: THREE.Object3D[] = []; private sh = true;
  constructor(readonly kind: Kind, src: Record<string, THREE.Object3D>, private o: MobHost, i: number) {
    const { G, M } = kit(), who = kind === 'tv' ? ['worker', 'suit', 'woman'][i % 3] : kind === 'arms' ? ['suit', 'worker'][i % 2] : kind === 'copier' ? 'suit' : 'worker'; const mk = (g: THREE.BufferGeometry, m: THREE.Material) => { const q = new THREE.Mesh(g, m); q.castShadow = q.receiveShadow = true; q.frustumCulled = false; return q; };
    if (kind === 'blob') for (const [k, w] of ['worker', 'suit', 'woman', 'suit'].entries()) { const r = new Rig(src[w]), a = k * Math.PI / 2; r.root.position.set(Math.sin(a) * 0.40, 0, Math.cos(a) * 0.40); r.root.rotation.y = a; this.rigs.push(r); this.root.add(r.root); }
    else { const r = new Rig(src[who]); this.rigs.push(r); this.root.add(r.root); }
    const r = this.rigs[0]; r.root.updateMatrixWorld(true); for (const q of this.rigs) q.model.traverse((o) => { if ((o as THREE.Mesh).isMesh && (/teeth|tongue/i.test(o.name) || (kind === 'tv' && /hair|eye|lash|brow/i.test(o.name)))) o.visible = false; });   // 看不到的就不畫
    if (kind === 'blob') { const t = mk(G.tab, M.wood); t.position.y = 0.99; t.name = 'tab'; this.root.add(t); }
    if (kind === 'mini') { r.model.scale.set(0.62, 0.62, 0.16); mono(r.model); }
    if (kind === 'tv') { const hd = r.bone('Head'), p = hd.getWorldPosition(new V()), g = new THREE.Group(), c = mk(G.crt, M.hard); this.tex = faces(); this.scr = new THREE.MeshBasicMaterial({ map: this.tex }); const s = new THREE.Mesh(G.scr, this.scr); s.position.set(0, 0.015, 0.1655); s.frustumCulled = false; g.add(c, s); g.position.set(p.x, p.y + 0.125, p.z + 0.02); r.root.add(g); r.root.updateMatrixWorld(true); r.bone('Neck').attach(g); hd.scale.setScalar(0.001); }
    if (kind === 'arms') { const sp = r.bone('Spine2'), p = sp.getWorldPosition(new V()); for (let k = 0; k < 6; k++) { const s = k % 2 ? -1 : 1, lv = Math.floor(k / 2), a = new THREE.Group(), e = new THREE.Group(); a.position.set(s * (0.085 + lv * 0.012), p.y + 0.12 - lv * 0.105, p.z - 0.10); e.position.y = -0.33; a.scale.setScalar(1.28); a.add(mk(G.up, M.cloth), e); e.add(mk(G.fore, M.cloth)); r.root.add(a); this.arms.push({ a, e, s, k: lv }); } r.root.updateMatrixWorld(true); for (const q of this.arms) sp.attach(q.a); for (const q of this.arms) q.a.userData.q = q.a.quaternion.clone(); }
    if (kind === 'copier') { const sp = r.bone('Spine1'), p = sp.getWorldPosition(new V()), g = new THREE.Group(); g.add(mk(G.cop, M.hard)); const lid = new THREE.Group(); lid.add(mk(G.lid, M.hard)); lid.position.set(0, 0.222, -0.25); g.add(lid); this.lid = lid; this.bar = new THREE.Mesh(G.bar, M.bar); this.bar.position.y = 0.228; g.add(this.bar); g.rotation.x = -Math.PI / 2; g.position.set(p.x, p.y + 0.02, p.z - 0.32); r.root.add(g); r.root.updateMatrixWorld(true); sp.attach(g); }
    this.root.traverse((q) => { if ((q as THREE.Mesh).isMesh && q.castShadow) this.cast.push(q); }); this.root.visible = false; o.h.scene.add(this.root);
  }
  get alive(): boolean { return this.mode !== 'off' && this.mode !== 'dead' && this.mode !== 'soul'; }
  get rad(): number { return RAD[this.kind]; }
  off(): void { if (this.mode === 'soul') this.dress(); this.mode = 'off'; this.root.visible = false; }
  // ── 結局：外殼掉下來，裡面的人變成光飛走 ──
  private glow: Glow | null = null; private shell: { o: THREE.Object3D; p: THREE.Object3D; pos: THREE.Vector3; q: THREE.Quaternion; s: THREE.Vector3; v: number; to: number }[] = []; private hid: THREE.Object3D[] = []; private go = 0; private bare_ = false; private flat: Pose = FALL;
  /** 倒在地上不動，手指還在打字 */
  lay(x: number, z: number, f: number): void { this.reset(x, z, f); this.mode = 'soul'; this.go = 0; this.bare_ = false; this.flat = Math.random() < 0.5 ? FALL : FALLB; this.cur = this.flat; this.glow ??= new Glow(this.rigs[0].root); this.glow.set(0); if (this.scr) this.scr.color.setScalar(0.012); }
  /** 六點了：放他走 */
  release(d: number): void { if (this.mode === 'soul' && !this.go) { this.go = 1; this.t = -d; } }
  get gone(): boolean { return this.mode !== 'soul' || (this.go > 0 && this.t > 8.5); }
  private strip(): void {
    this.bare_ = true; const L: THREE.Object3D[] = this.kind === 'tv' ? [this.scr ? (this.rigs[0].bone('Neck').children.find((c) => c.type === 'Group') as THREE.Object3D) : null].filter((o): o is THREE.Object3D => !!o) : this.kind === 'arms' ? this.arms.map((q) => q.a) : this.lid?.parent ? [this.lid.parent] : [];
    this.root.updateMatrixWorld(true); for (const o of L) { this.shell.push({ o, p: o.parent!, pos: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone(), v: 0.6, to: this.kind === 'arms' ? 0.05 : 0.16 }); this.o.h.scene.attach(o); } if (this.kind === 'tv') { this.rigs[0].bone('Head').scale.setScalar(1); this.rigs[0].model.traverse((q) => { if ((q as THREE.Mesh).isMesh && !q.visible && /hair|eye|lash|brow/i.test(q.name)) { q.visible = true; this.hid.push(q); } }); }
    const at = { x: this.x, y: 0.4, z: this.z }; this.o.h.au.play(this.kind === 'arms' ? 'cloth' : 'metal', { at, v: 0.8, r: rnd(0.8, 1.1) }); this.o.h.au.play('thud', { at, v: 0.7, r: 1.3, delay: 0.25 });
  }
  /** 收好，下一次重新打還要用 */
  private dress(): void { for (const s of this.shell) { s.p.add(s.o); s.o.position.copy(s.pos); s.o.quaternion.copy(s.q); s.o.scale.copy(s.s); s.o.visible = true; } this.shell = []; for (const q of this.hid) q.visible = false; this.hid = []; if (this.kind === 'tv') this.rigs[0].bone('Head').scale.setScalar(0.001); this.glow?.set(0); this.rigs[0].root.visible = true; }
  private float(dt: number, on: boolean): void {
    const t = this.t, r = this.rigs[0]; if (this.go && t > 0 && !this.bare_) this.strip(); for (const s of this.shell) { const p = s.o.position; if (p.y > s.to) { s.v += 9.8 * dt; p.y = Math.max(s.to, p.y - s.v * dt); s.o.rotation.x += dt * s.v * 0.9; s.o.rotation.z += dt * s.v * 0.5; } }
    const k = this.go ? clamp(t / 2.0, 0, 1) : 0, u = this.go ? Math.max(0, t - 1.3) : 0, w = clamp(u / 2.4, 0, 1), e = w * w * (3 - 2 * w); this.y = 0.10 * u * u + 0.16 * u; this.cur = mix(this.cur, e > 0 ? mix(this.flat, FLOAT(this.t + this.ph), e) : this.flat, 1 - Math.exp(-dt * 8)); r.root.visible = on && this.y < 13; if (!r.root.visible) return; r.apply(this.cur, k > 0 ? 0 : this.t * 2.2); this.glow!.set(k, 1 - clamp((this.y - 7) / 5, 0, 1)); this.root.position.set(this.x, this.y, this.z); this.root.rotation.y = this.face + e * u * 0.12;
  }
  private reset(x: number, z: number, f: number): void { for (const r of this.rigs) r.clean(); this.x = x; this.z = z; push(this as { x: number; z: number }, this.rad); this.face = f; this.hp = HP[this.kind]; this.t = 0; this.cool = 0.6; this.y = 0; this.vy = 0; this.stuck = 0; this.sx = x; this.sz = z; this.dead = 0; this.broke = false; this.open = 0; this.printT = rnd(4, 7); this.look = 0; this.rush = 1; this.root.visible = true; this.root.scale.setScalar(1); if (this.scr) this.scr.color.setScalar(0.55); this.cur = IDLE; }
  /** 離你還遠的時候跑多快（倍率） */
  rush = 1;
  /** 背對著你站著，插卡或靠近才會動 */
  stand(x: number, z: number, f: number): void { this.reset(x, z, f); this.mode = 'idle'; if (this.scr) this.scr.color.setScalar(0.02); }
  wake(d = 0): void { if (this.mode !== 'idle') return; this.t = -d; this.look = 1; }
  /** 從上面跳下來 */
  drop(x: number, z: number, y: number): void { this.reset(x, z, Math.atan2(this.o.h.player.p.x - x, this.o.h.player.p.z - z)); this.mode = 'drop'; this.y = y; this.vy = -1; this.o.h.au.play('metal', { at: { x, y, z }, v: 0.7, r: 0.8 }); }
  /** 印出來的 */
  slideOut(x: number, z: number, f: number): void { this.reset(x, z, f); this.mode = 'drop'; this.y = 0.5; this.vy = 1.5; this.o.h.au.play('paper', { at: { x, y: 0.6, z }, v: 1.2, r: 0.8 }); }
  hits(a: Aim): Hit { let b: Hit = { k: 0, t: 99, hit: () => {} }; for (const r of this.rigs) { const q = a.body(r); if (q.k && q.t < b.t) b = q; } if (this.kind === 'copier') { const q = a.point(new V(this.x, 0.75, this.z), 0.36); if (q.k && q.t < b.t) b = { ...q, hit: () => {} }; } if (this.kind === 'tv' && !b.k) { const q = a.point(this.rigs[0].bone('Neck').getWorldPosition(new V()).add(new V(0, 0.18, 0)), 0.24); if (q.k) { const r = this.rigs[0], h = r.bone('Neck').getWorldPosition(new V()); b = { k: 2, t: q.t, hit: () => { r.strike(h.sub(this.o.h.cam.position).normalize(), 'head', 0, 1); } }; } } return b.t === 99 ? { k: 0, t: 0, hit: () => {} } : b; }
  hurt(k: number): void {
    if (!this.alive) return; const { h } = this.o, at = { x: this.x, y: 1.2, z: this.z }; if (this.mode === 'idle') { this.mode = 'walk'; if (this.scr) this.scr.color.setScalar(0.55); } this.hp -= k;
    if (this.kind === 'tv' && k >= 1.2) { h.au.play('glass0', { at, v: 0.5, r: rnd(1.2, 1.5) }); h.au.play('spark', { at, v: 0.5, r: 1.4 }).stop(0.2); if (this.hp > 0 && this.tex) setFace(this.tex, 3); } else if (this.kind === 'copier') h.au.play('metal', { at, v: 0.5, r: rnd(1.1, 1.4) }); else if (this.kind === 'mini') h.au.play('page', { at, v: 0.9, r: 1.3 }); else h.au.play('soft' + Math.floor(rnd(0, 3)), { at, v: 0.8 });
    if (this.hp <= 0) { this.mode = 'dead'; this.t = 0; h.au.play(this.kind === 'mini' ? 'paper' : 'soft0', { at, v: 1.2, r: 0.7, delay: this.kind === 'mini' ? 0 : 0.45 }); if (this.kind === 'tv' || this.kind === 'copier') { h.au.play('glass1', { at, v: 0.8, r: 1.1 }); h.au.play('pdown', { at, v: 0.7, r: 1.5 }); } if (this.kind === 'arms') h.au.play('groan4', { at, v: 0.9, r: 0.8 }); if (this.kind === 'blob') { h.au.play('scream', { at, v: 1.0, r: 0.6 }); h.au.play('plank', { at, v: 1.4, r: 0.6 }); h.shake = Math.max(h.shake, 0.4); } return; }
    if (this.kind !== 'blob' && this.kind !== 'copier' && (k > 1.4 || Math.random() < 0.34) && this.mode === 'walk') { this.mode = 'hit'; this.t = 0; }
    if (Math.random() < 0.3) h.au.play('groan' + (3 + Math.floor(rnd(0, 3))), { at, v: 0.6, r: this.kind === 'blob' ? 0.6 : 0.9 });
  }
  private bite(d: number, reach: number, c: number): void { const { h } = this.o; if (d < reach && this.cool <= 0 && !h.gone && !h.busy) { this.cool = c; h.hurt(this.x, this.z); if (this.kind === 'mini') this.hurt(9); } }
  update(dt: number, peers: Mob[]): void {
    if (this.mode === 'off') return; if (this.mode === 'soul') { this.t += dt; this.root.visible = true; this.float(dt, true); return; } const { h } = this.o, K = this.kind, p = h.player.p, dx = p.x - this.x, dz = p.z - this.z, d = Math.hypot(dx, dz) || 1; this.t += dt; this.cool -= dt; let sp = 0, tgt: Pose = this.cur, rate = 9;
    if (this.mode === 'idle') { tgt = IDLE; if (d < 1.5 && !this.look) this.wake(0); if (this.look && this.t > 0) { this.mode = 'walk'; this.t = 0; if (this.scr) this.scr.color.setScalar(0.55); h.au.play(K === 'tv' ? 'interf' : 'groan2', { at: { x: this.x, y: 1.5, z: this.z }, v: 0.9, r: K === 'tv' ? 1.2 : 0.7 }).stop(1.2); } }
    else if (this.mode === 'drop') { tgt = this.y > 0 ? P({ ...step(this.ph, 0.7), thigh: [0.7, 0.3], knee: [1.0, 0.7] }) : K === 'copier' ? CRAWL(0, 0) : LAND; rate = 14; if (this.y > 0) { this.vy -= 13 * dt; this.y += this.vy * dt; if (this.y <= 0) { this.y = 0; this.t = 0; const at = { x: this.x, y: 0.2, z: this.z }; if (K !== 'mini') { h.au.play('thud', { at, v: K === 'blob' ? 2 : 1.2, r: K === 'blob' ? 0.6 : 0.9 }); if (d < 6) h.shake = Math.max(h.shake, K === 'blob' ? 0.6 : 0.2); } } } else if (this.t > (K === 'mini' ? 0.15 : 0.5)) this.mode = 'walk'; }
    else if (this.mode === 'hit') { tgt = HITP; if (this.t > 0.32) this.mode = 'walk'; }
    else if (this.mode === 'stun') { tgt = P({ ...step(this.ph, 0.1), torso: [0.5, 0, 0], head: [0.4, 0, 0] }); if (this.t > 2.2) this.mode = 'walk'; }
    else if (this.mode === 'wind') { tgt = P({ ...step(this.ph, 1), torso: [-0.15, 0, 0], handL: [0.4, 1.6, 0.25], handR: [-0.4, 1.6, 0.25] }); this.spin += dt * (2 + this.t * 9); if (this.t > 1.25) { this.mode = 'dash'; this.t = 0; this.dir.set(dx / d, 0, dz / d); h.au.play('scream', { at: { x: this.x, y: 1.4, z: this.z }, v: 0.9, r: 0.55 }); } }
    else if (this.mode === 'dash') { this.spin += dt * 13; sp = 5.6; const o = { x: this.x, z: this.z }; this.x += this.dir.x * sp * dt; this.z += this.dir.z * sp * dt; const w = { x: this.x, z: this.z }; push(this as { x: number; z: number }, this.rad); this.ph += dt * 16; tgt = P({ ...step(this.ph, 1), handL: [0.55, 1.25, 0.35], handR: [-0.55, 1.25, 0.35] }); this.bite(d, 1.35, 1.5); if ((this.x - o.x) * this.dir.x + (this.z - o.z) * this.dir.z < sp * dt * 0.4 && Math.hypot(w.x - this.x, w.z - this.z) > 0.01) { this.mode = 'stun'; this.t = 0; h.au.play('plank', { at: { x: this.x, y: 1, z: this.z }, v: 1.6, r: 0.6 }); h.au.play('thud', { at: { x: this.x, y: 1, z: this.z }, v: 2, r: 0.6 }); h.shake = Math.max(h.shake, 0.6); } else if (this.t > 1.6) { this.mode = 'walk'; this.cool = Math.max(this.cool, 1); } }
    else if (this.mode === 'spit') { tgt = CRAWL(this.ph, 0); tgt.head = [-1.25, clamp(ang(Math.atan2(dx, dz) - this.face), -0.8, 0.8), 0]; const o = this.t; this.face += clamp(ang(Math.atan2(dx, dz) - this.face), -3 * dt, 3 * dt); for (let k = 0; k < 4; k++) { const q = 0.75 + k * 0.17; if (o >= q && o - dt < q) { const y0 = 0.95, s = 8.5, a = Math.atan2(dx, dz) + rnd(-0.07, 0.07); this.o.paper(this.x + Math.sin(this.face) * 0.4, y0, this.z + Math.cos(this.face) * 0.4, Math.sin(a) * s, (1.15 - y0) / (d / s) * 0.9, Math.cos(a) * s); } } if (o > 1.8) { this.mode = 'walk'; this.cool = rnd(2.2, 3.4); } }
    else if (this.mode === 'dead') { const b = this.rigs[0].back; rate = b ? 7.5 : 6; tgt = K === 'copier' ? P({ ...CRAWL(0, 0), hip: [0, -0.72, -0.1], pelvis: [1.4, 0, 0.1], handL: [0.6, 0.06, 0.3], handR: [-0.6, 0.06, 0.4], head: [-0.2, 0.4, 0] }) : b ? FALLB : this.t < 0.5 ? P({ hip: [0, -0.46, 0], torso: [0.5, 0.2, 0], head: [0.5, 0, 0.2], thigh: [0.25, 0.1], knee: [1.65, 1.5], foot: [1, 1] }) : FALL; if (this.scr) this.scr.color.setScalar(Math.random() < 0.3 && this.t < 0.8 ? 0.5 : 0.012); if (this.t > (K === 'mini' ? 1.2 : 6)) { this.dead += dt; if (this.dead > 0.8) { this.off(); return; } this.y = -this.dead * 0.5; } }
    if (this.mode === 'walk') {
      if (d < 6 && K === 'copier' || d < 1.6 || Math.hypot(this.x - this.sx, this.z - this.sz) > 0.6) { this.stuck = 0; this.sx = this.x; this.sz = this.z; } else this.stuck += dt;
      const vis = d < 14 && sees({ x: this.x, y: 1.3, z: this.z }, { x: p.x, y: 1.3, z: p.z }); if ((this.nav -= dt) < 0) { this.nav = 0.2 + Math.random() * 0.08; const q = d < 1.6 ? new V(dx, 0, dz).normalize() : route(this, p); if (q) this.dir.copy(q); if (Math.random() < 0.10) this.strafe *= -1; }
      sp = SPEED[K] * (this.cool > 0.9 ? 0.15 : 1) * (d > 4.5 ? this.rush : 1); const mv = tv.copy(this.dir); if (K === 'arms' && vis && d > 2.5) { const q = this.strafe * 0.65; mv.set(this.dir.x - this.dir.z * q, 0, this.dir.z + this.dir.x * q).normalize(); }   // 左右閃著衝過來
      if (K === 'copier') { if (vis && d < 9 && this.cool <= 0 && !h.gone) { this.mode = 'spit'; this.t = 0; h.au.play('gen', { at: { x: this.x, y: 0.8, z: this.z }, v: 0.8, r: 2.2 }).stop(1.6); } else if (vis && d < 4.5) sp = 0; if ((this.printT -= dt) < 0) { this.printT = rnd(8, 11); this.o.print(this.x + Math.sin(this.face) * 0.7, this.z + Math.cos(this.face) * 0.7, this.face); } }
      if (K === 'blob') { this.spin += dt * 0.7; if (vis && d > 2 && d < 9 && this.cool <= 0 && this.t > 2.5 && !h.gone) { this.mode = 'wind'; this.t = 0; h.au.play('v_m3', { at: { x: this.x, y: 1.5, z: this.z }, v: 1.6, r: 0.7 }); h.au.play('creak3', { at: { x: this.x, y: 1, z: this.z }, v: 1.5, r: 0.6 }); } }
      if (K !== 'copier') this.bite(d, K === 'blob' ? 1.35 : K === 'mini' ? 0.7 : 0.85, K === 'mini' ? 1.3 : 1.7);
      if (!h.gone) { this.x += mv.x * sp * dt; this.z += mv.z * sp * dt; for (const q of peers) if (q !== this && q.alive && q.mode !== 'idle' && q.y < 0.5) { const ex = this.x - q.x, ez = this.z - q.z, l = Math.hypot(ex, ez) || 1, m = this.rad + q.rad + 0.16; if (l < m) { const k = Math.min(m - l, 2.5 * dt); this.x += (ex / l) * k - (ez / l) * dt * 0.7; this.z += (ez / l) * k + (ex / l) * dt * 0.7; } } if (d < this.rad + 0.35) { this.x -= (dx / d) * 2 * dt; this.z -= (dz / d) * 2 * dt; } push(this as { x: number; z: number }, this.rad); }
      const wf = sp && !(vis && d < 4) ? Math.atan2(this.dir.x, this.dir.z) : Math.atan2(dx, dz); this.face += clamp(ang(wf - this.face), -7 * dt, 7 * dt); const o = this.ph; this.ph += sp * dt * (K === 'mini' ? 4.6 : 2.9); if (Math.sign(Math.sin(o)) !== Math.sign(Math.sin(this.ph))) h.au.play(K === 'mini' ? 'page' : 'step' + Math.floor(rnd(0, 5)), { ref: 3.2, at: { x: this.x, y: 0.1, z: this.z }, v: K === 'mini' ? 0.4 : K === 'blob' ? 1.3 : 0.8, r: K === 'copier' ? 1.3 : K === 'mini' ? 1.6 : 0.85 });
      const s = Math.sin(this.ph), near = clamp(1.8 - d * 0.35, 0.2, 1); rate = 11;
      tgt = K === 'copier' ? CRAWL(this.ph, sp ? 1 : 0) : K === 'arms' ? P({ ...step(this.ph, near), hip: [0, -0.14, 0], torso: [0.62, s * 0.12, 0], head: [-0.45, 0, s * 0.12], thigh: [0.25 + s * 0.65, 0.25 - s * 0.65], knee: [0.6 + Math.max(0, Math.cos(this.ph)) * 0.7, 0.6 + Math.max(0, -Math.cos(this.ph)) * 0.7], handL: [0.20, 1.05 + near * 0.2, 0.62], handR: [-0.20, 1.05 + near * 0.2, 0.62], curl: 0.55 }) : K === 'blob' ? P({ ...step(this.ph, 0.5), handL: [0.34, 1.32 + Math.sin(this.ph * 0.7) * 0.12, 0.46], handR: [-0.34, 1.32 - Math.sin(this.ph * 0.7) * 0.12, 0.46], curl: 0.15 }) : K === 'mini' ? P({ ...step(this.ph, 0.6), handL: [0.55, 1.35 + s * 0.25, 0.02], handR: [-0.55, 1.35 - s * 0.25, 0.02], torso: [0.1, 0, s * 0.12], curl: 0.05 }) : P({ ...step(this.ph, near), handL: [0.17, 1.30 + s * 0.05, 0.56], handR: [-0.17, 1.30 - s * 0.05, 0.56], torso: [0.20, -s * 0.12, 0], thigh: [s * 0.62, -s * 0.62], curl: 0.15 });
      if ((this.snd -= dt) < 0) { const at = { x: this.x, y: 1.4, z: this.z }; this.snd = K === 'arms' ? rnd(1.2, 2) : rnd(3, 6); if (K === 'arms') h.au.play('type1', { at, v: 0.9, r: 1.35, offset: rnd(0, 3) }).stop(rnd(0.7, 1.2)); else if (K === 'tv') h.au.play(Math.random() < 0.5 ? 'static' : 'interf', { at, v: 0.35, r: rnd(0.7, 1.2) }).stop(0.7); else if (K === 'copier') h.au.play('gen', { at, v: 0.3, r: 1.8 }).stop(0.8); else if (K === 'blob') h.au.play(['v_m1', 'v_m4', 'groan2', 'v_m2'][Math.floor(rnd(0, 4))], { at, v: 1.0, r: 0.75 }); }
    }
    if (K === 'blob') for (const r of this.rigs) { this.rigs[0].push.addScaledVector(r.push, r === this.rigs[0] ? 0 : 1); if (r !== this.rigs[0]) r.push.set(0, 0, 0); } if (K === 'blob' || K === 'copier') this.rigs[0].push.multiplyScalar(0.55); if (this.mode !== 'drop') slide(this, this.rigs[0], dt, this.rad);
    this.cur = mix(this.cur, tgt, 1 - Math.exp(-dt * rate)); const on = this.o.on(this.x, this.z); this.root.visible = on; if (!on) return;
    if ((d < 6.5 && K !== 'mini') !== this.sh) { this.sh = !this.sh; for (const q of this.cast) q.castShadow = this.sh; }
    this.root.position.set(this.x, this.y, this.z); this.root.rotation.y = K === 'blob' ? this.spin : this.face;
    if (K === 'blob') { const tb = this.root.getObjectByName('tab')!; if (this.mode === 'dead') { tb.position.y = lerp(tb.position.y, 0.10, 1 - Math.exp(-dt * 5)); tb.rotation.x = lerp(tb.rotation.x, 0.12, 1 - Math.exp(-dt * 5)); } else { tb.position.y = 0.99 + Math.sin(this.ph * 2) * 0.012; tb.rotation.x = Math.sin(this.ph) * 0.03; } } this.rigs.forEach((r, i) => r.apply(K === 'blob' && this.mode !== 'dead' ? { ...this.cur, thigh: i % 2 ? [this.cur.thigh[1], this.cur.thigh[0]] : this.cur.thigh, knee: i % 2 ? [this.cur.knee[1], this.cur.knee[0]] : this.cur.knee } : this.cur, K === 'arms' ? this.t * 3 : 0));
    if (this.tex && this.mode !== 'dead' && this.mode !== 'idle') { if ((this.faceT -= dt) < 0) { const red = d < 4; this.faceT = red ? rnd(0.1, 0.35) : rnd(0.25, 1.1); setFace(this.tex, red && Math.random() < 0.7 ? 7 : Math.floor(rnd(0, 7.99))); } }
    if (this.arms.length) { const T = this.t, live = this.mode === 'dead' ? 0 : this.mode === 'idle' ? 0.12 : 1; for (const [i, q] of this.arms.entries()) { const w = Math.sin(T * 5.5 + i * 1.7) * live, y = Math.sin(T * 27 + i * 2.1) * live; q.a.quaternion.copy(q.a.userData.q as THREE.Quaternion).multiply(eq.setFromEuler(eu.set(-0.35 - q.k * 0.12 + w * 0.36 - live * (1.15 - q.k * 0.62), q.s * (0.2 + w * 0.15), q.s * (1.25 - q.k * 0.22 + w * 0.25) * (0.35 + live * 0.65)))); q.e.rotation.set(-0.35 - live * (0.75 + y * 0.10 + w * 0.25), 0, -q.s * 0.35 * live); } }
    if (this.lid) { this.open = lerp(this.open, this.mode === 'spit' ? 1 : 0, 1 - Math.exp(-dt * 7)); this.lid.rotation.x = -this.open * 1.05; this.bar!.visible = this.mode === 'spit' || (this.mode === 'walk' && this.printT < 1.2); this.bar!.position.x = Math.sin(this.t * 5) * 0.23; }
  }
}
const tv = new V(), eq = new THREE.Quaternion(), eu = new THREE.Euler();
