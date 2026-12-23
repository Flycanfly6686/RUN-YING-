// 7F 檔案室／機房：沒有燈。s 起點、k/l 打卡鐘、m 販賣機前、f 歸檔者、i 門禁卡、d 拿卡後的伏擊點、
// z IT 阿哲、o/r/q 筆記 7–9、x 往下的樓梯、e 業務、a 彈藥
import { AsciiLevel } from './ascii';
import { tex, signTexture } from '../textures';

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
  constructor() {
    super({
      rows: MAP_7F,
      doors: { '1': 'arrive', '2': 'server', '3': 'toStairs' },
      floor: tex.lino,
      tint: 0x7f8a84,
      floorTint: 0x6f7a72,
    });
    // 擺設：檔案櫃之間散落的文件、機房地上的電線、阿哲的桌子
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
