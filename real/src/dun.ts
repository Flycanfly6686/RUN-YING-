// 地牢的座標：以坑的中心為原點，每條岔路自己一組座標（往外 u、往左 v）
import * as THREE from 'three';
export const CX = -40, CZ = -26, DEG = Math.PI / 180;
/** 角度 a（從上往下看，北邊 90 度）往外 u、往左 v */
export class Dir { readonly c: number; readonly s: number; readonly f: number; constructor(readonly a: number) { this.c = Math.cos(a); this.s = Math.sin(a); this.f = Math.atan2(-this.c, this.s); } w(u: number, v: number, y = 0): THREE.Vector3 { return new THREE.Vector3(CX + u * this.c - v * this.s, y, CZ - (u * this.s + v * this.c)); } uv(x: number, z: number): [number, number] { const X = x - CX, Z = -(z - CZ); return [X * this.c + Z * this.s, -X * this.s + Z * this.c]; } }
export const WAY = [0, 1, 2, 3, 4].map((k) => new Dir((90 + 72 * k) * DEG)), CELL = [0, 1, 2, 3, 4].map((k) => new Dir((126 + 72 * k) * DEG)), START = new Dir(270 * DEG);
/** 每條路盡頭那面牆的位置（子鐘靠在上面），和 build3.py 的 E 一樣 */
export const END = [44.4, 50.4, 48.4, 53.2, 49.4];
/** 延伸出來的區域從這裡開始、每條路的半寬 */
export const DEEP = 31.4, HALF = [6.5, 4.5, 6.5, 4.4, 6.5];
