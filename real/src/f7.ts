import { stick } from './audio';
// 7F 檔案室與機房：全黑、自己彈出來的抽屜、真的阿昱、撐到備用電力恢復
import { cardMesh } from './cards';
import { aim, slide } from './shot';
import * as THREE from 'three';
import { Lead, thru } from './lead';
import { Rig, P, mix, type Pose } from './rig';
import { push, sees, route, doors9, ammo, type Level, riding } from './level';
import { show, FORM, CARD3, BOOK } from './docs';
import { Door, FALL, FALLB, ang, step, type Floor, type Host } from './f9';
import type { Extra } from './save';

const V = THREE.Vector3, rnd = (a: number, b: number) => a + Math.random() * (b - a), clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
type Gen = Generator<number>;
const A = '阿昱', Y = '小穎';
const sph = new THREE.Sphere(), tmp = new V();
/** 手電筒有沒有照到那個位置（用視線方向算，近距離才準） */
const shine = (h: Host, x: number, y: number, z: number, max: number, cos: number): boolean => { if (!h.torchOn) return false; const c = h.cam.position, to = new V(x - c.x, y - c.y, z - c.z), d = to.length(); return d < max && to.normalize().dot(new V(0, 0, -1).applyQuaternion(h.cam.quaternion)) > cos; };
const LIFT = 72;   // 要撐幾秒
const TUCK = P({ hip: [0, -0.18, 0], torso: [0.7, 0, 0], head: [0.5, 0, 0], thigh: [0.9, 0.9], knee: [1.4, 1.4], handL: [0.12, 1.02, 0.18], handR: [-0.12, 1.0, 0.18], curl: 0.8 });
const SITF = P({ hip: [0, -0.73, 0], pelvis: [-0.12, 0, 0], torso: [0.30, 0, 0], head: [0.62, 0.05, 0.05], thigh: [2.41, 1.70], open: [0.14, 0.20], knee: [1.88, 0.40], foot: [0, -1.10], handL: [0.18, 0.525, 0.25], handR: [-0.29, 0.09, 0.26], curl: 0.45 });
const LOOK = P({ ...SITF, torso: [0.12, 0, 0], head: [-0.10, 0, 0.06] });
const POINT = P({ ...LOOK, handR: [-0.20, 0.60, 0.66], curl: 0.25 });

/** 從抽屜伸出來的手：被手電筒照到會縮回去 */
class Trap {
  k = 0; st: 'wait' | 'out' | 'back' = 'wait'; t = 0; cool = 0; private g = new THREE.Group(); private hole: THREE.Mesh;
  constructor(readonly x: number, readonly z: number, readonly n: number, root: THREE.Group, private h: Host) {
    const cm = new THREE.MeshStandardMaterial({ color: 0xa8a294, roughness: 0.6, emissive: 0x9aa39c, emissiveIntensity: 0.035 }), dk = new THREE.MeshStandardMaterial({ color: 0x3c3a35, roughness: 0.9 }), pp = new THREE.MeshStandardMaterial({ color: 0xb9b09a, roughness: 0.95, emissive: 0xb9b09a, emissiveIntensity: 0.03 }), box = (w: number, hh: number, d: number, x0: number, y0: number, z0: number, m: THREE.Material) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), m); o.position.set(x0, y0, z0); o.castShadow = o.receiveShadow = true; this.g.add(o); return o; };
    box(0.02, 0.30, 0.43, 0, 0, 0, cm); box(0.42, 0.24, 0.008, -0.21, -0.02, 0.205, dk); box(0.42, 0.24, 0.008, -0.21, -0.02, -0.205, dk); box(0.42, 0.008, 0.41, -0.21, -0.14, 0, dk); box(0.02, 0.018, 0.13, 0.018, 0.08, 0, dk);
    for (let i = 0; i < 9; i++) box(0.006 + (i % 3) * 0.006, 0.19 + ((i * 7) % 5) * 0.008, 0.36, -0.05 - i * 0.036, -0.035, 0, i % 4 === 1 ? dk : pp).rotation.z = 0.12 - (i % 3) * 0.05;   // 一疊卷宗
    this.g.position.set(x, 1.14, z); this.g.rotation.y = n > 0 ? 0 : Math.PI; this.hole = new THREE.Mesh(new THREE.PlaneGeometry(0.43, 0.30), new THREE.MeshBasicMaterial({ color: 0x000000 })); this.hole.position.set(x + n * 0.034, 1.14, z); this.hole.rotation.y = n > 0 ? Math.PI / 2 : -Math.PI / 2; root.add(this.g, this.hole); this.reset();
  }
  reset(): void { this.k = 0; this.st = 'wait'; this.cool = 0; this.g.visible = this.hole.visible = false; }
  get live(): boolean { return this.st !== 'wait'; }
  /** 走過去時抽屜自己彈出來，過一會兒再自己關上。只嚇人，不會受傷 */
  update(dt: number): void {
    const { h } = this, p = h.player.p, nx = (p.x - this.x) * this.n, dz = Math.abs(p.z - this.z), at = { x: this.x, y: 1.1, z: this.z }; this.t += dt; this.cool -= dt;
    if (this.st === 'wait') { if (this.cool < 0 && !h.busy && !h.gone && nx > 0 && nx < 1.5 && dz < 1.05) { this.st = 'out'; this.t = 0; this.g.visible = this.hole.visible = true; h.au.play('drawer', { at, v: 1.9, r: 1.0 }); h.au.play('metal', { at, v: 0.8, r: 0.8 }); h.au.play('thud', { at, v: 0.9, r: 1.3 }); h.shake = Math.max(h.shake, 0.28); } return; }
    if (this.st === 'out') { this.k = Math.min(1, this.k + dt / 0.09); if (this.t > 2.2 && Math.hypot(nx, dz) > 1.3) { this.st = 'back'; this.t = 0; h.au.play('slide', { at, v: 0.7, r: 1.5 }).stop(0.7); h.au.play('drawer', { at, v: 0.9, r: 0.9, delay: 0.55 }); } }
    else { this.k = Math.max(0, this.k - dt / 0.7); if (this.k === 0) { this.st = 'wait'; this.cool = rnd(25, 40); this.g.visible = this.hole.visible = false; } }
    this.g.position.x = this.x + this.n * (0.38 * this.k + (this.st === 'out' ? Math.sin(this.t * 60) * 0.012 * Math.exp(-this.t * 9) : 0));
  }
}

/** 從螢幕裡爬出來的姿勢：身體橫著，k＝出來多少，w＝兩手輪流往前抓 */
const OUT = (k: number, w: number): Pose => P({ hip: [0, 0.02, 0], pelvis: [1.32, 0, w * 0.06], torso: [0.10 - k * 0.10, w * 0.12, 0], head: [-0.75 - k * 0.35, 0, w * 0.12], thigh: [-1.30 + w * 0.10, -1.22 - w * 0.10], knee: [0.12, 0.2], foot: [0.9, 0.9], handL: [0.24, 1.02 - k * 0.22 + w * 0.06, 1.02 + w * 0.10], handR: [-0.24, 1.02 - k * 0.22 - w * 0.06, 1.02 - w * 0.10], curl: 0.35 + w * 0.2 });
/** 歸檔者：從櫃子裡爬出來的人。怕光，照著他就走得很慢 */
export class Filer {
  mode: 'off' | 'climb' | 'rise' | 'walk' | 'hit' | 'dead' = 'off'; /** 從牆上的螢幕爬出來：牆上的點、朝外的方向、身體出來多少（公尺，負的＝還在裡面）、離地多高 */ private wall = { x: 0, z: 0, nx: 0, nz: 0 }; s = 9; y = 0; x = 0; z = 0; face = 0; hp = 3; t = 0; ph = Math.random() * 6; cool = 0; private cur: Pose = TUCK; private dir = new V(); private nav = 0; private g = rnd(2, 5); private shy = 0; rate = 1;
  constructor(readonly rig: Rig, private h: Host) { rig.root.visible = false; }
  spawn(x: number, z: number, snd = 'drawer'): void { this.rig.clean(); this.s = 9; this.y = 0; this.x = x; this.z = z; this.mode = 'rise'; this.t = 0; this.hp = 2; this.cool = 0; this.cur = P({ ...TUCK, hip: [0, -0.62, 0] }); this.face = Math.atan2(this.h.player.p.x - x, this.h.player.p.z - z); this.rig.root.visible = true; this.h.au.play(snd, { at: { x, y: 0.8, z }, v: 1.4, r: 0.6 }); this.h.au.play('groan2', { at: { x, y: 1.2, z }, v: 0.9, r: 0.85, delay: 0.3 }); }
  /** 從黑掉的螢幕裡爬出來：手先伸出來，再來是頭，最後整個人摔到地上 */
  climb(x: number, z: number, nx: number, nz: number): void { this.spawn(x, z, 'interf'); this.mode = 'climb'; this.wall = { x, z, nx, nz }; this.face = Math.atan2(nx, nz); this.s = -1.4; this.y = 0.26; this.cur = OUT(0, 0); this.at_(); }
  private at_(): void { const w = this.wall; this.x = w.x + w.nx * this.s; this.z = w.z + w.nz * this.s; }
  /** 還在螢幕裡，打不到 */
  get inside(): boolean { return this.mode === 'climb' && this.s < -0.35; }
  off(): void { this.mode = 'off'; this.rig.root.visible = false; }
  hurt(k: number): void { this.hp -= k; const up = this.mode === 'climb'; const at = stick(this, 1.2); this.h.au.play('soft' + Math.floor(rnd(0, 3)), { at }); this.h.au.play('groan' + (3 + Math.floor(rnd(0, 3))), { at, v: 0.7, r: 0.85 }); if (!up || this.hp <= 0) this.t = 0; if (this.hp <= 0) { this.mode = 'dead'; this.h.au.play('soft0', { at, v: 1.2, r: 0.7, delay: 0.55 }); } else if (!up) this.mode = 'hit'; }
  update(dt: number, peers: Filer[], on: boolean): void {
    if (this.mode === 'off') return; this.t += dt; const { h } = this, p = h.player.p, dx = p.x - this.x, dz = p.z - this.z, d = Math.hypot(dx, dz) || 1; let tgt: Pose = step(this.ph, 0.45), sp = 0;
    const lit = shine(h, this.x, 1.3, this.z, 7, 0.92) && sees(h.cam.position, { x: this.x, y: 1.4, z: this.z }); this.shy = lerp(this.shy, lit ? 1 : 0, 1 - Math.exp(-dt * 6));
    if (this.mode === 'climb') {
      const T = this.t, was = T - dt, au = (n: string, v: number, r: number) => h.au.play(n, { at: { x: this.wall.x + this.wall.nx * 0.35, y: 1.2, z: this.wall.z + this.wall.nz * 0.35, who: true } as { x: number; y: number; z: number }, v, r });
      // 一下一下往外拉，不是等速
      const pull = T < 0.5 ? T * 0.9 : 0.45 + (T - 0.5) * 0.82 + Math.sin((T - 0.5) * 7.5) * 0.06; if (T < 1.75) this.s = -1.4 + pull; else this.s = lerp(this.s, 0.95, 1 - Math.exp(-dt * 7)); if (was < 0.5 && T >= 0.5) au('creak1', 0.8, 0.8); if (was < 1.1 && T >= 1.1) au('cloth', 1, 0.6);
      if (T > 1.75) { this.y = Math.max(0, this.y - dt * (T - 1.7) * 5); tgt = P({ ...TUCK, hip: [0, -0.5, 0], handL: [0.24, 0.30, 0.42], handR: [-0.24, 0.30, 0.42] }); if (this.y === 0 && was < 2.12 && T >= 2.12) { h.au.play('thud', { at: stick(this, 0.1), v: 1.2, r: 0.9 }); if (d < 6) h.shake = Math.max(h.shake, 0.12); } } else tgt = OUT(clamp(T / 1.5, 0, 1), Math.sin(T * 7.5)); this.at_(); if (T > 2.45) { this.mode = 'rise'; this.t = 0.35; this.s = 9; this.y = 0; }
    }
    if (this.mode === 'dead' && this.s < 0.95) { this.s = Math.min(0.95, this.s + dt * 2.6); this.y = Math.max(0, this.y - dt * (0.4 + this.t * 5)); this.at_(); }   // 爬到一半被打死：整個人掉出來
    if (this.mode === 'rise') { tgt = this.t < 0.8 ? P({ ...TUCK, hip: [0, -0.5, 0] }) : step(this.ph, 0.3); if (this.t > 1.3) this.mode = 'walk'; }
    if (this.mode === 'hit') { tgt = P({ torso: [-0.03, 0, 0], head: [-0.1, 0, 0.1], thigh: [-0.1, 0.35], knee: [0.3, 0.4], hip: [0, -0.08, -0.06] }); if (this.t > 0.6) this.mode = 'walk'; }
    if (this.mode === 'dead') { tgt = this.rig.back ? (this.t < 0.10 ? this.cur : FALLB) : this.t < 0.55 ? P({ hip: [0, -0.46, 0], torso: [0.5, 0.2, 0], head: [0.5, 0, 0.2], thigh: [0.25, 0.1], knee: [1.65, 1.5], foot: [1, 1] }) : FALL; if (this.t > 9) { this.off(); return; } }
    if (this.mode === 'walk') {
      this.cool -= dt; sp = this.cool > 0 ? 0 : lerp(d < 2.2 ? 2.3 : 1.75, 0.5, this.shy) * this.rate; if ((this.nav -= dt) < 0) { this.nav = 0.2; const q = d < 1.4 ? new V(dx, 0, dz).normalize() : route(this, p); if (q) this.dir.copy(q); } if (d < 0.8 && this.cool <= 0 && !h.gone) { this.cool = 1.8; h.hurt(this.x, this.z); }
      if (!h.gone) { this.x += this.dir.x * sp * dt; this.z += this.dir.z * sp * dt; for (const q of peers) if (q !== this && (q.mode === 'walk' || q.mode === 'rise')) { const ex = this.x - q.x, ez = this.z - q.z, l = Math.hypot(ex, ez) || 1; if (l < 0.66) { this.x += (ex / l) * Math.min(0.66 - l, 2.5 * dt) - (ez / l) * dt * 0.8; this.z += (ez / l) * Math.min(0.66 - l, 2.5 * dt) + (ex / l) * dt * 0.8; } } push(this as { x: number; z: number }, 0.22); }
      this.face += clamp(ang(Math.atan2(sp ? this.dir.x : dx, sp ? this.dir.z : dz) - this.face), -5 * dt, 5 * dt); const o = this.ph; this.ph += sp * dt * 2.9; if (Math.sign(Math.sin(o)) !== Math.sign(Math.sin(this.ph))) h.au.play('step' + Math.floor(rnd(0, 5)), { ref: 3.2, at: stick(this, 0.1), v: 0.8, r: 0.8 });
      tgt = mix(step(this.ph, clamp(1.7 - d * 0.35, 0.3, 1)), P({ ...step(this.ph, 0.2), torso: [0.35, 0.3, 0], head: [0.35, 0.4, 0.1], handL: [0.06, 1.52, 0.30], handR: [-0.16, 1.44, 0.28] }), this.shy); if ((this.g -= dt) < 0) { this.g = rnd(3, 6); h.au.play(Math.random() < 0.5 ? 'breath3' : 'groan2', { at: stick(this, 1.5), v: 0.6, r: 0.8 }); }
    }
    if (this.s >= 0.95) slide(this, this.rig, dt); this.cur = mix(this.cur, tgt, 1 - Math.exp(-dt * (sp ? 11 : this.mode === 'climb' ? 9 : this.mode === 'dead' && this.rig.back ? 7.5 : 6))); this.rig.root.visible = on; if (on) { this.rig.apply(this.cur, this.mode === 'dead' && this.t > 1.4 ? this.t * 2.2 : 0);   /* 身體打不死：倒下以後手指還在打字 */ this.rig.root.position.set(this.x, this.y, this.z); this.rig.root.rotation.y = this.face; }
  }
}

/** 掛脖子的識別證：照胸口的實際形狀貼著走，綁在上半身的骨頭上 */
export function lanyard(r: Rig, dep: string, name: string): void {
  r.root.updateMatrixWorld(true); const pts: THREE.Vector3[] = [], v = new V(); r.root.traverse((o) => { const m = o as THREE.SkinnedMesh; if (!m.isMesh) return; const n = m.geometry.attributes.position.count; for (let i = 0; i < n; i++) { m.getVertexPosition(i, v); m.localToWorld(v); if (v.y > 0.95 && v.y < 1.50 && Math.abs(v.x) < 0.17 && v.z > -0.12) pts.push(v.clone()); } });
  const front = (x: number, y: number) => { for (let w = 0.020; w < 0.09; w += 0.012) { let z = -1; for (const p of pts) if (Math.abs(p.x - x) < w && Math.abs(p.y - y) < w) z = Math.max(z, p.z); if (z > -0.5 && (w > 0.03 || y > 1.4)) return z; } return 0.1; }, g = new THREE.Group(), sm = new THREE.MeshStandardMaterial({ color: 0x24272b, roughness: 0.85, envMapIntensity: 0.3, side: THREE.DoubleSide });
  const z0 = Math.max(front(0, 1.14), front(0, 1.10), front(0, 1.07)) + 0.009;
  for (const q of [-1, 1]) {   // 兩條帶子：從脖子兩側到胸口中間
    const N = 16, P: number[] = [], I: number[] = [], L: THREE.Vector3[] = []; for (let i = 0; i <= N; i++) { const t = i / N, x = q * lerp(0.066, 0.004, t ** 0.9), y = lerp(1.452, 1.156, t); L.push(new V(x, y, lerp(front(x, y) + 0.007, z0, t ** 6))); }
    for (let k = 0; k < 2; k++) for (let i = 1; i < N; i++) L[i].z = (L[i - 1].z + L[i].z * 2 + L[i + 1].z) / 4; L.forEach((p) => { P.push(p.x - 0.0062, p.y, p.z, p.x + 0.0062, p.y, p.z); }); for (let i = 0; i < N; i++) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); b.setIndex(I); b.computeVertexNormals(); g.add(new THREE.Mesh(b, sm));
  }
  const c = document.createElement('canvas'); c.width = 200; c.height = 300; const x = c.getContext('2d')!; x.fillStyle = '#e9ebe6'; x.fillRect(0, 0, 200, 300); x.fillStyle = '#1d5f4c'; x.fillRect(0, 0, 200, 58); x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = '600 30px "Noto Sans TC","Microsoft JhengHei",sans-serif'; x.fillText('創造AI', 100, 40); x.fillStyle = '#aab3b2'; x.fillRect(52, 78, 96, 108); x.fillStyle = '#4a5154'; x.beginPath(); x.arc(100, 118, 22, 0, 7); x.fill(); x.beginPath(); x.ellipse(100, 186, 38, 40, 0, Math.PI, 0); x.fill(); x.fillStyle = '#1c2022'; x.font = '600 38px "Noto Sans TC","Microsoft JhengHei",sans-serif'; x.fillText(name, 100, 236); x.font = '24px "Noto Sans TC","Microsoft JhengHei",sans-serif'; x.fillText(dep, 100, 274);
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; const y0 = 1.108, card = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.087, 0.003), [sm, sm, sm, sm, new THREE.MeshStandardMaterial({ map: tx, roughness: 0.35, envMapIntensity: 0.5 }), sm]), clip = new THREE.Mesh(new THREE.BoxGeometry(0.010, 0.022, 0.005), new THREE.MeshStandardMaterial({ color: 0x8d9296, roughness: 0.35, metalness: 0.8 })); card.position.set(0, y0, z0); clip.position.set(0, 1.158, z0); const tag = new THREE.Group(); tag.add(card, clip);   // 牌子掛得比較低，跟著肚子那節骨頭
  for (const q of [g, tag]) { q.traverse((o) => { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; }); r.root.add(q); } r.root.updateMatrixWorld(true); r.bone('Spine2').attach(g); r.bone('Spine').attach(tag);
}

/** 方框眼鏡和智慧錶（桓組長） */
export function specs(r: Rig): void {
  r.root.updateMatrixWorld(true); const bb = new THREE.Box3(), v = new V(); r.root.traverse((o) => { const m = o as THREE.SkinnedMesh; if (!m.isMesh || !/eyes|high-poly/i.test(m.name + (m.material as THREE.Material).name)) return; const n = m.geometry.attributes.position.count; for (let i = 0; i < n; i += 3) { m.getVertexPosition(i, v); m.localToWorld(v); bb.expandByPoint(v); } }); if (bb.isEmpty()) return;
  const c = bb.getCenter(new V()), half = Math.max((bb.max.x - bb.min.x) / 2 - 0.0125, 0.0305), g = new THREE.Group(), fm = new THREE.MeshStandardMaterial({ color: 0x0c0d0f, roughness: 0.35, metalness: 0.5, envMapIntensity: 0.8 }), gm = new THREE.MeshStandardMaterial({ color: 0xc9d6ea, transparent: true, opacity: 0.08, roughness: 0.04, metalness: 0.2, envMapIntensity: 1.3, depthWrite: false });
  // 上寬下窄的圓角方框，上緣比較粗
  const W = 0.0262, H = 0.0182, ring = (q: number): THREE.Vector3[] => { const L: THREE.Vector3[] = []; for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2, co = Math.cos(a), si = Math.sin(a), e = 0.62, x = Math.sign(co) * Math.abs(co) ** e * W, y = Math.sign(si) * Math.abs(si) ** e * H; L.push(new V(x * (y < 0 ? 0.90 : 1) + q * (y > 0 ? 0.0012 : 0), y, 0)); } return L; };
  for (const q of [-1, 1]) {
    const P = ring(q), cv = new THREE.CatmullRomCurve3(P, true), rim = new THREE.Mesh(new THREE.TubeGeometry(cv, 72, 0.00095, 7, true), fm), top = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(P.slice(2, 23)), 30, 0.0016, 7), fm), sh = new THREE.Shape(P.map((p) => new THREE.Vector2(p.x, p.y))), lens = new THREE.Mesh(new THREE.ShapeGeometry(sh), gm), arm = new THREE.Mesh(new THREE.BoxGeometry(0.0016, 0.0042, 0.108), fm), hinge = new THREE.Mesh(new THREE.BoxGeometry(0.0055, 0.0044, 0.0028), fm);
    const G = new THREE.Group(); G.add(rim, top, lens); G.position.x = q * (half + 0.0012); G.rotation.z = q * -0.04; g.add(G); hinge.position.set(q * (half + W + 0.004), 0.0105, -0.001); arm.position.set(q * (half + W + 0.0045), 0.0105, -0.054); arm.rotation.y = q * 0.05; g.add(hinge, arm);
  }
  const br = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new V(-(half - W + 0.003), 0.006, 0), new V(0, 0.0085, 0.0012), new V(half - W + 0.003, 0.006, 0)]), 10, 0.0012, 7), fm); g.add(br); g.traverse((o) => { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; }); g.position.set(c.x, c.y - 0.003, bb.max.z + 0.014); r.root.add(g);
  r.root.updateMatrixWorld(true); r.bone('Head').attach(g); watch(r);
}

/** 手錶：左手腕，照手臂的粗細套上去；round＝圓的指針錶，不然是方的智慧錶 */
export function watch(r: Rig, round = false): void {
  r.root.updateMatrixWorld(true); const v = new V();
  const hand = r.bone('LeftHand').getWorldPosition(new V()), fore = r.bone('LeftForeArm').getWorldPosition(new V()), ax = fore.clone().sub(hand).normalize(), at = hand.clone().addScaledVector(ax, 0.030), up = new V(0, 1, 0), side = new V().crossVectors(ax, up).normalize(), top = new V().crossVectors(side, ax).normalize(); let hw = 0.02, hh = 0.02, my = 0, ms = 0, n0 = 0; const near: [number, number][] = [];
  r.root.traverse((o) => { const m = o as THREE.SkinnedMesh; if (!m.isMesh || !m.isSkinnedMesh) return; const n = m.geometry.attributes.position.count; for (let i = 0; i < n; i++) { m.getVertexPosition(i, v); m.localToWorld(v); v.sub(at); if (Math.abs(v.dot(ax)) < 0.012 && v.length() < 0.07) { const a = v.dot(side), b = v.dot(top); near.push([a, b]); ms += a; my += b; n0++; } } });
  if (n0) { ms /= n0; my /= n0; hw = Math.max(...near.map(([a]) => Math.abs(a - ms))); hh = Math.max(...near.map(([, b]) => Math.abs(b - my))); at.addScaledVector(side, ms).addScaledVector(top, my); }
  const band = new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 0.7, envMapIntensity: 0.4 }), face = new THREE.MeshStandardMaterial({ color: round ? 0xd9dbd6 : 0x050608, roughness: 0.08, metalness: 0.3, envMapIntensity: 1.4 }), w = new THREE.Group(), e = new THREE.EllipseCurve(0, 0, hw + 0.0022, hh + 0.0022), pts = e.getPoints(40), pos: number[] = [], ix: number[] = []; pts.forEach((p, i) => { for (const [k, z] of [[0, -0.0105], [0.0022, -0.0105], [0.0022, 0.0105], [0, 0.0105]]) { const l = Math.hypot(p.x, p.y); pos.push(p.x * (1 + k / l), p.y * (1 + k / l), z); } if (i) for (let k = 0; k < 3; k++) { const a = (i - 1) * 4 + k, b = i * 4 + k; ix.push(a, b, a + 1, b, b + 1, a + 1); } });
  const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); bg.setIndex(ix); bg.computeVertexNormals(); band.side = THREE.DoubleSide; const bd = new THREE.Mesh(bg, band), cs = new THREE.Mesh(round ? new THREE.CylinderGeometry(0.0195, 0.0205, 0.009, 36) : new THREE.BoxGeometry(0.034, 0.009, 0.040), new THREE.MeshStandardMaterial({ color: round ? 0xb9bcbe : 0x1b1d20, roughness: 0.28, metalness: round ? 0.9 : 0.7, envMapIntensity: 0.9 })), sc = new THREE.Mesh(round ? new THREE.CylinderGeometry(0.0172, 0.0172, 0.0012, 36) : new THREE.BoxGeometry(0.030, 0.0012, 0.036), face); cs.position.y = hh + 0.0062; sc.position.y = hh + 0.0110; w.add(bd, cs, sc); w.traverse((o) => { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; });
  w.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, top, new V().crossVectors(side, top))); w.position.copy(at); if (round) for (const [l, a] of [[0.0085, 0.9], [0.0125, -2.1]]) { const nd = new THREE.Mesh(new THREE.BoxGeometry(0.0012, 0.0006, l), band); nd.position.set(Math.sin(a) * l * 0.45, hh + 0.0118, Math.cos(a) * l * 0.45); nd.rotation.y = a; w.add(nd); }
  r.root.add(w); r.root.updateMatrixWorld(true); r.bone('LeftForeArm').attach(w);
}

/** 眼鏡：照眼睛的實際位置擺，綁在頭骨上跟著動 */
export function glasses(r: Rig, clear = false): void {
  r.root.updateMatrixWorld(true); const bb = new THREE.Box3(), v = new V(); r.root.traverse((o) => { const m = o as THREE.SkinnedMesh; if (!m.isMesh || !/eyes|high-poly/i.test(m.name + (m.material as THREE.Material).name)) return; const n = m.geometry.attributes.position.count; for (let i = 0; i < n; i += 3) { m.getVertexPosition(i, v); m.localToWorld(v); bb.expandByPoint(v); } }); if (bb.isEmpty()) return;
  const c = bb.getCenter(new V()), half = Math.max((bb.max.x - bb.min.x) / 2 - 0.0125, 0.0305), g = new THREE.Group(), R = clear ? 0.0258 : 0.0256, w = clear ? 0.00145 : 0.00085 /* 透明粗框比較大、比較圓 */, fm = clear ? new THREE.MeshStandardMaterial({ color: 0xa9b2b3, roughness: 0.15, transparent: true, opacity: 0.5, envMapIntensity: 1.2 }) : new THREE.MeshStandardMaterial({ color: 0x35322f, roughness: 0.28, metalness: 0.9, envMapIntensity: 0.9 }), gm = new THREE.MeshStandardMaterial({ color: clear ? 0xdfe8ea : 0xc3b6e6, transparent: true, opacity: clear ? 0.05 : 0.12, roughness: 0.04, metalness: 0.2, envMapIntensity: 1.3, depthWrite: false });
  for (const q of [-1, 1]) { const rim = new THREE.Mesh(new THREE.TorusGeometry(R, w, 10, 44), fm), lens = new THREE.Mesh(new THREE.CircleGeometry(R - 0.0004, 36), gm), arm = new THREE.Mesh(new THREE.CylinderGeometry(w, w, 0.105, 8).rotateX(Math.PI / 2), fm); rim.position.x = lens.position.x = q * half; arm.position.set(q * (half + R + 0.0008), 0.007, -0.052); arm.rotation.y = q * 0.07; g.add(rim, lens, arm); }
  const br = new THREE.Mesh(new THREE.TorusGeometry(Math.max(half - R + 0.0007, 0.005), w, 8, 20, Math.PI), fm); br.scale.y = 0.55; br.position.set(0, 0.003, 0); g.add(br); g.traverse((o) => { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; }); g.position.set(c.x, c.y - 0.002, bb.max.z + 0.013); r.root.add(g); r.root.updateMatrixWorld(true); r.bone('Head').attach(g);
}

export class Floor7 implements Floor {
  readonly root = new THREE.Group(); live = false; burn = 0; fear = 0; readonly hold = null; readonly busy = false; readonly pl = [[18.3, 2.3, -4.5, 0], [6, 2.2, -9, 0], [11, 2.3, -10.75, 0], [15, 2.2, -12.7, 0], [10, 2.3, -14.8, 0]];
  private traps: Trap[] = []; private filers: Filer[] = []; private pool: Rig[] = []; private yu: Rig; private shade!: THREE.Mesh; private shadeK = 0; private yuCur: Pose = SITF; private yuT: Pose = SITF; private look = 0; private door: Door; private fire: Door; private card = false; private poke!: THREE.Mesh; private tried = false; private T = 0; private hold_ = 0; private wave = 0; private power = 0; private alarm = false; private fru = new THREE.Frustum(); private pm = new THREE.Matrix4(); private pm2 = new THREE.Matrix4(); private boxes: { m: THREE.Group; n: number; big: boolean; on: boolean; fall: number; fight: boolean }[] = []; private dropT = 12; private tubes: THREE.MeshStandardMaterial[]; private leds: THREE.MeshStandardMaterial[]; private horn = 0; private idle = 0; private gen: { stop(t?: number): void; gain: GainNode } | null = null; private kit: THREE.Group; private met = false; private pointed = false; private busy_ = false;
  constructor(private h: Host, private lv: Level, src: Record<string, THREE.Object3D>, heavyModel: THREE.Object3D) {
    const { scene, au } = h; scene.add(this.root); this.root.add(lv.root); lv.root.traverse((o) => { o.renderOrder = o.parent?.name === 'shell' || o.name === 'shell' ? 2 : 1; });
    const n0 = scene.children.length; const dusty = (s: THREE.Object3D) => { const r = new Rig(s); r.root.traverse((o) => { const m = o as THREE.SkinnedMesh; if (m.isMesh) { const c = (m.material as THREE.MeshStandardMaterial).clone(); c.color.multiply(new THREE.Color(0.62, 0.59, 0.53)); m.material = c; } }); r.root.visible = false; scene.add(r.root); return r; };   // 積了灰
    this.pool = [src.worker, src.suit, src.woman, src.worker, src.suit].map(dusty); this.filers = this.pool.map((r) => new Filer(r, h)); for (const f of this.filers) f.rate = 0.78; /* 機房很窄，走慢一點才來得及反應 */ this.yu = new Rig(src.yu); glasses(this.yu); watch(this.yu, true); scene.add(this.yu.root); this.yu.root.position.set(15.42, 0, -12.75); this.yu.root.rotation.y = -Math.PI / 2;
    this.door = new Door(h, 5.95, -7.5, 'x', 1, au, 2.96); this.fire = new Door(h, 17.65, -7.5, 'x', 1, au); for (const o of scene.children.slice(n0)) this.root.add(o);
    for (const [x, y, n] of [[14.02, 4.95, 1], [12.78, 4.0, -1], [11.42, 3.1, 1], [10.18, 3.6, -1], [8.82, 4.0, 1], [7.58, 2.1, -1]]) this.traps.push(new Trap(x, -y, n, this.root, h));
    const scr = (t: string, w: number, x: number, y: number, z: number, ry: number, dark = true) => { const c = document.createElement('canvas'), q = c.getContext('2d')!; c.width = 150 * t.length + 60; c.height = 210; q.font = '900 142px "Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.lineJoin = 'bevel'; for (let i = 0; i < 7; i++) { q.save(); q.translate(c.width / 2 + rnd(-4, 4), 105 + rnd(-4, 4)); q.rotate(rnd(-0.015, 0.015)); q.strokeStyle = dark ? `rgba(28,22,18,${rnd(0.35, 0.8)})` : `rgba(196,198,196,${rnd(0.3, 0.7)})`; q.lineWidth = rnd(0.8, 2.4); q.strokeText(t, 0, 0); q.restore(); } q.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 60; i++) { q.globalAlpha = rnd(0.2, 0.7); q.fillRect(rnd(0, c.width), rnd(0, 210), rnd(4, 40), rnd(1, 3)); }
      const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4; const m = new THREE.Mesh(new THREE.PlaneGeometry(w, (w * 210) / c.width), new THREE.MeshStandardMaterial({ map: tx, transparent: true, depthWrite: false, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, envMapIntensity: 0.1 })); m.position.set(x, y, z); m.rotation.y = ry; m.renderOrder = 4; m.receiveShadow = true; this.root.add(m); };
    const W = -Math.PI / 2, E = Math.PI / 2, S = 0; scr('別打卡', 0.9, 12.735, 1.62, -2.5, W); scr('它在聽', 0.9, 8.865, 1.5, -2.4, E); scr('別接電話', 1.05, 8.2, 1.7, -5.72, Math.PI); scr('我沒有打給你', 1.7, 5.075, 1.55, -5.4, E); for (const [i, y] of [9.75, 11.75, 13.75].entries()) scr(i === 1 ? '我沒有打給你' : ['別打卡', '', '它在聽'][i], i === 1 ? 0.95 : 0.8, 7.03, 1.5, -y, W, false); scr('我沒有打給你', 1.9, 11, 1.6, -15.385, S); scr('那天我真的在樓下等你', 2.5, 15.885, 1.75, -12.75, W); scr('不是我', 0.9, 15.885, 1.15, -13.9, W);
    // 識別證
    { const c = document.createElement('canvas'), q = c.getContext('2d')!; c.width = 128; c.height = 192; q.fillStyle = '#e9e8e2'; q.fillRect(0, 0, 128, 192); q.fillStyle = '#1d3a66'; q.fillRect(0, 0, 128, 34); q.fillStyle = '#7c8890'; q.fillRect(34, 46, 60, 66); q.fillStyle = '#1b1c20'; q.textAlign = 'center'; q.font = '700 30px "Microsoft JhengHei","Noto Sans TC",sans-serif'; q.fillText('阿昱', 64, 148); q.font = '16px "Microsoft JhengHei","Noto Sans TC",sans-serif'; q.fillText('IT 部', 64, 174); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const m = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.087, 0.002), new THREE.MeshStandardMaterial({ map: t, roughness: 0.4 })); m.position.set(15.17, 0.56, -12.72); m.rotation.set(-0.35, W, 0, 'YXZ'); this.root.add(m); }
    { const bag = src.bag; bag.position.set(15.62, 0, -11.98); bag.rotation.y = -1.9; bag.traverse((o) => { o.castShadow = o.receiveShadow = true; }); this.root.add(bag); }
    { // 牆上的影子：人坐著，影子卻背著包包站著，正要下班
      const t = new THREE.TextureLoader().load('./m/yushade.webp'); t.colorSpace = THREE.SRGBColorSpace; this.shade = new THREE.Mesh(new THREE.PlaneGeometry(1.375, 2.0), new THREE.MeshBasicMaterial({ map: t, color: 0x000000, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, fog: false })); this.shade.rotation.y = -Math.PI / 2; this.shade.renderOrder = 5; this.root.add(this.shade); }
    this.kit = new THREE.Group(); this.kit.add(heavyModel); this.kit.position.set(15.05, 0.055, -13.35); this.kit.rotation.set(0, 0.7, Math.PI / 2); this.root.add(this.kit);
    const box = (x: number, z: number, n: number, big: boolean, on: boolean, fight: boolean) => { const b = new THREE.Group(), m1 = new THREE.MeshStandardMaterial({ color: big ? 0x2f3b2c : 0xb5481c, roughness: 0.8, envMapIntensity: 0.3 }), m2 = new THREE.MeshStandardMaterial({ color: big ? 0xc7a12c : 0xd8d2c0, roughness: 0.9, envMapIntensity: 0.3 }); b.add(new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.07, 0.1), m1), new THREE.Mesh(new THREE.BoxGeometry(0.152, 0.028, 0.102), m2)); b.position.set(x, 0.035, z); b.rotation.y = x * 3; b.traverse((o) => { o.castShadow = o.receiveShadow = true; }); this.root.add(b); const q = { m: b, n, big, on, fall: 0, fight }; this.boxes.push(q);
      h.use({ id: 'box7', at: b.position, r: 1.9, label: () => (this.live && q.on && (!q.fight || h.phase === 205) ? (big ? `拿火藥（${n} 發）` : `拿釘子（${n} 發）`) : null), go: () => { q.on = false; if (big) h.heavy = (h.heavy ?? 0) + n; else h.nails += n; au.play('latch', { v: 0.7, r: 1.2 }); au.play('cloth', { v: 0.4 }); } }); };
    box(12.3, -6.9, 6, false, true, false); box(9.4, -0.6, 6, false, true, false); box(5.0, -12.6, 6, false, true, false); box(14.75, -14.7, 10, false, true, true); box(15.4, -8.4, 3, true, true, true); box(10.5, -10.75, 6, false, false, true); box(12.0, -12.75, 6, false, false, true); box(8.2, -14.8, 3, true, false, true); box(6.2, -11.4, 5, false, false, true); box(13.2, -8.4, 3, true, false, true);
    this.tubes = lv.mats.filter((m) => m.name === 'tube'); for (const m of this.tubes) m.userData.e = m.emissiveIntensity * 0.5; this.leds = lv.mats.filter((m) => m.name === 'ledg' || m.name === 'led'); for (const m of this.leds) m.userData.e = m.emissiveIntensity;
    this.uses(); this.root.visible = false;
  }
  private uses(): void {
    const { h } = this, { au } = h;
    h.use({ id: 'fire', at: new V(17.65, 1.1, -7.45), r: 1.7, label: () => (this.live && h.phase < 207 ? '開門' : null), go: () => { au.play('latch', { v: 0.8, r: 0.9 }); au.play('thud', { v: 0.5, r: 1.2 }); if (h.phase === 201) h.run(() => this.locked()); else h.say('', '防火門鎖死了。', 1.8); } });
    h.use({ id: 'mr', at: new V(5.95, 1.1, -7.45), r: 1.6, label: () => (this.live && !this.door.open && !this.warning ? '開門' : null), go: () => { if (h.phase === 201 && !this.warned) { au.play('latch', { v: 0.8, r: 0.9 }); h.run(() => this.warn()); return; } if (this.sealed) { au.play('latch', { v: 0.8, r: 0.9 }); au.play('thud', { v: 0.5, r: 1.2 }); h.say('', '鎖死了。來電之後才會開。', 1.8); return; } this.door.set(true); if (h.phase <= 202) { h.phase = 203; h.goal('穿過機房'); h.auto(); } } });
    h.use({ id: 'sign7', at: new V(15.3, 0.65, -12.75), r: 1.9, label: () => (this.live && h.phase === 204 && !this.busy_ ? '遞出離職單' : null), go: () => h.run(() => this.signed()) });
    { // 阿昱桌下的抽屜：沒關好，紙卡夾在縫裡
      const dm = new THREE.MeshStandardMaterial({ color: 0x5b5e60, roughness: 0.6, envMapIntensity: 0.3 }), g = new THREE.Group(), bx = (w: number, hh: number, d: number, x: number, y: number, z: number, c = dm) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), c); m.position.set(x, y, z); g.add(m); };
      bx(0.40, 0.008, 0.44, 0, -0.048, 0.22); bx(0.008, 0.075, 0.44, -0.196, -0.012, 0.22); bx(0.008, 0.075, 0.44, 0.196, -0.012, 0.22); bx(0.42, 0.095, 0.014, 0, -0.008, 0); bx(0.12, 0.012, 0.016, 0, -0.012, -0.014, new THREE.MeshStandardMaterial({ color: 0xa8abad, roughness: 0.35, metalness: 0.7 })); g.position.set(6.72, 0.648, -0.90); this.root.add(g);
      this.poke = cardMesh(0.11, 0.21); this.poke.position.set(6.66, 0.735, -0.885); this.poke.rotation.set(0.12, Math.PI, 0.16); this.root.add(this.poke);
    }
    h.use({ id: 'desk7', at: new V(6.65, 0.62, -0.75), r: 1.7, label: () => (this.live && !this.card ? '打開抽屜' : null), go: () => { this.card = true; this.poke.visible = false; h.cards++; au.play('drawer', { v: 0.7, r: 1.2 }); au.play('paper', { v: 0.7 }); show(CARD3(h.cards)); } });
    h.use({ id: 'lift7', at: new V(19.9, 1.15, -4.5), r: 1.6, label: () => (this.live && h.phase < 206 ? '按電梯' : null), go: () => { au.play('latch', { v: 0.5, r: 1.3 }); h.say('', '沒有電。', 1.6); } });
  }
  // ───────── 劇本 ─────────
  *arrive(): Gen { const { h } = this; h.phase = 201; yield 0.5; h.au.play('slide', { v: 1, r: 0.6 }); h.doorGoal = 1; yield 1.0; h.gateShut(false); h.line('y13', Y, '……好暗。'); h.goal('走右邊那扇門'); h.auto(); yield 1.6; h.ring(); while (!h.answered) yield 0.1; yield 0.7; yield h.line('a18', A, '七樓沒有電。出了電梯，走右邊那扇門。', 0.4); h.hang(); }
  /** 來電的廣播講完了，阿昱才指路 */
  private lit = false; private warned = false;
  /** 還沒去試右邊的門就想進機房：它打電話來攔你；第二次再推就讓你進去 */
  private warning = false; private *warn(): Gen { const { h } = this; this.warned = this.warning = true; yield 0.5; h.ring(); while (!h.answered) yield 0.1; yield 0.7; yield h.line('a20', A, '別往機房走。小穎。聽我的。', 0.5); h.hang(); this.warning = false; }
  private *locked(): Gen { const { h } = this; this.warning = false; h.phase = 202; yield 0.6; yield h.line('y14', Y, '這扇門鎖死了。', 0.7); h.ring(); while (!h.answered) yield 0.1; yield 0.7; yield h.line('a19', A, '鎖住了？……不可能。', 1.0); yield h.line('a20', A, '別往機房走。小穎。聽我的。', 0.5); h.hang(); yield 0.4; if (h.phase === 202) { h.goal('只剩檔案室那條路'); h.auto(); } /* 電話講到一半就跑進機房的話，不要把任務蓋回來 */ }
  /** 真的阿昱就在眼前，手機響了 */
  private *meet(): Gen {
    const { h } = this; this.met = true; h.goal(''); this.busy_ = true; yield h.line('y15', Y, '……阿昱？', 1.0); yield h.line('y46', Y, '他的影子……怎麼是站著的？', 1.2); h.ring(); yield 1.2; this.yuT = LOOK; let w = 0; while (!h.answered && w < 12) { w += 0.1; yield 0.1; } const took = h.answered; if (!took) h.force(); yield 1.0;
    if (took) yield h.line('a21', A, '小穎。你為什麼……停下來了？', 1.4); else yield h.line('a22', A, '你看到他了，對吧。', 1.4); this.fear = 0.6; yield h.line('a23', A, '那個不是我。離他遠一點。', 0.6); h.au.play('interf', { v: 0.5, r: 0.7 }); h.hang(); yield 1.6; yield h.line('y16', Y, '那……電話裡的是誰？', 0.8); h.phase = 204; this.busy_ = false; h.goal('把離職單拿給阿昱'); h.auto();
  }
  /** 從簽名開始，到撐過去之前，機房的門都打不開 */
  private get sealed(): boolean { const p = this.h.phase; return p === 205 || (p === 204 && this.busy_); }
  private *signed(): Gen {
    const { h } = this; this.busy_ = true; this.door.set(false); h.au.play('thud', { v: 1.1, r: 0.8, delay: 0.25, at: { x: 5.95, y: 1.1, z: -7.5 }, ref: 3 }); h.goal(''); h.au.play('paper', { v: 0.8 }); yield 1.0; for (let i = 0; i < 4; i++) { h.au.play('pen', { v: 0.9, r: 0.7 + i * 0.04, at: { x: 15.2, y: 0.5, z: -12.75 } }); yield 0.7; } let shut = false; show(FORM(3), '', () => { shut = true; }); h.au.play('page', { v: 0.7 }); while (!shut) yield 0.1; yield 0.5; shut = false; show(BOOK, '', () => { shut = true; }); h.au.play('page', { v: 0.7, r: 0.9 }); while (!shut) yield 0.1; yield 0.7; this.busy_ = false; h.phase = 205; h.auto(); yield* this.siege();
  }
  /** 警報響了，撐到備用電力恢復 */
  private *siege(): Gen {
    const { h } = this; this.hold_ = 0; this.wave = 2.5; this.dropT = 10; this.horn = 0; this.kit.visible = false; if (h.heavy === null || h.heavy < 8) h.heavy = 8; h.nails = Math.max(h.nails, 18); h.au.play('latch', { v: 1, r: 0.8 }); this.alarm = true; h.au.play('pdown', { v: 0.8 }); this.gen?.stop(); this.gen = h.au.play('gen', { v: 0, loop: true, at: { x: 4.4, y: 1, z: -9.6 } }); h.goal('撐到備用電力恢復'); h.banner('撐到備用電力恢復', '拿到火藥擊釘器。按 1、2 或滾輪換武器，他們怕手電筒的光'); yield h.line('k6', '機房', '偵測到未授權存取。', 1); h.say('', '門鎖死了。來電之後才會開。', 3);
    while (this.hold_ < LIFT * 0.72) yield 0.2; h.line('y17', Y, '快來電了，再撐一下。'); while (this.hold_ < LIFT) yield 0.1;
    this.alarm = false; h.phase = 206; h.goal(''); h.au.play('thud', { v: 1.3, r: 0.6 }); for (const v of [0.4, 0.05, 0.7, 0.2]) { this.power = v; yield 0.09; } this.power = 1; h.hum(0.5); h.au.play('latch', { v: 1.1, r: 0.8, at: { x: 5.95, y: 1.1, z: -7.5 }, ref: 3 }); this.door.set(true); for (const f of this.filers) if (f.mode !== 'off' && f.mode !== 'dead') f.hurt(99); yield h.line('k7', '機房', '備用電力，已恢復。', 1.4); h.goal('回到電梯'); h.auto(); this.lit = true;
  }
  private *leave(): Gen { const { h } = this; h.phase = 207; h.gateShut(true); h.goal(''); yield 1.0; h.doorGoal = 0; h.au.play('slide', { v: 0.9, r: 0.7 }); yield 2.2; h.au.play('rumble', { v: 0.5, r: 1.2 }); yield 1.6; h.ring(); while (!h.answered) yield 0.1; yield 1.0; yield h.line('a24', '？？？', '你不該看到的。', 1.5); yield h.line('a25', '？？？', '沒關係。你已經教會我很多了。', 1.5); h.hang(); yield* h.go(4); }
  // ───────── 存檔 ─────────
  extra(): Extra { return { card: this.card, boxes: this.boxes.map((b) => b.on) }; }
  noSave(): string { const p = this.h.phase; return p === 205 || this.fear > 0.05 ? '危險的時候不能存檔。會從最近的自動存檔重來。' : p === 207 || this.busy_ ? '等這段演完才能存檔。' : ''; }
  spot(): [number, number, number] | null { return this.h.phase === 205 ? [14.75, -11.0, 0.3] : null; }
  set(ph: number, e?: Extra): void {
    const { h } = this; this.live = true; this.root.visible = true; this.card = e?.card ?? false; this.poke.visible = !this.card; this.boxes.forEach((b, i) => { b.on = e?.boxes[i] ?? i < 5; b.fall = 0; b.m.position.y = 0.035; }); this.tried = ph > 201; this.warned = this.warning = false; this.lit = ph >= 206; this.met = ph >= 204; this.busy_ = false; this.alarm = false; this.hold_ = 0; this.fear = 0; this.pointed = false; this.gen?.stop(); this.gen = null; for (const t of this.traps) t.reset(); for (const f of this.filers) f.off(); this.door.snap(ph >= 203 && ph !== 205); this.fire.snap(false); this.power = ph >= 206 ? 1 : 0; this.kit.visible = ph < 205; this.yuT = this.yuCur = ph >= 204 ? LOOK : SITF;
    if (ph === 205) { this.boxes.forEach((b, i) => { if (b.fight) b.on = i < 5; }); h.run(() => this.siege()); } this.light(0); this.sync();
  }
  off(): void { this.live = false; this.root.visible = false; doors9.length = 0; this.fear = 0; this.gen?.stop(); this.gen = null; this.h.env(0.55); }
  private sync(): void { doors9.length = 0; for (const d of [this.door, this.fire]) if (d.k < 0.55) doors9.push(d.box); }
  private way = new Lead();
  targets(): THREE.Vector3[] { const { h } = this, o: THREE.Vector3[] = [], p = h.phase; if (p === 201) o.push(new V(17.65, 1.95, -7.35)); if (!this.busy_ && (p === 204 || (p === 203 && this.door.open && !this.met))) { const v = new V(15.3, 1.15, -12.75); o.push(thru(v, !sees(h.cam.position, v))); }   /* 阿昱頭上：一進機房就指，被機櫃擋住也看得到 */ if (p === 206) o.push(this.way.pick('206', h.cam.position, this.T, [new V(5.95, 1.95, -7.4), new V(9.4, 1.95, -6.4), new V(9.4, 1.95, -0.95), new V(12.0, 1.95, -0.95), new V(12.0, 1.95, -6.4), new V(15.85, 1.95, -4.5), new V(19.75, 2.02, -3.2)])); if ((p === 202 || p === 203) && !this.door.open) o.push(new V(5.95, 1.95, -7.35)); for (const b of this.boxes) if (b.on && (b.fight ? p === 205 : b.m.position.distanceTo(h.player.p) < 4)) o.push(ammo(b.m.position)); return o; }
  hp(): number | null { return this.live && this.h.phase === 205 ? clamp(this.hold_ / LIFT, 0, 1) : null; }
  foes(): (Rig | THREE.Vector3)[] { return this.filers.filter((f) => f.mode === 'walk' || f.mode === 'rise' || f.mode === 'hit').map((f) => f.rig); }
  shot(o: THREE.Vector3, d: THREE.Vector3, wd: number, pow = 1): boolean {
    const hits: { t: number; f: () => void }[] = [], { body } = aim(o, d, wd, pow > 1);
    for (const f of this.filers) if (f.mode === 'walk' || f.mode === 'rise' || f.mode === 'hit') { const b = body(f.rig); if (b.k) hits.push({ t: b.t, f: () => { b.hit(); f.hurt(b.k * pow); } }); }
    if (!hits.length) return false; hits.sort((a, b) => a.t - b.t); for (const x of hits.slice(0, pow > 1 ? 6 : 1)) x.f(); return true;   // 霰彈：範圍裡的都會中
  }
  near(x: number, y: number, z: number): boolean { return y < 1.75 && (this.filers.some((f) => f.mode !== 'off' && Math.hypot(x - f.x, z - f.z) < 0.35) || (y < 1.1 && Math.hypot(x - 15.4, z + 12.75) < 0.5)); }
  debug(): unknown { return { traps: this.traps, yu: this.yu, filers: this.filers, boxes: this.boxes, hold: this.hold_, power: this.power, door: this.door, met: this.met, skip: (t: number) => { this.hold_ = t; }, ex: this.extra() }; }
  // ───────── 每一格 ─────────
  private light(dt: number): void {
    const { h, lv } = this, pw = this.power, pulse = this.alarm ? Math.max(0, Math.sin(this.T * 3.4)) ** 2 : 0; lv.room.value = this.alarm ? 0.035 + pulse * 0.16 : pw > 0 ? 0.02 + pw * 0.62 : 0.03; lv.tint.value.setRGB(1, this.alarm ? 0.12 : 1, this.alarm ? 0.07 : 1); for (const m of this.tubes) m.emissiveIntensity = pw * (m.userData.e as number) * 0.8; const bl = 0.75 + 0.25 * Math.sin(this.T * 7) * Math.sin(this.T * 3.1); for (const m of this.leds) m.emissiveIntensity = (m.userData.e as number) * 0.55 * bl;
    this.pl.forEach((_, i) => h.pl(i, this.alarm ? 0.10 + pulse * 0.9 : pw * [1.1, 0.8, 0.8, 0.9, 0.7][i], this.alarm ? 0xff2a14 : 0xcfe8ff)); h.env(0.10 + pw * 0.4 + pulse * 0.06); void dt;
  }
  tick(dt: number): void {
    const { h } = this, p = h.player.p; this.T += dt; this.fru.setFromProjectionMatrix(this.pm.multiplyMatrices(h.cam.projectionMatrix, this.pm2.copy(h.cam.matrixWorld).invert())); this.door.update(dt); this.fire.update(dt); this.sync(); this.light(dt);
    // 抽屜裡的手（同時最多一隻）
    const free = h.phase >= 201 && h.phase <= 203; for (const t of this.traps) if (t.live || free) t.update(dt); else t.cool -= dt;
    if (h.phase === 203 && !this.met && !h.busy && Math.hypot(p.x - 15.4, p.z + 12.75) < 3.1 && sees(h.cam.position, { x: 15.35, y: 0.9, z: -12.75 })) h.run(() => this.meet());
    // 阿昱
    { const d = Math.hypot(p.x - 15.4, p.z + 12.75), on = this.fru.intersectsSphere(sph.set(tmp.set(15.3, 0.6, -12.75), 0.9)); if (h.phase === 206 && this.lit && !this.pointed && on && d < 6 && sees(h.cam.position, { x: 15.35, y: 0.9, z: -12.75 })) { this.pointed = true; this.yuT = POINT; h.line('y18', Y, '我會下去。你等我。'); } this.yu.root.visible = on; const q = P({ ...this.yuT }); if (this.yuT !== SITF) { const a = clamp(ang(Math.atan2(p.x - 15.42, p.z + 12.75) + Math.PI / 2), -1.1, 1.1); this.look = lerp(this.look, a, 1 - Math.exp(-dt * 2)); q.head = [q.head[0], this.look * 0.8, q.head[2]]; } q.torso = [q.torso[0] + Math.sin(this.T * 1.3) * 0.012, q.torso[1], q.torso[2]]; if (this.yuT !== POINT) { const s = this.T, w = 0.5 + 0.5 * Math.sin(s * 0.8); q.handR = [q.handR[0] + Math.sin(s * 9.1) * 0.012, q.handR[1] + Math.max(0, Math.sin(s * 11.3)) * 0.016 * (0.4 + w), q.handR[2] + Math.sin(s * 7.7) * 0.010]; }   /* 手指一直在地上敲，像在打字 */
      this.yuCur = mix(this.yuCur, q, 1 - Math.exp(-dt * (this.yuT === POINT ? 1.6 : 9))); if (on) this.yu.apply(this.yuCur, this.yuT === POINT ? 0 : this.T * 1.5);
      // 影子跟著手電筒的角度移動；他指樓下的時候，影子已經不在了
      const want = h.phase === 203 || h.phase === 204 ? 0.80 : 0, dx = Math.max(1.2, 15.6 - p.x); this.shadeK = lerp(this.shadeK, want, 1 - Math.exp(-dt * (want ? 4 : 0.9))); const o = this.shade; o.visible = this.shadeK > 0.01 && on; (o.material as THREE.MeshBasicMaterial).opacity = this.shadeK; const k = 1 + 0.10 / dx; o.scale.set(k, k * (1 + Math.sin(this.T * 1.3) * 0.004), 1); o.position.set(15.878, 1.0 * k - 0.03, -12.40 - clamp((p.z + 12.75) * (0.42 / dx), -0.35, 0.35) + Math.sin(this.T * 0.7) * 0.006); }
    // 圍攻
    if (h.phase === 205 && this.alarm && !h.gone) {
      this.hold_ += dt; if (this.gen) this.gen.gain.gain.value = 0.25 + (this.hold_ / LIFT) * 0.9; this.horn -= dt; if (this.horn < 0) { this.horn = 1.85; h.au.play('wrong', { v: 0.16, r: 0.62, at: { x: 10, y: 2.4, z: -11.7 } }); }
      const alive = this.filers.filter((f) => f.mode !== 'off' && f.mode !== 'dead').length, max = this.hold_ < 15 ? 2 : this.hold_ < 45 ? 3 : 4; this.wave -= dt; if (this.wave < 0 && alive < max && this.hold_ < LIFT - 4) { const f = this.filers.find((q) => q.mode === 'off'), sp = [[5.0, -8.2], [4.95, -14.9], [15.3, -15.0], [15.3, -8.1], [10, -15.0], [10.5, -8.2], [6.3, -12.75]].filter(([x, z]) => Math.hypot(x - p.x, z - p.z) > 3.6 && !sees({ x, y: 1.4, z }, h.cam.position)); if (f && sp.length) { const s = sp[Math.floor(rnd(0, sp.length))]; f.spawn(s[0], s[1]); this.wave = lerp(7.5, 4.6, this.hold_ / LIFT); } }
      const on = this.boxes.filter((b) => b.fight && b.on).length; this.dropT -= dt * (h.nails < 3 ? 1.8 : 1); if (this.dropT < 0) { this.dropT = 9; const f = this.boxes.filter((b) => b.fight && !b.on && Math.hypot(b.m.position.x - p.x, b.m.position.z - p.z) > 2); if (on < 3 && f.length) { const b = f[Math.floor(rnd(0, f.length))]; b.on = true; b.fall = 2.5; h.au.play('metal', { v: 0.35, r: 1.3, at: b.m.position }); } }
    }
    const act = this.filers.filter((f) => f.mode !== 'off'); for (const f of act) f.update(dt, act, this.fru.intersectsSphere(sph.set(tmp.set(f.x, 0.95, f.z), 1.0)));
    for (const b of this.boxes) { b.m.visible = b.on && (!b.fight || h.phase === 205); if (b.fall > 0) { b.fall = Math.max(0, b.fall - dt * (1.5 + (2.5 - b.fall) * 3)); b.m.position.y = 0.035 + b.fall; if (b.fall === 0) h.au.play('thud', { v: 0.7, r: 1.7, at: b.m.position }); } }
    // 電梯
    if (h.phase === 201 && h.doorGoal === 1 && p.x < 18.6 && !h.busy) { h.doorGoal = 0; h.gateShut(true); h.au.play('slide', { at: { x: 19.9, y: 1.2, z: -3.2 }, v: 1, r: 0.65 }); }
    if (h.phase === 206 && h.doorGoal === 0 && p.x > 16.3 && p.z > -7.3) { h.doorGoal = 1; h.gateShut(false); h.au.play('ding', { at: { x: 19.8, y: 2.2, z: -3.2 }, v: 1.1 }); h.au.play('slide', { at: { x: 19.9, y: 1.2, z: -3.2 }, v: 1.1, r: 0.7, delay: 0.4 }); } if (h.phase === 206 && riding(p) && !h.gone) h.run(() => this.leave());
    let f = this.alarm ? 0.3 : 0; for (const q of this.filers) if (q.mode === 'walk') f = Math.max(f, clamp(1 - Math.hypot(q.x - p.x, q.z - p.z) / 7, 0.1, 0.85)); if (this.traps.some((t) => t.st === 'out' && t.t < 0.5)) f = 0.7; this.fear = Math.max(f, this.fear - dt * 0.4);
  }
}
