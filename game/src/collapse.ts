// 突然倒塌：天花板先嘎吱響、裂開、掉灰，接著整片砸下來。
//   rubble：碎石堆（跳得上去、敵人過不去）
//   low   ：整片天花板塌到半空（要蹲著從底下鑽）
//   block ：堵死
// 可以給好幾個候選位置：觸發時挑玩家前方、看得到的那一個。
// 塌過的地方記在 flags（collapse_<樓層>_<id>、collapse_<樓層>_<id>_r<候選>），讀檔、重來都還是塌的。
import * as THREE from 'three';
import { canvasTexture, tex } from './textures';
import { LOW_CEIL, RUBBLE_TOP, WALL_H, type Level } from './level';
import { sfx } from './audio';
import { settings } from './settings';
import { jolt } from './postfx';
import type { Enemy } from './enemy';

export type CollapseKind = 'rubble' | 'low' | 'block';
/** 格子範圍 [x0, z0, x1, z1]（含） */
export type CellRect = [number, number, number, number];

export interface CollapseSpec {
  id: string;
  kind: CollapseKind;
  /** 候選位置：觸發時挑玩家前方、看得到的那一個 */
  regions: CellRect[];
  /** 玩家走進任一個範圍就觸發 */
  zones: CellRect[];
  /** 預警秒數（嘎吱響、裂縫、掉灰） */
  warn?: number;
  /** 觸發時小穎的反應 */
  line?: string;
  /** 聲音會把人資長引過來 */
  noise?: boolean;
}

export interface CollapseHost {
  readonly scene: THREE.Scene;
  readonly camera: THREE.Camera;
  readonly level: Level;
  readonly enemies: Enemy[];
  readonly player: { x: number; z: number; y: number; shake: number; crouching: boolean };
  floor(): number;
  flags(): Record<string, boolean>;
  hurt(n: number, cause: string): void;
  crush(e: Enemy): void;
  say(text: string): void;
  hint(text: string): void;
  noise(x: number, z: number, range: number): void;
  touch: boolean;
}

const G = 15;

/** 可重現的亂數：同一個倒塌每次（讀檔後）長得一樣 */
function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

function hashStr(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

interface Mats {
  concrete: THREE.Material;
  tile: THREE.Material;
  metal: THREE.Material;
  rust: THREE.Material;
  fixture: THREE.Material;
  tubeDead: THREE.Material;
  glass: THREE.Material;
  cables: THREE.Material[];
  dust: THREE.PointsMaterial;
}

let mats: Mats | null = null;
function materials(): Mats {
  if (mats) return mats;
  const concrete = canvasTexture(16, 16, (g, w, h) => {
    g.fillStyle = '#77736b';
    g.fillRect(0, 0, w, h);
    const r = rng(7);
    const cs = ['#6a665f', '#85817a', '#5d5a54', '#8e8a82'];
    for (let i = 0; i < 70; i++) {
      g.fillStyle = cs[Math.floor(r() * cs.length)];
      g.fillRect(Math.floor(r() * w), Math.floor(r() * h), 1, 1);
    }
    g.fillStyle = '#4a4742';
    g.fillRect(3, 0, 1, 5);
    g.fillRect(4, 5, 1, 4);
    g.fillRect(10, 8, 4, 1);
    g.fillRect(13, 9, 1, 3);
  });
  mats = {
    concrete: new THREE.MeshLambertMaterial({ map: concrete }),
    tile: new THREE.MeshLambertMaterial({ map: tex.ceiling }),
    metal: new THREE.MeshLambertMaterial({ color: 0x3b3e44 }),
    rust: new THREE.MeshLambertMaterial({ color: 0x5a3a26 }),
    fixture: new THREE.MeshLambertMaterial({ color: 0xd8d8d0 }),
    tubeDead: new THREE.MeshLambertMaterial({ color: 0x8c9692 }),
    glass: new THREE.MeshLambertMaterial({ color: 0xcfe0e6, emissive: 0x1c262c }),
    cables: [0x161616, 0x2c2a26, 0x7a1d1d, 0xb59a3a].map((c) => new THREE.MeshLambertMaterial({ color: c })),
    dust: new THREE.PointsMaterial({ color: 0xb8b2a4, size: 0.04, sizeAttenuation: true, transparent: true, opacity: 0.9, depthWrite: false }),
  };
  return mats;
}

interface Piece {
  obj: THREE.Object3D;
  from: THREE.Vector3;
  to: THREE.Vector3;
  q0: THREE.Quaternion;
  q1: THREE.Quaternion;
  delay: number;
  fall: number;
  bounce: number;
  big: boolean;
  landed: boolean;
}

interface Dangler {
  pivot: THREE.Object3D;
  phase: number;
  amp: number;
  speed: number;
  /** 吊著的日光燈管（會一閃一閃） */
  tube?: THREE.MeshBasicMaterial;
  flickT?: number;
}

interface Cloud {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  vx: number;
  vz: number;
  t: number;
  life: number;
  s0: number;
}

/** 一個倒塌現場 */
class Site {
  readonly group = new THREE.Group();
  phase: 'warn' | 'fall' | 'done' = 'warn';
  private t = 0;
  private readonly pieces: Piece[] = [];
  private readonly danglers: Dangler[] = [];
  private readonly clouds: Cloud[] = [];
  private readonly r: () => number;
  /** 世界座標的範圍 */
  readonly X0: number;
  readonly X1: number;
  readonly Z0: number;
  readonly Z1: number;
  readonly cx: number;
  readonly cz: number;
  private readonly ceilY = WALL_H;
  private readonly warn: number;
  // 天花板的裂縫／破洞（一張貼在天花板下面的透明貼圖）
  private holeG: CanvasRenderingContext2D | null = null;
  private holeTex: THREE.CanvasTexture | null = null;
  private holeW = 0;
  private holeH = 0;
  private cracks: Array<Array<[number, number]>> = [];
  private crackStep = -1;
  private dust: { pts: THREE.Points; pos: Float32Array; vel: Float32Array } | null = null;
  private impacted = false;
  private lastTick = 0;
  private hinted = false;

  constructor(
    private readonly host: CollapseHost,
    private readonly owner: Collapses,
    private readonly spec: CollapseSpec,
    readonly rect: CellRect,
    seed: number,
  ) {
    this.r = rng(seed);
    const [x0, z0, x1, z1] = rect;
    this.X0 = x0;
    this.Z0 = z0;
    this.X1 = x1 + 1;
    this.Z1 = z1 + 1;
    this.cx = (this.X0 + this.X1) / 2;
    this.cz = (this.Z0 + this.Z1) / 2;
    this.warn = spec.warn ?? 1.3;
    host.scene.add(this.group);
    this.makeHole();
    this.makePieces();
    this.makeDanglers();
  }

  // ───────────────────── 建模 ─────────────────────

  private makeHole(): void {
    const PX = 16;
    const w = this.X1 - this.X0;
    const d = this.Z1 - this.Z0;
    const W = (w + 2) * PX;
    const H = (d + 2) * PX;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const g = canvas.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    const t = new THREE.CanvasTexture(canvas);
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    t.colorSpace = THREE.SRGBColorSpace;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(w + 2, d + 2), new THREE.MeshLambertMaterial({ map: t, alphaTest: 0.5 }));
    plane.rotation.x = Math.PI / 2;
    plane.position.set(this.cx, this.ceilY - 0.02, this.cz);
    this.group.add(plane);
    this.holeG = g;
    this.holeTex = t;
    this.holeW = W;
    this.holeH = H;
    // 裂縫：從洞的邊緣往外長，洞裡也有幾條橫過去
    const r = this.r;
    const x0 = PX;
    const y0 = PX;
    const x1 = PX + w * PX;
    const y1 = PX + d * PX;
    const n = 6 + w * d * 2;
    for (let i = 0; i < n; i++) {
      const side = Math.floor(r() * 4);
      let x = side < 2 ? x0 + r() * (x1 - x0) : side === 2 ? x0 : x1;
      let y = side >= 2 ? y0 + r() * (y1 - y0) : side === 0 ? y0 : y1;
      let a = side === 0 ? -Math.PI / 2 : side === 1 ? Math.PI / 2 : side === 2 ? Math.PI : 0;
      // 一半往洞裡長
      if (i % 2) a += Math.PI;
      a += (r() - 0.5) * 1.2;
      const pts: Array<[number, number]> = [[Math.round(x), Math.round(y)]];
      const len = 8 + Math.floor(r() * (i % 2 ? 16 : 22));
      for (let k = 0; k < len; k++) {
        a += (r() - 0.5) * 0.9;
        x += Math.cos(a) * 1.6;
        y += Math.sin(a) * 1.6;
        if (x < 1 || y < 1 || x > W - 2 || y > H - 2) break;
        pts.push([Math.round(x), Math.round(y)]);
      }
      this.cracks.push(pts);
    }
  }

  /** 裂縫畫到 frac（0–1） */
  private drawCracks(frac: number): void {
    const g = this.holeG;
    if (!g || !this.holeTex) return;
    const step = Math.min(10, Math.floor(frac * 10));
    if (step === this.crackStep) return;
    this.crackStep = step;
    g.fillStyle = '#3a3830';
    for (const pts of this.cracks) {
      const m = Math.ceil(pts.length * (step / 10));
      for (let i = 1; i < m; i++) this.line(g, pts[i - 1], pts[i]);
    }
    this.holeTex.needsUpdate = true;
  }

  private line(g: CanvasRenderingContext2D, a: [number, number], b: [number, number]): void {
    const n = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), 1);
    for (let i = 0; i <= n; i++) g.fillRect(Math.round(a[0] + ((b[0] - a[0]) * i) / n), Math.round(a[1] + ((b[1] - a[1]) * i) / n), 1, 1);
  }

  /** 天花板破一個大洞：裡面黑漆漆，看得到鋼樑、管線；邊緣是碎掉的天花板和水漬 */
  private drawHole(): void {
    const g = this.holeG;
    if (!g || !this.holeTex) return;
    this.drawCracks(1);
    const r = this.r;
    const PX = 16;
    const W = this.holeW;
    const H = this.holeH;
    const x0 = PX;
    const y0 = PX;
    const x1 = W - PX;
    const y1 = H - PX;
    // 參差不齊的邊：每條邊各自亂走
    const walk = (n: number): number[] => {
      const out: number[] = [];
      let v = 0;
      for (let i = 0; i < n; i++) {
        v = Math.max(-3, Math.min(5, v + Math.round((r() - 0.5) * 3)));
        out.push(v);
      }
      return out;
    };
    const top = walk(W);
    const bot = walk(W);
    const left = walk(H);
    const right = walk(H);
    const inside = (x: number, y: number): boolean => x >= x0 + left[y] && x < x1 - right[y] && y >= y0 + top[x] && y < y1 - bot[x];
    // 水漬（洞的四周）
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        if (inside(x, y)) continue;
        const dx = Math.max(x0 - x, 0, x - x1);
        const dy = Math.max(y0 - y, 0, y - y1);
        const dd = Math.hypot(dx, dy);
        if (dd < 9 && r() < 0.22 * (1 - dd / 9)) {
          g.fillStyle = r() < 0.5 ? '#5b4a33' : '#4a3d2b';
          g.fillRect(x, y, 1, 1);
        }
      }
    // 洞
    g.fillStyle = '#050505';
    for (let y = y0 - 4; y < y1 + 4; y++)
      for (let x = x0 - 4; x < x1 + 4; x++) if (x >= 0 && y >= 0 && x < W && y < H && inside(x, y)) g.fillRect(x, y, 1, 1);
    // 碎掉的天花板邊緣
    for (let y = y0 - 5; y < y1 + 5; y++)
      for (let x = x0 - 5; x < x1 + 5; x++) {
        if (x < 0 || y < 0 || x >= W || y >= H || inside(x, y)) continue;
        const edge = inside(x + 1, y) || inside(x - 1, y) || inside(x, y + 1) || inside(x, y - 1);
        if (edge) {
          g.fillStyle = r() < 0.6 ? '#a9a798' : '#7c7a6e';
          g.fillRect(x, y, 1, 1);
        }
      }
    // 鋼樑、管線、電線（洞裡看得到的結構）
    const span = (horiz: boolean, pos: number, thick: number, col: string, hi: string | null): void => {
      for (let k = 0; k < (horiz ? W : H); k++)
        for (let j = 0; j < thick; j++) {
          const x = horiz ? k : pos + j;
          const y = horiz ? pos + j : k;
          if (x < 0 || y < 0 || x >= W || y >= H || !inside(x, y)) continue;
          g.fillStyle = hi && j === 0 ? hi : col;
          g.fillRect(x, y, 1, 1);
        }
    };
    const horiz = W >= H;
    span(horiz, Math.floor((horiz ? y0 : x0) + r() * ((horiz ? y1 - y0 : x1 - x0) - 4)), 4, '#1c1d21', '#34363b');
    span(!horiz, Math.floor((horiz ? x0 : y0) + r() * ((horiz ? x1 - x0 : y1 - y0) - 3)), 3, '#17181b', '#2c2e33');
    span(horiz, Math.floor((horiz ? y0 : x0) + r() * ((horiz ? y1 - y0 : x1 - x0) - 2)), 2, '#3a3128', null);
    // 垂下來的保溫棉
    for (let i = 0; i < 26; i++) {
      const x = Math.floor(x0 + r() * (x1 - x0));
      const y = Math.floor(y0 + r() * (y1 - y0));
      if (!inside(x, y)) continue;
      g.fillStyle = r() < 0.5 ? '#6e6040' : '#57502f';
      g.fillRect(x, y, 1 + Math.floor(r() * 2), 1);
    }
    this.holeTex.needsUpdate = true;
  }

  private addPiece(obj: THREE.Object3D, to: THREE.Vector3, rot: THREE.Euler, big: boolean, bounce = 0.12, delay?: number): void {
    const r = this.r;
    const from = new THREE.Vector3(to.x + (r() - 0.5) * 0.4, this.ceilY - 0.15 - r() * 0.25, to.z + (r() - 0.5) * 0.4);
    const q0 = new THREE.Quaternion().setFromEuler(new THREE.Euler((r() - 0.5) * 0.6, r() * Math.PI * 2, (r() - 0.5) * 0.6));
    const q1 = new THREE.Quaternion().setFromEuler(rot);
    const fall = Math.sqrt((2 * Math.max(0.2, from.y - to.y)) / G);
    obj.visible = false;
    this.group.add(obj);
    this.pieces.push({ obj, from, to, q0, q1, delay: delay ?? r() * 0.45, fall, bounce, big, landed: false });
  }

  private box(w: number, h: number, d: number, m: THREE.Material): THREE.Mesh {
    return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  }

  private makePieces(): void {
    const M = materials();
    const r = this.r;
    const kind = this.spec.kind;
    const [cx0, cz0, cx1, cz1] = this.rect;
    const lv = this.host.level;
    const floorCell = (x: number, z: number): boolean => lv.inside(x, z) && lv.cells[lv.idx(x, z)] !== 1;
    if (kind === 'low') {
      // 整片天花板塌到半空，底下剛好蹲得過去
      const w = cx1 - cx0 + 1 + 0.16;
      const d = cz1 - cz0 + 1 + 0.16;
      const t = tex.ceiling.clone();
      t.repeat.set(w / 2, d / 2);
      t.needsUpdate = true;
      const slabY = LOW_CEIL + 0.06 + 0.03;
      this.addPiece(this.box(w, 0.12, d, new THREE.MeshLambertMaterial({ map: t })), new THREE.Vector3(this.cx, slabY, this.cz), new THREE.Euler((r() - 0.5) * 0.024, 0, (r() - 0.5) * 0.024), true, 0.05, 0);
      // 撐住它的彎鐵條
      for (const [sx, sz] of [[cx0 + 0.3, cz0 + 0.3], [cx1 + 0.7, cz1 + 0.7]]) {
        const rail = this.box(1.4, 0.05, 0.05, M.rust);
        this.addPiece(rail, new THREE.Vector3(sx, 0.53, sz), new THREE.Euler(0, r() * Math.PI, sx < this.cx ? 0.85 : -0.85), false, 0.04, 0.05);
      }
      // 壓在上面的碎塊
      for (let z = cz0; z <= cz1; z++)
        for (let x = cx0; x <= cx1; x++) {
          const hh = 0.18 + r() * 0.2;
          this.addPiece(this.box(0.3 + r() * 0.3, hh, 0.3 + r() * 0.3, M.concrete), new THREE.Vector3(x + 0.2 + r() * 0.6, slabY + 0.06 + hh / 2, z + 0.2 + r() * 0.6), new THREE.Euler((r() - 0.5) * 0.3, r() * Math.PI, (r() - 0.5) * 0.3), true, 0.1, 0.08 + r() * 0.3);
        }
    } else {
      const layers = kind === 'block' ? 3 : 2;
      for (let z = cz0; z <= cz1; z++)
        for (let x = cx0; x <= cx1; x++) {
          if (!floorCell(x, z)) continue;
          for (let k = 0; k < 3; k++) {
            const hh = 0.22 + r() * 0.2;
            this.addPiece(this.box(0.3 + r() * 0.28, hh, 0.3 + r() * 0.28, M.concrete), new THREE.Vector3(x + 0.2 + r() * 0.6, hh / 2, z + 0.2 + r() * 0.6), new THREE.Euler((r() - 0.5) * 0.3, r() * Math.PI, (r() - 0.5) * 0.3), true);
          }
          for (let L = 1; L < layers; L++) {
            const hh = 0.18 + r() * 0.14;
            this.addPiece(this.box(0.26 + r() * 0.2, hh, 0.26 + r() * 0.2, M.concrete), new THREE.Vector3(x + 0.25 + r() * 0.5, 0.3 + (L - 1) * 0.45 + hh / 2, z + 0.25 + r() * 0.5), new THREE.Euler((r() - 0.5) * 0.5, r() * Math.PI, (r() - 0.5) * 0.5), true);
          }
          // 天花板板子斜斜蓋在上面
          this.addPiece(this.box(0.58, 0.035, 0.58, M.tile), new THREE.Vector3(x + 0.5 + (r() - 0.5) * 0.3, (kind === 'block' ? 1.2 : 0.48) + r() * 0.12, z + 0.5 + (r() - 0.5) * 0.3), new THREE.Euler((r() - 0.5) * 0.8, r() * Math.PI, (r() - 0.5) * 0.8), false, 0.2);
        }
      if (kind === 'block') {
        // 斜靠著的一大片
        const slab = this.box(Math.max(1.4, cx1 - cx0 + 1), 0.1, 2.2, M.tile);
        this.addPiece(slab, new THREE.Vector3(this.cx, 1.1, this.cz), new THREE.Euler(0.95, 0, 0.05), true, 0.04, 0.3);
      }
    }
    // 鐵條
    const area = (cx1 - cx0 + 1) * (cz1 - cz0 + 1);
    for (let i = 0; i < (area >= 4 ? 2 : 1); i++) {
      const y = kind === 'low' ? 0.03 : kind === 'block' ? 1.0 : 0.5;
      this.addPiece(this.box(1.3 + r() * 0.8, 0.06, 0.07, i % 2 ? M.rust : M.metal), new THREE.Vector3(this.cx + (r() - 0.5) * 0.8, y + r() * 0.08, this.cz + (r() - 0.5) * 0.8), new THREE.Euler(0, r() * Math.PI, (r() - 0.5) * (kind === 'low' ? 0.04 : 0.4)), true, 0.18);
    }
    // 掉下來摔壞的日光燈
    if (kind !== 'low') {
      const fx = new THREE.Group();
      fx.add(this.box(1.2, 0.07, 0.3, M.fixture));
      const tube = this.box(1.1, 0.03, 0.04, M.tubeDead);
      tube.position.y = -0.045;
      fx.add(tube);
      this.addPiece(fx, new THREE.Vector3(this.cx + (r() - 0.5) * 0.6, kind === 'block' ? 1.35 : 0.62, this.cz + (r() - 0.5) * 0.6), new THREE.Euler((r() - 0.5) * 0.5, r() * Math.PI, (r() - 0.5) * 0.5), false, 0.25);
    }
    // 噴到旁邊地上的碎片、玻璃（扁的，不擋路）
    for (let i = 0; i < 14; i++) {
      const glass = i >= 8;
      const x = this.X0 - 0.8 + r() * (this.X1 - this.X0 + 1.6);
      const z = this.Z0 - 0.8 + r() * (this.Z1 - this.Z0 + 1.6);
      const gx = Math.floor(x);
      const gz = Math.floor(z);
      if (!lv.inside(gx, gz)) continue;
      const c = lv.cells[lv.idx(gx, gz)];
      if (c === 1 || c === 3) continue;
      const inRegion = x >= this.X0 && x < this.X1 && z >= this.Z0 && z < this.Z1;
      if (inRegion && kind !== 'low') continue;
      const base = c === 2 && !inRegion ? lv.top[lv.idx(gx, gz)] : 0;
      if (base >= 9) continue;
      const m = glass ? this.box(0.05 + r() * 0.04, 0.012, 0.03 + r() * 0.03, M.glass) : this.box(0.12 + r() * 0.14, 0.02, 0.1 + r() * 0.12, i % 3 ? M.tile : M.concrete);
      this.addPiece(m, new THREE.Vector3(x, base + 0.012, z), new THREE.Euler(0, r() * Math.PI, 0), false, 0.06, 0.2 + r() * 0.4);
    }
  }

  /** 從洞口垂下來的電線、吊著一端還在晃的日光燈 */
  private makeDanglers(): void {
    const M = materials();
    const r = this.r;
    const edge = (): [number, number] => {
      const side = Math.floor(r() * 4);
      const u = 0.15 + r() * 0.7;
      if (side === 0) return [this.X0 + u * (this.X1 - this.X0), this.Z0 + 0.08];
      if (side === 1) return [this.X0 + u * (this.X1 - this.X0), this.Z1 - 0.08];
      if (side === 2) return [this.X0 + 0.08, this.Z0 + u * (this.Z1 - this.Z0)];
      return [this.X1 - 0.08, this.Z0 + u * (this.Z1 - this.Z0)];
    };
    const n = 3 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) {
      const [x, z] = edge();
      const len = this.spec.kind === 'low' ? 0.5 + r() * 0.9 : 0.6 + r() * 1.3;
      const pivot = new THREE.Group();
      pivot.position.set(x, this.ceilY - 0.02, z);
      const m = this.box(0.02, len, 0.02, M.cables[i % M.cables.length]);
      m.position.y = -len / 2;
      pivot.add(m);
      if (r() < 0.5) {
        const plug = this.box(0.05, 0.06, 0.05, M.metal);
        plug.position.y = -len;
        pivot.add(plug);
      }
      pivot.visible = false;
      this.group.add(pivot);
      this.danglers.push({ pivot, phase: r() * 6.28, amp: 0.05 + r() * 0.1, speed: 0.8 + r() * 0.9 });
    }
    // 一端還連在天花板上的日光燈
    const [px, pz] = edge();
    const pivot = new THREE.Group();
    pivot.position.set(px, this.ceilY - 0.02, pz);
    pivot.rotation.y = Math.atan2(-(this.cz - pz), this.cx - px);
    const arm = new THREE.Group();
    arm.rotation.z = -1.05;
    const housing = this.box(1.2, 0.07, 0.3, M.fixture);
    housing.position.x = 0.62;
    const tubeMat = new THREE.MeshBasicMaterial({ color: 0xdff5ee });
    const tube = this.box(1.1, 0.03, 0.04, tubeMat);
    tube.position.set(0.62, -0.05, 0);
    const wire = this.box(0.015, 0.1, 0.015, M.cables[0]);
    wire.position.y = -0.03;
    arm.add(housing, tube, wire);
    pivot.add(arm);
    pivot.visible = false;
    this.group.add(pivot);
    this.danglers.push({ pivot, phase: r() * 6.28, amp: 0.1, speed: 1.1, tube: tubeMat, flickT: 0 });
  }

  // ───────────────────── 過程 ─────────────────────

  /** 開始：嘎吱響、裂縫、掉灰 */
  start(): void {
    const h = this.host;
    this.phase = 'warn';
    this.t = 0;
    sfx.creak();
    jolt(0.3);
    h.player.shake = Math.max(h.player.shake, 0.2);
    if (this.spec.line) h.say(this.spec.line);
    this.drawCracks(0.05);
    this.makeDust();
  }

  /** 讀檔：直接是塌完的樣子 */
  settle(): void {
    this.phase = 'done';
    for (const pc of this.pieces) {
      pc.obj.visible = true;
      pc.obj.position.copy(pc.to);
      pc.obj.quaternion.copy(pc.q1);
      pc.landed = true;
    }
    for (const d of this.danglers) d.pivot.visible = true;
    this.drawHole();
    this.bury();
    this.impacted = true;
  }

  private bury(): void {
    const lv = this.host.level;
    const [x0, z0, x1, z1] = this.rect;
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) lv.bury(x, z, this.spec.kind);
  }

  private makeDust(): void {
    const N = 70;
    const pos = new Float32Array(N * 3);
    const vel = new Float32Array(N);
    for (let i = 0; i < N; i++) this.respawnDust(pos, vel, i, true);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(geo, materials().dust);
    pts.frustumCulled = false;
    this.group.add(pts);
    this.dust = { pts, pos, vel };
  }

  private respawnDust(pos: Float32Array, vel: Float32Array, i: number, initial: boolean): void {
    const r = Math.random;
    pos[i * 3] = this.X0 + r() * (this.X1 - this.X0);
    pos[i * 3 + 1] = this.ceilY - 0.05 - (initial ? r() * 2.6 : r() * 0.2);
    pos[i * 3 + 2] = this.Z0 + r() * (this.Z1 - this.Z0);
    vel[i] = 0.6 + r() * 1.4;
  }

  private makeClouds(): void {
    for (let i = 0; i < 11; i++) {
      const mat = new THREE.MeshBasicMaterial({ map: tex.smoke, transparent: true, opacity: 0.7, depthWrite: false, color: 0x8c867a });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
      const a = Math.random() * Math.PI * 2;
      const sp = 0.5 + Math.random() * 0.9;
      mesh.position.set(this.cx + (Math.random() - 0.5) * (this.X1 - this.X0), 0.3 + Math.random() * 0.9, this.cz + (Math.random() - 0.5) * (this.Z1 - this.Z0));
      this.group.add(mesh);
      this.clouds.push({ mesh, mat, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, t: 0, life: 2.4 + Math.random() * 1.4, s0: 0.8 + Math.random() * 0.6 });
    }
  }

  /** 砸到地上的那一瞬間：聲音、震動、傷害、格子變成碎石 */
  private impact(): void {
    this.impacted = true;
    const h = this.host;
    const p = h.player;
    const d = Math.hypot(p.x - this.cx, p.z - this.cz);
    sfx.collapse(Math.max(0.3, Math.min(1, 1.3 - d / 12)));
    if (d < 14) {
      p.shake = Math.max(p.shake, Math.min(1, 1.2 - d / 10));
      jolt(Math.min(1, 1.2 - d / 12));
    }
    if (this.spec.noise) h.noise(this.cx, this.cz, 26);
    // 被砸到的人
    const hitPlayer = p.x > this.X0 - 0.25 && p.x < this.X1 + 0.25 && p.z > this.Z0 - 0.25 && p.z < this.Z1 + 0.25 && p.y < 1.4;
    const crushed: Enemy[] = [];
    for (const e of h.enemies) {
      if (!e.alive || e.state === 'seated') continue;
      if (e.x >= this.X0 && e.x < this.X1 && e.z >= this.Z0 && e.z < this.Z1) crushed.push(e);
    }
    this.bury();
    for (const e of crushed) {
      if (e.isBoss || !e.hittable) {
        const spot = this.freeSpot(e.x, e.z, 0.3);
        if (spot) {
          e.x = spot[0];
          e.z = spot[1];
        }
      } else h.crush(e);
    }
    if (hitPlayer) {
      h.hurt(30, '被倒塌的天花板砸中');
      const spot = this.freeSpot(p.x, p.z, 0.32);
      if (spot) {
        p.x = spot[0];
        p.z = spot[1];
      } else if (this.spec.kind === 'rubble') p.y = Math.max(p.y, RUBBLE_TOP + 0.02);
      else if (this.spec.kind === 'low') p.crouching = true;
      p.shake = 1;
    }
    for (const dg of this.danglers) dg.pivot.visible = true;
    this.drawHole();
    this.makeClouds();
  }

  /** 範圍外最近的空地（被砸到的人往外摔） */
  private freeSpot(x: number, z: number, rad: number): [number, number] | null {
    const lv = this.host.level;
    const m = rad + 0.15;
    const cands: Array<[number, number]> = [
      [this.X0 - m, Math.min(this.Z1 - 0.3, Math.max(this.Z0 + 0.3, z))],
      [this.X1 + m, Math.min(this.Z1 - 0.3, Math.max(this.Z0 + 0.3, z))],
      [Math.min(this.X1 - 0.3, Math.max(this.X0 + 0.3, x)), this.Z0 - m],
      [Math.min(this.X1 - 0.3, Math.max(this.X0 + 0.3, x)), this.Z1 + m],
    ];
    cands.sort((a, b) => Math.hypot(a[0] - x, a[1] - z) - Math.hypot(b[0] - x, b[1] - z));
    for (const c of cands) if (!lv.collides(c[0], c[1], rad)) return c;
    // 四邊都不行：找附近任何一格空地
    let best: [number, number] | null = null;
    let bestD = Infinity;
    for (let gz = this.rect[1] - 4; gz <= this.rect[3] + 4; gz++)
      for (let gx = this.rect[0] - 4; gx <= this.rect[2] + 4; gx++) {
        if (lv.isBlockedCell(gx, gz) || lv.collides(gx + 0.5, gz + 0.5, rad)) continue;
        const dd = Math.hypot(gx + 0.5 - x, gz + 0.5 - z);
        if (dd < bestD) {
          bestD = dd;
          best = [gx + 0.5, gz + 0.5];
        }
      }
    return best;
  }

  update(dt: number, time: number): void {
    const h = this.host;
    this.t += dt;
    if (this.phase === 'warn') {
      this.drawCracks(this.t / this.warn);
      if (this.t - this.lastTick > 0.18 + Math.random() * 0.2) {
        this.lastTick = this.t;
        sfx.debrisTick(0.5);
      }
      if (this.t >= this.warn) {
        this.phase = 'fall';
        this.t = 0;
        this.lastTick = 0;
      }
    } else if (this.phase === 'fall') {
      let all = true;
      for (const pc of this.pieces) {
        const lt = this.t - pc.delay;
        if (lt < 0) {
          all = false;
          continue;
        }
        pc.obj.visible = true;
        let y: number;
        let k: number;
        if (lt < pc.fall) {
          y = pc.from.y - 0.5 * G * lt * lt;
          k = lt / pc.fall;
          all = false;
        } else {
          if (!pc.landed) {
            pc.landed = true;
            if (!this.impacted && pc.big) this.impact();
            else if (this.t - this.lastTick > 0.05) {
              this.lastTick = this.t;
              sfx.debrisTick(pc.big ? 0.9 : 0.5);
            }
          }
          const bt = lt - pc.fall;
          const bd = 0.28;
          y = pc.to.y + (bt < bd ? pc.bounce * 4 * (bt / bd) * (1 - bt / bd) : 0);
          if (bt < bd) all = false;
          k = 1;
        }
        pc.obj.position.set(pc.from.x + (pc.to.x - pc.from.x) * k, Math.max(y, pc.to.y), pc.from.z + (pc.to.z - pc.from.z) * k);
        pc.obj.quaternion.slerpQuaternions(pc.q0, pc.q1, k);
      }
      if (all) {
        if (!this.impacted) this.impact();
        this.phase = 'done';
      }
    }
    // 灰塵
    const ds = this.dust;
    if (ds) {
      const N = ds.vel.length;
      const keep = this.phase === 'warn' || (this.phase === 'fall' && this.t < 0.6);
      let alive = 0;
      for (let i = 0; i < N; i++) {
        if (ds.pos[i * 3 + 1] < -5) continue;
        ds.pos[i * 3 + 1] -= ds.vel[i] * dt;
        if (ds.pos[i * 3 + 1] < 0.02) {
          if (keep) this.respawnDust(ds.pos, ds.vel, i, false);
          else ds.pos[i * 3 + 1] = -10;
        }
        if (ds.pos[i * 3 + 1] > -5) alive++;
      }
      (ds.pts.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      if (!alive) {
        this.group.remove(ds.pts);
        ds.pts.geometry.dispose();
        this.dust = null;
      }
    }
    // 灰塵雲
    for (let i = this.clouds.length - 1; i >= 0; i--) {
      const c = this.clouds[i];
      c.t += dt;
      const u = c.t / c.life;
      if (u >= 1) {
        this.group.remove(c.mesh);
        c.mesh.geometry.dispose();
        c.mat.dispose();
        this.clouds.splice(i, 1);
        continue;
      }
      const drag = Math.exp(-c.t * 1.6);
      c.mesh.position.x += c.vx * drag * dt;
      c.mesh.position.z += c.vz * drag * dt;
      c.mesh.position.y += 0.3 * dt;
      c.mesh.scale.setScalar(c.s0 + u * 2.4);
      c.mat.opacity = 0.7 * (1 - u) * Math.min(1, c.t * 6);
      c.mesh.quaternion.copy(h.camera.quaternion);
    }
    // 晃來晃去的電線、日光燈
    if (this.impacted) {
      const calm = settings.reduceFlicker;
      for (const dg of this.danglers) {
        const sw = calm ? 0.4 : 1;
        dg.pivot.rotation.x = Math.sin(time * dg.speed + dg.phase) * dg.amp * sw;
        dg.pivot.rotation.z = Math.cos(time * dg.speed * 0.7 + dg.phase) * dg.amp * 0.6 * sw;
        if (dg.tube) {
          if (calm) dg.tube.color.setHex(0x7d8f8a);
          else {
            dg.flickT = (dg.flickT ?? 0) - dt;
            if (dg.flickT <= 0) {
              const on = dg.tube.color.getHex() !== 0x1a1f1e;
              dg.tube.color.setHex(on ? 0x1a1f1e : 0xdff5ee);
              dg.flickT = on ? 0.04 + Math.random() * 0.35 : 0.15 + Math.random() * 1.8;
              if (!on && Math.random() < 0.3) sfx.debrisTick(0.15);
            }
          }
        }
      }
    }
    // 第一次走近：提示怎麼過去
    if (this.phase === 'done' && !this.hinted) {
      const p = h.player;
      if (Math.hypot(p.x - this.cx, p.z - this.cz) < 3.2) {
        this.hinted = true;
        this.owner.hintFor(this.spec.kind);
      }
    }
  }
}

export class Collapses {
  private readonly specs: CollapseSpec[] = [];
  private readonly sites: Site[] = [];
  private restored = false;
  private time = 0;
  private readonly hinted = new Set<CollapseKind>();

  constructor(private readonly host: CollapseHost) {}

  add(spec: CollapseSpec): void {
    this.specs.push(spec);
  }

  private key(spec: CollapseSpec): string {
    return `collapse_${this.host.floor()}_${spec.id}`;
  }

  /** 讀檔、進樓層：塌過的直接擺好 */
  restore(): void {
    if (this.restored) return;
    this.restored = true;
    const flags = this.host.flags();
    for (const spec of this.specs) {
      const k = this.key(spec);
      if (!flags[k]) continue;
      const ri = Math.max(0, spec.regions.findIndex((_, i) => flags[`${k}_r${i}`]));
      this.build(spec, ri).settle();
    }
  }

  private build(spec: CollapseSpec, ri: number): Site {
    const site = new Site(this.host, this, spec, spec.regions[ri], hashStr(`${this.host.floor()}_${spec.id}_${ri}`));
    this.sites.push(site);
    return site;
  }

  /** 挑玩家前方、看得到、不在腳下的候選位置 */
  private pickRegion(spec: CollapseSpec): number {
    const h = this.host;
    const p = h.player;
    const f = new THREE.Vector3();
    h.camera.getWorldDirection(f);
    const fl = Math.hypot(f.x, f.z) || 1;
    let best = -1;
    let bestS = Infinity;
    spec.regions.forEach(([x0, z0, x1, z1], i) => {
      if (p.x > x0 - 0.6 && p.x < x1 + 1.6 && p.z > z0 - 0.6 && p.z < z1 + 1.6) return;
      const cx = (x0 + x1 + 1) / 2;
      const cz = (z0 + z1 + 1) / 2;
      const dx = cx - p.x;
      const dz = cz - p.z;
      const d = Math.hypot(dx, dz) || 1;
      if (d > 16) return;
      const dot = (dx * f.x + dz * f.z) / (d * fl);
      const sc = d + (1 - dot) * 6 + (h.level.lineOfSight(p.x, p.z, cx, cz) ? 0 : 8);
      if (sc < bestS) {
        bestS = sc;
        best = i;
      }
    });
    return best;
  }

  /** live＝可以觸發新的倒塌（暗場、沒有在演出） */
  update(dt: number, live: boolean): void {
    this.time += dt;
    const p = this.host.player;
    if (live) {
      const flags = this.host.flags();
      for (const spec of this.specs) {
        const k = this.key(spec);
        if (flags[k]) continue;
        if (!spec.zones.some(([x0, z0, x1, z1]) => p.x >= x0 && p.x < x1 + 1 && p.z >= z0 && p.z < z1 + 1)) continue;
        const ri = this.pickRegion(spec);
        if (ri < 0) continue;
        flags[k] = true;
        flags[`${k}_r${ri}`] = true;
        this.build(spec, ri).start();
      }
    }
    for (const s of this.sites) s.update(dt, this.time);
  }

  hintFor(kind: CollapseKind): void {
    if (this.hinted.has(kind)) return;
    this.hinted.add(kind);
    const t = this.host.touch;
    if (kind === 'rubble') this.host.hint(t ? '碎石堆擋住了：按「跳」爬過去（敵人過不來）' : '碎石堆擋住了：按空白鍵跳上去就爬得過去（敵人過不來）');
    else if (kind === 'low') this.host.hint(t ? '天花板塌下來了：按「蹲下」從底下鑽過去' : '天花板塌下來了：蹲著（C）從底下鑽過去');
  }

  /** 測試用：目前有幾個倒塌現場 */
  get count(): number {
    return this.sites.length;
  }
}
