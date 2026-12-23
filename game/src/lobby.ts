// 1F 大廳的貼圖：柱子上的數位看板、電梯樓層顯示、門外的夜晚街景
import * as THREE from 'three';
import { canvasTexture, pixelText } from './textures';

function px(g: CanvasRenderingContext2D, c: string, x: number, y: number, w = 1, h = 1): void {
  g.fillStyle = c;
  g.fillRect(Math.round(x), Math.round(y), w, h);
}
function rng(seed: number): () => number {
  let s = seed % 2147483647 || 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}
/** 會動的貼圖：畫布兩倍解析度，畫的時候用原本的座標 */
function liveCanvas(w: number, h: number): { tex: THREE.CanvasTexture; g: CanvasRenderingContext2D } {
  const c = document.createElement('canvas');
  c.width = w * 2;
  c.height = h * 2;
  const g = c.getContext('2d')!;
  g.setTransform(2, 0, 0, 2, 0, 0);
  g.imageSmoothingEnabled = false;
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return { tex, g };
}

// ───────────────────── 柱子上的數位看板（直式，輪播） ─────────────────────
const SW = 30;
const SH = 50;
const sign = liveCanvas(SW, SH);
export const signageTex = sign.tex;
export const SIGNAGE_SLIDES = 5;
let slide = -1;
let slideT = 0;

function drawSlide(i: number): void {
  const g = sign.g;
  const bg = ['#f0ede4', '#1d4fa8', '#f0ede4', '#10241a', '#120204'][i];
  g.fillStyle = bg;
  g.fillRect(0, 0, SW, SH);
  if (i === 0) {
    // 歡迎光臨
    px(g, '#2f6fd6', 9, 8, 12, 12);
    px(g, '#f0ede4', 12, 11, 6, 6);
    px(g, '#2f6fd6', 14, 13, 2, 2);
    pixelText(g, '創AI', 6, 23, 9, '#22252b');
    pixelText(g, '歡迎光臨', 3, 36, 6, '#7b7f87');
  } else if (i === 1) {
    // 本月最佳員工：小穎
    pixelText(g, '本月最佳', 3, 2, 6, '#ffd040');
    pixelText(g, '員工', 9, 9, 6, '#ffd040');
    px(g, '#b08a3a', 7, 17, 16, 20);
    px(g, '#5a6a80', 8, 18, 14, 18);
    px(g, '#d8c4a8', 11, 21, 8, 9);
    px(g, '#2a1a14', 10, 19, 10, 4);
    px(g, '#2a1a14', 10, 22, 1, 8);
    px(g, '#2a1a14', 19, 22, 1, 8);
    px(g, '#1a1a1a', 13, 25, 1, 1);
    px(g, '#1a1a1a', 16, 25, 1, 1);
    px(g, '#4a5a7a', 9, 31, 12, 5);
    pixelText(g, '小穎', 9, 39, 6, '#ffffff');
  } else if (i === 2) {
    pixelText(g, '離職手續', 3, 6, 6, '#22252b');
    pixelText(g, '請洽', 9, 17, 6, '#7b7f87');
    pixelText(g, '人資長', 6, 25, 6, '#c01818');
    // ↓
    px(g, '#c01818', 14, 33, 2, 5);
    for (let k = 0; k < 3; k++) px(g, '#c01818', 12 + k, 38 + k, 6 - k * 2, 1);
  } else if (i === 3) {
    pixelText(g, '感謝您', 6, 12, 6, '#4dff88');
    pixelText(g, '的服務', 6, 20, 6, '#4dff88');
    pixelText(g, '路上小心', 3, 32, 6, '#9fc4ff');
  } else {
    // 故障：一閃而過
    const r = rng(slideT * 1000 + 7);
    for (let k = 0; k < 40; k++) px(g, r() < 0.5 ? '#3a0408' : '#200204', r() * SW, r() * SH, 2 + r() * 6, 1);
    pixelText(g, '你的', 9, 12, 6, '#ff3030');
    pixelText(g, '位子', 9, 20, 6, '#ff3030');
    pixelText(g, '還在', 9, 28, 6, '#ff3030');
  }
  sign.tex.needsUpdate = true;
}
/** 每 4 秒換一張；故障頁只停 0.6 秒 */
export function animateSignage(dt: number): void {
  slideT += dt;
  const hold = slide === 4 ? 0.6 : 4;
  if (slide >= 0 && slideT < hold) return;
  slideT = 0;
  slide = slide < 0 ? 0 : slide === 3 ? (Math.random() < 0.5 ? 4 : 0) : (slide + 1) % SIGNAGE_SLIDES;
  drawSlide(slide);
}
/** 停電：看板全黑 */
export function signageOff(): void {
  sign.g.fillStyle = '#050506';
  sign.g.fillRect(0, 0, SW, SH);
  sign.tex.needsUpdate = true;
}
export function currentSlide(): number {
  return slide;
}
animateSignage(0);

// ───────────────────── 電梯樓層顯示 ─────────────────────
export function makeElevatorDisplay(): { tex: THREE.CanvasTexture; set: (floor: string, dir: -1 | 0 | 1) => void } {
  const { tex, g } = liveCanvas(28, 12);
  const set = (floor: string, dir: -1 | 0 | 1) => {
    g.fillStyle = '#101012';
    g.fillRect(0, 0, 28, 12);
    g.fillStyle = '#2a0c0c';
    g.fillRect(1, 1, 26, 10);
    pixelText(g, floor, 3, 1, 9, '#ff3b2f');
    g.fillStyle = dir === 1 ? '#ff3b2f' : '#5a1a16';
    for (let i = 0; i < 3; i++) g.fillRect(22 - i, 2 + i, 1 + i * 2, 1); // ▲
    g.fillStyle = dir === -1 ? '#ff3b2f' : '#5a1a16';
    for (let i = 0; i < 3; i++) g.fillRect(20 + i, 7 + i, 5 - i * 2, 1); // ▼
    tex.needsUpdate = true;
  };
  set('1', 0);
  return { tex, set };
}

// ───────────────────── 門外：夜晚的街道 ─────────────────────
export const streetTex = canvasTexture(96, 32, (g, w, h) => {
  const r = rng(31);
  // 夜空
  for (let y = 0; y < h; y++) px(g, y < 8 ? '#070a16' : y < 16 ? '#0a0e1c' : '#0e1220', 0, y, w, 1);
  for (let i = 0; i < 18; i++) px(g, '#5a6a8a', r() * w, r() * 8);
  // 對面的大樓
  let x = 0;
  while (x < w) {
    const bw = 6 + Math.floor(r() * 10);
    const bh = 6 + Math.floor(r() * 12);
    px(g, '#121626', x, 22 - bh, bw, bh);
    for (let yy = 23 - bh; yy < 21; yy += 2) for (let xx = x + 1; xx < x + bw - 1; xx += 2) if (r() < 0.12) px(g, '#c8a050', xx, yy);
    x += bw + 1;
  }
  // 人行道、馬路（濕的，有倒影）
  px(g, '#2a2a30', 0, 22, w, 2);
  px(g, '#16181e', 0, 24, w, 8);
  for (let xx = 4; xx < w; xx += 12) px(g, '#8a8a70', xx, 28, 6, 1);
  // 路燈＋倒影
  for (const lx of [18, 70]) {
    px(g, '#3a3a40', lx, 8, 1, 14);
    px(g, '#3a3a40', lx, 8, 4, 1);
    px(g, '#ffe8b0', lx + 3, 9, 2, 1);
    px(g, '#3a3428', lx - 3, 24, 9, 8);
    for (let yy = 25; yy < 32; yy += 2) px(g, '#8a7a50', lx + 2 + Math.round((r() - 0.5) * 2), yy, 2, 1);
  }
  // 公車站牌
  px(g, '#5a5a60', 44, 12, 1, 10);
  px(g, '#2f6fd6', 41, 10, 8, 4);
  px(g, '#ffffff', 42, 11, 6, 1);
  px(g, '#ffffff', 42, 12, 4, 1);
});
export const nightSideTex = canvasTexture(32, 32, (g, w, h) => {
  const r = rng(77);
  for (let y = 0; y < h; y++) px(g, y < 16 ? '#080b18' : '#0e1220', 0, y, w, 1);
  let x = 0;
  while (x < w) {
    const bw = 5 + Math.floor(r() * 8);
    const bh = 10 + Math.floor(r() * 12);
    px(g, '#121626', x, 22 - bh, bw, bh);
    for (let yy = 23 - bh; yy < 21; yy += 2) for (let xx = x + 1; xx < x + bw - 1; xx += 2) if (r() < 0.1) px(g, '#c8a050', xx, yy);
    x += bw + 1;
  }
  px(g, '#2a2a30', 0, 22, w, 2);
  px(g, '#16181e', 0, 24, w, 8);
});
export const skyTex = canvasTexture(32, 32, (g, w, h) => {
  const r = rng(3);
  g.fillStyle = '#060814';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 10; i++) px(g, '#1a2034', r() * w, r() * h, 3, 2);
});
export const asphaltTex = canvasTexture(16, 16, (g, w, h) => {
  const r = rng(13);
  g.fillStyle = '#1a1c22';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 50; i++) px(g, r() < 0.5 ? '#14161a' : '#24262c', r() * w, r() * h);
  // 水窪的反光
  px(g, '#2a3040', 3, 5, 6, 2);
  px(g, '#3a4458', 4, 5, 3, 1);
}, true);
/** 前員工的識別證（照片的位置是空白的） */
export const badgeTex = canvasTexture(8, 12, (g, w, h) => {
  g.fillStyle = '#f2f2ee';
  g.fillRect(0, 0, w, h);
  px(g, '#2f6fd6', 0, 0, w, 2);
  px(g, '#d8d8d4', 2, 3, 4, 4);
  px(g, '#8a8a90', 1, 8, 6, 1);
  px(g, '#8a8a90', 1, 10, 4, 1);
});

/** 樓層介紹（最下面多了一層不存在的 B1） */
export const directoryTex = (() => {
  const { tex, g } = liveCanvas(46, 52);
  g.fillStyle = '#1a1c22';
  g.fillRect(0, 0, 46, 52);
  px(g, '#c9a650', 0, 0, 46, 1);
  px(g, '#c9a650', 0, 51, 46, 1);
  pixelText(g, '樓層介紹', 9, 2, 7, '#c9a650');
  const rows: Array<[string, string, string]> = [
    ['12F', '開放辦公區', '#d8d8d0'],
    ['9F', '會議室', '#d8d8d0'],
    ['7F', '檔案室', '#d8d8d0'],
    ['4F', '人資部', '#d8d8d0'],
    ['2F', '執行長室', '#d8d8d0'],
    ['1F', '大廳', '#d8d8d0'],
    ['B1', '永久員工宿舍', '#ff3030'],
  ];
  rows.forEach(([f, n, c], i) => {
    const y = 12 + i * 5.6;
    pixelText(g, f, 2, y, 5, c);
    pixelText(g, n, 12, y, 5, c);
  });
  tex.needsUpdate = true;
  return tex;
})();
