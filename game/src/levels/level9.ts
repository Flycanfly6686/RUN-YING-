// 9F 會議室層（循環走廊、會議室 A–D、文件室、大會議室＝頭目林經理、茶水間）
// 圖例見 levels/ascii.ts。s 起點、k/l 打卡鐘、h 碎紙機、i 會議邀請、o/r/q 筆記 4–6、w 人資長（玻璃後）、
// b 林經理、x 往下的樓梯、c 同事、e 業務、f 文件室伏擊、d 會議室 D 的召喚點、a 彈藥、m 販賣機前
import { AsciiLevel } from './ascii';
import { tex, signTexture } from '../textures';

/** 原始地圖（走廊 2 格寬）；實際用的 MAP_9F 由 widen() 把四條走廊各加寬 1 格 */
const BASE_9F = [
  '####################################',
  '#BBB....#..................#....BBB#',
  '#BBBx...#.B......b.......B.#....BBB#',
  '#BBB....#..................#....BBB#',
  '#.......4..................#.......#',
  '#.......4...TTTTTTTTTTTT...#...s...#',
  '#.......#...TTTTTTTTTTTT...#.......#',
  '#.......#..................#.......#',
  '#.......#.B..............B.#.......#',
  '#.......#..................#.......#',
  '#################33###########11####',
  '#..............l..................k#',
  '#..................................#',
  '#..#####.#####GGGGGGG############..#',
  '#..#.........#........#.CCCCCCC.#..#',
  '#..#.c.......#...w....#.........#..#',
  '#..#..TTTTT..#..TTTT..#..f...e.....#',
  '#..#.......c.#........#.....o.h.#..#',
  '#e.#a........#........#CCCC.....#..#',
  '#..##############################..#',
  '#..#..c........r.#........d.....#e.#',
  '#..#.............#.d..........i.#..#',
  '#......TTTTTTT...#...TTTTTTTT...#..#',
  '#..#.............#..............#..#',
  '#..#........c....#..d.........d.#..#',
  '#..#####################22#######..#',
  '#........e.........................#',
  '#..................................#',
  '#############################..#####',
  '##########################B......m.#',
  '##########################........V#',
  '##########################.....q...#',
  '####################################',
];

/**
 * 走廊加寬：在西走廊（第 2 欄）、東走廊（第 33 欄）、北走廊（第 12 列）、南走廊（第 27 列）後面各複製一條。
 * 複製出來的格子不帶標記（小寫字母、販賣機），免得多出重複的東西。
 */
function widen(rows: string[]): string[] {
  const clean = (c: string) => (/[a-zV]/.test(c) ? '.' : c);
  const dupCol = (r: string[], c: number) => r.map((row) => row.slice(0, c + 1) + clean(row[c]) + row.slice(c + 1));
  const dupRow = (r: string[], z: number) => [...r.slice(0, z + 1), r[z].replace(/[a-zV]/g, '.'), ...r.slice(z + 1)];
  let r = dupCol(dupCol(rows, 33), 2);
  r = dupRow(dupRow(r, 27), 12);
  return r;
}
/**
 * 加寬之後再改的格子（座標是加寬後的）：
 * 南走廊的通風管（12,30–31）通到牆裡的藏身處（9–15, 32–33）；西邊兩間辦公室之間塌了一段天花板（10,20）
 */
function extras(rows: string[]): string[] {
  const r = rows.map((row) => row.split(''));
  const set = (x: number, z: number, c: string) => (r[z][x] = c);
  set(12, 30, '=');
  set(12, 31, '=');
  set(12, 29, 'B');
  for (let z = 32; z <= 33; z++) for (let x = 9; x <= 15; x++) set(x, z, '.');
  set(10, 20, '_');
  return r.map((row) => row.join(''));
}
export const MAP_9F = extras(widen(BASE_9F));
/** 舊座標 → 加寬後的座標 */
export const X = (x: number): number => x + (x >= 3 ? 1 : 0) + (x >= 34 ? 1 : 0);
export const Z = (z: number): number => z + (z >= 13 ? 1 : 0) + (z >= 28 ? 1 : 0);
/** 走廊的格子（加寬後的座標） */
export const isCorridor9 = (x: number, z: number): boolean =>
  (z >= 11 && z <= 13) || (z >= 27 && z <= 29) || (x >= 1 && x <= 3 && z > 13 && z < 27) || (x >= 34 && x <= 36 && z > 13 && z < 27);

export class Level9 extends AsciiLevel {
  constructor() {
    super({
      rows: MAP_9F,
      doors: { '1': 'arrive', '2': 'toD', '3': 'toBoss', '4': 'toStairs' },
      floor: tex.carpet,
      tint: 0xa9b4c4,
      floorTint: 0x8d99ad,
      skipLight: isCorridor9,
    });
    // 擺設：會議桌上的筆電、資料、紙杯；文件室地上散落的文件
    this.dressMeetingRoom(909);
    this.paper(([[25.5, 15.5], [28.5, 16.5], [31.5, 15.5], [26.5, 17.5], [30.5, 17.5], [24.5, 18.5]] as Array<[number, number]>).map(([x, z]) => [X(x), Z(z)] as [number, number]), 91);
    this.dirt(30, 99);
    this.sign(signTexture('會議室層'), X(18), 11.5);
    this.stash(9, 32, 15, 33, 909);
    this.flush();
  }
}
