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

/** 天花板吊牌：白底藍條＋字 */
export function signTexture(text: string): THREE.CanvasTexture {
  return canvasTexture(64, 16, (g, w, h) => {
    g.fillStyle = '#e8e4d8';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#2d5aa8';
    g.fillRect(0, 0, 4, h);
    pixelText(g, text, 10, 1, 13, '#1d2a44');
  });
}

/** 機櫃燈號：每顆燈有自己的閃爍節奏（t 秒） */
const LEDS: Array<{ x: number; y: number; c: string; rate: number; ph: number; duty: number }> = [];
function drawServerGlow(g: CanvasRenderingContext2D, w: number, h: number, t: number): void {
  if (!LEDS.length)
    for (let y = 3; y < h - 2; y += 4) {
      const amber = rnd() < 0.2;
      LEDS.push({ x: 12, y, c: amber ? '#ffb03d' : '#3dff7a', rate: 0.4 + rnd() * 1.2, ph: rnd(), duty: amber ? 0.5 : 0.85 });
      if (rnd() < 0.6) LEDS.push({ x: 14, y, c: rnd() < 0.85 ? '#3dff7a' : '#ff4a3d', rate: 3 + rnd() * 9, ph: rnd(), duty: 0.35 + rnd() * 0.4 });
      if (rnd() < 0.3) LEDS.push({ x: 2 + Math.floor(rnd() * 6), y: y + 1, c: '#2a8cff', rate: 0.15 + rnd() * 0.3, ph: rnd(), duty: 0.7 });
    }
  g.fillStyle = '#000';
  g.fillRect(0, 0, w, h);
  for (const l of LEDS) {
    if ((t * l.rate + l.ph) % 1 > l.duty) continue;
    g.fillStyle = l.c;
    g.fillRect(l.x, l.y, 1, 1);
  }
}
let serverT = 0;
let serverStep = 0;
/** 每幀呼叫：機房燈號閃爍（約 12 fps 重畫一次 16×32 的小貼圖） */
export function animateServerGlow(dt: number): void {
  serverT += dt;
  serverStep += dt;
  if (serverStep < 1 / 12) return;
  serverStep = 0;
  const t = tex.serverGlow;
  const c = t.image as HTMLCanvasElement;
  drawServerGlow(c.getContext('2d')!, c.width, c.height, serverT);
  t.needsUpdate = true;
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

  /** 電梯樓層顯示：紅色數字＋箭頭 */
  elevPanel: canvasTexture(28, 12, (g, w, h) => {
    g.fillStyle = '#101012';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#2a0c0c';
    g.fillRect(1, 1, w - 2, h - 2);
    pixelText(g, '12', 4, 2, 9, '#ff3b2f');
    g.fillStyle = '#ff3b2f';
    for (let i = 0; i < 3; i++) g.fillRect(20 + 1 - i + 1, 3 + i, 1 + i * 2, 1); // ▲
    g.fillStyle = '#5a1a16';
    for (let i = 0; i < 3; i++) g.fillRect(20 + i, 7 + i, 5 - i * 2, 1); // ▼（暗）
  }),

  /** 電梯呼叫鈕 */
  callButton: canvasTexture(8, 14, (g, w, h) => {
    g.fillStyle = '#9ea3a8';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#c3c7cb';
    g.fillRect(1, 1, w - 2, h - 2);
    g.fillStyle = '#3a3d40';
    g.fillRect(2, 2, 4, 4);
    g.fillRect(2, 8, 4, 4);
    g.fillStyle = '#ffb347';
    g.fillRect(3, 9, 2, 2);
  }),

  /** 公司招牌「創AI」 */
  logo: canvasTexture(66, 24, (g, w, h) => {
    g.fillStyle = '#e9e6dd';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#d8d4c8';
    g.fillRect(0, h - 3, w, 3);
    g.fillStyle = '#2f6fd6';
    g.fillRect(4, 5, 12, 12);
    g.fillStyle = '#e9e6dd';
    g.fillRect(7, 8, 6, 6);
    g.fillStyle = '#2f6fd6';
    g.fillRect(9, 10, 2, 2);
    g.fillStyle = '#22252b';
    g.font = 'bold 13px sans-serif';
    g.textBaseline = 'top';
    g.fillText('創AI', 20, 4);
    g.fillStyle = '#7b7f87';
    g.font = '5px sans-serif';
    g.fillText('CHUANG AI TECHNOLOGY', 20, 18);
  }),

  pot: canvasTexture(8, 8, (g, w, h) => {
    g.fillStyle = '#6b4a35';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#7d5940';
    g.fillRect(0, 0, w, 2);
    speckle(g, w, h, ['#5d3f2d'], 0.2);
  }),

  /** 盆栽葉子（透明底） */
  plant: canvasTexture(16, 20, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const greens = ['#2f6b2f', '#3f8a3a', '#25542a', '#4f9c45'];
    for (let i = 0; i < 14; i++) {
      const cx = 3 + rnd() * 10;
      const cy = 2 + rnd() * 14;
      g.fillStyle = greens[Math.floor(rnd() * greens.length)];
      g.fillRect(Math.floor(cx), Math.floor(cy), 2 + Math.floor(rnd() * 3), 3 + Math.floor(rnd() * 3));
    }
    g.fillStyle = '#3a5a2a';
    g.fillRect(7, 12, 2, h - 12);
  }),

  /** 樓梯間標示「12F ↓ 9F」 */
  stairSign: canvasTexture(30, 20, (g, w, h) => {
    g.fillStyle = '#e8e4d8';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#1f9a4a';
    g.fillRect(0, 0, w, 3);
    pixelText(g, '12F', 2, 5, 9, '#22252b');
    g.fillStyle = '#d2352c';
    g.fillRect(21, 5, 3, 6);
    for (let i = 0; i < 4; i++) g.fillRect(19 + i, 11 + i, 7 - i * 2, 1);
    pixelText(g, '↓9F', 2, 13, 6, '#55585e');
  }),

  /** 樓梯踏面：止滑條 */
  stairStep: canvasTexture(16, 4, (g, w, h) => {
    g.fillStyle = '#5c6066';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#d9b23a';
    g.fillRect(0, 0, w, 1);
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

  // 檔案櫃：四層抽屜，每層有標籤卡、把手、縫隙與刮痕
  cabinet: canvasTexture(16, 32, (g, w, h) => {
    g.fillStyle = '#7b8088';
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, ['#737880', '#848990', '#6d7279'], 0.25);
    for (let i = 0; i < 4; i++) {
      const y = i * 8;
      g.fillStyle = '#4a4e55';
      g.fillRect(0, y, w, 1);
      g.fillStyle = '#90959d';
      g.fillRect(1, y + 1, w - 2, 1);
      // 標籤卡
      g.fillStyle = '#5a5f66';
      g.fillRect(4, y + 2, 8, 3);
      g.fillStyle = rnd() < 0.8 ? '#e6e0cc' : '#d8c890';
      g.fillRect(5, y + 3, 6, 1);
      g.fillStyle = '#7a7466';
      g.fillRect(5 + Math.floor(rnd() * 3), y + 3, 2, 1);
      // 把手
      g.fillStyle = '#2e3136';
      g.fillRect(5, y + 6, 6, 1);
      g.fillStyle = '#c9ccd2';
      g.fillRect(6, y + 5, 4, 1);
    }
    // 刮痕、鏽
    speckle(g, w, h, ['#5b4a3a', '#a2a6ad'], 0.03);
    g.fillStyle = '#3d4046';
    g.fillRect(0, h - 1, w, 1);
  }),

  // 機櫃：黑色機殼＋綠燈（emissive 用 serverGlow）
  server: canvasTexture(16, 32, (g, w, h) => {
    g.fillStyle = '#16181c';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#2a2e35';
    for (let y = 2; y < h - 2; y += 4) g.fillRect(1, y, w - 2, 3);
    g.fillStyle = '#0d0f12';
    for (let y = 3; y < h - 2; y += 4) g.fillRect(2, y, 8, 1);
  }),
  serverGlow: canvasTexture(16, 32, (g, w, h) => drawServerGlow(g, w, h, 0)),
  // 置物櫃（可以躲進去）
  locker: canvasTexture(16, 32, (g, w, h) => {
    g.fillStyle = '#6d7f8c';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#56656f';
    g.fillRect(7, 0, 2, h);
    g.fillStyle = '#3a454c';
    for (let y = 3; y < 9; y += 2) {
      g.fillRect(2, y, 4, 1);
      g.fillRect(10, y, 4, 1);
    }
    g.fillStyle = '#c9ccd2';
    g.fillRect(5, 16, 1, 3);
    g.fillRect(10, 16, 1, 3);
  }),
  // 藏身處牆上的正字記號（用原子筆一筆一筆畫的）
  tally: canvasTexture(96, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    let st = 7;
    const r = () => ((st = (st * 16807) % 2147483647) - 1) / 2147483646;
    g.fillStyle = '#26324a';
    for (let row = 0; row < 6; row++)
      for (let col = 0; col < 7; col++) {
        if (row === 5 && col > 3) break;
        const x0 = 3 + col * 13 + Math.floor(r() * 2);
        const y0 = 3 + row * 10;
        // 正：上橫、中豎、右短橫、左豎、下橫
        g.fillRect(x0, y0, 8, 1);
        g.fillRect(x0 + 4, y0, 1, 8);
        g.fillRect(x0 + 4, y0 + 4, 3, 1);
        g.fillRect(x0 + 1, y0 + 4, 1, 4);
        g.fillRect(x0, y0 + 8, 9, 1);
      }
    // 後面越寫越亂、紅筆
    g.fillStyle = '#8a1c1c';
    for (let i = 0; i < 18; i++) g.fillRect(55 + r() * 38, 52 + r() * 10, 1 + r() * 5, 1);
  }),
  tallyDays: canvasTexture(64, 40, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#26324a';
    g.font = '10px sans-serif';
    g.textBaseline = 'top';
    g.fillText('第 207 天', 4, 3);
    g.fillText('他們還在找', 4, 15);
    g.fillStyle = '#8a1c1c';
    g.fillText('不要出去', 4, 27);
  }),
  // 通風管的鍍鋅鐵皮（內壁）
  ventMetal: canvasTexture(16, 16, (g, w, h) => {
    g.fillStyle = '#7d858c';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#8f979e';
    for (let y = 1; y < h; y += 4) g.fillRect(0, y, w, 1);
    g.fillStyle = '#5c6369';
    g.fillRect(0, 0, w, 1);
    g.fillRect(0, 0, 1, h);
    g.fillStyle = '#4a4f54';
    g.fillRect(2, 2, 1, 1);
    g.fillRect(13, 2, 1, 1);
    g.fillRect(2, 13, 1, 1);
    g.fillRect(13, 13, 1, 1);
    // 灰塵
    g.fillStyle = 'rgba(40,36,30,0.35)';
    g.fillRect(4, 9, 5, 2);
    g.fillRect(10, 5, 3, 1);
  }),
  // 通風口的鐵網蓋（透空的格柵）
  ventGrille: canvasTexture(16, 16, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#b8bec4';
    g.fillRect(0, 0, w, 1);
    g.fillRect(0, h - 1, w, 1);
    g.fillRect(0, 0, 1, h);
    g.fillRect(w - 1, 0, 1, h);
    g.fillStyle = '#9aa1a8';
    for (let y = 2; y < h - 1; y += 2) g.fillRect(1, y, w - 2, 1);
    g.fillStyle = '#6a7076';
    g.fillRect(1, 1, 1, 1);
    g.fillRect(w - 2, 1, 1, 1);
    g.fillRect(1, h - 2, 1, 1);
    g.fillRect(w - 2, h - 2, 1, 1);
  }),
  // 置物櫃的側面、背面、頂面：素面鋼板
  lockerSide: canvasTexture(16, 32, (g, w, h) => {
    g.fillStyle = '#62737f';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#56656f';
    g.fillRect(0, 0, w, 1);
    g.fillRect(0, h - 2, w, 2);
    g.fillRect(0, 0, 1, h);
    g.fillRect(w - 1, 0, 1, h);
    g.fillStyle = '#6b7c88';
    g.fillRect(3, 10, 1, 12);
  }),
  // 業務的名片（飛行道具）
  bizcard: canvasTexture(12, 8, (g) => {
    g.fillStyle = '#f4f1e8';
    g.fillRect(0, 0, 12, 8);
    g.fillStyle = '#2b3346';
    g.fillRect(1, 1, 6, 1);
    g.fillStyle = '#e8a33d';
    g.fillRect(1, 5, 3, 2);
    g.fillStyle = '#8a8478';
    g.fillRect(5, 4, 6, 1);
    g.fillRect(5, 6, 5, 1);
  }),
  // 林經理的投影片（飛行道具）
  slide: canvasTexture(12, 9, (g) => {
    g.fillStyle = '#dfe9f5';
    g.fillRect(0, 0, 12, 9);
    g.fillStyle = '#2c5aa0';
    g.fillRect(0, 0, 12, 2);
    g.fillStyle = '#d2352c';
    g.fillRect(2, 4, 2, 4);
    g.fillRect(5, 3, 2, 5);
    g.fillRect(8, 5, 2, 3);
  }),
  // 印表機頭噴出來的紙：印歪的一隻眼睛、碳粉拖出來的黑條
  paper: canvasTexture(10, 12, (g) => {
    g.fillStyle = '#f2f0e8';
    g.fillRect(0, 0, 10, 12);
    g.fillStyle = '#55524a';
    g.fillRect(1, 1, 8, 1);
    g.fillRect(1, 3, 5, 1);
    g.fillStyle = '#141414';
    g.fillRect(2, 6, 6, 3);
    g.fillStyle = '#f2f0e8';
    g.fillRect(3, 7, 4, 1);
    g.fillStyle = '#141414';
    g.fillRect(4, 6, 2, 3);
    g.fillStyle = 'rgba(20, 20, 20, 0.55)';
    g.fillRect(7, 0, 1, 12);
    g.fillRect(1, 10, 3, 1);
  }),
  // 執行長的合約（飛行道具）
  contract: canvasTexture(10, 12, (g) => {
    g.fillStyle = '#f6f0dc';
    g.fillRect(0, 0, 10, 12);
    g.fillStyle = '#6a6458';
    for (let y = 2; y < 9; y += 2) g.fillRect(1, y, 8, 1);
    g.fillStyle = '#b8322a';
    g.fillRect(6, 9, 3, 2);
  }),
  // 門禁卡
  keycard: canvasTexture(12, 8, (g) => {
    g.fillStyle = '#e8eef2';
    g.fillRect(0, 0, 12, 8);
    g.fillStyle = '#2c5aa0';
    g.fillRect(0, 0, 12, 3);
    g.fillStyle = '#d8c4a8';
    g.fillRect(1, 4, 3, 3);
    g.fillStyle = '#e8a33d';
    g.fillRect(8, 5, 3, 2);
  }),
  // 印章
  stamp: canvasTexture(12, 12, (g) => {
    g.fillStyle = '#2a1d14';
    g.fillRect(4, 0, 4, 7);
    g.fillStyle = '#7a2420';
    g.fillRect(2, 7, 8, 4);
    g.fillStyle = '#d2352c';
    g.fillRect(2, 11, 8, 1);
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

  // 護甲：識別證套（藍色掛繩＋透明卡套）
  badge: canvasTexture(16, 16, (g) => {
    g.fillStyle = '#2f5d8a';
    g.fillRect(4, 0, 2, 6);
    g.fillRect(10, 0, 2, 6);
    g.fillStyle = '#cfd8e0';
    g.fillRect(3, 5, 10, 10);
    g.fillStyle = '#f4f6f8';
    g.fillRect(4, 6, 8, 8);
    g.fillStyle = '#6ee07a';
    g.fillRect(5, 7, 3, 3); // 照片
    g.fillStyle = '#555';
    g.fillRect(9, 8, 2, 1);
    g.fillRect(5, 12, 6, 1);
  }),

  // F 小會議室白板：被紅筆改了很多次的交接文件
  whiteboard: canvasTexture(48, 24, (g, w, h) => {
    g.fillStyle = '#9aa0a6';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#eef0f0';
    g.fillRect(1, 1, w - 2, h - 2);
    g.fillStyle = '#2a3b6a';
    for (let y = 4; y < 20; y += 3) g.fillRect(4, y, 14 + ((y * 5) % 9), 1);
    g.fillStyle = '#d2352c';
    for (let i = 0; i < 5; i++) g.fillRect(4, 5 + i * 3, 18, 1); // 一條條劃掉
    g.fillRect(28, 4, 14, 1);
    g.fillRect(28, 6, 10, 1);
    g.fillStyle = '#f2efe4';
    g.fillRect(30, 10, 12, 10); // 夾著的文件
    g.fillStyle = '#7a6f55';
    g.fillRect(32, 12, 8, 1);
    g.fillRect(32, 14, 6, 1);
    g.fillRect(32, 16, 7, 1);
    g.fillStyle = '#333';
    g.fillRect(35, 9, 2, 2);
  }),

  // 投影機投在牆上的畫面：「留才策略 Q4」（預告 9F）
  projection: canvasTexture(64, 36, (g, w, h) => {
    g.fillStyle = '#d6e4f0';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#2a4f7a';
    g.fillRect(0, 0, w, 10);
    // 「Q4」手畫像素字
    g.fillStyle = '#ffffff';
    g.fillRect(4, 2, 5, 1); g.fillRect(4, 7, 5, 1); g.fillRect(3, 3, 1, 4); g.fillRect(9, 3, 1, 4); g.fillRect(8, 7, 2, 2);
    g.fillRect(13, 2, 1, 4); g.fillRect(13, 5, 5, 1); g.fillRect(16, 2, 1, 7);
    g.fillStyle = '#9fc0e0';
    g.fillRect(22, 4, 30, 2);
    // 長條圖：一路往下
    g.fillStyle = '#2a4f7a';
    g.fillRect(5, 14, 5, 18);
    g.fillRect(13, 19, 5, 13);
    g.fillRect(21, 24, 5, 8);
    g.fillRect(29, 29, 5, 3);
    g.fillStyle = '#d2352c';
    g.fillRect(38, 14, 22, 2);
    g.fillRect(38, 19, 16, 2);
    g.fillRect(38, 24, 19, 2);
    g.fillStyle = '#e8a33d';
    g.fillRect(40, 28, 14, 5);
  }),

  // 召喚陣：綠色雙圈＋符文（敵人出現前畫在地上）
  summon: canvasTexture(64, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const c = 32;
    const ring = (r: number, t: number, col: string) => {
      g.fillStyle = col;
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const d = Math.hypot(x + 0.5 - c, y + 0.5 - c);
          if (d >= r - t && d < r) g.fillRect(x, y, 1, 1);
        }
    };
    ring(31, 2, '#7dffb0');
    ring(26, 1, '#3fe07a');
    ring(14, 1, '#3fe07a');
    // 六芒星
    g.strokeStyle = '#5cff98';
    g.lineWidth = 1;
    for (const off of [0, Math.PI / 3]) {
      g.beginPath();
      for (let k = 0; k <= 3; k++) {
        const a = off + (k * 2 * Math.PI) / 3 - Math.PI / 2;
        const x = c + Math.cos(a) * 25;
        const y = c + Math.sin(a) * 25;
        if (k === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
    }
    // 外圈符文
    g.fillStyle = '#b8ffd2';
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const x = Math.round(c + Math.cos(a) * 28.5);
      const y = Math.round(c + Math.sin(a) * 28.5);
      g.fillRect(x - 1, y - 1, 2, 2);
    }
    g.fillStyle = '#e8fff0';
    g.fillRect(c - 2, c - 2, 4, 4);
  }),

  // 碎紙機彈藥：一捆廢紙
  paperBale: canvasTexture(16, 16, (g) => {
    g.fillStyle = '#e8e4d0';
    g.fillRect(2, 5, 12, 8);
    g.fillStyle = '#c9c4ae';
    for (let y = 6; y < 13; y += 2) g.fillRect(2, y, 12, 1);
    g.fillStyle = '#8c7149';
    g.fillRect(7, 4, 2, 10);
  }),
  // 釘槍彈藥：一排釘子
  nails: canvasTexture(16, 16, (g) => {
    g.fillStyle = '#5a5f68';
    g.fillRect(2, 6, 12, 6);
    g.fillStyle = '#c9d1d9';
    for (let x = 3; x < 14; x += 2) g.fillRect(x, 4, 1, 9);
  }),
  // 碳粉匣
  tonerPickup: canvasTexture(16, 16, (g) => {
    g.fillStyle = '#1d1f24';
    g.fillRect(1, 5, 14, 7);
    g.fillStyle = '#3a3d44';
    g.fillRect(1, 5, 14, 2);
    g.fillStyle = '#e8a33d';
    g.fillRect(4, 8, 6, 2);
  }),
  // 黑煙（圓形，邊緣透明）
  smoke: canvasTexture(32, 32, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const d = Math.hypot(x + 0.5 - 16, y + 0.5 - 16) / 16;
        if (d > 1) continue;
        const a = (1 - d) * (0.6 + Math.random() * 0.4);
        g.fillStyle = `rgba(255,255,255,${a.toFixed(2)})`;
        g.fillRect(x, y, 1, 1);
      }
  }),

  note: canvasTexture(8, 8, (g) => {
    g.fillStyle = '#f6eeb8';
    g.fillRect(0, 0, 8, 8);
    g.fillStyle = '#7a6a40';
    g.fillRect(1, 2, 6, 1);
    g.fillRect(1, 4, 5, 1);
  }),

  // ───────── 辦公區擺設（加班到一半） ─────────
  /** 灰階顆粒：乘上顏色變成馬賽克質感 */
  grain: canvasTexture(16, 16, (g, w, h) => {
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const v = 200 + Math.floor(rnd() * 55);
        g.fillStyle = `rgb(${v},${v},${v})`;
        g.fillRect(x, y, 1, 1);
      }
  }, true),

  /** 當機藍屏 */
  bsod: canvasTexture(32, 24, (g, w, h) => {
    g.fillStyle = '#1f4fb8';
    g.fillRect(0, 0, w, h);
    pixelText(g, ':(', 2, 1, 9, '#e8f0ff');
    g.fillStyle = '#c9d8ff';
    for (let y = 13; y < h - 2; y += 3) g.fillRect(2, y, 8 + Math.floor(rnd() * 18), 1);
    g.fillRect(2, h - 4, 6, 4);
  }),

  /** 小創的對話框 */
  chatScreen: canvasTexture(32, 24, (g, w, h) => {
    g.fillStyle = '#eef2f8';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#4b7bd6';
    g.fillRect(0, 0, w, 4);
    // 左邊：小創（綠色頭像）
    for (let i = 0; i < 3; i++) {
      const y = 6 + i * 6;
      if (i % 2 === 0) {
        g.fillStyle = '#3fb36a';
        g.fillRect(2, y, 3, 3);
        g.fillStyle = '#d5dde8';
        g.fillRect(6, y, 14 + Math.floor(rnd() * 6), 4);
      } else {
        g.fillStyle = '#8fb8ff';
        g.fillRect(w - 18, y, 16, 4);
      }
    }
    g.fillStyle = '#9aa4b2';
    g.fillRect(2, h - 3, w - 4, 2);
  }),

  /** 前離職者的帳號（已停用） */
  deadScreenMei: canvasTexture(64, 48, (g, w, h) => {
    g.fillStyle = '#101010';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#5a1a1a';
    g.fillRect(0, 0, w, 10);
    pixelText(g, '帳號已停用', 4, 0, 9, '#ffd0d0');
    pixelText(g, '行政 小美', 6, 16, 11, '#e0e0e0');
    pixelText(g, '離職日：——', 6, 32, 9, '#9a9a9a');
  }),
  deadScreenWang: canvasTexture(64, 48, (g, w, h) => {
    g.fillStyle = '#0c120c';
    g.fillRect(0, 0, w, h);
    pixelText(g, '登入：業務部 王', 2, 2, 8, '#7fd07f');
    pixelText(g, '密碼錯誤 ×3127', 2, 14, 8, '#7fd07f');
    pixelText(g, '請洽人資部', 2, 26, 8, '#d0a050');
    g.fillStyle = '#7fd07f';
    g.fillRect(2, 40, 4, 5);
  }),

  /** 天花板吊牌 */
  deptSign1: canvasTexture(64, 16, (g, w, h) => {
    g.fillStyle = '#e8e4d8';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#2d5aa8';
    g.fillRect(0, 0, 4, h);
    pixelText(g, '研發一部', 10, 1, 13, '#1d2a44');
  }),
  deptSign2: canvasTexture(64, 16, (g, w, h) => {
    g.fillStyle = '#e8e4d8';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#2d5aa8';
    g.fillRect(0, 0, 4, h);
    pixelText(g, '研發二部', 10, 1, 13, '#1d2a44');
  }),

  /** 4F 人資部海報 */
  hrPoster: canvasTexture(48, 64, (g, w, h) => {
    g.fillStyle = '#f4efe2';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#d9822b';
    g.fillRect(0, 0, w, 14);
    pixelText(g, '我們是', 6, 2, 10, '#fff');
    pixelText(g, '一家人', 6, 18, 12, '#8a3a1a');
    // 一排笑臉
    for (let i = 0; i < 4; i++) {
      const x = 4 + i * 11;
      g.fillStyle = '#f1c7a1';
      g.fillRect(x, 36, 8, 8);
      g.fillStyle = '#222';
      g.fillRect(x + 1, 38, 2, 1);
      g.fillRect(x + 5, 38, 2, 1);
      g.fillRect(x + 2, 41, 4, 1);
      g.fillStyle = ['#3a7bd5', '#c0392b', '#40a060', '#8e44ad'][i];
      g.fillRect(x - 1, 44, 10, 8);
    }
    pixelText(g, '離職？再想想', 2, 54, 8, '#8a3a1a');
  }),

  /** C 區白板：衝刺目標 */
  sprintBoard: canvasTexture(64, 32, (g, w, h) => {
    g.fillStyle = '#f2f4f2';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#9aa0a0';
    g.fillRect(0, 0, w, 1);
    g.fillRect(0, h - 2, w, 2);
    pixelText(g, 'Q4 衝刺!!', 3, 2, 9, '#c0392b');
    pixelText(g, '加班＝福報', 3, 13, 8, '#2d5aa8');
    g.fillStyle = '#2d5aa8';
    for (let i = 0; i < 5; i++) g.fillRect(40, 4 + i * 5, 3, 3);
    g.fillStyle = '#3a3a3a';
    for (let i = 0; i < 5; i++) g.fillRect(45, 5 + i * 5, 10 + Math.floor(rnd() * 8), 1);
    pixelText(g, '今天不能走', 3, 23, 7, '#555');
  }),

  /** 地毯上的咖啡漬（透明） */
  stain: canvasTexture(16, 16, (g) => {
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < 16; x++) {
        const d = Math.hypot(x - 7.5, y - 7.5);
        if (d < 7 - rnd() * 2.5) {
          g.fillStyle = d > 5 ? 'rgba(40, 26, 14, 0.55)' : 'rgba(40, 26, 14, 0.3)';
          g.fillRect(x, y, 1, 1);
        }
      }
  }),

  /** 牆上的燒焦痕（雷射打到的地方） */
  scorch: canvasTexture(16, 16, (g) => {
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < 16; x++) {
        const d = Math.hypot(x - 7.5, y - 7.5);
        const r = 7 - rnd() * 2;
        if (d < r) {
          // 灰階：顏色由材質決定（燒紅 → 焦黑）
          const a = d < 2.5 ? 1 : d < 4.5 ? 0.9 : 0.55;
          const v = d < 2.5 ? 255 : d < 4.5 ? 150 : 70;
          g.fillStyle = `rgba(${v}, ${v}, ${v}, ${a})`;
          g.fillRect(x, y, 1, 1);
        }
      }
  }),
};
