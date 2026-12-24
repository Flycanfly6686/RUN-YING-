// 第一人稱武器：立體方塊模型（CSO／方塊風格），獨立場景疊在遊戲畫面上畫
import * as THREE from 'three';
import type { WeaponId } from './weapons';

// ───────────────────── 材質 ─────────────────────
/** 灰階雜訊貼圖：乘上顏色變成「馬賽克」質感 */
function noiseTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 16;
  const g = c.getContext('2d')!;
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      const v = 205 + Math.floor(Math.random() * 50);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(x, y, 1, 1);
    }
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 鍵盤按鍵貼圖 */
function keysTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 96;
  const g = c.getContext('2d')!;
  g.fillStyle = '#1b1c20';
  g.fillRect(0, 0, 32, 96);
  for (let row = 0; row < 6; row++)
    for (let k = 0; k < 15; k++) {
      // 鍵盤是直的拿：x＝排、y＝鍵
      const x = 2 + row * 5;
      const y = 2 + k * 6;
      const v = 70 + ((row * 7 + k * 3) % 5) * 8;
      g.fillStyle = `rgb(${v},${v},${v + 6})`;
      g.fillRect(x, y, 4, row === 5 && k > 4 && k < 10 ? 6 : 5);
    }
  g.fillStyle = '#d33';
  g.fillRect(2 + 1 * 5, 2 + 1 * 6, 4, 5);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

let NOISE: THREE.CanvasTexture | null = null;
let KEYS: THREE.CanvasTexture | null = null;
const matCache = new Map<string, THREE.MeshLambertMaterial>();

function mat(color: number, glow = false): THREE.MeshLambertMaterial {
  const key = `${color}_${glow}`;
  let m = matCache.get(key);
  if (!m) {
    NOISE ??= noiseTexture();
    m = new THREE.MeshLambertMaterial({ color, map: NOISE, emissive: glow ? 0x2a2a2a : 0x000000 });
    matCache.set(key, m);
  }
  return m;
}

function box(
  parent: THREE.Object3D,
  w: number, h: number, d: number,
  color: number | THREE.Material,
  x: number, y: number, z: number,
  rx = 0, ry = 0, rz = 0,
  glow = false,
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof color === 'number' ? mat(color, glow) : color);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

/** 圓柱（預設直立；rx＝π/2 變成前後向，rz＝π/2 變成左右向） */
function cyl(parent: THREE.Object3D, r: number, h: number, color: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 10), mat(color));
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

const SKIN = 0xf1c7a1;
const SLEEVE = 0x8ea9c9;
const CUFF = 0xe9eef4;

/** 右手：握把上的拳頭＋往鏡頭外延伸的袖子 */
function rightHand(g: THREE.Object3D, x = 0, y = -0.05, z = 0.03, tilt = -0.25): void {
  const h = new THREE.Group();
  h.position.set(x, y, z);
  h.rotation.x = tilt;
  box(h, 0.075, 0.085, 0.09, SKIN, 0.004, 0, 0);
  box(h, 0.03, 0.03, 0.05, SKIN, -0.045, 0.03, -0.02); // 拇指
  box(h, 0.1, 0.1, 0.06, CUFF, 0.01, -0.01, 0.07);
  box(h, 0.11, 0.11, 0.6, SLEEVE, 0.03, -0.03, 0.38, 0.12, -0.08, 0);
  g.add(h);
}

/** 左手：扶在護木下面，手臂往左下延伸 */
function leftHand(g: THREE.Object3D, x: number, y: number, z: number): void {
  const h = new THREE.Group();
  h.position.set(x, y, z);
  box(h, 0.085, 0.07, 0.09, SKIN, 0, 0, 0);
  box(h, 0.1, 0.09, 0.06, CUFF, -0.01, -0.02, 0.06, 0, 0.3, 0);
  box(h, 0.11, 0.11, 0.6, SLEEVE, -0.09, -0.1, 0.33, 0.25, 0.3, 0);
  g.add(h);
}

/** 改裝零件的霓虹發光材質（會呼吸閃爍） */
const neonMats: { m: THREE.MeshBasicMaterial; base: THREE.Color }[] = [];
const neonCache = new Map<number, THREE.MeshBasicMaterial>();
function neon(color: number): THREE.MeshBasicMaterial {
  let m = neonCache.get(color);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color });
    neonCache.set(color, m);
    neonMats.push({ m, base: new THREE.Color(color) });
  }
  return m;
}
/** 半透明光暈殼（加在發光零件外面） */
const haloCache = new Map<number, THREE.MeshBasicMaterial>();
function halo(color: number): THREE.MeshBasicMaterial {
  let m = haloCache.get(color);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false });
    haloCache.set(color, m);
  }
  return m;
}
/** 發光方塊＋外圈光暈 */
function glowBox(p: THREE.Object3D, w: number, h: number, d: number, color: number, x: number, y: number, z: number, rx = 0): void {
  box(p, w, h, d, neon(color), x, y, z, rx);
  box(p, w + 0.014, h + 0.014, d + 0.014, halo(color), x, y, z, rx);
}

/** 改裝零件：預設隱藏，買了才顯示（名字＝改裝 id） */
function modPart(g: THREE.Object3D, id: string): THREE.Group {
  const m = new THREE.Group();
  m.name = id;
  m.visible = false;
  g.add(m);
  return m;
}

// ───────────────────── 模型 ─────────────────────
export interface WeaponModel {
  root: THREE.Group;
  /** 槍身頂端的高度（瞄準時對齊準星用） */
  adsTop?: number;
  /** 會動的零件（沒有就是 undefined） */
  slide?: THREE.Object3D;
  pump?: THREE.Object3D;
  mag?: THREE.Object3D;
  closed?: THREE.Object3D;
  open?: THREE.Object3D;
  /** 槍口（模型座標） */
  muzzle: THREE.Vector3;
  /** 在鏡頭前的位置與角度 */
  pos: THREE.Vector3;
  rot: THREE.Euler;
  swing: SwingStyle;
}

type SwingStyle = 'slash' | 'sweep' | 'thrust' | 'slam' | 'golf' | 'throw' | 'bash';

/** 建模型；hands=false 給地上的拾取物用 */
export function buildWeaponModel(id: WeaponId, hands = true): WeaponModel {
  const root = new THREE.Group();
  const g = new THREE.Group();
  root.add(g);
  const m: WeaponModel = {
    root,
    muzzle: new THREE.Vector3(0, 0, -0.3),
    pos: new THREE.Vector3(0.2, -0.2, -0.42),
    rot: new THREE.Euler(0, 0, 0),
    swing: 'bash',
  };
  switch (id) {
    case 'stapler': {
      // 訂書手槍：訂書機壓桿＝滑套，訂書針匣＝彈匣
      box(g, 0.062, 0.034, 0.3, 0x9ba2ab, 0, 0, -0.09); // 底座（金屬）
      const slide = new THREE.Group();
      box(slide, 0.068, 0.05, 0.29, 0x1f2026, 0, 0.042, -0.085);
      box(slide, 0.07, 0.014, 0.2, 0xc8392c, 0, 0.05, -0.1); // 紅色品牌條
      box(slide, 0.02, 0.016, 0.02, 0x111111, 0, 0.074, 0.04); // 照門
      box(slide, 0.012, 0.016, 0.014, 0xf0d040, 0, 0.074, -0.215, 0, 0, 0, true); // 準星
      g.add(slide);
      m.slide = slide;
      box(g, 0.05, 0.03, 0.035, 0xd7dbe0, 0, 0.018, -0.25); // 出針口
      box(g, 0.054, 0.14, 0.072, 0x2a2b31, 0, -0.07, 0.025, -0.25); // 握把
      box(g, 0.056, 0.05, 0.074, 0x3d3f47, 0, -0.04, 0.012, -0.25); // 握把紋
      box(g, 0.012, 0.012, 0.07, 0x2a2b31, 0, -0.05, -0.045); // 扳機護弓
      box(g, 0.012, 0.035, 0.012, 0x2a2b31, 0, -0.035, -0.08);
      box(g, 0.01, 0.03, 0.01, 0xb5b9bf, 0, -0.03, -0.035); // 扳機
      const mag = new THREE.Group();
      box(mag, 0.036, 0.1, 0.05, 0xd2d6dc, 0, -0.08, 0.03, -0.25);
      box(mag, 0.058, 0.022, 0.078, 0xe08a2a, 0, -0.145, 0.05, -0.25); // 匣底（橘）
      g.add(mag);
      m.mag = mag;
      // 改裝：防滑握把貼、強化彈簧、雷射指示器
      const grip = modPart(g, 'mod_stapler_grip');
      box(grip, 0.06, 0.09, 0.078, 0x3f7a46, 0, -0.075, 0.028, -0.25);
      for (let i = 0; i < 3; i++) box(grip, 0.062, 0.008, 0.08, 0x2a5530, 0, -0.05 - i * 0.025, 0.02 + i * 0.006, -0.25);
      // 槍身兩側的綠色防滑條（從上面看得到）
      glowBox(grip, 0.006, 0.012, 0.2, 0x50ff80, 0.037, 0.03, -0.09);
      glowBox(grip, 0.006, 0.012, 0.2, 0x50ff80, -0.037, 0.03, -0.09);
      const spring = modPart(g, 'mod_stapler_spring');
      box(spring, 0.05, 0.012, 0.08, 0x2a2b31, 0, 0.074, 0.02);
      for (let i = 0; i < 5; i++) glowBox(spring, 0.03, 0.03, 0.006, 0xffa030, 0, 0.095, -0.012 + i * 0.016);
      const laser = modPart(g, 'mod_stapler_laser');
      // 掛在右側的雷射盒＋一道往前的紅色光束
      box(laser, 0.04, 0.04, 0.12, 0x202024, 0.058, 0.03, -0.16);
      box(laser, 0.024, 0.01, 0.04, 0x202024, 0.036, 0.03, -0.16);
      glowBox(laser, 0.022, 0.022, 0.006, 0xff3030, 0.058, 0.03, -0.222);
      glowBox(laser, 0.006, 0.02, 0.06, 0xff3030, 0.08, 0.03, -0.16);
      // 光束只在瞄準時出現（ViewModel.update 控制）
      box(laser, 0.004, 0.004, 3, halo(0xff2020), 0.058, 0.03, -1.72).name = 'laser_beam';
      if (hands) rightHand(g, 0, -0.06, 0.03);
      m.muzzle.set(0, 0.02, -0.28);
      m.adsTop = 0.082;
      m.pos.set(0.19, -0.17, -0.42);
      m.rot.set(0.02, 0.05, 0);
      break;
    }
    case 'shredder': {
      // 碎紙霰彈槍：方方正正的碎紙機，前面的進紙口就是槍口
      box(g, 0.13, 0.12, 0.42, 0xb9bdc3, 0, 0.07, -0.17);
      box(g, 0.134, 0.022, 0.42, 0x50535a, 0, 0.13, -0.17);
      box(g, 0.1, 0.018, 0.012, 0x050505, 0, 0.09, -0.382); // 進紙口
      box(g, 0.016, 0.016, 0.012, 0x40ff70, 0.048, 0.115, -0.382, 0, 0, 0, true); // 綠燈
      box(g, 0.136, 0.045, 0.12, 0xe8e1cc, 0, 0.055, -0.08); // 貼紙
      box(g, 0.138, 0.012, 0.03, 0xd04030, 0, 0.055, -0.08);
      const pump = new THREE.Group();
      box(pump, 0.08, 0.055, 0.14, 0x2b2d33, 0, -0.012, -0.28);
      for (let i = 0; i < 3; i++) box(pump, 0.084, 0.008, 0.012, 0x45484f, 0, 0.0, -0.32 + i * 0.035);
      g.add(pump);
      m.pump = pump;
      box(g, 0.05, 0.045, 0.2, 0x3a3c42, 0, 0.0, -0.1); // 下護木
      box(g, 0.054, 0.14, 0.07, 0x2b2d33, 0, -0.06, 0.02, -0.3); // 握把
      box(g, 0.085, 0.095, 0.1, 0x8f949b, 0, 0.05, 0.08); // 槍托
      const mag = new THREE.Group();
      box(mag, 0.09, 0.035, 0.11, 0xeeeadf, 0, -0.012, -0.1); // 廢紙捆
      box(mag, 0.092, 0.008, 0.112, 0x7a5a30, 0, -0.012, -0.1);
      g.add(mag);
      m.mag = mag;
      // 改裝：集束進紙口、減震槍托、渦輪馬達
      const choke = modPart(g, 'mod_shredder_choke');
      box(choke, 0.16, 0.08, 0.07, 0x4a4d55, 0, 0.09, -0.415);
      box(choke, 0.1, 0.012, 0.072, 0x050505, 0, 0.09, -0.416);
      glowBox(choke, 0.162, 0.01, 0.02, 0xffa030, 0, 0.13, -0.41);
      glowBox(choke, 0.01, 0.08, 0.02, 0xffa030, 0.08, 0.09, -0.41);
      glowBox(choke, 0.01, 0.08, 0.02, 0xffa030, -0.08, 0.09, -0.41);
      const stock = modPart(g, 'mod_shredder_stock');
      box(stock, 0.095, 0.11, 0.035, 0x151515, 0, 0.05, 0.145);
      box(stock, 0.088, 0.02, 0.1, 0xc84a2a, 0, 0.1, 0.09);
      glowBox(stock, 0.09, 0.008, 0.1, 0xff4040, 0, 0.113, 0.09);
      const turbo = modPart(g, 'mod_shredder_turbo');
      // 頂上的渦輪散熱罩
      box(turbo, 0.09, 0.04, 0.16, 0x30343a, 0, 0.16, -0.2);
      for (let i = 0; i < 4; i++) glowBox(turbo, 0.07, 0.008, 0.016, 0x5fd8ff, 0, 0.183, -0.26 + i * 0.04);
      box(turbo, 0.02, 0.08, 0.12, 0x30343a, 0.075, 0.07, -0.2);
      for (let i = 0; i < 3; i++) glowBox(turbo, 0.008, 0.012, 0.1, 0x5fd8ff, 0.087, 0.045 + i * 0.024, -0.2);
      if (hands) {
        rightHand(g, 0, -0.06, 0.03, -0.3);
        leftHand(g, -0.01, -0.06, -0.28);
      }
      m.muzzle.set(0, 0.09, -0.4);
      m.adsTop = 0.142;
      m.pos.set(0.2, -0.21, -0.52);
      m.rot.set(0.03, 0.06, 0);
      break;
    }
    case 'nailgun': {
      // 釘槍（v1.21 改版）：青綠色氣動釘槍，前面一支橘色高壓氣缸，左側掛一個捲釘鼓，屁股接橘色氣管
      // 跟碎紙機（灰色大方盒）一眼就分得出來：細長、圓的零件多、顏色是青綠＋橘
      const TEAL = 0x17998f;
      const TEAL_D = 0x0d5f59;
      const ORANGE = 0xff7a1a;
      box(g, 0.06, 0.06, 0.3, TEAL, 0, 0.055, -0.08); // 機身（細長）
      box(g, 0.064, 0.014, 0.3, TEAL_D, 0, 0.088, -0.08); // 上緣
      cyl(g, 0.05, 0.11, ORANGE, 0, 0.085, -0.22); // 直立的高壓氣缸
      cyl(g, 0.054, 0.02, 0x1c1c1f, 0, 0.145, -0.22); // 氣缸頂蓋
      cyl(g, 0.054, 0.016, 0x1c1c1f, 0, 0.028, -0.22);
      box(g, 0.012, 0.024, 0.012, 0xff3030, 0.045, 0.11, -0.22, 0, 0, 0, true); // 氣壓警示燈
      box(g, 0.028, 0.028, 0.24, 0xc9cdd3, 0, 0.035, -0.33); // 細長擊釘槍管
      box(g, 0.05, 0.012, 0.03, 0xc9cdd3, 0, 0.052, -0.44); // 安全頂桿（U 字）
      box(g, 0.012, 0.05, 0.03, 0xc9cdd3, 0.02, 0.035, -0.44);
      box(g, 0.012, 0.05, 0.03, 0xc9cdd3, -0.02, 0.035, -0.44);
      box(g, 0.05, 0.13, 0.064, 0x1c1c1f, 0, -0.055, 0.045, -0.2); // 握把
      box(g, 0.052, 0.03, 0.066, ORANGE, 0, -0.005, 0.03, -0.2); // 握把上的橘色護套
      box(g, 0.012, 0.012, 0.07, TEAL_D, 0, -0.035, -0.03); // 扳機護弓
      box(g, 0.01, 0.03, 0.01, 0xb5b9bf, 0, -0.02, -0.02); // 扳機
      // 屁股的快速接頭＋往下垂的氣管
      cyl(g, 0.012, 0.03, 0xb08a2a, 0, -0.125, 0.085, Math.PI / 2);
      for (let i = 0; i < 3; i++) box(g, 0.018, 0.018, 0.04, ORANGE, 0, -0.14 - i * 0.03, 0.1 + i * 0.012, -0.9);
      const mag = new THREE.Group();
      // 左側的捲釘鼓（換彈時拆下來）
      cyl(mag, 0.07, 0.045, 0xd23b2a, -0.06, -0.005, -0.2, 0, 0, Math.PI / 2);
      cyl(mag, 0.05, 0.047, 0xd8dce2, -0.06, -0.005, -0.2, 0, 0, Math.PI / 2); // 一圈釘子
      cyl(mag, 0.018, 0.05, 0x1c1c1f, -0.06, -0.005, -0.2, 0, 0, Math.PI / 2);
      box(mag, 0.03, 0.02, 0.06, 0xd8dce2, -0.03, 0.02, -0.24); // 進釘口
      g.add(mag);
      m.mag = mag;
      // 改裝：前握把、高速電池、加長槍管
      const fg = modPart(g, 'mod_nailgun_grip');
      box(fg, 0.045, 0.11, 0.05, 0x1c1c1f, 0, -0.04, -0.33);
      glowBox(fg, 0.008, 0.08, 0.01, 0x50ff80, 0.026, -0.04, -0.33);
      glowBox(fg, 0.054, 0.008, 0.06, 0x50ff80, 0, 0.005, -0.33);
      const bat = modPart(g, 'mod_nailgun_battery');
      box(bat, 0.11, 0.07, 0.15, 0x1d3a6a, 0, -0.14, 0.06);
      glowBox(bat, 0.112, 0.012, 0.152, 0x5fd8ff, 0, -0.11, 0.06);
      // 槍身上方的電量燈條
      box(bat, 0.05, 0.016, 0.09, 0x202124, 0, 0.095, 0.0);
      for (let i = 0; i < 4; i++) glowBox(bat, 0.012, 0.01, 0.016, 0x5fd8ff, -0.018 + i * 0.012, 0.107, 0.0);
      const brl = modPart(g, 'mod_nailgun_barrel');
      box(brl, 0.046, 0.046, 0.15, 0x3a3a3e, 0, 0.035, -0.51);
      for (let i = 0; i < 3; i++) glowBox(brl, 0.05, 0.05, 0.01, 0xff4a4a, 0, 0.035, -0.46 - i * 0.04);
      box(brl, 0.02, 0.016, 0.2, 0x555559, 0, 0.068, -0.47); // 散熱片
      if (hands) {
        rightHand(g, 0, -0.065, 0.045, -0.2);
        leftHand(g, -0.005, -0.005, -0.3);
      }
      m.muzzle.set(0, 0.035, -0.45);
      m.adsTop = 0.122;
      m.pos.set(0.2, -0.2, -0.5);
      m.rot.set(0.02, 0.05, 0);
      break;
    }
    case 'toner': {
      // 碳粉匣：拉開封條丟出去
      const mag = new THREE.Group();
      box(mag, 0.3, 0.075, 0.075, 0x1a1a1f, 0, 0.02, -0.04);
      box(mag, 0.11, 0.078, 0.078, 0xdedede, 0.02, 0.02, -0.04);
      box(mag, 0.04, 0.08, 0.08, 0xff8a1e, -0.13, 0.02, -0.04, 0, 0, 0, true); // 封條
      box(mag, 0.02, 0.03, 0.03, 0x444444, 0.16, 0.02, -0.04);
      mag.rotation.y = 0.35;
      g.add(mag);
      m.mag = mag;
      if (hands) rightHand(g, 0.03, -0.03, 0.0, 0.1);
      m.pos.set(0.23, -0.2, -0.52);
      m.swing = 'throw';
      break;
    }
    case 'cutter': {
      // 重型美工刀（18mm 大刀片）：黃色刀身、黑色防滑膠條、金屬刀頭、整片推出來的長刀片
      box(g, 0.056, 0.05, 0.27, 0xf5b820, 0, 0.0, -0.02); // 刀身
      box(g, 0.058, 0.02, 0.2, 0x1c1c1f, 0, -0.022, 0.0); // 下緣膠條
      for (let i = 0; i < 6; i++) box(g, 0.06, 0.03, 0.012, 0x1c1c1f, 0, -0.008, 0.08 - i * 0.03); // 防滑紋
      box(g, 0.05, 0.044, 0.06, 0xb9bfc7, 0, 0.004, -0.17); // 金屬刀頭
      box(g, 0.052, 0.008, 0.06, 0x8a9098, 0, 0.026, -0.17);
      box(g, 0.022, 0.02, 0.05, 0x2a2a2e, 0, 0.034, -0.07); // 推鈕
      for (let i = 0; i < 3; i++) box(g, 0.024, 0.004, 0.006, 0x55555a, 0, 0.046, -0.085 + i * 0.012);
      box(g, 0.03, 0.03, 0.02, 0x1c1c1f, 0, 0.0, 0.12); // 尾蓋
      // 刀片：推出來一大截，斜的刀尖、一節一節的折線
      const blade = new THREE.Group();
      box(blade, 0.008, 0.04, 0.22, 0xe8edf3, 0, 0.0, -0.3, 0, 0, 0, true);
      box(blade, 0.009, 0.01, 0.22, 0xffffff, 0, -0.016, -0.3, 0, 0, 0, true); // 刀鋒（亮）
      for (let i = 0; i < 5; i++) box(blade, 0.0095, 0.04, 0.003, 0x9aa3ad, 0, 0.0, -0.21 - i * 0.04, 0, 0.0, 0.0);
      box(blade, 0.008, 0.028, 0.03, 0xe8edf3, 0, 0.006, -0.42, 0, 0, 0, true);
      box(blade, 0.008, 0.014, 0.02, 0xe8edf3, 0, 0.012, -0.44, 0, 0, 0, true); // 刀尖
      g.add(blade);
      if (hands) rightHand(g, 0, -0.012, 0.03, 0);
      m.pos.set(0.24, -0.21, -0.5);
      m.rot.set(0.4, 0.18, -0.12);
      m.swing = 'slash';
      break;
    }
    case 'keyboard': {
      // 鍵盤：抓著一端橫掃
      KEYS ??= keysTexture();
      box(g, 0.17, 0.025, 0.5, 0x2a2c32, 0, 0, -0.22);
      const keys = new THREE.MeshLambertMaterial({ map: KEYS });
      box(g, 0.155, 0.006, 0.47, keys, 0, 0.015, -0.22);
      box(g, 0.012, 0.012, 0.25, 0x111111, 0.07, -0.01, 0.1, 0.4); // 電線
      if (hands) rightHand(g, 0.03, -0.035, 0.0, 0);
      m.pos.set(0.24, -0.18, -0.4);
      m.rot.set(0.35, 0.2, 0.55);
      m.swing = 'sweep';
      break;
    }
    case 'umbrella': {
      // 長柄雨傘：收著是長棍，按右鍵撐開擋子彈
      box(g, 0.018, 0.018, 0.8, 0x18181c, 0, 0, -0.36);
      box(g, 0.032, 0.032, 0.13, 0x6b3f22, 0, 0, 0.05); // 握把
      box(g, 0.032, 0.09, 0.032, 0x6b3f22, 0, -0.04, 0.11);
      const closed = new THREE.Group();
      box(closed, 0.065, 0.065, 0.46, 0x1f2b4c, 0, 0, -0.44);
      box(closed, 0.045, 0.045, 0.1, 0x1f2b4c, 0, 0, -0.7);
      box(closed, 0.07, 0.03, 0.03, 0x6b3f22, 0, 0, -0.36); // 綁帶
      box(closed, 0.012, 0.012, 0.06, 0xc0c4ca, 0, 0, -0.78);
      g.add(closed);
      m.closed = closed;
      const open = new THREE.Group();
      const canopy = new THREE.MeshLambertMaterial({ color: 0x24325a, map: (NOISE ??= noiseTexture()), side: THREE.DoubleSide, transparent: true, opacity: 0.62, depthWrite: false });
      const trim = new THREE.MeshLambertMaterial({ color: 0xd8c050, map: NOISE, side: THREE.DoubleSide });
      for (let i = 0; i < 4; i++) box(open, 0.95, 0.38, 0.02, canopy, 0, 0, 0, 0, 0, (i * Math.PI) / 4);
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4 + Math.PI / 8;
        box(open, 0.06, 0.06, 0.03, trim, Math.cos(a) * 0.44, Math.sin(a) * 0.44, 0.005);
      }
      box(open, 0.03, 0.03, 0.06, 0xc0c4ca, 0, 0, -0.03);
      open.position.z = -0.5;
      open.visible = false;
      g.add(open);
      m.open = open;
      if (hands) rightHand(g, 0, -0.03, 0.06, 0);
      m.pos.set(0.22, -0.18, -0.36);
      m.rot.set(0.25, 0.12, -0.15);
      m.swing = 'thrust';
      break;
    }
    case 'extinguisher': {
      // 滅火器：很重，往下砸
      box(g, 0.13, 0.34, 0.13, 0xc8202a, 0, -0.2, -0.05);
      box(g, 0.1, 0.34, 0.15, 0xc8202a, 0, -0.2, -0.05);
      box(g, 0.15, 0.34, 0.1, 0xc8202a, 0, -0.2, -0.05);
      box(g, 0.152, 0.08, 0.152, 0xf0f0ea, 0, -0.17, -0.05); // 標籤
      box(g, 0.154, 0.02, 0.154, 0x2a2a2a, 0, -0.37, -0.05); // 底
      box(g, 0.06, 0.06, 0.06, 0x1b1b1b, 0, -0.005, -0.05); // 頭
      box(g, 0.03, 0.015, 0.13, 0xc9cdd3, 0, 0.035, -0.02); // 壓把
      box(g, 0.03, 0.03, 0.01, 0xf4f4f4, 0.035, 0.0, -0.05); // 壓力錶
      box(g, 0.02, 0.02, 0.16, 0x151515, 0, 0.0, -0.15, -0.6); // 管子
      box(g, 0.03, 0.03, 0.06, 0x151515, 0, -0.06, -0.22);
      if (hands) rightHand(g, 0, 0.03, 0.0, 1.1);
      m.pos.set(0.27, -0.05, -0.62);
      m.rot.set(0.1, 0.35, 0.18);
      m.swing = 'slam';
      break;
    }
    case 'golf': {
      // 高爾夫球桿：按住蓄力，放開揮
      box(g, 0.032, 0.032, 0.24, 0x161616, 0, 0, 0.0); // 握把
      box(g, 0.012, 0.012, 0.8, 0xc4c9d0, 0, 0, -0.5);
      box(g, 0.1, 0.045, 0.04, 0xd5d9df, 0.035, 0, -0.9); // 桿頭
      box(g, 0.012, 0.03, 0.03, 0x222222, 0.0, 0, -0.86);
      if (hands) rightHand(g, 0, -0.035, 0.04, -0.6);
      // 球桿往右前方立著，桿頭在上面
      m.pos.set(0.27, -0.3, -0.45);
      m.rot.set(0.65, 0.2, -0.35);
      m.swing = 'golf';
      break;
    }
  }
  return m;
}

// ───────────────────── 動畫 ─────────────────────
export interface ViewInfo {
  moving: boolean;
  airborne: boolean;
  yaw: number;
  pitch: number;
  /** 0..1：周圍亮度（手電筒開著會亮一些） */
  light: number;
  /** 雨傘撐開 */
  blocking: boolean;
  /** 0..1：高爾夫球桿蓄力 */
  charge: number;
  /** 0..1：瞄準（槍移到畫面中間） */
  aim: number;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export class ViewModel {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.01, 5);
  visible = false;
  private models = new Map<WeaponId, WeaponModel>();
  private cur: WeaponModel | null = null;
  private curId: WeaponId | null = null;
  private holder = new THREE.Group();
  private ambient = new THREE.AmbientLight(0xffffff, 1);
  private sun = new THREE.DirectionalLight(0xffffff, 1);
  private flash: THREE.Mesh;
  private flashLight = new THREE.PointLight(0xffd890, 0, 1.6, 1.5);
  /** 美工刀的弧光：從右上往左下劃開的一道光 */
  private arc: THREE.Mesh;
  /** 弧光外圍的淡淡光暈 */
  private arcGlow: THREE.Mesh;
  private arcSeg = 32;
  private t = { equip: 1, fire: 9, kick: 1, reload: -1, reloadDur: 1, swing: -1, swingDur: 0.3, block: 0, charge: 0 };
  private bob = 0;
  private sway = { x: 0, y: 0 };
  private lastYaw = 0;
  private lastPitch = 0;

  constructor() {
    this.scene.add(this.ambient, this.sun, this.holder, this.flashLight);
    this.sun.position.set(-0.6, 1, 0.5);
    this.flash = new THREE.Mesh(
      new THREE.BoxGeometry(0.07, 0.07, 0.07),
      new THREE.MeshBasicMaterial({ color: 0xfff0b0, transparent: true, opacity: 0.95, depthWrite: false }),
    );
    this.flash.visible = false;
    this.holder.add(this.flash);
    // 弧光：圓環的一段（75°→200°），中心在畫面右下；頂點顏色控制亮度（加法混色＝越暗越透明）
    const ring = new THREE.RingGeometry(0.3, 0.335, this.arcSeg, 1, (55 * Math.PI) / 180, (135 * Math.PI) / 180);
    ring.setAttribute('color', new THREE.BufferAttribute(new Float32Array(ring.attributes.position.count * 3), 3));
    this.arc = new THREE.Mesh(
      ring,
      new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, side: THREE.DoubleSide }),
    );
    this.arc.position.set(0.1, -0.17, -0.55);
    this.arc.rotation.x = -0.25;
    this.arc.renderOrder = 10;
    this.arc.visible = false;
    this.scene.add(this.arc);
    const ring2 = new THREE.RingGeometry(0.285, 0.36, this.arcSeg, 1, (55 * Math.PI) / 180, (135 * Math.PI) / 180);
    ring2.setAttribute('color', new THREE.BufferAttribute(new Float32Array(ring2.attributes.position.count * 3), 3));
    this.arcGlow = new THREE.Mesh(ring2, (this.arc.material as THREE.Material).clone());
    this.arcGlow.position.copy(this.arc.position);
    this.arcGlow.rotation.copy(this.arc.rotation);
    this.arcGlow.renderOrder = 9;
    this.arcGlow.visible = false;
    this.scene.add(this.arcGlow);
  }

  /** u：揮刀進度 0..1。刀光頭跟著刀走，尾巴拖在後面慢慢淡掉 */
  private updateArc(u: number): void {
    const head = smooth(0.22, 0.62, u);
    const tail = Math.max(0, head - 0.55) + smooth(0.55, 1, u) * 0.6;
    const fade = 1 - smooth(0.7, 1, u);
    const show = u >= 0 && head > tail + 0.01 && fade > 0.01;
    this.arc.visible = show;
    this.arcGlow.visible = show;
    if (!show) return;
    const glow = this.arcGlow.geometry.attributes.color as THREE.BufferAttribute;
    const col = this.arc.geometry.attributes.color as THREE.BufferAttribute;
    const n = this.arcSeg + 1;
    // 頂點：第 0 列是內圈、第 1 列是外圈；每列 n 個（角度遞增＝從右上往左下）
    for (let j = 0; j < 2; j++)
      for (let i = 0; i < n; i++) {
        const t = i / this.arcSeg;
        let k = t > head || t < tail ? 0 : (t - tail) / Math.max(0.001, head - tail);
        k = k * k * fade * (j ? 0.9 : 0.25);
        // 刀頭附近白熱，往後變成冷藍
        const hot = Math.max(0, 1 - (head - t) * 8);
        col.setXYZ(j * n + i, (0.25 + 0.65 * hot) * k, (0.6 + 0.35 * hot) * k, 1.0 * k);
        const gk = (j ? k / 0.9 : k / 0.25) * 0.22;
        glow.setXYZ(j * n + i, 0.15 * gk, 0.45 * gk, 0.9 * gk);
      }
    col.needsUpdate = true;
    glow.needsUpdate = true;
  }

  resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  private mods = new Set<string>();
  private model(id: WeaponId): WeaponModel {
    let m = this.models.get(id);
    if (!m) {
      m = buildWeaponModel(id);
      m.root.visible = false;
      this.holder.add(m.root);
      this.models.set(id, m);
      this.applyMods(m);
    }
    return m;
  }
  private applyMods(m: WeaponModel): void {
    m.root.traverse((o) => {
      if (o.name.startsWith('mod_')) o.visible = this.mods.has(o.name);
    });
  }
  /** 顯示買了的改裝零件 */
  setMods(owned: Set<string>): void {
    this.mods = owned;
    for (const m of this.models.values()) this.applyMods(m);
  }

  equip(id: WeaponId | null): void {
    if (this.cur) this.cur.root.visible = false;
    this.curId = id;
    this.cur = id ? this.model(id) : null;
    if (this.cur) {
      this.cur.root.visible = true;
      if (this.cur.mag) this.cur.mag.visible = true;
    }
    this.t.equip = 0;
    this.t.reload = -1;
    this.t.swing = -1;
    this.t.fire = 9;
  }

  fire(kick = 1): void {
    this.t.fire = 0;
    this.t.kick = kick;
    if (!this.cur) return;
    // 槍口閃光跟雷射同色
    const col = this.curId === 'shredder' ? 0xffc080 : this.curId === 'nailgun' ? 0xff8080 : 0xb0f4ff;
    (this.flash.material as THREE.MeshBasicMaterial).color.setHex(col);
    this.flashLight.color.setHex(col);
    this.flash.position.copy(this.cur.muzzle);
    if (this.curId === 'nailgun' && this.mods.has('mod_nailgun_barrel')) this.flash.position.z -= 0.13;
    this.flash.scale.setScalar(0.7 + kick * 0.5 + Math.random() * 0.4);
    this.flash.rotation.z = Math.random() * Math.PI;
  }

  swing(): void {
    this.t.swing = 0;
    const s = this.cur?.swing;
    this.t.swingDur = s === 'slam' ? 0.75 : s === 'sweep' ? 0.45 : s === 'golf' ? 0.42 : s === 'throw' ? 0.6 : s === 'thrust' ? 0.32 : 0.28;
  }

  reload(sec: number): void {
    this.t.reload = 0;
    this.t.reloadDur = Math.max(0.3, sec);
  }

  private pulse = 0;
  update(dt: number, v: ViewInfo): void {
    const m = this.cur;
    if (!m) return;
    const t = this.t;
    this.pulse += dt;
    const glow = 0.8 + 0.2 * Math.sin(this.pulse * 4);
    for (const n of neonMats) n.m.color.copy(n.base).multiplyScalar(glow);
    const beam = m.root.getObjectByName('laser_beam');
    if (beam) beam.visible = v.aim > 0.5;
    t.equip = Math.min(1, t.equip + dt / 0.3);
    t.fire += dt;
    if (t.reload >= 0) {
      t.reload += dt / t.reloadDur;
      if (t.reload >= 1) t.reload = -1;
    }
    if (t.swing >= 0) {
      t.swing += dt / t.swingDur;
      if (t.swing >= 1) t.swing = -1;
    }
    t.block += ((v.blocking ? 1 : 0) - t.block) * Math.min(1, dt * 14);
    t.charge += (v.charge - t.charge) * Math.min(1, dt * 18);

    // 亮度
    this.ambient.intensity = 0.55 + v.light * 1.1;
    this.sun.intensity = 0.4 + v.light * 1.4;

    // 轉頭時武器落後一點（甩動感）
    let dy = v.yaw - this.lastYaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    const dp = v.pitch - this.lastPitch;
    this.lastYaw = v.yaw;
    this.lastPitch = v.pitch;
    const k = Math.min(1, dt * 10);
    const clamp = (x: number, a: number) => Math.max(-a, Math.min(a, x));
    this.sway.x += (clamp(dy * 0.9, 0.05) - this.sway.x) * k;
    this.sway.y += (clamp(-dp * 0.9, 0.04) - this.sway.y) * k;

    const ground = !v.airborne;
    this.bob += dt * (v.moving && ground ? 9 : 0);
    const bobAmt = v.moving && ground ? 1 : 0;

    const p = new THREE.Vector3().copy(m.pos);
    const r = new THREE.Vector3(m.rot.x, m.rot.y, m.rot.z);
    // 瞄準：槍移到畫面中間、抬高，晃動變小
    const aim = v.aim;
    const still = 1 - 0.7 * aim;
    // 槍放在準心的右下方：準心周圍一定看得到（槍不會蓋過畫面中央）
    if (m.adsTop !== undefined && aim > 0) p.lerp(new THREE.Vector3(0.05, -m.adsTop - 0.07, m.pos.z - 0.1), aim);
    // 槍尾往右下偏一點，手臂才不會整片擋在畫面下方；槍口不往上翹
    r.y = r.y * (1 - aim) + 0.12 * aim;
    r.x = r.x * (1 - aim) - 0.02 * aim;
    r.z *= 1 - aim;
    p.x += (Math.sin(this.bob) * 0.012 * bobAmt + this.sway.x) * still;
    p.y += (-Math.abs(Math.cos(this.bob)) * 0.014 * bobAmt + this.sway.y + (v.airborne ? 0.02 : 0)) * still;
    r.y += this.sway.x * 1.5 * still;
    r.x += this.sway.y * 1.5 * still;
    // 呼吸
    const now = performance.now() / 1000;
    p.y += Math.sin(now * 1.6) * 0.003;

    // 拿出來
    const e = 1 - smooth(0, 1, t.equip);
    p.y -= e * 0.3;
    r.x -= e * 0.9;

    // 開火：往後彈＋上抬；滑套、泵動
    if (t.fire < 0.5) {
      const kk = t.kick;
      const back = Math.exp(-t.fire * 22) * kk;
      p.z += back * 0.05;
      p.y += back * 0.012;
      r.x += back * 0.16;
      if (this.curId === 'nailgun') {
        p.x += (Math.random() - 0.5) * 0.006 * back;
        p.y += (Math.random() - 0.5) * 0.006 * back;
      }
    }
    this.flash.visible = t.fire < 0.05 && !!m.muzzle;
    this.flashLight.intensity = t.fire < 0.06 ? 4 * Math.min(1.5, t.kick) : 0;
    if (m.slide) m.slide.position.z = t.fire < 0.12 ? Math.sin((t.fire / 0.12) * Math.PI) * 0.05 : 0;
    if (m.pump) {
      // 開火後拉一下
      const u = (t.fire - 0.16) / 0.3;
      m.pump.position.z = u > 0 && u < 1 ? Math.sin(u * Math.PI) * 0.09 : 0;
      if (u > 0 && u < 1) r.z += Math.sin(u * Math.PI) * 0.08;
    }

    // 換彈：壓低側翻，彈匣往下掉，再裝新的
    if (t.reload >= 0 && m.mag) {
      const u = t.reload;
      const env = smooth(0, 0.18, u) * (1 - smooth(0.82, 1, u));
      p.y -= env * 0.07;
      p.x -= env * 0.03;
      r.x -= env * 0.25;
      r.z += env * 0.55;
      const out = smooth(0.15, 0.32, u) * (1 - smooth(0.52, 0.72, u));
      m.mag.position.y = -out * 0.32;
      m.mag.visible = out < 0.95;
      // 最後拉滑套／泵動
      const rack = u > 0.78 && u < 0.92 ? Math.sin(((u - 0.78) / 0.14) * Math.PI) : 0;
      if (m.slide) m.slide.position.z = rack * 0.06;
      if (m.pump) m.pump.position.z = rack * 0.09;
    } else if (m.mag && this.curId !== 'toner') {
      m.mag.position.y = 0;
      m.mag.visible = true;
    }

    // 近戰揮擊
    this.updateArc(t.swing >= 0 && this.curId === 'cutter' ? t.swing : -1);
    if (t.swing >= 0) this.applySwing(m.swing, t.swing, p, r, m);
    else if (this.curId === 'toner' && m.mag) m.mag.visible = true;

    // 高爾夫蓄力：往後拉、微抖
    if (t.charge > 0.01 && this.curId === 'golf') {
      const c = t.charge;
      p.x += c * 0.12;
      p.y += c * 0.1;
      r.z -= c * 1.1;
      r.x += c * 1.2;
      p.x += (Math.random() - 0.5) * 0.004 * c;
    }

    // 雨傘撐開
    if (m.open && m.closed) {
      const b = t.block;
      m.open.visible = b > 0.35;
      m.closed.visible = b <= 0.35;
      m.open.scale.setScalar(Math.max(0.2, b));
      // 傘面擋在下半部、半透明：還看得到準星
      p.lerp(new THREE.Vector3(0.03, -0.47, -0.5), b);
      r.x += (0.05 - r.x) * b;
      r.y *= 1 - b;
      r.z *= 1 - b;
    }

    m.root.position.copy(p);
    m.root.rotation.set(r.x, r.y, r.z);
    const mz = m.muzzle.clone();
    if (this.curId === 'nailgun' && this.mods.has('mod_nailgun_barrel')) mz.z -= 0.13;
    this.flash.position.copy(mz).applyEuler(m.root.rotation).add(p);
    this.flashLight.position.copy(this.flash.position);
  }

  private applySwing(s: SwingStyle, u: number, p: THREE.Vector3, r: THREE.Vector3, m: WeaponModel): void {
    const arc = Math.sin(u * Math.PI);
    switch (s) {
      case 'slash': {
        // 右上往左下斜劃
        const w = u < 0.3 ? u / 0.3 : 1;
        const a = u < 0.3 ? 0 : (u - 0.3) / 0.7;
        p.x += 0.06 * w - 0.26 * Math.sin(a * Math.PI * 0.5) * (1 - smooth(0.7, 1, u));
        p.y += 0.06 * w - 0.12 * a * (1 - smooth(0.7, 1, u));
        p.z -= arc * 0.1;
        r.z += 0.5 * w - 1.4 * a * (1 - smooth(0.7, 1, u));
        r.y += arc * 0.6;
        break;
      }
      case 'sweep': {
        // 先往右拉，再整片往左掃
        const back = u < 0.3 ? smooth(0, 0.3, u) : 1 - smooth(0.3, 0.55, u);
        const go = smooth(0.3, 0.55, u) * (1 - smooth(0.75, 1, u));
        p.x += back * 0.12 - go * 0.45;
        p.z -= go * 0.08;
        r.y += back * -0.5 + go * 1.4;
        r.z -= go * 0.5;
        break;
      }
      case 'thrust': {
        const go = u < 0.35 ? smooth(0, 0.35, u) : 1 - smooth(0.35, 1, u);
        p.z -= go * 0.32;
        p.x -= go * 0.12;
        r.x -= go * 0.2;
        r.y += go * 0.25;
        break;
      }
      case 'slam': {
        // 舉高再砸下
        const up = u < 0.45 ? smooth(0, 0.45, u) : 1 - smooth(0.45, 0.6, u);
        const down = smooth(0.45, 0.6, u) * (1 - smooth(0.75, 1, u));
        p.y += up * 0.22 - down * 0.12;
        p.x -= up * 0.08 + down * 0.1;
        p.z -= down * 0.1;
        r.x += up * 1.0 - down * 0.9;
        r.z -= up * 0.3;
        break;
      }
      case 'golf': {
        // 從蓄力位置往左下大力揮過去
        const go = smooth(0, 0.35, u) * (1 - smooth(0.65, 1, u));
        p.x -= go * 0.5;
        p.y -= go * 0.05;
        r.z += go * 1.8;
        r.y += go * 0.9;
        r.x -= go * 0.4;
        break;
      }
      case 'throw': {
        const back = u < 0.35 ? smooth(0, 0.35, u) : 1 - smooth(0.35, 0.5, u);
        const fwd = smooth(0.35, 0.5, u) * (1 - smooth(0.6, 1, u));
        p.y += back * 0.1 - fwd * 0.1;
        p.z += back * 0.1 - fwd * 0.2;
        r.x += back * 0.8 - fwd * 0.6;
        if (m.mag) m.mag.visible = u < 0.45 || u > 0.92;
        break;
      }
      default: {
        // 槍托敲
        p.x -= arc * 0.15;
        p.z -= arc * 0.12;
        r.y += arc * 0.6;
        r.z += arc * 0.3;
      }
    }
  }
}
