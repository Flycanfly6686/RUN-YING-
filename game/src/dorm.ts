// B1 永久員工宿舍的貼圖：水泥牆、舊磁磚、宿舍規則、床位名牌、主機的備份畫面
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
/** 兩倍解析度（字才看得清楚） */
function hiTex(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
  return canvasTexture(w * 2, h * 2, (g) => {
    g.scale(2, 2);
    draw(g, w, h);
  });
}

export const dormWall = canvasTexture(32, 96, (g, w, h) => {
  const r = rng(41);
  g.fillStyle = '#8a8c86';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 500; i++) px(g, r() < 0.5 ? '#7e807a' : '#969890', r() * w, r() * h);
  // 模板的接縫、水漬往下流
  px(g, '#6e706a', 0, 31, w, 1);
  px(g, '#6e706a', 0, 63, w, 1);
  for (let k = 0; k < 4; k++) {
    const x = 2 + r() * 28;
    const len = 10 + r() * 40;
    for (let y = 0; y < len; y++) px(g, '#6a6c60', x + Math.round(Math.sin(y * 0.3) * 0.6), 6 + y);
  }
  // 牆腳的綠色油漆
  px(g, '#3a5a48', 0, h - 18, w, 18);
  px(g, '#2e4a3a', 0, h - 18, w, 1);
  for (let i = 0; i < 40; i++) px(g, '#2a3e30', r() * w, h - 18 + r() * 18);
});

export const dormFloor = canvasTexture(32, 32, (g, w, h) => {
  const r = rng(7);
  g.fillStyle = '#6a6c62';
  g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 8) for (let x = 0; x < w; x += 8) px(g, (x + y) % 16 === 0 ? '#70726a' : '#64665c', x, y, 8, 8);
  for (let i = 0; i < 16; i++) {
    px(g, '#4e5048', 0, i * 8, w, 1);
    px(g, '#4e5048', i * 8, 0, 1, h);
  }
  for (let i = 0; i < 120; i++) px(g, r() < 0.5 ? '#585a50' : '#7a7c72', r() * w, r() * h);
  // 裂開的磁磚
  px(g, '#3e4038', 9, 10, 4, 1);
  px(g, '#3e4038', 12, 11, 2, 1);
});

export const rulesTex = hiTex(40, 54, (g, w, h) => {
  g.fillStyle = '#e8e4d4';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#2a6a4a';
  g.fillRect(0, 0, w, 9);
  pixelText(g, '宿舍規則', 8, 1, 7, '#ffffff');
  const rules = ['熄燈後不得', '　離開床位', '不得叫醒', '　其他住戶', '點名時請', '　回答「有」', '本宿舍沒有', '　退宿手續'];
  rules.forEach((t, i) => pixelText(g, t, 2, 11 + i * 5.2, 5, i >= 6 ? '#b01818' : '#2a2a2a'));
  px(g, '#8a8070', 0, h - 1, w, 1);
});

export const myBedTag = hiTex(24, 8, (g, w, h) => {
  g.fillStyle = '#f2f0e6';
  g.fillRect(0, 0, w, h);
  px(g, '#2a6a4a', 0, 0, w, 1);
  pixelText(g, '小穎', 6, 1, 6, '#b01818');
});
export const bedTag = canvasTexture(12, 4, (g, w, h) => {
  g.fillStyle = '#e8e6dc';
  g.fillRect(0, 0, w, h);
  px(g, '#6a6a6a', 2, 1, 7, 1);
  px(g, '#6a6a6a', 2, 2, 5, 1);
});

export const backupTex = hiTex(64, 36, (g, w, h) => {
  g.fillStyle = '#04140c';
  g.fillRect(0, 0, w, h);
  pixelText(g, '員工意識備份', 2, 1, 7, '#4dff88');
  for (let i = 0; i < 14; i++) {
    const x = 2 + (i % 7) * 9;
    const y = 11 + Math.floor(i / 7) * 7;
    px(g, '#1a5a34', x, y, 7, 5);
    px(g, '#4dff88', x + 1, y + 1, 5, 3);
  }
  pixelText(g, '小穎：同步中 99%', 2, 26, 6, '#ff4040');
});
