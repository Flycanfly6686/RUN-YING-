// 12F 地圖（關卡文件 §2）。目前做到 A 電梯廳、B/C 開放辦公區‧西、D 茶水間、E 影印室、G 開放辦公區‧東、F 小會議室。
// 座標：一格＝1 公尺。x 往東，z 往南（北＝-z）。格子 (x,z) 佔 [x,x+1]×[z,z+1]。
// 茶水間以北的區域（影印室、之後的 G/H/F/I）用負的 z，現有座標不必改動。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { tex } from './textures';

export const W = 40;
export const H = 24;
/** 最北邊的格子列 */
export const Z_MIN = -16;
export const NZ = H - Z_MIN;
export const CELLS = W * NZ;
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

/** 桌子群：x 範圍 × 兩排桌子 */
const CLUSTER_X: Array<[number, number]> = [
  [3, 6],
  [9, 12],
  [15, 18],
  [21, 24],
];
const DESK_ROWS: Array<[number, number]> = [
  [3, 4],
  [8, 9],
];
/** G 開放辦公區‧東：隔板座位 ×6（3 欄 × 2 排） */
const CLUSTER_X_G: Array<[number, number]> = [
  [4, 7],
  [12, 15],
  [20, 23],
];
const DESK_ROWS_G: Array<[number, number]> = [
  [-12, -11],
  [-5, -4],
];
/** 每一組隔板座位：x0–x1，北排桌子 zN、南排桌子 zS */
const BLOCKS: Array<{ x0: number; x1: number; zN: number; zS: number }> = [
  ...CLUSTER_X.flatMap(([x0, x1]) => DESK_ROWS.map(([zN, zS]) => ({ x0, x1, zN, zS }))),
  ...CLUSTER_X_G.flatMap(([x0, x1]) => DESK_ROWS_G.map(([zN, zS]) => ({ x0, x1, zN, zS }))),
];
/** G 區的柱子（掩體） */
export const PILLARS: Array<[number, number]> = [
  [10, -8],
  [18, -8],
];

export const REGION = {
  /** C 開放辦公區（含 B 小穎的座位） */
  officeWest: (x: number, z: number) => x > 1 && x < 28 && z > 1 && z < 15,
  pantry: (x: number, z: number) => x > 29 && x < 39 && z > 0 && z < 15,
  copier: (x: number, z: number) => x > 29 && x < 39 && z < 0 && z > -10,
  /** G 開放辦公區‧東 */
  officeEast: (x: number, z: number) => x > 1 && x < 28 && z < 0 && z > -16,
  /** F 小會議室 */
  meeting: (x: number, z: number) => x > 29 && x < 39 && z < -10,
  hall: (_x: number, z: number) => z > 16,
};

export const DOORS: Record<string, DoorDef> = {
  // C ↔ D 茶水間
  pantry: { id: 'pantry', cells: [[28, 10], [28, 11]], x: 28.5, z: 11, alongX: false },
  // E 影印室 → G 開放辦公區‧東（撿起訂書機後解鎖）
  toG: { id: 'toG', cells: [[28, -5], [28, -4]], x: 28.5, z: -4, alongX: false },
  // G → F 小會議室（「全員起立」10 秒後打開，放增援出來）
  toF: { id: 'toF', cells: [[28, -13], [28, -12]], x: 28.5, z: -12, alongX: false },
  // G → H 陳組長辦公室（頭目戰，下一個版本）
  toH: { id: 'toH', cells: [[13, -16], [14, -16]], x: 14, z: -15.5, alongX: true },
};

export class Level {
  readonly cells = new Uint8Array(CELLS); // 0 地板 1 牆 2 傢俱
  readonly lockedDoors = new Set<string>();
  readonly seats: Seat[] = [];
  readonly group = new THREE.Group();
  private doorMeshes = new Map<string, THREE.Mesh>();
  /** 小穎座位的螢幕（演出用） */
  playerScreen!: THREE.Mesh;
  screenMat!: THREE.MeshLambertMaterial;
  ceilingLightMat!: THREE.MeshLambertMaterial;
  exitSignMat!: THREE.MeshLambertMaterial;
  copierMat!: THREE.MeshLambertMaterial;
  projectionMat!: THREE.MeshLambertMaterial;

  constructor() {
    this.buildGrid();
    this.buildMeshes();
  }

  idx(x: number, z: number): number {
    return (z - Z_MIN) * W + x;
  }

  private buildGrid(): void {
    const isDoor = (x: number, z: number) =>
      Object.values(DOORS).some((d) => d.cells.some(([dx, dz]) => dx === x && dz === z));
    for (let z = Z_MIN; z < H; z++)
      for (let x = 0; x < W; x++) {
        let wall: boolean;
        if (z < 0) {
          // 北側：G（x 1–27）｜E 影印室（x 29–38，z -9～-1）／F 小會議室（x 29–38，z -15～-11）
          wall = z === Z_MIN || x === 0 || x === 28 || x >= W - 1 || (x > 28 && z === -10);
        } else {
          wall = z === 0 || z === H - 1 || x === 0 || x === W - 1 || z === 15 || (x === 28 && z < 15);
        }
        // C ↔ A 開口、D ↔ E 開口
        if (z === 15 && (x === 6 || x === 7)) wall = false;
        if (z === 0 && (x === 33 || x === 34)) wall = false;
        if (isDoor(x, z)) wall = false;
        this.cells[this.idx(x, z)] = wall ? 1 : 0;
      }
    // 桌子與座位
    for (const { x0, x1, zN, zS } of BLOCKS)
      for (let x = x0; x <= x1; x++) {
        this.cells[this.idx(x, zN)] = 2;
        this.cells[this.idx(x, zS)] = 2;
        this.seats.push({ x: x + 0.5, z: zN - 0.5, dir: 1, monitorZ: zN + 0.55 });
        this.seats.push({ x: x + 0.5, z: zS + 1.5, dir: -1, monitorZ: zS + 0.45 });
      }
    // G：柱子、靠北牆的影印機
    for (const [x, z] of PILLARS) this.cells[this.idx(x, z)] = 1;
    this.cells[this.idx(24, -15)] = 2;
    this.cells[this.idx(25, -15)] = 2;
    // F 小會議室：會議桌
    for (let x = 32; x <= 35; x++) for (const z of [-13, -12]) this.cells[this.idx(x, z)] = 2;
    // 茶水間
    for (let z = 7; z <= 12; z++) this.cells[this.idx(38, z)] = 2; // 流理台
    for (const [x, z] of [[33, 6], [34, 6], [33, 7], [34, 7]]) this.cells[this.idx(x, z)] = 2; // 桌子
    this.cells[this.idx(29, 1)] = 2; // 冰箱
    this.cells[this.idx(31, 1)] = 2; // 飲水機
    this.cells[this.idx(38, 3)] = 2; // 員工福利販賣機
    // 影印室
    this.cells[this.idx(35, -6)] = 2; // 影印機
    this.cells[this.idx(36, -6)] = 2;
    this.cells[this.idx(34, -6)] = 2; // 抽屜櫃
    for (const x of [36, 37, 38]) this.cells[this.idx(x, -9)] = 2; // 紙箱
  }

  isBlockedCell(x: number, z: number): boolean {
    if (x < 0 || z < Z_MIN || x >= W || z >= H) return true;
    if (this.cells[this.idx(x, z)] !== 0) return true;
    for (const id of this.lockedDoors) {
      if (DOORS[id].cells.some(([dx, dz]) => dx === x && dz === z)) return true;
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
    const d = out ?? new Int16Array(CELLS);
    d.fill(-1);
    const sx = Math.floor(tx);
    const sz = Math.floor(tz);
    if (this.isBlockedCell(sx, sz)) return d;
    const q = new Int32Array(CELLS);
    let head = 0;
    let tail = 0;
    d[this.idx(sx, sz)] = 0;
    q[tail++] = this.idx(sx, sz);
    while (head < tail) {
      const i = q[head++];
      const x = i % W;
      const z = ((i / W) | 0) + Z_MIN;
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

  /** 視線檢查（格子步進） */
  lineOfSight(ax: number, az: number, bx: number, bz: number): boolean {
    const dist = Math.hypot(bx - ax, bz - az);
    const steps = Math.ceil(dist / 0.25);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const x = Math.floor(ax + (bx - ax) * t);
      const z = Math.floor(az + (bz - az) * t);
      if (x < 0 || z < Z_MIN || x >= W || z >= H) return false;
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
      if (cx < 0 || cz < Z_MIN || cx >= W || cz >= H) return t;
      const c = this.cells[this.idx(cx, cz)];
      if (c === 1) return t;
      if (c === 2 && y < 0.8) return t;
      for (const id of this.lockedDoors)
        if (DOORS[id].cells.some(([ex, ez]) => ex === cx && ez === cz)) return t;
    }
    return max;
  }

  setDoorLocked(id: string, locked: boolean): void {
    if (locked) this.lockedDoors.add(id);
    else this.lockedDoors.delete(id);
    const m = this.doorMeshes.get(id);
    if (m) m.visible = locked;
  }

  // ───────────────────────── 建模 ─────────────────────────
  private buildMeshes(): void {
    const lambert = (map: THREE.Texture, extra: THREE.MeshLambertMaterialParameters = {}) =>
      new THREE.MeshLambertMaterial({ map, ...extra });

    // 地板
    const midZ = (Z_MIN + H) / 2;
    const carpet = tex.carpet.clone();
    carpet.repeat.set(W, NZ);
    carpet.needsUpdate = true;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, NZ), lambert(carpet));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(W / 2, 0, midZ);
    this.group.add(floor);

    // 影印室：灰色塑膠地板
    const lino = tex.lino.clone();
    lino.repeat.set(10, 10);
    lino.needsUpdate = true;
    const copierFloor = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), lambert(lino));
    copierFloor.rotation.x = -Math.PI / 2;
    copierFloor.position.set(34, 0.005, -5);
    this.group.add(copierFloor);

    const tile = tex.pantryFloor.clone();
    tile.repeat.set(10, 14);
    tile.needsUpdate = true;
    const pantry = new THREE.Mesh(new THREE.PlaneGeometry(10, 14), lambert(tile));
    pantry.rotation.x = -Math.PI / 2;
    pantry.position.set(34, 0.005, 8);
    this.group.add(pantry);

    // 天花板
    const ceil = tex.ceiling.clone();
    ceil.repeat.set(W / 2, NZ / 2);
    ceil.needsUpdate = true;
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(W, NZ), lambert(ceil));
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(W / 2, WALL_H, midZ);
    this.group.add(ceiling);

    // 天花板燈（序章亮、停電後熄）
    this.ceilingLightMat = new THREE.MeshLambertMaterial({ map: tex.ceilingLight, emissive: 0xffffff, emissiveMap: tex.ceilingLight });
    const lightGeos: THREE.BufferGeometry[] = [];
    for (let z = Z_MIN + 4; z < H - 1; z += 4)
      for (let x = 3; x < W - 1; x += 5) {
        if (z === 14 || (x === 28 && z < 15)) continue;
        if (this.cells[this.idx(x, z)] === 1) continue;
        const g = new THREE.PlaneGeometry(1.2, 0.5);
        g.rotateX(Math.PI / 2);
        g.translate(x + 0.5, WALL_H - 0.01, z + 0.5);
        lightGeos.push(g);
      }
    this.group.add(new THREE.Mesh(mergeGeometries(lightGeos), this.ceilingLightMat));

    // 牆
    const wallGeos: THREE.BufferGeometry[] = [];
    for (let z = Z_MIN; z < H; z++)
      for (let x = 0; x < W; x++) {
        if (this.cells[this.idx(x, z)] !== 1) continue;
        const exposed = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => {
          const nx = x + dx;
          const nz = z + dz;
          return nx >= 0 && nz >= Z_MIN && nx < W && nz < H && this.cells[this.idx(nx, nz)] !== 1;
        });
        if (!exposed) continue;
        const g = new THREE.BoxGeometry(1, WALL_H, 1);
        g.translate(x + 0.5, WALL_H / 2, z + 0.5);
        wallGeos.push(g);
      }
    // 門口上方的橫樑
    for (const [x, z] of [[6, 15], [7, 15], [28, 10], [28, 11], [33, 0], [34, 0], [28, -5], [28, -4], [28, -13], [28, -12], [13, -16], [14, -16]]) {
      const g = new THREE.BoxGeometry(1, 0.6, 1);
      g.translate(x + 0.5, WALL_H - 0.3, z + 0.5);
      wallGeos.push(g);
    }
    this.group.add(new THREE.Mesh(mergeGeometries(wallGeos), lambert(tex.wall)));

    // 桌子、隔板、椅子、螢幕
    const deskGeos: THREE.BufferGeometry[] = [];
    const partGeos: THREE.BufferGeometry[] = [];
    const monGeos: THREE.BufferGeometry[] = [];
    const scrGeos: THREE.BufferGeometry[] = [];
    const chairGeos: THREE.BufferGeometry[] = [];
    for (const { x0, x1, zN, zS } of BLOCKS) {
      {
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
    }
    for (const s of this.seats) {
      const mon = new THREE.BoxGeometry(0.5, 0.36, 0.06);
      mon.translate(s.x, 0.97, s.monitorZ);
      monGeos.push(mon);
      const isPlayer = s.x === 10.5 && s.z === 10.5;
      const scr = new THREE.PlaneGeometry(0.44, 0.3);
      if (s.dir === 1) scr.rotateY(Math.PI); // 面向北邊的座位
      scr.translate(s.x, 0.97, s.monitorZ - s.dir * 0.035);
      if (!isPlayer) scrGeos.push(scr);
      const seat = new THREE.BoxGeometry(0.5, 0.45, 0.5);
      seat.translate(s.x, 0.225, s.z);
      const back = new THREE.BoxGeometry(0.5, 0.5, 0.08);
      back.translate(s.x, 0.7, s.z - s.dir * 0.25);
      chairGeos.push(seat, back);
    }
    this.group.add(new THREE.Mesh(mergeGeometries(deskGeos), lambert(tex.desk)));
    this.group.add(new THREE.Mesh(mergeGeometries(partGeos), lambert(tex.partition)));
    this.group.add(new THREE.Mesh(mergeGeometries(monGeos), lambert(tex.plastic)));
    this.group.add(new THREE.Mesh(mergeGeometries(chairGeos), lambert(tex.chair)));
    this.screenMat = new THREE.MeshLambertMaterial({ map: tex.screen, emissive: 0xffffff, emissiveMap: tex.screen, emissiveIntensity: 0.9 });
    this.group.add(new THREE.Mesh(mergeGeometries(scrGeos), this.screenMat));

    // 小穎的螢幕（單獨一塊，演出時換畫面）
    const pScr = new THREE.PlaneGeometry(0.44, 0.3);
    this.playerScreen = new THREE.Mesh(
      pScr,
      new THREE.MeshLambertMaterial({ map: tex.screen, emissive: 0xffffff, emissiveMap: tex.screen, emissiveIntensity: 0.9 }),
    );
    this.playerScreen.position.set(10.5, 0.97, 9 + 0.45 + 0.035);
    this.group.add(this.playerScreen);

    // 茶水間傢俱
    const counter = new THREE.Mesh(new THREE.BoxGeometry(1, 0.9, 6), lambert(tex.counter));
    counter.position.set(38.5, 0.45, 10);
    this.group.add(counter);
    const table = new THREE.Mesh(new THREE.BoxGeometry(2, 0.75, 2), lambert(tex.desk));
    table.position.set(34, 0.375, 7);
    this.group.add(table);
    const fridge = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.9, 0.9), lambert(tex.fridge));
    fridge.position.set(29.5, 0.95, 1.5);
    this.group.add(fridge);
    const water = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.2, 0.5), lambert(tex.counter));
    water.position.set(31.5, 0.6, 1.4);
    this.group.add(water);
    const vending = new THREE.Mesh(
      new THREE.BoxGeometry(0.8, 1.9, 0.9),
      new THREE.MeshLambertMaterial({ map: tex.vending, emissive: 0xffffff, emissiveMap: tex.vendingGlow, emissiveIntensity: 0.6 }),
    );
    vending.position.set(38.55, 0.95, 3.5);
    vending.rotation.y = -Math.PI / 2; // 正面朝西
    this.group.add(vending);

    // 打卡鐘（茶水間北牆）
    const clock = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.75, 0.2),
      new THREE.MeshLambertMaterial({ map: tex.clock, emissive: 0x335533, emissiveMap: tex.clock }),
    );
    clock.position.set(36.5, 1.35, 1.1);
    this.group.add(clock);

    // 電梯門（A 南牆）
    for (const ex of [9, 13]) {
      const e = new THREE.Mesh(new THREE.PlaneGeometry(2, 2.4), lambert(tex.elevator));
      e.rotation.y = Math.PI;
      e.position.set(ex, 1.2, H - 1 - 0.01);
      this.group.add(e);
    }

    // 公告欄（逃生平面圖）
    const board = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.2), lambert(tex.board));
    board.position.set(20, 1.5, 16.01);
    this.group.add(board);

    // 緊急出口燈
    this.exitSignMat = new THREE.MeshLambertMaterial({ map: tex.exitSign, emissive: 0xffffff, emissiveMap: tex.exitSign });
    const sign1 = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.3), this.exitSignMat);
    sign1.position.set(7, 2.6, 16.01);
    this.group.add(sign1);
    const sign2 = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.3), this.exitSignMat);
    sign2.rotation.y = -Math.PI / 2;
    sign2.position.set(27.99, 2.65, 11);
    this.group.add(sign2);

    // 影印室：影印機、抽屜櫃、紙箱
    this.copierMat = new THREE.MeshLambertMaterial({ map: tex.copier, emissive: 0xffffff, emissiveMap: tex.copierGlow });
    const copier = new THREE.Mesh(new THREE.BoxGeometry(2, 1.2, 0.95), this.copierMat);
    copier.position.set(36, 0.6, -5.5);
    this.group.add(copier);
    const cabinet = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.95, 0.95), lambert(tex.cabinet));
    cabinet.position.set(34.5, 0.475, -5.5);
    this.group.add(cabinet);
    const boxGeos: THREE.BufferGeometry[] = [];
    for (const [x, h] of [[36.5, 0.9], [37.5, 1.4], [38.5, 0.6]] as const) {
      const g = new THREE.BoxGeometry(0.9, h, 0.9);
      g.translate(x, h / 2, -8.5);
      boxGeos.push(g);
    }
    this.group.add(new THREE.Mesh(mergeGeometries(boxGeos), lambert(tex.box)));
    // 往 G 區的門上方：出口燈
    const sign3 = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.3), this.exitSignMat);
    sign3.rotation.y = Math.PI / 2;
    sign3.position.set(29.01, 2.65, -4);
    this.group.add(sign3);

    // ── G 開放辦公區‧東 ──
    // 靠北牆的影印機（掩體）
    const gCopier = new THREE.Mesh(new THREE.BoxGeometry(2, 1.2, 0.95), lambert(tex.copier));
    gCopier.position.set(25, 0.6, -14.5);
    this.group.add(gCopier);
    // 打卡鐘 #2（陳組長辦公室門口，北牆）
    const clock2 = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.75, 0.2),
      new THREE.MeshLambertMaterial({ map: tex.clock, emissive: 0x335533, emissiveMap: tex.clock }),
    );
    clock2.position.set(11.5, 1.35, -14.9);
    this.group.add(clock2);
    // 陳組長辦公室門上的出口燈
    const sign4 = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.3), this.exitSignMat);
    sign4.position.set(14, 2.65, -14.99);
    this.group.add(sign4);

    // ── F 小會議室 ──
    const meetTable = new THREE.Mesh(new THREE.BoxGeometry(4, 0.75, 2), lambert(tex.desk));
    meetTable.position.set(34, 0.375, -12);
    this.group.add(meetTable);
    const wb = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.2), lambert(tex.whiteboard));
    wb.position.set(32, 1.5, -14.99);
    this.group.add(wb);
    // 投影：投在東牆上，自己發光
    this.projectionMat = new THREE.MeshLambertMaterial({ map: tex.projection, emissive: 0xffffff, emissiveMap: tex.projection, emissiveIntensity: 0.85 });
    const proj = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.5), this.projectionMat);
    proj.rotation.y = -Math.PI / 2;
    proj.position.set(38.99, 1.6, -13);
    this.group.add(proj);
    const projector = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.15, 0.3), lambert(tex.plastic));
    projector.position.set(34.6, 0.83, -12.4);
    this.group.add(projector);

    // 可上鎖的門
    for (const d of Object.values(DOORS)) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(d.alongX ? 2 : 0.12, 2.4, d.alongX ? 0.12 : 2), lambert(tex.door));
      m.position.set(d.x, 1.2, d.z);
      m.visible = false;
      this.doorMeshes.set(d.id, m);
      this.group.add(m);
    }

    // 倒下的書櫃（C 北側，擋住往 G 區的路）
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(3, 0.8, 1.2), lambert(tex.box));
    shelf.position.set(22.5, 0.6, 1.4);
    shelf.rotation.z = 0.25;
    this.group.add(shelf);
    for (const x of [21, 24]) this.cells[this.idx(x, 1)] = 2;
    for (const x of [22, 23]) this.cells[this.idx(x, 1)] = 2;
  }

  dispose(): void {
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
  }
}
