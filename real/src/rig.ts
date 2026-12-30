// 人物姿勢：不用動作檔，全部用「骨頭指向哪裡」算出來，姿勢之間可以平滑混合
import * as THREE from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';

const V = THREE.Vector3, Q = THREE.Quaternion;
type S = 'Left' | 'Right';
const SIDES: S[] = ['Left', 'Right'];
const FING = ['Index', 'Middle', 'Ring', 'Pinky'];

export interface Pose {
  hip: [number, number, number]; pelvis: [number, number, number];
  torso: [number, number, number]; head: [number, number, number];
  thigh: [number, number]; open: [number, number]; knee: [number, number]; foot: [number, number];
  handL: [number, number, number]; handR: [number, number, number];
  pole: number; curl: number; tip: number;
}
export const P = (o: Partial<Pose>): Pose => ({
  hip: [0, 0, 0], pelvis: [0, 0, 0], torso: [0, 0, 0], head: [0, 0, 0], thigh: [0, 0], open: [0.05, 0.05], knee: [0.03, 0.03], foot: [0, 0],
  handL: [0.25, 0.8, 0.06], handR: [-0.25, 0.8, 0.06], pole: 0, curl: 0.35, tip: 0, ...o,
});
export function mix(a: Pose, b: Pose, t: number): Pose {
  const r = {} as Record<string, unknown>;
  for (const k of Object.keys(a) as (keyof Pose)[]) {
    const x = a[k], y = b[k];
    r[k] = Array.isArray(x) ? x.map((v, i) => v + ((y as number[])[i] - v) * t) : (x as number) + ((y as number) - (x as number)) * t;
  }
  return r as unknown as Pose;
}

const clampN = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
interface Bone { b: THREE.Bone; q: THREE.Quaternion; p: THREE.Vector3; d: THREE.Vector3; par: string | null; len: number; w: THREE.Quaternion; wp: THREE.Vector3 }

/** 全部人物共用的時鐘（main.ts 每一格往前推），受力的彈簧靠它算 */
export const clock = { t: 0 };
export type Part = 'head' | 'body' | 'leg';
// 頻道：身體前後、身體轉、身體側倒、頭前後、頭轉、下沉、左膝、右膝
const KS = [58, 66, 62, 88, 88, 48, 55, 55], CS = [8, 8, 8, 8.5, 8.5, 8.5, 8.5, 8.5], LIM = [0.95, 0.8, 0.6, 0.9, 0.9, 0.3, 0.9, 0.9];

export class Rig {
  private sx = new Float32Array(8); private sv = new Float32Array(8); private st = 0; private on = false;
  /** 被打退的速度（世界座標，每秒公尺），由各自的敵人拿去移動 */
  readonly push = new THREE.Vector3(); /** 最後一下是不是該往後倒 */ back = false; readonly pins: THREE.Object3D[] = [];
  /** 還在晃 */
  get rocking(): boolean { return this.on; }
  /** 中彈：d＝子彈方向、side＝打在身體中線左右多遠、f＝力道（釘槍 1、霰彈 2.5） */
  strike(d: THREE.Vector3, part: Part, side: number, f: number): void {
    const l = d.clone().setY(0).normalize().applyQuaternion(this.root.getWorldQuaternion(new Q()).invert()), v = this.sv, r = () => 0.85 + Math.random() * 0.3, tw = clampN(-side * 7 * l.z, -1.3, 1.3); if (!this.on) { this.on = true; this.st = clock.t; }
    if (part === 'head') { v[3] += l.z * 11 * f * r(); v[4] += tw * 9 * f * r() + (Math.random() - 0.5) * 3; v[0] += l.z * 3.2 * f; v[2] -= l.x * 3 * f; }
    else if (part === 'leg') { v[5] -= 1.7 * Math.min(f, 1.6); v[side >= 0 ? 6 : 7] += 8 * Math.min(f, 1.8) * r(); v[0] += 3.2 * f; v[2] += (side >= 0 ? -1 : 1) * 2.6 * f; }
    else { v[0] += l.z * 6.2 * f * r(); v[1] += tw * 8.5 * f * r(); v[2] -= l.x * 5 * f; v[3] -= l.z * 4 * f; }   // 身體往後，頭會先往前點
    this.push.addScaledVector(d.clone().setY(0).normalize(), f > 1.5 ? 1.35 * f : 0.55); this.back = l.z < -0.25 && (f > 1.5 || part === 'head');
  }
  /** 重新登場：把身上的釘子、晃動清掉 */
  clean(): void { for (const p of this.pins) p.removeFromParent(); this.pins.length = 0; this.sx.fill(0); this.sv.fill(0); this.on = false; this.push.set(0, 0, 0); this.back = false; }
  private sway(p: Pose): Pose {
    if (!this.on) return p; const x = this.sx, v = this.sv; let dt = Math.min(0.1, clock.t - this.st), e = 0; this.st = clock.t;
    while (dt > 0) { const h = Math.min(dt, 1 / 120); dt -= h; for (let i = 0; i < 8; i++) { v[i] += (-KS[i] * x[i] - CS[i] * v[i]) * h; x[i] = clampN(x[i] + v[i] * h, -LIM[i], LIM[i]); } } for (let i = 0; i < 8; i++) e += Math.abs(x[i]) + Math.abs(v[i]) * 0.1; if (e < 0.012) { this.on = false; x.fill(0); v.fill(0); return p; }
    const kL = Math.max(0, x[6]), kR = Math.max(0, x[7]), dip = Math.min(0, x[5]) - Math.abs(x[0]) * 0.03;
    return { ...p, hip: [p.hip[0], p.hip[1] + dip, p.hip[2] + x[0] * 0.10], pelvis: [p.pelvis[0] + x[0] * 0.25, p.pelvis[1] + x[1] * 0.3, p.pelvis[2] + x[2] * 0.3], torso: [p.torso[0] + x[0] * 0.75, p.torso[1] + x[1] * 0.7, p.torso[2] + x[2] * 0.7], head: [p.head[0] + x[3], p.head[1] + x[4], p.head[2]],
      thigh: [p.thigh[0] + kL * 0.55, p.thigh[1] + kR * 0.55], knee: [p.knee[0] + kL * 1.2, p.knee[1] + kR * 1.2], handL: [p.handL[0] + Math.abs(x[1]) * 0.05, p.handL[1] - Math.abs(x[0]) * 0.05, p.handL[2] - x[0] * 0.28 - x[1] * 0.18], handR: [p.handR[0] - Math.abs(x[1]) * 0.05, p.handR[1] - Math.abs(x[0]) * 0.05, p.handR[2] - x[0] * 0.28 + x[1] * 0.18] };
  }
  readonly root = new THREE.Group();
  readonly model: THREE.Object3D;
  private m = new Map<string, Bone>();
  private basis = new Map<string, { f: THREE.Vector3; n: THREE.Vector3; ax: THREE.Vector3 }>();
  readonly hipH: number;

  constructor(src: THREE.Object3D, opts: { shadow?: boolean } = {}) {
    this.model = clone(src);
    this.root.add(this.model);
    this.root.updateMatrixWorld(true);
    const all = new Map<string, THREE.Bone>();
    this.model.traverse((o) => {
      if ((o as THREE.Bone).isBone) all.set(o.name.replace(/^mixamorig:?/, ''), o as THREE.Bone);
      const s = o as THREE.SkinnedMesh;
      if (s.isMesh) { s.frustumCulled = false; s.castShadow = opts.shadow ?? true; s.receiveShadow = true; }
    });
    const child: Record<string, string> = { Hips: 'Spine', Spine: 'Spine1', Spine1: 'Spine2', Spine2: 'Neck', Neck: 'Head' };
    for (const s of SIDES) {
      Object.assign(child, { [s + 'Shoulder']: s + 'Arm', [s + 'Arm']: s + 'ForeArm', [s + 'ForeArm']: s + 'Hand', [s + 'Hand']: s + 'HandMiddle1', [s + 'UpLeg']: s + 'Leg', [s + 'Leg']: s + 'Foot', [s + 'Foot']: s + 'ToeBase' });
      for (const f of [...FING, 'Thumb']) { child[`${s}Hand${f}1`] = `${s}Hand${f}2`; child[`${s}Hand${f}2`] = `${s}Hand${f}3`; }
    }
    for (const [n, b] of all) {
      const wp = b.getWorldPosition(new V()), c = child[n] && all.get(child[n]);
      const d = c ? c.getWorldPosition(new V()).sub(wp) : new V(0, 1, 0);
      let par = b.parent as THREE.Object3D | null; let pn: string | null = null;
      if (par && (par as THREE.Bone).isBone) pn = par.name.replace(/^mixamorig:?/, '');
      this.m.set(n, { b, q: b.getWorldQuaternion(new Q()), p: b.position.clone(), d: d.clone().normalize(), par: pn, len: d.length(), w: new Q(), wp });
    }
    this.hipH = this.m.get('Hips')!.wp.y;
    for (const s of SIDES) {
      const g = (n: string) => this.m.get(s + 'Hand' + n)!.wp;
      const f = g('Middle1').clone().sub(this.m.get(s + 'Hand')!.wp).normalize();
      const ax = g('Pinky1').clone().sub(g('Index1')).normalize();
      const n = new V().crossVectors(f, ax).normalize(); if (s === 'Left') n.negate();   // 手心方向
      this.basis.set(s, { f, n, ax: new V().crossVectors(f, n).normalize() });
    }
    const inv = this.m.get('Hips')!.b.parent!;
    this.rootInv = inv.getWorldQuaternion(new Q()).invert(); this.rootM = inv.matrixWorld.clone().invert();
  }
  private rootInv: THREE.Quaternion;
  private rootM: THREE.Matrix4;
  /** 頭的中心離頭骨多遠（順著頭的方向）。沒有就是骨頭上面 9 公分 */
  crown: [number, number, number] | null = null;
  bone(n: string): THREE.Bone { return this.m.get(n)!.b; }

  /** 設定骨頭在角色空間的朝向（delta＝相對原始姿勢轉多少） */
  private setW(n: string, w: THREE.Quaternion): void {
    const o = this.m.get(n)!; o.w.copy(w);
    const pw = o.par ? this.m.get(o.par)!.w.clone().invert() : this.rootInv.clone();
    o.b.quaternion.copy(pw.multiply(w));
  }
  private delta(n: string): THREE.Quaternion { const o = this.m.get(n)!; return o.w.clone().multiply(o.q.clone().invert()); }
  private follow(n: string): THREE.Quaternion { const o = this.m.get(n)!; return (o.par ? this.delta(o.par) : new Q()).multiply(o.q); }
  private aim(n: string, dir: THREE.Vector3): void {
    const o = this.m.get(n)!; const base = o.par ? this.delta(o.par) : new Q();
    const d = o.d.clone().applyQuaternion(base);
    this.setW(n, new Q().setFromUnitVectors(d, dir.clone().normalize()).multiply(base).multiply(o.q));
  }
  /** 骨頭在角色空間的位置（一路用算的，不用等 updateMatrixWorld） */
  private pos(n: string): THREE.Vector3 {
    const o = this.m.get(n)!;
    if (!o.par) return this.hipPos.clone();
    const p = this.m.get(o.par)!;
    const off = o.wp.clone().sub(p.wp).applyQuaternion(this.delta(o.par));
    return this.pos(o.par).add(off);
  }
  private hipPos = new V();
  /** 手的朝向：f＝手指方向、n＝手心朝哪 */
  hand(s: S, f: THREE.Vector3, n: THREE.Vector3): void {
    const b = this.basis.get(s)!, mk = (x: THREE.Vector3, y: THREE.Vector3) => { const z = new V().crossVectors(x, y).normalize(); return new THREE.Matrix4().makeBasis(x.clone().normalize(), new V().crossVectors(z, x).normalize(), z); };
    const R = mk(f, n).multiply(mk(b.f, b.n).transpose());
    this.setW(s + 'Hand', new Q().setFromRotationMatrix(R).multiply(this.m.get(s + 'Hand')!.q));
  }
  curl(s: S, amt: number, index = amt, jitter = 0): void {
    const b = this.basis.get(s)!;
    for (const f of FING) for (let k = 1; k <= 3; k++) {
      const n = `${s}Hand${f}${k}`, o = this.m.get(n)!, a = (f === 'Index' ? index : amt) * (k === 1 ? 0.95 : 1.15) + (k === 1 ? Math.sin(jitter * (7 + FING.indexOf(f) * 2.3) + FING.indexOf(f) * 1.9) * (jitter ? 0.16 : 0) : 0);
      const ax = b.ax.clone().applyQuaternion(this.delta(o.par!));
      this.setW(n, new Q().setFromAxisAngle(ax, a).multiply(this.follow(n)));
    }
    for (let k = 1; k <= 3; k++) { const n = `${s}HandThumb${k}`; this.setW(n, this.follow(n)); }
  }
  /** 手伸到 t（角色空間），手肘朝 pole */
  reach(s: S, t: THREE.Vector3, pole: THREE.Vector3): void {
    this.setW(s + 'Shoulder', this.follow(s + 'Shoulder'));
    const A = this.pos(s + 'Arm'), a = this.m.get(s + 'Arm')!.len, b = this.m.get(s + 'ForeArm')!.len;
    const d = t.clone().sub(A); const L = Math.min(d.length(), (a + b) * 0.995); d.normalize();
    const c = THREE.MathUtils.clamp((a * a + L * L - b * b) / (2 * a * L), -1, 1);
    const side = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
    const el = d.clone().multiplyScalar(c).addScaledVector(side, Math.sqrt(1 - c * c));
    this.aim(s + 'Arm', el);
    this.aim(s + 'ForeArm', A.clone().addScaledVector(d, L).sub(A.clone().addScaledVector(el, a)));
  }
  /** 腳踝不能比地板低：低了就彎膝蓋，把腳放回地面 */
  private ground(s: S): void {
    const F = this.pos(s + 'Foot'), min = this.m.get(s + 'Foot')!.wp.y + 0.012; if (F.y >= min) return;
    const A = this.pos(s + 'UpLeg'), K = this.pos(s + 'Leg'), a = this.m.get(s + 'UpLeg')!.len, b = this.m.get(s + 'Leg')!.len; F.y = min;
    const d = F.clone().sub(A), L = THREE.MathUtils.clamp(d.length(), Math.abs(a - b) + 0.02, (a + b) * 0.995); d.normalize();
    const c = THREE.MathUtils.clamp((a * a + L * L - b * b) / (2 * a * L), -1, 1), side = K.sub(A); side.addScaledVector(d, -side.dot(d)); side.y = Math.max(side.y, 0.02); side.addScaledVector(d, -side.dot(d)); if (side.lengthSq() < 1e-6) side.set(0, 1, 0).addScaledVector(d, -d.y); side.normalize();
    const kn = d.clone().multiplyScalar(c).addScaledVector(side, Math.sqrt(1 - c * c)); this.aim(s + 'UpLeg', kn); this.aim(s + 'Leg', A.clone().addScaledVector(d, L).sub(A.clone().addScaledVector(kn, a)));
  }
  apply(p0: Pose, jitter = 0): void {
    const p = this.sway(p0);
    const e = (r: [number, number, number], k = 1) => new Q().setFromEuler(new THREE.Euler(r[0] * k, r[1] * k, r[2] * k, 'YXZ'));
    const H = this.m.get('Hips')!;
    this.hipPos.set(p.hip[0], this.hipH + p.hip[1], p.hip[2] + H.wp.z);
    H.b.position.copy(this.hipPos.clone().applyMatrix4(this.rootM));
    const pel = e(p.pelvis); this.setW('Hips', pel.clone().multiply(H.q));
    const t3 = e(p.torso, 1 / 3); let acc = pel.clone();
    for (const n of ['Spine', 'Spine1', 'Spine2']) { acc = acc.multiply(t3); this.setW(n, acc.clone().multiply(this.m.get(n)!.q)); }
    const h2 = e(p.head, 0.5);
    for (const n of ['Neck', 'Head']) { acc = acc.multiply(h2); this.setW(n, acc.clone().multiply(this.m.get(n)!.q)); }
    const yaw = new Q().setFromEuler(new THREE.Euler(0, p.pelvis[1], 0));
    SIDES.forEach((s, i) => {
      const sg = i ? -1 : 1, th = p.thigh[i], op = p.open[i], kn = th - p.knee[i];
      const dir = (a: number, o: number) => new V(sg * Math.sin(o), -Math.cos(a) * Math.cos(o), Math.sin(a) * Math.cos(o)).applyQuaternion(yaw);
      this.aim(s + 'UpLeg', dir(th, op)); this.aim(s + 'Leg', dir(kn, op * 0.5));
      this.ground(s);
      this.setW(s + 'Foot', yaw.clone().multiply(new Q().setFromAxisAngle(new V(1, 0, 0), p.foot[i])).multiply(this.m.get(s + 'Foot')!.q));
      const t = new V(...(i ? p.handR : p.handL));
      this.reach(s, t, new V(sg * (0.55 + p.pole), -0.6, -0.7));
      if (p.tip > 0) this.hand(s, new V(-sg * 0.12, -0.12, 1), new V(0, -1, 0));
      else this.setW(s + 'Hand', this.follow(s + 'Hand'));
      this.curl(s, p.curl, p.curl, jitter ? jitter + i * 3 : 0);
    });
  }
}
