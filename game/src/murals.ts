// 牆上的壁畫：公司的宣傳畫，越往下層、越往深處走越恐怖（dread 0～4）
import * as THREE from 'three';
import { canvasTexture, pixelText } from './textures';

export const MURAL_W = 96;
export const MURAL_H = 60;
/** 會發光的顏色：眼睛、紅字（在黑暗裡也看得到） */
const EYE = '#f4fff8';
const BLOODGLOW = '#ff3030';
const SKIN = '#d8c4a8';

export const MURAL_SUBJECTS = 4;

function px(g: CanvasRenderingContext2D, c: string, x: number, y: number, w = 1, h = 1): void {
  g.fillStyle = c;
  g.fillRect(Math.round(x), Math.round(y), w, h);
}

/** 固定的亂數（同一張畫每次都長一樣） */
function rng(seed: number): () => number {
  let s = seed % 2147483647 || 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function frame(g: CanvasRenderingContext2D, d: number, r: () => number): void {
  const wood = ['#5a3a20', '#4e3420', '#3e2a1c', '#2e2018', '#1e1412'][d];
  g.fillStyle = wood;
  g.fillRect(0, 0, MURAL_W, 3);
  g.fillRect(0, MURAL_H - 3, MURAL_W, 3);
  g.fillRect(0, 0, 3, MURAL_H);
  g.fillRect(MURAL_W - 3, 0, 3, MURAL_H);
  if (d <= 1) {
    g.fillStyle = '#c9a650';
    g.strokeStyle = '#c9a650';
    g.fillRect(3, 3, MURAL_W - 6, 1);
    g.fillRect(3, MURAL_H - 4, MURAL_W - 6, 1);
  }
  // 越恐怖：刮痕、裂縫、發霉
  for (let i = 0; i < d * 18; i++) px(g, r() < 0.5 ? '#1a1410' : '#3a4a2a', 3 + r() * (MURAL_W - 6), 3 + r() * (MURAL_H - 6));
  if (d >= 3) {
    let x = 10 + r() * 70;
    let y = 3;
    while (y < MURAL_H - 3) {
      px(g, '#0a0806', x, y);
      x += Math.round((r() - 0.5) * 3);
      y += 1;
    }
  }
}

function eyes(g: CanvasRenderingContext2D, x: number, y: number, d: number, gap = 4): void {
  if (d >= 2) {
    px(g, EYE, x, y, 2, 2);
    px(g, EYE, x + gap, y, 2, 2);
  } else {
    px(g, '#1a1a1a', x, y + (d ? 0 : 1), 2, d ? 2 : 1);
    px(g, '#1a1a1a', x + gap, y + (d ? 0 : 1), 2, d ? 2 : 1);
  }
}

/** 0：團隊合照 */
function team(g: CanvasRenderingContext2D, d: number, r: () => number): void {
  g.fillStyle = ['#a9c8de', '#8fa8b8', '#5a5a6a', '#4a2a2a', '#2a0808'][d];
  g.fillRect(3, 3, MURAL_W - 6, MURAL_H - 6);
  const title = ['團隊合作', '一起加班', '一起留下', '不准走', '永久員工'][d];
  pixelText(g, title, 6, 5, 11, d >= 3 ? BLOODGLOW : d === 2 ? '#d8d0c0' : '#1d2a44');
  const shirts = ['#e6e6dc', '#7d9cc0', '#c7b28a', '#8e5a6a'];
  for (let i = 0; i < 4; i++) {
    const cx = 18 + i * 20;
    const empty = d >= 2 && i === 2;
    if (empty) {
      // 被「慰留」的人：只剩一個虛線的輪廓
      for (let k = 0; k < 14; k += 2) {
        px(g, '#d8d0c0', cx - 6 + k, 24);
        px(g, '#d8d0c0', cx - 8 + k, 38);
      }
      for (let k = 0; k < 14; k += 2) {
        px(g, '#d8d0c0', cx - 6, 24 + k);
        px(g, '#d8d0c0', cx + 6, 24 + k);
      }
      continue;
    }
    const stretch = d >= 3 ? 3 : 0;
    px(g, shirts[i], cx - 8, 38 - stretch, 16, 19 + stretch);
    px(g, SKIN, cx - 6, 24 - stretch, 12, 13);
    px(g, '#1a1410', cx - 6, 23 - stretch, 12, 3);
    if (d === 4) continue;
    eyes(g, cx - 4, 29 - stretch, d, 6);
    // 嘴：越來越寬
    const mw = [4, 8, 0, 0][d];
    if (mw) {
      px(g, '#3a1a1a', cx - mw / 2, 34 - stretch, mw, 1);
      px(g, '#3a1a1a', cx - mw / 2 - 1, 33 - stretch, 1, 1);
      px(g, '#3a1a1a', cx + mw / 2, 33 - stretch, 1, 1);
    }
    if (d === 3) {
      // 臉被紅筆亂塗掉
      for (let k = 0; k < 16; k++) px(g, '#a01818', cx - 6 + r() * 12, 25 + r() * 10, 2, 1);
      px(g, EYE, cx - 3, 29 - stretch, 1, 1);
    }
  }
  if (d === 4) {
    // 所有人的臉都變成同一隻眼睛
    for (let i = 0; i < 4; i++) {
      const cx = 18 + i * 20;
      if (i === 2) continue;
      px(g, '#e8e8e0', cx - 5, 28, 10, 5);
      px(g, '#8a0a0a', cx - 2, 28, 4, 5);
      px(g, EYE, cx - 1, 29, 2, 2);
    }
    for (let k = 0; k < 20; k++) px(g, '#6a0a0a', 3 + r() * 90, 40 + r() * 16, 1, 2 + r() * 4);
  }
}

/** 1：公司大樓與日出 */
function sunrise(g: CanvasRenderingContext2D, d: number, r: () => number): void {
  g.fillStyle = ['#8fc4e8', '#4a5a8a', '#2a1a3a', '#4a0a0a', '#140404'][d];
  g.fillRect(3, 3, MURAL_W - 6, MURAL_H - 6);
  // 太陽 → 時鐘 → 眼睛 → 流血的眼睛
  const sx = 70;
  const sy = 16;
  px(g, ['#ffd84a', '#e8e4d8', '#e8e8e0', '#e8e8e0', '#e8e8e0'][d], sx - 8, sy - 6, 16, 12);
  if (d === 0) for (let k = 0; k < 8; k++) px(g, '#ffd84a', sx - 12 + k * 3.4, sy + 8, 2, 1);
  if (d === 1) {
    px(g, '#1a1a1a', sx, sy - 5, 1, 6);
    px(g, '#1a1a1a', sx - 1, sy - 4, 1, 5);
    px(g, '#1a1a1a', sx - 7, sy, 1, 1);
    px(g, '#1a1a1a', sx + 6, sy, 1, 1);
  }
  if (d >= 2) {
    px(g, '#3a0a0a', sx - 4, sy - 5, 8, 10);
    px(g, EYE, sx - 1, sy - 2, 3, 3);
  }
  if (d >= 3) for (let k = 0; k < 5; k++) px(g, '#a01010', sx - 6 + k * 3, sy + 6, 1, 4 + r() * 10);
  // 大樓
  const bx = 14;
  px(g, ['#8a9098', '#5a6068', '#2a2a32', '#1a1418', '#0a0606'][d], bx, 14, 30, MURAL_H - 17);
  for (let y = 0; y < 7; y++)
    for (let x = 0; x < 5; x++) {
      const wx = bx + 3 + x * 5;
      const wy = 17 + y * 5;
      if (d === 4) {
        px(g, r() < 0.6 ? EYE : '#2a0a0a', wx, wy, 2, 2);
        continue;
      }
      px(g, d === 0 ? '#ffe9a0' : r() < 0.85 ? '#ffe9a0' : '#202028', wx, wy, 3, 3);
      if (d >= 2 && r() < 0.35) px(g, '#101010', wx + 1, wy + 1, 1, 2); // 窗邊的人影
      if (d === 3 && r() < 0.2) px(g, SKIN, wx, wy + 2, 3, 1); // 貼在窗上的手
    }
  const title = ['與你同行', '到深夜', '它在看著', '它在看著', '無人離開'][d];
  pixelText(g, title, 50, 43, 10, d >= 3 ? BLOODGLOW : d === 2 ? '#c8c0e0' : '#1d2a44');
}

/** 2：創辦人肖像「感恩的心」 */
function portrait(g: CanvasRenderingContext2D, d: number, r: () => number): void {
  g.fillStyle = ['#6a4a3a', '#5a3a2e', '#3a2a24', '#2a1a1a', '#0a0a14'][d];
  g.fillRect(3, 3, MURAL_W - 6, MURAL_H - 6);
  const cx = 30;
  // 西裝
  px(g, '#151515', cx - 16, 40, 32, 17);
  px(g, '#e6e6dc', cx - 3, 40, 6, 10);
  px(g, '#d2352c', cx - 1, 41, 2, 8);
  // 頭
  px(g, SKIN, cx - 10, 10, 20, 26);
  px(g, '#d8d8c8', cx - 10, 8, 20, 5);
  if (d <= 2) {
    eyes(g, cx - 6, 19, d, 9);
    if (d === 1) {
      px(g, EYE, cx - 5, 20, 1, 1);
      px(g, EYE, cx + 4, 20, 1, 1);
    }
    const mw = [8, 12, 22][d];
    px(g, '#3a1a1a', cx - mw / 2, 28, mw, d === 2 ? 3 : 1);
    if (d === 2) for (let k = 0; k < mw; k += 2) px(g, '#e8e4d8', cx - mw / 2 + k, 28, 1, 1);
  } else if (d === 3) {
    // 半張臉剝落，底下是電路和螢幕的像素
    eyes(g, cx - 6, 19, 2, 9);
    px(g, '#0a2a3a', cx, 10, 10, 26);
    for (let k = 0; k < 24; k++) px(g, r() < 0.5 ? '#2fd1ff' : '#0a5a7a', cx + r() * 10, 10 + r() * 26);
    px(g, '#3a1a1a', cx - 8, 28, 16, 2);
    for (let k = 0; k < 6; k++) px(g, '#8a1010', cx - 1, 14 + k * 4, 1, 2);
  } else {
    // 臉是一台藍屏的螢幕，中間一隻眼睛
    px(g, '#1d1f24', cx - 12, 8, 24, 28);
    px(g, '#1840a8', cx - 10, 10, 20, 22);
    px(g, '#e8e8e0', cx - 5, 17, 10, 6);
    px(g, '#8a0a0a', cx - 2, 17, 4, 6);
    px(g, EYE, cx - 1, 19, 2, 2);
    for (let k = 0; k < 4; k++) px(g, '#c8d4ff', cx - 8, 25 + k * 2, 6 + r() * 8, 1);
  }
  const title = ['感恩的心', '感恩的心', '謝謝你', '我在看', '我就是你'][d];
  pixelText(g, title, 50, 22, 10, d >= 3 ? BLOODGLOW : '#e8d8a8');
  if (d <= 1) pixelText(g, '創辦人', 60, 38, 9, '#c9a650');
}

/** 3：標語板「健康生活 準時下班」 */
function slogan(g: CanvasRenderingContext2D, d: number, r: () => number): void {
  g.fillStyle = ['#2a6a3a', '#2a5a3a', '#24402c', '#1e1e1a', '#140808'][d];
  g.fillRect(3, 3, MURAL_W - 6, MURAL_H - 6);
  if (d <= 1) {
    pixelText(g, '健康生活', 18, 10, 14, '#f0f0e0');
    pixelText(g, '準時下班', 18, 32, 14, '#f0f0e0');
    if (d === 1) {
      px(g, '#c81818', 16, 39, 32, 2);
      pixelText(g, '不', 4, 30, 14, '#c81818');
    }
    return;
  }
  if (d === 2) {
    // 被刻滿了「正」字計數
    for (let i = 0; i < 40; i++) {
      const x = 6 + (i % 10) * 9;
      const y = 6 + Math.floor(i / 10) * 9;
      for (let k = 0; k < 4; k++) px(g, '#d8d0c0', x + k * 2, y, 1, 6);
      px(g, '#d8d0c0', x - 1, y + 3, 8, 1);
    }
    pixelText(g, '第 214 天', 26, 44, 11, '#e8d8a8');
    return;
  }
  if (d === 3) {
    for (let i = 0; i < 7; i++) pixelText(g, '讓我回家', 4 + r() * 46, 4 + i * 7.5, 9 + Math.floor(r() * 4), i % 2 ? '#a01818' : BLOODGLOW);
    return;
  }
  // 血手印
  for (let i = 0; i < 9; i++) {
    const x = 6 + r() * 80;
    const y = 6 + r() * 30;
    px(g, '#7a0a0a', x, y + 4, 6, 6);
    for (let f = 0; f < 4; f++) px(g, '#7a0a0a', x + f * 1.6, y + r() * 2, 1, 4);
    px(g, '#7a0a0a', x - 2, y + 6, 2, 1);
    for (let k = 0; k < 3; k++) px(g, '#5a0606', x + r() * 6, y + 10, 1, 2 + r() * 6);
  }
  pixelText(g, '你也會留下來', 8, 42, 12, BLOODGLOW);
}

const DRAW = [team, sunrise, portrait, slogan];
const cache = new Map<string, THREE.MeshLambertMaterial>();

/** 壁畫的材質（會發光的眼睛、紅字當 emissiveMap） */
export function muralMaterial(subject: number, dread: number, seed = 1): THREE.MeshLambertMaterial {
  const d = Math.max(0, Math.min(4, Math.round(dread)));
  const s = ((subject % MURAL_SUBJECTS) + MURAL_SUBJECTS) % MURAL_SUBJECTS;
  const key = `${s}:${d}:${seed % 3}`;
  const hit = cache.get(key);
  if (hit) return hit;
  let img: ImageData | null = null;
  const map = canvasTexture(MURAL_W, MURAL_H, (g) => {
    const r = rng(seed * 97 + s * 13 + d * 7 + 5);
    DRAW[s](g, d, r);
    frame(g, d, r);
    img = g.getImageData(0, 0, MURAL_W, MURAL_H);
  });
  const glowCols = [[0xf4, 0xff, 0xf8], [0xff, 0x30, 0x30]];
  let any = false;
  const glow = canvasTexture(MURAL_W, MURAL_H, (g) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, MURAL_W, MURAL_H);
    const src = img as ImageData | null;
    if (!src || d < 2) return;
    const out = g.getImageData(0, 0, MURAL_W, MURAL_H);
    for (let i = 0; i < src.data.length; i += 4) {
      const hitC = glowCols.some(([r, gg, b]) => Math.abs(src.data[i] - r) < 6 && Math.abs(src.data[i + 1] - gg) < 6 && Math.abs(src.data[i + 2] - b) < 6);
      if (!hitC) continue;
      any = true;
      out.data[i] = src.data[i];
      out.data[i + 1] = src.data[i + 1];
      out.data[i + 2] = src.data[i + 2];
    }
    g.putImageData(out, 0, 0);
  });
  const mat = new THREE.MeshLambertMaterial({ map });
  if (any) {
    mat.emissive.setHex(0xffffff);
    mat.emissiveMap = glow;
    mat.emissiveIntensity = 0.55 + 0.15 * d;
  }
  cache.set(key, mat);
  return mat;
}
