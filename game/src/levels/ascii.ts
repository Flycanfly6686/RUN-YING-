// 用文字畫地圖：每一列是一個 z（從 0 開始往南），每個字元是一格（x 從 0 開始往東）。
//   #  牆        T  會議桌     B  紙箱／矮櫃   C  高檔案櫃   G  玻璃牆
//   S  機櫃      L  置物櫃（躲藏點）         V  販賣機     P  柱子
//   =  通風管（牆裡，離地 1.2 公尺，要蹲著爬）   _  低矮通道（塌下來的天花板底下，要蹲著鑽）
//   T、B 可以跳上去站（桌面 0.75、紙箱 1.0 公尺）
//   1–9 門（由 doors 對應到門的 id）   小寫字母：地板上的標記（位置由樓層程式取用）
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Level, type DoorDef, type Seat } from '../level';
import { tex } from '../textures';
import { CarFrame, type CarSpot } from '../elevatorCar';

export interface AsciiSpec {
  rows: string[];
  /** 門字元 → 門 id */
  doors: Record<string, string>;
  floor: THREE.Texture;
  wall?: THREE.Texture;
  /** 牆與天花板的色調 */
  tint?: number;
  floorTint?: number;
  lightStep?: [number, number];
  /** 這些格子不放預設的天花板燈（樓層自己放） */
  skipLight?: (x: number, z: number) => boolean;
  /** 挑高的區域（x0, z0, x1, z1）：天花板 6 公尺，可以蓋樓中樓 */
  tall?: Array<[number, number, number, number]>;
  /** 到站的電梯要蓋在起點（s）的哪一邊（依序找）；預設北、西、東、南，取最近的 */
  arrival?: Array<'n' | 's' | 'w' | 'e'>;
  /** 不蓋電梯車廂（電梯本身那張地圖） */
  noCars?: boolean;
  /** 另外一台能搭的電梯（1F 大廳 ⇄ B1 貨梯） */
  lift?: CarSpot;
}

const SOLID = 'TBCGSLV';
/** 門的朝向 → 從起點往哪個方向找到的 */
const FACING_TO_DIR = { s: 'n', n: 's', e: 'w', w: 'e' } as const;

export class AsciiLevel extends Level {
  /** 小寫標記的位置（格子中心） */
  readonly marks: Record<string, Array<[number, number]>> = {};
  /** 置物櫃（躲藏點）的位置與開口方向 */
  readonly lockers: Array<{ x: number; z: number; fx: number; fz: number }> = [];
  readonly glassMat = new THREE.MeshLambertMaterial({ color: 0x9fc6d8, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
  readonly serverMat = new THREE.MeshLambertMaterial({ map: tex.server, emissive: 0xffffff, emissiveMap: tex.serverGlow, emissiveIntensity: 1 });

  constructor(protected spec: AsciiSpec) {
    super({ w: Math.max(...spec.rows.map((r) => r.length)), zMin: 0, zMax: spec.rows.length, doors: AsciiLevel.parseDoors(spec) });
    // 自己留一份地圖（電梯門前的箱子會被清掉，不要改到共用的地圖）
    this.spec = { ...spec, rows: [...spec.rows] };
    const rows = this.spec.rows;
    const ch = (x: number, z: number) => rows[z]?.[x] ?? '#';
    this.fillWalls((x, z) => ch(x, z) === '#' || ch(x, z) === ' ' || ch(x, z) === 'P');
    for (let z = 0; z < rows.length; z++)
      for (let x = 0; x < this.W; x++) {
        const c = ch(x, z);
        if (SOLID.includes(c)) this.solid(x, z);
        if (c === 'T') this.setTop(x, z, 0.75);
        if (c === 'B') this.setTop(x, z, 1.0);
        if (c === '=') this.markVent(x, z);
        if (c === '_') this.markLow(x, z);
        if (c >= 'a' && c <= 'z') (this.marks[c] ??= []).push([x + 0.5, z + 0.5]);
      }
    for (const [x0, z0, x1, z1] of spec.tall ?? []) this.markTall(x0, z0, x1, z1);
    // 電梯車廂：過關的（x 旁邊的牆）、到站的（s 旁邊的牆）——要在蓋牆之前把那幾格挖空
    const plan: { exit?: CarSpot; arrival?: CarSpot; lift?: CarSpot } = {};
    if (!spec.noCars) {
      const x = this.marks.x?.[0];
      const ex = x ? this.wallSpots(Math.floor(x[0]), Math.floor(x[1]), 3)[0] : undefined;
      if (ex && this.planCar(ex)) plan.exit = ex;
      const st = this.marks.s?.[0];
      if (st) {
        const order = spec.arrival ?? ['n', 'w', 'e', 's'];
        const cand = this.wallSpots(Math.floor(st[0]), Math.floor(st[1]), 6, order).filter((c) => !spec.arrival || order.includes(FACING_TO_DIR[c.facing]));
        plan.arrival = cand.find((c) => this.planCar(c));
      }
      if (spec.lift && this.planCar(spec.lift)) plan.lift = spec.lift;
      // 電梯門前不要擋東西：門口兩排（左右各多一格）碰到的箱子、櫃子、桌子，整堆清掉
      for (const sp of [plan.exit, plan.arrival, plan.lift]) if (sp) this.clearFront(sp);
    }
    this.buildShell({ floor: spec.floor, wall: spec.wall, lightStep: spec.lightStep, skipLight: spec.skipLight });
    if (spec.tint !== undefined || spec.floorTint !== undefined) {
      this.group.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const m = o.material as THREE.MeshLambertMaterial;
        if (m === this.ceilingLightMat || !m.color) return;
        const isFloor = o.rotation.x === -Math.PI / 2;
        const t = isFloor ? spec.floorTint : spec.tint;
        if (t !== undefined) m.color.setHex(t);
      });
    }
    this.buildFurniture();
    this.buildDoors();
    if (plan.exit) this.exitCar = this.addCar(plan.exit);
    if (plan.arrival) this.arrivalCar = this.addCar(plan.arrival);
    if (plan.lift) this.liftCar = this.addCar(plan.lift);
  }

  /** 清掉電梯門前的傢俱（同一種、連在一起的整堆） */
  private clearFront(sp: CarSpot): void {
    const f = new CarFrame(sp);
    const rows = this.spec.rows;
    const ch = (x: number, z: number) => rows[z]?.[x] ?? '#';
    const set = (x: number, z: number) => {
      rows[z] = rows[z].slice(0, x) + '.' + rows[z].slice(x + 1);
      const i = this.idx(x, z);
      this.cells[i] = 0;
      this.top[i] = 9;
    };
    for (const lz of [0.5, 1.5])
      for (const lx of [-2, -1, 0, 1, 2]) {
        const w = f.toWorld(lx, lz);
        const sx = Math.floor(w.x);
        const sz = Math.floor(w.z);
        const c = ch(sx, sz);
        if (!'BCT'.includes(c) || c === '') continue;
        const stack: Array<[number, number]> = [[sx, sz]];
        while (stack.length) {
          const [x, z] = stack.pop()!;
          if (ch(x, z) !== c) continue;
          set(x, z);
          stack.push([x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]);
        }
      }
  }

  private static parseDoors(spec: AsciiSpec): Record<string, DoorDef> {
    const cellsOf: Record<string, Array<[number, number]>> = {};
    spec.rows.forEach((row, z) => {
      for (let x = 0; x < row.length; x++) {
        const id = spec.doors[row[x]];
        if (id) (cellsOf[id] ??= []).push([x, z]);
      }
    });
    const out: Record<string, DoorDef> = {};
    for (const [id, cells] of Object.entries(cellsOf)) {
      const cx = cells.reduce((s, c) => s + c[0], 0) / cells.length + 0.5;
      const cz = cells.reduce((s, c) => s + c[1], 0) / cells.length + 0.5;
      const alongX = cells.every((c) => c[1] === cells[0][1]) && cells.length > 1;
      out[id] = { id, cells, x: cx, z: cz, alongX };
    }
    return out;
  }

  private ch(x: number, z: number): string {
    return this.spec.rows[z]?.[x] ?? '#';
  }

  /** 朝向最近的走道（用在販賣機、置物櫃） */
  private openSide(x: number, z: number): [number, number] {
    const free = (dx: number, dz: number) => {
      const c = this.ch(x + dx, z + dz);
      return !SOLID.includes(c) && c !== '#' && c !== ' ' && c !== 'P';
    };
    const dirs: Array<[number, number]> = [[0, 1], [0, -1], [1, 0], [-1, 0]];
    // 背靠牆的那一面優先：門朝牆的反方向
    for (const [dx, dz] of dirs) if (free(dx, dz) && this.ch(x - dx, z - dz) === '#') return [dx, dz];
    for (const [dx, dz] of dirs) if (free(dx, dz)) return [dx, dz];
    return [0, 1];
  }

  private buildFurniture(): void {
    const geos: Record<string, THREE.BufferGeometry[]> = { T: [], B: [], C: [], S: [] };
    const add = (k: string, w: number, h: number, d: number, x: number, z: number) => {
      const g = new THREE.BoxGeometry(w, h, d);
      g.translate(x, h / 2, z);
      geos[k].push(g);
    };
    for (let z = 0; z < this.spec.rows.length; z++)
      for (let x = 0; x < this.W; x++) {
        const c = this.ch(x, z);
        const cx = x + 0.5;
        const cz = z + 0.5;
        if (c === 'T') add('T', 1, 0.75, 1, cx, cz);
        else if (c === 'B') add('B', 0.9, 1.0, 0.9, cx, cz);
        else if (c === 'C') add('C', 0.95, 2.0, 0.95, cx, cz);
        else if (c === 'S') add('S', 0.95, 2.3, 0.95, cx, cz);
        else if (c === 'L') {
          const [fx, fz] = this.openSide(x, z);
          // 只有正面（+z，轉向走道）有門，其他面是素面鋼板
          const side = this.lambert(tex.lockerSide);
          const m = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.1, 0.95), [side, side, side, side, this.lambert(tex.locker), side]);
          m.position.set(cx, 1.05, cz);
          m.rotation.y = Math.atan2(fx, fz);
          this.group.add(m);
          this.lockers.push({ x: cx, z: cz, fx, fz });
        } else if (c === 'G') {
          // 玻璃：依相鄰的玻璃決定方向
          const horiz = this.ch(x - 1, z) === 'G' || this.ch(x + 1, z) === 'G' || this.ch(x - 1, z) === '#' || this.ch(x + 1, z) === '#';
          const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 2.6), this.glassMat);
          m.position.set(cx, 1.3, cz);
          if (!horiz) m.rotation.y = Math.PI / 2;
          this.group.add(m);
          const frame = new THREE.Mesh(new THREE.BoxGeometry(horiz ? 1 : 0.1, 0.8, horiz ? 0.1 : 1), this.lambert(tex.partition));
          frame.position.set(cx, 0.4, cz);
          this.group.add(frame);
        } else if (c === 'V') {
          const [fx, fz] = this.openSide(x, z);
          const m = this.box(tex.vending, 0.9, 1.9, 0.9, cx, cz);
          m.material = new THREE.MeshLambertMaterial({ map: tex.vending, emissive: 0xffffff, emissiveMap: tex.vendingGlow, emissiveIntensity: 0.8 });
          m.rotation.y = Math.atan2(fx, fz);
        }
      }
    const mats: Record<string, THREE.Material> = {
      T: this.lambert(tex.desk),
      B: this.lambert(tex.box),
      C: this.lambert(tex.cabinet),
      S: this.serverMat,
    };
    for (const [k, list] of Object.entries(geos)) if (list.length) this.group.add(new THREE.Mesh(mergeGeometries(list), mats[k]));
  }

  // ───────────────────── 擺設 ─────────────────────
  private open(x: number, z: number): boolean {
    const c = this.ch(x, z);
    return c === '.' || (c >= 'a' && c <= 'z');
  }

  /** 桌子（T）旁邊是走道的地方就是一個座位：北側的人面向南、南側的人面向北 */
  tableSeats(): Seat[] {
    const out: Seat[] = [];
    for (let z = 0; z < this.spec.rows.length; z++)
      for (let x = 0; x < this.W; x++) {
        if (this.ch(x, z) !== 'T') continue;
        if (this.open(x, z - 1)) out.push({ x: x + 0.5, z: z - 0.5, dir: 1, monitorZ: z + 0.55 });
        if (this.open(x, z + 1)) out.push({ x: x + 0.5, z: z + 1.5, dir: -1, monitorZ: z + 0.45 });
      }
    return out;
  }

  /** 每組桌子的中心（相連的 T） */
  tableCenters(): Array<[number, number]> {
    const seen = new Set<string>();
    const out: Array<[number, number]> = [];
    for (let z = 0; z < this.spec.rows.length; z++)
      for (let x = 0; x < this.W; x++) {
        if (this.ch(x, z) !== 'T' || seen.has(`${x},${z}`)) continue;
        const stack: Array<[number, number]> = [[x, z]];
        let sx = 0;
        let sz = 0;
        let n = 0;
        while (stack.length) {
          const [a, b] = stack.pop()!;
          const k = `${a},${b}`;
          if (seen.has(k) || this.ch(a, b) !== 'T') continue;
          seen.add(k);
          sx += a + 0.5;
          sz += b + 0.5;
          n++;
          stack.push([a + 1, b], [a - 1, b], [a, b + 1], [a, b - 1]);
        }
        out.push([sx / n, sz / n]);
      }
    return out;
  }

  /** 某個字元的所有格子中心 */
  cellsOf(c: string): Array<[number, number]> {
    const out: Array<[number, number]> = [];
    for (let z = 0; z < this.spec.rows.length; z++) for (let x = 0; x < this.W; x++) if (this.ch(x, z) === c) out.push([x + 0.5, z + 0.5]);
    return out;
  }

  /** 走道上的髒污：在空地上隨機撒 */
  dirt(count: number, seed: number): void {
    let st = seed;
    const r = () => {
      st = (st * 16807) % 2147483647;
      return (st - 1) / 2147483646;
    };
    const list: Array<[number, number, number]> = [];
    for (let i = 0; i < count * 4 && list.length < count; i++) {
      const x = 1 + r() * (this.W - 2);
      const z = 1 + r() * (this.spec.rows.length - 2);
      if (this.open(Math.floor(x), Math.floor(z))) list.push([x, z, 0.35 + r() * 0.7]);
    }
    this.stains(list);
  }

  /** 辦公桌：椅子、螢幕、個人物品（12F 那一套） */
  dressOffice(seed: number, filter?: (s: Seat) => boolean): void {
    const seats = this.tableSeats().filter((s) => !filter || filter(s));
    this.seatFurniture(seats, true);
    this.dressDesks(seats, seed);
  }

  /** 會議桌：椅子＋筆電、資料、紙杯、投影機 */
  dressMeetingRoom(seed: number, inside?: (x: number, z: number) => boolean): void {
    const seats = this.tableSeats().filter((s) => !inside || inside(s.x, s.z));
    this.seatFurniture(seats, false);
    this.dressMeeting(seats, seed, this.tableCenters().filter(([x, z]) => !inside || inside(x, z)));
  }

  /** 盆栽：花盆＋兩片交叉的葉子 */
  protected pottedPlant(x: number, z: number): void {
    this.box(tex.pot, 0.5, 0.45, 0.5, x, z);
    const mat = new THREE.MeshLambertMaterial({ map: tex.plant, alphaTest: 0.5, side: THREE.DoubleSide });
    for (const r of [Math.PI / 4, -Math.PI / 4]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.2), mat);
      m.position.set(x, 1.05, z);
      m.rotation.y = r;
      this.group.add(m);
    }
  }

  sign(t: THREE.Texture, x: number, z: number, rotY = 0): void {
    this.hangingSign(t, x, z, rotY);
  }
  paper(list: Array<[number, number]>, seed: number): void {
    this.scatterPapers(list, seed);
  }
  propAt(color: number, w: number, h: number, d: number, x: number, y: number, z: number, rotY = 0): void {
    this.prop(color, w, h, d, x, y, z, rotY);
  }
  /** 出口（標記 x）：找最近的牆，放過關用的電梯門 */
  private exitBuilt = false;
  private buildExitElevator(): void {
    if (this.exitBuilt) return;
    this.exitBuilt = true;
    if (this.exitCar) return;
    const m = this.marks.x?.[0];
    if (!m) return;
    const cx = Math.floor(m[0]);
    const cz = Math.floor(m[1]);
    const wall = (x: number, z: number) => this.inside(x, z) && this.cells[this.idx(x, z)] === 1 && !this.isDoorCell(x, z);
    for (let r = 1; r <= 3; r++)
      for (const [dx, dz, f] of [[0, -1, 's'], [0, 1, 'n'], [-1, 0, 'e'], [1, 0, 'w']] as const) {
        if (!wall(cx + dx * r, cz + dz * r)) continue;
        // 牆面（貼著空地那一面）
        const wx = dx === 0 ? cx + 0.5 : dx < 0 ? cx - r + 1 : cx + r;
        const wz = dz === 0 ? cz + 0.5 : dz < 0 ? cz - r + 1 : cz + r;
        this.elevatorDoor(wx, wz, f);
        return;
      }
  }

  flush(): void {
    this.buildExitElevator();
    this.flushProps();
    // 通風管、塌掉的天花板最後才蓋：樓層自己標的傢俱（床等）都已經標好了
    if (!this.ventsBuilt) {
      this.ventsBuilt = true;
      this.buildVents();
      this.buildLowPassages();
    }
  }
  private ventsBuilt = false;


  /** 標記位置（第 i 個） */
  mark(c: string, i = 0): [number, number] {
    const m = this.marks[c]?.[i];
    if (!m) throw new Error(`map mark '${c}' #${i} missing`);
    return m;
  }

  /** 在牆上掛打卡鐘：自動找靠牆的一側 */
  clockAt(x: number, z: number): void {
    const cx = Math.floor(x);
    const cz = Math.floor(z);
    // 旁邊沒有牆（地圖上標在房間中間）：往四個方向找最近的牆掛上去，
    // 標記也一起搬過去（打卡的互動位置跟著鐘走，不會出現「看不到鐘卻能打卡」）
    for (let r = 1; r <= 4; r++)
      for (const [dx, dz, f] of [[0, -1, 's'], [0, 1, 'n'], [-1, 0, 'e'], [1, 0, 'w']] as const) {
        let clear = true;
        for (let k = 1; k < r; k++) if (this.cells[this.idx(cx + dx * k, cz + dz * k)] !== 0) clear = false;
        if (!clear || this.cells[this.idx(cx + dx * r, cz + dz * r)] !== 1) continue;
        const ax = cx + dx * (r - 1);
        const az = cz + dz * (r - 1);
        this.clockMesh(ax + 0.5 + dx * 0.4, az + 0.5 + dz * 0.4, f);
        if (r > 1)
          for (const list of Object.values(this.marks))
            for (const m of list) if (m[0] === x && m[1] === z) [m[0], m[1]] = [ax + 0.5, az + 0.5];
        return;
      }
    console.warn(`clockAt: (${x}, ${z}) 附近沒有牆可以掛打卡鐘`);
  }

  /** 牆上的平面（自動找靠牆方向）：白板、海報、投影 */
  onWall(t: THREE.Texture | THREE.Material, w: number, h: number, x: number, z: number, y = 1.5): THREE.Mesh | null {
    const cx = Math.floor(x);
    const cz = Math.floor(z);
    for (const [dx, dz, f] of [[0, -1, 's'], [0, 1, 'n'], [-1, 0, 'e'], [1, 0, 'w']] as const) {
      if (this.cells[this.idx(cx + dx, cz + dz)] !== 1) continue;
      return this.wallPlane(t, w, h, cx + 0.5 + dx * 0.49, y, cz + 0.5 + dz * 0.49, f);
    }
    return null;
  }

  exitAt(x: number, z: number): void {
    const m = this.onWall(this.exitSignMat, 0.8, 0.3, x, z, 2.65);
    void m;
  }
}
