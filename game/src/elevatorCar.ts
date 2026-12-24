// 蓋在地圖牆裡的電梯車廂（過關／到站都用同一種）
//   門開在牆面上，車廂往牆裡面挖 3 格寬、2 格深（那幾格牆不畫方塊，改畫車廂）
//   座標：以「門中央、牆面上」為原點的區域座標；+z 朝房間，車廂在 z < 0
//   碰撞：那幾格在格子表上還是牆（敵人進不來、子彈打不穿），玩家在車廂裡另外算
import * as THREE from 'three';
import { canvasTexture, tex } from './textures';
import { makeElevatorDisplay } from './lobby';

export type Facing = 'n' | 's' | 'e' | 'w';
/** 門在牆面上的位置；facing＝門朝哪邊（房間在那一側） */
export interface CarSpot {
  x: number;
  z: number;
  facing: Facing;
}
/** 玩家在車廂裡的姿勢（換樓層時對齊用） */
export interface CarPose {
  lx: number;
  lz: number;
  /** 相對「面向門外」的角度 */
  yawRel: number;
  pitch: number;
}

const WALL_H = 3;
/** 車廂內部：寬、前牆內側、後牆內側、天花板 */
export const CAR_IN = { half: 1.05, front: -0.14, back: -1.95, ceil: 2.45 };
/** 門的寬、高 */
export const DOOR = { w: 1.4, h: 2.25 };
/** 站在門前、面向門的位置 */
export const CAR_STAND: CarPose = { lx: 0, lz: -1.1, yawRel: 0, pitch: 0 };
/** 占用的格子範圍（區域座標） */
const FOOT = { x0: -1.5, x1: 1.5, z0: -2, z1: 0 };

const NORMAL: Record<Facing, [number, number]> = { s: [0, 1], n: [0, -1], e: [1, 0], w: [-1, 0] };

/** 車廂占用的格子（世界格座標） */
export function carCells(spot: CarSpot): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const f = new CarFrame(spot);
  for (const lz of [-0.5, -1.5])
    for (const lx of [-1, 0, 1]) {
      const w = f.toWorld(lx, lz);
      out.push([Math.floor(w.x), Math.floor(w.z)]);
    }
  return out;
}

/** 區域座標 ⇄ 世界座標 */
export class CarFrame {
  readonly cos: number;
  readonly sin: number;
  readonly nx: number;
  readonly nz: number;
  constructor(readonly spot: CarSpot) {
    [this.nx, this.nz] = NORMAL[spot.facing];
    const th = Math.atan2(this.nx, this.nz);
    this.cos = Math.cos(th);
    this.sin = Math.sin(th);
  }
  toWorld(lx: number, lz: number): { x: number; z: number } {
    return { x: this.spot.x + lx * this.cos + lz * this.sin, z: this.spot.z - lx * this.sin + lz * this.cos };
  }
  toLocal(x: number, z: number): { lx: number; lz: number } {
    const dx = x - this.spot.x;
    const dz = z - this.spot.z;
    return { lx: dx * this.cos - dz * this.sin, lz: dx * this.sin + dz * this.cos };
  }
  /** 面向門外（朝房間）的 yaw */
  get yawOut(): number {
    return Math.atan2(-this.nx, -this.nz);
  }
}

// ───────────────────── 貼圖 ─────────────────────
/** 不鏽鋼髮絲紋 */
const steelTex = canvasTexture(32, 32, (g, w, h) => {
  g.fillStyle = '#8d939a';
  g.fillRect(0, 0, w, h);
  for (let x = 0; x < w; x++) {
    const v = 128 + Math.floor(Math.sin(x * 1.7) * 8 + ((x * 37) % 13));
    g.fillStyle = `rgb(${v},${v + 5},${v + 10})`;
    g.fillRect(x, 0, 1, h);
  }
  g.fillStyle = '#5d636a';
  g.fillRect(0, 0, 1, h);
  g.fillRect(0, 0, w, 1);
}, true);
/** 止滑花紋鋼板 */
const checkerTex = canvasTexture(16, 16, (g, w, h) => {
  g.fillStyle = '#4a4e54';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#6a7078';
  for (let y = 0; y < h; y += 4)
    for (let x = 0; x < w; x += 4) {
      if (((x + y) / 4) % 2 === 0) g.fillRect(x + 1, y, 2, 1);
      else g.fillRect(x + 1, y + 1, 1, 2);
    }
}, true);

function live(w: number, h: number): { tex: THREE.CanvasTexture; g: CanvasRenderingContext2D } {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  return { tex: t, g };
}

// 車廂裡自己有燈：用不受光的材質（亮度固定），跟換樓層前後看起來一模一樣
const steelMat = (k = 0xa4a9b0) => {
  const t = steelTex.clone();
  t.needsUpdate = true;
  return new THREE.MeshBasicMaterial({ map: t, color: k });
};

export class ElevatorCar {
  readonly group = new THREE.Group();
  readonly frame: CarFrame;
  /** 車廂裡的螢幕、門旁的按鈕面板、維修面板（藏著 B1） */
  readonly screen = live(384, 216);
  readonly panel = live(64, 128);
  readonly service = live(48, 48);
  /** 樓層顯示（門外、車廂裡共用） */
  readonly display = makeElevatorDisplay();
  private doorL = new THREE.Group();
  private doorR = new THREE.Group();
  /** 門開的程度 0～1 */
  open = 0;

  constructor(readonly spot: CarSpot, roomWall: THREE.Material) {
    this.frame = new CarFrame(spot);
    const G = this.group;
    const p = this.frame.toWorld(0, 0);
    G.position.set(p.x, 0, p.z);
    G.rotation.y = Math.atan2(this.frame.nx, this.frame.nz);
    const box = (mat: THREE.Material | THREE.Material[], x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, parent: THREE.Object3D = G) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat);
      m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      parent.add(m);
      return m;
    };
    const plane = (mat: THREE.Material, w: number, h: number, x: number, y: number, z: number, rotY = 0) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      m.position.set(x, y, z);
      m.rotation.y = rotY;
      G.add(m);
      return m;
    };
    const { half, front, back, ceil } = CAR_IN;
    const dw = DOOR.w / 2;

    // ── 房間那一面：牆面（用房間的牆材質，一格一格補回來）＋門框、樓層顯示、呼叫鈕
    G.add(new THREE.Mesh(faceGeometry(dw, DOOR.h), roomWall));
    const frameMat = new THREE.MeshLambertMaterial({ color: 0x7a8088 });
    box(frameMat, -dw - 0.12, dw + 0.12, DOOR.h, DOOR.h + 0.14, 0, 0.04);
    for (const s of [-1, 1]) box(frameMat, s < 0 ? -dw - 0.12 : dw, s < 0 ? -dw : dw + 0.12, 0, DOOR.h, 0, 0.04);
    const dispOut = new THREE.MeshLambertMaterial({ map: this.display.tex, emissive: 0xffffff, emissiveMap: this.display.tex, emissiveIntensity: 0.95 });
    plane(dispOut, 0.6, 0.26, 0, DOOR.h + 0.36, 0.02);
    plane(new THREE.MeshLambertMaterial({ map: tex.callButton, emissive: 0xffffff, emissiveMap: tex.callButton, emissiveIntensity: 0.6 }), 0.18, 0.32, dw + 0.42, 1.25, 0.012);
    // 門前的地墊
    const mat = plane(new THREE.MeshLambertMaterial({ color: 0x2a2c34 }), DOOR.w + 0.2, 0.8, 0, 0.006, 0.45);
    mat.rotation.x = -Math.PI / 2;

    // ── 車廂本體
    const steel = steelMat();
    // 前牆（門的兩側、上方）：門片滑開時藏在這裡面
    box(steel, FOOT.x0, -dw, 0, WALL_H, front, -0.01);
    box(steel, dw, FOOT.x1, 0, WALL_H, front, -0.01);
    box(steel, -dw, dw, DOOR.h, WALL_H, front, -0.01);
    // 側牆、後牆（一直填到格子邊，牆後面的東西看不到）
    box(steel, FOOT.x0, -half, 0, WALL_H, FOOT.z0, front);
    box(steel, half, FOOT.x1, 0, WALL_H, FOOT.z0, front);
    box(steel, -half, half, 0, WALL_H, FOOT.z0, back);
    // 地板、天花板、燈板
    const fl = checkerTex.clone();
    fl.repeat.set(3, 2);
    fl.needsUpdate = true;
    box(new THREE.MeshBasicMaterial({ map: fl, color: 0x9aa0a8 }), FOOT.x0, FOOT.x1, -0.01, 0.012, FOOT.z0, 0);
    box(new THREE.MeshBasicMaterial({ color: 0x5c6168 }), FOOT.x0, FOOT.x1, ceil, WALL_H + 0.01, FOOT.z0, front);
    const light = plane(new THREE.MeshBasicMaterial({ color: 0xfff3dc }), 1.4, 0.9, 0, ceil - 0.005, (front + back) / 2);
    light.rotation.x = Math.PI / 2;
    // 扶手、踢腳板
    const rail = new THREE.MeshBasicMaterial({ color: 0xc8ccd2 });
    box(rail, -half + 0.03, -half + 0.09, 0.92, 0.97, back + 0.1, front - 0.2);
    box(rail, half - 0.09, half - 0.03, 0.92, 0.97, back + 0.1, front - 0.2);
    box(rail, -half + 0.1, half - 0.1, 0.92, 0.97, back + 0.03, back + 0.09);
    box(new THREE.MeshBasicMaterial({ color: 0x2a2c30 }), -half, half, 0, 0.1, back, back + 0.02);
    // 後牆的螢幕（黑框）
    box(new THREE.MeshBasicMaterial({ color: 0x101114 }), -0.86, 0.86, 0.95, 2.0, back, back + 0.03);
    plane(new THREE.MeshBasicMaterial({ map: this.screen.tex }), 1.6, 0.9, 0, 1.475, back + 0.032);
    // 門上（車廂裡）的樓層顯示
    plane(new THREE.MeshBasicMaterial({ map: this.display.tex }), 0.44, 0.19, 0, (DOOR.h + ceil) / 2 + 0.005, front - 0.002, Math.PI);
    // 按鈕面板（右側牆、靠門）、維修面板（左側牆低處）
    box(new THREE.MeshBasicMaterial({ color: 0x3a3e44 }), half - 0.03, half, 0.92, 1.58, front - 0.62, front - 0.26);
    plane(new THREE.MeshBasicMaterial({ map: this.panel.tex }), 0.28, 0.56, half - 0.035, 1.25, front - 0.44, -Math.PI / 2);
    plane(new THREE.MeshBasicMaterial({ map: this.service.tex }), 0.3, 0.3, -half + 0.005, 0.55, front - 0.55, Math.PI / 2);

    // ── 門片：房間那面受燈光影響、車廂裡那面固定亮度
    const outer = new THREE.MeshLambertMaterial({ map: tex.elevator });
    const inner = new THREE.MeshBasicMaterial({ map: tex.elevator, color: 0x9aa0a8 });
    const edge = new THREE.MeshBasicMaterial({ color: 0x6a7078 });
    const mats = [edge, edge, edge, edge, outer, inner];
    for (const [grp, s] of [[this.doorL, -1], [this.doorR, 1]] as const) {
      box(mats, -dw / 2 - 0.01, dw / 2 + 0.01, 0, DOOR.h, -0.09, -0.06, grp);
      grp.userData.side = s;
      G.add(grp);
    }
    this.setDoors(0);
  }

  /** 門開的程度 0＝關、1＝全開 */
  setDoors(open: number): void {
    this.open = open;
    const dw = DOOR.w / 2;
    this.doorL.position.x = -dw / 2 - open * (dw + 0.02);
    this.doorR.position.x = dw / 2 + open * (dw + 0.02);
  }

  /** 在車廂裡面（不含門口） */
  inside(x: number, z: number, margin = 0): boolean {
    const { lx, lz } = this.frame.toLocal(x, z);
    return Math.abs(lx) <= CAR_IN.half - margin && lz >= CAR_IN.back + margin && lz <= CAR_IN.front - margin;
  }
  /** 在車廂或門口 */
  near(x: number, z: number, d = 0.6): boolean {
    const { lx, lz } = this.frame.toLocal(x, z);
    return Math.abs(lx) <= FOOT.x1 + 0.2 && lz >= FOOT.z0 - 0.2 && lz <= d;
  }

  /** 玩家（圓）碰撞：true＝撞到、false＝可以走、null＝不在車廂附近（照格子算） */
  collide(x: number, z: number, r: number): boolean | null {
    const { lx, lz } = this.frame.toLocal(x, z);
    if (lz > 0.6 || lz < FOOT.z0 - 0.4 || Math.abs(lx) > FOOT.x1 + 0.4) return null;
    const backOk = lz >= CAR_IN.back + r;
    if (Math.abs(lx) <= CAR_IN.half - r && backOk && lz <= CAR_IN.front - r) return false;
    // 門口：門開到一定程度才走得過去
    if (this.open > 0.75 && Math.abs(lx) <= DOOR.w / 2 - r && backOk) return false;
    if (lz < 0) return true;
    return null;
  }
}

/**
 * 房間那一面的牆面：3 格寬、3 公尺高，挖掉門的位置。
 * 每一格各自從 0 到 1 貼一次牆的貼圖（跟格子方塊的牆面一樣），接縫才對得起來。
 */
function faceGeometry(dw: number, dh: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const quad = (x0: number, x1: number, y0: number, y1: number) => {
    // 依格子切開
    for (let c = -1.5; c < 1.5; c += 1) {
      const a = Math.max(x0, c);
      const b = Math.min(x1, c + 1);
      if (b <= a) continue;
      const u0 = a - c;
      const u1 = b - c;
      const v0 = y0 / WALL_H;
      const v1 = y1 / WALL_H;
      const z = 0.002;
      pos.push(a, y0, z, b, y0, z, b, y1, z, a, y0, z, b, y1, z, a, y1, z);
      uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
    }
  };
  quad(-1.5, -dw, 0, WALL_H);
  quad(dw, 1.5, 0, WALL_H);
  quad(-dw, dw, dh, WALL_H);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}
