// 新怪物的像素圖：辦公椅蜘蛛、今日之星（立牌假人）、天花板上的爬行者。
// 畫布大小各自不同；介面和步態一樣（GaitFrames：正面／背面／發光／攻擊／頭的範圍），多了「還沒醒」、倒地、當機。
import * as THREE from 'three';
import { canvasTexture } from './textures';
import { px, line, outfitOf, SKIN, SKIN_SHADE, type GaitFrames } from './sprites';

export interface MonsterFrames extends GaitFrames {
  /** 還沒醒的樣子（普通的椅子、普通的立牌） */
  idle?: THREE.CanvasTexture;
  /** 倒地（橫放的圖，寬＝原本的高） */
  corpse?: THREE.CanvasTexture;
  /** 當機（撕裂） */
  glitch?: THREE.CanvasTexture[];
}

type Draw = (g: CanvasRenderingContext2D) => void;

/** 當機：每一列隨機左右錯開＋幾條彩色雜訊線 */
function glitchOf(w: number, h: number, draw: Draw): THREE.CanvasTexture[] {
  const out: THREE.CanvasTexture[] = [];
  for (let k = 0; k < 3; k++)
    out.push(
      canvasTexture(w, h, (g) => {
        draw(g);
        const img = g.getImageData(0, 0, w, h);
        const res = g.createImageData(w, h);
        for (let y = 0; y < h; y++) {
          const shift = Math.random() < 0.3 ? Math.floor(Math.random() * 7) - 3 : 0;
          for (let x = 0; x < w; x++) {
            const si = (y * w + Math.min(w - 1, Math.max(0, x - shift))) * 4;
            const di = (y * w + x) * 4;
            for (let c = 0; c < 4; c++) res.data[di + c] = img.data[si + c];
          }
        }
        g.clearRect(0, 0, w, h);
        g.putImageData(res, 0, 0);
        g.globalCompositeOperation = 'source-atop';
        g.fillStyle = ['#ff2a6d', '#05d9e8', '#d1f7ff'][k];
        for (let i = 0; i < 4; i++) g.fillRect(0, Math.floor(Math.random() * h), w, 1);
        g.globalCompositeOperation = 'source-over';
      }),
    );
  return out;
}

/** 倒地：轉 90 度平放、壓暗，底下一灘（血或灰） */
function corpseOf(w: number, h: number, draw: Draw, pool: string): THREE.CanvasTexture {
  return canvasTexture(h, w, (g) => {
    g.save();
    g.translate(h, 0);
    g.rotate(Math.PI / 2);
    draw(g);
    g.restore();
    g.globalCompositeOperation = 'source-atop';
    g.globalAlpha = 0.3;
    g.fillStyle = '#101010';
    g.fillRect(0, 0, h, w);
    g.globalCompositeOperation = 'destination-over';
    g.globalAlpha = 1;
    g.fillStyle = pool;
    const cx = h * 0.5;
    const cy = w * 0.5;
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const r = 2 + ((i * 7) % 3);
      g.fillRect(Math.round(cx + Math.cos(a) * h * 0.18 - r), Math.round(cy + Math.sin(a) * w * 0.12 - r / 2), r * 2, r);
    }
    g.globalCompositeOperation = 'source-over';
  });
}

function blackGlow(g: CanvasRenderingContext2D, w: number, h: number): void {
  g.fillStyle = '#000';
  g.fillRect(0, 0, w, h);
}

// ───────────────────── 辦公椅蜘蛛 ─────────────────────
// 網布椅背上擠出一張臉，五支腳的末端是人手（手指撐在地上）。畫布 28×22（約 1.1 × 0.87 公尺）
const CH_W = 28;
const CH_H = 22;
type ChairMode = 'idle' | 'walk' | 'attack';
function drawChair(g: CanvasRenderingContext2D, frame: number, facing: 'front' | 'back', glowOnly: boolean, mode: ChairMode): void {
  const atk = mode === 'attack';
  const dy = atk ? 2 : 0; // 撲過來：整張椅子往前倒
  if (glowOnly) {
    blackGlow(g, CH_W, CH_H);
    if (facing === 'front' && mode !== 'idle') {
      px(g, '#f4fff8', 11, 5 + dy, 2, 1);
      px(g, '#f4fff8', 15, 5 + dy, 2, 1);
    }
    return;
  }
  const FR = '#3a3c42';
  // 椅背
  px(g, FR, 8, 1 + dy, 12, 11);
  px(g, '#1c1d21', 9, 2 + dy, 10, 9);
  if (facing === 'front') {
    for (let y = 2; y < 11; y += 2) for (let x = 9 + ((y >> 1) % 2); x < 19; x += 2) px(g, '#2c2e34', x, y + dy, 1, 1);
    if (mode !== 'idle') {
      // 臉從網布裡擠出來（網布的線壓在臉上）
      px(g, '#c9b8a2', 10, 3 + dy, 8, 7);
      px(g, '#a89884', 10, 9 + dy, 8, 1);
      for (let x = 10; x < 18; x += 2) px(g, '#8a7c6c', x, 3 + dy, 1, 7);
      px(g, '#0a0a0a', 11, 5 + dy, 2, 2);
      px(g, '#0a0a0a', 15, 5 + dy, 2, 2);
      px(g, '#2a0808', 13, 7 + dy, 2, atk ? 3 : 2);
      if (atk) px(g, '#6a0e0e', 13, 8 + dy, 2, 1);
    }
  } else {
    px(g, '#202126', 9, 2 + dy, 10, 9);
    px(g, '#2c2d33', 12, 4 + dy, 4, 4);
  }
  // 扶手
  px(g, FR, 6, 9 + dy, 2, 2);
  px(g, FR, 20, 9 + dy, 2, 2);
  px(g, FR, 6, 11 + dy, 1, 2);
  px(g, FR, 21, 11 + dy, 1, 2);
  // 座墊、氣壓棒
  px(g, '#24252a', 6, 12 + dy, 16, 2);
  px(g, '#18191d', 6, 13 + dy, 16, 1);
  px(g, '#8a8f98', 13, 14 + dy, 2, Math.max(1, 3 - dy));
  // 五支腳：末端是手
  const a = frame ? 1 : -1;
  const feet: Array<[number, number]> = atk
    ? [[1, 21], [6, 21], [14, 21], [22, 21], [27, 21]]
    : [[2 + a, 21], [7 - a, frame ? 21 : 20], [14, frame ? 20 : 21], [21 + a, frame ? 20 : 21], [26 - a, 21]];
  for (const [fx, fy] of feet) line(g, '#2a2b30', 14, 17, fx, fy - 2, 1);
  for (const [fx, fy] of feet) {
    if (mode === 'idle') {
      px(g, '#111', fx - 1, fy - 1, 3, 2);
      continue;
    }
    px(g, SKIN, fx - 1, fy - 2, 3, 2);
    px(g, SKIN_SHADE, fx - 2, fy, 1, 1);
    px(g, SKIN_SHADE, fx, fy, 1, 1);
    px(g, SKIN_SHADE, fx + 2, fy, 1, 1);
  }
}

let chairCache: MonsterFrames | null = null;
export function chairFrames(): MonsterFrames {
  if (chairCache) return chairCache;
  const mk = (f: number, facing: 'front' | 'back', glow: boolean, mode: ChairMode) => canvasTexture(CH_W, CH_H, (g) => drawChair(g, f, facing, glow, mode));
  const draw0: Draw = (g) => drawChair(g, 0, 'front', false, 'walk');
  chairCache = {
    w: CH_W,
    h: CH_H,
    front: [mk(0, 'front', false, 'walk'), mk(1, 'front', false, 'walk')],
    back: [mk(0, 'back', false, 'walk'), mk(1, 'back', false, 'walk')],
    frontGlow: [mk(0, 'front', true, 'walk'), mk(1, 'front', true, 'walk')],
    attack: mk(0, 'front', false, 'attack'),
    attackGlow: mk(0, 'front', true, 'attack'),
    idle: mk(0, 'front', false, 'idle'),
    head: [[3, 9, 10, 17], [3, 9, 10, 17]],
    topPx: 1,
    glitch: glitchOf(CH_W, CH_H, draw0),
    corpse: corpseOf(CH_W, CH_H, (g) => drawChair(g, 0, 'front', false, 'attack'), '#3a0a0a'),
  };
  return chairCache;
}

// ───────────────────── 今日之星（立牌假人） ─────────────────────
// 人資部做的真人大小紙板立牌：西裝、紅綵帶、咧到耳根的笑容。背面是瓦楞紙和支架。畫布 24×42
const MN_W = 24;
const MN_H = 42;
function drawMannequin(g: CanvasRenderingContext2D, pose: number, facing: 'front' | 'back', glowOnly: boolean): void {
  const hx = pose === 2 ? 3 : 0; // 歪頭
  const hy = pose === 2 ? 1 : 0;
  if (glowOnly) {
    blackGlow(g, MN_W, MN_H);
    if (facing === 'front' && pose === 3) {
      px(g, '#ffffff', 9 + hx, 6 + hy, 1, 1);
      px(g, '#ffffff', 14 + hx, 6 + hy, 1, 1);
    }
    return;
  }
  const back = facing === 'back';
  const CARD = '#9a7b4f';
  const fill = (c: string, x: number, y: number, w: number, h: number) => px(g, back ? CARD : c, x, y, w, h);
  // 頭
  fill('#1a1410', 7 + hx, 1 + hy, 10, 3);
  fill('#f0d8bc', 7 + hx, 3 + hy, 10, 9);
  if (!back) {
    if (pose === 3) {
      // 眼睛睜開了
      px(g, '#0a0a0a', 8 + hx, 5 + hy, 3, 2);
      px(g, '#0a0a0a', 13 + hx, 5 + hy, 3, 2);
    } else {
      // 印刷的笑眼（彎彎的）
      for (const ex of [8, 13]) {
        px(g, '#1a1410', ex + hx, 6 + hy, 1, 1);
        px(g, '#1a1410', ex + 1 + hx, 5 + hy, 1, 1);
        px(g, '#1a1410', ex + 2 + hx, 6 + hy, 1, 1);
      }
    }
    px(g, '#e8a0a0', 8 + hx, 8 + hy, 1, 1);
    px(g, '#e8a0a0', 15 + hx, 8 + hy, 1, 1);
    // 咧到耳根的笑：一整排牙
    px(g, '#c0605a', 8 + hx, 9 + hy, 8, 2);
    px(g, '#ffffff', 9 + hx, 9 + hy, 6, 1);
    px(g, '#ffffff', 9 + hx, 10 + hy, 6, 1);
    for (let x = 10; x < 15; x += 2) px(g, '#c8c8c8', x + hx, 9 + hy, 1, 2);
    px(g, '#c8a874', 7 + hx, 3 + hy, 1, 9); // 紙板的厚度
  }
  fill('#d8bc9c', 11, 12, 2, 1);
  // 西裝、綵帶
  fill('#2b3a5a', 6, 13, 12, 14);
  if (!back) {
    px(g, '#f4f2ea', 11, 13, 2, 4);
    px(g, '#8a1a1a', 11, 15, 2, 5);
    for (let i = 0; i < 12; i++) px(g, '#c22a2a', 6 + i, 14 + i, 2, 1);
    px(g, '#e8c04a', 11, 19, 2, 2);
    px(g, '#c8a874', 6, 13, 1, 14);
  }
  // 手（每個姿勢不同）
  const arm = (x0: number, y0: number, x1: number, y1: number) => line(g, back ? CARD : '#22304a', x0, y0, x1, y1, 2);
  const hand = (x: number, y: number) => px(g, back ? CARD : '#f0d8bc', x, y, 2, 2);
  if (pose === 0) {
    // 比讚
    arm(5, 14, 4, 25);
    hand(3, 25);
    arm(18, 14, 20, 19);
    arm(20, 19, 16, 18);
    hand(15, 16);
    if (!back) px(g, '#f0d8bc', 15, 14, 1, 2);
  } else if (pose === 1) {
    // 雙手舉高
    arm(5, 14, 2, 4);
    hand(1, 2);
    arm(18, 14, 21, 4);
    hand(21, 2);
  } else if (pose === 2) {
    arm(5, 14, 5, 26);
    hand(4, 26);
    arm(18, 14, 18, 26);
    hand(18, 26);
  } else {
    // 雙手往前伸（要抱你）
    arm(5, 14, 8, 20);
    hand(8, 20);
    arm(18, 14, 15, 20);
    hand(14, 20);
    if (!back) {
      px(g, '#f0d8bc', 9, 22, 1, 3);
      px(g, '#f0d8bc', 14, 22, 1, 3);
    }
  }
  // 腿、底座
  fill('#22304a', 7, 27, 4, 12);
  fill('#22304a', 13, 27, 4, 12);
  fill('#111111', 7, 38, 4, 1);
  fill('#111111', 13, 38, 4, 1);
  px(g, '#7a5f3a', 5, 39, 14, 3);
  if (back) {
    line(g, '#5a4428', 12, 20, 18, 39, 1); // 背後的支架
    px(g, '#e8e4d8', 9, 16, 5, 2); // 貼紙「創AI 人資部」
  }
}

let mannCache: MonsterFrames | null = null;
export function mannequinFrames(): MonsterFrames {
  if (mannCache) return mannCache;
  const mk = (pose: number, facing: 'front' | 'back', glow: boolean) => canvasTexture(MN_W, MN_H, (g) => drawMannequin(g, pose, facing, glow));
  const poses = [0, 1, 2, 3];
  mannCache = {
    w: MN_W,
    h: MN_H,
    front: poses.map((p) => mk(p, 'front', false)),
    back: poses.map((p) => mk(p, 'back', false)),
    frontGlow: poses.map((p) => mk(p, 'front', true)),
    attack: mk(3, 'front', false),
    attackGlow: mk(3, 'front', true),
    head: [[1, 12, 7, 16], [1, 12, 7, 16], [2, 13, 10, 19], [1, 12, 7, 16]],
    topPx: 1,
    glitch: glitchOf(MN_W, MN_H, (g) => drawMannequin(g, 0, 'front', false)),
    corpse: corpseOf(MN_W, MN_H, (g) => drawMannequin(g, 2, 'front', false), '#3a3026'),
  };
  return mannCache;
}

// ───────────────────── 天花板上的爬行者 ─────────────────────
// 肚子朝下趴在天花板上，手腳抓著天花板，頭從身體前面垂下來看著你，頭髮往下垂。畫布 40×30
const CC_W = 40;
const CC_H = 30;
function drawCeiling(g: CanvasRenderingContext2D, outfit: number, frame: number, facing: 'front' | 'back', glowOnly: boolean, attack: boolean): void {
  const o = outfitOf(outfit);
  const skin = o.skin ?? SKIN;
  const cx = 20;
  const a = frame ? 1 : -1;
  const d = attack ? 3 : 0; // 要掉下來了：身體離開天花板
  const hy = 16 + d;
  if (glowOnly) {
    blackGlow(g, CC_W, CC_H);
    if (facing === 'front') {
      px(g, '#f4fff8', cx - 3, hy + 1, 2, 1);
      px(g, '#f4fff8', cx + 1, hy + 1, 2, 1);
    }
    return;
  }
  // 腿：膝蓋往下彎，腳掌抓著天花板
  line(g, o.pants, cx + 5, 9 + d, cx + 13 + a, 5, 3);
  line(g, o.pants, cx + 13 + a, 5, cx + 17 + a, 1, 3);
  line(g, o.pants, cx - 5, 9 + d, cx - 13 - a, 5, 3);
  line(g, o.pants, cx - 13 - a, 5, cx - 17 - a, 1, 3);
  // 手：往前撐在天花板上
  line(g, o.shirtShade, cx - 6, 11 + d, cx - 11 + a, 6, 2);
  line(g, skin, cx - 11 + a, 6, cx - 12 - a, 1, 2);
  line(g, o.shirtShade, cx + 6, 11 + d, cx + 11 - a, 6, 2);
  line(g, skin, cx + 11 - a, 6, cx + 12 + a, 1, 2);
  px(g, skin, cx - 14 - a, 0, 4, 1);
  px(g, skin, cx + 10 + a, 0, 4, 1);
  // 身體（背貼著天花板）
  px(g, facing === 'front' ? o.shirt : o.shirtShade, cx - 7, 8 + d, 14, 7);
  px(g, o.shirtShade, cx - 6, 14 + d, 12, 2);
  if (facing === 'back') {
    px(g, o.pants, cx - 6, 8 + d, 12, 4);
    return;
  }
  // 脖子往下折、頭垂在身體前面
  px(g, SKIN_SHADE, cx - 1, 15 + d, 2, 2);
  px(g, o.hair, cx - 4, hy - 1, 8, 2);
  px(g, skin, cx - 4, hy, 8, 6);
  px(g, '#1a1a1a', cx - 3, hy + 1, 2, 1);
  px(g, '#1a1a1a', cx + 1, hy + 1, 2, 1);
  px(g, '#3a1a1a', cx - 2, hy + 3, 4, attack ? 3 : 2);
  // 頭髮往下垂
  const len = (y0: number) => Math.max(1, CC_H - y0);
  px(g, o.hair, cx - 4, hy + 6, 2, len(hy + 6));
  px(g, o.hair, cx + 2, hy + 6, 2, len(hy + 7));
  px(g, o.hair, cx - 1, hy + 6, 2, len(hy + 9));
}

const ceilCache = new Map<number, MonsterFrames>();
export function ceilingFrames(outfit: number): MonsterFrames {
  const hit = ceilCache.get(outfit);
  if (hit) return hit;
  const mk = (f: number, facing: 'front' | 'back', glow: boolean, atk = false) => canvasTexture(CC_W, CC_H, (g) => drawCeiling(g, outfit, f, facing, glow, atk));
  const out: MonsterFrames = {
    w: CC_W,
    h: CC_H,
    front: [mk(0, 'front', false), mk(1, 'front', false)],
    back: [mk(0, 'back', false), mk(1, 'back', false)],
    frontGlow: [mk(0, 'front', true), mk(1, 'front', true)],
    attack: mk(0, 'front', false, true),
    attackGlow: mk(0, 'front', true, true),
    // 頭在畫布下半（row 15–21，左右 16–23）
    head: [[15, 22, 16, 23], [15, 22, 16, 23]],
    topPx: 0,
  };
  ceilCache.set(outfit, out);
  return out;
}
