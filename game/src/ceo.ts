// 2F 執行長室的貼圖：會看著你的小創螢幕、KPI 大螢幕、員工之牆、書櫃、落地窗、地毯、分身訓練進度表
import * as THREE from 'three';
import { canvasTexture, pixelText } from './textures';

function px(g: CanvasRenderingContext2D, c: string, x: number, y: number, w = 1, h = 1): void {
  g.fillStyle = c;
  g.fillRect(Math.round(x), Math.round(y), w, h);
}

/** 兩倍解析度的貼圖（字才看得清楚）；畫的時候還是用原本的座標 */
function hiTex(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): THREE.CanvasTexture {
  return canvasTexture(w * 2, h * 2, (g) => {
    g.scale(2, 2);
    draw(g, w, h);
  });
}

function rng(seed: number): () => number {
  let s = seed % 2147483647 || 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

// ───────────────────── 走廊螢幕：小創的臉，眼睛跟著玩家 ─────────────────────
export type FaceMode = 'look' | 'blink' | 'red';
function drawFace(g: CanvasRenderingContext2D, w: number, h: number, look: number, mode: FaceMode): void {
  const red = mode === 'red';
  g.fillStyle = red ? '#1a0204' : '#0c1424';
  g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 2) px(g, red ? '#240406' : '#101a2e', 0, y, w, 1);
  // 臉：圓角的綠色方塊（小創的頭像）
  const fc = red ? '#7a1010' : '#3fb36a';
  const fx = 6 + Math.round(look * 0.5);
  px(g, fc, fx + 1, 2, 10, 12);
  px(g, fc, fx, 3, 12, 10);
  px(g, red ? '#5a0a0a' : '#2f9a56', fx, 12, 12, 1);
  if (mode === 'blink') {
    px(g, '#0c1a10', fx + 2, 6, 3, 1);
    px(g, '#0c1a10', fx + 7, 6, 3, 1);
  } else {
    const ec = red ? '#ff3030' : '#f4fff8';
    px(g, ec, fx + 2, 5, 3, 3);
    px(g, ec, fx + 7, 5, 3, 3);
    const p = Math.max(-1, Math.min(1, Math.round(look * 0.6)));
    if (!red) {
      px(g, '#10121c', fx + 3 + p, 6, 1, 2);
      px(g, '#10121c', fx + 8 + p, 6, 1, 2);
    } else {
      px(g, '#ffd0d0', fx + 3 + p, 6, 1, 1);
      px(g, '#ffd0d0', fx + 8 + p, 6, 1, 1);
    }
  }
  if (red) {
    // 嘴巴裂開
    px(g, '#000000', fx + 2, 9, 8, 3);
    for (let i = 0; i < 4; i++) px(g, '#f0e8e0', fx + 2 + i * 2, 9, 1, 1);
  } else {
    px(g, '#10121c', fx + 3, 10, 6, 1);
    px(g, '#10121c', fx + 2, 9, 1, 1);
    px(g, '#10121c', fx + 9, 9, 1, 1);
  }
}
/** look -2～2：眼睛往畫面左～右看 */
export const faceLook: THREE.CanvasTexture[] = [-2, -1, 0, 1, 2].map((l) => canvasTexture(24, 16, (g, w, h) => drawFace(g, w, h, l * 2, 'look')));
export const faceBlink = canvasTexture(24, 16, (g, w, h) => drawFace(g, w, h, 0, 'blink'));
export const faceRed: THREE.CanvasTexture[] = [-2, -1, 0, 1, 2].map((l) => canvasTexture(24, 16, (g, w, h) => drawFace(g, w, h, l * 2, 'red')));

// ───────────────────── KPI 大螢幕 ─────────────────────
export type KpiState = 'normal' | 'alert' | 'hr' | 'down';
const KW = 96;
const KH = 54;
const kpiCanvas = document.createElement('canvas');
kpiCanvas.width = KW * 2;
kpiCanvas.height = KH * 2;
export const kpiTex = new THREE.CanvasTexture(kpiCanvas);
kpiTex.magFilter = THREE.NearestFilter;
kpiTex.minFilter = THREE.NearestFilter;
kpiTex.generateMipmaps = false;
kpiTex.colorSpace = THREE.SRGBColorSpace;
let kpiState: KpiState = 'normal';
let kpiT = 0;
let kpiAcc = 1;

function drawKpi(): void {
  const g = kpiCanvas.getContext('2d')!;
  g.setTransform(2, 0, 0, 2, 0, 0);
  g.imageSmoothingEnabled = false;
  const t = kpiT;
  const alert = kpiState === 'alert' || kpiState === 'hr';
  g.fillStyle = alert ? '#1c0306' : '#071022';
  g.fillRect(0, 0, KW, KH);
  // 標題列
  g.fillStyle = alert ? '#8a1018' : '#1d4fa8';
  g.fillRect(0, 0, KW, 10);
  pixelText(g, alert ? '⚠ 偵測到離職意圖' : '永久員工計畫 ・ 即時', 3, 1, 8, '#ffffff');
  if (kpiState === 'normal' || kpiState === 'down') {
    const down = kpiState === 'down';
    // 左：離職率折線（一路掉到 0，然後一直是 0）
    pixelText(g, '離職率', 3, 12, 7, '#9fc4ff');
    g.fillStyle = '#16284a';
    g.fillRect(3, 21, 52, 24);
    for (let x = 0; x < 52; x++) {
      const k = (x + Math.floor(t * 6)) % 80;
      let v = k < 20 ? 22 - k : 2;
      if (down && x > 44) v = 2 + (x - 44) * 2.4;
      px(g, down && x > 44 ? '#ff4040' : '#4dff88', 3 + x, 21 + 23 - Math.min(23, v));
    }
    pixelText(g, down ? '1%' : '0%', 34, 12, 8, down ? '#ff4040' : '#4dff88');
    // 右：數字
    pixelText(g, '滿意度', 60, 12, 7, '#9fc4ff');
    pixelText(g, '100%', 62, 20, 9, '#ffffff');
    pixelText(g, '分身', 60, 31, 7, '#9fc4ff');
    pixelText(g, down ? '14' : String(14 + (Math.floor(t / 3) % 2)), 74, 31, 7, '#ffd040');
    pixelText(g, down ? '簽核：完成' : '簽核：4/5', 60, 40, 7, down ? '#ff4040' : '#ffffff');
    // 下方跑馬燈
    g.fillStyle = '#0d1a33';
    g.fillRect(0, KH - 8, KW, 8);
    const msg = down
      ? '　　警告：有一位員工離開了座位　　警告：有一位員工離開了座位'
      : '　　本月離職人數：0　　本月加班時數：∞　　感謝您的付出，您的資料將永遠留在這裡';
    const off = Math.floor(t * 14) % (msg.length * 7);
    pixelText(g, msg, KW - off, KH - 8, 7, down ? '#ff8080' : '#9fc4ff');
  } else {
    // 警報：小穎的照片＋閃爍的字
    const on = Math.floor(t * 3) % 2 === 0;
    g.fillStyle = '#2a0a0e';
    g.fillRect(6, 14, 24, 30);
    px(g, '#d8c4a8', 12, 18, 12, 12);
    px(g, '#2a1a14', 11, 16, 14, 5);
    px(g, '#ff3030', 14, 23, 2, 2);
    px(g, '#ff3030', 20, 23, 2, 2);
    px(g, '#4a5a7a', 9, 31, 18, 13);
    pixelText(g, '小穎', 36, 14, 10, '#ffffff');
    pixelText(g, kpiState === 'hr' ? '已通知人資長' : '學習進度 99%', 36, 27, 7, '#ff8080');
    if (on) pixelText(g, '請回到座位', 36, 37, 8, '#ff3030');
    g.fillStyle = '#3a0408';
    g.fillRect(0, KH - 8, KW, 8);
    const msg = '　　別走　別走　別走　別走　別走　別走　別走　別走';
    const off = Math.floor(t * 20) % (msg.length * 7);
    pixelText(g, msg, KW - off, KH - 8, 7, '#ff6060');
  }
  // 掃描線
  for (let y = 0; y < KH; y += 3) {
    g.fillStyle = 'rgba(0,0,0,0.18)';
    g.fillRect(0, y, KW, 1);
  }
  kpiTex.needsUpdate = true;
}
drawKpi();

export function setKpiState(s: KpiState): void {
  if (s === kpiState) return;
  kpiState = s;
  kpiAcc = 1;
}
export function animateKpi(dt: number): void {
  kpiT += dt;
  kpiAcc += dt;
  if (kpiAcc < 1 / 8) return;
  kpiAcc = 0;
  drawKpi();
}

// ───────────────────── 員工之牆：14 位前員工＋一個空框 ─────────────────────
export const PORTRAIT_W = 18;
export const PORTRAIT_H = 22;
function drawPortrait(g: CanvasRenderingContext2D, i: number, possessed: boolean): void {
  const r = rng(i * 977 + 13);
  const W = PORTRAIT_W;
  const H = PORTRAIT_H;
  g.fillStyle = '#b08a3a';
  g.fillRect(0, 0, W, H);
  px(g, '#d8b860', 0, 0, W, 1);
  px(g, '#6a5020', 0, H - 1, W, 1);
  const bg = ['#5a6a80', '#6a5a70', '#506a60', '#706050'][i % 4];
  px(g, bg, 2, 2, W - 4, H - 4);
  px(g, '#00000030', 2, 2, W - 4, 4);
  const skin = ['#e8c8a0', '#d8b090', '#c89870', '#f0d0b0'][Math.floor(r() * 4)];
  const hair = ['#1a1410', '#2a1a10', '#3a2a1a', '#5a4030', '#8a8a8a'][Math.floor(r() * 5)];
  const suit = ['#1a2230', '#2a2a2e', '#3a2a2a', '#202a3a'][Math.floor(r() * 4)];
  const longHair = r() < 0.45;
  // 肩膀＋襯衫
  px(g, suit, 3, 15, 12, 5);
  px(g, '#e8e8e8', 8, 15, 2, 4);
  if (r() < 0.6) px(g, ['#8a1a1a', '#1a3a8a', '#2a6a3a'][Math.floor(r() * 3)], 8, 16, 2, 3);
  // 頭
  px(g, skin, 6, 6, 6, 8);
  px(g, skin, 8, 14, 2, 1);
  px(g, hair, 5, 4, 8, 3);
  px(g, hair, 5, 6, 1, longHair ? 9 : 3);
  px(g, hair, 12, 6, 1, longHair ? 9 : 3);
  if (possessed) {
    // 眼睛變成發光的白點、嘴巴裂到下巴
    px(g, '#f4fff8', 7, 9, 1, 1);
    px(g, '#f4fff8', 10, 9, 1, 1);
    px(g, '#1a0a0a', 7, 11, 4, 3);
  } else {
    px(g, '#1a1a1a', 7, 9, 1, 1);
    px(g, '#1a1a1a', 10, 9, 1, 1);
    px(g, '#8a5040', 8, 12, 2, 1);
  }
}
export const portraitTex: THREE.CanvasTexture[] = [];
export const portraitPossessed: THREE.CanvasTexture[] = [];
for (let i = 0; i < 14; i++) {
  portraitTex.push(canvasTexture(PORTRAIT_W, PORTRAIT_H, (g) => drawPortrait(g, i, false)));
  portraitPossessed.push(canvasTexture(PORTRAIT_W, PORTRAIT_H, (g) => drawPortrait(g, i, true)));
}
/** 發光的部分（附身後的眼睛） */
export const portraitEyeGlow = canvasTexture(PORTRAIT_W, PORTRAIT_H, (g) => {
  g.fillStyle = '#000';
  g.fillRect(0, 0, PORTRAIT_W, PORTRAIT_H);
  px(g, '#ffffff', 7, 9, 1, 1);
  px(g, '#ffffff', 10, 9, 1, 1);
});
/** 第 15 格：小穎（還是空的，只有虛線） */
export const portraitEmpty = canvasTexture(PORTRAIT_W, PORTRAIT_H, (g) => {
  const W = PORTRAIT_W;
  const H = PORTRAIT_H;
  g.fillStyle = '#b08a3a';
  g.fillRect(0, 0, W, H);
  px(g, '#d8b860', 0, 0, W, 1);
  px(g, '#6a5020', 0, H - 1, W, 1);
  px(g, '#3a3a42', 2, 2, W - 4, H - 4);
  const dash = (x: number, y: number) => ((x + y) % 2 === 0 ? px(g, '#c8c8d0', x, y) : undefined);
  for (let y = 4; y < 14; y++) {
    dash(5, y);
    dash(12, y);
  }
  for (let x = 5; x <= 12; x++) dash(x, 4);
  for (let x = 3; x <= 14; x++) dash(x, 15);
  for (let y = 15; y < 20; y++) {
    dash(3, y);
    dash(14, y);
  }
});
export const plaqueTex = hiTex(40, 10, (g, w, h) => {
  g.fillStyle = '#c9a650';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#8a6a20';
  g.fillRect(0, h - 1, w, 1);
  pixelText(g, '小穎　待簽核', 2, 1, 8, '#2a1a08');
});
export const wallTitleTex = hiTex(64, 10, (g, w, h) => {
  g.fillStyle = '#1a1008';
  g.fillRect(0, 0, w, h);
  pixelText(g, '永久員工之牆', 8, 1, 8, '#d8b860');
});

// ───────────────────── 書櫃、落地窗、地毯 ─────────────────────
export const bookshelfTex = canvasTexture(16, 32, (g, w, h) => {
  const r = rng(77);
  g.fillStyle = '#3a2214';
  g.fillRect(0, 0, w, h);
  for (let s = 0; s < 4; s++) {
    const y0 = 1 + s * 8;
    px(g, '#1a0e08', 1, y0, w - 2, 6);
    let x = 1;
    while (x < w - 2) {
      const bw = 1 + Math.floor(r() * 2);
      const bh = 4 + Math.floor(r() * 3);
      if (r() < 0.12) {
        x += 2;
        continue;
      }
      const c = ['#6a1a1a', '#1a3a5a', '#2a4a2a', '#c8b890', '#3a3a3a', '#7a5a2a', '#e8e8e0'][Math.floor(r() * 7)];
      px(g, c, x, y0 + 6 - bh, bw, bh);
      if (r() < 0.4) px(g, '#d8b860', x, y0 + 6 - bh + 1, bw, 1);
      x += bw;
    }
    px(g, '#5a3a20', 0, y0 + 6, w, 2);
  }
});
export const windowTex = canvasTexture(64, 32, (g, w, h) => {
  const r = rng(5);
  g.fillStyle = '#05070f';
  g.fillRect(0, 0, w, h);
  // 遠方的大樓
  let x = 0;
  while (x < w) {
    const bw = 4 + Math.floor(r() * 7);
    const bh = 8 + Math.floor(r() * 18);
    px(g, '#0c1020', x, h - bh, bw, bh);
    for (let yy = h - bh + 2; yy < h - 1; yy += 2)
      for (let xx = x + 1; xx < x + bw - 1; xx += 2) if (r() < 0.22) px(g, r() < 0.8 ? '#e8c060' : '#9fc4ff', xx, yy);
    if (bh > 20 && r() < 0.6) px(g, '#ff2020', x + Math.floor(bw / 2), h - bh - 1);
    x += bw + (r() < 0.3 ? 1 : 0);
  }
  // 百葉窗（一半拉下來）
  for (let y = 0; y < 14; y += 2) px(g, '#5a5048', 0, y, w, 1);
  px(g, '#3a3430', 0, 14, w, 1);
  // 窗框
  for (const fx of [0, 21, 42, 63]) px(g, '#1a1a1e', fx, 0, 1, h);
  px(g, '#1a1a1e', 0, 0, w, 1);
  px(g, '#1a1a1e', 0, h - 1, w, 1);
});
export const runnerTex = canvasTexture(16, 16, (g, w, h) => {
  g.fillStyle = '#5a0a10';
  g.fillRect(0, 0, w, h);
  const r = rng(9);
  for (let i = 0; i < 30; i++) px(g, r() < 0.5 ? '#4a080c' : '#6a1018', r() * w, r() * h);
  px(g, '#b08a3a', 0, 1, w, 1);
  px(g, '#b08a3a', 0, h - 2, w, 1);
  for (let x = 0; x < w; x += 4) {
    px(g, '#8a6a2a', x + 1, 4);
    px(g, '#8a6a2a', x + 3, h - 5);
  }
}, true);
export const rugTex = canvasTexture(48, 32, (g, w, h) => {
  g.fillStyle = '#4a0a10';
  g.fillRect(0, 0, w, h);
  const r = rng(11);
  for (let i = 0; i < 120; i++) px(g, r() < 0.5 ? '#3a060a' : '#5a1018', r() * w, r() * h);
  g.strokeStyle = '#b08a3a';
  g.lineWidth = 1;
  g.strokeRect(1.5, 1.5, w - 3, h - 3);
  g.strokeRect(4.5, 4.5, w - 9, h - 9);
  // 中間的公司標誌：一隻眼睛
  px(g, '#8a6a2a', 18, 14, 12, 4);
  px(g, '#8a6a2a', 20, 12, 8, 8);
  px(g, '#2a0408', 22, 14, 4, 4);
});

// ───────────────────── 分身室的訓練進度、會議室的簡報 ─────────────────────
export const cloneBoardTex = hiTex(64, 40, (g, w, h) => {
  g.fillStyle = '#e8ecef';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#2a2a30';
  g.fillRect(0, 0, w, 1);
  g.fillRect(0, h - 1, w, 1);
  pixelText(g, 'AI 分身訓練進度', 3, 1, 7, '#1d4fa8');
  const rows: Array<[string, number]> = [
    ['王專員', 100],
    ['美玲', 100],
    ['阿哲', 100],
    ['業務部', 100],
    ['小穎', 99],
  ];
  rows.forEach(([n, p], i) => {
    const y = 10 + i * 6;
    const me = n === '小穎';
    pixelText(g, n, 2, y - 1, 6, me ? '#c01818' : '#2a2a30');
    g.fillStyle = '#c8ccd4';
    g.fillRect(24, y, 26, 4);
    g.fillStyle = me ? '#e02020' : '#3fb36a';
    g.fillRect(24, y, Math.round((26 * p) / 100), 4);
    pixelText(g, `${p}%`, 51, y - 1, 6, me ? '#c01818' : '#2a2a30');
  });
});
export const boardSlideTex = hiTex(64, 36, (g, w, h) => {
  g.fillStyle = '#f4f4f0';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#1d4fa8';
  g.fillRect(0, 0, w, 7);
  pixelText(g, '永久員工計畫', 2, 0, 7, '#ffffff');
  const bars: Array<[string, number, string]> = [
    ['人力成本', 8, '#3fb36a'],
    ['離職率', 0, '#3fb36a'],
    ['滿意度', 100, '#1d4fa8'],
  ];
  bars.forEach(([n, v, c], i) => {
    const y = 10 + i * 7;
    pixelText(g, n, 2, y - 1, 6, '#2a2a30');
    g.fillStyle = '#dcdcd8';
    g.fillRect(28, y, 30, 4);
    g.fillStyle = c;
    g.fillRect(28, y, Math.max(1, Math.round((30 * v) / 100)), 4);
  });
  pixelText(g, '風險：員工嘗試離開', 2, 30, 6, '#c01818');
});
export const mugTex = canvasTexture(8, 8, (g, w, h) => {
  g.fillStyle = '#f2f0e6';
  g.fillRect(0, 0, w, h);
  px(g, '#3fb36a', 2, 3, 4, 2);
});
