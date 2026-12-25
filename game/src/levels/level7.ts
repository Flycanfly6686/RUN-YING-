// 7F 檔案室／機房：沒有燈。s 起點、k/l 打卡鐘、m 販賣機前、f 歸檔者、i 門禁卡、d 拿卡後的伏擊點、
// z IT 阿昱、o/r/q 筆記 7–9、x 往下的樓梯、e 業務、a 彈藥
// 機房（x24–34, z11–20）挑高 6 公尺：西牆鐵樓梯上到 IT 控制室（z18–20，高 3 公尺），東牆鐵格柵走道通到北邊
import * as THREE from 'three';
import { AsciiLevel } from './ascii';
import { tex, signTexture, canvasTexture, pixelText } from '../textures';

/** 樓中樓的高度 */
export const UP_Y = 3;
/** 會塌的那一段鐵格柵走道 */
export const CATWALK_MID: [number, number, number, number] = [33, 14, 34, 15];

export const MAP_7F = [
  '####################################',
  '#############################...BBB#',
  '#############################...BBB#',
  '#########........############..s...#',
  '#########........############......#',
  '#########........############......#',
  '############=################......#',
  '############=#################11####',
  '#.........e.B..............k.......#',
  '#..................e.....l.......mV#',
  '######.###_###.#############22######',
  '#......................#...........#',
  '#..CC..CC..CCf.CC..CC..#...........#',
  '#..CCf.CC..CC..CC..CCa.#..SSSSSSS..#',
  '#..CC__CC..CC..CC..CC..#...........#',
  '#..CC__CC..CC..CCf.CC..#...........#',
  '#..CC..CCf.CC..CC..CC..#..SSSSSSS..#',
  '#..CC..CC..CC..CC..CC..#...........#',
  '#......................#.......z.r.#',
  '#.d......o.............#.SSS....TT.#',
  '#..CC..CC..CC..CC..CC..#...........#',
  '#..CC..CC..CC.fCC..CC..#############',
  '#.fCC..CC..CC..CC..CC..#...........#',
  '#..CC..CC..CC..CC..CCf.#...........#',
  '#..CC..CC.fCC..CC..CC..#...........#',
  '#..CC..CC..CC..CC..CC..3...........#',
  '#..CC..CC..CC..CC..CC..3........BBB#',
  '#.i...d..d.............#......x.BBB#',
  '#...q..................#........BBB#',
  '####################################',
]

/** 檔案櫃朝走道的一面（格子中心＋朝外方向） */
export interface CabinetFace {
  x: number;
  z: number;
  fx: number;
  fz: number;
}

export class Level7 extends AsciiLevel {
  /** 檔案室裡可以「自己打開」的抽屜位置 */
  readonly cabinetFaces: CabinetFace[] = [];
  /** 控制室的監視器螢幕（樓層程式讓它閃、偶爾變雜訊） */
  readonly screens: Array<{ mat: THREE.MeshBasicMaterial; feed: THREE.Texture }> = [];
  readonly staticTex: THREE.CanvasTexture;
  /** 會塌的那段走道（樓板、欄杆） */
  catwalkMesh: THREE.Mesh | null = null;
  constructor() {
    super({
      rows: MAP_7F,
      doors: { '1': 'arrive', '2': 'server', '3': 'toStairs' },
      floor: tex.lino,
      tint: 0x7f8a84,
      floorTint: 0x6f7a72,
      tall: [[24, 11, 34, 20]],
    });
    this.staticTex = canvasTexture(32, 20, (g, w, h) => {
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const v = Math.floor(30 + Math.random() * 150);
          g.fillStyle = `rgb(${v * 0.8},${v},${v * 0.85})`;
          g.fillRect(x, y, 1, 1);
        }
    }, true);
    this.buildMezzanine();
    // 擺設：檔案櫃之間散落的文件、機房地上的電線、阿昱的桌子
    const papers: Array<[number, number]> = [];
    let k = 77;
    const r = () => {
      k = (k * 16807) % 2147483647;
      return (k - 1) / 2147483646;
    };
    for (let i = 0; i < 26; i++) papers.push([[5.5, 9.5, 13.5, 17.5, 21.5][Math.floor(r() * 5)] + (r() - 0.5) * 0.6, 12 + r() * 16]);
    this.paper(papers, 7);
    for (const z of [14.6, 17.4]) {
      this.propAt(0x151515, 7, 0.025, 0.04, 30, 0, z);
      this.propAt(0x2a3a8a, 7, 0.02, 0.03, 30, 0, z + 0.08);
    }
    this.dressOffice(707);
    this.dressArchive(r);
    this.stash(9, 3, 16, 5, 707);
    this.dirt(24, 71);
    this.sign(signTexture('檔案室'), 11.5, 19.5);
    this.flush();
  }

  /** 機房挑高：鐵樓梯、IT 控制室（玻璃牆俯瞰機房）、東牆鐵格柵走道＋北邊的維修平台 */
  private buildMezzanine(): void {
    const H = UP_Y;
    this.addStairs(24, 13, 2, 5, 0, H);
    this.addDeck(24, 18, 34, 20, H, 'raised');
    this.addDeck(33, 16, 34, 17, H, 'grate');
    this.catwalkMesh = this.addDeck(...CATWALK_MID, H, 'grate');
    this.addDeck(33, 11, 34, 13, H, 'grate');
    this.railDeck(24, 18, 34, 20, [], 2.4);
    this.railDeck(33, 16, 34, 17);
    this.railDeck(...CATWALK_MID);
    this.railDeck(33, 11, 34, 13);
    // 樓上的家具：監視器桌（靠南牆）、磁帶櫃（西南角）
    this.blockUpper(27, 20, 31, 20);
    this.blockUpper(24, 20, 25, 20);

    const DESK = 0x3b3f45;
    const DARK = 0x1b1d20;
    // 監視器桌：一整排螢幕
    this.propAt(DESK, 5, 0.05, 0.75, 29.5, H + 0.72, 20.55);
    this.propAt(0x2a2d31, 0.05, 0.72, 0.7, 27.05, H, 20.55);
    this.propAt(0x2a2d31, 0.05, 0.72, 0.7, 31.95, H, 20.55);
    this.propAt(0x2a2d31, 4.9, 0.6, 0.04, 29.5, H + 0.1, 20.92);
    this.propAt(0x2b2b2b, 0.55, 0.03, 0.18, 29.5, H + 0.77, 20.3);
    this.propAt(0xb33a2a, 0.07, 0.12, 0.07, 30.7, H + 0.77, 20.28);
    this.propAt(0xd8d0b8, 0.09, 0.1, 0.09, 28.2, H + 0.77, 20.25);
    this.propAt(0xd8d0b8, 0.09, 0.1, 0.09, 31.4, H + 0.77, 20.4);
    const feeds = [this.feed(1), this.feed(2), this.feed(3), this.feed(4), this.feed(5), this.feed(6)];
    const spots: Array<[number, number]> = [[27.9, 1.12], [28.95, 1.12], [30.05, 1.12], [31.1, 1.12], [28.45, 1.76], [30.55, 1.76]];
    spots.forEach(([x, y], k) => {
      this.propAt(DARK, 0.98, 0.62, 0.08, x, H + y - 0.31, 20.8);
      if (y < 1.5) this.propAt(DARK, 0.08, 0.35, 0.08, x, H + 0.77, 20.85);
      const mat = new THREE.MeshBasicMaterial({ map: feeds[k] });
      const s = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 0.52), mat);
      s.rotation.y = Math.PI;
      s.position.set(x, H + y, 20.755);
      this.group.add(s);
      this.screens.push({ mat, feed: feeds[k] });
    });
    // 上排螢幕的支架
    this.propAt(0x2a2d31, 3.2, 0.06, 0.06, 29.5, H + 1.42, 20.88);
    // 磁帶櫃
    this.propAt(0x2c3036, 1.9, 2.0, 0.6, 25.0, H, 20.65);
    for (let k = 0; k < 5; k++) this.propAt(0x111111, 1.7, 0.12, 0.05, 25.0, H + 0.35 + k * 0.33, 20.33);
    // 倒在地上的椅子、地上的線、散落的紙
    this.propAt(0x26282c, 0.46, 0.08, 0.46, 26.3, H, 18.9, 0.9);
    this.propAt(0x26282c, 0.46, 0.5, 0.07, 26.75, H, 18.6, 0.9);
    this.propAt(0x1a1a1a, 0.6, 0.05, 0.08, 26.0, H, 19.4, 0.3);
    this.propAt(0x151515, 4.2, 0.03, 0.04, 28.6, H, 19.15, 0.12);
    this.propAt(0x2a3a8a, 3.1, 0.03, 0.04, 30.1, H, 19.3, -0.2);
    let k = 91;
    const r = () => {
      k = (k * 16807) % 2147483647;
      return (k - 1) / 2147483646;
    };
    for (let i = 0; i < 9; i++) this.propAt(0xe6e0cc, 0.21, 0.004, 0.3, 25 + r() * 9, H + 0.002 + i * 0.001, 18.2 + r() * 1.6, r() * Math.PI);

    // 走道盡頭的維修平台：有人在這裡住了好幾天（睡袋、空罐、泡麵）
    this.propAt(0x2d4a6a, 0.75, 0.1, 1.8, 34.4, H, 12.3);
    this.propAt(0x4a4a4a, 0.5, 0.12, 0.3, 34.4, H, 11.35);
    for (const [x, z, s] of [[33.3, 12.9, 1], [33.55, 13.2, 1], [33.2, 12.5, 0], [33.8, 13.5, 0]] as Array<[number, number, number]>) {
      if (s) this.propAt(0xc0c4c8, 0.07, 0.12, 0.07, x, H, z);
      else this.propAt(0xc0c4c8, 0.12, 0.07, 0.07, x, H, z, r() * Math.PI);
    }
    this.propAt(0xe8d8b0, 0.11, 0.1, 0.11, 33.4, H, 11.6);
    this.propAt(0xe8d8b0, 0.11, 0.1, 0.11, 33.25, H, 11.85);
    this.propAt(0x4f5a3a, 0.6, 0.35, 0.4, 33.55, H, 11.3);
    // 牆上的字：北牆「不要往下看」；東牆刻了一排計日的記號
    const words = canvasTexture(64, 20, (g) => {
      g.clearRect(0, 0, 64, 20);
      pixelText(g, '不要往下看', 2, 2, 12, '#6e1410');
      g.fillStyle = '#6e1410';
      for (let i = 0; i < 6; i++) g.fillRect(6 + i * 10, 15 + (i % 2), 1, 3 + (i % 3));
    });
    const w = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.53), new THREE.MeshLambertMaterial({ map: words, transparent: true, alphaTest: 0.3 }));
    w.position.set(34.0, H + 1.45, 11.02);
    this.group.add(w);
    const tally = canvasTexture(40, 16, (g) => {
      g.clearRect(0, 0, 40, 16);
      g.fillStyle = '#2a2622';
      for (let i = 0; i < 17; i++) {
        const gx = 2 + (i % 5) * 2 + Math.floor(i / 5) * 12;
        if (i % 5 === 4) g.fillRect(gx - 8, 6, 9, 1);
        else g.fillRect(gx, 2, 1, 10);
      }
    });
    const t = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.36), new THREE.MeshLambertMaterial({ map: tally, transparent: true, alphaTest: 0.3 }));
    t.rotation.y = -Math.PI / 2;
    t.position.set(34.98, H + 0.7, 12.6);
    this.group.add(t);

    // 挑高的天花板：風管、走線架、垂下來的線
    this.propAt(0x6b7077, 0.8, 0.6, 9.6, 26.4, 5.1, 15.2);
    this.propAt(0x3a3d42, 0.42, 0.06, 9.6, 29.5, 5.45, 15.2);
    this.propAt(0x3a3d42, 0.42, 0.06, 9.6, 31.4, 5.45, 15.2);
    this.propAt(0x3a3d42, 7.6, 0.06, 0.42, 28.6, 5.45, 14.5);
    for (const [x, z, len] of [[29.4, 12.2, 1.3], [29.6, 14.9, 2.1], [31.3, 13.6, 0.9], [31.5, 16.4, 1.6], [28.1, 14.4, 1.1]] as Array<[number, number, number]>)
      this.propAt(0x141414, 0.035, len, 0.035, x, 5.45 - len, z);
  }

  /** 監視器畫面：綠色夜視、REC 紅點、時間碼；第 6 台拍的是機房（有個小小的人影） */
  private feed(n: number): THREE.CanvasTexture {
    return canvasTexture(40, 24, (g, w, h) => {
      g.fillStyle = '#081510';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#1d4a30';
      if (n === 1 || n === 4) {
        // 檔案室：一排排櫃子往遠處縮
        for (let i = 0; i < 5; i++) g.fillRect(4 + i * 7, 6 + i, 4 - (i >> 1), 16 - i * 2);
      } else if (n === 2 || n === 5) {
        // 走廊：透視線
        g.fillRect(0, 21, w, 1);
        for (let i = 0; i < 8; i++) g.fillRect(20 - i * 2, 12 + i, 1, 1), g.fillRect(20 + i * 2, 12 + i, 1, 1);
      } else {
        // 機房：機櫃＋一個人影
        for (let i = 0; i < 4; i++) g.fillRect(4 + i * 9, 5, 6, 14);
      }
      g.fillStyle = '#5fd890';
      if (n === 1) g.fillRect(25, 12, 2, 6); // 櫃子中間站著一個人
      if (n === 6 || n === 3) g.fillRect(17, 14, 2, 5); // 機房裡的人影
      g.fillStyle = '#ff3b30';
      g.fillRect(2, 2, 2, 2);
      g.fillStyle = '#3fae6a';
      for (let i = 0; i < 6; i++) g.fillRect(w - 16 + i * 2 + (i > 1 ? 1 : 0) + (i > 3 ? 1 : 0), h - 4, 1, 2);
      g.fillStyle = 'rgba(0,0,0,0.35)';
      for (let y = 0; y < h; y += 2) g.fillRect(0, y, w, 1);
    });
  }

  /** 檔案室：櫃頂堆紙箱、半開的抽屜、倒在走道的箱子 */
  private dressArchive(r: () => number): void {
    const BOX = 0xa8814f;
    const LID = 0x8e6a3e;
    const DRAWER = 0x4c5356;
    const PAPER = 0xe6e0cc;
    const open = (x: number, z: number) => {
      const c = MAP_7F[z]?.[x] ?? '#';
      return c === '.' || (c >= 'a' && c <= 'z');
    };
    for (const [cx, cz] of this.cellsOf('C')) {
      const x = Math.floor(cx);
      const z = Math.floor(cz);
      if (x > 23) continue;
      // 櫃頂的紙箱（有時疊兩個）
      if (r() < 0.5) {
        const n = r() < 0.3 ? 2 : 1;
        for (let i = 0; i < n; i++) {
          const ox = (r() - 0.5) * 0.3;
          const oz = (r() - 0.5) * 0.3;
          const ry = (r() - 0.5) * 0.5;
          this.propAt(BOX, 0.42, 0.27, 0.32, cx + ox, 2.0 + i * 0.3, cz + oz, ry);
          this.propAt(LID, 0.45, 0.04, 0.35, cx + ox, 2.25 + i * 0.3, cz + oz, ry);
        }
      }
      for (const [fx, fz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        if (!open(x + fx, z + fz)) continue;
        // 半開的抽屜：伸出來，裡面的文件翹起來（其他的面留給「自己打開」的演出）
        if (r() >= 0.14) this.cabinetFaces.push({ x: cx, z: cz, fx, fz });
        else {
          const row = Math.floor(r() * 4);
          const out = 0.2 + r() * 0.2;
          const px = cx + fx * (0.475 + out / 2);
          const pz = cz + fz * (0.475 + out / 2);
          const w = fx ? out : 0.8;
          const d = fx ? 0.8 : out;
          this.propAt(DRAWER, w, 0.42, d, px, row * 0.5 + 0.04, pz);
          this.propAt(PAPER, fx ? out * 0.9 : 0.7, 0.06, fx ? 0.7 : out * 0.9, px, row * 0.5 + 0.46, pz, (r() - 0.5) * 0.2);
        }
      }
    }
    // 倒在走道上的紙箱＋灑出來的文件
    for (const [x, z] of [[1.6, 13.5], [10.4, 15.2], [18.5, 22.6], [6.5, 25.4], [14.6, 19.6], [21.6, 17.3]] as Array<[number, number]>) {
      const ry = r() * Math.PI;
      this.propAt(BOX, 0.42, 0.32, 0.27, x, 0, z, ry);
      this.propAt(LID, 0.45, 0.04, 0.35, x + 0.35, 0, z - 0.2, ry + 0.6);
      for (let i = 0; i < 4; i++) this.propAt(PAPER, 0.21, 0.004, 0.3, x + (r() - 0.5) * 1.1, 0.002 + i * 0.002, z + (r() - 0.5) * 1.1, r() * Math.PI);
    }
  }
}
