// 地圖共用層：格子、碰撞、尋路、視線、子彈步進、門，以及建模小工具。
// 每一層樓繼承 Level，在建構時填格子、擺傢俱（例如 levels/level12.ts）。
// 座標：一格＝1 公尺。x 往東，z 往南（北＝-z）。格子 (x,z) 佔 [x,x+1]×[z,z+1]。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { tex } from './textures';
import { muralMaterial, MURAL_SUBJECTS } from './murals';

export const WALL_H = 3;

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
  readonly cells: Uint8Array; // 0 地板 1 牆 2 傢俱
  readonly doors: Record<string, DoorDef>;
  readonly lockedDoors = new Set<string>();
  readonly seats: Seat[] = [];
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
    this.doors = spec.doors;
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
  collides(x: number, z: number, r: number): boolean {
    const x0 = Math.floor(x - r);
    const x1 = Math.floor(x + r);
    const z0 = Math.floor(z - r);
    const z1 = Math.floor(z + r);
    for (let cz = z0; cz <= z1; cz++)
      for (let cx = x0; cx <= x1; cx++) {
        if (!this.isBlockedCell(cx, cz)) continue;
        const nx = Math.max(cx, Math.min(x, cx + 1));
        const nz = Math.max(cz, Math.min(z, cz + 1));
        if ((nx - x) ** 2 + (nz - z) ** 2 < r * r) return true;
      }
    return false;
  }

  /** 逐軸移動並滑牆 */
  move(pos: { x: number; z: number }, dx: number, dz: number, r: number): void {
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / 0.2));
    const sx = dx / steps;
    const sz = dz / steps;
    for (let i = 0; i < steps; i++) {
      if (!this.collides(pos.x + sx, pos.z, r)) pos.x += sx;
      if (!this.collides(pos.x, pos.z + sz, r)) pos.z += sz;
    }
  }

  /** 從目標格做 BFS 的距離場，敵人往距離較小的格子走 */
  distanceField(tx: number, tz: number, out?: Int16Array): Int16Array {
    const d = out ?? new Int16Array(this.CELLS);
    d.fill(-1);
    const sx = Math.floor(tx);
    const sz = Math.floor(tz);
    if (this.isBlockedCell(sx, sz)) return d;
    const q = new Int32Array(this.CELLS);
    let head = 0;
    let tail = 0;
    d[this.idx(sx, sz)] = 0;
    q[tail++] = this.idx(sx, sz);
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

  /** 視線檢查（格子步進；只有牆擋視線） */
  lineOfSight(ax: number, az: number, bx: number, bz: number): boolean {
    const dist = Math.hypot(bx - ax, bz - az);
    const steps = Math.ceil(dist / 0.25);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const x = Math.floor(ax + (bx - ax) * t);
      const z = Math.floor(az + (bz - az) * t);
      if (!this.inside(x, z)) return false;
      if (this.cells[this.idx(x, z)] === 1) return false;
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
      if (y <= 0 || y >= WALL_H) return t;
      const cx = Math.floor(x);
      const cz = Math.floor(z);
      if (!this.inside(cx, cz)) return t;
      const c = this.cells[this.idx(cx, cz)];
      if (c === 1) return t;
      if (c === 2 && y < 0.8) return t;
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
    this.wallUsed.add(`${Math.floor(x)},${Math.floor(z)}`);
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

    const ceil = tex.ceiling.clone();
    ceil.repeat.set(W / 2, NZ / 2);
    ceil.needsUpdate = true;
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(W, NZ), this.lambert(ceil));
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(W / 2, WALL_H, midZ);
    this.group.add(ceiling);

    const [sx, sz] = o.lightStep ?? [5, 4];
    const lightGeos: THREE.BufferGeometry[] = [];
    for (let z = this.ZMIN + 4; z < this.ZMAX - 1; z += sz)
      for (let x = 3; x < W - 1; x += sx) {
        if (this.cells[this.idx(x, z)] === 1 || o.skipLight?.(x, z)) continue;
        const g = new THREE.PlaneGeometry(1.2, 0.5);
        g.rotateX(Math.PI / 2);
        g.translate(x + 0.5, WALL_H - 0.01, z + 0.5);
        lightGeos.push(g);
      }
    if (lightGeos.length) this.group.add(new THREE.Mesh(mergeGeometries(lightGeos), this.ceilingLightMat));

    const wallGeos: THREE.BufferGeometry[] = [];
    for (let z = this.ZMIN; z < this.ZMAX; z++)
      for (let x = 0; x < W; x++) {
        if (this.cells[this.idx(x, z)] !== 1) continue;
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
    this.group.add(new THREE.Mesh(mergeGeometries(wallGeos), this.lambert(o.wall ?? tex.wall)));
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
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), new THREE.MeshLambertMaterial({ map: t, side: THREE.DoubleSide }));
    m.position.set(x, WALL_H - 0.6, z);
    m.rotation.y = rotY;
    this.group.add(m);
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
