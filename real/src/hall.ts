import { stick as stickTo } from './audio';
// 9F 大會議廳：六台投影機。蘇經理的眼睛被光照壞了，只看得到光裡的東西；打爆全部投影機就過關
import * as THREE from 'three';
import { Rig, P, mix, type Pose } from './rig';
import { push, sees, route, under } from './level';
import { slide, type Aim } from './shot';
import { beam, TX, TY, FAR } from './beams';
import { ang, step, type Host } from './f9';
import data from './level9.json';

const V = THREE.Vector3, rnd = (a: number, b: number) => a + Math.random() * (b - a), clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp, M = '蘇經理';
type Gen = Generator<number>;
/** 位置、高度、中間的方向、左右掃多少、往下幾度、一直轉的速度 */
const PJ: { x: number; z: number; y: number; a: number; amp: number; dn: number; spin?: number }[] = [
  { x: 9.62, z: -16.9, y: 0.86, a: Math.PI / 2, amp: 0.80, dn: -0.03 }, { x: 22.7, z: -21.75, y: 0.86, a: 0, amp: 0.92, dn: -0.03 }, { x: 16.4, z: -9.85, y: 0.86, a: Math.PI, amp: 0.92, dn: -0.03 },
  { x: 30.25, z: -21.2, y: 0.86, a: -0.95, amp: 0.68, dn: -0.03 }, { x: 19.6, z: -14.0, y: 2.42, a: 0, amp: 0, dn: 0.20, spin: 0.34 }, { x: 28.0, z: -14.4, y: 2.42, a: -Math.PI / 2, amp: 1.05, dn: 0.17 }];
const LEN = FAR + 1.5, NPJ = PJ.length, EVERY = 2;
/** 他巡邏會經過的地方 */
const WAY = [[29.6, -14.6], [27.6, -17.6], [22.0, -19.9], [16.0, -19.6], [10.1, -18.4], [10.0, -14.9], [16.4, -15.8], [19.6, -14.0], [22.0, -11.3], [28.0, -11.2]].map(([x, z]) => ({ x, z })), STAGE = { x: 29.9, z: -13.7 };
/** 結束後他癱坐的地方：講台旁邊 */
export const REST = { x: 29.75, z: -13.45, face: -Math.PI / 2 };
const SIT = P({ hip: [0, -0.36, -0.03], torso: [0.10, 0, 0], head: [0.04, 0, 0], thigh: [1.5, 1.46], open: [0.13, 0.13], knee: [1.42, 1.5], handL: [0.15, 0.80, 0.34], handR: [-0.15, 0.80, 0.34], tip: 1, curl: 0.35 });
const SLUMP = P({ ...SIT, torso: [0.52, 0, 0], head: [0.60, 0, 0.12], handL: [0.24, 0.62, 0.10], handR: [-0.24, 0.62, 0.10], tip: 0 });
export const TIRED = P({ hip: [0, -0.80, -0.05], pelvis: [-0.1, 0, 0], torso: [0.42, 0, 0], head: [0.35, 0.1, 0.1], thigh: [1.62, 1.5], open: [0.25, 0.2], knee: [0.25, 1.2], foot: [-0.6, 0], handL: [0.24, 0.12, 0.30], handR: [-0.22, 0.34, 0.42], curl: 0.4 });
/** 坐著的人舉手指向 a（和自己面向差多少） */
const POINT = (a: number, up: number): Pose => { const q = clamp(a, -2.35, 2.35), l = q >= 0, s = Math.sin(q), c = Math.cos(q), h: [number, number, number] = [(l ? 0.16 : -0.16) + s * 0.60, 1.12 + up * 0.5, 0.60 * c + 0.02]; return P({ ...SIT, torso: [0.02, q * 0.36, 0], head: [0, q * 0.58, 0], handL: l ? h : [0.16, 0.74, 0.22], handR: l ? [-0.16, 0.74, 0.22] : h, tip: 0, curl: 0.16 }); };
/** 蹲下來，頭從桌布底下探進去：一手撐地、一手掀著布 */
const PEEK = (k: number, t: number): Pose => P({ hip: [0, -0.58 * k, 0.09 * k], pelvis: [1.1 * k, 0, 0], torso: [0.70 * k, 0, 0.10 * k], head: [(-1.86 + Math.sin(t * 11) * 0.03) * k, (0.16 + Math.sin(t * 2.3) * 0.06) * k, (0.46 + Math.sin(t * 1.7) * 0.05) * k], thigh: [1.75 * k, 1.5 * k], open: [0.05 + 0.2 * k, 0.05 + 0.2 * k], knee: [1.8 * k, 1.7 * k], handL: [0.25 + 0.05 * k, 0.8 - 0.70 * k, 0.06 + 0.44 * k], handR: [-0.25, 0.8 - 0.14 * k, 0.06 + 0.36 * k], curl: 0.35 });
const GRAB = P({ torso: [0.30, 0, 0], head: [-0.12, 0, 0.12], thigh: [0.30, -0.12], knee: [0.3, 0.3], handL: [0.12, 1.28, 0.52], handR: [-0.12, 1.24, 0.54], curl: 0.75 });
type Mode = 'off' | 'talk' | 'patrol' | 'hunt' | 'seek' | 'look' | 'peek' | 'grab' | 'stun' | 'halt' | 'back' | 'out';
interface Proj { g: THREE.Group; cone: THREE.Mesh; lens: THREE.MeshBasicMaterial; hp: number; a: number; ph: number; k: number; f: THREE.Vector3; r: THREE.Vector3; u: THREE.Vector3; s: number; next: number }
interface Sitter { r: Rig; x: number; z: number; f: number; k: number; d: number; cur: Pose; dead: number; /** 趴下了 */ dn: boolean }

export class Hall {
  readonly L = { x: STAGE.x, z: STAGE.z, face: -Math.PI / 2, mode: 'off' as Mode, t: 0, ph: 0, cur: P({}) as Pose, dir: new V(), nav: 0, say: 6, im: 0, w: 0, wait: 0 };
  readonly pj: Proj[] = []; readonly sit: Sitter[] = []; /** 被照到多久、上一次被照到（或被聽到）之後過多久 */ hot = 0; lost = 99; /** 進門之後先讓玩家看一下 */ grace = 0; fear = 0; private K = { x: 0, z: 0 }; private T = 0; private point = 0; private was = -1; private tab = -1; private saw = false; private flash = 0; private pt = { x: 0, z: 0 }; private busted = false; private slide?: THREE.MeshStandardMaterial; private slideI = 1; private slump = 0; private hint = 0; private near2 = 9;
  constructor(private h: Host, private lin: Rig, src: Record<string, THREE.Object3D>, private root: THREE.Group, private lv: { room: { value: number }; mats: THREE.MeshStandardMaterial[] }) {
    {   // 講台上的小夾燈
      const st = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.5, metalness: 0.4 }), g = new THREE.Group(), a = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.02, 14), st), b = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.34, 8), st), c = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.055, 0.07, 14), st); this.bulb = new THREE.MeshBasicMaterial({ color: 0x080808 }); const d = new THREE.Mesh(new THREE.CircleGeometry(0.048, 14).rotateX(Math.PI / 2), this.bulb);
      a.position.y = 0.01; b.position.set(0.03, 0.18, 0); b.rotation.z = -0.18; c.position.set(0.09, 0.35, 0); d.position.set(0.09, 0.314, 0); g.add(a, b, c, d); g.position.set(29.12, 1.152, -12.72); root.add(g);
    }
    {   // 側門上面的出口燈牌：會議結束（簽完名）才亮
      const c = document.createElement('canvas'), q = c.getContext('2d')!; c.width = 256; c.height = 96; q.fillStyle = '#0f8a4a'; q.fillRect(0, 0, 256, 96); q.strokeStyle = '#e9fff2'; q.lineWidth = 5; q.strokeRect(7, 7, 242, 82); q.fillStyle = '#f2fff7'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.font = '700 50px sans-serif'; q.fillText('出口', 84, 50); q.font = '700 32px sans-serif'; q.fillText('EXIT', 190, 51);
      const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; this.exit = new THREE.MeshBasicMaterial({ map: tx, color: 0x0a0a0a }); const bx = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.20, 0.05), new THREE.MeshStandardMaterial({ color: 0x9a9c9a, roughness: 0.5 })), fc = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.18).rotateY(Math.PI), this.exit); fc.position.z = -0.0265; bx.add(fc); bx.position.set(17.65, 2.40, -9.34); root.add(bx);
    }
    this.slide = lv.mats.find((m) => m.name === 'slide2'); this.slideI = this.slide?.emissiveIntensity ?? 1;
    const gm = new THREE.MeshStandardMaterial({ color: 0xbfc3c4, roughness: 0.5, envMapIntensity: 0.4 }), c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = 4; c.height = 128; const gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, '#fff'); gr.addColorStop(0.25, '#6a6a6a'); gr.addColorStop(1, '#000'); g.fillStyle = gr; g.fillRect(0, 0, 4, 128); const lt = new THREE.CanvasTexture(c);
    // 光是四角錐，不是圓的：投影片是方的
    const cg = new THREE.CylinderGeometry(0.02, Math.SQRT2 * LEN, LEN, 4, 1, true).translate(0, -LEN / 2, 0).rotateY(Math.PI / 4).rotateX(-Math.PI / 2).scale(TX, TY, 1);
    for (const [i, q] of PJ.entries()) {
      const o = new THREE.Group(), bd = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.13, 0.30), gm), lens = new THREE.MeshBasicMaterial({ color: 0xffffff }), ln = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.05, 20).rotateX(Math.PI / 2), lens); ln.position.z = 0.17;
      const cone = new THREE.Mesh(cg, new THREE.MeshBasicMaterial({ map: lt, color: new THREE.Color(0.012, 0.0138, 0.0168), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })); cone.position.z = 0.18; cone.renderOrder = 6; o.add(bd, ln, cone); bd.castShadow = bd.receiveShadow = true; o.rotation.order = 'YXZ'; o.position.set(q.x, q.y, q.z); root.add(o);
      this.pj.push({ g: o, cone, lens, hp: 2, a: q.a, ph: i * 1.7, k: 1, f: new V(), r: new V(), u: new V(), s: i % 4, next: rnd(3, 8) });
    }
    for (const s of (data.seats as { seat: number; who: string; x: number; y: number; rz: number }[]).filter((q) => q.seat >= 300)) { const r = new Rig(src[s.who]); root.add(r.root); r.root.visible = false; r.root.position.set(s.x, 0, -s.y); r.root.rotation.y = Math.PI + s.rz; r.apply(SIT); this.sit.push({ r, x: s.x, z: -s.y, f: Math.PI + s.rz, k: 0, d: rnd(0, 0.22), cur: SIT, dead: 0, dn: false }); }
  }
  get mask(): number { return this.pj.reduce((m, q, i) => m | (q.hp <= 0 ? 1 << i : 0), 0); } get left(): number { return this.pj.filter((q) => q.hp > 0).length; }
  get ratio(): number { return this.pj.reduce((a, q) => a + Math.max(0, q.hp), 0) / (NPJ * 2); }
  get goal(): string { return `打壞投影機（${NPJ - this.left}／${NPJ}）`; }
  /** 開打前擺好；mask＝已經打壞的 */
  start(mask: number): void { this.next5 = 0;
    const { L } = this; L.x = STAGE.x; L.z = STAGE.z; L.face = -Math.PI / 2; L.mode = 'talk'; L.t = 0; L.cur = P({}); L.say = 7; L.im = 0; L.w = 0; L.wait = 0; this.lin.clean(); this.lin.root.visible = true; this.hot = 0; this.lost = 99; this.grace = 99; this.point = 0; this.tab = this.was = -1; this.saw = this.busted = false; this.slump = 0; this.fear = 0; this.hint = 0; this.here = false; this.light(0);
    this.pj.forEach((q, i) => { q.hp = mask & (1 << i) ? 0 : 2; q.k = q.hp ? 1 : 0; q.a = PJ[i].a; this.dress(q); }); for (const s of this.sit) { s.k = 0; s.cur = SIT; s.dead = 0; s.dn = false; s.r.clean(); s.r.root.visible = true; } this.lv.room.value = 1; if (this.slide) this.slide.emissiveIntensity = this.slideI;
  }
  /** 收掉：不在這一段的時候，人和光都不要留著 */
  stop(gone = true): void { this.L.mode = 'off'; for (const v of beam.uBp.value) v.w = 0; for (const q of this.pj) { q.cone.visible = false; q.lens.color.setScalar(0.01); } for (const s of this.sit) s.r.root.visible = !gone; this.hot = this.fear = 0; const b = this.h.beam; if (Math.abs(b.distance - 14) < 0.001) { b.position.set(21.2, 2.3, -3.2); b.target.position.set(18, 0, -3.2); b.target.updateMatrixWorld(); b.angle = 1.05; b.distance = 9; b.intensity = 0; } }
  /** 已經過關（105 以後）：蘇經理坐在地上，其他人趴著 */
  after(): void { this.stop(false); this.slump = 1; this.here = true; this.light(1); for (const q of this.pj) { q.hp = 0; this.dress(q); } for (const s of this.sit) { s.cur = SLUMP; s.dn = true; s.r.apply(SLUMP); s.r.root.visible = true; } if (this.slide) this.slide.emissiveIntensity = 0; }
  private dress(q: Proj): void { const on = q.hp > 0; q.cone.visible = on; q.lens.color.setScalar(on ? 1 : 0.01); q.g.rotation.x = on ? PJ[this.pj.indexOf(q)].dn : 0.34; q.g.rotation.z = on ? 0 : 0.12; }
  near(x: number, y: number, z: number): boolean { return (this.L.mode !== 'off' && y < 1.75 && Math.hypot(x - this.L.x, z - this.L.z) < 0.35) || (y < 1.35 && this.sit.some((s) => s.r.root.visible && Math.hypot(x - s.x, z - s.z) < 0.32)); }
  targets(p: THREE.Vector3): THREE.Vector3[] { return this.pj.map((q, i) => ({ q, c: PJ[i] })).filter((o) => o.q.hp > 0).sort((a, b) => Math.hypot(a.c.x - p.x, a.c.z - p.z) - Math.hypot(b.c.x - p.x, b.c.z - p.z)).slice(0, 3).map((o) => new V(o.c.x, o.c.y + (o.c.y > 2 ? -0.42 : 0.42), o.c.z)); }
  /** 聽到聲音、或看到你：記住位置 */
  private hear(seen: boolean, mute = false): void { const { L, h } = this, p = h.player.p; this.K.x = p.x; this.K.z = p.z; this.lost = 0; if (['stun', 'grab', 'halt', 'back', 'out', 'off'].includes(L.mode)) return; const calm = L.mode === 'talk' || L.mode === 'patrol' || L.mode === 'look'; if (seen ? L.mode !== 'hunt' && !(L.mode === 'peek' && L.t > 0.2) : calm) { L.mode = seen ? 'hunt' : 'seek'; L.t = 0; L.nav = 0; if (mute) return; /* 打到投影機的那一下：只聽得到機器壞掉，他照樣會走過來 */ const at = stickTo(L, 1.5); h.au.play(seen ? 'groan1' : 'groan3', { at, v: seen ? 1.5 : 0.8, r: seen ? 0.95 : 0.75, ref: 4 }); if (!seen && Math.random() < 0.6) h.line('m8', M, '誰……在講話？'); } }
  /** 子彈；回傳有沒有打到東西 */
  foes(): THREE.Vector3[] { return this.pj.flatMap((q, i) => (q.hp > 0 ? [new V(PJ[i].x, PJ[i].y, PJ[i].z)] : [])); }
  shot(A: Aim): boolean {
    for (const [i, q] of this.pj.entries()) { const c = PJ[i]; if (q.hp > 0 && A.point(new V(c.x, c.y, c.z), 0.26, 0.35).k) { this.hear(false, true); q.hp--; const at = { x: c.x, y: c.y, z: c.z }, { au } = this.h; au.play('hit', { at, v: 1.3, r: 1.25, ref: 2 }); au.play('metal', { at, v: 0.9, r: 1.7, ref: 2 }).stop(0.5); au.play('spark', { at, v: 0.9, r: 1.1, ref: 2, offset: rnd(0, 2) }).stop(0.45); if (q.hp > 0) { const f = au.play('gen', { at, v: 0.22, r: 2.3, ref: 2, offset: 1 }); f.rate?.linearRampToValueAtTime(1.7, au.ctx.currentTime + 0.25); f.rate?.linearRampToValueAtTime(2.2, au.ctx.currentTime + 0.6); f.stop(0.55); }   /* 風扇卡一下又轉起來 */ q.k = 0.4; if (q.hp <= 0) this.broke(q, at); return true; } }
    this.hear(false); const { L } = this; if (L.mode !== 'off' && L.mode !== 'out' && L.mode !== 'halt' && L.mode !== 'back') { const b = A.body(this.lin); if (b.k) { b.hit(); const at = stickTo(L, 1.3); this.h.au.play('soft' + Math.floor(rnd(0, 3)), { at }); this.h.au.play('groan' + (3 + Math.floor(rnd(0, 3))), { at, v: 0.8, r: 0.8 }); if (L.im <= 0) { L.mode = 'stun'; L.t = 0; L.im = 4.2; } if (!this.busted) { this.busted = true; this.h.say('', '他停了一下。打不倒，趁現在換位置。', 3); } return true; } }
    for (const s of this.sit) { const b = A.body(s.r); if (b.k) { b.hit(); s.dead = 1.2; this.h.au.play('soft1', { at: { x: s.x, y: 1.1, z: s.z } }); return true; } } return false;
  }
  private next5 = 0;
  private broke(q: Proj, at: { x: number; y: number; z: number }): void {
    const { h } = this, n = this.left; this.dress(q); h.shake = 0.3;
    // 機器壞掉：燈泡爆開 → 電線冒火花 → 風扇越轉越慢，停下來
    const { au } = h, now = au.ctx.currentTime, m = { at, ref: 2 }; au.play('boom', { ...m, v: 0.35, r: 2.4 }); au.play('glass0', { ...m, v: 1.3, r: 1.2 }); au.play('glass1', { ...m, v: 0.8, r: 0.9, delay: 0.09 }); au.play('spark', { ...m, v: 1.1, r: 0.9, offset: rnd(0, 2) }).stop(0.9); au.play('interf', { ...m, v: 0.7, r: 1.5, delay: 0.05 });
    const fan = au.play('gen', { ...m, v: 0.45, r: 2.4, offset: 1 }); fan.rate?.setValueAtTime(2.4, now); fan.rate?.linearRampToValueAtTime(0.35, now + 1.7); fan.stop(1.7); au.play('latch', { ...m, v: 0.7, r: 0.7, delay: 1.75 }); if (!n) { h.run(() => this.finish()); return; } h.goal(this.goal, false); this.next5 = 1.9;   /* 等機器停了才講，不要蓋在一起 */ if ((NPJ - n) % EVERY === 0) h.auto(); if (n === 1) h.banner('剩最後一台', '它掃得很快，算好時間');
  }
  /** 過關：光全部滅了，他什麼都看不到 */
  private *finish(): Gen { const { h, L } = this; L.mode = 'halt'; L.t = 0; h.goal(this.goal, false); h.goal('跟著蘇經理'); h.hum(0.02); h.au.play('pdown', { v: 1, r: 0.8 }); if (this.slide) this.slide.emissiveIntensity = 0; this.hot = 0; yield 2.6; yield h.line('m6', M, '沒有……下一頁了。', 0.9);
    // 慢慢走回講台。經過的人一個一個趴下
    this.pace = clamp(Math.hypot(REST.x - L.x, REST.z - L.z) / 8, 1.05, 2.1); this.here = false; L.mode = 'back'; L.t = 0; L.nav = 0; h.au.play('latch', { at: { x: 29.2, y: 1.2, z: -12.5 }, v: 0.7, r: 0.8 }); this.light(1);
    for (let t = 0; !this.here && t < 20; t += 0.1) yield 0.1; this.here = true; L.t = 0; yield 1.1;
    // 對著暗掉的大螢幕按兩下遙控器，沒有反應
    for (let i = 0; i < 2; i++) { h.au.play('latch', { at: stickTo(L, 1.1), v: 0.6, r: 1.9 }); yield 0.75; } yield 0.5; this.slump = 1; for (const s of this.sit) if (!s.dn) { this.fall(s); yield 0.09; } L.mode = 'out'; L.t = 0; h.au.play('soft0', { at: stickTo(L, 0.3), v: 1.1, r: 0.8, delay: 0.4 }); yield 2.2; this.done(); }
  done: () => void = () => {};
  private fall(s: Sitter): void { s.dn = true; this.h.au.play('cloth', { at: { x: s.x, y: 0.8, z: s.z }, v: 0.7, r: rnd(0.6, 0.9) }); this.h.au.play('soft1', { at: { x: s.x, y: 0.8, z: s.z }, v: 0.35, r: 0.8, delay: 0.35 }); }
  /** 走回講台的速度、到了沒；講台上的小燈（投影機全滅之後才亮，讓人知道要往哪走） */
  private pace = 1.2; private here = false; private lamp = 0; private bulb?: THREE.MeshBasicMaterial;
  private exit?: THREE.MeshBasicMaterial; sign(on: boolean): void { this.exit?.color.setScalar(on ? 1.5 : 0.035); }
  private light(k: number): void { this.lamp = k; this.bulb?.color.setRGB(0.03 + 2.2 * k, 0.03 + 1.5 * k, 0.03 + 0.8 * k); }
  get walking(): boolean { return this.L.mode === 'back'; }
  /** 光照到的比例：站著看胸口和頭，蹲著看低一點的地方 */
  private lit(q: Proj, c: { x: number; y: number; z: number }, x: number, y: number, z: number): boolean { const dx = x - c.x, dy = y - c.y, dz = z - c.z, d = dx * q.f.x + dy * q.f.y + dz * q.f.z; if (d < 0.35 || d > FAR) return false; const u = (dx * q.r.x + dz * q.r.z) / d, v = (dx * q.u.x + dy * q.u.y + dz * q.u.z) / d; return Math.abs(u) < TX && Math.abs(v) < TY && sees({ x: c.x + q.f.x * 0.32, y: c.y, z: c.z + q.f.z * 0.32 }, { x, y, z }); }
  private lights(dt: number): void {
    const { h } = this, p = h.player.p, n = this.left, sp = n === 1 ? 2.1 : n <= 3 ? 1.22 : 1, ys = h.under ? [] : h.player.crouch ? [0.55, 0.92] : [1.05, 1.48]; let hot = false, best: Proj | null = null, bd = 1e9;
    for (const [i, q] of this.pj.entries()) {
      const c = PJ[i], w = beam.uBp.value[i]; if (q.hp <= 0) { q.k = Math.max(0, q.k - dt * 3); w.w = q.k > 0.05 ? q.k * 3 * (Math.random() < 0.4 ? 0 : 1) : 0; continue; } q.k = lerp(q.k, 1, 1 - Math.exp(-dt * 5)); q.ph += dt * sp * 0.52; q.a = c.spin ? q.a + dt * c.spin * sp : c.a + Math.sin(q.ph) * c.amp; const dn = c.dn; q.g.rotation.y = q.a; q.g.rotation.x = dn; q.f.set(Math.sin(q.a) * Math.cos(dn), -Math.sin(dn), Math.cos(q.a) * Math.cos(dn)); q.r.set(-q.f.z, 0, q.f.x).normalize(); q.u.crossVectors(q.r, q.f);
      if ((q.next -= dt) < 0) { q.next = rnd(6, 11); q.s = (q.s + 1) % 4; h.au.play('latch', { at: { x: c.x, y: c.y, z: c.z }, v: 0.8, r: 1.7, ref: 3 }); q.k = 0.25; }
      w.set(c.x + q.f.x * 0.2, c.y + q.f.y * 0.2, c.z + q.f.z * 0.2, 3.2 * q.k); beam.uBf.value[i].copy(q.f); beam.uBs.value[i] = q.s; (q.cone.material as THREE.MeshBasicMaterial).color.setRGB(0.012 * q.k, 0.0138 * q.k, 0.0168 * q.k);
      if (!hot && ys.some((y) => this.lit(q, c, p.x, y, p.z))) hot = true; const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), s = Math.abs(ang(Math.atan2(dx, dz) - q.a)) * 3 + d * 0.06; if (s < bd) { bd = s; best = q; }
    }
    if (best) { const c = PJ[this.pj.indexOf(best)], b = h.beam; b.position.set(c.x, c.y, c.z); b.target.position.set(c.x + best.f.x * 6, c.y + best.f.y * 6, c.z + best.f.z * 6); b.target.updateMatrixWorld(); b.angle = 0.21; b.intensity = 13 * best.k; b.distance = 14; }
    this.grace -= dt; if (this.grace > 0 || h.gone || h.busy || p.z > -9.4) hot = false; const was = this.hot; this.hot = hot ? this.hot + dt : 0; if (hot && !was) { h.au.play('interf', { v: 0.35, r: 1.8 }).stop(0.35); this.flash = 1; } if (this.hot > 0.12) { if (this.point < 0.3) { h.au.play('cloth', { v: 0.9, r: 0.8 }); h.au.play('creak2', { v: 0.6, r: 1.2 }); } this.point = 1.1; if (this.hot > 0.3) this.hear(true); } this.point = Math.max(0, this.point - dt); this.flash = Math.max(0, this.flash - dt * 1.6);
  }
  /** 畫面被光照到的那種白 */
  get burn(): number { return this.hot > 0 ? 0.10 + 0.035 * Math.sin(this.T * 31) + this.flash * 0.12 : this.flash * 0.10; }
  tick(dt: number, fru: THREE.Frustum): void {
    if (this.next5 > 0 && (this.next5 -= dt) <= 0 && !this.h.gone && this.h.phase === 104 && this.L.mode !== 'halt' && this.L.mode !== 'back' && this.L.mode !== 'out' && this.L.mode !== 'off') this.h.line('m5', M, '……下一頁。');
    const { h, L } = this, p = h.player.p; if (L.mode === 'off') { h.pl(5, 0); h.pl(6, 0); if (this.slump) this.crowd(dt, fru); return; } this.T += dt; L.t += dt; L.im -= dt; const live = L.mode !== 'halt' && L.mode !== 'back' && L.mode !== 'out'; if (live || L.mode === 'halt' || L.mode === 'back') this.lights(dt);
    const n = this.left; this.lv.room.value = lerp(this.lv.room.value, live && n ? 0.15 + n * 0.022 : 0.13, 1 - Math.exp(-dt * 5)); this.crowd(dt, fru);
    // 進出桌子底下
    const u = under(p.x, p.z); if (u !== this.tab) { if (u >= 0) this.saw = L.mode === 'hunt' && (this.lost < 0.7 || (this.near2 < 3.2 && sees({ x: L.x, y: 1.5, z: L.z }, { x: p.x, y: 0.9, z: p.z }))); this.tab = u; }
    this.brain(dt); this.body(dt);
    // 第五盞補光：平常是大螢幕的光；他探頭進來的時候照著他的臉
    this.glow(dt, live);
    if (L.mode === 'peek' && L.t > 0.35) { const f = this.lin.bone('Head').getWorldPosition(new V()), dx = p.x - f.x, dz = p.z - f.z, l = Math.hypot(dx, dz) || 1; h.plAt(4, f.x + (dx / l) * 0.42, f.y + 0.02, f.z + (dz / l) * 0.42); h.pl(4, 0.16 * clamp((L.t - 0.35) / 0.3, 0, 1), 0xd6efe4); } else if (this.lamp > 0) { h.plAt(4, 29.55, 1.55, -12.85); h.pl(4, 2.6 * this.lamp, 0xffc98a); } else { h.plAt(4, 29.4, 1.7, -15.9); h.pl(4, live ? 1.3 : 0, 0xdfeaff); } const d = Math.hypot(p.x - L.x, p.z - L.z); this.near2 = d; const k = L.mode === 'hunt' || L.mode === 'peek' || L.mode === 'grab' ? clamp(1.15 - d / 11, 0.35, 1) : L.mode === 'seek' || L.mode === 'look' ? clamp(0.9 - d / 10, 0.2, 0.7) : live ? 0.16 : 0; this.fear = Math.max(k, this.fear - dt * 0.5);
    if (live && this.hint < 1 && u < 0 && under(p.x, p.z, 0.75) >= 0 && this.grace < 0) { this.hint = 1; h.say('', '{crouch}，往桌子走，可以鑽進去。', 4); }
  }
  /** 只跟著蘇經理的兩盞燈：正面補光看得到臉和衣服，背後的輪廓光讓他從黑暗裡分出來；被投影機掃到就整個亮起來 */
  private shine = 0;
  private glow(dt: number, live: boolean): void {
    const { h, L } = this, p = h.cam.position, dx = p.x - L.x, dz = p.z - L.z, l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l, low = L.mode === 'out' ? 0.8 : L.mode === 'peek' && L.t > 0 ? 0.55 : 0;
    const on = live && this.pj.some((q, i) => q.hp > 0 && this.lit(q, PJ[i], L.x, 1.35, L.z)); this.shine += ((on ? 1 : 0) - this.shine) * (1 - Math.exp(-dt * 9));
    const f = Math.min(1.0, l * 0.5), far = clamp((l - 3) / 9, 0, 1), scr = live ? clamp((L.x - 26.5) / 2.5, 0, 1) : 0 /* 背後是亮的大螢幕，不補強就只剩黑影 */, k = L.mode === 'peek' && L.t > 0 ? 0.35 : 1;
    h.plAt(5, L.x + ux * f - uz * 0.55, 1.78 - low, L.z + uz * f + ux * 0.55); h.pl(5, (0.8 + far * 0.7 + this.shine * 1.7 + scr * 3.2) * k, live ? 0xd4e2ff : 0xffe2bd);
    h.plAt(6, L.x - ux * 0.62 + uz * 0.45, 2.02 - low, L.z - uz * 0.62 - ux * 0.45); h.pl(6, (1.1 + far * 0.7 + this.shine) * k, 0xb8d0ff);
  }
  private crowd(dt: number, fru: THREE.Frustum): void {
    const p = this.h.player.p, S = new THREE.Sphere(new V(), 0.95); for (const s of this.sit) {
      S.center.set(s.x, 0.85, s.z); const on = fru.intersectsSphere(S); s.r.root.visible = on; s.dead = Math.max(0, s.dead - dt); const up = this.point > 0 && !s.dn ? 1 : 0; s.k = clamp(s.k + (up ? dt / 0.34 : -dt / 0.7), -s.d, 1); if (!on) continue; const a = ang(Math.atan2(p.x - s.x, p.z - s.z) - s.f), d = Math.hypot(p.x - s.x, p.z - s.z), b = Math.sin(this.T * 1.1 + s.d * 40) * 0.01;
      const q = s.dn ? SLUMP : s.k > 0 ? POINT(a, clamp((this.h.cam.position.y - 1.15) / Math.max(1, d), -0.4, 0.5)) : { ...SIT, torso: [0.10 + b, 0, 0] as [number, number, number] }; s.cur = mix(s.cur, q, 1 - Math.exp(-dt * (s.dn ? 2.2 : 8))); s.r.apply(s.cur, s.k > 0.1 ? 0 : this.T * 0.6 + s.d * 9);
    }
  }
  private go(x: number, z: number, sp: number, dt: number): number { const { L } = this, d = Math.hypot(x - L.x, z - L.z); if (d < 0.12) return d; if ((L.nav -= dt) < 0) { L.nav = 0.16; const direct = sees({ x: L.x, y: 0.4, z: L.z }, { x, y: 0.4, z }) && d < 1.2, r = direct ? new V(x - L.x, 0, z - L.z).normalize() : route(L, { x, z }); if (r) L.dir.copy(r); } const px = L.x, pz = L.z; L.x += L.dir.x * sp * dt; L.z += L.dir.z * sp * dt; push(L, 0.22); this.moved = Math.hypot(L.x - px, L.z - pz); return d; }
  private moved = 0;
  private brain(dt: number): void {
    const { h, L } = this, p = h.player.p, dx = p.x - L.x, dz = p.z - L.z, d = Math.hypot(dx, dz), stop = this.tab >= 0; this.moved = 0; if (L.mode === 'halt' || L.mode === 'out') return; if (L.mode === 'back') { if (!this.here) { if (d < 0.85) { const k = (0.85 - d) * 3.2 * dt, l = d || 1, s = Math.sign(L.dir.x * dz - L.dir.z * dx) || 1; L.x += (-dx / l) * k * 0.7 + L.dir.z * s * k * 1.3; L.z += (-dz / l) * k * 0.7 - L.dir.x * s * k * 1.3; push(L, 0.22); } const far = this.go(REST.x, REST.z, this.pace, dt); if (far < 0.22 || (far < 1.2 && d < 0.95)) { this.here = true; L.t = 0; L.face = ang(L.face); } for (const s of this.sit) if (!s.dn && Math.hypot(s.x - L.x, s.z - L.z) < 2.6) this.fall(s); } return; } this.lost += dt; if (h.gone) return;
    // 聽得到跑步；手電筒直接照到他，他也會發現
    if (this.grace < 0 && !stop) { if (h.noise > 5 && d < 6.5 && Math.hypot(h.player.v.x, h.player.v.z) > 2.4) this.hear(false); if (h.torchOn && d < 9) { const c = h.cam, f = new V(0, 0, -1).applyQuaternion(c.quaternion), o = new V(L.x, 1.45, L.z).sub(c.position).normalize(); if (f.dot(o) > 0.965 && sees(c.position, { x: L.x, y: 1.45, z: L.z })) this.hear(d < 4.5); } }
    const calm = () => { L.mode = this.left <= NPJ - EVERY ? 'patrol' : 'talk'; L.t = 0; L.nav = 0; L.wait = 0; let b = -1e9; WAY.forEach((w, i) => { const q = Math.min(9, Math.hypot(w.x - p.x, w.z - p.z)) - 0.35 * Math.hypot(w.x - L.x, w.z - L.z) + rnd(0, 1.5); if (q > b) { b = q; L.w = i; } }); };   /* 找不到人就往離你遠的地方走，讓你喘口氣 */
    const grab = () => { L.mode = 'grab'; L.t = 0; h.au.play('metal', { v: 0.5, r: 0.5 }); h.hurt(L.x, L.z); this.grace = 6.5; this.hot = 0; if (!h.gone) h.line('m7', M, '坐下。'); this.lost = 9; };
    if ((L.mode === 'hunt' || L.mode === 'seek' || L.mode === 'look' || (L.mode === 'patrol' && d < 0.62)) && !stop && d < 0.80 && sees({ x: L.x, y: 1, z: L.z }, { x: p.x, y: 1, z: p.z })) { grab(); return; }
    if (L.mode === 'talk') { if (Math.hypot(L.x - STAGE.x, L.z - STAGE.z) > 0.3) this.go(STAGE.x, STAGE.z, 1.15, dt); if (this.left <= NPJ - EVERY) calm(); }
    else if (L.mode === 'patrol') { const w = WAY[L.w]; if (L.wait > 0) L.wait -= dt; else if (this.go(w.x, w.z, 1.15, dt) < 0.35) { L.wait = rnd(0.8, 2.2); L.w = (L.w + (Math.random() < 0.8 ? 1 : 3)) % WAY.length; L.nav = 0; } }
    else if (L.mode === 'hunt') { if (this.saw && stop) { this.edge(); L.mode = 'peek'; L.t = -9; L.nav = 0; return; } const q = this.go(this.K.x, this.K.z, 2.75, dt); if ((q < 0.55 || L.t > 9) && this.lost > 0.3) { L.mode = 'look'; L.t = 0; } if (this.lost > 4) { L.mode = 'look'; L.t = 1.2; } }
    else if (L.mode === 'seek') { const q = this.go(this.K.x, this.K.z, 1.95, dt); if (q < 0.6 || this.lost > 6.5) { L.mode = 'look'; L.t = 0; } }
    else if (L.mode === 'look') { if (L.t > 2.6 && this.lost > 4) calm(); }
    else if (L.mode === 'peek') { if (L.t < 0) { const q = this.go(this.pt.x, this.pt.z, 2.3, dt); L.t = Math.min(L.t, -0.01); if (q < 0.3) L.t = 0; else if (this.lost > 7) { L.mode = 'look'; L.t = 0; } } else { if (L.t < dt * 1.5) h.au.play('creak3', { at: stickTo(L, 0.8), v: 1.1, r: 0.7 }); if (L.t > 0.85 && this.was < 0.85) { h.au.play(stop && d < 2.4 ? 'ljump' : 'groan3', { at: stickTo(L, 0.6), v: stop && d < 2.4 ? 0.6 : 0.7 }); if (stop && d < 2.4) h.shake = 0.25; } if (L.t > 1.55 && this.was < 1.55 && stop && d < 1.28) { this.saw = false; grab(); return; } this.was = L.t; if (L.t > 2.5) { this.saw = false; L.mode = 'look'; L.t = 0.6; this.was = -1; } } if (!stop && L.t >= 0 && d < 1.0 && L.t > 0.5) grab(); }
    else if (L.mode === 'grab') { if (L.t > 1.7 && L.t - dt <= 1.7 && !h.gone) h.say('', '他站住了。趁現在躲進暗的地方。', 3); if (L.t > 3.4) { L.mode = 'look'; L.t = 0; this.lost = Math.max(this.lost, 2.5); } }
    else if (L.mode === 'stun') { if (L.t > 1.6) { L.mode = 'seek'; L.t = 0; L.nav = 0; } }
    if (this.moved > 0.001 && (L.mode === 'talk' || L.mode === 'patrol') && (L.say -= dt) < 0 && !h.busy) { L.say = rnd(10, 16); if (Math.random() < 0.5) h.line('m1', M, '還沒有結論。'); else h.line('m2', M, '誰都……不准走。'); } if (L.mode === 'talk' && this.moved === 0 && (L.say -= dt) < 0 && !h.busy) { L.say = rnd(9, 14); h.line('m1', M, '還沒有結論。'); }
  }
  /** 你鑽進去的那張桌子，離你最近的邊 */
  private edge(): void { const [x, y, l, w] = (data as unknown as { tab: number[][] }).tab[this.order()], p = this.h.player.p, z = -y, L: { x: number; z: number }[] = [{ x: clamp(p.x, x - l / 2, x + l / 2), z: z - w / 2 - 0.27 }, { x: clamp(p.x, x - l / 2, x + l / 2), z: z + w / 2 + 0.27 }, { x: x - l / 2 - 0.27, z: clamp(p.z, z - w / 2, z + w / 2) }, { x: x + l / 2 + 0.27, z: clamp(p.z, z - w / 2, z + w / 2) }]; const s = L.map((q) => ({ q, d: Math.hypot(q.x - p.x, q.z - p.z) * 1.6 + Math.hypot(q.x - this.L.x, q.z - this.L.z) })).sort((a, b) => a.d - b.d)[0].q, o = { ...s }; push(o, 0.22); this.pt = o; }
  /** under() 回傳的是碰撞盒的編號，換成第幾張桌子 */
  private order(): number { const p = this.h.player.p, T = (data as unknown as { tab: number[][] }).tab; let b = 0, bd = 1e9; T.forEach(([x, y, l, w], i) => { const d = Math.max(Math.abs(p.x - x) - l / 2, Math.abs(p.z + y) - w / 2); if (d < bd) { bd = d; b = i; } }); return b; }
  private body(dt: number): void {
    const { h, L } = this, p = h.player.p, dx = p.x - L.x, dz = p.z - L.z; let q: Pose = P({}), rate = 8; const sp = this.moved / Math.max(dt, 1e-4), s = Math.sin(L.t * 1.3);
    if (sp > 0.3) { const o = L.ph, run = L.mode === 'hunt' || (L.mode === 'peek' && L.t < 0); L.ph += sp * dt * (run ? 2.35 : 2.6); q = step(L.ph, run ? 0.9 : L.mode === 'seek' ? 0.5 : 0.12); rate = 12; if (Math.sign(Math.sin(o)) !== Math.sign(Math.sin(L.ph))) h.au.play('shoe' + Math.floor(rnd(0, 5)), { ref: 3.6, at: stickTo(L, 0.1), v: run ? 1.7 : 1.1, r: 0.82 }); }
    else if (L.mode === 'talk') q = P({ torso: [0.05, s * 0.12, 0], head: [0.05, -s * 0.25, 0.03], handL: [0.26, 0.86, 0.06], handR: [-0.30 + s * 0.1, 1.18 + Math.sin(L.t * 2.1) * 0.06, 0.34], curl: 0.2 });
    else if (L.mode === 'look' || L.mode === 'patrol') q = P({ torso: [0.16, Math.sin(this.T * 1.9) * 0.45, 0], head: [-0.05, Math.sin(this.T * 1.9 - 0.5) * 0.85, 0.12], handL: [0.24, 0.95, 0.30], handR: [-0.24, 0.92, 0.32], curl: 0.25 });
    else if (L.mode === 'peek' && L.t >= 0) { const k = clamp(L.t / 0.8, 0, 1) * clamp((2.5 - L.t) / 0.5, 0, 1); q = PEEK(k * k * (3 - 2 * k), this.T); rate = 14; }
    else if (L.mode === 'grab') q = L.t < 0.8 ? GRAB : P({ torso: [0.10, 0, 0], head: [0.25, 0, 0.1] }); else if (L.mode === 'stun') { q = P({ torso: [-0.05, 0, 0], head: [-0.1, 0, 0.1], thigh: [-0.1, 0.35], knee: [0.3, 0.4], hip: [0, -0.08, -0.06], handL: [0.12, 1.32, 0.22], handR: [-0.12, 1.36, 0.20] }); }
    else if (L.mode === 'halt') q = P({ torso: [0.06, Math.sin(L.t * 0.9) * 0.3, 0], head: [-0.08, Math.sin(L.t * 0.9 - 0.4) * 0.7, 0], handL: [0.22, 1.05, 0.42], handR: [-0.22, 1.02, 0.44], curl: 0.12 }); else if (L.mode === 'out') { q = L.t < 0.7 ? P({ hip: [0, -0.46, 0], torso: [0.4, 0, 0], head: [0.4, 0, 0], thigh: [0.25, 0.1], knee: [1.65, 1.5], foot: [1, 1] }) : TIRED; rate = 6; }
    if (L.mode === 'back') { if (sp > 0.3) q = { ...q, torso: [0.24, q.torso[1], 0], head: [0.40, 0, 0.05] }; else { q = L.t < 0.9 ? P({ torso: [0.12, 0, 0], head: [0.20, 0, 0] }) : P({ torso: [0.05, -0.35, 0], head: [-0.12, -0.75, 0], handR: [-0.30, 1.16, 0.40], handL: [0.24, 0.86, 0.08], curl: 0.45 }); rate = 5; } }
    const f = sp > 0.3 ? Math.atan2(L.dir.x, L.dir.z) : L.mode === 'back' || L.mode === 'out' ? REST.face : L.mode === 'peek' || L.mode === 'grab' ? Math.atan2(dx, dz) : L.mode === 'talk' ? -Math.PI / 2 + s * 0.2 : L.face; L.face += clamp(ang(f - L.face), -7 * dt, 7 * dt); slide(L, this.lin, dt);
    L.cur = mix(L.cur, q, 1 - Math.exp(-dt * rate)); this.lin.apply(L.cur); this.lin.root.position.set(L.x, 0, L.z); this.lin.root.rotation.y = L.face;
  }
}
