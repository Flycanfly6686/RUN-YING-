import * as THREE from 'three';
import { sees } from './level';

/** 隔著牆也畫得出來的箭頭（淡一點） */
export const thru = (p: THREE.Vector3, on = true): THREE.Vector3 => (on ? Object.assign(p, { thru: true }) : p);

/** 回程引導：一次只指下一個看得到的路口。pts 從起點排到終點；都看不到的時候，箭頭淡淡地透過牆顯示 */
export class Lead {
  private i = 0; private key = ''; private t = 0;
  pick(key: string, cam: THREE.Vector3, now: number, pts: THREE.Vector3[]): THREE.Vector3 {
    if (key !== this.key) { this.key = key; this.i = 0; this.t = now; }
    let best = -1; for (let k = pts.length - 1; k >= 0; k--) if (sees(cam, pts[k])) { best = k; break; }
    const ok = this.i === best || sees(cam, pts[this.i]); if (best > this.i) { this.i = best; this.t = now; } else if (ok || now < this.t) this.t = now; else if (best >= 0 && now - this.t > 1.2) { this.i = best; this.t = now; }   /* 往回走太遠才會指回前一個，經過柱子時不會跳來跳去 */
    return thru(pts[this.i].clone(), !sees(cam, pts[this.i]));
  }
}
