// 程式繪製的像素貼圖（GDD §11：牆面 32×32，原型不用圖檔）
import * as THREE from 'three';

let seed = 1337;
function rnd(): number {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}

type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void;

export function canvasTexture(w: number, h: number, draw: Draw, repeat = false): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
  }
  return t;
}

function speckle(g: CanvasRenderingContext2D, w: number, h: number, colors: string[], density: number): void {
  for (let i = 0; i < w * h * density; i++) {
    g.fillStyle = colors[Math.floor(rnd() * colors.length)];
    g.fillRect(Math.floor(rnd() * w), Math.floor(rnd() * h), 1, 1);
  }
}

export function pixelText(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string): void {
  g.fillStyle = color;
  g.font = `bold ${size}px monospace`;
  g.textBaseline = 'top';
  g.fillText(text, x, y);
}

export const tex = {
  carpet: canvasTexture(32, 32, (g, w, h) => {
    g.fillStyle = '#3b4352';
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, ['#343b49', '#434c5c', '#2f3542', '#48505f'], 0.6);
  }, true),

  pantryFloor: canvasTexture(32, 32, (g) => {
    for (let y = 0; y < 2; y++)
      for (let x = 0; x < 2; x++) {
        g.fillStyle = (x + y) % 2 ? '#a9a99c' : '#c9c7b8';
        g.fillRect(x * 16, y * 16, 16, 16);
      }
    speckle(g, 32, 32, ['#9a998c', '#d6d4c6'], 0.15);
  }, true),

  // 牆面：1 公尺寬 × 3 公尺高
  wall: canvasTexture(32, 96, (g, w, h) => {
    g.fillStyle = '#b8b098';
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, ['#afa78f', '#c0b8a0'], 0.25);
    g.fillStyle = '#a39b83';
    g.fillRect(0, 0, 1, h);
    g.fillStyle = '#5a5446';
    g.fillRect(0, h - 4, w, 4); // 踢腳板
    g.fillStyle = '#9d957d';
    g.fillRect(0, 30, w, 1);
  }),

  ceiling: canvasTexture(32, 32, (g, w, h) => {
    g.fillStyle = '#cfcdc0';
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, ['#bdbbae', '#c6c4b6'], 0.2);
    g.fillStyle = '#8d8b80';
    g.fillRect(0, 0, w, 1);
    g.fillRect(0, 0, 1, h);
  }, true),

  desk: canvasTexture(16, 16, (g, w, h) => {
    g.fillStyle = '#8a7a62';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#7b6c56';
    for (let y = 2; y < h; y += 4) g.fillRect(0, y, w, 1);
    g.fillStyle = '#5d5242';
    g.fillRect(0, h - 1, w, 1);
  }),

  partition: canvasTexture(16, 16, (g, w, h) => {
    g.fillStyle = '#4c5970';
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, ['#44506a', '#56637a'], 0.4);
    g.fillStyle = '#9aa0a8';
    g.fillRect(0, 0, w, 2);
  }),

  plastic: canvasTexture(8, 8, (g, w, h) => {
    g.fillStyle = '#26272c';
    g.fillRect(0, 0, w, h);
  }),

  chair: canvasTexture(8, 8, (g, w, h) => {
    g.fillStyle = '#1f2330';
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, ['#2a2f3f'], 0.3);
  }),

  screen: canvasTexture(16, 12, (g, w, h) => {
    g.fillStyle = '#16233f';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#6f95c9';
    for (let y = 2; y < h - 1; y += 2) g.fillRect(1, y, 4 + Math.floor(rnd() * 10), 1);
  }),

  screenPopup: canvasTexture(16, 12, (g, w, h) => {
    g.fillStyle = '#d8e8ff';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#3a7bd5';
    g.fillRect(0, 0, w, 3);
    g.fillStyle = '#10121c';
    g.fillRect(3, 5, 10, 1);
    g.fillRect(3, 7, 8, 1);
    g.fillRect(3, 9, 6, 1);
  }),

  elevator: canvasTexture(32, 64, (g, w, h) => {
    g.fillStyle = '#7d8187';
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, ['#868a90', '#74787e'], 0.2);
    g.fillStyle = '#4a4d52';
    g.fillRect(15, 6, 2, h - 6);
    g.fillRect(0, 0, w, 6);
    g.fillStyle = '#d2352c';
    g.fillRect(12, 2, 8, 2);
  }),

  door: canvasTexture(32, 64, (g, w, h) => {
    g.fillStyle = '#6c5a44';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#5e4e3a';
    g.fillRect(3, 4, w - 6, h - 8);
    g.fillStyle = '#c8c2a8';
    g.fillRect(25, 32, 3, 2);
    g.fillStyle = '#d2352c';
    g.fillRect(8, 14, 16, 6);
    pixelText(g, '鎖', 12, 13, 8, '#ffffff');
  }),

  clock: canvasTexture(16, 24, (g, w, h) => {
    g.fillStyle = '#d6cfb6';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#9a937b';
    g.fillRect(0, h - 2, w, 2);
    g.fillStyle = '#0d1a10';
    g.fillRect(2, 3, 12, 6);
    g.fillStyle = '#6ee07a';
    g.fillRect(3, 5, 2, 2);
    g.fillRect(6, 5, 2, 2);
    g.fillRect(9, 5, 1, 2);
    g.fillRect(11, 5, 2, 2);
    g.fillStyle = '#3a3a3a';
    g.fillRect(4, 13, 8, 2); // 卡槽
    g.fillStyle = '#d2352c';
    g.fillRect(6, 18, 4, 3);
  }),

  fridge: canvasTexture(16, 32, (g, w, h) => {
    g.fillStyle = '#dcdcd2';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#b9b9ae';
    g.fillRect(0, 11, w, 1);
    g.fillRect(12, 4, 1, 5);
    g.fillRect(12, 14, 1, 8);
    g.fillStyle = '#f0e68c';
    g.fillRect(3, 15, 5, 5); // 便條紙
  }),

  exitSign: canvasTexture(32, 12, (g, w, h) => {
    g.fillStyle = '#1f9a4a';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#e8fff0';
    g.fillRect(3, 3, 3, 6);
    g.fillRect(6, 4, 2, 2);
    pixelText(g, 'EXIT', 11, 2, 8, '#e8fff0');
  }),

  board: canvasTexture(48, 32, (g, w, h) => {
    g.fillStyle = '#8b6a45';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#b38a5a';
    g.fillRect(2, 2, w - 4, h - 4);
    const papers = ['#f2f0e6', '#e8e4d0', '#f6eeb8', '#dfe8f2'];
    for (let i = 0; i < 6; i++) {
      g.fillStyle = papers[i % papers.length];
      g.fillRect(4 + (i % 3) * 14, 4 + Math.floor(i / 3) * 13, 11, 10);
    }
    g.fillStyle = '#d2352c';
    g.fillRect(6, 7, 7, 1);
  }),

  ceilingLight: canvasTexture(8, 4, (g, w, h) => {
    g.fillStyle = '#f4f6ee';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#c9ccc2';
    g.fillRect(0, 0, w, 1);
  }),

  counter: canvasTexture(16, 16, (g, w, h) => {
    g.fillStyle = '#7d8a8c';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#5f6b6d';
    g.fillRect(0, 3, w, 1);
    g.fillRect(7, 4, 1, h);
  }),

  box: canvasTexture(16, 16, (g, w, h) => {
    g.fillStyle = '#a88b5c';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#8c7149';
    g.fillRect(0, 6, w, 2);
  }),

  medkit: canvasTexture(16, 16, (g, w, h) => {
    g.fillStyle = '#eeeeee';
    g.fillRect(1, 3, w - 2, h - 5);
    g.fillStyle = '#d2352c';
    g.fillRect(6, 5, 4, 8);
    g.fillRect(4, 7, 8, 4);
  }),

  battery: canvasTexture(16, 16, (g) => {
    g.fillStyle = '#e8a33d';
    g.fillRect(5, 3, 6, 11);
    g.fillStyle = '#333';
    g.fillRect(6, 1, 4, 2);
    g.fillRect(5, 9, 6, 1);
  }),

  card: canvasTexture(16, 12, (g) => {
    g.fillStyle = '#f6e6ee';
    g.fillRect(0, 0, 16, 12);
    g.fillStyle = '#d2352c';
    g.fillRect(6, 3, 4, 3);
    g.fillStyle = '#7a6a70';
    g.fillRect(3, 8, 10, 1);
  }),

  lino: canvasTexture(32, 32, (g, w, h) => {
    g.fillStyle = '#6d7274';
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, ['#666b6d', '#757a7c', '#5f6466'], 0.35);
    g.fillStyle = '#5a5f61';
    g.fillRect(0, 0, w, 1);
  }, true),

  // 影印機：前面板（貼在整個盒子上）
  copier: canvasTexture(32, 24, (g, w, h) => {
    g.fillStyle = '#c9c7bd';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#a9a79d';
    g.fillRect(0, 7, w, 1);
    g.fillRect(0, 15, w, 1);
    g.fillStyle = '#3a3a3a';
    g.fillRect(3, 2, 10, 4); // 面板
    g.fillStyle = '#2b2f36';
    g.fillRect(2, 10, 28, 3); // 出紙口
    g.fillStyle = '#8d8b80';
    g.fillRect(26, 18, 4, 2); // 抽屜把手
    g.fillRect(2, 18, 4, 2);
  }),
  copierGlow: canvasTexture(32, 24, (g, w, h) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#2fd16b';
    g.fillRect(4, 3, 3, 2);
    g.fillStyle = '#7fd8ff';
    g.fillRect(8, 3, 4, 2);
  }),

  // 員工福利販賣機：正面（左邊玻璃櫃＋右邊投幣面板）
  vending: canvasTexture(16, 32, (g, w, h) => {
    g.fillStyle = '#8f2a2a';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#1c2230';
    g.fillRect(1, 4, 10, 20);
    const goods = ['#e8a33d', '#6ee07a', '#d8d8c8', '#7fd8ff'];
    for (let r = 0; r < 4; r++)
      for (let c = 0; c < 3; c++) {
        g.fillStyle = goods[(r + c) % 4];
        g.fillRect(2 + c * 3, 5 + r * 5, 2, 3);
      }
    g.fillStyle = '#c9c7b8';
    g.fillRect(12, 6, 3, 2);
    g.fillRect(13, 10, 1, 4);
    g.fillStyle = '#111';
    g.fillRect(2, 26, 9, 3);
    g.fillStyle = '#f0e8d0';
    g.fillRect(1, 1, 14, 2);
  }),
  vendingGlow: canvasTexture(16, 32, (g, w, h) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#556';
    g.fillRect(1, 4, 10, 20);
    g.fillStyle = '#ff5a4a';
    g.fillRect(12, 6, 3, 2);
    g.fillStyle = '#ddd';
    g.fillRect(1, 1, 14, 2);
  }),

  cabinet: canvasTexture(16, 16, (g, w, h) => {
    g.fillStyle = '#7b8088';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#5f646c';
    g.fillRect(0, 5, w, 1);
    g.fillRect(0, 10, w, 1);
    g.fillStyle = '#c9ccd2';
    g.fillRect(6, 2, 4, 1);
    g.fillRect(6, 7, 4, 1);
    g.fillRect(6, 12, 4, 1);
  }),

  // 「本月績效」海報（練習射擊用）
  poster: canvasTexture(16, 22, (g, w, h) => {
    g.fillStyle = '#f2efe4';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#d2352c';
    g.fillRect(0, 0, w, 4);
    g.fillStyle = '#2a2620';
    g.fillRect(4, 6, 8, 7); // 員工照
    g.fillStyle = '#d8c4a8';
    g.fillRect(6, 7, 4, 4);
    g.fillStyle = '#e8a33d';
    for (let i = 0; i < 3; i++) g.fillRect(3 + i * 4, 15, 2, 2); // 星星
    g.fillStyle = '#7a6f55';
    g.fillRect(3, 19, 10, 1);
  }),

  ammo: canvasTexture(16, 16, (g) => {
    g.fillStyle = '#2f5d8a';
    g.fillRect(2, 5, 12, 8);
    g.fillStyle = '#e8e8e8';
    g.fillRect(4, 7, 8, 1);
    g.fillRect(4, 9, 8, 1);
    g.fillStyle = '#1f3f5f';
    g.fillRect(2, 12, 12, 1);
  }),

  pages: canvasTexture(16, 12, (g) => {
    g.fillStyle = '#f4f2ea';
    g.fillRect(0, 0, 16, 12);
    g.fillStyle = '#2a2620';
    g.fillRect(2, 2, 9, 1);
    for (let y = 4; y < 11; y += 2) g.fillRect(2, y, 6 + ((y * 7) % 6), 1);
  }),

  note: canvasTexture(8, 8, (g) => {
    g.fillStyle = '#f6eeb8';
    g.fillRect(0, 0, 8, 8);
    g.fillStyle = '#7a6a40';
    g.fillRect(1, 2, 6, 1);
    g.fillRect(1, 4, 5, 1);
  }),
};
