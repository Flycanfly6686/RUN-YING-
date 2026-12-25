// 地圖共用層：格子、碰撞、尋路、視線、子彈步進、門，以及建模小工具。
// 每一層樓繼承 Level，在建構時填格子、擺傢俱（例如 levels/level12.ts）。
// 座標：一格＝1 公尺。x 往東，z 往南（北＝-z）。格子 (x,z) 佔 [x,x+1]×[z,z+1]。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTexture, tex } from './textures';
import { ElevatorCar, carCells, CarFrame, type CarSpot } from './elevatorCar';
import { muralMaterial, MURAL_SUBJECTS } from './murals';

/** 過關電梯門上的顯示：紅色往下箭頭（每層都一樣） */
const EXIT_PANEL = canvasTexture(28, 12, (g) => {
  g.fillStyle = '#101012';
  g.fillRect(0, 0, 28, 12);
  g.fillStyle = '#2a0c0c';
  g.fillRect(1, 1, 26, 10);
  g.fillStyle = '#ff3b2f';
  for (let i = 0; i < 5; i++) g.fillRect(9 + i, 3 + i, 10 - i * 2, 1);
  g.fillRect(12, 2, 4, 2);
});

export const WALL_H = 3;

/** 玩家的身高（站著／蹲著），用來算能不能鑽過去 */
export const BODY_H = { stand: 1.75, crouch: 0.95 };
/** 不用跳就能踩上去的高度差 */
export const STEP_UP = 0.3;
/** 通風管：管底、管頂的高度（一定要蹲著才進得去） */
export const VENT = { floor: 1.2, ceil: 2.25 };
/** 低矮通道（塌下來的天花板底下）：要蹲著鑽 */
export const LOW_CEIL = 1.05;
/** 倒塌的碎石堆：跳得上去 */
export const RUBBLE_TOP = 0.6;
/** 挑高空間的天花板 */
export const TALL_H = 6;
/** 樓中樓的樓板厚度 */
export const DECK_T = 0.25;
/** 腳高過這個就算「在樓上」：欄杆、樓上房間的牆才擋得到 */
export const UPPER_Y = 1.2;
/** 樓上的扶手：玩家身體離扶手多近才算撞到（比玩家半徑小，身體可以貼著扶手） */
const RAIL_R = 0.1;
/** 樓梯格（cells＝4）往上的方向：0 +x、1 −x、2 +z、3 −z */
export type RampDir = 0 | 1 | 2 | 3;
const RAMP_VEC: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** 鐵格柵（走道）：看得穿 */
const GRATE = canvasTexture(16, 16, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (x % 4 !== 0 && y % 4 !== 0) continue;
      g.fillStyle = x % 4 === 0 && y % 4 === 0 ? '#7a7f88' : x % 4 === 0 ? '#5a5f68' : '#4a4e56';
      g.fillRect(x, y, 1, 1);
    }
}, true);
/** 機房的高架地板 */
const RAISED = canvasTexture(16, 16, (g, w, h) => {
  g.fillStyle = '#8e9296';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#7c8084';
  for (let y = 2; y < h; y += 3) for (let x = 2; x < w; x += 3) g.fillRect(x, y, 1, 1);
  g.fillStyle = '#5a5e62';
  g.fillRect(0, 0, w, 1);
  g.fillRect(0, 0, 1, h);
}, true);
/** 鋼板樓梯踏面 */
const TREAD = canvasTexture(16, 16, (g, w, h) => {
  g.fillStyle = '#5b6068';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#7d838c';
  for (let y = 1; y < h; y += 4) for (let x = (y >> 2) % 2 ? 1 : 3; x < w; x += 4) g.fillRect(x, y, 2, 1);
  g.fillStyle = '#c9a227';
  g.fillRect(0, 0, w, 2);
}, true);
export const DECK_TEX = { grate: GRATE, raised: RAISED, tread: TREAD };

export interface Seat {
  x: number;
  z: number;
  /** 座位面向（朝向桌子）：+1 往南、-1 往北 */
  dir: 1 | -1;
  monitorZ: number;
}

export interface DoorDef {
  id: string;
  cells: Array<[number, number]>;
  /** 門板中心與朝向 */
  x: number;
  z: number;
  alongX: boolean;
}

/** 一組隔板座位：x0–x1，北排桌子 zN、南排桌子 zS（背對背兩排） */
export interface Block {
  x0: number;
  x1: number;
  zN: number;
  zS: number;
}

export interface LevelSpec {
  /** 東西寬（格） */
  w: number;
  /** 最北的格子列（含） */
  zMin: number;
  /** 最南的格子列＋1 */
  zMax: number;
  doors: Record<string, DoorDef>;
}

export class Level {
  readonly W: number;
  readonly ZMIN: number;
  readonly ZMAX: number;
  readonly NZ: number;
  readonly CELLS: number;
  readonly cells: Uint8Array; // 0 地板 1 牆 2 傢俱 3 通風管（只有玩家鑽得進去、擋視線）4 樓梯
  /** 傢俱／通風管格子上面能站的高度（傢俱預設 9＝爬不上去） */
  readonly top: Float32Array;
  /** 格子上方的淨高（預設到天花板） */
  readonly ceil: Float32Array;
  /** 還沒拆開蓋子的通風管格子 */
  readonly closedVents = new Set<number>();
  /** 樓中樓：樓板頂面的高度（0＝沒有） */
  readonly deck: Float32Array;
  /** 樓上才擋路的格子：樓中樓邊緣的欄杆、樓上房間的牆 */
  readonly upperBlock: Uint8Array;
  /** 樓梯（cells＝4）：往上的方向、低端與高端的高度 */
  readonly ramps = new Map<number, { dir: RampDir; lo: number; hi: number }>();
  /** 有樓中樓／樓梯（敵人尋路分上下兩層） */
  hasDecks = false;
  readonly doors: Record<string, DoorDef>;
  readonly lockedDoors = new Set<string>();
  readonly seats: Seat[] = [];
  /** 電梯車廂（蓋在牆裡）；hollow＝被車廂挖掉、不畫牆方塊的格子（格子表上還是牆） */
  readonly cars: ElevatorCar[] = [];
  readonly hollow = new Set<number>();
  /** 過關用的電梯、到站時出來的電梯 */
  exitCar: ElevatorCar | null = null;
  arrivalCar: ElevatorCar | null = null;
  /** 不是過關用的電梯（1F 大廳 ⇄ B1 貨梯） */
  liftCar: ElevatorCar | null = null;
  readonly group = new THREE.Group();
  private doorMeshes = new Map<string, THREE.Mesh>();
  readonly ceilingLightMat = new THREE.MeshLambertMaterial({ map: tex.ceilingLight, emissive: 0xffffff, emissiveMap: tex.ceilingLight });
  readonly exitSignMat = new THREE.MeshLambertMaterial({ map: tex.exitSign, emissive: 0xffffff, emissiveMap: tex.exitSign });
  readonly screenMat = new THREE.MeshLambertMaterial({ map: tex.screen, emissive: 0xffffff, emissiveMap: tex.screen, emissiveIntensity: 0.9 });

  constructor(spec: LevelSpec) {
    this.W = spec.w;
    this.ZMIN = spec.zMin;
    this.ZMAX = spec.zMax;
    this.NZ = spec.zMax - spec.zMin;
    this.CELLS = this.W * this.NZ;
    this.cells = new Uint8Array(this.CELLS);
    this.top = new Float32Array(this.CELLS).fill(9);
    this.ceil = new Float32Array(this.CELLS).fill(WALL_H);
    this.deck = new Float32Array(this.CELLS);
    this.upperBlock = new Uint8Array(this.CELLS);
    this.doors = spec.doors;
  }

  /** 敵人距離場的大小（有樓中樓時分上下兩層） */
  get fieldSize(): number {
    return this.hasDecks ? this.CELLS * 2 : this.CELLS;
  }

  /** 樓梯格上某一點的高度 */
  rampHeight(i: number, x: number, z: number): number {
    const r = this.ramps.get(i);
    if (!r) return 0;
    const cx = i % this.W;
    const cz = ((i / this.W) | 0) + this.ZMIN;
    let u = r.dir === 0 ? x - cx : r.dir === 1 ? cx + 1 - x : r.dir === 2 ? z - cz : cz + 1 - z;
    u = Math.max(0, Math.min(1, u));
    return r.lo + (r.hi - r.lo) * u;
  }

  idx(x: number, z: number): number {
    return (z - this.ZMIN) * this.W + x;
  }

  inside(x: number, z: number): boolean {
    return x >= 0 && z >= this.ZMIN && x < this.W && z < this.ZMAX;
  }

  isDoorCell(x: number, z: number): boolean {
    return Object.values(this.doors).some((d) => d.cells.some(([dx, dz]) => dx === x && dz === z));
  }

  isBlockedCell(x: number, z: number): boolean {
    if (!this.inside(x, z)) return true;
    if (this.cells[this.idx(x, z)] !== 0) return true;
    for (const id of this.lockedDoors) {
      if (this.doors[id].cells.some(([dx, dz]) => dx === x && dz === z)) return true;
    }
    return false;
  }

  /** 圓形與格子碰撞 */
  collides(x: number, z: number, r: number, y?: number): boolean {
    const x0 = Math.floor(x - r);
    const x1 = Math.floor(x + r);
    const z0 = Math.floor(z - r);
    const z1 = Math.floor(z + r);
    const layered = y !== undefined && this.hasDecks;
    for (let cz = z0; cz <= z1; cz++)
      for (let cx = x0; cx <= x1; cx++) {
        const nx = Math.max(cx, Math.min(x, cx + 1));
        const nz = Math.max(cz, Math.min(z, cz + 1));
        if ((nx - x) ** 2 + (nz - z) ** 2 >= r * r) continue;
        if (layered) {
          // 樓梯：只能從差不多的高度踏上去（從側面撞上去就是牆）
          if (this.inside(cx, cz) && this.cells[this.idx(cx, cz)] === 4) {
            if (Math.abs(this.rampHeight(this.idx(cx, cz), nx, nz) - y) > 0.5) return true;
            continue;
          }
          if (this.enemyBlocked(cx, cz, y)) return true;
        } else if (this.isBlockedCell(cx, cz)) return true;
      }
    return false;
  }

  // ───────────────────── 玩家的立體碰撞 ─────────────────────
  // 敵人只走平面（cells）；玩家多了高度：能站上桌子、箱子，蹲著能鑽通風管和低矮通道。

  /** 玩家（腳在 feet、身高 h）進不進得了這一格；(px,pz)＝身體碰到這格最近的點（樓梯用） */
  playerBlockedCell(x: number, z: number, feet: number, h: number, px = x + 0.5, pz = z + 0.5, graze = false): boolean {
    if (!this.inside(x, z)) return true;
    const i = this.idx(x, z);
    const c = this.cells[i];
    if (c === 1) return true;
    for (const id of this.lockedDoors) if (this.doors[id].cells.some(([dx, dz]) => dx === x && dz === z)) return true;
    const dk = this.deck[i];
    // 樓上：欄杆、樓上房間的牆
    // （扶手是一條細線：身體只是擦到旁邊那格不算，不然樓梯、走道上能走的寬度只剩一點點）
    if (this.upperBlock[i] && !graze && feet > UPPER_Y && (dk === 0 || feet >= dk - STEP_UP)) return true;
    // 站在樓中樓上
    if (dk > 0 && feet >= dk - STEP_UP) return this.ceil[i] - Math.max(dk, feet) < h - 0.01;
    // 樓板底下：頭頂是樓板
    const cl = dk > 0 ? Math.min(this.ceil[i], dk - DECK_T) : this.ceil[i];
    if (c === 0) return cl - feet < h;
    if (c === 4) {
      const t = this.rampHeight(i, px, pz);
      if (t > feet + STEP_UP) return true;
      return cl - Math.max(t, feet) < h - 0.01;
    }
    if (this.closedVents.has(i)) return true;
    const t = this.top[i];
    if (t > feet + STEP_UP) return true;
    return cl - Math.max(t, feet) < h - 0.01;
  }

  /** 圓形與格子的立體碰撞 */
  playerCollides(x: number, z: number, r: number, feet: number, h: number): boolean {
    for (const c of this.cars) {
      const v = c.collide(x, z, r);
      if (v !== null) return v;
    }
    const x0 = Math.floor(x - r);
    const x1 = Math.floor(x + r);
    const z0 = Math.floor(z - r);
    const z1 = Math.floor(z + r);
    for (let cz = z0; cz <= z1; cz++)
      for (let cx = x0; cx <= x1; cx++) {
        const nx = Math.max(cx, Math.min(x, cx + 1));
        const nz = Math.max(cz, Math.min(z, cz + 1));
        const d2 = (nx - x) ** 2 + (nz - z) ** 2;
        if (d2 >= r * r) continue;
        if (this.playerBlockedCell(cx, cz, feet, h, nx, nz, d2 >= RAIL_R * RAIL_R)) return true;
      }
    return false;
  }

  /** 玩家逐軸移動並滑牆 */
  movePlayer(pos: { x: number; z: number }, dx: number, dz: number, r: number, feet: number, h: number): void {
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / 0.2));
    const sx = dx / steps;
    const sz = dz / steps;
    for (let i = 0; i < steps; i++) {
      if (!this.playerCollides(pos.x + sx, pos.z, r, feet, h)) pos.x += sx;
      if (!this.playerCollides(pos.x, pos.z + sz, r, feet, h)) pos.z += sz;
    }
  }

  /** 腳下的高度：身體壓到的格子裡最高、又踩得上去的那一格 */
  groundAt(x: number, z: number, r: number, feet: number): number {
    let g = 0;
    const r2 = r * 0.8;
    for (let cz = Math.floor(z - r2); cz <= Math.floor(z + r2); cz++)
      for (let cx = Math.floor(x - r2); cx <= Math.floor(x + r2); cx++) {
        if (!this.inside(cx, cz)) continue;
        const i = this.idx(cx, cz);
        const c = this.cells[i];
        const dk = this.deck[i];
        if (dk > 0 && dk <= feet + STEP_UP && dk > g) g = dk;
        let t: number;
        if (c === 4) t = this.rampHeight(i, Math.max(cx, Math.min(x, cx + 1)), Math.max(cz, Math.min(z, cz + 1)));
        else if (c === 2 || c === 3) t = this.top[i];
        else continue;
        if (t <= feet + STEP_UP && t > g) g = t;
      }
    return g;
  }

  /** 頭上的淨高：身體壓到的格子裡最低的（在樓中樓底下時是樓板） */
  ceilingAt(x: number, z: number, r: number, feet = 0): number {
    let m = 99;
    for (let cz = Math.floor(z - r); cz <= Math.floor(z + r); cz++)
      for (let cx = Math.floor(x - r); cx <= Math.floor(x + r); cx++) {
        if (!this.inside(cx, cz)) continue;
        const i = this.idx(cx, cz);
        if (this.cells[i] === 1) continue;
        let cl = this.ceil[i];
        const dk = this.deck[i];
        if (dk > 0 && feet < dk - STEP_UP - 0.01) cl = Math.min(cl, dk - DECK_T);
        m = Math.min(m, cl);
      }
    return m === 99 ? WALL_H : m;
  }

  /** 在通風管裡（敵人摸不到、看不到） */
  inVent(x: number, z: number): boolean {
    const cx = Math.floor(x);
    const cz = Math.floor(z);
    return this.inside(cx, cz) && this.cells[this.idx(cx, cz)] === 3;
  }

  /** 傢俱上面能站的高度（桌子、箱子） */
  protected setTop(x: number, z: number, h: number): void {
    this.top[this.idx(x, z)] = h;
  }

  /** 通風管格子（牆裡的一段管子，管口的蓋子要先拆） */
  protected markVent(x: number, z: number): void {
    const i = this.idx(x, z);
    this.cells[i] = 3;
    this.top[i] = VENT.floor;
    this.ceil[i] = VENT.ceil;
    this.closedVents.add(i);
  }

  /** 低矮通道：敵人過不去，玩家要蹲著鑽 */
  protected markLow(x: number, z: number): void {
    const i = this.idx(x, z);
    this.cells[i] = 2;
    this.top[i] = 0;
    this.ceil[i] = LOW_CEIL;
  }

  /** 倒塌：碎石堆（跳得上去、敵人過不去）／塌下來的天花板（要蹲著鑽）／堵死 */
  bury(x: number, z: number, kind: 'rubble' | 'low' | 'block'): void {
    if (!this.inside(x, z) || this.isDoorCell(x, z)) return;
    const i = this.idx(x, z);
    const c = this.cells[i];
    if (c === 1 || c === 3) return;
    if (kind === 'low') {
      if (c !== 0) return;
      this.cells[i] = 2;
      this.top[i] = 0;
      this.ceil[i] = LOW_CEIL;
      return;
    }
    if (kind === 'block') this.top[i] = 9;
    else this.top[i] = c === 2 ? (this.top[i] >= 9 ? 9 : Math.max(this.top[i], RUBBLE_TOP)) : RUBBLE_TOP;
    this.cells[i] = 2;
  }

  /** 通風管的管口（管子格子旁邊就是地板）：拆蓋子用 */
  readonly ventMouths: Array<{ x: number; z: number; nx: number; nz: number; grille: THREE.Mesh }> = [];

  /** 通風管：上下補牆、管壁、管口的鐵網蓋 */
  protected buildVents(): void {
    const wallGeos: THREE.BufferGeometry[] = [];
    const metalGeos: THREE.BufferGeometry[] = [];
    const H = VENT.ceil - VENT.floor;
    for (let z = this.ZMIN; z < this.ZMAX; z++)
      for (let x = 0; x < this.W; x++) {
        if (this.cells[this.idx(x, z)] !== 3) continue;
        const lo = new THREE.BoxGeometry(1, VENT.floor, 1);
        lo.translate(x + 0.5, VENT.floor / 2, z + 0.5);
        const hi = new THREE.BoxGeometry(1, WALL_H - VENT.ceil, 1);
        hi.translate(x + 0.5, (WALL_H + VENT.ceil) / 2, z + 0.5);
        wallGeos.push(lo, hi);
        // 管底、管頂
        const fl = new THREE.PlaneGeometry(1, 1);
        fl.rotateX(-Math.PI / 2);
        fl.translate(x + 0.5, VENT.floor + 0.005, z + 0.5);
        const cl = new THREE.PlaneGeometry(1, 1);
        cl.rotateX(Math.PI / 2);
        cl.translate(x + 0.5, VENT.ceil - 0.005, z + 0.5);
        metalGeos.push(fl, cl);
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx;
          const nz = z + dz;
          const nc = this.inside(nx, nz) ? this.cells[this.idx(nx, nz)] : 1;
          if (nc === 3) continue;
          // 地板、或踩得上去的矮東西（墊腳的紙箱）＝管口；其他（牆、床、高櫃）＝管壁
          const ni = this.inside(nx, nz) ? this.idx(nx, nz) : -1;
          const open = nc === 0 || (nc === 2 && ni >= 0 && this.top[ni] <= VENT.floor + 0.01);
          if (!open) {
            // 管壁（蓋住旁邊那格牆／傢俱的內側）
            const w = new THREE.PlaneGeometry(1, H);
            w.rotateY(dx === 1 ? -Math.PI / 2 : dx === -1 ? Math.PI / 2 : dz === 1 ? Math.PI : 0);
            w.translate(x + 0.5 + dx * 0.495, VENT.floor + H / 2, z + 0.5 + dz * 0.495);
            metalGeos.push(w);
            continue;
          }
          // 管口：外框＋鐵網蓋
          const ox = x + 0.5 + dx * 0.5;
          const oz = z + 0.5 + dz * 0.5;
          const along = dz !== 0; // 管口平面沿著 x
          const frame = (w: number, h: number, y: number, off: number) => {
            const g = new THREE.BoxGeometry(along ? w : 0.06, h, along ? 0.06 : w);
            g.translate(ox + (along ? off : 0), y, oz + (along ? 0 : off));
            metalGeos.push(g);
          };
          frame(1, 0.06, VENT.floor, 0);
          frame(1, 0.06, VENT.ceil, 0);
          frame(0.06, H, VENT.floor + H / 2, -0.47);
          frame(0.06, H, VENT.floor + H / 2, 0.47);
          const grille = new THREE.Mesh(new THREE.PlaneGeometry(0.9, H - 0.06), this.lambert(tex.ventGrille));
          grille.position.set(ox + dx * 0.02, VENT.floor + H / 2, oz + dz * 0.02);
          grille.rotation.y = dx === 1 ? Math.PI / 2 : dx === -1 ? -Math.PI / 2 : dz === 1 ? 0 : Math.PI;
          (grille.material as THREE.MeshLambertMaterial).side = THREE.DoubleSide;
          (grille.material as THREE.MeshLambertMaterial).transparent = true;
          (grille.material as THREE.MeshLambertMaterial).alphaTest = 0.4;
          this.group.add(grille);
          this.ventMouths.push({ x: ox + dx * 0.5, z: oz + dz * 0.5, nx: dx, nz: dz, grille });
        }
      }
    if (wallGeos.length) this.group.add(new THREE.Mesh(mergeGeometries(wallGeos), this.wallMat ?? this.lambert(tex.wall)));
    if (metalGeos.length) {
      const mat = this.lambert(tex.ventMetal);
      mat.side = THREE.DoubleSide;
      this.group.add(new THREE.Mesh(mergeGeometries(metalGeos.map((g) => g.toNonIndexed())), mat));
    }
  }

  /** 拆掉管口的蓋子（整段管子都打開） */
  openVent(mouth: { x: number; z: number; grille: THREE.Mesh; nx: number; nz: number }): void {
    // 蓋子掉在地上
    const g = mouth.grille;
    g.rotation.set(-Math.PI / 2, 0, Math.random() * 0.6 - 0.3);
    g.position.set(g.position.x + mouth.nx * 0.6, 0.02, g.position.z + mouth.nz * 0.6);
    // 從這個管口往裡面，整段相連的管子都打開
    const stack: Array<[number, number]> = [[Math.floor(mouth.x - mouth.nx), Math.floor(mouth.z - mouth.nz)]];
    while (stack.length) {
      const [x, z] = stack.pop()!;
      if (!this.inside(x, z)) continue;
      const i = this.idx(x, z);
      if (this.cells[i] !== 3 || !this.closedVents.has(i)) continue;
      this.closedVents.delete(i);
      stack.push([x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]);
    }
    // 同一段管子的其他管口：蓋子也一起拿掉
    for (const m of this.ventMouths) {
      if (m === mouth || m.grille.position.y < 0.1) continue;
      const i = this.idx(Math.floor(m.x - m.nx), Math.floor(m.z - m.nz));
      if (!this.closedVents.has(i)) m.grille.visible = false;
    }
  }

  /** 低矮通道：塌下來的天花板（一片片斜掛的板子、斷掉的骨架、上面黑漆漆的洞、垂下來的電線） */
  protected buildLowPassages(): void {
    const slab: THREE.BufferGeometry[] = [];
    const beam: THREE.BufferGeometry[] = [];
    const wire: THREE.BufferGeometry[] = [];
    const hole: THREE.BufferGeometry[] = [];
    let k = 0;
    for (let z = this.ZMIN; z < this.ZMAX; z++)
      for (let x = 0; x < this.W; x++) {
        const i = this.idx(x, z);
        if (this.cells[i] !== 2 || this.top[i] !== 0 || this.ceil[i] >= WALL_H) continue;
        k++;
        const sgn = k % 2 ? 1 : -1;
        // 最底下壓著的兩片：鑽過去時頭上看到的
        for (let j = 0; j < 2; j++) {
          const g = new THREE.BoxGeometry(1.0, 0.04, 0.6);
          g.rotateX((j ? 0.12 : -0.08) * sgn);
          g.rotateZ(((k + j) % 3) * 0.04 - 0.04);
          g.translate(x + 0.5, LOW_CEIL + 0.04 + j * 0.04, z + 0.2 + j * 0.6);
          slab.push(g);
        }
        // 往上斜靠、交錯的板子（一端掉下來、一端還掛在天花板上）
        for (let j = 0; j < 4; j++) {
          const g = new THREE.BoxGeometry(0.62, 0.035, 0.95);
          g.rotateX((0.55 + j * 0.18) * (j % 2 ? -1 : 1) * sgn);
          g.rotateZ((j - 1.5) * 0.22);
          g.translate(x + 0.22 + (j % 2) * 0.56, LOW_CEIL + 0.45 + j * 0.28, z + 0.5 + (j - 1.5) * 0.1);
          slab.push(g);
        }
        // 斷掉的 T 型骨架
        for (let j = 0; j < 2; j++) {
          const b = new THREE.BoxGeometry(0.05, 0.05, 1.5);
          b.rotateX((0.7 + j * 0.3) * (j ? -sgn : sgn));
          b.rotateY(j ? 0.5 : -0.3);
          b.translate(x + 0.3 + j * 0.4, LOW_CEIL + 0.8 + j * 0.25, z + 0.5);
          beam.push(b);
        }
        // 天花板破掉的洞：上面是黑的
        const h = new THREE.BoxGeometry(1, WALL_H - 2.35, 1);
        h.translate(x + 0.5, (WALL_H + 2.35) / 2, z + 0.5);
        hole.push(h);
        for (let j = 0; j < 3; j++) {
          const len = 0.5 + ((k + j) % 3) * 0.25;
          const w = new THREE.BoxGeometry(0.02, len, 0.02);
          w.rotateZ(((k + j) % 3 - 1) * 0.25);
          w.translate(x + 0.2 + j * 0.3, LOW_CEIL + 0.1 + len / 2 - 0.35, z + 0.25 + j * 0.25);
          wire.push(w);
        }
      }
    if (!slab.length) return;
    this.group.add(new THREE.Mesh(mergeGeometries(slab), this.lambert(tex.ceiling)));
    this.group.add(new THREE.Mesh(mergeGeometries(beam), new THREE.MeshLambertMaterial({ color: 0x9aa0a8 })));
    this.group.add(new THREE.Mesh(mergeGeometries(wire), new THREE.MeshLambertMaterial({ color: 0x151515 })));
    this.group.add(new THREE.Mesh(mergeGeometries(hole), new THREE.MeshBasicMaterial({ color: 0x0b0a09 })));
  }

  /** 逐軸移動並滑牆 */
  move(pos: { x: number; z: number }, dx: number, dz: number, r: number, y?: number): void {
    const x0 = pos.x;
    const z0 = pos.z;
    this.slide(pos, dx, dz, r, y);
    // 卡在牆角（往前走不動）：往這一格的中線靠過去，繞過轉角，不會一直貼著牆磨
    const want = Math.hypot(dx, dz);
    if (want < 1e-4) return;
    const got = Math.hypot(pos.x - x0, pos.z - z0);
    if (got >= want * 0.6) return;
    const cx = Math.floor(pos.x);
    const cz = Math.floor(pos.z);
    if (this.isBlockedCell(cx, cz)) return;
    const ux = dx / want;
    const uz = dz / want;
    const ox = cx + 0.5 - pos.x;
    const oz = cz + 0.5 - pos.z;
    const along = ox * ux + oz * uz;
    const px = ox - along * ux;
    const pz = oz - along * uz;
    const pl = Math.hypot(px, pz);
    if (pl < 0.02) return;
    const k = Math.min(pl, want - got) / pl;
    this.slide(pos, px * k, pz * k, r, y);
  }

  /** 逐軸移動、碰到就滑牆 */
  private slide(pos: { x: number; z: number }, dx: number, dz: number, r: number, y?: number): void {
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / 0.2));
    const sx = dx / steps;
    const sz = dz / steps;
    for (let i = 0; i < steps; i++) {
      if (!this.collides(pos.x + sx, pos.z, r, y)) pos.x += sx;
      if (!this.collides(pos.x, pos.z + sz, r, y)) pos.z += sz;
    }
  }

  // ───────────────────── 樓中樓：敵人的上下兩層 ─────────────────────
  // 尋路節點：地面、樓梯＝格子編號；樓中樓上＝CELLS＋格子編號。
  // 地面 ↔ 樓梯低端 ↔ 樓梯 ↔ 樓梯高端 ↔ 樓中樓。

  /** 敵人（腳在 y）能不能站在這一格 */
  enemyBlocked(x: number, z: number, y: number): boolean {
    if (!this.inside(x, z)) return true;
    const i = this.idx(x, z);
    if (this.cells[i] === 4) return false;
    if (y > UPPER_Y + 0.3) return !(this.deck[i] > 0 && !this.upperBlock[i]);
    return this.isBlockedCell(x, z);
  }

  /** 敵人腳下的高度（樓梯上、樓中樓上） */
  enemyGround(x: number, z: number, y: number): number {
    if (!this.hasDecks) return 0;
    const cx = Math.floor(x);
    const cz = Math.floor(z);
    if (!this.inside(cx, cz)) return y;
    const i = this.idx(cx, cz);
    if (this.cells[i] === 4) return this.rampHeight(i, x, z);
    if (this.deck[i] > 0 && y > UPPER_Y + 0.3) return this.deck[i];
    return 0;
  }

  /** 站在 (x,y,z) 的尋路節點；站不住的地方回傳 −1 */
  nodeAt(x: number, z: number, y: number): number {
    const cx = Math.floor(x);
    const cz = Math.floor(z);
    if (!this.inside(cx, cz)) return -1;
    const i = this.idx(cx, cz);
    if (this.cells[i] === 4) return i;
    if (this.deck[i] > 0 && y > UPPER_Y + 0.3) return this.upperBlock[i] ? -1 : this.CELLS + i;
    return this.isBlockedCell(cx, cz) ? -1 : i;
  }

  /** 尋路節點的鄰居 */
  forEachNeighbor(n: number, cb: (m: number, x: number, z: number) => void): void {
    const N = this.CELLS;
    const up = n >= N;
    const i = up ? n - N : n;
    const x = i % this.W;
    const z = ((i / this.W) | 0) + this.ZMIN;
    const ramp = !up && this.cells[i] === 4 ? this.ramps.get(i) : undefined;
    for (let k = 0; k < 4; k++) {
      const [dx, dz] = RAMP_VEC[k];
      const nx = x + dx;
      const nz = z + dz;
      if (!this.inside(nx, nz)) continue;
      const j = this.idx(nx, nz);
      const rj = this.cells[j] === 4 ? this.ramps.get(j) : undefined;
      const deckOk = this.deck[j] > 0 && !this.upperBlock[j];
      if (up) {
        // 樓中樓 → 樓中樓、樓梯的高端
        if (deckOk) cb(N + j, nx, nz);
        else if (rj && RAMP_VEC[rj.dir][0] === -dx && RAMP_VEC[rj.dir][1] === -dz) cb(j, nx, nz);
      } else if (ramp) {
        const [ax, az] = RAMP_VEC[ramp.dir];
        if (dx === ax && dz === az) {
          // 往上：下一階、樓中樓
          if (rj && rj.dir === ramp.dir) cb(j, nx, nz);
          else if (deckOk) cb(N + j, nx, nz);
        } else if (dx === -ax && dz === -az) {
          // 往下：上一階、地面
          if (rj && rj.dir === ramp.dir) cb(j, nx, nz);
          else if (!this.isBlockedCell(nx, nz)) cb(j, nx, nz);
        }
      } else if (!this.isBlockedCell(nx, nz)) cb(j, nx, nz);
      else if (rj && RAMP_VEC[rj.dir][0] === dx && RAMP_VEC[rj.dir][1] === dz) cb(j, nx, nz);
    }
  }

  /** 這一點在不在實心的東西裡（樓板、樓上的牆、樓梯底下）：子彈、丟出去的東西用 */
  solidAt(x: number, y: number, z: number): boolean {
    if (!this.hasDecks) return false;
    const cx = Math.floor(x);
    const cz = Math.floor(z);
    if (!this.inside(cx, cz)) return true;
    const i = this.idx(cx, cz);
    const dk = this.deck[i];
    if (dk > 0 && y > dk - DECK_T && y < dk) return true;
    if (dk > 0 && this.upperBlock[i] && y > dk) return true;
    return this.cells[i] === 4 && y < this.rampHeight(i, x, z);
  }

  /** 從目標格做 BFS 的距離場，敵人往距離較小的格子走 */
  distanceField(tx: number, tz: number, out?: Int16Array, ty = 0): Int16Array {
    if (this.hasDecks && (!out || out.length >= this.CELLS * 2)) return this.layeredField(tx, tz, ty, out);
    const d = out ?? new Int16Array(this.CELLS);
    d.fill(-1);
    const sx = Math.floor(tx);
    const sz = Math.floor(tz);
    const q = new Int32Array(this.CELLS);
    let head = 0;
    let tail = 0;
    if (this.isBlockedCell(sx, sz)) {
      // 玩家站在桌上：從桌子旁邊的走道開始算（通風管裡就找不到路）
      if (!this.inside(sx, sz) || this.cells[this.idx(sx, sz)] !== 2) return d;
      for (const [nx, nz] of [[sx + 1, sz], [sx - 1, sz], [sx, sz + 1], [sx, sz - 1]]) {
        if (this.isBlockedCell(nx, nz)) continue;
        const ni = this.idx(nx, nz);
        d[ni] = 1;
        q[tail++] = ni;
      }
      if (!tail) return d;
    } else {
      d[this.idx(sx, sz)] = 0;
      q[tail++] = this.idx(sx, sz);
    }
    while (head < tail) {
      const i = q[head++];
      const x = i % this.W;
      const z = ((i / this.W) | 0) + this.ZMIN;
      const nd = d[i] + 1;
      const n = [[x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]];
      for (const [nx, nz] of n) {
        if (this.isBlockedCell(nx, nz)) continue;
        const ni = this.idx(nx, nz);
        if (d[ni] !== -1) continue;
        d[ni] = nd;
        q[tail++] = ni;
      }
    }
    return d;
  }

  /** 有樓中樓時的距離場：上下兩層、樓梯相連 */
  private layeredField(tx: number, tz: number, ty: number, out?: Int16Array): Int16Array {
    const N2 = this.CELLS * 2;
    const d = out ?? new Int16Array(N2);
    d.fill(-1);
    const q = new Int32Array(N2);
    let head = 0;
    let tail = 0;
    const s = this.nodeAt(tx, tz, ty);
    if (s >= 0) {
      d[s] = 0;
      q[tail++] = s;
    } else {
      // 站在桌上之類：從旁邊能走的地方開始
      const sx = Math.floor(tx);
      const sz = Math.floor(tz);
      for (const [nx, nz] of [[sx + 1, sz], [sx - 1, sz], [sx, sz + 1], [sx, sz - 1]]) {
        const m = this.nodeAt(nx + 0.5, nz + 0.5, ty);
        if (m < 0 || d[m] >= 0) continue;
        d[m] = 1;
        q[tail++] = m;
      }
    }
    while (head < tail) {
      const n = q[head++];
      const nd = d[n] + 1;
      this.forEachNeighbor(n, (m) => {
        if (d[m] >= 0) return;
        d[m] = nd;
        q[tail++] = m;
      });
    }
    return d;
  }

  /** 視線檢查（格子步進；只有牆擋視線） */
  lineOfSight(ax: number, az: number, bx: number, bz: number): boolean {
    const dist = Math.hypot(bx - ax, bz - az);
    const steps = Math.ceil(dist / 0.25);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const x = Math.floor(ax + (bx - ax) * t);
      const z = Math.floor(az + (bz - az) * t);
      if (!this.inside(x, z)) return false;
      const c = this.cells[this.idx(x, z)];
      if (c === 1 || c === 3) return false;
    }
    return true;
  }

  /** 子彈的 3D 步進：碰到牆或打到矮傢俱（高度低於 0.8 公尺）就停，回傳飛行距離 */
  rayDistance(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max = 30): number {
    const step = 0.05;
    for (let t = step; t < max; t += step) {
      const x = ox + dx * t;
      const y = oy + dy * t;
      const z = oz + dz * t;
      if (y <= 0) return t;
      const cx = Math.floor(x);
      const cz = Math.floor(z);
      if (!this.inside(cx, cz)) return t;
      const ci = this.idx(cx, cz);
      if (y >= Math.max(WALL_H, this.ceil[ci])) return t;
      const c = this.cells[ci];
      if (c === 1) return t;
      if (this.hasDecks && this.solidAt(x, y, z)) return t;
      if (c === 2 && (y < Math.min(0.8, this.top[ci]) || y > this.ceil[ci])) return t;
      if (c === 3 && (y < this.top[ci] || y > this.ceil[ci] || this.closedVents.has(ci))) return t;
      for (const id of this.lockedDoors)
        if (this.doors[id].cells.some(([ex, ez]) => ex === cx && ez === cz)) return t;
    }
    return max;
  }

  setDoorLocked(id: string, locked: boolean): void {
    if (locked) this.lockedDoors.add(id);
    else this.lockedDoors.delete(id);
    const m = this.doorMeshes.get(id);
    if (m) m.visible = locked;
  }

  // ───────────────────────── 建格子 ─────────────────────────
  /** 依函式決定哪些格子是牆；門的格子一律是空的 */
  protected fillWalls(isWall: (x: number, z: number) => boolean): void {
    for (let z = this.ZMIN; z < this.ZMAX; z++)
      for (let x = 0; x < this.W; x++) {
        const wall = isWall(x, z) && !this.isDoorCell(x, z);
        this.cells[this.idx(x, z)] = wall ? 1 : 0;
      }
  }

  /** 標成傢俱（擋路、擋低處的子彈，不擋視線） */
  protected solid(x0: number, z0: number, x1 = x0, z1 = z0): void {
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) this.cells[this.idx(x, z)] = 2;
  }

  /** 標成牆（柱子） */
  protected pillar(x: number, z: number): void {
    this.cells[this.idx(x, z)] = 1;
  }

  /** 隔板座位：標格子並登記座位（建模用 buildCubicles） */
  protected markCubicles(blocks: Block[]): void {
    for (const { x0, x1, zN, zS } of blocks)
      for (let x = x0; x <= x1; x++) {
        this.cells[this.idx(x, zN)] = 2;
        this.cells[this.idx(x, zS)] = 2;
        this.seats.push({ x: x + 0.5, z: zN - 0.5, dir: 1, monitorZ: zN + 0.55 });
        this.seats.push({ x: x + 0.5, z: zS + 1.5, dir: -1, monitorZ: zS + 0.45 });
      }
  }

  // ───────────────────────── 建模小工具 ─────────────────────────
  protected lambert(map: THREE.Texture, extra: THREE.MeshLambertMaterialParameters = {}): THREE.MeshLambertMaterial {
    return new THREE.MeshLambertMaterial({ map, ...extra });
  }

  /** 方塊：(x, z) 是中心，y 從地面算起 */
  protected box(t: THREE.Texture | THREE.Material, w: number, h: number, d: number, x: number, z: number, y = 0, rotY = 0): THREE.Mesh {
    const mat = t instanceof THREE.Material ? t : this.lambert(t);
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y + h / 2, z);
    m.rotation.y = rotY;
    this.group.add(m);
    return m;
  }

  /** 貼在牆上的平面；facing：平面朝向（'s' 朝南、'n' 朝北、'e' 朝東、'w' 朝西） */
  /** 牆上已經掛了東西的格子（壁畫不要疊上去） */
  readonly wallUsed = new Set<string>();

  protected wallPlane(t: THREE.Texture | THREE.Material, w: number, h: number, x: number, y: number, z: number, facing: 'n' | 's' | 'e' | 'w'): THREE.Mesh {
    // 寬的東西（電梯門、白板）會蓋到好幾格牆：每一格都登記，壁畫才不會疊上去
    const alongX = facing === 's' || facing === 'n';
    const c = alongX ? x : z;
    for (let k = Math.floor(c - w / 2 + 0.02); k <= Math.floor(c + w / 2 - 0.02); k++)
      this.wallUsed.add(alongX ? `${k},${Math.floor(z)}` : `${Math.floor(x)},${k}`);
    const mat = t instanceof THREE.Material ? t : this.lambert(t);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(x, y, z);
    m.rotation.y = { s: 0, n: Math.PI, e: Math.PI / 2, w: -Math.PI / 2 }[facing];
    this.group.add(m);
    return m;
  }

  /** 局部地板（覆蓋在主地板上） */
  protected floorPatch(t: THREE.Texture, x0: number, z0: number, w: number, d: number): void {
    const tx = t.clone();
    tx.repeat.set(w, d);
    tx.needsUpdate = true;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), this.lambert(tx));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x0 + w / 2, 0.005, z0 + d / 2);
    this.group.add(m);
  }

  /** 地板、天花板、天花板燈、牆、門框橫樑 */
  protected buildShell(o: {
    floor: THREE.Texture;
    wall?: THREE.Texture;
    lintels?: Array<[number, number]>;
    lightStep?: [number, number];
    skipLight?: (x: number, z: number) => boolean;
  }): void {
    const W = this.W;
    const NZ = this.NZ;
    const midZ = (this.ZMIN + this.ZMAX) / 2;
    const carpet = o.floor.clone();
    carpet.repeat.set(W, NZ);
    carpet.needsUpdate = true;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, NZ), this.lambert(carpet));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(W / 2, 0, midZ);
    this.group.add(floor);

    // 挑高的格子（天花板比 WALL_H 高）
    const tall = (i: number): boolean => this.cells[i] !== 1 && this.ceil[i] > WALL_H + 0.01;
    let anyTall = false;
    for (let i = 0; i < this.CELLS && !anyTall; i++) anyTall = tall(i);
    if (!anyTall) {
      const ceil = tex.ceiling.clone();
      ceil.repeat.set(W / 2, NZ / 2);
      ceil.needsUpdate = true;
      const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(W, NZ), this.lambert(ceil));
      ceiling.rotation.x = Math.PI / 2;
      ceiling.position.set(W / 2, WALL_H, midZ);
      this.group.add(ceiling);
    } else {
      // 天花板一列一列拼：挑高的地方在更高的位置
      const ceil = tex.ceiling.clone();
      ceil.repeat.set(0.5, 0.5);
      ceil.needsUpdate = true;
      const geos: THREE.BufferGeometry[] = [];
      for (let z = this.ZMIN; z < this.ZMAX; z++) {
        let x = 0;
        while (x < W) {
          const isT = tall(this.idx(x, z));
          const h = isT ? this.ceil[this.idx(x, z)] : WALL_H;
          let x1 = x + 1;
          while (x1 < W && tall(this.idx(x1, z)) === isT && (!isT || this.ceil[this.idx(x1, z)] === h)) x1++;
          const g = new THREE.PlaneGeometry(x1 - x, 1);
          g.rotateX(Math.PI / 2);
          g.translate((x + x1) / 2, h, z + 0.5);
          const pos = g.getAttribute('position');
          const uv = g.getAttribute('uv');
          for (let k = 0; k < pos.count; k++) uv.setXY(k, pos.getX(k), pos.getZ(k));
          geos.push(g);
          x = x1;
        }
      }
      this.group.add(new THREE.Mesh(mergeGeometries(geos), this.lambert(ceil)));
    }

    const [sx, sz] = o.lightStep ?? [5, 4];
    const lightGeos: THREE.BufferGeometry[] = [];
    for (let z = this.ZMIN + 4; z < this.ZMAX - 1; z += sz)
      for (let x = 3; x < W - 1; x += sx) {
        if (this.cells[this.idx(x, z)] === 1 || o.skipLight?.(x, z)) continue;
        const g = new THREE.PlaneGeometry(1.2, 0.5);
        g.rotateX(Math.PI / 2);
        g.translate(x + 0.5, (tall(this.idx(x, z)) ? this.ceil[this.idx(x, z)] : WALL_H) - 0.01, z + 0.5);
        lightGeos.push(g);
      }
    if (lightGeos.length) this.group.add(new THREE.Mesh(mergeGeometries(lightGeos), this.ceilingLightMat));

    const wallGeos: THREE.BufferGeometry[] = [];
    for (let z = this.ZMIN; z < this.ZMAX; z++)
      for (let x = 0; x < W; x++) {
        if (this.cells[this.idx(x, z)] !== 1 || this.hollow.has(this.idx(x, z))) continue;
        const exposed = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => {
          const nx = x + dx;
          const nz = z + dz;
          return this.inside(nx, nz) && this.cells[this.idx(nx, nz)] !== 1;
        });
        if (!exposed) continue;
        const g = new THREE.BoxGeometry(1, WALL_H, 1);
        g.translate(x + 0.5, WALL_H / 2, z + 0.5);
        wallGeos.push(g);
      }
    // 門口上方的橫樑：所有門＋額外的開口
    const lintels = [...Object.values(this.doors).flatMap((d) => d.cells), ...(o.lintels ?? [])];
    for (const [x, z] of lintels) {
      const g = new THREE.BoxGeometry(1, 0.6, 1);
      g.translate(x + 0.5, WALL_H - 0.3, z + 0.5);
      wallGeos.push(g);
    }
    // 挑高空間的四周：牆（還有門、開口的上方）往上補到挑高的天花板
    if (anyTall)
      for (let z = this.ZMIN; z < this.ZMAX; z++)
        for (let x = 0; x < W; x++) {
          if (tall(this.idx(x, z))) continue;
          let H = 0;
          for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nx = x + dx;
            const nz = z + dz;
            if (this.inside(nx, nz) && tall(this.idx(nx, nz))) H = Math.max(H, this.ceil[this.idx(nx, nz)]);
          }
          if (H <= WALL_H) continue;
          const g = new THREE.BoxGeometry(1, H - WALL_H, 1);
          g.translate(x + 0.5, WALL_H + (H - WALL_H) / 2, z + 0.5);
          wallGeos.push(g);
        }
    this.wallMat = this.lambert(o.wall ?? tex.wall);
    this.group.add(new THREE.Mesh(mergeGeometries(wallGeos), this.wallMat));
  }
  /** 牆的材質（之後補的牆，例如通風管上下，跟著用同一個，色調才一致） */
  protected wallMat: THREE.Material | null = null;

  // ───────────────────── 樓中樓、樓梯 ─────────────────────
  private readonly decks: Array<{ rect: [number, number, number, number]; mesh: THREE.Mesh; rails: THREE.Object3D | null }> = [];
  protected readonly railMat = new THREE.MeshLambertMaterial({ color: 0xb8921f });
  protected readonly steelMat = new THREE.MeshLambertMaterial({ color: 0x34373d });
  protected readonly upperGlassMat = new THREE.MeshLambertMaterial({ color: 0x9fc6d8, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide });

  /** 挑高：這些格子的天花板改成 h（要在 buildShell 之前呼叫） */
  protected markTall(x0: number, z0: number, x1: number, z1: number, h = TALL_H): void {
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (this.cells[this.idx(x, z)] !== 1) this.ceil[this.idx(x, z)] = h;
  }

  /** 樓中樓的一塊樓板（頂面高 h）；grate＝鐵格柵走道（看得穿），raised＝機房高架地板，或給一張地板材質＋顏色 */
  addDeck(x0: number, z0: number, x1: number, z1: number, h: number, kind: 'grate' | 'raised' | THREE.Texture = 'raised', color = 0xffffff): THREE.Mesh {
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) this.deck[this.idx(x, z)] = h;
    this.hasDecks = true;
    const w = x1 - x0 + 1;
    const d = z1 - z0 + 1;
    const t = (typeof kind === 'string' ? DECK_TEX[kind] : kind).clone();
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(typeof kind === 'string' ? w : w / 2, typeof kind === 'string' ? d : d / 2);
    t.needsUpdate = true;
    const grate = kind === 'grate';
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(w, DECK_T, d),
      new THREE.MeshLambertMaterial({ map: t, color, alphaTest: grate ? 0.5 : 0, side: grate ? THREE.DoubleSide : THREE.FrontSide }),
    );
    mesh.position.set(x0 + w / 2, h - DECK_T / 2, z0 + d / 2);
    // 底下的鋼樑
    const long = w >= d;
    for (const off of [0.15, 0.85]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(long ? w : 0.12, 0.18, long ? 0.12 : d), this.steelMat);
      beam.position.set(long ? 0 : -w / 2 + off * w, -DECK_T / 2 - 0.09, long ? -d / 2 + off * d : 0);
      mesh.add(beam);
    }
    this.group.add(mesh);
    this.decks.push({ rect: [x0, z0, x1, z1], mesh, rails: null });
    return mesh;
  }

  /** 樓梯：從 (x,z) 開始往 dir 方向 n 格，從高度 lo 爬到 hi（實心、一階一階） */
  addStairs(x: number, z: number, dir: RampDir, n: number, lo: number, hi: number, mat?: THREE.Material): void {
    this.hasDecks = true;
    const [ax, az] = RAMP_VEC[dir];
    for (let k = 0; k < n; k++) {
      const i = this.idx(x + ax * k, z + az * k);
      this.cells[i] = 4;
      this.ramps.set(i, { dir, lo: lo + ((hi - lo) * k) / n, hi: lo + ((hi - lo) * (k + 1)) / n });
    }
    const steps = Math.max(1, Math.round((hi - lo) / 0.2));
    const run = n / steps;
    const rise = (hi - lo) / steps;
    const geos: THREE.BufferGeometry[] = [];
    for (let s = 0; s < steps; s++) {
      const top = lo + rise * (s + 1);
      const mid = (s + 0.5) * run;
      const g = new THREE.BoxGeometry(ax !== 0 ? run : 1, top, az !== 0 ? run : 1);
      const px = ax > 0 ? x + mid : ax < 0 ? x + 1 - mid : x + 0.5;
      const pz = az > 0 ? z + mid : az < 0 ? z + 1 - mid : z + 0.5;
      g.translate(px, top / 2, pz);
      geos.push(g);
    }
    this.group.add(new THREE.Mesh(mergeGeometries(geos), mat ?? new THREE.MeshLambertMaterial({ map: DECK_TEX.tread })));
    // 沒有靠牆的那一側：斜斜的扶手（樓上的人不會從側面掉下去）
    const rails: THREE.BufferGeometry[] = [];
    const len = Math.hypot(n, hi - lo);
    const ang = Math.atan2(hi - lo, n);
    for (const side of [1, -1]) {
      const sx = ax === 0 ? side : 0;
      const sz = az === 0 ? side : 0;
      let open = false;
      for (let k = 0; k < n; k++) {
        const ox = x + ax * k + sx;
        const oz = z + az * k + sz;
        if (!this.inside(ox, oz)) continue;
        const j = this.idx(ox, oz);
        if (this.cells[j] === 1 || this.cells[j] === 4 || this.deck[j] > 0) continue;
        this.upperBlock[j] = 1;
        open = true;
      }
      if (!open) continue;
      const ex = ax === 0 ? x + 0.5 + side * 0.47 : 0;
      const ez = az === 0 ? z + 0.5 + side * 0.47 : 0;
      const cxm = ax !== 0 ? (ax > 0 ? x + n / 2 : x + 1 - n / 2) : ex;
      const czm = az !== 0 ? (az > 0 ? z + n / 2 : z + 1 - n / 2) : ez;
      for (const hy of [0.95, 0.5]) {
        const g = new THREE.BoxGeometry(len, 0.05, 0.05);
        g.rotateZ(ang);
        if (az !== 0) g.rotateY(az > 0 ? -Math.PI / 2 : Math.PI / 2);
        else if (ax < 0) g.rotateY(Math.PI);
        g.translate(cxm, (lo + hi) / 2 + hy, czm);
        rails.push(g);
      }
      for (let k = 0; k <= n; k++) {
        const h0 = lo + ((hi - lo) * k) / n;
        const g = new THREE.BoxGeometry(0.05, 1, 0.05);
        const px = ax !== 0 ? (ax > 0 ? x + k : x + 1 - k) : ex;
        const pz = az !== 0 ? (az > 0 ? z + k : z + 1 - k) : ez;
        g.translate(px, h0 + 0.5, pz);
        rails.push(g);
      }
    }
    if (rails.length) this.group.add(new THREE.Mesh(mergeGeometries(rails), this.railMat));
  }

  /** 樓板外緣裝欄杆（open：不裝的外側格子；glass＞0：改成這麼高的玻璃牆） */
  railDeck(x0: number, z0: number, x1: number, z1: number, open: Array<[number, number]> = [], glassH = 0): THREE.Object3D | null {
    const glass = glassH > 0;
    const isOpen = (x: number, z: number): boolean => open.some(([a, b]) => a === x && b === z);
    const bars: THREE.BufferGeometry[] = [];
    const panes: THREE.BufferGeometry[] = [];
    for (let z = z0; z <= z1; z++)
      for (let x = x0; x <= x1; x++) {
        const h = this.deck[this.idx(x, z)];
        if (h <= 0) continue;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const ox = x + dx;
          const oz = z + dz;
          if (!this.inside(ox, oz)) continue;
          const j = this.idx(ox, oz);
          if (this.cells[j] === 1 || this.cells[j] === 4 || this.deck[j] > 0 || isOpen(ox, oz)) continue;
          this.upperBlock[j] = 1;
          const ex = dx === 0 ? x + 0.5 : dx > 0 ? x + 1 : x;
          const ez = dz === 0 ? z + 0.5 : dz > 0 ? z + 1 : z;
          const along = dx === 0;
          if (glass) {
            const top = Math.min(this.ceil[this.idx(x, z)], h + glassH);
            const p = new THREE.PlaneGeometry(1, top - h);
            if (!along) p.rotateY(Math.PI / 2);
            p.translate(ex, (h + top) / 2, ez);
            panes.push(p);
            const f = new THREE.BoxGeometry(along ? 1 : 0.06, 0.08, along ? 0.06 : 1);
            f.translate(ex, h + 0.04, ez);
            bars.push(f);
            const f2 = f.clone();
            f2.translate(0, top - h - 0.08, 0);
            bars.push(f2);
          } else
            for (const hy of [1.0, 0.5]) {
              const g = new THREE.BoxGeometry(along ? 1 : 0.05, 0.05, along ? 0.05 : 1);
              g.translate(ex, h + hy, ez);
              bars.push(g);
            }
          const top = glass ? Math.min(this.ceil[this.idx(x, z)], h + glassH) : h + 1.0;
          for (const k of [0, 1]) {
            const post = new THREE.BoxGeometry(0.06, top - h, 0.06);
            post.translate(along ? x + k : ex, (h + top) / 2, along ? ez : z + k);
            bars.push(post);
          }
        }
      }
    if (!bars.length) return null;
    const g = new THREE.Group();
    g.add(new THREE.Mesh(mergeGeometries(bars), glass ? this.steelMat : this.railMat));
    if (panes.length) g.add(new THREE.Mesh(mergeGeometries(panes), this.upperGlassMat));
    this.group.add(g);
    const dk = this.decks.find((d) => d.rect[0] === x0 && d.rect[1] === z0 && d.rect[2] === x1 && d.rect[3] === z1);
    if (dk) dk.rails = g;
    return g;
  }

  /** 樓上的家具：站在樓板上的人過不去（模型自己放） */
  protected blockUpper(x0: number, z0: number, x1: number, z1: number): void {
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) this.upperBlock[this.idx(x, z)] = 1;
  }

  /** 樓上房間的牆（站在樓板上的人過不去） */
  addUpperWall(x0: number, z0: number, x1: number, z1: number): void {
    let h = 0;
    for (let z = z0; z <= z1; z++)
      for (let x = x0; x <= x1; x++) {
        const i = this.idx(x, z);
        this.upperBlock[i] = 1;
        h = Math.max(h, this.deck[i]);
      }
    const top = this.ceil[this.idx(x0, z0)];
    const w = x1 - x0 + 1;
    const d = z1 - z0 + 1;
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, top - h, d), this.wallMat ?? this.lambert(tex.wall));
    m.position.set(x0 + w / 2, (h + top) / 2, z0 + d / 2);
    this.group.add(m);
  }

  /** 拆掉一塊樓板（倒塌）：回傳那塊樓板和欄杆的模型（已經藏起來；呼叫的人讓碎片掉下去） */
  removeDeck(x0: number, z0: number, x1: number, z1: number): { mesh: THREE.Mesh; rails: THREE.Object3D | null } | null {
    for (let z = z0; z <= z1; z++)
      for (let x = x0; x <= x1; x++) {
        const i = this.idx(x, z);
        this.deck[i] = 0;
      }
    const dk = this.decks.find((d) => d.rect[0] === x0 && d.rect[1] === z0 && d.rect[2] === x1 && d.rect[3] === z1);
    if (!dk) return null;
    dk.mesh.visible = false;
    if (dk.rails) dk.rails.visible = false;
    return dk;
  }

  /** 隔板座位的模型（桌子、低隔板、螢幕、椅子） */
  protected buildCubicles(blocks: Block[], skipScreen?: (s: Seat) => boolean, screenOf?: (s: Seat) => THREE.Material): void {
    const deskGeos: THREE.BufferGeometry[] = [];
    const partGeos: THREE.BufferGeometry[] = [];
    const monGeos: THREE.BufferGeometry[] = [];
    const scrByMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
    const chairGeos: THREE.BufferGeometry[] = [];
    for (const { x0, x1, zN, zS } of blocks) {
      for (let x = x0; x <= x1; x++)
        for (const z of [zN, zS]) {
          const g = new THREE.BoxGeometry(1, 0.75, 1);
          g.translate(x + 0.5, 0.375, z + 0.5);
          deskGeos.push(g);
        }
      const len = x1 - x0 + 1;
      // 低隔板：坐著的同事頭會露出來
      const p = new THREE.BoxGeometry(len, 1.05, 0.06);
      p.translate(x0 + len / 2, 0.525, zS);
      partGeos.push(p);
      const capA = new THREE.BoxGeometry(0.06, 1.05, 2);
      capA.translate(x0, 0.525, zS);
      const capB = capA.clone();
      capB.translate(len, 0, 0);
      partGeos.push(capA, capB);
    }
    const inBlocks = (s: Seat) => blocks.some((b) => s.x > b.x0 && s.x < b.x1 + 1 && (Math.abs(s.z - (b.zN - 0.5)) < 0.01 || Math.abs(s.z - (b.zS + 1.5)) < 0.01));
    for (const s of this.seats) {
      if (!inBlocks(s)) continue;
      const mon = new THREE.BoxGeometry(0.5, 0.36, 0.06);
      mon.translate(s.x, 0.97, s.monitorZ);
      monGeos.push(mon);
      const scr = new THREE.PlaneGeometry(0.44, 0.3);
      if (s.dir === 1) scr.rotateY(Math.PI); // 面向北邊的座位
      scr.translate(s.x, 0.97, s.monitorZ - s.dir * 0.035);
      if (!skipScreen?.(s)) {
        const m = screenOf?.(s) ?? this.screenMat;
        if (!scrByMat.has(m)) scrByMat.set(m, []);
        scrByMat.get(m)!.push(scr);
      }
      const seat = new THREE.BoxGeometry(0.5, 0.45, 0.5);
      seat.translate(s.x, 0.225, s.z);
      const back = new THREE.BoxGeometry(0.5, 0.5, 0.08);
      back.translate(s.x, 0.7, s.z - s.dir * 0.25);
      chairGeos.push(seat, back);
    }
    this.group.add(new THREE.Mesh(mergeGeometries(deskGeos), this.lambert(tex.desk)));
    this.group.add(new THREE.Mesh(mergeGeometries(partGeos), this.lambert(tex.partition)));
    this.group.add(new THREE.Mesh(mergeGeometries(monGeos), this.lambert(tex.plastic)));
    this.group.add(new THREE.Mesh(mergeGeometries(chairGeos), this.lambert(tex.chair)));
    for (const [m, geos] of scrByMat) this.group.add(new THREE.Mesh(mergeGeometries(geos), m));
  }

  /**
   * 通風管後面的藏身處（有人在這裡躲過）：睡袋、紙箱桌＋檯燈＋筆電、泡麵碗、寶特瓶、牆上的正字記號。
   * 房間是格子 x0–x1、z0–z1（含）。回傳筆電的位置（樓層在那裡放日記）。
   */
  protected stash(x0: number, z0: number, x1: number, z1: number, seed: number): [number, number] {
    let st = seed;
    const r = () => ((st = (st * 16807) % 2147483647) - 1) / 2147483646;
    const zc = (z0 + z1 + 1) / 2;
    const len = Math.min(1.8, z1 - z0 + 0.8);
    // 睡袋（靠西牆）、枕頭、外套
    this.prop(0x3d5a3a - (seed % 3) * 0x060606, 0.8, 0.12, len, x0 + 0.55, 0, zc);
    this.prop(0x2e4a2c, 0.82, 0.04, len * 0.3, x0 + 0.55, 0.12, zc + len * 0.3);
    this.prop(0xd8d4c8, 0.5, 0.12, 0.3, x0 + 0.55, 0.12, zc - len / 2 + 0.2);
    // 紙箱桌（東北角）、筆電、檯燈
    const bx = x1 + 0.45;
    const bz = z0 + 0.5;
    this.prop(0xb08a58, 0.6, 0.45, 0.5, bx, 0, bz);
    this.prop(0x202226, 0.34, 0.02, 0.24, bx - 0.05, 0.45, bz + 0.05, 0.2);
    this.prop(0x2a2a2e, 0.06, 0.3, 0.06, bx + 0.2, 0.45, bz - 0.15);
    this.prop(0xe8c060, 0.16, 0.08, 0.12, bx + 0.15, 0.72, bz - 0.1);
    const lamp = new THREE.PointLight(0xffc070, 1.5, 4.5, 1.4);
    lamp.position.set(bx + 0.1, 0.8, bz + 0.1);
    this.group.add(lamp);
    // 吃完的泡麵碗、寶特瓶
    for (let i = 0; i < 6; i++) {
      const x = x0 + 1.2 + r() * Math.max(0.5, x1 - x0 - 1.4);
      const z = z0 + 0.3 + r() * (z1 - z0 + 0.4);
      if (i < 4) this.prop(0xf2e6c8, 0.13, 0.1, 0.13, x, 0, z, r() * 3);
      else this.prop(0x9fd0e0, 0.07, 0.24, 0.07, x, 0, z);
    }
    // 牆上的正字記號（找一面牆）
    const ink = new THREE.MeshLambertMaterial({ map: tex.tally, transparent: true, alphaTest: 0.3 });
    const tx = Math.floor((x0 + x1) / 2) + 0.5;
    const wz = this.cells[this.idx(Math.floor(tx), z1 + 1)] === 1 ? z1 + 0.99 : z0 + 0.01;
    this.wallPlane(ink, 1.6, 1.07, tx, 1.4, wz, wz > z1 ? 'n' : 's');
    const note: [number, number] = [bx - 0.05, bz + 0.45];
    this.stashNotes.push(note);
    return note;
  }
  /** 藏身處筆電的位置（樓層在那裡放日記） */
  readonly stashNotes: Array<[number, number]> = [];

  // ───────────────────────── 桌面擺設（加班到一半的辦公室） ─────────────────────────
  /** 依顏色收集小方塊，最後每種顏色合併成一個網格（不然幾千個小東西會很慢） */
  private propGeos = new Map<number, THREE.BufferGeometry[]>();
  protected prop(color: number, w: number, h: number, d: number, x: number, y: number, z: number, rotY = 0, rotX = 0): void {
    const g = new THREE.BoxGeometry(w, h, d);
    if (rotX) g.rotateX(rotX);
    if (rotY) g.rotateY(rotY);
    g.translate(x, y + h / 2, z);
    if (!this.propGeos.has(color)) this.propGeos.set(color, []);
    this.propGeos.get(color)!.push(g);
  }
  protected flushProps(): void {
    for (const [color, geos] of this.propGeos) {
      const m = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshLambertMaterial({ color, map: tex.grain }));
      this.group.add(m);
      for (const g of geos) g.dispose();
    }
    this.propGeos.clear();
  }

  /**
   * 每個座位隨機擺上個人物品：鍵盤滑鼠、喝一半的咖啡、文件堆、便利貼、公仔、多肉、相框、便當、
   * 椅背上的外套、地上的包包或紙箱。同一個 seed 每次結果都一樣。
   */
  protected dressDesks(seats: Seat[], seed: number, skip?: (s: Seat) => boolean): void {
    let st = seed >>> 0 || 1;
    const r = () => {
      st = (st * 16807) % 2147483647;
      return (st - 1) / 2147483646;
    };
    const pick = <T,>(a: readonly T[]) => a[Math.floor(r() * a.length)];
    const TOP = 0.75;
    const MUGS = [0xf2f2ee, 0xc8392c, 0x2d5aa8, 0x3f8f5a, 0xe0a030, 0x222222];
    const NOTES = [0xf6e05e, 0xf49ac1, 0x8be08b, 0x7fd0f0, 0xffb060];
    const COATS = [0x2f3b52, 0x8a7a60, 0x55585e, 0x6b2f2f, 0xc8b88f, 0x3d4a3a];
    const TOYS = [0xd04040, 0x3a7bd5, 0xf0c030, 0x40a060, 0xe080c0, 0xf0f0f0];
    for (const s of seats) {
      if (skip?.(s)) continue;
      const d = s.dir;
      const edge = s.z + d * 0.5; // 靠椅子那一側的桌緣
      const Z = (f: number) => edge + d * f;
      const side = r() < 0.5 ? -1 : 1; // 咖啡放哪一邊；文件放另一邊
      // 鍵盤、滑鼠（偶爾被推到一旁）
      if (r() < 0.92) {
        const kx = s.x + (r() - 0.5) * 0.08;
        const ry = (r() - 0.5) * 0.15;
        this.prop(0x2c2e35, 0.42, 0.022, 0.14, kx, TOP, Z(0.22), ry);
        this.prop(0x6a6e78, 0.38, 0.006, 0.1, kx, TOP + 0.022, Z(0.22), ry);
        this.prop(0x24262c, 0.055, 0.028, 0.085, s.x - side * 0.3, TOP, Z(0.24));
      }
      // 喝一半的咖啡／手搖飲
      const roll = r();
      if (roll < 0.55) {
        const mx = s.x + side * (0.3 + r() * 0.1);
        const mz = Z(0.15 + r() * 0.3);
        this.prop(pick(MUGS), 0.075, 0.1, 0.075, mx, TOP, mz);
        this.prop(0x3b2414, 0.058, 0.004, 0.058, mx, TOP + 0.1, mz);
        this.prop(pick(MUGS), 0.02, 0.05, 0.03, mx + 0.05, TOP + 0.025, mz); // 把手
      } else if (roll < 0.72) {
        const mx = s.x + side * (0.32 + r() * 0.08);
        const mz = Z(0.2 + r() * 0.25);
        this.prop(0xd9c9a8, 0.08, 0.15, 0.08, mx, TOP, mz);
        this.prop(0x6b4a2a, 0.07, 0.05, 0.07, mx, TOP, mz); // 珍珠
        this.prop(0x161616, 0.012, 0.09, 0.012, mx + 0.01, TOP + 0.15, mz);
      }
      // 文件堆
      if (r() < 0.75) {
        const n = 1 + Math.floor(r() * 2);
        for (let i = 0; i < n; i++) {
          const k = 1 + Math.floor(r() * (r() < 0.25 ? 18 : 6));
          const fx = s.x - side * (0.28 + i * 0.05 + r() * 0.06);
          const fz = Z(0.45 + r() * 0.3);
          const ry = (r() - 0.5) * 0.5;
          let y = TOP;
          for (let j = 0; j < Math.min(k, 4); j++) {
            const hh = (k / Math.min(k, 4)) * 0.008;
            this.prop(r() < 0.3 ? 0xd8c48a : 0xeeeee8, 0.22, hh, 0.3, fx + (r() - 0.5) * 0.02, y, fz + (r() - 0.5) * 0.02, ry + (r() - 0.5) * 0.1);
            y += hh;
          }
        }
      }
      // 螢幕邊的便利貼
      if (r() < 0.55) {
        const n = 1 + Math.floor(r() * 3);
        const fz = s.monitorZ - d * 0.035;
        for (let i = 0; i < n; i++) {
          const sx = r() < 0.5 ? -1 : 1;
          this.prop(pick(NOTES), 0.006, 0.06, 0.06, s.x + sx * 0.253, 0.86 + r() * 0.2, fz + d * 0.01);
        }
        if (r() < 0.5) this.prop(pick(NOTES), 0.06, 0.004, 0.06, s.x + (r() - 0.5) * 0.4, TOP, Z(0.08), r());
      }
      // 小東西：公仔、多肉、相框、便當、桌曆（最多兩樣）
      let extra = 0;
      if (r() < 0.25 && extra++ < 2) {
        const tx = s.x + side * 0.18;
        const tz = Z(0.68);
        this.prop(pick(TOYS), 0.05, 0.065, 0.04, tx, TOP, tz);
        this.prop(0xf1c7a1, 0.05, 0.05, 0.05, tx, TOP + 0.065, tz);
        this.prop(pick([0x2a1a10, 0xe0c040, 0xd04040, 0x222222]), 0.054, 0.016, 0.054, tx, TOP + 0.11, tz);
      }
      if (r() < 0.22 && extra++ < 2) {
        const px = s.x - side * 0.15;
        this.prop(0xc9764a, 0.07, 0.06, 0.07, px, TOP, Z(0.72));
        this.prop(0x5fa84f, 0.06, 0.05, 0.06, px, TOP + 0.06, Z(0.72));
      }
      if (r() < 0.2 && extra++ < 2) {
        const px = s.x + side * 0.38;
        this.prop(0x2a1e14, 0.11, 0.13, 0.015, px, TOP, Z(0.62), side * 0.4, 0);
        this.prop(0xc8b8a0, 0.08, 0.09, 0.004, px - d * 0.0, TOP + 0.02, Z(0.62) - d * 0.009, side * 0.4);
      }
      if (r() < 0.15 && extra++ < 2) this.prop(0xb83a2e, 0.2, 0.05, 0.15, s.x + side * 0.05, TOP, Z(0.42), (r() - 0.5) * 0.4);
      if (r() < 0.15 && extra++ < 2) this.prop(0xf2f2f2, 0.14, 0.1, 0.05, s.x - side * 0.4, TOP, Z(0.15), side * 0.3);
      // 椅背上的外套
      if (r() < 0.35) {
        const c = pick(COATS);
        const bz = s.z - d * 0.3;
        this.prop(c, 0.56, 0.42, 0.05, s.x, 0.5, bz);
        this.prop(c, 0.5, 0.06, 0.14, s.x, 0.94, s.z - d * 0.26);
        this.prop(c, 0.09, 0.42, 0.07, s.x - 0.3, 0.38, bz);
        this.prop(c, 0.09, 0.42, 0.07, s.x + 0.3, 0.38, bz);
      }
      // 地上：包包、紙箱
      const fl = r();
      if (fl < 0.15) this.prop(pick(COATS), 0.3, 0.28, 0.14, s.x + side * 0.42, 0, s.z + d * 0.1, (r() - 0.5) * 0.6);
      else if (fl < 0.22) {
        this.prop(0xb08a55, 0.4, 0.3, 0.32, s.x - side * 0.45, 0, s.z, (r() - 0.5) * 0.3);
        this.prop(0xeeeee8, 0.3, 0.04, 0.24, s.x - side * 0.45, 0.3, s.z, 0.2);
      }
    }
    this.flushProps();
  }

  /** 會發光的貼圖材質（螢幕） */
  protected glowMat(t: THREE.Texture, k = 0.85): THREE.MeshLambertMaterial {
    return new THREE.MeshLambertMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: k });
  }
  private screenSet: THREE.Material[] | null = null;
  /** 螢幕變化：大多在跑程式，有的藍屏、小創、關機 */
  protected screenVariant(x: number, z: number): THREE.Material {
    this.screenSet ??= [this.screenMat, this.glowMat(tex.bsod, 0.9), this.glowMat(tex.chatScreen, 0.8), new THREE.MeshLambertMaterial({ color: 0x0a0b0e })];
    const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
    const h = v - Math.floor(v);
    return h < 0.12 ? this.screenSet[1] : h < 0.22 ? this.screenSet[2] : h < 0.3 ? this.screenSet[3] : this.screenSet[0];
  }

  /** 座位的椅子（＋螢幕）：桌子本身由地圖建好 */
  protected seatFurniture(seats: Seat[], monitors: boolean): void {
    const chairGeos: THREE.BufferGeometry[] = [];
    const monGeos: THREE.BufferGeometry[] = [];
    const scr = new Map<THREE.Material, THREE.BufferGeometry[]>();
    for (const s of seats) {
      const seat = new THREE.BoxGeometry(0.5, 0.45, 0.5);
      seat.translate(s.x, 0.225, s.z);
      const back = new THREE.BoxGeometry(0.5, 0.5, 0.08);
      back.translate(s.x, 0.7, s.z - s.dir * 0.25);
      chairGeos.push(seat, back);
      if (!monitors) continue;
      const mon = new THREE.BoxGeometry(0.5, 0.36, 0.06);
      mon.translate(s.x, 0.97, s.monitorZ);
      const stand = new THREE.BoxGeometry(0.08, 0.06, 0.08);
      stand.translate(s.x, 0.78, s.monitorZ);
      monGeos.push(mon, stand);
      const p = new THREE.PlaneGeometry(0.44, 0.3);
      if (s.dir === 1) p.rotateY(Math.PI);
      p.translate(s.x, 0.97, s.monitorZ - s.dir * 0.035);
      const m = this.screenVariant(s.x, s.z);
      if (!scr.has(m)) scr.set(m, []);
      scr.get(m)!.push(p);
    }
    if (chairGeos.length) this.group.add(new THREE.Mesh(mergeGeometries(chairGeos), this.lambert(tex.chair)));
    if (monGeos.length) this.group.add(new THREE.Mesh(mergeGeometries(monGeos), this.lambert(tex.plastic)));
    for (const [m, g] of scr) this.group.add(new THREE.Mesh(mergeGeometries(g), m));
  }

  /** 會議桌：每個位子前面有筆電、紙杯、會議資料、名牌；桌子中間放投影機和水 */
  protected dressMeeting(seats: Seat[], seed: number, centers: Array<[number, number]> = []): void {
    let st = seed >>> 0 || 1;
    const r = () => {
      st = (st * 16807) % 2147483647;
      return (st - 1) / 2147483646;
    };
    const TOP = 0.75;
    const lap = new Map<THREE.Material, THREE.BufferGeometry[]>();
    for (const s of seats) {
      const d = s.dir;
      const Z = (f: number) => s.z + d * 0.5 + d * f;
      const roll = r();
      if (roll < 0.45) {
        // 打開的筆電：底座＋立起來的螢幕
        this.prop(0x3a3d45, 0.32, 0.018, 0.22, s.x, TOP, Z(0.2));
        this.prop(0x2a2c32, 0.32, 0.22, 0.015, s.x, TOP + 0.018, Z(0.32), 0, -d * 0.25);
        const p = new THREE.PlaneGeometry(0.28, 0.18);
        p.rotateX(-0.25);
        if (d === 1) p.rotateY(Math.PI);
        p.translate(s.x, TOP + 0.13, Z(0.32) - d * 0.025);
        const m = this.screenVariant(s.x + 3, s.z);
        if (!lap.has(m)) lap.set(m, []);
        lap.get(m)!.push(p);
      } else if (roll < 0.8) {
        // 會議資料（有的翻開）
        this.prop(0xeeeee8, 0.21, 0.01, 0.29, s.x + (r() - 0.5) * 0.2, TOP, Z(0.25), (r() - 0.5) * 0.5);
        if (r() < 0.5) this.prop(0xeeeee8, 0.21, 0.004, 0.29, s.x + 0.2, TOP + 0.01, Z(0.27), 0.3);
        if (r() < 0.6) this.prop(0x1f3f8f, 0.012, 0.012, 0.14, s.x + 0.15, TOP + 0.012, Z(0.15), 0.6); // 筆
      }
      if (r() < 0.6) {
        const cx = s.x + (r() < 0.5 ? -1 : 1) * (0.25 + r() * 0.1);
        this.prop(0xf2f0e6, 0.06, 0.09, 0.06, cx, TOP, Z(0.15 + r() * 0.15));
        this.prop(0x4a2c18, 0.05, 0.003, 0.05, cx, TOP + 0.09, Z(0.15));
      }
      if (r() < 0.3) this.prop(0xf2f2f2, 0.14, 0.07, 0.04, s.x - 0.25, TOP, Z(0.45)); // 名牌
    }
    for (const [cx, cz] of centers) {
      this.prop(0x2a2c32, 0.3, 0.1, 0.25, cx, TOP, cz); // 投影機
      this.prop(0x5fd0ff, 0.06, 0.02, 0.01, cx, TOP + 0.04, cz - 0.13);
      for (let i = 0; i < 3; i++) this.prop(0x9fd4f0, 0.06, 0.2, 0.06, cx - 0.5 + i * 0.12 + r() * 0.05, TOP, cz + 0.3 + r() * 0.1); // 礦泉水
    }
    for (const [m, g] of lap) this.group.add(new THREE.Mesh(mergeGeometries(g), m));
    this.flushProps();
  }

  /** 地上散落的文件（檔案室、被翻過的地方） */
  protected scatterPapers(list: Array<[number, number]>, seed: number): void {
    let st = seed >>> 0 || 1;
    const r = () => {
      st = (st * 16807) % 2147483647;
      return (st - 1) / 2147483646;
    };
    for (const [x, z] of list) {
      const n = 2 + Math.floor(r() * 4);
      for (let i = 0; i < n; i++)
        this.prop(r() < 0.25 ? 0xd8c48a : 0xe8e8e0, 0.21, 0.004, 0.29, x + (r() - 0.5) * 0.9, 0.004 + i * 0.002, z + (r() - 0.5) * 0.9, r() * Math.PI);
    }
    this.flushProps();
  }

  /** 天花板吊牌（兩面都看得到） */
  protected hangingSign(t: THREE.Texture, x: number, z: number, rotY = 0, w = 1.6): void {
    // 正反兩面各貼一張（單面的雙面材質從背面看，字會左右相反）
    const mat = new THREE.MeshLambertMaterial({ map: t });
    for (const flip of [0, Math.PI]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), mat);
      m.position.set(x, WALL_H - 0.6, z);
      m.rotation.y = rotY + flip;
      this.group.add(m);
    }
    const wire = new THREE.MeshLambertMaterial({ color: 0x777777 });
    for (const k of [-0.4, 0.4]) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.4, 0.015), wire);
      c.position.set(x + Math.cos(rotY) * k * w, WALL_H - 0.2, z - Math.sin(rotY) * k * w);
      this.group.add(c);
    }
  }

  /** 地上的髒污（透明貼片，合併成一個網格） */
  protected stains(list: Array<[number, number, number]>): void {
    const geos = list.map(([x, z, size]) => {
      const g = new THREE.PlaneGeometry(size, size);
      g.rotateX(-Math.PI / 2);
      g.rotateY(x * 1.7 + z);
      g.translate(x, 0.007, z);
      return g;
    });
    if (geos.length) this.group.add(new THREE.Mesh(mergeGeometries(geos), new THREE.MeshLambertMaterial({ map: tex.stain, transparent: true, depthWrite: false })));
  }

  /** 打卡鐘模型（貼在牆上） */
  protected clockMesh(x: number, z: number, facing: 'n' | 's' | 'e' | 'w'): void {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.75, 0.2),
      new THREE.MeshLambertMaterial({ map: tex.clock, emissive: 0x335533, emissiveMap: tex.clock }),
    );
    m.position.set(x, 1.35, z);
    m.rotation.y = { s: 0, n: Math.PI, e: Math.PI / 2, w: -Math.PI / 2 }[facing];
    this.group.add(m);
    this.wallUsed.add(`${Math.floor(x)},${Math.floor(z)}`);
  }

  /**
   * 恐怖壁畫：在空牆上掛公司的宣傳畫。離起點（沿路徑）越遠越恐怖：dread 從 lo 漸變到 hi（0～4）。
   * 回傳掛了幾張。
   */
  placeMurals(sx: number, sz: number, lo: number, hi: number, seed: number, count = 10): Array<{ x: number; z: number; dread: number; subject: number }> {
    const field = this.distanceField(sx, sz);
    const near = (x: number, z: number) => {
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          if (this.isDoorCell(x + dx, z + dz) || this.wallUsed.has(`${x + dx},${z + dz}`)) return true;
        }
      return false;
    };
    const cand: Array<{ x: number; z: number; f: number; dx: number; dz: number; face: 'n' | 's' | 'e' | 'w' }> = [];
    const wall = (x: number, z: number) => this.inside(x, z) && this.cells[this.idx(x, z)] === 1 && !this.isDoorCell(x, z);
    const open = (x: number, z: number) => this.inside(x, z) && this.cells[this.idx(x, z)] === 0 && !this.isDoorCell(x, z);
    for (let z = 0; z < this.NZ; z++)
      for (let x = 0; x < this.W; x++) {
        if (!open(x, z)) continue;
        const f = field[this.idx(x, z)];
        if (f < 3 || near(x, z)) continue;
        for (const [dx, dz, face] of [[0, -1, 's'], [0, 1, 'n'], [-1, 0, 'e'], [1, 0, 'w']] as const) {
          if (!wall(x + dx, z + dz)) continue;
          // 牆要往兩邊延伸，前面兩側也要是空地（畫不會卡在角落或傢俱旁）
          const ax = dz !== 0 ? 1 : 0;
          const az = dx !== 0 ? 1 : 0;
          if (!wall(x + dx + ax, z + dz + az) || !wall(x + dx - ax, z + dz - az)) continue;
          if (!open(x + ax, z + az) || !open(x - ax, z - az)) continue;
          // 對面要有足夠的距離才看得到整張畫
          if (!open(x - dx, z - dz)) continue;
          cand.push({ x, z, f, dx, dz, face });
          break;
        }
      }
    if (!cand.length) return [];
    cand.sort((a, b) => a.f - b.f);
    const maxF = cand[cand.length - 1].f;
    // 沿路線平均挑：每一段取一張，彼此至少隔 5 公尺
    const out: Array<{ x: number; z: number; dread: number; subject: number }> = [];
    let k = seed;
    const r = () => {
      k = (k * 16807) % 2147483647;
      return (k - 1) / 2147483646;
    };
    const picked: typeof cand = [];
    for (let i = 0; i < count; i++) {
      const fLo = (maxF * i) / count;
      const fHi = (maxF * (i + 1)) / count;
      const seg = cand.filter((c) => c.f >= fLo && c.f <= fHi && picked.every((p) => Math.hypot(p.x - c.x, p.z - c.z) >= 5));
      if (!seg.length) continue;
      picked.push(seg[Math.floor(r() * seg.length)]);
    }
    picked.forEach((c, i) => {
      const t = maxF > 0 ? c.f / maxF : 0;
      const dread = Math.max(0, Math.min(4, Math.round(lo + (hi - lo) * t)));
      const subject = (seed + i) % MURAL_SUBJECTS;
      const m = this.wallPlane(muralMaterial(subject, dread, seed + i), 1.5, 0.94, c.x + 0.5 + c.dx * 0.48, 1.6, c.z + 0.5 + c.dz * 0.48, c.face);
      m.name = `mural_${dread}`;
      out.push({ x: c.x + 0.5, z: c.z + 0.5, dread, subject });
    });
    return out;
  }

  /** 出口燈 */
  /** 過關用的電梯門：貼在牆面上（x、z 是牆面上的門中心），朝 facing */
  // ───────────────────── 電梯車廂 ─────────────────────
  /**
   * 要在 buildShell 之前呼叫：檢查這面牆後面挖不挖得出一台車廂（3×2 格都是牆或地圖外、
   * 四周除了門那一面也都是牆），可以的話把那幾格標成 hollow（不畫牆方塊）
   */
  protected planCar(spot: CarSpot): boolean {
    const f = new CarFrame(spot);
    const foot = carCells(spot);
    const inFoot = (x: number, z: number) => foot.some(([a, b]) => a === x && b === z);
    const solid = (x: number, z: number) => !this.inside(x, z) || (this.cells[this.idx(x, z)] === 1 && !this.isDoorCell(x, z) && !this.hollow.has(this.idx(x, z)));
    for (const [x, z] of foot) if (!solid(x, z)) return false;
    for (const [x, z] of foot)
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const nz = z + dz;
        if (inFoot(nx, nz)) continue;
        if (f.toLocal(nx + 0.5, nz + 0.5).lz > 0) continue; // 門那一面（房間）
        if (this.inside(nx, nz) && this.cells[this.idx(nx, nz)] !== 1) return false;
      }
    const d = f.toWorld(0, 0.5);
    const dx = Math.floor(d.x);
    const dz = Math.floor(d.z);
    if (!this.inside(dx, dz) || this.cells[this.idx(dx, dz)] === 1) return false;
    for (const [x, z] of foot) if (this.inside(x, z)) this.hollow.add(this.idx(x, z));
    return true;
  }

  /** buildShell 之後：把規劃好的車廂蓋出來 */
  protected addCar(spot: CarSpot): ElevatorCar {
    const car = new ElevatorCar(spot, this.wallMat ?? this.lambert(tex.wall));
    this.group.add(car.group);
    this.cars.push(car);
    for (const lx of [-1, 0, 1]) {
      const w = car.frame.toWorld(lx, 0.5);
      this.wallUsed.add(`${Math.floor(w.x)},${Math.floor(w.z)}`);
    }
    return car;
  }

  /**
   * 從某一格往四個方向找最近的牆，回傳牆面上的門位置（門朝向那一格）。
   * order：方向的優先順序（'n'＝往北找）；maxR：最遠幾格
   */
  protected wallSpots(cx: number, cz: number, maxR: number, order: Array<'n' | 's' | 'w' | 'e'> = ['n', 's', 'w', 'e']): CarSpot[] {
    const D = { n: [0, -1, 's'], s: [0, 1, 'n'], w: [-1, 0, 'e'], e: [1, 0, 'w'] } as const;
    const out: CarSpot[] = [];
    const blocked = new Set<string>();
    for (let r = 1; r <= maxR; r++)
      for (const k of order) {
        if (blocked.has(k)) continue;
        const [dx, dz, f] = D[k];
        const x = cx + dx * r;
        const z = cz + dz * r;
        if (!this.inside(x, z) || this.cells[this.idx(x, z)] !== 1 || this.isDoorCell(x, z)) {
          // 中間有傢俱擋著就不往那邊找
          if (this.inside(x, z) && this.cells[this.idx(x, z)] !== 0) blocked.add(k);
          continue;
        }
        blocked.add(k);
        const wx = dx === 0 ? cx + 0.5 : dx < 0 ? cx - r + 1 : cx + r;
        const wz = dz === 0 ? cz + 0.5 : dz < 0 ? cz - r + 1 : cz + r;
        out.push({ x: wx, z: wz, facing: f });
      }
    return out;
  }

  protected elevatorDoor(x: number, z: number, facing: 'n' | 's' | 'e' | 'w', w = 1.8): void {
    const along = facing === 'n' || facing === 's';
    const off = (d: number): [number, number] => (along ? [x + d, z] : [x, z + d]);
    const nx = facing === 'e' ? 0.01 : facing === 'w' ? -0.01 : 0;
    const nz = facing === 's' ? 0.01 : facing === 'n' ? -0.01 : 0;
    const frame = new THREE.MeshLambertMaterial({ color: 0x7a8088 });
    const fw = along ? w + 0.24 : 0.04;
    const fd = along ? 0.04 : w + 0.24;
    this.box(frame, fw, 0.14, fd, x + nx, z + nz, 2.36);
    for (const s of [-1, 1]) {
      const [px, pz] = off(s * (w / 2 + 0.06));
      this.box(frame, along ? 0.12 : 0.04, 2.36, along ? 0.04 : 0.12, px + nx, pz + nz);
    }
    this.wallPlane(tex.elevator, w, 2.3, x + nx * 1.5, 1.15, z + nz * 1.5, facing);
    this.wallPlane(this.glowMat(EXIT_PANEL, 0.9), 0.62, 0.26, x + nx * 1.5, 2.66, z + nz * 1.5, facing);
    const [bx, bz] = off(w / 2 + 0.4);
    this.wallPlane(this.glowMat(tex.callButton, 0.6), 0.2, 0.36, bx + nx * 1.5, 1.25, bz + nz * 1.5, facing);
    // 門前的地墊
    const mat = new THREE.Mesh(new THREE.PlaneGeometry(along ? w : 0.8, along ? 0.8 : w), new THREE.MeshLambertMaterial({ color: 0x2a2c34 }));
    mat.rotation.x = -Math.PI / 2;
    mat.position.set(x + nx * 40, 0.006, z + nz * 40);
    this.group.add(mat);
    for (let k = Math.floor((along ? x : z) - w / 2 - 0.6); k <= Math.floor((along ? x : z) + w / 2 + 0.6); k++)
      this.wallUsed.add(along ? `${k},${Math.floor(z + nz * 50)}` : `${Math.floor(x + nx * 50)},${k}`);
  }

  protected exitSign(x: number, y: number, z: number, facing: 'n' | 's' | 'e' | 'w'): void {
    this.wallPlane(this.exitSignMat, 0.8, 0.3, x, y, z, facing);
  }

  /** 可上鎖的門（鎖著時顯示門板） */
  protected buildDoors(): void {
    for (const d of Object.values(this.doors)) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(d.alongX ? 2 : 0.12, 2.4, d.alongX ? 0.12 : 2), this.lambert(tex.door));
      m.position.set(d.x, 1.2, d.z);
      m.visible = this.lockedDoors.has(d.id);
      this.doorMeshes.set(d.id, m);
      this.group.add(m);
    }
  }

  dispose(): void {
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
  }
}
