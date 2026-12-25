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
  glasses?: boolean;
  /** 和辦公椅黏在一起（陳組長） */
  chair?: boolean;
  /** 投影機頭（林經理） */
  projector?: boolean;
  /** 一直在笑（人資長） */
  smile?: boolean;
  /** 印表機頭（出紙口吐著一張紙） */
  printer?: boolean;
  /** 接線生：長髮、頭戴式耳機；尖叫時下巴脫臼、嘴巴張到胸口 */
  operator?: boolean;
  skin?: string;
}

export const OUTFITS: Outfit[] = [
  { shirt: '#e6e6dc', shirtShade: '#c2c2b6', pants: '#2c2f3a', hair: '#1a1410', tie: '#7a2420' },
  { shirt: '#7d9cc0', shirtShade: '#62809f', pants: '#30303a', hair: '#2a1d14', longHair: true },
  { shirt: '#c7b28a', shirtShade: '#a8956f', pants: '#3a3226', hair: '#141414' },
  { shirt: '#8e5a6a', shirtShade: '#734856', pants: '#26262e', hair: '#3a2a1a', longHair: true },
  { shirt: '#5f7d62', shirtShade: '#4d6650', pants: '#2b2b2b', hair: '#101010', tie: '#24303f' },
];

/** 特殊角色（索引從 100 開始，避免和一般員工的 outfit 循環混在一起） */
export const CHAR = {
  chen: 100, // 陳組長
  sales: 101, // 業務
  hr: 102, // 人資長
  lin: 103, // 林經理
  ceo: 104, // 執行長
  azhe: 105, // IT 阿昱
  filer: 106, // 歸檔者
  clone: 107, // AI 分身
  matron: 108, // 宿舍管理員
  printer: 109, // 印表機頭
  operator: 110, // 接線生
} as const;
const SPECIAL: Record<number, Outfit> = {
  100: { shirt: '#d8d0b8', shirtShade: '#b8b098', pants: '#2c2f3a', hair: '#4a4a4a', tie: '#d2352c', glasses: true, chair: true },
  101: { shirt: '#2b3346', shirtShade: '#1f2636', pants: '#1f2636', hair: '#111111', tie: '#e8a33d' },
  102: { shirt: '#8a8f9a', shirtShade: '#6f737d', pants: '#5a5e68', hair: '#c9c9c9', tie: '#6a2a5a', smile: true },
  103: { shirt: '#3a4a6a', shirtShade: '#2c3a56', pants: '#22283a', hair: '#cfd3d8', tie: '#9fc0e0', projector: true },
  104: { shirt: '#151515', shirtShade: '#0a0a0a', pants: '#101010', hair: '#d8d8c8', tie: '#d2352c', glasses: true, smile: true },
  105: { shirt: '#4a6a4a', shirtShade: '#3a553a', pants: '#2a2f3a', hair: '#1a1410', glasses: true },
  106: { shirt: '#7a8a8a', shirtShade: '#5f6d6d', pants: '#3a4242', hair: '#2a3030', longHair: true, skin: '#a9b4ae' },
  107: { shirt: '#2a6a8a', shirtShade: '#1d4f69', pants: '#173040', hair: '#7fd8ff', skin: '#9fd8ff' },
  108: { shirt: '#6a2a3a', shirtShade: '#4f1e2b', pants: '#2a2228', hair: '#a8a8a0', longHair: true, glasses: true, smile: true, skin: '#cfc6b4' },
  109: { shirt: '#3a3f4a', shirtShade: '#2c3038', pants: '#23252c', hair: '#111111', tie: '#8a2a2a', printer: true },
  110: { shirt: '#c9c4d6', shirtShade: '#a7a2b4', pants: '#2b2a33', hair: '#0d0d10', operator: true, skin: '#e3d6c6' },
};
export function outfitOf(i: number): Outfit {
  return SPECIAL[i] ?? OUTFITS[i % OUTFITS.length];
}

export const SKIN = '#d8c4a8';
export const SKIN_SHADE = '#b8a288';

type Pose = 'stand0' | 'stand1' | 'attack' | 'sit0' | 'sit1';

interface FrameSet {
  front: Record<Pose, THREE.CanvasTexture>;
  back: Record<Pose, THREE.CanvasTexture>;
  frontGlow: Record<Pose, THREE.CanvasTexture>;
  glitch: THREE.CanvasTexture[];
  corpse: THREE.CanvasTexture;
}

export function px(g: CanvasRenderingContext2D, c: string, x: number, y: number, w = 1, h = 1): void {
  g.fillStyle = c;
  g.fillRect(x, y, w, h);
}

/** 畫一個角色。glowOnly=true 時只畫會發光的部分（眼睛），作為 emissiveMap */
interface PersonMod {
  /** 頭的位移（歪頭） */
  hx?: number;
  hy?: number;
  /** 身體反過來：背對著走，頭轉 180 度看著你 */
  twist?: boolean;
}

function drawPerson(g: CanvasRenderingContext2D, o: Outfit, pose: Pose, facing: 'front' | 'back', glowOnly: boolean, mod: PersonMod = {}): void {
  const sitting = pose === 'sit0' || pose === 'sit1';
  const top0 = sitting ? 10 : 2; // 坐著時整個人往下
  const cx0 = 12;
  const hx = mod.hx ?? 0;
  const hy = mod.hy ?? 0;
  const bodyFacing = mod.twist ? (facing === 'front' ? 'back' : 'front') : facing;
  // 頭（含眼睛）用位移後的座標
  let cx = cx0 + hx;
  let top = top0 + hy;
  if (glowOnly) {
    g.fillStyle = '#000';
    g.fillRect(0, 0, SPR_W, SPR_H);
    if (facing === 'front') {
      if (o.projector) px(g, '#fff6c8', cx - 2, top + 3, 4, 4);
      else if (o.printer) {
        const c = pose === 'attack' ? '#ff6a50' : '#9dffb0';
        px(g, c, cx - 4, top + 2, 2, 1);
        px(g, c, cx + 2, top + 2, 2, 1);
      } else if (o.operator && pose === 'attack') {
        px(g, '#f4fff8', cx - 3, top + 4, 2, 2);
        px(g, '#f4fff8', cx + 1, top + 4, 2, 2);
      } else {
        px(g, '#f4fff8', cx - 3, top + 5, 2, 1);
        px(g, '#f4fff8', cx + 1, top + 5, 2, 1);
      }
    }
    return;
  }
  const skin = o.skin ?? SKIN;
  // 辦公椅（在人後面）
  if (o.chair) {
    px(g, '#1f2126', cx - 7, top + 6, 14, 16);
    px(g, '#2d3038', cx - 7, top + 6, 14, 2);
    px(g, '#1f2126', cx - 9, top + 18, 3, 2);
    px(g, '#1f2126', cx + 6, top + 18, 3, 2);
  }
  if (o.projector) {
    // 投影機頭
    px(g, '#cfd3d8', cx - 5, top, 10, 9);
    px(g, '#9aa0a6', cx - 5, top + 7, 10, 2);
    if (facing === 'front') {
      px(g, '#2a2f3a', cx - 3, top + 2, 6, 6);
      px(g, '#fff6c8', cx - 2, top + 3, 4, 4);
    } else px(g, '#5a5f68', cx - 3, top + 2, 6, 2);
    px(g, SKIN_SHADE, cx - 1, top + 9, 2, 1);
  } else if (o.printer) {
    // 印表機頭：米白色機身、兩顆指示燈像眼睛、出紙口吐出一張印到一半的紙
    const atk = pose === 'attack';
    px(g, '#d9d4c3', cx - 6, top, 12, 9);
    px(g, '#ece8da', cx - 6, top, 12, 2);
    px(g, '#b9b4a3', cx - 6, top + 7, 12, 2);
    if (facing === 'front') {
      px(g, '#1a1a1a', cx - 4, top + (atk ? 4 : 5), 8, atk ? 3 : 2);
      px(g, atk ? '#ff4030' : '#3a8a4a', cx - 4, top + 2, 2, 1);
      px(g, atk ? '#ff4030' : '#3a8a4a', cx + 2, top + 2, 2, 1);
    } else {
      for (let i = 0; i < 4; i++) px(g, '#8f8a7a', cx - 4 + i * 2, top + 3, 1, 3);
    }
    px(g, '#2a2a2a', cx - 1, top + 9, 2, 1);
  } else if (o.operator) {
    // 接線生：黑長髮蓋住兩側、頭戴式耳機
    px(g, o.hair, cx - 5, top, 10, 3);
    px(g, facing === 'front' ? skin : o.hair, cx - 4, top + 3, 8, 6);
    px(g, o.hair, cx - 5, top + 2, 1, 15);
    px(g, o.hair, cx + 4, top + 2, 1, 15);
    if (facing === 'back') px(g, o.hair, cx - 4, top + 3, 8, 14);
    px(g, '#2a2a2a', cx - 5, top, 10, 1);
    px(g, '#2a2a2a', cx - 6, top + 4, 2, 3);
    px(g, '#2a2a2a', cx + 4, top + 4, 2, 3);
    if (facing === 'front') {
      px(g, '#3a3a3a', cx - 5, top + 7, 3, 1);
      if (pose !== 'attack') {
        px(g, '#1a1a1a', cx - 3, top + 5, 2, 1);
        px(g, '#1a1a1a', cx + 1, top + 5, 2, 1);
        px(g, '#5a2a2a', cx - 1, top + 7, 2, 1);
      } else {
        px(g, '#f4f4f4', cx - 3, top + 4, 2, 2);
        px(g, '#f4f4f4', cx + 1, top + 4, 2, 2);
      }
    }
    px(g, SKIN_SHADE, cx - 1, top + 9, 2, 1);
  } else {
  px(g, o.hair, cx - 4, top, 8, 3);
  px(g, facing === 'front' ? skin : o.hair, cx - 4, top + 3, 8, 6);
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
    if (o.glasses) {
      px(g, '#111', cx - 4, top + 4, 3, 1);
      px(g, '#111', cx + 1, top + 4, 3, 1);
      px(g, '#111', cx - 1, top + 5, 2, 1);
    }
    if (o.smile) {
      px(g, '#3a1a1a', cx - 2, top + 7, 4, 1);
      px(g, '#3a1a1a', cx - 3, top + 6, 1, 1);
      px(g, '#3a1a1a', cx + 2, top + 6, 1, 1);
    } else px(g, SKIN_SHADE, cx - 1, top + 7, 2, 1);
  }
  px(g, SKIN_SHADE, cx - 1, top + 9, 2, 1); // 脖子
  }
  cx = cx0;
  top = top0;
  if (hx || hy) px(g, SKIN_SHADE, cx - 1 + Math.sign(hx), top + 9, 2, 1 + Math.max(0, hy)); // 扭到的脖子
  // 身體
  const bodyTop = top + 10;
  px(g, o.shirt, cx - 5, bodyTop, 10, 11);
  px(g, o.shirtShade, cx - 5, bodyTop + 9, 10, 2);
  if (o.tie && bodyFacing === 'front') px(g, o.tie, cx - 1, bodyTop, 2, 7);
  if (mod.twist && bodyFacing === 'back') px(g, o.hair, cx - 3, bodyTop, 6, 1); // 背對：看得到後頸的頭髮
  // 手臂
  if (pose === 'attack') {
    px(g, o.shirt, cx - 8, bodyTop - 6, 3, 8);
    px(g, o.shirt, cx + 5, bodyTop - 6, 3, 8);
    px(g, skin, cx - 8, bodyTop - 8, 3, 2);
    px(g, skin, cx + 5, bodyTop - 8, 3, 2);
  } else if (sitting) {
    // 打字：手往前伸
    const off = pose === 'sit1' ? 1 : 0;
    px(g, o.shirtShade, cx - 7, bodyTop + 2, 2, 6);
    px(g, o.shirtShade, cx + 5, bodyTop + 2, 2, 6);
    px(g, skin, cx - 7 + off, bodyTop + 8, 2, 2);
    px(g, skin, cx + 5 - off, bodyTop + 8, 2, 2);
  } else {
    px(g, o.shirtShade, cx - 7, bodyTop + 1, 2, 9);
    px(g, o.shirtShade, cx + 5, bodyTop + 1, 2, 9);
    px(g, skin, cx - 7, bodyTop + 10, 2, 2);
    px(g, skin, cx + 5, bodyTop + 10, 2, 2);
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
  const ht = top0 + hy;
  const hc = cx0 + hx;
  if (o.printer && facing === 'front') {
    // 吐出來的紙（蓋在胸口上）；攻擊時紙往兩邊噴
    const atk = pose === 'attack';
    px(g, '#f2f0e6', hc - 2, ht + 7, 4, atk ? 7 : 5);
    px(g, '#3a3a3a', hc - 1, ht + 9, 2, 1);
    px(g, '#3a3a3a', hc - 1, ht + 11, 3, 1);
    if (atk) {
      px(g, '#f2f0e6', hc - 10, ht + 1, 3, 2);
      px(g, '#f2f0e6', hc + 7, ht + 3, 3, 2);
      px(g, '#f2f0e6', hc - 9, ht + 6, 2, 2);
      px(g, '#f2f0e6', hc + 8, ht - 1, 2, 2);
    }
  }
  if (o.operator) {
    // 耳機線一路垂到地上
    if (facing === 'front') line(g, '#1a1a1a', hc - 6, ht + 7, cx0 - 8 + (pose === 'stand1' ? 1 : 0), SPR_H - 1, 1);
    if (pose === 'attack' && facing === 'front') {
      // 下巴脫臼：嘴巴一路張到胸口
      px(g, '#1a0606', hc - 2, ht + 6, 4, 10);
      px(g, '#6a0e0e', hc - 1, ht + 8, 2, 7);
      px(g, skin, hc - 2, ht + 16, 4, 1);
      px(g, SKIN_SHADE, hc - 3, ht + 6, 1, 10);
      px(g, SKIN_SHADE, hc + 2, ht + 6, 1, 10);
    }
  }
}

const cache = new Map<number, FrameSet>();

export function getFrames(outfitIndex: number): FrameSet {
  const hit = cache.get(outfitIndex);
  if (hit) return hit;
  const o = outfitOf(outfitIndex);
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
    // 只把人壓暗（source-atop＝只畫在已有像素上），不要整塊塗黑
    g.globalCompositeOperation = 'source-atop';
    g.globalAlpha = 0.25;
    g.fillStyle = '#101010';
    g.fillRect(0, 0, SPR_H, SPR_W);
    // 身體下面的一灘血（畫在人後面）
    g.globalCompositeOperation = 'destination-over';
    g.globalAlpha = 1;
    g.fillStyle = '#4a0c0c';
    const cx = SPR_H * 0.55, cy = SPR_W * 0.5;
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const r = 3 + ((i * 7) % 4);
      g.fillRect(Math.round(cx + Math.cos(a) * 6 - r), Math.round(cy + Math.sin(a) * 4 - r / 2), r * 2, r);
    }
    g.globalCompositeOperation = 'source-over';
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

/** 第一人稱武器：碎紙機（霰彈）、釘槍（連射）、碳粉匣（投擲） */
export function gunViewmodelDataUrl(kind: 'shredder' | 'nailgun' | 'toner', flash = false): string {
  const c = document.createElement('canvas');
  c.width = 48;
  c.height = 48;
  const g = c.getContext('2d')!;
  if (kind === 'shredder') {
    if (flash) {
      // 噴出去的碎紙
      for (let i = 0; i < 9; i++) px(g, i % 2 ? '#f4f2ea' : '#d8d4c4', 2 + ((i * 7) % 14), 8 + ((i * 5) % 12), 2, 1);
    }
    px(g, '#c9c7bd', 10, 16, 32, 16); // 機身
    px(g, '#a9a79d', 10, 30, 32, 2);
    px(g, '#2b2f36', 12, 19, 3, 10); // 出紙口（朝前）
    px(g, '#3a3a3a', 20, 18, 14, 3); // 面板
    px(g, '#2fd16b', 31, 19, 2, 1);
    px(g, '#8d8b80', 36, 24, 6, 8); // 握把
  } else if (kind === 'nailgun') {
    if (flash) {
      px(g, '#fff6c8', 4, 17, 6, 2);
      px(g, '#ffe27a', 2, 16, 3, 4);
    }
    px(g, '#e8b52c', 12, 14, 26, 9); // 黃色機身
    px(g, '#c48f16', 12, 21, 26, 2);
    px(g, '#222', 9, 16, 4, 5); // 槍口
    px(g, '#333', 18, 23, 6, 7); // 彈匣（一排釘子）
    px(g, '#9aa4ad', 19, 24, 4, 1);
    px(g, '#9aa4ad', 19, 26, 4, 1);
    px(g, '#2a2a2a', 32, 23, 6, 9); // 握把
  } else {
    // 碳粉匣：黑色長條，手握著準備丟
    px(g, '#1d1f24', 14, 14, 24, 10);
    px(g, '#3a3d44', 14, 14, 24, 2);
    px(g, '#e8a33d', 18, 18, 8, 2);
    px(g, '#555', 36, 16, 3, 6);
  }
  // 手與袖子
  px(g, SKIN, 24, 28, 18, 12);
  px(g, SKIN_SHADE, 24, 38, 18, 2);
  px(g, SKIN_SHADE, 28, 30, 1, 7);
  px(g, SKIN_SHADE, 33, 30, 1, 7);
  px(g, '#e6e6dc', 26, 40, 20, 8);
  px(g, '#c2c2b6', 26, 46, 20, 2);
  return c.toDataURL();
}

// ───────────────────── 怪異的移動方式（步態） ─────────────────────
export type Gait = 'walk' | 'crawl' | 'twisted' | 'stutter' | 'tall';

/** 一種步態的圖：畫布大小、頭的位置（打頭判定用）、身高（命中用） */
export interface GaitFrames {
  w: number;
  h: number;
  front: THREE.CanvasTexture[];
  back: THREE.CanvasTexture[];
  frontGlow: THREE.CanvasTexture[];
  attack: THREE.CanvasTexture;
  attackGlow: THREE.CanvasTexture;
  /** 每一格動畫裡，頭在畫布上的範圍（像素，含）：上、下、左、右 */
  head: Array<[number, number, number, number]>;
  /** 最高的像素列（命中圓柱的頂端） */
  topPx: number;
}

/** 粗線（像素） */
export function line(g: CanvasRenderingContext2D, c: string, x0: number, y0: number, x1: number, y1: number, t = 2): void {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  g.fillStyle = c;
  for (let i = 0; i <= n; i++) {
    const x = Math.round(x0 + ((x1 - x0) * i) / n);
    const y = Math.round(y0 + ((y1 - y0) * i) / n);
    g.fillRect(x - Math.floor(t / 2), y - Math.floor(t / 2), t, t);
  }
}

/** 倒爬（大法師）：身體往後拱、四肢著地、頭上下顛倒垂在前面。畫布 40×26 */
const CRAWL_W = 40;
const CRAWL_H = 26;
function drawCrawler(g: CanvasRenderingContext2D, o: Outfit, frame: number, facing: 'front' | 'back', glowOnly: boolean, attack: boolean): void {
  const skin = o.skin ?? SKIN;
  const cx = 20;
  const lift = attack ? -4 : 0; // 撲過來的時候頭抬起來
  const a = frame ? 1 : -1; // 四肢交替
  // 頭（上下顛倒）：頭頂在下面
  const hy = 13 + lift;
  if (glowOnly) {
    g.fillStyle = '#000';
    g.fillRect(0, 0, CRAWL_W, CRAWL_H);
    if (facing === 'front') {
      px(g, '#f4fff8', cx - 3, hy + 3, 2, 1);
      px(g, '#f4fff8', cx + 1, hy + 3, 2, 1);
    }
    return;
  }
  // 後腿（膝蓋拱得很高）
  line(g, o.pants, cx + 5, 6, cx + 12 + a, 1, 3);
  line(g, o.pants, cx + 12 + a, 1, cx + 17 + a, 24, 3);
  line(g, o.pants, cx - 5, 6, cx - 12 - a, 1, 3);
  line(g, o.pants, cx - 12 - a, 1, cx - 17 - a, 24, 3);
  px(g, '#111', cx + 15 + a, 24, 4, 2);
  px(g, '#111', cx - 19 - a, 24, 4, 2);
  // 拱起來的身體（肚子朝上）
  px(g, facing === 'front' ? o.shirtShade : o.shirt, cx - 7, 4, 14, 8);
  px(g, o.shirt, cx - 6, 3, 12, 2);
  if (facing === 'back') px(g, o.pants, cx - 6, 3, 12, 4);
  // 手臂：反折撐在地上
  line(g, o.shirtShade, cx - 6, 10, cx - 10 + a, 17, 2);
  line(g, skin, cx - 10 + a, 17, cx - 11 - a, 24, 2);
  line(g, o.shirtShade, cx + 6, 10, cx + 10 - a, 17, 2);
  line(g, skin, cx + 10 - a, 17, cx + 11 + a, 24, 2);
  px(g, skin, cx - 13 - a, 24, 3, 2);
  px(g, skin, cx + 10 + a, 24, 3, 2);
  if (facing === 'back') return; // 從後面看不到頭
  // 脖子往下折
  px(g, SKIN_SHADE, cx - 1, 11 + lift, 2, 3 - lift);
  // 倒過來的臉：下巴在上、頭頂在下
  px(g, skin, cx - 4, hy, 8, 6);
  px(g, '#3a1a1a', cx - 2, hy + 1, 4, 2); // 張開的嘴（在眼睛上面）
  px(g, '#1a1a1a', cx - 3, hy + 3, 2, 1);
  px(g, '#1a1a1a', cx + 1, hy + 3, 2, 1);
  px(g, o.hair, cx - 4, hy + 6, 8, 3);
  px(g, o.hair, cx - 4, hy + 2, 1, 4);
  px(g, o.hair, cx + 3, hy + 2, 1, 4);
  // 頭髮垂到地上
  const hairLen = o.longHair ? 26 - (hy + 9) : 1;
  if (hairLen > 0) {
    px(g, o.hair, cx - 4, hy + 9, 2, hairLen);
    px(g, o.hair, cx + 2, hy + 9, 2, hairLen - 1);
    px(g, o.hair, cx - 1, hy + 9, 2, Math.max(1, hairLen - 2));
  }
}

/** 細長人：脖子、手、腳都被拉長，2.2 公尺高。畫布 24×56 */
const TALL_W = 24;
const TALL_H = 56;
function drawTall(g: CanvasRenderingContext2D, o: Outfit, frame: number, facing: 'front' | 'back', glowOnly: boolean, attack: boolean): void {
  const skin = o.skin ?? SKIN;
  const cx = 12;
  const top = 1;
  if (glowOnly) {
    g.fillStyle = '#000';
    g.fillRect(0, 0, TALL_W, TALL_H);
    if (facing === 'front') {
      px(g, '#f4fff8', cx - 2, top + 4, 1, 2);
      px(g, '#f4fff8', cx + 1, top + 4, 1, 2);
    }
    return;
  }
  // 窄長的頭
  px(g, o.hair, cx - 3, top, 6, 3);
  px(g, facing === 'front' ? skin : o.hair, cx - 3, top + 2, 6, 7);
  if (o.longHair) {
    px(g, o.hair, cx - 4, top + 2, 1, 10);
    px(g, o.hair, cx + 3, top + 2, 1, 10);
  }
  if (facing === 'front') {
    px(g, '#0a0a0a', cx - 2, top + 4, 1, 2);
    px(g, '#0a0a0a', cx + 1, top + 4, 1, 2);
    px(g, '#3a1a1a', cx - 1, top + 7, 2, 1);
  }
  // 長脖子
  px(g, SKIN_SHADE, cx - 1, top + 9, 2, 7);
  // 細身體
  const bt = top + 16;
  px(g, o.shirt, cx - 3, bt, 6, 14);
  px(g, o.shirtShade, cx - 3, bt + 12, 6, 2);
  if (o.tie && facing === 'front') px(g, o.tie, cx, bt, 1, 9);
  // 手：垂到膝蓋以下；攻擊時往兩邊張開
  if (attack) {
    line(g, o.shirtShade, cx - 4, bt + 1, cx - 10, bt - 6, 2);
    line(g, skin, cx - 10, bt - 6, cx - 11, bt - 12, 2);
    line(g, o.shirtShade, cx + 3, bt + 1, cx + 9, bt - 6, 2);
    line(g, skin, cx + 9, bt - 6, cx + 10, bt - 12, 2);
  } else {
    const sw = frame ? 1 : 0;
    px(g, o.shirtShade, cx - 5 - sw, bt + 1, 2, 16);
    px(g, o.shirtShade, cx + 3 + sw, bt + 1, 2, 16);
    px(g, skin, cx - 5 - sw, bt + 17, 2, 6);
    px(g, skin, cx + 3 + sw, bt + 17, 2, 6);
    px(g, skin, cx - 6 - sw, bt + 22, 1, 2); // 長手指
    px(g, skin, cx + 5 + sw, bt + 22, 1, 2);
  }
  // 長腿
  const lt = bt + 14;
  const st = frame ? 1 : 0;
  px(g, o.pants, cx - 3, lt, 2, 24 - st);
  px(g, o.pants, cx + 1, lt, 2, 23 + st);
  px(g, '#111', cx - 3, lt + 24 - st, 2, 1);
  px(g, '#111', cx + 1, lt + 23 + st, 2, 1);
}

const gaitCache = new Map<string, GaitFrames>();

export function getGaitFrames(outfitIndex: number, gait: Exclude<Gait, 'walk'>): GaitFrames {
  const key = `${outfitIndex}:${gait}`;
  const hit = gaitCache.get(key);
  if (hit) return hit;
  const o = outfitOf(outfitIndex);
  let out: GaitFrames;
  if (gait === 'crawl' || gait === 'tall') {
    const [w, h, draw] = gait === 'crawl' ? [CRAWL_W, CRAWL_H, drawCrawler] as const : [TALL_W, TALL_H, drawTall] as const;
    const mk = (f: number, facing: 'front' | 'back', glow: boolean, atk = false) => canvasTexture(w, h, (g) => draw(g, o, f, facing, glow, atk));
    out = {
      w,
      h,
      front: [mk(0, 'front', false), mk(1, 'front', false)],
      back: [mk(0, 'back', false), mk(1, 'back', false)],
      frontGlow: [mk(0, 'front', true), mk(1, 'front', true)],
      attack: mk(0, 'front', false, true),
      attackGlow: mk(0, 'front', true, true),
      // 倒爬的頭在畫布下半（row 13–21，左右 16–23）；細長人的頭在最上面
      head: gait === 'crawl' ? [[12, 22, 16, 23], [12, 22, 16, 23]] : [[1, 9, 9, 14], [1, 9, 9, 14]],
      topPx: gait === 'crawl' ? 1 : 1,
    };
  } else if (gait === 'twisted') {
    // 背對著走、頭轉 180 度歪向一邊
    const mod: PersonMod = { twist: true, hx: 2, hy: 1 };
    const mk = (pose: Pose, facing: 'front' | 'back', glow: boolean) => canvasTexture(SPR_W, SPR_H, (g) => drawPerson(g, o, pose, facing, glow, mod));
    out = {
      w: SPR_W,
      h: SPR_H,
      front: [mk('stand0', 'front', false), mk('stand1', 'front', false)],
      back: [mk('stand0', 'back', false), mk('stand1', 'back', false)],
      frontGlow: [mk('stand0', 'front', true), mk('stand1', 'front', true)],
      attack: mk('attack', 'front', false),
      attackGlow: mk('attack', 'front', true),
      head: [[3, 12, 10, 17], [3, 12, 10, 17]],
      topPx: 2,
    };
  } else {
    // 抽搐：頭一下歪左、一下歪右（停格的時候換）
    const mk = (pose: Pose, facing: 'front' | 'back', glow: boolean, hx: number, hy: number) => canvasTexture(SPR_W, SPR_H, (g) => drawPerson(g, o, pose, facing, glow, { hx, hy }));
    out = {
      w: SPR_W,
      h: SPR_H,
      front: [mk('stand0', 'front', false, -3, 2), mk('stand1', 'front', false, 3, 1)],
      back: [mk('stand0', 'back', false, -3, 2), mk('stand1', 'back', false, 3, 1)],
      frontGlow: [mk('stand0', 'front', true, -3, 2), mk('stand1', 'front', true, 3, 1)],
      attack: mk('attack', 'front', false, 0, 0),
      attackGlow: mk('attack', 'front', true, 0, 0),
      head: [[4, 13, 5, 12], [3, 12, 11, 18]],
      topPx: 2,
    };
  }
  gaitCache.set(key, out);
  return out;
}
