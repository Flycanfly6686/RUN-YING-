// 電梯（過關用）：前半是剛打完那層的電梯廳，後半是電梯車廂。
//   車廂 x 2–5、z 1–3（4×3 公尺），門在 z 4 的 x 3–4，關門時那兩格變成牆
//   s 起點（電梯廳，面向電梯）
import * as THREE from 'three';
import { AsciiLevel } from './ascii';
import { canvasTexture, pixelText, tex } from '../textures';
import { makeElevatorDisplay } from '../lobby';

export const MAP_ELEVATOR = [
  '########',
  '##....##',
  '##....##',
  '##....##',
  '###..###',
  '#......#',
  '#..s...#',
  '#......#',
  '########',
];

/** 車廂範圍（公尺） */
export const CAR = { x0: 2, x1: 6, z0: 1, z1: 4 };
/** 門的兩格 */
export const DOOR_CELLS: Array<[number, number]> = [[3, 4], [4, 4]];

/** 不鏽鋼髮絲紋牆板 */
const steelWall = canvasTexture(32, 32, (g, w, h) => {
  g.fillStyle = '#8d939a';
  g.fillRect(0, 0, w, h);
  for (let x = 0; x < w; x++) {
    const v = 130 + Math.floor(Math.sin(x * 1.7) * 8 + Math.random() * 14);
    g.fillStyle = `rgb(${v},${v + 5},${v + 10})`;
    g.fillRect(x, 0, 1, h);
  }
  g.fillStyle = '#5d636a';
  g.fillRect(0, 0, 1, h);
  g.fillRect(0, 0, w, 1);
}, true);

/** 車廂地板：止滑花紋鋼板 */
const checker = canvasTexture(16, 16, (g, w, h) => {
  g.fillStyle = '#4a4e54';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#6a7078';
  for (let y = 0; y < h; y += 4)
    for (let x = 0; x < w; x += 4) {
      if (((x + y) / 4) % 2 === 0) g.fillRect(x + 1, y, 2, 1);
      else g.fillRect(x + 1, y + 1, 1, 2);
    }
}, true);

/** 可以重畫的貼圖（螢幕、按鈕面板、樓層牌） */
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

export class LevelElevator extends AsciiLevel {
  /** 車廂裡的螢幕（每幀由樓層重畫） */
  readonly screen = live(384, 216);
  /** 門旁的按鈕面板 */
  readonly panel = live(64, 128);
  /** 維修面板（藏著 B1 的按鈕） */
  readonly service = live(48, 48);
  /** 電梯廳的樓層牌（到站時換成下一層） */
  readonly hallSign = live(128, 40);
  /** 門上的樓層顯示（車廂內、電梯廳各一塊，同一張貼圖） */
  readonly display = makeElevatorDisplay();
  /** 車廂門（左右兩片，裡外各一組） */
  readonly doorL = new THREE.Group();
  readonly doorR = new THREE.Group();
  readonly carLight = new THREE.PointLight(0xfff2dc, 1.4, 6, 1.2);
  readonly hallLight = new THREE.PointLight(0xcfd8ff, 0.7, 7, 1.4);

  constructor() {
    super({ rows: MAP_ELEVATOR, doors: {}, noCars: true, floor: tex.carpet ?? checker, wall: steelWall, tint: 0xb0b6bc, floorTint: 0x5a5e66, skipLight: () => true });
    // 車廂：地板、低一點的天花板＋燈板、扶手
    this.floorPatch(checker, CAR.x0, CAR.z0, CAR.x1 - CAR.x0, CAR.z1 - CAR.z0);
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(CAR.x1 - CAR.x0, CAR.z1 - CAR.z0), new THREE.MeshLambertMaterial({ color: 0x6a7078 }));
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set((CAR.x0 + CAR.x1) / 2, 2.6, (CAR.z0 + CAR.z1) / 2);
    this.group.add(ceil);
    const lightPanel = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.4), new THREE.MeshBasicMaterial({ color: 0xfff6e4 }));
    lightPanel.rotation.x = Math.PI / 2;
    lightPanel.position.set(4, 2.59, 2.5);
    this.group.add(lightPanel);
    this.carLight.position.set(4, 2.4, 2.5);
    this.group.add(this.carLight);
    this.hallLight.position.set(4, 2.6, 6.5);
    this.group.add(this.hallLight);
    // 扶手（左、右、後）
    this.prop(0xc8ccd2, 0.05, 0.05, 2.6, CAR.x0 + 0.08, 0.95, 2.5);
    this.prop(0xc8ccd2, 0.05, 0.05, 2.6, CAR.x1 - 0.08, 0.95, 2.5);
    this.prop(0xc8ccd2, 3.6, 0.05, 0.05, 4, 0.95, CAR.z0 + 0.08);
    // 踢腳板
    this.prop(0x2a2c30, 4, 0.12, 0.02, 4, 0, CAR.z0 + 0.01);
    // 螢幕（後牆）：黑框
    this.prop(0x101114, 2.16, 1.28, 0.04, 4, 0.91, CAR.z0 + 0.02);
    const scr = this.wallPlane(new THREE.MeshBasicMaterial({ map: this.screen.tex }), 2.0, 1.125, 4, 1.55, CAR.z0 + 0.045, 's');
    scr.name = 'elev_screen';
    // 門上的樓層顯示（車廂內）
    this.wallPlane(this.glowMat(this.display.tex, 0.95), 0.7, 0.3, 4, 2.42, CAR.z1 - 0.02, 'n');
    // 按鈕面板（東牆，門旁）
    this.prop(0x3a3e44, 0.03, 0.66, 0.36, CAR.x1 - 0.015, 0.92, 3.1);
    this.wallPlane(new THREE.MeshBasicMaterial({ map: this.panel.tex }), 0.3, 0.6, CAR.x1 - 0.035, 1.25, 3.1, 'w');
    // 維修面板（西牆低處，螺絲鎖著的小蓋子）
    this.wallPlane(new THREE.MeshBasicMaterial({ map: this.service.tex }), 0.32, 0.32, CAR.x0 + 0.02, 0.6, 3.3, 'e');
    // 門框（車廂內、電梯廳兩面）
    for (const z of [CAR.z1 + 0.02, CAR.z1 + 0.98]) {
      this.prop(0x6a7078, 0.12, 2.3, 0.06, 2.94, 0, z);
      this.prop(0x6a7078, 0.12, 2.3, 0.06, 5.06, 0, z);
      this.prop(0x6a7078, 2.24, 0.12, 0.06, 4, 2.26, z);
    }
    // 門片：裡外各一片（車廂門＋層門），一起左右滑開
    const doorMat = this.lambert(tex.elevator);
    for (const [grp, side] of [[this.doorL, -1], [this.doorR, 1]] as const) {
      for (const z of [CAR.z1 + 0.06, CAR.z1 + 0.94]) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(1, 2.26, 0.05), doorMat);
        m.position.set(0, 1.13, z);
        grp.add(m);
      }
      grp.position.x = 4 + side * 0.5;
      this.group.add(grp);
    }
    // 電梯廳：樓層牌、門上的樓層顯示、呼叫鈕
    this.wallPlane(this.glowMat(this.hallSign.tex, 0.7), 0.9, 0.28, 1.9, 2.05, CAR.z1 + 1.012, 's');
    this.wallPlane(this.glowMat(this.display.tex, 0.95), 0.7, 0.3, 4, 2.6, CAR.z1 + 1.012, 's');
    this.wallPlane(this.glowMat(tex.callButton, 0.5), 0.22, 0.4, 5.6, 1.25, CAR.z1 + 1.012, 's');
    this.flush();
  }

  /** 門開的程度 0＝關、1＝全開 */
  setDoors(open: number): void {
    this.doorL.position.x = 3.5 - open * 0.96;
    this.doorR.position.x = 4.5 + open * 0.96;
    const solid = open < 0.6;
    for (const [x, z] of DOOR_CELLS) this.cells[this.idx(x, z)] = solid ? 1 : 0;
  }

  /** 電梯廳的樓層牌 */
  drawHallSign(name: string): void {
    const { g, tex: t } = this.hallSign;
    g.fillStyle = '#e8e4d8';
    g.fillRect(0, 0, 128, 40);
    g.fillStyle = '#2d5aa8';
    g.fillRect(0, 0, 6, 40);
    const [f, ...rest] = name.split(' ');
    pixelText(g, f, 12, 4, 22, '#1d2a44');
    pixelText(g, rest.join(' '), 12, 26, 11, '#3a4660');
    t.needsUpdate = true;
  }
}
