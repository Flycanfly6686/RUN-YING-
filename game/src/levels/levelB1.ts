// B1 永久員工宿舍（隱藏樓層，從 1F 電梯下來）
//   D 有人睡的床、U 空床、W 管理員室裡的床（被搖鈴叫醒）、Y 小穎的床位
//   s 起點（電梯前）、e 電梯、k/l 打卡鐘、m 販賣機前、o/q/r 宿舍裡的紙條、h 夢遊的人、
//   b 宿舍管理員、p 頭目戰重生點、c 主機、f 貨梯、a/n/g 補給
import * as THREE from 'three';
import { AsciiLevel } from './ascii';
import { tex } from '../textures';
import { dormWall, dormFloor, rulesTex, myBedTag, bedTag, backupTex } from '../dorm';
import { makeElevatorDisplay } from '../lobby';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const MAP_B1 = [
  '####################################',
  '#..e..#.D.D.D.U.D.D.D.D.D.D.#.k....#',
  '#.....#.D.D.D.U.D.D.D.D.D.D.#...o..#',
  '#.....#.....................#......#',
  '#..s...............................#',
  '#..................................#',
  '#.....#.....................#.....L#',
  '#######.D.D.D.D.D.D.U.D.D.D.#a....L#',
  '#######.D.D.D.D.D.D.U.D.D.D.#....mV#',
  '###############################..###',
  '###############################..###',
  '##....##.D.D.D.D.U.D.D.D.D.D.D.....#',
  '##...q##.D.D.D.D.U.D.D.D.D.D.D.....#',
  '##L...##.........................g.#',
  '##L............h...................#',
  '##.........................h.......#',
  '##....##n..........................#',
  '##..r.##.D.D.D.D.D.D.D.D.U.D.D.D.D.#',
  '##....##.D.D.D.D.D.D.D.D.U.D.D.D.D.#',
  '##....##############################',
  '##....#..W..W..W..W..W..W..W..Y....#',
  '##....#..W..W..W..W..W..W..W..Y....#',
  '##l...#...........................S#',
  '##....2..p..........b............cS#',
  '##....2...........................S#',
  '##....#............................#',
  '##....#........................f...#',
  '####################################',
];

export interface Bed {
  /** 床的中心 */
  x: number;
  z: number;
  /** 床頭的方向（-1＝北、+1＝南） */
  head: -1 | 1;
  kind: 'D' | 'U' | 'W' | 'Y';
}

export class LevelB1 extends AsciiLevel {
  readonly beds: Bed[] = [];

  constructor() {
    super({
      rows: MAP_B1,
      doors: { '2': 'dorm' },
      floor: dormFloor,
      wall: dormWall,
      tint: 0x9aa89a,
      floorTint: 0x7a8278,
    });
    this.buildBeds();
    // 電梯（下來的那台）與貨梯
    const d = makeElevatorDisplay();
    d.set('B1', 0);
    this.prop(0x4a4c50, 1.8, 2.5, 0.05, 3.5, 0, 1.025);
    this.wallPlane(tex.elevator, 1.6, 2.3, 3.5, 1.15, 1.06, 's');
    this.wallPlane(this.glowMat(d.tex, 0.9), 0.7, 0.3, 3.5, 2.7, 1.06, 's');
    this.prop(0x4a4c50, 2.2, 2.6, 0.05, 31.5, 0, 26.975);
    this.wallPlane(tex.elevator, 2.0, 2.4, 31.5, 1.2, 26.94, 'n');
    this.reserve(2, 1, 4, 1);
    this.reserve(30, 26, 33, 26);
    // 宿舍規則（電梯一出來就看到）
    this.wallPlane(this.lambert(rulesTex), 0.9, 1.2, 1.02, 1.6, 4.5, 'e');
    this.reserve(1, 3, 1, 6);
    // 主機的螢幕
    this.wallPlane(this.glowMat(backupTex, 0.8), 1.6, 0.9, 32.5, 1.7, 26.96, 'n');
    this.reserve(32, 26, 34, 26);
    // 洗衣間：洗衣機（東牆）
    for (const z of [1, 2, 3]) {
      this.prop(0xd8d8d0, 0.8, 0.9, 0.75, 34.55, 0, z + 0.5);
      this.prop(0x2a2c30, 0.02, 0.42, 0.42, 34.14, 0.3, z + 0.5);
      this.prop(0x5a7a8a, 0.02, 0.3, 0.3, 34.13, 0.36, z + 0.5);
      this.solid(34, z);
    }
    this.reserve(33, 1, 33, 3);
    this.paper([[30.5, 3.5], [12.5, 15.5], [21.5, 14.2], [4.5, 20.5]], 717);
    this.dirt(22, 71);
    this.flush();
  }

  private reserve(x0: number, z0: number, x1: number, z1: number): void {
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) this.wallUsed.add(`${x},${z}`);
  }

  /** 每張床：鐵架、床墊、枕頭；床尾掛名牌。上面睡的人由樓層放 */
  private buildBeds(): void {
    const rows = MAP_B1;
    const tagGeo: THREE.BufferGeometry[] = [];
    for (let z = 0; z < rows.length - 1; z++)
      for (let x = 0; x < rows[z].length; x++) {
        const c = rows[z][x];
        if (!'DUWY'.includes(c) || rows[z + 1][x] !== c) continue;
        if (z > 0 && rows[z - 1][x] === c) continue; // 已經是上一張床的下半
        const head: -1 | 1 = rows[z - 1]?.[x] === '#' ? -1 : 1;
        const cx = x + 0.5;
        const cz = z + 1;
        this.beds.push({ x: cx, z: cz, head, kind: c as Bed['kind'] });
        this.solid(x, z, x, z + 1);
        // 鐵架＋床墊＋枕頭
        for (const [dx, dz] of [[-0.4, -0.9], [0.4, -0.9], [-0.4, 0.9], [0.4, 0.9]]) this.prop(0x4a4e52, 0.05, 0.42, 0.05, cx + dx, 0, cz + dz);
        this.prop(0x5a5e62, 0.9, 0.06, 1.9, cx, 0.3, cz);
        this.prop(c === 'U' ? 0xb8b4a0 : 0xc8c8b8, 0.84, 0.12, 1.84, cx, 0.36, cz);
        this.prop(0x5a5e62, 0.9, 0.5, 0.05, cx, 0.3, cz + head * 0.95); // 床頭板
        if (c !== 'U') this.prop(0xe8e6dc, 0.55, 0.08, 0.3, cx, 0.48, cz + head * 0.72);
        else this.prop(0x4a5a6a, 0.8, 0.05, 0.6, cx + 0.05, 0.48, cz - head * 0.4, 0.15); // 掀開的被子
        // 床尾的名牌
        const footZ = cz - head * 0.97;
        if (c === 'Y') {
          this.wallPlaneFree(myBedTag, 0.36, 0.12, cx, 0.62, footZ - head * 0.01, head);
        } else {
          const g = new THREE.PlaneGeometry(0.24, 0.08);
          if (head === 1) g.rotateY(Math.PI);
          g.translate(cx, 0.62, footZ - head * 0.01);
          tagGeo.push(g);
        }
        this.prop(0x5a5e62, 0.9, 0.35, 0.04, cx, 0.32, footZ); // 床尾板
      }
    if (tagGeo.length) {
      const m = new THREE.Mesh(tagGeo.length > 1 ? mergeGeometries(tagGeo) : tagGeo[0], this.lambert(bedTag));
      this.group.add(m);
    }
  }

  /** 不靠牆的小牌子：面向床尾外側 */
  private wallPlaneFree(t: THREE.Texture, w: number, h: number, x: number, y: number, z: number, head: -1 | 1): void {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), this.lambert(t));
    m.position.set(x, y, z);
    m.rotation.y = head === -1 ? 0 : Math.PI;
    this.group.add(m);
  }
}

