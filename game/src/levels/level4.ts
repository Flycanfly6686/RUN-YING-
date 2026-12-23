// 4F 人資部：人資長在這層自由巡邏。s 起點、k/l 打卡鐘、m 販賣機前、t 碳粉匣、i 人資部印章、h 人資長、
// w 巡邏點（順序寫在 floor4.ts）、c 同事、o/r/q 筆記 10–12、x 往下的樓梯、a 彈藥、L 置物櫃（躲藏點）
// v 通風管後面的藏身處（有人在這裡住過）；= 通風管、_ 塌下來的天花板（蹲著鑽）
import * as THREE from 'three';
import { AsciiLevel } from './ascii';
import { tex, signTexture } from '../textures';

export const MAP_4F = [
  '####################################',
  '#B....#CCCCCCC#.......#............#',
  '#.s...#.....t.#...r...#.......TTTT.#',
  '#.....#.......#..TTT..#....h...i...#',
  '#.....#.o.....#.......#..q.......CC#',
  '#.....#......L#.......#..........CC#',
  '###.######.#######.#########22######',
  '#....k......w...............w.....L#',
  '#...w...............w..........w...#',
  '####.#######.#######.#######.#######',
  '#.......L.................L........#',
  '#....c..........w.......w.....P....#',
  '#...TTTT....TTTT....TTTT........w..#',
  '#...TTTT....TTTT....TTTT..........L#',
  '#..w..........c....................#',
  '#.........P.......P...w...P........#',
  '#L......w..........................#',
  '#.....................c............#',
  '#...TTTT....TTTT....TTTT...........#',
  '#...TTTT....TTTT....TTTT......P....#',
  '#.....c..........................w.#',
  '#..w.......w.......w.......w.......#',
  '#........L...............L.........#',
  '####..##_#####################33####',
  '#.........#####.....#######......BB#',
  '#.l......B=====.....#######......BB#',
  '#.........#####..v..#######........#',
  '#.....a...#####.....#######.....x..#',
  '#BB.....mV#################........#',
  '####################################',
];

export class Level4 extends AsciiLevel {
  constructor() {
    super({
      rows: MAP_4F,
      doors: { '2': 'office', '3': 'toStairs' },
      floor: tex.carpet,
      tint: 0xe0d0b0,
      floorTint: 0xb8a684,
      // 藏身處不開天花板燈（只有一盞小檯燈）
      skipLight: (x, z) => x >= 15 && x <= 19 && z >= 24 && z <= 27,
    });
    // 擺設：人資部的辦公桌（12F 那一套）、吊牌、海報
    // 面談室（中間的小房間）不放電腦，另外擺：兩張相對的椅子、面紙、兩杯水、一疊面談紀錄
    this.dressOffice(404, (s) => !(s.x > 15 && s.x < 22 && s.z < 6));
    this.dressInterview();
    this.dressHideout();
    this.dirt(26, 41);
    this.sign(signTexture('人資部'), 14, 15.5);
    this.sign(signTexture('人才發展'), 30, 15.5);
    for (const [x, z] of [[1.5, 15.5], [34.5, 11.5], [12.5, 7.5]] as const) this.onWall(tex.hrPoster, 0.75, 1.0, x, z, 1.6);
    this.flush();
  }

  /** 通風管後面的藏身處：睡袋、泡麵、牆上的正字記號、一盞小檯燈 */
  private dressHideout(): void {
    // 睡袋、枕頭、捲起來的外套
    this.propAt(0x3d5a3a, 0.8, 0.12, 1.9, 16.0, 0, 25.6);
    this.propAt(0x2e4a2c, 0.82, 0.04, 0.6, 16.0, 0.12, 26.2);
    this.propAt(0xd8d4c8, 0.5, 0.12, 0.3, 16.0, 0.12, 24.85);
    this.propAt(0x30343c, 0.45, 0.14, 0.25, 16.5, 0, 27.4, 0.4);
    // 紙箱當桌子，上面是檯燈和筆電
    this.propAt(0xb08a58, 0.6, 0.45, 0.5, 18.9, 0, 24.5);
    this.propAt(0x202226, 0.34, 0.02, 0.24, 18.85, 0.45, 24.55, 0.2);
    this.propAt(0x2a2a2e, 0.06, 0.3, 0.06, 19.1, 0.45, 24.35);
    this.propAt(0xe8c060, 0.16, 0.08, 0.12, 19.05, 0.72, 24.4);
    const lamp = new THREE.PointLight(0xffc070, 1.6, 4.5, 1.4);
    lamp.position.set(19.0, 0.8, 24.6);
    this.group.add(lamp);
    // 吃完的泡麵碗、寶特瓶
    for (const [x, z, h] of [[17.6, 24.4, 0.1], [17.9, 24.6, 0.1], [18.2, 27.5, 0.1], [17.3, 27.6, 0.1], [19.4, 26.8, 0.1]] as Array<[number, number, number]>)
      this.propAt(0xf2e6c8, 0.13, h, 0.13, x, 0, z, x * 3);
    for (const [x, z] of [[19.5, 25.6], [19.4, 25.85], [19.6, 26.1]] as Array<[number, number]>) this.propAt(0x9fd0e0, 0.07, 0.24, 0.07, x, 0, z);
    // 東牆：一整面正字記號
    const ink = (t: THREE.Texture) => new THREE.MeshLambertMaterial({ map: t, transparent: true, alphaTest: 0.3 });
    this.onWall(ink(tex.tally), 1.8, 1.2, 19.5, 26.5, 1.4);
    this.onWall(ink(tex.tallyDays), 1.2, 0.8, 17.5, 24.5, 1.8);
  }

  private dressInterview(): void {
    const CHAIR = 0x23252b;
    for (const [z, back] of [[2.3, 1.98], [4.7, 5.02]] as Array<[number, number]>) {
      this.propAt(CHAIR, 0.46, 0.07, 0.46, 19.5, 0.44, z);
      this.propAt(CHAIR, 0.46, 0.55, 0.06, 19.5, 0.5, back);
      this.propAt(CHAIR, 0.06, 0.44, 0.06, 19.5, 0, z);
    }
    // 面紙盒（抽出一張）
    this.propAt(0xe8e8f0, 0.24, 0.1, 0.12, 18.9, 0.75, 3.15);
    this.propAt(0xffffff, 0.08, 0.07, 0.03, 18.9, 0.85, 3.15);
    // 兩杯水（一杯沒喝）
    this.propAt(0xf0ece0, 0.07, 0.1, 0.07, 19.8, 0.75, 2.85);
    this.propAt(0xf0ece0, 0.07, 0.1, 0.07, 19.3, 0.75, 4.15);
    // 400 多頁的面談紀錄、一支筆
    this.propAt(0xe6e0cc, 0.22, 0.2, 0.3, 20.4, 0.75, 3.55);
    this.propAt(0x2a4a7a, 0.24, 0.02, 0.32, 20.4, 0.95, 3.55);
    this.propAt(0x1a1a1a, 0.15, 0.015, 0.015, 20.0, 0.75, 3.9, 0.5);
    // 揉成一團的面紙
    for (const [x, z] of [[18.2, 4.1], [17.6, 3.6], [18.4, 1.6]] as Array<[number, number]>) this.propAt(0xf4f4f8, 0.07, 0.05, 0.06, x, 0, z, x);
  }
}
