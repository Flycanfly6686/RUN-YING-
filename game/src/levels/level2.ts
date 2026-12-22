// 2F 執行長室：s 起點、k/l 打卡鐘、m 販賣機前、c AI 分身、e 業務、f 歸檔者、o/r/q 筆記 13–15、
// b 執行長、d 分身召喚點、t 碳粉匣、h 人資長進場點、x 往 1F 的樓梯、a 彈藥
import * as THREE from 'three';
import { AsciiLevel } from './ascii';
import { tex, signTexture } from '../textures';
import {
  kpiTex, portraitTex, portraitPossessed, portraitEyeGlow, portraitEmpty, plaqueTex, wallTitleTex,
  bookshelfTex, windowTex, runnerTex, rugTex, cloneBoardTex, boardSlideTex,
} from '../ceo';

/** 祕書桌上的電話 */
export const PHONE: [number, number] = [4.9, 13.4];

export const MAP_2F = [
  '####################################',
  '#B....#S.........S#.......#.k.....B#',
  '#.....#S.c.....c.S#...o...#........#',
  '#..s..#.....c.....#..TTT..#......mV#',
  '#.....#...c.......#.......#....a...#',
  '#.....#...........#.f.....#........#',
  '###.########.#########.#######.#####',
  '#..................................#',
  '#.......f.........e................#',
  '#.............................e....#',
  '######.#############################',
  '#............#.....................#',
  '#.....r......#.d........h........d.#',
  '#...TTTTT....#.....................#',
  '#............2.....................#',
  '#............2....P...........P....#',
  '#.l........c.#.....................#',
  '#............#.....................#',
  '##############.....................#',
  '#............#..t.......P.......t..#',
  '#............#...........b.........#',
  '#............#.....................#',
  '#............#.....................#',
  '#............#.....................#',
  '#............3....P...........P....#',
  '#............3.....................#',
  '#...x........#................q....#',
  '#BBB.........#.d............TTTTTd.#',
  '#BBB.........#.....................#',
  '####################################',
];

export class Level2 extends AsciiLevel {
  /** 員工之牆（頭目第二階段時被附身） */
  readonly portraits: THREE.MeshLambertMaterial[] = [];
  readonly kpiMat = new THREE.MeshLambertMaterial({ map: kpiTex, emissive: 0xffffff, emissiveMap: kpiTex, emissiveIntensity: 0.95 });
  readonly phoneLed: THREE.Mesh;

  constructor() {
    super({
      rows: MAP_2F,
      doors: { '2': 'arena', '3': 'toLobby' },
      floor: tex.carpet,
      tint: 0x8a5a5a,
      floorTint: 0x6a3a3e,
    });
    // 會議室（只有右上那間）
    this.dressMeetingRoom(202, (x, z) => x > 18 && x < 26 && z < 6);
    this.wallPlane(this.glowMat(boardSlideTex, 0.7), 2.6, 1.46, 22.5, 1.6, 1.02, 's');
    this.reserve(21, 1, 24, 1);
    this.pantry();
    this.cloneRoom();
    this.secretary();
    this.phoneLed = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.012, 0.03), new THREE.MeshBasicMaterial({ color: 0x401010 }));
    this.phoneLed.position.set(PHONE[0] + 0.07, 0.83, PHONE[1] - 0.05);
    this.group.add(this.phoneLed);
    this.ceoOffice();
    this.dirt(14, 21);
    this.sign(signTexture('執行長室'), 11.6, 15, Math.PI / 2);
    this.flush();
  }

  /** 這些格子的牆不要再掛壁畫 */
  private reserve(x0: number, z0: number, x1: number, z1: number): void {
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) this.wallUsed.add(`${x},${z}`);
  }

  private pottedPlant(x: number, z: number): void {
    this.box(tex.pot, 0.5, 0.45, 0.5, x, z);
    const mat = new THREE.MeshLambertMaterial({ map: tex.plant, alphaTest: 0.5, side: THREE.DoubleSide });
    for (const r of [Math.PI / 4, -Math.PI / 4]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.2), mat);
      m.position.set(x, 1.05, z);
      m.rotation.y = r;
      this.group.add(m);
    }
  }

  /** 平鋪在地上的地毯（沿 x 或沿 z） */
  private runner(x: number, z: number, len: number, alongX: boolean): void {
    const t = runnerTex.clone();
    t.repeat.set(len, 1);
    t.needsUpdate = true;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.9), this.lambert(t));
    m.rotation.set(-Math.PI / 2, 0, alongX ? 0 : Math.PI / 2);
    m.position.set(alongX ? x + len / 2 : x, 0.007, alongX ? z : z + len / 2);
    this.group.add(m);
  }

  /** 茶水間：吧台、咖啡機、一排寫著名字的馬克杯 */
  private pantry(): void {
    this.box(tex.counter, 4, 0.9, 0.7, 32, 1.36);
    this.solid(30, 1, 33, 1);
    this.prop(0x1a1a1e, 0.38, 0.46, 0.34, 30.6, 0.9, 1.3);
    this.prop(0x3a3a40, 0.3, 0.06, 0.1, 30.6, 1.2, 1.5);
    this.prop(0x4dff88, 0.04, 0.02, 0.01, 30.5, 1.26, 1.47);
    for (let i = 0; i < 8; i++) {
      const x = 31.2 + i * 0.3;
      this.prop(i === 7 ? 0xe02020 : 0xf2f0e6, 0.09, 0.11, 0.09, x, 0.9, 1.25 + (i % 2) * 0.12);
      this.prop(0x3fb36a, 0.092, 0.03, 0.092, x, 0.94, 1.25 + (i % 2) * 0.12);
    }
    this.prop(0xd8d0c0, 0.3, 0.12, 0.22, 33.5, 0.9, 1.4); // 餅乾盒
    this.reserve(30, 2, 33, 2);
  }

  /** AI 分身室：天花板垂下來的線接在每個分身的頭上、地上的線接回機櫃 */
  private cloneRoom(): void {
    this.wallPlane(this.lambert(cloneBoardTex), 2.4, 1.5, 12.5, 1.6, 1.02, 's');
    this.reserve(11, 1, 14, 1);
    for (const [x, z] of this.marks.c ?? []) {
      if (z > 6) continue;
      for (let k = 0; k < 3; k++) {
        const ox = (k - 1) * 0.07;
        const top = 1.78 + k * 0.05;
        this.prop(0x101014, 0.025, 3 - top, 0.025, x + ox, top, z + (k === 1 ? 0.05 : 0));
      }
      this.prop(0x4dff88, 0.09, 0.03, 0.09, x, 1.76, z);
      // 地上的線：從機櫃拉過來
      const sx = x < 12.5 ? 8 : 17;
      const len = Math.abs(x - sx);
      this.prop(0x141418, len, 0.02, 0.05, (x + sx) / 2, 0, z + 0.3);
      this.prop(0x1a2a1a, len, 0.02, 0.04, (x + sx) / 2, 0, z + 0.42);
    }
  }

  /** 祕書室：祕書的座位、電話、訪客椅 */
  private secretary(): void {
    this.dressOffice(205, (s) => s.dir === 1 && s.x === 6.5 && s.z < 13);
    const [px, pz] = PHONE;
    this.prop(0x1a1a1e, 0.22, 0.07, 0.18, px, 0.75, pz);
    this.prop(0x2a2a30, 0.22, 0.05, 0.06, px, 0.82, pz + 0.05);
    for (let i = 0; i < 4; i++) this.prop([0x1f3f8f, 0x8a1a1a, 0x1f3f8f, 0xd8c040][i], 0.08, 0.3, 0.24, 7.8 + i * 0.09, 0.75, 13.6);
    this.prop(0xeeeee8, 0.3, 0.12, 0.22, 8.4, 0.75, 13.5);
    this.seatFurniture(
      [8.5, 9.5, 10.5].map((x) => ({ x, z: 17.35, dir: -1 as const, monitorZ: 0 })),
      false,
    );
    this.pottedPlant(1.5, 11.5);
  }

  /** 執行長室：KPI 大螢幕、員工之牆、書櫃、落地窗、地毯、沙發 */
  private ceoOffice(): void {
    // KPI 大螢幕（北牆）
    this.prop(0x0c0c10, 5.0, 2.8, 0.06, 24.5, 0.2, 11.03);
    this.wallPlane(this.kpiMat, 4.8, 2.6, 24.5, 1.6, 11.07, 's');
    this.reserve(21, 11, 28, 11);

    // 員工之牆（西牆）：14 張照片＋小穎的空框（5×3，最後一格＝右下）
    // 站在牆前面（面向西）時，左邊是南（z 大）、右邊是北
    let i = 0;
    for (let row = 0; row < 3; row++)
      for (let col = 0; col < 5; col++) {
        const z = 22.4 - col * 1.2;
        const y = 2.3 - row * 0.74;
        const empty = i === 14;
        const mat = empty
          ? this.lambert(portraitEmpty)
          : new THREE.MeshLambertMaterial({ map: portraitTex[i], emissive: 0xffffff, emissiveMap: portraitEyeGlow, emissiveIntensity: 0 });
        if (!empty) this.portraits.push(mat);
        this.wallPlane(mat, 0.56, 0.68, 14.02, y, z, 'e');
        if (empty) this.wallPlane(plaqueTex, 0.64, 0.16, 14.025, y - 0.46, z, 'e');
        i++;
      }
    this.wallPlane(wallTitleTex, 1.9, 0.3, 14.02, 2.82, 20, 'e');
    this.reserve(14, 16, 14, 23);

    // 書櫃（東牆）＋中間兩盆盆栽
    for (const z0 of [13, 22])
      for (let z = z0; z < z0 + 5; z++) {
        this.box(bookshelfTex, 0.5, 2.3, 1, 34.72, z + 0.5);
        this.solid(34, z);
      }
    this.pottedPlant(34.5, 18.6);
    this.pottedPlant(34.5, 20.4);
    this.solid(34, 18, 34, 20);
    this.reserve(33, 13, 33, 26);

    // 落地窗（南牆，執行長桌後面）
    this.wallPlane(this.glowMat(windowTex, 0.55), 6.2, 2.3, 30.5, 1.45, 28.98, 'n');
    this.prop(0x1a1a1e, 6.4, 0.08, 0.12, 30.5, 0.25, 28.92);
    this.reserve(27, 28, 33, 28);

    // 執行長桌：深色木頭桌面、擋板、檯燈、名牌、皮椅
    this.prop(0x3a2214, 5.1, 0.04, 1.1, 30.5, 0.73, 27.5);
    this.prop(0x2e1a10, 5.0, 0.68, 0.04, 30.5, 0.04, 26.97);
    this.prop(0x1a3a2a, 1.1, 0.01, 0.55, 30.5, 0.77, 27.6); // 桌墊
    this.prop(0xd8b040, 0.5, 0.1, 0.06, 30.5, 0.77, 27.12); // 名牌
    this.prop(0x2a1a10, 0.46, 0.06, 0.03, 30.5, 0.79, 27.09);
    this.prop(0x1a1a1e, 0.18, 0.03, 0.18, 28.4, 0.77, 27.5); // 檯燈
    this.prop(0x1a1a1e, 0.03, 0.42, 0.03, 28.4, 0.8, 27.5);
    this.prop(0x2a5a3a, 0.3, 0.14, 0.22, 28.4, 1.18, 27.42);
    this.prop(0xfff0c0, 0.26, 0.01, 0.18, 28.4, 1.17, 27.42);
    this.prop(0x2a2c32, 0.36, 0.02, 0.26, 32.6, 0.77, 27.6); // 闔上的筆電
    this.prop(0xeeeee8, 0.21, 0.02, 0.29, 31.5, 0.77, 27.3); // （信放在這）
    // 皮椅：背對窗戶
    this.prop(0x1a0e0a, 0.7, 0.12, 0.62, 30.5, 0.42, 28.35);
    this.prop(0x1a0e0a, 0.7, 1.0, 0.14, 30.5, 0.54, 28.68);
    this.prop(0x24140e, 0.1, 0.3, 0.55, 30.12, 0.54, 28.35);
    this.prop(0x24140e, 0.1, 0.3, 0.55, 30.88, 0.54, 28.35);
    this.prop(0x2a2a2e, 0.08, 0.42, 0.08, 30.5, 0, 28.35);
    this.prop(0x2a2a2e, 0.6, 0.04, 0.6, 30.5, 0, 28.35);
    this.solid(30, 28);
    // 地毯
    const rt = new THREE.Mesh(new THREE.PlaneGeometry(7, 4.4), this.lambert(rugTex));
    rt.rotation.x = -Math.PI / 2;
    rt.position.set(30.5, 0.006, 26.6);
    this.group.add(rt);
    this.runner(14, 14.5, 13, true);
    this.runner(27, 15, 9.4, false);

    // 沙發區（西南角）
    this.prop(0x1a1414, 3.6, 0.42, 0.8, 19, 0, 28.5);
    this.prop(0x1a1414, 3.6, 0.5, 0.2, 19, 0.42, 28.85);
    this.prop(0x241a18, 0.2, 0.6, 0.8, 17.1, 0, 28.5);
    this.prop(0x241a18, 0.2, 0.6, 0.8, 20.9, 0, 28.5);
    this.solid(17, 28, 20, 28);
    this.prop(0x2a1a10, 1.6, 0.04, 0.7, 19, 0.36, 27.35); // 茶几
    for (const x of [18.4, 19.6]) this.prop(0x1a1a1e, 0.06, 0.36, 0.06, x, 0, 27.35);
    this.prop(0xd8d0c0, 0.28, 0.02, 0.36, 18.6, 0.4, 27.3, 0.3); // 雜誌
    this.prop(0xc04040, 0.28, 0.01, 0.36, 18.65, 0.42, 27.32, 0.5);
    this.prop(0xc8a050, 0.07, 0.08, 0.07, 19.5, 0.4, 27.3); // 威士忌
    this.prop(0xc8a050, 0.07, 0.08, 0.07, 19.7, 0.4, 27.45);
    this.prop(0x2a4a2a, 0.09, 0.26, 0.09, 19.9, 0.4, 27.2);
    this.solid(18, 27, 19, 27);
    this.pottedPlant(14.6, 28.4);
    this.solid(14, 28);
    this.reserve(16, 28, 21, 28);

    // 獎盃
    for (const x of [29.2, 31.8]) {
      this.prop(0xd8b040, 0.12, 0.05, 0.12, x, 0.77, 27.3);
      this.prop(0xe8c850, 0.06, 0.18, 0.06, x, 0.82, 27.3);
      this.prop(0xf0d860, 0.14, 0.06, 0.08, x, 1.0, 27.3);
    }
  }

  /** 頭目第二階段：照片裡的人被附身 */
  possessPortraits(on: boolean): void {
    this.portraits.forEach((m, i) => {
      m.map = on ? portraitPossessed[i] : portraitTex[i];
      m.emissiveIntensity = on ? 1 : 0;
      m.needsUpdate = true;
    });
  }
}
