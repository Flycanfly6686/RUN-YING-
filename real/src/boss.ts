// 母鐘 BOSS 戰：觸手（末端是印章）砸地、橫掃、丟影印機、瞪人、召喚。打斷接頭 → 牠低頭 → 打眼睛，三個階段
import * as THREE from 'three';
import { sees } from './level';
import { kit, type Kind } from './mob';
import type { Aim } from './shot';
import type { Core } from './core';
import type { Host } from './f9';

const V = THREE.Vector3, rnd = (a: number, b: number) => a + Math.random() * (b - a), clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp, ang = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
type Gen = Generator<number>;
const NR = 30, NS = 10, UP = new V(0, 1, 0), CAP = 32;
/** 三個階段打完還剩的一小段：留給結局，拉下拉桿才會歸零 */
export const TAIL = 10, FULL = 3 * CAP + TAIL;
/** 每階段：觸手接頭的血量（根數變多，每根就變脆，總量差不多）、幾根觸手 */
const THP = [9, 7, 6], COUNT = [4, 5, 6];
type TM = 'gone' | 'rise' | 'idle' | 'aim' | 'slam' | 'down' | 'wind' | 'sweep' | 'throw' | 'die' | 'held';
interface Mark { ring: THREE.Mesh; fill: THREE.Mesh; r: number; t: number; dur: number; on: boolean }

/** 地上的攻擊範圍。柱子後面打不到，那裡會空出來。橫掃：橘色扇形；瞪人：紅色整圈，另外把安全的地方標成綠色 */
const SPAN = 1.95 * 1.45, R0 = 4.7, R1 = 12.9;
class Fan {
  readonly mesh: THREE.Mesh; readonly safe: THREE.Mesh | null = null; private geo = new THREE.BufferGeometry(); private g2 = new THREE.BufferGeometry(); private pos: Float32Array; private at: Float32Array; private p2: Float32Array; private u = { p: { value: 0 }, s: { value: 0 }, T: { value: 0 } };
  constructor(private seg: number, private r1: number, eye: boolean) {
    const n = seg * 2; this.pos = new Float32Array(n * 6); this.at = new Float32Array(n * 6); this.p2 = new Float32Array(n * 6);   // 每一格自己四個點，紅綠才不會在交界疊在一起
    const ix: number[] = []; for (let i = 0; i < seg; i++) { const a = i * 4; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } for (const [g, p] of [[this.geo, this.pos], [this.g2, this.p2]] as [THREE.BufferGeometry, Float32Array][]) { g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('at', new THREE.BufferAttribute(this.at, 3)); g.setIndex(ix); }
    // at：x 沿著掃的方向 0→1、y 離中心多遠、z 這個方向打得到多遠
    const vs = 'attribute vec3 at;varying vec3 v;void main(){v=at;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', mat = (f: string) => new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, vertexShader: vs, fragmentShader: 'uniform float p,s,T;varying vec3 v;void main(){' + f + '}' });
    const sweep = `if(v.x<s)discard;float ed=min(min(v.y-${R0.toFixed(2)},v.z-v.y),min(v.x-s,1.-v.x)*${(SPAN * 9).toFixed(1)});float a=.045+(v.x<p?.065:0.);a+=smoothstep(.17,.07,ed)*.62;float m=(v.y-9.)/2.2,c=fract(v.x*8.+abs(m)*.32-T*1.1);a+=smoothstep(.0,.03,c)*smoothstep(.17,.14,c)*step(abs(m),1.)*.26;a+=smoothstep(.012,.0,abs(v.x-max(p,s)))*.45;gl_FragColor=vec4(vec3(.46,.105,.006),min(a,.85));`;
    // 紅色從中間往外漫，漫到牆邊就是開始瞪的那一刻
    const glare = `float e=mix(${R0.toFixed(2)},${(r1 + 0.4).toFixed(2)},p);float a=(v.y<e?.15:.03)+smoothstep(.45,.0,abs(v.y-e))*.42*(1.-s);a+=s*(.14+.12*sin(T*17.-v.y*1.9));a+=smoothstep(.12,.04,v.z-v.y)*.35;gl_FragColor=vec4(vec3(.55,.014,.008),min(a,.8));`;
    this.mesh = new THREE.Mesh(this.geo, mat(eye ? glare : sweep)); const all = [this.mesh]; if (eye) { this.safe = new THREE.Mesh(this.g2, mat('float a=.16+.07*sin(T*6.);gl_FragColor=vec4(vec3(.03,.34,.17),a);')); all.push(this.safe); } for (const m of all) { m.frustumCulled = false; m.renderOrder = 4; m.visible = false; }
  }
  /** a：從哪個角度開始；span：掃多大（負的是反方向）；y0、y1：從多高看到多高 */
  lay(c: THREE.Vector3, a: number, span: number, y0: number, y1: number): void {
    const o = { x: c.x, y: y0, z: c.z }, q = { x: 0, y: y1, z: 0 }, H = 0.036;
    const r1 = this.r1, far: number[] = []; for (let i = 0; i <= this.seg; i++) { const w = a + (span * i) / this.seg, cx = Math.cos(w), cz = -Math.sin(w), ok = (r: number) => { q.x = c.x + cx * r; q.z = c.z + cz * r; return sees(o, q); }; let hi = r1; if (!ok(r1 - 0.12)) { let lo = R0; for (let k = 0; k < 8; k++) { const m = (lo + hi) / 2; if (ok(m)) lo = m; else hi = m; } hi = lo; } far.push(hi); }
    // 一邊擋得住、一邊擋不住的那一格算紅色：寧可把安全的地方畫小一點
    for (let i = 0; i < this.seg; i++) { const open = far[i] >= r1 || far[i + 1] >= r1; [i, i + 1].forEach((k, e) => { const t = k / this.seg, w = a + span * t, cx = Math.cos(w), cz = -Math.sin(w), hi = open ? r1 : far[k], s0 = open ? r1 : Math.min(r1, hi + 0.9), n = (i * 2 + e) * 6; this.pos.set([c.x + cx * R0, H, c.z + cz * R0, c.x + cx * hi, H, c.z + cz * hi], n); this.at.set([t, R0, hi, t, hi, hi], n); this.p2.set([c.x + cx * s0, H, c.z + cz * s0, c.x + cx * r1, H, c.z + cz * r1], n); }); }
    this.geo.attributes.position.needsUpdate = this.geo.attributes.at.needsUpdate = this.g2.attributes.position.needsUpdate = this.g2.attributes.at.needsUpdate = true;
  }
  set(on: boolean, p: number, s: number, T: number): void { this.mesh.visible = on; if (this.safe) this.safe.visible = on; this.u.p.value = p; this.u.s.value = s; this.u.T.value = T; }
}
/** 一根觸手：貝茲曲線，每一格重算管子的形狀 */
export class Arm {
  mode: TM = 'gone'; spin = 0; t = 0; hp = 9; max = 9; flash = 0; readonly tip = new V(); readonly neck = new V(); readonly want = new V(); private lift = 3; private liftW = 3; private geo = new THREE.BufferGeometry(); private pos = new Float32Array((NR + 1) * NS * 3); private nor = new Float32Array((NR + 1) * NS * 3); readonly mesh: THREE.Mesh; readonly stamp = new THREE.Group(); readonly joint: THREE.Mesh; private jm: THREE.MeshBasicMaterial; private c1 = new V(); private c2 = new V(); private low = 0; lowW = 0; speed = 5; held: THREE.Object3D | null = null; swA = 0; swD = 1; target = new V(); private T = rnd(0, 9);
  constructor(readonly a: number, root: THREE.Object3D, mat: THREE.Material, stampG: THREE.Object3D) {
    const col = new Float32Array((NR + 1) * NS * 3), ix: number[] = [], tone = [0x1c1c20, 0x3a3a40, 0x202026, 0x6a2415, 0x26292f, 0x1e1e22, 0x4a4030, 0x1c1e26, 0x35353b, 0x5c2216], k = new THREE.Color(); for (let i = 0; i <= NR; i++) for (let j = 0; j < NS; j++) { k.setHex(tone[(j + Math.floor(i / 7)) % NS]); col.set([k.r, k.g, k.b], (i * NS + j) * 3); if (i < NR) { const p = i * NS + j, q = i * NS + ((j + 1) % NS); ix.push(p, q, p + NS, q, q + NS, p + NS); } }
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); this.geo.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3)); this.geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); this.geo.setIndex(ix); this.mesh = new THREE.Mesh(this.geo, mat); this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = true; this.stamp.add(stampG); this.jm = new THREE.MeshBasicMaterial({ color: 0xff7010 }); this.joint = new THREE.Mesh(new THREE.SphereGeometry(0.29, 20, 14), this.jm); this.joint.frustumCulled = false; root.add(this.mesh, this.stamp, this.joint); this.hide();
  }
  hide(): void { this.mode = 'gone'; this.mesh.visible = this.stamp.visible = this.joint.visible = false; }
  rise(c: THREE.Vector3, hp = 9): void { this.mode = 'rise'; this.spin = 0; this.t = 0; this.hp = this.max = hp; this.flash = 0; this.lowW = this.low = 0; this.mesh.visible = this.stamp.visible = this.joint.visible = true; this.tip.set(c.x + Math.cos(this.a) * 3.2, -5, c.z - Math.sin(this.a) * 3.2); this.home(c); }
  home(c: THREE.Vector3): void { this.want.set(c.x + Math.cos(this.a) * 7.0, 4.6, c.z - Math.sin(this.a) * 7.0); this.liftW = 2.4; this.lowW = 0; this.speed = 3; }
  set(x: number, y: number, z: number, lift: number, sp: number): void { this.want.set(x, y, z); this.liftW = lift; this.speed = sp; }
  get live(): boolean { return this.mode !== 'gone' && this.mode !== 'die'; }
  draw(dt: number, c: THREE.Vector3): void {
    if (this.mode === 'gone') return; this.T += dt; const T = this.T, k = 1 - Math.exp(-dt * this.speed), sway = this.mode === 'idle' || this.mode === 'rise' ? 1 : this.mode === 'aim' || this.mode === 'wind' ? 0.35 : 0; tv.copy(this.want); tv.x += Math.sin(T * 1.1) * 0.7 * sway; tv.y += Math.sin(T * 1.7) * 0.5 * sway; tv.z += Math.cos(T * 0.9) * 0.7 * sway; this.tip.lerp(tv, k); this.lift = lerp(this.lift, this.liftW, k); this.low = lerp(this.low, this.lowW, 1 - Math.exp(-dt * 7));
    // 從坑裡出來、越過欄杆、到末端
    const cs = Math.cos(this.a), sn = -Math.sin(this.a), dx = this.tip.x - c.x, dz = this.tip.z - c.z, r = Math.hypot(dx, dz) || 1, L = this.low, p0 = t0.set(c.x + cs * 3.3, -5.5, c.z + sn * 3.3), p1 = this.c1.set(c.x + cs * 3.6 * (1 - L) + (dx / r) * 4.2 * L, lerp(7.8, 3.6, L), c.z + sn * 3.6 * (1 - L) + (dz / r) * 4.2 * L), p2 = this.c2.set(this.tip.x - (dx / r) * (1.2 + 3.6 * L), this.tip.y + this.lift * (1 - L) + 0.35 * L, this.tip.z - (dz / r) * (1.2 + 3.6 * L));
    let fx = t1.set(1, 0, 0), first = true; const bald = !this.stamp.visible;   /* 印章不見時（被人抓住），末端收尖，才不會看到空心的斷面 */ const P = this.pos, N = this.nor;
    for (let i = 0; i <= NR; i++) {
      const t = i / NR, u = 1 - t, a0 = u * u * u, a1 = 3 * u * u * t, a2 = 3 * u * t * t, a3 = t * t * t, x = a0 * p0.x + a1 * p1.x + a2 * p2.x + a3 * this.tip.x, y = a0 * p0.y + a1 * p1.y + a2 * p2.y + a3 * this.tip.y, z = a0 * p0.z + a1 * p1.z + a2 * p2.z + a3 * this.tip.z;
      const b0 = 3 * u * u, b1 = 6 * u * t, b2 = 3 * t * t; tn.set(b0 * (p1.x - p0.x) + b1 * (p2.x - p1.x) + b2 * (this.tip.x - p2.x), b0 * (p1.y - p0.y) + b1 * (p2.y - p1.y) + b2 * (this.tip.y - p2.y), b0 * (p1.z - p0.z) + b1 * (p2.z - p1.z) + b2 * (this.tip.z - p2.z)).normalize();
      if (first) { fx.set(-sn, 0, cs); first = false; } fx.addScaledVector(tn, -fx.dot(tn)); if (fx.lengthSq() < 1e-6) fx.set(1, 0, 0); fx.normalize(); bn.crossVectors(tn, fx); const rad = (lerp(0.42, 0.17, t) + 0.018 * Math.sin(i * 1.9 - T * 6)) * (1 + 0.10 * Math.sin(T * 3 - i * 0.5)) * (bald && t > 0.80 ? Math.sqrt(Math.max(0, 1 - ((t - 0.80) / 0.20) ** 2)) : 1);
      for (let j = 0; j < NS; j++) { const q = (j / NS) * Math.PI * 2 + t * 2.2, w = rad * (j % 2 ? 0.86 : 1.08), nx = Math.cos(q) * fx.x + Math.sin(q) * bn.x, ny = Math.cos(q) * fx.y + Math.sin(q) * bn.y, nz = Math.cos(q) * fx.z + Math.sin(q) * bn.z, o = (i * NS + j) * 3; P[o] = x + nx * w; P[o + 1] = y + ny * w; P[o + 2] = z + nz * w; N[o] = nx; N[o + 1] = ny; N[o + 2] = nz; }
      if (i === NR - 5) this.neck.set(x, y, z);
    }
    this.geo.attributes.position.needsUpdate = this.geo.attributes.normal.needsUpdate = true; this.stamp.position.copy(this.tip); this.stamp.quaternion.setFromUnitVectors(UP, tn.negate()); if (this.spin) this.stamp.rotateY(this.spin); this.joint.position.copy(this.neck); this.flash = Math.max(0, this.flash - dt * 6); const h = clamp(this.hp / this.max, 0, 1), pl = 0.55 + 0.25 * Math.sin(T * 7); if (this.mode === 'die') this.jm.color.setScalar(0.01); else this.jm.color.setRGB(0.95 * pl + this.flash * 0.9, (0.08 + 0.28 * h) * pl + this.flash * 0.6, 0.02 + this.flash * 0.25); this.joint.scale.setScalar(1 + this.flash * 0.18);
  }
}

export interface BossHost { h: Host; drop(k: Kind, a: number): void; left(): number; /** BOSS 的攻擊也會打到員工：圓形範圍 */ smash(x: number, z: number, r: number, k: number): void; /** 紅光照到的員工也會死 */ glare(): void; /** 橫掃：角度從 a0 掃到 a1 之間的員工 */ reap(a0: number, a1: number, r: number, k: number, dir: number): void; paper(x: number, y: number, z: number, vx: number, vy: number, vz: number): void; mini(x: number, z: number): void; say(who: number, id: string, t: string): void; stage(n: number): void; over(): void; reward(): void }
export class Boss {
  private fan = new Fan(150, R1, false); private fanA = 0; private eyeF = new Fan(720, 15.0, true); /** 已經在眼睛裡看過自己 */ private seen = false; private laid = false; private nextG = 0; private beam = 0; /** 站在它看得到的地方（0～1，畫面邊緣會變紅） */ expo = 0;
  on = false; stage = 0; hp = FULL; stun = 0; gaze = 0; private T = 0; readonly root = new THREE.Group(); readonly arms: Arm[] = []; private g: Gen | null = null; private wait = 0; private marks: Mark[] = []; private decals: THREE.Mesh[] = []; private di = 0; private waves: { m: THREE.Mesh; t: number }[] = []; private cop: { m: THREE.Group; v: THREE.Vector3; to: THREE.Vector3; on: boolean; hold: Arm | null } ; private told = 0; private c: THREE.Vector3; private broke = 0; red = 0;
  constructor(private o: BossHost, private core: Core) {
    this.c = core.root.position; const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.25, envMapIntensity: 1.6 }), { G, M } = kit();
    const cv = document.createElement('canvas'), g = cv.getContext('2d')!; cv.width = cv.height = 256; g.clearRect(0, 0, 256, 256); g.strokeStyle = g.fillStyle = '#c01818'; g.lineWidth = 12; g.strokeRect(14, 44, 228, 168); g.lineWidth = 4; g.strokeRect(28, 58, 200, 140); g.font = '900 96px "Noto Sans TC","Microsoft JhengHei",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('加班', 128, 132); g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 260; i++) { g.globalAlpha = Math.random() * 0.8; g.beginPath(); g.arc(Math.random() * 256, Math.random() * 256, Math.random() * 5, 0, 7); g.fill(); } const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4;
    const wood = new THREE.MeshStandardMaterial({ color: 0x4a2b17, roughness: 0.45, envMapIntensity: 0.5 }), rub = new THREE.MeshStandardMaterial({ color: 0x7a1010, roughness: 0.7 }), face = new THREE.MeshStandardMaterial({ map: tx, transparent: true, color: 0xffffff, roughness: 0.8, emissive: 0xffffff, emissiveMap: tx, emissiveIntensity: 0.22 }), stamp = () => { const s = new THREE.Group(), add = (ge: THREE.BufferGeometry, m: THREE.Material, y: number) => { const q = new THREE.Mesh(ge, m); q.position.y = y; q.castShadow = q.receiveShadow = true; q.frustumCulled = false; s.add(q); return q; }; add(new THREE.CylinderGeometry(0.20, 0.30, 0.42, 20), wood, 0.40); add(new THREE.BoxGeometry(1.34, 0.30, 1.0), wood, 0.10); add(new THREE.BoxGeometry(1.26, 0.09, 0.92), rub, -0.09); const f = add(new THREE.PlaneGeometry(1.2, 0.88).rotateX(Math.PI / 2), face, -0.139); f.castShadow = false; return s; };
    this.root.add(this.fan.mesh, this.eyeF.mesh, this.eyeF.safe!);
    for (let i = 0; i < 6; i++) this.arms.push(new Arm((i / 6) * Math.PI * 2 + 0.3, this.root, mat, stamp()));
    const rm = () => new THREE.MeshBasicMaterial({ color: new THREE.Color(1.1, 0.06, 0.03), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }); for (let i = 0; i < 6; i++) { const ring = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 48).rotateX(-Math.PI / 2), rm()), fill = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), rm()); ring.renderOrder = fill.renderOrder = 4; ring.visible = fill.visible = false; this.root.add(ring, fill); this.marks.push({ ring, fill, r: 1, t: 0, dur: 1, on: false }); }
    const dm = new THREE.MeshBasicMaterial({ map: tx, transparent: true, depthWrite: false, color: 0x8a6a6a, polygonOffset: true, polygonOffsetFactor: -2 }); for (let i = 0; i < 14; i++) { const q = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7).rotateX(-Math.PI / 2), dm); q.visible = false; q.renderOrder = 3; this.root.add(q); this.decals.push(q); }
    for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(new THREE.RingGeometry(0.72, 1, 56).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x8a7a6a, transparent: true, opacity: 0, depthWrite: false })); m.visible = false; m.renderOrder = 4; this.root.add(m); this.waves.push({ m, t: 9 }); }
    const cg = new THREE.Group(), body = new THREE.Mesh(G.cop, M.hard), lid = new THREE.Mesh(G.lid, M.hard); lid.position.set(0, 0.222, -0.25); body.castShadow = lid.castShadow = true; cg.add(body, lid); cg.scale.setScalar(1.7); cg.visible = false; this.root.add(cg); this.cop = { m: cg, v: new V(), to: new V(), on: false, hold: null };
    core.root.parent?.add(this.root); this.root.visible = false;
  }
  get frac(): number { return clamp(this.hp / FULL, 0, 1); }
  start(stage: number): void { this.clear(); this.on = true; this.stage = stage; this.hp = (3 - stage) * CAP + TAIL; this.stun = this.gaze = this.red = 0; this.root.visible = true; this.core.fight = 1; this.core.lit6(this.frac); this.g = this.script(); this.wait = 0.8; }
  clear(): void { this.on = false; this.g = null; for (const a of this.arms) { a.hide(); a.held = null; } this.fan.set(false, 0, 0, 0); this.eyeF.set(false, 0, 0, 0); this.gaze = this.beam = this.expo = 0; this.core.rage = this.core.beam = 0; this.core.see = 0; this.core.grin = 1; for (const m of this.marks) { m.on = false; m.ring.visible = m.fill.visible = false; } for (const d of this.decals) d.visible = false; for (const w of this.waves) { w.t = 9; w.m.visible = false; } this.cop.on = false; this.cop.hold = null; this.cop.m.visible = false; this.root.visible = false; this.core.fight = 0; this.core.bowG = 0; this.core.glare = 0; }
  private mark(x: number, z: number, r: number, dur: number): Mark { const m = this.marks.find((q) => !q.on) ?? this.marks[0]; m.on = true; m.r = r; m.t = 0; m.dur = dur; m.ring.position.set(x, 0.03, z); m.fill.position.set(x, 0.028, z); m.ring.visible = m.fill.visible = true; return m; }
  private hint(bit: number, who: number, id: string, t: string): void { if (this.told & bit) return; this.told |= bit; this.o.say(who, id, t); }
  private play(n: string, x: number, y: number, z: number, v: number, r: number): void { this.o.h.au.play(n, { at: { x, y, z }, v, r, ref: 4, wet: 0.8 }); }
  private boom(x: number, z: number, r: number, stampd: boolean, rot = 0): void {
    const { h } = this.o, p = h.player.p, d = Math.hypot(p.x - x, p.z - z), w = this.waves.reduce((a, b) => (a.t > b.t ? a : b)); w.t = 0; w.m.position.set(x, 0.04, z); w.m.visible = true; h.shake = Math.max(h.shake, clamp(1.1 - d / 12, 0.25, 0.9)); this.play('thud', x, 0.3, z, 2.6, 0.5); this.play('boom', x, 0.3, z, 0.9, 0.55); if (stampd) { const q = this.decals[this.di++ % this.decals.length]; q.position.set(x, 0.014 + (this.di % 14) * 0.0006, z); q.rotation.y = rot; q.visible = true; } if (d < r) h.hurt(x, z); this.o.smash(x, z, r + 0.25, stampd ? 13 : 8);
  }
  // ───────── 打牠 ─────────
  /** 打得到的地方（輔助瞄準用） */
  spots(soft = false): THREE.Vector3[] { return !this.on ? [] : [...this.arms.filter((q) => q.live && q.mode !== 'rise').map((q) => q.neck), ...(this.hp > 0 && (!soft || this.stun > 0) /* 沒低頭的時候眼睛打不動 */ ? this.core.spots().map((e) => e.p) : [])]; }
  shot(a: Aim, pow: number, wide: boolean): { t: number; hit(): void } | null {
    if (!this.on) return null; let b: { t: number; hit(): void } | null = null; const dmg = (k: number) => k * (wide ? 3.4 : pow), take = (t: number, hit: () => void) => { if (!b || t < b.t) b = { t, hit }; };
    for (const q of this.arms) { if (!q.live || q.mode === 'rise') continue; const s = a.point(q.neck, 0.44, 0.6); if (s.k) take(s.t, () => this.hurtArm(q, dmg(s.k))); else { const e = a.point(q.tip, 0.5, 0.4); if (e.k) take(e.t, () => { this.play('metal', q.tip.x, q.tip.y, q.tip.z, 0.4, rnd(1.4, 1.8)); }); } }
    if (this.hp > 0) for (const e of this.core.spots()) { const s = a.point(e.p, e.r, 0.6); if (s.k) take(s.t + (e.clock ? 0.2 : 0), () => this.hurtEye(e.i, dmg(s.k) * (e.clock ? 1.9 : 1.5), e.p)); }
    return b;
  }
  private hurtArm(q: Arm, k: number): void { q.hp -= k; q.flash = 1; const n = q.neck; this.play(Math.random() < 0.5 ? 'metal' : 'hit', n.x, n.y, n.z, 0.6, rnd(1.2, 1.6)); if (q.hp > 0) return; q.mode = 'die'; q.t = 0; this.broke++; this.o.reward(); if (this.cop.hold === q) { this.cop.hold = null; this.cop.on = true; this.cop.v.set(0, -1, 0); this.cop.to.copy(this.cop.m.position).setY(0); } this.o.h.flash(0.10, 0.8); this.play('glass0', n.x, n.y, n.z, 1.4, 0.8); this.play('spark', n.x, n.y, n.z, 1.6, 0.9); this.play('scream', this.c.x, 5, this.c.z, 1.1, 0.42); }
  /** 每次低頭固定打掉一格；沒低頭的時候打不動 */
  private hurtEye(i: number, k: number, p: THREE.Vector3): void { if (this.stun <= 0) { this.play('metal', p.x, p.y, p.z, 0.35, rnd(1.1, 1.5)); return; } this.hp = Math.max((2 - this.stage) * CAP + TAIL, this.hp - k); this.core.hit(i); this.core.lit6(this.frac); if (Math.random() < 0.35) this.play(this.stun > 0 ? 'glass1' : 'metal', p.x, p.y, p.z, this.stun > 0 ? 0.7 : 0.3, rnd(0.9, 1.3)); }
  // ───────── 劇本 ─────────
  private idle(): Arm[] { return this.arms.filter((q) => q.mode === 'idle'); }
  private near(L: Arm[]): Arm { const p = this.o.h.player.p, a = Math.atan2(-(p.z - this.c.z), p.x - this.c.x); return L.sort((x, y) => Math.abs(ang(x.a - a)) - Math.abs(ang(y.a - a)))[0]; }
  private *script(): Gen {
    const { h } = this.o;
    for (;;) {
      const n = COUNT[this.stage]; for (let i = 0; i < n; i++) { const q = this.arms[(i * (n === 4 ? 1.5 : 1)) | 0]; if (!q.live) { q.rise(this.c, THP[this.stage]); this.play('creak3', this.c.x, 1, this.c.z, 1.6, 0.5); yield 0.28; } } yield 1.0; h.goal('打斷觸手上發光的接頭', false); this.hint(1, 2, 'r10', '打它手腕上，發光的接頭！'); this.broke = 0; let turn = 0; this.nextG = this.T + 7;
      while (this.arms.some((q) => q.live)) {
        turn++; const s = this.stage, L = this.idle(); if (!L.length) { yield 0.2; continue; } if (turn % (s ? 3 : 4) === 1 && turn > 1 && this.o.left() < 3 + s) { const a0 = rnd(0, 6.28); for (let i = 0; i < 2 + s; i++) this.o.drop((['tv', 'arms', 'tv', 'mini'] as Kind[])[Math.floor(rnd(0, s ? 4 : 2.99))], a0 + i * 1.7); this.play('metal', this.c.x, 5, this.c.z, 1.2, 0.6); }
        const w = this.T > this.nextG ? 'gaze' : turn % 3 === 0 ? 'sweep' : s >= 1 && turn % 4 === 2 && !this.cop.on && !this.cop.hold ? 'throw' : 'slam';
        if (w === 'gaze') { yield* this.stare(); this.nextG = this.T + [13, 11, 9][s]; yield 0.9; continue; } if (w === 'sweep') { this.sweep(this.near(L)); yield 3.2; continue; } if (w === 'throw') { this.hurl(L[Math.floor(rnd(0, L.length))]); yield 1.6; continue; }
        const m = Math.min(L.length, 1 + (s > 0 ? 1 : 0) + (s > 1 && Math.random() < 0.6 ? 1 : 0)); for (let i = 0; i < m; i++) { const q = this.near(this.idle()); if (!q) break; this.slam(q); yield 0.55; } yield [1.9, 1.5, 1.2][s] * (this.arms.filter((q) => q.live).length < 3 ? 0.75 : 1);
      }
      // 全部打斷：低頭
      yield 0.5; this.stun = 9.5; this.core.bowG = 1; this.play('groan1', this.c.x, 5, this.c.z, 2.6, 0.36); h.shake = 0.6; h.goal('趁現在！打它的眼睛', false); this.hint(2, 4, 'e5', '它低頭了。打它的眼睛。'); this.core.see = this.stage + 1; const s0 = this.stage; let tt = 0, sd = 0; const floor = (2 - this.stage) * CAP + TAIL; while (this.hp > floor + 0.01) { tt += 0.05; if (s0 === 0 && !this.seen && sd === 0 && tt > 2.2) { sd = 1; h.line('y49', '小穎', '它的眼睛裡……是我。', 0.2); } if (sd === 1 && tt > 4.4) { sd = 2; this.seen = true; this.o.say(2, 'r34', '那是還在上班的你。他不停手，你就走不了。'); } if (s0 === 2 && sd === 0 && tt > 1.6) { sd = 3; h.line('z27', '小創', '明天再走。明天，一定走。', 0.2); } if (this.stun < 1) { this.stun = 7; h.say('', '它還低著頭。打它發光的眼睛。', 2.4); if ((h.rapid ?? 0) < 30) this.o.reward(); } yield 0.05; } this.stun = 0;
      {
        h.flash(0.2, 1); this.play('scream', this.c.x, 5, this.c.z, 1.6, 0.4); h.shake = 0.9; if (this.stage >= 2) { this.on = false; this.g = null; for (const q of this.arms) if (q.live) { q.mode = 'die'; q.t = 0; } this.core.lit6(0.12); this.core.see = 0; this.o.over(); return; }
        this.stage++; this.core.grin = [1, 0.35, -0.5][this.stage]; yield 0.6; if (s0 === 0 && !this.seen) { this.seen = true; if (sd < 1) yield h.line('y49', '小穎', '它的眼睛裡……是我。', 0.3); this.o.say(2, 'r34', '那是還在上班的你。他不停手，你就走不了。'); yield 3.6; } this.core.see = 0; this.core.bowG = 0; this.o.stage(this.stage); yield 2.4;
      }
    }
  }
  private slam(q: Arm): void { const p = this.o.h.player.p; q.mode = 'aim'; q.t = 0; q.target.copy(p); q.set(p.x, 5.2, p.z, 1.6, 4); this.play('creak3', q.tip.x, 4, q.tip.z, 1.3, 0.75); (q as Arm & { mk?: Mark }).mk = this.mark(p.x, p.z, 1.5, 1.58); }
  private sweep(q: Arm): void { const p = this.o.h.player.p, a = Math.atan2(-(p.z - this.c.z), p.x - this.c.x), d = Math.random() < 0.5 ? 1 : -1; q.mode = 'wind'; q.t = 0; q.swD = d; q.swA = this.fanA = a - d * 1.35; q.lowW = 1; this.fan.lay(this.c, q.swA, d * SPAN, 3.2, 1.35); this.hint(4, 3, 'h14', '蹲下！'); this.play('creak2', q.tip.x, 2, q.tip.z, 1.8, 0.5); this.play('rumble', this.c.x, 1, this.c.z, 1.0, 1.2); }
  private hurl(q: Arm): void { q.mode = 'throw'; q.t = 0; this.cop.hold = q; this.cop.on = false; this.cop.m.visible = true; q.set(this.c.x + Math.cos(q.a) * 6, 6.6, this.c.z - Math.sin(q.a) * 6, 1.4, 4); this.play('gen', q.tip.x, 4, q.tip.z, 1.0, 1.4); }
  /** 全身的眼睛變紅瞪你：觸手全部停手，躲到柱子後面，被看到就死 */
  private *stare(): Gen {
    const { h } = this.o, p = h.player.p, c = this.c, s = this.stage, core = this.core, seen = () => sees({ x: c.x, y: 5, z: c.z }, { x: p.x, y: h.player.eye, z: p.z });
    for (let t = 0; t < 3 && (this.cop.on || this.cop.hold || this.arms.some((q) => q.live && q.mode !== 'idle' && q.mode !== 'rise')); t += 0.05) yield 0.05;   // 先把手上的招收完
    if (!this.laid) { this.laid = true; this.eyeF.lay(c, 0, Math.PI * 2, 5, 1.5); }
    // 預備：眼睛一隻一隻睜開變紅，紅色從中間往外漫
    this.gaze = 0.01; core.rage = core.glare = 1; this.o.say(2, 'r20', '眼睛要變紅了！快躲到柱子後面！'); h.goal('躲到柱子後面', false); this.play('groan2', c.x, 5, c.z, 2.6, 0.32); this.play('rumble', c.x, 5, c.z, 1.8, 0.55); this.play('interf', c.x, 5, c.z, 1.4, 0.45);
    const W = [4.4, 4.0, 3.6][s]; let tk = 0; for (let t = 0; t < W; t += 0.05) { this.gaze = Math.max(0.01, t / W); this.expo = lerp(this.expo, seen() ? 0.35 + 0.65 * (t / W) : 0, 0.12); h.shake = Math.max(h.shake, 0.05 + 0.13 * (t / W)); if ((tk -= 0.05) <= 0) { tk = lerp(0.62, 0.13, t / W); this.play('tick', c.x, 5, c.z, 2.6, 0.7 + (t / W) * 0.7); h.au.play('heart', { v: 0.35 + 0.5 * (t / W), r: 1.0 + (t / W) * 0.5 }); } yield 0.05; }
    // 瞪：紅光掃過全場
    core.beam = this.beam = 1; this.gaze = 1; this.play('scream', c.x, 5, c.z, 2.6, 0.36); this.play('scream', c.x, 5, c.z, 1.6, 0.62); this.play('boom', c.x, 3, c.z, 1.4, 0.6); h.shake = 1.0; const buzz = h.au.play('interf', { v: 0.55, r: 0.6, loop: true, wet: 0.7 });
    let ex = 0; for (let t = 0; t < [4.2, 4.8, 5.4][s]; t += 0.05) { this.o.glare(); const on = seen(); ex = on ? ex + 0.05 : Math.max(0, ex - 0.1); this.expo = lerp(this.expo, on ? 1 : 0, 0.35); h.shake = Math.max(h.shake, 0.16); if (Math.random() < 0.05) this.play('groan2', c.x, 5, c.z, 1.6, rnd(0.3, 0.45)); if (ex > 0.24) { buzz.stop(0.4); h.kill(); for (;;) yield 0.2; } yield 0.05; }
    // 閉眼
    buzz.stop(0.3); core.beam = this.beam = 0; core.rage = core.glare = 0; this.gaze = this.expo = 0; this.play('breath3', c.x, 5, c.z, 2.4, 0.4); this.play('creak3', c.x, 5, c.z, 1.6, 0.4); this.o.say(2, 'r21', '它閉眼了！快出來，打它！'); h.goal('打斷觸手上發光的接頭', false);
  }
  // ───────── 每一格 ─────────
  /** 演出用：把觸手交給劇本控制 */
  take(q: Arm, stampOn: boolean): void { if (q.mode === 'gone' || q.mode === 'die') q.rise(this.c); q.mode = 'held'; q.lowW = 0; q.stamp.visible = stampOn; q.joint.visible = false; this.root.visible = true; }
  tick(dt: number): void {
    const { h } = this.o, p = h.player.p, c = this.c; this.T += dt; this.red = lerp(this.red, this.on ? (this.gaze > 0 ? 1 : this.stun > 0 ? 0 : 0.28) : 0, 1 - Math.exp(-dt * 3)); if (!this.root.visible) return; if (this.stun > 0) this.stun -= dt;
    if (this.g && !h.gone) { this.wait -= dt; let n = 0; while (this.g && this.wait <= 0 && n++ < 5) { const r = this.g.next(); if (r.done) { this.g = null; break; } this.wait += r.value; } }
    for (const q of this.arms) {
      if (q.mode === 'gone') continue; q.t += dt; const mk = (q as Arm & { mk?: Mark }).mk;
      if (q.mode === 'rise' && q.t > 0.9) q.mode = 'idle'; else if (q.mode === 'idle') { q.home(c); if (this.gaze > 0) q.set(c.x + Math.cos(q.a) * 5.4, 7.6, c.z - Math.sin(q.a) * 5.4, 1.6, 2.2); }
      else if (q.mode === 'aim') { if (q.t < 0.65) { q.target.lerp(p, 1 - Math.exp(-dt * 6)); } const r = Math.hypot(q.target.x - c.x, q.target.z - c.z), k = clamp(r, 6.0, 13.6) / (r || 1); q.target.set(c.x + (q.target.x - c.x) * k, 0, c.z + (q.target.z - c.z) * k); q.set(q.target.x, 5.4 + (q.t > 1.05 ? 0.7 : 0), q.target.z, 1.8, 7); if (mk) { mk.ring.position.set(q.target.x, 0.03, q.target.z); mk.fill.position.set(q.target.x, 0.028, q.target.z); } if (q.t > 1.5) { q.mode = 'slam'; q.t = 0; q.set(q.target.x, 0.16, q.target.z, 2.6, 26); this.play('swing', q.tip.x, 3, q.tip.z, 1.6, 0.6); } }
      else if (q.mode === 'slam') { if (q.tip.y < 0.55 || q.t > 0.3) { q.tip.y = 0.16; q.mode = 'down'; q.t = 0; if (mk) mk.on = false; this.boom(q.target.x, q.target.z, 1.45, true, Math.atan2(p.x - q.target.x, p.z - q.target.z)); } }
      else if (q.mode === 'down') { if (q.t > [2.3, 1.9, 1.6][this.stage]) { q.mode = 'idle'; q.t = 0; } }
      else if (q.mode === 'wind') { const a = q.swA - q.swD * 0.25; q.set(c.x + Math.cos(a) * 11.2, 1.75 + Math.sin(this.T * 30) * 0.03, c.z - Math.sin(a) * 11.2, 0.4, 6); if (q.t > 1.45) { q.mode = 'sweep'; q.t = 0; this.play('swing', q.tip.x, 1.5, q.tip.z, 2.4, 0.4); } }
      else if (q.mode === 'sweep') { const o = q.swA; q.swA += q.swD * dt * 1.95; const a = q.swA; q.set(c.x + Math.cos(a) * 12.0, 1.42, c.z - Math.sin(a) * 12.0, 0.2, 18); const pa = Math.atan2(-(p.z - c.z), p.x - c.x), r = Math.hypot(p.x - c.x, p.z - c.z), u = ang(pa - o) * q.swD, v = ang(pa - a) * q.swD; if (u > -0.02 && v <= 0.02 && Math.abs(u) < 0.6 && r < 12.9 && h.player.eye > 1.22 && sees({ x: c.x, y: 3.2, z: c.z }, { x: p.x, y: 1.35, z: p.z })) h.hurt(p.x - Math.sin(a) * -q.swD, p.z - Math.cos(a) * -q.swD); this.o.reap(o, a, 12.9, 6, q.swD); if (q.t > 1.45) { q.mode = 'idle'; q.t = 0; } }
      else if (q.mode === 'throw') { if (q.t > 1.15 && this.cop.hold === q) { const o = this.cop, r = Math.hypot(p.x - c.x, p.z - c.z), k = clamp(r, 5.6, 13.4) / (r || 1); o.to.set(c.x + (p.x - c.x) * k + h.player.v.x * 0.35, 0, c.z + (p.z - c.z) * k + h.player.v.z * 0.35); const T = 1.15; o.v.set((o.to.x - o.m.position.x) / T, (0.45 - o.m.position.y + 0.5 * 12 * T * T) / T, (o.to.z - o.m.position.z) / T); o.hold = null; o.on = true; this.mark(o.to.x, o.to.z, 1.7, T); this.play('swing', q.tip.x, 5, q.tip.z, 2, 0.5); q.set(c.x + (o.to.x - c.x) * 0.7, 5.5, c.z + (o.to.z - c.z) * 0.7, 1.4, 12); } if (q.t > 1.9) { q.mode = 'idle'; q.t = 0; } }
      else if (q.mode === 'die') { if (mk) mk.on = false; const s = Math.exp(-q.t * 1.2); q.set(q.tip.x + Math.sin(q.t * 23 + q.a) * 1.2 * s, q.t < 0.8 ? 3.5 + Math.sin(q.t * 31) * 1.5 : -7, q.t < 0.8 ? q.tip.z + Math.cos(q.t * 19) * 1.2 * s : q.tip.z, 1, q.t < 0.8 ? 6 : 1.6); if (q.t > 0.8) { q.want.x = c.x + Math.cos(q.a) * 2.8; q.want.z = c.z - Math.sin(q.a) * 2.8; } if (q.t > 3.6) q.hide(); }
      q.draw(dt, c);
    }
    { const o = this.cop; if (o.hold) { o.m.position.copy(o.hold.tip).y -= 0.55; o.m.rotation.set(Math.sin(this.T * 5) * 0.1, this.T, 0); } else if (o.on) { o.v.y -= 12 * dt; o.m.position.addScaledVector(o.v, dt); o.m.rotation.x += dt * 5; o.m.rotation.z += dt * 3; if (o.m.position.y < 0.45 && o.v.y < 0) { o.on = false; o.m.visible = false; const q = o.m.position; this.boom(q.x, q.z, 1.75, false); this.play('glass0', q.x, 0.5, q.z, 1.6, 0.8); this.play('metal', q.x, 0.5, q.z, 1.6, 0.6); for (const m of this.marks) if (m.on && Math.hypot(m.ring.position.x - o.to.x, m.ring.position.z - o.to.z) < 0.1) m.on = false; for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.283 + rnd(-0.3, 0.3); this.o.paper(q.x + Math.cos(a) * 0.4, 0.9, q.z + Math.sin(a) * 0.4, Math.cos(a) * 5, 0.9, Math.sin(a) * 5); } if (this.o.left() < 6) for (let i = 0; i < 1 + (this.stage > 1 ? 1 : 0); i++) this.o.mini(q.x + rnd(-0.5, 0.5), q.z + rnd(-0.5, 0.5)); } } }
    this.eyeF.set(this.on && this.gaze > 0, this.beam ? 1 : this.gaze, this.beam, this.T);
    { const q = this.on ? this.arms.find((x) => x.mode === 'wind' || x.mode === 'sweep') : undefined; this.fan.set(!!q, !q ? 0 : q.mode === 'wind' ? clamp(q.t / 1.45, 0, 1) : 1, q?.mode === 'sweep' ? clamp(((q.swA - this.fanA) * q.swD) / SPAN, 0, 1) : 0, this.T); }
    for (const m of this.marks) { if (m.on) { m.t += dt; if (m.t > m.dur + 0.8) m.on = false; } m.ring.visible = m.fill.visible = m.on; if (!m.on) continue; const k = clamp(m.t / m.dur, 0, 1); m.ring.scale.setScalar(m.r); m.fill.scale.setScalar(m.r * k); (m.ring.material as THREE.MeshBasicMaterial).opacity = 0.55 + 0.35 * Math.sin(this.T * (10 + k * 24)); (m.fill.material as THREE.MeshBasicMaterial).opacity = 0.10 + 0.22 * k; }
    for (const w of this.waves) { if (w.t > 0.6) { w.m.visible = false; continue; } w.t += dt; w.m.scale.setScalar(0.8 + w.t * 7); (w.m.material as THREE.MeshBasicMaterial).opacity = 0.35 * (1 - w.t / 0.6); }
  }
}
const tv = new V(), t0 = new V(), t1 = new V(), tn = new V(), bn = new V();
