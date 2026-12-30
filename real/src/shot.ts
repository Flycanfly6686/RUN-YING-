// 命中判定：釘槍打一個點；火藥擊釘器像霰彈，錐形範圍裡的人都會中，越近越痛
import * as THREE from 'three';
import type { Part, Rig } from './rig';
import { push, sees } from './level';

const V = THREE.Vector3;
/** 霰彈每遠一公尺多散開多少（約 7 度） */
export const CONE = 0.12;
export interface Hit { k: number; t: number; /** 真的算打中時才呼叫：身體晃、被打退、釘子留在身上 */ hit(): void }
/** main.ts 接手做看得到的東西：灰塵、釘子、停頓 */
export const onHit: { f: ((r: Rig, at: THREE.Vector3, d: THREE.Vector3, part: Part, wide: boolean) => void) | null } = { f: null };
/** 被打退：把速度用掉，不會穿牆 */
export function slide(e: { x: number; z: number }, r: Rig, dt: number, rad = 0.22): void { const v = r.push; if (v.lengthSq() < 0.004) { v.set(0, 0, 0); return; } const n = Math.ceil((v.length() * dt) / 0.06) || 1; for (let i = 0; i < n; i++) { e.x += (v.x * dt) / n; e.z += (v.z * dt) / n; push(e, rad); } v.multiplyScalar(Math.exp(-dt * 6)); }
/** 頭的正中間。桓組長的頭骨在脖子上，要順著頭的方向往上算（r.crown），低頭、坐著的時候才不會偏到脖子 */
const hq = new THREE.Quaternion();
export function headAt(r: Rig, out: THREE.Vector3): THREE.Vector3 { const b = r.bone('Head'), c = r.crown; b.getWorldPosition(out); if (!c) { out.y += 0.09; return out; } return out.add(new V(c[0], c[1], c[2]).applyQuaternion(b.getWorldQuaternion(hq))); }
export interface Aim { body(r: Rig): Hit; point(c: THREE.Vector3, rad: number, slack?: number): { k: number; t: number } }
export function aim(o: THREE.Vector3, d: THREE.Vector3, wd: number, wide: boolean): Aim {
  const ray = new THREE.Ray(o, d), pt = new V();
  const q = (a: THREE.Vector3, b: THREE.Vector3) => { const ds = Math.sqrt(Math.max(0, ray.distanceSqToSegment(a, b, pt))); return { ds, t: pt.distanceTo(o), at: pt.clone() }; };
  const near = (t: number) => (wide ? Math.min(1, Math.max(0.3, 1.25 - t / 8)) : 1);
  return {
    body(r) {
      const hd = r.bone('Head').getWorldPosition(new V()), hip = r.bone('Hips').getWorldPosition(new V()); hd.y += 0.07; const top = hd.clone().setY(hd.y - 0.2);
      const hc = headAt(r, new V()), H = q(hc.clone().setY(hc.y - 0.02), hc.clone().setY(hc.y + 0.02)), B = q(top, hip), G = q(hip, new V(hip.x, 0.1, hip.z));
      const right = new V(-d.z, 0, d.x).normalize(), mk = (k: number, m: { ds: number; t: number; at: THREE.Vector3 }, part: Part): Hit => ({ k, t: m.t, hit: () => {
        const fc = new V(0, 0, 1).applyQuaternion(r.root.getWorldQuaternion(new THREE.Quaternion())), off = m.at.clone().sub(hip).setY(0).dot(right) * (fc.dot(d) < 0 ? 1 : -1);   // 正＝打在他的左半邊
        r.strike(d, part, Math.max(-0.2, Math.min(0.2, off)), wide ? 2.6 * Math.min(1, k) : 1); onHit.f?.(r, m.at, d, part, wide); } });
      if (H.ds < 0.15 && H.t < wd) return mk(2 * near(H.t), H, 'head'); if (B.ds < 0.25 && B.t < wd) return mk(near(B.t), B, 'body'); if (G.ds < 0.17 && G.t < wd) return mk(0.7 * near(G.t), G, 'leg');
      if (wide) { const L: [typeof H, Part][] = [[H, 'head'], [B, 'body'], [G, 'leg']], [M, pt2] = L.sort((a, b) => a[0].ds - b[0].ds)[0]; if (M.t < 12 && M.ds < 0.26 + CONE * M.t && (sees(o, top) || sees(o, hip))) return mk(0.6 * near(M.t), M, pt2); }
      return { k: 0, t: 0, hit: () => {} };
    },
    point(c, rad, slack = 0.4) { const ds = Math.sqrt(ray.distanceSqToPoint(c)), t = c.distanceTo(o); if (ds < rad && t < wd + slack) return { k: 1, t }; if (wide && t < 9 && ds < rad + CONE * t * 0.7 && t < wd + 1.2) return { k: 0.6, t }; return { k: 0, t: 0 }; },
  };
}
