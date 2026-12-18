// 永久員工的像素角色圖（GDD §6.4：原型先做正面＋背面）
import * as THREE from 'three';
import { canvasTexture } from './textures';

export const SPR_W = 24;
export const SPR_H = 40;

export interface Outfit {
  shirt: string;
  shirtShade: string;
  pants: string;
  hair: string;
  tie?: string;
  longHair?: boolean;
}

export const OUTFITS: Outfit[] = [
  { shirt: '#e6e6dc', shirtShade: '#c2c2b6', pants: '#2c2f3a', hair: '#1a1410', tie: '#7a2420' },
  { shirt: '#7d9cc0', shirtShade: '#62809f', pants: '#30303a', hair: '#2a1d14', longHair: true },
  { shirt: '#c7b28a', shirtShade: '#a8956f', pants: '#3a3226', hair: '#141414' },
  { shirt: '#8e5a6a', shirtShade: '#734856', pants: '#26262e', hair: '#3a2a1a', longHair: true },
  { shirt: '#5f7d62', shirtShade: '#4d6650', pants: '#2b2b2b', hair: '#101010', tie: '#24303f' },
];

const SKIN = '#d8c4a8';
const SKIN_SHADE = '#b8a288';

type Pose = 'stand0' | 'stand1' | 'attack' | 'sit0' | 'sit1';

interface FrameSet {
  front: Record<Pose, THREE.CanvasTexture>;
  back: Record<Pose, THREE.CanvasTexture>;
  frontGlow: Record<Pose, THREE.CanvasTexture>;
  glitch: THREE.CanvasTexture[];
  corpse: THREE.CanvasTexture;
}

function px(g: CanvasRenderingContext2D, c: string, x: number, y: number, w = 1, h = 1): void {
  g.fillStyle = c;
  g.fillRect(x, y, w, h);
}

/** 畫一個角色。glowOnly=true 時只畫會發光的部分（眼睛），作為 emissiveMap */
function drawPerson(g: CanvasRenderingContext2D, o: Outfit, pose: Pose, facing: 'front' | 'back', glowOnly: boolean): void {
  const sitting = pose === 'sit0' || pose === 'sit1';
  const top = sitting ? 10 : 2; // 坐著時整個人往下
  const cx = 12;
  if (glowOnly) {
    g.fillStyle = '#000';
    g.fillRect(0, 0, SPR_W, SPR_H);
    if (facing === 'front') {
      px(g, '#f4fff8', cx - 3, top + 5, 2, 1);
      px(g, '#f4fff8', cx + 1, top + 5, 2, 1);
    }
    return;
  }
  // 頭
  px(g, o.hair, cx - 4, top, 8, 3);
  px(g, facing === 'front' ? SKIN : o.hair, cx - 4, top + 3, 8, 6);
  px(g, o.hair, cx - 4, top + 2, 1, 4);
  px(g, o.hair, cx + 3, top + 2, 1, 4);
  if (o.longHair) {
    px(g, o.hair, cx - 5, top + 2, 1, 8);
    px(g, o.hair, cx + 4, top + 2, 1, 8);
    if (facing === 'back') px(g, o.hair, cx - 4, top + 9, 8, 3);
  }
  if (facing === 'front') {
    px(g, '#1a1a1a', cx - 3, top + 5, 2, 1);
    px(g, '#1a1a1a', cx + 1, top + 5, 2, 1);
    px(g, SKIN_SHADE, cx - 1, top + 7, 2, 1);
  }
  px(g, SKIN_SHADE, cx - 1, top + 9, 2, 1); // 脖子
  // 身體
  const bodyTop = top + 10;
  px(g, o.shirt, cx - 5, bodyTop, 10, 11);
  px(g, o.shirtShade, cx - 5, bodyTop + 9, 10, 2);
  if (o.tie && facing === 'front') px(g, o.tie, cx - 1, bodyTop, 2, 7);
  // 手臂
  if (pose === 'attack') {
    px(g, o.shirt, cx - 8, bodyTop - 6, 3, 8);
    px(g, o.shirt, cx + 5, bodyTop - 6, 3, 8);
    px(g, SKIN, cx - 8, bodyTop - 8, 3, 2);
    px(g, SKIN, cx + 5, bodyTop - 8, 3, 2);
  } else if (sitting) {
    // 打字：手往前伸
    const off = pose === 'sit1' ? 1 : 0;
    px(g, o.shirtShade, cx - 7, bodyTop + 2, 2, 6);
    px(g, o.shirtShade, cx + 5, bodyTop + 2, 2, 6);
    px(g, SKIN, cx - 7 + off, bodyTop + 8, 2, 2);
    px(g, SKIN, cx + 5 - off, bodyTop + 8, 2, 2);
  } else {
    px(g, o.shirtShade, cx - 7, bodyTop + 1, 2, 9);
    px(g, o.shirtShade, cx + 5, bodyTop + 1, 2, 9);
    px(g, SKIN, cx - 7, bodyTop + 10, 2, 2);
    px(g, SKIN, cx + 5, bodyTop + 10, 2, 2);
  }
  // 腿
  const legTop = bodyTop + 11;
  if (sitting) {
    px(g, o.pants, cx - 5, legTop, 10, 4);
    px(g, o.pants, cx - 4, legTop + 4, 3, 5);
    px(g, o.pants, cx + 1, legTop + 4, 3, 5);
  } else {
    const step = pose === 'stand1' ? 1 : 0;
    px(g, o.pants, cx - 4, legTop, 3, 13 - step);
    px(g, o.pants, cx + 1, legTop, 3, 12 + step);
    px(g, '#111', cx - 4, legTop + 13 - step, 3, 2);
    px(g, '#111', cx + 1, legTop + 12 + step, 3, 2);
  }
}

const cache = new Map<number, FrameSet>();

export function getFrames(outfitIndex: number): FrameSet {
  const hit = cache.get(outfitIndex);
  if (hit) return hit;
  const o = OUTFITS[outfitIndex % OUTFITS.length];
  const poses: Pose[] = ['stand0', 'stand1', 'attack', 'sit0', 'sit1'];
  const mk = (pose: Pose, facing: 'front' | 'back', glow: boolean) =>
    canvasTexture(SPR_W, SPR_H, (g) => drawPerson(g, o, pose, facing, glow));
  const front = {} as Record<Pose, THREE.CanvasTexture>;
  const back = {} as Record<Pose, THREE.CanvasTexture>;
  const frontGlow = {} as Record<Pose, THREE.CanvasTexture>;
  for (const p of poses) {
    front[p] = mk(p, 'front', false);
    back[p] = mk(p, 'back', false);
    frontGlow[p] = mk(p, 'front', true);
  }
  // 「當機」：畫面撕裂般的錯位與雜訊
  const glitch: THREE.CanvasTexture[] = [];
  for (let k = 0; k < 3; k++) {
    glitch.push(
      canvasTexture(SPR_W, SPR_H, (g) => {
        drawPerson(g, o, 'stand0', 'front', false);
        const img = g.getImageData(0, 0, SPR_W, SPR_H);
        const out = g.createImageData(SPR_W, SPR_H);
        for (let y = 0; y < SPR_H; y++) {
          const shift = Math.random() < 0.3 ? Math.floor(Math.random() * 7) - 3 : 0;
          for (let x = 0; x < SPR_W; x++) {
            const sx = Math.min(SPR_W - 1, Math.max(0, x - shift));
            const si = (y * SPR_W + sx) * 4;
            const di = (y * SPR_W + x) * 4;
            out.data[di] = img.data[si];
            out.data[di + 1] = img.data[si + 1];
            out.data[di + 2] = img.data[si + 2];
            out.data[di + 3] = img.data[si + 3];
          }
        }
        g.clearRect(0, 0, SPR_W, SPR_H);
        g.putImageData(out, 0, 0);
        g.globalCompositeOperation = 'source-atop';
        g.fillStyle = ['#ff2a6d', '#05d9e8', '#d1f7ff'][k];
        for (let i = 0; i < 4; i++) g.fillRect(0, Math.floor(Math.random() * SPR_H), SPR_W, 1);
        g.globalCompositeOperation = 'source-over';
      }),
    );
  }
  // 倒地（平放在地上）
  const corpse = canvasTexture(SPR_H, SPR_W, (g) => {
    g.save();
    g.translate(SPR_H, 0);
    g.rotate(Math.PI / 2);
    drawPerson(g, o, 'stand0', 'front', false);
    g.restore();
    g.globalAlpha = 0.5;
    g.fillStyle = '#101010';
    g.fillRect(0, 0, SPR_H, SPR_W);
  });
  const set: FrameSet = { front, back, frontGlow, glitch, corpse };
  cache.set(outfitIndex, set);
  return set;
}

/** 第一人稱武器：訂書機（槍口朝畫面中央） */
export function staplerViewmodelDataUrl(flash = false): string {
  const c = document.createElement('canvas');
  c.width = 48;
  c.height = 48;
  const g = c.getContext('2d')!;
  if (flash) {
    // 槍口火光：飛出去的訂書針
    px(g, '#fff6c8', 6, 14, 6, 3);
    px(g, '#ffe27a', 3, 13, 3, 5);
    px(g, '#ffffff', 1, 15, 3, 1);
  }
  // 底座
  px(g, '#3a3d44', 12, 26, 30, 5);
  px(g, '#2a2c31', 12, 30, 30, 1);
  // 上臂
  px(g, '#1f2126', 12, 16, 31, 9);
  px(g, '#3d414a', 13, 17, 28, 2); // 反光
  px(g, '#9aa4ad', 11, 18, 3, 7); // 前端金屬
  px(g, '#c9d1d9', 11, 18, 1, 7);
  px(g, '#5a5f68', 40, 19, 4, 9); // 轉軸
  // 手
  px(g, SKIN, 24, 28, 18, 12);
  px(g, SKIN_SHADE, 24, 38, 18, 2);
  px(g, SKIN_SHADE, 28, 30, 1, 7);
  px(g, SKIN_SHADE, 33, 30, 1, 7);
  px(g, SKIN, 26, 22, 12, 6); // 拇指壓在上面
  px(g, SKIN_SHADE, 26, 27, 12, 1);
  px(g, '#e6e6dc', 26, 40, 20, 8); // 袖子
  px(g, '#c2c2b6', 26, 46, 20, 2);
  return c.toDataURL();
}

/** 第一人稱武器（美工刀＋手），用在 HUD */
export function viewmodelDataUrl(): string {
  const c = document.createElement('canvas');
  c.width = 48;
  c.height = 48;
  const g = c.getContext('2d')!;
  // 刀片
  px(g, '#c9d1d9', 24, 6, 4, 18);
  px(g, '#eef3f7', 24, 6, 1, 18);
  px(g, '#8d969e', 27, 8, 1, 16);
  for (let y = 9; y < 24; y += 4) px(g, '#9aa4ad', 24, y, 4, 1);
  px(g, '#eef3f7', 25, 3, 2, 3);
  // 握把（黃色）
  px(g, '#e8b52c', 22, 24, 8, 16);
  px(g, '#c48f16', 22, 24, 1, 16);
  px(g, '#c48f16', 29, 24, 1, 16);
  px(g, '#5a4a20', 25, 28, 2, 4);
  // 手
  px(g, SKIN, 18, 30, 14, 10);
  px(g, SKIN_SHADE, 18, 38, 14, 2);
  px(g, SKIN_SHADE, 20, 32, 1, 6);
  px(g, '#e6e6dc', 16, 40, 18, 8); // 袖子
  px(g, '#c2c2b6', 16, 46, 18, 2);
  return c.toDataURL();
}
