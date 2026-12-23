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
// 柱子放在兩側：一進門就看得到組長，衝撞時仍有東西可以躲
export const H_PILLARS: Array<[number, number]> = [
  [12, -22],
  [16, -22],
];

/** A 電梯廳的盆栽 */
const PLANTS: Array<[number, number]> = [
  [4, 21],
  [17, 21],
  [33, 21],
  [33, 17],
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

  /** 會發光的貼圖材質 */
  private glow(t: THREE.Texture, k: number): THREE.MeshLambertMaterial {
    return new THREE.MeshLambertMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: k });
  }

  /** 盆栽：花盆＋兩片交叉的葉子 */
  private plant(x: number, z: number): void {
    this.box(tex.pot, 0.5, 0.45, 0.5, x, z);
    const mat = new THREE.MeshLambertMaterial({ map: tex.plant, alphaTest: 0.5, side: THREE.DoubleSide });
    for (const r of [Math.PI / 4, -Math.PI / 4]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.2), mat);
      m.position.set(x, 0.45 + 0.6, z);
      m.rotation.y = r;
      this.group.add(m);
    }
  }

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
    // A 電梯廳：盆栽
    for (const [x, z] of PLANTS) this.solid(x, z);
    // 辦公區的檔案櫃、印表機、飲水機
    this.solid(1, 11, 1, 12);
    this.solid(27, 13);
    this.solid(27, 3);
    this.solid(1, -15, 2, -15);
    // 通風管：G 區北牆（影印機旁邊）往北爬進牆裡的藏身處（x 23–27、z -20～-18）
    this.markVent(26, -16);
    this.markVent(26, -17);
    for (let z = -20; z <= -18; z++) for (let x = 23; x <= 27; x++) this.cells[this.idx(x, z)] = 0;
    this.solid(26, -15); // 墊腳的紙箱
    this.setTop(26, -15, 1.0);
    // 電梯廳和 C 區之間塌了一段天花板（蹲著鑽過去）
    this.markLow(24, 15);
  }

  // ───────────────────────── 建模 ─────────────────────────
  private buildMeshes(): void {
    this.buildShell({
      floor: tex.carpet,
      lintels: [[6, 15], [7, 15], [33, 0], [34, 0]],
      skipLight: (x, z) => z === 14 || (x === 28 && z < 15),
    });
    this.floorPatch(tex.lino, 29, -10, 10, 10); // 影印室：灰色塑膠地板
    this.buildVents();
    this.buildLowPassages();
    this.box(tex.box, 0.9, 1.0, 0.9, 26.5, -14.5);
    this.stash(23, -20, 27, -18, 1212);
    this.flushProps();
    this.floorPatch(tex.pantryFloor, 29, 1, 10, 14); // 茶水間磁磚
    this.floorPatch(tex.lino, 1, -26, 6, 10); // 樓梯間

    // 桌子、隔板、椅子、螢幕（小穎的螢幕單獨做）
    // 螢幕：大多在跑程式，有的當機、有的開著小創、有的關了；兩台是前離職者的帳號
    const scr = {
      bsod: this.glow(tex.bsod, 0.9),
      chat: this.glow(tex.chatScreen, 0.8),
      off: new THREE.MeshLambertMaterial({ color: 0x0a0b0e }),
      mei: this.glow(tex.deadScreenMei, 0.8),
      wang: this.glow(tex.deadScreenWang, 0.8),
    };
    const hash = (s: { x: number; z: number }) => {
      const v = Math.sin(s.x * 12.9898 + s.z * 78.233) * 43758.5453;
      return v - Math.floor(v);
    };
    this.buildCubicles(
      BLOCKS,
      (s) => s.x === 10.5 && s.z === 10.5,
      (s) => {
        if (s.x === 11.5 && s.z === 10.5) return scr.mei; // 小穎隔壁：行政 小美
        if (s.x === 22.5 && s.z === -2.5) return scr.wang; // G 入口旁：業務部 王
        const h = hash(s);
        return h < 0.12 ? scr.bsod : h < 0.22 ? scr.chat : h < 0.3 ? scr.off : this.screenMat;
      },
    );
    // 每個座位的個人物品（小穎自己的座位留給序章）
    this.dressDesks(this.seats, 1212, (s) => s.x === 10.5 && s.z === 10.5);
    this.hangingSign(tex.deptSign1, 13.5, 6.5);
    this.hangingSign(tex.deptSign2, 14, -8);
    this.wallPlane(tex.sprintBoard, 2.4, 1.2, 1.01, 1.5, 6.5, 'e');
    // 檔案櫃（C 西牆、G 西北角）、印表機、飲水機
    this.box(tex.cabinet, 0.9, 1.3, 1.9, 1.5, 12);
    this.box(tex.cabinet, 1.9, 1.3, 0.9, 2, -14.5);
    this.box(tex.copier, 0.9, 1.05, 0.85, 27.5, 13.5);
    this.box(tex.counter, 0.45, 1.0, 0.45, 27.5, 3.5);
    this.box(new THREE.MeshLambertMaterial({ color: 0x7fb8e8, transparent: true, opacity: 0.75 }), 0.32, 0.4, 0.32, 27.5, 3.5, 1.0);
    // 地毯上的咖啡漬、髒污
    const stains: Array<[number, number, number]> = [];
    let k = 7;
    const rr = () => {
      k = (k * 16807) % 2147483647;
      return (k - 1) / 2147483646;
    };
    for (let i = 0; i < 26; i++) stains.push([2 + rr() * 25, 1.5 + rr() * 13, 0.35 + rr() * 0.7]);
    for (let i = 0; i < 18; i++) stains.push([2 + rr() * 25, -15 + rr() * 14, 0.35 + rr() * 0.7]);
    this.stains(stains.filter(([x, z]) => this.cells[this.idx(Math.floor(x), Math.floor(z))] === 0));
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

    // 電梯門（A 南牆）、樓層顯示、呼叫鈕、公司招牌、盆栽
    for (const ex of [9, 13]) {
      this.wallPlane(tex.elevator, 2, 2.4, ex, 1.2, this.ZMAX - 1 - 0.01, 'n');
      this.wallPlane(this.glow(tex.elevPanel, 0.9), 0.7, 0.3, ex, 2.65, this.ZMAX - 1 - 0.015, 'n');
    }
    this.wallPlane(this.glow(tex.callButton, 0.5), 0.22, 0.4, 11, 1.25, this.ZMAX - 1 - 0.015, 'n');
    this.wallPlane(this.glow(tex.logo, 0.25), 3, 1.1, 24, 1.7, this.ZMAX - 1 - 0.015, 'n');
    for (const [x, z] of PLANTS) this.plant(x + 0.5, z + 0.5);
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

    // I 樓梯間：往下的樓梯口（黑洞＋第一階＋欄杆）、樓層標示、歡送卡
    const pit = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), new THREE.MeshBasicMaterial({ color: 0x020203 }));
    pit.rotation.x = -Math.PI / 2;
    pit.position.set(2.5, 0.008, -24.5);
    this.group.add(pit);
    // 往下的階梯：越深越暗（地板蓋住真正的高度差，用明暗做出深度）
    for (let i = 0; i < 4; i++) {
      const m = new THREE.MeshLambertMaterial({ map: tex.stairStep, color: new THREE.Color().setScalar(1 - i * 0.28) });
      this.box(m, 3, 0.012, 0.3, 2.5, -23.17 - i * 0.32, 0.01);
    }
    const rail = new THREE.MeshLambertMaterial({ color: 0x9aa0a6 });
    this.box(rail, 0.06, 1.0, 3, 4.03, -24.5); // 東側欄杆
    this.box(rail, 0.06, 0.06, 3, 4.03, -24.5, 0.97);
    this.box(rail, 2, 0.06, 0.06, 2, -23.0, 0.97); // 南側扶手（留一格入口）
    this.box(rail, 0.06, 1.0, 0.06, 1.03, -23.0);
    this.box(rail, 0.06, 1.0, 0.06, 3.0, -23.0);
    this.wallPlane(tex.stairSign, 1.2, 0.8, 2.5, 2.1, -25.99, 's');
    this.wallPlane(tex.card, 0.4, 0.3, 5.5, 1.5, -25.99, 's');
    this.exitSign(4.5, 2.65, -16.99, 's');

    this.buildDoors();
    // 倒下的書櫃（C 北側，擋住往 G 區的路）
    const shelf = this.box(tex.box, 3, 0.8, 1.2, 22.5, 1.4, 0.2);
    shelf.rotation.z = 0.25;
  }
}
