// 12F 地圖（關卡文件 §2）：A 電梯廳、B/C 開放辦公區‧西、D 茶水間、E 影印室、G 開放辦公區‧東、F 小會議室、
// H 陳組長辦公室（頭目戰）、I 樓梯間。茶水間以北用負的 z。
import * as THREE from 'three';
import { Level, type Block, type DoorDef } from '../level';
import { tex } from '../textures';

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
const BLOCKS: Block[] = [
  ...CLUSTER_X.flatMap(([x0, x1]) => DESK_ROWS.map(([zN, zS]) => ({ x0, x1, zN, zS }))),
  ...CLUSTER_X_G.flatMap(([x0, x1]) => DESK_ROWS_G.map(([zN, zS]) => ({ x0, x1, zN, zS }))),
];
/** G 區的柱子（掩體） */
export const PILLARS: Array<[number, number]> = [
  [10, -8],
  [18, -8],
];
/** H 陳組長辦公室：x 8–21、z -26～-17（14×10）；4 張桌子、2 根柱子 */
export const H_ROOM = { x0: 8, x1: 21, z0: -26, z1: -17 };
export const H_DESKS: Array<[number, number, number, number]> = [
  // x0, z0, x1, z1（含）
  [10, -24, 11, -24],
  [17, -24, 18, -24],
  [10, -20, 11, -20],
  [17, -20, 18, -20],
];
export const H_PILLARS: Array<[number, number]> = [
  [14, -23],
  [14, -19],
];

export const REGION = {
  /** C 開放辦公區（含 B 小穎的座位） */
  officeWest: (x: number, z: number) => x > 1 && x < 28 && z > 1 && z < 15,
  pantry: (x: number, z: number) => x > 29 && x < 39 && z > 0 && z < 15,
  copier: (x: number, z: number) => x > 29 && x < 39 && z < 0 && z > -10,
  /** G 開放辦公區‧東 */
  officeEast: (x: number, z: number) => x > 1 && x < 28 && z < 0 && z > -16,
  /** F 小會議室 */
  meeting: (x: number, z: number) => x > 29 && x < 39 && z < -10 && z > -16,
  /** H 陳組長辦公室 */
  boss: (x: number, z: number) => x > H_ROOM.x0 && x < H_ROOM.x1 + 1 && z > H_ROOM.z0 && z < H_ROOM.z1 + 1,
  /** I 樓梯間 */
  stairs: (x: number, z: number) => x > 1 && x < 7 && z < -16,
  hall: (_x: number, z: number) => z > 16,
};

const DOORS: Record<string, DoorDef> = {
  // C ↔ D 茶水間
  pantry: { id: 'pantry', cells: [[28, 10], [28, 11]], x: 28.5, z: 11, alongX: false },
  // E 影印室 → G 開放辦公區‧東（撿起訂書機後解鎖）
  toG: { id: 'toG', cells: [[28, -5], [28, -4]], x: 28.5, z: -4, alongX: false },
  // G → F 小會議室（「全員起立」10 秒後打開，放增援出來）
  toF: { id: 'toF', cells: [[28, -13], [28, -12]], x: 28.5, z: -12, alongX: false },
  // G → H 陳組長辦公室（進去後自動關上，打贏才開）
  toH: { id: 'toH', cells: [[13, -16], [14, -16]], x: 14, z: -15.5, alongX: true },
  // H → I 樓梯間（拿到簽名後解鎖）
  toI: { id: 'toI', cells: [[7, -22], [7, -21]], x: 7.5, z: -21, alongX: false },
};

export class Level12 extends Level {
  /** 小穎座位的螢幕（演出用） */
  playerScreen!: THREE.Mesh;
  copierMat!: THREE.MeshLambertMaterial;
  projectionMat!: THREE.MeshLambertMaterial;
  /** 陳組長辦公室頭頂那盞會閃的燈 */
  bossLampMat!: THREE.MeshLambertMaterial;

  constructor() {
    super({ w: 40, zMin: -28, zMax: 24, doors: DOORS });
    this.buildGrid();
    this.buildMeshes();
  }

  private buildGrid(): void {
    this.fillWalls((x, z) => {
      if (x === 0 || x >= this.W - 1 || z === this.ZMIN || z === this.ZMAX - 1) return true;
      if (z >= 0) {
        // 南半部：A 電梯廳（z 16–22）、C（x 1–27）、D 茶水間（x 29–38）
        if (z === 0 || z === 15 || (x === 28 && z < 15)) {
          if (z === 15 && (x === 6 || x === 7)) return false; // C ↔ A
          if (z === 0 && (x === 33 || x === 34)) return false; // D ↔ E
          return true;
        }
        return false;
      }
      if (z >= -16) {
        // G（x 1–27，z -15～-1）｜E（x 29–38，z -9～-1）／F（x 29–38，z -15～-11）；z -16 是 G 的北牆
        return z === -16 || x === 28 || (x > 28 && z === -10);
      }
      // 最北：I 樓梯間（x 1–6）｜H 陳組長辦公室（x 8–21）｜其餘實心
      const inStairs = x >= 1 && x <= 6 && z >= -26 && z <= -17;
      const inBoss = x >= H_ROOM.x0 && x <= H_ROOM.x1 && z >= H_ROOM.z0 && z <= H_ROOM.z1;
      return !(inStairs || inBoss);
    });
    this.markCubicles(BLOCKS);
    // G：柱子、靠北牆的影印機
    for (const [x, z] of PILLARS) this.pillar(x, z);
    this.solid(24, -15, 25, -15);
    // F 小會議室：會議桌
    this.solid(32, -13, 35, -12);
    // 茶水間
    this.solid(38, 7, 38, 12); // 流理台
    this.solid(33, 6, 34, 7); // 桌子
    this.solid(29, 1); // 冰箱
    this.solid(31, 1); // 飲水機
    this.solid(38, 3); // 員工福利販賣機
    // 影印室
    this.solid(34, -6, 36, -6); // 抽屜櫃、影印機
    this.solid(36, -9, 38, -9); // 紙箱
    // H：桌子、柱子
    for (const [x0, z0, x1, z1] of H_DESKS) this.solid(x0, z0, x1, z1);
    for (const [x, z] of H_PILLARS) this.pillar(x, z);
    this.solid(13, -26, 16, -26); // 組長的大桌（北牆）
    // I 樓梯間：往下的樓梯（不能走，終點在樓梯口）
    this.solid(1, -26, 3, -24);
    // 倒下的書櫃（C 北側，擋住往 G 區的路）
    this.solid(21, 1, 24, 1);
  }

  // ───────────────────────── 建模 ─────────────────────────
  private buildMeshes(): void {
    this.buildShell({
      floor: tex.carpet,
      lintels: [[6, 15], [7, 15], [33, 0], [34, 0]],
      skipLight: (x, z) => z === 14 || (x === 28 && z < 15),
    });
    this.floorPatch(tex.lino, 29, -10, 10, 10); // 影印室：灰色塑膠地板
    this.floorPatch(tex.pantryFloor, 29, 1, 10, 14); // 茶水間磁磚
    this.floorPatch(tex.lino, 1, -26, 6, 10); // 樓梯間

    // 桌子、隔板、椅子、螢幕（小穎的螢幕單獨做）
    this.buildCubicles(BLOCKS, (s) => s.x === 10.5 && s.z === 10.5);
    this.playerScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.44, 0.3),
      new THREE.MeshLambertMaterial({ map: tex.screen, emissive: 0xffffff, emissiveMap: tex.screen, emissiveIntensity: 0.9 }),
    );
    this.playerScreen.position.set(10.5, 0.97, 9 + 0.45 + 0.035);
    this.group.add(this.playerScreen);

    // 茶水間傢俱
    this.box(tex.counter, 1, 0.9, 6, 38.5, 10);
    this.box(tex.desk, 2, 0.75, 2, 34, 7);
    this.box(tex.fridge, 0.9, 1.9, 0.9, 29.5, 1.5);
    this.box(tex.counter, 0.5, 1.2, 0.5, 31.5, 1.4);
    this.box(
      new THREE.MeshLambertMaterial({ map: tex.vending, emissive: 0xffffff, emissiveMap: tex.vendingGlow, emissiveIntensity: 0.6 }),
      0.8, 1.9, 0.9, 38.55, 3.5, 0, -Math.PI / 2, // 正面朝西
    );
    this.clockMesh(36.5, 1.1, 's'); // 打卡鐘 #1（茶水間北牆）

    // 電梯門（A 南牆）、公告欄、出口燈
    for (const ex of [9, 13]) this.wallPlane(tex.elevator, 2, 2.4, ex, 1.2, this.ZMAX - 1 - 0.01, 'n');
    this.wallPlane(tex.board, 1.8, 1.2, 20, 1.5, 16.01, 's');
    this.exitSign(7, 2.6, 16.01, 's');
    this.exitSign(27.99, 2.65, 11, 'w');

    // 影印室：影印機、抽屜櫃、紙箱
    this.copierMat = new THREE.MeshLambertMaterial({ map: tex.copier, emissive: 0xffffff, emissiveMap: tex.copierGlow });
    this.box(this.copierMat, 2, 1.2, 0.95, 36, -5.5);
    this.box(tex.cabinet, 0.95, 0.95, 0.95, 34.5, -5.5);
    for (const [x, h] of [[36.5, 0.9], [37.5, 1.4], [38.5, 0.6]] as const) this.box(tex.box, 0.9, h, 0.9, x, -8.5);
    this.exitSign(29.01, 2.65, -4, 'e');

    // G：靠北牆的影印機、打卡鐘 #2、陳組長辦公室門上的出口燈
    this.box(tex.copier, 2, 1.2, 0.95, 25, -14.5);
    this.clockMesh(11.5, -14.9, 's');
    this.exitSign(14, 2.65, -14.99, 's');

    // F 小會議室
    this.box(tex.desk, 4, 0.75, 2, 34, -12);
    this.wallPlane(tex.whiteboard, 2.4, 1.2, 32, 1.5, -14.99, 's');
    this.projectionMat = new THREE.MeshLambertMaterial({ map: tex.projection, emissive: 0xffffff, emissiveMap: tex.projection, emissiveIntensity: 0.85 });
    this.wallPlane(this.projectionMat, 2.6, 1.5, 38.99, 1.6, -13, 'w');
    this.box(tex.plastic, 0.35, 0.15, 0.3, 34.6, -12.4, 0.75);

    // H 陳組長辦公室：桌子、「組長」的大桌（北牆中央）、閃爍的燈
    for (const [x0, z0, x1, z1] of H_DESKS) {
      const w = x1 - x0 + 1;
      const d = z1 - z0 + 1;
      this.box(tex.desk, w, 0.75, d, x0 + w / 2, z0 + d / 2);
    }
    this.box(tex.cabinet, 3, 1.1, 0.6, 15, -25.6);
    this.wallPlane(tex.board, 1.8, 1.0, 11, 1.6, -25.99, 's');
    this.bossLampMat = new THREE.MeshLambertMaterial({ map: tex.ceilingLight, emissive: 0xffffff, emissiveMap: tex.ceilingLight, emissiveIntensity: 0 });
    const lamp = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.6), this.bossLampMat);
    lamp.rotation.x = Math.PI / 2;
    lamp.position.set(15, 2.98, -21.5);
    this.group.add(lamp);
    this.exitSign(7.99, 2.65, -21, 'e');

    // I 樓梯間：往下的樓梯（一階一階的方塊）、每層樓旁的歡送卡
    for (let i = 0; i < 3; i++) this.box(tex.counter, 3, 0.25 + i * 0.25, 1, 2.5, -23.5 - i);
    this.wallPlane(tex.card, 0.4, 0.3, 5.5, 1.5, -25.99, 's');

    this.buildDoors();
    // 倒下的書櫃（C 北側，擋住往 G 區的路）
    const shelf = this.box(tex.box, 3, 0.8, 1.2, 22.5, 1.4, 0.2);
    shelf.rotation.z = 0.25;
  }
}
