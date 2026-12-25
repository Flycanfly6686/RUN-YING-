// 1F 大廳：s 起點、k 大廳中央的打卡鐘（真結局）、h 人資長（站在大門前）、r 櫃台、o 門外
// 大廳挑高 6 公尺；西牆有一條二樓走道（x1–2, z9–20，高 3 公尺），從南牆的樓梯上去。設計圖上沒有這條走道。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { AsciiLevel } from './ascii';
import { tex, signTexture } from '../textures';
import { signageTex, makeElevatorDisplay, streetTex, nightSideTex, skyTex, asphaltTex, badgeTex, directoryTex } from '../lobby';

/** 門口那堆識別證的位置（互動點） */
export const BADGES: [number, number] = [12.6, 20.4];
/** 二樓走道的高度 */
export const BALCONY_Y = 3;

export const MAP_1F = [
  '##############################',
  '#BB...########################',
  '#.....##.......###############',
  '#..s..##.......###############',
  '#.....##.......###############',
  '#.....#####=##################',
  '#_#.#######=##################',
  '#..........B.................#',
  '#.............r..............#',
  '#..........TTTTTTTT..........#',
  '#............................#',
  '#.....P................P.....#',
  '#............................#',
  '#............................#',
  '#.............P..............#',
  '#.............k..............#',
  '#............................#',
  '#.....P................P.....#',
  '#............................#',
  '#.............h..............#',
  '#............................#',
  '#############111##############',
  '##########.........###########',
  '##########....o....###########',
  '##########.........###########',
  '##############################',
]

export class Level1 extends AsciiLevel {
  /** 左邊那台電梯（真的車廂，往 B1）的樓層顯示（會自己動） */
  get elevator(): { tex: THREE.CanvasTexture; set: (floor: string, dir: -1 | 0 | 1) => void } {
    return this.liftCar!.display;
  }
  private elevator2 = makeElevatorDisplay();

  constructor() {
    super({
      rows: MAP_1F,
      doors: { '1': 'exit' },
      floor: tex.lino,
      tint: 0xe8d4a0,
      floorTint: 0xc8b070,
      tall: [[1, 7, 28, 20]],
      // 北牆左邊那台電梯：牆裡有車廂，可以搭到 B1
      lift: { x: 21.5, z: 7, facing: 's' },
    });
    // 擺設：櫃台（只有北側坐人）
    this.dressOffice(101, (s) => s.dir === 1);
    this.reception();
    this.elevators();
    this.lounge();
    this.pillarSigns();
    this.outside();
    this.badges();
    this.balcony();
    this.stash(8, 2, 14, 4, 101);
    this.dirt(10, 11);
    this.flush();
  }

  private reserve(x0: number, z0: number, x1: number, z1: number): void {
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) this.wallUsed.add(`${x},${z}`);
  }

  /** 櫃台：加高的接待檯面、正面的擋板、服務鈴、訪客登記簿；背牆是公司招牌 */
  private reception(): void {
    this.prop(0xe8e2d4, 8.1, 1.05, 0.06, 15, 0, 10.03);
    this.prop(0x2f6fd6, 8.1, 0.06, 0.065, 15, 0.8, 10.03);
    this.prop(0xd8d0c0, 8.2, 0.05, 0.36, 15, 1.05, 9.9);
    this.prop(0xc8a040, 0.12, 0.03, 0.12, 13.2, 1.1, 9.88); // 服務鈴
    this.prop(0xd8b860, 0.06, 0.05, 0.06, 13.2, 1.13, 9.88);
    this.prop(0x6a1a1a, 0.34, 0.02, 0.24, 15.7, 1.1, 9.88); // 登記簿
    this.prop(0xf2f0e6, 0.32, 0.01, 0.22, 15.7, 1.12, 9.88);
    this.prop(0x1a1a1e, 0.012, 0.012, 0.16, 15.9, 1.13, 9.88, 0.5);
    this.wallPlane(this.glowMat(tex.logo, 0.35), 3.3, 1.2, 15, 1.95, 7.02, 's');
    this.reserve(12, 7, 17, 7);
    // 樓層介紹
    this.wallPlane(this.glowMat(directoryTex, 0.5), 1.26, 1.43, 7.5, 1.6, 7.02, 's');
    this.reserve(6, 7, 8, 7);
  }

  /** 西牆的二樓走道：南牆的木樓梯往西爬上去，玻璃欄杆，北端有保全的椅子和巡邏紀錄板 */
  private balcony(): void {
    const H = BALCONY_Y;
    this.addStairs(7, 20, 1, 5, 0, H, new THREE.MeshLambertMaterial({ map: tex.grain, color: 0xa88458 }));
    this.addDeck(1, 9, 2, 20, H, tex.lino, 0xc8b070);
    this.railDeck(1, 9, 2, 20, [], 1.1);
    // 保全的摺疊椅、巡邏紀錄板（夾板）、保溫瓶
    this.prop(0x3a3d42, 0.42, 0.04, 0.42, 1.55, H + 0.44, 9.65);
    this.prop(0x3a3d42, 0.42, 0.45, 0.04, 1.55, H + 0.44, 9.42);
    for (const [dx, dz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) this.prop(0x2a2c30, 0.03, 0.44, 0.03, 1.55 + dx, H, 9.65 + dz);
    this.prop(0x8a6a3a, 0.24, 0.015, 0.32, 1.55, H + 0.48, 9.7, 0.2);
    this.prop(0xf2f0e6, 0.2, 0.004, 0.26, 1.55, H + 0.497, 9.71, 0.2);
    this.prop(0x2f4f6f, 0.08, 0.26, 0.08, 2.1, H, 9.4);
    // 走道上的腳印（灰塵）：一路走到欄杆邊就停了
    for (let i = 0; i < 9; i++) this.prop(0x6a5a40, 0.1, 0.004, 0.24, 1.7 + (i % 2) * 0.25 + i * 0.07, H + 0.003, 18.6 - i * 0.55);
  }

  /** 兩台電梯（北牆）：左邊那台是車廂（ElevatorCar），右邊這台壞了、只是門 */
  private elevators(): void {
    const d = this.elevator2;
    d.set('--', 0);
    this.prop(0x5a5d62, 1.8, 2.5, 0.05, 25, 0, 7.025);
    this.wallPlane(tex.elevator, 1.6, 2.3, 25, 1.15, 7.06, 's');
    this.wallPlane(this.glowMat(d.tex, 0.9), 0.7, 0.3, 25, 2.7, 7.06, 's');
    // 門上貼著「故障中」
    this.wallPlane(signTexture('故障中'), 0.8, 0.2, 25, 1.55, 7.075, 's');
    this.reserve(20, 7, 27, 7);
  }

  /** 東西兩側的等候區：沙發、茶几、雜誌、盆栽 */
  private lounge(): void {
    for (const side of [-1, 1]) {
      const wx = side < 0 ? 1 : 28; // 靠牆的那一格
      const sx = side < 0 ? 1.45 : 28.55;
      this.prop(0x2a3440, 0.8, 0.42, 3, sx, 0, 14.5);
      this.prop(0x222a34, 0.2, 0.5, 3, sx - side * 0.3, 0.42, 14.5);
      this.prop(0x222a34, 0.8, 0.6, 0.18, sx, 0, 13.1);
      this.prop(0x222a34, 0.8, 0.6, 0.18, sx, 0, 15.9);
      this.solid(wx, 13, wx, 15);
      const tx = side < 0 ? 2.6 : 27.4;
      this.prop(0xd8d4c8, 0.7, 0.04, 1.4, tx, 0.36, 14.5);
      for (const dz of [-0.55, 0.55]) this.prop(0x3a3a40, 0.05, 0.36, 0.05, tx, 0, 14.5 + dz);
      this.prop(0xe0d8c0, 0.22, 0.015, 0.3, tx - 0.1, 0.4, 14.2, 0.4);
      this.prop(0x2f6fd6, 0.22, 0.012, 0.3, tx + 0.05, 0.415, 14.3, -0.2);
      this.prop(0xf2f0e6, 0.08, 0.1, 0.08, tx, 0.4, 14.95);
      this.solid(side < 0 ? 2 : 27, 14);
      for (const z of [12.5, 16.5]) {
        this.pottedPlant(wx + 0.5, z);
        this.solid(wx, Math.floor(z));
      }
    }
  }

  /** 柱子上的數位看板：面向大廳中間的走道 */
  private pillarSigns(): void {
    const mat = this.glowMat(signageTex, 0.85);
    const put = (x: number, z: number, f: 'n' | 's' | 'e' | 'w') => {
      const ns = f === 'n' || f === 's';
      const dx = f === 'e' ? 1 : f === 'w' ? -1 : 0;
      const dz = f === 's' ? 1 : f === 'n' ? -1 : 0;
      this.prop(0x101012, ns ? 0.68 : 0.03, 1.1, ns ? 0.03 : 0.68, x + dx * 0.015, 1.05, z + dz * 0.015);
      this.wallPlane(mat, 0.6, 1.0, x + dx * 0.035, 1.6, z + dz * 0.035, f);
    };
    put(7, 11.5, 'e');
    put(7, 17.5, 'e');
    put(23, 11.5, 'w');
    put(23, 17.5, 'w');
    put(14.5, 14, 'n');
  }

  /** 大門外：濕的柏油路、夜空、對面的街景 */
  private outside(): void {
    this.floorPatch(asphaltTex, 10, 22, 9, 3);
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(9, 3), this.lambert(skyTex));
    sky.rotation.x = Math.PI / 2;
    sky.position.set(14.5, 2.97, 23.5);
    this.group.add(sky);
    this.wallPlane(this.glowMat(streetTex, 0.55), 9, 3, 14.5, 1.5, 24.98, 'n');
    this.wallPlane(this.glowMat(nightSideTex, 0.4), 3, 3, 10.02, 1.5, 23.5, 'e');
    this.wallPlane(this.glowMat(nightSideTex, 0.4), 3, 3, 18.98, 1.5, 23.5, 'w');
  }

  /** 門口散落的識別證：每一個想離開的人，都在這裡掉了 */
  private badges(): void {
    let st = 8121;
    const r = () => {
      st = (st * 16807) % 2147483647;
      return (st - 1) / 2147483646;
    };
    const cards: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 14; i++) {
      const x = 12.2 + r() * 4.6;
      const z = 20.15 + r() * 0.7;
      const rot = r() * Math.PI * 2;
      const g = new THREE.PlaneGeometry(0.1, 0.15);
      g.rotateX(-Math.PI / 2);
      g.rotateY(rot);
      g.translate(x, 0.012 + i * 0.0004, z);
      cards.push(g);
      // 掛繩
      this.prop(0x2f6fd6, 0.015, 0.004, 0.3, x - Math.sin(rot) * 0.22, 0.008, z - Math.cos(rot) * 0.22, rot);
    }
    this.group.add(new THREE.Mesh(mergeGeometries(cards), this.lambert(badgeTex)));
  }
}
