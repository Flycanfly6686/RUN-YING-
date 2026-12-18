// 地圖共用層：格子、碰撞、尋路、視線、子彈步進、門，以及建模小工具。
// 每一層樓繼承 Level，在建構時填格子、擺傢俱（例如 levels/level12.ts）。
// 座標：一格＝1 公尺。x 往東，z 往南（北＝-z）。格子 (x,z) 佔 [x,x+1]×[z,z+1]。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { tex } from './textures';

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
  protected wallPlane(t: THREE.Texture | THREE.Material, w: number, h: number, x: number, y: number, z: number, facing: 'n' | 's' | 'e' | 'w'): THREE.Mesh {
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
  protected buildCubicles(blocks: Block[], skipScreen?: (s: Seat) => boolean): void {
    const deskGeos: THREE.BufferGeometry[] = [];
    const partGeos: THREE.BufferGeometry[] = [];
    const monGeos: THREE.BufferGeometry[] = [];
    const scrGeos: THREE.BufferGeometry[] = [];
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
      if (!skipScreen?.(s)) scrGeos.push(scr);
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
    if (scrGeos.length) this.group.add(new THREE.Mesh(mergeGeometries(scrGeos), this.screenMat));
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
