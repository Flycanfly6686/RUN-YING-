// 打卡紙卡（每層一張）：露出來的一角、微微發亮，走近而且看得到的時候上面有黃色標記
import * as THREE from 'three';
const tex = () => {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256; const g = c.getContext('2d')!; g.fillStyle = '#ecd9a0'; g.fillRect(0, 0, 128, 256); g.fillStyle = '#b8402c'; g.fillRect(0, 0, 128, 26); g.fillStyle = '#f4e8c4'; g.font = '700 17px "Noto Sans TC","Microsoft JhengHei",sans-serif'; g.textAlign = 'center'; g.fillText('打 卡 紙 卡', 64, 19);
  g.strokeStyle = '#a8804a'; g.lineWidth = 1.5; for (let y = 48; y < 250; y += 20) { g.beginPath(); g.moveTo(8, y); g.lineTo(120, y); g.stroke(); } for (const x of [8, 40, 80, 120]) { g.beginPath(); g.moveTo(x, 48); g.lineTo(x, 248); g.stroke(); }
  g.fillStyle = '#4a3f8a'; g.font = '700 12px monospace'; for (let i = 0; i < 5; i++) g.fillText('08:' + (30 + i * 7) % 60, 60, 63 + i * 20); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
};
let mat: THREE.MeshStandardMaterial | null = null;
/** 所有紙卡共用的材質，會一起慢慢明暗 */
export const cardMat = (): THREE.MeshStandardMaterial => { if (!mat) { const t = tex(); mat = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffe0a0, emissiveIntensity: 0.05, roughness: 0.85, envMapIntensity: 0.3, side: THREE.DoubleSide }); } return mat; };
/** 直立的紙卡，正面朝 +z */
export const cardMesh = (w = 0.10, h = 0.20): THREE.Mesh => new THREE.Mesh(new THREE.PlaneGeometry(w, h), cardMat());
/** 平放的紙卡，正面朝上 */
export const cardFlat = (w = 0.10, h = 0.20): THREE.Mesh => new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2), cardMat());
export const cardMark = (geo: THREE.BufferGeometry): THREE.Mesh => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color(0.62, 0.36, 0.02), transparent: true, fog: false })); m.visible = false; m.renderOrder = 5; return m; };
/** 小穎自己的卡：每天的上下班都有，只有今天的下班是空的 */
export const myCard = (w = 0.11, h = 0.21): THREE.Mesh => {
  const c = document.createElement('canvas'); c.width = 256; c.height = 488; const g = c.getContext('2d')!, F = '"Noto Sans TC","Microsoft JhengHei",sans-serif'; g.fillStyle = '#ece0bb'; g.fillRect(0, 0, 256, 488); g.fillStyle = '#b8402c'; g.fillRect(0, 0, 256, 50); g.fillStyle = '#f7ecca'; g.textAlign = 'center'; g.font = `700 30px ${F}`; g.fillText('打 卡 紙 卡', 128, 36);
  g.fillStyle = '#2b2118'; g.textAlign = 'left'; g.font = `600 24px ${F}`; g.fillText('姓名', 16, 88); g.font = '600 40px "LXGW WenKai TC","DFKai-SB","BiauKai",cursive,serif'; g.fillStyle = '#26356e'; g.fillText('小穎', 88, 94);
  g.strokeStyle = '#a8804a'; g.lineWidth = 2; g.beginPath(); for (let y = 112; y <= 472; y += 40) { g.moveTo(12, y); g.lineTo(244, y); } for (const x of [12, 68, 156, 244]) { g.moveTo(x, 112); g.lineTo(x, 472); } g.stroke();
  g.textAlign = 'center'; g.fillStyle = '#6a4a2a'; g.font = `600 22px ${F}`; g.fillText('日', 40, 140); g.fillText('上班', 112, 140); g.fillText('下班', 200, 140); g.font = '700 24px monospace'; for (let i = 0; i < 8; i++) { g.fillStyle = '#6a4a2a'; g.fillText(String(23 + i), 40, 180 + i * 40); g.fillStyle = '#4a3f8a'; g.fillText(['08:57', '08:59', '09:02', '08:55', '09:00', '08:58', '09:01', '09:00'][i], 112 + (i % 3) - 1, 180 + i * 40); g.fillText(['20:05', '22:31', '19:47', '21:12', '18:40', '21:40', '23:08', ''][i], 200 + (i % 2), 180 + i * 40); } g.strokeStyle = '#b8402c'; g.lineWidth = 4; g.strokeRect(159, 435, 82, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffe6b8, emissiveIntensity: 0.05, roughness: 0.85, envMapIntensity: 0.4, side: THREE.DoubleSide }));
};
