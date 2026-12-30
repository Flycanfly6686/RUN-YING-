// 隨機小驚嚇：平靜的時候偶爾發生一件不對勁的事，每次玩都不一樣。只嚇人，不影響劇情、敵人和存檔
import * as THREE from 'three';
import { push, sees } from './level';
import { P, Rig } from './rig';
import type { Sound } from './audio';

export interface Mate { gone: boolean; turned: boolean; look: number; typing: { stop(t?: number): void } | null; head(): THREE.Vector3 }
export interface ScareHost {
  scene: THREE.Scene; cam: THREE.PerspectiveCamera; au: Sound; player: { p: THREE.Vector3 }; crew: Mate[]; type(i: number): void;
  readonly fn: number; readonly phase: number; readonly yaw: number; readonly torchOn: boolean; readonly gone: boolean;
  calm(): boolean; clear(x: number, z: number): boolean; flick(t: number): void; dim(k: number): void; src(): THREE.Object3D | null;
}
type Gen = Generator<number, void>; const V = THREE.Vector3, rnd = (a: number, b: number) => a + Math.random() * (b - a), pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
/** 桌上的螢幕：Blender 座標 x, y, 桌面高, 轉角 */
const MON: Record<number, number[][]> = {
  12: [[2.18, 2.02, .74, -.006], [3.78, 2.02, .74, -.03], [5.38, 2.02, .74, .014], [6.98, 2.02, .74, .097], [2.22, 2.58, .74, 3.102], [3.82, 2.58, .74, -3.042], [5.42, 2.58, .74, 3.049], [7.02, 2.58, .74, 3.061], [2.18, 6.42, .74, -.024], [3.78, 6.42, .74, -.113], [5.38, 6.42, .74, -.034], [6.98, 6.42, .74, -.064], [2.22, 6.98, .74, 3.028], [3.82, 6.98, .74, 3.124], [5.42, 6.98, .74, 3.064], [7.02, 6.98, .74, -3.109]],
  7: [[6.2, .28, .74, -3.142]], 4: [[13.5, 6.35, 1.08, 0], [4.2, .91, .74, -3.142], [6.4, .91, .74, -3.142], [8.6, .91, .74, -3.142]],
};
const TEXT = ['你還在嗎？', '小穎，請回座位。', '歡迎回來。', '工作尚未完成。', '不要回頭。', '下班時間：無'];
const WHISPER: Record<number, string[]> = { 12: ['v_c2', 'v_c1'], 9: ['v_m2', 'v_m1'], 7: ['v_a27'], 2: ['v_a28', 'v_c5'], 1: ['v_a28', 'v_c5'] };
export type ScareName = 'torch' | 'ghost' | 'steps' | 'screen' | 'typing' | 'voice' | 'heads' | 'dip' | 'thud';
/** 哪個階段可以發生什麼。9F、7F、2F、1F 的腳步聲是用來判斷敵人位置的，不放假的腳步聲；4F 要聽人資長，也不放聲響 */
const LIST = (fn: number, ph: number): ScareName[] => {
  if (fn === 12) return ph === 1 ? ['heads', 'steps', 'thud', 'dip', 'voice', 'torch'] : ph >= 20 && ph <= 23 || ph === 26 ? ['steps', 'screen', 'screen', 'typing', 'ghost', 'voice', 'torch', 'thud'] : [];
  if (fn === 9) return ph === 101 || ph === 102 || ph === 105 || ph === 106 ? ['torch', 'ghost', 'thud', 'voice', 'dip'] : [];
  if (fn === 7) return ph >= 201 && ph <= 204 || ph === 206 ? ['screen', 'typing', 'ghost', 'voice', 'thud', 'torch'] : [];
  if (fn === 4) return ph >= 301 && ph <= 303 ? ['screen', 'torch', 'dip'] : [];
  if (fn === 2) return ph === 401 || ph === 402 || ph === 405 ? ['dip', 'voice', 'torch', 'thud'] : [];
  return ph === 501 ? ['thud', 'voice', 'torch', 'dip'] : [];
};
/** 一層只會有一次的 */
const ONCE = new Set<ScareName>(['ghost', 'steps', 'heads', 'voice']);

export class Scares {
  private t = rnd(22, 42); private g: Gen | null = null; private wait = 0; private last: ScareName[] = []; private used = new Set<string>(); private undo: (() => void) | null = null; private at = 0; private k = 1; now: ScareName | null = null;
  private ghost: Rig | null = null; private scr: THREE.Mesh | null = null; private cv = document.createElement('canvas'); private tex: THREE.CanvasTexture | null = null;
  constructor(private h: ScareHost, private auto: boolean) {}
  /** 換樓層、重來、讀檔：重新倒數 */
  reset(): void { this.stop(); this.t = rnd(20, 40); this.at = this.h.fn; }
  private stop(): void { this.g = null; this.now = null; this.undo?.(); this.undo = null; }
  tick(dt: number): void {
    const h = this.h; if (h.fn !== this.at) { this.reset(); this.used.clear(); }
    if (this.g) { if (h.gone) { this.stop(); return; } this.wait -= dt; let n = 0; while (this.g && this.wait <= 0 && n++ < 6) { const r = this.g.next(); if (r.done) { this.stop(); break; } this.wait += r.value; } return; }
    if (!this.auto || !h.calm()) return; const L = LIST(h.fn, h.phase); if (!L.length) return;
    this.t -= dt; if (this.t > 0) return;
    const ok = L.filter((n) => !this.last.includes(n) && !(ONCE.has(n) && this.used.has(n)) && !(n === 'torch' && !h.torchOn) && !(n === 'ghost' && !h.torchOn)); while (ok.length) { const n = ok.splice(Math.floor(Math.random() * ok.length), 1)[0]; if (this.start(n)) { this.t = rnd(40, 90); return; } }
    this.t = 4;   // 現在的位置都不適合，等一下再看
  }
  /** 找得到適合的位置才會開始 */
  start(n: ScareName): boolean {
    const h = this.h, c = h.cam.position, f = new V(0, 0, -1).applyQuaternion(h.cam.quaternion); f.y = 0; f.normalize(); let g: Gen | null = null;
    if (n === 'torch') g = this.torch(); else if (n === 'dip') g = this.dip(); else if (n === 'heads') { if (h.crew.some((q) => { if (q.gone || q.turned) return false; const o = q.head(), to = o.clone().sub(c), d = to.length(); return d < 10 && to.normalize().dot(f) > .8 && sees(c, o); })) g = this.heads(); }
    else if (n === 'ghost') { const s = this.spot(c, f); if (s) g = this.appear(s); }
    else if (n === 'steps') { const L = this.behind(5.0); if (L > 2.6) g = this.steps(L); }
    else if (n === 'voice') { const w = WHISPER[h.fn]; if (w) g = this.voice(pick(w)); }
    else if (n === 'thud') { const a = rnd(0, 6.28), d = rnd(8, 12); g = this.thud(new V(c.x + Math.sin(a) * d, 1.2, c.z + Math.cos(a) * d)); }
    else { const M = (MON[h.fn] ?? []).map(([x, y, z, r]) => ({ p: new V(x + Math.sin(r) * .0165, z + .367, -y + Math.cos(r) * .0165), r, d: 0, n: new V(Math.sin(r), 0, Math.cos(r)) })).filter((m) => { const to = m.p.clone().sub(c); m.d = Math.hypot(to.x, to.z); to.y = 0; to.normalize(); return m.d < 9 && (n === 'screen' ? m.d > 2 && to.dot(f) > .86 && -to.dot(m.n) > .35 && sees(c, m.p) : m.d > 3.2); }); if (M.length) { const m = pick(M); g = n === 'screen' ? this.screen(m.p, m.r) : this.typing(m.p.clone().addScaledVector(m.n, .3)); } }
    if (!g) return false; this.stop(); this.now = n; this.wait = 0; this.g = g; this.used.add(n); this.last = [n, ...this.last].slice(0, 2); return true;
  }
  /** 視線前方幾公尺、站得下一個人的空位 */
  private spot(c: THREE.Vector3, f: THREE.Vector3): THREE.Vector3 | null {
    for (const d of [6.4, 5.6, 4.9, 4.3]) for (const a of [0, .14, -.14, .28, -.28]) { const x = c.x + (f.x * Math.cos(a) - f.z * Math.sin(a)) * d, z = c.z + (f.z * Math.cos(a) + f.x * Math.sin(a)) * d, q = { x, z }; push(q, .3); if (Math.hypot(q.x - x, q.z - z) > .01 || !this.h.clear(x, z)) continue; if (sees(c, { x, y: 1.5, z }) && sees(c, { x, y: .5, z })) return new V(x, 0, z); }
    return null;
  }
  /** 背後有多少空間 */
  private behind(max: number): number { const p = this.h.player.p, s = Math.sin(this.h.yaw), k = Math.cos(this.h.yaw); let d = .4; for (; d < max; d += .2) { const o = { x: p.x + s * d, z: p.z + k * d }, q = { ...o }; push(q, .15); if (Math.hypot(q.x - o.x, q.z - o.z) > .01) break; } return d; }
  private *torch(): Gen { const { au } = this.h; for (let i = 0; i < 2; i++) { const t = rnd(.25, .55); this.h.flick(t); au.play('spark', { v: .22, r: 1.5 }).stop(.15); yield t + rnd(.15, .7); } this.h.flick(.5); au.play('latch', { v: .3, r: 1.6 }); yield .5; }
  private *appear(s: THREE.Vector3): Gen {
    const h = this.h; if (!this.ghost) { const o = h.src(); if (!o) return; this.ghost = new Rig(o); this.ghost.root.visible = false; h.scene.add(this.ghost.root); }
    const r = this.ghost, side = Math.random() < .5 ? 1 : -1; r.clean(); r.apply(P({ torso: [.10, 0, .03 * side], head: [.16, 0, .34 * side], handL: [.27, .78, .04], handR: [-.27, .78, .04], curl: .35 })); r.root.position.copy(s); r.root.rotation.y = Math.atan2(h.player.p.x - s.x, h.player.p.z - s.z);
    this.undo = () => { r.root.visible = false; }; h.flick(.35); h.au.play('spark', { v: .25, r: 1.4 }).stop(.2); yield .3;
    if (!h.clear(s.x, s.z) || Math.hypot(h.player.p.x - s.x, h.player.p.z - s.z) < 2.4) return;
    r.root.visible = true; h.flick(.62); h.au.play('interf', { v: .3, r: .55 }).stop(.6); yield .6; r.root.visible = false; h.flick(.18); h.au.play('breath3', { v: .3, r: .8, at: { x: s.x, y: 1.5, z: s.z } }); yield .3;
  }
  private *steps(L: number): Gen {
    const h = this.h, y0 = h.yaw, p0 = h.player.p.clone(), s = Math.sin(y0), k = Math.cos(y0); let d = L;
    for (let i = 0; i < 6 && d > .9; i++) { if (Math.abs(Math.atan2(Math.sin(h.yaw - y0), Math.cos(h.yaw - y0))) > 1.3 || h.player.p.distanceTo(p0) > 3) return; h.au.play('step' + Math.floor(rnd(0, 5)), { v: .55, r: rnd(.8, .9), at: { x: p0.x + s * d, y: .1, z: p0.z + k * d } }); d -= (L - .8) / 5; yield rnd(.50, .60); }
    yield .35; if (Math.abs(Math.atan2(Math.sin(h.yaw - y0), Math.cos(h.yaw - y0))) < 1.3) h.au.play('breath2', { v: .5, r: .85, at: { x: h.player.p.x + s * .7, y: 1.55, z: h.player.p.z + k * .7 } });
  }
  private *voice(id: string): Gen { const h = this.h, s = Math.random() < .5 ? .55 : -.55, a = h.yaw + s; h.au.play(id, { v: .34, r: .9, wet: .8, at: { x: h.player.p.x + Math.sin(a) * 1.3, y: 1.5, z: h.player.p.z + Math.cos(a) * 1.3 } }); yield h.au.len(id) + .5; }
  private *thud(p: THREE.Vector3): Gen { const [a, v, r] = pick<[string, number, number]>([['thud', 1.3, .6], ['metal', .9, .5], ['door', .7, .7], ['drawer', 1.1, .7], ['creak3', 1.2, .6]]); this.h.au.play(a, { v, r, at: p, wet: 1 }); yield 2; }
  private *typing(p: THREE.Vector3): Gen { const h = this.h, s = h.au.play('type1', { v: .55, r: .9, loop: true, at: { x: p.x, y: .8, z: p.z }, offset: rnd(0, 2) }); this.undo = () => s.stop(.04); for (let t = 0; t < 7; t += .1) { if (Math.hypot(h.player.p.x - p.x, h.player.p.z - p.z) < 2.3) break; yield .1; } }
  private *dip(): Gen { const h = this.h; this.undo = () => { h.dim(1); }; h.au.play('interf', { v: .16, r: .5 }).stop(.9); for (const [k, t] of [[.45, .09], [.85, .16], [.25, .22], [.7, .1], [.4, .3]]) { this.k = k; h.dim(this.k); yield t; } for (let i = 1; i <= 6; i++) { h.dim(.4 + i * .1); yield .05; } }
  private *heads(): Gen {
    const h = this.h, L = h.crew.map((c, i) => ({ c, i })).filter(({ c }) => !c.gone && !c.turned); if (!L.length) return; const ph = h.phase;
    this.undo = () => { for (const { c, i } of L) { if (h.phase === ph) c.look = 0; if (!c.gone && !c.turned && c.typing === null) h.type(i); } };
    for (const { c } of L) { c.typing?.stop(.05); c.typing = null; } yield .8; h.au.play('creak2', { v: .7, r: .75, at: pick(L).c.head() });
    for (let t = 0; t < .7; t += .03) { for (const { c } of L) c.look = Math.max(c.look, t / .7); yield .03; } for (const { c } of L) c.look = 1; yield 2.1; for (let t = .5; t > 0; t -= .03) { for (const { c } of L) c.look = t / .5; yield .03; }
  }
  private *screen(p: THREE.Vector3, r: number): Gen {
    const h = this.h, x = this.cv; if (!this.scr) { x.width = 512; x.height = 288; this.tex = new THREE.CanvasTexture(x); this.tex.colorSpace = THREE.SRGBColorSpace; this.scr = new THREE.Mesh(new THREE.PlaneGeometry(.536, .302), new THREE.MeshBasicMaterial({ map: this.tex, toneMapped: false })); this.scr.renderOrder = 3; h.scene.add(this.scr); }
    const m = this.scr, mt = m.material as THREE.MeshBasicMaterial, g = x.getContext('2d')!, msg = pick(TEXT), draw = (n: number) => { g.fillStyle = '#0b1a1c'; g.fillRect(0, 0, 512, 288); g.fillStyle = '#0f2a2c'; for (let y = 0; y < 288; y += 4) g.fillRect(0, y, 512, 1); g.fillStyle = '#b9f0dc'; g.font = '700 64px "Noto Sans TC","Microsoft JhengHei","PingFang TC",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; let q = 64; while (g.measureText(msg).width > 476 && q > 20) { q -= 2; g.font = g.font.replace(/\d+px/, q + 'px'); } const w = g.measureText(msg).width; g.textAlign = 'left'; g.fillText(msg.slice(0, n) + (n < msg.length ? '▏' : ''), 256 - w / 2, 144); this.tex!.needsUpdate = true; };
    m.position.copy(p); m.rotation.y = r; draw(0); m.visible = true; this.undo = () => { m.visible = false; }; h.au.play('tick', { v: .8, r: .8, at: p }); h.au.play('interf', { v: .35, r: 1.3, at: p }).stop(.4);
    for (const k of [.5, .05, .8, .15, .62]) { mt.color.setScalar(k); yield .05; } yield .35; for (let i = 1; i <= msg.length; i++) { draw(i); h.au.play('key', { v: .22, r: rnd(1.1, 1.4), at: p }).stop(.08); yield rnd(.09, .16); } yield 2.4; for (const k of [.15, .7, .08]) { mt.color.setScalar(k); yield .06; } h.au.play('tick', { v: .7, r: .6, at: p });
  }
}
