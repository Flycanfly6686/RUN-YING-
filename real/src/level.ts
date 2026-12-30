// 12F 場景：載入模型、套上烘焙光、碰撞、視線、尋路
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import data from './level.json';
import data9 from './level9.json';
import data7 from './level7.json';
import data4 from './level4.json';
import data2 from './level2.json';
import data1 from './level1.json';
import data3 from './level3.json';
import { WAY, END, CX, CZ } from './dun';
import { beam, slides, BEAM } from './beams';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
/** 手機：質感用的圖（法線、粗糙度）縮成 512，顏色和看得到的字不動，記憶體少一半左右，iPhone 才不會閃退 */
export const lite = { on: false };
async function shrink(s: { data: unknown; needsUpdate: boolean }, w: number): Promise<void> {
  const im = s.data as ImageBitmap | null; if (!im || !(im.width > w)) return; const h = Math.round((im.height * w) / im.width);
  try { let b: ImageBitmap | HTMLCanvasElement = await createImageBitmap(im, { resizeWidth: w, resizeHeight: h, resizeQuality: 'medium', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); if (b.width !== w) { b.close(); const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d')!.drawImage(im, 0, 0, w, h); b = c; } s.data = b; s.needsUpdate = true; im.close?.(); } catch { /* 用原本的 */ }
}
export async function load(url: string): Promise<{ scene: THREE.Group }> {
  const g = await loader.loadAsync(url); if (lite.on) { const S = new Set<{ data: unknown; needsUpdate: boolean }>(); g.scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m) for (const t of [m.normalMap, m.roughnessMap, m.metalnessMap, m.aoMap]) if (t) S.add(t.source); }); for (const s of S) await shrink(s, 512); } return g;
}
export interface Seat { seat: number; who: string; x: number; y: number; rz: number; lit: number }
export const SEATS = data.seats as Seat[];
/** 碰撞盒：x0,z0,x1,z1,高 */
const conv = (d: { col: number[][] }) => d.col.map(([x0, y0, x1, y1, h, g]) => [x0, -y1, x1, -y0, h, g ?? 0]);   // 第六欄 1＝玻璃：擋人、擋子彈，不擋視線；2＝鋪桌布的長桌：蹲著可以鑽進去
const C12 = conv(data), C9 = conv(data9 as { col: number[][] }), C7 = conv(data7 as { col: number[][] }), C4 = conv(data4 as unknown as { col: number[][] }), C2 = conv(data2 as unknown as { col: number[][] }), C1 = conv(data1 as unknown as { col: number[][] }), C3: number[][] = []; export let COL: number[][] = C12;
/** 斜的牆（地牢用）：中心、半寬、旋轉；g＝1 擋人不擋視線 */
export interface Obb { x: number; z: number; hx: number; hz: number; h: number; c: number; s: number; r: number; g: number }
export const obb = (x: number, z: number, w: number, d: number, h: number, a: number, g = 0): Obb => ({ x, z, hx: w / 2, hz: d / 2, h, c: Math.cos(a), s: Math.sin(a), r: Math.hypot(w, d) / 2, g });
const O3 = (data3 as { obb: number[][] }).obb.map(([x, y, w, d, h, a, g]) => obb(x, -y, w, d, h, a, g)); let OB: Obb[] = [];
/** 會開關的斜門 */
export const gates: Obb[] = [];
const lx = (o: Obb, x: number, z: number) => (x - o.x) * o.c - (z - o.z) * o.s, lz = (o: Obb, x: number, z: number) => -(x - o.x) * o.s - (z - o.z) * o.c;
export const SEATS9 = data9.seats as Seat[];
/** 9F 以後各層會開關的門 */
export const doors9: number[][] = [];
export let floor = 12;
/** shut：電梯門；office：辦公室的玻璃門禁 */
export const gate = { shut: true, office: true, chief: true };
const GATE = [20.0, -3.76, 20.08, -2.64, 3], OFFICE = [11.0, -5.4, 11.12, -3.6, 3], CHIEF = [11.0, -1.47, 11.12, -0.53, 3];
const cols = (): number[][] => { if (floor === 3) return COL; const c = [...COL]; if (gate.shut) c.push(GATE); if (floor !== 12) { c.push(...doors9); return c; } if (gate.office) c.push(OFFICE); if (gate.chief) c.push(CHIEF); return c; };

/** 在電梯車廂裡（含門口）：B2 沒有電梯 */
export const inCar = (x: number, z: number): boolean => floor !== 3 && x > 19.85 && x < 22 && z > -4.25 && z < -2.15;
/** 整個人已經走進車廂：要搭電梯的劇情都用這個判斷。只看 x 的話，右邊的房間也會被當成電梯（9F、4F 都出過這個錯） */
export const riding = (p: { x: number; z: number }): boolean => p.x > 20.6 && inCar(p.x, p.z);
/** 人在哪一張桌子底下（沒有就是 -1）；g＝往外多算多少 */
/** 補給的標記：橘色箭頭（目標是綠色） */
export const ammo = (p: THREE.Vector3): THREE.Vector3 => Object.assign(p.clone().setY(p.y + 0.3), { ammo: true });
export function under(x: number, z: number, g = 0): number { return floor === 9 ? COL.findIndex(([x0, z0, x1, z1, , q]) => q === 2 && x > x0 - g && x < x1 + g && z > z0 - g && z < z1 + g) : -1; }
/** low：蹲得夠低，桌子不擋 */
export function push(p: { x: number; z: number }, r: number, low = false): void {
  for (let k = 0; k < 2; k++) for (const [x0, z0, x1, z1, , g] of cols()) {
    if (low && g === 2) continue;
    const cx = Math.max(x0, Math.min(x1, p.x)), cz = Math.max(z0, Math.min(z1, p.z)), dx = p.x - cx, dz = p.z - cz, d = dx * dx + dz * dz;
    if (d >= r * r) continue;
    if (d > 1e-8) { const l = Math.sqrt(d); p.x = cx + (dx / l) * r; p.z = cz + (dz / l) * r; }
    else { const a = [p.x - x0, x1 - p.x, p.z - z0, z1 - p.z], i = a.indexOf(Math.min(...a)); if (i === 0) p.x = x0 - r; else if (i === 1) p.x = x1 + r; else if (i === 2) p.z = z0 - r; else p.z = z1 + r; }
  }
  if (floor === 3) for (let k = 0; k < 2; k++) for (const L of [OB, gates]) for (const o of L) {
    const ex = p.x - o.x, ez = p.z - o.z, R = o.r + r; if (ex * ex + ez * ez > R * R) continue; let u = lx(o, p.x, p.z), v = lz(o, p.x, p.z); const cx = Math.max(-o.hx, Math.min(o.hx, u)), cz = Math.max(-o.hz, Math.min(o.hz, v)), dx = u - cx, dz = v - cz, d = dx * dx + dz * dz; if (d >= r * r) continue;
    if (d > 1e-8) { const l = Math.sqrt(d); u = cx + (dx / l) * r; v = cz + (dz / l) * r; } else { const a = [u + o.hx, o.hx - u, v + o.hz, o.hz - v], i = a.indexOf(Math.min(...a)); if (i === 0) u = -o.hx - r; else if (i === 1) u = o.hx + r; else if (i === 2) v = -o.hz - r; else v = o.hz + r; }
    p.x = o.x + u * o.c - v * o.s; p.z = o.z - (u * o.s + v * o.c);
  }
}
/** 兩點之間看不看得到（會被隔間板、牆擋住；高度也算） */
/** 9F 長桌底下：往這個方向走多遠會碰到桌布 */
export function cloth(i: number, x: number, z: number, dx: number, dz: number): number { const c = COL[i]; if (!c) return 0; const [x0, z0, x1, z1] = c, f = (o: number, d: number, a: number, b: number) => (d > 1e-4 ? (b - o) / d : d < -1e-4 ? (a - o) / d : 99); return Math.max(0, Math.min(f(x, dx, x0, x1), f(z, dz, z0, z1))); }
export function sees(a: THREE.Vector3Like, b: THREE.Vector3Like): boolean {
  for (const [x0, z0, x1, z1, h, glass] of cols()) {
    if (glass === 1) continue; let t0 = 0, t1 = 1; const dx = b.x - a.x, dz = b.z - a.z; let ok = true;
    for (const [o, d, lo, hi] of [[a.x, dx, x0, x1], [a.z, dz, z0, z1]]) {
      if (Math.abs(d) < 1e-6) { if (o < lo || o > hi) { ok = false; break; } continue; }
      let u = (lo - o) / d, v = (hi - o) / d; if (u > v) [u, v] = [v, u]; t0 = Math.max(t0, u); t1 = Math.min(t1, v); if (t0 > t1) { ok = false; break; }
    }
    if (ok && t1 > 0.001 && t0 < 0.999 && Math.min(a.y + (b.y - a.y) * t0, a.y + (b.y - a.y) * t1) < h) return false;
  }
  if (floor === 3) { const dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1e-9; for (const L of [OB, gates]) for (const o of L) {
    if (o.g) continue; const k = Math.max(0, Math.min(1, ((o.x - a.x) * dx + (o.z - a.z) * dz) / L2)), ex = a.x + dx * k - o.x, ez = a.z + dz * k - o.z; if (ex * ex + ez * ez > o.r * o.r) continue;
    const u = lx(o, a.x, a.z), v = lz(o, a.x, a.z), du = lx(o, b.x, b.z) - u, dv = lz(o, b.x, b.z) - v; let t0 = 0, t1 = 1, ok = true;
    for (const [q, d, hh] of [[u, du, o.hx], [v, dv, o.hz]]) { if (Math.abs(d) < 1e-6) { if (Math.abs(q) > hh) { ok = false; break; } continue; } let m = (-hh - q) / d, n = (hh - q) / d; if (m > n) [m, n] = [n, m]; t0 = Math.max(t0, m); t1 = Math.min(t1, n); if (t0 > t1) { ok = false; break; } }
    if (ok && t1 > 0.001 && t0 < 0.999 && Math.min(a.y + (b.y - a.y) * t0, a.y + (b.y - a.y) * t1) < o.h) return false;
  } }
  return true;
}
/** 子彈打到哪裡：只比對碰撞盒、地板和天花板，不用掃整個場景的三角形 */
export function trace(o: THREE.Vector3, d: THREE.Vector3, max: number): { point: THREE.Vector3; distance: number } | null {
  let best = max; const ray = new THREE.Ray(o, d), b = new THREE.Box3(), p = new THREE.Vector3();
  if (d.y < 0) best = Math.min(best, -o.y / d.y); if (d.y > 0) best = Math.min(best, ((floor === 3 ? (Math.hypot(o.x - CX, o.z - CZ) < 15 ? 9 : 3.6) : floor === 2 || floor === 1 ? 3.5 : 2.7) - o.y) / d.y);
  for (const [x0, z0, x1, z1, h] of cols()) { b.min.set(x0, 0, z0); b.max.set(x1, h, z1); if (!b.containsPoint(o) && ray.intersectBox(b, p)) best = Math.min(best, p.distanceTo(o)); }
  if (floor === 3) for (const L of [OB, gates]) for (const w of L) { const u = lx(w, o.x, o.z), v = lz(w, o.x, o.z), rl = new THREE.Ray(new THREE.Vector3(u, o.y, v), new THREE.Vector3(d.x * w.c - d.z * w.s, d.y, -d.x * w.s - d.z * w.c)); b.min.set(-w.hx, 0, -w.hz); b.max.set(w.hx, w.h, w.hz); if (!b.containsPoint(rl.origin) && rl.intersectBox(b, p)) best = Math.min(best, p.distanceTo(rl.origin)); }
  return best >= max ? null : { point: ray.at(best, new THREE.Vector3()), distance: best };
}
let G = 0.2, NX = 110, NZ = 119, OX = 0, OZ = 0; const dim = (n: number) => { if (n === 3) { G = 0.25; NX = 412; NZ = 412; OX = -92; OZ = 22; } else if (n === 9) { G = 0.2; NX = 156; NZ = 113; OX = OZ = 0; } else { G = 0.2; NX = 110; NZ = 119; OX = OZ = 0; } };
/** 9F 尋路時當成牆的門（小玄關和會議廳的門），怪物才不會想繞出去 */
const BLOCK9 = [[3.15, -7.14], [3.15, -9.26], [10.4, -7.14], [10.4, -9.26], [17.65, -9.26], [17.65, -7.5], [1.2, -13.06], [3.7, -13.06], [6.2, -13.06]].map(([x, z]) => [x - 0.48, z - 0.05, x + 0.48, z + 0.05]);
/** 地牢：先把走得到的範圍畫出來，再把每個碰撞盒挖掉（不用每一格都比對三百多個盒子） */
const mkFree3 = () => {
  const f = new Uint8Array(NX * NZ), D = WAY.map((d, k) => [d.c, d.s, END[k]]);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const X = OX + (i + 0.5) * G - CX, Z = CZ - (OZ - (j + 0.5) * G); if (X * X + Z * Z < 15.4 * 15.4) { f[j * NX + i] = 1; continue; } for (const [c, s, e] of D) { const u = X * c + Z * s, v = -X * s + Z * c; if (u > 14 && u < e && Math.abs(v) < 6.6) { f[j * NX + i] = 1; break; } } }
  for (const o of O3) { const R = o.r + 0.3, i0 = Math.max(0, Math.floor((o.x - R - OX) / G)), i1 = Math.min(NX - 1, Math.ceil((o.x + R - OX) / G)), j0 = Math.max(0, Math.floor((OZ - o.z - R) / G)), j1 = Math.min(NZ - 1, Math.ceil((OZ - o.z + R) / G)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = OX + (i + 0.5) * G, z = OZ - (j + 0.5) * G, u = Math.max(0, Math.abs(lx(o, x, z)) - o.hx), v = Math.max(0, Math.abs(lz(o, x, z)) - o.hz); if (u * u + v * v < 0.265 * 0.265) f[j * NX + i] = 0; } }
  return f;
};
const mkFree = () => { if (COL === C3) return mkFree3(); const W = COL === C9 ? [...COL, ...BLOCK9] : COL === C7 ? [...COL, [17.17, -7.55, 18.13, -7.45]] : COL; const f = new Uint8Array(NX * NZ); for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const p = { x: OX + (i + 0.5) * G, z: OZ - (j + 0.5) * G }; let ok = 1; for (const [x0, z0, x1, z1] of W) { const cx = Math.max(x0, Math.min(x1, p.x)), cz = Math.max(z0, Math.min(z1, p.z)); if (Math.hypot(p.x - cx, p.z - cz) < 0.25) { ok = 0; break; } } f[j * NX + i] = ok; } return f; }; const F12 = mkFree(), FREE: Record<number, typeof F12> = { 12: F12 }; let free = F12;
export function setCol(n: number): void { floor = n; dim(n); key = -1; OB = n === 3 ? O3 : []; gates.length = 0; COL = n === 3 ? C3 : n === 9 ? C9 : n === 7 ? C7 : n === 4 ? C4 : n === 2 ? C2 : n === 1 ? C1 : C12; free = FREE[n] ??= mkFree(); }
const cell = (x: number, z: number): number => Math.max(0, Math.min(NZ - 1, Math.floor((OZ - z) / G))) * NX + Math.max(0, Math.min(NX - 1, Math.floor((x - OX) / G)));
const dist = new Int16Array(412 * 412), que = new Int32Array(412 * 412); let key = -1;
/** 往目標走的下一個方向 */
export function route(from: { x: number; z: number }, to: { x: number; z: number }): THREE.Vector3 | null {
  const s = cell(to.x, to.z); if (s !== key) { key = s; dist.fill(-1); let h = 0, t = 0; const sx = s % NX, sz = (s / NX) | 0;
  for (let r = 0; r < 5 && !t; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const x = sx + i, z = sz + j; if (x < 0 || z < 0 || x >= NX || z >= NZ) continue; const c = z * NX + x; if (free[c] && dist[c] < 0) { dist[c] = 0; que[t++] = c; } }
  while (h < t) { const c = que[h++], x = c % NX; for (const n of [x > 0 ? c - 1 : -1, x < NX - 1 ? c + 1 : -1, c - NX, c + NX]) if (n >= 0 && n < free.length && free[n] && dist[n] < 0) { dist[n] = dist[c] + 1; que[t++] = n; } } }
  let c = cell(from.x, from.z);
  if (dist[c] < 0) { let bd = 9; const x = c % NX, z = (c / NX) | 0; for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const q = (z + j) * NX + x + i; if (dist[q] >= 0 && Math.hypot(i, j) < bd) { bd = Math.hypot(i, j); c = q; } } if (dist[c] < 0) return null; }
  for (let k = 0; k < 4; k++) { const x = c % NX; let b = c; for (const n of [x > 0 ? c - 1 : c, x < NX - 1 ? c + 1 : c, c - NX, c + NX]) if (n >= 0 && n < free.length && dist[n] >= 0 && dist[n] < dist[b]) b = n; c = b; }
  return new THREE.Vector3(OX + ((c % NX) + 0.5) * G - from.x, 0, OZ - (((c / NX) | 0) + 0.5) * G - from.z).normalize();
}

export interface Level { /** 延伸區的網格屬於哪條路 */ deep: { m: THREE.Object3D; k: number }[]; /** 地牢的岔路：dir 那條路的延伸區乘上 dark（斷電、閃燈） */ dark: { value: number }; dir: { value: THREE.Vector2 }; root: THREE.Group; doorA: THREE.Object3D; doorB: THREE.Object3D; lever: THREE.Object3D; cdoor: THREE.Object3D; room: { value: number }; out: { value: number }; day: { value: number }; tint: { value: THREE.Color }; flash: { value: number }; mats: THREE.MeshStandardMaterial[] }
export async function loadLevel(lmScale: number, vScale: number, n = 12, dScale = 0, lmB = 0): Promise<Level> {
  const [g, lm, ld] = await Promise.all([load(`./m/f${n}.glb`), new THREE.TextureLoader().loadAsync(`./m/lm${n === 12 ? '' : n}.webp`), dScale ? new THREE.TextureLoader().loadAsync('./m/lm12d.webp') : null]);
  // 地牢往裡面延伸的部分是另外一個檔案、另外一張光影圖
  const xb = lmB ? await Promise.all([load(`./m/f${n}b.glb`), new THREE.TextureLoader().loadAsync(`./m/lm${n}b.webp`)]) : null, deep: { m: THREE.Object3D; k: number }[] = [], dark = { value: 1 }, dir = { value: new THREE.Vector2(0, -1) }; if (xb) { const t = xb[1]; t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.channel = 1; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; }
  if (ld) { ld.flipY = false; ld.colorSpace = THREE.SRGBColorSpace; ld.generateMipmaps = false; ld.minFilter = THREE.LinearFilter; }
  lm.flipY = false; lm.colorSpace = THREE.SRGBColorSpace; lm.channel = 1; lm.generateMipmaps = false; lm.minFilter = THREE.LinearFilter;
  if (n === 9) slides(); const n9 = n === 9, flash = { value: 0 }, room = { value: 1 }, out = { value: 1 }, day = { value: 0 }, tint = { value: new THREE.Color(1, 1, 1) }, reg = { value: n === 7 || n === 4 || n === 2 || n === 3 ? new THREE.Vector4(-99, 99, -99, 99) : n === 1 ? new THREE.Vector4(-99, 99, -9.36, 99) : n === 9 ? new THREE.Vector4(8.95, 31.05, -22.4, -9.3) : new THREE.Vector4(11.03, 15.45, -3.485, 9) }, mats: THREE.MeshStandardMaterial[] = [];
  // 靜態物件：不吃點光源（那些只照人物），改吃烘焙好的光
  const lights = THREE.ShaderChunk.lights_fragment_begin.replace('( NUM_POINT_LIGHTS > 0 )', '( 0 > 0 )');
  const done = new Map<string, THREE.Material>(); const donor = new Map<string, THREE.MeshStandardMaterial>();
  const paint = (sc: THREE.Object3D, lm: THREE.Texture, lmScale: number, part: string) => sc.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh) return;
    let n: THREE.Object3D | null = m, dyn = false, shell = false; while (n) { if (/^(car|doorA|doorB|lever|cdoor)$/.test(n.name)) dyn = true; if (n.name === 'shell') shell = true; n = n.parent; }
    m.receiveShadow = true; m.castShadow = !shell && !(part && /^(cable|walnut|paper|brass|tube|off)$/.test((m.material as THREE.Material).name)); if (dyn) { m.castShadow = true; return; }
    const src = m.material as THREE.MeshStandardMaterial, key = src.name + shell + part; let mt = done.get(key) as THREE.MeshStandardMaterial | undefined;
    if (!mt) {
      if (!part) donor.set(src.name, src); else { const d = donor.get(src.name); if (d && !src.map) { src.map = d.map; src.normalMap = d.normalMap; src.roughnessMap = d.roughnessMap; src.metalnessMap = d.metalnessMap; src.normalScale.copy(d.normalScale); src.roughness = d.roughness; src.metalness = d.metalness; src.color.copy(d.color); } }
      mt = src.clone(); done.set(key, mt); mats.push(mt); mt.envMapIntensity = src.metalness > 0.3 ? 0.9 : 0.25;
      if (shell) { mt.lightMap = lm; mt.lightMapIntensity = lmScale * Math.PI; }
      const dull = /^(carpet2?|ceilk|stone|green2|concrete|cstep|pave|rust|green3|wallw|floorw|wall|ceilw?|fabric|paper|mesh|blind|cream|grey|card|note|off|poster|brick|ceilc|cable|rule|carpetr|wallp|sage2|x_\w+|cloth9)$/.test(src.name);   // 霧面材質不算環境反射
      mt.onBeforeCompile = (s) => {
        if (dull) s.fragmentShader = '#undef USE_ENVMAP\n' + s.fragmentShader;
        s.uniforms.uFlash = flash; s.uniforms.uRoom = room; s.uniforms.uOut = out; s.uniforms.uDay = day; s.uniforms.uLd = { value: ld }; s.uniforms.uReg = reg; s.uniforms.uTint = tint; if (part) { s.uniforms.uDark = dark; s.uniforms.uDir = dir; }
        s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec2 vWp;${shell ? '' : `attribute vec3 _light; varying vec3 vLit;${ld ? 'attribute vec3 _light2; varying vec3 vLit2;' : ''}`}`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvWp = (modelMatrix * vec4(position, 1.)).xz;${shell ? '' : `vLit = _light * _light;${ld ? 'vLit2 = _light2 * _light2;' : ''}`}`);
        s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uFlash, uRoom, uOut, uDay;${ld ? 'uniform sampler2D uLd;' : ''} uniform vec4 uReg; uniform vec3 uTint; varying vec2 vWp;${shell ? '' : `varying vec3 vLit;${ld ? 'varying vec3 vLit2;' : ''}`}`).replace('#include <lights_fragment_begin>', lights)
          .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>\n${shell ? (ld ? `irradiance = mix(irradiance, texture2D(uLd, vLightMapUv).rgb * ${(dScale * Math.PI).toFixed(4)}, uDay);` : '') : `irradiance += ${ld ? 'mix(vLit, vLit2 * 0.82, uDay)' : 'vLit'} * ${(vScale * Math.PI).toFixed(4)};`}\nif (vWp.x > uReg.x && vWp.x < uReg.y && vWp.y > uReg.z && vWp.y < uReg.w) irradiance *= uRoom * uTint; else irradiance *= uOut;\n${part ? 'irradiance *= inWay();' : ''}\nirradiance += vec3(.0075,.0095,.0125);\nirradiance += uFlash * vec3(.82,.95,1.) * (0.55 + 0.45 * abs(normal.y));`);
        if (part) s.fragmentShader = s.fragmentShader.replace('uniform float uFlash, uRoom', 'uniform float uDark; uniform vec2 uDir; varying vec2 vWp;\nfloat inWay() { vec2 q = vWp - vec2(-40., -26.); return dot(q, uDir) > 31. && abs(dot(q, vec2(-uDir.y, uDir.x))) < 11. ? uDark : 1.; }\nuniform float uFlash, uRoom').replace('uniform vec3 uTint; varying vec2 vWp;', 'uniform vec3 uTint;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= min(inWay(), 1.);');
      };
      const cl = src.name === 'cloth9'; if (n9) { const f = mt.onBeforeCompile; mt.onBeforeCompile = (s, r) => { f(s, r); Object.assign(s.uniforms, beam); s.vertexShader = s.vertexShader.replace('varying vec2 vWp;', 'varying vec2 vWp; varying vec3 vP9;').replace('vWp = (modelMatrix', 'vP9 = (modelMatrix * vec4(position, 1.)).xyz; vWp = (modelMatrix'); s.fragmentShader = s.fragmentShader.replace('varying vec2 vWp;', 'varying vec2 vWp;\n' + BEAM(cl)).replace('irradiance += uFlash *', 'if (vWp.x > 8.9 && vWp.y < -9.2) irradiance += beam9(inverseTransformDirection(normal, viewMatrix), gl_FrontFacing);\nif (vWp.y < -7.0 && vWp.x < 12.) irradiance += nook9(inverseTransformDirection(normal, viewMatrix));\n' + (cl ? 'irradiance = max(irradiance, vec3(.21, .22, .21) * (.62 + .38 * abs(inverseTransformDirection(normal, viewMatrix).y)));\n' : '') + 'irradiance += uFlash *').replaceAll('getSpotLightInfo( spotLight, geometryPosition, directLight );', 'getSpotLightInfo( spotLight, geometryPosition, directLight ); if (abs(spotLight.distance - 14.) < .001) directLight.color = vec3(0.);'); }; }
      mt.customProgramCacheKey = () => 'st' + shell + dull + !!ld + part + (n9 ? (cl ? 'c9' : 'b9') : '');
      for (const t of [mt.map, mt.normalMap, mt.roughnessMap]) if (t) t.anisotropy = 4;
      if (mt.name === 'ledg' || mt.name === 'exit') mt.emissiveIntensity *= 0.35;
      if (/^x_/.test(mt.name)) mt.color.setScalar(0.62); if (mt.name === 'memorial' || mt.name === 'award' || mt.name === 'board' || mt.name === 'mrsign' || mt.name === 'fire7') mt.color.setScalar(0.42);
      if (/^(dep\d|dial\d|rule)$/.test(mt.name)) mt.color.setScalar(0.62);
      if (mt.name === 'slide') mt.emissiveIntensity *= 0.22;
      if (mt.name === 'slide2') mt.emissiveIntensity *= 0.17; if (/^ext\d$/.test(mt.name)) mt.emissiveIntensity *= 0.55;
      if (mt.name === 'floor9' || mt.name === 'floor7' || mt.name === 'floor4' || mt.name === 'floor2' || mt.name === 'floor1') mt.emissiveIntensity *= 0.35;
      if (mt.name === 'frost') { mt.transparent = true; mt.opacity = 0.42; mt.depthWrite = false; m.castShadow = false; }
      if (mt.name === 'glass') { mt.transparent = true; mt.opacity = 0.12; m.castShadow = false; }
    }
    m.material = mt;
  }); paint(g.scene, lm, lmScale, ''); if (xb) { paint(xb[0].scene, xb[1], lmB, 'b'); xb[0].scene.name = 'deep'; g.scene.add(xb[0].scene); }
  // 大網格依位置切成 6 公尺一塊：看不到的那幾塊就不用畫
  { const inDeep = (o: THREE.Object3D | null): boolean => { while (o) { if (o.name === 'deep') return true; o = o.parent; } return false; }, L: THREE.Mesh[] = []; g.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.geometry.index && m.geometry.index.count > (inDeep(m) ? 600 : 18000) && !/^(car|doorA|doorB|lever|cdoor|plug1|clk1)$/.test(m.name) && !/^(car|doorA|doorB|lever|cdoor|plug1|clk1)$/.test(m.parent?.name ?? '')) L.push(m); });
    for (const m of L) { const ge = m.geometry, ix = ge.index!, ps = ge.attributes.position, v = new THREE.Vector3(), cells = new Map<string, { i: number[]; b: THREE.Box3 }>(); m.updateMatrixWorld(true); for (let t = 0; t < ix.count; t += 3) { const a = ix.getX(t), b = ix.getX(t + 1), c = ix.getX(t + 2), P = [a, b, c].map((q) => new THREE.Vector3().fromBufferAttribute(ps, q)); v.copy(P[0]).add(P[1]).add(P[2]).divideScalar(3).applyMatrix4(m.matrixWorld); const k = Math.floor(v.x / 6) + ',' + Math.floor(v.z / 6); let e = cells.get(k); if (!e) cells.set(k, (e = { i: [], b: new THREE.Box3() })); e.i.push(a, b, c); for (const q of P) e.b.expandByPoint(q); }
      if (cells.size < 2) continue; for (const e of cells.values()) { const n = new THREE.BufferGeometry(); for (const k in ge.attributes) n.setAttribute(k, ge.attributes[k]); n.setIndex(e.i); n.boundingBox = e.b; n.boundingSphere = e.b.getBoundingSphere(new THREE.Sphere()); const o = new THREE.Mesh(n, m.material); o.name = m.name; o.castShadow = m.castShadow; o.receiveShadow = m.receiveShadow; o.position.copy(m.position); o.quaternion.copy(m.quaternion); o.scale.copy(m.scale); if (xb && inDeep(m)) { const c = e.b.getCenter(new THREE.Vector3()).applyMatrix4(m.matrixWorld), X = c.x - CX, Z = CZ - c.z; if (Math.hypot(X, Z) > 26) { let b = -9, k = 0; WAY.forEach((d, i) => { const q = X * d.c + Z * d.s; if (q > b) { b = q; k = i; } }); deep.push({ m: o, k }); } } m.parent!.add(o); } m.removeFromParent(); } }
  const by = (n: string) => g.scene.getObjectByName(n)!;
  return { root: g.scene as unknown as THREE.Group, doorA: by('doorA'), doorB: by('doorB'), lever: by('lever'), cdoor: by('cdoor'), room, out, day, tint, flash, mats, dark, dir, deep };
}
